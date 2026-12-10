// Plantillas para crear sketches nuevos. 'main.ino' se renombra al nombre del sketch.
// La contraseña del WiFi va en secrets.h, que queda fuera de git (.gitignore del sketch).
(function (root) {
  const SECRETS = `#pragma once
// Tus datos privados. Este archivo NO se sube a GitHub (está en .gitignore).
#define WIFI_SSID "TU_RED_WIFI"
#define WIFI_PASS "TU_CLAVE_WIFI"

// Nombre y clave para cargar por WiFi (OTA) desde Esp32Studio.
#define OTA_NAME  "esp32studio"
#define OTA_PASS  "cambia-esta-clave"
`;

  // Igual que Serial pero también por WiFi (puerto 23). Esp32Studio se conecta aquí.
  const NETSERIAL = `#pragma once
#include <WiFi.h>

// NetSerial: imprime por USB y por WiFi a la vez, y lee de los dos.
// Usa NetSerial.println(...) en vez de Serial.println(...).
class NetSerialClass : public Stream {
  WiFiServer server{23};
  WiFiClient client;
 public:
  void begin() { server.begin(); server.setNoDelay(true); }
  // Llamar en cada loop(): acepta la conexión de Esp32Studio.
  void handle() {
    if (server.hasClient()) {
      if (client) client.stop();
      client = server.accept();
    }
  }
  bool connected() { return client.connected(); }
  using Print::write;
  size_t write(uint8_t c) override { return write(&c, 1); }
  size_t write(const uint8_t *b, size_t n) override {
    Serial.write(b, n);
    if (client.connected()) client.write(b, n);
    return n;
  }
  int available() override { return Serial.available() + (client.connected() ? client.available() : 0); }
  int read() override { if (Serial.available()) return Serial.read(); return client.connected() ? client.read() : -1; }
  int peek() override { if (Serial.available()) return Serial.peek(); return client.connected() ? client.peek() : -1; }
  void flush() override { Serial.flush(); }
};
inline NetSerialClass NetSerial;
`;

  const CONNECT = `  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("Conectando a WiFi");
  while (WiFi.status() != WL_CONNECTED) { delay(300); Serial.print("."); }
  Serial.printf("\\nConectado. IP: %s\\n", WiFi.localIP().toString().c_str());`;

  const TEMPLATES = [
    {
      id: 'blink', name: 'Parpadeo (Blink)', any: true,
      desc: 'El primer programa: prende y apaga el LED de la placa cada medio segundo. Sirve para probar que la carga funciona.',
      libs: [],
      files: {
        'main.ino': `// En el ESP32-C6 y S3 el LED es RGB: LED_BUILTIN también funciona.
#ifndef LED_BUILTIN
#define LED_BUILTIN 2  // ESP32 de 30 pines: LED azul en GPIO2
#endif

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  delay(500);
}
`,
      },
    },
    {
      id: 'analog-plot', name: 'Leer un sensor y graficarlo', any: true,
      desc: 'Lee un pin analógico (potenciómetro, LDR, sensor de humedad…) y lo manda al monitor. Ábrelo en la pestaña Gráfica.',
      libs: [],
      files: {
        'main.ino': `// Cambia el pin si usas otro: A0 existe en UNO, Nano, Mega, Pico y ESP32.
const int SENSOR = A0;

void setup() {
  Serial.begin(115200);
}

void loop() {
  int valor = analogRead(SENSOR);
  Serial.print("Sensor: ");
  Serial.println(valor);  // "Nombre: valor" se dibuja en la pestaña Gráfica
  delay(100);
}
`,
      },
    },
    {
      id: 'ota', name: 'OTA + Monitor por WiFi',
      desc: 'Empieza aquí: después de cargarla una vez por USB, cargas y ves el monitor sin cable.',
      libs: [],
      files: {
        'main.ino': `#include <WiFi.h>
#include <ArduinoOTA.h>
#include "secrets.h"
#include "NetSerial.h"

void setup() {
  Serial.begin(115200);
${CONNECT}

  ArduinoOTA.setHostname(OTA_NAME);
  ArduinoOTA.setPassword(OTA_PASS);
  ArduinoOTA.begin();   // aparece en Esp32Studio como puerto de red
  NetSerial.begin();    // monitor por WiFi en el puerto 23
}

unsigned long last = 0;

void loop() {
  ArduinoOTA.handle();
  NetSerial.handle();

  // Lo que escribas en el monitor (USB o WiFi) llega aquí.
  while (NetSerial.available()) {
    String cmd = NetSerial.readStringUntil('\\n');
    cmd.trim();
    NetSerial.println("Recibido: " + cmd);
  }

  if (millis() - last > 2000) {
    last = millis();
    NetSerial.printf("Vivo %lu s · WiFi %d dBm\\n", millis() / 1000, WiFi.RSSI());
  }
}
`,
        'secrets.h': SECRETS,
        'NetSerial.h': NETSERIAL,
      },
    },
    {
      id: 'wifi', name: 'Conectar a WiFi',
      desc: 'Lo mínimo: se conecta a tu red e imprime la IP.',
      libs: [],
      files: {
        'main.ino': `#include <WiFi.h>
#include "secrets.h"

void setup() {
  Serial.begin(115200);
${CONNECT}
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi perdido, reconectando...");
    WiFi.reconnect();
    delay(2000);
  }
  delay(1000);
}
`,
        'secrets.h': SECRETS,
      },
    },
    {
      id: 'web', name: 'Servidor web (prender LED)',
      desc: 'Página web en la IP del ESP32 con botones para prender y apagar un pin.',
      libs: [],
      files: {
        'main.ino': `#include <WiFi.h>
#include <WebServer.h>
#include "secrets.h"

const int LED = 2;  // cambia al pin de tu LED
WebServer server(80);

String page() {
  bool on = digitalRead(LED);
  return String("<!doctype html><meta name=viewport content='width=device-width'>"
    "<style>body{font-family:sans-serif;text-align:center;padding:2em}a{display:inline-block;padding:1em 2em;margin:.5em;background:#0891b2;color:#fff;border-radius:8px;text-decoration:none}</style>"
    "<h1>ESP32</h1><p>LED: <b>") + (on ? "PRENDIDO" : "APAGADO") + "</b></p><a href='/on'>Prender</a><a href='/off'>Apagar</a>";
}

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
${CONNECT}
  server.on("/", [] { server.send(200, "text/html", page()); });
  server.on("/on", [] { digitalWrite(LED, HIGH); server.sendHeader("Location", "/"); server.send(303); });
  server.on("/off", [] { digitalWrite(LED, LOW); server.sendHeader("Location", "/"); server.send(303); });
  server.begin();
  Serial.println("Abre en el navegador: http://" + WiFi.localIP().toString());
}

void loop() { server.handleClient(); }
`,
        'secrets.h': SECRETS,
      },
    },
    {
      id: 'web-fs', name: 'Servidor web con archivos (LittleFS)',
      desc: 'Sirve la página de la carpeta data/ desde la flash. Edita data/index.html y súbela con "📁 Subir archivos".',
      libs: [],
      files: {
        'main.ino': `#include <WiFi.h>
#include <WebServer.h>
#include <LittleFS.h>
#include "secrets.h"

WebServer server(80);

// Manda un archivo de LittleFS; si no existe, avisa que falta subir data/.
void sendFile(const String &path, const char *type) {
  File f = LittleFS.open(path, "r");
  if (!f) { server.send(404, "text/plain", "Falta " + path + ": usa 'Subir archivos' en Esp32Studio"); return; }
  server.streamFile(f, type);
  f.close();
}

void setup() {
  Serial.begin(115200);
  if (!LittleFS.begin(true)) Serial.println("No se pudo montar LittleFS");  // true: lo formatea la primera vez
${CONNECT}
  server.on("/", [] { sendFile("/index.html", "text/html"); });
  server.on("/estado", [] {
    server.send(200, "application/json",
      "{\\"segundos\\":" + String(millis() / 1000) + ",\\"rssi\\":" + String(WiFi.RSSI()) +
      ",\\"libre\\":" + String(LittleFS.totalBytes() - LittleFS.usedBytes()) + "}");
  });
  server.begin();
  Serial.println("Abre en el navegador: http://" + WiFi.localIP().toString());
}

void loop() { server.handleClient(); }
`,
        'secrets.h': SECRETS,
        'data/index.html': `<!doctype html>
<html lang="es">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>ESP32</title>
<style>
  body { font-family: sans-serif; background: #0b1020; color: #dbe4ff; text-align: center; padding: 2em; }
  b { color: #22d3ee; font-size: 1.6em; }
</style>
<h1>Hola desde LittleFS</h1>
<p>Esta página vive en la flash del ESP32 (carpeta data/ del sketch).</p>
<p>Encendido hace <b id="s">…</b> s · WiFi <b id="r">…</b> dBm</p>
<p>Espacio libre: <span id="l">…</span> bytes</p>
<script>
  async function tick() {
    try {
      const e = await (await fetch('/estado')).json();
      s.textContent = e.segundos; r.textContent = e.rssi; l.textContent = e.libre;
    } catch (err) {}
  }
  tick(); setInterval(tick, 2000);
</script>
</html>
`,
      },
    },
    {
      id: 'ap', name: 'Punto de acceso (red propia)',
      desc: 'El ESP32 crea su propia red WiFi; te conectas con el celular y abres 192.168.4.1.',
      libs: [],
      files: {
        'main.ino': `#include <WiFi.h>
#include <WebServer.h>

const char *AP_NAME = "ESP32-Studio";
const char *AP_PASS = "12345678";  // mínimo 8 caracteres
WebServer server(80);

void setup() {
  Serial.begin(115200);
  WiFi.softAP(AP_NAME, AP_PASS);
  Serial.printf("Red: %s  Clave: %s  IP: %s\\n", AP_NAME, AP_PASS, WiFi.softAPIP().toString().c_str());
  server.on("/", [] {
    server.send(200, "text/html", "<meta name=viewport content='width=device-width'><h1>Hola desde el ESP32</h1><p>Clientes conectados: " + String(WiFi.softAPgetStationNum()) + "</p>");
  });
  server.begin();
}

void loop() { server.handleClient(); }
`,
      },
    },
    {
      id: 'wifimanager', name: 'WiFiManager (configurar desde el celular)',
      desc: 'Sin contraseña en el código: la primera vez crea la red "ESP32-Config" y eliges tu WiFi desde el celular.',
      libs: ['WiFiManager'],
      files: {
        'main.ino': `#include <WiFiManager.h>

void setup() {
  Serial.begin(115200);
  WiFiManager wm;
  // wm.resetSettings();  // descomenta para olvidar la red guardada
  if (!wm.autoConnect("ESP32-Config")) {
    Serial.println("No se configuró, reiniciando...");
    ESP.restart();
  }
  Serial.println("Conectado. IP: " + WiFi.localIP().toString());
}

void loop() {}
`,
      },
    },
    {
      id: 'mqtt', name: 'MQTT (publicar y recibir)',
      desc: 'Se conecta a un broker MQTT, publica cada 5 s y escucha un tema.',
      libs: ['PubSubClient'],
      files: {
        'main.ino': `#include <WiFi.h>
#include <PubSubClient.h>
#include "secrets.h"

const char *BROKER = "test.mosquitto.org";  // broker público de prueba
const char *TOPIC_OUT = "esp32studio/demo/estado";
const char *TOPIC_IN = "esp32studio/demo/comando";

WiFiClient net;
PubSubClient mqtt(net);

void onMessage(char *topic, byte *payload, unsigned int len) {
  Serial.printf("[%s] %.*s\\n", topic, len, (char *)payload);
}

void reconnect() {
  while (!mqtt.connected()) {
    Serial.print("Conectando a MQTT...");
    if (mqtt.connect(("esp32-" + WiFi.macAddress()).c_str())) {
      Serial.println(" ok");
      mqtt.subscribe(TOPIC_IN);
    } else {
      Serial.printf(" falló (%d), reintento en 3 s\\n", mqtt.state());
      delay(3000);
    }
  }
}

void setup() {
  Serial.begin(115200);
${CONNECT}
  mqtt.setServer(BROKER, 1883);
  mqtt.setCallback(onMessage);
}

unsigned long last = 0;

void loop() {
  if (!mqtt.connected()) reconnect();
  mqtt.loop();
  if (millis() - last > 5000) {
    last = millis();
    mqtt.publish(TOPIC_OUT, String(millis() / 1000).c_str());
  }
}
`,
        'secrets.h': SECRETS,
      },
    },
    {
      id: 'ble-uart', name: 'BLE UART (terminal Bluetooth)',
      desc: 'Funciona en las 4 placas. Pruébalo con la pestaña Bluetooth de Esp32Studio o una app como nRF Connect / Serial Bluetooth Terminal.',
      libs: [],
      files: {
        'main.ino': `#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLE2902.h>

// Nordic UART Service: el "puerto serie" estándar de BLE.
#define NUS_SERVICE "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
#define NUS_RX      "6e400002-b5a3-f393-e0a9-e50e24dcca9e"  // la PC/celular escribe aquí
#define NUS_TX      "6e400003-b5a3-f393-e0a9-e50e24dcca9e"  // el ESP32 avisa (notify) aquí

BLECharacteristic *tx;
bool connected = false;

void bleSend(const String &s) {
  if (!connected) return;
  tx->setValue(s);
  tx->notify();
}

class ServerCB : public BLEServerCallbacks {
  void onConnect(BLEServer *) override { connected = true; Serial.println("BLE conectado"); }
  void onDisconnect(BLEServer *s) override {
    connected = false;
    Serial.println("BLE desconectado");
    s->startAdvertising();  // vuelve a ser visible
  }
};

class RxCB : public BLECharacteristicCallbacks {
  String buf;  // los mensajes largos llegan en trozos de 20 bytes
  void onWrite(BLECharacteristic *c) override {
    String part = c->getValue();
    buf += part;
    if (part.length() >= 20 && !part.endsWith("\\n")) return;  // faltan trozos
    String msg = buf;
    buf = "";
    msg.trim();
    Serial.println("BLE recibió: " + msg);
    bleSend("Recibido: " + msg + "\\n");
  }
};

void setup() {
  Serial.begin(115200);
  BLEDevice::init("ESP32-Studio");
  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(new ServerCB());
  BLEService *svc = server->createService(NUS_SERVICE);
  tx = svc->createCharacteristic(NUS_TX, BLECharacteristic::PROPERTY_NOTIFY);
  tx->addDescriptor(new BLE2902());
  BLECharacteristic *rx = svc->createCharacteristic(NUS_RX, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  rx->setCallbacks(new RxCB());
  svc->start();
  BLEAdvertising *adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(NUS_SERVICE);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
  Serial.println("Visible por BLE como ESP32-Studio");
}

unsigned long last = 0;

void loop() {
  if (millis() - last > 2000) {
    last = millis();
    bleSend("Vivo " + String(millis() / 1000) + " s\\n");
  }
}
`,
      },
    },
    {
      id: 'ble-scan', name: 'Escáner BLE',
      desc: 'Lista los dispositivos Bluetooth LE cercanos con su señal (RSSI). Funciona en las 4 placas.',
      libs: [],
      files: {
        'main.ino': `#include <BLEDevice.h>
#include <BLEScan.h>

BLEScan *scan;

void setup() {
  Serial.begin(115200);
  BLEDevice::init("");
  scan = BLEDevice::getScan();
  scan->setActiveScan(true);  // pide el nombre a cada dispositivo
}

void loop() {
  Serial.println("Buscando 5 s...");
  BLEScanResults *found = scan->start(5, false);
  for (int i = 0; i < found->getCount(); i++) {
    BLEAdvertisedDevice d = found->getDevice(i);
    Serial.printf("  %s  %4d dBm  %s\\n", d.getAddress().toString().c_str(), d.getRSSI(),
                  d.haveName() ? d.getName().c_str() : "(sin nombre)");
  }
  Serial.printf("Total: %d\\n\\n", found->getCount());
  scan->clearResults();
  delay(2000);
}
`,
      },
    },
    {
      id: 'bt-serial', name: 'Bluetooth Serial (clásico)',
      desc: 'Puente entre Serial y Bluetooth clásico. Empareja "ESP32-Studio" en Windows y aparece como puerto COM 🔵. Solo el ESP32 normal tiene Bluetooth clásico.',
      boards: ['esp32'],
      libs: [],
      files: {
        'main.ino': `#include <BluetoothSerial.h>

BluetoothSerial SerialBT;

void setup() {
  Serial.begin(115200);
  SerialBT.begin("ESP32-Studio");  // nombre al emparejar desde Windows o el celular
  Serial.println("Empareja ESP32-Studio por Bluetooth");
}

void loop() {
  // Lo que llega por USB sale por Bluetooth y viceversa.
  while (Serial.available()) SerialBT.write(Serial.read());
  while (SerialBT.available()) {
    String msg = SerialBT.readStringUntil('\\n');
    Serial.println("BT: " + msg);
    SerialBT.println("Recibido: " + msg);
  }
}
`,
      },
    },
  ];

  const api = { TEMPLATES };
  if (typeof module !== 'undefined') module.exports = api; else root.Templates = api;
})(this);
