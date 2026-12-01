const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseTransferPortalText,
  enrichFloridaOut,
  applyFloridaOutsToRooms,
  applyEntriesToChip,
  bumpTierForOut,
} = require('../../lib/portal-transfer-wire');
const { getFanPortalPrep, isFloridaSchoolName } = require('../../lib/portal-fan-prep');
const { isLockedStay } = require('../../lib/portal-school-stay');

const DIJON_TWEET =
  'NEW: Florida CB Dijon Johnson plans to enter the NCAA transfer portal, @Hayesfawcett3 reports.\n\nJohnson has totaled 44 tackles and 6 pass deflections in his career.';

test('TransferPortal Florida-out tweet stamps CB leaving UF, not a hunt name', () => {
  const row = parseTransferPortalText(DIJON_TWEET, { sourceUrl: 'https://x.com/TransferPortal' });
  assert.equal(row.kind, 'florida_out');
  assert.equal(row.name, 'Dijon Johnson');
  assert.equal(row.position, 'CB');
  assert.equal(row.room, 'CB');
  assert.equal(row.school, 'Florida');
  assert.equal(row.reporter, 'Hayesfawcett3');
  assert.equal(isFloridaSchoolName(row.school), true);
  const enriched = enrichFloridaOut(row);
  assert.equal(enriched.ufRoster, true);
  assert.equal(enriched.depth, 'rotation');
});

test('Florida State is not a Florida-out', () => {
  const row = parseTransferPortalText(
    'NEW: Florida State CB Sample Corner plans to enter the NCAA transfer portal'
  );
  assert.equal(row.kind, 'enter');
  assert.equal(row.school, 'Florida State');
  assert.equal(isFloridaSchoolName(row.school), false);
});

test('other-school entry is an enter event that can stamp a hunt chip', () => {
  const row = parseTransferPortalText(
    'NEW: Toledo OT Matt Hofer has entered the NCAA transfer portal'
  );
  assert.equal(row.kind, 'enter');
  assert.equal(row.name, 'Matt Hofer');
  assert.equal(row.room, 'OT');
  const chip = applyEntriesToChip(
    { name: 'Matt Hofer', slug: 'matt-hofer', fromSchool: 'Toledo Rockets', announcedPortal: false },
    [row]
  );
  assert.equal(chip.announcedPortal, true);
  assert.equal(chip.portalStatus, 'CONFIRMED ENTRY');
});

test('a rotation Florida-out bumps a High room to Must add', () => {
  const rooms = applyFloridaOutsToRooms(
    [
      { room: 'OT', tier: 'must-add', tierLabel: 'Must add' },
      { room: 'CB', tier: 'high', tierLabel: 'High' },
    ],
    [{ room: 'CB', depth: 'rotation', kind: 'florida_out' }]
  );
  assert.equal(rooms.find((row) => row.room === 'CB').tier, 'must-add');
  assert.equal(rooms.find((row) => row.room === 'OT').tier, 'must-add');
  assert.equal(bumpTierForOut('stable', 'starter'), 'must-add');
  assert.equal(bumpTierForOut('hold', 'rotation'), 'high');
});

test('Dijon Johnson leaving UF makes CB a Must add hole without painting his name', () => {
  const prep = getFanPortalPrep(new Date('2026-12-01T18:00:00Z'));
  assert.ok(prep.mustAdd.includes('CB'));
  const blob = JSON.stringify(prep);
  assert.equal(blob.includes('Dijon Johnson'), false);
});

test('announced TransferPortal entry unlocks a ranked Power 4 starter stay lock', () => {
  const locked = isLockedStay({
    fromSchool: 'Ohio State Buckeyes',
    conferenceTier: 'p4',
    stats: { rushingAttempts: 195, rushingYards: 1021 },
  });
  const unlocked = isLockedStay({
    fromSchool: 'Ohio State Buckeyes',
    conferenceTier: 'p4',
    stats: { rushingAttempts: 195, rushingYards: 1021 },
    announcedPortal: true,
  });
  assert.equal(locked, true);
  assert.equal(unlocked, false);
});
