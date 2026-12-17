import { RISK_WARNING_MS } from "./sound-cues";

// The original Voltorb Flip sound effects and the risk-warning fanfare, restored on the owner's
// instruction (T-22784, 2026-11-29: "bring these back for accuracy, we want it to feel exactly
// like the original game"), finishing what T-6535 did for the sprites, the music and the round
// jingles. They are the HeartGold/SoulSilver effects (Nintendo, Game Freak, Creatures Inc.), used
// in an unofficial non-commercial fan recreation; credits are in
// public/games/super-voltorb-flip/music/CREDITS.md and the game's About block.
//
// The map from game event to file is the one the game had before the synthesized rewrite
// (audio.ts at b6f22fee^), which in turn follows the PlaySE call sites in the original
// pret/pokeheartgold voltorb_flip.c. `ms` is how long the recording lasts (ffprobe duration,
// rounded up): it is when the cue's promise resolves, with or without an AudioContext. The risk
// fanfare is the one cue something waits on, so its `ms` is the timing contract RISK_WARNING_MS.

export type SfxName =
  | "flip"
  | "voltorbPop"
  | "payoutTickEarn"
  | "payoutTickBank"
  | "payoutFinal"
  | "memoSlide"
  | "memoToggle"
  | "cursorMove"
  | "invalidTap"
  | "decide"
  | "backButton"
  | "levelUp"
  | "levelDown"
  | "riskWarning";

export interface SfxSample {
  /** File name under SFX_BASE. */
  file: string;
  /** Linear gain, the level the game played the file at before the synthesized rewrite. */
  volume: number;
  ms: number;
}

export const SFX_BASE = "/games/super-voltorb-flip/sfx";

export const SFX_SAMPLES: Record<SfxName, SfxSample> = {
  /** SEQ_SE_GS_PANERU_MEKURU: every tile flip, and once per column of the fold-down. */
  flip: { file: "tile-flip.mp3", volume: 0.55, ms: 581 },
  /** SEQ_SE_GS_COIN_HAZURE: the Voltorb hit, shortly after the flip. */
  voltorbPop: { file: "voltorb-pop.mp3", volume: 0.65, ms: 1145 },
  /** SEQ_SE_GS_OKOZUKAI: the earned-coins counter tick. */
  payoutTickEarn: { file: "level-clear.mp3", volume: 0.55, ms: 839 },
  /** SEQ_SE_GS_COIN_PAYOUT_ONE: the wallet drain tick. */
  payoutTickBank: { file: "coin-payout-one.mp3", volume: 0.55, ms: 623 },
  /** SEQ_SE_GS_COIN_PAYOUT_LAST: the closing chime of the payout chain. */
  payoutFinal: { file: "coin-payout-last.mp3", volume: 0.6, ms: 1188 },
  /** SEQ_SE_DP_CARD2: memo drawer open and close. */
  memoSlide: { file: "card-flip.mp3", volume: 0.55, ms: 837 },
  /** SEQ_SE_DP_BOX01: a memo flag toggled on a tile. */
  memoToggle: { file: "memo-toggle.mp3", volume: 0.55, ms: 437 },
  /** SEQ_SE_DP_SELECT: the cursor moved. */
  cursorMove: { file: "memo-select.mp3", volume: 0.55, ms: 601 },
  /** SEQ_SE_DP_BOX03: a tap on a revealed tile or a disallowed action. */
  invalidTap: { file: "invalid-tap.mp3", volume: 0.5, ms: 635 },
  /** SEQ_SE_DP_DECIDE: the final-decision tone. */
  decide: { file: "decide.mp3", volume: 0.55, ms: 696 },
  /** SEQ_SE_DP_BUTTON3: memo Back / Clear. */
  backButton: { file: "back-button.mp3", volume: 0.55, ms: 442 },
  /** SEQ_SE_GS_SLOT01: the level went up. */
  levelUp: { file: "level-up.mp3", volume: 0.6, ms: 1009 },
  /** SEQ_SE_GS_SLOT03: the level went down. */
  levelDown: { file: "level-down.mp3", volume: 0.6, ms: 1342 },
  /** SEQ_ME_CARDGAME1: the high-risk flip warning; the board is held for RISK_WARNING_MS. */
  riskWarning: { file: "warning-fanfare.mp3", volume: 0.55, ms: RISK_WARNING_MS },
};

export const SFX_NAMES = Object.keys(SFX_SAMPLES) as SfxName[];
