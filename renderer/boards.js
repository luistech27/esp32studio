// Placas que maneja la app, qué puede hacer cada una y cómo reconocerlas. UMD: navegador y Node (tests).
(function (root) {
  // core: plataforma de arduino-cli; arch: la que declaran las librerías (library.properties).
  const FAMILIES = {
    esp32: { core: 'esp32:esp32', name: 'ESP32', size: 'unos 500 MB', arch: 'esp32' },
    avr: { core: 'arduino:avr', name: 'Arduino (UNO, Nano, Mega)', size: 'unos 150 MB', arch: 'avr' },
    rp2040: { core: 'rp2040:rp2040', name: 'Raspberry Pi Pico', size: 'unos 300 MB', arch: 'rp2040' },
  };
  const ESP = { wifi: true, ble: true, ota: true, fs: true, partitions: true };
  // tested: se cargó un programa a esa placa real con Esp32Studio. Si no, solo está probado que compila (CI).
  const BOARDS = [
    { id: 'esp32', name: 'ESP32 (30 pines)', fqbn: 'esp32:esp32:esp32', family: 'esp32', ...ESP, nativeUsb: false, tested: false },
    { id: 'esp32s3', name: 'ESP32-S3', fqbn: 'esp32:esp32:esp32s3', family: 'esp32', ...ESP, nativeUsb: true, tested: false },
    { id: 'esp32c3', name: 'ESP32-C3 Mini', fqbn: 'esp32:esp32:esp32c3', family: 'esp32', ...ESP, nativeUsb: true, tested: false },
    { id: 'esp32c6', name: 'ESP32-C6', fqbn: 'esp32:esp32:esp32c6', family: 'esp32', ...ESP, nativeUsb: true, tested: true },
    { id: 'uno', name: 'Arduino UNO', fqbn: 'arduino:avr:uno', family: 'avr', tested: false },
    { id: 'nano', name: 'Arduino Nano', fqbn: 'arduino:avr:nano:cpu=atmega328', family: 'avr', tested: false },
    { id: 'nano-old', name: 'Arduino Nano (bootloader viejo)', fqbn: 'arduino:avr:nano:cpu=atmega328old', family: 'avr', tested: false },
    { id: 'mega', name: 'Arduino Mega 2560', fqbn: 'arduino:avr:mega:cpu=atmega2560', family: 'avr', tested: false },
    { id: 'pico', name: 'Raspberry Pi Pico', fqbn: 'rp2040:rp2040:rpipico', family: 'rp2040', tested: false },
  ];
  const byId = id => BOARDS.find(b => b.id === id);
  const familyOf = b => FAMILIES[b.family];

  // Lo que dice esptool ("Chip is ESP32-C6 (QFN40)" o "Chip type: ESP32-S3") -> placa.
  function fromChip(text) {
    const m = /Chip (?:is|type:)\s*(ESP32[\w-]*)/i.exec(text || '');
    if (!m) return null;
    const v = /^ESP32-(S2|S3|C2|C3|C5|C6|C61|H2|P4)\b/i.exec(m[1]);
    if (!v) return 'esp32'; // ESP32 clásico: ESP32-D0WD-V3, ESP32-PICO-D4…
    return { S3: 'esp32s3', C3: 'esp32c3', C6: 'esp32c6' }[v[1].toUpperCase()] || null; // S2, H2, P4…: aún no están en la lista
  }

  // Sin tocar la placa: por las placas que arduino-cli reconoce en ese puerto, o por el VID/PID del USB.
  // Devuelve un id solo si no hay dudas; los chips USB-serie genéricos (CH340, CP210x) no dicen qué placa es.
  function fromUsb(matching, vid, pid) {
    const ids = new Set();
    for (const m of matching || []) {
      const b = BOARDS.find(x => x.fqbn.split(':').slice(0, 3).join(':') === m.fqbn);
      if (b) ids.add(b.id === 'nano-old' ? 'nano' : b.id);
    }
    if (ids.size === 1) return [...ids][0];
    vid = (vid || '').replace(/^0x/i, '').toUpperCase();
    pid = (pid || '').replace(/^0x/i, '').toUpperCase();
    if (vid === '2E8A') return 'pico';
    if (vid === '2341' || vid === '2A03') return { '0043': 'uno', '0001': 'uno', '0243': 'uno', '0010': 'mega', '0042': 'mega', '0242': 'mega' }[pid] || null;
    return null;
  }

  const api = { FAMILIES, BOARDS, byId, familyOf, fromChip, fromUsb };
  if (typeof module !== 'undefined') module.exports = api; else root.Boards = api;
})(this);
