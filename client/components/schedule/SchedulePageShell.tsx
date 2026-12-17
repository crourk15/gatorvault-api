'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Container, Tabs } from '@/components/ui';
import { fetchScheduleGames, peekScheduleBoard } from '@/lib/schedule-api';
import {
  SCHEDULE_SECTION_META,
  SCHEDULE_SEASONS,
  gamesForSeason,
  getNextScheduleGame,
  getScheduleGameStatus,
  getSeasonModelSummary,
  groupGamesBySection,
  hasPostedFinal,
  toPremiumScheduleGame,
  type PremiumScheduleGame,
  type ScheduleGameStatus,
  type ScheduleSeason,
} from '@/lib/schedule-premium';
import { GameSection } from './GameSection';
import { HeroSchedule } from './HeroSchedule';
import { NextUpMatchup } from './NextUpMatchup';
import { SeasonModelStrip } from './SeasonModelStrip';

type Props = {
  defaultSeason?: ScheduleSeason;
};

export function SchedulePageShell({ defaultSeason = '2026' }: Props): React.ReactElement {
  const [season, setSeason] = useState<ScheduleSeason>(
    SCHEDULE_SEASONS.includes(defaultSeason) ? defaultSeason : '2026',
  );
  const [liveGames, setLiveGames] = useState<PremiumScheduleGame[] | null>(() =>
    peekScheduleBoard(Number(defaultSeason)).games.map(toPremiumScheduleGame),
  );

  useEffect(() => {
    let cancelled = false;
    const year = Number(season);
    setLiveGames(peekScheduleBoard(year).games.map(toPremiumScheduleGame));
    fetchScheduleGames(year)
      .then((raw) => {
        if (cancelled) return;
        setLiveGames(raw.map(toPremiumScheduleGame));
      })
      .catch(() => {
        /* keep peek / seed */
      });
    return () => {
      cancelled = true;
    };
  }, [season]);

  const games = useMemo(() => {
    if (liveGames && liveGames.length) return liveGames;
    return gamesForSeason(season);
  }, [season, liveGames]);

  const grouped = useMemo(() => groupGamesBySection(games), [games]);
  const nextGame = useMemo(() => getNextScheduleGame(games), [games]);
  const nextId = nextGame?.id ?? null;
  const seasonModel = useMemo(() => {
    if (!games.length) return null;
    if (games.some((game) => !game.isBye && !hasPostedFinal(game) && game.predPending)) {
      return null;
    }
    return getSeasonModelSummary(games);
  }, [games]);

  const statusById = useMemo(() => {
    const map: Record<string, ScheduleGameStatus> = {};
    for (const game of games) {
      map[game.id] = getScheduleGameStatus(game, nextId);
    }
    return map;
  }, [games, nextId]);

  return (
    <div className="gv-schedule-page gv-sched-page" data-testid="vault-schedule">
      <HeroSchedule
        season={season}
        subtitle={
          season === '2027'
            ? 'Confirmed dates from Florida and the SEC. Kickoff times and TV windows are not announced yet.'
            : 'War Room win probabilities, model lean scores, tickets, and Game Week for every matchup.'
        }
        primaryCta={
          season === '2027'
            ? {
                label: 'Season tickets',
                href: 'https://am.ticketmaster.com/gators/en/buy/FootballSeasonTicketWaitlist',
              }
            : { label: 'Buy Tickets', href: 'https://floridagators.com/tickets' }
        }
        secondaryCta={
          season === '2027'
            ? {
                label: 'Official schedule',
                href: 'https://floridagators.com/news/2026/12/16/florida-football-announces-2027-schedule',
              }
            : { label: 'Official schedule', href: 'https://floridagators.com/sports/football/schedule' }
        }
        hideCtas={Boolean(nextGame)}
      >
        {nextGame ? <NextUpMatchup game={nextGame} /> : null}
      </HeroSchedule>

      <Container className="gv-sched-page__body">
        {seasonModel ? <SeasonModelStrip model={seasonModel} /> : null}
        <div className="gv-sched-filters" data-testid="schedule-filters">
          <Tabs
            options={SCHEDULE_SEASONS.map((y) => ({ id: y, label: y }))}
            active={season}
            onChange={(id) => setSeason(id as ScheduleSeason)}
            aria-label="Season year"
          />
          <div className="gv-sched-legend" aria-label="Win probability legend">
            <span className="gv-sched-legend__item gv-sched-legend__item--favored">UF favored · 75%+</span>
            <span className="gv-sched-legend__item gv-sched-legend__item--tossup">Toss-up · 40–74%</span>
            <span className="gv-sched-legend__item gv-sched-legend__item--underdog">UF underdog · under 40%</span>
          </div>
        </div>

        {games.length === 0 ? (
          <p className="gv-sched-empty">The {season} schedule will be published soon.</p>
        ) : (
          SCHEDULE_SECTION_META.map((section) => (
            <GameSection
              key={section.id}
              title={section.title}
              description={section.description}
              games={grouped.get(section.id) ?? []}
              statusById={statusById}
            />
          ))
        )}
      </Container>
    </div>
  );
}
