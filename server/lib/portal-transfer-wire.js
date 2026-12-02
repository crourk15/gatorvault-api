/**
 * Portal transfer wire — who entered, who left Florida.
 *
 * Poll @TransferPortal (including retweets), plus @On3 / @PeteNakos /
 * @Hayesfawcett3 so a Nakos BREAKING does not wait on a retweet. Not a GNL
 * writer. National portal tweets would flood Live. This feed is Portal Room
 * only: Florida-outs bump the hole; confirmed entries that fit the hunt
 * formula stamp CONFIRMED ENTRY, unlock stay lock, and take a hunt slot.
 * Names that do not fit (Hold room, no production, frame miss) stay on the
 * wire only. One-inch P4/G5 production misses can take a hunt slot only if
 * they rank inside the current five. Cap one exception per room. Do not
 * invent names. Fan incoming stays empty.
 */
const fs = require('fs');
const path = require('path');
const { slugify } = require('./slug');
const { isFloridaSchoolName, portalRoomForPos } = require('./portal-fan-prep');
const { fitsHuntFrame, isHuntFrameException } = require('./portal-buy-score');

const WIRE_FILE = path.join(__dirname, '..', 'data', 'portal', 'transfer-wire.json');
const DURABLE_WIRE = '/var/data/portal/transfer-wire.json';
const HANDLE = 'TransferPortal';
const MAX_POSTS = 20;
const WIRE_HANDLES = [
  { handle: 'TransferPortal', name: 'Transfer Portal', outlet: 'On3' },
  { handle: 'On3', name: 'On3', outlet: 'On3' },
  { handle: 'PeteNakos', name: 'Pete Nakos', outlet: 'On3' },
  { handle: 'Hayesfawcett3', name: 'Hayes Fawcett', outlet: 'On3 / Rivals' },
];

const POS_RE =
  'Safety|Cornerback|Linebacker|Quarterback|Corner|SAFETY|CB|DB|SS|FS|STAR|QB|RB|HB|WR|TE|OT|OG|IOL|OL|C|OC|G|LB|ILB|OLB|EDGE|DE|DT|DL|IDL|NT|ATH|P|K|LS|S';

const ENTER_RE = new RegExp(
  `\\b(?:NEW|NEWS|BREAKING|New|News|Breaking)[:\\s]+(.+?)\\s+(${POS_RE})\\s+([A-Z][A-Za-z.'-]+(?:\\s+(?:[A-Z][A-Za-z.'-]+|Jr\\.?|Sr\\.?|II|III|IV|V))+)\\s+(?:plans to enter|has entered|enters|intends to enter|is entering|will enter|to enter)`,
  ''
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
  if (p === 'DT' || p === 'NT' || p === 'DL') return 'IDL';
  return p;
}

function reporterOf(text) {
  const raw = String(text || '');
  const reports = raw.match(/@([A-Za-z0-9_]+)\s+reports/i);
  if (reports) return reports[1];
  const tells = raw.match(/\btells?\s+@([A-Za-z0-9_]+)/i);
  return tells ? tells[1] : null;
}

function normalizeSchool(raw) {
  CLASS_YEAR_RE.lastIndex = 0;
  return String(raw || '')
    .replace(/^(?:the)\s+/i, '')
    .replace(CLASS_YEAR_RE, ' ')
    .replace(/\b(?:star|standout|starting|starter)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseTransferPortalText(text, meta = {}) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return null;
  const hit = raw.match(ENTER_RE);
  if (!hit) return null;
  const school = normalizeSchool(hit[1]);
  const listedPos = String(hit[2] || '').toUpperCase();
  const name = String(hit[3] || '').replace(/\s+/g, ' ').trim();
  if (!name || name.split(/\s+/).length < 2) return null;
  const position = mapPos(listedPos);
  const room = portalRoomForPos(position) || portalRoomForPos(listedPos);
  const floridaOut = isFloridaSchoolName(school);
  return {
    id: `${slugify(name)}-${floridaOut ? 'florida-out' : 'enter'}`,
    kind: floridaOut ? 'florida_out' : 'enter',
    name,
    slug: slugify(name),
    position: position || listedPos,
    listedPosition: listedPos,
    room: room || null,
    school,
    reporter: reporterOf(raw) || meta.reporter || meta.handle || null,
    text: String(text || '').trim(),
    source: 'transferportal',
    handle: meta.handle || HANDLE,
    sourceUrl: meta.sourceUrl || meta.url || null,
    announcedAt: meta.announcedAt || meta.publishedAt || null,
  };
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
  const out = [];
  const seen = new Set();
  for (const row of [...(incoming || []), ...(existing || [])]) {
    if (!row || !row.id) continue;
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    out.push(row);
  }
  return out;
}

async function fetchTransferPortalPosts({ maxPosts = MAX_POSTS } = {}) {
  return fetchWirePosts({ maxPosts });
}

async function fetchWirePosts({ maxPosts = MAX_POSTS } = {}) {
  const { fetchWriterPosts } = require('./live-beat');
  const all = [];
  for (const writer of WIRE_HANDLES) {
    try {
      const posts = await fetchWriterPosts(writer, {
        maxPosts,
        includeRetweets: writer.handle === HANDLE,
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
  let body = { ...player, room, announcedPortal: true, portalStatus: 'CONFIRMED ENTRY' };
  if (event && /\bstart(?:ing|er)\b/i.test(event.text || '')) {
    body.depthRank = body.depthRank || 1;
  }
  try {
    const espn = require('./portal-universe-espn');
    if (!espn.playerHasStats(body) && body.espnId) {
      const hit = espn.findCachedLeaguePlayer(body.espnId);
      if (hit && hit.stats) body = { ...body, stats: { ...(body.stats || {}), ...hit.stats } };
    }
  } catch {
    /* cache miss keeps identity-only scoring */
  }
  let pool = [
    ...((universe && universe.hunt && universe.hunt[room]) || []),
    ...((universe && universe.next && universe.next[room]) || []),
    ...((universe && universe.watch && universe.watch[room]) || []),
    body,
  ];
  try {
    const espn = require('./portal-universe-espn');
    const cached = espn.cachedLeaguePoolForRoom(room);
    if (cached && cached.length >= 25) pool = cached.concat([body]);
  } catch {
    /* hunt/next/watch is the fallback pool */
  }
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
  let merged = espn.mergeRosterAndStats(roster.players || [], stats.players || []);
  const league = espn.readCachedLeagueStats();
  if (league && Array.isArray(league.players) && league.players.length) {
    merged = espn.mergeRosterAndStats(merged, league.players);
  }
  const slug = String(event.slug || slugify(event.name)).toLowerCase();
  const named = merged.filter((row) => String(row.slug || slugify(row.name)).toLowerCase() === slug);
  if (!named.length) return null;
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
  if (chip.belowFcs) return false;
  const t = String(roomTier || chip.roomTier || '').toLowerCase();
  if (t !== 'must-add' && t !== 'high') return false;
  if (!fitsHuntFrame(chip, room, t)) return false;
  const gvps = Number(chip.gvps ?? chip.gvpsScore);
  if (chip.hasPpg && Number.isFinite(gvps) && gvps >= 60) return true;
  return chip.huntEligible === true;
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
  if (!shouldPromoteEnteredHunt(stamped, room, roomTier)) {
    return { promoted: false, reason: 'not-hunt-fit', chip: stamped };
  }
  if (!universe.hunt) universe.hunt = {};
  const hunt = [...(universe.hunt[room] || [])];
  const compact = scan.compactChip({ ...stamped, huntEligible: true, frameOk: true });
  if (isHuntFrameException(stamped, room, roomTier)) {
    const { pickHuntBoard } = require('./portal-target-finder');
    const tagged = [compact, ...hunt.filter((row) => !sameWirePlayer(row, event))].map((row) => ({
      ...row,
      room,
      roomTier,
    }));
    const nextHunt = pickHuntBoard(tagged, 5);
    if (!nextHunt.some((row) => sameWirePlayer(row, event))) {
      return { promoted: false, reason: 'below-hunt-rank', chip: stamped };
    }
    universe.hunt[room] = nextHunt.map((row) => scan.compactChip(row));
  } else {
    universe.hunt[room] = [compact, ...hunt.filter((row) => !sameWirePlayer(row, event))].slice(0, 5);
  }
  for (const bucket of ['next', 'watch']) {
    if (universe[bucket] && Array.isArray(universe[bucket][room])) {
      universe[bucket][room] = universe[bucket][room].filter((row) => !sameWirePlayer(row, event));
    }
  }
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
  return { promoted: true, chip: stamped, room };
}

async function resolveAndPromoteEntered(event, opts = {}) {
  if (!event || event.kind !== 'enter') return { promoted: false, reason: 'not-enter' };
  const scan = require('./portal-gvps-scan');
  const universe = opts.universe || readJson(opts.universeFile || scan.OUT_FILE);
  let chip = findUniversePlayer(universe, event) || findPffPlayer(event);
  if (chip && chip.huntEligible == null) {
    chip = scoreEnteredChip(chip, event, universe) || chip;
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
  const events = mergeEvents(current.events, parsed);
  const promoted = [];
  const skipped = [];
  if (opts.skipPromote !== true) {
    for (const event of parsed.filter((row) => row && row.kind === 'enter')) {
      try {
        const result = await resolveAndPromoteEntered(event, {
          dryRun: opts.dryRun === true,
          skipEspnLookup: opts.skipEspnLookup === true,
          universeFile: opts.universeFile,
          universe: opts.universe,
        });
        if (result.promoted) promoted.push(event.slug);
        else skipped.push({ slug: event.slug, reason: result.reason || 'skipped' });
      } catch (err) {
        skipped.push({ slug: event.slug, reason: err && err.message ? err.message : 'promote-failed' });
      }
    }
  }
  const next = {
    ok: true,
    updatedAt: new Date().toISOString(),
    handle: HANDLE,
    handles: WIRE_HANDLES.map((row) => row.handle),
    fetchError,
    fetched: fetched.length,
    parsed: parsed.length,
    promoted,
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
    const existing = next[room] || [];
    if (existing.some((row) => sameWirePlayer(row, event))) {
      next[room] = existing.map((row) => applyEntriesToChip(row, [event]));
      continue;
    }
    const found = findUniversePlayer(universe, event) || findPffPlayer(event);
    if (!found) continue;
    const foundRoom = String(found.room || room).trim();
    const meta = roomMetaOf(universe, foundRoom) || {};
    const tier = found.roomTier || meta.tier;
    if (
      !shouldPromoteEnteredHunt(
        { ...found, room: foundRoom, roomTier: tier },
        foundRoom,
        tier
      )
    ) {
      continue;
    }
    const chip = applyEntriesToChip(
      {
        ...found,
        announcedPortal: true,
        portalStatus: 'CONFIRMED ENTRY',
        source: found.source || 'transferportal',
      },
      [event]
    );
    const board = next[foundRoom] || existing;
    next[foundRoom] = [chip, ...board.filter((row) => !sameWirePlayer(row, event))].slice(0, 5);
  }
  return next;
}

module.exports = {
  WIRE_FILE,
  HANDLE,
  WIRE_HANDLES,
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
  persistEnteredHuntChip,
  resolveAndPromoteEntered,
  bumpTierForOut,
  normalizeSchool,
  TIER_RANK,
};
