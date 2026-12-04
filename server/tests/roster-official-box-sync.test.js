const assert = require('assert');
const { applyOfficialGameLines, addStatMaps, mergeExistingForward, rebuildOfficialSeason } = require('../lib/roster-production-merge');
const { parseOfficialBoxHtml, matchRosterPlayer, indexRosterByName } = require('../lib/roster-official-box-parse');
const fs = require('fs');
const path = require('path');
const {
  weekForGame,
  completedBoxes,
  candidateGames,
  gamesNeedingOfficialBox,
  weeksStampedOnRoster,
  extractBoxScoreUrl,
  isOfficialBoxScoreUrl,
  gameDayReached,
} = require('../lib/roster-official-box-sync');

function test(name, fn) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (err) {
    console.error(`FAIL - ${name}`);
    throw err;
  }
}

const SIDEARM_FIXTURE = `
<table>
  <th><span class="s-table-header__column-label">Cmp</span></th>
  <th><span class="s-table-header__column-label">Att</span></th>
  <th><span class="s-table-header__column-label">Yds.</span></th>
  <th><span class="s-table-header__column-label">TD</span></th>
  <th><span class="s-table-header__column-label">INT</span></th>
  <tr><td>Veltkamp, Caden</td><td>34</td><td>52</td><td>276</td><td>1</td><td>2</td></tr>
  <tr><td>Philo, Aaron</td><td>16</td><td>21</td><td>275</td><td>3</td><td>1</td></tr>
</table>
<table>
  <th><span class="s-table-header__column-label">Rec.</span></th>
  <th><span class="s-table-header__column-label">Yds.</span></th>
  <th><span class="s-table-header__column-label">TD</span></th>
  <th><span class="s-table-header__column-label">Long</span></th>
  <tr><td>Wilson, Dallas</td><td>3</td><td>47</td><td>0</td><td>19</td></tr>
</table>
<table>
  <th><span class="s-table-header__column-label">Solo</span></th>
  <th><span class="s-table-header__column-label">Ast</span></th>
  <th><span class="s-table-header__column-label">Tot</span></th>
  <th><span class="s-table-header__column-label">TFL/Yds</span></th>
  <tr><td>Graham, Myles</td><td>4</td><td>6</td><td>10</td><td>0.5-1</td></tr>
  <tr><td>Flowers, J&#39;Vari</td><td>2</td><td>4</td><td>6</td><td>0.5-1</td></tr>
</table>
<table>
  <th><span class="s-table-header__column-label">Player</span></th>
  <th><span class="s-table-header__column-label">Qtr</span></th>
  <th><span class="s-table-header__column-label">Clock</span></th>
  <th><span class="s-table-header__column-label">Yds</span></th>
  <th><span class="s-table-header__column-label">Result</span></th>
  <tr><td>Durkin, Patrick</td><td>1</td><td>02:06</td><td>53</td><td>GOOD</td></tr>
</table>
<table>
  <th><span class="s-table-header__column-label">Player</span></th>
  <th><span class="s-table-header__column-label">Att</span></th>
  <th><span class="s-table-header__column-label">Made</span></th>
  <th><span class="s-table-header__column-label">Att</span></th>
  <th><span class="s-table-header__column-label">Made</span></th>
  <th><span class="s-table-header__column-label">Att</span></th>
  <th><span class="s-table-header__column-label">Made</span></th>
  <tr><td>Padron, Liam</td><td>1</td><td>1</td><td>0</td><td>0</td><td>0</td><td>0</td></tr>
  <tr><td>Durkin, Patrick</td><td>8</td><td>8</td><td>0</td><td>0</td><td>0</td><td>0</td></tr>
</table>
`;

const ROSTER = [
  { slug: 'aaron-philo', name: 'Aaron Philo', pos: 'QB' },
  { slug: 'dallas-wilson', name: 'Dallas Wilson', pos: 'WR' },
  { slug: 'myles-graham', name: 'Myles Graham', pos: 'ILB' },
  { slug: 'jvari-flowers', name: "J'Vari Flowers", pos: 'LB' },
  { slug: 'patrick-durkin', name: 'Patrick Durkin', pos: 'K' },
  { slug: 'liam-padron', name: 'Liam Padron', pos: 'K' },
];

test('name match ignores Jr/III and last-first order', () => {
  const idx = indexRosterByName([
    { slug: 'tramell-jones-jr', name: 'Tramell Jones Jr.' },
    { slug: 'vernell-brown-iii', name: 'Vernell Brown III' },
  ]);
  assert.strictEqual(matchRosterPlayer('Jones Jr., Tramell', idx).slug, 'tramell-jones-jr');
  assert.strictEqual(matchRosterPlayer('Brown III, Vernell', idx).slug, 'vernell-brown-iii');
  assert.strictEqual(matchRosterPlayer('Veltkamp, Caden', idx), null);
});

test('all-zero skill rows are not a recorded line', () => {
  const html = `
<table>
  <th><span class="s-table-header__column-label">Att</span></th>
  <th><span class="s-table-header__column-label">Net</span></th>
  <th><span class="s-table-header__column-label">TD</span></th>
  <th><span class="s-table-header__column-label">Lg</span></th>
  <tr><td>Ugorji, Emeka</td><td>0</td><td>0</td><td>0</td><td>0</td></tr>
  <tr><td>Philo, Aaron</td><td>13</td><td>32</td><td>0</td><td>24</td></tr>
</table>
<table>
  <th><span class="s-table-header__column-label">Rec.</span></th>
  <th><span class="s-table-header__column-label">Yds.</span></th>
  <th><span class="s-table-header__column-label">TD</span></th>
  <th><span class="s-table-header__column-label">Long</span></th>
  <tr><td>Chieca, Evan</td><td>0</td><td>0</td><td>0</td><td>0</td></tr>
</table>`;
  const parsed = parseOfficialBoxHtml(html, [
    { slug: 'emeka-ugorji', name: 'Emeka Ugorji' },
    { slug: 'aaron-philo', name: 'Aaron Philo' },
    { slug: 'evan-chieca', name: 'Evan Chieca' },
  ]);
  assert.strictEqual(parsed.has('emeka-ugorji'), false);
  assert.strictEqual(parsed.has('evan-chieca'), false);
  assert.strictEqual(parsed.get('aaron-philo').lines[0].stats.car, 13);
  assert.strictEqual(parsed.get('aaron-philo').lines[0].stats.yds, 32);
});

test('parseOfficialBoxHtml keeps only UF roster rows', () => {
  const parsed = parseOfficialBoxHtml(SIDEARM_FIXTURE, ROSTER);
  assert.strictEqual(parsed.has('aaron-philo'), true);
  assert.strictEqual(parsed.has('dallas-wilson'), true);
  assert.strictEqual(parsed.has('myles-graham'), true);
  assert.strictEqual([...parsed.keys()].some((s) => /veltkamp/i.test(s)), false);
  assert.strictEqual(parsed.get('aaron-philo').lines[0].stats.yds, 275);
  assert.strictEqual(parsed.get('dallas-wilson').lines[0].stats.rec, 3);
  assert.strictEqual(parsed.get('myles-graham').lines[0].stats.tot, 10);
  assert.strictEqual(parsed.get('jvari-flowers').lines[0].stats.tot, 6);
  assert.strictEqual(parsed.get('patrick-durkin').lines[0].stats.fgm, 1);
  assert.strictEqual(parsed.get('patrick-durkin').lines[0].stats.xpm, 8);
  assert.strictEqual(parsed.get('patrick-durkin').lines[0].stats.pts, 11);
  assert.strictEqual(parsed.get('patrick-durkin').lines[0].stats.lng, 53);
  assert.strictEqual(parsed.get('liam-padron').lines[0].stats.xpm, 1);
  assert.strictEqual(parsed.get('liam-padron').lines[0].stats.pts, 1);
});

test('applyOfficialGameLines is idempotent then adds week 2', () => {
  const game1 = { season: 2026, week: 1, opponent: 'Florida Atlantic', homeAway: 'home', date: '2026-09-05T23:55:00.000Z' };
  const lines = [{ category: 'receiving', stats: { rec: 3, yds: 47, td: 0, lng: 19, avg: 15.7 } }];
  const first = applyOfficialGameLines(null, game1, lines, '2026-09-12T00:00:00.000Z');
  const again = applyOfficialGameLines(first, game1, lines, '2026-09-13T00:00:00.000Z');
  assert.strictEqual(again.seasons[0].stats.rec, 3);
  assert.strictEqual(again.recentGames.length, 1);

  const week2 = applyOfficialGameLines(
    again,
    { season: 2026, week: 2, opponent: 'Campbell', homeAway: 'home', date: '2026-09-12T23:00:00.000Z' },
    [{ category: 'receiving', stats: { rec: 2, yds: 30, td: 1, lng: 18 } }],
    '2026-09-13T00:00:00.000Z'
  );
  assert.strictEqual(week2.seasons[0].stats.rec, 5);
  assert.strictEqual(week2.seasons[0].stats.yds, 77);
  assert.strictEqual(week2.seasons[0].stats.td, 1);
  assert.strictEqual(week2.recentGames.length, 2);
  assert.strictEqual(week2.recentGames[0].week, 2);
});

test('missing week-1 game row does not double-count an existing season', () => {
  const existing = {
    source: 'official',
    seasons: [{ season: 2026, team: 'Florida', category: 'rushing', stats: { car: 6, yds: 20, td: 1 } }],
    recentGames: [{ season: 2026, week: 1, category: 'passing', stats: { cmp: 16, att: 21, yds: 275 } }],
  };
  const next = applyOfficialGameLines(
    existing,
    { season: 2026, week: 1, opponent: 'Florida Atlantic', homeAway: 'home' },
    [{ category: 'rushing', stats: { car: 6, yds: 20, td: 1 } }],
    '2026-09-12T00:00:00.000Z'
  );
  assert.strictEqual(next.seasons.find((s) => s.category === 'rushing').stats.car, 6);
  assert.strictEqual(next.recentGames.filter((g) => g.category === 'rushing').length, 1);
});

test('addStatMaps keeps the long', () => {
  const out = addStatMaps({ rec: 3, yds: 47, lng: 19 }, { rec: 2, yds: 30, lng: 40 });
  assert.strictEqual(out.lng, 40);
  assert.strictEqual(out.avg, 15.4);
});

test('mergeExistingForward keeps a 2026 official game on a cfbd career', () => {
  const existing = {
    source: 'cfbd',
    seasons: [{ season: 2026, team: 'Florida', category: 'receiving', stats: { rec: 3, yds: 47 } }],
    recentGames: [{ season: 2026, week: 1, category: 'receiving', stats: { rec: 3 } }],
  };
  const cfbd = {
    source: 'cfbd',
    seasons: [{ season: 2025, team: 'Florida', category: 'receiving', stats: { rec: 12, yds: 162 } }],
    recentGames: [{ season: 2025, week: 12, category: 'receiving', stats: { rec: 1 } }],
  };
  const merged = mergeExistingForward(existing, cfbd);
  assert.strictEqual(merged.seasons[0].season, 2026);
  assert.strictEqual(merged.recentGames[0].week, 1);
});

test('schedule helpers find the FAU official box as week 1', () => {
  const board = require('../lib/schedule-board').getScheduleBoard(2026);
  const boxes = completedBoxes(board);
  assert.ok(boxes.some((g) => g.id === 'fau'));
  const fau = board.games.find((g) => g.id === 'fau');
  assert.strictEqual(weekForGame(board, fau), 1);
});

test('completed official boxes include Missouri week 5', () => {
  const board = require('../lib/schedule-board').getScheduleBoard(2026);
  const boxes = completedBoxes(board);
  const missouri = boxes.find((g) => g.id === 'missouri');
  assert.ok(missouri);
  assert.strictEqual(weekForGame(board, missouri), 5);
  assert.match(String(missouri.boxScoreUrl || ''), /missouri\/boxscore\/27907/);
});

test('ops registry includes official box sync', () => {
  const { resolveJobId, JOBS } = require('../lib/ops-jobs');
  assert.strictEqual(resolveJobId('roster-official-box-sync'), 'roster-official-box-sync');
  assert.strictEqual(resolveJobId('roster-official-box'), 'roster-official-box-sync');
  assert.ok(JOBS['roster-official-box-sync']);
});

test('extractBoxScoreUrl reads the UF football box from game-center HTML', () => {
  const html = `
    <a href="/boxscore.aspx?id=28046">other sport</a>
    <a href="/sports/football/stats/2026/florida-atlantic/boxscore/27903">Box</a>
  `;
  assert.strictEqual(
    extractBoxScoreUrl(html, 2026),
    'https://floridagators.com/sports/football/stats/2026/florida-atlantic/boxscore/27903'
  );
  assert.strictEqual(extractBoxScoreUrl('<a href="/boxscore.aspx?id=1">x</a>', 2026), null);
});

test('game-center leftovers are not treated as official boxes', () => {
  assert.equal(
    isOfficialBoxScoreUrl('https://floridagators.com/game-center/27914'),
    false
  );
  assert.equal(
    isOfficialBoxScoreUrl(
      'https://floridagators.com/sports/football/stats/2026/florida-state/boxscore/27914'
    ),
    true
  );
  assert.strictEqual(
    extractBoxScoreUrl(
      '<a href="/sports/football/stats/2026/florida-state/boxscore/27914">Boxscore</a>',
      2026
    ),
    'https://floridagators.com/sports/football/stats/2026/florida-state/boxscore/27914'
  );
});

test('game-day probe waits until kickoff day in New York', () => {
  const campbell = {
    id: 'campbell',
    date: 'September 12, 2026 · 5:30 PM ET',
    tickets: { gameCenter: 'https://floridagators.com/game-center/27904' },
  };
  assert.strictEqual(gameDayReached(campbell, new Date('2026-09-11T15:00:00.000Z')), false);
  assert.strictEqual(gameDayReached(campbell, new Date('2026-09-12T16:00:00.000Z')), true);
  assert.strictEqual(
    gameDayReached({ ...campbell, boxScoreUrl: 'https://example.com/box' }, new Date('2026-09-01T00:00:00.000Z')),
    true
  );
});

test('schedule helpers find completed official boxes as candidates', () => {
  const board = require('../lib/schedule-board').getScheduleBoard(2026);
  const boxes = completedBoxes(board);
  assert.ok(boxes.some((g) => g.id === 'fau'));
  assert.ok(boxes.some((g) => g.id === 'campbell'));
  assert.ok(boxes.some((g) => g.id === 'auburn'));
  assert.ok(boxes.some((g) => g.id === 'olemiss'));
  const candidates = candidateGames(board, new Date('2026-09-12T16:00:00.000Z'));
  assert.ok(candidates.some((g) => g.id === 'fau'));
  assert.ok(candidates.some((g) => g.id === 'campbell'));
  // A posted box / final score is always a candidate, even on a frozen earlier date.
  assert.ok(candidates.some((g) => g.id === 'auburn'));
  assert.ok(candidates.some((g) => g.id === 'olemiss'));
  // Posted box / final is always a candidate, even on a frozen earlier date.
  assert.ok(candidates.some((g) => g.id === 'missouri'));
});

test('Campbell Week 2 official box is on Philo / Baugh / Wilson', () => {
  const roster = require('../data/roster/players.json');
  const bySlug = new Map(roster.map((p) => [p.slug, p]));
  const week2 = (slug, category) =>
    (bySlug.get(slug)?.productionStats?.recentGames || []).find(
      (g) => g.week === 2 && g.opponent === 'Campbell' && g.category === category
    );
  assert.equal(week2('aaron-philo', 'passing')?.stats?.yds, 242);
  assert.equal(week2('aaron-philo', 'passing')?.stats?.td, 2);
  assert.equal(week2('jadan-baugh', 'rushing')?.stats?.yds, 136);
  assert.equal(week2('jadan-baugh', 'rushing')?.stats?.td, 2);
  assert.equal(week2('dallas-wilson', 'receiving')?.stats?.yds, 104);
});

test('Auburn Week 3 and Ole Miss Week 4 official boxes are on Philo / Baugh / Wilson', () => {
  const roster = require('../data/roster/players.json');
  const bySlug = new Map(roster.map((p) => [p.slug, p]));
  const game = (slug, week, opponent, category) =>
    (bySlug.get(slug)?.productionStats?.recentGames || []).find(
      (g) => g.week === week && g.opponent === opponent && g.category === category
    );
  const season = (slug, category) =>
    (bySlug.get(slug)?.productionStats?.seasons || []).find(
      (s) => s.season === 2026 && s.category === category
    );

  assert.equal(game('aaron-philo', 3, 'Auburn', 'passing')?.stats?.yds, 204);
  assert.equal(game('aaron-philo', 3, 'Auburn', 'passing')?.stats?.cmp, 15);
  assert.equal(game('aaron-philo', 3, 'Auburn', 'passing')?.stats?.att, 22);
  assert.equal(game('aaron-philo', 3, 'Auburn', 'passing')?.stats?.td, 1);
  assert.equal(game('aaron-philo', 3, 'Auburn', 'passing')?.stats?.int, 1);
  assert.equal(game('aaron-philo', 4, 'Ole Miss', 'passing')?.stats?.yds, 196);
  assert.equal(game('aaron-philo', 4, 'Ole Miss', 'passing')?.stats?.cmp, 16);
  assert.equal(game('aaron-philo', 4, 'Ole Miss', 'passing')?.stats?.att, 23);
  assert.equal(game('aaron-philo', 4, 'Ole Miss', 'passing')?.stats?.td, 1);
  assert.equal(game('aaron-philo', 4, 'Ole Miss', 'passing')?.stats?.int, 0);
  assert.equal(game('aaron-philo', 5, 'Missouri', 'passing')?.stats?.yds, 197);
  assert.equal(game('aaron-philo', 5, 'Missouri', 'passing')?.stats?.cmp, 21);
  assert.equal(game('aaron-philo', 5, 'Missouri', 'passing')?.stats?.att, 34);
  assert.equal(game('aaron-philo', 5, 'Missouri', 'passing')?.stats?.td, 1);
  assert.equal(game('aaron-philo', 6, 'South Carolina', 'passing')?.stats?.cmp, 21);
  assert.equal(game('aaron-philo', 6, 'South Carolina', 'passing')?.stats?.att, 28);
  assert.equal(game('aaron-philo', 6, 'South Carolina', 'passing')?.stats?.yds, 227);
  assert.equal(game('aaron-philo', 6, 'South Carolina', 'passing')?.stats?.td, 1);
  assert.equal(game('aaron-philo', 6, 'South Carolina', 'passing')?.stats?.int, 1);
  assert.equal(game('aaron-philo', 6, 'South Carolina', 'rushing')?.stats?.car, 13);
  assert.equal(game('aaron-philo', 6, 'South Carolina', 'rushing')?.stats?.yds, 32);
  assert.equal(game('aaron-philo', 8, 'Georgia', 'passing')?.stats?.cmp, 5);
  assert.equal(game('aaron-philo', 8, 'Georgia', 'passing')?.stats?.att, 7);
  assert.equal(game('aaron-philo', 8, 'Georgia', 'passing')?.stats?.yds, 26);
  assert.equal(game('aaron-philo', 8, 'Georgia', 'passing')?.stats?.int, 2);
  assert.equal(game('aaron-philo', 10, 'Kentucky', 'passing')?.stats?.cmp, 16);
  assert.equal(game('aaron-philo', 10, 'Kentucky', 'passing')?.stats?.att, 24);
  assert.equal(game('aaron-philo', 10, 'Kentucky', 'passing')?.stats?.yds, 119);
  assert.equal(game('aaron-philo', 11, 'Vanderbilt', 'passing')?.stats?.cmp, 20);
  assert.equal(game('aaron-philo', 11, 'Vanderbilt', 'passing')?.stats?.att, 26);
  assert.equal(game('aaron-philo', 11, 'Vanderbilt', 'passing')?.stats?.yds, 241);
  assert.equal(game('aaron-philo', 12, 'Florida St.', 'passing')?.stats?.cmp, 9);
  assert.equal(game('aaron-philo', 12, 'Florida St.', 'passing')?.stats?.att, 12);
  assert.equal(game('aaron-philo', 12, 'Florida St.', 'passing')?.stats?.yds, 127);
  assert.deepEqual(season('aaron-philo', 'passing')?.stats, {
    cmp: 155,
    att: 218,
    yds: 1854,
    td: 9,
    int: 5,
    lng: 65,
    avg: 8.5,
  });

  assert.equal(game('jadan-baugh', 3, 'Auburn', 'rushing')?.stats?.yds, 162);
  assert.equal(game('jadan-baugh', 3, 'Auburn', 'rushing')?.stats?.td, 3);
  assert.equal(game('jadan-baugh', 4, 'Ole Miss', 'rushing')?.stats?.yds, 142);
  assert.equal(game('jadan-baugh', 4, 'Ole Miss', 'rushing')?.stats?.td, 3);
  assert.equal(game('jadan-baugh', 5, 'Missouri', 'rushing')?.stats?.yds, 13);
  assert.equal(game('jadan-baugh', 5, 'Missouri', 'rushing')?.stats?.car, 12);
  assert.equal(game('jadan-baugh', 6, 'South Carolina', 'rushing')?.stats?.car, 15);
  assert.equal(game('jadan-baugh', 6, 'South Carolina', 'rushing')?.stats?.yds, 59);
  assert.equal(game('jadan-baugh', 6, 'South Carolina', 'rushing')?.stats?.td, 1);
  assert.equal(game('jadan-baugh', 6, 'South Carolina', 'receiving')?.stats?.rec, 2);
  assert.equal(game('jadan-baugh', 6, 'South Carolina', 'receiving')?.stats?.yds, 11);
  assert.equal(game('jadan-baugh', 7, 'Texas', 'rushing')?.stats?.car, 25);
  assert.equal(game('jadan-baugh', 7, 'Texas', 'rushing')?.stats?.yds, 91);
  assert.equal(game('jadan-baugh', 7, 'Texas', 'rushing')?.stats?.td, 1);
  assert.equal(game('jadan-baugh', 8, 'Georgia', 'rushing')?.stats?.yds, 38);
  assert.equal(game('jadan-baugh', 9, 'Oklahoma', 'rushing')?.stats?.car, 8);
  assert.equal(game('jadan-baugh', 9, 'Oklahoma', 'rushing')?.stats?.yds, 35);
  assert.equal(game('jadan-baugh', 9, 'Oklahoma', 'rushing')?.stats?.td, 1);
  assert.equal(game('jadan-baugh', 10, 'Kentucky', 'rushing')?.stats?.car, 18);
  assert.equal(game('jadan-baugh', 10, 'Kentucky', 'rushing')?.stats?.yds, 69);
  assert.equal(game('jadan-baugh', 10, 'Kentucky', 'rushing')?.stats?.td, 1);
  assert.equal(game('jadan-baugh', 11, 'Vanderbilt', 'rushing')?.stats?.car, 19);
  assert.equal(game('jadan-baugh', 11, 'Vanderbilt', 'rushing')?.stats?.yds, 75);
  assert.equal(game('jadan-baugh', 11, 'Vanderbilt', 'rushing')?.stats?.td, 1);
  assert.equal(game('jadan-baugh', 12, 'Florida St.', 'rushing')?.stats?.car, 19);
  assert.equal(game('jadan-baugh', 12, 'Florida St.', 'rushing')?.stats?.yds, 77);
  assert.equal(game('jadan-baugh', 12, 'Florida St.', 'rushing')?.stats?.td, 1);
  assert.equal(season('jadan-baugh', 'rushing')?.stats?.car, 216);
  assert.equal(season('jadan-baugh', 'rushing')?.stats?.yds, 1057);
  assert.equal(season('jadan-baugh', 'rushing')?.stats?.td, 17);

  assert.equal(game('dallas-wilson', 3, 'Auburn', 'receiving')?.stats?.yds, 74);
  assert.equal(game('dallas-wilson', 3, 'Auburn', 'receiving')?.stats?.td, 1);
  assert.equal(game('dallas-wilson', 4, 'Ole Miss', 'receiving')?.stats?.yds, 11);
  assert.equal(game('dallas-wilson', 5, 'Missouri', 'receiving')?.stats?.yds, 66);
  assert.equal(game('dallas-wilson', 5, 'Missouri', 'receiving')?.stats?.td, 1);
  assert.equal(game('dallas-wilson', 6, 'South Carolina', 'receiving')?.stats?.rec, 8);
  assert.equal(game('dallas-wilson', 6, 'South Carolina', 'receiving')?.stats?.yds, 74);
  assert.equal(game('dallas-wilson', 6, 'South Carolina', 'receiving')?.stats?.td, 0);
  assert.equal(game('dallas-wilson', 7, 'Texas', 'receiving')?.stats?.rec, 3);
  assert.equal(game('dallas-wilson', 7, 'Texas', 'receiving')?.stats?.yds, 27);
  assert.equal(game('dallas-wilson', 8, 'Georgia', 'receiving')?.stats?.yds, 14);
  assert.equal(game('dallas-wilson', 9, 'Oklahoma', 'receiving')?.stats?.rec, 4);
  assert.equal(game('dallas-wilson', 9, 'Oklahoma', 'receiving')?.stats?.yds, 48);
  assert.equal(game('dallas-wilson', 10, 'Kentucky', 'receiving')?.stats?.rec, 3);
  assert.equal(game('dallas-wilson', 10, 'Kentucky', 'receiving')?.stats?.yds, 18);
  assert.equal(game('dallas-wilson', 11, 'Vanderbilt', 'receiving')?.stats?.rec, 3);
  assert.equal(game('dallas-wilson', 11, 'Vanderbilt', 'receiving')?.stats?.yds, 34);
  assert.equal(game('dallas-wilson', 12, 'Florida St.', 'receiving')?.stats?.rec, 3);
  assert.equal(game('dallas-wilson', 12, 'Florida St.', 'receiving')?.stats?.yds, 11);
  assert.equal(season('dallas-wilson', 'receiving')?.stats?.rec, 44);
  assert.equal(season('dallas-wilson', 'receiving')?.stats?.yds, 528);
  assert.equal(season('dallas-wilson', 'receiving')?.stats?.td, 3);
});

test('every 2026 official week is on Brown / Graham after the full-box rebuild', () => {
  const roster = require('../data/roster/players.json');
  const bySlug = new Map(roster.map((p) => [p.slug, p]));
  const game = (slug, week, opponent, category) =>
    (bySlug.get(slug)?.productionStats?.recentGames || []).find(
      (g) => g.week === week && g.opponent === opponent && g.category === category
    );
  const season = (slug, category) =>
    (bySlug.get(slug)?.productionStats?.seasons || []).find(
      (s) => s.season === 2026 && s.category === category
    );

  assert.equal(game('vernell-brown-iii', 4, 'Ole Miss', 'receiving')?.stats?.rec, 3);
  assert.equal(game('vernell-brown-iii', 4, 'Ole Miss', 'receiving')?.stats?.yds, 25);
  assert.equal(game('vernell-brown-iii', 4, 'Ole Miss', 'rushing')?.stats?.yds, 6);
  assert.equal(season('vernell-brown-iii', 'receiving')?.stats?.rec, 17);
  assert.equal(season('vernell-brown-iii', 'receiving')?.stats?.yds, 271);
  assert.equal(season('vernell-brown-iii', 'rushing')?.stats?.car, 3);
  assert.equal(season('vernell-brown-iii', 'rushing')?.stats?.yds, 16);

  assert.equal(game('myles-graham', 2, 'Campbell', 'defense')?.stats?.tot, 6);
  assert.equal(game('myles-graham', 2, 'Campbell', 'defense')?.stats?.solo, 4);
  assert.equal(game('myles-graham', 5, 'Missouri', 'defense')?.stats?.tot, 5);
  assert.equal(game('myles-graham', 5, 'Missouri', 'defense')?.stats?.solo, 1);
  assert.equal(game('myles-graham', 6, 'South Carolina', 'defense')?.stats?.tot, 8);
  assert.equal(game('myles-graham', 6, 'South Carolina', 'defense')?.stats?.solo, 3);
  assert.equal(game('myles-graham', 6, 'South Carolina', 'defense')?.stats?.sack, 2);
  assert.equal(game('jayden-woods', 6, 'South Carolina', 'defense')?.stats?.tot, 3);
  assert.equal(game('jayden-woods', 6, 'South Carolina', 'defense')?.stats?.sack, 0.5);
  assert.equal(game('myles-graham', 7, 'Texas', 'defense')?.stats?.tot, 7);
  assert.equal(game('myles-graham', 8, 'Georgia', 'defense')?.stats?.tot, 7);
  assert.equal(game('myles-graham', 9, 'Oklahoma', 'defense')?.stats?.tot, 15);
  assert.equal(game('myles-graham', 9, 'Oklahoma', 'defense')?.stats?.solo, 10);
  assert.equal(game('myles-graham', 10, 'Kentucky', 'defense')?.stats?.tot, 6);
  assert.equal(game('myles-graham', 11, 'Vanderbilt', 'defense')?.stats?.tot, 10);
  assert.equal(game('myles-graham', 12, 'Florida St.', 'defense')?.stats?.tot, 12);
  assert.equal(season('myles-graham', 'defense')?.stats?.tot, 98);
  assert.equal(season('myles-graham', 'defense')?.stats?.solo, 51);
  assert.equal(game('drake-stubbs', 2, 'Campbell', 'defense')?.stats?.tot, 2);
});

test('official replace corrects a stale week and keeps later weeks', () => {
  const stale = applyOfficialGameLines(
    null,
    { season: 2026, week: 2, opponent: 'Campbell', homeAway: 'home' },
    [{ category: 'defense', stats: { solo: 5, ast: 2, tot: 7, tfl: 1, ff: 1 } }],
    '2026-09-13T00:00:00.000Z'
  );
  const fixed = applyOfficialGameLines(
    stale,
    { season: 2026, week: 2, opponent: 'Campbell', homeAway: 'home' },
    [{ category: 'defense', stats: { solo: 4, ast: 2, tot: 6 } }],
    '2026-10-01T00:00:00.000Z'
  );
  assert.equal(fixed.recentGames[0].stats.solo, 4);
  assert.equal(fixed.seasons[0].stats.tot, 6);
  assert.equal(fixed.seasons[0].stats.ff, undefined);
});

test('rebuild keeps every official week for a multi-category player', () => {
  const rebuilt = rebuildOfficialSeason(
    {
      source: 'cfbd',
      seasons: [{ season: 2025, team: 'Florida', category: 'receiving', stats: { rec: 40, yds: 524 } }],
      recentGames: [{ season: 2025, week: 12, category: 'receiving', stats: { rec: 2 } }],
    },
    2026,
    [
      {
        game: { season: 2026, week: 1, opponent: 'Florida Atlantic', homeAway: 'home' },
        lines: [
          { category: 'receiving', stats: { rec: 6, yds: 117, td: 1 } },
          { category: 'rushing', stats: { car: 1, yds: 14 } },
        ],
      },
      {
        game: { season: 2026, week: 2, opponent: 'Campbell', homeAway: 'home' },
        lines: [
          { category: 'receiving', stats: { rec: 3, yds: 43, td: 1 } },
          { category: 'returning', stats: { pr: 4, prYds: 173 } },
        ],
      },
      {
        game: { season: 2026, week: 3, opponent: 'Auburn', homeAway: 'away' },
        lines: [
          { category: 'receiving', stats: { rec: 5, yds: 86 } },
          { category: 'rushing', stats: { car: 1, yds: -4 } },
          { category: 'returning', stats: { pr: 1, prYds: 16 } },
        ],
      },
      {
        game: { season: 2026, week: 4, opponent: 'Ole Miss', homeAway: 'home' },
        lines: [
          { category: 'receiving', stats: { rec: 3, yds: 25 } },
          { category: 'rushing', stats: { car: 1, yds: 6 } },
        ],
      },
    ],
    '2026-10-01T00:00:00.000Z'
  );
  const rec = rebuilt.seasons.find((s) => s.season === 2026 && s.category === 'receiving');
  assert.equal(rec.stats.rec, 17);
  assert.equal(rec.stats.yds, 271);
  assert.ok(rebuilt.seasons.some((s) => s.season === 2025 && s.category === 'receiving'));
  const weeks = new Set(rebuilt.recentGames.filter((g) => g.season === 2026).map((g) => g.week));
  assert.deepEqual([...weeks].sort(), [1, 2, 3, 4]);
  assert.ok(
    rebuilt.recentGames.some((g) => g.week === 4 && g.category === 'receiving' && g.stats.yds === 25)
  );
});

test('durable production overlay wins when it has a newer week', () => {
  const { preferProduction } = require('../lib/roster-store');
  const git = {
    source: 'official',
    syncedAt: '2026-10-01T00:00:00.000Z',
    recentGames: [{ season: 2026, week: 4, opponent: 'Ole Miss', stats: { yds: 25 } }],
  };
  const overlay = {
    source: 'official',
    syncedAt: '2026-10-08T13:37:42.000Z',
    recentGames: [
      { season: 2026, week: 5, opponent: 'Missouri', stats: { yds: 13 } },
      { season: 2026, week: 4, opponent: 'Ole Miss', stats: { yds: 25 } },
    ],
  };
  const picked = preferProduction(git, overlay);
  assert.strictEqual(picked.recentGames[0].opponent, 'Missouri');
  assert.strictEqual(picked.recentGames[0].week, 5);
});

test('a later git week wins over a newer timestamp on an older week', () => {
  const { preferProduction } = require('../lib/roster-store');
  const git = {
    source: 'official',
    syncedAt: '2026-10-13T15:00:00.000Z',
    recentGames: [{ season: 2026, week: 6, opponent: 'South Carolina', stats: { yds: 227 } }],
  };
  const overlay = {
    source: 'official',
    syncedAt: '2026-10-13T18:00:00.000Z',
    recentGames: [{ season: 2026, week: 5, opponent: 'Missouri', stats: { yds: 197 } }],
  };
  const picked = preferProduction(git, overlay);
  assert.strictEqual(picked.recentGames[0].opponent, 'South Carolina');
  assert.strictEqual(picked.recentGames[0].week, 6);
});

test('South Carolina is a completed official box in week 6', () => {
  const board = require('../lib/schedule-board').getScheduleBoard(2026);
  const scar = completedBoxes(board).find((g) => g.id === 'scar');
  assert.ok(scar);
  assert.strictEqual(weekForGame(board, scar), 6);
  assert.match(String(scar.boxScoreUrl || ''), /south-carolina\/boxscore\/27908/);
});

test('Kentucky, Vanderbilt, and FSU are completed official boxes through week 12', () => {
  const board = require('../lib/schedule-board').getScheduleBoard(2026);
  const boxes = completedBoxes(board);
  const kentucky = boxes.find((g) => g.id === 'kentucky');
  const vandy = boxes.find((g) => g.id === 'vandy');
  const fsu = boxes.find((g) => g.id === 'fsu');
  assert.ok(kentucky);
  assert.ok(vandy);
  assert.ok(fsu);
  assert.strictEqual(weekForGame(board, kentucky), 10);
  assert.strictEqual(weekForGame(board, vandy), 11);
  assert.strictEqual(weekForGame(board, fsu), 12);
  assert.match(String(kentucky.boxScoreUrl || ''), /kentucky\/boxscore\/27912/);
  assert.match(String(vandy.boxScoreUrl || ''), /vanderbilt\/boxscore\/27913/);
  assert.match(String(fsu.boxScoreUrl || ''), /florida-state\/boxscore\/27914/);
  assert.equal(isOfficialBoxScoreUrl(vandy.boxScoreUrl), true);
  assert.equal(isOfficialBoxScoreUrl(fsu.boxScoreUrl), true);
});

test('automatic sync fetches a missing week and still rechecks the latest final', () => {
  const board = {
    season: 2026,
    games: [
      {
        id: 'fau',
        kind: 'game',
        finalUF: 66,
        finalOpp: 7,
        boxScoreUrl: 'https://example.com/fau',
        date: 'September 5, 2026 · 12:00 PM ET',
        tickets: { gameCenter: 'https://floridagators.com/game-center/1' },
      },
      {
        id: 'scar',
        kind: 'game',
        finalUF: 19,
        finalOpp: 38,
        boxScoreUrl: 'https://example.com/scar',
        date: 'October 10, 2026 · 12:45 PM ET',
        tickets: { gameCenter: 'https://floridagators.com/game-center/2' },
      },
    ],
  };
  const now = new Date('2026-10-13T16:00:00.000Z');
  const missing = gamesNeedingOfficialBox(
    board,
    [{ productionStats: { recentGames: [{ season: 2026, week: 1, category: 'passing' }] } }],
    { now }
  );
  assert.deepEqual(missing.map((g) => g.id), ['scar']);

  const stamped = gamesNeedingOfficialBox(
    board,
    [
      {
        productionStats: {
          recentGames: [
            { season: 2026, week: 1, category: 'passing' },
            { season: 2026, week: 2, category: 'passing' },
          ],
        },
      },
    ],
    { now }
  );
  assert.deepEqual(stamped.map((g) => g.id), ['scar']);

  const forced = gamesNeedingOfficialBox(board, [], { gameId: 'fau', now });
  assert.deepEqual(forced.map((g) => g.id), ['fau']);
});

test('after FSU is stamped the automatic sync rechecks that latest final', () => {
  const board = require('../lib/schedule-board').getScheduleBoard(2026);
  const roster = require('../data/roster/players.json');
  const stamped = weeksStampedOnRoster(roster, 2026);
  const need = gamesNeedingOfficialBox(board, roster, { now: new Date('2026-12-04T18:00:00.000Z') });
  const ids = need.map((g) => g.id);
  if (!stamped.has(10)) assert.ok(ids.includes('kentucky'));
  if (!stamped.has(11)) assert.ok(ids.includes('vandy'));
  if (!stamped.has(12)) assert.ok(ids.includes('fsu'));
  assert.equal(ids[ids.length - 1], 'fsu');
});

test('platform-ops cron runs the official box sync first', () => {
  const yaml = fs.readFileSync(path.join(__dirname, '../../render.yaml'), 'utf8');
  const ensure = fs.readFileSync(path.join(__dirname, '../scripts/ensure-live-intel-cron.js'), 'utf8');
  const jobs = 'roster-official-box-sync,portal-ingest,depth-chart-refresh,game-zone-refresh,nil-refresh';
  assert.ok(yaml.includes(`value: ${jobs}`));
  assert.ok(ensure.includes(jobs));
});

console.log('all official box roster stats tests passed');
