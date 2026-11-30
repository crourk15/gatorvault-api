/**
 * GatorVault portal-call players — same recruiting-store profile shape as HS
 * prospects, kept off the incoming portal board (category is portal_scan).
 */
const fs = require('fs');
const path = require('path');
const { resolveRecruitingDataDir } = require('./recruiting-data-dir');

const BUNDLE_FILE = path.join(__dirname, '..', 'data', 'recruiting', 'portal-call-profiles.json');

function profilesPath() {
  return path.join(resolveRecruitingDataDir(), 'portal-call-profiles.json');
}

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

let mem = { at: 0, bySlug: null };

function emptyDoc() {
  return { generatedAt: null, players: [] };
}

function loadDoc() {
  const live = readJson(profilesPath());
  if (live && Array.isArray(live.players) && live.players.length) return live;
  const bundle = readJson(BUNDLE_FILE);
  if (bundle && Array.isArray(bundle.players) && bundle.players.length) return bundle;
  return live || bundle || emptyDoc();
}

function indexPlayers(players) {
  const bySlug = new Map();
  for (const row of players || []) {
    const slug = String(row.slug || '')
      .trim()
      .toLowerCase();
    if (slug) bySlug.set(slug, row);
  }
  return bySlug;
}

function loadIndex() {
  if (mem.bySlug) return mem.bySlug;
  mem = { at: Date.now(), bySlug: indexPlayers(loadDoc().players) };
  return mem.bySlug;
}

function chipToPlayer(chip) {
  if (!chip) return null;
  const slug = String(chip.slug || '')
    .trim()
    .toLowerCase();
  const name = String(chip.name || '').trim();
  if (!slug || !name) return null;
  const school = chip.school || chip.committedTo || null;
  return {
    slug,
    name,
    position: chip.position || chip.pos || '',
    category: 'portal_scan',
    status: chip.announcedPortal ? 'portal' : 'portal_watch',
    school,
    previousSchool: school,
    committedTo: null,
    height: chip.ht || chip.height || null,
    weight: chip.wt ?? chip.weight ?? null,
    jersey: chip.jersey || null,
    conference: chip.conference || null,
    pffGrade: chip.pffGrade ?? null,
    snaps: chip.snaps ?? null,
    yearsLeft: chip.yearsLeft ?? null,
    skinny: chip.note || chip.skinny || null,
    profileNote: chip.note || chip.profileNote || null,
    announcedPortal: !!chip.announcedPortal,
    classYear: 0,
    lifecycle: 'PORTAL',
  };
}

function chipsFromReport(report) {
  const out = [];
  const rooms = (report && report.rooms) || {};
  for (const rows of Object.values(rooms)) {
    if (!Array.isArray(rows)) continue;
    for (const row of rows) out.push(row);
  }
  if (Array.isArray(report && report.targets)) {
    for (const row of report.targets) out.push(row);
  }
  return out;
}

function provisionCallProfilesFromReport(report, opts = {}) {
  const chips = chipsFromReport(report);
  const bySlug = new Map(loadIndex());
  let added = 0;
  let updated = 0;
  for (const chip of chips) {
    const next = chipToPlayer(chip);
    if (!next) continue;
    const prev = bySlug.get(next.slug);
    if (!prev) {
      bySlug.set(next.slug, next);
      added += 1;
      continue;
    }
    bySlug.set(next.slug, { ...prev, ...next });
    updated += 1;
  }
  const players = [...bySlug.values()].sort((a, b) =>
    String(a.name || '').localeCompare(String(b.name || ''))
  );
  const doc = {
    generatedAt: new Date().toISOString(),
    playerCount: players.length,
    players,
  };
  mem = { at: Date.now(), bySlug: indexPlayers(players) };
  if (!opts.dryRun) {
    writeJson(profilesPath(), doc);
    if (opts.writeBundle !== false) writeJson(BUNDLE_FILE, doc);
  }
  return { ok: true, added, updated, playerCount: players.length };
}

function getPortalCallProfileBySlug(slug) {
  const key = String(slug || '')
    .trim()
    .toLowerCase();
  if (!key) return null;
  return loadIndex().get(key) || null;
}

function listPortalCallProfiles() {
  return [...loadIndex().values()];
}

module.exports = {
  BUNDLE_FILE,
  profilesPath,
  chipToPlayer,
  provisionCallProfilesFromReport,
  getPortalCallProfileBySlug,
  listPortalCallProfiles,
};
