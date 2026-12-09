// Gráfica del monitor serie y uso de memoria al compilar.
// parseLine y memUsage son puras (se prueban en node); el dibujo solo corre en la app.
(function (root) {
  const NUM = '-?\\d+(?:\\.\\d+)?(?![\\w.])'; // no toma 0x1F ni versiones 1.2.3
  const LABELED = new RegExp(`([A-Za-zÁÉÍÓÚáéíóúÑñ_][\\wÁÉÍÓÚáéíóúÑñ ]*?)\\s*[:=]\\s*(${NUM})`, 'g');
  const ONLY_NUMS = new RegExp(`^\\s*${NUM}(?:[\\s,;\\t]+${NUM})*\\s*$`);

  // "Temperatura: 24.3 C, Humedad=60" -> {Temperatura: 24.3, Humedad: 60}; "1 2 3" -> {v1:1, v2:2, v3:3}.
  function parseLine(line) {
    if (/^\s*---/.test(line)) return null; // mensajes de la propia app
    const out = {};
    for (const m of line.matchAll(LABELED)) out[m[1].trim()] = Number(m[2]);
    if (Object.keys(out).length) return out;
    if (!ONLY_NUMS.test(line)) return null;
    line.trim().split(/[\s,;\t]+/).forEach((n, i) => (out['v' + (i + 1)] = Number(n)));
    return out;
  }

  // arduino-cli imprime, en inglés o en español según Windows, dos líneas "N bytes (P%) … máximo M bytes":
  // la primera es la flash y la segunda la RAM. Se lee por la forma, no por las palabras.
  function memUsage(text) {
    const lines = text.split('\n').filter(l => /\d+ bytes \(\d+%\)/.test(l));
    const pick = l => {
      if (!l) return null;
      const n = [...l.matchAll(/(\d+) bytes/g)].map(m => Number(m[1]));
      return n.length >= 2 ? { used: n[0], max: n[n.length - 1] } : null;
    };
    const flash = pick(lines[0]), ram = pick(lines[1]);
    return flash || ram ? { flash, ram } : null;
  }

  // Filas {t: ms, v: {nombre: valor}} -> CSV con una columna por serie (vacía si esa línea no la traía).
  function toCsv(rows) {
    if (!rows.length) return '';
    const names = [...new Set(rows.flatMap(r => Object.keys(r.v)))];
    const q = s => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const pad = n => String(n).padStart(2, '0');
    const time = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, '0')}`; };
    return ['hora,' + names.map(q).join(','), ...rows.map(r => time(r.t) + ',' + names.map(n => (n in r.v ? r.v[n] : '')).join(','))].join('\n') + '\n';
  }

  const api = { parseLine, memUsage, toCsv };
  if (typeof module !== 'undefined') { module.exports = api; return; }
  root.Plot = api;

  // ---------- Dibujo (solo en la app) ----------
  const MAX = 400; // puntos por serie
  const COLORS = ['#22d3ee', '#fbbf24', '#34d399', '#f472b6', '#818cf8', '#f87171'];
  const series = new Map(); // nombre -> [valores]
  let partial = '';
  const rows = []; // para exportar; shortcut: guarda las últimas 50 000 líneas, ampliar si piden sesiones más largas

  let queued = false;

  api.feed = text => {
    const lines = (partial + text).split(/\r?\n/);
    partial = lines.pop();
    if (partial.length > 500) partial = '';
    let got = false;
    for (const l of lines) {
      const r = parseLine(l);
      if (!r) continue;
      got = true;
      rows.push({ t: Date.now(), v: r });
      if (rows.length > 50000) rows.shift();
      for (const [k, v] of Object.entries(r)) {
        if (!series.has(k)) { if (series.size >= COLORS.length) continue; series.set(k, []); }
        const a = series.get(k);
        a.push(v);
        if (a.length > MAX) a.shift();
      }
    }
    if (got) api.draw();
  };
  api.clear = () => { series.clear(); rows.length = 0; partial = ''; api.draw(); };
  api.csv = () => toCsv(rows);
  api.draw = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; paint(); });
  };

  function paint() {
    const cv = document.getElementById('plot');
    if (!cv || cv.offsetParent === null) return; // pestaña oculta: se dibuja al abrirla
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth, h = cv.clientHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    const g = cv.getContext('2d');
    g.scale(dpr, dpr);
    g.font = '11px Segoe UI, sans-serif';
    const legend = document.getElementById('plotLegend');
    document.getElementById('plotEmpty').hidden = series.size > 0;
    legend.innerHTML = '';
    if (!series.size) return;

    let lo = Infinity, hi = -Infinity;
    for (const a of series.values()) for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (lo === hi) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.08;
    lo -= pad; hi += pad;
    const L = 48, R = 8, T = 8, B = 8;
    const y = v => T + (hi - v) / (hi - lo) * (h - T - B);
    const x = i => L + i / (MAX - 1) * (w - L - R);

    g.strokeStyle = '#233056'; g.fillStyle = '#a3afd3'; g.lineWidth = 1;
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4, yy = Math.round(y(v)) + 0.5;
      g.beginPath(); g.moveTo(L, yy); g.lineTo(w - R, yy); g.stroke();
      g.fillText(+v.toPrecision(4) + '', 4, yy + 4);
    }
    let c = 0;
    for (const [name, a] of series) {
      const color = COLORS[c++];
      g.strokeStyle = color; g.lineWidth = 1.5; g.beginPath();
      const off = MAX - a.length; // los datos nuevos entran por la derecha
      a.forEach((v, i) => (i ? g.lineTo(x(off + i), y(v)) : g.moveTo(x(off + i), y(v))));
      g.stroke();
      const item = document.createElement('span');
      item.innerHTML = '<i></i>';
      item.firstChild.style.background = color;
      item.append(`${name}: ${a[a.length - 1]}`);
      legend.append(item);
    }
  }
  window.addEventListener('resize', () => api.draw());
})(this);
