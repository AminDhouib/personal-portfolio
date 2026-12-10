# Runbook

Operations reference for this repo's production deployment. **Production procedures come
first** — written so a cold agent with prod down can reach "service restored" using only this
file. A labeled development-environment section follows, covering pitfalls specific to the
maintainer's Windows/OneDrive machine.

See `README.md` for the human quickstart and `DESIGN.md` for why the code is shaped the way it
is (boundaries, conventions, the intentional-design register).

## Production operations

### Health

`GET /api/health` (`src/app/api/health/route.ts`) always returns HTTP 200 with:

```json
{ "status": "ok", "uptime": 12345, "checks": { "db": "connected" } }
```

`checks.db` is a `SELECT 1` against Postgres (`getPool()`, `src/lib/db.ts`) — it catches an
unreachable or down `db` service, the silent failure mode that would otherwise lose leads and
leaderboard writes. **Read the JSON body, not just the HTTP status**: the HTTP status stays `200`
even when the db is down — the top-level `status` flips to `"degraded"` and `checks.db` to
`"unreachable"`, but the response code does not. This means a db outage will **not** fail the
container's Docker `HEALTHCHECK` (which only checks `response.ok`, i.e. the HTTP code) and will
**not** trigger a Swarm auto-restart — only a fully unresponsive process does that. If you suspect
a db problem, curl the endpoint and read `checks.db` yourself:

```bash
curl -s https://amindhou.com/api/health
```

The image's `HEALTHCHECK` (`Dockerfile`) probes the same endpoint from inside the container:
`--interval=30s --timeout=5s --start-period=20s --retries=3`, hitting
`http://127.0.0.1:3000/api/health`. Container-level health status
(`docker inspect --format='{{.State.Health.Status}}' <container>`) requires direct server/docker
access — it is not exposed through the Dokploy API surface available to agents.

### Logs

- **stdout** → Dokploy container logs (the compose service's Logs tab in the panel, or the
  `compose-readLogs` API).
- **API log reads want the full container NAME**, not the short hex id — `compose-readLogs`
  with an id like `41c3cff6d697` returns a 500; pass the name
  (`compose-index-multi-byte-microchip-5usn3s-app-1`-style, from `docker-getContainers`).
- **Exceptions**: `captureException()` (`src/lib/log.ts`) always reports server-side to
  self-hosted Sentry, and additionally forwards a PostHog `$exception` event when both
  `POSTHOG_KEY` and `POSTHOG_HOST` are configured (silently skipped otherwise). The browser-side
  PostHog client in `src/instrumentation-client.ts` is product analytics only, not error capture
  (see Analytics events below).
  Client-side game crashes go through a different path: `gameCrashToReport`
  (`src/lib/report-game-error.ts`) wraps the error and callers pass it to the browser's native
  `reportError()` DOM global — not a custom function — which the already-installed Sentry client
  SDK picks up via its own `window.onerror` listener.
- **Tunnel**: `sentry.devino.ca` isn't reachable from visitor networks (and ad blockers eat direct
  Sentry calls), so browser envelopes are relayed through `/monitoring` (`tunnel: "/monitoring"` in
  `src/instrumentation-client.ts`). Server-side and edge envelopes do not use it: `Sentry.init` in
  `src/instrumentation.ts` sets no `tunnel`, so the server posts straight to Sentry from the host.
  The route (`src/app/monitoring/route.ts`) validates the envelope's DSN and forwards it to Sentry
  (org `devino`, project `portfolio`) with an 8s upstream timeout. The browser's upload is read
  chunk by chunk under a 10s idle deadline (it resets on every chunk) and a 30s overall cap, and the
  5 MiB limit is enforced as bytes arrive (413, stream cancelled), and a declared Content-Length
  over it is refused with 413 before any read. It relays the body as raw bytes (a session-replay
  segment carries a compressed binary item that text decoding would corrupt). Failures log one warn
  line, scope `monitoring`, with a JSON body: `cause` plus `durationMs` and `bytes`. Causes and
  statuses: `body-timeout` (408; also `deadline` idle or total and `declaredBytes`, the
  Content-Length), `body-read-error` (400; client abort or reset; also logs `code`), `timeout` (504;
  upstream deadline), `network` (502; `code` is the underlying errno, e.g. ECONNREFUSED, ENOTFOUND,
  UND_ERR_CONNECT_TIMEOUT), `upstream-status` (a Sentry 5xx or 429 passed through; every relayed
  response also carries upstream's `X-Sentry-Rate-Limits` when present, and a 429 its `Retry-After`,
  verbatim). Search the container logs for `[monitoring]`; the lines are never captured to Sentry,
  so a tunnel outage cannot feed itself.
  `/monitoring` is excluded from `src/proxy.ts`'s matcher on purpose: Next buffers a request body in
  the proxy layer before the handler runs, which hid a stalled upload from the deadlines above
  (measured on a standalone build, 2026-10-21: a 15s pause mid-body answered at 15s, not 408 at
  10s). Check: a raw socket sending `Content-Length: 1000` and 5 bytes, then silence, should get 408
  at about 10s. `e2e/monitoring-tunnel.spec.ts` automates this (and the early 413 on an oversize
  Content-Length) in CI over a raw socket against the production build.
- **Caution**: a hand-built curl envelope to `/monitoring` can get a `200` from the relay yet
  never materialize as a Sentry event — the relay only checks the DSN header and size, not
  envelope well-formedness. Real SDK-generated events do land (observed empirically). Don't
  debug ingestion with raw curl envelopes; trigger a real error path (client or server) instead.
- **Browser Sentry is off on loopback**: `instrumentation-client.ts` enables the SDK (and the lazy
  replay start) only when the page's hostname is not `localhost`, `127.0.0.1` or `[::1]`, so CI's
  Lighthouse/E2E runs and the local compose stack send nothing to the live project. To test
  browser reporting locally, use a non-loopback hostname for the page.

### Deploy

**A merge to `main` deploys production, but only when the whole CI run is green.** Since the
Dokploy pull-mode cutover (PRs #217 and #221) nothing calls the Dokploy API from GitHub: the
workflow holds no Dokploy address and no key, and the old Tailscale `deploy` job and its four
secrets are gone. The path, all in `.github/workflows/ci.yml` on a push to `main`:

1. The gate jobs (`lint-and-test`, `dependency-audit`, `lighthouse`, `e2e`, `db-integration`)
   must pass.
2. `image` builds the Dockerfile once, pushes `ghcr.io/amindhouib/personal-portfolio/app` by
   digest (tag `main-<12 hex of the sha>`), and checks that GHCR serves that digest anonymously
   (the package is public; Dokploy pulls without a credential).
3. `release` (environment `production`, branch policy `main`) runs
   `DevinoSolutions/dokploy-release` v2.0.0 with `delivery: pull`. It waits until the digest is
   anonymously readable, prints the release manifest in its log (`upload-artifact: "false"`), and
   creates a GitHub Deployment with task `dokploy:portfolio` as the wake-up record.
4. Dokploy polls GitHub (outbound only), checks the release against the run, and deploys the
   digest into the compose it stores for the service (`deploy/dokploy-compose.yml`, stored by
   hand; a release moves only the app image digest). It writes its verdict back as statuses on
   that Deployment: `in_progress` "Dokploy accepted the deployment", then `success` "Deployed by
   Dokploy" (environment URL `https://amindhou.com`) or `failure` with a reason. Because it polls,
   the gap between the release job and the deploy varies from under a minute to many minutes.

**Dokploy refuses a release from a run that did not succeed as a whole.** On 2026-12-10 the
`dependency-audit` job of the run for `60bb632d` failed on new advisories; `image` and `release`
still went green (the audit was not in their `needs`), and Dokploy then marked the Deployment
`failure`: "The run did not succeed, so Dokploy released nothing". A green `release` job is
therefore not proof of a deploy; the Deployment status is.

**The deploy target is the compose service**, id `hnV_k4WYHOmodXzsvQeDk` ("Portfolio Compose":
the `app` + `db` stack). An older standalone Dokploy _application_, `9ZeLiZVLfBtm0OwzIWBxI`,
still exists in the panel but is orphaned — no domain attached and a trimmed env block, so
deploying it builds fine and then crashes on the boot env gate. Never target it; it is flagged
for deletion.

**Verify a deploy:**

1. Read Dokploy's verdict for the commit (`<sha>` is the full merge commit):
   ```bash
   gh api "repos/AminDhouib/personal-portfolio/deployments?task=dokploy:portfolio&sha=<sha>" --jq '.[0].id'
   gh api repos/AminDhouib/personal-portfolio/deployments/<id>/statuses --jq '.[] | [.state, .created_at, .description] | @tsv'
   ```
   No Deployment for the sha means the run never reached `release` (a gate failed, or the run is
   still going). `failure` carries Dokploy's reason. Only `success` means it deployed.
2. Live-probe: `curl -s https://amindhou.com/api/health` reports `"status":"ok"`,
   `"checks":{"db":"connected"}` and an `uptime` (seconds) shorter than the time since the
   release; a fresh container is proof the boot env gate passed. Then `https://amindhou.com`
   returns 200 and one API contract spot-checks (e.g. a leaderboard GET). A change with no
   success-path effect on the homepage does not alter the served markup, so trust the uptime
   reset and the Deployment status, never a diff of the HTML.
3. Warm the live-data pages. The image is built without the GA4 and GitHub credentials, so the
   build's prerender of `/` carries fallback figures and `/work/<slug>` has no prerender at all.
   The `/work` pages need no wait: each answers `MISS` once, then `HIT`. `/` only regenerates
   once the build-time page is more than 300 s old; the clock starts at the `image` job's build,
   not at the deploy, so it has usually elapsed by the time Dokploy deploys (Next sends no `age`
   header). Inside that window it answers `HIT` on the baked fallback, which is not a GA4 fault.
   Then:
   ```bash
   for p in /work/shorty /work/unotes /work/caramel /work/upup /work/getitdone; do
     curl -s -o /dev/null "https://amindhou.com$p"; done
   curl -sI https://amindhou.com/ | grep -i x-nextjs-cache   # STALE: regeneration started
   sleep 5
   curl -sI https://amindhou.com/ | grep -i x-nextjs-cache   # HIT: the regenerated page
   curl -s https://amindhou.com/work/unotes | grep -o 'live · last 30 days'
   curl -s https://amindhou.com/ | grep -o '>live<' | wc -l
   ```
   Read `x-nextjs-cache` before blaming GA4: a `HIT` on the first `/` request means the window had
   not elapsed, so wait and repeat. Once `/` has gone `STALE` then `HIT`, the unotes page should
   carry the live badge and the home Work cards a `live` marker for each product with a GA4
   reading. Only if they do not, look for a `[ga4]` warning in the app log (key or property id
   missing) or a `ga4.fetchMAU` Sentry event (the call failed). The reading itself is a 24 h cache
   that starts empty on every deploy.

Do not consider a change shipped until steps 1 to 3 all pass. A merge to `main`, a green
`release` job, and a Deployment without a `success` status are each not that.

**When the release did not deploy:**

- A gate job failed (including `dependency-audit` on a newly published advisory): fix it on
  `main`; the next green push releases. If the cause was transient (a registry hiccup), re-run
  the whole workflow (`gh run rerun <run-id>`) so a fresh `release` job publishes again, but
  only when that run is for the current `main` HEAD: compare `git ls-remote origin
  refs/heads/main` with the run's `headSha` (`gh run view <run-id> --json headSha`). A re-run of
  an older run republishes an older commit over a newer `main`; if `main` has moved on, push or
  merge a new commit, or let the next `main` run release. Whether Dokploy re-reads an old
  Deployment after a partial re-run turns the run green is unverified.
- GHCR was slow to serve the digest anonymously: v2.0.0's readiness probe waits up to 5 minutes
  and fails the `release` step after that. Before v2.0.0 (2026-11-07 and 2026-11-08) Dokploy's
  pull failed with `denied: denied` and a manual re-run of the publish job deployed; re-run the
  `release` job the same way, with the same check that the run is for the current `main` HEAD.
- Never deploy by hand to jump the queue while a release is pending, and do not re-trigger: that
  races the pending pull. The pre-cutover fallbacks (`compose.deploy` over the tailnet, and a
  server-side `git pull` plus `docker compose up --build` in Dokploy's git checkout) no longer
  apply: the cutover stored a raw compose and disconnected git, and neither has been exercised on
  the pull-mode service.

### Rollback

`git revert` the bad commit(s) and push to `main`: the green run releases the reverted `HEAD`
like any other merge. Then run the same verify steps. Dokploy's panel exposes a rollback surface
too, but it has not been exercised here — treat it as unverified rather than documenting it as
procedure.

### Restart / stop / start

Use the compose service's Stop / Start controls in the Dokploy panel, or the Dokploy API from a
machine on the tailnet (`$DOKPLOY_URL/api/compose.<action>` with the `x-api-key` header and the
`composeId` above, where `<action>` is `stop` or `start`). Both act on the **whole stack** — the
`db` service goes down with the app — so expect a brief full outage, not a rolling swap. There is
no compose-level `reload`.

For any code or commit change, the fix is a fresh release: push to `main` (Deploy, above).
`compose.redeploy` and a container-only restart (`docker.restartContainer` with the full app
container name from `docker.getContainers`, or `docker restart <name>` on the server) both exist
and would be the lighter choice for a wedged process whose deployed code is fine — e.g. after
manually repairing data in the db — but neither has been exercised here; treat them like the
panel rollback (unverified).

#### After a host reboot

On 2026-10-16 (07:22Z) `devino-first` rebooted: `db` came back, but `app-1` stayed `Exited (255)`
for about 2 h. The docker journal (07:24:54Z) shows why: `failed to start swarm container ...
failed to set up container networking: attaching to network failed ... context deadline
exceeded`. Dokploy attaches every service that has a domain to `dokploy-network` (a swarm overlay,
for Traefik); at daemon boot that attach can time out before swarm is ready, and the daemon does
not retry a failed start even with `restart: unless-stopped`. It is host-wide (other stacks'
domain services hit it too) and is not `depends_on`, the healthcheck, or this repo's compose file;
`isolatedDeployment` does not avoid it. Do not add a per-stack watchdog service here; the owner
chose one host-level fix.

Fix, outside this repo: the systemd unit `swarm-attach-reconcile.service` on `devino-first`
(enabled, `WantedBy=docker.service`, installed 2026-10-17) runs
`/usr/local/sbin/swarm-attach-reconcile.sh`. It waits for swarm to be active, settles 90 s, then
makes up to 3 passes 60 s apart, `docker start`ing exited containers whose restart policy is
`always`/`unless-stopped` and whose `State.Error` contains `attaching to network failed`. The
app container matches. It has not yet been exercised by a real boot.

After any reboot, wait about 5 min for those passes, then check with
`docker inspect -f '{{.State.Status}} {{.State.ExitCode}} {{.State.Error}}'
compose-index-multi-byte-microchip-5usn3s-app-1` and `journalctl -u swarm-attach-reconcile`. If
the app is still `Exited (255)`, run `compose.start` (panel Start or the API pattern above): that
brought the app back on 2026-10-16 at 09:09Z, same container, `/api/health` 200, so it is an
exercised path. Never restart the host or docker to test any of this.

### Data

All persisted data lives in **Postgres**, not on disk. Compose defines a `db` service
(`postgres:17-alpine`) whose data sits on the `db-data` named volume; the schema is created once,
on the volume's first start, from `db/init.sql` mounted into `/docker-entrypoint-initdb.d/`.
Tables: `leaderboard_entries`, `pg_leaderboard_entries`, `pg2_leaderboard_entries`, `leads`,
`arcade_players`, `arcade_scores`, and `arcade_migrations`.
Row shapes mirror the zod schemas in `src/lib/persistence-schemas.ts`. There is no `.data`
directory and no JSON/JSONL file store anymore — the old file-persistence machinery (corruption
quarantine, schema-mismatch archive-then-reset, `validate:data`) was removed in the Postgres
migration.

**Inspect / repair** — needs docker access to the host (locally your own machine; in prod the
tailnet + docker CLI on the server):

```bash
docker compose exec db psql -U portfolio -d portfolio
```

A failed read or write surfaces as a Postgres error: the route catches it, `captureException`
reports it to Sentry (`src/lib/log.ts`), and the request returns an error status rather than
silently losing or corrupting data. There is no in-code migration — `db/init.sql` uses
`CREATE TABLE IF NOT EXISTS` and only runs on a first-ever start, so a schema change means editing
that file and applying the delta by hand against the live db.

The exceptions are the Password Game 2 table and the arcade tables: a runtime ensure-step
(`src/lib/arcade/schema.ts` for the arcade) creates them idempotently at first use, so a
deploy needs no hand-applied delta. A change to the arcade tables means editing
`ARCADE_SCHEMA_STATEMENTS` and `db/init.sql` together; `schema.test.ts` fails if they drift.

**Arcade boards: inspect** (read-only; same docker access as above):

```bash
docker compose exec db psql -U portfolio -d portfolio -c "\dt arcade_*"
docker compose exec db psql -U portfolio -d portfolio -c "SELECT s.board, p.handle, s.score, s.achieved_at FROM arcade_scores s JOIN arcade_players p ON p.id = s.player_id WHERE s.game = 'hextris' AND s.board = 'all-time' ORDER BY s.score DESC, s.achieved_at ASC LIMIT 25"
```

**Arcade boards: delete one player's rows (data surgery).** Find the id by handle, take a
`pg_dump` first, then delete inside a transaction and check the count before committing.
`arcade_scores.player_id` is `ON DELETE CASCADE`, so deleting the player removes every board row
they hold:

```sql
SELECT id, handle, created_at FROM arcade_players WHERE handle = '<handle>';
BEGIN;
DELETE FROM arcade_players WHERE id = '<uuid>' RETURNING id, handle;
-- expect exactly one row; then COMMIT; (or ROLLBACK; if it is the wrong player)
```

**Arcade boards: size cap and read limit.** Every board holds at most 1000 rows: a submit that
wrote a row trims its board back to the top 1000 by score (ties by earliest). So a board
that looks capped at exactly 1000 rows is working as designed, and a player whose score fell
outside the top 1000 has no row there (the API answers `you: null` for them on that board).
`arcade_players` rows are not pruned (see DESIGN.md Known debt). `GET /api/arcade/scores` is
rate limited to 120 reads per 60 s per client IP; a client over it gets a 429 with `Retry-After`,
and the in-memory counter resets when the app restarts. POST stays at 10 per 60 s.

**Legacy leaderboard import (T1b-2): inspect and re-run.** The first arcade request after the
T1b-2 deploy copies the plausible Orbital Dodge and Hextris rows of `leaderboard_entries` into
the arcade tables, once, and logs one line at warn level with scope `arcade:legacy-import`:
"imported N scores for M players (read R: S superseded, U unverifiable, I implausible)" (see
Logs above for how to read it). A database without the legacy table logs "no leaderboard_entries
table" instead, and every later start logs nothing. The marker is a row in `arcade_migrations`
(key `legacy-leaderboard-import-v1`); imported players have `token_hash = 'legacy'` and their
score rows carry `detail.legacy = true`. `leaderboard_entries` is left untouched: it is the
source and the backup, and since T6-3 `/api/leaderboard` answers GET only (no POST exists, so
nothing writes the table), its rows are frozen history. To count the classic Tower Stacker
rows (read-only): `SELECT count(*), max(score), max(created_at) FROM leaderboard_entries WHERE
game = 'tower-stacker'`. Prod's legacy
leaderboard was empty when Part 1 deployed (2026-10-06), so expect the line to report 0 or very
few scores there; that is a correct run, not a failure.
Inspect (read-only):

```bash
docker compose exec db psql -U portfolio -d portfolio -c "SELECT * FROM arcade_migrations"
docker compose exec db psql -U portfolio -d portfolio -c "SELECT s.game, count(*) FROM arcade_scores s JOIN arcade_players p ON p.id = s.player_id WHERE p.token_hash = 'legacy' GROUP BY s.game"
```

To re-run it (take a `pg_dump` first), delete the legacy players (their score rows cascade) and
the marker in one transaction. Rows submitted live since belong to real players and are kept:

```sql
BEGIN;
DELETE FROM arcade_players WHERE token_hash = 'legacy' RETURNING id, handle;
DELETE FROM arcade_migrations WHERE key = 'legacy-leaderboard-import-v1' RETURNING key;
-- expect the legacy players and exactly one marker row; then COMMIT; (or ROLLBACK;)
```

The ensure-step is memoized per process, so the import runs again on the next app start, not on
the next request: restart the app (see Restart above) and read the log line. A failed import
rolls its marker back with everything else and retries on the next request by itself.

**Arcade store test against a throwaway local Postgres** (CI runs it in the `db-integration`
job; locally it needs Docker). The URL must be localhost or 127.0.0.1 with database `arcade_it`
or the test refuses to start. Never use the app's `DATABASE_URL`. The wait loop matters: the
image starts a temporary server to run its init step and then restarts, and only the final server
listens on TCP, so `pg_isready -h 127.0.0.1` succeeds only once Postgres is really up:

```powershell
docker run --rm -d --name arcade-it -e POSTGRES_PASSWORD=arcade_it_local -e POSTGRES_DB=arcade_it -p 127.0.0.1:55432:5432 postgres:17-alpine
for ($i = 0; $i -lt 30; $i++) { docker exec arcade-it pg_isready -h 127.0.0.1 -U postgres -d arcade_it *> $null; if ($LASTEXITCODE -eq 0) { break }; Start-Sleep -Seconds 1 }
$env:ARCADE_IT_DATABASE_URL = "postgresql://postgres:arcade_it_local@localhost:55432/arcade_it"
pnpm exec vitest run src/lib/arcade/__tests__/store.db.test.ts
Remove-Item Env:ARCADE_IT_DATABASE_URL
docker rm -f arcade-it
```

**Privacy and deletion requests.** `/privacy` tells visitors to email the profile address
(hello@amindhou.com, a hosted mailbox) with the subject "Privacy request". That is the whole
intake: there is no form, no API route and no ticket integration. Any email asking what is held
about the sender, or asking for deletion, counts, whatever its subject. Never send a test or demo
request to check this path.

File each request as ONE GetItDone task, by hand (GetItDone MCP or the app): workspace Devino,
project "Personal Portfolio", assigned to Amin, name `[Portfolio] Privacy request <YYYY-MM-DD>`.
Put the requester's address and what they asked for in the notes, not in the name. Complete the
task only after every step below is done and the requester has been answered. The steps match
what `/privacy` promises:

1. **Saved lead rows** (`leads` table: `id`, `name`, `email`, `note`, `source`, `page`,
   `created_at`; the email is stored as typed, so match case-insensitively; double any single
   quote in the address). Reach the prod db as in Inspect / repair above, take a `pg_dump` first,
   SELECT, then DELETE in a transaction and check the row count matches before committing. After
   COMMIT, re-run the SELECT and expect zero rows, then delete the dump file and any copy of it:
   it still holds the person's data.

   ```sql
   SELECT id, name, email, created_at FROM leads WHERE lower(email) = lower('<email>');
   BEGIN;
   DELETE FROM leads WHERE lower(email) = lower('<email>') RETURNING id, email;
   -- expect the same rows as the SELECT; then COMMIT; (or ROLLBACK;)
   ```

2. **Notification email copy.** The notification goes out through Sendly (Devino project, sending
   domain amindhou.com) with `SENDLY_API_KEY`, a key scoped to `emails:send` only. It has the
   subject `New lead from <name>` and a body line `Email: <address>`
   (`src/app/api/leads/route.ts`). Search the mailbox for the address, delete every match, and
   empty Trash too. The repo does not say whether Sendly keeps a copy, so check Sendly's email log
   and remove it there too. A `daily lead email cap reached (daily)` warn in the logs means the day's
   notification budget is spent, and `(per-client share)` means one client used its 3 emails: in
   both cases leads are still stored, so check the `leads` table, not the inbox.
3. **PostHog** (project 22): delete the person whose distinct id is the trimmed, lowercased email,
   WITH its events and recordings. Either use the UI (Persons, open the person, Delete person, tick
   the options to delete events and recordings), or the API:
   `POST /api/projects/22/persons/bulk_delete/` with JSON
   `{"distinct_ids": ["<lowercased email>"], "delete_events": true, "delete_recordings": true}`.
   The deletion is queued, so check later that the person, its events and its recordings are gone.
   The anonymous ids that identify merged into that person go with it.
4. **Arcade scores**, only if the requester can give a player ID (`arcade_players.id`, a UUID). No
   page shows it: ask them to open the browser devtools, Application > Local Storage, key
   `arcade:player:v1`, and send ONLY the `playerId` value, never the `token` (it lets anyone post
   scores as them). It also appears as the `player=` query parameter on `GET /api/arcade/scores`
   in the Network tab. If they cannot, look the player up by handle with the "Arcade boards: delete
   one player's rows (data surgery)" recipe above; handles are not unique, so confirm the right
   row with the requester (or by `created_at`) before deleting. SELECT first, then delete the
   player; `arcade_scores` rows cascade. Check the count as in that recipe, and delete any dump
   taken for it once the re-SELECT shows zero rows:

   ```sql
   SELECT id, handle, created_at FROM arcade_players WHERE id = '<uuid>';
   BEGIN;
   DELETE FROM arcade_players WHERE id = '<uuid>' RETURNING id, handle;
   -- expect exactly one row; then COMMIT; (or ROLLBACK;)
   ```

5. **Sentry**, only if the requester gives a rough time and page: find the matching events in the
   self-hosted Sentry project and delete them. Sentry data is not tied to a person.

**Backup — none scheduled (owner-deferred).** Dump the database manually:

```bash
docker compose exec db pg_dump -U portfolio portfolio > portfolio-$(date +%Y%m%d).sql
```

Restore into a running db service:

```bash
cat portfolio-<date>.sql | docker compose exec -T db psql -U portfolio -d portfolio
```

These mirror standard Postgres backup practice and are unverified against this deployment; restore
into a throwaway db and check it before trusting it. A fresh `db-data` volume starts with empty
tables, so an empty-looking board right after a volume reset is expected, not a symptom of a bug.

### Monitoring reality

**Exists**: Sentry (errors, both client and server), PostHog (server-side exception forwarding,
plus browser product analytics when `NEXT_PUBLIC_POSTHOG_KEY` is set), GA4 (when
`NEXT_PUBLIC_GA4_ID` is set), Dokploy's deployment-state history, the container `HEALTHCHECK`
described above (drives Swarm auto-restart on a wedged/crashed process only).

**Does not exist**: any uptime pinger or external synthetic monitoring, and no alerting/paging of
any kind. Nobody is notified if the site goes down — you find out by checking, or a visitor tells
you.

**Failover verifier (SHADOW rollout)**: every daily verification writes one `failover.verify` line
(warn level, scope `arcade:failover-verify`, a JSON body with `outcome`, `reason`, `drift`, the
claim and the replay). Find them by searching the app container's logs (see Logs above) for
`failover.verify`; count `"outcome":"rejected"` and `"outcome":"shadow-accepted"` against the passes.
From #141 on, `failover.verify` lines with reason `too many replays, try again shortly` (per-client/process
cap 429s) or `the verifier is busy, try again` (503s) are excluded from the legitimate-failure count
(both strings live in `src/lib/arcade/verify-reasons.ts`).

**AI-chat run failures**: these now reach Sentry, as of 2026-07-31. CopilotKit reports them as
`RUN_ERROR` events inside the SSE stream while still answering HTTP 200, so nothing throws
server-side and the 2026-07 multi-day dead-chat outage produced zero Sentry events.
`src/lib/copilot-run-error-tap.ts` mirrors the response body and forwards those frames to
`captureException`, so they arrive tagged `copilotkit:run-error` under a `CopilotRunError` issue.
Captures are sampled per error code (T-6263): the first of each code in a 10 minute window always
arrives, at most 5 do, and the rest are only counted. The warn lines `suppressing further RUN_ERROR
captures` and `suppressed RUN_ERROR captures in the previous window` (with the count) are in the app
logs, so a quiet Sentry during a failing chat can be read against them.
At most 20 codes are tracked (the `(none)` bucket for frames with no code is one of them); further
codes share one `(other)` overflow bucket, and a bucket whose window has ended is evicted to make
room for a new code. State is per process and in memory, so a restart drops pending counts. A
suppressed total is logged only when that code's window rolls over or its bucket is evicted, so a
code that goes quiet may never log its total. Runtime 1.77's `RUN_ERROR` frames mostly carry no code,
so in practice the cap of 5 per 10 minutes applies to most failures combined in `(none)`: a second
distinct failure inside the same window can be suppressed, so read the Sentry count against the
suppression warns.

Note what this does and does not buy you: a broken chat now raises Sentry events, but there is
still no alerting (see above), so nobody is paged — you have to look. And a chat that fails
without emitting a `RUN_ERROR` frame at all would still be silent. When in doubt, verify the way
the outage was originally caught: actually ask it something more than 60 seconds after the page's
first copilotkit POST.

### Session replay

Both Sentry and PostHog record sessions, on amindhou.com: Sentry at 10%, PostHog at about 10%.

| Tool    | Rate lives in                          | Sampling                                                         |
| ------- | -------------------------------------- | ---------------------------------------------------------------- |
| Sentry  | `src/instrumentation-client.ts` (code) | `replaysSessionSampleRate: 0.1`, `replaysOnErrorSampleRate: 1.0` |
| PostHog | PostHog project 22's settings (server) | on-switch and sample rate set in the project, not in code        |

Sentry keeps 10% of sessions whole and every session that raises an error (the SDK buffers in
memory and uploads only on an error), so the error replays are the part you cannot lower without
losing context on a real bug. To change Sentry's rates, edit the two constants and deploy. PostHog's
recorder is never disabled in code (no `disable_session_recording`); to stop or retune it, change
the project 22 recording settings in the PostHog UI, no deploy needed.

Masking is the same on both: every input is masked (lead details typed into the AI chat, game
inputs), an element with the class `ph-sensitive` has its text masked, and Sentry also blocks
`ph-no-capture` elements outright (PostHog blocks that class by default). Page text and media are
recorded as is, because the site is a public portfolio. Put `ph-sensitive` or `ph-no-capture` on
any new element that shows private data. Sentry's replay recorder loads on the visitor's first interaction
(pointer, touch, key or scroll), in its own chunk of about 100 KB gzipped, so it is not in the
first-load bundle and Lighthouse runs and crawlers, which never interact, neither load it nor
spend the replay quota.

**Self-hosted storage impact.** Replays are the largest payload type either tool ingests, far
bigger than an error event or a pageview. Sampling (10% for Sentry, about 10% for PostHog, plus
100% of errored Sentry sessions) bounds the growth, but it is still the first thing to check if
the Sentry or PostHog volume fills. PostHog project 22's recording retention is 5 years, which is
the knob to lower first if storage grows; for Sentry, lower `replaysSessionSampleRate` or shorten
the project's retention.

The self-hosted Sentry's relay now applies per-category quotas (its old 5 envelopes/s nginx
limit is gone). Replay envelopes also pass through the app's `/monitoring` tunnel, which allows up to 5 MiB per envelope and 60
requests a minute per IP.

### Analytics events

Pageviews and autocapture go to PostHog (project "Amin Personal") and GA4. On top of those, the
site sends five named conversion events, each to both PostHog (`posthog.capture`) and GA4
(`gtag("event", ...)`), from `src/lib/analytics.ts`:

| Event             | Fires when                                            | Properties                                                                                     |
| ----------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `book_call_click` | any link to `BOOKING_URL` is clicked                  | `placement`, `path`                                                                            |
| `email_click`     | any `mailto:` link is clicked                         | `placement`, `path`                                                                            |
| `social_click`    | any link to a `socialLinks` URL is clicked            | `network`, `placement`, `path`                                                                 |
| `chat_open`       | the Amin AI launcher opens the chat panel             | `path`                                                                                         |
| `lead_submitted`  | `/api/leads` accepted a lead sent through the AI chat | `source`, `medium`, `campaign`, `referrer`, `referring_domain`, `landing_page`, `lead_surface` |

`lead_submitted` carries the visit's first-touch attribution (a property is absent when it has no
value) and `lead_surface` (`chatbot` for the widget, `ai-page` for `/ai`). Only PostHog also
gets an identity: the same call runs `posthog.identify` with the lead's lowercased email as the
distinct id and `email` / `name` person properties, so in PostHog (project 22, Persons) a lead
is a person whose distinct id is their email, and their earlier anonymous pageviews merge into
it. Find the leads with an Events query on `lead_submitted`, or open Persons and search the email.
GA4 gets the event and its attribution props, never the email or name; the free-text note goes
to neither. This is the owner's 2026-10-15 ruling; see DESIGN.md's register entry, and `/privacy`
describes it to visitors. The site has no consent gate.

`placement` is the `id` of the enclosing `<section>` (`hero`, `services`, `contact`, ...), or
`navbar`, `footer`, or `page`. The first three come from one delegated listener
(`ConversionTracker` in the root layout), so a new CTA is tracked with no extra code. To count
bookings as conversions in GA4, mark `book_call_click` as a key event in the GA4 admin UI; that
is a one-time manual step, not code.

### Analytics proxy (first-party PostHog)

The browser does not call posthog.devino.ca. It posts to `/_p/4qe/...` on amindhou.com; Next
rewrites that to PostHog server-side (`next.config.ts`), and `src/proxy.ts` sends capture requests
(`/e`, `/i/v0`) over an internal hop so PostHog records the visitor's real IP instead of this
server's. Why and how: DESIGN.md's register entries on the proxy path, the capture hop and
trailing slashes.

**Allowed paths.** Only what posthog-js calls is forwarded (`POSTHOG_ALLOWED_PATHS` in
`src/lib/posthog-proxy.ts`), each also with or without its trailing slash: `/_p/4qe/e/`,
`/_p/4qe/i/v0/e/`, `/_p/4qe/i/v1/...` (`/i/v1/logs`, `/i/v1/metrics`), `/_p/4qe/s/` (session recording),
`/_p/4qe/flags/` (`?v=2`), `/_p/4qe/static/...` (a versioned `/static/<semver>/<bundle>.js` is
mapped to the flat `/static/<bundle>.js`; the PostHog host answers `302 /login` for versioned
paths), `/_p/4qe/array/...`, and the exact reads
`/_p/4qe/api/surveys/`, `/api/web_experiments/`, `/api/product_tours/`,
`/api/early_access_features/`. Anything else under `/_p/4qe` (the bare path, `/login`, `/admin`,
other `/api/...`) answers 404 from this app by design. If a new PostHog feature "stops working"
behind the proxy (a 404 on a `/_p/4qe/...` URL in the network tab), the SDK is calling a path
that is not on the list: add it there, with a test. The path is disallowed in robots.txt (`/_p/`,
derived from the first segment of the path constant), and the app's own answers under it (the
404s) carry `X-Robots-Tag: noindex`; a response proxied from PostHog carries only PostHog's
headers (checked on a production build). Capture responses also carry
`x-middleware-rewrite` naming `POSTHOG_CAPTURE_INTERNAL_ORIGIN`; that is expected (DESIGN.md's
register explains why Next re-adds it), so keep that variable free of anything sensitive.

**Host dependency (outside this repo).** The hop lands on a Traefik file-provider router on the
prod host, owned by the Uptimely repo: `/etc/dokploy/traefik/dynamic/posthog-capture-internal.yml`,
router `Host(posthog-capture.internal)` restricted to `ClientIP(10.0.0.0/8)` or
`ClientIP(172.16.0.0/12)` on entrypoint `web`, service `capture@docker`. The compose
`extra_hosts: ["posthog-capture.internal:host-gateway"]` on the app service makes the name
resolve to the docker host, and the `web` entrypoint trusts forwarded headers from private ranges
only, so the proxy's `X-Forwarded-For` survives and nothing public can reach the router. Do not
edit that file from here and never remove the Cloudflare rule that strips `X-Forwarded-For` on
posthog.devino.ca; it is the anti-spoof reason the hop exists.

**Verify after a deploy** (more than a minute after load, with an ad blocker on if you have one):

1. Browser network tab: POSTs to `/_p/4qe/e/` (or `/i/v0/e/`) answer 200, and nothing is sent to
   posthog.devino.ca.
2. `curl -sI https://amindhou.com/about/` answers 308 with `location: /about` (the proxy builds an
   absolute URL; Next sends it relative to the request's own origin). `curl -sI
https://amindhou.com/_p/4qe/login` answers 404.
3. PostHog project 22, a fresh event: its geo properties (`$geoip_city_name`,
   `$geoip_country_name`) match where you are, not the prod host's city.

**Symptoms and fallback.** If browser events stop and the network tab shows `/_p/4qe/e/` failing
with 404 from Traefik, the host router file is missing or the container lost the `extra_hosts`
mapping (see "After a host reboot" for the related network-attach failure). Fastest fix: set
`POSTHOG_CAPTURE_INTERNAL_ORIGIN=` (blank) in the Dokploy compose env and redeploy; capture then
takes the public route, events flow again, and every visitor appears at the host's IP until the
router is restored. The variable is read at request time, so it is a restart, not a rebuild.
Pageviews working but wrong geo means the hop is off or `CF-Connecting-IP` is not reaching the
app (check the Cloudflare proxy status of the amindhou.com record). A local stack has no such
router: set the variable blank in `.env` if it captures at all.

### Search indexing (IndexNow)

The site hosts an IndexNow key file at `public/924e95a6967d10429f3fa42b3c3a2975.txt` (served at
`https://amindhou.com/924e95a6967d10429f3fa42b3c3a2975.txt`); its whole body is the key, no newline. The key is public by design.
The Google Indexing API allotment is 0 for this site (T-1985), so after a content-changing deploy
submit the changed URLs through IndexNow instead: run `indexnow_submit` with site `amindhou.com` and
key `924e95a6967d10429f3fa42b3c3a2975`. A `src/__tests__/indexnow-key.test.ts` guard fails if the file name and body ever diverge.

## Development environment (maintainer's Windows/OneDrive machine)

The following are pitfalls specific to this machine's setup (Windows 11, OneDrive-synced working
copy). They are not universal behavior.

### The dev loop is Docker Compose

`pnpm dev` is `docker compose up --build` (see AGENTS.md): it builds the app image and starts it
alongside the `db` Postgres service, waiting for the db healthcheck. The container runs the
**production** build (`NODE_ENV=production`, `next build` then start — no Turbopack, no hot
reload), so a code change means re-running `docker compose up --build`; because the image is
rebuilt fresh each time, there is no stale-module-graph replay across restarts the way `next dev`
had.

- No host port is published by default (see the comment in `compose.yml`). For a browser, add a
  local-only override — `docker compose up` with an `-f` overlay that adds `ports: ["3000:3000"]`
  to the app service — or reach it via `docker compose exec`.
- Run it detached with `docker compose up -d --build` (`pnpm start` is the `-d` form) and follow
  logs via `docker compose logs -f app`; stop with `docker compose down`. Backgrounding a
  foreground `docker compose up` inside an agent session still risks the session-churn death that
  killed backgrounded `next dev` jobs — prefer `-d` (a real daemon) over a session-backgrounded
  process.
- Needs a local `.env`: at minimum `POSTGRES_PASSWORD`, plus every REQUIRED var — the boot gate
  (`src/env.ts` `validateRequiredEnv`) refuses to start without them, in dev too. See
  `.env.example`.

### The bare `next dev` escape hatch (and its stale-module-graph trap)

Running Next.js outside compose — `pnpm exec next dev` against a local Postgres, with
`DATABASE_URL` and the required vars set in your environment (`.env.example` documents this) — is
a sanctioned fast-iteration path but is not wired to an npm script. Its Turbopack pitfalls, which
do NOT apply to the compose loop above, are:

Turbopack's dev chunk URLs are path-derived and stable across content changes, so browser memory
and disk cache can replay an entire stale module graph across dev-server restarts. Orphaned
`next dev` processes make it worse: if port 3001 is taken, the next server silently binds 3003 —
and killing whatever's listening on 3001 can let an _older_ orphaned process re-claim it instead
of your new one.

Recipe:

1. Kill every node process listening on ports 3001–3005.
2. Confirm `.next` is fully gone before restarting — OneDrive file locks can make a single
   `Remove-Item`/`rm -rf` silently partial, so retry in a loop and verify with a directory-existence
   check afterward, not just a non-erroring delete command.
3. Start exactly one dev server, detached (e.g. PowerShell `Start-Process`), not as a foreground
   or backgrounded-in-session process — a session churn can orphan a backgrounded one.
4. Fingerprint the server you started: note the listener PID's start time and/or the `uptime`
   field from `/api/health`.
5. Use a fresh browser instance (`--disk-cache-size=1`) whose _first_ navigation hits that
   specific server, so there is no stale cache to replay.

### Build/test interactions

Run tests **before** building, not after — and if a build already happened, run
`rm -rf .next` (with the retry-loop from above) before running tests. `pnpm build`'s standalone
output traces stray test files into `.next/standalone`, which vitest will double-count if `.next`
is on disk when it runs (see `vitest.config.ts`'s `test.exclude`, which now guards against this —
still avoid building and testing out of order). Never run `pnpm build` while a dev server is
running against the same `.next` directory.

### Running the E2E suite locally

`pnpm test:e2e` (Playwright, `e2e/`) needs a running production build; it never starts one. The
CI `e2e` job is the reference recipe. On this machine:

1. Build with a throwaway GA ID and PostHog off, so the gtag bootstrap renders but no real
   project key is inlined:
   `NEXT_PUBLIC_GA4_ID=G-E2ETEST000 NEXT_PUBLIC_POSTHOG_KEY= pnpm build`.
2. Copy `.next/static` and `public/` next to the standalone `server.js` (as the CI boot step
   does) and start it detached (`Start-Process` plus a PID file) with `PORT=3001`,
   `HOSTNAME=localhost` and the env gate's bypass sentinel.
3. Run `E2E_CHANNEL=msedge E2E_BASE_URL=http://localhost:3001 pnpm test:e2e`. Chrome spawning is
   unreliable here; Edge is the same engine.
4. Stop the server by PID, then `rm -rf .next` before the next vitest run (see above).

Pointing `E2E_BASE_URL` at production is safe but partial: the specs that fire conversion events
skip themselves off localhost, and every third-party, Sentry-tunnel and chat-proxy request is
aborted either way.

### vitest 4.1.4 quirks

- `vi.hoisted` is unusable here: the transform hoists the callback above the imports it needs.
  Use plain top-level setup plus a dynamic `await import(...)` instead.
- Constructor mocks need `vi.fn(function () { ... })`, not an arrow function — arrows have no
  `[[Construct]]`, and the resulting failure is silent inside a `try`/`catch`.
- Call `vi.unstubAllGlobals()` before other cleanup in `afterEach`.
- Spy on `Storage.prototype.setItem`, not `window.localStorage` directly.
- `AbortSignal.timeout` is not driven by fake timers — use short real timeouts in tests that
  exercise it.

### Raw control-byte trap

Authoring `\x1b`-style escape sequences through agent tool calls can write literal raw control
bytes into a file instead of the intended escaped text — these bytes are invisible to normal
reading but blind `grep`/`ripgrep` on that region. Prefer `String.fromCharCode(...)` when a file
needs to contain a real control character, and byte-scan any touched file afterward (assert no
bytes below `0x20` other than `\n`, `\t`, `\r`) before trusting it's clean.

### CSS reduced-motion cascade rule

`src/app/globals.css`'s `@media (prefers-reduced-motion: reduce)` block is deliberately the very
last thing in the file. It shares specificity with the base rules it overrides (`.pulse-dot`,
`.animate-marquee`, `html { scroll-behavior }`), so at equal specificity the cascade — source
order — is what decides, not the media query. Moving this block earlier in the file would
silently stop it from winning. To emulate the preference in a browser for testing, use the
`--force-prefers-reduced-motion` flag rather than OS-level settings.

### Script Knight's sandbox needs real Workers

jsdom has no `Worker`, so unit tests cover the sandbox in pieces: `worker-core.ts` (the worker's
whole body) is driven with a fake `post` and scope, and `run-client.ts` with a fake Worker and
fake timers. Neither proves the bundled worker file loads, that `lockDown` can remove every name
in a real worker scope, or that the watchdog kills a real infinite loop. Only a real browser
does: the e2e spec runs a program against a production build. If a Script Knight run reports
"The sandbox stopped unexpectedly" in a real browser, check the worker chunk first.

### Browser automation against this site (QA-agent gotchas, learned 2026-07)

- **Windows occlusion freezes rAF**: automated Chrome opened occluded on this machine stops
  delivering `requestAnimationFrame`, which reads as a frozen game. Launch with
  `--disable-features=CalculateNativeWinOcclusion`, use `localhost` (not `127.0.0.1`), and
  assert `document.visibilityState === "visible"` before calling anything a freeze.
- **Headless-Chrome frame ceiling is ~31 fps** on this machine (measured on an idle page).
  Every canvas game reads ~31 fps under automation — that is the compositor cadence, not a
  game throttle; only 500ms+ gaps or identical consecutive canvas readbacks indicate a stall.
- **Playwright MCP writes only under the repo root** (`.playwright-mcp/`, gitignored). Keep
  `.mjs` scratch scripts OUT of it — oxlint lints the directory and a stray script turns the
  commit gate red on an otherwise clean tree.
- **PG2**: the password surface is a custom div over a hidden `aria-hidden` input — `fill()`
  appends and does not drive the game; focus the proxy input directly
  (`document.querySelector('input[aria-hidden="true"]').focus()`) and use keyboard input.
  `keyboard.type` silently drops non-ASCII (it ate the accent in "Réunion") — use
  `keyboard.insertText`. Event controls (FEED / BASKET / STOKE chips, crisis meters) are
  CANVAS-painted with internal hit-rects (`stage/painters.ts`) — they never exist in the DOM;
  click the stage canvas at the chip's visual position (top-right column over the password box,
  38px row stride). The stage canvas also overlays the password box, so a click aimed at the
  text lands on the canvas.
- **Tower Stacker is a canvas game with DOM test seams**: read `data-phase`, `data-floors`,
  `data-score` and `data-streak` on `[data-testid="tower-stage"]` (phases: ready, live,
  paused, over) and click `[data-testid="tower-hit-layer"]` or press Space to drop. It pauses
  by itself when the tab is hidden, the window blurs, or under 35% of the stage is visible, and
  it never auto-resumes: a headless walk that scrolls the stage away must click Paused to
  continue. `?tower-seed=abc` makes a run reproducible. With a coarse pointer Start opens a
  fixed full-screen sheet (`[data-testid="tower-sheet"]`) with an Exit button. It makes no
  network requests.
- **Hextris starts from a canvas click** ("Click to start" — no DOM button), and empty-corner
  canvas readbacks can look frozen; sample the centre band.

### `git push` and the pre-push hook

The pre-push hook (`.husky/pre-push`) runs `tsc`, the env-drift and root-files checks, and knip —
several minutes on this machine — while git already holds an SSH session open to GitHub. GitHub
closes that idle session ("Connection to github.com closed by remote host", exit 141) and the
push fails after the hook has passed. Do not skip the hook; keep the session alive instead:

```bash
GIT_SSH_COMMAND="ssh -o ServerAliveInterval=20 -o ServerAliveCountMax=30" git push origin main
```
