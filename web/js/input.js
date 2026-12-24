// Keyboard and gamepad input mapped to actions. Keys come from the
// player's bindings (Settings); a few keys are fixed (digits, Enter).

export class Input {
  constructor(getSettings) {
    this.getSettings = getSettings;
    this.handlers = new Set();
    this.heldActions = new Map(); // action -> source count
    this.capture = null;
    this.pad = { prev: {}, repeat: {}, analog: { up: 0, down: 0 }, connected: false };
  }

  on(fn) { this.handlers.add(fn); return () => this.handlers.delete(fn); }

  emit(ev) { for (const f of [...this.handlers]) f(ev); }

  held(action) { return (this.heldActions.get(action) || 0) > 0; }

  // Capture the next key press (for rebinding). fn(code) or fn(null) on Escape.
  captureNext(fn) { this.capture = fn; }

  actionsForCode(code) {
    const keys = this.getSettings().keys;
    const out = [];
    for (const [a, codes] of Object.entries(keys)) if (codes && codes.includes(code)) out.push(a);
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (m) out.push('sel' + m[1]);
    if (code === 'Enter' || code === 'NumpadEnter') out.push('confirm');
    if (code === 'Space' && !out.includes('confirm')) out.push('confirm');
    if (code === 'Escape' || code === 'Backspace') out.push('back');
    if (code === 'ArrowUp' && !out.includes('up')) out.push('navup');
    if (code === 'ArrowDown' && !out.includes('down')) out.push('navdown');
    if (code === 'ArrowLeft' && !out.includes('left')) out.push('navleft');
    if (code === 'ArrowRight' && !out.includes('right')) out.push('navright');
    return out;
  }

  attach(target = window) {
    target.addEventListener('keydown', (e) => this.#key(e, true), true);
    target.addEventListener('keyup', (e) => this.#key(e, false), true);
    target.addEventListener('blur', () => this.releaseAll());
    window.addEventListener('gamepadconnected', () => { this.pad.connected = true; this.emit({ type: 'pad', connected: true }); });
    window.addEventListener('gamepaddisconnected', () => this.emit({ type: 'pad', connected: false }));
  }

  releaseAll() {
    for (const a of this.heldActions.keys()) this.emit({ type: 'action', action: a, down: false, source: 'key' });
    this.heldActions.clear();
    this.keyDown = new Set();
  }

  #key(e, down) {
    if (['Enter', 'NumpadEnter', 'Space'].includes(e.code) && e.target?.closest?.('#lang-flags')) return; // presses the flag
    const tag = (e.target && e.target.tagName) || '';
    const typing = tag === 'INPUT' && e.target.type === 'text';
    if (this.capture && down) {
      e.preventDefault();
      e.stopPropagation();
      const f = this.capture;
      this.capture = null;
      f(e.code === 'Escape' ? null : e.code);
      return;
    }
    if (typing && !['Enter', 'Escape', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const acts = this.actionsForCode(e.code);
    if (!acts.length) return;
    if (typing && e.code === 'Tab') return;
    e.preventDefault();
    this.keyDown = this.keyDown || new Set();
    if (down && e.repeat) {
      for (const a of acts) this.emit({ type: 'action', action: a, down: true, repeat: true, source: 'key', code: e.code });
      return;
    }
    if (down) {
      if (this.keyDown.has(e.code)) return;
      this.keyDown.add(e.code);
    } else this.keyDown.delete(e.code);
    for (const a of acts) {
      const n = (this.heldActions.get(a) || 0) + (down ? 1 : -1);
      this.heldActions.set(a, Math.max(0, n));
      this.emit({ type: 'action', action: a, down, source: 'key', code: e.code });
    }
  }

  // Standard-mapping gamepads, polled every frame.
  poll(dt) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const now = {};
    let up = 0, down = 0;
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const b = (i) => !!(p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.5));
      const ax = p.axes || [];
      const dz = 0.45;
      const map = {
        dup: b(12) || ax[1] < -dz, ddown: b(13) || ax[1] > dz, dleft: b(14) || ax[0] < -dz, dright: b(15) || ax[0] > dz,
        a: b(0), b: b(1), x: b(2), y: b(3), lb: b(4), rb: b(5), back: b(8), start: b(9),
      };
      for (const k in map) if (map[k]) now[k] = true;
      up = Math.max(up, p.buttons[7] ? p.buttons[7].value : 0, ax[3] < -0.3 ? -ax[3] : 0);
      down = Math.max(down, p.buttons[6] ? p.buttons[6].value : 0, ax[3] > 0.3 ? ax[3] : 0);
    }
    this.pad.analog = { up: up > 0.08 ? up : 0, down: down > 0.08 ? down : 0 };
    const acts = {
      dup: ['up', 'navup'], ddown: ['down', 'navdown'], dleft: ['left', 'navleft'], dright: ['right', 'navright'],
      a: ['confirm', 'fire'], b: ['back', 'zero'], x: ['arm'], y: ['security'], lb: ['left', 'navleft'], rb: ['right', 'navright'],
      back: ['ff'], start: ['pause'],
    };
    for (const k in acts) {
      const was = !!this.pad.prev[k], is = !!now[k];
      if (is !== was) {
        for (const a of acts[k]) {
          const n = (this.heldActions.get(a) || 0) + (is ? 1 : -1);
          this.heldActions.set(a, Math.max(0, n));
          this.emit({ type: 'action', action: a, down: is, source: 'pad' });
        }
        this.pad.repeat[k] = 0.4;
      } else if (is && k.startsWith('d')) {
        this.pad.repeat[k] -= dt;
        if (this.pad.repeat[k] <= 0) {
          this.pad.repeat[k] = 0.12;
          for (const a of acts[k]) this.emit({ type: 'action', action: a, down: true, repeat: true, source: 'pad' });
        }
      }
    }
    this.pad.prev = now;
  }
}
