/**
 * Score the ESPN universe with GVPS and keep a desk hunt board per room.
 *
 * Hunt (Must add / High) requires: real PPG, hunt frame, not D2/D3, GVPS ≥ 60.
 * IDL hunt frame is 5-tech (6'4"+ / 270–289) or two-gap 3-tech / nose —
 * 6'1 under 300 does not take a chip. JACK stays EDGE.
 * Stay lock: announced return / re-sign, AP 1–10 unannounced, AP 11–25
 * Power 4 featured starters, and Power 4 true freshmen already playing
 * (peer snaps / peer NIL). Check a return announcement before adding.
 * Official NFL draft declares and clear Day 1–2 projections (Kiper, Reid,
 * or a 10-source consensus median inside the top 96) are not portal buys.
 * G5/FCS starters stay hunt-eligible (NIL exception — no invented dollars).
 * D2/D3 bodies can show on a below-FCS watch list when the frame fits — they
 * do not take a January slot. SFT is NULL without film. Eligibility is the
 * 5-for-5 leftover (SR 1, GR 0). Portal status is NOT IN PORTAL unless
 * announced. Must-add OT does not paint INCOMPLETE size as the GatorVault
 * Call — stamp a real PFF grade in ol-grades.json instead. OL PPG is that
 * PFF grade, not a percentile among the overlay handful.
 *
 * ESPN lumps OL / DB / DL. Assign each body to one room: desk room-lock.json
 * first, then PFF position, then a split heuristic. Never dual-list the same
 * player onto OT+IOL or S+CB. board:watch locks stay off hunt / Call.
 */
const fs = require('fs');
const path = require('path');
const { slugify } = require('./slug');
const { portalRoomForPos, isFloridaSchoolName } = require('./portal-fan-prep');
const { loadPffScanBoard, pickHuntBoard, looksLikePersonName, isNflBound } = require('./portal-target-finder');
const { heightInches, weightLbs, fitsHuntFrame, isFiveTechBody } = require('./portal-buy-score');
const { isLockedStay } = require('./portal-school-stay');
const { scoreRoom, yearsLeftFromClass, clockExhausted, callClockYearsLeft, restampYearsLeft } = require('./portal-gvps');

const RESEARCH = path.join(__dirname, '..', 'data', 'portal', 'winter-2027-research.json');
const SCAN_BOARD = path.join(__dirname, '..', 'data', 'portal', 'winter-2027-scan.json');
const OL_GRADES = path.join(__dirname, '..', 'data', 'portal', 'ol-grades.json');
const ROOM_LOCK = path.join(__dirname, '..', 'data', 'portal', 'room-lock.json');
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
const OT_INCOMPLETE_NOTE = 'INCOMPLETE — no OL production until PFF or film';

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

function listedPosOf(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
}

function numStat(player, key) {
  const n = Number(player && player.stats ? player.stats[key] : player ? player[key] : null);
  return Number.isFinite(n) ? n : 0;
}

function splitOlRoom(player) {
  const inches = heightInches(player);
  const wt = weightLbs(player);
  if (inches == null && wt == null) return [];
  if (inches != null && inches >= 77) return ['OT'];
  if (inches != null && inches < 76) return ['IOL'];
  if (wt != null && wt >= 315) return ['IOL'];
  if (inches != null && inches >= 76) return ['OT'];
  return ['IOL'];
}

function splitDbRoom(player) {
  const pd = numStat(player, 'passesDefended');
  const ints = numStat(player, 'interceptions');
  const tackles = numStat(player, 'totalTackles');
  const cover = pd + ints * 1.5;
  const wt = weightLbs(player);
  const inches = heightInches(player);
  const hasStats = pd > 0 || ints > 0 || tackles > 0;
  if (hasStats) {
    if (cover >= 6 && (tackles <= 0 || cover >= tackles * 0.15)) return ['CB'];
    if (tackles >= 50 && pd < 8) return ['S'];
    if (pd >= 4 && cover >= tackles * 0.18) return ['CB'];
    if (wt != null && wt >= 205 && tackles >= 40) return ['S'];
    if (pd >= 4) return ['CB'];
    if (tackles >= 35) return ['S'];
  }
  if (wt != null && wt <= 195 && inches != null && inches >= 71) return ['CB'];
  return ['S'];
}

function splitDlRoom(player) {
  const wt = weightLbs(player);
  if (wt != null && wt >= 290) return ['IDL'];
  if (isFiveTechBody(player)) return ['IDL'];
  return ['EDGE'];
}

const IDL_LISTED = new Set(['DE', 'DL', 'DT', 'NT', 'END', 'IDL', 'EDGE']);

function pickIdlHuntBoard(fits, cap = ROOM_CAP) {
  const five = pickHuntBoard(fits.filter(isFiveTechBody), cap);
  const three = pickHuntBoard(fits.filter((row) => !isFiveTechBody(row)), cap);
  const out = [];
  const taken = new Set();
  function add(row) {
    if (!row) return;
    const key = String(row.slug || slugify(row.name));
    if (!key || taken.has(key) || out.length >= cap) return;
    taken.add(key);
    out.push(row);
  }
  // 5-tech hole first (McCray END), then 3-tech / nose. Do not re-sort mixed
  // by GVPS — that buries Barna / Rhodes-Nelson under 300-pound noses.
  for (const row of five.slice(0, 3)) add(row);
  for (const row of three.slice(0, 2)) add(row);
  for (const row of five) add(row);
  for (const row of three) add(row);
  for (const row of pickHuntBoard(fits, cap)) add(row);
  return out;
}

/**
 * One room only. PFF listed position wins, then ESPN specific pos,
 * then OL/DB/DL split. Do not return both OT and IOL, or both S and CB.
 */
let ROOM_LOCK_PLAYERS = null;

function loadRoomLockPlayers() {
  if (ROOM_LOCK_PLAYERS) return ROOM_LOCK_PLAYERS;
  try {
    const data = JSON.parse(fs.readFileSync(ROOM_LOCK, 'utf8'));
    ROOM_LOCK_PLAYERS = data && data.players && typeof data.players === 'object' ? data.players : {};
    return ROOM_LOCK_PLAYERS;
  } catch {
    return {};
  }
}

function roomLockOf(player) {
  const slug = slugify(player && (player.slug || player.name) ? player.slug || player.name : '');
  if (!slug) return null;
  const row = loadRoomLockPlayers()[slug];
  return row && row.room ? row : null;
}

function applyRoomLockToChip(row) {
  const overlay = roomLockOf(row);
  if (!overlay) return row;
  return {
    ...row,
    room: overlay.room,
    listedPosition: overlay.listedPosition || overlay.room || row.listedPosition,
    pffPosition: overlay.pffPosition || row.pffPosition,
    roomLock: overlay.board || 'hunt',
  };
}

function roomsForPlayer(player = {}) {
  const lock = roomLockOf(player);
  if (lock && lock.room) return [lock.room];
  const pffPos = listedPosOf(player.pffPosition || player.pffPos);
  const listed = listedPosOf(player.position);
  if (isFiveTechBody(player) && pffPos !== 'JACK' && listed !== 'JACK') {
    if (IDL_LISTED.has(pffPos) || IDL_LISTED.has(listed)) return ['IDL'];
  }
  const pffRoom = portalRoomForPos(pffPos);
  if (pffRoom) return [pffRoom];
  if (listed === 'OL') return splitOlRoom(player);
  if (listed === 'DB') return splitDbRoom(player);
  if (listed === 'DL') return splitDlRoom(player);
  const primary = portalRoomForPos(listed);
  return primary ? [primary] : [];
}

function roomsForListedPos(raw, player = {}) {
  return roomsForPlayer({ ...player, position: raw || player.position });
}

function schoolKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function schoolsLooselyMatch(a, b) {
  const ka = schoolKey(a);
  const kb = schoolKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  return ka.includes(kb) || kb.includes(ka);
}

function pffKey(name, school) {
  return `${slugify(name)}|${schoolKey(school)}`;
}

function pffIndex(rows) {
  const byKey = new Map();
  const bySlugAll = new Map();
  for (const row of rows || []) {
    const name = row.name || '';
    const school = row.fromSchool || row.school || '';
    const slug = slugify(name);
    byKey.set(pffKey(name, school), row);
    if (!bySlugAll.has(slug)) bySlugAll.set(slug, []);
    bySlugAll.get(slug).push(row);
  }
  return { byKey, bySlugAll };
}

function findPffHit(player, index) {
  if (!index) return null;
  const name = player.name || '';
  const school = player.fromSchool || player.school || '';
  const keyHit = index.byKey.get(pffKey(name, school));
  if (keyHit) return keyHit;
  const group = index.bySlugAll.get(slugify(name)) || [];
  const schoolHit = group.find((row) => schoolsLooselyMatch(row.fromSchool || row.school, school));
  if (schoolHit) return schoolHit;
  if (group.length === 1) return group[0];
  return null;
}

function overlayTransferEntry(player) {
  try {
    const wire = require('./portal-transfer-wire');
    return wire.applyEntriesToChip(player, wire.portalEntries());
  } catch {
    return player;
  }
}

function applyPffOverlay(player, index) {
  if (!index) return player;
  const hit = findPffHit(player, index);
  if (!hit) return player;
  const stats = { ...(player.stats || {}) };
  if (hit.pffGrade != null) stats.pffGrade = Number(hit.pffGrade);
  return {
    ...player,
    pffGrade: hit.pffGrade != null ? Number(hit.pffGrade) : player.pffGrade,
    snaps: player.snaps != null ? player.snaps : hit.snaps,
    yearsLeft:
      callClockYearsLeft(player) ??
      (player.yearsLeft != null ? player.yearsLeft : yearsLeftFromClass(player.experience) ?? hit.yearsLeft),
    announcedPortal: player.announcedPortal || hit.announcedPortal,
    nflBound: player.nflBound || hit.nflBound,
    sourceUrl: hit.sourceUrl || player.sourceUrl,
    ht: player.ht || hit.ht,
    wt: player.wt != null ? player.wt : hit.wt,
    stats,
    pffOverlay: true,
    pffPosition: hit.position || player.pffPosition,
  };
}

function samePlayer(a, b) {
  if (slugify(a && a.name) !== slugify(b && b.name)) return false;
  return schoolsLooselyMatch(a.fromSchool || a.school, b.fromSchool || b.school);
}

function mergeUnmatchedPff(players, pffRows) {
  const extra = [];
  for (const row of pffRows || []) {
    const slug = slugify(row.name);
    if (!slug) continue;
    if ((players || []).some((player) => samePlayer(player, row))) continue;
    if (!looksLikePersonName(row.name)) continue;
    if (isFloridaSchoolName(row.fromSchool || row.school)) continue;
    extra.push({
      name: row.name,
      slug,
      position: row.position,
      fromSchool: row.fromSchool || row.school,
      school: row.fromSchool || row.school,
      conference: row.conference || '',
      conferenceTier: row.conferenceTier || '',
      ht: row.ht,
      wt: row.wt,
      yearsLeft: row.yearsLeft ?? null,
      pffGrade: row.pffGrade != null ? Number(row.pffGrade) : null,
      snaps: row.snaps,
      jersey: row.jersey,
      sourceUrl: row.sourceUrl,
      note: row.note,
      announcedPortal: !!row.announcedPortal,
      nflBound: !!row.nflBound,
      stats: row.pffGrade != null ? { pffGrade: Number(row.pffGrade) } : {},
      pffOverlay: true,
      pffPosition: row.position,
      pffOnly: true,
    });
  }
  return (players || []).concat(extra);
}

function chipStarts(row) {
  const n = Number(row?.starts ?? row?.gamesStarted ?? row?.stats?.starts ?? row?.stats?.gamesStarted);
  return Number.isFinite(n) ? n : null;
}

function compactChip(row) {
  const incomplete = !!row.incomplete;
  const starts = chipStarts(row);
  const receptions = Number(row.receptions ?? row.stats?.receptions);
  const passingAttempts = Number(row.passingAttempts ?? row.stats?.passingAttempts);
  const passingYards = Number(row.passingYards ?? row.stats?.passingYards);
  const totalTackles = Number(row.totalTackles ?? row.stats?.totalTackles);
  return {
    name: row.name,
    slug: row.slug || slugify(row.name),
    espnId: row.espnId || null,
    position: row.position,
    listedPosition: row.listedPosition || row.position,
    pffPosition: row.pffPosition || null,
    room: row.room,
    roomTier: row.roomTier,
    fromSchool: row.fromSchool || row.school,
    conference: row.conference || '',
    conferenceTier: row.conferenceTier,
    ht: row.ht || null,
    heightInches: row.heightInches ?? null,
    wt: row.wt ?? null,
    yearsLeft: row.yearsLeft ?? null,
    ...(starts != null ? { starts } : {}),
    ...(Number.isFinite(receptions) ? { receptions } : {}),
    ...(Number.isFinite(passingAttempts) ? { passingAttempts } : {}),
    ...(Number.isFinite(passingYards) ? { passingYards } : {}),
    ...(Number.isFinite(totalTackles) ? { totalTackles } : {}),
    pffGrade: row.pffGrade ?? row.stats?.pffGrade ?? null,
    snaps: row.snaps ?? null,
    gvps: row.gvps,
    band: incomplete ? 'INCOMPLETE' : row.band,
    confidence: row.confidence,
    dropped: row.dropped,
    hasPpg: row.hasPpg,
    frameOk: row.frameOk,
    portalStatus: row.portalStatus,
    huntEligible: incomplete ? false : row.huntEligible,
    incomplete,
    note: incomplete ? OT_INCOMPLETE_NOTE : row.note || null,
    pffOverlay: !!row.pffOverlay,
    source: row.pffOverlay || row.pffOnly ? 'espn+pff' : 'espn-universe',
    sourceUrl: row.sourceUrl || null,
    ...(row.roomLock ? { roomLock: row.roomLock } : {}),
    ...(row.room === 'IDL' ? { idlJob: isFiveTechBody(row) ? '5-tech' : '3-tech' } : {}),
  };
}

function roomTierOf(data, room) {
  const meta = (data?.rooms || []).find((row) => String(row.room || '') === String(room || ''));
  return meta && meta.tier;
}

function offPortalBoard(row, blocked) {
  if (isNflBound(row) || isLockedStay(row)) return true;
  const name = String(row.name || '').trim().toLowerCase();
  return !!(name && blocked.has(name));
}

function loadOlGradeRows() {
  try {
    const data = readJson(OL_GRADES);
    const players = data && data.players && typeof data.players === 'object' ? data.players : {};
    return Object.entries(players)
      .map(([slug, row]) => {
        if (!row || row.pffGrade == null) return null;
        const name = String(row.name || '').trim();
        if (!name) return null;
        const school = String(row.fromSchool || row.school || '').trim();
        return {
          slug,
          name,
          fromSchool: school,
          school,
          position: row.pffPosition || row.position || 'OT',
          pffGrade: Number(row.pffGrade),
          snaps: row.snaps != null ? Number(row.snaps) : null,
          sourceUrl: row.sourceUrl || null,
          ht: row.ht || null,
          wt: row.wt != null ? row.wt : null,
          yearsLeft: row.yearsLeft != null ? row.yearsLeft : null,
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function pffRowsForScore(opts = {}) {
  if (opts.pff) return opts.pff;
  if (opts.skipPff) return [];
  return [...loadPffScanBoard(), ...loadOlGradeRows()];
}

function scoreUniverse(universe, opts = {}) {
  const research = opts.research || loadResearch();
  const rooms = opts.rooms || roomsFromResearch(research);
  const pffRows = pffRowsForScore(opts);
  const pff = pffIndex(pffRows);
  const blocked = opts.blockedNfl || loadBlockedNfl();
  const byRoom = new Map(rooms.map((row) => [row.room, []]));

  const incoming = opts.skipPff ? universe.players || [] : mergeUnmatchedPff(universe.players || [], pffRows);

  let skippedFlorida = 0;
  let skippedName = 0;
  for (const raw of incoming) {
    if (!looksLikePersonName(raw.name)) {
      skippedName += 1;
      continue;
    }
    if (isFloridaSchoolName(raw.fromSchool || raw.school)) {
      skippedFlorida += 1;
      continue;
    }
    const player = applyRoomLockToChip(overlayTransferEntry(applyPffOverlay(raw, pff)));
    const listed = roomsForPlayer(player);
    for (const room of listed) {
      if (!byRoom.has(room)) continue;
      byRoom.get(room).push({
        ...player,
        room,
        listedPosition: player.listedPosition || player.position,
      });
    }
  }

  const hunt = {};
  const next = {};
  const watch = {};
  const belowFcs = {};
  const coverage = {};
  for (const room of rooms) {
    const pool = byRoom.get(room.room) || [];
    const scored = scoreRoom(pool, { room: room.room, roomTier: room.tier, urn: room.urn });
    const huntFits = scored.filter(
      (row) => row.huntEligible && row.roomLock !== 'watch' && !offPortalBoard(row, blocked)
    );
    const huntRows = (room.room === 'IDL' ? pickIdlHuntBoard(huntFits, ROOM_CAP) : pickHuntBoard(huntFits, ROOM_CAP)).map(
      compactChip
    );
    const huntKeys = new Set(huntRows.map((row) => String(row.slug || slugify(row.name))));
    const nextRows = huntFits
      .filter((row) => !huntKeys.has(String(row.slug || slugify(row.name))))
      .slice(0, ROOM_CAP)
      .map(compactChip);
    hunt[room.room] = huntRows;
    next[room.room] = nextRows;
    watch[room.room] = scored
      .filter((row) => row.hasPpg && row.frameOk && !row.belowFcs && !offPortalBoard(row, blocked))
      .slice(0, 12)
      .map(compactChip);
    belowFcs[room.room] = scored
      .filter((row) => row.belowFcs && row.frameOk && !offPortalBoard(row, blocked))
      .slice(0, BELOW_CAP)
      .map(compactChip);
    coverage[room.room] = {
      pool: pool.length,
      withPpg: scored.filter((row) => row.hasPpg).length,
      huntEligible: huntFits.length,
      next: nextRows.length,
      incomplete: huntRows.filter((row) => row.incomplete).length,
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
      'ESPN rosters for every college-football team (Power 4 through D3) + ESPN league counting stats. PFF overlay only where a real grade already exists (winter-2027-scan.json + ol-grades.json). OL PPG is the PFF grade itself (already 0–100), not a percentile among the overlay handful. ESPN has no tackle grades. Lumped OL/DB/DL map to one room; PFF position wins. Eligibility is 5-for-5 leftover years (FR 4 / R-Fr 3 / SO 3 / R-So 2 / JR 2 / R-Jr 1 / SR 1 / GR 0). Call leftovers in call-clock.json beat ESPN So/Jr. Stay lock: AP 1–10 unannounced + AP 11–25 Power 4 featured starters + Power 4 true freshmen already playing. Clear Day 1–2 draft projections (Kiper, Reid, or a 10-source consensus median inside the top 96) are excluded. G5/FCS stay hunt-eligible (NIL exception, no invented dollars). Must-add OT does not paint INCOMPLETE size as the GatorVault Call.',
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
    next,
    watch,
    belowFcs,
  };
}

function writeUniverseReport(report, dest = OUT_FILE) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, `${JSON.stringify(report, null, 2)}\n`);
  return dest;
}

function chipKey(row) {
  return String(row?.slug || slugify(row?.name || '')).toLowerCase();
}

function asHuntChip(row) {
  return {
    ...row,
    position: row.room || row.position,
    listedPosition: row.listedPosition || row.position,
    source: row.source || 'gvps',
    gvpsScore: row.gvps,
  };
}

/** GVPS bake-off of hunt + next. An enter that outperforms the five takes the slot now. */
function huntRowsForRoom(data, room) {
  const seen = new Set();
  const out = [];
  const tier = roomTierOf(data, room);
  const stacked = [...(data.hunt?.[room] || []), ...(data.next?.[room] || [])];
  const pool =
    stacked.length > 0
      ? room === 'IDL'
        ? [...stacked, ...(data.watch?.[room] || [])]
        : stacked
      : data.watch?.[room] || [];
  const accept = (row) => {
    if (!row || row.incomplete || isNflBound(row) || isLockedStay(row) || clockExhausted(row)) return false;
    if (row.roomLock === 'watch') return false;
    if (row.room && row.room !== room) return false;
    if (!fitsHuntFrame(row, room, tier)) return false;
    const key = chipKey(row);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  if (room === 'IDL') {
    return pickIdlHuntBoard(pool.filter(accept), ROOM_CAP).map(asHuntChip);
  }
  const rows = pool.slice().sort((a, b) => {
    const left = Number(a && (a.gvps ?? a.gvpsScore));
    const right = Number(b && (b.gvps ?? b.gvpsScore));
    const lv = Number.isFinite(left) ? left : -1;
    const rv = Number.isFinite(right) ? right : -1;
    if (a && a.incomplete) return 1;
    if (b && b.incomplete) return -1;
    return rv - lv || String(a && a.name ? a.name : '').localeCompare(String(b && b.name ? b.name : ''));
  });
  for (const row of rows) {
    if (!accept(row)) continue;
    out.push(asHuntChip(row));
    if (out.length >= ROOM_CAP) break;
  }
  return out;
}

function loadGvpsUniverseBoard(file = OUT_FILE) {
  try {
    const data = readJson(file);
    if (!data || data.fanShip) return [];
    const hunt = data.hunt || {};
    const rooms = Object.keys(hunt);
    const out = [];
    for (const room of rooms) {
      out.push(...huntRowsForRoom(data, room));
    }
    return out;
  } catch {
    return [];
  }
}

function applyCallClockToChip(row) {
  const overlay = callClockYearsLeft(row);
  if (overlay == null) return row;
  return restampYearsLeft(row, overlay);
}

function restampStayLocksOnReport(data) {
  if (!data || typeof data !== 'object') return data;
  const hunt = {};
  const next = {};
  const watch = {};
  const rooms = new Set([
    ...Object.keys(data.hunt || {}),
    ...Object.keys(data.next || {}),
    ...Object.keys(data.watch || {}),
  ]);
  const stampRow = (row) => applyRoomLockToChip(applyCallClockToChip(row));
  const relocated = [];
  for (const room of Array.from(rooms)) {
    for (const listName of ['hunt', 'next', 'watch']) {
      for (const row of data[listName]?.[room] || []) {
        const stamped = stampRow(row);
        const moved = !!(stamped.room && stamped.room !== room);
        const watchOnly = stamped.roomLock === 'watch';
        if (!moved && !watchOnly) continue;
        relocated.push(stamped);
        if (stamped.room) rooms.add(stamped.room);
      }
    }
  }
  for (const room of rooms) {
    const seen = new Set();
    const eligible = [];
    const tier = roomTierOf(data, room);
    const stampedHunt = (data.hunt?.[room] || []).map(stampRow);
    const stampedNext = (data.next?.[room] || []).map(stampRow);
    const stampedWatch = (data.watch?.[room] || []).map(stampRow);
    const accept = (row) => {
      if (!row || row.incomplete || isNflBound(row) || isLockedStay(row) || clockExhausted(row)) return false;
      if (row.roomLock === 'watch') return false;
      if (row.room && row.room !== room) return false;
      if (!fitsHuntFrame(row, room, tier)) return false;
      return true;
    };
    const push = (row) => {
      if (!accept(row)) return;
      const key = chipKey(row);
      if (!key || seen.has(key)) return;
      seen.add(key);
      eligible.push(row);
    };
    stampedHunt.forEach(push);
    stampedNext.forEach(push);
    if (eligible.length < ROOM_CAP) {
      for (const row of stampedWatch) {
        if (row.huntEligible === false || (row.gvps != null && row.gvps < 60) || row.yearsLeft === 0) continue;
        push(row);
        if (eligible.length >= ROOM_CAP) break;
      }
    }
    eligible.sort((a, b) => {
      if (a && a.incomplete) return 1;
      if (b && b.incomplete) return -1;
      if (a && a.huntEligible === false && !(b && b.huntEligible === false)) return 1;
      if (b && b.huntEligible === false && !(a && a.huntEligible === false)) return -1;
      const left = Number(a && a.gvps);
      const right = Number(b && b.gvps);
      const lv = Number.isFinite(left) ? left : -1;
      const rv = Number.isFinite(right) ? right : -1;
      return rv - lv || String(a && a.name ? a.name : '').localeCompare(String(b && b.name ? b.name : ''));
    });
    if (room === 'IDL') {
      hunt[room] = pickIdlHuntBoard(eligible, ROOM_CAP).map((row) => ({
        ...row,
        idlJob: isFiveTechBody(row) ? '5-tech' : '3-tech',
      }));
      const huntKeys = new Set(hunt[room].map(chipKey));
      next[room] = eligible.filter((row) => !huntKeys.has(chipKey(row))).slice(0, ROOM_CAP);
    } else {
      hunt[room] = eligible.slice(0, ROOM_CAP);
      next[room] = eligible.slice(ROOM_CAP, ROOM_CAP * 2);
    }
    const extraWatch = relocated.filter((row) => row.room === room);
    const watchSeen = new Set();
    const watchOut = [];
    for (const row of [...extraWatch, ...stampedWatch]) {
      if (!row || isLockedStay(row) || isNflBound(row) || clockExhausted(row)) continue;
      if (row.room && row.room !== room) continue;
      const key = chipKey(row);
      if (!key || watchSeen.has(key)) continue;
      watchSeen.add(key);
      watchOut.push(row);
    }
    watch[room] = watchOut;
  }
  const belowFcs = {};
  for (const [room, rows] of Object.entries(data.belowFcs || {})) {
    belowFcs[room] = (rows || []).map(applyCallClockToChip).filter((row) => row && !clockExhausted(row));
  }
  return {
    ...data,
    source:
      'ESPN rosters for every college-football team (Power 4 through D3) + ESPN league counting stats. PFF overlay only where a real grade already exists (winter-2027-scan.json + ol-grades.json). OL PPG is the PFF grade itself (already 0–100), not a percentile among the overlay handful. ESPN has no tackle grades. Lumped OL/DB/DL map to one room; PFF position wins. Eligibility is 5-for-5 leftover years (FR 4 / R-Fr 3 / SO 3 / R-So 2 / JR 2 / R-Jr 1 / SR 1 / GR 0). Call leftovers in call-clock.json beat ESPN So/Jr. Stay lock: announced return / re-sign + AP 1–10 unannounced + AP 11–25 Power 4 featured starters + Power 4 true freshmen already playing. Official NFL draft declares and clear Day 1–2 draft projections (Kiper, Reid, or a 10-source consensus median inside the top 96) are excluded. G5/FCS stay hunt-eligible (NIL exception, no invented dollars). Must-add OT does not paint INCOMPLETE size as the GatorVault Call.',
    hunt,
    next,
    watch,
    belowFcs: Object.keys(belowFcs).length ? belowFcs : data.belowFcs,
  };
}

module.exports = {
  OUT_FILE,
  OT_INCOMPLETE_NOTE,
  roomsFromResearch,
  roomsForListedPos,
  roomsForPlayer,
  roomLockOf,
  applyRoomLockToChip,
  applyPffOverlay,
  mergeUnmatchedPff,
  pffIndex,
  scoreUniverse,
  writeUniverseReport,
  loadGvpsUniverseBoard,
  loadOlGradeRows,
  restampStayLocksOnReport,
  compactChip,
  schoolsLooselyMatch,
  pickIdlHuntBoard,
};
