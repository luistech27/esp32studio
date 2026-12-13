# Esp32Studio

Editor y cargador de programas para placas **ESP32, Arduino y Raspberry Pi Pico** en Windows y Linux, hecho para no perder horas buscando librerías que no funcionan.

Hecho por **Luchotekk.Company**.

![Editor con aviso de pines](docs/capturas/1-editor-y-avisos.png)

<details><summary>Más capturas</summary>

| | |
|---|---|
| ![Plantillas](docs/capturas/2-plantillas.png) Plantillas | ![Mapa de pines](docs/capturas/3-mapa-de-pines.png) Mapa de pines |
| ![Buscar librerías](docs/capturas/4-buscar-librerias.png) Buscar librerías | ![Librerías instaladas](docs/capturas/5-librerias-instaladas.png) Librerías instaladas |
| ![Proyecto](docs/capturas/6-proyecto.png) Revisar includes | ![Monitor serie](docs/capturas/7-monitor-serie.png) Monitor serie |
| ![Bluetooth BLE](docs/capturas/8-bluetooth-ble.png) Terminal Bluetooth BLE | ![Gráfica](docs/capturas/9-grafica.png) Gráfica del monitor |
| ![Ficha de componente](docs/capturas/10-fichas.png) Ficha de componente con los pines de tu placa | ![Plantillas de robótica](docs/capturas/11-robotica.png) Plantillas de robótica |
| ![Ajuste PID](docs/capturas/12-ajuste-pid.png) Ajuste PID en vivo | ![Editor de particiones](docs/capturas/13-particiones.png) Editor de particiones |

</details>

## Instalar

### Windows

1. Descarga `Esp32Studio-Setup-x.y.z.exe` desde [Releases](https://github.com/luistech27/esp32studio/releases/latest).
2. Ábrelo. Windows puede decir **"Windows protegió su PC"** porque el instalador no tiene firma digital (cuesta dinero al año): haz clic en **Más información** → **Ejecutar de todas formas**.
3. Abre Esp32Studio. La primera vez te pide instalar el soporte de placas ESP32 (unos 500 MB, solo una vez).

### Linux

1. Descarga desde [Releases](https://github.com/luistech27/esp32studio/releases/latest) el `.deb` (Ubuntu, Debian, Mint) o el `.AppImage` (cualquier distribución).
2. `.deb`: `sudo apt install ./Esp32Studio-x.y.z-amd64.deb`. `.AppImage`: dale permiso de ejecución (`chmod +x Esp32Studio-*.AppImage`) y ábrelo.
3. Para usar el puerto USB tu usuario debe estar en el grupo `dialout` (una sola vez, luego cierra sesión y vuelve a entrar):
   ```bash
   sudo usermod -aG dialout $USER
   ```
4. La carga por WiFi (OTA) necesita `python3`, que ya viene en casi todas las distribuciones.

No necesitas Arduino IDE ni arduino-cli: el instalador ya lo trae.

## Novedades v5.7: archivos por WiFi, particiones y más plantillas

- **Subir `data/` por WiFi:** el botón 📁 también funciona con un puerto de red (OTA). La placa tiene que tener OTA corriendo; la plantilla *Servidor web con archivos (LittleFS)* ya lo trae.
- **Editor de particiones** (pestaña Proyecto, placas ESP32 de 4 MB): una barra para repartir la flash entre el programa, la copia para OTA y los archivos. Se guarda como `partitions.csv` en el sketch y se usa en vez de "Partición"; "Usar la del menú" la quita.
- **Plantillas nuevas:** ESP-NOW (placas que se hablan sin router, con el mismo sketch en todas) y Deep sleep (despierta por tiempo o con un botón y cuenta los despertares).

## Novedades v5.6: robótica básica

- **Plantillas de robótica para todas las placas** (ESP32, UNO, Nano, Mega y Pico), con los pines ya puestos según la placa elegida: motor DC con L298N/TB6612, motor paso a paso 28BYJ-48, robot que esquiva obstáculos (2 motores + HC-SR04), leer un encoder y control PID de velocidad.
- **Ajuste PID en vivo:** en la pestaña Gráfica, el panel *Ajuste PID* tiene deslizadores para Kp, Ki, Kd y la velocidad objetivo. Al soltarlos manda `kp=1.5` (etc.) por el monitor serie y ves la respuesta en la gráfica.
- Sin librerías extra: todas compilan en GitHub para UNO, Nano, Mega, Pico, ESP32 y ESP32-C6.

## Novedades v5.5: fichas de componentes

- **15 fichas** en la pestaña *Módulos* (DHT22, DS18B20, OLED, LCD I2C, NeoPixel, servo, MPU6050, BME280, HC-SR04, relé, PIR, RTC, HX711, INA219, VL53L0X): voltaje, **cómo conectarlo a tu placa** (con sus pines reales: GPIO, D o GP), avisos y el botón **Crear ejemplo**.
- Los avisos de 5 V (divisor para el ECHO del HC-SR04, relés que no conmutan con 3.3 V…) solo salen en placas de 3.3 V (ESP32 y Pico).
- Las librerías cambian según la placa: el servo usa *ESP32Servo* en ESP32, *Servo* en Arduino y la incluida en el Pico.
- La CI compila los 15 ejemplos para Arduino UNO, Raspberry Pi Pico y ESP32-C6.

## Novedades v5.4: más placas

- **Arduino UNO, Nano (bootloader nuevo y viejo), Mega 2560 y Raspberry Pi Pico**, además de los ESP32. El soporte de cada familia se instala solo la primera vez que eliges una de sus placas.
- **Detectar placa:** los UNO, Mega y Pico originales se reconocen solos por su USB. El botón 🔍 pregunta a la placa qué es: reconoce cualquier ESP32 (aunque tenga chip CH340) y los Arduino Nano/UNO/Mega clones.
- **Cada placa muestra solo lo que tiene:** sin partición ni WiFi en un UNO; las librerías se filtran por la arquitectura de la placa.
- **Mapa de pines** del UNO, Nano, Mega y Pico (D0…, A0…, GP0…), con avisos: pines sin PWM, A6/A7 del Nano solo analógicos, D0/D1 ocupados por el USB.
- **Plantillas para todas las placas:** Parpadeo (Blink) y Leer un sensor y graficarlo.
- Errores de carga explicados: `not in sync` del Nano chino (botón para cambiar al bootloader viejo) y el Pico que no entra en modo carga.

| Placa | Compila | Carga probada con placa real |
|---|---|---|
| ESP32-C6 | ✓ | ✓ |
| ESP32 (30 pines), S3, C3 | ✓ | falta confirmar |
| Arduino UNO, Nano, Mega | ✓ (CI) | sin probar |
| Raspberry Pi Pico | ✓ (CI) | sin probar |

Si cargaste a una de estas placas y funcionó (o falló), avísalo en un *issue* para actualizar la tabla.

## Novedades v5.3

- **Linux:** instaladores `.deb` y `.AppImage`. Puertos `/dev/ttyUSB*` y `/dev/ttyACM*` con su nombre, detección al conectar el USB, carga por WiFi y aviso claro si falta el permiso del puerto.
- **Monitor serie:** hora en cada línea, buscar, guardar en `.txt`; la gráfica se exporta a `.csv`.
- **CI:** cada cambio se prueba solo en Windows y Linux (pruebas y abrir la app). Los instaladores de cada Release se arman solos en GitHub.

## Novedades v5.2

- **Gráfica:** pestaña junto al monitor serie que dibuja en vivo los números que imprime la placa (`Temperatura: 24.3` o varios separados por espacios).
- **Autocompletar ESP32:** al escribir salen `pinMode`, `digitalWrite`, `WiFi.begin`, `Serial.printf`, `ledcAttach`, deep sleep, tareas FreeRTOS… con explicación en español.
- **Puerto automático:** si hay una sola placa USB conectada se elige sola, y la lista se actualiza al conectar o desconectar el cable.
- **Uso de memoria:** al compilar, la barra de abajo muestra cuánto ocupa tu programa de la flash y de la RAM (ámbar desde 75 %, rojo desde 90 %).

## Novedades v5.1

- **Lo importante se ve primero:** sin puerto elegido, el selector se marca en ámbar y Cargar dice *Elige un puerto*.
- **Avisos en el editor:** los pines riesgosos se marcan en su línea (triángulo y subrayado) mientras escribes.
- **Contadores** en las pestañas *Proyecto* (librerías que faltan) y *Pines* (avisos).
- Solo Cargar va relleno; los consejos llevan ⓘ y el ámbar queda para avisos; textos grises con más contraste.

## Novedades v5

- **Instalador .exe** con arduino-cli incluido.
- **Aviso de versión nueva:** al abrir, si hay una versión más nueva en GitHub, aparece un aviso con el botón *Descargar*. No instala nada sola.
- **Actualizar librerías:** en *Instaladas*, las que tienen versión nueva muestran el botón *Actualizar a x.y.z*.

## Novedades v4

- **Mapa de pines** (pestaña Pines): qué hace cada GPIO de tu placa y cuáles evitar (flash, arranque, USB, solo entrada, ADC2 con WiFi). Al verificar, avisa si tu sketch usa un pin riesgoso y te lleva a la línea.
- **Explicar fallo:** si el monitor muestra un "Guru Meditation", aparece el botón 💥 *Explicar fallo*: dice la causa en español y en qué función y línea de tu código pasó (con el `.elf` de la última compilación).
- **Subir archivos (LittleFS):** si el sketch tiene carpeta `data/`, el botón 📁 la sube a la flash por USB. Revisa que quepa en la partición. Plantilla nueva: *Servidor web con archivos*.
- **Proyectos reproducibles:** al compilar bien se guarda `esp32studio.json` (placa, partición, núcleo y versión de cada librería). Quien abra tu proyecto recibe la placa lista y la opción de instalar esas versiones exactas. Súbelo a GitHub junto al sketch.

## Novedades v3: Bluetooth

- **Terminal BLE:** pestaña "Bluetooth BLE" → Buscar dispositivo. Ves sus servicios y características, las lees, escribes y activas avisos. Si tiene UART (Nordic UART o HM-10) la terminal manda y recibe texto.
- **Bluetooth Clásico:** los puertos COM de Bluetooth salen marcados con 🔵 en la lista; usa el monitor serie normal con ellos (el "entrante" no sirve, usa el otro).
- **Plantillas:** BLE UART (el ESP32 aparece como `ESP32-Studio`), Escáner BLE y Bluetooth Serial (solo ESP32 normal: S3, C3 y C6 no tienen Bluetooth Clásico).
- Necesita el Bluetooth de la PC encendido.

## Novedades v2: WiFi

- **Cargar por WiFi (OTA):** los ESP32 de tu red aparecen solos en la lista de puertos (📶). Si tu router no deja detectarlos, elige "Escribir IP…".
- **Monitor por WiFi:** ves lo que imprime el ESP32 y le mandas texto sin cable (con `NetSerial` de la plantilla OTA).
- **Plantillas WiFi:** OTA + Monitor por WiFi, Conectar a WiFi, Servidor web, Punto de acceso, WiFiManager y MQTT.
- **Claves seguras:** el WiFi y la clave OTA van en `secrets.h`, que la plantilla deja en `.gitignore`.

### Cómo usar OTA

1. Pestaña **Plantillas** → "OTA + Monitor por WiFi" → Crear sketch.
2. Pon tu red y clave en `secrets.h`.
3. La primera vez, carga por USB.
4. Refresca los puertos (⟳): aparece `📶 esp32studio (192.168.x.x)`. Elígelo y carga sin cable.

Si dice "El ESP32 no respondió", permite `espota` en el Firewall de Windows (redes privadas).

## Qué hace (v1)

- **Editor de código** (el mismo motor de VS Code) con varios archivos por sketch (`.ino`, `.h`, `.cpp`).
- **Placas listas:** ESP32 (30 pines), ESP32-S3, ESP32-C3 Mini y ESP32-C6.
- **Compilar y cargar** con un botón. Elige la partición (Huge APP, Min SPIFFS, etc.).
- **USB nativo automático:** si el puerto es el USB del propio chip (S3/C3/C6), activa *USB CDC On Boot* solo, para que `Serial` funcione.
- **Monitor serie** con envío de texto.
- **Librerías por módulo:** lista curada de la librería correcta para cada sensor o pantalla común en ESP32 (DHT, OLED, servo, NeoPixel, GPS…).
- **Buscador de librerías** que filtra solo las compatibles con ESP32.
- **Instalar librerías desde .zip.**
- **"Este proyecto":** revisa los `#include` y te dice cuáles faltan y qué instalar.
- **Errores explicados en español:** botón BOOT, puerto ocupado, programa muy grande, funciones viejas del núcleo 2.x (`ledcSetup`, timers), placa equivocada, brownout.

## Desarrollo (desde el código)

- Windows 10/11 o Linux
- [Node.js](https://nodejs.org) 20 o más nuevo
- [arduino-cli](https://arduino.github.io/arduino-cli/latest/installation/) en el PATH

El soporte de placas ESP32 se instala desde la app la primera vez (unos 500 MB).

## Usar

```powershell
npm install
npm start
```

O doble clic en `iniciar.bat`.

Para generar el instalador (copia tu arduino-cli a `vendor/` y crea `dist/Esp32Studio-Setup-x.y.z.exe`):

```powershell
npm run dist        # Windows: .exe
npm run dist:linux  # Linux: .AppImage y .deb (correr en Linux)
npm run smoke       # abre la app y comprueba que arranca
```

Para rehacer las capturas de `docs/capturas/` después de cambiar pantallas: `npm run capturas`.

## Pruebas

```powershell
npm test            # traductor de errores
node test/compile-templates.js esp32:esp32:esp32 esp32:esp32:esp32c6  # compila todas las plantillas
npm run check-libs  # verifica que las librerías recomendadas existan y declaren ESP32
```

## Ideas para después

- Particiones para placas de 8 y 16 MB.

## Licencia

MIT. Usa [arduino-cli](https://github.com/arduino/arduino-cli) (GPL-3.0) como programa externo (el instalador lo incluye sin modificar; ver `THIRD_PARTY_NOTICES.txt`) y [Monaco Editor](https://github.com/microsoft/monaco-editor) (MIT).
Esp32Studio no está afiliado a Arduino ni a Espressif.
