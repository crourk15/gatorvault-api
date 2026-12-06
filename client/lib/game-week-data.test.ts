import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fallbackDepthChartBoard } from './depth-chart-api';
import { SCHEDULE_GAMES } from './schedule-data';
import { getFeaturedUfGame } from './gators-live';
import {
  buildFilmNotes,
  buildRadar,
  defaultGameWeekId,
  resolveGameWeekId,
  DESK_SCOUT_TALK_RE,
  bettingLineForScheduleGame,
  getGameWeekBundle,
} from './game-week-data';

describe('Game Week Film Notes', () => {
  it('FAU Film Notes stay fan-facing and skip the raw scout dump', () => {
    const fau = SCHEDULE_GAMES.find((g) => g.id === 'fau');
    assert.ok(fau);
    const notes = buildFilmNotes(fau);
    assert.equal(notes.length, 6);
    assert.match(notes[0], /Shotgun every snap/i);
    assert.ok(!notes.some((n) => /401762477|NOT confirmed|Tied-130th|highlight packages/i.test(n)));

    const bundle = getGameWeekBundle('fau');
    assert.deepEqual(bundle.filmNotes, notes);
    assert.ok(bundle.scouting.offense.some((n) => /Shotgun every snap/i.test(n)));
    assert.ok(bundle.scouting.defense.some((n) => /200 rush yards/i.test(n)));
    assert.ok(!bundle.scouting.offense.some((n) => DESK_SCOUT_TALK_RE.test(n)));
    assert.ok(!bundle.scouting.defense.some((n) => DESK_SCOUT_TALK_RE.test(n)));
    assert.ok(!DESK_SCOUT_TALK_RE.test(bundle.scouting.matchupSummary));
  });

  it('Campbell Film Notes stay fan-facing and skip the raw scout dump', () => {
    const campbell = SCHEDULE_GAMES.find((g) => g.id === 'campbell');
    assert.ok(campbell);
    const notes = buildFilmNotes(campbell);
    assert.equal(notes.length, 7);
    assert.match(notes[0], /Campbell is Sixkiller/i);
    assert.ok(notes.some((n) => /No-huddle shotgun/i.test(n)));
    assert.ok(!notes.some((n) => /NOT confirmed|gocamels cumulative|29\/42/i.test(n)));

    const bundle = getGameWeekBundle('campbell');
    assert.deepEqual(bundle.filmNotes, notes);
    assert.ok(bundle.scouting.offense.some((n) => /No-huddle shotgun/i.test(n)));
    assert.ok(bundle.scouting.defense.some((n) => /37 a game/i.test(n)));
    assert.ok(!bundle.scouting.offense.some((n) => DESK_SCOUT_TALK_RE.test(n) || /29\/42/.test(n)));
    assert.ok(!bundle.scouting.defense.some((n) => DESK_SCOUT_TALK_RE.test(n)));
    assert.ok(!DESK_SCOUT_TALK_RE.test(bundle.scouting.matchupSummary));
    assert.match(bundle.scouting.matchupSummary, /Campbell is Sixkiller/i);
    assert.match(bundle.scouting.matchupSummary, /37 a game/i);
    assert.equal(bundle.keys[0].title, 'Crowd Sixkiller before the first read');
    assert.equal(bundle.keys[1].title, "Attack last year's run defense");
    assert.equal(bundle.keys[2].title, 'Chunk shots vs a 5-INT secondary');
    assert.match(bundle.keys[0].body, /help over the top/i);
    assert.match(bundle.keys[1].body, /Establish Baugh/i);
    assert.match(bundle.keys[2].body, /27 pass TDs vs 5 INTs/i);
    assert.equal(campbell.filmWatched, true);
    assert.equal(campbell.filmLessonId, undefined);
    assert.equal(bundle.prediction.spread, 'Line pending');
    const withVegas = getGameWeekBundle('campbell', SCHEDULE_GAMES, {
      spreadLine: 'UF -49.5',
      total: 66.5,
    });
    assert.equal(withVegas.prediction.spread, 'UF -49.5');
    assert.equal(withVegas.prediction.total, 'O/U 66.5');
  });

  it('Auburn Film Notes stay fan-facing and skip the Freeze downhill card', () => {
    const auburn = SCHEDULE_GAMES.find((g) => g.id === 'auburn');
    assert.ok(auburn);
    const notes = buildFilmNotes(auburn);
    assert.ok(notes.length >= 8);
    assert.match(notes[0], /no-huddle shotgun and Byrum Brown/i);
    assert.ok(!notes.some((n) => /downhill|Control LOS|NOT confirmed/i.test(n)));

    const bundle = getGameWeekBundle('auburn');
    assert.deepEqual(bundle.filmNotes, notes);
    assert.ok(bundle.scouting.offense.some((n) => /no-huddle shotgun/i.test(n)));
    assert.ok(bundle.scouting.defense.some((n) => /99 rush yards/i.test(n)));
    assert.ok(!bundle.scouting.offense.some((n) => DESK_SCOUT_TALK_RE.test(n)));
    assert.ok(!bundle.scouting.defense.some((n) => DESK_SCOUT_TALK_RE.test(n)));
    assert.ok(!DESK_SCOUT_TALK_RE.test(bundle.scouting.matchupSummary));
    assert.match(bundle.scouting.matchupSummary, /Byrum Brown/i);
    assert.equal(bundle.keys[0].title, 'Throw it over the loaded box');
    assert.equal(bundle.keys[1].title, 'Crowd Byrum Brown before the first read');
    assert.equal(bundle.keys[2].title, "Don't let the short throw become a long run");
    assert.match(bundle.keys[0].body, /Baylor got 103/i);
    assert.match(bundle.keys[0].body, /threw for 333/i);
    assert.match(bundle.keys[1].body, /three picks/i);
    assert.match(bundle.keys[1].body, /Crowd Byrum Brown/i);
    assert.match(bundle.keys[2].body, /Keshaun Singleton, Koger, Nimrod/i);
    assert.match(bundle.keys[2].body, /wrap them up/i);
    assert.ok(!bundle.keys.some((k) => /keep left 11|Koger 30|3rd-and-3/i.test(`${k.title} ${k.body}`)));
    assert.equal(auburn.filmWatched, false);
    assert.equal(auburn.filmLessonId, undefined);
    assert.equal(bundle.prediction.scoreLine, 'UF 27 · Auburn 23');
    assert.equal(bundle.prediction.spread, 'Line pending');
    const withVegas = getGameWeekBundle('auburn', SCHEDULE_GAMES, {
      spreadLine: 'UF -2.5',
      total: 51.5,
    });
    assert.equal(withVegas.prediction.spread, 'UF -2.5');
    assert.equal(withVegas.prediction.total, 'O/U 51.5');
  });

  it('Ole Miss Film Notes stay fan-facing and skip the tempo placeholder', () => {
    const olemiss = SCHEDULE_GAMES.find((g) => g.id === 'olemiss');
    assert.ok(olemiss);
    const notes = buildFilmNotes(olemiss);
    assert.ok(notes.length >= 8);
    assert.match(notes[0], /no-huddle shotgun and Trinidad Chambliss/i);
    assert.ok(!notes.some((n) => /tempo offense stresses|NOT confirmed/i.test(n)));

    const bundle = getGameWeekBundle('olemiss');
    assert.deepEqual(bundle.filmNotes, notes);
    assert.ok(bundle.scouting.offense.some((n) => /no-huddle, shotgun-only/i.test(n)));
    assert.ok(bundle.scouting.defense.some((n) => /172 rushing yards to LSU/i.test(n)));
    assert.equal(
      bundle.keys[0].body,
      "Do not allow Chambliss to comfortably sit in the pocket or break containment on scramble drills. Defensive ends must rush with contain equity—do not crash past his upfield shoulder. The edge defenders must play parallel to stay in the running lane on the QB keep."
    );
    assert.equal(
      bundle.keys[1].body,
      "Eradicate the explosive chunk play. Do not bite on short hitch routes or play-action windows. Defensive backs must maintain depth over the top of Traylon Ray's vertical stems and respect Deuce Alexander on the back-corner extended plays."
    );
    assert.equal(
      bundle.keys[2].body,
      "Ole Miss' front seven is vulnerable to a physical ground attack, having just surrendered 172 yards to LSU. Start Baugh to establish physical dominance early. Once Ole Miss is forced to over-rotate safeties down to load the box, unleash Philo to attack the single-high coverages over the top."
    );
    assert.ok(!bundle.scouting.offense.some((n) => DESK_SCOUT_TALK_RE.test(n)));
    assert.ok(!bundle.scouting.defense.some((n) => DESK_SCOUT_TALK_RE.test(n)));
    assert.ok(!DESK_SCOUT_TALK_RE.test(bundle.scouting.matchupSummary));
    assert.match(bundle.scouting.matchupSummary, /Trinidad Chambliss/i);
    assert.equal(bundle.keys[0].title, 'Maintain Lane Discipline & Crowd Chambliss');
    assert.equal(bundle.keys[1].title, 'Cap the Vertical Shots');
    assert.equal(bundle.keys[2].title, 'Establish the Downhill Run Game');
    assert.match(bundle.keys[0].body, /contain equity/i);
    assert.match(bundle.keys[1].body, /Traylon Ray/i);
    assert.match(bundle.keys[2].body, /172 yards to LSU/i);
    assert.ok(bundle.scouting.specialTeams.some((n) => /Lucas Carneiro/i.test(n)));
    assert.ok(!bundle.scouting.offense.some((n) => /Kiffin/i.test(n)));
    assert.ok(!bundle.scouting.defense.some((n) => /Kiffin/i.test(n)));
    assert.ok(!/Kiffin/i.test(bundle.scouting.matchupSummary));
    assert.equal(olemiss.filmWatched, false);
    assert.equal(olemiss.tv, 'ABC');
    assert.equal(bundle.prediction.scoreLine, 'UF 28 · Ole Miss 27');
    assert.equal(bundle.prediction.spread, 'Line pending');
    const withVegas = getGameWeekBundle('olemiss', SCHEDULE_GAMES, {
      spreadLine: 'UF +1.5',
      total: 58.5,
    });
    assert.equal(withVegas.prediction.spread, 'UF +1.5');
    assert.equal(withVegas.prediction.total, 'O/U 58.5');
    const baugh = bundle.swingPlayers.find((p) => /baugh/i.test(p.name));
    const woods = bundle.swingPlayers.find((p) => /woods/i.test(p.name));
    const philo = bundle.swingPlayers.find((p) => /philo/i.test(p.name));
    assert.ok(baugh);
    assert.equal(baugh.impact, 95);
    assert.ok(woods && woods.impact < baugh.impact);
    assert.ok(philo && philo.impact < baugh.impact);

    const fromApi = getGameWeekBundle('olemiss', [
      {
        ...olemiss,
        swing: olemiss.swing.map((s) =>
          /baugh/i.test(s.name) ? { ...s, impact: 93, trend: 'up' as const } : s
        ),
      },
    ]);
    assert.equal(fromApi.swingPlayers.find((p) => /baugh/i.test(p.name))?.impact, 93);
    assert.equal(fromApi.swingPlayers.find((p) => /baugh/i.test(p.name))?.trend, 'up');
    const radar = buildRadar(olemiss);
    assert.deepEqual(radar, olemiss.radar);
    assert.equal(radar.find((a) => a.label === 'Pass Efficiency')?.opp, 78);
    assert.equal(radar.find((a) => a.label === 'Front 7')?.opp, 48);
    assert.notDeepEqual(
      radar.find((a) => a.label === 'Run Game'),
      { label: 'Run Game', uf: 78, opp: 59 },
    );
  });

  it('Missouri win chance uses 4-game scoring form, not a 28–21 grind', () => {
    const missouri = SCHEDULE_GAMES.find((g) => g.id === 'missouri');
    assert.ok(missouri);
    assert.equal(missouri.ufPct, 71);
    assert.equal(missouri.pred, 'UF 34 · Missouri 24');
    const bundle = getGameWeekBundle('missouri');
    assert.equal(bundle.prediction.fanUfPct, 71);
    assert.equal(bundle.prediction.movement, 'up');
    assert.equal(bundle.prediction.ufPctDelta, 6);
    assert.equal(bundle.prediction.confidence, 78);
    assert.ok(bundle.prediction.confidence >= 55, 'statement win is not Low confidence');
    assert.equal(bundle.prediction.scoreLine, 'UF 34 · Missouri 24');
    assert.equal(bundle.prediction.spread, 'Line pending');
    const withVegas = getGameWeekBundle('missouri', SCHEDULE_GAMES, {
      spreadLine: 'UF -5.5',
      total: 56.5,
    });
    assert.equal(withVegas.prediction.spread, 'UF -5.5');
    assert.equal(withVegas.prediction.total, 'O/U 56.5');
    assert.equal(withVegas.prediction.expertPicks.some((p) => p.source === 'Vegas consensus' && p.pick === 'UF -5.5'), true);
  });

  it('South Carolina Matchup Edge is the sat stamp, not the 73% formula', () => {
    const scar = SCHEDULE_GAMES.find((g) => g.id === 'scar');
    assert.ok(scar);
    const radar = buildRadar(scar);
    assert.deepEqual(radar, scar.radar);
    assert.equal(radar.find((a) => a.label === 'Run Game')?.opp, 74);
    assert.equal(radar.find((a) => a.label === 'Secondary')?.opp, 44);
    assert.equal(radar.find((a) => a.label === 'Front 7')?.uf, 58);
    assert.notDeepEqual(
      radar.find((a) => a.label === 'Run Game'),
      { label: 'Run Game', uf: 78, opp: 37 },
    );
  });

  it('Texas Matchup Edge is the sat stamp, not the 22% formula', () => {
    const texas = SCHEDULE_GAMES.find((g) => g.id === 'texas');
    assert.ok(texas);
    const radar = buildRadar(texas);
    assert.deepEqual(radar, texas.radar);
    assert.equal(radar.find((a) => a.label === 'Run Game')?.opp, 66);
    assert.equal(radar.find((a) => a.label === 'Pass Efficiency')?.opp, 84);
    assert.equal(radar.find((a) => a.label === 'Front 7')?.uf, 52);
    assert.equal(texas.tv, 'ABC');
    assert.equal(texas.date, 'October 17, 2026 · 12:00 PM ET');
    assert.equal(texas.pred, 'UF 20 · Texas 34');
    assert.equal(texas.ufPct, 22);
    assert.equal(texas.filmWatched, false);
    assert.notDeepEqual(
      radar.find((a) => a.label === 'Pass Efficiency'),
      { label: 'Pass Efficiency', uf: 78, opp: 32 },
    );
  });

  it('Missouri Matchup Edge is the sat stamp, not the 52% formula', () => {
    const missouri = SCHEDULE_GAMES.find((g) => g.id === 'missouri');
    assert.ok(missouri);
    const radar = buildRadar(missouri);
    assert.deepEqual(radar, missouri.radar);
    assert.equal(radar.find((a) => a.label === 'Front 7')?.opp, 72);
    assert.equal(radar.find((a) => a.label === 'Special Teams')?.opp, 66);
    assert.notDeepEqual(
      radar.find((a) => a.label === 'Run Game'),
      { label: 'Run Game', uf: 78, opp: 58 },
    );
  });

  it('Kentucky Matchup Edge is the sat stamp, not the 48% formula', () => {
    const kentucky = SCHEDULE_GAMES.find((g) => g.id === 'kentucky');
    assert.ok(kentucky);
    const radar = buildRadar(kentucky);
    assert.deepEqual(radar, kentucky.radar);
    assert.equal(radar.find((a) => a.label === 'Run Game')?.uf, 52);
    assert.equal(radar.find((a) => a.label === 'Run Game')?.opp, 66);
    assert.equal(radar.find((a) => a.label === 'Pass Efficiency')?.uf, 68);
    assert.equal(radar.find((a) => a.label === 'Front 7')?.opp, 64);
    assert.equal(radar.find((a) => a.label === 'Secondary')?.opp, 64);
    assert.equal(kentucky.pred, 'UF 22 · Kentucky 23');
    assert.equal(kentucky.ufPct, 48);
    assert.equal(kentucky.predSat, true);
    assert.deepEqual(kentucky.keys, [
      'Take Away the Run',
      'Stay Alive on Third',
      "Don't Give Them the Ball",
    ]);
    const kyBundle = getGameWeekBundle('kentucky');
    assert.equal(kyBundle.keys[0].title, 'Take Away the Run');
    assert.match(kyBundle.keys[0].body, /37th nationally in rush EPA/);
    assert.equal(kyBundle.swingPlayers[0].name, 'Myles Graham');
    assert.equal(kyBundle.swingPlayers[1].name, 'Tramell Jones Jr.');
    assert.equal(kyBundle.swingPlayers[2].name, 'Jadan Baugh');
    assert.notDeepEqual(
      radar.find((a) => a.label === 'Run Game'),
      { label: 'Run Game', uf: 78, opp: 62 },
    );
  });

  it('Vanderbilt 3 Keys are Charles copy, not the Kentucky skeleton', () => {
    const vandy = SCHEDULE_GAMES.find((g) => g.id === 'vandy');
    assert.ok(vandy);
    assert.deepEqual(vandy.keys, [
      'Make the Freshman Beat You',
      'Take Away the One Guy',
      'Make the Drive Worth Seven',
    ]);
    const vuBundle = getGameWeekBundle('vandy');
    assert.equal(vuBundle.keys[0].title, 'Make the Freshman Beat You');
    assert.match(vuBundle.keys[0].body, /133rd nationally in rushing yards/);
    assert.match(vuBundle.keys[1].body, /37 percent of Vanderbilt/);
    assert.match(vuBundle.keys[2].body, /Senior Day is not a field-goal game/);
    assert.equal(vuBundle.swingPlayers[0].name, 'Jayden Woods');
    assert.equal(vuBundle.swingPlayers[1].name, 'Cormani McClain');
    assert.equal(vuBundle.swingPlayers[2].name, 'Jadan Baugh');
    assert.ok(!vandy.keys.some((k) => /Stay Alive on Third|Take Away the Run|Don't Give Them the Ball/i.test(k)));
    const radar = buildRadar(vandy);
    assert.deepEqual(radar, vandy.radar);
    assert.equal(radar.find((a) => a.label === 'Run Game')?.uf, 66);
    assert.equal(radar.find((a) => a.label === 'Run Game')?.opp, 46);
    assert.equal(radar.find((a) => a.label === 'Special Teams')?.opp, 72);
    assert.equal(radar.find((a) => a.label === 'Secondary')?.uf, 54);
    assert.equal(vandy.pred, 'UF 24 · Vanderbilt 17');
    assert.equal(vandy.ufPct, 62);
    assert.equal(vandy.predSat, true);
    assert.notDeepEqual(
      radar.find((a) => a.label === 'Run Game'),
      { label: 'Run Game', uf: 78, opp: 56 },
    );
  });

  it('FSU 3 Keys are this rivalry, not the Vanderbilt skeleton or field-position filler', () => {
    const fsu = SCHEDULE_GAMES.find((g) => g.id === 'fsu');
    assert.ok(fsu);
    assert.deepEqual(fsu.keys, [
      'Keep Them on Their Side',
      'Break the First Tackle, Find the Field',
      'Take Away Their Second Down',
    ]);
    const bundle = getGameWeekBundle('fsu');
    assert.equal(bundle.keys[0].title, 'Keep Them on Their Side');
    assert.match(bundle.keys[0].body, /40\.6 percent success rate/);
    assert.match(bundle.keys[1].body, /121st in line yards allowed/);
    assert.match(bundle.keys[2].body, /second down stops belonging to them/);
    assert.equal(bundle.swingPlayers[0].name, 'Jayden Woods');
    assert.equal(bundle.swingPlayers[1].name, 'Jadan Baugh');
    assert.equal(bundle.swingPlayers[2].name, 'Myles Graham');
    assert.ok(!fsu.keys.some((k) => /Win field position|Avoid penalties|Win turnover margin/i.test(k)));
    assert.ok(!fsu.keys.some((k) => /Make the Freshman Beat You|Take Away the One Guy|Make the Drive Worth Seven/i.test(k)));
    assert.ok(!fsu.keys.some((k) => /Take Away the Keep|Make Him Give It to You|Get Off the Field/i.test(k)));
    const radar = buildRadar(fsu);
    assert.deepEqual(radar, fsu.radar);
    assert.equal(radar.find((a) => a.label === 'Run Game')?.uf, 58);
    assert.equal(radar.find((a) => a.label === 'Run Game')?.opp, 66);
    assert.equal(radar.find((a) => a.label === 'Front 7')?.uf, 68);
    assert.equal(radar.find((a) => a.label === 'Coaching Edge')?.opp, 58);
    assert.equal(fsu.pred, 'UF 27 · FSU 23');
    assert.equal(fsu.ufPct, 58);
    assert.equal(fsu.predSat, true);
    assert.equal(fsu.finalUF, 26);
    assert.equal(fsu.finalOpp, 10);
    assert.equal(fsu.finalSource, 'official');
    assert.equal(SCHEDULE_GAMES.find((g) => g.id === 'vandy')?.finalUF, 34);
    assert.equal(SCHEDULE_GAMES.find((g) => g.id === 'vandy')?.finalOpp, 27);
  });

  it('ReliaQuest 3 Keys are this bowl, not an empty shell', () => {
    const bowl = SCHEDULE_GAMES.find((g) => g.id === 'bowl');
    assert.ok(bowl);
    assert.deepEqual(bowl.keys, [
      'Make Them Drive It',
      "Don't Let Him Buy the Down",
      "When It's Short, Run It",
    ]);
    const bundle = getGameWeekBundle('bowl');
    assert.equal(bundle.keys[0].title, 'Make Them Drive It');
    assert.match(bundle.keys[0].body, /96th in explosive-play rate/);
    assert.match(bundle.keys[1].body, /contain lane become the first down/);
    assert.match(bundle.keys[2].body, /15 of 21 fourth downs/);
    assert.ok(!bowl.keys.some((k) => /Take Away the Run|Keep Him in the Pocket|Stay Ahead of the Chains/i.test(k)));
    assert.equal(bundle.swingPlayers[0].name, 'Myles Graham');
    assert.equal(bundle.swingPlayers[1].name, 'Jayden Woods');
    assert.equal(bundle.swingPlayers[2].name, 'Jadan Baugh');
    assert.equal(bowl.predPending, true);
    assert.equal(bowl.pred, '');
    assert.ok(!bowl.keys.some((k) => /Win field position|Avoid penalties|Win turnover margin/i.test(k)));
  });

  it('Oklahoma Matchup Edge is the sat stamp, not the 50% formula', () => {
    const oklahoma = SCHEDULE_GAMES.find((g) => g.id === 'oklahoma');
    assert.ok(oklahoma);
    const radar = buildRadar(oklahoma);
    assert.deepEqual(radar, oklahoma.radar);
    assert.equal(radar.find((a) => a.label === 'Run Game')?.uf, 66);
    assert.equal(radar.find((a) => a.label === 'Run Game')?.opp, 48);
    assert.equal(radar.find((a) => a.label === 'Secondary')?.uf, 54);
    assert.equal(radar.find((a) => a.label === 'Secondary')?.opp, 70);
    assert.equal(radar.find((a) => a.label === 'Front 7')?.uf, 70);
    assert.equal(oklahoma.pred, 'UF 27 · Oklahoma 24');
    assert.equal(oklahoma.ufPct, 50);
    const bundle = getGameWeekBundle('oklahoma');
    assert.equal(bundle.prediction.spread, 'Line pending');
    const withVegas = getGameWeekBundle('oklahoma', SCHEDULE_GAMES, {
      spreadLine: 'UF -5.5',
      total: 48.5,
    });
    assert.equal(withVegas.prediction.spread, 'UF -5.5');
    assert.equal(withVegas.prediction.total, 'O/U 48.5');
    const fromBoard = bettingLineForScheduleGame(oklahoma, {
      nextGame: {
        id: 'uf-oklahoma-2026-w10',
        opponent: 'Oklahoma',
        game: 'Florida vs Oklahoma',
        spread: { line: 'UF -5.5', uf: -5.5 },
        total: 48.5,
      },
    });
    assert.equal(fromBoard?.spreadLine, 'UF -5.5');
    assert.equal(fromBoard?.total, 48.5);
    assert.notDeepEqual(
      radar.find((a) => a.label === 'Run Game'),
      { label: 'Run Game', uf: 78, opp: 60 },
    );
  });

  it('defaults Game Week to the next upcoming kickoff', () => {
    assert.equal(defaultGameWeekId(SCHEDULE_GAMES, new Date('2026-09-04T18:00:00-04:00')), 'fau');
    assert.equal(defaultGameWeekId(SCHEDULE_GAMES, new Date('2026-09-06T12:00:00-04:00')), 'campbell');
    assert.equal(defaultGameWeekId(SCHEDULE_GAMES, new Date('2026-09-12T22:18:00-04:00')), 'auburn');
    assert.equal(defaultGameWeekId(SCHEDULE_GAMES, new Date('2026-09-13T12:00:00-04:00')), 'auburn');
    assert.equal(defaultGameWeekId(SCHEDULE_GAMES, new Date('2026-09-20T00:30:00-04:00')), 'olemiss');
    assert.equal(defaultGameWeekId(SCHEDULE_GAMES, new Date('2026-09-27T12:00:00-04:00')), 'missouri');
    assert.equal(defaultGameWeekId(SCHEDULE_GAMES, new Date('2026-10-04T00:40:00.000Z')), 'scar');
    assert.equal(defaultGameWeekId(SCHEDULE_GAMES, new Date('2026-10-11T12:00:00-04:00')), 'texas');
    assert.equal(resolveGameWeekId(SCHEDULE_GAMES, new Date('2026-09-06T12:00:00-04:00'), 'auburn'), 'auburn');
    assert.equal(resolveGameWeekId(SCHEDULE_GAMES, new Date('2026-09-20T00:30:00-04:00'), 'olemiss'), 'olemiss');
    assert.equal(
      resolveGameWeekId(SCHEDULE_GAMES, new Date('2026-11-21T16:45:00-05:00'), 'vandy'),
      'fsu',
    );
    assert.equal(defaultGameWeekId(SCHEDULE_GAMES, new Date('2026-11-21T16:45:00-05:00')), 'fsu');
    assert.equal(defaultGameWeekId(SCHEDULE_GAMES, new Date('2026-11-30T16:00:00-05:00')), 'bowl');
    assert.equal(
      resolveGameWeekId(SCHEDULE_GAMES, new Date('2026-11-30T16:00:00-05:00'), 'fsu'),
      'bowl',
    );
    assert.equal(getFeaturedUfGame(new Date('2026-11-30T16:00:00-05:00'))?.id, 'bowl');
    assert.equal(getFeaturedUfGame(new Date('2026-09-04T18:00:00-04:00'))?.id, 'fau');
    assert.equal(getFeaturedUfGame(new Date('2026-09-06T12:00:00-04:00'))?.id, 'campbell');
    assert.equal(getFeaturedUfGame(new Date('2026-09-13T12:00:00-04:00'))?.id, 'auburn');
    assert.equal(getFeaturedUfGame(new Date('2026-09-20T00:30:00-04:00'))?.id, 'olemiss');
  });

  it('Game Week depth board is the official two-deep, not the placeholder dump', () => {
    const board = fallbackDepthChartBoard();
    const labels = board.depthChart.offense.map((p) => p.label);
    assert.ok(labels.includes('WR (X)'));
    assert.ok(labels.includes('LT'));
    assert.ok(!labels.includes('OL'));
    assert.ok(board.depthChart.defense.some((p) => p.label === 'JACK'));
    assert.ok(board.depthChart.offense[0].players[0].name.includes('Philo'));
    assert.ok(!board.depthChart.offense[0].players.some((p) => /Will Griffin/i.test(p.name)));
  });

  it('falls back to film when filmNotes is missing', () => {
    const notes = buildFilmNotes({
      id: 'x',
      label: 'x',
      opp: 'x',
      date: 'x',
      venue: 'x',
      ufPct: 50,
      keys: [],
      swing: [],
      film: 'One film line.',
      pred: '',
      predUF: 0,
      predOpp: 0,
      opponentTendencies: ['RAW scout should not appear'],
      defenseTendencies: ['RAW defense should not appear'],
    });
    assert.deepEqual(notes, ['One film line.']);
  });
});
