/**
 * Beat copy may mention “official visit” in a feature / interview without
 * scheduling one. Instant OV email + visit logs require schedule language.
 */
'use strict';

const FLORIDA_RE = /\b(?:florida|gators|\buf\b|gainesville|the\s+swamp)\b/i;

const RELATIVE_WHEN_RE =
  /\b(?:this\s+weekend|this\s+week|today|tonight|tomorrow|friday|saturday|sunday|monday|thursday|tuesday|wednesday)\b/i;

const CALENDAR_WHEN_RE =
  /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2}\b/i;

const DATE_RANGE_RE =
  /\b(?:from\s+)?[A-Za-z]{3,9}\.?\s+\d{1,2}\s*[–—-]\s*\d{1,2}\b/;

const ISO_DATE_RE = /\b20\d{2}-\d{2}-\d{2}\b/;

const OV_MENTION_RE = /official\s+visit|\bov\b/i;
const UNOFFICIAL_RE = /unofficial\s+visit|\buv\b/i;

const SCHEDULE_INTENT_RE =
  /(?:will|is\s+set\s+to|set\s+to|set\s+for|plans\s+to|scheduled\s+(?:to|for)|taking|takes|take|heads?\s+to|heading\s+to)\s+(?:an?\s+)?(?:official\s+visit|\bov\b)/i;

const OFFICIALLY_VISIT_RE =
  /(?:will|is\s+set\s+to|set\s+to|set\s+for|scheduled\s+to)\s+officially\s+visit\s+(?:florida|gators|gainesville|\buf\b|the\s+swamp)/i;

const OV_WHEN_RE =
  /(?:official\s+visit|\bov\b)\s+(?:this\s+weekend|this\s+week|today|tonight|tomorrow|on\b|from\b)/i;

function visitText(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isOfficialVisitMention(text) {
  const t = visitText(text);
  if (!t || UNOFFICIAL_RE.test(t)) return false;
  return OV_MENTION_RE.test(t);
}

function hasVisitWhenAnchor(text) {
  const t = visitText(text);
  return RELATIVE_WHEN_RE.test(t) || CALENDAR_WHEN_RE.test(t) || DATE_RANGE_RE.test(t) || ISO_DATE_RE.test(t);
}

/**
 * True only when the beat says a Florida OV is scheduled / being taken —
 * not a recruiting feature that happens to use the words “official visit”.
 */
function isScheduledOfficialVisitText(text) {
  const t = visitText(text);
  if (!t) return false;
  if (UNOFFICIAL_RE.test(t)) return false;
  if (!FLORIDA_RE.test(t)) return false;
  if (!isOfficialVisitMention(t) && !/officially\s+visit/i.test(t)) return false;
  return SCHEDULE_INTENT_RE.test(t) || OFFICIALLY_VISIT_RE.test(t) || OV_WHEN_RE.test(t);
}

function isBeatOfficialVisitSource(source) {
  return /beat/i.test(String(source || ''));
}

function beatOfficialVisitHasSchedule(entry = {}) {
  const blob = [entry.detail, entry.text, entry.status, entry.profileNote, entry.skinny]
    .filter(Boolean)
    .join(' ');
  return isScheduledOfficialVisitText(blob);
}

module.exports = {
  isOfficialVisitMention,
  isScheduledOfficialVisitText,
  hasVisitWhenAnchor,
  isBeatOfficialVisitSource,
  beatOfficialVisitHasSchedule,
};
