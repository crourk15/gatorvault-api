/**
 * vault-api-warmup — minimal API wake (hub bundle is the primary cache prime).
 */
import { apiFetch } from './api-fetch';
import { ACTIVE_RECRUITING_CLASS_YEAR } from './recruiting-cycle';

let warmed = false;
const warmedRecruitingApi = new Set<number>();

function hubYearFromPath(path: string): number {
  const match = path.match(/\/vault\/recruiting\/(\d{4})(?:\/|$)/);
  if (match) {
    const year = parseInt(match[1], 10);
    if ([2026, 2027, 2028].includes(year)) return year;
  }
  return ACTIVE_RECRUITING_CLASS_YEAR;
}

/** Prime recruiting hub bundle before navigation — safe on hover/touch. */
export function warmRecruitingHubApi(year = ACTIVE_RECRUITING_CLASS_YEAR): void {
  if (typeof window === 'undefined') return;
  if (warmedRecruitingApi.has(year)) return;
  warmedRecruitingApi.add(year);
  void apiFetch(`/api/recruiting/hub/bundle?year=${year}`, {
    timeoutMs: 20_000,
    retries: 2,
    retryDelayMs: 2_000,
  }).catch(() => {});
}

function scheduleIdle(fn: () => void, timeout = 2000): void {
  if (typeof window === 'undefined') return;
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(fn, { timeout });
    return;
  }
  window.setTimeout(fn, 0);
}

export function warmVaultApi(): void {
  if (typeof window === 'undefined' || warmed) return;
  warmed = true;

  const path = window.location.pathname.replace(/\/$/, '') || '/';
  const hubYear = hubYearFromPath(path);

  const ping = (apiPath: string) =>
    apiFetch(apiPath, { timeoutMs: 15_000, retries: 2, retryDelayMs: 2_000 }).catch(() => null);

  // Schedule leans are live-only — start the board now, do not wait on /api/ping.
  void import('./schedule-api')
    .then((m) => m.prefetchScheduleBoard(2026))
    .catch(() => {});

  // Portal Room names come from this payload — start it before /api/ping returns.
  if (path.startsWith('/vault/futurecast')) {
    void ping('/api/recruiting/portal-prep');
  }

  // Ping first so Render wakes before the heavier hub bundle.
  void ping('/api/ping').then(() => {
    void ping(`/api/recruiting/hub/bundle?year=${hubYear}`);
    if (path.startsWith('/vault/film-room') || path.startsWith('/vault/film')) {
      void ping('/api/film-room/catalog');
    }
    if (path.startsWith('/vault/nil')) void ping('/api/nil/dashboard');
    if (path.startsWith('/vault/alerts')) void ping('/api/futurecast/alerts?limit=20');
    if (path.startsWith('/vault/articles')) void ping('/api/articles/published?limit=12');
    if (path.startsWith('/vault/game-zone')) void ping('/api/betting/lines');
    if (path.startsWith('/vault/depth-chart') || path.startsWith('/vault/team')) {
      void ping('/api/roster/players');
      void ping('/api/staff/dashboard');
    }
    if (path.startsWith('/vault/futurecast')) {
      void ping('/api/futurecast/home');
      void ping('/api/futurecast/high-priority?year=2028');
      void ping('/api/recruiting/portal-prep');
    }
    if (path.startsWith('/vault/community')) {
      void ping('/api/community/page?sort=recent&limit=40');
    }
    if (
      path.startsWith('/vault/live') ||
      path.startsWith('/vault/podcasts') ||
      path.startsWith('/vault/live/podcasts')
    ) {
      void ping('/api/live/dashboard?limit=20');
      void ping('/api/live/podcasts');
    }
    if (path === '/vault' || path.startsWith('/vault/recruiting')) {
      void ping('/api/recruiting/intel/beat?limit=5');
      void ping('/api/live/ticker');
      void ping('/api/recruiting/movement-intel');
      void ping('/api/futurecast/high-priority?year=2028');
    }
  });

  scheduleIdle(() => {
    // Soft prime adjacent pillars so navigation stays warm.
    if (!path.startsWith('/vault/futurecast')) {
      void ping('/api/futurecast/home');
      void ping('/api/futurecast/high-priority?year=2028');
    }
    if (!path.startsWith('/vault/community')) {
      void ping('/api/community/page?sort=recent&limit=40');
    }
    if (!path.startsWith('/vault/live') && !path.startsWith('/vault/podcasts')) {
      void ping('/api/live/dashboard?limit=20');
    }
    if (!path.startsWith('/vault/team') && !path.startsWith('/vault/depth-chart')) {
      void ping('/api/roster/players');
    }
    if (path.startsWith('/vault/schedule') || path.startsWith('/vault/tickets')) {
      void ping('/api/betting/lines');
    }
    if (path.startsWith('/vault/membership')) void ping('/api/subscription/catalog');
    if (!path.startsWith('/vault/team')) void ping('/api/staff/dashboard');
    if (!path.startsWith('/vault/podcasts') && !path.startsWith('/vault/live')) {
      void ping('/api/live/podcasts');
    }
  });
}
