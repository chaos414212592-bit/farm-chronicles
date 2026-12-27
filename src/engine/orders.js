// 公社任务板（订单系统）+ 生产队声望档位
//
// 存档字段：
//   state.reputation  —— 0~100 声望（沿用原有字段），分「普通生产队 → 先进生产队 → 模范大队」三档
//   state.orderBoard  —— { orders, nextSeq, seed, lastRerollTerm, completedCount, expiredCount, abandonedCount,
//                          recentTemplateIds, lastTierId, log }
//
// 接入点（均为最小钩子）：
//   createInitialState / loadState → ensureOrdersState(state)
//   harvestField                  → recordOrderHarvest(state, cropId, amount, tileId)
//   advanceTerm                   → onOrdersTermAdvance(state)   （到期结算 + 补单，不弹窗）
//   人口/招募                      → getReputationBonuses(state)  （招募费、自然迁入概率）

import { CROPS, getUnlockedCrops } from '../data/crops.js';
import { ORDER_TEMPLATES, getOrderTemplate } from '../data/orders.js';
import { getGoodDef } from '../data/processing.js';
import { getLegacyBonuses } from './legacy.js';
import { getProcessedGoodSellQuote } from './processing.js';
import { addChronicle, pushFeedback, getMilestones } from './simulation.js';

export const BASE_ORDER_SLOTS = 3;
export const MAX_ORDER_SLOTS = 5;
export const ORDER_EXPIRE_REPUTATION_PENALTY = 2;
export const DEFAULT_REPUTATION = 55;
export const NON_CONSUMING_ORDER_KINDS = new Set(['sown_fields', 'fertility', 'field_yield']);
export const ORDER_DELIVERY_COOLDOWN_TERMS = Object.freeze({
  sown_fields: 12,
  fertility: 12,
  field_yield: 12,
  grain: 10,
  manure: 10,
  workpoints: 10,
  crop: 8,
  good: 6
});
const RECENT_TEMPLATE_HISTORY = 6;
const REGULAR_RECENT_WEIGHT_MULT = 0.35;
const NON_CONSUMING_RECENT_WEIGHT_MULT = 0.12;
const NON_CONSUMING_STACK_WEIGHT_MULT = 0.25;

export const REPUTATION_TIERS = [
  {
    id: 'ordinary',
    name: '普通生产队',
    min: 0,
    recruitCostMult: 1.0,
    migrationChanceBonus: 0,
    orderSlotBonus: 0,
    orderRewardMult: 1.0,
    perks: ['按部就班完成上级任务，争取评先进']
  },
  {
    id: 'advanced',
    name: '先进生产队',
    min: 70,
    recruitCostMult: 0.9,
    migrationChanceBonus: 0.08,
    orderSlotBonus: 1,
    orderRewardMult: 1.05,
    perks: ['招募安家口粮 -10%', '自然迁入概率 +8%', '任务板可挂单 +1', '任务奖励 +5%']
  },
  {
    id: 'model',
    name: '模范大队',
    min: 90,
    recruitCostMult: 0.8,
    migrationChanceBonus: 0.12,
    orderSlotBonus: 1,
    orderRewardMult: 1.12,
    perks: ['招募安家口粮 -20%', '自然迁入概率 +12%', '任务板可挂单 +1', '任务奖励 +12%']
  }
];

// ===== 声望档位 =====

function clampRep(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return DEFAULT_REPUTATION;
  return Math.max(0, Math.min(100, n));
}

export function getReputationTier(stateOrValue) {
  const rep = typeof stateOrValue === 'number'
    ? clampRep(stateOrValue)
    : clampRep(stateOrValue && stateOrValue.reputation);
  let tier = REPUTATION_TIERS[0];
  for (const t of REPUTATION_TIERS) {
    if (rep >= t.min) tier = t;
  }
  return tier;
}

export function getReputationProgress(state) {
  const rep = clampRep(state && state.reputation);
  const tier = getReputationTier(rep);
  const idx = REPUTATION_TIERS.indexOf(tier);
  const next = REPUTATION_TIERS[idx + 1] || null;
  const floor = tier.min;
  const ceil = next ? next.min : 100;
  const ratio = ceil > floor ? Math.max(0, Math.min(1, (rep - floor) / (ceil - floor))) : 1;
  return {
    reputation: Math.round(rep),
    tier,
    tierIndex: idx,
    next,
    toNext: next ? Math.max(0, Math.ceil(next.min - rep)) : 0,
    ratio
  };
}

/** 供其他模块调用的声望加成：招募费倍率、自然迁入概率加成、挂单数加成、任务奖励倍率 */
export function getReputationBonuses(state) {
  const tier = getReputationTier(state);
  return {
    tierId: tier.id,
    tierName: tier.name,
    recruitCostMult: tier.recruitCostMult,
    migrationChanceBonus: tier.migrationChanceBonus,
    orderSlotBonus: tier.orderSlotBonus,
    orderRewardMult: tier.orderRewardMult
  };
}

export function applyRecruitCostDiscount(state, baseCost) {
  return Math.max(1, Math.round(baseCost * getReputationBonuses(state).recruitCostMult));
}

export function addReputation(state, delta) {
  const before = clampRep(state.reputation);
  state.reputation = clampRep(before + delta);
  return state.reputation - before;
}

// ===== 存档规范化 =====

function makeSeed(state) {
  const base = ((state && state.year) || 1965) * 131 + ((state && state.totalTermsElapsed) || 0) * 17 + 2024;
  return base | 0;
}

export function ensureOrdersState(state, rng) {
  if (!state || typeof state !== 'object') return state;
  state.reputation = clampRep(state.reputation);

  let board = state.orderBoard;
  const isFresh = !board || typeof board !== 'object' || Array.isArray(board);
  if (isFresh) {
    board = {};
    state.orderBoard = board;
  }
  if (!Array.isArray(board.orders)) board.orders = [];
  board.orders = board.orders.filter((o) => {
    if (!o || typeof o !== 'object' || !o.req || typeof o.req !== 'object') return false;
    if (!getOrderTemplate(o.templateId)) return false;
    if (o.req.kind === 'good') {
      if (typeof o.req.goodId !== 'string' || !getGoodDef(o.req.goodId)) return false;
      if (typeof o.req.amount !== 'number' || !Number.isFinite(o.req.amount) || o.req.amount <= 0) return false;
    }
    return true;
  });
  board.orders.forEach((o) => {
    if (typeof o.progress !== 'number' || !Number.isFinite(o.progress)) o.progress = 0;
    if (typeof o.best !== 'number' || !Number.isFinite(o.best)) o.best = 0;
    if (typeof o.expiresAtTerm !== 'number') o.expiresAtTerm = (state.totalTermsElapsed || 0) + 3;
    if (!o.reward || typeof o.reward !== 'object') o.reward = {};
  });
  if (typeof board.nextSeq !== 'number') board.nextSeq = board.orders.length + 1;
  if (typeof board.seed !== 'number' || !Number.isFinite(board.seed)) board.seed = makeSeed(state);
  if (typeof board.lastRerollTerm !== 'number') board.lastRerollTerm = -99;
  if (typeof board.completedCount !== 'number') board.completedCount = 0;
  if (typeof board.expiredCount !== 'number') board.expiredCount = 0;
  if (typeof board.abandonedCount !== 'number') board.abandonedCount = 0;
  if (!Array.isArray(board.recentTemplateIds)) board.recentTemplateIds = [];
  if (!Array.isArray(board.deliveredThisTerm)) board.deliveredThisTerm = [];
  if (!board.templateCooldowns || typeof board.templateCooldowns !== 'object' || Array.isArray(board.templateCooldowns)) {
    board.templateCooldowns = {};
  }
  if (!Array.isArray(board.log)) board.log = [];
  if (typeof board.lastTierId !== 'string') board.lastTierId = getReputationTier(state).id;

  const needsInitialFill = isFresh || (!board.initialized && board.orders.length === 0);
  board.initialized = true;
  if (needsInitialFill) {
    refillOrders(state, rng);
  }
  return state;
}

// ===== 随机数（存档内确定性种子，便于复现；也可外部传入 rng） =====

function boardRng(board) {
  return () => {
    board.seed = (board.seed + 0x6d2b79f5) | 0;
    let t = board.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ===== 挂单数 =====

export function getOrderSlots(state) {
  let milestoneBonus = 0;
  try {
    const done = getMilestones(state).filter((m) => m.done).length;
    if (done >= 2) milestoneBonus = 1;
  } catch {
    milestoneBonus = 0;
  }
  return Math.min(MAX_ORDER_SLOTS, BASE_ORDER_SLOTS + getReputationBonuses(state).orderSlotBonus + milestoneBonus);
}

// ===== 订单生成 =====

function roundStep(v, step) {
  const s = Math.max(1, step || 1);
  return Math.max(s, Math.round(v / s) * s);
}

function getUnlockedFieldTiles(state) {
  return (state.tiles || []).filter((t) => t.kind === 'field' && t.fog === 'unlocked');
}

function hasUnlockedBuildingKind(state, kind) {
  if (!kind) return true;
  return (state.tiles || []).some((t) => t && t.kind === kind && t.fog === 'unlocked');
}

export function isTemplateEligible(state, tpl) {
  if (!tpl) return false;
  const techs = Array.isArray(state.techs) ? state.techs : [];
  if (tpl.requiresTech && !techs.includes(tpl.requiresTech)) return false;
  if (tpl.requiresKind && !hasUnlockedBuildingKind(state, tpl.requiresKind)) return false;
  if (tpl.minYear && (state.year || 1965) < tpl.minYear) return false;
  if (Array.isArray(tpl.terms) && !tpl.terms.includes(state.termIndex)) return false;
  if (tpl.req.kind === 'crop') {
    const unlocked = new Set(getUnlockedCrops(techs).map((c) => c.id));
    if (!tpl.req.cropIds.some((id) => unlocked.has(id))) return false;
  }
  if (tpl.req.kind === 'good') {
    if (!tpl.req.goodId || !getGoodDef(tpl.req.goodId)) return false;
  }
  if (tpl.req.kind === 'sown_fields' || tpl.req.kind === 'fertility' || tpl.req.kind === 'field_yield') {
    if (getUnlockedFieldTiles(state).length === 0) return false;
  }
  return true;
}

export function getOrderScale(state, tpl) {
  const years = Math.max(0, Math.min(13, (state.year || 1965) - 1965));
  const yearRate = typeof tpl.req.yearRate === 'number' ? tpl.req.yearRate : tpl.req.kind === 'field_yield' ? 0.04 : 0.08;
  const yearF = tpl.req.yearScale === false ? 1 : 1 + yearRate * years;
  const pop = Math.max(1, (state.villagers && state.villagers.length) || 10);
  const popF = tpl.req.popScale === false ? 1 : Math.pow(Math.max(0.8, Math.min(3.5, pop / 10)), 0.75);
  return { yearF, popF, years };
}

function computeAmount(state, tpl) {
  const { yearF, popF, years } = getOrderScale(state, tpl);
  const req = tpl.req;
  if (req.kind === 'sown_fields') {
    const fields = getUnlockedFieldTiles(state).length;
    return Math.max(1, Math.min(fields, req.base + Math.floor(Math.max(0, fields - 2) / 2)));
  }
  if (req.kind === 'fertility') {
    return Math.min(req.cap || 95, req.base + Math.floor(years / 2));
  }
  if (typeof req.perPop === 'number') {
    const pop = Math.max(1, (state.villagers && state.villagers.length) || 10);
    const extraPop = Math.max(0, pop - 10);
    return roundStep((req.base + extraPop * req.perPop) * yearF, req.step);
  }
  return roundStep(req.base * yearF * popF, req.step);
}

function computeReward(state, tpl, amount) {
  const mult = getReputationBonuses(state).orderRewardMult;
  const { yearF } = getOrderScale(state, { req: { kind: 'grain' } });
  const out = {};
  if (tpl.req && tpl.req.kind === 'good' && tpl.req.goodId) {
    const quote = getProcessedGoodSellQuote(tpl.req.goodId, amount);
    const wpPremium = typeof tpl.reward.premium === 'number' && tpl.reward.premium > 0
      ? tpl.reward.premium
      : 1.22;
    const repPremium = typeof tpl.reward.repPremium === 'number' && tpl.reward.repPremium > 0
      ? tpl.reward.repPremium
      : wpPremium;
    if (quote.workpoints > 0) {
      out.workpoints = Math.max(quote.workpoints + 1, Math.round(quote.workpoints * wpPremium * mult));
    }
    if (quote.exactReputation > 0) {
      out.reputation = Math.max(quote.reputation + 1, Math.round(quote.exactReputation * repPremium));
    } else if (typeof tpl.reward.reputation === 'number' && tpl.reward.reputation > 0) {
      out.reputation = tpl.reward.reputation;
    }
    for (const key of ['grain', 'manure']) {
      const v = tpl.reward[key];
      if (typeof v !== 'number' || v <= 0) continue;
      const raw = v <= 1 ? amount * v : v * yearF;
      out[key] = Math.max(1, Math.round(raw * mult));
    }
    return out;
  }

  for (const key of ['workpoints', 'grain', 'manure']) {
    const v = tpl.reward[key];
    if (typeof v !== 'number' || v <= 0) continue;
    // ≤1 视为按需求量折算的比例；>1 视为定额（随年份小幅上浮）
    const raw = v <= 1 ? amount * v : v * yearF;
    out[key] = Math.max(1, Math.round(raw * mult));
  }
  if (typeof tpl.reward.reputation === 'number' && tpl.reward.reputation > 0) {
    out.reputation = tpl.reward.reputation;
  }
  return out;
}

export function createOrderFromTemplate(state, tpl, rng = Math.random) {
  const board = state.orderBoard;
  const [dMin, dMax] = tpl.duration || [2, 6];
  const lo = Math.max(2, Math.min(6, dMin));
  const hi = Math.max(lo, Math.min(6, dMax));
  const duration = lo + Math.floor(rng() * (hi - lo + 1));
  const amount = computeAmount(state, tpl);
  const now = state.totalTermsElapsed || 0;
  const seq = board ? board.nextSeq++ : 1;
  const req = { kind: tpl.req.kind, amount };
  if (tpl.req.kind === 'crop') {
    const techs = Array.isArray(state.techs) ? state.techs : [];
    const unlocked = new Set(getUnlockedCrops(techs).map((c) => c.id));
    req.cropIds = tpl.req.cropIds.filter((id) => unlocked.has(id));
  } else if (tpl.req.kind === 'good') {
    req.goodId = tpl.req.goodId;
  }
  return {
    id: `o${seq}`,
    templateId: tpl.id,
    title: tpl.title,
    issuer: tpl.issuer,
    req,
    reward: computeReward(state, tpl, amount),
    postedAtTerm: now,
    duration,
    expiresAtTerm: now + duration,
    progress: 0,
    best: 0
  };
}

function isTemplateOnCooldown(board, templateId, now) {
  const map = board && board.templateCooldowns;
  if (!map || typeof map !== 'object') return false;
  const until = map[templateId];
  return typeof until === 'number' && until > now;
}

export function generateOrder(state, rng, excludeTemplateIds = [], opts = {}) {
  const board = state.orderBoard;
  const r = rng || boardRng(board);
  const now = state.totalTermsElapsed || 0;
  const allowCooldownFallback = opts.allowCooldownFallback !== false;
  const onBoard = new Set(board.orders.map((o) => o.templateId));
  const exclude = new Set(excludeTemplateIds);
  const recent = new Set(board.recentTemplateIds || []);
  const activeNonConsuming = board.orders.filter(
    (o) => o && o.req && NON_CONSUMING_ORDER_KINDS.has(o.req.kind)
  ).length;
  let pool = ORDER_TEMPLATES.filter(
    (t) => isTemplateEligible(state, t) && !onBoard.has(t.id) && !exclude.has(t.id) && !isTemplateOnCooldown(board, t.id, now)
  );
  if (pool.length === 0 && allowCooldownFallback) {
    pool = ORDER_TEMPLATES.filter(
      (t) => isTemplateEligible(state, t) && !onBoard.has(t.id) && !isTemplateOnCooldown(board, t.id, now)
    );
  }
  if (pool.length === 0 && allowCooldownFallback) {
    pool = ORDER_TEMPLATES.filter((t) => isTemplateEligible(state, t) && !onBoard.has(t.id) && !exclude.has(t.id));
  }
  if (pool.length === 0 && allowCooldownFallback) {
    pool = ORDER_TEMPLATES.filter((t) => isTemplateEligible(state, t) && !onBoard.has(t.id));
  }
  if (pool.length === 0) return null;
  const weights = pool.map((t) => {
    const isNonConsuming = Boolean(t.req && NON_CONSUMING_ORDER_KINDS.has(t.req.kind));
    let w = t.weight || 1;
    if (recent.has(t.id)) {
      w *= isNonConsuming ? NON_CONSUMING_RECENT_WEIGHT_MULT : REGULAR_RECENT_WEIGHT_MULT;
    }
    if (isNonConsuming && activeNonConsuming > 0) {
      w *= NON_CONSUMING_STACK_WEIGHT_MULT;
    }
    return w;
  });
  const total = weights.reduce((s, w) => s + w, 0);
  let pick = r() * total;
  let tpl = pool[pool.length - 1];
  for (let i = 0; i < pool.length; i++) {
    pick -= weights[i];
    if (pick < 0) {
      tpl = pool[i];
      break;
    }
  }
  const order = createOrderFromTemplate(state, tpl, r);
  board.recentTemplateIds = [tpl.id, ...(board.recentTemplateIds || []).filter((id) => id !== tpl.id)].slice(0, RECENT_TEMPLATE_HISTORY);
  return order;
}

export function refillOrders(state, rng, excludeTemplateIds = [], opts = {}) {
  const board = state.orderBoard;
  if (!board) return [];
  const slots = getOrderSlots(state);
  const added = [];
  let guard = 0;
  while (board.orders.length < slots && guard < 10) {
    guard += 1;
    const order = generateOrder(state, rng, excludeTemplateIds, opts);
    if (!order) break;
    board.orders.push(order);
    added.push(order);
  }
  return added;
}

// ===== 进度与交付 =====

function cropListLabel(cropIds) {
  return (cropIds || []).map((id) => (CROPS[id] ? CROPS[id].shortName : id)).join('/');
}

export function describeOrderRequirement(order) {
  const req = order.req || {};
  switch (req.kind) {
    case 'grain':
      return `交付口粮 ${req.amount} 斤`;
    case 'crop':
      return `收获并交售 ${cropListLabel(req.cropIds)} ${req.amount} 斤`;
    case 'good': {
      const def = getGoodDef(req.goodId);
      const name = def ? def.name : (req.goodId || '加工品');
      const unit = def ? def.unit : '份';
      return `交付${name} ${req.amount} ${unit}`;
    }
    case 'manure':
      return `送交农家肥 ${req.amount} 份`;
    case 'workpoints':
      return `出义务工 ${req.amount} 工分`;
    case 'field_yield':
      return `任意一块田单季收获 ≥ ${req.amount} 斤`;
    case 'sown_fields':
      return `同时有 ${req.amount} 块田在种庄稼`;
    case 'fertility':
      return `任意一块田地力达到 ${req.amount}`;
    default:
      return '完成上级交办任务';
  }
}

export function getOrderRemainingTerms(state, order) {
  return Math.max(0, (order.expiresAtTerm || 0) - (state.totalTermsElapsed || 0));
}

export function getOrderProgress(state, order) {
  const req = order.req || {};
  const amount = Math.max(1, req.amount || 1);
  let current = 0;
  let deliverable = false;
  let reason = '';
  let unit = '斤';
  switch (req.kind) {
    case 'grain': {
      current = Math.floor(state.grain || 0);
      deliverable = current >= amount;
      if (!deliverable) reason = `粮仓还差 ${amount - current} 斤`;
      break;
    }
    case 'crop': {
      current = Math.floor(order.progress || 0);
      const grain = Math.floor(state.grain || 0);
      deliverable = current >= amount && grain >= amount;
      if (current < amount) reason = `还需收获 ${amount - current} 斤${cropListLabel(req.cropIds)}`;
      else if (!deliverable) reason = `粮仓存粮不足 ${amount} 斤`;
      break;
    }
    case 'good': {
      const def = getGoodDef(req.goodId);
      const name = def ? def.name : (req.goodId || '加工品');
      unit = def ? def.unit : '份';
      current = Math.floor((state.goods && state.goods[req.goodId]) || 0);
      deliverable = current >= amount;
      if (!deliverable) reason = `工坊库存还差 ${amount - current} ${unit}${name}`;
      break;
    }
    case 'manure': {
      unit = '份';
      current = Math.floor(state.manure || 0);
      deliverable = current >= amount;
      if (!deliverable) reason = `还差农家肥 ${amount - current} 份`;
      break;
    }
    case 'workpoints': {
      unit = '分';
      current = Math.floor(state.workpoints || 0);
      deliverable = current >= amount;
      if (!deliverable) reason = `集体工分还差 ${amount - current} 分`;
      break;
    }
    case 'field_yield': {
      current = Math.floor(order.best || 0);
      deliverable = current >= amount;
      if (!deliverable) reason = current > 0 ? `最高单田 ${current} 斤，继续加油` : '自挂单起尚无田块收获';
      break;
    }
    case 'sown_fields': {
      unit = '块';
      current = getUnlockedFieldTiles(state).filter((t) => t.cropId).length;
      deliverable = current >= amount;
      if (!deliverable) reason = `还需再播 ${amount - current} 块田`;
      break;
    }
    case 'fertility': {
      unit = '';
      current = Math.round(getUnlockedFieldTiles(state).reduce((m, t) => Math.max(m, t.fertility || 0), 0));
      deliverable = current >= amount;
      if (!deliverable) reason = `最肥的田地力 ${current}，还差 ${amount - current}`;
      break;
    }
    default:
      reason = '未知任务';
  }
  return {
    current,
    amount,
    unit,
    ratio: Math.max(0, Math.min(1, current / amount)),
    deliverable,
    reason
  };
}

export function getDeliverableOrderCount(state) {
  const board = state && state.orderBoard;
  if (!board || !Array.isArray(board.orders)) return 0;
  return board.orders.filter((o) => getOrderProgress(state, o).deliverable).length;
}

/** 收获钩子：harvestField 每次收获调用，累计作物订单进度与单田最高产量 */
export function recordOrderHarvest(state, cropId, amount, tileId = null) {
  const board = state && state.orderBoard;
  if (!board || !Array.isArray(board.orders) || !(amount > 0)) return;
  const cropDelta = state.offlineQuiet ? Math.round(amount * 0.6) : amount;
  board.orders.forEach((o) => {
    if (!o.req) return;
    if (o.req.kind === 'crop' && Array.isArray(o.req.cropIds) && o.req.cropIds.includes(cropId)) {
      o.progress = (o.progress || 0) + cropDelta;
    } else if (o.req.kind === 'field_yield') {
      if (amount > (o.best || 0)) {
        o.best = amount;
        o.bestTileId = tileId;
      }
    }
  });
}

function pushBoardLog(board, text) {
  board.log.unshift(text);
  if (board.log.length > 8) board.log.length = 8;
}

function getHqTileId(state) {
  const hq = (state.tiles || []).find((t) => t.kind === 'hq');
  return hq ? hq.id : null;
}

function rewardText(reward) {
  const parts = [];
  if (reward.workpoints) parts.push(`工分 +${reward.workpoints}`);
  if (reward.grain) parts.push(`余粮 +${reward.grain} 斤`);
  if (reward.manure) parts.push(`农家肥 +${reward.manure}`);
  if (reward.reputation) parts.push(`声望 +${reward.reputation}`);
  return parts.join('，');
}

function checkTierChange(state) {
  const board = state.orderBoard;
  const tier = getReputationTier(state);
  if (board.lastTierId === tier.id) return null;
  const prevIdx = REPUTATION_TIERS.findIndex((t) => t.id === board.lastTierId);
  const curIdx = REPUTATION_TIERS.indexOf(tier);
  board.lastTierId = tier.id;
  if (curIdx > prevIdx) {
    addChronicle(
      state,
      `喜报：荣获「${tier.name}」称号`,
      `公社大会上，红星三小队被评为「${tier.name}」！${tier.perks.join('、')}。`
    );
    return { up: true, tier };
  }
  pushBoardLog(board, `声望回落，降为「${tier.name}」，需多完成上级任务挽回。`);
  return { up: false, tier };
}

export function deliverOrder(state, orderId) {
  ensureOrdersState(state);
  const board = state.orderBoard;
  const order = board.orders.find((o) => o.id === orderId);
  if (!order) {
    const msg = '该任务单已撤下';
    if (!state.offlineQuiet) state.lastToast = msg;
    return { ok: false, msg };
  }
  const prog = getOrderProgress(state, order);
  if (!prog.deliverable) {
    const msg = `「${order.title}」尚未达标：${prog.reason}`;
    if (!state.offlineQuiet) state.lastToast = msg;
    return { ok: false, msg };
  }

  const req = order.req;
  const spent = {};
  if (req.kind === 'grain' || req.kind === 'crop') {
    state.grain = Math.max(0, state.grain - req.amount);
    spent.grain = req.amount;
  } else if (req.kind === 'good') {
    if (!state.goods || typeof state.goods !== 'object') state.goods = {};
    const beforeGood = Math.floor(state.goods[req.goodId] || 0);
    state.goods[req.goodId] = Math.max(0, beforeGood - req.amount);
    spent.goods = { [req.goodId]: req.amount };
  } else if (req.kind === 'manure') {
    state.manure = Math.max(0, state.manure - req.amount);
    spent.manure = req.amount;
  } else if (req.kind === 'workpoints') {
    state.workpoints = Math.max(0, state.workpoints - req.amount);
    spent.workpoints = req.amount;
  }

  const rawReward = order.reward || {};
  const legacyOrderMult = getLegacyBonuses(state).orderRewardMult || 1;
  const reward = legacyOrderMult > 1
    ? {
        ...rawReward,
        ...(rawReward.workpoints ? { workpoints: Math.round(rawReward.workpoints * legacyOrderMult) } : {}),
        ...(rawReward.reputation ? { reputation: Math.max(1, Math.round(rawReward.reputation * legacyOrderMult)) } : {})
      }
    : rawReward;
  if (reward.workpoints) state.workpoints += reward.workpoints;
  if (reward.grain) state.grain = Math.min(state.grainCap || Infinity, state.grain + reward.grain);
  if (reward.manure) state.manure += reward.manure;
  if (reward.reputation) addReputation(state, reward.reputation);

  board.orders = board.orders.filter((o) => o.id !== orderId);
  board.completedCount += 1;
  board.recentTemplateIds = [order.templateId, ...(board.recentTemplateIds || []).filter((id) => id !== order.templateId)].slice(0, RECENT_TEMPLATE_HISTORY);
  if (!board.deliveredThisTerm.includes(order.templateId)) {
    board.deliveredThisTerm.push(order.templateId);
  }
  const cooldownTerms = ORDER_DELIVERY_COOLDOWN_TERMS[req.kind] || 6;
  board.templateCooldowns[order.templateId] = (state.totalTermsElapsed || 0) + cooldownTerms;
  pushBoardLog(board, `完成「${order.title}」：${rewardText(reward)}`);

  const tierChange = checkTierChange(state);
  if (board.completedCount === 1 || board.completedCount % 10 === 0) {
    addChronicle(
      state,
      `任务板：${order.title}`,
      `${order.issuer}交办的任务按期完成（累计完成 ${board.completedCount} 张任务单），${rewardText(reward)}。`
    );
  }

  // 交付后不在同节气即时补满，空出的槽位留待下节气 onOrdersTermAdvance 统一补齐
  const added = [];
  const hqId = getHqTileId(state);
  if (!state.offlineQuiet) {
    pushFeedback(state, { type: 'order', tileId: hqId, text: '任务完成!', tone: 'gold' });
  }

  let msg = `「${order.title}」已交付！${rewardText(reward)}。`;
  if (tierChange && tierChange.up) msg += ` 荣获「${tierChange.tier.name}」称号！`;
  if (!state.offlineQuiet) {
    state.lastToast = msg;
  }
  return { ok: true, msg, order, reward, spent, tierChange, added };
}

export function canRerollOrder(state) {
  const board = state && state.orderBoard;
  if (!board) return false;
  return board.lastRerollTerm !== (state.totalTermsElapsed || 0);
}

/** 放弃：免费换一张新单，每节气限 1 次，不扣声望 */
export function abandonOrder(state, orderId, rng) {
  ensureOrdersState(state);
  const board = state.orderBoard;
  const idx = board.orders.findIndex((o) => o.id === orderId);
  if (idx < 0) {
    const msg = '该任务单已撤下';
    state.lastToast = msg;
    return { ok: false, msg };
  }
  if (!canRerollOrder(state)) {
    const msg = '本节气已换过一次任务单，下个节气再来吧';
    state.lastToast = msg;
    return { ok: false, msg };
  }
  const old = board.orders[idx];
  board.orders.splice(idx, 1);
  board.lastRerollTerm = state.totalTermsElapsed || 0;
  board.abandonedCount += 1;
  const replacement = generateOrder(state, rng, [old.templateId]);
  if (replacement) board.orders.splice(idx, 0, replacement);
  pushBoardLog(board, `婉拒「${old.title}」，换来「${replacement ? replacement.title : '新任务'}」`);
  const msg = replacement
    ? `已向公社说明情况，换来新任务「${replacement.title}」（本节气换单机会已用）`
    : '已撤下该任务单';
  state.lastToast = msg;
  return { ok: true, msg, removed: old, replacement };
}

/** 节气推进钩子：到期只扣少量声望、不罚资源，然后补新单。不弹窗，离线安静模式同样适用。 */
export function onOrdersTermAdvance(state, rng) {
  ensureOrdersState(state, rng);
  const board = state.orderBoard;
  const now = state.totalTermsElapsed || 0;
  for (const [tplId, until] of Object.entries(board.templateCooldowns || {})) {
    if (typeof until !== 'number' || until <= now) {
      delete board.templateCooldowns[tplId];
    }
  }
  const expired = board.orders.filter((o) => (o.expiresAtTerm || 0) <= now);
  let penalty = 0;
  if (expired.length > 0) {
    board.orders = board.orders.filter((o) => (o.expiresAtTerm || 0) > now);
    expired.forEach((o) => {
      penalty += Math.abs(addReputation(state, -ORDER_EXPIRE_REPUTATION_PENALTY));
      board.expiredCount += 1;
      pushBoardLog(board, `「${o.title}」逾期未完成，声望 -${ORDER_EXPIRE_REPUTATION_PENALTY}`);
    });
    if (!state.activeModal && !state.offlineQuiet) {
      state.lastToast = expired.length === 1
        ? `任务单「${expired[0].title}」逾期未完成，声望 -${penalty}，公社已另派新任务。`
        : `${expired.length} 张任务单逾期未完成，声望 -${penalty}，公社已另派新任务。`;
    }
  }
  const tierChange = checkTierChange(state);
  const excludeIds = [
    ...expired.map((o) => o.templateId),
    ...(board.deliveredThisTerm || [])
  ];
  board.deliveredThisTerm = [];
  const added = refillOrders(state, rng, excludeIds, { allowCooldownFallback: false });
  return { expired, added, penalty, tierChange };
}

/** UI 用：任务板摘要 */
export function getOrderBoardSummary(state) {
  const board = state && state.orderBoard;
  const orders = board && Array.isArray(board.orders) ? board.orders : [];
  return {
    orders: orders.map((o) => ({
      order: o,
      progress: getOrderProgress(state, o),
      remainingTerms: getOrderRemainingTerms(state, o),
      requirementText: describeOrderRequirement(o),
      template: getOrderTemplate(o.templateId)
    })),
    slots: getOrderSlots(state),
    deliverable: getDeliverableOrderCount(state),
    canReroll: canRerollOrder(state),
    reputation: getReputationProgress(state),
    completedCount: board ? board.completedCount : 0,
    expiredCount: board ? board.expiredCount : 0,
    log: board && Array.isArray(board.log) ? board.log : []
  };
}
