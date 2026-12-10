// Copia el arduino-cli instalado en esta PC a vendor/ para meterlo en el instalador (Windows o Linux).
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const exe = process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli';
let src = process.env.ARDUINO_CLI;
if (!src) {
  try { src = execFileSync(process.platform === 'win32' ? 'where' : 'which', ['arduino-cli'], { encoding: 'utf8' }).split(/\r?\n/)[0].trim(); } catch {}
}
if (!src || !fs.existsSync(src)) {
  console.error('No encontré arduino-cli. Instálalo o pon su ruta en la variable ARDUINO_CLI.');
  process.exit(1);
}
const version = execFileSync(src, ['version', '--json'], { encoding: 'utf8' });
const dst = path.join(__dirname, '..', 'vendor');
fs.mkdirSync(dst, { recursive: true });
fs.copyFileSync(src, path.join(dst, exe));
fs.chmodSync(path.join(dst, exe), 0o755);
console.log('arduino-cli', JSON.parse(version).VersionString, 'copiado desde', src);
