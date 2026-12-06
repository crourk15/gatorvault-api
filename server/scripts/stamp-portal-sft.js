#!/usr/bin/env node
/**
 * Stamp numeric GVPS SFT from War Room film sits onto the portal hunt board,
 * and refresh the hunt film queue (Jackson first when still pending).
 *
 *   node server/scripts/stamp-portal-sft.js
 *   node server/scripts/stamp-portal-sft.js --dry-run
 */
'use strict';

const sft = require('../lib/portal-sft-queue');

const dryRun = process.argv.includes('--dry-run');

const stamped = sft.stampUniverseFromWarRoom({ dryRun });
const queue = sft.buildHuntQueueFromUniverse({ dryRun: false });

console.log(
  JSON.stringify(
    {
      ok: true,
      dryRun,
      stamped: stamped.stamped,
      details: stamped.details,
      queueTop: (queue.targets || []).slice(0, 8).map((row) => ({
        slug: row.slug,
        room: row.room,
        status: row.status,
        schemeFitScore: row.schemeFitScore,
      })),
      queueCount: (queue.targets || []).length,
    },
    null,
    2
  )
);
