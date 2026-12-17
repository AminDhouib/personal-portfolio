/**
 * Pages that no longer exist and where their visitors go instead. Failover and Script Knight were
 * removed on 2026-11-29 (T-22786); their game pages (and anything beneath them, such as the
 * per-game OG image) answer a permanent redirect to the games hub instead of a 404, so inbound
 * links and indexed URLs keep landing somewhere useful. src/proxy.ts applies it.
 */
const REMOVED_GAME_PATH = /^\/games\/(?:failover|script-knight)(?:\/.*)?$/u;

/** Where the hub lives; the target of every removed game URL. */
export const GAMES_HUB_PATH = "/games";

/**
 * The redirect target for a removed game's URL, or null for any other path. Matches the slug
 * exactly (`/games/failover-notes` is not a match), with or without a trailing slash or a
 * sub-path. The query string is not carried: the old pages' parameters mean nothing on the hub.
 */
export function removedGameRedirectTarget(pathname: string): string | null {
  return REMOVED_GAME_PATH.test(pathname) ? GAMES_HUB_PATH : null;
}
