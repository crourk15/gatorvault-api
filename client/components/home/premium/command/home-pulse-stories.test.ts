import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  __resetLastGoodNowWeekForTest,
  applyHomeNowTickerPack,
  applyHomeNowWeekPack,
  applyLiveCommitCountToTicker,
  buildHomeNowGameStory,
  buildHomePulseStories,
  buildLocalWeeklyNowWeek,
  parseWeeklyNowPillars,
  resolveHomeNowWeekPillars,
  usableHomeNowWeek,
} from './home-command-utils';

const OFFSEASON = new Date('2026-07-15T16:00:00.000Z');
const OLE_MISS_WEEK = new Date('2026-09-21T18:00:00.000Z');

describe('buildHomePulseStories', () => {
  it('prefers named visits/flips over generic class trending', () => {
    const stories = buildHomePulseStories({
      now: OFFSEASON,
      hubTicker: [
        '2027 class trending nationally — UF at #8',
        'Blue chip % at 65%',
        '26 commits locked for 2027',
        'Tranard Roberts — unofficial visit · Florida',
      ],
      hpIntel: [],
      movement: null,
      flipWatch: [
        {
          slug: 'easton-royal',
          name: 'Easton Royal',
          committedShort: 'Texas',
          flipScore: 62,
        } as any,
      ],
      visitRecap: [
        {
          slug: 'brysen-wright',
          name: 'Brysen Wright',
          visitStart: '2026-08-22',
          visitEnd: '2026-08-24',
        } as any,
      ],
    });
    assert.equal(stories[0], 'Verified OV: Brysen Wright (2026-08-22–2026-08-24)');
    assert.ok(stories.some((s) => /Flip Watch: Easton Royal/.test(s)));
    assert.ok(stories.some((s) => /Tranard Roberts/.test(s)));
    // One class-metric filler max — never the lead when named intel exists.
    assert.equal(stories.filter((s) => /class trending|commits locked|Blue chip %/i.test(s)).length, 1);
    assert.notEqual(stories[0], '2027 class trending nationally — UF at #8');
  });

  it('does not freeze on the old UF in the mix fallback when hub ticker is live', () => {
    const stories = buildHomePulseStories({
      now: OFFSEASON,
      hubTicker: ['26 commits locked for 2027', '2027 class trending nationally — UF at #8'],
      hpIntel: [],
      movement: null,
    });
    assert.ok(
      stories[0] === '2027 class trending nationally — UF at #8' ||
        stories[0] === '26 commits locked for 2027'
    );
    assert.ok(!stories.some((s) => /UF in the mix/i.test(s)));
    assert.equal(stories.filter((s) => /class trending|commits locked|Blue chip %/i.test(s)).length, 1);
  });

  it('rewrites commit-count lines from live metrics and strips seed stone counts', () => {
    assert.deepEqual(
      applyLiveCommitCountToTicker(
        ['2027 class trending nationally — UF at #8', '25 commits locked for 2027', 'Blue chip % at 65%'],
        { year: 2027, commits: null }
      ),
      ['2027 class trending nationally — UF at #8', 'Blue chip % at 65%']
    );
    assert.deepEqual(
      applyLiveCommitCountToTicker(
        ['2027 class trending nationally — UF at #8', '25 commits locked for 2027', 'Blue chip % at 65%'],
        { year: 2027, commits: '26', commitLabel: 'Commits' }
      ),
      [
        '2027 class trending nationally — UF at #8',
        'Blue chip % at 65%',
        '26 commits locked for 2027',
      ]
    );
  });

  it('ranks Florida visits and real class heat over allowlist offer spam', () => {
    const stories = buildHomePulseStories({
      now: OFFSEASON,
      hubTicker: [
        'Blue chip % at 100%',
        '1 commits locked for 2028',
        '2027 class trending nationally — UF at #8',
        '26 commits locked for 2027',
        'Tranard Roberts — unofficial visit · Florida',
      ],
      hpIntel: [],
      movement: {
        alerts: [
          {
            id: '1',
            type: 'OFFER',
            player: 'Antijuan Wilkes Jr.',
            detail: 'Antijuan Wilkes Jr. — Florida offer',
            timestamp: '2026-08-26T11:26:34.092Z',
          },
          {
            id: '2',
            type: 'OFFER',
            player: 'Prince Che',
            detail: 'Prince Che — Florida offer',
            timestamp: '2026-08-26T11:26:33.874Z',
          },
          {
            id: '3',
            type: 'OFFER',
            player: 'Derrell Hines Jr.',
            detail: 'Derrell Hines Jr. — Florida offer',
            timestamp: '2026-08-26T11:26:33.737Z',
          },
        ],
      } as any,
    });
    assert.equal(stories[0], 'Tranard Roberts — unofficial visit · Florida');
    assert.equal(stories.filter((s) => /class trending|commits locked|Blue chip %/i.test(s)).length, 1);
    assert.ok(!stories.some((s) => /Blue chip % at 100%|1 commits locked/i.test(s)));
    assert.ok(stories.filter((s) => /Florida offer/i.test(s)).length <= 2);
  });


  it('drops stale unofficial visit alerts from Home NOW', () => {
    const stories = buildHomePulseStories({
      now: OFFSEASON,
      hubTicker: ['2027 class trending nationally — UF at #8', '26 commits locked for 2027'],
      hpIntel: [],
      movement: {
        alerts: [
          {
            id: '1',
            type: 'VISIT',
            player: 'Tranard Roberts',
            detail: 'Tranard Roberts — unofficial visit · Florida',
            timestamp: '2026-04-11T00:00:00.000Z',
          },
        ],
      } as any,
    });
    assert.ok(!stories.some((s) => /Tranard Roberts/i.test(s)));
    assert.ok(stories.some((s) => /2027 class trending nationally/i.test(s)));
  });

  it('does not paint Beat Desk / allowlist-intel ops into Home NOW', () => {
    const offerDay = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const stories = buildHomePulseStories({
      now: OFFSEASON,
      hubTicker: [
        '26 commits locked for 2027',
        'Dominick Harris Payne — Staff note — Brandon Harris cooking',
        'Tranard Roberts — unofficial visit · Florida',
      ],
      hpIntel: [],
      movement: {
        alerts: [
          {
            id: '1',
            type: 'OFFER',
            player: 'Gionni Lewis',
            detail: `Gionni Lewis — Florida offer on file (${offerDay}) from player card.`,
            timestamp: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
          },
          {
            id: '2',
            type: 'OFFER',
            player: 'Kaleb Ballard',
            detail: `Kaleb Ballard — Florida offer on file (${offerDay}). Continuous allowlist intel sweep.`,
            timestamp: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
          },
        ],
      } as any,
    });
    assert.ok(stories.some((s) => /Tranard Roberts/.test(s)));
    assert.ok(stories.some((s) => /Gionni Lewis — Florida offer/.test(s)));
    assert.ok(stories.some((s) => /Kaleb Ballard — Florida offer/.test(s)));
    assert.ok(
      !stories.some((s) => /Staff note|from player card|allowlist intel sweep|on file/i.test(s))
    );
  });

  it('compresses article blurbs into finished Florida visit chips', () => {
    const stories = buildHomePulseStories({
      now: OFFSEASON,
      hubTicker: [],
      hpIntel: [],
      movement: {
        alerts: [
          {
            type: 'VISIT',
            player: 'Dion Edwards',
            detail:
              "Four-star 2028 ATH Dion Edwards has not been on Florida's campus yet. That will change this fall, as he's set to visit the Swamp along wi…",
            timestamp: new Date().toISOString(),
          },
        ],
      } as any,
    });
    assert.ok(stories.some((s) => /Dion Edwards — Florida visit this fall/i.test(s)));
    assert.ok(!stories.some((s) => /along wi|…|\.{3}/.test(s)));
  });


  it('drops Florida offers older than 3 weeks', () => {
    const stories = buildHomePulseStories({
      now: OFFSEASON,
      hubTicker: ['2027 class trending nationally — UF at #8'],
      hpIntel: [],
      movement: {
        alerts: [
          {
            type: 'OFFER',
            player: 'Jordyn Murray',
            detail: 'Jordyn Murray — Florida offer on file (2026-04-01).',
            timestamp: new Date().toISOString(),
          },
          {
            type: 'OFFER',
            player: 'No Day',
            detail: 'No Day — Florida offer',
            timestamp: new Date().toISOString(),
          },
        ],
      } as any,
    });
    assert.ok(!stories.some((s) => /Jordyn Murray|No Day/i.test(s)));
    assert.ok(stories.some((s) => /2027 class trending nationally/i.test(s)));
  });

  it('pins News in the middle slot when the ticker yields visitors', () => {
    const stories = buildHomePulseStories({
      now: OLE_MISS_WEEK,
      hubTicker: [
        'Game — Ole Miss in the Swamp · ABC',
        'News — Jaden Hale commits to Florida · No. 12',
        'Season — 3-0 · first SEC home Saturday',
      ],
      hpIntel: [],
      movement: null,
    });
    assert.deepEqual(stories, [
      'Game — Ole Miss in the Swamp · ABC',
      'News — Jaden Hale commits to Florida · No. 12',
      'Season — 3-0 · first SEC home Saturday',
    ]);
  });

  it('pins three weekly NOW lines and drops class-rank filler', () => {
    const stories = buildHomePulseStories({
      now: OLE_MISS_WEEK,
      hubTicker: [
        'Game — Ole Miss in the Swamp · ABC',
        'Visitors — Easton Royal',
        'Season — 3-0 · first SEC home Saturday',
        '2027 class trending nationally — UF at #8',
        'Cyion Smith — Visit scheduled (Saturday)',
      ],
      hpIntel: [{ id: '1', text: 'Izayah Vickers — Florida process.', timestamp: '', ufProbability: 0 }],
      movement: null,
    });
    assert.deepEqual(stories, [
      'Game — Ole Miss in the Swamp · ABC',
      'Visitors — Easton Royal',
      'Season — 3-0 · first SEC home Saturday',
    ]);
    assert.ok(!stories.some((s) => /Cyion Smith|Florida process|class trending/i.test(s)));
  });

  it('keeps every this-week visitor first and last name on NOW', () => {
    const stories = buildHomePulseStories({
      now: OLE_MISS_WEEK,
      hubTicker: [
        'Game — Ole Miss in the Swamp · ABC',
        'Visitors — Easton Royal',
        'Visitors — Brysen Wright',
        'Visitors — Antonio Thomas Jr.',
        'Season — 3-0 · first SEC home Saturday',
        '2027 class trending nationally — UF at #8',
      ],
      hpIntel: [],
      movement: null,
    });
    assert.deepEqual(stories, [
      'Game — Ole Miss in the Swamp · ABC',
      'Visitors — Easton Royal',
      'Visitors — Brysen Wright',
      'Visitors — Antonio Thomas Jr.',
      'Season — 3-0 · first SEC home Saturday',
    ]);
  });

  it('does not let Expected visitors outrank Game Week', () => {
    const stories = buildHomePulseStories({
      now: OLE_MISS_WEEK,
      hubTicker: [
        'Expected visitors in the Swamp this Saturday',
        'Game Week — Ole Miss in the Swamp · ABC',
      ],
      hpIntel: [],
      movement: {
        alerts: [
          {
            type: 'VISIT',
            player: 'Izayah Vickers',
            detail: 'Vickers — expected Ole Miss gameday.',
            timestamp: '2026-09-21T12:00:00.000Z',
          },
        ],
      } as any,
    });
    assert.match(stories[0], /^Game Week — Ole Miss|^Game — Ole Miss/);
    assert.ok(stories[0] !== 'Expected visitors in the Swamp this Saturday');
  });

  it('drops last-week Campbell gameday from NOW', () => {
    const stories = buildHomePulseStories({
      now: OLE_MISS_WEEK,
      hubTicker: ['Game Week — Ole Miss in the Swamp · ABC'],
      hpIntel: [],
      movement: {
        alerts: [
          {
            type: 'VISIT',
            player: 'Man Robinson',
            detail: 'Robinson — expected Campbell gameday (2nd UF visit, first Swamp game).',
            timestamp: '2026-09-11T23:10:00.000Z',
          },
        ],
      } as any,
    });
    assert.ok(!stories.some((s) => /Man Robinson|Campbell gameday/i.test(s)));
    assert.match(stories[0], /Ole Miss/i);
  });

  it('drops thin Florida process rows', () => {
    const stories = buildHomePulseStories({
      now: OFFSEASON,
      hubTicker: ['Hudson West — Florida process.', '2027 class trending nationally — UF at #8'],
      hpIntel: [],
      movement: null,
    });
    assert.ok(!stories.some((s) => /Florida process/i.test(s)));
    assert.ok(stories.some((s) => /2027 class trending nationally/i.test(s)));
  });

});

describe('buildHomeNowGameStory', () => {
  it('stamps Ole Miss Game Week the Monday after Auburn', () => {
    const line = buildHomeNowGameStory(OLE_MISS_WEEK);
    assert.equal(line, 'Game — Ole Miss in the Swamp — 3:30 PM · ABC');
  });

  it('names Saturday kick inside 3 days', () => {
    const line = buildHomeNowGameStory(new Date('2026-09-25T16:00:00.000Z'));
    assert.match(String(line), /Ole Miss Saturday — 3:30 PM · ABC/);
  });

  it('stays quiet in July', () => {
    assert.equal(buildHomeNowGameStory(OFFSEASON), null);
  });
});

describe('buildLocalWeeklyNowWeek', () => {
  it('paints Game / Visitors / Season on Ole Miss week without the one-line ABC lead', () => {
    const pillars = buildLocalWeeklyNowWeek(OLE_MISS_WEEK);
    assert.equal(pillars.length, 3);
    assert.equal(pillars[0].label, 'Game');
    assert.ok(pillars[0].items.some((s) => /Ole Miss in the Swamp — 3:30 PM · ABC/.test(s)));
    assert.ok(!pillars[0].items.some((s) => /^Game\s+[—-]/.test(s)));
    assert.equal(pillars[1].label, 'Visitors');
    assert.ok(pillars[1].items.includes('Easton Royal'));
    assert.ok(pillars[1].items.includes('Antonio Thomas Jr.'));
    assert.ok(pillars[1].items.length >= 20);
    assert.ok(pillars[1].items.every((s) => !/ABC/i.test(s)));
    assert.equal(pillars[2].label, 'Season');
    assert.match(pillars[2].items[0], /3-0 first SEC home Saturday/);
  });

  it('stays quiet in July', () => {
    assert.deepEqual(buildLocalWeeklyNowWeek(OFFSEASON), []);
  });
});

describe('resolveHomeNowWeekPillars', () => {
  it('does not keep the TestFlight Game ABC list when nowWeek is empty', () => {
    __resetLastGoodNowWeekForTest();
    const stories = [buildHomeNowGameStory(OLE_MISS_WEEK) || ''];
    assert.equal(stories[0], 'Game — Ole Miss in the Swamp — 3:30 PM · ABC');
    assert.equal(parseWeeklyNowPillars(stories).length, 1);
    const pillars = resolveHomeNowWeekPillars([], stories, OLE_MISS_WEEK);
    assert.equal(pillars.length, 3);
    assert.equal(pillars[0].label, 'Game');
    assert.equal(pillars[1].label, 'Visitors');
    assert.equal(pillars[2].label, 'Season');
    assert.ok(!pillars.some((p) => p.items.some((s) => /^Game — Ole Miss in the Swamp · ABC$/.test(s))));
  });

  it('keeps live nowWeek when the API pack arrives', () => {
    const live = [
      { key: 'game', label: 'Game', items: ['Ole Miss Saturday — 3:30 PM · ABC'] },
      { key: 'news', label: 'News', items: ['Jaden Hale commits to Florida'] },
      { key: 'season', label: 'Season', items: ['3-0 first SEC home Saturday'] },
    ];
    const pillars = resolveHomeNowWeekPillars(live, ['Game — Ole Miss in the Swamp · ABC'], OLE_MISS_WEEK);
    assert.equal(pillars[1].label, 'News');
    assert.equal(pillars[1].items[0], 'Jaden Hale commits to Florida');
  });
});

describe('usableHomeNowWeek drops the retired App Store tick', () => {
  it('rewrites leftover FSU Doak last-good to bowl week', () => {
    const rows = usableHomeNowWeek([
      { key: 'game', label: 'Game', items: ['Florida State at Doak Campbell Stadium — 3:30 PM · ABC'] },
      { key: 'news', label: 'News', items: ['Terrance Grant flips to Florida'] },
      { key: 'season', label: 'Season', items: ['7-4 heading into Friday'] },
    ]);
    assert.equal(rows[0].items[0], 'Nebraska at Raymond James Stadium — 12:00 PM · ESPN');
    assert.equal(rows[1].label, 'Road');
    assert.equal(rows[1].items[0], 'Raymond James Stadium this Thursday');
    assert.deepEqual(rows[2].items, ['1.0.35 is live in the App Store', '8-4 heading into the bowl']);
    assert.ok(!rows.some((row) => row.items.some((s) => /doak|7-4 heading|terrance grant/i.test(s))));
  });

  it('rewrites LIVE Vanderbilt last-good to FSU week', () => {
    const rows = usableHomeNowWeek([
      { key: 'game', label: 'Game', items: ['LIVE — Florida vs Vanderbilt'] },
      { key: 'news', label: 'News', items: ['Terrance Grant flips to Florida'] },
      { key: 'season', label: 'Season', items: ['6-4 heading into Saturday'] },
    ]);
    assert.equal(rows[0].items[0], 'Nebraska at Raymond James Stadium — 12:00 PM · ESPN');
    assert.equal(rows[1].label, 'Road');
    assert.equal(rows[1].items[0], 'Raymond James Stadium this Thursday');
    assert.deepEqual(rows[2].items, ['1.0.35 is live in the App Store', '8-4 heading into the bowl']);
    assert.ok(!rows.some((row) => row.items.some((s) => /vanderbilt|6-4 heading/i.test(s))));
  });

  it('rewrites leftover Missouri last-good to Texas week', () => {
    const rows = usableHomeNowWeek([
      { key: 'game', label: 'Game', items: ['Missouri at Faurot Field — 3:30 PM · ESPN'] },
      { key: 'season', label: 'Season', items: ['4-0 heading into Saturday'] },
    ]);
    assert.equal(rows[0].items[0], 'Nebraska at Raymond James Stadium — 12:00 PM · ESPN');
    assert.equal(rows[1].label, 'Road');
    assert.equal(rows[1].items[0], 'Raymond James Stadium this Thursday');
    assert.deepEqual(rows[2].items, ['1.0.35 is live in the App Store', '8-4 heading into the bowl']);
    assert.ok(!rows.some((row) => row.items.some((s) => /missouri|faurot|4-0 heading/i.test(s))));
  });

  it('rewrites a saved Texas noon board to Oklahoma week', () => {
    const rows = usableHomeNowWeek([
      { key: 'game', label: 'Game', items: ['Texas at DKR-Texas Memorial Stadium — 12:00 PM · ABC or ESPN'] },
      { key: 'news', label: 'News', items: ['Easton Royal flips to Florida · No. 5'] },
      { key: 'season', label: 'Season', items: ['4-2 heading into Saturday'] },
    ]);
    assert.equal(rows[0].items[0], 'Nebraska at Raymond James Stadium — 12:00 PM · ESPN');
    assert.equal(rows[1].label, 'Road');
    assert.equal(rows[1].items[0], 'Raymond James Stadium this Thursday');
    assert.deepEqual(rows[2].items, ['1.0.35 is live in the App Store', '8-4 heading into the bowl']);
    assert.ok(!rows.some((row) => row.items.some((s) => /ABC or ESPN|dkr|4-2 heading/i.test(s))));
  });

  it('rewrites leftover ABC-or-SECN and Bailey News to the Oklahoma week pack', () => {
    const rows = usableHomeNowWeek([
      { key: 'game', label: 'Game', items: ['South Carolina in the Swamp · ABC or SEC Network'] },
      { key: 'news', label: 'News', items: ['Samuel Bailey commits to Florida · No. 36'] },
      { key: 'season', label: 'Season', items: ['4-1 · SEC home Saturday'] },
    ]);
    assert.equal(rows[0].items[0], 'Nebraska at Raymond James Stadium — 12:00 PM · ESPN');
    assert.equal(rows[1].label, 'Road');
    assert.equal(rows[1].items[0], 'Raymond James Stadium this Thursday');
    assert.deepEqual(rows[2].items, ['1.0.35 is live in the App Store', '8-4 heading into the bowl']);
    assert.ok(!rows.some((row) => row.items.some((s) => /bailey|abc or sec network|south carolina|4-1/i.test(s))));
  });

  it('pins leftover Cyion News to the Oklahoma week line', () => {
    const rows = usableHomeNowWeek([
      { key: 'game', label: 'Game', items: ['Missouri at Faurot Field — 3:30 PM · ABC'] },
      { key: 'news', label: 'News', items: ['Cyion Smith commits to Florida'] },
      { key: 'season', label: 'Season', items: ['4-0 heading into Saturday'] },
    ]);
    assert.equal(rows.length, 3);
    assert.equal(rows[0].items[0], 'Nebraska at Raymond James Stadium — 12:00 PM · ESPN');
    assert.equal(rows[1].label, 'Road');
    assert.equal(rows[1].items[0], 'Raymond James Stadium this Thursday');
    assert.ok(!rows.some((row) => row.items.some((s) => /cyion|bailey/i.test(s))));
  });

  it('pins a false McMullen News line off NOW so web matches iOS', () => {
    const rows = usableHomeNowWeek([
      { key: 'game', label: 'Game', items: ['Missouri at Faurot Field — 3:30 PM · ABC'] },
      { key: 'news', label: 'News', items: ['Lorenzo McMullen Jr. commits to Florida · No. 25'] },
      { key: 'season', label: 'Season', items: ['4-0 heading into Saturday'] },
    ]);
    assert.equal(rows[1].label, 'Road');
    assert.equal(rows[1].items[0], 'Raymond James Stadium this Thursday');
    assert.ok(!rows.some((row) => row.items.some((s) => /mcmullen|bailey/i.test(s))));
  });

  it('strips 1.0.29 update copy and keeps the standing Season line', () => {
    const rows = usableHomeNowWeek([
      { key: 'game', label: 'Game', items: ['Ole Miss Saturday — 3:30 PM · ABC'] },
      { key: 'visitors', label: 'Visitors', items: ['Easton Royal'] },
      {
        key: 'season',
        label: 'Season',
        items: ['1.0.29 is live — update in the App Store', '3-0 · first SEC home Saturday'],
      },
    ]);
    assert.equal(rows[2].label, 'Season');
    assert.deepEqual(rows[2].items, ['3-0 · first SEC home Saturday']);
  });

  it('keeps the 1.0.35 Season tick on bowl week', () => {
    const rows = usableHomeNowWeek([
      { key: 'game', label: 'Game', items: ['Nebraska at Raymond James Stadium — 12:00 PM · ESPN'] },
      { key: 'road', label: 'Road', items: ['Raymond James Stadium this Thursday'] },
      {
        key: 'season',
        label: 'Season',
        items: ['1.0.35 is live in the App Store', '8-4 heading into the bowl'],
      },
    ]);
    assert.equal(rows[1].label, 'Road');
    assert.equal(rows[2].label, 'Season');
    assert.deepEqual(rows[2].items, ['1.0.35 is live in the App Store', '8-4 heading into the bowl']);
  });

  it('1.0.35 copy survives shipped 1.0.33/1.0.34 App Store strip regex', () => {
    const shipped = /1\.0\.29|update in the App Store/i;
    assert.ok(shipped.test('1.0.35 is live — update in the App Store'));
    assert.ok(!shipped.test('1.0.35 is live in the App Store'));
    const rows = usableHomeNowWeek([
      { key: 'game', label: 'Game', items: ['Nebraska at Raymond James Stadium — 12:00 PM · ESPN'] },
      { key: 'road', label: 'Road', items: ['Raymond James Stadium this Thursday'] },
      {
        key: 'season',
        label: 'Season',
        items: ['1.0.35 is live in the App Store', '8-4 heading into the bowl'],
      },
    ]);
    assert.ok(!shipped.test(rows[2].items[0]));
    assert.equal(rows[2].items[0], '1.0.35 is live in the App Store');
  });
});

describe('applyHomeNowWeekPack', () => {
  it('keeps the painted week when the 30s ticker pack is empty', () => {
    __resetLastGoodNowWeekForTest();
    const current = [
      { key: 'game', label: 'Game', items: ['Ole Miss in the Swamp · ABC'] },
      { key: 'visitors', label: 'Visitors', items: ['Easton Royal'] },
      { key: 'season', label: 'Season', items: ['3-0 first SEC home Saturday'] },
    ];
    const kept = applyHomeNowWeekPack([], current);
    assert.equal(kept[0].items[0], 'Ole Miss in the Swamp · ABC');
    assert.equal(kept[1].label, 'Visitors');
    assert.equal(applyHomeNowWeekPack(undefined, current)[2].items[0], '3-0 first SEC home Saturday');
  });

  it('writes last-good so a remount does not snap to class-rank seed', () => {
    __resetLastGoodNowWeekForTest();
    const live = [
      { key: 'game', label: 'Game', items: ['Ole Miss in the Swamp · ABC'] },
      { key: 'visitors', label: 'Visitors', items: ['Easton Royal', 'Brysen Wright'] },
      { key: 'season', label: 'Season', items: ['3-0 first SEC home Saturday'] },
    ];
    applyHomeNowWeekPack(live, []);
    const remount = applyHomeNowWeekPack([], []);
    assert.equal(remount[0].items[0], 'Ole Miss in the Swamp · ABC');
    assert.ok(remount[1].items.includes('Easton Royal'));
  });

  it('does not remount leftover Missouri 4-0 after the posted final', () => {
    __resetLastGoodNowWeekForTest();
    applyHomeNowWeekPack(
      [
        { key: 'game', label: 'Game', items: ['Missouri at Faurot Field — 3:30 PM · ABC'] },
        { key: 'news', label: 'News', items: ['Samuel Bailey commits to Florida · No. 36'] },
        { key: 'season', label: 'Season', items: ['4-0 heading into Saturday'] },
      ],
      []
    );
    const remount = applyHomeNowWeekPack([], []);
    assert.equal(remount[0].items[0], 'Nebraska at Raymond James Stadium — 12:00 PM · ESPN');
    assert.equal(remount[1].label, 'Road');
    assert.equal(remount[1].items[0], 'Raymond James Stadium this Thursday');
    assert.deepEqual(remount[2].items, ['1.0.35 is live in the App Store', '8-4 heading into the bowl']);
    assert.ok(!remount.some((row) => row.items.some((s) => /bailey/i.test(s))));
  });
});

describe('applyHomeNowTickerPack', () => {
  it('does not replace weekly lines with the hub-bundle class-rank seed', () => {
    const current = [
      'Game — Ole Miss in the Swamp · ABC',
      'Visitors — Easton Royal',
      'Season — 3-0 · first SEC home Saturday',
    ];
    assert.deepEqual(
      applyHomeNowTickerPack(['2027 class trending nationally — UF at #8', 'Blue chip % at 68%'], current),
      current
    );
    assert.deepEqual(applyHomeNowTickerPack([], current), current);
  });

  it('rewrites a false McMullen News ticker line to the Texas road pack', () => {
    const next = applyHomeNowTickerPack(
      [
        'Game — Missouri at Faurot Field — 3:30 PM · ABC',
        'News — Lorenzo McMullen Jr. commits to Florida · No. 25',
        'Season — 4-0 heading into Saturday',
      ],
      []
    );
    assert.ok(next.some((line) => /Road — Raymond James Stadium this Thursday/i.test(line)));
    assert.ok(!next.some((line) => /mcmullen|bailey|News — Florida 26, FSU 10/i.test(line)));
    assert.ok(next.some((line) => /Nebraska at Raymond James Stadium — 12:00 PM · ESPN/i.test(line)));
    assert.ok(!next.some((line) => /missouri|faurot|4-0 heading|abc or sec network/i.test(line)));
  });
});
