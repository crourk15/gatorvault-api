/**
 * Continuous allowlist intel sweep — ensure every FutureCast / allowlist target
 * gets process intel gathered (visits, FL offers, board pulse), not only whoever
 * Beat Desk opened or a beat writer happened to tweet.
 *
 * Designed for cron (recruiting-light) + ops job. Cheap: materializes existing
 * visit/offer logs into intel.json with stable fingerprints (1/source/day max
 * via chase unique source-day scoring).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const visitLogStore = require('./recruiting-visit-log-store');
const offerLogStore = require('./recruiting-offer-log-store');
const intelStore = require('./recruiting-intel-store');
const { getAllowlistSet, CANONICAL_TARGET_NAMES, canonicalTargetSlug } = require('./recruiting-target-allowlist');
const { isFloridaSchool } = require('./recruiting-target-filters');
const { getLiveBoardTargets } = require('./live-board-targets');
const { syncPlayedGameVisitors } = require('./game-visitors-visit-sync');
const { resolveRecruitingJsonDir } = require('./recruiting-data-dir');

function loadPlayersLocalSync() {
  const files = [
    path.join(resolveRecruitingJsonDir(), 'players.json'),
    path.join(__dirname, '../data/recruiting/players.json'),
  ];
  for (const file of files) {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(raw)) return raw;
    } catch {
      /* next */
    }
  }
  return [];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function slugKey(value) {
  return canonicalTargetSlug(String(value || '').trim().toLowerCase());
}

function isoDay(value) {
  const d = new Date(value);
  if (Number.isFinite(d.getTime())) return d.toISOString().slice(0, 10);
  const s = String(value || '').trim();
  const m = s.match(/(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const parsed = Date.parse(s);
  if (Number.isFinite(parsed)) return new Date(parsed).toISOString().slice(0, 10);
  return null;
}

function isFloridaVisit(entry) {
  const school = String(entry?.school || 'Florida');
  return isFloridaSchool(school) || /\bgators\b|\buf\b|gainesville/i.test(school);
}

function visitLabel(visitType) {
  const t = String(visitType || '').toLowerCase();
  if (/home/.test(t)) return 'home visit';
  if (t.includes('unofficial') || /\buv\b/.test(t) || /junior/.test(t) || t.includes('camp')) {
    return 'unofficial visit';
  }
  if (t.includes('official') || t === 'ov') return 'official visit';
  return 'campus visit';
}

async function resolveTargetSlugs(classYear) {
  const allow = getAllowlistSet(classYear);
  let live = [];
  try {
    live = await getLiveBoardTargets(classYear);
  } catch {
    live = [];
  }
  const ordered = [];
  const seen = new Set();
  for (const slug of allow) {
    const key = slugKey(slug);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    ordered.push(key);
  }
  for (const row of live) {
    const key = slugKey(row.slug);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    ordered.push(key);
  }
  return ordered;
}

function playerDisplayName(slug, fallback) {
  const key = slugKey(slug);
  if (CANONICAL_TARGET_NAMES && CANONICAL_TARGET_NAMES[key]) {
    return CANONICAL_TARGET_NAMES[key];
  }
  return (
    fallback ||
    key
      .split('-')
      .filter(Boolean)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(' ')
  );
}


function contextFromPlayer(slug, player, fallbackName) {
  const school = String(player?.school || player?.highSchool || '').trim();
  // Never pass college "Florida" as HS identity — omit when unknown.
  const safeSchool =
    school && !/^florida$/i.test(school) && !/gators/i.test(school) ? school : null;
  return {
    player: player || null,
    playerName: playerDisplayName(slug, player?.name || player?.fullName || fallbackName),
    pos: player?.pos || player?.position || null,
    classYear: player?.classYear || player?.class_year || null,
    school: safeSchool,
    playerId: player?.on3Id || player?.id || slug,
  };
}

async function ensureIntelRow(raw, { dryRun }) {
  const fp = raw.fingerprint;
  if (!fp) return { created: false, skipped: true, reason: 'no_fingerprint' };
  if (intelStore.hasIntelFingerprint(fp)) {
    return { created: false, skipped: true, reason: 'duplicate', fingerprint: fp };
  }
  if (dryRun) {
    return { created: true, dryRun: true, fingerprint: fp, slug: raw.playerSlug };
  }
  await intelStore.initIntelStore();
  const result = await intelStore.addIntel(raw);
  return {
    created: !!result?.created,
    skipped: !!result?.skipped || !!result?.duplicate,
    reason: result?.reason || (result?.duplicate ? 'duplicate' : undefined),
    fingerprint: fp,
    slug: raw.playerSlug,
  };
}

/**
 * Coverage report for ops / FutureCast health.
 */
function measureAllowlistIntelCoverage(classYear = 2028, { days = 30 } = {}) {
  const allow = [...getAllowlistSet(classYear)];
  const since = new Date(Date.now() - days * DAY_MS).toISOString();
  const rows = intelStore.listIntel({ limit: 8000, since: new Date(Date.now() - 180 * DAY_MS).toISOString() });
  const bySlug = new Map();
  for (const row of rows) {
    const key = slugKey(row.playerSlug || row.player_slug || row.slug);
    if (!key) continue;
    if (!bySlug.has(key)) bySlug.set(key, []);
    bySlug.get(key).push(row);
  }
  let withAny = 0;
  let withRecent = 0;
  const missing = [];
  const thin = [];
  for (const slug of allow) {
    const key = slugKey(slug);
    const list = bySlug.get(key) || [];
    if (list.length) withAny += 1;
    else missing.push(key);
    const recent = list.some((r) => String(r.reportedAt || r.createdAt || '') >= since);
    if (recent) withRecent += 1;
    else if (list.length) thin.push(key);
  }
  const visitSlugs = new Set();
  try {
    for (const row of visitLogStore.listVisitLogs({ limit: 8000 })) {
      if (!isFloridaVisit(row)) continue;
      const visitKey = slugKey(row.playerSlug);
      if (visitKey) visitSlugs.add(visitKey);
    }
  } catch {
    /* visit log optional */
  }
  const missingWithVisits = missing.filter((s) => visitSlugs.has(s));
  return {
    classYear,
    allowlistSize: allow.length,
    withAnyIntel: withAny,
    withIntelInWindow: withRecent,
    windowDays: days,
    coveragePct: allow.length ? Math.round((withAny / allow.length) * 1000) / 10 : 0,
    recentCoveragePct: allow.length ? Math.round((withRecent / allow.length) * 1000) / 10 : 0,
    missing,
    missingWithVisits,
    thin,
  };
}

/**
 * Materialize visit/offer process signals into intel for every allowlist target.
 */
async function runAllowlistIntelSweep(opts = {}) {
  const { runHeavyJob } = require('./heavy-job-gate');
  return runHeavyJob('allowlist-intel-sweep', () => runAllowlistIntelSweepInner(opts));
}

async function runAllowlistIntelSweepInner({
  classYear = 2028,
  days = 180,
  dryRun = false,
  maxCreates = 200,
} = {}) {
  const cutoffMs = Date.now() - days * DAY_MS;
  const slugs = await resolveTargetSlugs(classYear);
  const slugSet = new Set(slugs);

  const results = {
    ok: true,
    classYear,
    targetCount: slugs.length,
    scannedVisits: 0,
    scannedOffers: 0,
    created: [],
    skipped: [],
    errors: [],
  };

  // Local JSON only — never await supabase getAllPlayers() here. That hung the
  // hourly sweep past the cron timeout, so board-pulse never ran and 30-day
  // Chase/Closest coverage went to 0 after the last git intel stamp.
  const playerRows = loadPlayersLocalSync();
  const playerBySlug = new Map(
    (Array.isArray(playerRows) ? playerRows : []).map((p) => [slugKey(p.slug || p.id), p])
  );
  const ctxFor = (slug, fallbackName) => contextFromPlayer(slug, playerBySlug.get(slug) || null, fallbackName);

  // Board-pulse FIRST so a later visit/game-visitor hang cannot starve recent intel.
  // Missing AND thin (old intel only). Unique source+day fingerprint keeps chase fair.
  const coverageBeforePulse = measureAllowlistIntelCoverage(classYear, { days: 30 });
  const needPulse = [
    ...new Set([...(coverageBeforePulse.missing || []), ...(coverageBeforePulse.thin || [])]),
  ];
  for (const slug of needPulse) {
    try {
      const ctx = ctxFor(slug);
      const player = ctx.player;
      const name = ctx.playerName;
      const note = String(player?.profileNote || player?.skinny || player?.recruitingStory || '').trim();
      const day = new Date().toISOString().slice(0, 10);
      const detail =
        note && /\b(florida|gators|gainesville|uf|collins|chatman)\b/i.test(note)
          ? `${name} — ${note.replace(/\s+/g, ' ').slice(0, 220)}`
          : `${name} — Florida process.`;
      const fp = `allowlist_sweep_board_pulse_${slug}_${day}`;
      const now = new Date().toISOString();
      const out = await ensureIntelRow(
        {
          playerId: ctx.playerId,
          playerSlug: slug,
          playerName: name,
          classYear: ctx.classYear || classYear,
          pos: ctx.pos,
          eventType: 'target_update',
          status: 'Florida process',
          detail,
          text: detail.slice(0, 280),
          timestamp: now,
          reportedAt: now,
          source: 'auto:allowlist-intel-sweep',
          sourceHandle: 'board-pulse',
          sourceType: 'board',
          ufRelevant: true,
          identityConfirmed: true,
          fingerprint: fp,
          ...(ctx.school ? { school: ctx.school } : {}),
        },
        { dryRun }
      );
      if (out.created) results.created.push({ kind: 'board_pulse', ...out });
      else results.skipped.push({ kind: 'board_pulse', slug, reason: out.reason || 'skip' });
    } catch (err) {
      results.errors.push({ slug, kind: 'board_pulse', error: err.message });
    }
  }

  // Materialize FL offers/visits from player cards into logs when Desk/Alderman
  // stamped the card but offer_logs/visit_logs never got a row (chase + intel gap).
  for (const slug of slugs) {
    const player = playerBySlug.get(slug);
    if (!player) continue;
    const cardOffers = [...(player.offers || []), ...(player.offerList || [])];
    for (const o of cardOffers) {
      if (!isFloridaSchool(o?.school || o?.name || '')) continue;
      if (dryRun) {
        results.created.push({ kind: 'offer_log_sync', slug, dryRun: true });
        continue;
      }
      try {
        const out = offerLogStore.appendOfferLog({
          playerSlug: slug,
          playerId: player.on3Id || player.id || null,
          school: 'Florida',
          offerType: o.offerType || 'Offered',
          date: o.date || null,
          source: o.source || 'player-card',
          detail: `${playerDisplayName(slug, player.name)} — Florida offer.`,
        });
        if (out.created) {
          results.created.push({ kind: 'offer_log_sync', slug, fingerprint: out.item?.fingerprint });
        }
      } catch (err) {
        results.errors.push({ slug, kind: 'offer_log_sync', error: err.message });
      }
    }
    const cardVisits = [...(player.visited || []), ...(player.visits || [])];
    for (const v of cardVisits) {
      if (!isFloridaVisit(v)) continue;
      const day = isoDay(v.date || v.visitDate);
      if (!day) continue; // never invent undated campus trips
      if (dryRun) {
        results.created.push({ kind: 'visit_log_sync', slug, dryRun: true, day });
        continue;
      }
      try {
        const out = visitLogStore.appendVisitLog({
          playerSlug: slug,
          playerId: player.on3Id || player.id || null,
          playerName: playerDisplayName(slug, player.name),
          school: 'Florida',
          visitType: v.visitType || v.type || 'unofficial_visit',
          date: day,
          source: v.source || 'player-card',
          detail: `${playerDisplayName(slug, player.name)} — Florida visit (${day}).`,
        });
        if (out.created) {
          results.created.push({ kind: 'visit_log_sync', slug, fingerprint: out.item?.fingerprint });
        }
      } catch (err) {
        results.errors.push({ slug, kind: 'visit_log_sync', error: err.message });
      }
    }
  }

  // Played home-game visitor lists → visit_logs (Chase / Closest / allowlist).
  // Must run before the visit-intel loop so the same sweep writes source-day rows.
  try {
    const gameVisitorSync = await syncPlayedGameVisitors({ dryRun });
    if (gameVisitorSync.createdCount || gameVisitorSync.promotedCount) {
      results.created.push({ kind: 'game_visitor_sync', ...gameVisitorSync });
    }
  } catch (err) {
    results.errors.push({
      kind: 'game_visitor_sync',
      error: err instanceof Error ? err.message : String(err),
    });
  }

  const coverageGap = measureAllowlistIntelCoverage(classYear, { days: 30 });
  const missingSet = new Set(coverageGap.missing || []);

  const visits = visitLogStore.listVisitLogs({ limit: 8000 });
  const offers = offerLogStore.listOfferLogs({ limit: 8000 });

  async function writeVisitIntel(row, { ignoreBudget = false } = {}) {
    const slug = slugKey(row.playerSlug);
    if (!slug || !slugSet.has(slug)) return;
    if (!isFloridaVisit(row)) return;
    const ts = new Date(row.date || row.reportedAt).getTime();
    if (!Number.isFinite(ts) || ts < cutoffMs) return;
    results.scannedVisits += 1;
    const day = isoDay(row.date || row.reportedAt) || isoDay(row.reportedAt);
    if (!day) return;
    if (!ignoreBudget && results.created.length >= maxCreates) return;
    const vType = row.visitType || row.eventType || 'visit';
    const label = visitLabel(vType);
    const ctx = ctxFor(slug, row.playerName);
    const name = ctx.playerName;
    const detail =
      String(row.detail || '').trim() || `${name} — Florida ${label} (${day}).`;
    const fp = `allowlist_sweep_visit_${slug}_${day}_${String(vType).toLowerCase().replace(/\s+/g, '_')}`;
    try {
      const now = new Date().toISOString();
      const out = await ensureIntelRow(
        {
          playerId: row.playerId || ctx.playerId,
          playerSlug: slug,
          playerName: name,
          classYear: ctx.classYear || classYear,
          pos: ctx.pos,
          eventType: 'target_update',
          status: `Florida ${label}`,
          detail,
          text: detail.slice(0, 280),
          timestamp: now,
          reportedAt: now,
          source: 'auto:allowlist-intel-sweep',
          sourceType: 'visit',
          ufRelevant: true,
          identityConfirmed: true,
          fingerprint: fp,
          ...(ctx.school ? { school: ctx.school } : {}),
        },
        { dryRun }
      );
      if (out.created) results.created.push({ kind: 'visit', ...out });
      else results.skipped.push({ kind: 'visit', slug, reason: out.reason || 'skip' });
    } catch (err) {
      results.errors.push({ slug, kind: 'visit', error: err.message });
    }
  }

  async function writeOfferIntel(row, { ignoreBudget = false } = {}) {
    const slug = slugKey(row.playerSlug);
    if (!slug || !slugSet.has(slug)) return;
    if (!isFloridaSchool(row.school || 'Florida')) return;
    const ts = new Date(row.date || row.reportedAt).getTime();
    if (!Number.isFinite(ts) || ts < cutoffMs) return;
    results.scannedOffers += 1;
    const day = isoDay(row.date || row.reportedAt) || isoDay(row.reportedAt);
    if (!day) return;
    if (!ignoreBudget && results.created.length >= maxCreates) return;
    const ctx = ctxFor(slug, row.playerName);
    const name = ctx.playerName;
    const detail =
      String(row.detail || '').trim() || `${name} — Florida offer (${day}).`;
    const fp = `allowlist_sweep_offer_${slug}_${day}`;
    try {
      const now = new Date().toISOString();
      const out = await ensureIntelRow(
        {
          playerId: row.playerId || ctx.playerId,
          playerSlug: slug,
          playerName: name,
          classYear: ctx.classYear || classYear,
          pos: ctx.pos,
          eventType: 'offer',
          status: 'Florida offer',
          detail,
          text: detail.slice(0, 280),
          timestamp: now,
          reportedAt: now,
          source: 'auto:allowlist-intel-sweep',
          sourceHandle: row.source || null,
          sourceType: 'offer',
          ufRelevant: true,
          identityConfirmed: true,
          fingerprint: fp,
          ...(ctx.school ? { school: ctx.school } : {}),
        },
        { dryRun }
      );
      if (out.created) results.created.push({ kind: 'offer', ...out });
      else results.skipped.push({ kind: 'offer', slug, reason: out.reason || 'skip' });
    } catch (err) {
      results.errors.push({ slug, kind: 'offer', error: err.message });
    }
  }

  // Zero-intel names first — do not spend the create budget on names that already have rows.
  for (const row of visits) {
    if (!missingSet.has(slugKey(row.playerSlug))) continue;
    await writeVisitIntel(row, { ignoreBudget: true });
  }
  for (const row of offers) {
    if (!missingSet.has(slugKey(row.playerSlug))) continue;
    await writeOfferIntel(row, { ignoreBudget: true });
  }

  for (const row of visits) {
    if (missingSet.has(slugKey(row.playerSlug))) continue;
    await writeVisitIntel(row, { ignoreBudget: false });
  }
  for (const row of offers) {
    if (missingSet.has(slugKey(row.playerSlug))) continue;
    await writeOfferIntel(row, { ignoreBudget: false });
  }

  const coverageBefore = coverageBeforePulse;
  // Re-measure after writes (same process memory).
  const coverage = measureAllowlistIntelCoverage(classYear, { days: 30 });

  return {
    ...results,
    createdCount: results.created.length,
    skippedCount: results.skipped.length,
    errorCount: results.errors.length,
    coverageBefore,
    coverage,
  };
}

module.exports = {
  runAllowlistIntelSweep,
  measureAllowlistIntelCoverage,
  resolveTargetSlugs,
  isoDay,
  visitLabel,
};
