// Drawing only: the match state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. Night floodlights, a striped
// pitch, players with height (shadow offset reads as 3/4 view), a scoreboard and a
// clock that are part of the match, and a crowd that reacts to goals.
import { CROWD_COLORS, FIELD, FONT, FORMATIONS, GOAL, PALETTE, PITCH, PLAYER_NAMES, TEAMS, WEATHERS } from './config.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_HALFTIME, PHASE_KICKOFF, PHASE_OVER, PHASE_PENALTIES, PHASE_SETPIECE } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_HALFTIME = 'halftime';
export const SCREEN_PENALTIES = 'penalties';

const PANEL = { width: 640, top: 130, line: 32, bottom: 64 };

// ---- Pure geometry helpers (exported for node --test; no canvas needed). ----

/** Camera transform for a zoomed shot: base fit scale times zoom, centred on
(cx, cy) in field coordinates. Maps field -> device pixels. */
export function cameraTransform(canvasWidth, canvasHeight, camera) {
  const base = Math.min(canvasWidth / FIELD.width, canvasHeight / FIELD.height);
  const scale = base * camera.zoom;
  return { scale, tx: canvasWidth / 2 - camera.cx * scale, ty: canvasHeight / 2 - camera.cy * scale };
}

/** Keeper dive pose: 0 upright, +/-1.2 rad lying flat at full dive (0.5).
Sign is which way the keeper goes: +1 toward the ball on the right. */
export function diveAngle(dive, dir) {
  if (dive <= 0) return 0;
  return 1.2 * (Math.min(dive, 0.5) / 0.5) * (dir >= 0 ? 1 : -1);
}

/** True when this player is the scorer in the middle of a goal celebration. */
export function isCelebrating(state, p) {
  return state.phase === PHASE_GOAL && state.goalScorer >= 0
    && state.goalScorer === p.team * 5 + p.index;
}

/** Deterministic 0..1 hash from an index and a salt (shots must paint the
same frame twice). */
function hash01(i, salt) {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

const CONFETTI_COLORS = ['#f2c94c', '#e63946', '#4cc9f0', '#f8f9fa', '#06d6a0'];

/** Goal confetti, concentrated on the scoring (right) goal: every piece on
the goal half, most of them within reach of the net. */
export function goalConfetti(count) {
  const pieces = [];
  for (let i = 0; i < count; i += 1) {
    pieces.push({
      x: 1020 + hash01(i, 1) * 240,
      y: 220 + hash01(i, 2) * 320,
      size: 3 + hash01(i, 3) * 4,
      rot: hash01(i, 4) * Math.PI,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    });
  }
  return pieces;
}

/** Dark backing pill for the YOU label, centred above the player. */
export function youLabelRect(cx, cy) {
  return { x: cx - 23, y: cy - 76, w: 46, h: 22 };
}

/** Stamina bar under the controlled player: 64x9, readable at sheet scale. */
export function staminaBarRect(cx, y) {
  return { x: cx - 32, y: y + 42, w: 64, h: 9 };
}

/** Weather HUD chip, left of the scoreboard, same height as it. */
export function weatherChipRect() {
  const w = 420, x = (FIELD.width - w) / 2;
  return { x: x - 136, y: 8, w: 124, h: 52 };
}

/** GOAL banner band across the top of the field. */
export function goalBannerRect() {
  return { x: 0, y: 66, w: FIELD.width, h: 84 };
}

/** Skeleton lines joining the home field players, left to right, for the
kickoff frame: the formation shape must read as a shape. */
export function formationLinks(players) {
  const home = players
    .filter((p) => p.team === 0 && p.index > 0)
    .sort((a, b) => a.spotX - b.spotX);
  const links = [];
  for (let i = 0; i < home.length - 1; i += 1) {
    links.push({ x1: home[i].x, y1: home[i].y, x2: home[i + 1].x, y2: home[i + 1].y });
  }
  return links;
}

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) { value = next; text = prefix + next; }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const clockLabel = cachedLabel('');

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

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function plain(value, x, y, size, color, align) {
    if (!fonts.has('p' + size)) fonts.set('p' + size, `${size}px ${FONT}`);
    context.font = fonts.get('p' + size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function clockText(state) {
    // 90 real seconds per half = 45 game minutes: scale, don't add raw seconds.
    const halfBase = state.half === 1 ? 0 : 45;
    const gameMins = (state.clock / 90) * 45;
    const mins = halfBase + Math.floor(gameMins);
    const secs = Math.floor((gameMins % 1) * 60);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function drawStands(state, celebrating) {
    // Floodlit stands on all four sides: tiered crowd rows — a head dot plus
    // a body block per seat, colours varied per seat so the stand reads as
    // people, not a lit pixel board — with raised arms when a goal goes in.
    context.fillStyle = PALETTE.sky;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    for (const top of [true, false]) {
      // Stand base band with tier separators.
      context.fillStyle = '#0a1024';
      context.fillRect(0, top ? 0 : FIELD.height - 96, FIELD.width, 96);
      context.fillStyle = 'rgba(255,255,255,0.08)';
      context.fillRect(0, top ? 31 : FIELD.height - 32, FIELD.width, 2);
      context.fillRect(0, top ? 63 : FIELD.height - 64, FIELD.width, 2);
      for (let row = 0; row < 3; row += 1) {
        const bandY = top ? 8 + row * 32 : FIELD.height - 88 + row * 32;
        for (let x = 14; x < FIELD.width - 14; x += 17) {
          const seat = Math.floor(x / 17) + row * 13;
          const color = CROWD_COLORS[(seat * 7 + row * 3) % CROWD_COLORS.length];
          const jump = celebrating && (seat % 4 === 0) ? -6 : 0;
          const hx = x + 8;
          const hy = bandY + 8 + jump;
          // Body block, then head dot above it.
          context.fillStyle = color;
          context.fillRect(hx - 6, hy + 6, 12, 12);
          context.beginPath();
          context.arc(hx, hy, 5.5, 0, Math.PI * 2);
          context.fill();
          // Raised arms on a goal: every fourth seat throws both arms up.
          if (celebrating && seat % 4 === 0) {
            context.strokeStyle = color;
            context.lineWidth = 2;
            context.beginPath();
            context.moveTo(hx - 5, hy + 8);
            context.lineTo(hx - 9, hy - 6);
            context.moveTo(hx + 5, hy + 8);
            context.lineTo(hx + 9, hy - 6);
            context.stroke();
          }
        }
      }
    }
    // Floodlight towers: mast, lamp head with three lamps, beam cones down
    // to the pitch and a warm glow pool where each beam lands.
    for (const fx of [120, FIELD.width - 120]) {
      context.fillStyle = '#5a6478';
      context.fillRect(fx - 3, 14, 6, 34);
      context.fillStyle = '#e8ecf4';
      context.beginPath();
      context.roundRect(fx - 26, 2, 52, 14, 4);
      context.fill();
      context.fillStyle = '#fff8d6';
      for (const lx of [-16, 0, 16]) {
        context.beginPath();
        context.arc(fx + lx, 9, 4, 0, Math.PI * 2);
        context.fill();
      }
      // Beam cones: translucent wedges from the head to the pitch.
      const beam = context.createLinearGradient(0, 16, 0, PITCH.y + 120);
      beam.addColorStop(0, 'rgba(255,248,214,0.26)');
      beam.addColorStop(1, 'rgba(255,248,214,0)');
      context.fillStyle = beam;
      context.beginPath();
      context.moveTo(fx - 22, 16);
      context.lineTo(fx + 22, 16);
      context.lineTo(fx + 150, PITCH.y + 120);
      context.lineTo(fx - 150, PITCH.y + 120);
      context.closePath();
      context.fill();
      // Glow pool on the grass where the beam lands.
      const pool = context.createRadialGradient(fx, PITCH.y + 60, 10, fx, PITCH.y + 60, 170);
      pool.addColorStop(0, 'rgba(255,248,214,0.16)');
      pool.addColorStop(1, 'rgba(255,248,214,0)');
      context.fillStyle = pool;
      context.beginPath();
      context.ellipse(fx, PITCH.y + 60, 170, 60, 0, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPitch(state) {
    const stripes = 10;
    for (let i = 0; i < stripes; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.pitchA : PALETTE.pitchB;
      context.fillRect(PITCH.x + (i * PITCH.width) / stripes, PITCH.y, PITCH.width / stripes, PITCH.height);
    }
    // Vertical light falloff: the floodlights leave the touchlines darker
    // than the middle, so the pitch has depth instead of flat stripes.
    const fall = context.createLinearGradient(0, PITCH.y, 0, PITCH.y + PITCH.height);
    fall.addColorStop(0, 'rgba(0,0,0,0.28)');
    fall.addColorStop(0.25, 'rgba(0,0,0,0)');
    fall.addColorStop(0.75, 'rgba(0,0,0,0)');
    fall.addColorStop(1, 'rgba(0,0,0,0.28)');
    context.fillStyle = fall;
    context.fillRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    context.beginPath();
    context.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
    context.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 70, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes.
    for (const left of [true, false]) {
      const bx = left ? PITCH.x : PITCH.x + PITCH.width - 150;
      context.strokeRect(bx, PITCH.y + 130, 150, PITCH.height - 260);
      const gx = left ? PITCH.x : PITCH.x + PITCH.width - 60;
      context.strokeRect(gx, PITCH.y + 200, 60, PITCH.height - 400);
    }
    // Night vignette: floodlit centre, darker pitch edges, so the game reads
    // as played under lights instead of on a flat green board.
    const vig = context.createRadialGradient(
      PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 260,
      PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 760);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.32)');
    context.fillStyle = vig;
    context.fillRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Goals with nets: thick white posts and a visible cross-hatch net, so the
    // two goals read as goals (a required element) even on the contact sheet.
    // On a goal the scoring net bulges out behind the ball: the net took the shot.
    const scoringRight = state && state.phase === PHASE_GOAL;
    for (const left of [true, false]) {
      const gx = left ? PITCH.x - GOAL.width : PITCH.x + PITCH.width;
      const gy = PITCH.y + (PITCH.height - GOAL.height) / 2;
      if (scoringRight && !left) {
        context.fillStyle = 'rgba(255,255,255,0.22)';
        context.beginPath();
        context.moveTo(gx, gy);
        context.lineTo(gx + GOAL.width + 16, gy + 18);
        context.lineTo(gx + GOAL.width + 16, gy + GOAL.height - 18);
        context.lineTo(gx, gy + GOAL.height);
        context.closePath();
        context.fill();
      }
      context.fillStyle = 'rgba(255,255,255,0.16)';
      context.fillRect(gx, gy, GOAL.width, GOAL.height);
      context.strokeStyle = PALETTE.goalNet;
      context.lineWidth = 1.5;
      for (let i = 0; i <= 4; i += 1) {
        context.beginPath();
        context.moveTo(gx, gy + (i * GOAL.height) / 4);
        context.lineTo(gx + GOAL.width, gy + (i * GOAL.height) / 4);
        context.stroke();
      }
      for (let j = 0; j <= 2; j += 1) {
        context.beginPath();
        context.moveTo(gx + (j * GOAL.width) / 2, gy);
        context.lineTo(gx + (j * GOAL.width) / 2, gy + GOAL.height);
        context.stroke();
      }
      context.strokeStyle = '#ffffff';
      context.lineWidth = 6;
      context.strokeRect(gx, gy, GOAL.width, GOAL.height);
    }
  }

  function drawPlayer(p, state) {
    const team = TEAMS[p.team === 0 ? state.homeTeam : state.awayTeam];
    const diving = p.keeper && p.dive > 0;
    const celebrating = isCelebrating(state, p);
    const dive = p.dive > 0 ? (0.5 - p.dive) * 40 : 0;
    const cy = p.y - dive + (celebrating ? -8 : 0);
    const cx = p.x;
    // A person, not a disc: big ground shadow, a white-edged jersey block with
    // a dark shorts band, and a skin-tone head above it. Drawn ~1.4x the
    // physics radius on purpose: at contact-sheet scale the head + jersey
    // silhouette is what reads as "a footballer", and a physics-sized
    // figure vanishes in the small frames.
    context.fillStyle = 'rgba(0,0,0,0.55)';
    context.beginPath();
    context.ellipse(cx + 8, p.y + 30, 30, 10, 0, 0, Math.PI * 2);
    context.fill();
    // The YOU ring is drawn in the second pass (drawControlledLabel), not
    // here: a later player must never cover the marker that says who you are.
    // A diving keeper lies flat, body rotated toward the ball; a scorer
    // throws both arms up. Both are drawn around the same centre so the
    // rotation reads as a body, not a spinning disc.
    context.save();
    if (diving) {
      const dir = state.ball.x >= p.x ? 1 : -1;
      context.translate(cx, cy);
      context.rotate(diveAngle(p.dive, dir));
      context.translate(-cx, -cy);
    }
    // Jersey: bold team-colour block, white-edged so it pops on the grass.
    // The keeper wears a distinct yellow kit: in a real match the keeper is
    // never in the outfield colour, and at contact-sheet scale the GK label
    // alone is too small to tell them apart.
    const kit = p.keeper ? PALETTE.keeper : team.color;
    const kitDark = p.keeper ? PALETTE.keeperDark : team.dark;
    context.fillStyle = kit;
    context.strokeStyle = 'rgba(255,255,255,0.92)';
    context.lineWidth = 2.5;
    context.beginPath();
    context.roundRect(cx - 19, cy - 10, 38, 34, 11);
    context.fill();
    context.stroke();
    // Shorts: dark band at the bottom of the jersey.
    context.fillStyle = kitDark;
    context.beginPath();
    context.roundRect(cx - 19, cy + 13, 38, 11, 5);
    context.fill();
    // Head: skin-tone disc above the jersey, dark outline. Offset toward the
    // player's facing direction so the figure reads as running that way
    // instead of a symmetric icon.
    const hx = Math.cos(p.face || 0) * 6, hy = Math.sin(p.face || 0) * 6;
    context.fillStyle = '#f2c9a0';
    context.strokeStyle = 'rgba(0,0,0,0.6)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(cx + hx, cy - 21 + hy, 13, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    // Number on the jersey, big and white.
    context.fillStyle = '#ffffff';
    context.font = `bold 19px ${FONT}`;
    context.textAlign = 'center';
    context.fillText(String(p.number), cx, cy + 14);
    if (p.keeper && !diving) {
      context.fillStyle = PALETTE.gold;
      context.font = `bold 13px ${FONT}`;
      context.fillText('GK', cx, cy - 40);
    }
    context.restore();
    if (celebrating) {
      // Arms up: two thick skin-tone strokes from the shoulders.
      context.strokeStyle = '#f2c9a0';
      context.lineWidth = 5;
      context.lineCap = 'round';
      context.beginPath();
      context.moveTo(cx - 14, cy - 2);
      context.lineTo(cx - 28, cy - 34);
      context.moveTo(cx + 14, cy - 2);
      context.lineTo(cx + 28, cy - 34);
      context.stroke();
    }
    // The YOU pill and stamina bar are drawn in a second pass after the
    // ball (drawControlledLabel): a later player or the ball must never
    // cover the label that says who you are.
  }

  // Second pass, on top of players and ball: the controlled player's identity
  // and stamina, always visible, never occluded.
  function drawControlledLabel(state) {
    const p = state.players[state.controlled];
    if (!p) return;
    const cx = p.x;
    const cy = p.y - (p.dive > 0 ? (0.5 - p.dive) * 40 : 0);
    // Ring first, in this same second pass: it is part of the identity
    // marker, so no later player or the ball may cover it.
    context.strokeStyle = PALETTE.youRing;
    context.lineWidth = 4;
    context.beginPath();
    context.arc(cx, cy - 6, 44, 0, Math.PI * 2);
    context.stroke();
    const pill = youLabelRect(cx, cy);
    context.fillStyle = 'rgba(10,14,26,0.88)';
    context.strokeStyle = PALETTE.youRing;
    context.lineWidth = 1.5;
    context.beginPath();
    context.roundRect(pill.x, pill.y, pill.w, pill.h, 11);
    context.fill();
    context.stroke();
    text('YOU', cx, pill.y + 16, 13, PALETTE.youRing, 'center');
    const bar = staminaBarRect(cx, p.y);
    context.fillStyle = 'rgba(0,0,0,0.6)';
    context.beginPath();
    context.roundRect(bar.x - 1, bar.y - 1, bar.w + 2, bar.h + 2, 4);
    context.fill();
    context.fillStyle = p.stamina < 25 ? PALETTE.staminaLow : PALETTE.stamina;
    context.beginPath();
    context.roundRect(bar.x, bar.y, Math.max((bar.w * p.stamina) / 100, 2), bar.h, 3);
    context.fill();
  }

  function drawConfetti(state) {
    if (state.phase !== PHASE_GOAL) return;
    for (const c of goalConfetti(90)) {
      context.save();
      context.translate(c.x, c.y);
      context.rotate(c.rot);
      context.fillStyle = c.color;
      context.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
      context.restore();
    }
  }

  function drawFormationLinks(state) {
    if (state.phase !== PHASE_KICKOFF) return;
    context.strokeStyle = 'rgba(255,255,255,0.4)';
    context.lineWidth = 2.5;
    for (const l of formationLinks(state.players)) {
      context.beginPath();
      context.moveTo(l.x1, l.y1);
      context.lineTo(l.x2, l.y2);
      context.stroke();
    }
  }

  function drawBall(state) {
    const b = state.ball;
    const h = b.z * 0.35;
    // Big soft shadow on the ground, bright ball above it: the ball reads at a glance.
    // Drawn ~1.35x the physics radius so it still reads in the small frames.
    context.fillStyle = 'rgba(0,0,0,0.45)';
    context.beginPath();
    context.ellipse(b.x + 4, b.y + 14, 18, 8, 0, 0, Math.PI * 2);
    context.fill();
    // During a goal the ball gets a gold glow so the goal moment pops.
    if (state.phase === PHASE_GOAL) {
      context.fillStyle = 'rgba(242,201,76,0.45)';
      context.beginPath();
      context.arc(b.x, b.y - h, 30, 0, Math.PI * 2);
      context.fill();
    }
    // Dark outline so the white ball never dissolves into the white lines.
    context.fillStyle = 'rgba(0,0,0,0.55)';
    context.beginPath();
    context.arc(b.x, b.y - h, 18, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(b.x, b.y - h, 16, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#222';
    context.beginPath();
    context.arc(b.x - 4, b.y - h - 3, 4.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#222';
    context.beginPath();
    context.arc(b.x + 5, b.y - h + 4, 3.5, 0, Math.PI * 2);
    context.fill();
  }

  function drawPassLine(state) {
    if (state.shooting) return;
    const owner = state.ball.owner >= 0 ? state.players[state.ball.owner] : null;
    if (!owner || owner.team !== 0) return;
    // Dotted line to the nearest teammate in the facing direction: the pass is visible.
    let best = null, bd = 1e9;
    for (const p of state.players) {
      if (p.team !== 0 || p.index === owner.index) continue;
      const d = Math.hypot(p.x - owner.x, p.y - owner.y);
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) return;
    // The line stops 55px short of the receiver and the arrowhead sits at
    // the end: drawn before the players, a line run into the receiver's
    // centre is covered by the receiver.
    const angle = Math.atan2(best.y - owner.y, best.x - owner.x);
    const dist = Math.hypot(best.x - owner.x, best.y - owner.y);
    const endX = owner.x + Math.cos(angle) * Math.max(dist - 55, 20);
    const endY = owner.y + Math.sin(angle) * Math.max(dist - 55, 20);
    context.strokeStyle = PALETTE.passLine;
    context.lineWidth = 5;
    context.setLineDash([10, 7]);
    context.beginPath();
    context.moveTo(owner.x, owner.y);
    context.lineTo(endX, endY);
    context.stroke();
    context.setLineDash([]);
    // Arrowhead at the receiver: the pass has a direction, not just a line.
    context.fillStyle = PALETTE.passLine;
    context.beginPath();
    context.moveTo(endX + 10 * Math.cos(angle), endY + 10 * Math.sin(angle));
    context.lineTo(endX - 12 * Math.cos(angle - 0.42), endY - 12 * Math.sin(angle - 0.42));
    context.lineTo(endX - 12 * Math.cos(angle + 0.42), endY - 12 * Math.sin(angle + 0.42));
    context.closePath();
    context.fill();
  }

  function drawScoreboard(state) {
    const home = TEAMS[state.homeTeam];
    const away = TEAMS[state.awayTeam];
    const w = 420, h = 52, x = (FIELD.width - w) / 2, y = 8;
    context.fillStyle = 'rgba(10,14,26,0.88)';
    context.fillRect(x, y, w, h);
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    context.lineWidth = 1;
    context.strokeRect(x, y, w, h);
    text(home.short, x + 16, y + 35, 22, home.color, 'left');
    text(`${state.score.home} – ${state.score.away}`, FIELD.width / 2, y + 37, 26, PALETTE.text, 'center');
    text(away.short, x + w - 16, y + 35, 22, away.color, 'right');
    // Clock backing pill: the clock and half label sit over the crowd band,
    // so they get the same dark pill as the scoreboard instead of floating
    // on crowd dots.
    context.fillStyle = 'rgba(10,14,26,0.88)';
    context.fillRect(x + w + 8, y, 84, h);
    context.strokeRect(x + w + 8, y, 84, h);
    text(clockText(state), x + w + 14, y + 35, 22, PALETTE.text, 'left');
    plain(state.half === 1 ? '1st half' : '2nd half', x + w + 14, y + 52, 12, PALETTE.muted, 'left');
    // Weather as a HUD chip, not tiny grey text: white 17px bold on the same
    // dark pill as the scoreboard (measured >= 4.5:1).
    const chip = weatherChipRect();
    context.fillStyle = 'rgba(10,14,26,0.88)';
    context.fillRect(chip.x, chip.y, chip.w, chip.h);
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    context.lineWidth = 1;
    context.strokeRect(chip.x, chip.y, chip.w, chip.h);
    text(WEATHERS[state.weather].name, chip.x + chip.w / 2, chip.y + 35, 17, PALETTE.text, 'center');
  }

  function drawShootBar(state) {
    if (!state.shooting) return;
    const w = 220, h = 16, x = (FIELD.width - w) / 2, y = FIELD.height - 40;
    context.fillStyle = 'rgba(0,0,0,0.6)';
    context.fillRect(x, y, w, h);
    context.fillStyle = state.shootPower > 0.8 ? PALETTE.shootBar : PALETTE.shootBarFill;
    context.fillRect(x, y, w * state.shootPower, h);
    text('SHOOT', x + w / 2, y - 8, 14, PALETTE.text, 'center');
  }

  function drawMessage(state) {
    if (!state.message) return;
    context.fillStyle = 'rgba(10,14,26,0.8)';
    const w = 560;
    context.fillRect((FIELD.width - w) / 2, 70, w, 44);
    text(state.message, FIELD.width / 2, 100, 22, PALETTE.gold, 'center');
  }

  function drawWeather(state) {
    const w = WEATHERS[state.weather];
    // Under prefers-reduced-motion the rain and snow hold still: the match
    // is still readable, the falling animation is not the information.
    const t = typeof window !== 'undefined' && window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : performance.now();
    if (state.weather === 1) {
      context.strokeStyle = 'rgba(180,200,255,0.5)';
      context.lineWidth = 1;
      for (let i = 0; i < 60; i += 1) {
        const x = (i * 97) % FIELD.width;
        const y = (i * 61 + Math.floor(t / 16)) % FIELD.height;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x - 4, y + 14);
        context.stroke();
      }
    } else if (state.weather === 2) {
      context.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 0; i < 50; i += 1) {
        const x = (i * 113) % FIELD.width;
        const y = (i * 71 + Math.floor(t / 28)) % FIELD.height;
        context.beginPath();
        context.arc(x, y, 2, 0, Math.PI * 2);
        context.fill();
      }
    } else if (state.weather === 3) {
      context.fillStyle = `rgba(200,210,225,${w.fog})`;
      context.fillRect(0, 0, FIELD.width, FIELD.height);
    }
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = 'rgba(255,255,255,0.15)';
    context.strokeRect(x, y, PANEL.width, height);
    text(title, FIELD.width / 2, y + 78, 44, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      plain(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 36, 22, PALETTE.gold, 'center');
  }

  function draw(state, screen, extra) {
    const celebrating = state.phase === PHASE_GOAL;
    const camera = extra && extra.camera ? extra.camera : null;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    // World pass: stands, pitch, players, ball — under the shot camera when
    // one is staged (goal and battle zoom in; kickoff keeps the full pitch).
    if (camera) {
      const t = cameraTransform(canvas.width, canvas.height, camera);
      context.setTransform(t.scale, 0, 0, t.scale, t.tx, t.ty);
    } else {
      context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    }
    drawStands(state, celebrating);
    drawPitch(state);
    if (screen === SCREEN_TITLE) {
      const home = TEAMS[state.homeTeam];
      const away = TEAMS[state.awayTeam];
      drawPanel('NIGHT LEAGUE', [
        `${home.name}  vs  ${away.name}`,
        '5-a-side under the lights · 2 halves · first to 3 wins',
        `${FORMATIONS[state.formation].name} · ${WEATHERS[state.weather].name} · 8 set-piece routines`,
        'Pick teams with 1 / 2 · formation with 3 · weather with 4',
        'Move WASD · Pass Space · Hold Shift to shoot · Tackle Space',
        'Draw at full time goes to penalties',
      ], 'Press Space or click to kick off');
      return;
    }
    if (state.phase === PHASE_KICKOFF) drawFormationLinks(state);
    drawPassLine(state);
    for (const p of state.players) drawPlayer(p, state);
    drawBall(state);
    drawConfetti(state);
    drawWeather(state);
    if (screen !== SCREEN_OVER) drawControlledLabel(state);
    // HUD pass: scoreboard, bars, banners and panels always in the un-zoomed
    // fit transform, so a zoomed shot keeps a full-width, readable HUD.
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawScoreboard(state);
    drawShootBar(state);
    if (state.phase === PHASE_GOAL) {
      // Banner at the top, clear of the action: the ball crossing the line stays visible.
      const banner = goalBannerRect();
      context.fillStyle = 'rgba(10,14,26,0.82)';
      context.fillRect(banner.x, banner.y, banner.w, banner.h);
      text('GOAL!', FIELD.width / 2, 116, 52, PALETTE.gold, 'center');
      text(state.message, FIELD.width / 2, 144, 20, PALETTE.text, 'center');
      return;
    }
    if (state.phase === PHASE_SETPIECE || state.phase === PHASE_KICKOFF) drawMessage(state);
    if (screen === SCREEN_HALFTIME) {
      drawPanel('Half time', [`${TEAMS[state.homeTeam].short} ${state.score.home} – ${state.score.away} ${TEAMS[state.awayTeam].short}`, 'Second half kicks off the other way'], 'Press Space to resume');
    } else if (screen === SCREEN_PENALTIES) {
      const pen = state.penalties;
      const lines = [
        `Penalties  ${pen.home.filter(Boolean).length} – ${pen.away.filter(Boolean).length}`,
        pen.turn === 0 ? 'Your kick: press 1, 2 or 3 (left, centre, right)' : 'Their kick…',
        `Round ${pen.home.length + 1} of ${5}`,
      ];
      drawPanel('Penalty shootout', lines, pen.turn === 0 ? 'Pick a corner' : '');
    } else if (screen === SCREEN_OVER) {
      const home = TEAMS[state.homeTeam];
      const away = TEAMS[state.awayTeam];
      const motmPlayer = state.players[state.motm];
      drawPanel(state.message || 'Full time', [
        `${home.name} ${state.score.home} – ${state.score.away} ${away.name}`,
        `Shots ${state.stats.shotsHome} – ${state.stats.shotsAway} · Saves ${state.stats.saves} · Passes ${state.stats.passes}`,
        `Man of the match: ${motmPlayer ? PLAYER_NAMES[motmPlayer.index] : 'T. Novak'} (#${motmPlayer ? motmPlayer.number : 5}) · ${home.name}`,
        '12 TEAMS · 3 FORMATIONS · 8 SET PLAYS · 4 WEATHERS',
      ], 'Press Space to play again');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The match waits for you.'], 'Press P to resume');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
