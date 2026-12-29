/**
 * GatorVault Portal Score (GVPS).
 *
 * Percentile-by-room for counting stats. OL PPG is the PFF grade
 * itself (already 0–100) — do not percentile a handful of overlays
 * or a 77-grade starter looks like a Pass next to an 88.
 *
 *   PPG 0.45 + SFT 0.20 + URN 0.15 + PHY 0.10 + EXP 0.05 + ELG 0.05
 *
 * Missing pillars are NULL. Their weight is dropped and the rest is
 * redistributed. Do not fill zeros. SFT stays NULL without a film sit.
 * Eligibility follows the June 2026 5-for-5 clock (five seasons in five
 * years). Class map is leftover years after this season: FR 4, R-Fr 3,
 * SO 3, R-So 2, JR 2, R-Jr 1, SR 1, GR / 5th 0. Fifth-year / redshirt
 * seniors who already used the five-year window get 0 — 5-for-5 is not
 * a sixth year. ESPN "Sophomore" on a 2024 enrollee is leftover 2, not 3.
 * Call leftovers live in data/portal/call-clock.json and win at score
 * time. Portal status is factual only: CONFIRMED ENTRY or NOT IN PORTAL.
 */
const { fitsHuntFrame, frameFitPoints, heightInches, weightLbs, conferenceTier } =
  require('./portal-buy-score');

const WEIGHTS = {
  ppg: 0.45,
  sft: 0.20,
  urn: 0.15,
  phy: 0.10,
  exp: 0.05,
  elg: 0.05,
};

const BANDS = [
  { min: 90, label: 'Elite' },
  { min: 80, label: 'Strong' },
  { min: 70, label: 'Quality' },
  { min: 60, label: 'Depth' },
  { min: 0, label: 'Pass' },
];

const COMPETITION = {
  p4: 85,
  g5: 50,
  fcs: 35,
  d2: 20,
  d3: 12,
  d2d3: 15,
  unknown: null,
};

const PHY_TARGETS = {
  OT: { inches: 77, wt: 310, inchSlack: 1, wtSlack: 20 },
  IOL: { inches: 76, wt: 315, inchSlack: 1, wtSlack: 20 },
  S: { inches: 73, wt: 205, inchSlack: 1, wtSlack: 15 },
  CB: { inches: 73, wt: 190, inchSlack: 1, wtSlack: 12 },
  IDL: { inches: 74, wt: 305, inchSlack: 2, wtSlack: 20 },
  QB: { inches: 75, wt: 215, inchSlack: 1, wtSlack: 15 },
  LB: { inches: 74, wt: 235, inchSlack: 1, wtSlack: 15 },
  EDGE: { inches: 76, wt: 250, inchSlack: 1, wtSlack: 15 },
  WR: { inches: 74, wt: 200, inchSlack: 2, wtSlack: 15 },
  RB: { inches: 71, wt: 210, inchSlack: 2, wtSlack: 15 },
  TE: { inches: 77, wt: 250, inchSlack: 1, wtSlack: 15 },
};

/** Counting-stat floors so a 4-attempt QB cannot percentile-farm YPA. */
const PPG_SAMPLE_FLOOR = {
  QB: { passingAttempts: 100 },
  RB: { rushingAttempts: 70 },
  WR: { receptions: 20 },
  TE: { receptions: 15 },
  S: { totalTackles: 25 },
  CB: { totalTackles: 15, passesDefended: 2 },
  LB: { totalTackles: 30 },
  EDGE: { sacks: 4, totalTackles: 30 },
  IDL: { totalTackles: 20 },
  OT: {},
  IOL: {},
};

const ROOM_PPG_KEYS = {
  QB: ['yardsPerPassAttempt', 'completionPct', 'intAvoid', 'QBRating', 'sackAvoid'],
  RB: ['yardsPerRushAttempt', 'rushingYards', 'rushingTouchdowns', 'rushingBigPlays', 'fumbleAvoid', 'receivingYards'],
  WR: ['receivingYards', 'receptions', 'yardsPerReception', 'receivingTouchdowns', 'receivingYardsAfterCatch', 'receivingBigPlays', 'catchPct'],
  TE: ['receivingYards', 'receptions', 'yardsPerReception', 'receivingTouchdowns', 'receivingYardsAfterCatch'],
  S: ['totalTackles', 'passesDefended', 'interceptions', 'tacklesForLoss', 'fumblesForced'],
  CB: ['passesDefended', 'interceptions', 'totalTackles', 'tacklesForLoss'],
  LB: ['totalTackles', 'tacklesForLoss', 'sacks', 'passesDefended', 'fumblesForced'],
  EDGE: ['sacks', 'tacklesForLoss', 'totalTackles', 'fumblesForced'],
  IDL: ['tacklesForLoss', 'sacks', 'totalTackles', 'fumblesForced'],
  OT: ['pffGrade'],
  IOL: ['pffGrade'],
};

const HUNT_ROOMS = new Set(['must-add', 'high']);

function num(value) {
  if (value == null || value === '' || value === '-') return null;
  const n = Number(String(value).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function bandFor(score) {
  if (score == null) return 'INCOMPLETE';
  for (const row of BANDS) {
    if (score >= row.min) return row.label;
  }
  return 'Pass';
}

/** Official fifth-year clocks ESPN still labels Senior. 5-for-5 is not a 6th year. */
const EXHAUSTED_CLOCK = new Set([
  'jaray-bledsoe', // Texas 2022–24, Mississippi State 2025–26
  'aiden-sullivan', // HS 2021, Butte 2022–23, Oregon State 2024–26
  'michael-molnar', // Ohio redshirt 2022 through 2026 (R-Sr)
  'jonathan-thompson', // Cincinnati 2022–26; school class is Fifth Year
  'william-boone', // Texas State R-Sr. Class of 2022. UNC / PVAMU / JUCO
  'devon-manuel', // App State 5th Year (Thru 2026). Arkansas 2021 RS
  'justin-powe', // Troy 5th. Redshirted 2022
  'tayven-jackson', // North Texas 5th Year. Tennessee 2022
  'tawfiq-thomas', // Georgia Tech 5th / r-Sr. Louisville 2022
  'tyree-morris', // Lafayette true FR 2022 through Utah State 2026
  'cody-sigler', // Auburn Fifth Year. West Alabama 2022–24
  'toby-anene', // Colorado 5th. NDSU transfer, one year to play one
  'umari-hatcher', // Syracuse Sixth Year. Redshirted 2021
  'justin-bowick', // Oklahoma State R-Sr. Eastern Illinois 2022
  'isaiah-myers', // Missouri State 5th. JUCO redshirt 2022
  'cole-keller', // James Madison 6th Year. Class of 2021
  'hunter-tipton', // Memphis R-Sr. Tyler JC 2022
  'trent-fraley', // Michigan State R-Sr / Gr.5. Marshall 2022
  'makilan-thomas', // Virginia 6th Year. Arkansas State 2021
  'mj-cannon', // Cincinnati Fifth Year. Illinois State 2022
  'miquise-humphrey-grace', // Kentucky Fifth Year. South Dakota
  'eric-olsen', // Oregon State. Utah Tech 2022–25
  'gabe-peterson', // New Mexico State Fifth Year. True FR 2022
  'darren-agu', // New Mexico 5th year. Vanderbilt 2022–24, UNM 2025–26
  'roger-carreon', // Boise State 5th year. HS 2022, redshirt 2022, 2023–26. Clock exhausted.
  'tunmise-adeleye', // Syracuse Fifth Year. HS 2021, A&M Jan 2021 through Cuse 2026
  'ibrahim-diawara', // Coastal R-Sr. Shippensburg 2022 RS through 2026
]);

let CALL_CLOCK_PLAYERS = null;

function loadCallClockPlayers() {
  if (CALL_CLOCK_PLAYERS) return CALL_CLOCK_PLAYERS;
  try {
    const data = require('../data/portal/call-clock.json');
    CALL_CLOCK_PLAYERS = data && data.players && typeof data.players === 'object' ? data.players : {};
  } catch {
    CALL_CLOCK_PLAYERS = {};
  }
  return CALL_CLOCK_PLAYERS;
}

function callClockYearsLeft(player) {
  const slug = playerSlug(player);
  if (!slug) return null;
  const row = loadCallClockPlayers()[slug];
  return row && row.yearsLeft != null ? num(row.yearsLeft) : null;
}

function yearsLeftFromClass(experience) {
  const raw = String(
    (experience && (experience.abbreviation || experience.displayValue || experience.name)) ||
      experience ||
      ''
  )
    .trim()
    .toUpperCase();
  if (!raw) return null;
  // Redshirt / Nth-year labels before the ESPN So/Jr shortcut.
  if (/\b(GR|GRADUATE|GRAD|6TH|SIXTH|5TH|FIFTH-YEAR|FIFTH|RS[\s.-]?SR|R[\s.-]?SR|REDSHIRT\s+SENIOR)\b/.test(raw)) {
    return 0;
  }
  if (/\b(RS[\s.-]?JR|R[\s.-]?JR|REDSHIRT\s+JUNIOR)/.test(raw)) return 1;
  if (/\b(RS[\s.-]?SO|R[\s.-]?SO|REDSHIRT\s+SOPH)/.test(raw)) return 2;
  if (/\b(RS[\s.-]?FR|R[\s.-]?FR|REDSHIRT\s+FRESH)/.test(raw)) return 3;
  if (/\b(4TH|FOURTH)(\s+YEAR)?\b/.test(raw)) return 1;
  if (/\b(3RD|THIRD)(\s+YEAR)?\b/.test(raw)) return 2;
  if (/\b(2ND|SECOND)\s+YEAR\b/.test(raw)) return 3;
  if (/\b(SR|SENIOR)/.test(raw)) return 1;
  if (/\b(JR|JUNIOR)/.test(raw)) return 2;
  if (/\b(SO|SOPH)/.test(raw)) return 3;
  if (/\b(FR|FROSH|FRESH)/.test(raw)) return 4;
  return null;
}

function playerSlug(player) {
  return String(player?.slug || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function clockExhausted(player) {
  if (!player) return false;
  const overlay = callClockYearsLeft(player);
  if (overlay != null) return overlay === 0;
  const slug = playerSlug(player) || String(player.name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  if (slug && EXHAUSTED_CLOCK.has(slug)) return true;
  if (num(player.yearsLeft) === 0) return true;
  const fromClass = yearsLeftFromClass(player.experience || player.classYear || player.class);
  return fromClass === 0;
}

function restampYearsLeft(chip, yearsLeft) {
  const nextYl = num(yearsLeft);
  if (!chip || nextYl == null) return chip;
  const oldYl = num(chip.yearsLeft);
  if (oldYl === nextYl) return { ...chip, yearsLeft: nextYl };
  const oldElg = elgScore(oldYl) ?? 0;
  const newElg = elgScore(nextYl) ?? 0;
  const totalW = (num(chip.confidence) || 80) / 100;
  const share = totalW > 0 ? WEIGHTS.elg / totalW : 0;
  const gvps = chip.gvps == null ? null : round1(chip.gvps + (newElg - oldElg) * share);
  const huntEligible = chip.incomplete
    ? false
    : Boolean(chip.hasPpg && chip.frameOk && gvps != null && gvps >= 60 && nextYl !== 0);
  return {
    ...chip,
    yearsLeft: nextYl,
    gvps,
    band: gvps == null ? chip.band : bandFor(gvps),
    huntEligible,
  };
}

function elgScore(yearsLeft) {
  const n = num(yearsLeft);
  if (n == null) return null;
  if (n >= 3) return 100;
  if (n >= 2) return 85;
  if (n >= 1) return 55;
  return 0;
}

function closeness(value, target, slack) {
  const v = num(value);
  const t = num(target);
  const s = num(slack) || 1;
  if (v == null || t == null) return null;
  const diff = Math.abs(v - t);
  if (diff <= s) return round1(100 - (diff / s) * 15);
  const extra = diff - s;
  return round1(clamp(85 - extra * (85 / (s * 3)), 0, 85));
}

function phyPillar(player, room) {
  const target = PHY_TARGETS[String(room || '').toUpperCase()];
  if (!target) return { score: null, metrics: {}, missing: ['SIZE', 'LENGTH', 'ARCHETYPE', 'ATHLETICISM'] };
  const inches = heightInches(player);
  const wt = weightLbs(player);
  const length = closeness(inches, target.inches, target.inchSlack);
  const size = closeness(wt, target.wt, target.wtSlack);
  const framePts = frameFitPoints(player, room);
  let archetype = null;
  if (inches != null && wt != null) {
    archetype = framePts > 0 ? 100 : length != null && size != null ? round1(Math.min(length, size) * 0.5) : 0;
  }
  const metrics = {
    LENGTH: length,
    SIZE: size,
    ARCHETYPE: archetype,
    ATHLETICISM: null,
  };
  return { score: meanPresent([length, size, archetype]), metrics, missing: missingKeys(metrics) };
}

function meanPresent(values) {
  const xs = values.map(num).filter((n) => n != null);
  if (!xs.length) return null;
  return round1(xs.reduce((a, b) => a + b, 0) / xs.length);
}

function missingKeys(metrics) {
  return Object.keys(metrics).filter((key) => metrics[key] == null);
}

/**
 * Percent of same-room values strictly below `value`. One datapoint is 50 —
 * being the only row is not elite.
 */
function percentileAmong(values, value) {
  const v = num(value);
  if (v == null) return null;
  const xs = (values || []).map(num).filter((n) => n != null).sort((a, b) => a - b);
  if (xs.length < 2) return 50;
  const below = xs.filter((n) => n < v).length;
  const ties = xs.filter((n) => n === v).length;
  return round1(((below + ties * 0.5) / xs.length) * 100);
}

function invertRate(count, attempts) {
  const c = num(count);
  const a = num(attempts);
  if (c == null || a == null || a <= 0) return null;
  return round1(clamp(1 - c / a, 0, 1) * 100);
}

function attachDerivedMetrics(player) {
  const stats = { ...(player.stats || {}) };
  stats.intAvoid = invertRate(stats.passingInterceptions ?? stats.interceptions, stats.passingAttempts);
  stats.sackAvoid = invertRate(stats.sacksTaken, stats.passingAttempts);
  stats.fumbleAvoid = invertRate(
    stats.rushingFumbles ?? stats.fumbles,
    stats.rushingAttempts
  );
  if (stats.catchPct == null) {
    const rec = num(stats.receptions);
    const tgt = num(stats.receivingTargets);
    if (rec != null && tgt != null && tgt > 0) stats.catchPct = round1((rec / tgt) * 100);
  }
  return stats;
}

function meetsSampleFloor(player, room) {
  const floor = PPG_SAMPLE_FLOOR[String(room || '').toUpperCase()];
  if (!floor || !Object.keys(floor).length) return true;
  const stats = attachDerivedMetrics(player);
  return Object.entries(floor).some(([key, min]) => {
    const value = num(stats[key] ?? player[key]);
    return value != null && value >= min;
  });
}

function ppgPillar(player, room, roomPool) {
  const keys = ROOM_PPG_KEYS[String(room || '').toUpperCase()] || [];
  const stats = attachDerivedMetrics(player);
  if (!meetsSampleFloor(player, room)) {
    const metrics = Object.fromEntries(keys.map((key) => [key, null]));
    return { score: null, metrics, missing: keys, sample: false };
  }
  const pos = String(room || '').toUpperCase();
  // PFF is already a 0–100 grade. Percentile among 6 overlays makes a
  // 77.5 G5 starter (Hubbard) a Pass so Must-add OT has two names.
  if ((pos === 'OT' || pos === 'IOL') && keys.length === 1 && keys[0] === 'pffGrade') {
    const raw = num(stats.pffGrade ?? player.pffGrade);
    if (raw == null) {
      return { score: null, metrics: { pffGrade: null }, missing: ['pffGrade'] };
    }
    const grade = clamp(raw, 0, 100);
    return { score: grade, metrics: { pffGrade: grade }, missing: [] };
  }
  const metrics = {};
  const qualifiedPool = (roomPool || []).filter((row) => meetsSampleFloor(row, room));
  for (const key of keys) {
    const raw = num(stats[key] ?? player[key]);
    if (raw == null) {
      metrics[key] = null;
      continue;
    }
    const pool = qualifiedPool.map((row) => num(attachDerivedMetrics(row)[key] ?? row[key]));
    metrics[key] = percentileAmong(pool, raw);
  }
  return { score: meanPresent(Object.values(metrics)), metrics, missing: missingKeys(metrics) };
}

function expPillar(player, room, roomPool) {
  const tier = conferenceTier(player);
  const competition = COMPETITION[tier] ?? COMPETITION.unknown;
  const gp = num(player.gamesPlayed ?? player.stats?.gamesPlayed);
  const snaps = num(player.snaps);
  const gpPct = percentileAmong(
    (roomPool || []).map((row) => num(row.gamesPlayed ?? row.stats?.gamesPlayed)),
    gp
  );
  const snapPct = percentileAmong(
    (roomPool || []).map((row) => num(row.snaps)),
    snaps
  );
  const metrics = {
    HIGH_LEVEL_COMPETITION: competition,
    STARTING_EXPERIENCE: gpPct,
    CAREER_SNAPS: snapPct,
    CHAMPIONSHIP_EXPERIENCE: null,
  };
  return { score: meanPresent(Object.values(metrics)), metrics, missing: missingKeys(metrics) };
}

function sftPillar(player) {
  const film = player.filmWatched === true;
  const scheme = num(player.schemeFit ?? player.sft);
  if (!film || scheme == null) {
    return {
      score: null,
      metrics: { SCHEME_FIT: null, filmWatched: false },
      missing: ['SCHEME_FIT'],
    };
  }
  return { score: clamp(scheme, 0, 100), metrics: { SCHEME_FIT: scheme, filmWatched: true }, missing: [] };
}

function weightedScore(pillars) {
  const present = [];
  for (const [key, weight] of Object.entries(WEIGHTS)) {
    const score = pillars[key] && pillars[key].score;
    if (score == null) continue;
    present.push({ key, weight, score: clamp(score, 0, 100) });
  }
  const totalW = present.reduce((a, b) => a + b.weight, 0);
  if (!totalW) {
    return { gvps: null, used: {}, dropped: Object.keys(WEIGHTS), confidence: 0 };
  }
  const used = {};
  let acc = 0;
  for (const row of present) {
    const share = row.weight / totalW;
    used[row.key] = { score: round1(row.score), rawWeight: row.weight, share: round1(share * 100) };
    acc += row.score * share;
  }
  const dropped = Object.keys(WEIGHTS).filter((key) => !used[key]);
  const confidence = round1(totalW * 100);
  return { gvps: round1(acc), used, dropped, confidence };
}

function portalStatusOf(player) {
  if (player?.announcedPortal === true) return 'CONFIRMED ENTRY';
  const status = String(player?.portalStatus || player?.status || '').toLowerCase();
  if (status.includes('portal') && !status.includes('not')) return 'CONFIRMED ENTRY';
  return 'NOT IN PORTAL';
}

function computeGvps(player = {}, opts = {}) {
  const room = String(opts.room || player.room || player.position || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  const pool = opts.roomPool || [];
  let yearsLeft = callClockYearsLeft(player);
  if (yearsLeft == null) {
    yearsLeft = player.yearsLeft != null ? num(player.yearsLeft) : yearsLeftFromClass(player.experience);
  }
  if (clockExhausted(player)) yearsLeft = 0;
  const pillars = {
    ppg: ppgPillar(player, room, pool),
    sft: sftPillar(player),
    urn: { score: num(opts.urn), metrics: { URN: num(opts.urn) }, missing: num(opts.urn) == null ? ['URN'] : [] },
    phy: phyPillar(player, room),
    exp: expPillar(player, room, pool),
    elg: {
      score: elgScore(yearsLeft),
      metrics: { YEARS_LEFT: yearsLeft },
      missing: yearsLeft == null ? ['YEARS_LEFT'] : [],
    },
  };
  const mix = weightedScore(pillars);
  const tier = String(opts.roomTier || player.roomTier || '').toLowerCase();
  const huntRoom = HUNT_ROOMS.has(tier);
  const frameOk = !huntRoom || fitsHuntFrame(player, room, tier);
  const hasPpg = pillars.ppg.score != null;
  const conf = conferenceTier(player);
  const belowFcs = conf === 'd2' || conf === 'd3' || conf === 'd2d3';
  const huntEligible =
    Boolean(mix.gvps != null && hasPpg && frameOk && !belowFcs && mix.gvps >= 60 && yearsLeft !== 0);
  return {
    gvps: mix.gvps,
    band: bandFor(mix.gvps),
    confidence: mix.confidence,
    used: mix.used,
    dropped: mix.dropped,
    pillars,
    yearsLeft,
    conferenceTier: conf,
    portalStatus: portalStatusOf(player),
    frameOk,
    hasPpg,
    huntEligible,
    belowFcs,
  };
}

function scoreRoom(players, opts = {}) {
  const room = opts.room;
  const urn = opts.urn;
  const roomTier = opts.roomTier;
  const scored = (players || []).map((player) => {
    const row = computeGvps(player, { room, urn, roomTier, roomPool: players });
    return { ...player, ...row, room, roomTier };
  });
  scored.sort((a, b) => (b.gvps ?? -1) - (a.gvps ?? -1) || String(a.name).localeCompare(String(b.name)));
  return scored;
}

module.exports = {
  WEIGHTS,
  PHY_TARGETS,
  ROOM_PPG_KEYS,
  PPG_SAMPLE_FLOOR,
  meetsSampleFloor,
  COMPETITION,
  yearsLeftFromClass,
  callClockYearsLeft,
  restampYearsLeft,
  clockExhausted,
  EXHAUSTED_CLOCK,
  elgScore,
  percentileAmong,
  invertRate,
  phyPillar,
  ppgPillar,
  computeGvps,
  scoreRoom,
  portalStatusOf,
  bandFor,
  weightedScore,
};
