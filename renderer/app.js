/* global monaco, Errors, api, Boards, Components */
const $ = id => document.getElementById(id);
const store = { get: (k, d) => localStorage.getItem(k) ?? d, set: (k, v) => localStorage.setItem(k, v) };

const BOARDS = Boards.BOARDS;
const EXE = api.platform === 'win32' ? '.exe' : ''; // herramientas del núcleo
const USB_CHIPS = { '303A': 'USB nativo ESP32', '1A86': 'CH340', '10C4': 'CP210x', '0403': 'FTDI' };
const SYSTEM_HEADERS = /^(Arduino|stdio|stdlib|string|math|stdint|stdbool|stddef|time|ctype|limits|assert|algorithm|vector|map|string|functional|memory|cstring|cstdlib|cmath|pgmspace|sdkconfig)\.h$|\/|^(esp_|freertos|driver|soc|hal|nvs|lwip|mbedtls|rom)/i;

let editor = null;
let sketch = null;            // { dir, name, files:[{name,path,content}] }
const models = new Map();     // path -> { model, saved }
let currentPath = null;
let ports = [];
let busy = false;
let recommended = [];
let installedNames = new Map(); // nombre -> versión
const manualIps = new Set(store.get('manualIps', '').split(',').filter(Boolean));

// ---------- Salida ----------
const out = $('out');
function log(text, cls) {
  const s = document.createElement('span');
  if (cls) s.className = cls;
  s.textContent = text;
  out.append(s);
  out.scrollTop = out.scrollHeight;
}
function showBottom(tab) {
  document.querySelectorAll('[data-btab]').forEach(b => b.classList.toggle('active', b.dataset.btab === tab));
  document.querySelectorAll('.btab').forEach(t => (t.hidden = t.id !== 'btab-' + tab));
  if (tab === 'plot') Plot.draw();
}
let streamId = 0;
let streamBuf = '';
api.onCliOut(({ id, text }) => { if (id === streamId) { streamBuf += text; log(text); } });

// Corre arduino-cli mostrando la salida; devuelve { code, text }.
async function run(args, opts) {
  streamId++;
  streamBuf = '';
  showBottom('out');
  log('\n> arduino-cli ' + args.map(a => (a.startsWith('password=') ? 'password=***' : a)).join(' ') + '\n', 'ok-line');
  const code = await api.cliStream(streamId, args, opts);
  if (code === -2) noCli();
  return { code, text: streamBuf };
}
async function runOta(platformPath, ip, pass, bin, fsImage) {
  streamId++;
  streamBuf = '';
  showBottom('out');
  log(`\n> espota -i ${ip} -f ${bin}${pass ? ' -a ***' : ''}${fsImage ? ' -s' : ''}\n`, 'ok-line');
  const code = await api.otaStream(streamId, platformPath, ip, pass, bin, fsImage);
  return { code, text: streamBuf };
}
function noCli() {
  banner('No se encontró <b>arduino-cli</b>. Instálalo y reinicia Esp32Studio.', 'Descargar arduino-cli', () => api.openUrl('https://arduino.github.io/arduino-cli/latest/installation/'));
}
function banner(html, btnText, onClick) {
  const b = $('banner');
  b.innerHTML = '<span></span>';
  b.firstChild.innerHTML = html;
  if (btnText) { const btn = document.createElement('button'); btn.textContent = btnText; btn.onclick = onClick; b.append(btn); }
  b.hidden = false;
}

// ---------- Diagnóstico de errores ----------
function showDiag(text) {
  const d = $('diag');
  d.innerHTML = '';
  const b = board();
  // Consejos que solo aplican a otra familia (p. ej. cambiar la partición en un Arduino UNO) no se muestran.
  for (const r of Errors.explain(text).filter(r => !r.only || r.only === b.family).filter(r => r.action?.type !== 'partition' || b.partitions)) {
    const el = document.createElement('div');
    el.className = 'diag';
    el.innerHTML = '<div><b></b><span></span></div>';
    el.querySelector('b').textContent = '💡 ' + r.title;
    el.querySelector('span').textContent = r.fix;
    if (r.action) {
      const btn = document.createElement('button');
      btn.textContent = r.action.label;
      btn.onclick = () => doAction(r.action);
      el.append(btn);
    }
    d.append(el);
  }
}
function doAction(a) {
  if (a.type === 'partition') { $('partition').value = a.value; store.set('partition', a.value); updateStatus(); compile(false); }
  if (a.type === 'search') findHeader(a.value);
  if (a.type === 'board') setBoard(a.value, 'por el error de carga');
}

// ---------- Placa / puerto ----------
function board() { return BOARDS.find(b => b.id === $('board').value) || BOARDS[0]; }
function fqbn() {
  const b = board();
  const opts = [];
  if (b.partitions && $('partition').value !== 'default') opts.push('PartitionScheme=' + $('partition').value);
  if (b.nativeUsb && $('cdc').checked) opts.push('CDCOnBoot=cdc');
  if (!opts.length) return b.fqbn;
  return b.fqbn + (b.fqbn.split(':').length > 3 ? ',' : ':') + opts.join(','); // el Nano ya trae cpu=…
}
function updateStatus() {
  const b = board();
  $('cdcWrap').hidden = !b.nativeUsb;
  $('partition').closest('label').hidden = !b.partitions;
  const custom = b.partitions && window.V4?.customPart();
  $('partition').disabled = !!custom;
  $('partition').title = custom ? 'El sketch tiene su propio partitions.csv (pestaña Proyecto)' : '';
  $('onlyEspText').textContent = 'Solo compatibles con ' + famShort();
  $('stBoard').textContent = `${b.name} · ${$('port').value || 'sin puerto'} · ${fqbn()}`;
  // Sin puerto: el selector se marca y Cargar se apaga y dice qué falta.
  const none = !$('port').value || $('port').value === '__ip';
  $('port').classList.toggle('need', none);
  $('btnUpload').classList.toggle('dim', none);
  $('btnUpload').textContent = none ? 'Elige un puerto' : '→ Cargar';
}
function setCount(name, n) {
  const c = $('cnt-' + name);
  c.textContent = n;
  c.hidden = !n;
}
async function refreshPorts() {
  const [r, names] = await Promise.all([api.cliJson(['board', 'list', '--discovery-timeout', '3s']), api.portNames()]); // la red (mDNS) tarda más que USB
  if (r.error === 'NO_CLI') return noCli();
  portMatches = Object.fromEntries((r.data?.detected_ports || []).map(p => [p.port.address, p.matching_boards]));
  ports = (r.data?.detected_ports || []).map(p => p.port).filter(p => p.protocol === 'serial' || p.protocol === 'network');
  for (const ip of manualIps) if (!ports.some(p => p.address === ip)) ports.push({ address: ip, protocol: 'network', properties: {} });
  const sel = $('port');
  // "Escribir IP…" no es un puerto: tras escribir la IP manda la guardada (si no, con un USB conectado se elegía el COM).
  const prev = (sel.value !== '__ip' && sel.value) || store.get('port', '');
  sel.innerHTML = '<option value="">— ninguno —</option>';
  for (const p of ports) {
    const vid = (p.properties?.vid || '').replace(/^0x/i, '').toUpperCase();
    const net = p.protocol === 'network';
    const win = names[p.address];
    const extra = USB_CHIPS[vid] || (win?.bt ? 'Bluetooth' + (win.btIncoming ? ' (entrante, usa el otro)' : '') : win?.name?.slice(0, 30));
    const label = net ? `📶 ${(p.properties?.hostname || 'WiFi').replace(/\.local\.?$/, '')} (${p.address})` : (win?.bt ? '🔵 ' : '') + p.address + (extra ? ` · ${extra}` : '');
    const o = new Option(label, p.address);
    o.dataset.vid = vid;
    if (net) o.dataset.net = '1';
    sel.append(o);
  }
  sel.append(new Option('📶 Escribir IP…', '__ip'));
  if (ports.some(p => p.address === prev)) sel.value = prev;
  else {
    // Una sola placa USB conectada (con VID: no cuenta el COM fijo de la PC ni Bluetooth): se elige sola.
    const usb = ports.filter(p => p.protocol === 'serial' && p.properties?.vid && !names[p.address]?.bt);
    if (usb.length === 1) { sel.value = usb[0].address; store.set('port', sel.value); }
  }
  onPortChange();
}
// Al conectar o desconectar un USB se actualiza la lista sola (no mientras compila o carga: la placa se reinicia).
let portsPending = false;
api.onPortsChanged(() => { if (busy) portsPending = true; else refreshPorts(); });
function isNet() { return $('port').selectedOptions[0]?.dataset.net === '1'; }
let portMatches = {};
let lastDetected = '';
function onPortChange(ev) {
  $('ipInput').hidden = $('port').value !== '__ip';
  if ($('port').value === '__ip') return $('ipInput').focus();
  // Si el USB dice qué placa es (UNO, Mega y Pico originales), se elige sola; una vez por puerto.
  const opt = $('port').selectedOptions[0];
  const found = opt?.value && Boards.fromUsb(portMatches[opt.value], opt.dataset.vid, ports.find(p => p.address === opt.value)?.properties?.pid);
  if (found && found !== board().id && lastDetected !== opt.value + found) {
    lastDetected = opt.value + found;
    setBoard(found, `en ${opt.value} (por su USB)`);
  }
  // Si la placa se desconectó un momento no se olvida su puerto; solo se guarda vacío si lo eliges tú.
  if ($('port').value || ev) store.set('port', $('port').value);
  const vid = $('port').selectedOptions[0]?.dataset.vid;
  // Placas con USB nativo necesitan CDC On Boot para que Serial salga por ese USB.
  if (vid) $('cdc').checked = vid === '303A';
  updateStatus();
}

function onBoardChange() {
  store.set('board', $('board').value);
  updateStatus();
  window.V4?.renderPins();
  renderTemplates();
  renderRec(); // las fichas muestran los pines de la placa
  checkCore();
}
function setBoard(id, why) {
  if (!Boards.byId(id) || id === board().id) return;
  $('board').value = id;
  log(`\n🔍 Placa detectada ${why}: ${board().name}\n`, 'ok-line');
  onBoardChange();
}
// Pregunta a la placa qué es: esptool (cualquier ESP32, aunque tenga CH340) y si no, avrdude (Nano/UNO/Mega).
async function detectBoard() {
  const port = $('port').value;
  if (!port || port === '__ip' || isNet()) { $('port').focus(); return log('Elige primero el puerto USB de la placa.\n', 'err-line'); }
  if (busy) return;
  busy = true;
  $('btnDetect').disabled = true;
  showBottom('out');
  log(`\n🔍 Detectando la placa en ${port} (se reinicia un momento)…\n`, 'ok-line');
  if (monOn) await stopMonitor();
  const r = await api.probeBoard(port, board().id);
  busy = false;
  $('btnDetect').disabled = false;
  if (r.board && Boards.byId(r.board)) {
    if (r.board === board().id) log(`✔ Es ${board().name} (${r.detail}), la que ya tenías elegida.\n`, 'ok-line');
    else setBoard(r.board, `en ${port} (${r.detail})`);
  } else log(`No pude reconocerla. ${r.detail || ''} Si es un Pico, desconéctalo y conéctalo con BOOTSEL apretado. Si no, elige la placa en la lista.\n`, 'err-line');
}

// ---------- Núcleo de la placa (ESP32, AVR o Pico) ----------
let coreBanner = false;
async function checkCore() {
  const fam = Boards.familyOf(board());
  $('stCore').textContent = '';
  const r = await api.cliJson(['core', 'list']);
  if (r.error === 'NO_CLI') return noCli();
  if (fam !== Boards.familyOf(board())) return; // cambiaron de placa mientras tanto
  const core = (r.data?.platforms || []).find(p => p.id === fam.core);
  if (coreBanner) { $('banner').hidden = true; coreBanner = false; }
  if (core) {
    $('stCore').textContent = `Núcleo ${fam.name.replace(/ \(.*/, '')} ${core.installed_version || ''}`;
    return;
  }
  $('stCore').textContent = `Núcleo ${fam.name.replace(/ \(.*/, '')} no instalado`;
  coreBanner = true;
  banner(`Falta el soporte de placas <b>${fam.name}</b> (${fam.size}, solo una vez).`, 'Instalar soporte', async () => {
    $('banner').hidden = true;
    coreBanner = false;
    await run(['core', 'update-index']);
    const { code } = await run(['core', 'install', fam.core]);
    log(code === 0 ? `\n✔ Soporte ${fam.name} instalado\n` : '\n✖ No se pudo instalar\n', code === 0 ? 'ok-line' : 'err-line');
    checkCore();
  });
}

// ---------- Editor y archivos ----------
function loadMonaco() {
  return new Promise(resolve => {
    const vs = new URL('../node_modules/monaco-editor/min/vs', location.href).href;
    // Ruta absoluta para los workers: con la relativa Monaco los busca en file:///node_modules y corre todo en el hilo principal.
    window.MonacoEnvironment = { getWorkerUrl: () => vs + '/base/worker/workerMain.js' };
    require.config({ paths: { vs } });
    require(['vs/editor/editor.main'], () => {
      monaco.editor.defineTheme('esp', {
        base: 'vs-dark', inherit: true, rules: [],
        colors: { 'editor.background': '#0b1020', 'editor.lineHighlightBackground': '#16203d', 'editorLineNumber.foreground': '#4a5784' },
      });
      editor = monaco.editor.create($('editor'), { theme: 'esp', fontSize: 14, minimap: { enabled: false }, glyphMargin: true, automaticLayout: true, tabSize: 2, scrollBeyondLastLine: false });
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, saveAll);
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyR, () => compile(false));
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyU, () => compile(true));
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyO, openSketch);
      Snippets.register(monaco);
      resolve();
    });
  });
}
function langOf(name) { return /\.(ino|h|hpp|cpp|c)$/i.test(name) ? 'cpp' : 'plaintext'; }

function setSketch(s) {
  if (!s) return;
  if (s.error) return alert(s.error);
  if (!s.files.some(f => f.name === s.name + '.ino')) alert(`Ojo: el archivo principal debe llamarse ${s.name}.ino (igual que su carpeta) o no va a compilar.`);
  if (!s.files.length) return;
  models.forEach(m => m.model.dispose());
  models.clear();
  sketch = s;
  store.set('sketch', s.dir);
  for (const f of s.files) addModel(f);
  $('sketchName').textContent = s.name;
  $('empty').hidden = true;
  renderFiles();
  openFile(s.files[0].path);
  document.title = s.name + ' — Esp32Studio';
  window.V4?.sketchOpened(s);
}
function addModel(f) {
  const model = monaco.editor.createModel(f.content, langOf(f.name), monaco.Uri.file(f.path));
  const entry = { model, saved: model.getAlternativeVersionId(), name: f.name, path: f.path };
  model.onDidChangeContent(renderFiles);
  models.set(f.path, entry);
}
function isDirty(e) { return e.model.getAlternativeVersionId() !== e.saved; }
function renderFiles() {
  const ul = $('fileList');
  ul.innerHTML = '';
  for (const e of models.values()) {
    const li = document.createElement('li');
    li.textContent = e.name;
    li.title = e.path;
    li.tabIndex = 0;
    li.classList.toggle('active', e.path === currentPath);
    li.classList.toggle('dirty', isDirty(e));
    li.onclick = () => openFile(e.path);
    li.onkeydown = ev => ev.key === 'Enter' && openFile(e.path);
    ul.append(li);
  }
}
function openFile(p) {
  currentPath = p;
  editor.setModel(models.get(p).model);
  editor.focus();
  renderFiles();
}
async function saveAll() {
  for (const e of models.values()) {
    if (!isDirty(e)) continue;
    await api.writeFile(e.path, e.model.getValue());
    e.saved = e.model.getAlternativeVersionId();
  }
  renderFiles();
}
async function openSketch() { setSketch(await api.openSketch()); }
async function newSketch() { setSketch(await api.newSketch()); }

// ---------- Compilar / cargar ----------
// Carpeta de compilación propia por sketch+placa: arduino-cli en Windows falla al limpiar
// la carpeta compartida cuando cambias de placa, y así cada placa conserva su caché.
async function buildPathFor() {
  const key = sketch.dir + '|' + fqbn();
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return `${await api.buildDir()}/${sketch.name}-${(h >>> 0).toString(16)}`;
}
// Propiedades del núcleo para esta placa (rutas de espota, addr2line, mklittlefs, esptool…).
const propCache = new Map();
async function buildProps() {
  const key = sketch.dir + '|' + fqbn();
  if (!propCache.has(key)) {
    const r = await api.cliJson(['compile', '-b', fqbn(), '--show-properties=expanded', sketch.dir]);
    propCache.set(key, r.data?.builder_result?.build_properties || []);
  }
  const props = propCache.get(key);
  return k => props.find(l => l.startsWith(k + '='))?.slice(k.length + 1);
}
async function compile(upload) {
  if (busy) return;
  if (!sketch) return alert('Primero abre o crea un sketch.');
  const port = $('port').value;
  if (upload && (!port || port === '__ip')) { $('port').focus(); return log('Elige el puerto de la placa (COM o WiFi) en "Puerto" y vuelve a cargar.\n', 'err-line'); }
  const ota = upload && isNet();
  busy = true;
  $('btnVerify').disabled = $('btnUpload').disabled = true;
  $('diag').innerHTML = '';
  await saveAll();
  const wasMonitoring = monOn;
  if (upload && monOn) await stopMonitor(); // el monitor ocupa el puerto
  const buildPath = await buildPathFor();
  const args = ['compile', '-b', fqbn(), '--warnings', 'default', '--build-path', buildPath];
  // Tabla propia: el límite de tamaño del programa sale de ella, no del menú "Partición".
  const cp = board().partitions && window.V4?.customPart();
  if (cp) args.push('--build-property', 'upload.maximum_size=' + Flash.appSize(cp.model.getValue()));
  if (upload && !ota) args.push('-u', '-p', port);
  args.push(sketch.dir);
  const t0 = Date.now();
  let { code, text } = await run(args);
  showMem(code === 0 && Plot.memUsage(text));
  if (ota && code === 0) {
    // La carga va aparte con espota y el .bin ya compilado; la clave sale de secrets.h.
    const prop = await buildProps();
    const bin = `${buildPath}/${prop('build.project_name')}.bin`;
    ({ code, text } = await runOta(prop('runtime.platform.path'), port, await api.otaPass(sketch.dir), bin));
  }
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  if (code === 0) log(`\n✔ ${upload ? 'Cargado' : 'Compilado'} en ${secs} s\n`, 'ok-line');
  else log(`\n✖ Falló (${secs} s)\n`, 'err-line');
  showDiag(text); // también avisa cosas como librerías duplicadas aunque compile bien
  window.V4?.afterCompile(code === 0);
  busy = false;
  $('btnVerify').disabled = $('btnUpload').disabled = false;
  if (portsPending) { portsPending = false; refreshPorts(); }
  if (upload && code === 0 && wasMonitoring) {
    showBottom('mon');
    if (ota) return reopenWifiMonitor();
    await new Promise(r => setTimeout(r, 1500)); // espera a que el USB nativo reaparezca
    await api.monReopen();
  }
}

// Barras de flash y RAM en la barra de estado (rojo desde 90 %).
function showMem(m) {
  const st = $('stMem');
  st.hidden = !m;
  st.innerHTML = '';
  if (!m) return;
  for (const [label, v] of [['Flash', m.flash], ['RAM', m.ram]]) {
    if (!v) continue;
    const pct = Math.round(v.used / v.max * 100);
    const s = el('span', 'mem' + (pct >= 90 ? ' err' : pct >= 75 ? ' warn' : ''));
    s.title = `${label}: ${v.used.toLocaleString('es')} de ${v.max.toLocaleString('es')} bytes`;
    const bar = el('span', 'bar');
    bar.append(el('i'));
    bar.firstChild.style.width = Math.min(pct, 100) + '%';
    s.append(label, bar, pct + ' %');
    st.append(s);
  }
}

// ---------- Monitor serie ----------
let monOn = false;
const mon = $('mon');
let monText = ''; // todo lo recibido; el <pre> muestra esto o solo las líneas que coinciden con la búsqueda
let monAtLineStart = true;
function stamp() {
  const d = new Date();
  return `[${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, '0')}] `;
}
function monAppend(text) {
  let t = text;
  if ($('monTime').checked) {
    const ts = stamp();
    t = t.replace(/\r/g, '').split('\n').map((s, i) => ((i > 0 || monAtLineStart) && s ? ts + s : s)).join('\n');
  }
  if (text) monAtLineStart = text.endsWith('\n');
  monText += t;
  if (monText.length > 200000) monText = monText.slice(-150000);
  renderMon();
  if (/Brownout detector was triggered/i.test(text)) showDiag(text);
  window.V4?.watchCrash(text);
  Plot.feed(text);
}
let monQueued = false;
function renderMon() {
  if (monQueued) return;
  monQueued = true;
  requestAnimationFrame(() => {
    monQueued = false;
    const q = $('monFilter').value.trim().toLowerCase();
    mon.textContent = q ? monText.split('\n').filter(l => l.toLowerCase().includes(q)).join('\n') : monText;
    if ($('autoscroll').checked) mon.scrollTop = mon.scrollHeight;
  });
}
const fileStamp = () => new Date().toISOString().slice(0, 16).replace('T', '-').replace(':', '');
let serial = null; // { port, reader }
let wifiMon = false;
function monConnected(label) {
  monOn = true;
  monAppend(`\n--- Conectado a ${label} ---\n`);
  $('btnMon').textContent = 'Desconectar';
  $('monDot').classList.add('on');
}
async function startMonitor() {
  const portName = $('port').value;
  if (!portName || portName === '__ip') return alert('Elige el puerto (COM o WiFi).');
  if (isNet()) {
    if (!(await api.tcpOpen(portName))) {
      monAppend(`\n--- No se pudo conectar a ${portName}:23. ¿El sketch usa NetSerial (plantilla "OTA + Monitor por WiFi")? ---\n`);
      return false;
    }
    wifiMon = true;
    monConnected(`${portName} por WiFi`);
    return true;
  }
  try {
    await api.monTarget(portName);
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: Number($('baud').value) });
    // DTR y RTS juntos: no reinicia la placa y el USB nativo (S3/C3/C6) sí manda datos.
    await port.setSignals({ dataTerminalReady: true, requestToSend: true });
    serial = { port, reader: port.readable.getReader() };
  } catch (e) {
    monAppend(`\n--- No se pudo abrir ${portName}: ${e.message} ---\n`);
    // En Linux casi siempre es falta de permiso (grupo dialout), no un puerto ocupado.
    showDiag((api.platform === 'linux' ? `Permission denied: '${portName}' ` : 'could not open port ') + e.message);
    return;
  }
  monConnected(`${portName} @ ${$('baud').value}`);
  readLoop(serial);
  return true;
}
// Tras cargar por WiFi el ESP32 reinicia y tarda en volver a la red.
async function reopenWifiMonitor() {
  monAppend('\n--- Esperando a que el ESP32 vuelva a la red… ---\n');
  for (let i = 0; i < 12; i++) {
    await new Promise(r => setTimeout(r, 2500));
    if (monOn) return;
    if (await api.tcpOpen($('port').value)) { wifiMon = true; return monConnected(`${$('port').value} por WiFi`); }
  }
  monAppend('--- No volvió a conectarse; presiona Conectar ---\n');
}
api.onTcpData(monAppend);
api.onTcpClosed(() => {
  if (!wifiMon) return;
  if (monOn) monAppend('\n--- Se cerró la conexión WiFi ---\n');
  wifiMon = false;
  setMonOff();
});
async function readLoop(s) {
  const dec = new TextDecoder();
  try {
    for (;;) {
      const { value, done } = await s.reader.read();
      if (done) break;
      monAppend(dec.decode(value, { stream: true }));
    }
  } catch { if (monOn) monAppend('\n--- Se desconectó la placa ---\n'); }
  if (serial === s) { serial = null; await s.port.close().catch(() => {}); setMonOff(); }
}
async function monSend(text) {
  if (wifiMon) return api.tcpSend(text);
  if (!serial) return;
  const w = serial.port.writable.getWriter();
  await w.write(new TextEncoder().encode(text));
  w.releaseLock();
}
async function stopMonitor() {
  if (wifiMon) { wifiMon = false; setMonOff(); return api.tcpClose(); }
  const s = serial;
  serial = null;
  setMonOff();
  if (!s) return;
  await s.reader.cancel().catch(() => {});
  s.reader.releaseLock();
  await s.port.close().catch(() => {});
}
function setMonOff() {
  monOn = false;
  $('btnMon').textContent = 'Conectar';
  $('monDot').classList.remove('on');
}

// ---------- Librerías ----------
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
// ¿La librería declara la arquitectura de la placa elegida (esp32, avr, rp2040) o todas (*)?
const famShort = () => Boards.familyOf(board()).name.replace(/ \(.*/, '');
function espOk(arch) { const a0 = Boards.familyOf(board()).arch; return (arch || []).some(a => a === '*' || a.toLowerCase().includes(a0)); }

async function refreshInstalled() {
  const r = await api.cliJson(['lib', 'list']);
  installedNames = new Map((r.data?.installed_libraries || []).map(x => [x.library.name, x.library.version]));
  return r.data?.installed_libraries || [];
}
function installBtn(name) {
  const v = installedNames.get(name);
  const b = el('button', v ? '' : 'primary', v ? `Instalada ${v}` : 'Instalar');
  b.disabled = !!v;
  b.onclick = async () => {
    b.disabled = true;
    b.textContent = 'Instalando…';
    const { code } = await run(['lib', 'install', name]);
    await refreshInstalled();
    b.textContent = code === 0 ? `Instalada ${installedNames.get(name) || ''}` : 'Reintentar';
    b.disabled = code === 0;
    b.className = code === 0 ? '' : 'primary';
    if (code === 0 && sketch) scanIncludes();
  };
  return b;
}
function libLine(name, extra) {
  const line = el('div', 'libline');
  const left = el('span', null, name);
  if (extra) left.append(' ', extra);
  line.append(left, installBtn(name));
  return line;
}

function renderRec() {
  const q = $('recFilter').value.toLowerCase();
  const list = $('recList');
  list.innerHTML = '';
  for (const m of recommended) {
    const hay = (m.module + ' ' + m.libs.join(' ') + ' ' + m.headers.join(' ')).toLowerCase();
    if (q && !hay.includes(q)) continue;
    const c = el('div', 'card');
    const h = el('h4', null, m.module);
    c.append(h);
    const raw = Components.find(m.module);
    const f = raw && Components.forBoard(raw, board().id, m.libs);
    const libs = f ? f.libs : m.libs;
    if (!libs.length) c.append(el('p', null, f?.libs !== m.libs && m.libs.length ? `En ${board().name} no necesita instalar librería.` : 'No necesita librería.'));
    libs.forEach(n => c.append(libLine(n)));
    if (m.note && board().family === 'esp32') c.append(el('p', 'note', m.note)); // las notas actuales hablan del ESP32
    if (f) {
      h.append(el('span', 'badge info', 'Ficha'));
      const det = document.createElement('details');
      det.className = 'ficha';
      det.append(el('summary', null, `Cómo conectarlo a ${board().name}`));
      det.append(el('p', null, `Alimentación: ${f.volt} · ${f.bus}`));
      const t = el('table', 'pins');
      const head = el('tr');
      head.append(el('th', null, 'Módulo'), el('th', null, board().name));
      t.append(head);
      for (const [a, b] of f.wiring) { const tr = el('tr'); tr.append(el('td', null, a), el('td', null, b)); t.append(tr); }
      det.append(t);
      f.warn.forEach(w => det.append(el('p', 'warn-line', '⚠ ' + w)));
      const btn = el('button', 'primary', 'Crear ejemplo');
      btn.title = 'Crea un sketch nuevo con este ejemplo, ya con los pines de tu placa';
      btn.onclick = async () => {
        const s = await api.fromTemplate({ 'main.ino': f.code });
        if (s) setSketch(s);
      };
      det.append(btn);
      c.append(det);
    }
    list.append(c);
  }
  if (!list.children.length) list.append(el('p', 'hint', 'Ningún módulo coincide. Prueba en la pestaña Buscar.'));
}

async function search(q) {
  const list = $('searchList');
  list.innerHTML = '';
  list.append(el('p', 'hint', 'Buscando…'));
  const words = q.trim().split(/\s+/).filter(Boolean);
  let r = await api.cliJson(['lib', 'search', ...words]);
  if (!r.ok && /index/i.test(String(r.error))) { // primera vez: no hay índice descargado
    await api.cliJson(['lib', 'update-index']);
    r = await api.cliJson(['lib', 'search', ...words]);
  }
  list.innerHTML = '';
  if (!r.ok) return list.append(el('p', 'hint', 'Error: ' + r.error));
  let libs = r.data?.libraries || [];
  const total = libs.length;
  if ($('onlyEsp').checked) libs = libs.filter(l => espOk(l.latest?.architectures));
  // Primero: nombre exacto, luego las que lo contienen, y las hechas para ESP32.
  const ql = q.toLowerCase();
  const score = l => { const n = l.name.toLowerCase(); return (n === ql) * 4 + n.includes(ql) * 2 + /esp32/.test(n); };
  libs.sort((a, b) => score(b) - score(a));
  list.append(el('p', 'hint', `${libs.length} compatibles de ${total} encontradas` + (libs.length > 60 ? ' (mostrando 60)' : '')));
  for (const l of libs.slice(0, 60)) {
    const lt = l.latest || {};
    const c = el('div', 'card');
    const h = el('h4', null, l.name);
    const arch = lt.architectures || [];
    h.append(el('span', 'badge ' + (espOk(arch) ? 'ok' : 'err'), espOk(arch) ? (arch.includes('*') ? 'Todas las placas' : famShort() + ' ✓') : 'No declara ' + famShort()));
    c.append(h);
    c.append(el('p', null, `${lt.author || ''} · v${lt.version || '?'}`));
    if (lt.sentence) c.append(el('p', null, lt.sentence));
    const line = el('div', 'libline');
    if (lt.website) { const a = el('button', 'small', 'Web'); a.onclick = () => api.openUrl(lt.website); line.append(a); } else line.append(el('span'));
    line.append(installBtn(l.name));
    c.append(line);
    list.append(c);
  }
}

async function renderInstalled() {
  const list = $('installedList');
  list.innerHTML = '';
  const [all, upd] = await Promise.all([refreshInstalled(), api.cliJson(['lib', 'list', '--updatable'])]);
  const newer = new Map((upd.data?.installed_libraries || []).map(x => [x.library.name, x.release?.version]));
  const libs = all.filter(x => x.library.location === 'user');
  if (!libs.length) list.append(el('p', 'hint', 'No tienes librerías instaladas.'));
  if (newer.size) list.append(el('p', 'hint', `${newer.size} con versión nueva disponible.`));
  for (const x of libs) {
    const L = x.library;
    const c = el('div', 'card');
    const h = el('h4', null, L.name);
    h.append(el('span', 'badge info', 'v' + L.version));
    if (L.architectures && !espOk(L.architectures)) h.append(el('span', 'badge warn', 'No declara ' + famShort()));
    c.append(h);
    if (L.sentence) c.append(el('p', null, L.sentence));
    const line = el('div', 'libline');
    const nv = newer.get(L.name);
    if (nv) {
      const up = el('button', 'primary', `Actualizar a ${nv}`);
      up.onclick = async () => {
        up.disabled = true;
        up.textContent = 'Actualizando…';
        await run(['lib', 'install', `${L.name}@${nv}`]);
        renderInstalled();
      };
      line.append(up);
    } else line.append(el('span'));
    const del = el('button', null, 'Desinstalar');
    del.onclick = async () => {
      if (!confirm(`¿Desinstalar ${L.name}?`)) return;
      await run(['lib', 'uninstall', L.name]);
      renderInstalled();
    };
    line.append(del);
    c.append(line);
    list.append(c);
  }
}

async function installZip() {
  const zip = await api.pickZip();
  if (!zip) return;
  const { code } = await run(['lib', 'install', '--zip-path', zip], { unsafeInstall: true });
  log(code === 0 ? '\n✔ Librería instalada desde .zip\n' : '\n✖ No se pudo instalar el .zip (¿tiene la estructura de librería Arduino?)\n', code === 0 ? 'ok-line' : 'err-line');
  renderInstalled();
}

// Revisa los #include del sketch contra lo instalado.
async function scanIncludes() {
  const list = $('projectList');
  list.innerHTML = '';
  if (!sketch) return list.append(el('p', 'hint', 'Abre un sketch primero.'));
  await saveAll();
  const includes = new Set();
  for (const e of models.values()) for (const m of e.model.getValue().matchAll(/^\s*#\s*include\s*[<"]([^>"]+)[>"]/gm)) includes.add(m[1]);
  const local = new Set([...models.values()].map(e => e.name));
  const r = await api.cliJson(['lib', 'list', '--all', '--fqbn', board().fqbn]);
  const provides = new Map();
  for (const x of r.data?.installed_libraries || []) for (const h of x.library.provides_includes || []) provides.set(h, x.library);
  if (!includes.size) list.append(el('p', 'hint', 'El sketch no tiene #include.'));
  setCount('project', [...includes].filter(h => !local.has(h) && !provides.has(h) && !SYSTEM_HEADERS.test(h)).length);
  for (const h of includes) {
    const c = el('div', 'card');
    const t = el('h4', null, h);
    c.append(t);
    if (local.has(h)) t.append(el('span', 'badge ok', 'Archivo del sketch'));
    else if (provides.has(h)) {
      const L = provides.get(h);
      t.append(el('span', 'badge ok', L.location === 'user' ? 'Instalada' : 'Viene con ' + famShort()));
      c.append(el('p', null, `${L.name} v${L.version}`));
    } else if (SYSTEM_HEADERS.test(h)) t.append(el('span', 'badge info', 'Del sistema'));
    else {
      t.append(el('span', 'badge err', 'Falta'));
      const rec = recommended.find(m => m.headers.includes(h));
      if (rec) { c.append(el('p', null, 'Recomendada para ' + rec.module + ':')); rec.libs.forEach(n => c.append(libLine(n))); }
      else { const b = el('button', null, 'Buscar librería'); b.onclick = () => findHeader(h); c.append(b); }
    }
    list.append(c);
  }
}

// ---------- Plantillas ----------
function renderTemplates() {
  const list = $('tplList');
  list.innerHTML = '';
  const b = board();
  // Sin "any", las plantillas usan WiFi/Bluetooth del ESP32 y no se muestran para otras familias.
  for (const t of Templates.TEMPLATES.filter(t => t.any || b.family === 'esp32')) {
    const c = el('div', 'card');
    const h = el('h4', null, t.name);
    if (t.boards) h.append(el('span', 'badge warn', 'Solo ' + t.boards.map(id => BOARDS.find(b => b.id === id).name).join(', ')));
    c.append(h);
    c.append(el('p', null, t.desc));
    const files = Object.keys(t.files).map(f => (f === 'main.ino' ? '<sketch>.ino' : f)).join(', ');
    c.append(el('p', null, 'Archivos: ' + files));
    t.libs.forEach(n => c.append(libLine(n)));
    const line = el('div', 'libline');
    line.append(el('span'));
    const b = el('button', 'primary', 'Crear sketch');
    b.onclick = async () => {
      if (t.boards && !t.boards.includes(board().id) && !confirm(`Esta plantilla no funciona en ${board().name}. ¿Crearla de todos modos?`)) return;
      const s = await api.fromTemplate(Templates.forBoard(t, board()));
      if (!s) return;
      setSketch(s);
      const sec = [...models.values()].find(e => e.name === 'secrets.h');
      if (sec) {
        openFile(sec.path);
        showBottom('out');
        log('\nℹ Pon el nombre y la clave de tu WiFi en secrets.h (no se sube a GitHub). La primera carga va por USB.\n', 'ok-line');
      }
    };
    line.append(b);
    c.append(line);
    list.append(c);
  }
}

function showSide(tab) {
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab').forEach(t => (t.hidden = t.id !== 'tab-' + tab));
  if (tab === 'installed') renderInstalled();
  if (tab === 'project') scanIncludes();
  if (tab === 'pins') window.V4?.renderPins();
}
function findHeader(h) {
  const rec = recommended.find(m => m.headers.includes(h));
  if (rec) { $('recFilter').value = h; showSide('rec'); renderRec(); return; }
  $('searchQ').value = h.replace(/\.h(pp)?$/i, '');
  showSide('search');
  search($('searchQ').value);
}

// ---------- Arranque ----------
async function init() {
  for (const [fid, fam] of Object.entries(Boards.FAMILIES)) {
    const g = document.createElement('optgroup');
    g.label = fam.name;
    // Placas sin probar con hardware real: se dice en la lista (compilar sí está probado en la CI).
    for (const b of BOARDS.filter(x => x.family === fid)) g.append(new Option(b.name + (b.tested || fid === 'esp32' ? '' : ' (sin probar)'), b.id));
    $('board').append(g);
  }
  $('board').value = store.get('board', 'esp32');
  $('partition').value = store.get('partition', 'default');
  $('baud').value = store.get('baud', '115200');

  $('board').onchange = onBoardChange;
  $('btnDetect').onclick = detectBoard;
  $('partition').onchange = () => { store.set('partition', $('partition').value); updateStatus(); };
  $('cdc').onchange = updateStatus;
  $('port').onchange = onPortChange;
  $('baud').onchange = async () => { store.set('baud', $('baud').value); if (monOn) { await stopMonitor(); startMonitor(); } };
  $('btnPorts').onclick = refreshPorts;
  $('btnNew').onclick = $('emptyNew').onclick = newSketch;
  $('btnOpen').onclick = $('emptyOpen').onclick = openSketch;
  $('btnSave').onclick = saveAll;
  $('btnVerify').onclick = () => compile(false);
  $('btnUpload').onclick = () => compile(true);
  $('btnNewFile').onclick = async () => {
    if (!sketch) return;
    const f = await api.newFile(sketch.dir);
    if (!f) return;
    if (f.error) return alert(f.error);
    if (!models.has(f.path)) addModel(f);
    openFile(f.path);
  };
  $('btnMon').onclick = () => (monOn ? stopMonitor() : startMonitor());
  $('monFilter').oninput = renderMon;
  $('btnMonSave').onclick = () => monText && api.saveText(`monitor-${fileStamp()}.txt`, monText);
  $('btnPlotCsv').onclick = () => { const csv = Plot.csv(); if (csv) api.saveText(`grafica-${fileStamp()}.csv`, csv); };
  // Ajuste PID: cada deslizador manda "kp=1.20" al soltarlo; la plantilla "control PID" lo lee.
  for (const [k, label, max, step, def] of [['kp', 'Kp', 10, 0.05, 0.5], ['ki', 'Ki', 10, 0.05, 1], ['kd', 'Kd', 2, 0.01, 0], ['obj', 'Objetivo', 1000, 10, 300]]) {
    const wrap = el('label', 'pid-item');
    const out = el('span', 'pid-val');
    const inp = el('input');
    Object.assign(inp, { type: 'range', min: k === 'obj' ? -max : 0, max, step, value: store.get('pid.' + k, def) });
    inp.setAttribute('aria-label', label);
    const show = () => (out.textContent = `${label} ${inp.value}`);
    inp.oninput = show;
    inp.onchange = () => {
      store.set('pid.' + k, inp.value);
      if (!monOn) return log('\nℹ Conecta el monitor serie para mandar el ajuste PID a la placa.\n');
      monSend(`${k}=${inp.value}\n`);
    };
    show();
    wrap.append(out, inp);
    $('pidSliders').append(wrap);
  }
  $('monInput').onkeydown = e => {
    if (e.key !== 'Enter' || !monOn) return;
    monSend(e.target.value + $('eol').value.replace('\\r', '\r').replace('\\n', '\n'));
    e.target.value = '';
  };
  $('btnClear').onclick = () => {
    if (!$('btab-mon').hidden) { monText = ''; renderMon(); window.V4?.clearCrash(); }
    else if (!$('btab-ble').hidden) $('bleLog').textContent = '';
    else if (!$('btab-plot').hidden) Plot.clear();
    else { out.textContent = ''; $('diag').innerHTML = ''; }
  };
  document.querySelectorAll('[data-btab]').forEach(b => (b.onclick = () => showBottom(b.dataset.btab)));
  document.querySelectorAll('[data-tab]').forEach(b => (b.onclick = () => showSide(b.dataset.tab)));
  $('recFilter').oninput = renderRec;
  $('searchForm').onsubmit = e => { e.preventDefault(); if ($('searchQ').value.trim()) search($('searchQ').value); };
  $('onlyEsp').onchange = () => $('searchQ').value.trim() && search($('searchQ').value);
  $('btnZip').onclick = installZip;
  $('btnIndex').onclick = async () => { await run(['lib', 'update-index']); renderInstalled(); };
  $('btnScan').onclick = scanIncludes;
  $('ipInput').onkeydown = e => {
    if (e.key !== 'Enter') return;
    const ip = e.target.value.trim();
    if (!/^[\w.-]+$/.test(ip)) return;
    manualIps.add(ip);
    store.set('manualIps', [...manualIps].join(','));
    store.set('port', ip);
    e.target.value = '';
    refreshPorts();
  };
  window.onbeforeunload = e => { if ([...models.values()].some(isDirty)) { e.returnValue = false; saveAll().then(() => window.close()); } };

  updateStatus();
  recommended = await api.recommended();
  await loadMonaco();
  await refreshInstalled();
  renderRec();
  renderTemplates();
  const last = store.get('sketch'); // después de las listas: abrir el sketch lanza más consultas a arduino-cli
  if (last) setSketch(await api.reopenSketch(last));
  checkCore().then(checkUpdate);
  refreshPorts();
}

// Avisa si hay una versión más nueva en GitHub; solo si no hay otro aviso más importante.
async function checkUpdate() {
  const r = await api.latestRelease();
  if (!r.latest || !$('banner').hidden || !isNewer(r.latest, r.current)) return;
  banner(`Hay una versión nueva de Esp32Studio: <b>${r.latest.replace(/[^\w.-]/g, '')}</b> (tienes ${r.current}).`, 'Descargar', () => api.openUrl(r.url));
}
function isNewer(a, b) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}
init();
