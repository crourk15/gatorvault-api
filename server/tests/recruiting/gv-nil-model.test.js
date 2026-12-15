const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { buildGvRosterEarners, loadGvNilDesk } = require('../../lib/gv-nil-model');
const { buildNilEliteBundle } = require('../../lib/nil-elite');

describe('gv-nil-model', () => {
  it('prices Woods / Vernell / Philo as the $1M-tier top three and keeps Bett under $1M', () => {
    const desk = loadGvNilDesk();
    assert.equal(desk.pool.football2026M, 36);
    assert.equal(desk.pool.football2027M, 38);
    const earners = buildGvRosterEarners([]);
    assert.equal(earners[0].slug, 'jayden-woods');
    assert.equal(earners[0].nilValuation, '$1.15M');
    assert.equal(earners[0].nilSourceLabel, 'GatorVault est.');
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

  it('elite bundle paints GV football $36M and all-sport $57.6M', async () => {
    const b = await buildNilEliteBundle();
    assert.equal(b.money.footballMarketM, 36);
    assert.equal(b.money.schoolMarketM, 57.6);
    assert.equal(b.money.secRank, 5);
    assert.equal(b.money.nationalRank, 10);
    assert.equal(b.hero.poolLabel, '$57.6M');
    assert.equal(b.rosterEarners[0].slug, 'jayden-woods');
    assert.ok(!b.rosterEarners.some((p) => p.slug === 'caden-jones'));
    assert.ok(b.desk.bullets.some((x) => /2027 outlook/i.test(x.text)));
    assert.match(b.desk.provider, /GatorVault/);
  });
});
