/**
 * @file Signing calendar tests — client/lib/recruiting-cycle.ts
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  ACTIVE_RECRUITING_CLASS_YEAR,
  getEarlySigningPeriod,
  getNationalSigningDay,
  getSigningCalendar,
} = require('../../../client/lib/recruiting-cycle.ts');

describe('recruiting cycle signing calendar', () => {
  it('2027 cycle ESP is Dec 2–4, 2026 — NCAA early window, not a hardcoded mid-December', () => {
    const esp = getEarlySigningPeriod(2027);
    assert.equal(esp.dateLabel, 'December 2–4, 2026');
    assert.equal(esp.start.getFullYear(), 2026);
    assert.equal(esp.start.getMonth(), 11);
    assert.equal(esp.start.getDate(), 2);
    assert.equal(esp.end.getDate(), 5);
  });

  it('2026 cycle ESP is Dec 3–5, 2025', () => {
    const esp = getEarlySigningPeriod(2026);
    assert.equal(esp.dateLabel, 'December 3–5, 2025');
    assert.equal(esp.start.getDate(), 3);
    assert.equal(esp.end.getDate(), 6);
  });

  it('2027 ESP is live on December 2, 2026', () => {
    const cal = getSigningCalendar(2027);
    const now = new Date(2026, 11, 2, 7, 25);
    assert.equal(now >= cal.esp.start && now < cal.esp.end, true);
    assert.equal(new Date(2026, 11, 1, 23, 0) >= cal.esp.start, false);
    assert.equal(new Date(2026, 11, 5, 0, 0) < cal.esp.end, false);
  });

  it('2027 cycle NSD is Feb 3, 2027', () => {
    const nsd = getNationalSigningDay(2027);
    assert.equal(nsd.getFullYear(), 2027);
    assert.equal(nsd.getMonth(), 1);
    assert.equal(nsd.getDate(), 3);
  });

  it('active recruiting cycle is 2027', () => {
    assert.equal(ACTIVE_RECRUITING_CLASS_YEAR, 2027);
  });
});
