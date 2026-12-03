// Keyboard input for Monsoon Drift GP: arrows/WASD drive, Shift spends boost,
// Enter starts, P pauses, R restarts. One small module, one clear job.
export function createInput() {
  const keys = new Set();
  const input = {
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
    pressed: new Set(),
  };
  function sync() {
    input.up = keys.has('ArrowUp') || keys.has('KeyW');
    input.down = keys.has('ArrowDown') || keys.has('KeyS');
    input.left = keys.has('ArrowLeft') || keys.has('KeyA');
    input.right = keys.has('ArrowRight') || keys.has('KeyD');
    input.boost = keys.has('ShiftLeft') || keys.has('ShiftRight');
  }
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (!e.repeat) input.pressed.add(e.code);
    keys.add(e.code);
    sync();
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    sync();
  });
  window.addEventListener('blur', () => {
    keys.clear();
    sync();
  });
  /** True once for a key pressed since the last frame; call after reading. */
  input.wasPressed = (code) => input.pressed.has(code);
  input.clearPressed = () => input.pressed.clear();
  return input;
}
