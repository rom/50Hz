// Texts from the level data and the simulation, in the player's language.
// They are looked up when shown, so they follow a language change.

import { N_, t } from './i18n.js';

// Radio calls the server fills in with an event label (levels/builder.go).
const CALLS = [
  [/^(.+) in (\d\d:\d\d)\. You know what to do\.$/, N_('{label} in {time}. You know what to do.')],
  [/^(.+) coming at (\d\d:\d\d)\. Get the slow stuff moving now\.$/, N_('{label} coming at {time}. Get the slow stuff moving now.')],
  [/^Heads up: (.+), about (\d\d:\d\d) on the clock\.$/, N_('Heads up: {label}, about {time} on the clock.')],
  [/^(.+) at (\d\d:\d\d)\. Ramp early, relax later\.$/, N_('{label} at {time}. Ramp early, relax later.')],
  [/^Norrland here: (.+)! We lost (\d+) MW\.$/, N_('Norrland here: {label}! We lost {mw} MW.')],
  [/^Trip! (.+), (\d+) MW gone\.$/, N_('Trip! {label}, {mw} MW gone.')],
  [/^Breakers out: (.+)\. (\d+) MW missing\.$/, N_('Breakers out: {label}. {mw} MW missing.')],
];

/** Splits a radio call into { text, p }; null for any other text. */
export function parseCall(s) {
  for (const [re, text] of CALLS) {
    const m = re.exec(s);
    if (m) return { text, p: { label: m[1], time: m[2], mw: m[2] } };
  }
  return null;
}

/** Shows a text or a { text, p } message; words among the parameters too. */
export function say(m) {
  if (!m) return '';
  if (typeof m === 'string') m = parseCall(m) || { text: m };
  const p = {};
  for (const [k, v] of Object.entries(m.p || {})) p[k] = typeof v === 'string' ? t(v) : v;
  return t(m.text, m.p && p);
}
