const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  collectPortalTargetCandidates,
  rankPortalTargets,
  isPortalTargetCandidate,
  looksLikePersonName,
  loadPffScanBoard,
  pickHuntBoard,
} = require('../../lib/portal-target-finder');
const { runPortalTargetSweep } = require('../../lib/portal-target-sweep');
const { getFanPortalPrep } = require('../../lib/portal-fan-prep');

const ROOMS = [
  { room: 'OT', tier: 'must-add', rank: 1 },
  { room: 'S', tier: 'must-add', rank: 2 },
  { room: 'WR', tier: 'stable', rank: 8 },
];

test('Day 1-2 NFL projections are not portal buys', () => {
  assert.equal(
    isPortalTargetCandidate(
      {
        name: 'Lance Heard',
        position: 'OT',
        fromSchool: 'Kentucky',
        conference: 'SEC',
        source: 'pff',
        nflBound: true,
        nflDraftRound: 2,
      },
      'OT'
    ),
    false
  );
  assert.equal(
    isPortalTargetCandidate(
      {
        name: 'Darian Mensah',
        position: 'QB',
        fromSchool: 'Miami',
        conference: 'ACC',
        source: 'pff',
        nflDraftRound: 1,
      },
      'QB'
    ),
    false
  );
});

test('incomplete OT chips rank after production hunt names', () => {
  const ranked = rankPortalTargets(
    [
      {
        name: 'Size Only Tackle',
        position: 'OT',
        room: 'OT',
        fromSchool: 'Purdue',
        source: 'gvps',
        incomplete: true,
        gvpsScore: 96.6,
        ht: '6\'6"',
        wt: 320,
      },
      {
        name: 'Graded Tackle',
        position: 'OT',
        room: 'OT',
        fromSchool: 'Toledo',
        source: 'gvps',
        gvpsScore: 91.3,
        snaps: 840,
        pffGrade: 87.9,
        ht: '6\'5"',
        wt: 310,
      },
    ],
    [{ room: 'OT', tier: 'must-add' }]
  );
  assert.equal(ranked.get('OT')[0].name, 'Graded Tackle');
  assert.equal(ranked.get('OT')[1].name, 'Size Only Tackle');
});

test('GVPS lumped ESPN positions still fit the scored room', () => {
  assert.equal(
    isPortalTargetCandidate(
      {
        name: 'Matt Hofer',
        position: 'OL',
        room: 'OT',
        fromSchool: 'Toledo',
        source: 'gvps',
      },
      'OT'
    ),
    true
  );
  assert.equal(
    isPortalTargetCandidate(
      {
        name: 'Matt Hofer',
        position: 'OL',
        room: 'OT',
        fromSchool: 'Toledo',
        source: 'gvps',
      },
      'IOL'
    ),
    false
  );
  assert.equal(
    isPortalTargetCandidate(
      {
        name: 'Kaleb Beasley',
        position: 'DB',
        room: 'CB',
        fromSchool: 'Louisville',
        source: 'gvps',
      },
      'CB'
    ),
    true
  );
});

test('rejects invented / HS / Florida-commit names', () => {
  assert.equal(looksLikePersonName('A verified OT'), false);
  assert.equal(
    isPortalTargetCandidate(
      { name: 'Some Recruit', category: 'recruit', school: 'IMG', position: 'OT', source: 'on3' },
      'OT'
    ),
    false
  );
  assert.equal(
    isPortalTargetCandidate(
      {
        name: 'Already Gator',
        category: 'portal',
        school: 'Georgia',
        committedTo: 'Florida',
        position: 'OT',
        source: 'on3',
      },
      'OT'
    ),
    false
  );
  assert.equal(
    isPortalTargetCandidate(
      { name: 'No School Guy', category: 'portal', position: 'OT', source: 'beat' },
      'OT'
    ),
    false
  );
  assert.equal(
    isPortalTargetCandidate(
      {
        name: 'Aaron Philo',
        position: 'QB',
        fromSchool: 'Florida',
        conference: 'SEC',
        source: 'pff',
      },
      'QB'
    ),
    false
  );
  assert.equal(
    isPortalTargetCandidate(
      {
        name: 'Caden Veltkamp',
        position: 'QB',
        fromSchool: 'Florida Atlantic',
        conference: 'AAC',
        source: 'pff',
      },
      'QB'
    ),
    true
  );
});

test('one-year OT starter with frame, snaps, and PFF still ranks ahead of a two-year backup', () => {
  const ranked = rankPortalTargets(
    collectPortalTargetCandidates({
      on3: [
        {
          name: 'One Year Tackle',
          position: 'OT',
          fromSchool: 'Wisconsin',
          conference: 'Big Ten',
          snaps: 700,
          pffGrade: 84,
          ht: '6\'6"',
          wt: 320,
          yearsLeft: 1,
          source: 'on3',
        },
        {
          name: 'Two Year Backup',
          position: 'OT',
          fromSchool: 'Rutgers',
          conference: 'Big Ten',
          snaps: 200,
          yearsLeft: 2,
          source: 'on3',
        },
      ],
      intel: [],
      incoming: [],
    }),
    ROOMS
  );
  assert.equal(ranked.get('OT')[0].name, 'One Year Tackle');
  assert.equal(ranked.get('OT')[0].pts.yearsLeft, 10);
});

test('On3 / beat college transfers that fill a hole rank by Buy score', () => {
  const candidates = collectPortalTargetCandidates({
    on3: [
      {
        name: 'Troy Tackle',
        position: 'OT',
        fromSchool: 'Troy',
        conference: 'Sun Belt',
        starts: 12,
        pffGrade: 82,
        yearsLeft: 2,
        ht: '6\'6"',
        wt: 315,
        source: 'on3',
      },
    ],
    intel: [
      {
        playerName: 'Range Safety',
        playerSlug: 'range-safety',
        pos: 'S',
        fromSchool: 'James Madison',
        conferenceTier: 'fcs',
        starts: 11,
        pffGrade: 86,
        yearsLeft: 2,
        ht: '6\'2"',
        wt: 210,
        triggerType: 'portal_elite',
        eventType: 'portal_in',
      },
    ],
    incoming: [],
  });
  const ranked = rankPortalTargets(candidates, ROOMS);
  assert.equal(ranked.get('OT').length, 1);
  assert.equal(ranked.get('OT')[0].name, 'Troy Tackle');
  assert.equal(ranked.get('OT')[0].productionPath, 'fcs-g5-pff');
  assert.equal(ranked.get('S')[0].name, 'Range Safety');
  assert.ok(ranked.get('S')[0].buyScore >= 32 + 24);
  assert.equal((ranked.get('WR') || []).length, 0);
});

test('must-add rooms drop names that miss the hunt frame', () => {
  const ranked = rankPortalTargets(
    collectPortalTargetCandidates({
      on3: [
        {
          name: 'Short Safety',
          position: 'S',
          fromSchool: 'Houston Christian',
          conference: 'Southland',
          conferenceTier: 'fcs',
          pffGrade: 87.8,
          snaps: 600,
          ht: '5\'10"',
          wt: 190,
          yearsLeft: 1,
          source: 'on3',
        },
        {
          name: 'Range Safety',
          position: 'S',
          fromSchool: 'Kansas State',
          conference: 'Big 12',
          pffGrade: 83.1,
          snaps: 624,
          ht: '6\'2"',
          wt: 213,
          yearsLeft: 2,
          source: 'on3',
        },
        {
          name: 'Light Nose',
          position: 'IDL',
          fromSchool: 'Georgia Southern',
          conference: 'Sun Belt',
          pffGrade: 85.1,
          snaps: 467,
          ht: '6\'3"',
          wt: 255,
          yearsLeft: 2,
          source: 'on3',
        },
        {
          name: 'Two Gap',
          position: 'IDL',
          fromSchool: 'Duke',
          conference: 'ACC',
          pffGrade: 81,
          snaps: 414,
          ht: '6\'1"',
          wt: 300,
          yearsLeft: 2,
          source: 'on3',
        },
      ],
    }),
    [
      { room: 'S', tier: 'must-add' },
      { room: 'IDL', tier: 'high' },
    ]
  );
  assert.deepEqual(
    (ranked.get('S') || []).map((row) => row.name),
    ['Range Safety']
  );
  assert.deepEqual(
    (ranked.get('IDL') || []).map((row) => row.name),
    ['Two Gap']
  );
});

test('hold-room names need production, not a random WR body', () => {
  const candidates = collectPortalTargetCandidates({
    on3: [
      {
        name: 'Depth Receiver',
        position: 'WR',
        fromSchool: 'App State',
        conference: 'Sun Belt',
        snapPct: 0.2,
        source: 'on3',
      },
    ],
  });
  const ranked = rankPortalTargets(candidates, ROOMS);
  assert.equal((ranked.get('WR') || []).length, 0);
});

test('stale last-report with empty CB/IOL still hydrates from GVPS hunt', () => {
  const { overlayEmptyRoomsFromGvps } = require('../../lib/portal-target-sweep');
  const filled = overlayEmptyRoomsFromGvps({
    ok: true,
    fanShip: false,
    rooms: {
      S: [{ name: 'Santana Banner', slug: 'santana-banner', school: 'Missouri', status: 'scan' }],
      CB: [],
      IOL: [],
    },
  });
  assert.ok((filled.rooms.CB || []).length >= 3, `CB was ${(filled.rooms.CB || []).length}`);
  assert.ok((filled.rooms.IOL || []).length >= 1, `IOL was ${(filled.rooms.IOL || []).length}`);
  assert.equal((filled.rooms.S || []).some((row) => row.name === 'Santana Banner'), false);
  assert.ok((filled.rooms.S || []).length >= 5, `S was ${(filled.rooms.S || []).length}`);
  assert.ok(filled.sources && filled.sources.gvpsFill >= 1);
});

test('short last-report rooms are replaced by the 5-for-5 GVPS hunt', () => {
  const { overlayEmptyRoomsFromGvps } = require('../../lib/portal-target-sweep');
  const filled = overlayEmptyRoomsFromGvps({
    ok: true,
    fanShip: false,
    rooms: {
      LB: [{ name: 'Michael Molnar', slug: 'michael-molnar', school: 'Toledo', status: 'scan' }],
      EDGE: [{ name: 'Leroy Harris III', slug: 'leroy-harris-iii', school: 'Missouri', status: 'scan' }],
      OT: [{ name: 'Bott Mulitalo', slug: 'bott-mulitalo', school: 'BYU', status: 'scan' }],
    },
  });
  assert.ok((filled.rooms.LB || []).length >= 5, `LB was ${(filled.rooms.LB || []).length}`);
  assert.ok((filled.rooms.EDGE || []).length >= 5, `EDGE was ${(filled.rooms.EDGE || []).length}`);
  assert.ok((filled.rooms.OT || []).map((row) => row.name).includes('Matt Hofer'));
  assert.equal((filled.rooms.OT || []).map((row) => row.name).includes('Bott Mulitalo'), false);
});

test('sweep with empty sources does not invent names', async () => {
  const report = await runPortalTargetSweep({
    dryRun: true,
    skipOn3: true,
    skipScan: true,
    incoming: [],
    intel: [],
    on3: [],
  });
  assert.equal(report.fanShip, false);
  assert.equal(report.targetCount, 0);
  assert.equal(report.targets.length, 0);
  const blob = JSON.stringify(report);
  assert.equal(blob.includes('namedCandidates'), false);
});

test('PFF scan board puts at least 5 Buy-scored calls on each hunt room', async () => {
  const report = await runPortalTargetSweep({
    dryRun: true,
    skipOn3: true,
    incoming: [],
    intel: [],
    on3: [],
    scan: loadPffScanBoard(),
  });
  assert.equal(report.fanShip, false);
  for (const room of ['OT', 'S', 'QB', 'CB', 'IDL']) {
    const rows = report.rooms[room] || [];
    assert.ok(rows.length >= 5, `${room} has ${rows.length}`);
    for (const row of rows) {
      assert.ok(row.name && row.school);
      assert.equal(row.status, 'scan');
      if (!row.announcedPortal) {
        assert.ok(Number(row.pffGrade) >= 75, `${row.name} PFF`);
      }
    }
  }
  for (const room of ['LB', 'EDGE', 'WR', 'RB', 'TE', 'IOL']) {
    const rows = report.rooms[room] || [];
    assert.ok(rows.length >= 1, `${room} has ${rows.length}`);
    for (const row of rows) {
      assert.ok(row.name && row.school);
      assert.equal(row.status, 'scan');
      if (!row.announcedPortal) {
        assert.ok(Number(row.pffGrade) >= 75, `${row.name} PFF`);
      }
    }
  }
  const ot = report.rooms.OT.map((r) => r.name);
  assert.ok(ot.includes('Matt Hofer'));
  assert.equal(ot.includes('Lance Heard'), false);
  assert.ok(ot.includes('Moshood Giwa'));
  const qb = report.rooms.QB.map((r) => r.name);
  assert.ok(qb.includes('Aidan Chiles'));
  assert.ok(qb.includes('Caden Veltkamp') || qb.includes('Kalieb Osborne'));
  assert.equal(qb.includes('Gio Lopez'), false);
  assert.equal(qb.includes('Darian Mensah'), false);
  assert.equal(qb.includes('CJ Carr'), false);
  assert.equal(qb.includes('Trinidad Chambliss'), false);
  const safeties = report.rooms.S.map((r) => r.name);
  assert.equal(safeties.includes('Javon Bejarano'), false);
  const idl = report.rooms.IDL.map((r) => r.name);
  assert.equal(idl.includes('Anthony Bynum'), false);
  for (const room of ['OT', 'S', 'QB', 'CB', 'IDL', 'LB', 'EDGE', 'WR', 'RB', 'TE', 'IOL']) {
    const p4 = (report.rooms[room] || []).filter((row) => row.productionPath === 'p4-starter');
    const floor = room === 'S' ? 1 : 2;
    assert.ok(p4.length >= floor, `${room} P4 mix ${p4.length}`);
  }
});

test('finder is wired into recruiting-light, ops, and the API', () => {
  const root = path.join(__dirname, '..', '..', '..');
  const cron = fs.readFileSync(path.join(root, 'server/scripts/render-recruiting-light-cron.js'), 'utf8');
  const ops = fs.readFileSync(path.join(root, 'server/lib/ops-jobs.js'), 'utf8');
  const routes = fs.readFileSync(path.join(root, 'server/lib/recruiting-routes.js'), 'utf8');
  const ui = fs.readFileSync(
    path.join(root, 'client/components/vault/recruiting/RecruitingPortalSection.tsx'),
    'utf8'
  );
  assert.match(cron, /portal-targets\/sweep/);
  assert.match(ops, /portal-target-sweep/);
  assert.match(routes, /portal-targets\/sweep/);
  assert.match(ui, /GatorVault call/);
});

test('fan prep still does not ship research namedCandidates', () => {
  const prep = getFanPortalPrep(new Date('2026-11-25T18:00:00Z'));
  assert.equal(prep.fanShip, false);
  assert.equal('namedCandidates' in prep, false);
  for (const room of prep.rooms) {
    assert.ok(Array.isArray(room.scanTargets));
    assert.equal(room.scanTargets.length, 0);
  }
});

test('hunt board keeps at most one close-frame exception', () => {
  const rows = [
    { name: 'Range One', slug: 'range-one', gvps: 89, conferenceTier: 'p4', ht: '6\'2"', wt: 210, room: 'S', roomTier: 'must-add' },
    { name: 'Range Two', slug: 'range-two', gvps: 88, conferenceTier: 'p4', ht: '6\'1"', wt: 205, room: 'S', roomTier: 'must-add' },
    { name: 'Range Three', slug: 'range-three', gvps: 87, conferenceTier: 'p4', ht: '6\'2"', wt: 215, room: 'S', roomTier: 'must-add' },
    {
      name: 'Close Frame Ace',
      slug: 'close-frame-ace',
      gvps: 86,
      conferenceTier: 'p4',
      ht: '5\'11"',
      wt: 205,
      starts: 12,
      room: 'S',
      roomTier: 'must-add',
    },
    {
      name: 'Close Frame Two',
      slug: 'close-frame-two',
      gvps: 85.5,
      conferenceTier: 'p4',
      ht: '5\'11"',
      wt: 208,
      starts: 12,
      room: 'S',
      roomTier: 'must-add',
    },
    { name: 'Range Four', slug: 'range-four', gvps: 84, conferenceTier: 'p4', ht: '6\'0"', wt: 205, room: 'S', roomTier: 'must-add' },
  ];
  const board = pickHuntBoard(rows, 5);
  const names = board.map((row) => row.slug);
  assert.equal(names.includes('close-frame-ace'), true);
  assert.equal(names.includes('close-frame-two'), false);
  assert.equal(names.includes('range-four'), true);
  assert.equal(board.length, 5);
});
