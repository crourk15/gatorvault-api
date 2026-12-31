#!/usr/bin/env node
/**
 * Desk stamp: Liberty QB Deshawn Purdie ENTERING.
 * Already QB Call #3 — do not jump Stokes 84.4 or McComb 82.4.
 */
'use strict';

const fs = require('fs');
const wire = require('../lib/portal-transfer-wire');
const scan = require('../lib/portal-gvps-scan');

const EVENT = {
  id: 'deshawn-purdie-enter',
  kind: 'enter',
  name: 'Deshawn Purdie',
  slug: 'deshawn-purdie',
  position: 'QB',
  listedPosition: 'QB',
  room: 'QB',
  school: 'Liberty',
  reporter: 'GatorVault desk',
  text: 'Liberty QB Deshawn Purdie has entered the NCAA transfer portal',
  source: 'desk',
  handle: 'TransferPortal',
  sourceUrl: 'https://www.espn.com/college-football/player/_/id/5138131/deshawn-purdie',
  announcedAt: '2026-12-31T15:52:00.000Z',
  note: 'Charles desk Dec 31. Already QB Call #3 (GVPS 82.3 Strong, leftover 2, 6-4 228). Stamp ENTERING, do not jump Stokes 84.4 or McComb 82.4. ESPN 2026: 189/303, 62.4%, 2,735 yards, 18 TD, 2 INT, 94-423-3 rush. Liberty 11-3. No PFF overall on our overlay. Fan incoming stays empty.',
};

function findChip(universe, event) {
  for (const bucket of ['hunt', 'watch', 'next']) {
    const hit = ((universe[bucket] || {})[event.room] || []).find((row) => row.slug === event.slug);
    if (hit) return hit;
  }
  return null;
}

function main() {
  const current = wire.loadTransferWire();
  const events = [EVENT, ...(current.events || []).filter((row) => row && row.id !== EVENT.id)];
  wire.writeTransferWire({ ...current, events });

  const live = JSON.parse(fs.readFileSync(scan.OUT_FILE, 'utf8'));
  const chip = findChip(live, EVENT);
  const result = wire.persistEnteredHuntChip(EVENT, chip);
  console.log('deshawn-purdie', result.list || result.reason, result.promoted, chip && chip.gvps);

  try {
    require('../lib/portal-target-sweep').stampBundleFromGvps();
    console.log('stamped winter-2027-targets from GVPS');
  } catch (err) {
    console.warn('stampBundleFromGvps', err && err.message);
  }

  try {
    const report = require('../lib/portal-target-sweep').readLastReport();
    require('../lib/portal-call-profiles').provisionCallProfilesFromReport(report);
  } catch (err) {
    console.warn('provisionCallProfilesFromReport', err && err.message);
  }
}

main();
