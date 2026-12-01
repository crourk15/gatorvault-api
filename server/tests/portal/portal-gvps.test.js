const test = require('node:test');
const assert = require('node:assert/strict');
const {
  computeGvps,
  percentileAmong,
  yearsLeftFromClass,
  portalStatusOf,
  scoreRoom,
  weightedScore,
} = require('../../lib/portal-gvps');
const { scoreUniverse, roomsForListedPos } = require('../../lib/portal-gvps-scan');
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

test('seniors do not get an invented leftover year', () => {
  assert.equal(yearsLeftFromClass({ abbreviation: 'SR' }), null);
  assert.equal(yearsLeftFromClass('Graduate'), null);
  assert.equal(yearsLeftFromClass({ abbreviation: 'JR' }), 1);
  assert.equal(yearsLeftFromClass({ displayValue: 'Freshman' }), 3);
  const row = computeGvps(
    { experience: { abbreviation: 'SR' }, conferenceTier: 'p4', ht: '6\'5"', wt: 310 },
    { room: 'OT', urn: 97, roomTier: 'must-add' }
  );
  assert.equal(row.yearsLeft, null);
  assert.ok(row.dropped.includes('elg'));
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

test('ESPN lumped OL/DB/DL map onto hunt rooms', () => {
  assert.deepEqual(roomsForListedPos('OL'), ['OT', 'IOL']);
  assert.deepEqual(roomsForListedPos('DB'), ['S', 'CB']);
  assert.deepEqual(roomsForListedPos('DL'), ['IDL', 'EDGE']);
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
        fromSchool: 'Alabama Crimson Tide',
        conference: 'SEC',
        conferenceTier: 'p4',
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
