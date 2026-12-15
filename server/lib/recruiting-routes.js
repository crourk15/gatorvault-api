const store = require('./recruiting-store');
const intelStore = require('./recruiting-intel-store');
const { runOn3Ingest, syncPortalFromOn3, getIngestStatus } = require('./on3-ingest');
const { runRivalsPredictionIngest, getRivalsPmStatus } = require('./rivals-prediction-ingest');
const { runBeatVisitIntelIngest, ingestManualVisitIntel } = require('./beat-visit-intel-ingest');
const { runBeatWriterIngest, ingestManualBeatVisitIntel } = require('./beat-writer-ingest');
const { buildOn3ProfileUrl } = require('./on3-urls');
const { buildHeatCheck } = require('./heat-check-store');
const highlightsStore = require('./highlights-store');
const interviewsStore = require('./interviews-store');
const { enrichBoard } = require('./recruiting-board-enrich');
const { getLiveBoardTargets } = require('./live-board-targets');
const { createMemoryCache } = require('./memory-cache');
const { mountRecruitingHubRoutes } = require('./recruiting-hub-routes');
const { getFanPortalPrepLive } = require('./portal-fan-prep');

const boardCache = createMemoryCache(parseInt(process.env.RECRUITING_BOARD_CACHE_MS || '45000', 10));

const { verifyAdminPin, primaryAdminPin, pinFromReq: adminPinFromReq } = require('./admin-pin');
const { requireIngestCronAuth, isIngestCronAuthorized } = require('./ingest-cron-auth');
const RECRUITING_ADMIN_PIN = primaryAdminPin();
const INGEST_CRON_SECRET = process.env.INGEST_CRON_SECRET || RECRUITING_ADMIN_PIN;

function mountRecruitingRoutes(app) {
  app.get('/api/recruiting/status', async (req, res) => {
    try {
      const players = await store.getAllPlayers();
      const events = await store.getEvents({ limit: 1 });
      return res.json({
        ok: true,
        storage: store.storageMode(),
        players: players.length,
        lastEventAt: events[0] ? events[0].createdAt : null
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  /** Runtime live-board targets — used by volatility engine and FutureCast bindings. */
  app.get('/api/recruiting/live-board/targets', async (req, res) => {
    try {
      const classYear = parseInt(req.query.class || req.query.classYear || req.query.year || '2027', 10);
      const targets = await getLiveBoardTargets(classYear);
      return res.json({
        ok: true,
        classYear,
        count: targets.length,
        targets,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/recruiting/board', async (req, res) => {
    try {
      const classYear = parseInt(req.query.class || req.query.classYear || req.query.year || '2027', 10);
      const staffMode =
        req.query.mode === 'staff' ||
        req.query.staff === '1' ||
        String(req.query.staffMode || '').toLowerCase() === 'true';
      const force = req.query.force === '1' || req.query.live === '1';
      const cacheKey = `board:${classYear}:${staffMode ? 'staff' : 'public'}`;

      let enriched;
      if (force) {
        const board = await store.getBoard(classYear);
        enriched = enrichBoard(board, staffMode);
        boardCache.set(cacheKey, enriched);
      } else {
        const { value } = await boardCache.wrap(cacheKey, async () => {
          const board = await store.getBoard(classYear);
          return enrichBoard(board, staffMode);
        });
        enriched = value;
      }

      if (!enriched.players.length) {
        return res.json({
          ok: true,
          empty: true,
          message: 'No players found for this category yet.',
          ...enriched,
        });
      }
      return res.json({ ok: true, ...enriched });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/recruiting/portal-prep', async (req, res) => {
    try {
      const prep = await getFanPortalPrepLive();
      return res.json({
        ok: true,
        fanShip: false,
        season: prep && prep.season ? prep.season : null,
        prep,
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/recruiting/portal', async (req, res) => {
    try {
      const gm2 = require('./gm2');
      const [portal, prep] = await Promise.all([
        store.getPortalBoard(),
        getFanPortalPrepLive().catch(() => null),
      ]);
      const on3Source =
        portal.incoming.find((p) => p.on3Source)?.on3Source ||
        'https://www.on3.com/college/florida-gators/football/2026/commits/';
      const incoming = gm2.filterPortalPlayers(portal.incoming).map((p) => ({
        ...p,
        on3ProfileUrl: p.on3ProfileUrl || buildOn3ProfileUrl(p),
        starsDisplay: p.starsDisplay || '★'.repeat(Math.min(5, parseInt(p.stars, 10) || 0)),
        isHeadliner: portal.headlinerSlug === p.slug
      }));
      return res.json({
        ok: true,
        incoming,
        count: incoming.length,
        headliner: portal.headliner,
        headlinerSlug: portal.headlinerSlug,
        on3Source,
        headlinerSource: portal.headlinerSource || 'stars',
        fanShip: false,
        season: prep && prep.season ? prep.season : null,
        prep,
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/recruiting/rankings', async (req, res) => {
    try {
      const rankings = await store.getRankings();
      return res.json({ ok: true, rankings });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/recruiting/heat-check', async (req, res) => {
    try {
      const heatCheck = await buildHeatCheck({ force: req.query.force === '1' || req.query.live === '1' });
      return res.json(heatCheck);
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/recruiting/feed', async (req, res) => {
    try {
      const gm2 = require('./gm2');
      const forceHeat = req.query.force === '1' || req.query.live === '1';
      const [board2027, board2026, portal, rankings, events, heatCheck] = await Promise.all([
        store.getBoard(2027),
        store.getBoard(2026),
        store.getPortalBoard(),
        store.getRankings(),
        store.getEvents({ since: req.query.since, limit: parseInt(req.query.limit || '30', 10) }),
        buildHeatCheck({ force: forceHeat })
      ]);
      return res.json({
        ok: true,
        boards: {
          2027: { ...board2027, commits: gm2.filterBoardPlayers(board2027.commits), targets: gm2.filterBoardPlayers(board2027.targets) },
          2026: { ...board2026, commits: gm2.filterBoardPlayers(board2026.commits), targets: gm2.filterBoardPlayers(board2026.targets) }
        },
        portal: {
          ...portal,
          incoming: gm2.filterPortalPlayers(portal.incoming || []),
          count: portal.count ?? (portal.incoming || []).length,
          incomingCount: portal.count ?? (portal.incoming || []).length,
        },
        rankings,
        events: gm2.filterPublicEvents(events),
        heatCheck: heatCheck
          ? { ...heatCheck, rising: gm2.filterHeatCheckRising(heatCheck.rising, heatCheck.intelRows) }
          : heatCheck,
        ts: Date.now()
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/recruiting/events', async (req, res) => {
    try {
      const gm2 = require('./gm2');
      const events = await store.getEvents({
        since: req.query.since,
        limit: parseInt(req.query.limit || '50', 10)
      });
      return res.json({ ok: true, events: gm2.filterPublicEvents(events) });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/players', async (req, res) => {
    try {
      const players = await store.getAllPlayers();
      const category = req.query.category;
      const classYear = req.query.class ? parseInt(req.query.class, 10) : null;
      let list = players;
      if (category) list = list.filter((p) => p.category === category);
      if (classYear) list = list.filter((p) => p.classYear === classYear);
      return res.json({ ok: true, players: list });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/players/:slug', async (req, res) => {
    try {
      const slug = String(req.params.slug || '').trim();
      if (!slug) return res.status(400).json({ ok: false, error: 'slug required' });

      const { tryPostgresPlayerBySlug } = require('./player-by-slug-read');
      const pgHit = await tryPostgresPlayerBySlug(slug);

      const gm2 = require('./gm2');
      let player = await store.getPlayerBySlug(slug);
      if (!player && !pgHit) return res.status(404).json({ ok: false, error: 'Player not found' });

      if (!player && pgHit) {
        res.setHeader('X-GatorVault-Player-Source', 'postgres');
        return res.json({
          ok: true,
          player: {
            slug: pgHit.player.slug,
            name: pgHit.player.fullName,
            classYear: pgHit.player.classYear,
            pos: pgHit.player.position,
            position: pgHit.player.position,
          },
          events: [],
          futurecastPlayer: {
            id: pgHit.player.id,
            slug: pgHit.player.slug,
            fullName: pgHit.player.fullName,
            classYear: pgHit.player.classYear,
            position: pgHit.player.position,
            source: pgHit.source,
          },
        });
      }

      if (player && gm2.isPlayerQuarantined(player.slug)) {
        return res.status(404).json({ ok: false, error: 'Player unavailable' });
      }
      const storeEvents = (await store.getEvents({ limit: 20 }))
        .filter((e) => e.playerSlug === player.slug);
      const intelItems = intelStore.getIntelForPlayer({
        playerSlug: player.slug,
        playerId: player.on3Id,
        playerName: player.name
      });
      const filtered = gm2.filterPlayerPage(player, intelItems, storeEvents);
      if (!filtered) return res.status(404).json({ ok: false, error: 'Player unavailable' });
      const intelEvents = filtered.intel.map((i) => ({
        id: i.id,
        playerSlug: player.slug,
        eventType: i.eventType,
        title:
          i.eventType === 'official_visit'
            ? `${i.playerName || player.name} — Official Visit Scheduled`
            : i.eventType === 'unofficial_visit'
              ? `${i.playerName || player.name} — Unofficial Visit`
              : i.eventType === 'visit_cancelled' || i.eventType === 'ov_change'
                ? `${i.playerName || player.name} — OV to Florida Cancelled`
                : `${i.playerName || player.name} — ${i.status || i.eventType || 'Intel'}`,
        skinny: i.detail || '',
        detail: i.detail || '',
        createdAt: i.reportedAt || i.createdAt,
        source: i.source || 'intel',
        payload: {
          visitStart: i.visitStart,
          visitEnd: i.visitEnd,
          intelFingerprint: i.fingerprint
        }
      }));
      const events = [...intelEvents, ...filtered.events]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 20);
      if (pgHit) {
        res.setHeader('X-GatorVault-Player-Source', 'postgres+json-store');
      }
      return res.json({
        ok: true,
        player: filtered.player,
        events,
        ...(pgHit
          ? {
              futurecastPlayer: {
                id: pgHit.player.id,
                slug: pgHit.player.slug,
                fullName: pgHit.player.fullName,
                classYear: pgHit.player.classYear,
                position: pgHit.player.position,
                source: pgHit.source,
              },
            }
          : {}),
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/recruiting/players/:slug', async (req, res) => {
    const pin = String(req.body.pin || req.get('X-Recruiting-Pin') || '');
    if (!verifyAdminPin(pin)) return res.status(401).json({ ok: false, error: 'Invalid admin pin' });
    try {
      const slug = String(req.params.slug || '').trim();
      if (!slug) return res.status(400).json({ ok: false, error: 'slug required' });
      const existing = await store.getPlayerBySlug(slug);
      const name = String(req.body.name || existing?.name || '').trim();
      if (!name) return res.status(400).json({ ok: false, error: 'Player name required' });
      const player = await store.upsertPlayer({
        ...(existing || {}),
        ...req.body,
        slug,
        name,
        classYear: req.body.classYear != null ? parseInt(req.body.classYear, 10) : existing?.classYear ?? null,
        stars: req.body.stars != null ? parseInt(req.body.stars, 10) : existing?.stars ?? 0,
        natlRank: req.body.natlRank != null ? parseInt(req.body.natlRank, 10) : existing?.natlRank ?? null,
        posRank: req.body.posRank != null ? parseInt(req.body.posRank, 10) : existing?.posRank ?? null,
        stateRank: req.body.stateRank != null ? parseInt(req.body.stateRank, 10) : existing?.stateRank ?? null,
        rating: req.body.rating != null ? Number(req.body.rating) : existing?.rating ?? null
      });
      return res.json({ ok: true, player });
    } catch (err) {
      return res.status(400).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/players/:slug/media', (req, res) => {
    try {
      const host = req.get('x-forwarded-host') || req.get('host');
      const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
      const base = (process.env.MEDIA_CDN_BASE || `${proto}://${host}`).replace(/\/$/, '');
      const slug = req.params.slug;
      const highlights = highlightsStore.loadClips({ baseUrl: base, playerSlug: slug });
      const interviews = interviewsStore.loadClips({ baseUrl: base, playerSlug: slug });
      return res.json({
        ok: true,
        playerSlug: slug,
        highlights,
        interviews,
        total: highlights.length + interviews.length
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/recruiting/events', async (req, res) => {
    try {
      const pin = String(req.body.pin || req.get('X-Recruiting-Pin') || '');
      if (!verifyAdminPin(pin)) {
        return res.status(401).json({ ok: false, error: 'Invalid admin PIN' });
      }

      const eventType = String(req.body.eventType || 'commit').toLowerCase();
      const allowed = ['commit', 'decommit', 'flip', 'portal_in', 'portal_out', 'target_update', 'ranking_change'];
      if (!allowed.includes(eventType)) {
        return res.status(400).json({ ok: false, error: 'Invalid eventType' });
      }

      if (eventType === 'ranking_change') {
        const classYear = parseInt(req.body.classYear, 10);
        if (!classYear) return res.status(400).json({ ok: false, error: 'classYear required' });
        const ranking = await store.upsertRanking({
          classYear,
          nationalRank: req.body.nationalRank,
          secRank: req.body.secRank,
          classScore: req.body.classScore,
          source: 'manual'
        });
        const event = await store.createEvent({
          playerSlug: 'class-' + classYear,
          eventType: 'ranking_change',
          title: `202${String(classYear).slice(-1)} class rankings updated`,
          detail: `National #${ranking.nationalRank} · SEC #${ranking.secRank} · Score ${ranking.classScore}`,
          skinny: `UF ${classYear} class now #${ranking.nationalRank} nationally`,
          classYear,
          source: 'manual'
        });
        return res.json({ ok: true, ranking, event });
      }

      const name = String(req.body.name || '').trim();
      if (!name) return res.status(400).json({ ok: false, error: 'Player name required' });

      const player = {
        slug: req.body.slug || store.slugify(name),
        name,
        pos: String(req.body.pos || 'ATH').trim(),
        classYear: req.body.classYear ? parseInt(req.body.classYear, 10) : null,
        school: String(req.body.school || '').trim(),
        htWt: String(req.body.htWt || '').trim(),
        stars: parseInt(req.body.stars || '3', 10),
        rating: req.body.rating != null ? Number(req.body.rating) : null,
        natlRank: req.body.natlRank != null ? parseInt(req.body.natlRank, 10) : null,
        posRank: req.body.posRank != null ? parseInt(req.body.posRank, 10) : null,
        stateRank: req.body.stateRank != null ? parseInt(req.body.stateRank, 10) : null,
        inState: !!req.body.inState,
        category: req.body.category || (eventType.startsWith('portal') ? 'portal' : 'recruit'),
        fromSchool: req.body.fromSchool || null,
        skinny: String(req.body.skinny || '').trim(),
        profileNote: String(req.body.profileNote || req.body.detail || '').trim()
      };

      const result = await store.fireRecruitingEvent({
        eventType,
        player,
        skinny: req.body.skinny,
        detail: req.body.detail,
        source: 'manual',
        verification:
          eventType === 'decommit'
            ? {
                sourceType: req.body.sourceType || 'manual_verified',
                previousCommit: req.body.previousCommit || 'Florida',
                currentCommit: req.body.currentCommit || 'Open',
                explicitDecommit: true,
                sourceUrl: req.body.sourceUrl || null,
                detail: req.body.detail || ''
              }
            : null
      });

      return res.json({ ok: true, ...result });
    } catch (err) {
      console.error('recruiting event error', err);
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/recruiting/ingest/status', async (req, res) => {
    try {
      const status = getIngestStatus();
      const yearSummary = {};
      Object.keys(status.years || {}).forEach((year) => {
        const y = status.years[year] || {};
        yearSummary[year] = {
          commitCount: Object.keys(y.commits || {}).length,
          rankings: y.rankings || null
        };
      });
      return res.json({
        ok: true,
        enabled: process.env.ON3_INGEST_ENABLED === 'true',
        intervalMs: parseInt(process.env.ON3_INGEST_INTERVAL_MS || '120000', 10),
        initialized: status.initialized,
        lastRun: status.lastRun,
        classYears: status.classYears,
        years: yearSummary,
        recentLog: status.recentLog
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/recruiting/admin/purge-false-decommits', async (req, res) => {
    try {
      const pin = String(req.body.pin || req.get('X-Recruiting-Pin') || '');
      if (!verifyAdminPin(pin)) {
        return res.status(401).json({ ok: false, error: 'Invalid admin PIN' });
      }
      const { runPurgeFalseDecommits } = require('./purge-false-decommits');
      const result = await runPurgeFalseDecommits();
      return res.json({
        ok: true,
        ...result,
        feedClean: result.after.falseDecommitFeedItems === 0,
        alertsClean: result.after.falseDecommitEvents === 0,
        tickerClean: result.after.falseDecommitFeedItems === 0,
        noRemainingFalseDecommits: result.clean
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/recruiting/admin/purge-false-brewster-intel', async (req, res) => {
    try {
      const pin = String(req.body.pin || req.get('X-Recruiting-Pin') || '');
      if (!verifyAdminPin(pin)) {
        return res.status(401).json({ ok: false, error: 'Invalid admin PIN' });
      }
      const { runPurgeFalseBrewsterIntel } = require('./recruiting-public-alerts');
      const result = await runPurgeFalseBrewsterIntel();
      return res.json({ ok: true, ...result, clean: result.clean });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/recruiting/admin/rebuild-player-identity', async (req, res) => {
    try {
      const pin = String(req.body.pin || req.get('X-Recruiting-Pin') || '');
      if (!verifyAdminPin(pin)) {
        return res.status(401).json({ ok: false, error: 'Invalid admin PIN' });
      }
      const slug = String(req.body.slug || 'jalen-brewster').trim();
      const { rebuildPlayerIdentityFromOn3 } = require('./identity-record-validator');
      const result = await rebuildPlayerIdentityFromOn3(slug, { classYear: req.body.classYear });
      if (!result.ok) return res.status(400).json(result);
      return res.json({ ok: true, ...result });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/recruiting/admin/clear-events', async (req, res) => {
    try {
      const pin = String(req.body.pin || req.get('X-Recruiting-Pin') || '');
      if (!verifyAdminPin(pin)) {
        return res.status(401).json({ ok: false, error: 'Invalid admin PIN' });
      }
      await store.clearEvents();
      return res.json({ ok: true, cleared: true });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/recruiting/ingest', async (req, res) => {
    try {
      if (!requireIngestCronAuth(req, res)) return;
      const { stayGreenSkipPayload } = require('./api-stay-green');
      const skipped = stayGreenSkipPayload('recruiting-ingest');
      if (skipped) {
        console.log('[recruiting] stay-green skip on3 ingest');
        return res.json(skipped);
      }
      const classYears = req.body.classYears
        ? String(req.body.classYears).split(',').map((y) => parseInt(y.trim(), 10)).filter(Boolean)
        : undefined;
      const result = await runOn3Ingest({
        baselineOnly: !!req.body.baselineOnly,
        classYears
      });
      return res.json({ ok: true, ...result });
    } catch (err) {
      console.error('on3 ingest error', err);
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/recruiting/rivals-pm/status', async (req, res) => {
    try {
      return res.json(getRivalsPmStatus());
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/recruiting/rivals-pm/ingest', async (req, res) => {
    try {
      if (!requireIngestCronAuth(req, res)) return;
      const { stayGreenSkipPayload } = require('./api-stay-green');
      const skipped = stayGreenSkipPayload('rivals-pm-ingest');
      if (skipped) {
        console.log('[recruiting] stay-green skip rivals-pm ingest');
        return res.json(skipped);
      }
      const force = req.body.force === true || req.query.force === 'true';
      const backfill =
        req.body.backfill === true ||
        req.query.backfill === '1' ||
        req.query.backfill === 'true';
      const reseed =
        req.body.reseed === true ||
        req.query.reseed === '1' ||
        req.query.reseed === 'true';
      const result = await runRivalsPredictionIngest({ force, backfill, reseed });
      return res.json({ ok: true, ...result });
    } catch (err) {
      console.error('rivals-pm ingest error', err);
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/recruiting/beat-visit/ingest', async (req, res) => {
    try {
      if (!requireIngestCronAuth(req, res)) return;
      if (req.body.row && req.body.row.playerName) {
        const result = await ingestManualVisitIntel(req.body.row);
        return res.json({ ok: true, ...result });
      }
      const force = req.body.force === true || req.query.force === 'true';
      const result = await runBeatVisitIntelIngest({ force });
      return res.json({ ok: true, ...result });
    } catch (err) {
      console.error('beat-visit ingest error', err);
      return res.status(200).json({ ok: false, softFailure: true, error: err.message, cached: true });
    }
  });

  app.post('/api/recruiting/beat-writer/ingest', async (req, res) => {
    try {
      if (!requireIngestCronAuth(req, res)) return;
      const { stayGreenSkipPayload } = require('./api-stay-green');
      const skipped = stayGreenSkipPayload('beat-writer-ingest');
      if (skipped) {
        console.log('[recruiting] stay-green skip beat-writer ingest');
        return res.json(skipped);
      }
      if (req.body.row && req.body.row.playerName) {
        const result = await ingestManualBeatVisitIntel(req.body.row);
        return res.json({ ok: true, ...result });
      }
      const force = req.body.force === true || req.query.force === 'true';
      const result = await runBeatWriterIngest({ force });
      const hasErrors = Array.isArray(result?.errors) && result.errors.length > 0;
      const hasProcessed = Array.isArray(result?.processed) && result.processed.length > 0;
      if (hasErrors && !hasProcessed) {
        return res.status(200).json({
          ok: false,
          softFailure: true,
          error: result.errors[0]?.error || result.errors[0]?.message || 'beat_ingest_errors',
          ...result
        });
      }
      return res.json({ ok: true, ...result });
    } catch (err) {
      console.error('beat-writer ingest error', err);
      return res.status(200).json({ ok: false, softFailure: true, error: err.message, cached: true });
    }
  });

  app.post('/api/recruiting/portal-targets/sweep', async (req, res) => {
    try {
      if (!requireIngestCronAuth(req, res)) return;
      const { runPortalTargetSweep } = require('./portal-target-sweep');
      const dryRun = req.body.dryRun === true || req.query.dryRun === 'true';
      const skipOn3 = req.body.skipOn3 === true || req.query.skipOn3 === 'true';
      const result = await runPortalTargetSweep({ dryRun, skipOn3 });
      return res.json({ ok: true, ...result });
    } catch (err) {
      console.error('portal-targets sweep error', err);
      return res.status(200).json({ ok: false, softFailure: true, error: err.message, cached: true });
    }
  });

  app.get('/api/recruiting/portal-targets/last-report', (req, res) => {
    try {
      const { readLastReport } = require('./portal-target-sweep');
      return res.json({ ok: true, report: readLastReport() });
    } catch (err) {
      return res.status(200).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/recruiting/portal-stay/last-report', (req, res) => {
    try {
      const { readStayReport } = require('./portal-call-stay-sweep');
      return res.json({ ok: true, report: readStayReport() });
    } catch (err) {
      return res.status(200).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/recruiting/allowlist-intel/sweep', async (req, res) => {
    try {
      if (!requireIngestCronAuth(req, res)) return;
      const { runAllowlistIntelSweep, measureAllowlistIntelCoverage } = require('./allowlist-intel-sweep');
      const forceCoverageOnly = req.body.coverageOnly === true || req.query.coverageOnly === 'true';
      const classYear = parseInt(req.body.classYear || req.query.classYear || '2028', 10);
      if (forceCoverageOnly) {
        return res.json({ ok: true, coverage: measureAllowlistIntelCoverage(classYear, { days: 30 }) });
      }
      // Stay-green: skip create sweep (coverage-only still allowed above).
      const { stayGreenSkipPayload } = require('./api-stay-green');
      const skipped = stayGreenSkipPayload('allowlist-intel-sweep');
      if (skipped) {
        console.log('[recruiting] stay-green skip allowlist-intel sweep');
        return res.json({
          ...skipped,
          coverage: measureAllowlistIntelCoverage(classYear, { days: 30 }),
        });
      }
      const dryRun = req.body.dryRun === true || req.query.dryRun === 'true';
      const result = await runAllowlistIntelSweep({ classYear, dryRun });
      const missing = Array.isArray(result?.coverage?.missing) ? result.coverage.missing.length : 0;
      const visitGaps = Array.isArray(result?.coverage?.missingWithVisits)
        ? result.coverage.missingWithVisits.length
        : 0;
      return res.json({
        ok: true,
        // Visit-holding names still at 0 intel = the pour missed. Soft-fail so
        // recruiting-light retries next hour instead of looking green.
        softFailure: visitGaps > 0 || missing > 0,
        ...result,
      });
    } catch (err) {
      console.error('allowlist intel sweep error', err);
      return res.status(200).json({ ok: false, softFailure: true, error: err.message, cached: true });
    }
  });

  /** Twice-daily 2028+ vault feed — beat → Vault/Lab (no 2027 auto-add; staff blocked). */
  app.post('/api/recruiting/vault-feed-2028/sweep', async (req, res) => {
    try {
      if (!requireIngestCronAuth(req, res)) return;
      const { stayGreenSkipPayload } = require('./api-stay-green');
      const skipped = stayGreenSkipPayload('vault-feed-2028-sweep');
      if (skipped) {
        console.log('[recruiting] stay-green skip vault-feed-2028 sweep');
        const { readLastReport } = require('./vault-feed-2028-sweep');
        return res.json({ ...skipped, lastReport: readLastReport() });
      }
      const dryRun = req.body.dryRun === true || req.query.dryRun === 'true';
      const force = req.body.force === true || req.query.force === 'true';
      const maxCreates = parseInt(req.body.maxCreates || req.query.maxCreates || '40', 10);
      const lookbackHours = parseInt(req.body.lookbackHours || req.query.lookbackHours || '36', 10);
      const { acceptVaultFeedSweep } = require('./vault-feed-2028-sweep');
      const result = acceptVaultFeedSweep({
        dryRun,
        force,
        trigger: 'cron',
        maxCreates: Number.isFinite(maxCreates) ? maxCreates : 40,
        lookbackHours: Number.isFinite(lookbackHours) ? lookbackHours : 36,
      });
      return res.json({ ok: true, ...result });
    } catch (err) {
      console.error('vault-feed-2028 sweep error', err);
      return res.status(200).json({ ok: false, softFailure: true, error: err.message, cached: true });
    }
  });

  app.get('/api/recruiting/allowlist-intel/coverage', (req, res) => {
    try {
      const { measureAllowlistIntelCoverage } = require('./allowlist-intel-sweep');
      const classYear = parseInt(String(req.query.classYear || '2028'), 10) || 2028;
      const days = parseInt(String(req.query.days || '30'), 10) || 30;
      const cov = measureAllowlistIntelCoverage(classYear, { days });
      return res.json({
        ok: true,
        coverage: {
          classYear: cov.classYear,
          allowlistSize: cov.allowlistSize,
          withAnyIntel: cov.withAnyIntel,
          withIntelInWindow: cov.withIntelInWindow,
          windowDays: cov.windowDays,
          coveragePct: cov.coveragePct,
          recentCoveragePct: cov.recentCoveragePct,
          missingCount: Array.isArray(cov.missing) ? cov.missing.length : 0,
          missingWithVisitsCount: Array.isArray(cov.missingWithVisits)
            ? cov.missingWithVisits.length
            : 0,
          thinCount: Array.isArray(cov.thin) ? cov.thin.length : 0,
        },
      });
    } catch (err) {
      return res.status(200).json({ ok: false, error: err.message, coverage: null });
    }
  });

  app.get('/api/recruiting/vault-feed-2028/last-report', (req, res) => {
    try {
      const { readLastReport } = require('./vault-feed-2028-sweep');
      const report = readLastReport({ healStale: true });
      return res.json({ ok: true, report });
    } catch (err) {
      return res.status(200).json({ ok: false, error: err.message, report: null });
    }
  });

  app.post('/api/recruiting/uf-on3-news/discover', async (req, res) => {
    try {
      if (!requireIngestCronAuth(req, res)) return;
      const { runUfOn3NewsDiscovery } = require('./uf-on3-news-discovery');
      const force = req.body.force === true || req.query.force === 'true';
      const dryRun = req.body.dryRun === true || req.query.dryRun === 'true';
      const classYear = parseInt(req.body.classYear || req.query.classYear || '2028', 10);
      const result = await runUfOn3NewsDiscovery({ classYear, force, dryRun });
      return res.json({ ok: true, ...result });
    } catch (err) {
      console.error('uf-on3-news discovery error', err);
      return res.status(200).json({ ok: false, softFailure: true, error: err.message, cached: true });
    }
  });

  app.post('/api/futurecast/allowlist/provision-predictions', async (req, res) => {
    try {
      if (!requireIngestCronAuth(req, res)) return;
      const { runAllowlistFuturecastProvision } = require('./allowlist-futurecast-provision');
      const dryRun = req.body.dryRun === true || req.query.dryRun === 'true';
      const classYear = parseInt(req.body.classYear || req.query.classYear || '2028', 10);
      const result = await runAllowlistFuturecastProvision({ classYear, dryRun });
      return res.json(result);
    } catch (err) {
      console.error('allowlist futurecast provision error', err);
      return res.status(200).json({ ok: false, softFailure: true, error: err.message, cached: true });
    }
  });

  app.get('/api/recruiting/identity/overrides', (req, res) => {
    const pin = String(req.query.pin || req.get('X-Recruiting-Pin') || '');
    if (!verifyAdminPin(pin)) return res.status(401).json({ ok: false, error: 'Invalid admin pin' });
    try {
      const resolver = require('./contextual-identity-resolver');
      return res.json({ ok: true, ...resolver.listManualOverrides() });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/recruiting/identity/overrides', (req, res) => {
    const pin = String(req.body.pin || req.get('X-Recruiting-Pin') || '');
    if (!verifyAdminPin(pin)) return res.status(401).json({ ok: false, error: 'Invalid admin pin' });
    try {
      const resolver = require('./contextual-identity-resolver');
      const item = resolver.upsertManualOverride(req.body || {});
      return res.json({ ok: true, item });
    } catch (err) {
      return res.status(400).json({ ok: false, error: err.message });
    }
  });

  app.delete('/api/recruiting/identity/overrides/:id', (req, res) => {
    const pin = String(req.query.pin || req.body?.pin || req.get('X-Recruiting-Pin') || '');
    if (!verifyAdminPin(pin)) return res.status(401).json({ ok: false, error: 'Invalid admin pin' });
    try {
      const resolver = require('./contextual-identity-resolver');
      return res.json({ ok: true, ...resolver.deleteManualOverride(req.params.id) });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/recruiting/identity/resolve', async (req, res) => {
    const pin = String(req.body.pin || req.get('X-Recruiting-Pin') || '');
    if (!verifyAdminPin(pin)) return res.status(401).json({ ok: false, error: 'Invalid admin pin' });
    try {
      const resolver = require('./contextual-identity-resolver');
      const result = await resolver.resolveContextualIdentity({
        text: req.body.text || '',
        sourceHandle: req.body.sourceHandle || null,
        hints: req.body.hints || {}
      });
      return res.json({ ok: true, result });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/recruiting/identity/patterns', async (req, res) => {
    const pin = String(req.query.pin || req.get('X-Recruiting-Pin') || '');
    if (!verifyAdminPin(pin)) return res.status(401).json({ ok: false, error: 'Invalid admin pin' });
    try {
      const patternStore = require('./identity-patterns-store');
      const slug = req.query.slug || null;
      if (slug) {
        const entry = await patternStore.getPatternBySlug(slug);
        return res.json({ ok: true, entry, storage: patternStore.storageMode() });
      }
      const items = await patternStore.listAllPatterns();
      return res.json({ ok: true, count: items.length, items, storage: patternStore.storageMode() });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/recruiting/identity/patterns/rebuild', async (req, res) => {
    const pin = String(req.body.pin || req.get('X-Recruiting-Pin') || '');
    if (!verifyAdminPin(pin)) return res.status(401).json({ ok: false, error: 'Invalid admin pin' });
    try {
      const patternStore = require('./identity-patterns-store');
      const opsMonitor = require('./ops-monitor');
      const slug = String(req.body.slug || '').trim() || null;

      if (slug) {
        const recruitingStore = require('./recruiting-store');
        const player = await recruitingStore.getPlayerBySlug(slug);
        if (!player) return res.status(404).json({ ok: false, error: 'Player not found' });
        const started = Date.now();
        const entry = await patternStore.syncPatternsForPlayer(player);
        const durationMs = Date.now() - started;
        opsMonitor.logEvent({
          subsystem: 'cron:identity-patterns',
          status: 'success',
          message: `Identity patterns rebuilt for ${player.name}`,
          details: { slug, patternCount: entry?.patterns?.length || 0, durationMs, single: true }
        });
        return res.json({
          ok: true,
          slug,
          entry,
          patternCount: entry?.patterns?.length || 0,
          durationMs,
          updatedAt: entry?.updatedAt || null,
          storage: patternStore.storageMode()
        });
      }

      const started = Date.now();
      const result = await patternStore.rebuildAllPatterns();
      opsMonitor.logEvent({
        subsystem: 'cron:identity-patterns',
        status: 'success',
        message: `Identity patterns rebuilt (${result.count} players)`,
        details: { count: result.count, durationMs: result.durationMs || Date.now() - started }
      });
      return res.json({ ok: true, ...result, storage: patternStore.storageMode() });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/recruiting/internal-alerts', async (req, res) => {
    try {
      const pin = String(req.query.pin || req.get('X-Recruiting-Pin') || '');
      if (pin !== INGEST_CRON_SECRET && !verifyAdminPin(pin)) {
        return res.status(401).json({ ok: false, error: 'Invalid admin pin' });
      }
      const fs = require('fs');
      const path = require('path');
      const alertsPath = path.join(__dirname, '..', 'data', 'recruiting', 'internal-alerts.json');
      let doc = { version: 1, alerts: [] };
      try {
        doc = JSON.parse(fs.readFileSync(alertsPath, 'utf8'));
      } catch {
        /* empty */
      }
      const limit = Math.min(100, parseInt(req.query.limit || '50', 10) || 50);
      const unreadOnly = req.query.unread === 'true';
      let alerts = doc.alerts || [];
      if (unreadOnly) alerts = alerts.filter((a) => !a.read);
      return res.json({ ok: true, alerts: alerts.slice(0, limit), updatedAt: doc.updatedAt || null });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/recruiting/portal/sync', async (req, res) => {
    try {
      if (!requireIngestCronAuth(req, res)) return;
      const year = req.body.year ? parseInt(req.body.year, 10) : 2026;
      const result = await syncPortalFromOn3({ classYear: year, force: true });
      const portal = await store.getPortalBoard();
      return res.json({
        ok: true,
        synced: result.updated || result.count || portal.count,
        portal,
        on3Source: result.url || null
      });
    } catch (err) {
      console.error('portal sync error', err);
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/recruiting/pipeline/health', async (req, res) => {
    try {
      const monitoring = require('./recruiting-monitoring');
      const pipelineHealth = require('./pipeline-health');
      const pin = String(req.query.pin || req.get('X-Recruiting-Pin') || '');
      const isCron = req.headers['x-ingest-cron'] === INGEST_CRON_SECRET;
      if (!isCron && pin !== INGEST_CRON_SECRET && !verifyAdminPin(pin)) {
        return res.status(401).json({ ok: false, error: 'Invalid admin pin or ingest secret' });
      }
      const report = await monitoring.runHealthCheck();
      return res.json({
        ok: report.ok,
        report,
        pipeline: pipelineHealth.getHealthReport(),
        store: require('./recruiting-store').getStoreInfo()
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  mountRecruitingHubRoutes(app);
}

module.exports = { mountRecruitingRoutes, verifyAdminPin };
