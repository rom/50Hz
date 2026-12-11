# 50 Hz — installation

## 1. Build

```sh
git clone https://github.com/rom/50Hz.git && cd 50Hz
make build                 # bin/50hz, static, CGO_ENABLED=0
make test                  # optional
```

Cross-compile with the usual Go variables, e.g.
`GOOS=linux GOARCH=arm64 make build` for a Raspberry Pi. The binary embeds the
whole web client; copying it alone is enough.

## 2. Try it

```sh
bin/50hz -listen 0.0.0.0 -port 8050 -data-dir ./data
```

Open `http://<host>:8050/` on a computer, phone, tablet or TV browser.
Add it to the home screen on a phone for a full-screen app (web manifest).

## 3. Install as a hardened service (Linux, systemd)

```sh
make build
sudo scripts/install.sh            # sudo scripts/install.sh --uninstall to remove
```

The installer

* creates the system user `50hz`,
* installs `/usr/local/bin/50hz` (root owned) and the docs in
  `/usr/local/share/doc/50hz`,
* creates `/etc/50hz/config.json` from `configs/50hz.json` with
  `dataDir=/var/lib/50hz`, `/etc/50hz/tls` (root:50hz 0750) and
  `/var/lib/50hz` (50hz 0700),
* validates the configuration as the service user,
* installs `50hz.service` and the certificate-watch units,
* loads the SELinux module when SELinux is enabled and the policy
  development files are installed, otherwise the AppArmor profile when
  AppArmor is enabled,
* enables and starts the service.

Then:

```sh
sudoedit /etc/50hz/config.json
sudo systemctl restart 50hz
journalctl -u 50hz -f
systemd-analyze security 50hz.service
```

### Changing the port

Change `port` in `/etc/50hz/config.json` **and** the `SocketBindAllow=` line
in `/etc/systemd/system/50hz.service` (the unit only permits binding the
configured ports), then `systemctl daemon-reload && systemctl restart 50hz`.
With SELinux, label the new port: `sudo deploy/selinux/build.sh 9000`.

### Ports 80 and 443

Either put a reverse proxy in front (recommended for shared hosts), or let
50 Hz bind them itself: in `50hz.service` swap the capability lines to
`CapabilityBoundingSet=CAP_NET_BIND_SERVICE` /
`AmbientCapabilities=CAP_NET_BIND_SERVICE` and set `PrivateUsers=no`. The
server drops the capability immediately after binding.

## 4. TLS certificates

### Self-signed

```sh
sudo scripts/gen-selfsigned.sh -o /etc/50hz/tls -n grid.lan -i 192.168.1.20
```

creates a local CA (`ca.pem`, import it into your browsers/OS to avoid
warnings), `fullchain.pem` and `privkey.pem`. Re-running reuses the CA.
Configure:

```json
"listen": "0.0.0.0", "port": 8443,
"tlsCert": "/etc/50hz/tls/fullchain.pem", "tlsKey": "/etc/50hz/tls/privkey.pem"
```

### Let's Encrypt

```sh
sudo install -d /var/www/50hz-acme
# config: "port": 443, "httpRedirectPort": 80, "acmeWebroot": "/var/www/50hz-acme", "hsts": true
sudo scripts/letsencrypt.sh -d grid.example.com -m you@example.com -w /var/www/50hz-acme
sudo systemctl enable --now 50hz-certs-reload.path
```

Without `-w` certbot's standalone mode is used (port 80 must be free); with
`-p dns-<provider>` the DNS-01 challenge. Renewals are installed by a deploy
hook which reloads 50 Hz with SIGHUP—players stay connected. The
`50hz-certs-reload.path` unit also reloads on any change of the certificate
file.

## 5. Arcade launcher

See [USAGE.md §7](USAGE.md#7-in-the-arcade-launcher). In short: merge
`deploy/arcade/catalog-entry.json` into the launcher's catalog and copy
`deploy/arcade/50hz.jpg` into its covers directory; the launcher builds,
starts, sandboxes and stops the game itself.

## 6. Containers

The binary is static, so a minimal image is enough:

```Dockerfile
FROM golang:1.24 AS build
WORKDIR /src
COPY . .
RUN make build

FROM gcr.io/distroless/static:nonroot
COPY --from=build /src/bin/50hz /50hz
EXPOSE 8050
ENTRYPOINT ["/50hz", "-listen", "0.0.0.0", "-data-dir", "/data"]
```

Run with `--read-only --cap-drop=ALL --security-opt no-new-privileges -v
50hz-data:/data`. The built-in sandbox soft-fails where the container
runtime already restricts a mechanism.
