/**
 * Editorial verified UF commits — minimum slugs restored after On3 ingest demotion.
 * Hub commit lists use official On3 board sync + enrolled/signed rows only.
 * On3 snapshot commits are also treated as authoritative and must never be demoted.
 */
const fs = require('fs');
const path = require('path');
const { slugify } = require('./slug');
const { schoolIsCollegePledge } = require('./recruiting-placeholder-school');

const HUB_CLASS_YEARS = new Set([2027, 2028, 2029]);

/** Locked verified UF commit slugs by class year */
const VERIFIED_UF_COMMITS_BY_YEAR = {
  2027: new Set([
    'tre-geathers',
    'jaydee-lane',
    'ellis-mcgaskin',
    'aaron-mcwilliams',
    'kamauri-whitfield',
    'raheem-floyd',
    'maxwell-hiller',
    'easton-royal',
    'kailib-dillard',
    'zahmar-tookes',
    'moreno-fisher',
    'terrance-grant',
  ]),
  2028: new Set([
    'armani-strong',
    'cyion-smith',
    'samuel-bailey',
  ]),
  2029: new Set(),
};

/** Cached On3 snapshot commit keys by class year: slug + on3:<id> */
let _snapshotCommitKeysByYear = null;

function loadSnapshotCommitKeysByYear() {
  if (_snapshotCommitKeysByYear) return _snapshotCommitKeysByYear;
  const map = new Map();
  try {
    const { loadOn3Snapshot } = require('./on3-snapshot-commits');
    const snapshot = loadOn3Snapshot();
    for (const [yearKey, bucket] of Object.entries(snapshot.years || {})) {
      const year = Number(yearKey);
      if (!Number.isFinite(year)) continue;
      const keys = new Set();
      for (const entry of Object.values(bucket?.commits || {})) {
        const slug = slugify(entry?.name || '').toLowerCase();
        if (slug) keys.add(slug);
        if (entry?.on3Id != null) keys.add(`on3:${String(entry.on3Id)}`);
      }
      map.set(year, keys);
    }
  } catch {
    /* snapshot optional at boot */
  }
  _snapshotCommitKeysByYear = map;
  return map;
}

/** True when player appears on the authoritative On3 UF commit board snapshot. */
function isOn3SnapshotUfCommit(player) {
  if (!player) return false;
  if (isOpenUfDecommitPlayer(player)) return false;
  const year = Number(player.classYear ?? player.class_year);
  if (!Number.isFinite(year)) return false;
  const keys = loadSnapshotCommitKeysByYear().get(year);
  if (!keys || keys.size === 0) return false;
  const slug = playerSlug(player);
  if (slug && keys.has(slug)) return true;
  if (player.on3Id != null && keys.has(`on3:${String(player.on3Id)}`)) return true;
  return false;
}

/** Test helper — clear snapshot key cache after mutating fixtures. */
function clearSnapshotCommitKeyCache() {
  _snapshotCommitKeysByYear = null;
}

const ALL_VERIFIED_UF_COMMITS = new Set(
  Object.values(VERIFIED_UF_COMMITS_BY_YEAR).flatMap((set) => [...set])
);

function playerSlug(player) {
  return String(player?.slug || slugify(player?.name) || '').toLowerCase();
}

function isHubClassYear(year) {
  const y = Number(year);
  return Number.isFinite(y) && HUB_CLASS_YEARS.has(y);
}

function isVerifiedUfCommitSlug(slug, classYear) {
  const s = String(slug || '').toLowerCase();
  const year = Number(classYear);
  if (!s || !Number.isFinite(year)) return false;
  const set = VERIFIED_UF_COMMITS_BY_YEAR[year];
  return !!set && set.has(s);
}

/** Canonical hub class year for a verified UF commit slug (any year). */
function verifiedClassYearForSlug(slug) {
  const s = String(slug || '').toLowerCase();
  if (!s) return null;
  for (const [year, set] of Object.entries(VERIFIED_UF_COMMITS_BY_YEAR)) {
    if (set.has(s)) return Number(year);
  }
  return null;
}

function isVerifiedUfCommitAnyYear(slug) {
  return verifiedClassYearForSlug(slug) != null;
}

function hubRowSlug(row) {
  return String(row?.slug || row?.id || '').toLowerCase();
}

/** Drop verified UF commits from chase / battle plates after they lock. */
function stripVerifiedUfCommitsFromRows(rows) {
  if (!Array.isArray(rows)) return rows;
  return rows.filter((row) => !isVerifiedUfCommitAnyYear(hubRowSlug(row)));
}

function stripVerifiedUfCommitsFromHubPayload(value) {
  if (!value || typeof value !== 'object') return { value, changed: false };
  let changed = false;
  const out = { ...value };
  for (const key of ['battleBoard', 'heatIndex', 'battles']) {
    if (!Array.isArray(out[key])) continue;
    const next = stripVerifiedUfCommitsFromRows(out[key]);
    if (next.length !== out[key].length) {
      out[key] = next;
      changed = true;
    }
  }
  return { value: out, changed };
}

/**
 * True when player is an editorially verified UF commit for a hub class year.
 * For non-hub years (e.g. enrolled 2026), callers should use raw commit flags instead.
 */
function isVerifiedHubCommit(player) {
  if (!player) return false;
  const year = Number(player.classYear ?? player.class_year);
  if (!isHubClassYear(year)) return true;
  return isVerifiedUfCommitSlug(playerSlug(player), year);
}

function looksLikeFloridaCommit(player) {
  if (!player) return false;
  const status = String(player.status || '').toLowerCase();
  const committedTo = String(player.committedTo || player.committed_to || '').trim();
  return (status === 'committed' || status === 'commit') && /^florida$/i.test(committedTo);
}

/** On3 empty status used to default to committed with no school (McMullen). */
function isHollowCommitted(player) {
  if (!player) return false;
  const status = String(player.status || '').toLowerCase();
  if (status !== 'committed' && status !== 'commit') return false;
  return !String(player.committedTo || player.committed_to || '').trim();
}

function applyHollowDemote(player) {
  const out = { ...player };
  out.status = 'uncommitted';
  out.committedTo = null;
  out.commitDate = null;
  out.verifiedCommit = false;
  if (out.category === 'recruit' || out.category === 'commit') out.category = 'target';
  if (out.lifecycle === 'commit') out.lifecycle = 'target';
  if (out.pipelineState === 'committed' || out.pipelineState === 'commit') out.pipelineState = 'target';
  return out;
}

/** Flip targets who committed elsewhere — preserve external school when demoting false UF commits.
 * Easton Royal flipped to Florida on 2026-10-11 and lives in VERIFIED_UF_COMMITS_BY_YEAR.
 */
const HUB_EXTERNAL_COMMIT_BY_SLUG = {
  'brysen-wright': 'Miami',
  'tranard-roberts': 'Alabama',
};

/** Open 2027 decommits — On3 team-page lag must not re-inflate the UF board. */
const OPEN_UF_DECOMMIT_SLUGS = new Set(['cain-van-norden']);
const OPEN_UF_DECOMMIT_ON3_IDS = new Set(['251040']);

function isOpenUfDecommitPlayer(player) {
  if (!player) return false;
  const slug = playerSlug(player);
  if (slug && OPEN_UF_DECOMMIT_SLUGS.has(slug)) return true;
  if (player.on3Id != null && OPEN_UF_DECOMMIT_ON3_IDS.has(String(player.on3Id))) return true;
  return false;
}

function applyOpenUfDecommit(player) {
  const out = { ...player };
  out.status = 'decommitted';
  out.committedTo = null;
  out.protected = false;
  out.verifiedCommit = false;
  if (out.on3Source === 'on3-board-sync') out.on3Source = 'charles_editorial';
  if (out.lifecycle === 'commit') out.lifecycle = 'target';
  if (out.pipelineState === 'committed' || out.pipelineState === 'commit') out.pipelineState = 'target';
  if (out.ufProbability === 100) out.ufProbability = null;
  return out;
}

function isHubExternalCommitFlipTarget(player) {
  const slug = playerSlug(player);
  return Object.prototype.hasOwnProperty.call(HUB_EXTERNAL_COMMIT_BY_SLUG, slug);
}

/** Demote unverified On3-style commits back to targets for hub classes. */
function demoteUnverifiedHubCommit(player) {
  if (!player) return player;
  if (isOpenUfDecommitPlayer(player)) return applyOpenUfDecommit(player);
  const year = Number(player.classYear ?? player.class_year);
  const slug = playerSlug(player);

  // Hollow committed (no school) is never a UF pledge. Restore verified
  // slugs; snap everyone else in a hub class back to uncommitted.
  if (isHollowCommitted(player) && isHubClassYear(year)) {
    if (isVerifiedUfCommitSlug(slug, year) || isOn3SnapshotUfCommit(player)) {
      return applyVerifiedHubCommit(player);
    }
    return applyHollowDemote(player);
  }

  if (!looksLikeFloridaCommit(player)) return player;
  if (!isHubClassYear(year)) return player;
  if (isHubExternalCommitFlipTarget(player)) {
    const out = { ...player };
    out.status = 'uncommitted';
    out.committedTo = HUB_EXTERNAL_COMMIT_BY_SLUG[slug] || null;
    out.commitDate = null;
    out.category = 'target';
    out.lifecycle = out.lifecycle === 'commit' ? 'target' : out.lifecycle;
    out.pipelineState = out.pipelineState === 'committed' || out.pipelineState === 'commit' ? 'target' : out.pipelineState;
    if (out.ufProbability == null) out.ufProbability = null;
    return out;
  }

  if (isVerifiedUfCommitSlug(slug, year)) return player;
  if (player.protected === true) return player;
  // Official On3 board snapshot is authoritative — do not wipe real commits.
  if (isOn3SnapshotUfCommit(player)) return player;

  const out = { ...player };
  out.status = 'uncommitted';
  out.committedTo = HUB_EXTERNAL_COMMIT_BY_SLUG[slug] || null;
  out.commitDate = null;
  out.category = 'target';
  out.lifecycle = out.lifecycle === 'commit' ? 'target' : out.lifecycle;
  out.pipelineState = out.pipelineState === 'committed' || out.pipelineState === 'commit' ? 'target' : out.pipelineState;
  if (out.ufProbability == null) out.ufProbability = null;
  return out;
}

function validateVerifiedCommits(players) {
  const errors = [];
  for (const p of players || []) {
    if (!looksLikeFloridaCommit(p)) continue;
    if (p.protected === true) continue;
    const year = Number(p.classYear ?? p.class_year);
    if (!isHubClassYear(year)) continue;
    const slug = playerSlug(p);
    if (!isVerifiedUfCommitSlug(slug, year)) {
      errors.push({
        slug,
        name: p.name,
        classYear: year,
        reason: 'unverified_florida_commit',
      });
    }
  }
  return errors;
}

function countVerifiedHubCommits(players, classYear) {
  const year = Number(classYear);
  const allowed = VERIFIED_UF_COMMITS_BY_YEAR[year];
  if (!allowed) return 0;
  let count = 0;
  for (const slug of allowed) {
    const p = (players || []).find((row) => playerSlug(row) === slug);
    if (p && looksLikeFloridaCommit(p)) count += 1;
  }
  return count;
}

const BUNDLE_PLAYERS_PATH = path.join(__dirname, '..', 'data', 'recruiting', 'players.json');

let _bundledVerified = null;
let _bundledVerifiedMtime = 0;

function loadBundledVerifiedPlayers() {
  try {
    const stat = fs.statSync(BUNDLE_PLAYERS_PATH);
    if (_bundledVerified && stat.mtimeMs === _bundledVerifiedMtime) return _bundledVerified;
    const players = JSON.parse(fs.readFileSync(BUNDLE_PLAYERS_PATH, 'utf8'));
    const map = new Map();
    for (const p of Array.isArray(players) ? players : []) {
      const slug = playerSlug(p);
      if (!slug || !ALL_VERIFIED_UF_COMMITS.has(slug)) continue;
      map.set(slug, p);
    }
    _bundledVerified = map;
    _bundledVerifiedMtime = stat.mtimeMs;
    return map;
  } catch {
    return _bundledVerified || new Map();
  }
}

/** Re-apply editorial commit status for verified allowlist slugs (sync, in-memory). */
function applyVerifiedHubCommit(player) {
  if (!player) return player;
  const slug = playerSlug(player);
  const verifiedYear = verifiedClassYearForSlug(slug);
  if (verifiedYear == null) return player;

  const bundled = loadBundledVerifiedPlayers().get(slug);
  const year = Number(player.classYear ?? player.class_year);
  const alreadyOk =
    looksLikeFloridaCommit(player) && Number(year) === verifiedYear && player.category === 'recruit';
  const out = alreadyOk ? { ...player } : { ...player };
  if (!alreadyOk) {
    out.classYear = verifiedYear;
    out.status = 'committed';
    out.committedTo = 'Florida';
    out.category = 'recruit';
    out.lifecycle = out.lifecycle === 'target' ? 'commit' : out.lifecycle || 'commit';
    if (out.pipelineState === 'target' || !out.pipelineState) out.pipelineState = 'committed';
  }
  if (bundled && looksLikeFloridaCommit(bundled)) {
    if (bundled.commitDate) out.commitDate = bundled.commitDate;
    if (bundled.skinny) out.skinny = bundled.skinny;
    if (bundled.profileNote) out.profileNote = bundled.profileNote;
    healHighSchoolFromBundle(out, bundled);
    out.protected = true;
    out.verifiedCommit = true;
  }
  return out;
}

function twoLetterState(value) {
  const s = String(value || '').trim();
  return /^[A-Za-z]{2}$/.test(s) ? s.toUpperCase() : null;
}

/** Durable rows sometimes stored the old college (Texas) as the high school. */
function healHighSchoolFromBundle(out, bundled) {
  const bundleSchool = String(bundled?.school || '').trim();
  if (!bundleSchool || schoolIsCollegePledge(bundleSchool)) return;
  const liveSchool = String(out.school || '').trim();
  if (liveSchool && !schoolIsCollegePledge(liveSchool)) return;
  out.school = bundleSchool;
  if (bundled.hometownCity) out.hometownCity = bundled.hometownCity;
  if (bundled.hometownState) out.hometownState = bundled.hometownState;
  const state = twoLetterState(bundled.state) || twoLetterState(bundled.hometownState);
  if (state) out.state = state;
}

function heightInchesFromHtWt(htWt) {
  const match = String(htWt || '').match(/(\d)\s*[-']\s*(\d{1,2})/);
  if (!match) return null;
  return parseInt(match[1], 10) * 12 + parseInt(match[2], 10);
}

function weightFromHtWt(htWt) {
  const match = String(htWt || '').match(/\/\s*(\d+)/);
  if (!match) return null;
  const weight = Number(match[1]);
  return Number.isFinite(weight) ? weight : null;
}

/**
 * FutureCast profile rows (camelCase) follow the verified Florida commit
 * when Postgres still has the old pledge.
 */
function overlayVerifiedFloridaProfile(player, recruiting) {
  if (!player || !recruiting) return player;
  const slug = String(player.slug || recruiting.slug || '').toLowerCase();
  const decommitted =
    isOpenUfDecommitPlayer(recruiting) ||
    isOpenUfDecommitPlayer({ slug }) ||
    String(recruiting.status || '').toLowerCase() === 'decommitted';
  if (decommitted) {
    return { ...player, committedTo: null };
  }
  if (!/^florida$/i.test(String(recruiting.committedTo || ''))) return player;
  if (recruiting.verifiedCommit !== true && !isVerifiedUfCommitAnyYear(slug)) return player;

  const out = { ...player, committedTo: 'Florida' };
  const hs = String(recruiting.highSchool || recruiting.school || '').trim();
  const currentHs = String(out.highSchool || '').trim();
  if (hs && !schoolIsCollegePledge(hs) && (!currentHs || schoolIsCollegePledge(currentHs))) {
    out.highSchool = hs;
  }
  const city = recruiting.hometownCity
    ? String(recruiting.hometownCity).split(',')[0].trim()
    : '';
  const currentHome = String(out.hometown || '').trim();
  if (
    city &&
    (!currentHome || /\bhigh school\b|\bhs\b/i.test(currentHome) || schoolIsCollegePledge(currentHome))
  ) {
    out.hometown = city;
  }
  const state = twoLetterState(recruiting.hometownState) || twoLetterState(recruiting.state);
  if (state && !twoLetterState(out.state)) out.state = state;
  if (recruiting.stars) out.stars = recruiting.stars;
  const rating = Number(recruiting.rating);
  const currentRating = Number(out.compositeRating);
  if (Number.isFinite(rating) && rating > 1 && (!Number.isFinite(currentRating) || currentRating <= 1)) {
    out.compositeRating = rating;
  }
  if (recruiting.natlRank) out.rankingNational = recruiting.natlRank;
  if (recruiting.posRank) out.rankingPosition = recruiting.posRank;
  if (recruiting.stateRank) out.rankingState = recruiting.stateRank;
  const height = heightInchesFromHtWt(recruiting.htWt);
  const weight = weightFromHtWt(recruiting.htWt);
  if (height) out.height = height;
  if (weight) out.weight = weight;
  return out;
}

/** Persist verified UF commits after ingest demotions or snapshot drift. */
async function restoreVerifiedHubCommitsInStore() {
  const store = require('./recruiting-store');
  const all = await store.getAllPlayers();
  let restored = 0;
  for (const p of all) {
    const next = applyVerifiedHubCommit(p);
    if (
      next.status === p.status &&
      next.committedTo === p.committedTo &&
      next.category === p.category &&
      Number(next.classYear) === Number(p.classYear) &&
      next.commitDate === p.commitDate &&
      next.school === p.school &&
      next.hometownState === p.hometownState
    ) {
      continue;
    }
    await store.upsertPlayer({
      ...next,
      updatedAt: new Date().toISOString(),
    });
    restored += 1;
  }
  return restored;
}

module.exports = {
  HUB_CLASS_YEARS,
  VERIFIED_UF_COMMITS_BY_YEAR,
  ALL_VERIFIED_UF_COMMITS,
  isHubClassYear,
  isVerifiedUfCommitSlug,
  verifiedClassYearForSlug,
  isVerifiedUfCommitAnyYear,
  stripVerifiedUfCommitsFromRows,
  stripVerifiedUfCommitsFromHubPayload,
  isVerifiedHubCommit,
  looksLikeFloridaCommit,
  isHollowCommitted,
  isHubExternalCommitFlipTarget,
  isOpenUfDecommitPlayer,
  applyOpenUfDecommit,
  OPEN_UF_DECOMMIT_SLUGS,
  HUB_EXTERNAL_COMMIT_BY_SLUG,
  isOn3SnapshotUfCommit,
  clearSnapshotCommitKeyCache,
  demoteUnverifiedHubCommit,
  applyVerifiedHubCommit,
  overlayBundledVerifiedCommit: applyVerifiedHubCommit,
  overlayVerifiedFloridaProfile,
  loadBundledVerifiedPlayers,
  restoreVerifiedHubCommitsInStore,
  validateVerifiedCommits,
  countVerifiedHubCommits,
};
