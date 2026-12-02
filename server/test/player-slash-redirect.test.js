'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');

describe('player profile no-slash Netlify 500', () => {
  it('edge function 308s browser no-slash player URLs to the slash shell', () => {
    const src = fs.readFileSync(
      path.join(ROOT, 'netlify/edge-functions/player-share-bots.js'),
      'utf8'
    );
    assert.match(src, /match\[2\] !== '\/'/);
    assert.match(src, /Response\.redirect\(url\.toString\(\), 308\)/);
    assert.match(src, /BOT_RE\.test\(ua\)/);
  });

  it('visitor / profile hrefs use a trailing slash', () => {
    const src = fs.readFileSync(path.join(ROOT, 'client/lib/vault-route-map.ts'), 'utf8');
    assert.match(src, /`\/vault\/recruiting\/player\/\$\{safe\}\/`/);
    assert.match(src, /`\/vault\/futurecast\/player\/\$\{safe\}\/`/);
    assert.match(src, /`\/vault\/players\/\$\{safe\}\/`/);
    const hub = fs.readFileSync(path.join(ROOT, 'server/lib/recruiting-hub-elite.js'), 'utf8');
    assert.match(hub, /`\/vault\/recruiting\/player\/\$\{encodeURIComponent\(slug\)\}\/`/);
    const fountain = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'server/data/player-profiles/stamps/aamaury-fountain.json'), 'utf8')
    );
    assert.equal(fountain.player.slug, 'aamaury-fountain');
    assert.equal(fountain.player.fullName, 'Aamaury Fountain');
    assert.equal(fountain.player.committedTo, 'Florida');
  });

  it('redirect table does not 301 :slug onto itself (Netlify slash loop)', () => {
    const src = fs.readFileSync(path.join(ROOT, 'client/lib/routes-vault.cjs'), 'utf8');
    assert.doesNotMatch(src, /player\/:slug'\s*,\s*to:\s*'\/vault\/(?:recruiting|futurecast)\/player\/:slug\//);
    assert.doesNotMatch(src, /players\/:slug'\s*,\s*to:\s*'\/vault\/players\/:slug\//);
    const redirects = fs.readFileSync(path.join(ROOT, 'server/_redirects'), 'utf8');
    assert.doesNotMatch(
      redirects,
      /\/vault\/recruiting\/player\/:slug\s+\/vault\/recruiting\/player\/:slug\/\s+301/
    );
    assert.doesNotMatch(
      redirects,
      /\/vault\/futurecast\/player\/:slug\s+\/vault\/futurecast\/player\/:slug\/\s+301/
    );
    assert.doesNotMatch(redirects, /\/vault\/players\/:slug\s+\/vault\/players\/:slug\/\s+301/);
    assert.match(redirects, /\/vault\/recruiting\/player\/\*\s+\/vault\/recruiting\/player\/index\.html\s+200/);
    assert.match(redirects, /\/vault\/futurecast\/player\/\*\s+\/vault\/futurecast\/player\/index\.html\s+200/);
    assert.match(redirects, /\/vault\/players\/\*\s+\/vault\/players\/index\.html\s+200/);
  });
});
