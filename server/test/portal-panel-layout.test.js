'use strict';

/**
 * Portal Room lives on FutureCast. Recruiting stays the class board.
 *
 * Run: node --test server/test/portal-panel-layout.test.js
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

describe('FutureCast Portal Room layout', () => {
  it('FutureCast discovery nav has Portal Room next to Early Discovery', () => {
    const src = read('client/components/site/FutureCastSubNav.tsx');
    assert.match(src, /id: 'discovery', label: 'Early Discovery'/);
    assert.match(src, /id: 'portal', label: 'Portal Room'/);
    assert.match(src, /fc-portal-room-nav/);
  });

  it('Portal Room is its own FutureCast section, not buried under Fit', () => {
    const desktop = read('client/components/futurecast/lab/FutureCastLabPageDesktop.tsx');
    const mobile = read('client/components/futurecast/mobile/FutureCastLabPageMobile.tsx');
    assert.match(desktop, /data-testid="fc-portal-room"/);
    assert.match(desktop, /id=\{FUTURECAST_LAB_ANCHORS\.portal\} className="rh-frame"/);
    assert.match(mobile, /data-testid="fc-portal-room"/);
  });

  it('Portal Room title is needs + gap fillers, not the class list', () => {
    const src = read('client/components/vault/recruiting/RecruitingPortalSection.tsx');
    assert.match(src, /Portal Room/);
    assert.match(src, /Must buy/);
    assert.match(src, /Hold the room/);
    assert.match(src, /GatorVault call/);
    assert.doesNotMatch(src, /PFF scan/);
    assert.doesNotMatch(src, /portal-room-steps/);
    assert.doesNotMatch(src, /No verified gap-fillers/);
    assert.doesNotMatch(src, /High-school remaining targets/);
    assert.doesNotMatch(src, /GatorVault call\$\{/);
    assert.doesNotMatch(src, /55 GatorVault/);
    assert.doesNotMatch(src, /RecruitingPanelHeader/);
    assert.doesNotMatch(src, /EliteCommitBoard/);
    assert.doesNotMatch(src, /RemainingTargetsStrip/);
    assert.doesNotMatch(src, /portal-class-list/);
  });

  it('Portal Room uses FutureCast orange/navy, not a gold scan dump', () => {
    const css = read('client/lib/vault-recruiting-hub.css');
    assert.match(css, /--gv-orange/);
    assert.match(css, /--gv-blue/);
    assert.doesNotMatch(css, /#fde68a/);
    assert.doesNotMatch(css, /250, 204, 21/);
    assert.doesNotMatch(css, /#93c5fd/);
  });

  it('Portal Room cards match FutureCast chase cards and do not bleed', () => {
    const css = read('client/lib/vault-recruiting-hub.css');
    const mobile = read('client/lib/mobile-native-framework.css');
    assert.match(css, /#e8ecf8/);
    assert.match(css, /linear-gradient\(120deg, #e8ecf8 0%, #ffffff 38%, #ffffff 100%\)/);
    assert.doesNotMatch(css, /rgba\(0, 33, 165, 0\.04\), #fff 42%/);
    assert.doesNotMatch(css, /rgba\(250, 70, 22, 0\.1\), #fff 46%/);
    assert.match(css, /overflow-wrap: anywhere/);
    assert.match(css, /minmax\(0, 1fr\)/);
    assert.match(mobile, /\.gv-rh-portal-room,/);
    assert.match(mobile, /\.gv-rh-portal-room__call,/);
  });

  it('Portal Room first-paints nameless rooms and polls live like GNL', () => {
    const src = read('client/components/vault/recruiting/RecruitingPortalSection.tsx');
    const api = read('client/lib/recruiting-api.ts');
    const prep = read('client/lib/portal-prep.ts');
    const swr = read('client/lib/stale-while-revalidate.ts');
    const seed = JSON.parse(read('client/lib/portal-prep-seed.json'));
    const lastGood = JSON.parse(read('client/lib/portal-scan-last-good.json'));
    assert.match(src, /namelessPortalPrep\(PORTAL_PREP_SEED\)/);
    assert.match(src, /setPrep\(data\.prep\)/);
    assert.match(src, /PORTAL_ROOM_REFRESH_MS = 20_000/);
    assert.match(src, /pageshow/);
    assert.match(src, /visibilitychange/);
    assert.match(src, /Loading live GatorVault calls/);
    assert.match(src, /portal-loading/);
    assert.match(src, /CallSkeleton/);
    assert.match(src, /from=portal/);
    assert.match(src, /navigateVaultHref/);
    assert.match(src, /type="button"/);
    assert.match(src, /portal-call-open/);
    assert.match(src, /gv-rh-portal-room__call-link/);
    assert.doesNotMatch(src, /PlayerNavLink/);
    assert.doesNotMatch(src, /chip\.slug \? \(/);
    assert.match(api, /\/api\/recruiting\/portal-prep/);
    assert.doesNotMatch(src, /practice bodies/);
    assert.doesNotMatch(src, /NIL decides/);
    assert.doesNotMatch(src, /overlayPortalScanLastGood/);
    assert.doesNotMatch(src, /fallbackPortalPrep/);
    assert.doesNotMatch(src, /writePortalLastLive/);
    assert.match(prep, /Live `\/api\/recruiting\/portal` owns the names/);
    const fan = read('server/lib/portal-fan-prep.js');
    assert.doesNotMatch(fan, /budget holds/);
    assert.doesNotMatch(fan, /a count/);
    assert.doesNotMatch(fan, /10–12 slot on a body/);
    assert.match(swr, /\/api\/recruiting\/portal/);
    const signed = (seed.prep.rooms || []).flatMap((room) => room.alreadySigned || []);
    assert.ok(signed.some((row) => row.name === 'Elijah Hutcheson'));
    assert.ok((lastGood.rooms.OT || []).length >= 3);
    assert.ok((lastGood.rooms.OT || []).some((row) => row.name === 'Matt Hofer'));
    assert.ok((lastGood.rooms.S || []).length >= 3);
    assert.ok((lastGood.rooms.QB || []).length >= 3);
  });

  it('Portal Room tab owns the FutureCast lab instead of sitting under Chase', () => {
    const desktop = read('client/components/futurecast/lab/FutureCastLabPageDesktop.tsx');
    const mobile = read('client/components/futurecast/mobile/FutureCastLabPageMobile.tsx');
    const page = read('client/app/vault/futurecast/portal/page.tsx');
    const hash = read('client/components/futurecast/lab/useFutureCastLabHash.ts');
    const home = read('client/components/futurecast/FutureCastEliteHomepage.tsx');
    assert.match(desktop, /portalFocus/);
    assert.match(desktop, /fc-lab-cc-page--portal/);
    assert.match(mobile, /portalFocus/);
    assert.match(page, /PortalList/);
    assert.match(hash, /Always start empty/);
    assert.match(home, /portalFocus/);
    assert.match(home, /PortalList/);
  });

  it('recruiting panel tabs no longer include Portal', () => {
    const src = read('client/lib/recruiting-hub-tabs.ts');
    assert.match(src, /RECRUITING_PANEL_TAB_ITEMS/);
    assert.doesNotMatch(src, /id: 'portal'/);
    const panelView = read('client/components/recruiting-hub/RecruitingHubPanelView.tsx');
    assert.match(panelView, /tabs=\{RECRUITING_PANEL_TAB_ITEMS\}/);
  });

  it('hides the class hero while a panel tab is open', () => {
    const css = read('client/lib/vault-recruiting-hub.css');
    assert.match(css, /rh-cc-page:has\(\[data-testid="rh-panel-view"\]\)/);
    assert.match(css, /\.rh-hero-strip/);
  });

  it('does not nest Scouting Department page titles inside the recruiting tab', () => {
    const src = read('client/components/recruiting-hub/RecruitingHubTabPanels.tsx');
    assert.doesNotMatch(src, /ScoutingDepartmentPage/);
    assert.match(src, /title="Scouting"/);
    assert.match(src, /title="Who's Moving"/);
    assert.match(src, /title="Priority Targets"/);
    assert.match(src, /Portal Room is on FutureCast/);
  });

  it('portal call profiles keep the HS Vault Scouting shell without fake tape', () => {
    const scouting = read('client/components/futurecast/player/VaultScoutingSection.tsx');
    const college = read('client/components/futurecast/player/CollegeTab.tsx');
    const builder = read('server/lib/portal-call-profiles.js');
    assert.match(scouting, /tape sit pending/);
    assert.match(scouting, /Comp after GatorVault film sit/);
    assert.match(scouting, /The call/);
    assert.match(college, /Tape not verified/);
    assert.match(builder, /buildPortalCallVaultScouting/);
    assert.match(builder, /tapeVerified: false/);
    assert.doesNotMatch(builder, /comparison: .*Lloyd|Pacheco/);
  });

  it('iOS catch-all maps Portal ?from=portal onto the FutureCast player shell', () => {
    const href = '/vault/futurecast/player/aidan-chiles/?from=portal';
    const re = /^(\/vault\/futurecast\/player)(?:\/[^/]+)?$/;
    assert.equal(
      re.test(href.replace(/\/$/, '')),
      false,
      'matching the raw href including ?from=portal used to hide the shell'
    );
    const path = new URL(href, 'https://gatorvaultinsider.com').pathname.replace(/\/$/, '') || '/';
    const match = path.match(re);
    assert.ok(match?.[1]);
    assert.equal(`${match[1]}/`, '/vault/futurecast/player/');
    assert.match(read('client/lib/native-spa-nav.ts'), /hrefPathname/);
    assert.match(read('client/lib/native-boot-script.ts'), /function pathOnly/);
    assert.match(read('client/lib/vault-route-map.ts'), /vault\/futurecast\/player\/index.html/);
  });
});
