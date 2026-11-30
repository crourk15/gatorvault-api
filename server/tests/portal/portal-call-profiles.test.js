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
});

test('provisioned call profiles resolve by slug and stay off incoming', async () => {
  const report = readLastReport();
  const result = provisionCallProfilesFromReport(report, { writeBundle: true });
  assert.ok(result.playerCount >= 10, 'should provision GatorVault call names');
  const hofer = getPortalCallProfileBySlug('matt-hofer');
  assert.ok(hofer);
  assert.equal(hofer.name, 'Matt Hofer');
  assert.equal(hofer.category, 'portal_scan');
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
