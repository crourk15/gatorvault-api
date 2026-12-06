/**
 * Last-mile scrub for iOS Home NOW / recruiting hub / player plates.
 * Capacitor hits gatorvaultinsider.com/api/* (Netlify → Render). Even when
 * Render is clean, WKWebView URLCache / stale CDN can replay
 * Tranard × Auburn stones. Scrub visits, ticker, battle/heat, offers here.
 */
const DENIED = [{ slug: 'tranard-roberts', nameRe: /tranard\s+roberts/i, schoolRe: /auburn/i }];

const APP_STORE_UPDATE_RE = /1\.0\.29/i;
/** Do not use "update in the App Store" — shipped 1.0.33/1.0.34 JS still strips that phrase. */
const IOS_UPDATE_TICK = '1.0.35 is live in the App Store';
const SEASON_STANDING = '8-4 heading into the bowl';
const BOWL_NOW_GAME = 'Nebraska at Raymond James Stadium — 12:00 PM · ESPN';
const BOWL_NOW_ROAD = 'Raymond James Stadium this Thursday';
const BOWL_NOW_NEWS = 'Florida 26, FSU 10';
const BOWL_SEASON_ITEMS = [IOS_UPDATE_TICK, SEASON_STANDING];
const BOWL_SEASON_LINES = BOWL_SEASON_ITEMS.map((s) => `Season — ${s}`);
// FSU is final. Saved boards still pin Doak / 7-4 / Grant.
const FSU_NOW_GAME = 'Florida State at Doak Campbell Stadium — 3:30 PM · ABC';
const FSU_NOW_NEWS = 'Terrance Grant flips to Florida';
const VANDY_NOW_GAME = 'Vanderbilt in the Swamp — 12:00 PM';
const VANDY_NOW_NEWS = 'Terrance Grant flips to Florida';
const KY_NOW_GAME = 'Kentucky at Kroger Field — 6:15 PM · ESPN';
const KY_NOW_NEWS = 'Moreno Fisher commits to Florida';
const STALE_NOW_NEWS_RE =
  /cyion\s+smith|lorenzo\s+mcmullen|samuel\s+bailey|florida 7,\s*oklahoma 23|moreno\s+fisher|florida 21,\s*kentucky 14|florida 34,\s*vanderbilt 27|terrance\s+grant/i;
/**
 * Posted Kentucky final — last-good Kroger / 5-4 / Fisher must not beat
 * Vanderbilt week. Older leftover boards stay in the same rewrite.
 */
const LEFTOVER_MISSOURI_NOW_RE =
  /missouri|faurot|4-0 heading into saturday|abc or sec network|12:00\s*[–-]\s*1:00|samuel\s+bailey|south carolina|4-1\s*·\s*sec home|12:45|visitors\s*[—–-]\s*easton royal|texas at dkr|dkr-texas|4-2 heading into saturday|12:00\s*pm\s*·\s*abc|georgia at mercedes|mercedes-benz|5-2 heading into saturday|florida 27,\s*texas 24|oklahoma in the swamp|7:45 pm · sec network|5-3\s*·\s*sec home saturday|florida 8,\s*georgia 27|moreno fisher|kentucky at kroger|kroger field|6:15 pm · espn|5-4 heading into saturday|florida 7,\s*oklahoma 23|vanderbilt|live — florida vs|6-4 heading|6-4\s*·\s*sec home saturday|florida 21,\s*kentucky 14|florida state at doak|doak campbell|7-4 heading into friday|assignment sunday|bowl — assignment|florida 26,\s*fsu 10/i;
/** Sep 21 was ABC-or-ESPN. SEC locked ABC Sep 27. Git ESPN overlay snapped NOW back. */
const MISSOURI_ESPN_NOW_RE = /missouri[\s\S]{0,80}espn|espn[\s\S]{0,80}missouri/i;

function pinMissouriAbcLine(line) {
  const text = String(line || '');
  if (!MISSOURI_ESPN_NOW_RE.test(text) && !(/3:30/i.test(text) && /espn/i.test(text) && /faurot|missouri/i.test(text))) {
    return text;
  }
  return text.replace(/\bESPN\b/g, 'ABC');
}

function leftoverMissouriBlob(data) {
  const parts = [];
  if (Array.isArray(data?.items)) parts.push(data.items.join(' '));
  if (Array.isArray(data?.ticker)) parts.push(data.ticker.join(' '));
  if (Array.isArray(data?.nowWeek)) {
    for (const row of data.nowWeek) {
      if (!row || typeof row !== 'object') continue;
      parts.push(`${row.key || ''} ${row.label || ''} ${(row.items || []).join(' ')}`);
    }
  }
  return parts.join(' ');
}

function pinLeftoverMissouriNow(data) {
  if (!data || typeof data !== 'object') return { data, changed: false };
  if (!LEFTOVER_MISSOURI_NOW_RE.test(leftoverMissouriBlob(data))) return { data, changed: false };
  const newsRow = Array.isArray(data.nowWeek)
    ? data.nowWeek.find((row) => row && (row.key === 'news' || row.label === 'News'))
    : null;
  const newsItems = Array.isArray(newsRow?.items)
    ? newsRow.items.map((s) => String(s || '').trim()).filter(Boolean)
    : [];
  return {
    data: {
      ...data,
      items: [`Game — ${BOWL_NOW_GAME}`, `Road — ${BOWL_NOW_ROAD}`, ...BOWL_SEASON_LINES],
      nowWeek: [
        { key: 'game', label: 'Game', items: [BOWL_NOW_GAME] },
        { key: 'road', label: 'Road', items: [BOWL_NOW_ROAD] },
        { key: 'season', label: 'Season', items: BOWL_SEASON_ITEMS.slice() },
      ],
      ...(Array.isArray(data.ticker)
        ? { ticker: [`Game — ${BOWL_NOW_GAME}`, `Road — ${BOWL_NOW_ROAD}`, ...BOWL_SEASON_LINES] }
        : {}),
    },
    changed: true,
  };
}

function pinMissouriAbcNow(data) {
  if (!data || typeof data !== 'object') return { data, changed: false };
  const out = { ...data };
  let changed = false;

  if (Array.isArray(out.items)) {
    const next = out.items.map((line) => (typeof line === 'string' ? pinMissouriAbcLine(line) : line));
    if (next.some((line, i) => line !== out.items[i])) {
      out.items = next;
      changed = true;
    }
  }
  if (Array.isArray(out.nowWeek)) {
    const next = out.nowWeek.map((row) => {
      if (!row || typeof row !== 'object') return row;
      const items = Array.isArray(row.items) ? row.items.map((s) => pinMissouriAbcLine(String(s || ''))) : row.items;
      if (JSON.stringify(items) !== JSON.stringify(row.items)) return { ...row, items };
      return row;
    });
    if (JSON.stringify(next) !== JSON.stringify(out.nowWeek)) {
      out.nowWeek = next;
      changed = true;
    }
  }
  if (Array.isArray(out.ticker)) {
    const next = out.ticker.map((line) => (typeof line === 'string' ? pinMissouriAbcLine(line) : line));
    if (next.some((line, i) => line !== out.ticker[i])) {
      out.ticker = next;
      changed = true;
    }
  }
  return { data: out, changed };
}

const TICKER_FALLBACK = {
  ok: true,
  status: 'ready',
  items: [
    `Game — ${BOWL_NOW_GAME}`,
    `Road — ${BOWL_NOW_ROAD}`,
    ...BOWL_SEASON_LINES,
  ],
  nowWeek: [
    { key: 'game', label: 'Game', items: [BOWL_NOW_GAME] },
    { key: 'road', label: 'Road', items: [BOWL_NOW_ROAD] },
    { key: 'season', label: 'Season', items: BOWL_SEASON_ITEMS.slice() },
  ],
  meta: { endpoint: 'ticker', cacheReason: 'now-edge-fallback' },
};

function isTickerPath(pathname) {
  return String(pathname || '').startsWith('/api/recruiting/hub/ticker');
}

function isSchedulePath(pathname) {
  const p = String(pathname || '');
  return p === '/api/schedule' || p.startsWith('/api/schedule/');
}

function isPingPath(pathname) {
  return String(pathname || '') === '/api/ping';
}

const NOW_BUST_COOKIE = 'gv-now-bust';
const NOW_BUST_VALUE = 'reliaquest-this';

function lockAbcOnlyString(value) {
  return String(value ?? '').replace(/ABC or ESPN/gi, 'ABC');
}

/** Saved iOS boards still carry the Oct 5 window. Network responses must not. */
function lockScheduleBroadcast(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.games)) return { data, changed: false };
  let changed = false;
  const games = data.games.map((game) => {
    if (!game || typeof game !== 'object') return game;
    const next = { ...game };
    let gameChanged = false;
    for (const key of ['tv', 'film', 'scoutingReport']) {
      if (typeof next[key] === 'string' && /ABC or ESPN/i.test(next[key])) {
        next[key] = lockAbcOnlyString(next[key]);
        gameChanged = true;
      }
    }
    if (Array.isArray(next.filmNotes)) {
      let notesChanged = false;
      const notes = next.filmNotes.map((note) => {
        if (typeof note !== 'string' || !/ABC or ESPN/i.test(note)) return note;
        notesChanged = true;
        return lockAbcOnlyString(note);
      });
      if (notesChanged) {
        next.filmNotes = notes;
        gameChanged = true;
      }
    }
    if (!gameChanged) return game;
    changed = true;
    return next;
  });
  if (!changed) return { data, changed: false };
  return { data: { ...data, games }, changed };
}

const JONES_DROPBACK =
  "Tramell Jones starts. Aaron Philo is the shoulder. This is Jones's first start. In relief he is 23 of 29 for 252, two scores and two picks. Colin Simmons has 8 sacks, 7 of them on true pass sets, and Lance Jackson has 14 pressures beside him. The ball has to be gone before that dropback becomes a sack. The line has to give him help.";

/** Render still has Philo's Missouri chart on the Texas card. Pin Jones on the way through. */
function pinTexasJonesCard(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.games)) return { data, changed: false };
  let changed = false;
  const games = data.games.map((game) => {
    if (!game || game.id !== 'texas') return game;
    const next = { ...game };
    const how = Array.isArray(next.howUFWins) ? next.howUFWins.slice() : null;
    if (how && how[2] !== JONES_DROPBACK) {
      how[2] = JONES_DROPBACK;
      next.howUFWins = how;
      changed = true;
    }
    if (Array.isArray(next.swing) && next.swing[2]) {
      const row = { ...next.swing[2] };
      if (row.name !== 'Tramell Jones Jr.' || row.role !== JONES_DROPBACK || (row.slug && row.slug !== 'tramell-jones-jr')) {
        row.name = 'Tramell Jones Jr.';
        row.role = JONES_DROPBACK;
        if (row.slug) row.slug = 'tramell-jones-jr';
        next.swing = next.swing.slice();
        next.swing[2] = row;
        changed = true;
      }
    }
    if (typeof next.film === 'string' && /Philo was a 70\.0/.test(next.film)) {
      next.film = next.film.replace(
        /At Missouri, Philo was a 70\.0 passer when the pocket was clean and a 56\.0 when it collapsed\. The pass-block grade was 55\.8\. /,
        "Tramell Jones starts. Aaron Philo is the shoulder. This is Jones's first start. "
      );
      changed = true;
    }
    if (typeof next.scoutingReport === 'string' && /Philo was a 70\.0/.test(next.scoutingReport)) {
      next.scoutingReport = next.scoutingReport.replace(
        /At Missouri, Philo was a 70\.0 passer when the pocket was clean and a 56\.0 when it collapsed\. The pass-block grade was 55\.8\. /,
        "Tramell Jones starts. Aaron Philo is the shoulder. This is Jones's first start. "
      );
      changed = true;
    }
    return changed ? next : game;
  });
  if (!changed) return { data, changed: false };
  return { data: { ...data, games }, changed: true };
}

const TEXAS_BOX = 'https://floridagators.com/sports/football/stats/2026/texas/boxscore/27909';
const GEORGIA_BOX = 'https://floridagators.com/sports/football/stats/2026/georgia/boxscore/27910';
const OKLAHOMA_BOX = 'https://floridagators.com/sports/football/stats/2026/oklahoma/boxscore/27911';
const KENTUCKY_BOX = 'https://floridagators.com/sports/football/stats/2026/kentucky/boxscore/27912';
const VANDY_BOX = 'https://floridagators.com/sports/football/stats/2026/vanderbilt/boxscore/27913';
const FSU_BOX = 'https://floridagators.com/sports/football/stats/2026/florida-state/boxscore/27914';
const BOWL_DATE = 'December 31, 2026 · 12:00 PM ET';
const BOWL_OPP = 'Nebraska';
const BOWL_TV = 'ESPN';
const BOWL_VENUE = 'Raymond James Stadium, Tampa FL';
const BOWL_LABEL = 'ReliaQuest Bowl';
const BOWL_KEY_TITLES = [
  'Make Them Drive It',
  'Don\'t Let Him Buy the Down',
  'When It\'s Short, Run It',
];
const BOWL_HOW_UF_WINS = [
  'Nebraska does not beat you over the top.\n\nThat is this offense. The Huskers rank 96th in explosive-play rate at 11.2 percent. Anthony Colandrea throws it 6.9 yards per attempt. They keep the ball: 72.1 plays a game, 15th nationally, and 32:41 of possession, 10th.\n\nThey live on first down.\n\nAdjusted rush EPA is 9th. Adjusted line yards are 3.21 a carry, 10th. Jamal Rule has 151 carries for 811 yards and six touchdowns. Colandrea has 110 for 498 and six more, and he has thrown for 2,649 yards. This is not a team that only hands it off. It is a team that stays on the field.\n\nFlorida can play this game. The Gators rank 25th in adjusted rush EPA allowed.\n\nDo not play them for the highlight. Win first down. Make it 2nd-and-7. Make them drive it.',
  'When they get behind the chains, they do not throw you open. They buy the stick.\n\nNebraska ranks 6th nationally in adjusted passing-down success at 35.7 percent. They convert 48.2 percent of third downs, 13th in the country.\n\nThat is Colandrea leaving the pocket.\n\nHis passing success is 44.7 percent. His rushing success is 58.3 percent. He has 498 rushing yards. The conversion is the scramble.\n\nFlorida is 121st at getting off the field, allowing 44.1 percent. If the scramble is live, that number decides the game.\n\nJayden Woods has 10 sacks and 14 tackles for loss. Florida sacks on 8.3 percent of dropbacks, 19th nationally.\n\nKeep the rush in his lap. Do not let the contain lane become the first down.',
  'Do not hunt shots on Thursday. Nebraska ranks 12th nationally in success rate allowed at 36.0 percent. Opponents convert 27.2 percent of third downs against them, 2nd in the country.\n\nThe hole is the short one.\n\nThey rank 88th in power success allowed at 74.2 percent. Opponents have converted 15 of 21 fourth downs, 71.4 percent, 128th nationally.\n\nJadan Baugh has carried it 216 times for 1,057 yards and 17 touchdowns. Florida stays on schedule at a 46.2 percent adjusted success rate, 23rd nationally.\n\nStay out of third-and-long against the second-best third-down defense in the country. When it is 3rd-and-1 or 4th-and-1, that is the snap they give you.\n\nHand it to Baugh. Finish it.',
];
const BOWL_SWING = [
  { name: 'Myles Graham', role: BOWL_HOW_UF_WINS[0] },
  { name: 'Jayden Woods', role: BOWL_HOW_UF_WINS[1] },
  { name: 'Jadan Baugh', role: BOWL_HOW_UF_WINS[2] },
];
const BOWL_FILM =
  'Make Them Drive It. Explosive rate 96th at 11.2 percent. 72.1 plays a game, 15th. 32:41 of possession, 10th. 9th adj rush EPA, 10th adj line yards at 3.21. Rule 151-811-6. Colandrea 110-498-6 and 2,649 passing yards. Florida 25th rush EPA allowed. Don\'t Let Him Buy the Down. 6th passing-down success at 35.7 percent. 13th on third at 48.2 percent. Colandrea pass success 44.7, rush success 58.3, 498 rushing yards. Woods 10 sacks, 14 tackles for loss. Florida 19th sack rate, 121st getting off the field at 44.1 percent. When It\'s Short, Run It. 12th success allowed at 36.0 percent. 2nd third downs allowed at 27.2 percent. 88th power allowed at 74.2 percent. 15-of-21 fourth downs, 128th. Baugh 216-1,057-17. Raymond James. Thursday 12:00 PM ET. ESPN.';
const BOWL_SCOUT =
  'Make Them Drive It. Explosive 96th at 11.2. 72.1 plays, 15th. 32:41 TOP, 10th. 9th adj rush EPA, 10th adj line yards at 3.21. Rule 151-811-6. Colandrea 110-498-6, 2,649 pass. Don\'t Let Him Buy the Down. 6th passing-down success 35.7. 13th on third at 48.2. Colandrea 44.7 pass / 58.3 rush. Woods 10 sacks, 14 TFL. Florida 19th sack rate, 121st getting off the field. When It\'s Short, Run It. 12th success allowed 36.0. 2nd third downs allowed 27.2. 88th power allowed 74.2. 15-of-21 fourth downs, 128th. Baugh 216-1,057-17. Raymond James. Thursday 12:00 PM ET. ESPN.';
const BOWL_TENDENCIES = [
  '96th explosive-play rate at 11.2 percent — 72.1 plays a game, 32:41 of possession',
  '6th passing-down success, 13th on third down at 48.2 percent — the scramble is the conversion',
  '2nd in third downs allowed at 27.2 percent — 88th in power, 15-of-21 on fourth down',
];
const BOWL_EDGE_GAME = {
  id: 'bowl',
  label: BOWL_LABEL,
  opp: BOWL_OPP,
  date: BOWL_DATE,
  venue: BOWL_VENUE,
  ufPct: 0,
  tv: BOWL_TV,
  keys: BOWL_KEY_TITLES.slice(),
  howUFWins: BOWL_HOW_UF_WINS.slice(),
  swing: BOWL_SWING.map((row) => ({ ...row })),
  film: BOWL_FILM,
  scoutingReport: BOWL_SCOUT,
  opponentTendencies: BOWL_TENDENCIES.slice(),
  pred: '',
  predUF: 0,
  predOpp: 0,
  predPending: true,
  filmWatched: false,
};
const VANDY_DATE = 'November 21, 2026 · 12:00 PM ET';
const VANDY_KEY_TITLES = [
  'Make the Freshman Beat You',
  'Take Away the One Guy',
  'Make the Drive Worth Seven',
];
const VANDY_HOW_UF_WINS = [
  'Vanderbilt cannot run the football. So do not let them pretend they can.\n\nThe Commodores are 133rd nationally in rushing yards, 134th in yards per carry and 119th in adjusted line yards. Alabama buried the point last week: 23 carries, 12 yards, two rushing first downs.\n\nThat leaves the game in the hands of true freshman Jared Curtis.\n\nCurtis has eight touchdowns against eight interceptions, and there is no safety net behind him with Blaze Berlowitz on IR. Alabama sacked him five times. His success rate ranks 117th nationally.\n\nFlorida should make him carry the game.\n\nForget trying to win some four-quarter wrestling match with Sedrick Alexander. Kill the run early, create obvious passing downs and let the front attack. Jayden Woods has six sacks and 10 tackles for loss. Florida has 26 sacks and ranks 23rd nationally in front-seven havoc.\n\nTake away the easy downs. Put the game on the freshman. Then go hunt him.',
  'Vanderbilt does not have an explosive offense. It has one player who can make it look like one.\n\nThe Commodores rank 103rd nationally in explosive-play rate. Florida allows an explosive on just 9.2 percent of plays, 18th nationally.\n\nThen there is Junior Sherrill.\n\nSherrill has 63 catches for 847 yards, accounting for 37 percent of Vanderbilt’s passing production. He ranks 13th nationally in receptions and 15th in receiving yards. Against Alabama, when Vanderbilt managed 12 rushing yards all afternoon, Sherrill caught seven passes for 100 yards on 12 targets, including a 44-yarder.\n\nThat was the offense.\n\nFlorida cannot let him become the answer on money downs. The Gators rank 124th at getting off the field on third down. One conversion to Sherrill becomes three more snaps. Three more snaps become another opportunity for a freshman quarterback to find the only matchup he trusts.\n\nAlabama held Vanderbilt to 2-of-15 on third down. That is the blueprint.\n\nErase Sherrill and make Curtis find somebody else. Vanderbilt has not shown that is an offense it can live on.',
  'Do not spend Saturday hunting explosives. Vanderbilt does not give many away.\n\nThe Commodores rank 31st nationally in explosiveness allowed.\n\nWhat they do give you is another down.\n\nOpponents convert 42.5 percent of third downs against Vanderbilt, 111th nationally. The Commodores are 118th in third-down EPA allowed and 122nd in power success allowed. They struggle to end drives, and when the yardage gets short, they struggle to win the snap.\n\nThat plays directly into Florida’s hands.\n\nThe Gators are 13th nationally in completion percentage and 27th in adjusted success. Jadan Baugh has carried it 178 times for 905 yards and 15 touchdowns. Florida has scored on 90 percent of its red-zone trips and turned 73 percent of them into touchdowns.\n\nSo take what Vanderbilt gives you. Stay ahead of the chains. Convert the third down. Hand it to Baugh when the field gets tight.\n\nAnd when the drive reaches the red zone, do not settle.\n\nSenior Day is not a field-goal game. Get there. Hand it to Baugh. Finish it.',
];
const VANDY_SWING = [
  { name: 'Jayden Woods', role: VANDY_HOW_UF_WINS[0] },
  { name: 'Cormani McClain', role: VANDY_HOW_UF_WINS[1] },
  { name: 'Jadan Baugh', role: VANDY_HOW_UF_WINS[2] },
];
const VANDY_FILM =
  'Make the Freshman Beat You. Vanderbilt cannot run. 133rd in rushing yards, 134th in yards per carry, 119th in adjusted line yards. Alabama: 23 carries, 12 yards, two rushing first downs. Curtis eight touchdowns, eight interceptions. Sacked five times. Success rate 117th. Woods six sacks, 10 tackles for loss. Florida 26 sacks, 23rd in front-seven havoc. Take Away the One Guy. Sherrill 63-847, 37 percent of the passing. 13th in receptions, 15th in yards. Alabama: seven for 100, 44-yarder. Florida 18th in explosives allowed at 9.2 percent, 124th getting off the field. Alabama held them to 2-of-15. Make the Drive Worth Seven. Vanderbilt 31st in explosiveness allowed. 111th in third downs allowed at 42.5 percent, 118th in third-down EPA allowed, 122nd in power. Florida 13th in completion, 27th in adjusted success. Baugh 178-905-15. Red zone 90 percent scores, 73 percent touchdowns. The Swamp. 12:00 PM ET.';
const VANDY_SCOUT =
  'Make the Freshman Beat You. Vanderbilt cannot run. 133rd in rushing yards, 134th in yards per carry, 119th in adjusted line yards. Alabama: 23 carries, 12 yards. Curtis eight TDs, eight INTs. Success rate 117th. Woods six sacks, 10 TFLs. Florida 26 sacks, 23rd in front-seven havoc. Take Away the One Guy. Sherrill 63-847, 37 percent of the passing. Alabama: seven for 100, 44-yarder. Florida 18th in explosives allowed, 124th getting off the field. Alabama held them to 2-of-15. Make the Drive Worth Seven. Vanderbilt 31st in explosiveness allowed. 111th in third downs allowed at 42.5 percent, 122nd in power. Baugh 178-905-15. Red zone 90/73. The Swamp. 12:00 PM ET.';
const VANDY_PRED = 'UF 24 · Vanderbilt 17';
const VANDY_RADAR = [
  { label: 'Run Game', uf: 66, opp: 46 },
  { label: 'Pass Efficiency', uf: 68, opp: 58 },
  { label: 'Front 7', uf: 68, opp: 50 },
  { label: 'Secondary', uf: 54, opp: 56 },
  { label: 'Special Teams', uf: 54, opp: 72 },
  { label: 'Coaching Edge', uf: 56, opp: 50 },
];
const FSU_DATE = 'November 27, 2026 · 3:30 PM ET';
const FSU_TV = 'ABC';
const FSU_PRED = 'UF 27 · FSU 23';
const FSU_KEY_TITLES = [
  'Keep Them on Their Side',
  'Break the First Tackle, Find the Field',
  'Take Away Their Second Down',
];
const FSU_HOW_UF_WINS = [
  'Florida State is two different offenses depending on which side of the 50 it is playing on.\n\nIn its own half, FSU has a 40.6 percent success rate, 110th nationally, with 0.00 EPA. Cross midfield and everything changes: 48.3 percent success, 41st nationally, and +0.19 EPA, 29th.\n\nDo not let them become that offense.\n\nJayden Woods and the Florida defense need to kill drives before the field flips. Force FSU to keep operating in the part of the field where it has been ordinary. Make them earn the right to cross the 50 instead of giving them the field where their offense comes alive.',
  'Florida State\'s run defense has a second-level problem.\n\nThe Seminoles rank 121st in line yards allowed, 112th in stuff rate and 131st in open-field yards allowed at 1.60 per carry. Get through the first wave and there is yardage waiting behind it.\n\nThat is where Jadan Baugh can change the game.\n\nBaugh has 197 carries for 981 yards and 16 touchdowns. Florida does not need to spend all afternoon trying to overpower FSU at the line. Get Baugh through it. Make the first defender miss, reach the second level and force a defense that has struggled in space to finish the play.',
  'First down sets the trap.\n\nFlorida State has succeeded on just 42.2 percent of first downs, 90th nationally. Second down is different. The Seminoles produce +0.18 EPA on second down, 31st in the country.\n\nSo take that down away from them before it arrives.\n\nMyles Graham and the Florida front need to win first down and create 2nd-and-long. Make FSU use its best down from its worst situation. Stop the first-down run, close the easy throwing window and force the Seminoles behind schedule.\n\nWin first down, and second down stops belonging to them.',
];
const FSU_SWING = [
  { name: 'Jayden Woods', role: FSU_HOW_UF_WINS[0] },
  { name: 'Jadan Baugh', role: FSU_HOW_UF_WINS[1] },
  { name: 'Myles Graham', role: FSU_HOW_UF_WINS[2] },
];
const FSU_FILM =
  'Keep Them on Their Side. Own half 40.6 percent success, 110th, 0.00 EPA. Across midfield 48.3 percent, 41st, +0.19 EPA, 29th. Woods. Kill the drive before the field flips. Break the First Tackle, Find the Field. 121st in line yards allowed, 112th in stuff rate, 131st in open-field yards at 1.60 a carry. Baugh 197-981-16. Get him through the first wave. Take Away Their Second Down. First down 42.2 percent success, 90th. Second down +0.18 EPA, 31st. Graham. Win first down. Make 2nd-and-long. Doak. Friday 3:30 PM ET. ABC.';
const FSU_SCOUT =
  'Keep Them on Their Side. Own half 40.6 percent success, 110th, 0.00 EPA. Across midfield 48.3 percent, 41st, +0.19 EPA, 29th. Woods. Break the First Tackle, Find the Field. 121st in line yards, 112th in stuff, 131st in open-field at 1.60. Baugh 197-981-16. Take Away Their Second Down. First down 42.2 percent, 90th. Second down +0.18 EPA, 31st. Graham. Win first down. Doak. Friday 3:30 PM ET. ABC.';
const FSU_RADAR = [
  { label: 'Run Game', uf: 58, opp: 66 },
  { label: 'Pass Efficiency', uf: 64, opp: 62 },
  { label: 'Front 7', uf: 68, opp: 54 },
  { label: 'Secondary', uf: 56, opp: 52 },
  { label: 'Special Teams', uf: 55, opp: 55 },
  { label: 'Coaching Edge', uf: 54, opp: 58 },
];
const KY_DATE = 'November 14, 2026 · 6:15 PM ET';
const KY_TV = 'ESPN';
const KY_PRED = 'UF 22 · Kentucky 23';
const KY_KEY_TITLES = [
  'Take Away the Run',
  'Stay Alive on Third',
  "Don't Give Them the Ball",
];
const KY_HOW_UF_WINS = [
  'Kentucky can run it. That is the whole offense.\n\nThe Wildcats sit 37th nationally in rush EPA and 19th in adjusted line yards. They are 6th in adjusted standard-down success. Lead back CJ Baxter is at 5.5 yards a carry with eight rushing touchdowns. Jason Patterson is at 6.1. Kentucky has 16 rushing touchdowns through nine games.\n\nFlorida does not need to manufacture anything exotic here. Win first down, choke off Baxter, and make Kentucky play through the weakness of its offense.\n\nTake the run away and the Wildcats are 81st in pass EPA and 115th in yards per attempt.\n\nIf the Gators own first down, Kentucky has to throw it.',
  'Kentucky’s defense is good enough to keep Florida off schedule. The mistake would be assuming the drive is over when it reaches third down.\n\nFor everything the Wildcats do well defensively, they do not get off the field. Kentucky is 132nd in third-down conversions allowed at 47.7 percent and 115th in third-down EPA allowed.\n\nThat is Florida’s opening.\n\nThe Gators are 48th in third-down conversion rate at 42.0 percent and 39th in third-down EPA.\n\nThis does not have to be four quarters of winning every first down at Kroger Field. Stay alive. Convert. Make Kentucky earn every stop.\n\nWhen it is third down, they are the ones in trouble.',
  'Kentucky does not beat you with explosives. The Wildcats are 100th in explosive play rate.\n\nThey wait for the ball.\n\nKentucky is 7th nationally in interceptions at 1.33 per game, 5th in takeaways at 2.00 per game and 11th in interception rate. Florida is 110th at avoiding interceptions and has thrown 1.11 per game, 123rd nationally.\n\nFlorida cannot play that game in Lexington.\n\nProtect it. Run it enough that Jones is throwing on Florida’s terms. Make Kentucky drive the field instead of handing it the possession that decides the game.\n\nDo not give a 7-2 team at home the possession that beats you.',
];
const KY_SWING = [
  { name: 'Myles Graham', role: KY_HOW_UF_WINS[0] },
  { name: 'Tramell Jones Jr.', role: KY_HOW_UF_WINS[1] },
  { name: 'Jadan Baugh', role: KY_HOW_UF_WINS[2] },
];
const KY_FILM =
  'Take Away the Run. Kentucky can run it. 37th in rush EPA, 19th in adjusted line yards, 6th in adjusted standard-down success. Baxter 5.5 a carry, eight rushing scores. Patterson 6.1. Sixteen rushing touchdowns. Stay Alive on Third. 132nd in third-down conversions allowed, 47.7 percent. 115th in third-down EPA allowed. Florida is 48th at 42.0 percent. Don\'t Give Them the Ball. 100th in explosive play rate. 7th in interceptions, 1.33 a game. 5th in takeaways. Florida is 110th at avoiding interceptions, 1.11 a game. Kroger Field. 6:15 PM ET. ESPN.';
const KY_SCOUT =
  'Take Away the Run. Kentucky can run it. 37th in rush EPA, 19th in adjusted line yards. 6th in adjusted standard-down success. Baxter 5.5 a carry, eight scores. Patterson 6.1. Sixteen rushing touchdowns. Stay Alive on Third. 132nd in third-down conversions allowed, 47.7 percent. Florida is 48th at 42.0 percent. Don\'t Give Them the Ball. 100th in explosive play rate. 7th in interceptions, 1.33 a game. 5th in takeaways. Florida is 110th at avoiding interceptions, 1.11 a game. Kroger Field. 6:15 PM ET. ESPN.';
/** Sit stamp — Kentucky 7-2 at home, 10th adj success / 19th line yards / 37th rush EPA. Florida 5-4, 72nd rush EPA, 41st pass EPA, 104th pass EPA allowed. Not the 48% formula hexagon. */
const KY_RADAR = [
  { label: 'Run Game', uf: 52, opp: 66 },
  { label: 'Pass Efficiency', uf: 68, opp: 56 },
  { label: 'Front 7', uf: 54, opp: 64 },
  { label: 'Secondary', uf: 50, opp: 64 },
  { label: 'Special Teams', uf: 55, opp: 55 },
  { label: 'Coaching Edge', uf: 48, opp: 58 },
];

/** Charles Oklahoma 3 Keys — pin on the wire so iOS last-good / URLCache cannot keep the empty Saturday board. */
const OU_KEY_TITLES = [
  'Make Them One-Dimensional',
  'Find the Explosive',
  'Get to Third-and-Long',
];
const OU_HOW_UF_WINS = [
  'Oklahoma cannot run it.\n\nThe Sooners sit 137th nationally in rush EPA (-0.145), average 3.2 yards per carry and have scored only three rushing touchdowns through eight games. Lead back Lloyd Avant is at -0.11 EPA.\n\nFlorida does not need to manufacture anything exotic here. Win first down, choke off the run and make Oklahoma play the game through the weakness of its offense.\n\nIf the Gators own first down, Oklahoma starts every series in trouble.',
  "Oklahoma’s defense is legitimately good. The mistake would be treating it like Georgia’s.\n\nThe Sooners are excellent at keeping offenses off schedule, but the contradiction is sitting right there: 111th in explosiveness allowed despite ranking among the nation's best in success rate.\n\nThat is Florida’s opening.\n\nWith the Gators sitting 21st in pass EPA (+0.374), this does not have to be four quarters of consistently beating Oklahoma down after down. Florida needs to recognize when the shot is there and connect.\n\nDo not chase five yards every snap. Find the play worth 30.",
  'Everything Oklahoma struggles with offensively becomes worse when the chains turn against it.\n\nThe Sooners rank 133rd in standard-down success rate and 133rd on first down. Get them to third-and-long and the numbers collapse to 24.5% success and -0.56 EPA, 134th nationally.\n\nThat puts the game directly into the strength of a Florida front with 23 sacks.\n\nWin first down. Create third-and-long. Turn the rush loose.',
];
const OU_SWING = [
  { name: 'Myles Graham', role: OU_HOW_UF_WINS[0] },
  { name: 'Tramell Jones Jr.', role: OU_HOW_UF_WINS[1] },
  { name: 'Jayden Woods', role: OU_HOW_UF_WINS[2] },
];
const OU_FILM =
  'Make Them One-Dimensional. Oklahoma cannot run it. 137th in rush EPA, 3.2 yards a carry, three rushing touchdowns. Find the Explosive. They are 111th in explosiveness allowed. Florida is 21st in pass EPA. Do not chase five yards every snap. Find the play worth 30. Get to Third-and-Long. 133rd on first down. Third-and-long is 24.5 percent and minus-0.56 EPA, 134th. Florida has 23 sacks. The Swamp. 7:45 PM ET. SEC Network.';
const OU_SCOUT =
  'Make Them One-Dimensional. Oklahoma cannot run it. 137th in rush EPA, 3.2 yards a carry, three rushing touchdowns. Find the Explosive. They are 111th in explosiveness allowed. Florida is 21st in pass EPA. Find the play worth 30. Get to Third-and-Long. 133rd on first down. Third-and-long is 24.5 percent, 134th. Florida has 23 sacks. The Swamp. 7:45 PM ET. SEC Network.';
const OU_PRED = 'UF 27 · Oklahoma 24';
const OU_RADAR = [
  { label: 'Run Game', uf: 66, opp: 48 },
  { label: 'Pass Efficiency', uf: 68, opp: 64 },
  { label: 'Front 7', uf: 70, opp: 54 },
  { label: 'Secondary', uf: 54, opp: 70 },
  { label: 'Special Teams', uf: 55, opp: 55 },
  { label: 'Coaching Edge', uf: 50, opp: 56 },
];
const OU_VISITORS = {
  gameId: 'oklahoma',
  opponent: 'Oklahoma',
  dateLabel: 'Nov 7',
  chaseLabel: 'Expected Oklahoma visit · Nov 7',
  source:
    'Expected / planning, not confirmed on campus. Plans can change. Fisher is the official visitor Nov 6–8. Holston and Steele are on the On3 Nov 7 card. Boyd is dated by 247 for Saturday; he is not on that On3 card.',
  visitors: [
    {
      slug: 'moreno-fisher',
      name: 'Moreno Fisher',
      position: 'OT',
      school: 'William Amos Hough (Charlotte, NC)',
      stars: 3,
      classYear: 2027,
    },
    {
      slug: 'nathan-holston',
      name: 'Nathan Holston',
      position: 'CB',
      school: 'Sandy Creek (Tyrone, GA)',
      stars: 4,
      classYear: 2028,
    },
    {
      slug: 'lee-steele',
      name: 'Lee Steele',
      position: 'TE',
      school: 'Orange Beach (Orange Beach, AL)',
      stars: 4,
      classYear: 2028,
    },
    {
      slug: 'tyler-boyd',
      name: 'Tyler Boyd',
      position: 'CB',
      school: 'Carrollton (Carrollton, GA)',
      stars: 4,
      classYear: 2028,
    },
  ],
};

function oklahomaKeysNeedPin(ou) {
  const keys = Array.isArray(ou?.keys) ? ou.keys.map((k) => String(k || '').trim()) : [];
  if (keys.length !== 3) return true;
  if (keys.some((k) => /win early downs|protect the football|limit explosives/i.test(k))) return true;
  if (
    keys[0] !== OU_KEY_TITLES[0] ||
    keys[1] !== OU_KEY_TITLES[1] ||
    keys[2] !== OU_KEY_TITLES[2]
  ) {
    return true;
  }
  const how = Array.isArray(ou?.howUFWins) ? ou.howUFWins.map((n) => String(n || '')) : [];
  if (how.length < 3) return true;
  if (!/137th/.test(how[0]) || !/111th/.test(how[1]) || !/24\.5%/.test(how[2])) return true;
  const swing = Array.isArray(ou?.swing) ? ou.swing : [];
  if (swing.length < 3) return true;
  if (
    swing[0]?.name !== 'Myles Graham' ||
    swing[1]?.name !== 'Tramell Jones Jr.' ||
    swing[2]?.name !== 'Jayden Woods'
  ) {
    return true;
  }
  if (Array.isArray(swing) && swing.some((row) => /QB1|Pace vs SEC-speed/i.test(`${row?.name || ''} ${row?.role || ''}`))) {
    return true;
  }
  if (Number(ou?.ufPct) !== 50 || String(ou?.pred || '') !== OU_PRED || Number(ou?.predUF) !== 27 || Number(ou?.predOpp) !== 24) {
    return true;
  }
  const radar = Array.isArray(ou?.radar) ? ou.radar : [];
  if (radar.length < 6) return true;
  if (Number(radar[0]?.uf) !== 66 || Number(radar[0]?.opp) !== 48) return true;
  if (Number(radar[3]?.uf) !== 54 || Number(radar[3]?.opp) !== 70) return true;
  return false;
}

function oklahomaVisitorsNeedPin(ou) {
  const panel = ou?.expectedVisitors;
  const slugs = Array.isArray(panel?.visitors)
    ? panel.visitors.map((v) => String(v?.slug || '').trim())
    : [];
  if (slugs.length !== 4) return true;
  return (
    slugs[0] !== 'moreno-fisher' ||
    slugs[1] !== 'nathan-holston' ||
    slugs[2] !== 'lee-steele' ||
    slugs[3] !== 'tyler-boyd'
  );
}

function oklahomaFinalNeedPin(ou) {
  return Number(ou?.finalUF) !== 7 || Number(ou?.finalOpp) !== 23 || ou?.finalSource !== 'official';
}

function kentuckyKeysNeedPin(ky) {
  const keys = Array.isArray(ky?.keys) ? ky.keys.map((k) => String(k || '').trim()) : [];
  if (keys.length !== 3) return true;
  if (keys.some((k) => /physical run fits|win the trenches|finish in red zone/i.test(k))) return true;
  if (
    keys[0] !== KY_KEY_TITLES[0] ||
    keys[1] !== KY_KEY_TITLES[1] ||
    keys[2] !== KY_KEY_TITLES[2]
  ) {
    return true;
  }
  const swing = Array.isArray(ky?.swing) ? ky.swing : [];
  if (swing[0]?.name !== 'Myles Graham' || swing[1]?.name !== 'Tramell Jones Jr.' || swing[2]?.name !== 'Jadan Baugh') {
    return true;
  }
  return String(ky?.film || '') !== KY_FILM;
}

function kentuckyWindowNeedPin(ky) {
  return ky?.tv !== KY_TV || !/6:15/.test(String(ky?.date || ''));
}

function kentuckyEdgeNeedPin(ky) {
  if (Number(ky?.ufPct) !== 48 || String(ky?.pred || '') !== KY_PRED || Number(ky?.predUF) !== 22 || Number(ky?.predOpp) !== 23) {
    return true;
  }
  if (ky?.predSat !== true) return true;
  const radar = Array.isArray(ky?.radar) ? ky.radar : [];
  if (radar.length < 6) return true;
  if (Number(radar[0]?.uf) !== 52 || Number(radar[0]?.opp) !== 66) return true;
  if (Number(radar[1]?.uf) !== 68 || Number(radar[1]?.opp) !== 56) return true;
  if (Number(radar[2]?.uf) !== 54 || Number(radar[2]?.opp) !== 64) return true;
  if (Number(radar[3]?.uf) !== 50 || Number(radar[3]?.opp) !== 64) return true;
  if (Number(radar[5]?.uf) !== 48 || Number(radar[5]?.opp) !== 58) return true;
  return false;
}

function kentuckyFinalNeedPin(ky) {
  return Number(ky?.finalUF) !== 21 || Number(ky?.finalOpp) !== 14 || ky?.finalSource !== 'official';
}

function vanderbiltWindowNeedPin(vu) {
  const date = String(vu?.date || '');
  if (/12:00\s*[–-]\s*1:00/.test(date)) return true;
  return date !== VANDY_DATE;
}

function vanderbiltKeysNeedPin(vu) {
  const keys = Array.isArray(vu?.keys) ? vu.keys.map((k) => String(k || '').trim()) : [];
  if (keys.length !== 3) return true;
  if (keys.some((k) => /execute early|avoid complacency|develop depth/i.test(k))) return true;
  if (
    keys[0] !== VANDY_KEY_TITLES[0] ||
    keys[1] !== VANDY_KEY_TITLES[1] ||
    keys[2] !== VANDY_KEY_TITLES[2]
  ) {
    return true;
  }
  const swing = Array.isArray(vu?.swing) ? vu.swing : [];
  if (swing[0]?.name !== 'Jayden Woods' || swing[1]?.name !== 'Cormani McClain' || swing[2]?.name !== 'Jadan Baugh') {
    return true;
  }
  if (swing.some((row) => /backup units|qb1/i.test(`${row?.name || ''} ${row?.role || ''}`))) return true;
  if (/vanderbilt improving/i.test(String(vu?.film || ''))) return true;
  if (String(vu?.film || '') !== VANDY_FILM) return true;
  const how = Array.isArray(vu?.howUFWins) ? vu.howUFWins.map((n) => String(n || '')) : [];
  if (how.length < 3) return true;
  if (!/133rd nationally in rushing yards/.test(how[0])) return true;
  if (!/37 percent of Vanderbilt/.test(how[1])) return true;
  if (!/Senior Day is not a field-goal game/.test(how[2])) return true;
  return false;
}

function vanderbiltEdgeNeedPin(vu) {
  if (Number(vu?.ufPct) !== 62 || String(vu?.pred || '') !== VANDY_PRED || Number(vu?.predUF) !== 24 || Number(vu?.predOpp) !== 17) {
    return true;
  }
  if (vu?.predSat !== true) return true;
  const radar = Array.isArray(vu?.radar) ? vu.radar : [];
  if (radar.length < 6) return true;
  if (Number(radar[0]?.uf) !== 66 || Number(radar[0]?.opp) !== 46) return true;
  if (Number(radar[1]?.uf) !== 68 || Number(radar[1]?.opp) !== 58) return true;
  if (Number(radar[2]?.uf) !== 68 || Number(radar[2]?.opp) !== 50) return true;
  if (Number(radar[3]?.uf) !== 54 || Number(radar[3]?.opp) !== 56) return true;
  if (Number(radar[4]?.uf) !== 54 || Number(radar[4]?.opp) !== 72) return true;
  if (Number(radar[5]?.uf) !== 56 || Number(radar[5]?.opp) !== 50) return true;
  return false;
}

function vanderbiltFinalNeedPin(vu) {
  return Number(vu?.finalUF) !== 34 || Number(vu?.finalOpp) !== 27 || vu?.finalSource !== 'official';
}

function fsuWindowNeedPin(fsu) {
  return fsu?.tv !== FSU_TV || String(fsu?.date || '') !== FSU_DATE;
}

function fsuFinalNeedPin(fsu) {
  return Number(fsu?.finalUF) !== 26 || Number(fsu?.finalOpp) !== 10 || fsu?.finalSource !== 'official';
}

function bowlOppIsOfficial(game) {
  const opp = String(game?.opp || '').trim();
  return Boolean(opp) && !/^(tbd|—|-)$/i.test(opp);
}

function bowlNeedPin(game) {
  if (!game || typeof game !== 'object') return true;
  if (
    String(game.opp || '').trim() !== BOWL_OPP ||
    String(game.date || '') !== BOWL_DATE ||
    String(game.tv || '').trim() !== BOWL_TV ||
    String(game.venue || '').trim() !== BOWL_VENUE ||
    String(game.label || '').trim() !== BOWL_LABEL
  ) {
    return true;
  }
  const keys = Array.isArray(game.keys) ? game.keys.map((k) => String(k || '').trim()) : [];
  if (
    keys.length !== 3 ||
    keys[0] !== BOWL_KEY_TITLES[0] ||
    keys[1] !== BOWL_KEY_TITLES[1] ||
    keys[2] !== BOWL_KEY_TITLES[2]
  ) {
    return true;
  }
  const how = Array.isArray(game.howUFWins) ? game.howUFWins.map((n) => String(n || '')) : [];
  if (how.length < 3) return true;
  if (!/96th in explosive-play rate/.test(how[0])) return true;
  if (!/contain lane become the first down/.test(how[1])) return true;
  if (!/15 of 21 fourth downs/.test(how[2])) return true;
  const swing = Array.isArray(game.swing) ? game.swing : [];
  if (swing[0]?.name !== 'Myles Graham' || swing[1]?.name !== 'Jayden Woods' || swing[2]?.name !== 'Jadan Baugh') {
    return true;
  }
  if (String(game.film || '') !== BOWL_FILM) return true;
  return false;
}

/** Installed radar still first-word splits opponentName — "Florida State" became UF / Florida. */
function fsuLegendNeedPin(fsu) {
  return String(fsu?.opp || '').trim() !== 'FSU';
}

function fsuKeysNeedPin(fsu) {
  const keys = Array.isArray(fsu?.keys) ? fsu.keys.map((k) => String(k || '').trim()) : [];
  if (keys.length !== 3) return true;
  if (keys.some((k) => /win field position|avoid penalties|win turnover margin/i.test(k))) return true;
  if (
    keys[0] !== FSU_KEY_TITLES[0] ||
    keys[1] !== FSU_KEY_TITLES[1] ||
    keys[2] !== FSU_KEY_TITLES[2]
  ) {
    return true;
  }
  const swing = Array.isArray(fsu?.swing) ? fsu.swing : [];
  if (swing[0]?.name !== 'Jayden Woods' || swing[1]?.name !== 'Jadan Baugh' || swing[2]?.name !== 'Myles Graham') {
    return true;
  }
  if (swing.some((row) => /qb1|contain their te/i.test(`${row?.name || ''} ${row?.role || ''}`))) return true;
  if (/uf takes doak|faulkner wins early|take away the keep/i.test(String(fsu?.film || ''))) return true;
  if (String(fsu?.film || '') !== FSU_FILM) return true;
  const how = Array.isArray(fsu?.howUFWins) ? fsu.howUFWins.map((n) => String(n || '')) : [];
  if (how.length < 3) return true;
  if (!/40\.6 percent success rate/.test(how[0])) return true;
  if (!/121st in line yards allowed/.test(how[1])) return true;
  if (!/second down stops belonging to them/.test(how[2])) return true;
  return false;
}

function fsuEdgeNeedPin(fsu) {
  if (Number(fsu?.ufPct) !== 58 || String(fsu?.pred || '') !== FSU_PRED || Number(fsu?.predUF) !== 27 || Number(fsu?.predOpp) !== 23) {
    return true;
  }
  if (fsu?.predSat !== true) return true;
  const radar = Array.isArray(fsu?.radar) ? fsu.radar : [];
  if (radar.length < 6) return true;
  if (Number(radar[0]?.uf) !== 58 || Number(radar[0]?.opp) !== 66) return true;
  if (Number(radar[1]?.uf) !== 64 || Number(radar[1]?.opp) !== 62) return true;
  if (Number(radar[2]?.uf) !== 68 || Number(radar[2]?.opp) !== 54) return true;
  if (Number(radar[3]?.uf) !== 56 || Number(radar[3]?.opp) !== 52) return true;
  if (Number(radar[5]?.uf) !== 54 || Number(radar[5]?.opp) !== 58) return true;
  return false;
}

/** Render can still be on FSU week. Stamp the final, point the board at the bowl. */
function pinVanderbiltWeek(data) {
  if (!data || typeof data !== 'object') return { data, changed: false };
  const next = { ...data };
  let changed = false;
  if (Array.isArray(next.games)) {
    const officialBowl = next.games.find((game) => game && bowlOppIsOfficial(game) && String(game.id || '') === 'bowl');
    const pointer = officialBowl?.id || 'bowl';
    if (next.currentGameId !== pointer) {
      next.currentGameId = pointer;
      changed = true;
    }
    if (!next.games.some((game) => game && String(game.id || '') === 'bowl')) {
      next.games = [...next.games, { ...BOWL_EDGE_GAME }];
      changed = true;
    }
  }
  if (Array.isArray(next.games)) {
    next.games = next.games.map((game) => {
      if (!game || typeof game !== 'object') return game;
      if (game.id === 'texas') {
        if (Number(game.finalUF) === 27 && Number(game.finalOpp) === 24 && game.finalSource === 'official') {
          return game;
        }
        changed = true;
        return {
          ...game,
          finalUF: 27,
          finalOpp: 24,
          finalSource: 'official',
          boxScoreUrl: game.boxScoreUrl || TEXAS_BOX,
        };
      }
      if (game.id === 'uga') {
        if (Number(game.finalUF) === 8 && Number(game.finalOpp) === 27 && game.finalSource === 'official') {
          return game;
        }
        changed = true;
        return {
          ...game,
          finalUF: 8,
          finalOpp: 27,
          finalSource: 'official',
          boxScoreUrl: game.boxScoreUrl || GEORGIA_BOX,
        };
      }
      if (game.id === 'oklahoma') {
        let ou = game;
        let ouChanged = false;
        if (ou.tv !== 'SEC Network' || !/7:45/.test(String(ou.date || ''))) {
          ou = { ...ou, tv: 'SEC Network', date: 'November 7, 2026 · 7:45 PM ET' };
          ouChanged = true;
        }
        if (oklahomaFinalNeedPin(ou)) {
          ou = {
            ...ou,
            finalUF: 7,
            finalOpp: 23,
            finalSource: 'official',
            boxScoreUrl: ou.boxScoreUrl || OKLAHOMA_BOX,
          };
          ouChanged = true;
        }
        if (oklahomaKeysNeedPin(ou)) {
          ou = {
            ...ou,
            keys: OU_KEY_TITLES.slice(),
            howUFWins: OU_HOW_UF_WINS.slice(),
            swing: OU_SWING.map((row) => ({ ...row })),
            film: OU_FILM,
            scoutingReport: OU_SCOUT,
            ufPct: 50,
            pred: OU_PRED,
            predUF: 27,
            predOpp: 24,
            predSat: true,
            predConfidence: 64,
            predMovement: 'down',
            ufPctDelta: -13,
            radar: OU_RADAR.map((axis) => ({ ...axis })),
          };
          ouChanged = true;
        }
        if (oklahomaVisitorsNeedPin(ou)) {
          ou = {
            ...ou,
            expectedVisitors: {
              ...OU_VISITORS,
              visitors: OU_VISITORS.visitors.map((row) => ({ ...row })),
            },
          };
          ouChanged = true;
        }
        if (ouChanged) {
          changed = true;
          return ou;
        }
        return game;
      }
      if (game.id === 'kentucky') {
        let ky = game;
        let kyChanged = false;
        if (kentuckyWindowNeedPin(ky)) {
          ky = { ...ky, tv: KY_TV, date: KY_DATE };
          kyChanged = true;
        }
        if (kentuckyFinalNeedPin(ky)) {
          ky = {
            ...ky,
            finalUF: 21,
            finalOpp: 14,
            finalSource: 'official',
            boxScoreUrl: ky.boxScoreUrl || KENTUCKY_BOX,
          };
          kyChanged = true;
        }
        if (kentuckyKeysNeedPin(ky)) {
          ky = {
            ...ky,
            keys: KY_KEY_TITLES.slice(),
            howUFWins: KY_HOW_UF_WINS.slice(),
            swing: KY_SWING.map((row) => ({ ...row })),
            film: KY_FILM,
            scoutingReport: KY_SCOUT,
            filmWatched: false,
          };
          kyChanged = true;
        }
        if (kentuckyEdgeNeedPin(ky)) {
          ky = {
            ...ky,
            ufPct: 48,
            pred: KY_PRED,
            predUF: 22,
            predOpp: 23,
            predSat: true,
            predConfidence: 69,
            predMovement: 'down',
            ufPctDelta: -15,
            radar: KY_RADAR.map((axis) => ({ ...axis })),
          };
          kyChanged = true;
        }
        if (kyChanged) {
          changed = true;
          return ky;
        }
        return game;
      }
      if (game.id === 'vandy') {
        let vu = game;
        let vuChanged = false;
        if (vanderbiltWindowNeedPin(vu)) {
          vu = { ...vu, date: VANDY_DATE };
          vuChanged = true;
        }
        if (vanderbiltFinalNeedPin(vu)) {
          vu = {
            ...vu,
            finalUF: 34,
            finalOpp: 27,
            finalSource: 'official',
            boxScoreUrl: vu.boxScoreUrl || VANDY_BOX,
          };
          vuChanged = true;
        }
        if (vanderbiltKeysNeedPin(vu)) {
          vu = {
            ...vu,
            keys: VANDY_KEY_TITLES.slice(),
            howUFWins: VANDY_HOW_UF_WINS.slice(),
            swing: VANDY_SWING.map((row) => ({ ...row })),
            film: VANDY_FILM,
            scoutingReport: VANDY_SCOUT,
            filmWatched: false,
          };
          vuChanged = true;
        }
        if (vanderbiltEdgeNeedPin(vu)) {
          vu = {
            ...vu,
            ufPct: 62,
            pred: VANDY_PRED,
            predUF: 24,
            predOpp: 17,
            predSat: true,
            predConfidence: 70,
            predMovement: 'up',
            ufPctDelta: 8,
            radar: VANDY_RADAR.map((axis) => ({ ...axis })),
          };
          vuChanged = true;
        }
        if (vuChanged) {
          changed = true;
          return vu;
        }
        return game;
      }
      if (game.id === 'fsu') {
        let fsu = game;
        let fsuChanged = false;
        if (fsuWindowNeedPin(fsu)) {
          fsu = { ...fsu, tv: FSU_TV, date: FSU_DATE };
          fsuChanged = true;
        }
        if (fsuLegendNeedPin(fsu)) {
          fsu = { ...fsu, opp: 'FSU' };
          fsuChanged = true;
        }
        if (fsuFinalNeedPin(fsu)) {
          fsu = {
            ...fsu,
            finalUF: 26,
            finalOpp: 10,
            finalSource: 'official',
            boxScoreUrl: fsu.boxScoreUrl || FSU_BOX,
          };
          fsuChanged = true;
        }
        if (fsuKeysNeedPin(fsu)) {
          fsu = {
            ...fsu,
            keys: FSU_KEY_TITLES.slice(),
            howUFWins: FSU_HOW_UF_WINS.slice(),
            swing: FSU_SWING.map((row) => ({ ...row })),
            film: FSU_FILM,
            scoutingReport: FSU_SCOUT,
            filmWatched: false,
          };
          fsuChanged = true;
        }
        if (fsuEdgeNeedPin(fsu)) {
          fsu = {
            ...fsu,
            ufPct: 58,
            pred: FSU_PRED,
            predUF: 27,
            predOpp: 23,
            predSat: true,
            predConfidence: 70,
            predMovement: 'up',
            ufPctDelta: 12,
            radar: FSU_RADAR.map((axis) => ({ ...axis })),
          };
          fsuChanged = true;
        }
        if (fsuChanged) {
          changed = true;
          return fsu;
        }
        return game;
      }
      if (game.id === 'bowl' && bowlNeedPin(game)) {
        changed = true;
        return {
          ...game,
          ...BOWL_EDGE_GAME,
        };
      }
      return game;
    });
  }
  if (!changed) return { data, changed: false };
  return { data: next, changed: true };
}
const HUB_BUST_COOKIE = 'gv-hub-bust';
const HUB_BUST_VALUE = 'commits-natl-rank';

function needsNowCacheBust(request) {
  const cookie = request?.headers?.get?.('cookie') || '';
  return !new RegExp(`(?:^|;\\s*)${NOW_BUST_COOKIE}=${NOW_BUST_VALUE}(?:;|$)`).test(cookie);
}

function applyNowCacheBust(request, headers) {
  // Clear-Site-Data on ping, schedule, and the ticker wiped scripts while
  // the vault page was still loading. Close and reopen still showed
  // "This Vault page failed to load". no-store stays; do not clear cache.
  headers.delete('clear-site-data');
  if (!needsNowCacheBust(request)) return false;
  headers.append(
    'set-cookie',
    `${NOW_BUST_COOKIE}=${NOW_BUST_VALUE}; Max-Age=1209600; Path=/; Secure; SameSite=Lax`
  );
  headers.set('x-gv-now-bust', NOW_BUST_VALUE);
  return true;
}

function pinCurrentVanderbiltNow(data) {
  if (!data || typeof data !== 'object') return { data, changed: false };
  const next = {
    ...data,
    status: 'ready',
    items: TICKER_FALLBACK.items,
    nowWeek: TICKER_FALLBACK.nowWeek,
  };
  const changed =
    JSON.stringify(data.items || []) !== JSON.stringify(next.items) ||
    JSON.stringify(data.nowWeek || []) !== JSON.stringify(next.nowWeek);
  return { data: next, changed };
}

/** iOS last-good / URLCache cannot keep last week's pledge on NOW News. */
function pinBaileyNowNews(data) {
  if (!data || typeof data !== 'object') return { data, changed: false };
  const out = { ...data };
  let changed = false;

  if (Array.isArray(out.items)) {
    const next = out.items.map((line) => {
      if (typeof line !== 'string') return line;
      if (/^News — /i.test(line) && STALE_NOW_NEWS_RE.test(line)) {
        return `News — ${BOWL_NOW_NEWS}`;
      }
      return line;
    });
    if (next.some((line, i) => line !== out.items[i])) {
      out.items = next;
      changed = true;
    }
  }

  if (Array.isArray(out.nowWeek)) {
    const next = out.nowWeek.map((row) => {
      if (!row || typeof row !== 'object') return row;
      const key = String(row.key || row.label || '').toLowerCase();
      const items = Array.isArray(row.items) ? row.items.map((s) => String(s || '')) : [];
      if ((key === 'news' || String(row.label || '') === 'News') && items.some((s) => STALE_NOW_NEWS_RE.test(s))) {
        return { ...row, key: 'news', label: 'News', items: [BOWL_NOW_NEWS] };
      }
      return row;
    });
    if (JSON.stringify(next) !== JSON.stringify(out.nowWeek)) {
      out.nowWeek = next;
      changed = true;
    }
  }

  if (Array.isArray(out.ticker)) {
    const next = out.ticker.map((line) => {
      if (typeof line !== 'string') return line;
      if (/^News — /i.test(line) && STALE_NOW_NEWS_RE.test(line)) {
        return `News — ${BOWL_NOW_NEWS}`;
      }
      return line;
    });
    if (next.some((line, i) => line !== out.ticker[i])) {
      out.ticker = next;
      changed = true;
    }
  }

  return { data: out, changed };
}

function isHubBundlePath(pathname) {
  return String(pathname || '').startsWith('/api/recruiting/hub/bundle');
}

function isHubCommitsPath(pathname) {
  return String(pathname || '').startsWith('/api/recruiting/hub/commits');
}

function isHubHeroPath(pathname) {
  return String(pathname || '').startsWith('/api/recruiting/hub/hero');
}

function isClassMetricsPath(pathname) {
  return String(pathname || '').startsWith('/api/recruiting/class-metrics');
}

const OV_2028 = {
  classRank: '—',
  blueChip: '100%',
  commits: '3',
  commitLabel: 'Commits',
  avgRating: '90.8',
};

function pin2028Overview(ov) {
  const base = ov && typeof ov === 'object' ? ov : {};
  const count = Number.parseInt(String(base.commits ?? ''), 10) || 0;
  if (count >= 3) return base;
  return { ...base, ...OV_2028 };
}

/** iOS last-good / URLCache can keep the Armani-only 2028 plate. Pin Cyion + Bailey on the wire. */
const CYION_2028_COMMIT = {
  id: 'cyion-smith',
  name: 'Cyion Smith',
  position: 'S',
  rating: '89.5',
  rankNote: '4★ S · Blountstown, FL · #250 natl · #25 S · #29 FL',
  metaLine: '4★ S · Blountstown, FL · #250 natl · #25 S · #29 FL',
  skinny:
    'Cyion Smith committed to Florida as a 4-star S out of Blountstown, FL. Listed at 6-2 / 175 · #250 nationally · #25 among Ss · In-state get.',
  commitDate: 'Sep 26, 2026',
  statusBadge: 'Committed',
  profileUrl: '/vault/recruiting/player/cyion-smith',
  inState: true,
  stars: 4,
};

const BAILEY_2028_COMMIT = {
  id: 'samuel-bailey',
  name: 'Samuel Bailey',
  position: 'OT',
  rating: '92.8',
  rankNote: '4★ OT · Huntsville, AL · #49 natl · #8 OT · #3 AL',
  metaLine: '4★ OT · Huntsville, AL · #49 natl · #8 OT · #3 AL',
  skinny:
    'Samuel Bailey committed to Florida as a 4-star OT out of Jemison (Huntsville, AL). Listed at 6-5.5 / 300 · #49 nationally · #8 among OTs.',
  commitDate: 'Sep 28, 2026',
  statusBadge: 'Committed',
  profileUrl: '/vault/recruiting/player/samuel-bailey',
  inState: false,
  stars: 4,
};

const VERIFIED_2028_BATTLE_SLUGS = new Set(['armani-strong', 'cyion-smith', 'samuel-bailey']);

function commitListHasSlug(items, slug) {
  if (!Array.isArray(items)) return false;
  const key = String(slug || '').toLowerCase();
  return items.some((row) => String(row?.id || row?.slug || '').toLowerCase() === key);
}

function yearFromRequest(url) {
  const raw = url?.searchParams?.get('year') || url?.searchParams?.get('class_year');
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function heal2028CommitPayload(data, year) {
  if (!data || typeof data !== 'object') return { data, changed: false };
  if (Number(year) !== 2028) return { data, changed: false };
  let changed = false;
  const out = { ...data };
  if (Array.isArray(out.items)) {
    if (!commitListHasSlug(out.items, 'cyion-smith')) {
      out.items = [...out.items, CYION_2028_COMMIT];
      changed = true;
    }
    if (!commitListHasSlug(out.items, 'samuel-bailey')) {
      out.items = [...out.items, BAILEY_2028_COMMIT];
      changed = true;
    }
  }
  if (Array.isArray(out.commits)) {
    if (!commitListHasSlug(out.commits, 'cyion-smith')) {
      out.commits = [...out.commits, CYION_2028_COMMIT];
      changed = true;
    }
    if (!commitListHasSlug(out.commits, 'samuel-bailey')) {
      out.commits = [...out.commits, BAILEY_2028_COMMIT];
      changed = true;
    }
    if (out.classOverview && typeof out.classOverview === 'object') {
      out.classOverview = { ...out.classOverview, commits: String(out.commits.length) };
    }
  }
  if (Array.isArray(out.players)) {
    const next = out.players.filter((row) => !VERIFIED_2028_BATTLE_SLUGS.has(String(row?.slug || row?.id || '').toLowerCase()));
    if (next.length !== out.players.length) {
      out.players = next;
      out.count = next.length;
      changed = true;
    }
  }
  for (const key of ['battleBoard', 'heatIndex', 'battles']) {
    if (!Array.isArray(out[key])) continue;
    const next = out[key].filter((row) => !VERIFIED_2028_BATTLE_SLUGS.has(String(row?.slug || row?.id || '').toLowerCase()));
    if (next.length !== out[key].length) {
      out[key] = next;
      changed = true;
    }
  }
  if (Number(year) === 2028 && out.classOverview) {
    const pinned = pin2028Overview(out.classOverview);
    if (pinned !== out.classOverview) {
      out.classOverview = pinned;
      changed = true;
    }
  }
  if (out.classOverviewAll && typeof out.classOverviewAll === 'object') {
    const key = out.classOverviewAll[2028] != null ? 2028 : '2028';
    if (out.classOverviewAll[key]) {
      const pinned = pin2028Overview(out.classOverviewAll[key]);
      if (pinned !== out.classOverviewAll[key]) {
        out.classOverviewAll = { ...out.classOverviewAll, [key]: pinned };
        changed = true;
      }
    }
  }
  if (Array.isArray(out.ticker)) {
    const next = out.ticker.map((line) =>
      typeof line === 'string' ? line.replace(/\d+ commits locked for 2028/, '3 commits locked for 2028') : line
    );
    if (next.some((line, i) => line !== out.ticker[i])) {
      out.ticker = next;
      changed = true;
    }
  }
  return { data: out, changed };
}

const EASTON_ROYAL_HUB_SUBTITLE =
  'Easton Royal flipped from Texas. 5-star WR, No. 7 nationally.';

function dropVanNordenCommit(items) {
  if (!Array.isArray(items)) return { items, changed: false };
  const next = items.filter((row) => String(row?.id || row?.slug || '').toLowerCase() !== 'cain-van-norden');
  return { items: next, changed: next.length !== items.length };
}

function stampGrantWeekClassLine(overview) {
  if (!overview || typeof overview !== 'object') return { overview, changed: false };
  if (String(overview.commits ?? '') !== '28') return { overview, changed: false };
  const blue = String(overview.blueChip || '');
  const avg = String(overview.avgRating || '');
  if (blue !== '61%' && avg !== '90.1') return { overview, changed: false };
  return {
    overview: {
      ...overview,
      commits: '27',
      ...(blue === '61%' ? { blueChip: '63%' } : {}),
    },
    changed: true,
  };
}

function commitNatlRankFromRow(row) {
  const n = Number(row?.natlRank);
  if (Number.isFinite(n) && n > 0) return n;
  const m = String(row?.rankNote || row?.metaLine || '').match(/#(\d+)\s+natl/i);
  return m ? Number(m[1]) : 9999;
}

function commitRatingFromRow(row) {
  const n = Number(row?.rating);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function sortHubCommitsByNatlRank(items) {
  if (!Array.isArray(items) || items.length < 2) return { items, changed: false };
  const next = items
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const rank = commitNatlRankFromRow(a.row) - commitNatlRankFromRow(b.row);
      if (rank) return rank;
      const rating = commitRatingFromRow(b.row) - commitRatingFromRow(a.row);
      if (rating) return rating;
      return a.index - b.index;
    })
    .map((entry) => entry.row);
  const changed = next.some((row, i) => row !== items[i]);
  return { items: next, changed };
}

/** iOS URLCache can keep the August 2027 board. Hero names the flip; cards stay natl-rank order. */
function pinEastonRoyalHub(data, year) {
  if (!data || typeof data !== 'object') return { data, changed: false };
  if (Number(year) !== 2027) return { data, changed: false };
  const out = { ...data };
  let changed = false;
  const isHeroSurface =
    typeof out.subtitle === 'string' || out.title === 'Florida Recruiting' || Boolean(out.classOverview);
  if (isHeroSurface && out.subtitle !== EASTON_ROYAL_HUB_SUBTITLE) {
    out.subtitle = EASTON_ROYAL_HUB_SUBTITLE;
    changed = true;
  }
  for (const key of ['commits', 'items']) {
    if (!Array.isArray(out[key]) || !out[key].length || typeof out[key][0] !== 'object') continue;
    const dropped = dropVanNordenCommit(out[key]);
    const ranked = sortHubCommitsByNatlRank(dropped.items);
    if (dropped.changed || ranked.changed) {
      out[key] = ranked.items;
      changed = true;
    }
  }
  const stamped = stampGrantWeekClassLine(out.classOverview);
  if (stamped.changed) {
    out.classOverview = stamped.overview;
    changed = true;
  }
  if (out.classOverviewAll && typeof out.classOverviewAll === 'object') {
    const key = out.classOverviewAll[2027] != null ? 2027 : '2027';
    if (out.classOverviewAll[key]) {
      const nest = stampGrantWeekClassLine(out.classOverviewAll[key]);
      if (nest.changed) {
        out.classOverviewAll = { ...out.classOverviewAll, [key]: nest.overview };
        changed = true;
      }
    }
  }
  return { data: out, changed };
}

function needsHubCacheBust(request) {
  const cookie = request?.headers?.get?.('cookie') || '';
  return !new RegExp(`(?:^|;\\s*)${HUB_BUST_COOKIE}=${HUB_BUST_VALUE}(?:;|$)`).test(cookie);
}

function applyHubCacheBust(_request, headers) {
  // Clear-Site-Data on the hub response wiped scripts while the vault page
  // was still loading and members saw "This Vault page failed to load".
  headers.delete('clear-site-data');
  return false;
}

function isAppStoreUpdateLine(text) {
  return APP_STORE_UPDATE_RE.test(String(text || ''));
}

function stripAppStoreUpdateLines(lines) {
  if (!Array.isArray(lines)) return lines;
  return lines.filter((line) => !isAppStoreUpdateLine(typeof line === 'string' ? line : ''));
}

function stripAppStoreUpdateFromNowWeek(nowWeek) {
  if (!Array.isArray(nowWeek)) return { nowWeek, changed: false };
  let changed = false;
  const next = nowWeek
    .map((row) => {
      if (!row || typeof row !== 'object') return row;
      const items = Array.isArray(row.items) ? row.items.filter((s) => !isAppStoreUpdateLine(s)) : [];
      if (JSON.stringify(items) !== JSON.stringify(row.items || [])) changed = true;
      return { ...row, items };
    })
    .filter((row) => row && row.label && Array.isArray(row.items) && row.items.length);
  const hasSeason = next.some((row) => String(row.key || '').toLowerCase() === 'season' || row.label === 'Season');
  if (!hasSeason) {
    next.push({ key: 'season', label: 'Season', items: BOWL_SEASON_ITEMS.slice() });
    changed = true;
  }
  return { nowWeek: next, changed };
}

function isDeniedPair(nameOrSlug, schoolOrText) {
  const name = String(nameOrSlug || '');
  const school = String(schoolOrText || '');
  return DENIED.some(
    (r) => (r.slug === name.toLowerCase() || r.nameRe.test(name)) && r.schoolRe.test(school)
  );
}

function isDeniedText(text) {
  const t = String(text || '');
  if (!t.trim()) return false;
  return DENIED.some((r) => r.nameRe.test(t) && r.schoolRe.test(t));
}

function schoolOf(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v !== 'object') return String(v || '');
  const nested =
    v.team && typeof v.team === 'object' ? v.team.name || v.team.fullName || '' : '';
  return String(v.school || v.schoolName || v.visitSchool || v.host || nested || v.name || v.fullName || '');
}

function scrubTickerLines(lines) {
  if (!Array.isArray(lines)) return lines;
  return lines.filter((line) => !isDeniedText(line));
}

function scrubMovementItems(items) {
  if (!Array.isArray(items)) return items;
  return items.filter((item) => {
    if (!item || typeof item !== 'object') return true;
    const blob = `${item.name || ''} ${item.summary || ''} ${item.detail || ''} ${item.school || ''}`;
    return !isDeniedText(blob);
  });
}

function scrubSchoolArray(arr, slug) {
  if (!Array.isArray(arr)) return arr;
  return arr.filter((v) => !isDeniedPair(slug || 'tranard-roberts', schoolOf(v)));
}

function scrubHeatOrBattleRow(row) {
  if (!row || typeof row !== 'object') return row;
  const id = String(row.id || row.slug || '');
  const name = String(row.name || '');
  if (!DENIED.some((r) => r.slug === id.toLowerCase() || r.nameRe.test(name))) return row;
  const out = { ...row };
  if (Array.isArray(out.competitors)) {
    out.competitors = out.competitors.filter((c) => !/auburn/i.test(schoolOf(c)));
  }
  if (out.battle && typeof out.battle === 'object') {
    const battle = { ...out.battle };
    if (/auburn/i.test(String(battle.competitorName || ''))) {
      const next = out.competitors && out.competitors[0] ? out.competitors[0] : null;
      battle.competitorName = next ? schoolOf(next) || null : null;
      battle.competitor = next && next.score != null ? next.score : null;
    }
    out.battle = battle;
  }
  return out;
}

function scrubPlayerObj(player) {
  if (!player || typeof player !== 'object') return player;
  const slug = String(player.slug || player.id || 'tranard-roberts');
  if (!/tranard-roberts/i.test(slug) && !/tranard\s+roberts/i.test(String(player.name || player.fullName || ''))) {
    return player;
  }
  const out = { ...player };
  if (Array.isArray(out.visits)) out.visits = scrubSchoolArray(out.visits, slug);
  if (Array.isArray(out.visitHistory)) out.visitHistory = scrubSchoolArray(out.visitHistory, slug);
  if (Array.isArray(out.competitors)) out.competitors = scrubSchoolArray(out.competitors, slug);
  if (Array.isArray(out.offers)) out.offers = scrubSchoolArray(out.offers, slug);
  if (Array.isArray(out.offerList)) out.offerList = scrubSchoolArray(out.offerList, slug);
  if (Array.isArray(out.topTeams)) out.topTeams = scrubSchoolArray(out.topTeams, slug);
  if (Array.isArray(out.on3TopTeams)) out.on3TopTeams = scrubSchoolArray(out.on3TopTeams, slug);
  if (Array.isArray(out.competingSchools)) out.competingSchools = scrubSchoolArray(out.competingSchools, slug);
  return out;
}

function scrubPayload(data, pathname) {
  if (!data || typeof data !== 'object') return { data, changed: false };
  let changed = false;
  const out = Array.isArray(data) ? data.slice() : { ...data };

  if (Array.isArray(out.items) && out.items.length && typeof out.items[0] === 'string') {
    const next = stripAppStoreUpdateLines(scrubTickerLines(out.items));
    if (next.length !== out.items.length) changed = true;
    out.items = next;
  }
  if (Array.isArray(out.items) && out.items.length && out.items[0] && typeof out.items[0] === 'object') {
    const next = scrubMovementItems(out.items);
    if (next.length !== out.items.length) changed = true;
    out.items = next;
  }
  if (Array.isArray(out.ticker)) {
    const next = stripAppStoreUpdateLines(scrubTickerLines(out.ticker));
    if (next.length !== out.ticker.length) changed = true;
    out.ticker = next;
  }
  if (Array.isArray(out.nowWeek)) {
    const stripped = stripAppStoreUpdateFromNowWeek(out.nowWeek);
    if (stripped.changed) changed = true;
    out.nowWeek = stripped.nowWeek;
  }
  if (Array.isArray(out.movementFeed)) {
    const next = scrubMovementItems(out.movementFeed);
    if (next.length !== out.movementFeed.length) changed = true;
    out.movementFeed = next;
  }
  if (Array.isArray(out.heatIndex)) {
    const next = out.heatIndex.map(scrubHeatOrBattleRow);
    if (JSON.stringify(next) !== JSON.stringify(out.heatIndex)) changed = true;
    out.heatIndex = next;
  }
  if (Array.isArray(out.battleBoard)) {
    const next = out.battleBoard.map(scrubHeatOrBattleRow);
    if (JSON.stringify(next) !== JSON.stringify(out.battleBoard)) changed = true;
    out.battleBoard = next;
  }
  if (Array.isArray(out.battles)) {
    const next = out.battles.map(scrubHeatOrBattleRow);
    if (JSON.stringify(next) !== JSON.stringify(out.battles)) changed = true;
    out.battles = next;
  }
  // FutureCast / Lab soft plates
  for (const key of ['targets', 'players', 'highPriority', 'closing', 'chase', 'items']) {
    if (!Array.isArray(out[key])) continue;
    const next = out[key].map((row) => {
      if (!row || typeof row !== 'object') return row;
      const id = String(row.id || row.slug || '');
      const name = String(row.name || row.fullName || '');
      if (!/tranard/i.test(id + name)) return row;
      const copy = { ...row };
      if (Array.isArray(copy.competingSchools)) {
        copy.competingSchools = scrubSchoolArray(copy.competingSchools, 'tranard-roberts');
      }
      if (Array.isArray(copy.competitors)) {
        copy.competitors = scrubSchoolArray(copy.competitors, 'tranard-roberts');
      }
      if (copy.battle && typeof copy.battle === 'object' && /auburn/i.test(String(copy.battle.competitorName || ''))) {
        copy.battle = { ...copy.battle, competitorName: null, competitor: null };
      }
      return scrubHeatOrBattleRow(copy);
    });
    if (JSON.stringify(next) !== JSON.stringify(out[key])) changed = true;
    out[key] = next;
  }

  const slugMatch = String(pathname || '').match(/\/(?:players|player|intelligence)\/([^/]+)/i);
  const slug = slugMatch ? decodeURIComponent(slugMatch[1]) : '';
  const playerBlob = out.player || out.intelligence || out;
  if (/tranard-roberts/i.test(slug) || /tranard-roberts/i.test(JSON.stringify(playerBlob))) {
    if (out.player) {
      const next = scrubPlayerObj(out.player);
      if (JSON.stringify(next) !== JSON.stringify(out.player)) changed = true;
      out.player = next;
    }
    if (out.intelligence) {
      const next = scrubPlayerObj(out.intelligence);
      if (JSON.stringify(next) !== JSON.stringify(out.intelligence)) changed = true;
      out.intelligence = next;
    }
    if (out.visits) {
      const next = scrubSchoolArray(out.visits, 'tranard-roberts');
      if (next.length !== out.visits.length) changed = true;
      out.visits = next;
    }
    if (out.competitors) {
      const next = scrubSchoolArray(out.competitors, 'tranard-roberts');
      if (next.length !== out.competitors.length) changed = true;
      out.competitors = next;
    }
    if (out.offers) {
      const next = scrubSchoolArray(out.offers, 'tranard-roberts');
      if (next.length !== out.offers.length) changed = true;
      out.offers = next;
    }
    if (out.highSchoolProfile) {
      const hsp = { ...out.highSchoolProfile };
      let hChanged = false;
      if (Array.isArray(hsp.visitHistory)) {
        const next = scrubSchoolArray(hsp.visitHistory, 'tranard-roberts');
        if (next.length !== hsp.visitHistory.length) hChanged = true;
        hsp.visitHistory = next;
      }
      if (Array.isArray(hsp.offers)) {
        const next = scrubSchoolArray(hsp.offers, 'tranard-roberts');
        if (next.length !== hsp.offers.length) hChanged = true;
        hsp.offers = next;
      }
      if (hChanged) {
        changed = true;
        out.highSchoolProfile = hsp;
      }
    }
  }

  return { data: out, changed };
}

const HERO_2028_FALLBACK = {
  ok: true,
  year: 2028,
  title: 'Florida Recruiting',
  subtitle: 'Who Florida is chasing — movement, board, and beat intel.',
  classYears: [2026, 2027, 2028],
  classOverview: { ...OV_2028 },
  classOverviewAll: { 2028: { ...OV_2028 } },
  ticker: ['3 commits locked for 2028'],
  meta: { endpoint: 'hero', cacheReason: 'hero-edge-fallback' },
};

function heroFallbackResponse() {
  const headers = new Headers();
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set('cache-control', 'no-store, must-revalidate');
  headers.set('pragma', 'no-cache');
  headers.set('x-gv-visit-scrub', 'hero-edge-fallback');
  return new Response(JSON.stringify(HERO_2028_FALLBACK), { status: 200, headers });
}

function tickerFallbackResponse(request) {
  const headers = new Headers();
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set('cache-control', 'no-store, must-revalidate');
  headers.set('pragma', 'no-cache');
  headers.set('x-gv-visit-scrub', 'now-edge-fallback');
  applyNowCacheBust(request, headers);
  return new Response(JSON.stringify(TICKER_FALLBACK), { status: 200, headers });
}

export default async (request, context) => {
  const url = new URL(request.url);
  const origin = new URL(`https://gatorvault-api.onrender.com${url.pathname}${url.search}`);
  origin.searchParams.set('gvScrub', 't14');

  let upstream;
  try {
    upstream = await fetch(origin.toString(), {
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    });
  } catch {
    if (isTickerPath(url.pathname)) return tickerFallbackResponse(request);
    if (isHubHeroPath(url.pathname) && yearFromRequest(url) === 2028) return heroFallbackResponse();
    return context.next();
  }

  const contentType = upstream.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (isTickerPath(url.pathname)) return tickerFallbackResponse(request);
    if (isHubHeroPath(url.pathname) && yearFromRequest(url) === 2028) return heroFallbackResponse();
    return upstream;
  }
  if (isTickerPath(url.pathname) && !upstream.ok) {
    return tickerFallbackResponse(request);
  }
  if (isHubHeroPath(url.pathname) && yearFromRequest(url) === 2028 && !upstream.ok) {
    return heroFallbackResponse();
  }

  let payload;
  try {
    payload = await upstream.json();
  } catch {
    if (isTickerPath(url.pathname)) return tickerFallbackResponse(request);
    if (isHubHeroPath(url.pathname) && yearFromRequest(url) === 2028) return heroFallbackResponse();
    return upstream;
  }

  if (isSchedulePath(url.pathname) || isPingPath(url.pathname)) {
    let schedulePayload = payload;
    if (isSchedulePath(url.pathname)) {
      const locked = lockScheduleBroadcast(payload);
      const jones = pinTexasJonesCard(locked.data);
      const week = pinVanderbiltWeek(jones.data);
      schedulePayload = week.data;
    }
    const headers = new Headers(upstream.headers);
    headers.set('content-type', 'application/json; charset=utf-8');
    headers.set('cache-control', 'no-store, must-revalidate');
    headers.set('pragma', 'no-cache');
    const busted = applyNowCacheBust(request, headers);
    headers.set('x-gv-visit-scrub', busted ? 'now-cache-bust' : '0');
    headers.delete('content-length');
    headers.delete('etag');
    headers.delete('age');
    return new Response(JSON.stringify(schedulePayload), {
      status: upstream.status,
      statusText: upstream.statusText,
      headers,
    });
  }

  let { data, changed } = scrubPayload(payload, url.pathname);
  if (isTickerPath(url.pathname) || isHubBundlePath(url.pathname) || isHubHeroPath(url.pathname)) {
    const news = pinBaileyNowNews(data);
    if (news.changed) {
      data = news.data;
      changed = true;
    }
    const week = pinLeftoverMissouriNow(data);
    if (week.changed) {
      data = week.data;
      changed = true;
    }
    if (isTickerPath(url.pathname)) {
      const scar = pinCurrentVanderbiltNow(data);
      if (scar.changed) {
        data = scar.data;
        changed = true;
      }
    }
    const abc = pinMissouriAbcNow(data);
    if (abc.changed) {
      data = abc.data;
      changed = true;
    }
  }
  if (isHubBundlePath(url.pathname) || isHubCommitsPath(url.pathname) || isHubHeroPath(url.pathname)) {
    const healed = heal2028CommitPayload(data, yearFromRequest(url));
    if (healed.changed) {
      data = healed.data;
      changed = true;
    }
    const royal = pinEastonRoyalHub(data, yearFromRequest(url));
    if (royal.changed) {
      data = royal.data;
      changed = true;
    }
  }
  let body = JSON.stringify(data);
  if (
    (isTickerPath(url.pathname) || isHubBundlePath(url.pathname)) &&
    /ABC or ESPN/i.test(body)
  ) {
    body = lockAbcOnlyString(body);
    changed = true;
  }
  const headers = new Headers(upstream.headers);
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set('cache-control', 'no-store, must-revalidate');
  headers.set('pragma', 'no-cache');
  headers.set('x-gv-visit-scrub', changed ? '1' : '0');
  // One-shot WKWebView URLCache bust so iOS 1.0.29 (no fetch no-store) drops last week's ticker.
  // Do not Clear-Site-Data on every hub hit — that thrashed sign-in.
  if (isTickerPath(url.pathname)) {
    applyNowCacheBust(request, headers);
  } else if (
    isHubBundlePath(url.pathname) ||
    isHubCommitsPath(url.pathname) ||
    isHubHeroPath(url.pathname) ||
    isClassMetricsPath(url.pathname)
  ) {
    applyHubCacheBust(request, headers);
  } else if (changed) {
    headers.delete('clear-site-data');
  }
  headers.delete('content-length');
  headers.delete('etag');
  headers.delete('age');

  return new Response(body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
};
