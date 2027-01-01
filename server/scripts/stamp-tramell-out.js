#!/usr/bin/env node
/**
 * Desk stamp: Florida QB Tramell Jones Jr. Florida-out (starter).
 * Name stays off Call. Do not refill QB #4/#5. Do not jump Stokes / McComb / Purdie.
 */
'use strict';

const wire = require('../lib/portal-transfer-wire');

const JONES = {
  id: 'tramell-jones-jr-florida-out',
  kind: 'florida_out',
  name: 'Tramell Jones Jr.',
  slug: 'tramell-jones-jr',
  position: 'QB',
  listedPosition: 'QB',
  room: 'QB',
  school: 'Florida',
  depth: 'starter',
  ufRoster: true,
  reporter: 'On3',
  text: 'NEWS: Florida QB Tramell Jones Jr. is entering the NCAA Transfer Portal, he tells @On3\n\nThe former Four-Star Recruit has totaled 912 passing yards and 6 TDs in his career\n\nIn his first career start, he recorded 196 total yards and 2 TDs in a road win over No. 7 Texas',
  source: 'on3',
  handle: 'Hayesfawcett3',
  sourceUrl: 'https://www.on3.com/news/florida-qb-tramell-jones-plans-to-enter-the-ncaa-transfer-portal/',
  announcedAt: '2027-01-01T19:00:00.000Z',
  note: 'Hayes / On3 Jan 1. Official named starter vs Oklahoma / Texas start. CFBD 2026: 75/115, 721 yards, 4 TD, 6 INT, 42-103-2 rush. Career 912 pass / 6 TD (Hayes). Starter hole bump — QB High → Must add. Name stays off Portal Room. Fan incoming stays empty. Do not refill Call #4/#5.',
};

function main() {
  const current = wire.loadTransferWire();
  const events = [JONES, ...(current.events || []).filter((row) => row && row.id !== JONES.id)];
  wire.writeTransferWire({ ...current, events });
  console.log('tramell-jones-jr florida_out', JONES.depth, 'QB High → Must add');
}

main();
