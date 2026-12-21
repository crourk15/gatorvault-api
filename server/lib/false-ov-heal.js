/**
 * Retract beat “official visits” that were inferred from recruiting features.
 * DJ Alexander Dec 20 2026: Alderman interview dated as a 3-day OV window.
 */
'use strict';

const { beatOfficialVisitHasSchedule, isBeatOfficialVisitSource } = require('./scheduled-official-visit');
const { isOfficialVisitType } = require('./visit-intel-utils');

const TEMPLATE_OV_THIS_WEEK_RE = /will take an official visit to Florida this week/i;
const SCHEDULED_FOR_OV_THIS_WEEK_RE = /scheduled for an official visit this week/i;

const DISPLAY_NAME_FIXES = {
  'dj-alexander': 'DJ Alexander',
};

function slugKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function isUnscheduledBeatOfficialVisit(row) {
  if (!row) return false;
  if (!isOfficialVisitType(row.visitType || row.eventType)) return false;
  if (!isBeatOfficialVisitSource(row.source)) return false;
  return !beatOfficialVisitHasSchedule(row);
}

function looksLikeInventedOvCopy(text) {
  const t = String(text || '');
  return TEMPLATE_OV_THIS_WEEK_RE.test(t) || SCHEDULED_FOR_OV_THIS_WEEK_RE.test(t);
}

async function scrubUnscheduledBeatOfficialVisits(options = {}) {
  const dryRun = Boolean(options.dryRun);
  const visitLogStore = require('./recruiting-visit-log-store');
  const store = require('./recruiting-store');
  const asOf = options.asOf ? new Date(options.asOf) : new Date();

  const logs = visitLogStore.loadDoc().items || [];
  const toVoid = logs.filter(isUnscheduledBeatOfficialVisit);
  let voided = [];
  if (!dryRun && toVoid.length) {
    const fingerprints = new Set(toVoid.map((row) => row.fingerprint).filter(Boolean));
    const slugs = new Set(toVoid.map((row) => slugKey(row.playerSlug)).filter(Boolean));
    const out = visitLogStore.voidVisitLogs(
      (row) =>
        fingerprints.has(row.fingerprint) ||
        (slugs.has(slugKey(row.playerSlug)) && isUnscheduledBeatOfficialVisit(row))
    );
    voided = out.removed || [];
  } else {
    voided = toVoid;
  }

  const remaining = (dryRun ? logs : visitLogStore.loadDoc().items || []).filter(
    (row) => !isUnscheduledBeatOfficialVisit(row)
  );
  const remainingOvBySlug = new Set(
    remaining
      .filter((row) => isOfficialVisitType(row.visitType) && require('./visit-intel-utils').isVerifiedVisitLogSource(row.source, row))
      .map((row) => slugKey(row.playerSlug))
  );

  const touchedSlugs = new Set([
    ...voided.map((row) => slugKey(row.playerSlug)),
    'dj-alexander',
  ]);

  const playersCleared = [];
  const all = await store.getAllPlayers();
  for (const player of all || []) {
    const slug = slugKey(player.slug);
    if (!slug) continue;
    const fakeCopy = looksLikeInventedOvCopy(player.skinny) || looksLikeInventedOvCopy(player.profileNote);
    const named = Boolean(DISPLAY_NAME_FIXES[slug]);
    if (!touchedSlugs.has(slug) && !fakeCopy && !named) continue;
    if (remainingOvBySlug.has(slug) && !fakeCopy && !named) continue;

    const patch = { ...player };
    let changed = false;
    if (!remainingOvBySlug.has(slug) && (fakeCopy || touchedSlugs.has(slug))) {
      if (player.ufOvStatus === 'scheduled' || player.ufOvStatus === 'visit') {
        patch.ufOvStatus = null;
        changed = true;
      }
      if (player.visitStart || player.visitEnd) {
        patch.visitStart = null;
        patch.visitEnd = null;
        changed = true;
      }
      if (fakeCopy) {
        patch.skinny = null;
        patch.profileNote = null;
        changed = true;
      }
    }
    if (DISPLAY_NAME_FIXES[slug] && player.name !== DISPLAY_NAME_FIXES[slug]) {
      patch.name = DISPLAY_NAME_FIXES[slug];
      changed = true;
    }
    if (!changed) continue;
    patch.updatedAt = asOf.toISOString();
    if (!dryRun) {
      await store.upsertPlayer(patch);
    }
    playersCleared.push({ slug, name: patch.name, fakeCopy });
  }

  if (!dryRun && (voided.length || playersCleared.length)) {
    try {
      require('./recruiting-intel-cache').clearFuturecastCacheSafe();
    } catch {
      /* optional */
    }
  }

  return {
    dryRun,
    voidedCount: voided.length,
    voided: voided.map((row) => ({
      slug: row.playerSlug,
      date: row.date,
      fingerprint: row.fingerprint,
    })),
    playersCleared,
  };
}

module.exports = {
  isUnscheduledBeatOfficialVisit,
  looksLikeInventedOvCopy,
  scrubUnscheduledBeatOfficialVisits,
};
