// Command dumplevels writes the level data (as served at /api/levels) to
// stdout. Used by tools/simcheck.mjs.
package main

import (
	"encoding/json"
	"os"

	"github.com/rom/50hz/internal/levels"
)

func main() {
	enc := json.NewEncoder(os.Stdout)
	if err := enc.Encode(levels.GetData()); err != nil {
		os.Exit(1)
	}
}
