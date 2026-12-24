// Small helpers shared by every module.

import { lang, locale } from './i18n.js';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const TAU = Math.PI * 2;

// Deterministic PRNG (mulberry32): the simulation is reproducible from a seed.
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.int = (n) => Math.floor(f() * n);
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  return f;
}

// Keyframe interpolation with smoothstep easing.
export function interp(pts, t) {
  if (!pts || pts.length === 0) return 0;
  if (t <= pts[0].t) return pts[0].mw;
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i].t) {
      const a = pts[i - 1], b = pts[i];
      const x = smooth((t - a.t) / (b.t - a.t));
      return a.mw + (b.mw - a.mw) * x;
    }
  }
  return pts[pts.length - 1].mw;
}

export const fmtMW = (v) => `${Math.round(v).toLocaleString(locale())} MW`;
export const fmtInt = (v) => Math.round(v).toLocaleString(locale());
/** A decimal number: all its digits, or n of them after the point. */
export const fmtDec = (v, n) => (n == null ? String(v) : v.toFixed(n)).replace('.', lang() === 'sv' ? ',' : '.');
export const fmtHz = (v) => (Number.isFinite(v) ? fmtDec(v, 2) : '--.--');
export function fmtClock(min) {
  const m = ((Math.floor(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
export function fmtMoney(k) {
  if (Math.abs(k) >= 1000) return lang() === 'sv' ? `${fmtDec(k / 1000, 2)} M€` : `€${(k / 1000).toFixed(2)}M`;
  return lang() === 'sv' ? `${Math.round(k)} k€` : `€${Math.round(k)}k`;
}

// DOM builder: h('div.panel.pad', {onclick}, child, ...). Text children are
// always set as text nodes, never parsed as HTML.
export function h(sel, attrs, ...kids) {
  const m = /^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i.exec(sel) || [];
  const el = document.createElement(m[1] || 'div');
  (m[2] || '').replace(/([.#])([\w-]+)/g, (_, k, v) => {
    if (k === '.') el.classList.add(v); else el.id = v;
    return '';
  });
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    kids.unshift(attrs);
    attrs = null;
  }
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
      else if (k === 'class') el.className += ' ' + v;
      else if (k === 'text') el.textContent = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  const add = (k) => {
    if (k == null || k === false) return;
    if (Array.isArray(k)) k.forEach(add);
    else el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  };
  kids.forEach(add);
  return el;
}

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex || '');
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [255, 255, 255];
}
export function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
export function mix(h1, h2, t) {
  const a = hexToRgb(h1), b = hexToRgb(h2);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

export const now = () => performance.now() / 1000;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
