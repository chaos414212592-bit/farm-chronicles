import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInitialState } from '../src/data/initialState.js';
import { DAYS_PER_TERM } from '../src/data/solarTerms.js';
import { tickDay } from '../src/engine/simulation.js';
import {
  sanitizeCoreResources,
  getStamp,
  addChronicle,
  pushFeedback,
  getFastLegacyBonuses,
  isIndoorActionReady,
  hasTech,
  isTileUnlocked,
  hasUnlockedKind,
  getMaxBuildingLevelByKind,
  getUnlockedFields,
  isCanalUnlocked,
  openModal
} from '../src/engine/sim/simCore.js';
import { ensureSpecialtyState } from '../src/engine/specialties.js';
import { ensureOrdersState } from '../src/engine/orders.js';
import { ensureProcessingState } from '../src/engine/processing.js';
import { ensureAutomationState } from '../src/engine/automation.js';
import { ensureVillageScoreState } from '../src/engine/villageScore.js';
import {
  ensureLegacyState,
  recordLegacyHarvest,
  calculateChroniclePoints,
  canAscendEra,
  purchaseLegacyPerk,
  getLegacyBonuses,
  buildNextEraState,
  loadLegacyFromStorage
} from '../src/engine/legacy.js';
import { ensureAlmanacState } from '../src/engine/solarFestivals.js';
import { ensureStoriesState } from '../src/engine/villagerStories.js';
import {
  ensureMarketState,
  addMarketSpecialtyStock,
  sellMarketItem,
  getMarketSnapshot
} from '../src/engine/market.js';
import {
  CONTRACT_TECH_ID,
  ensureContractState,
  isContractSystemUnlocked,
  assignContractPlot,
  recordContractHarvest
} from '../src/engine/contractPlots.js';
import { ensureOfflineState, stampSaveTime, settleOffline } from '../src/engine/offline.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function seededRng(seed = 2026) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createMockStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); }
  };
}

function assertNoNonFiniteNumbers(root, label = 'state') {
  const seen = new Set();
  const bad = [];
  const walk = (val, p) => {
    if (typeof val === 'number') {
      if (!Number.isFinite(val)) bad.push(`${p}=${String(val)}`);
      return;
    }
    if (!val || typeof val !== 'object' || seen.has(val)) return;
    seen.add(val);
    if (Array.isArray(val)) {
      for (let i = 0; i < val.length; i++) walk(val[i], `${p}[${i}]`);
    } else {
      for (const [k, v] of Object.entries(val)) walk(v, `${p}.${k}`);
    }
  };
  walk(root, label);
  assert.deepEqual(bad, [], `Found non-finite numbers in ${label}: ${bad.join(', ')}`);
}

// =========================================================================
// 1. sanitizeCoreResources NaN / Infinity / 负值 / 越界自愈 + 既有导出兼容
// =========================================================================
test('sanitizeCoreResources heals NaN, Infinity, negative, and out-of-range values while preserving valid state', () => {
  assert.equal(sanitizeCoreResources(null), null);
  assert.equal(sanitizeCoreResources(undefined), undefined);

  const dirty = {
    grain: Number.NaN,
    grainCap: Number.POSITIVE_INFINITY,
    grainWarningLine: -20,
    workpoints: Number.NEGATIVE_INFINITY,
    seasonWorkpoints: Number.NaN,
    seasonGrainHarvested: -88,
    manure: Number.NaN,
    morale: 180,
    reputation: -35,
    redFlags: Number.POSITIVE_INFINITY,
    year: 1840,
    termIndex: Number.NaN,
    dayInTerm: 99,
    totalTermsElapsed: -7,
    starveTerms: Number.NaN,
    rescueCount: -2,
    safeHarvestStreak: Number.POSITIVE_INFINITY,
    hybridRiceHarvested: 'bad',
    quotaMultiplier: 9.5,
    speed: -4
  };

  const out = sanitizeCoreResources(dirty);
  assert.equal(out, dirty);
  assertNoNonFiniteNumbers(dirty, 'dirty');
  assert.equal(dirty.grainCap, 2000);
  assert.equal(dirty.grain, 460);
  assert.equal(dirty.grainWarningLine, 0);
  assert.equal(dirty.workpoints, 0);
  assert.equal(dirty.seasonWorkpoints, 0);
  assert.equal(dirty.seasonGrainHarvested, 0);
  assert.equal(dirty.manure, 0);
  assert.equal(dirty.morale, 100);
  assert.equal(dirty.reputation, 0);
  assert.equal(dirty.redFlags, 0);
  assert.equal(dirty.year, 1965);
  assert.equal(dirty.termIndex, 2);
  assert.equal(dirty.dayInTerm, DAYS_PER_TERM);
  assert.equal(dirty.totalTermsElapsed, 0);
  assert.equal(dirty.starveTerms, 0);
  assert.equal(dirty.rescueCount, 0);
  assert.equal(dirty.safeHarvestStreak, 0);
  assert.equal(dirty.hybridRiceHarvested, 0);
  assert.equal(dirty.quotaMultiplier, 3);
  assert.equal(dirty.speed, 0);

  // 负值/上越界夹紧与 termIndex 循环归一
  const bounds = {
    grainCap: -50,
    grain: 99999,
    grainWarningLine: 5000,
    workpoints: -12,
    manure: -3,
    morale: -9,
    reputation: 140,
    redFlags: 3.9,
    year: 1972.8,
    termIndex: -1,
    dayInTerm: 0,
    quotaMultiplier: 0.1,
    speed: 9
  };
  sanitizeCoreResources(bounds);
  assert.equal(bounds.grainCap, 300);
  assert.equal(bounds.grain, 300);
  assert.equal(bounds.grainWarningLine, 300);
  assert.equal(bounds.workpoints, 0);
  assert.equal(bounds.manure, 0);
  assert.equal(bounds.morale, 0);
  assert.equal(bounds.reputation, 100);
  assert.equal(bounds.redFlags, 3);
  assert.equal(bounds.year, 1972);
  assert.equal(bounds.termIndex, 23);
  assert.equal(bounds.dayInTerm, 1);
  assert.equal(bounds.quotaMultiplier, 0.5);
  assert.equal(bounds.speed, 4);

  // 合法数值 100% 无损保留且幂等
  const clean = createInitialState();
  clean.grain = 712.5;
  clean.grainCap = 3500;
  clean.workpoints = 245;
  clean.manure = 7;
  clean.morale = 84;
  clean.reputation = 72;
  clean.redFlags = 2;
  clean.year = 1970;
  clean.termIndex = 15;
  clean.dayInTerm = 9;
  const before = JSON.stringify(clean);
  sanitizeCoreResources(clean);
  sanitizeCoreResources(clean);
  assert.equal(JSON.stringify(clean), before);

  // 校验 simCore.js 既有导出全部 100% 兼容且防崩
  const bare = { year: Number.NaN, termIndex: Number.NaN, tiles: clean.tiles, techs: ['hybrid_rice'], totalTermsElapsed: 5, autoPause: true, speed: 2 };
  assert.equal(getStamp(bare), '1965年 · 惊蛰');
  addChronicle(bare, '测试', '正文');
  assert.equal(bare.chronicle.length, 1);
  const fb = pushFeedback(bare, { type: 'harvest', tileId: 'B1', text: '+50 斤' });
  assert.equal(fb.id, 1);
  assert.equal(getFastLegacyBonuses(bare).yieldMult, 1);
  assert.equal(isIndoorActionReady(bare, 'hq', 'A1'), true);
  assert.equal(hasTech(bare, 'hybrid_rice'), true);
  assert.equal(isTileUnlocked(bare, 'B1'), true);
  assert.equal(hasUnlockedKind(bare, 'granary'), true);
  assert.equal(getMaxBuildingLevelByKind(bare, 'granary'), 1);
  assert.ok(getUnlockedFields(bare).length >= 2);
  assert.equal(isCanalUnlocked(bare), false);
  openModal(bare, 'event', { id: 'test' });
  assert.equal(bare.speed, 0);
});

// =========================================================================
// 2. 极早期残缺 v1 存档全链路迁移（11 项 ensure* -> settleOffline -> tickDay）
// =========================================================================
test('Bare early v1 save migrates cleanly through all 11 ensure* hooks before settleOffline with zero exceptions and zero NaN', () => {
  const ref = createInitialState();
  // 模拟极早期 v1 残缺存档：无 P1/P2/S2/offline 字段，且混入脏数值
  const v1Save = {
    year: 1966,
    termIndex: 26, // 越界节气应归一为 2
    dayInTerm: 0,  // 越界天数应自愈为 1
    grain: Number.NaN,
    grainCap: Number.POSITIVE_INFINITY,
    workpoints: -25,
    manure: -4,
    morale: Number.NaN,
    reputation: undefined,
    redFlags: Number.NaN,
    speed: 1,
    tiles: ref.tiles.map((t) => ({ ...t })),
    villagers: ref.villagers.slice(0, 6).map((v) => ({
      id: v.id,
      rosterId: v.rosterId,
      name: v.name,
      gender: v.gender,
      ageGroup: v.ageGroup,
      role: v.role,
      tier: v.tier,
      efficiency: v.efficiency,
      stamina: 85,
      assignedTileId: v.assignedTileId,
      sickTerms: 0
    }))
  };

  // 核心数值自愈 + app.js loadState 结构补全
  sanitizeCoreResources(v1Save);
  if (!v1Save.buildingLevels) v1Save.buildingLevels = { A1: 1, A2: 1 };
  if (!v1Save.indoorCooldowns) v1Save.indoorCooldowns = {};
  if (!Array.isArray(v1Save.recentFeedback)) v1Save.recentFeedback = [];
  if (!Array.isArray(v1Save.roads)) v1Save.roads = [];
  if (!Array.isArray(v1Save.techs)) v1Save.techs = [];
  if (!Array.isArray(v1Save.triggeredEvents)) v1Save.triggeredEvents = [];
  if (!Array.isArray(v1Save.chronicle)) v1Save.chronicle = [];
  if (!v1Save.contest) v1Save.contest = { active: false, targetTileId: null, remainingTerms: 0, cooldownTerms: 0, usedCount: 0 };
  if (typeof v1Save.nextEntitySeq !== 'number') v1Save.nextEntitySeq = 20;
  if (typeof v1Save.lastRecruitTerm !== 'number') v1Save.lastRecruitTerm = -99;
  if (typeof v1Save.nextVillagerSeq !== 'number') v1Save.nextVillagerSeq = v1Save.villagers.length + 1;

  // 全部 11 个 ensure* 依 app.js 顺序在 settleOffline 之前执行
  ensureSpecialtyState(v1Save);
  ensureOrdersState(v1Save);
  ensureProcessingState(v1Save);
  ensureAutomationState(v1Save);
  ensureVillageScoreState(v1Save);
  ensureLegacyState(v1Save, null);
  ensureAlmanacState(v1Save);
  ensureStoriesState(v1Save);
  ensureMarketState(v1Save);
  ensureContractState(v1Save);
  ensureOfflineState(v1Save);

  assert.equal(v1Save.termIndex, 2);
  assert.equal(v1Save.dayInTerm, 1);
  assertNoNonFiniteNumbers(v1Save, 'v1Save_after_ensure');

  // 模拟离线 2 小时后回归结算
  const now = 1_750_000_000_000;
  stampSaveTime(v1Save, now - 2 * 60 * 60 * 1000);
  const report = settleOffline(v1Save, now, { rng: seededRng(101), timeBudgetMs: 5000 });
  assert.ok(report, 'expected offline report for 2h away');
  assert.ok(report.simulatedDays > 0);
  assertNoNonFiniteNumbers(report, 'offlineReport');
  assertNoNonFiniteNumbers(v1Save, 'v1Save_after_settleOffline');

  // 回归后再连续推进 20 游戏日验证仿真零异常、零 NaN
  const rng = seededRng(202);
  for (let d = 0; d < 20; d++) {
    v1Save.activeModal = null;
    tickDay(v1Save, rng);
  }
  assertNoNonFiniteNumbers(v1Save, 'v1Save_after_live_ticks');

  // 幂等校验：再次执行全部 ensure* 不漂移不报错
  ensureSpecialtyState(v1Save);
  ensureOrdersState(v1Save);
  ensureProcessingState(v1Save);
  ensureAutomationState(v1Save);
  ensureVillageScoreState(v1Save);
  ensureLegacyState(v1Save, null);
  ensureAlmanacState(v1Save);
  ensureStoriesState(v1Save);
  ensureMarketState(v1Save);
  ensureContractState(v1Save);
  ensureOfflineState(v1Save);
  assertNoNonFiniteNumbers(v1Save, 'v1Save_idempotent');
});

// =========================================================================
// 3. ensureLegacyState & calculateChroniclePoints 残缺/损坏 v1 传承存档自愈
// =========================================================================
test('ensureLegacyState heals corrupt v1 legacy data, preserves perks/history/archives, and blocks NaN/Infinity propagation', () => {
  const state = createInitialState();
  state.orderBoard = { completedCount: Number.NaN };
  state.reputation = Number.NaN;
  state.grain = Number.POSITIVE_INFINITY;
  state.redFlags = -3;
  state.year = Number.POSITIVE_INFINITY;
  state.almanac = { collectedIds: [0, 2, Number.NaN, -1, 99, 'bad', 2] };
  state.stories = { unlockedIds: ['story_seed_listening', '', null, 123, 'story_seed_listening'] };
  state.legacy = {
    generation: -5,
    points: Number.NaN,
    lifetimePoints: Number.POSITIVE_INFINITY,
    perks: {
      jianghuai_seeds: 2,
      collective_foundation: Number.POSITIVE_INFINITY,
      veteran_mentorship: -3,
      reform_pioneer: 99,
      unknown_v1_perk: 5
    },
    // 旧版字段别名 history + 含脏值记录
    history: [
      {
        generation: 1,
        endYear: 1972,
        endTerm: '秋分',
        pointsEarned: 48,
        totalGrain: Number.NaN,
        population: -4,
        redFlags: Number.POSITIVE_INFINITY,
        reputation: 180,
        victory: true
      },
      null,
      'corrupt'
    ],
    archiveAlmanacIds: [1, Number.NaN, 24],
    archiveStoryIds: ['story_seed_listening', null],
    lastAscension: 'corrupt-string',
    runStats: {
      totalGrainHarvested: Number.NaN,
      peakPopulation: -10,
      ordersCompleted: Number.POSITIVE_INFINITY,
      festivalsCompleted: -2
    }
  };

  const external = {
    generation: 2,
    points: 88,
    lifetimePoints: 140,
    perks: { red_flag_prestige: 2, jianghuai_seeds: 1 },
    eraHistory: [
      { generation: 2, endYear: 1978, endTerm: '大寒', pointsEarned: 95, totalGrain: 6200, population: 18, redFlags: 3, reputation: 90, victory: true }
    ],
    archiveAlmanacIds: [4, 8],
    archiveStoryIds: ['story_red_paper_window']
  };

  const merged = ensureLegacyState(state, external);
  assertNoNonFiniteNumbers(merged, 'mergedLegacy');

  // 世代、点数与天花板清洗
  assert.equal(merged.generation, 2);
  assert.equal(merged.points, 88);
  assert.ok(merged.lifetimePoints >= 140);

  // 已解锁天赋完整保留并夹紧，Infinity 不得白嫖满级
  assert.equal(merged.perks.jianghuai_seeds, 2);
  assert.equal(merged.perks.red_flag_prestige, 2);
  assert.equal(merged.perks.reform_pioneer, 3);
  assert.equal(merged.perks.collective_foundation, 0);
  assert.equal(merged.perks.veteran_mentorship, 0);

  // 历史通关记录同时保留 v1 history 与 eraHistory，且数值零 NaN/零负值
  assert.equal(merged.eraHistory.length, 2);
  assert.equal(merged.eraHistory[0].generation, 2);
  const gen1Hist = merged.eraHistory.find((h) => h.generation === 1);
  assert.ok(gen1Hist);
  assert.equal(gen1Hist.endYear, 1972);
  assert.equal(gen1Hist.totalGrain, 0);
  assert.equal(gen1Hist.population, 1);
  assert.equal(gen1Hist.redFlags, 0);
  assert.equal(gen1Hist.reputation, 100);
  assert.equal(gen1Hist.victory, true);

  // 图鉴与人物志归档去重且去脏
  assert.deepEqual(merged.archiveAlmanacIds, [0, 1, 2, 4, 8]);
  assert.deepEqual(merged.archiveStoryIds, ['story_seed_listening', 'story_red_paper_window']);
  assert.equal(merged.lastAscension, null);
  assert.equal(merged.runStats.ordersCompleted, 0);
  assert.ok(merged.runStats.peakPopulation >= state.villagers.length);

  // calculateChroniclePoints 与 canAscendEra 抵御 NaN/Infinity 传染
  const calc = calculateChroniclePoints(state);
  assertNoNonFiniteNumbers(calc, 'chronicleCalc');
  assert.ok(calc.total >= 0);
  assert.equal(calc.metrics.reputation, 55);
  assert.equal(calc.metrics.redFlags, 0);
  assert.equal(canAscendEra({ year: Number.POSITIVE_INFINITY }).ok, false);
});

// =========================================================================
// 4. Era1 -> Era2 (buildNextEraState) 时代传承全链路验证
// =========================================================================
test('Era1 -> Era2 buildNextEraState carries perks, honors, archives, and boots clean tiles/villagers/market/contracts', () => {
  const storage = createMockStorage();
  const era1 = createInitialState();
  ensureLegacyState(era1, null);
  ensureAlmanacState(era1);
  ensureStoriesState(era1);
  ensureMarketState(era1);
  ensureContractState(era1);

  // 在第 1 世达成完整 Era1 成果：解锁自由集市、联产承包、购买多项传承天赋、达成 1978 胜利
  era1.year = 1978;
  era1.termIndex = Number.NaN; // 顺带验证脏节气索引不导致传承崩溃
  era1.victoryAchieved = true;
  era1.redFlags = 3;
  era1.reputation = 92;
  recordLegacyHarvest(era1, 4800);
  era1.almanac.collectedIds = [0, 2, 4, 8, 15, 23];
  era1.stories.unlockedIds = ['story_seed_listening', 'story_red_paper_window', 'story_canal_lantern'];

  // 制造第 1 世的集市与联产承包运行态，验证转生后不会污染第 2 世
  addMarketSpecialtyStock(era1, 'tea', 25);
  sellMarketItem(era1, 'tea', 10);
  assert.ok(era1.market.totalTrades >= 1);
  era1.techs.push(CONTRACT_TECH_ID);
  assert.equal(assignContractPlot(era1, 'B1', 'v1').ok, true);
  recordContractHarvest(era1, 'B1', 150);
  assert.ok(Object.keys(era1.contracts.plots).length === 1);

  // 购买永久天赋
  era1.legacy.points = 400;
  assert.equal(purchaseLegacyPerk(era1, 'jianghuai_seeds', storage).ok, true);
  assert.equal(purchaseLegacyPerk(era1, 'jianghuai_seeds', storage).ok, true);
  assert.equal(purchaseLegacyPerk(era1, 'collective_foundation', storage).ok, true);
  assert.equal(purchaseLegacyPerk(era1, 'collective_foundation', storage).ok, true);
  assert.equal(purchaseLegacyPerk(era1, 'veteran_mentorship', storage).ok, true);
  assert.equal(purchaseLegacyPerk(era1, 'veteran_mentorship', storage).ok, true);
  assert.equal(purchaseLegacyPerk(era1, 'veteran_mentorship', storage).ok, true);
  assert.equal(purchaseLegacyPerk(era1, 'red_flag_prestige', storage).ok, true);
  assert.equal(purchaseLegacyPerk(era1, 'reform_pioneer', storage).ok, true);
  assert.equal(purchaseLegacyPerk(era1, 'reform_pioneer', storage).ok, true);
  assert.equal(purchaseLegacyPerk(era1, 'solar_craft', storage).ok, true);

  // 触发 Era1 -> Era2 时代传承
  const era2 = buildNextEraState(era1, createInitialState, { storage });
  assert.ok(era2, 'buildNextEraState should return new era state');

  // 接入新局完整初始化管线（与 drawerController / app.js 一致）
  sanitizeCoreResources(era2);
  ensureMarketState(era2);
  ensureContractState(era2);
  ensureOfflineState(era2);
  assertNoNonFiniteNumbers(era2, 'era2');

  // 1) 世代、村志点、荣誉碑录与独立存储完整传承
  assert.equal(era2.year, 1965);
  assert.equal(era2.termIndex, 2);
  assert.equal(era2.legacy.generation, 2);
  assert.equal(era2.legacy.eraHistory.length, 1);
  assert.equal(era2.legacy.eraHistory[0].generation, 1);
  assert.equal(era2.legacy.eraHistory[0].victory, true);
  assert.equal(era2.legacy.eraHistory[0].redFlags, 3);
  assert.ok(era2.legacy.eraHistory[0].pointsEarned >= 50);
  assert.ok(era2.legacy.points > era1.legacy.points);
  const persisted = loadLegacyFromStorage(storage);
  assert.equal(persisted.generation, 2);
  assert.equal(persisted.perks.reform_pioneer, 2);

  // 2) 天赋与增益 100% 保留并实装到新局资源与社员熟练度
  assert.equal(era2.legacy.perks.jianghuai_seeds, 2);
  assert.equal(era2.legacy.perks.collective_foundation, 2);
  assert.equal(era2.legacy.perks.veteran_mentorship, 3);
  assert.equal(era2.legacy.perks.red_flag_prestige, 1);
  assert.equal(era2.legacy.perks.reform_pioneer, 2);
  assert.equal(era2.legacy.perks.solar_craft, 1);
  const bonuses = getLegacyBonuses(era2);
  assert.equal(bonuses.yieldMult, 1.1);
  assert.equal(bonuses.processingOutputMult, 1.12);
  assert.equal(bonuses.marketOrderWpMult, 1.1);
  assert.equal(bonuses.orderRewardMult, 1.2);
  assert.equal(era2.grain, 460 + 240);
  assert.equal(era2.workpoints, 80);
  assert.equal(era2.manure, 3 + 4);
  assert.equal(era2.reputation, 55 + 8);
  assert.equal(era2.morale, 76 + 3);
  const boostedVillagers = era2.villagers.filter((v) => v.specialty && v.specialty.stars >= 2);
  assert.ok(boostedVillagers.length >= 2, 'veteran_mentorship Lv.3 should boost >= 2 starter villagers to 2 stars');

  // 3) 农谚与人物志图鉴跨世完整保留
  for (const id of [0, 2, 4, 8, 15, 23]) {
    assert.ok(era2.almanac.collectedIds.includes(id));
    assert.ok(era2.legacy.archiveAlmanacIds.includes(id));
  }
  for (const sid of ['story_seed_listening', 'story_red_paper_window', 'story_canal_lantern']) {
    assert.ok(era2.stories.unlockedIds.includes(sid));
    assert.ok(era2.legacy.archiveStoryIds.includes(sid));
  }

  // 4) 新局地块、社员、自由集市与联产承包干净就绪（零 Era1 残留）
  assert.equal(era2.tiles.length, 7);
  assert.equal(era2.villagers.length, 10);
  assert.equal(era2.market.totalTrades, 0);
  assert.equal(era2.market.specialtyStock.tea, 0);
  const marketSnap = getMarketSnapshot(era2);
  assert.ok(Array.isArray(marketSnap.items) && marketSnap.items.length >= 5);
  assertNoNonFiniteNumbers(marketSnap, 'era2MarketSnapshot');

  assert.deepEqual(era2.contracts.plots, {});
  assert.equal(era2.contracts.totalSurplusGrain, 0);
  assert.equal(isContractSystemUnlocked(era2), false);
  // 新局重新研发联产承包后即可干净包干到户
  era2.techs.push(CONTRACT_TECH_ID);
  assert.equal(isContractSystemUnlocked(era2), true);
  assert.equal(assignContractPlot(era2, 'B1', 'v1').ok, true);
});

// =========================================================================
// 5. 架构护栏：app.js 全量 ensure* 位于 settleOffline 之前 + legacy.js 无循环依赖
// =========================================================================
test('app.js runs all ensure* hooks before settleOffline and legacy.js has zero circular imports', () => {
  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/ui/app.js'), 'utf8');
  const settleIdx = appSrc.indexOf('settleOffline(state');
  assert.ok(settleIdx > 0, 'app.js must call settleOffline(state, ...)');
  const requiredEnsures = [
    'ensureSpecialtyState',
    'ensureOrdersState',
    'ensureProcessingState',
    'ensureAutomationState',
    'ensureVillageScoreState',
    'ensureLegacyState',
    'ensureAlmanacState',
    'ensureStoriesState',
    'ensureMarketState',
    'ensureContractState',
    'ensureOfflineState'
  ];
  for (const fn of requiredEnsures) {
    const callIdx = appSrc.indexOf(`${fn}(`);
    assert.ok(callIdx > 0 && callIdx < settleIdx, `app.js must call ${fn} before settleOffline`);
  }

  const legacySrc = fs.readFileSync(path.join(REPO_ROOT, 'src/engine/legacy.js'), 'utf8');
  assert.doesNotMatch(legacySrc, /from\s*['"]\.\/sim\/simCore\.js['"]/);
  assert.doesNotMatch(legacySrc, /from\s*['"]\.\/market\.js['"]/);
  assert.doesNotMatch(legacySrc, /from\s*['"]\.\/contractPlots\.js['"]/);
});
