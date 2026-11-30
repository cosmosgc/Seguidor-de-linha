import {
  CPU, avrInstruction, AVRTimer, timer0Config, timer1Config, timer2Config,
  AVRIOPort, portBConfig, portCConfig, portDConfig, AVRUSART, usart0Config,
} from './vendor/avr8js.js';

export const DEFAULTS = Object.freeze({
  wheelBase: 16, sensorForward: 10, sensorSpacing: 3, maxSpeed: 230,
  motorLag: 35, deadzone: 0, rightGain: 1, threshold: 125,
  blackLevel: 1, wheelsUp: false,
});
export const PRESETS = Object.freeze({
  start: { x: 440, y: 483, angle: Math.PI },
  waves: { x: 215, y: 141, angle: 0 },
  cross: { x: 660, y: 286, angle: 0 },
  dashes: { x: 620, y: 345, angle: Math.PI },
  corner: { x: 635, y: 455, angle: Math.PI / 2 },
});
const FREQ = 16000000;
const STEP_MS = 2;

// Strict Intel HEX reader: checksum, range and EOF validation before execution.
export function parseHex(text) {
  const flash = new Uint8Array(32768);
  flash.fill(0xff);
  let base = 0, bytesWritten = 0, eof = false;
  for (const [index, raw] of text.trim().split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    if (eof || !/^:([0-9a-f]{2})+$/i.test(line)) throw new Error(`HEX inválido na linha ${index + 1}.`);
    const record = Uint8Array.from(line.slice(1).match(/../g), value => parseInt(value, 16));
    const size = record[0], address = (record[1] << 8) | record[2], type = record[3];
    if (record.length !== size + 5 || record.reduce((a, b) => a + b, 0) % 256 !== 0) {
      throw new Error(`Checksum/tamanho inválido na linha ${index + 1}.`);
    }
    const data = record.subarray(4, 4 + size);
    if (type === 0) {
      if (base + address + size > flash.length) throw new Error('Firmware excede os 32 KB do Arduino Uno.');
      flash.set(data, base + address);
      bytesWritten += size;
    } else if (type === 1 && size === 0) {
      eof = true;
    } else if ((type === 2 || type === 4) && size === 2) {
      base = ((data[0] << 8) | data[1]) * (type === 2 ? 16 : 65536);
    } else if (type !== 3 && type !== 5) {
      throw new Error(`Registro HEX não suportado: ${type}.`);
    }
  }
  if (!eof || bytesWritten === 0) throw new Error('Arquivo HEX vazio ou sem registro de fim.');
  return new Uint16Array(flash.buffer);
}

export function makeTrackMask(rgba, width, height, threshold = 125) {
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Exclude title, institutional logos and the viewer icon outside the track.
      if (x < 105 || x > 900 || y < 115 || y > 505) continue;
      const i = (y * width + x) * 4;
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      const high = Math.max(r, g, b), low = Math.min(r, g, b);
      // Green sector labels are not track. Accept neutral dark/antialiased pixels.
      mask[y * width + x] = high < threshold && high - low < 35 ? 1 : 0;
    }
  }
  return mask;
}

export class Simulation {
  constructor({ hex, track, width, height, parameters = {}, pose = PRESETS.start }) {
    this.program = parseHex(hex);
    this.track = track;
    this.width = width;
    this.height = height;
    this.parameters = { ...DEFAULTS, ...parameters };
    this.logs = [];
    this.reset(pose);
  }

  reset(pose = PRESETS.start) {
    this.pose = { ...pose };
    this.leftSpeed = this.rightSpeed = this.time = this.distance = 0;
    this.trail = [];
    this.logs = [];
    this.lastSerial = '';
    this.telemetry = { mode: 's', state: 'BOOT', black: '0000', left: 0, right: 0 };
    this.cpu = new CPU(this.program.slice());
    this.ports = [portBConfig, portCConfig, portDConfig].map(config => new AVRIOPort(this.cpu, config));
    this.timers = [timer0Config, timer1Config, timer2Config].map(config => new AVRTimer(this.cpu, config));
    this.serial = new AVRUSART(this.cpu, usart0Config, FREQ);
    this.serial.onLineTransmit = line => {
      this.lastSerial = line.trim();
      this.logs.push(this.lastSerial);
      if (this.logs.length > 600) this.logs.shift();
      const match = this.lastSerial.match(/raw=([01]{4}) black=([01]{4}) ([smrx]) (.+) L=(-?\d+) R=(-?\d+)/);
      if (match) this.telemetry = { raw: match[1], black: match[2], mode: match[3], state: match[4], left: +match[5], right: +match[6] };
    };
    this.commandQueue = [];
    this.updateSensors();
    this.advance(20); // Arduino setup + USART initialization, outputs remain stopped.
  }

  command(char) {
    if (!'smrx'.includes(char) || char.length !== 1) return;
    // A stop supersedes queued starts/tests.
    if (char === 'x') this.commandQueue.length = 0;
    this.commandQueue.push(char);
  }

  setPose(pose) {
    this.pose = { ...pose };
    this.leftSpeed = this.rightSpeed = 0;
    this.trail = [];
    this.updateSensors();
  }

  onBlack(x, y) {
    // Five-point optical footprint, independent of canvas drawing/robot overlays.
    let hits = 0;
    for (const [dx, dy] of [[0, 0], [-0.7, 0], [0.7, 0], [0, -0.7], [0, 0.7]]) {
      const px = Math.round(x + dx), py = Math.round(y + dy);
      if (px >= 0 && px < this.width && py >= 0 && py < this.height) hits += this.track[py * this.width + px];
    }
    return hits >= 3;
  }

  updateSensors() {
    const { x, y, angle } = this.pose;
    const { sensorForward, sensorSpacing, blackLevel } = this.parameters;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    this.sensors = [-1.5, -0.5, 0.5, 1.5].map((offset, i) => {
      const lateral = offset * sensorSpacing;
      // Screen y increases down: negative lateral is the physical left.
      const sx = x + cos * sensorForward - sin * lateral;
      const sy = y + sin * sensorForward + cos * lateral;
      const black = this.onBlack(sx, sy);
      this.ports[1].setPin(i, black ? Boolean(blackLevel) : !blackLevel);
      return { x: sx, y: sy, black };
    });
  }

  readMotors() {
    const d = this.cpu.data;
    const pb = d[0x25], pd = d[0x2b], timer = d[0xb0];
    // Arduino analogWrite uses OC2A/OC2B, or direct GPIO for PWM 0 and 255.
    const left = timer & 0x80 ? d[0xb3] : (pb & 8 ? 255 : 0);
    const right = timer & 0x20 ? d[0xb4] : (pd & 8 ? 255 : 0);
    return [
      left * ((pb & 2 ? 1 : 0) - (pb & 4 ? 1 : 0)),
      right * ((pb & 1 ? 1 : 0) - (pd & 128 ? 1 : 0)),
    ];
  }

  integrate(ms) {
    const dt = ms / 1000, p = this.parameters;
    const [left, right] = this.readMotors();
    const speed = pwm => Math.abs(pwm) <= p.deadzone ? 0 :
      Math.sign(pwm) * (Math.abs(pwm) - p.deadzone) / (255 - p.deadzone) * p.maxSpeed;
    const alpha = p.motorLag <= 0 ? 1 : 1 - Math.exp(-ms / p.motorLag);
    this.leftSpeed += (speed(left) - this.leftSpeed) * alpha;
    this.rightSpeed += (speed(right) * p.rightGain - this.rightSpeed) * alpha;
    if (p.wheelsUp) return;
    const v = (this.leftSpeed + this.rightSpeed) / 2;
    const turn = (this.leftSpeed - this.rightSpeed) / p.wheelBase;
    const middleAngle = this.pose.angle + turn * dt / 2;
    this.pose.x += v * Math.cos(middleAngle) * dt;
    this.pose.y += v * Math.sin(middleAngle) * dt;
    this.pose.angle = Math.atan2(Math.sin(this.pose.angle + turn * dt), Math.cos(this.pose.angle + turn * dt));
    this.distance += Math.abs(v * dt);
    // Do not snap to the line or constrain position: leaving the track is real.
    const last = this.trail.at(-1);
    if (!last || Math.hypot(this.pose.x - last.x, this.pose.y - last.y) > 2) {
      this.trail.push({ x: this.pose.x, y: this.pose.y });
      if (this.trail.length > 6000) this.trail.shift();
    }
  }

  advance(ms) {
    for (let remaining = ms; remaining > 0; remaining -= STEP_MS) {
      const duration = Math.min(remaining, STEP_MS);
      this.updateSensors();
      if (this.commandQueue.length && this.serial.rxEnable && !this.serial.rxBusy) {
        const char = this.commandQueue.shift();
        this.serial.writeByte(char.charCodeAt(0));
      }
      const target = this.cpu.cycles + Math.round(FREQ * duration / 1000);
      while (this.cpu.cycles < target) {
        avrInstruction(this.cpu);
        this.cpu.tick();
      }
      this.integrate(duration);
      this.time += duration;
    }
    this.updateSensors();
  }

  snapshot() {
    return {
      pose: { ...this.pose }, sensors: this.sensors, motors: this.readMotors(),
      speeds: [this.leftSpeed, this.rightSpeed], time: this.time,
      distance: this.distance, telemetry: this.telemetry, logs: this.logs.slice(-90),
      trail: this.trail,
    };
  }
}
