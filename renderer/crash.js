// Lee un "Guru Meditation" / backtrace del monitor y explica la causa. UMD: navegador y Node (tests).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Crash = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const CAUSES = [
    [/LoadProhibited|StoreProhibited|Load access fault|Store access fault/i, 'Acceso a memoria inválida',
      'Casi siempre es un puntero nulo o ya liberado: un objeto sin crear (new), un arreglo fuera de rango o un String usado tras borrarse.'],
    [/InstrFetchProhibited|Instruction access fault/i, 'Salto a código que no existe',
      'Se llamó a una función por un puntero inválido (callback sin asignar) o la pila se corrompió.'],
    [/IllegalInstruction|Illegal instruction/i, 'Instrucción ilegal',
      'Suele ser una función que debe devolver un valor y no tiene return, o memoria corrompida.'],
    [/IntegerDivideByZero/i, 'División entre cero', 'Revisa las divisiones con variables que pueden valer 0.'],
    [/LoadStoreAlignment|misaligned/i, 'Acceso desalineado', 'Se leyó un int/float desde una dirección que no es múltiplo de 4 (casts de buffers de bytes).'],
    [/stack overflow|Stack canary|stack protection fault/i, 'Se llenó la pila de una tarea',
      'Arreglos grandes dentro de funciones o recursión. Hazlos static/globales o da más pila en xTaskCreate.'],
    [/Interrupt wdt timeout/i, 'Watchdog de interrupción',
      'Una interrupción tarda demasiado o un bucle bloquea con las interrupciones apagadas. Las ISR deben ser cortas.'],
    [/Task watchdog got triggered|task_wdt/i, 'Watchdog de tarea',
      'Un bucle largo sin delay() ni yield() no deja trabajar al sistema. Agrega delay(1) dentro del bucle.'],
    [/Cache disabled but cached memory region accessed|Cache error/i, 'Interrupción leyendo la flash',
      'Una ISR se ejecuta mientras se escribe la flash. Marca la función con IRAM_ATTR y no uses Serial dentro.'],
    [/abort\(\) was called/i, 'abort(): el sistema se detuvo',
      'Una comprobación interna falló (memoria agotada, assert, excepción de C++). Mira la primera línea de tu código abajo.'],
    [/Double exception/i, 'Doble excepción', 'Falló mientras atendía otro fallo; suele ser pila corrompida.'],
  ];
  const START = /Guru Meditation Error|abort\(\) was called|stack overflow in task|Task watchdog got triggered|Interrupt wdt timeout/i;

  // Encuentra el último fallo en el texto. Devuelve null si no hay o si aún falta la parte con las direcciones.
  function detect(text) {
    const i = Math.max(...[...text.matchAll(new RegExp(START.source, 'gi'))].map(m => m.index), -1);
    if (i < 0) return null;
    const t = text.slice(i, i + 8000);
    const bt = t.match(/Backtrace:\s*((?:0x[0-9a-f]{8}:0x[0-9a-f]{8}\s*)+)/i);
    const mepc = t.match(/MEPC\s*:\s*(0x[0-9a-f]{8})/i);
    let addrs = [];
    if (bt) addrs = [...bt[1].matchAll(/(0x[0-9a-f]{8}):/gi)].map(m => m[1]); // Xtensa: PC de cada par
    else if (mepc) {
      // RISC-V (C3/C6) no trae backtrace: MEPC, RA y palabras de la pila que apuntan a código en flash.
      const ra = t.match(/\bRA\s*:\s*(0x[0-9a-f]{8})/i);
      const stack = t.slice(t.search(/Stack memory/i) >>> 0).match(/0x4[02][0-9a-f]{6}/gi) || [];
      // Las direcciones de retorno apuntan a la instrucción siguiente a la llamada: -2 cae en la línea que llamó.
      const back = a => '0x' + (parseInt(a, 16) - 2).toString(16).padStart(8, '0');
      addrs = [mepc[1], ...[ra?.[1], ...stack].filter(Boolean).map(back)];
    } else return null;
    addrs = [...new Set(addrs.map(a => a.toLowerCase()))].filter(a => !/^0x0+$/.test(a)).slice(0, 40);
    const c = CAUSES.find(([re]) => re.test(t));
    return { addrs, title: c?.[1] || 'El ESP32 se reinició por un fallo', fix: c?.[2] || 'Mira las funciones de tu código en la lista.' };
  }

  // Salida de addr2line -pfiaC: "0x4200abcd: loop() at C:/x/sketch.ino:12" (+ líneas "(inlined by)").
  function frames(out, sketchDir) {
    const dir = (sketchDir || '').replace(/\\/g, '/').toLowerCase();
    const res = [];
    for (const line of out.split(/\r?\n/)) {
      const m = line.match(/^\s*(?:0x[0-9a-f]+: )?(?:\(inlined by\) )?(.+?) at (.+):(\d+)/i);
      if (!m || m[2] === '??') continue;
      const file = m[2].replace(/\\/g, '/');
      res.push({ fn: m[1], file, line: +m[3], mine: !!dir && file.toLowerCase().startsWith(dir + '/') });
    }
    return res;
  }

  return { detect, frames };
});
