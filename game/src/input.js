// Keyboard and pointer input. Held keys give a steering direction; one-shot presses
// (confirm, pause, pass, shoot) are queued as bit flags and taken once by the loop,
// so a press between two frames is never lost and never counted twice. Shift held
// charges a shot; released, it shoots. 1/2/3 aim a penalty.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_PASS = 4;
export const ACTION_SHOOT_START = 8;
export const ACTION_SHOOT_END = 16;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const CONFIRM = new Set(['Space', 'Enter']);
const PASS = new Set(['Space']);
const SHOOT = new Set(['ShiftLeft', 'ShiftRight']);
const SPRINT = new Set(['ControlLeft', 'ControlRight']);
const PAUSE = new Set(['KeyP']);
const PENALTY = new Set(['Digit1', 'Digit2', 'Digit3', 'Digit4']);

export function createInput(canvas) {
  const held = new Set();
  let queued = 0;
  let penaltyAim = null;
  let shootHeld = false;

  function onKeyDown(event) {
    if (event.repeat) return;
    held.add(event.code);
    if (CONFIRM.has(event.code)) queued |= ACTION_CONFIRM;
    if (PASS.has(event.code)) queued |= ACTION_PASS;
    if (SHOOT.has(event.code)) {
      shootHeld = true;
      queued |= ACTION_SHOOT_START;
    }
    if (PAUSE.has(event.code)) queued |= ACTION_PAUSE;
    if (PENALTY.has(event.code)) penaltyAim = Number(event.code.slice(-1)) - 2;
  }

  function onKeyUp(event) {
    held.delete(event.code);
    if (SHOOT.has(event.code)) {
      shootHeld = false;
      queued |= ACTION_SHOOT_END;
    }
  }

  function onPointerDown(event) {
    queued |= ACTION_CONFIRM;
    if (event.button === 0) queued |= ACTION_PASS;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);

  function direction() {
    let dx = 0, dy = 0;
    for (const code of held) {
      if (LEFT.has(code)) dx -= 1;
      if (RIGHT.has(code)) dx += 1;
      if (UP.has(code)) dy -= 1;
      if (DOWN.has(code)) dy += 1;
    }
    if (dx !== 0 && dy !== 0) { dx *= 0.7071; dy *= 0.7071; }
    return { dx, dy };
  }

  function takeActions() {
    const actions = queued;
    queued = 0;
    const pen = penaltyAim;
    penaltyAim = null;
    const sprint = [...held].some(c => SPRINT.has(c));
    return { actions, penaltyAim: pen, sprint, shootHeld };
  }

  return { direction, takeActions };
}
