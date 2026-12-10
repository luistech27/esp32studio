// Compila cada plantilla con arduino-cli. Uso: node test/compile-templates.js [fqbn...]
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { TEMPLATES, forBoard } = require('../renderer/templates.js');
const Boards = require('../renderer/boards.js');

const boards = process.argv.slice(2).length ? process.argv.slice(2) : ['esp32:esp32:esp32'];
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'esp32studio-tpl-'));
let bad = 0;
const only = process.env.ONLY?.split(','); // ONLY=ble-uart,ble-scan para probar algunas
for (const t of TEMPLATES.filter(t => !only || only.includes(t.id))) {
  for (const fqbn of boards) {
    if (t.boards && !t.boards.includes(fqbn.split(':')[2])) continue; // plantilla solo para ciertas placas
    if (!t.any && !fqbn.startsWith('esp32:')) continue; // sin "any": usa WiFi/Bluetooth del ESP32
    // Una carpeta por placa: las plantillas de robótica llevan los pines de cada placa.
    const name = 'tpl_' + t.id.replace(/\W/g, '_') + '_' + fqbn.replace(/\W/g, '_');
    const dir = path.join(root, name);
    const b = Boards.BOARDS.find(x => x.fqbn === fqbn) || Boards.byId('esp32');
    for (const [file, content] of Object.entries(forBoard(t, b))) {
      fs.mkdirSync(path.join(dir, path.dirname(file)), { recursive: true }); // data/index.html
      fs.writeFileSync(path.join(dir, file === 'main.ino' ? name + '.ino' : file), content);
    }
    try {
      // build-path propio por placa: arduino-cli falla al reusar la carpeta con otra placa.
      const build = path.join(root, 'build', t.id + '-' + fqbn.replace(/\W/g, '_'));
      execFileSync('arduino-cli', ['compile', '-b', fqbn, '--no-color', '--build-path', build, dir], { stdio: 'pipe', maxBuffer: 1 << 26 });
      console.log('ok   ', t.id, fqbn);
    } catch (e) {
      bad++;
      console.log('FALLO', t.id, fqbn, '\n', (String(e.stdout) + String(e.stderr)).split('\n').filter(l => /error/i.test(l)).slice(0, 5).join('\n'));
    }
  }
}
fs.rmSync(root, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
