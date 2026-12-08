// The screenshot scenes behind ?shot=goal|kickoff|battle|final. Each one stages a real
// match state directly (same seed always gives the same frame), paints it twice and
// sets window.__shotReady. The four frames tell four different moments: a goal, the
// kickoff shape, a midfield battle with the pass line visible, and the full-time board.
import { PHASE_GOAL, PHASE_KICKOFF, PHASE_OVER, PHASE_PLAY, PHASE_SETPIECE } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { PITCH, PLAYER_NAMES } from './config.js';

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
    s.message = `${PLAYER_NAMES[4]} scores for Night Owls!`;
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
    // The away keeper is players[5] (team 1, index 0): full dive toward the
    // ball, beaten. (An earlier staging dived players[9], a field player.)
    s.players[5].x = PITCH.x + PITCH.width - 46;
    s.players[5].y = midY() + 24;
    s.players[5].dive = 0.5;
    s.players[9].x = PITCH.x + PITCH.width - 30;
    s.players[9].y = midY() + 60;
    s.players[3].x = PITCH.x + PITCH.width - 200;
    s.players[3].y = midY() + 80;
    // High defenders stay low enough that their heads clear the GOAL banner
    // (HUD band y 66..150) at the 1.8x cover zoom.
    s.players[8].x = PITCH.x + PITCH.width - 240;
    s.players[8].y = midY() - 70;
    s.players[2].x = PITCH.x + PITCH.width - 320;
    s.players[2].y = midY() + 30;
    s.players[7].x = PITCH.x + PITCH.width - 180;
    s.players[7].y = midY() - 50;
    // Two midfielders trail the play on the left so the 1.8x cover frame
    // is not 40% empty grass: a home attacker jogging up to celebrate and
    // an away defender jogging back. Both stay inside the visible window
    // (cx 980 ± 355 at 1.8x) and clear of the GOAL banner.
    s.players[1].x = PITCH.x + PITCH.width - 500;
    s.players[1].y = midY() - 70;
    s.players[6].x = PITCH.x + PITCH.width - 560;
    s.players[6].y = midY() + 110;
    // Cover camera: 1.8x zoom on the goal mouth, so the goal moment fills
    // the frame instead of the left 60% sitting empty. (2.0x was tried: it
    // pushes the YOU pill up into the GOAL banner — the pill only just clears
    // the banner at 1.8x — so 1.8x stays.)
    return { screen: SCREEN_PLAY, best: 0, camera: { zoom: 1.8, cx: 980, cy: midY() } };
  }
  if (name === 'battle') {
    // Corner set-piece in the rain: the one shot that SHOWS the depth.
    // The 8 named routines are the headline feature, but no frame showed
    // one; now the gold banner reads the routine name and the box is
    // crowded in the routine's spots. Rain stays on so a weather shows too.
    world.reset({ homeTeam: 0, awayTeam: 3, formation: 1, weather: 1 });
    s.score = { home: 1, away: 1 };
    s.half = 1;
    s.clock = 41;
    s.phase = PHASE_SETPIECE;
    s.setPiece = 'Near-post flick';
    s.message = 'Corner — Near-post flick';
    // Ball at the bottom-right corner, taker beside it; attackers and
    // defenders in the routine's spots near the goal being attacked (right
    // end). Bottom corner, not top: at the top corner the 1.3x camera pushes
    // the YOU pill up into the scoreboard; at the bottom it clears it.
    // The corner is taken a touch inside the exact corner so the YOU ring and
    // label around the taker fit on the pitch instead of clipping off it.
    const cx = PITCH.x + PITCH.width - 30, cy = PITCH.y + PITCH.height - 30;
    s.ball.x = cx; s.ball.y = cy;
    s.ball.z = 0; s.ball.vx = 0; s.ball.vy = 0; s.ball.vz = 0;
    const taker = s.players[4];
    taker.x = cx - 40; taker.y = cy - 40;
    s.ball.owner = 4; s.ball.lastTouch = 4;
    s.controlled = 4;
    // 'Near-post flick' spots: attackers near the goal, defenders just off it.
    s.players[1].x = PITCH.x + PITCH.width * 0.86; s.players[1].y = midY() - 42;
    s.players[2].x = PITCH.x + PITCH.width * 0.82; s.players[2].y = midY() + 42;
    s.players[3].x = PITCH.x + PITCH.width * 0.88; s.players[3].y = midY() + 2;
    s.players[6].x = PITCH.x + PITCH.width * 0.78; s.players[6].y = midY();
    s.players[7].x = PITCH.x + PITCH.width * 0.72; s.players[7].y = midY() - 83;
    s.players[8].x = PITCH.x + PITCH.width * 0.8; s.players[8].y = midY() - 50;
    s.players[9].x = PITCH.x + PITCH.width * 0.74; s.players[9].y = midY() + 68;
    // Corner camera: 1.3x zoom on the set piece, so the routine's spots and
    // the crowded box read at contact-sheet scale instead of matching kickoff.
    return { screen: SCREEN_PLAY, best: 0, camera: { zoom: 1.3, cx: PITCH.x + PITCH.width - 200, cy: midY() } };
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
