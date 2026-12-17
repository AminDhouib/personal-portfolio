# Music and sound credits

The background music, the round-cleared and round-lost jingles, and the sound effects (including
the risk-warning fanfare) are the original recordings from Pokemon HeartGold and SoulSilver (the Voltorb Flip Game Corner minigame). They belong to
Nintendo, Game Freak and Creatures Inc. They are used here in an unofficial, non-commercial fan
recreation; this site is not affiliated with or endorsed by those companies, and the recordings are
not licensed to it. They live in `audio/` and play as set out in
`src/components/game/super-voltorb-flip/music.ts`: `music_intro.mp3` once, then `music_loop.mp3`
for as long as the game plays, with `music_level_win.mp3` when a round is cleared and
`game_over.mp3` when it is lost. The sound effects live in `../sfx/` (the other half of
this table) and play as set out in `src/components/game/super-voltorb-flip/sfx-samples.ts`, one
file per game event, the same ones the original game plays. The files were mirrored from the samualtnorman/voltorb-flip
recreation (GPL-3.0, see `../sprites/LICENSE`).

The three `theme-*.mp3` tracks in this folder are CC0 chiptunes kept for the skin variants that
were never built; nothing plays them.

| File | Title | Author | License | Source |
|---|---|---|---|---|
| `music_intro.mp3` | Voltorb Flip intro (HGSS) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `music_loop.mp3` | Voltorb Flip loop (HGSS) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `music_level_win.mp3` | Level cleared jingle (HGSS) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `game_over.mp3` | Game over jingle (HGSS) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `tile-flip.mp3` | Tile flip (HGSS sound effect) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `voltorb-pop.mp3` | Voltorb hit (HGSS sound effect) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `level-clear.mp3` | Earned-coins counter tick (HGSS sound effect) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `coin-payout-one.mp3` | Wallet drain tick (HGSS sound effect) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `coin-payout-last.mp3` | Payout closing chime (HGSS sound effect) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `card-flip.mp3` | Memo drawer open and close (HGSS sound effect) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `memo-toggle.mp3` | Memo flag toggle (HGSS sound effect) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `memo-select.mp3` | Cursor move (HGSS sound effect) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `invalid-tap.mp3` | Invalid tap (HGSS sound effect) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `decide.mp3` | Confirmation tone (HGSS sound effect) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `back-button.mp3` | Memo Back and Clear (HGSS sound effect) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `level-up.mp3` | Level up (HGSS sound effect) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `level-down.mp3` | Level down (HGSS sound effect) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `warning-fanfare.mp3` | High-risk flip warning fanfare (HGSS sound effect) | Nintendo, Game Freak, Creatures Inc. | Not licensed: fan use | Pokemon HeartGold and SoulSilver |
| `theme-classic.mp3` | Talking Cute Chiptune | Pro Sensory (Alex McCulloch) | CC0 | https://opengameart.org/content/talking-cute-chiptune |
| `theme-meadow.mp3` | Flowerbed Fields Loop | Zane Little Music | CC0 | https://opengameart.org/content/flowerbed-fields-loop |
| `theme-twilight.mp3` | Slow Melancholic Theme C64 Style | skrjablin | CC0 | https://opengameart.org/content/slow-melancholic-theme-c64-style |

## Attribution of the CC0 tracks

The three `theme-*.mp3` tracks are CC0 (public domain). No attribution is legally required, but is
appreciated per the authors' wishes.

- **Pro Sensory (Alex McCulloch)** - "Just include my name Alex McCulloch. Attribution appreciated but not required."
- **Zane Little Music** - A cute chiptune loop for adventure games.
- **skrjablin** - Commodore SID chip chiptune made with Goat Tracker. Loopable. Dual-licensed CC-BY 3.0 and CC0; used here under CC0.

## Sound effects and the risk warning

The original recordings, restored on the owner's instruction on 2026-11-29 (T-22784) after a
period (2026-10-07 to 2026-11-29) in which they were synthesized in the browser instead. They are
the table rows above, in `../sfx/`. The cue tables in
`src/components/game/super-voltorb-flip/sound-cues.ts` no longer sound; only the lengths the round
flow waits on (the risk warning, the round-cleared and round-lost jingles) are used.
