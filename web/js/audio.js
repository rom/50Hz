// Audio: the grid hum, synthesised sound effects and a procedural
// soundtrack for every level. Everything is generated with WebAudio, so
// there are no audio files and the CSP stays strict.

import { clamp, rng } from './util.js';

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10],
};

// Style presets for the soundtrack.
const STYLES = {
  ambient: { kick: 0, snare: 0, hat: 0.3, bass: 0.6, pad: 1, arp: 0.6, lead: 0.3, swing: 0, arpDiv: 2, wave: 'triangle', drive: 0 },
  chill: { kick: 0.6, snare: 0.4, hat: 0.5, bass: 0.8, pad: 0.9, arp: 0.6, lead: 0.4, swing: 0.12, arpDiv: 2, wave: 'triangle', drive: 0 },
  synthwave: { kick: 1, snare: 0.8, hat: 0.6, bass: 1, pad: 0.8, arp: 0.8, lead: 0.6, swing: 0, arpDiv: 4, wave: 'sawtooth', drive: 0.2 },
  techno: { kick: 1, snare: 0.5, hat: 0.9, bass: 1, pad: 0.5, arp: 0.7, lead: 0.3, swing: 0.04, arpDiv: 4, wave: 'square', drive: 0.3 },
  darksynth: { kick: 1, snare: 0.9, hat: 0.6, bass: 1, pad: 0.8, arp: 0.7, lead: 0.5, swing: 0, arpDiv: 4, wave: 'sawtooth', drive: 0.5 },
  industrial: { kick: 1, snare: 1, hat: 0.8, bass: 1, pad: 0.5, arp: 0.5, lead: 0.4, swing: 0, arpDiv: 4, wave: 'square', drive: 0.7 },
  future: { kick: 0.9, snare: 0.6, hat: 0.8, bass: 0.9, pad: 0.9, arp: 1, lead: 0.6, swing: 0.06, arpDiv: 4, wave: 'triangle', drive: 0.15 },
  boss: { kick: 1, snare: 1, hat: 1, bass: 1, pad: 0.7, arp: 1, lead: 0.8, swing: 0, arpDiv: 4, wave: 'sawtooth', drive: 0.8 },
  menu: { kick: 0.5, snare: 0.3, hat: 0.4, bass: 0.7, pad: 1, arp: 0.7, lead: 0.4, swing: 0, arpDiv: 2, wave: 'triangle', drive: 0 },
};

const PROGRESSIONS = [
  [0, 5, 2, 6], [0, 3, 4, 3], [0, 5, 3, 4], [0, 6, 5, 6], [0, 2, 5, 4], [0, 4, 5, 3], [0, 3, 0, 4],
];

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class Audio {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.8, music: 0.55, sfx: 0.8, hum: 0.45 };
    this.on = { music: true, sfx: true, hum: true };
    this.music = null;
    this.intensity = 1;
    this.tension = 0;
  }

  // Create the context (call from a user gesture when possible).
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch { return; }
      const c = this.ctx;
      this.comp = c.createDynamicsCompressor();
      this.comp.threshold.value = -14;
      this.comp.ratio.value = 4;
      this.master = c.createGain();
      this.master.connect(this.comp).connect(c.destination);
      this.musicBus = c.createGain();
      this.sfxBus = c.createGain();
      this.humBus = c.createGain();
      this.musicBus.connect(this.master);
      this.sfxBus.connect(this.master);
      this.humBus.connect(this.master);
      // reverb for music and some effects
      this.reverb = c.createConvolver();
      this.reverb.buffer = this.#impulse(2.4, 2.2);
      this.revGain = c.createGain();
      this.revGain.gain.value = 0.25;
      this.reverb.connect(this.revGain).connect(this.master);
      this.noiseBuf = this.#noise(2);
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  get ready() { return !!this.ctx && this.ctx.state === 'running'; }

  setVolumes(v, on) {
    Object.assign(this.vol, v);
    Object.assign(this.on, on);
    this.applyVolumes();
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.on.music ? this.vol.music * 0.5 : 0, t, 0.1);
    this.sfxBus.gain.setTargetAtTime(this.on.sfx ? this.vol.sfx * 0.7 : 0, t, 0.05);
    this.humBus.gain.setTargetAtTime(this.on.hum ? this.vol.hum : 0, t, 0.1);
  }

  #impulse(sec, decay) {
    const c = this.ctx;
    const len = Math.floor(c.sampleRate * sec);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  #noise(sec) {
    const c = this.ctx;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * sec), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // ------------------------------------------------------------------ hum

  // The hum: grid frequency × 4, a second harmonic, and a detuned partner
  // whose beating grows with the deviation. Pitch follows the frequency.
  humStart() {
    if (!this.ctx || this.hum) return;
    const c = this.ctx;
    const out = c.createGain();
    out.gain.value = 0;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    lp.Q.value = 0.7;
    lp.connect(out).connect(this.humBus);
    const mk = (type, gain) => {
      const o = c.createOscillator();
      o.type = type;
      const g = c.createGain();
      g.gain.value = gain;
      o.connect(g).connect(lp);
      o.start();
      return { o, g };
    };
    const a = mk('sine', 0.32);
    const b = mk('triangle', 0.12);
    const d = mk('sawtooth', 0.0);
    const e = mk('sine', 0.05); // 50 Hz fundamental "body"
    // slow tremolo
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.3;
    const lg = c.createGain();
    lg.gain.value = 0.02;
    lfo.connect(lg).connect(out.gain);
    lfo.start();
    this.hum = { out, lp, a, b, d, e, lfo };
    out.gain.setTargetAtTime(0.22, c.currentTime, 0.6);
  }

  humUpdate(f, dev, alive = true) {
    const h = this.hum;
    if (!h) return;
    const t = this.ctx.currentTime;
    const base = Number.isFinite(f) ? f : 50;
    h.a.o.frequency.setTargetAtTime(base * 4, t, 0.05);
    h.b.o.frequency.setTargetAtTime(base * 8, t, 0.05);
    h.e.o.frequency.setTargetAtTime(base, t, 0.05);
    const ad = clamp(Math.abs(dev), 0, 2.5);
    h.d.o.frequency.setTargetAtTime(base * 4 * (1 + 0.004 + ad * 0.02), t, 0.05);
    h.d.g.gain.setTargetAtTime(clamp(ad * 0.08, 0, 0.12), t, 0.1);
    h.lp.frequency.setTargetAtTime(900 + ad * 1400, t, 0.1);
    if (!alive) h.out.gain.setTargetAtTime(0, t, 0.3);
  }

  humStop(fall = false) {
    const h = this.hum;
    if (!h) return;
    const t = this.ctx.currentTime;
    if (fall) {
      // Blackout: the hum winds down like a dying turbine.
      for (const x of [h.a, h.b, h.d, h.e]) x.o.frequency.exponentialRampToValueAtTime(20, t + 2.4);
      h.out.gain.setTargetAtTime(0, t + 0.8, 0.6);
    } else h.out.gain.setTargetAtTime(0, t, 0.15);
    const stopAt = t + (fall ? 3.5 : 0.8);
    for (const x of [h.a, h.b, h.d, h.e, { o: h.lfo }]) try { x.o.stop(stopAt); } catch { /* */ }
    this.hum = null;
  }

  // ------------------------------------------------------------------ sfx

  #env(g, t, a, peak, d, sustain = 0) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain), t + a + d);
  }

  #tone(type, f0, f1, dur, vol, at = 0, dest = this.sfxBus, rev = 0) {
    const c = this.ctx;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    this.#env(g, t, 0.005, vol, dur);
    o.connect(g).connect(dest);
    if (rev) { const r = c.createGain(); r.gain.value = rev; g.connect(r).connect(this.reverb); }
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  #noiseHit(dur, vol, filter, freq, q = 1, at = 0, dest = this.sfxBus) {
    const c = this.ctx;
    const t = c.currentTime + at;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    const g = c.createGain();
    this.#env(g, t, 0.003, vol, dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
    return f;
  }

  sfx(name) {
    if (!this.ctx || !this.on.sfx) return;
    switch (name) {
      case 'click': this.#tone('square', 1800, 1200, 0.03, 0.08); break;
      case 'select': this.#tone('triangle', 880, 1320, 0.06, 0.12); break;
      case 'move': this.#tone('sine', 660, 700, 0.04, 0.08); break;
      case 'back': this.#tone('triangle', 660, 330, 0.08, 0.12); break;
      case 'confirm': this.#tone('triangle', 660, 660, 0.06, 0.14); this.#tone('triangle', 990, 990, 0.12, 0.14, 0.06); break;
      case 'deny': this.#tone('square', 180, 120, 0.18, 0.12); break;
      case 'tick': this.#tone('sine', 1200, 1200, 0.03, 0.08); break;
      case 'arm':
        this.#tone('square', 440, 880, 0.08, 0.1);
        this.#tone('square', 880, 880, 0.06, 0.08, 0.09);
        break;
      case 'disarm': this.#tone('square', 880, 330, 0.1, 0.08); break;
      case 'fire': this.#tone('sawtooth', 220, 880, 0.18, 0.14); this.#noiseHit(0.15, 0.1, 'highpass', 3000); break;
      case 'chirp':
        this.#tone('sine', 1200, 3600, 0.09, 0.16);
        this.#tone('square', 2400, 4800, 0.05, 0.05, 0.03);
        break;
      case 'ignite':
        this.#noiseHit(0.5, 0.2, 'bandpass', 400, 2);
        this.#tone('sawtooth', 60, 120, 0.6, 0.1);
        break;
      case 'turbine': {
        const c = this.ctx, t = c.currentTime;
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(120, t);
        o.frequency.exponentialRampToValueAtTime(900, t + 1.4);
        const f = c.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.setValueAtTime(400, t);
        f.frequency.exponentialRampToValueAtTime(2400, t + 1.4);
        f.Q.value = 6;
        const g = c.createGain();
        this.#env(g, t, 0.3, 0.09, 1.3);
        o.connect(f).connect(g).connect(this.sfxBus);
        o.start(t);
        o.stop(t + 1.8);
        break;
      }
      case 'breaker':
        // click-clack of breakers opening
        this.#noiseHit(0.05, 0.6, 'bandpass', 2200, 3);
        this.#tone('square', 140, 60, 0.12, 0.25);
        this.#noiseHit(0.06, 0.45, 'bandpass', 1500, 3, 0.09);
        this.#tone('square', 110, 50, 0.1, 0.18, 0.09);
        this.#noiseHit(0.6, 0.12, 'lowpass', 600, 1, 0.1);
        break;
      case 'shed':
        this.#tone('sine', 90, 40, 0.6, 0.4);
        this.#noiseHit(0.4, 0.2, 'lowpass', 300);
        break;
      case 'alarm':
        this.#tone('triangle', 988, 988, 0.12, 0.1);
        this.#tone('triangle', 784, 784, 0.12, 0.1, 0.14);
        break;
      case 'siren': {
        const c = this.ctx, t = c.currentTime;
        const o = c.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(600, t);
        for (let i = 0; i < 4; i++) {
          o.frequency.linearRampToValueAtTime(900, t + i * 0.5 + 0.25);
          o.frequency.linearRampToValueAtTime(600, t + i * 0.5 + 0.5);
        }
        const g = c.createGain();
        this.#env(g, t, 0.05, 0.08, 2);
        o.connect(g).connect(this.sfxBus);
        o.start(t);
        o.stop(t + 2.1);
        break;
      }
      case 'perfect': {
        const notes = [72, 76, 79, 84];
        notes.forEach((n, i) => this.#tone('triangle', midi(n), midi(n), 0.35, 0.09, i * 0.045, this.sfxBus, 0.4));
        this.#tone('sine', midi(96), midi(96), 0.4, 0.04, 0.18, this.sfxBus, 0.5);
        break;
      }
      case 'good':
        [67, 71, 74].forEach((n, i) => this.#tone('triangle', midi(n), midi(n), 0.25, 0.08, i * 0.05, this.sfxBus, 0.3));
        break;
      case 'wobble': this.#tone('triangle', midi(62), midi(60), 0.3, 0.08); break;
      case 'foiled':
        [64, 71, 76, 83].forEach((n, i) => this.#tone('square', midi(n), midi(n), 0.16, 0.06, i * 0.06, this.sfxBus, 0.3));
        this.#noiseHit(0.3, 0.1, 'highpass', 5000);
        break;
      case 'missed': this.#tone('sawtooth', midi(52), midi(46), 0.4, 0.08); break;
      case 'combo': this.#tone('sine', midi(84), midi(91), 0.12, 0.06); break;
      case 'glitch':
        for (let i = 0; i < 6; i++) this.#tone('square', 200 + Math.random() * 2000, 100 + Math.random() * 3000, 0.04, 0.05, i * 0.05);
        this.#noiseHit(0.3, 0.08, 'bandpass', 3000, 8);
        break;
      case 'untrust': this.#tone('square', 520, 260, 0.12, 0.08); break;
      case 'ransom':
        this.#tone('sawtooth', midi(40), midi(39), 1.2, 0.12);
        this.#tone('sawtooth', midi(46), midi(45), 1.2, 0.1);
        break;
      case 'radio':
        this.#noiseHit(0.08, 0.06, 'bandpass', 1800, 4);
        this.#tone('sine', 1500, 1500, 0.05, 0.05, 0.02);
        break;
      case 'boss': {
        // roar: distorted low saw with a noise growl
        this.#tone('sawtooth', 70, 45, 1.2, 0.22, 0, this.sfxBus, 0.5);
        this.#tone('sawtooth', 73, 44, 1.2, 0.16, 0.02);
        this.#noiseHit(1.0, 0.18, 'lowpass', 500, 2);
        break;
      }
      case 'bossHit':
        this.#tone('square', 220, 90, 0.15, 0.12);
        this.#noiseHit(0.12, 0.15, 'bandpass', 900, 2);
        break;
      case 'bossDown':
        [48, 55, 60, 64, 67, 72].forEach((n, i) => this.#tone('sawtooth', midi(n), midi(n), 0.6, 0.07, i * 0.08, this.sfxBus, 0.5));
        this.#noiseHit(1.5, 0.2, 'lowpass', 2000);
        break;
      case 'victory':
        [60, 64, 67, 72, 67, 72, 76, 79].forEach((n, i) => this.#tone('triangle', midi(n), midi(n), 0.3, 0.1, i * 0.11, this.sfxBus, 0.4));
        break;
      case 'star': this.#tone('sine', midi(88), midi(100), 0.25, 0.1, 0, this.sfxBus, 0.5); break;
      case 'levelup':
        [60, 67, 72, 79, 84].forEach((n, i) => this.#tone('square', midi(n), midi(n), 0.15, 0.06, i * 0.07, this.sfxBus, 0.4));
        break;
      case 'blackout':
        this.#tone('sawtooth', 200, 20, 2.5, 0.25);
        this.#noiseHit(2.5, 0.25, 'lowpass', 800);
        this.#noiseHit(0.08, 0.5, 'bandpass', 2000, 3);
        break;
      case 'countdown': this.#tone('square', 880, 880, 0.1, 0.1); break;
      case 'go': this.#tone('square', 1320, 1320, 0.25, 0.12); break;
      default: break;
    }
  }

  // ---------------------------------------------------------------- music

  playMusic(spec) {
    if (!this.ctx) return;
    const key = JSON.stringify(spec);
    if (this.music && this.music.key === key) return;
    this.stopMusic();
    this.music = new Track(this, spec, key);
    this.music.start();
  }

  stopMusic(fade = 0.6) {
    if (this.music) { this.music.stop(fade); this.music = null; }
  }

  // 0..1: how many stems play; tension adds a dissonant pulse.
  setIntensity(x, tension = 0) {
    this.intensity = clamp(x, 0, 1);
    this.tension = clamp(tension, 0, 1);
  }
}

// One procedural track: a lookahead scheduler plays generated patterns.
class Track {
  constructor(audio, spec, key) {
    this.a = audio;
    this.c = audio.ctx;
    this.key = key;
    this.spec = spec;
    this.style = STYLES[spec.style] || STYLES.synthwave;
    const r = rng(spec.seed || 1);
    this.r = r;
    this.bpm = spec.bpm || 110;
    this.root = spec.root || 45;
    this.scale = SCALES[spec.scale] || SCALES.minor;
    this.prog = r.pick(PROGRESSIONS);
    // patterns (16 steps)
    const st = this.style;
    this.kick = this.#pattern(r, st.kick, [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 0.15);
    this.snare = this.#pattern(r, st.snare, [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], 0.08);
    this.hat = this.#pattern(r, st.hat, [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0], 0.4);
    this.bassLine = Array.from({ length: 16 }, (_, i) => (i % 4 === 0 || r() < 0.3 ? (r() < 0.2 ? 7 : 0) + (r() < 0.15 ? 12 : 0) : null));
    this.arpShape = Array.from({ length: 16 }, () => r.int(5));
    this.motif = Array.from({ length: 8 }, () => (r() < 0.6 ? r.int(7) : null));
    this.out = this.c.createGain();
    this.out.gain.value = 0;
    this.out.connect(audio.musicBus);
    this.send = this.c.createGain();
    this.send.gain.value = 0.35;
    this.out.connect(this.send).connect(audio.reverb);
    if (st.drive > 0) {
      this.shaper = this.c.createWaveShaper();
      const n = 1024, curve = new Float32Array(n), k = st.drive * 30;
      for (let i = 0; i < n; i++) { const x = (i / n) * 2 - 1; curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); }
      this.shaper.curve = curve;
      this.shaper.connect(this.out);
    }
    this.step = 0;
    this.bar = 0;
  }

  #pattern(r, amount, base, extra) {
    return base.map((v) => (amount > 0 && (v || r() < extra * amount) ? 1 : 0));
  }

  start() {
    const t = this.c.currentTime;
    this.out.gain.setTargetAtTime(0.9, t, 0.8);
    this.next = t + 0.1;
    this.timer = setInterval(() => this.#schedule(), 25);
  }

  stop(fade) {
    clearInterval(this.timer);
    const t = this.c.currentTime;
    this.out.gain.setTargetAtTime(0, t, fade / 3);
    setTimeout(() => { try { this.out.disconnect(); } catch { /* */ } }, fade * 1000 + 600);
  }

  #schedule() {
    const spb = 60 / this.bpm / 4; // 16th notes
    while (this.next < this.c.currentTime + 0.15) {
      const swing = this.step % 2 === 1 ? this.style.swing * spb : 0;
      this.#play(this.step, this.next + swing, spb);
      this.next += spb;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar++;
    }
  }

  #note(deg, oct = 0) {
    const s = this.scale;
    const o = Math.floor(deg / s.length);
    return this.root + s[((deg % s.length) + s.length) % s.length] + 12 * (o + oct);
  }

  #play(i, t, spb) {
    const st = this.style;
    const I = this.a.intensity;
    const chord = this.prog[Math.floor(this.bar / 2) % this.prog.length];
    const dst = this.shaper || this.out;
    // pad: always (the floor of the music)
    if (i === 0 && this.bar % 2 === 0 && st.pad > 0) {
      for (const d of [0, 2, 4]) this.#voice('sawtooth', midi(this.#note(chord + d, 1)), t, spb * 32, 0.025 * st.pad, 0.9, 1200, this.out, 4);
    }
    if (I > 0.25 && st.bass > 0 && this.bassLine[i] != null) {
      this.#voice(st.wave === 'triangle' ? 'triangle' : 'sawtooth', midi(this.#note(chord, -1) + this.bassLine[i]), t, spb * 1.8, 0.09 * st.bass, 0.01, 500 + 900 * I, dst);
    }
    if (I > 0.45) {
      if (this.kick[i]) this.#kick(t, 0.35 * st.kick);
      if (this.snare[i]) this.#snare(t, 0.16 * st.snare);
    }
    if (I > 0.35 && this.hat[i]) this.#hat(t, 0.05 * st.hat * (i % 4 === 2 ? 1.3 : 0.8));
    if (I > 0.62 && st.arp > 0 && i % (16 / (st.arpDiv * 2)) === 0) {
      const deg = chord + [0, 2, 4, 7, 9][this.arpShape[i]];
      this.#voice(st.wave, midi(this.#note(deg, 1)), t, spb * 0.9, 0.035 * st.arp, 0.003, 2600, this.out);
    }
    if (I > 0.8 && st.lead > 0 && this.bar % 4 >= 2 && i % 2 === 0) {
      const m = this.motif[(i / 2) % 8];
      if (m != null) this.#voice('square', midi(this.#note(chord + m, 2)), t, spb * 1.8, 0.02 * st.lead, 0.01, 3000, this.out, 0.5);
    }
    // tension: a dissonant pulse when the grid is in trouble
    if (this.a.tension > 0.05 && i % 2 === 0) {
      this.#voice('square', midi(this.root + 13 + (i % 4 ? 0 : 6)), t, spb * 0.6, 0.03 * this.a.tension, 0.002, 1800, this.out);
    }
  }

  #voice(type, f, t, dur, vol, att, cutoff, dest, rel = 0.1) {
    const c = this.c;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    let o2 = null;
    if (type === 'sawtooth') {
      o2 = c.createOscillator();
      o2.type = 'sawtooth';
      o2.frequency.setValueAtTime(f * 1.006, t);
    }
    const fl = c.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.setValueAtTime(cutoff, t);
    fl.Q.value = 2;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.max(0.003, att));
    g.gain.setTargetAtTime(0.0001, t + att + dur * 0.6, Math.max(0.03, rel * 0.3 + dur * 0.15));
    o.connect(fl);
    if (o2) o2.connect(fl);
    fl.connect(g).connect(dest);
    const end = t + att + dur + rel + 0.4;
    o.start(t); o.stop(end);
    if (o2) { o2.start(t); o2.stop(end); }
  }

  #kick(t, vol) {
    const c = this.c;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.4);
  }

  #snare(t, vol) {
    const c = this.c;
    const s = c.createBufferSource();
    s.buffer = this.a.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random());
    s.stop(t + 0.2);
    const o = c.createOscillator();
    o.frequency.setValueAtTime(220, t);
    const g2 = c.createGain();
    g2.gain.setValueAtTime(vol * 0.5, t);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o.connect(g2).connect(this.out);
    o.start(t);
    o.stop(t + 0.1);
  }

  #hat(t, vol) {
    const c = this.c;
    const s = c.createBufferSource();
    s.buffer = this.a.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random());
    s.stop(t + 0.06);
  }
}
