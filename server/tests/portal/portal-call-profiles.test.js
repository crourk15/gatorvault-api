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

test('provisioned call profiles resolve by slug and stay off incoming', async () => {
  const report = readLastReport();
  const result = provisionCallProfilesFromReport(report, { writeBundle: true });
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
  for (const slug of ['aidan-chiles', 'aiden-flora', 'reed-harris', 'caden-veltkamp']) {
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

test('full-profile builder falls back to portal-call Vault Scouting', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '../../api/player/build-full-profile.ts'),
    'utf8'
  );
  assert.match(src, /portalCallVaultScouting/);
  assert.match(src, /buildPortalCallVaultScouting/);
});
