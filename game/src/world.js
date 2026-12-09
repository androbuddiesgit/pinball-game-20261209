// The game's rules and state, with no drawing and no browser in it: the balls, the
// flippers, the plunger, the score, the N-O-V-A letters, the combo multiplier, the
// ball save, multiball and the extra ball. step() advances one fixed step and returns
// what happened as bit flags, so the caller can play sounds without the world knowing
// about screens or audio. Nothing here allocates after createWorld returns.
import {
  BALL, BALLS_PER_GAME, BALL_SAVE_SECONDS, BOTH_LANES_BONUS, COMBO,
  EXTRA_BALL_AT, FLIPPER, LANE, NOVA_BONUS, PLUNGER, RAMP, ROLLOVER,
  SKILL_SHOT, SLING, SPINNER, STEP, SUBSTEPS,
} from './config.js';
import { buildTable } from './geometry.js';
import { createBall, createEvents, stepBall, stepFlipper } from './physics.js';

export const EVENT_BUMPER = 1;
export const EVENT_SLING = 2;
export const EVENT_ROLLOVER = 4;
export const EVENT_LANE = 8;
export const EVENT_RAMP = 16;
export const EVENT_SPINNER = 32;
export const EVENT_DRAIN = 64;
export const EVENT_OVER = 128;
export const EVENT_NOVA = 256;
export const EVENT_MULTIBALL = 512;
export const EVENT_SKILL = 1024;
export const EVENT_EXTRABALL = 2048;
export const EVENT_LAUNCH = 4096;
export const EVENT_FLIP = 8192;
export const EVENT_LANES_BONUS = 16384;

const DT = STEP / SUBSTEPS;

function makeFlipper(pivot, restAngle, activeAngle) {
  return { pivot, angle: restAngle, restAngle, activeAngle, omega: 0 };
}

export function createWorld(random) {
  const table = buildTable();
  const flippers = {
    left: makeFlipper(FLIPPER.leftPivot, FLIPPER.restAngle, FLIPPER.activeAngle),
    right: makeFlipper(FLIPPER.rightPivot, Math.PI - FLIPPER.restAngle, Math.PI - FLIPPER.activeAngle),
  };
  const events = createEvents();
  const state = {
    table,
    flippers,
    balls: [],
    phase: 'serve', // serve | play | over
    score: 0,
    best: 0,
    ballsLeft: BALLS_PER_GAME,
    ballNumber: 1,
    multiplier: 1,
    comboTimer: 0,
    ballSave: 0,
    plungerPower: 0,
    plungerHeld: false,
    skillArmed: false,
    autoLaunch: 0,
    extraBallAwarded: false,
    multiball: false,
    elapsed: 0,
    message: '',
    messageUntil: 0,
    rampLit: [0, 0],
    attract: false,
  };

  function say(text, seconds) {
    state.message = text;
    state.messageUntil = state.elapsed + seconds;
  }

  function serveBall(autoPower, grantSave) {
    const ball = createBall(BALL.restX, BALL.restY);
    ball.held = true; // parked on the plunger until launched
    state.balls.push(ball);
    const live = state.balls.some((b) => !b.held);
    if (!live) {
      // No ball in play: the parked ball is the game, wait for the launch.
      state.phase = 'serve';
      // The ball save is once per ball: a ball re-served by the save itself
      // gets no fresh save, or a quick drain would save it forever.
      if (grantSave !== false) state.ballSave = BALL_SAVE_SECONDS;
    }
    state.plungerPower = 0;
    state.plungerHeld = false;
    state.autoLaunch = autoPower === undefined ? 0 : 0.8;
    state.autoPower = autoPower === undefined ? 0 : autoPower;
  }

  function reset() {
    state.balls.length = 0;
    state.score = 0;
    state.ballsLeft = BALLS_PER_GAME;
    state.ballNumber = 1;
    state.multiplier = 1;
    state.comboTimer = 0;
    state.ballSave = 0;
    state.plungerPower = 0;
    state.skillArmed = false;
    state.extraBallAwarded = false;
    state.multiball = false;
    state.elapsed = 0;
    state.message = '';
    state.messageUntil = 0;
    state.rampLit = [0, 0];
    for (const rollover of table.rollovers) rollover.lit = false;
    for (const lane of table.lanes) lane.lit = false;
    for (const bumper of table.bumpers) bumper.flash = 0;
    table.spinner.angle = 0;
    table.spinner.spin = 0;
    serveBall();
  }

  function launch(power) {
    const ball = [...state.balls].reverse().find((b) => b.held);
    if (!ball) return 0;
    ball.held = false;
    // Straight up the lane: the dome over the lane is sloped, so a ball that reaches
    // it is thrown left into the playfield. A launch too weak to reach the dome
    // falls back to the plunger, and the world re-serves it.
    ball.vx = 0;
    ball.vy = -(PLUNGER.minSpeed + power * (PLUNGER.maxSpeed - PLUNGER.minSpeed));
    state.phase = 'play';
    state.plungerPower = 0;
    state.skillArmed = power >= PLUNGER.skillLow && power <= PLUNGER.skillHigh;
    return EVENT_LAUNCH;
  }

  function addScore(points) {
    state.score += points;
    if (!state.extraBallAwarded && state.score >= EXTRA_BALL_AT) {
      state.extraBallAwarded = true;
      state.ballsLeft += 1;
      say('EXTRA BALL!', 2.5);
      return EVENT_EXTRABALL;
    }
    return 0;
  }

  function comboHit(points) {
    if (state.comboTimer > 0) state.multiplier = Math.min(COMBO.maxMult, state.multiplier + 1);
    else state.multiplier = 1;
    state.comboTimer = COMBO.window;
    return addScore(points * state.multiplier);
  }

  function checkRollover(ball) {
    for (const rollover of table.rollovers) {
      if (rollover.lit) continue;
      const dx = ball.x - rollover.x;
      const dy = ball.y - rollover.y;
      const reach = ROLLOVER.radius + ball.r;
      if (dx * dx + dy * dy > reach * reach) continue;
      rollover.lit = true;
      let flags = EVENT_ROLLOVER | addScore(ROLLOVER.points);
      if (state.skillArmed) {
        state.skillArmed = false;
        flags |= EVENT_SKILL | addScore(SKILL_SHOT);
        say(`SKILL SHOT +${SKILL_SHOT}`, 2);
      }
      if (table.rollovers.every((r) => r.lit)) {
        flags |= EVENT_NOVA | addScore(NOVA_BONUS);
        say(`N-O-V-A! +${NOVA_BONUS}`, 2.5);
        for (const r of table.rollovers) r.lit = false;
        if (!state.multiball) {
          state.multiball = true;
          flags |= EVENT_MULTIBALL;
          say('MULTIBALL!', 2.5);
          serveBall(0.65, false);
        }
      }
      return flags;
    }
    return 0;
  }

  function checkLane(ball) {
    for (const lane of table.lanes) {
      if (lane.lit) continue;
      const dx = ball.x - lane.x;
      const dy = ball.y - lane.y;
      const reach = LANE.radius + ball.r;
      if (dx * dx + dy * dy > reach * reach) continue;
      lane.lit = true;
      let flags = EVENT_LANE | addScore(LANE.points);
      if (table.lanes.every((l) => l.lit)) {
        for (const l of table.lanes) l.lit = false;
        flags |= EVENT_LANES_BONUS | addScore(BOTH_LANES_BONUS);
        say(`BOTH LANES +${BOTH_LANES_BONUS}`, 2);
      }
      return flags;
    }
    return 0;
  }

  function onDrain(ballIndex) {
    state.balls.splice(ballIndex, 1);
    state.multiplier = 1;
    state.comboTimer = 0;
    state.skillArmed = false;
    const live = state.balls.some((b) => !b.held);
    if (live) return EVENT_DRAIN; // multiball: one ball down, play on
    if (state.balls.length > 0) {
      // A ball waits on the plunger: back to launching.
      state.phase = 'serve';
      state.ballSave = BALL_SAVE_SECONDS;
      return EVENT_DRAIN;
    }
    if (state.ballSave > 0) {
      say('BALL SAVED!', 2);
      serveBall(undefined, false);
      return EVENT_DRAIN;
    }
    state.ballsLeft -= 1;
    if (state.ballsLeft > 0) {
      state.ballNumber += 1;
      state.multiball = false;
      serveBall();
      return EVENT_DRAIN;
    }
    state.phase = 'over';
    return EVENT_DRAIN | EVENT_OVER;
  }

  /**
   * One fixed step. `input` is { left, right, plungerHeld, plungerReleased }.
   * In attract mode the table plays itself: points are not counted and a drained
   * ball is served again, so the title screen stays alive.
   */
  function step(dt, input, attract) {
    let flags = 0;
    state.elapsed += dt;
    if (state.comboTimer > 0) state.comboTimer -= dt;
    if (state.ballSave > 0 && state.phase === 'play') state.ballSave -= dt;
    if (state.message && state.elapsed > state.messageUntil) state.message = '';
    for (let i = 0; i < state.rampLit.length; i += 1) {
      if (state.rampLit[i] > 0) state.rampLit[i] -= dt;
    }
    for (const bumper of table.bumpers) {
      if (bumper.flash > 0) bumper.flash -= dt;
    }
    for (const sling of table.slings) {
      if (sling.flash > 0) sling.flash -= dt;
    }

    stepFlipper(flippers.left, dt, input.left);
    stepFlipper(flippers.right, dt, input.right);

    // The plunger works whenever a ball is parked on it — during a serve, and
    // during multiball while the second ball waits.
    const held = state.balls.some((b) => b.held);
    if (held) {
      if (input.plungerHeld) {
        state.plungerPower = Math.min(1, state.plungerPower + dt / PLUNGER.pullSeconds);
      } else if (input.plungerReleased) {
        flags |= launch(state.plungerPower);
      } else if (state.autoLaunch > 0) {
        state.autoLaunch -= dt;
        if (state.autoLaunch <= 0) flags |= launch(state.autoPower);
      }
    }
    if (state.phase === 'serve') return flags;
    if (state.phase !== 'play') return flags;

    for (let sub = 0; sub < SUBSTEPS; sub += 1) {
      for (let b = state.balls.length - 1; b >= 0; b -= 1) {
        const ball = state.balls[b];
        if (ball.held) continue; // parked on the plunger, not in play
        events.bumper = -1;
        events.sling = false;
        events.spinner = false;
        events.ramp = -1;
        events.drained = false;
        events.flipperHit = false;
        stepBall(ball, DT, table, flippers, events);
        if (events.flipperHit) {
          state.multiplier = 1;
          state.comboTimer = 0;
          flags |= EVENT_FLIP;
        }
        if (events.bumper >= 0) {
          // A pop bumper never kicks perfectly straight: a little random
          // deflection keeps the game from settling into one repeating loop.
          const angle = (random() - 0.5) * 0.3;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const vx = ball.vx;
          const vy = ball.vy;
          ball.vx = vx * cos - vy * sin;
          ball.vy = vx * sin + vy * cos;
          flags |= EVENT_BUMPER;
          if (!attract) flags |= comboHit(100);
        }
        if (events.sling) {
          flags |= EVENT_SLING;
          for (const sling of table.slings) sling.flash = SLING.flash;
          if (!attract) flags |= addScore(SLING.points);
        }
        if (events.spinner) {
          flags |= EVENT_SPINNER;
          if (!attract) flags |= addScore(SPINNER.points);
        }
        if (events.ramp >= 0) {
          state.rampLit[events.ramp] = 6;
          flags |= EVENT_RAMP;
          if (!attract) {
            flags |= comboHit(RAMP.points);
            say(`${table.ramps[events.ramp].name} +${RAMP.points * state.multiplier}`, 1.5);
          }
        }
        if (!attract) {
          flags |= checkRollover(ball);
          flags |= checkLane(ball);
        }
        if (events.drained) {
          if (attract) {
            state.balls.length = 0;
            serveBall(0.7);
            flags |= EVENT_DRAIN;
          } else {
            flags |= onDrain(b);
          }
          break;
        }
      }
      if (state.phase !== 'play') break;
    }
    // A ball that settles in the launch lane (a weak launch falling back, or one
    // that dropped in from the dome) parks back on the plunger instead of sitting
    // there stranded: the player launches again.
    for (const ball of state.balls) {
      if (ball.held) continue;
      const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
      if (ball.x > 598 && ball.y > 480 && speed < 150) {
        ball.held = true;
        ball.x = BALL.restX;
        ball.y = BALL.restY;
        ball.vx = 0;
        ball.vy = 0;
        state.plungerPower = 0;
        state.autoLaunch = 0;
        if (!state.balls.some((b) => !b.held)) {
          state.phase = 'serve';
          state.ballSave = BALL_SAVE_SECONDS;
        }
      }
    }
    // A ball that has not moved for two seconds is wedged somewhere the table
    // should not have let it be: nudge it free, the way a real table's ball
    // search shakes the playfield, rather than leaving it there forever.
    for (const ball of state.balls) {
      if (ball.held) continue;
      const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
      if (speed < 20) {
        ball.still += dt;
        if (ball.still > 2) {
          ball.still = 0;
          ball.vx = ball.x < 350 ? 160 : -160;
          ball.vy = -260;
        }
      } else {
        ball.still = 0;
      }
    }
    return flags;
  }

  reset();
  return { state, reset, step, launch };
}
