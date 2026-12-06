/** Game Week enriched bundles — merges SCHEDULE_GAMES with intel widgets. */
import { SCHEDULE_GAMES, type ScheduleGame } from './schedule-data';
import { parseScheduleKickoff } from './gators-live';
import { getNextScheduleGame, toPremiumScheduleGame } from './schedule-premium';

export { SCHEDULE_GAMES };

export type GameKeyIntel = {
  id: string;
  side: 'front' | 'back';
  title: string;
  body: string;
};

export type SwingPlayerIntel = {
  name: string;
  position: string;
  role: string;
  impact: number;
  trend: 'up' | 'down' | 'flat';
  slug: string;
};

export type RadarAxis = {
  label: string;
  uf: number;
  opp: number;
};

export type DepthChartPlayer = {
  name: string;
  slug: string;
  snapPct: number;
  isStarter: boolean;
  trend: 'up' | 'down' | 'flat';
};

export type DepthChartGroup = {
  position: string;
  players: DepthChartPlayer[];
};

export type PredictionIntel = {
  scoreLine: string;
  spread: string;
  total: string;
  expertPicks: { source: string; pick: string }[];
  fanUfPct: number;
  confidence: number;
  movement: 'up' | 'down' | 'flat';
  /** Week-over-week win-chance points when the board restamped. */
  ufPctDelta?: number;
  modelPick: string;
};

export type ScoutingReportIntel = {
  offense: string[];
  defense: string[];
  specialTeams: string[];
  matchupSummary: string;
};

export type GameWeekBundle = {
  game: ScheduleGame;
  keys: GameKeyIntel[];
  swingPlayers: SwingPlayerIntel[];
  filmNotes: string[];
  radar: RadarAxis[];
  depthChart: DepthChartGroup[];
  scouting: ScoutingReportIntel;
  prediction: PredictionIntel;
  weather?: string;
  difficulty: 'easy' | 'medium' | 'hard' | 'rivalry';
};

const SLUG_ALIASES: Record<string, string> = {
  'jaden-baugh': 'jadan-baugh',
  'jeremiah-mccloud': 'jeramiah-mccloud',
};

/** UF roster Vault grades — used when official photo is unavailable. */
const ROSTER_VAULT_GRADES: Record<string, number> = {
  'tramell-jones-jr': 84,
  'aaron-philo': 86,
  'jaden-baugh': 95,
  'jadan-baugh': 95,
  'eric-singleton-jr': 87,
  'jayden-woods': 90,
  'cormani-mcclain': 86,
  'myles-graham': 88,
  'dijon-johnson': 84,
  'lacota-dippre': 85,
  'jaden-robinson': 83,
  'dallas-wilson': 84,
  'emeka-ugorji': 82,
  'knijeah-harris': 81,
  'brendan-bett': 83,
  'jeramiah-mccloud': 82,
};

export function vaultGradeForSlug(slug: string): number | undefined {
  const key = SLUG_ALIASES[slug] ?? slug;
  return ROSTER_VAULT_GRADES[key];
}

/** Official UF roster photos only — never SVG initials placeholders. */
export function rosterPhotoCandidates(slug: string): string[] {
  const key = SLUG_ALIASES[slug] ?? slug;
  const enc = encodeURIComponent(key);
  return [`/headshots/${enc}.jpg`, `/headshots/${enc}.png`];
}

/** @deprecated Use rosterPhotoCandidates + SwingPlayerAvatar */
export function rosterHeadshotCandidates(slug: string): string[] {
  return rosterPhotoCandidates(slug);
}

/** @deprecated Use rosterPhotoCandidates + SwingPlayerAvatar */
export function headshotUrl(slug: string): string {
  return rosterPhotoCandidates(slug)[0];
}

function hasPostedFinal(game: ScheduleGame | undefined): boolean {
  return Number.isFinite(Number(game?.finalUF)) && Number.isFinite(Number(game?.finalOpp));
}

/** Next upcoming kickoff, or the last game once the slate is done. */
export function defaultGameWeekId(games: ScheduleGame[] = SCHEDULE_GAMES, now = new Date()): string {
  const pool = games.length ? games : SCHEDULE_GAMES;
  const next = getNextScheduleGame(pool.map(toPremiumScheduleGame), now);
  if (next?.id) return next.id;
  const last = [...pool].reverse().find((g) => g.kind !== 'bye');
  return last?.id || 'olemiss';
}

/** Live meta pointer wins when the board still holds last week's kick — not after the final. */
export function resolveGameWeekId(
  games: ScheduleGame[] = SCHEDULE_GAMES,
  now = new Date(),
  preferredId?: string,
): string {
  const preferred = String(preferredId || '').trim();
  const preferredGame = preferred ? games.find((g) => g.id === preferred) : undefined;
  if (preferredGame) {
    const kick = parseScheduleKickoff(preferredGame.date);
    const closed = hasPostedFinal(preferredGame) && kick != null && now.getTime() > kick.getTime();
    if (!closed) return preferred;
  }
  return defaultGameWeekId(games, now);
}

export function daysUntilKickoff(dateStr: string): number {
  const match = dateStr.match(/(\w+) (\d+), (\d{4})/);
  if (!match) return 0;
  const kick = new Date(`${match[1]} ${match[2]}, ${match[3]}`);
  return Math.max(0, Math.ceil((kick.getTime() - Date.now()) / 86400000));
}

export function isNeutralSite(game: ScheduleGame): boolean {
  const blob = `${game.venue || ''} ${game.label || ''}`;
  return /mercedes|atlanta|neutral|raymond james|tampa|reliaquest/i.test(blob);
}

export function isHomeGame(game: ScheduleGame): boolean {
  if (isNeutralSite(game)) return false;
  if (/@/.test(game.label) || /\bat\b/i.test(game.label)) return false;
  if (/gainesville|swamp|hill griffin/i.test(game.venue || '')) return true;
  return game.label.includes(' vs ');
}

function difficultyFromPct(ufPct: number, gameId: string): GameWeekBundle['difficulty'] {
  if (gameId === 'fsu' || gameId === 'uga') return 'rivalry';
  if (ufPct >= 70) return 'easy';
  if (ufPct >= 50) return 'medium';
  return 'hard';
}

/** Optional sportsbook overlay — never invent Vegas from win% / score sum. */
export type GameWeekBettingLine = {
  spreadLine?: string | null;
  total?: number | string | null;
};

function formatSpreadLine(line: GameWeekBettingLine | null | undefined): string | null {
  const raw = String(line?.spreadLine || '').trim();
  return raw || null;
}

function formatTotalLine(line: GameWeekBettingLine | null | undefined): string | null {
  if (line?.total == null || line.total === '') return null;
  if (typeof line.total === 'number' && Number.isFinite(line.total)) {
    return `O/U ${line.total}`;
  }
  const raw = String(line.total).trim();
  if (!raw) return null;
  return /^o\/?u\b/i.test(raw) ? raw : `O/U ${raw}`;
}

function buildKeys(game: ScheduleGame): GameKeyIntel[] {
  return game.keys.map((title, i) => ({
    id: `key-${i}`,
    side: i % 2 === 0 ? 'front' : 'back',
    title,
    body: game.howUFWins?.[i] ?? game.opponentTendencies?.[i] ?? `Staff emphasis: ${title.toLowerCase()}.`,
  }));
}

function buildSwing(game: ScheduleGame): SwingPlayerIntel[] {
  const posMap: Record<string, string> = {
    'Philo / Jones Jr.': 'QB',
    'Jones Jr. / Philo': 'QB',
    'Aaron Philo': 'QB',
    'Tramell Jones Jr.': 'QB',
    'Jayden Woods': 'JACK',
    'Eric Singleton Jr.': 'WR',
    'Singleton Jr.': 'WR',
    'Jaden Baugh': 'RB',
    'Jadan Baugh': 'RB',
    'Cormani McClain': 'CB',
    'Myles Graham': 'LB',
    'Alec Clark': 'P',
    'QB1': 'QB',
    DL: 'DL',
    OL: 'OL',
    STAR: 'STAR',
    'Run game': 'RB',
    'WR room': 'WR',
    'Backup units': 'DEPTH',
    'Edge defenders': 'EDGE',
    Secondary: 'DB',
  };
  const slugMap: Record<string, string> = {
    'Philo / Jones Jr.': 'aaron-philo',
    'Jones Jr. / Philo': 'aaron-philo',
    'Aaron Philo': 'aaron-philo',
    'Tramell Jones Jr.': 'tramell-jones-jr',
    'Jayden Woods': 'jayden-woods',
    'Eric Singleton Jr.': 'eric-singleton-jr',
    'Singleton Jr.': 'eric-singleton-jr',
    'Jaden Baugh': 'jadan-baugh',
    'Jadan Baugh': 'jadan-baugh',
    'Cormani McClain': 'cormani-mcclain',
    'Myles Graham': 'myles-graham',
    'Alec Clark': 'alec-clark',
    QB1: 'aaron-philo',
  };
  return game.swing.map((s, i) => {
    const slug = slugMap[s.name] ?? slugFromSwingName(s.name);
    return {
      name: s.name,
      position: posMap[s.name] ?? 'KEY',
      role: s.role,
      impact: swingImpactFor(s.name, slug, s.impact),
      trend: swingTrendFor(s.trend, i),
      slug,
    };
  });
}

function slugFromSwingName(name: string): string {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'aaron-philo';
}

/**
 * Swing Impact is the player, not list order.
 * Old formula `72 + index * 8` put Baugh (first) at 72 and Philo (third) at 88.
 */
function swingImpactFor(name: string, slug: string, stamped?: number): number {
  if (Number.isFinite(stamped) && (stamped as number) >= 1 && (stamped as number) <= 99) {
    return Math.round(stamped as number);
  }
  const key = SLUG_ALIASES[slug] ?? slug;
  const fromName = /baugh/i.test(name) ? 'jadan-baugh' : key;
  const grade = vaultGradeForSlug(fromName);
  if (grade != null) return grade;
  return 78;
}

function swingTrendFor(stamped: unknown, index: number): 'up' | 'down' | 'flat' {
  if (stamped === 'up' || stamped === 'down' || stamped === 'flat') return stamped;
  return index === 0 || index === 1 ? 'up' : 'flat';
}

function clampAxis(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** Win% placeholder — only for games that have not been sat. */
function defaultRadar(ufPct: number): RadarAxis[] {
  const oppBase = 100 - ufPct;
  return [
    { label: 'Run Game', uf: 78, opp: oppBase + 10 },
    { label: 'Pass Efficiency', uf: 72, opp: oppBase + 5 },
    { label: 'Front 7', uf: 80, opp: oppBase + 8 },
    { label: 'Secondary', uf: 74, opp: oppBase + 3 },
    { label: 'Special Teams', uf: 70, opp: 65 },
    { label: 'Coaching Edge', uf: ufPct > 55 ? 76 : 68, opp: oppBase },
  ];
}

/** Prefer a sat `game.radar` stamp. Do not invent axes from win%. */
export function buildRadar(game: ScheduleGame): RadarAxis[] {
  const stamped = (game.radar || [])
    .map((axis) => ({
      label: String(axis?.label || '').trim(),
      uf: Number(axis?.uf),
      opp: Number(axis?.opp),
    }))
    .filter((axis) => axis.label && Number.isFinite(axis.uf) && Number.isFinite(axis.opp))
    .map((axis) => ({ ...axis, uf: clampAxis(axis.uf), opp: clampAxis(axis.opp) }));
  if (stamped.length >= 3) return stamped;
  return defaultRadar(game.ufPct);
}

function playerSlug(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  return SLUG_ALIASES[base] ?? base;
}

/**
 * Placeholder depth order for Game Week until official weekly boards are wired.
 * `snapPct` is intentionally unused in the UI (was a synthetic formula, not real snap data).
 */
function defaultDepthChart(): DepthChartGroup[] {
  // Allow 1–3 names so ST roles (K / P / KR) can be single-player rows.
  const mk = (position: string, names: [string, string?, string?]): DepthChartGroup => ({
    position,
    players: names.filter((name): name is string => Boolean(name)).map((name, i) => ({
      name,
      slug: playerSlug(name),
      // Kept for type compat; not shown as "% snaps" (those values were placeholders).
      snapPct: i === 0 ? 100 : Math.max(0, 40 - i * 10),
      isStarter: i === 0,
      trend: i === 0 ? 'up' : 'flat',
    })),
  });
  return [
    mk('QB', ['Aaron Philo', 'Tramell Jones Jr.', 'Will Griffin']),
    mk('RB', ['Jaden Baugh', 'Duke Clark']),
    mk('WR', ['Eric Singleton Jr.', 'Dallas Wilson', 'Vernell Brown III']),
    mk('TE', ['Lacota Dippre', 'Amir Jackson']),
    mk('OL', ['Emeka Ugorji', 'Knijeah Harris', 'Harrison Moore']),
    mk('DL', ['Jeremiah McCloud', 'Brendan Bett', 'LJ McCray']),
    mk('LB', ['Jayden Woods', 'Myles Graham', 'Jaden Robinson']),
    mk('DB', ['Cormani McClain', 'Dijon Johnson', 'Kanye Clark']),
    // Special teams by role — do not stack K/P/KR in one "ST" column
    // (that made Vernell look like 3-deep under the kicker).
    mk('K', ['Patrick Durkin']),
    mk('P', ['Alec Clark']),
    mk('KR', ['Vernell Brown III']),
  ];
}

/** Fan Film Notes. Prefer dedicated bullets. Never dump the raw scout log here. */
export function buildFilmNotes(game: ScheduleGame): string[] {
  const dedicated = (game.filmNotes || [])
    .map((n) => String(n || '').trim())
    .filter(Boolean);
  if (dedicated.length) return dedicated;
  const film = String(game.film || '').trim();
  return film ? [film] : [];
}

/** Desk source tags — never show on Game Week / Film Room fan rails. */
export const DESK_SCOUT_TALK_RE =
  /film-confirmed|box-confirmed|\bnot confirmed\b|confirmed on (?:broadcast|available|highlight)|do not treat as a film-confirmed/i;

function fanScoutLines(lines: string[] | undefined, fallback: string[]): string[] {
  const out = (lines || [])
    .map((n) => String(n || '').trim())
    .filter(Boolean)
    .filter((n) => !DESK_SCOUT_TALK_RE.test(n));
  return out.length ? out : fallback;
}

function buildScouting(game: ScheduleGame): ScoutingReportIntel {
  return {
    // Fan rail only — raw offenseScout / defenseScout / scoutingReport stay on disk / admin GET.
    offense: fanScoutLines(game.opponentTendencies, [
      'Establish run game early',
      'Protect the football',
      'Win early downs',
    ]),
    defense: fanScoutLines(game.defenseTendencies, [
      'Set the edge vs run',
      'Communicate in tempo',
      'Limit explosives',
    ]),
    specialTeams: fanScoutLines(game.specialTeams, [
      'Win field position',
      'Clean punt coverage',
      'No missed kicks',
    ]),
    matchupSummary: String(game.film || '').trim() || 'Matchup notes posting this week.',
  };
}

function clampPct(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(92, Math.round(value)));
}

/**
 * Conviction in the lean — not how close the win% sits to 50.
 * A 4-0 team off a ranked blowout is not Low just because Faurot is a one-score card.
 */
function predictionConviction(game: ScheduleGame): {
  confidence: number;
  movement: PredictionIntel['movement'];
} {
  const lean = Math.abs(Number(game.ufPct) - 50);
  const stamped = Number(game.predConfidence);
  const confidence = Number.isFinite(stamped)
    ? clampPct(stamped, 64)
    : lean < 4
      ? 48
      : lean < 10
        ? 64
        : lean < 20
          ? 72
          : Math.min(90, 76 + (lean - 20));
  const stampedMove = game.predMovement;
  const movement =
    stampedMove === 'up' || stampedMove === 'down' || stampedMove === 'flat'
      ? stampedMove
      : game.ufPct >= 55
        ? 'up'
        : game.ufPct <= 45
          ? 'down'
          : 'flat';
  return { confidence, movement };
}

function buildPrediction(
  game: ScheduleGame,
  betting?: GameWeekBettingLine | null
): PredictionIntel {
  const spread = formatSpreadLine(betting) || 'Line pending';
  const total = formatTotalLine(betting) || 'O/U pending';
  if (game.predPending) {
    const expertPicks: PredictionIntel['expertPicks'] = [];
    if (formatSpreadLine(betting)) {
      expertPicks.push({ source: 'Vegas consensus', pick: spread });
    }
    return {
      scoreLine: '',
      spread,
      total,
      expertPicks,
      fanUfPct: 0,
      confidence: 0,
      movement: 'flat',
      modelPick: 'UF',
    };
  }
  const { confidence, movement } = predictionConviction(game);
  const expertPicks: PredictionIntel['expertPicks'] = [
    { source: 'FutureCast', pick: game.pred },
  ];
  if (formatSpreadLine(betting)) {
    expertPicks.push({ source: 'Vegas consensus', pick: spread });
  }
  const delta = Number(game.ufPctDelta);
  return {
    scoreLine: game.pred,
    spread,
    total,
    expertPicks,
    fanUfPct: game.ufPct,
    confidence,
    movement,
    ...(Number.isFinite(delta) ? { ufPctDelta: Math.round(delta) } : {}),
    modelPick: game.pred.split('·')[0]?.trim() ?? 'UF',
  };
}

function generateBundle(
  game: ScheduleGame,
  betting?: GameWeekBettingLine | null
): GameWeekBundle {
  return {
    game,
    difficulty: difficultyFromPct(game.ufPct, game.id),
    weather: isHomeGame(game) ? '84°F · Clear · Light wind' : '78°F · Humid · SE 8 mph',
    keys: buildKeys(game),
    swingPlayers: buildSwing(game),
    filmNotes: buildFilmNotes(game),
    radar: buildRadar(game),
    depthChart: defaultDepthChart(),
    scouting: buildScouting(game),
    prediction: buildPrediction(game, betting),
  };
}

type BettingLinesLike = {
  nextGame?: {
    id?: string;
    opponent?: string;
    game?: string;
    spread?: { line?: string; uf?: number } | string | null;
    total?: number | string | null;
  };
  schedule?: Array<{
    id?: string;
    opponent?: string;
    game?: string;
    spread?: { line?: string; uf?: number } | string | null;
    total?: number | string | null;
  }>;
};

function opponentMatchTokens(game: ScheduleGame): string[] {
  const tokens = new Set<string>();
  const id = String(game.id || '').toLowerCase().trim();
  if (id) tokens.add(id);
  const opp = String(game.opp || '').toLowerCase();
  if (/florida\s*atlantic|fau|\bowls\b/.test(opp) || id === 'fau') tokens.add('fau');
  if (/florida\s*state|\bseminoles\b|\bfsu\b/.test(opp) || id === 'fsu') tokens.add('fsu');
  if (/\bgeorgia\b|\bbulldogs\b|\buga\b/.test(opp) || id === 'uga') tokens.add('uga');
  for (const part of opp.split(/[\s/]+/)) {
    const t = part.replace(/[^a-z0-9]/g, '');
    if (t && !/^(vs|at|the|owls|gators|florida|state|atlantic)$/.test(t)) tokens.add(t);
  }
  return [...tokens];
}

function rowMatchesGame(
  row: { id?: string; opponent?: string; game?: string },
  tokens: string[]
): boolean {
  const hay = `${row.id || ''} ${row.opponent || ''} ${row.game || ''}`.toLowerCase();
  return tokens.some((t) => t.length >= 2 && hay.includes(t));
}

function spreadToLine(spread: { line?: string; uf?: number } | string | null | undefined): string | null {
  if (spread == null) return null;
  if (typeof spread === 'string') return spread.trim() || null;
  if (spread.line) return String(spread.line).trim() || null;
  if (typeof spread.uf === 'number' && Number.isFinite(spread.uf)) {
    const sign = spread.uf > 0 ? '+' : '';
    return `UF ${sign}${spread.uf}`;
  }
  return null;
}

/**
 * Match schedule row → betting/lines nextGame or schedule entry by opponent token.
 */
export function bettingLineForScheduleGame(
  game: ScheduleGame,
  lines: BettingLinesLike | null | undefined
): GameWeekBettingLine | null {
  if (!lines) return null;
  const tokens = opponentMatchTokens(game);
  const pool = [...(lines.nextGame ? [lines.nextGame] : []), ...(lines.schedule || [])];
  const hit = pool.find((row) => rowMatchesGame(row, tokens));
  if (!hit) return null;
  return { spreadLine: spreadToLine(hit.spread), total: hit.total ?? null };
}

/**
 * Build Game Week intel from a schedule row (live API or seed).
 * Prefer `games` from `fetchScheduleGames` so weekly film updates need no Codemagic.
 * Pass `betting` from `/api/betting/lines` so Vegas consensus is not invented.
 */
export function getGameWeekBundle(
  gameId: string,
  games: ScheduleGame[] = SCHEDULE_GAMES,
  betting?: GameWeekBettingLine | null
): GameWeekBundle {
  const pool = games.length ? games : SCHEDULE_GAMES;
  const game = pool.find((g) => g.id === gameId) ?? SCHEDULE_GAMES.find((g) => g.id === gameId) ?? SCHEDULE_GAMES[0];
  return generateBundle(game, betting);
}

