import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Simulation, parseHex, makeTrackMask, PRESETS } from '../engine.js';
import { readTrack } from './read-track.js';

const hex = readFileSync(new URL('../firmware/SeguidorLinha.hex', import.meta.url), 'utf8');
const width = 500, height = 200;
function board(wheelsUp = true, blackLevel = 1) {
  return new Simulation({
    hex, track: new Uint8Array(width * height), width, height,
    pose: { x: 200, y: 100, angle: 0 },
    parameters: { wheelsUp, blackLevel, sensorSpacing: 6 },
  });
}
function pattern(sim, bits) {
  sim.track.fill(0);
  sim.sensors.forEach((sensor, i) => {
    if (!(bits & (1 << i))) return;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      sim.track[(Math.round(sensor.y) + dy) * width + Math.round(sensor.x) + dx] = 1;
    }
  });
  sim.updateSensors();
}
function go(sim, command, ms) {
  sim.command(command);
  sim.advance(ms);
  return sim.snapshot();
}

test('published source matches editable source and build SHA', () => {
  const source = readFileSync(new URL('../firmware/SeguidorLinha.ino', import.meta.url));
  const editable = readFileSync(new URL('../../SeguidorLinha2026/SeguidorLinhaFinal/SeguidorLinhaFinal.ino', import.meta.url));
  const metadata = JSON.parse(readFileSync(new URL('../firmware/build.json', import.meta.url), 'utf8'));
  assert.equal(source.toString(), editable.toString(), 'Recompile scripts/compilar.ps1 after editing firmware');
  assert.equal(createHash('sha256').update(source).digest('hex'), metadata.sourceSha256);
  assert.equal(metadata.board, 'arduino:avr:uno');
});

test('HEX parser validates checksums, EOF and Uno flash bounds', () => {
  assert.equal(parseHex(hex).length, 16384);
  assert.throws(() => parseHex('this is not hex'), /HEX inválido/);
  assert.throws(() => parseHex(hex.replace(/^:../, ':FF')), /Checksum/);
  assert.throws(() => parseHex(':00000001FF'), /vazio/);
  assert.throws(() => parseHex(':020000040001F9\n:0100000000FF\n:00000001FF'), /32 KB/);
});

test('track image filter rejects green, title and white but accepts neutral black', () => {
  const rgba = new Uint8Array(965 * 548 * 4).fill(255);
  const pixel = (x, y, color) => rgba.set([...color, 255], (y * 965 + x) * 4);
  pixel(200, 200, [15, 15, 15]);
  pixel(201, 200, [10, 100, 40]);
  pixel(202, 200, [180, 180, 180]);
  pixel(200, 20, [0, 0, 0]);
  const mask = makeTrackMask(rgba, 965, 548);
  assert.equal(mask[200 * 965 + 200], 1);
  assert.equal(mask[200 * 965 + 201], 0);
  assert.equal(mask[200 * 965 + 202], 0);
  assert.equal(mask[20 * 965 + 200], 0);
});

test('real firmware: startup, missing-line stop, restart and physical motor output', () => {
  const sim = board();
  sim.advance(150);
  assert.deepEqual(sim.readMotors(), [0, 0]);
  go(sim, 'r', 150);
  assert.equal(sim.telemetry.state, 'LOST STOP');
  pattern(sim, 6);
  go(sim, 'r', 300);
  assert.equal(sim.telemetry.state, 'TRACK');
  assert.deepEqual(sim.readMotors(), [125, 125]);
  assert.equal(sim.pose.x, 200, 'wheels-up must suppress chassis motion');
  go(sim, 'x', 2);
  assert.deepEqual(sim.readMotors(), [0, 0], 'serial stop must be processed promptly');
});

test('real firmware: curves, dashed gaps, crossings and timeout', () => {
  const sim = board();
  pattern(sim, 6);
  go(sim, 'r', 300);
  pattern(sim, 7); sim.advance(180);
  assert.equal(sim.telemetry.state, 'TRACK', 'three adjacent sensors are not a crossing');
  assert.ok(sim.readMotors()[0] < sim.readMotors()[1]);
  pattern(sim, 8); sim.advance(220);
  assert.equal(sim.telemetry.state, 'CURVE');
  assert.ok(sim.readMotors()[0] > 0 && sim.readMotors()[1] < 0);
  pattern(sim, 0); sim.advance(120);
  assert.equal(sim.telemetry.state, 'SEARCH');
  pattern(sim, 6); sim.advance(300);
  assert.equal(sim.telemetry.state, 'TRACK');
  for (let n = 0; n < 7; n++) {
    pattern(sim, 0); sim.advance(120);
    assert.ok(sim.readMotors().every(pwm => pwm > 0));
    pattern(sim, 6); sim.advance(80);
  }
  pattern(sim, 15); sim.advance(120);
  assert.equal(sim.telemetry.state, 'CROSS');
  pattern(sim, 6); sim.advance(200);
  assert.equal(sim.telemetry.state, 'TRACK');
  pattern(sim, 15); sim.advance(600);
  assert.equal(sim.telemetry.state, 'CROSS STOP');
  assert.deepEqual(sim.readMotors(), [0, 0]);
  pattern(sim, 6); go(sim, 'r', 250);
  pattern(sim, 0); sim.advance(1150);
  assert.equal(sim.telemetry.state, 'LOST STOP');
  assert.deepEqual(sim.readMotors(), [0, 0]);
});

test('sensor polarity changes actual digital pins and firmware readings', () => {
  const sim = board(true, 0);
  pattern(sim, 6);
  go(sim, 's', 150);
  assert.equal(sim.telemetry.raw, '1001');
  assert.equal(sim.telemetry.black, '1001', 'HIGH firmware sees the inverted hardware signal');
});

test('dashed mode expires on continuous line and retains the lost-line timeout', () => {
  const sim = board();
  pattern(sim, 6); go(sim, 'r', 300);
  pattern(sim, 0); sim.advance(100);
  // Front edge of the next dash can touch an outer sensor first.
  pattern(sim, 8); sim.advance(30);
  pattern(sim, 6); sim.advance(100);
  assert.equal(sim.telemetry.state, 'DASH');
  pattern(sim, 0); sim.advance(220);
  assert.equal(sim.telemetry.state, 'DASH GAP');
  assert.deepEqual(sim.readMotors(), [95, 95], 'Do not extrapolate an old lateral error into the blank');
  pattern(sim, 6); sim.advance(350);
  assert.equal(sim.telemetry.state, 'TRACK', 'Continuous line must restore normal curve control');
  assert.deepEqual(sim.readMotors(), [125, 125]);
  pattern(sim, 0); sim.advance(100);
  pattern(sim, 6); sim.advance(100);
  assert.equal(sim.telemetry.state, 'DASH');
  pattern(sim, 0); sim.advance(1150);
  assert.equal(sim.telemetry.state, 'LOST STOP');
  assert.deepEqual(sim.readMotors(), [0, 0]);
});

test('differential model follows a straight stripe without snapping the chassis', () => {
  const sim = board(false);
  // Wider sensor spacing in this fixture; stripe covers only the central pair.
  for (let y = 96; y <= 104; y++) sim.track.fill(1, y * width, (y + 1) * width);
  go(sim, 'r', 500);
  assert.ok(sim.pose.x > 235);
  assert.ok(Math.abs(sim.pose.y - 100) < 0.1, 'subpixel drift from sequential PWM register writes is acceptable');
  assert.ok(Math.abs(sim.pose.angle) < 0.01);
  assert.ok(sim.trail.length > 10);
  assert.equal(sim.telemetry.state, 'TRACK');
  // The first phase of 'm' drives only the left wheel: the chassis turns right.
  sim.reset({ x: 200, y: 100, angle: 0 });
  go(sim, 'm', 500);
  assert.ok(sim.pose.angle > 0, 'left wheel forward turns clockwise in canvas coordinates');
});

test('motor test completes automatically and reset clears prior execution', () => {
  const sim = board();
  go(sim, 'm', 400);
  assert.deepEqual(sim.readMotors(), [110, 0]);
  sim.advance(700);
  assert.deepEqual(sim.readMotors(), [0, 0]);
  sim.advance(600);
  assert.deepEqual(sim.readMotors(), [0, 110]);
  sim.advance(1000);
  assert.equal(sim.telemetry.mode, 's');
  assert.deepEqual(sim.readMotors(), [0, 0]);
  sim.reset({ x: 150, y: 120, angle: Math.PI });
  assert.equal(sim.time, 20);
  assert.equal(sim.pose.x, 150);
  assert.deepEqual(sim.readMotors(), [0, 0]);
});

test('pista.png: crosses the entire dashed straight and reacquires the next continuous curve', () => {
  const sim = new Simulation({ hex, ...readTrack(), pose: PRESETS.dashes });
  sim.command('r');
  const states = new Set();
  for (let t = 0; t < 5000; t += 20) {
    sim.advance(20);
    states.add(sim.telemetry.state);
    assert.notEqual(sim.telemetry.mode, 'x', `Unexpected stop at ${sim.time} ms: ${sim.lastSerial}`);
    if (sim.pose.x >= 365 && sim.pose.x <= 600) {
      assert.ok(Math.abs(sim.pose.y - 345) < 4, `Left dashed straight at ${JSON.stringify(sim.pose)}`);
      assert.ok(sim.readMotors().every(pwm => pwm >= 0), 'No pivot/reverse in the dashed straight');
    }
  }
  assert.ok(states.has('DASH') && states.has('DASH GAP'), 'Repeated gaps must activate dashed-line control');
  assert.ok(sim.pose.x > 300 && sim.pose.x < 400 && sim.pose.y > 400 && sim.pose.y < 425,
    `Must reach the continuous lower straight, got ${JSON.stringify(sim.pose)}`);
  assert.ok(['TRACK', 'CURVE'].includes(sim.telemetry.state), 'Normal control must resume after dashes');
});

test('pista.png: arrives from the previous sectors, crosses dashes and completes a lap', context => {
  const sim = new Simulation({ hex, ...readTrack(), pose: PRESETS.start });
  sim.command('r');
  let dashed = false, lowerStraight = false, finished = false;
  for (let t = 0; t < 60000; t += 100) {
    sim.advance(100);
    assert.notEqual(sim.telemetry.mode, 'x', `Stopped at ${sim.time} ms: ${JSON.stringify(sim.pose)} ${sim.lastSerial}`);
    if (sim.telemetry.state === 'DASH' && sim.pose.x < 610 && sim.pose.y > 335 && sim.pose.y < 355) dashed = true;
    if (dashed && sim.pose.x > 450 && sim.pose.y > 405 && sim.pose.y < 425) lowerStraight = true;
    if (lowerStraight && sim.pose.x <= 440 && sim.pose.x >= 420 &&
        sim.pose.y > 475 && sim.pose.y < 490 && Math.cos(sim.pose.angle) < -0.7) {
      finished = true;
      break;
    }
  }
  assert.ok(dashed, 'Must recognize the real dashed section when arriving from the full route');
  assert.ok(lowerStraight, 'Must leave the dashed section and reach the next straight');
  assert.ok(finished, `Did not return to the start: ${JSON.stringify(sim.pose)}`);
  context.diagnostic(`Lap completed after ${sim.time} simulated ms with default geometry and gains`);
});
