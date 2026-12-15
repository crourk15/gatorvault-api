/**
 * GatorVault NIL desk — 2027 keep-price, not a leaked payroll.
 *
 * 2026 season is over. Player dollars are what it costs to keep the names
 * still here. Football pool is $38M (Stricklin healthier, not a Texas/LSU
 * outlier). On3 confirmed = 2027 floor. Named stars start from NIL Standard
 * 2026 then a capped bump (Woods $1.01M + $100K). Sideline hybrid shares
 * (Woods $1.97M, Bett $1.82M) stay off fan cards.
 */
const path = require('path');
const fs = require('fs');

const DESK_PATH = path.join(__dirname, '../data/nil/gv-nil-desk.json');

const POS_DEPTH_MULT = {
  QB: 1.15,
  JACK: 1.1,
  EDGE: 1.1,
  WR: 1.08,
  OT: 1.08,
  OL: 1.05,
  RB: 1.05,
  CB: 1.05,
  DL: 1.0,
  DT: 1.0,
  ILB: 1.0,
  LB: 1.0,
  S: 1.0,
  STAR: 1.0,
  TE: 0.9,
  K: 0.45,
  P: 0.45,
  LS: 0.4,
  PK: 0.45,
};

const ROOM_OF = {
  QB: 'QB',
  RB: 'RB',
  FB: 'RB',
  WR: 'WR',
  TE: 'TE',
  OL: 'OL',
  OT: 'OL',
  OG: 'OL',
  OC: 'OL',
  IOL: 'OL',
  C: 'OL',
  LT: 'OL',
  RT: 'OL',
  LG: 'OL',
  RG: 'OL',
  JACK: 'JACK',
  EDGE: 'JACK',
  DL: 'DL',
  DT: 'DL',
  NT: 'DL',
  DE: 'DL',
  LB: 'LB',
  ILB: 'LB',
  MLB: 'LB',
  SAM: 'LB',
  WILL: 'LB',
  MIKE: 'LB',
  DB: 'DB',
  CB: 'DB',
  S: 'DB',
  SAF: 'DB',
  FS: 'DB',
  SS: 'DB',
  STAR: 'DB',
  K: 'ST',
  P: 'ST',
  PK: 'ST',
  LS: 'ST',
  ST: 'ST',
};

let DESK = null;

function loadGvNilDesk(opts = {}) {
  if (opts.reload) DESK = null;
  if (DESK) return DESK;
  DESK = JSON.parse(fs.readFileSync(DESK_PATH, 'utf8'));
  return DESK;
}

function formatUsdCompact(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n >= 1_000_000) {
    const m = Math.round((n / 1_000_000) * 100) / 100;
    return `$${m}M`;
  }
  if (n >= 1000) {
    const k = n / 1000;
    if (Number.isInteger(k)) return `$${k}K`;
    return `$${Math.round(k * 10) / 10}K`;
  }
  return `$${Math.round(n)}`;
}

function formatSignedUsd(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n === 0) return '$0';
  if (n < 0) return `-${formatUsdCompact(-n) || '$0'}`;
  return formatUsdCompact(n) || '$0';
}

function sourceLabel(source, on3Type) {
  if (source === 'on3' && on3Type === 'confirmed') return 'On3 confirmed';
  if (source === 'on3') return 'On3 value';
  if (source === 'gv') return 'GatorVault 2027';
  if (source === 'sideline') return 'Sideline model';
  return 'GatorVault 2027';
}

function portalOutSet(desk) {
  return new Set((desk.portalOuts || []).map((s) => String(s).toLowerCase()));
}

function depthDollars(pos, desk) {
  const base = Number(desk.depthDefault) || 75000;
  const key = String(pos || 'ATH').toUpperCase();
  const mult = POS_DEPTH_MULT[key] || 0.85;
  return Math.round((base * mult) / 5000) * 5000;
}

function roomIdForPos(pos) {
  return ROOM_OF[String(pos || '').toUpperCase()] || null;
}

function buildGvRosterEarners(roster = [], limit = 120) {
  const desk = loadGvNilDesk();
  const outs = portalOutSet(desk);
  const rosterBySlug = new Map();
  const rosterByName = new Map();
  for (const p of roster || []) {
    const slug = String(p.slug || '').toLowerCase();
    if (slug) rosterBySlug.set(slug, p);
    const name = String(p.name || p.fullName || '').toLowerCase();
    if (name) rosterByName.set(name, p);
  }

  const named = [];
  const namedSlugs = new Set();
  for (const row of desk.players || []) {
    const slug = String(row.slug || '').toLowerCase();
    if (!slug || outs.has(slug)) continue;
    const linked =
      rosterBySlug.get(slug) || rosterByName.get(String(row.name || '').toLowerCase()) || null;
    const dollars = Number(row.value);
    if (!Number.isFinite(dollars) || dollars <= 0) continue;
    namedSlugs.add(slug);
    named.push({
      id: slug,
      slug: linked?.slug || row.slug,
      name: row.name || linked?.name || slug,
      position: row.position || linked?.position || linked?.pos || 'ATH',
      classYear: linked?.classYear != null ? Number(linked.classYear) : null,
      stars: Number.isFinite(Number(linked?.stars)) ? Number(linked.stars) : null,
      depthChartTier: linked?.depthChartTier || null,
      classLabel: linked?.classYearLabel || linked?.year || linked?.eligibility || null,
      jersey: linked?.number || linked?.jersey || null,
      nilValuation: formatUsdCompact(dollars),
      nilValuationRaw: dollars,
      boardRank: Number.isFinite(Number(row.rank)) ? Number(row.rank) : 999,
      nilSource: row.source === 'on3' ? 'on3' : 'gv',
      nilSourceLabel: sourceLabel(row.source, row.on3Type),
    });
  }

  const depth = [];
  for (const p of roster || []) {
    const slug = String(p.slug || '').toLowerCase();
    if (!slug || namedSlugs.has(slug) || outs.has(slug)) continue;
    const pos = p.position || p.pos || 'ATH';
    const dollars = depthDollars(pos, desk);
    depth.push({
      id: slug,
      slug: p.slug || slug,
      name: p.name || p.fullName || slug,
      position: pos,
      classYear: p.classYear != null ? Number(p.classYear) : null,
      stars: Number.isFinite(Number(p.stars)) ? Number(p.stars) : null,
      depthChartTier: p.depthChartTier || null,
      classLabel: p.classYearLabel || p.year || p.eligibility || null,
      jersey: p.number || p.jersey || null,
      nilValuation: formatUsdCompact(dollars),
      nilValuationRaw: dollars,
      nilSource: 'gv',
      nilSourceLabel: sourceLabel('gv'),
    });
  }

  return named
    .concat(depth)
    .sort(
      (a, b) =>
        b.nilValuationRaw - a.nilValuationRaw ||
        (a.boardRank || 999) - (b.boardRank || 999) ||
        String(a.name).localeCompare(b.name)
    )
    .slice(0, limit)
    .map(({ nilValuationRaw, boardRank, ...rest }) => rest);
}

function namedKeepersForRooms() {
  const desk = loadGvNilDesk();
  const outs = portalOutSet(desk);
  return (desk.players || [])
    .filter((row) => {
      const slug = String(row.slug || '').toLowerCase();
      const dollars = Number(row.value);
      return slug && !outs.has(slug) && Number.isFinite(dollars) && dollars > 0;
    })
    .map((row) => ({
      slug: row.slug,
      name: row.name,
      position: row.position,
      dollars: Number(row.value),
      nilValuation: formatUsdCompact(Number(row.value)),
    }));
}

function buildPositionRooms() {
  const desk = loadGvNilDesk();
  const shares = desk.formula?.positionShares || desk.positionShares || [];
  const poolM = Number(desk.pool?.football2027M);
  const poolDollars = Number.isFinite(poolM) ? poolM * 1_000_000 : 0;
  const keepers = namedKeepersForRooms();
  const byRoom = new Map();
  for (const share of shares) {
    byRoom.set(share.id, []);
  }
  for (const keeper of keepers) {
    const room = roomIdForPos(keeper.position);
    if (!room || !byRoom.has(room)) continue;
    byRoom.get(room).push(keeper);
  }

  return shares.map((share) => {
    const roomKeepers = (byRoom.get(share.id) || []).slice().sort((a, b) => b.dollars - a.dollars);
    const keeping = roomKeepers.reduce((sum, p) => sum + p.dollars, 0);
    const budget = Math.round((poolDollars * Number(share.sharePct)) / 100);
    const leftover = budget - keeping;
    return {
      id: share.id,
      label: share.label || share.id,
      sharePct: Number(share.sharePct),
      budget,
      budgetLabel: formatUsdCompact(budget) || '$0',
      keeping,
      keepingLabel: formatUsdCompact(keeping) || '$0',
      leftover,
      leftoverLabel: formatSignedUsd(leftover),
      over: leftover < 0,
      keeperCount: roomKeepers.length,
      keepers: roomKeepers.slice(0, 4).map((p) => ({
        slug: p.slug,
        name: p.name,
        position: p.position,
        nilValuation: p.nilValuation,
      })),
      note: share.note || null,
    };
  });
}

function applyGvFootballMoney(money, landscape) {
  const desk = loadGvNilDesk();
  const pool = desk.pool || {};
  const footballM = pool.football2027M;
  const priorFootballM = pool.football2026M;
  const schoolM = pool.allSportSidelineM;
  const eliteM = pool.eliteAllSportM;
  if (footballM != null) {
    money.footballMarketM = footballM;
    money.footballMarketLabel = `$${Number(footballM).toFixed(1)}M`;
  }
  if (priorFootballM != null) {
    money.footballPriorYearM = priorFootballM;
    money.footballPriorYearLabel = `$${Number(priorFootballM).toFixed(1)}M`;
  }
  money.seasonYear = desk.season?.year || 2027;
  money.seasonLabel = desk.season?.label || '2027 keep';
  if (schoolM != null) {
    money.schoolMarketM = schoolM;
    money.schoolMarketLabel = `$${Number(schoolM).toFixed(1)}M`;
    money.rosterMarketM = schoolM;
    money.rosterMarketLabel = `$${Number(schoolM).toFixed(1)}M`;
    money.estimatedAnnualPoolM = schoolM;
    money.poolLabel = `$${Number(schoolM).toFixed(1)}M`;
  }
  if (eliteM != null) money.eliteMarketM = eliteM;
  if (schoolM != null && eliteM) {
    money.vsElitePct = Math.round((schoolM / eliteM) * 1000) / 10;
  }
  if (pool.allSportSecRank != null) money.secRank = pool.allSportSecRank;
  if (pool.allSportNatlRank != null) money.nationalRank = pool.allSportNatlRank;
  if (pool.departmentCap2027M != null) money.benefitsCapM = pool.departmentCap2027M;
  if (Array.isArray(money.bySport)) {
    money.bySport = money.bySport.map((row) => {
      if (row && /football/i.test(row.sport) && footballM != null) {
        const share =
          schoolM ? Math.round((footballM / schoolM) * 1000) / 10 : row.sharePct;
        return { ...row, valueM: footballM, sharePct: share };
      }
      return row;
    });
  }
  money.provider = desk.provider || money.provider;
  money.sourceNote =
    `GatorVault 2027 football keep pool $${Number(footballM).toFixed(1)}M (Stricklin healthier, not a Texas/LSU outlier). 2026 spent ~$${Number(priorFootballM).toFixed(1)}M. All-sport Sideline $${Number(schoolM).toFixed(1)}M. ` +
    (money.sourceNote || '');
  if (landscape?.uf) {
    landscape.uf.estimatedAnnualPoolM = schoolM;
    landscape.uf.secRank = pool.allSportSecRank;
    landscape.uf.nationalRank = pool.allSportNatlRank;
  }
  return money;
}

function gvDeskBullets(money) {
  const desk = loadGvNilDesk();
  const pool = desk.pool || {};
  const rooms = buildPositionRooms();
  const jack = rooms.find((r) => r.id === 'JACK');
  const ol = rooms.find((r) => r.id === 'OL');
  return [
    {
      id: 'gv-season-2027',
      tone: 'football',
      text: `2026 season is over. This board is 2027 keep — players still here, GatorVault estimate of next year's money. Football keep pool $${Number(pool.football2027M).toFixed(1)}M (range $${pool.football2027RangeM[0]}–${pool.football2027RangeM[1]}M).`,
    },
    {
      id: 'gv-football-prior',
      tone: 'market',
      text: `2026 spent ~$${Number(pool.football2026M).toFixed(1)}M (Athletic $31–41M midpoint, SEC #${pool.football2026SecRank} / nationally #${pool.football2026NatlRank}). Stricklin: 2027 healthier, still not an SEC outlier.`,
    },
    {
      id: 'gv-woods-keep',
      tone: 'player',
      text: `Woods is the premier JACK keep at $1.11M — NIL Standard 2026 $1,010,503 plus $100K after a 10-sack season. ${jack ? `JACK room ${jack.budgetLabel} · keeping ${jack.keepingLabel} · leftover ${jack.leftoverLabel} for a second rusher.` : ''}`,
    },
    {
      id: 'gv-position-leftover',
      tone: 'gap',
      text: ol
        ? `Position leftover is portal money. OL ${ol.leftoverLabel} after Caden Jones. CB room is open after Dijon Johnson. Not Sideline player shares.`
        : 'Position leftover is portal money — budget minus keepers in that room.',
    },
    {
      id: 'gv-cap',
      tone: 'market',
      text: `Revenue-share cap is ~$${Number(pool.departmentCap2027M).toFixed(1)}M for 2027–28 across all sports (CSC). Third-party NIL does not count. Football $${Number(pool.football2027M).toFixed(1)}M is cap plus Florida Victorious / endorsements.`,
    },
  ];
}

module.exports = {
  loadGvNilDesk,
  buildGvRosterEarners,
  buildPositionRooms,
  applyGvFootballMoney,
  gvDeskBullets,
  formatUsdCompact,
  sourceLabel,
  portalOutSet,
  roomIdForPos,
};
