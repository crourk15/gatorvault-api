'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  computeGvps,
  schemeFitScoreOf,
  remixGvpsWithSft,
  sftPillar,
} = require('../../lib/portal-gvps');
const { stampChip, loadQueue } = require('../../lib/portal-sft-queue');

test('prose schemeFit does not fill SFT without a numeric score', () => {
  assert.equal(
    schemeFitScoreOf({
      filmWatched: true,
      schemeFit: 'Jackson fits press-man boundary CB.',
    }),
    null
  );
  const pillar = sftPillar({
    filmWatched: true,
    schemeFit: 'Jackson fits press-man boundary CB.',
  });
  assert.equal(pillar.score, null);
});

test('numeric schemeFitScore unlocks SFT when filmWatched', () => {
  const row = computeGvps(
    {
      name: 'Test Corner',
      position: 'CB',
      ht: "6'1\"",
      wt: 185,
      conferenceTier: 'p4',
      stats: { totalTackles: 47, passesDefended: 13, interceptions: 2 },
      filmWatched: true,
      schemeFitScore: 84,
      yearsLeft: 1,
    },
    {
      room: 'CB',
      urn: 88,
      roomTier: 'high',
      roomPool: [{ stats: { totalTackles: 30, passesDefended: 5, interceptions: 1 } }],
    }
  );
  assert.equal(row.pillars.sft.score, 84);
  assert.equal(row.dropped.includes('sft'), false);
  assert.equal(row.confidence, 100);
});

test('remixGvpsWithSft renorms a compact chip that only dropped SFT', () => {
  const next = remixGvpsWithSft(
    {
      slug: 'demo',
      gvps: 80,
      confidence: 80,
      dropped: ['sft'],
      band: 'Strong',
    },
    90
  );
  assert.equal(next.gvps, 82);
  assert.equal(next.confidence, 100);
  assert.deepEqual(next.dropped, []);
  assert.equal(next.schemeFitScore, 90);
  assert.equal(next.filmWatched, true);
});

test('stampChip is a no-op without a numeric film score', () => {
  const chip = { slug: 'x', gvps: 86.1, confidence: 80, dropped: ['sft'] };
  const result = stampChip(chip, null);
  assert.equal(result.changed, false);
  assert.equal(result.chip.gvps, 86.1);
});

test('hunt film queue pins Antione Jackson first while pending college package', () => {
  const queue = loadQueue();
  assert.ok(Array.isArray(queue.targets) && queue.targets.length > 0);
  assert.equal(queue.targets[0].slug, 'antione-jackson');
  assert.equal(queue.targets[0].status, 'confirmed_needs_college_package');
  assert.equal(queue.targets[0].schemeFitScore, null);
  assert.equal(queue.targets[0].filmWatched, false);
});

test('Caleb Hawkins hunt chip carries live SFT after stamp', () => {
  const universe = require('../../data/portal/gvps-universe.json');
  const row = (universe.hunt.RB || []).find((item) => item.slug === 'caleb-hawkins');
  assert.ok(row);
  assert.equal(row.filmWatched, true);
  assert.equal(row.schemeFitScore, 78);
  assert.equal(row.dropped.includes('sft'), false);
  assert.equal(row.confidence, 100);
});
