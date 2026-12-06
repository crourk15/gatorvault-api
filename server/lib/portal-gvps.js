/**
 * GatorVault Portal Score (GVPS).
 *
 * Percentile-by-room, then:
 *   PPG 0.45 + SFT 0.20 + URN 0.15 + PHY 0.10 + EXP 0.05 + ELG 0.05
 *
 * Missing pillars are NULL. Their weight is dropped and the rest is
 * redistributed. Do not fill zeros. SFT stays NULL without a film sit
 * (`filmWatched: true` + numeric `schemeFitScore` / `sft`, 0–100).
 * Prose `schemeFit` is narrative only — it does not fill the pillar.
 * Eligibility follows the June 2026 5-for-5 clock (five seasons in five
 * years). Class map is leftover years after this season: FR 4, SO 3,
 * JR 2, SR 1, GR 0. Explicit yearsLeft still wins. Do not invent a 6th
 * year for graduates. Portal status is factual only: CONFIRMED ENTRY
 * or NOT IN PORTAL.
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

function yearsLeftFromClass(experience) {
  const raw = String(
    (experience && (experience.abbreviation || experience.displayValue || experience.name)) ||
      experience ||
      ''
  )
    .trim()
    .toUpperCase();
  if (!raw) return null;
  // 5-for-5 leftover after this season. Graduate is already in the last year.
  if (/\b(GR|GRAD|5TH|FIFTH)/.test(raw)) return 0;
  if (/\b(SR|SENIOR)/.test(raw)) return 1;
  if (/\b(JR|JUNIOR)/.test(raw)) return 2;
  if (/\b(SO|SOPH)/.test(raw)) return 3;
  if (/\b(FR|FROSH|FRESH)/.test(raw)) return 4;
  return null;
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

/**
 * Numeric scheme fit only. Prose War Room `schemeFit` strings must not
 * coerce through num() into a fake grade.
 */
function schemeFitScoreOf(player) {
  const explicit = num(player?.schemeFitScore ?? player?.scheme_fit_score ?? player?.sft);
  if (explicit != null) return clamp(explicit, 0, 100);
  // Legacy: only accept schemeFit when it is already a bare number.
  const raw = player?.schemeFit;
  if (typeof raw === 'number' && Number.isFinite(raw)) return clamp(raw, 0, 100);
  if (typeof raw === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(raw)) {
    return clamp(Number(raw), 0, 100);
  }
  return null;
}

function sftPillar(player) {
  const film = player.filmWatched === true;
  const scheme = schemeFitScoreOf(player);
  if (!film || scheme == null) {
    return {
      score: null,
      metrics: { SCHEME_FIT: null, filmWatched: !!film, schemeFitScore: scheme },
      missing: ['SCHEME_FIT'],
    };
  }
  return {
    score: scheme,
    metrics: { SCHEME_FIT: scheme, filmWatched: true, schemeFitScore: scheme },
    missing: [],
  };
}

/**
 * Remix a compact GVPS chip after a true film sit lands a numeric SFT.
 * Uses stored confidence as the prior present-weight sum so we do not need
 * a full ESPN room rescan.
 */
function remixGvpsWithSft(chip, sftScore) {
  const score = num(sftScore);
  if (chip == null || score == null) return chip;
  const prior = num(chip.gvps);
  const conf = num(chip.confidence);
  if (prior == null || conf == null || conf <= 0) return chip;
  const dropped = Array.isArray(chip.dropped) ? chip.dropped.filter((key) => key !== 'sft') : [];
  if (!Array.isArray(chip.dropped) || !chip.dropped.includes('sft')) {
    return {
      ...chip,
      filmWatched: true,
      schemeFitScore: clamp(score, 0, 100),
      dropped,
    };
  }
  const wOld = conf / 100;
  const wSft = WEIGHTS.sft;
  const gvps = round1((prior * wOld + clamp(score, 0, 100) * wSft) / (wOld + wSft));
  return {
    ...chip,
    gvps,
    band: bandFor(gvps),
    confidence: round1((wOld + wSft) * 100),
    dropped,
    filmWatched: true,
    schemeFitScore: clamp(score, 0, 100),
    hasPpg: chip.hasPpg,
  };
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
  const yearsLeft = player.yearsLeft != null ? num(player.yearsLeft) : yearsLeftFromClass(player.experience);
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
    Boolean(mix.gvps != null && hasPpg && frameOk && !belowFcs && mix.gvps >= 60);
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
  elgScore,
  percentileAmong,
  invertRate,
  phyPillar,
  ppgPillar,
  sftPillar,
  schemeFitScoreOf,
  remixGvpsWithSft,
  computeGvps,
  scoreRoom,
  portalStatusOf,
  bandFor,
  weightedScore,
};
