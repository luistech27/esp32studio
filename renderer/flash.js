// Tabla de particiones (partitions.csv) para subir archivos a LittleFS. UMD: navegador y Node (tests).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Flash = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const num = s => {
    const m = String(s).trim().match(/^(0x[0-9a-f]+|\d+)\s*([KM]?)$/i);
    if (!m) return null;
    return Number(m[1]) * ({ K: 1024, M: 1048576 }[m[2].toUpperCase()] || 1);
  };
  function parse(csv) {
    const rows = [];
    let next = 0x9000; // las particiones sin offset van seguidas
    for (const raw of csv.split(/\r?\n/)) {
      const line = raw.replace(/#.*/, '').trim();
      if (!line) continue;
      const [name, type, subtype, offset, size] = line.split(',').map(s => s.trim());
      const sz = num(size);
      if (sz == null) continue;
      let off = offset ? num(offset) : null;
      if (off == null) off = type === 'app' ? Math.ceil(next / 0x10000) * 0x10000 : next;
      rows.push({ name, type, subtype, offset: off, size: sz });
      next = off + sz;
    }
    return rows;
  }
  // La partición de archivos: subtype spiffs o littlefs (LittleFS usa la de SPIFFS).
  const fsPartition = csv => parse(csv).find(r => r.type === 'data' && /^(spiffs|littlefs)$/i.test(r.subtype)) || null;
  // Tabla propia para el editor: flash de 4 MB (la de las placas de desarrollo), coredump al final como las del núcleo.
  // shortcut: solo 4 MB; para placas de 8/16 MB habría que leer FlashSize de la placa.
  const START = 0x10000, CORE = 0x3F0000, USABLE = CORE - START; // 3968 KB para programa(s) y archivos
  const MIN_APP = 1024 * 1024;
  const hex = n => '0x' + n.toString(16).toUpperCase();
  function makeTable(appKB, ota) {
    const app = Math.round(appKB / 64) * 64 * 1024; // las apps van alineadas a 64 KB
    const fsz = USABLE - app * (ota ? 2 : 1);
    if (app < MIN_APP) return { error: 'El programa necesita al menos 1 MB.' };
    if (fsz < 0) return { error: 'No cabe: baja el tamaño del programa o quita OTA.' };
    const rows = [['nvs', 'data', 'nvs', 0x9000, 0x5000], ['otadata', 'data', 'ota', 0xE000, 0x2000], ['app0', 'app', 'ota_0', START, app]];
    if (ota) rows.push(['app1', 'app', 'ota_1', START + app, app]);
    if (fsz >= 0x10000) rows.push(['spiffs', 'data', 'spiffs', START + app * (ota ? 2 : 1), fsz]); // LittleFS usa la de SPIFFS
    rows.push(['coredump', 'data', 'coredump', CORE, 0x10000]);
    const csv = '# Hecha con Esp32Studio (flash de 4 MB). Si existe, se usa en vez de "Partición".\n# Nombre, Tipo, Subtipo, Offset, Tamaño\n' +
      rows.map(r => `${r[0]}, ${r[1]}, ${r[2]}, ${hex(r[3])}, ${hex(r[4])},`).join('\n') + '\n';
    return { csv, app, fs: fsz >= 0x10000 ? fsz : 0, ota };
  }
  // Para el editor al abrir una tabla existente, y para el límite de tamaño al compilar.
  const appSize = csv => Math.max(0, ...parse(csv).filter(r => r.type === 'app').map(r => r.size));
  const hasOta = csv => parse(csv).filter(r => r.type === 'app').length > 1;
  return { parse, fsPartition, num, makeTable, appSize, hasOta, USABLE, MIN_APP };
});
