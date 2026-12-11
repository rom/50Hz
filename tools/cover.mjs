// Renders the 960x600 cover image for the arcade launcher catalog from the
// running game's title screen. Usage: node tools/cover.mjs [URL] [OUT]
// (needs Playwright with Chromium; a server on http://localhost:8050).
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const url = process.argv[2] || 'http://localhost:8050/';
const out = process.argv[3] || 'web/img/cover.jpg';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 1, bypassCSP: true });
const p = await ctx.newPage();
await p.goto(url);
await p.waitForTimeout(2500);
await p.addStyleTag({ content: '.menu,.profile-chip,.title-foot,#toasts{display:none!important}.logo{font-size:min(30vmin,220px)!important}' });
await p.waitForTimeout(600);
await p.screenshot({ path: out, type: 'jpeg', quality: 88 });
await b.close();
console.log('wrote', out);
