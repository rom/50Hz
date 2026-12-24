// DOM screens: title, difficulty, level map, briefing, pause, debrief,
// game over, top 10, settings and help. All navigable with keyboard,
// gamepad, mouse and touch.

import { h, fmtDec, fmtInt, fmtMoney, clamp } from './util.js';
import { N_, t, onLang } from './i18n.js';
import { say } from './text.js';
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
    onLang(() => this.relabel());
  }

  // ------------------------------------------------------------ plumbing

  get current() { return this.stack[this.stack.length - 1] || null; }
  get open() { return this.stack.length > 0; }

  // build() returns the screen's element; it runs again after a language
  // change. opts.drawn(el) runs each time the element is in the page.
  show(name, build, opts = {}) {
    const r = root();
    const el = build();
    if (!opts.overlay) {
      for (const s of this.stack) s.el.remove();
      this.stack = [];
    }
    el.classList.add('screen');
    el.dataset.screen = name;
    r.appendChild(el);
    this.stack.push({ name, el, build, drawn: opts.drawn, back: opts.back });
    opts.drawn?.(el);
    setTimeout(() => this.#autofocus(el), 30);
    return el;
  }

  // Builds the open screens again in the new language.
  relabel() {
    for (const s of this.stack) {
      const i = this.#focusables(s.el).indexOf(this.focusEl);
      const top = s.el.scrollTop;
      const el = s.build();
      el.classList.add('screen', 'still');
      el.dataset.screen = s.name;
      s.el.replaceWith(el);
      s.el = el;
      s.drawn?.(el);
      el.scrollTop = top;
      if (i >= 0) this.focus(this.#focusables(el)[i], false);
    }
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
    const el = h('div.toast' + (err ? '.err' : ''), text);
    document.getElementById('toasts').appendChild(el);
    setTimeout(() => el.remove(), 3300);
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
    const els = [...el.querySelectorAll('.btn, input[type=range], input[type=text]')];
    if (!scope) els.push(...document.querySelectorAll('#lang-flags button'));
    return els.filter((x) => !x.disabled && x.offsetParent !== null);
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
    this.show('title', () => this.#title());
    this.app.music('menu');
  }

  #title() {
    const app = this.app;
    const p = getProfile();
    const rank = rankOf(p.xp);
    const menu = h('div.menu',
      this.btn(t('Play'), () => this.difficulty(), 'primary big'),
      p.unlocked > 1 ? this.btn(t('Continue · level {n}', { n: Math.min(p.unlocked, app.levels.length) }), () => app.quickContinue()) : null,
      this.btn(t('Top 10'), () => this.top10()),
      this.btn(t('Settings'), () => this.settings(() => this.title())),
      this.btn(t('How to play'), () => this.help(() => this.title())),
      arcade.active ? this.btn(t('Exit to arcade'), () => arcade.exit(), 'danger') : null,
    );
    const chip = h('div.profile-chip.panel',
      h('span.tiny.dim', t('Rank')), h('b', t(rank.name)),
      h('span.tiny.dim', t('XP')), h('b', fmtInt(p.xp)),
      h('span.tiny.dim', t('STR')), h('b', String(p.strength)),
      h('span.tiny.dim', t('STA')), h('b', String(p.stamina)),
      h('span.tiny.dim', '★'), h('b', String(totalStars())),
    );
    const foot = h('div.title-foot',
      h('span', `v${app.config.version || 'dev'}`),
      arcade.active ? h('span', t('Hold Esc to return to the arcade')) : null,
      !arcade.active && document.fullscreenEnabled ? this.btn(t('Full screen'), () => app.toggleFullscreen(), 'ghost') : null,
    );
    return h('div.center',
      h('div.title-wrap',
        h('div.logo', '50', h('small', 'Hz')),
        h('div.tagline', t('Keep the grid in balance')),
        menu,
        chip,
      ),
      foot,
    );
  }

  difficulty() {
    this.show('difficulty', () => this.#difficulty(), { back: () => this.title() });
  }

  #difficulty() {
    const app = this.app;
    const cur = getSettings().difficulty;
    const cards = app.data.difficulties.map((d) => {
      const b = this.btn('', () => { setSetting('difficulty', d.id); this.levels(); }, 'diff' + (d.id === cur ? ' sel' : ''));
      b.style.setProperty('--dc', d.color);
      b.append(h('span.dname', t(d.name)), h('span.dhint', t(d.hint)), h('span.dmult', t('Score ×{n}', { n: fmtDec(d.score) })), h('i.dbar'));
      if (d.id === cur) b.dataset.autofocus = '1';
      return b;
    });
    return h('div.center',
      h('div.panel.pad.wide',
        h('div.hdr', h('h2', t('Choose difficulty')), this.btn(t('Back'), () => this.title(), 'ghost', 'Esc')),
        h('div.diffs', cards),
      ));
  }

  levels() {
    this.show('levels', () => this.#levels(), { back: () => this.difficulty() });
  }

  #levels() {
    const app = this.app;
    const p = getProfile();
    const diff = getSettings().difficulty;
    const dname = t(app.data.difficulties.find((d) => d.id === diff)?.name || diff);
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
      const b = this.btn('', () => { if (locked) { app.audio.sfx('deny'); this.toast(t('Clear the previous level to unlock this one')); return; } this.briefing(l); },
        'lvl' + (locked ? ' locked' : '') + (l.boss ? ' boss' : '') + (l.boss?.mega ? ' mega' : ''));
      b.append(
        h('span.num', l.boss ? (l.boss.mega ? t('{n} · MEGABOSS', { n: l.id }) : t('{n} · BOSS', { n: l.id })) : t('LEVEL {n}', { n: l.id })),
        h('span.lname', locked ? '???' : t(l.name)),
        h('span.stars', locked ? '🔒' : stars),
      );
      if (!locked && (!best || best.stars === 0) && !auto) { auto = b; b.dataset.autofocus = '1'; }
      curCh.items.push(b);
    }
    return h('div',
      h('div.panel.pad.wide',
        h('div.hdr', h('h2', t('Campaign')), h('span.badge.good', dname), this.btn(t('Difficulty'), () => this.difficulty(), 'ghost'), this.btn(t('Back'), () => this.title(), 'ghost', 'Esc')),
        h('div.chapters', chapters.map((c) => h('div.chapter',
          h('h3', `${c.n}. ${t(c.name)}`, h('span', t(c.act))),
          h('div.levels', c.items)))),
      ));
  }

  briefing(level, fromRun = false) {
    this.show('briefing', () => this.#briefing(level, fromRun), { back: fromRun ? null : () => this.levels() });
  }

  #briefing(level, fromRun) {
    const app = this.app;
    const diff = app.diffById(getSettings().difficulty);
    const res = level.resources.map((r) => {
      const base = app.data.resources.find((x) => x.id === r.id);
      const chip = h('span.res-chip' + (r.new ? '.new' : ''), h('i'), t(base.name) + (r.locked ? ' ' + t('(auto)') : ''));
      chip.querySelector('i').style.setProperty('color', base.color);
      return chip;
    });
    if (level.nuclear > 0) {
      const chip = h('span.res-chip', h('i'), t('Nuclear {mw} MW (fixed)', { mw: fmtInt(level.nuclear) }));
      chip.querySelector('i').style.setProperty('color', '#ffe45c');
      res.push(chip);
    }
    const newRes = level.resources.filter((r) => r.new).map((r) => app.data.resources.find((x) => x.id === r.id));
    let bossCard = null;
    if (level.boss) {
      const cv = h('canvas', { width: 192, height: 192 });
      bossCard = h('div.bosscard', cv, h('div', h('div.bname', t(level.boss.name)), h('div.dim', t(level.boss.title)), h('div.small', `HP ${Math.round(level.boss.hp * diff.bossHP)}${level.boss.mega ? ' · ' + t('three phases') : ''}`)));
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
    const tip = app.fillKeys(t(level.tip));
    return h('div.center',
      h('div.panel.pad.wide',
        h('div.hdr',
          h('div', h('div.tiny.dim', `${t(level.act)} · ${t('Chapter {n}: {name}', { n: level.chapter, name: t(level.chapterName) })}`), h('h2', `${level.id}. ${t(level.name)}`)),
          level.boss ? h('span.badge.crit', level.boss.mega ? t('Megaboss') : t('Boss')) : null,
          h('span.badge.good', t(diff.name)),
        ),
        h('div.brief',
          h('div.stack',
            h('p.story', app.fillKeys(t(level.briefing))),
            h('div.tip', h('b', t('Tip:') + ' '), tip),
            newRes.length ? h('div.stack', newRes.map((r) => h('div.small', h('b', t('New: {name}.', { name: t(r.name) }) + ' '), t(r.info), ' ', h('span.dim', t(r.catch))))) : null,
            bossCard,
          ),
          h('div.stack',
            h('div.row', wcv, h('div', h('div.weather-big', `${level.weather.tempC}°C`), h('div.dim', `${t(level.weather.text)} · ${t('wind {n} m/s', { n: fmtDec(level.weather.wind) })}`))),
            h('dl.kv',
              h('dt', t('Date')), h('dd', t(level.date)),
              h('dt', t('Shift')), h('dd', `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · ${fmtDec(Math.round(level.duration / 60 * 10) / 10)} min`),
              h('dt', '★ 1'), h('dd', level.boss ? t('Defeat {name}', { name: t(level.boss.name) }) : t('Keep the lights on')),
              h('dt', '★ 2'), h('dd', t('Green {n}% of the time', { n: Math.round(level.goals.green * 100) })),
              h('dt', '★ 3'), h('dd', t('Spend under {money}', { money: fmtMoney(level.goals.budget * diff.budget) })),
            ),
            h('h3', t('Plants available')),
            h('div.chip-list', res),
          ),
        ),
        h('div.row.end', { style: { 'margin-top': '1.2em' } },
          fromRun ? this.btn(t('End run'), () => app.endRun(), 'ghost') : this.btn(t('Back'), () => this.levels(), 'ghost', 'Esc'),
          this.btn(t('Start shift'), () => app.startLevel(level.id, !fromRun), 'primary big', 'Enter'),
        ),
      ));
  }

  countdown(done) {
    const el = h('div.center');
    this.show('countdown', () => el, { overlay: true });
    let n = 3;
    const step = () => {
      el.replaceChildren(h('div.countdown', n > 0 ? String(n) : t('GO')));
      this.app.audio.sfx(n > 0 ? 'countdown' : 'go');
      if (n-- > 0) setTimeout(step, 650);
      else setTimeout(() => { this.close(); done(); }, 450);
    };
    step();
  }

  pause() {
    this.show('pause', () => this.#pause(), { overlay: true, back: () => this.app.resume() });
  }

  #pause() {
    const app = this.app;
    return h('div.center.dim',
      h('div.panel.pad.modal',
        h('h2', t('Paused')),
        h('p.dim', `${app.sim.level.id}. ${t(app.sim.level.name)}`),
        h('div.menu',
          this.btn(t('Resume'), () => app.resume(), 'primary', 'Esc'),
          this.btn(t('Restart level'), () => app.restartLevel()),
          this.btn(t('Settings'), () => this.settings(() => { this.close(); this.pause(); }, true)),
          this.btn(t('How to play'), () => this.help(() => { this.close(); this.pause(); }, true)),
          this.btn(t('End run'), () => app.endRun(), 'danger'),
          arcade.active ? this.btn(t('Exit to arcade'), () => arcade.exit(), 'danger') : null,
        )));
  }

  // Level won: grade, stars, trace, gains.
  debrief(level, res, gains, run) {
    const app = this.app;
    this.show('debrief', () => this.#debrief(level, res, gains, run), { drawn: (el) => this.#trace(el, res) });
    res.stars.forEach((s, i) => s && setTimeout(() => app.audio.sfx('star'), 350 + i * 250));
  }

  #trace(el, res) {
    requestAnimationFrame(() => Renderer.drawTrace(el.querySelector('.trace'), res, theme(), this.app.sim ? this.app.sim.green : 0.1));
  }

  #debrief(level, res, gains, run) {
    const app = this.app;
    const stars = h('div.starrow', res.stars.map((s, i) => {
      const sp = h('span.' + (s ? 'on' : 'off'), '★');
      if (s) sp.style.setProperty('animation-delay', `${0.3 + i * 0.25}s`);
      return sp;
    }));
    const trace = h('canvas.trace');
    const parts = h('div.breakdown',
      res.parts.map((p) => [h('span', say(p.label)), h('span.v' + (p.v < 0 ? '.neg' : ''), (p.v >= 0 ? '+' : '') + fmtInt(p.v))]),
      h('span.total', t('Level score (×{n})', { n: fmtDec(app.diffById(run.diff).score) })), h('span.v.total', fmtInt(res.score)),
      h('span.dim', t('Run total')), h('span.v.dim', fmtInt(run.score)),
    );
    const prof = getProfile();
    const rank = rankOf(prof.xp);
    const xpBar = h('div.xpbar', h('i'));
    setTimeout(() => xpBar.firstChild.style.setProperty('width', `${Math.round(rank.progress * 100)}%`), 200);
    const stat = (label, v, d) => h('div.stat', h('div.sv', String(v)), h('div.sl', label), h('div.sd', d ? `+${d}` : ''));
    const g = res.grades;
    const last = level.id >= app.levels.length;
    return h('div.center.dim',
      h('div.panel.pad.wide',
        h('div.hdr',
          h('div', h('div.tiny.dim', res.boss?.defeated ? t('{name} defeated', { name: t(res.boss.name) }) : t('Shift complete')), h('h2', `${level.id}. ${t(level.name)}`)),
          h('div.grade.' + res.grade, res.grade),
        ),
        h('div.grid2',
          h('div.stack',
            stars,
            trace,
            h('div.small.dim', t('Perfect {perfect} · Good {good} · Wobble {wobble} · Shed {shed} · best combo ×{combo}', { ...g, combo: res.maxCombo }) + (res.foiled ? ' · ' + t('attacks foiled {n}', { n: res.foiled }) : '')),
            h('div.small.dim', t('Green {pct}% · lowest {lo} Hz · highest {hi} Hz · spent {money} · CO₂ {co2} t', { pct: Math.round(res.greenPct * 100), lo: fmtDec(res.minF, 2), hi: fmtDec(res.maxF, 2), money: fmtMoney(res.cost), co2: res.co2.toFixed(0) })),
            res.nearMiss ? h('div.small', h('b', t('Survived at {f} Hz!', { f: fmtDec(res.nearMiss, 2) }))) : null,
            h('div.tip', say(res.insight)),
          ),
          h('div.stack',
            parts,
            h('h3', t('Operator')),
            h('div.stats3', stat(t('XP'), fmtInt(prof.xp), gains.xp), stat(t('Strength'), prof.strength, gains.strength), stat(t('Stamina'), prof.stamina, gains.stamina)),
            h('div.row', h('span.small', t(rank.name)), h('span.spacer'), h('span.small.dim', rank.next ? `${fmtInt(prof.xp)} / ${fmtInt(rank.next)} XP` : t('max rank'))),
            xpBar,
            gains.rankUp ? h('div.badge.warn', t('Promoted: {rank}!', { rank: t(rank.name) })) : null,
          ),
        ),
        h('div.row.end', { style: { 'margin-top': '1.2em' } },
          this.btn(t('End run'), () => app.endRun(), 'ghost'),
          this.btn(last ? t('Finish') : t('Next shift'), () => app.nextLevel(), 'primary big', 'Enter'),
        ),
      ));
  }

  // Level lost: blackout or the boss escaped.
  failed(level, res, run) {
    this.show('failed', () => this.#failed(level, res, run), { drawn: (el) => this.#trace(el, res) });
  }

  #failed(level, res, run) {
    const app = this.app;
    const trace = h('canvas.trace');
    const title = res.why === 'escaped' ? t('{name} escaped', { name: t(res.boss?.name || N_('The boss')) }) : t('Blackout');
    return h('div.center',
      h('div.panel.pad.mid',
        h('div.hdr', h('h2', title), h('span.badge.crit', `${level.id}. ${t(level.name)}`)),
        h('p', say(res.reason)),
        trace,
        h('div.tip', h('b', t('What would have saved it:') + ' '), say(res.insight)),
        h('p.dim.small', run.lives > 0 ? t('Reserve credits left: {n}. Retrying costs one.', { n: run.lives }) : t('No reserve credits left. The run ends here.')),
        h('div.row.end',
          this.btn(t('End run'), () => app.endRun(), 'ghost'),
          run.lives > 0 ? this.btn(t('Retry shift'), () => app.retryLevel(), 'primary big', 'Enter') : this.btn(t('Continue'), () => app.endRun(), 'primary big'),
        ),
      ));
  }

  victory(run) {
    this.show('victory', () => this.#victory(run));
    this.app.audio.sfx('victory');
  }

  #victory(run) {
    return h('div.center',
      h('div.panel.pad.mid', { style: { 'text-align': 'center' } },
        h('div.tiny.dim', t('The Black Swan is defeated')),
        h('div.logo', t('GRID'), h('small', t('SAVED'))),
        h('p', t('Forty shifts, three acts, one needle. The country never noticed a thing. That is the highest praise an operator can get.')),
        h('div.grade.S', fmtInt(run.score)),
        h('div.row.center', this.btn(t('Enter the top 10'), () => this.gameOver(run), 'primary big')),
      ));
  }

  gameOver(run) {
    const app = this.app;
    let typed = getSettings().name || '';
    let note = '';
    const build = () => {
      const name = h('input', { type: 'text', maxlength: '16', placeholder: t('Your name'), value: typed, autocomplete: 'off', spellcheck: 'false', 'data-autofocus': '1', 'aria-label': t('Your name') });
      const status = h('p.small.dim', t(note));
      const tell = (text) => { note = text; status.textContent = t(text); };
      const submit = async () => {
        const n = name.value.trim();
        if (!n) { tell(N_('Please enter a name.')); name.focus(); return; }
        setSetting('name', n);
        tell(N_('Submitting…'));
        try {
          const r = await app.submitScore(n, run);
          this.top10(run.diff, r.position, r);
        } catch (e) {
          tell(e.message || N_('Could not submit the score.'));
          this.toast(t(note), true);
        }
      };
      name.addEventListener('input', () => { typed = name.value; });
      name.addEventListener('keydown', (e) => { if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); submit(); } });
      name.addEventListener('submit-name', submit);
      const d = app.diffById(run.diff);
      return h('div.center',
        h('div.panel.pad.narrow', { style: { 'text-align': 'center' } },
          h('h2', run.won ? t('Victory') : t('Run over')),
          h('div.grade.A', fmtInt(run.score)),
          h('p.dim', t('{difficulty} · levels {from}–{to} · {n} cleared', { difficulty: t(d.name), from: run.startLevel, to: run.level, n: run.cleared })),
          run.score > 0 ? h('div.stack', name, this.btn(t('Submit score'), submit, 'primary'), status) : h('p', t('No points this time. The grid remembers, though.')),
          h('div.row.center', { style: { 'margin-top': '.8em' } },
            this.btn(t('Skip'), () => this.title(), 'ghost'),
            this.btn(t('Top 10'), () => this.top10(run.diff)),
          ),
        ));
    };
    const el = this.show('gameover', build, { back: () => this.title() });
    if (run.score > 0) setTimeout(() => { const name = el.querySelector('input'); if (name) { name.focus(); this.focus(name, false); } }, 80);
  }

  async top10(diff = 'all', highlight = 0, data = null) {
    const app = this.app;
    const ids = ['all', ...app.data.difficulties.map((d) => d.id)];
    let cur = diff, hl = highlight;
    let rows = null, failed = false; // no rows yet: loading
    let tabs, body;
    const paint = () => {
      tabs.replaceChildren(...ids.map((id) => {
        const nm = id === 'all' ? t('All') : t(app.diffById(id).name);
        const b = this.btn(nm, () => load(id), 'tab' + (id === cur ? ' on' : ''));
        if (id === cur) b.dataset.autofocus = '1';
        return b;
      }));
      if (!rows) { body.replaceChildren(h('p.empty', failed ? t('The score server is not reachable.') : t('Loading…'))); return; }
      if (!rows.length) { body.replaceChildren(h('p.empty', t('No scores yet. Be the first operator on the board.'))); return; }
      body.replaceChildren(h('table.top',
        h('thead', h('tr', h('th', '#'), h('th', t('Name')), h('th', t('Rank')), h('th', t('Diff.')), h('th', t('Level')), h('th', t('Score')))),
        h('tbody', rows.map((e, i) => h('tr' + (hl === i + 1 ? '.me' : ''),
          h('td.pos', String(i + 1)), h('td', e.name, e.won ? ' 🏆' : ''), h('td.dim.small', this.#rankLabel(e.rank)),
          h('td.small', t(app.diffById(e.difficulty)?.name || e.difficulty)), h('td.n', String(e.level)), h('td.n', fmtInt(e.score))))),
      ));
    };
    const load = async (d, mark = 0, pre = null) => {
      cur = d; hl = mark; rows = null; failed = false;
      paint();
      try {
        const r = pre || (await app.fetchScores(d));
        if (cur !== d) return;
        rows = r.entries || [];
      } catch {
        if (cur !== d) return;
        failed = true;
      }
      paint();
    };
    const build = () => {
      tabs = h('div.tabs');
      body = h('div');
      paint();
      return h('div',
        h('div.panel.pad.mid',
          h('div.hdr', h('h2', t('Top 10')), this.btn(t('Back'), () => this.title(), 'ghost', 'Esc')),
          highlight ? h('p', h('b', t('You placed #{n}!', { n: highlight }))) : null,
          tabs, body));
    };
    this.show('top10', build, { back: () => this.title() });
    await load(diff, highlight, data && data.difficulty === diff ? data : null);
  }

  // The server keeps the first 16 characters of the English rank name.
  #rankLabel(rank) {
    const r = rank && RANKS.find(([, name]) => name.slice(0, 16).trim() === rank);
    return r ? t(r[1]) : rank || '';
  }

  settings(onBack, overlay = false) {
    const tabs = [N_('Controls'), N_('Audio'), N_('Display'), N_('Gameplay'), N_('Data')];
    let active = 'Controls';
    let tabsEl, body;
    const render = () => {
      tabsEl.replaceChildren(...tabs.map((id) => this.btn(t(id), () => { active = id; render(); }, 'tab' + (id === active ? ' on' : ''))));
      body.replaceChildren(...this.#settingsTab(active, render));
      const first = tabsEl.querySelector('.on');
      if (first) this.focus(first, false);
    };
    const build = () => {
      tabsEl = h('div.tabs');
      body = h('div.stack');
      render();
      return h('div',
        h('div.panel.pad.mid',
          h('div.hdr', h('h2', t('Settings')), this.btn(t('Done'), () => onBack(), 'primary', 'Esc')),
          tabsEl, body));
    };
    this.show('settings', build, { overlay, back: onBack });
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
              b.firstChild.textContent = t('Press a key…');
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
          rows.push(h('span', t(label)), mk(0), mk(1));
        }
        return [
          h('p.small.dim', t('Click a key to rebind it, then press the new key (Esc clears). Keys 1–9 always select a resource; Enter confirms. Gamepad: D-pad selects and adjusts, triggers ramp, A fires, X arms, B hands back, Y opens security, Start pauses.')),
          h('div.binds', rows),
          h('div.row', this.btn(t('Reset keys'), () => { const d = {}; for (const [id, , a, b] of ACTIONS) d[id] = [a, b]; setSetting('keys', d); rerender(); }, 'ghost')),
        ];
      }
      case 'Audio':
        return [
          this.field(t('Master volume'), '', this.range(s.master, 0, 1, 0.05, set('master'), (v) => `${Math.round(v * 100)}%`)),
          this.field(t('Music'), t('A procedural soundtrack for every level'), this.toggle(s.music, set('music'))),
          this.field(t('Music volume'), '', this.range(s.musicVol, 0, 1, 0.05, set('musicVol'), (v) => `${Math.round(v * 100)}%`)),
          this.field(t('Sound effects'), '', this.toggle(s.sfx, set('sfx'))),
          this.field(t('Effects volume'), '', this.range(s.sfxVol, 0, 1, 0.05, set('sfxVol'), (v) => `${Math.round(v * 100)}%`)),
          this.field(t('The hum'), t('Grid frequency × 4: it goes flat when frequency falls'), this.toggle(s.hum, set('hum'))),
          this.field(t('Hum volume'), '', this.range(s.humVol, 0, 1, 0.05, set('humVol'), (v) => `${Math.round(v * 100)}%`)),
          this.field(t('Radio chatter'), t('Messages from Berit and the regions'), this.toggle(s.radio, set('radio'))),
        ];
      case 'Display': {
        const themes = h('div.themes', THEME_IDS.map((id) => {
          const c = THEMES[id];
          const b = this.btn('', () => { setSetting('theme', id); app.applySettings(); rerender(); }, 'theme' + (s.theme === id ? ' on' : ''));
          const sw = h('span.sw', [c.bg1, c.accent, c.accent2, c.good, c.crit].map((col) => { const i = h('i'); i.style.setProperty('background', col); return i; }));
          b.append(sw, h('span', t(c.name)));
          return b;
        }));
        return [
          h('h3', t('Theme')), themes,
          this.field(t('Zone patterns'), t('Stripes on the dial so zones never rely on colour alone'), this.toggle(s.patterns, set('patterns'))),
          this.field(t('Interface size'), t('Scale for TVs, tablets and phones'), this.range(s.uiScale, 0.7, 1.6, 0.05, (v) => { setSetting('uiScale', v); app.applySettings(); }, (v) => `${Math.round(v * 100)}%`)),
          this.field(t('Quality'), t('Resolution of the control room (auto, high, medium, low)'), this.#select([N_('auto'), N_('high'), N_('medium'), N_('low')], s.quality, set('quality'), (v) => t(v))),
          this.field(t('Screen shake'), '', this.toggle(s.shake, set('shake'))),
          this.field(t('Reduce motion'), t('Calmer animations and fewer particles'), this.toggle(s.reduceMotion, set('reduceMotion'))),
          this.field(t('Vibration'), t('On phones, buzz on trips'), this.toggle(s.vibrate, set('vibrate'))),
          this.field(t('Show FPS'), '', this.toggle(s.showFps, set('showFps'))),
        ];
      }
      case 'Gameplay':
        return [
          this.field(t('Default difficulty'), '', this.#select(app.data.difficulties.map((d) => d.id), s.difficulty, set('difficulty'), (id) => t(app.diffById(id).name))),
          this.field(t('Ghost needle'), t('Shows where frequency will be in 5 seconds (not on Insane)'), this.toggle(s.ghost, set('ghost'))),
          this.field(t('Game speed'), t('Slower gives more reaction time'), this.range(s.gameSpeed, 0.5, 1.25, 0.05, set('gameSpeed'), (v) => `${Math.round(v * 100)}%`)),
          this.field(t('Arm trigger'), t('Armed resources fire when the needle is this far from 50 Hz'), this.range(s.trigger, 0.04, 0.3, 0.01, set('trigger'), (v) => `±${fmtDec(v, 2)} Hz`)),
          this.field(t('Dramatic slow motion'), t('Big trips play in slow motion for a moment'), this.toggle(s.slowmo, set('slowmo'))),
        ];
      case 'Data':
        return [
          h('p', t('Progress, XP, strength and stamina are stored in this browser.')),
          (() => { const p = getProfile(); return h('dl.kv', h('dt', t('Rank')), h('dd', t(rankOf(p.xp).name)), h('dt', t('XP')), h('dd', fmtInt(p.xp)), h('dt', t('Levels won')), h('dd', String(p.won)), h('dt', t('Bosses defeated')), h('dd', String(p.bosses)), h('dt', t('Unlocked')), h('dd', `${Math.min(p.unlocked, app.levels.length)} / ${app.levels.length}`)); })(),
          h('div.row',
            this.btn(t('Reset progress'), () => { if (this.#confirm2('progress')) { resetProfile(); this.toast(t('Progress reset')); rerender(); } }, 'danger'),
            this.btn(t('Reset settings'), () => { if (this.#confirm2('settings')) { resetSettings(app.config); app.applySettings(); this.toast(t('Settings reset')); rerender(); } }, 'danger'),
          ),
          h('p.small.dim', t('Press a reset button twice to confirm.')),
        ];
      default: return [];
    }
  }

  #confirm2(what) {
    const now = Date.now();
    if (this._confirm && this._confirm.what === what && now - this._confirm.t < 3000) { this._confirm = null; return true; }
    this._confirm = { what, t: now };
    this.toast(t('Press again to confirm'));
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
    this.show('help', () => this.#help(onBack), { overlay, back: onBack });
  }

  #help(onBack) {
    const app = this.app;
    const T = theme();
    const k = (a) => keyName((getSettings().keys[a] || [])[0]);
    const zone = (col, label) => { const i = h('i'); i.style.setProperty('background', col); return [i, h('span', label)]; };
    return h('div',
      h('div.panel.pad.wide',
        h('div.hdr', h('h2', t('How to play')), this.btn(t('Back'), () => onBack(), 'primary', 'Esc')),
        h('div.help',
          h('div.card', h('h3', t('The goal')),
            h('p', t('Keep the needle at 50.00 Hz. If generation is less than demand, frequency falls; if it is more, it rises. Match them, all day long.')),
            h('div.zone-legend', zone(T.good, t('Green: 49.90–50.10 Hz, combo builds')), zone(T.warn, t('Yellow: automatic reserves strain')), zone(T.bad, t('Orange: alarms, wind may trip')), zone(T.crit, t('Red: below 48.8 Hz customers are shed')))),
          h('div.card', h('h3', t('Read, commit, correct')),
            h('p', t('Events scroll along the forecast lane towards the NOW line, like notes. Ramp slow plants (hydro) before they arrive, arm fast ones (battery) for the hit, then hand back so the battery recharges.')),
            h('p.dim.small', t('The automatic reserve (FCR) stops a fall but never restores 50.00 Hz. That is your job.'))),
          h('div.card', h('h3', t('Controls')),
            h('div.keys',
              h('kbd', `1–9 · ${k('left')} ${k('right')}`), h('span', t('select a plant')),
              h('kbd', `${k('up')} ${k('down')}`), h('span', t('raise / lower (hold {key} for big steps)', { key: k('coarse') })),
              h('kbd', k('arm')), h('span', t('arm the plant: it fires when the needle crosses the trigger')),
              h('kbd', k('fire')), h('span', t('fire everything armed now')),
              h('kbd', k('zero')), h('span', t('hand back: set the plant to zero')),
              h('kbd', k('max')), h('span', t('full output')),
              h('kbd', k('security')), h('span', t('security panel (Year 2)')),
              h('kbd', k('ff')), h('span', t('fast forward through calm stretches')),
              h('kbd', k('pause')), h('span', arcade.active ? t('pause (hold to return to the arcade)') : t('pause'))),
            h('p.dim.small', t('Touch: tap a card to select it, drag its slider to set the output.'))),
          h('div.card', h('h3', t('Every tool is wrong for something')),
            h('div.keys', app.data.resources.filter((r) => r.id !== 'nuclear').map((r) => [h('kbd', t(r.short)), h('span', `${t(r.name)}: ${t(r.catch)}`)]))),
          h('div.card', h('h3', t('Listen')),
            h('p', t('The hum is the grid frequency times four. When it goes flat, frequency is falling; when it goes sharp, it is rising. A wobbling, beating hum means trouble. In Year 2 the hum comes from a separate path: when the instruments lie, the hum does not.'))),
          h('div.card', h('h3', t('Grow stronger')),
            h('p', t('Every level you win gives XP, Strength (your plants ramp faster) and Stamina (batteries and goodwill last longer). Bosses wait at levels 10, 20 and 30, and the Black Swan at 40.')),
            h('p.dim.small', t('Ranks: {list}', { list: RANKS.map((r) => t(r[1])).join(' → ') }))),
        )));
  }
}
