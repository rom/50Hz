# 50 Hz — design and architecture

This document describes the game (what the player does and why it is fun),
then the software (how the pieces fit together). For running and installing
see [USAGE.md](USAGE.md) and [INSTALL.md](INSTALL.md); for the hardening see
[SECURITY.md](SECURITY.md).

## 1. The game

### 1.1 The fantasy

You are the night-shift operator in a Nordic grid control room. One needle,
one job: keep the frequency at **50.00 Hz**. When generation is lower than
demand the grid's spinning machines slow down and the frequency falls; when it
is higher, it rises. Everything you do is a way of matching the two, second by
second, while the country sleeps, cooks, showers, watches Christmas cartoons,
and—later—while someone hacks your sensors.

### 1.2 The core loop: read, commit, correct

1. **Read** the *forecast lane* at the bottom of the screen. Upcoming events
   (dishwashers at 23:10, a cold front, a factory whistle, a planned outage)
   scroll towards the **NOW** line like notes in a rhythm game. The dashed
   curve is the net demand your plants must cover.
2. **Commit**: ramp slow plants (hydro) *before* the note arrives, and *arm*
   fast ones (battery, demand response) so they fire automatically the moment
   the needle crosses the trigger.
3. **Correct**: when the event hits, the automatic reserve (FCR) catches the
   fall but never restores 50.00 Hz—that is your job. Then *hand back*: return
   the battery to zero so it can recharge and take the next hit.

Each event is graded when it passes: **Perfect** (stayed in the green band),
**Good**, **Wobble** or **Shed** (customers were disconnected). Consecutive
good grades build a combo multiplier up to ×3.

### 1.3 The dial and the zones

| Zone   | Normal difficulty | What happens |
|--------|-------------------|--------------|
| Green  | 49.90–50.10 Hz    | points every second, combo safe, music calm |
| Yellow | 49.50–50.50 Hz    | the automatic reserve is straining; fewer points |
| Orange | 49.00–51.00 Hz    | alarms; above 50.5 Hz wind farms disconnect |
| Red    | beyond ±1 Hz      | sirens; below 48.8 Hz load is shed in 5 blocks of 6 % |
| Blackout | below 47.5 or above 52.5 Hz | generators trip: the level is lost |

The green band narrows with difficulty (±0.16 Hz on Super easy, ±0.08 on
Insane). A dashed **ghost needle** shows where the frequency will be in five
seconds (not on Insane). The **RoCoF arc** around the hub shows how fast the
frequency is changing; very fast changes trip protection relays.

**The hum** is the grid frequency × 4, synthesised live: when frequency falls
the hum goes flat; large deviations add a beating, detuned partner. In Year 2
the hum comes from the *true* frequency while the needle shows the (possibly
spoofed) sensors—so when the instruments lie, the hum does not.

### 1.4 Resources

Every tool is wrong for something.

| Resource | Good at | Catch |
|----------|---------|-------|
| Battery | Instant in both directions; below zero recharges | Empties in tens of seconds |
| Demand response | Households and industry pause loads | 2 s delay; goodwill drains, overuse makes people opt out |
| Interconnector | Import/export to neighbours, ~5 s to full | Neighbours may refuse; prices change |
| Gas turbine | Fast once running | 8 s to light, start fee, CO₂ |
| Hydro | Big, cheap, heavy | About a minute from empty to full |
| Pumped hydro | Soaks up surplus, releases it later | Slow and small |
| Nuclear | Runs flat out (fixed) | Cannot follow load; a trip removes 1,000+ MW |
| Wind / Solar | Free power | Weather decides; you can only curtail |
| Synthetic inertia | Inverters that act like spinning mass, slows falls | Costs money every second it is armed |
| Load shedding | Automatic last resort (UFLS) | Customers in the dark; heavy score penalty |

### 1.5 Events

* **Predictable** (on the lane, exact): TV breaks, sauna Saturday, rush hour,
  sunrise/sunset, the 15:00 Christmas cartoon.
* **Uncertain** (on the lane as a fuzzy band): wind fronts, cold snaps,
  solar under passing clouds.
* **Surprises** (not on the lane): line trips, a nuclear unit dropping, the
  interconnector refusing, a gas turbine failing to start.
* **Attacks** (Year 2): sensor spoofing, frozen sensor, smart-plug botnet,
  falsified setpoint (a plant reports one thing and does another), remote
  breaker opening, forecast poisoning (fake notes on the lane) and
  ransomware (a control panel is encrypted). Each has a counter in the
  **security panel**: distrust a sensor, block the botnet, switch to manual
  mode, cut remote access, distrust the forecast. Wrong counters are false
  alarms and cost money.

### 1.6 Campaign: 40 levels, 3 acts, 4 bosses

Levels are short (2–6 minutes) and introduce one idea each. A boss waits
at every tenth level and the **Black Swan** megaboss at level 40. A boss has
hit points: it is worn down by keeping the needle green and by clean event
hits and foiled attacks, and it hits back with scripted attacks. If it is
still alive when the shift ends, it escapes and the level is lost.

| # | Chapter | Level | Min | Security | Your plants |
|---|---------|-------|-----|----------|-------------|
| 1 | 1. First Shift | Hello, Needle | 2.0 |  | battery, gas |
| 2 | 1. First Shift | Night Owls | 2.5 |  | battery, gas |
| 3 | 1. First Shift | Sauna Saturday | 2.7 |  | battery, gas |
| 4 | 2. Monday Morning | Dawn Patrol | 3.0 |  | hydro, battery, gas |
| 5 | 2. Monday Morning | Coffee O'Clock | 3.0 |  | hydro, battery, gas |
| 6 | 2. Monday Morning | Factory Whistle | 3.0 |  | hydro, battery, gas |
| 7 | 2. Monday Morning | Rush Hour | 3.5 |  | hydro, battery, gas |
| 8 | 3. Cold Snap | Minus Thirty | 3.0 |  | hydro, battery, gas, import |
| 9 | 3. Cold Snap | Neighbours | 3.5 |  | hydro, battery, gas, import |
| 10 | 3. Cold Snap | The Kettle Kraken — **Kettle Kraken** | 4.0 |  | hydro, battery, gas, import |
| 11 | 4. Storm Season | Gale Warning | 3.0 |  | hydro, battery, gas, import |
| 12 | 4. Storm Season | Trees on the Line | 3.0 |  | hydro, battery, gas, import |
| 13 | 4. Storm Season | Cascade | 3.2 |  | hydro, battery, gas, import |
| 14 | 4. Storm Season | Nuclear Night | 3.0 |  | hydro, battery, gas, import |
| 15 | 5. Too Much Sun | Solar Noon | 3.0 |  | hydro, battery, gas, import, pumped, solar, wind |
| 16 | 5. Too Much Sun | Sunset Cliff | 3.0 |  | hydro, battery, gas, import, pumped, solar, wind |
| 17 | 5. Too Much Sun | Low Inertia | 3.0 |  | hydro, battery, gas, import, pumped, solar, wind |
| 18 | 6. Christmas Eve | Herring and Glögg | 3.0 |  | hydro, battery, gas, import, dr |
| 19 | 6. Christmas Eve | The Three O'Clock Cartoon | 3.3 |  | hydro, battery, gas, import, dr |
| 20 | 6. Christmas Eve | The Storm King — **Storm King** | 4.3 |  | hydro, battery, gas, import, dr |
| 21 | 7. Whispers | Liar on Line 4 | 3.0 | yes | hydro, battery, gas, import, dr |
| 22 | 7. Whispers | Frozen | 3.0 | yes | hydro, battery, gas, import, dr |
| 23 | 7. Whispers | Poisoned Forecast | 3.2 | yes | hydro, battery, gas, import, dr |
| 24 | 8. The Swarm | Smart Plugs | 3.0 | yes | hydro, battery, gas, import, dr, pumped |
| 25 | 8. The Swarm | Cold Swarm | 3.3 | yes | hydro, battery, gas, import, dr |
| 26 | 8. The Swarm | Phantom Plant | 3.2 | yes | hydro, battery, gas, import, dr |
| 27 | 9. Breach | Open Breakers | 3.2 | yes | hydro, battery, gas, import, dr |
| 28 | 9. Breach | Double Trouble | 3.3 | yes | hydro, battery, gas, import, dr |
| 29 | 9. Breach | Ransom Night | 3.2 | yes | hydro, battery, gas, import, dr |
| 30 | 9. Breach | NULLWAVE — **NULLWAVE** | 4.5 | yes | hydro, battery, gas, import, dr |
| 31 | 10. Spinning Down | Spinning Down | 3.0 |  | hydro, battery, gas, import, dr, synth, wind, solar |
| 32 | 10. Spinning Down | Battery Republic | 3.2 |  | hydro, battery, import, dr, synth, wind, solar, pumped |
| 33 | 10. Spinning Down | Heat Dome | 3.2 |  | hydro, battery, gas, import, dr, synth, solar |
| 34 | 10. Spinning Down | Dunkelflaute | 3.3 |  | hydro, battery, gas, import, dr, synth |
| 35 | 11. Extremes | Hydrogen Rush | 3.2 |  | hydro, battery, gas, import, dr, synth, wind, solar |
| 36 | 11. Extremes | Data Centre Valley | 3.2 | yes | hydro, battery, gas, import, dr, synth |
| 37 | 11. Extremes | Polar Vortex | 3.5 |  | hydro, battery, gas, import, dr, synth |
| 38 | 12. Black Swan | Island Life | 3.3 |  | hydro, battery, gas, import, dr, synth, wind |
| 39 | 12. Black Swan | Last Shift | 3.7 | yes | hydro, battery, gas, import, dr, synth |
| 40 | 12. Black Swan | THE BLACK SWAN — **BLACK SWAN** | 6.0 | yes | hydro, battery, gas, import, dr, synth, pumped |
The campaign is defined in Go (`internal/levels/campaign.go`) with a small
builder DSL and checked by tests: every level is feasible (enough capacity
for its worst moment), events are sorted and inside the shift, attacks only
appear on security levels, bosses only on levels 10/20/30/40. A headless bot
(`make simcheck`) plays every level with the real JavaScript simulation and
was used to balance budgets, boss hit points and difficulty multipliers.

### 1.7 Scoring and stars

* **Stability**: 10 points per second in green, 2 in yellow.
* **Event grades**: Perfect 250, Good 120, Wobble 40, × combo (up to ×3).
* **Foiled attacks** 500, **boss defeated** 4,000, **level cleared** 1,000,
  **each star** 500. Penalties for shed MWh and overspending.
* The level score is multiplied by the difficulty factor (Super easy ×0.5
  to Insane ×3).
* **Stars**: ★ keep the lights on (or defeat the boss), ★ stay green for the
  level's target share of the time, ★ stay under budget.
* A grade S–F and a frequency **trace** of the whole shift are shown in the
  debrief, with an *insight*: what would have saved the shift, or what went
  well.

### 1.8 Runs, lives and the top 10

A run starts at any unlocked level and continues level by level. A lost
level costs one of three **reserve credits** (lives, configurable) to retry.
When the run ends the total is submitted to the server's **top 10**, kept
per difficulty plus an *All* table.

### 1.9 Progression: XP, strength and stamina

Every level won gives:

* **XP** (more for higher difficulties, bosses and stars) → ten ranks from
  *Trainee* to *Legend of 50 Hz*.
* **Strength** +1 (+2 more for a boss, +1 for three stars): your plants ramp
  faster (soft-capped at +50 %).
* **Stamina** +1 (+2 for a boss, +1 for >80 % green): batteries hold more
  energy and demand-response goodwill lasts longer (soft-capped at +60 %).

Progress is stored in the browser (localStorage).

### 1.10 Difficulties

| Difficulty | Event size | Auto reserve | Speed | Green band | Score × |
|------------|-----------|--------------|-------|-----------|---------|
| Super easy | ×0.5  | ×2    | ×0.8  | ±0.16 Hz | 0.5 |
| Easy       | ×0.75 | ×1.5  | ×0.9  | ±0.13 Hz | 0.75 |
| Normal     | ×1    | ×1    | ×1    | ±0.10 Hz | 1 |
| Hard       | ×1.15 | ×0.85 | ×1    | ±0.10 Hz | 1.5 |
| Super hard | ×1.3  | ×0.7  | ×1.05 | ±0.09 Hz | 2 |
| Insane     | ×1.45 | ×0.55 | ×1.1  | ±0.08 Hz | 3 |

Harder levels also have less inertia (faster falls), slower ramps, more
surprise events (events can carry a minimum difficulty), stronger bosses,
tighter budgets, and Insane has no ghost needle.

### 1.11 Presentation

* **Visuals**: a single full-screen canvas renders the control room: a
  time-of-day sky (sun, moon, stars, aurora, weather particles, lightning)
  over a city skyline whose windows go dark when load is shed; the dial with
  spring-damped needle, zone bands, optional hatching patterns, RoCoF arc and
  ghost needle; resource cards with sliders, set-point and armed markers;
  the forecast lane; a balance bar, FCR meter, sensors and radio. Particles,
  pop-ups, flashes, screen shake, slow motion on big trips and a blackout
  fade. Menus are HTML/CSS over an animated attract scene.
* **Themes**: ten colour themes (Nordic, Aurora, Amber, Phosphor, Midnight,
  Sunset, Glacier, High contrast, Daylight, Colour-blind safe).
* **Audio**: everything is synthesised with WebAudio—no audio files. Each
  level has its own procedural soundtrack (style, tempo, key, scale and seed
  from the level data; ambient, chill, synthwave, techno, darksynth,
  industrial, future, boss styles); stems drop in and out with intensity and
  a dissonant pulse follows the tension. Some 40 sound effects and the hum.
* **Radio**: Berit, the senior operator, talks you through the first shifts;
  regions, the market and the security operations centre report events;
  bosses taunt.
* **Accessibility**: rebindable keys, full gamepad support, touch controls,
  zone patterns (never colour only), reduced motion, no screen shake,
  game speed 50–125 %, adjustable arm trigger, UI scale 70–160 %, high
  contrast and colour-blind themes.

## 2. Architecture

```
            ┌────────────────────── browser ──────────────────────┐
            │ index.html  css/style.css  (strict CSP, no inline)   │
            │ js/main.js ── game loop, run & profile, glue         │
            │   ├─ sim.js     deterministic grid simulation (20 Hz)│
            │   ├─ render.js  canvas renderer, layouts, effects    │
            │   ├─ icons.js   vector icons, weather, boss art      │
            │   ├─ audio.js   WebAudio synth: music, sfx, hum      │
            │   ├─ input.js   keyboard bindings, gamepad           │
            │   ├─ ui.js      DOM screens, spatial navigation      │
            │   ├─ store.js   settings + profile (localStorage)    │
            │   ├─ themes.js  colour themes                        │
            │   └─ arcade.js  arcade launcher bridge               │
            └───────────────▲────────────────────────▲─────────────┘
                 GET /api/levels, /api/config   GET/POST /api/scores
            ┌───────────────┴────────────────────────┴─────────────┐
            │ 50hz (Go, single static binary)                      │
            │  cmd/50hz         start-up, listeners, signals        │
            │  internal/config  defaults < JSON < env < flags       │
            │  internal/levels  campaign data + builder + tests     │
            │  internal/scores  top-10 tables, atomic JSON file     │
            │  internal/server  static files, API, headers, limits  │
            │  internal/sandbox Landlock, seccomp, caps, NNP        │
            │  web/             embedded client (go:embed)          │
            └──────────────────────────────────────────────────────┘
```

### 2.1 Server

* **One binary.** The web client is embedded with `go:embed`; there is no
  build step for the front end (vanilla ES modules, Canvas 2D, WebAudio) and
  no third-party JavaScript. Files are loaded into memory at start-up,
  gzip-precompressed and served with content-hash ETags. `-static-dir`
  serves them from disk for development.
* **Level data** is Go code compiled into the binary and served as one JSON
  document (`/api/levels`) with an ETag. The client runs the simulation; the
  server only needs the data to bound plausible scores.
* **Scores**: a small store keeps one top list per difficulty in
  `DATA_DIR/scores.json`, written atomically (temp file + rename, 0640).
  Submissions are validated: same-origin, JSON content type, size limit,
  unknown fields rejected, names cleaned, level/cleared/victory consistency,
  and the score must not exceed the theoretical maximum of the levels
  played at that difficulty. A per-client token bucket limits submissions.
* **HTTP hardening**: strict CSP (`default-src 'self'`, no inline script or
  style), `frame-ancestors` configurable, nosniff, no-referrer, COOP/CORP,
  Permissions-Policy, optional HSTS, only GET/HEAD/POST, timeouts and
  header/body limits, panic recovery.
* **TLS**: TLS 1.2+ with modern curves (incl. the X25519MLKEM768 hybrid),
  certificate hot reload on SIGHUP, optional HTTP→HTTPS redirect port that
  also serves ACME HTTP-01 challenges.
* **Start-up order**: parse config → open score store → open listeners →
  load certificates → **apply the sandbox** → serve. After the sandbox the
  process cannot open new files outside its data directory, bind other
  ports, connect anywhere or gain privileges.

### 2.2 Client

* **Simulation (`sim.js`)**: a fixed 20 Hz step. Frequency follows the swing
  equation `df/dt = f0·ΔP / (2·E)` where `E` is the kinetic energy of the
  synchronous machines online (nuclear, hydro, gas, plus synthetic inertia),
  with load damping, a first-order FCR droop response on the *measured*
  frequency, UFLS blocks, over-frequency wind disconnection and RoCoF relays.
  Each resource has ramp rates, delays, start-up sequences, energy limits,
  prices and CO₂. Randomness comes from a seeded generator, so a level plays
  the same way for the same inputs. The simulation emits messages
  (`sfx`, `grade`, `trip`, `radio`, `boss…`, `finished`) that the
  presentation layer turns into sound, effects and screens.
* **Loop (`main.js`)**: `requestAnimationFrame` drives an accumulator that
  steps the simulation at 20 Hz × game speed (× difficulty speed, × 3 in
  fast-forward during calm stretches, slowed during dramatic trips); the
  renderer draws every frame and interpolates the needle with a spring.
* **Renderer (`render.js`)**: two layouts—landscape (cards left, dial centre,
  panel right, lane bottom) and portrait (dial top, lane, buttons, cards in a
  grid)—scaled by a unit derived from the viewport, so phones, tablets and
  4K TVs all get a crisp, proportionate control room. Device pixel ratio is
  capped by the *quality* setting. Every interactive element registers a hit
  box for pointer input.
* **Input**: actions, not keys. Keyboard bindings are stored per action
  (two keys each) and rebindable; gamepads use the standard mapping with
  analog triggers for fine control; touch drags card sliders. Menus use
  spatial navigation, so arrows/D-pad move focus between buttons.

### 2.3 Arcade launcher integration

50 Hz works standalone and as a game of the
[arcade launcher](https://github.com/rom/arcadelauncher):

* The launcher starts the binary with
  `-listen {address} -port {port} -data-dir {data}`, checks `/healthz`, and
  reads the top lists from `/api/scores?difficulty=all` (`entries`, `name`,
  `score`, `date`, `difficulty`).
* The launcher's sandbox (Landlock, seccomp, read-only install directory)
  and the game's own sandbox stack; the game's sandbox soft-fails when a
  mechanism is already restricted by the launcher.
* The game detects that it runs in a frame or with the bridge script and
  then shows **Exit to arcade** on the title and pause screens; holding
  Esc for a second also returns. Exiting posts
  `{source: 'arcade-bridge', type: 'exit'}` to the launcher, which validates
  the origin. Score events are posted too, so the launcher can show them.
* The launcher proxies requests with the public `Host` header, so the
  game's same-origin check works; `-trust-proxy-headers` lets the rate limit
  see the player's address.
* `deploy/arcade/catalog-entry.json` is the catalog entry (keys, controls,
  high-score mapping, build/install recipe) and `deploy/arcade/50hz.jpg` the
  960×600 cover.

### 2.4 Source layout

| Path | Contents |
|------|----------|
| `cmd/50hz` | main program |
| `internal/config` | configuration (flags, env, JSON) and validation |
| `internal/levels` | game data: resources, difficulties, scoring, 40 levels |
| `internal/scores` | high-score store |
| `internal/server` | HTTP server, API, TLS |
| `internal/sandbox` | Linux self-sandboxing |
| `web/` | browser client (embedded) |
| `configs/50hz.json` | example configuration with every option |
| `deploy/` | systemd units, SELinux module, AppArmor profile, arcade entry |
| `scripts/` | certificates (self-signed, Let's Encrypt), installer |
| `tools/` | level dump, balance bot, cover renderer |
