// 50 Hz: boot, game loop and the glue between simulation, renderer,
// audio, input and the DOM screens.

import { clamp, fmtDec, fmtInt, sleep } from './util.js';
import { applyTheme, theme } from './themes.js';
import { initStore, savedLang, setSetting, getSettings, onSettings, getProfile, saveProfile, rankOf, recordBest, keyName, strengthBonus, staminaBonus } from './store.js';
import { Sim, DT, F0 } from './sim.js';
import { Renderer } from './render.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { arcade } from './arcade.js';
import { N_, t, pickLang, setLang } from './i18n.js';
import { mountFlags, showFlags } from './flags.js';
import { say } from './text.js';

class App {
  constructor() {
    this.sim = null;
    this.run = null;
    this.mode = 'menu'; // menu | play | paused | over
    this.ff = false;
    this.hold = { up: 0, down: 0 };
    this.lastZone = 0;
    this.alarmT = 0;
    this.pointer = null;
    this.escHeld = 0;
  }

  async boot() {
    setLang(pickLang(savedLang())); // before the screens are made
    const bar = document.querySelector('#boot .boot-bar i');
    const prog = (p) => bar && bar.style.setProperty('width', `${Math.round(p * 100)}%`);
    prog(0.1);
    const [cfg, data] = await Promise.all([this.#json('api/config'), this.#json('api/levels')]);
    prog(0.6);
    this.config = cfg;
    this.data = data;
    this.levels = data.levels;
    initStore(cfg);
    this.audio = new Audio();
    this.input = new Input(getSettings);
    this.input.attach();
    this.renderer = new Renderer(document.getElementById('stage'), getSettings);
    this.ui = new UI(this);
    mountFlags((code) => setSetting('lang', code));
    this.applySettings();
    onSettings(() => this.applySettings());
    try { await document.fonts.ready; } catch { /* */ }
    prog(1);
    this.#wire();
    await sleep(150);
    const boot = document.getElementById('boot');
    boot.classList.add('gone');
    setTimeout(() => boot.remove(), 700);
    this.ui.title();
    this.last = performance.now();
    requestAnimationFrame((now) => this.#frame(now));
  }

  async #json(url) {
    const r = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-cache' });
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
  }

  diffById(id) {
    return this.data.difficulties.find((d) => d.id === id) || this.data.difficulties.find((d) => d.id === 'normal');
  }

  applySettings() {
    const s = getSettings();
    applyTheme(s.theme);
    document.documentElement.style.setProperty('--ui-scale', String(s.uiScale || 1));
    document.documentElement.classList.toggle('reduce-motion', !!s.reduceMotion);
    this.audio.setVolumes({ master: s.master, music: s.musicVol, sfx: s.sfxVol, hum: s.humVol }, { music: s.music, sfx: s.sfx, hum: s.hum });
    this.renderer.resize();
  }

  // Replace {arm}, {fire}... in level texts with the player's own keys.
  fillKeys(text) {
    const k = getSettings().keys;
    return String(text || '').replace(/\{(\w+)\}/g, (m, a) => (k[a] ? keyName(k[a][0]) : m));
  }

  music(kind, level) {
    if (!this.audio.ctx) return;
    if (kind === 'menu') this.audio.playMusic({ style: 'menu', bpm: 96, root: 45, scale: 'dorian', seed: 7 });
    else if (level) this.audio.playMusic(level.music);
  }

  toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  }

  // ------------------------------------------------------------- input

  #wire() {
    window.addEventListener('resize', () => this.renderer.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.renderer.resize(), 200));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'play') this.pause();
      if (document.hidden) this.input.releaseAll();
    });
    const unlock = () => {
      const first = !this.audio.ctx;
      this.audio.unlock();
      if (first && this.audio.ctx) {
        if (this.mode === 'play' && this.sim) { this.music('level', this.sim.level); this.audio.humStart(); } else this.music('menu');
      }
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    this.input.on((ev) => this.#action(ev));

    const cv = this.renderer.cv;
    cv.addEventListener('pointerdown', (e) => this.#pointer(e, 'down'));
    window.addEventListener('pointermove', (e) => this.#pointer(e, 'move'));
    window.addEventListener('pointerup', (e) => this.#pointer(e, 'up'));
    window.addEventListener('pointercancel', (e) => this.#pointer(e, 'up'));
    cv.addEventListener('wheel', (e) => {
      if (this.mode !== 'play' || !this.sim) return;
      e.preventDefault();
      const r = this.sim.sel;
      if (r) this.sim.adjust(r, (e.deltaY < 0 ? 1 : -1) * this.sim.stepSize(r) * (e.shiftKey ? 5 : 1));
    }, { passive: false });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  #action(ev) {
    if (ev.type !== 'action') return;
    const { action: a, down, repeat } = ev;
    // Hold Esc / pause for a second to leave for the arcade.
    if (a === 'pause' || a === 'back') this.escHeld = down && !repeat ? performance.now() : down ? this.escHeld : 0;

    if (this.mode === 'play' && !this.ui.open) return this.#playAction(a, down, repeat);
    if (!down) return;
    if (!this.ui.open) return;
    switch (a) {
      case 'navup': case 'up': if (ev.source === 'pad' || a === 'navup') this.ui.nav(0, -1); break;
      case 'navdown': case 'down': if (ev.source === 'pad' || a === 'navdown') this.ui.nav(0, 1); break;
      case 'navleft': case 'left': if (ev.source === 'pad' || a === 'navleft') this.ui.nav(-1, 0); break;
      case 'navright': case 'right': if (ev.source === 'pad' || a === 'navright') this.ui.nav(1, 0); break;
      case 'confirm': if (!repeat) this.ui.activate(); break;
      case 'back': if (!repeat) this.ui.back(); break;
      case 'pause': if (!repeat && this.mode === 'paused') this.resume(); else if (!repeat) this.ui.back(); break;
      default: break;
    }
  }

  #playAction(a, down, repeat) {
    const sim = this.sim;
    if (!sim) return;
    const r = sim.sel;
    if (a === 'up' || a === 'down') {
      if (sim.securityOpen) { if (down) this.#secNav(a === 'up' ? -1 : 1, 0); return; }
      if (down && !repeat) {
        this.hold[a] = 0.0001;
        if (r) sim.adjust(r, (a === 'up' ? 1 : -1) * sim.stepSize(r) * (this.input.held('coarse') ? 5 : 1));
        this.audio.sfx('tick');
      } else if (!down) this.hold[a] = 0;
      return;
    }
    if (!down) return;
    const m = /^sel([1-9])$/.exec(a);
    if (m) {
      if (sim.securityOpen && sim.level.security) {
        const i = Number(m[1]) - 1;
        if (i < sim.sensors.length) { this.renderer.secSel = i; sim.toggleTrust(i); }
      } else sim.select(Number(m[1]) - 1);
      return;
    }
    if (repeat && !['left', 'right', 'navleft', 'navright'].includes(a)) return;
    switch (a) {
      case 'left': if (sim.securityOpen) this.#secNav(0, -1); else sim.select((sim.selected - 1 + sim.controls.length) % sim.controls.length); break;
      case 'right': if (sim.securityOpen) this.#secNav(0, 1); else sim.select((sim.selected + 1) % sim.controls.length); break;
      case 'arm': if (r) sim.arm(r); break;
      case 'fire':
        if (sim.securityOpen) this.#secActivate();
        else sim.fireAll();
        break;
      case 'confirm': if (sim.securityOpen) this.#secActivate(); break;
      case 'zero': if (r) { sim.zero(r); this.audio.sfx('back'); } break;
      case 'max': if (r) { sim.max(r); this.audio.sfx('confirm'); } break;
      case 'security': this.#toggleSecurity(); break;
      case 'ff': this.ff = !this.ff; this.audio.sfx('click'); break;
      case 'pause': this.pause(); break;
      case 'back': if (sim.securityOpen) this.#toggleSecurity(); break;
      default: break;
    }
  }

  #toggleSecurity() {
    const sim = this.sim;
    if (!sim.level.security) { this.ui.toast(t('No security operations on this shift')); return; }
    sim.securityOpen = !sim.securityOpen;
    this.audio.sfx(sim.securityOpen ? 'confirm' : 'back');
  }

  #secNav(dy, dx) {
    const n = this.sim.sensors.length;
    let i = this.renderer.secSel;
    if (dx) i = clamp(i + dx, 0, n + 3);
    if (dy) {
      if (dy > 0) i = i < n ? n + Math.min(Math.floor(i / Math.max(1, n / 2)), 1) : Math.min(i + 2, n + 3);
      else i = i >= n + 2 ? i - 2 : i >= n ? Math.min(n - 1, (i - n) * Math.ceil(n / 2)) : i;
    }
    this.renderer.secSel = i;
    this.audio.sfx('move');
  }

  #secActivate() {
    const sim = this.sim, i = this.renderer.secSel, n = sim.sensors.length;
    if (i < n) sim.toggleTrust(i);
    else sim.counter(['block', 'manual', 'cutoff', 'distrust'][i - n]);
  }

  #pointer(e, phase) {
    if (this.mode !== 'play' || !this.sim || this.ui.open) { this.pointer = null; this.renderer.press = null; return; }
    const sim = this.sim;
    const x = e.clientX, y = e.clientY;
    if (phase === 'down') {
      this.audio.unlock();
      const h = this.renderer.hitTest(x, y);
      if (!h) return;
      this.pointer = { id: e.pointerId, h };
      if (h.type === 'card') {
        const r = sim.controls[h.i];
        if (sim.selected !== h.i) sim.select(h.i);
        if (h.onSlider && r) { sim.setTarget(r, h.value); this.pointer.drag = true; }
      } else if (h.type === 'btn') {
        this.renderer.press = { id: h.id };
        if (navigator.vibrate && getSettings().vibrate) navigator.vibrate(8);
      } else if (h.type === 'sensor') {
        this.renderer.secSel = h.i;
        sim.toggleTrust(h.i);
      } else if (h.type === 'counter') {
        sim.counter(h.id);
      }
      e.preventDefault();
    } else if (phase === 'move' && this.pointer && this.pointer.id === e.pointerId && this.pointer.drag) {
      const h = this.pointer.h;
      const r = sim.controls[h.i];
      const s = h.slider;
      if (r && s) {
        const v = s.lo + clamp((x - s.x) / s.w, 0, 1) * (s.hi - s.lo);
        sim.setTarget(r, v);
      }
    } else if (phase === 'up' && this.pointer && this.pointer.id === e.pointerId) {
      const h = this.pointer.h;
      if (h.type === 'btn') {
        const h2 = this.renderer.hitTest(x, y);
        if (h2 && h2.type === 'btn' && h2.id === h.id) this.#button(h.id);
      }
      this.pointer = null;
      this.renderer.press = null;
    }
  }

  #button(id) {
    const sim = this.sim;
    const r = sim.sel;
    switch (id) {
      case 'arm': if (r) sim.arm(r); break;
      case 'fire': sim.fireAll(); break;
      case 'zero': if (r) sim.zero(r); break;
      case 'max': if (r) sim.max(r); break;
      case 'security': this.#toggleSecurity(); break;
      case 'ff': this.ff = !this.ff; break;
      case 'pause': this.pause(); break;
      default: break;
    }
  }

  // --------------------------------------------------------------- runs

  #newRun(startLevel) {
    const s = getSettings();
    this.run = { diff: s.difficulty, startLevel, level: startLevel, score: 0, cleared: 0, lives: this.config.lives ?? 3, won: false, submitted: false };
    const p = getProfile();
    p.runs++;
    saveProfile();
  }

  quickContinue() {
    const p = getProfile();
    const id = Math.min(p.unlocked, this.levels.length);
    this.ui.briefing(this.levels[id - 1]);
  }

  startLevel(id, fresh) {
    if (fresh || !this.run) this.#newRun(id);
    this.run.level = id;
    const level = this.levels[id - 1];
    const diff = this.diffById(this.run.diff);
    const p = getProfile();
    const s = getSettings();
    this.sim = new Sim(this.data, level, diff, {
      strength: strengthBonus(p.strength),
      stamina: staminaBonus(p.stamina),
      trigger: s.trigger,
      slowmo: s.slowmo,
      ghost: s.ghost && diff.ghost,
    });
    this.ff = false;
    this.hold = { up: 0, down: 0 };
    this.lastZone = 0;
    this.renderer.blackout = 0;
    this.renderer.secSel = 0;
    this.renderer.radio = [];
    this.renderer.layoutKey = '';
    this.mode = 'countdown';
    this.ui.clear();
    this.audio.unlock();
    this.music('level', level);
    this.ui.countdown(() => {
      this.mode = 'play';
      this.audio.humStart();
      if (level.boss) this.ui.banner(t(level.boss.name), t(level.boss.title), level.boss.color);
      else this.ui.banner(`${level.id}. ${t(level.name)}`, t(level.date));
      arcade.post('level', { level: level.id });
    });
  }

  pause() {
    if (this.mode !== 'play') return;
    this.mode = 'paused';
    this.input.releaseAll();
    this.audio.setIntensity(0.15, 0);
    this.audio.humUpdate(this.sim.fMeas, 0, false);
    this.ui.pause();
  }

  resume() {
    if (this.mode !== 'paused') return;
    this.ui.clear();
    this.mode = 'play';
    this.last = performance.now();
  }

  restartLevel() { this.ui.clear(); this.audio.humStop(); this.startLevel(this.run.level, false); }

  retryLevel() {
    if (this.run.lives <= 0) return this.endRun();
    this.run.lives--;
    this.restartLevel();
  }

  nextLevel() {
    if (this.run.level >= this.levels.length) {
      this.run.won = true;
      this.ui.victory(this.run);
      return;
    }
    this.ui.briefing(this.levels[this.run.level], true);
  }

  endRun() {
    this.audio.humStop();
    this.sim = null;
    this.mode = 'over';
    const run = this.run;
    if (!run || run.score <= 0) { this.mode = 'menu'; this.ui.title(); return; }
    this.ui.gameOver(run);
    this.music('menu');
  }

  async submitScore(name, run) {
    if (run.submitted) throw new Error(N_('Score already submitted'));
    const p = getProfile();
    const body = {
      name, score: Math.round(run.score), difficulty: run.diff, level: run.level, startLevel: run.startLevel,
      cleared: run.cleared, won: !!run.won, rank: rankOf(p.xp).name,
    };
    const r = await fetch('api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || t('Submission failed (HTTP {status})', { status: r.status }));
    run.submitted = true;
    arcade.post('score', { score: body.score });
    return j;
  }

  async fetchScores(diff) {
    return this.#json(`api/scores?difficulty=${encodeURIComponent(diff)}`);
  }

  // Level finished: update run, profile and show the debrief.
  #finished(res) {
    const sim = this.sim;
    const level = sim.level;
    const run = this.run;
    this.audio.humStop(!res.won && res.why === 'blackout');
    this.mode = 'over';
    const p = getProfile();
    if (res.won) {
      run.score += res.score;
      run.cleared++;
      const before = rankOf(p.xp).index;
      const diff = this.diffById(run.diff);
      const mult = 0.6 + diff.index * 0.25;
      const gains = {
        xp: Math.round((100 + level.id * 15 + res.nStars * 40 + (level.boss ? 400 : 0) + (level.boss?.mega ? 1000 : 0)) * mult),
        strength: 1 + (level.boss ? 2 : 0) + (res.nStars === 3 ? 1 : 0),
        stamina: 1 + (level.boss ? 2 : 0) + (res.greenPct > 0.8 ? 1 : 0),
      };
      p.xp += gains.xp;
      p.strength += gains.strength;
      p.stamina += gains.stamina;
      p.won++;
      if (level.boss) p.bosses++;
      p.unlocked = Math.max(p.unlocked, Math.min(level.id + 1, this.levels.length));
      recordBest(run.diff, level.id, res.score, res.nStars);
      gains.rankUp = rankOf(p.xp).index > before;
      saveProfile();
      if (gains.rankUp) setTimeout(() => this.audio.sfx('levelup'), 1300);
      this.ui.debrief(level, res, gains, run);
      arcade.post('levelComplete', { level: level.id, score: run.score });
    } else {
      p.blackouts++;
      saveProfile();
      this.ui.failed(level, res, run);
    }
    this.music('menu');
  }

  // ----------------------------------------------------------- the loop

  #frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.input.poll(dt);
    // Hold Esc for 1 s inside the arcade to leave.
    if (arcade.active && this.escHeld && now - this.escHeld > 1000 && (this.input.held('pause') || this.input.held('back'))) {
      this.escHeld = 0;
      arcade.exit();
    }
    const sim = this.sim;
    if (sim && (this.mode === 'play' || sim.state === 'ending')) this.#tick(dt);
    if (sim && this.mode !== 'play' && this.mode !== 'paused' && this.mode !== 'countdown' && sim.state !== 'ending') {
      // debrief: keep the room alive but quiet
    }
    const menu = this.ui.open && this.ui.current.name !== 'countdown';
    showFlags(menu); // hidden during play
    const s = getSettings();
    const keys = {};
    for (const a of ['arm', 'fire', 'zero', 'max', 'security', 'ff']) keys[a] = keyName((s.keys[a] || [])[0]);
    const showSim = sim && this.mode !== 'menu';
    this.renderer.frame(dt, showSim ? sim : null, {
      runScore: this.run ? this.run.score : 0,
      lives: this.run ? this.run.lives : null,
      maxLives: this.config.lives ?? 3,
      keys,
      ff: this.ff,
      ghost: s.ghost,
      menu,
    });
    requestAnimationFrame((now) => this.#frame(now));
  }

  #tick(dt) {
    const sim = this.sim;
    const diff = sim.diff;
    const s = getSettings();
    let speed = diff.speed * s.gameSpeed;
    if (this.ff && sim.calm()) speed *= 3;
    else if (this.ff && !sim.calm()) this.ff = false;
    if (sim.slowmo > 0) {
      sim.slowmo -= dt;
      if (!s.reduceMotion) speed *= 0.4;
    }
    // continuous adjustment while held
    const r = sim.sel;
    if (r && !sim.securityOpen) {
      const coarse = this.input.held('coarse') ? 3 : 1;
      for (const a of ['up', 'down']) {
        if (this.hold[a] > 0 && this.input.held(a)) {
          this.hold[a] += dt;
          if (this.hold[a] > 0.25) sim.adjust(r, (a === 'up' ? 1 : -1) * r.cap * 0.5 * coarse * dt);
        } else this.hold[a] = 0;
      }
      const an = this.input.pad.analog;
      if (an.up || an.down) sim.adjust(r, (an.up - an.down) * r.cap * 0.6 * dt);
    }
    this.acc = (this.acc || 0) + dt * speed;
    let n = 0;
    while (this.acc >= DT && n < 12) {
      sim.step(DT);
      this.acc -= DT;
      n++;
    }
    if (n >= 12) this.acc = 0;
    this.#messages();
    // sound of the grid
    const dev = (Number.isFinite(sim.f) ? sim.f : 47) - F0;
    if (sim.state === 'running') this.audio.humUpdate(sim.f, dev);
    const z = sim.zone;
    const tension = clamp((Math.abs(dev) - sim.green) / 0.8, 0, 1);
    const prog = sim.t / sim.dur;
    this.audio.setIntensity(clamp(0.35 + prog * 0.45 + (sim.boss ? 0.2 : 0), 0, 1), tension);
    if (z > this.lastZone && sim.state === 'running') {
      if (z >= 2) this.audio.sfx('alarm');
      if (z >= 3) { this.audio.sfx('siren'); this.renderer.flash(theme().crit, 0.25); }
    }
    if (z === 0 && this.lastZone > 0) this.renderer.greenGlow();
    this.alarmT -= dt;
    if (z >= 3 && this.alarmT <= 0 && sim.state === 'running') { this.audio.sfx('alarm'); this.alarmT = 1.2; }
    this.lastZone = z;
  }

  #messages() {
    const sim = this.sim;
    const R = this.renderer;
    const T = theme();
    const s = getSettings();
    const c = R.dialCenter();
    const msgs = sim.out.splice(0);
    for (const m of msgs) {
      switch (m.type) {
        case 'sfx': this.audio.sfx(m.name); break;
        case 'toast': this.ui.toast(say(m.text)); break;
        case 'radio':
          if (s.radio) { R.addRadio(m.who, m.text); this.audio.sfx('radio'); }
          break;
        case 'grade': {
          const col = { perfect: T.good, good: T.accent, wobble: T.warn, shed: T.crit, foiled: T.accent2, missed: T.crit }[m.grade] || T.text;
          const label = { perfect: N_('PERFECT'), good: N_('GOOD'), wobble: N_('WOBBLE'), shed: N_('SHED'), foiled: N_('FOILED'), missed: N_('MISSED') }[m.grade];
          R.popup(label, col, m.grade === 'perfect' || m.grade === 'foiled', m.points ? () => `+${fmtInt(m.points)}${m.combo > 1 ? ' · ' + t('combo ×{n}', { n: m.combo }) : ''}` : m.label);
          if (m.grade === 'perfect' || m.grade === 'foiled') R.burst(c.x, c.y, col, 40, 1.2);
          this.audio.sfx(m.grade === 'missed' ? 'missed' : m.grade === 'shed' ? 'shed' : m.grade === 'foiled' ? 'foiled' : m.grade);
          if (m.combo && m.combo >= 3 && m.combo % 3 === 0) this.audio.sfx('combo');
          break;
        }
        case 'trip':
          R.shake(Math.min(1.2, m.mw / 800));
          R.flash(T.crit, 0.18);
          R.popup(`−${fmtInt(m.mw)} MW`, T.crit, false, m.label || N_('Trip'));
          if (navigator.vibrate && s.vibrate) navigator.vibrate([30, 40, 60]);
          break;
        case 'surprise': R.shake(0.6); break;
        case 'shed':
          R.flash(T.crit, 0.3);
          R.popup(N_('LOAD SHED'), T.crit, true, { text: N_('{mw} MW of customers dark'), p: { mw: fmtInt(m.mw) } });
          break;
        case 'nearMiss': R.popup(N_('NEAR MISS'), T.warn, true, `${fmtDec(m.f, 2)} Hz`); break;
        case 'ransom': R.flash(T.crit, 0.25); R.popup(N_('RANSOMWARE'), T.crit, true, N_('A control panel is encrypted')); break;
        case 'fire': R.burst(c.x, c.y, T.accent, 18, 0.8); break;
        case 'bossAttack':
          R.shake(0.9);
          R.flash(sim.boss ? sim.boss.color : T.crit, 0.3);
          this.audio.sfx('boss');
          R.popup(m.label || N_('BOSS ATTACK'), sim.boss ? sim.boss.color : T.crit, true, '');
          break;
        case 'bossHit': this.audio.sfx('bossHit'); break;
        case 'bossPhase':
          this.ui.banner(t(sim.boss.name), t('Phase {n}', { n: m.phase }), sim.boss.color);
          this.audio.sfx('boss');
          break;
        case 'bossDefeated':
          this.audio.sfx('bossDown');
          R.shake(1.5);
          R.flash('#ffffff', 0.6);
          R.burst(c.x, c.y, sim.boss.color, 120, 2);
          this.ui.banner(t('{name} defeated', { name: t(m.name) }), '', sim.boss.color);
          break;
        case 'win':
          this.audio.sfx('victory');
          R.burst(c.x, c.y, T.good, 80, 1.6);
          break;
        case 'lose':
          if (m.why === 'blackout') {
            this.audio.sfx('blackout');
            this.audio.stopMusic(0.3);
            this.audio.humStop(true);
            this.#fadeBlackout();
          } else this.audio.sfx('missed');
          break;
        case 'finished': setTimeout(() => this.#finished(m.result), 400); break;
        default: break;
      }
    }
  }

  #fadeBlackout() {
    const R = this.renderer;
    const t0 = performance.now();
    const go = () => {
      R.blackout = Math.min(1, (performance.now() - t0) / 1800);
      if (R.blackout < 1 && this.sim) requestAnimationFrame(go);
    };
    go();
  }
}

const app = new App();
window.addEventListener('DOMContentLoaded', () => {
  app.boot().catch((e) => {
    console.error(e);
    const el = document.querySelector('#boot .boot-text');
    if (el) el.textContent = t('Could not start: {error}', { error: e.message });
  });
});
