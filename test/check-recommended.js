// Verifica que cada librería recomendada exista en el índice y declare ESP32 (o '*').
const { execFileSync } = require('node:child_process');
const list = require('../renderer/recommended.json');
let bad = 0;
for (const m of list) for (const name of m.libs) {
  const out = JSON.parse(execFileSync('arduino-cli', ['lib', 'search', name, '--json'], { maxBuffer: 1 << 28 }).toString());
  const lib = (out.libraries || []).find(l => l.name === name);
  if (!lib) { console.log('NO EXISTE  ', name); bad++; continue; }
  const arch = lib.latest.architectures || [];
  const ok = arch.some(a => a === '*' || a.toLowerCase().includes('esp32'));
  console.log(ok ? 'ok         ' : 'SIN ESP32  ', name, lib.latest.version, arch.join(','));
  if (!ok) bad++;
}
process.exit(bad ? 1 : 0);
