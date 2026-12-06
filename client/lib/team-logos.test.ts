import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { opponentLogoUrl, awayLogoUrl, ufLogoUrl } from './team-logos';

describe('opponent logos', () => {
  it('ReliaQuest bowl uses Nebraska, not Florida', () => {
    const neb = 'https://a.espncdn.com/i/teamlogos/ncaa/500/158.png';
    const uf = ufLogoUrl();
    assert.equal(opponentLogoUrl('bowl'), neb);
    assert.equal(awayLogoUrl('bowl', 'Nebraska'), neb);
    assert.equal(opponentLogoUrl('unknown', 'Nebraska Cornhuskers'), neb);
    assert.notEqual(opponentLogoUrl('bowl'), uf);
    assert.notEqual(opponentLogoUrl('unknown', 'Nebraska'), uf);
  });
});
