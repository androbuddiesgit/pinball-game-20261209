// The physics, with no rules and no drawing in it: a ball, gravity, and collisions
// against wall segments, bumper circles, flipper capsules and the spinner. One fixed
// substep at a time; the world calls it several times per frame.
// Events are reported back in the `events` object the caller passes in, reset each call.
import { BALL, BUMPER, FLIPPER, RAMP, SLING } from './config.js';

export function createEvents() {
  return { bumper: -1, sling: false, spinner: false, ramp: -1, drained: false, flipperHit: false };
}

export function createBall(x, y) {
  return { x, y, vx: 0, vy: 0, r: BALL.radius, prevY: y, spinSide: 0, held: false, still: 0 };
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Circle against a segment. `radius` is the ball's radius plus the segment's own
// thickness (0 for a thin wall, the flipper's radius for a flipper). `surface` is the
// segment's surface velocity at the contact point, or null for a still wall: the ball
// bounces off the surface's motion, which is what makes a flipper snap the ball up.
// Returns the contact normal, or null when there was no hit.
function collideSegment(ball, x1, y1, x2, y2, radius, restitution, surface) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : clamp01(((ball.x - x1) * dx + (ball.y - y1) * dy) / len2);
  const cx = x1 + dx * t;
  const cy = y1 + dy * t;
  let nx = ball.x - cx;
  let ny = ball.y - cy;
  const d2 = nx * nx + ny * ny;
  if (d2 >= radius * radius || d2 === 0) return null;
  const d = Math.sqrt(d2);
  nx /= d;
  ny /= d;
  ball.x += nx * (radius - d);
  ball.y += ny * (radius - d);
  const svx = surface ? surface.vx : 0;
  const svy = surface ? surface.vy : 0;
  const vn = (ball.vx - svx) * nx + (ball.vy - svy) * ny;
  if (vn < 0) {
    const push = -(1 + restitution) * vn;
    ball.vx += push * nx;
    ball.vy += push * ny;
  }
  return { nx, ny, cx, cy };
}

// Circle against a circle (a pop bumper): push out, reflect, then add the kick.
function collideBumper(ball, bumper, events, index) {
  const dx = ball.x - bumper.x;
  const dy = ball.y - bumper.y;
  const min = ball.r + bumper.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min || d2 === 0) return;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  ball.x += nx * (min - d);
  ball.y += ny * (min - d);
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    ball.vx -= 1.9 * vn * nx;
    ball.vy -= 1.9 * vn * ny;
  }
  ball.vx += nx * BUMPER.kick;
  ball.vy += ny * BUMPER.kick;
  bumper.flash = BUMPER.flash;
  events.bumper = index;
}

// A flipper is a capsule from its pivot, swinging between two angles. Its tip speed
// is what launches the ball, so the collision uses the surface velocity at contact.
export function flipperTip(flipper) {
  return {
    x: flipper.pivot.x + FLIPPER.length * Math.cos(flipper.angle),
    y: flipper.pivot.y + FLIPPER.length * Math.sin(flipper.angle),
  };
}

export function stepFlipper(flipper, dt, pressed) {
  const target = pressed ? flipper.activeAngle : flipper.restAngle;
  const before = flipper.angle;
  const maxMove = FLIPPER.angularSpeed * dt;
  const diff = target - flipper.angle;
  flipper.angle += Math.max(-maxMove, Math.min(maxMove, diff));
  flipper.omega = (flipper.angle - before) / dt;
}

function collideFlipper(ball, flipper, events) {
  const tip = flipperTip(flipper);
  const dx = tip.x - flipper.pivot.x;
  const dy = tip.y - flipper.pivot.y;
  const len2 = dx * dx + dy * dy;
  const t = clamp01(((ball.x - flipper.pivot.x) * dx + (ball.y - flipper.pivot.y) * dy) / len2);
  const cx = flipper.pivot.x + dx * t;
  const cy = flipper.pivot.y + dy * t;
  // Surface velocity at the contact point: omega cross the radius, in screen coords
  // (y down, angle measured from +x toward +y).
  const rx = cx - flipper.pivot.x;
  const ry = cy - flipper.pivot.y;
  const surface = { vx: -flipper.omega * ry, vy: flipper.omega * rx };
  const hit = collideSegment(ball, flipper.pivot.x, flipper.pivot.y, tip.x, tip.y, ball.r + FLIPPER.radius, 0.25, surface);
  if (hit) events.flipperHit = true;
}

// The spinner is a short segment turning on its centre. The ball pushes it; when the
// ball crosses from one side of its line to the other it scores.
function collideSpinner(ball, spinner, dt, events) {
  spinner.angle += spinner.spin * dt;
  spinner.spin *= Math.pow(0.4, dt); // the spin decays fast
  if (spinner.cooldown > 0) spinner.cooldown -= dt;
  const x1 = spinner.x - spinner.half * Math.cos(spinner.angle);
  const y1 = spinner.y - spinner.half * Math.sin(spinner.angle);
  const x2 = spinner.x + spinner.half * Math.cos(spinner.angle);
  const y2 = spinner.y + spinner.half * Math.sin(spinner.angle);
  const side = Math.sign((ball.x - spinner.x) * (y2 - y1) - (ball.y - spinner.y) * (x2 - x1)) || 1;
  if (ball.spinSide !== 0 && side !== ball.spinSide) {
    const along = ((ball.x - spinner.x) * (x2 - x1) + (ball.y - spinner.y) * (y2 - y1)) / (2 * spinner.half);
    if (Math.abs(along) < 1.4 && spinner.cooldown <= 0) {
      events.spinner = true;
      spinner.cooldown = 0.15;
      spinner.spin += (ball.vx * (y2 - y1) - ball.vy * (x2 - x1) > 0 ? 14 : -14);
    }
  }
  ball.spinSide = side;
  const hit = collideSegment(ball, x1, y1, x2, y2, ball.r + 2, 0.4, null);
  if (hit) spinner.spin += (ball.vx * hit.ny - ball.vy * hit.nx) * 0.004;
}

/**
 * One physics substep. `table` is the built table, `flippers` the two flipper states,
 * `events` the object to report into (reset by the caller before each substep).
 */
export function stepBall(ball, dt, table, flippers, events) {
  ball.vy += BALL.gravity * dt;
  const speed2 = ball.vx * ball.vx + ball.vy * ball.vy;
  if (speed2 > BALL.maxSpeed * BALL.maxSpeed) {
    const scale = BALL.maxSpeed / Math.sqrt(speed2);
    ball.vx *= scale;
    ball.vy *= scale;
  }
  ball.prevY = ball.y;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  for (let i = 0; i < table.walls.length; i += 1) {
    const w = table.walls[i];
    const hit = collideSegment(ball, w.x1, w.y1, w.x2, w.y2, ball.r, 0.32, null);
    if (hit && w.sling) {
      ball.vx += hit.nx * SLING.kick;
      ball.vy += hit.ny * SLING.kick;
      events.sling = true;
    }
  }
  for (let i = 0; i < table.bumpers.length; i += 1) {
    collideBumper(ball, table.bumpers[i], events, i);
  }
  collideFlipper(ball, flippers.left, events);
  collideFlipper(ball, flippers.right, events);
  collideSpinner(ball, table.spinner, dt, events);

  // Ramp gates: crossing the mouth line upward, fast enough, scores the ramp.
  for (let i = 0; i < table.ramps.length; i += 1) {
    const gate = table.ramps[i].gate;
    if (ball.prevY >= gate.y1 && ball.y < gate.y1 && ball.vy < 0
      && ball.x >= gate.x1 && ball.x <= gate.x2) {
      const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
      if (speed > RAMP.minSpeed) events.ramp = i;
    }
  }

  if (ball.y > 700) events.drained = true;
}
