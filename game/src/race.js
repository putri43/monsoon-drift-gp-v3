// Race state for Monsoon Drift GP: six cars, three laps, drift-charge boost,
// slipstreaming, rubber-band AI and the smoke / spray particles the night race
// leaves behind. Physics runs at a fixed 1/60 step so staged screenshots are
// byte-stable for a given seed.
import { angleDiff, clamp, lerp, mulberry32, wrapIndex } from './rng.js';
import { TRACK_WIDTH, buildCircuit, lateralOffset, nearestSampleIndex } from './circuit.js';

export const STEP = 1 / 60;
export const TOTAL_LAPS = 3;
export const CAR_LENGTH = 48;
export const CAR_WIDTH = 24;

/** km/h shown for a world speed in px/s. */
export function kmh(speed) {
  return Math.round(speed * 0.48);
}

export const RIVALS = [
  { name: 'RUBY', number: 1, color: '#ff2e4d', dark: '#8f1024', skill: 0.985 },
  { name: 'AZURE', number: 2, color: '#2e7dff', dark: '#123a8f', skill: 0.965 },
  { name: 'JADE', number: 3, color: '#2eff8a', dark: '#0d7a3e', skill: 0.945 },
  { name: 'CINDER', number: 5, color: '#ff7a1a', dark: '#8f3d05', skill: 0.925 },
  { name: 'NORTH', number: 6, color: '#b46bff', dark: '#5a2a8f', skill: 0.905 },
];

const BASE_TOP_SPEED = 520; // px/s, about 250 km/h
const BASE_ACCEL = 300;
const BRAKE = 460;

/** Fresh car object for the grid. */
function makeCar(def, index) {
  return {
    name: def.name,
    number: def.number,
    color: def.color,
    dark: def.dark,
    skill: def.skill,
    isPlayer: false,
    x: 0,
    y: 0,
    heading: 0,
    speed: 0,
    lateral: 0,
    sampleIndex: 0,
    lap: 1,
    progress: 0, // metres along the current lap
    distance: 0, // signed metres travelled from the grid (negative behind the line)
    prevS: 0,
    boost: 35,
    drifting: false,
    boosting: false,
    slipstream: false,
    offTrack: false,
    finishTime: null,
    finished: false,
    wobbleSeed: 100 + index * 37,
    gap: 0,
  };
}

export function createRace(seed) {
  const circuit = buildCircuit();
  const rng = mulberry32(seed);
  const cars = [];
  const playerDef = { name: 'YOU', number: 7, color: '#19e3ff', dark: '#0a6d80', skill: 1 };
  const defs = [RIVALS[0], RIVALS[1], playerDef, RIVALS[2], RIVALS[3], RIVALS[4]];
  // Grid: two columns, staggered behind the start line, player 3rd (mid-pack).
  defs.forEach((def, i) => {
    const car = makeCar(def, i);
    if (def.name === 'YOU') car.isPlayer = true;
    const row = Math.floor(i / 2);
    const col = i % 2;
    const back = row * 62;
    const side = col === 0 ? -42 : 42;
    const start = circuit.samples[0];
    const nx = -Math.sin(start.heading);
    const ny = Math.cos(start.heading);
    car.x = start.x + nx * side - Math.cos(start.heading) * back;
    car.y = start.y + ny * side - Math.sin(start.heading) * back;
    car.heading = start.heading;
    car.sampleIndex = nearestSampleIndex(circuit, car.x, car.y, 0);
    car.lateral = side;
    car.prevS = circuit.samples[car.sampleIndex].s;
    // Grid slots sit behind the line by exactly `back` metres; set the
    // distance from the grid geometry, not from the nearest sample (a car
    // parked off the racing line can snap to the wrong side of the line).
    car.distance = -back;
    car.progress = car.prevS;
    cars.push(car);
  });
  return {
    seed,
    circuit,
    cars,
    time: 0,
    state: 'title', // title | countdown | racing | finished
    countdown: 0,
    player: cars.find((c) => c.isPlayer),
    smoke: [], // {x,y,r,life,maxLife}
    spray: [], // {x,y,vx,vy,life}
    flames: 0,
    message: '',
    messageTimer: 0,
    corner: 'NITRO STRAIGHT',
    rng,
    frame: 0,
  };
}

/** Put every car back on the grid (used by restart). */
export function resetRace(race) {
  const fresh = createRace(race.seed);
  Object.assign(race, fresh);
}

/** Rank cars by distance travelled; returns a new array, best first. */
export function raceOrder(race) {
  return [...race.cars].sort((a, b) => b.distance - a.distance);
}

/** Position (1..6) of a car. */
export function racePosition(race, car) {
  return raceOrder(race).indexOf(car) + 1;
}

/** Gap in seconds behind the car ahead, for the position tower. */
export function computeGaps(race) {
  const order = raceOrder(race);
  const leader = order[0];
  for (const car of race.cars) {
    car.gap = Math.max(0, (leader.distance - car.distance) / 480);
  }
}

/** Slipstream: car is close behind another car on a similar heading. */
function findSlipstream(race, car) {
  for (const other of race.cars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 150 && dist > 10) {
      const ahead = Math.cos(car.heading) * dx + Math.sin(car.heading) * dy;
      if (ahead > 0 && Math.abs(angleDiff(car.heading, other.heading)) < 0.35) return true;
    }
  }
  return false;
}

/** One AI steering decision: chase a lookahead point on the racing line. */
function aiDrive(race, car, dt) {
  const { circuit } = race;
  const wobble = mulberry32(car.wobbleSeed + Math.floor(race.time * 2));
  const wob = (wobble() - 0.5) * 26;
  const look = 14 + Math.floor(car.speed / 60);
  const target = circuit.samples[wrapIndex(car.sampleIndex + look, circuit.count)];
  const lane = car.lateral + wob * 0.2;
  const tx = target.x + -Math.sin(target.heading) * lane;
  const ty = target.y + Math.cos(target.heading) * lane;
  const want = Math.atan2(ty - car.y, tx - car.x);
  const steer = clamp(angleDiff(car.heading, want) * 2.2, -1, 1);
  // Rubber band: rivals behind the player push harder, leaders ease off.
  const player = race.player;
  const behind = player.distance - car.distance;
  const band = clamp(behind / 900, -0.06, 0.09);
  // Brake for the corner ahead.
  const cornerAhead = circuit.samples[wrapIndex(car.sampleIndex + 22, circuit.count)];
  const cornerSpeed = cornerAhead.curve > 0.012 ? 300 : BASE_TOP_SPEED;
  const targetSpeed = Math.min(BASE_TOP_SPEED * car.skill * (1 + band), cornerSpeed * 1.15);
  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 40 ? 1 : 0;
  return { steer, throttle, brake, boost: false };
}

/** Player input mapped to the same {steer, throttle, brake, boost} shape. */
function playerDrive(input) {
  return {
    steer: (input.left ? -1 : 0) + (input.right ? 1 : 0),
    throttle: input.up ? 1 : 0,
    brake: input.down ? 1 : 0,
    boost: !!input.boost,
  };
}

/** Advance one car one fixed step. */
function stepCar(race, car, drive, dt) {
  const { circuit } = race;
  const prevX = car.x;
  const prevY = car.y;
  // Steering only bites while moving; hard steering at speed starts a drift.
  const speedFactor = clamp(Math.abs(car.speed) / 260, 0, 1);
  const turnRate = 2.5 * (0.55 + 0.45 * speedFactor);
  car.heading += drive.steer * turnRate * dt * (car.speed >= 0 ? 1 : -1) * (car.speed < 0 ? -1 : 1);
  const sliding = Math.abs(drive.steer) > 0.65 && Math.abs(car.speed) > 210;
  car.drifting = sliding && Math.abs(car.speed) > 60;
  if (car.drifting) {
    // Sliding through a wet corner charges BOOST.
    car.boost = clamp(car.boost + 22 * dt, 0, 100);
    spawnSmoke(race, car);
  }
  car.slipstream = findSlipstream(race, car);
  const topSpeed = BASE_TOP_SPEED * (car.isPlayer ? 1 : car.skill);
  let accel = 0;
  if (drive.throttle) accel += BASE_ACCEL * (car.slipstream ? 1.12 : 1);
  if (drive.brake) accel -= BRAKE;
  car.boosting = false;
  if (drive.boost && car.boost > 1 && car.speed > 60) {
    car.boosting = true;
    car.boost = clamp(car.boost - 34 * dt, 0, 100);
    accel += 340;
  }
  const maxSpeed = car.boosting ? topSpeed * 1.28 : topSpeed;
  car.speed += accel * dt;
  // Drag + wet grip: off-track scrubs speed hard.
  car.speed -= car.speed * (car.offTrack ? 0.9 : 0.22) * dt;
  car.speed = clamp(car.speed, -120, maxSpeed);
  car.x += Math.cos(car.heading) * car.speed * dt;
  car.y += Math.sin(car.heading) * car.speed * dt;
  // Spray behind fast cars on the wet road.
  if (Math.abs(car.speed) > 300 && race.frame % 2 === 0) {
    race.spray.push({
      x: car.x - Math.cos(car.heading) * 26,
      y: car.y - Math.sin(car.heading) * 26,
      vx: -Math.cos(car.heading) * 40 + (race.rng() - 0.5) * 60,
      vy: -Math.sin(car.heading) * 40 + (race.rng() - 0.5) * 60,
      life: 0.5,
    });
  }
  // Track progress: accumulate signed arc-length deltas, so crossing the
  // start line (or being staged anywhere) can never fake a lap.
  const prevIndex = car.sampleIndex;
  car.sampleIndex = nearestSampleIndex(circuit, car.x, car.y, prevIndex);
  const sample = circuit.samples[car.sampleIndex];
  car.lateral = lateralOffset(sample, car.x, car.y);
  car.offTrack = Math.abs(car.lateral) > TRACK_WIDTH / 2 + 6;
  let dS = sample.s - car.prevS;
  if (dS < -circuit.length / 2) dS += circuit.length;
  else if (dS > circuit.length / 2) dS -= circuit.length;
  car.distance += dS;
  car.prevS = sample.s;
  car.progress = ((car.distance % circuit.length) + circuit.length) % circuit.length;
  car.lap = Math.max(1, Math.floor(car.distance / circuit.length) + 1);
  if (car.distance >= TOTAL_LAPS * circuit.length && !car.finished) {
    car.finished = true;
    car.finishTime = race.time;
  }
  // Nitro pads: crossing one on the racing line tops up BOOST.
  for (const frac of [0.08, 0.3, 0.47, 0.66, 0.85]) {
    const padIndex = Math.floor(frac * circuit.count);
    const crossed =
      (prevIndex < padIndex && car.sampleIndex >= padIndex) ||
      (prevIndex > circuit.count - 40 && padIndex < 40 && car.sampleIndex >= padIndex);
    if (crossed && Math.abs(car.lateral) < TRACK_WIDTH / 2) {
      car.boost = clamp(car.boost + 38, 0, 100);
      if (car.isPlayer) {
        race.message = 'NITRO PAD +BOOST';
        race.messageTimer = 1.2;
      }
    }
  }
  // Corner name follows the player.
  if (car.isPlayer) race.corner = sample.corner;
  return { prevX, prevY };
}

function spawnSmoke(race, car) {
  if (race.smoke.length > 90) return;
  const back = 24;
  const side = car.drifting ? (car.heading > 0 ? 1 : -1) * 0 : 0;
  void side;
  race.smoke.push({
    x: car.x - Math.cos(car.heading) * back + (race.rng() - 0.5) * 14,
    y: car.y - Math.sin(car.heading) * back + (race.rng() - 0.5) * 14,
    r: 16 + race.rng() * 10,
    life: 0,
    maxLife: 0.9 + race.rng() * 0.5,
  });
}

/** Advance the whole race one fixed step. `input` is the player drive state. */
export function stepRace(race, input, dt) {
  race.frame += 1;
  if (race.state === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.state = 'racing';
      race.message = 'GO!';
      race.messageTimer = 0.8;
    }
    return;
  }
  if (race.state !== 'racing') return;
  race.time += dt;
  for (const car of race.cars) {
    if (car.finished) continue;
    const drive = car.isPlayer ? playerDrive(input) : aiDrive(race, car, dt);
    stepCar(race, car, drive, dt);
  }
  computeGaps(race);
  if (race.messageTimer > 0) race.messageTimer -= dt;
  // Age particles.
  for (const p of race.smoke) p.life += dt;
  race.smoke = race.smoke.filter((p) => p.life < p.maxLife);
  for (const p of race.spray) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  race.spray = race.spray.filter((p) => p.life > 0);
  if (race.spray.length > 160) race.spray.splice(0, race.spray.length - 160);
  // Player finished: race over once the player crosses the line.
  if (race.player.finished && race.state === 'racing') {
    race.state = 'finished';
    race.message = '';
  }
}

/** Start the countdown lights. */
export function startCountdown(race) {
  race.state = 'countdown';
  race.countdown = 2.4;
  race.time = 0;
}

/** Format a race time as M:SS.t */
export function formatTime(t) {
  if (t === null || t === undefined) return '--:--.-';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
