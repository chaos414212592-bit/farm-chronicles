import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CROPS, getUnlockedCrops } from '../src/data/crops.js';
import { STAGE1_TECHS } from '../src/data/tech.js';
import { DAYS_PER_TERM } from '../src/data/solarTerms.js';
import { createInitialState } from '../src/data/initialState.js';
import { ICON_NAMES } from '../src/ui/icons.js';
import { recomputeSpatialSynergies } from '../src/engine/gridSystem.js';
import {
  plantCrop,
  harvestField,
  researchTech,
  computeCropYieldBreakdown,
  tickDay,
  assignVillager
} from '../src/engine/simulation.js';
import { getGrainSafetyReserve } from '../src/engine/processing.js';
import {
  MARKET_MIN_MULTIPLIER,
  MARKET_MAX_MULTIPLIER,
  MARKET_ITEM_IDS,
  MARKET_ITEMS,
  MARKET_SUPPLY_IDS,
  MARKET_SUPPLIES,
  ensureMarketState,
  addMarketSpecialtyStock,
  getMarketStallBonus,
  getMarketPriceTable,
  getMarketSnapshot,
  sellMarketItem,
  buyMarketSupply,
  onMarketTermAdvance
} from '../src/engine/market.js';
import {
  getMarketPanelKey,
  renderMarketPanelHtml,
  handleMarketAction
} from '../src/ui/marketView.js';
import {
  P1_TABS,
  getP1PanelKey,
  renderP1DrawerHtml,
  handleP1Action
} from '../src/ui/p1Views.js';
import { createDrawerController } from '../src/ui/controllers/drawerController.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

// =========================================================================
// 1. 8 种作物（含江南绿茶）与 9 项科技（含联产承包责任制）完整性校验
// =========================================================================
test('CROPS has 8 valid crops including tea (江南绿茶) and supports spring/summer/autumn planting', () => {
  const cropIds = Object.keys(CROPS);
  assert.equal(cropIds.length, 8);
  assert.ok(CROPS.tea, 'CROPS.tea must exist');

  const tea = CROPS.tea;
  assert.equal(tea.id, 'tea');
  assert.ok(tea.name.includes('江南绿茶'));
  assert.equal(tea.shortName, '江南绿茶');
  assert.equal(tea.cashCrop, true);
  assert.equal(tea.isWinterHardy, false);
  assert.ok(tea.waterNeed <= 0.85 && tea.droughtResist > 0, 'tea should be drought-tolerant');
  assert.ok(tea.terraceBonus > 1.0, 'tea should thrive on humid slopes/terraces');
  assert.ok(tea.workpointsBonus > 1.0, 'tea should carry high workpoints bonus metadata');
  // 春(2-5)、夏(6-11)、秋(14-15)适种
  assert.ok(tea.sowTerms.includes(4) && tea.sowTerms.includes(5), 'tea should be sowable in spring');
  assert.ok(tea.sowTerms.includes(7) && tea.sowTerms.includes(9), 'tea should be sowable in summer');
  assert.ok(tea.sowTerms.includes(14) && tea.sowTerms.includes(15), 'tea should be sowable in autumn');

  // 确认可正常在仿真引擎中播种与收获，严冬禁播
  const state = createInitialState();
  const field = state.tiles.find((t) => t.kind === 'field' && t.fog === 'unlocked');
  assert.ok(field);
  state.termIndex = 20; // 大雪（冬闲）
  assert.equal(plantCrop(state, field.id, 'tea').ok, false);

  state.termIndex = 4; // 清明（适期明前茶）
  const sowRes = plantCrop(state, field.id, 'tea');
  assert.equal(sowRes.ok, true);
  assert.equal(field.cropId, 'tea');
  assert.equal(field.sownIdeal, true);
  const harvested = harvestField(state, field);
  assert.ok(harvested > 150, `expected tea harvest > 150, got ${harvested}`);

  // 确认 getUnlockedCrops 包含 tea
  assert.ok(getUnlockedCrops([]).some((c) => c.id === 'tea'));
});

test('STAGE1_TECHS has 9 valid techs including contract_responsibility without altering legacy S1 costs', () => {
  assert.equal(STAGE1_TECHS.length, 9);
  const byId = new Map(STAGE1_TECHS.map((t) => [t.id, t]));
  assert.equal(byId.size, 9);

  // 原有 1965 关键科技成本与前置绝对不变
  assert.equal(byId.get('dwarf_wheat').costGrain, 380);
  assert.equal(byId.get('dwarf_wheat').costWorkpoints, 640);
  assert.equal(byId.get('hybrid_rice').costGrain, 500);
  assert.equal(byId.get('hybrid_rice').costWorkpoints, 1010);
  assert.equal(byId.get('hybrid_rice').requiresTech, 'dwarf_wheat');

  const contract = byId.get('contract_responsibility');
  assert.ok(contract, 'contract_responsibility tech must exist');
  assert.equal(contract.name, '联产承包责任制');
  assert.equal(contract.costWorkpoints, 420);
  assert.equal(contract.costGrain, 220);
  assert.equal(contract.yieldBonus, 0.1);
  assert.equal(contract.processingWorkpointsBonus, 0.15);
  assert.equal(contract.marketWorkpointsBonus, 0.15);
  assert.ok(ICON_NAMES.includes(contract.icon), `icon ${contract.icon} must exist in icons.js`);

  // 在仿真引擎中完成前置后可成功研发
  const state = createInitialState();
  state.grain = 1000;
  state.workpoints = 1000;
  state.tiles.push({ id: 'R_MK', name: '赤脚农技站', kind: 'research', type: 'research', fog: 'unlocked', maxWorkers: 2 });
  assert.equal(researchTech(state, 'contract_responsibility').ok, false, 'should require hybrid_rice first');
  state.techs.push('dwarf_wheat', 'hybrid_rice');
  const res = researchTech(state, 'contract_responsibility');
  assert.equal(res.ok, true);
  assert.ok(state.techs.includes('contract_responsibility'));
  assert.equal(state.grain, 1000 - 220);
  assert.equal(state.workpoints, 1000 - 420);
});

// =========================================================================
// 2. 确定性节气行情波动（0.80×–1.35×、涨跌标签、行情快讯）
// =========================================================================
test('getMarketPriceTable is strictly deterministic, bounded in [0.80, 1.35], and varies across seasons', () => {
  const a = getMarketPriceTable(1979, 4);
  const b = getMarketPriceTable(1979, 4);
  assert.deepEqual(a, b, 'same (year, termIndex) must return identical quotes');
  assert.equal(a.items.length, MARKET_ITEM_IDS.length);
  assert.ok(a.headline.includes('清明'));

  const validLabels = new Set(['行情看涨', '行情平稳', '行情略跌']);
  const seenTrends = new Set();
  const teaByTerm = new Map();

  for (let year = 1978; year <= 1980; year++) {
    for (let term = 0; term < 24; term++) {
      const tbl = getMarketPriceTable(year, term);
      assert.equal(tbl.items.length, 5);
      for (const item of tbl.items) {
        assert.ok(
          item.multiplier >= MARKET_MIN_MULTIPLIER && item.multiplier <= MARKET_MAX_MULTIPLIER,
          `multiplier out of bounds for ${item.id} at ${year}:${term}: ${item.multiplier}`
        );
        assert.ok(validLabels.has(item.trendLabel), `unexpected trendLabel: ${item.trendLabel}`);
        assert.ok(item.unitWp > 0);
        seenTrends.add(item.trendLabel);
        if (year === 1979 && item.id === 'tea') {
          teaByTerm.set(term, item.multiplier);
        }
      }
      assert.ok(tbl.headline && tbl.headline.length > 10);
    }
  }

  // 全年行情应同时出现看涨、平稳与略跌三种状态
  assert.equal(seenTrends.size, 3, `expected all 3 trend labels across seasons, got ${[...seenTrends]}`);

  // 明前/雨前春茶(清明4/谷雨5)均价显著高于严冬淡季(大雪20/冬至21)
  const springTeaAvg = (teaByTerm.get(4) + teaByTerm.get(5)) / 2;
  const winterTeaAvg = (teaByTerm.get(20) + teaByTerm.get(21)) / 2;
  assert.ok(
    springTeaAvg > winterTeaAvg + 0.15,
    `expected spring tea (${springTeaAvg}) > winter tea (${winterTeaAvg})`
  );
});

// =========================================================================
// 3. 口粮安全线硬保护：绝不允许卖到低于口粮安全线
// =========================================================================
test('sellMarketItem strictly enforces grain safety reserve line and never sells below reserve', () => {
  const state = createInitialState();
  state.year = 1979;
  state.termIndex = 3;
  const reserve = getGrainSafetyReserve(state);
  assert.ok(reserve >= 180, `safety reserve should be >= 180, got ${reserve}`);

  // 场景 A：余粮刚好等于安全线 -> 禁止卖出
  state.grain = reserve;
  const blockedAtLine = sellMarketItem(state, 'grain', 10);
  assert.equal(blockedAtLine.ok, false);
  assert.equal(blockedAtLine.reason, 'grain_safety_reserve');
  assert.equal(state.grain, reserve);

  // 场景 B：余粮仅比安全线高 40 斤 -> 试图卖 50 斤被拦截，安全线完好
  state.grain = reserve + 40;
  const blockedOver = sellMarketItem(state, 'grain', 50);
  assert.equal(blockedOver.ok, false);
  assert.equal(blockedOver.reason, 'grain_safety_reserve');
  assert.equal(blockedOver.maxSellable, 40);
  assert.equal(state.grain, reserve + 40);

  // 场景 C：一键全售 ('max') 恰好卖掉 40 斤，保留刚好等于安全线的口粮
  const wpBefore = state.workpoints;
  const soldSafe = sellMarketItem(state, 'grain', 'max');
  assert.equal(soldSafe.ok, true);
  assert.equal(soldSafe.qty, 40);
  assert.equal(state.grain, reserve, 'grain must stop strictly at safety reserve');
  assert.ok(state.workpoints > wpBefore);

  // 场景 D：再卖 1 斤依然被拒绝
  const blockedAgain = sellMarketItem(state, 'grain', 1);
  assert.equal(blockedAgain.ok, false);
  assert.equal(blockedAgain.reason, 'grain_safety_reserve');
  assert.equal(state.grain, reserve);
});

// =========================================================================
// 4. 自由集市摊位溢价（+8%/座，上限 +24%）+ 联产承包责任制（+15%）
// =========================================================================
test('market_stall grants +8% premium per unlocked stall capped at +24%, stacking with contract_responsibility (+15%)', () => {
  function makeStateWithStalls(unlockedCount, previewCount = 0, hasContract = false) {
    const s = createInitialState();
    s.year = 1979;
    s.termIndex = 4;
    s.goods = { flour: 100, oil: 50, baskets: 30 };
    addMarketSpecialtyStock(s, 'tea', 50);
    for (let i = 0; i < unlockedCount; i++) {
      s.tiles.push({ id: `MS_${i}`, kind: 'market_stall', type: 'market_stall', fog: 'unlocked' });
    }
    for (let i = 0; i < previewCount; i++) {
      s.tiles.push({ id: `MSP_${i}`, kind: 'market_stall', type: 'market_stall', fog: 'preview' });
    }
    if (hasContract) s.techs.push('contract_responsibility');
    return s;
  }

  // 摊位计数忽略施工中 preview 摊位，且最高封顶 +24%
  const s0 = makeStateWithStalls(0, 2);
  const s1 = makeStateWithStalls(1, 1);
  const s2 = makeStateWithStalls(2, 0);
  const s3 = makeStateWithStalls(3, 0);
  const s4 = makeStateWithStalls(4, 0);
  const s3Tech = makeStateWithStalls(3, 0, true);

  assert.equal(getMarketStallBonus(s0).pct, 0);
  assert.equal(getMarketStallBonus(s1).pct, 8);
  assert.equal(getMarketStallBonus(s2).pct, 16);
  assert.equal(getMarketStallBonus(s3).pct, 24);
  assert.equal(getMarketStallBonus(s4).pct, 24, 'stall premium must cap at +24% even with 4 stalls');

  // 实测同一节气卖出同量江南绿茶的成交工分递增且 4 座封顶
  const r0 = sellMarketItem(s0, 'tea', 20);
  const r1 = sellMarketItem(s1, 'tea', 20);
  const r2 = sellMarketItem(s2, 'tea', 20);
  const r3 = sellMarketItem(s3, 'tea', 20);
  const r4 = sellMarketItem(s4, 'tea', 20);
  const r3Tech = sellMarketItem(s3Tech, 'tea', 20);

  assert.equal(r0.ok, true);
  assert.ok(r1.workpoints > r0.workpoints, `1 stall (${r1.workpoints}) > 0 stalls (${r0.workpoints})`);
  assert.ok(r2.workpoints > r1.workpoints, `2 stalls (${r2.workpoints}) > 1 stall (${r1.workpoints})`);
  assert.ok(r3.workpoints > r2.workpoints, `3 stalls (${r3.workpoints}) > 2 stalls (${r2.workpoints})`);
  assert.equal(r4.workpoints, r3.workpoints, '4 stalls must match 3 stalls due to +24% cap');
  assert.ok(
    r3Tech.workpoints > r3.workpoints,
    `contract_responsibility (+15%) should raise payout (${r3Tech.workpoints} > ${r3.workpoints})`
  );
  assert.equal(r3Tech.stallBonusPct, 24);
  assert.equal(r3Tech.techBonusPct, 15);
});

// =========================================================================
// 5. 每节气防通胀收购上限 & onMarketTermAdvance 额度重置 + 应急购入防套利
// =========================================================================
test('per-term anti-inflation cap blocks overselling and resets cleanly on onMarketTermAdvance', () => {
  const state = createInitialState();
  state.year = 1979;
  state.termIndex = 5;
  state.goods = { flour: 300, oil: 100, baskets: 80 };

  const oilCap = MARKET_ITEMS.oil.termCap;
  // 卖满本节气菜籽油额度
  const first = sellMarketItem(state, 'oil', oilCap);
  assert.equal(first.ok, true);
  assert.equal(first.remainingCap, 0);

  // 再次卖出被防通胀上限拦截
  const blocked = sellMarketItem(state, 'oil', 5);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'term_cap_reached');
  assert.equal(blocked.remainingCap, 0);

  // 购入应急农家肥满本节气 3 次上限后被拦截
  state.workpoints = 500;
  const manureStart = state.manure;
  for (let i = 0; i < MARKET_SUPPLIES.manure.termCap; i++) {
    const b = buyMarketSupply(state, 'manure');
    assert.equal(b.ok, true);
  }
  assert.equal(state.manure, manureStart + 2 * MARKET_SUPPLIES.manure.termCap);
  const blockedBuy = buyMarketSupply(state, 'manure');
  assert.equal(blockedBuy.ok, false);
  assert.equal(blockedBuy.reason, 'term_cap_reached');

  // 推进至下一节气并触发 onMarketTermAdvance：额度重置、行情刷新
  state.termIndex = 6; // 立夏
  const adv = onMarketTermAdvance(state);
  assert.equal(adv.ok, true);
  assert.equal(adv.termKey, '1979:6');
  assert.ok(adv.headline.includes('立夏'));

  const snapAfter = getMarketSnapshot(state);
  assert.equal(snapAfter.items.find((x) => x.id === 'oil').remainingCap, oilCap);
  assert.equal(snapAfter.supplies.find((x) => x.id === 'manure').remainingCap, MARKET_SUPPLIES.manure.termCap);

  // 重置后可以再次正常买卖
  assert.equal(sellMarketItem(state, 'oil', 10).ok, true);
  assert.equal(buyMarketSupply(state, 'manure').ok, true);
});

test('buyMarketSupply supports emergency_grain, blocks when granary full/low WP, and prevents sell->buy arbitrage', () => {
  const state = createInitialState();
  state.year = 1979;
  state.termIndex = 10;
  state.grain = 120;
  state.grainCap = 1200;
  state.workpoints = 20;

  // 工分不足被拒
  const lowWp = buyMarketSupply(state, 'emergency_grain');
  assert.equal(lowWp.ok, false);
  assert.equal(lowWp.reason, 'insufficient_workpoints');

  // 工分充足时成功购入 +80 斤口粮
  state.workpoints = 200;
  const bought = buyMarketSupply(state, 'emergency_grain');
  assert.equal(bought.ok, true);
  assert.equal(bought.granted.grain, 80);
  assert.equal(state.grain, 200);
  assert.ok(state.workpoints < 200);

  // 粮仓已满时拒绝购入避免浪费工分
  state.grain = state.grainCap;
  const fullRes = buyMarketSupply(state, 'emergency_grain');
  assert.equal(fullRes.ok, false);
  assert.equal(fullRes.reason, 'granary_full');

  // 反套利校验：全年任意节气，满额摊位(+24%)+联产承包(+15%)卖出 80 斤余粮所得工分 < 购入 80 斤应急口粮耗费工分
  for (let term = 0; term < 24; term++) {
    const tbl = getMarketPriceTable(1979, term);
    const grainItem = tbl.items.find((x) => x.id === 'grain');
    const maxSellWpFor80 = Math.round(80 * grainItem.baseWpPerUnit * grainItem.multiplier * (1 + 0.24 + 0.15));
    const buyCostFor80 = tbl.supplyPrices.emergency_grain.costWorkpoints;
    assert.ok(
      buyCostFor80 > maxSellWpFor80,
      `arbitrage detected at term ${term}: buy ${buyCostFor80} <= max sell ${maxSellWpFor80}`
    );
  }
});

// =========================================================================
// 6. 旧存档兼容（无 state.market / 残缺字段）& UI 视图渲染与交互分发
// =========================================================================
test('ensureMarketState and marketView handle legacy saves cleanly and render interactive market panel', () => {
  // 模拟旧存档：完全不含 market 和 goods 字段
  const legacySave = createInitialState();
  delete legacySave.market;
  delete legacySave.goods;
  legacySave.year = 1979;
  legacySave.termIndex = 4;
  legacySave.grain = 600;
  legacySave.workpoints = 180;

  ensureMarketState(legacySave);
  assert.ok(legacySave.market && legacySave.market.version === 1);
  assert.equal(legacySave.market.soldThisTerm.grain, 0);
  assert.equal(legacySave.market.specialtyStock.tea, 0);

  // 初始面板渲染与缓存键
  const keyBefore = getMarketPanelKey(legacySave);
  const htmlBefore = renderMarketPanelHtml(legacySave);

  assert.ok(htmlBefore.includes('青禾自由集市'));
  assert.ok(htmlBefore.includes('最低口粮安全线保护'));
  assert.ok(htmlBefore.includes('集体余粮'));
  assert.ok(htmlBefore.includes('精面粉'));
  assert.ok(htmlBefore.includes('菜籽油'));
  assert.ok(htmlBefore.includes('竹编箩筐'));
  assert.ok(htmlBefore.includes('江南绿茶'));
  assert.ok(htmlBefore.includes('应急农家肥'));
  assert.ok(htmlBefore.includes('应急口粮'));
  assert.ok(htmlBefore.includes('data-market-action="sell"'));
  assert.ok(htmlBefore.includes('data-market-action="buy"'));
  assert.ok(
    htmlBefore.includes('行情看涨') || htmlBefore.includes('行情平稳') || htmlBefore.includes('行情略跌'),
    'panel HTML must render trend labels'
  );

  // 通过统一分发器执行卖出余粮与购入农家肥后，缓存键失效且账本日志上墙
  const sellRes = handleMarketAction(legacySave, { action: 'sell', itemId: 'grain', qty: 50 });
  assert.equal(sellRes.ok, true);
  const buyRes = handleMarketAction(legacySave, { action: 'buy', supplyId: 'manure' });
  assert.equal(buyRes.ok, true);

  const keyAfter = getMarketPanelKey(legacySave);
  assert.notEqual(keyBefore, keyAfter, 'panel key must invalidate after market trade');

  const htmlAfter = renderMarketPanelHtml(legacySave, { mobile: true });
  assert.ok(htmlAfter.includes('is-mobile'));
  assert.ok(htmlAfter.includes('近期集市成交账本'));
  assert.ok(htmlAfter.includes('累计成交 2 笔'));

  // 残缺/损坏的 market 对象同样可平滑修复
  legacySave.market = { soldThisTerm: null, log: 'corrupted' };
  ensureMarketState(legacySave);
  assert.equal(legacySave.market.soldThisTerm.grain, 0);
  assert.ok(Array.isArray(legacySave.market.log));
  assert.equal(MARKET_SUPPLY_IDS.length, 2);
});

// =========================================================================
// 7. S2 三大地标光环实装端到端验证（tractor_station / brick_kiln / market_stall）
// =========================================================================
test('S2 tractor_station aura (+12% growth & yield) and contract_responsibility (+10% yield) work end-to-end', () => {
  const s = createInitialState();
  s.termIndex = 4; // 清明（非冬闲）
  s.grain = 2000;
  s.villagers.forEach((v) => { v.assignedTileId = null; v.stamina = 100; });

  const nearField = {
    id: 'F_NEAR', name: '近机站熟田', kind: 'field', type: 'field', fog: 'unlocked',
    worldX: 0, worldZ: 0, gx: 0, gz: 0, w: 3, d: 3, maxWorkers: 2,
    soilType: 'loam', fertility: 80, moisture: 75, irrigated: true,
    cropId: 'rice', cropProgress: 0, sownIdeal: false, synergies: {}
  };
  const farField = {
    id: 'F_FAR', name: '远机站熟田', kind: 'field', type: 'field', fog: 'unlocked',
    worldX: 30, worldZ: 0, gx: 15, gz: 0, w: 3, d: 3, maxWorkers: 2,
    soilType: 'loam', fertility: 80, moisture: 75, irrigated: true,
    cropId: 'rice', cropProgress: 0, sownIdeal: false, synergies: {}
  };
  const tractorStation = {
    id: 'TS_1', name: '拖拉机农机站', kind: 'tractor_station', type: 'tractor_station', fog: 'unlocked',
    worldX: 12, worldZ: 0, gx: 6, gz: 0, w: 4, d: 4, maxWorkers: 2
  };

  s.tiles = [nearField, farField, tractorStation];
  recomputeSpatialSynergies(s);

  assert.equal(nearField.synergies.tractor, true, '12m <= 18m should activate tractor aura');
  assert.equal(farField.synergies.tractor, true, 'exact 18m boundary should activate tractor aura');

  // 将 farField 移到 31m（距农机站 19m > 18m）验证严格边界
  farField.worldX = 31;
  recomputeSpatialSynergies(s);
  assert.equal(nearField.synergies.tractor, true);
  assert.equal(farField.synergies.tractor, false, '19m > 18m must not activate tractor aura');

  // 单产对比与 breakdown tag 校验
  const bdNear = computeCropYieldBreakdown(s, nearField, CROPS.rice);
  const bdFar = computeCropYieldBreakdown(s, farField, CROPS.rice);
  assert.ok(bdNear.tags.includes('农机站+12%'), `expected tag '农机站+12%' in ${JSON.stringify(bdNear.tags)}`);
  assert.ok(!bdFar.tags.includes('农机站+12%'));
  assert.equal(bdNear.total, Math.round(bdFar.total * 1.12), 'tractor aura should boost yield by +12%');

  // 研发联产承包责任制后，再叠加温和 +10% 单产加成
  s.techs.push('contract_responsibility');
  const bdFarContract = computeCropYieldBreakdown(s, farField, CROPS.rice);
  const bdNearContract = computeCropYieldBreakdown(s, nearField, CROPS.rice);
  assert.ok(bdFarContract.tags.includes('联产承包+10%'));
  assert.ok(bdNearContract.tags.includes('农机站+12%') && bdNearContract.tags.includes('联产承包+10%'));
  assert.ok(bdFarContract.total > bdFar.total, 'contract_responsibility should boost far field yield by +10%');
  assert.ok(bdNearContract.total > bdNear.total, 'contract_responsibility should stack with tractor aura');

  // 真实仿真推进 1 日，校验作物长势严格 +12%
  nearField.cropProgress = 0;
  farField.cropProgress = 0;
  tickDay(s, () => 0.5);
  assert.ok(nearField.cropProgress > 0 && farField.cropProgress > 0);
  const growthRatio = nearField.cropProgress / farField.cropProgress;
  assert.ok(
    Math.abs(growthRatio - 1.12) < 1e-6,
    `expected tractor growth boost ratio 1.12, got ${growthRatio}`
  );
});

test('S2 brick_kiln aura (+18% construction progress) and market_stall aura (+10% field/workshop daily workpoints) work in tickDay', () => {
  // Part A: brick_kiln 16m 施工提速 +18%
  const sKiln = createInitialState();
  sKiln.grain = 3000;
  sKiln.villagers.forEach((v) => { v.assignedTileId = null; v.stamina = 100; v.efficiency = 1.0; v.specialty = null; });

  const kilnUnlocked = {
    id: 'BK_1', name: '社办砖瓦窑', kind: 'brick_kiln', type: 'brick_kiln', fog: 'unlocked',
    worldX: 0, worldZ: 0, gx: 0, gz: 0, w: 4, d: 3, maxWorkers: 3
  };
  const projNear = {
    id: 'P_NEAR', name: '近窑新屋（施工中）', kind: 'dorm', type: 'dorm', fog: 'preview',
    worldX: 14, worldZ: 0, gx: 7, gz: 0, w: 3, d: 3, maxWorkers: 2,
    projectRequired: 200, projectProgress: 0, projectGrainCost: 0
  };
  const projFar = {
    id: 'P_FAR', name: '远窑新屋（施工中）', kind: 'dorm', type: 'dorm', fog: 'preview',
    worldX: 24, worldZ: 0, gx: 12, gz: 0, w: 3, d: 3, maxWorkers: 2,
    projectRequired: 200, projectProgress: 0, projectGrainCost: 0
  };
  sKiln.tiles = [kilnUnlocked, projNear, projFar];
  recomputeSpatialSynergies(sKiln);

  assert.equal(projNear.synergies.kiln, true, '14m <= 16m should activate kiln aura on preview tile');
  assert.equal(projFar.synergies.kiln, false, '24m > 16m must not activate kiln aura');

  assert.equal(assignVillager(sKiln, sKiln.villagers[0].id, 'P_NEAR').ok, true);
  assert.equal(assignVillager(sKiln, sKiln.villagers[1].id, 'P_FAR').ok, true);

  tickDay(sKiln, () => 0.5);
  assert.ok(projNear.projectProgress > 0 && projFar.projectProgress > 0);
  const buildRatio = projNear.projectProgress / projFar.projectProgress;
  assert.ok(
    Math.abs(buildRatio - 1.18) < 1e-6,
    `expected kiln construction boost ratio 1.18, got ${buildRatio}`
  );

  // Part B: market_stall 14m 农田 & 工坊每日劳作工分 +10%
  const sMkt = createInitialState();
  sMkt.termIndex = 4;
  sMkt.grain = 3000;
  sMkt.villagers.forEach((v) => {
    v.assignedTileId = null;
    v.stamina = 100;
    v.efficiency = 1.0;
    v.workpoints = 0;
    v.specialty = null;
  });

  const stall = {
    id: 'MS_A', name: '自由集市摊位', kind: 'market_stall', type: 'market_stall', fog: 'unlocked',
    worldX: 0, worldZ: 0, gx: 0, gz: 0, w: 3, d: 3, maxWorkers: 2
  };
  const nearField = {
    id: 'MF_NEAR', name: '近集市熟田', kind: 'field', type: 'field', fog: 'unlocked',
    worldX: 10, worldZ: 0, gx: 5, gz: 0, w: 3, d: 3, maxWorkers: 2,
    soilType: 'loam', fertility: 80, moisture: 75, irrigated: true,
    cropId: 'rice', cropProgress: 0, sownIdeal: false
  };
  const farField = {
    id: 'MF_FAR', name: '远集市熟田', kind: 'field', type: 'field', fog: 'unlocked',
    worldX: 25, worldZ: 0, gx: 12, gz: 0, w: 3, d: 3, maxWorkers: 2,
    soilType: 'loam', fertility: 80, moisture: 75, irrigated: true,
    cropId: 'rice', cropProgress: 0, sownIdeal: false
  };
  const nearMill = {
    id: 'MM_NEAR', name: '近集市磨坊', kind: 'mill', type: 'mill', fog: 'unlocked',
    worldX: 0, worldZ: 12, gx: 0, gz: 6, w: 3, d: 3, maxWorkers: 2
  };
  const farMill = {
    id: 'MM_FAR', name: '远集市磨坊', kind: 'mill', type: 'mill', fog: 'unlocked',
    worldX: 0, worldZ: 24, gx: 0, gz: 12, w: 3, d: 3, maxWorkers: 2
  };

  sMkt.tiles = [stall, nearField, farField, nearMill, farMill];
  recomputeSpatialSynergies(sMkt);

  assert.equal(nearField.synergies.market, true);
  assert.equal(farField.synergies.market, false);
  assert.equal(nearMill.synergies.market, true);
  assert.equal(farMill.synergies.market, false);

  const [vNearField, vFarField, vNearMill, vFarMill] = sMkt.villagers;
  assignVillager(sMkt, vNearField.id, 'MF_NEAR');
  assignVillager(sMkt, vFarField.id, 'MF_FAR');
  assignVillager(sMkt, vNearMill.id, 'MM_NEAR');
  assignVillager(sMkt, vFarMill.id, 'MM_FAR');

  tickDay(sMkt, () => 0.5);

  const fieldWpRatio = vNearField.workpoints / vFarField.workpoints;
  const millWpRatio = vNearMill.workpoints / vFarMill.workpoints;
  assert.ok(Math.abs(fieldWpRatio - 1.10) < 1e-6, `expected field market WP boost 1.10, got ${fieldWpRatio}`);
  assert.ok(Math.abs(millWpRatio - 1.10) < 1e-6, `expected workshop market WP boost 1.10, got ${millWpRatio}`);
});

// =========================================================================
// 8. P1 抽屉第 4 个 Tab「自由集市」渲染 + 成交交互 + drawerController 音效委托
// =========================================================================
test('P1 drawer exposes 4th market tab, merges getMarketPanelKey, and completes deals via handleMarketAction & drawerController', () => {
  assert.equal(P1_TABS.length, 4);
  assert.ok(P1_TABS.some((t) => t.id === 'market' && t.label === '自由集市'));

  const state = createInitialState();
  state.year = 1979;
  state.termIndex = 4;
  state.grain = 900;
  state.workpoints = 260;
  state.goods = { flour: 30, oil: 15, baskets: 10 };
  ensureMarketState(state);

  let activeTab = 'processing';
  const sw = handleP1Action(state, 'switch-tab', { tab: 'market' }, { setTab: (t) => { activeTab = t; } });
  assert.equal(sw.ok, true);
  assert.equal(activeTab, 'market');

  const keyBefore = getP1PanelKey(state, 'market', false);
  const marketKeyBefore = getMarketPanelKey(state, { mobile: false });
  assert.ok(keyBefore.includes(marketKeyBefore), 'getP1PanelKey must merge getMarketPanelKey');

  const html = renderP1DrawerHtml(state, { activeTab: 'market', mobile: false });
  assert.ok(html.includes('data-tab="market"'));
  assert.ok(html.includes('自由集市'));
  assert.ok(html.includes('青禾自由集市'));
  assert.ok(html.includes('data-market-action="sell"'));
  assert.ok(html.includes('data-market-action="buy"'));

  // 通过 handleMarketAction 完成一笔卖出成交后，P1 缓存键自动失效
  const wpBefore = state.workpoints;
  const deal = handleMarketAction(state, { action: 'sell', itemId: 'grain', qty: 50 });
  assert.equal(deal.ok, true);
  assert.ok(state.workpoints > wpBefore);
  const keyAfter = getP1PanelKey(state, 'market', false);
  assert.notEqual(keyBefore, keyAfter, 'P1 panel key must invalidate after market trade');

  // 通过 drawerController.handleMarketClick 委托触发交易，验证回调保存、刷新与提示链路
  let saved = 0;
  let rendered = 0;
  const feedbackCalls = [];
  const ctrl = createDrawerController({
    getState: () => state,
    saveState: () => { saved += 1; },
    renderHud: () => { rendered += 1; },
    feedback: {
      handleSimAction: (res, opts) => {
        feedbackCalls.push({ res, opts });
        if (res && res.ok !== false && opts && typeof opts.onOk === 'function') {
          opts.onOk(res);
        }
        return Boolean(res && res.ok !== false);
      }
    }
  });

  const fakeBtn = {
    disabled: false,
    dataset: { marketAction: 'buy', supplyId: undefined, marketSupply: 'manure' }
  };
  const handled = ctrl.handleMarketClick({
    target: {
      closest: (sel) => (sel === '[data-market-action]' ? fakeBtn : null)
    }
  });
  assert.equal(handled, true);
  assert.equal(saved, 1);
  assert.equal(rendered, 1);
  assert.equal(feedbackCalls.length, 1);
  assert.equal(feedbackCalls[0].res.ok, true);
});

// =========================================================================
// 9. app.js 读档顺序护栏 + termAdvance.js 真实节气推进触发集市行情刷新 + 音效接线
// =========================================================================
test('app.js runs ensureMarketState before settleOffline, drawerController wires sfx, and tickDay triggers onMarketTermAdvance', () => {
  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/ui/app.js'), 'utf8');
  const drawerCtrlSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/ui/controllers/drawerController.js'), 'utf8');
  const termAdvSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/engine/sim/termAdvance.js'), 'utf8');

  // 1) app.js: ensureMarketState 必须位于 settleOffline 之前
  const ensureMarketIdx = appSrc.indexOf('ensureMarketState(');
  const ensureStoriesIdx = appSrc.indexOf('ensureStoriesState(p);');
  const settleIdx = appSrc.indexOf('settleOffline(state, Date.now());');
  assert.ok(ensureMarketIdx > 0, 'app.js must call ensureMarketState');
  assert.ok(ensureStoriesIdx > 0 && appSrc.indexOf('ensureMarketState(p);') > ensureStoriesIdx);
  assert.ok(settleIdx > ensureMarketIdx, 'ensureMarketState must precede settleOffline in app.js');
  assert.match(appSrc, /drawerCtrl\.handleMarketClick\(e\)/);

  // 2) drawerController.js: 集市交易播放 playMarketDeal，节气盛事领奖播放 playFestivalChime
  assert.match(drawerCtrlSrc, /\[data-market-action\]/);
  assert.match(drawerCtrlSrc, /handleMarketAction\(/);
  assert.match(drawerCtrlSrc, /sfx\.playMarketDeal\(\)/);
  assert.match(drawerCtrlSrc, /sfx\.playFestivalChime\(\)/);

  // 3) termAdvance.js: 节气推进调用 onMarketTermAdvance(state)，真实 tickDay 跨节气自动刷新额度与行情
  assert.match(termAdvSrc, /onMarketTermAdvance\(state\)/);

  const state = createInitialState();
  state.year = 1979;
  state.termIndex = 4; // 清明
  state.dayInTerm = DAYS_PER_TERM; // 下一 tickDay 即触发 advanceTerm -> 谷雨(5)
  state.grain = 1200;
  state.workpoints = 300;
  state.goods = { flour: 50, oil: 50, baskets: 20 };
  ensureMarketState(state);

  const soldBefore = sellMarketItem(state, 'oil', 10);
  assert.equal(soldBefore.ok, true);
  assert.equal(state.market.soldThisTerm.oil, 10);
  assert.equal(state.market.termKey, '1979:4');

  tickDay(state, () => 0.5);

  assert.equal(state.termIndex, 5, 'tickDay at end of term should advance termIndex to 5 (谷雨)');
  assert.equal(state.market.termKey, '1979:5', 'onMarketTermAdvance must update termKey on real advanceTerm');
  assert.equal(state.market.soldThisTerm.oil, 0, 'onMarketTermAdvance must reset soldThisTerm caps');
  assert.ok(state.market.lastBulletin && state.market.lastBulletin.includes('谷雨'));
});

// =========================================================================
// 10. 无循环依赖护栏 + addMarketSpecialtyStock 防 NaN/幂等容错
// =========================================================================
test('market.js breaks circular import via simCore.js and addMarketSpecialtyStock is NaN-safe and idempotent', () => {
  const marketSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/engine/market.js'), 'utf8');
  assert.match(marketSrc, /import\s*\{\s*pushFeedback\s*\}\s*from\s*['"]\.\/sim\/simCore\.js['"]/);
  assert.doesNotMatch(marketSrc, /from\s*['"]\.\/simulation\.js['"]/);

  assert.equal(CROPS.tea.specialtyKey, 'tea');
  assert.equal(CROPS.tea.specialtyGoodId, 'tea');
  assert.ok(CROPS.tea.terraceBonus > 1.0);
  assert.ok(CROPS.tea.workpointsBonus > 1.0);

  // 空对象/无效状态容错
  assert.equal(addMarketSpecialtyStock(null, 'tea', 10).ok, false);

  // 自动初始化缺失的 state.market 并拦截 NaN / 负数 / 0 / Infinity / 非法物资
  const s = createInitialState();
  delete s.market;
  const r1 = addMarketSpecialtyStock(s, 'tea', 12);
  assert.equal(r1.ok, true);
  assert.equal(r1.added, 12);
  assert.equal(r1.stock, 12);
  assert.equal(s.market.specialtyStock.tea, 12);

  for (const badQty of [0, -5, NaN, Infinity, -Infinity, 'abc', undefined]) {
    const rBad = addMarketSpecialtyStock(s, 'tea', badQty);
    assert.equal(rBad.ok, false);
    assert.equal(rBad.added, 0);
    assert.equal(rBad.stock, 12);
    assert.equal(s.market.specialtyStock.tea, 12);
  }
  assert.equal(addMarketSpecialtyStock(s, 'grain', 10).ok, false);
  assert.equal(addMarketSpecialtyStock(s, 'unknown_good', 10).ok, false);

  // 即使原库存被脏数据污染成 NaN，也能自动清洗并安全入库
  s.market.specialtyStock.tea = Number.NaN;
  const rRecovered = addMarketSpecialtyStock(s, 'tea', 7);
  assert.equal(rRecovered.ok, true);
  assert.equal(rRecovered.stock, 7);
  assert.equal(Number.isFinite(s.market.specialtyStock.tea), true);
});

// =========================================================================
// 11. 江南绿茶在梯田/北岭与平地收获直入 specialtyStock.tea + terraceBonus 拆解标签 + 反馈提示
// =========================================================================
test('harvesting tea applies terraceBonus on terrace/north_hill, deposits specialtyStock.tea, and pushes feedback', () => {
  const s = createInitialState();
  s.year = 1979;
  s.termIndex = 4; // 清明（适期明前茶）
  s.morale = 76;
  delete s.market; // 验证收获时自动容错初始化 state.market

  const flatField = {
    id: 'F_FLAT', name: '平地茶园', kind: 'field', type: 'field', fog: 'unlocked',
    soilType: 'loam', fertility: 80, moisture: 75, irrigated: true,
    cropId: 'tea', cropProgress: 100, sownIdeal: true, synergies: {}
  };
  const terraceField = {
    id: 'F_TERRACE', name: '北岭梯田茶园', kind: 'field', type: 'terrace', fog: 'unlocked',
    soilType: 'terrace', fertility: 80, moisture: 75, irrigated: true,
    cropId: 'tea', cropProgress: 100, sownIdeal: true, synergies: {}
  };
  const northHillField = {
    id: 'F_NORTH_HILL', name: '北岭坡茶地', kind: 'field', type: 'field', fog: 'unlocked',
    soilType: 'loam', terrain: 'north_hill', fertility: 80, moisture: 75, irrigated: true,
    cropId: 'tea', cropProgress: 100, sownIdeal: true, synergies: {}
  };
  s.tiles = [s.tiles[0], flatField, terraceField, northHillField];

  // 产量拆解校验：梯田与 north_hill 生效 terraceBonus (+20%) 并写入拆解标签，平地不生效
  const bdFlat = computeCropYieldBreakdown(s, flatField, CROPS.tea);
  const bdTerrace = computeCropYieldBreakdown(s, terraceField, CROPS.tea);
  const bdNorthHill = computeCropYieldBreakdown(s, northHillField, CROPS.tea);

  assert.ok(!bdFlat.tags.some((t) => t.startsWith('梯田+')), `flat field should not have terrace tag: ${bdFlat.tags}`);
  assert.ok(bdTerrace.tags.includes('梯田+20%'), `terrace field must include 梯田+20%: ${bdTerrace.tags}`);
  assert.ok(bdNorthHill.tags.includes('梯田+20%'), `north_hill field must include 梯田+20%: ${bdNorthHill.tags}`);
  assert.equal(bdTerrace.total, Math.round(bdFlat.total * CROPS.tea.terraceBonus));
  assert.equal(bdNorthHill.total, bdTerrace.total);

  // 平地收获直入 specialtyStock.tea
  const yFlat = harvestField(s, flatField);
  assert.equal(yFlat, bdFlat.total);
  const stockAfterFlat = s.market && s.market.specialtyStock ? s.market.specialtyStock.tea : 0;
  assert.ok(stockAfterFlat >= 10, `expected flat tea harvest to add >= 10 tea stock, got ${stockAfterFlat}`);
  assert.ok(
    s.recentFeedback.some((f) => f.type === 'market_specialty' && f.text.includes('绿茶入集市特产库')),
    'recentFeedback must contain 绿茶入集市特产库 notice'
  );
  assert.ok(s.lastToast.includes('绿茶入集市特产库'), `lastToast should mention 绿茶入集市特产库: ${s.lastToast}`);

  // 梯田收获获得更高单产与更多绿茶特产库存
  const yTerrace = harvestField(s, terraceField);
  assert.equal(yTerrace, bdTerrace.total);
  const terraceAdded = s.market.specialtyStock.tea - stockAfterFlat;
  assert.ok(terraceAdded > stockAfterFlat, `terrace tea stock (${terraceAdded}) should exceed flat (${stockAfterFlat})`);
  assert.equal(Number.isFinite(s.grain), true);
  assert.equal(Number.isFinite(s.workpoints), true);
  assert.equal(Number.isFinite(s.market.specialtyStock.tea), true);
});

// =========================================================================
// 12. 绿茶 workpointsBonus（收获 + 日常采茶）与集市出售绿茶回流工分闭环（零 NaN）
// =========================================================================
test('tea workpointsBonus boosts both harvest and daily labor WP, and selling harvested tea closes market loop with zero NaN', () => {
  // Part A: 收获工分 & 日常采茶劳作工分严格按 workpointsBonus (1.45×) 生效
  const s = createInitialState();
  s.year = 1979;
  s.termIndex = 4; // 清明
  s.grain = 2000;
  s.workpoints = 0;
  s.villagers.forEach((v) => {
    v.assignedTileId = null;
    v.stamina = 100;
    v.efficiency = 1.0;
    v.workpoints = 0;
    v.specialty = null;
  });

  const teaField = {
    id: 'FT_1', name: '采茶田', kind: 'field', type: 'field', fog: 'unlocked',
    worldX: 0, worldZ: 0, gx: 0, gz: 0, w: 3, d: 3, maxWorkers: 2,
    soilType: 'loam', fertility: 80, moisture: 75, irrigated: true,
    cropId: 'tea', cropProgress: 0, sownIdeal: false, synergies: {}
  };
  const riceField = {
    id: 'FR_1', name: '常规稻田', kind: 'field', type: 'field', fog: 'unlocked',
    worldX: 20, worldZ: 0, gx: 10, gz: 0, w: 3, d: 3, maxWorkers: 2,
    soilType: 'loam', fertility: 80, moisture: 75, irrigated: true,
    cropId: 'rice', cropProgress: 0, sownIdeal: false, synergies: {}
  };
  s.tiles = [s.tiles[0], teaField, riceField];

  const [vTea, vRice] = s.villagers;
  assert.equal(assignVillager(s, vTea.id, teaField.id).ok, true);
  assert.equal(assignVillager(s, vRice.id, riceField.id).ok, true);

  tickDay(s, () => 0.5);
  assert.ok(vTea.workpoints > 0 && vRice.workpoints > 0);
  const dailyRatio = vTea.workpoints / vRice.workpoints;
  assert.ok(
    Math.abs(dailyRatio - CROPS.tea.workpointsBonus) < 1e-6,
    `expected daily tea labor WP ratio ${CROPS.tea.workpointsBonus}, got ${dailyRatio}`
  );

  // 收获工分对比：同地块无其他加成时，绿茶收获工分按 workpointsBonus 放大
  s.workpoints = 0;
  const wpBeforeTeaHarvest = s.workpoints;
  const teaYield = harvestField(s, teaField);
  const teaHarvestWp = s.workpoints - wpBeforeTeaHarvest;
  const expectedBaseWp = Math.max(3, Math.round(teaYield * 0.016));
  assert.equal(teaHarvestWp, Math.round(expectedBaseWp * CROPS.tea.workpointsBonus));
  assert.ok(teaHarvestWp > expectedBaseWp, `tea harvest WP (${teaHarvestWp}) should exceed baseline (${expectedBaseWp})`);

  // Part B: 收获入库的绿茶在自由集市可见可售，工分正常回流且受每节气防通胀上限约束、零 NaN
  const snapBefore = getMarketSnapshot(s);
  const teaItem = snapBefore.items.find((x) => x.id === 'tea');
  assert.ok(teaItem);
  assert.equal(teaItem.owned, s.market.specialtyStock.tea);
  assert.ok(teaItem.owned > 0 && teaItem.canSell === true);

  // 模拟一次售出全部刚收获的绿茶
  const wpBeforeSell = s.workpoints;
  const soldQtyExpected = teaItem.owned;
  const sellRes = sellMarketItem(s, 'tea', 'max');
  assert.equal(sellRes.ok, true);
  assert.equal(sellRes.qty, soldQtyExpected);
  assert.ok(sellRes.workpoints > 0);
  assert.equal(s.workpoints, wpBeforeSell + sellRes.workpoints);
  assert.equal(s.market.specialtyStock.tea, 0);
  assert.equal(s.market.soldThisTerm.tea, soldQtyExpected);
  assert.equal(Number.isFinite(s.workpoints), true);

  // 防通胀上限校验：补货超过本节气上限后仅可售至 termCap，超额被拒
  const remainingCap = MARKET_ITEMS.tea.termCap - s.market.soldThisTerm.tea;
  addMarketSpecialtyStock(s, 'tea', remainingCap + 20);
  const overCap = sellMarketItem(s, 'tea', remainingCap + 5);
  assert.equal(overCap.ok, false);
  assert.equal(overCap.reason, 'term_cap_reached');

  // 即使 workpoints 曾异常为 NaN，售出绿茶后回流工分仍为有限正数
  s.workpoints = Number.NaN;
  const sellCapRes = sellMarketItem(s, 'tea', remainingCap);
  assert.equal(sellCapRes.ok, true);
  assert.equal(Number.isFinite(s.workpoints), true);
  assert.ok(s.workpoints >= sellCapRes.workpoints);
  assert.equal(s.market.soldThisTerm.tea, MARKET_ITEMS.tea.termCap);
});

