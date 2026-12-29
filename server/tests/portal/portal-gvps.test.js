const test = require('node:test');
const assert = require('node:assert/strict');
const {
  computeGvps,
  percentileAmong,
  yearsLeftFromClass,
  clockExhausted,
  portalStatusOf,
  scoreRoom,
  weightedScore,
  EXHAUSTED_CLOCK,
} = require('../../lib/portal-gvps');
const { scoreUniverse, roomsForListedPos, pickIdlHuntBoard } = require('../../lib/portal-gvps-scan');
const { statsFromTeamPage } = require('../../lib/portal-universe-espn');
const { rankPortalTargets } = require('../../lib/portal-target-finder');
const { hasHighProduction } = require('../../lib/portal-buy-score');

test('NULL pillars drop and remaining weights renormalize', () => {
  const mix = weightedScore({
    ppg: { score: 80 },
    sft: { score: null },
    urn: { score: 90 },
    phy: { score: 100 },
    exp: { score: null },
    elg: { score: 85 },
  });
  assert.ok(mix.dropped.includes('sft'));
  assert.ok(mix.dropped.includes('exp'));
  assert.equal(mix.used.ppg.rawWeight, 0.45);
  const shareSum = Object.values(mix.used).reduce((a, b) => a + b.share, 0);
  assert.ok(Math.abs(shareSum - 100) < 1);
  assert.equal(mix.gvps, 85);
});

test('SFT stays NULL without a film sit and does not become zero', () => {
  const row = computeGvps(
    {
      name: 'Test Safety',
      position: 'S',
      ht: '6\'2"',
      wt: 210,
      conferenceTier: 'p4',
      stats: { totalTackles: 70, passesDefended: 6, interceptions: 3 },
      filmWatched: false,
      yearsLeft: 2,
    },
    {
      room: 'S',
      urn: 90,
      roomTier: 'must-add',
      roomPool: [{ stats: { totalTackles: 40, passesDefended: 2, interceptions: 1 } }],
    }
  );
  assert.equal(row.pillars.sft.score, null);
  assert.ok(row.dropped.includes('sft'));
  assert.notEqual(row.gvps, null);
});

test('5-for-5 class map gives seniors a leftover year, not a dropped pillar', () => {
  assert.equal(yearsLeftFromClass({ abbreviation: 'FR' }), 4);
  assert.equal(yearsLeftFromClass({ displayValue: 'Freshman' }), 4);
  assert.equal(yearsLeftFromClass({ abbreviation: 'SO' }), 3);
  assert.equal(yearsLeftFromClass({ abbreviation: 'JR' }), 2);
  assert.equal(yearsLeftFromClass({ abbreviation: 'SR' }), 1);
  assert.equal(yearsLeftFromClass({ displayValue: 'Redshirt Senior' }), 0);
  assert.equal(yearsLeftFromClass({ displayValue: 'Fifth-Year' }), 0);
  assert.equal(yearsLeftFromClass('Graduate'), 0);
  assert.equal(yearsLeftFromClass({ displayValue: 'Redshirt Sophomore' }), 2);
  assert.equal(yearsLeftFromClass({ abbreviation: 'R-So' }), 2);
  assert.equal(yearsLeftFromClass({ displayValue: 'Redshirt Freshman' }), 3);
  assert.equal(yearsLeftFromClass({ displayValue: 'Redshirt Junior' }), 1);
  assert.equal(yearsLeftFromClass({ abbreviation: '3rd' }), 2);
  assert.equal(yearsLeftFromClass({ displayValue: 'Fourth Year' }), 1);
  assert.equal(yearsLeftFromClass({ displayValue: 'Second Year' }), 3);
  const senior = computeGvps(
    { experience: { abbreviation: 'SR' }, conferenceTier: 'p4', ht: '6\'5"', wt: 310 },
    { room: 'OT', urn: 97, roomTier: 'must-add' }
  );
  assert.equal(senior.yearsLeft, 1);
  assert.equal(senior.pillars.elg.score, 55);
  assert.equal(senior.dropped.includes('elg'), false);
  const grad = computeGvps(
    { experience: { abbreviation: 'GR' }, conferenceTier: 'p4', ht: '6\'5"', wt: 310 },
    { room: 'OT', urn: 97, roomTier: 'must-add' }
  );
  assert.equal(grad.yearsLeft, 0);
  assert.equal(grad.pillars.elg.score, 0);
  assert.equal(grad.dropped.includes('elg'), false);
});

test('Call clock overlay beats ESPN SO leftover 3 on R-So names', () => {
  const comella = computeGvps(
    {
      name: 'Charlie Comella',
      slug: 'charlie-comella',
      yearsLeft: 3,
      experience: { abbreviation: 'SO', displayValue: 'Sophomore' },
      conferenceTier: 'p4',
      ht: '6\'1"',
      wt: 190,
      stats: { totalTackles: 40, passesDefended: 8, interceptions: 4, gamesPlayed: 12 },
    },
    { room: 'CB', urn: 90, roomTier: 'must-add' }
  );
  assert.equal(comella.yearsLeft, 2);
  assert.equal(comella.pillars.elg.score, 85);
  const mccomb = computeGvps(
    {
      name: 'David McComb',
      slug: 'david-mccomb',
      yearsLeft: 4,
      experience: { abbreviation: 'FR', displayValue: 'Freshman' },
      conferenceTier: 'g5',
      ht: '6\'4"',
      wt: 220,
    },
    { room: 'QB', urn: 88, roomTier: 'high' }
  );
  assert.equal(mccomb.yearsLeft, 3);
  const agu = computeGvps(
    {
      name: 'Darren Agu',
      slug: 'darren-agu',
      yearsLeft: 1,
      experience: { abbreviation: 'SR', displayValue: 'Senior' },
      conferenceTier: 'g5',
      ht: '6\'6"',
      wt: 252,
      stats: { sacks: 8, tacklesForLoss: 12, totalTackles: 45, gamesPlayed: 13 },
    },
    { room: 'EDGE', urn: 68, roomTier: 'watch' }
  );
  assert.equal(agu.yearsLeft, 0);
  assert.equal(agu.huntEligible, false);
});

test('5-for-5 does not give a sixth year to a fifth-year already on the clock', () => {
  const bledsoe = {
    name: 'Jaray Bledsoe',
    slug: 'jaray-bledsoe',
    yearsLeft: 1,
    experience: { displayValue: 'Senior' },
    conferenceTier: 'p4',
    ht: '6\'4"',
    wt: 315,
    stats: { totalTackles: 34, sacks: 5.5, gamesPlayed: 12 },
  };
  assert.equal(clockExhausted(bledsoe), true);
  const row = computeGvps(bledsoe, { room: 'IDL', urn: 80, roomTier: 'high' });
  assert.equal(row.yearsLeft, 0);
  assert.equal(row.huntEligible, false);
  const report = scoreUniverse(
    {
      teamCount: 1,
      fbs: 1,
      fcs: 0,
      d2d3: 0,
      teamsWithStats: 1,
      playerCount: 1,
      players: [bledsoe],
    },
    { skipPff: true }
  );
  assert.equal((report.hunt.IDL || []).some((chip) => chip.slug === 'jaray-bledsoe'), false);
});

test('Boise State IOL Roger Carreon is a fifth-year — clock exhausted, off the Call', () => {
  const { restampStayLocksOnReport } = require('../../lib/portal-gvps-scan');
  const clock = require('../../data/portal/call-clock.json');
  const carreon = {
    name: 'Roger Carreon',
    slug: 'roger-carreon',
    yearsLeft: 1,
    experience: { abbreviation: 'SR', displayValue: 'Senior' },
    conferenceTier: 'g5',
    ht: '6\'5"',
    wt: 310,
    stats: { pffGrade: 80.6, snaps: 736 },
  };
  assert.equal(clock.players['roger-carreon'].yearsLeft, 0);
  assert.ok(EXHAUSTED_CLOCK.has('roger-carreon'));
  assert.equal(clockExhausted(carreon), true);
  const scored = computeGvps(carreon, { room: 'IOL', urn: 45, roomTier: 'stable' });
  assert.equal(scored.yearsLeft, 0);
  assert.equal(scored.huntEligible, false);
  const stamped = restampStayLocksOnReport({
    rooms: [{ room: 'IOL', tier: 'stable' }],
    hunt: { IOL: [] },
    next: { IOL: [] },
    watch: {
      IOL: [
        { ...carreon, gvps: 57.5, hasPpg: true, frameOk: true, huntEligible: true },
        { name: 'Xavier Lozowicki', slug: 'xavier-lozowicki', yearsLeft: 1, gvps: 53.3, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'5"', wt: 320 },
      ],
    },
  });
  assert.equal((stamped.hunt.IOL || []).some((row) => row.slug === 'roger-carreon'), false);
  assert.equal((stamped.watch.IOL || []).some((row) => row.slug === 'roger-carreon'), false);
});

test('live Call leftover years match the 5-for-5 overlay — Carreon off, Purchase/Empey leftover 1, Carwise leftover 2', () => {
  const { listCallBoardPlayers } = require('../../lib/portal-call-stay-sweep');
  const clock = require('../../data/portal/call-clock.json');
  const u = require('../../data/portal/gvps-universe.json');
  const names = listCallBoardPlayers().map((row) => row.slug);
  assert.equal(names.includes('roger-carreon'), false);
  assert.equal(clock.players['blake-purchase'].yearsLeft, 1);
  const edge = (u.hunt.EDGE || []).find((row) => row.slug === 'blake-purchase');
  if (edge) assert.equal(edge.yearsLeft, 1);
  const iol = u.watch.IOL || [];
  assert.equal(iol.some((row) => row.slug === 'roger-carreon'), false);
  assert.equal((iol[0] && iol[0].slug) || null, 'xavier-lozowicki');
  const empey = iol.find((row) => row.slug === 'griffin-empey');
  const carwise = iol.find((row) => row.slug === 'ahmad-carwise');
  assert.equal(clock.players['griffin-empey'].yearsLeft, 1);
  assert.equal(clock.players['ahmad-carwise'].yearsLeft, 2);
  assert.equal(clock.players['moshood-giwa'].enrollYear, 2023);
  assert.equal(empey && empey.yearsLeft, 1);
  assert.equal(carwise && carwise.yearsLeft, 2);
});

test('Syracuse Fifth Year Tunmise Adeleye is clock exhausted, off the IDL Call', () => {
  const clock = require('../../data/portal/call-clock.json');
  assert.equal(clock.players['tunmise-adeleye'].yearsLeft, 0);
  assert.ok(EXHAUSTED_CLOCK.has('tunmise-adeleye'));
  const player = {
    name: 'Tunmise Adeleye',
    slug: 'tunmise-adeleye',
    yearsLeft: 1,
    experience: { abbreviation: 'SR', displayValue: 'Senior' },
    fromSchool: 'Syracuse Orange',
    conferenceTier: 'p4',
    ht: '6\'4"',
    wt: 275,
    stats: { totalTackles: 57, sacks: 6.5, gamesPlayed: 12 },
  };
  assert.equal(clockExhausted(player), true);
  const row = computeGvps(player, { room: 'IDL', urn: 88, roomTier: 'must-add' });
  assert.equal(row.yearsLeft, 0);
  assert.equal(row.huntEligible, false);
  const { restampStayLocksOnReport } = require('../../lib/portal-gvps-scan');
  const stamped = restampStayLocksOnReport({
    rooms: [{ room: 'IDL', tier: 'must-add' }],
    hunt: {
      IDL: [
        { name: 'Tunmise Adeleye', slug: 'tunmise-adeleye', yearsLeft: 1, gvps: 88.7, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'4"', wt: 275 },
        { name: 'Nissi Ogbebor', slug: 'nissi-ogbebor', yearsLeft: 3, gvps: 86.7, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'6"', wt: 300 },
      ],
    },
    next: { IDL: [] },
    watch: { IDL: [] },
  });
  assert.equal((stamped.hunt.IDL || []).some((chip) => chip.slug === 'tunmise-adeleye'), false);
  assert.ok((stamped.hunt.IDL || []).some((chip) => chip.slug === 'nissi-ogbebor'));
});

test('desk room-lock moves Beasley off CB Call onto Safety Watch, not Safety hunt', () => {
  const { restampStayLocksOnReport, roomsForPlayer } = require('../../lib/portal-gvps-scan');
  assert.deepEqual(roomsForPlayer({ slug: 'kaleb-beasley', position: 'DB' }), ['S']);
  const stamped = restampStayLocksOnReport({
    rooms: [
      { room: 'CB', tier: 'must-add' },
      { room: 'S', tier: 'watch' },
    ],
    hunt: {
      CB: [
        { name: 'Kaleb Beasley', slug: 'kaleb-beasley', yearsLeft: 2, gvps: 92.6, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'1"', wt: 200, position: 'DB', room: 'CB' },
        { name: 'Davien Kerr', slug: 'davien-kerr', yearsLeft: 2, gvps: 92.1, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'1"', wt: 190, position: 'DB', room: 'CB' },
        { name: 'Brent Gordon Jr.', slug: 'brent-gordon-jr', yearsLeft: 3, gvps: 89.9, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'0"', wt: 185, position: 'CB', room: 'CB' },
      ],
      S: [
        { name: 'Santana Banner', slug: 'santana-banner', yearsLeft: 1, gvps: 90.8, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'3"', wt: 215, position: 'S', room: 'S' },
      ],
    },
    next: { CB: [], S: [] },
    watch: {
      CB: [
        { name: 'Tayvion Lawson', slug: 'tayvion-lawson', yearsLeft: 3, gvps: 87.7, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'0"', wt: 185, position: 'DB', room: 'CB' },
      ],
      S: [
        { name: 'Santana Banner', slug: 'santana-banner', yearsLeft: 1, gvps: 90.8, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'3"', wt: 215, position: 'S', room: 'S' },
      ],
    },
  });
  const cbHunt = (stamped.hunt.CB || []).map((row) => row.slug);
  const sHunt = (stamped.hunt.S || []).map((row) => row.slug);
  const sWatch = (stamped.watch.S || []).map((row) => row.slug);
  assert.equal(cbHunt.includes('kaleb-beasley'), false);
  assert.equal(cbHunt[0], 'davien-kerr');
  assert.equal(sHunt.includes('kaleb-beasley'), false);
  assert.equal(sHunt[0], 'santana-banner');
  assert.ok(sWatch.includes('kaleb-beasley'));
  const beasley = (stamped.watch.S || []).find((row) => row.slug === 'kaleb-beasley');
  assert.equal(beasley.room, 'S');
  assert.equal(beasley.roomLock, 'watch');
});

test('LB Call fifth-years ESPN still labels Senior are clock-exhausted', () => {
  const { restampStayLocksOnReport } = require('../../lib/portal-gvps-scan');
  const exhausted = [
    { name: 'Aiden Sullivan', slug: 'aiden-sullivan', fromSchool: 'Oregon State Beavers' },
    { name: 'Michael Molnar', slug: 'michael-molnar', fromSchool: 'Ohio Bobcats' },
    { name: 'Jonathan Thompson', slug: 'jonathan-thompson', fromSchool: 'Cincinnati Bearcats' },
  ];
  for (const row of exhausted) {
    const player = {
      ...row,
      yearsLeft: 1,
      experience: { abbreviation: 'SR', displayValue: 'Senior' },
      conferenceTier: 'p4',
      ht: '6\'2"',
      wt: 230,
      stats: { totalTackles: 70, tacklesForLoss: 8, sacks: 2, gamesPlayed: 12 },
    };
    assert.equal(yearsLeftFromClass(player.experience), 1);
    assert.equal(clockExhausted(player), true);
    const scored = computeGvps(player, { room: 'LB', urn: 72, roomTier: 'watch' });
    assert.equal(scored.yearsLeft, 0);
    assert.equal(scored.huntEligible, false);
  }
  const stamped = restampStayLocksOnReport({
    rooms: [{ room: 'LB', tier: 'watch' }],
    hunt: {
      LB: [
        { name: 'Peyton Seelmann', slug: 'peyton-seelmann', yearsLeft: 2, gvps: 85.3, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'1"', wt: 230 },
        { name: 'Aiden Sullivan', slug: 'aiden-sullivan', yearsLeft: 1, gvps: 83.5, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'1"', wt: 230 },
        { name: 'Michael Molnar', slug: 'michael-molnar', yearsLeft: 1, gvps: 82.1, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'3"', wt: 227 },
        { name: 'Jonathan Thompson', slug: 'jonathan-thompson', yearsLeft: 1, gvps: 81.4, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'2"', wt: 228 },
      ],
    },
    next: {
      LB: [
        { name: 'Alonzo Jackson Jr.', slug: 'alonzo-jackson-jr', yearsLeft: 3, gvps: 81.3, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'1"', wt: 227 },
      ],
    },
  });
  const huntSlugs = (stamped.hunt.LB || []).map((row) => row.slug);
  assert.deepEqual(huntSlugs, ['peyton-seelmann', 'alonzo-jackson-jr']);
  assert.equal(huntSlugs.includes('aiden-sullivan'), false);
  assert.equal(huntSlugs.includes('michael-molnar'), false);
  assert.equal(huntSlugs.includes('jonathan-thompson'), false);
});

test('Call leftovers ESPN still labels Senior are clock-exhausted across rooms', () => {
  const { restampStayLocksOnReport } = require('../../lib/portal-gvps-scan');
  assert.ok(EXHAUSTED_CLOCK.has('darren-agu'));
  assert.ok(EXHAUSTED_CLOCK.has('william-boone'));
  assert.ok(EXHAUSTED_CLOCK.has('umari-hatcher'));
  assert.ok(EXHAUSTED_CLOCK.has('makilan-thomas'));
  for (const slug of EXHAUSTED_CLOCK) {
    assert.equal(
      clockExhausted({
        slug,
        yearsLeft: 1,
        experience: { abbreviation: 'SR', displayValue: 'Senior' },
      }),
      true
    );
  }
  const stamped = restampStayLocksOnReport({
    rooms: [
      { room: 'OT', tier: 'must-add' },
      { room: 'WR', tier: 'watch' },
    ],
    hunt: {
      OT: [
        { name: 'Matt Hofer', slug: 'matt-hofer', yearsLeft: 3, gvps: 92.2, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'6"', wt: 315 },
        { name: 'William Boone', slug: 'william-boone', yearsLeft: 1, gvps: 77.2, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'6"', wt: 351 },
        { name: 'Devon Manuel', slug: 'devon-manuel', yearsLeft: 1, gvps: 66.5, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'7"', wt: 325 },
      ],
      WR: [
        { name: 'Umari Hatcher', slug: 'umari-hatcher', yearsLeft: 1, gvps: 82.1, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'3"', wt: 185 },
        { name: 'Rasean Jones', slug: 'rasean-jones', yearsLeft: 4, gvps: 83, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'1"', wt: 185 },
      ],
    },
    next: {
      OT: [
        { name: 'Moshood Giwa', slug: 'moshood-giwa', yearsLeft: 1, gvps: 60.6, hasPpg: true, frameOk: true, huntEligible: true, ht: '6\'6"', wt: 320 },
      ],
    },
  });
  assert.deepEqual((stamped.hunt.OT || []).map((row) => row.slug), ['moshood-giwa']);
  assert.equal((stamped.hunt.OT || []).some((row) => row.slug === 'matt-hofer'), false);
  assert.deepEqual((stamped.hunt.WR || []).map((row) => row.slug), ['rasean-jones']);
});

test('portal status is NOT IN PORTAL unless announced', () => {
  assert.equal(portalStatusOf({}), 'NOT IN PORTAL');
  assert.equal(portalStatusOf({ announcedPortal: true }), 'CONFIRMED ENTRY');
});

test('percentile of a single datapoint is 50, not 100', () => {
  assert.equal(percentileAmong([80], 80), 50);
  assert.ok(percentileAmong([10, 20, 30, 40, 50], 50) > 80);
});

test('tiny passing samples do not count as PPG', () => {
  const row = computeGvps(
    {
      name: 'Four Attempt Guy',
      position: 'QB',
      ht: '6\'4"',
      wt: 220,
      conferenceTier: 'p4',
      yearsLeft: 2,
      stats: { passingAttempts: 4, yardsPerPassAttempt: 21.3, completionPct: 100, QBRating: 400 },
    },
    { room: 'QB', urn: 88, roomTier: 'must-add' }
  );
  assert.equal(row.hasPpg, false);
  assert.equal(row.huntEligible, false);
});

test('must-add hunt needs real PPG — OL size alone is incomplete', () => {
  const row = computeGvps(
    {
      name: 'Size Only Tackle',
      position: 'OT',
      ht: '6\'6"',
      wt: 320,
      conferenceTier: 'p4',
      yearsLeft: 2,
    },
    { room: 'OT', urn: 97, roomTier: 'must-add' }
  );
  assert.equal(row.hasPpg, false);
  assert.equal(row.huntEligible, false);
  assert.ok(row.dropped.includes('ppg'));
});

test('D3 frame fit is not a Must-add hunt', () => {
  const row = computeGvps(
    {
      name: 'Mount Union Safety',
      position: 'S',
      ht: '6\'1"',
      wt: 205,
      conferenceTier: 'd3',
      yearsLeft: 2,
      stats: { totalTackles: 90, passesDefended: 8, interceptions: 4 },
    },
    { room: 'S', urn: 90, roomTier: 'must-add', roomPool: [{ stats: { totalTackles: 40 } }] }
  );
  assert.equal(row.belowFcs, true);
  assert.equal(row.huntEligible, false);
});

test('production high flag without snaps is not high production', () => {
  assert.equal(hasHighProduction({ production: 'high', pffGrade: 91 }), false);
  assert.equal(hasHighProduction({ snaps: 500 }), true);
});

test('ESPN lumped OL/DB/DL map onto one hunt room', () => {
  const { roomsForPlayer } = require('../../lib/portal-gvps-scan');
  assert.deepEqual(roomsForListedPos('OL', { ht: '6\'6"', wt: 320 }), ['OT']);
  assert.deepEqual(roomsForListedPos('OL', { ht: '6\'3"', wt: 330 }), ['IOL']);
  assert.deepEqual(roomsForListedPos('OL', { pffPosition: 'G', ht: '6\'6"', wt: 320 }), ['IOL']);
  assert.deepEqual(
    roomsForPlayer({
      position: 'DB',
      stats: { passesDefended: 12, interceptions: 3, totalTackles: 28 },
    }),
    ['CB']
  );
  assert.deepEqual(
    roomsForPlayer({
      position: 'DB',
      stats: { passesDefended: 2, interceptions: 1, totalTackles: 78 },
      wt: 215,
    }),
    ['S']
  );
  assert.deepEqual(roomsForPlayer({ position: 'DB', pffPosition: 'CB' }), ['CB']);
  assert.deepEqual(
    roomsForPlayer({
      name: 'Kaleb Beasley',
      slug: 'kaleb-beasley',
      position: 'DB',
      stats: { passesDefended: 8, interceptions: 5, totalTackles: 77 },
    }),
    ['S']
  );
  assert.deepEqual(roomsForListedPos('DL', { wt: 310 }), ['IDL']);
  assert.deepEqual(roomsForListedPos('DL', { wt: 250 }), ['EDGE']);
  assert.deepEqual(roomsForListedPos('DL', { ht: '6\'6"', wt: 275 }), ['IDL']);
  assert.deepEqual(roomsForListedPos('DE', { ht: '6\'6"', wt: 275 }), ['IDL']);
  assert.deepEqual(roomsForListedPos('EDGE', { ht: '6\'6"', wt: 265 }), ['EDGE']);
  assert.deepEqual(roomsForListedPos('JACK', { ht: '6\'6"', wt: 275 }), ['EDGE']);
  assert.deepEqual(roomsForListedPos('S'), ['S']);
});

test('universe scan hunt names are not stuck on the old six OTs', () => {
  const universe = {
    teamCount: 4,
    fbs: 2,
    fcs: 1,
    d2d3: 1,
    teamsWithStats: 3,
    playerCount: 5,
    players: [
      {
        name: 'Keon Sabb',
        position: 'S',
        fromSchool: 'Wyoming Cowboys',
        conference: 'Mountain West',
        conferenceTier: 'g5',
        ht: '6\'1"',
        heightInches: 73,
        wt: 210,
        experience: { abbreviation: 'JR' },
        stats: { totalTackles: 72, passesDefended: 7, interceptions: 3, tacklesForLoss: 4 },
      },
      {
        name: 'Luke Metz',
        position: 'LB',
        fromSchool: 'Alabama Crimson Tide',
        conference: 'SEC',
        conferenceTier: 'p4',
        ht: '6\'3"',
        heightInches: 75,
        wt: 240,
        experience: { abbreviation: 'SO' },
        stats: { totalTackles: 95, tacklesForLoss: 12, sacks: 4, fumblesForced: 2 },
      },
      {
        name: 'Amherst Size',
        position: 'OT',
        fromSchool: 'Amherst Mammoths',
        conferenceTier: 'd3',
        ht: '6\'6"',
        heightInches: 78,
        wt: 310,
        experience: { abbreviation: 'JR' },
      },
      {
        name: 'Moshood Giwa',
        position: 'OT',
        fromSchool: 'Rutgers Scarlet Knights',
        conference: 'Big Ten',
        conferenceTier: 'p4',
        ht: '6\'6"',
        heightInches: 78,
        wt: 320,
        experience: { abbreviation: 'SR' },
        pffGrade: 77.8,
        snaps: 641,
        stats: { pffGrade: 77.8 },
      },
    ],
  };
  const report = scoreUniverse(universe, { skipPff: true });
  assert.equal(report.fanShip, false);
  const safeties = (report.hunt.S || []).map((row) => row.name);
  assert.ok(safeties.includes('Keon Sabb'), `S hunt was ${safeties.join(', ')}`);
  assert.equal((report.hunt.OT || []).some((row) => row.fromSchool && /amherst/i.test(row.fromSchool)), false);
  assert.ok((report.belowFcs.OT || []).some((row) => /Amherst/.test(row.name)));
  assert.equal(report.hunt.S[0].portalStatus, 'NOT IN PORTAL');
});

test('unmatched PFF tackle still lands on OT hunt', () => {
  const report = scoreUniverse(
    {
      teamCount: 1,
      fbs: 1,
      fcs: 0,
      d2d3: 0,
      teamsWithStats: 0,
      playerCount: 1,
      players: [
        {
          name: 'Random Receiver',
          position: 'WR',
          fromSchool: 'Troy Trojans',
          conferenceTier: 'p4',
          ht: '6\'1"',
          wt: 190,
        },
      ],
    },
    {
      pff: [
        {
          name: 'Moshood Giwa',
          position: 'OT',
          fromSchool: 'Rutgers',
          conference: 'Big Ten',
          conferenceTier: 'p4',
          ht: '6\'6"',
          wt: 320,
          pffGrade: 77.8,
          snaps: 641,
          yearsLeft: 1,
        },
      ],
    }
  );
  const ot = (report.hunt.OT || []).map((row) => row.name);
  assert.ok(ot.includes('Moshood Giwa'), `OT hunt was ${ot.join(', ')}`);
  assert.equal(report.hunt.OT.find((row) => row.name === 'Moshood Giwa').hasPpg, true);
  assert.equal(report.hunt.OT.find((row) => row.name === 'Moshood Giwa').incomplete, false);
});

test('hunt-eligible names cut by the cap-5 land in next', () => {
  const safeties = ['Alpha Safety', 'Bravo Safety', 'Charlie Safety', 'Delta Safety', 'Echo Safety', 'Foxtrot Safety'];
  const report = scoreUniverse(
    {
      teamCount: 6,
      fbs: 6,
      fcs: 0,
      d2d3: 0,
      teamsWithStats: 6,
      playerCount: 6,
      players: safeties.map((name, i) => ({
        name,
        position: 'S',
        fromSchool: `School ${name} Tigers`,
        conference: 'SEC',
        conferenceTier: 'p4',
        ht: '6\'2"',
        heightInches: 74,
        wt: 210,
        experience: { abbreviation: 'JR' },
        stats: {
          totalTackles: 80 - i,
          passesDefended: 8,
          interceptions: 3,
          tacklesForLoss: 4,
        },
      })),
    },
    {
      skipPff: true,
      rooms: [{ room: 'S', tier: 'must-add', rank: 2, urn: 90, hunt: '' }],
    }
  );
  assert.equal((report.hunt.S || []).length, 5);
  assert.ok((report.next.S || []).length >= 1, 'sixth hunt-eligible safety should be in next');
  const huntNames = (report.hunt.S || []).map((row) => row.name);
  const nextNames = (report.next.S || []).map((row) => row.name);
  assert.equal(nextNames.some((name) => huntNames.includes(name)), false);
});

test('must-add OT does not paint size-only incomplete chips as the GatorVault Call', () => {
  const report = scoreUniverse(
    {
      teamCount: 2,
      fbs: 2,
      fcs: 0,
      d2d3: 0,
      teamsWithStats: 1,
      playerCount: 2,
      players: [
        {
          name: 'Size Only Tackle',
          position: 'OT',
          fromSchool: 'Purdue Boilermakers',
          conference: 'Big Ten',
          conferenceTier: 'p4',
          ht: '6\'6"',
          wt: 320,
          yearsLeft: 2,
        },
        {
          name: 'Graded Tackle',
          position: 'OT',
          fromSchool: 'Toledo Rockets',
          conference: 'MAC',
          conferenceTier: 'g5',
          ht: '6\'5"',
          wt: 310,
          pffGrade: 87.9,
          snaps: 840,
          yearsLeft: 2,
          stats: { pffGrade: 87.9 },
        },
      ],
    },
    { skipPff: true }
  );
  const ot = report.hunt.OT || [];
  const graded = ot.find((row) => row.name === 'Graded Tackle');
  assert.ok(graded, `OT hunt was ${ot.map((row) => row.name).join(', ')}`);
  assert.equal(graded.hasPpg, true);
  assert.equal(graded.incomplete, false);
  assert.equal(ot.some((row) => row.incomplete), false);
  assert.equal(ot.some((row) => row.name === 'Size Only Tackle'), false);
  assert.equal(ot[0].name, 'Graded Tackle');
});

test('PFF overlay grades a size-only tackle so the formula can rank him', () => {
  const report = scoreUniverse(
    {
      teamCount: 1,
      fbs: 1,
      fcs: 0,
      d2d3: 0,
      teamsWithStats: 1,
      playerCount: 1,
      players: [
        {
          name: 'Overlay Tackle',
          position: 'OT',
          fromSchool: 'Toledo Rockets',
          conference: 'MAC',
          conferenceTier: 'g5',
          ht: '6\'6"',
          wt: 320,
          yearsLeft: 2,
        },
      ],
    },
    {
      pff: [
        {
          name: 'Overlay Tackle',
          fromSchool: 'Toledo Rockets',
          position: 'OT',
          pffGrade: 88.1,
          snaps: 720,
        },
      ],
    }
  );
  const row = (report.hunt.OT || []).find((chip) => chip.name === 'Overlay Tackle');
  assert.ok(row, `OT hunt was ${(report.hunt.OT || []).map((chip) => chip.name).join(', ')}`);
  assert.equal(row.incomplete, false);
  assert.equal(row.hasPpg, true);
  assert.equal(row.pffGrade, 88.1);
  assert.ok(row.gvps >= 60);
});

test('OL PPG is the PFF grade itself so a 77 tackle is not percentiled into a Pass', () => {
  const pool = [
    {
      name: 'Elite Overlay',
      position: 'OT',
      conferenceTier: 'g5',
      ht: '6\'5"',
      wt: 310,
      yearsLeft: 2,
      pffGrade: 87.9,
      snaps: 840,
      stats: { pffGrade: 87.9 },
    },
    {
      name: 'Ethan Hubbard',
      slug: 'ethan-hubbard',
      position: 'OT',
      fromSchool: 'South Alabama Jaguars',
      conference: 'Sun Belt',
      conferenceTier: 'g5',
      ht: '6\'6"',
      wt: 295,
      yearsLeft: 1,
      pffGrade: 77.5,
      snaps: 816,
      stats: { pffGrade: 77.5 },
    },
  ];
  const row = computeGvps(pool[1], { room: 'OT', urn: 97, roomTier: 'must-add', roomPool: pool });
  assert.equal(row.pillars.ppg.score, 77.5);
  assert.ok(row.gvps >= 60, `Hubbard GVPS was ${row.gvps}`);
  assert.equal(row.huntEligible, true);
  const report = scoreUniverse(
    {
      teamCount: 2,
      fbs: 2,
      fcs: 0,
      d2d3: 0,
      teamsWithStats: 2,
      playerCount: 2,
      players: pool,
    },
    { skipPff: true }
  );
  const ot = (report.hunt.OT || []).map((chip) => chip.slug || chip.name);
  assert.ok(ot.includes('ethan-hubbard'), `OT hunt was ${ot.join(', ')}`);
  assert.equal(ot.includes('blake-cherry'), false);
});

test('live OT Call has no incomplete size fill and Cherry is off', () => {
  const { loadGvpsUniverseBoard } = require('../../lib/portal-gvps-scan');
  const ot = loadGvpsUniverseBoard().filter((row) => row.room === 'OT');
  assert.equal(ot.some((row) => row.incomplete), false);
  assert.equal(ot.some((row) => row.slug === 'blake-cherry'), false);
  assert.ok(ot.some((row) => row.slug === 'moshood-giwa'), `OT Call was ${ot.map((row) => row.slug).join(', ')}`);
  assert.equal(ot.some((row) => row.slug === 'matt-hofer'), false);
  assert.ok(ot.some((row) => row.slug === 'ethan-hubbard'), `OT Call was ${ot.map((row) => row.slug).join(', ')}`);
  assert.equal(ot.some((row) => row.slug === 'william-boone'), false);
  assert.equal(ot.some((row) => row.slug === 'devon-manuel'), false);
});

test('AP 11-25 Power 4 featured starters do not take a hunt chip; G5 starters still do', () => {
  const report = scoreUniverse(
    {
      teamCount: 3,
      fbs: 3,
      fcs: 0,
      d2d3: 0,
      teamsWithStats: 3,
      playerCount: 3,
      players: [
        {
          name: 'Bo Jackson',
          position: 'RB',
          fromSchool: 'Ohio State Buckeyes',
          conference: 'Big Ten',
          conferenceTier: 'p4',
          ht: '6\'0"',
          heightInches: 72,
          wt: 218,
          yearsLeft: 3,
          stats: { rushingAttempts: 195, rushingYards: 1021, rushingTouchdowns: 12, yardsPerRushAttempt: 5.2 },
        },
        {
          name: 'Iowa Range',
          position: 'S',
          fromSchool: 'Iowa Hawkeyes',
          conference: 'Big Ten',
          conferenceTier: 'p4',
          ht: '6\'2"',
          heightInches: 74,
          wt: 210,
          yearsLeft: 2,
          stats: { totalTackles: 78, passesDefended: 6, interceptions: 3 },
        },
        {
          name: 'Wyoming Range',
          position: 'S',
          fromSchool: 'Wyoming Cowboys',
          conference: 'Mountain West',
          conferenceTier: 'g5',
          ht: '6\'2"',
          heightInches: 74,
          wt: 210,
          yearsLeft: 2,
          stats: { totalTackles: 80, passesDefended: 7, interceptions: 2 },
        },
      ],
    },
    { skipPff: true }
  );
  const rb = (report.hunt.RB || []).map((row) => row.name);
  const safeties = (report.hunt.S || []).map((row) => row.name);
  assert.equal(rb.includes('Bo Jackson'), false, `RB hunt was ${rb.join(', ')}`);
  assert.equal(safeties.includes('Iowa Range'), false, `S hunt was ${safeties.join(', ')}`);
  assert.ok(safeties.includes('Wyoming Range'), `S hunt was ${safeties.join(', ')}`);
});

test('Power 4 true freshman already playing does not take a hunt chip; G5 freshman still does', () => {
  const report = scoreUniverse(
    {
      teamCount: 2,
      fbs: 2,
      fcs: 0,
      d2d3: 0,
      teamsWithStats: 2,
      playerCount: 2,
      players: [
        {
          name: 'Deuce Geralds',
          position: 'DT',
          fromSchool: 'LSU Tigers',
          conference: 'Southeastern Conference',
          conferenceTier: 'p4',
          ht: '6\'1"',
          heightInches: 73,
          wt: 279,
          yearsLeft: 4,
          stats: { totalTackles: 37, sacks: 6, gamesPlayed: 12 },
        },
        {
          name: 'Sun Belt Freshman',
          position: 'DT',
          fromSchool: 'Marshall Thundering Herd',
          conference: 'Sun Belt Conference',
          conferenceTier: 'g5',
          ht: '6\'3"',
          heightInches: 75,
          wt: 310,
          yearsLeft: 4,
          stats: { totalTackles: 40, sacks: 4, gamesPlayed: 12 },
        },
      ],
    },
    { skipPff: true }
  );
  const idl = (report.hunt.IDL || []).map((row) => row.name);
  assert.equal(idl.includes('Deuce Geralds'), false, `IDL hunt was ${idl.join(', ')}`);
  assert.ok(idl.includes('Sun Belt Freshman'), `IDL hunt was ${idl.join(', ')}`);
});

test('6-1 under 300 is not an IDL two-gap hunt chip even at G5', () => {
  const report = scoreUniverse(
    {
      teamCount: 2,
      fbs: 2,
      fcs: 0,
      d2d3: 0,
      teamsWithStats: 2,
      playerCount: 2,
      players: [
        {
          name: 'Kenyatta Hardge',
          position: 'DT',
          fromSchool: 'Marshall Thundering Herd',
          conference: 'Sun Belt Conference',
          conferenceTier: 'g5',
          ht: '6\'1"',
          heightInches: 73,
          wt: 293,
          yearsLeft: 3,
          stats: { totalTackles: 50, sacks: 3.5, gamesPlayed: 12 },
        },
        {
          name: 'Two Gap DT',
          position: 'DT',
          fromSchool: 'Mississippi State Bulldogs',
          conference: 'Southeastern Conference',
          conferenceTier: 'p4',
          ht: '6\'4"',
          heightInches: 76,
          wt: 315,
          yearsLeft: 1,
          stats: { totalTackles: 30, sacks: 4, gamesPlayed: 12 },
        },
      ],
    },
    { skipPff: true }
  );
  const idl = (report.hunt.IDL || []).map((row) => row.name);
  assert.equal(idl.includes('Kenyatta Hardge'), false, `IDL hunt was ${idl.join(', ')}`);
  assert.ok(idl.includes('Two Gap DT'), `IDL hunt was ${idl.join(', ')}`);
});

test('IDL hunt keeps two-gap 3-techs and adds 5-tech names', () => {
  const hunt = pickIdlHuntBoard([
    {
      name: 'Nissi Ogbebor',
      slug: 'nissi-ogbebor',
      conferenceTier: 'p4',
      ht: '6\'6"',
      wt: 300,
      gvps: 86.3,
      huntEligible: true,
    },
    {
      name: 'Nate Gabriel',
      slug: 'nate-gabriel',
      conferenceTier: 'p4',
      ht: '6\'3"',
      wt: 295,
      gvps: 80.3,
      huntEligible: true,
    },
    {
      name: 'Five Tech End',
      slug: 'five-tech-end',
      conferenceTier: 'p4',
      ht: '6\'6"',
      wt: 275,
      gvps: 84.1,
      huntEligible: true,
    },
    {
      name: 'Cade Five Tech',
      slug: 'cade-five-tech',
      conferenceTier: 'p4',
      ht: '6\'5"',
      wt: 278,
      gvps: 81.0,
      huntEligible: true,
    },
    {
      name: 'Third Five Tech',
      slug: 'third-five-tech',
      conferenceTier: 'p4',
      ht: '6\'4"',
      wt: 282,
      gvps: 79.2,
      huntEligible: true,
    },
  ]);
  const names = hunt.map((row) => row.name);
  assert.equal(names[0], 'Five Tech End', `IDL hunt was ${names.join(', ')}`);
  assert.ok(names.includes('Nate Gabriel'), `IDL hunt was ${names.join(', ')}`);
  assert.ok(names.includes('Cade Five Tech'), `IDL hunt was ${names.join(', ')}`);
  assert.ok(names.indexOf('Five Tech End') < names.indexOf('Nissi Ogbebor'), `IDL hunt was ${names.join(', ')}`);
  assert.ok(names.indexOf('Nissi Ogbebor') < names.indexOf('Nate Gabriel'));
  assert.equal(names.length, 5);
});

test('6-6 275 DE is an IDL 5-tech hunt chip, not EDGE', () => {
  const report = scoreUniverse(
    {
      teamCount: 2,
      fbs: 2,
      fcs: 0,
      d2d3: 0,
      teamsWithStats: 2,
      playerCount: 2,
      players: [
        {
          name: 'Two Gap DT',
          position: 'DT',
          fromSchool: 'Mississippi State Bulldogs',
          conference: 'Southeastern Conference',
          conferenceTier: 'p4',
          ht: '6\'4"',
          heightInches: 76,
          wt: 315,
          yearsLeft: 1,
          stats: { totalTackles: 30, sacks: 4, gamesPlayed: 12 },
        },
        {
          name: 'Five Tech End',
          position: 'DE',
          fromSchool: 'Clemson Tigers',
          conference: 'Atlantic Coast Conference',
          conferenceTier: 'p4',
          ht: '6\'6"',
          heightInches: 78,
          wt: 275,
          yearsLeft: 2,
          stats: { totalTackles: 45, sacks: 8, gamesPlayed: 12 },
        },
      ],
    },
    { skipPff: true }
  );
  const idl = (report.hunt.IDL || []).map((row) => row.name);
  const edge = (report.hunt.EDGE || []).map((row) => row.name);
  assert.ok(idl.includes('Five Tech End'), `IDL hunt was ${idl.join(', ')}`);
  assert.equal(edge.includes('Five Tech End'), false, `EDGE hunt was ${edge.join(', ')}`);
  assert.equal(report.hunt.IDL.find((row) => row.name === 'Five Tech End')?.idlJob, '5-tech');
});

test('compactChip keeps starts so AP 11-25 featured starters can lock after a rescan', () => {
  const { compactChip, restampStayLocksOnReport } = require('../../lib/portal-gvps-scan');
  const chip = compactChip({
    name: 'Mario Landino',
    slug: 'mario-landino',
    position: 'DL',
    room: 'IDL',
    fromSchool: 'Indiana Hoosiers',
    conference: 'Big Ten Conference',
    conferenceTier: 'p4',
    ht: '6\'4"',
    heightInches: 76,
    wt: 290,
    yearsLeft: 2,
    starts: 13,
    gvps: 85.2,
    hasPpg: true,
    frameOk: true,
    huntEligible: true,
  });
  assert.equal(chip.starts, 13);
  const stamped = restampStayLocksOnReport({
    rooms: [{ room: 'IDL', tier: 'high' }],
    hunt: {
      IDL: [
        chip,
        {
          name: 'Nate Gabriel',
          slug: 'nate-gabriel',
          fromSchool: 'West Virginia Mountaineers',
          conferenceTier: 'p4',
          ht: '6\'3"',
          wt: 295,
          yearsLeft: 2,
          gvps: 80.3,
          hasPpg: true,
          frameOk: true,
          huntEligible: true,
        },
      ],
    },
  });
  const hunt = (stamped.hunt.IDL || []).map((row) => row.slug);
  assert.equal(hunt.includes('mario-landino'), false);
  assert.ok(hunt.includes('nate-gabriel'));
});

test('AP top-10 unannounced names do not take a hunt chip', () => {
  const report = scoreUniverse(
    {
      teamCount: 1,
      fbs: 1,
      fcs: 0,
      d2d3: 0,
      teamsWithStats: 1,
      playerCount: 1,
      players: [
        {
          name: 'Locked Longhorn',
          position: 'CB',
          fromSchool: 'Texas Longhorns',
          conference: 'SEC',
          conferenceTier: 'p4',
          ht: '6\'1"',
          heightInches: 73,
          wt: 195,
          yearsLeft: 2,
          stats: { totalTackles: 40, passesDefended: 10, interceptions: 3 },
        },
      ],
    },
    { skipPff: true }
  );
  assert.equal((report.hunt.CB || []).some((row) => row.name === 'Locked Longhorn'), false);
});

test('lumped DBs do not land on both S and CB', () => {
  const report = scoreUniverse(
    {
      teamCount: 2,
      fbs: 2,
      fcs: 0,
      d2d3: 0,
      teamsWithStats: 2,
      playerCount: 2,
      players: [
        {
          name: 'Press Corner',
          position: 'DB',
          fromSchool: 'Rutgers Scarlet Knights',
          conference: 'Big Ten',
          conferenceTier: 'p4',
          ht: '6\'1"',
          heightInches: 73,
          wt: 190,
          yearsLeft: 2,
          stats: { totalTackles: 32, passesDefended: 11, interceptions: 3 },
        },
        {
          name: 'Box Safety',
          position: 'DB',
          fromSchool: 'Northwestern Wildcats',
          conference: 'Big Ten',
          conferenceTier: 'p4',
          ht: '6\'2"',
          heightInches: 74,
          wt: 215,
          yearsLeft: 2,
          stats: { totalTackles: 78, passesDefended: 2, interceptions: 1 },
        },
      ],
    },
    { skipPff: true }
  );
  const safeties = (report.hunt.S || []).map((row) => row.name);
  const corners = (report.hunt.CB || []).map((row) => row.name);
  assert.equal(safeties.includes('Press Corner'), false);
  assert.equal(corners.includes('Box Safety'), false);
  assert.ok(corners.includes('Press Corner') || safeties.includes('Box Safety'));
});

test('finder ranks a GVPS universe name ahead of the old PFF six', () => {
  const ranked = rankPortalTargets(
    [
      {
        name: 'Keon Sabb',
        position: 'S',
        fromSchool: 'Wyoming',
        conference: 'Mountain West',
        conferenceTier: 'g5',
        source: 'gvps',
        ht: '6\'1"',
        wt: 210,
        yearsLeft: 1,
        gvpsScore: 84.2,
        snaps: 600,
      },
      {
        name: 'Matt Hofer',
        position: 'OT',
        fromSchool: 'Toledo',
        conference: 'MAC',
        conferenceTier: 'g5',
        source: 'pff',
        ht: '6\'5"',
        wt: 310,
        snaps: 840,
        pffGrade: 87.9,
        yearsLeft: 2,
      },
    ],
    [
      { room: 'S', tier: 'must-add' },
      { room: 'OT', tier: 'must-add' },
    ]
  );
  assert.equal(ranked.get('S')[0].name, 'Keon Sabb');
  assert.equal(ranked.get('S')[0].gvpsScore, 84.2);
});

test('league stats HTML parser keeps real counting stats', () => {
  const html = `<script>window['__espnfitt__'] = ${JSON.stringify({
    page: {
      content: {
        statistics: {
          metadata: { totalPages: 2 },
          playerStats: [
            {
              athlete: {
                name: 'Drew Mestemaker',
                href: 'https://www.espn.com/college-football/player/_/id/5219834/drew-mestemaker',
                position: 'QB',
                team: 'OKST',
              },
              stats: [
                { name: 'passingYards', value: '3,926' },
                { name: 'yardsPerPassAttempt', value: '9.0' },
                { name: 'interceptions', value: '11' },
                { name: 'passingAttempts', value: '435' },
              ],
            },
          ],
        },
      },
    },
  })};</script>`;
  const parsed = require('../../lib/portal-universe-espn').statsFromLeaguePage(html, {
    interceptions: 'passingInterceptions',
  });
  assert.equal(parsed.hasStats, true);
  assert.equal(parsed.totalPages, 2);
  assert.equal(parsed.players[0].stats.passingYards, 3926);
  assert.equal(parsed.players[0].stats.passingInterceptions, 11);
});

test('team stats HTML parser keeps real counting stats', () => {
  const html = `<script>window['__espnfitt__'] = ${JSON.stringify({
    page: {
      content: {
        stats: {
          playerStats: [
            [
              {
                athlete: {
                  name: 'Keon Sabb',
                  href: 'https://www.espn.com/college-football/player/_/id/4688381/keon-sabb',
                  position: 'S',
                },
                statGroups: {
                  type: 'defensive',
                  stats: [
                    { name: 'totalTackles', value: 72 },
                    { name: 'passesDefended', value: 7 },
                    { name: 'interceptions', value: 3 },
                  ],
                },
              },
            ],
          ],
        },
      },
    },
  })};</script>`;
  const parsed = statsFromTeamPage(html);
  assert.equal(parsed.hasStats, true);
  assert.equal(parsed.players[0].name, 'Keon Sabb');
  assert.equal(parsed.players[0].stats.totalTackles, 72);
});
