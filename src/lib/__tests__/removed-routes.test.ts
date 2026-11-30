import { describe, expect, it } from "vitest";
import { GAMES_HUB_PATH, removedGameRedirectTarget } from "../removed-routes";

describe("removedGameRedirectTarget", () => {
  it("sends the removed games' pages and everything beneath them to the hub", () => {
    for (const path of [
      "/games/failover",
      "/games/failover/",
      "/games/failover/opengraph-image",
      "/games/script-knight",
      "/games/script-knight/",
      "/games/script-knight/opengraph-image-abc123",
    ]) {
      expect(removedGameRedirectTarget(path), path).toBe(GAMES_HUB_PATH);
    }
  });

  it("is the hub itself, one level up", () => {
    expect(GAMES_HUB_PATH).toBe("/games");
  });

  it("leaves every other path alone, including lookalikes", () => {
    for (const path of [
      "/",
      "/games",
      "/games/",
      "/games/hextris",
      "/games/space-shooter",
      "/games/failover-notes",
      "/games/script-knights",
      "/games/x/failover",
      "/failover",
      "/script-knight",
      "/blog/failover",
    ]) {
      expect(removedGameRedirectTarget(path), path).toBeNull();
    }
  });
});
