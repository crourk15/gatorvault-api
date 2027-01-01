/**
 * Portal transfer wire — every enter, then the formula.
 *
 * High-alert desks: @TransferPortal (On3) and @247SportsPortal (247/CBS).
 * Those two get the deepest poll. Plus Nakos's circle (@PeteNakos,
 * @Hayesfawcett3, @SWiltfong_, @On3, @RivalsPortal) and 247's Chris Hummer
 * (@chris_hummer), retweets included, so a Hummer / Hayes NEWS does not
 * wait on a desk RT. Not a GNL writer. National portal tweets would flood
 * Live.
 *
 * Every parsed enter is scored immediately (GVPS) and baked off against
 * the current Call. Hunt-fit Must add / High names stamp CONFIRMED ENTRY
 * and take a slot if they outperform anyone on the five. They do not jump
 * to #1 unless the formula says so. Formula-pass names that miss the Call
 * land on watch / next. Frame / production misses stay on the wire only.
 * Announced return / re-sign drops them off the Call and blocks a future
 * add until they actually enter. Official NFL draft declare drops them the
 * same way — Day 1–2 boards are a separate gate. Fan incoming stays empty.
 * Do not invent names.
 */
const fs = require('fs');
const path = require('path');
const { slugify } = require('./slug');
const { isFloridaSchoolName, portalRoomForPos } = require('./portal-fan-prep');
const { fitsHuntFrame } = require('./portal-buy-score');

const WIRE_FILE = path.join(__dirname, '..', 'data', 'portal', 'transfer-wire.json');
const DURABLE_WIRE = '/var/data/portal/transfer-wire.json';
const HANDLE = 'TransferPortal';
const MAX_POSTS = 40;
const HIGH_ALERT_MAX_POSTS = 100;
const WATCH_CAP = 12;
const HIGH_ALERT_HANDLES = new Set(['TransferPortal', '247SportsPortal']);
const WIRE_HANDLES = [
  { handle: 'TransferPortal', name: 'Transfer Portal', outlet: 'On3', alert: 'high' },
  { handle: '247SportsPortal', name: '247Sports Transfer Portal', outlet: '247Sports', alert: 'high' },
  { handle: 'PeteNakos', name: 'Pete Nakos', outlet: 'On3' },
  { handle: 'Hayesfawcett3', name: 'Hayes Fawcett', outlet: 'On3 / Rivals' },
  { handle: 'SWiltfong_', name: 'Steve Wiltfong', outlet: 'On3 / Rivals' },
  { handle: 'chris_hummer', name: 'Chris Hummer', outlet: '247Sports' },
  { handle: 'On3', name: 'On3', outlet: 'On3' },
  { handle: 'RivalsPortal', name: 'Rivals Portal', outlet: 'Rivals' },
];

const POS_ALTS =
  'Cornerback|Linebacker|Quarterback|Safety|Corner|cornerback|linebacker|quarterback|safety|corner|' +
  'defensive tackle|Defensive Tackle|Defensive tackle|' +
  'SAFETY|EDGE|Edge|edge|CB|DB|SS|FS|STAR|QB|RB|HB|WR|TE|OT|OG|IOL|OL|ILB|OLB|DE|DT|DL|IDL|NT|ATH|' +
  'OC|LB|LS|C|G|P|K|S';

const NAME_ALTS = "[A-Z][A-Za-z.'-]+(?:\\s+(?:[A-Z][A-Za-z.'-]+|Jr\\.?|Sr\\.?|II|III|IV|V))+";

const ENTER_VERB =
  '(?:plans to enter|has entered|intends to enter|is expected to enter|expected to enter|is entering|will enter|is headed to|enters|to enter|is returning to)';

const AT_HANDLE = '(?:\\s*\\(@[A-Za-z0-9_]+\\))?';

const SCHOOL_POS_NAME_RE = new RegExp(
  `(?:(?:NEW|NEWS|BREAKING|New|News|Breaking):\\s*)?(.+?)\\s+(${POS_ALTS})(?:\\s*/\\s*(${POS_ALTS}))?\\s+(${NAME_ALTS})${AT_HANDLE}\\s+${ENTER_VERB}`
);

const NAME_ONLY_RE = new RegExp(
  `\\b(${NAME_ALTS})${AT_HANDLE}\\s+(?:is headed to|is entering|is expected to enter|expected to enter|plans to enter|has entered|will enter|enters|is returning to)\\s+(?:the\\s+)?(?:NCAA\\s+)?(?:@TransferPortal\\s+|transfer\\s+)?portal`,
  ''
);

const RETURN_VERB =
  '(?:is set to return|set to return|is returning|will return|has returned|plans to return|he(?:\'ll| will) return|announced (?:he |his |they |their )?return|is staying (?:at|with|in|home)|will stay (?:at|with|in|home)|has re-?signed|re-?signed|re-signs|resigns with|locked in for|is coming back|coming back)';

const RETURN_TO_PORTAL_RE =
  /return(?:ing|s|ed)?\s+to\s+(?:the\s+)?(?:ncaa\s+)?(?:@TransferPortal\s+|transfer\s+)?portal/i;

const SCHOOL_POS_NAME_RETURN_RE = new RegExp(
  `(?:(?:NEW|NEWS|BREAKING|New|News|Breaking):\\s*)?(.+?)\\s+(${POS_ALTS})(?:\\s*/\\s*(${POS_ALTS}))?\\s+(${NAME_ALTS})${AT_HANDLE}\\s+${RETURN_VERB}`
);

const NAME_ONLY_RETURN_RE = new RegExp(`\\b(${NAME_ALTS})${AT_HANDLE}\\s+${RETURN_VERB}`, '');

const DRAFT_VERB =
  '(?:(?:has\\s+)?(?:officially\\s+)?(?:announced (?:that )?(?:he(?:\'s| is) )?)?(?:is\\s+)?(?:declaring|declares|declared|going) (?:for |to )?(?:the )?(?:20\\d{2} )?NFL\\s+[Dd]raft|' +
  '(?:plans to enter|is entering|will enter|enters) (?:the )?(?:20\\d{2} )?NFL\\s+[Dd]raft(?: class)?)';

const SCHOOL_POS_NAME_DRAFT_RE = new RegExp(
  `(?:(?:NEW|NEWS|BREAKING|New|News|Breaking):\\s*)?(.+?)\\s+(${POS_ALTS})(?:\\s*/\\s*(${POS_ALTS}))?\\s+(${NAME_ALTS})${AT_HANDLE}\\s+${DRAFT_VERB}`
);

const NAME_ONLY_DRAFT_RE = new RegExp(`\\b(${NAME_ALTS})${AT_HANDLE}\\s+${DRAFT_VERB}`, '');

const DRAFT_RUMOR_RE =
  /\b(weighing|considering|could declare|might declare|expected to declare|could go to the (?:nfl )?draft)\b/i;

const NOT_IN_PORTAL_RE = new RegExp(
  `\\b(${NAME_ALTS})${AT_HANDLE}\\s+is not in the (?:ncaa )?transfer portal(?!\\s+yet)`,
  'i'
);

const CLASS_YEAR_RE =
  /\b(?:true\s+)?(?:redshirt(?:ed)?\s+|rs[-.\s]*)?(?:freshman|sophomore|junior|senior|fr\.?|so\.?|jr\.?|sr\.?)\b/gi;

const DEPTH_RANK = { starter: 0, s: 0, rotation: 1, third: 2, roster: 3 };

const TIER_RANK = { 'must-add': 0, high: 1, watch: 2, conditional: 3, stable: 4, hold: 5 };

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function emptyWire() {
  return { ok: true, updatedAt: null, handle: HANDLE, handles: WIRE_HANDLES.map((row) => row.handle), events: [] };
}

function resolveWireFile(file) {
  if (file) return file;
  try {
    if (process.env.NODE_ENV === 'production' && fs.existsSync('/var/data')) {
      return DURABLE_WIRE;
    }
  } catch {
    /* fall through to the git bundle */
  }
  return WIRE_FILE;
}

function loadTransferWire(file) {
  const dest = resolveWireFile(file);
  const live = readJson(dest);
  const bundle = dest === WIRE_FILE ? live : readJson(WIRE_FILE);
  const events = mergeEvents(live && live.events, bundle && bundle.events);
  if (!events.length) return emptyWire();
  return {
    ok: true,
    updatedAt: (live && live.updatedAt) || (bundle && bundle.updatedAt) || null,
    handle: HANDLE,
    handles: WIRE_HANDLES.map((row) => row.handle),
    events,
  };
}

function writeTransferWire(wire, file) {
  const dest = resolveWireFile(file);
  const payload = {
    ok: true,
    updatedAt: new Date().toISOString(),
    handle: HANDLE,
    handles: WIRE_HANDLES.map((row) => row.handle),
    events: Array.isArray(wire && wire.events) ? wire.events : [],
  };
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, `${JSON.stringify(payload, null, 2)}\n`);
  if (dest !== WIRE_FILE) {
    try {
      fs.mkdirSync(path.dirname(WIRE_FILE), { recursive: true });
      fs.writeFileSync(WIRE_FILE, `${JSON.stringify(payload, null, 2)}\n`);
    } catch {
      /* bundle copy is best-effort */
    }
  }
  return payload;
}

function mapPos(raw) {
  const p = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  if (p === 'SAFETY' || p === 'SAFETIES') return 'S';
  if (p === 'CORNER' || p === 'CORNERBACK') return 'CB';
  if (p === 'LINEBACKER') return 'LB';
  if (p === 'QUARTERBACK') return 'QB';
  if (p === 'DB') return 'CB';
  if (p === 'G' || p === 'OG' || p === 'C' || p === 'OC' || p === 'OL') return p === 'OL' ? 'OT' : 'IOL';
  if (p === 'HB') return 'RB';
  if (p === 'DE') return 'EDGE';
  if (p === 'DT' || p === 'NT' || p === 'DL' || p === 'DEFENSIVETACKLE') return 'IDL';
  return p;
}

function reporterOf(text) {
  const raw = String(text || '');
  const reports = raw.match(/@([A-Za-z0-9_]+)(?:\s+and\s+@[A-Za-z0-9_]+)?\s+reports?\b/i);
  if (reports) return reports[1];
  const tells = raw.match(/\btells?\s+@([A-Za-z0-9_]+)/i);
  return tells ? tells[1] : null;
}

function normalizeSchool(raw) {
  CLASS_YEAR_RE.lastIndex = 0;
  return String(raw || '')
    .replace(/^(?:the)\s+/i, '')
    .replace(/^(?:sources?:)\s+/i, '')
    .replace(CLASS_YEAR_RE, ' ')
    .replace(/\b(?:star|standout|starting|starter)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wireEventBase(name, listedPos, school, raw, meta, kind) {
  const position = mapPos(listedPos);
  const room = portalRoomForPos(position) || portalRoomForPos(listedPos);
  return {
    name,
    slug: slugify(name),
    position: position || listedPos || null,
    listedPosition: listedPos || null,
    room: room || null,
    school,
    reporter: reporterOf(raw) || meta.reporter || meta.handle || null,
    text: String(meta.text || raw || '').trim(),
    source: 'transferportal',
    handle: meta.handle || HANDLE,
    sourceUrl: meta.sourceUrl || meta.url || null,
    announcedAt: meta.announcedAt || meta.publishedAt || null,
    kind,
  };
}

function parseEnterEvent(raw, meta = {}) {
  if (!/(?:transfer\s+portal|@TransferPortal|\bportal\b)/i.test(raw)) return null;
  const hit = raw.match(SCHOOL_POS_NAME_RE);
  let school = '';
  let listedPos = '';
  let name = '';
  if (hit) {
    school = normalizeSchool(hit[1]);
    listedPos = String(hit[2] || '').toUpperCase();
    name = String(hit[4] || '').replace(/\s+/g, ' ').trim();
  } else {
    const named = raw.match(NAME_ONLY_RE);
    if (!named) return null;
    name = String(named[1] || '').replace(/\s+/g, ' ').trim();
  }
  if (!name || name.split(/\s+/).length < 2) return null;
  const floridaOut = isFloridaSchoolName(school);
  const kind = floridaOut ? 'florida_out' : 'enter';
  return {
    ...wireEventBase(name, listedPos, school, raw, meta, kind),
    id: `${slugify(name)}-${floridaOut ? 'florida-out' : 'enter'}`,
  };
}

function schoolFromStayText(raw) {
  const hit = String(raw || '').match(
    /\b(?:with|to|at)\s+(?:the\s+)?([A-Z][A-Za-z0-9.'&-]+(?:\s+[A-Z][A-Za-z0-9.'&-]+){0,3})(?:\s+for|\s+in\s+20|\s*[.,;]|$)/
  );
  return hit ? normalizeSchool(hit[1]) : '';
}

function parseDraftDeclareEvent(raw, meta = {}) {
  if (DRAFT_RUMOR_RE.test(raw) && !/\b(has declared|is declaring|declares for|declared for)\b/i.test(raw)) {
    return null;
  }
  const hit = raw.match(SCHOOL_POS_NAME_DRAFT_RE);
  let school = '';
  let listedPos = '';
  let name = '';
  if (hit) {
    school = normalizeSchool(hit[1]);
    listedPos = String(hit[2] || '').toUpperCase();
    name = String(hit[4] || '').replace(/\s+/g, ' ').trim();
  } else {
    const named = raw.match(NAME_ONLY_DRAFT_RE);
    if (!named) return null;
    name = String(named[1] || '').replace(/\s+/g, ' ').trim();
    school = schoolFromStayText(raw);
  }
  if (!name || name.split(/\s+/).length < 2) return null;
  return {
    ...wireEventBase(name, listedPos, school, raw, meta, 'draft'),
    declaredDraft: true,
    id: `${slugify(name)}-draft`,
  };
}

function parseStayReturnEvent(raw, meta = {}) {
  if (RETURN_TO_PORTAL_RE.test(raw)) return null;
  const hit = raw.match(SCHOOL_POS_NAME_RETURN_RE);
  let school = '';
  let listedPos = '';
  let name = '';
  if (hit) {
    school = normalizeSchool(hit[1]);
    listedPos = String(hit[2] || '').toUpperCase();
    name = String(hit[4] || '').replace(/\s+/g, ' ').trim();
  } else {
    const named = raw.match(NAME_ONLY_RETURN_RE) || raw.match(NOT_IN_PORTAL_RE);
    if (!named) return null;
    name = String(named[1] || '').replace(/\s+/g, ' ').trim();
    school = schoolFromStayText(raw);
  }
  if (!name || name.split(/\s+/).length < 2) return null;
  return {
    ...wireEventBase(name, listedPos, school, raw, meta, 'return'),
    id: `${slugify(name)}-return`,
  };
}

function parseTransferPortalText(text, meta = {}) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return null;
  return (
    parseDraftDeclareEvent(raw, { ...meta, text }) ||
    parseEnterEvent(raw, { ...meta, text }) ||
    parseStayReturnEvent(raw, { ...meta, text })
  );
}

function loadUfRosterIndex() {
  const official = readJson(path.join(__dirname, '..', 'data', 'official-names.json'));
  const rows = Array.isArray(official) ? official : [];
  const depth = readJson(path.join(__dirname, '..', 'data', 'roster', 'depth-chart.json'));
  const depthRows = [
    ...(Array.isArray(depth?.offense) ? depth.offense : []),
    ...(Array.isArray(depth?.defense) ? depth.defense : []),
    ...(Array.isArray(depth?.specialTeams) ? depth.specialTeams : []),
  ];
  const bySlug = new Map();
  for (const row of rows) {
    const slug = String(row.slug || slugify(row.name)).toLowerCase();
    if (!slug) continue;
    bySlug.set(slug, {
      name: row.name,
      slug,
      position: row.pos || row.position,
      room: portalRoomForPos(row.pos || row.position),
      depth: 'roster',
    });
  }
  function splitDepthNames(raw) {
    return String(raw || '')
      .split('/')
      .map((part) =>
        part
          .replace(/\s*\([^)]*\)\s*/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      )
      .filter(Boolean);
  }
  for (const row of depthRows) {
    const room = portalRoomForPos(row.pos);
    for (const [raw, band] of [
      [row.s, 'starter'],
      [row.b, 'rotation'],
      [row.third, 'third'],
    ]) {
      for (const name of splitDepthNames(raw)) {
        const slug = slugify(name);
        if (!slug) continue;
        const prev = bySlug.get(slug) || { name, slug, position: row.pos, room };
        bySlug.set(slug, { ...prev, depth: band, room: prev.room || room });
      }
    }
  }
  return bySlug;
}

function enrichFloridaOut(event, roster = loadUfRosterIndex()) {
  if (!event || event.kind !== 'florida_out') return event;
  const hit = roster.get(String(event.slug || '').toLowerCase());
  if (!hit) return event;
  return {
    ...event,
    room: event.room || hit.room,
    position: event.position || hit.position,
    depth: hit.depth || event.depth || 'roster',
    ufRoster: true,
  };
}

function mergeEvents(existing, incoming) {
  const existingById = new Map();
  for (const row of existing || []) {
    if (row && row.id) existingById.set(row.id, row);
  }
  const out = [];
  const seen = new Set();
  for (const row of [...(incoming || []), ...(existing || [])]) {
    if (!row || !row.id) continue;
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    const prev = existingById.get(row.id);
    if (prev && prev !== row) {
      out.push({
        ...prev,
        ...row,
        note: prev.note || row.note,
        announcedAt: row.announcedAt || prev.announcedAt,
        formula: row.formula || prev.formula,
      });
    } else {
      out.push(row);
    }
  }
  return out;
}

async function fetchTransferPortalPosts({ maxPosts = MAX_POSTS } = {}) {
  return fetchWirePosts({ maxPosts });
}

function maxPostsForWireHandle(handle, opts = {}) {
  const circleMax = opts.maxPosts || MAX_POSTS;
  const alertMax = opts.highAlertMaxPosts || HIGH_ALERT_MAX_POSTS;
  return HIGH_ALERT_HANDLES.has(String(handle || '')) ? alertMax : circleMax;
}

async function fetchWirePosts({ maxPosts = MAX_POSTS, highAlertMaxPosts = HIGH_ALERT_MAX_POSTS } = {}) {
  const { fetchWriterPosts } = require('./live-beat');
  const all = [];
  for (const writer of WIRE_HANDLES) {
    try {
      const posts = await fetchWriterPosts(writer, {
        maxPosts: maxPostsForWireHandle(writer.handle, { maxPosts, highAlertMaxPosts }),
        includeRetweets: true,
      });
      for (const post of posts || []) {
        all.push({ ...post, handle: post.handle || writer.handle });
      }
    } catch {
      /* keep the other handles */
    }
  }
  return all;
}

function findUniversePlayer(universe, event) {
  if (!event) return null;
  const buckets = ['hunt', 'next', 'watch', 'belowFcs'];
  const rooms = new Set();
  if (event.room) rooms.add(event.room);
  for (const bucket of buckets) {
    const table = universe && universe[bucket];
    if (!table || typeof table !== 'object') continue;
    for (const room of Object.keys(table)) rooms.add(room);
  }
  for (const bucket of buckets) {
    for (const room of rooms) {
      const rows = universe && universe[bucket] && universe[bucket][room];
      const found = (rows || []).find((row) => sameWirePlayer(row, event));
      if (found) return { ...found, room: found.room || room };
    }
  }
  return null;
}

function findPffPlayer(event) {
  if (!event) return null;
  try {
    const { loadPffScanBoard } = require('./portal-target-finder');
    return loadPffScanBoard().find((row) => sameWirePlayer(row, event)) || null;
  } catch {
    return null;
  }
}

function roomMetaOf(universe, room) {
  const rows = (universe && universe.rooms) || [];
  return rows.find((row) => String(row.room || '') === String(room || '')) || null;
}

function scoreEnteredChip(player, event, universe) {
  if (!player) return null;
  const room = event.room || player.room;
  const meta = roomMetaOf(universe, room) || {};
  const pool = [
    ...((universe && universe.hunt && universe.hunt[room]) || []),
    ...((universe && universe.next && universe.next[room]) || []),
    ...((universe && universe.watch && universe.watch[room]) || []),
    { ...player, room, announcedPortal: true, portalStatus: 'CONFIRMED ENTRY' },
  ];
  const { scoreRoom } = require('./portal-gvps');
  const scored = scoreRoom(pool, {
    room,
    urn: meta.urn,
    roomTier: meta.tier || player.roomTier,
  });
  return scored.find((row) => sameWirePlayer(row, event)) || scored[scored.length - 1] || null;
}

async function lookupEspnEnteredPlayer(event) {
  if (!event || !event.name || !event.school) return null;
  const espn = require('./portal-universe-espn');
  const { schoolsLooselyMatch } = require('./portal-gvps-scan');
  const directory = await espn.loadTeamDirectory();
  const teams = (directory && directory.teams) || [];
  const team = teams.find(
    (row) =>
      schoolsLooselyMatch(row.name, event.school) ||
      schoolsLooselyMatch(row.location, event.school) ||
      schoolsLooselyMatch(row.abbreviation, event.school)
  );
  if (!team) return null;
  const roster = await espn.loadRoster(team);
  const stats = await espn.loadTeamStats(team);
  const merged = espn.mergeRosterAndStats(roster.players || [], stats.players || []);
  const slug = String(event.slug || slugify(event.name)).toLowerCase();
  const named = merged.filter((row) => String(row.slug || slugify(row.name)).toLowerCase() === slug);
  if (!named.length) {
    // ESPN drops some enters off the roster before the portal window.
    // League counting stats still have them — attach school identity so
    // Watch can stamp. Do not invent size; compact chips carry ht/wt.
    try {
      const league = await espn.loadLeagueStats();
      const hit = (league.players || []).find(
        (row) => String(slugify(row.name || '')).toLowerCase() === slug
      );
      if (hit) {
        return {
          ...hit,
          slug,
          position: hit.position || event.position || event.listedPosition,
          fromSchool: team.name,
          school: team.name,
          conference: team.conference,
          conferenceTier: team.conferenceTier,
          subdivision: team.subdivision,
          teamId: team.id,
          source: 'espn-league',
        };
      }
    } catch {
      return null;
    }
    return null;
  }
  if (named.length === 1) return named[0];
  const pos = String(event.position || event.listedPosition || '').toUpperCase();
  const room = String(event.room || '').toUpperCase();
  return (
    named.find((row) => {
      const listed = String(row.position || '').toUpperCase();
      return listed === pos || portalRoomForPos(listed) === room;
    }) || named[0]
  );
}

function shouldPromoteEnteredHunt(chip, room, roomTier) {
  if (!chip) return false;
  if (chip.incomplete) return false;
  const { isAnnouncedReturn } = require('./portal-school-stay');
  if (isAnnouncedReturn({ ...chip, announcedPortal: false }) && chip.announcedPortal !== true) {
    return false;
  }
  const t = String(roomTier || chip.roomTier || '').toLowerCase();
  if (t !== 'must-add' && t !== 'high') return false;
  if (!fitsHuntFrame(chip, room, t)) return false;
  if (chip.huntEligible === true) return true;
  if (chip.huntEligible === false) return false;
  const gvps = Number(chip.gvps ?? chip.gvpsScore);
  return !!(chip.hasPpg && chip.frameOk && Number.isFinite(gvps) && gvps >= 60);
}

/** Formula pass that does not take a Call slot — Watch room, or not yet in the five. */
function shouldKeepEnteredWatch(chip) {
  if (!chip || chip.incomplete) return false;
  if (chip.belowFcs) return false;
  return !!(chip.hasPpg && chip.frameOk);
}

function formulaOf(result) {
  const chip = result && result.chip;
  const gvps = chip ? Number(chip.gvps ?? chip.gvpsScore) : NaN;
  return {
    list: result && result.list ? result.list : result && result.promoted ? 'next' : 'wire',
    reason: (result && result.reason) || null,
    gvps: Number.isFinite(gvps) ? gvps : null,
    huntEligible: !!(chip && chip.huntEligible),
  };
}

function gvpsValue(row) {
  const n = Number(row && (row.gvps ?? row.gvpsScore));
  return Number.isFinite(n) ? n : -1;
}

function huntRankValue(row) {
  const n = gvpsValue(row);
  // Incomplete OT fillers cannot outrank a real production hunt name.
  if (row && row.incomplete) return n >= 0 ? n / 1000 : -1;
  return n;
}

function rankHuntChips(rows) {
  return [...(rows || [])].sort(
    (a, b) => huntRankValue(b) - huntRankValue(a) || String(a.name || '').localeCompare(String(b.name || ''))
  );
}

/** IDL Call is 5-techs first, then 3-tech / nose. Do not GVPS-slice a 5-tech off. */
function rankCallPool(room, rows, cap) {
  const list = rows || [];
  if (String(room || '').toUpperCase() === 'IDL') {
    return require('./portal-gvps-scan').pickIdlHuntBoard(list, cap || HUNT_CAP);
  }
  return rankHuntChips(list).slice(0, cap || HUNT_CAP);
}

function stampChipEntry(row, compact) {
  return {
    ...row,
    ...compact,
    announcedPortal: true,
    portalStatus: 'CONFIRMED ENTRY',
  };
}

const HUNT_CAP = 5;

function dropFromRoomBuckets(universe, room, event) {
  for (const bucket of ['hunt', 'next', 'watch']) {
    if (!universe[bucket] || !Array.isArray(universe[bucket][room])) continue;
    universe[bucket][room] = universe[bucket][room].filter((row) => !sameWirePlayer(row, event));
  }
}

function dropPlayerFromUniverse(universe, event) {
  if (!universe || !event) return universe;
  for (const bucket of ['hunt', 'next', 'watch', 'belowFcs']) {
    if (!universe[bucket] || typeof universe[bucket] !== 'object') continue;
    for (const room of Object.keys(universe[bucket])) {
      if (!Array.isArray(universe[bucket][room])) continue;
      universe[bucket][room] = universe[bucket][room].filter((row) => !sameWirePlayer(row, event));
    }
  }
  return universe;
}

function persistDraftDeclare(event, opts = {}) {
  if (!event || event.kind !== 'draft') return { dropped: false, reason: 'not-draft' };
  const { recordDeclaredDraft } = require('./nfl-draft-boards');
  if (!opts.dryRun) recordDeclaredDraft(event, opts.draftsFile);
  const scan = require('./portal-gvps-scan');
  const universe = opts.universe || readJson(opts.universeFile || scan.OUT_FILE);
  if (!universe || typeof universe !== 'object') return { dropped: false, reason: 'no-universe' };
  dropPlayerFromUniverse(universe, event);
  const restamped = scan.restampStayLocksOnReport(universe);
  universe.hunt = restamped.hunt;
  universe.next = restamped.next;
  universe.watch = restamped.watch;
  universe.source = restamped.source;
  if (!opts.dryRun) {
    scan.writeUniverseReport(universe, opts.universeFile || scan.OUT_FILE);
    if (opts.skipStamp !== true) {
      try {
        require('./portal-target-sweep').stampBundleFromGvps();
      } catch {
        /* paint overlay still reads the hunt dump */
      }
    }
    if (opts.skipProfile !== true) {
      try {
        require('./portal-call-profiles').markDeclaredDraftCallProfile(event);
      } catch {
        /* profile stamp lands on the next sweep */
      }
    }
    if (opts.skipReport !== true) {
      try {
        require('./portal-call-stay-sweep').recordStayDropOnReport(event, { how: 'draft' });
      } catch {
        /* desk last-report is optional */
      }
    }
  }
  return { dropped: true, restamped: true, slug: event.slug, room: event.room || null };
}

function persistReturnedStay(event, opts = {}) {
  if (!event || event.kind !== 'return') return { dropped: false, reason: 'not-return' };
  const { recordReturningStay } = require('./portal-school-stay');
  if (!opts.dryRun) recordReturningStay(event, opts.returnsFile);
  const scan = require('./portal-gvps-scan');
  const universe = opts.universe || readJson(opts.universeFile || scan.OUT_FILE);
  if (!universe || typeof universe !== 'object') return { dropped: false, reason: 'no-universe' };
  dropPlayerFromUniverse(universe, event);
  const restamped = scan.restampStayLocksOnReport(universe);
  universe.hunt = restamped.hunt;
  universe.next = restamped.next;
  universe.watch = restamped.watch;
  universe.source = restamped.source;
  if (!opts.dryRun) {
    scan.writeUniverseReport(universe, opts.universeFile || scan.OUT_FILE);
    if (opts.skipStamp !== true) {
      try {
        require('./portal-target-sweep').stampBundleFromGvps();
      } catch {
        /* paint overlay still reads the hunt dump */
      }
    }
    if (opts.skipProfile !== true) {
      try {
        require('./portal-call-profiles').markReturnedCallProfile(event);
      } catch {
        /* profile stamp lands on the next sweep */
      }
    }
    if (opts.skipReport !== true) {
      try {
        require('./portal-call-stay-sweep').recordStayDropOnReport(event);
      } catch {
        /* desk last-report is optional */
      }
    }
  }
  return { dropped: true, restamped: true, slug: event.slug, room: event.room || null };
}

/** Bake the enter off the current five. Higher GVPS takes the slot now — except IDL, which keeps 5-techs first. */
function competeForCall(universe, room, compact) {
  if (!universe.hunt) universe.hunt = {};
  if (!universe.next) universe.next = {};
  dropFromRoomBuckets(universe, room, compact);
  const pool = [...(universe.hunt[room] || []), ...(universe.next[room] || []), compact];
  const ranked =
    String(room || '').toUpperCase() === 'IDL'
      ? require('./portal-gvps-scan').pickIdlHuntBoard(pool, HUNT_CAP + WATCH_CAP)
      : rankHuntChips(pool);
  universe.hunt[room] = ranked.slice(0, HUNT_CAP);
  universe.next[room] = ranked.slice(HUNT_CAP, HUNT_CAP + WATCH_CAP);
  const onHunt = (universe.hunt[room] || []).some((row) => sameWirePlayer(row, compact));
  return onHunt ? 'hunt' : 'next';
}

function persistEnteredHuntChip(event, chip, opts = {}) {
  if (!event || event.kind !== 'enter') return { promoted: false, reason: 'not-enter' };
  if (!chip) return { promoted: false, reason: 'unresolved' };
  const scan = require('./portal-gvps-scan');
  const universe = opts.universe || readJson(opts.universeFile || scan.OUT_FILE);
  if (!universe || typeof universe !== 'object') return { promoted: false, reason: 'no-universe' };
  const room = String(event.room || chip.room || '').trim();
  if (!room) return { promoted: false, reason: 'no-room' };
  const meta = roomMetaOf(universe, room) || {};
  const roomTier = meta.tier || chip.roomTier;
  const stamped = applyEntriesToChip(
    {
      ...chip,
      room,
      roomTier,
      announcedPortal: true,
      portalStatus: 'CONFIRMED ENTRY',
      source: chip.source || 'transferportal',
      sourceUrl: chip.sourceUrl || event.sourceUrl || null,
    },
    [event]
  );
  const alreadyOnHunt = ((universe.hunt && universe.hunt[room]) || []).some((row) =>
    sameWirePlayer(row, event)
  );
  if (!shouldPromoteEnteredHunt(stamped, room, roomTier) && !alreadyOnHunt) {
    if (!shouldKeepEnteredWatch(stamped)) {
      return { promoted: false, reason: 'not-hunt-fit', list: 'wire', chip: stamped };
    }
    if (!universe.watch) universe.watch = {};
    const compact = scan.compactChip(stamped);
    universe.watch[room] = [
      stampChipEntry(compact, compact),
      ...((universe.watch[room] || []).filter((row) => !sameWirePlayer(row, event))),
    ].slice(0, WATCH_CAP);
    if (!opts.dryRun) {
      scan.writeUniverseReport(universe, opts.universeFile || scan.OUT_FILE);
    }
    return { promoted: true, list: 'watch', chip: stamped, room };
  }
  const compact = stampChipEntry(scan.compactChip({ ...stamped, huntEligible: true }), {});
  const foundList = competeForCall(universe, room, compact);
  if (!opts.dryRun) {
    scan.writeUniverseReport(universe, opts.universeFile || scan.OUT_FILE);
    try {
      require('./portal-target-sweep').stampBundleFromGvps();
    } catch {
      /* paint overlay still reads the hunt dump */
    }
    try {
      const report = require('./portal-target-sweep').readLastReport();
      require('./portal-call-profiles').provisionCallProfilesFromReport(report);
    } catch {
      /* production-pending profile lands on the next sweep */
    }
  }
  return { promoted: true, list: foundList, chip: stamped, room };
}

async function resolveAndPromoteEntered(event, opts = {}) {
  if (!event || event.kind !== 'enter') return { promoted: false, reason: 'not-enter' };
  const scan = require('./portal-gvps-scan');
  const universe = opts.universe || readJson(opts.universeFile || scan.OUT_FILE);
  let chip = findUniversePlayer(universe, event) || findPffPlayer(event);
  if (chip) {
    chip = { ...chip, announcedPortal: true };
    if (chip.huntEligible == null || (chip.gvps == null && chip.gvpsScore == null)) {
      chip = scoreEnteredChip(chip, event, universe) || chip;
    }
  }
  if (!chip && opts.skipEspnLookup !== true) {
    try {
      const espn = await lookupEspnEnteredPlayer(event);
      if (espn) chip = scoreEnteredChip(espn, event, universe) || espn;
    } catch (err) {
      return { promoted: false, reason: 'espn-lookup-failed', error: err && err.message };
    }
  }
  return persistEnteredHuntChip(event, chip, { ...opts, universe });
}

async function runTransferWireSweep(opts = {}) {
  const current = loadTransferWire(opts.file);
  let fetched = Array.isArray(opts.posts) ? opts.posts : [];
  let fetchError = null;
  if (!opts.skipFetch) {
    try {
      fetched = await fetchWirePosts({ maxPosts: opts.maxPosts || MAX_POSTS });
    } catch (err) {
      fetchError = err && err.message ? err.message : String(err);
    }
  }
  const parsed = fetched
    .map((post) =>
      parseTransferPortalText(post.text, {
        sourceUrl: post.url,
        announcedAt: post.publishedAt,
        handle: post.handle,
      })
    )
    .filter(Boolean)
    .map((row) => enrichFloridaOut(row));
  const promoted = [];
  const watched = [];
  const skipped = [];
  const dropped = [];
  if (opts.skipPromote !== true) {
    for (const event of parsed.filter((row) => row && row.kind === 'return')) {
      try {
        const result = persistReturnedStay(event, {
          dryRun: opts.dryRun === true,
          universeFile: opts.universeFile,
          universe: opts.universe,
          returnsFile: opts.returnsFile,
        });
        if (result.dropped) dropped.push(event.slug);
        else skipped.push({ slug: event.slug, reason: result.reason || 'stay-skipped' });
      } catch (err) {
        skipped.push({ slug: event.slug, reason: err && err.message ? err.message : 'stay-failed' });
      }
    }
    for (const event of parsed.filter((row) => row && row.kind === 'enter')) {
      try {
        const result = await resolveAndPromoteEntered(event, {
          dryRun: opts.dryRun === true,
          skipEspnLookup: opts.skipEspnLookup === true,
          universeFile: opts.universeFile,
          universe: opts.universe,
        });
        event.formula = formulaOf(result);
        if (result.promoted && result.list === 'watch') watched.push(event.slug);
        else if (result.promoted) promoted.push(event.slug);
        else skipped.push({ slug: event.slug, reason: result.reason || 'skipped' });
      } catch (err) {
        skipped.push({ slug: event.slug, reason: err && err.message ? err.message : 'promote-failed' });
      }
    }
  }
  const events = mergeEvents(current.events, parsed);
  const next = {
    ok: true,
    updatedAt: new Date().toISOString(),
    handle: HANDLE,
    handles: WIRE_HANDLES.map((row) => row.handle),
    fetchError,
    fetched: fetched.length,
    parsed: parsed.length,
    promoted,
    watched,
    dropped,
    skipped,
    events,
  };
  if (!opts.dryRun) writeTransferWire(next, opts.file);
  return next;
}

function floridaOuts(wire = loadTransferWire()) {
  return (wire.events || []).filter((row) => row && row.kind === 'florida_out');
}

function portalEntries(wire = loadTransferWire()) {
  return (wire.events || []).filter((row) => row && row.kind === 'enter');
}

function sameWirePlayer(row, event) {
  if (!row || !event) return false;
  const slug = String(row.slug || slugify(row.name)).toLowerCase();
  if (slug && slug === String(event.slug || '').toLowerCase()) return true;
  return String(row.name || '').trim().toLowerCase() === String(event.name || '').trim().toLowerCase();
}

function bumpTierForOut(currentTier, depth) {
  const d = String(depth || '').toLowerCase();
  const t = String(currentTier || 'watch').toLowerCase();
  if (t === 'must-add') return 'must-add';
  if (d === 'starter' || d === 's') return 'must-add';
  if (d === 'rotation') {
    if (t === 'high' || t === 'watch' || t === 'conditional') return 'must-add';
    return 'high';
  }
  // Unused roster / true freshman with 0 snaps — stamp the out, do not manufacture a hunt hole.
  return t;
}

function bestOutDepth(hits) {
  return (hits || [])
    .slice()
    .sort((a, b) => {
      const left = DEPTH_RANK[String(a && a.depth ? a.depth : 'roster').toLowerCase()] ?? 9;
      const right = DEPTH_RANK[String(b && b.depth ? b.depth : 'roster').toLowerCase()] ?? 9;
      return left - right;
    })[0]?.depth;
}

function applyFloridaOutsToRooms(rooms, outs = floridaOuts()) {
  if (!Array.isArray(rooms) || !rooms.length || !outs.length) return rooms;
  const byRoom = new Map();
  for (const row of outs) {
    const room = String(row.room || portalRoomForPos(row.position) || '').trim();
    if (!room) continue;
    const prev = byRoom.get(room) || [];
    prev.push(row);
    byRoom.set(room, prev);
  }
  return rooms.map((row) => {
    const hits = byRoom.get(row.room);
    if (!hits || !hits.length) return row;
    const depth = bestOutDepth(hits);
    const tier = bumpTierForOut(row.tier, depth);
    const TIER_LABEL = {
      'must-add': 'Must add',
      high: 'High',
      conditional: 'Only if',
      watch: 'Watch',
      stable: 'Hold',
      hold: 'Hold',
    };
    return {
      ...row,
      tier,
      tierLabel: TIER_LABEL[tier] || row.tierLabel,
    };
  });
}

function applyEntriesToChip(chip, entries = portalEntries()) {
  if (!chip || !entries.length) return chip;
  const hit = entries.find((event) => sameWirePlayer(chip, event));
  if (!hit) return chip;
  return {
    ...chip,
    announcedPortal: true,
    portalStatus: 'CONFIRMED ENTRY',
    source: chip.source || 'transferportal',
    sourceUrl: chip.sourceUrl || hit.sourceUrl || null,
  };
}

function promoteEnteredChips(rooms, universe, entries = portalEntries()) {
  if (!entries.length) return rooms;
  const next = { ...(rooms || {}) };
  for (const event of entries) {
    const room = String(event.room || '').trim();
    if (!room) continue;
    const existing = (next[room] || []).map((row) => applyEntriesToChip(row, [event]));
    if (room === 'IDL' && universe) {
      for (const row of [
        ...(universe.hunt?.IDL || []),
        ...(universe.next?.IDL || []),
        ...(universe.watch?.IDL || []),
      ]) {
        if (!row || existing.some((chip) => sameWirePlayer(chip, row))) continue;
        existing.push(applyEntriesToChip(row, [event]));
      }
    }
    const extra = findUniversePlayer(universe, event);
    const meta = roomMetaOf(universe, room) || {};
    const roomTier = meta.tier || (extra && extra.roomTier);
    const challenger = extra ? applyEntriesToChip(extra, [event]) : null;
    if (
      challenger &&
      !existing.some((row) => sameWirePlayer(row, event)) &&
      shouldPromoteEnteredHunt(challenger, room, roomTier)
    ) {
      existing.push(challenger);
    }
    next[room] = rankCallPool(room, existing, HUNT_CAP);
  }
  for (const room of Object.keys(next)) {
    const chips = (next[room] || []).map((chip) => applyEntriesToChip(chip, entries));
    next[room] = rankCallPool(room, chips, HUNT_CAP);
  }
  return next;
}

module.exports = {
  WIRE_FILE,
  HANDLE,
  WIRE_HANDLES,
  HIGH_ALERT_HANDLES,
  HIGH_ALERT_MAX_POSTS,
  maxPostsForWireHandle,
  parseTransferPortalText,
  enrichFloridaOut,
  loadTransferWire,
  writeTransferWire,
  fetchWirePosts,
  runTransferWireSweep,
  floridaOuts,
  portalEntries,
  applyFloridaOutsToRooms,
  applyEntriesToChip,
  promoteEnteredChips,
  findUniversePlayer,
  shouldPromoteEnteredHunt,
  shouldKeepEnteredWatch,
  persistEnteredHuntChip,
  persistReturnedStay,
  persistDraftDeclare,
  resolveAndPromoteEntered,
  bumpTierForOut,
  normalizeSchool,
  rankHuntChips,
  rankCallPool,
  TIER_RANK,
};
