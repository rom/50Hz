// Package levels holds the game's data: the resources, the six difficulty
// settings and the 40 campaign levels. The server sends it to the client as
// JSON (/api/levels) and uses it to check that submitted scores are
// plausible, so the client and the server always agree on the content.
package levels

// Point is a keyframe of a time series: T in real seconds from level start.
type Point struct {
	T  float64 `json:"t"`
	MW float64 `json:"mw"`
}

// Resource is the base definition of a power resource.
type Resource struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Short     string  `json:"short"`
	Kind      string  `json:"kind"`
	Cap       float64 `json:"cap"`       // MW
	Min       float64 `json:"min"`       // MW, negative for storage that can absorb
	Ramp      float64 `json:"ramp"`      // MW per second
	Delay     float64 `json:"delay"`     // seconds before output starts to follow
	StartTime float64 `json:"startTime"` // seconds to start from cold (gas)
	Energy    float64 `json:"energy"`    // seconds at full output (0 = unlimited)
	Price     float64 `json:"price"`     // € per MWh produced
	StartCost float64 `json:"startCost"` // k€ per start
	CO2       float64 `json:"co2"`       // tonnes per MWh
	Inertia   float64 `json:"inertia"`   // H in seconds (0 = none)
	Color     string  `json:"color"`
	Icon      string  `json:"icon"`
	Catch     string  `json:"catch"`
	Info      string  `json:"info"`
}

// LevelResource enables a resource in a level and overrides some values.
type LevelResource struct {
	ID     string  `json:"id"`
	Cap    float64 `json:"cap,omitempty"`
	Energy float64 `json:"energy,omitempty"`
	Locked bool    `json:"locked,omitempty"` // runs automatically, the player cannot change it
	Start  float64 `json:"start,omitempty"`  // initial set point (MW); hydro is balanced automatically
	New    bool    `json:"new,omitempty"`    // introduced in this level ("meet the plant")
}

// Event is one "note" of a level.
//
// Load events (step, spike, bump, ramp, wave) change demand. Generation
// events (trip, wind, solar) change supply. Market events (price, refuse,
// gasfail) change what resources can do. Attack events (spoof, freeze,
// botnet, setpoint, breaker, poison, ransom) are countered in the security
// panel.
type Event struct {
	T        float64 `json:"t"`
	Kind     string  `json:"kind"`
	MW       float64 `json:"mw,omitempty"`
	Ramp     float64 `json:"ramp,omitempty"`
	Dur      float64 `json:"dur,omitempty"`
	Label    string  `json:"label"`
	Icon     string  `json:"icon,omitempty"`
	Forecast bool    `json:"forecast,omitempty"` // shown on the forecast lane in advance
	Fuzzy    float64 `json:"fuzzy,omitempty"`    // timing uncertainty in seconds
	Target   string  `json:"target,omitempty"`   // resource affected (trip, setpoint, refuse, ransom)
	Sensors  []int   `json:"sensors,omitempty"`  // sensors affected (spoof, freeze)
	Offset   float64 `json:"offset,omitempty"`   // Hz offset of spoofed sensors / price factor
	Period   float64 `json:"period,omitempty"`   // botnet wave period
	MinDiff  int     `json:"minDiff,omitempty"`  // only from this difficulty index on
	Boss     bool    `json:"boss,omitempty"`     // an attack of the boss
	Fake     bool    `json:"fake,omitempty"`     // poisoned forecast: shown, never happens
	Hidden   bool    `json:"hidden,omitempty"`   // poisoned forecast: happens, not shown
	Counter  string  `json:"counter,omitempty"`  // security action that ends an attack
	Grade    bool    `json:"grade,omitempty"`    // graded Perfect/Good/Wobble/Shed
}

// Line is a radio message.
type Line struct {
	T    float64 `json:"t"`
	Who  string  `json:"who"`
	Text string  `json:"text"`
}

// Boss describes the adversary of a boss level.
type Boss struct {
	Name   string   `json:"name"`
	Title  string   `json:"title"`
	HP     float64  `json:"hp"`
	Art    string   `json:"art"`
	Color  string   `json:"color"`
	Mega   bool     `json:"mega,omitempty"`
	Taunts []string `json:"taunts"`
	Defeat string   `json:"defeat"`
}

// Grid holds the physical parameters of a level.
type Grid struct {
	Inertia    float64 `json:"inertia"`    // multiplier on the kinetic energy of spinning machines
	Damping    float64 `json:"damping"`    // load damping in % of load per Hz
	FCR        float64 `json:"fcr"`        // primary reserve MW (each direction)
	FCRGain    float64 `json:"fcrGain"`    // MW per Hz
	RoCoFLimit float64 `json:"rocofLimit"` // Hz/s at which RoCoF relays trip wind (0 = off)
	Noise      float64 `json:"noise"`      // MW of random demand wander
}

// Weather is shown on the briefing card and the top bar.
type Weather struct {
	Icon  string `json:"icon"`
	TempC int    `json:"tempC"`
	Wind  int    `json:"wind"` // m/s
	Text  string `json:"text"`
}

// Goals are the star goals besides surviving.
type Goals struct {
	Green  float64 `json:"green"`  // share of time in the green band
	Budget float64 `json:"budget"` // k€
}

// Music selects the procedural soundtrack of a level.
type Music struct {
	BPM   int    `json:"bpm"`
	Root  int    `json:"root"` // MIDI note of the tonic
	Scale string `json:"scale"`
	Style string `json:"style"`
	Seed  int    `json:"seed"`
}

// Level is one level of the campaign.
type Level struct {
	ID          int             `json:"id"`
	Chapter     int             `json:"chapter"`
	ChapterName string          `json:"chapterName"`
	Act         string          `json:"act"`
	Name        string          `json:"name"`
	Date        string          `json:"date"`
	Season      string          `json:"season"`
	Briefing    string          `json:"briefing"`
	Tip         string          `json:"tip"`
	Start       int             `json:"start"`     // clock at t=0, minutes after midnight
	ClockRate   float64         `json:"clockRate"` // game minutes per real second
	Duration    float64         `json:"duration"`  // real seconds
	Weather     Weather         `json:"weather"`
	Grid        Grid            `json:"grid"`
	Nuclear     float64         `json:"nuclear"` // MW of nuclear base load
	Demand      []Point         `json:"demand"`
	Wind        []Point         `json:"wind"`
	Solar       []Point         `json:"solar"`
	Resources   []LevelResource `json:"resources"`
	Events      []Event         `json:"events"`
	Radio       []Line          `json:"radio"`
	Boss        *Boss           `json:"boss,omitempty"`
	Security    bool            `json:"security,omitempty"` // the sensor and security panel is available
	Goals       Goals           `json:"goals"`
	Music       Music           `json:"music"`
	MaxScore    int             `json:"maxScore"` // upper bound before the difficulty multiplier
}

// Difficulty scales a level.
type Difficulty struct {
	ID         string  `json:"id"`
	Name       string  `json:"name"`
	Index      int     `json:"index"`
	EventScale float64 `json:"eventScale"` // size of load and generation events
	FCRScale   float64 `json:"fcrScale"`   // automatic reserve
	Inertia    float64 `json:"inertia"`    // inertia multiplier
	Speed      float64 `json:"speed"`      // simulation speed
	Green      float64 `json:"green"`      // half width of the green band in Hz
	Ramp       float64 `json:"ramp"`       // player ramp rate multiplier
	BossHP     float64 `json:"bossHP"`
	Score      float64 `json:"score"` // score multiplier
	Budget     float64 `json:"budget"`
	Ghost      bool    `json:"ghost"` // ghost needle available
	Hint       string  `json:"hint"`
	Color      string  `json:"color"`
}

// Scoring constants shared with the client.
type Scoring struct {
	GreenPerSec  float64 `json:"greenPerSec"`
	YellowPerSec float64 `json:"yellowPerSec"`
	Perfect      float64 `json:"perfect"`
	Good         float64 `json:"good"`
	Wobble       float64 `json:"wobble"`
	ComboStep    float64 `json:"comboStep"`
	ComboMax     float64 `json:"comboMax"`
	Foiled       float64 `json:"foiled"`
	BossBonus    float64 `json:"bossBonus"`
	ClearBonus   float64 `json:"clearBonus"`
	StarBonus    float64 `json:"starBonus"`
}

// Data is everything the client needs.
type Data struct {
	Version      int          `json:"version"`
	Resources    []Resource   `json:"resources"`
	Difficulties []Difficulty `json:"difficulties"`
	Scoring      Scoring      `json:"scoring"`
	Levels       []Level      `json:"levels"`
}
