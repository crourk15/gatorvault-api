const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

describe('Closing Class surface gates', () => {
  it('heat index and battles list only include hunt-list rows', () => {
    const hub = require('../../lib/recruiting-hub-data');
    const players = [
      {
        slug: 'jalen-brewster',
        name: 'Jalen Brewster',
        classYear: 2027,
        isCommit: false,
        ufScore: 74,
        tier: 'HIGH',
        competitors: [{ school: 'Georgia', score: 55 }],
      },
      {
        slug: 'seth-williams',
        name: 'Seth Williams',
        classYear: 2027,
        isCommit: false,
        ufScore: 96,
        tier: 'TOP',
        competitors: [{ school: 'Georgia', score: 40 }],
      },
      {
        slug: 'xay-mincey',
        name: 'Xay Mincey',
        classYear: 2027,
        isCommit: false,
        ufScore: null,
        tier: 'HIGH',
      },
    ];
    const heat = hub.buildHeatIndexRows(players).map((r) => r.id || r.name);
    const battles = hub
      .buildBattlesListRows(players.map((p) => ({ ...p, notes: 'beat note' })))
      .map((r) => r.id || r.name);
    assert.ok(heat.includes('jalen-brewster'));
    assert.ok(!heat.includes('seth-williams'));
    assert.ok(!heat.includes('xay-mincey'));
    assert.ok(battles.includes('jalen-brewster'));
    assert.ok(!battles.includes('seth-williams'));
  });

  it('footprint pins only commits + hunt-list targets', () => {
    const hub = require('../../lib/recruiting-hub-data');
    const players = [
      {
        slug: 'davin-davidson',
        name: 'Davin Davidson',
        classYear: 2027,
        isCommit: true,
        isCommittedToUF: true,
        position: 'QB',
        state: 'FL',
        geo: { hometownState: 'FL', pinLat: 27.7, pinLng: -81.6 },
      },
      {
        slug: 'jalen-brewster',
        name: 'Jalen Brewster',
        classYear: 2027,
        isCommit: false,
        isTarget: true,
        position: 'DL',
        state: 'TX',
        ufScore: 74,
        geo: { hometownState: 'TX', pinLat: 33.1, pinLng: -97.0 },
      },
      {
        slug: 'xay-mincey',
        name: 'Xay Mincey',
        classYear: 2027,
        isCommit: false,
        isTarget: true,
        position: 'ATH',
        state: 'FL',
        geo: { hometownState: 'FL', pinLat: 27.7, pinLng: -81.6 },
      },
    ];
    const fp = hub.buildFootprintPayload(players, [], {});
    const ids = fp.pins.map((p) => p.id);
    assert.ok(ids.includes('davin-davidson'));
    assert.ok(ids.includes('jalen-brewster'));
    assert.ok(!ids.includes('xay-mincey'));
    assert.ok(!ids.includes('tranard-roberts'));
    const fl = fp.states.find((s) => s.state === 'FL');
    assert.equal(fl.commits, 1);
    const tx = fp.states.find((s) => s.state === 'TX');
    assert.equal(tx.targets, 1);
  });

  it('footprint still counts HS signees when fromSchool is the high school', () => {
    const hub = require('../../lib/recruiting-hub-data');
    const players = [
      {
        slug: 'armani-strong',
        name: 'Armani Strong',
        classYear: 2028,
        category: 'recruit',
        isCommit: true,
        isCommittedToUF: true,
        // Prod often stores HS here — must NOT be treated as a portal arrival.
        fromSchool: 'Chaminade-Madonna Prep',
        school: 'Chaminade-Madonna Prep',
        position: 'WR',
        state: 'FL',
        geo: { hometownState: 'FL', pinLat: 26.1, pinLng: -80.1 },
      },
      {
        slug: 'evan-pryor',
        name: 'Evan Pryor',
        classYear: 2026,
        category: 'portal',
        isPortal: true,
        isCommit: true,
        isCommittedToUF: true,
        fromSchool: 'Ohio State',
        position: 'RB',
        state: 'OH',
        geo: { hometownState: 'OH', pinLat: 40.0, pinLng: -83.0 },
      },
    ];
    const fp = hub.buildFootprintPayload(players, [], {});
    const armani = fp.pins.find((p) => p.id === 'armani-strong');
    assert.ok(armani, 'HS signee must pin as commit');
    assert.equal(armani.pinType, 'commit');
    const fl = fp.states.find((s) => s.state === 'FL');
    assert.equal(fl.commits, 1, 'HS fromSchool must not zero Footprint commits');
    const oh = fp.states.find((s) => s.state === 'OH');
    assert.ok(!oh || oh.commits === 0, 'true portal must not inflate HS footprint commit tallies');
  });

  it('position rooms group OL and keep EDGE separate from DL', async () => {
    const elite = require('../../lib/recruiting-hub-elite');
    const rooms = await elite.buildHubPositions(2027);
    const byId = Object.fromEntries(rooms.map((r) => [r.id, r]));

    for (const id of ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'EDGE', 'LB', 'CB', 'S']) {
      assert.ok(byId[id], `${id} room must always be present`);
    }
    assert.ok(!byId.OT, 'OT must not be a standalone room');
    assert.ok(!byId.IOL, 'IOL must not be a standalone room');

    // Local seed: Hutcheson + Fisher OT, Hiller/Miller IOL = OL 4; Wheeler EDGE.
    assert.equal(byId.OL.commits, 4);
    assert.match(String(byId.OL.note || ''), /2 OT · 2 IOL/);
    assert.equal(byId.EDGE.commits, 1);
    assert.ok(byId.DL.commits >= 2);
  });

  it('getBoard(2027) stays hunt-list only even with polluted admin disk', async () => {
    const path = require('path');
    const fs = require('fs');
    const os = require('os');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gv-board-lock-'));
    const allowPath = path.join(tmp, 'admin-allowlist.json');
    fs.writeFileSync(
      allowPath,
      JSON.stringify({
        version: 1,
        slugs2027: ['xay-mincey', 'eric-mcfarland', 'seth-williams'],
        slugs2028: [],
        names: {},
      })
    );
    const prev = process.env.GV_ADMIN_ALLOWLIST_PATH;
    process.env.GV_ADMIN_ALLOWLIST_PATH = allowPath;
    delete require.cache[require.resolve('../../lib/admin-allowlist-store')];
    delete require.cache[require.resolve('../../lib/recruiting-target-allowlist')];
    delete require.cache[require.resolve('../../lib/recruiting-store')];
    const store = require('../../lib/recruiting-store');
    const board = await store.getBoard(2027);
    const slugs = (board.targets || []).map((p) => p.slug).sort();
    assert.equal(slugs.includes('tranard-roberts'), false);
    assert.ok(!slugs.includes('xay-mincey'));
    assert.ok(!slugs.includes('eric-mcfarland'));
    assert.ok(!slugs.includes('seth-williams'));
    if (prev == null) delete process.env.GV_ADMIN_ALLOWLIST_PATH;
    else process.env.GV_ADMIN_ALLOWLIST_PATH = prev;
    delete require.cache[require.resolve('../../lib/admin-allowlist-store')];
    delete require.cache[require.resolve('../../lib/recruiting-target-allowlist')];
    delete require.cache[require.resolve('../../lib/recruiting-store')];
    fs.rmSync(tmp, { recursive: true, force: true });
  });
});
