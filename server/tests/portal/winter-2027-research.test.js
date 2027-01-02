const test = require('node:test');
const assert = require('node:assert/strict');
const {
  loadWinter2027PortalResearch,
  fanPortalCandidatesFromResearch,
  extraYearDecisionNames,
  departingNames,
} = require('../../lib/portal-winter-research');
const { getPortalBoard } = require('../../lib/recruiting-store');
const {
  getPortalSeasonState,
  shouldRunPortalIntelJob,
} = require('../../lib/recruiting-cycle.ts');

test('winter 2027 portal research stays desk-only', () => {
  const research = loadWinter2027PortalResearch();
  assert.equal(research.fanShip, false);
  assert.equal(research.status, 'desk-only');
  assert.equal(research.window.opens, '2027-01-04');
  assert.equal(research.window.closes, '2027-01-13');
  assert.equal(research.window.noDecemberWindow, true);
  assert.equal(research.window.noSpringFootballWindow, true);
  assert.equal(research.staffThesis.addCount, '10-12 difference makers');
  assert.ok(research.needs.length >= 4);
  assert.equal(research.needs[0].room, 'OT');
  assert.deepEqual(research.namedCandidates, []);
  assert.equal(fanPortalCandidatesFromResearch().length, 0);
});

test('extra-year seniors are decision year, not departing', () => {
  const research = loadWinter2027PortalResearch();
  const extraYear = extraYearDecisionNames(research);
  const departing = departingNames(research);
  const expected = [
    'Bryce Thornton',
    'Eric Singleton Jr.',
    'Knijeah Harris',
    'Kamran James',
    'Jaden Robinson',
  ];
  assert.deepEqual(extraYear, expected);
  for (const name of extraYear) {
    assert.equal(departing.has(name), false, `${name} cannot sit in departingLikely`);
  }
  const safety = research.needs.find((need) => need.room === 'S');
  assert.ok(safety);
  assert.deepEqual(safety.decisionYear, ['Bryce Thornton']);
  assert.equal(safety.tier, 'watch');
  assert.equal(safety.rank, 5);
  assert.match(safety.ifStay, /Watch/);
  assert.match(safety.ifLeave, /Coleman is back/);
  assert.ok(safety.returning.includes('DJ Coleman'));
  assert.equal(departing.has('DJ Coleman'), false, 'Coleman re-signed — not departing');
  assert.ok(safety.returning.includes('Cam Dooley'));
  assert.ok(safety.returning.includes('Kanye Clark'));
  assert.ok(safety.departingLikely.includes('Alfonzo Allen Jr.'));
  assert.match(safety.why, /re-signed/);
  assert.doesNotMatch(safety.why, /either way/);
  assert.doesNotMatch(safety.why, /on one year/);
  const cb = research.needs.find((need) => need.room === 'CB');
  assert.equal(cb.tier, 'must-add');
  assert.equal(cb.rank, 2);
  const qb = research.needs.find((need) => need.room === 'QB');
  assert.equal(qb.tier, 'must-add');
  assert.equal(qb.rank, 4);
  assert.ok(qb.departingLikely.includes('Tramell Jones Jr.'));
  assert.equal(qb.returning.includes('Tramell Jones Jr.'), false);
  assert.match(research.staffThesis.qbGate, /Jones is walking/);
  const idl = research.needs.find((need) => need.room === 'IDL');
  assert.equal(idl.tier, 'must-add');
  assert.equal(idl.rank, 3);
  assert.ok(idl.departingLikely.includes('LJ McCray'));
  assert.equal(idl.returning.includes('LJ McCray'), false);
  assert.match(idl.hunt, /5-tech/);
  assert.match(idl.hunt, /3-tech/);
  assert.match(idl.why, /JACK \(Woods\) is a different room/);
  const edge = research.needs.find((need) => need.room === 'EDGE');
  assert.equal(edge.tier, 'watch');
  assert.equal(edge.rank, 7);
  assert.match(edge.hunt, /JACK/);
  assert.match(edge.why, /Wafle re-signed/);
  assert.deepEqual(
    research.needs.map((need) => need.room),
    ['OT', 'CB', 'IDL', 'QB', 'S', 'LB', 'EDGE', 'WR', 'RB', 'TE', 'IOL']
  );
  assert.equal(research.needs[0].room, 'OT');
  assert.equal(research.needs[0].tier, 'must-add');
});

test('fan incoming portal board is still empty', async () => {
  const board = await getPortalBoard();
  assert.equal(board.count, 0);
  assert.equal(board.incoming.length, 0);
});

test('NCAA football window is January 4-13 2027, not December', () => {
  const nov20 = getPortalSeasonState(new Date('2026-11-20T18:00:00Z'));
  assert.equal(nov20.active, false);
  assert.equal(nov20.phase, 'portal-prep');
  assert.equal(nov20.nextWindowStart, '2027-01-04');

  const dec5 = getPortalSeasonState(new Date('2026-12-05T12:00:00Z'));
  assert.equal(dec5.active, false);
  assert.equal(dec5.phase, 'portal-prep');
  assert.equal(dec5.nextWindowStart, '2027-01-04');
  assert.equal(shouldRunPortalIntelJob(new Date('2026-12-05T12:00:00Z')), false);

  const jan4 = getPortalSeasonState(new Date('2027-01-04T12:00:00Z'));
  assert.equal(jan4.active, true);
  assert.equal(jan4.phase, 'portal-winter');
  assert.equal(shouldRunPortalIntelJob(new Date('2027-01-04T12:00:00Z')), true);

  const jan13 = getPortalSeasonState(new Date('2027-01-13T12:00:00Z'));
  assert.equal(jan13.active, true);

  const jan14 = getPortalSeasonState(new Date('2027-01-14T12:00:00Z'));
  assert.equal(jan14.active, false);
  assert.notEqual(jan14.phase, 'portal-winter');

  const april = getPortalSeasonState(new Date('2027-04-20T12:00:00Z'));
  assert.equal(april.active, false);
  assert.equal(shouldRunPortalIntelJob(new Date('2027-04-20T12:00:00Z')), false);
});
