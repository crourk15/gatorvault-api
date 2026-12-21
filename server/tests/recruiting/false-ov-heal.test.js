const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  isUnscheduledBeatOfficialVisit,
  looksLikeInventedOvCopy,
} = require('../../lib/false-ov-heal');

describe('false OV heal', () => {
  it('flags beat official visits that only mention OV in a feature', () => {
    assert.equal(
      isUnscheduledBeatOfficialVisit({
        playerSlug: 'dj-alexander',
        source: 'auto:beat-writer',
        visitType: 'official_visit',
        date: '2026-12-20',
        detail:
          'The Florida Gators have made a strong impression on 2028 four-star linebacker DJ Alexander. Official visits still lie ahead.',
      }),
      true
    );
  });

  it('keeps a beat OV that actually schedules Florida', () => {
    assert.equal(
      isUnscheduledBeatOfficialVisit({
        playerSlug: 'easton-royal',
        source: 'auto:beat-writer',
        visitType: 'official_visit',
        date: '2026-06-11',
        detail: '2028 WR Easton Royal will take an official visit to Florida from June 11–13.',
      }),
      false
    );
  });

  it('does not void On3 official visits', () => {
    assert.equal(
      isUnscheduledBeatOfficialVisit({
        playerSlug: 'easton-royal',
        source: 'on3',
        visitType: 'official_visit',
        date: '2026-06-11',
      }),
      false
    );
  });

  it('recognizes template skinny that invented an OV this week', () => {
    assert.equal(
      looksLikeInventedOvCopy(
        '4-star LB Dj Alexander will take an official visit to Florida this week. A busy January.'
      ),
      true
    );
    assert.equal(
      looksLikeInventedOvCopy(
        'Dj Alexander has visited Florida previously this offseason and is scheduled for an official visit this week.'
      ),
      true
    );
  });
});
