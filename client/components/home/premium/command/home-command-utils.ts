import type { RecruitingSnapshot } from '@/lib/vault-home-api';
import type { StaffDashboardResponse } from '@/lib/staff-api';
import type { RecruitingBoardResponse, RecruitingBoardPlayer } from '@/lib/recruiting-board-api';
import type { FutureCastHomeResponse } from '@/lib/futurecast-home-api';
import type { FeedPrediction } from '@/lib/predictions-api';
import type { LivePanelProps } from '@/lib/gatornation-live-types';
import type { BeatIntelItem, HighPriorityIntelItem } from '@/lib/recruiting-ui-api';
import type { FlipWatchRow, MovementNarrativeRow, VisitRecapRow } from '@/lib/futurecast-high-priority-api';
import type { MovementIntelResponse } from '@/lib/movement-intel-types';
import { movementDelta7d } from '@/lib/movement-intel-types';
import { getFeaturedUfGame, parseScheduleKickoff } from '@/lib/gators-live';
import { isBowlPending, lockBroadcastWindow, SCHEDULE_GAMES, type ScheduleGame } from '@/lib/schedule-data';
import { radarOpponentShort } from '@/lib/schedule-premium';

/** Same as the schedule board — Cocktail Party + Doak. Not every SEC road game. */
const RIVAL_OPPONENT_IDS = new Set(['fsu', 'uga']);

function lastScheduleGame(pool: ScheduleGame[]): ScheduleGame | undefined {
  for (let i = pool.length - 1; i >= 0; i -= 1) {
    if (pool[i]?.kind !== 'bye') return pool[i];
  }
  return pool[0];
}

function nextHomeGame(now = new Date(), games?: ScheduleGame[]) {
  const pool = games?.length ? games : SCHEDULE_GAMES;
  return getFeaturedUfGame(now, pool) || lastScheduleGame(pool);
}

function kickoffIsoForGame(dateStr: string): string {
  const kick = parseScheduleKickoff(dateStr);
  return kick ? kick.toISOString() : '';
}

/** Live next-kickoff ISO — not a hardcoded FAU date. */
export function nextGameKickoffIso(now = new Date()): string {
  const game = nextHomeGame(now);
  return game ? kickoffIsoForGame(game.date) : '';
}

/** @deprecated Use nextGameKickoffIso() — value is computed at module load. */
export const NEXT_GAME_KICKOFF_ISO = nextGameKickoffIso();

export type MetricTrend = 'up' | 'down' | 'stable';

export type HomeMetricBlock = {
  label: string;
  value: string;
  trend: MetricTrend;
  trendLabel: string;
  sparkline: number[];
};

export type HomeGameDayView = {
  gameId: string;
  opponent: string;
  opponentShort: string;
  dateLabel: string;
  venue: string;
  kickoffIso: string;
  isRival: boolean;
  pendingBowl?: boolean;
};

export type HomeRecruitingMetricsView = {
  classRank: string;
  blueChip: string;
  commits: string;
  avgRating: string;
  updatedLabel: string;
  blocks: HomeMetricBlock[];
};

export type HomeFutureCastTargetView = {
  id: string;
  name: string;
  position: string;
  ufPercent: string;
  ufPctNum: number;
  tag: string;
  movement: MetricTrend;
};

export type HomeBeatPostView = {
  id: string;
  writerName: string;
  outlet: string;
  text: string;
  timestamp: string;
  xUrl: string;
  badge?: string;
};

function trendFromDelta(delta: number): MetricTrend {
  if (delta > 0) return 'up';
  if (delta < 0) return 'down';
  return 'stable';
}

function trendLabel(trend: MetricTrend): string {
  if (trend === 'up') return '↑ Rising';
  if (trend === 'down') return '↓ Falling';
  return '→ Stable';
}

function buildSparkline(base: number, trend: MetricTrend): number[] {
  const points = 7;
  const values: number[] = [];
  for (let i = 0; i < points; i += 1) {
    const progress = i / (points - 1);
    const drift = trend === 'up' ? progress * 12 : trend === 'down' ? (1 - progress) * 12 : 0;
    values.push(Math.max(0, Math.round(base - 6 + drift + (i % 2 === 0 ? 1 : 0))));
  }
  return values;
}

function futureCastTag(pct: number): string {
  if (pct >= 70) return 'Lean UF';
  if (pct >= 34) return 'Battle';
  return 'Lean Elsewhere';
}

function parseUfPct(player: RecruitingBoardPlayer): number {
  const raw = player.ufProbability;
  if (raw == null || !Number.isFinite(Number(raw))) return 0;
  const num = Number(raw);
  return Math.min(100, Math.max(0, Math.round(num <= 1 ? num * 100 : num)));
}

function boardPlayers(board: RecruitingBoardResponse | null): RecruitingBoardPlayer[] {
  if (!board) return [];
  if (board.players?.length) return board.players;
  const fromTiers = board.tiers?.flatMap((tier) => tier.players) ?? [];
  if (fromTiers.length) return fromTiers;
  return [...(board.targets ?? []), ...(board.commits ?? [])];
}

function avgRating(players: RecruitingBoardPlayer[]): number | null {
  const ratings = players
    .map((p) => p.rating ?? p.displayRating ?? p.vaultGrade)
    .filter((v): v is number => v != null && Number.isFinite(Number(v)));
  if (!ratings.length) return null;
  return ratings.reduce((sum, v) => sum + Number(v), 0) / ratings.length;
}

function blueChipPct(players: RecruitingBoardPlayer[]): number | null {
  if (!players.length) return null;
  const blue = players.filter((p) => (p.stars ?? 0) >= 4).length;
  return Math.round((blue / players.length) * 100);
}

export function opponentInitials(opponent: string): string {
  const parts = opponent.replace(/[^a-zA-Z\s]/g, '').trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return opponent.slice(0, 3).toUpperCase();
}

export function avatarInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function buildGameDayView(now = new Date(), games?: ScheduleGame[]): HomeGameDayView {
  const game = nextHomeGame(now, games);
  if (!game) {
    return {
      gameId: '',
      opponent: '',
      opponentShort: '',
      dateLabel: '',
      venue: '',
      kickoffIso: '',
      isRival: false,
      pendingBowl: false,
    };
  }
  const pendingBowl = isBowlPending(game);
  return {
    gameId: game.id,
    opponent: pendingBowl ? 'TBD' : game.opp,
    opponentShort: pendingBowl ? 'TBD' : radarOpponentShort(game.id, game.opp),
    dateLabel: pendingBowl ? 'Assignment Sunday, December 6' : game.date,
    venue: pendingBowl ? '' : game.venue,
    kickoffIso: kickoffIsoForGame(game.date),
    isRival: RIVAL_OPPONENT_IDS.has(game.id),
    pendingBowl,
  };
}

export type HomeTrustTickerInput = {
  hubTicker: string[];
  hpIntel: HighPriorityIntelItem[];
  movement: MovementIntelResponse | null;
  flipWatch?: FlipWatchRow[];
  visitRecap?: VisitRecapRow[];
  movementNarratives?: MovementNarrativeRow[];
  /** Freeze game-week chips in tests. Live home uses now. */
  now?: Date;
};

const HOME_TICKER_FALLBACKS = [
  'Live recruiting pulse warming — check back in a moment',
  'FutureCast leans UF for multiple blue-chip targets',
  'Staff locked in for summer evals and camps',
  'GatorNation Live — real-time pulse from the Swamp',
] as const;

function isGenericClassPulse(text: string): boolean {
  return /class trending nationally/i.test(text) || /^Blue chip % at\b/i.test(text);
}

function isClassMetricPulse(text: string): boolean {
  const t = String(text || '').trim();
  if (!t) return false;
  if (/class trending nationally/i.test(t)) return true;
  if (/^\d+\s+(commits|signees)\s+locked\b/i.test(t)) return true;
  if (/^Blue chip % at\b/i.test(t)) return true;
  return false;
}

function isThinFloridaProcessPulse(text: string): boolean {
  const t = String(text || '').trim();
  if (!t) return false;
  return /(?:—|-)\s*Florida process\.?$/i.test(t) || /^Florida process\.?$/i.test(t);
}

function isGameWeekPulse(text: string): boolean {
  const t = String(text || '').trim();
  if (!t) return false;
  if (/^Expected visitors\b/i.test(t) || /^Visitors —/i.test(t) || /^Season —/i.test(t) || /^News —/i.test(t)) {
    return false;
  }
  return (
    /^Game\b/i.test(t) ||
    /^Game Week\b/i.test(t) ||
    /^LIVE — Florida vs\b/i.test(t) ||
    /^Up next — /i.test(t) ||
    /^[A-Za-z].+\s(Saturday|Sunday|Friday|Thursday)\s—/.test(t)
  );
}

function shortenOpponentName(opp: string): string {
  const name = String(opp || '')
    .replace(/\s+Rebels$/i, '')
    .replace(/\s+Tigers$/i, '')
    .replace(/\s+Bulldogs$/i, '')
    .replace(/\s+Crimson Tide$/i, '')
    .replace(/\s+Seminoles$/i, '')
    .replace(/\s+Gamecocks$/i, '')
    .replace(/\s+Longhorns$/i, '')
    .replace(/\s+Sooners$/i, '')
    .replace(/\s+Wildcats$/i, '')
    .replace(/\s+Commodores$/i, '')
    .replace(/\s+Gators$/i, '')
    .replace(/\s+Owls$/i, '')
    .replace(/\s+Camels$/i, '')
    .trim();
  if (/^fsu$/i.test(name)) return 'Florida State';
  return name;
}

export type HomeNowWeekPillar = {
  key: string;
  label: string;
  items: string[];
};

export function isWeeklyNowPillarLine(text: string): boolean {
  return /^(Game|Visitors|Road|Season|News|Live|Game Week)\s+[—-]/.test(String(text || '').trim());
}

export function parseWeeklyNowPillars(lines: string[]): HomeNowWeekPillar[] {
  const pillars: HomeNowWeekPillar[] = [];
  for (const raw of Array.isArray(lines) ? lines : []) {
    const t = String(raw || '').trim();
    const m = t.match(/^(Game|Visitors|Road|Season|News|Live|Game Week)\s+[—-]\s+(.+)$/i);
    if (!m) continue;
    const rawLabel = m[1];
    const label = /^Game Week$/i.test(rawLabel)
      ? 'Game'
      : rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1).toLowerCase();
    const item = m[2].trim();
    const key = label.toLowerCase();
    const existing = pillars.find((p) => p.key === key);
    if (existing) {
      if (item && !existing.items.includes(item)) existing.items.push(item);
    } else {
      pillars.push({ key, label, items: item ? [item] : [] });
    }
  }
  return pillars;
}

/** Bundled this-week Swamp names so first paint can tick before /hub/ticker. */
const WEEKLY_NOW_VISITORS_BY_GAME: Record<string, string[]> = {
  olemiss: [
    'Easton Royal',
    'Brysen Wright',
    'Antonio Thomas Jr.',
    'Tyzon Swann',
    'Madoxx Davis',
    'Jayden Bell',
    'Giovanni Tuggle',
    'CJ Craig-James',
    'Dion Edwards',
    'Merrick Ham',
    'Xander Edwards',
    'Omari Lawson',
    'J.C. Wessel',
    'Shamar Evans',
    'Ty Winn',
    'Jaxon Flowers',
    'Izayah Vickers',
    'Anthony Howard Jr.',
    'Hudson West',
    'Anthony Turner',
    'Cooper Martenson',
    'Josiah Taylor',
  ],
};

function isWeeklyNowNeutral(game: { venue?: string; label?: string } | null | undefined): boolean {
  const blob = `${game?.venue || ''} ${game?.label || ''}`;
  return /mercedes|atlanta|neutral|raymond james|tampa|reliaquest/i.test(blob);
}

function isWeeklyNowHomeGame(game: { venue?: string; label?: string } | null | undefined): boolean {
  if (isWeeklyNowNeutral(game)) return false;
  const venue = String(game?.venue || '');
  const label = String(game?.label || '');
  if (/@/.test(label) || /\bat\b/i.test(label)) return false;
  if (/gainesville|swamp|hill griffin/i.test(venue)) return true;
  return /\bvs\b/i.test(label);
}

function isWeeklyNowSecOpponent(game: { id?: string; opp?: string; label?: string } | null | undefined): boolean {
  const blob = `${game?.id || ''} ${game?.opp || ''} ${game?.label || ''}`;
  return /ole\s*miss|georgia|alabama|auburn|texas a&m|oklahoma|\blsu\b|tennessee|kentucky|missouri|south carolina|vanderbilt|arkansas|mississippi state|\btexas\b/i.test(
    blob
  );
}

function weeklyNowSeasonRecord(now: Date): { wins: number; losses: number } {
  const nowMs = now.getTime();
  let wins = 0;
  let losses = 0;
  for (const g of SCHEDULE_GAMES) {
    if (!g || g.kind === 'bye') continue;
    const uf = Number(g.finalUF);
    const opp = Number(g.finalOpp);
    if (!Number.isFinite(uf) || !Number.isFinite(opp)) continue;
    const kick = parseScheduleKickoff(g.date);
    if (kick && kick.getTime() > nowMs) continue;
    if (uf > opp) wins += 1;
    else if (uf < opp) losses += 1;
  }
  return { wins, losses };
}

function weeklyNowFirstSecHome(
  now: Date,
  current: { id?: string; date?: string; venue?: string; label?: string; opp?: string } | null | undefined
): boolean {
  if (!current || !isWeeklyNowHomeGame(current) || !isWeeklyNowSecOpponent(current)) return false;
  const nowMs = now.getTime();
  const currentKick = parseScheduleKickoff(String(current.date || ''));
  for (const g of SCHEDULE_GAMES) {
    if (!g || g.kind === 'bye') continue;
    if (String(g.id || '') === String(current.id || '')) continue;
    if (!isWeeklyNowHomeGame(g) || !isWeeklyNowSecOpponent(g)) continue;
    const kick = parseScheduleKickoff(g.date);
    const posted = Number.isFinite(Number(g.finalUF)) && Number.isFinite(Number(g.finalOpp));
    if (posted && kick && kick.getTime() < nowMs) continue;
    if (kick && currentKick && kick.getTime() < currentKick.getTime()) return false;
  }
  return true;
}

function stripWeeklyNowPrefix(text: string): string {
  return String(text || '')
    .replace(/^(Game|Visitors|Road|Season|News|Live|Game Week|Up next)\s+[—-]\s+/i, '')
    .trim();
}

function weekdayForKick(kick: Date): string {
  return kick.toLocaleDateString('en-US', {
    weekday: 'long',
    timeZone: 'America/New_York',
  });
}

/**
 * Local Game / Visitors / Season so TestFlight never first-paints the old
 * one-line `Game — Ole Miss in the Swamp · ABC` list. Live nowWeek replaces this.
 */
export function buildLocalWeeklyNowWeek(now = new Date()): HomeNowWeekPillar[] {
  const game = nextHomeGame(now);
  const gameStory = buildHomeNowGameStory(now);
  if (!gameStory || !game) return [];
  const kick = parseScheduleKickoff(game.date);
  const weekday = kick ? weekdayForKick(kick) : 'Saturday';
  const live = /^LIVE\s+[—-]/i.test(gameStory);
  const gameItem = stripWeeklyNowPrefix(gameStory);
  const pillars: HomeNowWeekPillar[] = [
    {
      key: live ? 'live' : 'game',
      label: live ? 'Live' : 'Game',
      items: gameItem ? [gameItem] : [],
    },
  ];
  const home = isWeeklyNowHomeGame(game);
  const names = WEEKLY_NOW_VISITORS_BY_GAME[String(game.id || '')] || [];
  if (isBowlPending(game)) {
    pillars.push({
      key: 'news',
      label: 'News',
      items: ['Florida 26, FSU 10'],
    });
  } else if (isWeeklyNowNeutral(game)) {
    const place = String(game.venue || 'Atlanta').split(',')[0].trim() || 'Atlanta';
    pillars.push({
      key: 'road',
      label: 'Road',
      items: [`${place} this ${weekday}`],
    });
  } else if (home) {
    pillars.push({
      key: 'visitors',
      label: 'Visitors',
      items: names.length ? names : [`home this ${weekday}`],
    });
  } else {
    pillars.push({
      key: 'road',
      label: 'Road',
      items: [`on the road this ${weekday}`],
    });
  }
  const { wins, losses } = weeklyNowSeasonRecord(now);
  const standing = String(game.id || '') === 'bowl'
    ? `${wins}-${losses} heading into the bowl`
    : weeklyNowFirstSecHome(now, game)
      ? `${wins}-${losses} first SEC home ${weekday}`
      : isWeeklyNowSecOpponent(game) && home
        ? `${wins}-${losses} SEC home ${weekday}`
        : `${wins}-${losses} heading into ${weekday}`;
  pillars.push({ key: 'season', label: 'Season', items: [standing] });
  return pillars.filter((row) => row.label && row.items.length).slice(0, 3);
}

/** Live API → parsed ticker lines → last-good → local week. Never a single Game ABC lead. */
export function resolveHomeNowWeekPillars(
  nowWeek: HomeNowWeekPillar[] | undefined,
  stories: string[],
  now = new Date()
): HomeNowWeekPillar[] {
  const live = usableHomeNowWeek(nowWeek);
  if (live.length >= 2) return live;
  const parsed = parseWeeklyNowPillars(stories);
  if (parsed.length >= 2) return parsed.slice(0, 3);
  const lastGood = peekLastGoodNowWeek();
  if (lastGood.length >= 2) return lastGood;
  return buildLocalWeeklyNowWeek(now);
}

const LAST_GOOD_NOW_WEEK_KEY = 'gv-home-now-week-last-good';
const RETIRED_NOW_TICK_RE = /1\.0\.29/i;
/** Last-week pledge / false commits cannot own this week's NOW News. */
const STALE_NOW_NEWS_RE =
  /cyion\s+smith|lorenzo\s+mcmullen|samuel\s+bailey|florida 7,\s*oklahoma 23|moreno\s+fisher|florida 21,\s*kentucky 14|florida 34,\s*vanderbilt 27|terrance\s+grant/i;
const MISSOURI_ESPN_NOW_RE = /missouri[\s\S]{0,80}espn|espn[\s\S]{0,80}missouri|faurot[\s\S]{0,40}espn/i;
/** Posted South Carolina final — last-good Swamp / 4-1 must not beat this week. */
const LEFTOVER_MISSOURI_NOW_RE =
  /missouri|faurot|4-0 heading into saturday|samuel\s+bailey|south carolina|4-1\s*·\s*sec home|12:45/i;
const LEFTOVER_SC_WINDOW_RE = /abc or sec network|12:00\s*[–-]\s*1:00/i;
/** Posted Texas final — last-good noon at DKR / 4-2 must not beat this week. */
const LEFTOVER_TEXAS_NOW_RE =
  /texas at dkr|dkr-texas|4-2 heading into saturday|12:00\s*pm\s*·\s*abc|easton royal flips to florida/i;
/** Posted Georgia final — last-good Atlanta / 5-2 must not beat this week. */
const LEFTOVER_GEORGIA_NOW_RE =
  /georgia at mercedes|mercedes-benz|5-2 heading into saturday|florida 27,\s*texas 24/i;
/** Posted Oklahoma final — last-good Swamp / 5-3 must not beat Kentucky week. */
const LEFTOVER_OKLAHOMA_NOW_RE =
  /oklahoma in the swamp|7:45 pm · sec network|5-3\s*·\s*sec home saturday|florida 8,\s*georgia 27/i;
const LEFTOVER_KENTUCKY_NOW_RE =
  /kentucky at kroger|kroger field|6:15 pm · espn|5-4 heading into saturday|florida 7,\s*oklahoma 23|moreno fisher/i;
const LEFTOVER_VANDERBILT_NOW_RE =
  /vanderbilt|live — florida vs|6-4 heading|6-4\s*·\s*sec home saturday|florida 21,\s*kentucky 14/i;
const LEFTOVER_FSU_NOW_RE =
  /florida state at doak|doak campbell|7-4 heading into friday|assignment sunday|bowl — assignment|florida 26,\s*fsu 10/i;
const BOWL_NOW_GAME = 'Nebraska at Raymond James Stadium — 12:00 PM · ESPN';
const BOWL_NOW_ROAD = 'Raymond James Stadium this Thursday';
/** Do not use "update in the App Store" — shipped 1.0.33/1.0.34 JS still strips that phrase. */
const IOS_UPDATE_TICK = '1.0.35 is live in the App Store';
const BOWL_NOW_SEASON = '8-4 heading into the bowl';
const BOWL_NOW_NEWS = 'Florida 26, FSU 10';
const BOWL_SEASON_ITEMS = [IOS_UPDATE_TICK, BOWL_NOW_SEASON];

function pinMissouriAbcTick(text: string): string {
  const t = lockBroadcastWindow(text);
  if (!MISSOURI_ESPN_NOW_RE.test(t)) return t;
  return t.replace(/\bESPN\b/g, 'ABC');
}

function nowWeekBlob(rows: HomeNowWeekPillar[]): string {
  return rows
    .map((row) => `${row.key} ${row.label} ${(row.items || []).join(' ')}`)
    .join(' ');
}

function isLeftoverNowBlob(blob: string): boolean {
  return (
    LEFTOVER_MISSOURI_NOW_RE.test(blob) ||
    LEFTOVER_SC_WINDOW_RE.test(blob) ||
    LEFTOVER_TEXAS_NOW_RE.test(blob) ||
    LEFTOVER_GEORGIA_NOW_RE.test(blob) ||
    LEFTOVER_OKLAHOMA_NOW_RE.test(blob) ||
    LEFTOVER_KENTUCKY_NOW_RE.test(blob) ||
    LEFTOVER_VANDERBILT_NOW_RE.test(blob) ||
    LEFTOVER_FSU_NOW_RE.test(blob)
  );
}

function bowlNowWeek(): HomeNowWeekPillar[] {
  return [
    { key: 'game', label: 'Game', items: [BOWL_NOW_GAME] },
    { key: 'road', label: 'Road', items: [BOWL_NOW_ROAD] },
    { key: 'season', label: 'Season', items: BOWL_SEASON_ITEMS.slice() },
  ];
}

function pinLeftoverMissouriNowWeek(rows: HomeNowWeekPillar[]): HomeNowWeekPillar[] {
  const blob = nowWeekBlob(rows);
  if (!rows.length || !isLeftoverNowBlob(blob)) return rows;
  return bowlNowWeek();
}

function pinLeftoverMissouriTickerLines(lines: string[]): string[] {
  const next = (Array.isArray(lines) ? lines : []).map((s) => String(s || '').trim()).filter(Boolean);
  const text = next.join(' ');
  if (!next.length || !isLeftoverNowBlob(text)) return next;
  return [`Game — ${BOWL_NOW_GAME}`, `Road — ${BOWL_NOW_ROAD}`, ...BOWL_SEASON_ITEMS.map((s) => `Season — ${s}`)];
}

let lastGoodNowWeekMemory: HomeNowWeekPillar[] | null = null;

export function isRetiredHomeNowTick(text: string): boolean {
  const t = String(text || '');
  if (RETIRED_NOW_TICK_RE.test(t)) return true;
  return STALE_NOW_NEWS_RE.test(t);
}

function pinBaileyNowNewsItems(items: string[]): string[] {
  const next = items.map((s) => String(s || '').trim()).filter(Boolean);
  if (next.some((s) => STALE_NOW_NEWS_RE.test(s))) return [BOWL_NOW_NEWS];
  return next.filter((s) => !isRetiredHomeNowTick(s));
}

function pinBaileyNowNewsLines(lines: string[]): string[] {
  return lines.map((line) => {
    const text = String(line || '');
    if (/^News — /i.test(text) && STALE_NOW_NEWS_RE.test(text)) {
      return `News — ${BOWL_NOW_NEWS}`;
    }
    return text;
  });
}

export function usableHomeNowWeek(nowWeek?: HomeNowWeekPillar[] | null): HomeNowWeekPillar[] {
  const rows = (Array.isArray(nowWeek) ? nowWeek : [])
    .map((row) => {
      const key = String(row?.key || row?.label || '')
        .trim()
        .toLowerCase();
      const label = String(row?.label || '').trim();
      const rawItems = (row?.items || []).map((s) => String(s || '').trim()).filter(Boolean);
      const isNews = key === 'news' || label === 'News';
      if (isNews && rawItems.some((s) => STALE_NOW_NEWS_RE.test(s))) {
        return { key: 'news', label: 'News', items: [BOWL_NOW_NEWS] };
      }
      return {
        key,
        label,
        items: (isNews ? pinBaileyNowNewsItems(rawItems) : rawItems.filter((s) => !isRetiredHomeNowTick(s))).map(
          pinMissouriAbcTick
        ),
      };
    })
    .filter((row) => row.label && row.items.length);
  if (!rows.some((row) => row.key === 'season' || row.label === 'Season')) {
    const localSeason = buildLocalWeeklyNowWeek().find((row) => row.key === 'season');
    if (localSeason) rows.push(localSeason);
  }
  return pinLeftoverMissouriNowWeek(rows.slice(0, 3));
}

export function peekLastGoodNowWeek(): HomeNowWeekPillar[] {
  const fromMemory = usableHomeNowWeek(lastGoodNowWeekMemory);
  if (fromMemory.length >= 2) return fromMemory;
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(LAST_GOOD_NOW_WEEK_KEY);
    if (!raw) return [];
    const parsed = usableHomeNowWeek(JSON.parse(raw) as HomeNowWeekPillar[]);
    if (parsed.length < 2) return [];
    lastGoodNowWeekMemory = parsed;
    return parsed;
  } catch {
    return [];
  }
}

export function writeLastGoodNowWeek(nowWeek: HomeNowWeekPillar[]): HomeNowWeekPillar[] {
  const usable = usableHomeNowWeek(nowWeek);
  if (usable.length < 2) return usable;
  lastGoodNowWeekMemory = usable;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(LAST_GOOD_NOW_WEEK_KEY, JSON.stringify(usable));
    } catch {
      /* quota / private mode */
    }
  }
  return usable;
}

/** First paint — last live week, then this-week local slate. Never class-rank seed. */
export function resolveInitialHomeNowWeek(now = new Date()): HomeNowWeekPillar[] {
  const last = peekLastGoodNowWeek();
  if (last.length >= 2) return last;
  return buildLocalWeeklyNowWeek(now);
}

/** Empty / thin ticker packs must not wipe a painted week. */
export function applyHomeNowWeekPack(
  incoming: HomeNowWeekPillar[] | undefined,
  current: HomeNowWeekPillar[]
): HomeNowWeekPillar[] {
  const live = usableHomeNowWeek(incoming);
  if (live.length >= 2) return writeLastGoodNowWeek(live);
  const keep = usableHomeNowWeek(current);
  if (keep.length >= 2) return keep;
  const last = peekLastGoodNowWeek();
  if (last.length >= 2) return last;
  return current;
}

/**
 * Keep the weekly Game / Visitors / Season lines.
 * Do not fall back to hub-bundle class-rank seed when the ticker flaps.
 */
export function applyHomeNowTickerPack(liveItems: string[] | undefined, currentItems: string[]): string[] {
  const clean = (items: string[] | undefined) =>
    pinLeftoverMissouriTickerLines(
      pinBaileyNowNewsLines(
        (Array.isArray(items) ? items : [])
          .map((s) => lockBroadcastWindow(String(s || '').trim()))
          .filter(Boolean)
      )
    );
  const live = clean(liveItems);
  const current = clean(currentItems);
  if (live.filter(isWeeklyNowPillarLine).length >= 2) return live;
  if (current.filter(isWeeklyNowPillarLine).length >= 2) return current;
  return current.length ? current : live;
}

export function homeNowWeekToTickerLines(pillars: HomeNowWeekPillar[]): string[] {
  return usableHomeNowWeek(pillars).flatMap((row) =>
    row.items.map((item) => `${row.label} — ${item}`)
  );
}

export function __resetLastGoodNowWeekForTest(): void {
  lastGoodNowWeekMemory = null;
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(LAST_GOOD_NOW_WEEK_KEY);
  } catch {
    /* ignore */
  }
}

/** This-week slate chip — Home NOW must move with the opponent, not sit on #8. */
export function buildHomeNowGameStory(now = new Date()): string | null {
  const game = nextHomeGame(now);
  if (!game || game.kind === 'bye' || String(game.id || '').startsWith('bye')) return null;
  if (isBowlPending(game)) {
    return 'Bowl — assignment Sunday, Dec 6';
  }
  if (String(game.id || '') === 'bowl') {
    const bowlOpp = shortenOpponentName(game.opp) || 'the opponent';
    const bowlVenue = String(game.venue || '').split(',')[0].trim();
    const clock = (() => {
      const m = String(game.date || '').match(/(\d{1,2}:\d{2})\s*(AM|PM)/i);
      return m ? `${m[1]} ${m[2].toUpperCase()}` : '';
    })();
    const tvRaw = lockBroadcastWindow(game.tv);
    const tv = tvRaw && !/^(TBD|—|-)$/i.test(tvRaw) ? tvRaw : '';
    let line = bowlVenue ? `${bowlOpp} at ${bowlVenue}` : `ReliaQuest Bowl vs ${bowlOpp}`;
    if (clock) line += ` — ${clock}`;
    if (tv) line += ` · ${tv}`;
    return line;
  }
  const kick = parseScheduleKickoff(game.date);
  if (!kick) return null;
  const nowMs = now.getTime();
  const kickMs = kick.getTime();
  if (Number.isFinite(Number(game.finalUF)) && Number.isFinite(Number(game.finalOpp)) && nowMs > kickMs) {
    return null;
  }
  const opp = shortenOpponentName(game.opp) || 'the opponent';
  const venue = String(game.venue || '');
  const home = /gainesville|swamp|hill griffin/i.test(venue);
  const where = home ? 'in the Swamp' : venue ? `at ${venue.split(',')[0].trim()}` : '';
  const tvRaw = lockBroadcastWindow(game.tv);
  const tv = tvRaw && !/^(TBD|—|-)$/i.test(tvRaw) ? tvRaw : '';
  const dateRaw = String(game.date || '');
  const clockMatch = /\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}/.test(dateRaw)
    ? null
    : dateRaw.match(/(\d{1,2}:\d{2})\s*(AM|PM)/i);
  const clock = clockMatch ? `${clockMatch[1]} ${clockMatch[2].toUpperCase()}` : '';
  const weekday = kick.toLocaleDateString('en-US', {
    weekday: 'long',
    timeZone: 'America/New_York',
  });
  const days = (kickMs - nowMs) / (24 * 60 * 60 * 1000);

  if (nowMs >= kickMs && nowMs <= kickMs + 8 * 60 * 60 * 1000) {
    return `LIVE — Florida vs ${opp}`;
  }
  if (days <= 3) {
    let line = `${opp} ${weekday}`;
    if (clock) line += ` — ${clock}`;
    if (tv) line += ` · ${tv}`;
    return line;
  }
  if (days <= 7) {
    const loc = where ? ` ${where}` : '';
    let line = `Game — ${opp}${loc}`.trim();
    if (clock) line += ` — ${clock}`;
    if (tv) line += ` · ${tv}`;
    return line;
  }
  if (days <= 14) {
    const loc = where ? ` ${where}` : '';
    let line = `Up next — ${opp}${loc}`.trim();
    if (clock) line += ` — ${clock}`;
    if (tv) line += ` · ${tv}`;
    return line;
  }
  return null;
}

function isWeakAnonPulse(text: string): boolean {
  // Movement rows without a player name — not worth a NOW slot alone.
  return /^(uv|unofficial visit|official visit|offer)\b/i.test(text);
}

const HOME_NOW_VISIT_MAX_AGE_MS = 21 * 24 * 60 * 60 * 1000;

function isFreshHomeNowVisitClient(timestamp?: string | null): boolean {
  if (!timestamp) return false;
  const ts = Date.parse(String(timestamp));
  if (!Number.isFinite(ts)) return false;
  const now = Date.now();
  if (ts > now) return ts - now <= 120 * 24 * 60 * 60 * 1000;
  return now - ts <= HOME_NOW_VISIT_MAX_AGE_MS;
}

function isVisitPulseLine(text: string): boolean {
  return /\b(unofficial|official)\s+visit\b|\bVisit scheduled\b|\bVerified OV\b|\bFlorida\s+(?:unofficial\s+|official\s+)?visit\b/i.test(
    String(text || '')
  );
}

function shortenNowOpp(opp: string): string {
  return String(opp || '')
    .replace(/\s+Rebels$/i, '')
    .replace(/\s+Tigers$/i, '')
    .replace(/\s+Owls$/i, '')
    .replace(/\s+Camels$/i, '')
    .replace(/\s+Bulldogs$/i, '')
    .replace(/\s+Gators$/i, '')
    .trim();
}

/** Last week's gameday / visit — not this week's NOW. */
function isPriorGameWeekNowPulse(text: string, timestamp?: string | null, now = new Date()): boolean {
  const t = String(text || '').trim();
  const nowMs = now.getTime();
  let lastKick = NaN;
  for (const g of SCHEDULE_GAMES) {
    if (!g || g.kind === 'bye') continue;
    const kick = parseScheduleKickoff(g.date);
    const posted =
      Number.isFinite(Number(g.finalUF)) && Number.isFinite(Number(g.finalOpp));
    if (!kick || !posted || kick.getTime() >= nowMs) continue;
    if (!Number.isFinite(lastKick) || kick.getTime() > lastKick) lastKick = kick.getTime();
    const name = shortenNowOpp(g.opp);
    if (!name || name.length < 3) continue;
    const hit = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(t);
    if (hit && /\b(gameday|game day|expected .{0,60}visit|visit weekend)\b/i.test(t)) {
      return true;
    }
  }
  if (!Number.isFinite(lastKick) || !timestamp) return false;
  const ts = Date.parse(String(timestamp));
  if (!Number.isFinite(ts) || ts > nowMs) return false;
  return ts < lastKick;
}

function joinPlayerPulse(player: string, detail: string): string {
  const p = String(player || '').trim();
  const d = String(detail || '').trim();
  if (!p) return d;
  if (!d) return p;
  if (d.toLowerCase().startsWith(p.toLowerCase())) return d;
  const last = p.split(/\s+/).pop() || '';
  if (last.length >= 3 && d.toLowerCase().startsWith(last.toLowerCase())) {
    const rest = d.slice(last.length).replace(/^\s*[—\-]+\s*/, '').trim();
    return rest ? `${p} — ${rest}` : p;
  }
  return `${p} — ${d}`;
}

function isThinClassMetricPulse(text: string): boolean {
  const t = String(text || '').trim();
  if (!t) return true;
  if (/^Blue chip % at 100%/i.test(t)) return true;
  if (/^1\s+(commit|signee)s?\s+locked\b/i.test(t)) return true;
  return false;
}

function isRivalOnlyOfferPulse(text: string): boolean {
  const t = String(text || '').trim();
  return /\bOffer from\b/i.test(t) && !/\bOffer from Florida\b/i.test(t);
}

/** Higher = more elite for Gator Nation NOW. */
export function eliteHomeNowScore(text: string): number {
  const t = String(text || '').trim();
  if (!t) return 0;
  if (isThinFloridaProcessPulse(t)) return 0;
  if (isThinClassMetricPulse(t)) return 5;
  if (isGameWeekPulse(t) && /^LIVE — Florida vs\b/i.test(t)) return 112;
  if (/^Game — /i.test(t) || /^Game Week — /i.test(t)) return 110;
  if (/^News — /i.test(t)) return 109;
  if (/^Visitors — /i.test(t) || /^Road — /i.test(t)) return 108;
  if (/^Season — /i.test(t) || (/^\d+[–-]\d+\b/.test(t) && /\bSaturday\b/i.test(t))) return 108;
  if (/^Expected visitors in the Swamp\b/i.test(t)) return 88;
  if (isGameWeekPulse(t)) return 110;
  if (/\bVerified OV\b/i.test(t)) return 104;
  if (/\bFlip Watch\b/i.test(t) && /\bFlip\s+\d+/i.test(t)) return 102;
  if (/\bFlip Watch\b/i.test(t)) return 8;
  if (/\bVisit scheduled\b/i.test(t)) {
    if (/\b(Saturday|Sunday|Friday|Thursday|today|tonight|this week|this weekend)\b/i.test(t)) {
      return 108;
    }
    return 96;
  }
  if (/\b(unofficial|official)\s+visit\s*[·•]\s*Florida\b/i.test(t)) return 100;
  if (/\bFlorida\s+(?:unofficial\s+|official\s+)?visit\b/i.test(t)) return 98;
  if (/\brising\s*—\s*UF\b/i.test(t) || /\bleaning UF at\b/i.test(t)) return 90;
  if (/\b(unofficial|official)\s+visit\s*[·•]/i.test(t)) return 72;
  if (/\bFlorida offer\b/i.test(t) || /\bOffer from Florida\b/i.test(t)) return 58;
  if (isClassMetricPulse(t)) {
    if (/class trending nationally/i.test(t) && /#\d+/i.test(t)) return 18;
    if (/^\d+\s+(commits|signees)\s+locked\b/i.test(t)) {
      const n = Number((t.match(/^(\d+)/) || [])[1] || 0);
      if (n >= 10) return 16;
      if (n >= 5) return 14;
      return 8;
    }
    if (/^Blue chip % at\b/i.test(t)) return 12;
  }
  if (isRivalOnlyOfferPulse(t)) return 22;
  return 40;
}

export function rankEliteHomeNowStories(lines: string[], limit = 6): string[] {
  const incoming = (Array.isArray(lines) ? lines : [])
    .map((t) => String(t || '').trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const scored: Array<{ line: string; score: number; classMetric?: boolean }> = [];
  let floridaOfferCount = 0;

  for (const line of incoming) {
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    let score = eliteHomeNowScore(line);
    if (score <= 5) continue;
    if (isThinFloridaProcessPulse(line)) continue;
    // Rival offer spam is profile noise — not Gator Nation NOW.
    if (isRivalOnlyOfferPulse(line)) continue;
    const bareFl =
      /\bFlorida offer\b/i.test(line) || /\bOffer from Florida\b/i.test(line);
    if (bareFl) {
      floridaOfferCount += 1;
      if (floridaOfferCount > 2) continue;
    }
    scored.push({ line, score, classMetric: isClassMetricPulse(line) });
  }

  scored.sort((a, b) => b.score - a.score || a.line.localeCompare(b.line));
  const out: string[] = [];
  let classMetricCount = 0;
  for (const row of scored) {
    if (row.classMetric) {
      classMetricCount += 1;
      if (classMetricCount > 1) continue;
    }
    out.push(row.line);
    if (out.length >= limit) break;
  }
  return out;
}

/** Merge closing-class + chase tickers into one elite NOW strip. */
export function mergeEliteHomeTickers(
  primary: string[] | null | undefined,
  chase: string[] | null | undefined,
  limit = 8
): string[] {
  return rankEliteHomeNowStories(
    [...(Array.isArray(primary) ? primary : []), ...(Array.isArray(chase) ? chase : [])],
    limit
  );
}

/** Beat Desk / allowlist-intel ops — never Gator Nation Home NOW. */
function isDeskOpsPulseCopy(text: string): boolean {
  const t = String(text || '').trim();
  if (!t) return true;
  return (
    /continuous allowlist intel sweep|from player card|allowlist board pulse|beat brief|beat desk|copy brief|open brief|staff note\s*—|auto:allowlist|\bon file\b/i.test(
      t
    ) || /^(staff note|visit update|beat intel|commit check-?ins)\b/i.test(t)
  );
}

function looksLikeArticleProsePulse(text: string): boolean {
  const t = String(text || '').trim();
  if (!t) return false;
  if (t.length > 100) return true;
  if (/[…]|\.{3}\s*$/.test(t)) return true;
  if (
    /\b(four|three|five)-star\b|\btells?\s+@|\bNEW:\s*\d{4}\b|has not been on .{0,40}campus|visit the Swamp|along with \d+ other/i.test(
      t
    )
  ) {
    return true;
  }
  return (t.match(/[.!?]/g) || []).length >= 2;
}

function compressArticleProsePulse(text: string): string | null {
  const src = String(text || '');
  const when = /\bthis fall\b/i.test(src)
    ? ' this fall'
    : /\bthis weekend\b/i.test(src)
      ? ' this weekend'
      : /\bthis week\b/i.test(src)
        ? ' this week'
        : /\bnext week\b/i.test(src)
          ? ' next week'
          : '';
  // Do not scrape a "name" from article lead-ins (Four-star…); caller prepends player.
  if (
    /\bflorida\s+(?:unofficial\s+|official\s+)?visit\b/i.test(src) ||
    /visit(?:ing|s)?\s+(?:the\s+)?(?:swamp|florida|gainesville)/i.test(src) ||
    /(?:florida|gainesville|the swamp)(?:['\u2019]s)?\s+campus/i.test(src) ||
    /on campus for flor/i.test(src) ||
    /gainesville visit/i.test(src)
  ) {
    return `Florida visit${when}`;
  }
  if (/\bflorida\s+offer\b|\boffer from florida\b/i.test(src)) {
    return 'Florida offer';
  }
  // Never paint mid-cut article residue on NOW.
  if (/[…]|\.{3}\s*$/.test(src) || src.length > 100) return null;
  return null;
}

function fanFacingPulseLine(text?: string | null): string | null {
  const src = String(text || '').trim();
  if (!src) return null;
  let raw = src
    .replace(/\s*Continuous allowlist intel sweep\.?/gi, '')
    .replace(/\s*from player card\.?/gi, '')
    .replace(/\s*\(allowlist board pulse\)\.?/gi, '')
    .replace(/\s+on file(?:\s*\([^)]*\))?\.?/gi, '')
    .replace(/^staff note\s*—\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s·•\-—–|]+/, '')
    .trim();
  if (!raw || isDeskOpsPulseCopy(raw)) {
    const m = src.match(/^(.+?)\s*[—-]\s*.*\bflorida\s+offer\b/i);
    if (m) return `${m[1].trim()} — Florida offer`;
    if (/\bflorida\s+offer\b/i.test(src)) return 'Florida offer';
    if (/\bflorida\s+(?:unofficial\s+|official\s+)?visit\b/i.test(src)) return 'Florida visit';
    return null;
  }
  if (looksLikeArticleProsePulse(raw)) {
    return compressArticleProsePulse(raw) || compressArticleProsePulse(src);
  }
  return raw;
}

/** Hardcoded "N commits locked for YEAR" — never leave these baked in the binary. */
const COMMIT_COUNT_LINE_RE = /^\d+\s+(commits|signees)\s+locked\s+for\s+(\d{4})\b/i;

export function isCommitCountPulseLine(text: string): boolean {
  return COMMIT_COUNT_LINE_RE.test(String(text || '').trim());
}

/**
 * Commit / decommit counts must track live hub metrics — not Capacitor seed stone.
 * - With a live count: rewrite / insert the locked-for line.
 * - Without + allowExistingCount: keep live ticker counts (API already correct).
 * - Without + seed path: strip baked count lines so NOW never flashes a stale number.
 */
export function applyLiveCommitCountToTicker(
  ticker: string[] | null | undefined,
  opts: {
    year: number;
    commits?: string | number | null;
    commitLabel?: string | null;
    /** Keep existing "N commits locked" lines when no live metrics yet (live ticker). */
    allowExistingCount?: boolean;
  }
): string[] {
  const year = Number(opts.year);
  const incoming = (Array.isArray(ticker) ? ticker : [])
    .map((t) => String(t || '').trim())
    .filter(Boolean);

  const raw = opts.commits;
  const n =
    raw == null || raw === '' || raw === '—'
      ? NaN
      : Number(String(raw).replace(/[^\d.]/g, ''));

  if (Number.isFinite(n) && n > 0 && Number.isFinite(year) && year >= 2000) {
    const base = incoming.filter((t) => !isCommitCountPulseLine(t));
    const labelRaw = String(
      opts.commitLabel || (year <= new Date().getFullYear() ? 'Signees' : 'Commits')
    );
    const label = labelRaw.toLowerCase();
    const nRound = Math.round(n);
    const unit = nRound === 1 ? label.replace(/s$/i, '') : label;
    const line = `${nRound} ${unit} locked for ${year}`;
    let insertAt = 0;
    for (let i = 0; i < base.length; i += 1) {
      if (isGenericClassPulse(base[i])) insertAt = i + 1;
    }
    const out = base.slice();
    out.splice(insertAt, 0, line);
    return out;
  }

  if (opts.allowExistingCount) return incoming;
  return incoming.filter((t) => !isCommitCountPulseLine(t));
}

/** Ranked NOW stories from live hub/intel — rotates on the home strip. */
export function buildHomePulseStories(input: HomeTrustTickerInput, limit = 6): string[] {
  const pool: string[] = [];

  const push = (value?: string | null) => {
    const text = fanFacingPulseLine(value);
    if (!text) return;
    if (isThinClassMetricPulse(text)) return;
    if (isThinFloridaProcessPulse(text)) return;
    pool.push(text);
  };

  const gameStory = buildHomeNowGameStory(input.now || new Date());
  if (gameStory) push(gameStory);

  for (const row of input.visitRecap ?? []) {
    if (row.movementNarrative) {
      push(`${row.name} — ${row.movementNarrative}`);
      continue;
    }
    const range =
      row.visitEnd && row.visitEnd !== row.visitStart
        ? `${row.visitStart}–${row.visitEnd}`
        : row.visitStart;
    if (range) push(`Verified OV: ${row.name} (${range})`);
  }
  for (const row of input.flipWatch ?? []) {
    if (row.movementNarrative) push(`${row.name} — ${row.movementNarrative}`);
    else if (row.flipScore != null) {
      push(
        `Flip Watch: ${row.name} (${row.committedShort || 'elsewhere'}) · Flip ${row.flipScore}`
      );
    }
  }
  for (const row of input.movementNarratives ?? []) {
    if (row.movementNarrative) push(`${row.name} — ${row.movementNarrative}`);
  }
  for (const alert of input.movement?.alerts ?? []) {
    const detailRaw = String(alert.detail || '').trim();
    if (!detailRaw) continue;
    const detail = fanFacingPulseLine(detailRaw);
    if (!detail) continue;
    const alertType = String((alert as { type?: string }).type || '').toUpperCase();
    if (
      (alertType === 'VISIT' || isVisitPulseLine(detail)) &&
      !isFreshHomeNowVisitClient((alert as { timestamp?: string }).timestamp)
    ) {
      continue;
    }
    if (
      isPriorGameWeekNowPulse(detailRaw, (alert as { timestamp?: string }).timestamp, input.now || new Date()) ||
      isPriorGameWeekNowPulse(detail, (alert as { timestamp?: string }).timestamp, input.now || new Date())
    ) {
      continue;
    }
    if (isRivalOnlyOfferPulse(detail)) continue;
    if (alertType === 'OFFER' || /\bFlorida offer\b/i.test(detail)) {
      // Offer day from raw detail (fanFacing strips "on file (date)").
      const onFile = detailRaw.match(/on file\s*\((\d{4}-\d{2}-\d{2})\)/i);
      const iso = detailRaw.match(/\b(\d{4}-\d{2}-\d{2})\b/);
      const day = onFile ? onFile[1] : iso ? iso[1] : null;
      // Undated Florida offer alerts are rematerialization — not NOW.
      if (!day) continue;
      const ts = Date.parse(day);
      if (!Number.isFinite(ts) || Date.now() - ts > 21 * 24 * 60 * 60 * 1000) continue;
    }
    const player = String(alert.player || '').trim();
    push(player ? joinPlayerPulse(player, detail) : detail);
  }
  for (const player of input.movement?.risers ?? []) {
    const ufPct = Math.round(player.ufProb <= 1 ? player.ufProb * 100 : player.ufProb);
    push(`${player.name} rising — UF at ${ufPct}%`);
  }

  for (const item of input.hubTicker) {
    const text = item.trim();
    if (!text) continue;
    if (isWeakAnonPulse(text)) continue;
    push(text);
  }
  for (const item of input.hpIntel) {
    const text = item.text?.trim();
    if (!text) continue;
    push(text);
  }

  const ranked = rankEliteHomeNowStories(pool, limit);
  const tickerSolid = (Array.isArray(input.hubTicker) ? input.hubTicker : [])
    .map((t) => fanFacingPulseLine(t) || String(t || '').trim())
    .filter((t) => t && !isClassMetricPulse(t) && !isThinClassMetricPulse(t) && !isThinFloridaProcessPulse(t));
  const weeklyPillars = tickerSolid.filter(isWeeklyNowPillarLine);
  if (weeklyPillars.length >= 3) {
    const game = weeklyPillars.filter((t) => /^(Game|Live|Game Week)\s+[—-]/.test(t));
    const mid = weeklyPillars.filter((t) => /^(Visitors|News|Road)\s+[—-]/.test(t));
    const season = weeklyPillars.filter((t) => /^Season\s+[—-]/.test(t));
    const slate = [...game.slice(0, 1), ...mid, ...season.slice(0, 1)].filter(Boolean);
    if (slate.length >= 3) return slate;
    return weeklyPillars.slice(0, 3);
  }
  if (gameStory) {
    const weeklySlate = tickerSolid.filter((t) => t !== gameStory);
    if (tickerSolid.some((t) => isGameWeekPulse(t)) && tickerSolid.length >= 3) {
      const rest: string[] = [];
      for (const t of weeklySlate) {
        if (!rest.includes(t)) rest.push(t);
        if (rest.length >= 2) break;
      }
      return [gameStory, ...rest].slice(0, 3);
    }
    const named = ranked.filter((t) => !isClassMetricPulse(t) && t !== gameStory);
    return [gameStory, ...named].filter(Boolean).slice(0, 3);
  }
  if (ranked.length > 0) return ranked;
  return [...HOME_TICKER_FALLBACKS].slice(0, limit);
}

/** Prefer one concrete story for the hero — not a marquee of the whole board. */
export function buildHomePulseHeadline(input: HomeTrustTickerInput): string {
  return buildHomePulseStories(input, 1)[0] || HOME_TICKER_FALLBACKS[0];
}

/** @deprecated Prefer buildHomePulseStories — kept for any leftover callers. */
export function buildHeroTickerFromTrust(input: HomeTrustTickerInput): string[] {
  const stories = buildHomePulseStories(input, 6);
  if (
    stories.length === 1 &&
    stories[0] === HOME_TICKER_FALLBACKS[0] &&
    !(input.hubTicker?.length || input.hpIntel?.length)
  ) {
    return [...HOME_TICKER_FALLBACKS];
  }
  return stories;
}

export function mapClassMetricsToHomeView(
  metrics: {
    classRank?: string;
    blueChip?: string;
    commits?: string;
    avgRating?: string;
    trendRank?: string;
    trendBlueChip?: string;
    trendCommits?: string;
    trendRating?: string;
    sparklines?: {
      classRank?: number[];
      blueChip?: number[];
      commits?: number[];
      avgRating?: number[];
    };
    meta?: { lastUpdated?: string; generatedAt?: string };
  } | null
): HomeRecruitingMetricsView {
  if (!metrics) {
    return buildRecruitingMetricsView(null, null, null);
  }

  const trendFromStr = (s?: string): MetricTrend => {
    if (!s) return 'stable';
    const lower = s.toLowerCase();
    if (lower.includes('rise') || lower === 'up') return 'up';
    if (lower.includes('fall') || lower === 'down') return 'down';
    return 'stable';
  };

  const classRank = metrics.classRank ?? '—';
  const blueChip = metrics.blueChip ?? '—';
  const commits = metrics.commits ?? '—';
  const avgRatingLabel = metrics.avgRating ?? '—';
  const classTrend = trendFromStr(metrics.trendRank);
  const blueChipTrend = trendFromStr(metrics.trendBlueChip);
  const commitTrend = trendFromStr(metrics.trendCommits);
  const ratingTrend = trendFromStr(metrics.trendRating);

  const updatedAt = metrics.meta?.lastUpdated ?? metrics.meta?.generatedAt;
  const updatedLabel = updatedAt
    ? `Updated ${new Date(updatedAt).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })}`
    : 'Updated recently';

  const sparks = metrics.sparklines ?? {};

  return {
    classRank,
    blueChip,
    commits,
    avgRating: avgRatingLabel,
    updatedLabel,
    blocks: [
      {
        label: 'Class rank',
        value: classRank,
        trend: classTrend,
        trendLabel: trendLabel(classTrend),
        sparkline: sparks.classRank?.length ? sparks.classRank : buildSparkline(10, classTrend),
      },
      {
        label: 'Blue chip %',
        value: blueChip,
        trend: blueChipTrend,
        trendLabel: trendLabel(blueChipTrend),
        sparkline: sparks.blueChip?.length ? sparks.blueChip : buildSparkline(60, blueChipTrend),
      },
      {
        label: 'Commits',
        value: commits,
        trend: commitTrend,
        trendLabel: trendLabel(commitTrend),
        sparkline: sparks.commits?.length ? sparks.commits : buildSparkline(18, commitTrend),
      },
      {
        label: 'Avg rating',
        value: avgRatingLabel,
        trend: ratingTrend,
        trendLabel: trendLabel(ratingTrend),
        sparkline: sparks.avgRating?.length ? sparks.avgRating : buildSparkline(10, ratingTrend),
      },
    ],
  };
}

export function buildRecruitingMetricsView(
  recruiting: RecruitingSnapshot | null,
  board: RecruitingBoardResponse | null,
  movement: StaffDashboardResponse | null
): HomeRecruitingMetricsView {
  const players = boardPlayers(board);
  const risers = movement?.topRisers?.length ?? 0;
  const fallers = movement?.topFallers?.length ?? 0;
  const classTrend = trendFromDelta(fallers - risers);
  const commitTrend: MetricTrend = (recruiting?.commits ?? 0) > 0 ? 'up' : 'stable';
  const ratingTrend: MetricTrend = risers >= 2 ? 'up' : risers === 0 && fallers > 0 ? 'down' : 'stable';

  const rankNum = recruiting?.classRank ?? board?.rankings?.nationalRank ?? null;
  const chipPct = blueChipPct(players);
  const blueChipTrend: MetricTrend = chipPct != null && chipPct >= 70 ? 'up' : 'stable';
  const avg = avgRating(players);

  const classRank = rankNum != null ? `#${rankNum}` : '—';
  const blueChip = chipPct != null ? `${chipPct}%` : '—';
  const commits = recruiting?.commits != null ? String(recruiting.commits) : '—';
  const avgRatingLabel = avg != null ? avg.toFixed(1) : '—';

  const updatedLabel = movement?.lastUpdated
    ? `Updated ${new Date(movement.lastUpdated).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })}`
    : 'Updated recently';

  return {
    classRank,
    blueChip,
    commits,
    avgRating: avgRatingLabel,
    updatedLabel,
    blocks: [
      {
        label: 'Class rank',
        value: classRank,
        trend: classTrend,
        trendLabel: trendLabel(classTrend),
        sparkline: buildSparkline(rankNum ?? 10, classTrend === 'up' ? 'down' : classTrend),
      },
      {
        label: 'Blue chip %',
        value: blueChip,
        trend: blueChipTrend,
        trendLabel: trendLabel(blueChipTrend),
        sparkline: buildSparkline(chipPct ?? 60, blueChipTrend),
      },
      {
        label: 'Commits',
        value: commits,
        trend: commitTrend,
        trendLabel: trendLabel(commitTrend),
        sparkline: buildSparkline(recruiting?.commits ?? 18, commitTrend),
      },
      {
        label: 'Avg rating',
        value: avgRatingLabel,
        trend: ratingTrend,
        trendLabel: trendLabel(ratingTrend),
        sparkline: buildSparkline(Math.round((avg ?? 90) - 80), ratingTrend),
      },
    ],
  };
}

export function buildFutureCastTargets(
  movement: StaffDashboardResponse | null,
  board: RecruitingBoardResponse | null
): HomeFutureCastTargetView[] {
  const fromMovement = (movement?.fitLeaders ?? []).slice(0, 6).map((p, idx) => {
    const ufPctNum = Math.min(100, Math.max(0, Math.round((p.ufFitScore ?? 0) * 100)));
    const delta = p.delta7d ?? p.delta ?? 0;
    return {
      id: p.id || p.slug || String(idx),
      name: p.name,
      position: '—',
      ufPercent: `${ufPctNum}%`,
      ufPctNum,
      tag: futureCastTag(ufPctNum),
      movement: trendFromDelta(delta),
    };
  });

  if (fromMovement.length >= 3) return fromMovement.slice(0, 6);

  const fromBoard = boardPlayers(board)
    .filter((p) => parseUfPct(p) > 0)
    .sort((a, b) => parseUfPct(b) - parseUfPct(a))
    .slice(0, 6)
    .map((p) => {
      const ufPctNum = parseUfPct(p);
      const dir = p.movementDirection ?? 'flat';
      return {
        id: p.slug || p.name,
        name: p.name,
        position: p.position ?? p.pos ?? '—',
        ufPercent: `${ufPctNum}%`,
        ufPctNum,
        tag: futureCastTag(ufPctNum),
        movement: dir === 'up' ? 'up' : dir === 'down' ? 'down' : 'stable',
      } satisfies HomeFutureCastTargetView;
    });

  return fromBoard.length ? fromBoard : fromMovement;
}

function ufPctFromPrediction(p: FeedPrediction): number {
  if (p.ufProbability != null) {
    const raw = p.ufProbability;
    return Math.min(100, Math.max(0, Math.round(raw <= 1 ? raw * 100 : raw)));
  }
  if (p.confidence != null) {
    const raw = p.confidence;
    return Math.min(100, Math.max(0, Math.round(raw <= 1 ? raw * 100 : raw)));
  }
  if (p.ufFitScore != null) {
    return Math.min(100, Math.max(0, Math.round(p.ufFitScore * 100)));
  }
  return 0;
}

function mapPredictionToTarget(p: FeedPrediction, idx: number): HomeFutureCastTargetView {
  const ufPctNum = ufPctFromPrediction(p);
  const delta = p.delta ?? 0;
  return {
    id: p.playerSlug || p.playerId || p.id || String(idx),
    name: p.fullName,
    position: p.position || '—',
    ufPercent: `${ufPctNum}%`,
    ufPctNum,
    tag: futureCastTag(ufPctNum),
    movement: trendFromDelta(delta),
  };
}

function buildFutureCastTargetsFromBoard(
  board: RecruitingBoardResponse | null
): HomeFutureCastTargetView[] {
  return boardPlayers(board)
    .filter((p) => parseUfPct(p) > 0)
    .sort((a, b) => parseUfPct(b) - parseUfPct(a))
    .slice(0, 6)
    .map((p) => {
      const ufPctNum = parseUfPct(p);
      const dir = p.movementDirection ?? 'flat';
      return {
        id: p.slug || p.name,
        name: p.name,
        position: p.position ?? p.pos ?? '—',
        ufPercent: `${ufPctNum}%`,
        ufPctNum,
        tag: futureCastTag(ufPctNum),
        movement: dir === 'up' ? 'up' : dir === 'down' ? 'down' : 'stable',
      } satisfies HomeFutureCastTargetView;
    });
}

function buildFutureCastTargetsFromMovementIntel(
  movement: MovementIntelResponse | null
): HomeFutureCastTargetView[] {
  return (movement?.risers ?? []).slice(0, 6).map((player, idx) => {
    const ufPctNum = Math.min(
      100,
      Math.max(0, Math.round(player.ufProb <= 1 ? player.ufProb * 100 : player.ufProb))
    );
    const delta = movementDelta7d(player);
    return {
      id: player.slug || player.id || String(idx),
      name: player.name,
      position: player.position || '—',
      ufPercent: `${ufPctNum}%`,
      ufPctNum,
      tag: futureCastTag(ufPctNum),
      movement: trendFromDelta(delta),
    };
  });
}

/** Prefer Postgres FutureCast home API; fall back to movement intel risers + board. */
export function buildFutureCastTargetsFromHome(
  home: FutureCastHomeResponse | null,
  movement: MovementIntelResponse | null,
  board: RecruitingBoardResponse | null
): HomeFutureCastTargetView[] {
  const candidates = [
    ...(home?.topTargets ?? []),
    ...(home?.trendingUp ?? []),
    ...(home?.trendingDown ?? []),
  ];
  const seen = new Set<string>();
  const fromHome: HomeFutureCastTargetView[] = [];
  for (const row of candidates) {
    const id = row.playerSlug || row.playerId || row.id;
    if (!id || seen.has(id)) continue;
    const mapped = mapPredictionToTarget(row, fromHome.length);
    if (mapped.ufPctNum <= 0) continue;
    seen.add(id);
    fromHome.push(mapped);
    if (fromHome.length >= 6) break;
  }
  if (fromHome.length >= 1) return fromHome;

  const fromMovement = buildFutureCastTargetsFromMovementIntel(movement);
  if (fromMovement.length >= 1) return fromMovement;

  return buildFutureCastTargetsFromBoard(board);
}

export function buildBeatPostsFromIntel(items: BeatIntelItem[]): HomeBeatPostView[] {
  return items.slice(0, 3).map((item) => ({
    id: item.id,
    writerName: item.writerName || 'Beat Writer',
    outlet: item.source || 'UF Beat',
    text: item.text,
    timestamp: item.timestamp || '',
    xUrl: item.url ?? '#',
    badge: 'Beat Writer',
  }));
}

export function buildBeatPosts(items: LivePanelProps['items']): HomeBeatPostView[] {
  return items.slice(0, 3).map((item, idx) => ({
    id: String(idx),
    writerName: item.writerName ?? item.handle ?? item.source ?? 'Beat Writer',
    outlet: item.source ?? 'UF Beat',
    text: item.text,
    timestamp: item.timestamp ?? '',
    xUrl: item.url ?? '#',
    badge: 'Beat Writer',
  }));
}

export function computeKickoffProgress(kickoffIso: string): {
  countdown: string;
  progressPct: number;
  daysLeft: number;
  hoursLeft: number;
  minutesLeft: number;
  secondsLeft: number;
  isLive: boolean;
} {
  const kickoff = new Date(kickoffIso).getTime();
  const now = Date.now();
  const diff = kickoff - now;
  const days = Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
  const hours = Math.max(0, Math.floor((diff / (1000 * 60 * 60)) % 24));
  const minutes = Math.max(0, Math.floor((diff / (1000 * 60)) % 60));
  const seconds = Math.max(0, Math.floor((diff / 1000) % 60));
  const isLive = diff <= 0;

  const countdown = isLive
    ? 'Kickoff — Go Gators!'
    : `${days} days · ${hours} hours · ${minutes} minutes · ${seconds}s`;

  const startWindow = kickoff - 1000 * 60 * 60 * 24 * 90;
  const totalSpan = kickoff - startWindow;
  const clamped = Math.min(Math.max(now - startWindow, 0), totalSpan);
  const progressPct = totalSpan > 0 ? (clamped / totalSpan) * 100 : 100;

  return {
    countdown,
    progressPct,
    daysLeft: days,
    hoursLeft: hours,
    minutesLeft: minutes,
    secondsLeft: seconds,
    isLive,
  };
}

export function gameDayBadge(daysLeft: number, isRival: boolean): string | null {
  if (isRival && daysLeft <= 14) return 'RIVALRY WEEK';
  if (daysLeft <= 7) return 'GAME WEEK';
  return null;
}
