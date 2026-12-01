const test = require('node:test');
const assert = require('node:assert/strict');
const {
  computePortalBuyScore,
  conferenceTier,
  frameFitPoints,
  fitsHuntFrame,
  closeFrameFit,
  huntProductionOverride,
  isHuntFrameException,
} = require('../../lib/portal-buy-score');

test('P4 starter snaps score as year-1 starter, not the FCS lane', () => {
  const row = computePortalBuyScore(
    {
      conference: 'SEC',
      snapPct: 0.82,
      starts: 12,
      yearsLeft: 2,
    },
    { roomTier: 'must-add', room: 'OT' }
  );
  assert.equal(row.conferenceTier, 'p4');
  assert.equal(row.productionPath, 'p4-starter');
  assert.equal(row.pts.year1Starter, 25);
  assert.equal(row.pts.nonPowerProduction, 0);
  assert.equal(row.pts.depthBody, 0);
  assert.ok(row.buyScore >= 32 + 25);
});

test('FCS high production with a good PFF grade scores real buy points', () => {
  const row = computePortalBuyScore(
    {
      conferenceTier: 'fcs',
      snapPct: 0.88,
      starts: 11,
      pffGrade: 86,
      yearsLeft: 2,
    },
    { roomTier: 'must-add', room: 'OT' }
  );
  assert.equal(row.conferenceTier, 'fcs');
  assert.equal(row.productionPath, 'fcs-g5-pff');
  assert.equal(row.pts.year1Starter, 0);
  assert.equal(row.pts.nonPowerProduction, 20);
  assert.equal(row.pts.pffQuality, 9);
  assert.equal(row.pts.depthBody, 0);
  assert.ok(row.buyScore >= 32 + 20 + 9);
});

test('G5 high production with PFF 80+ also gets the non-power lane', () => {
  const row = computePortalBuyScore(
    {
      conference: 'Sun Belt',
      starts: 12,
      pffGrade: 81,
      yearsLeft: 2,
    },
    { roomTier: 'high', room: 'S' }
  );
  assert.equal(row.conferenceTier, 'g5');
  assert.equal(row.pts.nonPowerProduction, 20);
  assert.equal(row.pts.depthBody, 0);
});

test('FCS high production without a PFF grade does not get buy points', () => {
  const row = computePortalBuyScore(
    {
      conferenceTier: 'fcs',
      snapPct: 0.9,
      starts: 12,
      yearsLeft: 2,
    },
    { roomTier: 'must-add', room: 'OT' }
  );
  assert.equal(row.pts.nonPowerProduction, 0);
  assert.equal(row.productionPath, 'none');
  assert.ok(row.pts.depthBody > 0);
});

test('good PFF without high production does not get the FCS lane', () => {
  const row = computePortalBuyScore(
    {
      conferenceTier: 'fcs',
      snapPct: 0.22,
      starts: 2,
      pffGrade: 88,
      yearsLeft: 2,
    },
    { roomTier: 'must-add', room: 'CB' }
  );
  assert.equal(row.highProduction, false);
  assert.equal(row.pts.nonPowerProduction, 0);
});

test('PFF 75+ on production scores quality points, not just a gate', () => {
  const row = computePortalBuyScore(
    {
      conferenceTier: 'fcs',
      snaps: 500,
      pffGrade: 76,
    },
    { roomTier: 'high', room: 'CB' }
  );
  assert.equal(row.pts.nonPowerProduction, 20);
  assert.equal(row.pts.pffQuality, 3);
});

test('production high flag without snaps or starts is not a buy', () => {
  const row = computePortalBuyScore(
    {
      conferenceTier: 'fcs',
      production: 'high',
      pffGrade: 90,
    },
    { roomTier: 'must-add', room: 'OT' }
  );
  assert.equal(row.highProduction, false);
  assert.equal(row.pts.nonPowerProduction, 0);
  assert.equal(row.pts.pffQuality, 0);
});

test('PFF without production still scores zero', () => {
  const row = computePortalBuyScore(
    {
      conferenceTier: 'fcs',
      snapPct: 0.2,
      pffGrade: 92,
    },
    { roomTier: 'must-add', room: 'S' }
  );
  assert.equal(row.pts.nonPowerProduction, 0);
  assert.equal(row.pts.pffQuality, 0);
});

test('same snaps, better PFF outranks — production and grade both move the board', () => {
  const high = computePortalBuyScore(
    { conference: 'MAC', snaps: 700, pffGrade: 91, yearsLeft: 2, ht: '6\'6"', wt: 315 },
    { roomTier: 'must-add', room: 'OT' }
  );
  const mid = computePortalBuyScore(
    { conference: 'MAC', snaps: 700, pffGrade: 76, yearsLeft: 2, ht: '6\'6"', wt: 315 },
    { roomTier: 'must-add', room: 'OT' }
  );
  assert.equal(high.pts.nonPowerProduction, mid.pts.nonPowerProduction);
  assert.equal(high.pts.pffQuality, 12);
  assert.equal(mid.pts.pffQuality, 3);
  assert.ok(high.buyScore > mid.buyScore);
});

test('raw P4 snap counts score as starter volume without a PFF grade', () => {
  const row = computePortalBuyScore(
    {
      conference: 'Big Ten',
      snaps: 641,
      ht: '6\'6"',
      wt: 320,
    },
    { roomTier: 'must-add', room: 'OT' }
  );
  assert.equal(row.productionPath, 'p4-starter');
  assert.equal(row.pts.year1Starter, 25);
  assert.equal(row.pts.pffQuality, 0);
});

test('when PFF matches, P4 starter volume still outranks G5 volume', () => {
  const p4 = computePortalBuyScore(
    { conference: 'ACC', snaps: 600, pffGrade: 82, yearsLeft: 2, ht: '6\'6"', wt: 315 },
    { roomTier: 'must-add', room: 'OT' }
  );
  const g5 = computePortalBuyScore(
    { conference: 'MAC', snaps: 600, pffGrade: 82, yearsLeft: 2, ht: '6\'6"', wt: 315 },
    { roomTier: 'must-add', room: 'OT' }
  );
  assert.equal(p4.pts.year1Starter, 25);
  assert.equal(g5.pts.nonPowerProduction, 20);
  assert.equal(p4.pts.pffQuality, g5.pts.pffQuality);
  assert.ok(p4.buyScore > g5.buyScore, `P4 ${p4.buyScore} should beat same-grade G5 ${g5.buyScore}`);
});

test('FCS elite PFF can sit next to a P4 starter in the same hole', () => {
  const p4 = computePortalBuyScore(
    { conference: 'ACC', starts: 10, yearsLeft: 2 },
    { roomTier: 'must-add', room: 'OT' }
  );
  const fcs = computePortalBuyScore(
    { conferenceTier: 'fcs', starts: 12, pffGrade: 87, yearsLeft: 2 },
    { roomTier: 'must-add', room: 'OT' }
  );
  const gap = Math.abs(p4.buyScore - fcs.buyScore);
  assert.ok(gap <= 10, `production + PFF should sit in the same buy band, gap was ${gap}`);
});

test('must-add OT still beats a hold-room FCS star', () => {
  const ot = computePortalBuyScore(
    { conference: 'Big Ten', starts: 9, yearsLeft: 2 },
    { roomTier: 'must-add', room: 'OT' }
  );
  const wr = computePortalBuyScore(
    { conferenceTier: 'fcs', starts: 12, pffGrade: 90, yearsLeft: 3 },
    { roomTier: 'stable', room: 'WR' }
  );
  assert.ok(ot.buyScore > wr.buyScore, 'hole weight beats a hold-room dude');
});

test('conferenceTier maps Notre Dame to P4 and CAA-style FCS flags', () => {
  assert.equal(conferenceTier({ school: 'Notre Dame' }), 'p4');
  assert.equal(conferenceTier({ conference: 'SEC' }), 'p4');
  assert.equal(conferenceTier({ conferenceTier: 'fcs' }), 'fcs');
  assert.equal(conferenceTier({ conference: 'MAC' }), 'g5');
});

test('Wake Forest AP #8 stay tax knocks a looking-good QB behind a real buy', () => {
  const wake = computePortalBuyScore(
    {
      conference: 'ACC',
      fromSchool: 'Wake Forest',
      snaps: 616,
      pffGrade: 92,
      yearsLeft: 2,
      ht: '6\'0"',
      wt: 220,
    },
    { roomTier: 'must-add', room: 'QB' }
  );
  const nw = computePortalBuyScore(
    {
      conference: 'Big Ten',
      fromSchool: 'Northwestern',
      snaps: 512,
      pffGrade: 87,
      yearsLeft: 2,
      ht: '6\'4"',
      wt: 220,
    },
    { roomTier: 'must-add', room: 'QB' }
  );
  assert.equal(wake.pts.stayTax, 24);
  assert.equal(nw.pts.stayTax, 0);
  assert.ok(nw.buyScore > wake.buyScore, `NW ${nw.buyScore} should beat Wake stay ${wake.buyScore}`);
});

test('one-year OT starter with frame, snaps, and PFF scores the same years as two years', () => {
  const one = computePortalBuyScore(
    { conference: 'Big Ten', snaps: 700, pffGrade: 82, yearsLeft: 1, ht: '6\'6"', wt: 315 },
    { roomTier: 'must-add', room: 'OT' }
  );
  const two = computePortalBuyScore(
    { conference: 'Big Ten', snaps: 700, pffGrade: 82, yearsLeft: 2, ht: '6\'6"', wt: 315 },
    { roomTier: 'must-add', room: 'OT' }
  );
  assert.equal(one.pts.yearsLeft, 10);
  assert.equal(two.pts.yearsLeft, 10);
  assert.equal(one.buyScore, two.buyScore);
});

test('one-year OT without PFF or hunt frame does not get the full years bump', () => {
  const noGrade = computePortalBuyScore(
    { conference: 'Big Ten', snaps: 700, yearsLeft: 1, ht: '6\'6"', wt: 315 },
    { roomTier: 'must-add', room: 'OT' }
  );
  const small = computePortalBuyScore(
    { conference: 'Big Ten', snaps: 700, pffGrade: 82, yearsLeft: 1, ht: '6\'2"', wt: 280 },
    { roomTier: 'must-add', room: 'OT' }
  );
  assert.equal(noGrade.pts.yearsLeft, 4);
  assert.equal(small.pts.yearsLeft, 4);
});

test('hunt frame scores length at OT and two-gap mass at IDL', () => {
  assert.equal(frameFitPoints({ ht: '6\'6"', wt: 320 }, 'OT'), 8);
  assert.equal(frameFitPoints({ ht: '6\'5"', wt: 288 }, 'OT'), 4);
  assert.equal(frameFitPoints({ ht: '6\'3"', wt: 255 }, 'IDL'), 0);
  assert.equal(frameFitPoints({ ht: '6\'1"', wt: 304 }, 'IDL'), 8);
  assert.equal(frameFitPoints({ ht: '6\'2"', wt: 195 }, 'CB'), 8);
  assert.equal(frameFitPoints({ ht: '6\'4"', wt: 218 }, 'QB'), 8);
  assert.equal(frameFitPoints({ ht: '5\'10"', wt: 210 }, 'QB'), 0);
});

test('Must add and High rooms require hunt frame; Hold rooms do not', () => {
  const smallS = { ht: '5\'10"', wt: 190 };
  const massIdl = { ht: '6\'1"', wt: 304 };
  assert.equal(fitsHuntFrame(smallS, 'S', 'must-add'), false);
  assert.equal(fitsHuntFrame(smallS, 'S', 'watch'), true);
  assert.equal(fitsHuntFrame(massIdl, 'IDL', 'high'), true);
  assert.equal(fitsHuntFrame({ ht: '6\'3"', wt: 255 }, 'IDL', 'high'), false);
});

test('one-inch P4 starter can fit Must add; FCS and two-inch misses stay off', () => {
  const harris = {
    ht: '5\'11"',
    wt: 205,
    conference: 'ACC',
    starts: 12,
    depthRank: 1,
  };
  const bejarano = { ht: '5\'10"', wt: 190, conferenceTier: 'fcs', starts: 12, pffGrade: 87.8 };
  const twoInch = { ht: '5\'10"', wt: 205, conference: 'ACC', starts: 12 };
  const light = { ht: '5\'11"', wt: 190, conference: 'ACC', starts: 12 };
  const g5NoPff = { ht: '5\'11"', wt: 205, conference: 'Sun Belt', starts: 12 };
  assert.equal(frameFitPoints(harris, 'S'), 0);
  assert.equal(closeFrameFit(harris, 'S'), true);
  assert.equal(huntProductionOverride(harris), true);
  assert.equal(fitsHuntFrame(harris, 'S', 'must-add'), true);
  assert.equal(isHuntFrameException(harris, 'S', 'must-add'), true);
  assert.equal(fitsHuntFrame(bejarano, 'S', 'must-add'), false);
  assert.equal(fitsHuntFrame(twoInch, 'S', 'must-add'), false);
  assert.equal(fitsHuntFrame(light, 'S', 'must-add'), false);
  assert.equal(fitsHuntFrame(g5NoPff, 'S', 'must-add'), false);
});
