/**
 * Recruiting Hub Elite — payload builders for /api/recruiting/hub/*
 */
const store = require('./recruiting-store');
const { enrichBoard } = require('./recruiting-board-enrich');
const { effectiveStars } = require('./recruiting-target-filters');

/** Fixed coach rooms for Position Room Snapshot — always shown. */
const COACH_ROOMS = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'EDGE', 'LB', 'CB', 'S'];

function playerPos(player) {
  return player.position || player.pos || '—';
}

function normalizePos(raw) {
  const p = String(raw || '').toUpperCase().trim();
  // OL room: OT + IOL (OG/C) together — never orphan OT-only.
  if (p === 'OT' || p === 'OG' || p === 'C' || p === 'IOL' || p === 'OL') return 'OL';
  // EDGE stays its own room (DE → EDGE). Interior DL only for DL.
  if (p === 'EDGE' || p === 'DE') return 'EDGE';
  if (p === 'DT' || p === 'NT' || p === 'DL') return 'DL';
  return p || '—';
}

function rawOlBucket(raw) {
  const p = String(raw || '').toUpperCase().trim();
  if (p === 'OT') return 'OT';
  if (p === 'IOL' || p === 'OG' || p === 'C') return 'IOL';
  return null;
}

function parseUfPct(raw) {
  if (raw == null || !Number.isFinite(Number(raw))) return 0;
  const num = Number(raw);
  return Math.min(100, Math.max(0, Math.round(num <= 1 ? num * 100 : num)));
}

function trendDisplay(trend) {
  if (trend === 'up') return 'Rising';
  if (trend === 'down') return 'Falling';
  return 'Stable';
}

function trendFromDelta(delta) {
  if (delta > 0) return 'up';
  if (delta < 0) return 'down';
  return 'stable';
}

function blueChipPct(players) {
  if (!players.length) return null;
  const blue = players.filter((p) => (effectiveStars(p) || 0) >= 4).length;
  return Math.round((blue / players.length) * 100);
}

function avgRating(players) {
  const ratings = players
    .map((p) => p.rating ?? p.displayRating ?? p.vaultGrade)
    .filter((v) => v != null && Number.isFinite(Number(v)) && Number(v) > 0);
  if (!ratings.length) return null;
  return ratings.reduce((sum, v) => sum + Number(v), 0) / ratings.length;
}

function formatRating(raw) {
  if (raw == null || !Number.isFinite(Number(raw))) return '—';
  const n = Number(raw);
  return n <= 1 ? (n * 100).toFixed(2) : n.toFixed(1);
}

function formatRank(rank) {
  if (rank == null || !Number.isFinite(Number(rank))) return '—';
  return `#${rank}`;
}

function formatCommitDate(player) {
  if (!player.commitDate) return 'Recently';
  const d = new Date(player.commitDate);
  if (Number.isNaN(d.getTime())) return String(player.commitDate);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function commitStatusBadge(player) {
  if (player.headliner) return 'Headliner';
  const stars = effectiveStars(player) || 0;
  if (stars >= 5) return 'Locked';
  if (stars >= 4) return 'Solid';
  return undefined;
}

const {
  isGenericBeatArticle,
  isCompositeBio,
  firstVerifiedIntel,
  verifiedStrengthsList,
  isVerifiedScoutingTrait,
} = require('./recruiting-intel-quality');

const RANK_LINE_SEP = ' | ';

function hometownLabel(player) {
  const school = String(player.school || player.fromSchool || '').trim();
  const city = String(player.hometownCity || player.city || '').trim();
  const state = String(player.state || player.hometownState || player.st || '').trim();
  // Prefer city + state under the name (where they're from).
  if (city && state) return `${city}, ${state}`;
  if (city) return city;
  if (school && state && !school.includes(state)) return `${school}, ${state}`;
  if (school) return school;
  if (state) return state;
  return '';
}

/**
 * Line under the player name: stars · position · hometown · natl / pos / state ranks.
 * Example: 5★ IOL · Coatesville, PA · #3 natl · #1 IOL · #1 PA
 */
function buildCommitMetaLine(player) {
  const pos = playerPos(player);
  const stars = effectiveStars(player) || 0;
  const parts = [];
  if (stars) parts.push(`${stars}★ ${pos}`);
  else if (pos && pos !== '—') parts.push(pos);

  const home = hometownLabel(player);
  if (home) parts.push(home);

  const natl = player.natlRank ?? player.natl;
  const posRank = player.posRank;
  const stateRank = player.stateRank;
  const state = String(player.state || player.hometownState || player.st || '').trim().toUpperCase();

  if (natl != null && natl !== '' && Number(natl) > 0) parts.push(`#${natl} natl`);
  if (posRank != null && posRank !== '' && Number(posRank) > 0) {
    parts.push(pos && pos !== '—' ? `#${posRank} ${pos}` : `#${posRank} pos`);
  }
  if (stateRank != null && stateRank !== '' && Number(stateRank) > 0) {
    parts.push(state ? `#${stateRank} ${state}` : `#${stateRank} state`);
  }

  return parts.join(' · ') || fallbackCommitBlurb(player);
}

function fallbackCommitBlurb(player) {
  const pos = playerPos(player);
  const stars = effectiveStars(player) || 0;
  const parts = [];
  if (stars) parts.push(`${stars}-star ${pos}`);
  const natl = player.natlRank ?? player.natl;
  if (natl != null) parts.push(`#${natl} natl`);
  const state = player.stateRank;
  if (state != null) parts.push(`#${state} in state`);
  if (player.school) parts.push(String(player.school).trim());
  if (parts.length) return parts.join(RANK_LINE_SEP);
  return `NATL ${formatRank(natl)}${RANK_LINE_SEP}POS ${formatRank(player.posRank)} (${pos})`;
}

/** Escape a name for safe RegExp use. */
function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Strip leading "Lastname …" / "Name shows…" noise for tighter card copy. */
function polishScoutingSentence(text, playerName) {
  let s = String(text || '').trim();
  if (!s) return '';
  const name = String(playerName || '').trim();
  const last = name.split(/\s+/).filter(Boolean).pop() || '';
  if (name) {
    s = s.replace(new RegExp(`^${escapeRegExp(name)}\\s+`, 'i'), '');
  }
  if (last && last.length > 2) {
    s = s.replace(new RegExp(`^${escapeRegExp(last)}\\s+`, 'i'), '');
  }
  // Re-capitalize after stripping the name.
  if (s) s = s.charAt(0).toUpperCase() + s.slice(1);
  return s.trim();
}

function withVaultLabel(label, body) {
  const text = String(body || '').trim();
  if (!text) return null;
  const re = new RegExp(`^vault\\s+${escapeRegExp(label)}\\b`, 'i');
  if (re.test(text)) return text;
  return `Vault ${label} — ${text}`;
}

/**
 * Fan-facing commit skinny — same surface for every class year (2026/2027/2028).
 * Short commit announcement only. Film eval / Vault Comp / Projection live on
 * the player profile Vault Scouting section — never as a mini-eval on the card.
 */
function buildCommitFanSkinny(player) {
  const name = String(player.name || 'This commit').trim();
  const pos = playerPos(player);
  const stars = effectiveStars(player) || 0;
  const home = hometownLabel(player);
  const htWt = String(player.htWt || '').trim();
  const natl = player.natlRank ?? player.natl;
  const posRank = player.posRank;

  const sentences = [];
  let open = `${name} committed to Florida`;
  if (stars) open += ` as a ${stars}-star ${pos}`;
  else if (pos && pos !== '—') open += ` at ${pos}`;
  if (home) open += ` out of ${home}`;
  open += '.';
  sentences.push(open);

  const facts = [];
  if (htWt) facts.push(`Listed at ${htWt}`);
  if (natl != null) facts.push(`#${natl} nationally`);
  if (posRank != null && pos && pos !== '—') facts.push(`#${posRank} among ${pos}s`);
  if (player.inState) facts.push('In-state get');
  if (player.headliner) facts.push('Class headliner');
  if (facts.length) sentences.push(`${facts.join(' · ')}.`);

  if (sentences.length < 2) {
    const bits = [];
    if (stars >= 4) bits.push('A blue-chip addition');
    else if (stars) bits.push(`A ${stars}-star addition`);
    else bits.push('A new piece');
    if (player.inState) bits.push('from inside Florida');
    if (pos && pos !== '—') bits.push(`for the ${pos} room`);
    sentences.push(`${bits.join(' ')}.`);
  }

  return sentences.join(' ') || null;
}

/** Clean Vault Comp line — drop "Name comps to" so the name reads first. */
function formatVaultComp(raw, playerName) {
  let s = String(raw || '').trim();
  if (!s || /^tbd$/i.test(s)) return null;
  s = s.replace(/^vault\s+comp(?:arison)?\s*[—\-:]\s*/i, '');
  const name = String(playerName || '').trim();
  const last = name.split(/\s+/).filter(Boolean).pop() || '';
  if (name) {
    s = s.replace(new RegExp(`^${escapeRegExp(name)}\\s+comps?\\s+to\\s+`, 'i'), '');
  }
  if (last && last.length > 2) {
    s = s.replace(new RegExp(`^${escapeRegExp(last)}\\s+comps?\\s+to\\s+`, 'i'), '');
  }
  s = s.replace(/^comps?\s+to\s+/i, '');
  s = s.trim();
  if (!s) return null;
  // iOS still shows a baked "Comp" label — lead with Vault Comp so the brand lands in the text.
  return withVaultLabel('Comp', s);
}

/** Vault Projection — labeled in-text so iOS (no CSS label) still reads clearly. */
function formatVaultProjection(raw, playerName) {
  let s = String(raw || '').trim();
  if (!s) return null;
  s = s.replace(/^vault\s+projection\s*[—\-:]\s*/i, '');
  s = polishScoutingSentence(s, playerName) || s;
  s = s.replace(/^(?:he|she|they)\s+projects?\s+as\s+/i, '');
  s = s.replace(/^projects?\s+as\s+/i, '');
  if (s) s = s.charAt(0).toUpperCase() + s.slice(1);
  return withVaultLabel('Projection', s);
}

/** Punchier Strengths line under the baked Strengths label. */
function formatVaultStrengths(player) {
  const raw = verifiedStrengthsList(player);
  if (!raw) return null;
  const parts = String(raw)
    .split(/\s*·\s*/)
    .map((part) => polishScoutingSentence(part, player.name))
    .filter(Boolean);
  return parts.length ? parts.join(' · ') : raw;
}

function distinctIntel(primary, playerName, ...candidates) {
  const base = primary ? String(primary).trim() : '';
  for (const c of candidates) {
    if (c == null) continue;
    const s = String(c).trim();
    if (!s || s === base || isGenericBeatArticle(s, playerName)) continue;
    return s;
  }
  return null;
}

function isRankLineBlurb(text, playerName) {
  const s = String(text || '').trim();
  if (!s || s.length > 140) return false;
  return !isGenericBeatArticle(s, playerName);
}

function rankNote(player) {
  // Meta line is the factual subtitle; long skinny belongs in fanStory/skinny.
  return buildCommitMetaLine(player);
}

/** Program trajectory (years 2–4) — staff projection only, never beat-article skinny. */
function verifiedProjection(player) {
  const fromFields = firstVerifiedIntel(
    player,
    ['projection', 'earlyImpact', 'earlyImpactProjection'],
    player.name
  );
  if (fromFields) return fromFields;
  const note = String(player.profileNote || '').trim();
  if (!note) return null;
  const match = note.match(/\b(?:He|She|They)\s+projects?\s+as[^.]+\./i);
  if (match && !isGenericBeatArticle(match[0], player.name)) return match[0].trim();
  return null;
}

/** Insider scouting note — separate from projection; never duplicate rankNote body. */
function verifiedInsiderIntel(player, rankNoteText) {
  const intel = firstVerifiedIntel(
    player,
    ['insiderNotes', 'profileNote', 'notes', 'notePreview', 'evaluatorNotes'],
    player.name
  );
  if (!intel || intel === rankNoteText) return null;
  return intel;
}

function commitMovementLabel(player) {
  if (player.movementDirection === 'up') return 'Trending up';
  if (player.movementDirection === 'down') return 'Trending down';
  return null;
}

function profileUrl(player) {
  const slug = player.slug || String(player.name || '').toLowerCase().replace(/\s+/g, '-');
  return `/vault/recruiting/player/${encodeURIComponent(slug)}`;
}

/**
 * Full Vault scouting for the player profile page (not the front commit card).
 * Evaluation · Vault Player Comp · Vault Projection from War Room / film desk.
 */
function getVaultScoutingForSlug(slug) {
  try {
    const warRoom = require('./war-room-store');
    const quality = require('./recruiting-intel-quality');
    const key = String(slug || '').trim();
    if (!key) return null;
    const bd = warRoom.getBreakdownBySlug(key);
    if (!bd || quality.breakdownIsCorrupt?.(bd, bd.playerName || key)) return null;

    // Never serve board/bio placeholders as Harris-Payne-level Vault Scouting.
    // "Not provisional" in staffNotes must not hide a watched Pearl card.
    if (quality.isProvisionalVaultCard?.(bd)) return null;

    // Lead paragraph = real film take only. Never staffNotes / film-desk meta /
    // On3 bio dumps (those poisoned Asher-style cards with verification copy).
    const evaluation = (() => {
      const candidates = [bd.insiderNotes, bd.recruitingStory]
        .map((s) => String(s || '').trim())
        .filter(Boolean);
      for (const text of candidates) {
        if (quality.isFilmDeskMeta?.(text)) continue;
        if (quality.isCompositeBio?.(text)) continue;
        if (quality.isGenericBeatArticle?.(text, bd.playerName || key)) continue;
        return quality.scrubFanVaultCopy?.(text) || text;
      }
      return null;
    })();
    const comparison = quality.scrubFanVaultCopy?.(String(bd.comparison || '').trim()) || null;
    const projection = quality.scrubFanVaultCopy?.(String(bd.projection || '').trim()) || null;
    const strengths = Array.isArray(bd.strengths)
      ? bd.strengths
          .map((s) => quality.scrubFanVaultCopy?.(String(s || '').trim()) || String(s || '').trim())
          .filter(Boolean)
          .slice(0, 6)
      : [];
    const schemeFit = quality.scrubFanVaultCopy?.(String(bd.schemeFit || '').trim()) || null;

    // Pearl card only — never show a half-empty / On3-bio stub as Vault Scouting.
    if (!evaluation || !comparison || !projection || strengths.length < 3) return null;
    return { evaluation, comparison, projection, strengths, schemeFit };
  } catch {
    return null;
  }
}

async function loadEnrichedBoard(year) {
  const board = await store.getBoard(year);
  return enrichBoard(board, false);
}

function classCommitMetricLabel(year) {
  const calendarYear = new Date().getFullYear();
  return Number(year) <= calendarYear ? 'Signees' : 'Commits';
}

/**
 * Single HS commit universe for ticker + class-overview + commit cards.
 * Uses enrichBoard so home "N commits" cannot drift above the card list.
 */
async function loadHubHsClassCommits(year = 2027) {
  const { filterBlockedRecruits } = require('./recruiting-blocked-players');
  const raw = filterBlockedRecruits(await store.getHubHsCommits(year));
  const { enrichBoard } = require('./recruiting-board-enrich');
  const enriched = enrichBoard({ classYear: year, commits: raw, targets: [], rankings: null }, false);
  const commits = Array.isArray(enriched?.commits) ? enriched.commits : raw;
  return { raw, commits };
}

async function buildHubTicker(year = 2027) {
  // Same commit universe as class-overview / commits cards — avoid 25/26/27 drift.
  const { commits } = await loadHubHsClassCommits(year);
  const rankingsList = await store.getRankings();
  const rankings =
    (rankingsList || []).find((r) => Number(r.classYear) === Number(year)) || null;
  const rank = rankings?.nationalRank;
  const chip = blueChipPct(commits);
  const classLines = [];
  const named = [];
  const countLabel = classCommitMetricLabel(year).toLowerCase();
  const nCommits = commits.length;
  const {
    rankEliteHomeNowLines,
    isThinClassMetricLine,
    isThinFloridaProcessLine,
    isVisitPulseSummary,
    isFreshHomeNowVisit,
    isFreshHomeNowTimestamp,
    isOfferPulseSummary,
    isFreshHomeNowOffer,
    isRivalOnlyOfferLine,
    isPriorGameWeekNowPulse,
    buildHomeNowGameStory,
  } = require('./elite-home-now');

  // One class-metric filler max — rank if we have it, else commit count.
  // Blue chip never paints Home NOW (dashboard metric, not a weekly story).
  if (rank && nCommits >= 5) {
    classLines.push(`${year} class trending nationally — UF at #${rank}`);
  } else if (nCommits >= 5) {
    const label = nCommits === 1 ? countLabel.replace(/s$/i, '') : countLabel;
    classLines.push(`${nCommits} ${label} locked for ${year}`);
  }
  if (chip != null && nCommits >= 5 && !(Number(chip) >= 100 && nCommits <= 2)) {
    const line = `Blue chip % at ${chip}%`;
    if (!isThinClassMetricLine(line) && classLines.length === 0) classLines.push(line);
  }

  const { buildHubMovementFeed } = require('./recruiting-hub-data');
  const feed = await buildHubMovementFeed(year);
  for (const row of feed.slice(0, 16)) {
    if (!row?.summary) continue;
    const { toFanFacingHubSummary, isDeskOpsIntelCopy } = require('./fan-facing-intel-copy');
    const summary = toFanFacingHubSummary(row.summary, { eventType: row.event });
    if (!summary) continue;
    // Stale UOVs/OVs are profile history — not Home NOW.
    if (
      (row.event === 'visit' || isVisitPulseSummary(summary)) &&
      !isFreshHomeNowVisit({
        visitDate: row.visitDate,
        date: row.visitDate || row.date,
        visitStart: row.visitStart,
        timestamp: row.timestamp,
        reportedAt: row.reportedAt,
      })
    ) {
      continue;
    }
    // Stale / undated offers + rival offer spam — not Home NOW.
    const lineProbe = row.name ? `${row.name} — ${summary}` : String(summary);
    if (isRivalOnlyOfferLine(lineProbe)) continue;
    if (row.event === 'offer' || isOfferPulseSummary(summary)) {
      // Florida offer must be a real offer day inside 3 weeks — never rematerialization.
      if (
        !isFreshHomeNowOffer({
          offerDate: row.offerDate,
          date: row.offerDate || row.date,
        })
      ) {
        continue;
      }
    } else if (
      !(row.event === 'visit' || isVisitPulseSummary(summary)) &&
      !isFreshHomeNowTimestamp({
        offerDate: row.offerDate,
        visitDate: row.visitDate,
        visitStart: row.visitStart,
        date: row.date,
        timestamp: row.timestamp,
        reportedAt: row.reportedAt,
      })
    ) {
      // Other named intel: hard 3-week cap (undated drops).
      continue;
    }
    const line = lineProbe;
    if (isDeskOpsIntelCopy(line)) continue;
    if (isThinFloridaProcessLine(line)) continue;
    if (
      isPriorGameWeekNowPulse(line, {
        visitDate: row.visitDate,
        date: row.visitDate || row.date,
        timestamp: row.timestamp,
        reportedAt: row.reportedAt,
      })
    ) {
      continue;
    }
    const { isDeniedVisitTickerLine } = require('./recruiting-visit-scrub');
    if (isDeniedVisitTickerLine(line)) continue;
    if (!named.includes(line)) named.push(line);
  }

  const { buildWeeklyHomeNowLines } = require('./weekly-home-now');
  const weekly = buildWeeklyHomeNowLines();
  const { scrubHubTickerLines } = require('./recruiting-visit-scrub');
  if (weekly.length >= 3) {
    return scrubHubTickerLines(weekly);
  }

  const gameStory = buildHomeNowGameStory();
  const pool = [...named, ...(gameStory ? [gameStory] : []), ...classLines];

  // Named + this-week game first; one class metric fills only if the strip is thin.
  return scrubHubTickerLines(rankEliteHomeNowLines(pool, 6));
}

async function buildHubClassOverview(year = 2027) {
  // Same HS commit list as commit cards + Home NOW ticker (no raw-count drift).
  const [{ commits }, rankingsList] = await Promise.all([
    loadHubHsClassCommits(year),
    store.getRankings(),
  ]);
  const rankings =
    (rankingsList || []).find((r) => Number(r.classYear) === Number(year)) || null;
  const chip = blueChipPct(commits);
  const avg = avgRating(commits);
  const commitCount = commits.length;

  const rankTrend = 'stable';
  const chipTrend = chip != null && chip >= 55 ? 'up' : 'stable';
  const commitTrend = commitCount > 0 ? 'up' : 'stable';
  const ratingTrend = avg != null && Number(avg) >= 0.9 ? 'up' : 'stable';

  return {
    classRank: rankings?.nationalRank != null ? `#${rankings.nationalRank}` : '—',
    blueChip: chip != null ? `${chip}%` : '—',
    commits: commitCount ? String(commitCount) : '—',
    commitLabel: classCommitMetricLabel(year),
    avgRating: avg != null ? formatRating(avg) : '—',
    trendRank: trendDisplay(rankTrend),
    trendBlueChip: trendDisplay(chipTrend),
    trendCommits: trendDisplay(commitTrend),
    trendRating: trendDisplay(ratingTrend),
    sparklines: {
      classRank: null,
      blueChip: null,
      commits: null,
      avgRating: null,
    },
  };
}

function movementLabel(player) {
  if (player.movementDirection === 'up') return 'Trending up';
  if (player.movementDirection === 'down') return 'Trending down';
  return 'Stable';
}

function stabilityMeter(player) {
  const raw = player.stabilityScore ?? player.fitScore ?? parseUfPct(player.ufProbability);
  if (raw >= 80) return 'Locked In';
  if (raw >= 55) return 'Steady';
  if (raw >= 35) return 'Tracking';
  return 'Volatile';
}

function formatNilEstimate(player) {
  const raw = player.nilEstimate ?? player.nilValue ?? player.nilProjection;
  if (raw != null && raw !== '') {
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return raw >= 1000 ? `$${Math.round(raw / 1000)}K` : `$${Math.round(raw)}`;
    }
    return String(raw);
  }
  return null;
}

function formatStrengths(player) {
  return formatVaultStrengths(player);
}

function formatWeaknesses(player) {
  const { isVerifiedScoutingTrait } = require('./recruiting-intel-quality');
  const list = player.weaknesses;
  if (!Array.isArray(list) || !list.length) return null;
  const cleaned = list
    .map((item) => String(item || '').trim())
    .filter((s) => isVerifiedScoutingTrait(s, player.name));
  return cleaned.length ? cleaned.slice(0, 2).join(' · ') : null;
}

function mapHubCommit(player, classYear) {
  const pct = parseUfPct(player.ufProbability);
  const slug = player.slug || player.name;
  const metaLine = buildCommitMetaLine(player);
  const skinny = buildCommitFanSkinny(player);
  // Card surface = untitled brief only (same as 2028). Vault Comp / Projection /
  // strengths live on the player profile Vault Scouting section.
  const strengths = null;
  const playerComp = null;
  const projection = null;
  const isFutureCommit = classYear >= 2027;
  const stars = effectiveStars(player) || 0;
  const origin = String(player.category || '').toLowerCase() === 'portal' ? 'portal' : 'hs';
  // Pre-NSD: verbal commits are Committed — never Signed / LOI.
  // Headliner stays as an accent badge; stars live on the card mark/meta chips.
  // Portal transfers get their own stamp so they do not look like HS pledges.
  const badge = origin === 'portal'
    ? 'Portal transfer'
    : !isFutureCommit
      ? 'Enrolled'
      : player.headliner
        ? 'Headliner'
        : 'Committed';
  return {
    id: slug,
    name: player.name,
    position: playerPos(player),
    rating: formatRating(player.displayRating ?? player.rating ?? player.vaultGrade),
    rankNote: metaLine,
    metaLine,
    skinny,
    commitDate: formatCommitDate(player),
    statusBadge: badge || undefined,
    origin,
    profileUrl: profileUrl(player),
    stabilityMeter: null,
    ufPercent: !isFutureCommit && pct > 0 ? `${pct}%` : null,
    movement: isFutureCommit ? commitMovementLabel(player) : null,
    enrolled: classYear <= 2026,
    jerseyNumber: player.jerseyNumber ?? player.jersey ?? null,
    positionRoomFit: null,
    earlyImpactProjection: null,
    strengths,
    weaknesses: null,
    playerComp,
    gvGrade: null,
    nilEstimate: formatNilEstimate(player),
    projection,
    insiderIntel: null,
    inState: Boolean(player.inState),
    stars: stars || null,
    natlRank: Number.parseInt(String(player.natlRank ?? player.natl ?? ''), 10) || null,
  };
}

async function buildHubCommits(year = 2027) {
  // Class cards = HS pledges plus UF portal commits (Transfer stamp).
  // Ticker / class-overview stay HS-only via loadHubHsClassCommits.
  const { filterBlockedRecruits } = require('./recruiting-blocked-players');
  const { enrichBoard } = require('./recruiting-board-enrich');
  const { commits } = await loadHubHsClassCommits(year);
  const portalRaw = filterBlockedRecruits(await store.getHubPortalCommits(year));
  const portalEnriched = enrichBoard(
    { classYear: year, commits: portalRaw, targets: [], rankings: null },
    false
  );
  const portal = Array.isArray(portalEnriched?.commits) ? portalEnriched.commits : portalRaw;
  const seen = new Set(
    commits.map((p) => String(p.slug || p.id || '').toLowerCase()).filter(Boolean)
  );
  const cards = commits.map((player) => mapHubCommit(player, year));
  for (const player of portal) {
    const slug = String(player.slug || player.id || '').toLowerCase();
    if (slug && seen.has(slug)) continue;
    if (slug) seen.add(slug);
    cards.push(mapHubCommit({ ...player, category: 'portal' }, year));
  }
  return cards.sort((a, b) => {
    const ar = Number(a.natlRank) > 0 ? Number(a.natlRank) : 9999;
    const br = Number(b.natlRank) > 0 ? Number(b.natlRank) : 9999;
    if (ar !== br) return ar - br;
    return String(a.name).localeCompare(String(b.name));
  });
}

async function buildHubClassOverviewAll() {
  const years = [2026, 2027, 2028];
  const entries = await Promise.all(
    years.map(async (year) => [year, await buildHubClassOverview(year)])
  );
  return Object.fromEntries(entries);
}

async function buildHubBattles(year = 2027) {
  const hubData = require('./recruiting-hub-data');
  const dataset = await hubData.loadHubDataset({ classYears: [year] });
  const players = [...dataset.players.values()].filter(
    (p) => !p.isCommit && Number(p.classYear) === year
  );
  return hubData.buildBattlesListRows(players);
}

async function buildHubPositions(year = 2027) {
  const enriched = await loadEnrichedBoard(year);
  const commits = enriched.commits || [];
  const targets = enriched.targets || [];
  const rooms = new Map();
  for (const label of COACH_ROOMS) {
    rooms.set(label, { commits: 0, targets: 0 });
  }
  const olBreakdown = { OT: 0, IOL: 0 };

  for (const player of commits) {
    const raw = playerPos(player);
    const ol = rawOlBucket(raw);
    if (ol) olBreakdown[ol] += 1;
    const label = normalizePos(raw);
    const entry = rooms.get(label) ?? { commits: 0, targets: 0 };
    entry.commits += 1;
    rooms.set(label, entry);
  }

  // Key targets = hunt-list board only (getBoard already filters).
  for (const player of targets) {
    const label = normalizePos(playerPos(player));
    const entry = rooms.get(label) ?? { commits: 0, targets: 0 };
    entry.targets += 1;
    rooms.set(label, entry);
  }

  const rows = COACH_ROOMS.map((label) => {
    const stats = rooms.get(label) || { commits: 0, targets: 0 };
    let note = null;
    if (label === 'OL' && (olBreakdown.OT || olBreakdown.IOL)) {
      note = `${olBreakdown.OT} OT · ${olBreakdown.IOL} IOL`;
    }
    return {
      id: label,
      label,
      commits: stats.commits,
      targets: stats.targets,
      note,
    };
  });

  // Optional specialty rooms when they have commits (ST / ATH).
  for (const label of ['ATH', 'K', 'P', 'LS']) {
    const stats = rooms.get(label);
    if (!stats || (!stats.commits && !stats.targets)) continue;
    rows.push({
      id: label,
      label,
      commits: stats.commits,
      targets: stats.targets,
      note: null,
    });
  }

  return rows;
}


async function buildHubHeatIndex(year = 2027) {
  const hubData = require('./recruiting-hub-data');
  const dataset = await hubData.loadHubDataset({ classYears: [year] });
  const players = [...dataset.players.values()].filter(
    (p) => !p.isCommit && Number(p.classYear) === year
  );
  return hubData.buildHeatIndexRows(players);
}

async function buildHubMovementFeed(year = 2027) {
  const hubData = require('./recruiting-hub-data');
  return hubData.buildHubMovementFeed(year);
}

async function buildHubBattleBoard(year = 2027) {
  const hubData = require('./recruiting-hub-data');
  return hubData.buildHubBattleBoard(year);
}

async function buildHubFootprint(year = 2027) {
  const hubData = require('./recruiting-hub-data');
  return hubData.buildHubFootprint(year);
}

const HERO_CLASS_YEARS = [2026, 2027, 2028];

/** 2027 hub hero — the flip has to be the first line members read. */
const EASTON_ROYAL_HUB_SUBTITLE =
  'Easton Royal flipped from Texas. 5-star WR, No. 7 nationally.';

function hubHeroSubtitle(year) {
  if (Number(year) === 2027) return EASTON_ROYAL_HUB_SUBTITLE;
  return 'Who Florida is chasing — movement, board, and beat intel.';
}

/** Lightweight hero payload — title, year tabs, summary metrics, ticker only. */
async function buildHubHero(year = 2027) {
  const [ticker, classOverview, classOverviewAll] = await Promise.all([
    buildHubTicker(year),
    buildHubClassOverview(year),
    buildHubClassOverviewAll(),
  ]);

  return {
    year,
    title: 'Florida Recruiting',
    subtitle: hubHeroSubtitle(year),
    classYears: HERO_CLASS_YEARS,
    ticker,
    classOverview,
    classOverviewAll,
  };
}

function yieldEventLoop() {
  return new Promise((resolve) => setImmediate(resolve));
}

/** Single payload for Recruiting Hub elite landing — one cache key, one client fetch. */
async function buildHubBundle(year = 2027) {
  // Default sequential: Promise.all peaked RSS and OOM'd Render Starter during warm.
  const sequential = process.env.HUB_BUNDLE_SEQUENTIAL !== 'false';
  const parts = [
    ['ticker', () => buildHubTicker(year)],
    ['classOverview', () => buildHubClassOverview(year)],
    ['classOverviewAll', () => buildHubClassOverviewAll()],
    ['commits', () => buildHubCommits(year)],
    ['battles', () => buildHubBattles(year)],
    ['positions', () => buildHubPositions(year)],
    ['heatIndex', () => buildHubHeatIndex(year)],
    ['movementFeed', () => buildHubMovementFeed(year)],
    ['battleBoard', () => buildHubBattleBoard(year)],
    ['footprint', () => buildHubFootprint(year)],
  ];

  if (!sequential) {
    const values = await Promise.all(parts.map(([, fn]) => fn()));
    const out = { year, subtitle: hubHeroSubtitle(year) };
    parts.forEach(([name], i) => {
      out[name] = values[i];
    });
    return out;
  }

  const out = { year, subtitle: hubHeroSubtitle(year) };
  for (const [name, fn] of parts) {
    out[name] = await fn();
    await yieldEventLoop();
  }
  return out;
}

module.exports = {
  buildHubTicker,
  buildHubClassOverview,
  buildHubClassOverviewAll,
  loadHubHsClassCommits,
  buildHubCommits,
  buildHubBattles,
  buildHubPositions,
  buildHubHeatIndex,
  buildHubMovementFeed,
  buildHubBattleBoard,
  buildHubFootprint,
  buildHubHero,
  hubHeroSubtitle,
  buildHubBundle,
  getVaultScoutingForSlug,
  buildCommitFanSkinny,
};
