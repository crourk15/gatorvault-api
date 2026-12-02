/**
 * ESPN college-football universe: every team roster from Power 4 through D3,
 * plus team-page counting stats when ESPN actually publishes them.
 *
 * Identity (name / school / ht / wt / class / listed position) comes from
 * rosters. Production stats come from /team/stats HTML player tables.
 * Offensive line has almost no ESPN counting stats — PFF overlay fills PPG
 * only when we already have a real grade. Do not invent OL production.
 */
const fs = require('fs');
const path = require('path');

const UA = 'Mozilla/5.0';
const HTML_HEADERS = { 'User-Agent': UA };
const JSON_HEADERS = { 'User-Agent': UA, Accept: 'application/json' };
const TEAMS_URL =
  'https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams?limit=1000';
const STANDINGS_URL = (group) =>
  `https://site.api.espn.com/apis/v2/sports/football/college-football/standings?group=${group}&season=2026`;
const ROSTER_URL = (id) =>
  `https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams/${id}/roster`;
const STATS_URL = (id) => `https://www.espn.com/college-football/team/stats/_/id/${id}`;

const P4_CONFS = new Set([
  'southeastern conference',
  'sec',
  'big ten conference',
  'big ten',
  'atlantic coast conference',
  'acc',
  'big 12 conference',
  'big 12',
]);
const P4_INDEPENDENTS = new Set(['notre dame']);

const DEFAULT_CACHE = process.env.GVPS_UNIVERSE_CACHE || '/tmp/gvps-espn-cache';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url, { timeoutMs = 25000, retries = 2 } = {}) {
  let lastErr;
  for (let i = 0; i <= retries; i += 1) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: JSON_HEADERS,
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      return await res.json();
    } catch (err) {
      lastErr = err;
      await sleep(400 * (i + 1));
    } finally {
      clearTimeout(t);
    }
  }
  throw lastErr;
}

async function fetchText(url, { timeoutMs = 25000, retries = 2 } = {}) {
  let lastErr;
  for (let i = 0; i <= retries; i += 1) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: HTML_HEADERS,
        signal: ctrl.signal,
      });
      if (res.status === 202 || res.status === 429) {
        await sleep(800 * (i + 1));
        lastErr = new Error(`HTTP ${res.status} ${url}`);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      const html = await res.text();
      if (html.length < 5000) {
        lastErr = new Error(`short HTML ${html.length} ${url}`);
        await sleep(600 * (i + 1));
        continue;
      }
      return html;
    } catch (err) {
      lastErr = err;
      await sleep(400 * (i + 1));
    } finally {
      clearTimeout(t);
    }
  }
  throw lastErr;
}

function cachePath(dir, key) {
  return path.join(dir, `${key}.json`);
}

function readCache(dir, key) {
  try {
    return JSON.parse(fs.readFileSync(cachePath(dir, key), 'utf8'));
  } catch {
    return null;
  }
}

function writeCache(dir, key, value) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(cachePath(dir, key), `${JSON.stringify(value)}\n`);
}

async function mapPool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i;
      i += 1;
      out[idx] = await fn(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, limit) }, worker));
  return out;
}

function walkStandings(node, conf, out) {
  const name = node && node.name;
  const isConf = node && node.isConference;
  const cur = isConf ? name : conf;
  const entries = (node && node.standings && node.standings.entries) || [];
  for (const entry of entries) {
    const team = (entry && entry.team) || {};
    if (!team.id) continue;
    out.set(String(team.id), {
      id: String(team.id),
      name: team.displayName || team.name || '',
      conference: cur || '',
    });
  }
  for (const child of (node && node.children) || []) walkStandings(child, cur, out);
}

function tierFor(conference, subdivision) {
  const conf = String(conference || '').trim().toLowerCase();
  const sub = String(subdivision || '').trim().toLowerCase();
  if (P4_INDEPENDENTS.has(conf) || P4_INDEPENDENTS.has(sub)) return 'p4';
  if (sub === 'fcs') return 'fcs';
  if (sub === 'd2') return 'd2';
  if (sub === 'd3') return 'd3';
  if (sub === 'd2d3') return 'd2d3';
  if (P4_CONFS.has(conf)) return 'p4';
  if (sub === 'fbs' || sub === 'g5') return 'g5';
  return 'g5';
}

async function loadTeamDirectory({ cacheDir = DEFAULT_CACHE, season = 2026 } = {}) {
  const cached = readCache(cacheDir, `teams-${season}`);
  if (cached && Array.isArray(cached.teams) && cached.teams.length > 100) return cached;

  const [list, fbs, fcs] = await Promise.all([
    fetchJson(TEAMS_URL),
    fetchJson(STANDINGS_URL(80)),
    fetchJson(STANDINGS_URL(81)),
  ]);
  const fbsMap = new Map();
  const fcsMap = new Map();
  walkStandings(fbs, null, fbsMap);
  walkStandings(fcs, null, fcsMap);

  const raw = ((((list || {}).sports || [])[0] || {}).leagues || [])[0] || {};
  const teams = (raw.teams || []).map((row) => {
    const team = row.team || row;
    const id = String(team.id);
    const fbsRow = fbsMap.get(id);
    const fcsRow = fcsMap.get(id);
    let subdivision = 'd2d3';
    let conference = '';
    if (fbsRow) {
      subdivision = 'fbs';
      conference = fbsRow.conference;
    } else if (fcsRow) {
      subdivision = 'fcs';
      conference = fcsRow.conference;
    }
    const displayName = team.displayName || team.name || '';
    let conferenceTier = fbsRow ? tierFor(conference, 'fbs') : fcsRow ? 'fcs' : 'd2d3';
    if (/notre dame/i.test(displayName) || /notre dame/i.test(conference)) conferenceTier = 'p4';
    return {
      id,
      name: displayName,
      abbreviation: team.abbreviation || '',
      location: team.location || '',
      conference,
      subdivision,
      conferenceTier,
    };
  });

  const payload = {
    generatedAt: new Date().toISOString(),
    season,
    teamCount: teams.length,
    fbs: teams.filter((t) => t.subdivision === 'fbs').length,
    fcs: teams.filter((t) => t.subdivision === 'fcs').length,
    d2d3: teams.filter((t) => t.subdivision === 'd2d3').length,
    teams,
  };
  writeCache(cacheDir, `teams-${season}`, payload);
  return payload;
}

function parseRosterPlayer(item, team) {
  const pos = (item.position && (item.position.abbreviation || item.position.displayName)) || '';
  const exp = item.experience || {};
  return {
    espnId: String(item.id || ''),
    name: item.displayName || `${item.firstName || ''} ${item.lastName || ''}`.trim(),
    jersey: item.jersey || item.displayJersey || null,
    position: String(pos || '').toUpperCase(),
    heightInches: item.height != null ? Number(item.height) : null,
    ht: item.displayHeight || null,
    wt: item.weight != null ? Number(item.weight) : null,
    experience: {
      abbreviation: exp.abbreviation || '',
      displayValue: exp.displayValue || exp.name || '',
    },
    fromSchool: team.name,
    school: team.name,
    conference: team.conference,
    conferenceTier: team.conferenceTier,
    subdivision: team.subdivision,
    teamId: team.id,
    source: 'espn-roster',
  };
}

async function loadRoster(team, { cacheDir = DEFAULT_CACHE } = {}) {
  const key = `roster-${team.id}`;
  const cached = readCache(cacheDir, key);
  if (cached && Array.isArray(cached.players)) return cached;
  try {
    const data = await fetchJson(ROSTER_URL(team.id));
    const groups = data.athletes || [];
    const players = [];
    for (const group of groups) {
      for (const item of group.items || []) {
        const row = parseRosterPlayer(item, team);
        if (row.name) players.push(row);
      }
    }
    const payload = { teamId: team.id, playerCount: players.length, players };
    writeCache(cacheDir, key, payload);
    return payload;
  } catch (err) {
    return { teamId: team.id, playerCount: 0, players: [], error: String(err.message || err) };
  }
}

function parseEspnfitt(html) {
  const text = String(html || '');
  const m =
    text.match(/window\['__espnfitt__'\]\s*=\s*(\{[\s\S]*?\});\s*<\/script>/) ||
    text.match(/window\["__espnfitt__"\]\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

function statsFromTeamPage(html) {
  const fitt = parseEspnfitt(html);
  const groups = fitt && fitt.page && fitt.page.content && fitt.page.content.stats && fitt.page.content.stats.playerStats;
  if (!Array.isArray(groups)) return { players: [], hasStats: false };
  const byId = new Map();
  for (const group of groups) {
    if (!Array.isArray(group)) continue;
    for (const row of group) {
      const athlete = row.athlete || {};
      const href = String(athlete.href || '');
      const idMatch = href.match(/\/id\/(\d+)/);
      const id = idMatch ? idMatch[1] : athlete.uid && String(athlete.uid).split('~a:').pop();
      if (!id) continue;
      const rec = byId.get(id) || {
        espnId: String(id),
        name: athlete.name || '',
        position: String(athlete.position || '').toUpperCase(),
        stats: {},
      };
      const stats = (row.statGroups && row.statGroups.stats) || [];
      for (const stat of stats) {
        if (!stat || !stat.name) continue;
        const value = Number(stat.value);
        if (Number.isFinite(value)) rec.stats[stat.name] = value;
      }
      byId.set(id, rec);
    }
  }
  return { players: [...byId.values()], hasStats: byId.size > 0 };
}

async function loadTeamStats(team, { cacheDir = DEFAULT_CACHE } = {}) {
  const key = `stats-${team.id}`;
  const cached = readCache(cacheDir, key);
  if (cached && cached.players) return cached;
  try {
    const html = await fetchText(STATS_URL(team.id));
    const parsed = statsFromTeamPage(html);
    const payload = { teamId: team.id, ...parsed };
    writeCache(cacheDir, key, payload);
    return payload;
  } catch (err) {
    const payload = { teamId: team.id, players: [], hasStats: false, error: String(err.message || err) };
    writeCache(cacheDir, key, payload);
    return payload;
  }
}

const LEAGUE_TABLES = [
  {
    key: 'passing',
    view: 'offense',
    stat: 'passing',
    rename: { interceptions: 'passingInterceptions', sacks: 'sacksTaken' },
  },
  { key: 'rushing', view: 'offense', stat: 'rushing', rename: {} },
  { key: 'receiving', view: 'offense', stat: 'receiving', rename: {} },
  {
    key: 'defensive',
    view: 'defense',
    path: '/college-football/stats/player/_/season/2026/seasontype/2/view/defense/table/defensive/sort/totalTackles/dir/desc',
    rename: {},
  },
];

function leaguePageUrl(spec, page) {
  const path =
    spec.path ||
    `/college-football/stats/player/_/view/${spec.view}/stat/${spec.stat}/season/2026/seasontype/2`;
  let url = `https://www.espn.com${path}`;
  if (page > 1) url += `/page/${page}`;
  return url;
}

function parseStatValue(raw) {
  if (raw == null || raw === '' || raw === '-') return null;
  const n = Number(String(raw).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function statsFromLeaguePage(html, rename = {}) {
  const fitt = parseEspnfitt(html);
  const rows =
    fitt && fitt.page && fitt.page.content && fitt.page.content.statistics && fitt.page.content.statistics.playerStats;
  const meta = fitt && fitt.page && fitt.page.content && fitt.page.content.statistics && fitt.page.content.statistics.metadata;
  const totalPages = Number(meta && meta.totalPages) || 1;
  if (!Array.isArray(rows) || !rows.length) return { players: [], totalPages, hasStats: false };
  const players = rows.map((row) => {
    const athlete = (row && row.athlete) || {};
    const href = String(athlete.href || '');
    const idMatch = href.match(/\/id\/(\d+)/);
    const stats = {};
    for (const stat of row.stats || []) {
      if (!stat || !stat.name) continue;
      const value = parseStatValue(stat.value);
      if (value == null) continue;
      const key = rename[stat.name] || stat.name;
      stats[key] = value;
    }
    return {
      espnId: idMatch ? idMatch[1] : '',
      name: athlete.name || '',
      team: athlete.team || '',
      position: String(athlete.position || '').toUpperCase(),
      stats,
    };
  });
  return { players, totalPages, hasStats: players.length > 0 };
}

async function loadLeagueTable(spec, { cacheDir = DEFAULT_CACHE, concurrency = 6, onProgress = null } = {}) {
  const firstKey = `league-${spec.key}-p1`;
  let first = readCache(cacheDir, firstKey);
  if (!first || !Array.isArray(first.players) || !first.players.length) {
    const html = await fetchText(leaguePageUrl(spec, 1));
    first = statsFromLeaguePage(html, spec.rename);
    writeCache(cacheDir, firstKey, first);
  }
  const totalPages = Math.max(1, Number(first.totalPages) || 1);
  const pages = [first];
  const rest = [];
  for (let page = 2; page <= totalPages; page += 1) rest.push(page);
  const fetched = await mapPool(rest, concurrency, async (page) => {
    const key = `league-${spec.key}-p${page}`;
    const cached = readCache(cacheDir, key);
    if (cached && Array.isArray(cached.players) && cached.players.length) {
      if (onProgress) onProgress({ table: spec.key, page, totalPages });
      return cached;
    }
    const html = await fetchText(leaguePageUrl(spec, page));
    const parsed = statsFromLeaguePage(html, spec.rename);
    writeCache(cacheDir, key, parsed);
    if (onProgress) onProgress({ table: spec.key, page, totalPages, n: parsed.players.length });
    return parsed;
  });
  for (const row of fetched) pages.push(row);
  const byId = new Map();
  for (const page of pages) {
    for (const player of page.players || []) {
      if (!player.espnId) continue;
      const prev = byId.get(player.espnId) || { ...player, stats: {} };
      prev.stats = { ...prev.stats, ...player.stats };
      prev.name = prev.name || player.name;
      prev.position = prev.position || player.position;
      byId.set(player.espnId, prev);
    }
  }
  return { key: spec.key, totalPages, players: [...byId.values()] };
}

async function loadLeagueStats({ cacheDir = DEFAULT_CACHE, concurrency = 6, onProgress = null } = {}) {
  const cached = readCache(cacheDir, 'league-stats-merged');
  if (cached && Array.isArray(cached.players) && cached.players.length > 100) return cached;
  const tables = [];
  for (const spec of LEAGUE_TABLES) {
    const table = await loadLeagueTable(spec, { cacheDir, concurrency, onProgress });
    tables.push(table);
    if (onProgress) onProgress({ table: spec.key, done: true, players: table.players.length, totalPages: table.totalPages });
  }
  const byId = new Map();
  for (const table of tables) {
    for (const player of table.players) {
      const prev = byId.get(player.espnId) || { espnId: player.espnId, name: player.name, position: player.position, stats: {} };
      prev.stats = { ...prev.stats, ...player.stats };
      prev.name = prev.name || player.name;
      prev.position = prev.position || player.position;
      byId.set(player.espnId, prev);
    }
  }
  const payload = {
    generatedAt: new Date().toISOString(),
    playerCount: byId.size,
    tables: tables.map((row) => ({ key: row.key, players: row.players.length, totalPages: row.totalPages })),
    players: [...byId.values()],
  };
  writeCache(cacheDir, 'league-stats-merged', payload);
  return payload;
}

function mergeRosterAndStats(rosterPlayers, statPlayers) {
  const byId = new Map(
    (statPlayers || []).filter((row) => row && row.espnId).map((row) => [String(row.espnId), row])
  );
  return rosterPlayers.map((player) => {
    const hit = byId.get(String(player.espnId));
    if (!hit) return { ...player, stats: player.stats || {} };
    return {
      ...player,
      stats: { ...(player.stats || {}), ...(hit.stats || {}) },
    };
  });
}

function playerHasStats(player) {
  const stats = player && player.stats;
  return !!(stats && Object.keys(stats).length);
}

let cachedLeagueMemo = null;

/** Disk only — never fetch. Hourly enter scoring can reuse the universe cache. */
function readCachedLeagueStats(cacheDir = DEFAULT_CACHE) {
  if (cachedLeagueMemo && cachedLeagueMemo.cacheDir === cacheDir) return cachedLeagueMemo.payload;
  const merged = readCache(cacheDir, 'league-stats-merged');
  if (merged && Array.isArray(merged.players) && merged.players.length) {
    cachedLeagueMemo = { cacheDir, payload: merged };
    return merged;
  }
  const byId = new Map();
  try {
    for (const file of fs.readdirSync(cacheDir)) {
      if (!/^league-[a-z]+-p\d+\.json$/i.test(file)) continue;
      const page = JSON.parse(fs.readFileSync(path.join(cacheDir, file), 'utf8'));
      for (const player of page.players || []) {
        if (!player || !player.espnId) continue;
        const prev = byId.get(player.espnId) || { ...player, stats: {} };
        prev.stats = { ...prev.stats, ...(player.stats || {}) };
        prev.name = prev.name || player.name;
        prev.position = prev.position || player.position;
        byId.set(player.espnId, prev);
      }
    }
  } catch {
    /* cache miss is a no-stats enter, not a scrape */
  }
  const payload = { players: [...byId.values()], playerCount: byId.size };
  cachedLeagueMemo = { cacheDir, payload };
  return payload;
}

function findCachedLeaguePlayer(espnId, cacheDir = DEFAULT_CACHE) {
  const id = String(espnId || '').trim();
  if (!id) return null;
  const league = readCachedLeagueStats(cacheDir);
  return (league.players || []).find((row) => String(row.espnId) === id) || null;
}

const ROOM_LEAGUE_POS = {
  S: new Set(['S', 'SAF', 'SAFETY', 'FS', 'SS', 'DB']),
  CB: new Set(['CB', 'DB']),
  LB: new Set(['LB', 'ILB', 'OLB', 'MLB']),
  EDGE: new Set(['EDGE', 'DE', 'OLB', 'DL']),
  IDL: new Set(['DT', 'DL', 'NT', 'IDL']),
};

function cachedLeaguePoolForRoom(room, cacheDir = DEFAULT_CACHE) {
  const key = String(room || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  const allowed = ROOM_LEAGUE_POS[key];
  if (!allowed) return [];
  const league = readCachedLeagueStats(cacheDir);
  return (league.players || []).filter((row) => allowed.has(String(row.position || '').toUpperCase()));
}

async function loadUniverse({
  cacheDir = DEFAULT_CACHE,
  concurrency = 8,
  maxTeams = 0,
  includeStats = true,
  onProgress = null,
} = {}) {
  const directory = await loadTeamDirectory({ cacheDir });
  const teams = maxTeams > 0 ? directory.teams.slice(0, maxTeams) : directory.teams;
  let done = 0;
  const rows = await mapPool(teams, concurrency, async (team) => {
    const roster = await loadRoster(team, { cacheDir });
    done += 1;
    if (onProgress && (done % 25 === 0 || done === teams.length)) {
      onProgress({ done, total: teams.length, team: team.name, players: roster.playerCount, hasStats: null });
    }
    return {
      team,
      players: roster.players || [],
      rosterError: roster.error || null,
    };
  });
  let league = { players: [], playerCount: 0, tables: [] };
  if (includeStats) {
    league = await loadLeagueStats({
      cacheDir,
      concurrency: Math.min(6, concurrency),
      onProgress: (row) => {
        if (onProgress && row) onProgress({ league: true, ...row });
      },
    });
  }
  const players = [];
  const teamsOut = [];
  let teamsWithStats = 0;
  for (const row of rows) {
    const merged = mergeRosterAndStats(row.players, league.players || []);
    const withStats = merged.filter(playerHasStats).length;
    if (withStats) teamsWithStats += 1;
    teamsOut.push({
      id: row.team.id,
      name: row.team.name,
      conference: row.team.conference,
      conferenceTier: row.team.conferenceTier,
      subdivision: row.team.subdivision,
      players: merged.length,
      hasStats: withStats > 0,
      playersWithStats: withStats,
    });
    for (const player of merged) players.push(player);
  }
  return {
    generatedAt: new Date().toISOString(),
    season: 2026,
    teamCount: teams.length,
    fbs: directory.fbs,
    fcs: directory.fcs,
    d2d3: directory.d2d3,
    teamsWithStats,
    statsPlayers: league.playerCount || 0,
    statsTables: league.tables || [],
    playerCount: players.length,
    teams: teamsOut,
    players,
  };
}

module.exports = {
  DEFAULT_CACHE,
  loadTeamDirectory,
  loadRoster,
  loadTeamStats,
  loadLeagueStats,
  loadUniverse,
  mergeRosterAndStats,
  playerHasStats,
  readCachedLeagueStats,
  findCachedLeaguePlayer,
  cachedLeaguePoolForRoom,
  statsFromTeamPage,
  statsFromLeaguePage,
  tierFor,
};
