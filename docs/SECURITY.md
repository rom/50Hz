# 50 Hz — security

50 Hz is a small public web application. It holds no accounts, no personal
data except the names players type into the top-10 list, and no secrets
except an optional TLS key. The hardening aims at two things: a bug in the
server must not become a foothold on the host, and the top-10 list must not
be trivially vandalised.

## 1. Layers

| Layer | Where | What it does |
|-------|-------|--------------|
| systemd | `deploy/systemd/50hz.service` | dedicated user, no capabilities, `NoNewPrivileges`, read-only OS (`ProtectSystem=strict`), private /tmp and /dev, no home directories, kernel tunables/modules/logs/clock protected, `MemoryDenyWriteExecute`, `RestrictNamespaces`, `RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX`, `SocketBindAllow` for the game port only, `NoExecPaths=/` except the binary, `SystemCallFilter=@system-service` minus privileged groups, memory/CPU/task limits |
| SELinux | `deploy/selinux/fiftyhz.*` | confined domain `fiftyhz_t`: bind its port and 80/443, read config and certificates, write only `/var/lib/50hz`; no exec, no outbound connections |
| AppArmor | `deploy/apparmor/usr.local.bin.50hz` | the same rules for Debian/Ubuntu/SUSE |
| Self-sandbox | `internal/sandbox` | applied by the process itself after its sockets are open: optional drop from root to a user, `PR_SET_NO_NEW_PRIVS`, **Landlock** (read-only: time zone data, certificates, ACME webroot; read-write: data directory; TCP: bind the own ports, connect nowhere), **capability drop** (all sets, bounding set cleared), **seccomp-bpf** deny-list (ptrace, mount, module loading, kexec, bpf, keyctl, io_uring, unshare/setns, execve, uid/gid changes, …) synchronised over all threads |
| HTTP | `internal/server` | strict CSP without inline script/style, `frame-ancestors`, `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, COOP/CORP, `Permissions-Policy`, HSTS (opt-in), only GET/HEAD/POST, header/body size limits, read/write/idle timeouts, panic recovery |
| API | `internal/server/api.go` | same-origin and JSON content type for POST (CSRF), strict JSON decoding, name sanitising (letters, digits, few punctuation; 16 characters), plausibility checks (level range, cleared count, victory only at level 40, score ≤ the theoretical maximum of the levels played at that difficulty), per-address token bucket |
| TLS | `internal/server/certs.go` | TLS 1.2+, modern AEAD ciphers and curves (incl. the post-quantum hybrid X25519MLKEM768), hot reload on SIGHUP, private key 0640 root:50hz |
| Client | `web/` | no third-party code or CDNs, no `eval`, no `innerHTML` (DOM built from text nodes), styling through CSSOM only so `style-src 'self'` holds |

Every self-sandbox mechanism soft-fails with a log line when the kernel or an
outer sandbox does not allow it (older kernels, containers, the arcade
launcher); `-sandbox-strict` turns that into a start-up error. Check what was
applied in the start-up log:

```
msg="landlock applied" abi=7 ro=[...] rw=[/var/lib/50hz] bind=[8050] connect=[]
msg="sandbox applied" noNewPrivs=true landlockABI=7 capsDropped=true seccomp=true
```

## 2. Checks

```sh
systemd-analyze security 50hz.service        # exposure score
ps -eZ | grep fiftyhz_t                      # SELinux domain
aa-status | grep 50hz                        # AppArmor
grep -E 'NoNewPrivs|Seccomp|Cap(Eff|Bnd)' /proc/$(pidof 50hz)/status
curl -sI https://grid.example.com/ | grep -i -E 'content-security|strict-transport'
```

## 3. Limits of the score validation

The game runs in the browser, so a determined player can submit any score
that passes the plausibility checks. The checks stop nonsense (negative,
astronomically high, inconsistent runs) and spam; they do not prove that a
run was played. The rate limit and the 16-character name filter keep the
list readable. Delete entries by editing `scores.json` while the service is
stopped.

## 4. Reporting

Please report security issues privately to the repository owner rather than
in a public issue.
