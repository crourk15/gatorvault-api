import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  opponentLogoUrl,
  awayLogoUrl,
  ufLogoUrl,
  nebraskaLogoUrl,
  shouldRewriteBowlOppLogo,
} from './team-logos';

describe('opponent logos', () => {
  it('ReliaQuest bowl uses Nebraska, not Florida', () => {
    const neb = nebraskaLogoUrl();
    const uf = ufLogoUrl();
    assert.equal(opponentLogoUrl('bowl'), neb);
    assert.equal(opponentLogoUrl('BOWL'), neb);
    assert.equal(awayLogoUrl('bowl', 'Nebraska'), neb);
    assert.equal(opponentLogoUrl('unknown', 'Nebraska Cornhuskers'), neb);
    assert.equal(opponentLogoUrl('', 'Huskers'), neb);
    assert.notEqual(opponentLogoUrl('bowl'), uf);
    assert.notEqual(opponentLogoUrl('unknown', 'Nebraska'), uf);
  });

  it('rewrites leftover Florida src in the ReliaQuest opponent slot', () => {
    const uf = ufLogoUrl();
    const neb = nebraskaLogoUrl();
    assert.equal(shouldRewriteBowlOppLogo(uf, 'Nebraska'), true);
    assert.equal(shouldRewriteBowlOppLogo(uf, ''), true);
    assert.equal(shouldRewriteBowlOppLogo(neb, 'Nebraska'), false);
    assert.equal(shouldRewriteBowlOppLogo(ufLogoUrl().replace('57', '52'), 'FSU'), false);
  });
});
