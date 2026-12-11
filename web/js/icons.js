// Line-art icons drawn on canvas (no image files). Each icon is drawn in a
// unit box centred on (0,0) with radius 1; the caller sets the stroke colour.

const P = Math.PI;

function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, P * 2); c.stroke(); }
function line(c, ...pts) { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.stroke(); }

const ICONS = {
  battery(c) { c.strokeRect(-0.8, -0.5, 1.45, 1); c.fillRect(0.68, -0.22, 0.18, 0.44); line(c, -0.15, -0.3, -0.35, 0.05, 0, 0.05, -0.2, 0.32); },
  house(c) { line(c, -0.8, 0, 0, -0.75, 0.8, 0); c.strokeRect(-0.55, 0, 1.1, 0.75); c.strokeRect(-0.15, 0.3, 0.3, 0.45); },
  cable(c) { line(c, -0.9, 0.5, -0.4, 0.5, -0.4, -0.5, 0.4, -0.5, 0.4, 0.5, 0.9, 0.5); circle(c, -0.4, -0.5, 0.12); circle(c, 0.4, 0.5, 0.12); },
  flame(c) { c.beginPath(); c.moveTo(0, 0.85); c.bezierCurveTo(-0.75, 0.75, -0.7, -0.1, -0.1, -0.85); c.bezierCurveTo(0, -0.3, 0.35, -0.3, 0.3, -0.55); c.bezierCurveTo(0.8, 0, 0.7, 0.8, 0, 0.85); c.stroke(); circle(c, 0, 0.4, 0.22); },
  dam(c) { line(c, -0.9, -0.6, -0.5, 0.7, 0.5, 0.7, 0.9, -0.6); line(c, -0.7, -0.1, 0.7, -0.1); line(c, -0.2, 0.4, 0, 0.6, 0.2, 0.4); },
  pump(c) { circle(c, 0, 0, 0.55); line(c, 0, -0.55, 0, -0.9, 0.6, -0.9); line(c, 0, 0.55, 0, 0.9, -0.6, 0.9); line(c, -0.25, 0.1, 0, -0.2, 0.25, 0.1); },
  atom(c) { for (let i = 0; i < 3; i++) { c.save(); c.rotate((i * P) / 3); c.beginPath(); c.ellipse(0, 0, 0.9, 0.32, 0, 0, P * 2); c.stroke(); c.restore(); } c.beginPath(); c.arc(0, 0, 0.14, 0, P * 2); c.fill(); },
  wind(c, t = 0) { line(c, 0, -0.1, 0, 0.95); line(c, -0.25, 0.95, 0.25, 0.95); c.save(); c.translate(0, -0.1); c.rotate(t * 2); for (let i = 0; i < 3; i++) { c.rotate((P * 2) / 3); line(c, 0, 0, 0, -0.8); } c.restore(); circle(c, 0, -0.1, 0.08); },
  sun(c) { circle(c, 0, 0, 0.42); for (let i = 0; i < 8; i++) { const a = (i * P) / 4; line(c, Math.cos(a) * 0.6, Math.sin(a) * 0.6, Math.cos(a) * 0.9, Math.sin(a) * 0.9); } },
  spark(c) { line(c, 0, -0.9, 0.15, -0.15, 0.9, 0, 0.15, 0.15, 0, 0.9, -0.15, 0.15, -0.9, 0, -0.15, -0.15, 0, -0.9); },
  kettle(c) { c.beginPath(); c.moveTo(-0.6, 0.7); c.lineTo(-0.5, -0.3); c.quadraticCurveTo(0, -0.6, 0.5, -0.3); c.lineTo(0.6, 0.7); c.closePath(); c.stroke(); line(c, 0.55, -0.1, 0.95, -0.45); line(c, -0.3, -0.5, -0.2, -0.85, 0.2, -0.85, 0.3, -0.5); },
  tv(c) { c.strokeRect(-0.85, -0.55, 1.7, 1.15); line(c, -0.3, -0.9, 0, -0.6, 0.3, -0.9); line(c, -0.4, 0.85, 0.4, 0.85); },
  car(c) { line(c, -0.9, 0.3, -0.9, 0, -0.55, -0.05, -0.3, -0.45, 0.35, -0.45, 0.6, -0.05, 0.9, 0, 0.9, 0.3, -0.9, 0.3); circle(c, -0.5, 0.35, 0.18); circle(c, 0.5, 0.35, 0.18); },
  bolt(c) { line(c, 0.15, -0.95, -0.45, 0.1, 0.05, 0.1, -0.15, 0.95, 0.5, -0.15, 0, -0.15, 0.15, -0.95); },
  factory(c) { line(c, -0.9, 0.8, -0.9, -0.1, -0.4, 0.2, -0.4, -0.1, 0.1, 0.2, 0.1, -0.1, 0.6, 0.2, 0.6, -0.85, 0.85, -0.85, 0.85, 0.8, -0.9, 0.8); },
  food(c) { c.beginPath(); c.arc(0, 0.1, 0.75, 0, P); c.closePath(); c.stroke(); line(c, -0.3, -0.2, -0.2, -0.7); line(c, 0.05, -0.2, 0.15, -0.8); line(c, 0.35, -0.2, 0.45, -0.6); },
  sunrise(c) { c.beginPath(); c.arc(0, 0.4, 0.5, P, 0); c.stroke(); line(c, -0.95, 0.4, 0.95, 0.4); line(c, 0, -0.3, 0, -0.75); line(c, -0.6, -0.1, -0.8, -0.3); line(c, 0.6, -0.1, 0.8, -0.3); },
  sunset(c) { ICONS.sunrise(c); line(c, -0.2, -0.55, 0, -0.3, 0.2, -0.55); },
  snow(c) { for (let i = 0; i < 3; i++) { const a = (i * P) / 3; line(c, Math.cos(a) * 0.9, Math.sin(a) * 0.9, -Math.cos(a) * 0.9, -Math.sin(a) * 0.9); } circle(c, 0, 0, 0.2); },
  bell(c) { c.beginPath(); c.moveTo(-0.7, 0.55); c.quadraticCurveTo(-0.5, 0.3, -0.5, -0.2); c.quadraticCurveTo(-0.45, -0.75, 0, -0.75); c.quadraticCurveTo(0.45, -0.75, 0.5, -0.2); c.quadraticCurveTo(0.5, 0.3, 0.7, 0.55); c.closePath(); c.stroke(); circle(c, 0, 0.75, 0.13); },
  server(c) { c.strokeRect(-0.7, -0.85, 1.4, 0.5); c.strokeRect(-0.7, -0.25, 1.4, 0.5); c.strokeRect(-0.7, 0.35, 1.4, 0.5); c.fillRect(0.35, -0.65, 0.15, 0.1); c.fillRect(0.35, -0.05, 0.15, 0.1); c.fillRect(0.35, 0.55, 0.15, 0.1); },
  coin(c) { circle(c, 0, 0, 0.8); c.font = 'bold 1.1px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('€', 0, 0.06); },
  boss(c) { line(c, -0.85, 0.6, -0.6, -0.7, -0.25, 0.1, 0, -0.85, 0.25, 0.1, 0.6, -0.7, 0.85, 0.6, -0.85, 0.6); },
  eye(c) { c.beginPath(); c.moveTo(-0.95, 0); c.quadraticCurveTo(0, -0.85, 0.95, 0); c.quadraticCurveTo(0, 0.85, -0.95, 0); c.stroke(); circle(c, 0, 0, 0.3); },
  swarm(c) { for (const [x, y] of [[-0.55, -0.4], [0.45, -0.5], [0, 0.1], [-0.5, 0.55], [0.55, 0.5]]) { c.beginPath(); c.arc(x, y, 0.16, 0, P * 2); c.fill(); } line(c, -0.55, -0.4, 0, 0.1, 0.45, -0.5); line(c, -0.5, 0.55, 0, 0.1, 0.55, 0.5); },
  gear(c) { circle(c, 0, 0, 0.45); for (let i = 0; i < 8; i++) { const a = (i * P) / 4; line(c, Math.cos(a) * 0.55, Math.sin(a) * 0.55, Math.cos(a) * 0.85, Math.sin(a) * 0.85); } circle(c, 0, 0, 0.15); },
  lock(c) { c.strokeRect(-0.6, -0.1, 1.2, 0.95); c.beginPath(); c.arc(0, -0.1, 0.4, P, 0); c.stroke(); circle(c, 0, 0.35, 0.12); },
  sauna(c) { line(c, -0.8, 0.8, 0.8, 0.8); c.strokeRect(-0.6, 0.1, 1.2, 0.7); for (const x of [-0.35, 0, 0.35]) { c.beginPath(); c.moveTo(x, -0.05); c.bezierCurveTo(x - 0.2, -0.3, x + 0.2, -0.5, x, -0.85); c.stroke(); } },
  bulb(c) { c.beginPath(); c.arc(0, -0.2, 0.55, P * 0.8, P * 2.2); c.lineTo(0.25, 0.55); c.lineTo(-0.25, 0.55); c.closePath(); c.stroke(); line(c, -0.22, 0.75, 0.22, 0.75); },
  tram(c) { c.strokeRect(-0.75, -0.45, 1.5, 1.05); line(c, -0.3, -0.45, 0, -0.85, 0.3, -0.45); line(c, -0.75, 0.05, 0.75, 0.05); circle(c, -0.4, 0.75, 0.12); circle(c, 0.4, 0.75, 0.12); },
  scale(c) { line(c, 0, -0.85, 0, 0.8); line(c, -0.75, -0.55, 0.75, -0.55); line(c, -0.75, -0.55, -0.95, 0.1, -0.55, 0.1, -0.75, -0.55); line(c, 0.75, -0.55, 0.55, 0.1, 0.95, 0.1, 0.75, -0.55); line(c, -0.4, 0.8, 0.4, 0.8); },
  pause(c) { c.fillRect(-0.55, -0.7, 0.35, 1.4); c.fillRect(0.2, -0.7, 0.35, 1.4); },
  ff(c) { c.beginPath(); c.moveTo(-0.9, -0.6); c.lineTo(-0.05, 0); c.lineTo(-0.9, 0.6); c.closePath(); c.moveTo(0, -0.6); c.lineTo(0.85, 0); c.lineTo(0, 0.6); c.closePath(); c.fill(); },
  shield(c) { c.beginPath(); c.moveTo(0, -0.9); c.lineTo(0.75, -0.6); c.quadraticCurveTo(0.75, 0.5, 0, 0.92); c.quadraticCurveTo(-0.75, 0.5, -0.75, -0.6); c.closePath(); c.stroke(); line(c, -0.3, 0, -0.05, 0.28, 0.35, -0.25); },
  cloud(c) { c.beginPath(); c.arc(-0.35, 0.1, 0.35, P * 0.5, P * 1.5); c.arc(0.05, -0.2, 0.45, P, P * 1.9); c.arc(0.5, 0.15, 0.3, P * 1.5, P * 0.5); c.closePath(); c.stroke(); },
};

export function drawIcon(c, name, x, y, r, color, lw = 0.13, t = 0) {
  const f = ICONS[name] || ICONS.spark;
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = lw;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  f(c, t);
  c.restore();
}

// Weather icons for the top bar and briefing cards.
export function drawWeather(c, kind, x, y, r, color, t = 0) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 0.1;
  c.lineCap = 'round';
  const cloud = () => ICONS.cloud(c);
  switch (kind) {
    case 'sun': case 'heat': ICONS.sun(c); if (kind === 'heat') { c.translate(0, 0); for (let i = 0; i < 3; i++) line(c, -0.5 + i * 0.5, 1.0, -0.4 + i * 0.5, 1.2); } break;
    case 'night': c.beginPath(); c.arc(0, 0, 0.6, P * 0.35, P * 1.65); c.arc(0.3, -0.05, 0.48, P * 1.55, P * 0.45, true); c.stroke(); break;
    case 'cloud': cloud(); break;
    case 'rain': cloud(); for (let i = 0; i < 3; i++) line(c, -0.4 + i * 0.4, 0.55, -0.5 + i * 0.4, 0.85); break;
    case 'snow': cloud(); for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(-0.4 + i * 0.4, 0.75, 0.06, 0, P * 2); c.fill(); } break;
    case 'storm': cloud(); line(c, 0.05, 0.45, -0.15, 0.75, 0.1, 0.75, -0.05, 1.05); break;
    case 'wind': for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-0.8, -0.4 + i * 0.4); c.lineTo(0.4 - i * 0.2, -0.4 + i * 0.4); c.arc(0.4 - i * 0.2, -0.6 + i * 0.4, 0.2, P * 0.5, -P * 0.5, true); c.stroke(); } break;
    case 'fog': for (let i = 0; i < 4; i++) line(c, -0.8 + (i % 2) * 0.2, -0.45 + i * 0.3, 0.8 - (i % 2) * 0.2, -0.45 + i * 0.3); break;
    default: ICONS.sun(c);
  }
  c.restore();
}

// Boss emblems: procedural portraits. p = 0..1 animation phase, hp = 0..1.
export function drawBoss(c, art, x, y, r, color, t, hp = 1, flash = 0) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const glow = c.createRadialGradient(0, 0, 0.1, 0, 0, 1.2);
  glow.addColorStop(0, hexA(color, 0.35 + flash * 0.4));
  glow.addColorStop(1, hexA(color, 0));
  c.fillStyle = glow;
  c.fillRect(-1.3, -1.3, 2.6, 2.6);
  c.strokeStyle = flash > 0.3 ? '#ffffff' : color;
  c.fillStyle = hexA(color, 0.18);
  c.lineWidth = 0.06;
  const shake = flash * 0.06;
  c.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  switch (art) {
    case 'kraken': {
      // head
      c.beginPath();
      c.ellipse(0, -0.35, 0.45, 0.5, 0, 0, P * 2);
      c.fill(); c.stroke();
      // eyes
      c.fillStyle = color;
      for (const ex of [-0.17, 0.17]) { c.beginPath(); c.ellipse(ex, -0.3, 0.09, 0.12 * (0.3 + 0.7 * Math.abs(Math.sin(t * 0.7))), 0, 0, P * 2); c.fill(); }
      // tentacles
      for (let i = 0; i < 6; i++) {
        const bx = -0.4 + i * 0.16;
        c.beginPath();
        c.moveTo(bx, 0.05);
        for (let k = 1; k <= 8; k++) {
          const yy = 0.05 + k * 0.11;
          const xx = bx + Math.sin(t * 2 + i + k * 0.6) * 0.08 * k * 0.4 + (i - 2.5) * 0.04 * k;
          c.lineTo(xx, yy);
        }
        c.lineWidth = 0.07 - 0.005 * i;
        c.stroke();
      }
      // kettle crown
      c.lineWidth = 0.04;
      c.strokeRect(-0.15, -0.98, 0.3, 0.16);
      line(c, 0.15, -0.92, 0.27, -1.0);
      break;
    }
    case 'storm': {
      // crown
      c.beginPath();
      c.moveTo(-0.45, -0.55); c.lineTo(-0.3, -0.9); c.lineTo(-0.15, -0.62); c.lineTo(0, -0.98); c.lineTo(0.15, -0.62); c.lineTo(0.3, -0.9); c.lineTo(0.45, -0.55); c.closePath();
      c.fill(); c.stroke();
      // cloud body
      c.beginPath();
      c.arc(-0.45, -0.1, 0.35, P * 0.5, P * 1.5);
      c.arc(0, -0.35, 0.45, P * 1.05, P * 1.95);
      c.arc(0.45, -0.1, 0.35, P * 1.5, P * 0.5);
      c.closePath();
      c.fill(); c.stroke();
      // eyes
      c.fillStyle = '#fff';
      for (const ex of [-0.18, 0.18]) { c.beginPath(); c.moveTo(ex - 0.1, -0.2); c.lineTo(ex + 0.1, -0.12 * (ex > 0 ? 1.4 : 1)); c.lineTo(ex - 0.05, -0.08); c.fill(); }
      // lightning
      if (Math.sin(t * 3.1) > 0.3 || flash > 0.2) {
        c.strokeStyle = '#fff6b0';
        c.lineWidth = 0.05;
        line(c, -0.1, 0.25, -0.25, 0.55, -0.05, 0.55, -0.2, 0.95);
        line(c, 0.3, 0.25, 0.2, 0.5, 0.35, 0.5, 0.25, 0.75);
      }
      // rain
      c.strokeStyle = hexA(color, 0.6);
      c.lineWidth = 0.02;
      for (let i = 0; i < 9; i++) { const xx = -0.7 + i * 0.17; const yy = 0.3 + ((t * 1.7 + i * 0.37) % 1) * 0.6; line(c, xx, yy, xx - 0.05, yy + 0.15); }
      break;
    }
    case 'nullwave': {
      // glitched mask
      const g = Math.sin(t * 13) > 0.85 ? 0.08 : 0;
      c.translate(g, 0);
      c.beginPath();
      c.moveTo(0, -0.95); c.bezierCurveTo(0.75, -0.9, 0.75, 0.3, 0, 0.9); c.bezierCurveTo(-0.75, 0.3, -0.75, -0.9, 0, -0.95);
      c.fill(); c.stroke();
      c.fillStyle = color;
      // eyes as slits with scan
      c.fillRect(-0.45, -0.25, 0.3, 0.07);
      c.fillRect(0.15, -0.25, 0.3, 0.07);
      // mouth: 0/1 glyphs
      c.font = 'bold 0.22px monospace';
      c.textAlign = 'center';
      const bits = ((Math.floor(t * 6) * 2654435761) >>> 0).toString(2).padStart(32, '0').slice(0, 6);
      c.fillText(bits, 0, 0.35);
      // scanlines
      c.globalAlpha = 0.25;
      for (let i = -9; i < 9; i++) c.fillRect(-0.8, i * 0.1 + ((t * 0.4) % 0.1), 1.6, 0.012);
      c.globalAlpha = 1;
      if (g) { c.fillStyle = '#00ffff'; c.globalAlpha = 0.5; c.fillRect(-0.7, -0.05, 1.4, 0.05); c.globalAlpha = 1; }
      break;
    }
    case 'swan': {
      // swan silhouette, wings beating
      const w = Math.sin(t * 1.6) * 0.25;
      c.fillStyle = hexA(color, 0.25);
      c.beginPath();
      c.moveTo(-0.6, 0.35);
      c.quadraticCurveTo(-0.1, 0.65, 0.5, 0.35);
      c.quadraticCurveTo(0.7, 0.2, 0.55, 0.05);
      c.quadraticCurveTo(0.2, -0.05, 0.25, -0.45);
      c.quadraticCurveTo(0.3, -0.85, 0.05, -0.85);
      c.quadraticCurveTo(-0.1, -0.85, -0.15, -0.7);
      c.lineTo(-0.35, -0.68);
      c.lineTo(-0.12, -0.6);
      c.quadraticCurveTo(0.05, -0.5, 0.0, -0.1);
      c.quadraticCurveTo(-0.5, 0.0, -0.6, 0.35);
      c.fill(); c.stroke();
      // wings
      for (const s of [-1, 1]) {
        c.beginPath();
        c.moveTo(-0.1, 0.1);
        c.quadraticCurveTo(-0.5 * s - 0.2, -0.6 - w * s, -0.95 * (s > 0 ? 1 : 0.7), -0.55 - w);
        c.quadraticCurveTo(-0.55, -0.1, -0.1, 0.25);
        c.stroke();
      }
      c.fillStyle = color;
      c.beginPath(); c.arc(0.08, -0.72, 0.035, 0, P * 2); c.fill();
      // falling feathers
      c.strokeStyle = hexA(color, 0.6);
      for (let i = 0; i < 4; i++) { const yy = ((t * 0.3 + i * 0.25) % 1) * 1.6 - 0.6; const xx = Math.sin(t + i * 2) * 0.6; line(c, xx, yy, xx + 0.08, yy + 0.05); }
      break;
    }
    default: break;
  }
  c.restore();
  // HP ring
  if (hp < 1) {
    c.save();
    c.strokeStyle = hexA(color, 0.8);
    c.lineWidth = Math.max(2, r * 0.06);
    c.beginPath();
    c.arc(x, y, r * 1.15, -P / 2, -P / 2 + P * 2 * hp);
    c.stroke();
    c.restore();
  }
}

export function hexA(hex, a) {
  const n = parseInt((hex || '#ffffff').slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
