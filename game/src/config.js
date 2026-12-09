// Nova Pinball — every tuning number, colour and table measurement in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the window.
// The pinball table itself lives on the left (x 60..640); the right side is the score panel.
export const FIELD = { width: 1280, height: 720 };

// The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate.
// Physics runs 3 substeps per step, so a fast ball never tunnels through a thin wall.
export const STEP = 1 / 60;
export const SUBSTEPS = 3;

export const BALL = {
  radius: 11,
  gravity: 1650,
  maxSpeed: 1900,
  restX: 620, // parked on the plunger, in the right-hand launch lane
  restY: 638,
};

export const FLIPPER = {
  length: 76,
  radius: 11, // the flipper is a fat segment; its tip is rounded
  restAngle: 0.5, // radians below horizontal at rest (left flipper points down-right)
  activeAngle: -0.42, // radians above horizontal when flipped
  angularSpeed: 26, // rad/s while swinging — this is what gives the ball its snap
  leftPivot: { x: 255, y: 645 },
  rightPivot: { x: 445, y: 645 },
};

// The plunger: hold Space to pull it back, release to launch. Power grows over
// PULL_SECONDS, and releasing inside SKILL_ZONE lights the skill shot.
export const PLUNGER = {
  pullSeconds: 1.1,
  minSpeed: 620,
  maxSpeed: 1750,
  skillLow: 0.64,
  skillHigh: 0.82,
};

export const BUMPER = { radius: 26, kick: 720, points: 100, flash: 0.22 };
export const SLING = { kick: 520, points: 25, flash: 0.18 };
export const SPINNER = { points: 25, cooldown: 0.15 };
export const ROLLOVER = { radius: 13, points: 250 };
export const LANE = { radius: 12, points: 100 };
export const RAMP = { points: 500, minSpeed: 400 };
export const NOVA_BONUS = 5000;
export const BOTH_LANES_BONUS = 1000;
export const SKILL_SHOT = 1000;
export const EXTRA_BALL_AT = 60000;

export const BALLS_PER_GAME = 3;
export const BALL_SAVE_SECONDS = 8;

// Combo multiplier: bumper and ramp hits within COMBO_WINDOW of the last one raise
// the multiplier (up to MAX_MULT); a flipper hit or a drain resets it to x1.
export const COMBO = { window: 3.0, maxMult: 5 };

// How long each light stays lit after a hit, in seconds (the renderer fades them).
export const LIGHT = { bumper: 0.25, sling: 0.2, ramp: 6.0 };

export const PALETTE = {
  backdrop: '#070512',
  panel: '#0d0a24',
  panelEdge: '#241d4d',
  felt: '#171233',
  feltDark: '#100c26',
  rail: '#2de2ff',
  railDim: '#1b7f96',
  magenta: '#ff2fb3',
  yellow: '#ffd60a',
  green: '#3dff8e',
  red: '#ff3b5c',
  white: '#f4f2ff',
  muted: '#8f86c2',
  bumper: '#ff2fb3',
  bumperRing: '#ffd60a',
  ball: '#eef6ff',
  flipper: '#2de2ff',
  flipperEdge: '#0a5c70',
  drain: '#ff3b5c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'nova-pinball.best';
