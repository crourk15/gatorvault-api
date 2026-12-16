const test = require('node:test');
const assert = require('node:assert/strict');
const {
  apRankForSchool,
  isLockedStay,
  isAnnouncedReturn,
  isFeaturedStarter,
  isPowerFour,
  stayTax,
  schoolKey,
} = require('../../lib/portal-school-stay');

test('final pre-CFP AP poll: Indiana 8, Wake Forest 4, Texas State is not Texas', () => {
  assert.equal(apRankForSchool('Wake Forest'), 4);
  assert.equal(apRankForSchool('Wake Forest Demon Deacons'), 4);
  assert.equal(apRankForSchool('Indiana'), 8);
  assert.equal(apRankForSchool('Indiana Hoosiers'), 8);
  assert.equal(apRankForSchool('UCLA'), 15);
  assert.equal(apRankForSchool('Texas'), 5);
  assert.equal(apRankForSchool('Texas State'), null);
  assert.equal(apRankForSchool('Texas Tech'), 9);
  assert.equal(apRankForSchool('BYU'), 10);
  assert.equal(schoolKey('Wake Forest Demon Deacons'), 'wake forest');
});

test('unannounced AP top-10 starters are locked stay — they do not leave for UF', () => {
  assert.equal(
    isLockedStay({ fromSchool: 'Wake Forest', announcedPortal: false }),
    true
  );
  assert.equal(
    isLockedStay({ school: 'Indiana', announcedPortal: false }),
    true
  );
  assert.equal(
    isLockedStay({ fromSchool: 'Wake Forest', announcedPortal: true }),
    false
  );
  assert.equal(isLockedStay({ fromSchool: 'Northwestern' }), false);
});

test('AP 11-25 backups get a stay tax, not a lock', () => {
  assert.equal(isLockedStay({ fromSchool: 'Iowa' }), false);
  assert.equal(stayTax({ fromSchool: 'Iowa' }), 14);
  assert.equal(stayTax({ fromSchool: 'Houston' }), 8);
  assert.equal(stayTax({ fromSchool: 'Wake Forest' }), 24);
  assert.equal(stayTax({ fromSchool: 'Wake Forest', announcedPortal: true }), 0);
  assert.equal(stayTax({ fromSchool: 'Toledo' }), 0);
});

test('featured starter is snaps/starts or ESPN featured counting stats', () => {
  assert.equal(isFeaturedStarter({ stats: { rushingAttempts: 195, rushingYards: 1021 } }), true);
  assert.equal(isFeaturedStarter({ snaps: 641 }), true);
  assert.equal(isFeaturedStarter({ starts: 10 }), true);
  assert.equal(
    isFeaturedStarter({ stats: { passingAttempts: 192, passingYards: 2007, passingTouchdowns: 19 } }),
    true
  );
  assert.equal(isFeaturedStarter({ stats: { rushingAttempts: 70, rushingYards: 400 } }), false);
  assert.equal(isFeaturedStarter({ stats: { totalTackles: 32, passesDefended: 2 } }), false);
  assert.equal(isFeaturedStarter({ stats: { totalTackles: 72 } }), true);
  assert.equal(isPowerFour({ conferenceTier: 'p4' }), true);
  assert.equal(isPowerFour({ conferenceTier: 'g5' }), false);
});

test('Power 4 true freshman already playing stays put — G5 freshman does not', () => {
  const lsuFr = {
    name: 'Deuce Geralds',
    fromSchool: 'LSU Tigers',
    conference: 'Southeastern Conference',
    conferenceTier: 'p4',
    yearsLeft: 4,
    hasPpg: true,
    stats: { sacks: 6, totalTackles: 37 },
  };
  const lsuFrBench = {
    name: 'LSU Bench FR',
    fromSchool: 'LSU Tigers',
    conferenceTier: 'p4',
    yearsLeft: 4,
    hasPpg: false,
    stats: { totalTackles: 2, sacks: 0 },
  };
  const marshallFr = {
    name: 'Kenyatta Hardge',
    fromSchool: 'Marshall Thundering Herd',
    conference: 'Sun Belt Conference',
    conferenceTier: 'g5',
    yearsLeft: 4,
    hasPpg: true,
  };
  assert.equal(isLockedStay(lsuFr), true);
  assert.equal(isLockedStay({ ...lsuFr, announcedPortal: true }), false);
  assert.equal(isLockedStay(lsuFrBench), false);
  assert.equal(isLockedStay(marshallFr), false);
});

test('AP 11-25 Power 4 featured starters lock — G5/FCS do not (NIL exception)', () => {
  const osuStarter = {
    name: 'Bo Jackson',
    fromSchool: 'Ohio State Buckeyes',
    conference: 'Big Ten',
    conferenceTier: 'p4',
    position: 'RB',
    stats: { rushingAttempts: 195, rushingYards: 1021, rushingTouchdowns: 12 },
  };
  const osuBackup = {
    name: 'OSU Backup',
    fromSchool: 'Ohio State Buckeyes',
    conferenceTier: 'p4',
    position: 'RB',
    stats: { rushingAttempts: 40, rushingYards: 180 },
  };
  const iowaStarter = {
    name: 'Iowa Mike',
    fromSchool: 'Iowa Hawkeyes',
    conference: 'Big Ten',
    conferenceTier: 'p4',
    position: 'LB',
    stats: { totalTackles: 95, tacklesForLoss: 12 },
  };
  const boiseStarter = {
    name: 'Boise Back',
    fromSchool: 'Boise State Broncos',
    conference: 'Mountain West',
    conferenceTier: 'g5',
    position: 'RB',
    stats: { rushingAttempts: 180, rushingYards: 950, rushingTouchdowns: 10 },
  };
  const osuQb = {
    name: 'Julian Sayin',
    fromSchool: 'Ohio State Buckeyes',
    conference: 'Big Ten',
    conferenceTier: 'p4',
    position: 'QB',
    stats: { passingAttempts: 192, passingYards: 2007, passingTouchdowns: 19 },
  };
  assert.equal(isLockedStay(osuStarter), true);
  assert.equal(isLockedStay(osuQb), true);
  assert.equal(isLockedStay(osuBackup), false);
  assert.equal(isLockedStay({ ...osuStarter, announcedPortal: true }), false);
  assert.equal(isLockedStay(iowaStarter), true);
  assert.equal(isLockedStay(boiseStarter), false);
  assert.equal(stayTax(osuStarter), 8);
  assert.equal(stayTax(boiseStarter), 8);
});

test('Indiana All-Big Ten starter locks — playoff P4 is not a Florida portal buy', () => {
  const landino = {
    name: 'Mario Landino',
    slug: 'mario-landino',
    fromSchool: 'Indiana Hoosiers',
    conference: 'Big Ten Conference',
    conferenceTier: 'p4',
    starts: 13,
    stats: { totalTackles: 31, sacks: 5 },
  };
  assert.equal(isFeaturedStarter(landino), true);
  assert.equal(isLockedStay(landino), true);
  assert.equal(isLockedStay({ ...landino, starts: undefined, stats: {} }), true);
  assert.equal(isLockedStay({ ...landino, announcedPortal: true }), false);
  assert.equal(isAnnouncedReturn(landino), false);
});

test('announced return / re-sign locks off the Call until they enter', () => {
  const harris = {
    name: 'Leroy Harris III',
    slug: 'leroy-harris-iii',
    fromSchool: 'Kansas Jayhawks',
    conferenceTier: 'g5',
  };
  assert.equal(isAnnouncedReturn(harris), true);
  assert.equal(isLockedStay(harris), true);
  assert.equal(isLockedStay({ ...harris, announcedPortal: true }), false);
  const flag = { name: 'Some Edge', slug: 'some-edge', announcedReturn: true };
  assert.equal(isAnnouncedReturn(flag), true);
  assert.equal(isLockedStay(flag), true);
  assert.equal(isLockedStay({ name: 'Dylan Hampsten', slug: 'dylan-hampsten' }), false);
  const mayes = {
    name: "D'Angelo Mayes",
    slug: 'dangelo-mayes',
    fromSchool: 'Utah State Aggies',
    conferenceTier: 'g5',
  };
  assert.equal(isAnnouncedReturn(mayes), true);
  assert.equal(isLockedStay(mayes), true);
  assert.equal(isLockedStay({ ...mayes, announcedPortal: true }), false);
  const evans = {
    name: 'JC Evans',
    slug: 'jc-evans',
    fromSchool: 'James Madison Dukes',
    conferenceTier: 'g5',
  };
  assert.equal(isAnnouncedReturn(evans), true);
  assert.equal(isLockedStay(evans), true);
  assert.equal(isLockedStay({ ...evans, announcedPortal: true }), false);
});
