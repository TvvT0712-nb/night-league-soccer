// The match: two 5-a-side teams under lights, a ball with real physics, an AI that
// holds shape and presses, set pieces, and a penalty shootout on a draw. No drawing
// and no browser in here: step() advances one fixed step and returns what happened
// as bit flags, so the caller can react without the world knowing about screens.
import { AI, BALL, FORMATIONS, GOAL, HALF_SECONDS, PENALTY_ROUNDS, PITCH, PLAYER, SET_PIECES, TEAMS, WEATHERS, WIN_GOALS } from './config.js';

export const EVENT_GOAL_HOME = 1;
export const EVENT_GOAL_AWAY = 2;
export const EVENT_HALFTIME = 4;
export const EVENT_FULLTIME = 8;
export const EVENT_WHISTLE = 16;
export const EVENT_KICK = 32;
export const EVENT_SAVE = 64;
export const EVENT_PENALTY = 128;

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_SETPIECE = 'setpiece';
export const PHASE_GOAL = 'goal';
export const PHASE_HALFTIME = 'halftime';
export const PHASE_FULLTIME = 'fulltime';
export const PHASE_PENALTIES = 'penalties';
export const PHASE_OVER = 'over';

const GOAL_TOP = PITCH.y + (PITCH.height - GOAL.height) / 2;
const GOAL_BOTTOM = GOAL_TOP + GOAL.height;
const HOME_GOAL_X = PITCH.x;
const AWAY_GOAL_X = PITCH.x + PITCH.width;

function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

export function createWorld(random) {
  const state = {
    phase: PHASE_KICKOFF,
    half: 1,
    clock: 0,
    score: { home: 0, away: 0 },
    homeTeam: 0,
    awayTeam: 3,
    formation: 1,
    weather: 0,
    setPiece: '',
    message: '',
    goalScorer: -1,
    goalTimer: 0,
    players: [],
    ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, lastTouch: -1, loose: 0 },
    controlled: 4,
    shootPower: 0,
    shooting: false,
    penalties: { round: 0, home: [], away: [], turn: 0, over: false },
    stats: { shotsHome: 0, shotsAway: 0, saves: 0, passes: 0 },
    motm: 4,
  };

  function makePlayers() {
    const list = [];
    for (let team = 0; team < 2; team += 1) {
      const spots = FORMATIONS[state.formation].spots;
      for (let i = 0; i < 5; i += 1) {
        list.push({
          team, index: i, number: i === 0 ? 1 : i + 1,
          keeper: i === 0,
          x: 0, y: 0, vx: 0, vy: 0,
          // Facing direction (radians): home attacks right, away left.
          // Updated in movePlayer whenever the player moves; the renderer
          // offsets the head toward it so the figure reads as running.
          face: team === 0 ? 0 : Math.PI,
          stamina: PLAYER.staminaMax,
          spotX: spots[i][0], spotY: spots[i][1],
          tackleCd: 0, passCd: 0, shootCd: 0, dive: 0, saveCd: 0,
        });
      }
    }
    return list;
  }

  function placeForKickoff(kickTeam) {
    const spots = FORMATIONS[state.formation].spots;
    for (const p of state.players) {
      // Kickoff: compress the formation into the team's own half, so no one
      // starts across the halfway line. (The full-pitch spotX/spotY stay as
      // the formation shape players drift back to during play.)
      const fx = p.team === 0 ? spots[p.index][0] * 0.5 : 1 - spots[p.index][0] * 0.5;
      const fy = spots[p.index][1];
      p.x = PITCH.x + fx * PITCH.width;
      p.y = PITCH.y + fy * PITCH.height;
      p.vx = 0; p.vy = 0; p.dive = 0;
      if (p.keeper) {
        p.x = p.team === 0 ? HOME_GOAL_X + 18 : AWAY_GOAL_X - 18;
        p.y = PITCH.y + PITCH.height / 2;
      }
    }
    const kicker = state.players[kickTeam === 0 ? 4 : 9];
    kicker.x = PITCH.x + PITCH.width / 2 - 14;
    kicker.y = PITCH.y + PITCH.height / 2;
    state.ball.x = PITCH.x + PITCH.width / 2;
    state.ball.y = PITCH.y + PITCH.height / 2;
    state.ball.z = 0; state.ball.vx = 0; state.ball.vy = 0; state.ball.vz = 0;
    state.ball.owner = kicker.team * 5 + kicker.index;
    state.ball.lastTouch = state.ball.owner;
    state.ball.loose = 0;
    state.controlled = state.ball.owner;
  }

  function reset(setup) {
    if (setup) {
      state.homeTeam = setup.homeTeam ?? 0;
      state.awayTeam = setup.awayTeam ?? 3;
      state.formation = setup.formation ?? 1;
      state.weather = setup.weather ?? 0;
    }
    state.phase = PHASE_KICKOFF;
    state.half = 1;
    state.clock = 0;
    state.score = { home: 0, away: 0 };
    state.setPiece = '';
    state.message = '';
    state.goalScorer = -1;
    state.goalTimer = 0;
    state.shootPower = 0;
    state.shooting = false;
    state.penalties = { round: 0, home: [], away: [], turn: 0, over: false };
    state.stats = { shotsHome: 0, shotsAway: 0, saves: 0, passes: 0 };
    state.players = makePlayers();
    placeForKickoff(0);
  }

  function teamOf(pid) { return pid < 5 ? 0 : 1; }
  function player(pid) { return state.players[pid]; }
  function ballOwner() { return state.ball.owner >= 0 ? state.players[state.ball.owner] : null; }
  function weather() { return WEATHERS[state.weather]; }

  function speedOf(p) {
    const team = TEAMS[p.team === 0 ? state.homeTeam : state.awayTeam];
    let s = PLAYER.walkSpeed * team.speed * weather().playerSpeed;
    if (p.stamina < 25) s *= PLAYER.tiredSpeed;
    return s;
  }

  function movePlayer(p, tx, ty, dt, sprint) {
    const dx = tx - p.x, dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 2) return;
    let sp = speedOf(p);
    if (sprint && p.stamina > 0) {
      sp = PLAYER.sprintSpeed * (TEAMS[p.team === 0 ? state.homeTeam : state.awayTeam].speed) * weather().playerSpeed;
      p.stamina = Math.max(0, p.stamina - PLAYER.sprintDrain * dt);
    } else {
      p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.recover * dt);
    }
    p.x += (dx / d) * sp * dt;
    p.y += (dy / d) * sp * dt;
    p.face = Math.atan2(dy, dx);
    p.x = clamp(p.x, PITCH.x - 30, PITCH.x + PITCH.width + 30);
    p.y = clamp(p.y, PITCH.y - 20, PITCH.y + PITCH.height + 20);
  }

  function nearestTeammate(pid, fx, fy) {
    const me = state.players[pid];
    let best = -1, bestScore = -1;
    for (const p of state.players) {
      if (p.team !== me.team || p.index === me.index) continue;
      const d = dist(me.x, me.y, p.x, p.y);
      if (d < 30) continue;
      let score = 1 / (1 + d / 200);
      if (fx !== undefined) {
        const dot = ((p.x - me.x) * fx + (p.y - me.y) * fy) / (d || 1);
        score += Math.max(0, dot) * 0.8;
      }
      if (score > bestScore) { bestScore = score; best = p.team * 5 + p.index; }
    }
    return best;
  }

  function passBall(pid, targetPid) {
    const me = state.players[pid];
    const t = state.players[targetPid];
    if (!t || me.passCd > 0) return false;
    const d = dist(me.x, me.y, t.x, t.y);
    const lead = AI.passLead;
    const tx = t.x + (t.vx || 0) * lead, ty = t.y + (t.vy || 0) * lead;
    const dd = Math.hypot(tx - me.x, ty - me.y);
    const sp = Math.min(BALL.passSpeed, 260 + dd * 1.4);
    state.ball.vx = ((tx - me.x) / dd) * sp;
    state.ball.vy = ((ty - me.y) / dd) * sp;
    state.ball.vz = 0;
    state.ball.owner = -1;
    state.ball.loose = 0.6;
    state.ball.lastTouch = pid;
    me.passCd = PLAYER.passCooldown;
    state.stats.passes += 1;
    return true;
  }

  function shootBall(pid, power) {
    const me = state.players[pid];
    if (me.shootCd > 0) return false;
    const attackingRight = me.team === 0;
    const gx = attackingRight ? AWAY_GOAL_X : HOME_GOAL_X;
    const gy = PITCH.y + PITCH.height / 2 + (random() - 0.5) * GOAL.height * 0.7;
    const dx = gx - me.x, dy = gy - me.y;
    const d = Math.hypot(dx, dy);
    const team = TEAMS[me.team === 0 ? state.homeTeam : state.awayTeam];
    const sp = BALL.shootSpeed * (0.55 + power * 0.6) * team.power;
    state.ball.vx = (dx / d) * sp;
    state.ball.vy = (dy / d) * sp;
    state.ball.vz = 120 + power * 260;
    state.ball.owner = -1;
    state.ball.loose = 1.2;
    state.ball.lastTouch = pid;
    me.shootCd = PLAYER.shootCooldown;
    if (me.team === 0) state.stats.shotsHome += 1; else state.stats.shotsAway += 1;
    return true;
  }

  function tackle(pid) {
    const me = state.players[pid];
    if (me.tackleCd > 0 || state.ball.owner < 0) return false;
    const owner = state.players[state.ball.owner];
    if (owner.team === me.team) return false;
    if (dist(me.x, me.y, owner.x, owner.y) < PLAYER.tackleRange + 14) {
      if (random() > AI.mistake) {
        state.ball.owner = pid;
        state.ball.lastTouch = pid;
        state.controlled = pid;
        me.tackleCd = PLAYER.tackleCooldown;
        return true;
      }
    }
    me.tackleCd = PLAYER.tackleCooldown;
    return false;
  }

  function kickoffAfterGoal(scoringTeam) {
    state.goalTimer = 2.2;
    state.phase = PHASE_GOAL;
    state.message = scoringTeam === 0 ? `${TEAMS[state.homeTeam].name} score!` : `${TEAMS[state.awayTeam].name} score!`;
  }

  // Each of the 8 set-piece routines is a real, distinct setup: the named
  // routine picks where the attackers and defenders stand, so the 8 names in
  // the title are 8 different plays, not one generic repositioning.
  const SET_PIECE_SHAPES = {
    'Near-post flick': { atk: [0.86, 0.42, 0.82, 0.58], def: [0.78, 0.5, 0.72, 0.34] },
    'Far-post header': { atk: [0.88, 0.62, 0.84, 0.4], def: [0.8, 0.56, 0.74, 0.68] },
    'Short corner': { atk: [0.7, 0.3, 0.78, 0.5], def: [0.62, 0.42, 0.58, 0.6] },
    'Edge-of-box shot': { atk: [0.72, 0.5, 0.66, 0.3], def: [0.6, 0.5, 0.56, 0.66] },
    'Back-post run': { atk: [0.9, 0.66, 0.86, 0.34], def: [0.82, 0.6, 0.76, 0.42] },
    'Crowd the keeper': { atk: [0.9, 0.44, 0.9, 0.56, 0.86, 0.5], def: [0.84, 0.5, 0.8, 0.38] },
    'Pull-back cross': { atk: [0.68, 0.62, 0.74, 0.38], def: [0.6, 0.56, 0.56, 0.4] },
    'Dummy run': { atk: [0.8, 0.3, 0.7, 0.66], def: [0.72, 0.44, 0.64, 0.58] },
  };
  function setPiece(kind, takerTeam, x, y) {
    state.phase = PHASE_SETPIECE;
    state.setPiece = SET_PIECES[Math.floor(random() * SET_PIECES.length)];
    state.message = `${kind} — ${state.setPiece}`;
    const taker = state.players[takerTeam * 5 + 4];
    taker.x = x; taker.y = y;
    state.ball.x = x; state.ball.y = y;
    state.ball.z = 0; state.ball.vx = 0; state.ball.vy = 0; state.ball.vz = 0;
    state.ball.owner = taker.team * 5 + taker.index;
    state.ball.lastTouch = state.ball.owner;
    state.controlled = state.ball.owner;
    // The named routine sets the shape: attackers and defenders take the
    // routine's spots (mirrored for the away team), instead of a generic blob.
    const shape = SET_PIECE_SHAPES[state.setPiece] || SET_PIECE_SHAPES['Near-post flick'];
    const atkSpots = shape.atk, defSpots = shape.def;
    let ai = 0, di = 0;
    for (const p of state.players) {
      if (p.index === 4 && p.team === takerTeam) continue;
      if (p.keeper) continue;
      const isAtk = p.team === takerTeam;
      const spots = isAtk ? atkSpots : defSpots;
      const si = isAtk ? (ai++ % (spots.length / 2)) : (di++ % (spots.length / 2));
      const fx = spots[si * 2], fy = spots[si * 2 + 1];
      // Mirror by the team TAKING the set piece (which goal is being
      // attacked), not by each player's own team: mirroring per player put
      // the defending team at the wrong end of the pitch, next to the
      // corner taker instead of the goal they defend.
      const fxm = takerTeam === 0 ? fx : 1 - fx;
      p.x = PITCH.x + fxm * PITCH.width + (random() - 0.5) * 24;
      p.y = PITCH.y + fy * PITCH.height + (random() - 0.5) * 24;
    }
  }

  function outOfBounds() {
    const b = state.ball;
    if (b.owner >= 0) return;
    const last = b.lastTouch;
    const lastTeam = teamOf(last);
    if (b.y < PITCH.y - 6 || b.y > PITCH.y + PITCH.height + 6) {
      const x = clamp(b.x, PITCH.x + 40, PITCH.x + PITCH.width - 40);
      const y = b.y < PITCH.y ? PITCH.y + 4 : PITCH.y + PITCH.height - 4;
      setPiece('Throw-in', 1 - lastTeam, x, y);
      return true;
    }
    if (b.x < HOME_GOAL_X - 6 || b.x > AWAY_GOAL_X + 6) {
      const attackingRight = b.x > AWAY_GOAL_X;
      const goalY = b.y > GOAL_TOP && b.y < GOAL_BOTTOM;
      if (!goalY) {
        if (lastTeam === (attackingRight ? 0 : 1)) {
          // Attacker last touched it and it went out over the goal line:
          // goal kick for the defending team, ball in the goal area.
          const gx = attackingRight ? AWAY_GOAL_X - 60 : HOME_GOAL_X + 60;
          setPiece('Goal kick', 1 - lastTeam, gx, PITCH.y + PITCH.height / 2);
        } else {
          // Defender last touched it and it went out over the goal line:
          // corner for the attacking team, ball at the corner.
          const cx = attackingRight ? AWAY_GOAL_X - 14 : HOME_GOAL_X + 14;
          const cy = b.y < PITCH.y + PITCH.height / 2 ? PITCH.y + 14 : PITCH.y + PITCH.height - 14;
          setPiece('Corner', 1 - lastTeam, cx, cy);
        }
        return true;
      }
    }
    return false;
  }

  function goalCheck() {
    const b = state.ball;
    if (b.owner >= 0) return 0;
    if (b.z > 60) return 0;
    if (b.x < HOME_GOAL_X - 4 && b.y > GOAL_TOP && b.y < GOAL_BOTTOM) return EVENT_GOAL_AWAY;
    if (b.x > AWAY_GOAL_X + 4 && b.y > GOAL_TOP && b.y < GOAL_BOTTOM) return EVENT_GOAL_HOME;
    return 0;
  }

  function aiStep(dt) {
    const b = state.ball;
    const owner = ballOwner();
    for (const p of state.players) {
      if (p.team === 0 && p.index === state.controlled - 0 && state.controlled < 5) continue;
      if (p.keeper) {
        const gx = p.team === 0 ? HOME_GOAL_X + 18 : AWAY_GOAL_X - 18;
        const gy = PITCH.y + PITCH.height / 2 + clamp((b.y - (PITCH.y + PITCH.height / 2)) * 0.35, -50, 50);
        movePlayer(p, gx, gy, dt, false);
        continue;
      }
      if (owner && owner.team === p.team) {
        // Teammate of the ball carrier: hold shape, drift toward goal side.
        const fx = p.team === 0 ? p.spotX : 1 - p.spotX;
        const tx = PITCH.x + (fx + (b.x - PITCH.x) / PITCH.width * 0.25) * PITCH.width;
        const ty = PITCH.y + p.spotY * PITCH.height + (b.y - (PITCH.y + PITCH.height / 2)) * 0.2;
        movePlayer(p, tx, ty, dt, false);
      } else if (owner) {
        // Defending: nearest two press, rest hold shape.
        const d = dist(p.x, p.y, b.x, b.y);
        const pressers = state.players.filter(q => q.team === p.team && !q.keeper)
          .sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y)).slice(0, 2);
        if (pressers.includes(p)) {
          movePlayer(p, b.x, b.y, dt, d > 120);
        } else {
          const fx = p.team === 0 ? p.spotX : 1 - p.spotX;
          movePlayer(p, PITCH.x + fx * PITCH.width, PITCH.y + p.spotY * PITCH.height, dt, false);
        }
      } else {
        // Loose ball: nearest player chases.
        const chasers = state.players.filter(q => !q.keeper)
          .sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y)).slice(0, 2);
        if (chasers.includes(p)) movePlayer(p, b.x, b.y, dt, true);
      }
    }
    // AI ball carrier decisions (away team, and home team when not controlled).
    if (owner && owner.team === 1) aiCarrier(owner, dt);
    if (owner && owner.team === 0 && state.controlled !== state.ball.owner) aiCarrier(owner, dt);
  }

  function aiCarrier(p, dt) {
    const b = state.ball;
    const attackingRight = p.team === 0;
    const gx = attackingRight ? AWAY_GOAL_X : HOME_GOAL_X;
    const dGoal = dist(p.x, p.y, gx, PITCH.y + PITCH.height / 2);
    const nearestFoe = Math.min(...state.players.filter(q => q.team !== p.team).map(q => dist(p.x, p.y, q.x, q.y)));
    // Shoot only when in range: no more long-shot spam from 260 out.
    if (dGoal < 230 && p.shootCd <= 0) {
      shootBall(p.team * 5 + p.index, 0.5 + random() * 0.5);
      return;
    }
    // Pressured: pass out to the best forward option.
    if (nearestFoe < 46 && p.passCd <= 0) {
      const t = nearestTeammate(p.team * 5 + p.index, attackingRight ? 1 : -1, 0);
      if (t >= 0) { passBall(p.team * 5 + p.index, t); return; }
    }
    // Build up: if a teammate is clearly further forward, feed them instead
    // of dribbling straight at the goal alone.
    if (dGoal >= 230 && p.passCd <= 0) {
      let best = -1, bestGain = 120;
      for (const q of state.players) {
        if (q.team !== p.team || q.index === p.index || q.keeper) continue;
        const qGoal = dist(q.x, q.y, gx, PITCH.y + PITCH.height / 2);
        const gain = dGoal - qGoal;
        if (gain > bestGain) { bestGain = gain; best = q.team * 5 + q.index; }
      }
      if (best >= 0) { passBall(p.team * 5 + p.index, best); return; }
    }
    movePlayer(p, gx, PITCH.y + PITCH.height / 2 + (random() - 0.5) * 120, dt, false);
  }

  function ballStep(dt) {
    const b = state.ball;
    const w = weather();
    if (b.owner >= 0) {
      const o = state.players[b.owner];
      b.x = o.x + (o.team === 0 ? 18 : -18);
      b.y = o.y + 6;
      b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0;
      return;
    }
    const fr = Math.pow(BALL.friction * w.ballFriction, dt * 60);
    b.vx *= fr; b.vy *= fr;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.z > 0 || b.vz !== 0) {
      b.vz -= 520 * dt;
      b.z += b.vz * dt;
      if (b.z <= 0) { b.z = 0; b.vz = 0; }
    }
    const sp = Math.hypot(b.vx, b.vy);
    if (sp < 12) { b.vx = 0; b.vy = 0; }
    // Pick up a loose ball — but never a ball already past the goal line in
    // the mouth: that is a goal, not a pickup.
    const pastLine = (b.x < HOME_GOAL_X - 4 || b.x > AWAY_GOAL_X + 4) && b.y > GOAL_TOP && b.y < GOAL_BOTTOM;
    if (!pastLine && (b.loose <= 0 || sp < 60)) {
      for (const p of state.players) {
        if (dist(p.x, p.y, b.x, b.y) < PLAYER.radius + BALL.radius + 4) {
          if (p.keeper && Math.abs(b.vx) > 300) continue;
          b.owner = p.team * 5 + p.index;
          b.lastTouch = b.owner;
          if (p.team === 0) state.controlled = b.owner;
          b.vx = 0; b.vy = 0; b.vz = 0; b.z = 0;
          break;
        }
      }
    } else {
      b.loose -= dt;
    }
    // Goalkeeper save on a fast ball near the line. One roll per shot: the
    // save cooldown is set on ANY attempt (make or miss), so a fast ball
    // does not get re-rolled every step while it crosses the zone.
    for (const p of state.players) {
      if (!p.keeper || p.dive > 0 || p.saveCd > 0) continue;
      const gx = p.team === 0 ? HOME_GOAL_X : AWAY_GOAL_X;
      if (Math.abs(b.x - gx) < 90 && Math.abs(b.y - p.y) < 90 && Math.hypot(b.vx, b.vy) > 320) {
        p.saveCd = 1.0;
        if (random() < AI.keeperReaction) {
          p.dive = 0.5;
          b.vx = -b.vx * 0.4;
          b.vy = (random() - 0.5) * 420;
          b.vz = 140;
          b.lastTouch = p.team * 5 + p.index;
          state.stats.saves += 1;
        }
      }
    }
    // No wall bounce: a ball that crosses the frame goes out, and
    // outOfBounds() restarts it as a throw-in / corner / goal kick, so the
    // set-piece routines actually happen. (The goal mouth stays open: a
    // ball through it is a goal, checked in step(), not a bounce.)
  }

  function step(dt, input) {
    let events = 0;
    for (const p of state.players) {
      if (p.tackleCd > 0) p.tackleCd -= dt;
      if (p.passCd > 0) p.passCd -= dt;
      if (p.shootCd > 0) p.shootCd -= dt;
      if (p.saveCd > 0) p.saveCd -= dt;
      if (p.dive > 0) p.dive -= dt;
    }
    if (state.phase === PHASE_GOAL) {
      state.goalTimer -= dt;
      if (state.goalTimer <= 0) {
        if (state.score.home >= WIN_GOALS || state.score.away >= WIN_GOALS) {
          endMatch();
          events |= EVENT_FULLTIME;
        } else {
          placeForKickoff(state.score.home > state.score.away ? 1 : 0);
          state.phase = PHASE_KICKOFF;
          events |= EVENT_WHISTLE;
        }
      }
      return events;
    }
    if (state.phase === PHASE_KICKOFF || state.phase === PHASE_SETPIECE) {
      if (input.confirm) {
        state.phase = PHASE_PLAY;
        events |= EVENT_WHISTLE;
      }
      return events;
    }
    if (state.phase !== PHASE_PLAY && state.phase !== PHASE_PENALTIES) return events;
    if (state.phase === PHASE_PENALTIES) return stepPenalties(dt, input);

    state.clock += dt;
    const halfEnd = HALF_SECONDS;
    if (state.clock >= halfEnd) {
      if (state.half === 1) {
        state.half = 2;
        state.clock = 0;
        state.phase = PHASE_HALFTIME;
        events |= EVENT_HALFTIME;
        return events;
      }
      endMatch();
      events |= EVENT_FULLTIME;
      return events;
    }

    // Controlled player: input moves the nearest home player to the ball.
    const owner = ballOwner();
    if (owner && owner.team === 1) {
      let best = -1, bd = 1e9;
      for (const p of state.players) {
        if (p.team !== 0 || p.keeper) continue;
        const d = dist(p.x, p.y, state.ball.x, state.ball.y);
        if (d < bd) { bd = d; best = p.team * 5 + p.index; }
      }
      if (best >= 0) state.controlled = best;
    }
    const ctrl = state.players[state.controlled];
    if (ctrl && input) {
      movePlayer(ctrl, ctrl.x + input.dx * 60, ctrl.y + input.dy * 60, dt, input.sprint);
      if (input.pass) {
        if (state.ball.owner === state.controlled) {
          const t = nearestTeammate(state.controlled, input.dx, input.dy);
          if (t >= 0) passBall(state.controlled, t);
        } else {
          tackle(state.controlled);
        }
      }
      if (input.shootStart) state.shooting = true;
      if (state.shooting) {
        state.shootPower = Math.min(1, state.shootPower + dt * 1.4);
        if (input.shootEnd && state.ball.owner === state.controlled) {
          shootBall(state.controlled, state.shootPower);
          state.shooting = false;
          state.shootPower = 0;
          events |= EVENT_KICK;
        }
      }
    }

    aiStep(dt);
    ballStep(dt);

    // Goal!
    const b = state.ball;
    if (b.owner < 0 && b.z <= 60) {
      if (b.x < HOME_GOAL_X - 4 && b.y > GOAL_TOP && b.y < GOAL_BOTTOM) {
        state.score.away += 1;
        state.goalScorer = b.lastTouch;
        kickoffAfterGoal(1);
        events |= EVENT_GOAL_AWAY;
        return events;
      }
      if (b.x > AWAY_GOAL_X + 4 && b.y > GOAL_TOP && b.y < GOAL_BOTTOM) {
        state.score.home += 1;
        state.goalScorer = b.lastTouch;
        kickoffAfterGoal(0);
        events |= EVENT_GOAL_HOME;
        return events;
      }
    }
    if (outOfBounds()) events |= EVENT_WHISTLE;
    return events;
  }

  function endMatch() {
    if (state.score.home === state.score.away) {
      state.phase = PHASE_PENALTIES;
      state.penalties = { round: 0, home: [], away: [], turn: 0, over: false };
      state.message = 'Full time — level. Penalties decide it.';
    } else {
      state.phase = PHASE_OVER;
      state.message = state.score.home > state.score.away ? `${TEAMS[state.homeTeam].name} win!` : `${TEAMS[state.awayTeam].name} win!`;
      let best = -1, bs = -1;
      for (const p of state.players) {
        if (p.team !== 0) continue;
        const s = p.index === state.goalScorer % 5 ? 3 : 0;
        if (s > bs) { bs = s; best = p.team * 5 + p.index; }
      }
      state.motm = best >= 0 ? best : 4;
    }
  }

  function checkPenaltiesEnd() {
    const pen = state.penalties;
    const h = pen.home.filter(Boolean).length;
    const a = pen.away.filter(Boolean).length;
    const played = pen.home.length;
    const roundComplete = pen.home.length === pen.away.length;
    const winMsg = h > a
      ? `${TEAMS[state.homeTeam].name} win on penalties ${h}–${a}!`
      : `${TEAMS[state.awayTeam].name} win on penalties ${a}–${h}!`;
    // At/after 5 rounds: sudden death. End only at a round boundary with a
    // leader; a tie keeps going instead of stranding the game with no winner.
    if (played >= PENALTY_ROUNDS) {
      if (roundComplete && h !== a) {
        pen.over = true;
        state.phase = PHASE_OVER;
        state.message = winMsg;
        return EVENT_FULLTIME;
      }
      return 0;
    }
    // Early win: a side wins once the other cannot catch up even by scoring
    // every remaining kick. Count each side's OWN remaining kicks: after a
    // home kick (mid-round) the away side still has this round's kick plus
    // the rest, so a shared "rounds left" number ended it a kick too early
    // when the lead was exactly the away side's remaining kicks.
    if (played >= 3) {
      const homeLeft = PENALTY_ROUNDS - pen.home.length;
      const awayLeft = PENALTY_ROUNDS - pen.away.length;
      if (h > a + awayLeft || a > h + homeLeft) {
        pen.over = true;
        state.phase = PHASE_OVER;
        state.message = winMsg;
        return EVENT_FULLTIME;
      }
    }
    return 0;
  }

  function stepPenalties(dt, input) {
    const pen = state.penalties;
    if (pen.over) return 0;
    // Each kick: the taker picks a corner, the keeper dives. Player kicks on home turns.
    // Clamp the aim to left/centre/right: key 4 cycles weather on the title
    // screen and must not become a fourth, always-scoring aim here.
    if (input && input.penalty && pen.turn === 0) {
      const aim = Math.max(-1, Math.min(1, input.penaltyAim ?? 0));
      const keeperDive = Math.floor(random() * 3) - 1;
      const scored = aim !== keeperDive;
      pen.home.push(scored);
      pen.turn = 1;
      pen.round += 1;
      // A home kick can already decide it (unassailable lead): check now.
      return checkPenaltiesEnd() || EVENT_PENALTY;
    }
    if (pen.turn === 1) {
      const aim = Math.floor(random() * 3) - 1;
      const keeperDive = Math.floor(random() * 3) - 1;
      pen.away.push(aim !== keeperDive);
      pen.turn = 0;
      // The shootout can end after the away kick: check now, not on a
      // later quiet step (a player mashing keys would otherwise run past
      // the 5-round limit with no end).
      return checkPenaltiesEnd() || EVENT_PENALTY;
    }
    return checkPenaltiesEnd();
  }

  function halftimeDone() {
    state.phase = PHASE_KICKOFF;
    placeForKickoff(1);
  }

  reset();
  return { state, reset, step, halftimeDone, placeForKickoff, passBall, shootBall, tackle, nearestTeammate };
}
