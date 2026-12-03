// The MONSOON CIRCUIT: a closed street loop sampled from Catmull-Rom control
// points, resampled to even arc-length steps so every car can measure its race
// progress in metres along the same line. The loop is compact (about 1500 x 500
// world units) so at race zoom both straights and the infield fit in one frame.
import { clamp, wrapIndex } from './rng.js';

export const TRACK_WIDTH = 200;
export const LAP_METRES = 5200;

/** Control points of the closed loop, clockwise, y grows downwards. */
export const CONTROL_POINTS = [
  [300, 625], // start/finish on the Nitro Straight (bottom)
  [700, 640],
  [1150, 632],
  [1480, 596],
  [1610, 430], // Typhoon Loop, right side
  [1560, 235],
  [1240, 158], // Neon Mile, top straight
  [820, 150],
  [470, 178], // Flood S, top left
  [255, 300],
  [185, 455], // Monsoon Hairpin, left side
  [205, 545],
];

const SUBDIVISIONS = 28;

/** Catmull-Rom point for segment p0..p3 at parameter t. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x =
    0.5 *
    (2 * p1[0] +
      (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y =
    0.5 *
    (2 * p1[1] +
      (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

/** Raw dense samples along the closed spline, before arc-length resampling. */
function denseSamples() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[wrapIndex(i - 1, n)];
    const p1 = pts[i];
    const p2 = pts[wrapIndex(i + 1, n)];
    const p3 = pts[wrapIndex(i + 2, n)];
    for (let k = 0; k < SUBDIVISIONS; k += 1) {
      out.push(catmullRom(p0, p1, p2, p3, k / SUBDIVISIONS));
    }
  }
  return out;
}

/**
 * Build the race line: evenly spaced samples with position, heading, cumulative
 * distance, curvature and a named-corner label. Returns { samples, length }.
 */
export function buildCircuit() {
  const dense = denseSamples();
  // Cumulative distance along the dense polyline.
  const cum = [0];
  for (let i = 1; i <= dense.length; i += 1) {
    const a = dense[i - 1];
    const b = dense[i % dense.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[dense.length];
  const step = 8;
  const count = Math.max(64, Math.round(total / step));
  const samples = [];
  let seg = 0;
  for (let i = 0; i < count; i += 1) {
    const target = (i / count) * total;
    while (seg < dense.length - 1 && cum[seg + 1] < target) seg += 1;
    const a = dense[seg];
    const b = dense[(seg + 1) % dense.length];
    const span = Math.max(1e-6, cum[seg + 1] - cum[seg]);
    const t = clamp((target - cum[seg]) / span, 0, 1);
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    const ahead = samples.length > 0 ? samples[samples.length - 1] : null;
    const heading = ahead
      ? Math.atan2(y - ahead.y, x - ahead.x)
      : Math.atan2(b[1] - a[1], b[0] - a[0]);
    samples.push({ x, y, heading, s: target, index: i });
  }
  // Smooth headings and measure curvature (turn per metre) for AI braking.
  for (let i = 0; i < count; i += 1) {
    const prev = samples[wrapIndex(i - 1, count)];
    const next = samples[wrapIndex(i + 1, count)];
    const cur = samples[i];
    cur.heading = Math.atan2(next.y - prev.y, next.x - prev.x);
  }
  for (let i = 0; i < count; i += 1) {
    const ahead = samples[wrapIndex(i + 12, count)];
    const cur = samples[i];
    let d = ahead.heading - cur.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    cur.curve = Math.abs(d) / 12;
  }
  for (const s of samples) s.corner = cornerNameAt(s.s / total);
  return { samples, length: total, count };
}

/** Named corner / straight for a lap fraction 0..1. */
export function cornerNameAt(frac) {
  if (frac < 0.2 || frac >= 0.92) return 'NITRO STRAIGHT';
  if (frac < 0.36) return 'TYPHOON LOOP';
  if (frac < 0.58) return 'NEON MILE';
  if (frac < 0.74) return 'FLOOD S';
  return 'MONSOON HAIRPIN';
}

/** Cyan nitro pads: lap fractions where the racing line crosses a boost pad. */
export const NITRO_PADS = [0.08, 0.3, 0.47, 0.66, 0.85];

/** World point + heading at lap fraction f (0..1), from a built circuit. */
export function pointAtFraction(circuit, f) {
  const idx = Math.floor(((f % 1) + 1) % 1 * circuit.count) % circuit.count;
  return circuit.samples[idx];
}

/**
 * Nearest sample index to (x, y), searching a window around a hint index so the
 * search stays cheap and never jumps across the loop.
 */
export function nearestSampleIndex(circuit, x, y, hint) {
  const { samples, count } = circuit;
  let best = hint;
  let bestD = Infinity;
  for (let k = -48; k <= 48; k += 1) {
    const i = wrapIndex(hint + k, count);
    const s = samples[i];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  // If the hint was stale (teleport / staging), fall back to a full scan.
  if (bestD > 120 * 120) {
    for (let i = 0; i < count; i += 1) {
      const s = samples[i];
      const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return best;
}

/** Distance from a point to the centreline sample (signed lateral offset). */
export function lateralOffset(sample, x, y) {
  const nx = -Math.sin(sample.heading);
  const ny = Math.cos(sample.heading);
  return (x - sample.x) * nx + (y - sample.y) * ny;
}
