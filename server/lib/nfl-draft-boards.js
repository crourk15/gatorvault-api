/**
 * Early NFL draft projections are not GatorVault portal buys.
 *
 * A prospect is a clear Day 1–2 pick (rounds 1–3, overall rank 1–96) when:
 * - Mel Kiper or Jordan Reid ranks him inside that window, or
 * - the public consensus board's median is inside that window on at least
 *   10 sources (Draftanomics' own "not thin" bar).
 *
 * One thin mention is not enough. The last good snapshot is what the hunt
 * scan reads. Refresh writes a new snapshot only when every board parses.
 */
const fs = require('fs');
const path = require('path');

const BOARDS_FILE = path.join(__dirname, '..', 'data', 'portal', 'nfl-draft-boards.json');
const DRAFTS_FILE = path.join(__dirname, '..', 'data', 'portal', 'declared-drafts.json');
const EARLY_RANK_MAX = 96;
const CLEAR_SOURCE_MIN = 10;
const PICKS_PER_ROUND = 32;

const SOURCE_PAGES = [
  {
    id: 'kiper',
    label: 'Mel Kiper',
    url: 'https://www.espn.com/nfl/draft2027/story/_/id/50182998/2027-nfl-draft-rankings-kiper-big-board-top-prospects',
  },
  {
    id: 'reid',
    label: 'Jordan Reid',
    url: 'https://www.espn.com/nfl/draft2027/story/_/id/50068479/2027-nfl-draft-rankings-jordan-reid-top-prospects-players-positions',
  },
  {
    id: 'consensus',
    label: 'Draftanomics public consensus',
    url: 'https://draftanomics.com/consensus-board',
  },
];

let cache = null;

function decode(raw) {
  return String(raw || '')
    .replace(/&#x27;|&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&nbsp;/gi, ' ');
}

function nameKey(raw) {
  let s = decode(raw)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.’']/g, '')
    .replace(/\./g, ' ')
    .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let prev;
  do {
    prev = s;
    s = s.replace(/\b([a-z])\s+([a-z])\b/g, '$1$2');
  } while (s !== prev);
  return s;
}

function schoolKey(raw) {
  const s = decode(raw)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\./g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  const rules = [
    [/miami(?:\s+\(?oh\b|\s+ohio|\s+redhawks\b)/, 'miami ohio'],
    [/\bmiami\b/, 'miami'],
    [/ole miss|mississippi rebels/, 'ole miss'],
    [/mississippi state|miss state/, 'mississippi state'],
    [/michigan state/, 'michigan state'],
    [/\bmichigan\b/, 'michigan'],
    [/ohio state/, 'ohio state'],
    [/oklahoma state/, 'oklahoma state'],
    [/\boklahoma\b/, 'oklahoma'],
    [/penn state/, 'penn state'],
    [/florida state/, 'florida state'],
    [/\bflorida\b/, 'florida'],
    [/arizona state/, 'arizona state'],
    [/\barizona\b/, 'arizona'],
    [/iowa state/, 'iowa state'],
    [/\biowa\b/, 'iowa'],
    [/washington state/, 'washington state'],
    [/\bwashington\b/, 'washington'],
    [/north carolina state|nc state/, 'nc state'],
    [/north carolina/, 'north carolina'],
    [/south carolina/, 'south carolina'],
    [/west virginia/, 'west virginia'],
    [/virginia tech/, 'virginia tech'],
    [/\bvirginia\b/, 'virginia'],
    [/georgia tech/, 'georgia tech'],
    [/\bgeorgia\b/, 'georgia'],
    [/texas tech/, 'texas tech'],
    [/texas a and m|texas am/, 'texas am'],
    [/north texas/, 'north texas'],
    [/\btexas\b/, 'texas'],
    [/southern california|\busc\b/, 'usc'],
    [/southern methodist|\bsmu\b/, 'smu'],
    [/central florida|\bucf\b/, 'ucf'],
    [/brigham young|\bbyu\b/, 'byu'],
    [/louisiana state|\blsu\b/, 'lsu'],
    [/boston college/, 'boston college'],
    [/south florida|\busf\b/, 'south florida'],
    [/appalachian state|app state/, 'app state'],
  ];
  for (const [re, key] of rules) {
    if (re.test(s)) return key;
  }
  return s.replace(/\b(university|college)\b/g, ' ').replace(/\s+/g, ' ').trim();
}

function looseSchool(raw) {
  return decode(raw)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\./g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(university|college)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function schoolsMatch(a, b) {
  const ka = schoolKey(a);
  const kb = schoolKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  // "Clemson Tigers" vs "Clemson". Aliased keys stay exact, so Miami (OH)
  // does not match Miami.
  const longRaw = ka.length >= kb.length ? a : b;
  const longKey = ka.length >= kb.length ? ka : kb;
  const shortKey = ka.length >= kb.length ? kb : ka;
  if (!longKey.startsWith(`${shortKey} `)) return false;
  return schoolKey(longRaw) === looseSchool(longRaw);
}

function numOrNull(raw) {
  if (raw == null || raw === 'null' || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function parseEspnBigBoard(html) {
  const cut = String(html || '').split(/<h2>\s*(?:Quarterbacks|Running backs|Rankings by position)/i)[0];
  const rows = [];
  const re = /<h2>([\s\S]*?)<\/h2>/gi;
  let match;
  while ((match = re.exec(cut))) {
    let text = decode(match[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    text = text.replace(/\s+\./g, '.');
    const parsed = text.match(/^(\d+)\.\s+(.+?),\s*([^,]+),\s*(.+)$/);
    if (!parsed) continue;
    const rank = Number(parsed[1]);
    if (!Number.isFinite(rank) || rank < 1) continue;
    rows.push({
      rank,
      name: parsed[2].trim(),
      position: parsed[3].trim(),
      school: parsed[4].replace(/\*/g, '').trim(),
    });
  }
  const seen = new Set();
  return rows.filter((row) => {
    if (seen.has(row.rank)) return false;
    seen.add(row.rank);
    return true;
  });
}

function parseConsensusHtml(html) {
  const text = String(html || '').replace(/\\"/g, '"');
  const players = new Map();
  const playerRe =
    /\{"player_id":"([^"]+)","full_name":"([^"]+)","school":"([^"]*)","position":"([^"]*)","consensus_rank":(null|\d+),"position_rank":(null|\d+),"median_rank":(null|\d+(?:\.\d+)?),"mean_rank":(null|\d+(?:\.\d+)?),"best_rank":(null|\d+(?:\.\d+)?),"worst_rank":(null|\d+(?:\.\d+)?),"iqr":(null|\d+(?:\.\d+)?),"n_sources":(null|\d+),"last_capture":(?:null|"[^"]*"),"movement":(null|-?\d+),"limited_sourcing":(true|false)\}/g;
  let match;
  while ((match = playerRe.exec(text))) {
    const id = match[1];
    const row = {
      id,
      rank: numOrNull(match[5]),
      name: decode(match[2]),
      school: decode(match[3]),
      position: match[4] || '',
      sourceCount: numOrNull(match[12]),
      thin: match[14] === 'true',
      median: null,
      low: null,
      high: null,
    };
    if (!row.name || row.rank == null) continue;
    const prev = players.get(id);
    if (!prev || (row.sourceCount || 0) >= (prev.sourceCount || 0)) players.set(id, row);
  }
  const rangeRe =
    /"(UPCOMING_\d{4}_[^"]+)":\{"best":(null|\d+),"worst":(null|\d+),"median":(null|\d+(?:\.\d+)?)\}/g;
  while ((match = rangeRe.exec(text))) {
    const row = players.get(match[1]);
    if (!row) continue;
    row.low = numOrNull(match[2]);
    row.high = numOrNull(match[3]);
    row.median = numOrNull(match[4]);
  }
  return [...players.values()]
    .map((row) => {
      const { id, ...rest } = row;
      if (rest.median == null) rest.median = rest.rank;
      return rest;
    })
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
}

function emptyDoc() {
  return {
    capturedAt: null,
    earlyRankMax: EARLY_RANK_MAX,
    clearSourceMin: CLEAR_SOURCE_MIN,
    sources: [],
  };
}

function loadDraftBoards(file = BOARDS_FILE) {
  if (cache && cache.file === file) return cache.doc;
  try {
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    cache = { file, doc: doc && typeof doc === 'object' ? doc : emptyDoc() };
  } catch {
    cache = { file, doc: emptyDoc() };
  }
  return cache.doc;
}

function clearDraftBoardCache() {
  cache = null;
}

function playerSchool(player) {
  return player.fromSchool || player.school || player.committedTo || player.previousSchool || '';
}

function earlyDraftProjection(player, boards) {
  if (!player || !player.name) return null;
  const key = nameKey(player.name);
  if (!key) return null;
  const doc = boards || loadDraftBoards();
  const max = Number(doc.earlyRankMax) || EARLY_RANK_MAX;
  const minSources = Number(doc.clearSourceMin) || CLEAR_SOURCE_MIN;
  const school = playerSchool(player);
  const hits = [];
  for (const source of doc.sources || []) {
    for (const row of source.players || []) {
      if (nameKey(row.name) !== key) continue;
      if (school && row.school && !schoolsMatch(school, row.school)) continue;
      hits.push({ source, row });
    }
  }
  if (!hits.length) return null;
  if (!school) {
    const schools = new Set(hits.map((hit) => schoolKey(hit.row.school)).filter(Boolean));
    if (schools.size > 1) return null;
  }
  const byId = new Map();
  for (const hit of hits) {
    if (!byId.has(hit.source.id)) byId.set(hit.source.id, hit);
  }
  const named = [];
  for (const id of ['kiper', 'reid']) {
    const hit = byId.get(id);
    if (hit && hit.row.rank != null && hit.row.rank <= max) {
      named.push({ id, label: hit.source.label || id, rank: hit.row.rank });
    }
  }
  const consensusHit = byId.get('consensus');
  const consensus = consensusHit && consensusHit.row;
  const consensusClear = Boolean(
    consensus &&
      consensus.median != null &&
      consensus.median <= max &&
      Number(consensus.sourceCount) >= minSources &&
      !consensus.thin
  );
  if (!named.length && !consensusClear) return null;
  const ranks = named.map((row) => row.rank);
  if (consensusClear) ranks.push(Number(consensus.median));
  const best = Math.min(...ranks);
  const round = Math.min(3, Math.max(1, Math.ceil(best / PICKS_PER_ROUND)));
  const parts = named.map((row) => `${row.label} #${row.rank}`);
  if (consensusClear) {
    parts.push(
      `consensus #${consensus.rank} (median ${consensus.median}, ${consensus.sourceCount} sources)`
    );
  }
  return {
    nflBound: true,
    nflDraftRound: round,
    nflProjection: `R${round}`,
    bestRank: best,
    reason: parts.join('; '),
  };
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; GatorVaultDraftScan/1.0)',
      Accept: 'text/html',
    },
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.text();
}

async function refreshDraftBoards(opts = {}) {
  const dest = opts.file || BOARDS_FILE;
  const pages = opts.pages || SOURCE_PAGES;
  const fetched = [];
  for (const page of pages) {
    const html = opts.html && opts.html[page.id] != null ? opts.html[page.id] : await fetchText(page.url);
    let players = [];
    if (page.id === 'consensus') players = parseConsensusHtml(html);
    else players = parseEspnBigBoard(html);
    fetched.push({ ...page, players });
  }
  const kiper = fetched.find((row) => row.id === 'kiper');
  const reid = fetched.find((row) => row.id === 'reid');
  const consensus = fetched.find((row) => row.id === 'consensus');
  if (!kiper || kiper.players.length < 15) {
    throw new Error(`Kiper board parsed ${kiper ? kiper.players.length : 0} names`);
  }
  if (!reid || reid.players.length < 25) {
    throw new Error(`Reid board parsed ${reid ? reid.players.length : 0} names`);
  }
  if (!consensus || consensus.players.length < 80) {
    throw new Error(`Consensus board parsed ${consensus ? consensus.players.length : 0} names`);
  }
  const capturedAt = new Date().toISOString();
  const doc = {
    capturedAt,
    earlyRankMax: EARLY_RANK_MAX,
    clearSourceMin: CLEAR_SOURCE_MIN,
    rule:
      'Clear Day 1–2 (overall 1–96): Kiper or Reid rank inside the window, or consensus median inside the window with at least 10 sources and not thin.',
    sources: fetched.map((row) => ({
      id: row.id,
      label: row.label,
      url: row.url,
      capturedAt,
      playerCount: row.players.length,
      players: row.players,
    })),
  };
  if (opts.write !== false) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, `${JSON.stringify(doc, null, 2)}\n`);
    clearDraftBoardCache();
    loadDraftBoards(dest);
  }
  return doc;
}

function draftStayKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function loadDeclaredDrafts(file = DRAFTS_FILE) {
  try {
    const buf = fs.readFileSync(file);
    const text = buf[1] === 0 ? buf.toString('utf16le') : buf.toString('utf8');
    const data = JSON.parse(text.replace(/^\uFEFF/, ''));
    return Array.isArray(data && data.players) ? data.players : [];
  } catch {
    return [];
  }
}

let cachedDeclares = null;
function declaredDrafts() {
  if (!cachedDeclares) cachedDeclares = loadDeclaredDrafts();
  return cachedDeclares;
}

function resetDeclaredDraftCache() {
  cachedDeclares = null;
}

function declaredDraftIndex(list = declaredDrafts()) {
  const bySlug = new Map();
  for (const row of list || []) {
    const slug = draftStayKey(row && (row.slug || row.name));
    if (slug) bySlug.set(slug, row);
  }
  return bySlug;
}

/** They told the sport they are going to the NFL draft. Off the Call. */
function isDeclaredDraft(player, list = declaredDrafts()) {
  if (!player) return false;
  if (player.declaredDraft === true) return true;
  const slug = draftStayKey(player.slug || player.name);
  if (!slug) return false;
  return declaredDraftIndex(list).has(slug);
}

function recordDeclaredDraft(player, file = DRAFTS_FILE) {
  if (!player || !player.name) return null;
  const slug = draftStayKey(player.slug || player.name);
  if (!slug) return null;
  const current = (() => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return { players: [] };
    }
  })();
  const players = Array.isArray(current.players) ? current.players : [];
  const nextRow = {
    slug,
    name: String(player.name).trim(),
    school: String(player.school || player.fromSchool || '').trim() || null,
    room: player.room || null,
    announcedAt: player.announcedAt || player.announcedAtDate || null,
    source: player.source || player.handle || null,
    sourceUrl: player.sourceUrl || null,
    note: player.note || player.text || null,
  };
  const idx = players.findIndex((row) => draftStayKey(row && (row.slug || row.name)) === slug);
  if (idx >= 0) players[idx] = { ...players[idx], ...nextRow };
  else players.push(nextRow);
  const payload = {
    ...current,
    updatedAt: new Date().toISOString(),
    players,
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`);
  resetDeclaredDraftCache();
  return nextRow;
}

module.exports = {
  BOARDS_FILE,
  DRAFTS_FILE,
  EARLY_RANK_MAX,
  CLEAR_SOURCE_MIN,
  SOURCE_PAGES,
  nameKey,
  schoolKey,
  schoolsMatch,
  parseEspnBigBoard,
  parseConsensusHtml,
  loadDraftBoards,
  clearDraftBoardCache,
  earlyDraftProjection,
  refreshDraftBoards,
  loadDeclaredDrafts,
  resetDeclaredDraftCache,
  isDeclaredDraft,
  recordDeclaredDraft,
};
