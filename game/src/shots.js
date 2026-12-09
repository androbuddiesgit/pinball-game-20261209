// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, driven by an autopilot
// (charge the plunger, then flip a flipper when a falling ball is over it), so the
// frame is what a short game really looks like and the same seed always gives the
// same frame. The play pilot flips in time and keeps the ball alive; the end pilot
// flips late, so it drains all three balls, as a hurried player does.
import { STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createRandom } from './random.js';
import { flipperTip } from './physics.js';

const START_SECONDS = 4;
const PLAY_SECONDS = 24;
const END_LIMIT_SECONDS = 600;

/** How far above the flipper, in px, the pilot starts its swing (play vs end). */
const FLIP_PLAY_Y = 560;
const FLIP_END_Y = 662;

/** Seconds of plunger charge before the pilot lets go (0.77 power: the skill zone). */
const CHARGE_SECONDS = 0.85;

/** The autopilot, for the title screen's attract mode as well as the shots. */
export function createPilot(flipY, seed) {
  return makePilot(flipY, createRandom(seed), -50);
}

/** The end-shot pilot: it launches each ball but never flips — the ball comes down
 * on its own, as a player who has put the controller down would. */
export function createEndPilot(flipY, seed) {
  return makePilot(flipY, createRandom(seed), 600, false);
}

function makePilot(flipY, random, minVy, flip) {
  let charging = false;
  let chargeTime = 0;
  let flipHold = 0;
  let jitter = 0;

  return function pilot(state) {
    const input = { left: false, right: false, plungerHeld: false, plungerReleased: false };
    if (state.phase === 'serve') {
      if (!charging) {
        charging = true;
        chargeTime = 0;
      }
      chargeTime += STEP;
      if (chargeTime >= CHARGE_SECONDS) {
        charging = false;
        input.plungerReleased = true;
        jitter = random() * 0.1;
      } else {
        input.plungerHeld = true;
      }
      return input;
    }
    charging = false;
    if (flipHold > 0) {
      flipHold -= STEP;
      input.left = true;
      input.right = true;
      return input;
    }
    if (flip === false) return input;
    for (const ball of state.balls) {
      if (ball.held) continue;
      // Flip as soon as a ball is over a flipper — close to its segment and past
      // its pivot, where the swing can catch it — and falling or resting on it,
      // which a ball cradled on the flipper does (vy near zero, not positive).
      // Waiting for the tip lets the ball roll off into the drain.
      for (const side of ['left', 'right']) {
        const flipper = state.flippers[side];
        const tip = flipperTip(flipper);
        const dx = tip.x - flipper.pivot.x;
        const dy = tip.y - flipper.pivot.y;
        const len2 = dx * dx + dy * dy;
        const t = Math.max(0, Math.min(1, ((ball.x - flipper.pivot.x) * dx + (ball.y - flipper.pivot.y) * dy) / len2));
        const cx = flipper.pivot.x + dx * t;
        const cy = flipper.pivot.y + dy * t;
        const dist = Math.hypot(ball.x - cx, ball.y - cy);
        const pastPivot = side === 'left' ? ball.x > flipper.pivot.x + 4 : ball.x < flipper.pivot.x - 4;
        if (dist < 34 && pastPivot && ball.y > flipY + jitter && ball.vy > minVy) {
          if (side === 'left') input.left = true;
          else input.right = true;
          flipHold = 0.12;
          return input;
        }
      }
    }
    return input;
  };
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world, seed) {
  const random = createRandom(seed);
  world.reset();
  if (name !== 'play' && name !== 'end') {
    // Title: let the table play itself behind the panel for a few seconds.
    const pilot = makePilot(FLIP_PLAY_Y, random);
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, pilot(world.state), true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  const flipY = name === 'end' ? FLIP_END_Y : FLIP_PLAY_Y;
  const pilot = name === 'end' ? createEndPilot(flipY, seed) : makePilot(flipY, random);
  for (let index = 0; index < limit / STEP; index += 1) {
    if (world.step(STEP, pilot(world.state), false) & EVENT_OVER) break;
    // The play scene wants an action frame: stop as soon as a live ball is up
    // the table with points on the board, instead of at a fixed second that
    // might catch the ball parked on the plunger between balls.
    if (name === 'play' && index % 60 === 0 && index > 0) {
      const ball = world.state.balls.find((b) => !b.held);
      if (ball && ball.y < 480 && world.state.score > 0) break;
    }
  }
  const over = world.state.phase === 'over';
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
