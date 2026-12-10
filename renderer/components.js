// Fichas de componentes: voltaje, cómo conectarlo a la placa elegida, avisos y un ejemplo que compila.
// En las conexiones y el código, {D} {D2} {A} {SDA} {SCL} {V} {V5} se cambian por los pines de cada placa.
(function (root) {
  // Pines sugeridos por placa: libres, sin funciones de arranque. A = entrada analógica (ADC1 en ESP32).
  const PINS = {
    esp32: { SDA: 21, SCL: 22, D: 16, D2: 17, A: 34 },
    esp32s3: { SDA: 8, SCL: 9, D: 16, D2: 17, A: 4 },
    esp32c3: { SDA: 8, SCL: 9, D: 6, D2: 7, A: 3 },
    esp32c6: { SDA: 23, SCL: 22, D: 18, D2: 19, A: 2 },
    uno: { SDA: 'A4', SCL: 'A5', D: 2, D2: 3, A: 'A0' },
    nano: { SDA: 'A4', SCL: 'A5', D: 2, D2: 3, A: 'A0' },
    'nano-old': { SDA: 'A4', SCL: 'A5', D: 2, D2: 3, A: 'A0' },
    mega: { SDA: 20, SCL: 21, D: 2, D2: 3, A: 'A0' },
    pico: { SDA: 4, SCL: 5, D: 2, D2: 3, A: 'A0' },
  };
  const FAMILY_OF = id => (id.startsWith('esp32') ? 'esp32' : id === 'pico' ? 'rp2040' : 'avr');
  const PREFIX = { esp32: 'GPIO', avr: 'D', rp2040: 'GP' };
  const POWER = {
    esp32: { V: '3V3', V5: 'VIN / 5V (del USB)' },
    avr: { V: '5V', V5: '5V' },
    rp2040: { V: '3V3(OUT)', V5: 'VBUS (5 V del USB)' },
  };

  const FICHAS = [
    {
      module: 'DHT11 / DHT22 (temperatura y humedad)', volt: '3.3 a 5 V', bus: 'Digital, 1 cable',
      wiring: [['VCC', '{V}'], ['GND', 'GND'], ['DATA', '{D}']],
      warn: ['Si es el sensor suelto (4 patas, sin placa), pon una resistencia de 10 kΩ entre DATA y VCC. Los módulos azules ya la traen.', 'Lee como mucho cada 2 s (el DHT11 cada 1 s).'],
      code: `#include <DHT.h>

DHT dht({D}, DHT22);  // DHT11 si es el azul pequeño

void setup() {
  Serial.begin(115200);
  dht.begin();
}

void loop() {
  float t = dht.readTemperature(), h = dht.readHumidity();
  if (isnan(t)) Serial.println("No responde: revisa el cable DATA");
  else { Serial.print("Temperatura: "); Serial.print(t); Serial.print(" Humedad: "); Serial.println(h); }
  delay(2000);
}
`,
    },
    {
      module: 'DS18B20 (temperatura, sonda)', volt: '3 a 5.5 V', bus: '1-Wire (varios sensores en un cable)',
      wiring: [['Rojo (VCC)', '{V}'], ['Negro (GND)', 'GND'], ['Amarillo (DATA)', '{D}']],
      warn: ['Necesita una resistencia de 4.7 kΩ entre DATA y VCC (los módulos con placa ya la traen).', 'Si lee -127 °C, el cable DATA está suelto o falta la resistencia.'],
      libs: { esp32: ['OneWireNg'] },
      codeFam: { esp32: `#include <OneWireNg_CurrentPlatform.h>

// En ESP32 se usa OneWireNg: la librería OneWire clásica no compila en el C6.
OneWireNg_CurrentPlatform bus({D}, false);

void setup() {
  Serial.begin(115200);
}

void loop() {
  if (bus.reset() != OneWireNg::EC_SUCCESS) {
    Serial.println("No responde: revisa el cable DATA y la resistencia de 4.7k");
    delay(1000);
    return;
  }
  bus.writeByte(0xCC);  // a todos los sensores
  bus.writeByte(0x44);  // medir
  delay(750);
  bus.reset();
  bus.writeByte(0xCC);
  bus.writeByte(0xBE);  // leer resultado
  int16_t raw = bus.readByte() | (bus.readByte() << 8);
  Serial.print("Temperatura: ");
  Serial.println(raw / 16.0);
  delay(1000);
}
` },
      code: `#include <OneWire.h>
#include <DallasTemperature.h>

OneWire bus({D});
DallasTemperature sensores(&bus);

void setup() {
  Serial.begin(115200);
  sensores.begin();
}

void loop() {
  sensores.requestTemperatures();
  Serial.print("Temperatura: ");
  Serial.println(sensores.getTempCByIndex(0));
  delay(1000);
}
`,
    },
    {
      module: 'OLED SSD1306 128x64 / 128x32 (I2C)', volt: '3.3 a 5 V', bus: 'I2C (dirección 0x3C)',
      wiring: [['VCC', '{V}'], ['GND', 'GND'], ['SDA', '{SDA}'], ['SCL', '{SCL}']],
      warn: ['Si no muestra nada, prueba la dirección 0x3D. En el UNO ocupa casi la mitad de la RAM.'],
      code: `#include <Wire.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 pantalla(128, 64, &Wire);  // 128, 32 si es la delgada

void setup() {
  Serial.begin(115200);
  if (!pantalla.begin(SSD1306_SWITCHCAPVCC, 0x3C)) Serial.println("No encuentro la pantalla (prueba 0x3D)");
  pantalla.clearDisplay();
  pantalla.setTextColor(SSD1306_WHITE);
  pantalla.setTextSize(2);
  pantalla.setCursor(0, 0);
  pantalla.println("Hola!");
  pantalla.display();
}

void loop() {
  pantalla.fillRect(0, 32, 128, 16, SSD1306_BLACK);
  pantalla.setCursor(0, 32);
  pantalla.print(millis() / 1000);
  pantalla.print(" s");
  pantalla.display();
  delay(500);
}
`,
    },
    {
      module: 'LCD 16x2 / 20x4 con módulo I2C', volt: '5 V (la luz no prende bien con 3.3 V)', bus: 'I2C (0x27 o 0x3F, se detecta sola)',
      wiring: [['VCC', '{V5}'], ['GND', 'GND'], ['SDA', '{SDA}'], ['SCL', '{SCL}']],
      warn: ['Si se prende pero no ves letras, gira el potenciómetro azul de atrás (contraste).'],
      warn33: ['El módulo I2C sube SDA/SCL a 5 V. Casi siempre funciona, pero lo correcto es un conversor de nivel 5 V ↔ 3.3 V.'],
      code: `#include <Wire.h>
#include <hd44780.h>
#include <hd44780ioClass/hd44780_I2Cexp.h>

hd44780_I2Cexp lcd;  // encuentra la dirección sola

void setup() {
  Serial.begin(115200);
  if (lcd.begin(16, 2)) Serial.println("No encuentro la LCD: revisa SDA/SCL");
  lcd.print("Hola!");
}

void loop() {
  lcd.setCursor(0, 1);
  lcd.print(millis() / 1000);
  lcd.print(" s   ");
  delay(500);
}
`,
    },
    {
      module: 'Tiras LED WS2812 / NeoPixel', volt: '5 V (cada LED gasta hasta 60 mA a blanco total)', bus: 'Digital, 1 cable',
      wiring: [['5V', '{V5} (más de 8 LED: fuente aparte)'], ['GND', 'GND (común con la fuente)'], ['DIN', '{D} (con resistencia de 330 Ω)']],
      warn: ['Con fuente externa, une su GND con el de la placa. Pon un condensador de 1000 µF entre 5V y GND de la tira.'],
      warn33: ['Los datos salen a 3.3 V: con tiras largas puede fallar el primer LED; un conversor de nivel lo arregla.'],
      code: `#include <Adafruit_NeoPixel.h>

const int CANTIDAD = 8;
Adafruit_NeoPixel tira(CANTIDAD, {D}, NEO_GRB + NEO_KHZ800);

void setup() {
  tira.begin();
  tira.setBrightness(40);  // bajo para no pasarse de corriente con el USB
}

void loop() {
  for (int i = 0; i < CANTIDAD; i++) {
    tira.clear();
    tira.setPixelColor(i, tira.Color(0, 150, 255));
    tira.show();
    delay(100);
  }
}
`,
    },
    {
      module: 'Servomotor', volt: '5 V (SG90: hasta 700 mA al arrancar)', bus: 'PWM (señal de 50 Hz)',
      libs: { avr: ['Servo'], rp2040: [] },
      wiring: [['Marrón (GND)', 'GND'], ['Rojo (+)', '{V5}'], ['Naranja (señal)', '{D}']],
      warn: ['Más de un servo, o uno grande (MG996R): aliméntalos con una fuente de 5 V aparte y une los GND. Si la placa se reinicia al moverse, es falta de corriente.'],
      code: `#ifdef ESP32
#include <ESP32Servo.h>
#else
#include <Servo.h>
#endif

Servo servo;

void setup() {
  servo.attach({D});
}

void loop() {
  for (int g = 0; g <= 180; g += 5) { servo.write(g); delay(30); }
  for (int g = 180; g >= 0; g -= 5) { servo.write(g); delay(30); }
}
`,
    },
    {
      module: 'MPU6050 (acelerómetro y giroscopio)', volt: '3.3 a 5 V (módulo GY-521)', bus: 'I2C (0x68)',
      wiring: [['VCC', '{V}'], ['GND', 'GND'], ['SDA', '{SDA}'], ['SCL', '{SCL}']],
      warn: ['Ponlo quieto al encender: los primeros valores sirven de referencia.'],
      code: `#include <Adafruit_MPU6050.h>

Adafruit_MPU6050 mpu;

void setup() {
  Serial.begin(115200);
  if (!mpu.begin()) Serial.println("No encuentro el MPU6050: revisa SDA/SCL");
}

void loop() {
  sensors_event_t a, g, t;
  mpu.getEvent(&a, &g, &t);
  Serial.print("AccX: "); Serial.print(a.acceleration.x);
  Serial.print(" AccY: "); Serial.print(a.acceleration.y);
  Serial.print(" AccZ: "); Serial.println(a.acceleration.z);  // se ve en la pestaña Gráfica
  delay(100);
}
`,
    },
    {
      module: 'BME280 (temperatura, humedad, presión)', volt: '3.3 V (los módulos de 6 pines aceptan 5 V)', bus: 'I2C (0x76 o 0x77)',
      wiring: [['VIN', '{V}'], ['GND', 'GND'], ['SDA', '{SDA}'], ['SCL', '{SCL}']],
      warn: ['Muchos módulos baratos son BMP280 (sin humedad): si la humedad sale 0 o begin() falla, usa la ficha del BMP280.'],
      code: `#include <Adafruit_BME280.h>

Adafruit_BME280 bme;

void setup() {
  Serial.begin(115200);
  if (!bme.begin(0x76) && !bme.begin(0x77)) Serial.println("No encuentro el BME280");
}

void loop() {
  Serial.print("Temperatura: "); Serial.print(bme.readTemperature());
  Serial.print(" Humedad: "); Serial.print(bme.readHumidity());
  Serial.print(" Presion: "); Serial.println(bme.readPressure() / 100.0);
  delay(1000);
}
`,
    },
    {
      module: 'Ultrasónico HC-SR04', volt: '5 V', bus: 'Digital: TRIG (salida) y ECHO (entrada)',
      wiring: [['VCC', '{V5}'], ['GND', 'GND'], ['TRIG', '{D}'], ['ECHO', '{D2}']],
      warn: ['Mide de 2 cm a 4 m. Superficies blandas o inclinadas devuelven mal el eco.'],
      warn33: ['ECHO da 5 V: pon un divisor (1 kΩ de ECHO al pin y 2 kΩ del pin a GND) o usa el HC-SR04P, que funciona a 3.3 V.'],
      code: `const int TRIG = {D}, ECHO = {D2};

void setup() {
  Serial.begin(115200);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
}

void loop() {
  digitalWrite(TRIG, LOW); delayMicroseconds(2);
  digitalWrite(TRIG, HIGH); delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 30000);  // 0 si no vuelve el eco
  Serial.print("Distancia: ");
  Serial.println(us / 58.0);  // centímetros
  delay(100);
}
`,
    },
    {
      module: 'Relé (módulo de 1 a 8 canales)', volt: '5 V la bobina (módulos "5V")', bus: 'Digital',
      wiring: [['VCC', '{V5}'], ['GND', 'GND'], ['IN', '{D}']],
      warn: ['Muchos módulos se activan con LOW (al revés). Para 110/220 V: nunca toques la parte de alto voltaje con la placa conectada.'],
      warn33: ['Con 3.3 V en IN, algunos módulos no conmutan: busca los que dicen "3.3V compatible" o usa un transistor.'],
      code: `const int RELE = {D};
const bool ACTIVO = LOW;  // cambia a HIGH si tu módulo se activa con HIGH

void setup() {
  pinMode(RELE, OUTPUT);
  digitalWrite(RELE, !ACTIVO);  // empieza apagado
}

void loop() {
  digitalWrite(RELE, ACTIVO);
  delay(2000);
  digitalWrite(RELE, !ACTIVO);
  delay(2000);
}
`,
    },
    {
      module: 'Sensor de movimiento PIR HC-SR501', volt: '5 a 12 V de alimentación; la salida da 3.3 V', bus: 'Digital (HIGH al detectar)',
      wiring: [['VCC', '{V5}'], ['GND', 'GND'], ['OUT', '{D}']],
      warn: ['Tarda unos 60 s en estabilizarse al encender. Los potenciómetros ajustan sensibilidad y tiempo encendido.'],
      code: `const int PIR = {D};

void setup() {
  Serial.begin(115200);
  pinMode(PIR, INPUT);
}

void loop() {
  static int antes = LOW;
  int ahora = digitalRead(PIR);
  if (ahora != antes) Serial.println(ahora ? "Movimiento detectado" : "Sin movimiento");
  antes = ahora;
  delay(50);
}
`,
    },
    {
      module: 'Reloj RTC DS3231 / DS1307', volt: '3.3 a 5 V (DS1307: 5 V)', bus: 'I2C (0x68)',
      wiring: [['VCC', '{V}'], ['GND', 'GND'], ['SDA', '{SDA}'], ['SCL', '{SCL}']],
      warn: ['La pila CR2032 guarda la hora sin corriente. Algunos módulos DS3231 cargan la pila: si usas una no recargable, quita el diodo del módulo.'],
      code: `#include <RTClib.h>

RTC_DS3231 rtc;  // RTC_DS1307 si es ese

void setup() {
  Serial.begin(115200);
  if (!rtc.begin()) Serial.println("No encuentro el RTC");
  if (rtc.lostPower()) rtc.adjust(DateTime(F(__DATE__), F(__TIME__)));  // pone la hora de la compilación
}

void loop() {
  DateTime t = rtc.now();
  char texto[20];
  snprintf(texto, sizeof texto, "%02d/%02d/%04d %02d:%02d:%02d", t.day(), t.month(), t.year(), t.hour(), t.minute(), t.second());
  Serial.println(texto);
  delay(1000);
}
`,
    },
    {
      module: 'Celda de carga HX711 (báscula)', volt: '2.7 a 5 V', bus: 'Digital: DT y SCK',
      wiring: [['VCC', '{V}'], ['GND', 'GND'], ['DT', '{D}'], ['SCK', '{D2}']],
      warn: ['Celda: rojo E+, negro E−, blanco A−, verde A+ (puede variar). Calibra con un peso conocido y cambia ESCALA.'],
      code: `#include <HX711.h>

HX711 bascula;
const float ESCALA = 420.0;  // ajústala: valor leído / gramos del peso conocido

void setup() {
  Serial.begin(115200);
  bascula.begin({D}, {D2});
  bascula.set_scale(ESCALA);
  bascula.tare();  // sin peso al encender
}

void loop() {
  Serial.print("Peso: ");
  Serial.println(bascula.get_units(5));
  delay(500);
}
`,
    },
    {
      module: 'Sensor de corriente INA219', volt: '3 a 5.5 V (mide hasta 26 V y ±3.2 A)', bus: 'I2C (0x40)',
      wiring: [['VCC', '{V}'], ['GND', 'GND'], ['SDA', '{SDA}'], ['SCL', '{SCL}'], ['VIN+ / VIN−', 'en serie con la carga (el + de la fuente entra por VIN+)']],
      warn: ['El GND de lo que mides debe estar unido al GND de la placa.'],
      code: `#include <Adafruit_INA219.h>

Adafruit_INA219 ina;

void setup() {
  Serial.begin(115200);
  if (!ina.begin()) Serial.println("No encuentro el INA219");
}

void loop() {
  Serial.print("Voltaje: "); Serial.print(ina.getBusVoltage_V());
  Serial.print(" Corriente: "); Serial.println(ina.getCurrent_mA());
  delay(500);
}
`,
    },
    {
      module: 'Distancia láser VL53L0X', volt: '2.6 a 5 V (módulo GY-530)', bus: 'I2C (0x29)',
      wiring: [['VIN', '{V}'], ['GND', 'GND'], ['SDA', '{SDA}'], ['SCL', '{SCL}']],
      warn: ['Mide hasta unos 1.2 m. Quita la película protectora amarilla del sensor.'],
      code: `#include <Adafruit_VL53L0X.h>

Adafruit_VL53L0X lidar;

void setup() {
  Serial.begin(115200);
  if (!lidar.begin()) Serial.println("No encuentro el VL53L0X");
}

void loop() {
  VL53L0X_RangingMeasurementData_t m;
  lidar.rangingTest(&m, false);
  Serial.print("Distancia: ");
  Serial.println(m.RangeStatus != 4 ? m.RangeMilliMeter : -1);  // mm; -1 = fuera de rango
  delay(100);
}
`,
    },
  ];

  const pinsFor = boardId => PINS[boardId] || PINS.esp32;
  const label = (boardId, v) => (typeof v === 'string' ? v : PREFIX[FAMILY_OF(boardId)] + v);
  // Ficha lista para una placa: conexiones con los pines reales, avisos que aplican y código con sus números.
  function forBoard(ficha, boardId, recLibs = []) {
    const fam = FAMILY_OF(boardId);
    const p = pinsFor(boardId);
    const txt = s => s.replace(/\{(SDA|SCL|D2|D|A)\}/g, (_, k) => label(boardId, p[k])).replace(/\{(V5|V)\}/g, (_, k) => POWER[fam][k]);
    const three3 = fam !== 'avr';
    return {
      ...ficha,
      wiring: ficha.wiring.map(([a, b]) => [a, txt(b)]),
      warn: [...(ficha.warn || []), ...(three3 ? ficha.warn33 || [] : [])],
      libs: ficha.libs?.[fam] ?? recLibs,
      code: (ficha.codeFam?.[fam] ?? ficha.code).replace(/\{(SDA|SCL|D2|D|A)\}/g, (_, k) => String(p[k])),
    };
  }
  const find = module => FICHAS.find(f => f.module === module);

  const api = { FICHAS, PINS, find, forBoard };
  if (typeof module !== 'undefined') module.exports = api; else root.Components = api;
})(this);
