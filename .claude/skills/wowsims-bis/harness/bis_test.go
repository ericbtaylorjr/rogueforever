//go:build with_db

package cmd

// Per-boss BiS search of the wowsims-bis skill. It is compiled into the cmd package through `go test -overlay`, so the
// repository never holds it. BIS_JOB names the job file (see SKILL.md). Only gear, and each scenario's zone, area
// types, mob type, creature family and (where stated) flask, differ from the base setup.

import (
	"bytes"
	"compress/zlib"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"runtime"
	"slices"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"google.golang.org/protobuf/encoding/protojson"
	googleProto "google.golang.org/protobuf/proto"

	"github.com/wowsims/forever/assets/database"
	"github.com/wowsims/forever/sim/core"
	"github.com/wowsims/forever/sim/core/proto"
	"github.com/wowsims/forever/sim/siml"
)

type jobScenario struct {
	Name   string   `json:"name"`
	Weight float64  `json:"weight"`
	Areas  []string `json:"areas"` // AreaType names without the prefix.
	Zone   int32    `json:"zone"`
	Mob    string   `json:"mob"`
	Family string   `json:"family"`
	Flask  string   `json:"flask"` // Consumable name; empty keeps the setup's.
}

type jobGroup struct {
	ID        string        `json:"id"`
	Scenarios []jobScenario `json:"scenarios"`
}

type job struct {
	Base    string            `json:"base"`
	APL     string            `json:"apl"`
	APLVars map[string]string `json:"aplVars"`
	Out     string            `json:"out"`
	Groups  []jobGroup        `json:"groups"`
	Exclude []int32           `json:"exclude"`
	// Items whose on-use cooldown is at least this many minutes are left out (0 keeps them all).
	MaxUseCooldownMin int `json:"maxUseCooldownMin"`
	MaxPass           int `json:"maxPass"`
	// Item id -> profession name ("Leatherworking"): Bind on Pickup crafts and items that say "Requires <Profession>",
	// from crafts.mjs. A gear set may use any two professions; see professions().
	ItemProfessions map[string]string `json:"itemProfessions"`
	Scale           float64           `json:"scale"` // Iteration multiplier, below 1 for a smoke test.
}

const slotCount = 17

// A gear set as one ItemSpec per slot.
type gearSet [slotCount]proto.ItemSpec

func toGear(e *proto.EquipmentSpec) gearSet {
	var g gearSet
	for i, it := range e.GetItems() {
		if i < slotCount {
			g[i].Id, g[i].RandomSuffix, g[i].Enchant = it.GetId(), it.GetRandomSuffix(), it.GetEnchant()
		}
	}
	return g
}

func (g *gearSet) spec() *proto.EquipmentSpec {
	out := &proto.EquipmentSpec{}
	for i := range g {
		out.Items = append(out.Items, &proto.ItemSpec{Id: g[i].Id, RandomSuffix: g[i].RandomSuffix, Enchant: g[i].Enchant})
	}
	return out
}

func (g *gearSet) key() string {
	var b strings.Builder
	for i := range g {
		fmt.Fprintf(&b, "%d.%d.%d|", g[i].Id, g[i].RandomSuffix, g[i].Enchant)
	}
	return b.String()
}

type searcher struct {
	t        *testing.T
	j        job
	db       *proto.UIDatabase
	byID     map[int32]*proto.UIItem
	base     *proto.RaidSimRequest
	original gearSet
	horde    bool // The setup's faction, from its race.
	pool     [slotCount][]proto.ItemSpec
	log      *os.File
	itemProf map[int32]proto.Profession
	baseProf []proto.Profession // The setup's own professions, used for any slot the gear leaves free.
}

type scored struct {
	gear   gearSet
	mean   float64
	values []float64 // Weighted per iteration, paired between gear sets simmed with one seed.
}

func (s *searcher) say(f string, a ...any) {
	fmt.Fprintf(s.log, time.Now().Format("15:04:05 ")+f+"\n", a...)
}

func (s *searcher) iters(n int) int32 {
	return max(int32(float64(n)*s.j.Scale), 50)
}

func (s *searcher) requests(group jobGroup) []*proto.RaidSimRequest {
	var out []*proto.RaidSimRequest
	for _, sc := range group.Scenarios {
		r := googleProto.Clone(s.base).(*proto.RaidSimRequest)
		enc := r.Encounter
		enc.ZoneId = sc.Zone
		enc.TimeOfDay = proto.AreaType_AreaTypeNight // Every run is at night, whatever the base setup says.
		enc.AreaTypes = nil
		for _, a := range sc.Areas {
			v, ok := proto.AreaType_value["AreaType"+a]
			if !ok {
				s.t.Fatalf("unknown area %q", a)
			}
			enc.AreaTypes = append(enc.AreaTypes, proto.AreaType(v))
		}
		mob, ok := proto.MobType_value["MobType"+sc.Mob]
		if !ok {
			s.t.Fatalf("unknown mob type %q", sc.Mob)
		}
		family := int32(0)
		if sc.Family != "" {
			if family, ok = proto.CreatureFamily_value["CreatureFamily"+sc.Family]; !ok {
				s.t.Fatalf("unknown family %q", sc.Family)
			}
		}
		for _, target := range enc.Targets {
			target.MobType = proto.MobType(mob)
			target.CreatureFamily = proto.CreatureFamily(family)
		}
		if sc.Flask != "" {
			r.Raid.Parties[0].Players[0].Consumables.FlaskId = s.consumable(sc.Flask)
		}
		out = append(out, r)
	}
	return out
}

func (s *searcher) consumable(name string) int32 {
	for _, c := range s.db.Consumables {
		if c.Name == name {
			return c.Id
		}
	}
	s.t.Fatalf("no consumable %q", name)
	return 0
}

// eval sims every gear set in every scenario of the group on all CPUs, best first.
func (s *searcher) eval(group jobGroup, reqs []*proto.RaidSimRequest, gears []gearSet, iters int32, seed int64) []scored {
	seen := map[string]bool{}
	var list []gearSet
	for i := range gears {
		if k := gears[i].key(); !seen[k] && s.legal(&gears[i]) {
			seen[k] = true
			list = append(list, gears[i])
		}
	}
	out := make([]scored, len(list))
	var wg sync.WaitGroup
	next := make(chan int)
	var failure sync.Once
	var failed string
	for range runtime.NumCPU() {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := range next {
				res := scored{gear: list[i], values: make([]float64, iters)}
				for k, req := range reqs {
					r := googleProto.Clone(req).(*proto.RaidSimRequest)
					player := r.Raid.Parties[0].Players[0]
					player.Equipment = list[i].spec()
					pair := s.professionPair(&list[i])
					player.Profession1, player.Profession2 = pair[0], pair[1]
					player.Prof1Rank, player.Prof2Rank = 0, 0 // 0 is the maximum skill.
					r.SimOptions = &proto.SimOptions{Iterations: iters, RandomSeed: seed, SaveAllValues: true}
					result := core.RunRaidSim(r)
					if result.Error != nil {
						failure.Do(func() { failed = list[i].key() + ": " + result.Error.Message })
						continue
					}
					dps := result.RaidMetrics.Parties[0].Players[0].Dps
					w := group.Scenarios[k].Weight
					res.mean += w * dps.Avg
					for n := range res.values {
						if n < len(dps.AllValues) {
							res.values[n] += w * dps.AllValues[n]
						}
					}
				}
				out[i] = res
			}
		}()
	}
	for i := range list {
		next <- i
	}
	close(next)
	wg.Wait()
	if failed != "" {
		s.t.Fatalf("sim failed: %.600s", failed)
	}
	sort.SliceStable(out, func(a, b int) bool { return out[a].mean > out[b].mean })
	return out
}

// pairedDiff: mean and standard error of a minus b over paired iterations.
func pairedDiff(a, b scored) (float64, float64) {
	n := float64(len(a.values))
	mean := 0.0
	for i := range a.values {
		mean += a.values[i] - b.values[i]
	}
	mean /= n
	ss := 0.0
	for i := range a.values {
		d := a.values[i] - b.values[i] - mean
		ss += d * d
	}
	return mean, math.Sqrt(ss/(n-1)) / math.Sqrt(n)
}

func (s *searcher) legal(g *gearSet) bool {
	seen := map[int32]int{}
	cats := map[int32]int{}
	for i := range g {
		it := s.byID[g[i].Id]
		if it == nil {
			continue
		}
		seen[g[i].Id]++
		// Two copies are fine (the user's rule) unless the item is Unique or only a quest gives it: a quest is done once.
		if seen[g[i].Id] > 1 && (it.Unique || questOnly(it)) {
			return false
		}
		if it.LimitCategory != 0 {
			cats[it.LimitCategory]++
			if it.LimitQuantity > 0 && cats[it.LimitCategory] > int(it.LimitQuantity) {
				return false
			}
		}
	}
	// The Horde and Alliance rewards of the same quest trinket: no character can own both (the user's rule).
	if seen[runeOfTheGuardCaptain] > 0 && seen[cleansedVilebranchMedallion] > 0 {
		return false
	}
	return len(s.professions(g)) <= 2
}

const (
	runeOfTheGuardCaptain       = 19120  // Horde quest 7862.
	cleansedVilebranchMedallion = 270275 // Alliance quest 2994, same stats.
)

// questOnly: every recorded source is a quest reward. An item with no recorded source is not treated as one (it is
// flagged "no source in database" in the results instead).
func questOnly(it *proto.UIItem) bool {
	if len(it.Sources) == 0 {
		return false
	}
	for _, src := range it.Sources {
		if src.GetQuest() == nil {
			return false
		}
	}
	return true
}

// professions lists the professions a gear set needs: items from crafts.mjs (Bind on Pickup crafts, "Requires
// <Profession>"), an item's or enchant's own requiredProfession, and Enchanting for any ring enchant.
func (s *searcher) professions(g *gearSet) []proto.Profession {
	var out []proto.Profession
	add := func(p proto.Profession) {
		if p != proto.Profession_ProfessionUnknown && !slices.Contains(out, p) {
			out = append(out, p)
		}
	}
	for slot := range g {
		it := s.byID[g[slot].Id]
		if it == nil {
			continue
		}
		if p, ok := s.itemProf[it.Id]; ok {
			add(p)
		}
		add(it.RequiredProfession)
		if e := g[slot].Enchant; e != 0 {
			if slot == int(proto.ItemSlot_ItemSlotFinger1) || slot == int(proto.ItemSlot_ItemSlotFinger2) {
				add(proto.Profession_Enchanting)
			}
			for _, row := range s.db.Enchants {
				if row.EffectId == e && rowFits(row, it) {
					add(row.RequiredProfession)
					break
				}
			}
		}
	}
	return out
}

// professionPair: the set's own professions, then the setup's (Engineering keeps its explosives) in any free slot.
func (s *searcher) professionPair(g *gearSet) [2]proto.Profession {
	list := s.professions(g)
	for _, p := range s.baseProf {
		if len(list) < 2 && !slices.Contains(list, p) {
			list = append(list, p)
		}
	}
	var pair [2]proto.Profession
	copy(pair[:], list)
	return pair
}

func (s *searcher) slotsOf(it *proto.UIItem) []int {
	armor := func(slot proto.ItemSlot) []int {
		if it.ArmorType != proto.ArmorType_ArmorTypeUnknown && !slices.Contains(core.ClassArmorTypeCapabilities[proto.Class_ClassRogue], it.ArmorType) {
			return nil
		}
		return []int{int(slot)}
	}
	switch it.Type {
	case proto.ItemType_ItemTypeHead:
		return armor(proto.ItemSlot_ItemSlotHead)
	case proto.ItemType_ItemTypeNeck:
		return []int{int(proto.ItemSlot_ItemSlotNeck)}
	case proto.ItemType_ItemTypeShoulder:
		return armor(proto.ItemSlot_ItemSlotShoulder)
	case proto.ItemType_ItemTypeBack:
		return []int{int(proto.ItemSlot_ItemSlotBack)}
	case proto.ItemType_ItemTypeChest:
		return armor(proto.ItemSlot_ItemSlotChest)
	case proto.ItemType_ItemTypeWrist:
		return armor(proto.ItemSlot_ItemSlotWrist)
	case proto.ItemType_ItemTypeHands:
		return armor(proto.ItemSlot_ItemSlotHands)
	case proto.ItemType_ItemTypeWaist:
		return armor(proto.ItemSlot_ItemSlotWaist)
	case proto.ItemType_ItemTypeLegs:
		return armor(proto.ItemSlot_ItemSlotLegs)
	case proto.ItemType_ItemTypeFeet:
		return armor(proto.ItemSlot_ItemSlotFeet)
	case proto.ItemType_ItemTypeFinger:
		return []int{int(proto.ItemSlot_ItemSlotFinger1), int(proto.ItemSlot_ItemSlotFinger2)}
	case proto.ItemType_ItemTypeTrinket:
		return []int{int(proto.ItemSlot_ItemSlotTrinket1), int(proto.ItemSlot_ItemSlotTrinket2)}
	case proto.ItemType_ItemTypeRanged:
		if slices.Contains(core.ClassRangedWeaponTypeCapabilities[proto.Class_ClassRogue], it.RangedWeaponType) {
			return []int{int(proto.ItemSlot_ItemSlotRanged)}
		}
	case proto.ItemType_ItemTypeWeapon:
		if _, ok := core.ClassWeaponTypeCapabilities[proto.Class_ClassRogue][it.WeaponType]; !ok {
			return nil
		}
		switch it.HandType {
		case proto.HandType_HandTypeMainHand:
			return []int{int(proto.ItemSlot_ItemSlotMainHand)}
		case proto.HandType_HandTypeOffHand:
			return []int{int(proto.ItemSlot_ItemSlotOffHand)}
		case proto.HandType_HandTypeOneHand:
			return []int{int(proto.ItemSlot_ItemSlotMainHand), int(proto.ItemSlot_ItemSlotOffHand)}
		}
	}
	return nil
}

func (s *searcher) longCooldown(it *proto.UIItem) bool {
	if s.j.MaxUseCooldownMin <= 0 {
		return false
	}
	for _, e := range it.ItemEffects {
		if e.GetOnUse().GetCooldownMs() >= int32(s.j.MaxUseCooldownMin)*60000 {
			return true
		}
	}
	return false
}

// otherFaction: the item is limited to the faction the setup's race is not in, or only that faction's quests give it.
func (s *searcher) otherFaction(it *proto.UIItem) bool {
	restricted, quests := proto.UIItem_FACTION_RESTRICTION_HORDE_ONLY, proto.Faction_Horde
	if s.horde {
		restricted, quests = proto.UIItem_FACTION_RESTRICTION_ALLIANCE_ONLY, proto.Faction_Alliance
	}
	if it.FactionRestriction == restricted {
		return true
	}
	for _, src := range it.Sources {
		if q := src.GetQuest(); q == nil || q.Faction != quests {
			return false
		}
	}
	return len(it.Sources) > 0
}

func (s *searcher) eligible(it *proto.UIItem) bool {
	return !slices.Contains(s.j.Exclude, it.Id) && !s.longCooldown(it) && it.Phase <= 1 && it.ReqLvl <= 60 &&
		it.Quality >= proto.ItemQuality_ItemQualityUncommon &&
		!s.otherFaction(it) &&
		(len(it.ClassAllowlist) == 0 || slices.Contains(it.ClassAllowlist, proto.Class_ClassRogue))
	// Any profession: legal() keeps a set to two.
}

func (s *searcher) buildPool() {
	suffixes := map[int32]bool{}
	for _, rs := range s.db.RandomSuffixes {
		suffixes[rs.Id] = true
	}
	for _, it := range s.db.Items {
		if !s.eligible(it) {
			continue
		}
		var specs []proto.ItemSpec
		if len(it.RandomSuffixOptions) == 0 {
			specs = append(specs, proto.ItemSpec{Id: it.Id})
		}
		for _, x := range it.RandomSuffixOptions {
			if suffixes[x] {
				specs = append(specs, proto.ItemSpec{Id: it.Id, RandomSuffix: x})
			}
		}
		for _, slot := range s.slotsOf(it) {
			for i := range specs {
				s.pool[slot] = append(s.pool[slot], proto.ItemSpec{Id: specs[i].Id, RandomSuffix: specs[i].RandomSuffix})
			}
		}
	}
}

// with puts item into slot, keeping the slot's enchant, or the original setup's, where it fits.
func (s *searcher) with(g gearSet, slot int, item *proto.ItemSpec) gearSet {
	enchant := int32(0)
	if item.Id != 0 {
		built := core.NewItem(core.ItemSpec{ID: item.Id})
		for _, e := range []int32{g[slot].Enchant, s.original[slot].Enchant} {
			if e != 0 && core.EnchantAppliesToItem(e, built) {
				enchant = e
				break
			}
		}
	}
	g[slot].Id, g[slot].RandomSuffix, g[slot].Enchant = item.Id, item.RandomSuffix, enchant
	return g
}

func (s *searcher) enchantsFor(slot int, itemID int32) []int32 {
	if itemID == 0 {
		return nil
	}
	// Ring enchants are allowed: they count as Enchanting, one of the set's two professions (professions()).
	built := core.NewItem(core.ItemSpec{ID: itemID})
	seen := map[int32]bool{}
	var out []int32
	for _, e := range s.db.Enchants {
		if seen[e.EffectId] || e.Phase > 1 || !rowFits(e, s.byID[itemID]) ||
			(len(e.ClassAllowlist) > 0 && !slices.Contains(e.ClassAllowlist, proto.Class_ClassRogue)) ||
			!core.EnchantAppliesToItem(e.EffectId, built) {
			continue
		}
		seen[e.EffectId] = true
		out = append(out, e.EffectId)
	}
	return out
}

func rowFits(e *proto.UIEnchant, it *proto.UIItem) bool {
	return it != nil && (e.Type == it.Type || slices.Contains(e.ExtraTypes, it.Type))
}

func top(list []scored, n int) []gearSet {
	var out []gearSet
	for i := 0; i < len(list) && i < n; i++ {
		out = append(out, list[i].gear)
	}
	return out
}

// improve: screens cands cheaply, re-sims the leaders, and takes the best one only if it beats cur by two paired
// standard errors. The confirmation uses its own seed, so a lucky screen does not carry over.
func (s *searcher) improve(group jobGroup, reqs []*proto.RaidSimRequest, cur *gearSet, what string, cands []gearSet, screen int, seed int64) bool {
	if len(cands) == 0 {
		return false
	}
	if screen > 0 {
		cands = top(s.eval(group, reqs, cands, s.iters(screen), seed), 10)
	}
	res := s.eval(group, reqs, append(cands, *cur), s.iters(20000), seed+1)
	var base scored
	for _, r := range res {
		if r.gear.key() == cur.key() {
			base = r
		}
	}
	diff, se := pairedDiff(res[0], base)
	if res[0].gear.key() == cur.key() || diff <= 2*se || diff < 0.3 {
		return false
	}
	*cur = res[0].gear
	s.say("  %s: +%.2f (se %.2f) -> %.1f", what, diff, se, res[0].mean)
	return true
}

func (s *searcher) shortlist(group jobGroup, reqs []*proto.RaidSimRequest, cur gearSet, seed int64) (short [slotCount][]proto.ItemSpec) {
	for slot := range slotCount {
		var cands []gearSet
		for i := range s.pool[slot] {
			cands = append(cands, s.with(cur, slot, &s.pool[slot][i]))
		}
		if len(cands) == 0 {
			continue
		}
		res := s.eval(group, reqs, cands, s.iters(400), seed)
		res = s.eval(group, reqs, top(res, 45), s.iters(3000), seed+1)
		for i := 0; i < len(res) && i < 20; i++ {
			g := res[i].gear[slot]
			short[slot] = append(short[slot], proto.ItemSpec{Id: g.Id, RandomSuffix: g.RandomSuffix})
		}
	}
	return short
}

// trim keeps each slot's strongest items against the first group, plus every item whose bonus depends on the target or
// the place, so later passes and groups search a far smaller pool.
func (s *searcher) trim(group jobGroup, reqs []*proto.RaidSimRequest, cur gearSet) {
	for slot := range slotCount {
		var cands []gearSet
		var keep []proto.ItemSpec
		for i := range s.pool[slot] {
			it := s.byID[s.pool[slot][i].Id]
			if len(it.AreaTypes)+len(it.MobTypes)+len(it.CreatureFamilies) > 0 {
				keep = append(keep, proto.ItemSpec{Id: it.Id, RandomSuffix: s.pool[slot][i].RandomSuffix})
				continue
			}
			cands = append(cands, s.with(cur, slot, &s.pool[slot][i]))
		}
		res := s.eval(group, reqs, cands, s.iters(150), 11)
		for i := 0; i < len(res) && i < 90; i++ {
			g := res[i].gear[slot]
			keep = append(keep, proto.ItemSpec{Id: g.Id, RandomSuffix: g.RandomSuffix})
		}
		s.pool[slot] = keep
		s.say("trimmed %s: %d", proto.ItemSlot(slot), len(keep))
	}
}

// setCandidates: every way of wearing pieces of one set over cur.
func (s *searcher) setCandidates(cur gearSet) map[int32][]gearSet {
	sets := map[int32][]*proto.UIItem{}
	for _, it := range s.db.Items {
		if it.SetId != 0 && s.eligible(it) && len(s.slotsOf(it)) > 0 && len(it.RandomSuffixOptions) == 0 {
			sets[it.SetId] = append(sets[it.SetId], it)
		}
	}
	out := map[int32][]gearSet{}
	for id, items := range sets {
		if len(items) < 2 {
			continue
		}
		frontier := []gearSet{cur}
		for _, it := range items {
			next := slices.Clone(frontier)
			seen := map[string]bool{}
			for i := range next {
				seen[next[i].key()] = true
			}
			for i := range frontier {
				for _, slot := range s.slotsOf(it) {
					g := s.with(frontier[i], slot, &proto.ItemSpec{Id: it.Id})
					if k := g.key(); !seen[k] {
						seen[k] = true
						next = append(next, g)
					}
				}
			}
			frontier = next
			if len(frontier) > 4000 {
				s.say("  set %d truncated at %d mixes", id, len(frontier))
				break
			}
		}
		out[id] = frontier
	}
	return out
}

func (s *searcher) sets(group jobGroup, reqs []*proto.RaidSimRequest, cur *gearSet, seed int64) bool {
	var leaders []scored
	byIDs := s.setCandidates(*cur)
	ids := make([]int32, 0, len(byIDs))
	for id := range byIDs {
		ids = append(ids, id)
	}
	slices.Sort(ids)
	for _, id := range ids {
		res := s.eval(group, reqs, byIDs[id], s.iters(600), seed)
		res = s.eval(group, reqs, top(res, 8), s.iters(4000), seed+1)
		for i := range res {
			if res[i].gear.key() != cur.key() {
				leaders = append(leaders, res[i])
				break
			}
		}
	}
	sort.SliceStable(leaders, func(a, b int) bool { return leaders[a].mean > leaders[b].mean })
	cands := top(leaders, 8)
	// Two sets at once: the second set's changed slots over the first's.
	n := len(cands)
	for i := range n {
		for k := range n {
			if i == k {
				continue
			}
			g := cands[i]
			for slot := range slotCount {
				if g[slot].Id == cur[slot].Id && cands[k][slot].Id != cur[slot].Id {
					g[slot].Id, g[slot].RandomSuffix, g[slot].Enchant = cands[k][slot].Id, cands[k][slot].RandomSuffix, cands[k][slot].Enchant
				}
			}
			cands = append(cands, g)
		}
	}
	return s.improve(group, reqs, cur, "set bonus", cands, 3000, seed+2)
}

func (s *searcher) search(group jobGroup, reqs []*proto.RaidSimRequest, start gearSet, maxPass int) (gearSet, [slotCount][]proto.ItemSpec) {
	const mh, oh = int(proto.ItemSlot_ItemSlotMainHand), int(proto.ItemSlot_ItemSlotOffHand)
	f1, f2 := int(proto.ItemSlot_ItemSlotFinger1), int(proto.ItemSlot_ItemSlotFinger2)
	t1, t2 := int(proto.ItemSlot_ItemSlotTrinket1), int(proto.ItemSlot_ItemSlotTrinket2)
	cur := start
	var short [slotCount][]proto.ItemSpec
	for pass := 1; pass <= maxPass; pass++ {
		seed := int64(1000 * pass)
		changed := false
		short = s.shortlist(group, reqs, cur, seed)
		s.say(" pass %d shortlisted", pass)

		for slot := range slotCount {
			var cands []gearSet
			for i := 0; i < len(short[slot]) && i < 8; i++ {
				g := s.with(cur, slot, &short[slot][i])
				cands = append(cands, g)
				if i < 3 {
					for _, e := range s.enchantsFor(slot, g[slot].Id) {
						x := g
						x[slot].Enchant = e
						cands = append(cands, x)
					}
				}
			}
			for _, e := range s.enchantsFor(slot, cur[slot].Id) {
				x := cur
				x[slot].Enchant = e
				cands = append(cands, x)
			}
			changed = s.improve(group, reqs, &cur, fmt.Sprintf("slot %d", slot), cands, 3000, seed+10) || changed
		}

		pairs := func(what string, a, b, n int) {
			var cands []gearSet
			// Rings and trinkets share one list, so both slots' shortlists feed both sides.
			la, lb := short[a], short[b]
			if a != mh {
				la = append(slices.Clone(short[a]), short[b]...)
				lb = la
			}
			for i := 0; i < len(la) && i < n; i++ {
				for k := 0; k < len(lb) && k < n; k++ {
					cands = append(cands, s.with(s.with(cur, a, &la[i]), b, &lb[k]))
				}
			}
			changed = s.improve(group, reqs, &cur, what, cands, 3000, seed+20) || changed
		}
		pairs("weapon pair", mh, oh, 16)
		pairs("ring pair", f1, f2, 20)
		pairs("trinket pair", t1, t2, 24)

		var cross []gearSet
		for a := range slotCount {
			for b := a + 1; b < slotCount; b++ {
				for i := 0; i < len(short[a]) && i < 4; i++ {
					for k := 0; k < len(short[b]) && k < 4; k++ {
						cross = append(cross, s.with(s.with(cur, a, &short[a][i]), b, &short[b][k]))
					}
				}
			}
		}
		changed = s.improve(group, reqs, &cur, "two slots", cross, 1500, seed+30) || changed
		changed = s.sets(group, reqs, &cur, seed+40) || changed
		if !changed {
			s.say(" converged in pass %d", pass)
			break
		}
	}
	return cur, short
}

type altRow struct {
	Name string  `json:"name"`
	ID   int32   `json:"id"`
	Diff float64 `json:"diff"`
	SE   float64 `json:"se"`
}

type groupResult struct {
	ID           string              `json:"id"`
	DPS          float64             `json:"dps"`
	OriginalDPS  float64             `json:"originalDps"`
	Gain         float64             `json:"gain"`
	GainSE       float64             `json:"gainSe"`
	PerScenario  map[string]float64  `json:"perScenario"`
	Gear         []gearRow           `json:"gear"`
	Alternatives map[string][]altRow `json:"alternatives"`
	Links        map[string]string   `json:"links"`
	Professions  []string            `json:"professions"` // The pair the result is simmed and exported with.
}

type gearRow struct {
	Slot    string   `json:"slot"`
	ID      int32    `json:"id"`
	Name    string   `json:"name"`
	Enchant string   `json:"enchant"`
	Flags   []string `json:"flags"`
}

func (s *searcher) name(spec *proto.ItemSpec) string {
	it := s.byID[spec.Id]
	if it == nil {
		return ""
	}
	name := it.Name
	for _, rs := range s.db.RandomSuffixes {
		if rs.Id == spec.RandomSuffix {
			name += " " + rs.Name
		}
	}
	return name
}

func (s *searcher) rows(g gearSet) []gearRow {
	var out []gearRow
	for slot := range slotCount {
		it := s.byID[g[slot].Id]
		if it == nil {
			continue
		}
		row := gearRow{Slot: strings.TrimPrefix(proto.ItemSlot(slot).String(), "ItemSlot"), ID: it.Id, Name: s.name(&g[slot])}
		for _, e := range s.db.Enchants {
			if e.EffectId == g[slot].Enchant && e.EffectId != 0 && rowFits(e, it) {
				row.Enchant = e.Name
				break
			}
		}
		if len(it.Sources) == 0 {
			row.Flags = append(row.Flags, "no source in database")
		}
		if p, ok := s.itemProf[it.Id]; ok {
			row.Flags = append(row.Flags, "needs "+p.String())
		}
		if len(it.ItemEffects) > 0 && !core.HasItemEffect(it.Id) {
			row.Flags = append(row.Flags, "item effect not registered as a custom effect")
		}
		out = append(out, row)
	}
	return out
}

// export writes the setup with the group's gear and first scenario's encounter as SIML, and returns a site link.
func (s *searcher) export(path string, req *proto.RaidSimRequest, g gearSet) string {
	f, err := siml.ReadFile(s.j.Base)
	if err != nil {
		s.t.Fatal(err)
	}
	names, err := siml.DefaultNames()
	if err != nil {
		s.t.Fatal(err)
	}
	f.Settings.Player.Equipment = g.spec()
	pair := s.professionPair(&g)
	f.Settings.Player.Profession1, f.Settings.Player.Profession2 = pair[0], pair[1]
	f.Settings.Player.Consumables.FlaskId = req.Raid.Parties[0].Players[0].Consumables.FlaskId
	enc := f.Settings.Encounter
	enc.ZoneId, enc.AreaTypes = req.Encounter.ZoneId, slices.Clone(req.Encounter.AreaTypes)
	enc.TimeOfDay = proto.AreaType_AreaTypeNight
	for i, target := range enc.Targets {
		target.MobType, target.CreatureFamily = req.Encounter.Targets[i].MobType, req.Encounter.Targets[i].CreatureFamily
	}
	if err := os.WriteFile(path, siml.Print(f.Kind, proto.Spec_SpecUnknown, f.Settings, nil, names), 0o644); err != nil {
		s.t.Fatal(err)
	}
	settings := googleProto.Clone(f.Settings).(*proto.IndividualSimSettings)
	version := core.GetCurrentProtoVersion()
	settings.ApiVersion, settings.Player.ApiVersion, settings.Encounter.ApiVersion = version, version, version
	raw, err := googleProto.Marshal(settings)
	if err != nil {
		s.t.Fatal(err)
	}
	var buf bytes.Buffer
	w := zlib.NewWriter(&buf)
	w.Write(raw)
	w.Close()
	return linkBase() + "#" + base64.StdEncoding.EncodeToString(buf.Bytes())
}

// finish confirms the winner against the original setup gear on fresh seeds and lists each slot's runners-up.
func (s *searcher) finish(group jobGroup, reqs []*proto.RaidSimRequest, best gearSet, short [slotCount][]proto.ItemSpec) groupResult {
	for _, spec := range best { // The base setup's own gear may hold an item the rules leave out.
		if it := s.byID[spec.Id]; it != nil && (slices.Contains(s.j.Exclude, it.Id) || s.longCooldown(it)) {
			s.t.Fatalf("%s: the result holds %s, which the exclusion rules forbid", group.ID, it.Name)
		}
	}
	out := groupResult{ID: group.ID, PerScenario: map[string]float64{}, Alternatives: map[string][]altRow{}, Gear: s.rows(best)}
	for _, p := range s.professionPair(&best) {
		if p != proto.Profession_ProfessionUnknown {
			out.Professions = append(out.Professions, p.String())
		}
	}
	var variance float64
	const seeds = 4
	for k := range seeds {
		res := s.eval(group, reqs, []gearSet{best, s.original}, s.iters(50000), int64(900001+1000000*k))
		b, o := res[0], res[len(res)-1]
		if b.gear.key() != best.key() {
			b, o = o, b
		}
		diff, se := pairedDiff(b, o)
		out.DPS += b.mean / seeds
		out.OriginalDPS += o.mean / seeds
		out.Gain += diff / seeds
		variance += se * se
	}
	out.GainSE = math.Sqrt(variance) / seeds
	for k, sc := range group.Scenarios {
		one := jobGroup{Scenarios: []jobScenario{{Name: sc.Name, Weight: 1}}}
		out.PerScenario[sc.Name] = s.eval(one, reqs[k:k+1], []gearSet{best}, s.iters(50000), 77)[0].mean
	}
	for slot := range slotCount {
		var cands []gearSet
		for i := 0; i < len(short[slot]) && i < 10; i++ {
			g := s.with(best, slot, &short[slot][i])
			if g[slot].Id != best[slot].Id || g[slot].RandomSuffix != best[slot].RandomSuffix {
				cands = append(cands, g)
			}
		}
		if len(cands) == 0 {
			continue
		}
		res := s.eval(group, reqs, append(cands, best), s.iters(20000), 555)
		var base scored
		for _, r := range res {
			if r.gear.key() == best.key() {
				base = r
			}
		}
		name := strings.TrimPrefix(proto.ItemSlot(slot).String(), "ItemSlot")
		for _, r := range res {
			if r.gear.key() == best.key() || len(out.Alternatives[name]) == 3 {
				continue
			}
			diff, se := pairedDiff(r, base)
			out.Alternatives[name] = append(out.Alternatives[name], altRow{s.name(&r.gear[slot]), r.gear[slot].Id, diff, se})
		}
	}
	return out
}

func TestBis(t *testing.T) {
	path := os.Getenv("BIS_JOB")
	if path == "" {
		t.Skip("BIS_JOB unset")
	}
	s := &searcher{t: t}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, &s.j); err != nil {
		t.Fatal(err)
	}
	if s.j.Scale == 0 {
		s.j.Scale = 1
	}
	if s.j.MaxPass == 0 {
		s.j.MaxPass = 4
	}
	os.MkdirAll(s.j.Out, 0o755)
	s.log, err = os.OpenFile(s.j.Out+"/search.log", os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		t.Fatal(err)
	}
	defer s.log.Close()

	s.base, _, err = readSimRequest(s.j.Base)
	if err != nil {
		t.Fatal(err)
	}
	player := s.base.Raid.Parties[0].Players[0]
	switch player.Race {
	case proto.Race_RaceGnome, proto.Race_RaceHuman, proto.Race_RaceDwarf, proto.Race_RaceNightElf, proto.Race_RaceHighOrderSkyborne:
	case proto.Race_RaceUndead, proto.Race_RaceOrc, proto.Race_RaceTroll, proto.Race_RaceTauren, proto.Race_RaceWindshaperSkyborne:
		s.horde = true
	default:
		t.Fatal("no faction known for the setup's race ", player.Race)
	}
	s.say("race %s, horde %v", player.Race, s.horde)
	aplData, err := os.ReadFile(s.j.APL)
	if err != nil {
		t.Fatal(err)
	}
	apl := &proto.APLRotation{}
	if err := (protojson.UnmarshalOptions{DiscardUnknown: true}).Unmarshal(aplData, apl); err != nil {
		t.Fatal(err)
	}
	used := 0
	for _, v := range apl.ValueVariables {
		if val, ok := s.j.APLVars[v.Name]; ok {
			v.Value = &proto.APLValue{Value: &proto.APLValue_Const{Const: &proto.APLValueConst{Val: val}}}
			used++
		}
	}
	if used != len(s.j.APLVars) {
		t.Fatal("an aplVars name is not a value variable of the APL")
	}
	player.Rotation = apl

	s.db = database.Load()
	shipped, err := os.ReadFile(os.Getenv("BIS_DB"))
	if err != nil {
		t.Fatal(err)
	}
	picker := &proto.UIDatabase{}
	if err := (protojson.UnmarshalOptions{DiscardUnknown: true}).Unmarshal(shipped, picker); err != nil {
		t.Fatal(err)
	}
	s.db.Items, s.db.Enchants = picker.Items, picker.Enchants
	s.byID = map[int32]*proto.UIItem{}
	for _, it := range s.db.Items {
		s.byID[it.Id] = it
	}
	s.original = toGear(player.Equipment)
	s.itemProf = map[int32]proto.Profession{}
	for id, name := range s.j.ItemProfessions {
		v, ok := proto.Profession_value[name]
		var n int32
		if _, err := fmt.Sscan(id, &n); !ok || err != nil {
			t.Fatalf("bad itemProfessions entry %s: %s", id, name)
		}
		s.itemProf[n] = proto.Profession(v)
	}
	if len(s.itemProf) == 0 {
		t.Fatal("the job has no itemProfessions: run crafts.mjs, then jobs.py")
	}
	for _, p := range []proto.Profession{player.Profession1, player.Profession2} {
		if p != proto.Profession_ProfessionUnknown {
			s.baseProf = append(s.baseProf, p)
		}
	}
	if !s.legal(&s.original) {
		t.Fatal("the setup's own gear needs more than two professions")
	}
	s.buildPool()
	for slot := range slotCount {
		s.say("pool %s: %d", proto.ItemSlot(slot), len(s.pool[slot]))
	}

	// Each group starts from the previous winner, so only the first searches from the setup's gear.
	bests := map[string]gearSet{}
	shorts := map[string][slotCount][]proto.ItemSpec{}
	start := s.original
	for _, group := range s.j.Groups {
		began := time.Now()
		s.say("== %s", group.ID)
		reqs := s.requests(group)
		if len(bests) == 0 {
			s.trim(group, reqs, start)
		}
		best, short := s.search(group, reqs, start, s.j.MaxPass)
		bests[group.ID], shorts[group.ID] = best, short
		start = best
		s.say("== %s done in %s", group.ID, time.Since(began).Round(time.Second))
	}

	// Every winner and the setup's gear are tried against every group, and a group that takes one searches again.
	for _, group := range s.j.Groups {
		reqs := s.requests(group)
		best := bests[group.ID]
		cands := []gearSet{s.original}
		for _, other := range s.j.Groups {
			cands = append(cands, bests[other.ID])
		}
		if s.improve(group, reqs, &best, group.ID+" takes another group's gear", cands, 0, 424242) {
			again, short := s.search(group, reqs, best, 2)
			bests[group.ID], shorts[group.ID] = again, short
		}
		result := s.finish(group, reqs, bests[group.ID], shorts[group.ID])
		// One file per creature or form: a setup holds one mob type and family.
		result.Links = map[string]string{}
		for k, sc := range group.Scenarios {
			result.Links[sc.Name] = s.export(fmt.Sprintf("%s/%s_%d.siml", s.j.Out, group.ID, k), reqs[k], bests[group.ID])
		}
		js, _ := json.MarshalIndent(result, "", " ")
		os.WriteFile(s.j.Out+"/"+group.ID+".json", js, 0o644)
		s.say("RESULT %s dps=%.1f original=%.1f gain=%+.2f se=%.2f", group.ID, result.DPS, result.OriginalDPS, result.Gain, result.GainSE)
	}
}

// linkBase is the page the exported links open: the local dev site, or BIS_LINK_BASE.
func linkBase() string {
	if v := os.Getenv("BIS_LINK_BASE"); v != "" {
		return v
	}
	return "http://127.0.0.1:8081/forever/rogue/dps/"
}
