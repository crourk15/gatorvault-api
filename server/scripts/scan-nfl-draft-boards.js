#!/usr/bin/env node
/**
 * Refresh Mel Kiper, Jordan Reid, and the public consensus board, then
 * take clear Day 1–2 prospects off the saved portal boards.
 *
 *   node server/scripts/scan-nfl-draft-boards.js
 *   node server/scripts/scan-nfl-draft-boards.js --no-apply
 */
const fs = require('fs');
const path = require('path');
const { refreshDraftBoards, earlyDraftProjection } = require('../lib/nfl-draft-boards');

const ROOT = path.join(__dirname, '..', 'data');
const FILES = [
  path.join(ROOT, 'portal', 'gvps-universe.json'),
  path.join(ROOT, 'portal', 'winter-2027-targets.json'),
  path.join(ROOT, 'recruiting', 'portal-call-profiles.json'),
];

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, data) {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

function splitRows(rows) {
  const kept = [];
  const dropped = [];
  for (const row of rows || []) {
    const hit = earlyDraftProjection(row);
    if (hit) dropped.push({ row, hit });
    else kept.push(row);
  }
  return { kept, dropped };
}

function applyFile(file) {
  if (!fs.existsSync(file)) return [];
  const data = readJson(file);
  const dropped = [];
  const huntCaps = {};
  if (data.hunt && typeof data.hunt === 'object') {
    for (const room of Object.keys(data.hunt)) {
      huntCaps[room] = Math.min(5, (data.hunt[room] || []).length);
    }
  }
  const buckets = ['hunt', 'next', 'watch', 'belowFcs'];
  for (const bucket of buckets) {
    const rooms = data[bucket];
    if (!rooms || typeof rooms !== 'object' || Array.isArray(rooms)) continue;
    for (const room of Object.keys(rooms)) {
      const split = splitRows(rooms[room]);
      rooms[room] = split.kept;
      for (const item of split.dropped) {
        dropped.push({ file, bucket, room, name: item.row.name, reason: item.hit.reason });
      }
    }
  }
  if (data.rooms && typeof data.rooms === 'object' && !Array.isArray(data.rooms)) {
    for (const room of Object.keys(data.rooms)) {
      if (!Array.isArray(data.rooms[room])) continue;
      const split = splitRows(data.rooms[room]);
      data.rooms[room] = split.kept;
      for (const item of split.dropped) {
        dropped.push({ file, bucket: 'rooms', room, name: item.row.name, reason: item.hit.reason });
      }
    }
  }
  if (Array.isArray(data.targets)) {
    const split = splitRows(data.targets);
    data.targets = split.kept;
    data.targetCount = split.kept.length;
    for (const item of split.dropped) {
      dropped.push({ file, bucket: 'targets', room: item.row.room || '', name: item.row.name, reason: item.hit.reason });
    }
  }
  if (Array.isArray(data.players)) {
    const split = splitRows(data.players);
    data.players = split.kept;
    if (data.playerCount != null) data.playerCount = split.kept.length;
    for (const item of split.dropped) {
      dropped.push({ file, bucket: 'players', room: item.row.room || '', name: item.row.name, reason: item.hit.reason });
    }
  }
  if (data.hunt && data.next) {
    for (const room of Object.keys(data.hunt)) {
      const hunt = data.hunt[room];
      const next = Array.isArray(data.next[room]) ? data.next[room] : [];
      if (!Array.isArray(hunt)) continue;
      const cap = huntCaps[room] ?? hunt.length;
      while (hunt.length < cap && next.length) {
        let pick = -1;
        let best = -1;
        next.forEach((row, i) => {
          const entered =
            row.announcedPortal === true ||
            String(row.portalStatus || '').toUpperCase() === 'CONFIRMED ENTRY';
          if (entered) return;
          const score = Number(row.gvps ?? row.gvpsScore ?? -1);
          if (pick < 0 || score > best) {
            pick = i;
            best = score;
          }
        });
        if (pick < 0) break;
        const [promoted] = next.splice(pick, 1);
        hunt.push(promoted);
        dropped.push({
          file,
          bucket: 'promoted',
          room,
          name: promoted.name,
          reason: 'moved up from next',
        });
      }
      data.next[room] = next;
    }
  }
  if (dropped.length) writeJson(file, data);
  return dropped;
}

function fillTargetsFromHunt() {
  const { toScanChip } = require('../lib/portal-target-finder');
  const universe = readJson(FILES[0]);
  const targets = readJson(FILES[1]);
  const rooms = targets.rooms || {};
  const added = [];
  for (const [room, hunt] of Object.entries(universe.hunt || {})) {
    if (!Array.isArray(rooms[room])) continue;
    const have = new Set(rooms[room].map((row) => String(row.slug || row.name || '').toLowerCase()));
    for (const row of hunt || []) {
      const key = String(row.slug || row.name || '').toLowerCase();
      if (!key || have.has(key)) continue;
      const chip = toScanChip({ ...row, room, source: row.source || 'gvps' });
      if (!chip) continue;
      rooms[room].push(chip);
      if (Array.isArray(targets.targets)) targets.targets.push(chip);
      have.add(key);
      added.push(`${room} ${chip.name}`);
    }
  }
  if (Array.isArray(targets.targets)) targets.targetCount = targets.targets.length;
  if (!added.length) return;
  writeJson(FILES[1], targets);
  for (const line of added) console.log(`[nfl-draft-boards] targets filled ${line}`);
}

async function main() {
  const apply = !process.argv.includes('--no-apply');
  const doc = await refreshDraftBoards();
  for (const source of doc.sources || []) {
    console.log(`[nfl-draft-boards] ${source.label}: ${source.playerCount} names`);
  }
  const hampton = earlyDraftProjection({ name: 'Ashton Hampton', fromSchool: 'Clemson' });
  console.log(`[nfl-draft-boards] Ashton Hampton: ${hampton ? hampton.reason : 'NOT FLAGGED'}`);
  if (!apply) return;
  const dropped = FILES.flatMap((file) => applyFile(file));
  if (!dropped.length) {
    console.log('[nfl-draft-boards] no saved portal rows matched a clear early pick');
    return;
  }
  const seen = new Set();
  for (const row of dropped) {
    const key = `${path.basename(row.file)}|${row.bucket}|${row.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (row.bucket === 'promoted') {
      console.log(`[nfl-draft-boards] promoted ${row.name} onto ${path.basename(row.file)} hunt/${row.room}`);
      continue;
    }
    console.log(`[nfl-draft-boards] removed ${row.name} from ${path.basename(row.file)} ${row.bucket}${row.room ? `/${row.room}` : ''} — ${row.reason}`);
  }
  fillTargetsFromHunt();
}

main().catch((err) => {
  console.error('[nfl-draft-boards] failed', err && err.stack ? err.stack : err);
  process.exit(1);
});
