// Copia el arduino-cli.exe instalado en esta PC a vendor/ para meterlo en el instalador.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

let src = process.env.ARDUINO_CLI;
if (!src) {
  try { src = execFileSync('where', ['arduino-cli'], { encoding: 'utf8' }).split(/\r?\n/)[0].trim(); } catch {}
}
if (!src || !fs.existsSync(src)) {
  console.error('No encontré arduino-cli. Instálalo o pon su ruta en la variable ARDUINO_CLI.');
  process.exit(1);
}
const version = execFileSync(src, ['version', '--json'], { encoding: 'utf8' });
const dst = path.join(__dirname, '..', 'vendor');
fs.mkdirSync(dst, { recursive: true });
fs.copyFileSync(src, path.join(dst, 'arduino-cli.exe'));
console.log('arduino-cli', JSON.parse(version).VersionString, 'copiado desde', src);
