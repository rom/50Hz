// Package scores keeps the top-10 lists, one per difficulty, in a JSON file.
package scores

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"
)

// Entry is one high-score entry.
type Entry struct {
	Name       string    `json:"name"`
	Score      int       `json:"score"`
	Difficulty string    `json:"difficulty"`
	Level      int       `json:"level"`   // highest level reached
	Cleared    int       `json:"cleared"` // levels cleared in the run
	Won        bool      `json:"won"`     // defeated the megaboss
	Rank       string    `json:"rank,omitempty"`
	Date       time.Time `json:"date"`
}

// Store is a set of top lists persisted to one file.
type Store struct {
	mu     sync.RWMutex
	path   string
	keep   int
	tables map[string][]Entry
	diffs  []string
}

type fileFormat struct {
	Version int                `json:"version"`
	Tables  map[string][]Entry `json:"tables"`
}

// Open loads (or creates) the store in dir.
func Open(dir string, keep int, difficulties []string) (*Store, error) {
	if err := os.MkdirAll(dir, 0o750); err != nil {
		return nil, err
	}
	s := &Store{path: filepath.Join(dir, "scores.json"), keep: keep, tables: map[string][]Entry{}, diffs: difficulties}
	b, err := os.ReadFile(s.path)
	switch {
	case errors.Is(err, os.ErrNotExist):
	case err != nil:
		return nil, err
	default:
		var f fileFormat
		if err := json.Unmarshal(b, &f); err != nil {
			return nil, fmt.Errorf("%s: %w", s.path, err)
		}
		for d, list := range f.Tables {
			if s.validDiff(d) {
				sortEntries(list)
				if len(list) > keep {
					list = list[:keep]
				}
				s.tables[d] = list
			}
		}
	}
	return s, nil
}

func (s *Store) validDiff(d string) bool {
	for _, x := range s.diffs {
		if x == d {
			return true
		}
	}
	return false
}

func sortEntries(l []Entry) {
	sort.SliceStable(l, func(i, j int) bool {
		if l[i].Score != l[j].Score {
			return l[i].Score > l[j].Score
		}
		return l[i].Date.Before(l[j].Date)
	})
}

// Top returns the top list of a difficulty, or the best entries over all
// difficulties for "all" / "".
func (s *Store) Top(difficulty string) []Entry {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var out []Entry
	if difficulty == "" || difficulty == "all" {
		for _, l := range s.tables {
			out = append(out, l...)
		}
	} else {
		out = append(out, s.tables[difficulty]...)
	}
	sortEntries(out)
	if len(out) > s.keep {
		out = out[:s.keep]
	}
	if out == nil {
		out = []Entry{}
	}
	return out
}

// Qualifies reports whether a score would enter the difficulty's list.
func (s *Store) Qualifies(difficulty string, score int) bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	l := s.tables[difficulty]
	return score > 0 && (len(l) < s.keep || score > l[len(l)-1].Score)
}

// Add inserts an entry and returns its 1-based position in its
// difficulty's list (0 = did not qualify).
func (s *Store) Add(e Entry) (int, error) {
	if !s.validDiff(e.Difficulty) {
		return 0, fmt.Errorf("unknown difficulty")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	l := append(append([]Entry{}, s.tables[e.Difficulty]...), e)
	sortEntries(l)
	pos := 0
	for i := range l {
		if l[i] == e {
			pos = i + 1
			break
		}
	}
	if len(l) > s.keep {
		l = l[:s.keep]
	}
	if pos > s.keep {
		return 0, nil
	}
	old := s.tables[e.Difficulty]
	s.tables[e.Difficulty] = l
	if err := s.save(); err != nil {
		s.tables[e.Difficulty] = old
		return 0, err
	}
	return pos, nil
}

// save writes the file atomically (temp file + rename). Caller holds mu.
func (s *Store) save() error {
	b, err := json.MarshalIndent(fileFormat{Version: 1, Tables: s.tables}, "", " ")
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(s.path), ".scores-*.tmp")
	if err != nil {
		return err
	}
	name := tmp.Name()
	if _, err := tmp.Write(b); err != nil {
		tmp.Close()
		os.Remove(name)
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		os.Remove(name)
		return err
	}
	if err := tmp.Close(); err != nil {
		os.Remove(name)
		return err
	}
	if err := os.Chmod(name, 0o640); err != nil {
		os.Remove(name)
		return err
	}
	return os.Rename(name, s.path)
}

// CleanName normalises a player name: letters, digits, spaces, '-', '_',
// '.' and '\” only, whitespace collapsed, 1-16 runes. It returns "" when
// nothing usable is left.
func CleanName(in string) string {
	var b strings.Builder
	space := false
	n := 0
	for _, r := range strings.TrimSpace(in) {
		if n >= 16 {
			break
		}
		switch {
		case unicode.IsLetter(r) || unicode.IsDigit(r) || r == '-' || r == '_' || r == '.' || r == '\'':
			if space && b.Len() > 0 {
				b.WriteRune(' ')
				n++
			}
			space = false
			b.WriteRune(r)
			n++
		case unicode.IsSpace(r):
			space = true
		}
	}
	return strings.TrimSpace(b.String())
}
