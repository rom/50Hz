package config

import (
	"io"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func TestDefaults(t *testing.T) {
	c, err := Load(nil, env(nil), io.Discard)
	if err != nil {
		t.Fatal(err)
	}
	if c.Port != 8050 || c.Listen != "127.0.0.1" || c.DefaultDifficulty != "normal" || !c.Sandbox.Enabled {
		t.Fatalf("unexpected defaults: %+v", c)
	}
}

func TestPrecedence(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "c.json")
	os.WriteFile(file, []byte(`{"port": 9000, "listen": "0.0.0.0", "readTimeout": "5s", "sandbox": {"enabled": false}, "lives": 5}`), 0o600)

	c, err := Load([]string{"-config", file, "-port", "9100"}, env(map[string]string{"FIFTYHZ_PORT": "9050", "FIFTYHZ_LIVES": "4"}), io.Discard)
	if err != nil {
		t.Fatal(err)
	}
	if c.Port != 9100 {
		t.Errorf("flag must win, port=%d", c.Port)
	}
	if c.Lives != 4 {
		t.Errorf("env must beat file, lives=%d", c.Lives)
	}
	if c.Listen != "0.0.0.0" || c.ReadTimeout.D() != 5*time.Second || c.Sandbox.Enabled {
		t.Errorf("file values not applied: %+v", c)
	}
	if c.File != file {
		t.Errorf("file not recorded")
	}

	c, err = Load(nil, env(map[string]string{"FIFTYHZ_CONFIG": file}), io.Discard)
	if err != nil || c.Port != 9000 {
		t.Fatalf("FIFTYHZ_CONFIG not used: %v %+v", err, c)
	}
}

func TestInvalid(t *testing.T) {
	dir := t.TempDir()
	unknown := filepath.Join(dir, "u.json")
	os.WriteFile(unknown, []byte(`{"prot": 1}`), 0o600)
	cases := [][]string{
		{"-port", "0"},
		{"-port", "70000"},
		{"-tls-cert", "x.pem"},
		{"-default-difficulty", "nightmare"},
		{"-default-theme", "pink"},
		{"-lives", "0"},
		{"-log-level", "chatty"},
		{"-trusted-proxies", "10.0.0.0/99"},
		{"-http-redirect-port", "80"},
		{"-listen", "not-an-ip"},
		{"-config", unknown},
		{"stray"},
	}
	for _, a := range cases {
		if _, err := Load(a, env(nil), io.Discard); err == nil {
			t.Errorf("%v: expected an error", a)
		}
	}
}

func TestTrusted(t *testing.T) {
	c, err := Load([]string{"-trusted-proxies", "127.0.0.1, 10.0.0.0/8"}, env(nil), io.Discard)
	if err != nil {
		t.Fatal(err)
	}
	for addr, want := range map[string]bool{"127.0.0.1": true, "10.9.8.7": true, "192.168.1.1": false, "::ffff:127.0.0.1": true} {
		if got := c.Trusted(netip.MustParseAddr(addr)); got != want {
			t.Errorf("%s: trusted=%v want %v", addr, got, want)
		}
	}
}

func TestHelpMentionsEnv(t *testing.T) {
	var b strings.Builder
	_, err := Load([]string{"-h"}, env(nil), &b)
	if err == nil || !strings.Contains(b.String(), "FIFTYHZ_DATA_DIR") || !strings.Contains(b.String(), "-port") {
		t.Fatalf("help output incomplete: %v\n%s", err, b.String())
	}
}

func TestBoolFlagWithoutValue(t *testing.T) {
	c, err := Load([]string{"-unlock-all-levels", "-sandbox=false"}, env(nil), io.Discard)
	if err != nil {
		t.Fatal(err)
	}
	if !c.UnlockAllLevels || c.Sandbox.Enabled {
		t.Fatal("bool flags not applied")
	}
}
