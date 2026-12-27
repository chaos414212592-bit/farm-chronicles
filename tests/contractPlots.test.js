import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInitialState } from '../src/data/initialState.js';
import { DAYS_PER_TERM, getSolarTerm } from '../src/data/solarTerms.js';
import { CROPS, getUnlockedCrops } from '../src/data/crops.js';
import { tickDay, computeCropYieldBreakdown } from '../src/engine/simulation.js';
import {
  CONTRACT_TECH_ID,
  CONTRACT_QUOTA_MIN,
  CONTRACT_QUOTA_MAX,
  ensureContractState,
  isContractSystemUnlocked,
  computeContractQuota,
  assignContractPlot,
  unassignContractPlot,
  recordContractHarvest,
  settleSeasonContracts,
  getContractSummary
} from '../src/engine/contractPlots.js';
import { renderInspectorHtml } from '../src/ui/sheetViews.js';
import { createDrawerController } from '../src/ui/controllers/drawerController.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function unlockContractTech(state) {
  if (!Array.isArray(state.techs)) state.techs = [];
  if (!state.techs.includes(CONTRACT_TECH_ID)) {
    state.techs.push(CONTRACT_TECH_ID);
  }
}

function advanceOneTermViaTickDay(state, rng = () => 0.5) {
  state.activeModal = null;
  state.dayInTerm = DAYS_PER_TERM;
  tickDay(state, rng);
}

// =========================================================================
// 1. ensureContractState 旧存档幂等初始化 + 脏数据清洗 + 无循环依赖
// =========================================================================
test('ensureContractState is idempotent on legacy saves, sanitizes corrupt values, and has no circular import', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'src/engine/contractPlots.js'), 'utf8');
  assert.match(src, /from\s*['"]\.\/sim\/simCore\.js['"]/);
  assert.doesNotMatch(src, /from\s*['"]\.\/simulation\.js['"]/);

  assert.equal(ensureContractState(null), null);

  const legacy = createInitialState();
  delete legacy.contracts;
  const first = ensureContractState(legacy);
  assert.deepEqual(first, {
    plots: {},
    totalSurplusGrain: 0,
    totalBonusWp: 0,
    settledSeasons: 0,
    lastSettlement: null
  });

  // 幂等校验
  const second = ensureContractState(legacy);
  assert.equal(second, first);
  assert.deepEqual(second, first);

  // 脏数据 / NaN 清洗
  legacy.contracts.totalSurplusGrain = Number.NaN;
  legacy.contracts.totalBonusWp = -50;
  legacy.contracts.settledSeasons = Infinity;
  legacy.contracts.lastSettlement = 'corrupt';
  legacy.contracts.plots = {
    B1: { tileId: 'B1', villagerId: 'v1', quotaGrain: Number.NaN, deliveredGrain: -12, assignedTerm: 'bad' },
    BAD: { tileId: 'BAD' } // 缺 villagerId 应清理
  };
  const cleaned = ensureContractState(legacy);
  assert.equal(cleaned.totalSurplusGrain, 0);
  assert.equal(cleaned.totalBonusWp, 0);
  assert.equal(cleaned.settledSeasons, 0);
  assert.equal(cleaned.lastSettlement, null);
  assert.equal(cleaned.plots.BAD, undefined);
  assert.equal(cleaned.plots.B1.quotaGrain, 80);
  assert.equal(cleaned.plots.B1.deliveredGrain, 0);
  assert.equal(cleaned.plots.B1.assignedTerm, 0);
});

// =========================================================================
// 2. 未解锁 contract_responsibility 时拒绝操作且 S1 跨季零成本无副作用
// =========================================================================
test('contract system stays locked before contract_responsibility and has zero side effects in S1 advanceTerm', () => {
  const state = createInitialState();
  assert.equal(isContractSystemUnlocked(state), false);

  const aRes = assignContractPlot(state, 'B1', 'v1');
  assert.equal(aRes.ok, false);
  assert.equal(aRes.reason, 'locked');

  const uRes = unassignContractPlot(state, 'B1');
  assert.equal(uRes.ok, false);
  assert.equal(uRes.reason, 'locked');

  const hRes = recordContractHarvest(state, 'B1', 200);
  assert.equal(hRes.ok, false);
  assert.equal(hRes.recorded, 0);

  assert.equal(settleSeasonContracts(state), null);

  // S1 跨季（谷雨 5 -> 立夏 6）零成本直接返回：不初始化/修改 state.contracts，不产生承包村志或反馈
  delete state.contracts;
  state.termIndex = 5;
  state.grain = 900;
  advanceOneTermViaTickDay(state);
  assert.equal(state.termIndex, 6);
  assert.equal(state.contracts, undefined);
  assert.equal(state.chronicle.some((c) => c.title.includes('联产承包')), false);
  assert.equal(state.recentFeedback.some((f) => String(f.type || '').startsWith('contract')), false);
});

// =========================================================================
// 3. 解锁后包干到户（熟田/水田/梯田定额 60-110 斤）与解除包干
// =========================================================================
test('assignContractPlot and unassignContractPlot work on loam/paddy/terrace fields and validate inputs', () => {
  const state = createInitialState();
  unlockContractTech(state);
  state.totalTermsElapsed = 12;

  assert.equal(isContractSystemUnlocked(state), true);

  // 非农田 / 未开垦 / 非法社员拦截
  assert.equal(assignContractPlot(state, 'A1', 'v1').reason, 'invalid_tile');
  assert.equal(assignContractPlot(state, 'C2', 'v1').reason, 'invalid_tile');
  assert.equal(assignContractPlot(state, 'B1', 'missing_v').reason, 'invalid_villager');
  assert.equal(assignContractPlot(state, 'B1', '').reason, 'invalid_villager');

  // 追加水田与梯田校验定额梯度
  const paddy = {
    id: 'P1', name: '东洼水田', kind: 'field', type: 'paddy_field', fog: 'unlocked',
    soilType: 'paddy', w: 4, d: 4, fertility: 85, moisture: 80, cropId: 'rice', maxWorkers: 3
  };
  const terrace = {
    id: 'T1', name: '北岭梯田', kind: 'field', type: 'terrace', fog: 'unlocked',
    soilType: 'terrace', w: 5, d: 4, fertility: 92, moisture: 70, cropId: 'tea', maxWorkers: 4
  };
  state.tiles.push(paddy, terrace);

  const rLoam = assignContractPlot(state, 'B2', 'v1'); // fertility 52 loam
  const rPaddy = assignContractPlot(state, 'P1', 'v2');
  const rTerrace = assignContractPlot(state, 'T1', 'v3');
  assert.equal(rLoam.ok, true);
  assert.equal(rPaddy.ok, true);
  assert.equal(rTerrace.ok, true);

  for (const res of [rLoam, rPaddy, rTerrace]) {
    assert.ok(res.plot.quotaGrain >= CONTRACT_QUOTA_MIN && res.plot.quotaGrain <= CONTRACT_QUOTA_MAX);
    assert.equal(res.plot.assignedTerm, 12);
    assert.equal(res.plot.deliveredGrain, 0);
  }
  assert.ok(rPaddy.plot.quotaGrain > rLoam.plot.quotaGrain, 'fertile paddy quota should exceed low-fertility loam');
  assert.ok(rTerrace.plot.quotaGrain >= rPaddy.plot.quotaGrain, 'large fertile terrace quota should be high');

  const summary = getContractSummary(state);
  assert.equal(summary.unlocked, true);
  assert.equal(summary.contractedCount, 3);
  assert.equal(summary.totalDeliveredGrain, 0);
  assert.equal(summary.progressPct, 0);

  // 解除包干
  const clr = unassignContractPlot(state, 'B2');
  assert.equal(clr.ok, true);
  assert.equal(getContractSummary(state).contractedCount, 2);
  assert.equal(unassignContractPlot(state, 'B2').reason, 'not_assigned');
});

// =========================================================================
// 4. 收获累计与跨季超产结算奖励（工分 + 士气 + 村志/反馈条 + 重置下季）
// =========================================================================
test('recordContractHarvest accumulates yield and cross-season advanceTerm settles surplus rewards cleanly', () => {
  const state = createInitialState();
  unlockContractTech(state);
  state.year = 1979;
  state.termIndex = 4; // 清明（春）
  state.grain = 1200;
  state.morale = 78;
  state.workpoints = 100;
  state.seasonWorkpoints = 20;

  const assignRes = assignContractPlot(state, 'B1', 'v1');
  assert.equal(assignRes.ok, true);
  const quota = assignRes.plot.quotaGrain;

  // 非法产粮值被安全忽略
  assert.equal(recordContractHarvest(state, 'B1', 0).ok, false);
  assert.equal(recordContractHarvest(state, 'B1', -30).ok, false);
  assert.equal(recordContractHarvest(state, 'B1', Number.NaN).ok, false);
  assert.equal(recordContractHarvest(state, 'B2', 120).ok, false);

  // 分两次收获累计超额达成定额
  const h1 = recordContractHarvest(state, 'B1', 50);
  assert.equal(h1.ok, true);
  assert.equal(h1.deliveredGrain, 50);

  const h2 = recordContractHarvest(state, 'B1', quota + 110);
  assert.equal(h2.ok, true);
  assert.equal(h2.deliveredGrain, quota + 160);
  assert.equal(h2.surplus, 160);

  const midSum = getContractSummary(state);
  assert.equal(midSum.totalDeliveredGrain, quota + 160);
  assert.equal(midSum.progressPct, 100);
  assert.equal(midSum.fulfilledCount, 1);

  // 同季内推进（清明 4 -> 谷雨 5）不提前结算
  advanceOneTermViaTickDay(state);
  assert.equal(state.termIndex, 5);
  assert.equal(state.contracts.settledSeasons, 0);
  assert.equal(state.contracts.plots.B1.deliveredGrain, quota + 160);

  // 跨季推进（谷雨 5 -> 立夏 6，春→夏）触发联产承包结算
  const wpBefore = state.workpoints;
  const moraleBefore = state.morale;
  const v1 = state.villagers.find((v) => v.id === 'v1');
  const v1WpBefore = v1.workpoints;

  advanceOneTermViaTickDay(state);
  assert.equal(state.termIndex, 6);
  assert.equal(state.contracts.settledSeasons, 1);

  const last = state.contracts.lastSettlement;
  assert.ok(last && last.settled === true);
  assert.equal(last.season, '春');
  assert.equal(last.fulfilledCount, 1);
  assert.equal(last.surplusGrain, 160);
  assert.ok(last.bonusWp > 0, `expected positive bonusWp, got ${last.bonusWp}`);
  assert.ok(last.moraleGain > 0, `expected positive moraleGain, got ${last.moraleGain}`);

  assert.ok(state.workpoints >= wpBefore + last.bonusWp);
  assert.ok(v1.workpoints >= v1WpBefore + last.bonusWp);
  assert.ok(state.morale >= moraleBefore);
  assert.ok(state.morale <= 100);

  // deliveredGrain 已重置归零进入下一季，累计统计保留
  assert.equal(state.contracts.plots.B1.deliveredGrain, 0);
  assert.equal(state.contracts.totalSurplusGrain, 160);
  assert.equal(state.contracts.totalBonusWp, last.bonusWp);

  // 村志与反馈条包含「超产留成」
  assert.ok(
    state.chronicle.some((c) => c.title.includes('超产留成') || c.text.includes('超产留成')),
    'chronicle must record 超产留成'
  );
  assert.ok(
    state.recentFeedback.some((f) => f.type === 'contract_surplus' && f.text.includes('超产留成')),
    'recentFeedback must record 超产留成'
  );
});

// =========================================================================
// 5. 冬闲免考、休耕免考与未达标温和提醒（零恶性惩罚 / 无负值 / 无 NaN）
// =========================================================================
test('winter fallow, fallow field, and under-quota plots settle gently with zero negative penalty or NaN', () => {
  const state = createInitialState();
  unlockContractTech(state);
  state.year = 1979;
  state.grain = 900;
  state.morale = 75;
  state.reputation = 60;
  state.workpoints = 200;

  // B1 有作物但未达定额，B2 休耕（cropId = null）
  const b1 = state.tiles.find((t) => t.id === 'B1');
  const b2 = state.tiles.find((t) => t.id === 'B2');
  b1.cropId = 'wheat';
  b2.cropId = null;

  assignContractPlot(state, 'B1', 'v1');
  assignContractPlot(state, 'B2', 'v2');
  recordContractHarvest(state, 'B1', 25); // 低于定额

  // 1) 冬闲跨季（大寒 23 -> 立春 0，冬→春）：全部冬闲免考，零扣罚
  state.termIndex = 23;
  const winterRes = settleSeasonContracts(state, '冬');
  assert.equal(winterRes.settled, true);
  assert.equal(winterRes.season, '冬');
  assert.equal(winterRes.exemptCount, 2);
  assert.equal(winterRes.remindedCount, 0);
  assert.equal(state.grain, 900);
  assert.equal(state.morale, 75);
  assert.equal(state.reputation, 60);
  assert.equal(state.workpoints, 200);
  assert.equal(state.contracts.plots.B1.deliveredGrain, 0);

  // 2) 非冬闲（秋）：B1 在种且部分实收未达定额 -> 温和提醒；B2 休耕无收 -> 休耕免考
  state.termIndex = 18; // 刚跨过 秋→冬
  recordContractHarvest(state, 'B1', 20);
  const grainBefore = state.grain;
  const moraleBefore = state.morale;
  const repBefore = state.reputation;
  const wpBefore = state.workpoints;

  const autumnRes = settleSeasonContracts(state);
  assert.equal(autumnRes.settled, true);
  assert.equal(autumnRes.season, '秋');
  assert.equal(autumnRes.remindedCount, 1);
  assert.equal(autumnRes.exemptCount, 1);
  assert.equal(autumnRes.fulfilledCount, 0);

  // 零恶性惩罚
  assert.equal(state.grain, grainBefore);
  assert.equal(state.morale, moraleBefore);
  assert.equal(state.reputation, repBefore);
  assert.equal(state.workpoints, wpBefore);
  assert.equal(state.contracts.plots.B1.deliveredGrain, 0);
  assert.ok(state.lastToast.includes('提醒'));

  // 3) NaN 自愈与拆除地块自动清理
  state.workpoints = Number.NaN;
  state.morale = Number.NaN;
  state.contracts.plots.REMOVED_TILE = {
    tileId: 'REMOVED_TILE',
    villagerId: 'v1',
    villagerName: '陈大柱',
    quotaGrain: 80,
    deliveredGrain: 150,
    assignedTerm: 1
  };
  recordContractHarvest(state, 'B1', 150);
  const recov = settleSeasonContracts(state, '夏');
  assert.equal(recov.fulfilledCount, 1);
  assert.equal(state.contracts.plots.REMOVED_TILE, undefined);
  assert.equal(Number.isFinite(state.workpoints), true);
  assert.ok(state.workpoints > 0);
  assert.equal(Number.isFinite(state.morale), true);
  assert.ok(state.morale >= 0 && state.morale <= 100);
});

// =========================================================================
// 6. renderInspectorHtml 与 drawerController 交互闭环
// =========================================================================
test('renderInspectorHtml renders contract panel only for unlocked fields and drawerController handles assign/clear', () => {
  const state = createInitialState();
  const field = state.tiles.find((t) => t.id === 'B1');
  const hq = state.tiles.find((t) => t.id === 'A1');
  const term = getSolarTerm(state.termIndex);
  const unlockedCrops = getUnlockedCrops(state.techs);
  const workers = state.villagers.filter((v) => v.assignedTileId === field.id);

  // 未解锁科技时，农田检视器不显示联产承包区块
  const htmlLocked = renderInspectorHtml({
    state,
    tile: field,
    workers,
    unlockedCrops,
    term,
    computeCropYieldBreakdown
  });
  assert.ok(!htmlLocked.includes('联产承包·包干到户'));
  assert.ok(!htmlLocked.includes('contract-assign'));

  // 解锁科技后：大队部不显示，农田显示包干到户与一键指派按钮
  unlockContractTech(state);
  const htmlHq = renderInspectorHtml({ state, tile: hq, workers: [], unlockedCrops, term });
  assert.ok(!htmlHq.includes('联产承包·包干到户'));

  const htmlFieldOpen = renderInspectorHtml({
    state,
    tile: field,
    workers,
    unlockedCrops,
    term,
    computeCropYieldBreakdown
  });
  assert.ok(htmlFieldOpen.includes('联产承包·包干到户'));
  assert.ok(htmlFieldOpen.includes('data-action="contract-assign"'));
  assert.ok(htmlFieldOpen.includes(`data-tile="${field.id}"`));
  assert.ok(htmlFieldOpen.includes(`定额 ${computeContractQuota(field)}斤/季`));

  // 通过 drawerController 执行 contract-assign 与 contract-clear
  let dirtyCount = 0;
  const handledResults = [];
  const ctrl = createDrawerController({
    getState: () => state,
    setState: () => {},
    getTileById: (id) => state.tiles.find((t) => t.id === id) || null,
    getWorld3d: () => null,
    markDirty: () => { dirtyCount += 1; },
    feedback: {
      handleSimAction: (res, opts) => {
        handledResults.push(res);
        if (res && res.ok !== false) {
          opts?.onOk?.(res, { burstKeys: new Set() });
          return true;
        }
        return false;
      },
      showToast: () => {},
      syncFeedbackCursor: () => {},
      resetResourceSnapshot: () => {}
    },
    placement: { exitBuildFlow: () => {} },
    getPlacementInfo: () => null,
    getOpenDrawer: () => null,
    setOpenDrawer: () => {},
    setP1Tab: () => {},
    setP2Tab: () => {},
    setBuildCategory: () => {},
    setLedgerTab: () => {},
    setRosterFilter: () => {},
    setRosterSpecFilter: () => {},
    setRosterSearch: () => {},
    getPanelMode: () => 'detail',
    setPanelMode: () => {},
    setCropPickerOpen: () => {},
    getSelectedVillagerId: () => null,
    setSelectedVillagerId: () => {},
    setHoveredVillager: () => {},
    setGuideCollapsed: () => {},
    isMobileViewport: () => false,
    readGuideCollapsedPref: () => null,
    setLastTermStamp: () => {},
    setLastRedFlagCount: () => {},
    selectTileInWorld: () => {},
    clearSelectionInWorld: () => {},
    saveState: () => {},
    renderHud: () => {}
  });

  const assignOutcome = ctrl.handleSimActionClick('contract-assign', {
    dataset: { tile: field.id, villager: 'v1' }
  });
  assert.equal(assignOutcome, 'save');
  assert.equal(dirtyCount, 1);
  assert.equal(handledResults.at(-1).ok, true);
  assert.equal(state.contracts.plots[field.id].villagerId, 'v1');

  // 收获后渲染已包干状态（展示承包户、进度、超产标签与解除按钮）
  recordContractHarvest(state, field.id, 130);
  const htmlAssigned = renderInspectorHtml({
    state,
    tile: field,
    workers,
    unlockedCrops,
    term,
    computeCropYieldBreakdown
  });
  assert.ok(htmlAssigned.includes('承包户：'));
  assert.ok(htmlAssigned.includes('data-action="contract-clear"'));
  assert.ok(htmlAssigned.includes('已超产'));

  // 解除包干
  const clearOutcome = ctrl.handleSimActionClick('contract-clear', {
    dataset: { tile: field.id }
  });
  assert.equal(clearOutcome, 'save');
  assert.equal(dirtyCount, 2);
  assert.equal(handledResults.at(-1).ok, true);
  assert.equal(state.contracts.plots[field.id], undefined);

  // 未传 villagerId 时自动选择驻田/空闲社员
  const autoAssignOutcome = ctrl.handleSimActionClick('contract-assign', {
    dataset: { tile: field.id }
  });
  assert.equal(autoAssignOutcome, 'save');
  assert.ok(state.contracts.plots[field.id], 'contract-assign without villager dataset should pick a default villager');
});
