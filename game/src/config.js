// Every tuning number, team, formation and weather in one place.
// The pitch is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };
export const PITCH = { x: 70, y: 110, width: 1140, height: 520 };
export const GOAL = { width: 26, height: 150 };
export const STEP = 1 / 60;

/** A half lasts this many real seconds; the clock shows 45:00 per half. */
export const HALF_SECONDS = 90;
export const WIN_GOALS = 3;
export const PENALTY_ROUNDS = 5;

export const BALL = { radius: 9, friction: 0.92, maxSpeed: 980, shootSpeed: 880, passSpeed: 620 };

export const PLAYER = {
  radius: 16,
  walkSpeed: 250,
  sprintSpeed: 340,
  staminaMax: 100,
  sprintDrain: 22,
  recover: 7,
  tiredSpeed: 0.62,
  tackleRange: 34,
  tackleCooldown: 0.9,
  passCooldown: 0.35,
  shootCooldown: 0.6,
};

export const AI = {
  pressSpeed: 0.92,
  supportDistance: 150,
  keeperReaction: 0.55,
  keeperDive: 420,
  passLead: 0.35,
  mistake: 0.06,
};

/** Shirt-number names for the result board: the man of the match is a named
player, not a number. Indexed by p.index (0 = keeper). */
export const PLAYER_NAMES = ['R. Fox', 'K. Osei', 'M. Lindqvist', 'J. Park', 'T. Novak'];

/** Muted crowd colours: skin tones, desaturated shirts and dark hair, so a
stand reads as people instead of a lit pixel board. */
export const CROWD_COLORS = [
  '#c9a186', '#8a6f5c', '#e8c39a', '#5c4a3a',
  '#7a8aa0', '#a08a7a', '#6a7a5a', '#9a7a8a',
  '#4a5a7a', '#8a5a4a', '#b0a090', '#3a3a4a',
];
export const TEAMS = [
  { name: 'Night Owls', short: 'NWO', color: '#e63946', dark: '#8f1d27', speed: 1.0, power: 1.0 },
  { name: 'Harbour Lights', short: 'HBL', color: '#2a9d8f', dark: '#1a5c54', speed: 1.06, power: 0.94 },
  { name: 'Ironworks', short: 'IRW', color: '#f4a261', dark: '#9a5b1e', speed: 0.94, power: 1.1 },
  { name: 'Storm Riders', short: 'STR', color: '#4361ee', dark: '#24357d', speed: 1.1, power: 0.92 },
  { name: 'Golden Arrows', short: 'GLD', color: '#f2c94c', dark: '#8a6d12', speed: 0.98, power: 1.04 },
  { name: 'Red Kites', short: 'RDK', color: '#d00000', dark: '#6e0000', speed: 1.02, power: 1.02 },
  { name: 'Blue Comets', short: 'BLC', color: '#4cc9f0', dark: '#1a6d8a', speed: 1.08, power: 0.9 },
  { name: 'Emerald City', short: 'EMC', color: '#06d6a0', dark: '#046b50', speed: 0.96, power: 1.06 },
  { name: 'Silver Wolves', short: 'SLV', color: '#adb5bd', dark: '#5c636b', speed: 1.04, power: 0.98 },
  { name: 'Crimson Tide', short: 'CRT', color: '#ef476f', dark: '#7d1f38', speed: 0.92, power: 1.12 },
  { name: 'Thunderbolts', short: 'THB', color: '#7209b7', dark: '#3d0660', speed: 1.12, power: 0.88 },
  { name: 'Forest Kings', short: 'FRK', color: '#386641', dark: '#1c331f', speed: 0.9, power: 1.08 },
];

/** 3 formations, each a real choice: the line height and the shape are
genuinely different, so picking one changes where the team stands and runs. */
export const FORMATIONS = [
  { name: 'Attack 2-1-1', spots: [[0.16, 0.5], [0.48, 0.24], [0.48, 0.76], [0.68, 0.5], [0.9, 0.5]] },
  { name: 'Balance 1-2-1', spots: [[0.16, 0.5], [0.36, 0.32], [0.36, 0.68], [0.58, 0.5], [0.82, 0.5]] },
  { name: 'Defend 1-1-2', spots: [[0.16, 0.5], [0.26, 0.5], [0.5, 0.28], [0.5, 0.72], [0.78, 0.5]] },
];

/** 4 weathers. Rain and snow change the ball and the legs, not just the sky. */
export const WEATHERS = [
  { name: 'Clear night', ballFriction: 1.0, playerSpeed: 1.0, fog: 0 },
  { name: 'Rain', ballFriction: 0.94, playerSpeed: 0.96, fog: 0 },
  { name: 'Snow', ballFriction: 1.12, playerSpeed: 0.9, fog: 0 },
  { name: 'Fog', ballFriction: 1.0, playerSpeed: 1.0, fog: 0.45 },
];

/** 8 set-piece routines, picked at corners and free positions. */
export const SET_PIECES = [
  'Near-post flick', 'Far-post header', 'Short corner', 'Edge-of-box shot',
  'Back-post run', 'Crowd the keeper', 'Pull-back cross', 'Dummy run',
];

export const PALETTE = {
  backdrop: '#0a0e1a',
  sky: '#0d1530',
  stand: '#131c38',
  standLight: '#1d2a52',
  pitchA: '#1e7a3c',
  pitchB: '#1a6b34',
  line: 'rgba(255,255,255,0.85)',
  goalNet: 'rgba(255,255,255,0.5)',
  ball: '#f8f9fa',
  ballShadow: 'rgba(0,0,0,0.35)',
  panel: '#101828',
  text: '#f2f4f8',
  muted: '#9aa5b8',
  gold: '#f2c94c',
  youRing: '#ffd60a',
  keeper: '#ffd60a',
  keeperDark: '#8a6d00',
  stamina: '#06d6a0',
  staminaLow: '#ef476f',
  passLine: 'rgba(255,214,10,0.85)',
  shootBar: '#ef476f',
  shootBarFill: '#ffd60a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_KEY = 'night-league.best';
