const test = require('node:test');
const assert = require('node:assert/strict');
const {
  loadWinter2027PortalResearch,
  loadFloridaStays,
  floridaStayNames,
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
  assert.doesNotMatch(safety.ifLeave, /Both starting safety spots open/);
  assert.doesNotMatch(safety.ifLeave, /Must add/);
  assert.ok(safety.returning.includes('DJ Coleman'));
  assert.ok(safety.returning.includes('Cam Dooley'));
  assert.ok(safety.returning.includes('Kanye Clark'));
  assert.deepEqual(safety.departingLikely, ['Alfonzo Allen Jr.']);
  assert.match(safety.why, /not a Must add/);
  assert.doesNotMatch(safety.why, /either way/);
  assert.doesNotMatch(safety.why, /on one year/);
  const cb = research.needs.find((need) => need.room === 'CB');
  assert.equal(cb.tier, 'must-add');
  assert.equal(cb.rank, 2);
  const qb = research.needs.find((need) => need.room === 'QB');
  assert.equal(qb.tier, 'high');
  assert.equal(research.needs[0].room, 'OT');
  assert.equal(research.needs[0].tier, 'must-add');
});

test('Dec 17 Florida re-signs lock Coleman off the extra-year board', () => {
  const stays = loadFloridaStays();
  const names = floridaStayNames();
  assert.equal(stays.length, 19);
  assert.ok(names.includes('DJ Coleman'));
  assert.ok(names.includes('Aaron Philo'));
  assert.ok(names.includes('Jayden Woods'));
  assert.ok(names.includes('Jamari Lyons'));
  const extraYear = extraYearDecisionNames();
  assert.equal(extraYear.includes('DJ Coleman'), false);
  const research = loadWinter2027PortalResearch();
  const edge = research.needs.find((need) => need.room === 'EDGE');
  assert.ok(edge.returning.includes('Jayden Woods'));
  const idl = research.needs.find((need) => need.room === 'IDL');
  assert.ok(idl.returning.includes('Jamari Lyons'));
  assert.ok(idl.returning.includes('Brendan Bett'));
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
