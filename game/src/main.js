// Monsoon Drift GP — entry point. Boots the canvas, stages a screenshot scene
// from ?shot= when asked (deterministic, one frozen frame), otherwise runs the
// live game: title screen, countdown, three laps in the monsoon, results.
import { createRace, resetRace, startCountdown, stepRace, STEP } from './race.js';
import { buildScenery } from './scenery.js';
import { renderFrame, VIEW_W, VIEW_H } from './render.js';
import { createInput } from './input.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || '7') || 7;

const input = createInput();
let race;
let scenery;
let frozenCamera = null;

if (shotName) {
  // Screenshot mode: stage the scene, render exactly one frame, freeze.
  const staged = stageShot(shotName, seed);
  race = staged.race;
  frozenCamera = staged.camera;
  scenery = buildScenery(race.circuit, seed);
  renderFrame(ctx, race, scenery, frozenCamera);
  document.title = `Monsoon Drift GP — ${shotName}`;
} else {
  race = createRace(seed);
  scenery = buildScenery(race.circuit, seed);
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (input.wasPressed('Enter')) {
      if (race.state === 'title') startCountdown(race);
    }
    if (input.wasPressed('KeyR')) resetRace(race);
    if (input.wasPressed('KeyP') && race.state === 'racing') race.state = 'paused';
    else if (input.wasPressed('KeyP') && race.state === 'paused') race.state = 'racing';
    input.clearPressed();
    if (race.state === 'racing' || race.state === 'countdown') {
      acc += dt;
      while (acc >= STEP) {
        stepRace(race, input, STEP);
        acc -= STEP;
      }
    } else if (race.state === 'title' || race.state === 'finished') {
      // Keep the rain falling behind the overlays.
      race.frame += 1;
    }
    renderFrame(ctx, race, scenery, null);
  }
  requestAnimationFrame(frame);
}
