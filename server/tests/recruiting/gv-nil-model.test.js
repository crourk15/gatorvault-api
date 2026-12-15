const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  buildGvRosterEarners,
  buildPositionRooms,
  loadGvNilDesk,
} = require('../../lib/gv-nil-model');
const { buildNilEliteBundle } = require('../../lib/nil-elite');

describe('gv-nil-model', () => {
  it('prices Woods / Vernell / Philo as the $1M-tier top three and keeps Bett under $1M', () => {
    const desk = loadGvNilDesk();
    assert.equal(desk.season.year, 2027);
    assert.equal(desk.pool.football2026M, 36);
    assert.equal(desk.pool.football2027M, 38);
    const earners = buildGvRosterEarners([]);
    assert.equal(earners[0].slug, 'jayden-woods');
    assert.equal(earners[0].nilValuation, '$1.11M');
    assert.equal(earners[0].nilSourceLabel, 'GatorVault 2027');
    assert.equal(earners[1].slug, 'vernell-brown-iii');
    assert.equal(earners[2].slug, 'aaron-philo');
    const baugh = earners.find((p) => p.slug === 'jadan-baugh');
    const singleton = earners.find((p) => p.slug === 'eric-singleton-jr');
    const bett = earners.find((p) => p.slug === 'brendan-bett');
    assert.equal(baugh.nilValuation, '$1M');
    assert.equal(baugh.nilSourceLabel, 'On3 confirmed');
    assert.equal(singleton.nilSourceLabel, 'On3 confirmed');
    assert.equal(bett.nilValuation, '$850K');
    assert.equal(bett.nilSource, 'gv');
  });

  it('splits the 2027 $38M pool into position leftover after keepers', () => {
    const rooms = buildPositionRooms();
    const shareSum = rooms.reduce((sum, r) => sum + r.sharePct, 0);
    assert.equal(shareSum, 100);
    const jack = rooms.find((r) => r.id === 'JACK');
    assert.ok(jack);
    assert.equal(jack.budget, 3_040_000);
    assert.equal(jack.keeping, 1_110_000);
    assert.equal(jack.leftover, 1_930_000);
    assert.equal(jack.keepers[0].slug, 'jayden-woods');
    const ol = rooms.find((r) => r.id === 'OL');
    assert.ok(ol.leftover > 0);
    assert.ok(!ol.keepers.some((p) => p.slug === 'caden-jones'));
  });

  it('drops portal-outs from the fan board', () => {
    const earners = buildGvRosterEarners([
      { slug: 'caden-jones', name: 'Caden Jones', position: 'OL' },
      { slug: 'kendall-guervil', name: 'Kendall Guervil', position: 'DL' },
      { slug: 'jayden-woods', name: 'Jayden Woods', position: 'JACK' },
    ]);
    const slugs = earners.map((p) => p.slug);
    assert.ok(!slugs.includes('caden-jones'));
    assert.ok(!slugs.includes('kendall-guervil'));
    assert.ok(slugs.includes('jayden-woods'));
  });

  it('elite bundle paints 2027 football $38M keep pool and all-sport $57.6M', async () => {
    const b = await buildNilEliteBundle();
    assert.equal(b.season.year, 2027);
    assert.equal(b.money.footballMarketM, 38);
    assert.equal(b.money.footballPriorYearM, 36);
    assert.equal(b.money.schoolMarketM, 57.6);
    assert.equal(b.money.secRank, 5);
    assert.equal(b.money.nationalRank, 10);
    assert.equal(b.hero.poolLabel, '$57.6M');
    assert.equal(b.money.footballMarketLabel, '$38.0M');
    assert.match(b.hero.sub, /2027 keep/i);
    assert.equal(b.rosterEarners[0].slug, 'jayden-woods');
    assert.ok(!b.rosterEarners.some((p) => p.slug === 'caden-jones'));
    assert.ok(b.desk.bullets.some((x) => /2026 season is over/i.test(x.text)));
    assert.ok(Array.isArray(b.positionRooms) && b.positionRooms.length === 10);
    assert.match(b.desk.provider, /GatorVault/);
  });
});
