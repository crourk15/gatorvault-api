const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseTransferPortalText,
  enrichFloridaOut,
  applyFloridaOutsToRooms,
  applyEntriesToChip,
  bumpTierForOut,
  WIRE_HANDLES,
  promoteEnteredChips,
  persistEnteredHuntChip,
  shouldPromoteEnteredHunt,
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
  assert.equal(prep.mustAdd.includes('IDL'), false);
  const wr = prep.rooms.find((row) => row.room === 'WR');
  const idl = prep.rooms.find((row) => row.room === 'IDL');
  assert.equal(wr.tier, 'watch');
  assert.equal(idl.tier, 'high');
  const blob = JSON.stringify(prep);
  assert.equal(blob.includes('Dijon Johnson'), false);
  assert.equal(blob.includes('JaReylan McCoy'), false);
  assert.equal(blob.includes('Javarii Luckas'), false);
  assert.equal(blob.includes('Davian Groce'), false);
  assert.equal(blob.includes('Caden Jones'), false);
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

test('Marcus Stokes lands on the QB hunt as CONFIRMED ENTRY without hitting incoming', async () => {
  const prep = await getFanPortalPrepLive(new Date('2026-12-01T22:30:00Z'));
  const qb = prep.rooms.find((row) => row.room === 'QB');
  const names = (qb.scanTargets || []).map((row) => row.name);
  assert.equal(names.includes('Marcus Stokes'), true);
  const stokes = (qb.scanTargets || []).find((row) => row.slug === 'marcus-stokes');
  assert.equal(stokes.announcedPortal, true);
  assert.equal(stokes.portalStatus, 'CONFIRMED ENTRY');
  assert.notEqual(names[0], 'Marcus Stokes');
  assert.equal(names.includes('Braden Atkinson'), false);
  assert.equal(!!stokes.incomplete, false);
});

test('CB GatorVault Call is formula order, not who entered', async () => {
  const prep = await getFanPortalPrepLive(new Date('2026-12-06T16:00:00Z'));
  const cb = prep.rooms.find((row) => row.room === 'CB');
  const names = (cb.scanTargets || []).map((row) => row.name);
  assert.equal(names[0], 'Davien Kerr');
  assert.equal(names.includes('Antione Jackson'), false);
  const kerr = (cb.scanTargets || [])[0];
  assert.equal(kerr.gvpsScore, 92.1);
  assert.equal(!!kerr.announcedPortal, false);
});

const GERALDS_CHIP = {
  name: 'Deuce Geralds',
  slug: 'deuce-geralds',
  room: 'IDL',
  roomTier: 'high',
  fromSchool: 'LSU Tigers',
  conference: 'Southeastern Conference',
  conferenceTier: 'p4',
  position: 'DT',
  ht: '6\'1"',
  heightInches: 73,
  wt: 279,
  yearsLeft: 4,
  hasPpg: true,
  frameOk: true,
  huntEligible: true,
  incomplete: false,
  gvps: 88.6,
  stats: { gamesPlayed: 12, sacks: 6, totalTackles: 37 },
};

const IDL_HUNT_WITHOUT_GERALDS = [
  { name: 'Kenyatta Hardge', slug: 'kenyatta-hardge', gvps: 87.9, huntEligible: true },
  { name: 'Jaiden Grimes', slug: 'jaiden-grimes', gvps: 87.6, huntEligible: true },
  { name: 'Jaray Bledsoe', slug: 'jaray-bledsoe', gvps: 86.9, huntEligible: true },
  { name: 'Nissi Ogbebor', slug: 'nissi-ogbebor', gvps: 86.3, huntEligible: true },
  { name: 'Mario Landino', slug: 'mario-landino', gvps: 85.2, huntEligible: true },
];

test('IDL GatorVault Call does not list a Power 4 true freshman already playing', async () => {
  const prep = await getFanPortalPrepLive(new Date('2026-12-07T14:00:00Z'));
  const idl = prep.rooms.find((row) => row.room === 'IDL');
  const names = (idl.scanTargets || []).map((row) => row.name);
  assert.equal(names.includes('Deuce Geralds'), false, `IDL hunt was ${names.join(', ')}`);
  assert.ok(names.length >= 3, 'IDL should still carry GatorVault calls');
});

test('Hayes LSU DT enter puts a stay-locked high name on the IDL Call in GVPS order', () => {
  const event = parseTransferPortalText(
    'NEWS: LSU DT Deuce Geralds plans to enter the NCAA transfer portal, @Hayesfawcett3 reports.\n\nGeralds had 37 tackles and 6 sacks as a true freshman.'
  );
  assert.equal(event.kind, 'enter');
  assert.equal(event.slug, 'deuce-geralds');
  assert.equal(event.room, 'IDL');
  assert.equal(event.school, 'LSU');
  assert.equal(event.reporter, 'Hayesfawcett3');
  assert.equal(isLockedStay(GERALDS_CHIP), true);
  const universe = {
    rooms: [{ room: 'IDL', tier: 'high', rank: 5, urn: 80 }],
    hunt: { IDL: IDL_HUNT_WITHOUT_GERALDS.map((row) => ({ ...row })) },
    next: { IDL: [] },
    watch: { IDL: [{ ...GERALDS_CHIP }] },
  };
  const result = persistEnteredHuntChip(event, GERALDS_CHIP, { universe, dryRun: true });
  assert.equal(result.promoted, true);
  const hunt = (universe.hunt.IDL || []).map((row) => row.slug);
  assert.equal(hunt[0], 'deuce-geralds');
  assert.equal(universe.hunt.IDL[0].portalStatus, 'CONFIRMED ENTRY');
  assert.equal(universe.hunt.IDL[0].announcedPortal, true);
  assert.equal(hunt.includes('mario-landino'), false);
  assert.equal(hunt.length, 5);
  const painted = promoteEnteredChips(
    { IDL: IDL_HUNT_WITHOUT_GERALDS.map((row) => ({ ...row })) },
    {
      rooms: universe.rooms,
      hunt: { IDL: IDL_HUNT_WITHOUT_GERALDS.map((row) => ({ ...row })) },
      next: { IDL: [] },
      watch: { IDL: [{ ...GERALDS_CHIP }] },
    },
    [event]
  );
  assert.equal(painted.IDL[0].slug, 'deuce-geralds');
  assert.equal(painted.IDL[0].portalStatus, 'CONFIRMED ENTRY');
});

test('On3 Nakos post for a stay-locked high name does not wait on a TransferPortal retweet', async () => {
  const eventText =
    'BREAKING: LSU DT Deuce Geralds plans to enter the NCAA transfer portal, @PeteNakos reports.\n\nGeralds had 37 tackles and 6 sacks as a true freshman.';
  const universe = {
    rooms: [{ room: 'IDL', tier: 'high', rank: 5, urn: 80 }],
    hunt: { IDL: IDL_HUNT_WITHOUT_GERALDS.map((row) => ({ ...row })) },
    next: { IDL: [] },
    watch: { IDL: [{ ...GERALDS_CHIP }] },
  };
  const result = await runTransferWireSweep({
    skipFetch: true,
    posts: [
      {
        handle: 'PeteNakos',
        text: eventText,
        url: 'https://x.com/PeteNakos',
        publishedAt: '2026-12-07T14:20:00Z',
      },
    ],
    dryRun: true,
    skipEspnLookup: true,
    universe,
  });
  assert.equal(result.parsed, 1);
  assert.equal(result.promoted.includes('deuce-geralds'), true);
  assert.equal(universe.hunt.IDL[0].slug, 'deuce-geralds');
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

test('wire polls On3, Nakos, and Hayes — not only TransferPortal', () => {
  const handles = WIRE_HANDLES.map((row) => row.handle);
  assert.deepEqual(handles, ['TransferPortal', 'On3', 'PeteNakos', 'Hayesfawcett3']);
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

test('a hunt-fit confirmed entry off the five stays off the five', () => {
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
  assert.equal(
    (universe.hunt.QB || []).some((row) => row.slug === 'marcus-stokes'),
    false
  );
  const nextStokes = (universe.next.QB || []).find((row) => row.slug === 'marcus-stokes');
  assert.equal(nextStokes.portalStatus, 'CONFIRMED ENTRY');
  const painted = promoteEnteredChips(
    { QB: [{ name: 'Braden Atkinson', slug: 'braden-atkinson', gvps: 85.3 }] },
    {
      rooms: universe.rooms,
      hunt: universe.hunt,
      next: { QB: [{ ...STOKES_CHIP }] },
      watch: { QB: [] },
    },
    [event]
  );
  assert.equal(painted.QB[0].slug, 'braden-atkinson');
  assert.equal(
    (painted.QB || []).some((row) => row.slug === 'marcus-stokes'),
    false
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
  const nextStokes = (universe.next.QB || []).find((row) => row.slug === 'marcus-stokes');
  assert.equal(nextStokes.portalStatus, 'CONFIRMED ENTRY');
});
