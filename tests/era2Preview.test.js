import test from 'node:test';
import assert from 'node:assert/strict';

import { CROPS, getUnlockedCrops } from '../src/data/crops.js';
import { STAGE1_TECHS } from '../src/data/tech.js';
import { createInitialState } from '../src/data/initialState.js';
import { ICON_NAMES } from '../src/ui/icons.js';
import {
  ERA2_META,
  ERA2_PILLARS,
  ERA2_CONTRACT_RULES,
  ERA2_CASH_CROPS,
  ERA2_TECH_BLUEPRINTS,
  ERA2_MARKET_GOODS,
  ERA2_MARKET_SHOCKS,
  ERA2_CARRYOVER_RULES,
  ERA2_BADGES,
  createHouseholdPlotContract,
  settleContractHarvest,
  simulateFreeMarketPrices,
  getMarketQuote,
  calculateEra2Carryover,
  evaluateEra2Badges,
  getEra2PreviewSummary
} from '../src/data/era2Preview.js';
import { plantCrop, researchTech, harvestField, getMilestones, getGuideStep } from '../src/engine/simulation.js';
import { getVillageChronicleHighlights } from '../src/engine/sim/milestoneCheck.js';
import { ensureLegacyState } from '../src/engine/legacy.js';
import {
  renderP2DrawerHtml,
  renderEra2RoadmapSection,
  renderVillageChronicleBadgesSection,
  getP2PanelKey
} from '../src/ui/p2Views.js';

// =========================================================================
// 1. 新增 2 种过渡作物与 2 项过渡科技合法性 + 原有数值零波动校验
// =========================================================================
test('CROPS expands to 8 with rapeseed, sweet_potato & tea while preserving original 5 crops', () => {
  const ids = Object.keys(CROPS);
  assert.equal(ids.length, 8);
  assert.ok(CROPS.rapeseed, 'missing rapeseed crop');
  assert.ok(CROPS.sweet_potato, 'missing sweet_potato crop');
  assert.ok(CROPS.tea, 'missing tea crop');

  // 原有 5 种作物核心数值严格保持不变
  assert.equal(CROPS.wheat.baseYield, 340);
  assert.equal(CROPS.dwarf_wheat.baseYield, 410);
  assert.equal(CROPS.rice.baseYield, 400);
  assert.equal(CROPS.hybrid_rice.baseYield, 560);
  assert.equal(CROPS.soybean.baseYield, 170);
  assert.equal(CROPS.soybean.fertilityDelta, 18);

  // 新作物字段完整且合法
  assert.equal(CROPS.rapeseed.unlockedByDefault, false);
  assert.equal(CROPS.rapeseed.requiresTech, 'rapeseed_oil_breed');
  assert.equal(CROPS.rapeseed.isWinterHardy, true);
  assert.ok(CROPS.rapeseed.baseYield > 0 && CROPS.rapeseed.growthTerms > 0);

  assert.equal(CROPS.sweet_potato.unlockedByDefault, true);
  assert.equal(CROPS.sweet_potato.isWinterHardy, false);
  assert.ok(CROPS.sweet_potato.waterNeed < 0.8, 'sweet_potato should be drought-tolerant with low waterNeed');
  assert.ok(CROPS.sweet_potato.droughtResist > 0);

  assert.equal(CROPS.tea.unlockedByDefault, true);
  assert.equal(CROPS.tea.isWinterHardy, false);
  assert.equal(CROPS.tea.cashCrop, true);
  assert.ok(CROPS.tea.baseYield > 0 && CROPS.tea.growthTerms > 0);

  // getUnlockedCrops 按科技过滤准确
  const baseUnlocked = getUnlockedCrops([]).map((c) => c.id);
  assert.ok(baseUnlocked.includes('sweet_potato'));
  assert.ok(baseUnlocked.includes('tea'));
  assert.ok(!baseUnlocked.includes('rapeseed'));

  const withOilBreed = getUnlockedCrops(['rapeseed_oil_breed']).map((c) => c.id);
  assert.ok(withOilBreed.includes('rapeseed'));
});

test('STAGE1_TECHS expands to 9 with valid prereqs, icons, and unchanged S1 milestones', () => {
  assert.equal(STAGE1_TECHS.length, 9);
  const byId = new Map(STAGE1_TECHS.map((t) => [t.id, t]));

  // 原有关键通关科技成本严格不变
  assert.equal(byId.get('dwarf_wheat').costGrain, 380);
  assert.equal(byId.get('dwarf_wheat').costWorkpoints, 640);
  assert.equal(byId.get('hybrid_rice').costGrain, 500);
  assert.equal(byId.get('hybrid_rice').costWorkpoints, 1010);

  // 新增过渡与农政科技
  const rapeTech = byId.get('rapeseed_oil_breed');
  const plasticTech = byId.get('plastic_greenhouse');
  const contractTech = byId.get('contract_responsibility');
  assert.ok(rapeTech, 'missing rapeseed_oil_breed');
  assert.ok(plasticTech, 'missing plastic_greenhouse');
  assert.ok(contractTech, 'missing contract_responsibility');
  assert.equal(rapeTech.requiresTech, 'dwarf_wheat');
  assert.equal(rapeTech.requiresKind, 'research');
  assert.equal(plasticTech.requiresTech, 'diesel_well');
  assert.equal(plasticTech.requiresKind, 'research');
  assert.equal(contractTech.costGrain, 220);
  assert.equal(contractTech.costWorkpoints, 420);

  // 所有科技图标均存在于 icons.js 且 ID 唯一
  const iconSet = new Set(ICON_NAMES);
  assert.equal(byId.size, STAGE1_TECHS.length);
  for (const tech of STAGE1_TECHS) {
    assert.ok(iconSet.has(tech.icon), `tech ${tech.id} uses unknown icon ${tech.icon}`);
    assert.ok(tech.costGrain > 0 && tech.costWorkpoints > 0);
  }
});

test('Simulation supports researching new bridge techs and planting/harvesting rapeseed & sweet_potato', () => {
  const state = createInitialState();
  state.grain = 1600;
  state.workpoints = 3000;
  state.tiles.push({
    id: 'R_TEST',
    name: '赤脚农技站',
    kind: 'research',
    type: 'research',
    fog: 'unlocked',
    maxWorkers: 2
  });
  const field = state.tiles.find((t) => t.kind === 'field' && t.fog === 'unlocked');
  assert.ok(field);

  // 1) 未研发 rapeseed_oil_breed 前不可种油菜
  state.termIndex = 15; // 秋分
  const blocked = plantCrop(state, field.id, 'rapeseed');
  assert.equal(blocked.ok, false);

  // 2) 未研 dwarf_wheat 时研发 rapeseed_oil_breed 被前置拦截
  assert.equal(researchTech(state, 'rapeseed_oil_breed').ok, false);
  state.techs.push('dwarf_wheat', 'diesel_well');

  // 3) 依次成功研发 2 项过渡农技
  assert.equal(researchTech(state, 'rapeseed_oil_breed').ok, true);
  assert.equal(researchTech(state, 'plastic_greenhouse').ok, true);
  assert.ok(state.techs.includes('rapeseed_oil_breed'));
  assert.ok(state.techs.includes('plastic_greenhouse'));

  // 4) 研发后成功秋播油菜并收获
  const sowRape = plantCrop(state, field.id, 'rapeseed');
  assert.equal(sowRape.ok, true);
  assert.equal(field.cropId, 'rapeseed');
  assert.equal(field.sownIdeal, true);
  const rapeYield = harvestField(state, field);
  assert.ok(rapeYield > 150, `expected valid rapeseed harvest, got ${rapeYield}`);

  // 5) 抗旱红薯：严冬禁播，谷雨适期可播可收
  state.termIndex = 20; // 大雪
  assert.equal(plantCrop(state, field.id, 'sweet_potato').ok, false);
  state.termIndex = 5; // 谷雨
  const sowSp = plantCrop(state, field.id, 'sweet_potato');
  assert.equal(sowSp.ok, true);
  assert.equal(field.sownIdeal, true);
  const spYield = harvestField(state, field);
  assert.ok(spYield > 150, `expected valid sweet_potato harvest, got ${spYield}`);
});

// =========================================================================
// 2. S2 数据结构完整性 & 家庭联产承包合同结算
// =========================================================================
test('ERA2 blueprint data structures are complete and consistent', () => {
  assert.equal(ERA2_META.code, 'S2');
  assert.equal(ERA2_META.startYear, 1979);
  assert.equal(ERA2_META.endYear, 1992);
  assert.equal(ERA2_META.milestoneTargetCash, 10000);
  assert.equal(ERA2_PILLARS.length, 4);
  assert.equal(ERA2_CONTRACT_RULES.plotTiers.length, 3);
  assert.equal(
    +(ERA2_CONTRACT_RULES.stateQuotaRatio + ERA2_CONTRACT_RULES.collectiveRetentionRatio + ERA2_CONTRACT_RULES.householdKeepRatio).toFixed(2),
    1.0
  );
  assert.ok(ERA2_CASH_CROPS.length >= 4);
  assert.ok(ERA2_TECH_BLUEPRINTS.length >= 6);
  assert.ok(ERA2_MARKET_GOODS.length >= 6);
  assert.ok(Object.keys(ERA2_MARKET_SHOCKS).length >= 3);
  assert.ok(ERA2_CARRYOVER_RULES.length >= 5);

  // 桥梁作物与桥梁科技 ID 必须与主数据严格一致
  for (const c of ERA2_CASH_CROPS.filter((x) => x.status === 'playable_bridge')) {
    assert.ok(CROPS[c.id], `bridge crop ${c.id} missing in CROPS`);
  }
  const techIds = new Set(STAGE1_TECHS.map((t) => t.id));
  for (const t of ERA2_TECH_BLUEPRINTS.filter((x) => x.status === 'playable_bridge')) {
    assert.ok(techIds.has(t.id), `bridge tech ${t.id} missing in STAGE1_TECHS`);
  }
});

test('Household contract creation and harvest settlement follow quota -> collective -> household surplus order', () => {
  const paddyContract = createHouseholdPlotContract(
    { id: 'P1', soilType: 'paddy', fertility: 80, irrigated: true },
    { year: 1980 }
  );
  const terraceContract = createHouseholdPlotContract(
    { id: 'T1', soilType: 'terrace', fertility: 60, irrigated: false },
    { year: 1980 }
  );
  assert.equal(paddyContract.tierId, 'paddy_prime');
  assert.equal(terraceContract.tierId, 'terrace_upland');
  assert.ok(paddyContract.stateQuota > terraceContract.stateQuota);

  // 丰收超产：足额交完国家+集体，超产全部归农户并获平价票
  const bumper = settleContractHarvest(paddyContract, 560);
  assert.equal(bumper.quotaFulfilled, true);
  assert.equal(bumper.shortfall, 0);
  assert.equal(bumper.stateDelivered, paddyContract.stateQuota);
  assert.equal(bumper.collectiveDelivered, paddyContract.collectiveRetention);
  assert.equal(bumper.householdSurplus, 560 - paddyContract.totalObligation);
  assert.ok(bumper.couponsEarned >= 1);
  assert.equal(bumper.penalty, null);

  // 灾年欠交：触发软失败惩罚与缺口记录
  const shortfall = settleContractHarvest(paddyContract, 100);
  assert.equal(shortfall.quotaFulfilled, false);
  assert.ok(shortfall.shortfall > 0);
  assert.equal(shortfall.householdSurplus, 0);
  assert.equal(shortfall.couponsEarned, 0);
  assert.ok(shortfall.penalty && shortfall.penalty.reputationLoss === 20);
});

// =========================================================================
// 3. 镇上自由市集价格波动模拟器
// =========================================================================
test('simulateFreeMarketPrices is deterministic, bounded, season-sensitive, and responds to shocks', () => {
  const winterA = simulateFreeMarketPrices({ year: 1985, termIndex: 21, reputation: 70, seed: 1979 });
  const winterB = simulateFreeMarketPrices({ year: 1985, termIndex: 21, reputation: 70, seed: 1979 });
  assert.deepEqual(winterA, winterB, 'market simulator must be strictly deterministic');
  assert.equal(winterA.isMarketDay, true); // 冬至(21) 为单数节气大集日

  // 所有报价必须严格落在 [minMultiplier, maxMultiplier] 区间
  for (const item of ERA2_MARKET_GOODS) {
    const q = winterA.goods.find((g) => g.id === item.id);
    assert.ok(q, `missing quote for ${item.id}`);
    assert.ok(q.multiplier >= item.minMultiplier && q.multiplier <= item.maxMultiplier);
    assert.ok(q.marketPrice > 0);
  }

  // 反季鲜菜冬季价显著高于盛夏露地丰产价
  const summer = simulateFreeMarketPrices({ year: 1985, termIndex: 9, reputation: 70, seed: 1979 });
  const winterVegWinter = winterA.goods.find((g) => g.id === 'winter_veg');
  const winterVegSummer = summer.goods.find((g) => g.id === 'winter_veg');
  assert.ok(
    winterVegWinter.marketPrice > winterVegSummer.marketPrice * 1.6,
    `expected winter_veg winter (${winterVegWinter.marketPrice}) >> summer (${winterVegSummer.marketPrice})`
  );

  // 冲击事件：年关抢购拉高菜籽油，丰收卖粮难压低稻谷价
  const rushOil = getMarketQuote('rapeseed_oil', { year: 1985, termIndex: 23, eventShock: 'spring_festival_rush' });
  const normalOil = getMarketQuote('rapeseed_oil', { year: 1985, termIndex: 23 });
  assert.ok(rushOil.marketPrice >= normalOil.marketPrice);

  const glutRice = getMarketQuote('grain_rice', { year: 1985, termIndex: 15, eventShock: 'bumper_glut' });
  const normalRice = getMarketQuote('grain_rice', { year: 1985, termIndex: 15 });
  assert.ok(glutRice.marketPrice <= normalRice.marketPrice);
  assert.equal(getMarketQuote('nonexistent_good'), null);
});

// =========================================================================
// 4. 跨时代传承计算器 & p2Views 时代传承页 S2 前瞻路线卡渲染
// =========================================================================
test('calculateEra2Carryover scales readiness and starting assets from early to victory state', () => {
  const early = createInitialState();
  ensureLegacyState(early, null);
  const earlyCalc = calculateEra2Carryover(early);
  assert.equal(earlyCalc.readinessPct, 0);
  assert.equal(earlyCalc.tier, '蓄势待发');
  assert.ok(earlyCalc.carryoverAssets.startingCashYuan >= 120);
  assert.ok(earlyCalc.carryoverAssets.fertilizerCoupons >= 2);

  // 后期通关 + 双过渡农技 + 红旗 + 二世传承 -> 100% 全面启航
  const late = createInitialState();
  ensureLegacyState(late, null);
  late.year = 1977;
  late.victoryAchieved = true;
  late.grain = 2400;
  late.workpoints = 1800;
  late.reputation = 92;
  late.redFlags = 3;
  late.techs = ['iron_tools', 'dwarf_wheat', 'hybrid_rice', 'diesel_well', 'rapeseed_oil_breed', 'plastic_greenhouse'];
  late.legacy.generation = 2;
  late.legacy.lifetimePoints = 120;

  const lateCalc = calculateEra2Carryover(late);
  assert.equal(lateCalc.readinessPct, 100);
  assert.equal(lateCalc.tier, '全面启航');
  assert.ok(lateCalc.carryoverAssets.startingCashYuan > earlyCalc.carryoverAssets.startingCashYuan);
  assert.ok(lateCalc.carryoverAssets.fertilizerCoupons > earlyCalc.carryoverAssets.fertilizerCoupons);
  assert.ok(lateCalc.carryoverAssets.creditLimitYuan > earlyCalc.carryoverAssets.creditLimitYuan);
  assert.equal(lateCalc.carryoverAssets.unlockedBridgeTechs.length, 2);
});

test('p2Views renders S2 roadmap card inside legacy tab and invalidates cache key on bridge tech research', () => {
  const state = createInitialState();
  ensureLegacyState(state, null);

  const keyBefore = getP2PanelKey(state, 'legacy', false);
  const htmlBefore = renderP2DrawerHtml(state, { activeTab: 'legacy', mobile: false });
  assert.ok(htmlBefore.includes('第二时代前瞻 · 1979–1992 联产承包与自由市集'));
  assert.ok(htmlBefore.includes('家庭联产承包责任制'));
  assert.ok(htmlBefore.includes('镇上自由市集行情预演'));
  assert.ok(htmlBefore.includes('江淮油菜'));
  assert.ok(htmlBefore.includes('抗旱红薯'));
  assert.ok(htmlBefore.includes('跨时代传承继承率与起步资产预估'));
  assert.ok(htmlBefore.includes('蓄势待发'));

  // 研发过渡农技后，缓存键失效且卡片反映最新状态
  state.techs.push('dwarf_wheat', 'rapeseed_oil_breed');
  const keyAfter = getP2PanelKey(state, 'legacy', false);
  assert.notEqual(keyBefore, keyAfter);

  const summary = getEra2PreviewSummary(state);
  assert.equal(summary.crops.find((c) => c.id === 'rapeseed').unlockedNow, true);

  const cardHtml = renderEra2RoadmapSection(state);
  assert.ok(cardHtml.includes('过渡农技已研 1/2'));
  assert.ok(cardHtml.includes('本周目可种'));
});

// =========================================================================
// 5. S2 时代特色勋章（5 枚逐项解锁）与零副作用兼容性
// =========================================================================
test('ERA2_BADGES defines 5 valid badges and evaluateEra2Badges unlocks each item accurately', () => {
  assert.equal(ERA2_BADGES.length, 5);
  const iconSet = new Set(ICON_NAMES);
  const idSet = new Set();
  for (const b of ERA2_BADGES) {
    assert.ok(!idSet.has(b.id), `duplicate badge id: ${b.id}`);
    idSet.add(b.id);
    assert.ok(iconSet.has(b.icon), `badge ${b.id} uses unknown icon ${b.icon}`);
    assert.ok(b.title && b.eraTag && b.conditionText && b.flavor);
    assert.ok(b.target >= 1);
  }

  // 空/旧档兼容：零报错且 0/5
  const emptyEval = evaluateEra2Badges(null);
  assert.equal(emptyEval.unlockedCount, 0);
  assert.equal(emptyEval.total, 5);
  assert.equal(emptyEval.completionPct, 0);

  const state = createInitialState();
  state.grain = 2000;
  state.workpoints = 3000;
  state.termIndex = 5; // 谷雨

  const findBadge = (res, id) => res.badges.find((b) => b.id === id);

  // 初始状态 0/5
  const r0 = evaluateEra2Badges(state);
  assert.equal(r0.unlockedCount, 0);
  assert.equal(r0.total, 5);
  assert.ok(r0.badges.every((b) => b.unlocked === false && b.progress === 0 && b.target === 1 && typeof b.summary === 'string'));

  // 1) 「茶香满坡」：熟田种植江南绿茶解锁
  const field = state.tiles.find((t) => t.kind === 'field' && t.fog === 'unlocked');
  assert.equal(plantCrop(state, field.id, 'tea').ok, true);
  const r1 = evaluateEra2Badges(state);
  assert.equal(r1.unlockedCount, 1);
  assert.equal(findBadge(r1, 'tea_slope_fragrance').unlocked, true);
  assert.equal(findBadge(r1, 'tea_slope_fragrance').progress, 1);
  assert.ok(findBadge(r1, 'tea_slope_fragrance').summary.includes('茶田'));

  // 仅持有绿茶库存/历史销量亦可解锁「茶香满坡」
  const stockOnlyState = createInitialState();
  stockOnlyState.market = { specialtyStock: { tea: 12 }, soldLifetime: { tea: 0 }, totalTrades: 0 };
  assert.equal(findBadge(evaluateEra2Badges(stockOnlyState), 'tea_slope_fragrance').unlocked, true);

  // 2) 「集市活水」：完成集市成交或建成自由集市摊位均可解锁
  state.market = { specialtyStock: { tea: 0 }, soldLifetime: { tea: 0 }, totalTrades: 1 };
  const r2a = evaluateEra2Badges(state);
  assert.equal(r2a.unlockedCount, 2);
  assert.equal(findBadge(r2a, 'market_living_water').unlocked, true);
  assert.ok(findBadge(r2a, 'market_living_water').summary.includes('1 笔'));

  state.tiles.push({ id: 'M_TEST', name: '自由集市摊位', kind: 'market_stall', type: 'market_stall', fog: 'unlocked' });
  const r2b = evaluateEra2Badges(state);
  assert.equal(findBadge(r2b, 'market_living_water').unlocked, true);
  assert.ok(findBadge(r2b, 'market_living_water').summary.includes('摊位 1 座'));

  // 3) 「红砖新瓦」：在建 preview 不解锁，落成 unlocked 解锁
  const kiln = { id: 'K_TEST', name: '社办砖瓦窑', kind: 'brick_kiln', type: 'brick_kiln', fog: 'preview' };
  state.tiles.push(kiln);
  const r3Preview = evaluateEra2Badges(state);
  assert.equal(findBadge(r3Preview, 'red_brick_new_tile').unlocked, false);
  assert.ok(findBadge(r3Preview, 'red_brick_new_tile').summary.includes('施工中'));

  kiln.fog = 'unlocked';
  const r3Done = evaluateEra2Badges(state);
  assert.equal(r3Done.unlockedCount, 3);
  assert.equal(findBadge(r3Done, 'red_brick_new_tile').unlocked, true);
  assert.equal(findBadge(r3Done, 'red_brick_new_tile').progress, 1);

  // 4) 「铁牛下田」：在建 preview 不解锁，落成 unlocked 解锁
  const station = { id: 'TS_TEST', name: '拖拉机农机站', kind: 'tractor_station', type: 'tractor_station', fog: 'preview' };
  state.tiles.push(station);
  assert.equal(findBadge(evaluateEra2Badges(state), 'iron_ox_in_field').unlocked, false);
  station.fog = 'unlocked';
  const r4Done = evaluateEra2Badges(state);
  assert.equal(r4Done.unlockedCount, 4);
  assert.equal(findBadge(r4Done, 'iron_ox_in_field').unlocked, true);

  // 5) 「联产先声」：研发联产承包责任制科技解锁 -> 5/5 满额
  state.tiles.push({ id: 'R_TEST', name: '赤脚农技站', kind: 'research', type: 'research', fog: 'unlocked', maxWorkers: 2 });
  state.techs.push('dwarf_wheat', 'hybrid_rice');
  assert.equal(researchTech(state, 'contract_responsibility').ok, true);
  const r5Done = evaluateEra2Badges(state);
  assert.equal(r5Done.unlockedCount, 5);
  assert.equal(r5Done.total, 5);
  assert.equal(r5Done.completionPct, 100);
  assert.equal(findBadge(r5Done, 'contract_herald').unlocked, true);
  assert.equal(r5Done.unlockedIds.length, 5);

  // getEra2PreviewSummary 同步携带 badges 评估
  const preview = getEra2PreviewSummary(state);
  assert.equal(preview.badges.unlockedCount, 5);
  assert.equal(preview.badges.total, 5);
});

// =========================================================================
// 6. 本局年度经营年鉴 getVillageChronicleHighlights 汇总与零副作用校验
// =========================================================================
test('getVillageChronicleHighlights aggregates metrics safely with zero side effects and preserves milestone exports', () => {
  // 1) 极简旧档 / 冻结对象零副作用验证
  const frozenLegacySave = Object.freeze({
    year: 1970,
    seasonGrainHarvested: 420,
    goods: Object.freeze({ flour: 15, oil: 5 }),
    villagers: Object.freeze([
      Object.freeze({ id: 'v1', name: '陈大柱' }),
      Object.freeze({ id: 'v2', name: '林秀兰', specialty: Object.freeze({ id: 'tech', stars: 3, exp: 0 }) })
    ])
  });
  const legacyHl = getVillageChronicleHighlights(frozenLegacySave);
  assert.equal(legacyHl.year, 1970);
  assert.equal(legacyHl.yearsElapsed, 6);
  assert.equal(legacyHl.totalGrainHarvested, 420);
  assert.equal(legacyHl.processedGoodsTotal, 20);
  assert.equal(legacyHl.ordersCompleted, 0);
  assert.equal(legacyHl.starredVillagersCount, 1);
  assert.equal(legacyHl.maxVillagerStars, 3);
  assert.equal(legacyHl.topVillager.name, '林秀兰');
  assert.equal(legacyHl.era2BadgesUnlocked, 0);
  assert.equal(legacyHl.era2BadgesTotal, 5);
  assert.equal(legacyHl.items.length, 6);

  // 2) 完整存档汇总准确性
  const state = createInitialState();
  state.year = 1976;
  state.redFlags = 2;
  state.legacy.generation = 2;
  state.legacy.runStats.totalGrainHarvested = 3450;
  state.processing.producedTotal = { flour: 120, oil: 45, baskets: 30 };
  state.orderBoard.completedCount = 9;
  state.villageReview.bestScore = 82;
  state.market = { specialtyStock: { tea: 18 }, soldLifetime: { tea: 6 }, totalTrades: 4 };
  state.villagers[0].specialty = { id: 'veteran', stars: 4, exp: 0 };
  state.villagers[1].specialty = { id: 'rice', stars: 2, exp: 0 };
  state.tiles.push({ id: 'K1', kind: 'brick_kiln', fog: 'unlocked' });
  state.techs.push('contract_responsibility');

  const hl = getVillageChronicleHighlights(state);
  assert.equal(hl.year, 1976);
  assert.equal(hl.generation, 2);
  assert.equal(hl.totalGrainHarvested, 3450);
  assert.equal(hl.processedGoodsTotal, 195);
  assert.equal(hl.ordersCompleted, 9);
  assert.ok(hl.peakVillageScore >= 82);
  assert.equal(hl.villageTierLabel, '卫生模范村');
  assert.equal(hl.starredVillagersCount, 2);
  assert.equal(hl.eliteVillagersCount, 1);
  assert.equal(hl.maxVillagerStars, 4);
  assert.equal(hl.marketTradesCount, 4);
  assert.equal(hl.era2BadgesUnlocked, 4); // 茶香满坡(库存) + 集市活水(成交) + 红砖新瓦 + 联产先声
  assert.equal(hl.era2BadgesTotal, 5);

  // 既有里程碑与 simulation.js re-export 完全不受影响
  const milestones = getMilestones(state);
  assert.equal(milestones.length, 4);
  assert.ok(getGuideStep(state).title);
});

// =========================================================================
// 7. p2Views 时代传承页渲染年鉴与 S2 勋章展板 + 缓存键刷新
// =========================================================================
test('p2Views renders chronicle highlights & S2 badges board in legacy tab and invalidates panel key on badge changes', () => {
  const state = createInitialState();
  ensureLegacyState(state, null);

  const keyInitial = getP2PanelKey(state, 'legacy', false);
  const drawerHtmlInitial = renderP2DrawerHtml(state, { activeTab: 'legacy', mobile: false });
  assert.ok(drawerHtmlInitial.includes('青禾村经营年鉴 &amp; S2 改革先声勋章'));
  assert.ok(drawerHtmlInitial.includes('累计收粮'));
  assert.ok(drawerHtmlInitial.includes('工坊加工'));
  assert.ok(drawerHtmlInitial.includes('公社订单'));
  assert.ok(drawerHtmlInitial.includes('村容峰值'));
  assert.ok(drawerHtmlInitial.includes('在队星级社员'));
  assert.ok(drawerHtmlInitial.includes('茶香满坡'));
  assert.ok(drawerHtmlInitial.includes('集市活水'));
  assert.ok(drawerHtmlInitial.includes('红砖新瓦'));
  assert.ok(drawerHtmlInitial.includes('铁牛下田'));
  assert.ok(drawerHtmlInitial.includes('联产先声'));
  assert.ok(drawerHtmlInitial.includes('未达成'));
  assert.ok(drawerHtmlInitial.includes('达成条件：'));
  assert.ok(drawerHtmlInitial.includes('已点亮 <strong>0</strong> / 5 枚'));

  // 种植江南绿茶（不改地块数与科技列表）-> 缓存键必须失效
  const field = state.tiles.find((t) => t.kind === 'field' && t.fog === 'unlocked');
  field.cropId = 'tea';
  const keyAfterTea = getP2PanelKey(state, 'legacy', false);
  assert.notEqual(keyInitial, keyAfterTea);

  // 建成自由集市摊位 + 社办砖瓦窑 + 拖拉机农机站 + 研发联产承包 + 提升订单与社员星级 -> 缓存键再次刷新
  state.tiles.push(
    { id: 'M1', kind: 'market_stall', fog: 'unlocked' },
    { id: 'K1', kind: 'brick_kiln', fog: 'unlocked' },
    { id: 'T1', kind: 'tractor_station', fog: 'unlocked' }
  );
  state.techs.push('contract_responsibility');
  state.orderBoard.completedCount = 5;
  state.processing.producedTotal = { flour: 60, oil: 20, baskets: 12 };
  state.villagers[0].specialty = { id: 'veteran', stars: 3, exp: 0 };

  const keyAllDone = getP2PanelKey(state, 'legacy', false);
  assert.notEqual(keyAfterTea, keyAllDone);

  const boardHtml = renderVillageChronicleBadgesSection(state);
  assert.ok(boardHtml.includes('已点亮 <strong>5</strong> / 5 枚'));
  assert.ok(boardHtml.includes('勋章 5/5 · 100%'));
  assert.ok(boardHtml.includes('data-badge-state="unlocked"'));
  assert.ok(!boardHtml.includes('data-badge-state="locked"'));
  assert.ok(boardHtml.includes('92 份'));
  assert.ok(boardHtml.includes('5 单'));
  assert.ok(boardHtml.includes('1 人（最高 3★）'));
});
