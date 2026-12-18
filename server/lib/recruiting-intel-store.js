/**
 * Recruiting intel DB — visits, predictions, trending beat intel.
 * Dedupe key: player_id + event_type + timestamp (via commit-fingerprint.intelFingerprint).
 */
const fs = require('fs');
const path = require('path');
const { intelFingerprint, feedDedupeKeyForIntel } = require('./commit-fingerprint');
const { isVisitEventType } = require('./gv-classification');

const { resolveRecruitingJsonDir } = require('./recruiting-data-dir');
function intelPath() {
  return path.join(resolveRecruitingJsonDir(), 'intel.json');
}
const INTEL_PATH = intelPath();
const persistence = require('./recruiting-intel-persistence');

/** In-memory doc — primary read path; synced to Postgres when DATABASE_URL is set. */
let memoryDoc = null;
let persistChain = Promise.resolve();
let initPromise = null;
/** True after initIntelStore finishes — postgres writes are blocked until then. */
let storeReady = false;

function nowIso() {
  return new Date().toISOString();
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function loadIntelDocFromJson() {
  return readJson(INTEL_PATH, { version: 1, updatedAt: null, items: [] });
}

function queuePostgresUpsert(item) {
  if (!persistence.isEnabled() || !storeReady || !item?.fingerprint) return;
  persistChain = persistChain
    .then(() => persistence.upsertItem(item))
    .catch((err) => console.warn('[intel-store] postgres upsert failed:', err.message));
}

function queuePostgresUpsertMany(items) {
  if (!persistence.isEnabled() || !storeReady || !items?.length) return;
  for (const item of items) queuePostgresUpsert(item);
}

function queuePostgresDeleteFingerprints(fingerprints) {
  if (!persistence.isEnabled() || !storeReady || !fingerprints?.length) return;
  const fps = fingerprints.filter(Boolean);
  if (!fps.length) return;
  persistChain = persistChain
    .then(() => persistence.deleteFingerprints(fps))
    .catch((err) => console.warn('[intel-store] postgres delete failed:', err.message));
}

function saveIntelDoc(doc) {
  doc.updatedAt = nowIso();
  memoryDoc = doc;
  writeJson(INTEL_PATH, doc);
  return doc;
}

function loadIntelDoc() {
  if (memoryDoc) return memoryDoc;
  memoryDoc = loadIntelDocFromJson();
  return memoryDoc;
}

/** Boot: load Postgres intel (durable) or seed Postgres from JSON. */
async function initIntelStore() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      if (!persistence.isEnabled()) {
        memoryDoc = loadIntelDocFromJson();
        return { mode: 'json', count: (memoryDoc.items || []).length, storeReady: true };
      }
      await persistence.ensureTable();
      const [fromDb, dbCount] = await Promise.all([persistence.loadAll(), persistence.countAll()]);
      if (fromDb.length > 0) {
        memoryDoc = { version: 1, updatedAt: nowIso(), items: fromDb };
        writeJson(INTEL_PATH, memoryDoc);
        if (dbCount > fromDb.length) {
          console.warn(
            `[intel-store] postgres load truncated: ${fromDb.length}/${dbCount} rows — raise loadAll limit if needed`
          );
        }
        return { mode: 'postgres', count: fromDb.length, dbCount, storeReady: true };
      }
      const jsonDoc = loadIntelDocFromJson();
      if (jsonDoc.items?.length) {
        await persistence.replaceAll(jsonDoc.items);
        memoryDoc = jsonDoc;
        return { mode: 'postgres-seeded-from-json', count: jsonDoc.items.length, storeReady: true };
      }
      memoryDoc = { version: 1, updatedAt: nowIso(), items: [] };
      return { mode: 'postgres-empty', count: 0, storeReady: true };
    } finally {
      storeReady = true;
    }
  })();
  return initPromise;
}

async function getIntelStoreDiagnostics() {
  const doc = loadIntelDoc();
  const memoryCount = (doc.items || []).length;
  const info = {
    ...persistence.getStoreInfo(),
    storeReady,
    memoryCount,
    initComplete: !!initPromise
  };
  if (persistence.isEnabled()) {
    try {
      info.postgresCount = await persistence.countAll();
    } catch (err) {
      info.postgresCountError = err.message;
    }
  }
  return info;
}

async function flushIntelStore() {
  await persistChain;
}

function inferUfRelevant(raw = {}) {
  if (raw.ufRelevant === false) return false;

  const beatFilters = require('./beat-writer-filters');
  const detail = String(raw.detail || raw.text || raw.summary || '');
  const post = {
    handle: raw.sourceHandle || raw.source_handle || null,
    text: detail,
    summary: raw.summary || null,
    title: raw.title || null,
  };

  if (beatFilters.mentionsOtherProgramWithoutUf(detail)) return false;
  if (beatFilters.passesStrictUfOnlyFilter(post, detail)) return true;

  return false;
}

function normalizeIntel(raw) {
  const playerId = String(raw.playerId || raw.on3Id || raw.player_id || '').trim();
  const eventType = String(raw.eventType || raw.event_type || '').trim().toLowerCase();
  const timestamp = raw.timestamp || raw.visitStart || raw.reportedAt || raw.createdAt || nowIso();
  const fingerprint = raw.fingerprint || intelFingerprint(playerId, eventType, timestamp);
  const detail = raw.detail || raw.summary || raw.text || '';
  const visitDates =
    raw.visitDates ||
    (raw.visitStart && raw.visitEnd ? `${raw.visitStart} to ${raw.visitEnd}` : raw.visitStart || null);

  return {
    id: raw.id || `intel_${playerId}_${eventType}_${normalizeIntelTimestampDay(timestamp)}`,
    playerId,
    playerSlug: raw.playerSlug || raw.player_slug || null,
    playerName: raw.playerName || raw.player_name || null,
    classYear: raw.classYear || raw.class_year || null,
    pos: raw.pos || null,
    eventType,
    status: raw.status || null,
    visitStart: raw.visitStart || null,
    visitEnd: raw.visitEnd || null,
    visitDates,
    timestamp,
    source: raw.source || 'manual',
    sourceHandle: raw.sourceHandle || raw.source_handle || null,
    sourceType: raw.sourceType || raw.source_type || null,
    detail,
    text: raw.text || detail,
    ufRelevant: inferUfRelevant(raw),
    reportedAt: raw.reportedAt || nowIso(),
    fingerprint,
    alertPosted: !!raw.alertPosted,
    xPostQueued: !!raw.xPostQueued,
    xPosted: !!raw.xPosted,
    analystName: raw.analystName || raw.analyst_name || null,
    confidencePct: raw.confidencePct != null ? Number(raw.confidencePct) : raw.confidence_pct != null ? Number(raw.confidence_pct) : null,
    stars: raw.stars != null ? Number(raw.stars) : null,
    natlRank: raw.natlRank != null ? Number(raw.natlRank) : raw.natl_rank != null ? Number(raw.natl_rank) : null,
    school: raw.school || null,
    highSchool: raw.highSchool || raw.high_school || null,
    hometownState: raw.hometownState || raw.hometown_state || null,
    ufRpmPct: raw.ufRpmPct != null ? Number(raw.ufRpmPct) : raw.uf_rpm_pct != null ? Number(raw.uf_rpm_pct) : null,
    htWt: raw.htWt || raw.ht_wt || null,
    articleUrl: raw.articleUrl || raw.article_url || null,
    rivalsPickKey: raw.rivalsPickKey || raw.rivals_pick_key || null,
    predictionSchool: raw.predictionSchool || raw.prediction_school || null,
    priorConfidencePct:
      raw.priorConfidencePct != null
        ? Number(raw.priorConfidencePct)
        : raw.prior_confidence_pct != null
          ? Number(raw.prior_confidence_pct)
          : null,
    movementDelta:
      raw.movementDelta != null
        ? Number(raw.movementDelta)
        : raw.movement_delta != null
          ? Number(raw.movement_delta)
          : null,
    identityConfirmed: !!raw.identityConfirmed,
    identityConfirmationMode: raw.identityConfirmationMode || raw.identity_confirmation_mode || null,
    identityConfirmedAt: raw.identityConfirmedAt || raw.identity_confirmed_at || null,
    identitySources: raw.identitySources || raw.identity_sources || null,
    cancelledSchool: raw.cancelledSchool || raw.cancelled_school || null,
    nextVisitSchool: raw.nextVisitSchool || raw.next_visit_school || null,
    resolutionStatus: raw.resolutionStatus || raw.resolution_status || null,
    missingFields: Array.isArray(raw.missingFields) ? raw.missingFields : raw.missing_fields || null,
    resolutionAttemptedAt: raw.resolutionAttemptedAt || raw.resolution_attempted_at || null,
    surfaced: raw.surfaced !== false && raw.resolutionStatus !== 'needs_resolution',
    createdAt: raw.createdAt || nowIso()
  };
}

function normalizeIntelTimestampDay(ts) {
  const d = new Date(ts);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return String(ts).trim().slice(0, 10);
}

function listIntel({ limit = 100, since = null, eventType = null } = {}) {
  const doc = loadIntelDoc();
  let items = [...(doc.items || [])];
  if (eventType) items = items.filter((i) => i.eventType === eventType);
  if (since) {
    const cutoff = new Date(since).getTime();
    items = items.filter((i) => new Date(i.reportedAt || i.createdAt).getTime() >= cutoff);
  }
  items.sort((a, b) => new Date(b.reportedAt || b.createdAt) - new Date(a.reportedAt || a.createdAt));
  return items.slice(0, limit);
}

function getHistoryForPlayer(playerIdOrSlug, { limit = 20 } = {}) {
  const key = String(playerIdOrSlug || '').toLowerCase();
  if (!key) return [];
  const doc = loadIntelDoc();
  return (doc.items || [])
    .filter(
      (i) =>
        String(i.playerSlug || '').toLowerCase() === key ||
        String(i.playerId || '').toLowerCase() === key ||
        String(i.id || '').toLowerCase() === key
    )
    .sort((a, b) => new Date(b.reportedAt || b.createdAt) - new Date(a.reportedAt || a.createdAt))
    .slice(0, limit);
}

function hasIntelFingerprint(fp) {
  if (!fp) return false;
  const doc = loadIntelDoc();
  return (doc.items || []).some((i) => i.fingerprint === fp);
}

function getIntelByFingerprint(fp) {
  if (!fp) return null;
  const doc = loadIntelDoc();
  return (doc.items || []).find((i) => i.fingerprint === fp) || null;
}

function saveNeedsResolution(raw) {
  const row = normalizeIntel({
    ...raw,
    resolutionStatus: 'needs_resolution',
    surfaced: false,
    identityConfirmed: false
  });
  row.missingFields = Array.isArray(raw.missingFields) ? raw.missingFields : [];
  row.resolutionAttemptedAt = raw.resolutionAttemptedAt || nowIso();
  if (!row.fingerprint) {
    throw new Error('Could not compute needs_resolution fingerprint');
  }

  const doc = loadIntelDoc();
  doc.items = doc.items || [];
  const idx = doc.items.findIndex((i) => i.fingerprint === row.fingerprint);
  if (idx >= 0) {
    doc.items[idx] = { ...doc.items[idx], ...row, updatedAt: nowIso() };
    saveIntelDoc(doc);
    queuePostgresUpsert(doc.items[idx]);
    return Promise.resolve({ item: doc.items[idx], created: false, duplicate: true, needs_resolution: true });
  }

  doc.items.unshift(row);
  saveIntelDoc(doc);
  queuePostgresUpsert(row);
  return Promise.resolve({ item: row, created: true, duplicate: false, needs_resolution: true, player: null });
}

function listNeedsResolution({ limit = 50 } = {}) {
  const doc = loadIntelDoc();
  return (doc.items || [])
    .filter((i) => i.resolutionStatus === 'needs_resolution')
    .slice(0, limit);
}

function addIntel(raw) {
  const gm2 = require('./gm2');
  const decision = gm2.ingestIntel(raw, { subsystem: 'intel-store' });
  if (decision.action === 'reject' || decision.action === 'quarantine') {
    return Promise.resolve({
      item: null,
      created: false,
      skipped: true,
      reason: decision.reason,
      gm2: decision
    });
  }
  if (decision.action === 'needs_resolution') {
    return saveNeedsResolution({ ...raw, ...decision.normalized });
  }
  raw = { ...raw, ...decision.normalized };

  const row = normalizeIntel(raw);
  if (row.resolutionStatus === 'needs_resolution') {
    return saveNeedsResolution(raw);
  }
  if (!row.playerId || !row.eventType) {
    throw new Error('Intel requires playerId and eventType');
  }
  if (!row.fingerprint) {
    throw new Error('Could not compute intel fingerprint');
  }
  if (isVisitEventType(row.eventType) && /commit/i.test(String(row.status || ''))) {
    throw new Error('Visit intel cannot be labeled as a commit');
  }

  const doc = loadIntelDoc();
  doc.items = doc.items || [];
  const existing = doc.items.find((i) => i.fingerprint === row.fingerprint);
  if (existing) {
    return Promise.resolve({ item: existing, created: false, duplicate: true, player: null });
  }

  doc.items.unshift(row);
  saveIntelDoc(doc);
  queuePostgresUpsert(row);

  if (isVisitEventType(row.eventType)) {
    const store = require('./recruiting-store');
    return store.upsertTargetFromVisitIntel(row).then((player) => ({
      item: row,
      created: true,
      duplicate: false,
      player
    }));
  }

  if (row.eventType === 'prediction' || row.eventType === 'prediction_change' || row.eventType === 'rivals_futurecast') {
    const store = require('./recruiting-store');
    return store.upsertTargetFromVisitIntel(row).then((player) => ({
      item: row,
      created: true,
      duplicate: false,
      player
    }));
  }

  return Promise.resolve({ item: row, created: true, duplicate: false, player: null });
}

function markIntelXPostQueued(idOrFingerprint, { queueItemId } = {}) {
  const xStore = require('./x-autoposter-store');
  const doc = loadIntelDoc();
  const idx = doc.items.findIndex((i) => i.id === idOrFingerprint || i.fingerprint === idOrFingerprint);
  if (idx < 0) return null;

  const intel = doc.items[idx];
  const hasQueueItem =
    (queueItemId && xStore.loadQueue().items.some((i) => i.id === queueItemId)) ||
    xStore.hasActiveQueueItemForIntel(intel.id) ||
    xStore.hasActiveQueueItemForIntel(intel.fingerprint);

  if (!hasQueueItem) {
    console.warn(
      `[intel-store] refused markIntelXPostQueued — no durable queue item for ${intel.id || intel.fingerprint}`
    );
    return null;
  }

  doc.items[idx] = { ...doc.items[idx], xPostQueued: true, alertPosted: true };
  saveIntelDoc(doc);
  queuePostgresUpsert(doc.items[idx]);
  return doc.items[idx];
}

function markIntelXPosted(idOrFingerprint, { tweetId = null, tweetUrl = null } = {}) {
  const doc = loadIntelDoc();
  const idx = doc.items.findIndex((i) => i.id === idOrFingerprint || i.fingerprint === idOrFingerprint);
  if (idx < 0) return null;
  doc.items[idx] = {
    ...doc.items[idx],
    xPosted: true,
    xPostedAt: nowIso(),
    xPostTweetId: tweetId || doc.items[idx].xPostTweetId || null,
    xPostTweetUrl: tweetUrl || doc.items[idx].xPostTweetUrl || null
  };
  saveIntelDoc(doc);
  queuePostgresUpsert(doc.items[idx]);
  return doc.items[idx];
}

function resetIntelPostedForPlayer(playerSlug, { fingerprint = null } = {}) {
  const key = String(playerSlug || '')
    .trim()
    .toLowerCase();
  if (!key) return 0;
  const doc = loadIntelDoc();
  let changed = 0;
  doc.items = (doc.items || []).map((item) => {
    if (String(item.playerSlug || '').trim().toLowerCase() !== key) return item;
    if (fingerprint && item.fingerprint !== fingerprint) return item;
    if (!item.xPosted && !item.xPostQueued) return item;
    changed += 1;
    const next = { ...item, xPosted: false, xPostQueued: false };
    delete next.xPostedAt;
    delete next.xPostTweetId;
    delete next.xPostTweetUrl;
    delete next.xPostQueueClearedReason;
    queuePostgresUpsert(next);
    return next;
  });
  if (changed) saveIntelDoc(doc);
  return changed;
}

function clearIntelXPostQueued(idOrFingerprint, reason = 'queue_missing') {
  const doc = loadIntelDoc();
  const idx = doc.items.findIndex((i) => i.id === idOrFingerprint || i.fingerprint === idOrFingerprint);
  if (idx < 0) return null;
  if (!doc.items[idx].xPostQueued) return doc.items[idx];
  doc.items[idx] = { ...doc.items[idx], xPostQueued: false, xPostQueueClearedReason: reason };
  saveIntelDoc(doc);
  queuePostgresUpsert(doc.items[idx]);
  return doc.items[idx];
}

/** Clear xPostQueued flags that have no matching queue row (ghost queued intel). */
function reconcileGhostQueuedIntel() {
  const xStore = require('./x-autoposter-store');
  const queueDoc = xStore.loadQueue();
  const doc = loadIntelDoc();
  let cleared = 0;
  const changed = [];
  doc.items = (doc.items || []).map((item) => {
    if (!item.xPostQueued) return item;
    const hasMatch = queueDoc.items.some(
      (q) =>
        (q.sourceIntelId === item.id || q.intelFingerprint === item.fingerprint) &&
        ['pending', 'sent', 'failed', 'skipped_duplicate'].includes(q.status)
    );
    if (hasMatch) return item;
    cleared += 1;
    const next = { ...item, xPostQueued: false, xPostQueueClearedReason: 'reconcile_ghost' };
    changed.push(next);
    return next;
  });
  if (cleared) {
    saveIntelDoc(doc);
    queuePostgresUpsertMany(changed);
  }
  if (cleared) console.warn(`[intel-store] reconciled ${cleared} ghost xPostQueued flag(s)`);
  return { cleared };
}

function updateIntelIdentity(idOrFingerprint, patch) {
  if (!idOrFingerprint || !patch || typeof patch !== 'object') return null;
  const doc = loadIntelDoc();
  const idx = doc.items.findIndex((i) => i.id === idOrFingerprint || i.fingerprint === idOrFingerprint);
  if (idx < 0) return null;

  const row = { ...doc.items[idx] };
  const allowed = [
    'playerName',
    'playerSlug',
    'playerId',
    'stars',
    'pos',
    'classYear',
    'highSchool',
    'hometownState',
    'school',
    'natlRank',
    'ufRpmPct',
    'htWt',
    'identityConfirmed',
    'identityConfirmationMode',
    'identityConfirmedAt',
    'identitySources'
  ];

  for (const key of allowed) {
    if (patch[key] != null && patch[key] !== '') row[key] = patch[key];
  }

  doc.items[idx] = row;
  saveIntelDoc(doc);
  queuePostgresUpsert(row);
  return row;
}

function getIntelForPlayer({ playerId, playerSlug, playerName } = {}) {
  const doc = loadIntelDoc();
  const slug = String(playerSlug || '').toLowerCase();
  const nameKey = String(playerName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const pid = String(playerId || '').trim();

  return (doc.items || []).filter((i) => {
    if (pid && String(i.playerId) === pid) return true;
    if (slug && String(i.playerSlug || '').toLowerCase() === slug) return true;
    if (nameKey && String(i.playerName || '').toLowerCase().replace(/[^a-z0-9]/g, '') === nameKey) return true;
    return false;
  });
}

async function purgeIneligibleIntel() {
  await initIntelStore().catch(() => {});
  const prefilter = require('./beat-intel-prefilter');
  const doc = loadIntelDoc();
  const removed = [];
  const kept = [];
  for (const item of doc.items || []) {
    if (await prefilter.shouldSurfaceRecruitingIntel(item)) {
      kept.push(item);
    } else {
      removed.push(item);
    }
  }
  if (removed.length) {
    doc.items = kept;
    saveIntelDoc(doc);
    queuePostgresDeleteFingerprints(removed.map((i) => i.fingerprint).filter(Boolean));
  }
  return {
    removed: removed.length,
    fingerprints: removed.map((i) => i.fingerprint).filter(Boolean),
    ids: removed.map((i) => i.id).filter(Boolean)
  };
}

function removeIntelMatching(predicate) {
  const doc = loadIntelDoc();
  const removed = [];
  const kept = [];
  for (const item of doc.items || []) {
    if (predicate(item)) removed.push(item);
    else kept.push(item);
  }
  if (removed.length) {
    doc.items = kept;
    saveIntelDoc(doc);
    queuePostgresDeleteFingerprints(removed.map((i) => i.fingerprint).filter(Boolean));
  }
  return { removed: removed.length, kept: kept.length, removedItems: removed };
}

function getUnqueuedIntel({ maxAgeMs = 7 * 86400000, limit = null } = {}) {
  const cutoff = Date.now() - maxAgeMs;
  const doc = loadIntelDoc();
  const rows = (doc.items || [])
    .filter((i) => {
      if (i.resolutionStatus === 'needs_resolution') return false;
      if (i.xPostQueued) return false;
      if (i.xPosted) return false;
      const ts = new Date(i.reportedAt || i.createdAt).getTime();
      if (!Number.isFinite(ts) || ts < cutoff) return false;
      if (i.eventType === 'prediction' || i.eventType === 'prediction_change') {
        const eligibility = require('./rivals-prediction-eligibility');
        const isRivalsPm =
          i.rivalsPickKey || /rivals|futurecast|prediction machine|rivals_pm/i.test(String(i.source || i.status || ''));
        if (isRivalsPm && !eligibility.isTodayOrNewer(i.timestamp || i.reportedAt || i.createdAt)) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.reportedAt || b.createdAt) - new Date(a.reportedAt || a.createdAt));
  if (limit != null && Number.isFinite(Number(limit)) && Number(limit) > 0) {
    return rows.slice(0, Number(limit));
  }
  return rows;
}

module.exports = {
  INTEL_PATH,
  loadIntelDoc,
  saveIntelDoc,
  initIntelStore,
  flushIntelStore,
  getIntelStoreInfo: () => persistence.getStoreInfo(),
  getIntelStoreDiagnostics,
  listIntel,
  getHistoryForPlayer,
  addIntel,
  hasIntelFingerprint,
  getIntelByFingerprint,
  markIntelXPostQueued,
  markIntelXPosted,
  resetIntelPostedForPlayer,
  clearIntelXPostQueued,
  reconcileGhostQueuedIntel,
  updateIntelIdentity,
  getIntelForPlayer,
  getUnqueuedIntel,
  purgeIneligibleIntel,
  removeIntelMatching,
  saveNeedsResolution,
  listNeedsResolution,
  feedDedupeKeyForIntel,
  intelFingerprint
};
