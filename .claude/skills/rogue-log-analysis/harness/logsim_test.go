//go:build with_db

// Sims a player's own logged setup and a list of variants of it. scripts/sim.sh compiles this into the wowsimcli cmd
// package with `go test -overlay`, so the WoWSims checkout is not written.
package cmd

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"runtime"
	"strings"
	"sync"
	"testing"

	"google.golang.org/protobuf/encoding/protojson"

	"github.com/wowsims/forever/sim/core"
	"github.com/wowsims/forever/sim/core/proto"
)

type logSimVariant struct {
	Name       string            `json:"name"`
	Patch      map[string]any    `json:"patch"`      // Merged into the RaidSimRequest's JSON; "player" addresses the player.
	APLVars    map[string]string `json:"aplVars"`    // Value variables of the APL set to a constant.
	APLReplace [][2]string       `json:"aplReplace"` // Exact text swaps in the APL's compact JSON; each must occur.
}

type logSimJob struct {
	Base       string          `json:"base"`
	APL        string          `json:"apl"`
	Iterations int32           `json:"iterations"`
	Seeds      int             `json:"seeds"`
	Baseline   logSimVariant   `json:"baseline"`
	Variants   []logSimVariant `json:"variants"`
	Target     map[string]any  `json:"target"` // Fields set on every enemy (mobType, creatureFamily).
}

func mergeJSON(dst, src map[string]any) {
	for k, v := range src {
		if sub, ok := v.(map[string]any); ok {
			if have, ok := dst[k].(map[string]any); ok {
				mergeJSON(have, sub)
				continue
			}
		}
		if v == nil {
			delete(dst, k)
			continue
		}
		dst[k] = v
	}
}

func TestLogSim(t *testing.T) {
	raw, err := os.ReadFile(os.Getenv("LOGSIM_JOB"))
	if err != nil {
		t.Fatal(err)
	}
	var j logSimJob
	if err := json.Unmarshal(raw, &j); err != nil {
		t.Fatal(err)
	}
	aplRaw, err := os.ReadFile(j.APL)
	if err != nil {
		t.Fatal(err)
	}
	var aplAny any
	if err := json.Unmarshal(aplRaw, &aplAny); err != nil {
		t.Fatal(err)
	}
	compact, _ := json.Marshal(aplAny)

	build := func(vs ...logSimVariant) *proto.RaidSimRequest {
		req, _, err := readSimRequest(j.Base)
		if err != nil {
			t.Fatal(err)
		}
		js, _ := protojson.Marshal(req)
		all := map[string]any{}
		json.Unmarshal(js, &all)
		player := all["raid"].(map[string]any)["parties"].([]any)[0].(map[string]any)["players"].([]any)[0].(map[string]any)
		if enc, ok := all["encounter"].(map[string]any); ok && len(j.Target) > 0 {
			for _, x := range enc["targets"].([]any) {
				mergeJSON(x.(map[string]any), j.Target)
			}
		}
		text := string(compact)
		vars := map[string]string{}
		for _, v := range vs {
			patch := map[string]any{}
			for k, x := range v.Patch {
				if k == "player" {
					mergeJSON(player, x.(map[string]any))
				} else {
					patch[k] = x
				}
			}
			mergeJSON(all, patch)
			for _, r := range v.APLReplace {
				if strings.Count(text, r[0]) != 1 {
					t.Fatalf("%s: APL text occurs %d times: %s", v.Name, strings.Count(text, r[0]), r[0])
				}
				text = strings.Replace(text, r[0], r[1], 1)
			}
			for k, x := range v.APLVars {
				vars[k] = x
			}
		}
		js, _ = json.Marshal(all)
		out := &proto.RaidSimRequest{}
		if err := protojson.Unmarshal(js, out); err != nil {
			t.Fatal(vs[len(vs)-1].Name, err)
		}
		apl := &proto.APLRotation{}
		if err := (protojson.UnmarshalOptions{DiscardUnknown: true}).Unmarshal([]byte(text), apl); err != nil {
			t.Fatal(err)
		}
		used := 0
		for _, v := range apl.ValueVariables {
			if val, ok := vars[v.Name]; ok {
				v.Value = &proto.APLValue{Value: &proto.APLValue_Const{Const: &proto.APLValueConst{Val: val}}}
				used++
			}
		}
		if used != len(vars) {
			t.Fatal("unknown APL variable in ", vars)
		}
		out.Raid.Parties[0].Players[0].Rotation = apl
		return out
	}

	setups := []logSimVariant{{Name: "baseline"}}
	setups = append(setups, j.Variants...)
	type cell struct{ mean, sd float64 }
	got := make([][]cell, len(setups))
	// The baseline in full, for the audit's hit sizes and luck check (written when LOGSIM_OUT is set).
	type action struct {
		ID                                                            string
		Tag                                                           int32
		Casts, Hits, Crits, Ticks, CritTicks, Misses, Dodges, Glances float64
		Damage, CritDamage                                            float64
	}
	actions := map[string]*action{}
	hist := map[int32]int32{}
	var mu sync.Mutex
	var wg sync.WaitGroup
	limit := make(chan struct{}, max(1, runtime.NumCPU()-4))
	for i, v := range setups {
		got[i] = make([]cell, j.Seeds)
		for k := range j.Seeds {
			wg.Add(1)
			go func() {
				defer wg.Done()
				limit <- struct{}{}
				defer func() { <-limit }()
				req := build(j.Baseline, v)
				req.SimOptions = &proto.SimOptions{Iterations: j.Iterations, RandomSeed: int64(9100001 + 1000003*k)}
				res := core.RunRaidSim(req)
				if res.Error != nil {
					t.Error(v.Name, res.Error.Message)
					return
				}
				d := res.RaidMetrics.Parties[0].Players[0].Dps
				got[i][k] = cell{d.Avg, d.Stdev}
				if i == 0 {
					mu.Lock()
					for b, n := range d.Hist {
						hist[b] += n
					}
					n := float64(j.Iterations) * float64(j.Seeds)
					for _, a := range res.RaidMetrics.Parties[0].Players[0].Actions {
						key := fmt.Sprintf("%v/%d", a.Id.RawId, a.Id.Tag)
						x := actions[key]
						if x == nil {
							x = &action{ID: fmt.Sprint(a.Id.RawId), Tag: a.Id.Tag}
							actions[key] = x
						}
						for _, t := range a.Targets {
							x.Casts += float64(t.Casts) / n
							x.Hits += float64(t.Hits) / n
							x.Crits += float64(t.Crits) / n
							x.Ticks += float64(t.Ticks) / n
							x.CritTicks += float64(t.CritTicks) / n
							x.Misses += float64(t.Misses) / n
							x.Dodges += float64(t.Dodges) / n
							x.Glances += float64(t.Glances) / n
							x.Damage += t.Damage / n
							x.CritDamage += t.CritDamage / n // ticks included
						}
					}
					mu.Unlock()
				}
				if k == 0 && i == 0 {
					for _, a := range res.RaidMetrics.Parties[0].Players[0].Actions {
						casts, dmg := int32(0), 0.0
						for _, x := range a.Targets {
							casts += x.Casts
							dmg += x.Damage
						}
						if casts > 0 || dmg > 0 {
							fmt.Printf("ACTION %v tag %d casts/fight %.1f dps %.1f\n", a.Id.RawId, a.Id.Tag, float64(casts)/float64(j.Iterations), dmg/float64(j.Iterations)/res.AvgIterationDuration)
						}
					}
				}
			}()
		}
	}
	wg.Wait()
	mean := func(cs []cell) (m, se float64) {
		v := 0.0
		for _, c := range cs {
			m += c.mean / float64(len(cs))
			v += c.sd * c.sd / float64(j.Iterations)
		}
		return m, math.Sqrt(v) / float64(len(cs))
	}
	b, bse := mean(got[0])
	fmt.Printf("SIM %-60s %8.1f\n", "baseline", b)
	type row struct {
		Name          string
		DPS, Diff, SE float64
	}
	rows := []row{{Name: "baseline", DPS: b}}
	for i := 1; i < len(setups); i++ {
		m, se := mean(got[i])
		fmt.Printf("SIM %-60s %8.1f %+7.1f (%+.1f%%) se %.1f\n", setups[i].Name, m, m-b, 100*(m-b)/b, math.Hypot(se, bse))
		rows = append(rows, row{setups[i].Name, m, m - b, math.Hypot(se, bse)})
	}
	if out := os.Getenv("LOGSIM_OUT"); out != "" {
		js, err := json.Marshal(map[string]any{"rows": rows, "actions": actions, "hist": hist})
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(out, js, 0o644); err != nil {
			t.Fatal(err)
		}
	}
}
