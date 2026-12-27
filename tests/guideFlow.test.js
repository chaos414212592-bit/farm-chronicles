import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInitialState } from '../src/data/initialState.js';
import { getSolarTerm } from '../src/data/solarTerms.js';
import { findNearestValidSpot } from '../src/engine/gridSystem.js';
import {
  getGuideStep,
  placeBuilding,
  plantCrop,
  getGrainForecast,
  getPopulationSummary
} from '../src/engine/simulation.js';
import { deliverOrder, getOrderProgress } from '../src/engine/orders.js';
import {
  renderTopHudHtml,
  renderSubHudHtml,
  resolveInitialGuideCollapsed,
  computeTopSafeBounds
} from '../src/ui/hudViews.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function makeMainlineCleanState() {
  const s = createInitialState();
  s.orderBoard.completedCount = 1;
  s.stories.pending = [];
  s.guideSeen = { p1Workshop: true, p1Auto: true };
  return s;
}

test('getGuideStep preserves full backward-compatible classic 6-step (+ victory step 7) mainline', () => {
  // Fresh start (opening beat): Step 1 (build 3rd field), no actionDrawer
  const s = createInitialState();
  const g0 = getGuideStep(s);
  assert.equal(g0.step, 1);
  assert.match(g0.title, /步骤 1\/6/);
  assert.equal(g0.focusTileId, 'A1');
  assert.equal(g0.actionDrawer, undefined);

  // Clean mainline walkthrough 1 -> 7
  const m = makeMainlineCleanState();
  m.grain = 1200;
  m.workpoints = 900;

  // Step 1 (preview 3rd field)
  const fSpot = findNearestValidSpot(m, 'field', -20, 0, 0);
  const fRes = placeBuilding(m, 'field', fSpot.gx, fSpot.gz, 0);
  assert.equal(fRes.ok, true);
  const g1p = getGuideStep(m);
  assert.equal(g1p.step, 1);
  assert.match(g1p.title, /派工落成新熟田/);
  assert.equal(g1p.focusTileId, fRes.tile.id);
  assert.equal(g1p.actionDrawer, undefined);

  // Step 2 (3 unlocked fields, B2 still fallow)
  fRes.tile.fog = 'unlocked';
  const g2 = getGuideStep(m);
  assert.equal(g2.step, 2);
  assert.match(g2.title, /步骤 2\/6/);
  assert.equal(g2.focusTileId, 'B2');
  assert.equal(g2.actionDrawer, undefined);

  // Step 3 (all fields sown, no livestock yet)
  assert.equal(plantCrop(m, 'B2', 'soybean').ok, true);
  assert.equal(plantCrop(m, fRes.tile.id, 'wheat').ok, true);
  const g3 = getGuideStep(m);
  assert.equal(g3.step, 3);
  assert.match(g3.title, /步骤 3\/6/);
  assert.equal(g3.focusTileId, 'B1');
  assert.equal(g3.actionDrawer, undefined);

  // Step 4 (livestock built, C2 canal still preview)
  const lSpot = findNearestValidSpot(m, 'livestock', -18, 8, 0);
  assert.equal(placeBuilding(m, 'livestock', lSpot.gx, lSpot.gz, 0).ok, true);
  const g4 = getGuideStep(m);
  assert.equal(g4.step, 4);
  assert.match(g4.title, /步骤 4\/6/);
  assert.equal(g4.focusTileId, 'C2');

  // Step 5 (canal unlocked, no research station yet -> then preview research)
  const c2 = m.tiles.find((t) => t.id === 'C2');
  c2.fog = 'unlocked';
  const g5 = getGuideStep(m);
  assert.equal(g5.step, 5);
  assert.match(g5.title, /营造赤脚农技站/);

  const rSpot = findNearestValidSpot(m, 'research', -16, -8, 0);
  const rRes = placeBuilding(m, 'research', rSpot.gx, rSpot.gz, 0);
  assert.equal(rRes.ok, true);
  const g5p = getGuideStep(m);
  assert.equal(g5p.step, 5);
  assert.match(g5p.title, /完工赤脚农技站/);
  assert.equal(g5p.focusTileId, rRes.tile.id);

  // Step 6 (research unlocked, victory not yet achieved)
  rRes.tile.fog = 'unlocked';
  const g6 = getGuideStep(m);
  assert.equal(g6.step, 6);
  assert.match(g6.title, /步骤 6\/6/);
  assert.equal(g6.focusTileId, rRes.tile.id);

  // Step 7 (victory achieved)
  m.victoryAchieved = true;
  const g7 = getGuideStep(m);
  assert.equal(g7.step, 7);
  assert.match(g7.title, /圆满达成/);
  assert.equal(g7.actionDrawer, undefined);
});

test('getGuideStep naturally surfaces first deliverable commune order and clears once delivered', () => {
  const s = createInitialState();
  // On Day 1 before any farm action, stays on classic Step 1
  assert.equal(getGuideStep(s).actionDrawer, undefined);

  // Once player sows B2 (engaged with core farm loop) and has deliverable order with completedCount === 0
  assert.equal(plantCrop(s, 'B2', 'soybean').ok, true);
  const deliverable = s.orderBoard.orders.find((o) => getOrderProgress(s, o).deliverable);
  assert.ok(deliverable, 'expected at least one deliverable starter order');
  assert.equal(s.orderBoard.completedCount, 0);

  const gOrders = getGuideStep(s);
  assert.equal(gOrders.actionDrawer, 'orders');
  assert.equal(gOrders.highlightBtnId, 'btn-orders');
  assert.match(gOrders.title, /任务单/);

  // Deliver that first order -> completedCount becomes 1 -> orders guide clears
  const dRes = deliverOrder(s, deliverable.id);
  assert.equal(dRes.ok, true);
  assert.equal(s.orderBoard.completedCount, 1);

  const gAfter = getGuideStep(s);
  assert.notEqual(gAfter.actionDrawer, 'orders');
});

test('getGuideStep surfaces P1 workshop/automation guide when eligible and clears once built or seen', () => {
  // 1) Workshop eligible: no workshop built yet, bamboo_shop unlocked & affordable
  const s = createInitialState();
  s.orderBoard.completedCount = 1;
  s.grain = 200;
  s.workpoints = 40; // >= bamboo_shop costWorkpoints (35), < captain (80)

  const gShop = getGuideStep(s);
  assert.equal(gShop.actionDrawer, 'p1');
  assert.equal(gShop.highlightBtnId, 'btn-p1');
  assert.equal(gShop.actionTab, 'processing');
  assert.match(gShop.title, /竹编社/);

  // Building bamboo_shop clears the workshop contextual guide and returns to mainline
  const bSpot = findNearestValidSpot(s, 'bamboo_shop', -18, 0, 0);
  assert.equal(placeBuilding(s, 'bamboo_shop', bSpot.gx, bSpot.gz, 0).ok, true);
  const gAfterShop = getGuideStep(s);
  assert.equal(gAfterShop.actionDrawer, undefined);
  assert.equal(gAfterShop.step, 1);

  // 2) Automation role unlockable: workpoints >= 80 unlocks captain
  s.workpoints = 90;
  const gAuto = getGuideStep(s);
  assert.equal(gAuto.actionDrawer, 'p1');
  assert.equal(gAuto.highlightBtnId, 'btn-p1');
  assert.equal(gAuto.actionTab, 'automation');
  assert.match(gAuto.title, /生产队长/);

  // Visiting/acknowledging p1Auto returns cleanly to mainline
  s.guideSeen = { p1Auto: true };
  assert.equal(getGuideStep(s).actionDrawer, undefined);
});

test('getGuideStep surfaces P2 guide for pending villager stories or claimable almanac rewards', () => {
  // 1) Pending villager story
  const s1 = makeMainlineCleanState();
  s1.stories.pending.push({
    instanceId: 'st_test_1',
    templateId: 'dazhu_plough',
    title: '陈大柱夜修铁犁',
    villagerName: '陈大柱',
    choices: []
  });
  const gStory = getGuideStep(s1);
  assert.equal(gStory.actionDrawer, 'p2');
  assert.equal(gStory.highlightBtnId, 'btn-p2');
  assert.equal(gStory.actionTab, 'stories');
  assert.match(gStory.title, /故事/);

  // Clearing pending story restores mainline
  s1.stories.pending = [];
  assert.equal(getGuideStep(s1).actionDrawer, undefined);

  // 2) Claimable solar festival / almanac reward
  const s2 = makeMainlineCleanState();
  s2.almanac.collectedIds = [0, 1, 2, 3, 4, 5]; // Full spring 6-term season collection claimable
  s2.almanac.claimedSeasons = [];
  const gAlm = getGuideStep(s2);
  assert.equal(gAlm.actionDrawer, 'p2');
  assert.equal(gAlm.highlightBtnId, 'btn-p2');
  assert.equal(gAlm.actionTab, 'almanac');
  assert.match(gAlm.title, /节气农谚/);
});

test('renderSubHudHtml renders direct drawer CTA for contextual guides and locate button for mainline, and renderTopHudHtml applies .guide-pulse', () => {
  const s = createInitialState();
  const term = getSolarTerm(s.termIndex);

  // Mainline guide -> locate button
  const mainGuide = getGuideStep(s);
  const subMainHtml = renderSubHudHtml({
    state: s,
    inMode: 'outdoor',
    inTile: null,
    guide: mainGuide,
    guideCollapsed: false,
    tiredCount: 0
  });
  assert.match(subMainHtml, /data-action="focus-tile"/);
  assert.match(subMainHtml, /<span>定位<\/span>/);
  assert.doesNotMatch(subMainHtml, /data-action="drawer"/);

  // Contextual orders guide -> direct drawer button + top HUD btn-orders.guide-pulse only
  plantCrop(s, 'B2', 'soybean');
  const ctxGuide = getGuideStep(s);
  assert.equal(ctxGuide.actionDrawer, 'orders');

  const subCtxHtml = renderSubHudHtml({
    state: s,
    inMode: 'outdoor',
    inTile: null,
    guide: ctxGuide,
    guideCollapsed: false,
    tiredCount: 1
  });
  assert.match(subCtxHtml, /data-action="drawer"\s+data-drawer="orders"/);
  assert.match(subCtxHtml, /<span>查看<\/span>/);
  assert.match(subCtxHtml, /guide-chip expanded is-context ctx-orders/);
  assert.match(subCtxHtml, /id="btn-rest-tired"/);

  const topHtml = renderTopHudHtml({
    state: s,
    term,
    inMode: 'outdoor',
    inTile: null,
    mobile: false,
    idleCount: 7,
    msDone: 0,
    forecast: getGrainForecast(s),
    popSummary: getPopulationSummary(s),
    muted: false,
    grainDanger: false,
    weatherClass: '',
    resBump: {},
    highlightBtnId: ctxGuide.highlightBtnId
  });
  assert.match(topHtml, /id="btn-orders"[^>]*class="[^"]*\bguide-pulse\b[^"]*"/);
  assert.doesNotMatch(topHtml, /id="btn-p1"[^>]*class="[^"]*\bguide-pulse\b[^"]*"/);
  assert.doesNotMatch(topHtml, /id="btn-p2"[^>]*class="[^"]*\bguide-pulse\b[^"]*"/);
  assert.doesNotMatch(topHtml, /modal-backdrop/);
});

test('resolveInitialGuideCollapsed expands on mobile first-run novice, remembers user toggle, and collapses for veterans', () => {
  const fresh = createInitialState(); // generation === 1, totalTermsElapsed === 0

  // Mobile first-run novice -> expanded (false)
  assert.equal(resolveInitialGuideCollapsed(fresh, { mobile: true, storedPref: null }), false);

  // Still novice at term 1 (< 2) -> expanded (false)
  fresh.totalTermsElapsed = 1;
  assert.equal(resolveInitialGuideCollapsed(fresh, { mobile: true, storedPref: null }), false);

  // User manually collapsed -> remembered even on first run (true)
  assert.equal(resolveInitialGuideCollapsed(fresh, { mobile: true, storedPref: '1' }), true);

  // Past term 2 on mobile -> collapsed (true)
  fresh.totalTermsElapsed = 2;
  assert.equal(resolveInitialGuideCollapsed(fresh, { mobile: true, storedPref: null }), true);

  // Multi-era veteran (generation >= 2) on mobile -> collapsed even at term 0 (true)
  const veteran = createInitialState();
  veteran.legacy.generation = 2;
  veteran.totalTermsElapsed = 0;
  assert.equal(resolveInitialGuideCollapsed(veteran, { mobile: true, storedPref: null }), true);

  // Desktop default -> expanded (false), respects storedPref === '1'
  assert.equal(resolveInitialGuideCollapsed(veteran, { mobile: false, storedPref: null }), false);
  assert.equal(resolveInitialGuideCollapsed(veteran, { mobile: false, storedPref: '1' }), true);
});

test('computeTopSafeBounds accounts for .hud-sub-stack and .tired-chip so mobile 3D labels stay strictly below fatigue capsule', () => {
  // Simulate 390x844 portrait where top bar ends at 114px, guide chip ends at 162px, tired-chip ends at 206px
  const bounds = computeTopSafeBounds({
    topAreaBottom: 162,
    subStackBottom: 206,
    tiredChipBottom: 206,
    mobile: true,
    landscapeShort: false
  });
  assert.equal(bounds.chromeBottom, 206);
  // .world-tag shifts upward by ~34px (translateY(-100% - 6px)); topSafeY must keep top edge > 206px
  assert.ok(bounds.topSafeY >= 206 + 34, `Expected mobile topSafeY >= 240, got ${bounds.topSafeY}`);

  // Guardrails in app.js & hud.css
  const appJs = fs.readFileSync(path.join(REPO_ROOT, 'src/ui/app.js'), 'utf8');
  const hudCss = fs.readFileSync(path.join(REPO_ROOT, 'src/styles/hud.css'), 'utf8');

  assert.match(appJs, /document\.querySelector\('\.hud-sub-stack'\)/);
  assert.match(appJs, /document\.querySelector\('\.tired-chip'\)/);
  assert.match(appJs, /computeTopSafeBounds\(/);
  assert.match(appJs, /writeGuideCollapsedPref\(guideCollapsed\)/);
  assert.match(hudCss, /\.guide-pulse\s*\{/);
  assert.match(hudCss, /@keyframes\s+hud-guide-pulse\s*\{/);
});
