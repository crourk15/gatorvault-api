/**
 * Likelihood a player actually leaves for Florida.
 *
 * Stay lock (off the hunt unless they already stamped entering):
 *   Announced return / re-sign — they told the sport they are staying.
 *   Check this before adding anyone to the Call.
 *   AP 1–10 unannounced — anyone. Those rooms do not shop UF.
 *   AP 11–25 Power 4 + featured starter — a legit starter at a
 *   top-15/20-ish P4 school is not a Florida portal buy.
 *   Power 4 true freshman already playing — same kind of program as
 *   Florida, already getting snaps, peer NIL. LSU will pay Deuce Geralds;
 *   we do not pretend UF can double it. If they were not playing, they
 *   stay hunt-eligible.
 *
 * NIL exception without invented dollars:
 *   G5 / FCS starters stay hunt-eligible even when the school is ranked.
 *   Florida can actually pull those rooms on pay. A Buckeye / Tiger
 *   starter's NIL is already competitive — we do not pretend we can
 *   double it.
 *
 * Stay tax still hits AP 11–25 backups (Buy score only, not GVPS hunt).
 * Ranks are scoring input only — do not paint them on the fan board.
 */
const fs = require('fs');
const path = require('path');

const RANKS_FILE = path.join(__dirname, '..', 'data', 'portal', 'winter-2027-ap-ranks.json');
const RETURNS_FILE = path.join(__dirname, '..', 'data', 'portal', 'returning-stays.json');

const MASCOT_JUNK =
  /\b(university|univ|the|of|football|demon deacons|bruins|longhorns|crimsons? tide|volunteers|utes|fighting irish|hurricanes|aggies|red raiders|hoosiers|ducks|trojans|cougars|hawkeyes|sooners|gators|tigers|rebels|bearcats|cardinals|wildcats|buckeyes|flames|broncos|utes)\b/g;

function schoolKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(MASCOT_JUNK, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadApRanks(file = RANKS_FILE) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    const rows = Array.isArray(data && data.ranks) ? data.ranks : [];
    return rows
      .map((row) => ({
        rank: Number(row.rank),
        school: String(row.school || '').trim(),
        abbr: String(row.abbr || '').trim(),
        key: schoolKey(row.school),
      }))
      .filter((row) => Number.isFinite(row.rank) && row.rank >= 1 && row.rank <= 25 && row.key);
  } catch {
    return [];
  }
}

let cached = null;
function ranks() {
  if (!cached) cached = loadApRanks();
  return cached;
}

function resetApRankCache() {
  cached = null;
}

function apRankForSchool(school, list = ranks()) {
  const key = schoolKey(school);
  if (!key) return null;
  const abbr = key.replace(/\s+/g, '');
  const hit = list.find((row) => {
    if (row.key === key) return true;
    if (row.abbr && row.abbr.toLowerCase() === abbr) return true;
    return false;
  });
  return hit ? hit.rank : null;
}

function fromSchoolOf(player) {
  return String(
    player && (player.fromSchool || player.previousSchool || player.school || player.college || player.committedTo) ||
      ''
  ).trim();
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function statNum(player, keys) {
  const stats = player && player.stats && typeof player.stats === 'object' ? player.stats : {};
  for (const key of keys) {
    const n = num(player?.[key] ?? stats[key]);
    if (n != null) return n;
  }
  return null;
}

/**
 * Power 4 only. Do not import buy-score (circular — buy-score already
 * requires this module for stayTax).
 */
function isPowerFour(player) {
  const tier = String(player?.conferenceTier || player?.level || player?.subdivision || '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (tier === 'p4' || tier === 'power 4' || tier === 'power four' || tier === 'fbs p4') return true;
  if (
    tier === 'g5' ||
    tier === 'group of 5' ||
    tier === 'group of five' ||
    tier === 'fbs g5' ||
    tier === 'fcs' ||
    tier === 'd2' ||
    tier === 'd3' ||
    tier === 'd2d3'
  ) {
    return false;
  }
  const conf = String(player?.conference || player?.conf || '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ');
  if (/\b(sec|big ten|big 10|b1g|acc|big 12|big twelve)\b/.test(conf)) return true;
  if (/\bnotre dame\b/.test(conf)) return true;
  return /\bnotre dame\b/.test(fromSchoolOf(player).toLowerCase());
}

/**
 * Legit starter — snaps/starts when we have them, else ESPN counting stats
 * that are clearly above the GVPS sample floor (featured, not rotational).
 */
function isFeaturedStarter(player) {
  if (!player) return false;
  const depth = num(player.depthRank ?? player.depth);
  if (depth === 1) return true;
  const starts = statNum(player, ['starts', 'gamesStarted', 'games_started']);
  if (starts != null && starts >= 8) return true;
  let snap = num(player.snapPct ?? player.snap_pct ?? player.snapShare);
  if (snap != null) {
    if (snap > 1) snap /= 100;
    if (snap >= 0.7) return true;
  }
  const snaps = statNum(player, ['snaps', 'offenseSnaps', 'defenseSnaps']);
  if (snaps != null && snaps >= 500) return true;

  const rush = statNum(player, ['rushingAttempts']);
  if (rush != null && rush >= 100) return true;
  const rushYds = statNum(player, ['rushingYards']);
  if (rushYds != null && rushYds >= 800) return true;
  const passAtt = statNum(player, ['passingAttempts']);
  if (passAtt != null && passAtt >= 150) return true;
  const passYds = statNum(player, ['passingYards']);
  if (passYds != null && passYds >= 1500) return true;
  const passTd = statNum(player, ['passingTouchdowns']);
  if (passTd != null && passTd >= 12) return true;
  const rec = statNum(player, ['receptions']);
  if (rec != null) {
    const pos = String(player.position || player.listedPosition || player.room || '').toUpperCase();
    if (/\bTE\b/.test(pos) && rec >= 25) return true;
    if (rec >= 35) return true;
  }
  const tackles = statNum(player, ['totalTackles']);
  if (tackles != null && tackles >= 50) return true;
  const sacks = statNum(player, ['sacks']);
  if (sacks != null && sacks >= 6) return true;
  const pds = statNum(player, ['passesDefended', 'passBreakups']);
  if (pds != null && pds >= 8) return true;
  const ints = statNum(player, ['interceptions']);
  if (ints != null && ints >= 3) return true;
  return false;
}

function isTrueFreshman(player) {
  const years = num(player?.yearsLeft);
  if (years != null && years >= 4) return true;
  const raw = String(
    player?.experience?.abbreviation ||
      player?.experience?.displayValue ||
      player?.experience ||
      player?.classYear ||
      player?.class ||
      ''
  ).toLowerCase();
  return /\bfresh|frosh|\bfr\b/.test(raw) && !/\bsoph|so\b|junior|jr\b|senior|sr\b/.test(raw);
}

/** Real rotation — not a 0-snap true freshman who might actually want out. */
function isGettingPlayingTime(player) {
  if (!player) return false;
  if (player.hasPpg === true) return true;
  if (isFeaturedStarter(player)) return true;
  const gp = statNum(player, ['gamesPlayed', 'games']);
  if (gp != null && gp >= 6) return true;
  const snaps = statNum(player, ['snaps', 'offenseSnaps', 'defenseSnaps']);
  if (snaps != null && snaps >= 150) return true;
  return false;
}

/**
 * Unannounced true freshman already playing at a Power 4 school.
 * Peer program, peer snaps, peer NIL — formula production is not a reason
 * they leave for Florida. G5/FCS stay hunt-eligible (NIL exception).
 */
function isPeerFreshmanStay(player) {
  if (!player || player.announcedPortal) return false;
  if (!isPowerFour(player) || !isTrueFreshman(player)) return false;
  return isGettingPlayingTime(player);
}

function stayKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function loadReturningStays(file = RETURNS_FILE) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(data && data.players) ? data.players : [];
  } catch {
    return [];
  }
}

let cachedReturns = null;
function returningStays() {
  if (!cachedReturns) cachedReturns = loadReturningStays();
  return cachedReturns;
}

function resetReturningStayCache() {
  cachedReturns = null;
}

function returningStayIndex(list = returningStays()) {
  const bySlug = new Map();
  for (const row of list || []) {
    const slug = stayKey(row && (row.slug || row.name));
    if (slug) bySlug.set(slug, row);
  }
  return bySlug;
}

/**
 * They announced a return / re-sign. Off the Call until they enter.
 */
function isAnnouncedReturn(player, list = returningStays()) {
  if (!player || player.announcedPortal) return false;
  if (player.announcedReturn === true) return true;
  const slug = stayKey(player.slug || player.name);
  if (!slug) return false;
  return returningStayIndex(list).has(slug);
}

function recordReturningStay(player, file = RETURNS_FILE) {
  if (!player || !player.name) return null;
  const slug = stayKey(player.slug || player.name);
  if (!slug) return null;
  const current = (() => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return { players: [] };
    }
  })();
  const players = Array.isArray(current.players) ? current.players : [];
  const nextRow = {
    slug,
    name: String(player.name).trim(),
    school: String(player.school || player.fromSchool || '').trim() || null,
    room: player.room || null,
    announcedAt: player.announcedAt || player.announcedAtDate || null,
    source: player.source || player.handle || null,
    sourceUrl: player.sourceUrl || null,
    note: player.note || player.text || null,
  };
  const idx = players.findIndex((row) => stayKey(row && (row.slug || row.name)) === slug);
  if (idx >= 0) players[idx] = { ...players[idx], ...nextRow };
  else players.push(nextRow);
  const payload = {
    ...current,
    updatedAt: new Date().toISOString(),
    players,
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`);
  resetReturningStayCache();
  return nextRow;
}

/**
 * Unannounced AP 1–10 stay put. Unannounced P4 featured starters at
 * AP 11–25 stay put. Unannounced P4 true freshmen already playing stay put.
 * Announced return / re-sign stay put. G5/FCS never lock on rank —
 * that is the NIL exception. A later portal enter unlocks.
 */
function isLockedStay(player, list = ranks()) {
  if (!player) return false;
  if (player.announcedPortal) return false;
  if (isAnnouncedReturn(player)) return true;
  if (isPeerFreshmanStay(player)) return true;
  const rank = apRankForSchool(fromSchoolOf(player), list);
  if (rank == null) return false;
  if (rank <= 10) return true;
  if (rank <= 25 && isPowerFour(player) && isFeaturedStarter(player)) return true;
  return false;
}

/**
 * Stay tax for ranked-but-not-locked schools.
 * 11–15: 14. 16–25: 8. Announced portal: 0.
 */
function stayTax(player, list = ranks()) {
  if (!player || player.announcedPortal) return 0;
  const rank = apRankForSchool(fromSchoolOf(player), list);
  if (rank == null) return 0;
  if (rank <= 10) return 24;
  if (rank <= 15) return 14;
  if (rank <= 25) return 8;
  return 0;
}

module.exports = {
  RANKS_FILE,
  RETURNS_FILE,
  schoolKey,
  loadApRanks,
  resetApRankCache,
  apRankForSchool,
  isPowerFour,
  isFeaturedStarter,
  isTrueFreshman,
  isGettingPlayingTime,
  isPeerFreshmanStay,
  isAnnouncedReturn,
  recordReturningStay,
  resetReturningStayCache,
  loadReturningStays,
  isLockedStay,
  stayTax,
};
