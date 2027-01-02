const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getFanPortalPrep,
  getFanPortalPrepLive,
  overlayLiveHsClass,
  chipName,
  portalGapFitsNeed,
  daysUntilYmd,
  portalRoomForPos,
} = require('../../lib/portal-fan-prep');
const { fanPortalCandidatesFromResearch } = require('../../lib/portal-winter-research');
const { getPortalBoard } = require('../../lib/recruiting-store');

const OUTGOING_DESK_NAMES = [
  'Kahleil Jackson',
  'Bryce Thornton',
  'DJ Coleman',
  'Kamran James',
  'Jaden Robinson',
  'Eric Singleton Jr.',
  'Knijeah Harris',
  'Emmanuel Oyebadejo',
  'Jordy Lowery',
  'Javion Toombs',
  'Dijon Johnson',
  'Cormani McClain',
  'Caden Jones',
  'LJ McCray',
  'Tramell Jones Jr.',
  'Luke Wafle',
];

test('fan portal prep is the January 2027 war room without named candidates', () => {
  const prep = getFanPortalPrep(new Date('2026-11-25T18:00:00Z'));
  assert.equal(prep.fanShip, false);
  assert.equal(prep.status, 'prep');
  assert.equal(prep.window.opens, '2027-01-04');
  assert.equal(prep.window.closes, '2027-01-13');
  assert.equal(prep.window.label, 'January 4–13, 2027');
  assert.equal(prep.window.daysUntilOpen, 40);
  assert.equal(daysUntilYmd('2027-01-04', new Date('2026-11-28T03:55:00Z')), 38);
  assert.equal(portalRoomForPos('HB'), 'RB');
  assert.equal(portalRoomForPos('G'), 'IOL');
  assert.equal(prep.season.phase, 'portal-prep');
  assert.equal(prep.thesis.addCount, '10–12 difference makers');
  assert.equal(prep.thesis.not, '');
  assert.match(prep.thesis.line, /Ranked holes/);
  assert.doesNotMatch(prep.thesis.line, /practice bodies/);
  assert.doesNotMatch(prep.thesis.line, /NIL decides/);
  assert.equal(prep.incomingCount, 0);
  assert.equal(prep.rooms[0].room, 'OT');
  assert.equal(prep.rooms[0].tier, 'must-add');
  assert.match(prep.rooms[0].hunt, /one-year starter still counts/);
  assert.doesNotMatch(prep.rooms[0].hunt, /2\+ years left/);
  assert.doesNotMatch(prep.rooms[0].hunt, /budget holds/);
  const hunts = prep.rooms.map((row) => row.hunt).join('\n');
  assert.doesNotMatch(hunts, /a count/);
  assert.doesNotMatch(hunts, /a body/);
  assert.doesNotMatch(hunts, /depth body/);
  assert.doesNotMatch(hunts, /10–12 slot/);
  const safety = prep.rooms.find((row) => row.room === 'S');
  assert.ok(safety);
  assert.equal(safety.tier, 'watch');
  assert.match(safety.dek, /leftover year/);
  assert.match(safety.dek, /not the first January slot/);
  assert.doesNotMatch(safety.dek, /One-year safeties leave a hole/);
  assert.doesNotMatch(safety.dek, /hunt stays live if the starters take another year/);
  const cb = prep.rooms.find((row) => row.room === 'CB');
  assert.equal(cb.tier, 'must-add');
  assert.equal(prep.rooms[1].room, 'CB');
  assert.equal('decisionYear' in prep, false);
  assert.equal('ifStay' in prep, false);
  assert.equal('ifLeave' in prep, false);
  assert.deepEqual(prep.mustAdd, ['OT', 'CB', 'IDL', 'QB']);
  assert.equal(prep.rooms[2].room, 'IDL');
  assert.equal(prep.rooms[2].tier, 'must-add');
  assert.match(prep.rooms[2].dek, /End snaps are walking/);
  assert.match(prep.rooms[2].hunt, /5-tech/);
  assert.match(prep.rooms[2].hunt, /3-tech/);
  assert.match(prep.rooms[2].hunt, /Not JACK/);
  assert.equal(portalRoomForPos('END'), 'IDL');
  assert.equal(portalRoomForPos('NOSE'), 'IDL');
  assert.equal(portalRoomForPos('JACK'), 'EDGE');
  assert.equal(portalRoomForPos('DE'), 'EDGE');
  assert.deepEqual(
    prep.rooms.map((row) => row.room),
    ['OT', 'CB', 'IDL', 'QB', 'S', 'LB', 'EDGE', 'WR', 'RB', 'TE', 'IOL']
  );
  assert.ok(prep.rooms.length >= 8);
  assert.equal('namedCandidates' in prep, false);
  assert.equal('outgoingLikely' in prep, false);
  assert.equal('departingLikely' in prep, false);
  assert.equal(fanPortalCandidatesFromResearch().length, 0);

  const blob = JSON.stringify(prep);
  for (const name of OUTGOING_DESK_NAMES) {
    assert.equal(blob.includes(name), false, `fan prep leaked ${name}`);
  }
});

test('fan incoming portal board stays empty until Charles ships names', async () => {
  const board = await getPortalBoard();
  assert.equal(board.count, 0);
  assert.equal(board.incoming.length, 0);
});

test('portal-prep first-paint seed matches live fan rooms', async () => {
  const fs = require('fs');
  const path = require('path');
  const seedPath = path.join(__dirname, '../../../client/lib/portal-prep-seed.json');
  const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  const prep = await getFanPortalPrepLive(new Date('2026-11-25T18:00:00Z'));
  assert.equal(seed.prep.fanShip, false);
  assert.equal(seed.prep.thesis.not, '');
  assert.match(seed.prep.thesis.line, /Ranked holes/);
  assert.doesNotMatch(seed.prep.thesis.line, /practice bodies/);
  assert.deepEqual(
    seed.prep.rooms.map((row) => row.room),
    prep.rooms.map((row) => row.room)
  );
  assert.equal(seed.prep.window.opens, '2027-01-04');
  for (const room of seed.prep.rooms) {
    assert.equal(
      (room.scanTargets || []).length,
      0,
      `${room.room} first-paint must not bake moving call names`
    );
  }
});

test('live prep returns GatorVault calls without waiting on HS overlay', async () => {
  const started = Date.now();
  const prep = await getFanPortalPrepLive(new Date('2026-11-25T18:00:00Z'));
  assert.ok(Date.now() - started < 1500, 'call names should not wait on the 2027 HS overlay');
  const ot = prep.rooms.find((row) => row.room === 'OT');
  assert.ok(ot);
  assert.ok((ot.scanTargets || []).length >= 2, 'OT should carry last-good GatorVault calls');
});

test('live portal rooms show HS signed context, not remaining HS targets', async () => {
  const prep = await overlayLiveHsClass(getFanPortalPrep(new Date('2026-11-25T18:00:00Z')));
  const byRoom = Object.fromEntries(prep.rooms.map((row) => [row.room, row]));
  const otNames = (byRoom.OT.alreadySigned || []).map(chipName);
  const iolNames = (byRoom.IOL.alreadySigned || []).map(chipName);
  const rbRecruiting = (byRoom.RB.stillRecruiting || []).map(chipName);
  const rbGaps = (byRoom.RB.gapFillers || []).map(chipName);
  assert.ok(otNames.includes('Elijah Hutcheson'));
  assert.ok(otNames.includes('Moreno Fisher'));
  assert.equal(otNames.includes('Maxwell Hiller'), false);
  assert.equal(otNames.includes('Peyton Miller'), false);
  assert.ok(iolNames.includes('Maxwell Hiller'));
  assert.ok(iolNames.includes('Peyton Miller'));
  assert.equal(rbRecruiting.includes('Tranard Roberts'), false);
  assert.equal(rbGaps.includes('Tranard Roberts'), false);
  assert.equal((byRoom.OT.gapFillers || []).length, 0);
  assert.ok((byRoom.OT.scanTargets || []).length >= 2, 'OT should carry last-good GatorVault calls');
  assert.ok((byRoom.S.scanTargets || []).length >= 3, 'S should carry last-good GatorVault calls');
  assert.ok((byRoom.QB.scanTargets || []).length >= 3, 'QB should carry last-good GatorVault calls');
  assert.ok((byRoom.CB.scanTargets || []).length >= 3, 'CB should carry GatorVault calls');
  assert.ok((byRoom.IOL.scanTargets || []).length >= 1, 'IOL should carry GatorVault calls');
  const sNames = (byRoom.S.scanTargets || []).map(chipName);
  const idlNames = (byRoom.IDL.scanTargets || []).map(chipName);
  assert.equal(sNames.includes('Javon Bejarano'), false);
  assert.equal(idlNames.includes('Anthony Bynum'), false);
  assert.equal(prep.incomingCount, 0);
  const blob = JSON.stringify(prep);
  for (const name of OUTGOING_DESK_NAMES) {
    assert.equal(blob.includes(name), false, `live prep leaked ${name}`);
  }
});

test('gap fillers must be portal players who fill that hole', () => {
  const fit = {
    category: 'portal',
    name: 'Sample Tackle',
    position: 'OT',
    school: 'Georgia',
  };
  assert.equal(portalGapFitsNeed(fit, 'OT'), true);
  assert.equal(portalGapFitsNeed({ ...fit, position: 'WR' }, 'OT'), false);
  assert.equal(portalGapFitsNeed({ ...fit, category: 'recruit' }, 'OT'), false);
  assert.equal(portalGapFitsNeed({ ...fit, committedTo: 'Florida' }, 'OT'), false);
  assert.equal(portalGapFitsNeed({ ...fit, school: '' }, 'OT'), false);
  assert.equal(
    portalGapFitsNeed(
      { category: 'recruit', name: 'Tranard Roberts', position: 'RB', school: 'IMG' },
      'RB'
    ),
    false
  );
});
