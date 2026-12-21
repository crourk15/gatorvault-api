const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  isScheduledOfficialVisitText,
  isOfficialVisitMention,
  beatOfficialVisitHasSchedule,
} = require('../../lib/scheduled-official-visit');
const { resolveRecruitingEventType, parseBeatPostForVisitIntel } = require('../../lib/beat-writer-ingest');
const { isVerifiedVisitLogSource } = require('../../lib/visit-intel-utils');
const { recordBeatVisitLog } = require('../../lib/recruiting-dig-deeper-ingest');

const ALDERMAN_FEATURE =
  'The Florida Gators have made a strong impression on 2028 four-star linebacker DJ Alexander. ' +
  'The priority target discusses what could separate UF from the competition, his relationship with the staff ' +
  'and his plans moving forward in his recruitment. Official visits still lie ahead.';

describe('scheduled official visit gate', () => {
  it('does not treat an Alderman feature as a scheduled OV', () => {
    assert.equal(isOfficialVisitMention(ALDERMAN_FEATURE), true);
    assert.equal(isScheduledOfficialVisitText(ALDERMAN_FEATURE), false);
    const eventType = resolveRecruitingEventType(ALDERMAN_FEATURE);
    assert.notEqual(eventType, 'official_visit');
    assert.notEqual(eventType, 'unofficial_visit');
  });

  it('still classifies real OV announcements', () => {
    assert.equal(
      isScheduledOfficialVisitText(
        '2028 WR Easton Royal will take an official visit to Florida from June 11–13.'
      ),
      true
    );
    assert.equal(
      isScheduledOfficialVisitText(
        'Five-star DL Jalen is set to officially visit Florida this weekend, per sources.'
      ),
      true
    );
    assert.equal(
      resolveRecruitingEventType('2027 WR Jaylen Brown is set for an official visit to Florida this weekend.'),
      'official_visit'
    );
  });

  it('does not verify a beat OV log without schedule language', () => {
    assert.equal(
      isVerifiedVisitLogSource('auto:beat-writer', {
        playerSlug: 'dj-alexander',
        identityConfirmed: true,
        visitType: 'official_visit',
        detail: ALDERMAN_FEATURE,
      }),
      false
    );
    assert.equal(
      beatOfficialVisitHasSchedule({
        visitType: 'official_visit',
        source: 'auto:beat-writer',
        detail: ALDERMAN_FEATURE,
      }),
      false
    );
  });

  it('still verifies On3 official visits without beat copy', () => {
    assert.equal(
      isVerifiedVisitLogSource('on3', {
        playerSlug: 'easton-royal',
        visitType: 'official_visit',
        date: '2026-07-10',
      }),
      true
    );
  });

  it('does not parse the Alderman feature into a Florida OV intel row', () => {
    const parsed = parseBeatPostForVisitIntel(
      {
        handle: 'Blake_Alderman',
        writerName: 'Blake Alderman',
        text: ALDERMAN_FEATURE,
        publishedAt: '2026-12-20T19:21:00.000Z',
        url: 'https://www.on3.com/teams/florida-gators/news/what-could-separate-florida-from-the-pack-for-4-star-lb-dj-alexander/',
      },
      { logSkips: false }
    );
    assert.ok(parsed);
    assert.notEqual(parsed.eventType, 'official_visit');
  });

  it('refuses to append an unscheduled beat OV log', async () => {
    const rejected = await recordBeatVisitLog(
      {
        eventType: 'official_visit',
        visitStart: '2026-12-20',
        timestamp: '2026-12-20T19:21:00.000Z',
        identityConfirmed: true,
        detail: ALDERMAN_FEATURE,
      },
      { slug: 'dj-alexander', name: 'DJ Alexander', on3Id: '240834' },
      'auto:beat-writer'
    );
    assert.equal(rejected?.created, false);
    assert.equal(rejected?.reason, 'unscheduled_ov_mention');
  });
});
