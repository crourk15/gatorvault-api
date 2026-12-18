const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

describe('Allowlist continuous intel sweep', () => {
  it('exports sweep + coverage helpers', () => {
    const mod = require('../../lib/allowlist-intel-sweep');
    assert.equal(typeof mod.runAllowlistIntelSweep, 'function');
    assert.equal(typeof mod.measureAllowlistIntelCoverage, 'function');
  });

  it('is wired into recruiting-light cron + ops jobs + API route', () => {
    const cron = fs.readFileSync(
      path.join(__dirname, '..', '..', 'scripts', 'render-recruiting-light-cron.js'),
      'utf8'
    );
    assert.match(cron, /allowlist-intel\/sweep/);
    assert.match(cron, /missingWithVisits/);
    const allowlistAt = cron.indexOf("name: 'allowlist-intel'");
    const portalAt = cron.indexOf("name: 'portal-targets'");
    assert.ok(allowlistAt >= 0 && portalAt > allowlistAt, 'allowlist-intel must run before portal-targets');
    const ops = fs.readFileSync(path.join(__dirname, '..', '..', 'lib', 'ops-jobs.js'), 'utf8');
    assert.match(ops, /allowlist-intel-sweep/);
    const routes = fs.readFileSync(
      path.join(__dirname, '..', '..', 'lib', 'recruiting-routes.js'),
      'utf8'
    );
    assert.match(routes, /allowlist-intel\/sweep/);
    assert.match(routes, /allowlist-intel\/coverage/);
  });

  it('has a dedicated hourly cron so portal/On3 cannot starve Chase intel', () => {
    const cron = fs.readFileSync(
      path.join(__dirname, '..', '..', 'scripts', 'render-allowlist-intel-cron.js'),
      'utf8'
    );
    assert.match(cron, /allowlist-intel\/sweep/);
    const yaml = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'render.yaml'), 'utf8');
    assert.match(yaml, /gatorvault-api-allowlist-intel/);
    assert.match(yaml, /render-allowlist-intel-cron\.js/);
  });

  it('persists intel + visit/offer logs on the durable recruiting dir', () => {
    const intel = fs.readFileSync(
      path.join(__dirname, '..', '..', 'lib', 'recruiting-intel-store.js'),
      'utf8'
    );
    const visits = fs.readFileSync(
      path.join(__dirname, '..', '..', 'lib', 'recruiting-visit-log-store.js'),
      'utf8'
    );
    const offers = fs.readFileSync(
      path.join(__dirname, '..', '..', 'lib', 'recruiting-offer-log-store.js'),
      'utf8'
    );
    assert.match(intel, /resolveRecruitingJsonDir/);
    assert.match(visits, /resolveRecruitingJsonDir/);
    assert.match(offers, /resolveRecruitingJsonDir/);
  });

  it('pulses thin/missing names before visit/offer materialization', () => {
    const src = fs.readFileSync(
      path.join(__dirname, '..', '..', 'lib', 'allowlist-intel-sweep.js'),
      'utf8'
    );
    const pulseAt = src.indexOf('allowlist_sweep_board_pulse_');
    const visitWriteAt = src.indexOf('function writeVisitIntel');
    assert.ok(pulseAt > 0 && visitWriteAt > pulseAt, 'board pulse must run before writeVisitIntel');
    assert.match(src, /loadPlayersLocalSync/);
    assert.doesNotMatch(src, /store\.getAllPlayers\(/);
  });

  it('canonicalizes On3 hyphen aliases so Wessel intel counts', () => {
    const { canonicalTargetSlug } = require('../../lib/recruiting-target-allowlist');
    assert.equal(canonicalTargetSlug('j-c-wessel'), 'jc-wessel');
    const { measureAllowlistIntelCoverage } = require('../../lib/allowlist-intel-sweep');
    const cov = measureAllowlistIntelCoverage(2028, { days: 180 });
    assert.equal(cov.missing.includes('jc-wessel'), false, 'Wessel beat rows must count under jc-wessel');
    assert.ok(Array.isArray(cov.missingWithVisits));
  });

  it('dry-run sweep reports targets without requiring network', async () => {
    const { runAllowlistIntelSweep } = require('../../lib/allowlist-intel-sweep');
    const result = await runAllowlistIntelSweep({ classYear: 2028, dryRun: true, maxCreates: 20 });
    assert.equal(result.ok, true);
    assert.ok(result.targetCount >= 20);
    assert.ok(result.coverage && typeof result.coverage.coveragePct === 'number');
  });

  it('chase scores intel family breadth, not only raw volume', () => {
    const { intelSourceFamily } = require('../../lib/uf-chase-score');
    assert.equal(intelSourceFamily('auto:allowlist-intel-sweep', 'visit'), 'visit');
    assert.equal(intelSourceFamily('auto:allowlist-intel-sweep', 'offer'), 'offer');
    assert.equal(intelSourceFamily('auto:beat-writer', 'beat'), 'beat');
  });
});
