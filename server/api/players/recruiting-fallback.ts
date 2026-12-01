/**
 * Map recruiting-store players into FutureCast profile shapes when Postgres row is missing.
 */
import { createRequire } from 'node:module';
import { intelUuidForSlug, isUnderclassmenClassYear } from '../../lib/underclassmen-intel';

const require = createRequire(import.meta.url);
const { looksLikeHometownAsSchool } = require('../../lib/recruiting-geo-normalize');
const { isPlaceholderSchool, formatRecruitSchoolLabel, schoolIsCollegePledge } = require('../../lib/recruiting-placeholder-school');

function resolveHighSchoolLabel(...candidates: unknown[]): string | null {
  for (const raw of candidates) {
    if (raw == null) continue;
    if (isPlaceholderSchool(raw) || looksLikeHometownAsSchool(raw) || schoolIsCollegePledge(raw)) continue;
    const label = formatRecruitSchoolLabel(raw);
    if (label) return label;
  }
  return null;
}

export interface FallbackPlayerCore {
  id: string;
  fullName: string;
  slug: string;
  classYear: number;
  position: string;
  status: 'HS' | 'COLLEGE' | 'PORTAL';
  height: number | null;
  weight: number | null;
  hometown: string | null;
  state: string | null;
  highSchool: string | null;
  stars: number | null;
  compositeRating: number | null;
  rankingNational: number | null;
  rankingPosition: number | null;
  rankingState: number | null;
  committedTo: string | null;
  ufFitScore: number | null;
  fitScoreBreakdown: null;
  movementHistory: [];
  volatilityScore: number;
}

type RecruitingPlayer = {
  slug: string;
  name?: string;
  on3Id?: string;
  classYear?: number;
  position?: string;
  category?: string;
  status?: string;
  committedTo?: string;
  stars?: number;
  rating?: number;
  natlRank?: number;
  posRank?: number;
  stateRank?: number;
  height?: string;
  weight?: number;
  htWt?: string;
  fitScore?: number;
  profileNote?: string;
  skinny?: string;
  ufRpmPct?: number;
  ufProbability?: number;
  offers?: string[];
  visits?: Array<{ date?: string; school?: string; type?: string }>;
  interestMeter?: string;
  hometown?: string;
  hometownCity?: string;
  hometownState?: string;
  state?: string;
  school?: string;
  pos?: string;
  highSchool?: string;
  previousSchool?: string;
  portalStatus?: string;
};

function parseHtWt(htWt?: string): { height: string | null; weight: number | null } {
  const raw = String(htWt || '');
  const m = raw.match(/(\d-\d+)\s*\/\s*(\d+)/);
  if (!m) return { height: null, weight: null };
  return { height: m[1], weight: Number(m[2]) };
}

function parseHeight(raw?: string): number | null {
  if (!raw) return null;
  const m = String(raw).match(/(\d)[-']?\s*(\d{1,2})/);
  if (!m) return null;
  return parseInt(m[1], 10) * 12 + parseInt(m[2], 10);
}

function lifecycleFromRecruiting(p: RecruitingPlayer): 'HS' | 'COLLEGE' | 'PORTAL' {
  const category = String(p.category || '').toLowerCase();
  const status = String(p.status || '');
  if (
    category === 'portal' ||
    category === 'portal_scan' ||
    String((p as { lifecycle?: string }).lifecycle || '').toUpperCase() === 'PORTAL' ||
    /portal/i.test(status)
  ) {
    return 'PORTAL';
  }
  if (p.category === 'roster' || /enrolled|roster/i.test(status)) return 'COLLEGE';
  return 'HS';
}

export async function getRecruitingPlayerBySlug(slug: string): Promise<RecruitingPlayer | null> {
  const key = String(slug || '').trim();
  try {
    const store = require('../../lib/recruiting-store');
    const resolve =
      typeof store.resolvePlayerKey === 'function'
        ? store.resolvePlayerKey.bind(store)
        : store.getPlayerBySlug.bind(store);
    const player = await resolve(key);
    if (player) return player;
  } catch (err) {
    console.warn(
      '[recruiting-fallback] player lookup failed:',
      err instanceof Error ? err.message : err
    );
  }
  try {
    const { getPortalCallProfileBySlug } = require('../../lib/portal-call-profiles');
    return getPortalCallProfileBySlug(key) || null;
  } catch {
    return null;
  }
}

export function mapRecruitingToPlayerCore(p: RecruitingPlayer): FallbackPlayerCore {
  const lifecycle = lifecycleFromRecruiting(p);
  const classYear = p.classYear ?? 0;
  const id =
    isUnderclassmenClassYear(classYear)
      ? intelUuidForSlug(p.slug)
      : String(p.on3Id || p.slug);
  const parsed = parseHtWt(p.htWt);
  const heightInches = parseHeight(p.height || parsed.height || undefined);
  const weight = p.weight ?? parsed.weight ?? null;
  const ufProb = p.ufProbability != null ? Number(p.ufProbability) : null;
  const fit = p.fitScore != null ? Number(p.fitScore) : null;

  return {
    id,
    fullName: p.name || p.slug,
    slug: p.slug,
    classYear: p.classYear ?? 0,
    position: p.position || p.pos || 'ATH',
    status: lifecycle,
    height: heightInches,
    weight,
    hometown:
      (p.hometownCity ? String(p.hometownCity).split(',')[0].trim() : null) ??
      (p.hometown ? String(p.hometown).split(',')[0].trim() : null),
    state: p.hometownState ?? p.state ?? null,
    highSchool: lifecycle === 'PORTAL' ? null : resolveHighSchoolLabel(p.highSchool, p.school),
    stars: p.stars ?? null,
    compositeRating: p.rating ?? null,
    rankingNational: p.natlRank ?? null,
    rankingPosition: p.posRank ?? null,
    rankingState: p.stateRank ?? null,
    committedTo: p.committedTo ?? null,
    ufFitScore: fit,
    fitScoreBreakdown: null,
    movementHistory: [],
    volatilityScore: 0,
  };
}

export function mapRecruitingProfiles(p: RecruitingPlayer) {
  const lifecycle = lifecycleFromRecruiting(p);
  const classYear = p.classYear ?? 0;
  const playerId =
    isUnderclassmenClassYear(classYear)
      ? intelUuidForSlug(p.slug)
      : String(p.on3Id || p.slug);
  const school = p.previousSchool || p.school || null;
  const note = p.skinny || p.profileNote || null;
  const extra = p as RecruitingPlayer & {
    pffGrade?: number | null;
    snaps?: number | null;
    conference?: string | null;
    jersey?: string | null;
    yearsLeft?: number | null;
    announcedPortal?: boolean;
    room?: string | null;
    beatTake?: string | null;
    lastGame?: string | null;
    height?: string | null;
    weight?: number | null;
    portalStatus?: string | null;
  };
  const stats: Record<string, unknown> = {};
  if (extra.conference) stats.conference = extra.conference;
  if (extra.pffGrade != null) stats.pffGrade = extra.pffGrade;
  if (extra.snaps != null) stats.snaps = extra.snaps;
  if (extra.jersey) stats.jersey = extra.jersey;
  if (extra.yearsLeft != null) stats.yearsLeft = extra.yearsLeft;
  if (extra.height) stats.height = extra.height;
  if (extra.weight != null) stats.weight = extra.weight;
  if (extra.lastGame) stats.lastGame = extra.lastGame;
  const bio = String(extra.beatTake || note || '').trim();
  if (bio) stats.bio = bio;
  let room = extra.room || null;
  if (!room && lifecycle === 'PORTAL') {
    try {
      const { roomForPlayer } = require('../../lib/portal-call-profiles');
      room = roomForPlayer(p);
    } catch {
      room = extra.position || extra.pos || null;
    }
  }
  if (room) stats.room = room;

  let portalStatus = 'WATCH';
  if (lifecycle === 'PORTAL') {
    try {
      const { fanPortalStatus } = require('../../lib/portal-call-profiles');
      portalStatus = fanPortalStatus(extra);
    } catch {
      portalStatus = extra.announcedPortal ? 'ENTERING' : 'WATCH';
    }
  }

  return {
    highSchoolProfile:
      lifecycle === 'HS'
        ? {
            id: p.slug,
            playerId,
            offers: Array.isArray(p.offers) ? p.offers : [],
            stats: {},
            recruitingNotes: null,
            discoveryScore: null,
            visitHistory: Array.isArray(p.visits) ? p.visits : [],
            interestMeter: p.interestMeter ?? null,
          }
        : null,
    collegeProfile:
      lifecycle !== 'HS' && school
        ? {
            id: p.slug,
            playerId,
            college: school,
            yearsPlayed: null,
            gamesPlayed: null,
            snaps: {},
            stats,
            depthHistory: [],
          }
        : null,
    portalProfile:
      lifecycle === 'PORTAL'
        ? {
            id: p.slug,
            playerId,
            previousSchool: school,
            enteredPortalAt: null,
            exitedPortalAt: null,
            portalStatus,
            destinationSchool: null,
            eligibilityRemaining: extra.yearsLeft ?? null,
            reasonTags: [],
            portalLikelihood: null,
            likelihoodReason: extra.beatTake || note,
          }
        : null,
    ufSpecificProfile: null,
    signals: [] as [],
    related: [] as [],
  };
}
