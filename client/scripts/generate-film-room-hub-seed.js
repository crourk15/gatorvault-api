#!/usr/bin/env node
/**
 * Bake Film Room catalog seed so /vault/film-room/ never sticks on "Loading film catalog…".
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(__dirname, '../lib/film-room-hub-seed.json');
const API = process.env.FILM_SEED_API || 'https://gatorvault-api.onrender.com';
const { isCurrentStaffGnfpReview } = require('../../server/lib/film-room-gnfp-filter');

function fetchJson(url, timeoutMs = 35000) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https') ? https : http;
    const req = lib.get(url, { timeout: timeoutMs }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error('HTTP ' + res.statusCode));
          return;
        }
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
  });
}

const BLOCKED_FILM_YOUTUBE_IDS = new Set(['kNrIT61SLVM']);

function titleHasUfFootball(title) {
  const t = String(title || '');
  if (!t) return false;
  if (/\bflorida\s+gators\b/i.test(t) || /\bgators\b/i.test(t)) return true;
  const stripped = t
    .replace(/\bflorida\s+atlantic(?:\s+owls)?\b/gi, 'FAU')
    .replace(/\bflorida\s+state(?:\s+seminoles)?\b/gi, 'FSU')
    .replace(/\bflorida\s+a\s*&\s*m(?:\s+rattlers)?\b/gi, 'FAMU')
    .replace(/\bflorida\s+international(?:\s+golden\s+panthers)?\b/gi, 'FIU')
    .replace(/\bsouth\s+florida(?:\s+bulls)?\b/gi, 'USF')
    .replace(/\bseminoles\b/gi, 'FSU');
  return /\bflorida\b/i.test(stripped);
}

/** Coach sit-downs / podcast eps — not tape. Keep "| The Gator Nation Football Podcast" film reviews. */
function isFilmBreakdownEligibleTitle(title, youtubeId, source) {
  if (BLOCKED_FILM_YOUTUBE_IDS.has(String(youtubeId || '').trim())) return false;
  const t = String(title || '');
  if (!t) return true;
  const filmSignal =
    /^(film\s*:)|\b((?:quick\s+)?film\s+review|film\s+breakdown|film\s+study|film\s+analysis)\b/i.test(t);
  const podcastConvo = /\b(podcast\s*episode|talking\s*ball|sit[\s-]?down|q\s*&\s*a)\b/i.test(t);
  if (podcastConvo && !filmSignal) return false;
  const filmGuyTape = /film guy/i.test(String(source || '')) || /^(film\s*:)|\bfilm\s+study\b/i.test(t);
  if (filmGuyTape && !titleHasUfFootball(t)) return false;
  return true;
}

function slimItem(item) {
  if (!item || !(item.id || item.title)) return null;
  if (/\bcondensed(?:\s+game)?\b/i.test(String(item.title || ''))) return null;
  if (!isFilmBreakdownEligibleTitle(item.title, item.youtubeId, item.source)) return null;
  const gnfp =
    /gnfp/i.test(String(item.source || '')) ||
    /gnfp/i.test(String(item.filmHub || item.category || ''));
  if (gnfp && !isCurrentStaffGnfpReview(item)) return null;
  return {
    id: item.id || item.slug || item.youtubeId,
    slug: item.slug,
    title: String(item.title || '').trim(),
    dek: item.dek || undefined,
    category: item.category,
    filmHub: item.filmHub || item.category || 'Film Breakdown',
    source: item.source,
    sourceUrl: item.sourceUrl || item.videoUrl || undefined,
    locked: Boolean(item.locked),
    season: item.season,
    duration: item.duration,
    youtubeId: item.youtubeId || null,
    embedUrl: item.embedUrl || null,
    videoUrl: item.videoUrl || null,
    knowledgeEngine: Boolean(item.knowledgeEngine),
    gameLine: item.gameLine,
    publishedAt: item.publishedAt || null,
    lastVerified: item.lastVerified || null,
    noVideo: Boolean(item.noVideo),
  };
}

function fromLocalCache() {
  const cachePath = path.join(ROOT, 'server/data/film-room/cache.json');
  const manualPath = path.join(ROOT, 'server/data/film-room/manual.json');
  const cache = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
  const manual = JSON.parse(fs.readFileSync(manualPath, 'utf8'));
  const auto = cache.auto || {};
  const rows = [];
  const seen = new Set();
  function push(item, filmHub) {
    if (!isFilmBreakdownEligibleTitle(item.title, item.youtubeId, item.source)) return;
    const slim = slimItem({ ...item, filmHub });
    if (!slim) return;
    const key = String(slim.youtubeId || slim.id || '');
    if (key && seen.has(key)) return;
    if (key) seen.add(key);
    rows.push(slim);
  }
  for (const item of manual.items || []) {
    const cat = String(item.category || '');
    const filmHub =
      /gnfp/i.test(item.source || '') || cat === 'GNFP Film Review'
        ? 'GNFP Film Review'
        : cat === 'Highlights' || /highlight/i.test(item.title || '')
          ? 'Highlights'
          : cat === 'Film Breakdown' || /film guy|tengwall/i.test(item.source || '')
            ? 'Film Breakdown'
            : (item.category || 'Film Breakdown');
    push(item, filmHub);
  }
  for (const key of Object.keys(auto)) {
    const list = Array.isArray(auto[key]) ? auto[key] : [];
    for (const item of list) {
      const filmHub =
        key === 'pressers'
          ? 'UF Press Conferences'
          : key === 'gnfp'
            ? 'GNFP Film Review'
            : key === 'highlights'
              ? 'Highlights'
              : key === 'filmGuy' || key === 'tengwall'
                ? 'Film Breakdown'
                : (item.category || 'Film Breakdown');
      push(item, filmHub);
    }
  }
  return rows.slice(0, 40);
}

/** Repo cache can be ahead of production after a cron miss. Keep those youtubeIds. */
function unionLocal(items, localItems) {
  const list = Array.isArray(items) ? items.slice() : [];
  const extra = Array.isArray(localItems) ? localItems : [];
  const seen = new Set(list.map((row) => String(row.youtubeId || row.id || '')).filter(Boolean));
  let added = 0;
  for (const row of extra) {
    const key = String(row.youtubeId || row.id || '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    list.push(row);
    added += 1;
  }
  if (added) {
    list.sort((a, b) => {
      const ta = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
      const tb = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
      return tb - ta;
    });
  }
  return { items: list.slice(0, 40), added };
}

function retainPrevious() {
  try { return JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { return null; }
}

async function main() {
  let items = [];
  let categories = [];
  let source = 'local-cache';

  for (let i = 0; i < 3; i += 1) {
    try {
      const data = await fetchJson(API + '/api/film-room/catalog');
      items = (data.items || []).map(slimItem).filter(Boolean).slice(0, 40);
      categories = data.categories || [];
      if (items.length) { source = 'prod-api'; break; }
    } catch (err) {
      console.warn('[generate-film-room-hub-seed] fetch failed:', err.message);
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }

  let localItems = [];
  try {
    localItems = fromLocalCache();
  } catch (err) {
    console.warn('[generate-film-room-hub-seed] local cache failed:', err.message);
  }

  if (!items.length) {
    items = localItems;
    source = 'local-cache';
  } else if (localItems.length) {
    const merged = unionLocal(items, localItems);
    items = merged.items;
    if (merged.added > 0) source = 'prod-api+local-cache';
  }

  const prev = retainPrevious();
  if (!items.length && prev?.items?.length) {
    items = prev.items;
    categories = prev.categories || [];
    source = 'retained-previous';
  }

  if (!items.length) throw new Error('Film Room seed empty');

  const seed = {
    generatedAt: new Date().toISOString(),
    source,
    categories,
    items,
  };
  fs.writeFileSync(OUT, JSON.stringify(seed, null, 2) + '\n');
  console.log('[generate-film-room-hub-seed] wrote', OUT, 'source=', source, 'items=', items.length);
}

main().catch((err) => { console.error('[generate-film-room-hub-seed] FATAL', err); process.exit(1); });
