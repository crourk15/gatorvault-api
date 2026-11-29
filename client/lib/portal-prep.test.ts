import test from 'node:test';
import assert from 'node:assert/strict';
import {
  namelessPortalPrep,
  overlayPortalScanLastGood,
  PORTAL_PREP_SEED,
  PORTAL_SCAN_LAST_GOOD,
  prepHasScanTargets,
} from './portal-prep.ts';

test('first-paint seed has rooms but no player names', () => {
  const nameless = namelessPortalPrep(PORTAL_PREP_SEED);
  assert.ok(nameless.rooms.length >= 3);
  assert.equal(nameless.window.opens, '2027-01-04');
  assert.ok(nameless.mustAdd.includes('OT'));
  for (const room of nameless.rooms) {
    assert.equal(room.alreadySigned.length, 0);
    assert.equal((room.stillRecruiting || []).length, 0);
    assert.equal((room.gapFillers || []).length, 0);
    assert.equal((room.scanTargets || []).length, 0);
  }
  assert.equal(prepHasScanTargets(nameless), false);
});

test('baked last-good names stay off first paint and only overlay on 502', () => {
  const hofer = (PORTAL_SCAN_LAST_GOOD.rooms?.OT || []).some((row) => row.name === 'Matt Hofer');
  assert.equal(hofer, true);
  const firstPaint = namelessPortalPrep(PORTAL_PREP_SEED);
  const names = firstPaint.rooms.flatMap((room) =>
    [...(room.alreadySigned || []), ...(room.scanTargets || [])].map((row) =>
      typeof row === 'string' ? row : row.name
    )
  );
  assert.equal(names.includes('Matt Hofer'), false);
  assert.equal(names.includes('Elijah Hutcheson'), false);

  const fallback = overlayPortalScanLastGood(PORTAL_PREP_SEED);
  assert.equal(prepHasScanTargets(fallback), true);
  const ot = (fallback.rooms.find((room) => room.room === 'OT')?.scanTargets || []).map((row) =>
    typeof row === 'string' ? row : row.name
  );
  assert.equal(ot.includes('Matt Hofer'), true);
});
