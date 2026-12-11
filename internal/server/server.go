// Package server is the HTTP side of 50 Hz: the embedded web client, the
// level data, the high-score API, security headers, rate limits and TLS.
package server

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io/fs"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"path"
	"strings"
	"sync/atomic"
	"time"

	"github.com/rom/50hz/internal/config"
	"github.com/rom/50hz/internal/levels"
	"github.com/rom/50hz/internal/scores"
)

// Version is set by main (from -ldflags).
var Version = "dev"

// Server holds the handlers.
type Server struct {
	cfg     *config.Config
	log     *slog.Logger
	store   *scores.Store
	static  map[string]*asset
	levels  []byte
	levelsE string
	limiter *limiter
	ready   atomic.Bool
}

type asset struct {
	body, gz []byte
	ctype    string
	etag     string
}

// New creates the server. webFS is the web client (embedded or on disk).
func New(cfg *config.Config, log *slog.Logger, store *scores.Store, webFS fs.FS) (*Server, error) {
	s := &Server{cfg: cfg, log: log, store: store, limiter: newLimiter(cfg.SubmitsPerMinute, time.Minute)}
	if err := s.loadStatic(webFS); err != nil {
		return nil, err
	}
	b, err := json.Marshal(levels.GetData())
	if err != nil {
		return nil, err
	}
	s.levels = b
	sum := sha256.Sum256(b)
	s.levelsE = `"` + hex.EncodeToString(sum[:8]) + `"`
	s.ready.Store(true)
	return s, nil
}

// loadStatic reads every file of the web client into memory, with a
// precompressed copy of text files and a content hash as ETag.
func (s *Server) loadStatic(webFS fs.FS) error {
	s.static = map[string]*asset{}
	return fs.WalkDir(webFS, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() || strings.HasSuffix(p, ".go") || strings.HasPrefix(path.Base(p), ".") {
			return nil
		}
		b, err := fs.ReadFile(webFS, p)
		if err != nil {
			return err
		}
		if p == "index.html" {
			b = bytes.ReplaceAll(b, []byte("{{TITLE}}"), []byte(htmlEscape(s.cfg.Title)))
		}
		ct := mime.TypeByExtension(path.Ext(p))
		switch path.Ext(p) {
		case ".js", ".mjs":
			ct = "text/javascript; charset=utf-8"
		case ".webmanifest":
			ct = "application/manifest+json"
		case ".woff2":
			ct = "font/woff2"
		case ".svg":
			ct = "image/svg+xml"
		}
		if ct == "" {
			ct = "application/octet-stream"
		}
		sum := sha256.Sum256(b)
		a := &asset{body: b, ctype: ct, etag: `"` + hex.EncodeToString(sum[:10]) + `"`}
		if strings.HasPrefix(ct, "text/") || strings.Contains(ct, "json") || strings.Contains(ct, "svg") {
			var buf bytes.Buffer
			zw, _ := gzip.NewWriterLevel(&buf, gzip.BestCompression)
			zw.Write(b)
			zw.Close()
			if buf.Len() < len(b) {
				a.gz = buf.Bytes()
			}
		}
		s.static["/"+p] = a
		return nil
	})
}

func htmlEscape(s string) string {
	r := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "'", "&#39;")
	return r.Replace(s)
}

// Handler returns the main HTTP handler.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", s.healthz)
	mux.HandleFunc("GET /api/levels", s.apiLevels)
	mux.HandleFunc("GET /api/config", s.apiConfig)
	mux.HandleFunc("GET /api/scores", s.apiScores)
	mux.HandleFunc("POST /api/scores", s.apiSubmit)
	if s.cfg.ACMEWebroot != "" {
		mux.Handle("GET /.well-known/acme-challenge/", s.acme())
	}
	mux.HandleFunc("GET /", s.serveStatic)
	return s.secure(mux)
}

func (s *Server) healthz(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	if !s.ready.Load() {
		http.Error(w, "starting", http.StatusServiceUnavailable)
		return
	}
	fmt.Fprintln(w, "ok")
}

func (s *Server) serveStatic(w http.ResponseWriter, r *http.Request) {
	p := r.URL.Path
	if p == "/" || p == "/index.html" {
		p = "/index.html"
	}
	a, ok := s.static[path.Clean(p)]
	if !ok {
		http.NotFound(w, r)
		return
	}
	h := w.Header()
	h.Set("Content-Type", a.ctype)
	h.Set("ETag", a.etag)
	h.Set("Vary", "Accept-Encoding")
	if strings.HasPrefix(p, "/fonts/") {
		h.Set("Cache-Control", "public, max-age=604800, immutable")
	} else {
		h.Set("Cache-Control", "no-cache")
	}
	if match := r.Header.Get("If-None-Match"); match != "" && match == a.etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	body := a.body
	if a.gz != nil && strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		h.Set("Content-Encoding", "gzip")
		body = a.gz
	}
	h.Set("Content-Length", fmt.Sprint(len(body)))
	if r.Method == http.MethodHead {
		return
	}
	w.Write(body)
}

func (s *Server) apiLevels(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Content-Type", "application/json")
	h.Set("Cache-Control", "no-cache")
	h.Set("ETag", s.levelsE)
	if r.Header.Get("If-None-Match") == s.levelsE {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Write(s.levels)
}

func (s *Server) apiConfig(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"title":             s.cfg.Title,
		"version":           Version,
		"defaultDifficulty": s.cfg.DefaultDifficulty,
		"defaultTheme":      s.cfg.DefaultTheme,
		"unlockAllLevels":   s.cfg.UnlockAllLevels,
		"lives":             s.cfg.Lives,
		"scoresPerTable":    s.cfg.ScoresPerTable,
		"themes":            config.Themes,
	})
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	enc := json.NewEncoder(w)
	enc.Encode(v)
}

func errJSON(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}

// secure adds the security headers to every response and limits methods.
func (s *Server) secure(next http.Handler) http.Handler {
	fa := strings.Join(s.cfg.FrameAncestors, " ")
	if fa == "" {
		fa = "'none'"
	}
	csp := strings.Join([]string{
		"default-src 'self'",
		"script-src 'self'",
		"style-src 'self'",
		"img-src 'self' data: blob:",
		"font-src 'self'",
		"connect-src 'self'",
		"media-src 'self' blob:",
		"worker-src 'self' blob:",
		"manifest-src 'self'",
		"object-src 'none'",
		"base-uri 'none'",
		"form-action 'self'",
		"frame-ancestors " + fa,
	}, "; ")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), gamepad=(self), fullscreen=(self)")
		if s.cfg.TLS() && s.cfg.HSTS {
			h.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		}
		if fa == "'self'" {
			h.Set("X-Frame-Options", "SAMEORIGIN")
		}
		switch r.Method {
		case http.MethodGet, http.MethodHead, http.MethodPost:
		default:
			h.Set("Allow", "GET, HEAD, POST")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		defer func() {
			if v := recover(); v != nil {
				s.log.Error("panic in handler", "path", r.URL.Path, "panic", v)
				http.Error(w, "internal error", http.StatusInternalServerError)
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// clientAddr returns the client address, honouring X-Forwarded-For only
// from trusted peers.
func (s *Server) clientAddr(r *http.Request) netip.Addr {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	peer, err := netip.ParseAddr(host)
	if err != nil {
		return netip.Addr{}
	}
	peer = peer.Unmap()
	if !s.cfg.Trusted(peer) {
		return peer
	}
	xff := r.Header.Values("X-Forwarded-For")
	var hops []string
	for _, v := range xff {
		for _, p := range strings.Split(v, ",") {
			if p = strings.TrimSpace(p); p != "" {
				hops = append(hops, p)
			}
		}
	}
	// Walk from the right: the first address that is not a trusted proxy
	// is the client.
	for i := len(hops) - 1; i >= 0; i-- {
		a, err := netip.ParseAddr(hops[i])
		if err != nil {
			break
		}
		a = a.Unmap()
		if i == 0 || !s.cfg.Trusted(a) || s.cfg.TrustProxyHeaders {
			return a
		}
	}
	return peer
}

// acme serves the ACME HTTP-01 challenge files.
func (s *Server) acme() http.Handler {
	fsrv := http.StripPrefix("/.well-known/acme-challenge/", http.FileServer(http.Dir(s.cfg.ACMEWebroot)))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/.well-known/acme-challenge/")
		if name == "" || strings.ContainsAny(name, "/\\") || strings.HasPrefix(name, ".") {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/plain")
		r2 := r.Clone(r.Context())
		r2.URL.Path = "/.well-known/acme-challenge/" + name
		fsrv.ServeHTTP(w, r2)
	})
}

// RedirectHandler is served on the plain HTTP port when TLS is on: ACME
// challenges, and a redirect to HTTPS for everything else.
func (s *Server) RedirectHandler() http.Handler {
	mux := http.NewServeMux()
	if s.cfg.ACMEWebroot != "" {
		mux.Handle("GET /.well-known/acme-challenge/", s.acme())
	}
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		host := r.Host
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		if host == "" || strings.ContainsAny(host, "/\\@") {
			http.Error(w, "bad host", http.StatusBadRequest)
			return
		}
		target := "https://" + host
		if s.cfg.Port != 443 {
			target += fmt.Sprintf(":%d", s.cfg.Port)
		}
		target += r.URL.RequestURI()
		http.Redirect(w, r, target, http.StatusMovedPermanently)
	})
	return mux
}

// TLSConfig returns a hardened TLS configuration using the reloader.
func TLSConfig(cr *CertReloader) *tls.Config {
	return &tls.Config{
		MinVersion:     tls.VersionTLS12,
		GetCertificate: cr.GetCertificate,
		CurvePreferences: []tls.CurveID{
			tls.X25519MLKEM768, tls.X25519, tls.CurveP256, tls.CurveP384,
		},
		CipherSuites: []uint16{
			tls.TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256, tls.TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256,
			tls.TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384, tls.TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384,
			tls.TLS_ECDHE_ECDSA_WITH_CHACHA20_POLY1305, tls.TLS_ECDHE_RSA_WITH_CHACHA20_POLY1305,
		},
	}
}
