// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the
// backdrop colour. The table is neon on deep space: glowing rails, lit bumpers,
// letters that light up, and a score panel on the right. Text that holds a number is
// rebuilt only when the number changes, so a frame allocates nothing.
import { BALL, BALLS_PER_GAME, FIELD, FONT, PALETTE, PLUNGER } from './config.js';
import { flipperTip } from './physics.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TABLE = { x: 60, y: 20, width: 580, height: 680 };
const PANEL = { x: 680, y: 20, width: 560, height: 680 };

function formatScore(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreText = { value: -1, text: '' };
  const bestText = { value: -1, text: '' };
  const trail = [];

  // A fixed starfield inside the table, from a tiny deterministic sequence.
  const stars = [];
  let seed = 1234567;
  for (let i = 0; i < 90; i += 1) {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    const a = (seed >>> 0) / 4294967296;
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    const b = (seed >>> 0) / 4294967296;
    stars.push({ x: TABLE.x + 14 + a * (TABLE.width - 28), y: TABLE.y + 14 + b * (TABLE.height - 28), r: 0.6 + b * 1.4 });
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function toField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * (canvas.width / rect.width);
    const py = (clientY - rect.top) * (canvas.height / rect.height);
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${size}|${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function glowLine(x1, y1, x2, y2, color, width) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  }

  function drawRails(table) {
    for (const w of table.walls) {
      const color = w.ramp ? PALETTE.magenta : w.sling ? PALETTE.yellow : PALETTE.rail;
      context.globalAlpha = 0.25;
      glowLine(w.x1, w.y1, w.x2, w.y2, color, 7);
      context.globalAlpha = 1;
      glowLine(w.x1, w.y1, w.x2, w.y2, color, 2.5);
    }
  }

  function drawBumpers(table, elapsed) {
    for (const bumper of table.bumpers) {
      const lit = bumper.flash > 0;
      const pulse = lit ? 1 : 0.55 + 0.15 * Math.sin(elapsed * 3 + bumper.x);
      const gradient = context.createRadialGradient(
        bumper.x - 6, bumper.y - 8, 2, bumper.x, bumper.y, bumper.r + 6,
      );
      gradient.addColorStop(0, '#ffffff');
      gradient.addColorStop(0.35, PALETTE.bumper);
      gradient.addColorStop(1, 'rgba(255,47,179,0)');
      context.globalAlpha = pulse;
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(bumper.x, bumper.y, bumper.r + 6, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
      context.fillStyle = lit ? '#ffffff' : '#3a1440';
      context.beginPath();
      context.arc(bumper.x, bumper.y, bumper.r, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = PALETTE.bumperRing;
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(bumper.x, bumper.y, bumper.r - 2, 0, Math.PI * 2);
      context.stroke();
      text('100', bumper.x, bumper.y + 5, 13, lit ? '#3a1440' : PALETTE.bumperRing, 'center', '700');
    }
  }

  function drawRollovers(table, elapsed) {
    for (const rollover of table.rollovers) {
      const lit = rollover.lit;
      context.globalAlpha = lit ? 1 : 0.5;
      context.fillStyle = lit ? PALETTE.yellow : '#241d4d';
      context.beginPath();
      context.arc(rollover.x, rollover.y, 13, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = lit ? '#fff6c0' : PALETTE.railDim;
      context.lineWidth = 2;
      context.stroke();
      context.globalAlpha = 1;
      text(rollover.letter, rollover.x, rollover.y + 6, 15, lit ? '#241d4d' : PALETTE.rail, 'center', '800');
    }
  }

  function drawLanes(table) {
    for (const lane of table.lanes) {
      context.fillStyle = lane.lit ? PALETTE.green : '#241d4d';
      context.beginPath();
      context.arc(lane.x, lane.y, 10, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = lane.lit ? '#d6ffe8' : PALETTE.railDim;
      context.lineWidth = 2;
      context.stroke();
    }
  }

  function drawSpinner(table) {
    const s = table.spinner;
    const x1 = s.x - s.half * Math.cos(s.angle);
    const y1 = s.y - s.half * Math.sin(s.angle);
    const x2 = s.x + s.half * Math.cos(s.angle);
    const y2 = s.y + s.half * Math.sin(s.angle);
    context.globalAlpha = 0.25;
    glowLine(x1, y1, x2, y2, PALETTE.yellow, 8);
    context.globalAlpha = 1;
    glowLine(x1, y1, x2, y2, PALETTE.yellow, 3);
    context.fillStyle = PALETTE.yellow;
    context.beginPath();
    context.arc(s.x, s.y, 4, 0, Math.PI * 2);
    context.fill();
  }

  function drawSlings(table, elapsed) {
    for (const sling of table.slings) {
      const lit = sling.flash > 0;
      context.globalAlpha = 0.3;
      glowLine(sling.x1, sling.y1, sling.x2, sling.y2, PALETTE.yellow, 8);
      context.globalAlpha = 1;
      glowLine(sling.x1, sling.y1, sling.x2, sling.y2, lit ? '#fff6c0' : PALETTE.yellow, lit ? 5 : 3);
    }
  }

  function drawFlippers(state) {
    for (const side of ['left', 'right']) {
      const flipper = state.flippers[side];
      const tip = flipperTip(flipper);
      context.globalAlpha = 0.3;
      glowLine(flipper.pivot.x, flipper.pivot.y, tip.x, tip.y, PALETTE.flipper, 22);
      context.globalAlpha = 1;
      glowLine(flipper.pivot.x, flipper.pivot.y, tip.x, tip.y, PALETTE.flipper, 15);
      context.strokeStyle = PALETTE.flipperEdge;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(tip.x, tip.y, 7.5, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = PALETTE.flipperEdge;
      context.beginPath();
      context.arc(flipper.pivot.x, flipper.pivot.y, 5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPlunger(state) {
    // The spring handle at the bottom of the launch lane, pulled down by the charge.
    const pull = state.plungerPower * 26;
    const x = BALL.restX;
    const topY = 668 + pull;
    context.strokeStyle = PALETTE.rail;
    context.lineWidth = 3;
    context.beginPath();
    for (let y = 668; y < topY + 14; y += 6) {
      context.moveTo(x - 7, y);
      context.lineTo(x + 7, y + 3);
    }
    context.stroke();
    context.fillStyle = state.plungerPower > 0 ? PALETTE.yellow : PALETTE.rail;
    context.fillRect(x - 12, topY + 12, 24, 10);
  }

  function drawBall(state) {
    for (const ball of state.balls) {
      if (ball.held) {
        // Parked on the plunger: draw it resting above the handle.
        context.fillStyle = PALETTE.ball;
        context.beginPath();
        context.arc(BALL.restX, BALL.restY - state.plungerPower * 26, BALL.radius, 0, Math.PI * 2);
        context.fill();
        continue;
      }
      // A short fading trail, from the positions the renderer saw.
      trail.push({ x: ball.x, y: ball.y });
      if (trail.length > 10) trail.shift();
      for (let i = 0; i < trail.length; i += 1) {
        const p = trail[i];
        context.globalAlpha = (i / trail.length) * 0.25;
        context.fillStyle = PALETTE.rail;
        context.beginPath();
        context.arc(p.x, p.y, BALL.radius * (0.4 + 0.6 * (i / trail.length)), 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
      const gradient = context.createRadialGradient(ball.x - 4, ball.y - 5, 2, ball.x, ball.y, BALL.radius + 2);
      gradient.addColorStop(0, '#ffffff');
      gradient.addColorStop(0.5, PALETTE.ball);
      gradient.addColorStop(1, '#7fa8d8');
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(ball.x, ball.y, BALL.radius, 0, Math.PI * 2);
      context.fill();
    }
    if (state.balls.length === 0) trail.length = 0;
  }

  function drawTable(state, elapsed) {
    // Playfield: deep-space gradient, stars, and a faint ring behind the bumpers.
    const gradient = context.createLinearGradient(0, TABLE.y, 0, TABLE.y + TABLE.height);
    gradient.addColorStop(0, PALETTE.felt);
    gradient.addColorStop(1, PALETTE.feltDark);
    context.fillStyle = gradient;
    context.fillRect(TABLE.x, TABLE.y, TABLE.width, TABLE.height);
    context.fillStyle = 'rgba(255,255,255,0.5)';
    for (const star of stars) {
      context.globalAlpha = 0.25 + (star.r % 1) * 0.5;
      context.fillRect(star.x, star.y, star.r, star.r);
    }
    context.globalAlpha = 1;
    context.strokeStyle = 'rgba(45,226,255,0.14)';
    context.lineWidth = 10;
    context.beginPath();
    context.arc(355, 300, 150, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = 'rgba(255,47,179,0.10)';
    context.beginPath();
    context.arc(355, 300, 190, 0, Math.PI * 2);
    context.stroke();

    drawRails(state.table);
    drawBumpers(state.table, elapsed);
    drawRollovers(state.table, elapsed);
    drawLanes(state.table);
    drawSpinner(state.table);
    drawSlings(state.table, elapsed);
    drawFlippers(state);
    drawPlunger(state);
    drawBall(state);

    // The drain, glowing red between the flippers.
    context.fillStyle = PALETTE.drain;
    context.globalAlpha = 0.55 + 0.25 * Math.sin(elapsed * 4);
    context.font = `700 13px ${FONT}`;
    context.textAlign = 'center';
    context.fillText('DRAIN', 350, 700);
    context.globalAlpha = 1;

    // The message banner across the table's middle.
    if (state.message) {
      context.font = `800 30px ${FONT}`;
      const width = context.measureText(state.message).width + 48;
      context.fillStyle = 'rgba(7,5,18,0.85)';
      context.fillRect(350 - width / 2, 330, width, 46);
      context.strokeStyle = PALETTE.yellow;
      context.lineWidth = 2;
      context.strokeRect(350 - width / 2, 330, width, 46);
      text(state.message, 350, 361, 30, PALETTE.yellow, 'center', '800');
    }
  }

  function drawPanel(state, best, screen) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(PANEL.x, PANEL.y, PANEL.width, PANEL.height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(PANEL.x, PANEL.y, PANEL.width, PANEL.height);

    text('NOVA PINBALL', PANEL.x + 28, PANEL.y + 52, 34, PALETTE.white, 'left', '800');
    text('a neon table', PANEL.x + 28, PANEL.y + 78, 15, PALETTE.muted, 'left');

    if (scoreText.value !== state.score) {
      scoreText.value = state.score;
      scoreText.text = formatScore(state.score);
    }
    text('SCORE', PANEL.x + 28, PANEL.y + 128, 16, PALETTE.muted, 'left', '700');
    text(scoreText.text, PANEL.x + 28, PANEL.y + 172, 46, PALETTE.white, 'left', '800');

    if (bestText.value !== best) {
      bestText.value = best;
      bestText.text = formatScore(best);
    }
    text('BEST', PANEL.x + 28, PANEL.y + 212, 16, PALETTE.muted, 'left', '700');
    text(bestText.text, PANEL.x + 28, PANEL.y + 244, 28, PALETTE.rail, 'left', '700');

    // Balls left, as dots.
    text('BALLS', PANEL.x + 300, PANEL.y + 212, 16, PALETTE.muted, 'left', '700');
    for (let i = 0; i < BALLS_PER_GAME; i += 1) {
      context.fillStyle = i < state.ballsLeft ? PALETTE.ball : '#2a2447';
      context.beginPath();
      context.arc(PANEL.x + 312 + i * 30, PANEL.y + 232, 9, 0, Math.PI * 2);
      context.fill();
    }
    text(`BALL ${state.ballNumber}`, PANEL.x + 300, PANEL.y + 268, 15, PALETTE.muted, 'left');

    // Multiplier.
    const multColor = state.multiplier > 1 ? PALETTE.yellow : PALETTE.muted;
    text(`MULTIPLIER x${state.multiplier}`, PANEL.x + 28, PANEL.y + 292, 20, multColor, 'left', '800');
    if (state.ballSave > 0 && state.phase === 'play') {
      const blink = Math.floor(state.elapsed * 4) % 2 === 0;
      text('BALL SAVE', PANEL.x + 300, PANEL.y + 292, 20, blink ? PALETTE.green : PALETTE.muted, 'left', '800');
    }
    if (state.multiball) {
      text('MULTIBALL', PANEL.x + 300, PANEL.y + 322, 20, PALETTE.magenta, 'left', '800');
    }

    // N-O-V-A progress.
    text('SPELL N-O-V-A FOR MULTIBALL', PANEL.x + 28, PANEL.y + 348, 15, PALETTE.muted, 'left', '700');
    state.table.rollovers.forEach((rollover, i) => {
      const x = PANEL.x + 44 + i * 52;
      const y = PANEL.y + 392;
      context.fillStyle = rollover.lit ? PALETTE.yellow : '#241d4d';
      context.beginPath();
      context.arc(x, y, 20, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = rollover.lit ? '#fff6c0' : PALETTE.railDim;
      context.lineWidth = 2;
      context.stroke();
      text(rollover.letter, x, y + 7, 20, rollover.lit ? '#241d4d' : PALETTE.rail, 'center', '800');
    });

    // Ramp lights.
    state.rampLit.forEach((lit, i) => {
      const y = PANEL.y + 448 + i * 30;
      context.fillStyle = lit > 0 ? PALETTE.magenta : '#241d4d';
      context.beginPath();
      context.arc(PANEL.x + 44, y, 9, 0, Math.PI * 2);
      context.fill();
      text(state.table.ramps[i].name, PANEL.x + 62, y + 5, 15, lit > 0 ? PALETTE.magenta : PALETTE.muted, 'left', '700');
    });

    // Plunger power gauge.
    const gauge = { x: PANEL.x + 28, y: PANEL.y + 528, width: 300, height: 18 };
    text('LAUNCH POWER', gauge.x, gauge.y - 10, 15, PALETTE.muted, 'left', '700');
    context.fillStyle = '#241d4d';
    context.fillRect(gauge.x, gauge.y, gauge.width, gauge.height);
    const power = state.plungerPower;
    const skill = power >= PLUNGER.skillLow && power <= PLUNGER.skillHigh;
    context.fillStyle = skill ? PALETTE.green : PALETTE.yellow;
    context.fillRect(gauge.x, gauge.y, gauge.width * power, gauge.height);
    // The green skill zone on the gauge.
    context.strokeStyle = PALETTE.green;
    context.lineWidth = 2;
    context.strokeRect(
      gauge.x + gauge.width * PLUNGER.skillLow, gauge.y - 3,
      gauge.width * (PLUNGER.skillHigh - PLUNGER.skillLow), gauge.height + 6,
    );
    text(skill ? 'SKILL ZONE!' : 'hold SPACE, release in the green', gauge.x + gauge.width + 14, gauge.y + 14, 14, skill ? PALETTE.green : PALETTE.muted, 'left');

    // Controls.
    const controls = [
      'Z / ←  left flipper      / / →  right flipper',
      'SPACE  hold to charge the plunger, release to launch',
      'P  pause      M  mute      click: flippers / plunger',
      'Bumpers 100 · Rollovers 250 · Ramps 500 · Lanes 100',
      'Light both lanes +1000 · N-O-V-A +5000, multiball',
    ];
    controls.forEach((line, i) => {
      text(line, PANEL.x + 28, PANEL.y + 584 + i * 20, 14, PALETTE.muted, 'left');
    });
  }

  function drawTitlePanel(best) {
    context.fillStyle = 'rgba(7,5,18,0.78)';
    context.fillRect(TABLE.x, TABLE.y, TABLE.width, TABLE.height);
    text('NOVA', 350, 250, 84, PALETTE.rail, 'center', '800');
    text('PINBALL', 350, 330, 84, PALETTE.magenta, 'center', '800');
    text('Spell N-O-V-A. Chase the ramps. Keep the ball alive.', 350, 380, 18, PALETTE.white, 'center');
    text('Z / ← and / / → flip  ·  SPACE launches', 350, 412, 18, PALETTE.muted, 'center');
    if (best > 0) text(`Best ${formatScore(best)}`, 350, 452, 20, PALETTE.yellow, 'center', '700');
    const blink = Math.floor(performance.now() / 500) % 2 === 0;
    if (blink) text('PRESS SPACE OR CLICK TO START', 350, 510, 20, PALETTE.yellow, 'center', '800');
  }

  function drawPausedPanel() {
    context.fillStyle = 'rgba(7,5,18,0.72)';
    context.fillRect(TABLE.x, TABLE.y, TABLE.width, TABLE.height);
    text('PAUSED', 350, 330, 56, PALETTE.white, 'center', '800');
    text('Press P to resume', 350, 380, 20, PALETTE.muted, 'center');
  }

  function drawOverPanel(state, best) {
    context.fillStyle = 'rgba(7,5,18,0.78)';
    context.fillRect(TABLE.x, TABLE.y, TABLE.width, TABLE.height);
    text('GAME OVER', 350, 280, 60, PALETTE.white, 'center', '800');
    text(`Score ${formatScore(state.score)}`, 350, 350, 32, PALETTE.yellow, 'center', '700');
    text(`Best ${formatScore(best)}`, 350, 392, 22, PALETTE.rail, 'center');
    if (state.score >= best && state.score > 0) {
      text('NEW BEST!', 350, 432, 24, PALETTE.green, 'center', '800');
    }
    const blink = Math.floor(performance.now() / 500) % 2 === 0;
    if (blink) text('PRESS SPACE OR CLICK TO PLAY AGAIN', 350, 500, 20, PALETTE.yellow, 'center', '800');
  }

  /** Paint one frame: the table, then the score panel, then a panel for the screen. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawTable(state, state.elapsed);
    drawPanel(state, best, screen);
    if (screen === SCREEN_TITLE) drawTitlePanel(best);
    else if (screen === SCREEN_PAUSED) drawPausedPanel();
    else if (screen === SCREEN_OVER) drawOverPanel(state, best);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField };
}
