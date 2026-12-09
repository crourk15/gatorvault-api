#!/usr/bin/env node
/**
 * Restamp 2028 FutureCast UF% from live HP + intel.
 *
 *   node server/scripts/restamp-2028-futurecast-intel.js --from=/tmp/hp2028.json
 *
 * Writes:
 *   - hp-heal-floors-2028.json (heal source of truth)
 *   - players.json ufRpmPct + competitors
 *   - 2028-target-board.json ufRpmPct / ufProbability
 *   - futurecast-runtime/high-priority-2028.json
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { sanitizeRpmPct } = require('../lib/uf-probability-utils');

const ROOT = path.resolve(__dirname, '../..');
const FROM = (process.argv.find((a) => a.startsWith('--from=')) || '').slice('--from='.length)
  || '/tmp/hp2028.json';
const STAMP_AT = new Date().toISOString();

/** Thin 90%+ locks with no On3 peers and no UF offer — residual poison, not intel. */
const POISON_LOCKS = new Set(['mikel-morgan', 'reed-fowler']);

function isFloridaName(name) {
  const n = String(name || '');
  return /\bflorida\b|\bgators\b/i.test(n) && !/florida state|south florida|florida atlantic|florida a\s*&?\s*m/i.test(n);
}

function liveComps(player) {
  const rows = Array.isArray(player?.competingSchools) ? player.competingSchools : [];
  const out = [];
  for (const row of rows) {
    const name = String(row?.name || row?.school || '').trim();
    const pct = Number(row?.pct ?? row?.score ?? 0);
    if (!name || !Number.isFinite(pct) || pct < 1) continue;
    if (isFloridaName(name)) continue;
    out.push({ name, pct: Math.round(pct * 10) / 10 });
  }
  return out.sort((a, b) => b.pct - a.pct).slice(0, 4);
}

function isThinPoison(player) {
  const slug = String(player?.slug || '').toLowerCase();
  if (POISON_LOCKS.has(slug)) return true;
  const rpm = sanitizeRpmPct(player?.ufRpmPct);
  if (rpm == null || rpm < 90) return false;
  const comps = liveComps(player);
  const thin =
    player?.ufProbabilityLowConfidence === true ||
    String(player?.ufProbabilityLabel || '').toLowerCase().includes('thin');
  const noOffer = player?.hasUFOffer !== true;
  if (comps.length) return false;
  if (thin && noOffer) return true;
  if (noOffer && rpm >= 94 && Number(player?.processEvidence?.intel90 || 0) < 15) return true;
  return false;
}

function staffLeanPct(player) {
  const rpm = sanitizeRpmPct(player?.ufRpmPct);
  const gv = Number(player?.ufProbability);
  if (!(gv >= 25) || String(player?.ufProbabilityLabel || '').toLowerCase().includes('thin')) {
    return null;
  }
  if (rpm != null && rpm > 8) return null;
  if (liveComps(player).length) return null;
  if (player?.hasUFOffer !== true) return null;
  if (Number(player?.processEvidence?.floridaVisits || 0) < 1) return null;
  return Math.round(gv);
}

function floorFor(player) {
  if (isThinPoison(player)) {
    return { boardRpm: 1, storeRpm: 1, storeComps: [] };
  }
  const lean = staffLeanPct(player);
  const rpm = lean != null ? lean : sanitizeRpmPct(player?.ufRpmPct);
  return {
    boardRpm: rpm != null ? rpm : 1,
    storeRpm: rpm != null ? rpm : 1,
    storeComps: liveComps(player),
  };
}

function competitorRows(comps) {
  return comps.map((c) => ({
    school: c.name,
    name: c.name,
    score: c.pct,
    pct: c.pct,
    source: 'on3_live_hp',
    updatedAt: STAMP_AT,
    trend: 'flat',
  }));
}

function main() {
  const live = JSON.parse(fs.readFileSync(FROM, 'utf8'));
  const playersLive = Array.isArray(live.players) ? live.players : [];
  if (!playersLive.length) throw new Error('no live HP players in ' + FROM);

  const floorsPath = path.join(ROOT, 'server/data/futurecast/hp-heal-floors-2028.json');
  const prev = JSON.parse(fs.readFileSync(floorsPath, 'utf8'));
  const floors = { ...(prev.floors || {}) };
  const changes = [];

  for (const p of playersLive) {
    const slug = String(p.slug || '').toLowerCase();
    if (!slug) continue;
    const next = floorFor(p);
    const before = floors[slug] || null;
    floors[slug] = next;
    const beforeRpm = before?.boardRpm ?? null;
    if (beforeRpm !== next.boardRpm) {
      changes.push({
        slug,
        name: p.name,
        from: beforeRpm,
        to: next.boardRpm,
        on3Lead: p.on3Lead || null,
        poison: isThinPoison(p),
        staffLean: staffLeanPct(p) != null,
      });
    }
  }

  const floorsDoc = {
    version: 1,
    updatedAt: STAMP_AT,
    description:
      '2028 HP heal floors — UF boardRpm from live HP + intel (Dec 2026 restamp). Poison 90%+ thin locks (no offer, no On3 peers) stay at 1.',
    floors,
  };
  fs.writeFileSync(floorsPath, `${JSON.stringify(floorsDoc, null, 2)}\n`);

  const playersPath = path.join(ROOT, 'server/data/recruiting/players.json');
  const playersRaw = JSON.parse(fs.readFileSync(playersPath, 'utf8'));
  const rows = Array.isArray(playersRaw) ? playersRaw : playersRaw.players || [];
  const byLive = new Map(playersLive.map((p) => [String(p.slug || '').toLowerCase(), p]));
  let playerPatches = 0;
  for (const row of rows) {
    const slug = String(row.slug || '').toLowerCase();
    const liveRow = byLive.get(slug);
    if (!liveRow || Number(row.classYear) !== 2028) continue;
    const next = floorFor(liveRow);
    const before = sanitizeRpmPct(row.ufRpmPct);
    row.ufRpmPct = next.boardRpm;
    if (next.storeComps.length) {
      row.competitors = competitorRows(next.storeComps);
    }
    if (staffLeanPct(liveRow) != null && (row.ufProbability == null || Number(row.ufProbability) < 25)) {
      row.ufProbability = next.boardRpm;
    }
    row.rpmHealAt = STAMP_AT;
    row.rpmHealReason = 'restamp_2028_futurecast_intel';
    if (before !== next.boardRpm) playerPatches += 1;
  }
  if (Array.isArray(playersRaw)) {
    fs.writeFileSync(playersPath, `${JSON.stringify(rows, null, 2)}\n`);
  } else {
    playersRaw.players = rows;
    fs.writeFileSync(playersPath, `${JSON.stringify(playersRaw, null, 2)}\n`);
  }

  const boardPath = path.join(ROOT, 'server/data/recruiting/2028-target-board.json');
  const board = JSON.parse(fs.readFileSync(boardPath, 'utf8'));
  let boardPatches = 0;
  for (const t of board.targets || []) {
    const slug = String(t.slug || '').toLowerCase();
    const liveRow = byLive.get(slug);
    if (!liveRow) continue;
    const next = floorFor(liveRow);
    const prevRpm = t.ufRpmPct;
    const prevProb = t.ufProbability;
    t.ufRpmPct = next.boardRpm;
    if (t.ufProbability != null && Number(t.ufProbability) > 0 && Number(t.ufProbability) <= 1) {
      t.ufProbability = next.boardRpm / 100;
    } else if (t.ufProbability != null) {
      t.ufProbability = next.boardRpm;
    }
    if (prevRpm !== t.ufRpmPct || prevProb !== t.ufProbability) boardPatches += 1;
  }
  fs.writeFileSync(boardPath, `${JSON.stringify(board, null, 2)}\n`);

  const hpPath = path.join(ROOT, 'server/data/recruiting/futurecast-runtime/high-priority-2028.json');
  const healedPlayers = playersLive.map((p) => {
    if (!isThinPoison(p) && staffLeanPct(p) == null) return p;
    const next = floorFor(p);
    return {
      ...p,
      ufRpmPct: next.boardRpm,
      ufProbability: isThinPoison(p) ? next.boardRpm : p.ufProbability,
      ufProbabilityLowConfidence: isThinPoison(p) ? true : p.ufProbabilityLowConfidence,
    };
  });
  const hpDoc = {
    ...live,
    updatedAt: STAMP_AT,
    lastUpdated: STAMP_AT,
    players: healedPlayers,
  };
  fs.writeFileSync(hpPath, `${JSON.stringify(hpDoc)}\n`);

  console.log(
    JSON.stringify(
      {
        from: FROM,
        liveUpdatedAt: live.updatedAt,
        floorChanges: changes.length,
        playerPatches,
        boardPatches,
        poison: [...POISON_LOCKS],
        changes,
      },
      null,
      2
    )
  );
}

main();
