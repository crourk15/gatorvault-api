/**
 * Portal hunt-board film queue → numeric GVPS SFT.
 *
 * SFT only unlocks after a true sit (`filmWatched: true`) plus a numeric
 * `schemeFitScore` (0–100). Prose schemeFit never fills the pillar.
 * Universe chips remix without a full ESPN rescan via remixGvpsWithSft.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { slugify } = require('./slug');
const { remixGvpsWithSft, schemeFitScoreOf } = require('./portal-gvps');
const scan = require('./portal-gvps-scan');

const QUEUE_FILE = path.join(__dirname, '..', 'data', 'portal', 'sft-film-queue.json');

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

function loadQueue(file = QUEUE_FILE) {
  const doc = readJson(file);
  if (doc && Array.isArray(doc.targets)) return doc;
  return {
    ok: true,
    updatedAt: null,
    rubric:
      'schemeFitScore 0–100 after a true college-film sit. 90+ elite UF-room match; 80–89 strong starter fit; 70–79 quality with caveats; 60–69 developmental; <60 poor fit. Never invent from bios.',
    targets: [],
  };
}

function saveQueue(doc, file = QUEUE_FILE) {
  const next = {
    ...doc,
    ok: true,
    updatedAt: new Date().toISOString(),
    targetCount: Array.isArray(doc.targets) ? doc.targets.length : 0,
  };
  writeJson(file, next);
  return next;
}

function warRoomSft(slug) {
  try {
    const wr = require('./war-room-store');
    const row = wr.getBreakdownBySlug(slug);
    if (!row || row.filmWatched !== true) return null;
    const score = schemeFitScoreOf(row);
    if (score == null) return null;
    return { filmWatched: true, schemeFitScore: score, playerName: row.playerName || null };
  } catch {
    return null;
  }
}

function stampChip(chip, film) {
  if (!chip || !film || film.schemeFitScore == null) return { chip, changed: false };
  const next = remixGvpsWithSft(
    { ...chip, filmWatched: true, schemeFitScore: film.schemeFitScore },
    film.schemeFitScore
  );
  const changed =
    next.gvps !== chip.gvps ||
    next.confidence !== chip.confidence ||
    next.schemeFitScore !== chip.schemeFitScore ||
    JSON.stringify(next.dropped || []) !== JSON.stringify(chip.dropped || []);
  return { chip: next, changed };
}

function stampUniverseFromWarRoom(opts = {}) {
  const universeFile = opts.universeFile || scan.OUT_FILE;
  const universe = readJson(universeFile);
  if (!universe || typeof universe !== 'object') {
    return { ok: false, reason: 'no-universe', stamped: 0 };
  }
  let stamped = 0;
  const details = [];
  for (const bucket of ['hunt', 'next', 'watch']) {
    const table = universe[bucket];
    if (!table || typeof table !== 'object') continue;
    for (const room of Object.keys(table)) {
      const rows = table[room] || [];
      table[room] = rows.map((row) => {
        const slug = String(row.slug || slugify(row.name) || '')
          .trim()
          .toLowerCase();
        const film = warRoomSft(slug);
        if (!film) return row;
        const { chip, changed } = stampChip(row, film);
        if (changed) {
          stamped += 1;
          details.push({
            bucket,
            room,
            slug,
            gvpsBefore: row.gvps,
            gvpsAfter: chip.gvps,
            schemeFitScore: film.schemeFitScore,
          });
        }
        return chip;
      });
    }
  }
  if (!opts.dryRun && stamped) {
    universe.sftStampedAt = new Date().toISOString();
    scan.writeUniverseReport(universe, universeFile);
    try {
      require('./portal-target-sweep').stampBundleFromGvps();
    } catch {
      /* targets paint on next sweep */
    }
  }
  return { ok: true, stamped, details };
}

function buildHuntQueueFromUniverse(opts = {}) {
  const universe = readJson(opts.universeFile || scan.OUT_FILE) || {};
  const hunt = universe.hunt || {};
  const targets = [];
  for (const room of Object.keys(hunt)) {
    for (const row of hunt[room] || []) {
      const slug = String(row.slug || slugify(row.name) || '')
        .trim()
        .toLowerCase();
      if (!slug) continue;
      const film = warRoomSft(slug);
      const confirmed = /CONFIRMED|ENTER/i.test(String(row.portalStatus || '')) || !!row.announcedPortal;
      targets.push({
        slug,
        name: row.name,
        room,
        gvps: row.gvps,
        portalStatus: row.portalStatus || 'NOT IN PORTAL',
        priority: confirmed ? 1 : film ? 3 : 2,
        status: film ? 'sft_live' : confirmed ? 'confirmed_needs_college_package' : 'queued',
        filmWatched: !!film,
        schemeFitScore: film ? film.schemeFitScore : null,
        packageNote: film
          ? 'True sit + numeric SFT live in War Room / GVPS.'
          : confirmed
            ? 'Confirmed portal entry — sit college tape before grading SFT. HS Hudl alone is not enough.'
            : 'Hunt board — sit college package, then stamp schemeFitScore.',
      });
    }
  }
  targets.sort((a, b) => a.priority - b.priority || String(a.room).localeCompare(b.room) || String(a.name).localeCompare(b.name));
  // Pin Antione Jackson first while his college package sit is still open.
  const jacksonIdx = targets.findIndex((row) => row.slug === 'antione-jackson');
  if (jacksonIdx >= 0) {
    const [jackson] = targets.splice(jacksonIdx, 1);
    if (jackson.status !== 'sft_live') {
      jackson.priority = 0;
      jackson.status = 'confirmed_needs_college_package';
      jackson.packageNote =
        'Hayes/On3 confirmed entry. Need UCF/college DB package (not HS Dillard Hudl) before filmWatched + schemeFitScore.';
    }
    targets.unshift(jackson);
  }
  return saveQueue(
    {
      ok: true,
      rubric: loadQueue().rubric,
      targets,
    },
    opts.queueFile || QUEUE_FILE
  );
}

module.exports = {
  QUEUE_FILE,
  loadQueue,
  saveQueue,
  warRoomSft,
  stampChip,
  stampUniverseFromWarRoom,
  buildHuntQueueFromUniverse,
};
