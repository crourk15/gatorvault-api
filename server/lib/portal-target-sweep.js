/**
 * Sweep verified portal targets into a last-good report for Portal Room.
 * On3 + beat intel + recruiting store. Empty sources stay empty.
 */
const fs = require('fs');
const path = require('path');
const { resolveRecruitingDataDir } = require('./recruiting-data-dir');
const {
  collectPortalTargetCandidates,
  rankPortalTargets,
  toScanChip,
  loadPffScanBoard,
} = require('./portal-target-finder');
const { getFanPortalPrep } = require('./portal-fan-prep');

const BUNDLE_REPORT = path.join(__dirname, '..', 'data', 'portal', 'winter-2027-targets.json');

function reportPath() {
  return path.join(resolveRecruitingDataDir(), 'portal-targets-last-report.json');
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function reportHasTargets(report) {
  if (!report || typeof report !== 'object') return false;
  if (Array.isArray(report.targets) && report.targets.length > 0) return true;
  const rooms = report.rooms || {};
  return Object.keys(rooms).some((key) => Array.isArray(rooms[key]) && rooms[key].length > 0);
}

let lastReportCache = null;

/**
 * GVPS hunt is the named board. A last-report that already has S/QB (or a
 * short LB/EDGE leftover) must not freeze the old 4-in-5 five. Paint every
 * room from the on-disk hunt so 5-for-5 leftover years actually show up.
 */
function overlayEmptyRoomsFromGvps(report) {
  if (!report || typeof report !== 'object') return report;
  let hunt = [];
  try {
    hunt = require('./portal-gvps-scan').loadGvpsUniverseBoard();
  } catch {
    return report;
  }
  if (!Array.isArray(hunt) || !hunt.length) return report;
  const byRoom = new Map();
  for (const row of hunt) {
    const room = String(row.room || '').trim();
    if (!room) continue;
    const chip = toScanChip({ ...row, source: row.source || 'gvps' });
    if (!chip) continue;
    if (!byRoom.has(room)) byRoom.set(room, []);
    byRoom.get(room).push(chip);
  }
  const rooms = { ...(report.rooms || {}) };
  let filled = 0;
  for (const [room, rows] of byRoom) {
    if (!rows.length) continue;
    rooms[room] = rows;
    filled += 1;
  }
  if (!filled) return report;
  let nextRooms = rooms;
  try {
    const wire = require('./portal-transfer-wire');
    const universe = readJson(require('./portal-gvps-scan').OUT_FILE);
    nextRooms = wire.promoteEnteredChips(rooms, universe, wire.portalEntries());
    const scan = require('./portal-gvps-scan');
    for (const room of Object.keys(nextRooms)) {
      const chips = (nextRooms[room] || []).map((chip) =>
        wire.applyEntriesToChip(chip, wire.portalEntries())
      );
      const idlPool =
        room === 'IDL'
          ? [
              ...chips,
              ...(universe?.hunt?.IDL || []),
              ...(universe?.next?.IDL || []),
              ...(universe?.watch?.IDL || []),
            ].map((chip) => wire.applyEntriesToChip(chip, wire.portalEntries()))
          : chips;
      nextRooms[room] =
        room === 'IDL' ? scan.pickIdlHuntBoard(idlPool, 5) : wire.rankHuntChips(chips).slice(0, 5);
    }
  } catch (err) {
    console.warn('[portal-target-sweep] transfer-wire overlay failed', err && err.message);
  }
  return {
    ...report,
    rooms: nextRooms,
    sources: { ...(report.sources || {}), gvpsFill: filled },
  };
}

function readLastReport() {
  if (lastReportCache && reportHasTargets(lastReportCache)) {
    return overlayEmptyRoomsFromGvps(lastReportCache);
  }
  const live = readJson(reportPath());
  const bundle = readJson(BUNDLE_REPORT);
  const report = reportHasTargets(live)
    ? live
    : reportHasTargets(bundle)
      ? bundle
      : live || bundle || { ok: true, targets: [], rooms: {} };
  lastReportCache = overlayEmptyRoomsFromGvps(report);
  return lastReportCache;
}

function writeLastReport(report) {
  const dest = reportPath();
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, `${JSON.stringify(report, null, 2)}\n`);
  lastReportCache = report;
  return dest;
}

function reportFromGvpsHunt() {
  const hunt = require('./portal-gvps-scan').loadGvpsUniverseBoard();
  const rooms = {};
  const targets = [];
  for (const row of hunt) {
    const chip = toScanChip({ ...row, source: row.source || 'gvps' });
    if (!chip) continue;
    const room = String(row.room || '').trim();
    if (!room) continue;
    if (!rooms[room]) rooms[room] = [];
    rooms[room].push(chip);
    targets.push(chip);
  }
  return {
    ok: true,
    fanShip: false,
    updatedAt: new Date().toISOString(),
    sources: { gvps: hunt.length },
    targetCount: targets.length,
    rooms,
    targets,
  };
}

function stampBundleFromGvps() {
  const report = overlayEmptyRoomsFromGvps(reportFromGvpsHunt());
  fs.mkdirSync(path.dirname(BUNDLE_REPORT), { recursive: true });
  fs.writeFileSync(BUNDLE_REPORT, `${JSON.stringify(report, null, 2)}\n`);
  writeLastReport(report);
  return report;
}

async function loadIncoming() {
  try {
    const store = require('./recruiting-store');
    const board = await store.getPortalBoard();
    return Array.isArray(board && board.incoming) ? board.incoming : [];
  } catch (err) {
    console.warn('[portal-target-sweep] board read failed', err && err.message);
    return [];
  }
}

function loadIntel() {
  try {
    const intelStore = require('./recruiting-intel-store');
    return intelStore.listIntel({ limit: 400 });
  } catch (err) {
    console.warn('[portal-target-sweep] intel read failed', err && err.message);
    return [];
  }
}

async function loadOn3(opts = {}) {
  if (opts.skipOn3) return [];
  try {
    const { fetchFloridaPortalWatch } = require('./on3-portal-watch');
    return await fetchFloridaPortalWatch({ timeout: opts.on3TimeoutMs || 8000 });
  } catch (err) {
    console.warn('[portal-target-sweep] On3 watch failed', err && err.message);
    return [];
  }
}

function roomsFromPrep(prep) {
  return (prep.rooms || []).map((row) => ({
    room: row.room,
    tier: row.tier,
    rank: row.rank,
  }));
}

function loadScanBoard() {
  try {
    const gvps = require('./portal-gvps-scan').loadGvpsUniverseBoard();
    if (Array.isArray(gvps) && gvps.length) return gvps;
  } catch {
    // Fall through to the PFF six-name board until a universe scan exists.
  }
  return loadPffScanBoard();
}

async function runPortalTargetSweep(opts = {}) {
  if (!opts.skipWire) {
    try {
      const { runTransferWireSweep } = require('./portal-transfer-wire');
      await runTransferWireSweep({
        skipFetch: opts.skipWireFetch === true || opts.dryRun === true,
        dryRun: opts.dryRun === true,
        skipEspnLookup: opts.dryRun === true || opts.skipEspnLookup === true,
      });
    } catch (err) {
      console.warn('[portal-target-sweep] transfer-wire sweep failed', err && err.message);
    }
  }
  let staySweep = null;
  if (!opts.skipStay) {
    try {
      const stay = require('./portal-call-stay-sweep');
      stay.restampCallStayLocks({ dryRun: opts.dryRun === true });
      staySweep = stay.runCallStaySweep({
        dryRun: opts.dryRun === true,
        posts: opts.stayPosts || [],
        intel: opts.intel,
        skipIntel: opts.skipIntelStay === true,
        skipWireFile: opts.dryRun === true,
      });
    } catch (err) {
      console.warn('[portal-target-sweep] call stay-back sweep failed', err && err.message);
      staySweep = { ok: false, error: err && err.message };
    }
  }
  const prep = getFanPortalPrep(opts.at || new Date());
  const [incoming, on3] = await Promise.all([loadIncoming(), loadOn3(opts)]);
  const intel = opts.intel || loadIntel();
  const scan = opts.skipScan ? [] : opts.scan || loadScanBoard();
  const candidates = collectPortalTargetCandidates({
    incoming: opts.incoming || incoming,
    intel,
    on3: opts.on3 || on3,
    scan,
  });
  const ranked = rankPortalTargets(candidates, roomsFromPrep(prep));
  const rooms = {};
  const targets = [];
  for (const room of prep.rooms || []) {
    const rows = ranked.get(room.room) || [];
    rooms[room.room] = rows.map(toScanChip).filter(Boolean);
    for (const row of rows) targets.push(row);
  }
  const report = {
    ok: true,
    fanShip: false,
    updatedAt: new Date().toISOString(),
    window: prep.window,
    sources: {
      on3: (opts.on3 || on3).length,
      intel: intel.length,
      incoming: (opts.incoming || incoming).length,
      scan: scan.length,
    },
    targetCount: targets.length,
    rooms,
    targets: targets.map(toScanChip).filter(Boolean),
    staySweep,
  };
  if (!opts.dryRun) {
    writeLastReport(report);
    try {
      const { provisionCallProfilesFromReport } = require('./portal-call-profiles');
      provisionCallProfilesFromReport(report);
    } catch (err) {
      console.warn('[portal-target-sweep] call-profile provision failed', err && err.message);
    }
  }
  return report;
}

function scanTargetsForRoom(room, report = readLastReport()) {
  const key = String(room || '').trim();
  const rows = report && report.rooms && report.rooms[key];
  const list = Array.isArray(rows) ? rows : [];
  if (key !== 'IDL' || !list.length) return list;
  try {
    return require('./portal-gvps-scan').pickIdlHuntBoard(list, 5).map((row) =>
      toScanChip({ ...row, room: 'IDL' })
    );
  } catch {
    return list;
  }
}

module.exports = {
  BUNDLE_REPORT,
  reportPath,
  readLastReport,
  overlayEmptyRoomsFromGvps,
  reportFromGvpsHunt,
  stampBundleFromGvps,
  runPortalTargetSweep,
  scanTargetsForRoom,
};
