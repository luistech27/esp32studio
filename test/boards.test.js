const test = require('node:test');
const assert = require('node:assert');
const Boards = require('../renderer/boards.js');
const Pins = require('../renderer/pins.js');
const { explain } = require('../renderer/errors.js');

test('placas: cada una tiene familia, mapa de pines y fqbn', () => {
  for (const b of Boards.BOARDS) {
    assert.ok(Boards.familyOf(b), b.id);
    assert.ok(Pins.BOARDS[b.id], 'pines de ' + b.id);
    assert.ok(b.fqbn.startsWith(Boards.familyOf(b).core + ':'), b.id);
  }
});

test('detectar: esptool, USB original y chips genéricos', () => {
  assert.equal(Boards.fromChip('Chip is ESP32-C6 (QFN40) (revision v0.1)'), 'esp32c6');
  assert.equal(Boards.fromChip('Chip type:          ESP32-S3 (QFN56) (revision v0.2)'), 'esp32s3');
  assert.equal(Boards.fromChip('Chip is ESP32-D0WD-V3 (revision v3.1)'), 'esp32');
  assert.equal(Boards.fromChip('Failed to connect'), null);
  assert.equal(Boards.fromUsb([{ name: 'Arduino Uno', fqbn: 'arduino:avr:uno' }]), 'uno');
  assert.equal(Boards.fromUsb([], '0x2E8A', '0x000A'), 'pico');
  assert.equal(Boards.fromUsb([], '0x2341', '0x0042'), 'mega');
  assert.equal(Boards.fromUsb([], '0x1A86', '0x7523'), null); // CH340: puede ser ESP32 o Nano
});

test('errores de carga AVR y Pico', () => {
  const r = explain('avrdude: stk500_recv(): programmer is not responding\navrdude: stk500_getsync() attempt 1 of 10: not in sync: resp=0x00');
  assert.equal(r[0].only, 'avr');
  assert.equal(r[0].action.value, 'nano-old');
  assert.equal(explain('No drive to deploy.')[0].only, 'rp2040');
});

test('fichas: cada una existe en Módulos y no deja marcadores sin cambiar', () => {
  const Components = require('../renderer/components.js');
  const recommended = require('../renderer/recommended.json');
  for (const f of Components.FICHAS) {
    assert.ok(recommended.some(m => m.module === f.module), f.module);
    for (const b of Boards.BOARDS) {
      const r = Components.forBoard(f, b.id, []);
      assert.ok(!/\{[A-Z0-9]+\}/.test(r.code + JSON.stringify(r.wiring)), `${f.module} en ${b.id}`);
    }
  }
  const hc = Components.forBoard(Components.find('Ultrasónico HC-SR04'), 'esp32c6', []);
  assert.deepEqual(hc.wiring.slice(2), [['TRIG', 'GPIO18'], ['ECHO', 'GPIO19']]);
  assert.ok(hc.warn.some(w => /divisor/.test(w)));
  assert.ok(!Components.forBoard(Components.find('Ultrasónico HC-SR04'), 'uno', []).warn.some(w => /divisor/.test(w)));
  assert.deepEqual(Components.forBoard(Components.find('Servomotor'), 'uno', ['ESP32Servo']).libs, ['Servo']);
  const ds = Components.forBoard(Components.find('DS18B20 (temperatura, sonda)'), 'esp32c6', ['DallasTemperature', 'OneWire']);
  assert.deepEqual(ds.libs, ['OneWireNg']);
  assert.match(ds.code, /bus\(18, false\)/);
  assert.match(Components.forBoard(Components.find('DS18B20 (temperatura, sonda)'), 'uno').code, /OneWire bus\(2\)/);
});

test('plantillas de robótica: pines de cada placa, sin marcadores sueltos', () => {
  const Templates = require('../renderer/templates.js');
  for (const b of Boards.BOARDS) {
    assert.ok(Templates.ROBOT[b.id], 'faltan pines de robótica para ' + b.id);
    for (const t of Templates.TEMPLATES) {
      const code = Object.values(Templates.forBoard(t, b)).join('\n');
      assert.doesNotMatch(code, /\{(BOARD|M[1-4]|I[12]|ECHO_NOTE)\}/, `${t.id} en ${b.id}`);
    }
  }
  const uno = Templates.forBoard(Templates.TEMPLATES.find(t => t.id === 'robot-obstacles'), Boards.byId('uno'))['main.ino'];
  assert.match(uno, /TRIG = 2, ECHO = 3/);
  assert.doesNotMatch(uno, /divisor/);
  assert.match(Templates.forBoard(Templates.TEMPLATES.find(t => t.id === 'robot-obstacles'), Boards.byId('esp32c6'))['main.ino'], /divisor/);
});

test('plantillas: web-fs trae OTA completo y la de LED no', () => {
  const { TEMPLATES } = require('../renderer/templates.js');
  const code = id => TEMPLATES.find(t => t.id === id).files['main.ino'];
  for (const s of ['#include <ArduinoOTA.h>', 'ArduinoOTA.begin()', 'ArduinoOTA.handle()']) assert.ok(code('web-fs').includes(s), s);
  assert.ok(!code('web').includes('ArduinoOTA'));
});
