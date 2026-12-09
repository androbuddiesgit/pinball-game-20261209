// The table itself, as data: walls are line segments, bumpers are circles, rollovers
// and lanes are trigger circles, ramps are curved channels of wall segments with a
// gate line at the mouth, slings are triangles whose lower edges kick, and the
// spinner is a short segment that turns when the ball pushes through it.
// Nothing here draws or steps the game; physics.js and world.js consume this.
//
// Table coordinates (logical 1280x720 field, table on the left, x 60..640):
//   - the dome is two quadratic beziers over the top
//   - the launch lane runs down the right side (x 600..640) to the plunger
//   - three pop bumpers sit in a triangle in the upper middle
//   - N-O-V-A rollovers run in a row under the dome
//   - a ramp channel climbs each side wall and drops the ball by the rollovers
//   - two slingshots sit above the flippers, with an inlane channel each side

function quadPoints(p0, c, p2, steps) {
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    points.push({
      x: u * u * p0.x + 2 * u * t * c.x + t * t * p2.x,
      y: u * u * p0.y + 2 * u * t * c.y + t * t * p2.y,
    });
  }
  return points;
}

function chain(points) {
  const segments = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    segments.push({ x1: points[i].x, y1: points[i].y, x2: points[i + 1].x, y2: points[i + 1].y });
  }
  return segments;
}

function seg(x1, y1, x2, y2, extra) {
  return { x1, y1, x2, y2, ...(extra || {}) };
}

export function buildTable() {
  const walls = [];

  // Left wall, dome, right wall.
  walls.push(seg(70, 640, 70, 150));
  walls.push(...chain(quadPoints({ x: 70, y: 150 }, { x: 70, y: 22 }, { x: 355, y: 22 }, 14)));
  walls.push(...chain(quadPoints({ x: 355, y: 22 }, { x: 640, y: 22 }, { x: 640, y: 150 }, 14)));
  walls.push(seg(640, 150, 640, 672));

  // Launch lane: divider, its foot, and the lane floor. The lane's top is open
  // under the dome, so a launched ball arcs over into the playfield.
  walls.push(seg(600, 150, 600, 640));
  walls.push(seg(600, 640, 610, 672));
  walls.push(seg(610, 672, 640, 672));

  // Bottom funnels: each runs from a side wall toward a flipper pivot, but ends
  // 15 px above it: ending exactly on the pivot wedges a ball in the corner
  // between the funnel and the pivot cap, where the flipper cannot reach it.
  walls.push(seg(70, 600, 255, 630));
  walls.push(seg(600, 600, 445, 630));

  // Slingshots: the top edge slopes toward the middle, so a ball can never rest on
  // it; the two lower edges kick and score.
  walls.push(seg(170, 492, 240, 508));
  walls.push(seg(170, 492, 205, 552, { sling: true }));
  walls.push(seg(240, 508, 205, 552, { sling: true }));
  walls.push(seg(460, 508, 530, 492));
  walls.push(seg(460, 508, 495, 552, { sling: true }));
  walls.push(seg(530, 492, 495, 552, { sling: true }));

  // Inlane guides: each ends well short of its funnel, so the channel between guide
  // and side wall stays wider than the ball all the way to its exit and the ball
  // rolls off the guide's end onto the funnel — a channel that narrows to a point
  // wedges the ball, and a guide end too close to the funnel does the same.
  walls.push(seg(170, 492, 140, 570));
  walls.push(seg(530, 492, 560, 570));

  // Ramps: two curved channels whose mouths sit where a flipper shot actually
  // goes — a ball off the right flipper crosses y=320 near x=245, off the left
  // near x=455 — so the mouths are at x 180-250 and 450-520, and the channels
  // climb to the rollover row. The gate is the mouth line, crossed upward to score.
  const leftRamp = {
    name: 'LEFT RAMP',
    walls: [
      ...chain(quadPoints({ x: 180, y: 320 }, { x: 150, y: 230 }, { x: 290, y: 150 }, 12)),
      ...chain(quadPoints({ x: 250, y: 320 }, { x: 240, y: 240 }, { x: 290, y: 180 }, 12)),
    ],
    gate: { x1: 180, y1: 320, x2: 250, y2: 320 },
  };
  const rightRamp = {
    name: 'RIGHT RAMP',
    walls: [
      ...chain(quadPoints({ x: 520, y: 320 }, { x: 550, y: 230 }, { x: 420, y: 150 }, 12)),
      ...chain(quadPoints({ x: 450, y: 320 }, { x: 460, y: 240 }, { x: 420, y: 180 }, 12)),
    ],
    gate: { x1: 450, y1: 320, x2: 520, y2: 320 },
  };
  for (const s of leftRamp.walls) s.ramp = true;
  for (const s of rightRamp.walls) s.ramp = true;
  walls.push(...leftRamp.walls, ...rightRamp.walls);

  return {
    walls,
    bumpers: [
      { x: 180, y: 380, r: 26, flash: 0 },
      { x: 520, y: 380, r: 26, flash: 0 },
      { x: 350, y: 440, r: 26, flash: 0 },
    ],
    // The N-O-V-A rollover row under the dome.
    rollovers: [
      { letter: 'N', x: 180, y: 160, lit: false },
      { letter: 'O', x: 290, y: 160, lit: false },
      { letter: 'V', x: 400, y: 160, lit: false },
      { letter: 'A', x: 510, y: 160, lit: false },
    ],
    // One rollover in each inlane channel; lighting both pays a bonus.
    lanes: [
      { side: 'left', x: 108, y: 545, lit: false },
      { side: 'right', x: 576, y: 545, lit: false },
    ],
    ramps: [leftRamp, rightRamp],
    slings: [
      { x1: 170, y1: 492, x2: 205, y2: 552, flash: 0 },
      { x1: 240, y1: 508, x2: 205, y2: 552, flash: 0 },
      { x1: 460, y1: 508, x2: 495, y2: 552, flash: 0 },
      { x1: 530, y1: 492, x2: 495, y2: 552, flash: 0 },
    ],
    spinner: { x: 355, y: 500, half: 15, angle: 0, spin: 0, cooldown: 0 },
  };
}
