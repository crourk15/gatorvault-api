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

function lastName(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return parts[parts.length - 1] || name || 'This player';
}

function shortConference(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/mid-american|^mac\b/i.test(s)) return 'MAC';
  if (/sun belt/i.test(s)) return 'Sun Belt';
  if (/pac-?12/i.test(s)) return 'Pac-12';
  if (/big ten/i.test(s)) return 'Big Ten';
  if (/southeastern|^sec\b/i.test(s)) return 'SEC';
  if (/\bacc\b|atlantic coast/i.test(s)) return 'ACC';
  if (/big\s*12/i.test(s)) return 'Big 12';
  if (/american athletic|^aac\b/i.test(s)) return 'AAC';
  if (/mountain west/i.test(s)) return 'Mountain West';
  if (/conference usa|c-?usa/i.test(s)) return 'C-USA';
  if (/independent/i.test(s)) return 'Independent';
  return s.replace(/\s+conference$/i, '').trim();
}

function yearsLeftPhrase(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return '';
  if (n === 0) return 'No leftover years';
  if (n === 1) return 'One year left';
  if (n === 2) return 'Two years left';
  if (n === 3) return 'Three years left';
  if (n === 4) return 'Four years left';
  return `${Math.round(n)} years left`;
}

function sizeLabel(player) {
  const ht = String((player && (player.height || player.ht)) || '')
    .replace(/"/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const wt = player && (player.weight ?? player.wt);
  return [ht, wt != null && wt !== '' ? String(wt) : ''].filter(Boolean).join(' ');
}

function fanPortalStatus(player) {
  if (player && player.announcedPortal) return 'ENTERING';
  if (player && player.announcedReturn) return 'STAYING';
  const raw = String((player && player.portalStatus) || '').toUpperCase();
  if (/ENTER|CONFIRMED/.test(raw)) return 'ENTERING';
  if (/STAY|RETURN/.test(raw)) return 'STAYING';
  try {
    if (require('./portal-school-stay').isAnnouncedReturn(player)) return 'STAYING';
  } catch {
    /* stay file optional */
  }
  return 'WATCH';
}

/**
 * GatorVault production call — school/hole/size/PFF/years.
 * No invented last-game copy. No fake comps.
 */
function buildCallNote(player) {
  if (!player) return '';
  const bits = [];
  const conf = shortConference(player.conference);
  const hole = roomLabel(roomForPlayer(player) || player.position || player.pos);
  bits.push(conf ? `${conf} ${hole}` : hole);
  const size = sizeLabel(player);
  if (size) bits.push(size);
  if (player.pffGrade != null && player.snaps != null) {
    bits.push(`PFF ${Number(player.pffGrade).toFixed(1)} on ${player.snaps} snaps`);
  } else if (player.pffGrade != null) {
    bits.push(`PFF ${Number(player.pffGrade).toFixed(1)}`);
  } else if (player.snaps != null) {
    bits.push(`${player.snaps} snaps`);
  }
  const years = yearsLeftPhrase(player.yearsLeft);
  if (years) bits.push(years);
  if (player.announcedPortal) bits.push('Entering the portal');
  else if (fanPortalStatus(player) === 'STAYING') {
    const school = String(player.previousSchool || player.school || player.fromSchool || '').trim();
    bits.push(school ? `Staying at ${school}` : 'Staying at his school');
    bits.push('Off the GatorVault Call');
  } else bits.push('Not in the portal yet');
  return `${bits.join('. ')}.`;
}

function roomLabel(room) {
  const key = String(room || '')
    .trim()
    .toUpperCase();
  const map = {
    OT: 'offensive tackle',
    IOL: 'interior line',
    IDL: 'interior defensive line',
    EDGE: 'edge',
    DE: 'edge',
    QB: 'quarterback',
    RB: 'running back',
    WR: 'wide receiver',
    TE: 'tight end',
    CB: 'corner',
    S: 'safety',
    LB: 'linebacker',
    ATH: 'athlete',
  };
  return map[key] || (key ? key.toLowerCase() : 'portal');
}

function roomForPlayer(player) {
  if (player && player.room) return player.room;
  const slug = String((player && player.slug) || '')
    .trim()
    .toLowerCase();
  if (!slug) return (player && (player.position || player.pos)) || null;
  try {
    const { readLastReport } = require('./portal-target-sweep');
    const report = readLastReport();
    const rooms = (report && report.rooms) || {};
    for (const [room, rows] of Object.entries(rooms)) {
      if (!Array.isArray(rows)) continue;
      if (rows.some((row) => String(row.slug || '').trim().toLowerCase() === slug)) {
        return room;
      }
    }
  } catch {
    /* last-report optional */
  }
  return (player && (player.position || player.pos)) || null;
}

function productionStrengths(player) {
  const out = [];
  const lastGame = String((player && player.lastGame) || '').trim();
  if (lastGame) out.push(lastGame);
  const size = sizeLabel(player);
  if (size) out.push(`${size} frame`);
  if (player.pffGrade != null && player.snaps != null) {
    out.push(`PFF ${Number(player.pffGrade).toFixed(1)} on ${player.snaps} snaps`);
  } else if (player.pffGrade != null) {
    out.push(`PFF ${Number(player.pffGrade).toFixed(1)}`);
  } else if (player.snaps != null) {
    out.push(`${player.snaps} snaps`);
  }
  const years = yearsLeftPhrase(player.yearsLeft);
  if (years) out.push(years);
  if (player.announcedPortal) out.push('Entering the portal');
  else if (fanPortalStatus(player) === 'STAYING') out.push('Staying at his school');
  else out.push('Not in the portal yet');
  return out.slice(0, 5);
}

/**
 * HS-shaped Vault Scouting for a portal call.
 * Film Pearl wins when it exists. Otherwise production only — no invented comps.
 */
function buildPortalCallVaultScouting(player) {
  if (!player) return null;
  try {
    const elite = require('./recruiting-hub-elite');
    const film = elite.getVaultScoutingForSlug(player.slug);
    if (film && film.evaluation && film.comparison && film.projection) {
      return { ...film, tapeVerified: true, source: 'film' };
    }
  } catch {
    /* War Room optional */
  }
  const name = String(player.name || '').trim() || 'This player';
  const last = lastName(name);
  const room = roomForPlayer(player);
  const hole = roomLabel(room);
  const evaluation =
    String(player.beatTake || player.skinny || player.profileNote || '').trim() ||
    `${name} is a GatorVault call for Florida's January window.`;
  const projection = `${last} is a ${hole} call for the January window. Projection after GatorVault film sit.`;
  const strengths = productionStrengths(player);
  return {
    evaluation,
    comparison: null,
    projection,
    strengths,
    schemeFit: null,
    tapeVerified: false,
    source: 'production',
  };
}

function chipToPlayer(chip) {
  if (!chip) return null;
  const slug = String(chip.slug || '')
    .trim()
    .toLowerCase();
  const name = String(chip.name || '').trim();
  if (!slug || !name) return null;
  const school = chip.school || chip.committedTo || null;
  const draft = {
    slug,
    name,
    position: chip.position || chip.pos || '',
    room: chip.room || chip.posRoom || null,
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
    announcedPortal: !!chip.announcedPortal,
    announcedReturn: !!chip.announcedReturn,
    portalStatus: fanPortalStatus({
      announcedPortal: !!chip.announcedPortal,
      announcedReturn: !!chip.announcedReturn,
      portalStatus: chip.portalStatus,
      slug: chip.slug,
      name: chip.name,
    }),
    gvpsScore: chip.gvpsScore ?? null,
    gvpsBand: chip.gvpsBand || null,
    classYear: 0,
    lifecycle: 'PORTAL',
  };
  const rawNote = String(chip.note || chip.skinny || chip.profileNote || '').trim();
  const note = rawNote && !/incomplete/i.test(rawNote) ? rawNote : buildCallNote(draft);
  draft.skinny = note;
  draft.profileNote = note;
  if (chip.beatTake) draft.beatTake = chip.beatTake;
  if (chip.lastGame) draft.lastGame = chip.lastGame;
  if (chip.beatTakeAt) draft.beatTakeAt = chip.beatTakeAt;
  return draft;
}

function chipsFromReport(report) {
  const out = [];
  const seen = new Set();
  const rooms = (report && report.rooms) || {};
  for (const [room, rows] of Object.entries(rooms)) {
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      const slug = String(row.slug || '')
        .trim()
        .toLowerCase();
      if (slug) seen.add(slug);
      out.push({ ...row, room: row.room || room });
    }
  }
  if (Array.isArray(report && report.targets)) {
    for (const row of report.targets) {
      const slug = String(row.slug || '')
        .trim()
        .toLowerCase();
      if (slug && seen.has(slug)) continue;
      out.push(row);
    }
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
      next.skinny = buildCallNote(next);
      next.profileNote = next.skinny;
      bySlug.set(next.slug, next);
      added += 1;
      continue;
    }
    const merged = {
      ...prev,
      ...next,
      room: next.room || prev.room || null,
      yearsLeft: next.yearsLeft != null ? next.yearsLeft : prev.yearsLeft ?? null,
    };
    const beatTake = prev.beatTake || next.beatTake;
    const lastGame = prev.lastGame || next.lastGame;
    const beatTakeAt = prev.beatTakeAt || next.beatTakeAt;
    if (beatTake) merged.beatTake = beatTake;
    else delete merged.beatTake;
    if (lastGame) merged.lastGame = lastGame;
    else delete merged.lastGame;
    if (beatTakeAt) merged.beatTakeAt = beatTakeAt;
    else delete merged.beatTakeAt;
    merged.skinny = buildCallNote(merged);
    merged.profileNote = merged.skinny;
    bySlug.set(next.slug, merged);
    updated += 1;
  }
  for (const row of bySlug.values()) {
    const skinny = String(row.skinny || '');
    const note = String(row.profileNote || '');
    if (!skinny || /incomplete/i.test(skinny) || /incomplete/i.test(note)) {
      row.skinny = buildCallNote(row);
      row.profileNote = row.skinny;
    }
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

function markReturnedCallProfile(event) {
  if (!event || !event.name) return null;
  const slug = String(event.slug || '')
    .trim()
    .toLowerCase();
  if (!slug) return null;
  const bySlug = new Map(loadIndex());
  const prev = bySlug.get(slug);
  if (!prev) return null;
  const next = {
    ...prev,
    announcedReturn: true,
    announcedPortal: false,
    portalStatus: 'STAYING',
    status: 'portal_stay',
    school: event.school || event.fromSchool || prev.school || prev.previousSchool || null,
    previousSchool: event.school || event.fromSchool || prev.previousSchool || prev.school || null,
  };
  next.skinny = buildCallNote(next);
  next.profileNote = next.skinny;
  bySlug.set(slug, next);
  const players = [...bySlug.values()].sort((a, b) =>
    String(a.name || '').localeCompare(String(b.name || ''))
  );
  const doc = {
    generatedAt: new Date().toISOString(),
    playerCount: players.length,
    players,
  };
  mem = { at: Date.now(), bySlug: indexPlayers(players) };
  writeJson(profilesPath(), doc);
  writeJson(BUNDLE_FILE, doc);
  return next;
}

function markDeclaredDraftCallProfile(event) {
  if (!event || !event.name) return null;
  const slug = String(event.slug || '')
    .trim()
    .toLowerCase();
  if (!slug) return null;
  const bySlug = new Map(loadIndex());
  const prev = bySlug.get(slug);
  if (!prev) return null;
  const next = {
    ...prev,
    announcedReturn: false,
    announcedPortal: false,
    declaredDraft: true,
    portalStatus: 'NFL DRAFT',
    status: 'nfl_draft',
    school: event.school || event.fromSchool || prev.school || prev.previousSchool || null,
    previousSchool: event.school || event.fromSchool || prev.previousSchool || prev.school || null,
  };
  next.skinny = buildCallNote(next);
  next.profileNote = next.skinny;
  bySlug.set(slug, next);
  const players = [...bySlug.values()].sort((a, b) =>
    String(a.name || '').localeCompare(String(b.name || ''))
  );
  const doc = {
    generatedAt: new Date().toISOString(),
    playerCount: players.length,
    players,
  };
  mem = { at: Date.now(), bySlug: indexPlayers(players) };
  writeJson(profilesPath(), doc);
  writeJson(BUNDLE_FILE, doc);
  return next;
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
  chipsFromReport,
  provisionCallProfilesFromReport,
  markReturnedCallProfile,
  markDeclaredDraftCallProfile,
  getPortalCallProfileBySlug,
  listPortalCallProfiles,
  buildPortalCallVaultScouting,
  buildCallNote,
  fanPortalStatus,
  roomForPlayer,
};
