// Night League: 5v5 night soccer. 12 teams, 3 formations, 4 weathers,
// 8 set-piece routines, stamina, 2x90s halves, first to 3, penalties on a
// draw with sudden death. AI holds formation, presses in twos, builds up
// and shoots in range; keeper dives with one save roll per shot; the ball
// goes out for real throw-ins, corners and goal kicks.
//
// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. Screens: title, play, halftime, penalties, paused, over. Team, formation and
// weather are picked on the title screen with 1/2/3/4; the match itself
// is WASD + Space + Shift.
//
// ?seed=N fixes the random pattern. ?shot=goal|kickoff|battle|final (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { STEP, TEAMS, FORMATIONS, WEATHERS } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FULLTIME, EVENT_GOAL_AWAY, EVENT_GOAL_HOME, EVENT_HALFTIME, EVENT_KICK, EVENT_PENALTY, EVENT_SAVE, EVENT_WHISTLE, PHASE_FULLTIME, PHASE_GOAL, PHASE_HALFTIME, PHASE_KICKOFF, PHASE_OVER, PHASE_PENALTIES, PHASE_PLAY, PHASE_SETPIECE } from './world.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT_END, ACTION_SHOOT_START, createInput } from './input.js';
import { createRenderer, SCREEN_HALFTIME, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PENALTIES, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.camera ? { camera: scene.camera } : null);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();
  let homeTeam = 0, awayTeam = 3, formation = 1, weather = 0;

  function announce(message) { status.textContent = message; }

  function startMatch() {
    world.reset({ homeTeam, awayTeam, formation, weather });
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.whistle();
    announce(`Kick off: ${TEAMS[homeTeam].name} vs ${TEAMS[awayTeam].name}.`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const taken = input.takeActions();
    const actions = taken.actions;
    const dir = input.direction();

    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) { startMatch(); return; }
      // Title picks: 1 home team, 2 away team, 3 formation, 4 weather.
      // Sync the world state so the title panel shows the picks.
      if (taken.penaltyAim !== null) {
        const pick = taken.penaltyAim + 2;
        if (pick === 1) homeTeam = (homeTeam + 1) % TEAMS.length;
        if (pick === 2) awayTeam = (awayTeam + 1) % TEAMS.length;
        if (pick === 3) formation = (formation + 1) % FORMATIONS.length;
        if (pick === 4) weather = (weather + 1) % WEATHERS.length;
        world.state.homeTeam = homeTeam;
        world.state.awayTeam = awayTeam;
        world.state.formation = formation;
        world.state.weather = weather;
      }
      renderer.draw(world.state, SCREEN_TITLE, null);
      return;
    }

    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (screen === SCREEN_PAUSED) { renderer.draw(world.state, SCREEN_PAUSED, null); return; }

    while (accumulator >= STEP) {
      accumulator -= STEP;
      const w = world.state;
      const ev = world.step(STEP, {
        dx: dir.dx, dy: dir.dy,
        sprint: taken.sprint,
        pass: Boolean(actions & ACTION_PASS),
        shootStart: Boolean(actions & ACTION_SHOOT_START),
        shootEnd: Boolean(actions & ACTION_SHOOT_END),
        confirm: Boolean(actions & ACTION_CONFIRM),
        penalty: w.phase === PHASE_PENALTIES && taken.penaltyAim !== null,
        penaltyAim: taken.penaltyAim,
      });
      if (ev & (EVENT_GOAL_HOME | EVENT_GOAL_AWAY)) { audio.goal(); announce(world.state.message); }
      if (ev & EVENT_KICK) audio.kick();
      if (ev & EVENT_SAVE) audio.save();
      if (ev & EVENT_WHISTLE) audio.whistle();
      if (ev & EVENT_HALFTIME) { screen = SCREEN_HALFTIME; audio.whistle(); announce('Half time.'); }
      if (ev & EVENT_FULLTIME) {
        if (world.state.phase === PHASE_PENALTIES) { screen = SCREEN_PENALTIES; announce(world.state.message); }
        else if (world.state.phase === PHASE_OVER) { screen = SCREEN_OVER; audio.whistle(); announce(world.state.message); }
      }
      if (ev & EVENT_PENALTY) audio.click();
      // Halftime / set-piece confirm resumes.
      if (screen === SCREEN_HALFTIME && (actions & ACTION_CONFIRM)) {
        world.halftimeDone();
        screen = SCREEN_PLAY;
        audio.whistle();
      }
      if (w.phase === PHASE_PENALTIES && screen !== SCREEN_PENALTIES && w.phase === PHASE_PENALTIES) screen = SCREEN_PENALTIES;
      if (w.phase === PHASE_OVER && screen !== SCREEN_OVER) screen = SCREEN_OVER;
      if (screen === SCREEN_OVER && (actions & ACTION_CONFIRM)) { startMatch(); return; }
    }
    renderer.draw(world.state, screen, null);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Night League. Press Space to kick off. 1/2/3 pick teams and formation.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
