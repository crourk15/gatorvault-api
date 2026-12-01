/**
 * Score the ESPN universe with GVPS and keep a desk hunt board per room.
 *
 * Hunt (Must add / High) requires: real PPG, hunt frame, not D2/D3, GVPS ≥ 60.
 * D2/D3 bodies can show on a below-FCS watch list when the frame fits — they
 * do not take a January slot. SFT is NULL without film. Seniors stay
 * yearsLeft NULL. Portal status is NOT IN PORTAL unless announced.
 */
const fs = require('fs');
const path = require('path');
const { slugify } = require('./slug');
const { portalRoomForPos, isFloridaSchoolName } = require('./portal-fan-prep');
const { loadPffScanBoard, pickHuntBoard, looksLikePersonName, isNflBound } = require('./portal-target-finder');
const { scoreRoom } = require('./portal-gvps');

const RESEARCH = path.join(__dirname, '..', 'data', 'portal', 'winter-2027-research.json');
const SCAN_BOARD = path.join(__dirname, '..', 'data', 'portal', 'winter-2027-scan.json');
const OUT_FILE = path.join(__dirname, '..', 'data', 'portal', 'gvps-universe.json');

const URN_BY_RANK = {
  1: 97,
  2: 90,
  3: 88,
  4: 88,
  5: 80,
  6: 68,
  7: 68,
  8: 50,
  9: 45,
  10: 45,
  11: 45,
};

const ROOM_CAP = 5;
const BELOW_CAP = 5;

function readJson(file) {
  const buf = fs.readFileSync(file);
  const text = buf[1] === 0 ? buf.toString('utf16le') : buf.toString('utf8');
  return JSON.parse(text.replace(/^\uFEFF/, ''));
}

function loadResearch() {
  try {
    return readJson(RESEARCH);
  } catch {
    return { needs: [] };
  }
}

function loadBlockedNfl() {
  try {
    const data = readJson(SCAN_BOARD);
    return new Set(
      (Array.isArray(data.blockedNfl) ? data.blockedNfl : [])
        .map((row) =>
          String(row && row.name ? row.name : '')
            .trim()
            .toLowerCase()
        )
        .filter(Boolean)
    );
  } catch {
    return new Set();
  }
}

function roomsFromResearch(research) {
  return (research.needs || [])
    .map((row) => ({
      room: row.room,
      tier: row.tier,
      rank: row.rank,
      urn: URN_BY_RANK[row.rank] ?? Math.max(20, 100 - Number(row.rank || 12) * 8),
      hunt: row.hunt || '',
    }))
    .sort((a, b) => a.rank - b.rank);
}

function roomsForListedPos(raw) {
  const p = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  if (p === 'OL') return ['OT', 'IOL'];
  if (p === 'DB') return ['S', 'CB'];
  if (p === 'DL') return ['IDL', 'EDGE'];
  const primary = portalRoomForPos(p);
  return primary ? [primary] : [];
}

function schoolKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function pffKey(name, school) {
  return `${slugify(name)}|${schoolKey(school)}`;
}

function pffIndex(rows) {
  const byKey = new Map();
  const bySlug = new Map();
  for (const row of rows || []) {
    const name = row.name || '';
    const school = row.fromSchool || row.school || '';
    const key = pffKey(name, school);
    byKey.set(key, row);
    bySlug.set(slugify(name), row);
  }
  return { byKey, bySlug };
}

function applyPffOverlay(player, index) {
  if (!index) return player;
  const hit =
    index.byKey.get(pffKey(player.name, player.fromSchool || player.school)) ||
    index.bySlug.get(slugify(player.name));
  if (!hit) return player;
  const stats = { ...(player.stats || {}) };
  if (hit.pffGrade != null) stats.pffGrade = Number(hit.pffGrade);
  return {
    ...player,
    pffGrade: hit.pffGrade != null ? Number(hit.pffGrade) : player.pffGrade,
    snaps: player.snaps != null ? player.snaps : hit.snaps,
    yearsLeft: player.yearsLeft != null ? player.yearsLeft : hit.yearsLeft,
    announcedPortal: player.announcedPortal || hit.announcedPortal,
    nflBound: player.nflBound || hit.nflBound,
    sourceUrl: hit.sourceUrl || player.sourceUrl,
    stats,
    pffOverlay: true,
  };
}

function compactChip(row) {
  return {
    name: row.name,
    slug: row.slug || slugify(row.name),
    espnId: row.espnId || null,
    position: row.position,
    room: row.room,
    roomTier: row.roomTier,
    fromSchool: row.fromSchool || row.school,
    conference: row.conference || '',
    conferenceTier: row.conferenceTier,
    ht: row.ht || null,
    heightInches: row.heightInches ?? null,
    wt: row.wt ?? null,
    yearsLeft: row.yearsLeft ?? null,
    pffGrade: row.pffGrade ?? row.stats?.pffGrade ?? null,
    snaps: row.snaps ?? null,
    gvps: row.gvps,
    band: row.band,
    confidence: row.confidence,
    dropped: row.dropped,
    hasPpg: row.hasPpg,
    frameOk: row.frameOk,
    portalStatus: row.portalStatus,
    huntEligible: row.huntEligible,
    pffOverlay: !!row.pffOverlay,
    source: row.pffOverlay ? 'espn+pff' : 'espn-universe',
    sourceUrl: row.sourceUrl || null,
  };
}

function scoreUniverse(universe, opts = {}) {
  const research = opts.research || loadResearch();
  const rooms = opts.rooms || roomsFromResearch(research);
  const pff = pffIndex(opts.pff || (opts.skipPff ? [] : loadPffScanBoard()));
  const blocked = opts.blockedNfl || loadBlockedNfl();
  const byRoom = new Map(rooms.map((row) => [row.room, []]));

  let skippedFlorida = 0;
  let skippedName = 0;
  for (const raw of universe.players || []) {
    if (!looksLikePersonName(raw.name)) {
      skippedName += 1;
      continue;
    }
    if (isFloridaSchoolName(raw.fromSchool || raw.school)) {
      skippedFlorida += 1;
      continue;
    }
    const player = applyPffOverlay(raw, pff);
    const listed = roomsForListedPos(player.position);
    for (const room of listed) {
      if (!byRoom.has(room)) continue;
      byRoom.get(room).push({ ...player, room });
    }
  }

  const hunt = {};
  const watch = {};
  const belowFcs = {};
  const coverage = {};
  for (const room of rooms) {
    const pool = byRoom.get(room.room) || [];
    const scored = scoreRoom(pool, { room: room.room, roomTier: room.tier, urn: room.urn });
    const huntFits = scored.filter((row) => {
      if (!row.huntEligible) return false;
      if (isNflBound(row)) return false;
      const name = String(row.name || '').trim().toLowerCase();
      if (name && blocked.has(name)) return false;
      return true;
    });
    hunt[room.room] = pickHuntBoard(huntFits, ROOM_CAP).map(compactChip);
    watch[room.room] = scored
      .filter((row) => row.hasPpg && row.frameOk && !row.belowFcs)
      .slice(0, 12)
      .map(compactChip);
    belowFcs[room.room] = scored
      .filter((row) => row.belowFcs && row.frameOk)
      .slice(0, BELOW_CAP)
      .map(compactChip);
    coverage[room.room] = {
      pool: pool.length,
      withPpg: scored.filter((row) => row.hasPpg).length,
      huntEligible: huntFits.length,
      p4: scored.filter((row) => row.conferenceTier === 'p4').length,
      g5: scored.filter((row) => row.conferenceTier === 'g5').length,
      fcs: scored.filter((row) => row.conferenceTier === 'fcs').length,
      d2d3: scored.filter((row) => row.belowFcs).length,
    };
  }

  return {
    ok: true,
    fanShip: false,
    formula: 'GVPS',
    generatedAt: new Date().toISOString(),
    season: universe.season || 2026,
    source:
      'ESPN rosters for every college-football team (Power 4 through D3) + ESPN league counting stats. PFF overlay only where a real grade already exists. OL PPG is PFF-only — ESPN has no tackle grades.',
    universe: {
      teamCount: universe.teamCount,
      fbs: universe.fbs,
      fcs: universe.fcs,
      d2d3: universe.d2d3,
      teamsWithStats: universe.teamsWithStats,
      playerCount: universe.playerCount,
      skippedFlorida,
      skippedName,
    },
    rooms: rooms.map((row) => ({
      room: row.room,
      tier: row.tier,
      rank: row.rank,
      urn: row.urn,
    })),
    coverage,
    hunt,
    watch,
    belowFcs,
  };
}

function writeUniverseReport(report, dest = OUT_FILE) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, `${JSON.stringify(report, null, 2)}\n`);
  return dest;
}

function loadGvpsUniverseBoard(file = OUT_FILE) {
  try {
    const data = readJson(file);
    if (!data || data.fanShip) return [];
    const out = [];
    const hunt = data.hunt || {};
    for (const room of Object.keys(hunt)) {
      for (const row of hunt[room] || []) {
        out.push({
          ...row,
          position: row.position || row.room,
          source: 'gvps',
          gvpsScore: row.gvps,
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

module.exports = {
  OUT_FILE,
  roomsFromResearch,
  roomsForListedPos,
  applyPffOverlay,
  scoreUniverse,
  writeUniverseReport,
  loadGvpsUniverseBoard,
  compactChip,
};
