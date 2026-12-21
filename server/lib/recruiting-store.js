const fs = require('fs');
const path = require('path');
const { slugify, nameFromSlug } = require('./slug');
const { buildOn3ProfileUrl } = require('./on3-urls');
const { commitFingerprint, intelFingerprint } = require('./commit-fingerprint');
const { isVisitEventType } = require('./gv-classification');
const { normalizePlayerGeo } = require('./recruiting-geo-normalize');

const {
  resolveRecruitingDataDir,
  migrateRecruitingBundleIfNeeded,
} = require('./recruiting-data-dir');
const { sanitizeRpmPct } = require('./uf-probability-utils');

const DATA_DIR = resolveRecruitingDataDir();
migrateRecruitingBundleIfNeeded(DATA_DIR);
const PLAYERS_PATH = path.join(DATA_DIR, 'players.json');
const EVENTS_PATH = path.join(DATA_DIR, 'events.json');
const RANKINGS_PATH = path.join(DATA_DIR, 'rankings.json');

let supabase = null;
let supabaseFallbackReason = null;

function isSupabaseUnavailableError(error) {
  if (!error) return false;
  const msg = String(error.message || error.details || error.hint || error).toLowerCase();
  const code = String(error.code || '');
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('schema cache') ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

function disableSupabase(reason) {
  if (supabase === false) return;
  supabaseFallbackReason = reason || 'unavailable';
  supabase = false;
  console.warn('[recruiting] Supabase unavailable — using local JSON store:', supabaseFallbackReason);
}

function initSupabase() {
  if (supabase !== null) return supabase;
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_KEY;
  const key = serviceKey || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    supabase = false;
    return false;
  }
  if (process.env.NODE_ENV === 'production' && !serviceKey && process.env.SUPABASE_ANON_KEY) {
    console.warn(
      '[recruiting] SUPABASE_ANON_KEY without SUPABASE_SERVICE_KEY in production — use service key; enable RLS (migrations/022).'
    );
  }
  try {
    const { createClient } = require('@supabase/supabase-js');
    supabase = createClient(url, key);
    return supabase;
  } catch (e) {
    console.warn('[recruiting] Supabase client unavailable, using local JSON store');
    supabase = false;
    return false;
  }
}

function getStoreInfo() {
  const sb = initSupabase();
  const hasDb = !!(process.env.DATABASE_URL && String(process.env.DATABASE_URL).trim());
  return {
    mode: sb ? 'supabase' : 'json',
    supabaseFallbackReason,
    /** Recruiting players/events — Supabase `players` table or local JSON. */
    supabaseConfigured: !!(process.env.SUPABASE_URL && (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY)),
    /** FutureCast predictions/movement — Postgres via DATABASE_URL (separate from recruiting store). */
    futurecastDbConfigured: hasDb,
    paths: sb
      ? null
      : {
          players: PLAYERS_PATH,
          events: EVENTS_PATH,
          rankings: RANKINGS_PATH
        }
  };
}

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    return fallback;
  }
}

function writeJson(filePath, data) {
  ensureDataDir();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function nowIso() {
  return new Date().toISOString();
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUuid(value) {
  return UUID_RE.test(String(value || '').trim());
}

function isTestPlayer(p) {
  const slug = String(p.slug || '').toLowerCase();
  const name = String(p.name || '').toLowerCase();
  return slug === 'test-recruit' || name === 'test recruit';
}

const { isBlockedRecruit: isBlockedPlayer } = require('./recruiting-blocked-players');

function isHubCommittedStatus(p) {
  if (!p) return false;
  return String(p.status || '').toLowerCase() === 'committed';
}

function isHubFloridaCommitStatus(p) {
  if (!p) return false;
  const status = String(p.status || '').toLowerCase();
  const committedTo = String(p.committedTo || p.committed_to || '').trim();
  return (
    ['committed', 'commit', 'signed', 'enrolled'].includes(status) &&
    /^florida$/i.test(committedTo)
  );
}

function isFloridaCommit(p) {
  if (!p) return false;
  if (p.protected === true) return isHubFloridaCommitStatus(p);
  return isHubCommittedStatus(p);
}

function hubNatlRank(player) {
  const n = Number.parseInt(String(player?.natlRank ?? player?.natl ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : 9999;
}

function sortHubCommits(players) {
  return players.slice().sort((a, b) => hubNatlRank(a) - hubNatlRank(b));
}

function isOfficialRecruitingCommit(p, classYear) {
  if (p.on3Source === 'on3-board-sync' || p.on3Source === 'on3-portal-sync') return true;
  if (p.protected === true) return true;
  const { isVerifiedUfCommitSlug, isOn3SnapshotUfCommit } = require('./recruiting-verified-commits');
  // On3 snapshot board rows are authoritative — never demote past/current-year signees.
  if (isOn3SnapshotUfCommit(p)) return true;
  const slug = String(p.slug || '').toLowerCase();
  if (isVerifiedUfCommitSlug(slug, classYear)) return true;
  const src = String(p.on3Source || p.on3_source || '');
  if (/on3\.com.*\/commits\//i.test(src)) return true;

  const year = Number(classYear);
  const calendarYear = new Date().getFullYear();
  if (Number.isFinite(year) && year <= calendarYear) return false;

  return false;
}

function isHubUfCommitPlayer(p, classYear) {
  if (!isHubFloridaCommitStatus(p)) return false;
  const { isHubExternalCommitFlipTarget, isOpenUfDecommitPlayer } = require('./recruiting-verified-commits');
  if (isHubExternalCommitFlipTarget(p)) return false;
  if (isOpenUfDecommitPlayer(p)) return false;

  const year = Number(classYear);
  return isOfficialRecruitingCommit(p, year);
}

function filterHubCommitPlayers(players, classYear) {
  const year = parseInt(classYear, 10);
  return sortHubCommits(
    (players || []).filter(
      (p) =>
        !isTestPlayer(p) &&
        !isBlockedPlayer(p) &&
        Number(p.classYear) === year &&
        isHubUfCommitPlayer(p, year)
    )
  );
}

function isHubHsCommitPlayer(p) {
  return String(p?.category || 'recruit').toLowerCase() !== 'portal';
}

function filterHubHsCommitPlayers(players) {
  return (players || []).filter(isHubHsCommitPlayer);
}

function filterSnapshotAuthoritativeCommits(players, snapshotCommits, classYear) {
  if (!snapshotCommits?.length) return players;
  const year = parseInt(classYear, 10);
  const snapshotSlugs = new Set(
    snapshotCommits.map((p) => String(p.slug || '').toLowerCase()).filter(Boolean)
  );
  const snapshotOn3Ids = new Set(
    snapshotCommits.map((p) => (p.on3Id ? String(p.on3Id) : null)).filter(Boolean)
  );
  const { isVerifiedUfCommitSlug } = require('./recruiting-verified-commits');
  return (players || []).filter((p) => {
    const slug = String(p.slug || '').toLowerCase();
    if (snapshotSlugs.has(slug)) return true;
    if (p.on3Id && snapshotOn3Ids.has(String(p.on3Id))) return true;
    // Live On3 board sync may add a signee before the bundled snapshot refreshes.
    // Do NOT allow bare protected:true — that re-inflated home "N commits" past the card list.
    if (p.on3Source === 'on3-board-sync' || p.on3Source === 'on3-portal-sync') return true;
    if (isVerifiedUfCommitSlug(slug, year)) return true;
    return false;
  });
}

async function queryHubCommitsFromSupabase(classYear) {
  const year = parseInt(classYear, 10);
  const sb = initSupabase();
  if (!sb) return null;

  const { data, error } = await sb
    .from('players')
    .select('*')
    .eq('class_year', year)
    .ilike('committed_to', 'florida')
    .in('status', ['committed', 'commit', 'signed', 'enrolled'])
    .order('natl_rank', { ascending: true, nullsFirst: false });

  if (error) {
    if (isSupabaseUnavailableError(error)) {
      disableSupabase(error.message);
      return null;
    }
    throw error;
  }

  return filterHubCommitPlayers((data || []).map(rowToPlayer), year);
}

async function queryHubCommitsFromDatabase(classYear) {
  const url = process.env.DATABASE_URL && String(process.env.DATABASE_URL).trim();
  if (!url || initSupabase()) return null;

  const year = parseInt(classYear, 10);
  const { Client } = require('pg');
  const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  try {
    await client.connect();
    const { rows } = await client.query(
      `SELECT *
       FROM players
       WHERE class_year = $1
         AND lower(committed_to) = 'florida'
         AND lower(status) IN ('committed', 'commit', 'signed', 'enrolled')
       ORDER BY natl_rank NULLS LAST`,
      [year]
    );
    return filterHubCommitPlayers(rows.map(rowToPlayer), year);
  } finally {
    await client.end().catch(() => {});
  }
}

/** Hub commit list — UF commits for a class year (Supabase/Postgres query, JSON fallback). */
async function getHubCommits(classYear) {
  const year = parseInt(classYear, 10);
  if (!Number.isFinite(year)) return [];

  const { getSnapshotHubCommits, mergeCommitPlayerLists } = require('./on3-snapshot-commits');

  const snapshotCommits = getSnapshotHubCommits(year);

  let fromStore = null;
  const fromSupabase = await queryHubCommitsFromSupabase(year);
  if (fromSupabase) fromStore = fromSupabase;
  if (!fromStore) {
    const fromDatabase = await queryHubCommitsFromDatabase(year);
    if (fromDatabase) fromStore = fromDatabase;
  }
  if (!fromStore) {
    const players = await getAllPlayers();
    fromStore = filterHubCommitPlayers(players, year);
  }

  const merged = mergeCommitPlayerLists(snapshotCommits, fromStore);
  let filtered = filterHubCommitPlayers(merged, year);
  filtered = filterSnapshotAuthoritativeCommits(filtered, snapshotCommits, year);
  filtered = overlayJsonIntelFields(filtered);
  return filtered;
}

/** Merge JSON store fields when Supabase rows lag behind allowlist ingest. */
function overlayJsonIntelFields(players) {
  let local;
  try {
    local = readJson(PLAYERS_PATH, []);
  } catch {
    return players;
  }
  const { isGenericBeatArticle } = require('./recruiting-intel-quality');
  const bySlug = new Map(local.map((p) => [p.slug, p]));
  return (players || []).map((p) => {
    const src = bySlug.get(p.slug);
    if (!src) return p;
    const patch = {};
    const playerName = p.name || src.name || p.slug;
    if (src.nilValue != null && p.nilValue == null) {
      patch.nilValue = Number(src.nilValue);
      patch.nilEstimate = Number(src.nilEstimate ?? src.nilValue);
      patch.nilSource = src.nilSource || 'on3-profile';
    }
    if (src.headliner === true && !p.headliner) patch.headliner = true;
    const localStars = Number(src.stars) || Number(src.consensusStars) || 0;
    const rowStars = Number(p.stars) || Number(p.consensusStars) || 0;
    if (localStars > rowStars) {
      patch.stars = localStars;
      if (src.consensusStars != null) patch.consensusStars = src.consensusStars;
    }
    // players.json is the On3 sync source of truth for hub class cards. Supabase
    // rows often lag and were winning pos/state/rating (e.g. Pearl #19/#11 vs #17/#12).
    // Always prefer JSON ranks/rating when present — not "better" numeric rank
    // (state/pos can move worse and still be the live Industry Consensus).
    if (src.natlRank != null && src.natlRank !== '') {
      patch.natlRank = src.natlRank;
      patch.natl = src.natlRank;
    }
    if (src.posRank != null && src.posRank !== '') {
      patch.posRank = src.posRank;
    }
    if (src.stateRank != null && src.stateRank !== '') {
      patch.stateRank = src.stateRank;
    }
    if (src.rating != null && Number.isFinite(Number(src.rating))) {
      patch.rating = Number(src.rating);
    }
    if (src.displayRating != null && Number.isFinite(Number(src.displayRating))) {
      patch.displayRating = Number(src.displayRating);
    }
    if (src.skinny && String(src.skinny).trim()) patch.skinny = src.skinny;
    const localNote = String(src.profileNote || '').trim();
    const remoteNote = String(p.profileNote || '').trim();
    if (localNote) {
      const localOk = !isGenericBeatArticle(localNote, playerName);
      const remoteOk = remoteNote && !isGenericBeatArticle(remoteNote, playerName);
      if (!remoteNote || (localOk && !remoteOk) || (localOk && localNote.length > remoteNote.length)) {
        patch.profileNote = localNote;
      }
    }
    if (src.evaluationSummary && String(src.evaluationSummary).trim()) {
      patch.evaluationSummary = src.evaluationSummary;
    }
    if (src.htWt && String(src.htWt).trim() && !String(p.htWt || '').trim()) {
      patch.htWt = src.htWt;
    }
    if (src.height && !p.height) patch.height = src.height;
    if (src.weight != null && p.weight == null) patch.weight = src.weight;
    const localPos = String(src.pos || src.position || '')
      .trim()
      .toUpperCase();
    if (localPos && !isWeakStorePos(localPos) && isWeakStorePos(p.pos || p.position)) {
      patch.pos = localPos;
      patch.position = localPos;
    }
    if (src.on3ProfileUrl && !p.on3ProfileUrl) patch.on3ProfileUrl = src.on3ProfileUrl;
    if (src.on3Slug && !p.on3Slug) patch.on3Slug = src.on3Slug;
    if (src.commitDate && !p.commitDate) patch.commitDate = src.commitDate;
    return Object.keys(patch).length ? { ...p, ...patch } : p;
  });
}

/** HS signing-class commits only — excludes portal signees (portal has its own board). */
async function getHubHsCommits(classYear) {
  return filterHubHsCommitPlayers(await getHubCommits(classYear));
}

/** Florida portal commits for a class year — land on recruiting cards with a Transfer stamp. */
async function getHubPortalCommits(classYear) {
  return (await getHubCommits(classYear)).filter((p) => !isHubHsCommitPlayer(p));
}

function isCommittedAnywhere(p) {
  if (!p) return false;
  const status = String(p.status || '').toLowerCase();
  if (['committed', 'enrolled', 'signed'].includes(status)) return true;
  const committedTo = String(p.committedTo || p.committed_to || '').trim();
  return !!committedTo;
}

function normalizeClassYear(raw) {
  const y = raw?.classYear ?? raw?.class_year;
  if (y == null || y === '') return null;
  const n = parseInt(String(y), 10);
  return Number.isFinite(n) ? n : null;
}

function normalizePlayer(raw) {
  const slug = raw.slug || slugify(raw.name);
  let displayName = String(raw.name || '')
    .replace(/\s*\(\s*change[\s_-]+of[^)]*\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!displayName || /^change[\s_-]+of\b/i.test(displayName)) {
    displayName = nameFromSlug(slug) || slug;
  }
  const committedTo = raw.committedTo ?? raw.committed_to ?? null;
  const statusRaw = raw.status ?? (isFloridaCommit({ status: 'committed', committedTo }) ? 'committed' : null);
  let status = statusRaw;
  if (String(status || '').toLowerCase() === 'commit') status = 'committed';
  let category = raw.category ?? null;
  if (!category) {
    category = isFloridaCommit({ status: status || 'committed', committedTo: committedTo || 'Florida' })
      ? 'recruit'
      : 'target';
  }
  const player = {
    id: raw.id || slug,
    slug,
    name: displayName,
    pos: raw.pos,
    classYear: normalizeClassYear(raw),
    school: raw.school || '',
    htWt: raw.htWt || raw.ht_wt || '',
    stars:
      raw.stars != null && raw.stars !== ''
        ? Number(raw.stars)
        : raw.consensusStars != null && raw.consensusStars !== ''
          ? Number(raw.consensusStars)
          : null,
    rating: raw.rating != null ? Number(raw.rating) : null,
    ratingOverride: raw.ratingOverride != null ? Number(raw.ratingOverride) : null,
    vaultGrade: raw.vaultGrade != null ? Number(raw.vaultGrade) : raw.ratingOverride != null ? Number(raw.ratingOverride) : null,
    vaultGradeUpdatedAt: raw.vaultGradeUpdatedAt || raw.vault_grade_updated_at || null,
    natlRank: raw.natlRank || raw.natl_rank || raw.natl || null,
    posRank: raw.posRank || raw.pos_rank || null,
    stateRank: raw.stateRank || raw.state_rank || raw.stRk || null,
    inState: !!(raw.inState ?? raw.in_state),
    category,
    status: status || (isFloridaCommit({ status: 'committed', committedTo }) ? 'committed' : 'uncommitted'),
    committedTo: isFloridaCommit({ status: status || 'uncommitted', committedTo })
      ? committedTo || 'Florida'
      : committedTo,
    fromSchool: raw.fromSchool || raw.from_school || null,
    commitDate: raw.commitDate || raw.commit_date || raw.date || null,
    skinny: raw.skinny || raw.note || '',
    profileNote: raw.profileNote || raw.profile_note || '',
    on3Id: raw.on3Id || raw.on3_id || null,
    on3Slug: raw.on3Slug || raw.on3_slug || null,
    on3ProfileUrl: raw.on3ProfileUrl || raw.on3_profile_url || null,
    on3Source: raw.on3Source || raw.on3_source || null,
    // Closing Class / live UF board membership — must survive normalize/upsert.
    boardSource: raw.boardSource || raw.board_source || null,
    protected: raw.protected === true || raw.protected === 'true',
    // Verified elsewhere-commits must survive board sync (e.g. Cole → Georgia).
    verifiedCommit: raw.verifiedCommit === true || raw.verified_commit === true || raw.verifiedCommit === 'true',
    rivalsLastPrediction: raw.rivalsLastPrediction || raw.rivals_last_prediction || null,
    rivalsAnalyst: raw.rivalsAnalyst || raw.rivals_analyst || null,
    rivalsConfidence: raw.rivalsConfidence != null ? Number(raw.rivalsConfidence) : raw.rivals_confidence != null ? Number(raw.rivals_confidence) : null,
    rivalsArticleUrl: raw.rivalsArticleUrl || raw.rivals_article_url || null,
    ufOvStatus: raw.ufOvStatus || raw.uf_ov_status || null,
    ufOvCancelledAt: raw.ufOvCancelledAt || raw.uf_ov_cancelled_at || null,
    nextVisitSchool: raw.nextVisitSchool || raw.next_visit_school || null,
    visitStart: raw.visitStart || raw.visit_start || null,
    visitEnd: raw.visitEnd || raw.visit_end || null,
    starsDisplay: raw.starsDisplay || raw.stars_display || null,
    headliner: !!(raw.headliner ?? raw.is_headliner ?? raw.isUFtarget),
    ufProbability: raw.ufProbability != null ? Number(raw.ufProbability) : raw.uf_probability != null ? Number(raw.uf_probability) : null,
    fitScore: raw.fitScore != null ? Number(raw.fitScore) : raw.fit_score != null ? Number(raw.fit_score) : null,
    staff_lead_id: raw.staff_lead_id || raw.staffLeadId || null,
    secondary_recruiter_id: raw.secondary_recruiter_id || raw.secondaryRecruiterId || null,
    hometownCity: raw.hometownCity || raw.hometown_city || null,
    hometownState: raw.hometownState || raw.hometown_state || raw.state || null,
    stateFips: raw.stateFips || raw.state_fips || null,
    pinLat: raw.pinLat != null ? Number(raw.pinLat) : raw.lat != null ? Number(raw.lat) : null,
    pinLng: raw.pinLng != null ? Number(raw.pinLng) : raw.lng != null ? Number(raw.lng) : null,
    nilValue:
      raw.nilValue != null && Number.isFinite(Number(raw.nilValue)) ? Number(raw.nilValue) : null,
    nilEstimate:
      raw.nilEstimate != null && Number.isFinite(Number(raw.nilEstimate))
        ? Number(raw.nilEstimate)
        : raw.nilValue != null && Number.isFinite(Number(raw.nilValue))
          ? Number(raw.nilValue)
          : null,
    nilSource: raw.nilSource || raw.nil_source || null,
    competitors: Array.isArray(raw.competitors) ? raw.competitors : [],
    // Chase / Detectives / desk-intel need offer + On3 team signals — never drop them.
    offers: Array.isArray(raw.offers) ? raw.offers : Array.isArray(raw.offerList) ? raw.offerList : undefined,
    offerList: Array.isArray(raw.offerList) ? raw.offerList : Array.isArray(raw.offers) ? raw.offers : undefined,
    visits: Array.isArray(raw.visits)
      ? require('./recruiting-visit-scrub').scrubPlayerVisits(slug, raw.visits)
      : undefined,
    on3TopTeams: Array.isArray(raw.on3TopTeams) ? raw.on3TopTeams : Array.isArray(raw.topTeams) ? raw.topTeams : undefined,
    topTeams: Array.isArray(raw.topTeams) ? raw.topTeams : Array.isArray(raw.on3TopTeams) ? raw.on3TopTeams : undefined,
    height: raw.height || null,
    weight: raw.weight != null ? Number(raw.weight) : null,
    ufRpmPct: (() => {
      const rpm = sanitizeRpmPct(raw.ufRpmPct ?? raw.uf_rpm_pct);
      if (rpm == null || rpm < 85) return rpm;
      const comps = Array.isArray(raw.competitors)
        ? raw.competitors
        : Array.isArray(raw.competingSchools)
          ? raw.competingSchools
          : [];
      const real = comps.filter((c) => Number(c?.pct || c?.score || 0) >= 5);
      if (!real.length) return rpm;
      const top = [...real].sort(
        (a, b) => Number(b.pct || b.score || 0) - Number(a.pct || a.score || 0)
      )[0];
      const topName = String(top?.school || top?.name || '');
      if (/florida/i.test(topName)) return rpm;
      const florida = real.find((c) => /florida/i.test(String(c.school || c.name || '')));
      const floridaPct = Number(florida?.pct || florida?.score || 0);
      // Zaiden Jernigan class: Miss State ~20% field vs Florida RPM 100 poison.
      if (floridaPct + 40 < rpm) return null;
      return rpm;
    })(),
    updatedAt: raw.updatedAt || raw.updated_at || nowIso()
  };
  if (!player.offers) delete player.offers;
  if (!player.offerList) delete player.offerList;
  if (!player.visits) delete player.visits;
  if (!player.on3TopTeams) delete player.on3TopTeams;
  if (!player.topTeams) delete player.topTeams;
  if (!player.height) delete player.height;
  if (player.weight == null || !Number.isFinite(player.weight)) delete player.weight;
  const geoPatch = normalizePlayerGeo({ ...raw, ...player });
  Object.assign(player, geoPatch);
  require('./recruiting-visit-scrub').scrubPlayerSchoolFields(player);
  try {
    const { demoteUnverifiedHubCommit } = require('./recruiting-verified-commits');
    const demoted = demoteUnverifiedHubCommit(player);
    if (demoted && demoted !== player) Object.assign(player, demoted);
  } catch {
    /* optional */
  }
  if (player.ratingOverride != null && player.ratingOverride !== '') {
    player.displayRating = Number(player.ratingOverride);
    player.ratingIsOverride = true;
  } else if (player.vaultGrade != null && player.vaultGrade !== '') {
    player.displayRating = Number(player.vaultGrade);
    player.ratingIsOverride = true;
  } else {
    player.displayRating = player.rating != null ? Number(player.rating) : null;
    player.ratingIsOverride = false;
  }
  return player;
}

function playerToRow(p) {
  const row = {
    slug: p.slug,
    name: p.name,
    pos: p.pos,
    class_year: p.classYear,
    school: p.school,
    ht_wt: p.htWt,
    stars: p.stars,
    rating: p.rating,
    natl_rank: p.natlRank,
    pos_rank: p.posRank,
    state_rank: p.stateRank,
    in_state: p.inState,
    category: p.category,
    status: p.status,
    committed_to: p.committedTo,
    from_school: p.fromSchool,
    commit_date: p.commitDate,
    skinny: p.skinny,
    profile_note: p.profileNote,
    on3_id: p.on3Id,
    // Persist official-board flags (columns added 2026-07-11).
    ...(p.on3Source != null ? { on3_source: p.on3Source } : {}),
    ...(p.on3Slug != null ? { on3_slug: p.on3Slug } : {}),
    ...(p.on3ProfileUrl != null ? { on3_profile_url: p.on3ProfileUrl } : {}),
    ...(p.boardSource != null ? { board_source: p.boardSource } : {}),
    ...(p.protected === true ? { protected: true } : {}),
    stars_display: p.starsDisplay,
    updated_at: p.updatedAt
  };
  if (isValidUuid(p.id)) row.id = p.id;
  return row;
}

async function resolveSupabasePlayerUuid(playerSlug, playerId) {
  if (isValidUuid(playerId)) return playerId;
  const slug = String(playerSlug || '').trim();
  if (!slug) return null;
  const sb = initSupabase();
  if (!sb) return null;
  const { data, error } = await sb.from('players').select('id').eq('slug', slug).maybeSingle();
  if (error) {
    if (isSupabaseUnavailableError(error)) {
      disableSupabase(error.message);
      return null;
    }
    throw error;
  }
  return isValidUuid(data?.id) ? data.id : null;
}

function rowToPlayer(row) {
  if (!row) return null;
  return normalizePlayer({
    id: row.id,
    slug: row.slug,
    name: row.name,
    pos: row.pos,
    class_year: row.class_year,
    school: row.school,
    ht_wt: row.ht_wt,
    stars: row.stars,
    rating: row.rating,
    natl_rank: row.natl_rank,
    pos_rank: row.pos_rank,
    state_rank: row.state_rank,
    in_state: row.in_state,
    category: row.category,
    status: row.status,
    committed_to: row.committed_to,
    from_school: row.from_school,
    commit_date: row.commit_date,
    skinny: row.skinny,
    profile_note: row.profile_note,
    on3_id: row.on3_id,
    on3_slug: row.on3_slug,
    on3_profile_url: row.on3_profile_url,
    on3_source: row.on3_source,
    board_source: row.board_source,
    protected: row.protected,
    stars_display: row.stars_display,
    updated_at: row.updated_at,
    competitors: row.competitors,
    uf_probability: row.uf_probability,
    uf_rpm_pct: row.uf_rpm_pct
  });
}

function isWeakStorePos(pos) {
  const p = String(pos || '')
    .trim()
    .toUpperCase();
  return !p || p === 'ATH' || p === 'TBD' || p === 'N/A' || p === 'NA' || p === 'UNKNOWN';
}

/** Merge On3 board fields from local JSON when Supabase row is sparse. */
function enrichPlayerFromLocalJson(player, slug) {
  if (!player || !slug) return player;
  const local = readJson(PLAYERS_PATH, []).find((x) => x.slug === slug);
  if (!local) return player;
  const patch = {};
  if (!player.competitors?.length && Array.isArray(local.competitors) && local.competitors.length) {
    patch.competitors = local.competitors;
  }
  if (!player.hometownState && !player.state && (local.hometownState || local.state)) {
    patch.hometownState = local.hometownState || local.state;
    patch.state = local.state || local.hometownState;
  }
  if (
    (player.ufProbability == null || player.ufProbability <= 0) &&
    local.ufProbability != null &&
    Number(local.ufProbability) > 0
  ) {
    patch.ufProbability = Number(local.ufProbability);
  }
  if (
    (player.ufRpmPct == null || player.ufRpmPct <= 0) &&
    local.ufRpmPct != null &&
    Number(local.ufRpmPct) > 0
  ) {
    patch.ufRpmPct = Number(local.ufRpmPct);
  }
  if (local.htWt && String(local.htWt).trim() && !String(player.htWt || '').trim()) {
    patch.htWt = local.htWt;
  }
  if (local.height && !player.height) patch.height = local.height;
  if (local.weight != null && player.weight == null) patch.weight = local.weight;
  if (local.skinny && String(local.skinny).trim() && !String(player.skinny || '').trim()) {
    patch.skinny = local.skinny;
  }
  if (local.profileNote && String(local.profileNote).trim() && !String(player.profileNote || '').trim()) {
    patch.profileNote = local.profileNote;
  }
  const localPos = String(local.pos || local.position || '')
    .trim()
    .toUpperCase();
  if (localPos && !isWeakStorePos(localPos) && isWeakStorePos(player.pos || player.position)) {
    patch.pos = localPos;
    patch.position = localPos;
  }
  const localStars = Number(local.stars) || Number(local.consensusStars) || 0;
  const rowStars = Number(player.stars) || Number(player.consensusStars) || 0;
  if (localStars > rowStars) patch.stars = localStars;
  if (local.natlRank != null && player.natlRank == null) patch.natlRank = local.natlRank;
  if (local.posRank != null && player.posRank == null) patch.posRank = local.posRank;
  if (local.stateRank != null && player.stateRank == null) patch.stateRank = local.stateRank;
  if (!player.offers?.length && Array.isArray(local.offers) && local.offers.length) {
    patch.offers = local.offers;
    patch.offerList = local.offers;
  }
  if (!player.visits?.length && Array.isArray(local.visits) && local.visits.length) {
    patch.visits = local.visits;
  }
  if (!player.on3TopTeams?.length && Array.isArray(local.on3TopTeams) && local.on3TopTeams.length) {
    patch.on3TopTeams = local.on3TopTeams;
    if (!player.topTeams?.length) patch.topTeams = local.on3TopTeams;
  } else if (!player.topTeams?.length && Array.isArray(local.topTeams) && local.topTeams.length) {
    patch.topTeams = local.topTeams;
    if (!player.on3TopTeams?.length) patch.on3TopTeams = local.topTeams;
  }
  return Object.keys(patch).length ? { ...player, ...patch } : player;
}

async function loadPlayersLocal() {
  return readJson(PLAYERS_PATH, []);
}

/** Sync lookup for autoposter identity-matcher (local JSON fallback). */
function findBySlug(slug) {
  if (!slug) return null;
  if (isBlockedPlayer({ slug })) return null;
  const players = readJson(PLAYERS_PATH, []).map(normalizePlayer);
  const p = players.find((row) => row.slug === slug) || null;
  if (!p || isBlockedPlayer(p)) return null;
  try {
    return require('./recruiting-verified-commits').applyVerifiedHubCommit(p);
  } catch {
    return p;
  }
}

function findByNameAndClass(name, classYear) {
  if (!name) return null;
  const key = String(name).trim().toLowerCase();
  const players = readJson(PLAYERS_PATH, []).map(normalizePlayer);
  return (
    players.find(
      (p) =>
        String(p.name || '')
          .trim()
          .toLowerCase() === key && String(p.classYear) === String(classYear)
    ) || null
  );
}

async function savePlayersLocal(players) {
  writeJson(PLAYERS_PATH, players);
}

async function deletePlayerBySlug(slug) {
  const key = String(slug || '').toLowerCase().trim();
  if (!key) return { removed: false };
  const players = await loadPlayersLocal();
  const next = players.filter((p) => String(p.slug || '').toLowerCase() !== key);
  const removed = next.length !== players.length;
  if (removed) await savePlayersLocal(next);
  return { removed, slug: key };
}


async function loadEventsLocal() {
  return readJson(EVENTS_PATH, []);
}

async function saveEventsLocal(events) {
  writeJson(EVENTS_PATH, events.slice(0, 500));
}

async function loadRankingsLocal() {
  return readJson(RANKINGS_PATH, []);
}

async function saveRankingsLocal(rankings) {
  writeJson(RANKINGS_PATH, rankings);
}

async function getAllPlayers() {
  const sb = initSupabase();
  let players;
  if (sb) {
    const { data, error } = await sb.from('players').select('*').order('updated_at', { ascending: false });
    if (error) {
      if (isSupabaseUnavailableError(error)) {
        disableSupabase(error.message);
        players = (await loadPlayersLocal()).map(normalizePlayer);
      } else {
        throw error;
      }
    } else {
      players = (data || []).map(rowToPlayer);
    }
  } else {
    players = (await loadPlayersLocal()).map(normalizePlayer);
  }
  return players.filter((p) => !isTestPlayer(p) && !isBlockedPlayer(p));
}

async function getPlayerBySlug(slug) {
  const key = String(slug || '').toLowerCase().trim();
  if (key && isBlockedPlayer({ slug: key })) return null;
  const { applyEditorialPositionToPlayer } = require('./recruiting-editorial-positions');
  const sb = initSupabase();
  if (sb) {
    const { data, error } = await sb.from('players').select('*').eq('slug', slug).maybeSingle();
    if (error) {
      if (isSupabaseUnavailableError(error)) {
        disableSupabase(error.message);
      } else {
        throw error;
      }
    } else if (data) {
      const row = enrichPlayerFromLocalJson(applyEditorialPositionToPlayer(rowToPlayer(data)), slug);
      if (!row || isBlockedPlayer(row)) return null;
      try {
        return require('./recruiting-verified-commits').applyVerifiedHubCommit(row);
      } catch {
        return row;
      }
    }
  }
  const players = await loadPlayersLocal();
  const p = players.find((x) => x.slug === slug);
  if (!p) return null;
  const row = enrichPlayerFromLocalJson(applyEditorialPositionToPlayer(normalizePlayer(p)), slug);
  if (!row || isBlockedPlayer(row)) return null;
  try {
    return require('./recruiting-verified-commits').applyVerifiedHubCommit(row);
  } catch {
    return row;
  }
}

/**
 * Batch slug lookup for FutureCast Lab board builds (avoids N+1 Supabase round-trips).
 * Returns Map<slug, player>. Missing slugs are omitted.
 */
async function getPlayersBySlugs(slugs) {
  const { applyEditorialPositionToPlayer } = require('./recruiting-editorial-positions');
  const unique = [
    ...new Set(
      (Array.isArray(slugs) ? slugs : [])
        .map((s) => String(s || '').trim().toLowerCase())
        .filter((s) => s && !isBlockedPlayer({ slug: s }))
    ),
  ];
  /** @type {Map<string, object>} */
  const out = new Map();
  if (!unique.length) return out;

  const sb = initSupabase();
  if (sb) {
    const CHUNK = 80;
    for (let i = 0; i < unique.length; i += CHUNK) {
      const chunk = unique.slice(i, i + CHUNK);
      const { data, error } = await sb.from('players').select('*').in('slug', chunk);
      if (error) {
        if (isSupabaseUnavailableError(error)) {
          disableSupabase(error.message);
          break;
        }
        throw error;
      }
      for (const row of data || []) {
        const player = rowToPlayer(row);
        const key = String(player.slug || row.slug || '').toLowerCase();
        if (!key || isBlockedPlayer(player) || isBlockedPlayer({ slug: key })) continue;
        out.set(key, enrichPlayerFromLocalJson(applyEditorialPositionToPlayer(player), key));
      }
    }
  }

  if (out.size < unique.length) {
    const local = (await loadPlayersLocal()).map(normalizePlayer);
    const localBySlug = new Map(local.map((p) => [String(p.slug || '').toLowerCase(), p]));
    for (const slug of unique) {
      if (out.has(slug)) continue;
      const p = localBySlug.get(slug);
      if (p) {
        out.set(slug, enrichPlayerFromLocalJson(applyEditorialPositionToPlayer(p), slug));
      }
    }
  }

  return out;
}

/** Resolve recruiting player by slug or On3 id (hub links sometimes pass numeric ids). */
async function resolvePlayerKey(key) {
  const raw = String(key || '').trim();
  if (!raw) return null;
  let normalized = raw.toLowerCase();
  try {
    normalized = require('./player-slug-alias').aliasPlayerSlug(normalized);
  } catch {
    /* keep normalized */
  }
  const bySlug = await getPlayerBySlug(normalized);
  if (bySlug) return bySlug;
  if (!/^\d+$/.test(raw)) return null;
  const sb = initSupabase();
  if (sb) {
    const { data, error } = await sb.from('players').select('*').eq('on3_id', raw).maybeSingle();
    if (error) {
      if (isSupabaseUnavailableError(error)) {
        disableSupabase(error.message);
      } else {
        throw error;
      }
    } else {
      return rowToPlayer(data);
    }
  }
  const players = await loadPlayersLocal();
  const p = players.find((x) => String(x.on3Id || '') === raw);
  return p ? normalizePlayer(p) : null;
}

function mergeVisitOfferArrays(existingArr, incomingArr, keyFn) {
  const existing = Array.isArray(existingArr) ? existingArr : [];
  const incoming = Array.isArray(incomingArr) ? incomingArr : [];
  if (!incoming.length) return existing.length ? existing : undefined;
  const map = new Map();
  for (const item of existing) {
    const key = keyFn(item);
    if (key) map.set(key, item);
  }
  for (const item of incoming) {
    const key = keyFn(item);
    if (key) map.set(key, item);
  }
  return [...map.values()];
}

function visitArrayKey(item) {
  if (typeof item === 'string') return item.trim().toLowerCase();
  const school = String(item?.school || item?.visitSchool || item?.host || 'Florida').trim().toLowerCase();
  const date = String(item?.date || item?.visitDate || item?.visitStart || '').slice(0, 10);
  const type = String(item?.visitType || item?.type || item?.eventType || 'visit').trim().toLowerCase();
  return `${school}|${date}|${type}`;
}

function offerArrayKey(item) {
  if (typeof item === 'string') return item.trim().toLowerCase();
  const school = String(item?.school || item?.schoolName || item?.name || '').trim().toLowerCase();
  const date = String(item?.date || item?.offerDate || '').slice(0, 10);
  const type = String(item?.offerType || item?.type || 'offer').trim().toLowerCase();
  return `${school}|${date}|${type}`;
}

function preservePlayerFields(existing, incoming) {
  const identityValidator = require('./identity-record-validator');
  const { mergeCompetitorArrays } = require('./recruiting-competitor-merge');
  const merged = { ...existing, ...incoming };
  ['natlRank', 'posRank', 'stateRank', 'rating', 'ratingOverride', 'vaultGrade', 'vaultGradeUpdatedAt', 'stars', 'htWt', 'school', 'on3Id', 'commitDate', 'classYear', 'staff_lead_id', 'secondary_recruiter_id', 'hometownCity', 'hometownState', 'stateFips', 'pinLat', 'pinLng'].forEach((field) => {
    if (merged[field] == null && existing[field] != null) merged[field] = existing[field];
  });
  // Never let a partial upsert (visits/offers/etc.) wipe a real star count with 0.
  {
    const incomingStars = Number(incoming?.stars);
    const existingStars = Number(existing?.stars);
    if (
      Number.isFinite(existingStars) &&
      existingStars > 0 &&
      (!Number.isFinite(incomingStars) || incomingStars <= 0)
    ) {
      merged.stars = existingStars;
      if (existing.starsDisplay && !incoming?.starsDisplay) {
        merged.starsDisplay = existing.starsDisplay;
      }
    }
  }
  if (merged.school && !identityValidator.isValidSchoolField(merged.school)) {
    merged.school = identityValidator.sanitizeSchoolField(existing?.school) || null;
  }
  if (!merged.skinny && existing.skinny) merged.skinny = existing.skinny;
  if (merged.skinny && identityValidator.validatePlayerIdentityRecord({ slug: merged.slug, name: merged.name, pos: merged.pos, classYear: merged.classYear, school: merged.school, skinny: merged.skinny }).errors.includes('truncated_skinny')) {
    merged.skinny = existing.skinny && !identityValidator.validatePlayerIdentityRecord({ slug: merged.slug, name: merged.name, pos: merged.pos, classYear: merged.classYear, school: merged.school, skinny: existing.skinny }).errors.includes('truncated_skinny') ? existing.skinny : null;
  }
  if (incoming.headliner == null && existing.headliner != null) merged.headliner = existing.headliner;

  // Board-sync protection must survive upserts that omit or normalize `protected` to false.
  if (
    existing.protected === true &&
    incoming.protected !== false &&
    String(incoming.protected) !== 'false'
  ) {
    merged.protected = true;
  }
  if (existing.on3Source === 'on3-board-sync' && !incoming.on3Source) {
    merged.on3Source = 'on3-board-sync';
  }
  // Preserve Closing Class board marker when patches omit boardSource.
  if (
    !merged.boardSource &&
    (existing.boardSource === '247-uf-board-sync' ||
      String(existing.on3Source || '').includes('247-uf-board-sync'))
  ) {
    merged.boardSource = '247-uf-board-sync';
  }

  if (String(incoming.status || '').toLowerCase() === 'uncommitted') {
    // Never let a stale board sync wipe a verified elsewhere-commit (e.g. Cole → Georgia).
    const existingElsewhere =
      existing.verifiedCommit &&
      existing.committedTo &&
      !isHubFloridaCommitStatus({ status: 'committed', committedTo: existing.committedTo });
    if (existingElsewhere) {
      merged.committedTo = existing.committedTo;
      merged.status = existing.status || 'committed';
      merged.category = existing.category === 'target' ? 'recruit' : existing.category;
      merged.verifiedCommit = true;
      merged.commitDate = existing.commitDate ?? incoming.commitDate ?? null;
      merged.fromSchool = existing.fromSchool ?? incoming.fromSchool ?? null;
    } else {
      merged.committedTo = incoming.committedTo ?? null;
      merged.fromSchool = incoming.fromSchool ?? null;
      merged.commitDate = incoming.commitDate ?? null;
    }
  }

  const mergedCompetitors = mergeCompetitorArrays(existing.competitors, incoming.competitors);
  if (mergedCompetitors) merged.competitors = mergedCompetitors;
  else if (Array.isArray(existing.competitors) && existing.competitors.length) merged.competitors = existing.competitors;

  const { scrubPlayerVisits, scrubPlayerSchoolFields } = require('./recruiting-visit-scrub');
  const mergedVisits = scrubPlayerVisits(
    merged.slug || existing.slug || incoming.slug,
    mergeVisitOfferArrays(existing.visits, incoming.visits, visitArrayKey) ||
      (Array.isArray(existing.visits) && existing.visits.length ? existing.visits : undefined) ||
      []
  );
  if (mergedVisits.length) merged.visits = mergedVisits;
  else if (Array.isArray(existing.visits) || Array.isArray(incoming.visits)) merged.visits = [];

  const mergedOffers = mergeVisitOfferArrays(existing.offers, incoming.offers, offerArrayKey);
  if (mergedOffers) merged.offers = mergedOffers;
  else if (Array.isArray(existing.offers) && existing.offers.length) merged.offers = existing.offers;

  scrubPlayerSchoolFields(merged);

  // Keep On3 prediction boards across upserts that omit topTeams.
  if (!merged.on3TopTeams?.length && Array.isArray(existing.on3TopTeams) && existing.on3TopTeams.length) {
    merged.on3TopTeams = existing.on3TopTeams;
  }
  if (!merged.topTeams?.length && Array.isArray(existing.topTeams) && existing.topTeams.length) {
    merged.topTeams = existing.topTeams;
  } else if (!merged.topTeams?.length && Array.isArray(merged.on3TopTeams) && merged.on3TopTeams.length) {
    merged.topTeams = merged.on3TopTeams;
  }

  merged.updatedAt = nowIso();
  return merged;
}

async function upsertPlayer(player, options = {}) {
  if (isBlockedPlayer(player)) {
    return null;
  }
  try {
    const { hasSlugNameFirstMismatch, explainSlugNameMismatch } = require('./recruit-identity-collision');
    if (hasSlugNameFirstMismatch(player) && !options.allowIdentityMismatch) {
      console.warn(
        '[recruiting-store] blocked slug/name identity collision',
        explainSlugNameMismatch(player)
      );
      return null;
    }
  } catch {
    /* optional */
  }
  const existing = player?.slug ? await getPlayerBySlug(player.slug) : null;
  const merged = existing ? preservePlayerFields(existing, player) : player;
  const gm2 = require('./gm2');
  const ingress = gm2.ingestPlayer(merged, {
    subsystem: options.subsystem || 'recruiting-store',
    existing,
    repairMode: !!options.repairMode
  });
  const normalized = normalizePlayer(ingress.normalized || merged);
  if (normalized.school) {
    const identityValidator = require('./identity-record-validator');
    if (!identityValidator.isValidSchoolField(normalized.school)) {
      delete normalized.school;
    }
  }
  if (normalized.fromSchool) {
    const identityValidator = require('./identity-record-validator');
    if (!identityValidator.isValidSchoolField(normalized.fromSchool, { allowCollege: true })) {
      delete normalized.fromSchool;
    }
  }
  // Closing Class is hunt-list only — never soft-promote random recruits onto the board.
  if (!isFloridaCommit(normalized) && normalized.category === 'recruit') {
    const year = Number(normalized.classYear);
    if (year !== 2027) {
      normalized.category = 'target';
      if (normalized.status === 'committed') normalized.status = 'uncommitted';
    }
  }
  const { applyEditorialPositionToPlayer } = require('./recruiting-editorial-positions');
  const commitCleanup = require('./commit-target-cleanup');
  let savedPlayer = applyEditorialPositionToPlayer(commitCleanup.normalizeCommitPlayerFields(normalized));
  const sb = initSupabase();
  if (sb) {
    const { data, error } = await sb.from('players').upsert(playerToRow(savedPlayer), { onConflict: 'slug' }).select().single();
    if (error) {
      if (isSupabaseUnavailableError(error)) {
        disableSupabase(error.message);
      } else {
        throw error;
      }
    } else {
      const saved = applyEditorialPositionToPlayer(rowToPlayer(data));
      await syncIdentityPatterns(saved);
      if (commitCleanup.isUfHubCommit(saved)) {
        commitCleanup.applyCommitTargetCleanup(saved, { source: 'upsert_player' });
      }
      try {
        require('./scouting-update-engine').queuePlayerScoutingRefresh(saved.slug, {
          reason: 'recruiting_player_update'
        });
      } catch {
        /* optional */
      }
      return saved;
    }
  }
  const players = await loadPlayersLocal();
  const idx = players.findIndex((p) => p.slug === savedPlayer.slug);
  if (idx >= 0) players[idx] = preservePlayerFields(players[idx], savedPlayer);
  else players.push({ ...savedPlayer, updatedAt: nowIso() });
  await savePlayersLocal(players);
  const saved = idx >= 0 ? players[idx] : savedPlayer;
  await syncIdentityPatterns(saved);
  if (commitCleanup.isUfHubCommit(saved)) {
    commitCleanup.applyCommitTargetCleanup(saved, { source: 'upsert_player' });
  }
  try {
    require('./scouting-update-engine').queuePlayerScoutingRefresh(saved.slug, {
      reason: 'recruiting_player_update'
    });
  } catch {
    /* optional */
  }
  return saved;
}

async function syncIdentityPatterns(player) {
  try {
    const patternStore = require('./identity-patterns-store');
    const entry = await patternStore.syncPatternsForPlayer(player);
    return entry?.validation || { valid: true, missingPatterns: [] };
  } catch (err) {
    console.warn('[recruiting] identity pattern sync failed:', player?.slug, err.message);
    return { valid: false, missingPatterns: ['sync_failed'], error: err.message };
  }
}

async function getRankings() {
  const sb = initSupabase();
  if (sb) {
    const { data, error } = await sb.from('class_rankings').select('*');
    if (error) {
      if (isSupabaseUnavailableError(error)) {
        disableSupabase(error.message);
      } else {
        throw error;
      }
    } else {
      return (data || []).map((r) => ({
        classYear: r.class_year,
        nationalRank: r.national_rank,
        secRank: r.sec_rank,
        classScore: r.class_score != null ? Number(r.class_score) : null,
        source: r.source,
        updatedAt: r.updated_at
      }));
    }
  }
  return await loadRankingsLocal();
}

async function upsertRanking(ranking) {
  const row = {
    classYear: ranking.classYear,
    nationalRank: ranking.nationalRank,
    secRank: ranking.secRank,
    classScore: ranking.classScore,
    source: ranking.source || 'on3',
    updatedAt: nowIso()
  };
  const sb = initSupabase();
  if (sb) {
    const { error } = await sb.from('class_rankings').upsert({
      class_year: row.classYear,
      national_rank: row.nationalRank,
      sec_rank: row.secRank,
      class_score: row.classScore,
      source: row.source,
      updated_at: row.updatedAt
    }, { onConflict: 'class_year' });
    if (error) {
      if (isSupabaseUnavailableError(error)) {
        disableSupabase(error.message);
      } else {
        throw error;
      }
    } else {
      return row;
    }
  }
  const rankings = await loadRankingsLocal();
  const idx = rankings.findIndex((r) => r.classYear === row.classYear);
  if (idx >= 0) rankings[idx] = row;
  else rankings.push(row);
  await saveRankingsLocal(rankings);
  return row;
}

async function getEvents({ since, limit = 50 } = {}) {
  const sb = initSupabase();
  if (sb) {
    let q = sb.from('recruiting_events').select('*').order('created_at', { ascending: false }).limit(limit);
    if (since) q = q.gt('created_at', new Date(since).toISOString());
    const { data, error } = await q;
    if (error) {
      if (isSupabaseUnavailableError(error)) {
        disableSupabase(error.message);
      } else {
        throw error;
      }
    } else {
      return (data || []).map(normalizeEvent);
    }
  }
  let events = await loadEventsLocal();
  if (since) {
    const sinceTs = new Date(since).getTime();
    events = events.filter((e) => new Date(e.createdAt).getTime() > sinceTs);
  }
  return events.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, limit).map(normalizeEvent);
}

function normalizeEvent(raw) {
  return {
    id: raw.id,
    playerId: raw.playerId || raw.player_id || null,
    playerSlug: raw.playerSlug || raw.player_slug,
    eventType: raw.eventType || raw.event_type,
    title: raw.title,
    detail: raw.detail || '',
    skinny: raw.skinny || '',
    classYear: raw.classYear || raw.class_year || null,
    payload: raw.payload || {},
    source: raw.source || 'manual',
    createdAt: raw.createdAt || raw.created_at || nowIso()
  };
}

async function clearEvents() {
  const sb = initSupabase();
  if (sb) {
    const { error } = await sb.from('recruiting_events').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    if (error) throw error;
    return [];
  }
  await saveEventsLocal([]);
  return [];
}

async function deleteEventsMatching(predicate) {
  const events = await loadEventsLocal();
  const removed = events.filter(predicate);
  const kept = events.filter((e) => !predicate(e));
  await saveEventsLocal(kept);
  return { removed: removed.length, kept: kept.length, removedEvents: removed };
}

async function isDuplicateEvent(row) {
  const events = await loadEventsLocal();
  const since = Date.now() - 24 * 60 * 60 * 1000;
  return events.some(
    (e) =>
      e.playerSlug === row.playerSlug &&
      e.eventType === row.eventType &&
      e.title === row.title &&
      new Date(e.createdAt).getTime() > since
  );
}

async function hasExistingCommitFingerprint(fp) {
  if (!fp) return false;
  const events = await loadEventsLocal();
  return events.some((e) => {
    if (e.source !== 'on3' || !['commit', 'flip'].includes(e.eventType)) return false;
    return commitFingerprint(e.payload?.player || {}) === fp;
  });
}

async function hasExistingIntelFingerprint(fp) {
  if (!fp) return false;
  const events = await loadEventsLocal();
  return events.some((e) => {
    const efp = e.payload?.intelFingerprint || intelFingerprint(
      e.payload?.player?.on3Id || e.payload?.player?.id || e.playerId,
      e.eventType,
      e.payload?.timestamp || e.createdAt
    );
    return efp === fp;
  });
}

async function createEvent(event) {
  const draft = {
    id: event.id || `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    ...event,
    createdAt: event.createdAt || nowIso(),
  };
  const gm2 = require('./gm2');
  const ingress = gm2.ingestEvent(draft, { subsystem: 'recruiting-store' });
  if (ingress.action === 'reject' || ingress.action === 'quarantine') {
    console.log('[recruiting-store] GM2 blocked event:', ingress.reason, event.playerSlug, event.eventType);
    return null;
  }
  if (ingress.action === 'needs_resolution') {
    console.log('[recruiting-store] GM2 needs_resolution event:', event.playerSlug, event.eventType);
    return null;
  }

  const player = event.payload?.player;
  const fp =
    player && ['commit', 'flip'].includes(event.eventType)
      ? commitFingerprint(player)
      : null;

  const intelFp =
    !fp && event.eventType
      ? intelFingerprint(
          player?.on3Id || player?.id || event.playerId,
          event.eventType,
          event.payload?.timestamp || event.visitStart || event.createdAt
        )
      : null;

  if (intelFp) {
    const events = await loadEventsLocal();
    const existingIntel = events.find((e) => {
      const efp = e.payload?.intelFingerprint || intelFingerprint(
        e.payload?.player?.on3Id || e.payload?.player?.id || e.playerId,
        e.eventType,
        e.payload?.timestamp || e.createdAt
      );
      return efp === intelFp;
    });
    if (existingIntel) {
      console.log('[recruiting-store] Skipped duplicate intel event:', intelFp, event.playerSlug);
      return normalizeEvent(existingIntel);
    }
  }

  if (fp && (event.source || 'manual') === 'on3') {
    const events = await loadEventsLocal();
    const existing = events.find((e) => {
      if (e.source !== 'on3' || !['commit', 'flip'].includes(e.eventType)) return false;
      return commitFingerprint(e.payload?.player || {}) === fp;
    });
    if (existing) {
      console.log('[recruiting-store] Skipped duplicate commit event:', fp, event.playerSlug);
      return normalizeEvent(existing);
    }
  }

  const row = normalizeEvent({
    ...draft,
    payload: {
      ...(draft.payload || {}),
      ...(fp ? { commitFingerprint: fp } : {}),
      ...(intelFp ? { intelFingerprint: intelFp } : {})
    },
  });
  if ((row.source || 'manual') === 'manual' && (await isDuplicateEvent(row))) {
    return row;
  }
  const sb = initSupabase();
  if (sb) {
    const playerUuid = await resolveSupabasePlayerUuid(row.playerSlug, row.playerId);
    const { data, error } = await sb.from('recruiting_events').insert({
      player_id: playerUuid,
      player_slug: row.playerSlug,
      event_type: row.eventType,
      title: row.title,
      detail: row.detail,
      skinny: row.skinny,
      class_year: row.classYear,
      payload: row.payload,
      source: row.source
    }).select().single();
    if (error) {
      if (isSupabaseUnavailableError(error)) {
        disableSupabase(error.message);
      } else {
        throw error;
      }
    } else {
      return normalizeEvent({
        id: data.id,
        player_id: data.player_id,
        player_slug: data.player_slug,
        event_type: data.event_type,
        title: data.title,
        detail: data.detail,
        skinny: data.skinny,
        class_year: data.class_year,
        payload: data.payload,
        source: data.source,
        created_at: data.created_at
      });
    }
  }
  const events = await loadEventsLocal();
  events.unshift(row);
  await saveEventsLocal(events);
  return row;
}

async function getBoard(classYear) {
  const {
    filterAllowlistedTargets,
    isFlipWatchAllowlisted,
    canonicalTargetSlug,
  } = require('./recruiting-target-allowlist');
  const players = await getAllPlayers();
  const year = parseInt(classYear, 10);
  const commits = await getHubHsCommits(year);
  const rawTargets = players.filter((p) => {
    if (Number(p.classYear) !== year) return false;
    if (p.category !== 'target') return false;
    if (isHubFloridaCommitStatus(p)) return false;
    const slug = canonicalTargetSlug(p.slug || p.id);
    const flipWatch = Boolean(p.flipWatch) || isFlipWatchAllowlisted(slug, year);
    // Flip-watch allowlist rows may keep status=committed to the other school.
    if (isHubCommittedStatus(p) && !flipWatch) return false;
    return true;
  });
  const targets = filterAllowlistedTargets(rawTargets, year);
  const rankings = (await getRankings()).find((r) => Number(r.classYear) === year) || null;
  return { classYear: year, commits, targets, rankings };
}

async function getPortalBoard() {
  const players = await getAllPlayers();
  const incoming = players
    .filter((p) => p.category === 'portal' && p.status !== 'portal_out')
    .map((p) => ({
      ...p,
      on3ProfileUrl: p.on3ProfileUrl || buildOn3ProfileUrl(p),
      starsDisplay: p.starsDisplay || '★'.repeat(Math.min(5, parseInt(p.stars, 10) || 0))
    }));
  const headliner = selectPortalHeadliner(incoming);
  return {
    incoming,
    count: incoming.length,
    headliner,
    headlinerSlug: headliner?.slug || null,
    headlinerSource: headliner?.headliner ? 'manual' : 'stars'
  };
}

/** Manual `headliner: true` wins; otherwise highest star count (then rating, then natl rank). */
function selectPortalHeadliner(incoming) {
  if (!incoming?.length) return null;
  const manual = incoming.find((p) => p.headliner);
  if (manual) return manual;
  return incoming.slice().sort((a, b) => {
    const starDiff = (parseInt(b.stars, 10) || 0) - (parseInt(a.stars, 10) || 0);
    if (starDiff) return starDiff;
    const ratingDiff = (Number(b.rating) || 0) - (Number(a.rating) || 0);
    if (ratingDiff) return ratingDiff;
    const aNatl = parseInt(a.natlRank, 10);
    const bNatl = parseInt(b.natlRank, 10);
    if (Number.isFinite(aNatl) && Number.isFinite(bNatl)) return aNatl - bNatl;
    return 0;
  })[0];
}

async function fireRecruitingEvent({ eventType, player, skinny, detail, source, verification = null }) {
  const et = String(eventType || '').toLowerCase();
  if (isVisitEventType(et)) {
    throw new Error('Visit intel cannot use fireRecruitingEvent — use recordVisitIntel instead');
  }

  let normalized = normalizePlayer(player);
  const existing = await getPlayerBySlug(normalized.slug);
  const monitoring = require('./recruiting-monitoring');

  if (['commit', 'flip'].includes(et)) {
    const missing = [];
    if (!normalized.name) missing.push('name');
    if (!normalized.classYear) missing.push('classYear');
    if (!normalized.on3Id && !existing?.on3Id) missing.push('on3Id');
    if (missing.length) {
      await monitoring.sendMonitoringAlert({
        level: 'warning',
        type: 'blocked_event',
        eventType: et,
        player: normalized.name || normalized.slug,
        playerSlug: normalized.slug,
        reason: `Commit blocked: missing required fields (${missing.join(', ')})`,
        source: source || 'unknown',
        meta: { missingFields: missing }
      });
      throw new Error(`Commit blocked: missing fields: ${missing.join(', ')}`);
    }
  }

  if (et === 'decommit') {
    const decommitValidator = require('./decommit-validator');
    const gate = await decommitValidator.validateDecommitEvent({
      player: normalized,
      existingPlayer: existing,
      verification,
      inferenceTrigger: verification ? null : 'unverified_on3_ingest'
    });
    if (!gate.allowed) {
      const sourceType = String(verification?.sourceType || verification?.source || source || '').toLowerCase();
      await monitoring.sendMonitoringAlert({
        level: 'warning',
        type: 'blocked_event',
        eventType: 'decommit',
        player: normalized.name || gate.playerName,
        playerSlug: normalized.slug || gate.playerSlug,
        reason: monitoring.mapDecommitBlockReason(gate, verification, source),
        source: source || 'unknown',
        meta: {
          gateReason: gate.reason,
          hasVerification: !!verification,
          explicitDecommit: !!verification?.explicitDecommit,
          sourceType: sourceType || null,
          snapshotAbsenceDetected:
            gate.reason === 'snapshot_absence' ||
            gate.reason === 'missing_from_board' ||
            !verification
        }
      });
      throw new Error(`Decommit blocked: ${gate.reason}`);
    }
  }

  if (existing) normalized = preservePlayerFields(existing, normalized);
  const statusMap = {
    commit: 'committed',
    decommit: 'decommitted',
    flip: 'committed',
    portal_in: 'portal_in',
    portal_out: 'portal_out',
    target_update: 'target'
  };
  normalized.status = statusMap[et] || normalized.status;
  if (['commit', 'flip'].includes(et)) {
    normalized.committedTo = 'Florida';
    normalized.category = 'recruit';
    normalized.status = 'committed';
  }
  if (et === 'decommit') {
    normalized.status = 'decommitted';
    normalized.committedTo = verification?.currentCommit || null;
    normalized.category = normalized.category === 'portal' ? 'portal' : 'recruit';
  }
  normalized.skinny = skinny || normalized.skinny;
  normalized.updatedAt = nowIso();
  const saved = await upsertPlayer(normalized);

  const titles = {
    commit: `${saved.name} commits to Florida`,
    decommit: `${saved.name} decommits from Florida`,
    flip: `${saved.name} flips to Florida`,
    portal_in:
      saved.committedTo === 'Florida' || saved.status === 'enrolled'
        ? `${saved.name} transfers to Florida`
        : `${saved.name} enrolls via portal`,
    portal_out: `${saved.name} portal exit confirmed`,
    target_update: `Update: ${saved.name}`,
    ranking_change: `Class ranking update`
  };

  const event = await createEvent({
    playerId: isValidUuid(saved.id) ? saved.id : null,
    playerSlug: saved.slug,
    eventType,
    title: titles[eventType] || `Recruiting update: ${saved.name}`,
    detail: detail || saved.profileNote || '',
    skinny: skinny || saved.skinny || `${saved.pos} · ${saved.stars}★ · ${saved.school}`,
    classYear: saved.classYear,
    payload: {
      player: saved,
      verifiedDecommit: et === 'decommit',
      verification: et === 'decommit' ? verification : undefined
    },
    source: source || 'manual'
  });

  monitoring.recordFiredEvent({ eventType: et, playerSlug: saved.slug, source: source || 'manual' });

  return { player: saved, event };
}

function storageMode() {
  return initSupabase() ? 'supabase' : 'local';
}

async function upsertTargetFromVisitIntel(intel) {
  if (!intel?.playerSlug && !intel?.playerName) return null;
  const slug = intel.playerSlug || slugify(intel.playerName);
  const existing = await getPlayerBySlug(slug);
  if (existing && isFloridaCommit(existing)) return existing;

  const isCancel = intel.eventType === 'visit_cancelled' || intel.eventType === 'ov_change';
  let eventType =
    isCancel ? 'visit_cancelled' : intel.eventType === 'official_visit' || intel.eventType === 'unofficial_visit'
      ? intel.eventType
      : intel.eventType || 'target_update';
  if (eventType === 'official_visit' && /beat/i.test(String(intel.source || intel.sourceType || ''))) {
    try {
      const { isScheduledOfficialVisitText } = require('./scheduled-official-visit');
      const blob = [intel.detail, intel.text, intel.status].filter(Boolean).join(' ');
      if (!isScheduledOfficialVisitText(blob)) eventType = 'target_update';
    } catch {
      /* fail closed to target_update below only when module missing */
    }
  }

  const mergedPlayer = {
    ...(existing || {}),
    slug,
    name: intel.playerName || existing?.name,
    pos: intel.pos || existing?.pos,
    classYear: intel.classYear || existing?.classYear,
    school: intel.school || existing?.school,
    stars: intel.stars || existing?.stars,
    natlRank: intel.natlRank || existing?.natlRank,
    committedTo: existing?.committedTo ?? null,
    nextVisitSchool: intel.nextVisitSchool || existing?.nextVisitSchool
  };
  const copy = require('./recruiting-alert-templates').buildRecruitingCopy({
    player: mergedPlayer,
    existing,
    eventType,
    row: intel
  });

  const patch = {
    slug,
    name: intel.playerName || existing?.name,
    pos: intel.pos || existing?.pos,
    classYear: intel.classYear || existing?.classYear,
    on3Id: intel.playerId || existing?.on3Id,
    category: 'target',
    status: 'uncommitted',
    committedTo: existing?.committedTo ?? null,
    skinny: copy.skinny,
    profileNote: copy.profileNote
  };

  if (isCancel) {
    patch.ufOvStatus = 'cancelled';
    patch.ufOvCancelledAt = intel.timestamp || intel.reportedAt || nowIso();
    patch.nextVisitSchool = intel.nextVisitSchool || existing?.nextVisitSchool || null;
    patch.visitStart = null;
    patch.visitEnd = null;
  } else if (intel.eventType === 'official_visit' || intel.eventType === 'unofficial_visit') {
    patch.visitStart = intel.visitStart || existing?.visitStart || null;
    patch.visitEnd = intel.visitEnd || existing?.visitEnd || null;
    patch.ufOvStatus = 'scheduled';
  }

  const saved = existing
    ? await upsertPlayer(preservePlayerFields(existing, patch))
    : await upsertPlayer(patch);

  // Campus visit set up → 2028 allowlist (Chase / Closest). Offer alone stays War Room.
  if (!isCancel && (intel.eventType === 'official_visit' || intel.eventType === 'unofficial_visit')) {
    try {
      const { promoteAllowlistOnCampusVisit } = require('./campus-visit-allowlist-promote');
      await promoteAllowlistOnCampusVisit({
        slug,
        name: saved?.name || intel.playerName || patch.name,
        classYear: saved?.classYear || intel.classYear || patch.classYear || 2028,
        player: saved,
      });
    } catch (err) {
      console.warn('[recruiting-store] campus-visit allowlist promote:', err.message);
    }
  }

  return saved;
}

module.exports = {
  slugify,
  isValidUuid,
  isFloridaCommit,
  isHubFloridaCommitStatus,
  isHubCommittedStatus,
  isCommittedAnywhere,
  normalizePlayer,
  preservePlayerFields,
  mergeVisitOfferArrays,
  visitArrayKey,
  offerArrayKey,
  getStoreInfo,
  getAllPlayers,
  getPlayerBySlug,
  deletePlayerBySlug,
  getPlayersBySlugs,
  resolvePlayerKey,
  findBySlug,
  findByNameAndClass,
  upsertPlayer,
  getRankings,
  upsertRanking,
  getEvents,
  createEvent,
  clearEvents,
  deleteEventsMatching,
  getBoard,
  getHubCommits,
  getHubHsCommits,
  getHubPortalCommits,
  isHubHsCommitPlayer,
  getPortalBoard,
  selectPortalHeadliner,
  fireRecruitingEvent,
  upsertTargetFromVisitIntel,
  storageMode,
  DATA_DIR,
  PLAYERS_PATH,
  overlayJsonIntelFields
};
