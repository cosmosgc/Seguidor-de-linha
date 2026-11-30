import { Simulation } from './engine.js';

let sim, running = false, rate = 1, debt = 0, previous = performance.now(), lastPublish = 0;
let performanceAt = previous, simulatedSince = 0, effectiveRate = 0;
function publish() {
  if (sim) postMessage({ type: 'snapshot', ...sim.snapshot(), running, effectiveRate });
}
onmessage = ({ data }) => {
  try {
    if (data.type === 'init') {
      sim = new Simulation(data);
      running = false;
      debt = 0;
      publish();
    } else if (!sim) return;
    else if (data.type === 'command') {
      sim.command(data.command);
      sim.advance(data.command === 'x' ? 120 : 10);
      if (data.command === 'x') running = false;
      else running = true;
      publish();
    } else if (data.type === 'pause') {
      running = !running;
      debt = 0;
      publish();
    } else if (data.type === 'reset') {
      sim.reset(data.pose);
      running = false;
      debt = 0;
      publish();
    } else if (data.type === 'pose') {
      sim.command('x');
      sim.advance(10);
      sim.setPose(data.pose);
      running = false;
      debt = 0;
      publish();
    } else if (data.type === 'parameters') {
      Object.assign(sim.parameters, data.parameters);
      sim.updateSensors();
      publish();
    } else if (data.type === 'track') {
      sim.track = data.track;
      sim.updateSensors();
      publish();
    } else if (data.type === 'rate') rate = data.rate;
    previous = performance.now();
  } catch (error) {
    running = false;
    postMessage({ type: 'error', message: error.message });
  }
};
function pump() {
  const now = performance.now();
  if (sim && running) {
    // Bounded catch-up: a slow/background browser slows simulation instead of skipping firmware cycles.
    debt = Math.min(100, debt + Math.min(100, now - previous) * rate);
    const deadline = now + 12;
    try {
      while (debt >= 2 && performance.now() < deadline) {
        sim.advance(2);
        debt -= 2;
        simulatedSince += 2;
      }
    } catch (error) {
      running = false;
      postMessage({ type: 'error', message: error.message });
    }
  }
  previous = now;
  if (now - performanceAt >= 1000) {
    effectiveRate = simulatedSince / (now - performanceAt);
    simulatedSince = 0;
    performanceAt = now;
  }
  if (now - lastPublish >= 60 && sim) {
    publish();
    lastPublish = now;
  }
  setTimeout(pump, 4);
}
pump();
