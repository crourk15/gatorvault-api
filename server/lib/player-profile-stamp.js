/**
 * Prepared-meal player profiles — durable dossier stamps with live RPM overlay.
 *
 * Dossier (identity, War Room vault scouting, tape, ranks, competing schools, etc.)
 * is stamped ahead of time. On3/RPM odds stay live on every GET.
 *
 * Surfaces:
 * - 2027 commits / 2028 prospects → full-profile stamps
 * - Roster (team) → already prepared via server/data/roster/players.json (resolve path)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const requireFromHere = createRequire(__filename);
const { resolveRecruitingDataDir, BUNDLE_DIR } = require('./recruiting-data-dir');

const BUNDLE_STAMP_DIR = path.join(__dirname, '..', 'data', 'player-profiles', 'stamps');

function parseUfPct(raw) {
  if (raw == null || !Number.isFinite(Number(raw))) return null;
  const num = Number(raw);
  if (!(num > 0)) return null;
  // Legacy unit-interval odds (0.58 → 58). Integer 1 is 1% RPM, never ×100 → 100
  // (Gabriel Field poison after residual hydrate wrote ufRpmPct: 1).
  if (num < 1) return Math.min(100, Math.max(1, Math.round(num * 100)));
  return Math.min(100, Math.round(num));
}

/**
 * On3 / Field RPM — percentage points only.
 * Never treat residual 1% as fraction→100% (profile Field / On3 Florida poison).
 */
function parseRpmPct(raw) {
  if (raw == null || !Number.isFinite(Number(raw))) return null;
  const num = Number(raw);
  if (num <= 0) return null;
  if (num > 100) return 100;
  if (num < 1) return Math.max(1, Math.round(num));
  return Math.round(num);
}

function floridaShareFromTopTeams(teams) {
  if (!Array.isArray(teams) || !teams.length) return null;
  try {
    const { ufRpmFromTopTeams, detectTopTeamsPctScale, teamPct } = require('./on3-board-hydrate');
    const soft = ufRpmFromTopTeams(teams, 2028, { minPct: 0.5 });
    if (soft != null && Number.isFinite(soft) && soft > 0) {
      return soft < 1 ? Math.max(1, Math.round(soft)) : Math.round(soft);
    }
    const scale = detectTopTeamsPctScale(teams);
    const fl = teams.find((row) => {
      const name = String(row?.team?.name || row?.team?.fullName || row?.name || '');
      return /\bflorida\b|\bgators\b/i.test(name) && !/florida state|south florida/i.test(name);
    });
    if (!fl) return null;
    const pct = teamPct(fl, scale);
    if (pct == null || !Number.isFinite(pct) || pct <= 0) return null;
    return pct < 1 ? Math.max(1, Math.round(pct)) : Math.round(pct);
  } catch {
    return null;
  }
}

function peersFromTopTeams(teams) {
  if (!Array.isArray(teams) || !teams.length) return [];
  try {
    const { detectTopTeamsPctScale, teamPct } = require('./on3-board-hydrate');
    const scale = detectTopTeamsPctScale(teams);
    const out = [];
    for (const row of teams) {
      const name = String(row?.team?.name || row?.team?.fullName || row?.name || '').trim();
      if (!name) continue;
      if (/\bflorida\b|\bgators\b/i.test(name) && !/florida state|south florida/i.test(name)) {
        continue;
      }
      const pct = teamPct(row, scale);
      if (pct == null || !Number.isFinite(pct) || pct < 5) continue;
      out.push({ school: name, pct: Math.round(pct * 10) / 10 });
    }
    return out.sort((a, b) => b.pct - a.pct).slice(0, 8);
  } catch {
    return [];
  }
}

function resolveLiveRpmPct(recruiting, competingSchools) {
  const storeRpm = parseRpmPct(recruiting?.ufRpmPct);
  const boardRpm = floridaShareFromTopTeams(recruiting?.topTeams || recruiting?.on3TopTeams);
  const peers = Array.isArray(competingSchools) ? competingSchools : [];
  const topRival = [...peers]
    .filter((c) => {
      const n = String(c?.school || c?.name || '');
      return n && !(/\bflorida\b|\bgators\b/i.test(n) && !/florida state|south florida/i.test(n));
    })
    .sort((a, b) => Number(b.pct) - Number(a.pct))[0];
  const topRivalPct = topRival ? Number(topRival.pct) : 0;

  let rpm = boardRpm != null ? boardRpm : storeRpm;
  if (boardRpm != null && storeRpm != null && storeRpm >= 40 && boardRpm + 25 < storeRpm) {
    rpm = boardRpm;
  }
  // Rival owns the board — never keep a locked Florida Field/On3 % (Gabriel Miami ~94).
  if (
    rpm != null &&
    rpm >= 40 &&
    topRivalPct >= 12 &&
    topRivalPct > rpm
  ) {
    rpm = boardRpm != null ? boardRpm : Math.max(1, Math.round(100 - topRivalPct));
  }
  if (
    rpm != null &&
    rpm >= 40 &&
    topRivalPct >= 55 &&
    topRivalPct > rpm
  ) {
    rpm = boardRpm != null ? boardRpm : Math.max(1, Math.round(100 - topRivalPct));
  }
  return rpm;
}

function isFloridaSchool(value) {
  return /\bflorida\b|\bgators\b|\buf\b/i.test(String(value || ''));
}

/** School named in "committed to X" copy. Null when the line is not a pledge. */
function commitSchoolInNote(note) {
  const text = String(note || '');
  const match = text.match(/committed to\s+([^—–\-.\n]+)/i);
  if (!match) return null;
  return match[1].replace(/\s+/g, ' ').trim();
}

/** True when a bio still pledges the player to a school other than Florida. */
function noteSaysNonFloridaCommit(note) {
  const text = String(note || '').trim();
  if (!text) return false;
  const school = commitSchoolInNote(text);
  if (school) return !isFloridaSchool(school);
  return /flip watch/i.test(text) && !isFloridaSchool(text);
}

function floridaCommitBio(recruiting) {
  const note = String(recruiting?.profileNote || '').trim();
  if (note && !noteSaysNonFloridaCommit(note)) return note;
  const skinny = String(recruiting?.skinny || '').trim();
  if (skinny && !noteSaysNonFloridaCommit(skinny)) return skinny;
  return 'Committed to Florida.';
}

/**
 * Replace a stamped "committed to Texas" (or other non-Florida) bio once the
 * live row is a Florida commit. Leaves real Florida bios and other pledges.
 */
function isDecommittedRecruiting(recruiting) {
  return String(recruiting?.status || '').toLowerCase() === 'decommitted';
}

function healStaleFloridaCommitNote(note, recruiting) {
  if (isDecommittedRecruiting(recruiting)) {
    const text = String(note || '');
    if (/committed to florida/i.test(text) && !/decommit/i.test(text)) {
      const fresh = String(recruiting?.profileNote || recruiting?.skinny || '').trim();
      if (fresh && /decommit/i.test(fresh)) return fresh;
      return 'Decommitted from Florida.';
    }
    return note ?? null;
  }
  if (!isFloridaSchool(recruiting?.committedTo)) return note ?? null;
  if (!noteSaysNonFloridaCommit(note)) {
    const existing = String(note || '').trim();
    if (existing) return existing;
    return floridaCommitBio(recruiting);
  }
  return floridaCommitBio(recruiting);
}

function healSignalCommitNote(signal, recruiting) {
  if (!signal || typeof signal !== 'object') return signal;
  const value =
    signal.signalValue && typeof signal.signalValue === 'object'
      ? signal.signalValue
      : signal.value && typeof signal.value === 'object'
        ? signal.value
        : null;
  if (!value) return signal;
  const note = value.note || value.message;
  if (!noteSaysNonFloridaCommit(note)) return signal;
  const nextNote = floridaCommitBio(recruiting);
  const nextValue = { ...value, note: nextNote };
  if (value.message && noteSaysNonFloridaCommit(value.message)) nextValue.message = nextNote;
  if (signal.signalValue) return { ...signal, signalValue: nextValue };
  return { ...signal, value: nextValue };
}

function durableStampDir() {
  try {
    const base = resolveRecruitingDataDir();
    // Prefer sibling of recruiting data: /var/data/player-profiles/stamps
    if (path.resolve(base) !== path.resolve(BUNDLE_DIR)) {
      return path.join(path.dirname(base), 'player-profiles', 'stamps');
    }
  } catch {
    /* fall through */
  }
  return BUNDLE_STAMP_DIR;
}

function stampCandidates(slug) {
  const key = String(slug || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-');
  if (!key) return [];
  const name = `${key}.json`;
  return [path.join(durableStampDir(), name), path.join(BUNDLE_STAMP_DIR, name)];
}

/** Strip live odds before writing so stamps never bake stale RPM. */
function stripLiveRpmFields(profile) {
  if (!profile || typeof profile !== 'object') return profile;
  const doc = { ...profile };
  if (doc.player && typeof doc.player === 'object') {
    const player = { ...doc.player };
    delete player.ufRpmPct;
    // Fit is scheme match — never bake On3 UF% into ufFitScore.
    // If stamped Fit equals a probability-shaped field, drop it for live rebuild.
    const fit = Number(player.ufFitScore);
    const gf = Number(doc.futurecastSummary?.gvProbability);
    const uf = Number(doc.futurecastSummary?.ufProbability);
    if (
      Number.isFinite(fit) &&
      fit > 0 &&
      ((Number.isFinite(uf) && fit === Math.round(uf)) ||
        (Number.isFinite(gf) && fit === Math.round(gf)))
    ) {
      delete player.ufFitScore;
    }
    // Keep committed 100s in stamp for Florida commits; live overlay re-asserts.
    doc.player = player;
  }
  if (doc.futurecastSummary && typeof doc.futurecastSummary === 'object') {
    const summary = { ...doc.futurecastSummary };
    // Preserve gvProbability / fit / movement from dossier; clear On3 RPM slots.
    delete summary.on3UfProbability;
    // ufProbability on underclassmen is often the RPM display field — clear for live overlay.
    // Keep gvProbability when present.
    if (summary.gvProbability != null) {
      summary.ufProbability = summary.gvProbability;
    } else if (!isFloridaSchool(doc.player?.committedTo)) {
      delete summary.ufProbability;
    }
    doc.futurecastSummary = summary;
  }
  doc.stampMeta = {
    ...(doc.stampMeta && typeof doc.stampMeta === 'object' ? doc.stampMeta : {}),
    rpmStripped: true,
    stampedAt: new Date().toISOString(),
  };
  return doc;
}

function readStamp(slug) {
  for (const filePath of stampCandidates(slug)) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const doc = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (doc && typeof doc === 'object' && doc.player) return doc;
    } catch {
      /* try next */
    }
  }
  return null;
}

function writeStamp(slug, profile, opts = {}) {
  const key = String(slug || '')
    .trim()
    .toLowerCase();
  if (!key || !profile || typeof profile !== 'object') return false;
  const cleaned = stripLiveRpmFields(profile);
  const profileKind = opts.profileKind || cleaned.stampMeta?.profileKind || inferProfileKind(cleaned);
  cleaned.stampMeta = {
    ...(cleaned.stampMeta || {}),
    slug: key,
    profileKind,
    stampedAt: new Date().toISOString(),
  };
  const targets = [path.join(durableStampDir(), `${key}.json`)];
  // Also write bundle when explicitly requested (seed generation / CI).
  if (opts.writeBundle) {
    targets.push(path.join(BUNDLE_STAMP_DIR, `${key}.json`));
  }
  let wrote = false;
  for (const filePath of targets) {
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(cleaned), 'utf8');
      wrote = true;
    } catch (err) {
      console.warn('[profile-stamp] write failed', filePath, err.message);
    }
  }
  return wrote;
}

function inferProfileKind(profile) {
  const status = String(profile?.player?.status || '').toUpperCase();
  if (status === 'PORTAL') return 'portal-call';
  const year = Number(profile?.player?.classYear || profile?.player?.class_year || 0);
  const committed = String(profile?.player?.committedTo || '');
  if (year === 2027 || (year > 0 && year <= 2027 && isFloridaSchool(committed))) {
    return 'commit-2027';
  }
  if (year >= 2028) return 'prospect-2028';
  if (String(profile?.source || '') === 'roster') return 'roster';
  return 'prospect';
}

function pickRankNumber(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Heal ufFitScore so On3 UF% / RPM never displays as Scheme Fit.
 * Prefers recruiting.fitScore, then evidence-backed Fit, else keeps stamp Fit
 * only when it is not identical to live RPM.
 */
function resolveLiveUfFitScore(player, recruiting, rpm) {
  const storeFitRaw = Number(recruiting?.fitScore);
  const storeFit =
    Number.isFinite(storeFitRaw) && storeFitRaw > 0 && storeFitRaw <= 100
      ? Math.round(storeFitRaw)
      : null;
  // Never treat store Fit as valid when it is clearly the RPM number.
  const storeFitOk = storeFit != null && (rpm == null || storeFit !== rpm) ? storeFit : null;

  const stampedRaw = Number(player?.ufFitScore);
  const stamped =
    Number.isFinite(stampedRaw) && stampedRaw > 0 && stampedRaw <= 100
      ? Math.round(stampedRaw)
      : null;
  const stampedPoisoned = stamped != null && rpm != null && stamped === rpm;

  if (storeFitOk != null) return storeFitOk;

  if (!stampedPoisoned && stamped != null) return stamped;

  try {
    const { resolveEvidenceBackedFitScore } = require('./scheme-fit-evidence');
    const resolved = resolveEvidenceBackedFitScore({
      slug: player?.slug,
      pos: player?.position || player?.pos || recruiting?.pos || recruiting?.position,
      fitScore: storeFitOk,
      ufFitScore: storeFitOk,
    });
    if (resolved?.fitScore != null) return resolved.fitScore;
  } catch {
    /* optional */
  }
  return null;
}

/**
 * Cheap live garnish — On3 Industry ranks + RPM (+ locked commits).
 * Dossier narrative body stays stamped; rank/rating/odds refresh every GET.
 */
function overlayLiveRpm(profile, recruiting) {
  if (!profile || typeof profile !== 'object') return profile;
  const committedTo =
    recruiting?.committedTo ?? profile.player?.committedTo ?? profile.player?.committed_to ?? null;
  const ufCommit = isFloridaSchool(committedTo);

  // Prefer live On3 topTeams peers over stale stamp comps (Gabriel Miami 28.9 → 94).
  const livePeers = peersFromTopTeams(recruiting?.topTeams || recruiting?.on3TopTeams);
  let competingSchools = Array.isArray(profile.competingSchools) ? [...profile.competingSchools] : [];
  if (livePeers.length) {
    const stampTop = Math.max(0, ...competingSchools.map((s) => Number(s?.pct) || 0));
    const liveTop = Number(livePeers[0]?.pct) || 0;
    if (!competingSchools.length || liveTop + 15 >= stampTop) {
      competingSchools = livePeers.map((s, i) => ({
        school: s.school,
        rankNow: i + 1,
        rankPrior: null,
        delta: 0,
        volatilityBoost: 0,
        pct: s.pct,
      }));
    }
  }
  // Florida lock on live topTeams (Bubba 98) with only residual peers —
  // do not keep a stale stamp board (Georgia 40 / Auburn 16).
  const liveFl =
    floridaShareFromTopTeams(recruiting?.topTeams || recruiting?.on3TopTeams) ||
    parseRpmPct(recruiting?.ufRpmPct);
  const stampRivalMax = Math.max(0, ...competingSchools.map((s) => Number(s?.pct) || 0));
  if (liveFl != null && liveFl >= 70 && stampRivalMax + 40 < liveFl) {
    competingSchools = livePeers.map((s, i) => ({
      school: s.school,
      rankNow: i + 1,
      rankPrior: null,
      delta: 0,
      volatilityBoost: 0,
      pct: s.pct,
    }));
  }

  const rpm = ufCommit ? 100 : resolveLiveRpmPct(recruiting, competingSchools);

  const player = { ...(profile.player || {}) };
  if (rpm != null) player.ufRpmPct = rpm;
  if (committedTo) player.committedTo = committedTo;

  // Durable stamps can keep an old high school (Royal → IMG Academy) after a flip.
  if (ufCommit && recruiting?.verifiedCommit === true) {
    const { schoolIsCollegePledge } = require('./recruiting-placeholder-school');
    const hs = String(recruiting.highSchool || recruiting.school || '').trim();
    if (hs && !schoolIsCollegePledge(hs)) player.highSchool = hs;
    const city = recruiting.hometownCity
      ? String(recruiting.hometownCity).split(',')[0].trim()
      : '';
    if (city) player.hometown = city;
    const state = String(recruiting.hometownState || recruiting.state || '').trim();
    if (/^[A-Za-z]{2}$/.test(state)) player.state = state.toUpperCase();
  }

  // Live On3 Industry Consensus — stamps bake ranks and go stale (Wright #208 vs #1).
  const natl = pickRankNumber(recruiting?.natlRank ?? recruiting?.nationalRank);
  const posRank = pickRankNumber(recruiting?.posRank ?? recruiting?.positionRank);
  const stateRank = pickRankNumber(recruiting?.stateRank);
  const rating = pickRankNumber(recruiting?.rating ?? recruiting?.displayRating ?? recruiting?.compositeRating);
  const stars = pickRankNumber(recruiting?.stars ?? recruiting?.consensusStars);
  if (natl != null) player.rankingNational = natl;
  if (posRank != null) player.rankingPosition = posRank;
  if (stateRank != null) player.rankingState = stateRank;
  if (rating != null) player.compositeRating = rating;
  if (stars != null && stars > 0) player.stars = stars;

  // Scheme Fit ≠ On3 UF%. Heal stamps that baked RPM into ufFitScore (e.g. Josiah Taylor 99).
  if (!ufCommit) {
    player.ufFitScore = resolveLiveUfFitScore(player, recruiting, rpm);
  } else if (player.ufFitScore == null || !(Number(player.ufFitScore) > 0)) {
    player.ufFitScore = 100;
  }

  let highSchoolProfile =
    profile.highSchoolProfile && typeof profile.highSchoolProfile === 'object'
      ? { ...profile.highSchoolProfile }
      : null;
  if (highSchoolProfile) {
    const stats = {
      ...(highSchoolProfile.stats && typeof highSchoolProfile.stats === 'object'
        ? highSchoolProfile.stats
        : {}),
    };
    if (natl != null) stats.natlRank = natl;
    if (posRank != null) stats.posRank = posRank;
    if (stateRank != null) stats.stateRank = stateRank;
    if (rating != null) stats.rating = rating;
    if (stars != null && stars > 0) stats.stars = stars;
    highSchoolProfile = { ...highSchoolProfile, stats };
    if (ufCommit) {
      highSchoolProfile = {
        ...highSchoolProfile,
        recruitingNotes: healStaleFloridaCommitNote(highSchoolProfile.recruitingNotes, {
          ...(recruiting || {}),
          committedTo,
        }),
      };
    }
  }

  let signals = Array.isArray(profile.signals) ? profile.signals : null;
  if (ufCommit && signals) {
    signals = signals.map((row) =>
      healSignalCommitNote(row, { ...(recruiting || {}), committedTo })
    );
  }

  let futurecastSummary =
    profile.futurecastSummary && typeof profile.futurecastSummary === 'object'
      ? { ...profile.futurecastSummary }
      : null;

  if (ufCommit) {
    futurecastSummary = {
      ...(futurecastSummary || {}),
      ufProbability: 100,
      on3UfProbability: 100,
      gvProbability: futurecastSummary?.gvProbability ?? 100,
      predictedSchool: 'Florida',
      movementDelta: futurecastSummary?.movementDelta ?? null,
      fitScore: futurecastSummary?.fitScore ?? player.ufFitScore ?? 100,
      volatilityScore: futurecastSummary?.volatilityScore ?? 0,
    };
  } else if (rpm != null) {
    const rivalMax = Math.max(0, ...competingSchools.map((s) => Number(s?.pct) || 0));
    const summaryFitRaw = Number(futurecastSummary?.fitScore);
    const summaryFitPoisoned =
      Number.isFinite(summaryFitRaw) && Math.round(summaryFitRaw) === rpm;
    const topSchool = [...competingSchools].sort((a, b) => Number(b.pct) - Number(a.pct))[0];
    futurecastSummary = {
      ...(futurecastSummary || {
        predictedSchool: null,
        movementDelta: null,
        volatilityScore: null,
      }),
      on3UfProbability: rpm,
      // On3 panel prefers RPM; keep GV from stamp when present.
      ufProbability: rpm,
      gvProbability: futurecastSummary?.gvProbability ?? null,
      // Scheme Fit from healed player — never mirror RPM.
      fitScore: summaryFitPoisoned ? player.ufFitScore : futurecastSummary?.fitScore ?? player.ufFitScore,
      // Heal stale stamps that crowned a legacy rival over live UF RPM —
      // or crowned Florida when a rival clearly owns the industry board.
      ...(rpm >= rivalMax && rivalMax < 55
        ? { predictedSchool: 'Florida' }
        : rivalMax >= 55 && rpm + 15 < rivalMax
          ? { predictedSchool: topSchool?.school || futurecastSummary?.predictedSchool || null }
          : {}),
    };
  }

  return {
    ...profile,
    player,
    competingSchools,
    ...(highSchoolProfile ? { highSchoolProfile } : {}),
    ...(signals ? { signals } : {}),
    futurecastSummary,
    lastUpdated: new Date().toISOString(),
    servedFrom: 'stamp',
    rpmLive: true,
    ranksLive: natl != null || posRank != null || stateRank != null || rating != null,
  };
}

async function loadLiveRecruiting(slug) {
  // Stamp overlay only needs RPM / identity from the local store. Hitting
  // Supabase (or the TS fallback) on every visitor-list prefetch is the
  // 45s stampede when Game Week opens 20+ profile links at once.
  try {
    const store = require('./recruiting-store');
    if (typeof store.findBySlug === 'function') {
      const local = store.findBySlug(slug);
      if (local) return local;
    }
  } catch {
    /* fall through */
  }
  try {
    // TS module — available when server boots with tsx / compiled path.
    const { getRecruitingPlayerBySlug } = requireFromHere('../api/players/recruiting-fallback');
    return await getRecruitingPlayerBySlug(slug);
  } catch {
    try {
      const store = require('./recruiting-player-store');
      if (typeof store.getBySlug === 'function') return store.getBySlug(slug);
      if (typeof store.getPlayerBySlug === 'function') return store.getPlayerBySlug(slug);
    } catch {
      /* ignore */
    }
  }
  return null;
}

/** Serve stamped dossier + live RPM. Returns null when no stamp. */

function isPearlVaultScouting(vault) {
  if (!vault || typeof vault !== 'object') return false;
  const evaluation = String(vault.evaluation || '').trim();
  const comparison = String(vault.comparison || '').trim();
  const projection = String(vault.projection || '').trim();
  const strengths = Array.isArray(vault.strengths)
    ? vault.strengths.map((s) => String(s || '').trim()).filter(Boolean)
    : [];
  return Boolean(evaluation && comparison && projection && strengths.length >= 3);
}

function scrubStampedVaultScouting(card) {
  if (!card || typeof card !== 'object') return card;
  try {
    const { scrubFanVaultCopy } = require('./recruiting-intel-quality');
    const scrub = (value) => (value == null ? value : scrubFanVaultCopy(String(value)));
    return {
      ...card,
      evaluation: scrub(card.evaluation),
      comparison: scrub(card.comparison),
      projection: scrub(card.projection),
      schemeFit: scrub(card.schemeFit),
      strengths: Array.isArray(card.strengths) ? card.strengths.map((row) => scrub(row)) : card.strengths,
    };
  } catch {
    return card;
  }
}

function resolveVaultScoutingForStamp(slug, stampVault) {
  try {
    const warRoom = require('./war-room-store');
    const { getVaultScoutingForSlug } = require('./recruiting-hub-elite');
    const key = String(slug || '').trim().toLowerCase();
    const bd = warRoom.getBreakdownBySlug(key);
    const quality = require('./recruiting-intel-quality');
    const provisional = !!bd && quality.isProvisionalVaultCard?.(bd);
    const live = getVaultScoutingForSlug(key);
    if (live) return live;
    // Hide provisional drafts even if an older stamp still has a pearl-shaped card.
    if (provisional) return null;
    // Film-desk clobber recovery: keep stamped Pearl when War Room was wiped.
    if (isPearlVaultScouting(stampVault)) return scrubStampedVaultScouting(stampVault);
    return null;
  } catch {
    return isPearlVaultScouting(stampVault) ? scrubStampedVaultScouting(stampVault) : null;
  }
}

function stampPlayerPayload(stamp) {
  return stamp?.player && typeof stamp.player === 'object' ? stamp.player : null;
}

/** True when a prepared-meal stamp no longer matches the live/slug identity. */
function isPoisonedStamp(slug, stamp, recruiting = null) {
  const key = String(slug || '')
    .trim()
    .toLowerCase();
  if (!key || !stamp || typeof stamp !== 'object') return false;
  try {
    const { hasSlugNameFirstMismatch } = require('./recruit-identity-collision');
    const stamped = stampPlayerPayload(stamp) || {};
    const stampedName =
      stamped.fullName || stamped.name || stamped.playerName || '';
    if (
      hasSlugNameFirstMismatch({
        slug: key,
        name: stampedName,
        fullName: stampedName,
      })
    ) {
      return true;
    }
    if (recruiting && typeof recruiting === 'object') {
      const liveName = recruiting.name || recruiting.fullName || recruiting.playerName || '';
      const liveYear = Number(recruiting.classYear || recruiting.year || 0);
      const stampYear = Number(stamped.classYear || stamped.year || 0);
      if (
        liveName &&
        hasSlugNameFirstMismatch({
          slug: key,
          name: liveName,
          fullName: liveName,
        }) === false &&
        hasSlugNameFirstMismatch({
          slug: key,
          name: stampedName,
          fullName: stampedName,
        })
      ) {
        return true;
      }
      // Live recruit first-name disagrees with stamped first-name (Jamarcus vs Kamarion).
      if (liveName && stampedName) {
        const liveFirst = String(liveName).trim().split(/\s+/)[0].toLowerCase();
        const stampFirst = String(stampedName).trim().split(/\s+/)[0].toLowerCase();
        if (liveFirst && stampFirst && liveFirst !== stampFirst) return true;
      }
      if (liveYear > 0 && stampYear > 0 && liveYear !== stampYear) return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

function deleteStamp(slug) {
  const key = String(slug || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-');
  if (!key) return { deleted: 0, paths: [] };
  const paths = [];
  let deleted = 0;
  for (const filePath of stampCandidates(key)) {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        deleted += 1;
        paths.push(filePath);
      }
    } catch {
      /* ignore */
    }
  }
  return { deleted, paths };
}

async function getStampedFullProfile(slug) {
  const key = String(slug || '')
    .trim()
    .toLowerCase();
  if (!key) return null;
  const stamp = readStamp(key);
  if (!stamp) return null;
  const recruiting = await loadLiveRecruiting(key);
  if (isPoisonedStamp(key, stamp, recruiting)) {
    try {
      deleteStamp(key);
      console.warn('[profile-stamp] purged poisoned stamp', key, {
        stampedName: stamp?.player?.fullName || stamp?.player?.name || null,
        liveName: recruiting?.name || recruiting?.fullName || null,
      });
    } catch {
      /* ignore */
    }
    return null;
  }
  const out = overlayLiveRpm(stamp, recruiting);
  out.vaultScouting = resolveVaultScoutingForStamp(key, stamp.vaultScouting);
  return out;
}

function listVisitorStampSlugs() {
  try {
    const visitors = require('../data/schedule/game-visitors-2026.json');
    const slugs = new Set();
    for (const game of visitors.games || []) {
      for (const slug of game.slugs || []) {
        const key = String(slug || '')
          .trim()
          .toLowerCase();
        if (key) slugs.add(key);
      }
    }
    return [...slugs];
  } catch {
    return [];
  }
}

function listPortalCallStampSlugs() {
  try {
    const { listPortalCallProfiles } = require('./portal-call-profiles');
    return (listPortalCallProfiles() || [])
      .map((row) =>
        String(row && row.slug ? row.slug : '')
          .trim()
          .toLowerCase()
      )
      .filter(Boolean);
  } catch {
    return [];
  }
}

function listAllowlistStampSlugs() {
  const { ALLOWLIST_2027, ALLOWLIST_2028 } = require('./recruiting-target-allowlist');
  const slugs = new Set();
  for (const s of ALLOWLIST_2027 || []) slugs.add(String(s).toLowerCase());
  for (const s of ALLOWLIST_2028 || []) slugs.add(String(s).toLowerCase());
  for (const s of listVisitorStampSlugs()) slugs.add(s);
  for (const s of listPortalCallStampSlugs()) slugs.add(s);
  return [...slugs];
}

function listRosterStampSlugs() {
  try {
    const roster = require('./roster-store');
    return (roster.loadPlayers() || [])
      .map((p) => String(p.slug || '').toLowerCase())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** Targets for prepared meals: 2027 commits + 2028 prospects (+ optional roster index). */
function listPreparedMealSlugs(opts = {}) {
  const includeRoster = opts.includeRoster === true;
  const slugs = new Set(listAllowlistStampSlugs());
  if (includeRoster) {
    for (const s of listRosterStampSlugs()) slugs.add(s);
  }
  return [...slugs];
}

function stampExists(slug) {
  return stampCandidates(slug).some((p) => {
    try {
      return fs.existsSync(p);
    } catch {
      return false;
    }
  });
}

function getStampCoverage(opts = {}) {
  const slugs = listPreparedMealSlugs(opts);
  let present = 0;
  for (const slug of slugs) {
    if (stampExists(slug)) present += 1;
  }
  return {
    total: slugs.length,
    present,
    missing: slugs.length - present,
    coveragePct: slugs.length ? Math.round((present / slugs.length) * 1000) / 10 : 0,
  };
}

module.exports = {
  BUNDLE_STAMP_DIR,
  durableStampDir,
  parseUfPct,
  parseRpmPct,
  stripLiveRpmFields,
  readStamp,
  writeStamp,
  deleteStamp,
  isPoisonedStamp,
  overlayLiveRpm,
  noteSaysNonFloridaCommit,
  healStaleFloridaCommitNote,
  getStampedFullProfile,
  listVisitorStampSlugs,
  listAllowlistStampSlugs,
  listPortalCallStampSlugs,
  listRosterStampSlugs,
  listPreparedMealSlugs,
  stampExists,
  getStampCoverage,
  inferProfileKind,
};
