/**
 * @TransferPortal wire — who entered, who left Florida.
 *
 * Not a GNL writer. National portal tweets would flood Live. This feed is
 * Portal Room only: Florida-outs bump the hole; confirmed entries stamp
 * hunt names CONFIRMED ENTRY (and unlock stay lock). Do not invent names.
 * Fan incoming stays empty.
 */
const fs = require('fs');
const path = require('path');
const { slugify } = require('./slug');
const { isFloridaSchoolName, portalRoomForPos } = require('./portal-fan-prep');

const WIRE_FILE = path.join(__dirname, '..', 'data', 'portal', 'transfer-wire.json');
const HANDLE = 'TransferPortal';
const MAX_POSTS = 20;

const POS_RE =
  'CB|DB|S|SS|FS|STAR|QB|RB|HB|WR|TE|OT|OG|IOL|OL|C|OC|G|LB|ILB|OLB|EDGE|DE|DT|DL|IDL|NT|ATH|P|K|LS';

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
  return { ok: true, updatedAt: null, handle: HANDLE, events: [] };
}

function loadTransferWire(file = WIRE_FILE) {
  const data = readJson(file);
  if (!data || !Array.isArray(data.events)) return emptyWire();
  return data;
}

function writeTransferWire(wire, file = WIRE_FILE) {
  const payload = {
    ok: true,
    updatedAt: new Date().toISOString(),
    handle: HANDLE,
    events: Array.isArray(wire && wire.events) ? wire.events : [],
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`);
  return payload;
}

function mapPos(raw) {
  const p = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  if (p === 'DB') return 'CB';
  if (p === 'G' || p === 'OG' || p === 'C' || p === 'OC' || p === 'OL') return p === 'OL' ? 'OT' : 'IOL';
  if (p === 'HB') return 'RB';
  if (p === 'DE') return 'EDGE';
  if (p === 'DT' || p === 'NT' || p === 'DL') return 'IDL';
  return p;
}

function reporterOf(text) {
  const m = String(text || '').match(/@([A-Za-z0-9_]+)\s+reports/i);
  return m ? m[1] : null;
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
    reporter: reporterOf(raw) || meta.reporter || null,
    text: String(text || '').trim(),
    source: 'transferportal',
    handle: HANDLE,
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
  const { fetchWriterPosts } = require('./live-beat');
  const posts = await fetchWriterPosts(
    { handle: HANDLE, name: 'Transfer Portal', outlet: 'On3' },
    { maxPosts }
  );
  return Array.isArray(posts) ? posts : [];
}

async function runTransferWireSweep(opts = {}) {
  const current = loadTransferWire(opts.file);
  let fetched = [];
  let fetchError = null;
  if (!opts.skipFetch) {
    try {
      fetched = await fetchTransferPortalPosts({ maxPosts: opts.maxPosts || MAX_POSTS });
    } catch (err) {
      fetchError = err && err.message ? err.message : String(err);
    }
  }
  const parsed = fetched
    .map((post) =>
      parseTransferPortalText(post.text, {
        sourceUrl: post.url,
        announcedAt: post.publishedAt,
      })
    )
    .filter(Boolean)
    .map((row) => enrichFloridaOut(row));
  const events = mergeEvents(current.events, parsed);
  const next = {
    ok: true,
    updatedAt: new Date().toISOString(),
    handle: HANDLE,
    fetchError,
    fetched: fetched.length,
    parsed: parsed.length,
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
    const buckets = ['hunt', 'next', 'watch'];
    let found = null;
    for (const bucket of buckets) {
      const rows = universe && universe[bucket] && universe[bucket][room];
      found = (rows || []).find((row) => sameWirePlayer(row, event));
      if (found) break;
    }
    if (!found) continue;
    const chip = applyEntriesToChip(
      {
        ...found,
        announcedPortal: true,
        portalStatus: 'CONFIRMED ENTRY',
        source: found.source || 'transferportal',
      },
      [event]
    );
    next[room] = [chip, ...existing.filter((row) => !sameWirePlayer(row, event))].slice(0, 5);
  }
  return next;
}

module.exports = {
  WIRE_FILE,
  HANDLE,
  parseTransferPortalText,
  enrichFloridaOut,
  loadTransferWire,
  writeTransferWire,
  runTransferWireSweep,
  floridaOuts,
  portalEntries,
  applyFloridaOutsToRooms,
  applyEntriesToChip,
  promoteEnteredChips,
  bumpTierForOut,
  normalizeSchool,
  TIER_RANK,
};
