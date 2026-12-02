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
  return { parse, fsPartition, num };
});
