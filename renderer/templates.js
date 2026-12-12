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
      id: 'motor-dc', name: 'Robótica: motor DC con L298N / TB6612', any: true,
      desc: 'Acelera y frena un motor en los dos sentidos. Mira la velocidad en la pestaña Gráfica.',
      libs: [],
      files: {
        'main.ino': `// Motor DC con driver L298N o TB6612 (pines para {BOARD}).
// IN1 -> {M1}, IN2 -> {M2}, GND del driver con GND de la placa.
// L298N: deja puesto el jumper de ENA. TB6612: PWMA y STBY a 3.3/5 V.
// El motor se alimenta del driver (pilas o fuente), NUNCA del pin 5V de la placa.
const int IN1 = {M1}, IN2 = {M2};

// velocidad de -255 (atrás) a 255 (adelante); 0 = frenar
void motor(int velocidad) {
  velocidad = constrain(velocidad, -255, 255);
  analogWrite(IN1, velocidad > 0 ? velocidad : 0);
  analogWrite(IN2, velocidad < 0 ? -velocidad : 0);
}

void setup() {
  Serial.begin(115200);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
}

void loop() {
  for (int v = -255; v <= 255; v += 5) { motor(v); Serial.print("Velocidad: "); Serial.println(v); delay(40); }
  for (int v = 255; v >= -255; v -= 5) { motor(v); Serial.print("Velocidad: "); Serial.println(v); delay(40); }
}
`,
      },
    },
    {
      id: 'stepper', name: 'Robótica: motor paso a paso 28BYJ-48', any: true,
      desc: 'Una vuelta adelante y una atrás con el 28BYJ-48 y su placa ULN2003. Sin librerías.',
      libs: [],
      files: {
        'main.ino': `// Motor paso a paso 28BYJ-48 con placa ULN2003 (pines para {BOARD}).
// IN1 -> {M1}, IN2 -> {M2}, IN3 -> {M3}, IN4 -> {M4}.
// Alimenta la ULN2003 con 5 V (el motor consume ~240 mA) y une los GND.
const int PINES[4] = {{M1}, {M2}, {M3}, {M4}};
const int PASOS_POR_VUELTA = 4096;  // medio paso, con la caja reductora
const int ESPERA_US = 1000;         // menos = más rápido (bajo ~800 se salta pasos)

// Medio paso: 8 combinaciones de bobinas
const byte SECUENCIA[8] = {0b1000, 0b1100, 0b0100, 0b0110, 0b0010, 0b0011, 0b0001, 0b1001};
int fase = 0;

void girar(long pasos) {
  int dir = pasos > 0 ? 1 : -1;
  for (long i = 0; i < abs(pasos); i++) {
    fase = (fase + dir + 8) % 8;
    for (int b = 0; b < 4; b++) digitalWrite(PINES[b], (SECUENCIA[fase] >> (3 - b)) & 1);
    delayMicroseconds(ESPERA_US);
  }
  for (int b = 0; b < 4; b++) digitalWrite(PINES[b], LOW);  // apaga bobinas: no se calienta
}

void setup() {
  Serial.begin(115200);
  for (int b = 0; b < 4; b++) pinMode(PINES[b], OUTPUT);
}

void loop() {
  Serial.println("Una vuelta adelante");
  girar(PASOS_POR_VUELTA);
  delay(500);
  Serial.println("Una vuelta atrás");
  girar(-PASOS_POR_VUELTA);
  delay(500);
}
`,
      },
    },
    {
      id: 'robot-obstacles', name: 'Robótica: robot que esquiva obstáculos', any: true,
      desc: 'Carrito de 2 motores con L298N y sensor HC-SR04: avanza, y si ve algo cerca retrocede y gira.',
      libs: [],
      files: {
        'main.ino': `// Robot que esquiva obstáculos (pines para {BOARD}).
// L298N: IN1 -> {M1}, IN2 -> {M2} (motor izquierdo), IN3 -> {M3}, IN4 -> {M4} (motor derecho).
//        Deja puestos los jumpers de ENA y ENB. GND del L298N con GND de la placa.
// HC-SR04: TRIG -> {I1}, ECHO -> {I2}{ECHO_NOTE}
const int IN1 = {M1}, IN2 = {M2}, IN3 = {M3}, IN4 = {M4};
const int TRIG = {I1}, ECHO = {I2};
const int VELOCIDAD = 180;   // 0-255; si el robot no arranca, súbela
const int DISTANCIA_CM = 20; // a esta distancia esquiva

void motores(int izq, int der) {
  analogWrite(IN1, izq > 0 ? izq : 0);
  analogWrite(IN2, izq < 0 ? -izq : 0);
  analogWrite(IN3, der > 0 ? der : 0);
  analogWrite(IN4, der < 0 ? -der : 0);
}

float distancia() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 30000);  // 30 ms = nada a menos de ~5 m
  return us ? us / 58.0 : 999;
}

void setup() {
  Serial.begin(115200);
  pinMode(IN1, OUTPUT); pinMode(IN2, OUTPUT); pinMode(IN3, OUTPUT); pinMode(IN4, OUTPUT);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  delay(2000);  // tiempo para dejarlo en el piso
}

void loop() {
  float d = distancia();
  Serial.print("Distancia: ");
  Serial.println(d);
  if (d < DISTANCIA_CM) {
    motores(-VELOCIDAD, -VELOCIDAD);  // atrás
    delay(400);
    motores(VELOCIDAD, -VELOCIDAD);   // gira sobre sí mismo
    delay(350);
  } else {
    motores(VELOCIDAD, VELOCIDAD);    // adelante
  }
  delay(50);
}
`,
      },
    },
    {
      id: 'encoder', name: 'Robótica: leer un encoder', any: true,
      desc: 'Cuenta los pulsos de un encoder (de motor o perilla KY-040) con interrupciones y los grafica.',
      libs: [],
      files: {
        'main.ino': `// Encoder de cuadratura: motor con encoder o perilla KY-040 (pines para {BOARD}).
// Canal A (CLK) -> {I1}, canal B (DT) -> {I2}, VCC -> 3.3 V o 5 V según tu placa, GND -> GND.
#ifndef IRAM_ATTR
#define IRAM_ATTR  // solo el ESP32 necesita guardar la interrupción en RAM
#endif
const int ENC_A = {I1}, ENC_B = {I2};
volatile long pulsos = 0;

void IRAM_ATTR alGirar() {
  pulsos += digitalRead(ENC_B) ? 1 : -1;  // B dice el sentido
}

void setup() {
  Serial.begin(115200);
  pinMode(ENC_A, INPUT_PULLUP);
  pinMode(ENC_B, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(ENC_A), alGirar, RISING);
}

void loop() {
  noInterrupts();
  long p = pulsos;
  interrupts();
  Serial.print("Pulsos: ");
  Serial.println(p);
  delay(100);
}
`,
      },
    },
    {
      id: 'pid', name: 'Robótica: control PID de velocidad', any: true,
      desc: 'Motor DC con encoder que mantiene la velocidad que pidas. Ajusta Kp, Ki y Kd en vivo desde la pestaña Gráfica → Ajuste PID.',
      libs: [],
      files: {
        'main.ino': `// Control PID de velocidad: motor DC con encoder (pines para {BOARD}).
// Driver L298N/TB6612: IN1 -> {M1}, IN2 -> {M2} (jumper de ENA puesto).
// Encoder del motor: canal A -> {I1}, canal B -> {I2}.
// Abre el monitor serie y la pestaña Gráfica: el panel "Ajuste PID" manda kp=, ki=, kd= y obj=.
#ifndef IRAM_ATTR
#define IRAM_ATTR
#endif
const int IN1 = {M1}, IN2 = {M2}, ENC_A = {I1}, ENC_B = {I2};
const unsigned long PERIODO_MS = 50;

float kp = 0.5, ki = 1.0, kd = 0.0;
float objetivo = 300;  // pulsos por segundo; negativo = al revés
float integral = 0, errorPrevio = 0;
volatile long pulsos = 0;

void IRAM_ATTR alGirar() { pulsos += digitalRead(ENC_B) ? 1 : -1; }

void motor(int u) {
  u = constrain(u, -255, 255);
  analogWrite(IN1, u > 0 ? u : 0);
  analogWrite(IN2, u < 0 ? -u : 0);
}

// Lee líneas como "kp=1.5" que manda Esp32Studio (o que escribas en el monitor).
void leerComandos() {
  static char linea[24];
  static byte n = 0;
  while (Serial.available()) {
    char c = Serial.read();
    if (c != '\\n' && c != '\\r') { if (n < sizeof(linea) - 1) linea[n++] = c; continue; }
    linea[n] = 0;
    n = 0;
    char *igual = strchr(linea, '=');
    if (!igual) continue;
    *igual = 0;
    float v = atof(igual + 1);
    if (!strcmp(linea, "kp")) kp = v;
    else if (!strcmp(linea, "ki")) ki = v;
    else if (!strcmp(linea, "kd")) kd = v;
    else if (!strcmp(linea, "obj")) objetivo = v;
    else continue;
    integral = 0;  // empieza limpio con los valores nuevos
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(ENC_A, INPUT_PULLUP);
  pinMode(ENC_B, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(ENC_A), alGirar, RISING);
}

void loop() {
  leerComandos();
  static unsigned long antes = 0;
  if (millis() - antes < PERIODO_MS) return;
  antes += PERIODO_MS;

  noInterrupts();
  long p = pulsos;
  pulsos = 0;
  interrupts();

  const float dt = PERIODO_MS / 1000.0;
  float velocidad = p / dt;
  float error = objetivo - velocidad;
  integral = constrain(integral + error * dt, -255 / max(ki, 0.01f), 255 / max(ki, 0.01f));  // sin "windup"
  float derivada = (error - errorPrevio) / dt;
  errorPrevio = error;
  float salida = kp * error + ki * integral + kd * derivada;
  motor(salida);

  Serial.print("Objetivo: "); Serial.print(objetivo);
  Serial.print(" Velocidad: "); Serial.print(velocidad);
  Serial.print(" Salida: "); Serial.println(constrain(salida, -255, 255));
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
      desc: 'Sirve la página de la carpeta data/ desde la flash. Edita data/index.html y súbela con "📁 Subir data/" (por USB, o por WiFi después de la primera carga).',
      libs: [],
      files: {
        'main.ino': `#include <WiFi.h>
#include <WebServer.h>
#include <LittleFS.h>
#include <ArduinoOTA.h>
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

  // OTA: después de la primera carga por USB, el programa y data/ se suben por WiFi.
  ArduinoOTA.setHostname(OTA_NAME);
  ArduinoOTA.setPassword(OTA_PASS);
  ArduinoOTA.onStart([] { LittleFS.end(); });  // suelta los archivos antes de reescribirlos
  ArduinoOTA.begin();
}

void loop() {
  server.handleClient();
  ArduinoOTA.handle();
}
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
      id: 'espnow', name: 'ESP-NOW (placas que se hablan sin router)',
      desc: 'Carga el mismo sketch en 2 o más ESP32: se mandan mensajes entre ellas sin WiFi ni router, hasta ~100 m. Lo que escribas en el monitor llega a las demás.',
      libs: [],
      files: {
        'main.ino': `#include <WiFi.h>
#include <esp_now.h>

// Todas las placas mandan a la dirección "de todos" (broadcast): no hay que copiar MACs.
const uint8_t TODOS[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};
unsigned long enviados = 0, antes = 0;

// Llega un mensaje de otra placa.
void alRecibir(const esp_now_recv_info_t *info, const uint8_t *datos, int largo) {
  char mac[18];
  snprintf(mac, sizeof(mac), "%02X:%02X:%02X:%02X:%02X:%02X",
           info->src_addr[0], info->src_addr[1], info->src_addr[2], info->src_addr[3], info->src_addr[4], info->src_addr[5]);
  Serial.printf("De %s (%d dBm): %.*s\\n", mac, info->rx_ctrl->rssi, largo, (const char *)datos);
}

void enviar(const String &texto) {
  esp_err_t r = esp_now_send(TODOS, (const uint8_t *)texto.c_str(), min((int)texto.length(), 250));  // máx. 250 bytes
  if (r != ESP_OK) Serial.printf("No se pudo enviar (%s)\\n", esp_err_to_name(r));
}

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);  // ESP-NOW usa la radio WiFi, pero sin conectarse a ninguna red
  WiFi.disconnect();
  delay(100);
  Serial.println("Mi MAC: " + WiFi.macAddress());
  if (esp_now_init() != ESP_OK) { Serial.println("ESP-NOW no arrancó"); return; }
  esp_now_register_recv_cb(alRecibir);
  esp_now_peer_info_t todos = {};
  memcpy(todos.peer_addr, TODOS, 6);
  todos.channel = 0;  // el canal actual; todas las placas deben estar en el mismo
  esp_now_add_peer(&todos);
}

void loop() {
  // Lo que escribas en el monitor serie se manda a las otras placas.
  if (Serial.available()) {
    String linea = Serial.readStringUntil('\\n');
    linea.trim();
    if (linea.length()) enviar(linea);
  }
  if (millis() - antes > 3000) {
    antes = millis();
    enviar("Hola #" + String(++enviados) + " de " + WiFi.macAddress());
  }
}
`,
      },
    },
    {
      id: 'deep-sleep', name: 'Deep sleep (bajo consumo, a batería)',
      desc: 'Duerme gastando microamperios y despierta cada 10 s o con un botón. Cuenta cuántas veces despertó aunque se apague la CPU.',
      libs: [],
      files: {
        'main.ino': `// Deep sleep: la placa casi se apaga y al despertar arranca de nuevo desde setup().
// Ojo: mientras duerme, el USB se desconecta (el monitor vuelve cuando despierta).
#include <esp_sleep.h>
#include <esp_idf_version.h>

const int SEGUNDOS = 10;
#if CONFIG_IDF_TARGET_ESP32 || CONFIG_IDF_TARGET_ESP32S3
const int BOTON = 0;  // el botón BOOT de la placa
#else
const int BOTON = 4;  // C3 / C6: botón entre GPIO4 y GND, con resistencia de 10 kΩ a 3.3 V
#endif

RTC_DATA_ATTR int despertares = 0;  // RTC_DATA_ATTR: sobrevive al deep sleep (no a quitar la energía)

void setup() {
  Serial.begin(115200);
  // Espera hasta 3 s a que el monitor se conecte: al despertar, el USB tarda en volver a aparecer.
  for (unsigned long t0 = millis(); !Serial && millis() - t0 < 3000;) delay(10);
  despertares++;
  const char *motivo = "encendido o reinicio";
  switch (esp_sleep_get_wakeup_cause()) {
    case ESP_SLEEP_WAKEUP_TIMER: motivo = "temporizador"; break;
    case ESP_SLEEP_WAKEUP_EXT0:
    case ESP_SLEEP_WAKEUP_GPIO: motivo = "botón"; break;
    default: break;
  }
  Serial.printf("Despertar #%d por %s\\n", despertares, motivo);

  // Aquí va tu trabajo: leer un sensor, mandarlo por WiFi o ESP-NOW…

  esp_sleep_enable_timer_wakeup(SEGUNDOS * 1000000ULL);
#if CONFIG_IDF_TARGET_ESP32 || CONFIG_IDF_TARGET_ESP32S3
  esp_sleep_enable_ext0_wakeup((gpio_num_t)BOTON, 0);  // 0: despierta al presionar (pin a GND)
#elif ESP_IDF_VERSION_MAJOR >= 6  // núcleo ESP32 4.x: la función cambió de nombre
  esp_sleep_enable_gpio_wakeup_on_hp_periph_powerdown(1ULL << BOTON, ESP_GPIO_WAKEUP_GPIO_LOW);
#else
  esp_deep_sleep_enable_gpio_wakeup(1ULL << BOTON, ESP_GPIO_WAKEUP_GPIO_LOW);
#endif
  Serial.printf("Durmiendo %d s (o hasta presionar el botón en GPIO%d)…\\n", SEGUNDOS, BOTON);
  Serial.flush();
  esp_deep_sleep_start();
}

void loop() {}  // nunca llega aquí: cada despertar empieza en setup()
`,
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

  // Pines de las plantillas de robótica por placa. M1-M4: salidas con PWM para el driver; I1-I2: con interrupción.
  // ESP32: se evitan los pines de la flash, del USB y los de solo entrada.
  const AVR = { M: [5, 6, 9, 10], I: [2, 3] };
  const ROBOT = {
    esp32: { M: [25, 26, 27, 14], I: [32, 33] },
    esp32s3: { M: [5, 6, 7, 15], I: [16, 17] },
    esp32c3: { M: [4, 5, 6, 7], I: [0, 1] },
    esp32c6: { M: [4, 5, 6, 7], I: [18, 19] },
    uno: AVR, nano: AVR, 'nano-old': AVR, mega: AVR,
    pico: { M: [10, 11, 12, 13], I: [14, 15] },
  };
  // Archivos de la plantilla con los pines de la placa (b = objeto de boards.js).
  function forBoard(t, b) {
    const p = ROBOT[b.id] || ROBOT.esp32;
    const v = { BOARD: b.name, M1: p.M[0], M2: p.M[1], M3: p.M[2], M4: p.M[3], I1: p.I[0], I2: p.I[1],
      ECHO_NOTE: b.family === 'avr' ? '' : '\n//          El ECHO da 5 V: pon un divisor (1 kΩ + 2 kΩ) antes de la placa.' };
    const files = {};
    for (const [n, c] of Object.entries(t.files)) files[n] = c.replace(/\{(BOARD|M[1-4]|I[12]|ECHO_NOTE)\}/g, (_, k) => String(v[k]));
    return files;
  }

  const api = { TEMPLATES, ROBOT, forBoard };
  if (typeof module !== 'undefined') module.exports = api; else root.Templates = api;
})(this);
