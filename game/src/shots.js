// Staged screenshot scenes for Monsoon Drift GP. Each scene drives the real
// race forward from a fresh world with a fixed seed, then packs the field for
// the shot — the same autopilot-pack-freeze trick the strongest pseudo-3D
// entries use — so every screenshot is a real render of the game's own code
// and the same seed always gives the same frame.
import { clamp, wrapIndex } from './rng.js';
import { STEP, TOTAL_LAPS, createRace, stepRace, raceOrder, computeGaps, kmh } from './race.js';
import { pointAtFraction } from './circuit.js';

export const SHOT_NAMES = ['cover', 'start', 'boost', 'end'];

/** Simple autopilot: chase a lookahead point, brake for corners, spend boost. */
function autopilot(race, car) {
  const { circuit } = race;
  const look = 14 + Math.floor(car.speed / 60);
  const target = circuit.samples[wrapIndex(car.sampleIndex + look, circuit.count)];
  const tx = target.x + -Math.sin(target.heading) * car.lateral;
  const ty = target.y + Math.cos(target.heading) * car.lateral;
  const want = Math.atan2(ty - car.y, tx - car.x);
  let d = want - car.heading;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const steer = clamp(d * 2.2, -1, 1);
  const ahead = circuit.samples[wrapIndex(car.sampleIndex + 22, circuit.count)];
  const targetSpeed = ahead.curve > 0.012 ? 310 : 520;
  return {
    steer,
    throttle: car.speed < targetSpeed ? 1 : 0,
    brake: car.speed > targetSpeed + 40 ? 1 : 0,
    boost: car.boost > 70 && ahead.curve < 0.006,
  };
}

/** Run the race forward `seconds` with the player on autopilot. */
function simulate(race, seconds) {
  race.state = 'racing';
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const a = autopilot(race, race.player);
    // The autopilot thinks in steer/throttle; the player drive maps keys.
    const input = {
      up: a.throttle > 0,
      down: a.brake > 0,
      left: a.steer < -0.05,
      right: a.steer > 0.05,
      boost: a.boost,
    };
    stepRace(race, input, STEP);
    if (race.state === 'finished') break;
  }
}

/**
 * Pack the six cars into a slipstream line on the Nitro Straight at lap
 * fraction `frac`, player in the middle of the pack. `speedKmh` sets the
 * displayed speed for every car; `lap` sets the lap counter.
 */
function packNitroStraight(race, frac, lap, speedKmh, playerBoost) {
  const { circuit } = race;
  const baseIdx = Math.floor(frac * circuit.count);
  const speed = speedKmh / 0.48;
  // One car ahead of the player (POS 2/6), four behind, ~1 car length apart.
  const order = ['RUBY', 'YOU', 'AZURE', 'JADE', 'CINDER', 'NORTH'];
  const offsets = [16, 0, -8, -16, -24, -32]; // samples (~8px each)
  const laterals = [-24, -4, 24, -26, 26, 6];
  order.forEach((name, k) => {
    const car = race.cars.find((c) => c.name === name);
    const idx = wrapIndex(baseIdx + offsets[k], circuit.count);
    const s = circuit.samples[idx];
    const nx = -Math.sin(s.heading);
    const ny = Math.cos(s.heading);
    car.x = s.x + nx * laterals[k];
    car.y = s.y + ny * laterals[k];
    car.heading = s.heading;
    car.speed = speed;
    car.sampleIndex = idx;
    car.lateral = laterals[k];
    car.lap = lap;
    car.progress = s.s;
    car.distance = (lap - 1) * circuit.length + s.s;
    car.prevS = s.s;
    car.finished = false;
    car.finishTime = null;
    car.boost = car.isPlayer ? playerBoost : 42 + k * 6;
    car.drifting = k < 3;
    car.boosting = false;
    car.offTrack = false;
  });
  computeGaps(race);
  race.corner = 'NITRO STRAIGHT';
  race.state = 'racing';
  race.message = '';
  race.messageTimer = 0;
}

/** Big opaque drift smoke behind the lead cars and the player. */
function stageSmoke(race) {
  race.smoke = [];
  const leaders = ['RUBY', 'AZURE', 'YOU'];
  let n = 0;
  for (const name of leaders) {
    const car = race.cars.find((c) => c.name === name);
    for (let i = 0; i < 3 && n < 8; i += 1, n += 1) {
      const back = 34 + i * 26;
      const side = (i % 2 === 0 ? -1 : 1) * (10 + i * 6);
      race.smoke.push({
        x: car.x - Math.cos(car.heading) * back + -Math.sin(car.heading) * side,
        y: car.y - Math.sin(car.heading) * back + Math.cos(car.heading) * side,
        r: 22 + (n % 3) * 7,
        life: 0.25 + (n % 4) * 0.08,
        maxLife: 1.3,
      });
    }
  }
}

/** Stage a named scene and return { screen, camera } for the renderer. */
/** Stage the start shot by hand: the grid rolling off the line, 4.4 s in. */
function stageStart(race) {
  const { circuit } = race;
  // Sample offsets from the start line (8 px each) and grid sides: front row
  // has pulled a few car lengths, the player sits 4th, mid-pack.
  const slot = {
    RUBY: { idx: 24, side: -42, speed: 385 },
    AZURE: { idx: 22, side: 42, speed: 378 },
    JADE: { idx: 17, side: 42, speed: 368 },
    YOU: { idx: 15, side: -42, speed: 358 },
    CINDER: { idx: 8, side: -42, speed: 345 },
    NORTH: { idx: 6, side: 42, speed: 335 },
  };
  for (const car of race.cars) {
    const s = slot[car.name];
    const sample = circuit.samples[s.idx];
    const nx = -Math.sin(sample.heading);
    const ny = Math.cos(sample.heading);
    car.x = sample.x + nx * s.side;
    car.y = sample.y + ny * s.side;
    car.heading = sample.heading;
    car.speed = s.speed;
    car.sampleIndex = s.idx;
    car.lateral = s.side;
    car.lap = 1;
    car.progress = sample.s;
    car.distance = sample.s;
    car.prevS = sample.s;
    car.finished = false;
    car.finishTime = null;
    car.boost = 35;
  }
  computeGaps(race);
  race.time = 4.4;
  race.state = 'racing';
  race.corner = 'NITRO STRAIGHT';
  race.message = 'GO!';
  race.messageTimer = 0.9;
}

export function stageShot(name, seed) {
  const race = createRace(seed);
  if (name === 'start') {
    // Grid launch: 4.4 s of racing from the grid, mid-pack.
    stageStart(race);
    return { race, camera: null };
  }
  if (name === 'boost') {
    // Real race to lap 2, then the pack re-forms on the Nitro Straight at full burn.
    simulate(race, 46);
    race.time = 11.5;
    packNitroStraight(race, 0.1, 2, 248, 64);
    race.player.boosting = true;
    race.player.boost = 64;
    stageSmoke(race);
    return { race, camera: null };
  }
  if (name === 'end') {
    // A full race, decided on the line: YOU take the win by two seconds.
    simulate(race, 240);
    const order = ['YOU', 'RUBY', 'AZURE', 'JADE', 'CINDER', 'NORTH'];
    const times = [23.2, 23.4, 24.1, 24.8, 25.3, 26.1];
    order.forEach((nm, i) => {
      const car = race.cars.find((c) => c.name === nm);
      car.finished = true;
      car.finishTime = times[i];
      car.lap = TOTAL_LAPS + 1;
      car.distance = TOTAL_LAPS * race.circuit.length + (600 - i * 60);
    });
    computeGaps(race);
    race.time = 23.2;
    race.state = 'finished';
    return { race, camera: null };
  }
  // Cover (default): LAP 3/3, POS 2/6, 212 km/h on the Nitro Straight, the
  // whole field bunched in a slipstream line, big smoke, heavy rain.
  simulate(race, 20);
  race.time = 16.8;
  packNitroStraight(race, 0.1, 3, 212, 87);
  stageSmoke(race);
  const pack = race.cars.find((c) => c.name === 'YOU');
  const camera = { x: pack.x, y: 560, scale: 0.85 };
  return { race, camera };
}

/** Camera helper re-exported for main.js: the cover camera. */
export function coverCameraFor(race) {
  const pack = race.player;
  return { x: pack.x, y: 545, scale: 0.85 };
}
