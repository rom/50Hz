package levels

import (
	"fmt"
	"math"
	"math/rand"
	"sort"
	"strings"
)

// lb builds one level. Times are given either as clock strings ("07:00")
// or as seconds from the start of the level.
type lb struct {
	l   Level
	rng *rand.Rand
	// reservoir: limit hydro energy to this share of what a full level would need
	reservoir float64
}

func newLevel(id, chapter int, chapterName, name, date, season, start string, rate, dur float64) *lb {
	b := &lb{rng: rand.New(rand.NewSource(int64(id) * 7919))}
	b.l = Level{
		ID: id, Chapter: chapter, ChapterName: chapterName, Name: name, Date: date, Season: season,
		Start: clock(start), ClockRate: rate, Duration: dur,
		Grid: Grid{Inertia: 1, Damping: 2, FCR: 600, FCRGain: 6000, Noise: 60},
	}
	switch {
	case id <= 20:
		b.l.Act = "Year 1"
	case id <= 30:
		b.l.Act = "Year 2: Under Pressure"
	default:
		b.l.Act = "2040: The Future Grid"
	}
	return b
}

func clock(s string) int {
	var h, m int
	if _, err := fmt.Sscanf(s, "%d:%d", &h, &m); err != nil {
		panic("bad clock " + s)
	}
	return h*60 + m
}

// at converts a clock time to seconds from level start (handles midnight).
func (b *lb) at(c string) float64 {
	m := clock(c) - b.l.Start
	if m < -12*60 {
		m += 24 * 60
	}
	return float64(m) / b.l.ClockRate
}

// clockAt is the inverse of at, for labels.
func (b *lb) clockAt(t float64) string {
	m := (b.l.Start + int(math.Round(t*b.l.ClockRate))) % (24 * 60)
	return fmt.Sprintf("%02d:%02d", m/60, m%60)
}

func (b *lb) brief(text, tip string) *lb { b.l.Briefing, b.l.Tip = text, tip; return b }

func (b *lb) weather(icon string, temp, wind int, text string) *lb {
	b.l.Weather = Weather{Icon: icon, TempC: temp, Wind: wind, Text: text}
	return b
}

func (b *lb) grid(f func(g *Grid)) *lb { f(&b.l.Grid); return b }

func (b *lb) music(style string, bpm, root int, scale string) *lb {
	b.l.Music = Music{Style: style, BPM: bpm, Root: root, Scale: scale, Seed: b.l.ID*131 + 17}
	return b
}

func (b *lb) goals(green, budget float64) *lb {
	b.l.Goals = Goals{Green: green, Budget: budget}
	return b
}

func (b *lb) nuclear(mw float64) *lb { b.l.Nuclear = mw; return b }

// demand creates a base demand curve: base MW, a slow drift of +-drift MW,
// and a wander every 10 s.
func (b *lb) demand(base, drift float64) *lb {
	ph := b.rng.Float64() * math.Pi * 2
	var pts []Point
	for t := 0.0; t <= b.l.Duration+10; t += 10 {
		v := base + drift*math.Sin(ph+t/b.l.Duration*math.Pi*1.3) + (b.rng.Float64()-0.5)*drift*0.3
		pts = append(pts, Point{T: t, MW: math.Round(v)})
	}
	b.l.Demand = pts
	return b
}

// wind creates a wind curve around mean MW with gusts of +-vary MW.
func (b *lb) wind(mean, vary float64) *lb {
	var pts []Point
	v := mean
	for t := 0.0; t <= b.l.Duration+10; t += 8 {
		v += (b.rng.Float64() - 0.5) * vary
		v += (mean - v) * 0.3
		pts = append(pts, Point{T: t, MW: math.Max(0, math.Round(v))})
	}
	b.l.Wind = pts
	return b
}

// solar creates a solar curve from the sun's path for the season.
func (b *lb) solar(peak float64) *lb {
	rise, set := 7.0, 17.0
	switch b.l.Season {
	case "summer":
		rise, set = 3.5, 22
	case "spring":
		rise, set = 5, 20.5
	case "autumn":
		rise, set = 7, 18
	case "winter":
		rise, set = 9, 15
	}
	var pts []Point
	for t := 0.0; t <= b.l.Duration+10; t += 6 {
		h := float64(b.l.Start)/60 + t*b.l.ClockRate/60
		h = math.Mod(h, 24)
		v := 0.0
		if h > rise && h < set {
			v = peak * math.Pow(math.Sin(math.Pi*(h-rise)/(set-rise)), 1.4)
		}
		pts = append(pts, Point{T: t, MW: math.Round(v)})
	}
	b.l.Solar = pts
	return b
}

// res enables resources: "battery", "gas:locked", "hydro:new", "hydro:cap=6000".
func (b *lb) res(specs ...string) *lb {
	for _, s := range specs {
		parts := strings.Split(s, ":")
		r := LevelResource{ID: parts[0]}
		for _, p := range parts[1:] {
			switch {
			case p == "locked":
				r.Locked = true
			case p == "new":
				r.New = true
			case strings.HasPrefix(p, "cap="):
				fmt.Sscanf(p, "cap=%g", &r.Cap)
			case strings.HasPrefix(p, "energy="):
				fmt.Sscanf(p, "energy=%g", &r.Energy)
			case strings.HasPrefix(p, "start="):
				fmt.Sscanf(p, "start=%g", &r.Start)
			default:
				panic("bad resource option " + s)
			}
		}
		if _, ok := ResourceByID(r.ID); !ok {
			panic("unknown resource " + r.ID)
		}
		b.l.Resources = append(b.l.Resources, r)
	}
	return b
}

// lowReservoir limits the hydro reservoir to share x of the level's need.
func (b *lb) lowReservoir(x float64) *lb { b.reservoir = x; return b }

func (b *lb) add(e Event) *lb { b.l.Events = append(b.l.Events, e); return b }

// --- predictable load events (on the forecast lane, graded) ----------------

// step: demand rises by mw over ramp seconds; after dur it goes back (0 = stays).
func (b *lb) step(c string, mw, ramp, dur float64, label, icon string) *lb {
	return b.add(Event{T: b.at(c), Kind: "step", MW: mw, Ramp: ramp, Dur: dur, Label: label, Icon: icon, Forecast: true, Grade: true})
}

// spike: a sharp rise that decays with time constant decay.
func (b *lb) spike(c string, mw, decay float64, label, icon string) *lb {
	return b.add(Event{T: b.at(c), Kind: "spike", MW: mw, Ramp: 2, Dur: decay, Label: label, Icon: icon, Forecast: true, Grade: true})
}

// bump: a smooth hump lasting dur seconds.
func (b *lb) bump(c string, mw, dur float64, label, icon string) *lb {
	return b.add(Event{T: b.at(c), Kind: "bump", MW: mw, Dur: dur, Label: label, Icon: icon, Forecast: true, Grade: true})
}

// ramp: a long steady climb of mw over dur seconds that stays.
func (b *lb) ramp(c string, mw, dur float64, label, icon string) *lb {
	return b.add(Event{T: b.at(c), Kind: "step", MW: mw, Ramp: dur, Label: label, Icon: icon, Forecast: true, Grade: true})
}

// --- uncertain events (fuzzy bands) -----------------------------------------

func (b *lb) windFront(t, mw, ramp, fuzzy float64, label string) *lb {
	return b.add(Event{T: t, Kind: "wind", MW: mw, Ramp: ramp, Fuzzy: fuzzy, Label: label, Icon: "wind", Forecast: true, Grade: math.Abs(mw) >= 300})
}

func (b *lb) solarFront(t, mw, ramp, fuzzy float64, label string) *lb {
	return b.add(Event{T: t, Kind: "solar", MW: mw, Ramp: ramp, Fuzzy: fuzzy, Label: label, Icon: "sun", Forecast: true, Grade: math.Abs(mw) >= 300})
}

func (b *lb) coldFront(t, mw, dur, fuzzy float64) *lb {
	return b.add(Event{T: t, Kind: "step", MW: mw, Ramp: dur, Fuzzy: fuzzy, Label: "Cold front", Icon: "snow", Forecast: true, Grade: true})
}

// --- surprises ---------------------------------------------------------------

// trip removes mw of generation (target resource or a generic line) for dur
// seconds (0 = the rest of the level).
func (b *lb) trip(t, mw float64, target, label string, dur float64, minDiff int) *lb {
	return b.add(Event{T: t, Kind: "trip", MW: mw, Target: target, Dur: dur, Label: label, Icon: "bolt", Grade: true, MinDiff: minDiff})
}

// loadTrip is a sudden loss of load (an industrial site drops off): over-frequency.
func (b *lb) loadDrop(t, mw float64, label string, dur float64, minDiff int) *lb {
	return b.add(Event{T: t, Kind: "step", MW: -mw, Ramp: 0.5, Dur: dur, Label: label, Icon: "factory", Grade: true, MinDiff: minDiff})
}

// --- markets -------------------------------------------------------------------

func (b *lb) price(t, factor float64, label string) *lb {
	return b.add(Event{T: t, Kind: "price", Offset: factor, Label: label, Icon: "coin", Forecast: true})
}

func (b *lb) refuse(t, dur float64, label string) *lb {
	return b.add(Event{T: t, Kind: "refuse", Target: "import", Dur: dur, Label: label, Icon: "cable", Grade: true})
}

func (b *lb) gasFail(t, dur float64) *lb {
	return b.add(Event{T: t, Kind: "gasfail", Target: "gas", Dur: dur, Label: "Gas turbine fails to start", Icon: "flame"})
}

// --- attacks ---------------------------------------------------------------------

func (b *lb) spoof(t, dur, offset float64, sensors ...int) *lb {
	return b.add(Event{T: t, Kind: "spoof", Dur: dur, Offset: offset, Sensors: sensors, Counter: "trust",
		Label: "Sensor anomaly", Icon: "eye"})
}

func (b *lb) freeze(t, dur float64, sensors ...int) *lb {
	return b.add(Event{T: t, Kind: "freeze", Dur: dur, Sensors: sensors, Counter: "trust",
		Label: "Telemetry flatline", Icon: "eye"})
}

func (b *lb) botnet(t, dur, mw, period float64) *lb {
	return b.add(Event{T: t, Kind: "botnet", Dur: dur, MW: mw, Period: period, Counter: "block",
		Label: "Synchronised load swings", Icon: "swarm"})
}

func (b *lb) setpoint(t, dur float64, target string) *lb {
	return b.add(Event{T: t, Kind: "setpoint", Dur: dur, Target: target, Counter: "manual",
		Label: "Telemetry mismatch", Icon: "gear"})
}

func (b *lb) breaker(t, dur, mw, period float64) *lb {
	return b.add(Event{T: t, Kind: "breaker", Dur: dur, MW: mw, Period: period, Counter: "cutoff",
		Label: "Breakers opening", Icon: "bolt"})
}

// poison shows a fake forecast spike at fakeAt and hides a real one at realAt.
func (b *lb) poison(t, dur, fakeAt, realAt, mw float64) *lb {
	b.add(Event{T: t, Kind: "poison", Dur: dur, Counter: "distrust", Label: "Forecast feed anomaly", Icon: "eye"})
	b.add(Event{T: fakeAt, Kind: "spike", MW: mw, Ramp: 2, Dur: 12, Label: "Big spike", Icon: "kettle", Forecast: true, Fake: true})
	return b.add(Event{T: realAt, Kind: "step", MW: mw * 0.8, Ramp: 3, Dur: 25, Label: "Unannounced load", Icon: "factory", Forecast: true, Hidden: true, Grade: true})
}

func (b *lb) ransom(t, dur float64, targets ...string) *lb {
	for _, tg := range targets {
		b.add(Event{T: t, Kind: "ransom", Dur: dur, Target: tg, Counter: "manual", Label: "Panel encrypted", Icon: "lock"})
	}
	return b
}

// --- bosses ------------------------------------------------------------------------

func (b *lb) boss(bo Boss) *lb { b.l.Boss = &bo; return b }

// bossHit is a forecast boss attack (a rhythm note in the boss's colour).
func (b *lb) bossHit(t float64, kind string, mw, ramp, dur float64, label string) *lb {
	return b.add(Event{T: t, Kind: kind, MW: mw, Ramp: ramp, Dur: dur, Label: label, Icon: "boss", Forecast: kind != "trip", Grade: true, Boss: true})
}

// --- radio ----------------------------------------------------------------------------

func (b *lb) say(t float64, who, text string) *lb {
	b.l.Radio = append(b.l.Radio, Line{T: t, Who: who, Text: text})
	return b
}

var beritAhead = []string{
	"%s in %s. You know what to do.",
	"%s coming at %s. Get the slow stuff moving now.",
	"Heads up: %s, about %s on the clock.",
	"%s at %s. Ramp early, relax later.",
}

var tripCalls = []string{
	"Norrland here: %s! We lost %d MW.",
	"Trip! %s, %d MW gone.",
	"Breakers out: %s. %d MW missing.",
}

// finish sorts events, writes radio lines, sizes hydro and computes the
// score bound.
func (b *lb) finish() Level {
	l := &b.l
	if l.Wind == nil {
		l.Wind = []Point{}
	}
	if l.Solar == nil {
		l.Solar = []Point{}
	}
	sort.SliceStable(l.Events, func(i, j int) bool { return l.Events[i].T < l.Events[j].T })

	// Radio: Berit warns ahead of big forecast events; the regions call trips.
	for _, e := range l.Events {
		switch {
		case e.Forecast && e.Grade && !e.Boss && !e.Hidden && e.T > 18 && math.Abs(e.MW) >= 400:
			msg := beritAhead[b.rng.Intn(len(beritAhead))]
			l.Radio = append(l.Radio, Line{T: e.T - 15, Who: "Berit", Text: fmt.Sprintf(msg, e.Label, b.clockAt(e.T))})
		case e.Kind == "trip" && !e.Boss:
			msg := tripCalls[b.rng.Intn(len(tripCalls))]
			l.Radio = append(l.Radio, Line{T: e.T + 0.8, Who: "Region", Text: fmt.Sprintf(msg, e.Label, int(e.MW))})
		case e.Boss && l.Boss != nil && len(l.Boss.Taunts) > 0 && b.rng.Float64() < 0.5:
			l.Radio = append(l.Radio, Line{T: e.T - 3, Who: l.Boss.Name, Text: l.Boss.Taunts[b.rng.Intn(len(l.Boss.Taunts))]})
		}
	}
	if l.Radio == nil {
		l.Radio = []Line{}
	}
	sort.SliceStable(l.Radio, func(i, j int) bool { return l.Radio[i].T < l.Radio[j].T })

	b.sizeHydro()

	// Score bound (before the difficulty multiplier), generous on purpose.
	graded, attacks := 0, 0
	for _, e := range l.Events {
		if e.Grade {
			graded++
		}
		if e.Counter != "" {
			attacks++
		}
	}
	max := l.Duration*scoring.GreenPerSec + float64(graded)*scoring.Perfect*scoring.ComboMax +
		float64(attacks)*scoring.Foiled + scoring.ClearBonus + 3*scoring.StarBonus
	if l.Boss != nil {
		max += scoring.BossBonus
	}
	l.MaxScore = int(math.Ceil(max*1.1/100) * 100)
	return *l
}

// interp evaluates a keyframe series at t.
func interp(pts []Point, t float64) float64 {
	if len(pts) == 0 {
		return 0
	}
	if t <= pts[0].T {
		return pts[0].MW
	}
	for i := 1; i < len(pts); i++ {
		if t <= pts[i].T {
			a, c := pts[i-1], pts[i]
			x := (t - a.T) / (c.T - a.T)
			x = x * x * (3 - 2*x)
			return a.MW + (c.MW-a.MW)*x
		}
	}
	return pts[len(pts)-1].MW
}

// NetDemand is demand minus nuclear, wind and solar (before events), the
// part that hydro and the other resources must cover.
func (l *Level) NetDemand(t float64) float64 {
	return interp(l.Demand, t) - l.Nuclear - interp(l.Wind, t) - interp(l.Solar, t)
}

// PeakExtra estimates the most extra demand that events can add at once
// (at the hardest difficulty), for sizing.
func (l *Level) PeakExtra() float64 {
	worst := 0.0
	for t := 0.0; t <= l.Duration; t += 1 {
		sum := 0.0
		for _, e := range l.Events {
			if e.Fake {
				continue
			}
			var v float64
			switch e.Kind {
			case "step":
				if t >= e.T && (e.Dur == 0 || t <= e.T+e.Ramp+e.Dur) {
					v = e.MW
				}
			case "spike":
				if t >= e.T && t <= e.T+e.Dur*2 {
					v = e.MW
				}
			case "bump":
				if t >= e.T && t <= e.T+e.Dur {
					v = e.MW
				}
			case "trip", "breaker":
				if t >= e.T && (e.Dur == 0 || t <= e.T+e.Dur) {
					v = e.MW
				}
			case "wind", "solar":
				if t >= e.T {
					v = -e.MW
				}
			case "botnet":
				if t >= e.T && t <= e.T+e.Dur {
					v = e.MW
				}
			}
			sum += v
		}
		if sum > worst {
			worst = sum
		}
	}
	return worst * 1.45
}

func (l *Level) find(id string) *LevelResource {
	for i := range l.Resources {
		if l.Resources[i].ID == id {
			return &l.Resources[i]
		}
	}
	return nil
}

// sizeHydro makes sure hydro can always cover the net demand plus the events
// together with the other firm resources, so that the game never asks for
// more power than the player could have had.
func (b *lb) sizeHydro() {
	l := &b.l
	h := l.find("hydro")
	if h == nil {
		return
	}
	peak, sum := 0.0, 0.0
	n := 0
	for t := 0.0; t <= l.Duration; t += 2 {
		v := l.NetDemand(t)
		if v > peak {
			peak = v
		}
		sum += math.Max(0, v)
		n++
	}
	firm := 0.0
	for _, r := range l.Resources {
		if r.ID == "gas" || r.ID == "import" {
			base, _ := ResourceByID(r.ID)
			c := base.Cap
			if r.Cap > 0 {
				c = r.Cap
			}
			firm += c
		}
	}
	need := peak + l.PeakExtra() - firm*0.8 + 400
	if h.Cap == 0 {
		base, _ := ResourceByID("hydro")
		h.Cap = base.Cap
	}
	if need > h.Cap {
		h.Cap = math.Ceil(need/500) * 500
	}
	if b.reservoir > 0 && n > 0 {
		avg := sum / float64(n)
		h.Energy = math.Round(avg * l.Duration * b.reservoir / h.Cap)
	}
}
