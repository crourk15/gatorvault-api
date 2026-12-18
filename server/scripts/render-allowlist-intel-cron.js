#!/usr/bin/env node
/**
 * Render cron — 2028+ allowlist intel for FutureCast Chase / Closest.
 * Dedicated hourly tick so recruiting-light On3 / portal work cannot starve
 * process intel. Fingerprints make a double-run with recruiting-light a no-op.
 */
require('./render-cron-env');

const { runIngestSteps } = require('../lib/ingest-cron-client');

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE || process.env.API_BASE || 'https://gatorvault-api.onrender.com').replace(
  /\/$/,
  ''
);
const CRON_SECRET = process.env.MONITORING_CRON_SECRET || process.env.INGEST_CRON_SECRET || process.env.CRON_SECRET || '';

async function runIngest() {
  if (!CRON_SECRET) {
    const err = new Error('MONITORING_CRON_SECRET or INGEST_CRON_SECRET is not set');
    console.error('[allowlist-intel-cron]', err.message);
    throw err;
  }

  const summary = await runIngestSteps({
    apiBase: API_BASE,
    cronSecret: CRON_SECRET,
    steps: [
      {
        name: 'allowlist-intel',
        path: '/api/recruiting/allowlist-intel/sweep',
        opts: { timeoutMs: 180000, attempts: 2 },
        summarize: (r) => ({
          createdCount: r?.createdCount ?? null,
          coveragePct: r?.coverage?.coveragePct ?? null,
          recentCoveragePct: r?.coverage?.recentCoveragePct ?? null,
          missing: Array.isArray(r?.coverage?.missing) ? r.coverage.missing.length : null,
          missingWithVisits: Array.isArray(r?.coverage?.missingWithVisits)
            ? r.coverage.missingWithVisits.length
            : null,
          skipped: r?.skipped === true,
          reason: r?.reason || null,
          softFailure: r?.softFailure === true,
        }),
      },
    ],
    warm: true,
    logPrefix: 'allowlist-intel-cron',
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
    console.log('[allowlist-intel-cron] complete', JSON.stringify(summary));
    process.exit(summary && summary.ok === false ? 1 : 0);
  } catch (err) {
    console.error('[allowlist-intel-cron] unhandled error:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
  }
})();
