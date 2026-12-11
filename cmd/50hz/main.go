// Command 50hz is the 50 Hz game server: it serves the browser game, the
// level data and the top-10 lists.
package main

import (
	"context"
	"crypto/tls"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/rom/50hz/internal/config"
	"github.com/rom/50hz/internal/sandbox"
	"github.com/rom/50hz/internal/scores"
	"github.com/rom/50hz/internal/server"
	"github.com/rom/50hz/web"
)

var version = "dev"

func main() {
	os.Exit(run())
}

func run() int {
	cfg, err := config.Load(os.Args[1:], os.Getenv, os.Stderr)
	switch {
	case errors.Is(err, flag.ErrHelp):
		return 0
	case errors.Is(err, config.ErrVersion):
		fmt.Println("50hz", version)
		return 0
	case errors.Is(err, config.ErrCheckOnly):
		fmt.Printf("50hz: configuration ok (listen %s)\n", cfg.Addr())
		return 0
	case err != nil:
		fmt.Fprintln(os.Stderr, "50hz:", err)
		return 2
	}
	server.Version = version
	log := newLogger(cfg)
	slog.SetDefault(log)

	store, err := scores.Open(cfg.DataDir, cfg.ScoresPerTable, config.Difficulties)
	if err != nil {
		log.Error("opening the score store", "err", err)
		return 1
	}

	var webFS fs.FS = web.FS
	if cfg.StaticDir != "" {
		webFS = os.DirFS(cfg.StaticDir)
		log.Warn("serving the web client from disk (development mode)", "dir", cfg.StaticDir)
	}
	srv, err := server.New(cfg, log, store, webFS)
	if err != nil {
		log.Error("preparing the web client", "err", err)
		return 1
	}

	// Open every listener before the sandbox closes the door behind us.
	ln, err := net.Listen("tcp", cfg.Addr())
	if err != nil {
		log.Error("listen", "addr", cfg.Addr(), "err", err)
		return 1
	}
	var redirectLn net.Listener
	if cfg.HTTPRedirectPort != 0 {
		a := net.JoinHostPort(cfg.Listen, strconv.Itoa(cfg.HTTPRedirectPort))
		if redirectLn, err = net.Listen("tcp", a); err != nil {
			log.Error("listen", "addr", a, "err", err)
			return 1
		}
	}
	var certs *server.CertReloader
	if cfg.TLS() {
		if certs, err = server.NewCertReloader(cfg.TLSCert, cfg.TLSKey); err != nil {
			log.Error("TLS", "err", err)
			return 1
		}
	}

	if cfg.Sandbox.Enabled {
		ro := []string{"/etc/localtime", "/usr/share/zoneinfo"}
		if cfg.TLS() {
			ro = append(ro, cfg.TLSCert, cfg.TLSKey)
		}
		if cfg.ACMEWebroot != "" {
			ro = append(ro, cfg.ACMEWebroot)
		}
		if cfg.StaticDir != "" {
			ro = append(ro, cfg.StaticDir)
		}
		ports := []int{cfg.Port}
		if cfg.HTTPRedirectPort != 0 {
			ports = append(ports, cfg.HTTPRedirectPort)
		}
		rep, err := sandbox.Apply(sandbox.Options{
			User: cfg.Sandbox.User, Group: cfg.Sandbox.Group,
			NoNewPrivs: cfg.Sandbox.NoNewPrivs, Landlock: cfg.Sandbox.Landlock,
			Seccomp: cfg.Sandbox.Seccomp, DropCaps: cfg.Sandbox.DropCaps,
			ReadOnly: ro, ReadWrite: []string{cfg.DataDir},
			BindPorts: ports, Strict: cfg.Sandbox.Strict, Log: log,
		})
		if err != nil {
			log.Error("sandbox", "err", err)
			return 1
		}
		log.Info("sandbox applied", "userSwitched", rep.UserSwitched, "noNewPrivs", rep.NoNewPrivs,
			"landlockABI", rep.LandlockABI, "capsDropped", rep.CapsDropped, "seccomp", rep.Seccomp)
	} else {
		log.Warn("sandbox disabled")
	}

	hs := &http.Server{
		Handler:           srv.Handler(),
		ReadTimeout:       cfg.ReadTimeout.D(),
		ReadHeaderTimeout: 10 * time.Second,
		WriteTimeout:      cfg.WriteTimeout.D(),
		IdleTimeout:       cfg.IdleTimeout.D(),
		MaxHeaderBytes:    cfg.MaxHeaderBytes,
		ErrorLog:          slog.NewLogLogger(log.Handler(), slog.LevelWarn),
	}
	scheme := "http"
	if certs != nil {
		hs.TLSConfig = server.TLSConfig(certs)
		ln = tls.NewListener(ln, hs.TLSConfig)
		scheme = "https"
	}
	errc := make(chan error, 2)
	go func() { errc <- hs.Serve(ln) }()

	var rs *http.Server
	if redirectLn != nil {
		rs = &http.Server{Handler: srv.RedirectHandler(), ReadHeaderTimeout: 5 * time.Second,
			ReadTimeout: 10 * time.Second, WriteTimeout: 10 * time.Second, IdleTimeout: 30 * time.Second}
		go func() { errc <- rs.Serve(redirectLn) }()
	}
	log.Info("50 Hz is live", "url", fmt.Sprintf("%s://%s/", scheme, ln.Addr()), "version", version,
		"data", cfg.DataDir, "config", cfg.File)

	sig := make(chan os.Signal, 4)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM, syscall.SIGHUP)
	for {
		select {
		case err := <-errc:
			if err != nil && !errors.Is(err, http.ErrServerClosed) {
				log.Error("server stopped", "err", err)
				return 1
			}
		case s := <-sig:
			if s == syscall.SIGHUP {
				if certs != nil {
					if err := certs.Reload(); err != nil {
						log.Error("certificate reload failed; keeping the old one", "err", err)
					} else {
						log.Info("TLS certificate reloaded")
					}
				}
				continue
			}
			log.Info("shutting down", "signal", s.String())
			ctx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownGrace.D())
			defer cancel()
			if rs != nil {
				rs.Shutdown(ctx)
			}
			if err := hs.Shutdown(ctx); err != nil {
				log.Warn("shutdown", "err", err)
			}
			return 0
		}
	}
}

func newLogger(cfg *config.Config) *slog.Logger {
	var lvl slog.Level
	lvl.UnmarshalText([]byte(cfg.LogLevel))
	opts := &slog.HandlerOptions{Level: lvl}
	if cfg.LogFormat == "json" {
		return slog.New(slog.NewJSONHandler(os.Stderr, opts))
	}
	return slog.New(slog.NewTextHandler(os.Stderr, opts))
}
