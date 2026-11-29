import seedJson from './portal-prep-seed.json';
import lastGoodJson from './portal-scan-last-good.json';
import type { PortalSeasonState } from './recruiting-cycle';

export type FanPortalPrepChip = {
  name: string;
  slug?: string;
  position?: string;
  stars?: number | null;
  natlRank?: number | null;
  status?: 'commit' | 'target' | 'flip' | 'gap' | 'scan' | string;
  committedTo?: string | null;
  school?: string | null;
  conference?: string | null;
  pffGrade?: number | null;
  snaps?: number | null;
  ht?: string | null;
  wt?: number | null;
  jersey?: string | null;
  yearsLeft?: number | null;
  note?: string | null;
  announcedPortal?: boolean;
  productionPath?: string | null;
};

export type FanPortalPrepRoom = {
  rank: number;
  room: string;
  tier: string;
  tierLabel: string;
  dek: string;
  hunt: string;
  alreadySigned: Array<string | FanPortalPrepChip>;
  stillRecruiting?: Array<string | FanPortalPrepChip>;
  gapFillers?: Array<string | FanPortalPrepChip>;
  scanTargets?: Array<string | FanPortalPrepChip>;
};

export type FanPortalPrep = {
  ok?: boolean;
  fanShip: boolean;
  status: string;
  namesLandWhen: string;
  classYear?: number;
  season?: PortalSeasonState | null;
  window: {
    opens: string;
    closes: string;
    days: number;
    label: string;
    daysUntilOpen?: number | null;
  };
  thesis: {
    addCount: string;
    not: string;
    line: string;
  };
  rooms: FanPortalPrepRoom[];
  mustAdd: string[];
  incomingCount?: number;
};

type SeedFile = {
  generatedAt: string;
  prep: FanPortalPrep;
};

export const PORTAL_PREP_SEED = (seedJson as SeedFile).prep;

type ScanLastGoodFile = {
  generatedAt?: string;
  source?: string;
  rooms?: Record<string, FanPortalPrepChip[]>;
};

export const PORTAL_SCAN_LAST_GOOD = lastGoodJson as ScanLastGoodFile;

/** Last successful live Portal Room payload. Used only when `/api/recruiting/portal` fails. */
export const PORTAL_LAST_LIVE_KEY = 'gv-portal-prep-last-live';

export function prepHasScanTargets(prep: FanPortalPrep | null | undefined): boolean {
  return Boolean(prep?.rooms?.some((room) => (room.scanTargets || []).length > 0));
}

function chipList(rows: Array<string | FanPortalPrepChip> | undefined): FanPortalPrepChip[] {
  return (rows || []).map(portalChip).filter(Boolean) as FanPortalPrepChip[];
}

/** Rooms, window, thesis — no player names. Live `/api/recruiting/portal` owns the names. */
export function namelessPortalPrep(prep: FanPortalPrep): FanPortalPrep {
  return {
    ...prep,
    incomingCount: 0,
    rooms: (prep.rooms || []).map((room) => ({
      ...room,
      alreadySigned: [],
      stillRecruiting: [],
      gapFillers: [],
      scanTargets: [],
    })),
  };
}

export function readPortalLastLive(): FanPortalPrep | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PORTAL_LAST_LIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FanPortalPrep;
    if (!parsed?.rooms?.length || !parsed.window?.opens) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writePortalLastLive(prep: FanPortalPrep): void {
  if (typeof window === 'undefined') return;
  if (!prep?.rooms?.length) return;
  try {
    window.localStorage.setItem(PORTAL_LAST_LIVE_KEY, JSON.stringify(prep));
  } catch {
    /* private mode / quota */
  }
}

/** Last-good GatorVault calls when Render is down. Never first-paint these names. */
export function overlayPortalScanLastGood(
  prep: FanPortalPrep,
  lastGood: ScanLastGoodFile = PORTAL_SCAN_LAST_GOOD
): FanPortalPrep {
  const roomsMap = lastGood?.rooms || {};
  return {
    ...prep,
    rooms: (prep.rooms || []).map((room) => {
      const existing = chipList(room.scanTargets);
      if (existing.length) return { ...room, scanTargets: existing };
      const fallback = chipList(roomsMap[room.room]);
      return { ...room, scanTargets: fallback };
    }),
  };
}

/** 502 / empty live only. Last session live first, then the baked call sheets. */
export function fallbackPortalPrep(seed: FanPortalPrep = PORTAL_PREP_SEED): FanPortalPrep {
  return readPortalLastLive() || overlayPortalScanLastGood(seed);
}

export function daysUntilPortalOpen(opens: string, at: Date = new Date()): number {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(at);
  const target = Date.parse(`${opens}T00:00:00Z`);
  const now = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(target) || !Number.isFinite(now)) return 0;
  return Math.max(0, Math.round((target - now) / 86400000));
}

export function portalChip(row: string | FanPortalPrepChip | null | undefined): FanPortalPrepChip | null {
  if (!row) return null;
  if (typeof row === 'string') {
    const name = row.trim();
    return name ? { name, slug: '', status: 'commit' } : null;
  }
  const name = String(row.name || '').trim();
  if (!name) return null;
  return {
    name,
    slug: String(row.slug || '').trim(),
    position: row.position,
    stars: row.stars ?? null,
    natlRank: row.natlRank ?? null,
    status: row.status || 'commit',
    committedTo: row.committedTo ?? row.school ?? null,
    school: row.school ?? row.committedTo ?? null,
    conference: row.conference ?? null,
    pffGrade: row.pffGrade ?? null,
    snaps: row.snaps ?? null,
    ht: row.ht ?? null,
    wt: row.wt ?? null,
    jersey: row.jersey ?? null,
    yearsLeft: row.yearsLeft ?? null,
    note: row.note ?? null,
    announcedPortal: !!row.announcedPortal,
    productionPath: row.productionPath ?? null,
  };
}
