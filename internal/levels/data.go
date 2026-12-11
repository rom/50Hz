package levels

// Base resources. Values are game tuning loosely inspired by the Nordic
// grid, not engineering data.
var baseResources = []Resource{
	{ID: "battery", Name: "Battery", Short: "BAT", Kind: "storage", Cap: 500, Min: -500, Ramp: 4000, Energy: 40,
		Price: 0, Color: "#35e0ff", Icon: "battery",
		Catch: "Empties fast; recharge it when power is cheap.",
		Info:  "Instant in both directions. Set it below zero to recharge."},
	{ID: "dr", Name: "Demand response", Short: "DR", Kind: "flex", Cap: 400, Ramp: 400, Delay: 2, Energy: 30,
		Price: 220, Color: "#c38bff", Icon: "house",
		Catch: "Each use drains goodwill; overuse and households opt out.",
		Info:  "Households and industry pause loads for you. Two-second delay."},
	{ID: "import", Name: "Interconnector", Short: "ICX", Kind: "import", Cap: 1000, Min: -1000, Ramp: 220,
		Price: 70, Color: "#7ea8ff", Icon: "cable",
		Catch: "The neighbour can refuse when they are short too; prices change.",
		Info:  "Import from (or export to) the neighbours. About 5 s to full."},
	{ID: "gas", Name: "Gas turbine", Short: "GAS", Kind: "thermal", Cap: 1000, Ramp: 220, StartTime: 8,
		Price: 150, StartCost: 6, CO2: 0.45, Inertia: 4, Color: "#ff9f43", Icon: "flame",
		Catch: "Takes 8 s to light, costs money to start, and emits CO2.",
		Info:  "Fast once running. Lighting it costs a start fee."},
	{ID: "hydro", Name: "Hydro", Short: "HYD", Kind: "hydro", Cap: 8000, Ramp: 110,
		Price: 8, Inertia: 3.5, Color: "#2ee6a6", Icon: "dam",
		Catch: "Slow: about a minute from empty to full.",
		Info:  "Big, cheap and heavy. Ramp it before the forecast spike arrives."},
	{ID: "pumped", Name: "Pumped hydro", Short: "PMP", Kind: "pumped", Cap: 300, Min: -300, Ramp: 20, Energy: 120,
		Price: 3, Inertia: 3, Color: "#3fc1c9", Icon: "pump",
		Catch: "Slow, small, but it can also soak up surplus power.",
		Info:  "Pump water uphill when there is too much power; release it later."},
	{ID: "nuclear", Name: "Nuclear", Short: "NUC", Kind: "baseload", Cap: 6000, Ramp: 0,
		Price: 5, Inertia: 6, Color: "#ffe45c", Icon: "atom",
		Catch: "Can't follow load, and a trip removes 1,000+ MW at once.",
		Info:  "Runs flat out, all the time. Not yours to steer."},
	{ID: "wind", Name: "Wind", Short: "WND", Kind: "renewable", Cap: 0, Ramp: 600,
		Price: 0, Color: "#a6f0ff", Icon: "wind",
		Catch: "The weather decides. You can only curtail it.",
		Info:  "Free power. Lower the slider to curtail when there is too much."},
	{ID: "solar", Name: "Solar", Short: "SOL", Kind: "renewable", Cap: 0, Ramp: 800,
		Price: 0, Color: "#ffd166", Icon: "sun",
		Catch: "Follows the sun. You can only curtail it.",
		Info:  "Free power at noon, nothing at night."},
	{ID: "synth", Name: "Synthetic inertia", Short: "SYN", Kind: "inertia", Cap: 400, Ramp: 4000,
		Price: 40, Color: "#ff6fd8", Icon: "spark",
		Catch: "A subscription: costs money every second it is armed.",
		Info:  "Inverters that act like spinning mass. Slows fast falls (RoCoF)."},
}

var difficulties = []Difficulty{
	{ID: "super-easy", Name: "Super easy", Index: 0, EventScale: 0.5, FCRScale: 2.0, Inertia: 1.6, Speed: 0.8, Green: 0.16,
		Ramp: 1.4, BossHP: 0.6, Score: 0.5, Budget: 2.0, Ghost: true, Hint: "Gentle events, a strong safety net and a wide green band.", Color: "#7dffb0"},
	{ID: "easy", Name: "Easy", Index: 1, EventScale: 0.75, FCRScale: 1.5, Inertia: 1.3, Speed: 0.9, Green: 0.13,
		Ramp: 1.2, BossHP: 0.8, Score: 0.75, Budget: 1.5, Ghost: true, Hint: "Smaller events and more automatic reserve.", Color: "#b4ff6a"},
	{ID: "normal", Name: "Normal", Index: 2, EventScale: 1.0, FCRScale: 1.0, Inertia: 1.0, Speed: 1.0, Green: 0.10,
		Ramp: 1.0, BossHP: 1.0, Score: 1.0, Budget: 1.0, Ghost: true, Hint: "The control room as designed. 49.90 to 50.10 Hz is green.", Color: "#2ee6a6"},
	{ID: "hard", Name: "Hard", Index: 3, EventScale: 1.15, FCRScale: 0.85, Inertia: 0.9, Speed: 1.0, Green: 0.10,
		Ramp: 0.95, BossHP: 1.0, Score: 1.5, Budget: 0.85, Ghost: true, Hint: "Bigger events, extra surprises, thinner reserves.", Color: "#ffd166"},
	{ID: "super-hard", Name: "Super hard", Index: 4, EventScale: 1.3, FCRScale: 0.7, Inertia: 0.8, Speed: 1.05, Green: 0.09,
		Ramp: 0.9, BossHP: 1.05, Score: 2.0, Budget: 0.75, Ghost: true, Hint: "Low inertia and fast falls. Plan every move.", Color: "#ff9f43"},
	{ID: "insane", Name: "Insane", Index: 5, EventScale: 1.45, FCRScale: 0.55, Inertia: 0.7, Speed: 1.1, Green: 0.08,
		Ramp: 0.85, BossHP: 1.1, Score: 3.0, Budget: 0.6, Ghost: false, Hint: "No ghost needle, every surprise, a razor-thin band.", Color: "#ff4d6d"},
}

var scoring = Scoring{
	GreenPerSec: 10, YellowPerSec: 2,
	Perfect: 250, Good: 120, Wobble: 40,
	ComboStep: 0.1, ComboMax: 3,
	Foiled:    500,
	BossBonus: 4000, ClearBonus: 1000, StarBonus: 500,
}

// ResourceByID returns a base resource.
func ResourceByID(id string) (Resource, bool) {
	for _, r := range baseResources {
		if r.ID == id {
			return r, true
		}
	}
	return Resource{}, false
}
