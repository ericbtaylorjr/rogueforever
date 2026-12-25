# The Wild King (Valdrus Blackthorne): forms, types and weights

NPC 250079, Warcraft Logs encounter 3349. Measured 25 Dec 2026. Every form is a buff on the boss.

## Type per form
| Form | Buff | Mob type | Family |
|---|---|---|---|
| Caster (no form buff) | - | Humanoid (Repentance lands, 3 casts) | **Elf** |
| Dread Raven | 1268774 | Humanoid assumed, not tested | **Winged** |
| Spider | 1268815 | Humanoid (3 casts) | none found |
| Thunder Lizard ("Rhino" in the handbook) | 1268826 | Humanoid assumed, not tested | none found |
| Wild Form | 1269150 | Humanoid (6 casts) | none found |

- **Repentance (20066)** can only be cast on Humanoids, so a cast is proof, even though the boss is immune to it.
  No Beast-only spell was seen on him in any form, but a failed cast isn't logged, so that is weak evidence.
- **Elf:** Prism (1308131, 1308132) tripled 32 of 33 hits in caster form, 1 of 19 in Raven, 0 of 66 in the rest.
- **Winged:** Skyshatter, from Secare'alas (1307696), tripled 86 of 86 in Raven, 0 of 427 elsewhere. It triples
  against Dragonkin too, so that alone doesn't prove Winged: Spearing Strike (doubles against Dragonkin) read 1.00x
  over 220 hits in Raven, so he isn't Dragonkin.
- **Ruled out in every form:** Undead and Plant (Rotcleaver 1306622), Dinosaur (Grounded Electroshock 1315996),
  Aquatic (Lightning Strike 23687): normal damage throughout.
- A median over the whole fight hides this. EV-0323 in the WoWSims repo reads "Winged in one of his forms" only from
  the share of tripled hits. Always split by form.

## Phases and time (695 high-ranked kills, median 253 s)
Phase 2 starts with Convoke the Spirits (1269047, 60%), phase 3 with Wild Form (45%). Animal forms last 30 s, the first at
about 0:24, and which ones appear varies: Raven showed up in 68% of phase 1s, and some kills have none at all.

| Form | Phase 1 (77 s) | Phase 2 (76 s) | Phase 3 (110 s) | Fight, time | Rogue damage (70 parses) |
|---|---|---|---|---|---|
| Caster | 42% | 51% | - | 27% | **32%** |
| Raven | 21% | 18% | - | 11% | **11%** |
| Spider | 21% | 17% | - | 11% | 12% |
| Thunder Lizard | 16% | 14% | - | 9% | 6% |
| Wild Form | - | - | 100% | 42% | 39% |

`SPLITS` uses the damage column: 0.32 Elf, 0.11 Winged, 0.57 no family. Until 25 Dec 2026 it was 0.82 Elf / 0.18 Winged,
which counted Spider, Thunder Lizard and Wild Form as Elf. Reproduce the damage and fight-time columns (the time here is over
all 695 kills, the script's is over its own parses):
`scripts/form-shares.mjs 3349 250079 1268774=Raven,1268815=Spider,1268826=ThunderLizard,1269150=WildForm`
