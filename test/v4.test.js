const test = require('node:test');
const assert = require('node:assert');
const Pins = require('../renderer/pins.js');
const Crash = require('../renderer/crash.js');
const Flash = require('../renderer/flash.js');

test('pines: flash, solo entrada y #define', () => {
  const code = '#define LED 34\nvoid setup(){ pinMode(LED, OUTPUT); digitalWrite(6, HIGH); }';
  const r = Pins.check(code, 'esp32');
  assert.ok(r.some(f => f.gpio === 34 && f.level === 'danger' && f.line === 2));
  assert.ok(r.some(f => f.gpio === 6 && /flash/.test(f.msg)));
});
test('pines: ADC2 solo avisa con WiFi', () => {
  const code = 'const int POT = 25;\nvoid loop(){ analogRead(POT); }';
  assert.equal(Pins.check(code, 'esp32').length, 0);
  assert.equal(Pins.check('#include <WiFi.h>\n' + code, 'esp32')[0].level, 'warn');
});
test('pines: C6 sin ADC en GPIO10, USB en 12, comentarios ignorados', () => {
  const r = Pins.check('// analogRead(3)\nvoid loop(){ analogRead(10); pinMode(12, INPUT); }', 'esp32c6');
  assert.deepEqual(r.map(f => f.gpio), [10, 12]);
  assert.equal(Pins.check('pinMode(40, OUTPUT);', 'esp32c3')[0].msg, 'GPIO40 no existe en esta placa.');
});
test('pines: tabla marca flash como peligro', () => {
  assert.equal(Pins.table('esp32c6').find(p => p.gpio === 24).risk, 'danger');
  assert.deepEqual(Pins.info('esp32', 21).tags, ['SDA']);
});

test('crash: Xtensa con backtrace', () => {
  const t = `ok\nGuru Meditation Error: Core  1 panic'ed (LoadProhibited). Exception was unhandled.\nPC      : 0x400d15f1\nBacktrace: 0x400d15ee:0x3ffb1f50 0x400d2f19:0x3ffb1f70 0x40088b7d:0x3ffb1f90\n\nRebooting...`;
  const c = Crash.detect(t);
  assert.deepEqual(c.addrs, ['0x400d15ee', '0x400d2f19', '0x40088b7d']);
  assert.match(c.title, /memoria inválida/);
});
test('crash: RISC-V con MEPC y pila', () => {
  const t = `Guru Meditation Error: Core  0 panic'ed (Load access fault). Exception was unhandled.\nMEPC    : 0x42000a5e  RA      : 0x42000a5a  SP      : 0x4087fe10\nStack memory:\n4087fe10: 0x00000000 0x42003c3a 0x3fc94380 0x42000a5a\n`;
  assert.deepEqual(Crash.detect(t).addrs, ['0x42000a5e', '0x42000a58', '0x42003c38']);
});
test('crash: sin direcciones todavía o sin fallo', () => {
  assert.equal(Crash.detect("Guru Meditation Error: Core 1 panic'ed (LoadProhibited)"), null);
  assert.equal(Crash.detect('hola mundo'), null);
});
test('crash: lee addr2line y marca el código propio', () => {
  const out = '0x400d15ee: loop() at C:\\Users\\x\\Blink/Blink.ino:12\n0x400d2f19: loopTask(void*) at C:/core/main.cpp:74\n0x40088b7d: ?? ??:0\n';
  const f = Crash.frames(out, 'C:\\Users\\x\\Blink');
  assert.equal(f.length, 2);
  assert.deepEqual([f[0].fn, f[0].line, f[0].mine, f[1].mine], ['loop()', 12, true, false]);
});

test('particiones: huge_app y offsets vacíos', () => {
  const csv = '# Name, Type, SubType, Offset, Size\nnvs, data, nvs, 0x9000, 0x5000,\notadata, data, ota, 0xe000, 0x2000,\napp0, app, ota_0, 0x10000, 0x300000,\nspiffs, data, spiffs, 0x310000,0xE0000,\n';
  assert.deepEqual(Flash.fsPartition(csv), { name: 'spiffs', type: 'data', subtype: 'spiffs', offset: 0x310000, size: 0xE0000 });
  const auto = Flash.parse('nvs, data, nvs, , 20K,\napp, app, factory, , 1M,\nfs, data, littlefs, , 64K,');
  assert.deepEqual(auto.map(r => r.offset), [0x9000, 0x10000, 0x110000]);
  assert.equal(Flash.fsPartition('app0, app, ota_0, 0x10000, 3M,'), null);
});

test('pines AVR y Pico: A0, PWM, solo analógico y Serial', () => {
  const uno = Pins.check('void setup(){ pinMode(0, OUTPUT); analogWrite(7, 100); analogRead(0); analogRead(A2); }', 'uno');
  assert.ok(uno.some(f => f.gpio === 0 && /RX/.test(f.msg)));
  assert.ok(uno.some(f => f.gpio === 7 && /no tiene PWM/.test(f.msg) && /D3/.test(f.msg)));
  assert.ok(!uno.some(f => f.fn === 'analogRead'), 'analogRead(0) y A2 son válidos');
  const nano = Pins.check('void setup(){ pinMode(A7, INPUT); }', 'nano-old');
  assert.ok(nano.some(f => /A7 es solo analógico/.test(f.msg)));
  const pico = Pins.check('void setup(){ analogRead(5); digitalWrite(23, HIGH); analogRead(A0); }', 'pico');
  assert.ok(pico.some(f => /GP5 no tiene ADC/.test(f.msg) && /GP26/.test(f.msg)));
  assert.ok(pico.some(f => /GP23 no existe/.test(f.msg)));
  assert.equal(Pins.table('mega').find(p => p.gpio === 54).label, 'A0');
});

test('particiones propias: tabla de 4 MB con y sin OTA', () => {
  const t = Flash.makeTable(1280, true);
  assert.equal(t.app, 1280 * 1024);
  assert.equal(t.fs, Flash.USABLE - 2 * t.app);
  const rows = Flash.parse(t.csv);
  assert.deepEqual(rows.map(r => r.name), ['nvs', 'otadata', 'app0', 'app1', 'spiffs', 'coredump']);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].offset >= rows[i - 1].offset + rows[i - 1].size, 'se pisan ' + rows[i].name);
  assert.equal(rows.at(-1).offset + rows.at(-1).size, 0x400000);
  assert.equal(Flash.appSize(t.csv), t.app);
  assert.ok(Flash.hasOta(t.csv));
  assert.deepEqual(Flash.fsPartition(t.csv), rows[4]);
  const big = Flash.makeTable(3968, false);
  assert.equal(big.fs, 0);
  assert.equal(Flash.fsPartition(big.csv), null);
  assert.ok(!Flash.hasOta(big.csv));
  assert.ok(Flash.makeTable(2048, true).error);
  assert.ok(Flash.makeTable(512, false).error);
});
