'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {
  matchStayTextToCall,
  matchDraftTextToCall,
  isStayCopy,
  isDraftCopy,
  schoolMentioned,
  listCallBoardPlayers,
  runCallStaySweep,
} = require('../../lib/portal-call-stay-sweep');
const { persistReturnedStay, persistDraftDeclare, parseTransferPortalText } = require('../../lib/portal-transfer-wire');
const { isNflBound } = require('../../lib/portal-target-finder');

const CALL = [
  {
    name: 'JC Evans',
    slug: 'jc-evans',
    room: 'QB',
    fromSchool: 'James Madison Dukes',
    gvps: 83.6,
  },
  {
    name: 'Marcus Stokes',
    slug: 'marcus-stokes',
    room: 'QB',
    fromSchool: 'Memphis Tigers',
    announcedPortal: true,
    gvps: 84.4,
  },
  {
    name: 'Mason Heintschel',
    slug: 'mason-heintschel',
    room: 'QB',
    fromSchool: 'Pittsburgh Panthers',
    gvps: 89.7,
  },
];

test('stay copy needs 2027/re-sign or a fresh stamp — old Heintschel 2026 return is not a stay', () => {
  assert.equal(isStayCopy('Evans will return to James Madison in 2027, the program announced.'), true);
  assert.equal(isStayCopy("Utah State CB D'Angelo Mayes has re-signed"), true);
  assert.equal(
    isStayCopy('Starting quarterback Mason Heintschel will return to Pitt for his sophomore season'),
    false
  );
  assert.equal(
    isStayCopy(
      "Pitt quarterback Mason Heintschel has informed his teammates that he'll return to the Panthers next year, per ESPN sources. He's recovering from an ACL tear and will miss the spring, but he's set to be Pitt's starter again in 2027."
    ),
    true
  );
  assert.equal(isStayCopy('Evans is entering the transfer portal'), false);
  assert.equal(isStayCopy('Evans will return to the transfer portal'), false);
});

test('last-name school headline matches the Call name', () => {
  const hit = matchStayTextToCall(
    'Evans will return to James Madison in 2027, the program announced.',
    CALL
  );
  assert.ok(hit);
  assert.equal(hit.player.slug, 'jc-evans');
  assert.equal(hit.how, 'last-name-school');
});

test('full-name JMU stay matches JC Evans', () => {
  const hit = matchStayTextToCall(
    'JC Evans will return to James Madison in 2027, the program announced.',
    CALL
  );
  assert.ok(hit);
  assert.equal(hit.player.slug, 'jc-evans');
});

test('wrong school does not steal Evans', () => {
  const hit = matchStayTextToCall('Evans will return to Alabama in 2027.', CALL);
  assert.equal(hit, null);
});

test('entered names are not stay-matched off last-name copy', () => {
  const hit = matchStayTextToCall('Stokes will return to Memphis in 2027.', [
    { ...CALL[1], announcedPortal: true },
  ]);
  assert.equal(hit, null);
});

test('James Madison school tokens hit JMU', () => {
  assert.equal(schoolMentioned('return to James Madison in 2027', 'James Madison Dukes'), true);
  assert.equal(schoolMentioned('JMU announced Evans will return in 2027', 'James Madison Dukes'), true);
  assert.equal(schoolMentioned('will return to Memphis in 2027', 'James Madison Dukes'), false);
});

test('Pitt / Panthers tokens hit Pittsburgh', () => {
  assert.equal(schoolMentioned("he'll return to the Panthers next year", 'Pittsburgh Panthers'), true);
  assert.equal(schoolMentioned('return to Pitt in 2027', 'Pittsburgh Panthers'), true);
  assert.equal(schoolMentioned('will return to Memphis in 2027', 'Pittsburgh Panthers'), false);
});

test('Thamel 2027 Pitt return matches Heintschel on the Call fixture', () => {
  const hit = matchStayTextToCall(
    "Pitt quarterback Mason Heintschel has informed his teammates that he'll return to the Panthers next year, per ESPN sources. He's recovering from an ACL tear and will miss the spring, but he's set to be Pitt's starter again in 2027.",
    CALL
  );
  assert.ok(hit);
  assert.equal(hit.player.slug, 'mason-heintschel');
  assert.equal(hit.how, 'full-name');
});

test('live Call board includes Stokes and drops the Pitt stay', () => {
  const names = listCallBoardPlayers().map((row) => row.slug);
  assert.ok(names.includes('marcus-stokes'));
  assert.equal(names.includes('mason-heintschel'), false);
});

test('stay sweep dry-run drops Evans from a hunt fixture without writing', () => {
  const universe = {
    rooms: [{ room: 'QB', tier: 'high', rank: 3, urn: 88 }],
    hunt: {
      QB: [
        { name: 'Mason Heintschel', slug: 'mason-heintschel', gvps: 89.7, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'2"', heightInches: 74, wt: 215, fromSchool: 'Pittsburgh Panthers', conferenceTier: 'p4' },
        { name: 'Marcus Stokes', slug: 'marcus-stokes', gvps: 84.4, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'2"', heightInches: 74, wt: 209, fromSchool: 'Memphis Tigers', announcedPortal: true },
        { name: 'JC Evans', slug: 'jc-evans', gvps: 83.6, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'4"', heightInches: 76, wt: 232, fromSchool: 'James Madison Dukes', conferenceTier: 'g5' },
        { name: 'David McComb', slug: 'david-mccomb', gvps: 82.4, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'4"', heightInches: 76, wt: 220, fromSchool: 'Miami (OH) RedHawks', conferenceTier: 'g5' },
        { name: 'Deshawn Purdie', slug: 'deshawn-purdie', gvps: 82.3, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'4"', heightInches: 76, wt: 228, fromSchool: 'Liberty Flames', conferenceTier: 'g5' },
      ],
    },
    next: { QB: [] },
    watch: {
      QB: [
        { name: 'Braden Atkinson', slug: 'braden-atkinson', gvps: 82.9, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'1"', heightInches: 73, wt: 208, fromSchool: 'Oregon State Beavers', conferenceTier: 'g5' },
      ],
    },
  };
  const report = runCallStaySweep({
    universe,
    dryRun: true,
    skipIntel: true,
    skipWireFile: true,
    posts: [
      {
        text: 'Evans will return to James Madison in 2027, the program announced.',
        url: 'https://www.rotowire.com/cfootball/headlines/jc-evans-news-will-return-in-2027-242998',
        publishedAt: '2026-12-15',
      },
    ],
  });
  assert.equal(report.droppedCount, 1);
  assert.equal(report.dropped[0].slug, 'jc-evans');
  assert.equal(
    (universe.hunt.QB || []).some((row) => row.slug === 'jc-evans'),
    true
  );
});

test('persistReturnedStay fills the Evans slot from watch', () => {
  const event = parseTransferPortalText(
    'NEWS: James Madison QB JC Evans will return to James Madison in 2027, the program announced.'
  );
  assert.equal(event.kind, 'return');
  assert.equal(event.slug, 'jc-evans');
  const universe = {
    rooms: [{ room: 'QB', tier: 'high', rank: 3, urn: 88 }],
    hunt: {
      QB: [
        { name: 'Mason Heintschel', slug: 'mason-heintschel', gvps: 89.7, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'2"', heightInches: 74, wt: 215, fromSchool: 'Pittsburgh Panthers', conferenceTier: 'p4' },
        { name: 'Marcus Stokes', slug: 'marcus-stokes', gvps: 84.4, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'2"', heightInches: 74, wt: 209, fromSchool: 'Memphis Tigers', announcedPortal: true, conferenceTier: 'g5' },
        { name: 'JC Evans', slug: 'jc-evans', gvps: 83.6, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'4"', heightInches: 76, wt: 232, fromSchool: 'James Madison Dukes', conferenceTier: 'g5' },
        { name: 'David McComb', slug: 'david-mccomb', gvps: 82.4, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'4"', heightInches: 76, wt: 220, fromSchool: 'Miami (OH) RedHawks', conferenceTier: 'g5' },
        { name: 'Deshawn Purdie', slug: 'deshawn-purdie', gvps: 82.3, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'4"', heightInches: 76, wt: 228, fromSchool: 'Liberty Flames', conferenceTier: 'g5' },
      ],
    },
    next: { QB: [] },
    watch: {
      QB: [
        { name: 'Luke Kromenhoek', slug: 'luke-kromenhoek', gvps: 82.9, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'1"', heightInches: 73, wt: 208, fromSchool: 'Florida State Seminoles', conferenceTier: 'p4' },
      ],
    },
  };
  const result = persistReturnedStay(event, { universe, dryRun: true });
  assert.equal(result.dropped, true);
  const slugs = (universe.hunt.QB || []).map((row) => row.slug);
  assert.equal(slugs.includes('jc-evans'), false);
  assert.ok(slugs.includes('marcus-stokes'));
  assert.ok(slugs.includes('luke-kromenhoek'));
});

test('stay sweep is wired into recruiting-light, ops, and the API', () => {
  const root = path.join(__dirname, '..', '..', '..');
  const cron = fs.readFileSync(path.join(root, 'server/scripts/render-recruiting-light-cron.js'), 'utf8');
  const ops = fs.readFileSync(path.join(root, 'server/lib/ops-jobs.js'), 'utf8');
  const routes = fs.readFileSync(path.join(root, 'server/lib/recruiting-routes.js'), 'utf8');
  const sweep = fs.readFileSync(path.join(root, 'server/lib/portal-target-sweep.js'), 'utf8');
  assert.match(cron, /portal-targets\/sweep/);
  assert.match(ops, /Call stay-back check/);
  assert.match(routes, /portal-stay\/last-report/);
  assert.match(sweep, /runCallStaySweep/);
});

test('temp returns file records Evans without touching the live stay list', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gv-stay-'));
  const returnsFile = path.join(dir, 'returning-stays.json');
  fs.writeFileSync(returnsFile, `${JSON.stringify({ players: [] }, null, 2)}\n`);
  const event = parseTransferPortalText(
    'NEWS: James Madison QB JC Evans will return to James Madison in 2027'
  );
  const universe = {
    rooms: [{ room: 'QB', tier: 'high' }],
    hunt: {
      QB: [{ name: 'JC Evans', slug: 'jc-evans', gvps: 83.6, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'4"', heightInches: 76, wt: 232, fromSchool: 'James Madison Dukes', conferenceTier: 'g5' }],
    },
    next: { QB: [] },
    watch: { QB: [] },
  };
  persistReturnedStay(event, {
    universe,
    dryRun: false,
    returnsFile,
    universeFile: path.join(dir, 'universe.json'),
    skipStamp: true,
    skipProfile: true,
    skipReport: true,
  });
  const stays = JSON.parse(fs.readFileSync(returnsFile, 'utf8'));
  assert.equal(stays.players.some((row) => row.slug === 'jc-evans'), true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('official NFL draft declare copy is a drop — weighing is not', () => {
  assert.equal(
    isDraftCopy("Illinois WR Collin Dixon has officially announced that he's going to the NFL draft"),
    true
  );
  assert.equal(isDraftCopy('Eli Finley is declaring for the NFL draft, Thamel reports'), true);
  assert.equal(isDraftCopy('Collin Dixon is weighing the NFL draft'), false);
  assert.equal(isDraftCopy('Shipp could declare for the NFL draft'), false);
});

test('Dixon draft wire parse drops him off the WR Call', () => {
  const event = parseTransferPortalText(
    "Illinois WR Collin Dixon has officially announced that he's going to the NFL draft"
  );
  assert.equal(event.kind, 'draft');
  assert.equal(event.slug, 'collin-dixon');
  assert.equal(event.room, 'WR');
  const universe = {
    rooms: [{ room: 'WR', tier: 'watch', rank: 8, urn: 70 }],
    hunt: {
      WR: [
        { name: 'Rasean Jones', slug: 'rasean-jones', gvps: 83, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'1"', wt: 200, fromSchool: 'Boise State Broncos', conferenceTier: 'g5' },
        { name: 'Justin Stevenson', slug: 'justin-stevenson', gvps: 79.4, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'2"', heightInches: 74, wt: 195, yearsLeft: 1, fromSchool: 'North Texas Mean Green', conferenceTier: 'g5', announcedPortal: true },
        { name: 'Collin Dixon', slug: 'collin-dixon', gvps: 79.1, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'3"', wt: 205, fromSchool: 'Illinois Fighting Illini', conferenceTier: 'p4' },
        { name: 'Caleb Hawkins', slug: 'caleb-hawkins', gvps: 78.8, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'2"', wt: 200, fromSchool: 'North Texas Mean Green', conferenceTier: 'g5' },
      ],
    },
    next: { WR: [] },
    watch: {
      WR: [
        { name: 'Chase Sowell', slug: 'chase-sowell', gvps: 78.2, huntEligible: true, hasPpg: true, frameOk: true, ht: '6\'3"', wt: 205, fromSchool: 'Iowa State Cyclones', conferenceTier: 'p4' },
      ],
    },
  };
  const result = persistDraftDeclare(event, { universe, dryRun: true });
  assert.equal(result.dropped, true);
  const slugs = (universe.hunt.WR || []).map((row) => row.slug);
  assert.equal(slugs.includes('collin-dixon'), false);
  assert.equal(slugs[0], 'rasean-jones');
  assert.ok(slugs.includes('justin-stevenson'));
  assert.ok(slugs.includes('chase-sowell'));
});

test('Dixon last-name draft headline matches the Call name', () => {
  const hit = matchDraftTextToCall(
    'Dixon declares for the 2027 NFL Draft after an All-Big Ten season at Illinois.',
    [
      { name: 'Collin Dixon', slug: 'collin-dixon', room: 'WR', fromSchool: 'Illinois' },
      { name: 'Rasean Jones', slug: 'rasean-jones', room: 'WR', fromSchool: 'Boise State Broncos' },
    ]
  );
  assert.ok(hit);
  assert.equal(hit.player.slug, 'collin-dixon');
});

test('declared-draft file makes Dixon NFL-bound even without a Day 1-2 board', () => {
  assert.equal(isNflBound({ name: 'Collin Dixon', slug: 'collin-dixon', fromSchool: 'Illinois' }), true);
  assert.equal(isNflBound({ name: 'Eli Finley', slug: 'eli-finley', fromSchool: 'Louisiana Tech' }), true);
  assert.equal(isNflBound({ name: 'Justin Stevenson', slug: 'justin-stevenson', fromSchool: 'North Texas' }), false);
});

test('stay sweep dry-run drops Dixon on draft copy', () => {
  const universe = {
    rooms: [{ room: 'WR', tier: 'watch', rank: 8, urn: 70 }],
    hunt: {
      WR: [
        { name: 'Rasean Jones', slug: 'rasean-jones', gvps: 83, fromSchool: 'Boise State Broncos' },
        { name: 'Collin Dixon', slug: 'collin-dixon', gvps: 79.1, fromSchool: 'Illinois Fighting Illini' },
      ],
    },
    next: { WR: [] },
    watch: { WR: [] },
  };
  const report = runCallStaySweep({
    universe,
    dryRun: true,
    skipIntel: true,
    skipWireFile: true,
    posts: [
      {
        text: "Illinois WR Collin Dixon has officially announced that he's going to the NFL draft",
        url: 'https://dailyillini.com/sports-stories/mens-sports/football/2026/12/10/dixon-for-nfl/',
        publishedAt: '2026-12-10',
      },
    ],
  });
  assert.equal(report.dropped.some((row) => row.slug === 'collin-dixon' && row.kind === 'draft'), true);
});
