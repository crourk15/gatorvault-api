#!/usr/bin/env node
/**
 * All-room 5-for-5 audit: hunt chips vs next hunt-eligible, plus who
 * the old 4-in-5 class map would have scored differently.
 *
 *   node server/scripts/audit-portal-five-for-five.js
 */
const { loadUniverse } = require('../lib/portal-universe-espn');
const {
  roomsFromResearch,
  applyPffOverlay,
  mergeUnmatchedPff,
  roomsForPlayer,
  pffIndex,
} = require('../lib/portal-gvps-scan');
const { scoreRoom } = require('../lib/portal-gvps');
const { loadPffScanBoard, pickHuntBoard, looksLikePersonName, isNflBound } = require('../lib/portal-target-finder');
const { isFloridaSchoolName } = require('../lib/portal-fan-prep');
const { isLockedStay } = require('../lib/portal-school-stay');

function oldYearsLeftFromClass(experience) {
  const raw = String(
    (experience && (experience.abbreviation || experience.displayValue || experience.name)) ||
      experience ||
      ''
  )
    .trim()
    .toUpperCase();
  if (!raw) return null;
  if (/\b(SR|SENIOR|GR|GRAD)/.test(raw)) return null;
  if (/\b(JR|JUNIOR)/.test(raw)) return 1;
  if (/\b(SO|SOPH)/.test(raw)) return 2;
  if (/\b(FR|FROSH|FRESH)/.test(raw)) return 3;
  return null;
}

function label(row) {
  const exp = row.experience || {};
  const cls = exp.abbreviation || exp.displayValue || '';
  return `${row.name} ${row.gvps} yl=${row.yearsLeft ?? '—'} ${cls} ${row.conferenceTier}`;
}

function fitsHunt(row, blocked) {
  if (!row.huntEligible) return false;
  if (isNflBound(row) || isLockedStay(row)) return false;
  const name = String(row.name || '').trim().toLowerCase();
  if (name && blocked.has(name)) return false;
  return true;
}

async function main() {
  const universe = await loadUniverse({ includeStats: true, concurrency: 8 });
  const rooms = roomsFromResearch(require('../data/portal/winter-2027-research.json'));
  const pffRows = loadPffScanBoard();
  const index = pffIndex(pffRows);
  const blocked = new Set(
    (require('../data/portal/winter-2027-scan.json').blockedNfl || []).map((r) =>
      String(r && r.name ? r.name : '')
        .trim()
        .toLowerCase()
    )
  );

  const pools = new Map(rooms.map((row) => [row.room, []]));
  for (const raw of mergeUnmatchedPff(universe.players || [], pffRows)) {
    if (!looksLikePersonName(raw.name)) continue;
    if (isFloridaSchoolName(raw.fromSchool || raw.school)) continue;
    const player = applyPffOverlay(raw, index);
    for (const room of roomsForPlayer(player)) {
      if (!pools.has(room)) continue;
      pools.get(room).push({ ...player, room, listedPosition: player.position });
    }
  }

  console.log(`teams=${universe.teamCount} players=${universe.playerCount}`);
  console.log('');

  const newlyByRoom = [];
  for (const room of rooms) {
    const pool = pools.get(room.room) || [];
    const neu = scoreRoom(pool, { room: room.room, roomTier: room.tier, urn: room.urn });
    const old = scoreRoom(
      pool.map((p) => {
        const oldYl = oldYearsLeftFromClass(p.experience);
        if (oldYl == null) return { ...p, yearsLeft: undefined, experience: {} };
        return { ...p, yearsLeft: oldYl };
      }),
      { room: room.room, roomTier: room.tier, urn: room.urn }
    );
    const newFits = neu.filter((row) => fitsHunt(row, blocked));
    const oldFits = old.filter((row) => fitsHunt(row, blocked));
    const newHunt = pickHuntBoard(newFits, 5);
    const oldHunt = pickHuntBoard(oldFits, 5);
    const huntKeys = new Set(newHunt.map((r) => String(r.name).toLowerCase()));
    const oldHuntKeys = new Set(oldHunt.map((r) => String(r.name).toLowerCase()));
    const oldFitKeys = new Set(oldFits.map((r) => String(r.name).toLowerCase()));
    const next = newFits.filter((r) => !huntKeys.has(String(r.name).toLowerCase())).slice(0, 8);
    const entered = newHunt.filter((r) => !oldHuntKeys.has(String(r.name).toLowerCase()));
    const newlyEligible = newFits.filter((r) => !oldFitKeys.has(String(r.name).toLowerCase()));
    const leftoverNext = next.filter((r) => r.yearsLeft === 1);

    console.log(
      `=== ${room.room} (${room.tier} #${room.rank}) hunt=${newHunt.length}/5 eligible=${newFits.length} withPpg=${neu.filter((r) => r.hasPpg).length} ===`
    );
    console.log(`  hunt: ${newHunt.map(label).join(' | ') || '(none)'}`);
    console.log(`  next: ${next.map(label).join(' | ') || '(none)'}`);
    if (newHunt.length < 5) console.log(`  SHORT ${5 - newHunt.length}`);
    if (entered.length) console.log(`  entered cap-5 vs 4-in-5: ${entered.map(label).join(' | ')}`);
    if (newlyEligible.length) {
      console.log(
        `  newly hunt-eligible vs 4-in-5 (${newlyEligible.length}): ${newlyEligible
          .slice(0, 10)
          .map(label)
          .join(' | ')}`
      );
    }
    if (leftoverNext.length) {
      console.log(`  leftover-year cut from cap-5: ${leftoverNext.map(label).join(' | ')}`);
    }
    console.log('');
    newlyByRoom.push({
      room: room.room,
      entered: entered.map(label),
      newlyEligible: newlyEligible.length,
      short: Math.max(0, 5 - newHunt.length),
    });
  }

  console.log('=== summary ===');
  for (const row of newlyByRoom) {
    console.log(
      `${row.room}: newlyEligible=${row.newlyEligible} enteredCap5=${row.entered.length} short=${row.short}${
        row.entered.length ? ` → ${row.entered.join(' ; ')}` : ''
      }`
    );
  }
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
