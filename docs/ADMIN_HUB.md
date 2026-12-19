# GatorVault Admin Hub

Canonical ops console for GatorVault. **Not part of the iOS App Store review surface.**

## URLs

| URL | Purpose |
|---|---|
| `/admin/hub` | Unified Admin Hub (preferred) |
| `/admin` | Same shell as hub |
| `/admin/login` | PIN login → redirects into hub |
| `/vault/admin` | React stub that redirects to `/admin/hub` |

Legacy bookmarks (`/admin/ops`, `/recruiting-admin.html`, etc.) redirect into hub hash routes.

**Default landing:** `#beat-desk/desk`

## Operator Notecards (Charles mode)

Plain-English playbook cards on **Beat Desk** and **Command Center**:

- **Do this now** — numbered daily steps
- **If red / yellow — do this** — concrete next steps (STALE vs FAIL vs kitchen waking vs Film Room catalog vs sidebar red)
- **Red tile playbook** — Top Issue strip + Full Ops cards show a yellow **What to do** line and an orange fix button (ex: **Rebuild Film Room catalog**), not just “Open module”
- **Coach says** (Command Center) — elementary-English explanation of the current Top Issue (what it means, numbered steps, what not to worry about)
- **Clear the red** — sticky green button on every page; wakes server and runs safe fix jobs for real reds (Film Room, recruiting, etc.)
- **Go post** — default when nothing actionable is red; wake-lag / latency-only API is yellow (ignore) so Charles isn’t blocked from Beat Desk
- **Wake lock** — while the server is waking, Deploy recovery stays disabled (spamming it makes fail noise)
- **API status light** — top-right pill is always visible: **green API OK** / yellow API waking / **flashing red API DOWN**. Click to recheck. Soft orange banner = kitchen waking (503) **or brief network blip** (grace window). **Flashing red banner + ops strip + `[API DOWN]` tab title** = confirmed Render **502/504** — App Store / War Room login will fail until `gatorvault-api` is restarted/redeployed. Do not treat orange wake as “API DOWN.”
- **502 flap control (Aug 2026):** hub-warm runs at **:12/:42** (not :00/:30); recruiting-ingest at **:15** every 2h; spaced fork skips when parent RSS ≥ `HUB_SPACED_FORK_PARENT_RSS_MB` (850); warm yields `HUB_WARM_YIELD_MS=50` between keys. **Boot warm OFF** (`HUB_BOOT_SKIP_WARM=true`) — cron owns refill so deploys do not 502-loop. Beat Brief times out at 25s with a clear retry instead of hanging.
- **2-minute API downs:** the Render disk cannot do zero-downtime. Autodeploy only when `server/**` (except tests/scripts) or `render.yaml` changes — a Netlify edge / client / docs / cron-script commit must not rebuild `gatorvault-api`. After a real API deploy, heavy crons (recruiting-light On3 / beat / allowlist / hub refresh) soft-skip for `BOOT_HEAVY_MIN_UPTIME_SEC` (8 min) so `:00` cannot 502-loop the young instance. Score alerts stay live. `server.js` now listens and answers `/ready` **before** requiring recruiting/admin/auth modules.
### Elite API stability (keep every product job)

Heavy work (On3, beat ingest, allowlist-intel, hub refresh/warm, Film Room YouTube) is **queued**, not disabled. Overlap waits its turn so members still get every feature while `/ready` stays green. Look for `[heavy-job-gate] start|done` in Render logs. Do **not** re-enable stay-green / strip crons to “stabilize.”

**Live schedule (no Codemagic for slate + Game Week intel edits):** `GET /api/schedule?year=2026` reads `server/data/schedule/2026-season.json` (Render override `/var/data/schedule/2026-season.json`). Schedule page + Game Week Command Center (Keys / Film Notes / Scouting) fetch that API. Git-bundle keys / film / scout / swing **always** overlay Render durable, even when official-box sync stamps a newer `updatedAt`. Box URLs and official finals still follow the stamp so discovery is not wiped. After the live-fetch client bake is in the iOS binary, add/move games **and** update weekly film intel (`film`, `filmNotes`, `keys`, `opponentTendencies`, `defenseTendencies`, `specialTeams`, `offenseScout`, `defenseScout`, `howUFWins`, `scoutingReport`) by editing the JSON / admin `PUT /api/schedule` only — same pattern as depth chart. `filmNotes` / `opponentTendencies` / `defenseTendencies` / `specialTeams` / `film` = fan Film Notes + Scouting Report. Public `GET /api/schedule` **empties** `offenseScout` / `defenseScout` and **omits** `scoutingReport` so the current App Store mapper falls back to those fan fields (no Codemagic). Raw desk scout stays on disk — `GET /api/schedule?desk=1` + admin PIN, or the `PUT` response. Never dump “film-confirmed” source tags on the main Game Week rail. Each game’s `tickets` object should hold **event deep links** (`official` / Ticketmaster, TickPick, StubHub) — not marketplace search URLs — so Buy Tickets opens that matchup. `GET /api/schedule?year=2026` reads `server/data/schedule/2026-season.json` (Render override `/var/data/schedule/2026-season.json`). Schedule page + Game Week Command Center (Keys / Film Notes / Scouting) fetch that API. After the live-fetch client bake is in the iOS binary, add/move games **and** update weekly film intel (`film`, `filmNotes`, `keys`, `opponentTendencies`, `defenseTendencies`, `specialTeams`, `offenseScout`, `defenseScout`, `howUFWins`, `scoutingReport`) by editing the JSON / admin `PUT /api/schedule` only — same pattern as depth chart. `filmNotes` / `opponentTendencies` / `defenseTendencies` / `specialTeams` / `film` = fan Film Notes + Scouting Report. Public `GET /api/schedule` **empties** `offenseScout` / `defenseScout` and **omits** `scoutingReport` so the current App Store mapper falls back to those fan fields (no Codemagic). Raw desk scout stays on disk — `GET /api/schedule?desk=1` + admin PIN, or the `PUT` response. Never dump “film-confirmed” source tags on the main Game Week rail. Each game’s `tickets` object should hold **event deep links** (`official` / Ticketmaster, TickPick, StubHub) — not marketplace search URLs — so Buy Tickets opens that matchup.

**Game Week scout + keys structure (Ole Miss week forward):** Stamp the pasted scout and 3 keys **verbatim** — full titles and full paragraphs. Do not catchphrase-shorten (`Stay Home` / `Play the Shot` / `Run the Front`) or rewrite the bodies. This week's keys: `Maintain Lane Discipline & Crowd Chambliss` / `Cap the Vertical Shots` / `Establish the Downhill Run Game`. Scouting Report offense (`opponentTendencies`) is schematic identity → efficiency → situational → personnel (QB, WRs, run). Defense (`defenseTendencies`) is schematic identity → pass rush → metrics / red zone → front + names → secondary + the hole. Special teams (`specialTeams`) is kicker truth + 2-pt / 4th-down personality — do not leave the generic “Win field position” defaults on a sat week. Bottom line (`film` / `filmNotes[0]`) is they go as [QB] goes plus the three keys in one sentence. Never Lane Kiffin as 2026 Ole Miss. Golding still calls D. Coverage shells stay off the fan rail.

**Schedule GET speed (API, no Codemagic):** Expected-visitor cards resolve from `server/data/schedule/game-visitors-2026.json` `visitorMeta` — do **not** parse `players.json` on every `/api/schedule` for a name that is already on the list. Keep a named meta for every listed slug (Ghioto / Jernigan included). `getScheduleBoard` memos by year + file mtime; `PUT` / `saveScheduleBoard` clears it. Current App Store already live-fetches the board.

**Remaining-season predictions (weekly, no Codemagic):** `GET /api/schedule` overlays remaining-game `ufPct` / `pred` from official UF scoring form (`server/lib/schedule-form-preds.js`) — season PPG blended toward a 31-pt SEC baseline, then opponent tier + home/road. Do **not** leave a 28–21 grind on the board while Florida is averaging ~50. Do **not** flip Texas or Georgia to a UF win off G5/FCS tape. After each Saturday, finals update the form automatically. Set board `predThrough` (e.g. `2026-W5`) and keep `client/lib/schedule-data.ts` in sync (seed fallback only). Remaining-game leans are live `/api/schedule` only — first paint does not show last-good or seed scores (no bake per restamp). Apply the board as soon as the GET lands; do not wait on hub warm-poll. **1.0.30 bake:** ship the client live-only paint (`#777`) so leftover last-good scores do not flash. After that binary, Saturday restamps stay API-only. Ole Miss week is the official LSU PBP sit (`filmWatched: false` until condensed is up). Rivalry-badge bake is **1.0.26** — do not wait on Codemagic to move the prediction board.

**Game Week Swing Impact (weekly, no JSON rewrite):** `/api/schedule` computes each swing card from official 2026 box form (`productionStats.recentGames` with week < this game) plus this opponent’s rush/pass look. Identity floors keep Baugh from looking like a 72 role card. Official-box sync clears the 5-minute production cache so the next GET restamps. Do not invent an Auburn (or later) line that is not on the official box.

**Community Staff open (no Codemagic):** Cron publishes a rotating daily prompt. To set today’s topic on demand:

```bash
curl -sS -X POST https://gatorvault-api.onrender.com/api/community/admin/daily-open \
  -H 'Content-Type: application/json' -H 'x-ops-pin: YOUR_PIN' \
  -d '{"title":"Daily open: your topic here","body":"Prompt for members…","categorySlug":"locker"}'
```

Omit `title`/`body` for the normal cron ensure. Optional edit any thread: `POST /api/community/admin/thread/:id/edit`.

**Tier B (request path):** Hub + FutureCast Lab **GETs never sync-rebuild**. They serve memory → stale → durable `hub-runtime` / deploy snapshot, and return `status: building` only on a true cold miss. Refill is owned by:

- **Keepalive:** ping-only (`KEEPALIVE_FULL_TOUCH=false`). Do **not** re-enable full touch — it stampeded HP/bundle and sync-parsed `players.json` on the web dyno, starving Render `/ready` into 502 restart loops.
- **Boot:** `HUB_BOOT_FORCE_WARM=true` — priority-**lite** (hero/class/**footprint+commits**) first, then **spaced elite fill** (HP → sequential bundle → master-board) with large gaps so Starter does not OOM. HP board-truth heal index warms deferred after lite (never on GET).
- `POST /api/recruiting/hub/warm-memory?mode=spaced` (cron `gatorvault-api-hub-warm`, every ~30m; Admin PIN also works). Modes: `lite` | `spaced`/`elite` | `bundle` — **lite includes Class footprint + commits** so map tallies refresh without Codemagic. Cron uses **2028-only** spaced years and does **not** pass `force=1` (force-restart every tick overlapped fork workers → OOM exit 143 + `/ready` 5s timeouts). Pass `?force=1` only for a manual restart.
- `POST /api/futurecast/lab-warm` (Admin PIN / cron). Hub-warm cron is **lite** for crash-loop control; `LAB_WARM_URL` on `gatorvault-api-hub-warm` hits lab-warm for 2028 chase/master/trending so Lab plates do not freeze while lite-only runs.
- `POST /api/recruiting/hub/refresh?warmAfter=priority` (cron `gatorvault-api-hub-refresh`)

**Periodic / no-Codemagic surfaces:** Footprint Class tabs, hub commits, class overview, home **NOW** pulse (`GET /api/recruiting/hub/ticker`), FutureCast HP / Closing Top UF Targets, allowlist intel, War Room vault evals. Prefer API/data + durable `/var/data/.../hub-runtime` with bundled seed fallback under `server/data/recruiting/hub-runtime/` (and `futurecast-runtime` for Lab HP). Bump `FOOTPRINT_CACHE_REV` when tally logic changes so poisoned runtime disks cannot stick; lite warm rewrites footprint/commits/**ticker** on the ~25m cron. Home NOW is **three weekly pillars**: Game / Visitors (or Road) / Season. ABC lives on Game only. Visitors ticks names. Any Florida commit/flip this week takes the middle slot as **News** — bigger than visitors. On the road (no visitors), that slot fills with the week’s Florida commit if we have one — never NA. Game and Season stay. Optional copy: `server/data/home/weekly-now.json` (`weeks` place/standing + root `seasonTicks` extra Season items — empty the array to drop without Codemagic). `GET /api/recruiting/hub/ticker` is a direct now-pack (`status: ready` + `nowWeek`, no hub-cache `building` — iOS 1.0.29 throws building away). Ticker cache `t16` leftover plates are unused for this GET. Client keeps last-good `nowWeek` and never falls back to the hub-bundle class-rank seed when the 30s refresh misses. Never depends on Codemagic for the weekly copy.

**Prepared-meal profiles:** `GET /api/player/full-profile/:slug` serves durable dossier stamps first (`X-Profile-Cache: STAMP`) — identity, War Room vault scouting, tape, ranks — and overlays **live On3/RPM + live Vault Scouting**. Roster meals stay on `roster/players.json` via resolve (stats land there later). Re-stamp allowlist: `node --import tsx server/scripts/stamp-player-profiles.js --write-bundle`. Env: `PROFILE_STAMP_FIRST` (default on).

**Priority Chase elite bar (2028):** Chase cards must meet Charles’s profile bar — real stars + school, Fit &gt; 0, and live War Room Vault Scouting (`comparison` + `projection` + ≥2 strengths, not provisional). Thin soft shells stay off the board until film desk persists the eval (`upsert-vault-film-eval.js`). Gate: `server/lib/elite-chase-profile-bar.js`.

**Vault Scouting (iOS):** Film-desk Pearl cards (`filmWatched:true` / Vault film desk verified) are protected from beat `scouting-database` sync clobber. Provisional drafts (`PROVISIONAL` / `filmWatched:false`) stay hidden from fans. Master-board GETs soft-serve disk/`hp_soft_seed` so Lab never sticks on empty `status:building`.

Lab polish: unknown stars are `null` (not `0★`); Early Discovery cold miss serves allowlist soft payload (no Loading…); workers use capped heap. Lab HP: Pro 4GB runs spaced child-worker refresh (`HUB_SPACED_WARM_LAB=true`) and writes durable leftovers; bundled `futurecast-runtime` seed is emergency backup only. Spaced steps **release hub memory** (disk fallback) before bundle/HP, then restore lite. Fork workers are **serialized** (one child at a time; default heap 1024MB). Look for `[recruiting-hub] boot priority-lite warm` / `primed Lab HP from seed` / `spaced elite fill queued` / `spaced step` / `warm-memory` in Render logs. Env knobs: `HUB_GET_NO_SYNC_BUILD`, `FC_GET_NO_SYNC_BUILD`, `HUB_BOOT_FORCE_WARM`, `HUB_SPACED_ELITE_WARM`, `HUB_SPACED_WARM_YEARS` (default `2028`), `HUB_SPACED_WARM_LAB`, `HUB_SPACED_WARM_GAP_MS` (code floor ≥240s), `HUB_SPACED_WARM_START_MS` (code floor ≥180s), `HUB_SPACED_WARM_MASTER` (opt-in), `HUB_BUNDLE_SEQUENTIAL`, `HUB_SPACED_WARM_FORK` (child-process warm; HP worker loads `tsx`). Stale Render dashboard values below the floors are ignored.
- **App Store gate** — internal 7-day stability checklist (QA + Product Health ≥ 90). Codes like `product_intel_below_90` mean the vault scorecard is under 90 — **not** a message from Apple / App Store Connect
- **What the buttons mean** — Open / Copy Brief / Refresh / etc.
- **Vault feed 2028+ (7am / 7pm ET)** — dedicated cron feeds FutureCast Lab + recruiting for **2028/2029/2030+** from trusted beats: updates existing players’ intel, monitor-provisions new names into Vault (API only — no Codemagic), **never auto-adds 2027** (handpick / flip chart), **blocks staff/coach phantoms**. Hourly tick; a missed **7am stays owed until 7pm**, a missed **7pm stays owed until the next 7am**, so an 11:03 restart or a noon deploy still writes the slot. The API **accepts immediately** and finishes in the background (already-done slots no-op). Scheduled cron skips allowlist, full beat-ingest, and the X/Nitter writer pull (those have their own jobs; the writer pull used to hang Starter so the heartbeat died and the slot wrote zero names). Cheap cron/Hub passes skip beat-ingest (ingest has its own job and 502'd Starter) and do **not** wait on the heavy-job gate behind On3 ingest. A dead “running” stamp that already wrote names **closes as warning** (slot done — do not re-pour). Empty death stays error so hourly catch-up retries until the next 7am / 7pm. Cheap cron/Hub only updates existing 2028+ board names (no stadium / headline phantoms). An in-process lock only blocks while the disk heartbeat is live or the lock is younger than 15 min — a stale lock must not eat the next slot. FutureCast panel always shows **live** 2028 allowlist intel coverage (any / last-30d / visit gaps), not only the last vault-feed stamp. `/api/futurecast/health` exposes the same pours. `j-c-wessel` aliases to `jc-wessel` so beat rows count. **Run now** pours from the existing beat cache (pass `skipBeatRefresh:false` only when you mean a 90s budgeted X pull). GNL / `/api/live/beat/refresh` own the writer pull and now time out + warm the dashboard async. Also merges **On3/Gators Online team-news articles** (title resolve) into Created/Updated — not tweets-only. Proof: FutureCast panel → “Vault feed 2028+” card (created / updated / unresolved / beats fetched / empty reason / allowlist cov) or `GET /api/admin/hub/vault-feed-2028`. Manual: Job Queue `vault-feed-2028-sweep` or Run now on that card. Hard-refresh Hub after deploy (`hub-fc-v8`). Proof tables list Updated (what changed + beat cue) and Unresolved (reason + beat cue).
- **Don’t touch** — Legacy consoles + calm guidance for “kitchen waking”

Beat inbox legend: **LIVE** = fresh · **STALE** = older than 24h (still OK to Open) · **FAIL** = Check API / Refresh. Football only — basketball (5-star PG / PF / hoops commits) stays off the desk.

Collapse/expand is remembered for the browser session (`Show notecards` / `Hide notecards`).

## Freeze boundary (App Store review)

Safe to change while an iOS build is in review:

- `server/admin*.html`, `server/js/admin-hub*.js`, `server/js/admin-embed.js`
- `server/lib/admin-hub-routes.js`, `server/lib/admin-pin.js` (admin-only)
- Netlify static publish of admin assets

Do **not** couple Admin Hub work to:

- Vault membership / IAP / account deletion
- App Review demo credentials
- iOS binary / Codemagic / App Store Connect
- Breaking changes to customer-facing vault APIs

## Auth model

Hub login accepts configured operator env pins **and** legacy `GV2026admin` (cron secrets alone do not lock out the legacy PIN). Set `DISABLE_DEFAULT_ADMIN_PIN=true` only when you intentionally want env-only pins.

1. Operator enters PIN on `/admin/login`.
2. PIN is stored in `sessionStorage` (`gv_admin_pin` / `gv_ops_pin`).
3. Hub API calls send `X-Ops-Pin` / `X-Recruiting-Pin` headers (not query strings).
4. Iframe embeds receive PIN via same-origin `sessionStorage` + `postMessage` to `location.origin` — **PIN is not appended to iframe URLs**.

Accepted pins come from env vars (`OPS_ADMIN_PIN`, `ADMIN_PASSWORD`, `RECRUITING_ADMIN_PIN`, …).  
Set `OPS_ADMIN_PIN` in Render for production.

## Primary in-shell panels

| Panel | Route | Role |
|---|---|---|
| **Beat Desk** | `#beat-desk/desk` | Daily loop — Open → packet → Copy Brief → X (+ FutureCast feed card) |
| **Film Desk** | `#film-desk/desk` | Weekly tape — Open game → Charles lock + writer seed → Copy Brief → Review draft (stays off fan rail until he says go) |
| **Command Center** | `#dashboard/overview` | Health, top issues, pipelines |
| **Runbooks** | `#dashboard/runbooks` | Preset ops flows (also replaces old GM re-run tab) |
| **Ops Summary** | `#dashboard/ops-summary` | Tiles, cron freshness, safe re-runs |
| **Job Queue** | `#dashboard/jobs` | Safe re-runs + heartbeats + recent ops logs |
| **Post Studio** | `#dashboard/post-studio` | Advanced inbox/drafts (secondary to Beat Desk) |
| **Members** | `#members/recent` | Newest signups: trial / paid / expired · **Channel** (Website vs iOS app) · marketing Source |
| **Member Activity** | `#members/activity` | Last-seen + short page trail (24h / 7d) · iOS vs website · top pages. Last-seen from sign-in and `/api/session`; page pings from the vault client (iOS trail live since the 1.0.23 bake) |

### Trial / onboarding email (Members)

Trial members should get: **Day 0 welcome** on register, then drip Days **1 / 3 / 7 / 25**, plus trial-clock convert at **5 days** and **1 day** left (`docs/MEMBERSHIP_TRIAL_AND_EMAIL.md`). Paid skipped. Provider: Resend-first (`GET /api/email-status`).

If trials get nothing: (1) check Resend dashboard for delivers/bounces/spam, (2) confirm welcome on a fresh signup returns `emailSent:true` / `provider:resend`, (3) Render cron `gatorvault-api-onboarding-drip` logs (must have `MONITORING_CRON_SECRET` — soft-fail looks green), (4) kill switch `ONBOARDING_DRIP_DISABLED` must be unset. One-shot blasts (iOS update / season preview / **1.0.29 Chase walkthrough**) are separate Admin routes (`POST /api/admin/members/announce-*`) and include active trials. The 1.0.29 letter is **halted** — no boot, `/api/email-status`, or onboarding-cron send. Members → **Send 1.0.29 Chase email** is the only path (stamped `iosAnnounce_1_0_29_chase`; does not re-send unless you pass `force`). Set `IOS_129_CHASE_ANNOUNCE_AUTO=1` only if Charles explicitly wants a boot send again. Members → **Send Georgia week trial email** goes to **active trials only** (paid / expired / operator skipped; stamped `georgiaWeekTrial_2026_10`). `POST /api/admin/members/announce-georgia-week-trial`.

Expired locker win-back: `POST /api/admin/members/extend-trial` `{ emails, days: 30, sendEmail: true }` adds 30 days to `trialEnd` (not a paid/manual grant) and emails a come-back note. Members → Expired also has **+30d** per row and **Extend visible expired +30d**. Skips `@gatorvault.test`, tester/demo, App Review, and paid. After Render: Members hub or `node server/scripts/extend-expired-locker-trials.js`.

Company-inbox account deletes: `POST /api/admin/members/delete` `{ confirm: "DELETE", emails }` or `{ confirm: "DELETE", runListed: true }`. Members → **Delete** on a row, or **Delete inbox list** (Cannon / Clawson / McCoy / Wilkerson). No email is sent. Boot also honors that Sep 24 list once (`inbox-account-delete-2026-09-24.json`). Full name or exact email only — last-name-only McCoy is skipped.
| **FutureCast** | `#futurecast/control` | Targets, 2028 admin allowlist add/remove, early watch |
| **Recruiting Daily** | `#recruiting/daily` | Events, ingest, pipeline |
| **Unresolved Predictions** | `#recruiting/unresolved` | Nameless RPM teasers |
| **Roster & Board** | `#team/board` | In-shell board editor + Vault Grades |
| **QA / Product summaries** | `#qa/summary`, `#product-intel/summary` | In-shell digests |
| **Settings** | `#settings/platform` | Points, tiers, rebuild tools, PIN env reference (no feature-flag UI) |

Sticky **Activity** rail — recent `/api/ops/logs` + local hub actions.

Inline panels **re-render on every visit** so Beat Desk / Command Center / FutureCast stay fresh.

## Legacy consoles (iframe escape hatches)

Nav section marked **Legacy consoles**:

- Content & Media
- Community Admin
- Feedback & Support
- Player Intel Entry (prefer Beat Desk for daily intel → board)
- Self-Runner

Full Ops / Full QA iframes remain under Dashboard / QA as escape hatches.

## FutureCast wiring

1. Beat Desk **Open** builds a **desk-lite** brief from disk + beat store (fast). Live On3 hydrate / elite research / FutureCast feed write run only with `?full=1`.
2. `feedDeskIntelToFutureCast` (full brief) may seed/promote/refresh 2028 targets (never expands 2027 Closing Class).
3. **Allowlist promote rule:** beat + Florida offer → War Room / early-watch monitor OK. **Any Florida campus visit set up** (scheduled OV/UV, visit window, Florida visit log) → auto-add to 2028 admin allowlist (`campus-visit-allowlist-promote.js`) so Chase + Closest can rank them.
4. Desk shows a **FutureCast feed** card when the full path ran (seeded / promoted / refreshed + %).
5. `#futurecast/control` lists admin allowlist extras, board sample, early watch — add/remove 2028 only.

### Winter 2027 portal research (desk names / fan prep)

Jump-early board lives in `server/data/portal/winter-2027-research.json`. **`fanShip` stays false.** Fan Portal Room is **FutureCast → Portal Room** (`/vault/futurecast/portal`). Recruiting stays the class board. Incoming names stay off until a verified transfer fills a roster hole.

- NCAA football window is **January 4–13, 2027** (10 days, first business day after Jan 1). No December football window. No spring football window.
- Sumrall / Caldwell want **10–12 difference makers**, not 30 practice bodies.
- Staff/beat rooms: **both tackles**, **secondary**, **IDL if outgoing**, **QB only if the 2027 starter is not already on the roster**.
- Named portal targets stay empty until a verified beat/On3 item. Do not invent names. Do not upsert `category: portal` from this file. Gap-fillers must `portalGapFitsNeed` (same room, college previous school, not already a Florida commit).
- When a portal player commits to Florida they land on the recruiting class cards with a **Portal transfer** stamp, then get a Vault Scouting profile the same way as HS (`upsert-vault-film-eval.js`).
- **Call stay-back (daily):** recruiting-light `portal-targets` sweep checks every GatorVault Call name against the transfer wire + recent intel for return / re-sign / “going back to school.” A match writes `returning-stays.json`, drops them off the hunt, and stamps `GET /api/recruiting/portal-stay/last-report`. JC Evans (JMU announced 2027 return, Dec 15 2026) is the pattern — do not leave a stayed name on the board for an X post.
- Loader: `server/lib/portal-winter-research.js`. Fan `getPortalBoard()` must stay empty until a ship call. Fan prep: `GET /api/recruiting/portal` → `prep`.

### API crash-loop note (Aug 20)

If Open shows “still starting,” the Render API is flapping HTML 502 (event-loop starve past ~5s `/ready`). Guards: skip boot warm, disable in-process background hub refresh, hub-warm cron **lite** only, desk-lite Open Brief, 25s brief timeout.

## Film / highlights in Copy Brief

Curated Hudl / On3 highlight traits live in `server/data/recruiting/film-traits.json` (keyed by player slug).

1. Beat Desk **Open** / **Copy Brief** resolves film traits for the slug and embeds a **FILM / HIGHLIGHTS** section in the paste packet.
2. Desk shows a **Film / highlights** card when traits exist.
3. Upsert via Admin Hub API (PIN required):
   - `GET /api/admin/hub/film-traits` — list
   - `GET /api/admin/hub/film-traits/:slug` — one player
   - `POST /api/admin/hub/film-traits` — body `{ slug, playerName, sources[], traits[], vaultFilmAngle, doNotClaim[], clipNotes }`
4. Goal: paste brief → Cursor already has tape facts. Use them in the post; never announce that you’re “different” or ahead of the beat.
5. **Rival rule:** rivals are calm mid-post board context only — never dunk, never the punchline/closer. Close on Florida process.

## Why we chase (Priority Chase cards)

Fan-facing **Why we chase** copy on Priority Chase cards is live from the HP API (`whyWeChase`).

1. **Auto:** generator builds an insider nugget from chase rank + staff / fit / need / board (no score dumps, no hometown lead).
2. **Override anytime:** Admin Hub → FutureCast → **Why we chase (live edit)**, or:

```bash
node server/scripts/upsert-chase-why.js --slug=izayah-vickers \
  --text="Florida already leads Vickers on On3 — staff’s locked on this in-state CB."
```

3. **API:** `GET/POST /api/admin/hub/chase-why`, `POST /api/admin/hub/chase-why/:slug/clear` (admin PIN).
4. **Durable store:** `/var/data/recruiting/chase-why-overrides.json` (seed: `server/data/recruiting/chase-why-overrides.json`).
5. After the one-time client bake that prefers `whyWeChase`, copy edits need **no Codemagic** — next HP refresh picks them up.

Generator voice: multi-factor insider nugget (room need · staff · in-state · named rivals · visit). Admin Load shows **Built from** chips. Override anytime to lock Charles copy.

**Priority Chase standard (Charles):** treat Why we chase like an X post — hand-write overrides for the live chase board in `server/data/recruiting/chase-why-overrides.json` (or Admin Hub). Do **not** ship thin generator templates as final card copy. Generator is fallback only when no override exists.

**Rank language (members first):** never write ambiguous `Top-20 EDGE` / `Top-50 DL`. Say what the number is — overall vs position — e.g. `No. 17 overall and a top-5 EDGE`, `No. 22 overall and the No. 1 IOL`. Fans should not have to guess.


## Film Desk (weekly tape packet)

Admin Hub **`#film-desk/desk`**. Same loop as Beat Desk, for games:

1. **Open** a 2026 game.
2. Charles lock is the brief: **What they ran / How it played / Do not say / snap locks**.
3. Writer film (GNFP, Landon Tengwall, James DiRocco) is an **INTERNAL intel seed** — absorb a fact, never name writers, never dump GNFP/Patreon wording onto the Review.
4. **Copy Brief** → paste into Cursor → draft Review.
5. Fan Review stays **off** until Charles says go (`filmWatched: false` + `PROVISIONAL`).

Packet files: `server/data/film-room/desk/sources.json` + `server/data/film-room/desk/games/<id>.json`.

```bash
node -e "const d=require('./server/lib/film-desk-packet'); console.log(d.buildInbox().items.map(i=>i.gameId+':'+i.locked));"
node -e "const d=require('./server/lib/film-desk-packet'); console.log(d.buildFilmDeskBrief('fau').pasteText.slice(0,400));"
```

Do **not** auto-write a live Review from the writer pile. Your tape wins when a seed contradicts the lock.

## GatorVault Film Review (weekly Florida board)

Film Room **Review** is our postgame board (offense / defense / specials). It is **API-backed** so a tape watch can go live without Codemagic after the 1.0.23 fetch is in the binary.

1. Author UTF-8 JSON under `server/data/film-room/reviews/<id>.json` (`week-1-fau-2026.json`).
2. Set `filmWatched: true` and `watchStandard: "broadcast"` or `"all22"` only after the Florida tape is actually watched. Official PBP stays `"official-pbp"` and stays off the fan rail.
3. Persist:

```bash
node server/scripts/upsert-vault-film-review.js --file=server/data/film-room/reviews/<id>.json
```

4. Confirm `GET /api/film-room/reviews` lists the board (`live: true`). Optional: set `vaultReviewId` on the schedule game so Game Week links to it.
5. Commit the review JSON + schedule pointer. Render serves it; no App Store rebuild.

Do **not** ship a live Review from box score / play-by-play alone.

## Roster production stats (no weekly Codemagic)

Team profile Stats tabs read `productionStats` on `roster/players.json` via `/api/roster/players/:slug`. After the **one-time 1.0.25** bake (Stats tab accepts `source: official`), weekly numbers are **API-only**.

1. **Official UF box cron** (`roster-official-box-sync`) — Render platform-ops, every 2 hours, first in `PLATFORM_OPS_JOBS`. Stamps any completed week that is not already on the roster, and rechecks the latest game-day box (game-center link on the schedule) so the next final lands without a manual run. One new box stays inside the 120s job timeout. OL / P / LS / DNP still get no traditional box line (we do not invent zeros). Writes also land on Render `/var/data/roster/production-stats.json`. A later week wins over a newer timestamp on an older week, so a CFBD refresh cannot hide the new game.
2. **CFBD nightly** (`roster-stats-sync`) — career backfill. Official in-season weeks are merged forward so a late/empty CFBD pull cannot wipe Game 1+.
3. Manual / dry-run:

```bash
node server/scripts/sync-roster-official-boxes.js --dry-run
node server/scripts/sync-roster-official-boxes.js --game=scar
node server/scripts/sync-roster-official-boxes.js --rebuild
```

Job Queue: `roster-official-box-sync`. The in-process timer (`ROSTER_OFFICIAL_BOX_SYNC_ENABLED`, default on) only runs when `X_SCHEDULED_JOBS_ENABLED` is true. The week-to-week path is the platform-ops cron above.

Do **not** start Codemagic to refresh weekly stats. The 1.0.25 bake is the last Stats-tab client change.

## Player projection / comp in Copy Brief

Recruit briefs embed a **PLAYER PROJECTION / COMP** block from War Room breakdowns (`comparison`, `projection`, optional `schemeFit` / `nflProjection` in `server/data/war-room/breakdowns.json`). Beat Desk shows the same card on **Open**.

### Charles standard (do not re-litigate per player)

**Projection** = contribution path + ceiling, sold clean — and **position-true**:
- **When:** packages as a freshman / Year 2–3 / multi-year project
- **Role:** must fit the position — QB is develop → compete for the job → starter upside (**never** “rotational QB”); EDGE/WR/DL/OL may use depth · rotation · every-down when true
- **Ceiling:** starter / every-down / All-SEC upside as appropriate (sell the upside — never write “not All-American” or other downplay lines)

**GatorVault player comp** = size filter first, then traits:
- **Body size is non-negotiable:** height within ~1–2" of the recruit; same frame/build family
- Then similar **win traits** from tape (not size-only, not traits-only at the wrong height)
- Not a higher elite band than the projection (if the comp is an All-American household name, the projection has to match)
- Do **not** default to Florida alumni — only if that is clearly the best size + tape fit
- Example fail: 6-5 / 190 QB ≠ 6-1 pocket QB, even if both are “upright progressive”

1. Film desk / Open **reads** War Room `projection` + `comparison` when available.
2. **Copy Brief** always prints both — War Room values when present, or “none on file — AGENT MUST DRAFT” instructions when empty.
3. Cursor post must always include: **HEADER** (intel leap) + deeper film eval (2–3 tape specifics) + short projection clause + one calm size-matched GatorVault comp mid-post. Never close on the comp.
4. **Persist (required):** after drafting a new eval/comp/projection, write it into War Room + film-traits with `node server/scripts/upsert-vault-film-eval.js` (JSON under `server/data/war-room/vault-evals/`). Do not leave comps only in the X draft.
5. Commit cards / profiles pull Comp + Projection live from War Room (`getVaultScoutingForSlug`) — no app rebuild.
6. Confirm with Charles before treating a brand-new eval/comp as live FutureCast card copy (Charles asking to embed = confirmation).

### On3 / Hudl highlight LINK in Copy Brief

For **every** Beat Desk recruit:

1. **Open** → auto-pull On3/Hudl highlight URL(s) into the brief (free — no OpenAI).
2. Desk shows **LINK READY** when a highlight URL is on file.
3. **Copy Brief** includes `FILM / HIGHLIGHTS` with the LINK plus an agent instruction: review the tape, then draft.
4. Charles pastes into Cursor → agent opens the highlight link, evaluates, writes the post (board + tape).
5. Bulk link pull: `POST /api/admin/hub/film-traits/hydrate-desk` or `node server/scripts/hydrate-film-traits-from-on3.js --desk`
6. No paid OpenAI vision required for this workflow.


## Shell polish

- Typography: Source Sans 3 + Oswald (not Inter)
- Blue/orange atmospheric gradients on the shell background
- Letter nav marks (BD / CC / FC…) instead of emoji icons
- Sticky **ops strip** under the top bar
- Legacy nav grouped under a divider

## Module health dots

Sidebar dots are **honest**, but desks are scoped so Charles is not blocked by unrelated kitchen noise:

| Module | Dot source |
|---|---|
| **Beat Desk** | API posting health only (wake-lag / 0% 5xx → green) |
| **FutureCast** | Recruiting board freshness |
| **Dashboard** | Full ops overall (Film Room, drafts, API, etc.) |
| **Content** | Film Room + Insider articles |

| Color | Meaning |
|---|---|
| Green | Probe says healthy |
| Yellow | Warning / backlog |
| Red | Failure |
| Gray | Unknown — no probe yet |

Modules without a live signal stay gray (never fake-green).

## Portal OL grades (OT Call)

OL PPG is **the PFF grade itself** (already 0–100) — ESPN has no tackle grades. Do **not** percentile a handful of overlays or a 77-grade leftover-eligible starter looks like a Pass. Do **not** paint an ungraded 6'5 body as the GatorVault Call (Cherry / INCOMPLETE fill). Stamp a real PFF NCAA grade, then the formula ranks him. Exhausted 5-for-5 clocks (Boone / Manuel) stay off.

```bash
node server/scripts/stamp-ol-grade.js \
  --slug=name-slug --name="Full Name" --school="School" \
  --pos=OT \
  --pff=87.9 --snaps=840 \
  --url=https://www.pff.com/grades/ncaa/t
```

`--pos=G` or `C` maps IOL. Guard snaps do not take an OT slot. Source URL must be `pff.com`. After stamp, rescore the GVPS universe (or the next scan). Incomplete size stays off the Call until a grade exists.

## Aggregated APIs

| Endpoint | Role |
|---|---|
| `GET /api/admin/hub/overview` | Command Center payload |
| `GET /api/admin/hub/module-health` | Sidebar dots + alert count |
| `GET /api/admin/hub/search` | Global search |
| `GET /api/admin/members/recent` | Newest members |
| `GET /api/admin/hub/futurecast` | Targets + allowlist summary |
| `GET /api/admin/hub/chase-why` | List Why we chase overrides |
| `GET /api/admin/hub/chase-why/:slug` | One override + generated preview |
| `POST /api/admin/hub/chase-why` | Upsert override `{ slug, text }` |
| `POST /api/admin/hub/chase-why/:slug/clear` | Clear override (resume generated) |
| `POST /api/admin/hub/allowlist/add` | Add 2028 admin allowlist slug |
| `POST /api/admin/hub/allowlist/remove` | Remove 2028 admin allowlist slug |

All require a valid admin PIN header. Member responses never include `passwordHash`.

## Local verify

```bash
node --test server/tests/admin-hub-routes.test.js
node --test server/test/admin-hub-elite-ia.test.js
node --test server/test/admin-hub-futurecast.test.js
node --test server/test/on3-rpm-scale.test.js
```

After Netlify deploy: open `/admin/hub`, confirm Beat Desk default, FutureCast panel, refresh-on-revisit, and that iframe URLs do not contain `pin=`.
