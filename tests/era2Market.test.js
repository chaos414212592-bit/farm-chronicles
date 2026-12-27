import test from 'node:test';
import assert from 'node:assert/strict';

import { CROPS, getUnlockedCrops } from '../src/data/crops.js';
import { STAGE1_TECHS } from '../src/data/tech.js';
import { createInitialState } from '../src/data/initialState.js';
import { ICON_NAMES } from '../src/ui/icons.js';
import { plantCrop, harvestField, researchTech } from '../src/engine/simulation.js';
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
