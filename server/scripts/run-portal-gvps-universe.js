#!/usr/bin/env node
/**
 * Scan every ESPN college-football roster (Power 4 through D3) and score
 * GVPS by Florida portal room.
 *
 *   node server/scripts/run-portal-gvps-universe.js
 *   node server/scripts/run-portal-gvps-universe.js --maxTeams=8
 *   node server/scripts/run-portal-gvps-universe.js --skip-stats
 */
const { loadUniverse } = require('../lib/portal-universe-espn');
const { scoreUniverse, writeUniverseReport, OUT_FILE } = require('../lib/portal-gvps-scan');

function arg(name, fallback = null) {
  const hit = process.argv.find((a) => a.startsWith(`${name}=`));
  if (!hit) return fallback;
  return hit.slice(name.length + 1);
}

async function main() {
  try {
    const { refreshDraftBoards } = require('../lib/nfl-draft-boards');
    const boards = await refreshDraftBoards();
    const counts = (boards.sources || []).map((row) => `${row.id}=${row.playerCount}`).join(' ');
    console.log(`[gvps-universe] draft boards ${counts}`);
  } catch (err) {
    console.warn('[gvps-universe] draft board refresh failed; using last snapshot', err && err.message);
  }
  const maxTeams = Number(arg('--maxTeams', '0')) || 0;
  const includeStats = !process.argv.includes('--skip-stats');
  const concurrency = Number(arg('--concurrency', '8')) || 8;
  console.log(
    `[gvps-universe] ESPN scan maxTeams=${maxTeams || 'all'} stats=${includeStats} concurrency=${concurrency}`
  );
  const universe = await loadUniverse({
    maxTeams,
    includeStats,
    concurrency,
    onProgress: (row) => {
      if (row.league) {
        if (row.done) {
          console.log(`[gvps-universe] league ${row.table} players=${row.players} pages=${row.totalPages}`);
        } else if (row.page && row.page % 20 === 0) {
          console.log(`[gvps-universe] league ${row.table} page ${row.page}/${row.totalPages}`);
        }
        return;
      }
      console.log(
        `[gvps-universe] ${row.done}/${row.total} ${row.team} roster=${row.players}`
      );
    },
  });
  console.log(
    `[gvps-universe] teams=${universe.teamCount} fbs=${universe.fbs} fcs=${universe.fcs} d2d3=${universe.d2d3} withStats=${universe.teamsWithStats} statsPlayers=${universe.statsPlayers} players=${universe.playerCount}`
  );
  const report = scoreUniverse(universe);
  const dest = writeUniverseReport(report);
  const oldOt = new Set(['matt hofer', 'moshood giwa', 'william boone', 'ethan hubbard', 'chris manuel', 'nikolas prongos']);
  const ot = (report.hunt && report.hunt.OT) || [];
  const newOt = ot.filter((row) => !oldOt.has(String(row.name || '').toLowerCase()));
  console.log(`[gvps-universe] wrote ${dest}`);
  console.log(`[gvps-universe] OT hunt: ${ot.map((row) => `${row.name} ${row.gvps}${row.incomplete ? ' INCOMPLETE' : ''}`).join(' | ') || '(none)'}`);
  console.log(`[gvps-universe] OT names not in the old six: ${newOt.map((row) => row.name).join(', ') || '(none yet — OL PPG is PFF-only)'}`);
  for (const room of ['S', 'QB', 'CB', 'IOL', 'EDGE', 'IDL', 'WR', 'RB', 'TE', 'LB']) {
    const rows = (report.hunt && report.hunt[room]) || [];
    const next = (report.next && report.next[room]) || [];
    console.log(`[gvps-universe] ${room} hunt: ${rows.map((r) => `${r.name} ${r.gvps}`).join(' | ') || '(none)'}`);
    if (next.length) {
      console.log(`[gvps-universe] ${room} next: ${next.map((r) => `${r.name} ${r.gvps} yl=${r.yearsLeft}`).join(' | ')}`);
    }
  }
  try {
    const stamped = require('../lib/portal-target-sweep').stampBundleFromGvps();
    console.log(`[gvps-universe] stamped portal bundle rooms=${Object.keys(stamped.rooms || {}).length} targets=${stamped.targetCount}`);
  } catch (err) {
    console.warn('[gvps-universe] bundle stamp failed', err && err.message);
  }
}

main().catch((err) => {
  console.error('[gvps-universe] failed', err && err.stack ? err.stack : err);
  process.exit(1);
});
