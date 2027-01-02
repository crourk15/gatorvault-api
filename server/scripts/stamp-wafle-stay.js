#!/usr/bin/env node
/**
 * Desk stamp: USC EDGE Luke Wafle re-signed (Thamel Jan 1).
 * Off EDGE Watch ENTERING. Woods is back — EDGE stays Watch. Do not bump EDGE.
 */
'use strict';

const wire = require('../lib/portal-transfer-wire');
const scan = require('../lib/portal-gvps-scan');

const WAFLE = {
  id: 'luke-wafle-return',
  kind: 'return',
  name: 'Luke Wafle',
  slug: 'luke-wafle',
  position: 'EDGE',
  listedPosition: 'DE',
  room: 'EDGE',
  school: 'USC',
  reporter: 'PeteThamel',
  text: 'NEWS: USC EDGE Luke Wafle has re-signed with USC, @PeteThamel reports.',
  source: 'espn',
  handle: 'PeteThamel',
  sourceUrl: 'https://www.espn.com/college-football/story/_/id/50938113/sources-usc-wafle-agrees-new-2-year-deal-2028',
  announcedAt: '2027-01-01T14:52:00.000Z',
  note: 'Thamel Jan 1: two-year deal through 2028. Reversed the Dec 28 portal plan. EDGE stays Watch (Woods re-signed). Off Watch ENTERING. Do not bump EDGE. Fan incoming stays empty.',
};

function main() {
  const current = wire.loadTransferWire();
  const events = [WAFLE, ...(current.events || []).filter((row) => row && row.id !== WAFLE.id)];
  wire.writeTransferWire({ ...current, events });
  const result = wire.persistReturnedStay(WAFLE, { skipStamp: true, skipProfile: true });
  console.log('luke-wafle stay', result.dropped, result.room || WAFLE.room);
}

main();
