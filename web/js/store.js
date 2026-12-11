// Settings and player profile, kept in localStorage.

const SETTINGS_KEY = '50hz.settings.v1';
const PROFILE_KEY = '50hz.profile.v1';

// Rebindable actions: [id, label, default primary, default secondary]
export const ACTIONS = [
  ['up', 'Raise output', 'ArrowUp', 'KeyW'],
  ['down', 'Lower output', 'ArrowDown', 'KeyS'],
  ['left', 'Previous resource', 'ArrowLeft', 'KeyA'],
  ['right', 'Next resource', 'ArrowRight', 'KeyD'],
  ['fire', 'Fire armed resources', 'Space', ''],
  ['arm', 'Arm / disarm', 'KeyE', 'KeyR'],
  ['zero', 'Hand back (set to zero)', 'KeyZ', 'Backspace'],
  ['max', 'Full output', 'KeyX', ''],
  ['security', 'Security panel', 'KeyQ', 'Tab'],
  ['ff', 'Fast forward', 'KeyF', ''],
  ['pause', 'Pause', 'Escape', 'KeyP'],
  ['coarse', 'Big steps (hold)', 'ShiftLeft', 'ShiftRight'],
];

export const KEY_NAMES = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', Escape: 'Esc', Enter: 'Enter',
  ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'Alt', Tab: 'Tab',
  Backspace: '⌫', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Backslash: '\\',
};
export function keyName(code) {
  if (!code) return '—';
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  let m = /^Key([A-Z])$/.exec(code);
  if (m) return m[1];
  m = /^Digit([0-9])$/.exec(code);
  if (m) return m[1];
  m = /^Numpad(.+)$/.exec(code);
  if (m) return 'Num ' + m[1];
  return code;
}

export function defaultSettings(cfg = {}) {
  const keys = {};
  for (const [id, , a, b] of ACTIONS) keys[id] = [a, b];
  return {
    theme: cfg.defaultTheme || 'nordic',
    difficulty: cfg.defaultDifficulty || 'normal',
    master: 0.8, musicVol: 0.55, sfxVol: 0.8, humVol: 0.45,
    music: true, sfx: true, hum: true,
    reduceMotion: false, shake: true, patterns: false, quality: 'auto', uiScale: 1, showFps: false,
    ghost: true, gameSpeed: 1, trigger: 0.08, slowmo: true, radio: true, vibrate: true,
    keys,
    name: '',
  };
}

let settings = null;
let profile = null;
const listeners = new Set();

function load(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
function save(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode: keep in memory */ }
}

export function initStore(cfg) {
  const def = defaultSettings(cfg);
  const s = load(SETTINGS_KEY) || {};
  settings = { ...def, ...s, keys: { ...def.keys, ...(s.keys || {}) } };
  profile = { ...defaultProfile(), ...(load(PROFILE_KEY) || {}) };
}

export const getSettings = () => settings;
export function setSetting(k, v) {
  settings[k] = v;
  save(SETTINGS_KEY, settings);
  listeners.forEach((f) => f(k, v));
}
export function onSettings(f) { listeners.add(f); return () => listeners.delete(f); }
export function resetSettings(cfg) {
  settings = defaultSettings(cfg);
  save(SETTINGS_KEY, settings);
  listeners.forEach((f) => f('*'));
}

// ---------------------------------------------------------------- profile

export const RANKS = [
  [0, 'Trainee'], [600, 'Junior Operator'], [2000, 'Operator'], [4500, 'Senior Operator'],
  [8000, 'Shift Lead'], [13000, 'Control Room Chief'], [20000, 'Grid Master'], [30000, 'Frequency Wizard'],
  [45000, 'Keeper of the Hum'], [65000, 'Legend of 50 Hz'],
];

function defaultProfile() {
  return { xp: 0, strength: 0, stamina: 0, won: 0, bosses: 0, unlocked: 1, best: {}, runs: 0, blackouts: 0 };
}

export const getProfile = () => profile;
export function saveProfile() { save(PROFILE_KEY, profile); }
export function resetProfile() { profile = defaultProfile(); saveProfile(); }

export function rankOf(xp) {
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) if (xp >= RANKS[i][0]) idx = i;
  const cur = RANKS[idx], next = RANKS[idx + 1];
  return {
    index: idx, name: cur[1],
    progress: next ? (xp - cur[0]) / (next[0] - cur[0]) : 1,
    next: next ? next[0] : null,
  };
}

// Strength makes your resources ramp faster; stamina makes storage and
// goodwill last longer. Both grow with every level won, with a soft cap.
export const strengthBonus = (s) => 1 + 0.5 * (1 - Math.exp(-s / 40));
export const staminaBonus = (s) => 1 + 0.6 * (1 - Math.exp(-s / 40));

export function bestFor(diff, id) {
  return (profile.best[diff] || {})[id] || null;
}
export function recordBest(diff, id, score, stars) {
  const b = (profile.best[diff] = profile.best[diff] || {});
  const old = b[id] || { score: 0, stars: 0 };
  b[id] = { score: Math.max(old.score, score), stars: Math.max(old.stars, stars) };
}
export function totalStars() {
  let n = 0;
  for (const d of Object.values(profile.best)) for (const v of Object.values(d)) n += v.stars;
  return n;
}
