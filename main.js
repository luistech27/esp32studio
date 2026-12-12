const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const net = require('node:net');
const os = require('node:os');

const WIN = process.platform === 'win32';
const EXE = WIN ? '.exe' : '';

// El instalador trae su propio arduino-cli en resources/; con `npm start` se usa el del PATH.
const BUNDLED_CLI = path.join(process.resourcesPath || '', 'arduino-cli' + EXE);
const CLI = app.isPackaged && require('node:fs').existsSync(BUNDLED_CLI) ? BUNDLED_CLI : 'arduino-cli';
const REPO = 'luistech27/esp32studio';
// Índices de núcleos que no vienen en arduino-cli: ESP32 (Espressif) y Raspberry Pi Pico (Earle Philhower).
const ESP32_URL = 'https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json,https://github.com/earlephilhower/arduino-pico/releases/download/global/package_rp2040_index.json';
const SKETCH_EXT = ['.ino', '.h', '.hpp', '.cpp', '.c', '.csv']; // .csv: partitions.csv propia

// AppImage no instala el ayudante del sandbox de Chromium y Ubuntu 23.10+ bloquea el otro método:
// sin esto la app no abre. Solo carga archivos locales (sin navegación ni nodeIntegration).
if (process.platform === 'linux' && process.env.APPIMAGE) app.commandLine.appendSwitch('no-sandbox');

let win;
const procs = new Map(); // id -> proceso (compilar/cargar/instalar)

function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 900, minHeight: 600,
    backgroundColor: '#0b1020', title: 'Esp32Studio', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  const ses = win.webContents.session;
  ses.on('select-serial-port', (event, portList, _wc, callback) => {
    event.preventDefault();
    // En Linux Electron da el nombre corto (ttyUSB0) y arduino-cli la ruta (/dev/ttyUSB0).
    callback(portList.find(p => p.portName === serialTarget || '/dev/' + p.portName === serialTarget)?.portId || '');
  });
  ses.setPermissionCheckHandler((_wc, perm) => perm === 'serial' || perm === 'bluetooth');
  ses.setDevicePermissionHandler(d => d.deviceType === 'serial' || d.deviceType === 'bluetooth');
  // Web Bluetooth: Chromium va mandando la lista mientras escanea; el renderer muestra el selector.
  win.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault();
    bleCallback = callback;
    send('ble:devices', devices.map(d => ({ id: d.deviceId, name: d.deviceName })));
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // Solo enlaces https se abren afuera; nada navega dentro de la ventana.
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());

  const shot = process.argv.find(a => a.startsWith('--shot='));
  if (shot) win.webContents.on('console-message', (_e, level, msg) => console.log('[web]', msg));
  // Prueba automática: --shot=salida.png [--eval=script.js] [--wait=ms]
  const arg = k => process.argv.find(a => a.startsWith(k))?.slice(k.length);
  if (shot) win.webContents.once('did-finish-load', () => setTimeout(async () => {
    if (arg('--eval=')) console.log('[eval]', await win.webContents.executeJavaScript(await fs.readFile(arg('--eval='), 'utf8'), true).catch(e => e.message));
    await fs.writeFile(shot.slice(7), (await win.capturePage()).toPNG());
    app.quit();
  }, Number(arg('--wait=') || 6000)));
}

const send = (ch, data) => win && !win.isDestroyed() && win.webContents.send(ch, data);

// Corre arduino-cli con --json y devuelve el resultado parseado.
ipcMain.handle('cli:json', (_e, args) => new Promise(resolve => {
  const p = spawn(CLI, [...args, '--json', '--additional-urls', ESP32_URL], { windowsHide: true });
  let out = '', err = '';
  p.stdout.on('data', d => (out += d));
  p.stderr.on('data', d => (err += d));
  p.on('error', e => resolve({ ok: false, error: e.code === 'ENOENT' ? 'NO_CLI' : e.message }));
  p.on('close', code => {
    let data = null;
    try { data = JSON.parse(out); } catch { /* salida vacía o texto */ }
    resolve({ ok: code === 0, data, error: code === 0 ? null : (data && data.error) || err || out });
  });
}));

// Corre arduino-cli mostrando la salida en vivo (compilar, cargar, instalar).
ipcMain.handle('cli:stream', (_e, id, args, opts = {}) => new Promise(resolve => {
  const env = { ...process.env };
  if (opts.unsafeInstall) env.ARDUINO_LIBRARY_ENABLE_UNSAFE_INSTALL = 'true'; // solo para instalar .zip, sin tocar la config
  streamProc(id, spawn(CLI, [...args, '--no-color', '--additional-urls', ESP32_URL], { windowsHide: true, env }), resolve);
}));
function streamProc(id, p, resolve) {
  procs.set(id, p);
  const fwd = d => send('cli:out', { id, text: d.toString() });
  p.stdout.on('data', fwd);
  p.stderr.on('data', fwd);
  p.on('error', e => { procs.delete(id); resolve(e.code === 'ENOENT' ? -2 : -1); });
  p.on('close', code => { procs.delete(id); resolve(code); });
}
// Carga por WiFi con espota del núcleo ESP32: acepta cualquier IP, no solo las que detecta mDNS
// (arduino-cli upload -l network falla con "port not found" si la placa no fue detectada).
ipcMain.handle('ota:stream', (_e, id, platformPath, ip, pass, bin, fsImage) => new Promise(resolve => {
  const args = ['-r', '-i', ip, '-f', bin];
  if (pass) args.push('-a', pass);
  if (fsImage) args.push('-s'); // imagen LittleFS: va a la partición de archivos, no al programa
  // Igual que platform.txt del núcleo: espota.exe en Windows, python3 espota.py en Linux.
  const p = WIN ? spawn(path.join(platformPath, 'tools', 'espota.exe'), args, { windowsHide: true })
    : spawn('python3', [path.join(platformPath, 'tools', 'espota.py'), ...args]);
  streamProc(id, p, resolve);
}));
// Herramientas del núcleo ESP32 (addr2line, mklittlefs, esptool): solo ejecutables dentro de Arduino15/packages.
// shortcut: si arduino-cli usa otra carpeta de datos (directories.data), ampliar esta comprobación.
const PKG = WIN ? path.join(process.env.LOCALAPPDATA || '', 'Arduino15', 'packages').toLowerCase()
  : path.join(os.homedir(), '.arduino15', 'packages');
const toolOk = exe => (WIN ? path.resolve(exe).toLowerCase() : path.resolve(exe)).startsWith(PKG + path.sep);
ipcMain.handle('tool:stream', (_e, id, exe, args) => new Promise(resolve => {
  if (!toolOk(exe)) return resolve(-1);
  streamProc(id, spawn(exe, args, { windowsHide: true }), resolve);
}));
ipcMain.handle('tool:exec', (_e, exe, args) => new Promise(resolve => {
  if (!toolOk(exe)) return resolve({ code: -1, out: 'Herramienta fuera del núcleo ESP32: ' + exe });
  const p = spawn(exe, args, { windowsHide: true });
  let out = '';
  p.stdout.on('data', d => (out += d));
  p.stderr.on('data', d => (out += d));
  p.on('error', e => resolve({ code: -1, out: e.message }));
  p.on('close', code => resolve({ code, out }));
}));
// Detectar placa: corre una herramienta con tiempo límite y devuelve { code, out }.
function runFor(exe, args, ms) {
  return new Promise(resolve => {
    const p = spawn(exe, args, { windowsHide: true });
    let out = '';
    p.stdout.on('data', d => (out += d));
    p.stderr.on('data', d => (out += d));
    const t = setTimeout(() => p.kill(), ms);
    p.on('error', e => { clearTimeout(t); resolve({ code: -1, out: e.message }); });
    p.on('close', code => { clearTimeout(t); resolve({ code, out }); });
  });
}
// La versión más nueva de una herramienta instalada por arduino-cli (packages/<pkg>/tools/<tool>/<versión>/).
async function newestTool(pkg, tool) {
  const dir = path.join(PKG, pkg, 'tools', tool);
  const vers = (await fs.readdir(dir).catch(() => [])).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return vers.length ? { dir: path.join(dir, vers.at(-1)), version: vers.at(-1) } : null;
}
ipcMain.handle('board:probe', async (_e, port, currentId) => {
  if (typeof port !== 'string' || !/^(COM\d+|\/dev\/[\w.-]+)$/.test(port)) return { detail: 'Puerto no válido.' };
  const Boards = require('./renderer/boards.js');
  const esptool = await newestTool('esp32', 'esptool_py');
  if (esptool) {
    const cmd = esptool.version.startsWith('4') ? 'chip_id' : 'chip-id';
    const r = await runFor(path.join(esptool.dir, 'esptool' + EXE), ['--port', port, '--connect-attempts', '2', cmd], 20000);
    const id = Boards.fromChip(r.out);
    if (id) return { board: id, detail: /Chip (?:is|type:)\s*([^\r\n]+)/i.exec(r.out)[1].trim() };
  }
  const avr = await newestTool('arduino', 'avrdude');
  if (!avr) return { detail: esptool ? 'No es un ESP32. Para probar si es un Arduino, instala primero el soporte "Arduino (UNO, Nano, Mega)" eligiendo esa placa.' : 'Instala primero el soporte de placas (elige la placa en la lista).' };
  const conf = path.join(avr.dir, 'etc', 'avrdude.conf');
  const tries = [
    ['atmega328p', 'arduino', '115200', currentId === 'uno' ? 'uno' : 'nano', 'ATmega328P, bootloader nuevo'],
    ['atmega328p', 'arduino', '57600', 'nano-old', 'ATmega328P, bootloader viejo'],
    ['atmega2560', 'wiring', '115200', 'mega', 'ATmega2560'],
  ];
  for (const [part, prog, baud, id, detail] of tries) {
    const r = await runFor(path.join(avr.dir, 'bin', 'avrdude' + EXE), ['-C', conf, '-p', part, '-c', prog, '-P', port, '-b', baud, '-D', '-n', '-q'], 8000);
    if (r.code === 0) return { board: id, detail };
  }
  return { detail: 'No respondió como ESP32 ni como Arduino AVR.' };
});
ipcMain.handle('cli:kill', (_e, id) => procs.get(id)?.kill());

// Monitor serie con Web Serial de Chromium: el renderer pide un puerto y aquí elegimos el COM indicado.
// (arduino-cli monitor no entrega datos cuando su entrada/salida van por tubería.)
let serialTarget = '';
let bleCallback = null;
ipcMain.handle('ble:choose', (_e, id) => { bleCallback?.(id || ''); bleCallback = null; });

// Nombre de cada puerto: así se marcan los Bluetooth y los que no son placas.
ipcMain.handle('ports:names', () => (WIN ? winPortNames() : linuxPortNames()));
// Linux: /dev/serial/by-id tiene enlaces con el fabricante y modelo (usb-Silicon_Labs_CP2102…-if00-port0).
async function linuxPortNames() {
  const map = {};
  const dir = '/dev/serial/by-id';
  for (const n of await fs.readdir(dir).catch(() => [])) {
    const dev = path.resolve(dir, await fs.readlink(path.join(dir, n)).catch(() => ''));
    map[dev] = { name: n.replace(/^usb-/, '').replace(/(_[0-9A-Fa-f]{6,})?-if\d+(-port\d+)?$/, '').replace(/_/g, ' '), bt: false };
  }
  for (const n of await fs.readdir('/dev').catch(() => [])) if (/^rfcomm\d+$/.test(n)) map['/dev/' + n] = { name: 'Bluetooth', bt: true };
  return map;
}
function winPortNames() { return new Promise(resolve => {
  const ps = "Get-CimInstance Win32_PnPEntity -Filter \"PNPClass='Ports'\" | Select-Object Name,DeviceID | ConvertTo-Json -Compress";
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true });
  let out = '';
  p.stdout.on('data', d => (out += d));
  p.on('error', () => resolve({}));
  p.on('close', () => {
    const map = {};
    try {
      for (const d of [].concat(JSON.parse(out) || [])) {
        const com = d.Name?.match(/\((COM\d+)\)/)?.[1];
        if (!com) continue;
        // En Bluetooth, el puerto "entrante" lleva la MAC en ceros; el que sirve es el saliente.
        const bt = /^BTHENUM/i.test(d.DeviceID);
        map[com] = { name: d.Name.replace(/\s*\(COM\d+\)/, ''), bt, btIncoming: bt && /_000000000000_/.test(d.DeviceID) };
      }
    } catch { /* sin datos */ }
    resolve(map);
  });
}); }
// Avisa al renderer cuando aparece o desaparece un puerto: en Windows se lee el registro, en Linux /dev.
let lastComs = null;
function portsSeen(coms) {
  if (lastComs !== null && coms !== lastComs) send('ports:changed');
  lastComs = coms;
}
setInterval(() => {
  if (!win || win.isDestroyed()) return;
  if (!WIN) return fs.readdir('/dev').then(n => portsSeen(n.filter(f => /^(tty(USB|ACM)|rfcomm)\d+$/.test(f)).sort().join(',')), () => {});
  const p = spawn('reg', ['query', 'HKLM\\HARDWARE\\DEVICEMAP\\SERIALCOMM'], { windowsHide: true });
  let out = '';
  p.stdout.on('data', d => (out += d));
  p.on('error', () => {});
  p.on('close', () => portsSeen((out.match(/COM\d+/g) || []).sort().join(',')));
}, 2000);
ipcMain.handle('mon:target', (_e, port) => { serialTarget = port; });
// Reabrir el monitor tras cargar: Chromium pide un gesto del usuario para requestPort().
ipcMain.handle('mon:reopen', () => win.webContents.executeJavaScript('startMonitor()', true));

// Archivos del sketch.
async function readSketch(dir) {
  const names = (await fs.readdir(dir)).filter(n => SKETCH_EXT.includes(path.extname(n).toLowerCase()));
  const main = path.basename(dir) + '.ino';
  names.sort((a, b) => (a === main ? -1 : b === main ? 1 : a.localeCompare(b)));
  const files = await Promise.all(names.map(async n => ({ name: n, path: path.join(dir, n), content: await fs.readFile(path.join(dir, n), 'utf8') })));
  const hasData = await fs.stat(path.join(dir, 'data')).then(s => s.isDirectory(), () => false);
  let project = null;
  try { project = JSON.parse(await fs.readFile(path.join(dir, 'esp32studio.json'), 'utf8')); } catch { /* sin archivo o roto */ }
  return { dir, name: path.basename(dir), files, hasData, project };
}

ipcMain.handle('fs:open', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Abrir sketch', filters: [{ name: 'Sketch', extensions: ['ino'] }], properties: ['openFile'] });
  return r.canceled ? null : readSketch(path.dirname(r.filePaths[0]));
});
ipcMain.handle('fs:reopen', (_e, dir) => readSketch(dir).catch(e => { console.error('reopen', dir, e.message); return null; }));
ipcMain.handle('fs:new', async () => {
  const r = await dialog.showSaveDialog(win, { title: 'Nombre del nuevo sketch', buttonLabel: 'Crear' });
  if (r.canceled) return null;
  const dir = r.filePath.replace(/\.ino$/i, '');
  const name = path.basename(dir);
  if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(name)) return { error: 'El nombre solo puede tener letras, números, _ . - y sin espacios.' };
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, name + '.ino');
  await fs.writeFile(file, 'void setup() {\n  Serial.begin(115200);\n}\n\nvoid loop() {\n  Serial.println("Hola desde Esp32Studio");\n  delay(1000);\n}\n', { flag: 'wx' }).catch(() => {});
  return readSketch(dir);
});
ipcMain.handle('fs:write', (_e, file, content) => fs.writeFile(file, content, 'utf8'));
// Lee archivos de la carpeta de compilación (partitions.csv) y comprueba si existe el .elf.
const inBuild = f => path.resolve(f).startsWith(path.join(app.getPath('userData'), 'build') + path.sep);
ipcMain.handle('fs:readBuild', (_e, file) => (inBuild(file) ? fs.readFile(file, 'utf8').catch(() => null) : null));
// Editor de particiones: "usar la del menú" borra solo partitions.csv de la carpeta del sketch.
ipcMain.handle('fs:removePartitions', (_e, dir) => fs.rm(path.join(dir, 'partitions.csv'), { force: true }));
ipcMain.handle('fs:exists', (_e, file) => fs.stat(file).then(() => true, () => false));
// Tamaño total de la carpeta data/ del sketch.
ipcMain.handle('fs:dataSize', async (_e, dir) => {
  let total = 0;
  const walk = async d => { for (const e of await fs.readdir(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) await walk(p); else total += (await fs.stat(p)).size; } };
  await walk(path.join(dir, 'data'));
  return total;
});
// esp32studio.json: placa, opciones y librerías del proyecto. Solo escribe si cambió.
ipcMain.handle('fs:writeProject', async (_e, dir, data) => {
  const file = path.join(dir, 'esp32studio.json');
  const txt = JSON.stringify(data, null, 2) + '\n';
  if ((await fs.readFile(file, 'utf8').catch(() => '')) !== txt) await fs.writeFile(file, txt, 'utf8');
});
ipcMain.handle('fs:newFile', async (_e, dir) => {
  const r = await dialog.showSaveDialog(win, { title: 'Nuevo archivo (ej: config.h, sensores.cpp)', defaultPath: path.join(dir, 'config.h'),
    filters: [{ name: 'C/C++', extensions: ['h', 'hpp', 'cpp', 'c', 'ino'] }] });
  if (r.canceled) return null;
  const file = r.filePath;
  if (path.dirname(file) !== dir || !SKETCH_EXT.includes(path.extname(file).toLowerCase())) return { error: 'Guárdalo dentro de la carpeta del sketch, con extensión .h, .cpp, .c o .ino' };
  await fs.writeFile(file, '', { flag: 'wx' }).catch(() => {});
  return { name: path.basename(file), path: file, content: await fs.readFile(file, 'utf8') };
});
// Crea un sketch nuevo con los archivos de una plantilla.
ipcMain.handle('fs:fromTemplate', async (_e, files) => {
  const r = await dialog.showSaveDialog(win, { title: 'Nombre del nuevo sketch', buttonLabel: 'Crear' });
  if (r.canceled) return null;
  const dir = r.filePath.replace(/\.ino$/i, '');
  const name = path.basename(dir);
  if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(name)) return { error: 'El nombre solo puede tener letras, números, _ . - y sin espacios.' };
  await fs.mkdir(dir, { recursive: true });
  const write = (f, c) => fs.writeFile(path.join(dir, f), c, { flag: 'wx' }).catch(() => {}); // nunca pisa archivos existentes
  for (const [f, c] of Object.entries(files)) {
    if (f.includes('/')) await fs.mkdir(path.join(dir, path.dirname(f)), { recursive: true }); // ej: data/index.html
    await write(f === 'main.ino' ? name + '.ino' : f, c);
  }
  if (files['secrets.h']) await write('.gitignore', 'secrets.h\n');
  return readSketch(dir);
});
// Lee OTA_PASS de secrets.h para no pedir la clave cada vez.
ipcMain.handle('fs:otaPass', async (_e, dir) => {
  const txt = await fs.readFile(path.join(dir, 'secrets.h'), 'utf8').catch(() => '');
  return txt.match(/#define\s+OTA_PASS\s+"([^"]*)"/)?.[1] ?? '';
});

// Monitor por WiFi: TCP al puerto 23 del ESP32 (NetSerial de la plantilla OTA).
let tcp = null;
ipcMain.handle('tcp:open', (_e, host) => new Promise(resolve => {
  tcp?.destroy();
  const sock = net.connect({ host, port: 23, timeout: 4000 });
  tcp = sock;
  sock.once('connect', () => { sock.setTimeout(0); resolve(true); });
  sock.on('data', d => send('tcp:data', d.toString()));
  sock.once('timeout', () => sock.destroy(new Error('timeout')));
  sock.once('error', () => resolve(false));
  sock.once('close', () => { if (tcp === sock) { tcp = null; send('tcp:closed'); } });
}));
ipcMain.handle('tcp:send', (_e, text) => tcp?.write(text));
ipcMain.handle('tcp:close', () => { const s = tcp; tcp = null; s?.destroy(); });

ipcMain.handle('dlg:zip', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Librería (.zip)', filters: [{ name: 'ZIP', extensions: ['zip'] }], properties: ['openFile'] });
  return r.canceled ? null : r.filePaths[0];
});
// Guarda texto (monitor .txt, gráfica .csv) donde el usuario elija en el diálogo.
ipcMain.handle('dlg:saveText', async (_e, name, content) => {
  if (typeof name !== 'string' || typeof content !== 'string') return false;
  const ext = path.extname(name).slice(1) || 'txt';
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), path.basename(name)), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
  if (r.canceled || !r.filePath) return false;
  await fs.writeFile(r.filePath, content, 'utf8');
  return true;
});
ipcMain.handle('app:buildDir', () => path.join(app.getPath('userData'), 'build'));
ipcMain.handle('data:recommended', () => require('./renderer/recommended.json'));
// Última versión publicada en GitHub (solo lectura; la app no descarga nada sola).
ipcMain.handle('app:latest', async () => {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'Esp32Studio' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { current: app.getVersion() };
    const j = await r.json();
    return { current: app.getVersion(), latest: String(j.tag_name || '').replace(/^v/, ''), url: j.html_url };
  } catch { return { current: app.getVersion() }; }
});
ipcMain.handle('open:url',(_e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { procs.forEach(p => p.kill()); app.quit(); });
