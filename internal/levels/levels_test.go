package levels

import (
	"encoding/json"
	"math"
	"testing"
)

func TestCampaignShape(t *testing.T) {
	all := All()
	if len(all) < 40 {
		t.Fatalf("want at least 40 levels, got %d", len(all))
	}
	names := map[string]bool{}
	for i, l := range all {
		if l.ID != i+1 {
			t.Errorf("level %d has id %d", i+1, l.ID)
		}
		if names[l.Name] {
			t.Errorf("duplicate level name %q", l.Name)
		}
		names[l.Name] = true
		isBoss := l.ID%10 == 0
		if (l.Boss != nil) != isBoss {
			t.Errorf("level %d: boss=%v, want boss every 10 levels", l.ID, l.Boss != nil)
		}
		if l.Boss != nil && (l.Boss.Mega != (l.ID == 40) || l.Boss.HP <= 0 || len(l.Boss.Taunts) == 0) {
			t.Errorf("level %d: bad boss %+v", l.ID, l.Boss)
		}
		if l.Music.BPM == 0 || l.Music.Style == "" || l.Briefing == "" || l.Tip == "" || l.Weather.Icon == "" {
			t.Errorf("level %d: missing music, briefing, tip or weather", l.ID)
		}
		if l.Duration < 100 || l.MaxScore <= 0 || l.Goals.Budget <= 0 || l.Goals.Green <= 0 {
			t.Errorf("level %d: bad duration/goals/maxscore", l.ID)
		}
		graded := 0
		for j, e := range l.Events {
			if j > 0 && e.T < l.Events[j-1].T {
				t.Errorf("level %d: events not sorted", l.ID)
			}
			if e.T < 0 || e.T > l.Duration {
				t.Errorf("level %d: event %q at %.0f outside the level", l.ID, e.Label, e.T)
			}
			if e.Counter != "" && !l.Security {
				t.Errorf("level %d: attack %q without the security panel", l.ID, e.Kind)
			}
			if e.Grade || e.Counter != "" {
				graded++
			}
		}
		if graded < 3 {
			t.Errorf("level %d: only %d graded events", l.ID, graded)
		}
	}
}

// The game must never ask for more power than the player could have had.
func TestBalanceFeasible(t *testing.T) {
	for _, l := range All() {
		var hydroCap, flexUp, curtail float64
		for _, r := range l.Resources {
			base, _ := ResourceByID(r.ID)
			c := base.Cap
			if r.Cap > 0 {
				c = r.Cap
			}
			switch r.ID {
			case "hydro":
				hydroCap = c
			case "gas", "import", "battery", "dr":
				if !r.Locked {
					flexUp += c
				}
			case "wind", "solar":
				curtail = 1
			}
		}
		for tt := 0.0; tt <= l.Duration; tt += 5 {
			net := l.NetDemand(tt)
			if net > hydroCap+flexUp*0.5 {
				t.Errorf("level %d t=%.0f: net demand %.0f exceeds hydro %.0f + flex", l.ID, tt, net, hydroCap)
			}
			if tt == 0 && net < 0 && curtail == 0 {
				t.Errorf("level %d: starts with surplus %.0f MW and nothing to curtail", l.ID, net)
			}
		}
		if h := l.find("hydro"); h != nil && h.Locked {
			if l.NetDemand(0) < 0 || l.NetDemand(0) > hydroCap {
				t.Errorf("level %d: locked hydro cannot carry the start", l.ID)
			}
		}
		_ = math.Abs
	}
}

func TestDifficulties(t *testing.T) {
	want := []string{"super-easy", "easy", "normal", "hard", "super-hard", "insane"}
	d := Difficulties()
	if len(d) != len(want) {
		t.Fatalf("want %d difficulties", len(want))
	}
	for i, x := range d {
		if x.ID != want[i] || x.Index != i {
			t.Errorf("difficulty %d = %s", i, x.ID)
		}
		if i > 0 && x.Score <= d[i-1].Score {
			t.Errorf("score multiplier must rise with difficulty")
		}
	}
}

func TestJSON(t *testing.T) {
	b, err := json.Marshal(GetData())
	if err != nil {
		t.Fatal(err)
	}
	if len(b) < 10000 {
		t.Fatalf("suspiciously small level data: %d bytes", len(b))
	}
}
