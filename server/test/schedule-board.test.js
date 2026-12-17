'use strict';

const assert = require('assert');
const path = require('path');
const { describe, it } = require('node:test');
const scheduleBoard = require('../lib/schedule-board');

describe('schedule-board', () => {
  it('loads 2026 slate with Oklahoma + road Kentucky', () => {
    const board = scheduleBoard.getScheduleBoard(2026);
    assert.equal(board.season, 2026);
    assert.ok(board.games.length >= 12);
    const ids = board.games.map((g) => g.id);
    assert.ok(ids.includes('oklahoma'), 'missing oklahoma');
    assert.ok(ids.includes('kentucky'), 'missing kentucky');
    const ou = board.games.find((g) => g.id === 'oklahoma');
    assert.match(ou.label, /Oklahoma/i);
    assert.match(ou.venue, /Ben Hill Griffin/i);
    const uk = board.games.find((g) => g.id === 'kentucky');
    assert.match(uk.label, /@ Kentucky/i);
    assert.match(uk.venue, /Lexington/i);
  });

  it('toApiPayload marks ok + count', () => {
    const payload = scheduleBoard.toApiPayload();
    assert.equal(payload.ok, true);
    assert.equal(payload.count, payload.games.length);
    assert.ok(payload.updatedAt);
    assert.equal(payload.predThrough, '2026-W11');
    assert.equal(payload.currentGameId, 'bowl');
    const fsu = payload.games.find((g) => g.id === 'fsu');
    assert.equal(fsu.opp, 'FSU');
    assert.equal(fsu.finalUF, 26);
    assert.equal(fsu.finalOpp, 10);
    const bowl = payload.games.find((g) => g.id === 'bowl');
    assert.equal(bowl.opp, 'Nebraska');
    assert.equal(bowl.label, 'ReliaQuest Bowl');
    assert.equal(bowl.date, 'December 31, 2026 · 12:00 PM ET');
    assert.equal(bowl.tv, 'ESPN');
    assert.equal(bowl.venue, 'Raymond James Stadium, Tampa FL');
    assert.deepEqual(bowl.keys, [
      'Make Them Drive It',
      "Don't Let Him Buy the Down",
      "When It's Short, Run It",
    ]);
    assert.equal(bowl.swing[0].name, 'Myles Graham');
    assert.equal(bowl.swing[1].name, 'Jayden Woods');
    assert.equal(bowl.swing[2].name, 'Jadan Baugh');
    assert.match(bowl.howUFWins[0], /96th in explosive-play rate/);
    assert.match(bowl.howUFWins[1], /contain lane become the first down/);
    assert.match(bowl.howUFWins[2], /15 of 21 fourth downs/);
    assert.equal(bowl.predPending, true);
    assert.equal(bowl.pred, '');
    const campbell = payload.games.find((g) => g.id === 'campbell');
    assert.equal(campbell.finalUF, 52);
    assert.equal(campbell.finalOpp, 3);
  });

  function oldIosBuildScouting(game) {
    return {
      offense: game.offenseScout?.length ? game.offenseScout : game.opponentTendencies,
      defense: game.defenseScout?.length ? game.defenseScout : game.defenseTendencies,
      matchupSummary: game.scoutingReport ?? game.film,
    };
  }

  it('public toApiPayload empties desk scout so current iOS falls back to fan copy', () => {
    const board = scheduleBoard.getScheduleBoard(2026);
    const payload = scheduleBoard.toApiPayload(board);
    const campbell = payload.games.find((g) => g.id === 'campbell');
    const file = board.games.find((g) => g.id === 'campbell');
    assert.ok(file.offenseScout?.some((n) => /Film-confirmed/i.test(n)));
    assert.deepEqual(campbell.offenseScout, []);
    assert.deepEqual(campbell.defenseScout, []);
    assert.equal(campbell.scoutingReport, undefined);
    assert.ok(campbell.opponentTendencies?.some((n) => /No-huddle shotgun/i.test(n)));
    assert.match(String(campbell.film), /Campbell is Sixkiller/i);
    const dump = [
      campbell.film,
      ...(campbell.offenseScout || []),
      ...(campbell.defenseScout || []),
      campbell.scoutingReport,
      ...(campbell.opponentTendencies || []),
      ...(campbell.defenseTendencies || []),
    ].filter(Boolean);
    assert.ok(!dump.some((n) => /Film-confirmed|NOT confirmed|box-confirmed/i.test(n)));
    const ios = oldIosBuildScouting(campbell);
    assert.ok(ios.offense.some((n) => /No-huddle shotgun/i.test(n)));
    assert.ok(!ios.offense.some((n) => /Film-confirmed/i.test(n)));
    assert.match(String(ios.matchupSummary), /Campbell is Sixkiller/i);
    assert.ok(!/NOT confirmed/i.test(String(ios.matchupSummary)));
  });

  it('desk toApiPayload keeps raw scout for Admin Hub', () => {
    const payload = scheduleBoard.toApiPayload(undefined, { includeDeskScout: true });
    const campbell = payload.games.find((g) => g.id === 'campbell');
    assert.ok(campbell.offenseScout?.some((n) => /Film-confirmed/i.test(n)));
    assert.ok(campbell.scoutingReport);
  });

  it('game-week meta games also hide desk scout', () => {
    const feed = require('../lib/game-week-feed');
    const payload = feed.buildGameWeekPayload();
    assert.equal(payload.currentGameId, 'bowl');
    const campbell = payload.games.find((g) => g.id === 'campbell');
    assert.deepEqual(campbell.offenseScout, []);
    assert.equal(campbell.scoutingReport, undefined);
  });


  it('aligns 2026 slate to official windows + Atlanta UGA + bye', () => {
    const board = scheduleBoard.getScheduleBoard(2026);
    const uga = board.games.find((g) => g.id === 'uga');
    assert.match(uga.venue, /Mercedes-Benz/i);
    assert.match(uga.venue, /Atlanta/i);
    assert.equal(uga.tv, 'ABC');
    const campbell = board.games.find((g) => g.id === 'campbell');
    assert.equal(campbell.tv, 'SECN+');
    const mizzou = board.games.find((g) => g.id === 'missouri');
    assert.match(mizzou.venue, /Faurot/i);
    assert.equal(mizzou.date, 'October 3, 2026 · 3:30 PM ET');
    assert.equal(mizzou.tv, 'ABC');
    const bye = board.games.find((g) => g.id === 'bye-oct24');
    assert.equal(bye.kind, 'bye');
    assert.match(bye.date, /OFF/i);
    // SEC Championship is not a Florida scheduled game
    assert.ok(!board.games.some((g) => /championship/i.test(g.opp || '')));
    assert.equal(board.games.filter((g) => g.kind !== 'bye').length, 13);
  });

  it('FAU Film Notes are fan-facing and raw scout stays on file', () => {
    const board = scheduleBoard.getScheduleBoard(2026);
    const fau = board.games.find((g) => g.id === 'fau');
    assert.ok(fau.filmNotes?.length >= 6);
    assert.match(fau.filmNotes[0], /Shotgun every snap/i);
    assert.ok(!fau.filmNotes.some((n) => /401762477|NOT confirmed|Tied-130th/i.test(n)));
    assert.match(fau.film, /What the tape shows vs FAU/i);
    assert.ok(fau.offenseScout?.some((n) => /Veltkamp 24\/33/.test(n)));
    assert.ok(fau.defenseScout?.some((n) => /Tied-130th|NOT confirmed/i.test(n)));
    assert.ok(fau.opponentTendencies.every((n) => !/NOT confirmed|Tied-130th|401762/.test(n)));
    const iosDump = [fau.film, ...(fau.opponentTendencies || []), ...(fau.defenseTendencies || [])];
    assert.ok(!iosDump.some((n) => /NOT confirmed|Tied-130th|401762|highlight packages/i.test(n)));
    assert.equal(iosDump.length, 7);
    assert.equal(fau.finalUF, 66);
    assert.equal(fau.finalOpp, 21);
    assert.equal(
      fau.boxScoreUrl,
      'https://floridagators.com/sports/football/stats/2026/florida-atlantic/boxscore/27903',
    );
    assert.equal(fau.vaultReviewId, undefined);
  });

  it('Campbell Film Notes are fan-facing and raw scout stays on file', () => {
    const board = scheduleBoard.getScheduleBoard(2026);
    const campbell = board.games.find((g) => g.id === 'campbell');
    assert.ok(campbell.filmNotes?.length >= 7);
    assert.match(campbell.filmNotes[0], /Campbell is Sixkiller/i);
    assert.ok(campbell.filmNotes.some((n) => /No-huddle shotgun/i.test(n)));
    assert.ok(!campbell.filmNotes.some((n) => /NOT confirmed|gocamels cumulative|29\/42/i.test(n)));
    assert.match(campbell.film, /Campbell is Sixkiller/i);
    assert.match(campbell.film, /37 a game/i);
    assert.ok(campbell.offenseScout?.some((n) => /29\/42/.test(n)));
    assert.ok(campbell.offenseScout?.some((n) => /No Huddle-Shotgun/i.test(n)));
    assert.ok(campbell.defenseScout?.some((n) => /NOT confirmed|Brandon Butcher/i.test(n)));
    assert.ok(campbell.opponentTendencies.every((n) => !/NOT confirmed|Hudl/i.test(n)));
    const iosDump = [campbell.film, ...(campbell.opponentTendencies || []), ...(campbell.defenseTendencies || [])];
    assert.ok(!iosDump.some((n) => /NOT confirmed|gocamels cumulative/i.test(n)));
    assert.equal(iosDump.length, 7);
    assert.equal(campbell.keys[0], 'Crowd Sixkiller before the first read');
    assert.equal(campbell.keys[1], "Attack last year's run defense");
    assert.equal(campbell.keys[2], 'Chunk shots vs a 5-INT secondary');
    assert.match(campbell.howUFWins[0], /help over the top/i);
    assert.match(campbell.howUFWins[1], /Establish Baugh/i);
    assert.match(campbell.howUFWins[2], /27 pass TDs vs 5 INTs/i);
    assert.ok(!campbell.keys.some((k) => /turn this into 49|vertical get behind you/i.test(k)));
    assert.equal(campbell.filmWatched, true);
    assert.equal(campbell.filmLessonId, undefined);
    assert.ok(campbell.offenseScout.some((n) => /Film-confirmed/i.test(n)));
  });

  it('Auburn Film Notes are fan-facing and raw scout stays on file', () => {
    const board = scheduleBoard.getScheduleBoard(2026);
    const auburn = board.games.find((g) => g.id === 'auburn');
    assert.ok(auburn.filmNotes?.length >= 8);
    assert.match(auburn.filmNotes[0], /no-huddle shotgun and Byrum Brown/i);
    assert.ok(!auburn.filmNotes.some((n) => /NOT confirmed|Freeze downhill|401856636/i.test(n)));
    assert.match(auburn.film, /no-huddle shotgun and Byrum Brown/i);
    assert.ok(!/downhill ball/i.test(auburn.film));
    assert.equal(auburn.keys[0], 'Throw it over the loaded box');
    assert.equal(auburn.keys[1], 'Crowd Byrum Brown before the first read');
    assert.equal(auburn.keys[2], "Don't let the short throw become a long run");
    assert.match(auburn.howUFWins[0], /Baylor got 103/i);
    assert.match(auburn.howUFWins[0], /threw for 333/i);
    assert.match(auburn.howUFWins[1], /three picks/i);
    assert.match(auburn.howUFWins[1], /Crowd Byrum Brown/i);
    assert.match(auburn.howUFWins[2], /Keshaun Singleton, Koger, Nimrod/i);
    assert.match(auburn.howUFWins[2], /wrap them up/i);
    assert.ok(!auburn.howUFWins.some((n) => /keep left 11|Koger 30|3rd-and-3/i.test(n)));
    assert.equal(auburn.pred, 'UF 27 · Auburn 23');
    assert.equal(auburn.filmWatched, false);
    assert.equal(auburn.filmLessonId, undefined);
    assert.ok(auburn.offenseScout?.some((n) => /No Huddle-Shotgun/i.test(n)));
    assert.ok(auburn.defenseScout?.some((n) => /NOT confirmed|Durkin/i.test(n)));
    const payload = scheduleBoard.toApiPayload(board);
    const fan = payload.games.find((g) => g.id === 'auburn');
    assert.deepEqual(fan.offenseScout, []);
    assert.equal(fan.scoutingReport, undefined);
    assert.match(fan.film, /Byrum Brown/i);
  });

  it('Ole Miss Film Notes are fan-facing and raw scout stays on file', () => {
    const board = scheduleBoard.getScheduleBoard(2026);
    const olemiss = board.games.find((g) => g.id === 'olemiss');
    assert.ok(olemiss.filmNotes?.length >= 8);
    assert.match(olemiss.filmNotes[0], /no-huddle shotgun and Trinidad Chambliss/i);
    assert.ok(!olemiss.filmNotes.some((n) => /NOT confirmed|401856688|tempo offense stresses/i.test(n)));
    assert.match(olemiss.film, /Trinidad Chambliss/i);
    assert.equal(olemiss.keys[0], 'Maintain Lane Discipline & Crowd Chambliss');
    assert.equal(olemiss.keys[1], 'Cap the Vertical Shots');
    assert.equal(olemiss.keys[2], 'Establish the Downhill Run Game');
    assert.equal(
      olemiss.howUFWins[0],
      'Do not allow Chambliss to comfortably sit in the pocket or break containment on scramble drills. Defensive ends must rush with contain equity—do not crash past his upfield shoulder. The edge defenders must play parallel to stay in the running lane on the QB keep.'
    );
    assert.equal(
      olemiss.howUFWins[1],
      "Eradicate the explosive chunk play. Do not bite on short hitch routes or play-action windows. Defensive backs must maintain depth over the top of Traylon Ray's vertical stems and respect Deuce Alexander on the back-corner extended plays."
    );
    assert.equal(
      olemiss.howUFWins[2],
      "Ole Miss' front seven is vulnerable to a physical ground attack, having just surrendered 172 yards to LSU. Start Baugh to establish physical dominance early. Once Ole Miss is forced to over-rotate safeties down to load the box, unleash Philo to attack the single-high coverages over the top."
    );
    assert.ok(olemiss.specialTeams?.some((n) => /Lucas Carneiro/i.test(n)));
    assert.ok(!olemiss.filmNotes.some((n) => /Kiffin/i.test(n)));
    assert.ok(!/Kiffin/i.test(olemiss.film));
    assert.equal(olemiss.pred, 'UF 28 · Ole Miss 27');
    assert.equal(olemiss.date, 'September 26, 2026 · 3:30 PM ET');
    assert.equal(olemiss.tv, 'ABC');
    assert.equal(olemiss.filmWatched, false);
    const baughSwing = olemiss.swing.find((s) => /baugh/i.test(s.name));
    const woodsSwing = olemiss.swing.find((s) => /woods/i.test(s.name));
    const philoSwing = olemiss.swing.find((s) => /philo/i.test(s.name));
    assert.equal(baughSwing?.impact, 95);
    assert.match(baughSwing?.role || '', /Start Baugh to establish physical dominance early/);
    assert.match(woodsSwing?.role || '', /contain equity/);
    assert.match(philoSwing?.role || '', /unleash Philo/);
    assert.equal(olemiss.radar.find((a) => a.label === 'Pass Efficiency')?.opp, 78);
    assert.equal(olemiss.radar.find((a) => a.label === 'Front 7')?.opp, 48);
    assert.equal(olemiss.radar.find((a) => a.label === 'Coaching Edge')?.uf, 52);
    assert.ok(olemiss.offenseScout?.some((n) => /No Huddle-Shotgun/i.test(n)));
    assert.ok(olemiss.defenseScout?.some((n) => /NOT confirmed/i.test(n)));
    const payload = scheduleBoard.toApiPayload(board);
    const fan = payload.games.find((g) => g.id === 'olemiss');
    assert.deepEqual(fan.offenseScout, []);
    assert.equal(fan.scoutingReport, undefined);
    assert.match(fan.film, /Chambliss/i);
    assert.ok(fan.specialTeams?.some((n) => /Lucas Carneiro/i.test(n)));
    assert.ok(!/Kiffin/i.test(fan.film));
    const liveBaugh = fan.swing.find((s) => /baugh/i.test(s.name));
    assert.equal(liveBaugh?.impact, 95);
    assert.equal(liveBaugh?.trend, 'up');
  });

  it('Missouri 3 Keys come from their boxes, not the Ole Miss jobs', () => {
    const board = scheduleBoard.getScheduleBoard(2026);
    const missouri = board.games.find((g) => g.id === 'missouri');
    assert.equal(missouri.keys[0], 'Take Away the Clean Throw & Shrink the Hitch');
    assert.equal(missouri.keys[1], 'Fit Roberts When It Dies & Plug the Gaps');
    assert.equal(missouri.keys[2], 'Eliminate Hidden Yardage & Force Fair Catches');
    assert.equal(
      missouri.howUFWins[0],
      "Do not let Austin Simmons comfortably sit in the pocket or find a rhythm on schedule. He is 17-of-19 with four scores when it is clean, and drops to 10-of-19 for 91 yards when it is taken away. Defensive backs must maintain depth over Cayden Lee's vertical stems and aggressively wrap Donovan Olugbode at the catch point so the hitch does not become the chain."
    );
    assert.equal(
      missouri.howUFWins[1],
      "Do not treat a stagnant Missouri passing game as the win. When Troy bottled up Simmons' aerial attack, Missouri adjusted by handing Jamal Roberts 22 carries for 128 yards. Myles Graham and the linebacker room must fill the A and B gaps and play his near hip—do not scrape over the top and lose the bounce on outside zone. Stay heavy on the interior from the 10-yard line to deny Xai'Shaun Edwards."
    );
    assert.equal(
      missouri.howUFWins[2],
      "Do not let special teams execution decide the outcome at Faurot Field. Missouri relies on explosive special teams swings, highlighted by DaMarion Fowlkes' 68-yard punt return and Kansas' 88-yard blocked field-goal return. Alec Clark must prioritize maximum hang time to completely neutralize Fowlkes, while the field-goal unit locks down interior protection. Protect the kick, cover the punt, and force them to beat you strictly from scrimmage."
    );
    assert.ok(!missouri.keys.some((k) => /Crowd Roberts|Force the Extra Hat|Cap the Vertical|Downhill Run/i.test(k)));
    const missouriDump = [
      missouri.film,
      ...(missouri.filmNotes || []),
      ...(missouri.opponentTendencies || []),
      ...(missouri.defenseTendencies || []),
      ...(missouri.howUFWins || []),
      missouri.scoutingReport,
    ].join(' ');
    assert.ok(!/chambliss/i.test(missouriDump));
    const graham = missouri.swing.find((s) => /graham/i.test(s.name));
    const mcclain = missouri.swing.find((s) => /mcclain/i.test(s.name));
    const clark = missouri.swing.find((s) => /alec clark/i.test(s.name));
    assert.equal(mcclain?.role, missouri.howUFWins[0]);
    assert.equal(graham?.role, missouri.howUFWins[1]);
    assert.equal(clark?.role, missouri.howUFWins[2]);
    assert.equal(missouri.filmWatched, false);
    assert.equal(missouri.date, 'October 3, 2026 · 3:30 PM ET');
    assert.equal(missouri.tv, 'ABC');
    assert.equal(missouri.finalUF, 17);
    assert.equal(missouri.finalOpp, 45);
    assert.equal(missouri.ufPct, 71);
    assert.equal(missouri.pred, 'UF 34 · Missouri 24');
    assert.equal(missouri.predConfidence, 78);
    assert.equal(missouri.predMovement, 'up');
    assert.equal(missouri.ufPctDelta, 6);
    assert.match(missouri.scoutingReport, /Force Fair Catches/);
    assert.equal(missouri.radar.find((a) => a.label === 'Run Game')?.uf, 74);
    assert.equal(missouri.radar.find((a) => a.label === 'Run Game')?.opp, 64);
    assert.equal(missouri.radar.find((a) => a.label === 'Pass Efficiency')?.opp, 74);
    assert.equal(missouri.radar.find((a) => a.label === 'Front 7')?.opp, 72);
    assert.equal(missouri.radar.find((a) => a.label === 'Secondary')?.opp, 52);
    assert.equal(missouri.radar.find((a) => a.label === 'Special Teams')?.opp, 66);
    assert.equal(missouri.radar.find((a) => a.label === 'Coaching Edge')?.uf, 52);
  });

  it('South Carolina 3 Keys come from the board, not leftover recap titles', () => {
    const board = scheduleBoard.getScheduleBoard(2026);
    const scar = board.games.find((g) => g.id === 'scar');
    assert.equal(scar.keys[0], 'Crowd the Keep & Win Early Downs');
    assert.equal(scar.keys[1], "Take the Extra Possession & Don't Donate");
    assert.equal(scar.keys[2], 'Stay on Schedule & Take the Shot They Give');
    assert.ok(!scar.keys.some((k) => /Win rivalry week|Control clock|Limit their QB run|Own the Fourth|Fast Start/i.test(k)));
    assert.equal(
      scar.howUFWins[0],
      'Do not let Sellers stay on schedule. South Carolina is seventh in the country on the ground at 256 rush yards per game, and they live on first-down success at 48 percent, not explosives — explosiveness ranks 87th. Sellers is 7.4 yards per carry. PFF has him at 88 forced missed tackles since 2024, most among Power Four quarterbacks. Woods and the edge stay in the running lane on the keep. Make it second-and-8.'
    );
    assert.equal(
      scar.howUFWins[1],
      'Do not donate the extra possession. South Carolina is minus-6 in turnovers, 130th in the country. Florida is plus-4. Kentucky and Mississippi State already came back that way. One extra possession is the game. Graham and the front force Sellers to put it on the ground or in the air late. Do not hand them one back.'
    );
    assert.equal(
      scar.howUFWins[2],
      'Do not get cute. Hand it to Baugh first — 6.5 yards per carry, 11 touchdowns. Florida runs it on 58 percent of plays. That is what has been winning. When they load the box, throw it. Philo is already 9.2 yards per pass attempt against a secondary giving SEC quarterbacks 9.4, 12 scores, and a 190.3 rating. Alabama: 13.5 yards per attempt, four scores.'
    );
    assert.equal(scar.filmWatched, false);
    assert.equal(scar.tv, 'SEC Network');
    assert.equal(scar.date, 'October 10, 2026 · 12:45 PM ET');
    assert.equal(scar.pred, 'UF 32 · South Carolina 21');
    assert.equal(scar.ufPct, 73);
    assert.equal(scar.finalUF, 19);
    assert.equal(scar.finalOpp, 38);
    assert.equal(scar.finalSource, 'official');
    assert.match(scar.scoutingReport, /Crowd the Keep/);
    assert.match(scar.scoutingReport, /9\.4 yards per pass attempt/);
    assert.ok(scar.defenseScout?.some((n) => /190\.3 passer rating/i.test(n)));
    assert.ok(scar.defenseScout?.some((n) => /27 PPG/i.test(n)));
    assert.ok(!/rpo-heavy/i.test(scar.film));
    const woods = scar.swing.find((s) => /woods/i.test(s.name));
    const graham = scar.swing.find((s) => /graham/i.test(s.name));
    const baugh = scar.swing.find((s) => /baugh/i.test(s.name));
    assert.equal(woods?.role, scar.howUFWins[0]);
    assert.equal(graham?.role, scar.howUFWins[1]);
    assert.equal(baugh?.role, scar.howUFWins[2]);
    const dump = [
      scar.film,
      ...(scar.filmNotes || []),
      ...(scar.opponentTendencies || []),
      ...(scar.defenseTendencies || []),
      ...(scar.howUFWins || []),
      scar.scoutingReport,
    ].join(' ');
    assert.match(dump, /Sellers/);
    assert.match(dump, /Baugh/);
    assert.match(dump, /256 rush yards/);
    assert.ok(!/chambliss|simmons|roberts/i.test(dump));
  });

  it('Texas 3 Keys and Matchup Edge are the sat stamp after South Carolina 19-38', () => {
    const board = scheduleBoard.getScheduleBoard(2026);
    const texas = board.games.find((g) => g.id === 'texas');
    assert.equal(texas.keys[0], 'The Run');
    assert.equal(texas.keys[1], 'The Escape');
    assert.equal(texas.keys[2], 'The True Dropback');
    assert.equal(texas.filmWatched, false);
    assert.equal(texas.tv, 'ABC');
    assert.equal(texas.date, 'October 17, 2026 · 12:00 PM ET');
    assert.equal(texas.finalUF, 27);
    assert.equal(texas.finalOpp, 24);
    assert.equal(texas.finalSource, 'official');
    assert.equal(
      texas.boxScoreUrl,
      'https://floridagators.com/sports/football/stats/2026/texas/boxscore/27909',
    );
    assert.equal(texas.pred, 'UF 22 · Texas 34');
    assert.equal(texas.predUF, 22);
    assert.equal(texas.predOpp, 34);
    assert.equal(texas.ufPct, 25);
    assert.equal(texas.radar.find((a) => a.label === 'Run Game')?.uf, 60);
    assert.equal(texas.radar.find((a) => a.label === 'Run Game')?.opp, 66);
    assert.equal(texas.radar.find((a) => a.label === 'Pass Efficiency')?.opp, 84);
    assert.equal(texas.radar.find((a) => a.label === 'Front 7')?.opp, 78);
    assert.equal(texas.radar.find((a) => a.label === 'Secondary')?.opp, 76);
    assert.match(texas.howUFWins[0], /48\.7/);
    assert.match(texas.howUFWins[0], /141 came after/);
    assert.match(texas.howUFWins[0], /finish the tackle/);
    assert.ok(!/Woods|Graham|Baugh/.test(texas.howUFWins[0]));
    assert.match(texas.howUFWins[1], /Arch Manning will beat you/);
    assert.match(texas.howUFWins[1], /53\.8/);
    assert.match(texas.howUFWins[1], /minus-8/);
    assert.match(texas.howUFWins[1], /149/);
    assert.ok(!/handoff/i.test(texas.howUFWins[1]));
    assert.ok(!/12-of-22|underneath/.test(texas.howUFWins[1]));
    assert.equal(texas.swing[1].name, 'Jayden Woods');
    assert.equal(texas.swing[1].role, texas.howUFWins[1]);
    assert.match(texas.howUFWins[2], /true pass sets/);
    assert.match(texas.howUFWins[2], /Tramell Jones starts/);
    assert.match(texas.howUFWins[2], /23 of 29/);
    assert.ok(!/70\.0|56\.0|55\.8/.test(texas.howUFWins[2]));
    assert.ok(!/90\.5/.test(texas.howUFWins[2]));
    assert.ok(!/387 yards|382 yards|53\.6/.test(texas.howUFWins[2]));
    assert.equal(texas.swing[0].name, 'Myles Graham');
    assert.equal(texas.swing[0].role, texas.howUFWins[0]);
    assert.equal(texas.swing[2].name, 'Tramell Jones Jr.');
    assert.equal(texas.swing[2].role, texas.howUFWins[2]);
    assert.match(texas.film, /Oklahoma 27, Texas 24/);
    assert.match(texas.film, /Arch Manning/);
    assert.equal(texas.radar.find((a) => a.label === 'Special Teams')?.opp, 66);
    assert.equal(texas.radar.find((a) => a.label === 'Coaching Edge')?.opp, 58);
    assert.ok(!/4-0 and No\. 1/.test(texas.film));
    assert.ok(!/Red River grade is 9/.test(texas.film + texas.howUFWins.join(' ')));
    assert.match(texas.scoutingReport, /The Run/);
    assert.ok(!texas.expectedVisitors || texas.expectedVisitors.length === 0);
    const fan = scheduleBoard.toApiPayload().games.find((g) => g.id === 'texas');
    assert.deepEqual(fan.offenseScout, []);
    assert.ok(fan.opponentTendencies.some((n) => /Arch Manning/.test(n)));
    assert.equal(fan.filmWatched, false);
    assert.equal(fan.swing[0].name, 'Myles Graham');
    assert.equal(fan.swing[0].slug, 'myles-graham');
    assert.ok(fan.swing[0].impact >= 84);
    assert.equal(fan.swing[1].name, 'Jayden Woods');
    assert.equal(fan.swing[1].slug, 'jayden-woods');
    assert.ok(fan.swing[1].impact >= 84);
    assert.equal(fan.swing[2].name, 'Tramell Jones Jr.');
    assert.equal(fan.swing[2].slug, 'tramell-jones-jr');
    assert.ok(fan.swing[2].impact >= 84);
    assert.equal(fan.swing[0].role, fan.howUFWins[0]);
    assert.equal(fan.swing[1].role, fan.howUFWins[1]);
    assert.equal(fan.swing[2].role, fan.howUFWins[2]);
    const memberCopy = [
      texas.film,
      texas.scoutingReport,
      ...(texas.filmNotes || []),
      ...(texas.howUFWins || []),
      ...(texas.opponentTendencies || []),
      ...(texas.defenseTendencies || []),
      ...(texas.specialTeams || []),
      ...(texas.swing || []).map((row) => row.role),
      fan.film,
      fan.scoutingReport,
      ...(fan.filmNotes || []),
      ...(fan.howUFWins || []),
      ...(fan.opponentTendencies || []),
      ...(fan.defenseTendencies || []),
      ...(fan.specialTeams || []),
    ].join('\n');
    assert.ok(
      !/do not invent|not restated|ESPN box|watchStandard|filmWatched|four-game sheet|published PFF|do not blend|do not recompute|not a sit|on that sheet|the box added|PFF's note/i.test(
        memberCopy,
      ),
    );
  });

  it('Georgia is closed after the official 8-27 and Oklahoma is the current board', () => {
    const board = scheduleBoard.getScheduleBoard(2026);
    const uga = board.games.find((g) => g.id === 'uga');
    assert.equal(uga.keys[0], 'Inside the 20');
    assert.equal(uga.keys[1], 'On Schedule');
    assert.equal(uga.keys[2], 'In the Backfield');
    assert.equal(uga.filmWatched, false);
    assert.equal(uga.tv, 'ABC');
    assert.match(uga.venue, /Mercedes-Benz/);
    assert.equal(uga.finalUF, 8);
    assert.equal(uga.finalOpp, 27);
    assert.equal(uga.finalSource, 'official');
    assert.equal(
      uga.boxScoreUrl,
      'https://floridagators.com/sports/football/stats/2026/georgia/boxscore/27910',
    );
    assert.equal(uga.pred, 'UF 23 · Georgia 32');
    assert.equal(uga.predUF, 23);
    assert.equal(uga.predOpp, 32);
    assert.ok(uga.predUF < uga.predOpp);
    assert.equal(uga.ufPct, 31);
    assert.match(uga.howUFWins[0], /124th in the country/);
    assert.match(uga.howUFWins[0], /11 of the 15|Eleven of the 15/);
    assert.match(uga.howUFWins[0], /25 touchdowns in 33 trips/);
    assert.match(uga.howUFWins[0], /Play it for six/);
    assert.match(uga.howUFWins[1], /46th defending a standard down/);
    assert.match(uga.howUFWins[1], /same defense is 6th/);
    assert.match(uga.howUFWins[1], /16th in the points it adds/);
    assert.match(uga.howUFWins[1], /Stay on schedule/);
    assert.match(uga.howUFWins[2], /53 tackles for loss and 22 sacks/);
    assert.match(uga.howUFWins[2], /12th fewest/);
    assert.match(uga.howUFWins[2], /eight sacks all year/);
    assert.match(uga.howUFWins[2], /Keep the havoc anyway/);
    assert.equal(uga.swing[0].name, 'Jadan Baugh');
    assert.equal(uga.swing[1].name, 'Tramell Jones Jr.');
    assert.equal(uga.swing[2].name, 'Myles Graham');
    assert.equal(uga.swing[0].role, uga.howUFWins[0]);
    assert.equal(uga.swing[1].role, uga.howUFWins[1]);
    assert.equal(uga.swing[2].role, uga.howUFWins[2]);
    assert.ok(!uga.expectedVisitors || uga.expectedVisitors.length === 0);
    const copy = [uga.film, uga.scoutingReport, ...(uga.howUFWins || []), ...(uga.filmNotes || [])].join('\n');
    assert.ok(!/70\.0|56\.0|PFF/i.test(copy));
    assert.match(copy, /Mercedes-Benz/);
    const oklahoma = board.games.find((g) => g.id === 'oklahoma');
    assert.deepEqual(oklahoma.keys, [
      'Make Them One-Dimensional',
      'Find the Explosive',
      'Get to Third-and-Long',
    ]);
    assert.equal(oklahoma.howUFWins[0], oklahoma.swing[0].role);
    assert.equal(oklahoma.howUFWins[1], oklahoma.swing[1].role);
    assert.equal(oklahoma.howUFWins[2], oklahoma.swing[2].role);
    assert.equal(oklahoma.swing[0].name, 'Myles Graham');
    assert.equal(oklahoma.swing[1].name, 'Tramell Jones Jr.');
    assert.equal(oklahoma.swing[2].name, 'Jayden Woods');
    assert.match(oklahoma.howUFWins[0], /137th nationally in rush EPA/);
    assert.match(oklahoma.howUFWins[0], /-0\.145/);
    assert.match(oklahoma.howUFWins[0], /3\.2 yards per carry/);
    assert.match(oklahoma.howUFWins[0], /three rushing touchdowns/);
    assert.match(oklahoma.howUFWins[0], /-0\.11 EPA/);
    assert.match(oklahoma.howUFWins[1], /111th in explosiveness allowed/);
    assert.match(oklahoma.howUFWins[1], /21st in pass EPA \(\+0\.374\)/);
    assert.match(oklahoma.howUFWins[1], /Find the play worth 30/);
    assert.match(oklahoma.howUFWins[2], /133rd in standard-down success rate/);
    assert.match(oklahoma.howUFWins[2], /24\.5% success and -0\.56 EPA, 134th/);
    assert.match(oklahoma.howUFWins[2], /23 sacks/);
    assert.equal(oklahoma.tv, 'SEC Network');
    assert.equal(oklahoma.date, 'November 7, 2026 · 7:45 PM ET');
    assert.match(oklahoma.film, /7:45 PM ET/);
    assert.ok(!oklahoma.keys.some((k) => /Win early downs|Protect the football|Limit explosives/i.test(k)));
    assert.equal(oklahoma.ufPct, 50);
    assert.equal(oklahoma.pred, 'UF 27 · Oklahoma 24');
    assert.equal(oklahoma.predUF, 27);
    assert.equal(oklahoma.predOpp, 24);
    assert.equal(oklahoma.predSat, true);
    assert.equal(oklahoma.finalUF, 7);
    assert.equal(oklahoma.finalOpp, 23);
    assert.equal(oklahoma.finalSource, 'official');
    assert.equal(oklahoma.radar.find((a) => a.label === 'Run Game')?.uf, 66);
    assert.equal(oklahoma.radar.find((a) => a.label === 'Run Game')?.opp, 48);
    assert.equal(oklahoma.radar.find((a) => a.label === 'Secondary')?.uf, 54);
    assert.equal(oklahoma.radar.find((a) => a.label === 'Secondary')?.opp, 70);
    assert.equal(oklahoma.radar.find((a) => a.label === 'Front 7')?.uf, 70);
    assert.deepEqual(
      oklahoma.expectedVisitors?.visitors?.map((v) => v.slug),
      ['moreno-fisher', 'nathan-holston', 'lee-steele', 'tyler-boyd']
    );
    assert.equal(oklahoma.expectedVisitors.visitors[0].name, 'Moreno Fisher');
    assert.match(String(oklahoma.expectedVisitors.source || ''), /expected \/ planning, not confirmed on campus/i);
    const kentucky = board.games.find((g) => g.id === 'kentucky');
    assert.equal(kentucky.date, 'November 14, 2026 · 6:15 PM ET');
    assert.equal(kentucky.tv, 'ESPN');
    assert.deepEqual(kentucky.keys, [
      'Take Away the Run',
      'Stay Alive on Third',
      "Don't Give Them the Ball",
    ]);
    assert.equal(kentucky.swing[0].name, 'Myles Graham');
    assert.equal(kentucky.swing[1].name, 'Tramell Jones Jr.');
    assert.equal(kentucky.swing[2].name, 'Jadan Baugh');
    assert.match(kentucky.howUFWins[0], /37th nationally in rush EPA/);
    assert.match(kentucky.howUFWins[0], /19th in adjusted line yards/);
    assert.match(kentucky.howUFWins[1], /132nd in third-down conversions allowed at 47\.7 percent/);
    assert.match(kentucky.howUFWins[2], /1\.33 per game/);
    assert.match(kentucky.film, /Take Away the Run/);
    assert.ok(!kentucky.keys?.some((k) => /Physical run fits|Win the trenches|Finish in red zone/i.test(k)));
    assert.equal(kentucky.pred, 'UF 22 · Kentucky 23');
    assert.equal(kentucky.predSat, true);
    assert.equal(kentucky.ufPct, 48);
    assert.equal(kentucky.radar.find((a) => a.label === 'Run Game')?.uf, 52);
    assert.equal(kentucky.radar.find((a) => a.label === 'Run Game')?.opp, 66);
    assert.equal(kentucky.radar.find((a) => a.label === 'Pass Efficiency')?.uf, 68);
    assert.equal(kentucky.radar.find((a) => a.label === 'Front 7')?.opp, 64);
    assert.equal(kentucky.radar.find((a) => a.label === 'Secondary')?.opp, 64);
    assert.equal(kentucky.radar.find((a) => a.label === 'Coaching Edge')?.opp, 58);
    assert.equal(kentucky.finalUF, 21);
    assert.equal(kentucky.finalOpp, 14);
    assert.equal(kentucky.finalSource, 'official');
    const vandy = board.games.find((g) => g.id === 'vandy');
    assert.equal(vandy.date, 'November 21, 2026 · 12:00 PM ET');
    assert.equal(vandy.tv, 'TBD');
    assert.deepEqual(vandy.keys, [
      'Make the Freshman Beat You',
      'Take Away the One Guy',
      'Make the Drive Worth Seven',
    ]);
    assert.equal(vandy.howUFWins[0], vandy.swing[0].role);
    assert.equal(vandy.howUFWins[1], vandy.swing[1].role);
    assert.equal(vandy.howUFWins[2], vandy.swing[2].role);
    assert.equal(vandy.swing[0].name, 'Jayden Woods');
    assert.equal(vandy.swing[1].name, 'Cormani McClain');
    assert.equal(vandy.swing[2].name, 'Jadan Baugh');
    assert.match(vandy.howUFWins[0], /133rd nationally in rushing yards/);
    assert.match(vandy.howUFWins[0], /119th in adjusted line yards/);
    assert.match(vandy.howUFWins[0], /success rate ranks 117th/);
    assert.match(vandy.howUFWins[1], /37 percent of Vanderbilt/);
    assert.match(vandy.howUFWins[1], /2-of-15 on third down/);
    assert.match(vandy.howUFWins[2], /31st nationally in explosiveness allowed/);
    assert.match(vandy.howUFWins[2], /Senior Day is not a field-goal game/);
    assert.match(vandy.film, /Make the Freshman Beat You/);
    assert.ok(!vandy.keys?.some((k) => /Execute early|Avoid complacency|Develop depth/i.test(k)));
    assert.ok(!vandy.keys?.some((k) => /Stay Alive on Third|Take Away the Run|Don't Give Them the Ball/i.test(k)));
    assert.equal(vandy.pred, 'UF 24 · Vanderbilt 17');
    assert.equal(vandy.predUF, 24);
    assert.equal(vandy.predOpp, 17);
    assert.equal(vandy.predSat, true);
    assert.equal(vandy.ufPct, 62);
    assert.equal(vandy.radar.find((a) => a.label === 'Run Game')?.uf, 66);
    assert.equal(vandy.radar.find((a) => a.label === 'Run Game')?.opp, 46);
    assert.equal(vandy.radar.find((a) => a.label === 'Pass Efficiency')?.uf, 68);
    assert.equal(vandy.radar.find((a) => a.label === 'Front 7')?.uf, 68);
    assert.equal(vandy.radar.find((a) => a.label === 'Secondary')?.opp, 56);
    assert.equal(vandy.radar.find((a) => a.label === 'Special Teams')?.opp, 72);
    assert.equal(vandy.radar.find((a) => a.label === 'Coaching Edge')?.uf, 56);
    assert.equal(vandy.finalUF, 34);
    assert.equal(vandy.finalOpp, 27);
    assert.equal(vandy.finalSource, 'official');
    assert.notDeepEqual(
      vandy.radar.find((a) => a.label === 'Run Game'),
      { label: 'Run Game', uf: 78, opp: 56 }
    );
    const fsu = board.games.find((g) => g.id === 'fsu');
    assert.equal(fsu.date, 'November 27, 2026 · 3:30 PM ET');
    assert.equal(fsu.tv, 'ABC');
    assert.deepEqual(fsu.keys, [
      'Keep Them on Their Side',
      'Break the First Tackle, Find the Field',
      'Take Away Their Second Down',
    ]);
    assert.equal(fsu.swing[0].name, 'Jayden Woods');
    assert.equal(fsu.swing[1].name, 'Jadan Baugh');
    assert.equal(fsu.swing[2].name, 'Myles Graham');
    assert.match(fsu.howUFWins[0], /40\.6 percent success rate/);
    assert.match(fsu.howUFWins[1], /121st in line yards allowed/);
    assert.match(fsu.howUFWins[2], /second down stops belonging to them/);
    assert.match(fsu.film, /Keep Them on Their Side/);
    assert.ok(!fsu.keys?.some((k) => /Win field position|Avoid penalties|Win turnover margin/i.test(k)));
    assert.equal(fsu.pred, 'UF 27 · FSU 23');
    assert.equal(fsu.predUF, 27);
    assert.equal(fsu.predOpp, 23);
    assert.equal(fsu.predSat, true);
    assert.equal(fsu.ufPct, 58);
    assert.equal(fsu.radar.find((a) => a.label === 'Run Game')?.uf, 58);
    assert.equal(fsu.radar.find((a) => a.label === 'Run Game')?.opp, 66);
    assert.equal(fsu.radar.find((a) => a.label === 'Front 7')?.uf, 68);
    assert.equal(fsu.radar.find((a) => a.label === 'Coaching Edge')?.opp, 58);
    const bowl = board.games.find((g) => g.id === 'bowl');
    assert.deepEqual(bowl.keys, [
      'Make Them Drive It',
      "Don't Let Him Buy the Down",
      "When It's Short, Run It",
    ]);
    assert.equal(bowl.howUFWins[0], bowl.swing[0].role);
    assert.equal(bowl.howUFWins[1], bowl.swing[1].role);
    assert.equal(bowl.howUFWins[2], bowl.swing[2].role);
    assert.equal(bowl.swing[0].name, 'Myles Graham');
    assert.equal(bowl.swing[1].name, 'Jayden Woods');
    assert.equal(bowl.swing[2].name, 'Jadan Baugh');
    assert.match(bowl.howUFWins[0], /96th in explosive-play rate/);
    assert.match(bowl.howUFWins[1], /contain lane become the first down/);
    assert.match(bowl.howUFWins[2], /Hand it to Baugh/);
    assert.match(bowl.film, /Make Them Drive It/);
    assert.ok(!bowl.keys.some((k) => /Take Away the Run|Keep Him in the Pocket|Stay Ahead of the Chains/i.test(k)));
    assert.equal(bowl.predPending, true);
    assert.equal(bowl.pred, '');
    assert.equal(bowl.predUF, 0);
    assert.equal(bowl.predOpp, 0);
    assert.ok(!bowl.radar);
  });

  it('Swing Impact restamps from official box form + this opponent', () => {
    const payload = scheduleBoard.toApiPayload();
    const baughOn = (id) => payload.games.find((g) => g.id === id)?.swing.find((s) => /baugh/i.test(s.name));
    assert.equal(baughOn('fau')?.impact, 92);
    assert.equal(baughOn('campbell')?.impact, 95);
    assert.equal(baughOn('auburn')?.impact, 93);
    assert.equal(baughOn('olemiss')?.impact, 95);
    assert.ok(baughOn('fau')?.impact < baughOn('campbell')?.impact);
    assert.ok(baughOn('auburn')?.impact < baughOn('olemiss')?.impact);
  });

  it('bundle path points at repo seed', () => {
    const p = scheduleBoard.resolveReadPath(2026);
    assert.ok(p.includes(path.join('data', 'schedule', '2026-season.json')));
  });

  it('memos getScheduleBoard so a second GET is cheap', () => {
    scheduleBoard.clearScheduleBoardCache();
    const first = scheduleBoard.getScheduleBoard(2026);
    const t0 = Date.now();
    const second = scheduleBoard.getScheduleBoard(2026);
    const ms = Date.now() - t0;
    assert.equal(second, first);
    const missouri = second.games.find((g) => g.id === 'missouri');
    assert.equal(missouri.ufPct, 71);
    assert.equal(missouri.predUF, 34);
    assert.equal(missouri.predOpp, 24);
    assert.ok(ms < 50, `second getScheduleBoard took ${ms}ms`);
  });

  it('loads the confirmed 2027 UF/SEC slate without invented kickoffs', () => {
    const board = scheduleBoard.getScheduleBoard(2027);
    assert.equal(board.season, 2027);
    const games = board.games.filter((g) => g.kind !== 'bye');
    const byes = board.games.filter((g) => g.kind === 'bye');
    assert.equal(games.length, 12);
    assert.equal(byes.length, 2);
    assert.deepEqual(
      games.map((g) => `${g.date.split(' · ')[0]} ${g.label}`),
      [
        'August 28, 2027 Aug 28 vs South Alabama',
        'September 4, 2027 Sep 4 vs Texas A&M',
        'September 11, 2027 Sep 11 vs Charleston Southern',
        'September 18, 2027 Sep 18 @ Mississippi State',
        'October 2, 2027 Oct 2 vs LSU',
        'October 9, 2027 Oct 9 @ Tennessee',
        'October 16, 2027 Oct 16 vs Kentucky',
        'October 30, 2027 Oct 30 vs Georgia',
        'November 6, 2027 Nov 6 @ South Carolina',
        'November 13, 2027 Nov 13 vs Arkansas',
        'November 20, 2027 Nov 20 @ Alabama',
        'November 27, 2027 Nov 27 vs FSU',
      ],
    );
    assert.deepEqual(
      byes.map((g) => g.date),
      ['September 25, 2027 · OFF', 'October 23, 2027 · OFF'],
    );
    for (const game of games) {
      assert.match(game.date, /TBD$/);
      assert.equal(game.tv, 'TBD');
      assert.equal(game.predPending, true);
      assert.equal(game.predUF, 0);
      assert.equal(game.predOpp, 0);
      assert.equal(
        game.tickets.official,
        'https://am.ticketmaster.com/gators/en/buy/FootballSeasonTicketWaitlist',
      );
    }
    assert.equal(games[0].venue, 'Ben Hill Griffin Stadium, Gainesville FL');
    assert.equal(games[3].venue, 'Davis Wade Stadium, Starkville MS');
    assert.equal(games[7].venue, 'Raymond James Stadium, Tampa FL');
    assert.equal(games[8].venue, 'Williams-Brice Stadium, Columbia SC');
    assert.equal(games[10].venue, 'Bryant-Denny Stadium, Tuscaloosa AL');
    assert.equal(games[11].venue, 'Ben Hill Griffin Stadium, Gainesville FL');
    const payload = scheduleBoard.toApiPayload(board);
    assert.equal(payload.currentGameId, undefined);
  });

  it('ReliaQuest Bowl tickets are the live Ticketmaster event', () => {
    const board = scheduleBoard.getScheduleBoard(2026);
    const bowl = board.games.find((g) => g.id === 'bowl');
    assert.equal(
      bowl.tickets.official,
      'https://www.ticketmaster.com/2026-reliaquest-bowl-sec-v-big-tampa-florida-12-31-2026/event/0D00656291C539A9',
    );
  });
});
