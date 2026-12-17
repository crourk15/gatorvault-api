/**
 * 2026 Florida schedule — bundled seed / offline fallback.
 * Live source of truth: `GET /api/schedule` → server/data/schedule/2026-season.json
 * (durable override `/var/data/schedule/2026-season.json`). Edit the JSON for slate
 * fixes without Codemagic after the live-fetch client bake ships.
 * Remaining-season `ufPct` / `pred` restamp after each Saturday from how Florida
 * and those opponents actually looked (`predThrough` on the API board).
 * Swing `impact` / `trend` are computed at serve from official box form + this
 * opponent — seed 95 is fallback only.
 */

export type ScheduleGame = {
  id: string;
  /** Regular game (default) or open-date bye. */
  kind?: 'game' | 'bye';
  label: string;
  opp: string;
  date: string;
  venue: string;
  ufPct: number;
  tv?: string;
  keys: string[];
  swing: { name: string; role: string; impact?: number; trend?: 'up' | 'down' | 'flat' }[];
  /**
   * Optional Matchup Edge axes (0–100). When present, Game Week uses this
   * instead of the win% formula. Stamp from the sit — do not invent.
   */
  radar?: { label: string; uf: number; opp: number }[];
  film: string;
  /** Fan-facing Film Notes bullets. Command Center prefers this over the scout dump. */
  filmNotes?: string[];
  pred: string;
  /** Explicit projected score — prefer over parsing `pred`. */
  predUF: number;
  predOpp: number;
  /** Sat GatorVault score — form overlay must not overwrite. */
  predSat?: boolean;
  /** True when remaining-game lean is waiting on live `/api/schedule` — do not paint last-good/seed. */
  predPending?: boolean;
  /** Conviction in the lean (0–100). Not “distance from 50%.” */
  predConfidence?: number;
  predMovement?: 'up' | 'down' | 'flat';
  /** Week-over-week win-chance points after the last restamp. */
  ufPctDelta?: number;
  /** Season week the remaining-game prediction last restamped (e.g. 2026-W2). */
  predThrough?: string;
  /** Official final after the whistle — Game Zone grades tickets from this. */
  finalUF?: number;
  finalOpp?: number;
  finalSource?: string;
  /** Official box score page (floridagators.com stats). */
  boxScoreUrl?: string;
  /** Verified Film Room opponent-prep lesson id (knowledge engine). */
  filmLessonId?: string;
  /** GatorVault Film Review id (our weekly board). */
  vaultReviewId?: string;
  /** True only after a real Hudl / film-desk watch. Box drafts stay false. */
  filmWatched?: boolean;
  /** Opponent offense tendencies (film / box). Fan-facing on live Game Week. */
  opponentTendencies?: string[];
  /** Opponent defense tendencies (film / box / staff-public). Fan-facing on live Game Week. */
  defenseTendencies?: string[];
  /** Special teams bullets on the Scouting Report tab. */
  specialTeams?: string[];
  /** Raw offense scout log. Scouting tab prefers this when present. */
  offenseScout?: string[];
  /** Raw defense scout log. Scouting tab prefers this when present. */
  defenseScout?: string[];
  howUFWins?: string[];
  scoutingReport?: string;
  /** Expected home visitors for this game week (from game-visitors JSON via API). */
  expectedVisitors?: {
    gameId: string;
    opponent?: string | null;
    dateLabel?: string | null;
    chaseLabel?: string | null;
    source?: string | null;
    visitors: Array<{
      slug: string;
      name: string;
      position?: string | null;
      school?: string | null;
      stars?: number | null;
      classYear?: number | null;
    }>;
  };
  /** Per-game event deep links (not marketplace search pages). */
  tickets?: {
    gameCenter?: string;
    official?: string;
    tickpick?: string;
    stubhub?: string;
    seatgeek?: string;
    ticketmaster?: string;
  };
  /** Official UF uniform combo for this game (helmet / jersey / pants). */
  uniform?: {
    helmet?: string;
    jersey?: string;
    pants?: string;
    label: string;
    note?: string;
    source?: string;
  };
};

/** Bundled remaining-season pred week. Peek drops a leftover last-good stamp older than this. */
export const SCHEDULE_SEED_PRED_THROUGH = '2026-W11';

/** SEC locked Texas noon to ABC on Oct 11. Saved boards still say the Oct 5 window. */
export function lockBroadcastWindow(tv?: string | null): string {
  return String(tv || '')
    .replace(/abc\s+or\s+espn/gi, 'ABC')
    .trim();
}

/** Bowl row with no official opponent yet — keep it on Home until assignment lands. */
export function isBowlPending(game: {
  id?: string;
  opp?: string;
  finalUF?: number;
  finalOpp?: number;
} | null | undefined): boolean {
  if (!game || String(game.id || '') !== 'bowl') return false;
  if (Number.isFinite(Number(game.finalUF)) && Number.isFinite(Number(game.finalOpp))) return false;
  const opp = String(game.opp || '').trim();
  return !opp || /^(tbd|—|-)$/i.test(opp);
}

export const SCHEDULE_GAMES: ScheduleGame[] = [
  {
    id: "fau",
    label: "Sep 5 vs FAU",
    opp: "FAU Owls",
    date: "September 5, 2026 · 7:45 PM ET",
    venue: "Ben Hill Griffin Stadium, Gainesville FL",
    ufPct: 94,
    tv: "SEC Network",
    keys: [
      "Disrupt Veltkamp's rhythm",
      "Attack FAU's run defense",
      "Chunk shots vs a takeaway-light secondary",
    ],
    swing: [
      { name: "Aaron Philo", role: "QB1 — attack a secondary that forced only 3 INTs in 2025" },
      { name: "Jaden Baugh", impact: 95, role: "RB — FAU allowed 200 rush YPG; Navy hit them for 397" },
      { name: "Jayden Woods", role: "JACK — set the edge and rush Veltkamp off rhythm" },
    ],
    film:
      "What the tape shows vs FAU. Shotgun. Pass first. Take the shot and the run. Then throw it over a 3 INT secondary.",
    filmNotes: [
      "Shotgun every snap we have. No under center.",
      "Pass first even when they win. Veltkamp is clean if you let him sit.",
      "They will take the deep shot. Rice clip was about 46 yards.",
      "They will hit the explosive run too. Rice about 68. Navy ran for 397 last year.",
      "Front is 4 down with extra DBs on obvious pass. Coverage calls not on the tape we have.",
      "That defense gave up 200 rush yards a game and only 3 INTs. Run it, then throw it over them.",
    ],
    pred: "UF 38 · FAU 10",
    predUF: 38,
    predOpp: 10,
    finalUF: 66,
    finalOpp: 21,
    finalSource: "official",
    boxScoreUrl: "https://floridagators.com/sports/football/stats/2026/florida-atlantic/boxscore/27903",
    filmLessonId: "frl00004-0000-4000-8000-000000000004",
    opponentTendencies: [
      "Shotgun every snap we have. No under center.",
      "Pass first even when they win. Veltkamp is clean if you let him sit.",
      "They will take the deep shot. Rice clip was about 46 yards.",
      "They will hit the explosive run too. Rice about 68. Navy ran for 397 last year.",
    ],
    defenseTendencies: [
      "Front is 4 down with extra DBs on obvious pass. Coverage calls not on the tape we have.",
      "That defense gave up 200 rush yards a game and only 3 INTs. Run it, then throw it over them.",
    ],
    offenseScout: [
      "Shotgun spread on every snap reviewed — no under-center observed",
      "Pass-heavy even in wins (Veltkamp 24/33, 290 vs Rice; 22/29, 272 vs Tulsa)",
      "Vertical shot confirmed: deep TD pass vs Rice (~46-yard clip)",
      "Quick red-zone throw confirmed: short TD pass vs Rice",
      "Explosive run confirmed: long TD rush vs Rice (~68-yard clip)",
      "Tempo / no-huddle between snaps: not confirmed on highlight packages",
      "RPO mesh: not confirmed on these highlight packages",
    ],
    defenseScout: [
      "Film-confirmed (ESPN Maryland + Memphis highlight clips): 4-down front on multiple snaps; nickel/dime DB looks in obvious pass situations",
      "Coverage shells (Cover 2/3/man) + specific pressure packages: NOT confirmed on available highlight angles",
      "Box-confirmed 2025: 36.3 PPG allowed (436 pts / 12) and 435.5 YPG (200 rush / 235 pass)",
      "Explosive-run problem (play results): Memphis 90-yd TD run; Rice 68-yd TD run; Navy 397 rush yards; FIU 224 rush yards",
      "Explosive-pass problem (play results): UConn 446 pass yards; USF 60-yd TD; Memphis 73-yd TD; even in Rice win — 46-yd TD pass allowed",
      "Takeaway-light: only 3 INTs all season (Tied-130th); 8 total takeaways vs 29 giveaways on offense",
      "Pressure volume modest: 23 sacks (Tied-76th) — leaders Batiste 4, Doggette 3.5, Denaud 3, Roberts 3",
      "Tackle volume: Hart 93, Stolsky 86, Williams 62 — they chase plays; explosives still land",
      "Staff/public (not film fronts): DC Brett Dewhurst sells aggressive/havoc, multiple fronts, DB-heavy packages — do not treat as confirmed coverage calls",
    ],
    howUFWins: [
      "Veltkamp was efficient in rhythm when protected (24/33 for 290 vs Rice; 22/29 for 272 vs Tulsa) — pressure before the first read; help over the top on the vertical shot.",
      "FAU's 2025 defense allowed 200 rush YPG and got gashed for chunk runs (Memphis 90, Rice 68, Navy 397) — establish Baugh early and force them to load the box.",
      "Secondary forced only 3 INTs all year and surrendered chunk shots even in wins — take calculated verticals once the run is honest; do not fear the takeaway.",
    ],
    scoutingReport:
      "FAU OFFENSE (ESPN Rice/Tulsa highlight packages): shotgun spread under Zach Kittley; Veltkamp efficient when protected; confirmed deep TD (~46) and long TD run (~68) vs Rice. Tempo/RPO not confirmed on those cuts. FAU DEFENSE (ESPN Maryland/Memphis highlight clips + full 2025 ESPN drive/box dig across 12 games): 4-down front and nickel/dime looks film-confirmed; coverage shells not confirmed. Unit allowed 36.3 PPG / 435.5 YPG with a clear explosive-run problem and only 3 INTs. Staff-public Dewhurst identity (aggressive, multiple fronts, DB-heavy) is labeled separately — not treated as film-confirmed coverage. UF wins by pressuring Veltkamp, running at a soft front, and taking chunk shots vs a takeaway-light secondary.",
    tickets: {
      gameCenter: "https://floridagators.com/game-center/27903",
      official: "https://www.ticketmaster.com/florida-gators-football-vs-florida-atlantic-gainesville-florida-09-05-2026/event/2200645C21820922",
      tickpick: "https://www.tickpick.com/buy-florida-gators-vs-florida-atlantic-owls-tickets-ben-hill-griffin-stadium-9-5-26-7pm/7622666/",
      stubhub: "https://www.stubhub.com/florida-gators-football-gainesville-tickets-9-5-2026/event/160067981/",
      ticketmaster: "https://www.ticketmaster.com/florida-gators-football-vs-florida-atlantic-gainesville-florida-09-05-2026/event/2200645C21820922",
    },
    uniform: {
      helmet: "Orange",
      jersey: "Blue",
      pants: "White",
      label: "Orange / Blue / White",
      source: "GatorsFB 2026 lineup https://x.com/GatorsFB/status/2089490556275552318",
    },
  },
  {
    id: "campbell",
    label: "Sep 12 vs Campbell",
    opp: "Campbell Camels",
    date: "September 12, 2026 · 5:30 PM ET",
    venue: "Ben Hill Griffin Stadium, Gainesville FL",
    ufPct: 96,
    tv: "SECN+",
    keys: [
      "Crowd Sixkiller before the first read",
      "Attack last year's run defense",
      "Chunk shots vs a 5-INT secondary",
    ],
    swing: [
      { name: "Aaron Philo", role: "Attack a secondary that allowed 27 pass TDs in 2025" },
      { name: "Jaden Baugh", impact: 95, role: "Run-game rhythm vs 143 rush YPG allowed" },
      { name: "Jayden Woods", role: "Keep Sixkiller in the pocket" },
    ],
    filmWatched: true,
    film: "Campbell is Sixkiller. Crowd him or he throws it, keeps it, and takes the shot over the top. Then go score — last year's defense gave up 37 a game.",
    pred: "UF 42 · Campbell 7",
    predUF: 42,
    predOpp: 7,
    finalUF: 52,
    finalOpp: 3,
    finalSource: "official",
    boxScoreUrl: "https://floridagators.com/sports/football/stats/2026/campbell/boxscore/27904",
    opponentTendencies: [
      "No-huddle shotgun every snap we have. No under center.",
      "Sixkiller is the show. He can throw it and run it.",
      "They will take the deep shot. Austin was wide open for 30. Keener walked in from 26.",
      "He will keep it. Two rushing TDs at ETSU. Stay in your lane.",
    ],
    defenseTendencies: [
      "Last year that defense gave up 37 a game and 27 pass TDs. Run it, then throw it over them.",
      "New coordinator this year. Coverage calls not on the tape we have.",
    ],
    howUFWins: [
      "Sixkiller sat in the gun at ETSU (29/42, 343, 0 sacks) and still ran for 95 and two scores. Pressure before the first read, keep contain on the keep, and help over the top — Austin was wide open for 30 and Keener walked in from 26.",
      "Official 2025: Campbell allowed 37.18 PPG and 430.3 YPG (143 rush / 287 pass) with 0 sacks at ETSU. Establish Baugh early and force them to load the box.",
      "Secondary allowed 27 pass TDs vs 5 INTs (8.49 YPA) and opponents scored on 42 of 49 red-zone trips. Take calculated shots once the run is honest and finish the drive.",
    ],
    scoutingReport:
      "CAMPBELL OFFENSE (ESPN+ ETSU broadcast + official PBP, Aug 29): no-huddle shotgun on every Campbell snap charted; no under-center. Sixkiller 29/42 for 343, 0 INT, 0 sacks, plus 10-95 rushing and two keep/scramble TDs. Confirmed verticals: Austin 30-yd TD (wide-open / busted coverage on the call) and 50-yd catch; Keener 26-yd TD walking in. Gullette used as a space back (26-yd run). RPO mesh not confirmed. CAMPBELL DEFENSE (that broadcast + 2025 boxes): allowed 528 yards / 37 at ETSU with 0 sacks; two forced fumbles (Garza, Bedada). 2025 cumulative 37.18 PPG / 430.3 YPG, 27 pass TDs vs 5 INTs. New DC Brandon Butcher. Coverage shells NOT confirmed on broadcast angles. WCU Sep 5 postponed. UF wins by crowding Sixkiller, running at last year's front, and taking the shots.",
    filmNotes: [
      "Campbell is Sixkiller. Crowd him or he throws it, keeps it, and takes the shot over the top. Then go score — last year's defense gave up 37 a game.",
      "No-huddle shotgun every snap we have. No under center.",
      "Sixkiller is the show. He can throw it and run it.",
      "They will take the deep shot. Austin was wide open for 30. Keener walked in from 26.",
      "He will keep it. Two rushing TDs at ETSU. Stay in your lane.",
      "Last year's front gave up 37 a game and 27 pass touchdowns. Run it, then throw it over them.",
      "New coordinator this year. Coverage calls not on the tape we have.",
    ],
    offenseScout: [
      "Film-confirmed (ESPN+ ETSU broadcast + official gocamels PBP, Aug 29): No Huddle-Shotgun on every Campbell snap charted — no under-center observed",
      "Tempo confirmed: no-huddle on the PBP every snap; they will go quick after a chunk",
      "Pass-first openers, then mix QB keep / Gullette / Lawrence — Sixkiller 29/42, 343, 2 pass TD, 0 INT, 0 sacks",
      "Vertical shot confirmed: Austin 30-yd TD (booth: busted coverage, wide open) and 50-yd catch (long of the night)",
      "Keener 26-yd TD confirmed: walking into the end zone late first half",
      "QB run confirmed: Sixkiller 5-yd TD, 14-yd TD, long rush 42 — 10-95, 2 rush TD",
      "Gullette space-back confirmed: 26-yd run plus checkdowns; Cowan quiet (6-16)",
      "RPO mesh: NOT confirmed as a called RPO on these angles",
      "Box-confirmed 2025 (gocamels cumulative, posted 2-10): 23.45 PPG, 346.1 YPG (119.4 rush / 226.7 pass)",
      "Box-confirmed 2025 Sixkiller (official 10 GP): 220/351, 2102 yds, 12 TD, 5 INT — ESPN gamelog 21 sacks",
      "Box-confirmed 2025 WR Randall King 59-689-5, long 77 vs Bryant (play result, not this broadcast)",
      "WCU home opener postponed Sep 5 (weather/electrical) — no second 2026 box as of Sep 6",
    ],
    defenseScout: [
      "Film-confirmed (ESPN+ ETSU): Campbell D allowed 528 yards and 37 points; 0 sacks in the individual table",
      "Takeaways that night: two fumbles (Garza FF/FR 29 yards; Bedada FR). Battaglia 12 tackles + FF",
      "Coverage shells (Cover 2/3/man) + pressure packages: NOT confirmed on broadcast angles",
      "Staff-public: 2025 DC Eric Daniels; 2026 DC Brandon Butcher (1st year) — do not treat as a film-confirmed front",
      "Box-confirmed 2025 (gocamels cumulative): 37.18 PPG allowed (409 pts) and 430.3 YPG (143 rush / 287 pass)",
      "Explosive-pass problem (season line): 27 pass TDs allowed, 5 INTs, 8.49 yards per attempt",
      "Rush defense: 143 YPG, 4.4 per carry, 23 rush TDs allowed",
      "Pressure volume modest: 15 sacks on the year",
      "Red zone: opponents 42-49 scoring trips, 34 TDs",
    ],
    tickets: {
      gameCenter: "https://floridagators.com/game-center/27904",
      official: "https://www.ticketmaster.com/florida-gators-football-vs-campbell-university-gainesville-florida-09-12-2026/event/2200645C21870928",
      tickpick: "https://www.tickpick.com/buy-florida-gators-vs-campbell-fighting-camels-tickets-ben-hill-griffin-stadium-9-12-26-5pm/7622668/",
      stubhub: "https://www.stubhub.com/florida-gators-football-gainesville-tickets-9-12-2026/event/160067983/",
      ticketmaster: "https://www.ticketmaster.com/florida-gators-football-vs-campbell-university-gainesville-florida-09-12-2026/event/2200645C21870928",
    },
    uniform: {
      helmet: "Blue",
      jersey: "Orange",
      pants: "White",
      label: "Blue / Orange / White",
      source: "GatorsFB 2026 lineup https://x.com/GatorsFB/status/2089490556275552318",
    },
  },
  {
    id: "auburn",
    label: "Sep 19 @ Auburn",
    opp: "Auburn Tigers",
    date: "September 19, 2026 · 7:00 PM ET",
    venue: "Jordan-Hare Stadium, Auburn AL",
    ufPct: 51,
    tv: "ESPN",
    keys: [
      "Throw it over the loaded box",
      "Crowd Byrum Brown before the first read",
      "Don't let the short throw become a long run",
    ],
    swing: [
      { name: "Jayden Woods", role: "Keep Byrum Brown in the pocket" },
      { name: "Jadan Baugh", impact: 95, role: "Early-down rhythm vs a front that held Baylor to 103 rush" },
      { name: "Aaron Philo", role: "They sit on the run — Baylor still threw 333" },
    ],
    filmWatched: false,
    film: "Auburn is no-huddle shotgun and Byrum Brown. Crowd him or he throws it short and keeps it. Three turnovers in Atlanta; they won it with a keep left. Then go score — they sit on the run and you throw it over them.",
    pred: "UF 27 · Auburn 23",
    predUF: 27,
    predOpp: 23,
    finalUF: 44,
    finalOpp: 39,
    finalSource: "official",
    boxScoreUrl: "https://floridagators.com/sports/football/stats/2026/auburn/boxscore/27905",
    opponentTendencies: [
      "They do not huddle up. Almost every snap vs Baylor was no-huddle shotgun.",
      "They will keep it. The winning score was keep left 11. Stay in your lane.",
      "Cain then Cobb is the bounce they will run if you sit inside.",
      "The chunk throws were short and ran — Koger 30, Nimrod 26. Crowd the catch.",
      "Keshaun Singleton is the volume guy — 7 for 89 when they need a chain.",
      "Three picks when he was off schedule. Crowd him and make him live as a thrower.",
      "They will go on 4th-and-medium. Do not treat it as a punt.",
    ],
    defenseTendencies: [
      "Last year that front sat on the run — 99 rush yards a game, 2.9 a carry.",
      "Baylor got 103 on the ground and still threw for 333. If they load it, throw it over them.",
      "Coverage calls not on the tape we have.",
    ],
    howUFWins: [
      "That's how you score on this front. They sit on the run — Baylor got 103 on the ground and still threw for 333. If they load it, throw it over them.",
      "That's how you get him off schedule. When he's late, he forces it — three picks. Crowd Byrum Brown and stay home on the keep.",
      "That's how they got their chunks. Keshaun Singleton, Koger, Nimrod caught it short and ran. Get there and wrap them up.",
    ],
    scoutingReport:
      "AUBURN OFFENSE (official Baylor PBP sit, 78 snaps): This is no-huddle shotgun and Byrum Brown, not Freeze downhill. 72 No Huddle-Shotgun, 0 under-center. 26/35, 259, 0 pass TD, 3 INT, plus 21-27-1 rushing. 25 of 26 completions were short. Winning score was keep left 11. Cain bounce 25 then Cobb 15. Chunks were short throws that ran — Koger 30, Nimrod 26. Three picks when he was off schedule. They will go on 4th-and-medium (0-1). AUBURN DEFENSE (2025 Durkin boxes + Baylor): 12th rush D last year (99.3 YPG, 2.86). Week 1 they stuffed Baylor on the ground (103) and gave up 333 passing with 1 sack. Coverage shells NOT confirmed. UF wins by crowding Brown, staying in the lane on the keep, crowding the short catch, then throwing it over a loaded box. Jordan-Hare night is the environment — not the picture. filmWatched: false.",
    filmNotes: [
      "Auburn is no-huddle shotgun and Byrum Brown. Crowd him or he throws it short and keeps it. Three turnovers in Atlanta; they won it with a keep left. Then go score — they sit on the run and you throw it over them.",
      "They do not huddle up. Almost every snap vs Baylor was no-huddle shotgun.",
      "They will keep it. The winning score was keep left 11. Stay in your lane.",
      "Cain then Cobb is the bounce they will run if you sit inside.",
      "The chunk throws were short and ran — Koger 30, Nimrod 26. Crowd the catch.",
      "Keshaun Singleton is the volume guy — 7 for 89 when they need a chain.",
      "Three picks when he was off schedule. Crowd him and make him live as a thrower.",
      "Last year that front sat on the run — 99 rush yards a game, 2.9 a carry.",
      "Baylor got 103 on the ground and still threw for 333. If they load it, throw it over them.",
      "They will go on 4th-and-medium. Do not treat it as a punt.",
      "Coverage calls not on the tape we have.",
    ],
    tickets: {
      gameCenter: "https://floridagators.com/game-center/27905",
      tickpick: "https://www.tickpick.com/buy-auburn-tigers-vs-florida-gators-tickets-jordan-hare-stadium-9-19-26-6pm/7620863/",
      stubhub: "https://www.stubhub.com/auburn-tigers-football-auburn-tickets-9-19-2026/event/159474210/",
    },
    uniform: {
      helmet: "Orange",
      jersey: "White",
      pants: "Orange",
      label: "Orange / White / Orange",
      source: "GatorsFB 2026 lineup https://x.com/GatorsFB/status/2089490556275552318",
    },
  },
  {
    id: "olemiss",
    label: "Sep 26 vs Ole Miss",
    opp: "Ole Miss Rebels",
    date: "September 26, 2026 · 3:30 PM ET",
    venue: "Ben Hill Griffin Stadium, Gainesville FL",
    ufPct: 51,
    tv: "ABC",
    keys: [
      "Maintain Lane Discipline & Crowd Chambliss",
      "Cap the Vertical Shots",
      "Establish the Downhill Run Game",
    ],
    swing: [
      { name: "Jadan Baugh", impact: 95, role: "Ole Miss' front seven is vulnerable to a physical ground attack, having just surrendered 172 yards to LSU. Start Baugh to establish physical dominance early." },
      { name: "Jayden Woods", role: "Do not allow Chambliss to comfortably sit in the pocket or break containment on scramble drills. Defensive ends must rush with contain equity—do not crash past his upfield shoulder. The edge defenders must play parallel to stay in the running lane on the QB keep." },
      { name: "Aaron Philo", role: "Once Ole Miss is forced to over-rotate safeties down to load the box, unleash Philo to attack the single-high coverages over the top." },
    ],
    radar: [
      { label: "Run Game", uf: 70, opp: 56 },
      { label: "Pass Efficiency", uf: 66, opp: 78 },
      { label: "Front 7", uf: 72, opp: 48 },
      { label: "Secondary", uf: 68, opp: 54 },
      { label: "Special Teams", uf: 58, opp: 58 },
      { label: "Coaching Edge", uf: 52, opp: 52 },
    ],
    filmWatched: false,
    film: "Ole Miss goes as Trinidad Chambliss goes. If you squeeze his pocket and take away his downfield shots, their offense stalls. Defensively, their front can be bullied with a powerful run game, and their secondary can be picked apart if caught in space. Stay home on Chambliss, cap the shot plays, and run the front.",
    filmNotes: [
      "Ole Miss is no-huddle shotgun and Trinidad Chambliss. Ole Miss goes as Trinidad Chambliss goes. If you squeeze his pocket and take away his downfield shots, their offense stalls. Defensively, their front can be bullied with a powerful run game, and their secondary can be picked apart if caught in space. Stay home on Chambliss, cap the shot plays, and run the front.",
      "Schematic Identity: Pure no-huddle, shotgun-only attack. High-velocity tempo designed to score quickly rather than bleed the clock (TOP: 27:11).",
      "Efficiency Metrics: Averaging 38.0 PPG and 445.0 YPG (331.0 pass / 114.0 rush).",
      "Situational Success: Highly efficient on money downs (46% 3rd Down) and aggressive on 4th-and-short (2-for-3). Lethal inside the 20, going 12-for-12 in the Red Zone with 11 touchdowns.",
      "QB Trinidad Chambliss: The engine of the offense. Stat line: 70% (77-of-110), 924 yards, 7 TD, 2 INT. Will sit comfortably in the pocket to execute isolated vertical shots, but lethal when breaking structure. Threw a brilliant 20-yard back-corner TD on the run to Deuce Alexander vs. LSU. In tight situational moments, they default to the QB Keep (scored from 14 yards out to break a 24–24 tie). Flaws: Susceptible to holding the ball too long (took a 20-yard sack vs. LSU) and will throw interceptions if forced into late, past-the-downfield-read progressions.",
      "Wide Receivers: Deep, balanced group where defenses cannot isolate or bracket a single target. Four wideouts cleared 50 yards against LSU. Traylon Ray: The primary vertical and isolated X-receiver boundary threat. Posted a 7-115-1 line vs. LSU, including a 21-yard play-action score over the top. Deuce Alexander: The high-volume chain-mover and scramble-drill target. Exploded for two 62-yard plays vs. Louisville; followed up with 7-60-1 vs. LSU. Caleb Odom & Horatio Fields: Intermediary, middle-of-the-field threats. Logged 5-88 and 5-52 respectively against LSU.",
      "Ground Game: Secondary component to the passing attack. Kewan Lacy: Primary early-down and short-yardage back (39 carries, 191 yards, 4 TD). Suffered a shoulder injury against LSU; his status is a game-time decision. JT Lindsey: Next man up if Lacy scratches. Logged 4 carries for 20 yards vs. LSU, executing a critical 4th-and-1 sneak and a 2-point conversion.",
      "Schematic Identity: Pete Golding calls a Base 4-2-5 alignment (4 down linemen, 2 linebackers, 5 defensive backs). Heavy emphasis on pre-snap disguise and defensive back versatility. (e.g., Jaylon Braxton rotated dynamically between safety and corner against LSU).",
      "Front Seven: Excellent pursuit speed, but lacks physical consistency against downhill run schemes. Stressed heavily by combo blocks and space assignments, yielding 162 rushing yards to Louisville and 172 rushing yards to LSU (Dilin Jones individual: 106 yards). Will Echoles: Stout interior anchor (6-3, 315 lbs) capable of collapsing pockets. Blake Purchase: Primary edge threat with closing speed. Tah'j Butler, Luke Ferrelli, Keaton Thomas: Main off-ball tacklers; highly active but can get caught on blocks. Suntarine Perkins: The defensive wildcard. Functions as a hybrid chess piece utilized for edge rushing, delayed blitzes, or zone drops.",
      "Secondary: Proven ability to close games in high-leverage moments. Kam Franklin tipped a crucial 4th-and-goal pass that Jaylon Braxton intercepted to seal the LSU win. Sharif Denson excelled in his debut against LSU with 8 tackles. Flaws: Susceptible to coverage lapses and communication issues when stressed horizontally in space (Louisville threw for 307 yards).",
      "Kicker Lucas Carneiro: 5-for-7 on field goals this season. Displays range but lacks elite consistency (hit from 37, missed from 53), though he converted a clutch 48-yard walk-off winner against Louisville.",
    ],
    pred: "UF 28 · Ole Miss 27",
    predUF: 28,
    predOpp: 27,
    finalUF: 52,
    finalOpp: 28,
    finalSource: "official",
    boxScoreUrl: "https://floridagators.com/sports/football/stats/2026/ole-miss/boxscore/27906",
    opponentTendencies: [
      "Schematic Identity: Pure no-huddle, shotgun-only attack. High-velocity tempo designed to score quickly rather than bleed the clock (TOP: 27:11).",
      "Efficiency Metrics: Averaging 38.0 PPG and 445.0 YPG (331.0 pass / 114.0 rush).",
      "Situational Success: Highly efficient on money downs (46% 3rd Down) and aggressive on 4th-and-short (2-for-3). Lethal inside the 20, going 12-for-12 in the Red Zone with 11 touchdowns.",
      "QB Trinidad Chambliss: The engine of the offense. Stat line: 70% (77-of-110), 924 yards, 7 TD, 2 INT. Will sit comfortably in the pocket to execute isolated vertical shots, but lethal when breaking structure. Threw a brilliant 20-yard back-corner TD on the run to Deuce Alexander vs. LSU. In tight situational moments, they default to the QB Keep (scored from 14 yards out to break a 24–24 tie). Flaws: Susceptible to holding the ball too long (took a 20-yard sack vs. LSU) and will throw interceptions if forced into late, past-the-downfield-read progressions.",
      "Wide Receivers: Deep, balanced group where defenses cannot isolate or bracket a single target. Four wideouts cleared 50 yards against LSU. Traylon Ray: The primary vertical and isolated X-receiver boundary threat. Posted a 7-115-1 line vs. LSU, including a 21-yard play-action score over the top. Deuce Alexander: The high-volume chain-mover and scramble-drill target. Exploded for two 62-yard plays vs. Louisville; followed up with 7-60-1 vs. LSU. Caleb Odom & Horatio Fields: Intermediary, middle-of-the-field threats. Logged 5-88 and 5-52 respectively against LSU.",
      "Ground Game: Secondary component to the passing attack. Kewan Lacy: Primary early-down and short-yardage back (39 carries, 191 yards, 4 TD). Suffered a shoulder injury against LSU; his status is a game-time decision. JT Lindsey: Next man up if Lacy scratches. Logged 4 carries for 20 yards vs. LSU, executing a critical 4th-and-1 sneak and a 2-point conversion.",
    ],
    defenseTendencies: [
      "Schematic Identity: Pete Golding calls a Base 4-2-5 alignment (4 down linemen, 2 linebackers, 5 defensive backs). Heavy emphasis on pre-snap disguise and defensive back versatility. (e.g., Jaylon Braxton rotated dynamically between safety and corner against LSU).",
      "Pass Rush: Methodical rather than overwhelming. Logged 6 sacks and 14 hurries through three games.",
      "Defensive Metrics: Allowing 24.0 PPG and 374.0 YPG (215.0 pass / 159.0 rush).",
      "Red Zone Defense: Bend-but-don't-break philosophy. Opponents have scored on 8 of 9 trips inside the 20, but Golding's group limited those to only 3 touchdowns, forcing 5 field goal attempts.",
      "Front Seven: Excellent pursuit speed, but lacks physical consistency against downhill run schemes. Stressed heavily by combo blocks and space assignments, yielding 162 rushing yards to Louisville and 172 rushing yards to LSU (Dilin Jones individual: 106 yards). Will Echoles: Stout interior anchor (6-3, 315 lbs) capable of collapsing pockets. Blake Purchase: Primary edge threat with closing speed. Tah'j Butler, Luke Ferrelli, Keaton Thomas: Main off-ball tacklers; highly active but can get caught on blocks. Suntarine Perkins: The defensive wildcard. Functions as a hybrid chess piece utilized for edge rushing, delayed blitzes, or zone drops.",
      "Secondary: Proven ability to close games in high-leverage moments. Kam Franklin tipped a crucial 4th-and-goal pass that Jaylon Braxton intercepted to seal the LSU win. Sharif Denson excelled in his debut against LSU with 8 tackles. Flaws: Susceptible to coverage lapses and communication issues when stressed horizontally in space (Louisville threw for 307 yards).",
    ],
    specialTeams: [
      "Kicker Lucas Carneiro: 5-for-7 on field goals this season. Displays range but lacks elite consistency (hit from 37, missed from 53), though he converted a clutch 48-yard walk-off winner against Louisville.",
      "Note: Expect Ole Miss to aggressively chase 2-point conversions following Chambliss run-keeps.",
    ],
    howUFWins: [
      "Do not allow Chambliss to comfortably sit in the pocket or break containment on scramble drills. Defensive ends must rush with contain equity—do not crash past his upfield shoulder. The edge defenders must play parallel to stay in the running lane on the QB keep.",
      "Eradicate the explosive chunk play. Do not bite on short hitch routes or play-action windows. Defensive backs must maintain depth over the top of Traylon Ray's vertical stems and respect Deuce Alexander on the back-corner extended plays.",
      "Ole Miss' front seven is vulnerable to a physical ground attack, having just surrendered 172 yards to LSU. Start Baugh to establish physical dominance early. Once Ole Miss is forced to over-rotate safeties down to load the box, unleash Philo to attack the single-high coverages over the top.",
    ],
    scoutingReport:
      "OLE MISS OFFENSE (official 3-game + ESPN LSU PBP sit): Pure no-huddle shotgun. 38.0 PPG, 445 YPG (331 pass / 114 rush), TOP 27:11, 46% 3rd, 2-3 4th, RZ 12-12 / 11 TD. Trinidad Chambliss is the engine (77/110, 924, 7 TD, 2 INT). Sit-and-shot + scramble + keep (winner left 14 vs LSU). Ray isolated X 7-115-1 LSU (21-yard play-action over the top). Deuce volume + back-corner (two 62s Louisville; 20 TD on the run vs LSU). Odom 5-88, Fields 5-52. Lacy 39-191-4 GTD left shoulder; Lindsey next (4-20, 4th-and-1, 2-pt). John David Baker calls it — not Lane Kiffin (LSU 2026). OLE MISS DEFENSE (Pete Golding HC still calls D, base 4-2-5): 24.0 PPG, 374 YPG (215 pass / 159 rush). 6 sacks, 14 QBH. RZ 8-9 scores / 3 TDs. Front hole: Louisville 162, LSU 172 (Jones 106). Echoles interior, Purchase edge, Butler/Ferrelli/Thomas off-ball, Perkins hybrid. Secondary can close (Franklin tip, Braxton INT) and gets picked in space (Louisville 307). Coverage shells NOT confirmed on PBP. UF wins: Maintain Lane Discipline & Crowd Chambliss / Cap the Vertical Shots / Establish the Downhill Run Game. filmWatched: false.",
    tickets: {
      gameCenter: "https://floridagators.com/game-center/27906",
      official: "https://www.ticketmaster.com/florida-gators-football-vs-ole-miss-gainesville-florida-09-26-2026/event/2200645C218D0934",
      tickpick: "https://www.tickpick.com/buy-florida-gators-vs-mississippi-rebels-tickets-ben-hill-griffin-stadium-9-26-26-3am/7620866/",
      ticketmaster: "https://www.ticketmaster.com/florida-gators-football-vs-ole-miss-gainesville-florida-09-26-2026/event/2200645C218D0934",
    },
    uniform: {
      helmet: "Orange",
      jersey: "Blue",
      pants: "White",
      label: "Orange / Blue / White",
      source: "GatorsFB 2026 lineup https://x.com/GatorsFB/status/2089490556275552318",
    },
  },
  {
    id: "missouri",
    label: "Oct 3 @ Missouri",
    opp: "Missouri Tigers",
    date: "October 3, 2026 · 3:30 PM ET",
    venue: "Faurot Field, Columbia MO",
    ufPct: 71,
    tv: "ABC",
    keys: [
      "Take Away the Clean Throw & Shrink the Hitch",
      "Fit Roberts When It Dies & Plug the Gaps",
      "Eliminate Hidden Yardage & Force Fair Catches",
    ],
    howUFWins: [
      "Do not let Austin Simmons comfortably sit in the pocket or find a rhythm on schedule. He is 17-of-19 with four scores when it is clean, and drops to 10-of-19 for 91 yards when it is taken away. Defensive backs must maintain depth over Cayden Lee's vertical stems and aggressively wrap Donovan Olugbode at the catch point so the hitch does not become the chain.",
      "Do not treat a stagnant Missouri passing game as the win. When Troy bottled up Simmons' aerial attack, Missouri adjusted by handing Jamal Roberts 22 carries for 128 yards. Myles Graham and the linebacker room must fill the A and B gaps and play his near hip—do not scrape over the top and lose the bounce on outside zone. Stay heavy on the interior from the 10-yard line to deny Xai'Shaun Edwards.",
      "Do not let special teams execution decide the outcome at Faurot Field. Missouri relies on explosive special teams swings, highlighted by DaMarion Fowlkes' 68-yard punt return and Kansas' 88-yard blocked field-goal return. Alec Clark must prioritize maximum hang time to completely neutralize Fowlkes, while the field-goal unit locks down interior protection. Protect the kick, cover the punt, and force them to beat you strictly from scrimmage.",
    ],
    swing: [
      {
        name: "Cormani McClain",
        role: "Do not let Austin Simmons comfortably sit in the pocket or find a rhythm on schedule. He is 17-of-19 with four scores when it is clean, and drops to 10-of-19 for 91 yards when it is taken away. Defensive backs must maintain depth over Cayden Lee's vertical stems and aggressively wrap Donovan Olugbode at the catch point so the hitch does not become the chain.",
      },
      {
        name: "Myles Graham",
        role: "Do not treat a stagnant Missouri passing game as the win. When Troy bottled up Simmons' aerial attack, Missouri adjusted by handing Jamal Roberts 22 carries for 128 yards. Myles Graham and the linebacker room must fill the A and B gaps and play his near hip—do not scrape over the top and lose the bounce on outside zone. Stay heavy on the interior from the 10-yard line to deny Xai'Shaun Edwards.",
      },
      {
        name: "Alec Clark",
        role: "Do not let special teams execution decide the outcome at Faurot Field. Missouri relies on explosive special teams swings, highlighted by DaMarion Fowlkes' 68-yard punt return and Kansas' 88-yard blocked field-goal return. Alec Clark must prioritize maximum hang time to completely neutralize Fowlkes, while the field-goal unit locks down interior protection. Protect the kick, cover the punt, and force them to beat you strictly from scrimmage.",
      },
    ],
    film: "When Austin Simmons is clean he lights it up — 17-of-19 and four scores on Pine Bluff, 292 yards and three at Kansas, zero picks in three games. When he is not, they become Jamal Roberts and the return game, and they still beat Troy 27-17. Sit the throw and lose the back and you lose. Sit the throw and lose the punt and you lose. Mississippi State is still live; this is three boxes, not a sit.",
    pred: "UF 34 · Missouri 24",
    predUF: 34,
    predOpp: 24,
    finalUF: 17,
    finalOpp: 45,
    finalSource: "official",
    boxScoreUrl: "https://floridagators.com/sports/football/stats/2026/missouri/boxscore/27907",
    predConfidence: 78,
    predMovement: "up",
    ufPctDelta: 6,
    radar: [
      { label: "Run Game", uf: 74, opp: 64 },
      { label: "Pass Efficiency", uf: 68, opp: 74 },
      { label: "Front 7", uf: 70, opp: 72 },
      { label: "Secondary", uf: 66, opp: 52 },
      { label: "Special Teams", uf: 56, opp: 66 },
      { label: "Coaching Edge", uf: 52, opp: 52 },
    ],
    tickets: {
      gameCenter: "https://floridagators.com/game-center/27907",
      official: "https://www.ticketmaster.com/2026-mizzou-football-v-florida-columbia-missouri-10-03-2026/event/060064A9DD1A37BC",
      tickpick: "https://www.tickpick.com/buy-missouri-tigers-vs-florida-gators-tickets-faurot-field-at-memorial-stadium-10-3-26-3am/7620964/",
      ticketmaster: "https://www.ticketmaster.com/2026-mizzou-football-v-florida-columbia-missouri-10-03-2026/event/060064A9DD1A37BC",
    },
    uniform: {
      helmet: "Orange",
      jersey: "White",
      pants: "Blue",
      label: "Orange / White / Blue",
      source: "GatorsFB 2026 lineup https://x.com/GatorsFB/status/2089490556275552318",
    },
  },
  {
    id: "scar",
    label: "Oct 10 vs South Carolina (HC)",
    opp: "South Carolina Gamecocks",
    date: "October 10, 2026 · 12:45 PM ET",
    venue: "Ben Hill Griffin Stadium, Gainesville FL",
    ufPct: 73,
    tv: "SEC Network",
    keys: [
      "Crowd the Keep & Win Early Downs",
      "Take the Extra Possession & Don't Donate",
      "Stay on Schedule & Take the Shot They Give",
    ],
    howUFWins: [
      "Do not let Sellers stay on schedule. South Carolina is seventh in the country on the ground at 256 rush yards per game, and they live on first-down success at 48 percent, not explosives — explosiveness ranks 87th. Sellers is 7.4 yards per carry. PFF has him at 88 forced missed tackles since 2024, most among Power Four quarterbacks. Woods and the edge stay in the running lane on the keep. Make it second-and-8.",
      "Do not donate the extra possession. South Carolina is minus-6 in turnovers, 130th in the country. Florida is plus-4. Kentucky and Mississippi State already came back that way. One extra possession is the game. Graham and the front force Sellers to put it on the ground or in the air late. Do not hand them one back.",
      "Do not get cute. Hand it to Baugh first — 6.5 yards per carry, 11 touchdowns. Florida runs it on 58 percent of plays. That is what has been winning. When they load the box, throw it. Philo is already 9.2 yards per pass attempt against a secondary giving SEC quarterbacks 9.4, 12 scores, and a 190.3 rating. Alabama: 13.5 yards per attempt, four scores.",
    ],
    swing: [
      {
        name: "Jayden Woods",
        role: "Do not let Sellers stay on schedule. South Carolina is seventh in the country on the ground at 256 rush yards per game, and they live on first-down success at 48 percent, not explosives — explosiveness ranks 87th. Sellers is 7.4 yards per carry. PFF has him at 88 forced missed tackles since 2024, most among Power Four quarterbacks. Woods and the edge stay in the running lane on the keep. Make it second-and-8.",
      },
      {
        name: "Myles Graham",
        role: "Do not donate the extra possession. South Carolina is minus-6 in turnovers, 130th in the country. Florida is plus-4. Kentucky and Mississippi State already came back that way. One extra possession is the game. Graham and the front force Sellers to put it on the ground or in the air late. Do not hand them one back.",
      },
      {
        name: "Jadan Baugh",
        role: "Do not get cute. Hand it to Baugh first — 6.5 yards per carry, 11 touchdowns. Florida runs it on 58 percent of plays. That is what has been winning. When they load the box, throw it. Philo is already 9.2 yards per pass attempt against a secondary giving SEC quarterbacks 9.4, 12 scores, and a 190.3 rating. Alabama: 13.5 yards per attempt, four scores.",
      },
    ],
    film: "South Carolina is 2-3 and 0-3 in the SEC. They blow people out when it is Kent State (57-0) and Towson (45-9), then jump Mississippi State 16-0 and Kentucky 17-0 and lose both. LaNorris Sellers is the show in Kendal Briles' hurry-up — 256 rush yards per game, 7.4 yards per carry. Clayton White still calls a 4-2-5. Crowd the keep, take the extra possession, stay on schedule and take the shot they give. This is five recaps plus the board, not a sit.",
    filmWatched: false,
    pred: "UF 32 · South Carolina 21",
    predUF: 32,
    predOpp: 21,
    predConfidence: 79,
    predMovement: "down",
    ufPctDelta: -9,
    finalUF: 19,
    finalOpp: 38,
    finalSource: "official",
    boxScoreUrl: "https://floridagators.com/sports/football/stats/2026/south-carolina/boxscore/27908",
    radar: [
      { label: "Run Game", uf: 68, opp: 74 },
      { label: "Pass Efficiency", uf: 72, opp: 64 },
      { label: "Front 7", uf: 58, opp: 62 },
      { label: "Secondary", uf: 64, opp: 44 },
      { label: "Special Teams", uf: 56, opp: 58 },
      { label: "Coaching Edge", uf: 54, opp: 50 },
    ],
    tickets: {
      gameCenter: "https://floridagators.com/game-center/27908",
      official: "https://www.ticketmaster.com/florida-gators-football-vs-univ-of-gainesville-florida-10-10-2026/event/2200645C21920948",
      tickpick: "https://www.tickpick.com/buy-florida-gators-vs-south-carolina-gamecocks-tickets-ben-hill-griffin-stadium-10-10-26-3am/7620865/",
      ticketmaster: "https://www.ticketmaster.com/florida-gators-football-vs-univ-of-gainesville-florida-10-10-2026/event/2200645C21920948",
    },
    uniform: {
      helmet: "Retro",
      jersey: "White",
      pants: "White",
      label: "Retro / White / White",
      note: "Retro whites — Homecoming",
      source: "GatorsFB 2026 lineup https://x.com/GatorsFB/status/2089490556275552318",
    },
  },
  {
    id: "texas",
    label: "Oct 17 @ Texas",
    opp: "Texas Longhorns",
    date: "October 17, 2026 · 12:00 PM ET",
    venue: "DKR-Texas Memorial Stadium, Austin TX",
    ufPct: 22,
    tv: "ABC",
    keys: [
      "The Run",
      "The Escape",
      "The True Dropback",
    ],
    howUFWins: [
      "They do not open a clean hole. Sikorski, Baker, and Robertson all grade under 60 as run blockers, and the team run-block grade fell to 48.7 at Tennessee, the low of their season. The back is the run. Of Hollywood Smothers' 198 yards, 141 came after a defender got a hand on him, and he has forced 13 missed tackles. Saturday the tackle held. He had 12 carries for 39. The team had 32 for 122 and did not score. The front has to fit the run, and the second man has to finish the tackle.",
      "Arch Manning will beat you if he gets to set his feet. Once the pocket is dirty he completes 53.8 percent, and about a quarter of those dropbacks end in a sack. He holds the ball. One rusher will not create that. Dylan Sikorski has not allowed a pressure in 128 pass-blocking snaps, so the rush has to arrive as a group. Then he leaves. On the year the runs they call for him are 24 carries for minus-8, and the scrambles are 20 for 149. Saturday the scramble was the play. Peyton Bowen picked him while he was running and brought it back 42 yards for a score. The defense has to be in his hip when he pulls it down.",
      "Tramell Jones starts. Aaron Philo is the shoulder. This is Jones's first start. In relief he is 23 of 29 for 252, two scores and two picks. Colin Simmons has 8 sacks, 7 of them on true pass sets, and Lance Jackson has 14 pressures beside him. The ball has to be gone before that dropback becomes a sack. The line has to give him help.",
    ],
    swing: [
      {
        name: "Myles Graham",
        role: "They do not open a clean hole. Sikorski, Baker, and Robertson all grade under 60 as run blockers, and the team run-block grade fell to 48.7 at Tennessee, the low of their season. The back is the run. Of Hollywood Smothers' 198 yards, 141 came after a defender got a hand on him, and he has forced 13 missed tackles. Saturday the tackle held. He had 12 carries for 39. The team had 32 for 122 and did not score. The front has to fit the run, and the second man has to finish the tackle.",
      },
      {
        name: "Jayden Woods",
        role: "Arch Manning will beat you if he gets to set his feet. Once the pocket is dirty he completes 53.8 percent, and about a quarter of those dropbacks end in a sack. He holds the ball. One rusher will not create that. Dylan Sikorski has not allowed a pressure in 128 pass-blocking snaps, so the rush has to arrive as a group. Then he leaves. On the year the runs they call for him are 24 carries for minus-8, and the scrambles are 20 for 149. Saturday the scramble was the play. Peyton Bowen picked him while he was running and brought it back 42 yards for a score. The defense has to be in his hip when he pulls it down.",
      },
      {
        name: "Tramell Jones Jr.",
        role: "Tramell Jones starts. Aaron Philo is the shoulder. This is Jones's first start. In relief he is 23 of 29 for 252, two scores and two picks. Colin Simmons has 8 sacks, 7 of them on true pass sets, and Lance Jackson has 14 pressures beside him. The ball has to be gone before that dropback becomes a sack. The line has to give him help.",
      },
    ],
    film: "They do not open a clean hole. The run-block grade fell to 48.7 at Tennessee, and Sikorski, Baker, and Robertson all grade under 60. Of Hollywood Smothers' 198 yards, 141 came after contact, and he has forced 13 missed tackles. Saturday the tackle held: 32 carries for 122 yards and no score. Arch Manning will beat you if he gets to set his feet. Once the pocket is dirty he completes 53.8 percent. Sikorski has not allowed a pressure in 128 pass-blocking snaps, so the rush has to arrive as a group. On the year the called runs are 24 for minus-8 and the scrambles are 20 for 149. Peyton Bowen picked him while he was running and brought it back 42 yards. Saturday was Oklahoma 27, Texas 24. Colin Simmons has 8 sacks, 7 of them on true pass sets, and Lance Jackson has 14 pressures beside him. Tramell Jones starts. Aaron Philo is the shoulder. This is Jones's first start. The front has to fit the run, the defense has to be in Manning's hip when he pulls it down, and the ball has to be gone before the dropback becomes a sack. Noon at DKR. ABC.",
    filmWatched: false,
    pred: "UF 20 · Texas 34",
    predUF: 20,
    predOpp: 34,
    predConfidence: 82,
    predMovement: "down",
    ufPctDelta: -3,
    radar: [
      { label: "Run Game", uf: 60, opp: 66 },
      { label: "Pass Efficiency", uf: 64, opp: 84 },
      { label: "Front 7", uf: 52, opp: 78 },
      { label: "Secondary", uf: 48, opp: 76 },
      { label: "Special Teams", uf: 54, opp: 66 },
      { label: "Coaching Edge", uf: 48, opp: 58 },
    ],
    tickets: {
      gameCenter: "https://floridagators.com/game-center/27909",
      tickpick: "https://www.tickpick.com/buy-texas-longhorns-vs-florida-gators-tickets-darrell-k-royal-texas-memorial-stadium-10-17-26-3am/7620985/",
    },
    uniform: {
      helmet: "Orange",
      jersey: "White",
      pants: "Blue",
      label: "Orange / White / Blue",
      source: "GatorsFB 2026 lineup https://x.com/GatorsFB/status/2089490556275552318",
    },
    finalUF: 27,
    finalOpp: 24,
    finalSource: "official",
    boxScoreUrl: "https://floridagators.com/sports/football/stats/2026/texas/boxscore/27909",
  },
  {
    id: "bye-oct24",
    kind: 'bye',
    label: "Oct 24 BYE",
    opp: "Bye week",
    date: "October 24, 2026 · OFF",
    venue: "Invesco QQQ Atlanta Gridiron Classic week",
    ufPct: 0,
    tv: "—",
    keys: [],
    swing: [],
    film: "Open date — Invesco QQQ Atlanta Gridiron Classic week on the SEC calendar.",
    pred: "",
    predUF: 0,
    predOpp: 0,
    scoutingReport:
      "Florida is off Oct 24. SEC open date aligns with the Atlanta Gridiron Classic week.",
  },
  {
    id: "uga",
    label: "Oct 31 vs Georgia",
    opp: "Georgia Bulldogs",
    date: "October 31, 2026 · 3:30 PM ET",
    venue: "Mercedes-Benz Stadium, Atlanta GA",
    ufPct: 25,
    tv: "ABC",
    keys: ["Inside the 20", "On Schedule", "In the Backfield"],
    howUFWins: [
      "Eleven of the 15 drives that have reached Georgia's 20 have ended in a touchdown. That is 124th in the country. Florida is ninth at the same job, 25 touchdowns in 33 trips.\n\nThat is the matchup. The Gators have been one of the best offenses in the sport at finishing a red-zone drive, and Georgia has been one of the worst defenses at taking the touchdown away. The possession that matters is the one that crosses the 20. Play it for six.",
      "Georgia is 46th defending a standard down. Let that down become an obvious pass, second-and-long or third-and-long, and the same defense is 6th. They are an ordinary defense until Florida falls behind the sticks. Then they are one of the best.\n\nFlorida is 16th in the points it adds on a standard down. That is where this offense has done its work. The afternoon gets away if the Gators spend it in the down Georgia's defense is built to win. Stay on schedule. Make them defend the down they have not been good at.",
      "Florida has 53 tackles for loss and 22 sacks. The defense gets in the backfield. That is what it has been good at.\n\nGeorgia's line has allowed 19 tackles for loss, 12th fewest in the country, and eight sacks all year. People have not been knocking this offense backward.\n\nKeep the havoc anyway. The line is good, and Florida has to be disruptive against it. A tackle for loss is the down this defense can take. If those plays show up, Stockton is not standing clean in the pocket the way he has all year. If they do not, the Gators will have brought their one defensive strength and run into a line that has not been allowing it.",
    ],
    swing: [
      {
        name: "Jadan Baugh",
        role: "Eleven of the 15 drives that have reached Georgia's 20 have ended in a touchdown. That is 124th in the country. Florida is ninth at the same job, 25 touchdowns in 33 trips.\n\nThat is the matchup. The Gators have been one of the best offenses in the sport at finishing a red-zone drive, and Georgia has been one of the worst defenses at taking the touchdown away. The possession that matters is the one that crosses the 20. Play it for six.",
      },
      {
        name: "Tramell Jones Jr.",
        role: "Georgia is 46th defending a standard down. Let that down become an obvious pass, second-and-long or third-and-long, and the same defense is 6th. They are an ordinary defense until Florida falls behind the sticks. Then they are one of the best.\n\nFlorida is 16th in the points it adds on a standard down. That is where this offense has done its work. The afternoon gets away if the Gators spend it in the down Georgia's defense is built to win. Stay on schedule. Make them defend the down they have not been good at.",
      },
      {
        name: "Myles Graham",
        role: "Florida has 53 tackles for loss and 22 sacks. The defense gets in the backfield. That is what it has been good at.\n\nGeorgia's line has allowed 19 tackles for loss, 12th fewest in the country, and eight sacks all year. People have not been knocking this offense backward.\n\nKeep the havoc anyway. The line is good, and Florida has to be disruptive against it. A tackle for loss is the down this defense can take. If those plays show up, Stockton is not standing clean in the pocket the way he has all year. If they do not, the Gators will have brought their one defensive strength and run into a line that has not been allowing it.",
      },
    ],
    film: "Inside the 20. Eleven of the 15 drives that have reached Georgia's 20 have ended in a touchdown, 124th in the country. Florida is ninth, 25 touchdowns in 33 trips. Play it for six. On Schedule. Georgia is 46th defending a standard down and 6th once that down becomes an obvious pass. Florida is 16th in the points it adds on a standard down. Stay on schedule. In the Backfield. Florida has 53 tackles for loss and 22 sacks. Georgia has allowed 19 tackles for loss, 12th fewest, and eight sacks. Keep the havoc anyway. Mercedes-Benz Stadium. 3:30 PM. ABC.",
    filmWatched: false,
    pred: "UF 20 · Georgia 32",
    predUF: 20,
    predOpp: 32,
    finalUF: 8,
    finalOpp: 27,
    finalSource: "official",
    boxScoreUrl: "https://floridagators.com/sports/football/stats/2026/georgia/boxscore/27910",
    scoutingReport:
      "Inside the 20. Eleven of 15 drives inside Georgia's 20 have ended in a touchdown, 124th in the country. Florida is ninth, 25 touchdowns in 33 trips. On Schedule. Georgia is 46th on a standard down and 6th once it is an obvious pass. Florida is 16th in points added on a standard down. In the Backfield. Florida has 53 tackles for loss and 22 sacks. Georgia has allowed 19 tackles for loss and eight sacks. Mercedes-Benz Stadium. 3:30 PM. ABC.",
    tickets: {
      gameCenter: "https://floridagators.com/game-center/27910",
      official: "https://am.ticketmaster.com/gators/en/buy/ism/RkIyNjA4R0E=",
      tickpick: "https://www.tickpick.com/buy-georgia-bulldogs-vs-florida-gators-tickets-mercedes-benz-stadium-10-31-26-3am/7621006/",
      ticketmaster: "https://am.ticketmaster.com/gators/en/buy/ism/RkIyNjA4R0E=",
    },
    uniform: {
      helmet: "Orange",
      jersey: "White",
      pants: "White",
      label: "Orange / White / White",
      note: "Neutral site — Atlanta",
      source: "GatorsFB 2026 lineup https://x.com/GatorsFB/status/2089490556275552318",
    },
  },
  {
    id: "oklahoma",
    label: "Nov 7 vs Oklahoma",
    opp: "Oklahoma Sooners",
    date: "November 7, 2026 · 7:45 PM ET",
    venue: "Ben Hill Griffin Stadium, Gainesville FL",
    ufPct: 50,
    tv: "SEC Network",
    keys: [
      "Make Them One-Dimensional",
      "Find the Explosive",
      "Get to Third-and-Long",
    ],
    howUFWins: [
      "Oklahoma cannot run it.\n\nThe Sooners sit 137th nationally in rush EPA (-0.145), average 3.2 yards per carry and have scored only three rushing touchdowns through eight games. Lead back Lloyd Avant is at -0.11 EPA.\n\nFlorida does not need to manufacture anything exotic here. Win first down, choke off the run and make Oklahoma play the game through the weakness of its offense.\n\nIf the Gators own first down, Oklahoma starts every series in trouble.",
      "Oklahoma’s defense is legitimately good. The mistake would be treating it like Georgia’s.\n\nThe Sooners are excellent at keeping offenses off schedule, but the contradiction is sitting right there: 111th in explosiveness allowed despite ranking among the nation's best in success rate.\n\nThat is Florida’s opening.\n\nWith the Gators sitting 21st in pass EPA (+0.374), this does not have to be four quarters of consistently beating Oklahoma down after down. Florida needs to recognize when the shot is there and connect.\n\nDo not chase five yards every snap. Find the play worth 30.",
      "Everything Oklahoma struggles with offensively becomes worse when the chains turn against it.\n\nThe Sooners rank 133rd in standard-down success rate and 133rd on first down. Get them to third-and-long and the numbers collapse to 24.5% success and -0.56 EPA, 134th nationally.\n\nThat puts the game directly into the strength of a Florida front with 23 sacks.\n\nWin first down. Create third-and-long. Turn the rush loose.",
    ],
    swing: [
      {
        name: "Myles Graham",
        role: "Oklahoma cannot run it.\n\nThe Sooners sit 137th nationally in rush EPA (-0.145), average 3.2 yards per carry and have scored only three rushing touchdowns through eight games. Lead back Lloyd Avant is at -0.11 EPA.\n\nFlorida does not need to manufacture anything exotic here. Win first down, choke off the run and make Oklahoma play the game through the weakness of its offense.\n\nIf the Gators own first down, Oklahoma starts every series in trouble.",
      },
      {
        name: "Tramell Jones Jr.",
        role: "Oklahoma’s defense is legitimately good. The mistake would be treating it like Georgia’s.\n\nThe Sooners are excellent at keeping offenses off schedule, but the contradiction is sitting right there: 111th in explosiveness allowed despite ranking among the nation's best in success rate.\n\nThat is Florida’s opening.\n\nWith the Gators sitting 21st in pass EPA (+0.374), this does not have to be four quarters of consistently beating Oklahoma down after down. Florida needs to recognize when the shot is there and connect.\n\nDo not chase five yards every snap. Find the play worth 30.",
      },
      {
        name: "Jayden Woods",
        role: "Everything Oklahoma struggles with offensively becomes worse when the chains turn against it.\n\nThe Sooners rank 133rd in standard-down success rate and 133rd on first down. Get them to third-and-long and the numbers collapse to 24.5% success and -0.56 EPA, 134th nationally.\n\nThat puts the game directly into the strength of a Florida front with 23 sacks.\n\nWin first down. Create third-and-long. Turn the rush loose.",
      },
    ],
    film: "Make Them One-Dimensional. Oklahoma cannot run it. 137th in rush EPA, 3.2 yards a carry, three rushing touchdowns. Find the Explosive. They are 111th in explosiveness allowed. Florida is 21st in pass EPA. Do not chase five yards every snap. Find the play worth 30. Get to Third-and-Long. 133rd on first down. Third-and-long is 24.5 percent and minus-0.56 EPA, 134th. Florida has 23 sacks. The Swamp. 7:45 PM ET. SEC Network.",
    filmWatched: false,
    scoutingReport:
      "Make Them One-Dimensional. Oklahoma cannot run it. 137th in rush EPA, 3.2 yards a carry, three rushing touchdowns. Find the Explosive. They are 111th in explosiveness allowed. Florida is 21st in pass EPA. Find the play worth 30. Get to Third-and-Long. 133rd on first down. Third-and-long is 24.5 percent, 134th. Florida has 23 sacks. The Swamp. 7:45 PM ET. SEC Network.",
    pred: "UF 27 · Oklahoma 24",
    predUF: 27,
    predOpp: 24,
    predSat: true,
    predConfidence: 64,
    predMovement: "down",
    ufPctDelta: -13,
    radar: [
      { label: "Run Game", uf: 66, opp: 48 },
      { label: "Pass Efficiency", uf: 68, opp: 64 },
      { label: "Front 7", uf: 70, opp: 54 },
      { label: "Secondary", uf: 54, opp: 70 },
      { label: "Special Teams", uf: 55, opp: 55 },
      { label: "Coaching Edge", uf: 50, opp: 56 },
    ],
    finalUF: 7,
    finalOpp: 23,
    finalSource: "official",
    boxScoreUrl: "https://floridagators.com/sports/football/stats/2026/oklahoma/boxscore/27911",
    tickets: {
      gameCenter: "https://floridagators.com/game-center/27911",
      official: "https://www.ticketmaster.com/florida-gators-football-vs-oklahoma-sooners-gainesville-florida-11-07-2026/event/2200645C2197098A",
      tickpick: "https://www.tickpick.com/buy-florida-gators-vs-oklahoma-sooners-tickets-ben-hill-griffin-stadium-11-7-26-3am/7620868/",
      ticketmaster: "https://www.ticketmaster.com/florida-gators-football-vs-oklahoma-sooners-gainesville-florida-11-07-2026/event/2200645C2197098A",
    },
    uniform: {
      helmet: "Blue",
      jersey: "Blue",
      pants: "Blue",
      label: "All-Blue",
      note: "All-Blue in The Swamp",
      source: "GatorsFB 2026 lineup https://x.com/GatorsFB/status/2089490556275552318",
    },
  },
  {
    id: "kentucky",
    label: "Nov 14 @ Kentucky",
    opp: "Kentucky Wildcats",
    date: "November 14, 2026 · 6:15 PM ET",
    venue: "Kroger Field, Lexington KY",
    ufPct: 48,
    tv: "ESPN",
    keys: [
      "Take Away the Run",
      "Stay Alive on Third",
      "Don't Give Them the Ball",
    ],
    howUFWins: [
      "Kentucky can run it. That is the whole offense.\n\nThe Wildcats sit 37th nationally in rush EPA and 19th in adjusted line yards. They are 6th in adjusted standard-down success. Lead back CJ Baxter is at 5.5 yards a carry with eight rushing touchdowns. Jason Patterson is at 6.1. Kentucky has 16 rushing touchdowns through nine games.\n\nFlorida does not need to manufacture anything exotic here. Win first down, choke off Baxter, and make Kentucky play through the weakness of its offense.\n\nTake the run away and the Wildcats are 81st in pass EPA and 115th in yards per attempt.\n\nIf the Gators own first down, Kentucky has to throw it.",
      "Kentucky’s defense is good enough to keep Florida off schedule. The mistake would be assuming the drive is over when it reaches third down.\n\nFor everything the Wildcats do well defensively, they do not get off the field. Kentucky is 132nd in third-down conversions allowed at 47.7 percent and 115th in third-down EPA allowed.\n\nThat is Florida’s opening.\n\nThe Gators are 48th in third-down conversion rate at 42.0 percent and 39th in third-down EPA.\n\nThis does not have to be four quarters of winning every first down at Kroger Field. Stay alive. Convert. Make Kentucky earn every stop.\n\nWhen it is third down, they are the ones in trouble.",
      "Kentucky does not beat you with explosives. The Wildcats are 100th in explosive play rate.\n\nThey wait for the ball.\n\nKentucky is 7th nationally in interceptions at 1.33 per game, 5th in takeaways at 2.00 per game and 11th in interception rate. Florida is 110th at avoiding interceptions and has thrown 1.11 per game, 123rd nationally.\n\nFlorida cannot play that game in Lexington.\n\nProtect it. Run it enough that Jones is throwing on Florida’s terms. Make Kentucky drive the field instead of handing it the possession that decides the game.\n\nDo not give a 7-2 team at home the possession that beats you.",
    ],
    swing: [
      {
        name: "Myles Graham",
        role: "Kentucky can run it. That is the whole offense.\n\nThe Wildcats sit 37th nationally in rush EPA and 19th in adjusted line yards. They are 6th in adjusted standard-down success. Lead back CJ Baxter is at 5.5 yards a carry with eight rushing touchdowns. Jason Patterson is at 6.1. Kentucky has 16 rushing touchdowns through nine games.\n\nFlorida does not need to manufacture anything exotic here. Win first down, choke off Baxter, and make Kentucky play through the weakness of its offense.\n\nTake the run away and the Wildcats are 81st in pass EPA and 115th in yards per attempt.\n\nIf the Gators own first down, Kentucky has to throw it.",
      },
      {
        name: "Tramell Jones Jr.",
        role: "Kentucky’s defense is good enough to keep Florida off schedule. The mistake would be assuming the drive is over when it reaches third down.\n\nFor everything the Wildcats do well defensively, they do not get off the field. Kentucky is 132nd in third-down conversions allowed at 47.7 percent and 115th in third-down EPA allowed.\n\nThat is Florida’s opening.\n\nThe Gators are 48th in third-down conversion rate at 42.0 percent and 39th in third-down EPA.\n\nThis does not have to be four quarters of winning every first down at Kroger Field. Stay alive. Convert. Make Kentucky earn every stop.\n\nWhen it is third down, they are the ones in trouble.",
      },
      {
        name: "Jadan Baugh",
        role: "Kentucky does not beat you with explosives. The Wildcats are 100th in explosive play rate.\n\nThey wait for the ball.\n\nKentucky is 7th nationally in interceptions at 1.33 per game, 5th in takeaways at 2.00 per game and 11th in interception rate. Florida is 110th at avoiding interceptions and has thrown 1.11 per game, 123rd nationally.\n\nFlorida cannot play that game in Lexington.\n\nProtect it. Run it enough that Jones is throwing on Florida’s terms. Make Kentucky drive the field instead of handing it the possession that decides the game.\n\nDo not give a 7-2 team at home the possession that beats you.",
      },
    ],
    film: "Take Away the Run. Kentucky can run it. 37th in rush EPA, 19th in adjusted line yards, 6th in adjusted standard-down success. Baxter 5.5 a carry, eight rushing scores. Patterson 6.1. Sixteen rushing touchdowns. Stay Alive on Third. 132nd in third-down conversions allowed, 47.7 percent. 115th in third-down EPA allowed. Florida is 48th at 42.0 percent. Don't Give Them the Ball. 100th in explosive play rate. 7th in interceptions, 1.33 a game. 5th in takeaways. Florida is 110th at avoiding interceptions, 1.11 a game. Kroger Field. 6:15 PM ET. ESPN.",
    filmWatched: false,
    scoutingReport:
      "Take Away the Run. Kentucky can run it. 37th in rush EPA, 19th in adjusted line yards. 6th in adjusted standard-down success. Baxter 5.5 a carry, eight scores. Patterson 6.1. Sixteen rushing touchdowns. Stay Alive on Third. 132nd in third-down conversions allowed, 47.7 percent. Florida is 48th at 42.0 percent. Don't Give Them the Ball. 100th in explosive play rate. 7th in interceptions, 1.33 a game. 5th in takeaways. Florida is 110th at avoiding interceptions, 1.11 a game. Kroger Field. 6:15 PM ET. ESPN.",
    pred: "UF 22 · Kentucky 23",
    predUF: 22,
    predOpp: 23,
    predSat: true,
    predConfidence: 69,
    predMovement: "down",
    ufPctDelta: -15,
    radar: [
      { label: "Run Game", uf: 52, opp: 66 },
      { label: "Pass Efficiency", uf: 68, opp: 56 },
      { label: "Front 7", uf: 54, opp: 64 },
      { label: "Secondary", uf: 50, opp: 64 },
      { label: "Special Teams", uf: 55, opp: 55 },
      { label: "Coaching Edge", uf: 48, opp: 58 },
    ],
    finalUF: 21,
    finalOpp: 14,
    finalSource: "official",
    boxScoreUrl: "https://floridagators.com/sports/football/stats/2026/kentucky/boxscore/27912",
    tickets: {
      gameCenter: "https://floridagators.com/game-center/27912",
      official: "https://www.ticketmaster.com/kentucky-wildcats-football-vs-florida-gators-lexington-kentucky-11-14-2026/event/160064ACA20A7989",
      tickpick: "https://www.tickpick.com/buy-kentucky-wildcats-vs-florida-gators-tickets-kroger-field-11-14-26-3am/7620880/",
      ticketmaster: "https://www.ticketmaster.com/kentucky-wildcats-football-vs-florida-gators-lexington-kentucky-11-14-2026/event/160064ACA20A7989",
    },
    uniform: {
      helmet: "Orange",
      jersey: "White",
      pants: "Orange",
      label: "Orange / White / Orange",
      source: "GatorsFB 2026 lineup https://x.com/GatorsFB/status/2089490556275552318",
    },
  },
  {
    id: "vandy",
    label: "Nov 21 vs Vanderbilt",
    opp: "Vanderbilt Commodores",
    date: "November 21, 2026 · 12:00 PM ET",
    venue: "Ben Hill Griffin Stadium, Gainesville FL",
    ufPct: 62,
    tv: "TBD",
    keys: [
      "Make the Freshman Beat You",
      "Take Away the One Guy",
      "Make the Drive Worth Seven",
    ],
    howUFWins: [
      "Vanderbilt cannot run the football. So do not let them pretend they can.\n\nThe Commodores are 133rd nationally in rushing yards, 134th in yards per carry and 119th in adjusted line yards. Alabama buried the point last week: 23 carries, 12 yards, two rushing first downs.\n\nThat leaves the game in the hands of true freshman Jared Curtis.\n\nCurtis has eight touchdowns against eight interceptions, and there is no safety net behind him with Blaze Berlowitz on IR. Alabama sacked him five times. His success rate ranks 117th nationally.\n\nFlorida should make him carry the game.\n\nForget trying to win some four-quarter wrestling match with Sedrick Alexander. Kill the run early, create obvious passing downs and let the front attack. Jayden Woods has six sacks and 10 tackles for loss. Florida has 26 sacks and ranks 23rd nationally in front-seven havoc.\n\nTake away the easy downs. Put the game on the freshman. Then go hunt him.",
      "Vanderbilt does not have an explosive offense. It has one player who can make it look like one.\n\nThe Commodores rank 103rd nationally in explosive-play rate. Florida allows an explosive on just 9.2 percent of plays, 18th nationally.\n\nThen there is Junior Sherrill.\n\nSherrill has 63 catches for 847 yards, accounting for 37 percent of Vanderbilt’s passing production. He ranks 13th nationally in receptions and 15th in receiving yards. Against Alabama, when Vanderbilt managed 12 rushing yards all afternoon, Sherrill caught seven passes for 100 yards on 12 targets, including a 44-yarder.\n\nThat was the offense.\n\nFlorida cannot let him become the answer on money downs. The Gators rank 124th at getting off the field on third down. One conversion to Sherrill becomes three more snaps. Three more snaps become another opportunity for a freshman quarterback to find the only matchup he trusts.\n\nAlabama held Vanderbilt to 2-of-15 on third down. That is the blueprint.\n\nErase Sherrill and make Curtis find somebody else. Vanderbilt has not shown that is an offense it can live on.",
      "Do not spend Saturday hunting explosives. Vanderbilt does not give many away.\n\nThe Commodores rank 31st nationally in explosiveness allowed.\n\nWhat they do give you is another down.\n\nOpponents convert 42.5 percent of third downs against Vanderbilt, 111th nationally. The Commodores are 118th in third-down EPA allowed and 122nd in power success allowed. They struggle to end drives, and when the yardage gets short, they struggle to win the snap.\n\nThat plays directly into Florida’s hands.\n\nThe Gators are 13th nationally in completion percentage and 27th in adjusted success. Jadan Baugh has carried it 178 times for 905 yards and 15 touchdowns. Florida has scored on 90 percent of its red-zone trips and turned 73 percent of them into touchdowns.\n\nSo take what Vanderbilt gives you. Stay ahead of the chains. Convert the third down. Hand it to Baugh when the field gets tight.\n\nAnd when the drive reaches the red zone, do not settle.\n\nSenior Day is not a field-goal game. Get there. Hand it to Baugh. Finish it.",
    ],
    swing: [
      {
        name: "Jayden Woods",
        role: "Vanderbilt cannot run the football. So do not let them pretend they can.\n\nThe Commodores are 133rd nationally in rushing yards, 134th in yards per carry and 119th in adjusted line yards. Alabama buried the point last week: 23 carries, 12 yards, two rushing first downs.\n\nThat leaves the game in the hands of true freshman Jared Curtis.\n\nCurtis has eight touchdowns against eight interceptions, and there is no safety net behind him with Blaze Berlowitz on IR. Alabama sacked him five times. His success rate ranks 117th nationally.\n\nFlorida should make him carry the game.\n\nForget trying to win some four-quarter wrestling match with Sedrick Alexander. Kill the run early, create obvious passing downs and let the front attack. Jayden Woods has six sacks and 10 tackles for loss. Florida has 26 sacks and ranks 23rd nationally in front-seven havoc.\n\nTake away the easy downs. Put the game on the freshman. Then go hunt him.",
      },
      {
        name: "Cormani McClain",
        role: "Vanderbilt does not have an explosive offense. It has one player who can make it look like one.\n\nThe Commodores rank 103rd nationally in explosive-play rate. Florida allows an explosive on just 9.2 percent of plays, 18th nationally.\n\nThen there is Junior Sherrill.\n\nSherrill has 63 catches for 847 yards, accounting for 37 percent of Vanderbilt’s passing production. He ranks 13th nationally in receptions and 15th in receiving yards. Against Alabama, when Vanderbilt managed 12 rushing yards all afternoon, Sherrill caught seven passes for 100 yards on 12 targets, including a 44-yarder.\n\nThat was the offense.\n\nFlorida cannot let him become the answer on money downs. The Gators rank 124th at getting off the field on third down. One conversion to Sherrill becomes three more snaps. Three more snaps become another opportunity for a freshman quarterback to find the only matchup he trusts.\n\nAlabama held Vanderbilt to 2-of-15 on third down. That is the blueprint.\n\nErase Sherrill and make Curtis find somebody else. Vanderbilt has not shown that is an offense it can live on.",
      },
      {
        name: "Jadan Baugh",
        role: "Do not spend Saturday hunting explosives. Vanderbilt does not give many away.\n\nThe Commodores rank 31st nationally in explosiveness allowed.\n\nWhat they do give you is another down.\n\nOpponents convert 42.5 percent of third downs against Vanderbilt, 111th nationally. The Commodores are 118th in third-down EPA allowed and 122nd in power success allowed. They struggle to end drives, and when the yardage gets short, they struggle to win the snap.\n\nThat plays directly into Florida’s hands.\n\nThe Gators are 13th nationally in completion percentage and 27th in adjusted success. Jadan Baugh has carried it 178 times for 905 yards and 15 touchdowns. Florida has scored on 90 percent of its red-zone trips and turned 73 percent of them into touchdowns.\n\nSo take what Vanderbilt gives you. Stay ahead of the chains. Convert the third down. Hand it to Baugh when the field gets tight.\n\nAnd when the drive reaches the red zone, do not settle.\n\nSenior Day is not a field-goal game. Get there. Hand it to Baugh. Finish it.",
      },
    ],
    film: "Make the Freshman Beat You. Vanderbilt cannot run. 133rd in rushing yards, 134th in yards per carry, 119th in adjusted line yards. Alabama: 23 carries, 12 yards, two rushing first downs. Curtis eight touchdowns, eight interceptions. Sacked five times. Success rate 117th. Woods six sacks, 10 tackles for loss. Florida 26 sacks, 23rd in front-seven havoc. Take Away the One Guy. Sherrill 63-847, 37 percent of the passing. 13th in receptions, 15th in yards. Alabama: seven for 100, 44-yarder. Florida 18th in explosives allowed at 9.2 percent, 124th getting off the field. Alabama held them to 2-of-15. Make the Drive Worth Seven. Vanderbilt 31st in explosiveness allowed. 111th in third downs allowed at 42.5 percent, 118th in third-down EPA allowed, 122nd in power. Florida 13th in completion, 27th in adjusted success. Baugh 178-905-15. Red zone 90 percent scores, 73 percent touchdowns. The Swamp. 12:00 PM ET.",
    filmWatched: false,
    scoutingReport:
      "Make the Freshman Beat You. Vanderbilt cannot run. 133rd in rushing yards, 134th in yards per carry, 119th in adjusted line yards. Alabama: 23 carries, 12 yards. Curtis eight TDs, eight INTs. Success rate 117th. Woods six sacks, 10 TFLs. Florida 26 sacks, 23rd in front-seven havoc. Take Away the One Guy. Sherrill 63-847, 37 percent of the passing. Alabama: seven for 100, 44-yarder. Florida 18th in explosives allowed, 124th getting off the field. Alabama held them to 2-of-15. Make the Drive Worth Seven. Vanderbilt 31st in explosiveness allowed. 111th in third downs allowed at 42.5 percent, 122nd in power. Baugh 178-905-15. Red zone 90/73. The Swamp. 12:00 PM ET.",
    pred: "UF 24 · Vanderbilt 17",
    predUF: 24,
    predOpp: 17,
    predSat: true,
    predConfidence: 70,
    predMovement: "up",
    ufPctDelta: 8,
    radar: [
      { label: "Run Game", uf: 66, opp: 46 },
      { label: "Pass Efficiency", uf: 68, opp: 58 },
      { label: "Front 7", uf: 68, opp: 50 },
      { label: "Secondary", uf: 54, opp: 56 },
      { label: "Special Teams", uf: 54, opp: 72 },
      { label: "Coaching Edge", uf: 56, opp: 50 },
    ],
    finalUF: 34,
    finalOpp: 27,
    finalSource: "official",
    boxScoreUrl: "https://floridagators.com/sports/football/stats/2026/vanderbilt/boxscore/27913",
    tickets: {
      gameCenter: "https://floridagators.com/game-center/27913",
      official: "https://www.ticketmaster.com/florida-gators-football-vs-vanderbilt-commodores-gainesville-florida-11-21-2026/event/2200645C219C0A2B",
      tickpick: "https://www.tickpick.com/buy-florida-gators-vs-vanderbilt-commodores-tickets-ben-hill-griffin-stadium-11-21-26-3am/7620867/",
      ticketmaster: "https://www.ticketmaster.com/florida-gators-football-vs-vanderbilt-commodores-gainesville-florida-11-21-2026/event/2200645C219C0A2B",
    },
    uniform: {
      helmet: "Orange",
      jersey: "Blue",
      pants: "White",
      label: "Orange / Blue / White",
      source: "GatorsFB 2026 lineup https://x.com/GatorsFB/status/2089490556275552318",
    },
  },
  {
    id: "fsu",
    label: "Nov 27 @ FSU",
    opp: "FSU",
    date: "November 27, 2026 · 3:30 PM ET",
    venue: "Doak Campbell Stadium, Tallahassee FL",
    ufPct: 58,
    tv: "ABC",
    keys: [
      "Keep Them on Their Side",
      "Break the First Tackle, Find the Field",
      "Take Away Their Second Down",
    ],
    howUFWins: [
      "Florida State is two different offenses depending on which side of the 50 it is playing on.\n\nIn its own half, FSU has a 40.6 percent success rate, 110th nationally, with 0.00 EPA. Cross midfield and everything changes: 48.3 percent success, 41st nationally, and +0.19 EPA, 29th.\n\nDo not let them become that offense.\n\nJayden Woods and the Florida defense need to kill drives before the field flips. Force FSU to keep operating in the part of the field where it has been ordinary. Make them earn the right to cross the 50 instead of giving them the field where their offense comes alive.",
      "Florida State's run defense has a second-level problem.\n\nThe Seminoles rank 121st in line yards allowed, 112th in stuff rate and 131st in open-field yards allowed at 1.60 per carry. Get through the first wave and there is yardage waiting behind it.\n\nThat is where Jadan Baugh can change the game.\n\nBaugh has 197 carries for 981 yards and 16 touchdowns. Florida does not need to spend all afternoon trying to overpower FSU at the line. Get Baugh through it. Make the first defender miss, reach the second level and force a defense that has struggled in space to finish the play.",
      "First down sets the trap.\n\nFlorida State has succeeded on just 42.2 percent of first downs, 90th nationally. Second down is different. The Seminoles produce +0.18 EPA on second down, 31st in the country.\n\nSo take that down away from them before it arrives.\n\nMyles Graham and the Florida front need to win first down and create 2nd-and-long. Make FSU use its best down from its worst situation. Stop the first-down run, close the easy throwing window and force the Seminoles behind schedule.\n\nWin first down, and second down stops belonging to them.",
    ],
    swing: [
      {
        name: "Jayden Woods",
        role: "Florida State is two different offenses depending on which side of the 50 it is playing on.\n\nIn its own half, FSU has a 40.6 percent success rate, 110th nationally, with 0.00 EPA. Cross midfield and everything changes: 48.3 percent success, 41st nationally, and +0.19 EPA, 29th.\n\nDo not let them become that offense.\n\nJayden Woods and the Florida defense need to kill drives before the field flips. Force FSU to keep operating in the part of the field where it has been ordinary. Make them earn the right to cross the 50 instead of giving them the field where their offense comes alive.",
      },
      {
        name: "Jadan Baugh",
        role: "Florida State's run defense has a second-level problem.\n\nThe Seminoles rank 121st in line yards allowed, 112th in stuff rate and 131st in open-field yards allowed at 1.60 per carry. Get through the first wave and there is yardage waiting behind it.\n\nThat is where Jadan Baugh can change the game.\n\nBaugh has 197 carries for 981 yards and 16 touchdowns. Florida does not need to spend all afternoon trying to overpower FSU at the line. Get Baugh through it. Make the first defender miss, reach the second level and force a defense that has struggled in space to finish the play.",
      },
      {
        name: "Myles Graham",
        role: "First down sets the trap.\n\nFlorida State has succeeded on just 42.2 percent of first downs, 90th nationally. Second down is different. The Seminoles produce +0.18 EPA on second down, 31st in the country.\n\nSo take that down away from them before it arrives.\n\nMyles Graham and the Florida front need to win first down and create 2nd-and-long. Make FSU use its best down from its worst situation. Stop the first-down run, close the easy throwing window and force the Seminoles behind schedule.\n\nWin first down, and second down stops belonging to them.",
      },
    ],
    film: "Keep Them on Their Side. Own half 40.6 percent success, 110th, 0.00 EPA. Across midfield 48.3 percent, 41st, +0.19 EPA, 29th. Woods. Kill the drive before the field flips. Break the First Tackle, Find the Field. 121st in line yards allowed, 112th in stuff rate, 131st in open-field yards at 1.60 a carry. Baugh 197-981-16. Get him through the first wave. Take Away Their Second Down. First down 42.2 percent success, 90th. Second down +0.18 EPA, 31st. Graham. Win first down. Make 2nd-and-long. Doak. Friday 3:30 PM ET. ABC.",
    filmWatched: false,
    pred: "UF 27 · FSU 23",
    predUF: 27,
    predOpp: 23,
    predSat: true,
    predConfidence: 70,
    predMovement: "up",
    ufPctDelta: 12,
    filmLessonId: "frl00010-0000-4000-8000-00000000000a",
    opponentTendencies: [
      "Own-half success 40.6 percent, 110th — ordinary until they cross",
      "Open-field defense 131st at 1.60 yards a carry",
      "First down 42.2 percent, 90th — second down is +0.18 EPA, 31st",
    ],
    scoutingReport:
      "Keep Them on Their Side. Own half 40.6 percent success, 110th, 0.00 EPA. Across midfield 48.3 percent, 41st, +0.19 EPA, 29th. Woods. Break the First Tackle, Find the Field. 121st in line yards, 112th in stuff, 131st in open-field at 1.60. Baugh 197-981-16. Take Away Their Second Down. First down 42.2 percent, 90th. Second down +0.18 EPA, 31st. Graham. Win first down. Doak. Friday 3:30 PM ET. ABC.",
    radar: [
      { label: "Run Game", uf: 58, opp: 66 },
      { label: "Pass Efficiency", uf: 64, opp: 62 },
      { label: "Front 7", uf: 68, opp: 54 },
      { label: "Secondary", uf: 56, opp: 52 },
      { label: "Special Teams", uf: 55, opp: 55 },
      { label: "Coaching Edge", uf: 54, opp: 58 },
    ],
    tickets: {
      gameCenter: "https://floridagators.com/game-center/27914",
      tickpick: "https://www.tickpick.com/buy-florida-state-seminoles-vs-florida-gators-tickets-doak-campbell-stadium-11-27-26-3pm/7528939/",
    },
    uniform: {
      helmet: "Blue",
      jersey: "White",
      pants: "White",
      label: "Blue / White / White",
      source: "GatorsFB 2026 lineup https://x.com/GatorsFB/status/2089490556275552318",
    },
    finalUF: 26,
    finalOpp: 10,
    finalSource: "official",
    boxScoreUrl: "https://floridagators.com/sports/football/stats/2026/florida-state/boxscore/27914",
  },
  {
    id: "bowl",
    label: "ReliaQuest Bowl",
    opp: "Nebraska",
    date: "December 31, 2026 · 12:00 PM ET",
    venue: "Raymond James Stadium, Tampa FL",
    ufPct: 0,
    tv: "ESPN",
    keys: [
      "Make Them Drive It",
      "Don't Let Him Buy the Down",
      "When It's Short, Run It",
    ],
    howUFWins: [
      "Nebraska does not beat you over the top.\n\nThat is this offense. The Huskers rank 96th in explosive-play rate at 11.2 percent. Anthony Colandrea throws it 6.9 yards per attempt. They keep the ball: 72.1 plays a game, 15th nationally, and 32:41 of possession, 10th.\n\nThey live on first down.\n\nAdjusted rush EPA is 9th. Adjusted line yards are 3.21 a carry, 10th. Jamal Rule has 151 carries for 811 yards and six touchdowns. Colandrea has 110 for 498 and six more, and he has thrown for 2,649 yards. This is not a team that only hands it off. It is a team that stays on the field.\n\nFlorida can play this game. The Gators rank 25th in adjusted rush EPA allowed.\n\nDo not play them for the highlight. Win first down. Make it 2nd-and-7. Make them drive it.",
      "When they get behind the chains, they do not throw you open. They buy the stick.\n\nNebraska ranks 6th nationally in adjusted passing-down success at 35.7 percent. They convert 48.2 percent of third downs, 13th in the country.\n\nThat is Colandrea leaving the pocket.\n\nHis passing success is 44.7 percent. His rushing success is 58.3 percent. He has 498 rushing yards. The conversion is the scramble.\n\nFlorida is 121st at getting off the field, allowing 44.1 percent. If the scramble is live, that number decides the game.\n\nJayden Woods has 10 sacks and 14 tackles for loss. Florida sacks on 8.3 percent of dropbacks, 19th nationally.\n\nKeep the rush in his lap. Do not let the contain lane become the first down.",
      "Do not hunt shots on Thursday. Nebraska ranks 12th nationally in success rate allowed at 36.0 percent. Opponents convert 27.2 percent of third downs against them, 2nd in the country.\n\nThe hole is the short one.\n\nThey rank 88th in power success allowed at 74.2 percent. Opponents have converted 15 of 21 fourth downs, 71.4 percent, 128th nationally.\n\nJadan Baugh has carried it 216 times for 1,057 yards and 17 touchdowns. Florida stays on schedule at a 46.2 percent adjusted success rate, 23rd nationally.\n\nStay out of third-and-long against the second-best third-down defense in the country. When it is 3rd-and-1 or 4th-and-1, that is the snap they give you.\n\nHand it to Baugh. Finish it.",
    ],
    swing: [
      { name: "Myles Graham", role: "Nebraska does not beat you over the top.\n\nThat is this offense. The Huskers rank 96th in explosive-play rate at 11.2 percent. Anthony Colandrea throws it 6.9 yards per attempt. They keep the ball: 72.1 plays a game, 15th nationally, and 32:41 of possession, 10th.\n\nThey live on first down.\n\nAdjusted rush EPA is 9th. Adjusted line yards are 3.21 a carry, 10th. Jamal Rule has 151 carries for 811 yards and six touchdowns. Colandrea has 110 for 498 and six more, and he has thrown for 2,649 yards. This is not a team that only hands it off. It is a team that stays on the field.\n\nFlorida can play this game. The Gators rank 25th in adjusted rush EPA allowed.\n\nDo not play them for the highlight. Win first down. Make it 2nd-and-7. Make them drive it." },
      { name: "Jayden Woods", role: "When they get behind the chains, they do not throw you open. They buy the stick.\n\nNebraska ranks 6th nationally in adjusted passing-down success at 35.7 percent. They convert 48.2 percent of third downs, 13th in the country.\n\nThat is Colandrea leaving the pocket.\n\nHis passing success is 44.7 percent. His rushing success is 58.3 percent. He has 498 rushing yards. The conversion is the scramble.\n\nFlorida is 121st at getting off the field, allowing 44.1 percent. If the scramble is live, that number decides the game.\n\nJayden Woods has 10 sacks and 14 tackles for loss. Florida sacks on 8.3 percent of dropbacks, 19th nationally.\n\nKeep the rush in his lap. Do not let the contain lane become the first down." },
      { name: "Jadan Baugh", role: "Do not hunt shots on Thursday. Nebraska ranks 12th nationally in success rate allowed at 36.0 percent. Opponents convert 27.2 percent of third downs against them, 2nd in the country.\n\nThe hole is the short one.\n\nThey rank 88th in power success allowed at 74.2 percent. Opponents have converted 15 of 21 fourth downs, 71.4 percent, 128th nationally.\n\nJadan Baugh has carried it 216 times for 1,057 yards and 17 touchdowns. Florida stays on schedule at a 46.2 percent adjusted success rate, 23rd nationally.\n\nStay out of third-and-long against the second-best third-down defense in the country. When it is 3rd-and-1 or 4th-and-1, that is the snap they give you.\n\nHand it to Baugh. Finish it." },
    ],
    film: "Make Them Drive It. Explosive rate 96th at 11.2 percent. 72.1 plays a game, 15th. 32:41 of possession, 10th. 9th adj rush EPA, 10th adj line yards at 3.21. Rule 151-811-6. Colandrea 110-498-6 and 2,649 passing yards. Florida 25th rush EPA allowed. Don't Let Him Buy the Down. 6th passing-down success at 35.7 percent. 13th on third at 48.2 percent. Colandrea pass success 44.7, rush success 58.3, 498 rushing yards. Woods 10 sacks, 14 tackles for loss. Florida 19th sack rate, 121st getting off the field at 44.1 percent. When It's Short, Run It. 12th success allowed at 36.0 percent. 2nd third downs allowed at 27.2 percent. 88th power allowed at 74.2 percent. 15-of-21 fourth downs, 128th. Baugh 216-1,057-17. Raymond James. Thursday 12:00 PM ET. ESPN.",
    scoutingReport: "Make Them Drive It. Explosive 96th at 11.2. 72.1 plays, 15th. 32:41 TOP, 10th. 9th adj rush EPA, 10th adj line yards at 3.21. Rule 151-811-6. Colandrea 110-498-6, 2,649 pass. Don't Let Him Buy the Down. 6th passing-down success 35.7. 13th on third at 48.2. Colandrea 44.7 pass / 58.3 rush. Woods 10 sacks, 14 TFL. Florida 19th sack rate, 121st getting off the field. When It's Short, Run It. 12th success allowed 36.0. 2nd third downs allowed 27.2. 88th power allowed 74.2. 15-of-21 fourth downs, 128th. Baugh 216-1,057-17. Raymond James. Thursday 12:00 PM ET. ESPN.",
    opponentTendencies: [
      "96th explosive-play rate at 11.2 percent — 72.1 plays a game, 32:41 of possession",
      "6th passing-down success, 13th on third down at 48.2 percent — the scramble is the conversion",
      "2nd in third downs allowed at 27.2 percent — 88th in power, 15-of-21 on fourth down",
    ],
    pred: "",
    predUF: 0,
    predOpp: 0,
    predPending: true,
    filmWatched: false,
    tickets: {
      official: "https://www.ticketmaster.com/2026-reliaquest-bowl-sec-v-big-tampa-florida-12-31-2026/event/0D00656291C539A9",
      ticketmaster: "https://www.ticketmaster.com/2026-reliaquest-bowl-sec-v-big-tampa-florida-12-31-2026/event/0D00656291C539A9",
      gameCenter: "https://floridagators.com/sports/2026/11/21/football-bowl-tickets",
    },
  },
];

/** Official 2027 season-ticket waitlist. Kickoffs / TV / single-game pages are not announced. */
export const SCHEDULE_2027_WAITLIST =
  'https://am.ticketmaster.com/gators/en/buy/FootballSeasonTicketWaitlist';

function pending2027Game(
  id: string,
  label: string,
  opp: string,
  date: string,
  venue: string,
): ScheduleGame {
  return {
    id,
    kind: 'game',
    label,
    opp,
    date,
    venue,
    ufPct: 0,
    tv: 'TBD',
    keys: [],
    swing: [],
    film: '',
    pred: '',
    predUF: 0,
    predOpp: 0,
    predPending: true,
    tickets: { official: SCHEDULE_2027_WAITLIST },
  };
}

/** Bundled 2027 slate — dates/venues from UF/SEC Dec 16, 2026. Times TBD. */
export const SCHEDULE_GAMES_2027: ScheduleGame[] = [
  pending2027Game(
    'usa',
    'Aug 28 vs South Alabama',
    'South Alabama Jaguars',
    'August 28, 2027 · TBD',
    'Ben Hill Griffin Stadium, Gainesville FL',
  ),
  pending2027Game(
    'tamu',
    'Sep 4 vs Texas A&M',
    'Texas A&M Aggies',
    'September 4, 2027 · TBD',
    'Ben Hill Griffin Stadium, Gainesville FL',
  ),
  pending2027Game(
    'chso',
    'Sep 11 vs Charleston Southern',
    'Charleston Southern Buccaneers',
    'September 11, 2027 · TBD',
    'Ben Hill Griffin Stadium, Gainesville FL',
  ),
  pending2027Game(
    'missst',
    'Sep 18 @ Mississippi State',
    'Mississippi State Bulldogs',
    'September 18, 2027 · TBD',
    'Davis Wade Stadium, Starkville MS',
  ),
  {
    id: 'bye-sep25',
    kind: 'bye',
    label: 'Sep 25 BYE',
    opp: 'Bye week',
    date: 'September 25, 2027 · OFF',
    venue: 'SEC open date',
    ufPct: 0,
    tv: '—',
    keys: [],
    swing: [],
    film: 'Open date on the SEC calendar.',
    pred: '',
    predUF: 0,
    predOpp: 0,
  },
  pending2027Game(
    'lsu',
    'Oct 2 vs LSU',
    'LSU Tigers',
    'October 2, 2027 · TBD',
    'Ben Hill Griffin Stadium, Gainesville FL',
  ),
  pending2027Game(
    'tenn',
    'Oct 9 @ Tennessee',
    'Tennessee Volunteers',
    'October 9, 2027 · TBD',
    'Neyland Stadium, Knoxville TN',
  ),
  pending2027Game(
    'uk',
    'Oct 16 vs Kentucky',
    'Kentucky Wildcats',
    'October 16, 2027 · TBD',
    'Ben Hill Griffin Stadium, Gainesville FL',
  ),
  {
    id: 'bye-oct23',
    kind: 'bye',
    label: 'Oct 23 BYE',
    opp: 'Bye week',
    date: 'October 23, 2027 · OFF',
    venue: 'SEC open date',
    ufPct: 0,
    tv: '—',
    keys: [],
    swing: [],
    film: 'Open date on the SEC calendar.',
    pred: '',
    predUF: 0,
    predOpp: 0,
  },
  pending2027Game(
    'uga-tampa',
    'Oct 30 vs Georgia',
    'Georgia Bulldogs',
    'October 30, 2027 · TBD',
    'Raymond James Stadium, Tampa FL',
  ),
  pending2027Game(
    'scar-away',
    'Nov 6 @ South Carolina',
    'South Carolina Gamecocks',
    'November 6, 2027 · TBD',
    'Williams-Brice Stadium, Columbia SC',
  ),
  pending2027Game(
    'ark',
    'Nov 13 vs Arkansas',
    'Arkansas Razorbacks',
    'November 13, 2027 · TBD',
    'Ben Hill Griffin Stadium, Gainesville FL',
  ),
  pending2027Game(
    'bama',
    'Nov 20 @ Alabama',
    'Alabama Crimson Tide',
    'November 20, 2027 · TBD',
    'Bryant-Denny Stadium, Tuscaloosa AL',
  ),
  pending2027Game(
    'fsu-home',
    'Nov 27 vs FSU',
    'Florida State Seminoles',
    'November 27, 2027 · TBD',
    'Ben Hill Griffin Stadium, Gainesville FL',
  ),
];
