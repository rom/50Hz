// Integration with the Arcade launcher (github.com/rom/arcadelauncher).
//
// When the launcher frames the game, its gateway injects
// /__arcade/bridge.js as the first script of the page. The bridge handles
// hold-Escape to exit, F9 for the launcher menu, key remapping and score
// reporting (it watches our POST /api/scores). This module adds what only
// the game can do: an explicit "Exit to arcade" button that posts the same
// message the bridge posts after a long Escape press.

const bridged = !!document.querySelector('script[src="/__arcade/bridge.js"]');
const framed = (() => { try { return window.parent && window.parent !== window; } catch { return true; } })();
const forced = /[?&]arcade=1\b/.test(location.search);

export const arcade = {
  active: (framed && bridged) || (framed && forced),
  framed,

  targetOrigin() {
    // The launcher frames us with referrerpolicy=no-referrer, so use
    // ancestorOrigins where the browser has it. The message carries no
    // secret, so '*' is an acceptable fallback.
    try {
      if (location.ancestorOrigins && location.ancestorOrigins.length) return location.ancestorOrigins[0];
    } catch { /* ignore */ }
    return '*';
  },

  post(type, extra = {}) {
    if (!framed) return;
    try { window.parent.postMessage({ source: 'arcade-bridge', type, ...extra }, this.targetOrigin()); } catch { /* launcher gone */ }
  },

  exit() { this.post('exit', { reason: 'menu' }); },
  menu() { this.post('menu'); },
};
