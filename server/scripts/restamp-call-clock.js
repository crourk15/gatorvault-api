#!/usr/bin/env node
/**
 * Stamp Call leftover years from call-clock.json onto the GVPS board
 * and portal call profiles. Overlay wins so ESPN SO cannot fat a R-So.
 *
 *   node server/scripts/restamp-call-clock.js
 */
const fs = require('fs');
const path = require('path');
const { restampStayLocksOnReport, OUT_FILE } = require('../lib/portal-gvps-scan');
const clock = require('../data/portal/call-clock.json');

const PROFILES = path.join(__dirname, '../data/recruiting/portal-call-profiles.json');
const YEAR_WORDS = ['zero', 'one', 'two', 'three', 'four'];

function yearsPhrase(n, capitalized) {
  if (n === 0) return capitalized ? 'No leftover years' : 'no leftover years';
  const word = YEAR_WORDS[n] || String(n);
  const body = n === 1 ? `${word} year left` : `${word} years left`;
  if (!capitalized) return body;
  return body.charAt(0).toUpperCase() + body.slice(1);
}

function patchCopy(text, yearsLeft) {
  if (text == null || yearsLeft == null) return text;
  return String(text).replace(/\b(zero|one|two|three|four|\d+)\s+years?\s+left\b/gi, (match) =>
    yearsPhrase(yearsLeft, /^[A-Z]/.test(match))
  );
}

function main() {
  const universe = require(OUT_FILE);
  const stamped = restampStayLocksOnReport(universe);
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(stamped, null, 2)}\n`);

  const huntChanges = [];
  for (const [room, rows] of Object.entries(stamped.hunt || {})) {
    (rows || []).forEach((row, i) => {
      const before = ((universe.hunt || {})[room] || []).find((chip) => chip.slug === row.slug);
      huntChanges.push({
        room,
        rank: i + 1,
        slug: row.slug,
        name: row.name,
        before: before ? before.yearsLeft : null,
        after: row.yearsLeft,
        gvps: row.gvps,
        huntEligible: row.huntEligible,
      });
    });
  }
  const dropped = [];
  for (const [room, rows] of Object.entries(universe.hunt || {})) {
    const after = new Set((stamped.hunt[room] || []).map((row) => row.slug));
    for (const row of rows || []) {
      if (!after.has(row.slug)) {
        dropped.push({
          room,
          slug: row.slug,
          name: row.name,
          yearsLeft: clock.players[row.slug] ? clock.players[row.slug].yearsLeft : null,
        });
      }
    }
  }

  const profiles = require(PROFILES);
  let profileHits = 0;
  for (const player of profiles.players || []) {
    const row = clock.players[player.slug];
    if (!row || row.yearsLeft == null) continue;
    const chip = Object.values(stamped.hunt || {})
      .flat()
      .find((hit) => hit.slug === player.slug);
    player.yearsLeft = row.yearsLeft;
    player.skinny = patchCopy(player.skinny, row.yearsLeft);
    player.profileNote = patchCopy(player.profileNote, row.yearsLeft);
    if (chip && chip.gvps != null) {
      player.gvpsScore = chip.gvps;
      player.gvpsBand = chip.band;
    }
    profileHits += 1;
  }
  profiles.generatedAt = new Date().toISOString();
  fs.writeFileSync(PROFILES, `${JSON.stringify(profiles, null, 2)}\n`);

  console.log(JSON.stringify({ ok: true, profileHits, dropped, hunt: huntChanges }, null, 2));
}

main();
