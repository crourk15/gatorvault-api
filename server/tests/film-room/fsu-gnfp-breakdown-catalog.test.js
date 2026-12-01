'use strict';

const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const { loadLegacyVideoCatalog } = require('../../lib/film-room-legacy');
const { buildFilmRoomCatalog } = require('../../lib/film-room-feed');

const FSU_OFFENSE_ID = '38L6FISu11Y';
const FSU_DEFENSE_ID = '31JDR5JxeAA';

describe('FSU Week 13 GNFP film lands on Film Breakdowns', () => {
  it('manual + cache catalog includes GNFP offense and defense vs FSU', () => {
    const items = loadLegacyVideoCatalog();
    const ids = items.map((row) => row.youtubeId);
    assert.ok(ids.includes(FSU_OFFENSE_ID), 'missing FSU offense GNFP');
    assert.ok(ids.includes(FSU_DEFENSE_ID), 'missing FSU defense GNFP');
    const offense = items.find((row) => row.youtubeId === FSU_OFFENSE_ID);
    const defense = items.find((row) => row.youtubeId === FSU_DEFENSE_ID);
    assert.match(offense.title, /Offense vs\. the Florida State Seminoles/);
    assert.match(defense.title, /Defense vs\. the Florida State Seminoles/);
    assert.equal(offense.source, 'GNFP');
    assert.equal(defense.source, 'GNFP');
    assert.ok(
      !items.some((row) => /gnfp/i.test(row.source || '') && /\b2025\b/.test(row.title || '')),
      'Napier-era 2025 GNFP film reviews must stay off the catalog'
    );
  });

  it('film-room catalog hub lists FSU GNFP under Film Breakdown, ahead of Texas', () => {
    const catalog = buildFilmRoomCatalog();
    const breakdowns = (catalog.items || []).filter((row) => row.filmHub === 'Film Breakdown');
    const offense = breakdowns.find((row) => row.youtubeId === FSU_OFFENSE_ID);
    const defense = breakdowns.find((row) => row.youtubeId === FSU_DEFENSE_ID);
    const texas = breakdowns.find((row) => row.youtubeId === 'ByNf6n_KK1U');
    assert.ok(offense, 'FSU offense missing from Film Breakdown');
    assert.ok(defense, 'FSU defense missing from Film Breakdown');
    const fsuMs = new Date(defense.publishedAt).getTime();
    const texasMs = texas ? new Date(texas.publishedAt).getTime() : 0;
    assert.ok(fsuMs > texasMs, 'FSU GNFP must sort newer than Texas week');
  });

  it('hub seed first-paints the GNFP FSU cuts', () => {
    const seed = require('../../../client/lib/film-room-hub-seed.json');
    const ids = (seed.items || []).map((row) => row.youtubeId);
    assert.ok(ids.includes(FSU_OFFENSE_ID));
    assert.ok(ids.includes(FSU_DEFENSE_ID));
  });
});
