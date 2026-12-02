#!/usr/bin/env node
/**
 * Editorial stamp: Tranard Roberts → Alabama (2027 RB).
 * Olivia Sayer 2026-11-30. Drop from Closing Class hunt / FutureCast Chase.
 * No X. No Home NOW News (not a Florida commit).
 */
'use strict';

const fs = require('fs');
const path = require('path');

const COMMIT_DATE = '2026-11-30';
const SLUG = 'tranard-roberts';
const SCHOOL = 'Alabama';

async function main() {
  delete process.env.SUPABASE_URL;
  delete process.env.DATABASE_URL;

  const store = require('../lib/recruiting-store');
  const { persistAllowlistPlayerToJson } = require('../lib/allowlist-school-persist');
  const { removeSlugFromTargetBoard } = require('../lib/commit-target-cleanup');
  const { removeFromAdminAllowlist } = require('../lib/admin-allowlist-store');
  const intel = require('../lib/recruiting-intel-store');

  const existing = await store.findBySlug(SLUG);
  if (!existing) throw new Error('tranard-roberts missing from recruiting store');

  const skinny = '3★ RB · Villages Charter (The Villages, FL) · committed to Alabama';
  const profileNote = 'Tranard Roberts committed to Alabama on November 30, 2026.';
  const player = {
    ...existing,
    category: 'recruit',
    status: 'committed',
    committedTo: SCHOOL,
    commitDate: COMMIT_DATE,
    protected: false,
    verifiedCommit: true,
    headliner: false,
    skinny,
    profileNote,
    ufOvStatus: null,
    nextVisitSchool: null,
    visitStart: null,
    visitEnd: null,
    updatedAt: new Date().toISOString(),
  };

  await store.upsertPlayer(player);
  persistAllowlistPlayerToJson(SLUG, player);
  removeFromAdminAllowlist({ slug: SLUG, classYear: 2027 });
  removeSlugFromTargetBoard(SLUG, 2027);

  const intelRow = {
    id: `intel_${SLUG}_commit_${COMMIT_DATE}`,
    playerId: String(player.on3Id || '239139'),
    playerSlug: SLUG,
    playerName: 'Tranard Roberts',
    classYear: 2027,
    pos: 'RB',
    eventType: 'commit',
    status: 'Committed · Alabama',
    commitDate: COMMIT_DATE,
    timestamp: `${COMMIT_DATE}T19:39:00.000Z`,
    source: 'manual',
    sourceHandle: 'OliviaKSayer',
    sourceType: 'manual',
    detail:
      'Tranard Roberts committed to Alabama (2026-11-30). 2027 RB, The Villages Charter (The Villages, FL). Olivia Sayer. Dropped from Closing Class hunt / FutureCast.',
    text: '3★ RB Tranard Roberts has committed to Alabama.',
    ufRelevant: false,
    reportedAt: `${COMMIT_DATE}T19:39:00.000Z`,
    fingerprint: `manual_commit_${SLUG}_${COMMIT_DATE}`,
    alertPosted: false,
    xPostQueued: false,
    xPosted: false,
    stars: 3,
    natlRank: player.natlRank,
    school: player.school,
    hometownState: 'FL',
    htWt: player.htWt || '5-11.5 / 195',
    identityConfirmed: true,
    surfaced: true,
    createdAt: new Date().toISOString(),
    committedTo: SCHOOL,
    payload: {
      player: {
        slug: SLUG,
        name: 'Tranard Roberts',
        committedTo: SCHOOL,
        commitDate: COMMIT_DATE,
        stars: 3,
        natlRank: player.natlRank,
      },
    },
  };
  const intelOut = await intel.addIntel(intelRow);

  const stamped = await store.findBySlug(SLUG);
  console.log(
    JSON.stringify(
      {
        ok: true,
        slug: SLUG,
        status: stamped.status,
        committedTo: stamped.committedTo,
        commitDate: stamped.commitDate,
        verifiedCommit: stamped.verifiedCommit,
        intelCreated: Boolean(intelOut && intelOut.item),
        intelSkipped: Boolean(intelOut && intelOut.skipped),
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('[stamp-tranard-roberts-alabama-commit]', err.message);
  process.exit(1);
});
