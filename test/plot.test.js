const test = require('node:test');
const assert = require('node:assert');
const { parseLine, memUsage } = require('../renderer/plot.js');

test('gráfica: etiquetas, números sueltos y basura', () => {
  assert.deepEqual(parseLine('Temperatura: 24.3 C, Humedad=60%'), { Temperatura: 24.3, Humedad: 60 });
  assert.deepEqual(parseLine('1 -2.5,3'), { v1: 1, v2: -2.5, v3: 3 });
  assert.equal(parseLine('hola 0'), null);
  assert.equal(parseLine('--- Conectado a COM16 @ 115200 ---'), null);
  assert.equal(parseLine('rst:0x1 (POWERON_RESET),boot:0x13'), null);
  assert.equal(parseLine('version: 1.2.3'), null);
});

test('memoria: lee flash y RAM de arduino-cli', () => {
  const r = memUsage('Sketch uses 290041 bytes (22%) of program storage space. Maximum is 1310720 bytes.\nGlobal variables use 20696 bytes (6%) of dynamic memory, leaving 306984 bytes for local variables. Maximum is 327680 bytes.');
  assert.deepEqual(r, { flash: { used: 290041, max: 1310720 }, ram: { used: 20696, max: 327680 } });
  const es = memUsage('El Sketch usa 268904 bytes (20%) del espacio de almacenamiento de programa. El máximo es 1310720 bytes.\nLas variables Globales usan 22116 bytes (6%) de la memoria dinámica, dejando 305564 bytes para las variables locales. El máximo es 327680 bytes.');
  assert.deepEqual(es, { flash: { used: 268904, max: 1310720 }, ram: { used: 22116, max: 327680 } });
  assert.equal(memUsage('error: algo'), null);
});

test('autocompletar: cada sugerencia tiene texto y explicación', () => {
  const { ITEMS } = require('../renderer/snippets.js');
  for (const [label, text, doc] of ITEMS) assert.ok(label && text && doc.length > 10, label);
  assert.equal(new Set(ITEMS.map(i => i[0])).size, ITEMS.length);
});

test('csv: una columna por serie y huecos vacíos', () => {
  const { toCsv } = require('../renderer/plot.js');
  const t = new Date(2026, 11, 9, 10, 5, 3, 7).getTime();
  const csv = toCsv([{ t, v: { Temperatura: 24.3 } }, { t, v: { Temperatura: 24.5, 'Hum, rel': 60 } }]);
  assert.equal(csv, 'hora,Temperatura,"Hum, rel"\n2026-12-09 10:05:03.007,24.3,\n2026-12-09 10:05:03.007,24.5,60\n');
  assert.equal(toCsv([]), '');
});
