import { DEFAULTS, PRESETS, makeTrackMask, parseHex } from './engine.js';

const $ = id => document.getElementById(id);
const canvas = $('track'), ctx = canvas.getContext('2d');
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let image, pixels, snapshot, builtHex, activeHex, builtSource, metadata, drag;
let parameters = { ...DEFAULTS }, pose = { ...PRESETS.start }, ready = false, imported = false;
const controls = ['run', 'pause', 'stop', 'reset', 'sensors', 'motors'];
const fields = {
  'wheel-base': ['wheelBase', ' px'], 'sensor-forward': ['sensorForward', ' px'],
  'sensor-spacing': ['sensorSpacing', ' px'], 'max-speed': ['maxSpeed', ' px/s'],
  'motor-lag': ['motorLag', ' ms'], deadzone: ['deadzone', ''],
  'right-gain': ['rightGain', '×'], threshold: ['threshold', ' / 255'],
};
function notice(text, type = '') {
  $('notice').textContent = text;
  $('notice').className = `notice ${type}`;
}
function send(type, data = {}) { worker.postMessage({ type, ...data }); }
async function fetchText(url) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}
function trackMask() { return makeTrackMask(pixels, canvas.width, canvas.height, parameters.threshold); }
function initFirmware(hex) {
  parseHex(hex);
  ready = false;
  controls.forEach(id => $(id).disabled = true);
  send('init', { hex, track: trackMask(), width: canvas.width, height: canvas.height, parameters, pose });
}
function syncFields() {
  for (const [id, [key, suffix]] of Object.entries(fields)) {
    $(id).value = parameters[key];
    $(`${id}-value`).textContent = `${parameters[key]}${suffix}`;
  }
  $('polarity').value = parameters.blackLevel;
  $('wheels-up').checked = parameters.wheelsUp;
}
function setPose(next) {
  if (!ready) return;
  pose = { ...next };
  send('pose', { pose });
}
function format(value, digits = 2) {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
function updateUI(data) {
  snapshot = data;
  pose = { ...data.pose };
  const { telemetry: t } = data;
  $('run-status').textContent = data.running ? 'SIMULAÇÃO ATIVA' : 'PAUSADO';
  $('pause').textContent = data.running ? 'Ⅱ Pausar' : '▶ Continuar';
  $('firmware-state').textContent = t.state;
  $('mode').textContent = ({ s: 'modo sensores', m: 'teste de motores', r: 'seguindo a linha', x: 'motores parados' })[t.mode] || 'inicializando';
  $('pwm-left').textContent = data.motors[0];
  $('pwm-right').textContent = data.motors[1];
  $('motor-speed').textContent = `${format(data.speeds[0], 0)} / ${format(data.speeds[1], 0)} px/s`;
  $('sim-time').textContent = `${format(data.time / 1000)} s`;
  $('performance').textContent = `${format(data.effectiveRate)}× efetivo · ${format(data.distance, 0)} px`;
  $('sensor-mask').textContent = `black=${t.black} · filtrado`;
  [...$('sensor-leds').children].forEach((led, i) => led.classList.toggle('on', data.sensors[i].black));
  const angle = Math.round(data.pose.angle * 180 / Math.PI);
  if (document.activeElement !== $('heading') && !drag) $('heading').value = angle;
  $('heading-value').textContent = `${angle}°`;
  const log = $('serial');
  const text = data.logs.join('\n');
  if (log.textContent !== text) {
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 35;
    log.textContent = text || 'Arduino inicializado; aguardando a primeira telemetria.';
    if (atBottom) log.scrollTop = log.scrollHeight;
  }
  draw();
}
function draw() {
  if (!image) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0);
  if (!snapshot) return;
  if ($('show-trail').checked && snapshot.trail.length > 1) {
    ctx.beginPath();
    snapshot.trail.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.strokeStyle = '#1686ba88';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  const p = drag ? drag.preview : snapshot.pose;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);
  const w = parameters.wheelBase;
  ctx.fillStyle = '#14282c';
  ctx.fillRect(-8, -w / 2 - 3, 16, 5);
  ctx.fillRect(-8, w / 2 - 2, 16, 5);
  ctx.fillStyle = '#4bc9ccdd';
  ctx.strokeStyle = '#075964';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(-12, -w / 2 + 2, 24, w - 4, 4);
  ctx.fill(); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-2, -4); ctx.lineTo(5, 0); ctx.lineTo(-2, 4);
  ctx.strokeStyle = '#113d42'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(parameters.sensorForward, -1.5 * parameters.sensorSpacing);
  ctx.lineTo(parameters.sensorForward, 1.5 * parameters.sensorSpacing);
  ctx.strokeStyle = '#17353b'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
  if (!drag) for (const sensor of snapshot.sensors) {
    ctx.beginPath(); ctx.arc(sensor.x, sensor.y, 1.6, 0, Math.PI * 2);
    ctx.fillStyle = sensor.black ? '#b8f52c' : '#fff';
    ctx.strokeStyle = '#143c42'; ctx.lineWidth = 0.7;
    ctx.fill(); ctx.stroke();
  }
  // Position marker stays readable even at the native image scale.
  ctx.beginPath(); ctx.arc(p.x, p.y, 24, 0, Math.PI * 2);
  ctx.strokeStyle = '#169baf55'; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.stroke(); ctx.setLineDash([]);
}
worker.onmessage = ({ data }) => {
  if (data.type === 'error') {
    notice(`Erro na simulação: ${data.message}`, 'error');
    return;
  }
  if (data.type === 'snapshot') {
    ready = true;
    controls.forEach(id => $(id).disabled = false);
    updateUI(data);
  }
};
worker.onerror = event => notice(`Não foi possível executar o simulador: ${event.message}`, 'error');

for (const [id, char] of Object.entries({ run: 'r', stop: 'x', sensors: 's', motors: 'm' })) {
  $(id).addEventListener('click', () => send('command', { command: char }));
}
$('pause').addEventListener('click', () => send('pause'));
$('reset').addEventListener('click', () => send('reset', { pose: PRESETS[$('preset').value] }));
$('preset').addEventListener('change', () => {
  if (ready) send('reset', { pose: PRESETS[$('preset').value] });
});
$('heading').addEventListener('input', () => {
  $('heading-value').textContent = `${$('heading').value}°`;
  setPose({ ...pose, angle: +$('heading').value * Math.PI / 180 });
});
$('rate').addEventListener('change', () => send('rate', { rate: +$('rate').value }));
$('show-trail').addEventListener('change', draw);
for (const [id, [key, suffix]] of Object.entries(fields)) {
  $(id).addEventListener('input', () => {
    parameters[key] = +$(id).value;
    $(`${id}-value`).textContent = `${parameters[key]}${suffix}`;
    send('parameters', { parameters });
    if (key === 'threshold' && pixels) send('track', { track: trackMask() });
  });
}
$('polarity').addEventListener('change', () => {
  parameters.blackLevel = +$('polarity').value;
  send('parameters', { parameters });
});
$('wheels-up').addEventListener('change', () => {
  parameters.wheelsUp = $('wheels-up').checked;
  send('parameters', { parameters });
});
$('defaults').addEventListener('click', () => {
  parameters = { ...DEFAULTS };
  syncFields();
  send('parameters', { parameters });
  if (pixels) send('track', { track: trackMask() });
});
function canvasPoint(event) {
  const r = canvas.getBoundingClientRect();
  return { x: (event.clientX - r.left) * canvas.width / r.width, y: (event.clientY - r.top) * canvas.height / r.height };
}
canvas.addEventListener('pointerdown', event => {
  if (!ready) return;
  const point = canvasPoint(event);
  drag = { origin: point, preview: { ...point, angle: pose.angle } };
  canvas.setPointerCapture(event.pointerId);
  // Pause before dragging so the firmware cannot move under the cursor.
  setPose(drag.preview);
  draw();
});
canvas.addEventListener('pointermove', event => {
  if (!drag) return;
  const point = canvasPoint(event);
  if (Math.hypot(point.x - drag.origin.x, point.y - drag.origin.y) > 4) {
    drag.preview.angle = Math.atan2(point.y - drag.origin.y, point.x - drag.origin.x);
    draw();
  }
});
function finishDrag() {
  if (!drag) return;
  const next = drag.preview;
  drag = null;
  setPose(next);
}
canvas.addEventListener('pointerup', finishDrag);
canvas.addEventListener('pointercancel', finishDrag);
document.addEventListener('keydown', event => {
  if (!ready || event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
      /INPUT|SELECT|TEXTAREA|BUTTON/.test(event.target.tagName)) return;
  if ('rsmx'.includes(event.key.toLowerCase()) && event.key.length === 1) {
    event.preventDefault();
    send('command', { command: event.key.toLowerCase() });
  }
});
$('source-toggle').addEventListener('click', () => {
  $('source').hidden = !$('source').hidden;
  $('source-toggle').textContent = $('source').hidden ? 'Ver código compilado' : 'Ocultar código';
});
$('import-hex').addEventListener('click', () => $('hex-file').click());
$('hex-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 200000) throw new Error('O arquivo excede 200 KB; use um HEX para Arduino Uno.');
    const hex = await file.text();
    parseHex(hex); // Validate before replacing the working simulation.
    activeHex = hex;
    imported = true;
    pose = { ...PRESETS[$('preset').value] };
    initFirmware(hex);
    $('firmware-name').textContent = file.name;
    $('build-info').textContent = 'HEX importado localmente · ATmega328P / Arduino Uno';
    $('source').textContent = 'O arquivo HEX contém instruções de máquina. O código-fonte correspondente não foi fornecido.';
    notice('Firmware importado. A simulação usa A0–A3 e os mesmos pinos do L298N descritos no guia.');
  } catch (error) { notice(error.message, 'error'); }
  event.target.value = '';
});
$('restore-firmware').addEventListener('click', () => {
  if (!builtHex) return;
  imported = false;
  activeHex = builtHex;
  pose = { ...PRESETS[$('preset').value] };
  initFirmware(builtHex);
  showBuiltInfo();
  notice('Firmware incluído restaurado. Selecione uma posição e clique em Correr.');
});
function showBuiltInfo() {
  $('firmware-name').textContent = 'SeguidorLinha.ino';
  $('build-info').textContent = `Uno · compilado em ${new Date(metadata.builtAt).toLocaleString('pt-BR')} · SHA ${metadata.sourceSha256.slice(0, 12)}`;
  $('source').textContent = builtSource;
}
$('download-log').addEventListener('click', () => {
  const header = [
    '# Seguidor de linha — log de simulação',
    `# Firmware: ${imported ? 'HEX importado' : metadata?.sourceSha256 || 'não carregado'}`,
    `# Parâmetros: ${JSON.stringify(parameters)}`,
    '# Últimas linhas do monitor serial (buffer limitado).', '',
  ];
  const blob = new Blob([header.concat(snapshot?.logs || []).join('\n')], { type: 'text/plain;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob); link.download = 'seguidor-simulacao.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

async function boot() {
  syncFields();
  if (location.protocol === 'file:') throw new Error('Abra esta página pelo Nginx (http://localhost:3000), não por file://.');
  image = new Image();
  image.src = new URL('../pista.png', import.meta.url).href;
  await image.decode();
  canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  const sampler = document.createElement('canvas');
  sampler.width = canvas.width; sampler.height = canvas.height;
  const sampleContext = sampler.getContext('2d', { willReadFrequently: true });
  sampleContext.drawImage(image, 0, 0);
  pixels = sampleContext.getImageData(0, 0, canvas.width, canvas.height).data;
  draw();
  const [hex, source, meta] = await Promise.all([
    fetchText('./simulador/firmware/SeguidorLinha.hex'),
    fetchText('./simulador/firmware/SeguidorLinha.ino'),
    fetchText('./simulador/firmware/build.json'),
  ]);
  builtHex = activeHex = hex; builtSource = source; metadata = JSON.parse(meta);
  showBuiltInfo();
  initFirmware(activeHex);
  notice('Pronto. Clique em Correr para executar o firmware na pista. R inicia; X para.');
  try {
    const current = await fetchText('./SeguidorLinha2026/SeguidorLinhaFinal/SeguidorLinhaFinal.ino');
    if (current.replace(/\r\n/g, '\n') !== source.replace(/\r\n/g, '\n')) {
      notice('O .ino foi alterado após a compilação. Execute scripts/compilar.ps1 para atualizar o firmware do simulador.', 'warning');
    }
  } catch {
    notice('Firmware disponível. Não foi possível conferir se o .ino atual corresponde à compilação.', 'warning');
  }
}
boot().catch(error => notice(`Falha ao carregar: ${error.message}`, 'error'));
