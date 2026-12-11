package server

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/rom/50hz/internal/config"
	"github.com/rom/50hz/internal/scores"
)

func newTestServer(t *testing.T) *httptest.Server {
	t.Helper()
	cfg := config.Default()
	cfg.DataDir = t.TempDir()
	cfg.SubmitsPerMinute = 3
	if err := cfg.Validate(); err != nil {
		t.Fatal(err)
	}
	store, err := scores.Open(cfg.DataDir, cfg.ScoresPerTable, config.Difficulties)
	if err != nil {
		t.Fatal(err)
	}
	web := fstest.MapFS{
		"index.html":  {Data: []byte("<title>{{TITLE}}</title>")},
		"js/main.js":  {Data: []byte("console.log(1)")},
		"css/a.css":   {Data: []byte("body{}")},
		"embed.go":    {Data: []byte("package web")},
		".hidden.txt": {Data: []byte("secret")},
	}
	s, err := New(&cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), store, web)
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer(s.Handler())
	t.Cleanup(ts.Close)
	return ts
}

func get(t *testing.T, url string) (*http.Response, string) {
	t.Helper()
	r, err := http.Get(url)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Body.Close()
	b, _ := io.ReadAll(r.Body)
	return r, string(b)
}

func TestStaticAndHeaders(t *testing.T) {
	ts := newTestServer(t)
	r, body := get(t, ts.URL+"/")
	if r.StatusCode != 200 || !strings.Contains(body, "<title>50 Hz</title>") {
		t.Fatalf("index: %d %q", r.StatusCode, body)
	}
	csp := r.Header.Get("Content-Security-Policy")
	for _, want := range []string{"default-src 'self'", "script-src 'self'", "object-src 'none'", "frame-ancestors 'self'"} {
		if !strings.Contains(csp, want) {
			t.Errorf("CSP lacks %q: %s", want, csp)
		}
	}
	if strings.Contains(csp, "unsafe-inline") || strings.Contains(csp, "unsafe-eval") {
		t.Errorf("CSP allows unsafe sources: %s", csp)
	}
	for h, v := range map[string]string{"X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"} {
		if r.Header.Get(h) != v {
			t.Errorf("%s = %q, want %q", h, r.Header.Get(h), v)
		}
	}
	if r, _ := get(t, ts.URL+"/js/main.js"); r.StatusCode != 200 || !strings.HasPrefix(r.Header.Get("Content-Type"), "text/javascript") {
		t.Errorf("main.js: %d %s", r.StatusCode, r.Header.Get("Content-Type"))
	}
	for _, p := range []string{"/embed.go", "/.hidden.txt", "/nope.js", "/../etc/passwd"} {
		if r, _ := get(t, ts.URL+p); r.StatusCode != 404 {
			t.Errorf("%s: status %d, want 404", p, r.StatusCode)
		}
	}
	req, _ := http.NewRequest(http.MethodDelete, ts.URL+"/", nil)
	if r, err := http.DefaultClient.Do(req); err != nil || r.StatusCode != http.StatusMethodNotAllowed {
		t.Errorf("DELETE: %v %v", r.StatusCode, err)
	}
}

func TestAPI(t *testing.T) {
	ts := newTestServer(t)
	if r, body := get(t, ts.URL+"/healthz"); r.StatusCode != 200 || strings.TrimSpace(body) != "ok" {
		t.Errorf("healthz: %d %q", r.StatusCode, body)
	}
	r, body := get(t, ts.URL+"/api/levels")
	var data struct {
		Levels       []map[string]any `json:"levels"`
		Difficulties []map[string]any `json:"difficulties"`
	}
	if err := json.Unmarshal([]byte(body), &data); err != nil || r.StatusCode != 200 {
		t.Fatalf("levels: %d %v", r.StatusCode, err)
	}
	if len(data.Levels) < 40 || len(data.Difficulties) != 6 {
		t.Errorf("levels %d, difficulties %d", len(data.Levels), len(data.Difficulties))
	}
	if r.Header.Get("ETag") == "" {
		t.Error("levels: no ETag")
	}
	r, body = get(t, ts.URL+"/api/config")
	if r.StatusCode != 200 || !strings.Contains(body, `"defaultDifficulty":"normal"`) {
		t.Errorf("config: %d %s", r.StatusCode, body)
	}
}

func post(t *testing.T, ts *httptest.Server, body string, hdr map[string]string) (int, string) {
	t.Helper()
	req, _ := http.NewRequest(http.MethodPost, ts.URL+"/api/scores", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	r, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Body.Close()
	b, _ := io.ReadAll(r.Body)
	return r.StatusCode, string(b)
}

func TestScores(t *testing.T) {
	ts := newTestServer(t)
	good := `{"name":"Berit","score":1500,"difficulty":"normal","level":1,"startLevel":1,"cleared":1,"won":false,"rank":"Trainee"}`
	if code, body := post(t, ts, good, nil); code != 200 || !strings.Contains(body, `"position":1`) {
		t.Fatalf("submit: %d %s", code, body)
	}
	_, body := get(t, ts.URL+"/api/scores?difficulty=all")
	if !strings.Contains(body, `"name":"Berit"`) {
		t.Errorf("top list lacks the entry: %s", body)
	}
	cases := []struct {
		name, body string
		hdr        map[string]string
		code       int
	}{
		{"cross origin", good, map[string]string{"Origin": "https://evil.example"}, 403},
		{"cross site fetch", good, map[string]string{"Sec-Fetch-Site": "cross-site"}, 403},
		{"wrong type", good, map[string]string{"Content-Type": "text/plain"}, 415},
		{"implausible", strings.Replace(good, "1500", "99999999", 1), nil, 422},
	}
	for _, c := range cases {
		if code, body := post(t, ts, c.body, c.hdr); code != c.code {
			t.Errorf("%s: %d %s, want %d", c.name, code, body, c.code)
		}
	}
	// the limiter allows 3 per minute; 2 were used by accepted/validated posts
	codes := []int{}
	for i := 0; i < 3; i++ {
		code, _ := post(t, ts, good, nil)
		codes = append(codes, code)
	}
	if codes[len(codes)-1] != http.StatusTooManyRequests {
		t.Errorf("rate limit not enforced: %v", codes)
	}
}

func TestValidate(t *testing.T) {
	base := submission{Name: "A", Score: 10, Difficulty: "normal", Level: 3, StartLevel: 1, Cleared: 2}
	if _, err := validate(base); err != nil {
		t.Fatal(err)
	}
	bad := []func(*submission){
		func(s *submission) { s.Name = "<>" },
		func(s *submission) { s.Level = 0 },
		func(s *submission) { s.Level = 99 },
		func(s *submission) { s.StartLevel = 4 },
		func(s *submission) { s.Cleared = 5 },
		func(s *submission) { s.Won = true },
		func(s *submission) { s.Difficulty = "godmode" },
		func(s *submission) { s.Score = -1 },
	}
	for i, f := range bad {
		s := base
		f(&s)
		if _, err := validate(s); err == nil {
			t.Errorf("case %d accepted: %+v", i, s)
		}
	}
	if max, ok := MaxRunScore("insane", 1, 40); !ok || max <= 0 {
		t.Errorf("MaxRunScore: %d %v", max, ok)
	}
}
