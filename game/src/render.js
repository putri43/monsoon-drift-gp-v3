// All canvas drawing for Monsoon Drift GP: wet neon road, floodlit scenery,
// headlight cones, big opaque drift smoke, 3x monsoon rain, and the HUD — top
// bar (the ONLY speed readout), position tower, bottom boost bar, live minimap.
import { clamp, mulberry32 } from './rng.js';
import { TRACK_WIDTH, NITRO_PADS } from './circuit.js';
import { kmh, raceOrder, racePosition, formatTime, TOTAL_LAPS } from './race.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const CAM_SCALE = 0.85;

const ROAD = '#232a3f';
const ROAD_EDGE = '#3d4a6b';
const GROUND_TOP = '#0a1024';
const GROUND_BOT = '#0d1a26';

/** Camera that keeps the pack centred with a 40px margin from every edge. */
export function coverCamera(packX, packY) {
  return { x: packX, y: 560, scale: CAM_SCALE };
}

function worldToScreen(cam, x, y) {
  return [(x - cam.x) * cam.scale + VIEW_W / 2, (y - cam.y) * cam.scale + VIEW_H / 2];
}

/** Draw the whole frame for a race state. `view` overrides the camera. */
export function renderFrame(ctx, race, scenery, view) {
  const cam = view || followCamera(race);
  const { samples, count } = race.circuit;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  drawGround(ctx, cam);
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);
  drawScenery(ctx, scenery, cam);
  drawRoad(ctx, race, samples, count);
  drawSmoke(ctx, race);
  drawSpray(ctx, race);
  drawCars(ctx, race);
  ctx.restore();
  drawRain(ctx, race.frame);
  drawHud(ctx, race, scenery);
}

function followCamera(race) {
  const p = race.player;
  return { x: p.x, y: p.y, scale: CAM_SCALE };
}

function drawGround(ctx, cam) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, GROUND_TOP);
  g.addColorStop(1, GROUND_BOT);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Subtle wet-ground speckle so no region is flat black void.
  const rng = mulberry32(4242);
  ctx.fillStyle = 'rgba(120,160,255,0.05)';
  for (let i = 0; i < 260; i += 1) {
    const x = rng() * VIEW_W;
    const y = rng() * VIEW_H;
    ctx.fillRect(x, y, 2, 2);
  }
  // Distant city glow along the top edge: the night skyline is never empty.
  const sky = ctx.createLinearGradient(0, 0, 0, 130);
  sky.addColorStop(0, 'rgba(90,60,160,0.35)');
  sky.addColorStop(1, 'rgba(90,60,160,0)');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, 130);
  ctx.fillStyle = 'rgba(255,190,80,0.5)';
  const rng2 = mulberry32(99);
  for (let i = 0; i < 46; i += 1) {
    const x = rng2() * VIEW_W;
    const h = 8 + rng2() * 26;
    ctx.fillRect(x, 44 - h, 5, h);
  }
}

function drawScenery(ctx, scenery, cam) {
  for (const item of scenery) {
    if (item.kind === 'lake') {
      ctx.fillStyle = '#0e2c4d';
      ctx.beginPath();
      ctx.ellipse(item.x, item.y, item.rx, item.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,200,255,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Neon reflections shimmering on the water.
      ctx.strokeStyle = 'rgba(255,80,180,0.55)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i += 1) {
        const y = item.y - 30 + i * 18;
        ctx.beginPath();
        ctx.moveTo(item.x - 90 + i * 12, y);
        ctx.lineTo(item.x + 60 - i * 8, y);
        ctx.stroke();
      }
      ctx.fillStyle = '#9fd8ff';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('LAKE MONSOON', item.x - 52, item.y + 4);
    } else if (item.kind === 'building') {
      ctx.fillStyle = '#141b30';
      ctx.fillRect(item.x, item.y, item.w, item.h);
      ctx.strokeStyle = '#2c3a5e';
      ctx.lineWidth = 2;
      ctx.strokeRect(item.x, item.y, item.w, item.h);
      for (const w of item.windows) {
        ctx.fillStyle = w.lit ? (w.warm ? '#ffd166' : '#9fd8ff') : '#0a0f1e';
        ctx.fillRect(item.x + w.dx, item.y + w.dy, 11, 9);
      }
      ctx.fillStyle = 'rgba(255,209,102,0.9)';
      ctx.fillRect(item.x + 4, item.y - 4, item.w - 8, 3);
    } else if (item.kind === 'tree') {
      ctx.fillStyle = '#0d2b1a';
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = item.hue > 0.5 ? '#1d5c33' : '#17502c';
      ctx.beginPath();
      ctx.arc(item.x - 3, item.y - 3, item.r * 0.62, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === 'tent') {
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.moveTo(item.x, item.y - 18);
      ctx.lineTo(item.x + 26, item.y + 12);
      ctx.lineTo(item.x - 26, item.y + 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(item.x - 26, item.y + 12, 52, 4);
    } else if (item.kind === 'grandstand') {
      ctx.fillStyle = '#1a2138';
      ctx.fillRect(item.x, item.y, item.w, item.h);
      ctx.fillStyle = '#28345a';
      for (let r = 0; r < item.rows; r += 1) {
        ctx.fillRect(item.x, item.y + 8 + r * ((item.h - 16) / item.rows), item.w, 3);
      }
      for (const d of item.dots || []) {
        ctx.fillStyle = d.c;
        ctx.fillRect(item.x + d.dx, item.y + d.dy, 4, 4);
      }
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('GRANDSTAND', item.x + 10, item.y - 8);
    } else if (item.kind === 'tower') {
      // Floodlight tower: pole + glowing head + a pool of light on the ground.
      const glow = ctx.createRadialGradient(item.x, item.y, 4, item.x, item.y, 190);
      glow.addColorStop(0, 'rgba(255,240,180,0.30)');
      glow.addColorStop(1, 'rgba(255,240,180,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(item.x, item.y, 190, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4a5878';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(item.x, item.y + 60);
      ctx.lineTo(item.x, item.y - 52);
      ctx.stroke();
      ctx.fillStyle = '#fff3c4';
      ctx.fillRect(item.x - 16, item.y - 60, 32, 12);
    }
  }
}

function roadPolygon(samples, count, offset) {
  const pts = [];
  for (let i = 0; i < count; i += 1) {
    const s = samples[i];
    pts.push([s.x + -Math.sin(s.heading) * offset, s.y + Math.cos(s.heading) * offset]);
  }
  return pts;
}

function tracePolygon(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function drawRoad(ctx, race, samples, count) {
  const half = TRACK_WIDTH / 2;
  // Asphalt body.
  tracePolygon(ctx, roadPolygon(samples, count, half));
  ctx.fillStyle = ROAD;
  ctx.fill();
  // Wet sheen: a lighter centre band.
  tracePolygon(ctx, roadPolygon(samples, count, half - 26));
  ctx.fillStyle = '#272f47';
  ctx.fill();
  // Neon edges: cyan inside, magenta outside.
  for (const [off, color] of [
    [half - 4, '#19e3ff'],
    [-half + 4, '#ff2e6d'],
  ]) {
    ctx.beginPath();
    for (let i = 0; i <= count; i += 1) {
      const s = samples[i % count];
      const x = s.x + -Math.sin(s.heading) * off;
      const y = s.y + Math.cos(s.heading) * off;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.globalAlpha = 0.9;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Centre dashes.
  ctx.strokeStyle = 'rgba(240,240,255,0.75)';
  ctx.lineWidth = 5;
  ctx.setLineDash([26, 34]);
  ctx.beginPath();
  for (let i = 0; i <= count; i += 1) {
    const s = samples[i % count];
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  // Chequered start line at s = 0.
  drawStartLine(ctx, samples[0]);
  // Cyan nitro pads across the racing line.
  for (const frac of NITRO_PADS) {
    const idx = Math.floor(frac * count);
    const s = samples[idx];
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.heading);
    ctx.fillStyle = 'rgba(25,227,255,0.85)';
    ctx.fillRect(-34, -half + 10, 68, half * 2 - 20);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NITRO', 0, 7);
    ctx.restore();
  }
  // Painted corner names + the big DRIFT +BOOST callout on the Nitro Straight
  // (kept clear of the staged pack at frac 0.10 and of the nitro pads).
  // Top-straight names are left to the corner banner: paint there hides
  // behind the top bar at race zoom.
  paintRoadText(ctx, samples, count, 0.17, 'DRIFT +BOOST', '#ffd166', 44);
  paintRoadText(ctx, samples, count, 0.22, 'TYPHOON LOOP', '#ffffff', 26);
  paintRoadText(ctx, samples, count, 0.9, 'MONSOON HAIRPIN', '#ffffff', 30);
}

function paintRoadText(ctx, samples, count, frac, text, color, size) {
  const s = samples[Math.floor(frac * count) % count];
  // Keep road paint readable: flip it upright when the heading points left.
  let rot = s.heading;
  if (Math.cos(rot) < 0) rot += Math.PI;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.font = `bold ${size}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(text, 0, size * 0.35);
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawStartLine(ctx, s) {
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.heading);
  const half = TRACK_WIDTH / 2;
  const cols = 8;
  const rows = 2;
  for (let c = 0; c < cols; c += 1) {
    for (let r = 0; r < rows; r += 1) {
      ctx.fillStyle = (c + r) % 2 === 0 ? '#f4f1de' : '#11141b';
      ctx.fillRect(-16 + r * 16, -half + c * (TRACK_WIDTH / cols), 16, TRACK_WIDTH / cols);
    }
  }
  ctx.restore();
}

function drawSmoke(ctx, race) {
  for (const p of race.smoke) {
    const t = p.life / p.maxLife;
    const r = p.r * (1 + t * 1.6);
    const alpha = 0.72 * (1 - t * 0.55);
    // Big opaque light-grey puffs: halo + dense core, readable at 128px.
    ctx.fillStyle = `rgba(200,200,200,${(alpha * 0.5).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(216,216,216,${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(235,235,235,${(alpha * 0.9).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(p.x - r * 0.15, p.y - r * 0.15, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSpray(ctx, race) {
  ctx.fillStyle = 'rgba(190,215,255,0.5)';
  for (const p of race.spray) {
    ctx.globalAlpha = clamp(p.life * 1.4, 0, 0.6);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawCars(ctx, race) {
  // Backmarkers first so the leaders paint on top.
  const order = [...race.cars].sort((a, b) => a.distance - b.distance);
  for (const car of order) drawCar(ctx, race, car);
}

function drawCar(ctx, race, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  // Headlight cone: a wedge of light ahead of the car on the wet road.
  const cone = ctx.createLinearGradient(0, 0, 150, 0);
  cone.addColorStop(0, 'rgba(255,244,190,0.34)');
  cone.addColorStop(1, 'rgba(255,244,190,0)');
  ctx.fillStyle = cone;
  ctx.rotate(car.heading);
  ctx.beginPath();
  ctx.moveTo(20, -8);
  ctx.lineTo(150, -52);
  ctx.lineTo(150, 52);
  ctx.lineTo(20, 8);
  ctx.closePath();
  ctx.fill();
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(2, 4, 26, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body: long nose, cabin, rear wing — a silhouette per car colour.
  ctx.fillStyle = car.dark;
  roundRect(ctx, -26, -13, 52, 26, 8);
  ctx.fill();
  ctx.fillStyle = car.color;
  roundRect(ctx, -24, -11, 48, 22, 7);
  ctx.fill();
  ctx.fillStyle = '#0e1626';
  roundRect(ctx, -6, -8, 16, 16, 4);
  ctx.fill();
  ctx.fillStyle = car.color;
  ctx.fillRect(20, -11, 5, 22); // nose stripe
  ctx.fillStyle = '#101826';
  ctx.fillRect(-26, -12, 6, 24); // rear wing
  // Boost flames from the exhausts.
  if (car.boosting) {
    ctx.fillStyle = '#ff9a1a';
    ctx.beginPath();
    ctx.moveTo(-26, -8);
    ctx.lineTo(-44 - ((race.frame % 5) * 1.2), 0);
    ctx.lineTo(-26, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe66d';
    ctx.beginPath();
    ctx.moveTo(-26, -4);
    ctx.lineTo(-36, 0);
    ctx.lineTo(-26, 4);
    ctx.closePath();
    ctx.fill();
  }
  // Brake lights.
  if (car.isPlayer && race.state === 'racing') {
    ctx.fillStyle = 'rgba(255,40,40,0.9)';
    ctx.fillRect(-27, -9, 3, 6);
    ctx.fillRect(-27, 3, 3, 6);
  }
  ctx.restore();
  // Name + number tag above the car, always inside the frame's play area.
  ctx.save();
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  const label = `${car.isPlayer ? 'YOU' : car.name} #${car.number}`;
  const w = ctx.measureText(label).width + 12;
  ctx.fillStyle = car.isPlayer ? 'rgba(10,40,60,0.92)' : 'rgba(8,10,22,0.85)';
  roundRect(ctx, car.x - w / 2, car.y - 46, w, 20, 5);
  ctx.fill();
  ctx.strokeStyle = car.color;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = car.isPlayer ? '#19e3ff' : '#ffffff';
  ctx.fillText(label, car.x, car.y - 32);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Monsoon rain: 3x denser than a drizzle — long diagonal streaks + splash rings. */
function drawRain(ctx, frame) {
  const rng = mulberry32(777 + frame * 131);
  ctx.strokeStyle = 'rgba(165,195,255,0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i < 430; i += 1) {
    const x = rng() * (VIEW_W + 120) - 60;
    const y = rng() * (VIEW_H + 60) - 30;
    const len = 20 + rng() * 16;
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * 0.42, y + len);
  }
  ctx.stroke();
  // Splash rings where the rain hits the wet asphalt.
  const rng2 = mulberry32(31337 + frame * 57);
  ctx.strokeStyle = 'rgba(190,215,255,0.4)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 70; i += 1) {
    const x = rng2() * VIEW_W;
    const y = rng2() * VIEW_H;
    const r = 2 + rng2() * 6;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.4, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawHud(ctx, race, scenery) {
  const player = race.player;
  const pos = racePosition(race, player);
  const order = raceOrder(race);
  // ---- Top bar: title, lap, position, time, and the ONLY speed readout. ----
  ctx.fillStyle = 'rgba(6,10,22,0.88)';
  ctx.fillRect(0, 0, VIEW_W, 56);
  ctx.fillStyle = '#19e3ff';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('MONSOON DRIFT GP', 18, 36);
  ctx.fillStyle = '#8fa3c8';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('MONSOON CIRCUIT  •  NIGHT MONSOON', 18, 52);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 560, 32);
  ctx.fillStyle = pos === 1 ? '#ffd166' : '#19e3ff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(`POS ${pos}/6`, 680, 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(`TIME ${formatTime(race.time)}`, 820, 32);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`${kmh(player.speed)}`, 1150, 38);
  ctx.fillStyle = '#8fa3c8';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('km/h', 1210, 36);
  // ---- Position tower (left, under the top bar), like the 3D leaders do. ----
  const towerX = 14;
  const towerY = 70;
  ctx.fillStyle = 'rgba(6,10,22,0.82)';
  roundRect(ctx, towerX, towerY, 208, 196, 8);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('POSITIONS', towerX + 12, towerY + 24);
  order.forEach((car, i) => {
    const y = towerY + 52 + i * 24;
    const isYou = car.isPlayer;
    if (isYou) {
      ctx.fillStyle = 'rgba(25,227,255,0.22)';
      ctx.fillRect(towerX + 6, y - 16, 196, 22);
    }
    ctx.fillStyle = isYou ? '#19e3ff' : '#ffffff';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`P${i + 1}`, towerX + 12, y);
    ctx.fillText(`${isYou ? 'YOU' : car.name} #${car.number}`, towerX + 48, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#8fa3c8';
    ctx.fillText(i === 0 ? 'LEADER' : `+${car.gap.toFixed(1)}s`, towerX + 196, y);
    ctx.textAlign = 'left';
  });
  // ---- Corner banner under the top bar. ----
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(6,10,22,0.7)';
  const banner = `◆ ${race.corner} ◆`;
  const bw = ctx.measureText(banner).width + 36;
  roundRect(ctx, VIEW_W / 2 - bw / 2, 64, bw, 30, 6);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText(banner, VIEW_W / 2, 84);
  // ---- Minimap (bottom right, above the bottom bar). ----
  drawMinimap(ctx, race);
  // ---- Bottom bar: DRIFT CHARGE meter + tip. No speed here (top bar only). ----
  ctx.fillStyle = 'rgba(6,10,22,0.88)';
  ctx.fillRect(0, VIEW_H - 48, VIEW_W, 48);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('DRIFT CHARGE', 18, VIEW_H - 18);
  const barX = 150;
  const barW = 320;
  ctx.fillStyle = '#141b30';
  roundRect(ctx, barX, VIEW_H - 34, barW, 20, 6);
  ctx.fill();
  const fill = clamp(player.boost / 100, 0, 1);
  const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
  grad.addColorStop(0, '#19e3ff');
  grad.addColorStop(1, '#ff9a1a');
  ctx.fillStyle = grad;
  if (fill > 0.01) {
    roundRect(ctx, barX, VIEW_H - 34, Math.max(10, barW * fill), 20, 6);
    ctx.fill();
  }
  ctx.fillStyle = player.boosting ? '#ff9a1a' : '#ffffff';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(player.boosting ? `BOOST ${Math.round(player.boost)} — BURNING` : `BOOST ${Math.round(player.boost)}`, barX + barW + 14, VIEW_H - 18);
  ctx.fillStyle = '#8fa3c8';
  ctx.font = '14px sans-serif';
  ctx.fillText('Slide through wet corners to charge • Cyan pads top up • Hold SHIFT to spend', 700, VIEW_H - 18);
  // ---- Transient message (NITRO PAD / GO!). ----
  if (race.messageTimer > 0 && race.message) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(race.message, VIEW_W / 2, 150);
  }
  // ---- Countdown / title / finish overlays. ----
  if (race.state === 'countdown') {
    const n = Math.ceil(race.countdown);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(6,10,22,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = '#ff2e4d';
    ctx.font = 'bold 110px sans-serif';
    ctx.fillText(String(n), VIEW_W / 2, VIEW_H / 2 + 40);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('LIGHTS OUT — HOLD ON IN THE RAIN', VIEW_W / 2, VIEW_H / 2 + 90);
  }
  if (race.state === 'title') drawTitle(ctx);
  if (race.state === 'finished') drawFinish(ctx, race, order);
}

function drawMinimap(ctx, race) {
  const { samples, count } = race.circuit;
  const boxX = VIEW_W - 218;
  const boxY = VIEW_H - 196;
  const boxW = 204;
  const boxH = 132;
  ctx.fillStyle = 'rgba(6,10,22,0.82)';
  roundRect(ctx, boxX, boxY, boxW, boxH, 8);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('MONSOON CIRCUIT', boxX + 10, boxY + 16);
  const minX = 150;
  const maxX = 1650;
  const minY = 120;
  const maxY = 880;
  const sx = (x) => boxX + 14 + ((x - minX) / (maxX - minX)) * (boxW - 28);
  const sy = (y) => boxY + 26 + ((y - minY) / (maxY - minY)) * (boxH - 38);
  ctx.strokeStyle = '#3d4a6b';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let i = 0; i <= count; i += 6) {
    const s = samples[i % count];
    if (i === 0) ctx.moveTo(sx(s.x), sy(s.y));
    else ctx.lineTo(sx(s.x), sy(s.y));
  }
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = '#19e3ff';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(sx(car.x), sy(car.y), car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#060a16';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

function drawTitle(ctx) {
  ctx.fillStyle = 'rgba(4,7,16,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#19e3ff';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('MONSOON DRIFT GP', VIEW_W / 2, 250);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('THREE LAPS • SIX CARS • ONE FLOODLIT NIGHT IN THE MONSOON', VIEW_W / 2, 292);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px sans-serif';
  ctx.fillText('Slide through wet corners to charge BOOST — cyan nitro pads top it up,', VIEW_W / 2, 350);
  ctx.fillText('hold SHIFT to burn it as fire on the straights. Slipstream your rivals.', VIEW_W / 2, 378);
  ctx.fillStyle = '#19e3ff';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('PRESS ENTER TO RACE', VIEW_W / 2, 448);
  ctx.fillStyle = '#8fa3c8';
  ctx.font = '17px sans-serif';
  ctx.fillText('Arrows / WASD drive  •  SHIFT boost  •  P pause  •  R restart', VIEW_W / 2, 492);
}

function drawFinish(ctx, race, order) {
  ctx.fillStyle = 'rgba(4,7,16,0.78)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const playerPos = racePosition(race, race.player);
  ctx.textAlign = 'center';
  ctx.fillStyle = playerPos === 1 ? '#ffd166' : '#ffffff';
  ctx.font = 'bold 52px sans-serif';
  ctx.fillText(playerPos === 1 ? 'YOU WIN — 1st IN THE MONSOON' : `FINISHED ${playerPos}/6`, VIEW_W / 2, 170);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('MONSOON CIRCUIT — FINAL RESULTS', VIEW_W / 2, 210);
  const x0 = VIEW_W / 2 - 260;
  order.forEach((car, i) => {
    const y = 260 + i * 40;
    if (car.isPlayer) {
      ctx.fillStyle = 'rgba(25,227,255,0.18)';
      ctx.fillRect(x0 - 16, y - 26, 552, 34);
    }
    ctx.fillStyle = i === 0 ? '#ffd166' : '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}.`, x0, y);
    ctx.fillStyle = car.color;
    ctx.fillText(`${car.isPlayer ? 'YOU' : car.name} #${car.number}`, x0 + 46, y);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'right';
    ctx.fillText(formatTime(car.finishTime ?? race.time), x0 + 520, y);
  });
  ctx.fillStyle = '#8fa3c8';
  ctx.font = '17px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Press R to race again', VIEW_W / 2, 540);
}
