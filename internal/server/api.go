package server

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"math"
	"mime"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/rom/50hz/internal/levels"
	"github.com/rom/50hz/internal/scores"
)

func (s *Server) apiScores(w http.ResponseWriter, r *http.Request) {
	d := r.URL.Query().Get("difficulty")
	if d == "" {
		d = "all"
	}
	if _, ok := levels.DifficultyByID(d); !ok && d != "all" {
		errJSON(w, http.StatusBadRequest, "unknown difficulty")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"difficulty": d, "entries": s.store.Top(d)})
}

// submission is the body of POST /api/scores.
type submission struct {
	Name       string `json:"name"`
	Score      int    `json:"score"`
	Difficulty string `json:"difficulty"`
	Level      int    `json:"level"`
	StartLevel int    `json:"startLevel"`
	Cleared    int    `json:"cleared"`
	Won        bool   `json:"won"`
	Rank       string `json:"rank"`
}

// MaxRunScore is the highest score a run from start to level can earn.
func MaxRunScore(difficulty string, start, level int) (int, bool) {
	d, ok := levels.DifficultyByID(difficulty)
	if !ok {
		return 0, false
	}
	total := 0.0
	for id := start; id <= level; id++ {
		l, ok := levels.Get(id)
		if !ok {
			return 0, false
		}
		total += float64(l.MaxScore)
	}
	return int(math.Ceil(total * d.Score)), true
}

func (s *Server) apiSubmit(w http.ResponseWriter, r *http.Request) {
	if !s.sameOrigin(r) {
		errJSON(w, http.StatusForbidden, "cross-origin request refused")
		return
	}
	if mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mt != "application/json" {
		errJSON(w, http.StatusUnsupportedMediaType, "expected application/json")
		return
	}
	addr := s.clientAddr(r)
	if !s.limiter.allow(addr.String()) {
		w.Header().Set("Retry-After", "60")
		errJSON(w, http.StatusTooManyRequests, "too many submissions, try again in a minute")
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, s.cfg.MaxBodyBytes))
	if err != nil {
		errJSON(w, http.StatusRequestEntityTooLarge, "request too large")
		return
	}
	var sub submission
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&sub); err != nil {
		errJSON(w, http.StatusBadRequest, "invalid JSON")
		return
	}
	e, err := validate(sub)
	if err != nil {
		s.log.Info("score rejected", "client", addr, "reason", err, "score", sub.Score, "difficulty", sub.Difficulty)
		errJSON(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	pos, err := s.store.Add(e)
	if err != nil {
		s.log.Error("saving score", "err", err)
		errJSON(w, http.StatusInternalServerError, "could not save the score")
		return
	}
	if pos > 0 {
		s.log.Info("new high score", "name", e.Name, "score", e.Score, "difficulty", e.Difficulty, "position", pos)
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"position": pos, "difficulty": e.Difficulty, "entries": s.store.Top(e.Difficulty),
	})
}

func validate(sub submission) (scores.Entry, error) {
	name := scores.CleanName(sub.Name)
	if name == "" {
		return scores.Entry{}, errors.New("please enter a name")
	}
	n := len(levels.All())
	if sub.Level < 1 || sub.Level > n || sub.StartLevel < 1 || sub.StartLevel > sub.Level {
		return scores.Entry{}, errors.New("invalid level")
	}
	if sub.Cleared < 0 || sub.Cleared > sub.Level-sub.StartLevel+1 {
		return scores.Entry{}, errors.New("invalid number of cleared levels")
	}
	if sub.Won && (sub.Level != n || sub.Cleared < 1) {
		return scores.Entry{}, errors.New("invalid victory")
	}
	max, ok := MaxRunScore(sub.Difficulty, sub.StartLevel, sub.Level)
	if !ok {
		return scores.Entry{}, errors.New("unknown difficulty")
	}
	if sub.Score < 0 || sub.Score > max {
		return scores.Entry{}, errors.New("implausible score")
	}
	rank := scores.CleanName(sub.Rank)
	if len(rank) > 16 {
		rank = rank[:16]
	}
	return scores.Entry{
		Name: name, Score: sub.Score, Difficulty: sub.Difficulty, Level: sub.Level,
		Cleared: sub.Cleared, Won: sub.Won, Rank: rank, Date: time.Now().UTC().Truncate(time.Second),
	}, nil
}

// sameOrigin rejects cross-site POSTs: Origin (or Sec-Fetch-Site) must
// match the request's host.
func (s *Server) sameOrigin(r *http.Request) bool {
	if site := r.Header.Get("Sec-Fetch-Site"); site != "" && site != "same-origin" && site != "none" {
		return false
	}
	o := r.Header.Get("Origin")
	if o == "" {
		return true // non-browser client; Content-Type check still applies
	}
	u, err := url.Parse(o)
	if err != nil {
		return false
	}
	return strings.EqualFold(u.Host, r.Host)
}

// --- rate limiting ---------------------------------------------------------------

type bucket struct {
	tokens float64
	last   time.Time
}

type limiter struct {
	mu      sync.Mutex
	rate    float64 // tokens per second
	burst   float64
	buckets map[string]*bucket
	sweep   time.Time
	now     func() time.Time
}

func newLimiter(perWindow int, window time.Duration) *limiter {
	return &limiter{
		rate: float64(perWindow) / window.Seconds(), burst: float64(perWindow),
		buckets: map[string]*bucket{}, now: time.Now,
	}
}

func (l *limiter) allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	if now.Sub(l.sweep) > 5*time.Minute {
		for k, b := range l.buckets {
			if now.Sub(b.last) > 10*time.Minute {
				delete(l.buckets, k)
			}
		}
		l.sweep = now
	}
	b, ok := l.buckets[key]
	if !ok {
		if len(l.buckets) > 100000 {
			return false
		}
		b = &bucket{tokens: l.burst, last: now}
		l.buckets[key] = b
	}
	b.tokens = math.Min(l.burst, b.tokens+now.Sub(b.last).Seconds()*l.rate)
	b.last = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}
