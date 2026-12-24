// Colour themes. One table drives both the canvas and the DOM (CSS
// variables), so they always match. Ids must match config.Themes on the server.

import { N_ } from './i18n.js';

const base = {
  bg0: '#050b13', bg1: '#0b1a2a', bg2: '#13263a', grid: '#1a3550', panel: '#0c1a28', edge: '#2a5675',
  text: '#dcefff', dim: '#7f9bb4', accent: '#2ee6a6', accent2: '#ffd166',
  good: '#2ee6a6', warn: '#ffd166', bad: '#ff9f43', crit: '#ff4d6d',
  needle: '#ffd166', ghost: '#8fe8ff', aurora: ['#2ee6a6', '#3fa9ff', '#a66bff'], sky: ['#020610', '#0a1a2e'],
  window: '#ffd27a', building: '#08121d', light: false,
};

export const THEMES = {
  nordic: { name: N_('Nordic night'), ...base },
  aurora: { name: N_('Aurora'), ...base, bg0: '#040812', bg1: '#0d1430', bg2: '#1a1f45', grid: '#21305a', edge: '#4b4f9a', accent: '#5cf2d6', accent2: '#c792ff',
    good: '#5cf2d6', needle: '#f6f2ff', ghost: '#c792ff', aurora: ['#5cf2d6', '#7a7cff', '#ff6fd8'], sky: ['#030414', '#121240'], window: '#c9b8ff' },
  amber: { name: N_('Amber CRT'), ...base, bg0: '#0a0602', bg1: '#1a1006', bg2: '#2a1a08', grid: '#3a2408', edge: '#7a4f12', text: '#ffd9a0', dim: '#a87a3c',
    accent: '#ffb000', accent2: '#ffd27a', good: '#ffb000', warn: '#ffd27a', bad: '#ff7b00', crit: '#ff3b1f', needle: '#fff0c8', ghost: '#ffcf70',
    aurora: ['#ffb000', '#ff7b00', '#ffd27a'], sky: ['#070401', '#1c1004'], window: '#ffb000' },
  phosphor: { name: N_('Green phosphor'), ...base, bg0: '#020a04', bg1: '#06160b', bg2: '#0a2412', grid: '#0f3a1c', edge: '#1f7a3c', text: '#b8ffcb', dim: '#4f9c66',
    accent: '#39ff7a', accent2: '#b8ff5c', good: '#39ff7a', warn: '#d8ff5c', bad: '#ffb347', crit: '#ff4040', needle: '#eaffef', ghost: '#7dffaa',
    aurora: ['#39ff7a', '#1fd1a0', '#b8ff5c'], sky: ['#010603', '#06180c'], window: '#9dff9d' },
  midnight: { name: N_('Neon midnight'), ...base, bg0: '#07030f', bg1: '#140a2a', bg2: '#22103f', grid: '#2e1757', edge: '#6b2fb3', text: '#f2e6ff', dim: '#9b84c2',
    accent: '#ff3cac', accent2: '#2bd2ff', good: '#2bffb4', warn: '#ffe04d', bad: '#ff8a3d', crit: '#ff2e63', needle: '#ffffff', ghost: '#2bd2ff',
    aurora: ['#ff3cac', '#784ba0', '#2b86c5'], sky: ['#05020c', '#1a0b33'], window: '#ff9be0' },
  sunset: { name: N_('Sunset'), ...base, bg0: '#120612', bg1: '#2a0f24', bg2: '#3d1530', grid: '#55203d', edge: '#a8466a', text: '#ffe9e0', dim: '#c48b98',
    accent: '#ff7a59', accent2: '#ffd166', good: '#7ee8a0', warn: '#ffd166', bad: '#ff7a59', crit: '#ff3366', needle: '#fff3d6', ghost: '#ffb38a',
    aurora: ['#ff7a59', '#ff3cac', '#ffd166'], sky: ['#1a0716', '#5a1f3a'], window: '#ffcf8a' },
  glacier: { name: N_('Glacier'), ...base, bg0: '#06101a', bg1: '#0e2234', bg2: '#173550', grid: '#1f4566', edge: '#5aa3d6', text: '#eef8ff', dim: '#8fb3cc',
    accent: '#7fdcff', accent2: '#ffffff', good: '#7fffd4', warn: '#fff38a', bad: '#ffb26b', crit: '#ff5c7a', needle: '#ffffff', ghost: '#7fdcff',
    aurora: ['#7fdcff', '#b8f3ff', '#7fffd4'], sky: ['#04101c', '#183a5a'], window: '#e8f6ff' },
  contrast: { name: N_('High contrast'), ...base, bg0: '#000000', bg1: '#000000', bg2: '#111111', grid: '#333333', edge: '#ffffff', text: '#ffffff', dim: '#cccccc',
    accent: '#ffff00', accent2: '#00ffff', good: '#00ff66', warn: '#ffff00', bad: '#ff9900', crit: '#ff0033', needle: '#ffffff', ghost: '#00ffff',
    aurora: ['#ffff00', '#00ffff', '#ffffff'], sky: ['#000000', '#000000'], window: '#ffff00', building: '#000000' },
  daylight: { name: N_('Daylight'), ...base, bg0: '#dfe8f0', bg1: '#eef3f8', bg2: '#ffffff', grid: '#c6d4e1', panel: '#ffffff', edge: '#8aa5bd', text: '#0d1b2a', dim: '#50677e',
    accent: '#008f68', accent2: '#c77700', good: '#00a37a', warn: '#c99400', bad: '#e06c00', crit: '#d6153f', needle: '#1b2a3a', ghost: '#2a7bd6',
    aurora: ['#9fd8ff', '#c9e8ff', '#ffe6b0'], sky: ['#7fb6e6', '#d8ecff'], window: '#ffcc55', building: '#3a5068', light: true },
  colorblind: { name: N_('Colour-blind safe'), ...base, accent: '#56b4e9', accent2: '#e69f00',
    good: '#0072b2', warn: '#56b4e9', bad: '#e69f00', crit: '#d55e00', needle: '#f0e442', ghost: '#cc79a7',
    aurora: ['#56b4e9', '#009e73', '#cc79a7'], window: '#f0e442' },
};

export const THEME_IDS = Object.keys(THEMES);

let current = THEMES.nordic;
export const theme = () => current;

export function applyTheme(id) {
  current = THEMES[id] || THEMES.nordic;
  const t = current;
  const s = document.documentElement.style;
  const set = (k, v) => s.setProperty(k, v);
  set('--bg0', t.bg0); set('--bg1', t.bg1); set('--text', t.text); set('--dim', t.dim);
  set('--accent', t.accent); set('--accent2', t.accent2); set('--good', t.good); set('--warn', t.warn);
  set('--bad', t.bad); set('--crit', t.crit);
  set('--edge', hexA(t.edge, t.light ? 0.6 : 0.4));
  set('--panel', hexA(t.panel || t.bg1, t.light ? 0.82 : 0.72));
  set('--panel2', hexA(t.bg2, t.light ? 0.92 : 0.86));
  set('--glow', hexA(t.accent, 0.45));
  document.documentElement.dataset.theme = id;
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', t.bg0);
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
