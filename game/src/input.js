// Keyboard and pointer input. Flippers and the plunger are held states (down as long
// as the key or pointer is down); start, pause and mute are one-shot actions, queued
// as bit flags and taken once by the loop, so a press between two frames is never
// lost and never counted twice. `toField` maps a client point to field coordinates
// (the renderer's view transform); without it, pointer halves drive the flippers.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const LEFT_KEYS = new Set(['KeyZ', 'ArrowLeft']);
const RIGHT_KEYS = new Set(['Slash', 'ArrowRight']);
const CONFIRM_KEYS = new Set(['Enter']);
const PLUNGER_KEYS = new Set(['Space']);
const PAUSE_KEYS = new Set(['KeyP', 'Escape']);
const MUTE_KEYS = new Set(['KeyM']);

export function createInput(target, toField) {
  let left = false;
  let right = false;
  let plunger = false;
  let plungerReleased = false;
  let actions = 0;
  // Which pointer is holding which control, so two fingers can work both flippers.
  const pointers = new Map();

  function press(code) {
    if (LEFT_KEYS.has(code)) left = true;
    else if (RIGHT_KEYS.has(code)) right = true;
    else if (PLUNGER_KEYS.has(code)) {
      if (!plunger) plunger = true;
      actions |= ACTION_CONFIRM;
    } else if (CONFIRM_KEYS.has(code)) actions |= ACTION_CONFIRM;
    else if (PAUSE_KEYS.has(code)) actions |= ACTION_PAUSE;
    else if (MUTE_KEYS.has(code)) actions |= ACTION_MUTE;
    else return false;
    return true;
  }

  function release(code) {
    if (LEFT_KEYS.has(code)) left = false;
    else if (RIGHT_KEYS.has(code)) right = false;
    else if (PLUNGER_KEYS.has(code)) {
      if (plunger) {
        plunger = false;
        plungerReleased = true;
      }
    }
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      // Held keys keep their state from the first press; just stop the page scrolling.
      if (LEFT_KEYS.has(event.code) || RIGHT_KEYS.has(event.code) || PLUNGER_KEYS.has(event.code)) {
        event.preventDefault();
      }
      return;
    }
    if (press(event.code)) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => release(event.code));
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    if (plunger) {
      plunger = false;
      plungerReleased = true;
    }
  });

  // Pointer zones, in field coordinates: the launch lane (x > 590, lower half) is
  // the plunger, the table's left half the left flipper, its right half the right
  // flipper, and the score panel is a confirm tap.
  function zone(clientX, clientY) {
    if (!toField) return clientX < window.innerWidth / 2 ? 'left' : 'right';
    const p = toField(clientX, clientY);
    if (!p) return 'confirm';
    if (p.x > 590 && p.y > 480) return 'plunger';
    if (p.x < 355 && p.x > 0 && p.y < 720) return 'left';
    if (p.x >= 355 && p.x < 660) return 'right';
    return 'confirm';
  }

  function pointerDown(event) {
    const z = zone(event.clientX, event.clientY);
    pointers.set(event.pointerId, z);
    if (z === 'left') left = true;
    else if (z === 'right') right = true;
    else if (z === 'plunger') plunger = true;
    else actions |= ACTION_CONFIRM;
    event.preventDefault();
  }

  function pointerUp(event) {
    const z = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    if (z === 'left') left = [...pointers.values()].includes('left');
    else if (z === 'right') right = [...pointers.values()].includes('right');
    else if (z === 'plunger') {
      plunger = [...pointers.values()].includes('plunger');
      if (!plunger) plungerReleased = true;
    }
  }

  target.addEventListener('pointerdown', pointerDown);
  target.addEventListener('pointerup', pointerUp);
  target.addEventListener('pointercancel', pointerUp);

  return {
    leftHeld() {
      return left;
    },
    rightHeld() {
      return right;
    },
    plungerHeld() {
      return plunger;
    },
    /** True once when the plunger was released since the last call. */
    takePlungerReleased() {
      const taken = plungerReleased;
      plungerReleased = false;
      return taken;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
