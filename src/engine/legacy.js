// 时代传承 / 转生引擎（跨周目村志点结算、永久天赋购买、新周目继承构建）
//
// 持久化策略：
// - 浏览器环境自动读写独立 localStorage 键 `farm_chronicles_legacy_v1`
// - 同时完整镜像在 `state.legacy` 中，确保 Node 无 localStorage 单测与旧存档 100% 兼容

import {
  LEGACY_STORAGE_KEY,
  LEGACY_VERSION,
  LEGACY_MIN_YEAR,
  LEGACY_PERKS,
  getLegacyPerkDef
} from '../data/legacy.js';
import { getSolarTerm } from '../data/solarTerms.js';
import { ensureSpecialtyState, gainProficiency } from './specialties.js';

export { LEGACY_STORAGE_KEY, LEGACY_VERSION, LEGACY_MIN_YEAR, LEGACY_PERKS, getLegacyPerkDef };

function uniqueSortedNumbers(arr) {
  const set = new Set();
  if (Array.isArray(arr)) {
    for (const v of arr) {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 0 && n < 24) set.add(n);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

function uniqueStrings(arr) {
  const set = new Set();
  if (Array.isArray(arr)) {
    for (const v of arr) {
      if (typeof v === 'string' && v.trim()) set.add(v.trim());
    }
  }
  return Array.from(set);
}

function normalizePerks(raw) {
  const out = {};
  for (const perk of LEGACY_PERKS) {
    const lv = raw && typeof raw === 'object' ? Math.floor(Number(raw[perk.id]) || 0) : 0;
    out[perk.id] = Math.max(0, Math.min(perk.maxLevel, lv));
  }
  return out;
}

export function createEmptyLegacyData() {
  return {
    version: LEGACY_VERSION,
    generation: 1,
    points: 0,
    lifetimePoints: 0,
    perks: normalizePerks(null),
    eraHistory: [],
    archiveAlmanacIds: [],
    archiveStoryIds: [],
    lastAscension: null,
    runStats: {
      totalGrainHarvested: 0,
      peakPopulation: 10,
      ordersCompleted: 0,
      festivalsCompleted: 0
    }
  };
}

function resolveStorage(customStorage) {
  if (customStorage && typeof customStorage.getItem === 'function') return customStorage;
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // ignore private-mode or sandbox errors
  }
  return null;
}

export function loadLegacyFromStorage(customStorage = null) {
  const store = resolveStorage(customStorage);
  if (!store) return null;
  try {
    const raw = store.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLegacyToStorage(legacyData, customStorage = null) {
  const store = resolveStorage(customStorage);
  if (!store || !legacyData || typeof legacyData !== 'object') return false;
  try {
    const payload = {
      version: LEGACY_VERSION,
      generation: Math.max(1, Math.floor(Number(legacyData.generation) || 1)),
      points: Math.max(0, Math.floor(Number(legacyData.points) || 0)),
      lifetimePoints: Math.max(0, Math.floor(Number(legacyData.lifetimePoints) || 0)),
      perks: normalizePerks(legacyData.perks),
      eraHistory: Array.isArray(legacyData.eraHistory) ? legacyData.eraHistory.slice(0, 20) : [],
      archiveAlmanacIds: uniqueSortedNumbers(legacyData.archiveAlmanacIds),
      archiveStoryIds: uniqueStrings(legacyData.archiveStoryIds)
    };
    store.setItem(LEGACY_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function mergeLegacyRecords(base, incoming) {
  const a = base && typeof base === 'object' ? base : {};
  const b = incoming && typeof incoming === 'object' ? incoming : {};
  const perksA = normalizePerks(a.perks);
  const perksB = normalizePerks(b.perks);
  const mergedPerks = {};
  for (const perk of LEGACY_PERKS) {
    mergedPerks[perk.id] = Math.max(perksA[perk.id], perksB[perk.id]);
  }
  const genA = Math.max(1, Math.floor(Number(a.generation) || 1));
  const genB = Math.max(1, Math.floor(Number(b.generation) || 1));
  const useIncomingWallet = incoming != null && (genB > genA || (!base && incoming));
  const points = useIncomingWallet
    ? Math.max(0, Math.floor(Number(b.points) || 0))
    : Math.max(0, Math.floor(Number(a.points ?? b.points) || 0));
  const lifetimePoints = Math.max(
    Math.floor(Number(a.lifetimePoints) || 0),
    Math.floor(Number(b.lifetimePoints) || 0),
    points
  );

  const historyMap = new Map();
  const pushHist = (list) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const key = `${item.generation || 0}:${item.endYear || 0}:${item.pointsEarned || 0}`;
      if (!historyMap.has(key)) historyMap.set(key, { ...item });
    }
  };
  pushHist(a.eraHistory);
  pushHist(b.eraHistory);
  const eraHistory = Array.from(historyMap.values())
    .sort((x, y) => (y.generation || 0) - (x.generation || 0))
    .slice(0, 20);

  return {
    version: LEGACY_VERSION,
    generation: Math.max(genA, genB),
    points,
    lifetimePoints,
    perks: mergedPerks,
    eraHistory,
    archiveAlmanacIds: uniqueSortedNumbers([
      ...(Array.isArray(a.archiveAlmanacIds) ? a.archiveAlmanacIds : []),
      ...(Array.isArray(b.archiveAlmanacIds) ? b.archiveAlmanacIds : [])
    ]),
    archiveStoryIds: uniqueStrings([
      ...(Array.isArray(a.archiveStoryIds) ? a.archiveStoryIds : []),
      ...(Array.isArray(b.archiveStoryIds) ? b.archiveStoryIds : [])
    ]),
    lastAscension: a.lastAscension || b.lastAscension || null,
    runStats: {
      totalGrainHarvested: Math.max(0, Math.floor(Number(a.runStats && a.runStats.totalGrainHarvested) || 0)),
      peakPopulation: Math.max(1, Math.floor(Number(a.runStats && a.runStats.peakPopulation) || 10)),
      ordersCompleted: Math.max(0, Math.floor(Number(a.runStats && a.runStats.ordersCompleted) || 0)),
      festivalsCompleted: Math.max(0, Math.floor(Number(a.runStats && a.runStats.festivalsCompleted) || 0))
    }
  };
}

/**
 * 规范化 `state.legacy`，旧存档无损升级并同步本地持久化与图鉴归档。
 * @param {object} state
 * @param {object|null} [savedLegacy] 可选：显式传入已读取的跨周目数据；传入 null 表示不读 localStorage
 */
export function ensureLegacyState(state, savedLegacy) {
  if (!state || typeof state !== 'object') return createEmptyLegacyData();
  const external = savedLegacy === undefined ? loadLegacyFromStorage() : savedLegacy;
  const merged = mergeLegacyRecords(state.legacy, external);

  // 同步本周目人口峰值与订单完成数
  const curPop = Array.isArray(state.villagers) ? state.villagers.length : 0;
  if (curPop > merged.runStats.peakPopulation) {
    merged.runStats.peakPopulation = curPop;
  }
  if (state.orderBoard && typeof state.orderBoard.completedCount === 'number') {
    merged.runStats.ordersCompleted = Math.max(
      merged.runStats.ordersCompleted,
      state.orderBoard.completedCount
    );
  }
  if (state.almanac && Array.isArray(state.almanac.collectedIds)) {
    merged.archiveAlmanacIds = uniqueSortedNumbers([
      ...merged.archiveAlmanacIds,
      ...state.almanac.collectedIds
    ]);
  }
  if (state.stories && Array.isArray(state.stories.unlockedIds)) {
    merged.archiveStoryIds = uniqueStrings([
      ...merged.archiveStoryIds,
      ...state.stories.unlockedIds
    ]);
  }

  state.legacy = merged;
  return merged;
}

/** 记录单次收获产粮至本周目累计统计（供 harvestField 钩子调用） */
export function recordLegacyHarvest(state, amount) {
  if (!state || typeof state !== 'object') return 0;
  const legacy = ensureLegacyState(state, null);
  const add = Math.max(0, Math.round(Number(amount) || 0));
  legacy.runStats.totalGrainHarvested += add;
  return legacy.runStats.totalGrainHarvested;
}

function countCompletedStage1Milestones(state) {
  if (!state || !Array.isArray(state.tiles)) return 0;
  const fields = state.tiles.filter((t) => t.kind === 'field' && t.fog === 'unlocked').length;
  const canal = state.tiles.some((t) => t.kind === 'canal' && t.fog === 'unlocked');
  const hasHybrid = Array.isArray(state.techs) && state.techs.includes('hybrid_rice') && (state.hybridRiceHarvested || 0) >= 1;
  const hasTerrace = state.tiles.some((t) => t.soilType === 'terrace' && t.fog === 'unlocked');
  const redFlagOrTerrace = (state.redFlags || 0) >= 1 || hasTerrace;
  return (fields >= 3 ? 1 : 0) + (canal ? 1 : 0) + (hasHybrid ? 1 : 0) + (redFlagOrTerrace ? 1 : 0);
}

/**
 * 村志点结算公式：综合累计产粮、人口规模、声望、红旗数、已完成里程碑、年代跨度、图鉴收集与胜利达成。
 */
export function calculateChroniclePoints(state) {
  if (!state || typeof state !== 'object') {
    return { total: 0, breakdown: [], metrics: {} };
  }
  const legacy = state.legacy || createEmptyLegacyData();
  const runStats = legacy.runStats || {};
  const curPop = Array.isArray(state.villagers) ? state.villagers.length : 0;
  const peakPop = Math.max(curPop, Number(runStats.peakPopulation) || 0);
  const trackedHarvest = Math.max(0, Number(runStats.totalGrainHarvested) || 0);
  const seasonHarvest = Math.max(0, Number(state.seasonGrainHarvested) || 0);
  const surplusGrain = Math.max(0, Math.floor(Number(state.grain) || 0) - 460);
  const effectiveGrain = Math.max(trackedHarvest, seasonHarvest + surplusGrain);

  // 产粮：前 5000 斤每 250 斤记 1 点（最多 20 点），之后每 500 斤记 1 点（柔和防膨胀）
  const grainPts = effectiveGrain <= 5000
    ? Math.floor(effectiveGrain / 250)
    : 20 + Math.floor((effectiveGrain - 5000) / 500);

  const popPts = Math.max(0, peakPop - 8) * 2;
  const reputation = Math.max(0, Math.min(100, Math.round(Number(state.reputation ?? 55))));
  const repPts = Math.floor(Math.max(0, reputation - 40) / 5);
  const redFlags = Math.max(0, Math.floor(Number(state.redFlags) || 0));
  const flagPts = redFlags * 8;
  const milestonesDone = countCompletedStage1Milestones(state);
  const milestonePts = milestonesDone * 10;
  const yearsElapsed = Math.max(0, Math.floor(Number(state.year) || 1965) - 1965);
  const yearPts = yearsElapsed * 3;

  const almanacSet = new Set([
    ...(Array.isArray(legacy.archiveAlmanacIds) ? legacy.archiveAlmanacIds : []),
    ...(state.almanac && Array.isArray(state.almanac.collectedIds) ? state.almanac.collectedIds : [])
  ]);
  const storySet = new Set([
    ...(Array.isArray(legacy.archiveStoryIds) ? legacy.archiveStoryIds : []),
    ...(state.stories && Array.isArray(state.stories.unlockedIds) ? state.stories.unlockedIds : [])
  ]);
  const collectionPts = Math.floor(almanacSet.size / 4) * 2 + Math.floor(storySet.size / 3) * 2;

  const victoryBonus = Boolean(state.victoryAchieved || (state.year || 1965) >= 1978);
  const victoryPts = victoryBonus ? 35 : 0;

  const breakdown = [
    { id: 'grain', label: '累计产粮底蕴', detail: `${Math.round(effectiveGrain)} 斤`, points: grainPts },
    { id: 'population', label: '社员人口规模', detail: `峰值 ${peakPop} 人`, points: popPts },
    { id: 'reputation', label: '生产队声望', detail: `${reputation} 点`, points: repPts },
    { id: 'redFlags', label: '流动红旗荣誉', detail: `${redFlags} 面`, points: flagPts },
    { id: 'milestones', label: '跃迁里程碑', detail: `${milestonesDone}/4 项`, points: milestonePts },
    { id: 'years', label: '编年历时', detail: `历经 ${yearsElapsed} 年`, points: yearPts },
    { id: 'collection', label: '农谚与人物志', detail: `农谚 ${almanacSet.size} · 故事 ${storySet.size}`, points: collectionPts },
    { id: 'victory', label: '第一阶段历史胜利', detail: victoryBonus ? '已达成跃迁' : '未达成', points: victoryPts }
  ];

  const total = breakdown.reduce((sum, row) => sum + row.points, 0);
  return {
    total,
    breakdown,
    metrics: {
      effectiveGrain: Math.round(effectiveGrain),
      peakPop,
      reputation,
      redFlags,
      milestonesDone,
      yearsElapsed,
      almanacCount: almanacSet.size,
      storyCount: storySet.size,
      victoryBonus
    }
  };
}

/**
 * 判断是否满足「载入村志 · 开启新周目」条件：年份 >= 1968 或已达成第一阶段胜利。
 */
export function canAscendEra(state) {
  if (!state || typeof state !== 'object') {
    return { ok: false, reason: '无效存档状态', minYear: LEGACY_MIN_YEAR, currentYear: 1965, victoryAchieved: false, projectedPoints: 0 };
  }
  const currentYear = Math.floor(Number(state.year) || 1965);
  const victoryAchieved = Boolean(state.victoryAchieved);
  const yearReached = currentYear >= LEGACY_MIN_YEAR;
  const calc = calculateChroniclePoints(state);
  const ok = victoryAchieved || yearReached;
  const reason = ok
    ? (victoryAchieved
      ? `已达成第一阶段胜利，可载入村志并结算 ${calc.total} 点村志点`
      : `已步入 ${currentYear} 年（≥ ${LEGACY_MIN_YEAR} 年），可随时载入村志开启新周目`)
    : `需推进至 ${LEGACY_MIN_YEAR} 年或达成第一阶段胜利后方可载入村志（当前 ${currentYear} 年）`;
  return {
    ok,
    reason,
    minYear: LEGACY_MIN_YEAR,
    currentYear,
    yearReached,
    victoryAchieved,
    projectedPoints: calc.total
  };
}

export function getLegacyPerkCost(perkId, currentLevel = 0) {
  const def = getLegacyPerkDef(perkId);
  if (!def) return null;
  const lv = Math.max(0, Math.floor(Number(currentLevel) || 0));
  if (lv >= def.maxLevel) return null;
  return def.costs[lv];
}

function unwrapLegacyObject(legacyOrState) {
  if (!legacyOrState || typeof legacyOrState !== 'object') return null;
  if (legacyOrState.legacy && typeof legacyOrState.legacy === 'object') {
    return legacyOrState.legacy;
  }
  return legacyOrState;
}

export function canPurchaseLegacyPerk(legacyOrState, perkId) {
  const legacy = unwrapLegacyObject(legacyOrState);
  const def = getLegacyPerkDef(perkId);
  if (!legacy || !def) {
    return { ok: false, reason: '未知的村志传承项', cost: null, currentLevel: 0, maxLevel: 3 };
  }
  if (!legacy.perks || typeof legacy.perks !== 'object') {
    legacy.perks = normalizePerks(null);
  }
  const currentLevel = Math.max(0, Math.min(def.maxLevel, Math.floor(Number(legacy.perks[perkId]) || 0)));
  if (currentLevel >= def.maxLevel) {
    return { ok: false, reason: '已升至满级', cost: null, currentLevel, maxLevel: def.maxLevel };
  }
  const cost = def.costs[currentLevel];
  const points = Math.max(0, Math.floor(Number(legacy.points) || 0));
  if (points < cost) {
    return {
      ok: false,
      reason: `村志点不足（需 ${cost} 点，当前 ${points} 点）`,
      cost,
      currentLevel,
      nextLevel: currentLevel + 1,
      maxLevel: def.maxLevel
    };
  }
  return {
    ok: true,
    reason: `消费 ${cost} 村志点升至 Lv.${currentLevel + 1}`,
    cost,
    currentLevel,
    nextLevel: currentLevel + 1,
    maxLevel: def.maxLevel
  };
}

/**
 * 购买/升级一项村志传承永久天赋。
 * 兼容传入 `legacyData` 或完整 `state`（若传入 state 同时刷新 toast 并持久化）。
 */
export function purchaseLegacyPerk(legacyData, perkId, customStorage = null) {
  const isState = Boolean(legacyData && typeof legacyData === 'object' && legacyData.legacy && typeof legacyData.legacy === 'object');
  const legacy = isState ? ensureLegacyState(legacyData, null) : unwrapLegacyObject(legacyData);
  const check = canPurchaseLegacyPerk(legacy, perkId);
  const def = getLegacyPerkDef(perkId);
  if (!check.ok || !def) {
    const msg = check.reason || '无法升级该村志传承';
    if (isState) legacyData.lastToast = msg;
    return { ok: false, msg, perk: def, currentLevel: check.currentLevel, remainingPoints: legacy ? legacy.points : 0 };
  }

  legacy.points = Math.max(0, Math.floor(Number(legacy.points) || 0) - check.cost);
  legacy.perks[perkId] = check.nextLevel;
  saveLegacyToStorage(legacy, customStorage);

  const msg = `村志传承「${def.name}」升至 Lv.${check.nextLevel}！（${def.levelSummary[check.nextLevel - 1]}）`;
  if (isState) {
    legacyData.lastToast = msg;
  }
  return {
    ok: true,
    msg,
    perk: def,
    newLevel: check.nextLevel,
    cost: check.cost,
    remainingPoints: legacy.points
  };
}

/**
 * 汇总当前已购村志传承天赋的所有数值加成，供 simulation / orders / festivals 零侵入读取。
 */
export function getLegacyBonuses(state) {
  const legacy = unwrapLegacyObject(state);
  const perks = legacy && legacy.perks ? legacy.perks : {};
  const lv = (id) => {
    const def = getLegacyPerkDef(id);
    if (!def) return 0;
    return Math.max(0, Math.min(def.maxLevel, Math.floor(Number(perks[id]) || 0)));
  };
  const val = (id, key, fallback = 0) => {
    const def = getLegacyPerkDef(id);
    if (!def || !def.effects || !def.effects[key]) return fallback;
    return def.effects[key][lv(id)] ?? fallback;
  };

  const yieldBonus = val('jianghuai_seeds', 'yieldBonus', 0);
  const proficiencyMult = val('veteran_mentorship', 'proficiencyMult', 1);
  const starterExp = val('veteran_mentorship', 'starterExp', 0);
  const starterStarBoostCount = val('veteran_mentorship', 'starterStarBoostCount', 0);
  const startGrain = val('collective_foundation', 'startGrain', 0);
  const startWorkpoints = val('collective_foundation', 'startWorkpoints', 0);
  const startManure = val('collective_foundation', 'startManure', 0);
  const evapReduction = val('bluestone_canal', 'evapReduction', 0);
  const droughtMitigation = val('bluestone_canal', 'droughtMitigation', 0);
  const waterBonus = val('bluestone_canal', 'waterBonus', 0);
  const startReputation = val('red_flag_prestige', 'startReputation', 0);
  const redFlagOrderBonus = val('red_flag_prestige', 'orderRewardBonus', 0);
  const buildCostDiscount = val('artisan_housing', 'buildCostDiscount', 0);
  const dormRestBonus = val('artisan_housing', 'dormRestBonus', 0);
  const buildSpeedBonus = val('solar_craft', 'buildSpeedBonus', 0);
  const moraleFloorBonus = val('solar_craft', 'moraleFloorBonus', 0);
  const festivalRewardBonus = val('solar_craft', 'festivalRewardBonus', 0);
  const processingOutputBonus = val('reform_pioneer', 'processingOutputBonus', 0);
  const marketOrderWpBonus = val('reform_pioneer', 'marketOrderWpBonus', 0);
  const orderRewardBonus = +(redFlagOrderBonus + marketOrderWpBonus).toFixed(4);

  const activePerks = LEGACY_PERKS
    .map((p) => ({ id: p.id, name: p.name, level: lv(p.id), maxLevel: p.maxLevel, shortTag: p.shortTag }))
    .filter((p) => p.level > 0);

  return {
    yieldBonus,
    yieldMult: +(1 + yieldBonus).toFixed(4),
    proficiencyMult,
    starterExp,
    starterStarBoostCount,
    startGrain,
    startWorkpoints,
    startManure,
    evapReduction,
    evapMult: +(1 - evapReduction).toFixed(4),
    droughtMitigation,
    waterBonus,
    startReputation,
    orderRewardBonus,
    orderRewardMult: +(1 + orderRewardBonus).toFixed(4),
    buildCostDiscount,
    buildCostMult: +(1 - buildCostDiscount).toFixed(4),
    dormRestBonus,
    buildSpeedBonus,
    buildSpeedMult: +(1 + buildSpeedBonus).toFixed(4),
    moraleFloorBonus,
    festivalRewardBonus,
    festivalRewardMult: +(1 + festivalRewardBonus).toFixed(4),
    processingOutputBonus,
    processingOutputMult: +(1 + processingOutputBonus).toFixed(4),
    marketOrderWpBonus,
    marketOrderWpMult: +(1 + marketOrderWpBonus).toFixed(4),
    activePerks
  };
}

/** 统计当前可用村志点可购买的天赋项数（用于角标提示） */
export function getAffordableLegacyPerkCount(state) {
  const legacy = unwrapLegacyObject(state);
  if (!legacy || !legacy.points) return 0;
  let count = 0;
  for (const perk of LEGACY_PERKS) {
    if (canPurchaseLegacyPerk(legacy, perk.id).ok) count += 1;
  }
  return count;
}

/** 将村志开局加成应用到新开局状态上 */
export function applyLegacyStarterBonuses(state) {
  if (!state || typeof state !== 'object') return state;
  const bonuses = getLegacyBonuses(state);

  if (bonuses.startGrain > 0) {
    const cap = Number(state.grainCap) || 2000;
    state.grain = Math.min(cap, (Number(state.grain) || 0) + bonuses.startGrain);
  }
  if (bonuses.startWorkpoints > 0) {
    state.workpoints = (Number(state.workpoints) || 0) + bonuses.startWorkpoints;
  }
  if (bonuses.startManure > 0) {
    state.manure = (Number(state.manure) || 0) + bonuses.startManure;
  }
  if (bonuses.startReputation > 0) {
    state.reputation = Math.min(100, (Number(state.reputation) || 55) + bonuses.startReputation);
  }
  if (bonuses.moraleFloorBonus > 0) {
    state.morale = Math.min(100, (Number(state.morale) || 76) + Math.min(10, bonuses.moraleFloorBonus));
  }

  if ((bonuses.starterExp > 0 || bonuses.starterStarBoostCount > 0) && Array.isArray(state.villagers)) {
    ensureSpecialtyState(state);
    if (bonuses.starterExp > 0) {
      for (const v of state.villagers) {
        gainProficiency(state, v, bonuses.starterExp);
      }
    }
    if (bonuses.starterStarBoostCount > 0) {
      // 优先提拔老把式或前列骨干至至少 2 星
      const ranked = [...state.villagers].sort((a, b) => {
        const aVet = a.specialty && a.specialty.id === 'veteran' ? 1 : 0;
        const bVet = b.specialty && b.specialty.id === 'veteran' ? 1 : 0;
        return bVet - aVet;
      });
      let boosted = 0;
      for (const v of ranked) {
        if (boosted >= bonuses.starterStarBoostCount) break;
        if (v.specialty && v.specialty.stars < 2) {
          v.specialty.stars = 2;
          v.specialty.exp = 0;
          boosted += 1;
        }
      }
    }
  }
  return state;
}

/**
 * 载入村志 · 开启新周目：
 * - 结算本周目村志点并写入历代村志记录
 * - 保留村志点数、已购永久天赋、已收集二十四节气农谚图鉴与已解锁社员人物志图鉴
 * - 通过 `createFreshStateFn()` 重置新周目，世代号 `generation + 1`，并应用全部开局传承加成
 */
export function buildNextEraState(currentState, createFreshStateFn, opts = {}) {
  if (!currentState || typeof createFreshStateFn !== 'function') return null;
  const prevLegacy = ensureLegacyState(currentState, null);
  const check = canAscendEra(currentState);
  if (!check.ok && !opts.force) {
    currentState.lastToast = check.reason;
    return null;
  }

  const calc = calculateChroniclePoints(currentState);
  const nextGeneration = (prevLegacy.generation || 1) + 1;

  // 合并跨周目图鉴收藏（农谚 + 社员故事）
  const archiveAlmanacIds = uniqueSortedNumbers([
    ...prevLegacy.archiveAlmanacIds,
    ...(currentState.almanac && Array.isArray(currentState.almanac.collectedIds) ? currentState.almanac.collectedIds : [])
  ]);
  const archiveStoryIds = uniqueStrings([
    ...prevLegacy.archiveStoryIds,
    ...(currentState.stories && Array.isArray(currentState.stories.unlockedIds) ? currentState.stories.unlockedIds : [])
  ]);

  const historyEntry = {
    generation: prevLegacy.generation || 1,
    endYear: Math.floor(Number(currentState.year) || 1965),
    endTerm: getSolarTerm(currentState.termIndex || 0).name,
    pointsEarned: calc.total,
    totalGrain: calc.metrics.effectiveGrain,
    population: calc.metrics.peakPop,
    redFlags: calc.metrics.redFlags,
    reputation: calc.metrics.reputation,
    victory: calc.metrics.victoryBonus
  };

  const carriedLegacy = {
    version: LEGACY_VERSION,
    generation: nextGeneration,
    points: prevLegacy.points + calc.total,
    lifetimePoints: prevLegacy.lifetimePoints + calc.total,
    perks: normalizePerks(prevLegacy.perks),
    eraHistory: [historyEntry, ...prevLegacy.eraHistory].slice(0, 20),
    archiveAlmanacIds,
    archiveStoryIds,
    lastAscension: {
      fromGeneration: prevLegacy.generation || 1,
      toGeneration: nextGeneration,
      pointsEarned: calc.total,
      breakdown: calc.breakdown
    },
    runStats: {
      totalGrainHarvested: 0,
      peakPopulation: 10,
      ordersCompleted: 0,
      festivalsCompleted: 0
    }
  };

  const fresh = createFreshStateFn();
  fresh.legacy = carriedLegacy;
  fresh.legacy.runStats.peakPopulation = Array.isArray(fresh.villagers) ? fresh.villagers.length : 10;

  // 将已保留的农谚与人物志图鉴无缝预载入新周目
  const startTermIdx = ((Number(fresh.termIndex) || 0) % 24 + 24) % 24;
  const mergedAlmanacIds = uniqueSortedNumbers([...archiveAlmanacIds, startTermIdx]);
  fresh.legacy.archiveAlmanacIds = mergedAlmanacIds;
  fresh.almanac = {
    ...(fresh.almanac || {}),
    version: 1,
    collectedIds: mergedAlmanacIds,
    claimedSeasons: [],
    activeFestival: null,
    completedFestivals: [],
    festivalClaimCount: 0,
    lastProcessedTerm: -1
  };
  fresh.stories = {
    ...(fresh.stories || {}),
    version: 1,
    pending: [],
    resolvedHistory: [],
    unlockedIds: [...archiveStoryIds],
    nextSeq: 1,
    lastTriggerTerm: -99,
    migrationBoostTerms: 0,
    migrationBoostValue: 0
  };

  applyLegacyStarterBonuses(fresh);
  saveLegacyToStorage(fresh.legacy, opts.storage || null);

  // 写入新世代村志首条记录
  const bonuses = getLegacyBonuses(fresh);
  const perkNote = bonuses.activePerks.length > 0
    ? `已继承 ${bonuses.activePerks.length} 项村志天赋（${bonuses.activePerks.map((p) => `${p.name} Lv.${p.level}`).join('、')}）。`
    : '可在「村志传承」页消费村志点点亮永久天赋。';

  if (Array.isArray(fresh.chronicle)) {
    const term = getSolarTerm(fresh.termIndex || 0);
    fresh.chronicle.unshift({
      stamp: `${fresh.year}年 · ${term.name}`,
      title: `第 ${nextGeneration} 世开篇 · 载入村志续新章`,
      text: `第 ${historyEntry.generation} 世载入村志，获评 ${calc.total} 点村志点（现有 ${fresh.legacy.points} 点）！已承袭 ${mergedAlmanacIds.length} 张节气农谚与 ${archiveStoryIds.length} 篇人物志。${perkNote}`
    });
  }
  fresh.lastToast = `已开启第 ${nextGeneration} 世新周目！上世结算村志点 +${calc.total}（现有 ${fresh.legacy.points} 点）`;
  return fresh;
}
