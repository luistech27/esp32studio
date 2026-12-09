// Autocompletar de Arduino/ESP32 en el editor, con explicación en español.
// [etiqueta, texto que se inserta (snippet de Monaco), explicación]
(function (root) {
  const ITEMS = [
    ['pinMode', 'pinMode(${1:pin}, ${2|OUTPUT,INPUT,INPUT_PULLUP,INPUT_PULLDOWN|});', 'Configura un pin como salida o entrada. INPUT_PULLUP activa la resistencia interna (botón a GND).'],
    ['digitalWrite', 'digitalWrite(${1:pin}, ${2|HIGH,LOW|});', 'Pone un pin de salida en HIGH (3.3 V) o LOW (0 V).'],
    ['digitalRead', 'digitalRead(${1:pin})', 'Lee un pin de entrada: devuelve HIGH o LOW.'],
    ['analogRead', 'analogRead(${1:pin})', 'Lee un pin analógico: 0 a 4095 (12 bits). En el ESP32 normal, los pines ADC2 no sirven con WiFi encendido.'],
    ['analogReadMilliVolts', 'analogReadMilliVolts(${1:pin})', 'Lee el voltaje del pin en milivoltios, ya calibrado.'],
    ['analogWrite', 'analogWrite(${1:pin}, ${2:valor});', 'PWM sencillo: valor de 0 a 255 (brillo de LED, velocidad de motor).'],
    ['ledcAttach', 'ledcAttach(${1:pin}, ${2:5000}, ${3:8});', 'PWM del núcleo 3.x: pin, frecuencia en Hz y bits de resolución. Reemplaza a ledcSetup + ledcAttachPin.'],
    ['ledcWrite', 'ledcWrite(${1:pin}, ${2:valor});', 'Cambia el ciclo de trabajo del PWM (núcleo 3.x: se usa el pin, no el canal).'],
    ['delay', 'delay(${1:1000});', 'Espera los milisegundos indicados. Mientras espera no hace nada más.'],
    ['millis', 'millis()', 'Milisegundos desde que arrancó la placa. Sirve para hacer cosas cada cierto tiempo sin delay.'],
    ['cada X ms (sin delay)', 'static unsigned long ${1:ultimo} = 0;\nif (millis() - ${1:ultimo} >= ${2:1000}) {\n  ${1:ultimo} = millis();\n  $0\n}', 'Repite un bloque cada cierto tiempo sin frenar el resto del loop.'],
    ['Serial.begin', 'Serial.begin(${1:115200});', 'Abre el puerto serie. Usa la misma velocidad en el monitor.'],
    ['Serial.println', 'Serial.println(${1});', 'Imprime en el monitor serie y salta de línea.'],
    ['Serial.printf', 'Serial.printf("${1:Valor}: %${2|d,.2f,s|}\\n", ${3:variable});', 'Imprime con formato: %d enteros, %.2f decimales, %s texto. "Nombre: valor" se ve en la pestaña Gráfica.'],
    ['Serial.available', 'if (Serial.available()) {\n  String ${1:linea} = Serial.readStringUntil(\'\\n\');\n  $0\n}', 'Lee una línea que mandes desde el monitor serie.'],
    ['WiFi.begin', 'WiFi.begin(${1:WIFI_SSID}, ${2:WIFI_PASS});\nwhile (WiFi.status() != WL_CONNECTED) delay(500);\nSerial.println(WiFi.localIP());', 'Conecta a tu red WiFi y espera. Pon el nombre y la clave en secrets.h para no subirlos a GitHub.'],
    ['WiFi.localIP', 'WiFi.localIP()', 'La IP que el router le dio al ESP32.'],
    ['WiFi.RSSI', 'WiFi.RSSI()', 'Intensidad de la señal WiFi en dBm (-50 muy buena, -80 mala).'],
    ['attachInterrupt', 'attachInterrupt(digitalPinToInterrupt(${1:pin}), ${2:alPulsar}, ${3|FALLING,RISING,CHANGE|});', 'Llama a una función al instante cuando cambia un pin. La función debe llevar IRAM_ATTR y ser corta.'],
    ['IRAM_ATTR', 'void IRAM_ATTR ${1:alPulsar}() {\n  $0\n}', 'Función de interrupción: se guarda en RAM para que responda rápido. No uses Serial ni delay dentro.'],
    ['touchRead', 'touchRead(${1:T0})', 'Lee un pin táctil (no existe en el C3 ni el C6). El valor cambia al tocarlo.'],
    ['esp_deep_sleep', 'esp_sleep_enable_timer_wakeup(${1:10} * 1000000ULL);\nesp_deep_sleep_start();', 'Duerme el ESP32 los segundos indicados gastando casi nada. Al despertar arranca desde setup().'],
    ['ESP.restart', 'ESP.restart();', 'Reinicia la placa.'],
    ['ESP.getFreeHeap', 'ESP.getFreeHeap()', 'RAM libre en bytes. Si baja y baja con el tiempo, hay una fuga de memoria.'],
    ['xTaskCreate', 'xTaskCreate(${1:tarea}, "${1:tarea}", ${2:4096}, NULL, ${3:1}, NULL);', 'Crea una tarea de FreeRTOS que corre en paralelo con loop().'],
    ['tarea FreeRTOS', 'void ${1:tarea}(void *) {\n  for (;;) {\n    $0\n    vTaskDelay(pdMS_TO_TICKS(${2:1000}));\n  }\n}', 'Cuerpo de una tarea: un bucle infinito que espera con vTaskDelay.'],
    ['Preferences', 'Preferences prefs;\nprefs.begin("${1:app}", false);\nint ${2:valor} = prefs.getInt("${2:valor}", 0);\nprefs.putInt("${2:valor}", ${2:valor} + 1);\nprefs.end();', 'Guarda datos en la flash que no se borran al apagar (necesita #include <Preferences.h>).'],
    ['setup y loop', 'void setup() {\n  Serial.begin(115200);\n  $0\n}\n\nvoid loop() {\n}', 'Esqueleto mínimo de un sketch.'],
  ];

  function register(monaco) {
    monaco.languages.registerCompletionItemProvider('cpp', {
      triggerCharacters: ['.'],
      provideCompletionItems(model, pos) {
        const w = model.getWordUntilPosition(pos);
        const range = { startLineNumber: pos.lineNumber, endLineNumber: pos.lineNumber, startColumn: w.startColumn, endColumn: w.endColumn };
        // "Serial.pr": la palabra es "pr"; si antes hay "Serial." se reemplaza también para no duplicarlo.
        const before = model.getLineContent(pos.lineNumber).slice(0, w.startColumn - 1);
        const obj = before.match(/(\w+)\.$/);
        if (obj) range.startColumn -= obj[0].length;
        const prefix = obj ? obj[1] + '.' : '';
        return {
          suggestions: ITEMS.filter(([label]) => !prefix || label.startsWith(prefix)).map(([label, insertText, doc]) => ({
            label, insertText, range,
            filterText: label.replace(/ .*/, ''),
            kind: insertText.includes('\n') ? monaco.languages.CompletionItemKind.Snippet : monaco.languages.CompletionItemKind.Function,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: doc,
            detail: 'ESP32',
          })),
        };
      },
    });
  }

  const api = { ITEMS, register };
  if (typeof module !== 'undefined') module.exports = api; else root.Snippets = api;
})(this);
