#!/usr/bin/env node
/**
 * Render cron — light On3 + beat-writer + hub refresh for elite board freshness.
 * Heavy portal / lab-promote stay on the 2h recruiting-ingest cron (Starter OOM guard).
 */
require('./render-cron-env');

const { runIngestSteps } = require('../lib/ingest-cron-client');

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE || process.env.API_BASE || 'https://gatorvault-api.onrender.com').replace(
  /\/$/,
  ''
);
const CRON_SECRET = process.env.MONITORING_CRON_SECRET || process.env.INGEST_CRON_SECRET || process.env.CRON_SECRET || '';

const STEPS = [
  {
    // Chase / Closest starve if this sits behind On3 + portal. Pulse first in the
    // sweep; keep this the first HTTP step so a portal hang cannot skip 2028 intel.
    name: 'allowlist-intel',
    path: '/api/recruiting/allowlist-intel/sweep',
    summarize: (r) => ({
      createdCount: r?.createdCount ?? null,
      coveragePct: r?.coverage?.coveragePct ?? null,
      recentCoveragePct: r?.coverage?.recentCoveragePct ?? null,
      missing: Array.isArray(r?.coverage?.missing) ? r.coverage.missing.length : null,
      missingWithVisits: Array.isArray(r?.coverage?.missingWithVisits)
        ? r.coverage.missingWithVisits.length
        : null,
      softFailure: r?.softFailure === true,
    }),
  },
  {
    name: 'on3',
    path: '/api/recruiting/ingest',
    summarize: (r) => ({ fired: r?.fired?.length ?? 0 }),
  },
  {
    // Keep beat intel flowing into recruiting/FutureCast without waiting on the 2h heavy cron.
    name: 'beat-writer',
    path: '/api/recruiting/beat-writer/ingest',
    summarize: (r) => ({
      processedCount: r?.processedCount ?? r?.processed?.length ?? null,
      softFailure: r?.softFailure === true,
    }),
  },
  {
    name: 'portal-targets',
    path: '/api/recruiting/portal-targets/sweep',
    summarize: (r) => ({
      targetCount: r?.targetCount ?? null,
      on3: r?.sources?.on3 ?? null,
      softFailure: r?.softFailure === true,
    }),
  },
  {
    // Dataset soft refresh only — no warm. Hourly hub-refresh cron owns warm.
    // Light On3 + warm was stacking with after-ingest refresh and 502-looping Render.
    name: 'hub-refresh',
    path: '/api/recruiting/hub/refresh?warmAfter=false',
    summarize: (r) => ({ enrichedPlayerCount: r?.enrichedPlayerCount ?? null }),
  },
];

async function runIngest() {
  if (!CRON_SECRET) {
    const err = new Error('MONITORING_CRON_SECRET or INGEST_CRON_SECRET is not set');
    console.error('[recruiting-light-cron]', err.message);
    throw err;
  }

  const summary = await runIngestSteps({
    apiBase: API_BASE,
    cronSecret: CRON_SECRET,
    steps: STEPS,
    warm: true,
    logPrefix: 'recruiting-light-cron',
  });
  const intel = (summary.steps || []).find((s) => s.name === 'allowlist-intel');
  const visitGaps = Number(intel?.result?.missingWithVisits);
  if (Number.isFinite(visitGaps) && visitGaps > 0) {
    summary.ok = false;
    summary.failures = [
      ...(summary.failures || []),
      { name: 'allowlist-intel', error: `missing_with_visits:${visitGaps}` },
    ];
  }
  return summary;
}

(async () => {
  try {
    const summary = await runIngest();
    console.log('[recruiting-light-cron] complete', JSON.stringify(summary, null, 0));
    process.exit(summary && summary.ok === false ? 1 : 0);
  } catch (err) {
    console.error('[recruiting-light-cron] unhandled error:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
  }
})();