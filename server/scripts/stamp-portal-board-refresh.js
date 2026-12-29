#!/usr/bin/env node
/**
 * Desk stamp: Hofer stay, Thurman draft, Kerr/Cunningham/Keith/White/Wafle
 * ENTERING, plus Florida roster outs. Does not jump GVPS.
 */
'use strict';

const fs = require('fs');
const wire = require('../lib/portal-transfer-wire');
const scan = require('../lib/portal-gvps-scan');

const EVENTS = [
  {
    id: 'matt-hofer-return',
    kind: 'return',
    name: 'Matt Hofer',
    slug: 'matt-hofer',
    position: 'OT',
    listedPosition: 'OT',
    room: 'OT',
    school: 'Toledo',
    reporter: 'The Blade',
    text: 'NEWS: Toledo OT Matt Hofer is set to return for the 2027 season',
    source: 'theblade',
    handle: 'TransferPortal',
    sourceUrl: 'https://www.toledoblade.com/sports/ut/2026/12/23/toledo-offensive-lineman-matt-hofer/stories/20261223019',
    announcedAt: '2026-12-17',
    note: 'The Blade Dec 17/23: Jacobs confirmed Hofer announced his return. Wuerffel Trophy. Off the OT Call. Giwa takes #1. Do not jump GVPS.',
  },
  {
    id: 'jelani-thurman-draft',
    kind: 'draft',
    name: 'Jelani Thurman',
    slug: 'jelani-thurman',
    position: 'TE',
    listedPosition: 'TE',
    room: 'TE',
    school: 'North Carolina',
    reporter: 'On3',
    text: 'NEWS: North Carolina TE Jelani Thurman has declared for the 2027 NFL Draft',
    source: 'on3',
    handle: 'On3',
    sourceUrl: 'https://www.on3.com/teams/north-carolina-tar-heels/news/unc-tight-end-jelani-thurman-declares-for-2027-nfl-draft/',
    announcedAt: '2026-12-22',
    declaredDraft: true,
    note: 'On3 / Instagram Dec 22. Mackey finalist. 51-610-8. Off the TE five. Not a portal buy. Weighing the draft is not a declare — this one is official.',
  },
  {
    id: 'davien-kerr-enter',
    kind: 'enter',
    name: 'Davien Kerr',
    slug: 'davien-kerr',
    position: 'CB',
    listedPosition: 'DB',
    room: 'CB',
    school: 'Syracuse',
    reporter: '247Sports',
    text: 'NEWS: Syracuse DB Davien Kerr plans to enter the NCAA transfer portal',
    source: '247sports',
    handle: '247SportsPortal',
    sourceUrl: 'https://insidetheloudhouse.com/syracuse-football-s-secondary-takes-a-hit-as-all-acc-defensive-back-plans-to-transfer',
    announcedAt: '2026-12-24T15:28:00.000Z',
    note: '247Sports Dec 24. Already CB Call #1 (GVPS 92.1 Elite, leftover 2, 6-1 190). Stamp ENTERING, do not jump. All-ACC 3rd. 56 tackles, 4 INT, 6 PBU. Fan incoming stays empty.',
  },
  {
    id: 'asher-cunningham-enter',
    kind: 'enter',
    name: 'Asher Cunningham',
    slug: 'asher-cunningham',
    position: 'LB',
    listedPosition: 'LB',
    room: 'LB',
    school: 'Utah State',
    reporter: 'A to Z Sports',
    text: 'NEWS: Utah State LB Asher Cunningham plans to enter the NCAA transfer portal',
    source: 'atozsports',
    handle: 'TransferPortal',
    sourceUrl: 'https://atozsports.com/cfb-roster-builder/teams/utah-state/transactions/',
    announcedAt: '2026-12-19T12:00:00.000Z',
    note: 'Utah State tracker Dec 19. Already LB Watch #2 (GVPS 81.2 Strong, leftover 1, 6-2 240). Stamp ENTERING, do not jump Seelmann 85.3. Fan incoming stays empty.',
  },
  {
    id: 'cade-keith-enter',
    kind: 'enter',
    name: 'Cade Keith',
    slug: 'cade-keith',
    position: 'TE',
    listedPosition: 'TE',
    room: 'TE',
    school: 'New Mexico',
    reporter: 'Hayes Fawcett',
    text: 'NEWS: New Mexico TE Cade Keith plans to enter the NCAA transfer portal',
    source: 'on3',
    handle: 'Hayesfawcett3',
    sourceUrl: 'https://www.rotowire.com/cfootball/headlines/cade-keith-news-hitting-transfer-portal-243509',
    announcedAt: '2026-12-26T16:00:00.000Z',
    note: 'Hayes / RotoWire Dec 26. Already TE five (GVPS 76.1, leftover 2, 6-5 245). Stamp ENTERING after Thurman draft drop. First-team All-MW. 41-523-6. Fan incoming stays empty.',
  },
  {
    id: 'jahiem-white-enter',
    kind: 'enter',
    name: 'Jahiem White',
    slug: 'jahiem-white',
    position: 'RB',
    listedPosition: 'RB',
    room: 'RB',
    school: 'North Texas',
    reporter: 'PeteNakos',
    text: 'NEWS: North Texas RB Jahiem White plans to enter the NCAA transfer portal',
    source: 'on3',
    handle: 'PeteNakos',
    sourceUrl: 'https://www.on3.com/news/north-texas-running-back-jahiem-white-plans-to-enter-ncaa-transfer-portal/',
    announcedAt: '2026-12-28T16:38:00.000Z',
    note: 'Nakos / ESPN Olson Dec 28. Already RB Hold (GVPS 77.3 Quality, leftover 1, 5-7 190). Stamp ENTERING. RB is Hold — do not promote to Call. Weighing the draft is not a declare. 1,605 rush / 17 TD. Fan incoming stays empty.',
  },
  {
    id: 'luke-wafle-enter',
    kind: 'enter',
    name: 'Luke Wafle',
    slug: 'luke-wafle',
    position: 'EDGE',
    listedPosition: 'DE',
    room: 'EDGE',
    school: 'USC',
    reporter: 'PeteNakos',
    text: 'BREAKING: USC EDGE Luke Wafle plans to enter the NCAA transfer portal',
    source: 'on3',
    handle: 'PeteNakos',
    sourceUrl: 'https://www.on3.com/news/usc-edge-luke-wafle-plans-to-enter-ncaa-transfer-portal/',
    announcedAt: '2026-12-28T17:00:00.000Z',
    note: 'Nakos / Thamel Dec 28. True freshman, leftover 4, 6-6 265. 46 tackles, 12.5 TFL, 6 sacks, 2 FF. AP co-Big Ten Freshman of the Year. USC multi-year deal — school can refuse the listing. EDGE is Watch — ENTERING on Watch, not the Call. Do not jump Duhon. Fan incoming stays empty.',
  },
  {
    id: 'fletcher-westphal-florida-out',
    kind: 'florida_out',
    name: 'Fletcher Westphal',
    slug: 'fletcher-westphal',
    position: 'OT',
    listedPosition: 'OT',
    room: 'OT',
    school: 'Florida',
    depth: 'roster',
    ufRoster: true,
    reporter: 'Gainesville Sun',
    text: 'NEWS: Florida OT Fletcher Westphal plans to enter the NCAA transfer portal',
    source: 'gainesvillesun',
    handle: 'TransferPortal',
    sourceUrl: 'https://www.naplesnews.com/story/sports/college/football/2026/12/28/tracking-who-is-coming-going-for-florida-football-via-transfer-portal/93390986007/',
    announcedAt: '2026-12-19T18:00:00.000Z',
    note: 'Brockway tracker. 6-8 309. Four games over three seasons, last played 2024 (hand). Roster depth, not a hole bump. OT already Must add.',
  },
  {
    id: 'tj-abrams-florida-out',
    kind: 'florida_out',
    name: 'TJ Abrams',
    slug: 'tj-abrams',
    position: 'WR',
    listedPosition: 'WR',
    room: 'WR',
    school: 'Florida',
    depth: 'roster',
    ufRoster: true,
    reporter: 'Gainesville Sun',
    text: 'NEWS: Florida WR TJ Abrams plans to enter the NCAA transfer portal',
    source: 'gainesvillesun',
    handle: 'TransferPortal',
    sourceUrl: 'https://www.naplesnews.com/story/sports/college/football/2026/12/28/tracking-who-is-coming-going-for-florida-football-via-transfer-portal/93390986007/',
    announcedAt: '2026-12-12T12:00:00.000Z',
    note: 'Brockway tracker. Z backup on the Week 10 two-deep (12-193-1). Headcount still covers schemeMin. Stamp the out. Do not manufacture a WR Must add — Singleton has not announced.',
  },
  {
    id: 'cj-hester-florida-out',
    kind: 'florida_out',
    name: 'CJ Hester',
    slug: 'cj-hester',
    position: 'S',
    listedPosition: 'S',
    room: 'S',
    school: 'Florida',
    depth: 'roster',
    ufRoster: true,
    reporter: 'Gainesville Sun',
    text: 'NEWS: Florida S CJ Hester plans to enter the NCAA transfer portal',
    source: 'gainesvillesun',
    handle: 'TransferPortal',
    sourceUrl: 'https://www.naplesnews.com/story/sports/college/football/2026/12/28/tracking-who-is-coming-going-for-florida-football-via-transfer-portal/93390986007/',
    announcedAt: '2026-12-12T12:00:00.000Z',
    note: 'True freshman. One special-teams snap. Roster depth, not a Safety hole bump. Coleman re-signed.',
  },
  {
    id: 'cj-bronaugh-florida-out',
    kind: 'florida_out',
    name: 'CJ Bronaugh',
    slug: 'cj-bronaugh',
    position: 'CB',
    listedPosition: 'CB',
    room: 'CB',
    school: 'Florida',
    depth: 'roster',
    ufRoster: true,
    reporter: 'Gainesville Sun',
    text: 'NEWS: Florida CB CJ Bronaugh plans to enter the NCAA transfer portal',
    source: 'gainesvillesun',
    handle: 'TransferPortal',
    sourceUrl: 'https://www.naplesnews.com/story/sports/college/football/2026/12/28/tracking-who-is-coming-going-for-florida-football-via-transfer-portal/93390986007/',
    announcedAt: '2026-12-08T12:00:00.000Z',
    note: 'True freshman. One snap vs FAU. Roster depth, not a hole bump. CB already Must add (Dijon).',
  },
  {
    id: 'kaiden-hall-florida-out',
    kind: 'florida_out',
    name: 'Kaiden Hall',
    slug: 'kaiden-hall',
    position: 'S',
    listedPosition: 'S',
    room: 'S',
    school: 'Florida',
    depth: 'roster',
    ufRoster: true,
    reporter: 'WRUF',
    text: 'NEWS: Florida S Kaiden Hall plans to enter the NCAA transfer portal',
    source: 'wruf',
    handle: 'TransferPortal',
    sourceUrl: 'https://www.wruf.com/headlines/2026/12/07/2026-florida-gators-football-transfer-portal-tracker/',
    announcedAt: '2026-12-07T12:00:00.000Z',
    note: 'True freshman, DNP. Roster depth, not a Safety hole bump.',
  },
  {
    id: 'kendall-guervil-florida-out',
    kind: 'florida_out',
    name: 'Kendall Guervil',
    slug: 'kendall-guervil',
    position: 'IDL',
    listedPosition: 'DL',
    room: 'IDL',
    school: 'Florida',
    depth: 'roster',
    ufRoster: true,
    reporter: 'WRUF',
    text: 'NEWS: Florida DL Kendall Guervil plans to enter the NCAA transfer portal',
    source: 'wruf',
    handle: 'TransferPortal',
    sourceUrl: 'https://www.wruf.com/headlines/2026/12/07/2026-florida-gators-football-transfer-portal-tracker/',
    announcedAt: '2026-12-02T12:00:00.000Z',
    note: 'True freshman. One game vs Campbell (7 snaps). Roster depth, not an IDL hole bump.',
  },
];

function findChip(universe, event) {
  for (const bucket of ['hunt', 'watch', 'next']) {
    const hit = ((universe[bucket] || {})[event.room] || []).find((row) => row.slug === event.slug);
    if (hit) return hit;
  }
  return null;
}

function main() {
  const current = wire.loadTransferWire();
  const events = [];
  const seen = new Set();
  for (const row of EVENTS) {
    if (row && row.id && !seen.has(row.id)) {
      events.push(row);
      seen.add(row.id);
    }
  }
  for (const row of current.events || []) {
    if (row && row.id && !seen.has(row.id)) {
      events.push(row);
      seen.add(row.id);
    }
  }
  wire.writeTransferWire({ ...current, events });

  const hofer = EVENTS.find((row) => row.slug === 'matt-hofer');
  console.log('hofer stay', wire.persistReturnedStay(hofer, { skipStamp: true }));

  const thurman = EVENTS.find((row) => row.slug === 'jelani-thurman');
  console.log('thurman draft', wire.persistDraftDeclare(thurman, { skipStamp: true }));

  const live = JSON.parse(fs.readFileSync(scan.OUT_FILE, 'utf8'));
  for (const slug of ['davien-kerr', 'asher-cunningham', 'cade-keith', 'jahiem-white']) {
    const event = EVENTS.find((row) => row.slug === slug);
    const chip = findChip(live, event);
    const result = wire.persistEnteredHuntChip(event, chip);
    console.log(slug, result.list || result.reason, result.promoted, chip && chip.gvps);
    Object.assign(live, JSON.parse(fs.readFileSync(scan.OUT_FILE, 'utf8')));
  }

  const wafleEvent = EVENTS.find((row) => row.slug === 'luke-wafle');
  const wafleChip = {
    name: 'Luke Wafle',
    slug: 'luke-wafle',
    position: 'DE',
    listedPosition: 'DE',
    room: 'EDGE',
    roomTier: 'watch',
    fromSchool: 'USC Trojans',
    school: 'USC',
    conference: 'Big Ten Conference',
    conferenceTier: 'p4',
    ht: '6\' 6"',
    heightInches: 78,
    wt: 265,
    yearsLeft: 4,
    sacks: 6,
    tacklesForLoss: 12.5,
    totalTackles: 46,
    fumblesForced: 2,
    gamesPlayed: 12,
    hasPpg: true,
    frameOk: true,
    huntEligible: true,
    incomplete: false,
  };
  const wafleResult = wire.persistEnteredHuntChip(wafleEvent, wafleChip);
  console.log('luke-wafle', wafleResult.list || wafleResult.reason, wafleResult.promoted);

  try {
    require('../lib/portal-target-sweep').stampBundleFromGvps();
    console.log('stamped winter-2027-targets from GVPS');
  } catch (err) {
    console.warn('stampBundleFromGvps', err && err.message);
  }
}

main();
