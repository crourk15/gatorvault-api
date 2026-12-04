/**
 * Recruiting Hub elite cache — prebuild on deploy, building fallback on cold miss.
 * Tier B: member GETs never sync-rebuild (disk + SWR + background warm only).
 */
const fs = require('fs');
const path = require('path');
const { createMemoryCache } = require('./memory-cache');
const { resolveRecruitingDataDir } = require('./recruiting-data-dir');

const HUB_SNAPSHOT_DIR = path.join(__dirname, '..', 'hub-snapshot');

/** Bump when HS-only class commit metrics logic changes. */
const HUB_METRICS_CACHE_REV = 'hs15';

/** Bump when footprint commit/target tallies logic changes. */
const FOOTPRINT_CACHE_REV = 'fp8';

/**
 * Bump when commit card meta (On3 ranks / rating plate) must invalidate durable
 * /var/data hub-runtime + deploy hub-snapshot that outlive players.json syncs.
 */
const COMMITS_CACHE_REV = 'c12';

/** Bump when Home NOW locked-commit ticker line must invalidate. */
const TICKER_CACHE_REV = 't24';

function hubFootprintCacheKey(year) {
  return `hub:elite:footprint:${FOOTPRINT_CACHE_REV}:${year}`;
}

function hubCommitsCacheKey(year) {
  return `hub:elite:commits:${COMMITS_CACHE_REV}:${year}`;
}

function hubTickerCacheKey(year) {
  return `hub:elite:ticker:${TICKER_CACHE_REV}:${year}`;
}

function recruitingFootprintCacheKey(year) {
  return `recruiting:footprint:${FOOTPRINT_CACHE_REV}:${year}`;
}

function footprintStateCommitCount(footprint) {
  if (!footprint || !Array.isArray(footprint.states)) return 0;
  return footprint.states.reduce((n, s) => n + (Number(s?.commits) || 0), 0);
}

function commitSnapshotSlugs(items) {
  if (!Array.isArray(items)) return new Set();
  return new Set(
    items
      .map((row) => String(row?.id || row?.slug || '').toLowerCase())
      .filter(Boolean)
  );
}

function verifiedCommitSlugsForYear(year) {
  const y = Number(year);
  if (!Number.isFinite(y)) return null;
  try {
    const { VERIFIED_UF_COMMITS_BY_YEAR } = require('./recruiting-verified-commits');
    const set = VERIFIED_UF_COMMITS_BY_YEAR[y];
    return set && set.size ? set : null;
  } catch {
    return null;
  }
}

/** Reject durable commit plates that predate a verified UF commit (e.g. Bailey after Cyion-only c6). */
function isUsableCommitsSnapshot(items, year) {
  if (!Array.isArray(items) || !items.length) return false;
  const required = verifiedCommitSlugsForYear(year);
  if (!required) return true;
  const have = commitSnapshotSlugs(items);
  for (const slug of required) {
    if (!have.has(slug)) return false;
  }
  return true;
}

function classOverviewCommitCount(value) {
  return Number.parseInt(String(value?.commits ?? ''), 10) || 0;
}

function classRankNumber(value) {
  const n = Number.parseInt(String(value?.classRank || '').replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** August 2027 plate the hero kept painting after Easton Royal flipped. */
function isAugust2027ClassLine(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (String(value.classRank || '') !== '#8') return false;
  const commits = String(value.commits ?? '');
  const avg = String(value.avgRating || '');
  return commits === '26' || avg === '89.9' || avg === '89.8' || avg === '89.7';
}

/** Grant-week 28 / 61% / 90.1 plate — Van Norden decommit dropped the class to 27. */
function isGrantWeek2027ClassLine(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (String(value.commits ?? '') !== '28') return false;
  const blue = String(value.blueChip || '');
  const avg = String(value.avgRating || '');
  return blue === '61%' || avg === '90.1';
}

function healthyOverviewCanReplace(nest, healthy) {
  if (!healthy || typeof healthy !== 'object') return false;
  if (!nest || typeof nest !== 'object') return true;
  if (isAugust2027ClassLine(healthy) && !isAugust2027ClassLine(nest)) return false;
  if (isGrantWeek2027ClassLine(healthy) && !isGrantWeek2027ClassLine(nest)) return false;
  if (isGrantWeek2027ClassLine(nest) && !isGrantWeek2027ClassLine(healthy)) return true;
  const nestCount = classOverviewCommitCount(nest);
  const healthyCount = classOverviewCommitCount(healthy);
  if (healthyCount && nestCount && healthyCount < nestCount) return false;
  const nestRank = classRankNumber(nest);
  const healthyRank = classRankNumber(healthy);
  if (nestRank != null && healthyRank != null && healthyRank > nestRank) return false;
  return true;
}

function isUsableClassOverviewSnapshot(value, year) {
  if (!value || typeof value !== 'object') return false;
  const required = verifiedCommitSlugsForYear(year);
  if (!required) return true;
  return classOverviewCommitCount(value) >= required.size;
}

function isUsableClassOverviewAllSnapshot(value) {
  if (!value || typeof value !== 'object') return false;
  for (const year of [2027, 2028, 2029]) {
    const nest = value[year] || value[String(year)];
    if (nest && !isUsableClassOverviewSnapshot(nest, year)) return false;
  }
  return true;
}

/** A verified UF commit still pinned as a target is a pre-flip plate. */
function footprintMislabelsVerifiedCommit(value, year) {
  const required = verifiedCommitSlugsForYear(year);
  if (!required || !value) return false;
  const pins = Array.isArray(value.pins) ? value.pins : [];
  for (const pin of pins) {
    const id = String(pin?.id || pin?.slug || '').toLowerCase();
    if (!required.has(id)) continue;
    const kind = String(pin.pinType || pin.status || '').toLowerCase();
    if (kind && kind !== 'commit') return true;
  }
  return false;
}

/** Reject poisoned pre-fp3 runtime plates that zeroed HS signees (e.g. Armani Strong). */
function isUsableFootprintSnapshot(value, year) {
  if (!value || typeof value !== 'object') return false;
  if (!Array.isArray(value.states) || !value.states.length) return false;
  if (footprintMislabelsVerifiedCommit(value, year)) return false;
  if (footprintStateCommitCount(value) > 0) return true;
  if (year == null || !Number.isFinite(Number(year))) return true;
  try {
    const commitsValue = readHubDiskSnapshot('commits', Number(year));
    const items = Array.isArray(commitsValue) ? commitsValue : null;
    if (items && items.length > 0) return false;
  } catch {
    /* optional heal */
  }
  return true;
}

const HUB_CACHE_MS = parseInt(process.env.HUB_CACHE_MS || String(5 * 60 * 1000), 10);
const BUILD_TIMEOUT_MS = parseInt(process.env.HUB_BUILD_TIMEOUT_MS || '20000', 10);
const REFRESH_MS = parseInt(process.env.HUB_CACHE_REFRESH_MS || String(Math.max(HUB_CACHE_MS - 60_000, 120_000)), 10);
const DEFAULT_YEARS = String(process.env.HUB_WARM_YEARS || '2026,2027,2028,2029')
  .split(',')
  .map((y) => parseInt(y.trim(), 10))
  .filter((y) => Number.isFinite(y));

/** Default ON: never await a cold hub rebuild on the request path. */
function hubGetNoSyncBuild() {
  return process.env.HUB_GET_NO_SYNC_BUILD !== 'false';
}

const hubCache = createMemoryCache(HUB_CACHE_MS);

/** Endpoints persisted under durable hub-runtime (survives process restart). */
const DURABLE_SPREAD_ENDPOINTS = new Set([
  'bundle',
  'hero',
  'class-overview',
  'class-overview-all',
  'footprint',
  'class-metrics',
]);
const DURABLE_ITEMS_ENDPOINTS = new Set(['commits', 'ticker']);

let warming = false;
let warmInflight = null;
let ready = false;
let lastWarmAt = null;
let lastWarmError = null;
let warmKeyCount = 0;
let refreshTimer = null;
/** @type {null | Record<string, unknown>} */
let bootWarmDecision = null;
let bootPipelineScheduled = false;
const inflightBuilds = new Map();

function classSnapshotCacheKey(year) {
  return `hub:class:snapshot:${HUB_METRICS_CACHE_REV}:${year}`;
}

function eliteClassOverviewCacheKey(year) {
  return `hub:elite:class-overview:${HUB_METRICS_CACHE_REV}:${year}`;
}

function eliteClassOverviewAllCacheKey() {
  return `hub:elite:class-overview:${HUB_METRICS_CACHE_REV}:all`;
}

function eliteBundleCacheKey(year) {
  return `hub:elite:bundle:${HUB_METRICS_CACHE_REV}:${year}`;
}

function withTimeout(promise, ms, label) {
  let timer = null;
  return new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    if (typeof timer.unref === 'function') timer.unref();
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function runtimeSnapshotRoot() {
  return path.join(resolveRecruitingDataDir(), 'hub-runtime');
}

function bundledHubRuntimeRoot() {
  return path.join(__dirname, '..', 'data', 'recruiting', 'hub-runtime');
}

function snapshotFileCandidates(endpoint, year) {
  const diskName =
    endpoint === 'class-metrics' ? 'class-overview' : endpoint;
  // Durable runtime first, then gitignored hub-snapshot, then bundled seed
  // (tracked under server/data/recruiting/hub-runtime — HP soft-plate pattern).
  const roots = [runtimeSnapshotRoot(), HUB_SNAPSHOT_DIR, bundledHubRuntimeRoot()];
  const seen = new Set();
  const paths = [];
  for (const root of roots) {
    if (!root || seen.has(root)) continue;
    seen.add(root);
    if (diskName === 'class-overview-all') {
      paths.push(path.join(root, 'class-overview-all.json'));
    } else if (year != null) {
      paths.push(path.join(root, String(year), `${diskName}.json`));
    }
  }
  return paths;
}

function parseHubSnapshotDoc(endpoint, doc, year) {
  if (!doc || doc.ok === false) return null;
  const { ok, status, meta, items, ...spreadRest } = doc;
  if (endpoint === 'footprint') {
    const rev = meta?.cacheRev || doc.cacheRev || null;
    // Disk paths are not keyed by rev — reject pre-fp3 / mismatched plates so
    // poisoned runtime (0 commits) cannot keep winning over deploy hub-snapshot.
    if (rev !== FOOTPRINT_CACHE_REV) return null;
    if (!Object.keys(spreadRest).length) return null;
    return spreadRest;
  }
  if (endpoint === 'commits') {
    const rev = meta?.cacheRev || doc.cacheRev || null;
    // Reject pre-c5 durable/hub-snapshot plates so On3 rank syncs on players.json
    // are not masked by stale commit-card metaLines until the next warm cron.
    if (rev !== COMMITS_CACHE_REV) return null;
    if (!Array.isArray(items)) return null;
    const y = Number(year ?? meta?.year ?? doc.year);
    if (Number.isFinite(y) && !isUsableCommitsSnapshot(items, y)) return null;
    return items;
  }
  if (endpoint === 'ticker') {
    const { scrubHubTickerLines } = require('./recruiting-visit-scrub');
    // Bare list snapshots (older hub-runtime) + { items } docs.
    const rawItems = Array.isArray(items)
      ? items
      : Array.isArray(doc)
        ? doc
        : null;
    const scrubbed = rawItems ? scrubHubTickerLines(rawItems) : null;
    if (!scrubbed || !scrubbed.length) return null;
    const rev = meta?.cacheRev || doc.cacheRev || null;
    // t24 = Season extra tick (1.0.35 is live in the App Store). Reject t23 plates.
    if (rev && rev !== TICKER_CACHE_REV) return null;
    return scrubbed;
  }
  if (
    endpoint === 'class-overview' ||
    endpoint === 'class-overview-all' ||
    endpoint === 'class-metrics' ||
    endpoint === 'bundle' ||
    endpoint === 'hero'
  ) {
    if (!Object.keys(spreadRest).length) return null;
    if (endpoint === 'class-overview' || endpoint === 'class-metrics') {
      const y = Number(year ?? meta?.year ?? doc.year);
      if (Number.isFinite(y) && !isUsableClassOverviewSnapshot(spreadRest, y)) return null;
    }
    if (endpoint === 'class-overview-all' && !isUsableClassOverviewAllSnapshot(spreadRest)) {
      return null;
    }
    if (endpoint === 'hero') {
      const y = Number(year ?? meta?.year ?? doc.year ?? spreadRest.year);
      if (
        Number.isFinite(y) &&
        spreadRest.classOverview &&
        !isUsableClassOverviewSnapshot(spreadRest.classOverview, y)
      ) {
        return null;
      }
      if (spreadRest.classOverviewAll && !isUsableClassOverviewAllSnapshot(spreadRest.classOverviewAll)) {
        return null;
      }
    }
    // Durable bundle/hero can outlive visit scrubs — strip denied UV stones on read.
    if (endpoint === 'bundle' || endpoint === 'hero') {
      const { scrubHubPayload } = require('./recruiting-visit-scrub');
      return scrubHubPayload(spreadRest);
    }
    return spreadRest;
  }
  return items ?? (Object.keys(spreadRest).length ? spreadRest : null);
}

/** Runtime hub-runtime first, then static deploy hub-snapshot — cold miss without rebuild. */
function readHubDiskSnapshot(endpoint, year) {
  if (!endpoint) return null;
  for (const filePath of snapshotFileCandidates(endpoint, year)) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const doc = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const value = parseHubSnapshotDoc(endpoint, doc, year);
      if (value != null) return value;
    } catch {
      /* try next */
    }
  }
  return null;
}

function writeHubDiskSnapshot(endpoint, year, value) {
  if (!endpoint || value == null) return false;
  const diskName =
    endpoint === 'class-metrics' ? 'class-overview' : endpoint;
  const isSpread =
    DURABLE_SPREAD_ENDPOINTS.has(endpoint) || DURABLE_SPREAD_ENDPOINTS.has(diskName);
  const isItems = DURABLE_ITEMS_ENDPOINTS.has(endpoint) || DURABLE_ITEMS_ENDPOINTS.has(diskName);
  if (!isSpread && !isItems) return false;
  try {
    const root = runtimeSnapshotRoot();
    const filePath =
      diskName === 'class-overview-all'
        ? path.join(root, 'class-overview-all.json')
        : year != null
          ? path.join(root, String(year), `${diskName}.json`)
          : null;
    if (!filePath) return false;
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const meta = {
      generatedAt: new Date().toISOString(),
      snapshot: true,
      endpoint: diskName,
      year: year ?? null,
      source: 'hub-runtime',
      ...(diskName === 'footprint' ? { cacheRev: FOOTPRINT_CACHE_REV } : {}),
      ...(diskName === 'commits' ? { cacheRev: COMMITS_CACHE_REV } : {}),
      ...(diskName === 'ticker' ? { cacheRev: TICKER_CACHE_REV } : {}),
      ...(diskName === 'class-overview' || diskName === 'class-overview-all' || diskName === 'class-metrics'
        ? { cacheRev: HUB_METRICS_CACHE_REV }
        : {}),
    };
    const valueMeta =
      value && typeof value === 'object' && value.meta && typeof value.meta === 'object' ? value.meta : {};
    const rest = isSpread && value && typeof value === 'object' ? { ...value } : value;
    if (isSpread && rest && typeof rest === 'object') delete rest.meta;
    const doc = isSpread
      ? { ok: true, status: 'ready', ...rest, meta: { ...valueMeta, ...meta } }
      : { ok: true, status: 'ready', meta, items: value };
    fs.writeFileSync(filePath, JSON.stringify(doc), 'utf8');
    return true;
  } catch (err) {
    console.warn('[recruiting-hub-cache] disk snapshot write failed', endpoint, err.message);
    return false;
  }
}

/** Map warm/serve cache keys → durable disk endpoint (+ year). */
function durableMetaForCacheKey(cacheKey) {
  if (!cacheKey || typeof cacheKey !== 'string') return null;
  let m = cacheKey.match(/^hub:elite:bundle:[^:]+:(\d+)$/);
  if (m) return { endpoint: 'bundle', year: Number(m[1]), spread: true };
  m = cacheKey.match(/^hub:elite:hero:(\d+)$/);
  if (m) return { endpoint: 'hero', year: Number(m[1]), spread: true };
  m = cacheKey.match(/^hub:elite:class-overview:[^:]+:(\d+)$/);
  if (m) return { endpoint: 'class-overview', year: Number(m[1]), spread: true };
  if (cacheKey === eliteClassOverviewAllCacheKey()) {
    return { endpoint: 'class-overview-all', year: null, spread: true };
  }
  m = cacheKey.match(/^hub:class:snapshot:[^:]+:(\d+)$/);
  if (m) return { endpoint: 'class-metrics', year: Number(m[1]), spread: true };
  m = cacheKey.match(/^hub:elite:commits:[^:]+:(\d+)$/);
  if (m) return { endpoint: 'commits', year: Number(m[1]), spread: false };
  m = cacheKey.match(/^hub:elite:commits:(\d+)$/);
  if (m) return { endpoint: 'commits', year: Number(m[1]), spread: false };
  m = cacheKey.match(/^hub:elite:ticker:[^:]+:(\d+)$/);
  if (m) return { endpoint: 'ticker', year: Number(m[1]), spread: false };
  m = cacheKey.match(/^hub:elite:ticker:(\d+)$/);
  if (m) return { endpoint: 'ticker', year: Number(m[1]), spread: false };
  m = cacheKey.match(/^hub:elite:footprint:[^:]+:(\d+)$/);
  if (m) return { endpoint: 'footprint', year: Number(m[1]), spread: true };
  m = cacheKey.match(/^hub:elite:footprint:(\d+)$/);
  if (m) return { endpoint: 'footprint', year: Number(m[1]), spread: true };
  return null;
}

function persistDurableCacheValue(cacheKey, value) {
  const meta = durableMetaForCacheKey(cacheKey);
  if (!meta) return false;
  return writeHubDiskSnapshot(meta.endpoint, meta.year, value);
}

/**
 * Open-cycle Class of 2028 prefers bundle.footprint. Dedicated /hub/footprint can be
 * healthy (Armani pin) while a stale nest stays at 0 commits — heal nest from the
 * dedicated plate before we serve or persist the bundle.
 */
function healBundleFootprintNest(value, year) {
  if (!value || typeof value !== 'object') return value;
  const y = Number(year);
  if (!Number.isFinite(y)) return value;
  const nest = value.footprint;
  if (isUsableFootprintSnapshot(nest, y)) return value;

  let healthy = null;
  try {
    healthy = hubCache.get(hubFootprintCacheKey(y));
  } catch {
    healthy = null;
  }
  if (!isUsableFootprintSnapshot(healthy, y)) {
    try {
      healthy = hubCache.getStale(hubFootprintCacheKey(y));
    } catch {
      /* optional */
    }
  }
  if (!isUsableFootprintSnapshot(healthy, y)) {
    try {
      healthy = readHubDiskSnapshot('footprint', y);
    } catch {
      healthy = null;
    }
  }
  if (!isUsableFootprintSnapshot(healthy, y)) return value;

  value.footprint = healthy;
  console.warn(
    `[recruiting-hub-cache] healed bundle.footprint nest for ${y} (was ${footprintStateCommitCount(nest)} commits → ${footprintStateCommitCount(healthy)})`
  );
  return value;
}

/**
 * Open-cycle Class of 2028 prefers bundle.commits. Dedicated /hub/commits can be
 * complete (Armani + Cyion) while a stale nest stays Armani-only — heal nest
 * from the dedicated plate before we serve or persist the bundle.
 */
function healBundleCommitsNest(value, year) {
  if (!value || typeof value !== 'object') return value;
  const y = Number(year);
  if (!Number.isFinite(y)) return value;
  const nest = value.commits;
  if (isUsableCommitsSnapshot(nest, y)) return value;

  let healthy = null;
  try {
    healthy = hubCache.get(hubCommitsCacheKey(y));
  } catch {
    healthy = null;
  }
  if (!isUsableCommitsSnapshot(healthy, y)) {
    try {
      healthy = hubCache.getStale(hubCommitsCacheKey(y));
    } catch {
      /* optional */
    }
  }
  if (!isUsableCommitsSnapshot(healthy, y)) {
    try {
      healthy = readHubDiskSnapshot('commits', y);
    } catch {
      healthy = null;
    }
  }
  if (!isUsableCommitsSnapshot(healthy, y)) return value;

  const before = Array.isArray(nest) ? nest.length : 0;
  value.commits = healthy;
  if (value.classOverview && typeof value.classOverview === 'object') {
    value.classOverview.commits = String(healthy.length);
  }
  console.warn(
    `[recruiting-hub-cache] healed bundle.commits nest for ${y} (was ${before} → ${healthy.length})`
  );
  return value;
}

function applyHealthyOverview(target, healthy) {
  if (!target || typeof target !== 'object' || !healthy || typeof healthy !== 'object') return;
  if (healthy.commits != null) target.commits = String(healthy.commits);
  if (healthy.avgRating != null) target.avgRating = String(healthy.avgRating);
  if (healthy.blueChip != null) target.blueChip = String(healthy.blueChip);
  if (healthy.classRank != null) target.classRank = String(healthy.classRank);
  if (healthy.commitLabel != null) target.commitLabel = String(healthy.commitLabel);
}

function healLockedCommitTicker(ticker, year, commits) {
  if (!Array.isArray(ticker)) return;
  const n = String(commits ?? '').trim();
  if (!n) return;
  const locked = new RegExp(`\\d+ commits locked for ${year}`);
  for (let i = 0; i < ticker.length; i += 1) {
    if (typeof ticker[i] === 'string' && locked.test(ticker[i])) {
      ticker[i] = ticker[i].replace(/\d+ commits locked/, `${n} commits locked`);
    }
  }
}

function readHealthyClassOverview(year) {
  const y = Number(year);
  if (!Number.isFinite(y)) return null;
  let healthy = null;
  try {
    healthy = hubCache.get(eliteClassOverviewCacheKey(y));
  } catch {
    healthy = null;
  }
  if (!isUsableClassOverviewSnapshot(healthy, y)) {
    try {
      healthy = hubCache.getStale(eliteClassOverviewCacheKey(y));
    } catch {
      /* optional */
    }
  }
  if (
    !isUsableClassOverviewSnapshot(healthy, y) ||
    isAugust2027ClassLine(healthy) ||
    isGrantWeek2027ClassLine(healthy)
  ) {
    try {
      healthy = readHubDiskSnapshot('class-overview', y);
    } catch {
      healthy = null;
    }
  }
  if (
    !isUsableClassOverviewSnapshot(healthy, y) ||
    isAugust2027ClassLine(healthy) ||
    isGrantWeek2027ClassLine(healthy)
  ) {
    return null;
  }
  return healthy;
}

/**
 * Hero strip + year tabs read classOverview / classOverviewAll. Dedicated
 * /hub/class-overview can already be 3 / 90.8 while a 2026/2027 plate still
 * paints 2028 as 1–2 commits — heal those nests before serve.
 */
function healOverviewNests(value, year) {
  if (!value || typeof value !== 'object') return value;
  const y = Number(year);
  if (Number.isFinite(y)) {
    const healthy = readHealthyClassOverview(y);
    if (healthy) {
      const nest = value.classOverview;
      const nestCount = classOverviewCommitCount(nest);
      const healthyCount = classOverviewCommitCount(healthy);
      if (!nest || typeof nest !== 'object') {
        value.classOverview = {
          classRank: healthy.classRank,
          blueChip: healthy.blueChip,
          commits: String(healthy.commits),
          commitLabel: healthy.commitLabel,
          avgRating: healthy.avgRating,
        };
      } else if (
        healthyOverviewCanReplace(nest, healthy) &&
        (!isUsableClassOverviewSnapshot(nest, y) ||
          healthyCount > nestCount ||
          String(nest.avgRating || '') !== String(healthy.avgRating || ''))
      ) {
        applyHealthyOverview(nest, healthy);
      }
      if (!isAugust2027ClassLine(healthy) && !isGrantWeek2027ClassLine(healthy)) {
        healLockedCommitTicker(value.ticker, y, healthy.commits);
      }
    }
  }

  const all = value.classOverviewAll;
  if (all && typeof all === 'object') {
    for (const key of Object.keys(all)) {
      const nestYear = Number(key);
      if (!Number.isFinite(nestYear)) continue;
      const nest = all[key];
      if (
        isUsableClassOverviewSnapshot(nest, nestYear) &&
        nestYear !== 2028 &&
        !isAugust2027ClassLine(nest) &&
        !isGrantWeek2027ClassLine(nest)
      ) {
        continue;
      }
      const healthy = readHealthyClassOverview(nestYear);
      if (!healthy) continue;
      if (!nest || typeof nest !== 'object') {
        all[key] = {
          classRank: healthy.classRank,
          blueChip: healthy.blueChip,
          commits: String(healthy.commits),
          commitLabel: healthy.commitLabel,
          avgRating: healthy.avgRating,
        };
        continue;
      }
      if (
        healthyOverviewCanReplace(nest, healthy) &&
        (!isUsableClassOverviewSnapshot(nest, nestYear) ||
          classOverviewCommitCount(healthy) > classOverviewCommitCount(nest) ||
          String(nest.avgRating || '') !== String(healthy.avgRating || ''))
      ) {
        applyHealthyOverview(nest, healthy);
      }
    }
  }
  return value;
}

function healBundleNests(value, year) {
  healBundleFootprintNest(value, year);
  healBundleCommitsNest(value, year);
  healOverviewNests(value, year);
  try {
    const { stripVerifiedUfCommitsFromHubPayload } = require('./recruiting-verified-commits');
    const stripped = stripVerifiedUfCommitsFromHubPayload(value);
    if (stripped.changed) Object.assign(value, stripped.value);
  } catch {
    /* optional */
  }
  return value;
}

function commitRowSlug(row) {
  return String(row?.id || row?.slug || '').toLowerCase();
}

function commitNatlRankFromRow(row) {
  const n = Number(row?.natlRank);
  if (Number.isFinite(n) && n > 0) return n;
  const m = String(row?.rankNote || row?.metaLine || '').match(/#(\d+)\s+natl/i);
  return m ? Number(m[1]) : 9999;
}

function sortCommitRowsByNatlRank(items) {
  if (!Array.isArray(items) || items.length < 2) return items;
  return items
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const rank = commitNatlRankFromRow(a.row) - commitNatlRankFromRow(b.row);
      if (rank) return rank;
      const rating = (Number(b.row?.rating) || 0) - (Number(a.row?.rating) || 0);
      if (rating) return rating;
      return a.index - b.index;
    })
    .map((entry) => entry.row);
}

/**
 * 2027 hub: keep the Royal flip on the hero line. Commit cards stay
 * national-rank order (Hiller #4, then Royal #7) — do not pin him first.
 */
function pinEastonRoyalHubSurface(value, year) {
  if (!value || typeof value !== 'object' || Number(year) !== 2027) return value;
  for (const key of ['commits', 'items']) {
    if (Array.isArray(value[key]) && value[key].length) {
      value[key] = sortCommitRowsByNatlRank(value[key]);
    }
  }
  const onBoard =
    (Array.isArray(value.commits) && value.commits.some((row) => commitRowSlug(row) === 'easton-royal')) ||
    (Array.isArray(value.items) && value.items.some((row) => commitRowSlug(row) === 'easton-royal'));
  if (onBoard && Array.isArray(value.movementFeed)) {
    const hasFeed = value.movementFeed.some(
      (row) =>
        commitRowSlug(row) === 'easton-royal' ||
        String(row?.id || '').toLowerCase() === 'commit-easton-royal'
    );
    if (!hasFeed) {
      value.movementFeed.unshift({
        id: 'commit-easton-royal',
        timestamp: '2026-10-11T16:49:31.000Z',
        name: 'Easton Royal',
        position: 'WR',
        class: 2027,
        event: 'commit',
        summary: 'Commits to Florida · 5★ WR · #7 natl',
        profileUrl: '/vault/recruiting/player/easton-royal',
      });
    }
  }
  if (typeof value.subtitle === 'string' || value.title === 'Florida Recruiting') {
    const { hubHeroSubtitle } = require('./recruiting-hub-elite');
    value.subtitle = hubHeroSubtitle(2027);
  }
  return value;
}

function isHubRoyalSurfaceKey(cacheKey) {
  const key = String(cacheKey || '');
  return (
    /^hub:elite:bundle:[^:]+:\d+$/.test(key) ||
    /^hub:elite:hero:\d+$/.test(key) ||
    /^hub:elite:commits:(?:[^:]+:)?\d+$/.test(key)
  );
}

function isHubClassLineKey(cacheKey) {
  const key = String(cacheKey || '');
  return (
    /^hub:class:snapshot:[^:]+:\d+$/.test(key) ||
    /^hub:elite:class-overview:[^:]+:\d+$/.test(key)
  );
}

function healCachedHubPayload(cacheKey, value) {
  if (!value || typeof value !== 'object') return value;
  const bundleYear = String(cacheKey || '').match(/^hub:elite:bundle:[^:]+:(\d+)$/);
  if (bundleYear) {
    healBundleNests(value, Number(bundleYear[1]));
    pinEastonRoyalHubSurface(value, Number(bundleYear[1]));
    return value;
  }
  const heroYear = String(cacheKey || '').match(/^hub:elite:hero:(\d+)$/);
  if (heroYear) {
    healOverviewNests(value, Number(heroYear[1]));
    pinEastonRoyalHubSurface(value, Number(heroYear[1]));
    return value;
  }
  const commitsYear = String(cacheKey || '').match(/^hub:elite:commits:(?:[^:]+:)?(\d+)$/);
  if (commitsYear) pinEastonRoyalHubSurface(value, Number(commitsYear[1]));
  const metricsYear = String(cacheKey || '').match(
    /^(?:hub:class:snapshot|hub:elite:class-overview):[^:]+:(\d+)$/
  );
  if (metricsYear) healOverviewNests(value, Number(metricsYear[1]));
  return value;
}

/** When a hub bundle is in hand, keep dedicated footprint GETs warm for Class tabs. */
function seedFootprintFromBundle(cacheKey, value) {
  const m = String(cacheKey || '').match(/^hub:elite:bundle:[^:]+:(\d+)$/);
  if (!m || !value || typeof value !== 'object') return;
  const year = Number(m[1]);
  healBundleNests(value, year);
  const footprint = value.footprint;
  if (!footprint || typeof footprint !== 'object') return;
  if (!Array.isArray(footprint.states) || !footprint.states.length) return;
  if (!isUsableFootprintSnapshot(footprint, year)) return;
  const fpKey = hubFootprintCacheKey(year);
  hubCache.set(fpKey, footprint);
  persistDurableCacheValue(fpKey, footprint);
}

/** Bundle warm must also fill dedicated footprint GETs (map Class 2027/2028 tabs). */
function cacheHubValue(cacheKey, value) {
  if (!cacheKey || value == null) return;
  healCachedHubPayload(cacheKey, value);
  hubCache.set(cacheKey, value);
  persistDurableCacheValue(cacheKey, value);
  seedFootprintFromBundle(cacheKey, value);
}

function getHubStatus() {
  // Once priority caches are hot, report ready even if a background refresh is running.
  // Stuck secondary warm was leaving status="warming" for minutes and slowing first paint UX.
  if (ready) return 'ready';
  if (warming) return 'warming';
  return 'building';
}

function getMeta() {
  const meta = {
    ready: isReady(),
    status: getHubStatus(),
    warming: warming && !ready,
    lastWarmAt,
    lastRefresh: lastWarmAt,
    lastWarmError,
    warmKeyCount,
    cacheSize: warmKeyCount,
    cacheTtlMs: HUB_CACHE_MS,
    buildTimeoutMs: BUILD_TIMEOUT_MS,
    bootWarm: bootWarmDecision,
  };
  // Cheap snapshot for /ready probe — avoids require()+I/O on the health path.
  try {
    global.__GV_HUB_META__ = meta;
  } catch {
    /* ignore */
  }
  return meta;
}

function isReady() {
  return ready;
}

function buildingResponse({ endpoint, year, cacheKey, metaExtra = {} }) {
  const now = new Date().toISOString();
  const body = {
    ok: true,
    status: 'building',
    meta: {
      generatedAt: now,
      lastUpdated: now,
      cacheKey,
      endpoint,
      year: year ?? null,
      cacheReason: warming ? 'warming' : 'cache_miss',
      hubReady: ready,
      ...metaExtra,
    },
    items: [],
  };
  if (endpoint === 'ticker') {
    try {
      const { attachLiveNowWeek } = require('./weekly-home-now');
      attachLiveNowWeek(body);
      // iOS 1.0.29 apiFetch throws on status:building and keeps last-good Season.
      if (Array.isArray(body.nowWeek) && body.nowWeek.length) {
        body.status = 'ready';
      }
    } catch {
      /* items-only fallback */
    }
  }
  return body;
}

function clearHubCache() {
  hubCache.clear();
  ready = false;
  warmKeyCount = 0;
  lastWarmError = null;
}

function removeHubCacheKeys(keys) {
  if (!Array.isArray(keys) || !keys.length) return 0;
  let removed = 0;
  for (const key of keys) {
    if (key) {
      hubCache.remove(key);
      removed += 1;
    }
  }
  if (removed > 0 && warmKeyCount > 0) {
    warmKeyCount = Math.max(0, warmKeyCount - removed);
  }
  return removed;
}

/**
 * Lite first-paint warm — class overview + hero + Class footprint/commits.
 * Footprint/commits must refresh on the ~25m warm-memory cron (no Codemagic) so
 * poisoned runtime plates cannot stick at 0 commits after a logic fix.
 * Full hub bundle is separate: buildHubBundle Promise.all was OOMing Render on boot.
 */
function priorityLiteWarmJobs(elite, years) {
  const jobs = [
    [eliteClassOverviewAllCacheKey(), () => elite.buildHubClassOverviewAll()],
  ];
  for (const year of years) {
    jobs.push([eliteClassOverviewCacheKey(year), () => elite.buildHubClassOverview(year)]);
    jobs.push([classSnapshotCacheKey(year), () => elite.buildHubClassOverview(year)]);
    jobs.push([`hub:elite:hero:${year}`, () => elite.buildHubHero(year)]);
    // Periodic Class tabs + home NOW ticker — API/data live without Codemagic.
    jobs.push([hubCommitsCacheKey(year), () => elite.buildHubCommits(year)]);
    jobs.push([hubFootprintCacheKey(year), () => elite.buildHubFootprint(year)]);
    jobs.push([hubTickerCacheKey(year), () => elite.buildHubTicker(year)]);
  }
  return jobs;
}

function bundleWarmJobs(elite, years) {
  const jobs = [];
  for (const year of years) {
    jobs.push([eliteBundleCacheKey(year), () => elite.buildHubBundle(year)]);
  }
  return jobs;
}

/** Fan-facing first paint — lite keys, then optional FutureCast marker job. */
function priorityWarmJobs(elite, years, { includeBundle = true } = {}) {
  const jobs = priorityLiteWarmJobs(elite, years);
  // FutureCast Lab warm is heavy — keep OFF priority unless explicitly enabled.
  if (process.env.HUB_BOOT_WARM_FUTURECAST === 'true') {
    jobs.push([
      'futurecast:lab:elite-warm',
      async () => {
        const { warmFuturecastLabCaches } = require('../api/futurecast/response-cache.ts');
        return warmFuturecastLabCaches([2027, 2028]);
      },
    ]);
  }
  if (includeBundle) {
    jobs.push(...bundleWarmJobs(elite, years));
  }
  return jobs;
}

function secondaryWarmJobs(elite, years) {
  const jobs = [
    [
      'hub:intel:high-priority',
      async () => {
        const gm2 = require('./gm2');
        const intelStore = require('./recruiting-intel-store');
        if (typeof intelStore.initIntelStore === 'function') {
          await intelStore.initIntelStore().catch(() => {});
        }
        return gm2.getPublicIntel({ limit: 50, subsystem: 'recruiting-hub' }).intel ?? [];
      },
    ],
    [
      'recruiting:movement',
      () => {
        const { buildRecruitingMovementIntelPayload } = require('../api/recruiting/movement-intel.ts');
        return buildRecruitingMovementIntelPayload();
      },
    ],
    [
      'hub:intel:beat',
      () => {
        const { buildBeatIntelItems } = require('./recruiting-ui-api');
        return buildBeatIntelItems(5);
      },
    ],
  ];

  for (const year of years) {
    jobs.push([`recruiting:battles:${year}`, () => elite.buildHubBattleBoard(year)]);
    jobs.push([
      `recruiting:battles-and-movement:${year}`,
      () => {
        const { buildBattlesAndMovement } = require('./recruiting-ui-api');
        return buildBattlesAndMovement(year);
      },
    ]);
    jobs.push([`recruiting:heat-index:${year}`, () => elite.buildHubHeatIndex(year)]);
    jobs.push([`recruiting:positions:v2:${year}`, () => elite.buildHubPositions(year)]);
    jobs.push([recruitingFootprintCacheKey(year), () => elite.buildHubFootprint(year)]);
    jobs.push([hubTickerCacheKey(year), () => elite.buildHubTicker(year)]);
    jobs.push([hubCommitsCacheKey(year), () => elite.buildHubCommits(year)]);
    jobs.push([`hub:elite:battles:${year}`, () => elite.buildHubBattles(year)]);
    jobs.push([`hub:elite:positions:v2:${year}`, () => elite.buildHubPositions(year)]);
    jobs.push([`hub:elite:heat-index:${year}`, () => elite.buildHubHeatIndex(year)]);
    jobs.push([`hub:elite:movement-feed:v3:${year}`, () => elite.buildHubMovementFeed(year)]);
    jobs.push([`hub:elite:battle-board:${year}`, () => elite.buildHubBattleBoard(year)]);
    jobs.push([hubFootprintCacheKey(year), () => elite.buildHubFootprint(year)]);
  }
  return jobs;
}

function yieldEventLoop() {
  return new Promise((resolve) => setImmediate(resolve));
}

/** Cheap lag sample — if setImmediate is already delayed, the dyno is starving. */
function measureEventLoopLagMs() {
  return new Promise((resolve) => {
    const started = Date.now();
    setImmediate(() => resolve(Date.now() - started));
  });
}

/** Yield + optional pause so Render's 5s /ready probe can land between warm jobs. */
function yieldForHealthProbe() {
  const pauseMs = Math.max(0, parseInt(process.env.HUB_WARM_YIELD_MS || '25', 10) || 25);
  return new Promise((resolve) => {
    setImmediate(() => {
      if (pauseMs <= 0) {
        resolve();
        return;
      }
      setTimeout(resolve, pauseMs);
    });
  });
}

async function runWarmJobBatch(jobs, timeoutMs, label) {
  let warmed = 0;
  for (const [key, fn] of jobs) {
    try {
      const value = await withTimeout(fn(), timeoutMs, key);
      cacheHubValue(key, value);
      warmed += 1;
      ready = true;
      warmKeyCount = Math.max(warmKeyCount, warmed);
      // Publish for /ready cheap probe (global.__GV_HUB_META__).
      getMeta();
    } catch (err) {
      console.warn(`[recruiting-hub-cache] ${label} skip`, key, err.message);
    }
    // Let Render /health + /ready + /api/login run between heavy builds.
    await yieldForHealthProbe();
  }
  return warmed;
}

async function warmEliteHubCaches(options = {}) {
  const { runHeavyJob } = require('./heavy-job-gate');
  return runHeavyJob('hub-warm', () => warmEliteHubCachesInner(options));
}

async function warmEliteHubCachesInner(options = {}) {
  if (warmInflight) return warmInflight;

  warming = true;
  lastWarmError = null;
  const years = options.years || DEFAULT_YEARS;
  const priorityOnly = options.priorityOnly === true;
  const secondaryOnly = options.secondaryOnly === true;
  const priorityLite = options.priorityLite === true;
  const bundleOnly = options.bundleOnly === true;
  const start = Date.now();
  let warmed = 0;

  warmInflight = (async () => {
  try {
    const elite = require('./recruiting-hub-elite');
    const priorityTimeout = Math.max(BUILD_TIMEOUT_MS * 3, 60_000);
    const bundleTimeout = Math.max(
      BUILD_TIMEOUT_MS * 4,
      parseInt(process.env.HUB_BUNDLE_BUILD_TIMEOUT_MS || '45000', 10) || 45000
    );

    if (bundleOnly) {
      const bundleWarmed = await runWarmJobBatch(
        bundleWarmJobs(elite, years),
        bundleTimeout,
        'bundle'
      );
      warmed += bundleWarmed;
      warming = false;
    } else if (!secondaryOnly) {
      // Lite first (hero/class) — never OOM the box before /ready can answer.
      const liteWarmed = await runWarmJobBatch(
        priorityLiteWarmJobs(elite, years),
        priorityTimeout,
        'priority-lite'
      );
      warmed += liteWarmed;
      warmKeyCount = Math.max(warmKeyCount, warmed);
      ready = warmKeyCount > 0;
      if (liteWarmed > 0) {
        lastWarmAt = new Date().toISOString();
        console.log(
          '[recruiting-hub-cache] priority-lite warm ready:',
          liteWarmed,
          'keys in',
          Date.now() - start,
          'ms'
        );
      }

      // Full priority / cron also warms bundles one year at a time after lite.
      if (!priorityLite) {
        const bundleWarmed = await runWarmJobBatch(
          bundleWarmJobs(elite, years),
          bundleTimeout,
          'bundle'
        );
        warmed += bundleWarmed;
      }

      // Unblock fan-facing "warming" status before slower secondary jobs finish.
      warming = false;
    }

    if (!priorityOnly && !priorityLite && !bundleOnly) {
      const secondaryWarmed = await runWarmJobBatch(
        secondaryWarmJobs(elite, years),
        BUILD_TIMEOUT_MS * 2,
        'secondary'
      );
      warmed += secondaryWarmed;
    }

    warmKeyCount = Math.max(warmKeyCount, warmed);
    ready = warmKeyCount > 0;
    if (warmed > 0 || ready) {
      lastWarmAt = new Date().toISOString();
    }
    console.log(
      '[recruiting-hub-cache] warm complete:',
      warmed,
      'keys in',
      Date.now() - start,
      'ms'
    );
  } catch (err) {
    lastWarmError = err.message;
    console.warn('[recruiting-hub-cache] warm failed:', err.message);
  } finally {
    warming = false;
    warmInflight = null;
  }

  return getMeta();
  })();

  return warmInflight;
}

let asyncWarmQueued = false;
let lastAsyncWarmAt = 0;
const ASYNC_WARM_DEBOUNCE_MS = parseInt(process.env.HUB_ASYNC_WARM_DEBOUNCE_MS || '120000', 10) || 120000;

/** Debounced priority-only warm — never stampede full rebuilds from member GETs. */
function scheduleAsyncWarm(options = {}) {
  if (warming || asyncWarmQueued) return;
  const now = Date.now();
  if (now - lastAsyncWarmAt < ASYNC_WARM_DEBOUNCE_MS) return;
  asyncWarmQueued = true;
  setImmediate(() => {
    lastAsyncWarmAt = Date.now();
    asyncWarmQueued = false;
    const warmOpts = options.priorityOnly === false ? options : { priorityOnly: true, ...options };
    warmEliteHubCaches(warmOpts).catch((err) => {
      console.warn('[recruiting-hub-cache] async warm failed:', err.message);
    });
  });
}

function startInflightBuild(cacheKey, builderFn, timeoutMs) {
  const existing = inflightBuilds.get(cacheKey);
  if (existing) return existing;

  const buildPromise = (async () => {
    const buildStart = Date.now();
    try {
      const value = await withTimeout(builderFn(), timeoutMs, cacheKey);
      const buildMs = Date.now() - buildStart;
      cacheHubValue(cacheKey, value);
      ready = true;
      warmKeyCount += 1;
      console.log(`[recruiting-hub-cache] build ${cacheKey} ${buildMs}ms hit=false`);
      return { value, buildMs };
    } finally {
      inflightBuilds.delete(cacheKey);
    }
  })();

  inflightBuilds.set(cacheKey, buildPromise);
  // Tier B GETs fire-and-forget this promise — attach a handler so timeouts
  // do not become unhandledRejection while cron/warm still await the same flight.
  buildPromise.catch((err) => {
    console.warn(
      '[recruiting-hub-cache] inflight build failed',
      cacheKey,
      err && err.message ? err.message : err
    );
  });
  return buildPromise;
}

async function serveCached(cacheKey, builderFn, options = {}) {
  const timeoutMs = options.timeoutMs ?? BUILD_TIMEOUT_MS;
  const noSync = hubGetNoSyncBuild();
  let stayGreen = false;
  try {
    stayGreen = require('./api-stay-green').isStayGreen();
  } catch {
    stayGreen = false;
  }
  if (options.force) {
    hubCache.remove(cacheKey);
  }
  const hit = options.force ? null : hubCache.get(cacheKey);
  if (hit != null) {
    // Older in-memory bundles predate footprint seeding — backfill on hit.
    // Also heal poisoned nest (0 commits while dedicated footprint is healthy).
    if (isHubRoyalSurfaceKey(cacheKey) || isHubClassLineKey(cacheKey)) {
      healCachedHubPayload(cacheKey, hit);
      persistDurableCacheValue(cacheKey, hit);
    }
    seedFootprintFromBundle(cacheKey, hit);
    if (!ready) {
      ready = true;
      warmKeyCount = Math.max(warmKeyCount, 1);
      getMeta();
    }
    return { status: 'ready', value: hit, hit: true, stale: false };
  }

  const stale = hubCache.getStale(cacheKey);
  if (stale != null) {
    if (isHubRoyalSurfaceKey(cacheKey) || isHubClassLineKey(cacheKey)) {
      healCachedHubPayload(cacheKey, stale);
      persistDurableCacheValue(cacheKey, stale);
    }
    seedFootprintFromBundle(cacheKey, stale);
    // Stay-green / no-sync: serve stale only. Do not rebuild from GET — cron owns refill.
    if (!stayGreen && !noSync) refreshCacheKey(cacheKey, builderFn, timeoutMs);
    if (!ready) {
      ready = true;
      warmKeyCount = Math.max(warmKeyCount, 1);
      getMeta();
    }
    return { status: 'ready', value: stale, hit: true, stale: true };
  }

  const diskFallback = options.diskFallback;
  if (diskFallback?.endpoint) {
    const diskValue = readHubDiskSnapshot(diskFallback.endpoint, diskFallback.year);
    const diskOk =
      diskValue != null &&
      (diskFallback.endpoint !== 'footprint' ||
        isUsableFootprintSnapshot(diskValue, diskFallback.year)) &&
      (diskFallback.endpoint !== 'commits' ||
        isUsableCommitsSnapshot(diskValue, diskFallback.year));
    if (diskOk) {
      // Seed memory so the next request is a hot hit. Cron warm-memory refreshes later.
      // Bundle disk hits also seed dedicated footprint keys for Class year tabs.
      if (
        diskFallback.endpoint === 'bundle' ||
        diskFallback.endpoint === 'hero' ||
        diskFallback.endpoint === 'commits' ||
        diskFallback.endpoint === 'class-metrics' ||
        diskFallback.endpoint === 'class-overview'
      ) {
        healCachedHubPayload(cacheKey, diskValue);
      }
      cacheHubValue(cacheKey, diskValue);
      ready = true;
      warmKeyCount = Math.max(warmKeyCount, 1);
      getMeta();
      if (!stayGreen && !noSync) refreshCacheKey(cacheKey, builderFn, timeoutMs);
      return { status: 'ready', value: diskValue, hit: true, stale: true, diskSnapshot: true };
    }
  }

  // Stay-green / App Review: never start a sync hub build on the request path.
  if (stayGreen) {
    return { status: 'building', hit: false, reason: 'api_stay_green' };
  }

  // Tier B+: GETs never start hub rebuilds (sync or background). Keepalive + fans were
  // stampeding buildHubBundle after every restart and crash-looping Render → 502.
  // Only cron warm-memory / hub-refresh / explicit warmEliteHubCaches refill memory.
  if (noSync) {
    // Home NOW ticker miss must not stay empty — schedule lite warm so t9 disk
    // rewrites, and iOS stops falling back to Capacitor seed.
    if (diskFallback?.endpoint === 'ticker') {
      scheduleAsyncWarm({ priorityLite: true, priorityOnly: true });
    }
    return { status: 'building', hit: false, reason: 'deferred_rebuild' };
  }

  // Legacy sync path (HUB_GET_NO_SYNC_BUILD=false only).
  try {
    const build = inflightBuilds.get(cacheKey) || startInflightBuild(cacheKey, builderFn, timeoutMs);
    const { value, buildMs } = await withTimeout(build, timeoutMs, cacheKey);
    return { status: 'ready', value, hit: false, stale: false, buildMs };
  } catch (err) {
    console.warn('[recruiting-hub-cache] build timeout/miss', cacheKey, err.message);
    scheduleAsyncWarm({ priorityOnly: true });
    return { status: 'building', hit: false, reason: err.message };
  }
}

function refreshCacheKey(cacheKey, builderFn, timeoutMs = BUILD_TIMEOUT_MS) {
  if (warming) return;
  setImmediate(() => {
    startInflightBuild(cacheKey, builderFn, timeoutMs).catch((err) => {
      console.warn('[recruiting-hub-cache] background refresh failed', cacheKey, err.message);
    });
  });
}

async function sendHubJson(res, { cacheKey, year, endpoint, builder, spread = false, hubMeta, timeoutMs, force = false }) {
  try {
    const { scheduleClosestCommitWarm } = require('../api/futurecast/response-cache.ts');
    scheduleClosestCommitWarm();
  } catch {
    /* boot / missing plate */
  }
  const result = await serveCached(cacheKey, builder, {
    timeoutMs,
    force,
    diskFallback: endpoint ? { endpoint, year } : null,
  });
  // Keep /ready hubMeta in sync whenever hub routes answer.
  const hubSnap = getMeta();
  if (result.status === 'building') {
    return res.status(200).json(buildingResponse({ endpoint, year, cacheKey }));
  }

  const meta = hubMeta({
    cacheKey,
    hubReady: isReady(),
    cacheHit: result.hit,
    cacheStale: result.stale ?? false,
    warmKeyCount: hubSnap.warmKeyCount,
    ...(result.diskSnapshot ? { diskSnapshot: true } : {}),
    ...(result.buildMs != null ? { buildMs: result.buildMs } : {}),
  });
  // Last-mile scrub so memory/disk poison never reaches iOS Home NOW / Movement.
  const { scrubHubPayload, scrubHubTickerLines } = require('./recruiting-visit-scrub');
  if (spread) {
    const value = scrubHubPayload(result.value);
    return res.json({ ok: true, status: 'ready', meta, ...value });
  }
  const items =
    endpoint === 'ticker' || (Array.isArray(result.value) && typeof result.value[0] === 'string')
      ? scrubHubTickerLines(result.value)
      : Array.isArray(result.value) && result.value[0] && typeof result.value[0] === 'object'
        ? scrubHubPayload(result.value)
        : result.value;
  if (endpoint === 'ticker') {
    try {
      const { attachLiveNowWeek } = require('./weekly-home-now');
      const body = attachLiveNowWeek({ ok: true, status: 'ready', meta, items });
      if (Array.isArray(body.nowWeek) && body.nowWeek.length) {
        return res.json(body);
      }
    } catch {
      /* items-only fallback */
    }
  }
  return res.json({ ok: true, status: 'ready', meta, items });
}

function scheduleBackgroundRefresh() {
  if (refreshTimer) return;
  // Emergency off: in-process lite warm every N minutes still starved /ready into
  // HTML 502 flaps (Aug 20). Cron hub-warm owns refill; set true to re-enable.
  if (process.env.HUB_BACKGROUND_REFRESH === 'false') {
    console.log('[recruiting-hub] background refresh disabled (HUB_BACKGROUND_REFRESH=false)');
    return;
  }
  refreshTimer = setInterval(() => {
    try {
      const pipelineGuards = require('./pipeline-guards');
      if (pipelineGuards.shouldSkipHeavyJob('hub-background-warm')) return;
    } catch {
      /* optional */
    }
    // Lite only — full warm/bundle was crash-looping Starter during background refresh.
    const years = parseWarmYears(process.env.HUB_BOOT_WARM_YEARS, [2027, 2028]);
    warmEliteHubCaches({ priorityLite: true, priorityOnly: true, years }).catch((err) => {
      console.warn('[recruiting-hub-cache] background refresh failed:', err.message);
    });
  }, REFRESH_MS);
  if (typeof refreshTimer.unref === 'function') refreshTimer.unref();
}

function parseWarmYears(raw, fallback) {
  const years = String(raw || '')
    .split(',')
    .map((y) => parseInt(y.trim(), 10))
    .filter((y) => Number.isFinite(y));
  return years.length ? years : fallback;
}

let spacedEliteUnlockTimer = null;
let spacedEliteQueued = false;
let spacedEliteGeneration = 0;
/** @type {ReturnType<typeof setTimeout>[]} */
let spacedEliteStepTimers = [];
/** @type {import('child_process').ChildProcess | null} */
let spacedEliteActiveChild = null;
/** Prevent overlapping fork workers (OOM → exit 143 crash loop). */
let spacedEliteWorkerChain = Promise.resolve();

function softGc() {
  try {
    if (typeof global.gc === 'function') global.gc();
  } catch {
    /* optional */
  }
}

function killSpacedEliteChild(reason) {
  const child = spacedEliteActiveChild;
  if (!child || child.killed) return;
  console.warn('[recruiting-hub] killing spaced worker', reason, 'pid', child.pid);
  try {
    child.kill('SIGKILL');
  } catch {
    /* ignore */
  }
  spacedEliteActiveChild = null;
}

/** Drop in-memory hub keys so HP/bundle can allocate; GETs fall back to hub-runtime disk. */
function releaseHubMemoryForHeavyStep(label) {
  try {
    const before = typeof hubCache.size === 'number' ? hubCache.size : warmKeyCount;
    clearHubCache();
    getMeta();
    console.log('[recruiting-hub] released hub memory before', label, 'was', before);
  } catch (err) {
    console.warn('[recruiting-hub] release hub memory failed', err.message);
  }
  softGc();
}

function restoreLiteAfterHeavy(years) {
  const liteYears = (years && years.length ? years : [2027, 2028]).filter((y) =>
    Number.isFinite(y)
  );
  return warmEliteHubCaches({ priorityLite: true, priorityOnly: true, years: liteYears })
    .then((meta) => {
      console.log('[recruiting-hub] lite restored after spaced heavy', meta?.warmKeyCount);
      return meta;
    })
    .catch((err) => {
      console.warn('[recruiting-hub] lite restore after spaced failed:', err.message);
    });
}

function spacedWarmForkEnabled() {
  return process.env.HUB_SPACED_WARM_FORK !== 'false';
}

/**
 * Run heavy warm in a child process so OOM kills the worker, not the API.
 * Worker writes disk; parent primes memory from disk.
 */
function runSpacedEliteWorker({ job, year }) {
  const { spawn } = require('child_process');
  const script = path.join(__dirname, '..', 'scripts', 'spaced-elite-warm-worker.js');
  const timeoutMs = Math.max(
    120000,
    parseInt(process.env.HUB_SPACED_WORKER_TIMEOUT_MS || '360000', 10) || 360000
  );
  // Serialize forks — hub-warm force-restart used to overlap 1.5GB children → cgroup OOM → 143.
  const run = () => {
    const pipelineGuards = require('./pipeline-guards');
    // Parent+child share the Pro cgroup. If parent is already hot, skip this fork tick
    // instead of risking exit 143 (/ready flaps for 15–30s).
    const parentRssLimit = Math.max(
      400,
      parseInt(process.env.HUB_SPACED_FORK_PARENT_RSS_MB || '850', 10) || 850
    );
    if (pipelineGuards.shouldSkipHeavyJob(`spaced-fork-${job}-${year}`, parentRssLimit)) {
      return Promise.resolve({ skipped: true, reason: 'parent_rss', job, year });
    }
    return new Promise((resolve, reject) => {
      // Cap child heap so OOM kills the worker, not gatorvault-api (Pro 4GB shared cgroup).
      // Default 1024 (was 1536): parent + child + lite restore still fit; override via env.
      const childHeapMb = Math.max(
        512,
        parseInt(process.env.HUB_SPACED_WORKER_MAX_OLD_SPACE_MB || '1024', 10) || 1024
      );
      // --import tsx so HP worker can require .ts modules (bundle is plain JS).
      const child = spawn(
        process.execPath,
        [
          `--max-old-space-size=${childHeapMb}`,
          '--import',
          'tsx',
          script,
          `--job=${job}`,
          `--year=${year}`,
        ],
        {
          env: {
            ...process.env,
            HUB_BUNDLE_SEQUENTIAL: 'true',
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        }
      );
      spacedEliteActiveChild = child;
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          /* ignore */
        }
        reject(new Error(`spaced worker ${job}:${year} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
      child.stdout.on('data', (chunk) => {
        stdout += String(chunk);
      });
      child.stderr.on('data', (chunk) => {
        stderr += String(chunk);
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        if (spacedEliteActiveChild === child) spacedEliteActiveChild = null;
        reject(err);
      });
      child.on('close', (code, signal) => {
        clearTimeout(timer);
        if (spacedEliteActiveChild === child) spacedEliteActiveChild = null;
        if (code === 0) {
          let parsed = null;
          try {
            const line = stdout.trim().split('\n').filter(Boolean).pop();
            parsed = line ? JSON.parse(line) : null;
          } catch {
            parsed = null;
          }
          resolve({ ok: true, job, year, code, parsed, stderr: stderr.slice(-500) });
          return;
        }
        reject(
          new Error(
            `spaced worker ${job}:${year} exit ${code}${signal ? `/${signal}` : ''}: ${stderr.slice(-400) || stdout.slice(-200)}`
          )
        );
      });
    });
  };

  const next = spacedEliteWorkerChain.then(run, run);
  spacedEliteWorkerChain = next.then(
    () => {},
    () => {}
  );
  return next;
}

function primeHubBundleFromDisk(year) {
  const value = readHubDiskSnapshot('bundle', year);
  if (!value) return false;
  const key = eliteBundleCacheKey(year);
  healBundleNests(value, year);
  hubCache.set(key, value);
  persistDurableCacheValue(key, value);
  seedFootprintFromBundle(key, value);
  ready = true;
  warmKeyCount = Math.max(warmKeyCount, 1);
  getMeta();
  return true;
}

function primeHpFromDisk(year) {
  const {
    readHighPriorityRuntime,
    primeFuturecastCache,
    highPriorityCacheKey,
  } = require('../api/futurecast/response-cache.ts');
  const value = readHighPriorityRuntime(year);
  if (!value) return false;
  primeFuturecastCache(highPriorityCacheKey(year), value);
  return true;
}

/**
 * After skip-boot-warm: fill memory from hub-runtime / hub-snapshot JSON only.
 * No elite rebuilds — keeps /ready fast while GET no-sync still has something to serve.
 * Boot path must NOT require FutureCast .ts (HP) — first-load transpile starved /ready ~15s.
 */
function primeLiteKeysFromDisk(years, options = {}) {
  const list = (years && years.length ? years : [2027, 2028]).filter((y) => Number.isFinite(y));
  const includeBundle = options.includeBundle !== false;
  const includeHp = options.includeHp === true; // off by default — heavy require
  const persist = options.persist === true; // off by default — already on disk
  let primed = 0;
  const tryPrime = (cacheKey, endpoint, year) => {
    const value = readHubDiskSnapshot(endpoint, year);
    if (value == null) return;
    if (endpoint === 'footprint' && !isUsableFootprintSnapshot(value, year)) return;
    if (endpoint === 'commits' && !isUsableCommitsSnapshot(value, year)) return;
    if (persist) {
      cacheHubValue(cacheKey, value);
    } else {
      if (
        endpoint === 'bundle' ||
        endpoint === 'hero' ||
        endpoint === 'class-overview' ||
        endpoint === 'class-metrics'
      ) {
        healCachedHubPayload(cacheKey, value);
      }
      hubCache.set(cacheKey, value);
      seedFootprintFromBundle(cacheKey, value);
    }
    primed += 1;
  };

  tryPrime(eliteClassOverviewAllCacheKey(), 'class-overview-all', null);
  for (const year of list) {
    tryPrime(eliteClassOverviewCacheKey(year), 'class-overview', year);
    tryPrime(classSnapshotCacheKey(year), 'class-metrics', year);
    tryPrime(`hub:elite:hero:${year}`, 'hero', year);
    tryPrime(hubCommitsCacheKey(year), 'commits', year);
    tryPrime(hubFootprintCacheKey(year), 'footprint', year);
    tryPrime(hubTickerCacheKey(year), 'ticker', year);
    if (includeBundle) tryPrime(eliteBundleCacheKey(year), 'bundle', year);
    if (includeHp) {
      try {
        if (primeHpFromDisk(year)) primed += 1;
      } catch {
        /* optional Lab seed */
      }
    }
  }

  if (primed > 0) {
    ready = true;
    warmKeyCount = Math.max(warmKeyCount, primed);
    lastWarmAt = new Date().toISOString();
  }
  getMeta();
  console.log('[recruiting-hub] primed lite keys from disk', {
    primed,
    years: list,
    includeBundle,
    includeHp,
    persist,
  });
  return primed;
}

/** Yield between keys so Render /ready can land during boot disk-prime. */
async function primeLiteKeysFromDiskAsync(years, options = {}) {
  const list = (years && years.length ? years : [2027, 2028]).filter((y) => Number.isFinite(y));
  const includeBundle = options.includeBundle !== false;
  const includeHp = options.includeHp === true;
  const persist = options.persist === true;
  let primed = 0;
  const steps = [];
  steps.push(['class-overview-all', eliteClassOverviewAllCacheKey(), 'class-overview-all', null]);
  for (const year of list) {
    steps.push(['class-overview', eliteClassOverviewCacheKey(year), 'class-overview', year]);
    steps.push(['class-metrics', classSnapshotCacheKey(year), 'class-metrics', year]);
    steps.push(['hero', `hub:elite:hero:${year}`, 'hero', year]);
    steps.push(['commits', hubCommitsCacheKey(year), 'commits', year]);
    steps.push(['footprint', hubFootprintCacheKey(year), 'footprint', year]);
    steps.push(['ticker', hubTickerCacheKey(year), 'ticker', year]);
    if (includeBundle) steps.push(['bundle', eliteBundleCacheKey(year), 'bundle', year]);
  }

  for (const [, cacheKey, endpoint, year] of steps) {
    const value = readHubDiskSnapshot(endpoint, year);
    if (
      value != null &&
      !(endpoint === 'footprint' && !isUsableFootprintSnapshot(value, year)) &&
      !(endpoint === 'commits' && !isUsableCommitsSnapshot(value, year))
    ) {
      if (persist) {
        cacheHubValue(cacheKey, value);
      } else {
        if (
          endpoint === 'bundle' ||
          endpoint === 'hero' ||
          endpoint === 'class-overview' ||
          endpoint === 'class-metrics'
        ) {
          healCachedHubPayload(cacheKey, value);
        }
        hubCache.set(cacheKey, value);
        seedFootprintFromBundle(cacheKey, value);
      }
      primed += 1;
      if (primed === 1 || primed % 3 === 0) {
        ready = true;
        warmKeyCount = Math.max(warmKeyCount, primed);
        getMeta();
      }
    }
    await yieldForHealthProbe();
  }

  if (includeHp) {
    for (const year of list) {
      try {
        if (primeHpFromDisk(year)) primed += 1;
      } catch {
        /* optional */
      }
      await yieldForHealthProbe();
    }
  }

  if (primed > 0) {
    ready = true;
    warmKeyCount = Math.max(warmKeyCount, primed);
    lastWarmAt = new Date().toISOString();
  }
  getMeta();
  console.log('[recruiting-hub] async primed lite keys from disk', { primed, years: list });
  return primed;
}

async function warmBundleViaWorker(year) {
  releaseHubMemoryForHeavyStep(`worker-bundle-${year}`);
  await runSpacedEliteWorker({ job: 'bundle', year });
  if (!primeHubBundleFromDisk(year)) {
    throw new Error(`bundle worker finished but disk snapshot missing for ${year}`);
  }
  softGc();
  return { ok: true, year, via: 'worker', job: 'bundle' };
}

async function warmHpViaWorker(year) {
  releaseHubMemoryForHeavyStep(`worker-hp-${year}`);
  await runSpacedEliteWorker({ job: 'hp', year });
  if (!primeHpFromDisk(year)) {
    throw new Error(`hp worker finished but disk snapshot missing for ${year}`);
  }
  softGc();
  return { ok: true, year, via: 'worker', job: 'hp' };
}

function clearSpacedEliteTimers() {
  for (const timer of spacedEliteStepTimers) {
    clearTimeout(timer);
  }
  spacedEliteStepTimers = [];
  if (spacedEliteUnlockTimer) {
    clearTimeout(spacedEliteUnlockTimer);
    spacedEliteUnlockTimer = null;
  }
}

/**
 * After lite is hot: warm HP then bundle one year at a time with large gaps.
 * Avoids the Promise.all / dual-year stampede that OOM'd Starter.
 */
function scheduleSpacedEliteFill(options = {}) {
  // Default: never stack chains (cron/boot overlap). force=true cancels pending steps + kills worker.
  if (spacedEliteQueued && options.force !== true) {
    return { ok: true, queued: true, already: true };
  }

  if (options.force === true) {
    killSpacedEliteChild('force-reschedule');
  }
  clearSpacedEliteTimers();
  spacedEliteQueued = true;
  const generation = ++spacedEliteGeneration;

  // Starter: default 2028-only. Dual-year HP+bundle after lite still OOM'd (~7 keys → restart).
  const years = (
    options.years ||
    parseWarmYears(process.env.HUB_SPACED_WARM_YEARS, [2028])
  )
    .slice()
    .filter((y) => Number.isFinite(y))
    .sort((a, b) => b - a); // newest first
  // Lab HP rebuild is opt-in — bundled seed keeps Lab elite without OOM risk.
  const includeLab =
    options.includeLab != null
      ? options.includeLab !== false
      : process.env.HUB_SPACED_WARM_LAB === 'true';
  const includeBundle = options.includeBundle !== false;
  // Floors beat stale Render dashboard env from older blueprint sync (60s/180s OOM'd).
  const startDelay = Math.max(
    180000,
    parseInt(process.env.HUB_SPACED_WARM_START_MS || '300000', 10) || 300000
  );
  const gapMs = Math.max(
    240000,
    parseInt(process.env.HUB_SPACED_WARM_GAP_MS || '300000', 10) || 300000
  );
  const rssLimit = parseInt(process.env.HUB_PRIORITY_WARM_RSS_MB || '520', 10) || 520;

  /** @type {Array<{ at: number, label: string, run: () => Promise<unknown> }>} */
  const steps = [];
  let at = Date.now() + startDelay;

  const useFork = spacedWarmForkEnabled();

  // Bundle before HP: recruiting hub elite first; Lab HP is the heavier RSS spike.
  if (includeBundle) {
    for (const year of years) {
      const y = year;
      steps.push({
        at,
        label: `hub-bundle:${y}`,
        run: async () => {
          const pipelineGuards = require('./pipeline-guards');
          if (pipelineGuards.shouldSkipHeavyJob(`spaced-bundle-${y}`, rssLimit)) {
            throw new Error(`RSS guard skipped spaced-bundle-${y}`);
          }
          if (useFork) {
            const { runHeavyJob } = require('./heavy-job-gate');
            return runHeavyJob(`hub-bundle-worker-${y}`, () => warmBundleViaWorker(y));
          }
          releaseHubMemoryForHeavyStep(`spaced-bundle-${y}`);
          return warmEliteHubCaches({ bundleOnly: true, years: [y] });
        },
      });
      at += gapMs;
    }
  }

  if (includeLab) {
    for (const year of years) {
      const y = year;
      steps.push({
        at,
        label: `futurecast-hp:${y}`,
        run: async () => {
          const pipelineGuards = require('./pipeline-guards');
          if (pipelineGuards.shouldSkipHeavyJob(`spaced-hp-${y}`, rssLimit)) {
            throw new Error(`RSS guard skipped spaced-hp-${y}`);
          }
          if (useFork) {
            const { runHeavyJob } = require('./heavy-job-gate');
            return runHeavyJob(`futurecast-hp-worker-${y}`, () => warmHpViaWorker(y));
          }
          const { runHeavyJob } = require('./heavy-job-gate');
          const { warmFuturecastHighPriorityCaches } = require('../api/futurecast/response-cache.ts');
          releaseHubMemoryForHeavyStep(`spaced-hp-${y}`);
          return runHeavyJob(`futurecast-hp-${y}`, () => warmFuturecastHighPriorityCaches([y]));
        },
      });
      at += gapMs;
    }
  }

  // Master board last — opt-in (full board rebuild is the heaviest Lab job).
  if (includeLab && process.env.HUB_SPACED_WARM_MASTER === 'true') {
    steps.push({
      at,
      label: 'futurecast-master-board',
      run: async () => {
        const pipelineGuards = require('./pipeline-guards');
        if (pipelineGuards.shouldSkipHeavyJob('spaced-master-board', rssLimit)) {
          throw new Error('RSS guard skipped spaced-master-board');
        }
        const { runHeavyJob } = require('./heavy-job-gate');
        releaseHubMemoryForHeavyStep('spaced-master-board');
        return runHeavyJob('futurecast-master-board', async () => {
          const { warmFuturecastMasterBoard } = require('../api/futurecast/response-cache.ts');
          return warmFuturecastMasterBoard();
        });
      },
    });
  }

  const liteRestoreYears = parseWarmYears(process.env.HUB_BOOT_WARM_YEARS, [2027, 2028]);

  bootWarmDecision = {
    ...(bootWarmDecision || {}),
    spacedElite: true,
    spacedSteps: steps.map((s) => ({ label: s.label, at: new Date(s.at).toISOString() })),
  };
  getMeta();

  console.log(
    '[recruiting-hub] spaced elite fill queued',
    steps.map((s) => s.label).join(' → '),
    'gapMs',
    gapMs
  );

  const lastLabel = steps.length ? steps[steps.length - 1].label : null;
  for (const step of steps) {
    const wait = Math.max(0, step.at - Date.now());
    const timer = setTimeout(() => {
      if (generation !== spacedEliteGeneration) return;
      console.log('[recruiting-hub] spaced step start', step.label);
      Promise.resolve()
        .then(() => step.run())
        .then((result) => {
          if (generation !== spacedEliteGeneration) return;
          console.log(
            '[recruiting-hub] spaced step done',
            step.label,
            result && result.warmed != null ? result : ''
          );
          getMeta();
          softGc();
          if (step.label === lastLabel) {
            return restoreLiteAfterHeavy(liteRestoreYears);
          }
          return null;
        })
        .catch((err) => {
          console.warn('[recruiting-hub] spaced step failed', step.label, err.message);
          if (step.label === lastLabel) {
            return restoreLiteAfterHeavy(liteRestoreYears);
          }
          return null;
        });
    }, wait);
    if (typeof timer.unref === 'function') timer.unref();
    spacedEliteStepTimers.push(timer);
  }

  // Allow a later re-queue after the chain would have finished.
  const unlockIn = startDelay + Math.max(1, steps.length) * gapMs + 60000;
  spacedEliteUnlockTimer = setTimeout(() => {
    if (generation === spacedEliteGeneration) {
      spacedEliteQueued = false;
    }
  }, unlockIn);
  if (typeof spacedEliteUnlockTimer.unref === 'function') spacedEliteUnlockTimer.unref();

  return { ok: true, queued: true, steps: steps.length, gapMs, years, generation };
}

function scheduleHubBootPipeline() {
  if (bootPipelineScheduled) {
    return getMeta();
  }
  bootPipelineScheduled = true;

  const pipelineGuards = require('./pipeline-guards');
  // Respect ALLOW_HEAVY — raw API_STAY_GREEN=true was blocking elite boot warm forever.
  let stayGreen = false;
  try {
    stayGreen = require('./api-stay-green').isStayGreen();
  } catch {
    stayGreen = process.env.API_STAY_GREEN === 'true';
  }

  // Elite: always keep the background re-warm timer. Hub GET no-sync cannot self-heal.
  scheduleBackgroundRefresh();

  // When GETs cannot rebuild (Tier B default), boot MUST warm or hub stays building forever.
  // Opt out only with HUB_BOOT_FORCE_WARM=false.
  const getNoSync = hubGetNoSyncBuild();
  const forceBootWarm =
    process.env.HUB_BOOT_FORCE_WARM !== 'false' &&
    (process.env.HUB_BOOT_FORCE_WARM === 'true' || getNoSync);
  const skipBootWarm =
    !forceBootWarm &&
    (process.env.HUB_BOOT_SKIP_WARM === 'true' ||
      stayGreen ||
      process.env.NODE_ENV === 'production');

  bootWarmDecision = {
    at: new Date().toISOString(),
    stayGreen,
    apiStayGreenEnv: process.env.API_STAY_GREEN || null,
    allowHeavy: process.env.API_STAY_GREEN_ALLOW_HEAVY === 'true',
    getNoSync,
    forceBootWarm,
    skipBootWarm,
    skipWarmEnv: process.env.HUB_BOOT_SKIP_WARM || null,
  };

  if (skipBootWarm) {
    console.log(
      '[recruiting-hub] boot warm skipped — rely on hub-warm / hub-refresh cron; background refresh every',
      REFRESH_MS,
      'ms',
      bootWarmDecision
    );
    // Disk prime only (no rebuild) so hubReady is not stuck "building" until :12/:42 cron.
    const seedYears = parseWarmYears(process.env.HUB_BOOT_WARM_YEARS, [2027, 2028]);
    const seedDelay = Math.max(
      2000,
      parseInt(process.env.HUB_DISK_PRIME_DELAY_MS || '4000', 10) || 4000
    );
    bootWarmDecision = {
      ...bootWarmDecision,
      diskPrimeScheduled: true,
      diskPrimeDelayMs: seedDelay,
      diskPrimeYears: seedYears,
    };
    getMeta();
    setTimeout(() => {
      primeLiteKeysFromDiskAsync(seedYears, {
        includeBundle: false,
        includeHp: false,
        persist: false,
      })
        .then((n) => {
          bootWarmDecision = {
            ...(bootWarmDecision || {}),
            diskPrimeDone: true,
            diskPrimeCount: n,
            diskPrimeAt: new Date().toISOString(),
          };
          getMeta();
        })
        .catch((err) => {
          console.warn('[recruiting-hub] disk prime failed:', err.message);
          bootWarmDecision = {
            ...(bootWarmDecision || {}),
            diskPrimeDone: false,
            diskPrimeError: err.message,
          };
          getMeta();
        });
    }, seedDelay);
    return;
  }

  // Deferred after listen so /ready stays cheap while priority caches refill.
  const bootDelay = Math.max(
    45000,
    parseInt(process.env.HUB_BOOT_WARM_DELAY_MS || '75000', 10) || 75000
  );
  const immediateWarm = process.env.HUB_BOOT_IMMEDIATE_WARM === 'true';
  const priorityRssLimit = parseInt(process.env.HUB_PRIORITY_WARM_RSS_MB || '520', 10) || 520;
  const bootYears = parseWarmYears(process.env.HUB_BOOT_WARM_YEARS, [2027, 2028]);
  const bootSecondary = process.env.HUB_BOOT_SECONDARY_WARM === 'true';
  // Lab/bundle on boot OOMed Render after lite succeeded — cron owns those.
  const bootLab = process.env.HUB_BOOT_WARM_LAB === 'true';
  const bootBundle = process.env.HUB_BOOT_BUNDLE_WARM === 'true';

  bootWarmDecision = {
    ...bootWarmDecision,
    bootDelayMs: immediateWarm ? 0 : bootDelay,
    bootYears,
    bootLab,
    bootBundle,
    bootSecondary,
    scheduled: true,
    priorityLite: true,
  };
  getMeta();

  const spacedElite =
    process.env.HUB_SPACED_ELITE_WARM !== 'false' || bootBundle || bootLab;

  const runPriorityWarm = () => {
    if (pipelineGuards.shouldSkipHeavyJob('hub-boot-priority-warm', priorityRssLimit)) {
      console.warn('[recruiting-hub] boot priority warm skipped — RSS guard');
      return;
    }
    console.log('[recruiting-hub] boot priority-lite warm start', { years: bootYears });
    // Lite first (hero/class). Spaced HP + sequential bundle follow to finish elite.
    warmEliteHubCaches({ priorityLite: true, priorityOnly: true, years: bootYears })
      .then((meta) => {
        console.log('[recruiting-hub] boot priority-lite warm complete', meta?.warmKeyCount);
        // Cheap Lab elite: prime HP from bundled/durable seed (no heavy rebuild).
        try {
          // Always include Closing Class 2027 — Top UF Targets / Flip Watch must
          // paint from durable seed even when spaced warm is Discovery-only.
          const yearsToPrime = [
            ...new Set([2027, ...parseWarmYears(process.env.HUB_SPACED_WARM_YEARS, [2028])]),
          ];
          for (const y of yearsToPrime) {
            if (primeHpFromDisk(y)) {
              console.log('[recruiting-hub] primed Lab HP from seed', y);
            }
          }
        } catch (err) {
          console.warn('[recruiting-hub] HP seed prime failed:', err.message);
        }
        // Deferred HP board-truth index (slim Map from players.json) — never from GET.
        // Off by default on boot — sync JSON.parse ~9MB blocked /ready into 502 loops.
        const healBoot = process.env.HP_HEAL_BOOT === 'true';
        if (healBoot) {
          const healDelay = Math.max(
            300000,
            parseInt(process.env.HP_HEAL_WARM_BOOT_DELAY_MS || '600000', 10) || 600000
          );
          setTimeout(() => {
            try {
              const { ensureHealPlayersWarm } = require('../api/futurecast/response-cache.ts');
              ensureHealPlayersWarm()
                .then(() => console.log('[recruiting-hub] HP heal players warm scheduled/done'))
                .catch((err) =>
                  console.warn('[recruiting-hub] HP heal players warm failed:', err.message)
                );
            } catch (err) {
              console.warn('[recruiting-hub] HP heal players warm skipped:', err.message);
            }
          }, healDelay);
        } else {
          console.log('[recruiting-hub] HP heal boot warm skipped — cron/manual owns players.json index');
        }
        if (spacedElite) {
          const spacedYears = parseWarmYears(process.env.HUB_SPACED_WARM_YEARS, [2028]);
          scheduleSpacedEliteFill({
            years: spacedYears,
            // Default OFF: HP worker still OOM'd the dyno; seed + GET disk keep Lab elite.
            includeLab: process.env.HUB_SPACED_WARM_LAB === 'true',
            includeBundle: process.env.HUB_SPACED_WARM_BUNDLE !== 'false',
          });
        }
      })
      .catch((err) => {
        console.warn('[recruiting-hub-cache] boot warm failed:', err.message);
      });
  };

  if (immediateWarm) {
    setImmediate(runPriorityWarm);
  } else {
    setTimeout(runPriorityWarm, bootDelay);
  }

  bootWarmDecision = {
    ...bootWarmDecision,
    spacedElite,
    spacedYears: parseWarmYears(process.env.HUB_SPACED_WARM_YEARS, [2028]),
    spacedGapMs: Math.max(
      240000,
      parseInt(process.env.HUB_SPACED_WARM_GAP_MS || '300000', 10) || 300000
    ),
    spacedStartMs: Math.max(
      180000,
      parseInt(process.env.HUB_SPACED_WARM_START_MS || '300000', 10) || 300000
    ),
  };

  // Heavy geo refresh stays optional / scheduled-jobs gated (not required for first paint).
  const refreshDelay = Math.max(
    bootDelay + 120000,
    parseInt(process.env.HUB_BOOT_REFRESH_DELAY_MS || String(bootDelay + 120000), 10) || bootDelay + 120000
  );
  if (pipelineGuards.scheduledJobsEnabled()) {
    setTimeout(() => {
      if (pipelineGuards.shouldSkipHeavyJob('hub-boot-refresh')) return;
      const { refreshRecruitingHubCaches } = require('./recruiting-hub-refresh');
      const geoBackfill = process.env.HUB_BOOT_GEO_BACKFILL === 'true';
      refreshRecruitingHubCaches({ geoBackfill, warmAfter: false })
        .then((result) => {
          console.log('[recruiting-hub] boot refresh complete:', result.enrichedPlayerCount, 'players');
        })
        .catch((err) => {
          console.warn('[recruiting-hub] boot refresh failed:', err.message);
        });
    }, refreshDelay);
  } else {
    console.log('[recruiting-hub] boot geo refresh skipped — X_SCHEDULED_JOBS_ENABLED is not true');
  }

  console.log(
    '[recruiting-hub] boot warm',
    immediateWarm ? 'immediate-priority' : `deferred-priority ${bootDelay}ms`,
    'years',
    bootYears.join(','),
    'lab',
    bootLab,
    'secondary',
    bootSecondary,
    '; background every',
    REFRESH_MS,
    'ms'
  );
}

module.exports = {
  hubCache,
  HUB_CACHE_MS,
  HUB_METRICS_CACHE_REV,
  FOOTPRINT_CACHE_REV,
  COMMITS_CACHE_REV,
  TICKER_CACHE_REV,
  classSnapshotCacheKey,
  eliteClassOverviewCacheKey,
  hubTickerCacheKey,
  eliteClassOverviewAllCacheKey,
  eliteBundleCacheKey,
  hubFootprintCacheKey,
  hubCommitsCacheKey,
  recruitingFootprintCacheKey,
  footprintStateCommitCount,
  isUsableFootprintSnapshot,
  isUsableCommitsSnapshot,
  isUsableClassOverviewSnapshot,
  isUsableClassOverviewAllSnapshot,
  isAugust2027ClassLine,
  isGrantWeek2027ClassLine,
  healBundleFootprintNest,
  healBundleCommitsNest,
  healOverviewNests,
  healBundleNests,
  pinEastonRoyalHubSurface,
  clearHubCache,
  removeHubCacheKeys,
  warmEliteHubCaches,
  scheduleAsyncWarm,
  serveCached,
  sendHubJson,
  buildingResponse,
  isReady,
  getMeta,
  scheduleBackgroundRefresh,
  scheduleHubBootPipeline,
  scheduleSpacedEliteFill,
  readHubDiskSnapshot,
  writeHubDiskSnapshot,
  persistDurableCacheValue,
  hubGetNoSyncBuild,
  primeLiteKeysFromDisk,
  primeLiteKeysFromDiskAsync,
  primeHpFromDisk,
  measureEventLoopLagMs,
};
