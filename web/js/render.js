// Canvas renderer: the control room. Draws at the screen's frame rate and
// smooths the needle with spring physics on top of the 20 Hz simulation.

import { clamp, lerp, rng, fmtClock, fmtDec, fmtInt, fmtMoney, interp } from './util.js';
import { t as tr } from './i18n.js';
import { say } from './text.js';
import { theme } from './themes.js';
import { drawIcon, drawWeather, drawBoss, hexA } from './icons.js';
import { F0 } from './sim.js';

const P = Math.PI;
const SPAN = (122 * P) / 180;
const FONT_D = 'Orbitron, "Segoe UI", sans-serif';
const FONT = 'Inter, system-ui, sans-serif';

export function angleOf(f) {
  if (!Number.isFinite(f)) return -P / 2 - SPAN - 0.15;
  const d = clamp(f - F0, -2.5, 2.5);
  const s = Math.sign(d) * Math.pow(Math.abs(d) / 2.5, 0.55);
  return -P / 2 + s * SPAN;
}

export class Renderer {
  constructor(canvas, settings) {
    this.cv = canvas;
    this.c = canvas.getContext('2d', { alpha: false });
    this.settings = settings;
    this.W = 1; this.H = 1; this.dpr = 1; this.u = 1;
    this.time = 0;
    this.needle = { a: angleOf(F0), v: 0 };
    this.ghostA = angleOf(F0);
    this.parts = [];
    this.pops = [];
    this.flashes = [];
    this.shakeAmt = 0;
    this.radio = [];
    this.hits = [];
    this.laneScale = 1500;
    this.greenPulse = 0;
    this.dangerPulse = 0;
    this.blackout = 0;
    this.skyKey = '';
    this.sky = null;
    this.stars = [];
    this.weatherParts = [];
    this.lightning = 0;
    this.layoutKey = '';
    this.press = null;
    this.secSel = 0;
    this.fps = 60;
    this.resize();
  }

  // ------------------------------------------------------------- layout

  resize() {
    const s = this.settings();
    const q = s.quality;
    const max = q === 'low' ? 1 : q === 'medium' ? 1.5 : q === 'high' ? 3 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, max);
    const W = window.innerWidth, H = window.innerHeight;
    this.W = W; this.H = H; this.dpr = dpr;
    this.cv.width = Math.round(W * dpr);
    this.cv.height = Math.round(H * dpr);
    this.portrait = W / H < 1.12;
    const base = this.portrait ? Math.min(W / 760, H / 1350) : Math.min(W / 1600, H / 900);
    this.u = base * (s.uiScale || 1);
    this.skyKey = '';
    this.layoutKey = '';
    this.#makeStars();
  }

  #layout(sim) {
    const key = `${this.W}x${this.H}:${sim ? sim.controls.length + (sim.level.security ? 's' : '') + (sim.boss ? 'b' : '') : 0}`;
    if (key === this.layoutKey) return this.L;
    this.layoutKey = key;
    const { W, H, u } = this;
    const pad = 12 * u;
    const L = { pad };
    if (!this.portrait) {
      L.top = { x: 0, y: 0, w: W, h: Math.round(H * 0.15) };
      L.lane = { x: pad, y: H - H * 0.2 - pad, w: W - pad * 2, h: H * 0.2 };
      const midY = L.top.h + pad;
      const midH = L.lane.y - midY - pad;
      L.left = { x: pad, y: midY, w: W * 0.25, h: midH };
      L.right = { x: W - W * 0.235 - pad, y: midY, w: W * 0.235, h: midH };
      const cx = (L.left.x + L.left.w + L.right.x) / 2;
      const availW = L.right.x - (L.left.x + L.left.w) - pad * 2;
      const btnH = 46 * u;
      const R = Math.min(availW * 0.46, (midH - btnH - pad * 2) * 0.62, (midH - 4 * u) / 2.24);
      L.dial = { cx, cy: midY + R * 1.12 + 6 * u, R };
      L.actions = { x: cx - availW / 2, y: L.dial.cy + R * 0.62 + pad * 1.3, w: availW, h: btnH };
      if (L.actions.y + btnH > L.lane.y - 4) L.actions.y = L.lane.y - btnH - pad;
    } else {
      L.top = { x: 0, y: 0, w: W, h: Math.round(H * 0.095) };
      const n = sim ? sim.controls.length : 2;
      const cols = n <= 4 ? 2 : 3;
      const rows = Math.ceil(n / cols);
      const cardH = rows * 120 * u + (rows - 1) * 8 * u;
      const infoH = 54 * u, laneH = H * 0.13, actH = 50 * u;
      const rest = H - L.top.h - infoH - laneH - actH - cardH - pad * 6;
      const R = Math.max(60 * u, Math.min(W * 0.44, rest / 2.2));
      const spare = Math.max(0, rest - R * 2.2);
      L.dial = { cx: W / 2, cy: L.top.h + pad + spare * 0.3 + R * 1.1, R };
      const infoY = L.dial.cy + R * 1.1 + pad + spare * 0.2;
      L.info = { x: pad, y: infoY, w: W - pad * 2, h: infoH };
      L.lane = { x: pad, y: L.info.y + L.info.h + pad, w: W - pad * 2, h: laneH + spare * 0.3 };
      L.actions = { x: pad, y: L.lane.y + L.lane.h + pad, w: W - pad * 2, h: actH };
      const cardsY = L.actions.y + L.actions.h + pad;
      L.cards = { x: pad, y: cardsY, w: W - pad * 2, h: H - cardsY - pad - 4 };
    }
    // resource cards
    L.cardRects = [];
    if (sim) {
      const n = sim.controls.length;
      const area = this.portrait ? L.cards : L.left;
      let cols = this.portrait ? (n <= 4 ? 2 : 3) : 1;
      let rows = Math.ceil(n / cols);
      if (!this.portrait && area.h / rows < 92 * u) { cols = 2; rows = Math.ceil(n / cols); }
      const gap = 8 * u;
      const cw = (area.w - gap * (cols - 1)) / cols;
      const ch = Math.min(this.portrait ? 120 * u : 128 * u, (area.h - gap * (rows - 1)) / Math.max(rows, 1));
      for (let i = 0; i < n; i++) {
        const col = i % cols, row = Math.floor(i / cols);
        L.cardRects.push({ x: area.x + col * (cw + gap), y: area.y + row * (ch + gap), w: cw, h: ch });
      }
    }
    this.L = L;
    return L;
  }

  #makeStars() {
    const r = rng(42);
    this.stars = Array.from({ length: 140 }, () => ({ x: r(), y: r() * 0.9, s: r() * 1.4 + 0.3, p: r() * 6 }));
  }

  // -------------------------------------------------------------- effects

  shake(a) { if (this.settings().shake && !this.settings().reduceMotion) this.shakeAmt = Math.max(this.shakeAmt, a); }
  flash(color, a = 0.35) { this.flashes.push({ color, a, life: 1 }); }
  popup(text, color, big = false, sub = '') { this.pops.push({ text, sub, color, life: 1, big, y: 0 }); }
  burst(x, y, color, n = 30, speed = 1) {
    if (this.settings().reduceMotion) n = Math.min(n, 8);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * P * 2, v = (60 + Math.random() * 260) * speed * this.u;
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60 * this.u, life: 1, d: 0.6 + Math.random() * 0.9, color, s: (1.5 + Math.random() * 3) * this.u });
    }
  }
  addRadio(who, text) {
    this.radio.unshift({ who, text, t: this.time });
    if (this.radio.length > 6) this.radio.pop();
  }
  greenGlow() { this.greenPulse = 1; }
  dialCenter() { return this.L ? { x: this.L.dial.cx, y: this.L.dial.cy } : { x: this.W / 2, y: this.H / 2 }; }

  // ---------------------------------------------------------------- frame

  frame(dt, sim, view = {}) {
    this.time += dt;
    this.fps = lerp(this.fps, 1 / Math.max(dt, 0.001), 0.05);
    const c = this.c;
    const T = theme();
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.hits = [];
    const L = this.#layout(sim);

    let sx = 0, sy = 0;
    if (this.shakeAmt > 0.01) {
      sx = (Math.random() - 0.5) * this.shakeAmt * 14 * this.u;
      sy = (Math.random() - 0.5) * this.shakeAmt * 14 * this.u;
      this.shakeAmt *= Math.pow(0.02, dt);
    }
    this.#background(c, T, sim);
    c.save();
    c.translate(sx, sy);
    if (sim) {
      this.#top(c, T, sim, L, view);
      this.#lane(c, T, sim, L);
      this.#dial(c, T, sim, L, dt, view);
      this.#actions(c, T, sim, L, view);
      this.#cards(c, T, sim, L, view);
      if (this.portrait) this.#infoStrip(c, T, sim, L);
      else this.#rightPanel(c, T, sim, L);
      if (sim.securityOpen) this.#securityPanel(c, T, sim, L);
    } else {
      this.#attract(c, T, dt);
    }
    c.restore();
    this.#fx(c, T, dt, sim);
    if (this.settings().showFps) {
      c.fillStyle = T.dim;
      c.font = `${11}px ${FONT}`;
      c.textAlign = 'left';
      c.fillText(`${Math.round(this.fps)} fps`, 6, this.H - 6);
    }
  }

  // ----------------------------------------------------------- background

  #background(c, T, sim) {
    const { W, H } = this;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, T.bg1);
    g.addColorStop(1, T.bg0);
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    // subtle grid
    c.strokeStyle = hexA(T.grid, T.light ? 0.5 : 0.35);
    c.lineWidth = 1;
    const step = 48 * this.u;
    c.beginPath();
    for (let x = (this.time * 4) % step; x < W; x += step) { c.moveTo(x, 0); c.lineTo(x, H); }
    for (let y = 0; y < H; y += step) { c.moveTo(0, y); c.lineTo(W, y); }
    c.globalAlpha = 0.35;
    c.stroke();
    c.globalAlpha = 1;
    // emergency red lighting when in danger or blacked out
    const z = sim ? sim.zone : 0;
    const target = sim ? (sim.state === 'lost' || this.blackout > 0 ? 1 : z >= 2 ? 0.55 : z === 1 ? 0.12 : 0) : 0;
    this.dangerPulse = lerp(this.dangerPulse, target, 0.05);
    if (this.dangerPulse > 0.01) {
      const a = this.dangerPulse * (0.6 + 0.4 * Math.sin(this.time * 6));
      const rg = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      rg.addColorStop(0, 'rgba(0,0,0,0)');
      rg.addColorStop(1, hexA(T.crit, 0.45 * a));
      c.fillStyle = rg;
      c.fillRect(0, 0, W, H);
    }
  }

  // Sky, aurora, skyline: the top strip (and the whole backdrop in menus).
  #sky(c, T, x, y, w, h, tod, lit, districts, weather, intensity = 1) {
    // time-of-day colours
    const hour = ((tod / 60) % 24 + 24) % 24;
    const day = clamp(Math.sin(((hour - 6) / 12) * P), 0, 1);
    const dusk = Math.max(0, 1 - Math.abs(hour - 19.5) / 2) + Math.max(0, 1 - Math.abs(hour - 6) / 2);
    const g = c.createLinearGradient(0, y, 0, y + h);
    const top = T.light ? T.sky[0] : mixHex(T.sky[0], '#1d4a7a', day * 0.6);
    const bot = T.light ? T.sky[1] : mixHex(mixHex(T.sky[1], '#3d78b0', day * 0.5), '#ff7a4a', Math.min(1, dusk) * 0.45);
    g.addColorStop(0, top);
    g.addColorStop(1, bot);
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    // stars
    const night = 1 - day;
    if (night > 0.2 && !T.light) {
      for (const s of this.stars) {
        const a = night * (0.5 + 0.5 * Math.sin(this.time * 1.3 + s.p)) * 0.8;
        c.fillStyle = `rgba(255,255,255,${a})`;
        c.fillRect(x + s.x * w, y + s.y * h * 0.8, s.s, s.s);
      }
    }
    // aurora ribbons
    if (night > 0.3 && intensity > 0) {
      c.save();
      c.globalCompositeOperation = T.light ? 'source-over' : 'lighter';
      for (let k = 0; k < 3; k++) {
        const col = T.aurora[k % T.aurora.length];
        c.beginPath();
        const amp = h * 0.18;
        const base = y + h * (0.25 + k * 0.12);
        for (let i = 0; i <= 40; i++) {
          const xx = x + (i / 40) * w;
          const yy = base + Math.sin(i * 0.35 + this.time * (0.25 + k * 0.07) + k) * amp * 0.5 + Math.sin(i * 0.11 - this.time * 0.15) * amp;
          if (i === 0) c.moveTo(xx, yy); else c.lineTo(xx, yy);
        }
        const gg = c.createLinearGradient(0, base - amp, 0, base + amp * 2);
        gg.addColorStop(0, hexA(col, 0));
        gg.addColorStop(0.5, hexA(col, 0.18 * night * intensity));
        gg.addColorStop(1, hexA(col, 0));
        c.strokeStyle = gg;
        c.lineWidth = h * 0.35;
        c.stroke();
      }
      c.restore();
    }
    // sun or moon
    if (day > 0.05) {
      const sx = x + w * (0.1 + 0.8 * ((hour - 6) / 12));
      const sy = y + h * (0.85 - day * 0.6);
      const sg = c.createRadialGradient(sx, sy, 0, sx, sy, h * 0.5);
      sg.addColorStop(0, `rgba(255,230,170,${0.55 * day})`);
      sg.addColorStop(1, 'rgba(255,230,170,0)');
      c.fillStyle = sg;
      c.fillRect(sx - h * 0.5, sy - h * 0.5, h, h);
      c.fillStyle = `rgba(255,240,200,${0.9 * day})`;
      c.beginPath(); c.arc(sx, sy, h * 0.06, 0, P * 2); c.fill();
    } else if (!T.light) {
      c.fillStyle = 'rgba(230,240,255,0.85)';
      c.beginPath(); c.arc(x + w * 0.82, y + h * 0.25, h * 0.055, 0, P * 2); c.fill();
      c.fillStyle = top;
      c.beginPath(); c.arc(x + w * 0.82 + h * 0.025, y + h * 0.23, h * 0.05, 0, P * 2); c.fill();
    }
    this.#skyline(c, T, x, y, w, h, lit, districts, night);
    this.#weatherFx(c, T, x, y, w, h, weather);
  }

  #skyline(c, T, x, y, w, h, lit, districts, night) {
    const key = `${Math.round(w)}x${Math.round(h)}:${T.building}:${T.window}`;
    if (key !== this.skyKey) {
      this.skyKey = key;
      const r = rng(7);
      const bs = [];
      let xx = 0;
      while (xx < w) {
        const bw = (18 + r() * 46) * this.u;
        const bh = h * (0.22 + r() * 0.55) * (r() < 0.1 ? 1.3 : 1);
        const wins = [];
        const cols = Math.max(1, Math.floor(bw / (7 * this.u)));
        const rows = Math.max(1, Math.floor(bh / (9 * this.u)));
        for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if (r() < 0.8) wins.push({ i, j, th: r(), tw: r() });
        bs.push({ x: xx, w: bw, h: bh, cols, rows, wins, d: Math.floor((xx / w) * 6), ant: r() < 0.15 });
        xx += bw + r() * 4 * this.u;
      }
      this.sky = bs;
    }
    const baseY = y + h;
    for (const b of this.sky) {
      c.fillStyle = T.building;
      c.fillRect(x + b.x, baseY - b.h, b.w, b.h);
      if (b.ant) {
        c.fillRect(x + b.x + b.w / 2 - 1, baseY - b.h - 10 * this.u, 2, 10 * this.u);
        if (Math.sin(this.time * 3 + b.x) > 0) { c.fillStyle = T.crit; c.fillRect(x + b.x + b.w / 2 - 2, baseY - b.h - 12 * this.u, 4, 3); }
      }
      const dark = districts[b.d];
      const ww = (b.w / b.cols) * 0.55, wh = (b.h / b.rows) * 0.45;
      c.fillStyle = T.window;
      for (const wi of b.wins) {
        const on = !dark && wi.th < lit * (0.35 + 0.65 * night);
        if (!on) continue;
        const flick = wi.tw > 0.985 ? 0.5 + 0.5 * Math.sin(this.time * 9 + wi.th * 50) : 1;
        c.globalAlpha = (0.55 + wi.tw * 0.45) * flick;
        c.fillRect(x + b.x + (wi.i + 0.22) * (b.w / b.cols), baseY - b.h + (wi.j + 0.3) * (b.h / b.rows), ww, wh);
      }
      c.globalAlpha = 1;
    }
    // ground glow
    const gg = c.createLinearGradient(0, baseY - h * 0.25, 0, baseY);
    gg.addColorStop(0, hexA(T.window, 0));
    gg.addColorStop(1, hexA(T.window, 0.12 * lit));
    c.fillStyle = gg;
    c.fillRect(x, baseY - h * 0.25, w, h * 0.25);
  }

  #weatherFx(c, T, x, y, w, h, kind) {
    if (!kind || this.settings().reduceMotion) return;
    const n = kind === 'snow' ? 70 : kind === 'rain' || kind === 'storm' ? 90 : kind === 'wind' ? 25 : 0;
    while (this.weatherParts.length < n) this.weatherParts.push({ x: Math.random(), y: Math.random(), s: Math.random() });
    if (this.weatherParts.length > n) this.weatherParts.length = n;
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    for (const p of this.weatherParts) {
      if (kind === 'snow') {
        p.y += 0.0025 + p.s * 0.002; p.x += Math.sin(this.time + p.s * 10) * 0.0006;
        c.fillStyle = 'rgba(255,255,255,0.8)';
        c.beginPath(); c.arc(x + p.x * w, y + p.y * h, (1 + p.s * 1.6) * this.u, 0, P * 2); c.fill();
      } else if (kind === 'rain' || kind === 'storm') {
        p.y += 0.03 + p.s * 0.02; p.x -= kind === 'storm' ? 0.004 : 0.001;
        c.strokeStyle = 'rgba(170,200,255,0.45)';
        c.lineWidth = 1;
        c.beginPath(); c.moveTo(x + p.x * w, y + p.y * h); c.lineTo(x + p.x * w - (kind === 'storm' ? 6 : 2) * this.u, y + p.y * h + 10 * this.u); c.stroke();
      } else if (kind === 'wind') {
        p.x += 0.01 + p.s * 0.01;
        c.strokeStyle = 'rgba(200,230,255,0.25)';
        c.beginPath(); c.moveTo(x + p.x * w, y + p.y * h); c.lineTo(x + p.x * w - 30 * this.u, y + p.y * h); c.stroke();
      }
      if (p.y > 1) { p.y = -0.05; p.x = Math.random(); }
      if (p.x > 1.05) p.x = -0.05;
      if (p.x < -0.05) p.x = 1.05;
    }
    if (kind === 'storm') {
      if (Math.random() < 0.004) this.lightning = 1;
      if (this.lightning > 0) {
        c.fillStyle = `rgba(220,230,255,${this.lightning * 0.5})`;
        c.fillRect(x, y, w, h);
        this.lightning *= 0.85;
        if (this.lightning < 0.02) this.lightning = 0;
      }
    }
    c.restore();
  }

  // ------------------------------------------------------------------ top

  #top(c, T, sim, L, view) {
    const { x, y, w, h } = L.top;
    const u = this.u;
    const served = sim.loadBase > 0 ? clamp(1 - sim.shed / sim.loadBase, 0, 1) : 1;
    const districts = [0, 1, 2, 3, 4, 5].map((i) => !!sim.shedBlocks[i] || this.blackout > i / 6);
    const lit = this.blackout > 0 ? Math.max(0, 1 - this.blackout) : served * clamp(sim.loadBase / (sim.level.demand[0].mw * 1.15), 0.4, 1);
    this.#sky(c, T, x, y, w, h, sim.timeOfDay(), lit, districts, sim.level.weather.icon);
    // HUD overlay gradient
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.0)');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    const gl = c.createLinearGradient(x, 0, x + w, 0);
    gl.addColorStop(0, 'rgba(0,0,0,0.6)');
    gl.addColorStop(0.22, 'rgba(0,0,0,0)');
    gl.addColorStop(0.78, 'rgba(0,0,0,0)');
    gl.addColorStop(1, 'rgba(0,0,0,0.5)');
    c.fillStyle = gl;
    c.fillRect(x, y, w, h);
    const pad = L.pad;
    // left: clock and level
    c.textBaseline = 'top';
    c.textAlign = 'left';
    c.fillStyle = '#fff';
    const clockSize = (this.portrait ? 30 : 38) * u;
    c.font = `700 ${clockSize}px ${FONT_D}`;
    shadowText(c, fmtClock(sim.timeOfDay()), x + pad, y + pad * 0.8, hexA(T.accent, 0.8), 12 * u);
    c.font = `600 ${12 * u}px ${FONT}`;
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.fillText(`${sim.level.id}. ${tr(sim.level.name).toUpperCase()}`, x + pad, y + pad * 0.8 + clockSize * 1.1);
    if (!this.portrait) c.fillText(`${tr(sim.level.date)} · ${sim.level.weather.tempC}°C`, x + pad, y + pad * 0.8 + clockSize * 1.1 + 16 * u);
    // progress
    const pw = (this.portrait ? 120 : 220) * u;
    const py = y + pad * 0.8 + clockSize * 1.1 + (this.portrait ? 16 : 34) * u;
    c.fillStyle = 'rgba(255,255,255,0.15)';
    c.fillRect(x + pad, py, pw, 3 * u);
    c.fillStyle = T.accent;
    c.fillRect(x + pad, py, pw * clamp(sim.t / sim.dur, 0, 1), 3 * u);
    // centre: score and combo
    c.textAlign = 'center';
    c.fillStyle = '#fff';
    const scoreSize = (this.portrait ? 22 : 30) * u;
    c.font = `900 ${scoreSize}px ${FONT_D}`;
    const live = Math.round((sim.stats.stability + sim.stats.events) * sim.diff.score) + (view.runScore || 0);
    shadowText(c, fmtInt(live), x + w / 2, y + pad * 0.8, 'rgba(0,0,0,0.6)', 6 * u);
    c.font = `600 ${11 * u}px ${FONT}`;
    c.fillStyle = 'rgba(255,255,255,0.7)';
    c.fillText(view.lives != null ? `${tr('SCORE')} · ${'◆'.repeat(view.lives)}${'◇'.repeat(Math.max(0, (view.maxLives || 3) - view.lives))}` : tr('SCORE'), x + w / 2, y + pad * 0.8 + scoreSize * 1.05);
    const combo = sim.stats.combo;
    if (combo > 1) {
      const pulse = 1 + 0.08 * Math.sin(this.time * 8);
      c.font = `900 ${16 * u * pulse}px ${FONT_D}`;
      c.fillStyle = T.accent2;
      shadowText(c, tr('COMBO ×{n}', { n: combo }), x + w / 2, y + pad * 0.8 + scoreSize * 1.05 + 15 * u, hexA(T.accent2, 0.8), 10 * u);
    }
    // right: weather, money, pause
    c.textAlign = 'right';
    const bsz = 40 * u;
    // behind a menu the corner belongs to the language flags
    const bx = w - pad - bsz - (view.menu ? 90 : 0), by = y + pad * 0.7;
    if (!view.menu) this.#button(c, T, { x: bx, y: by, w: bsz, h: bsz }, '', { id: 'pause', icon: 'pause' });
    if (!this.portrait || this.W > 500) {
      drawWeather(c, sim.level.weather.icon, bx - 34 * u, by + bsz / 2, 14 * u, '#fff', this.time);
      c.font = `600 ${11 * u}px ${FONT}`;
      c.fillStyle = 'rgba(255,255,255,0.8)';
      c.textBaseline = 'middle';
      c.fillText(tr(sim.level.weather.text), bx - 56 * u, by + bsz / 2 - 8 * u);
      c.fillText(`${fmtDec(sim.level.weather.wind)} m/s`, bx - 56 * u, by + bsz / 2 + 8 * u);
    }
    // boss bar
    if (sim.boss) this.#bossBar(c, T, sim, L);
  }

  #bossBar(c, T, sim, L) {
    const b = sim.boss;
    const u = this.u;
    const w = Math.min(this.W * (this.portrait ? 0.9 : 0.42), 680 * u);
    const h = 12 * u;
    const x = (this.W - w) / 2;
    const y = L.top.y + L.top.h - h - 6 * u;
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.6)';
    roundRect(c, x - 2, y - 2, w + 4, h + 4, h / 2 + 2);
    c.fill();
    const frac = b.hp / b.max;
    const g = c.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, b.color);
    g.addColorStop(1, mixHex(b.color, '#ffffff', 0.4));
    c.fillStyle = g;
    roundRect(c, x, y, w * frac, h, h / 2);
    c.fill();
    if (b.hitFlash > 0) {
      c.fillStyle = `rgba(255,255,255,${b.hitFlash * 0.7})`;
      roundRect(c, x, y, w * frac, h, h / 2);
      c.fill();
    }
    for (const m of [0.33, 0.66]) { c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(x + w * m - 1, y, 2, h); }
    c.font = `900 ${12 * u}px ${FONT_D}`;
    c.textAlign = 'center';
    c.textBaseline = 'bottom';
    c.fillStyle = b.color;
    shadowText(c, `${tr(b.name).toUpperCase()} · ${tr(b.title).toUpperCase()}${b.mega ? ' · ' + tr('PHASE {n}', { n: b.phase }) : ''}`, this.W / 2, y - 4 * u, 'rgba(0,0,0,0.8)', 6 * u);
    c.restore();
  }

  // ----------------------------------------------------------------- dial

  #dial(c, T, sim, L, dt, view) {
    const { cx, cy, R } = L.dial;
    const u = this.u;
    const s = this.settings();
    // needle physics
    const target = angleOf(sim.fMeas);
    const n = this.needle;
    const k = 140, damp = 13;
    n.v += (k * (target - n.a) - damp * n.v) * dt;
    n.a += n.v * dt;
    const jitter = !s.reduceMotion ? clamp(Math.abs(sim.rocof), 0, 2) * 0.012 * Math.sin(this.time * 61) : 0;
    this.ghostA = lerp(this.ghostA, angleOf(sim.ghost), 0.15);

    c.save();
    // bezel
    const bez = c.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    bez.addColorStop(0, mixHex(T.bg2, '#ffffff', 0.18));
    bez.addColorStop(0.5, T.bg0);
    bez.addColorStop(1, mixHex(T.bg2, '#ffffff', 0.08));
    c.fillStyle = bez;
    c.beginPath(); c.arc(cx, cy, R * 1.1, 0, P * 2); c.fill();
    c.strokeStyle = hexA(T.edge, 0.9);
    c.lineWidth = 1.5;
    c.stroke();
    const face = c.createRadialGradient(cx, cy - R * 0.3, R * 0.1, cx, cy, R * 1.05);
    face.addColorStop(0, mixHex(T.bg2, T.accent, 0.06));
    face.addColorStop(1, T.bg0);
    c.fillStyle = face;
    c.beginPath(); c.arc(cx, cy, R * 1.03, 0, P * 2); c.fill();

    // zone bands
    const g = sim.green;
    const bands = [
      [47.5, 49.0, T.crit, 3], [49.0, 49.5, T.bad, 2], [49.5, F0 - g, T.warn, 1], [F0 - g, F0 + g, T.good, 0],
      [F0 + g, 50.5, T.warn, 1], [50.5, 51.0, T.bad, 2], [51.0, 52.5, T.crit, 3],
    ];
    const br = R * 0.93, bw = R * 0.075;
    for (const [a, b, col, z] of bands) {
      c.beginPath();
      c.arc(cx, cy, br, angleOf(a), angleOf(b));
      c.strokeStyle = hexA(col, z === 0 ? 0.95 : 0.6);
      c.lineWidth = bw;
      c.stroke();
      if (s.patterns && z > 0) this.#hatch(c, cx, cy, br, bw, angleOf(a), angleOf(b), z);
    }
    if (this.greenPulse > 0.01) {
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.beginPath();
      c.arc(cx, cy, br, angleOf(F0 - g), angleOf(F0 + g));
      c.strokeStyle = hexA(T.good, this.greenPulse * 0.8);
      c.lineWidth = bw * (1 + this.greenPulse * 1.6);
      c.stroke();
      c.restore();
      this.greenPulse *= Math.pow(0.15, dt);
    }
    // UFLS marker
    c.strokeStyle = T.crit;
    c.lineWidth = 2;
    const ua = angleOf(48.8);
    c.beginPath(); c.moveTo(cx + Math.cos(ua) * (br - bw), cy + Math.sin(ua) * (br - bw)); c.lineTo(cx + Math.cos(ua) * (br + bw * 1.2), cy + Math.sin(ua) * (br + bw * 1.2)); c.stroke();

    // ticks
    c.fillStyle = T.text;
    c.strokeStyle = hexA(T.text, 0.7);
    const ticks = [];
    for (let f = 47.5; f <= 52.51; f += 0.5) ticks.push([f, Math.abs(f - F0) % 1 === 0 ? 2 : 1]);
    for (let f = 49.6; f <= 50.41; f += 0.1) if (Math.abs((f * 10) % 5) > 0.01) ticks.push([f, 0]);
    for (const [f, kk] of ticks) {
      const a = angleOf(f);
      const r1 = R * (kk === 2 ? 0.8 : kk === 1 ? 0.83 : 0.855);
      c.lineWidth = kk === 2 ? 2.2 : 1.2;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      c.lineTo(cx + Math.cos(a) * R * 0.885, cy + Math.sin(a) * R * 0.885);
      c.stroke();
    }
    c.font = `600 ${Math.max(9, R * 0.065)}px ${FONT_D}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const f of [48, 49, 49.5, 49.9, 50, 50.1, 50.5, 51, 52]) {
      const a = angleOf(f);
      const rr = R * 0.7;
      c.fillStyle = f === 50 ? T.accent : hexA(T.text, 0.75);
      c.fillText(fmtDec(f), cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }

    // RoCoF arc
    if (sim.level.grid.rocofLimit > 0 || Math.abs(sim.rocof) > 0.2) {
      const rr = R * 0.56;
      const lim = sim.level.grid.rocofLimit || 1.5;
      const frac = clamp(sim.rocof / lim, -1, 1);
      c.beginPath();
      c.arc(cx, cy, rr, -P / 2 - P / 3, -P / 2 + P / 3);
      c.strokeStyle = hexA(T.text, 0.1);
      c.lineWidth = 5 * u;
      c.stroke();
      c.beginPath();
      const a0 = -P / 2;
      c.arc(cx, cy, rr, Math.min(a0, a0 + frac * P / 3), Math.max(a0, a0 + frac * P / 3));
      c.strokeStyle = Math.abs(frac) > 0.8 ? T.crit : Math.abs(frac) > 0.5 ? T.warn : T.accent;
      c.stroke();
      c.font = `600 ${Math.max(8, R * 0.05)}px ${FONT}`;
      c.fillStyle = hexA(T.text, 0.6);
      c.fillText(`RoCoF ${sim.rocof >= 0 ? '+' : ''}${fmtDec(sim.rocof, 2)} Hz/s`, cx, cy - rr - 10 * u);
    }

    // ghost needle
    if (s.ghost && sim.diff.ghost && Number.isFinite(sim.fMeas)) {
      const a = this.ghostA;
      c.strokeStyle = hexA(T.ghost, 0.45);
      c.lineWidth = 3 * u;
      c.setLineDash([6 * u, 6 * u]);
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(cx + Math.cos(a) * R * 0.86, cy + Math.sin(a) * R * 0.86);
      c.stroke();
      c.setLineDash([]);
    }

    // needle
    const a = n.a + jitter;
    const tipX = cx + Math.cos(a) * R * 0.9, tipY = cy + Math.sin(a) * R * 0.9;
    const tailX = cx - Math.cos(a) * R * 0.16, tailY = cy - Math.sin(a) * R * 0.16;
    const nx = -Math.sin(a), ny = Math.cos(a);
    c.save();
    c.shadowColor = hexA(T.needle, 0.8);
    c.shadowBlur = 14 * u;
    c.fillStyle = T.needle;
    c.beginPath();
    c.moveTo(tipX, tipY);
    c.lineTo(cx + nx * R * 0.03, cy + ny * R * 0.03);
    c.lineTo(tailX + nx * R * 0.02, tailY + ny * R * 0.02);
    c.lineTo(tailX - nx * R * 0.02, tailY - ny * R * 0.02);
    c.lineTo(cx - nx * R * 0.03, cy - ny * R * 0.03);
    c.closePath();
    c.fill();
    c.restore();
    // hub
    const hub = c.createRadialGradient(cx - R * 0.02, cy - R * 0.02, 0, cx, cy, R * 0.08);
    hub.addColorStop(0, '#ffffff');
    hub.addColorStop(0.4, T.needle);
    hub.addColorStop(1, mixHex(T.needle, '#000000', 0.6));
    c.fillStyle = hub;
    c.beginPath(); c.arc(cx, cy, R * 0.075, 0, P * 2); c.fill();

    // glass reflection
    const gl = c.createLinearGradient(cx - R, cy - R, cx, cy);
    gl.addColorStop(0, 'rgba(255,255,255,0.10)');
    gl.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gl;
    c.beginPath(); c.arc(cx, cy, R * 1.03, P, P * 1.5); c.lineTo(cx, cy); c.fill();

    // readout
    const f = sim.fMeas;
    const z = Number.isFinite(f) ? sim.zoneOf(f) : 3;
    const zc = [T.good, T.warn, T.bad, T.crit][z];
    const ry = cy + R * 0.3;
    c.font = `900 ${R * 0.26}px ${FONT_D}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = zc;
    let txt = Number.isFinite(f) ? fmtDec(f, 2) : tr('NO DATA');
    if (!Number.isFinite(f) && Math.sin(this.time * 8) < 0) txt = '';
    shadowText(c, txt, cx, ry, hexA(zc, 0.8), 18 * u);
    c.font = `700 ${R * 0.075}px ${FONT_D}`;
    c.fillStyle = hexA(T.text, 0.7);
    const zoneName = [tr('STABLE'), tr('ALERT'), tr('WARNING'), tr('EMERGENCY')][z];
    c.fillText(`Hz · ${zoneName}`, cx, ry + R * 0.19);
    if (sim.shed > 1) {
      c.fillStyle = T.crit;
      c.fillText(tr('SHEDDING {mw} MW', { mw: fmtInt(sim.shed) }), cx, ry + R * 0.3);
    } else if (view.ff) {
      c.fillStyle = T.accent2;
      c.fillText('▶▶ ' + tr('FAST FORWARD'), cx, ry + R * 0.3);
    }
    // boss emblem
    if (sim.boss) {
      const b = sim.boss;
      const er = R * 0.3;
      const ex = cx + R * (this.portrait ? 0.95 : 1.25), ey = cy - R * 0.75;
      drawBoss(c, b.art, ex, ey, er, b.color, this.time, b.hp / b.max, b.hitFlash);
    }
    c.restore();
    this.hits.push({ x: cx - R, y: cy - R, w: R * 2, h: R * 2, type: 'dial' });
  }

  #hatch(c, cx, cy, r, w, a0, a1, z) {
    c.save();
    c.strokeStyle = 'rgba(0,0,0,0.55)';
    c.lineWidth = 1.5;
    const step = z === 1 ? 0.06 : z === 2 ? 0.035 : 0.02;
    for (let a = Math.min(a0, a1); a < Math.max(a0, a1); a += step) {
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * (r - w / 2), cy + Math.sin(a) * (r - w / 2));
      c.lineTo(cx + Math.cos(a + step * (z === 3 ? -0.8 : 0.8)) * (r + w / 2), cy + Math.sin(a + step * (z === 3 ? -0.8 : 0.8)) * (r + w / 2));
      c.stroke();
    }
    c.restore();
  }

  // ------------------------------------------------------------------ lane

  #lane(c, T, sim, L) {
    const { x, y, w, h } = L.lane;
    const u = this.u;
    c.save();
    panel(c, T, x, y, w, h);
    c.beginPath();
    roundRect(c, x, y, w, h, 10 * u);
    c.clip();
    const past = 12, future = this.portrait ? 30 : 45;
    const nowX = x + w * (past / (past + future));
    const tx = (t) => nowX + ((t - sim.t) / (past + future)) * w;
    // scale
    const cur = sim.forecastAt(sim.t);
    let lo = Infinity, hi = -Infinity;
    const samples = [];
    for (let t = sim.t - past; t <= sim.t + future; t += 0.5) {
      const v = t <= sim.t ? null : sim.forecastAt(t);
      if (v != null) { samples.push([t, v]); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    }
    const hist = sim.history.filter((p) => p.t >= sim.t - past);
    for (const p of hist) {
      const v = p.net ?? cur;
      lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
    const span = Math.max(1200, (hi - lo) * 1.4);
    this.laneScale = lerp(this.laneScale, span, 0.03);
    const mid = (hi + lo) / 2;
    const ty = (v) => y + h * 0.58 - ((v - mid) / this.laneScale) * h * 0.8;
    // grid & time labels
    c.strokeStyle = hexA(T.text, 0.06);
    c.lineWidth = 1;
    c.font = `500 ${10 * u}px ${FONT}`;
    c.fillStyle = hexA(T.text, 0.4);
    c.textAlign = 'center';
    c.textBaseline = 'bottom';
    const step = 10;
    for (let t = Math.ceil((sim.t - past) / step) * step; t <= sim.t + future; t += step) {
      const xx = tx(t);
      c.beginPath(); c.moveTo(xx, y); c.lineTo(xx, y + h); c.stroke();
      c.fillText(fmtClock(sim.timeOfDay(t)), xx, y + h - 3 * u);
    }
    // fuzzy bands and markers
    const evs = sim.laneEvents();
    for (const e of evs) {
      if (!e.fuzzy) continue;
      const t0 = (e.started ? e.at : e.t) - e.fuzzy / 2, t1 = (e.started ? e.at : e.t) + e.fuzzy / 2 + (e.ramp || 0);
      const gx = c.createLinearGradient(tx(t0), 0, tx(t1), 0);
      const col = laneColor(T, e);
      gx.addColorStop(0, hexA(col, 0));
      gx.addColorStop(0.5, hexA(col, 0.22));
      gx.addColorStop(1, hexA(col, 0));
      c.fillStyle = gx;
      c.fillRect(tx(t0), y, tx(t1) - tx(t0), h);
    }
    // forecast curve
    if (samples.length) {
      c.beginPath();
      samples.forEach(([t, v], i) => (i ? c.lineTo(tx(t), ty(v)) : c.moveTo(tx(t), ty(v))));
      c.strokeStyle = hexA(T.accent2, 0.85);
      c.lineWidth = 2.2 * u;
      c.setLineDash([5 * u, 4 * u]);
      c.stroke();
      c.setLineDash([]);
      c.lineTo(tx(samples[samples.length - 1][0]), y + h);
      c.lineTo(tx(samples[0][0]), y + h);
      c.closePath();
      const fg = c.createLinearGradient(0, y, 0, y + h);
      fg.addColorStop(0, hexA(T.accent2, 0.16));
      fg.addColorStop(1, hexA(T.accent2, 0));
      c.fillStyle = fg;
      c.fill();
    }
    // actual net demand (history)
    if (hist.length > 1) {
      c.beginPath();
      hist.forEach((p, i) => (i ? c.lineTo(tx(p.t), ty(p.net)) : c.moveTo(tx(p.t), ty(p.net))));
      c.strokeStyle = T.text;
      c.lineWidth = 2.4 * u;
      c.stroke();
      // controllable supply
      c.beginPath();
      hist.forEach((p, i) => (i ? c.lineTo(tx(p.t), ty(p.sup)) : c.moveTo(tx(p.t), ty(p.sup))));
      c.strokeStyle = hexA(T.accent, 0.8);
      c.lineWidth = 1.6 * u;
      c.stroke();
    }
    // event notes
    c.textBaseline = 'middle';
    for (const e of evs) {
      const at = e.started ? e.at : e.t;
      const xx = tx(at);
      if (xx < x - 120 * u || xx > x + w + 20) continue;
      const col = laneColor(T, e);
      const width = Math.max(10 * u, tx(at + Math.max(e.ramp || 0, e.kind === 'bump' ? e.dur * 0.5 : 2)) - xx);
      const nh = clamp(Math.abs(e.mw || 400) / this.laneScale * h * 0.8, 10 * u, h * 0.5);
      const ny = y + h * 0.12;
      const passed = at < sim.t;
      c.globalAlpha = passed ? 0.45 : 1;
      const grd = c.createLinearGradient(xx, ny, xx, ny + nh);
      grd.addColorStop(0, hexA(col, 0.95));
      grd.addColorStop(1, hexA(col, 0.25));
      c.fillStyle = grd;
      roundRect(c, xx, ny, width, nh, 5 * u);
      c.fill();
      c.strokeStyle = col;
      c.lineWidth = 1.5;
      c.stroke();
      // icon + label
      drawIcon(c, e.icon || 'spark', xx + 10 * u, ny - 9 * u, 7 * u, col, 0.16, this.time);
      c.font = `700 ${11 * u}px ${FONT}`;
      c.fillStyle = col;
      c.textAlign = 'left';
      const sign = e.kind === 'trip' || e.kind === 'breaker' ? '−' : (e.kind === 'wind' || e.kind === 'solar') ? (e.mw < 0 ? '−' : '+') : e.mw < 0 ? '−' : '+';
      const lbl = e.mw ? `${tr(e.label)} ${sign}${fmtInt(Math.abs(e.mw))}` : tr(e.label);
      c.fillText(lbl, xx + 20 * u, ny - 9 * u);
      if (e.fake && sim.forecastDistrusted) { c.strokeStyle = T.crit; c.beginPath(); c.moveTo(xx, ny); c.lineTo(xx + width, ny + nh); c.stroke(); }
      c.globalAlpha = 1;
    }
    // NOW line
    c.strokeStyle = T.accent;
    c.lineWidth = 2.5 * u;
    c.shadowColor = T.accent;
    c.shadowBlur = 10 * u;
    c.beginPath(); c.moveTo(nowX, y); c.lineTo(nowX, y + h); c.stroke();
    c.shadowBlur = 0;
    c.font = `800 ${10 * u}px ${FONT_D}`;
    c.fillStyle = T.accent;
    c.textAlign = 'center';
    c.fillText(tr('NOW'), nowX, y + 9 * u);
    // legend
    c.textAlign = 'left';
    c.font = `600 ${10 * u}px ${FONT}`;
    c.fillStyle = sim.forecastDistrusted ? T.crit : hexA(T.text, 0.55);
    c.fillText(sim.forecastDistrusted ? tr('FORECAST MARKED UNRELIABLE') : tr('PAST · FORECAST →'), x + 8 * u, y + 9 * u);
    if (sim.forecastDistrusted) { c.fillStyle = hexA(T.crit, 0.08); c.fillRect(nowX, y, x + w - nowX, h); }
    c.restore();
  }

  // ---------------------------------------------------------------- cards

  #cards(c, T, sim, L, view) {
    const u = this.u;
    sim.controls.forEach((r, i) => {
      const rc = L.cardRects[i];
      if (!rc) return;
      const sel = i === sim.selected;
      const col = r.color;
      c.save();
      // body
      panel(c, T, rc.x, rc.y, rc.w, rc.h, sel ? col : null);
      if (sel) {
        c.save();
        c.shadowColor = col;
        c.shadowBlur = 18 * u;
        c.strokeStyle = col;
        c.lineWidth = 2;
        roundRect(c, rc.x, rc.y, rc.w, rc.h, 10 * u);
        c.stroke();
        c.restore();
      }
      const pad = 9 * u;
      const compact = rc.h < 92 * u;
      // header
      c.fillStyle = hexA(col, 0.18);
      roundRect(c, rc.x + pad, rc.y + pad, 18 * u, 18 * u, 4 * u);
      c.fill();
      c.font = `800 ${11 * u}px ${FONT_D}`;
      c.fillStyle = col;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(i + 1), rc.x + pad + 9 * u, rc.y + pad + 9.5 * u);
      drawIcon(c, r.icon, rc.x + pad + 34 * u, rc.y + pad + 9 * u, 8.5 * u, col, 0.14, this.time * (r.id === 'wind' ? r.out / 600 : 1));
      c.textAlign = 'left';
      c.font = `700 ${12.5 * u}px ${FONT_D}`;
      c.fillStyle = T.text;
      let nm = tr(r.name).toUpperCase();
      const nw = c.measureText(nm).width;
      const st = statusOf(sim, r);
      c.font = `700 ${9 * u}px ${FONT}`;
      const room = rc.w - pad * 2 - 66 * u - c.measureText(st.text).width; // between the icon and the status
      c.font = `700 ${12.5 * u}px ${FONT_D}`;
      if (rc.w < 170 * u || nw > room) nm = tr(r.short);
      c.fillText(nm, rc.x + pad + 48 * u, rc.y + pad + 9.5 * u);
      // status light
      c.fillStyle = st.color(T);
      c.beginPath();
      c.arc(rc.x + rc.w - pad - 5 * u, rc.y + pad + 9 * u, 4.5 * u, 0, P * 2);
      c.fill();
      if (st.blink && Math.sin(this.time * 10) > 0) { c.fillStyle = 'rgba(255,255,255,0.6)'; c.fill(); }
      c.font = `700 ${9 * u}px ${FONT}`;
      c.fillStyle = st.color(T);
      c.textAlign = 'right';
      c.fillText(st.text, rc.x + rc.w - pad - 14 * u, rc.y + pad + 9.5 * u);
      // value
      c.textAlign = 'left';
      c.font = `800 ${(compact ? 17 : 21) * u}px ${FONT_D}`;
      c.fillStyle = col;
      const vy = rc.y + pad + (compact ? 30 : 36) * u;
      c.fillText(`${fmtInt(r.reported)}`, rc.x + pad, vy);
      const vw = c.measureText(`${fmtInt(r.reported)}`).width;
      c.font = `600 ${10 * u}px ${FONT}`;
      c.fillStyle = hexA(T.text, 0.6);
      c.fillText(r.kind === 'inertia' ? tr('MW virtual') : 'MW', rc.x + pad + vw + 4 * u, vy + 2 * u);
      // set point / armed text
      c.textAlign = 'right';
      if (r.armed) {
        c.fillStyle = Math.sin(this.time * 8) > 0 ? T.accent2 : hexA(T.accent2, 0.6);
        c.font = `800 ${10 * u}px ${FONT_D}`;
        c.fillText(tr('ARMED → {mw}', { mw: fmtInt(r.armed.target) }), rc.x + rc.w - pad, vy);
      } else if (r.kind === 'renewable') {
        c.fillStyle = hexA(T.text, 0.6);
        c.fillText(tr('avail {mw}', { mw: fmtInt(r.avail) }), rc.x + rc.w - pad, vy);
      } else {
        c.fillStyle = hexA(T.text, 0.6);
        c.fillText(tr('set {mw}', { mw: fmtInt(r.set) }), rc.x + rc.w - pad, vy);
      }
      // slider
      const sx = rc.x + pad, sw = rc.w - pad * 2;
      const sy = rc.y + rc.h - pad - (compact ? 16 : 26) * u, sh = 12 * u;
      const lo = r.min, hi = r.cap;
      const px = (v) => sx + ((clamp(v, lo, hi) - lo) / (hi - lo || 1)) * sw;
      c.fillStyle = hexA(T.text, 0.08);
      roundRect(c, sx, sy, sw, sh, sh / 2);
      c.fill();
      if (r.lost > 0) {
        c.fillStyle = hexA(T.crit, 0.35);
        c.fillRect(px(r.cap - r.lost), sy, px(r.cap) - px(r.cap - r.lost), sh);
      }
      const z0 = px(Math.max(0, lo));
      const xo = px(r.reported);
      const fillG = c.createLinearGradient(sx, 0, sx + sw, 0);
      fillG.addColorStop(0, hexA(col, 0.5));
      fillG.addColorStop(1, col);
      c.fillStyle = fillG;
      roundRect(c, Math.min(z0, xo), sy, Math.abs(xo - z0), sh, sh / 2);
      c.fill();
      if (lo < 0) { c.fillStyle = hexA(T.text, 0.6); c.fillRect(z0 - 1, sy - 3 * u, 2, sh + 6 * u); }
      if (r.kind === 'renewable') { c.fillStyle = '#fff'; c.fillRect(px(r.avail) - 1, sy - 2 * u, 2, sh + 4 * u); }
      // setpoint marker
      const xs = px(r.kind === 'renewable' ? r.set : r.set);
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.moveTo(xs, sy - 1);
      c.lineTo(xs - 6 * u, sy - 9 * u);
      c.lineTo(xs + 6 * u, sy - 9 * u);
      c.closePath();
      c.fill();
      if (r.armed) {
        const xa = px(r.armed.target);
        c.strokeStyle = T.accent2;
        c.lineWidth = 2;
        c.setLineDash([3, 3]);
        c.beginPath(); c.moveTo(xa, sy - 6 * u); c.lineTo(xa, sy + sh + 6 * u); c.stroke();
        c.setLineDash([]);
      }
      // footer: energy / start timer / info
      if (!compact) {
        c.textAlign = 'left';
        c.font = `600 ${9.5 * u}px ${FONT}`;
        c.fillStyle = hexA(T.text, 0.55);
        let foot = '';
        if (r.energyMax > 0) {
          const e = r.energy / r.energyMax;
          const label = r.id === 'dr' ? tr('goodwill') : r.id === 'hydro' ? tr('reservoir') : r.id === 'pumped' ? tr('upper basin') : tr('charge');
          foot = `${label} ${Math.round(e * 100)}%`;
          const bw2 = sw * 0.4;
          c.fillStyle = hexA(T.text, 0.1);
          c.fillRect(sx + sw - bw2, sy + sh + 5 * u, bw2, 4 * u);
          c.fillStyle = e < 0.15 ? T.crit : e < 0.35 ? T.warn : col;
          c.fillRect(sx + sw - bw2, sy + sh + 5 * u, bw2 * e, 4 * u);
          c.fillStyle = hexA(T.text, 0.55);
        } else if (r.id === 'gas') {
          foot = r.state === 'starting' ? tr('lighting… {n} s', { n: fmtDec(Math.max(0, r.timer - sim.t), 1) }) : r.state === 'cold' ? tr('cold · 8 s to light') : tr('running');
        } else if (r.id === 'import') {
          foot = `${tr('€{n}/MWh', { n: Math.round(r.def.price * sim.priceFactor) })}${sim.priceFactor > 1 ? ' ▲' : ''}`;
        } else if (r.kind === 'renewable') {
          foot = r.out < r.avail - 5 ? tr('curtailing {mw}', { mw: fmtInt(r.avail - r.out) }) : tr('no curtailment');
        } else if (r.id === 'synth') {
          foot = r.out > 0 ? tr('+{n} MW·s inertia', { n: fmtInt(r.out * 20) }) : tr('off');
        } else foot = tr(r.def.catch).split(/[.;]/)[0];
        c.fillText(foot, sx, sy + sh + 9 * u);
      }
      // overlays
      if (r.ransom) {
        c.fillStyle = 'rgba(0,0,0,0.78)';
        roundRect(c, rc.x, rc.y, rc.w, rc.h, 10 * u);
        c.fill();
        drawIcon(c, 'lock', rc.x + rc.w / 2, rc.y + rc.h / 2 - 10 * u, 12 * u, T.crit, 0.12);
        c.font = `800 ${11 * u}px ${FONT_D}`;
        c.fillStyle = T.crit;
        c.textAlign = 'center';
        c.fillText(tr('ENCRYPTED'), rc.x + rc.w / 2, rc.y + rc.h / 2 + 14 * u);
        c.font = `600 ${9 * u}px ${FONT}`;
        c.fillText(tr('pay 40 BTC in {n} s', { n: Math.max(0, Math.round(60 - (sim.t % 60))) }), rc.x + rc.w / 2, rc.y + rc.h / 2 + 28 * u);
      }
      if (r.isNew && sim.t < 20) {
        c.font = `800 ${9 * u}px ${FONT_D}`;
        c.fillStyle = T.accent2;
        c.textAlign = 'right';
        c.fillText(tr('NEW'), rc.x + rc.w - pad, rc.y + rc.h - pad * 0.4);
      }
      c.restore();
      this.hits.push({ ...rc, type: 'card', i, slider: { x: sx, w: sw, y: sy - 14 * u, h: sh + 28 * u, lo, hi } });
    });
  }

  // -------------------------------------------------------------- actions

  #actions(c, T, sim, L, view) {
    const { x, y, w, h } = L.actions;
    const btns = [
      { id: 'arm', label: tr('ARM'), key: view.keys?.arm },
      { id: 'fire', label: tr('FIRE'), key: view.keys?.fire, hot: sim.controls.some((r) => r.armed) },
      { id: 'zero', label: tr('HAND BACK'), key: view.keys?.zero },
      { id: 'max', label: tr('FULL'), key: view.keys?.max },
    ];
    if (sim.level.security) btns.push({ id: 'security', label: tr('SECURITY'), key: view.keys?.security, hot: sim.activeAttacks().length > 0 && Math.sin(this.time * 6) > 0 });
    btns.push({ id: 'ff', label: '▶▶', key: view.keys?.ff, on: view.ff });
    const gap = 8 * this.u;
    const bw = Math.min(150 * this.u, (w - gap * (btns.length - 1)) / btns.length);
    const total = bw * btns.length + gap * (btns.length - 1);
    let xx = x + (w - total) / 2;
    for (const b of btns) {
      this.#button(c, T, { x: xx, y, w: bw, h }, b.label, b);
      xx += bw + gap;
    }
  }

  #button(c, T, r, label, b) {
    const u = this.u;
    const pressed = this.press && this.press.id === b.id;
    c.save();
    const col = b.hot ? T.accent2 : b.on ? T.accent : T.edge;
    c.fillStyle = pressed ? hexA(T.accent, 0.35) : b.hot ? hexA(T.accent2, 0.22) : hexA(T.bg2, 0.75);
    roundRect(c, r.x, r.y, r.w, r.h, 9 * u);
    c.fill();
    c.strokeStyle = hexA(col, b.hot || b.on ? 1 : 0.6);
    c.lineWidth = 1.5;
    c.stroke();
    if (b.icon) drawIcon(c, b.icon, r.x + r.w / 2, r.y + r.h / 2, r.h * 0.26, T.text, 0.16);
    else {
      c.font = `800 ${Math.min(13 * u, r.w / (label.length * 0.85))}px ${FONT_D}`;
      c.fillStyle = b.hot ? T.accent2 : T.text;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(label, r.x + r.w / 2, r.y + r.h / 2 - (b.key ? 5 * u : 0));
      if (b.key) {
        c.font = `600 ${9 * u}px ${FONT}`;
        c.fillStyle = hexA(T.text, 0.5);
        c.fillText(b.key, r.x + r.w / 2, r.y + r.h / 2 + 10 * u);
      }
    }
    c.restore();
    this.hits.push({ ...r, type: 'btn', id: b.id });
  }

  // ---------------------------------------------------------- right panel

  #rightPanel(c, T, sim, L) {
    const { x, y, w, h } = L.right;
    const u = this.u;
    const pad = 10 * u;
    let yy = y;
    // balance bars
    const bh = Math.min(h * 0.36, 200 * u);
    panel(c, T, x, yy, w, bh);
    this.#balance(c, T, sim, x + pad, yy + pad, w - pad * 2, bh - pad * 2);
    yy += bh + 8 * u;
    // reserves
    const rh = 74 * u;
    panel(c, T, x, yy, w, rh);
    this.#reserves(c, T, sim, x + pad, yy + pad, w - pad * 2, rh - pad * 2);
    yy += rh + 8 * u;
    // sensors
    if (sim.level.security) {
      const sh = 70 * u;
      panel(c, T, x, yy, w, sh, sim.activeAttacks().length ? T.crit : null);
      this.#sensorStrip(c, T, sim, x + pad, yy + pad, w - pad * 2, sh - pad * 2);
      yy += sh + 8 * u;
    }
    // radio
    const rh2 = y + h - yy;
    if (rh2 > 50 * u) {
      panel(c, T, x, yy, w, rh2);
      this.#radioBox(c, T, x + pad, yy + pad, w - pad * 2, rh2 - pad * 2);
    }
  }

  #balance(c, T, sim, x, y, w, h) {
    const u = this.u;
    c.font = `700 ${10 * u}px ${FONT_D}`;
    c.fillStyle = hexA(T.text, 0.6);
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(tr('BALANCE'), x, y);
    const gen = sim.gen, load = sim.load;
    const maxv = Math.max(gen, load) * 1.02;
    const minv = Math.min(gen, load) * 0.9;
    const bx = x, bw = w * 0.22, by = y + 18 * u, bh = h - 36 * u;
    const hgt = (v) => ((v - minv) / (maxv - minv || 1)) * bh;
    const draw = (xx, v, col, label) => {
      c.fillStyle = hexA(T.text, 0.06);
      c.fillRect(xx, by, bw, bh);
      const hh = hgt(v);
      const g = c.createLinearGradient(0, by + bh - hh, 0, by + bh);
      g.addColorStop(0, col);
      g.addColorStop(1, hexA(col, 0.3));
      c.fillStyle = g;
      c.fillRect(xx, by + bh - hh, bw, hh);
      c.font = `600 ${9 * u}px ${FONT}`;
      c.fillStyle = hexA(T.text, 0.6);
      c.textAlign = 'center';
      c.fillText(label, xx + bw / 2, by + bh + 4 * u);
    };
    draw(bx, gen, T.accent, tr('GEN'));
    draw(bx + bw + 6 * u, load, T.accent2, tr('LOAD'));
    // numbers
    const tx = bx + bw * 2 + 18 * u;
    c.textAlign = 'left';
    c.font = `800 ${16 * u}px ${FONT_D}`;
    c.fillStyle = T.accent;
    c.fillText(fmtInt(gen), tx, by);
    c.fillStyle = T.accent2;
    c.fillText(fmtInt(load), tx, by + 24 * u);
    const imb = sim.imbalance;
    c.font = `900 ${20 * u}px ${FONT_D}`;
    const ic = Math.abs(imb) < 50 ? T.good : Math.abs(imb) < 300 ? T.warn : T.crit;
    c.fillStyle = ic;
    c.fillText(`${imb >= 0 ? '+' : '−'}${fmtInt(Math.abs(imb))}`, tx, by + 54 * u);
    c.font = `600 ${9 * u}px ${FONT}`;
    c.fillStyle = hexA(T.text, 0.55);
    c.fillText(tr('MW imbalance'), tx, by + 78 * u);
    c.fillText(tr('inertia {n} GW·s', { n: fmtInt(sim.E / 1000) }), tx, by + 92 * u);
  }

  #reserves(c, T, sim, x, y, w, h) {
    const u = this.u;
    c.font = `700 ${10 * u}px ${FONT_D}`;
    c.fillStyle = hexA(T.text, 0.6);
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(tr('AUTO RESERVE (FCR)'), x, y);
    const by = y + 18 * u, bh = 9 * u;
    c.fillStyle = hexA(T.text, 0.08);
    c.fillRect(x, by, w, bh);
    const frac = clamp(sim.fcr / (sim.fcrCap || 1), -1, 1);
    c.fillStyle = Math.abs(frac) > 0.85 ? T.crit : Math.abs(frac) > 0.5 ? T.warn : T.accent;
    c.fillRect(x + w / 2, by, (w / 2) * frac, bh);
    c.fillStyle = hexA(T.text, 0.6);
    c.fillRect(x + w / 2 - 1, by - 2, 2, bh + 4);
    c.font = `600 ${9.5 * u}px ${FONT}`;
    c.fillText(tr('{mw} of ±{max} MW in use', { mw: (sim.fcr >= 0 ? '+' : '') + fmtInt(sim.fcr), max: fmtInt(sim.fcrCap) }), x, by + bh + 5 * u);
    // money
    const budget = sim.level.goals.budget * sim.diff.budget;
    c.textAlign = 'right';
    c.fillStyle = sim.stats.cost > budget ? T.crit : hexA(T.text, 0.75);
    c.fillText(`${fmtMoney(sim.stats.cost)} / ${fmtMoney(budget)}  ·  ${sim.stats.co2.toFixed(0)} t CO₂`, x + w, by + bh + 20 * u);
    c.textAlign = 'left';
    c.fillStyle = hexA(T.text, 0.6);
    c.fillText(tr('Green {n}%', { n: Math.round((sim.stats.green / Math.max(1, sim.stats.time)) * 100) }), x, by + bh + 20 * u);
  }

  #sensorStrip(c, T, sim, x, y, w, h) {
    const u = this.u;
    c.font = `700 ${10 * u}px ${FONT_D}`;
    c.fillStyle = sim.activeAttacks().length && Math.sin(this.time * 6) > 0 ? T.crit : hexA(T.text, 0.6);
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(tr('SENSORS · {n}/5 TRUSTED', { n: sim.trusted }), x, y);
    const n = sim.sensors.length;
    const sw = (w - (n - 1) * 5 * u) / n;
    sim.sensors.forEach((s, i) => {
      const sx = x + i * (sw + 5 * u), sy = y + 16 * u, sh = h - 16 * u;
      c.fillStyle = s.trusted ? hexA(T.text, 0.06) : hexA(T.crit, 0.18);
      roundRect(c, sx, sy, sw, sh, 5 * u);
      c.fill();
      const dev = clamp(s.value - F0, -0.6, 0.6) / 0.6;
      c.fillStyle = Math.abs(s.value - F0) <= sim.green ? T.good : T.warn;
      c.fillRect(sx + sw / 2, sy + sh * 0.35, (sw / 2 - 3) * dev, 5 * u);
      c.font = `700 ${9 * u}px ${FONT}`;
      c.fillStyle = s.trusted ? T.text : T.crit;
      c.textAlign = 'center';
      c.fillText(fmtDec(s.value, 2), sx + sw / 2, sy + sh * 0.52);
      c.font = `600 ${8 * u}px ${FONT}`;
      c.fillStyle = hexA(T.text, 0.55);
      c.fillText(s.trusted ? s.name.slice(0, 6) : tr('UNTRUSTED'), sx + sw / 2, sy + 3 * u);
      this.hits.push({ x: sx, y: sy, w: sw, h: sh, type: 'sensor', i });
    });
  }

  #radioBox(c, T, x, y, w, h) {
    const u = this.u;
    c.font = `700 ${10 * u}px ${FONT_D}`;
    c.fillStyle = hexA(T.text, 0.6);
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(tr('RADIO'), x, y);
    let yy = y + 18 * u;
    c.font = `500 ${11.5 * u}px ${FONT}`;
    for (const m of this.radio) {
      const age = this.time - m.t;
      const a = clamp(1 - age / 30, 0.25, 1);
      c.globalAlpha = a;
      c.fillStyle = whoColor(T, m.who);
      c.font = `800 ${10 * u}px ${FONT}`;
      c.fillText(tr(m.who).toUpperCase(), x, yy);
      yy += 13 * u;
      c.font = `500 ${11.5 * u}px ${FONT}`;
      c.fillStyle = T.text;
      const lines = wrap(c, say(m.text), w);
      for (const ln of lines) {
        if (yy > y + h - 12 * u) break;
        c.fillText(ln, x, yy);
        yy += 15 * u;
      }
      yy += 6 * u;
      c.globalAlpha = 1;
      if (yy > y + h - 14 * u) break;
    }
  }

  #infoStrip(c, T, sim, L) {
    const { x, y, w, h } = L.info;
    const u = this.u;
    panel(c, T, x, y, w, h);
    const pad = 8 * u;
    c.textBaseline = 'top';
    c.textAlign = 'left';
    c.font = `800 ${13 * u}px ${FONT_D}`;
    const imb = sim.imbalance;
    c.fillStyle = Math.abs(imb) < 50 ? T.good : Math.abs(imb) < 300 ? T.warn : T.crit;
    c.fillText(`${imb >= 0 ? '+' : '−'}${fmtInt(Math.abs(imb))} MW`, x + pad, y + pad);
    c.font = `600 ${9 * u}px ${FONT}`;
    c.fillStyle = hexA(T.text, 0.6);
    c.fillText(`FCR ${fmtInt(sim.fcr)} · ${fmtMoney(sim.stats.cost)}`, x + pad, y + pad + 18 * u);
    if (sim.level.security) {
      const n = sim.sensors.length, sw = 30 * u;
      sim.sensors.forEach((s, i) => {
        const sx = x + w * 0.32 + i * (sw + 4 * u), sy = y + pad;
        c.fillStyle = s.trusted ? hexA(T.text, 0.08) : hexA(T.crit, 0.3);
        roundRect(c, sx, sy, sw, h - pad * 2, 4 * u);
        c.fill();
        c.fillStyle = Math.abs(s.value - F0) <= sim.green ? T.good : T.warn;
        c.font = `700 ${8 * u}px ${FONT}`;
        c.textAlign = 'center';
        c.fillText(fmtDec(s.value, 1), sx + sw / 2, sy + 4 * u);
        c.fillStyle = hexA(T.text, 0.55);
        c.fillText(s.trusted ? s.name.slice(0, 3) : '✕', sx + sw / 2, sy + 18 * u);
        this.hits.push({ x: sx, y: sy, w: sw, h: h - pad * 2, type: 'sensor', i });
      });
      c.textAlign = 'left';
    }
    const m = this.radio[0];
    if (m) {
      const rx = sim.level.security ? x + w * 0.32 + 5 * 34 * u + 4 * u : x + w * 0.38;
      c.font = `800 ${9 * u}px ${FONT}`;
      c.fillStyle = whoColor(T, m.who);
      c.fillText(tr(m.who).toUpperCase(), rx, y + pad);
      c.font = `500 ${10 * u}px ${FONT}`;
      c.fillStyle = T.text;
      const lines = wrap(c, say(m.text), x + w - rx - pad);
      lines.slice(0, 2).forEach((ln, i) => c.fillText(ln, rx, y + pad + 12 * u + i * 12 * u));
    }
  }

  // ---------------------------------------------------------- security

  #securityPanel(c, T, sim, L) {
    const u = this.u;
    const w = Math.min(this.W - 24 * u, 620 * u), h = Math.min(this.H - 40 * u, 430 * u);
    const x = (this.W - w) / 2, y = (this.H - h) / 2;
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.45)';
    c.fillRect(0, 0, this.W, this.H);
    panel(c, T, x, y, w, h, T.crit);
    const pad = 16 * u;
    c.font = `900 ${18 * u}px ${FONT_D}`;
    c.fillStyle = T.crit;
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(tr('SECURITY OPERATIONS'), x + pad, y + pad);
    c.font = `500 ${11 * u}px ${FONT}`;
    c.fillStyle = hexA(T.text, 0.7);
    c.fillText(tr('Compare the sensors. The hum and the balance bar come from separate paths.'), x + pad, y + pad + 26 * u);
    // sensors
    const items = [];
    const n = sim.sensors.length;
    const sw = (w - pad * 2 - (n - 1) * 8 * u) / n, sh = 110 * u, sy = y + pad + 50 * u;
    sim.sensors.forEach((s, i) => {
      const sx = x + pad + i * (sw + 8 * u);
      const selected = this.secSel === i;
      c.fillStyle = s.trusted ? hexA(T.text, 0.06) : hexA(T.crit, 0.2);
      roundRect(c, sx, sy, sw, sh, 8 * u);
      c.fill();
      if (selected) { c.strokeStyle = T.accent; c.lineWidth = 2; c.stroke(); }
      // mini gauge
      const gx = sx + sw / 2, gy = sy + 58 * u, gr = Math.min(sw * 0.38, 34 * u);
      c.strokeStyle = hexA(T.text, 0.2);
      c.lineWidth = 4 * u;
      c.beginPath(); c.arc(gx, gy, gr, angleOf(48.5), angleOf(51.5)); c.stroke();
      c.strokeStyle = T.good;
      c.beginPath(); c.arc(gx, gy, gr, angleOf(F0 - sim.green), angleOf(F0 + sim.green)); c.stroke();
      const a = angleOf(s.value);
      c.strokeStyle = s.trusted ? T.needle : T.crit;
      c.lineWidth = 2.5 * u;
      c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx + Math.cos(a) * gr, gy + Math.sin(a) * gr); c.stroke();
      c.font = `800 ${12 * u}px ${FONT_D}`;
      c.textAlign = 'center';
      c.fillStyle = T.text;
      c.fillText(fmtDec(s.value, 2), gx, gy + 8 * u);
      c.font = `700 ${10 * u}px ${FONT}`;
      c.fillText(s.name, gx, sy + 8 * u);
      c.fillStyle = s.trusted ? T.good : T.crit;
      c.fillText(s.trusted ? `${i + 1} · ${tr('TRUSTED')}` : `${i + 1} · ${tr('UNTRUSTED')}`, gx, sy + sh - 18 * u);
      this.hits.push({ x: sx, y: sy, w: sw, h: sh, type: 'sensor', i });
      items.push('s' + i);
    });
    // countermeasures
    const acts = [
      ['block', tr('BLOCK BOTNET'), tr('Take the region running the swarm offline')],
      ['manual', tr('MANUAL MODE'), tr('Fake telemetry or encrypted panels: run plants by hand')],
      ['cutoff', tr('CUT REMOTE ACCESS'), tr('Breakers opening by themselves: isolate the substation')],
      ['distrust', tr('DISTRUST FORECAST'), tr('The lane disagrees with calendar and weather')],
    ];
    const ay = sy + sh + 16 * u;
    const aw = (w - pad * 2 - 8 * u) / 2, ah = (y + h - pad - ay - 8 * u) / 2;
    acts.forEach(([id, label, hint], i) => {
      const ax = x + pad + (i % 2) * (aw + 8 * u), yy = ay + Math.floor(i / 2) * (ah + 8 * u);
      const selected = this.secSel === n + i;
      c.fillStyle = selected ? hexA(T.accent, 0.25) : hexA(T.text, 0.06);
      roundRect(c, ax, yy, aw, ah, 8 * u);
      c.fill();
      c.strokeStyle = selected ? T.accent : hexA(T.edge, 0.8);
      c.lineWidth = 1.5;
      c.stroke();
      c.textAlign = 'left';
      c.font = `800 ${12 * u}px ${FONT_D}`;
      c.fillStyle = T.text;
      c.fillText(label, ax + 10 * u, yy + 8 * u);
      c.font = `500 ${10 * u}px ${FONT}`;
      c.fillStyle = hexA(T.text, 0.65);
      wrap(c, hint, aw - 20 * u).slice(0, 2).forEach((ln, k) => c.fillText(ln, ax + 10 * u, yy + 26 * u + k * 13 * u));
      this.hits.push({ x: ax, y: yy, w: aw, h: ah, type: 'counter', id });
    });
    // close
    const cb = { x: x + w - pad - 34 * u, y: y + pad - 4 * u, w: 34 * u, h: 34 * u };
    this.#button(c, T, cb, '✕', { id: 'security' });
    c.restore();
  }

  // -------------------------------------------------------------- attract

  #attract(c, T, dt) {
    const { W, H } = this;
    const tod = (this.time * 6 + 22 * 60) % 1440;
    this.#sky(c, T, 0, 0, W, H * 0.62, 23 * 60 + Math.sin(this.time * 0.05) * 60, 0.75, [], null, 1.4);
    // floor reflection
    const g = c.createLinearGradient(0, H * 0.62, 0, H);
    g.addColorStop(0, hexA(T.accent, 0.08));
    g.addColorStop(1, T.bg0);
    c.fillStyle = g;
    c.fillRect(0, H * 0.62, W, H * 0.38);
    // perspective grid
    c.strokeStyle = hexA(T.accent, 0.18);
    c.lineWidth = 1;
    const hy = H * 0.62;
    for (let i = -20; i <= 20; i++) {
      c.beginPath(); c.moveTo(W / 2 + i * 8, hy); c.lineTo(W / 2 + i * W * 0.12, H); c.stroke();
    }
    for (let k = 0; k < 14; k++) {
      const z = ((k + (this.time * 0.6) % 1) / 14);
      const yy = hy + (H - hy) * z * z;
      c.globalAlpha = z;
      c.beginPath(); c.moveTo(0, yy); c.lineTo(W, yy); c.stroke();
    }
    c.globalAlpha = 1;
    // a big faint idle sine (the grid's heartbeat)
    c.save();
    c.globalCompositeOperation = T.light ? 'source-over' : 'lighter';
    c.strokeStyle = hexA(T.accent, 0.25);
    c.lineWidth = 2 * this.u;
    c.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const y = H * 0.78 + Math.sin(x * 0.02 + this.time * 3) * 14 * this.u * (0.6 + 0.4 * Math.sin(this.time * 0.7));
      if (x === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.stroke();
    c.restore();
  }

  // -------------------------------------------------------------------- fx

  #fx(c, T, dt, sim) {
    // particles
    for (const p of this.parts) {
      p.life -= dt / p.d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 300 * this.u * dt;
      p.vx *= 0.98;
      if (p.life <= 0) continue;
      c.globalAlpha = p.life;
      c.fillStyle = p.color;
      c.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
    c.globalAlpha = 1;
    this.parts = this.parts.filter((p) => p.life > 0);
    // popups (above the dial)
    const ctr = this.dialCenter();
    const R = this.L ? this.L.dial.R : 200;
    let k = 0;
    for (const p of this.pops) {
      p.life -= dt / (p.big ? 2.2 : 1.5);
      p.y += dt * 30 * this.u;
      if (p.life <= 0) continue;
      const a = Math.min(1, p.life * 3);
      const sc = p.big ? 1 + (1 - p.life) * 0.15 : 1 + Math.max(0, p.life - 0.85) * 2;
      c.save();
      c.globalAlpha = a;
      c.translate(ctr.x, ctr.y - R * 0.38 - p.y - k * 4 * this.u);
      c.scale(sc, sc);
      c.font = `900 ${(p.big ? 36 : 24) * this.u}px ${FONT_D}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = p.color;
      shadowText(c, say(p.text), 0, 0, hexA(p.color, 0.9), 18 * this.u);
      const sub = typeof p.sub === 'function' ? p.sub() : say(p.sub);
      if (sub) {
        c.font = `700 ${12 * this.u}px ${FONT}`;
        c.fillStyle = '#fff';
        c.fillText(sub, 0, (p.big ? 28 : 22) * this.u);
      }
      c.restore();
      k++;
    }
    this.pops = this.pops.filter((p) => p.life > 0);
    // flashes
    for (const f of this.flashes) {
      f.life -= dt * 2.5;
      if (f.life <= 0) continue;
      c.fillStyle = hexA(f.color, f.a * f.life);
      c.fillRect(0, 0, this.W, this.H);
    }
    this.flashes = this.flashes.filter((f) => f.life > 0);
    // blackout darkness
    if (this.blackout > 0) {
      c.fillStyle = `rgba(0,0,0,${Math.min(0.75, this.blackout * 0.75)})`;
      c.fillRect(0, 0, this.W, this.H);
    }
    // CRT vignette
    const vg = c.createRadialGradient(this.W / 2, this.H / 2, Math.min(this.W, this.H) * 0.45, this.W / 2, this.H / 2, Math.max(this.W, this.H) * 0.8);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, T.light ? 'rgba(0,0,0,0.08)' : 'rgba(0,0,0,0.45)');
    c.fillStyle = vg;
    c.fillRect(0, 0, this.W, this.H);
  }

  // ------------------------------------------------------------- hit test

  hitTest(x, y) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) {
        if (h.type === 'card' && h.slider && y >= h.slider.y && y <= h.slider.y + h.slider.h) {
          return { ...h, onSlider: true, value: sliderValue(h.slider, x) };
        }
        return h;
      }
    }
    return null;
  }

  // Trace chart for the debrief (drawn into its own canvas).
  static drawTrace(cv, result, T, green) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = cv.clientWidth, h = cv.clientHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    const c = cv.getContext('2d');
    c.scale(dpr, dpr);
    const tr = result.trace;
    if (!tr.length) return;
    const t1 = tr[tr.length - 1].t;
    const lo = Math.min(49.4, result.minF - 0.05), hi = Math.max(50.6, result.maxF + 0.05);
    const ty = (f) => h - ((f - lo) / (hi - lo)) * h;
    const tx = (t) => (t / t1) * w;
    c.fillStyle = hexA(T.good, 0.1);
    c.fillRect(0, ty(F0 + green), w, ty(F0 - green) - ty(F0 + green));
    c.strokeStyle = hexA(T.text, 0.15);
    c.beginPath(); c.moveTo(0, ty(F0)); c.lineTo(w, ty(F0)); c.stroke();
    for (const e of result.events) {
      c.strokeStyle = hexA(e.boss ? T.crit : T.accent2, 0.35);
      c.beginPath(); c.moveTo(tx(e.t), 0); c.lineTo(tx(e.t), h); c.stroke();
    }
    c.lineWidth = 2;
    c.shadowColor = T.accent;
    c.shadowBlur = 8;
    for (let i = 1; i < tr.length; i++) {
      const z = tr[i].z;
      c.strokeStyle = [T.good, T.warn, T.bad, T.crit][z];
      c.beginPath();
      c.moveTo(tx(tr[i - 1].t), ty(tr[i - 1].f));
      c.lineTo(tx(tr[i].t), ty(tr[i].f));
      c.stroke();
    }
    c.shadowBlur = 0;
    c.fillStyle = hexA(T.text, 0.6);
    c.font = `600 10px ${FONT}`;
    c.fillText(`${fmtDec(hi, 1)} Hz`, 4, 12);
    c.fillText(`${fmtDec(lo, 1)} Hz`, 4, h - 4);
  }
}

// --------------------------------------------------------------- helpers

function sliderValue(s, x) {
  const f = clamp((x - s.x) / s.w, 0, 1);
  return s.lo + f * (s.hi - s.lo);
}

function statusOf(sim, r) {
  const ok = (T) => T.good, warn = (T) => T.warn, bad = (T) => T.crit, dim = (T) => T.dim;
  if (r.ransom) return { text: tr('LOCKED'), color: bad, blink: true };
  if (r.id === 'import' && r.refused) return { text: tr('REFUSED'), color: bad, blink: true };
  if (r.lost > 0) return { text: tr('TRIPPED'), color: bad, blink: true };
  if (r.state === 'empty') return { text: tr('EMPTY'), color: bad };
  if (r.state === 'optout') return { text: tr('OPT-OUT'), color: bad };
  if (r.manual) return { text: tr('MANUAL'), color: warn };
  if (r.armed) return { text: tr('ARMED'), color: warn, blink: true };
  if (r.id === 'gas') {
    if (r.state === 'cold') return { text: tr('COLD'), color: dim };
    if (r.state === 'starting') return { text: tr('IGNITION'), color: warn, blink: true };
  }
  if (r.state === 'ramping') return { text: tr('RAMPING'), color: warn };
  if (r.state === 'curtailed') return { text: tr('CURTAILED'), color: warn };
  return { text: tr('READY'), color: ok };
}

function laneColor(T, e) {
  if (e.boss) return T.crit;
  if (e.kind === 'trip' || e.kind === 'breaker' || e.kind === 'refuse') return T.crit;
  if (e.kind === 'wind' || e.kind === 'solar') return e.mw < 0 ? T.bad : T.ghost;
  if (e.kind === 'price') return T.accent2;
  if (e.kind === 'botnet') return T.crit;
  return (e.mw || 0) >= 0 ? T.accent2 : T.ghost;
}

function whoColor(T, who) {
  switch (who) {
    case 'Berit': return T.accent;
    case 'SOC': return T.crit;
    case 'Market': return T.accent2;
    case 'Region': return T.bad;
    default: return T.ghost;
  }
}

function panel(c, T, x, y, w, h, edge = null) {
  const u = 1;
  c.save();
  const g = c.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, hexA(T.bg2, T.light ? 0.92 : 0.78));
  g.addColorStop(1, hexA(T.panel || T.bg1, T.light ? 0.85 : 0.7));
  c.fillStyle = g;
  roundRect(c, x, y, w, h, 10 * u);
  c.fill();
  c.strokeStyle = edge ? hexA(edge, 0.75) : hexA(T.edge, 0.55);
  c.lineWidth = 1;
  c.stroke();
  // top highlight
  c.strokeStyle = 'rgba(255,255,255,0.06)';
  c.beginPath();
  c.moveTo(x + 10, y + 1.5);
  c.lineTo(x + w - 10, y + 1.5);
  c.stroke();
  c.restore();
}

function roundRect(c, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function shadowText(c, text, x, y, color, blur) {
  c.save();
  c.shadowColor = color;
  c.shadowBlur = blur;
  c.fillText(text, x, y);
  c.restore();
}

function wrap(c, text, w) {
  const words = String(text).split(' ');
  const out = [];
  let line = '';
  for (const word of words) {
    const t = line ? line + ' ' + word : word;
    if (c.measureText(t).width > w && line) { out.push(line); line = word; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1, 7), 16), pb = parseInt(b.slice(1, 7), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

export { roundRect, mixHex, interp };
