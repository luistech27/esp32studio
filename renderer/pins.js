// Mapa de pines por placa y detector de pines riesgosos en el sketch. UMD: navegador y Node (tests).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Pins = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

  // Por placa: qué GPIO existen y qué tiene cada uno. Datos del núcleo 3.3 (pins_arduino.h) y hojas de datos.
  // risk: 'danger' = no lo uses; 'warn' = úsalo sabiendo el detalle.
  const BOARDS = {
    esp32: {
      gpios: [...range(0, 5), ...range(6, 11), ...range(12, 19), ...range(21, 23), ...range(25, 27), ...range(32, 36), 39],
      adc1: range(32, 39), adc2: [0, 2, 4, 12, 13, 14, 15, 25, 26, 27], touch: [0, 2, 4, 12, 13, 14, 15, 27, 32, 33],
      inputOnly: [34, 35, 36, 39], flash: range(6, 11),
      special: {
        0: ['warn', 'Arranque (BOOT): si está en LOW al encender entra en modo carga.'],
        1: ['warn', 'TX0: lo usa el USB/Serial. Si lo ocupas, se rompe el monitor y la carga.'],
        2: ['warn', 'Arranque y LED de la placa: debe quedar LOW/libre para poder cargar.'],
        3: ['warn', 'RX0: lo usa el USB/Serial.'],
        5: ['warn', 'Arranque: saca PWM al encender. SS por defecto de SPI.'],
        12: ['danger', 'Arranque: si está en HIGH al encender, elige 1.8 V para la flash y no arranca.'],
        14: ['warn', 'Saca PWM al encender.'],
        15: ['warn', 'Arranque: en LOW apaga los mensajes de inicio.'],
      },
      uses: { 21: 'SDA', 22: 'SCL', 23: 'MOSI', 19: 'MISO', 18: 'SCK', 5: 'SS', 25: 'DAC1', 26: 'DAC2', 2: 'LED' },
    },
    esp32s3: {
      gpios: [...range(0, 21), ...range(26, 48)],
      adc1: range(1, 10), adc2: range(11, 20), touch: range(1, 14),
      inputOnly: [], flash: range(26, 32),
      special: {
        0: ['warn', 'Arranque (botón BOOT).'],
        3: ['warn', 'Arranque (elige JTAG). Déjalo libre al encender.'],
        19: ['warn', 'USB D−: si lo usas, pierdes el USB nativo (carga y monitor).'],
        20: ['warn', 'USB D+: si lo usas, pierdes el USB nativo (carga y monitor).'],
        33: ['warn', 'Lo usa la PSRAM octal en módulos N8R8/N16R8.'], 34: ['warn', 'Lo usa la PSRAM octal en módulos N8R8/N16R8.'],
        35: ['warn', 'Lo usa la PSRAM octal en módulos N8R8/N16R8.'], 36: ['warn', 'Lo usa la PSRAM octal en módulos N8R8/N16R8.'],
        37: ['warn', 'Lo usa la PSRAM octal en módulos N8R8/N16R8.'],
        43: ['warn', 'TX0 del Serial por el chip USB-serie.'], 44: ['warn', 'RX0 del Serial por el chip USB-serie.'],
        45: ['warn', 'Arranque: elige el voltaje de la flash. Déjalo libre al encender.'],
        46: ['warn', 'Arranque: déjalo libre al encender.'],
      },
      uses: { 8: 'SDA', 9: 'SCL', 11: 'MOSI', 13: 'MISO', 12: 'SCK', 10: 'SS', 48: 'LED RGB' },
    },
    esp32c3: {
      gpios: [...range(0, 21)],
      adc1: range(0, 4), adc2: [5], touch: [],
      inputOnly: [], flash: range(12, 17),
      special: {
        2: ['warn', 'Arranque: debe estar en HIGH al encender.'],
        8: ['warn', 'Arranque y LED de la placa (SDA por defecto): debe estar en HIGH al encender para cargar.'],
        9: ['warn', 'Arranque (botón BOOT), SCL por defecto: si está en LOW al encender entra en modo carga.'],
        18: ['warn', 'USB D−: si lo usas, pierdes el USB nativo (carga y monitor).'],
        19: ['warn', 'USB D+: si lo usas, pierdes el USB nativo (carga y monitor).'],
        20: ['warn', 'RX0 del Serial.'], 21: ['warn', 'TX0 del Serial.'],
      },
      uses: { 8: 'SDA · LED', 9: 'SCL · BOOT', 6: 'MOSI', 5: 'MISO', 4: 'SCK', 7: 'SS' },
    },
    esp32c6: {
      gpios: [...range(0, 23), ...range(24, 30)],
      adc1: range(0, 6), adc2: [], touch: [],
      inputOnly: [], flash: range(24, 30),
      special: {
        4: ['warn', 'Arranque (MTMS): déjalo libre al encender.'],
        5: ['warn', 'Arranque (MTDI): déjalo libre al encender.'],
        8: ['warn', 'Arranque y LED RGB de la placa: debe estar en HIGH al encender para cargar.'],
        9: ['warn', 'Arranque (botón BOOT): si está en LOW al encender entra en modo carga.'],
        12: ['warn', 'USB D−: si lo usas, pierdes el USB nativo (carga y monitor).'],
        13: ['warn', 'USB D+: si lo usas, pierdes el USB nativo (carga y monitor).'],
        15: ['warn', 'Arranque (elige JTAG): déjalo libre al encender.'],
        16: ['warn', 'TX0 del Serial por el chip USB-serie.'], 17: ['warn', 'RX0 del Serial por el chip USB-serie.'],
      },
      uses: { 23: 'SDA', 22: 'SCL', 19: 'MOSI', 20: 'MISO', 21: 'SCK', 18: 'SS', 8: 'LED RGB' },
    },
    uno: avr(19, 6, [3, 5, 6, 9, 10, 11], { 18: 'SDA', 19: 'SCL', 11: 'MOSI', 12: 'MISO', 13: 'SCK · LED', 10: 'SS', 2: 'INT0', 3: 'INT1' }),
    nano: avr(21, 8, [3, 5, 6, 9, 10, 11], { 18: 'SDA', 19: 'SCL', 11: 'MOSI', 12: 'MISO', 13: 'SCK · LED', 10: 'SS', 2: 'INT0', 3: 'INT1' }, [20, 21]),
    mega: avr(69, 16, [...range(2, 13), 44, 45, 46], {
      20: 'SDA', 21: 'SCL', 51: 'MOSI', 50: 'MISO', 52: 'SCK', 53: 'SS', 13: 'LED',
      14: 'TX3', 15: 'RX3', 16: 'TX2', 17: 'RX2', 18: 'TX1', 19: 'RX1',
    }),
    // Raspberry Pi Pico con el núcleo arduino-pico (Earle Philhower): pines GP0–GP28.
    pico: {
      prefix: 'GP', gpios: [...range(0, 22), 25, 26, 27, 28],
      adc1: [26, 27, 28], adc2: [], touch: [], inputOnly: [], flash: [],
      aliases: { A0: 26, A1: 27, A2: 28, LED_BUILTIN: 25 },
      special: { 25: ['warn', 'LED de la placa: no sale a ningún pin del borde.'] },
      uses: { 0: 'TX Serial1', 1: 'RX Serial1', 4: 'SDA', 5: 'SCL', 16: 'MISO', 17: 'CS', 18: 'SCK', 19: 'MOSI', 25: 'LED', 26: 'ADC0', 27: 'ADC1', 28: 'ADC2' },
    },
  };
  // Arduino AVR: D0…Dn y después A0…; analogRead(0) también significa A0. analogOnly: A6/A7 del Nano.
  function avr(last, analogs, pwm, uses, analogOnly = []) {
    const first = last - analogs + 1;
    const names = {}, aliases = { LED_BUILTIN: 13 };
    for (let i = 0; i < analogs; i++) { names[first + i] = 'A' + i; aliases['A' + i] = first + i; }
    return {
      prefix: 'D', gpios: range(0, last), names, aliases, analogFirst: first, analogs, pwm, analogOnly,
      adc1: range(first, last), adc2: [], touch: [], inputOnly: [], flash: [],
      special: {
        0: ['warn', 'RX: lo usa el USB (carga y monitor serie). Si conectas algo aquí, la carga puede fallar.'],
        1: ['warn', 'TX: lo usa el USB (carga y monitor serie).'],
      },
      uses,
    };
  }
  BOARDS['nano-old'] = BOARDS.nano;
  const label = (b, g) => b.names?.[g] || (b.prefix || 'GPIO') + g;

  // Fila de la tabla para un GPIO.
  function info(boardId, g) {
    const b = BOARDS[boardId];
    const tags = [];
    if (b.uses[g]) tags.push(b.uses[g]);
    if (b.adc1.includes(g)) tags.push('ADC1');
    if (b.adc2.includes(g)) tags.push('ADC2');
    if (b.touch.includes(g)) tags.push('Táctil');
    if (b.inputOnly.includes(g)) tags.push('Solo entrada');
    if (b.pwm?.includes(g)) tags.push('PWM');
    let risk = null, note = '';
    if (b.analogOnly?.includes(g)) [risk, note] = ['warn', 'Solo analógico: sirve para analogRead, no como pin digital.'];
    else if (b.flash.includes(g)) [risk, note] = ['danger', 'Conectado a la memoria flash: no lo uses o la placa se cuelga.'];
    else if (b.special[g]) [risk, note] = b.special[g];
    else if (b.inputOnly.includes(g)) [risk, note] = ['warn', 'Solo entrada y sin resistencia pull-up interna.'];
    if (b.adc2.includes(g) && !risk) [risk, note] = ['warn', 'ADC2: analogRead no funciona con el WiFi encendido.'];
    return { gpio: g, label: label(b, g), tags, risk, note };
  }
  const table = boardId => BOARDS[boardId].gpios.map(g => info(boardId, g));

  const OUT_FN = /^(digitalWrite|analogWrite|ledcAttach|ledcAttachChannel|tone|noTone)$/;
  const strip = code => code.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).replace(/\/\/.*$/gm, '');
  // Busca pines usados en llamadas típicas; resuelve #define y constantes simples (también de `shared`, los otros archivos).
  function check(code, boardId, shared = '') {
    const b = BOARDS[boardId];
    const src = strip(code);
    const defs = strip(shared) + '\n' + src;
    const consts = {};
    Object.assign(consts, b.aliases);
    for (const m of defs.matchAll(/#define\s+(\w+)\s+(A?\d+)\b/g)) consts[m[1]] = /^A/.test(m[2]) ? b.aliases?.[m[2]] : +m[2];
    for (const m of defs.matchAll(/\b(?:const|constexpr|static)?\s*(?:int|uint8_t|int8_t|byte|uint16_t|unsigned|gpio_num_t)\s+(\w+)\s*=\s*(\d+)\s*[;,]/g)) consts[m[1]] = +m[2];
    const pin = t => (/^\d+$/.test(t) ? +t : consts[t]);
    const usesWifi = /\bWiFi\s*\.|<WiFi\.h>/.test(src);
    const found = [];
    const re = /\b(pinMode|digitalWrite|digitalRead|analogRead|analogWrite|touchRead|ledcAttach|ledcAttachChannel|attachInterrupt|tone|noTone)\s*\(\s*(?:digitalPinToInterrupt\s*\(\s*)?(\w+)\s*\)?\s*(?:,\s*(\w+))?/g;
    const L = g => label(b, g);
    for (const m of src.matchAll(re)) {
      let g = pin(m[2]);
      if (g == null) continue;
      if (m[1] === 'analogRead' && b.analogs && /^\d+$/.test(m[2]) && g < b.analogs) g += b.analogFirst; // analogRead(0) = A0 en AVR
      const line = src.slice(0, m.index).split('\n').length;
      const out = OUT_FN.test(m[1]) || (m[1] === 'pinMode' && /^OUTPUT/.test(m[3] || ''));
      const add = (level, msg) => found.push({ gpio: g, line, fn: m[1], level, msg });
      if (!b.gpios.includes(g)) { add('danger', `${L(g)} no existe en esta placa.`); continue; }
      const i = info(boardId, g);
      if (b.flash.includes(g)) add('danger', `${L(g)}: ${i.note}`);
      else if (b.analogOnly?.includes(g) && m[1] !== 'analogRead') add('danger', `${L(g)} es solo analógico: no sirve con ${m[1]}.`);
      else if (out && b.inputOnly.includes(g)) add('danger', `${L(g)} es solo entrada: no puede ser salida.`);
      else if (m[1] === 'analogRead' && !b.adc1.includes(g) && !b.adc2.includes(g)) add('danger', `${L(g)} no tiene ADC: analogRead no sirve. Usa ${L(b.adc1[0])}–${L(b.adc1.at(-1))}.`);
      else if (m[1] === 'touchRead' && !b.touch.includes(g)) add('danger', b.touch.length ? `${L(g)} no es táctil.` : 'Esta placa no tiene pines táctiles.');
      else if (m[1] === 'analogRead' && b.adc2.includes(g) && usesWifi) add('warn', `${L(g)} es ADC2: con WiFi encendido analogRead falla. Usa ${L(b.adc1[0])}–${L(b.adc1.at(-1))}.`);
      else if (m[1] === 'analogWrite' && b.pwm && !b.pwm.includes(g)) add('warn', `${L(g)} no tiene PWM: analogWrite solo lo prende o apaga. Usa ${b.pwm.map(L).join(', ')}.`);
      else if (b.special[g]) add(b.special[g][0], `${L(g)}: ${b.special[g][1]}`);
    }
    const seen = new Set();
    return found.filter(f => { const k = f.gpio + f.msg; return !seen.has(k) && seen.add(k); });
  }

  return { BOARDS, table, info, check };
});
