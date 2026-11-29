import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRefs, startRun } from "../run-init";
import { runTick } from "../game-tick";
import { explosionScale, spawnExplosion } from "../spawning";
import type { Viewport } from "../types";

// The owner's report: a huge yellow faceted ring and glow disc filled the canvas
// around the ship. Cause: every explosion grew to 0.3 + 2.6 = 2.9 regardless of
// the scale its caller asked for, so the 0.12 muzzle flash fired on every shot
// and the 0.1-0.22 coin sparkles rendered as screen-sized bursts (the glow core
// draws at 1.5x the scale, the 24-sided ring at about 1x as its radius). These
// tests pin that the spawn scale is honoured.

const VIEWPORT: Viewport = { width: 1200, height: 700 };

function stubMatchMedia(): void {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: false,
    media: q,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
}

describe("explosionScale", () => {
  it("starts at half the spawn scale and ends at twice it", () => {
    expect(explosionScale(0.4, 0)).toBeCloseTo(0.2);
    expect(explosionScale(0.4, 1)).toBeCloseTo(0.8);
  });

  it("clamps age outside 0..1", () => {
    expect(explosionScale(0.4, -3)).toBeCloseTo(0.2);
    expect(explosionScale(0.4, 9)).toBeCloseTo(0.8);
  });

  it("grows monotonically with age", () => {
    let prev = explosionScale(0.9, 0);
    for (let age = 0.1; age <= 1; age += 0.1) {
      const next = explosionScale(0.9, age);
      expect(next).toBeGreaterThan(prev);
      prev = next;
    }
  });

  it("keeps a muzzle flash and a coin sparkle small, far below the old 2.9 cap", () => {
    expect(explosionScale(0.12, 1)).toBeLessThan(0.3);
    expect(explosionScale(0.22, 1)).toBeLessThan(0.5);
  });

  it("keeps the biggest burst the game spawns (0.9) well under the old 2.9", () => {
    expect(explosionScale(0.9, 1)).toBeLessThanOrEqual(1.8);
  });
});

describe("spawnExplosion", () => {
  beforeEach(() => {
    stubMatchMedia();
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("records the requested scale and starts at half of it", () => {
    const g = createRefs();
    spawnExplosion(g, 0, 0, 0, "#fde047", 600, 0.3);
    const e = g.explosions[0];
    expect(e?.baseScale).toBe(0.3);
    expect(e?.scale).toBeCloseTo(0.15);
  });

  it("never grows an explosion past twice its requested scale while ticking", () => {
    const g = createRefs();
    let clock = 200_000;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    startRun(g);
    g.explosions.length = 0;
    // A muzzle flash, a coin sparkle and a boss-sized burst.
    spawnExplosion(g, 0, 0, 1.4, "#fde047", 120, 0.12);
    spawnExplosion(g, 0, 0, 0, "#fde047", 360, 0.22);
    spawnExplosion(g, 0, 0, 0, "#ef4444", 900, 0.9);
    const ceilings = new Map(g.explosions.map((e) => [e.id, e.baseScale * 2]));
    for (let i = 0; i < 70; i++) {
      clock += 16;
      runTick(
        g,
        0.016,
        VIEWPORT,
        () => {},
        () => {},
      );
      for (const e of g.explosions) {
        const ceiling = ceilings.get(e.id);
        // Bursts the tick itself spawns (auto-fire muzzle flash) are not in the map.
        if (ceiling !== undefined) expect(e.scale).toBeLessThanOrEqual(ceiling + 1e-9);
        expect(e.scale).toBeLessThan(2);
      }
    }
  });
});
