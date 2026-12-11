package scores

import (
	"testing"
	"time"
)

var diffs = []string{"easy", "normal"}

func TestTopTenAndPersistence(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir, 10, diffs)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	for i := 1; i <= 15; i++ {
		pos, err := s.Add(Entry{Name: "P", Score: i * 100, Difficulty: "normal", Date: now.Add(time.Duration(i) * time.Second)})
		if err != nil {
			t.Fatal(err)
		}
		if pos != 1 {
			t.Fatalf("score %d should be #1, got %d", i*100, pos)
		}
	}
	if pos, _ := s.Add(Entry{Name: "low", Score: 50, Difficulty: "normal", Date: now}); pos != 0 {
		t.Fatalf("low score entered at %d", pos)
	}
	top := s.Top("normal")
	if len(top) != 10 || top[0].Score != 1500 || top[9].Score != 600 {
		t.Fatalf("bad top list: %+v", top)
	}
	if s.Qualifies("normal", 500) || !s.Qualifies("normal", 601) || !s.Qualifies("easy", 1) {
		t.Fatal("Qualifies wrong")
	}
	s.Add(Entry{Name: "E", Score: 99999, Difficulty: "easy", Date: now})
	if all := s.Top("all"); all[0].Name != "E" || len(all) != 10 {
		t.Fatalf("overall list wrong: %+v", all[0])
	}
	if _, err := s.Add(Entry{Name: "x", Score: 1, Difficulty: "nightmare"}); err == nil {
		t.Fatal("unknown difficulty accepted")
	}

	s2, err := Open(dir, 10, diffs)
	if err != nil {
		t.Fatal(err)
	}
	if got := s2.Top("normal"); len(got) != 10 || got[0].Score != 1500 {
		t.Fatalf("not persisted: %+v", got)
	}
}

func TestCleanName(t *testing.T) {
	cases := map[string]string{
		"  Ada  Lovelace ":           "Ada Lovelace",
		"<script>alert(1)</script>":  "scriptalert1scri",
		"Berit‮evil":                 "Beritevil",
		"\x00\x01":                   "",
		"Åsa-Öberg_99":               "Åsa-Öberg_99",
		"abcdefghijklmnopqrstuvwxyz": "abcdefghijklmnop",
		"O'Neil":                     "O'Neil",
	}
	for in, want := range cases {
		if got := CleanName(in); got != want {
			t.Errorf("CleanName(%q) = %q, want %q", in, got, want)
		}
	}
}
