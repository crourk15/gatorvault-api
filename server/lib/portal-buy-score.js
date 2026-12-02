/**
 * Desk Portal Buy score — Year-1 SEC starter Florida can actually sign.
 * Not HS Chase. Not "who might enter." NFL Day 1–2 are gated in the finder.
 *
 * Production + PFF (stacked) on top of hole / frame / years:
 *   P4 starter snaps / starts / 500+ snaps → year1Starter
 *   FCS / G5 high snaps AND PFF ≥ 75 → nonPowerProduction (volume)
 *   Then PFF grade adds quality on that production. No snaps → no PFF points.
 * Missing PFF on a non-P4 body is not a buy. Elite PFF without snaps is not a buy.
 * Stay tax: AP top-25 looking-good schools. Finder/hunt also gate AP 1–10
 * unannounced and AP 11–25 Power 4 featured starters. G5/FCS stay gettable.
 * Frame fit is the hunt: length at OT, press at CB, two-gap mass at IDL, range body at S.
 */

const { stayTax } = require('./portal-school-stay');

const ROOM_WEIGHT = {
  'must-add': 32,
  high: 22,
  conditional: 12,
  watch: 10,
  stable: 0,
  hold: 0,
};

const P4_CONFERENCES = new Set([
  'sec',
  'big ten',
  'big 10',
  'b1g',
  'acc',
  'big 12',
  'big twelve',
]);

const G5_CONFERENCES = new Set([
  'aac',
  'american',
  'american athletic',
  'mountain west',
  'mwc',
  'mac',
  'mid-american',
  'sun belt',
  'conference usa',
  'c-usa',
  'cusa',
]);

const P4_INDEPENDENTS = new Set(['notre dame']);

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function norm(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function snapPct(player) {
  const raw = num(player?.snapPct ?? player?.snap_pct ?? player?.snapShare);
  if (raw == null) return null;
  return raw > 1 ? raw / 100 : raw;
}

function snapCount(player) {
  const n = num(player?.snaps ?? player?.offenseSnaps ?? player?.defenseSnaps);
  return n != null && n >= 0 ? n : null;
}

function heightInches(player) {
  const listed = num(player?.heightInches);
  if (listed != null) return listed;
  const raw = String(player?.ht || player?.height || '');
  const m = raw.match(/(\d)\s*['’]\s*(\d{1,2})/);
  if (!m) return null;
  return Number(m[1]) * 12 + Number(m[2]);
}

function weightLbs(player) {
  return num(player?.wt ?? player?.weight);
}

/** Hunt-copy frame: length at OT, press at CB, two-gap mass at IDL, range body at S, starter size at QB. */
function frameFitPoints(player, room) {
  const pos = String(room || player?.position || player?.pos || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  const inches = heightInches(player);
  const wt = weightLbs(player);
  if (pos === 'OT') {
    if (inches != null && inches >= 77 && wt != null && wt >= 300) return 8;
    if (inches != null && inches >= 77) return 4;
    return 0;
  }
  if (pos === 'S' || pos === 'SS' || pos === 'FS' || pos === 'STAR') {
    if (inches != null && inches >= 72 && wt != null && wt >= 200) return 6;
    return 0;
  }
  if (pos === 'CB') {
    if (inches != null && inches >= 72) return 8;
    if (inches != null && inches >= 71 && wt != null && wt >= 195) return 4;
    return 0;
  }
  if (pos === 'IDL' || pos === 'DT' || pos === 'NT' || pos === 'DL') {
    if (wt != null && wt >= 295) return 8;
    if (wt != null && wt >= 275) return 3;
    return 0;
  }
  if (pos === 'QB') {
    if (inches != null && inches >= 74 && wt != null && wt >= 210) return 8;
    if (inches != null && inches >= 72 && wt != null && wt >= 205) return 4;
    return 0;
  }
  if (pos === 'LB' || pos === 'ILB' || pos === 'MIKE' || pos === 'WILL') {
    if (inches != null && inches >= 73 && wt != null && wt >= 230) return 6;
    return 0;
  }
  if (pos === 'EDGE' || pos === 'DE' || pos === 'JACK') {
    if (inches != null && inches >= 75 && wt != null && wt >= 240) return 8;
    if (inches != null && inches >= 73 && wt != null && wt >= 245) return 4;
    return 0;
  }
  if (pos === 'WR') {
    if (inches != null && inches >= 75 && wt != null && wt >= 200) return 6;
    if (inches != null && inches >= 73) return 3;
    return 0;
  }
  if (pos === 'RB' || pos === 'HB') {
    if (wt != null && wt >= 210) return 4;
    return 0;
  }
  if (pos === 'TE') {
    if (inches != null && inches >= 76 && wt != null && wt >= 245) return 6;
    return 0;
  }
  if (pos === 'IOL' || pos === 'OG' || pos === 'G' || pos === 'C' || pos === 'OC') {
    if (inches != null && inches >= 75 && wt != null && wt >= 310) return 6;
    if (wt != null && wt >= 300) return 3;
    return 0;
  }
  return 0;
}

function pffGrade(player) {
  const raw = num(
    player?.pffGrade ??
      player?.pff_grade ??
      player?.pffOverall ??
      player?.pff_overall ??
      player?.pff
  );
  if (raw == null) return null;
  return clamp(raw, 0, 100);
}

function starts(player) {
  const n = num(player?.starts ?? player?.gamesStarted ?? player?.games_started);
  return n != null && n >= 0 ? n : null;
}

function yearsLeft(player) {
  const n = num(player?.yearsLeft ?? player?.years_left ?? player?.elig ?? player?.eligibility);
  return n != null && n >= 0 ? n : null;
}

function conferenceTier(player) {
  const explicit = norm(player?.conferenceTier ?? player?.level ?? player?.subdivision);
  if (explicit === 'p4' || explicit === 'power 4' || explicit === 'power four' || explicit === 'fbs p4') {
    return 'p4';
  }
  if (explicit === 'g5' || explicit === 'group of 5' || explicit === 'group of five' || explicit === 'fbs g5') {
    return 'g5';
  }
  if (explicit === 'fcs') return 'fcs';
  if (
    explicit === 'd2' ||
    explicit === 'd3' ||
    explicit === 'd2d3' ||
    explicit === 'division ii' ||
    explicit === 'division iii' ||
    explicit === 'div ii' ||
    explicit === 'div iii' ||
    explicit === 'ncaa division ii' ||
    explicit === 'ncaa division iii'
  ) {
    if (explicit === 'd2' || explicit === 'division ii' || explicit === 'div ii' || explicit === 'ncaa division ii') {
      return 'd2';
    }
    if (explicit === 'd3' || explicit === 'division iii' || explicit === 'div iii' || explicit === 'ncaa division iii') {
      return 'd3';
    }
    return 'd2d3';
  }

  const conf = norm(player?.conference ?? player?.conf);
  if (P4_CONFERENCES.has(conf) || P4_INDEPENDENTS.has(conf)) return 'p4';
  if (G5_CONFERENCES.has(conf)) return 'g5';

  const school = norm(player?.fromSchool ?? player?.previousSchool ?? player?.school ?? player?.college);
  if (P4_INDEPENDENTS.has(school)) return 'p4';

  if (explicit === 'fbs' || conf) {
    // Named FBS conference we don't list as P4 → treat as non-power.
    if (/\bfcs\b/.test(conf) || /\bfcs\b/.test(explicit)) return 'fcs';
    if (conf) return 'g5';
  }
  if (/\bfcs\b/.test(conf) || /\bfcs\b/.test(school)) return 'fcs';
  return 'unknown';
}

function isNonPower(tier) {
  return tier === 'g5' || tier === 'fcs';
}

function hasHighProduction(player) {
  const snap = snapPct(player);
  if (snap != null && snap >= 0.7) return true;
  const startCount = starts(player);
  if (startCount != null && startCount >= 8) return true;
  const snaps = snapCount(player);
  if (snaps != null && snaps >= 500) return true;
  return false;
}

/** Starter volume from snaps/starts — not from PFF. */
function volumeBand(player) {
  const snap = snapPct(player);
  const startCount = starts(player);
  const snaps = snapCount(player);
  const depth = num(player?.depthRank ?? player?.depth);
  if (
    depth === 1 ||
    (startCount != null && startCount >= 8) ||
    (snap != null && snap >= 0.7) ||
    (snaps != null && snaps >= 500) ||
    hasHighProduction(player)
  ) {
    return 'starter';
  }
  if (
    depth === 2 ||
    (startCount != null && startCount >= 4) ||
    (snap != null && snap >= 0.4) ||
    (snaps != null && snaps >= 350)
  ) {
    return 'rotational';
  }
  return 'none';
}

function p4StarterPoints(player) {
  const band = volumeBand(player);
  if (band === 'starter') return 25;
  if (band === 'rotational') return 12;
  return 0;
}

/**
 * FCS / G5: high snaps AND PFF ≥ 75 (gate). Points are volume.
 * No PFF → 0. Elite PFF without volume → 0.
 */
function nonPowerProductionPoints(player, tier) {
  if (!isNonPower(tier)) return 0;
  if (!hasHighProduction(player)) return 0;
  const grade = pffGrade(player);
  if (grade == null || grade < 75) return 0;
  const band = volumeBand(player);
  if (band === 'starter') return 20;
  if (band === 'rotational') return 10;
  return 0;
}

/**
 * PFF stacked on production. Grade without snaps scores 0.
 * Smaller than starter-snap volume so a 91 cannot bury a P4 starter by itself.
 * 90+ / 85 / 80 / 75 → 12 / 9 / 6 / 3.
 */
function pffQualityPoints(player, productionPts) {
  if (!(productionPts > 0)) return 0;
  const grade = pffGrade(player);
  if (grade == null) return 0;
  if (grade >= 90) return 12;
  if (grade >= 85) return 9;
  if (grade >= 80) return 6;
  if (grade >= 75) return 3;
  return 0;
}

/**
 * Two years is still preferred. A one-year starter is a full buy when he
 * actually raises the room: hunt frame, starter snaps, and a real PFF grade.
 * A one-year backup / no-grade body stays at the small bump.
 */
function isOneYearStarterBuy(player, productionPts, framePts) {
  if (!(productionPts > 0) || !(framePts > 0)) return false;
  if (volumeBand(player) !== 'starter') return false;
  const grade = pffGrade(player);
  return grade != null && grade >= 75;
}

/**
 * One-inch miss on the hunt height, same weight floor. Not a 4-inch waiver.
 * Strict frameFitPoints stay unchanged so PHY still tells the truth.
 */
function closeFrameFit(player, room) {
  const pos = String(room || player?.position || player?.pos || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  const inches = heightInches(player);
  const wt = weightLbs(player);
  if (pos === 'OT') return inches != null && inches >= 76 && wt != null && wt >= 300;
  if (pos === 'S' || pos === 'SS' || pos === 'FS' || pos === 'STAR') {
    return inches != null && inches >= 71 && wt != null && wt >= 200;
  }
  if (pos === 'CB') return inches != null && inches >= 71;
  if (pos === 'QB') {
    if (inches != null && inches >= 73 && wt != null && wt >= 210) return true;
    if (inches != null && inches >= 71 && wt != null && wt >= 205) return true;
    return false;
  }
  if (pos === 'LB' || pos === 'ILB' || pos === 'MIKE' || pos === 'WILL') {
    return inches != null && inches >= 72 && wt != null && wt >= 230;
  }
  if (pos === 'EDGE' || pos === 'DE' || pos === 'JACK') {
    if (inches != null && inches >= 74 && wt != null && wt >= 240) return true;
    if (inches != null && inches >= 72 && wt != null && wt >= 245) return true;
    return false;
  }
  if (pos === 'WR') {
    if (inches != null && inches >= 74 && wt != null && wt >= 200) return true;
    if (inches != null && inches >= 72) return true;
    return false;
  }
  if (pos === 'TE') return inches != null && inches >= 75 && wt != null && wt >= 245;
  if (pos === 'IOL' || pos === 'OG' || pos === 'G' || pos === 'C' || pos === 'OC') {
    return inches != null && inches >= 74 && wt != null && wt >= 310;
  }
  return false;
}

/** P4 starter, or G5 with snaps and PFF 75+. FCS / D2 / D3 stay off. */
function huntProductionOverride(player) {
  const conf = conferenceTier(player);
  if (conf === 'fcs' || conf === 'd2' || conf === 'd3' || conf === 'd2d3') return false;
  if (conf === 'p4') return volumeBand(player) === 'starter';
  if (conf === 'g5') {
    const grade = pffGrade(player);
    return hasHighProduction(player) && grade != null && grade >= 75;
  }
  return false;
}

/** Must add / High want the hunt frame. One-inch P4/G5 production miss can still fit. */
function fitsHuntFrame(player, room, tier) {
  const t = String(tier || '').toLowerCase();
  if (t !== 'must-add' && t !== 'high') return true;
  if (frameFitPoints(player, room) > 0) return true;
  return closeFrameFit(player, room) && huntProductionOverride(player);
}

function isHuntFrameException(player, room, tier) {
  if (!player) return false;
  if (frameFitPoints(player, room) > 0) return false;
  return fitsHuntFrame(player, room, tier);
}

function yearsLeftPoints(left, player, productionPts, framePts) {
  if (left == null) return 0;
  if (left >= 2) return 10;
  if (left >= 1) {
    if (isOneYearStarterBuy(player, productionPts, framePts)) return 10;
    return 4;
  }
  return 0;
}

function schemeFitPoints(player) {
  const raw = num(player?.schemeFit ?? player?.scheme_score ?? player?.schemeScore);
  if (raw == null) return 0;
  let score;
  if (raw <= 1) score = raw * 15;
  else if (raw <= 15) score = raw;
  else score = (raw / 100) * 15;
  return clamp(Math.round(score * 10) / 10, 0, 15);
}

function floridaProcessPoints(player) {
  let pts = 0;
  if (player?.floridaOffer || player?.flOffer) pts += 4;
  if (player?.floridaVisit || player?.ufVisit) pts += 3;
  if (player?.staffFlag || player?.ufStatus === 'TARGET' || player?.ufStatus === 'PRIORITY') pts += 4;
  if (player?.beatLink) pts += 3;
  return Math.min(10, pts);
}

function budgetTax(player, room) {
  const pos = String(player?.position || player?.pos || room || '').toUpperCase();
  if (pos === 'QB') return 8;
  return 0;
}

function depthBodyPenalty(productionPts, player, tier) {
  if (productionPts > 0) return 0;
  const grade = pffGrade(player);
  if (isNonPower(tier) && hasHighProduction(player) && grade == null) return 8;
  if (productionPts === 0) return 12;
  return 0;
}

function roomWeight(tier) {
  return ROOM_WEIGHT[String(tier || '').toLowerCase()] ?? 0;
}

function computePortalBuyScore(player = {}, opts = {}) {
  const tier = String(opts.roomTier || player.roomTier || 'watch').toLowerCase();
  const room = opts.room || player.room || player.position;
  const conf = conferenceTier(player);
  const p4Pts = conf === 'p4' ? p4StarterPoints(player) : 0;
  const nonPowerPts = nonPowerProductionPoints(player, conf);
  const productionPts = Math.max(p4Pts, nonPowerPts);
  const productionPath =
    nonPowerPts > p4Pts ? 'fcs-g5-pff' : p4Pts > 0 ? 'p4-starter' : 'none';
  const framePts = frameFitPoints(player, room);

  const pts = {
    roomWeight: roomWeight(tier),
    year1Starter: p4Pts,
    nonPowerProduction: nonPowerPts,
    yearsLeft: yearsLeftPoints(yearsLeft(player), player, productionPts, framePts),
    schemeFit: schemeFitPoints(player),
    floridaProcess: floridaProcessPoints(player),
    frameFit: framePts,
    pffQuality: pffQualityPoints(player, productionPts),
    budgetTax: budgetTax(player, room),
    stayTax: stayTax(player),
    depthBody: depthBodyPenalty(productionPts, player, conf),
  };

  const buyScore =
    Math.round(
      (pts.roomWeight +
        productionPts +
        pts.yearsLeft +
        pts.schemeFit +
        pts.floridaProcess +
        pts.frameFit +
        pts.pffQuality -
        pts.budgetTax -
        pts.stayTax -
        pts.depthBody) *
        10
    ) / 10;

  return {
    buyScore,
    conferenceTier: conf,
    productionPath,
    pffGrade: pffGrade(player),
    highProduction: hasHighProduction(player),
    pts,
  };
}

module.exports = {
  ROOM_WEIGHT,
  computePortalBuyScore,
  conferenceTier,
  hasHighProduction,
  pffGrade,
  nonPowerProductionPoints,
  frameFitPoints,
  closeFrameFit,
  huntProductionOverride,
  fitsHuntFrame,
  isHuntFrameException,
  heightInches,
  weightLbs,
  snapCount,
  volumeBand,
  pffQualityPoints,
};
