// Compila el ejemplo de cada ficha de componente para las placas pedidas.
// Uso: node test/compile-components.js esp32c6 uno pico   (ids de renderer/boards.js)
// Las librerías se instalan en una carpeta temporal: no toca las tuyas.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Boards = require('../renderer/boards.js');
const Components = require('../renderer/components.js');
const recommended = require('../renderer/recommended.json');

const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['esp32c6'];
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'esp32studio-fichas-'));
const env = { ...process.env, ARDUINO_DIRECTORIES_USER: path.join(root, 'sketchbook') };
const cli = args => execFileSync('arduino-cli', args, { env, stdio: 'pipe', maxBuffer: 1 << 26 }).toString();
let bad = 0;
for (const id of ids) {
  const b = Boards.byId(id);
  const fichas = Components.FICHAS.map(f => Components.forBoard(f, id, recommended.find(m => m.module === f.module)?.libs || []));
  const libs = [...new Set(fichas.flatMap(f => f.libs))];
  if (libs.length) cli(['lib', 'install', ...libs]);
  fichas.forEach((f, i) => {
    const name = `ficha${i}_${id.replace(/\W/g, '')}`;
    const dir = path.join(root, name);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, name + '.ino'), f.code);
    try {
      cli(['compile', '-b', b.fqbn, '--build-path', path.join(root, 'build', name), dir]);
      console.log('ok   ', id, f.module);
    } catch (e) {
      bad++;
      console.log('FALLO', id, f.module, '\n', (String(e.stdout) + String(e.stderr)).split('\n').filter(l => /error/i.test(l)).slice(0, 4).join('\n'));
    }
  });
}
fs.rmSync(root, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
