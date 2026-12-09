/**
 * Dec 2026 2028 FutureCast intel restamp.
 * Run: node --import tsx --test server/test/futurecast-2028-intel-floors.test.js
 */
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const floors = require('../data/futurecast/hp-heal-floors-2028.json').floors;
const players = require('../data/recruiting/players.json');
const {
  healHighPriorityRpmPoisonRow,
  mergeHealBoardTruth,
  __testPrimeHealTruth,
} = require('../api/futurecast/response-cache.ts');
const { resolveOn3LeadStamp, withOn3LeadStamp } = require('../lib/on3-lead-stamp');

function bySlug(slug) {
  return (Array.isArray(players) ? players : []).find((p) => p.slug === slug);
}

function miamiPct(player) {
  return (player?.competitors || []).find((c) => /miami/i.test(c.school || c.name));
}

describe('2028 intel restamp floors', () => {
  it('drops Anthony Howard Jr. from stale UF 63 to Miami-led 8', () => {
    const p = bySlug('anthony-howard-jr');
    assert.ok(p);
    assert.equal(Number(p.ufRpmPct), 8);
    assert.equal(floors['anthony-howard-jr'].boardRpm, 8);
    const miami = miamiPct(p);
    assert.ok(miami);
    assert.ok(Number(miami.pct) >= 12, `miami ${miami.pct}`);
  });

  it('does not let durable Howard 63 beat the Miami-led floor', () => {
    const merged = mergeHealBoardTruth(
      {
        storeRpm: 63,
        boardRpm: 63,
        storeComps: [
          { name: 'Miami', pct: 19.7 },
          { name: 'Florida State', pct: 9.2 },
        ],
      },
      floors['anthony-howard-jr']
    );
    assert.ok(merged);
    assert.equal(merged.boardRpm, 8);
    assert.equal(merged.storeRpm, 8);
  });

  it('heals a live Howard 63 HP row down to Miami', () => {
    __testPrimeHealTruth('anthony-howard-jr', {
      storeRpm: 63,
      boardRpm: 63,
      storeComps: [{ name: 'Miami', pct: 19.7 }],
    });
    try {
      const healed = withOn3LeadStamp(
        healHighPriorityRpmPoisonRow({
          slug: 'anthony-howard-jr',
          name: 'Anthony Howard Jr',
          ufRpmPct: 63,
          competingSchools: [{ name: 'Miami', pct: 19.7 }],
        })
      );
      assert.equal(healed.on3Lead || resolveOn3LeadStamp(healed), 'Miami');
      assert.ok(Number(healed.ufRpmPct) <= 12, healed.ufRpmPct);
    } finally {
      __testPrimeHealTruth('anthony-howard-jr', null);
    }
  });

  it('stamps Jayden Bell Florida 24', () => {
    const p = bySlug('jayden-bell');
    assert.equal(Number(p.ufRpmPct), 24);
    assert.equal(floors['jayden-bell'].boardRpm, 24);
  });

  it('stamps Andre Alexander Florida 31', () => {
    const p = bySlug('andre-alexander');
    assert.equal(Number(p.ufRpmPct), 31);
    assert.equal(floors['andre-alexander'].boardRpm, 31);
  });

  it('stamps Cooper Martenson Georgia Tech-led 12', () => {
    const p = bySlug('cooper-martenson');
    assert.equal(Number(p.ufRpmPct), 12);
    assert.equal(floors['cooper-martenson'].boardRpm, 12);
    const gt = (p.competitors || []).find((c) => /georgia tech/i.test(c.school || c.name));
    assert.ok(gt);
    assert.ok(Number(gt.pct) >= 30, `gt ${gt.pct}`);
  });

  it('stamps Bryce Willingham Georgia Tech-led 10', () => {
    const p = bySlug('bryce-willingham');
    assert.equal(Number(p.ufRpmPct), 10);
    assert.equal(floors['bryce-willingham'].boardRpm, 10);
  });

  it('keeps Ghioto Miami-led with a small UF share', () => {
    const p = bySlug('asher-ghioto');
    assert.equal(Number(p.ufRpmPct), 4);
    assert.equal(floors['asher-ghioto'].boardRpm, 4);
    const miami = miamiPct(p);
    assert.ok(miami);
    assert.ok(Number(miami.pct) >= 70, `miami ${miami.pct}`);
  });

  it('uses Josiah Taylor staff lean 72 when On3 is a crumb', () => {
    const p = bySlug('josiah-taylor');
    assert.equal(Number(p.ufRpmPct), 72);
    assert.equal(Number(p.ufProbability), 72);
    assert.equal(floors['josiah-taylor'].boardRpm, 72);
  });

  it('heals Reed Fowler 99 poison down to 1', () => {
    assert.equal(floors['reed-fowler'].boardRpm, 1);
    const healed = healHighPriorityRpmPoisonRow({
      slug: 'reed-fowler',
      ufRpmPct: 99,
      ufProbability: 69,
      competingSchools: [],
    });
    assert.ok(Number(healed.ufRpmPct) <= 5, healed.ufRpmPct);
  });

  it('heals Mikel Morgan 94 thin lock down to 1', () => {
    assert.equal(floors['mikel-morgan'].boardRpm, 1);
    const healed = healHighPriorityRpmPoisonRow({
      slug: 'mikel-morgan',
      ufRpmPct: 94,
      ufProbability: 94,
      competingSchools: [],
    });
    assert.ok(Number(healed.ufRpmPct) <= 5, healed.ufRpmPct);
  });

  it('still restores Antonio 94 over a hollow Miami leftover', () => {
    const merged = mergeHealBoardTruth(
      { storeRpm: 1, boardRpm: 1, storeComps: [{ name: 'Miami', pct: 13 }] },
      floors['antonio-thomas-jr']
    );
    assert.ok(Number(merged.boardRpm) >= 90, merged.boardRpm);
  });
});
