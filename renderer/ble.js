/* global api, $, el, showBottom */
// Terminal BLE con Web Bluetooth de Chromium. Va después de app.js (usa $, el, showBottom).
const NUS = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const NUS_RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
const NUS_TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';
const HM10 = '0000ffe0-0000-1000-8000-00805f9b34fb';
const BLE_NAMES = {
  [NUS]: 'Nordic UART', [NUS_RX]: 'UART RX (escribir)', [NUS_TX]: 'UART TX (avisos)', [HM10]: 'HM-10 serie',
  '0000ffe1-0000-1000-8000-00805f9b34fb': 'HM-10 datos',
  '0000180f-0000-1000-8000-00805f9b34fb': 'Batería', '00002a19-0000-1000-8000-00805f9b34fb': 'Nivel de batería',
  '0000180a-0000-1000-8000-00805f9b34fb': 'Info del dispositivo', '0000180d-0000-1000-8000-00805f9b34fb': 'Ritmo cardiaco',
  '0000181a-0000-1000-8000-00805f9b34fb': 'Sensores ambientales', '00001809-0000-1000-8000-00805f9b34fb': 'Termómetro',
};
// Web Bluetooth solo deja ver los servicios declarados aquí (más el UUID extra que escribas).
const BLE_SERVICES = [NUS, HM10, 'battery_service', 'device_information', 'heart_rate', 'environmental_sensing', 'health_thermometer'];

let ble = null; // { device, uart }
const bleOut = $('bleLog');
const bleName = u => BLE_NAMES[u] || u;
function bleLog(text, cls) {
  const s = el('span', cls, text);
  bleOut.append(s);
  if (bleOut.textContent.length > 100000) bleOut.firstChild.remove();
  bleOut.scrollTop = bleOut.scrollHeight;
}
const dvText = dv => new TextDecoder().decode(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength));
const dvHex = dv => [...new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength)].map(b => b.toString(16).padStart(2, '0')).join(' ');

// Selector de dispositivos: Chromium manda la lista varias veces mientras escanea.
api.onBleDevices(list => {
  const d = $('bleDialog');
  if (!d.open) d.showModal();
  const ul = $('bleDevices');
  ul.innerHTML = '';
  list.sort((a, b) => !!b.name - !!a.name);
  for (const dev of list) {
    const b = el('button', dev.name ? 'primary' : '', dev.name || '(sin nombre)');
    b.title = dev.id;
    b.onclick = () => { d.close(); api.bleChoose(dev.id); };
    const li = el('li');
    li.append(b, el('span', 'hint', ' ' + dev.id));
    ul.append(li);
  }
});
$('bleCancel').onclick = () => { $('bleDialog').close(); api.bleChoose(''); };

async function bleWrite(ch, text) {
  const data = new TextEncoder().encode(text);
  const noResp = !ch.properties.write && ch.properties.writeWithoutResponse;
  for (let i = 0; i < data.length; i += 20) { // 20 bytes: lo que cabe sin negociar MTU
    const part = data.slice(i, i + 20);
    await (noResp ? ch.writeValueWithoutResponse(part) : ch.writeValueWithResponse(part));
  }
}

function charRow(ch) {
  const p = ch.properties;
  const row = el('div', 'card');
  const h = el('h4', null, bleName(ch.uuid));
  const props = ['read', 'write', 'writeWithoutResponse', 'notify', 'indicate'].filter(k => p[k]);
  h.append(el('span', 'badge info', props.join(' · ')));
  row.append(h);
  const val = el('p', null, '');
  const show = dv => { val.textContent = `"${dvText(dv)}"  [${dvHex(dv)}]`; };
  const line = el('div', 'row');
  if (p.read) {
    const b = el('button', 'small', 'Leer');
    b.onclick = async () => { try { show(await ch.readValue()); } catch (e) { val.textContent = 'Error: ' + e.message; } };
    line.append(b);
  }
  if ((p.notify || p.indicate) && ch.uuid !== NUS_TX) {
    const b = el('button', 'small', 'Avisos: no');
    b.onclick = async () => {
      if (b.dataset.on) { await ch.stopNotifications(); delete b.dataset.on; b.textContent = 'Avisos: no'; return; }
      ch.addEventListener('characteristicvaluechanged', e => show(e.target.value));
      await ch.startNotifications();
      b.dataset.on = '1';
      b.textContent = 'Avisos: sí';
    };
    line.append(b);
  }
  if ((p.write || p.writeWithoutResponse) && ch.uuid !== NUS_RX) {
    const inp = el('input');
    inp.placeholder = 'texto';
    const b = el('button', 'small', 'Escribir');
    b.onclick = async () => { try { await bleWrite(ch, inp.value); val.textContent = 'Enviado'; } catch (e) { val.textContent = 'Error: ' + e.message; } };
    line.append(inp, b);
  }
  if (line.children.length) row.append(line);
  row.append(val);
  return row;
}

async function bleConnect() {
  const extra = $('bleUuid').value.trim().toLowerCase();
  const services = [...BLE_SERVICES];
  if (/^[0-9a-f]{4}$/.test(extra)) services.push(parseInt(extra, 16));
  else if (/^[0-9a-f-]{36}$/.test(extra)) services.push(extra);
  let device;
  $('bleDevices').innerHTML = '';
  const t0 = performance.now();
  try {
    device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: services });
  } catch (e) {
    $('bleDialog').close();
    // "Cancelado" sin que nadie tocara nada = la búsqueda ni arrancó; casi siempre es el Bluetooth de la PC apagado.
    const off = performance.now() - t0 < 1500 && !$('bleDevices').children.length;
    return bleLog(off ? '\nNo se pudo buscar: el Bluetooth de la PC parece apagado. Enciéndelo en Configuración > Bluetooth y dispositivos.\n'
      : /cancel/i.test(e.message) ? '\nBúsqueda cancelada.\n' : `\nNo se pudo buscar: ${e.message}\n`, 'err-line');
  }
  $('bleStatus').textContent = `Conectando a ${device.name || device.id}…`;
  try {
    const server = await device.gatt.connect();
    device.addEventListener('gattserverdisconnected', bleDisconnected);
    ble = { device, uart: null };
    const list = $('bleChars');
    list.innerHTML = '';
    for (const svc of await server.getPrimaryServices()) {
      list.append(el('div', 'panel-title', bleName(svc.uuid)));
      for (const ch of await svc.getCharacteristics()) {
        list.append(charRow(ch));
        if (ch.uuid === NUS_RX || ch.uuid === '0000ffe1-0000-1000-8000-00805f9b34fb') ble.uart = ch;
        if (ch.uuid === NUS_TX || ch.uuid === '0000ffe1-0000-1000-8000-00805f9b34fb') {
          ch.addEventListener('characteristicvaluechanged', e => bleLog(dvText(e.target.value)));
          await ch.startNotifications();
        }
      }
    }
    if (!list.children.length) list.append(el('p', 'hint', 'No tiene servicios conocidos. Escribe el UUID de su servicio arriba y vuelve a conectar.'));
    $('bleStatus').textContent = `Conectado a ${device.name || device.id}` + (ble.uart ? ' · UART' : '');
    $('bleInput').disabled = !ble.uart;
    $('bleInput').placeholder = ble.uart ? 'Enviar por BLE UART (Enter)' : 'Este dispositivo no tiene UART BLE';
    $('bleDisc').disabled = false;
    $('bleDot').classList.add('on');
    bleLog(`\n--- Conectado a ${device.name || device.id} ---\n`, 'ok-line');
  } catch (e) {
    bleLog(`\nNo se pudo conectar: ${e.message}\n`, 'err-line');
    device.gatt.disconnect();
    bleDisconnected();
  }
}
function bleDisconnected() {
  if (ble) bleLog('\n--- Desconectado ---\n', 'err-line');
  ble = null;
  $('bleStatus').textContent = 'Sin conexión';
  $('bleInput').disabled = true;
  $('bleDisc').disabled = true;
  $('bleDot').classList.remove('on');
}

$('bleScan').onclick = () => { showBottom('ble'); bleConnect(); };
$('bleDisc').onclick = () => ble?.device.gatt.disconnect();
$('bleInput').onkeydown = async e => {
  if (e.key !== 'Enter' || !ble?.uart) return;
  const text = e.target.value + $('bleEol').value.replace('\\r', '\r').replace('\\n', '\n');
  e.target.value = '';
  try { await bleWrite(ble.uart, text); bleLog('> ' + text.trimEnd() + '\n', 'ok-line'); } catch (err) { bleLog(`Error al enviar: ${err.message}\n`, 'err-line'); }
};
