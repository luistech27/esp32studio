// Prueba de arranque: abre la app de verdad, espera al editor y saca una captura (smoke.png).
// Uso: npm run smoke  (en Linux sin pantalla: xvfb-run -a npm run smoke)
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const electron = require('electron');

const root = path.join(__dirname, '..');
const script = path.join(os.tmpdir(), 'esp32studio-smoke.js');
fs.writeFileSync(script, `(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 60 && !window.monaco; i++) await wait(500);
  const fails = [];
  if (!window.monaco) fails.push('no cargó el editor');
  if (typeof Plot?.feed !== 'function') fails.push('no cargó la gráfica');
  if (!document.querySelector('.status').innerText.includes('Luchotekk.Company')) fails.push('falta el pie');
  return fails.length ? 'FALLO ' + fails.join(', ') : 'ok ' + api.platform;
})()`);
const args = [root, `--shot=${path.join(root, 'smoke.png')}`, `--eval=${script}`, '--wait=2000'];
if (process.platform === 'linux') args.push('--no-sandbox'); // en CI el ayudante del sandbox no tiene permisos de root
const r = spawnSync(electron, args, { encoding: 'utf8', timeout: 90000 });
const line = (r.stdout || '').split('\n').find(l => l.startsWith('[eval]')) || '';
console.log(line || (r.stdout + r.stderr).slice(-1500));
process.exit(/^\[eval\] ok/.test(line) ? 0 : 1);
