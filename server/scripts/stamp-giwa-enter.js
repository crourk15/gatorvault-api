#!/usr/bin/env node
/**
 * Desk stamp: Rutgers OT Moshood Giwa ENTERING.
 * Already OT Call #1 — do not jump Hubbard 79.8.
 * Florida CB Cormani McClain Florida-out (starter) — name stays off Call.
 */
'use strict';

const fs = require('fs');
const wire = require('../lib/portal-transfer-wire');
const scan = require('../lib/portal-gvps-scan');

const GIWA = {
  id: 'moshood-giwa-enter',
  kind: 'enter',
  name: 'Moshood Giwa',
  slug: 'moshood-giwa',
  position: 'OT',
  listedPosition: 'OT',
  room: 'OT',
  school: 'Rutgers',
  reporter: 'On3',
  text: "NEWS: Rutgers starting OT Moshood Giwa is entering the NCAA Transfer Portal, a source tells @On3\n\nThe 6'6 316 OT earned All-Big 10 honors in 2026\n\nHe'll be one of the top offensive tackles in the portal",
  source: 'on3',
  handle: 'Hayesfawcett3',
  sourceUrl: 'https://www.on3.com/sites/the-knight-report/news/rutgers-football-ol-moshood-giwa-to-enter-transfer-portal/',
  announcedAt: '2027-01-01T15:21:00.000Z',
  note: 'Hayes/On3 Jan 1. Already OT Call #1 (GVPS 80.1 Strong, leftover 1, 6-6 320, PFF 77.8 / 641). All-Big Ten HM (coaches + media). Started all 12 at RT. Stamp ENTERING, do not jump Hubbard 79.8. Tweet lists 316 — keep overlay 320. Fan incoming stays empty.',
};

const MCCLAIN = {
  id: 'cormani-mcclain-florida-out',
  kind: 'florida_out',
  name: 'Cormani McClain',
  slug: 'cormani-mcclain',
  position: 'CB',
  listedPosition: 'CB',
  room: 'CB',
  school: 'Florida',
  depth: 'starter',
  ufRoster: true,
  reporter: 'PeteNakos',
  text: 'NEW: Florida CB Cormani McClain is expected to enter the NCAA transfer portal, @PeteNakos and @Hayesfawcett3 report.',
  source: 'on3',
  handle: 'On3',
  sourceUrl: 'https://www.on3.com/news/florida-cb-cormani-mcclain-plans-to-enter-the-ncaa-transfer-portal/',
  announcedAt: '2027-01-01T14:55:00.000Z',
  note: 'Nakos / Hayes Jan 1. Official OR / starter LCB. 12 starts. CFBD 2026: 36 tackles, 5 PD, 1 INT, 2 TFL. Hamstring sat ReliaQuest. Starter hole bump — CB stays Must add. Name stays off Portal Room. Fan incoming stays empty.',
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
  const events = [GIWA, MCCLAIN, ...(current.events || []).filter((row) => row && row.id !== GIWA.id && row.id !== MCCLAIN.id)];
  wire.writeTransferWire({ ...current, events });

  const live = JSON.parse(fs.readFileSync(scan.OUT_FILE, 'utf8'));
  const chip = findChip(live, GIWA);
  const result = wire.persistEnteredHuntChip(GIWA, chip);
  console.log('moshood-giwa', result.list || result.reason, result.promoted, chip && chip.gvps);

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
