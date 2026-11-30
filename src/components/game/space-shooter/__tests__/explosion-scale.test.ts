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

  it("advances a tracked explosion through runTick on explosionScale and removes it at the end of its life", () => {
    const g = createRefs();
    let clock = 200_000;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    startRun(g);
    g.explosions.length = 0;
    const base = 0.8;
    const duration = 1000;
    spawnExplosion(g, 0, 0, 0, "#ef4444", duration, base);
    const tracked = g.explosions[0];
    expect(tracked).toBeDefined();
    const id = tracked!.id;
    const startedAt = tracked!.startedAt;
    const tick = () => {
      runTick(
        g,
        0.016,
        VIEWPORT,
        () => {},
        () => {},
      );
      return g.explosions.find((e) => e.id === id);
    };

    // Age 0: half the spawn scale, fully opaque.
    clock = startedAt;
    let e = tick();
    expect(e?.scale).toBeCloseTo(base * 0.5, 10);
    expect(e?.opacity).toBeCloseTo(1, 10);

    // Age 0.5: 1.25x the spawn scale, half opacity.
    clock = startedAt + duration * 0.5;
    e = tick();
    expect(e?.scale).toBeCloseTo(base * 1.25, 10);
    expect(e?.opacity).toBeCloseTo(0.5, 10);

    // Age 0.95: close to the 2x ceiling but not past it.
    clock = startedAt + duration * 0.95;
    e = tick();
    expect(e?.scale).toBeCloseTo(base * (0.5 + 1.5 * 0.95), 10);
    expect(e?.scale).toBeLessThan(base * 2);
    expect(e?.opacity).toBeCloseTo(0.05, 10);

    // Past its duration the explosion is gone.
    clock = startedAt + duration + 1;
    expect(tick()).toBeUndefined();
    expect(g.explosions.some((x) => x.id === id)).toBe(false);
  });
});
