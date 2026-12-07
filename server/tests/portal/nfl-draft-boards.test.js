const test = require('node:test');
const assert = require('node:assert/strict');
const {
  nameKey,
  schoolsMatch,
  parseEspnBigBoard,
  parseConsensusHtml,
  earlyDraftProjection,
  loadDraftBoards,
} = require('../../lib/nfl-draft-boards');
const { isPortalTargetCandidate } = require('../../lib/portal-target-finder');
const { scoreUniverse } = require('../../lib/portal-gvps-scan');

test('name and school keys line up across board spellings', () => {
  assert.equal(nameKey('A.J. Holmes Jr.'), nameKey('AJ Holmes'));
  assert.equal(nameKey("Trey'Dez Green"), nameKey('TreyDez Green'));
  assert.equal(nameKey('Ellis Robinson IV'), 'ellis robinson');
  assert.equal(schoolsMatch('Clemson Tigers', 'Clemson'), true);
  assert.equal(schoolsMatch('Miami Hurricanes', 'Miami (Fla.)'), true);
  assert.equal(schoolsMatch('Miami (OH) RedHawks', 'Miami'), false);
  assert.equal(schoolsMatch('Ole Miss', 'Mississippi Rebels'), true);
  assert.equal(schoolsMatch('Mississippi State', 'Ole Miss'), false);
});

test('ESPN big-board headings keep Jr. names', () => {
  const html = `
    <h2>8. <a href="/x">Ashton Hampton</a>, CB, Clemson</h2>
    <h2>13. <a href="/y">A.J. Holmes Jr</a>., DT, Texas Tech</h2>
    <h2>Quarterbacks</h2>
    <h2>1. Ignore Me, QB, Nowhere</h2>
  `;
  const rows = parseEspnBigBoard(html);
  assert.deepEqual(
    rows.map((row) => row.name),
    ['Ashton Hampton', 'A.J. Holmes Jr.']
  );
  assert.equal(rows[1].school, 'Texas Tech');
});

test('consensus rows need a median and a source count', () => {
  const html = [
    '{"player_id":"UPCOMING_2027_ashton_hampton_clemson","full_name":"Ashton Hampton","school":"Clemson","position":"CB","consensus_rank":10,"position_rank":2,"median_rank":null,"mean_rank":null,"best_rank":null,"worst_rank":null,"iqr":null,"n_sources":31,"last_capture":null,"movement":12,"limited_sourcing":false}',
    '{"player_id":"UPCOMING_2027_keon_sabb_alabama","full_name":"Keon Sabb","school":"Alabama","position":"S","consensus_rank":108,"position_rank":11,"median_rank":null,"mean_rank":null,"best_rank":null,"worst_rank":null,"iqr":null,"n_sources":3,"last_capture":null,"movement":1,"limited_sourcing":true}',
    '"UPCOMING_2027_ashton_hampton_clemson":{"best":7,"worst":86,"median":13}',
    '"UPCOMING_2027_keon_sabb_alabama":{"best":63,"worst":135,"median":107}',
  ].join(',');
  const rows = parseConsensusHtml(html);
  const hampton = rows.find((row) => row.name === 'Ashton Hampton');
  const sabb = rows.find((row) => row.name === 'Keon Sabb');
  assert.equal(hampton.median, 13);
  assert.equal(hampton.sourceCount, 31);
  assert.equal(hampton.thin, false);
  assert.equal(sabb.median, 107);
  assert.equal(sabb.thin, true);
});

test('a clear early pick is flagged from Kiper or a thick consensus median', () => {
  const boards = {
    earlyRankMax: 96,
    clearSourceMin: 10,
    sources: [
      {
        id: 'kiper',
        label: 'Mel Kiper',
        players: [{ rank: 8, name: 'Ashton Hampton', position: 'CB', school: 'Clemson' }],
      },
      {
        id: 'consensus',
        label: 'Draftanomics public consensus',
        players: [
          {
            rank: 10,
            name: 'Ashton Hampton',
            school: 'Clemson',
            median: 13,
            sourceCount: 31,
            thin: false,
          },
          {
            rank: 71,
            name: 'Thin Tackle',
            school: 'SMU',
            median: 64,
            sourceCount: 6,
            thin: true,
          },
        ],
      },
    ],
  };
  const hampton = earlyDraftProjection(
    { name: 'Ashton Hampton', fromSchool: 'Clemson Tigers' },
    boards
  );
  assert.equal(hampton.nflDraftRound, 1);
  assert.match(hampton.reason, /Mel Kiper #8/);
  assert.equal(earlyDraftProjection({ name: 'Thin Tackle', fromSchool: 'SMU' }, boards), null);
  assert.equal(
    earlyDraftProjection({ name: 'Ashton Hampton', fromSchool: 'Hampton Pirates' }, boards),
    null
  );
});

test('the saved boards flag Hampton and leave a thin Day 3 name alone', () => {
  const doc = loadDraftBoards();
  assert.ok((doc.sources || []).some((row) => row.id === 'kiper'));
  const hampton = earlyDraftProjection({ name: 'Ashton Hampton', fromSchool: 'Clemson' });
  assert.ok(hampton, 'Ashton Hampton should be a clear early pick');
  assert.equal(hampton.nflDraftRound, 1);
  assert.equal(earlyDraftProjection({ name: 'Keon Sabb', fromSchool: 'Alabama' }), null);
});

test('Hampton is not a portal buy even with no draft flag on the row', () => {
  assert.equal(
    isPortalTargetCandidate(
      {
        name: 'Ashton Hampton',
        position: 'CB',
        fromSchool: 'Clemson Tigers',
        conference: 'ACC',
        source: 'espn-universe',
      },
      'CB'
    ),
    false
  );
});

test('scoreUniverse keeps a normal corner and drops a clear early pick', () => {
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
          name: 'Ashton Hampton',
          position: 'CB',
          fromSchool: 'Clemson Tigers',
          conference: 'ACC',
          conferenceTier: 'p4',
          ht: '6\'2"',
          heightInches: 74,
          wt: 205,
          yearsLeft: 2,
          stats: { totalTackles: 48, passesDefended: 14, interceptions: 2, tacklesForLoss: 4 },
        },
        {
          name: 'Coverage Corner',
          position: 'CB',
          fromSchool: 'Tulane Green Wave',
          conference: 'American',
          conferenceTier: 'g5',
          ht: '6\'0"',
          heightInches: 72,
          wt: 190,
          yearsLeft: 2,
          stats: { totalTackles: 40, passesDefended: 8, interceptions: 2, tacklesForLoss: 2 },
        },
      ],
    },
    { skipPff: true }
  );
  const names = ['hunt', 'next', 'watch'].flatMap((bucket) =>
    (report[bucket].CB || []).map((row) => row.name)
  );
  assert.equal(names.includes('Ashton Hampton'), false, names.join(', '));
  assert.equal(names.includes('Coverage Corner'), true, names.join(', '));
});
