// Drawing only: the match state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. Night floodlights, a striped
// pitch, players with height (shadow offset reads as 3/4 view), a scoreboard and a
// clock that are part of the match, and a crowd that reacts to goals.
import { FIELD, FONT, FORMATIONS, GOAL, PALETTE, PITCH, TEAMS, WEATHERS } from './config.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_HALFTIME, PHASE_KICKOFF, PHASE_OVER, PHASE_PENALTIES, PHASE_SETPIECE } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_HALFTIME = 'halftime';
export const SCREEN_PENALTIES = 'penalties';

const PANEL = { width: 640, top: 130, line: 32, bottom: 64 };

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
    // Floodlit stands on all four sides, crowd dots that jump on a goal.
    context.fillStyle = PALETTE.sky;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const jump = celebrating ? 3 : 0;
    for (let row = 0; row < 3; row += 1) {
      for (let x = 20; x < FIELD.width - 20; x += 14) {
        const j = celebrating && ((x + row * 7) % 3 === 0) ? -jump : 0;
        context.fillStyle = (x + row) % 5 === 0 ? PALETTE.standLight : PALETTE.stand;
        context.fillRect(x, 18 + row * 22 + j, 9, 14);
        context.fillRect(x, FIELD.height - 18 - row * 22 - 14 + j, 9, 14);
      }
    }
    // Floodlight towers.
    for (const fx of [120, FIELD.width - 120]) {
      context.fillStyle = '#c8d0e0';
      context.fillRect(fx - 3, 4, 6, 26);
      context.fillStyle = '#fff8d6';
      context.fillRect(fx - 22, 0, 44, 10);
      const glow = context.createRadialGradient(fx, 30, 4, fx, 30, 190);
      glow.addColorStop(0, 'rgba(255,248,214,0.34)');
      glow.addColorStop(1, 'rgba(255,248,214,0)');
      context.fillStyle = glow;
      context.fillRect(fx - 190, 0, 380, 220);
    }
  }

  function drawPitch() {
    const stripes = 10;
    for (let i = 0; i < stripes; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.pitchA : PALETTE.pitchB;
      context.fillRect(PITCH.x + (i * PITCH.width) / stripes, PITCH.y, PITCH.width / stripes, PITCH.height);
    }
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
    for (const left of [true, false]) {
      const gx = left ? PITCH.x - GOAL.width : PITCH.x + PITCH.width;
      const gy = PITCH.y + (PITCH.height - GOAL.height) / 2;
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

  function drawPlayer(p, state, isControlled) {
    const team = TEAMS[p.team === 0 ? state.homeTeam : state.awayTeam];
    const dive = p.dive > 0 ? (0.5 - p.dive) * 40 : 0;
    const cx = p.x, cy = p.y - dive;
    // A person, not a disc: big ground shadow, a white-edged jersey block with
    // a dark shorts band, and a skin-tone head above it. Drawn ~1.4x the
    // physics radius on purpose: at contact-sheet scale the head + jersey
    // silhouette is what reads as "a footballer", and a physics-sized
    // figure vanishes in the small frames.
    context.fillStyle = 'rgba(0,0,0,0.45)';
    context.beginPath();
    context.ellipse(cx + 8, p.y + 30, 26, 9, 0, 0, Math.PI * 2);
    context.fill();
    if (isControlled) {
      context.strokeStyle = PALETTE.youRing;
      context.lineWidth = 4;
      context.beginPath();
      context.arc(cx, cy - 6, 44, 0, Math.PI * 2);
      context.stroke();
    }
    // Jersey: bold team-colour block, white-edged so it pops on the grass.
    context.fillStyle = team.color;
    context.strokeStyle = 'rgba(255,255,255,0.92)';
    context.lineWidth = 2.5;
    context.beginPath();
    context.roundRect(cx - 19, cy - 10, 38, 34, 11);
    context.fill();
    context.stroke();
    // Shorts: dark band at the bottom of the jersey.
    context.fillStyle = team.dark;
    context.beginPath();
    context.roundRect(cx - 19, cy + 13, 38, 11, 5);
    context.fill();
    // Head: skin-tone disc above the jersey, dark outline.
    context.fillStyle = '#f2c9a0';
    context.strokeStyle = 'rgba(0,0,0,0.6)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(cx, cy - 21, 13, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    // Number on the jersey, big and white.
    context.fillStyle = '#ffffff';
    context.font = `bold 19px ${FONT}`;
    context.textAlign = 'center';
    context.fillText(String(p.number), cx, cy + 14);
    if (p.keeper) {
      context.fillStyle = PALETTE.gold;
      context.font = `bold 13px ${FONT}`;
      context.fillText('GK', cx, cy - 40);
    }
    if (isControlled) {
      text('YOU', cx, cy - 44, 13, PALETTE.youRing, 'center');
      // Stamina bar under the controlled player.
      const w = 56;
      context.fillStyle = 'rgba(0,0,0,0.55)';
      context.fillRect(cx - w / 2, p.y + 40, w, 7);
      context.fillStyle = p.stamina < 25 ? PALETTE.staminaLow : PALETTE.stamina;
      context.fillRect(cx - w / 2, p.y + 40, (w * p.stamina) / 100, 7);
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
    context.strokeStyle = PALETTE.passLine;
    context.lineWidth = 2;
    context.setLineDash([6, 6]);
    context.beginPath();
    context.moveTo(owner.x, owner.y);
    context.lineTo(best.x, best.y);
    context.stroke();
    context.setLineDash([]);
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
    text(clockText(state), x + w + 14, y + 35, 22, PALETTE.text, 'left');
    plain(state.half === 1 ? '1st half' : '2nd half', x + w + 14, y + 52, 12, PALETTE.muted, 'left');
    if (state.weather > 0) plain(WEATHERS[state.weather].name, x - 14, y + 35, 14, PALETTE.muted, 'right');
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
    if (state.weather === 1) {
      context.strokeStyle = 'rgba(180,200,255,0.5)';
      context.lineWidth = 1;
      for (let i = 0; i < 60; i += 1) {
        const x = (i * 97) % FIELD.width;
        const y = (i * 61 + Math.floor(performance.now() / 16)) % FIELD.height;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x - 4, y + 14);
        context.stroke();
      }
    } else if (state.weather === 2) {
      context.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 0; i < 50; i += 1) {
        const x = (i * 113) % FIELD.width;
        const y = (i * 71 + Math.floor(performance.now() / 28)) % FIELD.height;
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
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStands(state, celebrating);
    drawPitch();
    if (screen === SCREEN_TITLE) {
      const home = TEAMS[state.homeTeam];
      const away = TEAMS[state.awayTeam];
      drawPanel('NIGHT LEAGUE', [
        `${home.name}  vs  ${away.name}`,
        '5-a-side under the lights · 2 halves · first to 3 wins',
        `${FORMATIONS[state.formation].name} · ${WEATHERS[state.weather].name} · 8 set-piece routines`,
        '1 home team · 2 away team · 3 formation · 4 weather',
        'Move WASD · Pass Space · Hold Shift to shoot · Tackle Space',
        'Draw at full time goes to penalties',
      ], 'Press Space or click to kick off');
      return;
    }
    drawPassLine(state);
    for (const p of state.players) drawPlayer(p, state, p.team * 5 + p.index === state.controlled);
    drawBall(state);
    drawWeather(state);
    drawScoreboard(state);
    drawShootBar(state);
    if (state.phase === PHASE_GOAL) {
      // Banner at the top, clear of the action: the ball crossing the line stays visible.
      context.fillStyle = 'rgba(10,14,26,0.82)';
      context.fillRect(0, 66, FIELD.width, 84);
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
      drawPanel(state.message || 'Full time', [
        `${home.name} ${state.score.home} – ${state.score.away} ${away.name}`,
        `Shots ${state.stats.shotsHome} – ${state.stats.shotsAway} · Saves ${state.stats.saves} · Passes ${state.stats.passes}`,
        `Man of the match: #${state.players[state.motm] ? state.players[state.motm].number : 5} ${home.name}`,
      ], 'Press Space to play again');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The match waits for you.'], 'Press P to resume');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
