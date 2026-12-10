const test = require('node:test');
const assert = require('node:assert');
const { explain } = require('../renderer/errors.js');

const first = t => explain(t)[0];

test('programa grande -> particion huge_app', () => {
  const r = first('Sketch too big; see https://support.arduino.cc ...');
  assert.equal(r.action.type, 'partition');
  assert.equal(r.action.value, 'huge_app');
});

test('modo de arranque', () => {
  assert.match(first('A fatal error occurred: Failed to connect to ESP32: Wrong boot mode detected (0x13)!').title, /modo de carga/);
});

test('chip equivocado gana sobre fallo generico', () => {
  assert.match(first('A fatal error occurred: This chip is ESP32-S3, not ESP32. Wrong --chip argument?').title, /ESP32-S3/);
});

test('falta header -> buscar', () => {
  const r = first('sketch.ino:1:10: fatal error: DHT.h: No such file or directory');
  assert.deepEqual([r.action.type, r.action.value], ['search', 'DHT.h']);
});

test('ledcSetup de 2.x', () => {
  assert.match(first("error: 'ledcSetup' was not declared in this scope").title, /3\.x/);
});

test('texto sin errores', () => {
  assert.equal(explain('Sketch uses 260000 bytes (19%)').length, 0);
});

test('OTA clave mala', () => {
  assert.match(first('Authenticating...FAIL\nAuthentication Failed').title, /Clave OTA/);
});

test('OTA sin respuesta', () => {
  assert.match(first('Sending invitation to 192.168.1.50 \n[ERROR]: No response from the ESP').title, /no respondió/);
});

test('linux: permiso del puerto -> grupo dialout', () => {
  assert.match(first("could not open port /dev/ttyUSB0: [Errno 13] Permission denied: '/dev/ttyUSB0'").fix, /dialout/);
  assert.match(first("Permission denied: '/dev/ttyACM0' Failed to open serial port.").fix, /dialout/);
});
