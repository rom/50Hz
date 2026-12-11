# 50 Hz — usage

## 1. Quick start

```sh
make build              # CGO_ENABLED=0 static binary in bin/50hz
bin/50hz                # http://127.0.0.1:8050/
bin/50hz -listen 0.0.0.0 -port 9000   # on all interfaces, port 9000
```

Requirements: Go 1.24+ to build; any modern browser (Chrome, Edge, Firefox,
Safari; desktop, phone, tablet or TV) to play. No Node, no npm, no database.

## 2. Playing

| Action | Keyboard (default, rebindable) | Gamepad | Touch / mouse |
|--------|-------------------------------|---------|---------------|
| Select a plant | 1–9, ← → (A D) | D-pad ← →, LB/RB | tap a card |
| Raise / lower output | ↑ ↓ (W S), hold to ramp; Shift = big steps | D-pad ↑ ↓, right/left trigger (analog) | drag the card's slider, mouse wheel |
| Arm (fires when the needle crosses the trigger) | E (R) | X | ARM button |
| Fire everything armed | Space | A | FIRE button |
| Hand back (set to zero) | Z (Backspace) | B | HAND BACK |
| Full output | X | — | FULL |
| Security panel (Year 2) | Q (Tab) | Y | SECURITY |
| Fast-forward calm stretches | F | Back/Select | ▶▶ |
| Pause | Esc (P) | Start | ❚❚ |

In menus, arrows/D-pad move the focus, Enter/Space/A activate, Esc/B go back.
In the security panel, 1–5 toggle trust in a sensor, the arrows move the
selection and Space/Enter activates a countermeasure.

**Settings** (title screen or pause menu):

* *Controls*: rebind both keys of every action; reset to defaults.
* *Audio*: master, music, effects and hum volumes; music, effects, hum and
  radio chatter on/off.
* *Display*: ten colour themes, zone patterns (no colour-only information),
  interface size (70–160 %, for phones and TVs), rendering quality, screen
  shake, reduced motion, vibration, FPS counter.
* *Gameplay*: default difficulty, ghost needle, game speed (50–125 %), arm
  trigger distance, dramatic slow motion.
* *Data*: reset progress or settings (press twice to confirm).

Settings and progress (XP, strength, stamina, unlocked levels, best stars)
live in the browser's localStorage; high scores live on the server.

## 3. Configuration

Every option can be set, in increasing order of precedence, as

1. a built-in default,
2. a key in a JSON file given with `-config FILE` (or `FIFTYHZ_CONFIG`),
3. an environment variable `FIFTYHZ_<FLAG_NAME>` (e.g. `FIFTYHZ_PORT=9000`,
   `FIFTYHZ_DATA_DIR=/var/lib/50hz`),
4. a command-line flag.

Unknown JSON keys are rejected so typos do not go unnoticed.
`50hz -check-config` validates everything and exits; `50hz -version` prints
the version. `configs/50hz.json` lists every key.

### Network

| Flag | JSON | Default | Meaning |
|------|------|---------|---------|
| `-listen` | `listen` | `127.0.0.1` | address to listen on (`0.0.0.0` / `""` = all) |
| `-port` | `port` | `8050` | TCP port |
| `-tls-cert`, `-tls-key` | `tlsCert`, `tlsKey` | — | PEM files; both together enable HTTPS |
| `-http-redirect-port` | `httpRedirectPort` | `0` | with TLS: plain-HTTP port that redirects to HTTPS and serves ACME challenges |
| `-acme-webroot` | `acmeWebroot` | — | directory served at `/.well-known/acme-challenge/` |
| `-hsts` | `hsts` | `false` | send Strict-Transport-Security with TLS |
| `-trust-proxy-headers` | `trustProxyHeaders` | `false` | trust `X-Forwarded-For` from any peer |
| `-trusted-proxies` | `trustedProxies` | — | CIDRs whose `X-Forwarded-For` is trusted |
| `-frame-ancestors` | `frameAncestors` | `'self'` | who may embed the game (CSP) |
| `-public-url` | `publicURL` | — | public URL, for logs |
| `-read-timeout`, `-write-timeout`, `-idle-timeout` | … | 15s, 30s, 2m | HTTP timeouts |
| `-shutdown-grace` | `shutdownGrace` | `10s` | graceful shutdown time |
| `-max-header-bytes`, `-max-body-bytes` | … | 16384, 8192 | request limits |

### Game

| Flag | JSON | Default | Meaning |
|------|------|---------|---------|
| `-data-dir` | `dataDir` | `data` | where `scores.json` is kept |
| `-scores-per-table` | `scoresPerTable` | `10` | entries per top list |
| `-submits-per-minute` | `submitsPerMinute` | `6` | score submissions per client per minute |
| `-default-difficulty` | `defaultDifficulty` | `normal` | preselected for new players |
| `-default-theme` | `defaultTheme` | `nordic` | theme for new players |
| `-unlock-all-levels` | `unlockAllLevels` | `false` | all 40 levels selectable at once |
| `-lives` | `lives` | `3` | reserve credits per run (1–9) |
| `-title` | `title` | `50 Hz` | browser tab title |

### Operations

| Flag | JSON | Default | Meaning |
|------|------|---------|---------|
| `-log-level` | `logLevel` | `info` | debug, info, warn, error |
| `-log-format` | `logFormat` | `text` | text or json |
| `-static-dir` | `staticDir` | — | serve the client from disk (development) |
| `-sandbox` | `sandbox.enabled` | `true` | self-sandbox after start-up |
| `-sandbox-user`, `-sandbox-group` | `sandbox.user`, `sandbox.group` | — | drop root to this user |
| `-sandbox-no-new-privs` | `sandbox.noNewPrivs` | `true` | PR_SET_NO_NEW_PRIVS |
| `-sandbox-landlock` | `sandbox.landlock` | `true` | Landlock file system + TCP rules |
| `-sandbox-seccomp` | `sandbox.seccomp` | `true` | seccomp-bpf filter |
| `-sandbox-drop-caps` | `sandbox.dropCapabilities` | `true` | drop every capability |
| `-sandbox-strict` | `sandbox.strict` | `false` | refuse to start if a mechanism is unavailable |

### Signals

* `SIGHUP` — reload the TLS certificate and key (no dropped connections).
* `SIGINT`, `SIGTERM` — graceful shutdown.

## 4. HTTP API

| Method | Path | Description |
|--------|------|-------------|
| GET | `/healthz` | `ok` when ready |
| GET | `/api/config` | title, version, defaults, lives, themes |
| GET | `/api/levels` | resources, difficulties, scoring and all levels |
| GET | `/api/scores?difficulty=ID\|all` | `{difficulty, entries:[{name, score, difficulty, level, cleared, won, rank, date}]}` |
| POST | `/api/scores` | JSON `{name, score, difficulty, level, startLevel, cleared, won, rank}` → `{position, difficulty, entries}` |

POST requires `Content-Type: application/json` and a same-origin request;
implausible scores are rejected with 422, too many submissions with 429.

## 5. HTTPS

Self-signed (a local CA you can trust in your browser, reused on renewal):

```sh
scripts/gen-selfsigned.sh -o tls/50hz -n grid.lan -i 192.168.1.20
bin/50hz -listen 0.0.0.0 -port 8443 -tls-cert tls/50hz/fullchain.pem -tls-key tls/50hz/privkey.pem
```

Let's Encrypt (certbot or acme.sh; installs a renewal hook that reloads the
server):

```sh
sudo scripts/letsencrypt.sh -d grid.example.com -m you@example.com -w /var/www/50hz-acme
```

with `"httpRedirectPort": 80, "acmeWebroot": "/var/www/50hz-acme"` so the
running server answers the challenges itself. See [INSTALL.md](INSTALL.md)
for ports below 1024.

## 6. Behind a reverse proxy

Run 50 Hz on loopback and let nginx/Caddy terminate TLS; set
`-trusted-proxies 127.0.0.1/32` so rate limits see the player's address. The
proxy must pass the original `Host` header (the score API checks the
`Origin` against it).

## 7. In the arcade launcher

1. Add the content of `deploy/arcade/catalog-entry.json` to the `games`
   array of the launcher's `configs/arcade.json`.
2. Copy `deploy/arcade/50hz.jpg` to the launcher's `web/img/covers/`.
3. `scripts/build-games.sh` in the launcher clones this repository, runs
   `make build` and installs `bin/50hz` as the `50hz` command.

The launcher passes `-listen`, `-port` and `-data-dir`, monitors `/healthz`
and shows the top lists in its hall of fame. Inside the launcher the game
shows **Exit to arcade** on the title and pause screens, and a long Esc
press returns as well. With a gamepad the game reads the pad directly
(`nativeGamepad`).

## 8. Development

```sh
make dev       # serve web/ from disk: edit JS/CSS, reload the browser
make test      # go vet (Linux + macOS) and all Go tests
make simcheck DIFF=hard   # a bot plays all 40 levels headless
make cover     # re-render the arcade cover (needs Playwright)
```
