# 50 Hz

An original game. Master the electric grid. Control the energy system.

![50 Hz](web/img/cover.jpg)

You run a Nordic power grid in real time. One needle, one job: keep the
frequency at **50.00 Hz**. Read the forecast lane like a rhythm game, ramp
slow hydro before the spike, arm fast batteries for the hit, hand back, and
survive storms, Christmas Eve, low-inertia summers, hackers who spoof your
sensors and four bosses, ending with the Black Swan.

* **40 levels** in 12 chapters and 3 acts; a boss every 10 levels and a
  megaboss at level 40
* **6 difficulties**: super easy, easy, normal, hard, super hard, insane
* **XP, strength and stamina** grow with every level you win; ten ranks
* **Top 10** per difficulty on the server
* Hand-drawn canvas visuals, a living city skyline, weather, aurora,
  particles; **10 colour themes**
* A procedural soundtrack for **every level**, ~40 synthesised sound
  effects, and the hum of the grid itself
* Keyboard (fully rebindable), **gamepad** and **touch**; responsive from
  phones to **4K TVs**
* **English and Swedish**: follows the browser, or pick a flag in the top right
  corner
* A single static Go binary with the web client embedded; configure
  everything by flags, environment or a JSON file
* Hardened for Linux: Landlock, seccomp, capabilities, no_new_privs,
  systemd sandboxing, SELinux module and AppArmor profile
* Self-signed and Let's Encrypt certificate scripts
* Works standalone and inside the
  [arcade launcher](https://github.com/rom/arcadelauncher)

## Quick start

```sh
make build
bin/50hz -listen 0.0.0.0 -port 8050
```

Then open <http://localhost:8050/>.

## Documentation

* [docs/USAGE.md](docs/USAGE.md) — playing, configuration, API, HTTPS, arcade launcher
* [docs/INSTALL.md](docs/INSTALL.md) — building, installing as a hardened service, certificates
* [docs/DESIGN.md](docs/DESIGN.md) — game design and software architecture
* [docs/SECURITY.md](docs/SECURITY.md) — the hardening layers

## Licence

GPL-3.0, see [LICENSE](LICENSE). Fonts: Orbitron and Inter under the SIL Open
Font Licence (`web/fonts/`).
