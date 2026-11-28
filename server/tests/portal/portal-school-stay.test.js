const test = require('node:test');
const assert = require('node:assert/strict');
const {
  apRankForSchool,
  isLockedStay,
  stayTax,
  schoolKey,
} = require('../../lib/portal-school-stay');

test('Wake Forest is AP #8 and Texas State is not Texas', () => {
  assert.equal(apRankForSchool('Wake Forest'), 8);
  assert.equal(apRankForSchool('Wake Forest Demon Deacons'), 8);
  assert.equal(apRankForSchool('UCLA'), 10);
  assert.equal(apRankForSchool('Texas'), 5);
  assert.equal(apRankForSchool('Texas State'), null);
  assert.equal(apRankForSchool('Texas Tech'), 9);
  assert.equal(schoolKey('Wake Forest Demon Deacons'), 'wake forest');
});

test('unannounced AP top-10 starters are locked stay — they do not leave for UF', () => {
  assert.equal(
    isLockedStay({ fromSchool: 'Wake Forest', announcedPortal: false }),
    true
  );
  assert.equal(
    isLockedStay({ school: 'UCLA', announcedPortal: false }),
    true
  );
  assert.equal(
    isLockedStay({ fromSchool: 'Wake Forest', announcedPortal: true }),
    false
  );
  assert.equal(isLockedStay({ fromSchool: 'Northwestern' }), false);
});

test('AP 11-25 get a stay tax, not a lock', () => {
  assert.equal(isLockedStay({ fromSchool: 'Iowa' }), false);
  assert.equal(stayTax({ fromSchool: 'Iowa' }), 14);
  assert.equal(stayTax({ fromSchool: 'Louisville' }), 8);
  assert.equal(stayTax({ fromSchool: 'Wake Forest' }), 24);
  assert.equal(stayTax({ fromSchool: 'Wake Forest', announcedPortal: true }), 0);
  assert.equal(stayTax({ fromSchool: 'Toledo' }), 0);
});
