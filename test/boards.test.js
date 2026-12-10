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
