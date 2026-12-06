/**
 * ReliaQuest week: leftover App Store / cached JS paints Florida in the
 * opponent slot because `bowl` is missing from the shipped ESPN map.
 * Pin Nebraska (158) on Home + Game Week HTML so Safari cannot keep Gators.
 * Do not Clear-Site-Data — that wipes scripts while the vault page is opening.
 */
const NEB_LOGO = 'https://a.espncdn.com/i/teamlogos/ncaa/500/158.png';

const BOWL_OPP_STYLE =
  '<style data-gv-bowl-opp-logo="">' +
  'img.gv-gw-matchup-hero__logo--opp[src*="/ncaa/500/57.png"],' +
  '.gv-gw-timeline__card:last-child img.gv-gw-timeline__logo[src*="/ncaa/500/57.png"],' +
  '.home-wow-gameday-elite__matchup .home-wow-gameday-elite__team:last-of-type img.home-wow-gameday-elite__logo[src*="/ncaa/500/57.png"]' +
  '{content:url("' + NEB_LOGO + '")!important}' +
  '</style>';

const BOWL_OPP_SCRIPT =
  '<script data-gv-bowl-opp-logo="">(function(){var u="' +
  NEB_LOGO +
  '";function p(){document.querySelectorAll(\'img.gv-gw-matchup-hero__logo--opp,.gv-gw-timeline__card:last-child img.gv-gw-timeline__logo,.home-wow-gameday-elite__matchup .home-wow-gameday-elite__team:last-of-type img.home-wow-gameday-elite__logo\').forEach(function(i){var s=i.getAttribute(\'src\')||\'\';var a=i.getAttribute(\'alt\')||\'\';if(/\\/ncaa\\/500\\/158\\.png/.test(s))return;if(/nebraska|huskers|cornhuskers/i.test(a)||/\\/ncaa\\/500\\/57\\.png/.test(s)){i.setAttribute(\'src\',u);if(!a||/florida/i.test(a))i.setAttribute(\'alt\',\'Nebraska\')}})}p();try{new MutationObserver(p).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:[\'src\',\'alt\']})}catch(e){}})();</script>';

function stampBowlOppLogo(html) {
  const raw = String(html || '');
  if (!raw || raw.includes('data-gv-bowl-opp-logo')) return raw;
  let next = raw;
  if (next.includes('</head>')) next = next.replace('</head>', BOWL_OPP_STYLE + '</head>');
  else next = BOWL_OPP_STYLE + next;
  if (next.includes('</body>')) next = next.replace('</body>', BOWL_OPP_SCRIPT + '</body>');
  else next += BOWL_OPP_SCRIPT;
  return next;
}

export default async (request, context) => {
  const res = await context.next();
  const type = res.headers.get('content-type') || '';
  if (!type.includes('text/html')) return res;
  const headers = new Headers(res.headers);
  headers.set('cache-control', 'no-store, no-cache, must-revalidate');
  headers.set('pragma', 'no-cache');
  headers.delete('etag');
  headers.delete('age');
  headers.delete('clear-site-data');
  const html = stampBowlOppLogo(await res.text());
  headers.delete('content-length');
  return new Response(html, { status: res.status, statusText: res.statusText, headers });
};
