// Compila un sketch con una partitions.csv hecha por el editor y revisa que el núcleo la use.
// Uso: node test/compile-partitions.js [fqbn]
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Flash = require('../renderer/flash.js');

const fqbn = process.argv[2] || 'esp32:esp32:esp32c6';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'esp32studio-part-'));
let bad = 0;
for (const [kb, ota] of [[1280, true], [3072, false]]) {
  const name = `part_${kb}_${ota ? 'ota' : 'sinota'}`;
  const dir = path.join(root, name);
  const build = path.join(root, 'build', name);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, name + '.ino'), 'void setup() {}\nvoid loop() {}\n');
  const t = Flash.makeTable(kb, ota);
  fs.writeFileSync(path.join(dir, 'partitions.csv'), t.csv);
  try {
    const out = execFileSync('arduino-cli', ['compile', '-b', fqbn, '--no-color', '--build-path', build,
      '--build-property', 'upload.maximum_size=' + Flash.appSize(t.csv), dir], { stdio: 'pipe', maxBuffer: 1 << 26 }).toString();
    const used = Flash.parse(fs.readFileSync(path.join(build, 'partitions.csv'), 'utf8'));
    const max = out.match(/(\d+) bytes\.?\s*$/m)?.[1]; // "… máximo es N bytes" / "Maximum is N bytes"
    if (JSON.stringify(used) !== JSON.stringify(Flash.parse(t.csv))) throw new Error('el núcleo no usó la tabla del sketch');
    if (!out.includes(String(t.app))) throw new Error('el límite del programa no es ' + t.app + ' (dice ' + max + ')');
    console.log('ok   ', name, fqbn);
  } catch (e) {
    bad++;
    console.log('FALLO', name, fqbn, '\n', e.message, String(e.stdout || '').split('\n').filter(l => /error/i.test(l)).slice(0, 4).join('\n'));
  }
}
fs.rmSync(root, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
