// The screenshot scenes behind ?shot=goal|kickoff|battle|final. Each one stages a real
// match state directly (same seed always gives the same frame), paints it twice and
// sets window.__shotReady. The four frames tell four different moments: a goal, the
// kickoff shape, a midfield battle with the pass line visible, and the full-time board.
import { PHASE_GOAL, PHASE_KICKOFF, PHASE_OVER, PHASE_PLAY } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { PITCH } from './config.js';

function midY() { return PITCH.y + PITCH.height / 2; }

export function stageShot(name, world) {
  const s = world.state;
  if (name === 'kickoff') {
    // Clear: the formation must read cleanly. Fog washed it out at
    // contact-sheet scale, so weather variety does not cost readability.
    world.reset({ homeTeam: 0, awayTeam: 3, formation: 1, weather: 0 });
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'goal') {
    world.reset({ homeTeam: 0, awayTeam: 3, formation: 1, weather: 0 });
    s.score = { home: 2, away: 1 };
    s.half = 2;
    s.clock = 67;
    s.phase = PHASE_GOAL;
    s.goalTimer = 2.0;
    s.message = 'Night Owls score!';
    s.goalScorer = 4;
    // Ball just inside the away net, scorer sliding in, keeper beaten, crowd up.
    // The box is crowded for the cover: attackers and defenders converge on
    // the goal, so the frame reads as a goalmouth scramble, not empty grass.
    s.ball.x = PITCH.x + PITCH.width + 14;
    s.ball.y = midY() - 20;
    s.ball.owner = -1;
    s.ball.vx = 0; s.ball.vy = 0;
    const scorer = s.players[4];
    scorer.x = PITCH.x + PITCH.width - 120;
    scorer.y = midY() - 40;
    s.players[9].x = PITCH.x + PITCH.width - 30;
    s.players[9].y = midY() + 60;
    s.players[9].dive = 0.4;
    s.players[3].x = PITCH.x + PITCH.width - 200;
    s.players[3].y = midY() + 80;
    s.players[8].x = PITCH.x + PITCH.width - 240;
    s.players[8].y = midY() - 110;
    s.players[2].x = PITCH.x + PITCH.width - 320;
    s.players[2].y = midY() + 30;
    s.players[7].x = PITCH.x + PITCH.width - 180;
    s.players[7].y = midY() - 90;
    s.players[6].x = PITCH.x + PITCH.width - 340;
    s.players[6].y = midY() - 50;
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'battle') {
    world.reset({ homeTeam: 0, awayTeam: 3, formation: 1, weather: 1 });
    s.score = { home: 1, away: 1 };
    s.half = 1;
    s.clock = 41;
    s.phase = PHASE_PLAY;
    // Home #7 has the ball in midfield, two Storm Riders pressing, teammates spread.
    // Home field players are [1..4], away keeper is [5], away field players [6..9].
    const carrier = s.players[4];
    carrier.x = PITCH.x + PITCH.width * 0.52;
    carrier.y = midY() - 30;
    s.ball.owner = 4;
    s.ball.lastTouch = 4;
    s.controlled = 4;
    s.players[6].x = PITCH.x + PITCH.width * 0.56;
    s.players[6].y = midY() + 10;
    s.players[7].x = PITCH.x + PITCH.width * 0.5;
    s.players[7].y = midY() - 90;
    s.players[2].x = PITCH.x + PITCH.width * 0.22;
    s.players[2].y = midY() + 110;
    s.players[3].x = PITCH.x + PITCH.width * 0.68;
    s.players[3].y = midY() - 120;
    s.players[8].x = PITCH.x + PITCH.width * 0.62;
    s.players[8].y = midY() + 70;
    s.players[9].x = PITCH.x + PITCH.width * 0.38;
    s.players[9].y = midY() - 110;
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // final: snow behind the result board, the fourth weather.
  world.reset({ homeTeam: 0, awayTeam: 3, formation: 1, weather: 2 });
  s.score = { home: 3, away: 2 };
  s.half = 2;
  s.clock = 90;
  s.phase = PHASE_OVER;
  s.message = 'Night Owls win!';
  s.stats = { shotsHome: 11, shotsAway: 8, saves: 4, passes: 86 };
  s.motm = 4;
  return { screen: SCREEN_OVER, best: 0 };
}
