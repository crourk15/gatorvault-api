/**
 * GatorVault NIL desk — GM allocation, not a leaked payroll.
 *
 * Pool is the 2026 football roster spend we would run with: $36M
 * (Athletic $31–41M midpoint, SEC band $33–38M, Abolverdi $30-plus).
 * Player dollars: On3 confirmed = floor/print. On3 market = prior ±20%.
 * No On3 = role × position × leftover years, checked against NIL Standard.
 * Sideline hybrid player shares (Woods $1.97M, Bett $1.82M) stay off fan cards.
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

let DESK = null;

function loadGvNilDesk() {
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

function sourceLabel(source, on3Type) {
  if (source === 'on3' && on3Type === 'confirmed') return 'On3 confirmed';
  if (source === 'on3') return 'On3 value';
  if (source === 'gv') return 'GatorVault est.';
  if (source === 'sideline') return 'Sideline model';
  return 'GatorVault est.';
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

function applyGvFootballMoney(money, landscape) {
  const desk = loadGvNilDesk();
  const pool = desk.pool || {};
  const footballM = pool.football2026M;
  const schoolM = pool.allSportSidelineM;
  const eliteM = pool.eliteAllSportM;
  if (footballM != null) {
    money.footballMarketM = footballM;
    money.footballMarketLabel = `$${Number(footballM).toFixed(1)}M`;
  }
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
  if (pool.departmentCap2026M != null) money.benefitsCapM = pool.departmentCap2026M;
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
    `GatorVault football desk $${Number(footballM).toFixed(1)}M for 2026 (Athletic band $31–41M, #${pool.football2026NatlRank} nationally / SEC #${pool.football2026SecRank}). 2027 outlook ~$${Number(pool.football2027M).toFixed(1)}M — healthier, not a Texas/LSU outlier. All-sport Sideline $${Number(schoolM).toFixed(1)}M. ` +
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
  return [
    {
      id: 'gv-football-2026',
      tone: 'football',
      text: `GatorVault football desk: $${Number(pool.football2026M).toFixed(1)}M for 2026 — midpoint of The Athletic $31–41M band (SEC #${pool.football2026SecRank}, nationally #${pool.football2026NatlRank}). Abolverdi had $30-plus million for Sumrall year one.`,
    },
    {
      id: 'gv-football-2027',
      tone: 'gap',
      text: `2027 outlook ~$${Number(pool.football2027M).toFixed(1)}M (range $${pool.football2027RangeM[0]}–${pool.football2027RangeM[1]}M). Stricklin: healthier, still not an SEC outlier. House cap only steps ~4% (~$${Number(pool.departmentCap2027M).toFixed(1)}M department-wide); third-party NIL is the rest.`,
    },
    {
      id: 'gv-cap',
      tone: 'market',
      text: `Revenue-share cap is $${Number(pool.departmentCap2026M).toFixed(2)}M for 2026–27 across all sports (CSC). Third-party NIL does not count. Football $36M is cap plus Florida Victorious / endorsements, not the cap alone.`,
    },
  ];
}

module.exports = {
  loadGvNilDesk,
  buildGvRosterEarners,
  applyGvFootballMoney,
  gvDeskBullets,
  formatUsdCompact,
  sourceLabel,
  portalOutSet,
};
