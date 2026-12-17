import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SCHEDULE_GAMES, SCHEDULE_GAMES_2027 } from './schedule-data';
import {
  gamesForSeason,
  getNextScheduleGame,
  getScheduleGameStatus,
  hasPostedFinal,
  radarOpponentShort,
  toPremiumScheduleGame,
} from './schedule-premium';

describe('schedule-premium finals', () => {
  it('maps the official FAU final and box onto the schedule card', () => {
    const raw = SCHEDULE_GAMES.find((g) => g.id === 'fau');
    assert.ok(raw);
    const game = toPremiumScheduleGame(raw);
    assert.equal(game.finalUF, 66);
    assert.equal(game.finalOpp, 21);
    assert.equal(game.finalSource, 'official');
    assert.equal(
      game.boxScoreUrl,
      'https://floridagators.com/sports/football/stats/2026/florida-atlantic/boxscore/27903',
    );
    assert.equal(hasPostedFinal(game), true);
  });

  it('maps the official Campbell final onto the schedule card', () => {
    const raw = SCHEDULE_GAMES.find((g) => g.id === 'campbell');
    assert.ok(raw);
    const game = toPremiumScheduleGame(raw);
    assert.equal(game.finalUF, 52);
    assert.equal(game.finalOpp, 3);
    assert.equal(game.finalSource, 'official');
    assert.equal(hasPostedFinal(game), true);
  });

  it('maps the official Auburn final onto the schedule card', () => {
    const raw = SCHEDULE_GAMES.find((g) => g.id === 'auburn');
    assert.ok(raw);
    const game = toPremiumScheduleGame(raw);
    assert.equal(game.finalUF, 44);
    assert.equal(game.finalOpp, 39);
    assert.equal(game.finalSource, 'official');
    assert.equal(
      game.boxScoreUrl,
      'https://floridagators.com/sports/football/stats/2026/auburn/boxscore/27905',
    );
    assert.equal(hasPostedFinal(game), true);
  });

  it('maps the official South Carolina final onto the schedule card', () => {
    const raw = SCHEDULE_GAMES.find((g) => g.id === 'scar');
    assert.ok(raw);
    const game = toPremiumScheduleGame(raw);
    assert.equal(game.finalUF, 19);
    assert.equal(game.finalOpp, 38);
    assert.equal(game.finalSource, 'official');
    assert.equal(hasPostedFinal(game), true);
  });

  it('maps the official Texas final onto the schedule card', () => {
    const raw = SCHEDULE_GAMES.find((g) => g.id === 'texas');
    assert.ok(raw);
    const game = toPremiumScheduleGame(raw);
    assert.equal(game.finalUF, 27);
    assert.equal(game.finalOpp, 24);
    assert.equal(game.finalSource, 'official');
    assert.equal(hasPostedFinal(game), true);
  });

  it('maps the official Missouri final onto the schedule card', () => {
    const raw = SCHEDULE_GAMES.find((g) => g.id === 'missouri');
    assert.ok(raw);
    const game = toPremiumScheduleGame(raw);
    assert.equal(game.finalUF, 17);
    assert.equal(game.finalOpp, 45);
    assert.equal(game.finalSource, 'official');
    assert.equal(hasPostedFinal(game), true);
  });

  it('opens Auburn Game Week once Campbell has a posted final after kick', () => {
    const games = SCHEDULE_GAMES.map(toPremiumScheduleGame);
    const beforeKick = new Date('2026-09-06T12:00:00-04:00');
    assert.equal(getNextScheduleGame(games, beforeKick)?.id, 'campbell');

    const insideOldHold = new Date('2026-09-12T22:18:00-04:00');
    assert.equal(getNextScheduleGame(games, insideOldHold)?.id, 'auburn');
    assert.equal(
      getScheduleGameStatus(games.find((g) => g.id === 'campbell')!, 'auburn', insideOldHold),
      'past',
    );

    const nextWeek = new Date('2026-09-13T12:00:00-04:00');
    assert.equal(getNextScheduleGame(games, nextWeek)?.id, 'auburn');
  });

  it('opens Ole Miss Game Week once Auburn has a posted final after kick', () => {
    const games = SCHEDULE_GAMES.map(toPremiumScheduleGame);
    const afterWhistle = new Date('2026-09-20T00:30:00-04:00');
    assert.equal(getNextScheduleGame(games, afterWhistle)?.id, 'olemiss');
    assert.equal(
      getScheduleGameStatus(games.find((g) => g.id === 'auburn')!, 'olemiss', afterWhistle),
      'past',
    );
  });

  it('Matchup Edge legend uses FSU not Florida for Florida State', () => {
    assert.equal(radarOpponentShort('fsu', 'Florida State Seminoles'), 'FSU');
    assert.equal(radarOpponentShort('', 'Florida State Seminoles'), 'FSU');
    assert.equal(radarOpponentShort('fsu', 'FSU'), 'FSU');
    assert.equal(radarOpponentShort('fau', 'FAU Owls'), 'FAU');
    assert.equal(radarOpponentShort('scar', 'South Carolina Gamecocks'), 'SC');
    assert.equal(radarOpponentShort('olemiss', 'Ole Miss Rebels'), 'MISS');
    assert.equal(radarOpponentShort('bowl', 'Nebraska'), 'NEB');
    const bowl = SCHEDULE_GAMES.find((g) => g.id === 'bowl');
    assert.equal(bowl?.opp, 'Nebraska');
    assert.equal(toPremiumScheduleGame(bowl!).homeOrAway, 'neutral');
    assert.equal(toPremiumScheduleGame(bowl!).opponentShort, 'NEB');
    const fsu = SCHEDULE_GAMES.find((g) => g.id === 'fsu');
    assert.equal(fsu?.opp, 'FSU');
    assert.equal(String(fsu?.opp || '').split(/\s+/)[0], 'FSU');
    for (const g of SCHEDULE_GAMES) {
      if (g.kind === 'bye') continue;
      const label = radarOpponentShort(g.id, g.opp);
      assert.notEqual(label, 'Florida', `${g.id} legend must not read Florida`);
      assert.notEqual(label.toLowerCase(), 'florida');
      assert.notEqual(String(g.opp || '').split(/\s+/)[0], 'Florida', `${g.id} first word must not be Florida`);
    }
  });

  it('opens Texas Game Week once South Carolina has a posted final after kick', () => {
    const games = SCHEDULE_GAMES.map(toPremiumScheduleGame);
    const afterWhistle = new Date('2026-10-11T12:00:00-04:00');
    assert.equal(getNextScheduleGame(games, afterWhistle)?.id, 'texas');
    assert.equal(
      getScheduleGameStatus(games.find((g) => g.id === 'scar')!, 'texas', afterWhistle),
      'past',
    );
  });

  it('2027 cards keep TBD kickoffs, waitlist tickets, and no Game Week yet', () => {
    const games = gamesForSeason('2027');
    assert.equal(games.filter((g) => !g.isBye).length, 12);
    const usa = games.find((g) => g.id === 'usa');
    assert.equal(usa?.date, 'August 28, 2027');
    assert.equal(usa?.time, 'TBD');
    assert.equal(usa?.tvNetwork, 'TBD');
    assert.equal(usa?.predPending, true);
    assert.equal(usa?.intelUrl, '');
    assert.equal(usa?.ticketVendors[0]?.name, 'Waitlist');
    assert.match(String(usa?.ticketVendors[0]?.url), /FootballSeasonTicketWaitlist/);
    const uga = games.find((g) => g.id === 'uga-tampa');
    assert.equal(uga?.homeOrAway, 'neutral');
    assert.equal(uga?.stadium, 'Raymond James Stadium, Tampa FL');
    const fsu = games.find((g) => g.id === 'fsu-home');
    assert.equal(fsu?.homeOrAway, 'vs');
    assert.equal(radarOpponentShort('fsu-home', 'Florida State Seminoles'), 'FSU');
    const now = new Date('2027-08-01T12:00:00-04:00');
    assert.equal(getNextScheduleGame(games, now), null);
    for (const raw of SCHEDULE_GAMES_2027) {
      if (raw.kind === 'bye') continue;
      assert.match(raw.date, /TBD$/);
      assert.equal(raw.predPending, true);
    }
  });

  it('ReliaQuest Bowl ticket vendor is Ticketmaster, not a marketplace search', () => {
    const bowl = toPremiumScheduleGame(SCHEDULE_GAMES.find((g) => g.id === 'bowl')!);
    assert.equal(bowl.ticketVendors[0]?.id, 'official');
    assert.match(String(bowl.ticketVendors[0]?.url), /ticketmaster\.com\/2026-reliaquest-bowl/);
  });
});
