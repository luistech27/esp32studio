// Compila cada plantilla con arduino-cli. Uso: node test/compile-templates.js [fqbn...]
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { TEMPLATES } = require('../renderer/templates.js');

const boards = process.argv.slice(2).length ? process.argv.slice(2) : ['esp32:esp32:esp32'];
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'esp32studio-tpl-'));
let bad = 0;
const only = process.env.ONLY?.split(','); // ONLY=ble-uart,ble-scan para probar algunas
for (const t of TEMPLATES.filter(t => !only || only.includes(t.id))) {
  const dir = path.join(root, 'tpl_' + t.id);
  fs.mkdirSync(dir);
  for (const [name, content] of Object.entries(t.files)) {
    fs.mkdirSync(path.join(dir, path.dirname(name)), { recursive: true }); // data/index.html
    fs.writeFileSync(path.join(dir, name === 'main.ino' ? 'tpl_' + t.id + '.ino' : name), content);
  }
  for (const fqbn of boards) {
    if (t.boards && !t.boards.includes(fqbn.split(':')[2])) continue; // plantilla solo para ciertas placas
    if (!t.any && !fqbn.startsWith('esp32:')) continue; // sin "any": usa WiFi/Bluetooth del ESP32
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
