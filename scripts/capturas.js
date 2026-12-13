// Saca capturas de cada pantalla a docs/capturas/ (para el README o para explicar la app).
// Uso: node scripts/capturas.js   — la app usa el hook --shot/--eval de main.js.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const electron = require('electron');

const root = path.join(__dirname, '..');
const out = path.join(root, 'docs', 'capturas');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'esp32studio-capturas-'));
const sketch = path.join(tmp, 'MiEstacion');
fs.mkdirSync(sketch);
fs.writeFileSync(path.join(sketch, 'MiEstacion.ino'), `#include <WiFi.h>
#include <DHT.h>

#define LED 34      // GPIO34 es solo entrada: Esp32Studio avisa
#define SENSOR 4
DHT dht(SENSOR, DHT22);

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  dht.begin();
}

void loop() {
  float t = dht.readTemperature();
  Serial.printf("Temperatura: %.1f C\\n", t);
  digitalWrite(LED, t > 30);
  delay(2000);
}
`);
fs.mkdirSync(out, { recursive: true });

// Cada captura: nombre y código que deja la pantalla lista.
const prep = `const wait = ms => new Promise(r => setTimeout(r, ms));
  $('board').value = 'esp32'; $('board').onchange();
  setSketch(await api.reopenSketch(${JSON.stringify(sketch.replace(/\\/g, '/'))}));
  for (let i = 0; i < 40 && !$('tplList').children.length; i++) await wait(500); // las listas cargan tras consultar arduino-cli
  await wait(800);`;
const shots = {
  '1-editor-y-avisos': `showSide('rec'); for (let i = 0; i < 40 && ($('cnt-project').hidden || !$('recList').children.length); i++) await wait(500); window.V4.afterCompile(true); log('✔ Compilado en 41.2 s\\n', 'ok-line');`,
  '2-plantillas': `showSide('tpl');`,
  '3-mapa-de-pines': `showSide('pins');`,
  '4-buscar-librerias': `showSide('search'); $('searchQ').value = 'dht'; await search('dht');`,
  '5-librerias-instaladas': `showSide('installed'); for (let i = 0; i < 60 && !$('installedList').children.length; i++) await wait(500);`,
  '6-proyecto': `showSide('project'); for (let i = 0; i < 60 && !$('projectList').innerText.trim(); i++) await wait(500); await wait(1500);`,
  '7-monitor-serie': `showBottom('mon'); for (let i = 0; i < 6; i++) monAppend('Temperatura: ' + (24 + i * 0.3).toFixed(1) + ' C\\n');`,
  '8-bluetooth-ble': `showBottom('ble');`,
  '9-grafica': `showBottom('plot'); for (let i = 0; i < 160; i++) monAppend('Temperatura: ' + (24 + Math.sin(i / 9) * 3).toFixed(1) + ' C, Humedad=' + (55 + Math.cos(i / 13) * 8).toFixed(0) + '\\n');`,
  '10-fichas': `$('board').value = 'esp32c6'; onBoardChange(); showSide('rec');
    for (let i = 0; i < 40 && !$('recList').children.length; i++) await wait(500);
    $('recFilter').value = 'hc-sr04'; renderRec(); $('recList').querySelector('details').open = true;`,
  '11-robotica': `$('board').value = 'uno'; onBoardChange(); showSide('tpl');
    [...$('tplList').querySelectorAll('h4')].find(h => /Robótica/.test(h.textContent)).scrollIntoView();`,
  // Respuesta simulada de un PID: sube hasta el objetivo con un poco de sobrepaso.
  '12-ajuste-pid': `showBottom('plot'); $('pidPanel').open = true;
    for (let i = 0; i < 400; i++) { const v = 300 * (1 - Math.exp(-i / 35) * Math.cos(i / 18)); monAppend('Objetivo: 300 Velocidad: ' + v.toFixed(0) + ' Salida: ' + Math.min(255, 40 + (300 - v) * 0.9).toFixed(0) + '\\n'); }`,
  '13-particiones': `$('board').value = 'esp32c6'; onBoardChange(); showSide('project'); $('partEditor').open = true;
    $('partApp').value = 1408; $('partApp').oninput();`,
};

const only = process.argv[2]; // opcional: solo las capturas cuyo nombre contenga este texto
for (const [name, code] of Object.entries(shots).filter(([n]) => !only || n.includes(only))) {
  const script = path.join(tmp, name + '.js');
  // Guarda y restaura localStorage para no cambiar la placa ni el último sketch del usuario.
  fs.writeFileSync(script, `(async () => { const saved = JSON.stringify(localStorage); ${prep}\n ${code}\n await wait(1500);
    localStorage.clear(); for (const [k, v] of Object.entries(JSON.parse(saved))) localStorage.setItem(k, v); return 'ok'; })()`);
  const r = spawnSync(electron, [root, `--shot=${path.join(out, name + '.png')}`, `--eval=${script}`, '--wait=3000'], { encoding: 'utf8', timeout: 120000 });
  const ok = /\[eval\] ok/.test(r.stdout);
  console.log(ok ? 'ok   ' : 'FALLÓ', name, ok ? '' : (r.stdout + r.stderr).slice(-300));
}
fs.rmSync(tmp, { recursive: true, force: true });
