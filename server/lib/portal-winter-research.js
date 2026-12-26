/**
 * Desk-only winter 2027 portal research.
 * Never merge named candidates into getPortalBoard() or fan incoming.
 * Fan FutureCast Portal Room reads sanitized prep from portal-fan-prep.js (rooms / thesis / window).
 */
const fs = require('fs');
const path = require('path');

const RESEARCH_PATH = path.join(__dirname, '../data/portal/winter-2027-research.json');
const FLORIDA_STAYS_PATH = path.join(__dirname, '../data/portal/florida-stays.json');

function loadWinter2027PortalResearch() {
  const raw = JSON.parse(fs.readFileSync(RESEARCH_PATH, 'utf8'));
  if (raw.fanShip === true) {
    throw new Error('winter 2027 portal research is desk-only — fanShip must stay false');
  }
  return raw;
}

function loadFloridaStays(file = FLORIDA_STAYS_PATH) {
  try {
    const buf = fs.readFileSync(file);
    const text = buf[1] === 0 ? buf.toString('utf16le') : buf.toString('utf8');
    const data = JSON.parse(text);
    return Array.isArray(data && data.players) ? data.players : [];
  } catch {
    return [];
  }
}

function floridaStayNames(file) {
  return loadFloridaStays(file)
    .map((row) => String(row && row.name ? row.name : '').trim())
    .filter(Boolean);
}

function extraYearDecisionNames(research = loadWinter2027PortalResearch()) {
  return (research.decisionYear || [])
    .map((row) => String(row && row.name ? row.name : '').trim())
    .filter(Boolean);
}

function departingNames(research = loadWinter2027PortalResearch()) {
  const fromRooms = (research.needs || []).flatMap((need) => need.departingLikely || []);
  const fromOutgoing = (research.outgoingLikely || []).map((row) =>
    String(row && row.name ? row.name : '').trim()
  );
  return new Set(
    [...fromRooms, ...fromOutgoing].map((name) => String(name || '').trim()).filter(Boolean)
  );
}

/** Hard lock: this desk file must not become fan portal candidates. */
function fanPortalCandidatesFromResearch() {
  const research = loadWinter2027PortalResearch();
  if (research.fanShip !== false) return [];
  return [];
}

module.exports = {
  RESEARCH_PATH,
  FLORIDA_STAYS_PATH,
  loadWinter2027PortalResearch,
  loadFloridaStays,
  floridaStayNames,
  fanPortalCandidatesFromResearch,
  extraYearDecisionNames,
  departingNames,
};
