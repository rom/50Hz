package levels

import "sync"

const (
	ch1 = "First Shift"
	ch2 = "Monday Morning"
	ch3 = "Cold Snap"
	ch4 = "Storm Season"
	ch5 = "Too Much Sun"
	ch6 = "Christmas Eve"
	ch7 = "Whispers"
	ch8 = "The Swarm"
	ch9 = "Breach"
	c10 = "Spinning Down"
	c11 = "Extremes"
	c12 = "Black Swan"
)

var (
	once     sync.Once
	campaign []Level
)

// All returns the 40 campaign levels.
func All() []Level {
	once.Do(func() { campaign = build() })
	return campaign
}

// Get returns level id (1-based).
func Get(id int) (Level, bool) {
	all := All()
	if id < 1 || id > len(all) {
		return Level{}, false
	}
	return all[id-1], true
}

// Difficulties returns the difficulty table.
func Difficulties() []Difficulty { return difficulties }

// DifficultyByID returns a difficulty.
func DifficultyByID(id string) (Difficulty, bool) {
	for _, d := range difficulties {
		if d.ID == id {
			return d, true
		}
	}
	return Difficulty{}, false
}

// GetData returns everything the client needs.
func GetData() Data {
	return Data{Version: 1, Resources: baseResources, Difficulties: difficulties, Scoring: scoring, Levels: All()}
}

func build() []Level {
	var out []Level
	add := func(b *lb) { out = append(out, b.finish()) }

	// ===================== YEAR 1 =====================

	// ---- Chapter 1: First Shift (summer night) ----
	add(newLevel(1, 1, ch1, "Hello, Needle", "Midsummer, Tuesday night", "summer", "23:50", 1, 120).
		brief("Your first night in the control room. One needle, one job: keep it at 50.00 Hz. The battery answers instantly; the gas turbine is slower but has stamina.",
			"Select a resource with 1-9 or {left} {right}, raise or lower it with {up} and {down}. On a touch screen, drag the card's slider.").
		weather("night", 16, 3, "Clear and calm").nuclear(4000).demand(9000, 120).wind(1500, 200).
		res("hydro:locked", "battery:new", "gas:new").
		grid(func(g *Grid) { g.FCR = 500; g.FCRGain = 5000 }).
		step("00:10", 250, 4, 0, "Dishwashers", "house").
		step("00:35", -200, 4, 0, "Street lights dim", "bulb").
		spike("01:00", 350, 18, "Night-shift kettles", "kettle").
		step("01:25", 300, 3, 20, "Server room test", "factory").
		say(2, "Berit", "Evening. I'm Berit. See the needle? Keep it in the green and nobody will ever know your name.").
		say(14, "Berit", "Dishwashers coming. Nudge the battery up a little when the needle dips.").
		say(50, "Berit", "Battery is a sprinter. When it runs, hand the load to gas, then bring the battery back to zero.").
		goals(0.85, 100).music("ambient", 84, 45, "dorian"))

	add(newLevel(2, 1, ch1, "Night Owls", "Midsummer, Wednesday night", "summer", "00:40", 1, 150).
		brief("Thousands of electric cars are set to start charging at 01:00 sharp. You can see it coming on the forecast lane at the bottom.",
			"Watch the lane: events scroll towards the NOW line. Raise power just before they arrive, not after.").
		weather("night", 14, 4, "Light breeze").nuclear(4000).demand(9500, 150).wind(1800, 300).
		res("hydro:locked", "battery", "gas").
		step("01:00", 700, 5, 0, "EV charging timers", "car").
		step("01:30", -300, 6, 0, "Laundry done", "house").
		spike("01:50", 400, 15, "Late match ends", "tv").
		trip(125, 300, "", "Small hydro unit", 30, 0).
		say(5, "Berit", "01:00 is the electric car hour. Everyone set their timers the same. Of course they did.").
		goals(0.88, 260).music("ambient", 90, 47, "minor"))

	add(newLevel(3, 1, ch1, "Sauna Saturday", "July, Saturday evening", "summer", "18:30", 1, 160).
		brief("Saturday evening: saunas heat up across the country and a football final is on TV. Late in the shift, something big might trip.",
			"Gas needs 8 seconds to light. If you expect to need it, start it early at low output.").
		weather("sun", 22, 3, "Warm, clear sky").nuclear(4500).demand(10000, 200).wind(1400, 300).solar(1500).
		res("hydro:locked", "battery", "gas").
		step("19:00", 500, 10, 40, "Saunas heating", "sauna").
		bump("19:20", 600, 30, "Electric grills", "flame").
		spike("19:45", 500, 14, "Final whistle", "tv").
		trip(135, 800, "nuclear", "Nuclear unit trip", 0, 0).
		say(100, "Berit", "Quiet now. Too quiet. Keep the battery charged; I have a feeling.").
		goals(0.88, 220).music("chill", 96, 45, "dorian"))

	// ---- Chapter 2: Monday Morning (autumn) ----
	add(newLevel(4, 2, ch2, "Dawn Patrol", "October, Monday", "autumn", "05:45", 1, 180).
		brief("The morning ramp: the whole country wakes up. Hydro is yours now. It is big and cheap, but slow, so you must start it before demand climbs.",
			"Hydro takes about a minute from empty to full. Lead the ramp: raise hydro a little ahead of the curve on the lane.").
		weather("cloud", 6, 6, "Overcast, mild").nuclear(6000).demand(12000, 150).wind(2200, 400).solar(300).
		res("hydro:new", "battery", "gas").
		ramp("06:00", 2500, 90, "Morning ramp", "sunrise").
		step("07:15", 300, 3, 0, "Trams start", "tram").
		spike("07:40", 350, 15, "School kettles", "kettle").
		trip(160, 400, "", "Line trip west", 25, 1).
		say(4, "Berit", "Monday. Hydro is your main tool from today. It is a cargo ship, not a speedboat.").
		goals(0.88, 100).music("synthwave", 100, 48, "minor"))

	add(newLevel(5, 2, ch2, "Coffee O'Clock", "October, Monday", "autumn", "06:30", 1, 180).
		brief("At 07:00 the whole country presses the kettle button at once. Ramp hydro early and arm the battery for the spike itself.",
			"Arm a resource with {arm} (or the ARM button): it fires automatically when the needle drops below the trigger, or when you press {fire}.").
		weather("rain", 7, 7, "Drizzle").nuclear(6000).demand(13000, 150).wind(2000, 400).solar(200).
		res("hydro", "battery", "gas").
		ramp("06:40", 2000, 60, "Morning ramp", "sunrise").
		step("07:00", 600, 2, 12, "07:00 coffee", "kettle").
		spike("07:30", 450, 14, "Second cup", "kettle").
		trip(155, 600, "", "Line trip north", 0, 0).
		say(140, "Berit", "That went well. Don't get comfortable; the north has been crackling all night.").
		goals(0.9, 110).music("synthwave", 104, 50, "dorian"))

	add(newLevel(6, 2, ch2, "Factory Whistle", "October, Wednesday", "autumn", "11:00", 1, 180).
		brief("Factories change shifts, the country eats lunch and a paper mill restarts. Each event has its own shape: steps, bumps and spikes.",
			"After a spike, hand the load back from the battery to hydro so the battery is ready for the next one.").
		weather("cloud", 9, 5, "Grey").nuclear(6000).demand(14000, 200).wind(2400, 400).solar(900).
		res("hydro", "battery", "gas").
		step("11:20", -400, 3, 15, "Shift change", "factory").
		bump("11:55", 800, 40, "Lunch", "food").
		step("12:40", 500, 6, 0, "Paper mill restarts", "factory").
		spike("13:20", 380, 14, "Afternoon coffee", "kettle").
		trip(150, 500, "gas", "Gas unit trip", 0, 2).
		goals(0.9, 110).music("techno", 112, 45, "minor"))

	add(newLevel(7, 2, ch2, "Rush Hour", "October, Friday", "autumn", "16:00", 1, 210).
		brief("Friday evening: commuters come home, ovens go on and the evening peak builds like a wave. Something will trip, so keep reserves free.",
			"The automatic reserve (FCR) catches falls but never brings you back to 50.00. That's your job, and it frees the reserve for the next hit.").
		weather("cloud", 5, 8, "Windy, dusk").nuclear(6000).demand(14500, 200).wind(2600, 500).solar(400).
		res("hydro", "battery", "gas").
		ramp("16:20", 1500, 60, "Evening ramp", "sunset").
		bump("17:10", 2200, 80, "Cooking peak", "food").
		spike("18:35", 500, 15, "Dinner kettles", "kettle").
		trip(120, 700, "", "Line trip east", 40, 0).
		trip(185, 400, "", "Transformer fault", 0, 2).
		goals(0.88, 140).music("synthwave", 110, 43, "minor"))

	// ---- Chapter 3: Cold Snap (January) ----
	add(newLevel(8, 3, ch3, "Minus Thirty", "January, Tuesday", "winter", "15:00", 1, 180).
		brief("A cold front sweeps in from the north at -30 °C. Heaters everywhere. The reservoir is low this winter and you now have an interconnector to the neighbours.",
			"Imports cost money and take about 5 s to arrive. The hydro reservoir gauge shows how much water is left: don't empty it.").
		weather("snow", -30, 4, "Arctic cold").nuclear(6000).demand(19000, 250).wind(900, 200).solar(100).
		res("hydro", "battery", "gas", "import:new").lowReservoir(1.15).
		coldFront(30, 1500, 100, 20).
		step("16:00", 600, 6, 0, "Street lights + heaters", "bulb").
		bump("16:40", 1200, 45, "Commuters home", "house").
		trip(150, 600, "", "Frozen line", 30, 1).
		say(3, "Berit", "Minus thirty. The reservoir is low, so lean on imports when they're cheap.").
		goals(0.88, 220).music("ambient", 92, 50, "phrygian"))

	add(newLevel(9, 3, ch3, "Neighbours", "January, Thursday", "winter", "16:30", 1, 210).
		brief("The evening peak in deep cold. Import prices jump, and later the neighbour stops exporting because they are short themselves.",
			"When the neighbour refuses, the import vanishes at once. Don't lean on a single resource.").
		weather("snow", -24, 6, "Cold, light snow").nuclear(6000).demand(20000, 250).wind(1200, 300).
		res("hydro", "battery", "gas", "import").lowReservoir(1.2).
		bump("17:00", 2000, 80, "Evening peak", "food").
		price(50, 3, "Import price x3").
		refuse(110, 40, "Neighbour stops exports").
		spike("17:50", 500, 14, "Late dinner kettles", "kettle").
		trip(170, 800, "", "Line trip south", 0, 0).
		price(150, 1, "Import price normal").
		say(45, "Market", "Import prices tripled. Every MW from abroad hurts now.").
		goals(0.86, 260).music("darksynth", 108, 45, "phrygian"))

	add(newLevel(10, 3, ch3, "The Kettle Kraken", "January, the big final", "winter", "19:30", 1, 240).
		brief("BOSS: The whole nation watches the final at -25 °C. At half-time and the final whistle, millions of kettles switch on together, and the Kettle Kraken feeds on every wobble.",
			"Defeat the boss by keeping the needle green and hitting its attacks cleanly. If time runs out while it is still alive, it escapes.").
		weather("snow", -25, 5, "Freezing, still").nuclear(6000).demand(19500, 200).wind(1000, 300).
		res("hydro", "battery", "gas", "import").
		boss(Boss{Name: "Kettle Kraken", Title: "Devourer of Half-Times", HP: 100, Art: "kraken", Color: "#4dd2ff",
			Taunts: []string{"Blub. Every kettle is mine.", "Boil, little grid, boil!", "I can hear your hum going flat...", "Half-time is MY time."},
			Defeat: "The Kraken sinks back into the cold sea, steam trailing from its tentacles."}).
		step("20:00", -400, 5, 40, "Kick-off: everyone sits down", "tv").
		bossHit(55, "spike", 500, 2, 10, "Tentacle").
		bossHit(80, "spike", 600, 2, 10, "Tentacle").
		bossHit(105, "spike", 1200, 2, 16, "HALF-TIME KETTLES").
		bossHit(140, "step", 500, 2, 12, "Tentacle").
		trip(150, 900, "nuclear", "Nuclear trip in the cold", 0, 1).
		bossHit(170, "spike", 700, 2, 10, "Tentacle").
		bossHit(200, "spike", 1100, 2, 16, "FINAL WHISTLE").
		bossHit(222, "spike", 600, 2, 10, "Tentacle").
		say(2, "Berit", "Big final tonight. I brought extra coffee. Ironic, I know.").
		goals(0.85, 300).music("boss", 128, 45, "minor"))

	// ---- Chapter 4: Storm Season (November) ----
	add(newLevel(11, 4, ch4, "Gale Warning", "November, Monday", "autumn", "10:00", 1, 180).
		brief("A gale is coming. Wind output will drop and surge, but the forecast only gives a window, not a time. Fuzzy bands on the lane show the uncertainty.",
			"For fuzzy events, have a fast resource armed rather than guessing the exact moment.").
		weather("wind", 7, 18, "Gale, 18 m/s").nuclear(6000).demand(15000, 200).wind(4000, 700).solar(300).
		res("hydro", "battery", "gas", "import").
		windFront(45, -1800, 25, 20, "Wind front").
		windFront(100, 1200, 20, 15, "Gust surge").
		windFront(150, -1500, 8, 15, "Storm cut-out").
		trip(130, 500, "", "Tree on line", 25, 2).
		goals(0.86, 180).music("darksynth", 116, 50, "minor"))

	add(newLevel(12, 4, ch4, "Trees on the Line", "November, Tuesday", "autumn", "13:00", 1, 180).
		brief("The storm is felling trees onto transmission lines. None of these trips are on the forecast. Keep fast reserves free and react.",
			"After every trip: battery first, then hydro or gas to take over, then battery back to zero.").
		weather("storm", 5, 22, "Storm").nuclear(6000).demand(15500, 200).wind(3000, 900).
		res("hydro", "battery", "gas", "import").
		trip(35, 600, "", "Line 2 west", 30, 0).
		trip(80, 900, "", "Line 4 north", 40, 0).
		bump("14:50", 700, 30, "Afternoon peak", "food").
		trip(140, 500, "", "Line 7 coast", 0, 0).
		trip(165, 700, "", "Line 1 central", 0, 3).
		goals(0.84, 200).music("industrial", 120, 45, "phrygian"))

	add(newLevel(13, 4, ch4, "Cascade", "November, Wednesday night", "autumn", "21:00", 1, 190).
		brief("A storm cascade: each trip makes the next one more likely. When the first breaker clicks, brace for more.",
			"Don't spend all your battery on the first trip of a cascade.").
		weather("storm", 4, 24, "Violent storm").nuclear(6000).demand(14000, 200).wind(3500, 900).
		res("hydro", "battery", "gas", "import").
		step("21:30", 500, 6, 0, "Late heating", "house").
		trip(70, 400, "", "Line 3 west", 0, 0).
		trip(82, 500, "", "Line 5 west", 0, 0).
		trip(95, 600, "", "Substation Ost", 40, 0).
		windFront(120, -1200, 10, 10, "Wind farms cut out").
		trip(160, 500, "", "Line 9", 0, 3).
		goals(0.84, 220).music("industrial", 124, 43, "phrygian"))

	add(newLevel(14, 4, ch4, "Nuclear Night", "November, Thursday night", "autumn", "02:30", 1, 180).
		brief("The quietest hour of the night, and the biggest single risk: a nuclear reactor carrying 1,300 MW. If it trips, you have seconds.",
			"Keep the battery near full and gas warm. Arm the battery with a low trigger and it will fire by itself.").
		weather("night", 3, 8, "Calm, cold").nuclear(7000).demand(11000, 150).wind(2400, 400).
		res("hydro", "battery", "gas", "import").
		trip(30, 1300, "nuclear", "REACTOR SCRAM", 0, 0).
		step("03:40", 700, 5, 0, "EV timers", "car").
		spike("04:30", 400, 14, "Bakeries start", "food").
		trip(155, 500, "", "Line trip", 25, 3).
		say(4, "Berit", "Reactor 3 has been humming oddly all night. Keep that battery full.").
		goals(0.86, 180).music("ambient", 88, 41, "minor"))

	// ---- Chapter 5: Too Much Sun (May) ----
	add(newLevel(15, 5, ch5, "Solar Noon", "May, Ascension Day", "spring", "10:30", 1, 180).
		brief("A sunny holiday: solar floods in, demand is low and the needle wants to go UP. Over-frequency is just as dangerous. Curtail solar and wind, pump water uphill, export, and charge the battery.",
			"Lowering wind or solar curtails them. Set pumped hydro and the battery below zero to absorb power.").
		weather("sun", 19, 7, "Sunny holiday").nuclear(5000).demand(11000, 200).wind(2500, 500).solar(3500).
		res("hydro", "battery", "gas", "import", "pumped:new", "solar:new", "wind").
		solarFront(60, 1200, 15, 15, "Clouds clear").
		step("12:00", -600, 6, 30, "Holiday lunch picnic", "food").
		loadDrop(140, 500, "Smelter drops off", 0, 0).
		goals(0.84, 120).music("chill", 100, 52, "lydian"))

	add(newLevel(16, 5, ch5, "Sunset Cliff", "May, Friday", "spring", "19:30", 1, 180).
		brief("All afternoon solar carried the country. At sunset it fades away within minutes, right as the evening peak arrives.",
			"Pre-charge the battery while solar is plentiful, and have hydro climbing before the sun goes.").
		weather("sun", 15, 5, "Golden evening").nuclear(5000).demand(11000, 150).wind(2200, 400).solar(2600).
		res("hydro", "battery", "gas", "import", "pumped", "solar", "wind").
		solarFront(60, -2000, 40, 5, "Sunset").
		bump("20:50", 800, 40, "Evening TV", "tv").
		windFront(140, -800, 15, 15, "Wind dies down").
		goals(0.86, 150).music("synthwave", 102, 47, "dorian"))

	add(newLevel(17, 5, ch5, "Low Inertia", "May, Sunday noon", "spring", "12:00", 1, 180).
		brief("Two reactors are refuelling, the sun and wind do the work, and almost no heavy machines spin. Frequency now moves frighteningly fast. Watch the RoCoF arc around the dial.",
			"With low inertia, there is no time to think after a trip. Arm the battery and pre-start gas.").
		weather("sun", 17, 9, "Sunny, breezy").nuclear(2000).demand(11000, 150).wind(3200, 600).solar(4000).
		res("hydro", "battery:cap=800", "gas", "import", "pumped", "solar", "wind").
		grid(func(g *Grid) { g.Inertia = 0.7; g.RoCoFLimit = 1.0 }).
		trip(50, 600, "", "Line trip", 0, 0).
		windFront(90, -900, 10, 10, "Gust lull").
		trip(130, 800, "", "Interconnector fault", 0, 0).
		loadDrop(165, 400, "Rail network trips", 0, 2).
		goals(0.82, 160).music("techno", 118, 50, "lydian"))

	// ---- Chapter 6: Christmas Eve ----
	add(newLevel(18, 6, ch6, "Herring and Glögg", "24 December, morning", "winter", "11:00", 1, 180).
		brief("Christmas Eve. Ovens with hams, pots of glögg and lights in every window. Everything happens at once, and everyone eats at the same time.",
			"Lots of overlapping events: use hydro for the slow ones and the battery for the spikes.").
		weather("snow", -8, 3, "Snowing gently").nuclear(6000).demand(16000, 200).wind(1500, 300).
		res("hydro", "battery", "gas", "import", "dr:new").
		bump("11:30", 1000, 50, "Hams in the oven", "food").
		spike("12:00", 600, 14, "Glögg on the stove", "kettle").
		step("12:30", -500, 6, 30, "Everyone at church", "bell").
		spike("13:30", 700, 14, "Christmas coffee", "kettle").
		trip(160, 500, "", "Ice on line", 25, 1).
		say(3, "Berit", "Christmas Eve. New tool: demand response. Households will pause their loads for you, but don't abuse their goodwill.").
		goals(0.87, 200).music("chill", 96, 50, "major"))

	add(newLevel(19, 6, ch6, "The Three O'Clock Cartoon", "24 December, afternoon", "winter", "14:40", 1, 200).
		brief("At 15:00 the whole nation sits down to watch the same Christmas cartoon. Demand drops. When it ends, every kettle in the country switches on.",
			"A drop is as dangerous as a spike: lower hydro for the cartoon, then have it climbing before the end.").
		weather("snow", -6, 2, "Snowy and still").nuclear(6000).demand(16500, 150).wind(1300, 300).
		res("hydro", "battery", "gas", "import", "dr").
		step("15:00", -800, 5, 55, "Cartoon starts", "tv").
		spike("16:00", 1400, 18, "Cartoon ends: kettles!", "kettle").
		bump("16:40", 1200, 50, "Christmas dinner", "food").
		trip(175, 600, "", "Overloaded transformer", 0, 2).
		goals(0.86, 220).music("chill", 100, 48, "major"))

	add(newLevel(20, 6, ch6, "The Storm King", "Christmas Day, storm Gudrun", "winter", "13:00", 1, 260).
		brief("BOSS: A Christmas hurricane with a crown of lightning. The Storm King hurls gusts that shut down wind farms and breaks lines in rhythm. Survive and defeat him.",
			"Wind farms shut down in extreme wind: when the gusts come, wind output falls, not rises.").
		weather("storm", 2, 30, "Hurricane").nuclear(6000).demand(16000, 200).wind(4500, 900).
		res("hydro", "battery", "gas", "import", "dr").
		boss(Boss{Name: "Storm King", Title: "Breaker of Lines", HP: 100, Art: "storm", Color: "#9d7bff",
			Taunts: []string{"Bow before the gale!", "Your lines are kindling.", "I break what you build.", "Hear the thunder? That's your grid."},
			Defeat: "The Storm King's crown shatters into harmless sleet. The wind turbines start turning again."}).
		bossHit(30, "wind", -900, 6, 0, "Gust cut-out").
		bossHit(55, "trip", 600, 0, 30, "Lightning strike").
		bossHit(80, "wind", 700, 8, 0, "Calm eye").
		bossHit(100, "trip", 800, 0, 35, "Lightning strike").
		bossHit(130, "wind", -1200, 6, 0, "Gust cut-out").
		bump("15:40", 1000, 40, "Christmas dinner", "food").
		bossHit(180, "trip", 700, 0, 0, "Thunderbolt").
		bossHit(205, "wind", -800, 5, 0, "Hurricane gust").
		bossHit(230, "trip", 900, 0, 20, "CROWN OF LIGHTNING").
		goals(0.82, 320).music("boss", 132, 43, "phrygian"))

	// ===================== YEAR 2: UNDER PRESSURE =====================

	// ---- Chapter 7: Whispers (sensors) ----
	add(newLevel(21, 7, ch7, "Liar on Line 4", "Year 2, March", "spring", "10:00", 1, 180).
		brief("Year 2. Someone is inside the network. Your main needle is the average of five sensors around the grid, and one of them is about to lie. Open the security panel ({security}) to compare them.",
			"A lying sensor disagrees with the others, and the balance bar won't match the needle. The hum is wired separately: trust your ears. Mark the liar untrusted.").
		weather("cloud", 4, 6, "Overcast").nuclear(6000).demand(14000, 200).wind(2500, 400).solar(800).
		res("hydro", "battery", "gas", "import", "dr").
		spoof(40, 45, -0.35, 3).
		step("11:40", 500, 6, 0, "Shopping centres open", "house").
		spoof(115, 40, 0.3, 1).
		trip(160, 500, "", "Line trip", 20, 2).
		say(2, "SOC", "Security operations here. We see odd traffic near substation 4. Keep an eye on the sensor panel.").
		goals(0.86, 160).music("darksynth", 104, 45, "minor"))
	out[len(out)-1].Security = true

	add(newLevel(22, 7, ch7, "Frozen", "Year 2, March", "spring", "14:00", 1, 180).
		brief("The needle sits perfectly at 50.00 Hz. Real grids are never that calm. When the instruments freeze, the hum still tells the truth.",
			"If the needle is still but the hum wobbles, switch off the frozen sensors in the security panel.").
		weather("cloud", 6, 5, "Grey").nuclear(6000).demand(14500, 200).wind(2300, 400).solar(700).
		res("hydro", "battery", "gas", "import", "dr").
		freeze(50, 50, 0, 1, 2).
		trip(65, 700, "", "Line trip", 0, 0).
		bump("16:00", 900, 40, "School's out", "house").
		freeze(150, 25, 2, 3, 4).
		goals(0.84, 180).music("darksynth", 108, 47, "phrygian"))
	out[len(out)-1].Security = true

	add(newLevel(23, 7, ch7, "Poisoned Forecast", "Year 2, April", "spring", "06:30", 1, 190).
		brief("The forecast feed has been tampered with. It will show a spike that never comes, and hide one that does.",
			"If the forecast disagrees with the calendar and the weather, mark it unreliable in the security panel and play by instruments.").
		weather("rain", 8, 6, "Rain").nuclear(6000).demand(13500, 200).wind(2400, 400).solar(400).
		res("hydro", "battery", "gas", "import", "dr").
		ramp("06:40", 1600, 60, "Morning ramp", "sunrise").
		poison(70, 80, 100, 125, 800).
		spoof(150, 30, -0.3, 2).
		goals(0.84, 180).music("darksynth", 110, 45, "minor"))
	out[len(out)-1].Security = true

	// ---- Chapter 8: The Swarm (botnets, setpoints) ----
	add(newLevel(24, 8, ch8, "Smart Plugs", "Year 2, May", "spring", "18:00", 1, 180).
		brief("Thousands of hacked smart plugs switch on and off in perfect rhythm. Natural demand is never that regular.",
			"Spot the rhythm on the lane, counter-phase with the battery, then block the botnet in the security panel.").
		weather("cloud", 12, 5, "Mild").nuclear(5000).demand(12500, 200).wind(2600, 400).solar(1400).
		res("hydro", "battery", "gas", "import", "dr", "pumped").
		botnet(45, 45, 450, 6).
		bump("19:30", 700, 40, "Dinner", "food").
		trip(105, 500, "", "Line trip", 20, 0).
		botnet(125, 40, 550, 4).
		goals(0.82, 180).music("techno", 124, 45, "phrygian"))
	out[len(out)-1].Security = true

	add(newLevel(25, 8, ch8, "Cold Swarm", "Year 2, November", "autumn", "17:00", 1, 200).
		brief("Cold evening, high demand, and the botnet is back, this time while a sensor lies to you.",
			"Two attacks can overlap. Deal with the one that moves the needle most first.").
		weather("snow", -12, 7, "Cold wind").nuclear(6000).demand(18000, 200).wind(1800, 400).
		res("hydro", "battery", "gas", "import", "dr").
		bump("17:20", 1200, 60, "Evening peak", "food").
		botnet(60, 50, 500, 5).
		spoof(90, 40, -0.4, 0).
		trip(150, 700, "", "Line trip", 0, 1).
		botnet(165, 30, 600, 3).
		goals(0.82, 260).music("industrial", 122, 43, "phrygian"))
	out[len(out)-1].Security = true

	add(newLevel(26, 8, ch8, "Phantom Plant", "Year 2, December", "winter", "08:00", 1, 190).
		brief("A plant reports that it is ramping up, but frequency keeps falling. Its telemetry is fake.",
			"If a resource's slider rises but the balance bar does not move, switch that plant to manual mode in the security panel.").
		weather("snow", -9, 4, "Snow").nuclear(6000).demand(17000, 200).wind(1500, 300).
		res("hydro", "battery", "gas", "import", "dr").
		step("08:20", 800, 6, 0, "Offices open", "factory").
		setpoint(40, 70, "gas").
		trip(70, 600, "", "Line trip", 0, 0).
		setpoint(130, 40, "hydro").
		spike("10:50", 500, 14, "Fika", "kettle").
		goals(0.82, 240).music("darksynth", 112, 50, "minor"))
	out[len(out)-1].Security = true

	// ---- Chapter 9: Breach ----
	add(newLevel(27, 9, ch9, "Open Breakers", "Year 2, January", "winter", "20:00", 1, 190).
		brief("Lines open that you never touched. No weather on the map, no fault report: someone has remote access to a substation.",
			"Cut the substation's remote access in the security panel. It ends the attack, but you lose remote control of that substation for the rest of the level.").
		weather("night", -14, 3, "Clear, cold").nuclear(6000).demand(17500, 200).wind(1800, 300).
		res("hydro", "battery", "gas", "import", "dr").
		breaker(40, 60, 500, 15).
		spike("21:20", 450, 14, "Late news ends", "tv").
		bump("21:50", 900, 40, "Late heating", "house").
		breaker(140, 40, 600, 10).
		goals(0.82, 250).music("industrial", 126, 45, "phrygian"))
	out[len(out)-1].Security = true

	add(newLevel(28, 9, ch9, "Double Trouble", "Year 2, February", "winter", "07:00", 1, 200).
		brief("The attacker tries everything at once and hides it inside the morning ramp.",
			"Attacks love to hide inside natural events. Check the sensor panel whenever something feels off.").
		weather("snow", -10, 6, "Cold, windy").nuclear(6000).demand(16000, 200).wind(2200, 500).
		res("hydro", "battery", "gas", "import", "dr").
		ramp("07:10", 2000, 60, "Morning ramp", "sunrise").
		spoof(55, 40, -0.35, 4).
		botnet(80, 40, 500, 5).
		trip(110, 700, "", "Line trip", 0, 0).
		setpoint(140, 40, "import").
		spike("09:50", 500, 14, "Coffee", "kettle").
		goals(0.8, 280).music("techno", 128, 43, "minor"))
	out[len(out)-1].Security = true

	add(newLevel(29, 9, ch9, "Ransom Night", "Year 2, March", "spring", "22:00", 1, 190).
		brief("Ransomware in the control room. Dispatch panels go dark one by one, with a countdown and a ransom note.",
			"Switch the dark panels to manual backup in the security panel. Manual mode is safe, but slower to ramp.").
		weather("rain", 3, 8, "Rain").nuclear(6000).demand(13000, 200).wind(2600, 500).
		res("hydro", "battery", "gas", "import", "dr").
		ransom(40, 80, "gas", "import").
		trip(60, 600, "", "Line trip", 30, 0).
		step("23:30", 500, 5, 0, "Night shift starts", "factory").
		ransom(120, 50, "hydro").
		spike("00:40", 500, 14, "Midnight snacks", "kettle").
		goals(0.82, 220).music("darksynth", 116, 41, "phrygian"))
	out[len(out)-1].Security = true

	add(newLevel(30, 9, ch9, "NULLWAVE", "Year 2, the attack", "winter", "18:00", 1, 270).
		brief("BOSS: The attacker shows their face. NULLWAVE spoofs, freezes, swarms and opens breakers in a coordinated campaign. Every counter you land hurts them.",
			"Every attack has a tell on screen and in the sound. Foiled attacks deal heavy damage to the boss.").
		weather("snow", -15, 6, "Cold").nuclear(6000).demand(17000, 200).wind(2000, 400).
		res("hydro", "battery", "gas", "import", "dr").
		boss(Boss{Name: "NULLWAVE", Title: "The Ghost in the SCADA", HP: 140, Art: "nullwave", Color: "#ff2e88",
			Taunts: []string{"Can you trust your eyes?", "I am in your sensors.", "0x50 0x48 0x7A... goodbye.", "Your needle belongs to me.", "Patch faster."},
			Defeat: "NULLWAVE's signal dissolves into static. The SOC traces them, and the lights stay on."}).
		spoof(25, 35, -0.4, 2).
		bossHit(50, "spike", 600, 2, 12, "Payload").
		botnet(70, 40, 550, 4).
		freeze(115, 35, 0, 1, 3).
		bossHit(120, "trip", 700, 0, 30, "Malicious trip").
		breaker(160, 45, 500, 12).
		setpoint(185, 45, "gas").
		bossHit(215, "spike", 900, 2, 14, "ZERO DAY").
		spoof(235, 30, 0.45, 4).
		goals(0.8, 350).music("boss", 136, 45, "phrygian"))
	out[len(out)-1].Security = true

	// ===================== 2040: THE FUTURE GRID =====================

	// ---- Chapter 10: Spinning Down ----
	add(newLevel(31, 10, c10, "Spinning Down", "2040, April", "spring", "11:00", 1, 180).
		brief("2040. Most heavy spinning machines are gone; wind, sun and batteries run the country. Synthetic inertia inverters can make the grid feel heavier, for a subscription.",
			"Arm synthetic inertia before expected trips: it slows the fall so you have time to act. It costs money every second it runs.").
		weather("wind", 9, 11, "Breezy, bright").nuclear(1500).demand(14000, 200).wind(6000, 900).solar(3500).
		res("hydro", "battery:cap=1200", "gas", "import", "dr", "synth:new", "wind", "solar").
		grid(func(g *Grid) { g.Inertia = 0.5; g.RoCoFLimit = 1.0 }).
		trip(45, 900, "", "Offshore cable trip", 0, 0).
		windFront(90, -1500, 12, 12, "Wind lull").
		trip(140, 800, "", "Converter station", 0, 0).
		goals(0.82, 200).music("future", 120, 50, "lydian"))

	add(newLevel(32, 10, c10, "Battery Republic", "2040, June", "summer", "16:00", 1, 190).
		brief("Big batteries everywhere, and wind that cannot make up its mind. Volatile, fast and cheap if you play it right.",
			"Use the battery to smooth wind swings and recharge it during gusts.").
		weather("wind", 18, 13, "Gusty").nuclear(1500).demand(13000, 200).wind(7000, 1400).solar(2500).
		res("hydro", "battery:cap=1500", "import", "dr", "synth", "wind", "solar", "pumped").
		grid(func(g *Grid) { g.Inertia = 0.5; g.RoCoFLimit = 1.1 }).
		windFront(30, -1500, 8, 10, "Gust lull").
		windFront(60, 1800, 8, 10, "Gust").
		windFront(95, -2000, 8, 10, "Front passes").
		bump("17:50", 900, 40, "EV fleet charging", "car").
		trip(160, 700, "", "Converter trip", 0, 1).
		goals(0.8, 160).music("future", 124, 52, "dorian"))

	add(newLevel(33, 10, c10, "Heat Dome", "2040, July", "summer", "13:00", 1, 190).
		brief("A heat dome over Scandinavia: air conditioners hum in Stockholm and the reservoirs are low after a dry spring.",
			"Water is scarce: save hydro for the peaks and use imports and the battery for the rest.").
		weather("heat", 34, 2, "Heatwave").nuclear(1500).demand(15000, 300).wind(1500, 400).solar(5000).
		res("hydro", "battery:cap=1200", "gas", "import", "dr", "synth", "solar").lowReservoir(1.1).
		grid(func(g *Grid) { g.Inertia = 0.6; g.RoCoFLimit = 1.0 }).
		bump("14:00", 1500, 60, "AC peak", "sun").
		solarFront(90, -1500, 15, 15, "Thunderclouds").
		trip(130, 800, "", "Line sags in the heat", 0, 0).
		bump("15:50", 900, 30, "Afternoon cooling", "sun").
		goals(0.8, 240).music("future", 116, 48, "mixolydian"))

	add(newLevel(34, 10, c10, "Dunkelflaute", "2040, January", "winter", "15:30", 1, 200).
		brief("Dark doldrums: no sun, no wind, freezing cold, for days. Everything rests on hydro, imports and whatever you saved.",
			"With no renewables, imports and hydro carry the load. Watch the import price and the reservoir.").
		weather("fog", -18, 1, "Still, dark, freezing").nuclear(1500).demand(19000, 250).wind(400, 100).
		res("hydro", "battery:cap=1200", "gas", "import:cap=2000", "dr", "synth").lowReservoir(1.15).
		grid(func(g *Grid) { g.Inertia = 0.7 }).
		bump("16:30", 1800, 70, "Evening peak", "food").
		price(60, 2.5, "Import price x2.5").
		refuse(120, 30, "Neighbour short too").
		trip(160, 700, "", "Frozen switchgear", 0, 1).
		goals(0.8, 380).music("ambient", 96, 45, "minor"))

	// ---- Chapter 11: Extremes ----
	add(newLevel(35, 11, c11, "Hydrogen Rush", "2040, March", "spring", "09:00", 1, 190).
		brief("Giant electrolysers make green hydrogen when power is cheap, and switch off in big blocks when it isn't. They are huge loads that come and go.",
			"Electrolyser blocks are 700-900 MW steps, both up and down. Lead with hydro and use the battery for the edges.").
		weather("wind", 6, 12, "Windy").nuclear(1500).demand(15000, 200).wind(6500, 1000).solar(2000).
		res("hydro", "battery:cap=1200", "gas", "import", "dr", "synth", "wind", "solar").
		grid(func(g *Grid) { g.Inertia = 0.55; g.RoCoFLimit = 1.0 }).
		step("09:30", 800, 3, 40, "Electrolyser block on", "factory").
		step("10:30", -900, 3, 30, "Electrolysers off", "factory").
		step("11:20", 900, 3, 0, "Electrolyser block on", "factory").
		windFront(130, -1500, 10, 10, "Wind lull").
		trip(170, 800, "", "Converter trip", 0, 1).
		goals(0.8, 220).music("future", 126, 50, "dorian"))

	add(newLevel(36, 11, c11, "Data Centre Valley", "2040, October", "autumn", "20:00", 1, 190).
		brief("The north is full of AI data centres. When a training run starts or a site fails over, hundreds of megawatts jump at once.",
			"Data centre steps are instant and large. Keep the battery armed all the time.").
		weather("night", 5, 7, "Cold and clear").nuclear(3000).demand(16000, 200).wind(4000, 700).
		res("hydro", "battery:cap=1200", "gas", "import", "dr", "synth").
		grid(func(g *Grid) { g.Inertia = 0.6; g.RoCoFLimit = 1.0 }).
		step("20:30", 700, 1, 30, "Training run starts", "server").
		loadDrop(70, 600, "Site fails over", 25, 0).
		step("21:40", 900, 1, 0, "New cluster online", "server").
		trip(130, 900, "", "Line trip", 0, 0).
		botnet(150, 30, 500, 4).
		goals(0.8, 240).music("techno", 128, 45, "minor"))
	out[len(out)-1].Security = true

	add(newLevel(37, 11, c11, "Polar Vortex", "2040, February", "winter", "06:00", 1, 210).
		brief("The polar vortex collapses. The coldest morning in decades, and the grid has never carried so much.",
			"The morning ramp and the cold arrive together. Start hydro very early.").
		weather("snow", -35, 8, "Extreme cold").nuclear(3000).demand(20000, 250).wind(2500, 600).
		res("hydro", "battery:cap=1200", "gas", "import:cap=1500", "dr", "synth").
		grid(func(g *Grid) { g.Inertia = 0.7; g.RoCoFLimit = 1.0 }).
		ramp("06:10", 2500, 80, "Morning ramp", "sunrise").
		coldFront(70, 1200, 60, 20).
		trip(120, 800, "", "Frozen line", 0, 0).
		spike("08:40", 700, 14, "Coffee", "kettle").
		trip(185, 1000, "", "Plant trip", 0, 2).
		goals(0.8, 400).music("darksynth", 112, 43, "phrygian"))

	// ---- Chapter 12: Black Swan ----
	add(newLevel(38, 12, c12, "Island Life", "2040, November", "autumn", "15:00", 1, 200).
		brief("Both interconnectors fail in the same storm. Your country is an island and must balance on its own.",
			"When the interconnector fails, anything you were importing is lost at once. Don't rely on it.").
		weather("storm", 4, 20, "Storm").nuclear(3000).demand(16000, 200).wind(4500, 900).
		res("hydro", "battery:cap=1200", "gas", "import", "dr", "synth", "wind").
		grid(func(g *Grid) { g.Inertia = 0.6; g.RoCoFLimit = 1.0 }).
		refuse(50, 0, "Interconnector cable fails").
		windFront(80, -1500, 8, 10, "Storm cut-out").
		trip(115, 800, "", "Line trip", 0, 0).
		bump("17:20", 1200, 40, "Evening peak", "food").
		trip(175, 600, "", "Substation fault", 0, 1).
		goals(0.8, 300).music("industrial", 124, 45, "phrygian"))

	add(newLevel(39, 12, c12, "Last Shift", "2040, December", "winter", "16:00", 1, 220).
		brief("Berit's last shift before retirement. She wants a quiet evening. It will not be quiet.",
			"Everything you have learned, all at once. Keep reserves free and trust your ears.").
		weather("snow", -12, 9, "Snow and wind").nuclear(3000).demand(18000, 200).wind(3500, 700).
		res("hydro", "battery:cap=1200", "gas", "import", "dr", "synth").
		grid(func(g *Grid) { g.Inertia = 0.6; g.RoCoFLimit = 1.0 }).
		bump("16:40", 1500, 60, "Evening peak", "food").
		spoof(60, 35, -0.35, 1).
		trip(90, 800, "", "Line trip", 0, 0).
		botnet(120, 35, 500, 4).
		windFront(150, -1300, 10, 10, "Storm cut-out").
		spike("19:20", 800, 14, "News ends: kettles", "kettle").
		say(3, "Berit", "Last shift. Thirty-one years. Let's make it a boring one, shall we?").
		say(210, "Berit", "That's the job. Keep the lights on. It's yours now.").
		goals(0.8, 320).music("synthwave", 108, 48, "dorian"))
	out[len(out)-1].Security = true

	add(newLevel(40, 12, c12, "THE BLACK SWAN", "2040, New Year's Eve", "winter", "22:00", 1, 360).
		brief("MEGABOSS: The once-in-a-century event. A winter storm, a coordinated cyber attack and a reactor scram, all on New Year's Eve, when the whole nation boils water at midnight. The Black Swan has three phases.",
			"Everything at once. Use every tool. Synthetic inertia buys time, demand response buys MW, and the hum never lies.").
		weather("storm", -20, 26, "Blizzard").nuclear(3000).demand(18000, 250).wind(4000, 900).
		res("hydro", "battery:cap=1500", "gas", "import", "dr", "synth", "pumped").
		grid(func(g *Grid) { g.Inertia = 0.6; g.RoCoFLimit = 1.1 }).
		boss(Boss{Name: "BLACK SWAN", Title: "The Once-in-a-Century Night", HP: 170, Art: "swan", Color: "#e8e8ff", Mega: true,
			Taunts: []string{"Nobody planned for me.", "Probability is a story you tell yourselves.", "Every system has a night like this.", "Midnight is coming.", "Let the dark in."},
			Defeat: "The Black Swan folds its wings and dissolves into fireworks. Happy New Year: the country never noticed a thing."}).
		bossHit(30, "wind", -1200, 6, 0, "Storm wing").
		spoof(45, 35, -0.4, 0).
		bossHit(70, "trip", 900, 0, 40, "Feather of lightning").
		botnet(95, 40, 600, 4).
		bossHit(130, "spike", 900, 2, 14, "Dark omen").
		freeze(150, 30, 1, 2, 3).
		bossHit(165, "trip", 1300, 0, 0, "REACTOR SCRAM").
		breaker(195, 40, 500, 12).
		setpoint(215, 40, "gas").
		bossHit(240, "wind", -1500, 6, 0, "Storm wing").
		bossHit(270, "step", -700, 4, 25, "Countdown: everyone outside").
		bossHit(300, "spike", 1600, 2, 18, "MIDNIGHT KETTLES").
		bossHit(318, "trip", 800, 0, 0, "Fireworks short a line").
		spoof(325, 25, 0.45, 4).
		bossHit(340, "spike", 900, 2, 12, "Black wing").
		say(2, "Berit", "I came back for one night. Don't tell anyone. Let's go.").
		goals(0.78, 520).music("boss", 140, 41, "phrygian"))
	out[len(out)-1].Security = true

	return out
}
