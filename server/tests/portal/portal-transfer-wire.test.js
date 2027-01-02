const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseTransferPortalText,
  enrichFloridaOut,
  applyFloridaOutsToRooms,
  applyEntriesToChip,
  bumpTierForOut,
  WIRE_HANDLES,
  HIGH_ALERT_HANDLES,
  maxPostsForWireHandle,
  promoteEnteredChips,
  persistEnteredHuntChip,
  persistReturnedStay,
  persistDraftDeclare,
  shouldPromoteEnteredHunt,
  shouldKeepEnteredWatch,
  runTransferWireSweep,
} = require('../../lib/portal-transfer-wire');
const { getFanPortalPrep, getFanPortalPrepLive, isFloridaSchoolName } = require('../../lib/portal-fan-prep');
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

test('Hayes Caden Jones tweet stamps a rotation OT Florida-out', () => {
  const row = parseTransferPortalText(
    'NEWS: Florida OT Caden Jones is entering the @TransferPortal, his agent tells @On3\n\nThe 6\'8 325 OT made 14 career starts for the Gators and will have 1 year of eligibility left'
  );
  assert.equal(row.kind, 'florida_out');
  assert.equal(row.name, 'Caden Jones');
  assert.equal(row.school, 'Florida');
  assert.equal(row.room, 'OT');
  assert.equal(row.reporter, 'On3');
  const enriched = enrichFloridaOut(row);
  assert.equal(enriched.ufRoster, true);
  assert.equal(enriched.depth, 'rotation');
  assert.equal(bumpTierForOut('must-add', 'rotation'), 'must-add');
});

test('Hayes NEWS true-freshman tweets stamp Florida-outs, not hunt names', () => {
  const mccoy = parseTransferPortalText(
    'NEWS: Florida true freshman DL JaReylan McCoy plans to enter the @TransferPortal, he tells @On3'
  );
  assert.equal(mccoy.kind, 'florida_out');
  assert.equal(mccoy.name, 'JaReylan McCoy');
  assert.equal(mccoy.school, 'Florida');
  assert.equal(mccoy.room, 'IDL');
  assert.equal(isFloridaSchoolName(mccoy.school), true);
  const luckas = parseTransferPortalText(
    "NEWS: Florida true freshman OT Javarii Luckas plans to enter the @TransferPortal, he tells @On3"
  );
  assert.equal(luckas.kind, 'florida_out');
  assert.equal(luckas.name, 'Javarii Luckas');
  assert.equal(luckas.room, 'OT');
  const groce = parseTransferPortalText(
    'NEWS: Florida true freshman WR Davian Groce plans to enter the @TransferPortal, he tells @On3'
  );
  assert.equal(groce.kind, 'florida_out');
  assert.equal(groce.name, 'Davian Groce');
  assert.equal(groce.room, 'WR');
});

test('unused true-freshman Florida-outs do not manufacture a hunt hole', () => {
  const rooms = applyFloridaOutsToRooms(
    [
      { room: 'IDL', tier: 'high', tierLabel: 'High' },
      { room: 'OT', tier: 'must-add', tierLabel: 'Must add' },
      { room: 'WR', tier: 'watch', tierLabel: 'Watch' },
      { room: 'CB', tier: 'high', tierLabel: 'High' },
    ],
    [
      { room: 'IDL', depth: 'roster', kind: 'florida_out' },
      { room: 'OT', depth: 'roster', kind: 'florida_out' },
      { room: 'WR', depth: 'roster', kind: 'florida_out' },
      { room: 'CB', depth: 'rotation', kind: 'florida_out' },
    ]
  );
  assert.equal(rooms.find((row) => row.room === 'IDL').tier, 'high');
  assert.equal(rooms.find((row) => row.room === 'OT').tier, 'must-add');
  assert.equal(rooms.find((row) => row.room === 'WR').tier, 'watch');
  assert.equal(rooms.find((row) => row.room === 'CB').tier, 'must-add');
  assert.equal(bumpTierForOut('high', 'roster'), 'high');
  assert.equal(bumpTierForOut('watch', 'roster'), 'watch');
});

test('Dijon Johnson leaving UF makes CB a Must add hole without painting his name', () => {
  const prep = getFanPortalPrep(new Date('2026-12-01T21:30:00Z'));
  assert.ok(prep.mustAdd.includes('CB'));
  assert.equal(prep.mustAdd.includes('WR'), false);
  const wr = prep.rooms.find((row) => row.room === 'WR');
  const idl = prep.rooms.find((row) => row.room === 'IDL');
  assert.equal(wr.tier, 'watch');
  assert.equal(idl.tier, 'must-add');
  const blob = JSON.stringify(prep);
  assert.equal(blob.includes('Dijon Johnson'), false);
  assert.equal(blob.includes('JaReylan McCoy'), false);
  assert.equal(blob.includes('Javarii Luckas'), false);
  assert.equal(blob.includes('Davian Groce'), false);
  assert.equal(blob.includes('Caden Jones'), false);
  assert.equal(blob.includes('LJ McCray'), false);
  assert.equal(blob.includes('Cormani McClain'), false);
  assert.equal(blob.includes('Tramell Jones Jr.'), false);
});

test('Hayes Rutgers OT Giwa copy stamps ENTERING without jumping Hubbard', () => {
  const event = parseTransferPortalText(
    "NEWS: Rutgers starting OT Moshood Giwa is entering the NCAA Transfer Portal, a source tells @On3\n\nThe 6'6 316 OT earned All-Big 10 honors in 2026"
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'moshood-giwa');
  assert.equal(event.room, 'OT');
  assert.equal(isFloridaSchoolName(event.school), false);
  const chip = {
    name: 'Moshood Giwa',
    slug: 'moshood-giwa',
    room: 'OT',
    roomTier: 'must-add',
    fromSchool: 'Rutgers Scarlet Knights',
    conferenceTier: 'p4',
    ht: '6\'6"',
    heightInches: 78,
    wt: 320,
    yearsLeft: 1,
    pffGrade: 77.8,
    snaps: 641,
    gvps: 80.1,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  const universe = {
    rooms: [{ room: 'OT', tier: 'must-add', rank: 1, urn: 97 }],
    hunt: {
      OT: [
        { ...chip, gvps: 80.1 },
        { name: 'Ethan Hubbard', slug: 'ethan-hubbard', gvps: 79.8, huntEligible: true, hasPpg: true, frameOk: true },
      ],
    },
    next: { OT: [] },
    watch: { OT: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'hunt');
  assert.equal(universe.hunt.OT[0].slug, 'moshood-giwa');
  assert.equal(universe.hunt.OT[1].slug, 'ethan-hubbard');
  const giwa = universe.hunt.OT.find((row) => row.slug === 'moshood-giwa');
  assert.equal(giwa.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(giwa.announcedPortal, true);
  assert.equal(giwa.gvps, 80.1);
});

test('Giwa Hayes enter stays OT Call #1 as CONFIRMED ENTRY ahead of Hubbard', async () => {
  const prep = await getFanPortalPrepLive(new Date('2027-01-01T16:00:00Z'));
  const ot = prep.rooms.find((row) => row.room === 'OT');
  const names = (ot.scanTargets || []).map((row) => row.name);
  assert.equal(names[0], 'Moshood Giwa');
  assert.ok(names.includes('Ethan Hubbard'), `OT hunt was ${names.join(', ')}`);
  const giwa = (ot.scanTargets || []).find((row) => row.slug === 'moshood-giwa');
  const hubbard = (ot.scanTargets || []).find((row) => row.slug === 'ethan-hubbard');
  assert.equal(giwa.announcedPortal, true);
  assert.equal(giwa.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(giwa.gvpsScore, 80.1);
  assert.equal(hubbard.gvpsScore, 79.8);
  assert.equal(names.indexOf('Ethan Hubbard'), 1);
  assert.equal(JSON.stringify(prep.incoming || []).includes('Giwa'), false);
});

test('Nakos Florida CB McClain expected-to-enter stamps a starter Florida-out', () => {
  const row = parseTransferPortalText(
    'NEW: Florida CB Cormani McClain is expected to enter the NCAA transfer portal, @PeteNakos and @Hayesfawcett3 report.'
  );
  assert.equal(row.kind, 'florida_out');
  assert.equal(row.name, 'Cormani McClain');
  assert.equal(row.school, 'Florida');
  assert.equal(row.room, 'CB');
  assert.equal(row.reporter, 'PeteNakos');
  const enriched = enrichFloridaOut(row);
  assert.equal(enriched.ufRoster, true);
  assert.equal(enriched.depth, 'starter');
  assert.equal(bumpTierForOut('must-add', 'starter'), 'must-add');
});

test('Hayes Florida QB Jones Jr. tweet stamps a starter Florida-out', () => {
  const row = parseTransferPortalText(
    'NEWS: Florida QB Tramell Jones Jr. is entering the NCAA Transfer Portal, he tells @On3\n\nThe former Four-Star Recruit has totaled 912 passing yards and 6 TDs in his career'
  );
  assert.equal(row.kind, 'florida_out');
  assert.equal(row.name, 'Tramell Jones Jr.');
  assert.equal(row.school, 'Florida');
  assert.equal(row.room, 'QB');
  assert.equal(row.reporter, 'On3');
  const enriched = enrichFloridaOut(row);
  assert.equal(enriched.ufRoster, true);
  assert.equal(enriched.depth, 'starter');
  assert.equal(bumpTierForOut('high', 'starter'), 'must-add');
});

test('Jones Jr. leaving UF makes QB Must add without painting his name', async () => {
  const prep = await getFanPortalPrepLive(new Date('2027-01-01T20:00:00Z'));
  const qb = prep.rooms.find((row) => row.room === 'QB');
  assert.equal(qb.tier, 'must-add');
  assert.match(qb.dek, /scholarship quarterback is walking/i);
  assert.match(qb.dek, /Year-1 starter is the buy/);
  assert.doesNotMatch(qb.dek, /Tramell/);
  const names = (qb.scanTargets || []).map((row) => row.name);
  assert.equal(names[0], 'Marcus Stokes');
  assert.ok(names.includes('David McComb'), `QB hunt was ${names.join(', ')}`);
  assert.ok(names.includes('Deshawn Purdie'), `QB hunt was ${names.join(', ')}`);
  assert.equal(names.includes('Tramell Jones Jr.'), false);
  assert.equal((qb.scanTargets || []).some((row) => /tramell-jones/i.test(row.slug || row.name || '')), false);
  const blob = JSON.stringify(prep);
  assert.equal(blob.includes('Tramell Jones Jr.'), false);
  assert.equal(JSON.stringify(prep.incoming || []).includes('Jones'), false);
});

test('McClain leaving UF keeps CB Must add without painting his name', async () => {
  const prep = await getFanPortalPrepLive(new Date('2027-01-01T16:00:00Z'));
  const cb = prep.rooms.find((row) => row.room === 'CB');
  assert.equal(cb.tier, 'must-add');
  assert.match(cb.dek, /starter is walking/i);
  assert.match(cb.dek, /Rotation already walked/);
  const blob = JSON.stringify(prep);
  assert.equal(blob.includes('Cormani McClain'), false);
  assert.equal((cb.scanTargets || []).some((row) => /mcclain/i.test(row.slug || row.name || '')), false);
  assert.equal(JSON.stringify(prep.incoming || []).includes('McClain'), false);
});

test('Hayes LJ McCray tweet stamps a starter IDL Florida-out', () => {
  const row = parseTransferPortalText(
    'NEWS: Florida DL LJ McCray is entering the @TransferPortal, he tells @On3\n\nThe 6\'7 275 DL totaled 27 tackles, 3 sacks, and 2 PDs in 18 games with the Gators'
  );
  assert.equal(row.kind, 'florida_out');
  assert.equal(row.name, 'LJ McCray');
  assert.equal(row.school, 'Florida');
  assert.equal(row.room, 'IDL');
  assert.equal(row.reporter, 'On3');
  const enriched = enrichFloridaOut(row);
  assert.equal(enriched.ufRoster, true);
  assert.equal(enriched.depth, 'starter');
  assert.equal(bumpTierForOut('high', 'starter'), 'must-add');
  const rooms = applyFloridaOutsToRooms(
    [{ room: 'IDL', tier: 'high', tierLabel: 'High' }],
    [enriched]
  );
  assert.equal(rooms[0].tier, 'must-add');
});

test('On3 Nakos Memphis-star tweet stamps Marcus Stokes as a hunt entry', () => {
  const row = parseTransferPortalText(
    'BREAKING: Memphis star QB Marcus Stokes plans to enter the NCAA transfer portal, @PeteNakos reports.\n\nStokes totaled 3,307 passing yards and 35 total touchdowns this season.'
  );
  assert.equal(row.kind, 'enter');
  assert.equal(row.name, 'Marcus Stokes');
  assert.equal(row.school, 'Memphis');
  assert.equal(row.room, 'QB');
  assert.equal(row.reporter, 'PeteNakos');
  const chip = applyEntriesToChip(
    { name: 'Marcus Stokes', slug: 'marcus-stokes', fromSchool: 'Memphis Tigers', announcedPortal: false },
    [row]
  );
  assert.equal(chip.announcedPortal, true);
  assert.equal(chip.portalStatus, 'CONFIRMED ENTRY');
});

test('Hayes Safety tweet stamps Tae Harris enter and keeps him off the S hunt', async () => {
  const row = parseTransferPortalText(
    'BREAKING: Georgia Tech starting Safety Tae Harris is entering the @TransferPortal, he tells @On3\n\nHarris totaled 96 tackles, 7 PD, and 1 FF through his first 2 seasons'
  );
  assert.equal(row.kind, 'enter');
  assert.equal(row.name, 'Tae Harris');
  assert.equal(row.school, 'Georgia Tech');
  assert.equal(row.position, 'S');
  assert.equal(row.room, 'S');
  assert.equal(row.reporter, 'On3');
  const chip = {
    name: 'Tae Harris',
    slug: 'tae-harris',
    room: 'S',
    roomTier: 'must-add',
    fromSchool: 'Georgia Tech Yellow Jackets',
    conferenceTier: 'p4',
    ht: '5\' 11"',
    heightInches: 71,
    wt: 205,
    yearsLeft: 3,
    pffGrade: null,
    snaps: null,
    huntEligible: false,
    hasPpg: true,
    frameOk: false,
    incomplete: false,
    gvps: 70,
  };
  assert.equal(shouldPromoteEnteredHunt(chip, 'S', 'must-add'), false);
  const universe = {
    rooms: [{ room: 'S', tier: 'must-add', rank: 2, urn: 90 }],
    hunt: { S: [{ name: 'Alex McLaughlin', slug: 'alex-mclaughlin', gvps: 89.2 }] },
    next: { S: [] },
    watch: { S: [] },
  };
  const result = persistEnteredHuntChip(row, chip, { universe, dryRun: true });
  assert.equal(result.promoted, false);
  assert.equal(result.reason, 'not-hunt-fit');
  assert.equal(
    (universe.hunt.S || []).some((item) => item.slug === 'tae-harris'),
    false
  );
  const prep = await getFanPortalPrepLive(new Date('2026-12-01T22:55:00Z'));
  const safety = prep.rooms.find((item) => item.room === 'S');
  const names = (safety.scanTargets || []).map((item) => item.name);
  assert.equal(names.includes('Tae Harris'), false);
  assert.equal(JSON.stringify(prep).includes('Tae Harris'), false);
});

test('Nakos Miami (Ohio) QB copy stamps McComb ENTERING without jumping Stokes', () => {
  const event = parseTransferPortalText(
    'Miami (Ohio) QB David McComb plans to enter the transfer portal, @PeteNakos reports. Threw for 1,121 yards with 10 total TDs in four games before an injury.'
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'david-mccomb');
  assert.equal(event.room, 'QB');
  assert.equal(isFloridaSchoolName(event.school), false);
  const chip = {
    name: 'David McComb',
    slug: 'david-mccomb',
    room: 'QB',
    roomTier: 'high',
    fromSchool: 'Miami (OH) RedHawks',
    conferenceTier: 'g5',
    ht: '6\'4"',
    heightInches: 76,
    wt: 220,
    yearsLeft: 3,
    gvps: 82.4,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  const universe = {
    rooms: [{ room: 'QB', tier: 'high', rank: 3, urn: 88 }],
    hunt: {
      QB: [
        {
          name: 'Marcus Stokes',
          slug: 'marcus-stokes',
          gvps: 84.4,
          huntEligible: true,
          hasPpg: true,
          frameOk: true,
          announcedPortal: true,
          portalStatus: 'CONFIRMED ENTRY',
        },
        { ...chip, gvps: 82.4 },
        { name: 'Deshawn Purdie', slug: 'deshawn-purdie', gvps: 82.3, huntEligible: true, hasPpg: true, frameOk: true },
      ],
    },
    next: { QB: [] },
    watch: { QB: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'hunt');
  assert.equal(universe.hunt.QB[0].slug, 'marcus-stokes');
  assert.equal(universe.hunt.QB[1].slug, 'david-mccomb');
  const mccomb = universe.hunt.QB.find((row) => row.slug === 'david-mccomb');
  assert.equal(mccomb.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(mccomb.announcedPortal, true);
  assert.equal(mccomb.gvps, 82.4);
});

test('Nakos Underwood copy stamps ENTERING on QB Watch without taking the Call', async () => {
  const event = parseTransferPortalText(
    "Michigan quarterback Bryce Underwood plans to enter the NCAA transfer portal, his rep Brandon Grier of Equity Sports tells On3's Pete Nakos and Hayes Fawcett."
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'bryce-underwood');
  assert.equal(event.school, 'Michigan');
  assert.equal(event.room, 'QB');
  const chip = {
    name: 'Bryce Underwood',
    slug: 'bryce-underwood',
    espnId: '5141741',
    room: 'QB',
    roomTier: 'high',
    fromSchool: 'Michigan Wolverines',
    conferenceTier: 'p4',
    ht: '6\' 4"',
    heightInches: 76,
    wt: 230,
    yearsLeft: 3,
    passingAttempts: 173,
    passingYards: 1163,
    gvps: 47.5,
    huntEligible: false,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  assert.equal(shouldPromoteEnteredHunt(chip, 'QB', 'high'), false);
  assert.equal(shouldKeepEnteredWatch(chip), true);
  const universe = {
    rooms: [{ room: 'QB', tier: 'high', rank: 3, urn: 88 }],
    hunt: {
      QB: [
        { name: 'Marcus Stokes', slug: 'marcus-stokes', gvps: 84.4, huntEligible: true, hasPpg: true, frameOk: true },
        { name: 'David McComb', slug: 'david-mccomb', gvps: 82.4, huntEligible: true, hasPpg: true, frameOk: true },
        { name: 'Deshawn Purdie', slug: 'deshawn-purdie', gvps: 82.3, huntEligible: true, hasPpg: true, frameOk: true },
      ],
    },
    next: { QB: [] },
    watch: { QB: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'watch');
  assert.equal(universe.watch.QB[0].slug, 'bryce-underwood');
  assert.equal(universe.watch.QB[0].portalStatus, 'CONFIRMED ENTRY');
  assert.equal(universe.watch.QB[0].announcedPortal, true);
  assert.equal(
    (universe.hunt.QB || []).some((row) => row.slug === 'bryce-underwood'),
    false
  );
  assert.equal(universe.hunt.QB.map((row) => row.slug).join(','), 'marcus-stokes,david-mccomb,deshawn-purdie');
  const prep = await getFanPortalPrepLive(new Date('2026-12-21T20:30:00Z'));
  const qb = prep.rooms.find((row) => row.room === 'QB');
  const names = (qb.scanTargets || []).map((row) => row.name);
  assert.equal(names.includes('Bryce Underwood'), false);
  assert.equal(names[0], 'Marcus Stokes');
});

test('Marcus Stokes lands on the QB hunt as CONFIRMED ENTRY without hitting incoming', async () => {
  const prep = await getFanPortalPrepLive(new Date('2026-12-01T22:30:00Z'));
  const qb = prep.rooms.find((row) => row.room === 'QB');
  const names = (qb.scanTargets || []).map((row) => row.name);
  assert.equal(names.includes('Marcus Stokes'), true);
  const stokes = (qb.scanTargets || []).find((row) => row.slug === 'marcus-stokes');
  assert.equal(stokes.announcedPortal, true);
  assert.equal(stokes.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(names[0], 'Marcus Stokes');
  assert.equal(names.includes('Mason Heintschel'), false);
  assert.equal(names.includes('JC Evans'), false);
  assert.equal(!!stokes.incomplete, false);
});

test('Liberty QB Purdie copy stamps ENTERING without jumping Stokes or McComb', () => {
  const event = parseTransferPortalText(
    'Liberty QB Deshawn Purdie has entered the NCAA transfer portal'
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'deshawn-purdie');
  assert.equal(event.room, 'QB');
  assert.equal(isFloridaSchoolName(event.school), false);
  const chip = {
    name: 'Deshawn Purdie',
    slug: 'deshawn-purdie',
    room: 'QB',
    roomTier: 'high',
    fromSchool: 'Liberty Flames',
    conferenceTier: 'g5',
    ht: '6\'4"',
    heightInches: 76,
    wt: 228,
    yearsLeft: 2,
    gvps: 82.3,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  const universe = {
    rooms: [{ room: 'QB', tier: 'high', rank: 4, urn: 88 }],
    hunt: {
      QB: [
        {
          name: 'Marcus Stokes',
          slug: 'marcus-stokes',
          gvps: 84.4,
          huntEligible: true,
          hasPpg: true,
          frameOk: true,
          announcedPortal: true,
          portalStatus: 'CONFIRMED ENTRY',
        },
        {
          name: 'David McComb',
          slug: 'david-mccomb',
          gvps: 82.4,
          huntEligible: true,
          hasPpg: true,
          frameOk: true,
          announcedPortal: true,
          portalStatus: 'CONFIRMED ENTRY',
        },
        { ...chip, gvps: 82.3 },
      ],
    },
    next: { QB: [] },
    watch: { QB: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'hunt');
  assert.equal(universe.hunt.QB[0].slug, 'marcus-stokes');
  assert.equal(universe.hunt.QB[1].slug, 'david-mccomb');
  assert.equal(universe.hunt.QB[2].slug, 'deshawn-purdie');
  const purdie = universe.hunt.QB.find((row) => row.slug === 'deshawn-purdie');
  assert.equal(purdie.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(purdie.announcedPortal, true);
  assert.equal(purdie.gvps, 82.3);
});

test('McComb Nakos enter stays QB Call #2 as CONFIRMED ENTRY behind Stokes', async () => {
  const prep = await getFanPortalPrepLive(new Date('2026-12-26T05:00:00Z'));
  const qb = prep.rooms.find((row) => row.room === 'QB');
  const names = (qb.scanTargets || []).map((row) => row.name);
  assert.equal(names[0], 'Marcus Stokes');
  assert.ok(names.includes('David McComb'), `QB hunt was ${names.join(', ')}`);
  const stokes = (qb.scanTargets || []).find((row) => row.slug === 'marcus-stokes');
  const mccomb = (qb.scanTargets || []).find((row) => row.slug === 'david-mccomb');
  assert.equal(stokes.gvpsScore, 84.4);
  assert.equal(mccomb.announcedPortal, true);
  assert.equal(mccomb.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(mccomb.gvpsScore, 82.4);
  assert.equal(JSON.stringify(prep.incoming || []).includes('McComb'), false);
});

test('Purdie desk enter stays on the QB Call as CONFIRMED ENTRY behind Stokes', async () => {
  const prep = await getFanPortalPrepLive(new Date('2026-12-31T16:00:00Z'));
  const qb = prep.rooms.find((row) => row.room === 'QB');
  const names = (qb.scanTargets || []).map((row) => row.name);
  assert.equal(names[0], 'Marcus Stokes');
  assert.ok(names.includes('David McComb'), `QB hunt was ${names.join(', ')}`);
  assert.ok(names.includes('Deshawn Purdie'), `QB hunt was ${names.join(', ')}`);
  const stokes = (qb.scanTargets || []).find((row) => row.slug === 'marcus-stokes');
  const mccomb = (qb.scanTargets || []).find((row) => row.slug === 'david-mccomb');
  const purdie = (qb.scanTargets || []).find((row) => row.slug === 'deshawn-purdie');
  assert.equal(stokes.gvpsScore, 84.4);
  assert.equal(mccomb.gvpsScore, 82.4);
  assert.equal(purdie.announcedPortal, true);
  assert.equal(purdie.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(purdie.gvpsScore, 82.3);
  assert.equal(JSON.stringify(prep.incoming || []).includes('Purdie'), false);
});

test('Nakos Oregon QB Raiola copy stamps ENTERING without taking Purdie off', () => {
  const event = parseTransferPortalText(
    'NEWS: Oregon QB Dylan Raiola plans to enter the NCAA transfer portal, @PeteNakos reports.'
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'dylan-raiola');
  assert.equal(event.room, 'QB');
  assert.equal(event.school, 'Oregon');
  assert.equal(isFloridaSchoolName(event.school), false);
  const chip = {
    name: 'Dylan Raiola',
    slug: 'dylan-raiola',
    room: 'QB',
    roomTier: 'must-add',
    fromSchool: 'Oregon Ducks',
    conferenceTier: 'p4',
    ht: '6\' 3"',
    heightInches: 75,
    wt: 232,
    yearsLeft: 2,
    passingAttempts: 318,
    passingYards: 2435,
    gvps: 82.6,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  const universe = {
    rooms: [{ room: 'QB', tier: 'must-add', rank: 4, urn: 88 }],
    hunt: {
      QB: [
        {
          name: 'Marcus Stokes',
          slug: 'marcus-stokes',
          gvps: 84.4,
          huntEligible: true,
          hasPpg: true,
          frameOk: true,
          announcedPortal: true,
          portalStatus: 'CONFIRMED ENTRY',
        },
        {
          name: 'David McComb',
          slug: 'david-mccomb',
          gvps: 82.4,
          huntEligible: true,
          hasPpg: true,
          frameOk: true,
          announcedPortal: true,
          portalStatus: 'CONFIRMED ENTRY',
        },
        {
          name: 'Deshawn Purdie',
          slug: 'deshawn-purdie',
          gvps: 82.3,
          huntEligible: true,
          hasPpg: true,
          frameOk: true,
          announcedPortal: true,
          portalStatus: 'CONFIRMED ENTRY',
        },
      ],
    },
    next: { QB: [] },
    watch: { QB: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'hunt');
  assert.equal(universe.hunt.QB[0].slug, 'marcus-stokes');
  assert.ok(universe.hunt.QB.some((row) => row.slug === 'deshawn-purdie'));
  assert.ok(universe.hunt.QB.some((row) => row.slug === 'david-mccomb'));
  const raiola = universe.hunt.QB.find((row) => row.slug === 'dylan-raiola');
  assert.ok(raiola);
  assert.equal(raiola.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(raiola.announcedPortal, true);
  assert.equal(raiola.gvps, 82.6);
  assert.equal(universe.hunt.QB.length, 4);
});

test('Raiola Nakos enter stays on the QB Call without taking Purdie off', async () => {
  const prep = await getFanPortalPrepLive(new Date('2027-01-01T20:00:00Z'));
  const qb = prep.rooms.find((row) => row.room === 'QB');
  const names = (qb.scanTargets || []).map((row) => row.name);
  assert.equal(names[0], 'Marcus Stokes');
  assert.ok(names.includes('Dylan Raiola'), `QB hunt was ${names.join(', ')}`);
  assert.ok(names.includes('David McComb'), `QB hunt was ${names.join(', ')}`);
  assert.ok(names.includes('Deshawn Purdie'), `QB hunt was ${names.join(', ')}`);
  const raiola = (qb.scanTargets || []).find((row) => row.slug === 'dylan-raiola');
  const purdie = (qb.scanTargets || []).find((row) => row.slug === 'deshawn-purdie');
  assert.equal(raiola.announcedPortal, true);
  assert.equal(raiola.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(raiola.gvpsScore, 82.6);
  assert.equal(purdie.announcedPortal, true);
  assert.equal(purdie.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(purdie.gvpsScore, 82.3);
  assert.equal(JSON.stringify(prep.incoming || []).includes('Raiola'), false);
  assert.equal(JSON.stringify(prep.incoming || []).includes('Purdie'), false);
});

test('CB GatorVault Call is formula order, not who entered', async () => {
  const prep = await getFanPortalPrepLive(new Date('2026-12-06T16:00:00Z'));
  const cb = prep.rooms.find((row) => row.room === 'CB');
  const names = (cb.scanTargets || []).map((row) => row.name);
  assert.equal(names[0], 'Davien Kerr');
  assert.equal(names.includes('Kaleb Beasley'), false, `CB hunt was ${names.join(', ')}`);
  assert.equal(names.includes('Antione Jackson'), false);
  assert.equal(names.includes('Charlie Comella'), false);
  const kerr = (cb.scanTargets || []).find((row) => row.slug === 'davien-kerr');
  assert.equal(kerr.gvpsScore, 92.1);
  assert.equal(!!kerr.announcedPortal, true);
});

test('Lawson 247Sports enter stays CB Call #3 as CONFIRMED ENTRY behind Kerr and Gordon', async () => {
  const prep = await getFanPortalPrepLive(new Date('2026-12-26T23:00:00Z'));
  const cb = prep.rooms.find((row) => row.room === 'CB');
  const names = (cb.scanTargets || []).map((row) => row.name);
  assert.equal(names[0], 'Davien Kerr');
  assert.equal(names[1], 'Brent Gordon Jr.');
  assert.ok(names.includes("Tay'vion Lawson"), `CB hunt was ${names.join(', ')}`);
  const kerr = (cb.scanTargets || []).find((row) => row.slug === 'davien-kerr');
  const gordon = (cb.scanTargets || []).find((row) => row.slug === 'brent-gordon-jr');
  const lawson = (cb.scanTargets || []).find((row) => row.slug === 'tayvion-lawson');
  assert.equal(kerr.gvpsScore, 92.1);
  assert.equal(gordon.announcedPortal, true);
  assert.equal(gordon.gvpsScore, 89.9);
  assert.equal(lawson.announcedPortal, true);
  assert.equal(lawson.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(lawson.gvpsScore, 87.7);
  assert.equal(names.indexOf("Tay'vion Lawson"), 2);
  assert.equal(JSON.stringify(prep.incoming || []).includes('Lawson'), false);
});

test('Beasley is Safety Watch, not Safety Call and not CB Call', async () => {
  const { loadGvpsUniverseBoard } = require('../../lib/portal-gvps-scan');
  const hunt = loadGvpsUniverseBoard();
  const cbHunt = hunt.filter((row) => row.room === 'CB').map((row) => row.slug);
  const sHunt = hunt.filter((row) => row.room === 'S').map((row) => row.slug);
  assert.equal(cbHunt.includes('kaleb-beasley'), false);
  assert.equal(sHunt.includes('kaleb-beasley'), false);
  const universe = require('../../data/portal/gvps-universe.json');
  const sWatch = (universe.watch && universe.watch.S) || [];
  assert.ok(
    sWatch.some((row) => row.slug === 'kaleb-beasley'),
    'Beasley should sit on Safety Watch for evaluation'
  );
  const prep = await getFanPortalPrepLive(new Date('2026-12-06T16:00:00Z'));
  const safety = prep.rooms.find((row) => row.room === 'S');
  const sNames = (safety.scanTargets || []).map((row) => row.name);
  assert.equal(sNames.includes('Kaleb Beasley'), false, `S hunt was ${sNames.join(', ')}`);
});

test('Ogbebor Thamel enter stays IDL Call as CONFIRMED ENTRY without jumping GVPS', async () => {
  const prep = await getFanPortalPrepLive(new Date('2026-12-14T16:00:00Z'));
  const idl = prep.rooms.find((row) => row.room === 'IDL');
  const names = (idl.scanTargets || []).map((row) => row.name);
  const ogbebor = (idl.scanTargets || []).find((row) => row.slug === 'nissi-ogbebor');
  assert.ok(ogbebor, `IDL hunt was ${names.join(', ')}`);
  assert.equal(ogbebor.announcedPortal, true);
  assert.equal(ogbebor.portalStatus, 'CONFIRMED ENTRY');
  assert.ok(ogbebor.gvpsScore >= 80);
  assert.equal(JSON.stringify(prep.incoming || []).includes('Ogbebor'), false);
});

test('Gabriel Hummer enter stays IDL Call as CONFIRMED ENTRY behind Ogbebor', async () => {
  const prep = await getFanPortalPrepLive(new Date('2026-12-24T18:00:00Z'));
  const idl = prep.rooms.find((row) => row.room === 'IDL');
  const names = (idl.scanTargets || []).map((row) => row.name);
  assert.ok(names.includes('Nissi Ogbebor'), `IDL hunt was ${names.join(', ')}`);
  assert.ok(names.includes('Nate Gabriel'), `IDL hunt was ${names.join(', ')}`);
  const ogbebor = (idl.scanTargets || []).find((row) => row.slug === 'nissi-ogbebor');
  const gabriel = (idl.scanTargets || []).find((row) => row.slug === 'nate-gabriel');
  assert.equal(ogbebor.announcedPortal, true);
  assert.ok(ogbebor.gvpsScore >= gabriel.gvpsScore);
  assert.equal(gabriel.announcedPortal, true);
  assert.equal(gabriel.portalStatus, 'CONFIRMED ENTRY');
  assert.ok(gabriel.gvpsScore >= 80);
  assert.equal(gabriel.wt, 295);
  assert.equal(JSON.stringify(prep.incoming || []).includes('Gabriel'), false);
});

test('Stevenson Hummer enter stays on the WR Call as CONFIRMED ENTRY behind Jones', async () => {
  const prep = await getFanPortalPrepLive(new Date('2026-12-16T16:00:00Z'));
  const wr = prep.rooms.find((row) => row.room === 'WR');
  const names = (wr.scanTargets || []).map((row) => row.name);
  assert.equal(names.includes('Collin Dixon'), false, `WR hunt was ${names.join(', ')}`);
  assert.equal(names.includes('Chris Lawson'), false, `WR hunt was ${names.join(', ')}`);
  assert.equal(names.includes('Isaiah Mizell'), false, `WR hunt was ${names.join(', ')}`);
  assert.equal(names[0], 'Rasean Jones');
  assert.ok(names.includes('Justin Stevenson'), `WR hunt was ${names.join(', ')}`);
  const jones = (wr.scanTargets || []).find((row) => row.slug === 'rasean-jones');
  const stevenson = (wr.scanTargets || []).find((row) => row.slug === 'justin-stevenson');
  assert.equal(!!jones.announcedPortal, false);
  assert.equal(jones.gvpsScore, 83);
  assert.equal(stevenson.announcedPortal, true);
  assert.equal(stevenson.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(stevenson.gvpsScore, 79.4);
  assert.equal(JSON.stringify(prep.incoming || []).includes('Stevenson'), false);
});

test('IDL GatorVault Call does not list a Power 4 true freshman already playing', async () => {
  const prep = await getFanPortalPrepLive(new Date('2026-12-07T14:00:00Z'));
  const idl = prep.rooms.find((row) => row.room === 'IDL');
  const names = (idl.scanTargets || []).map((row) => row.name);
  assert.equal(names.includes('Deuce Geralds'), false, `IDL hunt was ${names.join(', ')}`);
  assert.equal(names.includes('Mario Landino'), false, `IDL hunt was ${names.join(', ')}`);
  assert.ok(names.includes('Nissi Ogbebor'), `IDL hunt was ${names.join(', ')}`);
  assert.ok(names.length >= 2, 'IDL should still carry GatorVault calls');
});

test('IDL Call names Year-1 5-techs and Year-1 3-tech / nose', async () => {
  const prep = await getFanPortalPrepLive(new Date('2026-12-29T17:00:00Z'));
  const idl = prep.rooms.find((row) => row.room === 'IDL');
  const chips = idl.scanTargets || [];
  const names = chips.map((row) => row.name);
  const five = chips.filter((row) => row.idlJob === '5-tech');
  const three = chips.filter((row) => row.idlJob === '3-tech');
  assert.ok(five.length >= 2, `5-techs were ${five.map((row) => row.name).join(', ') || 'none'}; hunt ${names.join(', ')}`);
  assert.ok(three.length >= 2, `3-techs were ${three.map((row) => row.name).join(', ') || 'none'}; hunt ${names.join(', ')}`);
  assert.equal(chips[0] && chips[0].idlJob, '5-tech', `IDL hunt was ${names.join(', ')}`);
  assert.ok(String(five[0].conference || '').toLowerCase().includes('5-tech'), five[0].conference);
  assert.ok(names.includes('Joe Barna'), `IDL hunt was ${names.join(', ')}`);
  assert.ok(names.includes('Jabriel Rhodes-Nelson'), `IDL hunt was ${names.join(', ')}`);
  assert.ok(names.includes('Nissi Ogbebor'), `IDL hunt was ${names.join(', ')}`);
  assert.ok(names.includes('Nate Gabriel'), `IDL hunt was ${names.join(', ')}`);
  assert.equal(names.includes('Jirah Leaupepetele'), false, `IDL hunt was ${names.join(', ')}`);
  assert.equal(names.includes('Tunmise Adeleye'), false, `IDL hunt was ${names.join(', ')}`);
  assert.equal(names.includes('Michael Kilbane'), false, `IDL hunt was ${names.join(', ')}`);
  assert.equal(names.includes('Ibrahim Diawara'), false, `IDL hunt was ${names.join(', ')}`);
  assert.equal(names.includes('Kenyatta Hardge'), false, `IDL hunt was ${names.join(', ')}`);
  assert.equal(names.includes('Zion Grimes'), false, `IDL hunt was ${names.join(', ')}`);
});

test('an ENTERING 3-tech does not GVPS-slice a 5-tech off the IDL Call', () => {
  const event = {
    kind: 'enter',
    name: 'Jirah Leaupepetele',
    slug: 'jirah-leaupepetele',
    room: 'IDL',
  };
  const barna = {
    name: 'Joe Barna',
    slug: 'joe-barna',
    room: 'IDL',
    roomTier: 'must-add',
    ht: '6\'4"',
    heightInches: 76,
    wt: 280,
    gvps: 79.5,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
  };
  const rhodes = {
    name: 'Jabriel Rhodes-Nelson',
    slug: 'jabriel-rhodes-nelson',
    room: 'IDL',
    roomTier: 'must-add',
    ht: '6\'4"',
    heightInches: 76,
    wt: 270,
    gvps: 78.8,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
  };
  const ogbebor = {
    name: 'Nissi Ogbebor',
    slug: 'nissi-ogbebor',
    room: 'IDL',
    roomTier: 'must-add',
    ht: '6\'6"',
    heightInches: 78,
    wt: 300,
    gvps: 86.7,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    announcedPortal: true,
  };
  const gabriel = {
    name: 'Nate Gabriel',
    slug: 'nate-gabriel',
    room: 'IDL',
    roomTier: 'must-add',
    ht: '6\'3"',
    heightInches: 75,
    wt: 295,
    gvps: 80.7,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    announcedPortal: true,
  };
  const herold = {
    name: 'Blake Herold',
    slug: 'blake-herold',
    room: 'IDL',
    roomTier: 'must-add',
    ht: '6\'3"',
    heightInches: 75,
    wt: 300,
    gvps: 79.8,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
  };
  const jirah = {
    name: 'Jirah Leaupepetele',
    slug: 'jirah-leaupepetele',
    room: 'IDL',
    roomTier: 'must-add',
    ht: '6\'3"',
    heightInches: 75,
    wt: 349,
    gvps: 79.5,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
  };
  const universe = {
    rooms: [{ room: 'IDL', tier: 'must-add', rank: 3 }],
    hunt: { IDL: [barna, rhodes, ogbebor, gabriel, herold] },
    next: { IDL: [jirah] },
    watch: { IDL: [] },
  };
  const result = persistEnteredHuntChip(event, jirah, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  const afterEnter = (universe.hunt.IDL || []).map((row) => row.name);
  assert.ok(afterEnter.includes('Joe Barna'), `IDL hunt after enter was ${afterEnter.join(', ')}`);
  assert.ok(
    afterEnter.includes('Jabriel Rhodes-Nelson'),
    `IDL hunt after enter was ${afterEnter.join(', ')}`
  );
  assert.equal(afterEnter.includes('Jirah Leaupepetele'), false, `IDL hunt after enter was ${afterEnter.join(', ')}`);
  const painted = promoteEnteredChips(
    { IDL: [barna, rhodes, ogbebor, gabriel, herold] },
    universe,
    [event]
  );
  const names = (painted.IDL || []).map((row) => row.name);
  assert.equal((painted.IDL || [])[0] && (painted.IDL || [])[0].slug, 'joe-barna', `painted ${names.join(', ')}`);
  assert.ok(names.includes('Jabriel Rhodes-Nelson'), `painted ${names.join(', ')}`);
  assert.equal(names.includes('Jirah Leaupepetele'), false, `painted ${names.join(', ')}`);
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

test('wire polls high-alert portal desks plus Nakos and 247 circle', () => {
  const handles = WIRE_HANDLES.map((row) => row.handle);
  assert.deepEqual(handles, [
    'TransferPortal',
    '247SportsPortal',
    'PeteNakos',
    'Hayesfawcett3',
    'SWiltfong_',
    'chris_hummer',
    'On3',
    'RivalsPortal',
  ]);
  assert.equal(HIGH_ALERT_HANDLES.has('TransferPortal'), true);
  assert.equal(HIGH_ALERT_HANDLES.has('247SportsPortal'), true);
  assert.equal(HIGH_ALERT_HANDLES.has('PeteNakos'), false);
  assert.equal(maxPostsForWireHandle('TransferPortal'), 100);
  assert.equal(maxPostsForWireHandle('247SportsPortal'), 100);
  assert.equal(maxPostsForWireHandle('PeteNakos'), 40);
});

const STOKES_CHIP = {
  name: 'Marcus Stokes',
  slug: 'marcus-stokes',
  room: 'QB',
  roomTier: 'must-add',
  fromSchool: 'Memphis Tigers',
  conference: 'AAC',
  conferenceTier: 'g5',
  ht: '6\'2"',
  heightInches: 74,
  wt: 209,
  pffGrade: 87,
  snaps: 674,
  yearsLeft: 1,
  gvps: 84.4,
  huntEligible: true,
  hasPpg: true,
  frameOk: true,
  incomplete: false,
};

test('a hunt-fit enter that does not outperform #1 stays ranked, not jumped', () => {
  const event = parseTransferPortalText(
    'BREAKING: Memphis star QB Marcus Stokes plans to enter the NCAA transfer portal, @PeteNakos reports.\n\nStokes totaled 3,307 passing yards and 35 total touchdowns this season.'
  );
  const universe = {
    rooms: [{ room: 'QB', tier: 'must-add', rank: 3, urn: 88 }],
    hunt: {
      QB: [
        {
          name: 'Braden Atkinson',
          slug: 'braden-atkinson',
          gvps: 85.3,
          conferenceTier: 'p4',
          huntEligible: true,
        },
      ],
    },
    next: { QB: [{ ...STOKES_CHIP }] },
    watch: { QB: [] },
  };
  const result = persistEnteredHuntChip(event, STOKES_CHIP, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(universe.hunt.QB[0].slug, 'braden-atkinson');
  const stokes = (universe.hunt.QB || []).find((row) => row.slug === 'marcus-stokes');
  assert.equal(stokes.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(stokes.gvps ?? stokes.gvpsScore, 84.4);
  const painted = promoteEnteredChips(
    { QB: [{ name: 'Braden Atkinson', slug: 'braden-atkinson', gvps: 85.3 }] },
    universe,
    [event]
  );
  assert.equal(painted.QB[0].slug, 'braden-atkinson');
  assert.equal(
    (painted.QB || []).some((row) => row.slug === 'marcus-stokes'),
    true
  );
});

test('Hold-room / no-production entries stay on the wire and off the hunt', () => {
  const event = parseTransferPortalText(
    'BREAKING: South Alabama OL Jamal Siler plans to enter the NCAA transfer portal, @PeteNakos reports.'
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.room, 'OT');
  const siler = {
    name: 'Jamal Siler',
    slug: 'jamal-siler',
    room: 'IOL',
    roomTier: 'stable',
    fromSchool: 'South Alabama',
    conferenceTier: 'g5',
    ht: '6\'4"',
    heightInches: 76,
    wt: 310,
    pffGrade: null,
    snaps: null,
    huntEligible: false,
    hasPpg: false,
    frameOk: true,
    incomplete: false,
    gvps: 40,
  };
  assert.equal(shouldPromoteEnteredHunt(siler, 'IOL', 'stable'), false);
  const universe = {
    rooms: [{ room: 'IOL', tier: 'stable', rank: 11, urn: 45 }],
    hunt: { IOL: [] },
    next: { IOL: [] },
    watch: { IOL: [] },
  };
  const result = persistEnteredHuntChip(event, siler, { universe, dryRun: true });
  assert.equal(result.promoted, false);
  assert.equal(result.reason, 'not-hunt-fit');
  assert.equal((universe.hunt.IOL || []).length, 0);
});

test('Hayes UCF DB Antione Jackson parses and does not jump the CB formula five', () => {
  const event = parseTransferPortalText(
    'NEWS: UCF starting DB Antione Jackson is entering the @TransferPortal, he tells @On3\n\n47 tackles, 2 INTs, 11 PBUs, 2 FF, 1 FR this season\n\nHe earned First-Team All-Big 12 honors'
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'antione-jackson');
  assert.equal(event.room, 'CB');
  assert.equal(event.school, 'UCF');
  assert.equal(event.reporter, 'On3');
  const chip = {
    name: 'Antione Jackson',
    slug: 'antione-jackson',
    room: 'CB',
    roomTier: 'high',
    fromSchool: 'UCF Knights',
    conference: 'Big 12 Conference',
    conferenceTier: 'p4',
    ht: '6\' 1"',
    heightInches: 73,
    wt: 185,
    yearsLeft: 1,
    gvps: 86.1,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  assert.equal(shouldPromoteEnteredHunt(chip, 'CB', 'high'), true);
  const universe = {
    rooms: [{ room: 'CB', tier: 'high', rank: 4, urn: 88 }],
    hunt: {
      CB: [
        { name: 'Davien Kerr', slug: 'davien-kerr', gvps: 92.1 },
        { name: 'Charlie Comella', slug: 'charlie-comella', gvps: 90.6 },
        { name: "D'Angelo Mayes", slug: 'dangelo-mayes', gvps: 90.3 },
        { name: 'Brent Gordon Jr.', slug: 'brent-gordon-jr', gvps: 89.9 },
        { name: 'Ashton Hampton', slug: 'ashton-hampton', gvps: 89.7 },
      ],
    },
    next: { CB: [{ ...chip }] },
    watch: { CB: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(universe.hunt.CB[0].slug, 'davien-kerr');
  assert.equal(universe.hunt.CB.length, 5);
  assert.equal(
    (universe.hunt.CB || []).some((row) => row.slug === 'antione-jackson'),
    false
  );
  assert.equal(
    (universe.hunt.CB || []).some((row) => row.slug === 'ashton-hampton'),
    true
  );
  const nextJackson = (universe.next.CB || []).find((row) => row.slug === 'antione-jackson');
  assert.equal(nextJackson.portalStatus, 'CONFIRMED ENTRY');
});

test('a hunt-fit enter that outperforms the five takes the slot immediately', () => {
  const event = parseTransferPortalText(
    'NEWS: Vanderbilt starting CB Martel Hight is entering the @TransferPortal, his rep tells @On3'
  );
  const chip = {
    name: 'Martel Hight',
    slug: 'martel-hight',
    room: 'CB',
    roomTier: 'must-add',
    fromSchool: 'Vanderbilt Commodores',
    conferenceTier: 'p4',
    ht: '6\'0"',
    heightInches: 72,
    wt: 190,
    yearsLeft: 1,
    gvps: 90.4,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  const universe = {
    rooms: [{ room: 'CB', tier: 'must-add', rank: 2, urn: 90 }],
    hunt: {
      CB: [
        { name: 'Davien Kerr', slug: 'davien-kerr', gvps: 92.1 },
        { name: 'Charlie Comella', slug: 'charlie-comella', gvps: 90.6 },
        { name: "D'Angelo Mayes", slug: 'dangelo-mayes', gvps: 90.3 },
        { name: 'Brent Gordon Jr.', slug: 'brent-gordon-jr', gvps: 89.9 },
        { name: 'Ashton Hampton', slug: 'ashton-hampton', gvps: 89.7 },
      ],
    },
    next: { CB: [] },
    watch: { CB: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'hunt');
  assert.equal(universe.hunt.CB[0].slug, 'davien-kerr');
  assert.equal(
    (universe.hunt.CB || []).some((row) => row.slug === 'martel-hight'),
    true
  );
  assert.equal(
    (universe.hunt.CB || []).some((row) => row.slug === 'ashton-hampton'),
    false
  );
  const hight = universe.hunt.CB.find((row) => row.slug === 'martel-hight');
  assert.equal(hight.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(universe.hunt.CB.length, 5);
});

test('On3 Nakos post promotes a hunt-fit enter without a screenshot', async () => {
  const eventText =
    'BREAKING: Memphis star QB Marcus Stokes plans to enter the NCAA transfer portal, @PeteNakos reports.\n\nStokes totaled 3,307 passing yards and 35 total touchdowns this season.';
  const universe = {
    rooms: [{ room: 'QB', tier: 'must-add', rank: 3, urn: 88 }],
    hunt: {
      QB: [
        {
          name: 'Braden Atkinson',
          slug: 'braden-atkinson',
          gvps: 85.3,
          conferenceTier: 'p4',
          huntEligible: true,
        },
      ],
    },
    next: { QB: [{ ...STOKES_CHIP }] },
    watch: { QB: [] },
  };
  const result = await runTransferWireSweep({
    skipFetch: true,
    posts: [
      {
        handle: 'On3',
        text: eventText,
        url: 'https://x.com/On3',
        publishedAt: '2026-12-01T22:13:00Z',
      },
    ],
    dryRun: true,
    skipEspnLookup: true,
    universe,
  });
  assert.equal(result.parsed, 1);
  assert.equal(result.promoted.includes('marcus-stokes'), true);
  assert.equal(universe.hunt.QB[0].slug, 'braden-atkinson');
  const huntStokes = (universe.hunt.QB || []).find((row) => row.slug === 'marcus-stokes');
  assert.equal(huntStokes.portalStatus, 'CONFIRMED ENTRY');
});

test('247SportsPortal Hummer copy with (@handle) still parses', () => {
  const row = parseTransferPortalText(
    'Campbell WR Chinua Ezeigbo (@ChinuaEzeigbo) is entering the portal, his rep @AlecEaston of @NilsonSports tells @chris_hummer'
  );
  assert.equal(row.kind, 'enter');
  assert.equal(row.name, 'Chinua Ezeigbo');
  assert.equal(row.school, 'Campbell');
  assert.equal(row.room, 'WR');
  assert.equal(row.reporter, 'chris_hummer');
});

test('On3 TransferPortal Lamar OL copy still parses', () => {
  const row = parseTransferPortalText(
    'Lamar OL Treaden Henry plans to enter the transfer portal, his rep @AthleteAsset tells @PeteNakos.'
  );
  assert.equal(row.kind, 'enter');
  assert.equal(row.name, 'Treaden Henry');
  assert.equal(row.school, 'Lamar');
  assert.equal(row.room, 'OT');
  assert.equal(row.reporter, 'PeteNakos');
});

test('TransferPortal lowercase copy without NEWS still parses', () => {
  const row = parseTransferPortalText(
    'UT-Martin safety Trey Cotton plans to enter the transfer portal, his rep @impactsportsent tells @PeteNakos .'
  );
  assert.equal(row.kind, 'enter');
  assert.equal(row.name, 'Trey Cotton');
  assert.equal(row.school, 'UT-Martin');
  assert.equal(row.position, 'S');
  assert.equal(row.room, 'S');
  const hampshire = parseTransferPortalText(
    'New Hampshire EDGE Mason Smith plans to enter the transfer portal with three years of eligibility remaining, his reps @EMGSportsAgents tell @SWiltfong_ and @PeteNakos .'
  );
  assert.equal(hampshire.name, 'Mason Smith');
  assert.equal(hampshire.school, 'New Hampshire');
  assert.equal(hampshire.room, 'EDGE');
});

test('Hayes slash-position and starting-CB copy parse', () => {
  const edge = parseTransferPortalText(
    'Wagner LB/EDGE Eli Hiscock plans to enter the transfer portal, his reps @EMGSportsAgents tell @SWiltfong_ and @PeteNakos .'
  );
  assert.equal(edge.kind, 'enter');
  assert.equal(edge.name, 'Eli Hiscock');
  assert.equal(edge.school, 'Wagner');
  assert.equal(edge.room, 'LB');
  const hight = parseTransferPortalText(
    'NEWS: Vanderbilt starting CB Martel Hight is entering the @TransferPortal, his rep tells @On3\n\nThe 4 year starter totaled 125 tackles, 10 PD, 8 INTs, and 1 FF in his time with the Commodores'
  );
  assert.equal(hight.kind, 'enter');
  assert.equal(hight.name, 'Martel Hight');
  assert.equal(hight.school, 'Vanderbilt');
  assert.equal(hight.room, 'CB');
});

test('Nakos name-only headed-to tweet still stamps an enter', () => {
  const row = parseTransferPortalText('Andrew Marsh is headed to the transfer portal.');
  assert.equal(row.kind, 'enter');
  assert.equal(row.name, 'Andrew Marsh');
  assert.equal(row.slug, 'andrew-marsh');
});

test('formula-pass Watch-room enter lands on watch, not the Call', () => {
  const event = parseTransferPortalText(
    'BREAKING: Michigan WR Andrew Marsh is entering the @TransferPortal, a source tells @On3\n\nHe’s totaled 1,146 yards and 6 TDs in his 2 seasons with the Wolverines'
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.room, 'WR');
  const chip = {
    name: 'Andrew Marsh',
    slug: 'andrew-marsh',
    room: 'WR',
    roomTier: 'watch',
    fromSchool: 'Michigan Wolverines',
    conferenceTier: 'p4',
    ht: '6\'3"',
    heightInches: 75,
    wt: 205,
    yearsLeft: 2,
    gvps: 78,
    huntEligible: false,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  assert.equal(shouldPromoteEnteredHunt(chip, 'WR', 'watch'), false);
  assert.equal(shouldKeepEnteredWatch(chip), true);
  const universe = {
    rooms: [{ room: 'WR', tier: 'watch', rank: 8, urn: 50 }],
    hunt: { WR: [] },
    next: { WR: [] },
    watch: { WR: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'watch');
  assert.equal(universe.watch.WR[0].slug, 'andrew-marsh');
  assert.equal(universe.watch.WR[0].portalStatus, 'CONFIRMED ENTRY');
  assert.equal((universe.hunt.WR || []).length, 0);
});

test('247Sports stay copy drops a Call name who re-signed', () => {
  const row = parseTransferPortalText(
    'Leroy Harris III is not in the transfer portal; the standout Kansas Jayhawks defensive end announced that he has re-signed to return to KU for the 2027 season.'
  );
  assert.equal(row.kind, 'return');
  assert.equal(row.name, 'Leroy Harris III');
  assert.equal(row.slug, 'leroy-harris-iii');
  const desk = parseTransferPortalText(
    'NEWS: Kansas EDGE Leroy Harris III is returning for the 2027 season'
  );
  assert.equal(desk.kind, 'return');
  assert.equal(desk.name, 'Leroy Harris III');
  assert.equal(desk.room, 'EDGE');
  const enterStill = parseTransferPortalText(
    'NEW: Toledo OT Matt Hofer has entered the NCAA transfer portal'
  );
  assert.equal(enterStill.kind, 'enter');
});

test('Hummer North Texas WR copy stamps Stevenson ENTERING without jumping Jones', () => {
  const event = parseTransferPortalText(
    "NEWS: North Texas WR Justin Stevenson plans to enter the NCAA transfer portal, his agent Luke McMurtrey tells 247Sports' Chris Hummer. Stevenson opted out of the Frisco Bowl."
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'justin-stevenson');
  assert.equal(event.school, 'North Texas');
  assert.equal(event.room, 'WR');
  const jones = {
    name: 'Rasean Jones',
    slug: 'rasean-jones',
    room: 'WR',
    roomTier: 'watch',
    fromSchool: 'Boise State Broncos',
    conferenceTier: 'g5',
    ht: '6\'1"',
    heightInches: 73,
    wt: 200,
    yearsLeft: 4,
    gvps: 83.0,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  const chip = {
    name: 'Justin Stevenson',
    slug: 'justin-stevenson',
    room: 'WR',
    roomTier: 'watch',
    fromSchool: 'North Texas Mean Green',
    conferenceTier: 'g5',
    ht: '6\'2"',
    heightInches: 74,
    wt: 195,
    yearsLeft: 1,
    gvps: 79.4,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  const universe = {
    rooms: [{ room: 'WR', tier: 'watch', rank: 8, urn: 70 }],
    hunt: {
      WR: [
        jones,
        { ...chip, gvps: 79.4 },
        { name: 'Collin Dixon', slug: 'collin-dixon', gvps: 79.1, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'3"', wt: 205 },
      ],
    },
    next: { WR: [] },
    watch: { WR: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'hunt');
  assert.equal(universe.hunt.WR[0].slug, 'rasean-jones');
  assert.equal(!!universe.hunt.WR[0].announcedPortal, false);
  const stevenson = universe.hunt.WR.find((row) => row.slug === 'justin-stevenson');
  assert.equal(universe.hunt.WR[1].slug, 'justin-stevenson');
  assert.equal(stevenson.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(stevenson.announcedPortal, true);
});

test('Hummer WVU DT copy stamps Gabriel ENTERING without jumping Ogbebor', () => {
  const event = parseTransferPortalText(
    'West Virginia DT Nate Gabriel plans to enter the transfer portal, @austingwalton of @nxtsportsagency tells @247Sports.\n\nThe 6-3, 317-pound DT posted 31 tackles, 4.5 TFLs and 2 sacks this season along with 16 pressures in 647 snaps.\n\n2 seasons of eligibility remaining and has played over 1,000 career snaps.'
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'nate-gabriel');
  assert.equal(event.school, 'West Virginia');
  assert.equal(event.room, 'IDL');
  const chip = {
    name: 'Nate Gabriel',
    slug: 'nate-gabriel',
    room: 'IDL',
    roomTier: 'high',
    fromSchool: 'West Virginia Mountaineers',
    conferenceTier: 'p4',
    ht: '6\'3"',
    heightInches: 75,
    wt: 295,
    yearsLeft: 2,
    gvps: 80.3,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  const universe = {
    rooms: [{ room: 'IDL', tier: 'high', rank: 4, urn: 88 }],
    hunt: {
      IDL: [
        {
          name: 'Nissi Ogbebor',
          slug: 'nissi-ogbebor',
          gvps: 86.3,
          huntEligible: true,
          hasPpg: true,
          frameOk: true,
          ht: '6\'6"',
          wt: 300,
          announcedPortal: true,
          portalStatus: 'CONFIRMED ENTRY',
        },
        { ...chip, gvps: 80.3 },
      ],
    },
    next: { IDL: [] },
    watch: { IDL: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'hunt');
  assert.equal(universe.hunt.IDL[0].slug, 'nissi-ogbebor');
  const gabriel = universe.hunt.IDL.find((row) => row.slug === 'nate-gabriel');
  assert.equal(universe.hunt.IDL[1].slug, 'nate-gabriel');
  assert.equal(gabriel.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(gabriel.announcedPortal, true);
  assert.equal(gabriel.gvps, 80.3);
});

test('Thamel Syracuse DT copy stamps Ogbebor ENTERING without leaving IDL #1', () => {
  const event = parseTransferPortalText(
    'Sources: Syracuse defensive tackle Nissi Ogbebor plans to enter the NCAA transfer portal. He started all 12 games at Syracuse this year, compiling 5.0 TFLs and 2.5 sacks. His 41 QB pressures, per PFF, ranked fourth among interior linemen this year. He\'s 6-foot-6, 300 pounds, has three seasons remaining and projects among top of DT market.'
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'nissi-ogbebor');
  assert.equal(event.school, 'Syracuse');
  assert.equal(event.room, 'IDL');
  const chip = {
    name: 'Nissi Ogbebor',
    slug: 'nissi-ogbebor',
    room: 'IDL',
    roomTier: 'high',
    fromSchool: 'Syracuse Orange',
    conferenceTier: 'p4',
    ht: '6\'6"',
    heightInches: 78,
    wt: 300,
    yearsLeft: 3,
    gvps: 86.3,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  const universe = {
    rooms: [{ room: 'IDL', tier: 'high', rank: 4, urn: 88 }],
    hunt: {
      IDL: [
        { ...chip, gvps: 86.3 },
        { name: 'Mario Landino', slug: 'mario-landino', gvps: 85.2, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'4"', wt: 290 },
        { name: 'Nate Gabriel', slug: 'nate-gabriel', gvps: 80.3, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'3"', wt: 295 },
      ],
    },
    next: { IDL: [] },
    watch: { IDL: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'hunt');
  assert.equal(universe.hunt.IDL[0].slug, 'nissi-ogbebor');
  const ogbebor = universe.hunt.IDL.find((row) => row.slug === 'nissi-ogbebor');
  assert.equal(ogbebor.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(ogbebor.announcedPortal, true);
});

test('Louisiana CB Brent Gordon Jr. announced enter stamps ENTERING without jumping Kerr', () => {
  const event = parseTransferPortalText(
    'NEWS: Louisiana CB Brent Gordon Jr. plans to enter the NCAA transfer portal'
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'brent-gordon-jr');
  assert.equal(event.room, 'CB');
  const chip = {
    name: 'Brent Gordon Jr.',
    slug: 'brent-gordon-jr',
    room: 'CB',
    roomTier: 'must-add',
    fromSchool: 'Louisiana Ragin Cajuns',
    conferenceTier: 'g5',
    ht: '5\'11"',
    heightInches: 71,
    wt: 200,
    yearsLeft: 3,
    gvps: 89.9,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  const universe = {
    rooms: [{ room: 'CB', tier: 'must-add', rank: 2, urn: 90 }],
    hunt: {
      CB: [
        { name: 'Davien Kerr', slug: 'davien-kerr', gvps: 92.1, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'1"', wt: 190 },
        { ...chip, gvps: 89.9 },
        { name: 'Charlie Comella', slug: 'charlie-comella', gvps: 89.7, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'1"', wt: 190 },
      ],
    },
    next: { CB: [] },
    watch: { CB: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'hunt');
  assert.equal(universe.hunt.CB[0].slug, 'davien-kerr');
  const gordon = universe.hunt.CB.find((row) => row.slug === 'brent-gordon-jr');
  assert.equal(gordon.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(gordon.announcedPortal, true);
});

test('Kennesaw State CB Lawson copy stamps ENTERING without jumping Kerr or Gordon', () => {
  const event = parseTransferPortalText(
    "Kennesaw State CB Tay'vion Lawson has entered the NCAA transfer portal"
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'tayvion-lawson');
  assert.equal(event.room, 'CB');
  assert.equal(isFloridaSchoolName(event.school), false);
  const chip = {
    name: "Tay'vion Lawson",
    slug: 'tayvion-lawson',
    room: 'CB',
    roomTier: 'must-add',
    fromSchool: 'Kennesaw State Owls',
    conferenceTier: 'g5',
    ht: '6\'2"',
    heightInches: 74,
    wt: 199,
    yearsLeft: 3,
    gvps: 87.7,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  const universe = {
    rooms: [{ room: 'CB', tier: 'must-add', rank: 2, urn: 90 }],
    hunt: {
      CB: [
        { name: 'Davien Kerr', slug: 'davien-kerr', gvps: 92.1, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'1"', wt: 190 },
        { name: 'Brent Gordon Jr.', slug: 'brent-gordon-jr', gvps: 89.9, huntEligible: true, hasPpg: true, frameOk: true, announcedPortal: true, portalStatus: 'CONFIRMED ENTRY' },
        { ...chip, gvps: 87.7 },
        { name: 'Mike Lindsay', slug: 'mike-lindsay', gvps: 87.1, huntEligible: true, hasPpg: true, frameOk: true },
        { name: 'LaDainian Fields', slug: 'ladainian-fields', gvps: 87, huntEligible: true, hasPpg: true, frameOk: true },
      ],
    },
    next: { CB: [] },
    watch: { CB: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'hunt');
  assert.equal(universe.hunt.CB[0].slug, 'davien-kerr');
  assert.equal(universe.hunt.CB[1].slug, 'brent-gordon-jr');
  assert.equal(universe.hunt.CB[2].slug, 'tayvion-lawson');
  const lawson = universe.hunt.CB.find((row) => row.slug === 'tayvion-lawson');
  assert.equal(lawson.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(lawson.announcedPortal, true);
  assert.equal(lawson.gvps, 87.7);
});

test('announced return is off the Call and the next name takes the slot', () => {
  const event = parseTransferPortalText(
    'NEWS: Kansas EDGE Leroy Harris III is returning for the 2027 season'
  );
  const universe = {
    rooms: [{ room: 'EDGE', tier: 'watch', rank: 7, urn: 55 }],
    hunt: {
      EDGE: [
        {
          name: 'Leroy Harris III',
          slug: 'leroy-harris-iii',
          fromSchool: 'Kansas Jayhawks',
          gvps: 88.5,
          huntEligible: true,
          hasPpg: true,
          frameOk: true,
          ht: '6\'5"',
          heightInches: 77,
          wt: 270,
        },
        {
          name: 'Dylan Hampsten',
          slug: 'dylan-hampsten',
          fromSchool: 'Fresno State Bulldogs',
          gvps: 81.1,
          huntEligible: true,
          hasPpg: true,
          frameOk: true,
          ht: '6\'4"',
          heightInches: 76,
          wt: 250,
        },
      ],
    },
    next: {
      EDGE: [
        {
          name: 'Blake Purchase',
          slug: 'blake-purchase',
          fromSchool: 'Eastern Michigan Eagles',
          gvps: 79.5,
          huntEligible: true,
          hasPpg: true,
          frameOk: true,
          ht: '6\'5"',
          heightInches: 77,
          wt: 255,
        },
      ],
    },
    watch: { EDGE: [] },
  };
  const result = persistReturnedStay(event, { universe, dryRun: true });
  assert.equal(result.dropped, true);
  assert.equal(
    (universe.hunt.EDGE || []).some((row) => row.slug === 'leroy-harris-iii'),
    false
  );
  assert.equal(universe.hunt.EDGE[0].slug, 'dylan-hampsten');
  assert.equal(
    (universe.hunt.EDGE || []).some((row) => row.slug === 'blake-purchase'),
    true
  );
});

test('Utah State CB D Angelo Mayes re-sign is off the Call', () => {
  const event = parseTransferPortalText(
    "NEWS: Utah State CB D'Angelo Mayes has re-signed"
  );
  assert.equal(event.kind, 'return');
  assert.equal(event.slug, 'dangelo-mayes');
  assert.equal(event.room, 'CB');
  const universe = {
    rooms: [{ room: 'CB', tier: 'must-add', rank: 2, urn: 90 }],
    hunt: {
      CB: [
        { name: 'Davien Kerr', slug: 'davien-kerr', gvps: 92.1, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'1"', wt: 190 },
        { name: "D'Angelo Mayes", slug: 'dangelo-mayes', gvps: 90.3, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'1"', wt: 190, fromSchool: 'Utah State Aggies', conferenceTier: 'g5' },
        { name: 'Brent Gordon Jr.', slug: 'brent-gordon-jr', gvps: 89.9, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'0"', wt: 185 },
        { name: 'Charlie Comella', slug: 'charlie-comella', gvps: 89.7, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'0"', wt: 192 },
        { name: 'Ladainian Fields', slug: 'ladainian-fields', gvps: 87, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'0"', wt: 185 },
      ],
    },
    next: { CB: [] },
    watch: {
      CB: [
        {
          name: 'Kaleb Beasley',
          slug: 'kaleb-beasley',
          gvps: 92.6,
          huntEligible: true,
          hasPpg: true,
          frameOk: true,
          ht: '6\'1"',
          wt: 200,
          fromSchool: 'Houston Cougars',
          conferenceTier: 'p4',
          starts: 12,
        },
        { name: 'Tayvion Lawson', slug: 'tayvion-lawson', gvps: 87.7, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'0"', wt: 185 },
      ],
    },
  };
  const result = persistReturnedStay(event, { universe, dryRun: true });
  assert.equal(result.dropped, true);
  assert.equal(
    (universe.hunt.CB || []).some((row) => row.slug === 'dangelo-mayes'),
    false
  );
  assert.equal(universe.hunt.CB[0].slug, 'davien-kerr');
  assert.equal(universe.hunt.CB[1].slug, 'brent-gordon-jr');
  assert.equal(
    (universe.hunt.CB || []).some((row) => row.slug === 'kaleb-beasley'),
    false
  );
  assert.equal(
    (universe.hunt.CB || []).some((row) => row.slug === 'tayvion-lawson'),
    true
  );
});

test('returned name cannot take a Call slot until they actually enter', () => {
  const chip = {
    name: 'Leroy Harris III',
    slug: 'leroy-harris-iii',
    room: 'EDGE',
    roomTier: 'high',
    fromSchool: 'Kansas Jayhawks',
    gvps: 88.5,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    ht: '6\'5"',
    heightInches: 77,
    wt: 270,
  };
  assert.equal(shouldPromoteEnteredHunt(chip, 'EDGE', 'high'), false);
  const entered = { ...chip, announcedPortal: true };
  assert.equal(shouldPromoteEnteredHunt(entered, 'EDGE', 'high'), true);
});

test('Toledo OT Hofer 2027 return drops him and Giwa takes OT Call #1', () => {
  const event = parseTransferPortalText(
    'NEWS: Toledo OT Matt Hofer is set to return for the 2027 season'
  );
  assert.equal(event.kind, 'return');
  assert.equal(event.slug, 'matt-hofer');
  assert.equal(event.room, 'OT');
  const universe = {
    rooms: [{ room: 'OT', tier: 'must-add', rank: 1, urn: 97 }],
    hunt: {
      OT: [
        { name: 'Matt Hofer', slug: 'matt-hofer', gvps: 88.9, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'5"', heightInches: 77, wt: 288, fromSchool: 'Toledo Rockets', conferenceTier: 'g5' },
        { name: 'Moshood Giwa', slug: 'moshood-giwa', gvps: 80.1, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'6"', heightInches: 78, wt: 320, fromSchool: 'Rutgers Scarlet Knights', conferenceTier: 'p4' },
        { name: 'Ethan Hubbard', slug: 'ethan-hubbard', gvps: 79.8, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'6"', heightInches: 78, wt: 295, fromSchool: 'South Alabama Jaguars', conferenceTier: 'g5' },
      ],
    },
    next: { OT: [] },
    watch: { OT: [] },
  };
  const result = persistReturnedStay(event, { universe, dryRun: true });
  assert.equal(result.dropped, true);
  const slugs = (universe.hunt.OT || []).map((row) => row.slug);
  assert.equal(slugs.includes('matt-hofer'), false);
  assert.equal(slugs[0], 'moshood-giwa');
  assert.ok(slugs.includes('ethan-hubbard'));
});

test('UNC TE Thurman NFL declare drops him off the TE five', () => {
  const event = parseTransferPortalText(
    'NEWS: North Carolina TE Jelani Thurman has declared for the 2027 NFL Draft'
  );
  assert.equal(event.kind, 'draft');
  assert.equal(event.slug, 'jelani-thurman');
  assert.equal(event.room, 'TE');
  const universe = {
    rooms: [{ room: 'TE', tier: 'stable', rank: 10, urn: 45 }],
    hunt: {
      TE: [
        { name: 'Jelani Thurman', slug: 'jelani-thurman', gvps: 77.2, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'6"', wt: 245, fromSchool: 'North Carolina Tar Heels', conferenceTier: 'p4' },
        { name: 'Cade Keith', slug: 'cade-keith', gvps: 76.1, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'5"', wt: 245, fromSchool: 'New Mexico Lobos', conferenceTier: 'g5' },
        { name: 'Willie Rodriguez', slug: 'willie-rodriguez', gvps: 72.8, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'4"', wt: 249, fromSchool: 'Kentucky Wildcats', conferenceTier: 'p4' },
      ],
    },
    next: { TE: [] },
    watch: { TE: [] },
  };
  const result = persistDraftDeclare(event, { universe, dryRun: true });
  assert.equal(result.dropped, true);
  const slugs = (universe.hunt.TE || []).map((row) => row.slug);
  assert.equal(slugs.includes('jelani-thurman'), false);
  assert.equal(slugs[0], 'cade-keith');
});

test('Syracuse DB Kerr copy stamps ENTERING without jumping GVPS', () => {
  const event = parseTransferPortalText(
    'NEWS: Syracuse DB Davien Kerr plans to enter the NCAA transfer portal'
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'davien-kerr');
  assert.equal(event.room, 'CB');
  const chip = {
    name: 'Davien Kerr',
    slug: 'davien-kerr',
    room: 'CB',
    roomTier: 'must-add',
    fromSchool: 'Syracuse Orange',
    conferenceTier: 'p4',
    ht: '6\'1"',
    heightInches: 73,
    wt: 190,
    yearsLeft: 2,
    gvps: 92.1,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  const universe = {
    rooms: [{ room: 'CB', tier: 'must-add', rank: 2, urn: 90 }],
    hunt: {
      CB: [
        { ...chip },
        { name: 'Brent Gordon Jr.', slug: 'brent-gordon-jr', gvps: 89.9, huntEligible: true, hasPpg: true, frameOk: true, announcedPortal: true, portalStatus: 'CONFIRMED ENTRY' },
        { name: "Tay'vion Lawson", slug: 'tayvion-lawson', gvps: 87.7, huntEligible: true, hasPpg: true, frameOk: true, announcedPortal: true, portalStatus: 'CONFIRMED ENTRY' },
      ],
    },
    next: { CB: [] },
    watch: { CB: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'hunt');
  assert.equal(universe.hunt.CB[0].slug, 'davien-kerr');
  const kerr = universe.hunt.CB.find((row) => row.slug === 'davien-kerr');
  assert.equal(kerr.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(kerr.announcedPortal, true);
  assert.equal(kerr.gvps, 92.1);
});

test('Utah State LB Cunningham copy stamps ENTERING without jumping Seelmann', () => {
  const event = parseTransferPortalText(
    'NEWS: Utah State LB Asher Cunningham plans to enter the NCAA transfer portal'
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'asher-cunningham');
  assert.equal(event.room, 'LB');
  const chip = {
    name: 'Asher Cunningham',
    slug: 'asher-cunningham',
    room: 'LB',
    roomTier: 'watch',
    fromSchool: 'Utah State Aggies',
    conferenceTier: 'g5',
    ht: '6\'2"',
    heightInches: 74,
    wt: 240,
    yearsLeft: 1,
    gvps: 81.2,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  const universe = {
    rooms: [{ room: 'LB', tier: 'watch', rank: 6, urn: 68 }],
    hunt: {
      LB: [
        { name: 'Peyton Seelmann', slug: 'peyton-seelmann', gvps: 85.3, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'1"', wt: 230 },
        { ...chip },
        { name: 'Alonzo Jackson Jr.', slug: 'alonzo-jackson-jr', gvps: 80.4, huntEligible: true, hasPpg: true, frameOk: true },
      ],
    },
    next: { LB: [] },
    watch: { LB: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'hunt');
  assert.equal(universe.hunt.LB[0].slug, 'peyton-seelmann');
  assert.equal(universe.hunt.LB[1].slug, 'asher-cunningham');
  const asher = universe.hunt.LB.find((row) => row.slug === 'asher-cunningham');
  assert.equal(asher.portalStatus, 'CONFIRMED ENTRY');
  assert.equal(asher.announcedPortal, true);
  assert.equal(asher.gvps, 81.2);
});

test('North Texas RB White copy stamps ENTERING on Watch — RB is Hold', () => {
  const event = parseTransferPortalText(
    'NEWS: North Texas RB Jahiem White plans to enter the NCAA transfer portal'
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'jahiem-white');
  assert.equal(event.room, 'RB');
  const chip = {
    name: 'Jahiem White',
    slug: 'jahiem-white',
    room: 'RB',
    roomTier: 'stable',
    fromSchool: 'North Texas Mean Green',
    conferenceTier: 'g5',
    ht: '5\'7"',
    heightInches: 67,
    wt: 190,
    yearsLeft: 1,
    gvps: 77.3,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
  };
  const universe = {
    rooms: [{ room: 'RB', tier: 'stable', rank: 9, urn: 45 }],
    hunt: { RB: [] },
    next: { RB: [] },
    watch: { RB: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'watch');
  const white = (universe.watch.RB || []).find((row) => row.slug === 'jahiem-white');
  assert.ok(white);
  assert.equal(white.announcedPortal, true);
  assert.equal(white.gvps, 77.3);
});

test('USC EDGE Wafle copy stamps ENTERING on Watch, not the Call', () => {
  const event = parseTransferPortalText(
    'BREAKING: USC EDGE Luke Wafle plans to enter the NCAA transfer portal'
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'luke-wafle');
  assert.equal(event.room, 'EDGE');
  const chip = {
    name: 'Luke Wafle',
    slug: 'luke-wafle',
    room: 'EDGE',
    roomTier: 'watch',
    fromSchool: 'USC Trojans',
    conferenceTier: 'p4',
    ht: '6\'6"',
    heightInches: 78,
    wt: 265,
    yearsLeft: 4,
    gvps: 82,
    huntEligible: true,
    hasPpg: true,
    frameOk: true,
    incomplete: false,
    sacks: 6,
    tacklesForLoss: 12.5,
    totalTackles: 46,
    fumblesForced: 2,
  };
  const universe = {
    rooms: [{ room: 'EDGE', tier: 'watch', rank: 7, urn: 68 }],
    hunt: {
      EDGE: [
        { name: 'Kyran Duhon', slug: 'kyran-duhon', gvps: 80.4, huntEligible: true, hasPpg: true, frameOk: true },
      ],
    },
    next: { EDGE: [] },
    watch: { EDGE: [] },
  };
  const result = persistEnteredHuntChip(event, chip, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  assert.equal(result.list, 'watch');
  assert.equal(universe.hunt.EDGE[0].slug, 'kyran-duhon');
  const wafle = (universe.watch.EDGE || []).find((row) => row.slug === 'luke-wafle');
  assert.ok(wafle);
  assert.equal(wafle.announcedPortal, true);
});

test('Thamel Wafle re-sign drops him off EDGE Watch ENTERING', () => {
  const event = parseTransferPortalText(
    'NEWS: USC EDGE Luke Wafle has re-signed with USC, @PeteThamel reports.'
  );
  assert.equal(event.kind, 'return');
  assert.equal(event.slug, 'luke-wafle');
  assert.equal(event.room, 'EDGE');
  const universe = {
    rooms: [{ room: 'EDGE', tier: 'watch', rank: 7, urn: 68 }],
    hunt: {
      EDGE: [
        { name: 'Kyran Duhon', slug: 'kyran-duhon', gvps: 80.4, huntEligible: true, hasPpg: true, frameOk: true },
      ],
    },
    next: { EDGE: [] },
    watch: {
      EDGE: [
        {
          name: 'Luke Wafle',
          slug: 'luke-wafle',
          announcedPortal: true,
          portalStatus: 'CONFIRMED ENTRY',
          gvps: 82,
          huntEligible: true,
          hasPpg: true,
          frameOk: true,
        },
      ],
    },
  };
  const result = persistReturnedStay(event, { universe, dryRun: true });
  assert.equal(result.dropped, true);
  assert.equal((universe.watch.EDGE || []).some((row) => row.slug === 'luke-wafle'), false);
  assert.equal((universe.hunt.EDGE || []).some((row) => row.slug === 'luke-wafle'), false);
  assert.equal(universe.hunt.EDGE[0].slug, 'kyran-duhon');
});

test('Wafle Thamel re-sign is off live EDGE Watch ENTERING', async () => {
  const universe = require('../../data/portal/gvps-universe.json');
  assert.equal((universe.watch.EDGE || []).some((row) => row.slug === 'luke-wafle'), false);
  assert.equal((universe.hunt.EDGE || []).some((row) => row.slug === 'luke-wafle'), false);
  const stays = require('../../data/portal/returning-stays.json');
  assert.ok((stays.players || []).some((row) => row.slug === 'luke-wafle'));
  const prep = await getFanPortalPrepLive(new Date('2027-01-01T20:00:00Z'));
  const edge = prep.rooms.find((row) => row.room === 'EDGE');
  assert.ok(edge);
  assert.equal(edge.tier, 'watch');
  const names = (edge.scanTargets || []).map((row) => row.name);
  assert.equal(names.some((name) => /wafle/i.test(name)), false);
  assert.equal(JSON.stringify(prep.incoming || []).includes('Wafle'), false);
});

test('Florida freshman outs stay roster — WR Z backup Abrams does not manufacture a Must add', () => {
  const westphal = parseTransferPortalText(
    'NEWS: Florida OT Fletcher Westphal plans to enter the NCAA transfer portal'
  );
  assert.equal(westphal.kind, 'florida_out');
  assert.equal(westphal.slug, 'fletcher-westphal');
  assert.equal(westphal.room, 'OT');
  const abrams = parseTransferPortalText(
    'NEWS: Florida WR TJ Abrams plans to enter the NCAA transfer portal'
  );
  assert.equal(abrams.kind, 'florida_out');
  assert.equal(abrams.slug, 'tj-abrams');
  const rooms = applyFloridaOutsToRooms(
    [
      { room: 'OT', tier: 'must-add', tierLabel: 'Must add' },
      { room: 'WR', tier: 'watch', tierLabel: 'Watch' },
      { room: 'CB', tier: 'must-add', tierLabel: 'Must add' },
      { room: 'S', tier: 'watch', tierLabel: 'Watch' },
    ],
    [
      { room: 'OT', depth: 'roster', kind: 'florida_out' },
      { room: 'WR', depth: 'roster', kind: 'florida_out' },
      { room: 'CB', depth: 'roster', kind: 'florida_out' },
      { room: 'S', depth: 'roster', kind: 'florida_out' },
    ]
  );
  assert.equal(rooms.find((row) => row.room === 'OT').tier, 'must-add');
  assert.equal(rooms.find((row) => row.room === 'WR').tier, 'watch');
  assert.equal(rooms.find((row) => row.room === 'CB').tier, 'must-add');
  assert.equal(rooms.find((row) => row.room === 'S').tier, 'watch');
});

