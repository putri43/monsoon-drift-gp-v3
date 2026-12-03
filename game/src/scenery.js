// Infield and outfield scenery for the Monsoon Circuit: grandstands, floodlight
// towers, lit buildings, trees and a lake, all placed by seeded RNG and kept
// clear of the road so the frame stays dense with no dark void anywhere.
import { mulberry32, range } from './rng.js';
import { TRACK_WIDTH, nearestSampleIndex, lateralOffset } from './circuit.js';

/** Is a world point clear of the road (and its shoulder)? */
function clearOfRoad(circuit, x, y, margin) {
  const idx = nearestSampleIndex(circuit, x, y, 0);
  const s = circuit.samples[idx];
  const d = Math.hypot(s.x - x, s.y - y);
  void lateralOffset;
  return d > TRACK_WIDTH / 2 + margin;
}

/**
 * Build the scenery list once per seed. Items carry a kind and the numbers their
 * drawing needs; render.js draws them. Kinds: grandstand, tower, building, tree,
 * lake, tent.
 */
export function buildScenery(circuit, seed) {
  const rng = mulberry32(seed * 31 + 7);
  const items = [];
  // Grandstand: a long crowd bank hugging the inside of the Nitro Straight.
  items.push({ kind: 'grandstand', x: 560, y: 470, w: 620, h: 74, rows: 5 });
  // Second, smaller stand on the outside of the Nitro Straight (south side).
  items.push({ kind: 'grandstand', x: 900, y: 760, w: 520, h: 60, rows: 4 });
  // Floodlight towers: four corners of the infield, tall poles with glow heads.
  items.push({ kind: 'tower', x: 420, y: 300 });
  items.push({ kind: 'tower', x: 1380, y: 290 });
  items.push({ kind: 'tower', x: 420, y: 520 });
  items.push({ kind: 'tower', x: 1380, y: 540 });
  // Lake with neon reflections, right side of the infield.
  items.push({ kind: 'lake', x: 1150, y: 400, rx: 150, ry: 62 });
  // Lit buildings: a small paddock block, top infield.
  const blocks = [
    [640, 260, 120, 70],
    [800, 250, 90, 60],
    [950, 265, 130, 64],
    [330, 380, 84, 56],
    [1420, 430, 96, 62],
    [520, 800, 150, 70],
    [1150, 800, 130, 64],
  ];
  for (const [x, y, w, h] of blocks) {
    const windows = [];
    const cols = Math.floor(w / 22);
    const rows = Math.floor(h / 20);
    for (let c = 0; c < cols; c += 1) {
      for (let r = 0; r < rows; r += 1) {
        windows.push({ dx: 10 + c * 22, dy: 9 + r * 20, lit: rng() < 0.72, warm: rng() < 0.6 });
      }
    }
    items.push({ kind: 'building', x, y, w, h, windows });
  }
  // Fan-zone tents near the start line, outside the track.
  items.push({ kind: 'tent', x: 250, y: 760, color: '#ff2e6d' });
  items.push({ kind: 'tent', x: 340, y: 780, color: '#19e3ff' });
  items.push({ kind: 'tent', x: 1420, y: 780, color: '#ffb02e' });
  // Trees: scattered, seeded, kept clear of the road and the lake.
  let placed = 0;
  let tries = 0;
  while (placed < 46 && tries < 400) {
    tries += 1;
    const x = range(rng, 120, 1680);
    const y = range(rng, 90, 860);
    if (!clearOfRoad(circuit, x, y, 42)) continue;
    if (Math.hypot(x - 1150, (y - 400) * 2.2) < 180) continue;
    if (x > 520 && x < 1220 && y > 430 && y < 560) continue; // keep the stand clear
    items.push({ kind: 'tree', x, y, r: 13 + rng() * 12, hue: rng() });
    placed += 1;
  }
  // Crowd dots for the grandstands, seeded per stand.
  for (const item of items) {
    if (item.kind !== 'grandstand') continue;
    const dots = [];
    for (let i = 0; i < item.rows * 34; i += 1) {
      dots.push({
        dx: 8 + rng() * (item.w - 16),
        dy: 8 + rng() * (item.h - 16),
        c: ['#ffd166', '#ff5d8f', '#7ef0ff', '#f4f1de', '#9bff7e'][Math.floor(rng() * 5)],
      });
    }
    item.dots = dots;
  }
  return items;
}
