/**
 * Daily GatorVault Call stay-back check.
 *
 * Every name currently on the hunt and watch is scanned against the transfer
 * wire and recent beat intel for "going back to school" / re-sign copy and
 * official NFL draft declares. A match drops them off the Call the same way
 * a @TransferPortal return tweet does, so an X post cannot ship a receiver
 * who already announced he is going to the draft.
 *
 * Last-name-only headlines ("Evans will return to James Madison") still match
 * when the last name is unique on the Call and the school is in the text.
 * "Return to the portal" is never a stay.
 */
const fs = require('fs');
const path = require('path');
const { schoolKey } = require('./portal-school-stay');

const REPORT_FILE = path.join(__dirname, '..', 'data', 'portal', 'portal-stay-last-report.json');
const STALE_MS = 21 * 24 * 60 * 60 * 1000;

const RETURN_TO_PORTAL_RE =
  /return(?:ing|s|ed)?\s+to\s+(?:the\s+)?(?:ncaa\s+)?(?:@TransferPortal\s+|transfer\s+)?portal/i;

const STAY_VERB_RE =
  /(?:is set to return|set to return|is returning|will return|has returned|plans to return|he(?:'ll| will) return|announced (?:he |his |they |their )?return|is staying (?:at|with|in|home)|will stay (?:at|with|in|home)|has re-?signed|re-?signed|re-signs|resigns with|locked in for|run it back|coming back)/i;

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function stayKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function lastNameOf(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return parts[parts.length - 1] || '';
}

function compactText(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function itemText(item) {
  if (!item) return '';
  if (typeof item === 'string') return item;
  return [
    item.text,
    item.title,
    item.headline,
    item.summary,
    item.detail,
    item.note,
    item.body,
    item.description,
  ]
    .filter(Boolean)
    .join(' ');
}

function itemWhen(item) {
  return item && (item.announcedAt || item.publishedAt || item.reportedAt || item.createdAt || item.at) || null;
}

function isFresh(when) {
  if (!when) return false;
  const t = new Date(when).getTime();
  return Number.isFinite(t) && Date.now() - t <= STALE_MS;
}

function isDraftCopy(text) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return false;
  if (
    /\b(weighing|considering|could declare|might declare|expected to declare|could go to the (?:nfl )?draft)\b/i.test(
      raw
    ) &&
    !/\b(has declared|is declaring|declares for|declared for)\b/i.test(raw)
  ) {
    return false;
  }
  return /(?:declares?|declaring|declared|going to|plans to enter|is entering|will enter|enters) (?:for )?(?:the )?(?:20\d{2} )?nfl\s+draft/i.test(
    raw
  );
}

function isStayCopy(text, when) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return false;
  if (RETURN_TO_PORTAL_RE.test(raw)) return false;
  if (/re-?sign|locked in|run it back/i.test(raw)) return true;
  if (!STAY_VERB_RE.test(raw) && !/\bstaying\b/i.test(raw)) return false;
  if (/20(?:27|28)/.test(raw)) return true;
  return isFresh(when);
}

function schoolMentioned(text, school) {
  const compact = compactText(text);
  const key = schoolKey(school);
  if (!compact || !key) return false;
  if (compact.includes(key)) return true;
  const tokens = key.split(/\s+/).filter((tok) => tok.length >= 4 && !/^(state|tech|univ|university|college)$/.test(tok));
  if (tokens.length >= 2 && tokens.every((tok) => compact.includes(tok))) return true;
  if (tokens.length === 1 && tokens[0].length >= 6 && compact.includes(tokens[0])) return true;
  if (/james madison/.test(key) && /\bjmu\b|james madison/.test(compact)) return true;
  if (/\bpittsburgh\b/.test(key) && /\b(?:pitt|pittsburgh|panthers)\b/.test(compact)) return true;
  if (/\bmiami\s+oh/.test(key) && /miami\s+\(?oh/.test(compact)) return true;
  return false;
}

function listCallBoardPlayers(universe) {
  const out = [];
  const seen = new Set();
  const data = universe && typeof universe === 'object' ? universe : readJson(require('./portal-gvps-scan').OUT_FILE);
  if (!data) return out;
  for (const bucket of ['hunt', 'next', 'watch']) {
    const rooms = data[bucket] || {};
    for (const [room, rows] of Object.entries(rooms)) {
      for (const row of rows || []) {
        const slug = stayKey(row && (row.slug || row.name));
        if (!slug || seen.has(slug)) continue;
        seen.add(slug);
        out.push({
          ...row,
          slug,
          name: String(row.name || '').trim(),
          room: row.room || room,
          fromSchool: row.fromSchool || row.school || row.previousSchool || '',
        });
      }
    }
  }
  return out;
}

function lastNameCounts(players) {
  const counts = new Map();
  for (const row of players || []) {
    const last = lastNameOf(row.name).toLowerCase();
    if (!last) continue;
    counts.set(last, (counts.get(last) || 0) + 1);
  }
  return counts;
}

function matchStayTextToCall(text, players, meta = {}) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!isStayCopy(raw, meta.announcedAt || meta.publishedAt || meta.reportedAt)) return null;
  const list = (Array.isArray(players) ? players : []).filter((row) => row && !row.announcedPortal);
  if (!list.length) return null;

  const { parseTransferPortalText } = require('./portal-transfer-wire');
  const parsed = parseTransferPortalText(raw, meta);
  if (parsed && parsed.kind === 'return' && parsed.slug) {
    const hit = list.find((row) => stayKey(row.slug) === stayKey(parsed.slug));
    if (hit) return { player: hit, how: 'wire-parse', event: parsed };
  }

  const compact = compactText(raw);
  const counts = lastNameCounts(list);
  const slugHint = stayKey(meta.playerSlug || meta.slug || '');
  if (slugHint) {
    const hinted = list.find((row) => stayKey(row.slug) === slugHint);
    if (hinted) return { player: hinted, how: 'intel-slug' };
  }

  for (const row of list) {
    const full = compactText(row.name);
    if (full && compact.includes(full)) {
      return { player: row, how: 'full-name' };
    }
  }

  for (const row of list) {
    const last = lastNameOf(row.name).toLowerCase();
    if (!last || last.length < 4) continue;
    if ((counts.get(last) || 0) !== 1) continue;
    if (!compact.includes(last)) continue;
    if (!schoolMentioned(raw, row.fromSchool || row.school)) continue;
    return { player: row, how: 'last-name-school' };
  }
  return null;
}

function matchDraftTextToCall(text, players, meta = {}) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!isDraftCopy(raw)) return null;
  const list = (Array.isArray(players) ? players : []).filter(Boolean);
  if (!list.length) return null;

  const { parseTransferPortalText } = require('./portal-transfer-wire');
  const parsed = parseTransferPortalText(raw, meta);
  if (parsed && parsed.kind === 'draft' && parsed.slug) {
    const hit = list.find((row) => stayKey(row.slug) === stayKey(parsed.slug));
    if (hit) return { player: hit, how: 'wire-parse', event: parsed };
  }

  const compact = compactText(raw);
  const counts = lastNameCounts(list);
  const slugHint = stayKey(meta.playerSlug || meta.slug || '');
  if (slugHint) {
    const hinted = list.find((row) => stayKey(row.slug) === slugHint);
    if (hinted) return { player: hinted, how: 'intel-slug' };
  }

  for (const row of list) {
    const full = compactText(row.name);
    if (full && compact.includes(full)) {
      return { player: row, how: 'full-name' };
    }
  }

  for (const row of list) {
    const last = lastNameOf(row.name).toLowerCase();
    if (!last || last.length < 4) continue;
    if ((counts.get(last) || 0) !== 1) continue;
    if (!compact.includes(last)) continue;
    if (!schoolMentioned(raw, row.fromSchool || row.school)) continue;
    return { player: row, how: 'last-name-school' };
  }
  return null;
}

function collectStayTexts(opts = {}) {
  const out = [];
  for (const post of opts.posts || []) {
    const text = itemText(post);
    if (!text) continue;
    out.push({
      text,
      source: post.handle || post.source || 'wire',
      sourceUrl: post.url || post.sourceUrl || null,
      announcedAt: itemWhen(post),
      playerSlug: post.playerSlug || null,
    });
  }
  if (opts.skipIntel !== true) {
    let intel = opts.intel;
    if (!intel) {
      try {
        intel = require('./recruiting-intel-store').listIntel({ limit: 400 });
      } catch {
        intel = [];
      }
    }
    for (const item of intel || []) {
      const text = itemText(item);
      if (!text) continue;
      out.push({
        text,
        source: item.source || item.outlet || 'intel',
        sourceUrl: item.url || item.sourceUrl || item.link || null,
        announcedAt: itemWhen(item),
        playerSlug: item.playerSlug || item.slug || null,
      });
    }
  }
  if (opts.skipWireFile !== true) {
    try {
      const wire = require('./portal-transfer-wire').loadTransferWire(opts.wireFile);
      for (const event of (wire && wire.events) || []) {
        const text = itemText(event);
        if (!text) continue;
        out.push({
          text,
          source: event.handle || event.source || 'wire-file',
          sourceUrl: event.sourceUrl || event.url || null,
          announcedAt: itemWhen(event),
          playerSlug: event.slug || null,
        });
      }
    } catch {
      /* wire file optional */
    }
  }
  return out;
}

function toReturnEvent(player, hit, raw) {
  return {
    kind: 'return',
    id: `${player.slug}-return`,
    slug: player.slug,
    name: player.name,
    school: player.fromSchool || player.school || '',
    fromSchool: player.fromSchool || player.school || '',
    room: player.room || null,
    listedPos: player.listedPosition || player.position || player.room || '',
    announcedAt: hit.announcedAt || new Date().toISOString().slice(0, 10),
    source: hit.source || 'call-stay-sweep',
    sourceUrl: hit.sourceUrl || null,
    note: String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 280),
    text: String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 280),
    how: hit.how,
  };
}

function toDraftEvent(player, hit, raw) {
  return {
    kind: 'draft',
    declaredDraft: true,
    id: `${player.slug}-draft`,
    slug: player.slug,
    name: player.name,
    school: player.fromSchool || player.school || '',
    fromSchool: player.fromSchool || player.school || '',
    room: player.room || null,
    listedPos: player.listedPosition || player.position || player.room || '',
    announcedAt: hit.announcedAt || new Date().toISOString().slice(0, 10),
    source: hit.source || 'call-stay-sweep',
    sourceUrl: hit.sourceUrl || null,
    note: String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 280),
    text: String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 280),
    how: hit.how,
  };
}

function writeStayReport(report, file = REPORT_FILE) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
  return file;
}

function readStayReport(file = REPORT_FILE) {
  return readJson(file) || { ok: true, checked: 0, dropped: [], skipped: [] };
}

function recordStayDropOnReport(event, extra = {}) {
  if (!event || !event.slug) return null;
  const current = readStayReport();
  const drop = {
    slug: stayKey(event.slug),
    name: event.name || extra.name || event.slug,
    room: event.room || extra.room || null,
    how: extra.how || event.how || 'persist',
    source: event.source || extra.source || null,
    sourceUrl: event.sourceUrl || extra.sourceUrl || null,
    note: event.note || event.text || extra.note || null,
    announcedAt: event.announcedAt || extra.announcedAt || new Date().toISOString().slice(0, 10),
  };
  const dropped = [drop, ...((current.dropped || []).filter((row) => stayKey(row.slug) !== drop.slug))].slice(0, 25);
  const report = {
    ...current,
    ok: true,
    updatedAt: new Date().toISOString(),
    note:
      current.note ||
      'Every GatorVault Call name is checked daily for stay-back / re-sign. A match drops them off the board the same day.',
    droppedCount: dropped.length,
    dropped,
  };
  writeStayReport(report);
  return drop;
}

function runCallStaySweep(opts = {}) {
  const { loadReturningStays } = require('./portal-school-stay');
  const { loadDeclaredDrafts } = require('./nfl-draft-boards');
  const scan = require('./portal-gvps-scan');
  const universe = opts.universe || readJson(opts.universeFile || scan.OUT_FILE);
  const players = opts.players || listCallBoardPlayers(universe);
  const checked = players.map((row) => ({ slug: row.slug, name: row.name, room: row.room }));
  const dropped = [];
  const skipped = [];
  const alreadySource =
    opts.returnsFile || (opts.universe && opts.useLiveReturns !== true ? null : undefined);
  const alreadyRows =
    alreadySource === null
      ? []
      : loadReturningStays(alreadySource === undefined ? undefined : alreadySource);
  const alreadyDrafts =
    alreadySource === null
      ? []
      : loadDeclaredDrafts(opts.draftsFile === undefined ? undefined : opts.draftsFile);
  const already = [...alreadyRows, ...alreadyDrafts].map((row) => ({
    slug: row.slug,
    name: row.name,
    room: row.room,
    school: row.school,
    announcedAt: row.announcedAt,
    sourceUrl: row.sourceUrl,
  }));
  const liveStay = players.filter(
    (row) =>
      !row.announcedPortal &&
      !row.announcedReturn &&
      !already.some((hit) => stayKey(hit.slug) === stayKey(row.slug))
  );
  const liveDraft = players.filter(
    (row) => !row.declaredDraft && !already.some((hit) => stayKey(hit.slug) === stayKey(row.slug))
  );
  const texts = opts.texts || collectStayTexts(opts);

  for (const item of texts) {
    const match = matchStayTextToCall(item.text, liveStay, item);
    if (!match) continue;
    const player = match.player;
    if (
      dropped.some((row) => row.slug === player.slug) ||
      already.some((row) => stayKey(row.slug) === player.slug)
    ) {
      continue;
    }
    const event = toReturnEvent(player, { ...item, how: match.how }, item.text);
    if (opts.dryRun === true) {
      dropped.push({
        slug: player.slug,
        name: player.name,
        room: player.room,
        how: match.how,
        kind: 'return',
        dryRun: true,
      });
      continue;
    }
    try {
      const result = require('./portal-transfer-wire').persistReturnedStay(event, {
        universe,
        universeFile: opts.universeFile,
        returnsFile: opts.returnsFile,
        skipStamp: opts.skipStamp === true,
        skipProfile: opts.skipProfile === true,
        skipReport: true,
      });
      if (result.dropped) {
        dropped.push({
          slug: player.slug,
          name: player.name,
          room: player.room,
          how: match.how,
          kind: 'return',
          source: event.source,
          sourceUrl: event.sourceUrl,
          note: event.note,
        });
      } else {
        skipped.push({ slug: player.slug, reason: result.reason || 'stay-skipped' });
      }
    } catch (err) {
      skipped.push({ slug: player.slug, reason: err && err.message ? err.message : 'stay-failed' });
    }
  }

  for (const item of texts) {
    const match = matchDraftTextToCall(item.text, liveDraft, item);
    if (!match) continue;
    const player = match.player;
    if (
      dropped.some((row) => row.slug === player.slug) ||
      already.some((row) => stayKey(row.slug) === player.slug)
    ) {
      continue;
    }
    const event = toDraftEvent(player, { ...item, how: match.how }, item.text);
    if (opts.dryRun === true) {
      dropped.push({
        slug: player.slug,
        name: player.name,
        room: player.room,
        how: match.how,
        kind: 'draft',
        dryRun: true,
      });
      continue;
    }
    try {
      const result = require('./portal-transfer-wire').persistDraftDeclare(event, {
        universe,
        universeFile: opts.universeFile,
        draftsFile: opts.draftsFile,
        skipStamp: opts.skipStamp === true,
        skipProfile: opts.skipProfile === true,
        skipReport: true,
      });
      if (result.dropped) {
        dropped.push({
          slug: player.slug,
          name: player.name,
          room: player.room,
          how: match.how,
          kind: 'draft',
          source: event.source,
          sourceUrl: event.sourceUrl,
          note: event.note,
        });
      } else {
        skipped.push({ slug: player.slug, reason: result.reason || 'draft-skipped' });
      }
    } catch (err) {
      skipped.push({ slug: player.slug, reason: err && err.message ? err.message : 'draft-failed' });
    }
  }

  const prior = opts.dryRun === true ? { dropped: [] } : readStayReport(opts.reportFile || REPORT_FILE);
  const mergedDropped = [
    ...dropped,
    ...((prior.dropped || []).filter((row) => !dropped.some((hit) => stayKey(hit.slug) === stayKey(row.slug)))),
  ].slice(0, 25);
  const report = {
    ok: true,
    updatedAt: new Date().toISOString(),
    note: 'Every GatorVault Call name is checked daily for stay-back / re-sign and official NFL draft declares. A match drops them off the board the same day.',
    checked: checked.length,
    droppedCount: mergedDropped.length,
    dropped: mergedDropped,
    alreadyStayed: already,
    skipped,
    names: checked,
  };
  if (opts.dryRun !== true) writeStayReport(report, opts.reportFile || REPORT_FILE);
  return report;
}

function restampCallStayLocks(opts = {}) {
  const scan = require('./portal-gvps-scan');
  const universe = opts.universe || readJson(opts.universeFile || scan.OUT_FILE);
  if (!universe || typeof universe !== 'object') return { restamped: false, reason: 'no-universe' };
  const restamped = scan.restampStayLocksOnReport(universe);
  universe.hunt = restamped.hunt;
  universe.next = restamped.next;
  universe.watch = restamped.watch;
  universe.source = restamped.source;
  if (opts.dryRun !== true) {
    scan.writeUniverseReport(universe, opts.universeFile || scan.OUT_FILE);
    try {
      require('./portal-target-sweep').stampBundleFromGvps();
    } catch {
      /* overlay still reads hunt */
    }
  }
  return { restamped: true };
}

module.exports = {
  REPORT_FILE,
  listCallBoardPlayers,
  matchStayTextToCall,
  matchDraftTextToCall,
  isStayCopy,
  isDraftCopy,
  schoolMentioned,
  runCallStaySweep,
  restampCallStayLocks,
  readStayReport,
  writeStayReport,
  recordStayDropOnReport,
  stayKey,
};
