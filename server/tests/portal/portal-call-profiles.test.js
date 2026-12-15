'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  chipToPlayer,
  provisionCallProfilesFromReport,
  getPortalCallProfileBySlug,
} = require('../../lib/portal-call-profiles');
const { readLastReport } = require('../../lib/portal-target-sweep');
const { getPortalBoard } = require('../../lib/recruiting-store');

test('portal call chips become PORTAL profiles without hitting the incoming board', () => {
  const player = chipToPlayer({
    name: 'Matt Hofer',
    slug: 'matt-hofer',
    position: 'OT',
    room: 'OT',
    school: 'Toledo',
    conference: 'MAC',
    pffGrade: 87.9,
    snaps: 840,
    ht: '6\'5"',
    wt: 288,
    note: 'MAC tackle. PFF 87.9 on 840 snaps.',
    announcedPortal: false,
  });
  assert.equal(player.category, 'portal_scan');
  assert.equal(player.committedTo, null);
  assert.equal(player.lifecycle, 'PORTAL');
  assert.equal(player.status, 'portal_watch');
  assert.equal(player.room, 'OT');
});

test('Antione Jackson has a production-pending GatorVault call profile off incoming', async () => {
  const { buildPortalCallVaultScouting, getPortalCallProfileBySlug } = require('../../lib/portal-call-profiles');
  const row = getPortalCallProfileBySlug('antione-jackson');
  assert.ok(row);
  assert.equal(row.category, 'portal_scan');
  assert.equal(row.lifecycle, 'PORTAL');
  assert.equal(row.announcedPortal, true);
  assert.equal(row.portalStatus, 'ENTERING');
  assert.equal(row.room, 'CB');
  assert.equal(row.gvpsScore, 86.1);
  assert.match(String(row.skinny), /Entering the portal/);
  assert.match(String(row.beatTake), /Hayes/);
  assert.match(String(row.beatTake), /All-Big 12/);
  assert.equal(row.comparison == null || row.comparison === undefined, true);
  const scouting = buildPortalCallVaultScouting(row);
  assert.equal(scouting.tapeVerified, false);
  assert.equal(scouting.source, 'production');
  assert.equal(scouting.comparison, null);
  assert.match(String(scouting.projection), /Jackson/);
  const board = await getPortalBoard();
  assert.equal(
    board.incoming.some((item) => String(item.slug || '').toLowerCase() === 'antione-jackson'),
    false
  );
});

test('Marcus Stokes has a production-pending GatorVault call profile off incoming', async () => {
  const { buildPortalCallVaultScouting, getPortalCallProfileBySlug } = require('../../lib/portal-call-profiles');
  const row = getPortalCallProfileBySlug('marcus-stokes');
  assert.ok(row);
  assert.equal(row.category, 'portal_scan');
  assert.equal(row.lifecycle, 'PORTAL');
  assert.equal(row.announcedPortal, true);
  assert.equal(row.portalStatus, 'ENTERING');
  assert.equal(row.pffGrade, 87);
  assert.equal(row.snaps, 674);
  assert.match(String(row.skinny), /Entering the portal/);
  assert.match(String(row.beatTake), /Nakos/);
  const scouting = buildPortalCallVaultScouting(row);
  assert.equal(scouting.tapeVerified, false);
  assert.equal(scouting.source, 'production');
  assert.equal(scouting.comparison, null);
  assert.match(String(scouting.projection), /Stokes/);
  const board = await getPortalBoard();
  assert.equal(
    board.incoming.some((item) => String(item.slug || '').toLowerCase() === 'marcus-stokes'),
    false
  );
});

test('provisioned call profiles resolve by slug and stay off incoming', async () => {
  const report = readLastReport();
  const result = provisionCallProfilesFromReport(report, { dryRun: true });
  assert.ok(result.playerCount >= 10, 'should provision GatorVault call names');
  const hofer = getPortalCallProfileBySlug('matt-hofer');
  assert.ok(hofer);
  assert.equal(hofer.name, 'Matt Hofer');
  assert.equal(hofer.category, 'portal_scan');
  assert.equal(hofer.room, 'OT');
  const board = await getPortalBoard();
  assert.equal(
    board.incoming.some((row) => String(row.slug || '').toLowerCase() === 'matt-hofer'),
    false
  );
});

test('full-profile fallback looks up portal call profiles', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '../../api/players/recruiting-fallback.ts'),
    'utf8'
  );
  assert.match(src, /getPortalCallProfileBySlug/);
  assert.match(src, /portal_scan/);
  assert.match(src, /collegeProfile/);
});

test('portal call Vault Scouting is HS-shaped without invented comps', () => {
  const { buildPortalCallVaultScouting, chipToPlayer } = require('../../lib/portal-call-profiles');
  const player = chipToPlayer({
    name: 'Matt Hofer',
    slug: 'test-hofer-scouting',
    position: 'OT',
    room: 'OT',
    school: 'Toledo',
    conference: 'MAC',
    pffGrade: 87.9,
    snaps: 840,
    ht: '6\'5"',
    wt: 288,
    note: 'MAC tackle. PFF 87.9 on 840 snaps.',
    announcedPortal: false,
  });
  const scouting = buildPortalCallVaultScouting(player);
  assert.ok(scouting);
  assert.equal(scouting.tapeVerified, false);
  assert.equal(scouting.source, 'production');
  assert.equal(scouting.comparison, null);
  assert.match(String(scouting.evaluation), /MAC tackle/);
  assert.match(String(scouting.projection), /Hofer/);
  assert.match(String(scouting.projection), /tackle|OT|January/i);
  assert.equal(
    (scouting.strengths || []).some((row) => /PFF 87\.9 on 840 snaps/.test(row)),
    true
  );
  assert.doesNotMatch(JSON.stringify(scouting), /Lloyd|Pacheco|Tebow|Emmanuel/i);
});

test('sat portal calls show the film Pearl; Hofer stays production-pending', () => {
  const { buildPortalCallVaultScouting, getPortalCallProfileBySlug } = require('../../lib/portal-call-profiles');
  const { getVaultScoutingForSlug } = require('../../lib/recruiting-hub-elite');
  for (const slug of [
    'aidan-chiles',
    'aiden-flora',
    'caden-veltkamp',
    'leroy-harris-iii',
    'caleb-hawkins',
    'chris-marshall',
    'chase-sowell',
    'nathan-hayes',
    'hudson-hooper',
    'justin-powe',
  ]) {
    assert.ok(getVaultScoutingForSlug(slug), slug + ' Pearl must show');
    const row = getPortalCallProfileBySlug(slug);
    assert.ok(row, slug);
    const scouting = buildPortalCallVaultScouting(row);
    assert.equal(scouting.tapeVerified, true, slug);
    assert.equal(scouting.source, 'film', slug);
    assert.ok(scouting.comparison, slug);
  }
  const hofer = buildPortalCallVaultScouting(getPortalCallProfileBySlug('matt-hofer'));
  assert.equal(hofer.tapeVerified, false);
  assert.equal(hofer.source, 'production');
  assert.equal(hofer.comparison, null);
});

test('pending portal calls lead with last-game beat take and still hide comps', () => {
  const { buildPortalCallVaultScouting, getPortalCallProfileBySlug } = require('../../lib/portal-call-profiles');
  const hoferRow = getPortalCallProfileBySlug('matt-hofer');
  assert.match(String(hoferRow.beatTake), /MAC title/);
  const hofer = buildPortalCallVaultScouting(hoferRow);
  assert.equal(hofer.source, 'production');
  assert.equal(hofer.tapeVerified, false);
  assert.equal(hofer.comparison, null);
  assert.match(String(hofer.evaluation), /MAC title/);
  assert.equal(
    (hofer.strengths || []).some((row) => /MAC title berth/.test(row)),
    true
  );
  const davis = buildPortalCallVaultScouting(getPortalCallProfileBySlug('bryce-davis'));
  assert.equal(davis.source, 'production');
  assert.equal(davis.comparison, null);
  assert.match(String(davis.evaluation), /Wake Forest/);
  const posa = buildPortalCallVaultScouting(getPortalCallProfileBySlug('mason-posa'));
  assert.match(String(posa.evaluation), /Butkus/);
  assert.doesNotMatch(JSON.stringify([hofer, davis, posa]), /Lloyd|Pacheco|Tebow|Emmanuel/i);
});

test('portal sweep keeps hand-authored beatTake on pending calls', () => {
  const { provisionCallProfilesFromReport, getPortalCallProfileBySlug } = require('../../lib/portal-call-profiles');
  const { readLastReport } = require('../../lib/portal-target-sweep');
  const before = String(getPortalCallProfileBySlug('matt-hofer').beatTake || '');
  assert.match(before, /MAC title/);
  provisionCallProfilesFromReport(readLastReport(), { dryRun: true });
  const after = getPortalCallProfileBySlug('matt-hofer');
  assert.equal(after.beatTake, before);
  assert.equal(after.lastGame, 'Started RT in 34-31 win at Ohio (MAC title berth)');
});

test('portal film Pearls stay in GV fan voice — no sit shop-talk or named college receivers', () => {
  const { getVaultScoutingForSlug } = require('../../lib/recruiting-hub-elite');
  const shop =
    /sophomore sit|this sit|the sit|\bHudl\b|tape is thin|this reel|this clip|highlight package|all-22|drop the shot|Marsh and Kelly|\bMesser\b|\bTreadwell\b|\bAltmyer\b|\bHelms\b|\bPanetti\b|\bKody Jackson\b|\bGabe Powers\b|\bPayton Taylor\b/i;
  const slugs = [
    'aidan-chiles',
    'aiden-flora',
    'reed-harris',
    'josiah-freeman',
    'eli-finley',
    'jelani-thurman',
    'willie-rodriguez',
    'luke-reynolds',
    'michael-hawkins-jr',
    'nate-sheppard',
    'caden-veltkamp',
    'kalieb-osborne',
    'cole-tabb',
    'jahiem-white',
    'collin-dixon',
    'logan-bartley',
    'leroy-harris-iii',
    'caleb-hawkins',
    'chris-marshall',
    'chase-sowell',
    'nathan-hayes',
    'hudson-hooper',
    'justin-powe',
  ];
  for (const slug of slugs) {
    const card = getVaultScoutingForSlug(slug);
    assert.ok(card, slug + ' Pearl must show');
    const blob = [card.evaluation, card.comparison, card.projection, card.schemeFit]
      .concat(card.strengths || [])
      .join(' ');
    assert.ok(!shop.test(blob), slug + ' fan shop-talk: ' + blob.slice(0, 220));
  }
  const chiles = getVaultScoutingForSlug('aidan-chiles');
  assert.match(chiles.evaluation, /Chiles is a 6-4 \/ 220 Big Ten quarterback who/);
  assert.match(chiles.evaluation, /put the ball in the end zone/);
  assert.doesNotMatch(chiles.evaluation, /Marsh|Kelly|drop the shot/i);
});

test('full-profile builder falls back to portal-call Vault Scouting', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '../../api/player/build-full-profile.ts'),
    'utf8'
  );
  assert.match(src, /portalCallVaultScouting/);
  assert.match(src, /buildPortalCallVaultScouting/);
});

test('new hunt names get GatorVault production profiles without fake comps', () => {
  const { chipToPlayer, buildCallNote, buildPortalCallVaultScouting } = require('../../lib/portal-call-profiles');
  const cherry = chipToPlayer({
    name: 'Blake Cherry',
    slug: 'blake-cherry',
    position: 'OT',
    room: 'OT',
    school: 'New Mexico State Aggies',
    conference: 'Conference USA',
    pffGrade: 76.1,
    snaps: 701,
    ht: '6\'6"',
    wt: 315,
    yearsLeft: 3,
    announcedPortal: false,
  });
  assert.equal(cherry.category, 'portal_scan');
  assert.equal(cherry.lifecycle, 'PORTAL');
  assert.equal(cherry.committedTo, null);
  assert.equal(cherry.yearsLeft, 3);
  assert.equal(cherry.portalStatus, 'WATCH');
  assert.match(cherry.skinny, /C-USA offensive tackle/);
  assert.match(cherry.skinny, /PFF 76\.1 on 701 snaps/);
  assert.match(cherry.skinny, /Three years left/);
  assert.match(cherry.skinny, /Not in the portal yet/);
  const scouting = buildPortalCallVaultScouting(cherry);
  assert.equal(scouting.tapeVerified, false);
  assert.equal(scouting.comparison, null);
  assert.match(String(scouting.projection), /Cherry/);
  assert.doesNotMatch(JSON.stringify(scouting), /Lloyd|Pacheco|Tebow|Emmanuel/i);
  assert.match(buildCallNote(cherry), /6'6 315/);
});

test('hunt provision fills missing GatorVault call profiles and keeps film Pearls', () => {
  const { provisionCallProfilesFromReport, getPortalCallProfileBySlug } = require('../../lib/portal-call-profiles');
  const { readLastReport } = require('../../lib/portal-target-sweep');
  const { getVaultScoutingForSlug } = require('../../lib/recruiting-hub-elite');
  const result = provisionCallProfilesFromReport(readLastReport(), { dryRun: true });
  assert.ok(result.playerCount >= 50);
  for (const slug of ['blake-cherry', 'zack-harden', 'jc-evans', 'dangelo-mayes', 'peyton-seelmann']) {
    const row = getPortalCallProfileBySlug(slug);
    assert.ok(row, slug + ' must have a GatorVault profile');
    assert.equal(row.category, 'portal_scan');
    assert.equal(row.lifecycle, 'PORTAL');
    assert.equal(row.committedTo, null);
    assert.ok(row.yearsLeft != null || row.pffGrade != null, slug);
    assert.match(String(row.skinny || row.profileNote), /Not in the portal yet|Entering the portal|Staying at|Off the GatorVault Call/);
    assert.doesNotMatch(String(row.skinny || ''), /INCOMPLETE/i);
  }
  const hofer = getPortalCallProfileBySlug('matt-hofer');
  assert.match(String(hofer.beatTake), /MAC title/);
  assert.equal(hofer.yearsLeft, 2);
  assert.ok(getVaultScoutingForSlug('aidan-chiles'));
  assert.ok(getVaultScoutingForSlug('justin-powe'));
  const { listPortalCallProfiles } = require('../../lib/portal-call-profiles');
  for (const row of listPortalCallProfiles()) {
    assert.doesNotMatch(String(row.skinny || ''), /INCOMPLETE/i, row.slug);
  }
});

test('college tab labels GatorVault production fields', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '../../../client/components/futurecast/player/CollegeTab.tsx'),
    'utf8'
  );
  assert.match(src, /lastGame: 'Last game'/);
  assert.match(src, /bio: 'The call'/);
});

test('prepared-meal stamp list includes portal GatorVault calls', () => {
  const stamp = require('../../lib/player-profile-stamp');
  const slugs = stamp.listPortalCallStampSlugs();
  assert.ok(slugs.includes('blake-cherry'));
  assert.ok(slugs.includes('matt-hofer'));
  assert.ok(slugs.includes('jc-evans'));
});

test('portal fallback maps beat take onto the college/portal profile', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '../../api/players/recruiting-fallback.ts'),
    'utf8'
  );
  assert.match(src, /likelihoodReason: extra\.beatTake \|\| note/);
  assert.match(src, /stats\.lastGame/);
  assert.match(src, /stats\.bio/);
  assert.match(src, /fanPortalStatus/);
  assert.match(src, /yearsPlayed: null/);
});
