// 自由集市行市贸易引擎（S1→S2 过渡 · 1978–1992 江淮镇集议价与应急调剂）
//
// 存档字段：
//   state.market —— { version, termKey, year, termIndex, soldThisTerm, boughtThisTerm,
//                     specialtyStock, soldLifetime, totalWorkpointsEarned,
//                     totalWorkpointsSpent, totalTrades, lastBulletin, log }
//
// 核心机制：
//   1. 基于 (year, termIndex) 生成完全确定性（零随机漂移）的节气行情价目表（0.80×–1.35×）
//   2. 覆盖余粮（grain）、精面粉（flour）、菜籽油（oil）、竹编箩筐（baskets）及江南绿茶（tea）特产
//   3. 每节气防通胀收购上限 + 最低口粮安全线保护（严禁卖到低于口粮安全线）
//   4. 村内已落成「自由集市摊位（market_stall）」每座提供 +8% 成交溢价（最高 +24%），
//      研发「联产承包责任制（contract_responsibility）」额外 +15% 集市交易工分
//   5. 支持工分紧急购入农家肥或应急口粮（定价严格高于最高卖价，杜绝套利刷分）

import { getSolarTerm } from '../data/solarTerms.js';
import { ensureProcessingState, getGrainSafetyReserve } from './processing.js';
import { pushFeedback } from './sim/simCore.js';

export const MARKET_MIN_MULTIPLIER = 0.80;
export const MARKET_MAX_MULTIPLIER = 1.35;
export const MARKET_STALL_BONUS_PER_BUILDING = 0.08;
export const MARKET_STALL_BONUS_CAP = 0.24;
export const CONTRACT_TECH_MARKET_BONUS = 0.15;

const MAX_LOG_LEN = 12;

export const MARKET_ITEM_IDS = Object.freeze(['grain', 'flour', 'oil', 'baskets', 'tea']);

export const MARKET_ITEMS = Object.freeze({
  grain: Object.freeze({
    id: 'grain',
    name: '集体余粮',
    shortName: '余粮',
    unit: '斤',
    icon: 'grain',
    category: '主粮余粮',
    source: 'grain',
    baseWpPerUnit: 0.36,
    defaultQty: 50,
    termCap: 300,
    respectsGrainSafetyReserve: true,
    seasonMultipliers: Object.freeze({ 春: 1.12, 夏: 0.94, 秋: 0.90, 冬: 1.08 }),
    peakTerms: Object.freeze([2, 3, 4, 5, 22, 23]),
    valleyTerms: Object.freeze([8, 9, 14, 15]),
    desc: '超出最低口粮安全线的余粮可入集市议价变现工分；青黄不接的冬春行情更俏。'
  }),
  flour: Object.freeze({
    id: 'flour',
    name: '精面粉',
    shortName: '精面粉',
    unit: '斤',
    icon: 'grain',
    category: '工坊加工',
    source: 'goods',
    goodId: 'flour',
    baseWpPerUnit: 0.82,
    defaultQty: 15,
    termCap: 120,
    respectsGrainSafetyReserve: false,
    seasonMultipliers: Object.freeze({ 春: 1.08, 夏: 0.92, 秋: 0.96, 冬: 1.12 }),
    peakTerms: Object.freeze([21, 22, 23, 0, 3, 4]),
    valleyTerms: Object.freeze([8, 9, 10]),
    desc: '集体磨坊石磨细研的头道白面，腊月年关与春荒集市极受欢迎。'
  }),
  oil: Object.freeze({
    id: 'oil',
    name: '菜籽油',
    shortName: '菜籽油',
    unit: '斤',
    icon: 'water-drop',
    category: '工坊加工',
    source: 'goods',
    goodId: 'oil',
    baseWpPerUnit: 1.72,
    defaultQty: 10,
    termCap: 60,
    respectsGrainSafetyReserve: false,
    seasonMultipliers: Object.freeze({ 春: 1.02, 夏: 0.90, 秋: 1.04, 冬: 1.14 }),
    peakTerms: Object.freeze([21, 22, 23, 0, 15]),
    valleyTerms: Object.freeze([6, 7, 8]),
    desc: '土法木榨浓香菜籽油，中秋与年关炸货旺季常现行情看涨。'
  }),
  baskets: Object.freeze({
    id: 'baskets',
    name: '竹编箩筐',
    shortName: '竹箩筐',
    unit: '只',
    icon: 'manure',
    category: '工坊加工',
    source: 'goods',
    goodId: 'baskets',
    baseWpPerUnit: 1.35,
    defaultQty: 6,
    termCap: 36,
    respectsGrainSafetyReserve: false,
    seasonMultipliers: Object.freeze({ 春: 1.02, 夏: 1.12, 秋: 1.14, 冬: 0.88 }),
    peakTerms: Object.freeze([7, 8, 13, 14, 15]),
    valleyTerms: Object.freeze([19, 20, 21, 22]),
    desc: '江淮青竹精编挑粮筐，芒种双抢与秋分大收前夕需求最旺。'
  }),
  tea: Object.freeze({
    id: 'tea',
    name: '江南绿茶',
    shortName: '江南绿茶',
    unit: '斤',
    icon: 'season-spring',
    category: '经济特产',
    source: 'specialty',
    cropId: 'tea',
    baseWpPerUnit: 2.40,
    defaultQty: 10,
    termCap: 60,
    respectsGrainSafetyReserve: false,
    seasonMultipliers: Object.freeze({ 春: 1.16, 夏: 0.96, 秋: 1.08, 冬: 0.92 }),
    peakTerms: Object.freeze([4, 5, 14, 15]),
    valleyTerms: Object.freeze([10, 11, 20, 21]),
    desc: '江淮丘陵明前雨前与白露秋茶，逢清明、谷雨、秋分茶市行情高涨，经济价值出众。'
  })
});

export const MARKET_SUPPLY_IDS = Object.freeze(['manure', 'emergency_grain']);

export const MARKET_SUPPLIES = Object.freeze({
  manure: Object.freeze({
    id: 'manure',
    name: '应急农家肥',
    unit: '份',
    icon: 'manure',
    baseCostWorkpoints: 28,
    grant: Object.freeze({ manure: 2 }),
    grantLabel: '农家肥 +2 份',
    termCap: 3,
    seasonMultipliers: Object.freeze({ 春: 1.08, 夏: 1.00, 秋: 1.04, 冬: 0.90 }),
    desc: '向邻队集市急调 2 份腐熟农家肥，救急薄田地力或补齐榨油坊原料。'
  }),
  emergency_grain: Object.freeze({
    id: 'emergency_grain',
    name: '应急口粮',
    unit: '斤',
    icon: 'relief-sack',
    baseCostWorkpoints: 68, // >= 0.725 工分/斤，严格高于余粮最高卖价（0.676 工分/斤），彻底杜绝套利
    grant: Object.freeze({ grain: 80 }),
    grantLabel: '集体口粮 +80 斤',
    termCap: 3,
    seasonMultipliers: Object.freeze({ 春: 1.10, 夏: 0.95, 秋: 0.92, 冬: 1.08 }),
    desc: '用集体工分从镇粮市平抑调剂 80 斤应急口粮，旱灾或断粮前夕稳住口粮安全线。'
  })
});

function clamp(n, min, max) {
  const v = Number(n);
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function clampNonNegInt(n) {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** 确定性字符串哈希（FNV-1a 32-bit） */
function hashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/** 确定性波动函数，返回 [-1, 1] */
function deterministicWave(seedInt) {
  let x = (seedInt ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 2147483647.5 - 1;
}

function normalizeYear(year) {
  const y = Math.floor(Number(year));
  return Number.isFinite(y) && y >= 1965 ? y : 1965;
}

function normalizeTermIndex(termIndex) {
  const t = Math.floor(Number(termIndex));
  if (!Number.isFinite(t)) return 0;
  return ((t % 24) + 24) % 24;
}

function makeTermKey(year, termIndex) {
  return `${normalizeYear(year)}:${normalizeTermIndex(termIndex)}`;
}

function getHqTileId(state) {
  const hq = Array.isArray(state && state.tiles) ? state.tiles.find((t) => t && t.kind === 'hq') : null;
  return hq ? hq.id : 'A1';
}

function pushMarketLog(state, text) {
  const m = state && state.market;
  if (!m) return;
  if (!Array.isArray(m.log)) m.log = [];
  m.log.unshift(text);
  if (m.log.length > MAX_LOG_LEN) m.log.length = MAX_LOG_LEN;
}

/** 计算村内已落成「自由集市摊位（market_stall）」溢价（每座 +8%，最高 +24%） */
export function getMarketStallBonus(state) {
  const tiles = Array.isArray(state && state.tiles) ? state.tiles : [];
  let stallCount = 0;
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (t && t.kind === 'market_stall' && t.fog === 'unlocked') {
      stallCount += 1;
    }
  }
  const rate = +Math.min(MARKET_STALL_BONUS_CAP, stallCount * MARKET_STALL_BONUS_PER_BUILDING).toFixed(4);
  return {
    stallCount,
    rate,
    pct: Math.round(rate * 100),
    capPct: Math.round(MARKET_STALL_BONUS_CAP * 100)
  };
}

/** 是否已研发「联产承包责任制」农政科技（集市交易工分 +15%） */
export function hasContractResponsibilityBonus(state) {
  return Boolean(state && Array.isArray(state.techs) && state.techs.includes('contract_responsibility'));
}

/** 兼容旧档：初始化/修复 state.market 字段 */
export function ensureMarketState(state) {
  if (!state || typeof state !== 'object') return state;

  const year = normalizeYear(state.year);
  const termIndex = normalizeTermIndex(state.termIndex);
  const expectedKey = makeTermKey(year, termIndex);

  if (!state.market || typeof state.market !== 'object' || Array.isArray(state.market)) {
    state.market = {};
  }
  const m = state.market;
  m.version = 1;
  if (typeof m.termKey !== 'string' || !m.termKey) {
    m.termKey = expectedKey;
  }
  if (!Number.isFinite(Number(m.year))) m.year = year;
  if (!Number.isFinite(Number(m.termIndex))) m.termIndex = termIndex;

  if (!m.soldThisTerm || typeof m.soldThisTerm !== 'object' || Array.isArray(m.soldThisTerm)) {
    m.soldThisTerm = {};
  }
  if (!m.soldLifetime || typeof m.soldLifetime !== 'object' || Array.isArray(m.soldLifetime)) {
    m.soldLifetime = {};
  }
  for (const id of MARKET_ITEM_IDS) {
    m.soldThisTerm[id] = clampNonNegInt(m.soldThisTerm[id]);
    m.soldLifetime[id] = clampNonNegInt(m.soldLifetime[id]);
  }

  if (!m.boughtThisTerm || typeof m.boughtThisTerm !== 'object' || Array.isArray(m.boughtThisTerm)) {
    m.boughtThisTerm = {};
  }
  for (const id of MARKET_SUPPLY_IDS) {
    m.boughtThisTerm[id] = clampNonNegInt(m.boughtThisTerm[id]);
  }

  if (!m.specialtyStock || typeof m.specialtyStock !== 'object' || Array.isArray(m.specialtyStock)) {
    m.specialtyStock = {};
  }
  for (const id of MARKET_ITEM_IDS) {
    if (MARKET_ITEMS[id].source === 'specialty') {
      m.specialtyStock[id] = clampNonNegInt(m.specialtyStock[id]);
    }
  }

  m.totalWorkpointsEarned = clampNonNegInt(m.totalWorkpointsEarned);
  m.totalWorkpointsSpent = clampNonNegInt(m.totalWorkpointsSpent);
  m.totalTrades = clampNonNegInt(m.totalTrades);
  if (typeof m.lastBulletin !== 'string') m.lastBulletin = '';
  if (!Array.isArray(m.log)) m.log = [];

  return state;
}

/** 增加经济作物特产库存（如收获江南绿茶后供自由集市售卖，自动初始化 state.market 且防 NaN） */
export function addMarketSpecialtyStock(state, itemId, amount) {
  if (!state || typeof state !== 'object') {
    return { ok: false, itemId: itemId || '', added: 0, stock: 0 };
  }
  ensureMarketState(state);
  const item = MARKET_ITEMS[itemId];
  const current = item && item.source === 'specialty'
    ? clampNonNegInt(state.market.specialtyStock[itemId])
    : 0;
  const qty = clampNonNegInt(amount);
  if (!item || item.source !== 'specialty' || qty <= 0) {
    if (item && item.source === 'specialty') {
      state.market.specialtyStock[itemId] = current;
    }
    return { ok: false, itemId: itemId || '', added: 0, stock: current };
  }
  const next = current + qty;
  state.market.specialtyStock[itemId] = next;
  return {
    ok: true,
    itemId,
    added: qty,
    stock: next
  };
}

function classifyTrend(multiplier) {
  if (multiplier >= 1.12) {
    return { trend: 'up', trendLabel: '行情看涨' };
  }
  if (multiplier <= 0.92) {
    return { trend: 'down', trendLabel: '行情略跌' };
  }
  return { trend: 'flat', trendLabel: '行情平稳' };
}

/**
 * 纯函数：基于 (year, termIndex) 生成确定性节气行情价目表（0.80×–1.35×）与快讯
 */
export function getMarketPriceTable(year = 1965, termIndex = 0) {
  const normYear = normalizeYear(year);
  const normTerm = normalizeTermIndex(termIndex);
  const term = getSolarTerm(normTerm);
  const season = term.season;

  const items = MARKET_ITEM_IDS.map((id) => {
    const def = MARKET_ITEMS[id];
    const seasonBase = def.seasonMultipliers[season] ?? 1.0;
    const termBias = def.peakTerms.includes(normTerm)
      ? 0.12
      : def.valleyTerms.includes(normTerm)
        ? -0.10
        : 0;
    const wave = deterministicWave(hashStr(`${id}:${normYear}:${normTerm}:qinghe-free-market-v1`));
    const noise = wave * 0.11;
    const multiplier = round2(
      clamp(seasonBase + termBias + noise, MARKET_MIN_MULTIPLIER, MARKET_MAX_MULTIPLIER)
    );
    const { trend, trendLabel } = classifyTrend(multiplier);
    const unitWp = round2(def.baseWpPerUnit * multiplier);

    return {
      id: def.id,
      name: def.name,
      shortName: def.shortName,
      unit: def.unit,
      icon: def.icon,
      category: def.category,
      source: def.source,
      baseWpPerUnit: def.baseWpPerUnit,
      multiplier,
      unitWp,
      trend,
      trendLabel,
      defaultQty: def.defaultQty,
      termCap: def.termCap,
      respectsGrainSafetyReserve: def.respectsGrainSafetyReserve,
      desc: def.desc
    };
  });

  const supplyPrices = {};
  for (const sid of MARKET_SUPPLY_IDS) {
    const sup = MARKET_SUPPLIES[sid];
    const sBase = sup.seasonMultipliers[season] ?? 1.0;
    const sWave = deterministicWave(hashStr(`supply:${sid}:${normYear}:${normTerm}:qinghe-free-market-v1`));
    const mult = round2(clamp(sBase + sWave * 0.08, 0.85, 1.25));
    supplyPrices[sid] = {
      id: sup.id,
      multiplier: mult,
      costWorkpoints: Math.max(10, Math.round(sup.baseCostWorkpoints * mult))
    };
  }

  let topItem = items[0];
  let lowItem = items[0];
  for (let i = 1; i < items.length; i++) {
    if (items[i].multiplier > topItem.multiplier) topItem = items[i];
    if (items[i].multiplier < lowItem.multiplier) lowItem = items[i];
  }

  const headline = topItem.trend === 'up'
    ? `【${term.name}行市快讯】${topItem.name}紧俏走高（${topItem.multiplier.toFixed(2)}× · ${topItem.trendLabel}），趁高出货工分最划算；${lowItem.name}暂处 ${lowItem.multiplier.toFixed(2)}×（${lowItem.trendLabel}），可择时再售。`
    : `【${term.name}行市快讯】本季青禾集市购销平稳，${topItem.name}领跑行市（${topItem.multiplier.toFixed(2)}×），余粮出货务必守住最低口粮安全线。`;

  return {
    year: normYear,
    termIndex: normTerm,
    termName: term.name,
    season,
    items,
    supplyPrices,
    topItem,
    lowItem,
    headline
  };
}

function getItemOwnedStock(state, def) {
  if (def.source === 'grain') {
    return clampNonNegInt(state.grain);
  }
  if (def.source === 'goods') {
    return clampNonNegInt(state.goods && state.goods[def.goodId]);
  }
  if (def.source === 'specialty') {
    const inMarket = clampNonNegInt(state.market && state.market.specialtyStock && state.market.specialtyStock[def.id]);
    const inGoods = clampNonNegInt(state.goods && state.goods[def.id]);
    return inMarket + inGoods;
  }
  return 0;
}

function deductItemStock(state, def, qty) {
  if (def.source === 'grain') {
    state.grain = Math.max(0, (state.grain || 0) - qty);
    return;
  }
  if (def.source === 'goods') {
    state.goods[def.goodId] = Math.max(0, clampNonNegInt(state.goods[def.goodId]) - qty);
    return;
  }
  if (def.source === 'specialty') {
    const inMarket = clampNonNegInt(state.market.specialtyStock[def.id]);
    const takeMarket = Math.min(inMarket, qty);
    state.market.specialtyStock[def.id] = inMarket - takeMarket;
    const rem = qty - takeMarket;
    if (rem > 0 && state.goods && typeof state.goods[def.id] === 'number') {
      state.goods[def.id] = Math.max(0, clampNonNegInt(state.goods[def.id]) - rem);
    }
  }
}

/**
 * 获取当前自由集市完整行市快照（行情价、摊位与农政加成、口粮安全线、额度、可售/可购状态）
 */
export function getMarketSnapshot(state) {
  const s = state && typeof state === 'object' ? state : { year: 1965, termIndex: 0 };
  ensureMarketState(s);
  ensureProcessingState(s);

  const table = getMarketPriceTable(s.year, s.termIndex);
  const stall = getMarketStallBonus(s);
  const hasContractTech = hasContractResponsibilityBonus(s);
  const techBonusRate = hasContractTech ? CONTRACT_TECH_MARKET_BONUS : 0;
  const totalBonusRate = +(stall.rate + techBonusRate).toFixed(4);
  const grainSafetyReserve = getGrainSafetyReserve(s);
  const currentGrain = clampNonNegInt(s.grain);
  const safeSellableGrain = Math.max(0, currentGrain - grainSafetyReserve);
  const currentWp = clampNonNegInt(s.workpoints);
  const grainCap = typeof s.grainCap === 'number' && Number.isFinite(s.grainCap) ? s.grainCap : Infinity;

  const items = table.items.map((q) => {
    const def = MARKET_ITEMS[q.id];
    const owned = getItemOwnedStock(s, def);
    const soldThisTerm = clampNonNegInt(s.market.soldThisTerm[q.id]);
    const remainingCap = Math.max(0, def.termCap - soldThisTerm);
    const stockAboveSafety = def.respectsGrainSafetyReserve ? safeSellableGrain : owned;
    const sellableQty = Math.min(stockAboveSafety, remainingCap);
    const effectiveUnitWp = round2(q.baseWpPerUnit * q.multiplier * (1 + totalBonusRate));
    const batchQty = sellableQty > 0 ? Math.min(def.defaultQty, sellableQty) : def.defaultQty;
    const batchPayoutWp = Math.max(1, Math.round(batchQty * q.baseWpPerUnit * q.multiplier * (1 + totalBonusRate)));

    let blockReason = '';
    if (remainingCap <= 0) {
      blockReason = `本节气收购额度已满（${def.termCap}${def.unit}），待下个节气刷新`;
    } else if (def.respectsGrainSafetyReserve && safeSellableGrain <= 0) {
      blockReason = `触及最低口粮安全线（${grainSafetyReserve} 斤），余粮禁售保护中`;
    } else if (owned <= 0) {
      blockReason = `当前暂无${def.name}库存`;
    }

    return {
      ...q,
      owned,
      soldThisTerm,
      remainingCap,
      stockAboveSafety,
      sellableQty,
      effectiveUnitWp,
      batchQty,
      batchPayoutWp,
      canSell: sellableQty > 0,
      blockReason
    };
  });

  const supplies = MARKET_SUPPLY_IDS.map((sid) => {
    const def = MARKET_SUPPLIES[sid];
    const priceInfo = table.supplyPrices[sid];
    const boughtThisTerm = clampNonNegInt(s.market.boughtThisTerm[sid]);
    const remainingCap = Math.max(0, def.termCap - boughtThisTerm);
    const granaryFull = Boolean(def.grant.grain && grainCap < Infinity && currentGrain >= grainCap);

    let blockReason = '';
    if (remainingCap <= 0) {
      blockReason = `本节气限购 ${def.termCap} 次已用完`;
    } else if (granaryFull) {
      blockReason = '集体粮仓已满，无需调剂口粮';
    } else if (currentWp < priceInfo.costWorkpoints) {
      blockReason = `集体工分不足（需 ${priceInfo.costWorkpoints} 分）`;
    }

    return {
      ...def,
      multiplier: priceInfo.multiplier,
      costWorkpoints: priceInfo.costWorkpoints,
      boughtThisTerm,
      remainingCap,
      canBuy: remainingCap > 0 && !granaryFull && currentWp >= priceInfo.costWorkpoints,
      blockReason
    };
  });

  const seasonTip = stall.stallCount > 0
    ? `村内已建成 ${stall.stallCount} 座自由集市摊位，所有卖出享 +${stall.pct}% 成交溢价（上限 +${stall.capPct}%）${hasContractTech ? '；联产承包责任制再享 +15% 工分' : ''}。`
    : `在村中建造「自由集市摊位」每座可享 +8% 集市成交溢价（最多 3 座 +24%）。`;

  return {
    year: table.year,
    termIndex: table.termIndex,
    termName: table.termName,
    season: table.season,
    headline: table.headline,
    seasonTip,
    grain: currentGrain,
    grainCap,
    grainSafetyReserve,
    safeSellableGrain,
    workpoints: currentWp,
    manure: clampNonNegInt(s.manure),
    stallCount: stall.stallCount,
    stallBonusRate: stall.rate,
    stallBonusPct: stall.pct,
    stallBonusCapPct: stall.capPct,
    hasContractTech,
    techBonusRate,
    techBonusPct: Math.round(techBonusRate * 100),
    totalBonusRate,
    totalBonusPct: Math.round(totalBonusRate * 100),
    items,
    supplies,
    totals: {
      workpointsEarned: s.market.totalWorkpointsEarned,
      workpointsSpent: s.market.totalWorkpointsSpent,
      trades: s.market.totalTrades,
      soldLifetime: { ...s.market.soldLifetime }
    },
    log: [...s.market.log]
  };
}

/**
 * 自由集市卖出余粮 / 加工成品 / 经济特产换取集体工分
 * - 强制执行最低口粮安全线保护（余粮绝不允许卖到低于安全线）
 * - 强制执行每节气防通胀收购上限
 * - 自动叠加自由集市摊位溢价（+8%/座，上限 +24%）与联产承包责任制加成（+15%）
 */
export function sellMarketItem(state, itemId, qty) {
  if (!state || typeof state !== 'object') {
    return { ok: false, reason: 'invalid_state', msg: '无效的存档状态' };
  }
  ensureMarketState(state);
  ensureProcessingState(state);

  const def = MARKET_ITEMS[itemId];
  if (!def) {
    return { ok: false, reason: 'unknown_item', msg: '集市暂不收购该物资' };
  }

  const snapshot = getMarketSnapshot(state);
  const itemSnap = snapshot.items.find((x) => x.id === itemId);
  const owned = itemSnap.owned;
  const remainingCap = itemSnap.remainingCap;

  if (remainingCap <= 0) {
    return {
      ok: false,
      reason: 'term_cap_reached',
      remainingCap: 0,
      termCap: def.termCap,
      msg: `本节气${def.name}集市收购额度（${def.termCap}${def.unit}）已满，请等下个节气再售`
    };
  }

  // 解析数量：支持 'all' / 'max' 自动取安全可卖最大值
  let sellQty;
  if (qty === 'all' || qty === 'max' || qty === undefined || qty === null) {
    sellQty = itemSnap.sellableQty;
    if (sellQty <= 0) {
      if (def.respectsGrainSafetyReserve && snapshot.safeSellableGrain <= 0) {
        return {
          ok: false,
          reason: 'grain_safety_reserve',
          safetyReserve: snapshot.grainSafetyReserve,
          maxSellable: 0,
          msg: `已触及最低口粮安全线（${snapshot.grainSafetyReserve} 斤），严禁卖出救命口粮！`
        };
      }
      return {
        ok: false,
        reason: 'insufficient_stock',
        owned,
        msg: `${def.name}库存不足（现有 ${owned}${def.unit}）`
      };
    }
  } else {
    sellQty = Math.floor(Number(qty));
    if (!Number.isFinite(sellQty) || sellQty <= 0) {
      return { ok: false, reason: 'invalid_qty', msg: '卖出数量必须为正整数' };
    }
  }

  // 口粮安全线硬保护：绝不允许卖到低于安全线
  if (def.respectsGrainSafetyReserve) {
    const reserve = snapshot.grainSafetyReserve;
    const safeMax = Math.min(snapshot.safeSellableGrain, remainingCap);
    if (owned <= reserve || owned - sellQty < reserve) {
      return {
        ok: false,
        reason: 'grain_safety_reserve',
        safetyReserve: reserve,
        maxSellable: Math.max(0, safeMax),
        msg: safeMax > 0
          ? `卖出 ${sellQty} 斤将跌破最低口粮安全线（${reserve} 斤），当前安全可卖上限为 ${safeMax} 斤！`
          : `已触及最低口粮安全线（${reserve} 斤），严禁卖出救命口粮！`
      };
    }
  }

  if (owned < sellQty) {
    return {
      ok: false,
      reason: 'insufficient_stock',
      owned,
      msg: `${def.name}库存不足（现有 ${owned}${def.unit}，拟售 ${sellQty}${def.unit}）`
    };
  }

  if (sellQty > remainingCap) {
    return {
      ok: false,
      reason: 'term_cap_reached',
      remainingCap,
      termCap: def.termCap,
      msg: `超出本节气${def.name}收购防通胀上限，当前本节气剩余可售 ${remainingCap}${def.unit}`
    };
  }

  const baseWp = sellQty * def.baseWpPerUnit * itemSnap.multiplier;
  const totalBonusRate = snapshot.totalBonusRate;
  const workpoints = Math.max(1, Math.round(baseWp * (1 + totalBonusRate)));

  deductItemStock(state, def, sellQty);
  state.workpoints = (Number.isFinite(Number(state.workpoints)) ? Number(state.workpoints) : 0) + workpoints;
  state.seasonWorkpoints = (Number.isFinite(Number(state.seasonWorkpoints)) ? Number(state.seasonWorkpoints) : 0) + workpoints;

  state.market.soldThisTerm[itemId] += sellQty;
  state.market.soldLifetime[itemId] += sellQty;
  state.market.totalWorkpointsEarned += workpoints;
  state.market.totalTrades += 1;

  const bonusNotes = [];
  if (snapshot.stallBonusPct > 0) bonusNotes.push(`摊位+${snapshot.stallBonusPct}%`);
  if (snapshot.techBonusPct > 0) bonusNotes.push(`联产承包+${snapshot.techBonusPct}%`);
  const bonusStr = bonusNotes.length > 0 ? `（含${bonusNotes.join('、')}）` : '';

  const msg = `自由集市售出 ${def.name} ${sellQty}${def.unit}（${itemSnap.multiplier.toFixed(2)}×）${bonusStr}：工分 +${workpoints}！`;
  pushMarketLog(state, `${snapshot.termName}售出 ${def.name} ${sellQty}${def.unit} → 工分 +${workpoints}`);
  if (!state.offlineQuiet) {
    state.lastToast = msg;
    pushFeedback(state, { type: 'market_sell', tileId: getHqTileId(state), text: `集市+${workpoints}分`, tone: 'gold' });
  }

  return {
    ok: true,
    itemId,
    name: def.name,
    unit: def.unit,
    qty: sellQty,
    multiplier: itemSnap.multiplier,
    trendLabel: itemSnap.trendLabel,
    stallCount: snapshot.stallCount,
    stallBonusRate: snapshot.stallBonusRate,
    stallBonusPct: snapshot.stallBonusPct,
    techBonusRate: snapshot.techBonusRate,
    techBonusPct: snapshot.techBonusPct,
    workpoints,
    remainingCap: def.termCap - state.market.soldThisTerm[itemId],
    msg
  };
}

/**
 * 自由集市应急购入物资（用集体工分购入农家肥或应急口粮）
 */
export function buyMarketSupply(state, supplyId) {
  if (!state || typeof state !== 'object') {
    return { ok: false, reason: 'invalid_state', msg: '无效的存档状态' };
  }
  ensureMarketState(state);

  const normalizedId = supplyId === 'grain' ? 'emergency_grain' : supplyId;
  const def = MARKET_SUPPLIES[normalizedId];
  if (!def) {
    return { ok: false, reason: 'unknown_supply', msg: '集市暂无该调剂物资' };
  }

  const snapshot = getMarketSnapshot(state);
  const supSnap = snapshot.supplies.find((x) => x.id === normalizedId);

  if (supSnap.remainingCap <= 0) {
    return {
      ok: false,
      reason: 'term_cap_reached',
      remainingCap: 0,
      termCap: def.termCap,
      msg: `本节气${def.name}限购次数（${def.termCap} 次）已用完，请下节气再来`
    };
  }

  const grainCap = typeof state.grainCap === 'number' && Number.isFinite(state.grainCap) ? state.grainCap : Infinity;
  if (def.grant.grain && grainCap < Infinity && (state.grain || 0) >= grainCap) {
    return {
      ok: false,
      reason: 'granary_full',
      msg: '集体粮仓已满，暂无需购入应急口粮'
    };
  }

  const cost = supSnap.costWorkpoints;
  if ((state.workpoints || 0) < cost) {
    return {
      ok: false,
      reason: 'insufficient_workpoints',
      costWorkpoints: cost,
      msg: `集体工分不足（购入${def.name}需要 ${cost} 分）`
    };
  }

  state.workpoints = Math.max(0, (state.workpoints || 0) - cost);
  const granted = {};
  if (def.grant.manure) {
    state.manure = (state.manure || 0) + def.grant.manure;
    granted.manure = def.grant.manure;
  }
  if (def.grant.grain) {
    const before = state.grain || 0;
    const after = Math.min(grainCap, before + def.grant.grain);
    const added = Math.max(0, Math.round(after - before));
    state.grain = after;
    granted.grain = added;
  }

  state.market.boughtThisTerm[normalizedId] += 1;
  state.market.totalWorkpointsSpent += cost;
  state.market.totalTrades += 1;

  const grantDesc = granted.manure
    ? `农家肥 +${granted.manure} 份`
    : `集体口粮 +${granted.grain} 斤`;
  const msg = `集市调剂购入${def.name}：消耗工分 ${cost} 分，获得 ${grantDesc}！`;
  pushMarketLog(state, `${snapshot.termName}购入 ${def.name}（-${cost}分，${grantDesc}）`);
  if (!state.offlineQuiet) {
    state.lastToast = msg;
    pushFeedback(state, { type: 'market_buy', tileId: getHqTileId(state), text: grantDesc, tone: 'green' });
  }

  return {
    ok: true,
    supplyId: normalizedId,
    name: def.name,
    costWorkpoints: cost,
    granted,
    remainingCap: def.termCap - state.market.boughtThisTerm[normalizedId],
    msg
  };
}

/**
 * 节气推进钩子：刷新节气行情快讯并重置本节气收购/限购防通胀额度
 */
export function onMarketTermAdvance(state) {
  if (!state || typeof state !== 'object') {
    return { ok: false, termKey: '', headline: '', snapshot: null };
  }
  ensureMarketState(state);

  const year = normalizeYear(state.year);
  const termIndex = normalizeTermIndex(state.termIndex);
  const termKey = makeTermKey(year, termIndex);

  for (const id of MARKET_ITEM_IDS) {
    state.market.soldThisTerm[id] = 0;
  }
  for (const sid of MARKET_SUPPLY_IDS) {
    state.market.boughtThisTerm[sid] = 0;
  }

  state.market.year = year;
  state.market.termIndex = termIndex;
  state.market.termKey = termKey;

  const snapshot = getMarketSnapshot(state);
  state.market.lastBulletin = snapshot.headline;

  return {
    ok: true,
    termKey,
    headline: snapshot.headline,
    snapshot
  };
}
