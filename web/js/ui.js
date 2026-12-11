// DOM screens: title, difficulty, level map, briefing, pause, debrief,
// game over, top 10, settings and help. All navigable with keyboard,
// gamepad, mouse and touch.

import { h, fmtInt, fmtMoney, clamp } from './util.js';
import { THEMES, THEME_IDS, theme } from './themes.js';
import { ACTIONS, keyName, getSettings, setSetting, getProfile, rankOf, bestFor, totalStars, resetProfile, resetSettings, RANKS } from './store.js';
import { drawBoss, drawWeather, drawIcon } from './icons.js';
import { Renderer } from './render.js';
import { arcade } from './arcade.js';

const root = () => document.getElementById('ui');

export class UI {
  constructor(app) {
    this.app = app;
    this.stack = [];
    this.focusEl = null;
  }

  // ------------------------------------------------------------ plumbing

  get current() { return this.stack[this.stack.length - 1] || null; }
  get open() { return this.stack.length > 0; }

  show(name, el, opts = {}) {
    const r = root();
    if (!opts.overlay) {
      for (const s of this.stack) s.el.remove();
      this.stack = [];
    }
    el.classList.add('screen');
    el.dataset.screen = name;
    r.appendChild(el);
    this.stack.push({ name, el, back: opts.back });
    setTimeout(() => this.#autofocus(el), 30);
    return el;
  }

  close() {
    const s = this.stack.pop();
    if (s) s.el.remove();
    if (this.current) this.#autofocus(this.current.el);
  }

  clear() {
    for (const s of this.stack) s.el.remove();
    this.stack = [];
  }

  back() {
    const s = this.current;
    if (!s) return false;
    if (s.back) { this.app.audio.sfx('back'); s.back(); return true; }
    return false;
  }

  toast(text, err = false) {
    const t = h('div.toast' + (err ? '.err' : ''), text);
    document.getElementById('toasts').appendChild(t);
    setTimeout(() => t.remove(), 3300);
  }

  banner(text, sub = '', color = null) {
    const b = h('div.banner', h('div.b1', text), sub ? h('div.b2', sub) : null);
    if (color) b.querySelector('.b1').style.setProperty('color', color);
    root().appendChild(b);
    setTimeout(() => b.remove(), 2700);
  }

  // ------------------------------------------------------- focus & nav

  #focusables(scope) {
    const el = scope || this.current?.el;
    if (!el) return [];
    return [...el.querySelectorAll('.btn, input[type=range], input[type=text]')].filter((x) => !x.disabled && x.offsetParent !== null);
  }

  #autofocus(el) {
    const pref = el.querySelector('[data-autofocus]') || el.querySelector('.btn.primary') || this.#focusables(el)[0];
    if (pref) this.focus(pref, false);
  }

  focus(el, sound = true) {
    if (!el) return;
    if (this.focusEl) this.focusEl.classList.remove('focus');
    this.focusEl = el;
    el.classList.add('focus');
    try { el.focus({ preventScroll: true }); } catch { /* */ }
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (sound) this.app.audio.sfx('move');
  }

  // Spatial navigation in a direction (dx, dy).
  nav(dx, dy) {
    const els = this.#focusables();
    if (!els.length) return;
    const cur = this.focusEl && els.includes(this.focusEl) ? this.focusEl : null;
    if (!cur) { this.focus(els[0]); return; }
    if (cur.type === 'range' && dx !== 0) {
      const step = Number(cur.step) || 1;
      cur.value = clamp(Number(cur.value) + dx * step, Number(cur.min), Number(cur.max));
      cur.dispatchEvent(new Event('input', { bubbles: true }));
      this.app.audio.sfx('tick');
      return;
    }
    const a = cur.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bestScore = Infinity;
    for (const el of els) {
      if (el === cur) continue;
      const b = el.getBoundingClientRect();
      const bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const ddx = bx - ax, ddy = by - ay;
      const along = ddx * dx + ddy * dy;
      if (along <= 4) continue;
      const across = Math.abs(ddx * dy) + Math.abs(ddy * dx);
      const score = along + across * 2.2;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) this.focus(best);
  }

  activate() {
    const el = this.focusEl;
    if (!el || !document.contains(el)) return;
    if (el.tagName === 'INPUT' && el.type === 'text') { el.form?.requestSubmit?.(); el.dispatchEvent(new Event('submit-name')); return; }
    if (el.type === 'range') return;
    el.click();
  }

  // ------------------------------------------------------------ widgets

  btn(label, onclick, cls = '', key = '') {
    const b = h('button.btn' + (cls ? '.' + cls.split(' ').join('.') : ''), { type: 'button' }, label, key ? h('span.key', key) : null);
    b.addEventListener('click', (e) => { e.stopPropagation(); this.app.audio.unlock(); this.app.audio.sfx('confirm'); onclick(e); });
    b.addEventListener('pointerenter', () => { if (matchMedia('(hover: hover)').matches) this.focus(b, false); });
    return b;
  }

  toggle(value, onchange) {
    const b = h('button.btn.toggle' + (value ? '.on' : ''), { type: 'button', 'aria-pressed': String(!!value) });
    b.addEventListener('click', () => {
      const v = !b.classList.contains('on');
      b.classList.toggle('on', v);
      b.setAttribute('aria-pressed', String(v));
      this.app.audio.sfx('tick');
      onchange(v);
    });
    return b;
  }

  range(value, min, max, step, onchange, fmt = (v) => v) {
    const out = h('span.dim.small', String(fmt(value)));
    const r = h('input', { type: 'range', min, max, step, value });
    r.addEventListener('input', () => { out.textContent = String(fmt(Number(r.value))); onchange(Number(r.value)); });
    r.addEventListener('pointerdown', () => this.focus(r, false));
    return h('span.row', r, out);
  }

  field(label, hint, control) {
    return h('div.field', h('label', label, hint ? h('span.hint', hint) : null), control);
  }

  // ------------------------------------------------------------ screens

  title() {
    const app = this.app;
    const p = getProfile();
    const rank = rankOf(p.xp);
    const menu = h('div.menu',
      this.btn('Play', () => this.difficulty(), 'primary big'),
      p.unlocked > 1 ? this.btn(`Continue · level ${Math.min(p.unlocked, app.levels.length)}`, () => app.quickContinue()) : null,
      this.btn('Top 10', () => this.top10()),
      this.btn('Settings', () => this.settings(() => this.title())),
      this.btn('How to play', () => this.help(() => this.title())),
      arcade.active ? this.btn('Exit to arcade', () => arcade.exit(), 'danger') : null,
    );
    const chip = h('div.profile-chip.panel',
      h('span.tiny.dim', 'Rank'), h('b', rank.name),
      h('span.tiny.dim', 'XP'), h('b', fmtInt(p.xp)),
      h('span.tiny.dim', 'STR'), h('b', String(p.strength)),
      h('span.tiny.dim', 'STA'), h('b', String(p.stamina)),
      h('span.tiny.dim', '★'), h('b', String(totalStars())),
    );
    const foot = h('div.title-foot',
      h('span', `v${app.config.version || 'dev'}`),
      arcade.active ? h('span', 'Hold Esc to return to the arcade') : null,
      !arcade.active && document.fullscreenEnabled ? this.btn('Full screen', () => app.toggleFullscreen(), 'ghost') : null,
    );
    const el = h('div.center',
      h('div.title-wrap',
        h('div.logo', '50', h('small', 'Hz')),
        h('div.tagline', 'Keep the grid in balance'),
        menu,
        chip,
      ),
      foot,
    );
    this.show('title', el);
    app.music('menu');
  }

  difficulty() {
    const app = this.app;
    const cur = getSettings().difficulty;
    const cards = app.data.difficulties.map((d) => {
      const b = this.btn('', () => { setSetting('difficulty', d.id); this.levels(); }, 'diff' + (d.id === cur ? ' sel' : ''));
      b.style.setProperty('--dc', d.color);
      b.append(h('span.dname', d.name), h('span.dhint', d.hint), h('span.dmult', `Score ×${d.score}`), h('i.dbar'));
      if (d.id === cur) b.dataset.autofocus = '1';
      return b;
    });
    const el = h('div.center',
      h('div.panel.pad.wide',
        h('div.hdr', h('h2', 'Choose difficulty'), this.btn('Back', () => this.title(), 'ghost', 'Esc')),
        h('div.diffs', cards),
      ));
    this.show('difficulty', el, { back: () => this.title() });
  }

  levels() {
    const app = this.app;
    const p = getProfile();
    const diff = getSettings().difficulty;
    const dname = app.data.difficulties.find((d) => d.id === diff)?.name || diff;
    const unlocked = app.config.unlockAllLevels ? Infinity : p.unlocked;
    const chapters = [];
    let curCh = null;
    let auto = null;
    for (const l of app.levels) {
      if (!curCh || curCh.n !== l.chapter) {
        curCh = { n: l.chapter, name: l.chapterName, act: l.act, items: [] };
        chapters.push(curCh);
      }
      const locked = l.id > unlocked;
      const best = bestFor(diff, l.id);
      const stars = best ? '★'.repeat(best.stars) + '☆'.repeat(3 - best.stars) : '☆☆☆';
      const b = this.btn('', () => { if (locked) { app.audio.sfx('deny'); this.toast('Clear the previous level to unlock this one'); return; } this.briefing(l); },
        'lvl' + (locked ? ' locked' : '') + (l.boss ? ' boss' : '') + (l.boss?.mega ? ' mega' : ''));
      b.append(
        h('span.num', l.boss ? (l.boss.mega ? `${l.id} · MEGABOSS` : `${l.id} · BOSS`) : `LEVEL ${l.id}`),
        h('span.lname', locked ? '???' : l.name),
        h('span.stars', locked ? '🔒' : stars),
      );
      if (!locked && (!best || best.stars === 0) && !auto) { auto = b; b.dataset.autofocus = '1'; }
      curCh.items.push(b);
    }
    const el = h('div',
      h('div.panel.pad.wide',
        h('div.hdr', h('h2', 'Campaign'), h('span.badge.good', dname), this.btn('Difficulty', () => this.difficulty(), 'ghost'), this.btn('Back', () => this.title(), 'ghost', 'Esc')),
        h('div.chapters', chapters.map((c) => h('div.chapter',
          h('h3', `${c.n}. ${c.name}`, h('span', c.act)),
          h('div.levels', c.items)))),
      ));
    this.show('levels', el, { back: () => this.difficulty() });
  }

  briefing(level, fromRun = false) {
    const app = this.app;
    const diff = app.diffById(getSettings().difficulty);
    const res = level.resources.map((r) => {
      const base = app.data.resources.find((x) => x.id === r.id);
      const chip = h('span.res-chip' + (r.new ? '.new' : ''), h('i'), base.name + (r.locked ? ' (auto)' : ''));
      chip.querySelector('i').style.setProperty('color', base.color);
      return chip;
    });
    if (level.nuclear > 0) {
      const chip = h('span.res-chip', h('i'), `Nuclear ${fmtInt(level.nuclear)} MW (fixed)`);
      chip.querySelector('i').style.setProperty('color', '#ffe45c');
      res.push(chip);
    }
    const newRes = level.resources.filter((r) => r.new).map((r) => app.data.resources.find((x) => x.id === r.id));
    let bossCard = null;
    if (level.boss) {
      const cv = h('canvas', { width: 192, height: 192 });
      bossCard = h('div.bosscard', cv, h('div', h('div.bname', level.boss.name), h('div.dim', level.boss.title), h('div.small', `HP ${Math.round(level.boss.hp * diff.bossHP)}${level.boss.mega ? ' · three phases' : ''}`)));
      bossCard.style.setProperty('--bc', level.boss.color);
      const c2 = cv.getContext('2d');
      let t0 = performance.now();
      const anim = () => {
        if (!document.contains(cv)) return;
        c2.clearRect(0, 0, 192, 192);
        drawBoss(c2, level.boss.art, 96, 96, 70, level.boss.color, (performance.now() - t0) / 1000, 1, 0);
        requestAnimationFrame(anim);
      };
      requestAnimationFrame(anim);
    }
    const wcv = h('canvas', { width: 96, height: 96 });
    wcv.style.setProperty('width', '48px');
    wcv.style.setProperty('height', '48px');
    drawWeather(wcv.getContext('2d'), level.weather.icon, 48, 48, 34, theme().text);
    const hh = Math.floor(level.start / 60), mm = level.start % 60;
    const tip = app.fillKeys(level.tip);
    const el = h('div.center',
      h('div.panel.pad.wide',
        h('div.hdr',
          h('div', h('div.tiny.dim', `${level.act} · Chapter ${level.chapter}: ${level.chapterName}`), h('h2', `${level.id}. ${level.name}`)),
          level.boss ? h('span.badge.crit', level.boss.mega ? 'Megaboss' : 'Boss') : null,
          h('span.badge.good', diff.name),
        ),
        h('div.brief',
          h('div.stack',
            h('p.story', app.fillKeys(level.briefing)),
            h('div.tip', h('b', 'Tip: '), tip),
            newRes.length ? h('div.stack', newRes.map((r) => h('div.small', h('b', `New: ${r.name}. `), r.info, ' ', h('span.dim', r.catch)))) : null,
            bossCard,
          ),
          h('div.stack',
            h('div.row', wcv, h('div', h('div.weather-big', `${level.weather.tempC}°C`), h('div.dim', `${level.weather.text} · wind ${level.weather.wind} m/s`))),
            h('dl.kv',
              h('dt', 'Date'), h('dd', level.date),
              h('dt', 'Shift'), h('dd', `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · ${Math.round(level.duration / 60 * 10) / 10} min`),
              h('dt', '★ 1'), h('dd', level.boss ? `Defeat ${level.boss.name}` : 'Keep the lights on'),
              h('dt', '★ 2'), h('dd', `Green ${Math.round(level.goals.green * 100)}% of the time`),
              h('dt', '★ 3'), h('dd', `Spend under ${fmtMoney(level.goals.budget * diff.budget)}`),
            ),
            h('h3', 'Plants available'),
            h('div.chip-list', res),
          ),
        ),
        h('div.row.end', { style: { 'margin-top': '1.2em' } },
          fromRun ? this.btn('End run', () => app.endRun(), 'ghost') : this.btn('Back', () => this.levels(), 'ghost', 'Esc'),
          this.btn('Start shift', () => app.startLevel(level.id, !fromRun), 'primary big', 'Enter'),
        ),
      ));
    this.show('briefing', el, { back: fromRun ? null : () => this.levels() });
  }

  countdown(done) {
    const el = h('div.center');
    this.show('countdown', el, { overlay: true });
    let n = 3;
    const step = () => {
      el.replaceChildren(h('div.countdown', n > 0 ? String(n) : 'GO'));
      this.app.audio.sfx(n > 0 ? 'countdown' : 'go');
      if (n-- > 0) setTimeout(step, 650);
      else setTimeout(() => { this.close(); done(); }, 450);
    };
    step();
  }

  pause() {
    const app = this.app;
    const el = h('div.center.dim',
      h('div.panel.pad.modal',
        h('h2', 'Paused'),
        h('p.dim', `${app.sim.level.id}. ${app.sim.level.name}`),
        h('div.menu',
          this.btn('Resume', () => app.resume(), 'primary', 'Esc'),
          this.btn('Restart level', () => app.restartLevel()),
          this.btn('Settings', () => this.settings(() => { this.close(); this.pause(); }, true)),
          this.btn('How to play', () => this.help(() => { this.close(); this.pause(); }, true)),
          this.btn('End run', () => app.endRun(), 'danger'),
          arcade.active ? this.btn('Exit to arcade', () => arcade.exit(), 'danger') : null,
        )));
    this.show('pause', el, { overlay: true, back: () => app.resume() });
  }

  // Level won: grade, stars, trace, gains.
  debrief(level, res, gains, run) {
    const app = this.app;
    const T = theme();
    const stars = h('div.starrow', res.stars.map((s, i) => {
      const sp = h('span.' + (s ? 'on' : 'off'), '★');
      if (s) sp.style.setProperty('animation-delay', `${0.3 + i * 0.25}s`);
      return sp;
    }));
    const trace = h('canvas.trace');
    const parts = h('div.breakdown',
      res.parts.map((p) => [h('span', p.label), h('span.v' + (p.v < 0 ? '.neg' : ''), (p.v >= 0 ? '+' : '') + fmtInt(p.v))]),
      h('span.total', `Level score (×${app.diffById(run.diff).score})`), h('span.v.total', fmtInt(res.score)),
      h('span.dim', 'Run total'), h('span.v.dim', fmtInt(run.score)),
    );
    const prof = getProfile();
    const rank = rankOf(prof.xp);
    const xpBar = h('div.xpbar', h('i'));
    setTimeout(() => xpBar.firstChild.style.setProperty('width', `${Math.round(rank.progress * 100)}%`), 200);
    const stat = (label, v, d) => h('div.stat', h('div.sv', String(v)), h('div.sl', label), h('div.sd', d ? `+${d}` : ''));
    const g = res.grades;
    const last = level.id >= app.levels.length;
    const el = h('div.center.dim',
      h('div.panel.pad.wide',
        h('div.hdr',
          h('div', h('div.tiny.dim', res.boss?.defeated ? `${res.boss.name} defeated` : 'Shift complete'), h('h2', `${level.id}. ${level.name}`)),
          h('div.grade.' + res.grade, res.grade),
        ),
        h('div.grid2',
          h('div.stack',
            stars,
            trace,
            h('div.small.dim', `Perfect ${g.perfect} · Good ${g.good} · Wobble ${g.wobble} · Shed ${g.shed} · best combo ×${res.maxCombo}${res.foiled ? ` · attacks foiled ${res.foiled}` : ''}`),
            h('div.small.dim', `Green ${Math.round(res.greenPct * 100)}% · lowest ${res.minF.toFixed(2)} Hz · highest ${res.maxF.toFixed(2)} Hz · spent ${fmtMoney(res.cost)} · CO₂ ${res.co2.toFixed(0)} t`),
            res.nearMiss ? h('div.small', h('b', `Survived at ${res.nearMiss.toFixed(2)} Hz!`)) : null,
            h('div.tip', res.insight),
          ),
          h('div.stack',
            parts,
            h('h3', 'Operator'),
            h('div.stats3', stat('XP', fmtInt(prof.xp), gains.xp), stat('Strength', prof.strength, gains.strength), stat('Stamina', prof.stamina, gains.stamina)),
            h('div.row', h('span.small', rank.name), h('span.spacer'), h('span.small.dim', rank.next ? `${fmtInt(prof.xp)} / ${fmtInt(rank.next)} XP` : 'max rank')),
            xpBar,
            gains.rankUp ? h('div.badge.warn', `Promoted: ${rank.name}!`) : null,
          ),
        ),
        h('div.row.end', { style: { 'margin-top': '1.2em' } },
          this.btn('End run', () => app.endRun(), 'ghost'),
          this.btn(last ? 'Finish' : 'Next shift', () => app.nextLevel(), 'primary big', 'Enter'),
        ),
      ));
    this.show('debrief', el);
    requestAnimationFrame(() => Renderer.drawTrace(trace, res, T, app.sim ? app.sim.green : 0.1));
    res.stars.forEach((s, i) => s && setTimeout(() => app.audio.sfx('star'), 350 + i * 250));
  }

  // Level lost: blackout or the boss escaped.
  failed(level, res, run) {
    const app = this.app;
    const trace = h('canvas.trace');
    const title = res.why === 'escaped' ? `${res.boss?.name || 'The boss'} escaped` : 'Blackout';
    const el = h('div.center',
      h('div.panel.pad.mid',
        h('div.hdr', h('h2', title), h('span.badge.crit', `${level.id}. ${level.name}`)),
        h('p', res.reason),
        trace,
        h('div.tip', h('b', 'What would have saved it: '), res.insight),
        h('p.dim.small', run.lives > 0 ? `Reserve credits left: ${run.lives}. Retrying costs one.` : 'No reserve credits left. The run ends here.'),
        h('div.row.end',
          this.btn('End run', () => app.endRun(), 'ghost'),
          run.lives > 0 ? this.btn('Retry shift', () => app.retryLevel(), 'primary big', 'Enter') : this.btn('Continue', () => app.endRun(), 'primary big'),
        ),
      ));
    this.show('failed', el);
    requestAnimationFrame(() => Renderer.drawTrace(trace, res, theme(), app.sim ? app.sim.green : 0.1));
  }

  victory(run) {
    const app = this.app;
    const el = h('div.center',
      h('div.panel.pad.mid', { style: { 'text-align': 'center' } },
        h('div.tiny.dim', 'The Black Swan is defeated'),
        h('div.logo', 'GRID', h('small', 'SAVED')),
        h('p', 'Forty shifts, three acts, one needle. The country never noticed a thing. That is the highest praise an operator can get.'),
        h('div.grade.S', fmtInt(run.score)),
        h('div.row.center', this.btn('Enter the top 10', () => this.gameOver(run), 'primary big')),
      ));
    this.show('victory', el);
    app.audio.sfx('victory');
  }

  gameOver(run) {
    const app = this.app;
    const name = h('input', { type: 'text', maxlength: '16', placeholder: 'Your name', value: getSettings().name || '', autocomplete: 'off', spellcheck: 'false', 'data-autofocus': '1', 'aria-label': 'Your name' });
    const status = h('p.small.dim', '');
    const submit = async () => {
      const n = name.value.trim();
      if (!n) { status.textContent = 'Please enter a name.'; name.focus(); return; }
      setSetting('name', n);
      status.textContent = 'Submitting…';
      try {
        const r = await app.submitScore(n, run);
        this.top10(run.diff, r.position, r);
      } catch (e) {
        status.textContent = e.message || 'Could not submit the score.';
        this.toast(status.textContent, true);
      }
    };
    name.addEventListener('keydown', (e) => { if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); submit(); } });
    name.addEventListener('submit-name', submit);
    const d = app.diffById(run.diff);
    const el = h('div.center',
      h('div.panel.pad.narrow', { style: { 'text-align': 'center' } },
        h('h2', run.won ? 'Victory' : 'Run over'),
        h('div.grade.A', fmtInt(run.score)),
        h('p.dim', `${d.name} · levels ${run.startLevel}–${run.level} · ${run.cleared} cleared`),
        run.score > 0 ? h('div.stack', name, this.btn('Submit score', submit, 'primary'), status) : h('p', 'No points this time. The grid remembers, though.'),
        h('div.row.center', { style: { 'margin-top': '.8em' } },
          this.btn('Skip', () => this.title(), 'ghost'),
          this.btn('Top 10', () => this.top10(run.diff)),
        ),
      ));
    this.show('gameover', el, { back: () => this.title() });
    if (run.score > 0) setTimeout(() => { name.focus(); this.focus(name, false); }, 80);
  }

  async top10(diff = 'all', highlight = 0, data = null) {
    const app = this.app;
    const tabs = h('div.tabs');
    const body = h('div');
    const ids = ['all', ...app.data.difficulties.map((d) => d.id)];
    const load = async (d, hl = 0, pre = null) => {
      tabs.replaceChildren(...ids.map((id) => {
        const nm = id === 'all' ? 'All' : app.diffById(id).name;
        const b = this.btn(nm, () => load(id), 'tab' + (id === d ? ' on' : ''));
        if (id === d) b.dataset.autofocus = '1';
        return b;
      }));
      body.replaceChildren(h('p.empty', 'Loading…'));
      try {
        const r = pre || (await app.fetchScores(d));
        const rows = r.entries || [];
        if (!rows.length) { body.replaceChildren(h('p.empty', 'No scores yet. Be the first operator on the board.')); return; }
        body.replaceChildren(h('table.top',
          h('thead', h('tr', h('th', '#'), h('th', 'Name'), h('th', 'Rank'), h('th', 'Diff.'), h('th', 'Level'), h('th', 'Score'))),
          h('tbody', rows.map((e, i) => h('tr' + (hl === i + 1 ? '.me' : ''),
            h('td.pos', String(i + 1)), h('td', e.name, e.won ? ' 🏆' : ''), h('td.dim.small', e.rank || ''),
            h('td.small', app.diffById(e.difficulty)?.name || e.difficulty), h('td.n', String(e.level)), h('td.n', fmtInt(e.score))))),
        ));
      } catch (e) {
        body.replaceChildren(h('p.empty', 'The score server is not reachable.'));
      }
    };
    const el = h('div',
      h('div.panel.pad.mid',
        h('div.hdr', h('h2', 'Top 10'), this.btn('Back', () => this.title(), 'ghost', 'Esc')),
        highlight ? h('p', h('b', `You placed #${highlight}!`)) : null,
        tabs, body));
    this.show('top10', el, { back: () => this.title() });
    await load(diff, highlight, data && data.difficulty === diff ? data : null);
  }

  settings(onBack, overlay = false) {
    const app = this.app;
    const s = getSettings();
    const tabsEl = h('div.tabs');
    const body = h('div.stack');
    const tabs = ['Controls', 'Audio', 'Display', 'Gameplay', 'Data'];
    let active = 'Controls';
    const render = () => {
      tabsEl.replaceChildren(...tabs.map((t) => this.btn(t, () => { active = t; render(); }, 'tab' + (t === active ? ' on' : ''))));
      body.replaceChildren(...this.#settingsTab(active, render));
      const first = tabsEl.querySelector('.on');
      if (first) this.focus(first, false);
    };
    const el = h('div',
      h('div.panel.pad.mid',
        h('div.hdr', h('h2', 'Settings'), this.btn('Done', () => onBack(), 'primary', 'Esc')),
        tabsEl, body));
    this.show('settings', el, { overlay, back: onBack });
    render();
  }

  #settingsTab(tab, rerender) {
    const app = this.app;
    const s = getSettings();
    const set = (k) => (v) => { setSetting(k, v); app.applySettings(); };
    switch (tab) {
      case 'Controls': {
        const rows = [];
        for (const [id, label] of ACTIONS) {
          const codes = s.keys[id] || ['', ''];
          const mk = (slot) => {
            const b = this.btn(keyName(codes[slot]), () => {
              b.classList.add('wait');
              b.firstChild.textContent = 'Press a key…';
              app.input.captureNext((code) => {
                const keys = { ...s.keys };
                if (code) {
                  for (const k in keys) keys[k] = keys[k].map((c) => (c === code ? '' : c));
                  const pair = [...(keys[id] || ['', ''])];
                  pair[slot] = code;
                  keys[id] = pair;
                } else {
                  const pair = [...(keys[id] || ['', ''])];
                  pair[slot] = '';
                  keys[id] = pair;
                }
                setSetting('keys', keys);
                rerender();
              });
            }, 'bind' + (slot ? ' alt' : ''));
            return b;
          };
          rows.push(h('span', label), mk(0), mk(1));
        }
        return [
          h('p.small.dim', 'Click a key to rebind it, then press the new key (Esc clears). Keys 1–9 always select a resource; Enter confirms. Gamepad: D-pad selects and adjusts, triggers ramp, A fires, X arms, B hands back, Y opens security, Start pauses.'),
          h('div.binds', rows),
          h('div.row', this.btn('Reset keys', () => { const d = {}; for (const [id, , a, b] of ACTIONS) d[id] = [a, b]; setSetting('keys', d); rerender(); }, 'ghost')),
        ];
      }
      case 'Audio':
        return [
          this.field('Master volume', '', this.range(s.master, 0, 1, 0.05, set('master'), (v) => `${Math.round(v * 100)}%`)),
          this.field('Music', 'A procedural soundtrack for every level', this.toggle(s.music, set('music'))),
          this.field('Music volume', '', this.range(s.musicVol, 0, 1, 0.05, set('musicVol'), (v) => `${Math.round(v * 100)}%`)),
          this.field('Sound effects', '', this.toggle(s.sfx, set('sfx'))),
          this.field('Effects volume', '', this.range(s.sfxVol, 0, 1, 0.05, set('sfxVol'), (v) => `${Math.round(v * 100)}%`)),
          this.field('The hum', 'Grid frequency × 4: it goes flat when frequency falls', this.toggle(s.hum, set('hum'))),
          this.field('Hum volume', '', this.range(s.humVol, 0, 1, 0.05, set('humVol'), (v) => `${Math.round(v * 100)}%`)),
          this.field('Radio chatter', 'Messages from Berit and the regions', this.toggle(s.radio, set('radio'))),
        ];
      case 'Display': {
        const themes = h('div.themes', THEME_IDS.map((id) => {
          const t = THEMES[id];
          const b = this.btn('', () => { setSetting('theme', id); app.applySettings(); rerender(); }, 'theme' + (s.theme === id ? ' on' : ''));
          const sw = h('span.sw', [t.bg1, t.accent, t.accent2, t.good, t.crit].map((c) => { const i = h('i'); i.style.setProperty('background', c); return i; }));
          b.append(sw, h('span', t.name));
          return b;
        }));
        return [
          h('h3', 'Theme'), themes,
          this.field('Zone patterns', 'Stripes on the dial so zones never rely on colour alone', this.toggle(s.patterns, set('patterns'))),
          this.field('Interface size', 'Scale for TVs, tablets and phones', this.range(s.uiScale, 0.7, 1.6, 0.05, (v) => { setSetting('uiScale', v); app.applySettings(); }, (v) => `${Math.round(v * 100)}%`)),
          this.field('Quality', 'Resolution of the control room (auto, high, medium, low)', this.#select(['auto', 'high', 'medium', 'low'], s.quality, set('quality'))),
          this.field('Screen shake', '', this.toggle(s.shake, set('shake'))),
          this.field('Reduce motion', 'Calmer animations and fewer particles', this.toggle(s.reduceMotion, set('reduceMotion'))),
          this.field('Vibration', 'On phones, buzz on trips', this.toggle(s.vibrate, set('vibrate'))),
          this.field('Show FPS', '', this.toggle(s.showFps, set('showFps'))),
        ];
      }
      case 'Gameplay':
        return [
          this.field('Default difficulty', '', this.#select(app.data.difficulties.map((d) => d.id), s.difficulty, set('difficulty'), (id) => app.diffById(id).name)),
          this.field('Ghost needle', 'Shows where frequency will be in 5 seconds (not on Insane)', this.toggle(s.ghost, set('ghost'))),
          this.field('Game speed', 'Slower gives more reaction time', this.range(s.gameSpeed, 0.5, 1.25, 0.05, set('gameSpeed'), (v) => `${Math.round(v * 100)}%`)),
          this.field('Arm trigger', 'Armed resources fire when the needle is this far from 50 Hz', this.range(s.trigger, 0.04, 0.3, 0.01, set('trigger'), (v) => `±${v.toFixed(2)} Hz`)),
          this.field('Dramatic slow motion', 'Big trips play in slow motion for a moment', this.toggle(s.slowmo, set('slowmo'))),
        ];
      case 'Data':
        return [
          h('p', 'Progress, XP, strength and stamina are stored in this browser.'),
          (() => { const p = getProfile(); return h('dl.kv', h('dt', 'Rank'), h('dd', rankOf(p.xp).name), h('dt', 'XP'), h('dd', fmtInt(p.xp)), h('dt', 'Levels won'), h('dd', String(p.won)), h('dt', 'Bosses defeated'), h('dd', String(p.bosses)), h('dt', 'Unlocked'), h('dd', `${Math.min(p.unlocked, app.levels.length)} / ${app.levels.length}`)); })(),
          h('div.row',
            this.btn('Reset progress', () => { if (this.#confirm2('progress')) { resetProfile(); this.toast('Progress reset'); rerender(); } }, 'danger'),
            this.btn('Reset settings', () => { if (this.#confirm2('settings')) { resetSettings(app.config); app.applySettings(); this.toast('Settings reset'); rerender(); } }, 'danger'),
          ),
          h('p.small.dim', 'Press a reset button twice to confirm.'),
        ];
      default: return [];
    }
  }

  #confirm2(what) {
    const now = Date.now();
    if (this._confirm && this._confirm.what === what && now - this._confirm.t < 3000) { this._confirm = null; return true; }
    this._confirm = { what, t: now };
    this.toast('Press again to confirm');
    return false;
  }

  #select(values, cur, onchange, label = (v) => v) {
    let idx = Math.max(0, values.indexOf(cur));
    const b = this.btn(String(label(values[idx])), () => {
      idx = (idx + 1) % values.length;
      b.firstChild.textContent = String(label(values[idx]));
      onchange(values[idx]);
    });
    return b;
  }

  help(onBack, overlay = false) {
    const app = this.app;
    const T = theme();
    const k = (a) => keyName((getSettings().keys[a] || [])[0]);
    const zone = (col, label) => { const i = h('i'); i.style.setProperty('background', col); return [i, h('span', label)]; };
    const el = h('div',
      h('div.panel.pad.wide',
        h('div.hdr', h('h2', 'How to play'), this.btn('Back', () => onBack(), 'primary', 'Esc')),
        h('div.help',
          h('div.card', h('h3', 'The goal'),
            h('p', 'Keep the needle at 50.00 Hz. If generation is less than demand, frequency falls; if it is more, it rises. Match them, all day long.'),
            h('div.zone-legend', zone(T.good, 'Green: 49.90–50.10 Hz, combo builds'), zone(T.warn, 'Yellow: automatic reserves strain'), zone(T.bad, 'Orange: alarms, wind may trip'), zone(T.crit, 'Red: below 48.8 Hz customers are shed'))),
          h('div.card', h('h3', 'Read, commit, correct'),
            h('p', 'Events scroll along the forecast lane towards the NOW line, like notes. Ramp slow plants (hydro) before they arrive, arm fast ones (battery) for the hit, then hand back so the battery recharges.'),
            h('p.dim.small', 'The automatic reserve (FCR) stops a fall but never restores 50.00 Hz. That is your job.')),
          h('div.card', h('h3', 'Controls'),
            h('div.keys',
              h('kbd', `1–9 · ${k('left')} ${k('right')}`), h('span', 'select a plant'),
              h('kbd', `${k('up')} ${k('down')}`), h('span', `raise / lower (hold ${k('coarse')} for big steps)`),
              h('kbd', k('arm')), h('span', 'arm the plant: it fires when the needle crosses the trigger'),
              h('kbd', k('fire')), h('span', 'fire everything armed now'),
              h('kbd', k('zero')), h('span', 'hand back: set the plant to zero'),
              h('kbd', k('max')), h('span', 'full output'),
              h('kbd', k('security')), h('span', 'security panel (Year 2)'),
              h('kbd', k('ff')), h('span', 'fast forward through calm stretches'),
              h('kbd', k('pause')), h('span', arcade.active ? 'pause (hold to return to the arcade)' : 'pause')),
            h('p.dim.small', 'Touch: tap a card to select it, drag its slider to set the output.')),
          h('div.card', h('h3', 'Every tool is wrong for something'),
            h('div.keys', app.data.resources.filter((r) => r.id !== 'nuclear').map((r) => [h('kbd', r.short), h('span', `${r.name}: ${r.catch}`)]))),
          h('div.card', h('h3', 'Listen'),
            h('p', 'The hum is the grid frequency times four. When it goes flat, frequency is falling; when it goes sharp, it is rising. A wobbling, beating hum means trouble. In Year 2 the hum comes from a separate path: when the instruments lie, the hum does not.')),
          h('div.card', h('h3', 'Grow stronger'),
            h('p', 'Every level you win gives XP, Strength (your plants ramp faster) and Stamina (batteries and goodwill last longer). Bosses wait at levels 10, 20 and 30, and the Black Swan at 40.'),
            h('p.dim.small', `Ranks: ${RANKS.map((r) => r[1]).join(' → ')}`)),
        )));
    this.show('help', el, { overlay, back: onBack });
  }
}
