/** Official ESPN team logos for Game Week matchup widgets (img src). */

export const UF_ESPN_TEAM_ID = 57;
export const NEBRASKA_ESPN_TEAM_ID = 158;

export const OPPONENT_ESPN_IDS: Record<string, number> = {
  fau: 2226,
  campbell: 2097,
  auburn: 2,
  olemiss: 145,
  missouri: 142,
  texas: 251,
  uga: 61,
  oklahoma: 201,
  kentucky: 96,
  vandy: 238,
  scar: 2579,
  fsu: 52,
  bowl: NEBRASKA_ESPN_TEAM_ID,
  usa: 6,
  tamu: 245,
  chso: 2127,
  missst: 344,
  lsu: 99,
  tenn: 2633,
  uk: 96,
  'uga-tampa': 61,
  'scar-away': 2579,
  ark: 8,
  bama: 333,
  'fsu-home': 52,
};

export function espnTeamLogoUrl(teamId: number): string {
  return `https://a.espncdn.com/i/teamlogos/ncaa/500/${teamId}.png`;
}

export function ufLogoUrl(): string {
  return espnTeamLogoUrl(UF_ESPN_TEAM_ID);
}

export function nebraskaLogoUrl(): string {
  return espnTeamLogoUrl(NEBRASKA_ESPN_TEAM_ID);
}

export function isNebraskaName(name?: string): boolean {
  return /\bnebraska\b|\bcornhuskers\b|\bhuskers\b/i.test(String(name || ''));
}

export function opponentLogoUrl(gameId: string, opponentName?: string): string {
  const key = String(gameId || '').trim().toLowerCase();
  const mapped = OPPONENT_ESPN_IDS[key];
  if (mapped && mapped !== UF_ESPN_TEAM_ID) return espnTeamLogoUrl(mapped);
  if (key === 'bowl' || isNebraskaName(opponentName)) return nebraskaLogoUrl();
  return espnTeamLogoUrl(UF_ESPN_TEAM_ID);
}

export function homeLogoUrl(): string {
  return ufLogoUrl();
}

export function awayLogoUrl(gameId: string, opponentName?: string): string {
  return opponentLogoUrl(gameId, opponentName);
}

const UF_OPP_SRC_RE = /\/ncaa\/500\/57\.png(?:\?|$)/i;
const NEB_OPP_SRC_RE = /\/ncaa\/500\/158\.png(?:\?|$)/i;
const BOWL_OPP_IMG_SEL = [
  'img.gv-gw-matchup-hero__logo--opp',
  '.gv-gw-timeline__card:last-child img.gv-gw-timeline__logo',
  '.home-wow-gameday-elite__matchup .home-wow-gameday-elite__team:last-of-type img.home-wow-gameday-elite__logo',
].join(',');

export function shouldRewriteBowlOppLogo(src?: string, alt?: string): boolean {
  const image = String(src || '');
  if (NEB_OPP_SRC_RE.test(image)) return false;
  return isNebraskaName(alt) || UF_OPP_SRC_RE.test(image);
}

/** ReliaQuest week: leftover UF src in the opponent slot becomes Nebraska. */
export function patchBowlOpponentLogos(root?: ParentNode | null): number {
  if (typeof document === 'undefined') return 0;
  const scope: ParentNode = root || document;
  const neb = nebraskaLogoUrl();
  let changed = 0;
  scope.querySelectorAll(BOWL_OPP_IMG_SEL).forEach((node) => {
    const img = node as HTMLImageElement;
    const src = String(img.getAttribute('src') || '');
    const alt = String(img.getAttribute('alt') || '');
    if (!shouldRewriteBowlOppLogo(src, alt)) return;
    img.setAttribute('src', neb);
    if (!alt || /florida/i.test(alt)) img.setAttribute('alt', 'Nebraska');
    changed += 1;
  });
  return changed;
}
