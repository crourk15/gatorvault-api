/**
 * Florida-only live scoreboard from ESPN CFB scoreboard.
 * Hidden feed for Gators Live — not an ESPN embed.
 */
'use strict';

const { parseEasternKickoff } = require('./eastern-kickoff');

const PREGAME_HOURS = 3;
/** Hold the living room + score watch through OT / a long road game. */
const POSTGAME_HOURS = 8;
const FLORIDA_TEAM_ID = '57';
const UF_ABBREVS = new Set(['FLA', 'UF']);
const NOT_UF_ABBREVS = new Set(['FSU', 'FAU', 'FIU', 'FAMU']);
const NOT_UF_NAME = /\b(state|atlantic|a&m|international|tech)\b/i;
/** Fresh enough for a living-room clock; live games go tighter. */
const LIVE_CACHE_MS = 1_500;
const IDLE_CACHE_MS = 4_000;
const ESPN_FETCH_MS = 4_000;
const LAST_GOOD_MS = 60_000;

/** ESPN "Florida State" / FAU must never count as the Gators. */
function isFloridaGatorsTeam(team) {
  if (!team || typeof team !== 'object') return false;
  if (String(team.id) === FLORIDA_TEAM_ID) return true;
  const abbr = String(team.abbreviation || team.abbrev || '').trim().toUpperCase();
  if (UF_ABBREVS.has(abbr)) return true;
  if (NOT_UF_ABBREVS.has(abbr)) return false;
  const name = String(team.displayName || team.shortDisplayName || team.name || '').trim();
  if (!name || NOT_UF_NAME.test(name)) return false;
  return /^florida(?:\s+gators)?$/i.test(name);
}

const UF_2026_GAMES = [
  { id: 'fau', opp: 'FAU Owls', date: 'September 5, 2026 7:45 PM ET' },
  { id: 'campbell', opp: 'Campbell Camels', date: 'September 12, 2026 5:30 PM ET' },
  { id: 'auburn', opp: 'Auburn Tigers', date: 'September 19, 2026 7:00 PM ET' },
  { id: 'ole-miss', opp: 'Ole Miss Rebels', date: 'September 26, 2026 3:30 PM ET' },
  { id: 'missouri', opp: 'Missouri Tigers', date: 'October 3, 2026 3:30 PM ET' },
  { id: 'south-carolina', opp: 'South Carolina Gamecocks', date: 'October 10, 2026 TBA' },
  { id: 'texas', opp: 'Texas Longhorns', date: 'October 17, 2026 12:00 PM ET' },
  { id: 'georgia', opp: 'Georgia Bulldogs', date: 'October 31, 2026 3:30 PM ET' },
  { id: 'oklahoma', opp: 'Oklahoma Sooners', date: 'November 7, 2026 7:45 PM ET' },
  { id: 'kentucky', opp: 'Kentucky Wildcats', date: 'November 14, 2026 6:15 PM ET' },
  { id: 'vanderbilt', opp: 'Vanderbilt Commodores', date: 'November 21, 2026 12:00 PM ET' },
  { id: 'fsu', opp: 'Florida State Seminoles', date: 'November 27, 2026 3:30 PM ET' },
];

let scoreboardCache = { at: 0, data: null };
let lastGoodBoard = { at: 0, payload: null };
let espnInFlight = null;

function scoreboardCacheMs() {
  if (lastGoodBoard.payload?.board?.live) return LIVE_CACHE_MS;
  return IDLE_CACHE_MS;
}

function rememberGoodBoard(payload) {
  if (payload && payload.ok && payload.board) {
    lastGoodBoard = { at: Date.now(), payload };
  }
}

function staleGoodBoard() {
  if (!lastGoodBoard.payload || Date.now() - lastGoodBoard.at > LAST_GOOD_MS) return null;
  return lastGoodBoard.payload;
}

async function httpGetJson(url, headers) {
  const impl = typeof fetch === 'function' ? fetch : require('node-fetch');
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), ESPN_FETCH_MS)
    : null;
  try {
    const res = await impl(url, {
      headers,
      timeout: ESPN_FETCH_MS,
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) throw new Error(`espn_scoreboard_${res.status}`);
    return res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function ordinalPeriod(period) {
  const n = Number(period);
  if (!Number.isFinite(n) || n < 1) return null;
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  if (n === 4) return '4th';
  return `OT${n - 4 === 1 ? '' : n - 4}`;
}

function isInProgressState(state) {
  return /in|live|halftime|end.?period|end.?half/i.test(state || '');
}

function isPrematchState(state) {
  return /pre|sched|status_scheduled/i.test(state || '') || !state;
}

function extractFloridaGame(scoreboard) {
  const events = scoreboard?.events || [];
  for (const event of events) {
    const comps = event.competitions || [];
    for (const comp of comps) {
      const competitors = comp.competitors || [];
      const florida = competitors.find((c) => isFloridaGatorsTeam(c.team));
      if (!florida) continue;
      const opponent = competitors.find((c) => c !== florida);
      const type = comp.status?.type || {};
      const state = String(type.name || type.state || '').toLowerCase();
      const completed = Boolean(type.completed) || /final/i.test(state);
      const live = !completed && isInProgressState(state);
      const clock = String(comp.status?.displayClock || '').trim() || null;
      const period = Number(comp.status?.period) || null;
      const detail = String(type.detail || type.shortDetail || '').trim();
      const ufScore = florida.score != null && florida.score !== '' ? Number(florida.score) : null;
      const oppScore = opponent?.score != null && opponent.score !== '' ? Number(opponent.score) : null;

      return {
        eventId: String(event.id || comp.id || ''),
        opponent: opponent?.team?.displayName || opponent?.team?.shortDisplayName || 'Opponent',
        opponentShort:
          opponent?.team?.abbreviation || opponent?.team?.shortDisplayName || opponent?.team?.displayName || 'OPP',
        ufScore: Number.isFinite(ufScore) ? ufScore : null,
        oppScore: Number.isFinite(oppScore) ? oppScore : null,
        state,
        completed,
        live,
        clock,
        period,
        detail,
        possession: comp.situation?.possession || null,
      };
    }
  }
  return null;
}

function buildStatusLine(game) {
  if (!game) return 'Scheduled';
  if (game.completed) return game.detail && /final/i.test(game.detail) ? game.detail : 'Final';
  if (/halftime/i.test(game.detail || '') || /halftime/i.test(game.state || '')) return 'Halftime';
  const q = ordinalPeriod(game.period);
  if (game.live && q && game.clock) return q + ' quarter · ' + game.clock;
  if (game.live && game.detail) {
    return /live|in progress|halftime/i.test(game.detail) ? game.detail : 'In progress · ' + game.detail;
  }
  if (game.live) return 'In progress';
  return game.detail || 'Scheduled';
}

function toBettingOverlay(game) {
  if (!game) return null;
  return {
    homeScore: game.ufScore,
    awayScore: game.oppScore,
    status: buildStatusLine(game),
    clock: game.clock,
    period: game.period,
    live: game.live,
    completed: game.completed,
    scoreSource: 'espn',
  };
}

/** Kickoff rows from the live schedule board. The baked list is the fallback. */
function scheduleKickoffGames() {
  try {
    const { getScheduleBoard } = require('./schedule-board');
    const board = getScheduleBoard(2026);
    const games = Array.isArray(board?.games) ? board.games : [];
    const rows = [];
    for (const g of games) {
      if (!g || g.kind === 'bye') continue;
      const id = String(g.id || '').trim();
      if (!id || id.startsWith('bye')) continue;
      const date = String(g.date || '').trim();
      if (!date) continue;
      rows.push({ id, opp: g.opp, date });
    }
    if (rows.length) return rows;
  } catch {
    /* baked list */
  }
  return UF_2026_GAMES;
}

function featuredUfGame(now = new Date()) {
  const t = now.getTime();
  let current = null;
  let next = null;
  let nextTs = Infinity;
  for (const g of scheduleKickoffGames()) {
    const kick = parseEasternKickoff(g.date);
    if (!kick) continue;
    const start = kick.getTime() - PREGAME_HOURS * 3600_000;
    const end = kick.getTime() + POSTGAME_HOURS * 3600_000;
    if (t >= start && t <= end) {
      current = { ...g, kickoffIso: kick.toISOString() };
      break;
    }
    if (kick.getTime() > t && kick.getTime() < nextTs) {
      nextTs = kick.getTime();
      next = { ...g, kickoffIso: kick.toISOString() };
    }
  }
  return current || next || null;
}

function isUfGameLiveWindow(now = new Date()) {
  const t = now.getTime();
  for (const g of scheduleKickoffGames()) {
    const opp = String(g.opp || '').trim();
    if (String(g.id || '') === 'bowl' && (!opp || /^(tbd|—|-)$/i.test(opp))) continue;
    const kick = parseEasternKickoff(g.date);
    if (!kick) continue;
    const start = kick.getTime() - PREGAME_HOURS * 3600_000;
    const end = kick.getTime() + POSTGAME_HOURS * 3600_000;
    if (t >= start && t <= end) return true;
  }
  return false;
}

function easternYmd(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (!Number.isFinite(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
  return parts.replace(/-/g, '');
}

function espnScoreboardUrl(now, featured) {
  if (process.env.ESPN_CFB_SCOREBOARD_URL) return process.env.ESPN_CFB_SCOREBOARD_URL;
  const kick = featured?.kickoffIso ? new Date(featured.kickoffIso) : now;
  const dates = easternYmd(kick || now);
  const qs = new URLSearchParams({ groups: '80', limit: '300' });
  if (dates) qs.set('dates', dates);
  return `https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?${qs}`;
}

async function fetchEspnScoreboard({ force = false, now, featured } = {}) {
  const ttl = scoreboardCacheMs();
  if (!force && scoreboardCache.data && Date.now() - scoreboardCache.at < ttl) {
    return scoreboardCache.data;
  }
  if (espnInFlight) return espnInFlight;
  espnInFlight = httpGetJson(espnScoreboardUrl(now || new Date(), featured), {
    Accept: 'application/json',
    'User-Agent': 'GatorVaultGatorsLive/1.0',
  })
    .then((data) => {
      scoreboardCache = { at: Date.now(), data };
      return data;
    })
    .finally(() => {
      espnInFlight = null;
    });
  return espnInFlight;
}

async function getUfLiveBoard(options = {}) {
  const now = options.asOf ? new Date(options.asOf) : new Date();
  const force = options.force === true;
  const featured = featuredUfGame(now);
  const inWindow = isUfGameLiveWindow(now);

  if (!inWindow && !force) {
    return {
      ok: true,
      mode: 'ready',
      inWindow: false,
      featured,
      board: null,
      overlay: null,
      source: null,
    };
  }

  try {
    const scoreboard =
      options.scoreboard ||
      (await fetchEspnScoreboard({
        force: options.refresh === true,
        now,
        featured,
      }));
    const game = extractFloridaGame(scoreboard);
    if (!game) {
      const kept = staleGoodBoard();
      if (kept?.board) {
        return { ...kept, stale: true, waiting: true };
      }
      return {
        ok: true,
        mode: 'live-window',
        inWindow: true,
        featured,
        board: null,
        overlay: null,
        source: 'espn',
        waiting: true,
      };
    }
    const status = buildStatusLine(game);
    const board = {
      ...game,
      status,
      matchup: 'Florida vs ' + game.opponent,
    };
    const payload = {
      ok: true,
      mode: 'live-window',
      inWindow: true,
      featured,
      board,
      overlay: toBettingOverlay(game),
      source: 'espn',
      fetchedAt: new Date().toISOString(),
    };
    rememberGoodBoard(payload);
    return payload;
  } catch (err) {
    const kept = staleGoodBoard();
    if (kept) {
      return { ...kept, stale: true, error: err.message || String(err) };
    }
    return {
      ok: false,
      mode: inWindow ? 'live-window' : 'ready',
      inWindow,
      featured,
      board: null,
      overlay: null,
      error: err.message || String(err),
    };
  }
}

function resetUfLiveScoreCache() {
  scoreboardCache = { at: 0, data: null };
  lastGoodBoard = { at: 0, payload: null };
  espnInFlight = null;
}

module.exports = {
  UF_2026_GAMES,
  PREGAME_HOURS,
  POSTGAME_HOURS,
  FLORIDA_TEAM_ID,
  isFloridaGatorsTeam,
  extractFloridaGame,
  buildStatusLine,
  toBettingOverlay,
  scheduleKickoffGames,
  featuredUfGame,
  isUfGameLiveWindow,
  getUfLiveBoard,
  fetchEspnScoreboard,
  espnScoreboardUrl,
  easternYmd,
  resetUfLiveScoreCache,
  isInProgressState,
  isPrematchState,
  LIVE_CACHE_MS,
  IDLE_CACHE_MS,
  ESPN_FETCH_MS,
};
