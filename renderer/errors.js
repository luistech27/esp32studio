// Traduce la salida de arduino-cli / esptool / monitor a consejos en español.
// action: { type: 'partition' | 'search' | 'board', value } -> la UI muestra un botón.
// only: familia de placas a la que aplica el consejo (esp32, avr, rp2040); sin only, a todas.
(function (root) {
  const RULES = [
    {
      re: /stk500_getsync|stk500_recv|not in sync|programmer is not responding/i,
      only: 'avr',
      title: 'La placa no respondió al cargar',
      fix: 'Revisa que el puerto sea el de la placa. Si es un Arduino Nano chino (chip CH340), casi siempre usa el bootloader viejo: prueba con "Arduino Nano (bootloader viejo)".',
      action: () => ({ type: 'board', value: 'nano-old', label: 'Probar Nano (bootloader viejo)' }),
    },
    {
      re: /No drive to deploy|RPI-RP2|Unable to build drive list|No accessible RP-series devices|picotool/i,
      only: 'rp2040',
      title: 'El Pico no entró en modo carga',
      fix: 'Desconecta el Pico, mantén apretado el botón BOOTSEL y vuelve a conectarlo (aparece como disco RPI-RP2). Suelta el botón y carga de nuevo.',
    },
    {
      re: /Sketch too big|text section exceeds available space|section `\.\w+' will not fit/i,
      title: 'El programa no cabe en la partición',
      fix: 'Cambia el esquema de particiones a "Huge APP" (3 MB, sin OTA) y vuelve a compilar.',
      action: () => ({ type: 'partition', value: 'huge_app', label: 'Usar Huge APP' }),
    },
    {
      re: /Sketch too big|text section exceeds available space|will not fit in region/i,
      only: 'avr',
      title: 'El programa no cabe en la memoria de la placa',
      fix: 'El UNO y el Nano tienen 32 KB (el Mega, 256 KB). Quita librerías que no uses, pon los textos fijos con F("texto") en Serial.print y evita String grandes.',
    },
    {
      re: /This chip is (ESP32[\w-]*),? not (ESP32[\w-]*)/i,
      title: m => `Placa equivocada: conectaste un ${m[1]} pero elegiste ${m[2]}`,
      fix: m => `Selecciona la placa ${m[1]} arriba y vuelve a cargar.`,
    },
    {
      re: /Wrong boot mode|Failed to connect to ESP32|Waiting for packet header|No serial data received/i,
      title: 'El ESP32 no entró en modo de carga',
      fix: 'Mantén presionado el botón BOOT, dale a Cargar y suéltalo cuando veas "Connecting..." / "Writing". En C3 Mini: BOOT presionado + toca RESET.',
    },
    {
      re: /Permission denied: '\/dev\/|\[Errno 13\][^\n]*\/dev\/|EACCES[^\n]*\/dev\//i,
      title: 'Linux no te deja usar el puerto USB',
      fix: 'Tu usuario no tiene permiso para el puerto. Abre una terminal, ejecuta: sudo usermod -aG dialout $USER  y luego cierra sesión y vuelve a entrar (o reinicia).',
    },
    {
      re: /could not open port|Access is denied|Acceso denegado|PermissionError|port is busy|Resource busy/i,
      title: 'El puerto COM está ocupado',
      fix: 'Cierra el monitor serie, el Arduino IDE u otro programa que use ese puerto y vuelve a intentar.',
    },
    {
      re: /FileNotFoundError|cannot find the file specified|no se puede encontrar el archivo|port .* not found|Port monitor error/i,
      title: 'No se encuentra la placa en ese puerto',
      fix: 'Revisa el cable (algunos solo cargan, no pasan datos), refresca la lista de puertos y elige el COM correcto. Si no aparece ningún COM nuevo, falta el driver CH340 o CP210x.',
    },
    {
      re: /'(ledcSetup|ledcAttachPin|ledcDetachPin)' was not declared/,
      title: m => `'${m[1]}' ya no existe en el núcleo ESP32 3.x`,
      fix: 'En 3.x se usa ledcAttach(pin, frecuencia, resolucion) y luego ledcWrite(pin, valor) (con el pin, no con el canal). El código viene de un tutorial para 2.x.',
    },
    {
      re: /'(timerAlarmWrite|timerAlarmEnable|timerAlarmDisable)' was not declared|too many arguments to function 'hw_timer_t\* timerBegin/,
      title: 'API de timers cambió en el núcleo ESP32 3.x',
      fix: 'En 3.x: timer = timerBegin(1000000); timerAttachInterrupt(timer, &onTimer); timerAlarm(timer, 1000000, true, 0);',
    },
    {
      re: /fatal error: ([\w./+-]+\.h): No such file or directory/,
      title: m => `Falta la librería que trae ${m[1]}`,
      fix: 'Búscala en el panel de Librerías (solo se muestran las compatibles con ESP32).',
      action: m => ({ type: 'search', value: m[1], label: `Buscar ${m[1]}` }),
    },
    {
      re: /Multiple libraries were found for "([^"]+)"/,
      title: m => `Hay varias librerías que traen ${m[1]}`,
      fix: 'Revisa en la salida cuál "Used" (usó) y cuál "Not used". Si usó la equivocada, desinstala la otra.',
    },
    {
      re: /Authentication Failed|Authentication failed/i,
      title: 'Clave OTA incorrecta',
      fix: 'La clave no coincide con la que tiene cargada el ESP32. Esp32Studio usa OTA_PASS de secrets.h: ponla igual que la que cargaste por USB.',
    },
    {
      re: /No response from the ESP|No Answer|Listen Failed|Host .* Not Found|Sending invitation .*Failed/i,
      title: 'El ESP32 no respondió por WiFi',
      fix: 'Revisa que la PC y el ESP32 estén en la misma red y que el sketch cargado tenga ArduinoOTA. Si Windows preguntó por el Firewall, permite "espota" en redes privadas (el ESP32 se conecta de regreso a la PC).',
    },
    {
      re: /Brownout detector was triggered/i,
      title: 'Reinicio por voltaje bajo (brownout)',
      fix: 'La alimentación no aguanta, típico al encender el WiFi. Usa otro cable o puerto USB, o pon un capacitor de 100–470 µF entre 3V3 y GND.',
    },
  ];

  function explain(text) {
    const out = [];
    for (const r of RULES) {
      const m = text.match(r.re);
      if (!m) continue;
      const v = f => (typeof f === 'function' ? f(m) : f);
      out.push({ title: v(r.title), fix: v(r.fix), action: r.action ? r.action(m) : null, only: r.only });
    }
    return out;
  }

  const api = { explain };
  if (typeof module !== 'undefined') module.exports = api; else root.Errors = api;
})(this);
