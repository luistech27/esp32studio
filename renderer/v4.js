/* global api, $, el, store, Pins, Crash, Flash, BOARDS, board, fqbn, sketch, models, editor, openFile, log, showBottom,
   updateStatus, refreshInstalled, installedNames, run, banner, busy, monOn, stopMonitor, isNet, buildPathFor, buildProps, streamId, streamBuf,
   monaco, setCount, scanIncludes, EXE, Boards, onBoardChange, addModel, renderFiles, currentPath, runOta, reopenWifiMonitor */
// v4: mapa de pines, decodificador de fallos, subir archivos LittleFS y esp32studio.json. Va después de app.js.
const V4 = (() => {
  const allModels = () => [...models.values()];
  const codeFiles = () => allModels().filter(e => /\.(ino|h|hpp|cpp|c)$/i.test(e.name));

  function goTo(path, line) {
    const e = models.get(path) || allModels().find(m => m.name.toLowerCase() === path.split(/[\\/]/).pop().toLowerCase());
    if (!e) return;
    openFile(e.path);
    editor.revealLineInCenter(line);
    editor.setPosition({ lineNumber: line, column: 1 });
  }
  function diagBox(title, text, cls) {
    const d = el('div', 'diag' + (cls ? ' ' + cls : ''));
    const body = el('div');
    body.append(el('b', null, title), el('span', null, text));
    d.append(body);
    $('diag').append(d);
    return body;
  }

  // ---------- Pines ----------
  function pinIssues() {
    if (!sketch) return [];
    const files = codeFiles();
    return files.flatMap(e => {
      const shared = files.filter(o => o !== e).map(o => o.model.getValue()).join('\n');
      return Pins.check(e.model.getValue(), board().id, shared).map(f => ({ ...f, path: e.path, file: e.name }));
    });
  }
  function issueRow(f) {
    const b = el('button', 'small ' + (f.level === 'danger' ? 'bad' : 'warnb'), `${f.file}:${f.line}`);
    b.onclick = () => goTo(f.path, f.line);
    const row = el('div', 'pin-issue');
    row.append(b, el('span', null, ' ' + f.msg));
    return row;
  }
  // Marca en el editor (triángulo en el margen + subrayado) cada pin riesgoso, y el contador de la pestaña Pines.
  let markTimer, listening = false;
  const glyphs = new Map(); // path -> ids de decoraciones
  function markEditor() {
    if (!listening && editor) { editor.onDidChangeModelContent(markEditor); listening = true; }
    clearTimeout(markTimer);
    markTimer = setTimeout(() => {
      const issues = pinIssues();
      setCount('pins', issues.length);
      for (const e of codeFiles()) {
        const mine = issues.filter(f => f.path === e.path && f.line <= e.model.getLineCount());
        monaco.editor.setModelMarkers(e.model, 'pins', mine.map(f => ({
          startLineNumber: f.line, endLineNumber: f.line,
          startColumn: e.model.getLineFirstNonWhitespaceColumn(f.line) || 1, endColumn: e.model.getLineMaxColumn(f.line),
          message: f.msg, source: 'Pines', severity: f.level === 'danger' ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
        })));
        glyphs.set(e.path, e.model.deltaDecorations(glyphs.get(e.path) || [], mine.map(f => ({
          range: new monaco.Range(f.line, 1, f.line, 1),
          options: { glyphMarginClassName: f.level === 'danger' ? 'glyph-danger' : 'glyph-warn', glyphMarginHoverMessage: { value: f.msg } },
        }))));
      }
    }, 300);
  }
  function renderPins() {
    markEditor();
    renderPart();
    if ($('tab-pins').hidden) return;
    const box = $('pinIssues');
    box.innerHTML = '';
    const issues = pinIssues();
    if (sketch) box.append(el('p', 'hint', issues.length ? `Tu sketch (${sketch.name}):` : `Tu sketch no usa pines riesgosos en ${board().name}.`));
    issues.forEach(f => box.append(issueRow(f)));
    const used = new Set(issues.map(f => f.gpio));
    const t = $('pinTable');
    t.innerHTML = '<tr><th>Pin</th><th>Usos</th><th>Aviso</th></tr>';
    for (const p of Pins.table(board().id)) {
      const tr = el('tr', used.has(p.gpio) ? 'used' : '');
      tr.append(el('td', null, p.label), el('td', null, p.tags.join(' · ')));
      const td = el('td');
      if (p.risk) td.append(el('span', 'badge ' + (p.risk === 'danger' ? 'err' : 'warn'), p.risk === 'danger' ? 'peligro' : 'ojo'), ' ' + p.note);
      tr.append(td);
      t.append(tr);
    }
  }

  // ---------- Después de compilar: avisos de pines y esp32studio.json ----------
  async function afterCompile(ok) {
    const issues = pinIssues();
    if (issues.length) {
      const body = diagBox(`📌 ${issues.length} aviso(s) de pines en ${board().name}`, 'Clic para ir a la línea. Detalles en la pestaña Pines.');
      issues.slice(0, 6).forEach(f => body.append(issueRow(f)));
    }
    if (ok) await saveProject();
  }
  async function saveProject() {
    const includes = new Set();
    for (const e of codeFiles()) for (const m of e.model.getValue().matchAll(/^\s*#\s*include\s*[<"]([^>"]+)[>"]/gm)) includes.add(m[1]);
    const r = await api.cliJson(['lib', 'list', '--all', '--fqbn', board().fqbn]);
    const libs = {};
    for (const x of r.data?.installed_libraries || []) {
      const L = x.library;
      if (L.location === 'user' && (L.provides_includes || []).some(h => includes.has(h))) libs[L.name] = L.version;
    }
    const core = (await api.cliJson(['core', 'list'])).data?.platforms?.find(p => p.id === Boards.familyOf(board()).core)?.installed_version;
    const cdc = board().nativeUsb ? $('cdc').checked : undefined;
    await api.writeProject(sketch.dir, { board: board().id, partition: $('partition').value, cdc, core, libs });
  }
  // Al abrir: aplica placa y opciones guardadas y ofrece instalar las librerías en su versión.
  async function sketchOpened(s) {
    $('btnFs').hidden = !s.hasData || !board().fs; // LittleFS por USB o WiFi: solo ESP32
    const cp = customPart();
    if (cp) { const csv = cp.model.getValue(); $('partOta').checked = Flash.hasOta(csv); $('partApp').max = Flash.hasOta(csv) ? 1984 : 3968; $('partApp').value = Flash.appSize(csv) / 1024; }
    clearCrash();
    renderPins();
    scanIncludes(); // llena el contador de librerías que faltan en "Proyecto"
    const p = s.project;
    if (!p) return;
    if (BOARDS.some(b => b.id === p.board) && p.board !== board().id) { $('board').value = p.board; onBoardChange(); }
    if ([...$('partition').options].some(o => o.value === p.partition)) { $('partition').value = p.partition; store.set('partition', p.partition); }
    if (typeof p.cdc === 'boolean') $('cdc').checked = p.cdc;
    updateStatus();
    renderPins();
    await refreshInstalled();
    const missing = Object.entries(p.libs || {}).filter(([n, v]) => installedNames.get(n) !== v);
    const fam = Boards.familyOf(board());
    const core = (await api.cliJson(['core', 'list'])).data?.platforms?.find(x => x.id === fam.core)?.installed_version;
    const coreNote = p.core && core && p.core !== core ? ` El proyecto se hizo con el núcleo ${fam.name} ${p.core} y tienes ${core}.` : '';
    if (!missing.length) { if (coreNote) banner(coreNote.trim(), 'Entendido', () => ($('banner').hidden = true)); return; }
    const list = missing.map(([n, v]) => `${n} ${v}` + (installedNames.has(n) ? ` (tienes ${installedNames.get(n)})` : '')).join(', ');
    banner(`Este proyecto usa: <b></b>.${coreNote}`, 'Instalar esas versiones', async () => {
      $('banner').hidden = true;
      for (const [n, v] of missing) await run(['lib', 'install', `${n}@${v}`]);
      await refreshInstalled();
      log('\n✔ Librerías del proyecto listas\n', 'ok-line');
    });
    $('banner').querySelector('b').textContent = list; // texto del archivo: nunca como HTML
  }

  // ---------- Fallos (Guru Meditation) ----------
  let buf = '', timer = null, crash = null;
  function watchCrash(text) {
    buf = (buf + text).slice(-20000);
    clearTimeout(timer);
    timer = setTimeout(() => { crash = Crash.detect(buf); $('btnCrash').hidden = !crash; }, 600); // espera a que llegue el backtrace completo
  }
  function clearCrash() { buf = ''; crash = null; $('btnCrash').hidden = true; }
  async function explainCrash() {
    if (!crash) return;
    if (!sketch) return alert('Abre el sketch que está corriendo en la placa.');
    showBottom('out');
    $('diag').innerHTML = '';
    const elf = `${await buildPathFor()}/${sketch.name}.ino.elf`;
    if (!(await api.exists(elf))) return diagBox('💥 ' + crash.title, crash.fix + ' Para ver la línea exacta, compila (Verificar) con la misma placa y opciones que cargaste.');
    const prop = await buildProps();
    const r = await api.toolExec(prop('compiler.path') + prop('compiler.prefix') + 'addr2line' + EXE, ['-pfiaC', '-e', elf, ...crash.addrs]);
    const names = new Set(allModels().map(e => e.name.toLowerCase()));
    const frames = Crash.frames(r.out, sketch.dir).map(f => ({ ...f, mine: f.mine || (/\/sketch\//i.test(f.file) && names.has(f.file.split('/').pop().toLowerCase())) }));
    const body = diagBox('💥 ' + crash.title, crash.fix);
    const mine = frames.filter(f => f.mine);
    if (mine.length) {
      body.append(el('p', null, 'Dónde pasó en tu código (de lo más reciente a lo más antiguo):'));
      for (const f of mine) {
        const b = el('button', 'small', `${f.fn} — ${f.file.split('/').pop()}:${f.line}`);
        b.onclick = () => goTo(f.file, f.line);
        body.append(b, ' ');
      }
    } else body.append(el('p', null, frames.length ? 'El fallo pasó dentro de librerías o del sistema, no en tu código.' : 'No se pudieron traducir las direcciones: ¿el programa cargado es el mismo que compilaste?'));
    const others = frames.filter(f => !f.mine).slice(0, 6);
    if (others.length) body.append(el('p', 'hint', 'Otras: ' + others.map(f => `${f.fn} (${f.file.split('/').pop()}:${f.line})`).join(' ← ')));
    body.append(el('p', 'hint', 'Si cambiaste el código después de cargarlo, las líneas pueden no coincidir.'));
  }

  // ---------- Subir archivos a LittleFS ----------
  async function runTool(label, exe, args) {
    streamId++;
    streamBuf = '';
    log(`\n> ${label}\n`, 'ok-line');
    const code = await api.toolStream(streamId, exe, args);
    return { code, text: streamBuf };
  }
  async function uploadFs() {
    if (busy || !sketch) return;
    const port = $('port').value;
    if (!port || port === '__ip') return alert('Elige el puerto de la placa (COM o WiFi).');
    busy = true;
    $('btnVerify').disabled = $('btnUpload').disabled = $('btnFs').disabled = true;
    try { await doUploadFs(port); } finally {
      busy = false;
      $('btnVerify').disabled = $('btnUpload').disabled = $('btnFs').disabled = false;
    }
  }
  async function doUploadFs(port) {
    showBottom('out');
    $('diag').innerHTML = '';
    const fail = (t, x) => { diagBox('📁 ' + t, x || ''); log(`\n✖ ${t}\n`, 'err-line'); };
    const bp = await buildPathFor();
    let csv = await api.readBuild(bp + '/partitions.csv');
    if (!csv) { // aún no se compiló con esta placa y partición
      const { code } = await run(['compile', '-b', fqbn(), '--build-path', bp, sketch.dir]);
      if (code !== 0) return fail('Primero tiene que compilar sin errores.');
      csv = await api.readBuild(bp + '/partitions.csv');
    }
    const part = csv && Flash.fsPartition(csv);
    if (!part) return fail('Esta partición no tiene espacio para archivos.', 'Elige "Normal", "Min SPIFFS" o "Sin OTA" en Partición y vuelve a intentar.');
    const size = await api.dataSize(sketch.dir);
    const kb = n => (n / 1024).toFixed(0) + ' KB';
    if (size > part.size * 0.9) return fail(`Los archivos ocupan ${kb(size)} y solo caben unos ${kb(part.size * 0.9)}.`, 'Quita archivos de data/ o usa una partición con más espacio.');
    const prop = await buildProps();
    const img = bp + '/littlefs.bin';
    const was = monOn;
    if (monOn) await stopMonitor();
    const t0 = Date.now();
    let { code } = await runTool(`mklittlefs (${kb(size)} en ${kb(part.size)})`, prop('runtime.tools.mklittlefs.path') + '/mklittlefs' + EXE,
      ['-c', sketch.dir + '/data', '-p', '256', '-b', '4096', '-s', String(part.size), img]);
    const net = isNet();
    if (code === 0 && net) {
      // Por WiFi: la placa tiene que tener ArduinoOTA corriendo (plantilla OTA); misma clave que al cargar.
      ({ code } = await runOta(prop('runtime.platform.path'), port, await api.otaPass(sketch.dir), img, true));
    } else if (code === 0) {
      const off = '0x' + part.offset.toString(16);
      ({ code } = await runTool(`esptool → ${port} en ${off}`, `${prop('runtime.tools.esptool_py.path')}/${prop('tools.esptool_py.cmd')}`,
        ['--chip', prop('build.mcu'), '--port', port, '--baud', prop('upload.speed'), 'write_flash', '-z', off, img]));
    }
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    if (code === 0) log(`\n✔ Archivos subidos en ${secs} s\n`, 'ok-line');
    else if (net) fail('No se pudieron subir los archivos por WiFi.', 'El programa de la placa tiene que tener OTA (plantilla "OTA + Monitor por WiFi") y la misma partición con la que lo cargaste.');
    else fail('No se pudieron subir los archivos.', 'Si dice que no encuentra la placa, mantén BOOT al empezar la carga o cierra otros programas que usen el puerto.');
    if (code === 0 && was) {
      showBottom('mon');
      if (net) return reopenWifiMonitor();
      await new Promise(r => setTimeout(r, 1500));
      await api.monReopen();
    }
  }

  // ---------- Editor de particiones (partitions.csv del sketch) ----------
  const customPart = () => [...models.values()].find(e => e.name === 'partitions.csv');
  const mb = n => (n / 1048576).toFixed(2) + ' MB';
  function partTable() {
    $('partApp').max = $('partOta').checked ? 1984 : 3968; // el navegador ajusta el valor si se pasa
    return Flash.makeTable(Number($('partApp').value), $('partOta').checked);
  }
  function renderPart() {
    $('partEditor').hidden = !sketch || !board().partitions;
    const t = partTable();
    $('partReset').hidden = !customPart();
    $('partAppVal').textContent = t.app ? mb(t.app) : '';
    const pct = n => (n / Flash.USABLE * 100).toFixed(1) + '%';
    $('partEditor').querySelector('.pb-app').style.width = pct(t.app || 0);
    $('partEditor').querySelector('.pb-ota').style.width = pct(t.ota ? t.app : 0);
    $('partEditor').querySelector('.pb-fs').style.width = pct(t.fs || 0);
    const info = t.error ? [t.error] : [`Programa ${mb(t.app)}${t.ota ? ' · copia para OTA ' + mb(t.app) : ''} · Archivos ${t.fs ? mb(t.fs) : 'sin espacio'}`];
    if (!t.error && !t.ota) info.push('Sin OTA no podrás cargar por WiFi.');
    if (customPart()) info.push('Este sketch usa su partitions.csv; "Partición" no se aplica.');
    $('partInfo').textContent = info.join(' ');
    $('partSave').disabled = !!t.error;
  }
  async function savePart() {
    const t = partTable();
    if (t.error || !sketch) return;
    const file = sketch.dir + '/partitions.csv';
    await api.writeFile(file, t.csv);
    const cp = customPart();
    if (cp) { cp.model.setValue(t.csv); cp.saved = cp.model.getAlternativeVersionId(); } else addModel({ name: 'partitions.csv', path: file, content: t.csv });
    renderFiles();
    updateStatus();
    renderPart();
    log(`\n✔ partitions.csv guardado: programa ${mb(t.app)}, archivos ${t.fs ? mb(t.fs) : 'ninguno'}. Carga por USB una vez para aplicar la tabla nueva.\n`, 'ok-line');
  }
  async function resetPart() {
    const cp = customPart();
    if (!cp || !confirm('¿Borrar partitions.csv del sketch y volver a usar "Partición"?')) return;
    await api.removePartitions(sketch.dir);
    cp.model.dispose();
    models.delete(cp.path);
    if (currentPath === cp.path) openFile(sketch.files[0].path);
    renderFiles();
    updateStatus();
    renderPart();
  }
  $('partApp').oninput = $('partOta').onchange = renderPart;
  $('partSave').onclick = savePart;
  $('partReset').onclick = resetPart;

  $('btnCrash').onclick = explainCrash;
  $('btnFs').onclick = uploadFs;
  return { renderPins, afterCompile, sketchOpened, watchCrash, clearCrash, customPart };
})();
window.V4 = V4;
