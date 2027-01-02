#!/usr/bin/env node
/**
 * Desk stamp: Oregon QB Dylan Raiola ENTERING.
 * Add to the QB Call. Do not take Purdie off. Stokes / McComb stay.
 */
'use strict';

const fs = require('fs');
const wire = require('../lib/portal-transfer-wire');
const scan = require('../lib/portal-gvps-scan');

const EVENT = {
  id: 'dylan-raiola-enter',
  kind: 'enter',
  name: 'Dylan Raiola',
  slug: 'dylan-raiola',
  position: 'QB',
  listedPosition: 'QB',
  room: 'QB',
  school: 'Oregon',
  reporter: 'PeteNakos',
  text: 'NEWS: Oregon QB Dylan Raiola plans to enter the NCAA transfer portal, @PeteNakos reports.',
  source: 'on3',
  handle: 'PeteNakos',
  sourceUrl: 'https://www.on3.com/news/oregon-qb-dylan-raiola-enters-ncaa-transfer-portal/',
  announcedAt: '2026-12-30T16:51:00.000Z',
  note: 'Nakos / On3 / ESPN Dec 30. Charles Jan 1: add to the QB Call, do not take Purdie off. GVPS 82.6 Strong leftover 2, 6-3 232, P4. ESPN 2026: 206/318, 64.8%, 2,435 yards, 18 TD, 2 INT, 10 sacks, 147.0. Mixed-pool 0.2 vs McComb 82.4 is not a jump off the board. Fan incoming stays empty. Do not refill #5.',
};

const CHIP = {
  name: 'Dylan Raiola',
  slug: 'dylan-raiola',
  espnId: '5079572',
  position: 'QB',
  listedPosition: 'QB',
  pffPosition: null,
  room: 'QB',
  roomTier: 'must-add',
  fromSchool: 'Oregon Ducks',
  conference: 'Big Ten Conference',
  conferenceTier: 'p4',
  ht: '6\' 3"',
  heightInches: 75,
  wt: 232,
  yearsLeft: 2,
  passingAttempts: 318,
  passingYards: 2435,
  pffGrade: null,
  snaps: null,
  gvps: 82.6,
  band: 'Strong',
  confidence: 80,
  dropped: ['sft'],
  hasPpg: true,
  frameOk: true,
  huntEligible: true,
  incomplete: false,
  note: null,
  pffOverlay: false,
  source: 'espn-universe',
  sourceUrl: EVENT.sourceUrl,
};

function main() {
  const current = wire.loadTransferWire();
  const events = [EVENT, ...(current.events || []).filter((row) => row && row.id !== EVENT.id)];
  wire.writeTransferWire({ ...current, events });

  const result = wire.persistEnteredHuntChip(EVENT, CHIP);
  console.log('dylan-raiola', result.list || result.reason, result.promoted);

  const live = JSON.parse(fs.readFileSync(scan.OUT_FILE, 'utf8'));
  const hunt = ((live.hunt || {}).QB || []).map((row) => row.slug + ' ' + row.gvps);
  console.log('QB hunt', hunt.join(' | '));
}

main();
