/**
 * Likelihood a player actually leaves for Florida.
 * AP top-10 looking-good schools do not portal their starters to UF
 * unless they already stamped entering. Top-25 still get a stay tax.
 * Ranks are scoring input only — do not paint them on the fan board.
 */
const fs = require('fs');
const path = require('path');

const RANKS_FILE = path.join(__dirname, '..', 'data', 'portal', 'winter-2027-ap-ranks.json');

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

/** Unannounced names at AP 1–10 schools are staying put. */
function isLockedStay(player, list = ranks()) {
  if (!player) return false;
  if (player.announcedPortal) return false;
  const rank = apRankForSchool(fromSchoolOf(player), list);
  return rank != null && rank <= 10;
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
  schoolKey,
  loadApRanks,
  resetApRankCache,
  apRankForSchool,
  isLockedStay,
  stayTax,
};
