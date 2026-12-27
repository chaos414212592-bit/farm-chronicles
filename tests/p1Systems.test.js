import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { BUILDING_CATALOG, BUILDABLE_IDS } from '../src/data/buildingCatalog.js';
import { createInitialState } from '../src/data/initialState.js';
import {
  GOOD_IDS,
  PROCESSED_GOODS,
  PROCESSING_RECIPES,
  PROCESSING_CHAIN_LOOPS
} from '../src/data/processing.js';
import {
  ensureProcessingState,
  getGrainSafetyReserve,
  tickProcessingDay,
  sellProcessedGood,
  convertFlourToGrain,
  getBasketHarvestBonus,
  consumeBasketOnHarvest,
  toggleWorkshopAuto,
  getProcessingSummary
} from '../src/engine/processing.js';
import {
  AUTOMATION_ROLES,
  ensureAutomationState,
  unlockAutomationRole,
  assignAutomationOfficer,
  toggleAutomationOption,
  runAutomationOnTermAdvance,
  getAutomationSummary,
  getScorerDividendRate,
  getKeeperSpoilGuardBonus
} from '../src/engine/automation.js';
import {
  QUARTER_END_TERMS,
  ensureVillageScoreState,
  evaluateVillageScore,
  onVillageScoreTermAdvance,
  getDormCanteenRestBonus,
  getCanalPaddyYieldBonus,
  getVillageMigrationBonus,
  getVillageScoreSummary
} from '../src/engine/villageScore.js';
import { placeBuilding, assignVillager } from '../src/engine/simulation.js';
import { isBlueprintUnlocked, findNearestValidSpot } from '../src/engine/gridSystem.js';
import { deliverOrder, getOrderProgress } from '../src/engine/orders.js';
import {
  getP1HudKey,
  getP1PanelKey,
  renderP1HudButtonHtml,
  renderP1DrawerHtml,
  handleP1Action
} from '../src/ui/p1Views.js';
import { buildGhostGroup, buildNodeGroup } from '../src/world3d/BuildingModels.js';

function addUnlockedTile(state, { id, type, kind, gx = 0, gz = 0, worldX = 0, worldZ = 0, extra = {} }) {
  const cat = BUILDING_CATALOG[type || kind] || {};
  const tile = {
    id,
    type: type || kind,
    kind: kind || cat.kind || type,
    name: cat.name || id,
    fog: 'unlocked',
    gx,
    gz,
    w: cat.w || 3,
    d: cat.d || 3,
    rotStep: 0,
    worldX,
    worldZ,
    rotY: 0,
    maxWorkers: cat.maxWorkers ?? 2,
    level: 1,
    ...extra
  };
  state.tiles.push(tile);
  return tile;
}

test('4 new P1 buildings exist in BUILDING_CATALOG & BUILDABLE_IDS with valid rules and progressive unlocks', () => {
  const ids = ['mill', 'oil_press', 'bamboo_shop', 'canteen'];
  for (const id of ids) {
    const item = BUILDING_CATALOG[id];
    assert.ok(item, `BUILDING_CATALOG.${id} should exist`);
    assert.ok(BUILDABLE_IDS.includes(id), `BUILDABLE_IDS should include ${id}`);
    assert.equal(item.id, id);
    assert.equal(item.kind, id);
    assert.ok(item.w >= 2 && item.d >= 2);
    assert.ok(item.maxCount >= 1);
    assert.equal(item.placementRule, 'flat');
  }

  const s = createInitialState();
  s.grain = 600;
  s.workpoints = 300;

  // Initial state has 2 unlocked fields: bamboo_shop is immediately unlocked; mill/canteen need 3 fields; oil_press needs 4
  assert.equal(isBlueprintUnlocked(s, 'bamboo_shop').unlocked, true);
  assert.equal(isBlueprintUnlocked(s, 'mill').unlocked, false);
  assert.equal(isBlueprintUnlocked(s, 'canteen').unlocked, false);
  assert.equal(isBlueprintUnlocked(s, 'oil_press').unlocked, false);

  // Place bamboo_shop (instant build)
  const spot1 = findNearestValidSpot(s, 'bamboo_shop', -16, 4, 0);
  assert.equal(spot1.ok, true);
  const placedBamboo = placeBuilding(s, 'bamboo_shop', spot1.gx, spot1.gz, 0);
  assert.equal(placedBamboo.ok, true);
  assert.equal(placedBamboo.tile.fog, 'unlocked');
  assert.equal(placedBamboo.tile.kind, 'bamboo_shop');

  // Unlock 3rd field -> mill & canteen unlock, oil_press still locked
  addUnlockedTile(s, { id: 'F3', type: 'field', kind: 'field', gx: -22, gz: 4, worldX: -40, worldZ: 12 });
  assert.equal(isBlueprintUnlocked(s, 'mill').unlocked, true);
  assert.equal(isBlueprintUnlocked(s, 'canteen').unlocked, true);
  assert.equal(isBlueprintUnlocked(s, 'oil_press').unlocked, false);

  // Unlock 4th field -> oil_press unlocks
  addUnlockedTile(s, { id: 'F4', type: 'field', kind: 'field', gx: -28, gz: 4, worldX: -52, worldZ: 12 });
  assert.equal(isBlueprintUnlocked(s, 'oil_press').unlocked, true);

  // Place mill (construct mode) & canteen (instant mode)
  const spotMill = findNearestValidSpot(s, 'mill', -18, -6, 0);
  const placedMill = placeBuilding(s, 'mill', spotMill.gx, spotMill.gz, 0);
  assert.equal(placedMill.ok, true);
  assert.equal(placedMill.tile.fog, 'preview');

  const spotCanteen = findNearestValidSpot(s, 'canteen', -12, -8, 0);
  const placedCanteen = placeBuilding(s, 'canteen', spotCanteen.gx, spotCanteen.gz, 0);
  assert.equal(placedCanteen.ok, true);
  assert.equal(placedCanteen.tile.fog, 'unlocked');
});

test('processing chain produces flour/oil/baskets, supports flour-to-grain exchange, selling, and basket harvest bonus', () => {
  assert.deepEqual(GOOD_IDS, ['flour', 'oil', 'baskets']);
  assert.equal(Object.keys(PROCESSING_RECIPES).length, 3);
  assert.equal(PROCESSING_CHAIN_LOOPS.length, 4);
  assert.ok(PROCESSING_CHAIN_LOOPS.some((l) => l.id === 'livestock_manure_loop'));

  // Legacy save compatibility
  const s = createInitialState();
  delete s.goods;
  delete s.processing;
  ensureProcessingState(s);
  assert.deepEqual(s.goods, { flour: 0, oil: 0, baskets: 0 });

  s.grain = 500;
  s.manure = 5;
  s.workpoints = 100;

  const mill = addUnlockedTile(s, { id: 'M1', type: 'mill', kind: 'mill', worldX: -20, worldZ: 10 });
  const press = addUnlockedTile(s, { id: 'O1', type: 'oil_press', kind: 'oil_press', worldX: -28, worldZ: 10 });
  const bamboo = addUnlockedTile(s, { id: 'BS1', type: 'bamboo_shop', kind: 'bamboo_shop', worldX: -36, worldZ: 10 });

  // Assign workers to all 3 workshops
  assert.equal(assignVillager(s, 'v3', mill.id).ok, true);
  assert.equal(assignVillager(s, 'v4', mill.id).ok, true);
  assert.equal(assignVillager(s, 'v6', press.id).ok, true);
  assert.equal(assignVillager(s, 'v7', press.id).ok, true);
  assert.equal(assignVillager(s, 'v8', bamboo.id).ok, true);
  assert.equal(assignVillager(s, 'v9', bamboo.id).ok, true);

  // Tick enough days for at least 1 batch from each workshop
  let totalProduced = 0;
  for (let d = 0; d < 8; d++) {
    const res = tickProcessingDay(s);
    totalProduced += res.produced.length;
  }
  assert.ok(totalProduced >= 3, 'all 3 workshops should complete at least 1 batch within 8 days');
  assert.ok(s.goods.flour >= 25, 'mill should produce 25 flour per batch');
  assert.ok(s.goods.oil >= 15, 'oil_press should produce 15 oil per batch');
  assert.ok(s.goods.baskets >= 6, 'bamboo_shop should produce 6 baskets per batch');

  // Toggle pause stops production
  toggleWorkshopAuto(s, 'mill', false);
  const flourBeforePause = s.goods.flour;
  for (let d = 0; d < 10; d++) tickProcessingDay(s);
  assert.equal(s.goods.flour, flourBeforePause, 'paused mill should not produce');
  toggleWorkshopAuto(s, 'mill', true);

  // Convert flour -> grain at 1 : 2.2 ratio
  s.goods.flour = 20;
  s.grain = 300;
  const conv = convertFlourToGrain(s, 10);
  assert.equal(conv.ok, true);
  assert.equal(conv.flourUsed, 10);
  assert.equal(conv.grainAdded, 22);
  assert.equal(s.goods.flour, 10);
  assert.equal(s.grain, 322);

  // Sell oil -> workpoints + reputation
  s.goods.oil = 15;
  s.reputation = 55;
  const wpBeforeSell = s.workpoints;
  const sold = sellProcessedGood(s, 'oil', 10);
  assert.equal(sold.ok, true);
  assert.equal(sold.sold, 10);
  assert.equal(sold.workpoints, Math.round(10 * PROCESSED_GOODS.oil.sellWorkpointsPerUnit));
  assert.equal(sold.reputation, 4); // 10 / 5 * 2 = 4
  assert.equal(s.goods.oil, 5);
  assert.equal(s.workpoints, wpBeforeSell + sold.workpoints);
  assert.equal(s.reputation, 59);

  // Basket harvest bonus caps at +12% and wears on harvest
  s.goods.baskets = 0;
  assert.equal(getBasketHarvestBonus(s).bonus, 0);
  s.goods.baskets = 6;
  assert.equal(getBasketHarvestBonus(s).bonus, 0.06);
  s.goods.baskets = 20;
  assert.equal(getBasketHarvestBonus(s).bonus, 0.12);

  const worn = consumeBasketOnHarvest(s, 1);
  assert.equal(worn.bonus, 0.12);
  assert.equal(worn.consumed, 1);
  assert.equal(s.goods.baskets, 19);

  const summary = getProcessingSummary(s);
  assert.equal(summary.goodsList.length, 3);
  assert.equal(summary.workshops.length, 3);
  assert.equal(summary.loops.length, 4);
});

test('automation roles unlock, appoint officers, toggle options, and execute on term advance (including offlineQuiet)', () => {
  assert.ok(AUTOMATION_ROLES.captain && AUTOMATION_ROLES.scorer && AUTOMATION_ROLES.keeper);

  // Legacy save compatibility
  const s = createInitialState();
  delete s.automation;
  ensureAutomationState(s);
  assert.equal(s.automation.roles.captain.unlocked, false);

  // Captain unlocks with 80 wp (0 milestones required); scorer/keeper require 1 milestone
  s.workpoints = 500;
  assert.equal(unlockAutomationRole(s, 'scorer').ok, false, 'scorer blocked before 1st milestone');
  assert.equal(unlockAutomationRole(s, 'captain').ok, true);
  assert.equal(s.workpoints, 420);

  // Complete 1st milestone (3 unlocked fields)
  addUnlockedTile(s, { id: 'F3', type: 'field', kind: 'field', gx: -22, gz: 4, worldX: -40, worldZ: 12 });
  assert.equal(unlockAutomationRole(s, 'scorer').ok, true);
  assert.equal(unlockAutomationRole(s, 'keeper').ok, true);

  // Appoint officers & verify specialty star scaling for scorer (+6% to +15%)
  const vScorer = s.villagers[2];
  vScorer.specialty = { id: 'scorer', stars: 5, exp: 0 };
  assert.equal(assignAutomationOfficer(s, 'scorer', vScorer.id).ok, true);
  assert.equal(getScorerDividendRate(s), 0.15);

  const vKeeper = s.villagers[3];
  vKeeper.specialty = { id: 'keeper', stars: 5, exp: 0 };
  assert.equal(assignAutomationOfficer(s, 'keeper', vKeeper.id).ok, true);
  assert.equal(getKeeperSpoilGuardBonus(s), 0.55);

  // Moving same villager to captain clears their previous scorer chair cleanly
  assert.equal(assignAutomationOfficer(s, 'captain', vScorer.id).ok, true);
  assert.equal(s.automation.roles.scorer.officerId, null);
  assert.equal(getScorerDividendRate(s), 0.06);
  // Re-appoint another villager to scorer
  s.villagers[4].specialty = { id: 'scorer', stars: 3, exp: 0 };
  assert.equal(assignAutomationOfficer(s, 'scorer', s.villagers[4].id).ok, true);
  assert.equal(getScorerDividendRate(s), 0.11);

  // Prepare captain scenario: one tired worker on B1, plus an unlocked workshop needing staff
  const tired = s.villagers.find((v) => v.assignedTileId === 'B1');
  tired.stamina = 18;
  const bamboo = addUnlockedTile(s, { id: 'BS1', type: 'bamboo_shop', kind: 'bamboo_shop', worldX: -32, worldZ: 8 });

  // Enable scorer autoContest and keeper autoDeliverOrders
  assert.equal(toggleAutomationOption(s, 'scorer', 'autoContest').ok, true);
  assert.equal(toggleAutomationOption(s, 'keeper', 'autoDeliverOrders').ok, true);

  // Make an order ready on the orderBoard
  s.grain = 900;
  s.seasonWorkpoints = 200;
  s.morale = 80;
  const readyOrder = {
    id: 'ord_test_1',
    templateId: s.orderBoard.orders[0].templateId,
    title: '测试交付粮食单',
    issuer: '红星公社',
    req: { kind: 'grain', amount: 50 },
    reward: { workpoints: 40, reputation: 2 },
    progress: 0,
    best: 0,
    expiresAtTerm: 10
  };
  s.orderBoard.orders = [readyOrder];

  // Run automation in offlineQuiet mode: must NOT clobber lastToast
  s.offlineQuiet = true;
  s.lastToast = 'KEEP_THIS_TOAST';
  const wpBeforeRun = s.workpoints;

  const report = runAutomationOnTermAdvance(s, {
    deliverOrder,
    isOrderDeliverable: (st, o) => getOrderProgress(st, o).deliverable
  });
  delete s.offlineQuiet;

  assert.equal(s.lastToast, 'KEEP_THIS_TOAST', 'offlineQuiet must preserve lastToast');
  assert.ok(report.captain.rested >= 1, 'captain should rest tired worker');
  assert.equal(tired.assignedTileId, null, 'tired worker should be unassigned');
  assert.ok(report.captain.assigned >= 1, 'captain should assign idle workers to fields/workshops');
  assert.ok(s.villagers.some((v) => v.assignedTileId === bamboo.id), 'captain should staff workshop');
  assert.ok(report.scorer.bonusWorkpoints > 0, 'scorer should pay dividend');
  assert.ok(s.workpoints > wpBeforeRun, 'workpoints should increase from scorer dividend & order delivery');
  assert.ok(report.scorer.contestStartedTileId, 'scorer should auto-start labor contest');
  assert.equal(s.contest.active, true);
  assert.equal(report.keeper.deliveredOrders.length, 1, 'keeper should auto-deliver ready order');
  assert.equal(report.keeper.deliveredOrders[0].id, 'ord_test_1');

  const autoSum = getAutomationSummary(s);
  assert.equal(autoSum.unlockedCount, 3);
  assert.equal(autoSum.activeCount, 3);
});

test('villageScore evaluates 4 dimensions, hygiene & canteen bonuses, canal paddy bonus, and quarterly review (with offlineQuiet)', () => {
  const s = createInitialState();
  delete s.villageReview;
  ensureVillageScoreState(s);

  const baseEval = evaluateVillageScore(s);
  assert.ok(baseEval.score >= 0 && baseEval.score <= 100);
  assert.equal(baseEval.breakdown.length, 4);
  assert.equal(baseEval.breakdown.reduce((sum, b) => sum + b.max, 0), 100);
  assert.equal(baseEval.breakdown.reduce((sum, b) => sum + b.score, 0), baseEval.score);

  // Livestock too close to dorm (<6m) hurts living hygiene score
  const d1 = s.tiles.find((t) => t.id === 'D1');
  const closeLs = addUnlockedTile(s, {
    id: 'LS_CLOSE',
    type: 'livestock',
    kind: 'livestock',
    worldX: d1.worldX + 3,
    worldZ: d1.worldZ
  });
  const evalClose = evaluateVillageScore(s);
  assert.ok(evalClose.stats.hygieneViolations >= 1);

  // Move livestock >= 6m away from all dorms & add canteen near D1 (and D2 for full coverage)
  closeLs.worldX = -50;
  closeLs.worldZ = 24;
  const d2 = s.tiles.find((t) => t.id === 'D2');
  addUnlockedTile(s, { id: 'CT1', type: 'canteen', kind: 'canteen', worldX: d1.worldX + 6, worldZ: d1.worldZ });
  addUnlockedTile(s, { id: 'CT2', type: 'canteen', kind: 'canteen', worldX: d2.worldX - 6, worldZ: d2.worldZ });
  const evalGoodLiving = evaluateVillageScore(s);
  assert.equal(evalGoodLiving.stats.hygieneViolations, 0);
  assert.ok(evalGoodLiving.canteenDormBonusMap.D1 === 0.25);
  assert.ok(getDormCanteenRestBonus(s, 'D1') === 0.25);
  assert.ok(getDormCanteenRestBonus(s) === 0.25);
  assert.ok(
    evalGoodLiving.breakdown.find((b) => b.id === 'living').score >
      evalClose.breakdown.find((b) => b.id === 'living').score
  );

  // Canal open + paddy field within 12m of canal gets +8% bonus
  const c2 = s.tiles.find((t) => t.id === 'C2');
  c2.fog = 'unlocked';
  const paddy = addUnlockedTile(s, {
    id: 'P1',
    type: 'paddy_field',
    kind: 'field',
    worldX: 10,
    worldZ: 4,
    extra: { soilType: 'paddy' }
  });
  assert.equal(getCanalPaddyYieldBonus(s, paddy), 0.08);

  // Build up village to reach high tier (卫生模范村 / 江淮红旗新村)
  s.buildingLevels.A1 = 3;
  s.buildingLevels.A2 = 2;
  s.buildingLevels.D1 = 3;
  s.buildingLevels.D2 = 3;
  addUnlockedTile(s, { id: 'W1', type: 'well', kind: 'well', worldX: -8, worldZ: 2 });
  addUnlockedTile(s, { id: 'R1', type: 'research', kind: 'research', worldX: -14, worldZ: 2 });
  addUnlockedTile(s, { id: 'SP1', type: 'self_plot', kind: 'self_plot', worldX: -18, worldZ: 2 });
  addUnlockedTile(s, { id: 'TH1', type: 'threshing', kind: 'threshing', worldX: -10, worldZ: 6 });
  addUnlockedTile(s, { id: 'M1', type: 'mill', kind: 'mill', worldX: -16, worldZ: 8 });
  addUnlockedTile(s, { id: 'O1', type: 'oil_press', kind: 'oil_press', worldX: -22, worldZ: 8 });
  addUnlockedTile(s, { id: 'BS1', type: 'bamboo_shop', kind: 'bamboo_shop', worldX: -28, worldZ: 8 });
  // Pave stone roads linking village
  for (let gx = -20; gx <= 6; gx++) {
    s.roads.push({ gx, gz: 0, kind: 'stone', worldX: (gx + 0.5) * 2, worldZ: 1 });
    s.roads.push({ gx, gz: 4, kind: 'stone', worldX: (gx + 0.5) * 2, worldZ: 9 });
  }
  s.grain = 600;
  s.morale = 85;

  const highEval = evaluateVillageScore(s);
  assert.ok(highEval.score >= 88, `expected red_flag_village score >= 88, got ${highEval.score}`);
  assert.equal(highEval.tier, 'red_flag_village');
  assert.equal(highEval.tierLabel, '江淮红旗新村');
  assert.equal(highEval.migrationBonus, 0.14);
  assert.equal(getVillageMigrationBonus(s), 0.14);

  // Non-quarter-end term should NOT trigger review
  s.termIndex = 4;
  assert.equal(onVillageScoreTermAdvance(s).reviewed, false);

  // Quarter-end term (5 = 谷雨) triggers review & awards wp + rep
  s.termIndex = QUARTER_END_TERMS[0];
  s.totalTermsElapsed = 3;
  const wp0 = s.workpoints;
  const rep0 = s.reputation;
  const rev = onVillageScoreTermAdvance(s);
  assert.equal(rev.reviewed, true);
  assert.equal(rev.reward.workpoints, 80);
  assert.equal(rev.reward.reputation, 5);
  assert.equal(s.workpoints, wp0 + 80);
  assert.equal(s.reputation, Math.min(100, rep0 + 5));
  assert.equal(s.villageReview.history.length, 1);

  // Quarter-end in offlineQuiet mode: awards rewards without touching toast or opening modal
  s.termIndex = QUARTER_END_TERMS[1]; // 11 = 大暑
  s.totalTermsElapsed = 9;
  s.offlineQuiet = true;
  s.activeModal = null;
  s.lastToast = 'QUIET_PRESERVED';
  const revQuiet = onVillageScoreTermAdvance(s);
  delete s.offlineQuiet;
  assert.equal(revQuiet.reviewed, true);
  assert.equal(s.activeModal, null);
  assert.equal(s.lastToast, 'QUIET_PRESERVED');

  const vSummary = getVillageScoreSummary(s);
  assert.equal(vSummary.reviewCount, 2);
});

test('P1 UI views render all 3 tabs with data-p1-action hooks, valid keys, and handleP1Action dispatcher', () => {
  const s = createInitialState();
  s.goods = { flour: 25, oil: 10, baskets: 6 };
  s.workpoints = 200;

  const hudKey1 = getP1HudKey(s);
  assert.match(hudKey1, /^p1:25:10:6:/);
  const hudBtn = renderP1HudButtonHtml({ state: s, mobile: false });
  assert.match(hudBtn, /data-drawer="p1"/);

  for (const tab of ['processing', 'automation', 'village']) {
    const pKey = getP1PanelKey(s, tab, false);
    assert.match(pKey, new RegExp(`^drawer\\|p1\\|${tab}\\|`));
    const html = renderP1DrawerHtml(s, { activeTab: tab, mobile: tab === 'village' });
    assert.match(html, /drawer-p1/);
    assert.match(html, /data-p1-action="switch-tab"/);
    if (tab === 'processing') {
      assert.match(html, /精面粉/);
      assert.match(html, /data-p1-action="convert-flour"/);
      assert.match(html, /data-p1-action="sell-good"/);
    } else if (tab === 'automation') {
      assert.match(html, /生产队长/);
      assert.match(html, /记分员/);
      assert.match(html, /保管员/);
      assert.match(html, /data-p1-action="unlock-role"/);
    } else if (tab === 'village') {
      assert.match(html, /道路连通与铺装/);
      assert.match(html, /生活与卫生分区/);
      assert.match(html, /公共配套与水渠绿化/);
      assert.match(html, /工坊与生产秩序/);
    }
  }

  // Test handleP1Action delegation
  let currentTab = 'processing';
  const rSwitch = handleP1Action(s, 'switch-tab', { tab: 'automation' }, { setTab: (t) => { currentTab = t; } });
  assert.equal(rSwitch.ok, true);
  assert.equal(currentTab, 'automation');

  const rConv = handleP1Action(s, 'convert-flour', { amount: '10' });
  assert.equal(rConv.ok, true);
  assert.equal(s.goods.flour, 15);

  const rUnlock = handleP1Action(s, 'unlock-role', { role: 'captain' });
  assert.equal(rUnlock.ok, true);
  assert.equal(s.automation.roles.captain.unlocked, true);
});

test('BuildingModels builds 3D node groups and ghost groups cleanly for all 4 new P1 buildings', () => {
  const s = createInitialState();
  const basicMat = new THREE.MeshStandardMaterial({ color: 0x888888 });
  const mats = new Proxy({}, {
    get: () => basicMat
  });

  for (const kind of ['mill', 'oil_press', 'bamboo_shop', 'canteen']) {
    const cat = BUILDING_CATALOG[kind];
    const ghost = buildGhostGroup(cat, mats);
    assert.ok(ghost instanceof THREE.Group);
    assert.ok(ghost.children.length >= 3, `${kind} ghost should have multiple meshes`);

    const tile = addUnlockedTile(s, {
      id: `T_${kind}`,
      type: kind,
      kind,
      worldX: -20,
      worldZ: 4
    });
    const animRefs = { flags: [], villagers: [], chimneys: [], readyIcons: [] };
    const node = buildNodeGroup(tile, s, mats, false, animRefs);
    assert.ok(node instanceof THREE.Group);
    assert.equal(node.userData.tileId, tile.id);
    if (kind === 'oil_press' || kind === 'canteen') {
      assert.ok(animRefs.chimneys.length >= 1, `${kind} should register chimney smoke emitter`);
    }
  }
});

test('P1 processing workshops integrate with high-reward commune good orders and keeper auto-delivery', async () => {
  const { getOrderTemplate } = await import('../src/data/orders.js');
  const { isTemplateEligible, createOrderFromTemplate, describeOrderRequirement } = await import('../src/engine/orders.js');
  const { getProcessedGoodSellQuote } = await import('../src/engine/processing.js');

  const s = createInitialState();
  s.grain = 600;
  s.manure = 6;
  s.workpoints = 200;
  s.reputation = 55;

  const millTpl = getOrderTemplate('county_coop_flour');
  const oilTpl = getOrderTemplate('coop_rapeseed_oil');
  const basketTpl = getOrderTemplate('harvest_bamboo_baskets');
  assert.ok(millTpl && oilTpl && basketTpl);

  // 未建工坊时不刷出
  assert.equal(isTemplateEligible(s, millTpl), false);
  assert.equal(isTemplateEligible(s, oilTpl), false);
  assert.equal(isTemplateEligible(s, basketTpl), false);

  // 建成 3 座工坊后全部允许刷出
  const mill = addUnlockedTile(s, { id: 'M1', type: 'mill', kind: 'mill', worldX: -20, worldZ: 10 });
  const press = addUnlockedTile(s, { id: 'O1', type: 'oil_press', kind: 'oil_press', worldX: -28, worldZ: 10 });
  const bamboo = addUnlockedTile(s, { id: 'BS1', type: 'bamboo_shop', kind: 'bamboo_shop', worldX: -36, worldZ: 10 });
  assert.equal(isTemplateEligible(s, millTpl), true);
  assert.equal(isTemplateEligible(s, oilTpl), true);
  assert.equal(isTemplateEligible(s, basketTpl), true);

  // 派工并运行若干天产出精面粉/菜籽油/竹编箩筐
  assignVillager(s, 'v3', mill.id);
  assignVillager(s, 'v4', mill.id);
  assignVillager(s, 'v6', press.id);
  assignVillager(s, 'v7', press.id);
  assignVillager(s, 'v8', bamboo.id);
  assignVillager(s, 'v9', bamboo.id);
  for (let d = 0; d < 8; d++) tickProcessingDay(s);

  const oFlour = createOrderFromTemplate(s, millTpl, () => 0.5);
  const oOil = createOrderFromTemplate(s, oilTpl, () => 0.5);
  const oBasket = createOrderFromTemplate(s, basketTpl, () => 0.5);
  assert.match(describeOrderRequirement(oFlour), /精面粉 \d+ 斤/);
  assert.match(describeOrderRequirement(oOil), /菜籽油 \d+ 斤/);
  assert.match(describeOrderRequirement(oBasket), /竹编箩筐 \d+ 只/);

  // 检验高奖单工分溢价在 15%-30% 区间，且声望高于直接统购
  for (const ord of [oFlour, oOil, oBasket]) {
    const direct = getProcessedGoodSellQuote(ord.req.goodId, ord.req.amount);
    const ratio = ord.reward.workpoints / direct.workpoints;
    assert.ok(ratio >= 1.15 && ratio <= 1.3, `${ord.templateId} wp premium ${ratio} should be within 1.15..1.30`);
    assert.ok(ord.reward.reputation > direct.reputation, `${ord.templateId} rep ${ord.reward.reputation} should exceed direct ${direct.reputation}`);
  }

  // 交付菜籽油高奖单：扣 state.goods.oil 并记录 spent.goods
  s.orderBoard.orders = [oOil, oFlour, oBasket];
  const oilBefore = s.goods.oil;
  const wpBefore = s.workpoints;
  const repBefore = s.reputation;
  const res = deliverOrder(s, oOil.id);
  assert.equal(res.ok, true);
  assert.deepEqual(res.spent.goods, { oil: oOil.req.amount });
  assert.equal(s.goods.oil, oilBefore - oOil.req.amount);
  assert.equal(s.workpoints, wpBefore + oOil.reward.workpoints);
  assert.equal(s.reputation, repBefore + oOil.reward.reputation);

  // 保管员开启自动交付后也能在离线安静模式下正常交付加工品订单且不污染 lastToast
  addUnlockedTile(s, { id: 'F3', type: 'field', kind: 'field', gx: -22, gz: 4, worldX: -40, worldZ: 12 });
  s.workpoints = 500;
  unlockAutomationRole(s, 'keeper');
  toggleAutomationOption(s, 'keeper', 'autoDeliverOrders', true);
  s.goods.baskets = oBasket.req.amount + 2;
  s.orderBoard.orders = [oBasket];
  s.offlineQuiet = true;
  s.lastToast = 'KEEP_QUIET_GOOD_ORDER';
  const autoRes = runAutomationOnTermAdvance(s, {
    deliverOrder,
    isOrderDeliverable: (st, o) => getOrderProgress(st, o).deliverable
  });
  delete s.offlineQuiet;
  assert.equal(s.lastToast, 'KEEP_QUIET_GOOD_ORDER');
  assert.equal(autoRes.keeper.deliveredOrders.some((d) => d.id === oBasket.id), true);
  assert.equal(s.goods.baskets, 2);
});

test('grain safety reserve pauses grain-consuming workshops and guards keeper auto-delivery against draining emergency food', () => {
  const s = createInitialState();
  const reserve10 = getGrainSafetyReserve(s);
  assert.ok(reserve10 >= 180, `10-pop grain reserve should be >= 180, got ${reserve10}`);

  // Labor contest raises reserve by 1.15x
  s.contest.active = true;
  const reserveContest = getGrainSafetyReserve(s);
  assert.ok(reserveContest > reserve10, 'active labor contest should increase grain safety reserve');
  s.contest.active = false;

  // Setup all 3 workshops with workers
  const mill = addUnlockedTile(s, { id: 'M_RES', type: 'mill', kind: 'mill', worldX: -20, worldZ: 10 });
  const press = addUnlockedTile(s, { id: 'O_RES', type: 'oil_press', kind: 'oil_press', worldX: -28, worldZ: 10 });
  const bamboo = addUnlockedTile(s, { id: 'BS_RES', type: 'bamboo_shop', kind: 'bamboo_shop', worldX: -36, worldZ: 10 });
  assignVillager(s, 'v3', mill.id);
  assignVillager(s, 'v4', mill.id);
  assignVillager(s, 'v6', press.id);
  assignVillager(s, 'v7', press.id);
  assignVillager(s, 'v8', bamboo.id);
  assignVillager(s, 'v9', bamboo.id);

  // Set grain right at reserve + 20: enough for raw cost (40 / 35), but spending would dip below reserve!
  s.grain = reserve10 + 20;
  s.manure = 5;
  s.workpoints = 200;
  const grainStart = s.grain;

  for (let d = 0; d < 8; d++) tickProcessingDay(s);

  assert.equal(s.grain, grainStart, 'mill & oil_press must not drain grain below safety reserve');
  assert.equal(mill.pausedByGrainReserve, true, 'mill should flag pausedByGrainReserve');
  assert.equal(press.pausedByGrainReserve, true, 'oil_press should flag pausedByGrainReserve');
  assert.equal(mill.processStatus, 'no_input');
  assert.equal(press.processStatus, 'no_input');
  assert.equal(s.goods.flour, 0);
  assert.equal(s.goods.oil, 0);
  assert.ok(s.goods.baskets >= 6, 'non-grain bamboo_shop should continue producing normally');
  assert.equal(bamboo.pausedByGrainReserve, false);

  const summaryPaused = getProcessingSummary(s);
  assert.equal(summaryPaused.grainReserve, reserve10);
  assert.equal(summaryPaused.workshops.find((w) => w.id === mill.id).pausedByGrainReserve, true);

  // Replenish grain above reserve + inputs -> mill & oil_press automatically resume and clear pausedByGrainReserve
  s.grain = reserve10 + 300;
  for (let d = 0; d < 8; d++) tickProcessingDay(s);
  assert.equal(mill.pausedByGrainReserve, false);
  assert.equal(press.pausedByGrainReserve, false);
  assert.ok(s.goods.flour >= 25, 'mill should resume producing flour once grain exceeds reserve');
  assert.ok(s.goods.oil >= 15, 'oil_press should resume producing oil once grain exceeds reserve');
  assert.ok(s.grain >= reserve10, 'remaining grain must stay at or above safety reserve');

  // Keeper auto-delivery must skip grain/crop orders that would breach safety reserve, while still delivering non-grain orders
  addUnlockedTile(s, { id: 'F3_RES', type: 'field', kind: 'field', gx: -22, gz: 4, worldX: -40, worldZ: 12 });
  s.workpoints = 500;
  assert.equal(unlockAutomationRole(s, 'keeper').ok, true);
  assert.equal(toggleAutomationOption(s, 'keeper', 'autoDeliverOrders', true).ok, true);

  const templateId = s.orderBoard.orders[0].templateId;
  const grainOrder = {
    id: 'ord_reserve_grain',
    templateId,
    title: '原粮征购单',
    issuer: '红星公社',
    req: { kind: 'grain', amount: 120 },
    reward: { workpoints: 30, reputation: 2 },
    progress: 0,
    best: 0,
    expiresAtTerm: 10
  };
  const cropOrder = {
    id: 'ord_reserve_crop',
    templateId,
    title: '小麦交售单',
    issuer: '红星公社',
    req: { kind: 'crop', cropIds: ['wheat'], amount: 100 },
    reward: { workpoints: 35, reputation: 2 },
    progress: 120,
    best: 0,
    expiresAtTerm: 10
  };
  const goodOrder = {
    id: 'ord_reserve_good',
    templateId,
    title: '竹筐统购单',
    issuer: '公社供销社',
    req: { kind: 'good', goodId: 'baskets', amount: 4 },
    reward: { workpoints: 20, reputation: 2 },
    progress: 0,
    best: 0,
    expiresAtTerm: 10
  };
  s.goods.baskets = 6;
  s.grain = reserve10 + 50; // enough to technically deliver 120/100, but would drop below reserve10!
  s.orderBoard.orders = [grainOrder, cropOrder, goodOrder];

  const reportGuarded = runAutomationOnTermAdvance(s, {
    deliverOrder,
    isOrderDeliverable: (st, o) => getOrderProgress(st, o).deliverable
  });
  assert.equal(reportGuarded.keeper.deliveredOrders.some((d) => d.id === 'ord_reserve_grain'), false, 'keeper must skip grain order breaching reserve');
  assert.equal(reportGuarded.keeper.deliveredOrders.some((d) => d.id === 'ord_reserve_crop'), false, 'keeper must skip crop order breaching reserve');
  assert.equal(reportGuarded.keeper.deliveredOrders.some((d) => d.id === 'ord_reserve_good'), true, 'keeper should still deliver non-grain order');
  assert.ok(s.grain >= reserve10, 'grain must remain above reserve after guarded auto-delivery');

  // Once grain is plentiful above reserve + 220, keeper delivers both grain and crop orders cleanly
  s.grain = reserve10 + 300;
  const reportSafe = runAutomationOnTermAdvance(s, {
    deliverOrder,
    isOrderDeliverable: (st, o) => getOrderProgress(st, o).deliverable
  });
  assert.equal(reportSafe.keeper.deliveredOrders.some((d) => d.id === 'ord_reserve_grain'), true);
  assert.equal(reportSafe.keeper.deliveredOrders.some((d) => d.id === 'ord_reserve_crop'), true);
  assert.ok(s.grain >= reserve10, 'grain stays above reserve even after delivering both orders');
});

test('villageScore keeps bare/starter villages in low tier and scales smoothly across steady to expander layouts with UI breakdown details', () => {
  // 1. Bare village (only HQ + 2 fields, 0 roads) must remain in low base tier
  const bare = createInitialState();
  bare.tiles = bare.tiles.filter((t) => t.id === 'A1' || t.id === 'B1' || t.id === 'B2');
  bare.roads = [];
  bare.grain = 200;
  bare.morale = 55;
  const bareEval = evaluateVillageScore(bare);
  assert.equal(bareEval.tier, 'needs_work', `bare village should be needs_work, got ${bareEval.score}`);
  assert.ok(bareEval.score < 25, `bare village score should stay low (<25), got ${bareEval.score}`);

  // 2. Starter village stays firmly below tidy tier (<45) to preserve growth headroom
  const starter = createInitialState();
  const starterEval = evaluateVillageScore(starter);
  assert.equal(starterEval.tier, 'needs_work');
  assert.ok(starterEval.score >= 20 && starterEval.score < 40, `starter score expected in 20..39, got ${starterEval.score}`);
  assert.equal(starterEval.stats.canalOpen, false);
  assert.equal(starterEval.stats.extraFacilityKinds, 0);
  assert.equal(starterEval.stats.fieldCount, 2);

  // 3. Steady village (no extra roads paved, but canal opened + 4 fields + diverse facilities + clean livestock + 2 workshops)
  const steady = createInitialState();
  steady.tiles.find((t) => t.id === 'C2').fog = 'unlocked';
  steady.buildingLevels.A1 = 2;
  addUnlockedTile(steady, { id: 'F3', type: 'field', kind: 'field', gx: -12, gz: 8, worldX: -20, worldZ: 20 });
  addUnlockedTile(steady, { id: 'P1', type: 'paddy_field', kind: 'field', gx: 5, gz: 4, worldX: 10, worldZ: 8, extra: { soilType: 'paddy' } });
  addUnlockedTile(steady, { id: 'LS1', type: 'livestock', kind: 'livestock', gx: -12, gz: 6, worldX: -22, worldZ: 12 });
  addUnlockedTile(steady, { id: 'R1', type: 'research', kind: 'research', gx: -7, gz: -7, worldX: -14, worldZ: -12 });
  addUnlockedTile(steady, { id: 'OP1', type: 'outpost', kind: 'outpost', gx: -1, gz: -7, worldX: -2, worldZ: -12 });
  addUnlockedTile(steady, { id: 'G2', type: 'granary', kind: 'granary', gx: -8, gz: 6, worldX: -16, worldZ: 12 });
  addUnlockedTile(steady, { id: 'BS1', type: 'bamboo_shop', kind: 'bamboo_shop', gx: -11, gz: 1, worldX: -22, worldZ: 2 });
  addUnlockedTile(steady, { id: 'M1', type: 'mill', kind: 'mill', gx: -11, gz: -5, worldX: -22, worldZ: -10 });
  addUnlockedTile(steady, { id: 'W1', type: 'well', kind: 'well', gx: -6, gz: 5, worldX: -12, worldZ: 10 });
  addUnlockedTile(steady, { id: 'D3', type: 'dorm', kind: 'dorm', gx: -12, gz: -5, worldX: -24, worldZ: -10 });
  const steadyEval = evaluateVillageScore(steady);
  assert.ok(steadyEval.score >= 65 && steadyEval.score <= 75, `steady village score expected in 65..75, got ${steadyEval.score}`);
  assert.equal(steadyEval.stats.canalOpen, true);
  assert.ok(steadyEval.stats.extraFacilityKinds >= 6);
  assert.equal(steadyEval.stats.fieldCount, 4);
  for (const dim of steadyEval.breakdown) {
    assert.ok(typeof dim.detail === 'string' && dim.detail.length > 0, `${dim.id} should expose detail breakdown`);
  }

  // 4. Expander village (adds stone main street + canteen + threshing + oil_press + upgrades) reaches red_flag_village
  const d1 = steady.tiles.find((t) => t.id === 'D1');
  const d2 = steady.tiles.find((t) => t.id === 'D2');
  addUnlockedTile(steady, { id: 'CT1', type: 'canteen', kind: 'canteen', gx: -13, gz: -2, worldX: d1.worldX + 4, worldZ: d1.worldZ });
  addUnlockedTile(steady, { id: 'CT2', type: 'canteen', kind: 'canteen', gx: -3, gz: -2, worldX: d2.worldX - 4, worldZ: d2.worldZ });
  addUnlockedTile(steady, { id: 'TH1', type: 'threshing', kind: 'threshing', gx: -6, gz: 4, worldX: -12, worldZ: 8 });
  addUnlockedTile(steady, { id: 'O1', type: 'oil_press', kind: 'oil_press', gx: -3, gz: -6, worldX: -6, worldZ: -12 });
  steady.buildingLevels.A1 = 3;
  steady.buildingLevels.A2 = 2;
  steady.buildingLevels.D1 = 2;
  steady.buildingLevels.D2 = 2;
  steady.buildingLevels.D3 = 2;
  for (let gx = -14; gx <= -1; gx++) {
    steady.roads.push({ gx, gz: -1, kind: 'stone', worldX: (gx + 0.5) * 2, worldZ: -1 });
  }
  const expanderEval = evaluateVillageScore(steady);
  assert.ok(expanderEval.score >= 88, `expander village should reach >=88, got ${expanderEval.score}`);
  assert.equal(expanderEval.tier, 'red_flag_village');
  assert.ok(bareEval.score < starterEval.score && starterEval.score < steadyEval.score && steadyEval.score < expanderEval.score);

  // 5. Village UI tab renders sub-score composition and rural aesthetic indicators clearly
  const html = renderP1DrawerHtml(steady, { activeTab: 'village', mobile: false });
  assert.match(html, /构成：/);
  assert.match(html, /建议：/);
  assert.match(html, /古渠活水绕村/);
  assert.match(html, /配套建筑多样性/);
  assert.match(html, /成片熟田与青石街/);
});

test('contract_responsibility grants +15% workshop processing workpoints and rapeseed activates oilYieldBonus safely', async () => {
  const { CROPS } = await import('../src/data/crops.js');
  const { harvestField } = await import('../src/engine/simulation.js');
  const {
    getContractProcessingBonus,
    getRapeseedOilYieldBonus
  } = await import('../src/engine/processing.js');

  function makeOilPressState({ contractTech = false, plantRapeseed = false } = {}) {
    const s = createInitialState();
    s.grain = 1200;
    s.manure = 10;
    s.workpoints = 100;
    s.seasonWorkpoints = 0;
    if (contractTech) s.techs.push('contract_responsibility');
    if (plantRapeseed) {
      const f = s.tiles.find((t) => t.kind === 'field' && t.fog === 'unlocked');
      f.cropId = 'rapeseed';
    }
    const mill = addUnlockedTile(s, { id: 'M_C', type: 'mill', kind: 'mill', worldX: -20, worldZ: 10 });
    const press = addUnlockedTile(s, { id: 'O_C', type: 'oil_press', kind: 'oil_press', worldX: -28, worldZ: 10 });
    mill.processInputLoaded = true;
    mill.processProgress = PROCESSING_RECIPES.mill.workRequired - 1;
    press.processInputLoaded = true;
    press.processProgress = PROCESSING_RECIPES.oil_press.workRequired - 1;
    assignVillager(s, 'v3', mill.id);
    assignVillager(s, 'v6', press.id);
    return { s, mill, press };
  }

  // 1) 未解锁联产承包、未种油菜：保持原有工分与出油量 100% 不变
  const base = makeOilPressState({ contractTech: false, plantRapeseed: false });
  assert.equal(getContractProcessingBonus(base.s), 0);
  assert.equal(getRapeseedOilYieldBonus(base.s), 0);
  const resBase = tickProcessingDay(base.s);
  const baseMillOut = resBase.produced.find((e) => e.goodId === 'flour');
  const baseOilOut = resBase.produced.find((e) => e.goodId === 'oil');
  assert.equal(baseMillOut.amount, 25);
  assert.equal(baseOilOut.amount, 15);
  assert.equal(baseMillOut.workpoints, 1);
  assert.equal(baseOilOut.workpoints, 2);
  assert.equal(base.s.workpoints, 103);
  assert.equal(base.s.seasonWorkpoints, 3);

  // 2) 解锁联产承包 + 种有油菜：工坊产出工分 +15%（1.15 + 2.3 = 3.45），榨油坊兑现 oilYieldBonus (+25% -> 19斤)
  const boosted = makeOilPressState({ contractTech: true, plantRapeseed: true });
  assert.equal(getContractProcessingBonus(boosted.s), 0.15);
  assert.equal(getRapeseedOilYieldBonus(boosted.s), CROPS.rapeseed.oilYieldBonus);
  const resBoosted = tickProcessingDay(boosted.s);
  const bMillOut = resBoosted.produced.find((e) => e.goodId === 'flour');
  const bOilOut = resBoosted.produced.find((e) => e.goodId === 'oil');
  assert.equal(bMillOut.amount, 25, 'rapeseed oilYieldBonus must not alter flour output');
  assert.equal(bOilOut.amount, Math.round(15 * (1 + CROPS.rapeseed.oilYieldBonus)));
  assert.equal(bMillOut.workpoints, 1.15);
  assert.equal(bOilOut.workpoints, 2.3);
  assert.ok(Math.abs(boosted.s.workpoints - 103.45) < 1e-6);
  assert.ok(Math.abs(boosted.s.seasonWorkpoints - 3.45) < 1e-6);
  assert.ok(boosted.s.recentFeedback.some((f) => f.type === 'process' && f.text.includes('菜籽+25%')));
  assert.ok(boosted.s.recentFeedback.some((f) => f.type === 'process' && f.text.includes('工分+2.3')));

  // 统购售卖亦享受联产承包 +15% 工分且无 NaN
  const sellBase = sellProcessedGood(base.s, 'oil', 10);
  const sellBoost = sellProcessedGood(boosted.s, 'oil', 10);
  assert.equal(sellBase.workpoints, 15);
  assert.equal(sellBoost.workpoints, Math.round(15 * 1.15));

  // 3) 近期收获油菜同样激活 oilYieldBonus，过期后自动关闭，且对 NaN 脏数据免疫
  const recent = createInitialState();
  recent.grain = 1000;
  recent.totalTermsElapsed = 10;
  const f1 = recent.tiles.find((t) => t.kind === 'field' && t.fog === 'unlocked');
  f1.cropId = 'rapeseed';
  f1.fertility = 80;
  f1.moisture = 80;
  harvestField(recent, f1);
  f1.cropId = null; // 收获后清田，仅依赖近期收获窗口
  assert.equal(getRapeseedOilYieldBonus(recent), CROPS.rapeseed.oilYieldBonus);
  recent.totalTermsElapsed = 20; // 超出窗口期
  assert.equal(getRapeseedOilYieldBonus(recent), 0);

  recent.processing.rapeseedTerm = Number.NaN;
  ensureProcessingState(recent);
  assert.equal(recent.processing.rapeseedTerm, null);
  assert.equal(Number.isFinite(getRapeseedOilYieldBonus(recent)), true);
});

test('S1-to-S2 cash-crop commune orders gate on crop/era unlock and support generation, harvest tracking, and delivery', async () => {
  const {
    ORDER_TEMPLATES,
    ERA_BRIDGE_ORDER_TEMPLATES,
    getOrderTemplate
  } = await import('../src/data/orders.js');
  const {
    isTemplateEligible,
    createOrderFromTemplate,
    generateOrder,
    ensureOrdersState,
    recordOrderHarvest
  } = await import('../src/engine/orders.js');

  assert.equal(ERA_BRIDGE_ORDER_TEMPLATES.length, 3);
  const teaTpl = getOrderTemplate('north_hill_tea_coop');
  const rapeTpl = getOrderTemplate('rapeseed_oil_support');
  const spTpl = getOrderTemplate('upland_sweet_potato_delivery');
  assert.ok(teaTpl && rapeTpl && spTpl);

  // S1 开局（1965、无后期科技）绝不刷出，避免干扰 S1 三策略平衡
  const s = createInitialState();
  assert.equal(isTemplateEligible(s, teaTpl), false);
  assert.equal(isTemplateEligible(s, rapeTpl), false);
  assert.equal(isTemplateEligible(s, spTpl), false);

  // 解锁油菜良种后，油菜订单即允许刷出；但茶/红薯过渡单仍需 Era 2 或 1976+
  s.techs.push('rapeseed_oil_breed');
  assert.equal(isTemplateEligible(s, rapeTpl), true);
  assert.equal(isTemplateEligible(s, teaTpl), false);

  // 解锁联产承包（进入 Era 2）后，3 条过渡订单全部解锁并可被 generateOrder 抽中
  s.techs.push('contract_responsibility');
  assert.equal(isTemplateEligible(s, teaTpl), true);
  assert.equal(isTemplateEligible(s, spTpl), true);

  const excludeBase = ORDER_TEMPLATES.map((t) => t.id);
  const drawn = generateOrder(s, () => 0.1, excludeBase);
  assert.ok(drawn && ERA_BRIDGE_ORDER_TEMPLATES.some((t) => t.id === drawn.templateId));

  // 收获跟踪、存档重载保留与交付结算
  const teaOrder = createOrderFromTemplate(s, teaTpl, () => 0.5);
  s.orderBoard.orders = [teaOrder];
  ensureOrdersState(s);
  assert.equal(s.orderBoard.orders.length, 1);

  s.grain = 900;
  const wpBefore = s.workpoints;
  const repBefore = s.reputation;
  recordOrderHarvest(s, 'tea', teaOrder.req.amount + 20, 'B1');
  assert.equal(getOrderProgress(s, teaOrder).deliverable, true);

  const res = deliverOrder(s, teaOrder.id);
  assert.equal(res.ok, true);
  assert.equal(s.grain, 900 - teaOrder.req.amount);
  assert.equal(s.workpoints, wpBefore + teaOrder.reward.workpoints);
  assert.equal(s.reputation, repBefore + teaOrder.reward.reputation);
});
