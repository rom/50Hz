// Every text the game shows must have a Swedish translation. Run with
// node --test. Needs Go, for the texts in the level data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
// Text the server sends and the client passes to t(): [file, pattern].
const SERVER_TEXT = [
  ['internal/server/api.go', /errJSON\(w, http\.\w+, "([^"]+)"/g],
  ['internal/server/api.go', /errors\.New\("([^"]+)"/g],
];

const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');
const { default: sv } = await import(new URL('web/js/lang/sv.js', ROOT));
const { pickLang } = await import(new URL('web/js/i18n.js', ROOT));
const { parseCall } = await import(new URL('web/js/text.js', ROOT));

const used = new Map(); // text -> file where it is used
const bad = [];
const files = readdirSync(new URL('web/js/', ROOT)).filter((f) => f.endsWith('.js') && f !== 'i18n.js');
for (const f of files) {
  const src = read('web/js/' + f);
  for (const m of src.matchAll(/\b(?:t|tr|N_)\(\s*'((?:[^'\\\n]|\\.)*)'/g)) used.set(m[1].replace(/\\(.)/g, '$1'), f);
  for (const m of src.matchAll(/\b(?:t|tr|N_)\(\s*["`].*/g)) bad.push(`${f}: ${m[0]}`);
}
for (const [f, re] of SERVER_TEXT) for (const m of read(f).matchAll(re)) used.set(m[1], f);

// The level data, as the server sends it.
const data = JSON.parse(execFileSync('go', ['run', './tools/dumplevels'], { cwd: fileURLToPath(ROOT), maxBuffer: 1e8 }));
const add = (where, ...texts) => { for (const s of texts) if (s) used.set(s, where); };
for (const r of data.resources) add('data.go', r.name, r.short, r.info, r.catch);
for (const d of data.difficulties) add('data.go', d.name, d.hint);
for (const l of data.levels) {
  add('campaign.go', l.name, l.chapterName, l.act, l.date, l.briefing, l.tip, l.weather.text, ...l.events.map((e) => e.label));
  if (l.boss) add('campaign.go', l.boss.name, l.boss.title, l.boss.defeat, ...l.boss.taunts);
  for (const r of l.radio) add('campaign.go', r.who, parseCall(r.text) ? '' : r.text);
}

// index.html, by the same rules as readPage() in i18n.js.
let html = read('web/index.html').replace(/^[^]*<body[^>]*>/, '').replace(/<!--[^]*?-->|<(script|noscript)\b[^]*?<\/\1>/g, '');
html = html.replace(/<(\w+)[^>]*translate="no"[^>]*>[^]*?<\/\1>/g, '');
const addHtml = (s, entities = true) => {
  if (entities) s = s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&');
  s = s.replace(/\s+/g, ' ').trim();
  if (/\p{L}{2}/u.test(s)) used.set(s, 'index.html');
};
for (const m of html.matchAll(/\s(?:aria-label|title|placeholder|alt)="([^"]*)"/g)) addHtml(m[1]);
html = html.replace(/<(\w+)[^>]*\sdata-i18n\b[^>]*>([^]*?)<\/\1>/g, (_, tag, inner) => (addHtml(inner, false), ''));
for (const s of html.split(/<[^>]*>/)) addHtml(s);

test('t() and N_() get plain single-quoted strings', () => assert.deepEqual(bad, []));

test('every text has a Swedish translation', () => {
  assert.ok(used.size > 50, 'found the texts');
  assert.deepEqual([...used].filter(([k]) => !sv[k]).map(([k, f]) => `${f}: ${k}`), []);
});

test('no translation is left over', () => {
  assert.deepEqual(Object.keys(sv).filter((k) => !used.has(k)), []);
});

test('translations keep placeholders and tags', () => {
  const marks = (s) => (s.match(/\{\w+\}|<[^>]+>/g) || []).sort();
  for (const [k, v] of Object.entries(sv)) assert.deepEqual(marks(v), marks(k), k);
});

test('language: saved choice, then browser, then English', () => {
  assert.equal(pickLang('en', ['sv-SE']), 'en');
  assert.equal(pickLang('', ['sv-SE', 'en']), 'sv');
  assert.equal(pickLang('', ['de-DE', 'sv']), 'sv');
  assert.equal(pickLang(undefined, ['fr']), 'en');
});
