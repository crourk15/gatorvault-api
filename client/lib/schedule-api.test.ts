import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { __scheduleApiTest, fallbackScheduleGames, peekScheduleBoard } from './schedule-api';
import { SCHEDULE_GAMES } from './schedule-data';

const { normalizeGames, mergeUniform } = __scheduleApiTest;

describe('schedule-api uniforms', () => {
  it('seed includes FAU helmet/jersey/pants for Game Week cold paint', () => {
    const fau = SCHEDULE_GAMES.find((g) => g.id === 'fau');
    assert.equal(fau?.uniform?.helmet, 'Orange');
    assert.equal(fau?.uniform?.jersey, 'Blue');
    assert.equal(fau?.uniform?.pants, 'White');
    assert.ok((fallbackScheduleGames().filter((g) => g.uniform).length || 0) >= 12);
  });

  it('normalizeGames keeps live uniform when present', () => {
    const live = normalizeGames([
      {
        id: 'fau',
        label: 'Sep 5 vs FAU',
        opp: 'FAU Owls',
        date: 'September 5, 2026 · 7:45 PM ET',
        venue: 'Ben Hill Griffin Stadium, Gainesville FL',
        ufPct: 94,
        keys: [],
        swing: [],
        film: '',
        pred: '',
        predUF: 38,
        predOpp: 10,
        uniform: {
          helmet: 'Blue',
          jersey: 'Blue',
          pants: 'Blue',
          label: 'All-Blue',
        },
      },
    ]);
    assert.equal(live[0]?.uniform?.label, 'All-Blue');
    assert.equal(live[0]?.uniform?.helmet, 'Blue');
  });

  it('normalizeGames backfills seed uniform when live row omits it', () => {
    const live = normalizeGames([
      {
        id: 'fau',
        label: 'Sep 5 vs FAU',
        opp: 'FAU Owls',
        date: 'September 5, 2026 · 7:45 PM ET',
        venue: 'Ben Hill Griffin Stadium, Gainesville FL',
        ufPct: 94,
        keys: [],
        swing: [],
        film: '',
        pred: '',
        predUF: 38,
        predOpp: 10,
      },
    ]);
    assert.equal(live[0]?.uniform?.label, 'Orange / Blue / White');
    assert.equal(live[0]?.uniform?.helmet, 'Orange');
  });

  it('normalizeGames keeps live final and box when present', () => {
    const live = normalizeGames([
      {
        id: 'fau',
        label: 'Sep 5 vs FAU',
        opp: 'FAU Owls',
        date: 'September 5, 2026 · 7:45 PM ET',
        venue: 'Ben Hill Griffin Stadium, Gainesville FL',
        ufPct: 94,
        keys: [],
        swing: [],
        film: '',
        pred: '',
        predUF: 38,
        predOpp: 10,
        finalUF: 66,
        finalOpp: 21,
        finalSource: 'official',
        boxScoreUrl: 'https://floridagators.com/sports/football/stats/2026/florida-atlantic/boxscore/27903',
      },
    ]);
    assert.equal(live[0]?.finalUF, 66);
    assert.equal(live[0]?.finalOpp, 21);
    assert.equal(live[0]?.finalSource, 'official');
    assert.match(String(live[0]?.boxScoreUrl), /boxscore\/27903/);
  });

  it('normalizeGames backfills seed final and box when live row omits them', () => {
    const live = normalizeGames([
      {
        id: 'fau',
        label: 'Sep 5 vs FAU',
        opp: 'FAU Owls',
        date: 'September 5, 2026 · 7:45 PM ET',
        venue: 'Ben Hill Griffin Stadium, Gainesville FL',
        ufPct: 94,
        keys: [],
        swing: [],
        film: '',
        pred: '',
        predUF: 38,
        predOpp: 10,
      },
    ]);
    assert.equal(live[0]?.finalUF, 66);
    assert.equal(live[0]?.finalOpp, 21);
    assert.equal(live[0]?.finalSource, 'official');
    assert.match(String(live[0]?.boxScoreUrl), /boxscore\/27903/);
  });

  it('normalizeGames does not refill desk scout from seed when API sends empty arrays', () => {
    const seed = SCHEDULE_GAMES.find((g) => g.id === 'campbell');
    assert.ok(seed?.offenseScout?.some((n) => /Film-confirmed/i.test(n)));
    const live = normalizeGames([
      {
        id: 'campbell',
        label: 'Sep 12 vs Campbell',
        opp: 'Campbell Fighting Camels',
        date: 'September 12, 2026 · 7:00 PM ET',
        venue: 'Ben Hill Griffin Stadium, Gainesville FL',
        ufPct: 90,
        keys: [],
        swing: [],
        film: 'What the tape shows vs Campbell.',
        pred: '',
        predUF: 45,
        predOpp: 10,
        offenseScout: [],
        defenseScout: [],
      },
    ]);
    assert.deepEqual(live[0]?.offenseScout, []);
    assert.deepEqual(live[0]?.defenseScout, []);
    assert.equal(live[0]?.scoutingReport, undefined);
  });

  it('normalizeGames does not refill desk scout when API omits the fields', () => {
    const live = normalizeGames([
      {
        id: 'campbell',
        label: 'Sep 12 vs Campbell',
        opp: 'Campbell Fighting Camels',
        date: 'September 12, 2026 · 7:00 PM ET',
        venue: 'Ben Hill Griffin Stadium, Gainesville FL',
        ufPct: 90,
        keys: [],
        swing: [],
        film: 'What the tape shows vs Campbell.',
        pred: '',
        predUF: 45,
        predOpp: 10,
      },
    ]);
    assert.equal(live[0]?.offenseScout, undefined);
    assert.equal(live[0]?.defenseScout, undefined);
    assert.equal(live[0]?.scoutingReport, undefined);
  });

  it('normalizeGames keeps a sat Matchup Edge stamp', () => {
    const live = normalizeGames([
      {
        id: 'olemiss',
        label: 'Sep 26 vs Ole Miss',
        opp: 'Ole Miss Rebels',
        date: 'September 26, 2026 · 3:30 PM ET',
        venue: 'Ben Hill Griffin Stadium, Gainesville FL',
        ufPct: 51,
        keys: [],
        swing: [],
        radar: [{ label: 'Front 7', uf: 72, opp: 48 }],
        film: '',
        pred: '',
        predUF: 28,
        predOpp: 27,
      },
    ]);
    assert.deepEqual(live[0]?.radar, [{ label: 'Front 7', uf: 72, opp: 48 }]);
  });

  it('normalizeGames prefers a firm seed kickoff over a live window', () => {
    const live = normalizeGames([
      {
        id: 'olemiss',
        label: 'Sep 26 vs Ole Miss',
        opp: 'Ole Miss Rebels',
        date: 'September 26, 2026 · 3:30–8:00 PM ET',
        venue: 'Ben Hill Griffin Stadium, Gainesville FL',
        ufPct: 51,
        tv: 'TBD',
        keys: [],
        swing: [],
        film: '',
        pred: '',
        predUF: 28,
        predOpp: 27,
      },
    ]);
    assert.equal(live[0]?.date, 'September 26, 2026 · 3:30 PM ET');
    assert.equal(live[0]?.tv, 'ABC');
  });

  it('normalizeGames locks a saved Texas ABC-or-ESPN window to ABC', () => {
    const live = normalizeGames([
      {
        id: 'texas',
        label: 'Oct 17 @ Texas',
        opp: 'Texas Longhorns',
        date: 'October 17, 2026 · 12:00 PM ET',
        venue: 'DKR-Texas Memorial Stadium, Austin TX',
        ufPct: 22,
        tv: 'ABC or ESPN',
        keys: [],
        swing: [],
        film: 'Noon at DKR. ABC or ESPN.',
        filmNotes: ['Noon at DKR. ABC or ESPN.'],
        pred: '',
        predUF: 20,
        predOpp: 34,
      },
    ]);
    assert.equal(live[0]?.tv, 'ABC');
    assert.equal(live[0]?.film, 'Noon at DKR. ABC.');
    assert.deepEqual(live[0]?.filmNotes, ['Noon at DKR. ABC.']);
  });

  it('bundled Ole Miss seed first-paints the live keys and Baugh 95', () => {
    const olemiss = SCHEDULE_GAMES.find((g) => g.id === 'olemiss');
    assert.ok(olemiss);
    assert.deepEqual(olemiss.keys, [
      'Maintain Lane Discipline & Crowd Chambliss',
      'Cap the Vertical Shots',
      'Establish the Downhill Run Game',
    ]);
    const baugh = olemiss.swing.find((s) => /baugh/i.test(s.name));
    assert.equal(baugh?.impact, 95);
    assert.ok(!olemiss.keys.some((k) => /Attack a front that just gave LSU 172/i.test(k)));
  });

  it('peekScheduleBoard replaces empty Oklahoma last-good keys with the live seed', () => {
    const oklahoma = SCHEDULE_GAMES.find((g) => g.id === 'oklahoma');
    assert.ok(oklahoma);
    __scheduleApiTest.clearLastGood(2026);
    __scheduleApiTest.writeLastGood(2026, {
      games: [{ ...oklahoma, keys: [], howUFWins: [], swing: [] }],
      currentGameId: 'oklahoma',
    });
    const peeked = peekScheduleBoard(2026);
    const row = peeked.games.find((g) => g.id === 'oklahoma');
    assert.deepEqual(row?.keys, [
      'Make Them One-Dimensional',
      'Find the Explosive',
      'Get to Third-and-Long',
    ]);
    assert.equal(row?.swing?.[0]?.name, 'Myles Graham');
    assert.match(String(row?.howUFWins?.[0] || ''), /137th nationally in rush EPA/);
  });

  it('peekScheduleBoard replaces empty ReliaQuest last-good keys with the live seed', () => {
    const bowl = SCHEDULE_GAMES.find((g) => g.id === 'bowl');
    assert.ok(bowl);
    __scheduleApiTest.clearLastGood(2026);
    __scheduleApiTest.writeLastGood(2026, {
      games: [{ ...bowl, keys: [], howUFWins: [], swing: [] }],
      currentGameId: 'bowl',
    });
    const peeked = peekScheduleBoard(2026);
    const row = peeked.games.find((g) => g.id === 'bowl');
    assert.deepEqual(row?.keys, [
      'Take Away the Run',
      'Keep Him in the Pocket',
      'Stay Ahead of the Chains',
    ]);
    assert.equal(row?.swing?.[0]?.name, 'Myles Graham');
    assert.equal(row?.swing?.[1]?.name, 'Jayden Woods');
    assert.equal(row?.swing?.[2]?.name, 'Jadan Baugh');
    assert.match(String(row?.howUFWins?.[0] || ''), /9th nationally in adjusted rush EPA/);
    assert.equal(row?.predPending, true);
  });

  it('peekScheduleBoard first-paints the sat FSU card and drops a closed Vanderbilt pointer', () => {
    const vandy = SCHEDULE_GAMES.find((g) => g.id === 'vandy');
    const fsu = SCHEDULE_GAMES.find((g) => g.id === 'fsu');
    assert.ok(vandy && fsu);
    __scheduleApiTest.clearLastGood(2026);
    __scheduleApiTest.writeLastGood(2026, {
      games: [
        vandy,
        {
          ...fsu,
          keys: ['Win field position battle', 'Avoid penalties', 'Win turnover margin'],
          ufPct: 0,
          pred: '',
          predUF: 0,
          predOpp: 0,
          predSat: undefined,
          radar: [],
        },
      ],
      currentGameId: 'vandy',
    });
    const peeked = peekScheduleBoard(2026);
    assert.equal(peeked.currentGameId, undefined);
    const row = peeked.games.find((g) => g.id === 'fsu');
    assert.equal(row?.keys?.[0], 'Keep Them on Their Side');
    assert.equal(row?.ufPct, 58);
    assert.equal(row?.pred, 'UF 27 · FSU 23');
    assert.equal(row?.predSat, true);
    assert.equal(row?.radar?.[0]?.uf, 58);
    assert.equal(__scheduleApiTest.readLastGood(2026)?.currentGameId, undefined);
  });

  it('peekScheduleBoard drops the keep/INT/kick FSU last-good keys for the live seed', () => {
    const fsu = SCHEDULE_GAMES.find((g) => g.id === 'fsu');
    assert.ok(fsu);
    __scheduleApiTest.clearLastGood(2026);
    __scheduleApiTest.writeLastGood(2026, {
      games: [
        {
          ...fsu,
          keys: ['Take Away the Keep', 'Make Him Give It to You', 'Get Off the Field'],
          howUFWins: ['Fit the keep.', 'Take the one they give you.', 'Finish the drive.'],
          swing: [
            { name: 'Myles Graham', role: 'Fit the keep.' },
            { name: 'Jayden Woods', role: 'Take the one they give you.' },
            { name: 'Aaron Philo', role: 'Finish the drive.' },
          ],
        },
      ],
      currentGameId: 'fsu',
    });
    const peeked = peekScheduleBoard(2026);
    const row = peeked.games.find((g) => g.id === 'fsu');
    assert.deepEqual(row?.keys, [
      'Keep Them on Their Side',
      'Break the First Tackle, Find the Field',
      'Take Away Their Second Down',
    ]);
    assert.equal(row?.swing?.[0]?.name, 'Jayden Woods');
    assert.equal(row?.swing?.[1]?.name, 'Jadan Baugh');
    assert.equal(row?.swing?.[2]?.name, 'Myles Graham');
    assert.match(String(row?.howUFWins?.[0] || ''), /40\.6 percent success rate/);
  });

  it('peekScheduleBoard prefers last-good live keys over the baked seed', () => {
    const olemiss = SCHEDULE_GAMES.find((g) => g.id === 'olemiss');
    assert.ok(olemiss);
    __scheduleApiTest.writeLastGood(2026, {
      games: [{ ...olemiss, keys: ['Maintain Lane Discipline & Crowd Chambliss'] }],
      currentGameId: 'olemiss',
    });
    const peeked = peekScheduleBoard(2026);
    assert.equal(peeked.games[0]?.keys?.[0], 'Maintain Lane Discipline & Crowd Chambliss');
    assert.equal(__scheduleApiTest.readLastGood(2026)?.currentGameId, undefined);
  });

  it('peekScheduleBoard does not first-paint durable leftover remaining scores', () => {
    __scheduleApiTest.clearLastGood(1999);
    __scheduleApiTest.writeLastGood(1999, {
      games: [
        {
          id: 'fake-remaining',
          label: 'Leftover',
          opp: 'Leftover Opp',
          date: 'December 5, 2026 · 12:00 PM ET',
          venue: 'Nowhere',
          pred: 'UF 36 · Leftover 21',
          predUF: 36,
          predOpp: 21,
          ufPct: 82,
          keys: ['Make Them One-Dimensional'],
          swing: [],
          film: '',
        },
      ],
      currentGameId: 'fake-remaining',
    });
    const peeked = peekScheduleBoard(1999);
    const row = peeked.games.find((g) => g.id === 'fake-remaining');
    assert.equal(row?.pred, '');
    assert.equal(row?.predUF, 0);
    assert.equal(row?.predPending, true);
    assert.equal(row?.keys?.[0], 'Make Them One-Dimensional');
  });

  it('peekScheduleBoard paints remaining scores after this-session live fetch', () => {
    const scar = SCHEDULE_GAMES.find((g) => g.id === 'scar');
    assert.ok(scar);
    __scheduleApiTest.clearLastGood(2026);
    __scheduleApiTest.writeLastGood(
      2026,
      {
        games: [
          {
            ...scar,
            pred: 'UF 32 · South Carolina 21',
            predUF: 32,
            predOpp: 21,
            ufPct: 73,
          },
        ],
        currentGameId: 'scar',
        predThrough: '2026-W6',
      },
      { fromLive: true }
    );
    const peeked = peekScheduleBoard(2026);
    const row = peeked.games.find((g) => g.id === 'scar');
    assert.equal(row?.pred, 'UF 32 · South Carolina 21');
    assert.equal(row?.predUF, 32);
    assert.equal(row?.predPending, undefined);
  });

  it('schedule live GET uses a short timeout so leftover scores do not sit 25s', () => {
    assert.equal(__scheduleApiTest.SCHEDULE_FETCH_OPTS.timeoutMs, 8_000);
    assert.equal(__scheduleApiTest.SCHEDULE_FETCH_OPTS.retries, 1);
  });

  it('mergeUniform prefers live over seed', () => {
    const merged = mergeUniform(
      { helmet: 'Blue', jersey: 'Blue', pants: 'Blue', label: 'All-Blue' },
      { helmet: 'Orange', jersey: 'Blue', pants: 'White', label: 'Orange / Blue / White' }
    );
    assert.equal(merged?.label, 'All-Blue');
  });
});
