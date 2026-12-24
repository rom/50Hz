// The grid simulation. Pure game logic: no DOM, no audio, no rendering, so
// it can run in a test harness (see tools/simcheck.mjs). It is
// deterministic from its seed.
//
// One equation runs the game (a simplified swing equation):
//   df/dt = f0 / (2 E) * (P_gen - P_load - D (f - f0))
// where E is the kinetic energy of everything spinning (MW·s).

import { clamp, interp, rng, smooth } from './util.js';
import { N_ } from './i18n.js';

// Texts leave the simulation in English, as a string or { text, p }; text.js
// shows them in the player's language.

export const F0 = 50;
export const DT = 0.05; // 20 Hz fixed step
const SENSOR_NAMES = ['Luleå', 'Sundsvall', 'Stockholm', 'Göteborg', 'Malmö'];
const ORDER = ['battery', 'dr', 'gas', 'import', 'hydro', 'pumped', 'synth', 'wind', 'solar', 'nuclear'];
const UFLS = [48.8, 48.6, 48.4, 48.2, 48.0];
const GRADE_WINDOW = 12;

export class Sim {
  /**
   * @param {object} data    /api/levels payload (resources, scoring, ...)
   * @param {object} level   one level
   * @param {object} diff    one difficulty
   * @param {object} opts    {strength, stamina, trigger, seed}
   */
  constructor(data, level, diff, opts = {}) {
    this.data = data;
    this.level = level;
    this.diff = diff;
    this.scoring = data.scoring;
    this.opts = opts;
    this.rand = rng(opts.seed ?? level.id * 1009 + diff.index * 7);
    this.strength = opts.strength ?? 1;
    this.stamina = opts.stamina ?? 1;
    this.trigger = opts.trigger ?? 0.08;
    this.green = diff.green;

    this.t = 0;
    this.dur = level.duration;
    this.f = F0;
    this.fMeas = F0;
    this.dfdt = 0;
    this.rocof = 0;
    this.ghost = F0;
    this.fcr = 0;
    this.imbalance = 0;
    this.E = 1;
    this.zone = 0;
    this.shed = 0; // MW
    this.shedBlocks = [];
    this.lostGen = 0; // generic generation lost (lines)
    this.losses = []; // {mw, until, restore}
    this.nuclearLost = 0;
    this.windTripped = 0;
    this.priceFactor = 1;
    this.state = 'running';
    this.reason = '';
    this.out = []; // messages for the presentation layer
    this.history = [];
    this.trace = [];
    this.minF = F0;
    this.maxF = F0;
    this.selected = 0;
    this.securityOpen = false;
    this.forecastDistrusted = false;
    this.remoteCut = false;
    this.slowmo = 0;
    this.noise = 0;
    this.noiseTarget = 0;
    this.overTimer = 0;
    this.rocofTimer = 0;
    this.rocofCool = 0;
    this.restoreTimer = 0;
    this.radioIdx = 0;

    this.stats = {
      green: 0, yellow: 0, orange: 0, red: 0, time: 0, stability: 0, events: 0, foiled: 0, missed: 0,
      cost: 0, co2: 0, shedMWs: 0, combo: 0, maxCombo: 0, falseAlarms: 0, nearMiss: null,
      grades: { perfect: 0, good: 0, wobble: 0, shed: 0 },
    };

    this.#buildResources();
    this.#buildEvents();
    this.#buildSensors();
    if (level.boss) {
      const hp = level.boss.hp * diff.bossHP;
      this.boss = { ...level.boss, hp, max: hp, phase: 1, defeatedAt: 0, hitFlash: 0 };
    }
    this.#balanceStart();
  }

  // ------------------------------------------------------------------ setup

  #buildResources() {
    const L = this.level;
    const base = Object.fromEntries(this.data.resources.map((r) => [r.id, r]));
    const listed = Object.fromEntries(L.resources.map((r) => [r.id, r]));
    const windMax = Math.max(0, ...L.wind.map((p) => p.mw));
    const solarMax = Math.max(0, ...L.solar.map((p) => p.mw));
    const list = [];
    for (const id of ORDER) {
      const def = base[id];
      const lr = listed[id];
      let present = !!lr;
      if (id === 'nuclear') present = L.nuclear > 0;
      if (id === 'wind') present = present || windMax > 0;
      if (id === 'solar') present = present || solarMax > 0;
      if (!present) continue;
      const r = {
        id, def, name: def.name, short: def.short, color: def.color, icon: def.icon, kind: def.kind,
        cap: lr?.cap || def.cap, min: def.min, energyMax: 0, energy: 0,
        locked: !lr || !!lr.locked, isNew: !!lr?.new,
        set: 0, out: 0, reported: 0, lost: 0, state: 'ok', timer: 0,
        armed: null, manual: false, hacked: false, hackOut: 0, ransom: false, refused: false,
        queue: [], effSet: 0, idle: 0, failUntil: -1, starts: 0, mwsOut: 0, avail: 0, rampOut: 0,
      };
      if (id === 'nuclear') { r.cap = L.nuclear; r.locked = true; }
      if (id === 'wind') { r.cap = Math.ceil((windMax * 1.6 + 500) / 100) * 100; r.min = 0; }
      if (id === 'solar') { r.cap = Math.ceil((solarMax * 1.4 + 300) / 100) * 100; r.min = 0; }
      if (id === 'battery' || id === 'dr' || id === 'pumped') {
        const e = (lr?.energy || def.energy) * r.cap * this.stamina;
        r.energyMax = e;
        r.energy = id === 'pumped' ? e * 0.5 : e;
      }
      if (id === 'hydro' && lr?.energy) {
        r.energyMax = lr.energy * r.cap * this.stamina;
        r.energy = r.energyMax;
      }
      if (id === 'gas') r.state = 'cold';
      list.push(r);
    }
    this.res = list;
    this.byId = Object.fromEntries(list.map((r) => [r.id, r]));
    this.controls = list.filter((r) => !r.locked);
  }

  #buildEvents() {
    const di = this.diff.index;
    const scale = this.diff.eventScale;
    const scaled = new Set(['step', 'spike', 'bump', 'trip', 'wind', 'solar', 'botnet', 'breaker']);
    this.events = this.level.events
      .filter((e) => (e.minDiff || 0) <= di)
      .map((e, i) => {
        const jitter = e.fuzzy ? (this.rand() - 0.5) * e.fuzzy : 0;
        return {
          ...e, idx: i,
          at: Math.max(0.5, e.t + jitter),
          mw: scaled.has(e.kind) ? (e.mw || 0) * scale : e.mw || 0,
          started: false, done: false, foiled: false, pulses: 0, nextPulse: 0,
        };
      });
    this.notes = [];
    this.attacks = this.events.filter((e) => e.counter);
  }

  #buildSensors() {
    this.sensors = SENSOR_NAMES.map((name, i) => ({
      name, i, value: F0, trusted: true, attack: null, frozen: null, bias: (this.rand() - 0.5) * 0.004,
      lag: 0.15 + this.rand() * 0.35, patchAt: 0,
    }));
  }

  #balanceStart() {
    const t = 0;
    const load = interp(this.level.demand, t);
    let net = load - this.level.nuclear;
    for (const id of ['wind', 'solar']) {
      const r = this.byId[id];
      if (!r) continue;
      r.avail = this.#renewAvail(id, t);
      r.set = r.cap;
      r.rampOut = r.cap;
      r.out = r.avail;
      net -= r.out;
    }
    const n = this.byId.nuclear;
    if (n) n.out = n.reported = this.level.nuclear;
    const h = this.byId.hydro;
    if (h) {
      const v = clamp(net, 0, h.cap);
      h.set = h.out = h.effSet = h.reported = v;
      net -= v;
    }
    // Surplus at the start: curtail renewables.
    for (const id of ['solar', 'wind']) {
      const r = this.byId[id];
      if (net < 0 && r && !r.locked) {
        const cut = Math.min(r.out, -net);
        r.set = r.rampOut = Math.round(r.out - cut);
        r.out = r.reported = r.set;
        net += cut;
      }
    }
    for (const r of this.res) r.reported = r.out;
    this.loadBase = load;
    this.load = load;
    this.gen = load;
  }

  // -------------------------------------------------------------- queries

  timeOfDay(t = this.t) { return this.level.start + t * this.level.clockRate; }

  zoneOf(f) {
    const d = Math.abs(f - F0);
    if (d <= this.green) return 0;
    if (d <= 0.5) return 1;
    if (d <= 1.0) return 2;
    return 3;
  }

  // The forecast the player sees: base demand plus every announced event.
  forecastAt(t) {
    let v = interp(this.level.demand, t);
    for (const e of this.events) {
      if (!this.#visibleOnLane(e)) continue;
      if (['step', 'spike', 'bump'].includes(e.kind)) v += this.#loadValue(e, t, e.t);
      else if (e.kind === 'wind' || e.kind === 'solar') v -= this.#loadValue({ ...e, kind: 'step', dur: 0 }, t, e.t);
    }
    v -= this.level.nuclear;
    v -= this.byId.wind ? interp(this.level.wind, t) : 0;
    v -= this.byId.solar ? interp(this.level.solar, t) : 0;
    return v;
  }

  #visibleOnLane(e) {
    if (e.fake) return this.#poisonActive() && !this.forecastDistrusted;
    if (e.hidden) return false;
    return !!e.forecast;
  }

  #poisonActive() {
    return this.events.some((e) => e.kind === 'poison' && !e.done && !e.foiled);
  }

  // Lane markers: announced events, and surprises once they happened.
  laneEvents() {
    const out = [];
    for (const e of this.events) {
      if (e.counter && e.kind !== 'botnet') continue;
      if (['price', 'gasfail', 'refuse'].includes(e.kind) && !e.forecast && !e.started) continue;
      const shown = this.#visibleOnLane(e) || (e.started && !e.fake);
      if (!shown) continue;
      out.push(e);
    }
    return out;
  }

  calm() {
    if (Math.abs(this.f - F0) > 0.05 || this.notes.length) return false;
    if (this.attacks.some((a) => a.started && !a.done && !a.foiled)) return false;
    return !this.events.some((e) => !e.started && e.at - this.t < 10);
  }

  nextEventIn() {
    let m = Infinity;
    for (const e of this.events) if (!e.started && e.at > this.t) m = Math.min(m, e.at - this.t);
    return m;
  }

  activeAttacks() { return this.attacks.filter((a) => a.started && !a.done && !a.foiled); }

  effCap(r) { return Math.max(0, r.cap - r.lost); }

  stepSize(r) { return Math.max(25, Math.round(r.cap / 40 / 25) * 25); }

  // ------------------------------------------------------------ player API

  emit(type, data = {}) { this.out.push({ type, ...data }); }

  canControl(r) {
    if (!r || r.locked) return false;
    if (r.ransom) return false;
    if (r.id === 'import' && r.refused) return false;
    return this.state === 'running';
  }

  select(i) {
    if (i >= 0 && i < this.controls.length) {
      this.selected = i;
      this.emit('sfx', { name: 'select' });
    }
  }

  get sel() { return this.controls[this.selected]; }

  adjust(r, delta) {
    if (!Number.isFinite(delta)) return;
    if (!this.canControl(r)) {
      if (r && r.ransom) this.emit('sfx', { name: 'deny' });
      return;
    }
    if (r.armed) {
      r.armed.target = clamp(r.armed.target + delta, r.min, this.effCap(r));
      return;
    }
    r.set = clamp(r.set + delta, r.min, r.cap);
  }

  setTarget(r, v) {
    if (!this.canControl(r) || !Number.isFinite(v)) return;
    if (r.armed) r.armed.target = clamp(v, r.min, this.effCap(r));
    else r.set = clamp(v, r.min, r.cap);
  }

  zero(r) {
    if (!this.canControl(r)) return;
    r.armed = null;
    r.set = r.kind === 'renewable' ? r.cap : 0;
  }

  max(r) {
    if (!this.canControl(r)) return;
    r.armed = null;
    r.set = r.cap;
  }

  arm(r) {
    if (!this.canControl(r)) return;
    if (r.armed) {
      r.armed = null;
      this.emit('sfx', { name: 'disarm' });
      return;
    }
    const high = this.fMeas > F0 + 0.02;
    const target = high ? (r.min < 0 ? r.min : 0) : this.effCap(r);
    r.armed = { target };
    this.emit('sfx', { name: 'arm' });
  }

  fire(r) {
    if (!r.armed) return;
    r.set = r.armed.target;
    r.armed = null;
    this.emit('fire', { id: r.id });
    this.emit('sfx', { name: r.id === 'battery' ? 'chirp' : r.id === 'hydro' ? 'turbine' : 'fire' });
  }

  fireAll() {
    let n = 0;
    for (const r of this.controls) if (r.armed) { this.fire(r); n++; }
    if (!n) this.emit('toast', { text: N_('Nothing is armed') });
  }

  toggleTrust(i) {
    const s = this.sensors[i];
    if (!s) return;
    s.trusted = !s.trusted;
    this.emit('sfx', { name: s.trusted ? 'select' : 'untrust' });
  }

  // Security countermeasures: block (botnet), manual (setpoint / ransom),
  // cutoff (remote breakers), distrust (forecast poisoning).
  counter(action) {
    if (this.state !== 'running') return;
    const hits = this.activeAttacks().filter((a) => a.counter === action);
    if (action === 'distrust') this.forecastDistrusted = true;
    if (!hits.length) {
      this.stats.falseAlarms++;
      this.stats.cost += 15;
      this.emit('radio', { who: N_('SOC'), text: N_('False alarm: nothing matches that countermeasure. That cost us.') });
      this.emit('sfx', { name: 'deny' });
      if (action === 'cutoff') this.#cutRemote();
      if (action === 'block') this.#shedRegion(150, 15);
      return;
    }
    for (const a of hits) this.#foil(a);
    if (action === 'manual') {
      for (const r of this.res) {
        if (r.hacked || r.ransom) {
          r.hacked = false;
          r.ransom = false;
          r.manual = true;
          r.reported = r.out;
        }
      }
    }
    if (action === 'cutoff') this.#cutRemote();
    if (action === 'block') this.#shedRegion(150, 15);
  }

  #cutRemote() {
    if (this.remoteCut) return;
    this.remoteCut = true;
    const h = this.byId.hydro;
    if (h) {
      h.lost += Math.round(h.cap * 0.1);
      this.emit('radio', { who: N_('SOC'), text: N_('Substation cut from the network. Hydro loses 10% of its capacity.') });
    }
  }

  #shedRegion(mw, secs) {
    this.losses.push({ mw: -mw, until: this.t + secs, restore: 2, kind: 'load' });
    this.emit('radio', { who: 'SOC', text: { text: N_('Botnet region taken offline: {mw} MW of customers dark for a moment.'), p: { mw } } });
  }

  #foil(a) {
    if (a.foiled || a.done) return;
    a.foiled = true;
    this.stats.foiled++;
    this.stats.combo++;
    this.stats.maxCombo = Math.max(this.stats.maxCombo, this.stats.combo);
    const pts = this.scoring.foiled * this.#comboMult();
    this.stats.events += pts;
    this.emit('grade', { grade: 'foiled', label: N_('ATTACK FOILED'), points: Math.round(pts) });
    this.emit('sfx', { name: 'foiled' });
    this.#damageBoss(14);
    for (const s of this.sensors) {
      if (s.attack === a) s.patchAt = this.t + 3;
    }
  }

  // ----------------------------------------------------------------- step

  step(dt = DT) {
    if (this.state !== 'running') {
      if (this.state === 'ending') {
        this.endTimer -= dt;
        this.#physics(dt);
        if (this.endTimer <= 0) this.#finish(this.pendingResult);
      }
      return;
    }
    this.t += dt;
    const t = this.t;
    this.#events(t);
    this.#radio(t);
    this.#physics(dt);
    this.#protection(dt);
    this.#sensors(dt);
    this.#score(dt);
    this.#notes();
    this.#attacks(t);
    this.#armedTriggers();
    if (this.boss) this.#bossTick(dt);

    if ((this.history.length === 0 || t - this.history[this.history.length - 1].t >= 0.2)) {
      const R = this.byId;
      const net = this.loadBase - (R.nuclear ? R.nuclear.out : 0) - (R.wind ? R.wind.avail : 0) - (R.solar ? R.solar.avail : 0);
      this.history.push({ t, f: this.f, fm: this.fMeas, load: this.load, gen: this.gen, net, sup: net + this.imbalance });
      if (this.history.length > 600) this.history.shift();
    }
    if (this.trace.length === 0 || t - this.trace[this.trace.length - 1].t >= 0.5) {
      this.trace.push({ t, f: this.f, z: this.zoneOf(this.f) });
    }

    if (!Number.isFinite(this.f)) this.f = 47;
    if (this.f < 47.5 || this.f > 52.5) {
      this.reason = this.f < 47.5 ? N_('Under-frequency collapse: generators tripped to protect themselves.') : N_('Over-frequency: generators tripped on overspeed.');
      this.#end(false, 2.5, 'blackout');
      return;
    }
    if (t >= this.dur) {
      if (this.boss && this.boss.hp > 0) {
        this.reason = { text: N_('{name} escaped. Keep the needle green and land clean hits to wear it down.'), p: { name: this.boss.name } };
        this.#end(false, 1.5, 'escaped');
      } else {
        this.#end(true, 1.5, 'clear');
      }
    }
  }

  #end(won, delay, why) {
    if (this.state !== 'running') return;
    this.state = 'ending';
    this.endTimer = delay;
    this.pendingResult = { won, why };
    this.emit(won ? 'win' : 'lose', { why });
  }

  #finish(res) {
    this.state = res.won ? 'won' : 'lost';
    this.result = this.#result(res.won, res.why);
    this.emit('finished', { result: this.result });
  }

  // ----------------------------------------------------------------- events

  #events(t) {
    for (const e of this.events) {
      if (e.started || t < e.at) continue;
      e.started = true;
      this.#startEvent(e);
    }
    // timed losses (lines restored, etc.)
    for (const l of this.losses) {
      if (l.until > 0 && t >= l.until && !l.restoring) l.restoring = true;
    }
  }

  #startEvent(e) {
    const t = this.t;
    switch (e.kind) {
      case 'trip': this.#trip(e); break;
      case 'refuse': {
        const r = this.byId.import;
        if (r) {
          const lostMW = Math.max(0, r.out);
          r.refused = true;
          r.refuseUntil = e.dur ? t + e.dur : Infinity;
          r.out = r.reported = 0;
          r.set = 0;
          r.armed = null;
          this.emit('trip', { mw: lostMW, label: e.label });
          this.emit('radio', { who: 'Market', text: e.dur
            ? { text: N_('{label}. Interconnector at zero for {n} minutes.'), p: { label: e.label, n: Math.round(e.dur * this.level.clockRate) } }
            : { text: N_('{label}. Interconnector at zero.'), p: { label: e.label } } });
        }
        break;
      }
      case 'price':
        this.priceFactor = e.offset || 1;
        this.emit('radio', { who: 'Market', text: e.label });
        break;
      case 'gasfail': {
        const g = this.byId.gas;
        if (g) g.failUntil = t + (e.dur || 30);
        break;
      }
      case 'spoof':
      case 'freeze':
        for (const i of e.sensors || []) {
          const s = this.sensors[i];
          if (!s) continue;
          s.attack = e;
          if (e.kind === 'freeze') s.frozen = F0 + (this.rand() - 0.5) * 0.004;
        }
        this.emit('sfx', { name: 'glitch' });
        break;
      case 'setpoint': {
        const r = this.byId[e.target];
        if (r && !r.manual) { r.hacked = true; r.hackOut = r.out; }
        this.emit('sfx', { name: 'glitch' });
        break;
      }
      case 'ransom': {
        const r = this.byId[e.target];
        if (r && !r.manual) { r.ransom = true; r.armed = null; }
        this.emit('ransom', { id: e.target });
        this.emit('sfx', { name: 'ransom' });
        break;
      }
      case 'breaker':
        e.nextPulse = t;
        break;
      case 'botnet':
      case 'poison':
        this.emit('sfx', { name: 'glitch' });
        break;
      default:
        break;
    }
    if (e.grade && !e.fake) {
      let len = GRADE_WINDOW;
      if (e.kind === 'step' || e.kind === 'wind' || e.kind === 'solar') len += Math.min(e.ramp || 0, 60);
      if (e.kind === 'bump') len += (e.dur || 0) * 0.5;
      if (e.kind === 'spike') len += Math.min(e.dur || 0, 15);
      this.notes.push({ e, start: t, end: t + len, worst: 0, shed: false, minF: this.f, maxF: this.f });
    }
    if (e.boss) this.emit('bossAttack', { label: e.label });
    if (e.kind === 'trip' || (e.kind === 'step' && e.ramp <= 1 && !e.forecast)) this.emit('surprise', { label: e.label });
  }

  #trip(e) {
    const r = e.target ? this.byId[e.target] : null;
    const mw = e.mw;
    if (r && r.id === 'nuclear') {
      const m = Math.min(mw, r.out);
      this.nuclearLost += m;
      if (e.dur) this.losses.push({ mw: 0, nuclear: m, until: this.t + e.dur, restore: 10 });
    } else if (r && r.out > 50 && r.id !== 'import') {
      const m = Math.min(mw, r.out);
      r.lost += m;
      r.out = Math.max(0, r.out - m);
      r.reported = r.out;
      if (e.dur) this.losses.push({ mw: 0, res: r, amount: m, until: this.t + e.dur, restore: 0 });
    } else {
      this.losses.push({ mw, until: e.dur ? this.t + e.dur : 0, restore: 6 });
    }
    this.emit('trip', { mw, label: e.label, boss: !!e.boss });
    this.emit('sfx', { name: 'breaker' });
    if (this.opts.slowmo !== false && mw >= 600) this.slowmo = 1.6;
  }

  #radio(t) {
    const lines = this.level.radio || [];
    while (this.radioIdx < lines.length && lines[this.radioIdx].t <= t) {
      const l = lines[this.radioIdx++];
      this.emit('radio', { who: l.who, text: l.text });
    }
  }

  // Load contribution of an event at time t (positive = more demand).
  #loadValue(e, t, at = e.at) {
    if (t < at) return 0;
    const x = t - at;
    const mw = e.mw;
    switch (e.kind) {
      case 'step': {
        const ramp = e.ramp || 0;
        let v = ramp > 0 ? smooth(clamp(x / ramp, 0, 1)) : 1;
        if (e.dur > 0 && x > ramp + e.dur) {
          const y = clamp((x - ramp - e.dur) / Math.max(ramp, 1), 0, 1);
          v *= 1 - smooth(y);
        }
        return mw * v;
      }
      case 'spike': {
        const ramp = e.ramp || 2;
        if (x < ramp) return mw * smooth(x / ramp);
        return mw * Math.exp(-(x - ramp) / Math.max(1, e.dur || 10));
      }
      case 'bump': {
        const d = e.dur || 30;
        if (x > d) return 0;
        return mw * (0.5 - 0.5 * Math.cos((2 * Math.PI * x) / d));
      }
      default:
        return 0;
    }
  }

  #renewAvail(id, t) {
    const L = this.level;
    let v = interp(id === 'wind' ? L.wind : L.solar, t);
    for (const e of this.events) {
      if (e.kind !== id || !e.started) continue;
      const x = t - e.at;
      v += e.mw * (e.ramp > 0 ? smooth(clamp(x / e.ramp, 0, 1)) : 1);
    }
    return Math.max(0, v);
  }

  // --------------------------------------------------------------- physics

  #physics(dt) {
    const t = this.t;
    const L = this.level;
    const G = L.grid;

    // Demand.
    if (this.rand() < dt * 0.5) this.noiseTarget = (this.rand() - 0.5) * 2 * (G.noise || 60);
    this.noise += (this.noiseTarget - this.noise) * dt * 0.6;
    let load = interp(L.demand, t) + this.noise;
    for (const e of this.events) {
      if (e.fake || !e.started) continue;
      if (e.kind === 'step' || e.kind === 'spike' || e.kind === 'bump') load += this.#loadValue(e, t);
      if (e.kind === 'botnet' && !e.foiled && t <= e.at + e.dur) {
        const ph = ((t - e.at) / (e.period || 5)) % 1;
        const edge = 0.06;
        const sq = ph < 0.5 ? smooth(clamp(ph / edge, 0, 1)) : 1 - smooth(clamp((ph - 0.5) / edge, 0, 1));
        load += e.mw * sq;
      }
    }
    this.loadBase = load;

    // Timed generation losses and restores.
    let lostGen = 0;
    let lostLoad = 0;
    for (const l of this.losses) {
      if (l.restoring) {
        l.k = (l.k ?? 1) - dt / Math.max(0.5, l.restore || 0.5);
        if (l.k <= 0) { l.dead = true; if (l.res) l.res.lost = Math.max(0, l.res.lost - l.amount); if (l.nuclear) this.nuclearLost -= l.nuclear; continue; }
        if (l.res && l.k < 0.95 && !l.resDone) { l.res.lost = Math.max(0, l.res.lost - l.amount); l.resDone = true; }
      }
      const k = l.k ?? 1;
      if (l.kind === 'load') lostLoad += -l.mw * k;
      else if (l.nuclear) lostGen += 0; // handled through nuclearLost with restore
      else lostGen += l.mw * k;
    }
    this.losses = this.losses.filter((l) => !l.dead);
    // Breaker attack pulses.
    for (const e of this.events) {
      if (e.kind !== 'breaker' || !e.started || e.done || e.foiled) continue;
      if (t >= e.nextPulse && t <= e.at + e.dur) {
        e.nextPulse = t + (e.period || 12);
        this.losses.push({ mw: e.mw, until: t + (e.period || 12) * 0.6, restore: 1.5 });
        this.emit('trip', { mw: e.mw, label: N_('Breaker opened remotely') });
        this.emit('sfx', { name: 'breaker' });
      }
    }
    this.lostGen = lostGen;

    // Resources.
    let gen = 0;
    let E = 0;
    const hours = (dt * L.clockRate) / 60;
    const rampMul = this.diff.ramp * this.strength;
    for (const r of this.res) {
      this.#resource(r, dt, t, rampMul);
      const actual = r.out;
      gen += actual;
      if (r.def.inertia > 0 && actual > 1) E += r.def.inertia * Math.max(actual, r.cap * 0.15);
      // costs
      if (r.id === 'gas' || r.id === 'import' || r.id === 'dr') {
        let price = r.def.price * (r.id === 'import' ? this.priceFactor : 1);
        if (actual > 0) this.stats.cost += (actual * price * hours) / 1000;
        else if (actual < 0) this.stats.cost -= (-actual * price * 0.5 * hours) / 1000;
        if (r.id === 'gas' && actual > 0) this.stats.co2 += actual * r.def.co2 * hours;
      }
      if (r.id === 'synth' && r.out > 0) this.stats.cost += (r.out * r.def.price * hours) / 1000;
    }
    const synth = this.byId.synth;
    let synthP = 0;
    if (synth && synth.out > 0) {
      E += synth.out * 20;
      synthP = clamp((-this.rocof / 0.5) * synth.out, -synth.out, synth.out);
    }
    E += this.loadBase * 0.25;
    E *= (G.inertia || 1) * this.diff.inertia;
    E = Math.max(E, 1500);
    this.E = E;

    // Primary reserve (FCR), driven by the measured frequency.
    const fcrCap = (G.fcr || 600) * this.diff.fcrScale;
    const gain = (G.fcrGain || 6000) * this.diff.fcrScale;
    const fRef = this.sensors.some((s) => s.trusted) ? this.fMeas : this.f;
    let dev = fRef - F0;
    if (Math.abs(dev) < 0.01) dev = 0; else dev -= Math.sign(dev) * 0.01;
    const fcrTarget = clamp(-gain * dev, -fcrCap, fcrCap);
    this.fcr += (fcrTarget - this.fcr) * clamp(dt / 1.3, 0, 1);
    this.fcrCap = fcrCap;

    const damping = ((G.damping || 2) / 100) * this.loadBase;
    const loadEff = this.loadBase + damping * (this.f - F0) - this.shed - lostLoad;
    this.load = loadEff;
    this.gen = gen + this.fcr + synthP - lostGen;
    const imb = this.gen - loadEff;
    this.imbalance = imb;
    this.dfdt = (F0 * imb) / (2 * E);
    this.f += this.dfdt * dt;
    this.rocof += (this.dfdt - this.rocof) * clamp(dt / 0.25, 0, 1);
    this.minF = Math.min(this.minF, this.f);
    this.maxF = Math.max(this.maxF, this.f);

    // Ghost needle: where frequency is heading in 5 s.
    let fp = this.f, fc = this.fcr;
    for (let i = 0; i < 20; i++) {
      let d = fp - F0;
      d = Math.abs(d) < 0.01 ? 0 : d - Math.sign(d) * 0.01;
      fc += (clamp(-gain * d, -fcrCap, fcrCap) - fc) * (0.25 / 1.3);
      const ip = imb + (fc - this.fcr) - damping * (fp - this.f);
      fp += ((F0 * ip) / (2 * E)) * 0.25;
    }
    this.ghost = this.fMeas + (fp - this.f);
  }

  #resource(r, dt, t, rampMul) {
    const def = r.def;
    if (r.id === 'nuclear') {
      const target = Math.max(0, this.level.nuclear - this.nuclearLost);
      if (target < r.out) r.out = target; // trips are instant
      else r.out = Math.min(target, r.out + 80 * dt); // restart is slow
      r.reported = r.out;
      r.state = this.nuclearLost > 0 ? 'tripped' : 'locked';
      return;
    }
    if (r.kind === 'renewable') {
      r.avail = Math.max(0, this.#renewAvail(r.id, t) - (r.id === 'wind' ? this.windTripped : 0));
      const rate = def.ramp * rampMul;
      r.rampOut += clamp(r.set - r.rampOut, -rate * dt, rate * dt);
      r.out = Math.min(r.avail, Math.max(0, r.rampOut));
      r.reported = r.out;
      r.state = r.out < r.avail - 5 ? 'curtailed' : 'ok';
      return;
    }
    if (r.id === 'import' && r.refused) {
      if (t >= r.refuseUntil) { r.refused = false; this.emit('radio', { who: N_('Market'), text: N_('Interconnector available again.') }); }
      else { r.out = r.reported = 0; r.state = 'refused'; return; }
    }

    // Delayed response (demand response).
    let target = r.set;
    if (def.delay > 0) {
      if (r.queue.length === 0 || r.queue[r.queue.length - 1].v !== r.set) r.queue.push({ t: t + def.delay, v: r.set });
      while (r.queue.length && r.queue[0].t <= t) r.effSet = r.queue.shift().v;
      target = r.effSet;
    }
    const cap = this.effCap(r);
    target = clamp(target, r.min, cap);

    // Storage limits.
    if (r.energyMax > 0) {
      if (r.energy <= 0 && target > 0) target = 0;
      if (r.id !== 'dr' && r.id !== 'hydro' && r.energy >= r.energyMax && target < 0) target = 0;
    }
    if (r.id === 'dr' && r.state === 'optout') {
      target = 0;
      if (t > r.timer) r.state = 'ok';
    }

    // Gas start-up sequence.
    if (r.id === 'gas') {
      if (r.state === 'cold') {
        if (target > 0) {
          r.state = 'starting';
          r.timer = t + def.startTime / this.strength;
          r.starts++;
          this.stats.cost += def.startCost;
          this.emit('sfx', { name: 'ignite' });
        }
        target = 0;
      } else if (r.state === 'starting') {
        if (t >= r.timer) {
          if (t < r.failUntil) {
            r.state = 'cold';
            r.set = 0;
            this.emit('radio', { who: N_('Gas plant'), text: N_('Turbine failed to start! You pressed the button and nothing happened.') });
            this.emit('sfx', { name: 'deny' });
          } else {
            r.state = 'running';
            this.emit('sfx', { name: 'turbine' });
          }
        }
        target = 0;
      } else if (r.state === 'running') {
        if (target <= 0 && r.out <= 1) {
          r.idle += dt;
          if (r.idle > 6) { r.state = 'cold'; r.idle = 0; }
        } else r.idle = 0;
      }
    }

    const rate = def.ramp * rampMul * (r.manual ? 0.6 : 1);
    const prev = r.out;
    if (r.hacked) {
      // Falsified setpoint: telemetry follows the command, the plant does not.
      r.reported += clamp(target - r.reported, -rate * dt, rate * dt);
      r.out = r.hackOut;
    } else {
      r.out += clamp(target - r.out, -rate * dt, rate * dt);
      r.reported = r.out;
    }
    if (r.id === 'hydro' && Math.abs(r.out - prev) > rate * dt * 0.6 && r.out > prev) r.whine = 1;

    // Energy bookkeeping.
    if (r.energyMax > 0) {
      if (r.out > 0) r.energy -= r.out * dt;
      else if (r.out < 0) r.energy -= r.out * dt * 0.9;
      if (r.id === 'dr' && r.out <= 0) r.energy += r.energyMax * 0.012 * dt;
      r.energy = clamp(r.energy, 0, r.energyMax);
      if (r.energy <= 0 && r.out > 0) {
        r.out = Math.max(0, r.out - rate * dt * 4);
        if (r.state !== 'empty' && r.state !== 'optout') {
          if (r.id === 'dr') {
            r.state = 'optout';
            r.timer = t + 20;
            r.set = 0;
            this.emit('radio', { who: N_('Berit'), text: N_('Households are opting out of demand response. Goodwill is gone for now.') });
          } else {
            r.state = 'empty';
            this.emit('radio', { who: 'Berit', text: { text: N_('{name} is empty.'), p: { name: r.name } } });
          }
        }
      } else if (r.state === 'empty' && r.energy > r.energyMax * 0.05) r.state = 'ok';
    }
    if (r.id !== 'gas' && r.state !== 'empty' && r.state !== 'optout') {
      r.state = r.ransom ? 'ransom' : r.hacked ? 'ok' : Math.abs(target - r.out) > 1 ? 'ramping' : 'ok';
    }
    r.mwsOut += Math.max(0, r.out) * dt;
  }

  // ------------------------------------------------------------- protection

  #protection(dt) {
    const f = this.f;
    // Under-frequency load shedding in blocks.
    for (let i = 0; i < UFLS.length; i++) {
      if (f < UFLS[i] && !this.shedBlocks[i]) {
        const mw = this.loadBase * 0.06;
        this.shedBlocks[i] = { mw, k: 0 };
        this.emit('shed', { mw, block: i });
        this.emit('sfx', { name: 'shed' });
        for (const n of this.notes) n.shed = true;
      }
    }
    // Restore shed customers when the grid is healthy again.
    if (this.shedBlocks.some(Boolean) && f > F0 - 0.15) {
      this.restoreTimer += dt;
      if (this.restoreTimer > 3) {
        for (let i = this.shedBlocks.length - 1; i >= 0; i--) {
          if (this.shedBlocks[i] && !this.shedBlocks[i].restoring) {
            this.shedBlocks[i].restoring = true;
            this.emit('radio', { who: N_('Region'), text: N_('Reconnecting a block of customers. Expect a dip.') });
            break;
          }
        }
        this.restoreTimer = 0;
      }
    } else this.restoreTimer = 0;
    let shed = 0;
    for (let i = 0; i < this.shedBlocks.length; i++) {
      const b = this.shedBlocks[i];
      if (!b) continue;
      if (b.restoring) {
        b.k -= dt;
        if (b.k <= 0) { this.shedBlocks[i] = null; continue; }
      } else b.k = Math.min(1, b.k + dt / 0.2);
      shed += b.mw * b.k;
    }
    this.shed = shed;
    this.stats.shedMWs += shed * dt;

    // Over-frequency: wind farms disconnect.
    const w = this.byId.wind;
    if (w) {
      if (f > 50.5) {
        this.windTripped = Math.min(this.windTripped + 300 * dt, interp(this.level.wind, this.t) * 0.6);
        this.overTimer = 0;
        if (!this.ofWarned) { this.ofWarned = true; this.emit('radio', { who: N_('Region'), text: N_('Over-frequency! Wind farms disconnecting.') }); }
      } else if (f < 50.1) {
        this.overTimer += dt;
        if (this.overTimer > 8) this.windTripped = Math.max(0, this.windTripped - 100 * dt);
        if (this.windTripped === 0) this.ofWarned = false;
      }
    }

    // RoCoF relays.
    const lim = this.level.grid.rocofLimit;
    this.rocofCool -= dt;
    if (lim > 0 && Math.abs(this.rocof) > lim) {
      this.rocofTimer += dt;
      if (this.rocofTimer > 0.4 && this.rocofCool <= 0) {
        this.rocofCool = 8;
        this.rocofTimer = 0;
        const mw = 300;
        this.losses.push({ mw, until: this.t + 20, restore: 6 });
        this.emit('trip', { mw, label: N_('RoCoF relays trip wind farms') });
        this.emit('radio', { who: N_('Region'), text: N_('Frequency moved too fast: RoCoF relays tripped 300 MW of wind.') });
        this.emit('sfx', { name: 'breaker' });
      }
    } else this.rocofTimer = 0;
  }

  // ----------------------------------------------------------------- sensors

  #sensors(dt) {
    let sum = 0, n = 0;
    for (const s of this.sensors) {
      if (s.patchAt && this.t >= s.patchAt) {
        s.patchAt = 0;
        s.attack = null;
        s.frozen = null;
        s.trusted = true;
        this.emit('radio', { who: 'SOC', text: { text: N_('Sensor {name} patched and trusted again.'), p: { name: s.name } } });
      }
      const a = s.attack;
      if (a && (a.done && !a.foiled)) { s.attack = null; s.frozen = null; }
      const local = this.f + s.bias + this.dfdt * s.lag * 0.4 + (this.rand() - 0.5) * 0.004;
      let v = local;
      if (s.attack && !s.attack.done) {
        if (s.attack.kind === 'spoof') {
          const x = clamp((this.t - s.attack.at) / 3, 0, 1);
          v = local + s.attack.offset * smooth(x) + Math.sin(this.t * 0.7) * 0.01;
        } else if (s.attack.kind === 'freeze') {
          v = s.frozen;
        }
      }
      s.value += (v - s.value) * clamp(dt / 0.08, 0, 1);
      if (s.trusted) { sum += s.value; n++; }
    }
    this.trusted = n;
    // Before Year 2 nobody tampers with the instruments: the needle shows
    // the true frequency.
    this.fMeas = !this.level.security ? this.f : n ? sum / n : NaN;
  }

  // ----------------------------------------------------------------- scoring

  #comboMult() {
    return Math.min(this.scoring.comboMax, 1 + this.stats.combo * this.scoring.comboStep);
  }

  #score(dt) {
    const z = this.zoneOf(this.f);
    const st = this.stats;
    st.time += dt;
    if (z === 0) { st.green += dt; st.stability += this.scoring.greenPerSec * dt; }
    else if (z === 1) { st.yellow += dt; st.stability += this.scoring.yellowPerSec * dt; }
    else if (z === 2) st.orange += dt;
    else st.red += dt;
    this.zone = z;
  }

  #notes() {
    const t = this.t;
    for (const n of this.notes) {
      n.worst = Math.max(n.worst, this.zoneOf(this.f));
      n.minF = Math.min(n.minF, this.f);
      n.maxF = Math.max(n.maxF, this.f);
      if (this.shed > 0) n.shed = true;
      if (t < n.end) continue;
      n.done = true;
      const st = this.stats;
      let grade, pts = 0, dmg = 0;
      if (n.shed) { grade = 'shed'; st.combo = 0; dmg = 0; }
      else if (n.worst === 0) { grade = 'perfect'; pts = this.scoring.perfect; st.combo++; dmg = 9; }
      else if (n.worst === 1) { grade = 'good'; pts = this.scoring.good; st.combo++; dmg = 5; }
      else { grade = 'wobble'; pts = this.scoring.wobble; dmg = 1; }
      st.grades[grade]++;
      st.maxCombo = Math.max(st.maxCombo, st.combo);
      const p = pts * this.#comboMult();
      st.events += p;
      this.emit('grade', { grade, label: n.e.label, points: Math.round(p), combo: st.combo });
      if (grade !== 'shed' && (n.minF < 49.0 || n.maxF > 51.0)) {
        const v = n.minF < 49.0 ? n.minF : n.maxF;
        st.nearMiss = st.nearMiss == null || Math.abs(v - F0) > Math.abs(st.nearMiss - F0) ? v : st.nearMiss;
        this.emit('nearMiss', { f: v });
      }
      if (dmg) this.#damageBoss(dmg);
    }
    this.notes = this.notes.filter((n) => !n.done);
  }

  #attacks(t) {
    for (const a of this.attacks) {
      if (!a.started || a.done || a.foiled) continue;
      if (a.counter === 'trust') {
        const sensors = (a.sensors || []).map((i) => this.sensors[i]).filter(Boolean);
        if (sensors.length && sensors.every((s) => !s.trusted)) this.#foil(a);
      }
      if (a.counter === 'distrust' && this.forecastDistrusted) this.#foil(a);
      if (!a.foiled && a.dur > 0 && t > a.at + a.dur) {
        a.done = true;
        this.stats.missed++;
        this.emit('grade', { grade: 'missed', label: N_('Attack not countered'), points: 0 });
        for (const r of this.res) {
          if (a.kind === 'setpoint' && r.id === a.target) { r.hacked = false; r.reported = r.out; }
          if (a.kind === 'ransom' && r.id === a.target) r.ransom = false;
        }
      }
    }
  }

  #armedTriggers() {
    const fm = this.fMeas;
    if (!Number.isFinite(fm)) return;
    for (const r of this.controls) {
      if (!r.armed) continue;
      const tgt = r.armed.target;
      if (tgt > r.out && fm < F0 - this.trigger) this.fire(r);
      else if (tgt < r.out && fm > F0 + this.trigger) this.fire(r);
    }
  }

  // -------------------------------------------------------------------- boss

  #damageBoss(d) {
    const b = this.boss;
    if (!b || b.hp <= 0 || this.state !== 'running') return;
    b.hp = Math.max(0, b.hp - d);
    b.hitFlash = 1;
    this.emit('bossHit', { dmg: d });
    const ratio = b.hp / b.max;
    const phase = ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3;
    if (phase > b.phase) {
      b.phase = phase;
      this.emit('bossPhase', { phase });
      if (b.taunts?.length) this.emit('radio', { who: b.name, text: b.taunts[(phase * 3) % b.taunts.length] });
    }
    if (b.hp <= 0) {
      b.defeatedAt = this.t;
      this.emit('bossDefeated', { name: b.name });
      this.emit('radio', { who: 'Berit', text: b.defeat });
      this.#end(true, 3.5, 'boss');
    }
  }

  #bossTick(dt) {
    const b = this.boss;
    b.hitFlash = Math.max(0, b.hitFlash - dt * 2);
    if (this.zone === 0) {
      b.chip = (b.chip || 0) + 0.3 * dt;
      if (b.chip >= 1) { b.chip -= 1; this.#damageBoss(1); }
    }
  }

  // ------------------------------------------------------------------ result

  #result(won, why) {
    const st = this.stats;
    const sc = this.scoring;
    const L = this.level;
    const greenPct = st.time > 0 ? st.green / st.time : 0;
    const budget = L.goals.budget * this.diff.budget;
    const stars = [won, won && greenPct >= L.goals.green, won && st.cost <= budget];
    const nStars = stars.filter(Boolean).length;
    const parts = [];
    const add = (label, v) => parts.push({ label, v: Math.round(v) });
    add(N_('Stability'), st.stability);
    add(N_('Event hits'), st.events);
    if (won) add(N_('Level cleared'), sc.clearBonus);
    if (won && nStars > 1) add({ text: N_('Stars ×{n}'), p: { n: nStars - 1 } }, sc.starBonus * (nStars - 1));
    if (won && this.boss && this.boss.hp <= 0) add({ text: N_('{name} defeated'), p: { name: this.boss.name } }, sc.bossBonus);
    const over = Math.max(0, st.cost - budget);
    if (over > 0) add(N_('Over budget'), -over * 2);
    if (st.co2 > 0) add(N_('CO₂'), -st.co2 * 0.05);
    if (st.shedMWs > 0) add(N_('Customers shed'), -st.shedMWs / 3600 * 40);
    let raw = parts.reduce((a, p) => a + p.v, 0);
    if (!won) raw = 0;
    const score = Math.max(0, Math.round(raw * this.diff.score));
    let grade = 'F';
    if (won) {
      grade = nStars === 3 ? (greenPct >= 0.95 && st.shedMWs === 0 && st.grades.wobble === 0 ? 'S' : 'A') : nStars === 2 ? 'B' : 'C';
    }
    return {
      won, why, reason: this.reason, score, raw: Math.round(raw), parts, stars, nStars, grade, greenPct,
      cost: st.cost, budget, co2: st.co2, shedMWh: st.shedMWs / 3600, minF: this.minF, maxF: this.maxF,
      grades: { ...st.grades }, maxCombo: st.maxCombo, foiled: st.foiled, missed: st.missed,
      boss: this.boss ? { name: this.boss.name, defeated: this.boss.hp <= 0, hp: this.boss.hp / this.boss.max } : null,
      nearMiss: st.nearMiss, trace: this.trace, events: this.events.filter((e) => e.started && !e.fake).map((e) => ({ t: e.at, label: e.label, boss: e.boss })),
      insight: this.#insight(won),
    };
  }

  // One sentence about what would have saved (or what went well).
  #insight(won) {
    const st = this.stats;
    const bat = this.byId.battery;
    if (!won) {
      if (this.boss && this.boss.hp > 0 && this.f > 47.5 && this.f < 52.5) return { text: N_('{name} still had {hp} HP. More green time and cleaner hits wear it down faster.'), p: { name: this.boss.name, hp: Math.round(this.boss.hp) } };
      if (bat && bat.energy < bat.energyMax * 0.1) return N_('The battery was empty when it mattered: hand the load back to hydro or gas after each spike so it can recharge.');
      if (this.f > F0) return N_('Too much power: lower hydro, curtail wind and solar, or absorb with the battery and pumped hydro.');
      const g = this.byId.gas;
      if (g && g.state !== 'running' && g.cap > 0) return N_('Gas was cold when the trip hit. Light it early at low output and it can follow fast.');
      if (this.stats.missed > 0) return N_('An attack went uncountered: open the security panel and act on the tell.');
      return N_('The fall outran your reserves. Arm the battery with a trigger so it fires by itself, and lead with hydro before forecast events.');
    }
    if (st.grades.perfect >= st.grades.good + st.grades.wobble) return N_('Textbook shift: you acted before the events, not after.');
    if (st.cost > this.level.goals.budget * this.diff.budget) return N_('Reliable but expensive: hand back from gas and imports to hydro sooner.');
    if (st.green / Math.max(1, st.time) < this.level.goals.green) return N_('You survived, but the needle drifted. Bring it back to 50.00 after each event to free the automatic reserve.');
    return N_('Solid shift. The lights stayed on and nobody noticed you exist. That is the job.');
  }
}
