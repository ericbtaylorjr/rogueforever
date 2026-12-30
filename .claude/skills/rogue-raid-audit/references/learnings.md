# Learnings

## Reading the log
- Energy comes back at 10 a second. The logged amount is before the cost, and logged costs are too high (Hemorrhage 30, not 35; Garrote 30,
  not 50). `lib.mjs` measures the real ones. Misses refund energy. Boot Knife takes 10 off the next finisher.
- A finisher without a combo point entry missed. Combo points carry over to a new target.
- Garrote lasts 27 s, Rupture about 20 s at 4 points.
- Preparation also resets Shank, Ghostly Strike, Vanish and Premeditation.
- Damage events carry the target's armor. Full Sunder Armor and Faerie Fire take a boss from 3,731 to 976.
- Faerie Fire and Curse of Recklessness are both 505 armor and don't stack. The Curse only matters when Faerie Fire is late or missing.
- Potion of Beast Slaying is not in the pull's aura list. It shows only when it falls off.
- Battle Shout, Leader of the Pack and Moonkin Aura show only if they change mid-fight.
- Thistle Tea is logged as "Restore Energy". Its cooldown is 300 s, so in a long fight two fit. Look at the kill before when it wasn't used.
- **Windfury needs you within about 30 yd of the totem.** Up to there every player gets procs on 17 to 25% of swings; beyond it, 2 of 90.
- **Grace of Air missing all fight shows only between pulls**: agility 85 lower than on the other bosses, with no jump later. Check that the
  other Rogue lacks it too. Worth about 61 DPS (Kathris, NwgaMh794bGr3nTt#22).
- **Two Rogues in one raid tell totems from position.** Both without them: the shamans. Only one: that player stood too far away (Onyxia's last
  phase, NwgaMh794bGr3nTt#77: one Rogue was out of range 46% of the time, the other never). Check the other Rogue before blaming the raid.
- Grounding Totem takes the place of Grace of Air until it is put down again (The Wild King, NwgaMh794bGr3nTt#73). It looks like Grace of Air ran out.
- Attack power 42 lower than on the last boss can be Cleansed Vilebranch Medallion taken off, not a missing Blessing of Might. Compare trinkets first.
- "Totemic Call" moves a shaman's totems to them. Strength of Earth with Grace of Air shows as +170 attack power.

- **Scorpok and R.O.I.D.S.**: logged as "Strike of the Scorpok" and "Rage of Ages". Each lasts an hour or until death, they don't stack, and they share a
  one hour cooldown, so after a death nothing may be possible for up to an hour. Scorpok sims at 19 to 20 DPS, R.O.I.D.S. at 11 to 12. `zanza.mjs`
  follows them through wipes and trash. The first night report called four bosses a mistake while the cooldown was running (NwgaMh794bGr3nTt).

## Death Mark
- Stores 12% of your damage per combo point for 6 s (double for bleeds), times 1.2 with Coup de Grace, up to a cap: about 3,500 at 4 points
  and 4,300 at 5 in raid gear. Windfury hits don't feed it.
- Waiting for 5 points loses DPS in the sim (-18 always, -7 on the first one only). Rupture before Death Mark every time: -11.

- It pays 6 s after the press. Pressed in the last 6 s, or just before the boss leaves, it pays nothing: Eviscerate instead.
- Don't wait for a fifth point once it is ready, but do use the cooldown to get one.
- On a fresh target without bleeds it paid 1,200 to 1,500 instead of about 3,600 (Council of Thorns).

- Vanish for damage is worth 0 to 1 DPS in the sim (4 bosses tested), though most top parses use it. Not a finding.
- A flask or potion drunk in the fight costs only the time before it. The draft prices it for the whole pull.

## Traps
- `draft.mjs` prices "Marks that never fit" too high on fights with swaps or phases. Work it out by hand there.
- The APL holds energy for Eureka! and potions. If the player presses them much later, the replay used to wait all that time; it now only does
  within 4 s (Time-Lost Battalion went from 31% to 66%).
- One seed of 10,000 runs is within 0.6 DPS of three seeds, in 22 s instead of 55 s. A variant under 1 DPS on one seed is noise.
- Log and Handbook boss names can differ ("Bandalar, Summit Guardian"): scripts match on the start of the name.
- `rankings()` in `~/dev/wcl/wcl.mjs` caches forever. The audit uses its own query with a one hour limit.
- Warcraft Logs can answer with an empty report while a log uploads, and the client keeps it. `readPull` asks again (Old Gloomlurker, NwgaMh794bGr3nTt#11).
  If a live log still looks cut short, wait for the upload to finish.
- Auras that end on a press share its timestamp, so the APL replay looks 0.03 s earlier.
- The sim has one target and no phases. A pull with a swap sits under its whole spread; that alone is no finding.
- The sim's tick damage already includes crits. Don't add them twice.
- Never crawl `/` with `find` here: it walks the Windows drives.
- Screenshots: the Chromium in `~/.cache/ms-playwright` needs `libasound2t64` extracted with `apt-get download` and `LD_LIBRARY_PATH`.

## Talents
- 13/7/31 Death Mark is tight. Improved Expose Armor holds up Lethality and Blood Splatter (exactly 10 points above them), and the Subtlety tree has
  exactly the 25 points above Boot Knife. Neither Improved Expose Armor nor Master of Deception can give a point to Precision; only Lethality
  or Blood Splatter can. The first audit got this wrong and the user corrected it.

## Per boss
- **Council of Thorns**: top parses stay on one of the two for 89 to 100% of the fight. Some top logs reset the boss so it does nothing, a known
  exploit the user expects to be invalidated: don't measure against them.
- **Time-Lost Battalion**: totems get left at the first boss. **Onyxia**: energy caps in the air phase; stay near the totems in the last one.
- **Sylvestris Dusksong**: all 10 top parses stay on Stormwraith from about 26 to 44 s until the kill, none swap back. Most spend their last points on
  Slice and Dice as Sylvestris goes untouchable. Raid debuffs have to be put on twice; check Gift of Arthas on Stormwraith.
