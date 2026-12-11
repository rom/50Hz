// Package config loads the 50 Hz server configuration.
//
// Sources, from lowest to highest precedence:
//
//  1. built-in defaults (Default)
//  2. a JSON configuration file (-config / FIFTYHZ_CONFIG)
//  3. environment variables (FIFTYHZ_PORT, FIFTYHZ_DATA_DIR, ...)
//  4. command line flags
//
// Every option has the same name in all three places: the flag "-data-dir"
// is "dataDir" in the JSON file and FIFTYHZ_DATA_DIR in the environment.
package config

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/netip"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// EnvPrefix is the prefix of every environment variable.
const EnvPrefix = "FIFTYHZ_"

// Difficulties are the valid difficulty ids, easiest first.
var Difficulties = []string{"super-easy", "easy", "normal", "hard", "super-hard", "insane"}

// Duration is a time.Duration that reads "30s" style strings in JSON.
type Duration time.Duration

// UnmarshalJSON accepts "1m30s" strings or plain seconds.
func (d *Duration) UnmarshalJSON(b []byte) error {
	var s string
	if err := json.Unmarshal(b, &s); err == nil {
		v, err := time.ParseDuration(s)
		if err != nil {
			return err
		}
		*d = Duration(v)
		return nil
	}
	var n float64
	if err := json.Unmarshal(b, &n); err != nil {
		return fmt.Errorf("duration must be a string like \"30s\" or a number of seconds")
	}
	*d = Duration(n * float64(time.Second))
	return nil
}

// MarshalJSON writes the duration as a string.
func (d Duration) MarshalJSON() ([]byte, error) { return json.Marshal(time.Duration(d).String()) }

// D returns the time.Duration.
func (d Duration) D() time.Duration { return time.Duration(d) }

// Sandbox selects the Linux confinement applied after start-up.
type Sandbox struct {
	Enabled    bool   `json:"enabled"`
	User       string `json:"user"`
	Group      string `json:"group"`
	NoNewPrivs bool   `json:"noNewPrivs"`
	Landlock   bool   `json:"landlock"`
	Seccomp    bool   `json:"seccomp"`
	DropCaps   bool   `json:"dropCapabilities"`
	Strict     bool   `json:"strict"`
}

// Config is the complete server configuration.
type Config struct {
	// Network
	Listen            string   `json:"listen"`
	Port              int      `json:"port"`
	TLSCert           string   `json:"tlsCert"`
	TLSKey            string   `json:"tlsKey"`
	HTTPRedirectPort  int      `json:"httpRedirectPort"`
	ACMEWebroot       string   `json:"acmeWebroot"`
	HSTS              bool     `json:"hsts"`
	TrustProxyHeaders bool     `json:"trustProxyHeaders"`
	TrustedProxies    []string `json:"trustedProxies"`
	FrameAncestors    []string `json:"frameAncestors"`
	PublicURL         string   `json:"publicURL"`

	// Timeouts and limits
	ReadTimeout    Duration `json:"readTimeout"`
	WriteTimeout   Duration `json:"writeTimeout"`
	IdleTimeout    Duration `json:"idleTimeout"`
	ShutdownGrace  Duration `json:"shutdownGrace"`
	MaxHeaderBytes int      `json:"maxHeaderBytes"`
	MaxBodyBytes   int64    `json:"maxBodyBytes"`

	// Storage and game
	DataDir           string `json:"dataDir"`
	ScoresPerTable    int    `json:"scoresPerTable"`
	SubmitsPerMinute  int    `json:"submitsPerMinute"`
	DefaultDifficulty string `json:"defaultDifficulty"`
	DefaultTheme      string `json:"defaultTheme"`
	UnlockAllLevels   bool   `json:"unlockAllLevels"`
	Lives             int    `json:"lives"`
	Title             string `json:"title"`

	// Operations
	LogLevel  string  `json:"logLevel"`
	LogFormat string  `json:"logFormat"`
	StaticDir string  `json:"staticDir"`
	Sandbox   Sandbox `json:"sandbox"`

	// trusted is TrustedProxies parsed.
	trusted []netip.Prefix
	// File is the configuration file that was loaded ("" = none).
	File string `json:"-"`
}

// Default returns the built-in defaults.
func Default() Config {
	return Config{
		Listen:            "127.0.0.1",
		Port:              8050,
		ACMEWebroot:       "",
		FrameAncestors:    []string{"'self'"},
		ReadTimeout:       Duration(15 * time.Second),
		WriteTimeout:      Duration(30 * time.Second),
		IdleTimeout:       Duration(120 * time.Second),
		ShutdownGrace:     Duration(10 * time.Second),
		MaxHeaderBytes:    16 << 10,
		MaxBodyBytes:      8 << 10,
		DataDir:           "data",
		ScoresPerTable:    10,
		SubmitsPerMinute:  6,
		DefaultDifficulty: "normal",
		DefaultTheme:      "nordic",
		Lives:             3,
		Title:             "50 Hz",
		LogLevel:          "info",
		LogFormat:         "text",
		Sandbox: Sandbox{
			Enabled:    true,
			NoNewPrivs: true,
			Landlock:   true,
			Seccomp:    true,
			DropCaps:   true,
		},
	}
}

// option describes one setting for flags and the environment.
type option struct {
	name, help string
	ptr        any
}

func (c *Config) options() []option {
	return []option{
		{"listen", "address to listen on (\"\" or 0.0.0.0 = all interfaces)", &c.Listen},
		{"port", "TCP port of the game server", &c.Port},
		{"tls-cert", "TLS certificate file (PEM); enables HTTPS together with -tls-key", &c.TLSCert},
		{"tls-key", "TLS private key file (PEM)", &c.TLSKey},
		{"http-redirect-port", "with TLS: also listen on this port, redirect to HTTPS and serve ACME challenges (0 = off)", &c.HTTPRedirectPort},
		{"acme-webroot", "directory served at /.well-known/acme-challenge/ (for Let's Encrypt webroot mode)", &c.ACMEWebroot},
		{"hsts", "send Strict-Transport-Security when TLS is on", &c.HSTS},
		{"trust-proxy-headers", "trust X-Forwarded-For from any peer (behind a reverse proxy or the arcade launcher)", &c.TrustProxyHeaders},
		{"trusted-proxies", "comma separated CIDRs whose X-Forwarded-For is trusted", &c.TrustedProxies},
		{"frame-ancestors", "comma separated CSP frame-ancestors (who may embed the game)", &c.FrameAncestors},
		{"public-url", "public base URL, used in logs only", &c.PublicURL},
		{"read-timeout", "HTTP read timeout", &c.ReadTimeout},
		{"write-timeout", "HTTP write timeout", &c.WriteTimeout},
		{"idle-timeout", "HTTP keep-alive idle timeout", &c.IdleTimeout},
		{"shutdown-grace", "time allowed for a graceful shutdown", &c.ShutdownGrace},
		{"max-header-bytes", "maximum size of request headers", &c.MaxHeaderBytes},
		{"max-body-bytes", "maximum size of a request body", &c.MaxBodyBytes},
		{"data-dir", "directory for the high-score file", &c.DataDir},
		{"scores-per-table", "entries kept per high-score table", &c.ScoresPerTable},
		{"submits-per-minute", "score submissions allowed per client address per minute", &c.SubmitsPerMinute},
		{"default-difficulty", "difficulty preselected for new players: " + strings.Join(Difficulties, ", "), &c.DefaultDifficulty},
		{"default-theme", "colour theme for new players", &c.DefaultTheme},
		{"unlock-all-levels", "make all 40 levels selectable from the start", &c.UnlockAllLevels},
		{"lives", "grid reserve credits (lives) per run, 1-9", &c.Lives},
		{"title", "title shown in the browser tab", &c.Title},
		{"log-level", "debug, info, warn or error", &c.LogLevel},
		{"log-format", "text or json", &c.LogFormat},
		{"static-dir", "serve the web client from this directory instead of the embedded copy (development)", &c.StaticDir},
		{"sandbox", "apply the Linux sandbox after start-up", &c.Sandbox.Enabled},
		{"sandbox-user", "user to switch to when started as root", &c.Sandbox.User},
		{"sandbox-group", "group to switch to when started as root", &c.Sandbox.Group},
		{"sandbox-no-new-privs", "set PR_SET_NO_NEW_PRIVS", &c.Sandbox.NoNewPrivs},
		{"sandbox-landlock", "restrict file system and network access with Landlock", &c.Sandbox.Landlock},
		{"sandbox-seccomp", "install the seccomp system call filter", &c.Sandbox.Seccomp},
		{"sandbox-drop-caps", "drop all Linux capabilities", &c.Sandbox.DropCaps},
		{"sandbox-strict", "refuse to start when a sandbox mechanism is unavailable", &c.Sandbox.Strict},
	}
}

// EnvName returns the environment variable of a flag name.
func EnvName(flagName string) string {
	return EnvPrefix + strings.ToUpper(strings.ReplaceAll(flagName, "-", "_"))
}

// Load builds the configuration from args (without the program name), the
// environment (getenv) and the configuration file named by -config or
// FIFTYHZ_CONFIG. It returns flag.ErrHelp for -h.
func Load(args []string, getenv func(string) string, out io.Writer) (*Config, error) {
	if getenv == nil {
		getenv = os.Getenv
	}
	// First pass: find the configuration file.
	file := getenv(EnvPrefix + "CONFIG")
	for i, a := range args {
		a = strings.TrimLeft(a, "-")
		if strings.HasPrefix(a, "config=") {
			file = strings.TrimPrefix(a, "config=")
		} else if a == "config" && i+1 < len(args) {
			file = args[i+1]
		}
	}

	c := Default()
	if file != "" {
		if err := c.loadFile(file); err != nil {
			return nil, err
		}
		c.File = file
	}

	// Environment.
	for _, o := range c.options() {
		if v, ok := lookup(getenv, EnvName(o.name)); ok {
			if err := setValue(o.ptr, v); err != nil {
				return nil, fmt.Errorf("%s: %w", EnvName(o.name), err)
			}
		}
	}

	// Flags.
	fs := flag.NewFlagSet("50hz", flag.ContinueOnError)
	fs.SetOutput(out)
	fs.String("config", file, "JSON configuration file")
	version := fs.Bool("version", false, "print the version and exit")
	check := fs.Bool("check-config", false, "validate the configuration and exit")
	for _, o := range c.options() {
		fs.Var(&flagValue{ptr: o.ptr}, o.name, o.help)
	}
	fs.Usage = func() {
		fmt.Fprintf(out, "50 Hz: keep the grid in balance.\n\nUsage: 50hz [flags]\n\n")
		fmt.Fprintf(out, "Every flag can also be set in the JSON file given with -config, and as an\nenvironment variable such as %s for -data-dir.\n\nFlags:\n", EnvName("data-dir"))
		fs.PrintDefaults()
	}
	if err := fs.Parse(args); err != nil {
		return nil, err
	}
	if fs.NArg() > 0 {
		return nil, fmt.Errorf("unexpected argument %q", fs.Arg(0))
	}
	if *version {
		return nil, ErrVersion
	}
	if err := c.Validate(); err != nil {
		return nil, err
	}
	if *check {
		return &c, ErrCheckOnly
	}
	return &c, nil
}

// ErrCheckOnly is returned (with a valid configuration) for -check-config.
var ErrCheckOnly = errors.New("configuration checked")

// ErrVersion is returned by Load for -version.
var ErrVersion = errors.New("version requested")

func lookup(getenv func(string) string, k string) (string, bool) {
	v := getenv(k)
	return v, v != ""
}

func (c *Config) loadFile(path string) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("reading configuration: %w", err)
	}
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(c); err != nil {
		return fmt.Errorf("configuration %s: %w", path, err)
	}
	if dec.More() {
		return fmt.Errorf("configuration %s: trailing data", path)
	}
	return nil
}

// Validate checks the configuration and normalises it.
func (c *Config) Validate() error {
	var errs []error
	bad := func(f string, a ...any) { errs = append(errs, fmt.Errorf(f, a...)) }

	if c.Port < 1 || c.Port > 65535 {
		bad("port %d out of range 1-65535", c.Port)
	}
	if c.Listen != "" && net.ParseIP(c.Listen) == nil && c.Listen != "localhost" {
		bad("listen must be an IP address, \"localhost\" or empty, not %q", c.Listen)
	}
	if (c.TLSCert == "") != (c.TLSKey == "") {
		bad("tls-cert and tls-key must be given together")
	}
	if c.HTTPRedirectPort != 0 {
		if c.HTTPRedirectPort < 1 || c.HTTPRedirectPort > 65535 || c.HTTPRedirectPort == c.Port {
			bad("http-redirect-port %d invalid", c.HTTPRedirectPort)
		}
		if c.TLSCert == "" {
			bad("http-redirect-port needs TLS (tls-cert and tls-key)")
		}
	}
	if c.DataDir == "" {
		bad("data-dir must not be empty")
	}
	if c.ScoresPerTable < 1 || c.ScoresPerTable > 100 {
		bad("scores-per-table must be 1-100")
	}
	if c.SubmitsPerMinute < 1 || c.SubmitsPerMinute > 600 {
		bad("submits-per-minute must be 1-600")
	}
	if c.Lives < 1 || c.Lives > 9 {
		bad("lives must be 1-9")
	}
	if !validDifficulty(c.DefaultDifficulty) {
		bad("default-difficulty %q unknown (valid: %s)", c.DefaultDifficulty, strings.Join(Difficulties, ", "))
	}
	if !validTheme(c.DefaultTheme) {
		bad("default-theme %q unknown (valid: %s)", c.DefaultTheme, strings.Join(Themes, ", "))
	}
	if c.MaxHeaderBytes < 1024 {
		bad("max-header-bytes must be at least 1024")
	}
	if c.MaxBodyBytes < 512 || c.MaxBodyBytes > 1<<20 {
		bad("max-body-bytes must be 512 to 1048576")
	}
	for _, d := range []struct {
		n string
		v Duration
	}{{"read-timeout", c.ReadTimeout}, {"write-timeout", c.WriteTimeout}, {"idle-timeout", c.IdleTimeout}, {"shutdown-grace", c.ShutdownGrace}} {
		if d.v.D() <= 0 || d.v.D() > time.Hour {
			bad("%s must be between 0 and 1h", d.n)
		}
	}
	switch c.LogLevel {
	case "debug", "info", "warn", "error":
	default:
		bad("log-level %q unknown", c.LogLevel)
	}
	switch c.LogFormat {
	case "text", "json":
	default:
		bad("log-format %q unknown", c.LogFormat)
	}
	c.trusted = nil
	for _, p := range c.TrustedProxies {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		if !strings.Contains(p, "/") {
			if a, err := netip.ParseAddr(p); err == nil {
				c.trusted = append(c.trusted, netip.PrefixFrom(a, a.BitLen()))
				continue
			}
		}
		pr, err := netip.ParsePrefix(p)
		if err != nil {
			bad("trusted-proxies: %q is not a CIDR", p)
			continue
		}
		c.trusted = append(c.trusted, pr.Masked())
	}
	for _, a := range c.FrameAncestors {
		if strings.ContainsAny(a, ";,\r\n") {
			bad("frame-ancestors entry %q contains a forbidden character", a)
		}
	}
	if c.StaticDir != "" {
		if st, err := os.Stat(c.StaticDir); err != nil || !st.IsDir() {
			bad("static-dir %q is not a directory", c.StaticDir)
		}
	}
	if abs, err := filepath.Abs(c.DataDir); err == nil {
		c.DataDir = abs
	}
	return errors.Join(errs...)
}

// Trusted reports whether a peer address may set X-Forwarded-For.
func (c *Config) Trusted(addr netip.Addr) bool {
	if c.TrustProxyHeaders {
		return true
	}
	for _, p := range c.trusted {
		if p.Contains(addr.Unmap()) {
			return true
		}
	}
	return false
}

// TLS reports whether HTTPS is configured.
func (c *Config) TLS() bool { return c.TLSCert != "" }

// Addr is the listen address of the main server.
func (c *Config) Addr() string { return net.JoinHostPort(c.Listen, strconv.Itoa(c.Port)) }

// Themes are the colour themes the client offers.
var Themes = []string{"nordic", "aurora", "amber", "phosphor", "midnight", "sunset", "glacier", "contrast", "daylight", "colorblind"}

func validTheme(t string) bool {
	for _, x := range Themes {
		if x == t {
			return true
		}
	}
	return false
}

func validDifficulty(d string) bool {
	for _, x := range Difficulties {
		if x == d {
			return true
		}
	}
	return false
}

// DifficultyIndex returns the index of d in Difficulties, or -1.
func DifficultyIndex(d string) int {
	for i, x := range Difficulties {
		if x == d {
			return i
		}
	}
	return -1
}

// flagValue adapts typed fields to flag.Value.
type flagValue struct{ ptr any }

func (f *flagValue) String() string {
	if f.ptr == nil {
		return ""
	}
	switch p := f.ptr.(type) {
	case *string:
		return *p
	case *int:
		return strconv.Itoa(*p)
	case *int64:
		return strconv.FormatInt(*p, 10)
	case *bool:
		return strconv.FormatBool(*p)
	case *Duration:
		return p.D().String()
	case *[]string:
		return strings.Join(*p, ",")
	}
	return ""
}

func (f *flagValue) Set(s string) error { return setValue(f.ptr, s) }

// IsBoolFlag lets "-hsts" work without "=true".
func (f *flagValue) IsBoolFlag() bool { _, ok := f.ptr.(*bool); return ok }

func setValue(ptr any, s string) error {
	switch p := ptr.(type) {
	case *string:
		*p = s
	case *int:
		v, err := strconv.Atoi(strings.TrimSpace(s))
		if err != nil {
			return fmt.Errorf("%q is not an integer", s)
		}
		*p = v
	case *int64:
		v, err := strconv.ParseInt(strings.TrimSpace(s), 10, 64)
		if err != nil {
			return fmt.Errorf("%q is not an integer", s)
		}
		*p = v
	case *bool:
		v, err := strconv.ParseBool(strings.TrimSpace(s))
		if err != nil {
			return fmt.Errorf("%q is not a boolean", s)
		}
		*p = v
	case *Duration:
		v, err := time.ParseDuration(strings.TrimSpace(s))
		if err != nil {
			return fmt.Errorf("%q is not a duration", s)
		}
		*p = Duration(v)
	case *[]string:
		var out []string
		for _, x := range strings.Split(s, ",") {
			if x = strings.TrimSpace(x); x != "" {
				out = append(out, x)
			}
		}
		*p = out
	default:
		return fmt.Errorf("unsupported option type %T", ptr)
	}
	return nil
}
