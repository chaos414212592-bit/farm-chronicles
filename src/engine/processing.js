// 集体工坊加工链引擎（1965–1978 江淮生产队副业闭环）
// 存档字段：
//   state.goods      —— { flour: 0, oil: 0, baskets: 0 }
//   state.processing —— { autoEnabled, producedTotal, soldTotal, flourConvertedGrain, basketsConsumed, log }

import {
  GOOD_IDS,
  PROCESSED_GOODS,
  WORKSHOP_KINDS,
  PROCESSING_RECIPES,
  PROCESSING_CHAIN_LOOPS,
  getGoodDef,
  getRecipeByBuildingKind
} from '../data/processing.js';
import { CROPS } from '../data/crops.js';
import { getVillagerSpecialty } from './specialties.js';
import { pushFeedback } from './simulation.js';

const MAX_LOG_LEN = 12;

function clampNonNeg(n) {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

function pushProcessingLog(state, text) {
  const proc = state.processing;
  if (!proc) return;
  if (!Array.isArray(proc.log)) proc.log = [];
  proc.log.unshift(text);
  if (proc.log.length > MAX_LOG_LEN) proc.log.length = MAX_LOG_LEN;
}

function getHqTileId(state) {
  const hq = Array.isArray(state && state.tiles) ? state.tiles.find((t) => t.kind === 'hq') : null;
  return hq ? hq.id : 'A1';
}

const isObj = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));

/** 兼容旧档：初始化 state.goods、state.processing 与工坊地块进度字段 */
export function ensureProcessingState(state) {
  if (!state || typeof state !== 'object') return state;

  if (!isObj(state.goods)) state.goods = {};
  for (const id of GOOD_IDS) state.goods[id] = Math.floor(clampNonNeg(state.goods[id]));

  if (!isObj(state.processing)) state.processing = {};
  const proc = state.processing;
  if (!isObj(proc.autoEnabled)) proc.autoEnabled = {};
  for (const kind of WORKSHOP_KINDS) {
    if (typeof proc.autoEnabled[kind] !== 'boolean') proc.autoEnabled[kind] = true;
  }
  if (!isObj(proc.producedTotal)) proc.producedTotal = {};
  if (!isObj(proc.soldTotal)) proc.soldTotal = {};
  for (const id of GOOD_IDS) {
    proc.producedTotal[id] = Math.floor(clampNonNeg(proc.producedTotal[id]));
    proc.soldTotal[id] = Math.floor(clampNonNeg(proc.soldTotal[id]));
  }
  proc.flourConvertedGrain = Math.floor(clampNonNeg(proc.flourConvertedGrain));
  proc.basketsConsumed = Math.floor(clampNonNeg(proc.basketsConsumed));
  const rt = proc.rapeseedTerm;
  proc.rapeseedTerm = typeof rt === 'number' && Number.isFinite(rt) && rt >= 0 ? Math.floor(rt) : null;
  if (!Array.isArray(proc.log)) proc.log = [];

  if (Array.isArray(state.tiles)) {
    for (const tile of state.tiles) {
      if (!tile || !WORKSHOP_KINDS.includes(tile.kind)) continue;
      if (typeof tile.processProgress !== 'number' || !Number.isFinite(tile.processProgress)) tile.processProgress = 0;
      if (typeof tile.processInputLoaded !== 'boolean') tile.processInputLoaded = false;
      if (typeof tile.processPaused !== 'boolean') tile.processPaused = false;
      if (typeof tile.pausedByGrainReserve !== 'boolean') tile.pausedByGrainReserve = false;
    }
  }

  return state;
}

/** 计算工坊在岗社员的对口特长速度加成（上限 +50%） */
export function getWorkshopSpecialtyBonus(state, tile, prefilteredWorkers = null) {
  if (!state || !tile || !Array.isArray(state.villagers)) {
    return { bonus: 0, contributors: [] };
  }
  const recipe = getRecipeByBuildingKind(tile.kind);
  if (!recipe) return { bonus: 0, contributors: [] };
  const matchSpecs = recipe.matchingSpecialties || [];
  const workers = Array.isArray(prefilteredWorkers)
    ? prefilteredWorkers
    : state.villagers.filter((v) => v.assignedTileId === tile.id && (v.sickTerms || 0) <= 0);
  let bonus = 0;
  const contributors = [];
  for (let i = 0; i < workers.length; i++) {
    const w = workers[i];
    const sp = getVillagerSpecialty(w);
    if (!sp || !matchSpecs.includes(sp.id)) continue;
    const base = sp.id === 'veteran' ? 0.08 : 0.16;
    const val = +(base * sp.mult).toFixed(4);
    bonus += val;
    contributors.push({
      villagerId: w.id,
      name: w.name,
      specId: sp.id,
      specName: sp.name,
      stars: sp.stars,
      bonus: val
    });
  }
  return {
    bonus: +Math.min(0.5, bonus).toFixed(4),
    contributors
  };
}

/** 动态口粮安全留底线（至少 180 斤或 2 个节气全村口粮消耗），防止自动加工/交付抽空救命粮 */
export function getGrainSafetyReserve(state) {
  const pop = Math.max(1, (state && Array.isArray(state.villagers) && state.villagers.length) || 10);
  const contestMult = state && state.contest && state.contest.active ? 1.15 : 1.0;
  const quotaMult = (state && Number.isFinite(Number(state.quotaMultiplier)) && Number(state.quotaMultiplier) > 0)
    ? Number(state.quotaMultiplier)
    : 1.0;
  return Math.max(180, Math.round(pop * 9 * 2.4 * contestMult * quotaMult));
}

function checkInputsAffordability(state, inputs) {
  if (!inputs) return { ok: true, pausedByGrainReserve: false };
  if (inputs.grain && (state.grain || 0) - inputs.grain < getGrainSafetyReserve(state)) {
    return { ok: false, pausedByGrainReserve: true };
  }
  if ((inputs.manure && (state.manure || 0) < inputs.manure) || (inputs.workpoints && (state.workpoints || 0) < inputs.workpoints)) {
    return { ok: false, pausedByGrainReserve: false };
  }
  return { ok: true, pausedByGrainReserve: false };
}

function canAffordInputs(state, inputs) {
  return checkInputsAffordability(state, inputs).ok;
}

function spendInputs(state, inputs) {
  if (!inputs) return;
  if (inputs.grain) state.grain = Math.max(0, (state.grain || 0) - inputs.grain);
  if (inputs.manure) state.manure = Math.max(0, (state.manure || 0) - inputs.manure);
  if (inputs.workpoints) state.workpoints = Math.max(0, (state.workpoints || 0) - inputs.workpoints);
}

const resolveQty = (a, owned) => (a == null || a === 'all' ? owned : Math.floor(Number(a)));

function isKeeperWorkshopBoostActive(state) {
  const k = state?.automation?.roles?.keeper;
  return Boolean(k?.unlocked && k.enabled && k.options?.autoSupplyWorkshops !== false);
}

/** 联产承包责任制工坊工分 +15% */
export const getContractProcessingBonus = (state) =>
  Array.isArray(state?.techs) && state.techs.includes('contract_responsibility') ? 0.15 : 0;

/** 种有油菜或近 6 节气收获油菜时，榨油坊兑现 CROPS.rapeseed.oilYieldBonus */
export function getRapeseedOilYieldBonus(state) {
  const cap = Math.min(0.5, clampNonNeg(CROPS.rapeseed?.oilYieldBonus));
  const last = state?.processing?.rapeseedTerm;
  const now = clampNonNeg(state?.totalTermsElapsed);
  return cap && (
    state?.tiles?.some((t) => t?.fog === 'unlocked' && t.kind === 'field' && t.cropId === 'rapeseed') ||
    (typeof last === 'number' && Number.isFinite(last) && now >= last && now - last <= 6)
  ) ? +cap.toFixed(4) : 0;
}

/** 切换整类工坊或单座工坊的自动加工开关 */
export function toggleWorkshopAuto(state, target, forceVal) {
  ensureProcessingState(state);
  if (WORKSHOP_KINDS.includes(target)) {
    const next = typeof forceVal === 'boolean' ? forceVal : !state.processing.autoEnabled[target];
    state.processing.autoEnabled[target] = next;
    const recipe = PROCESSING_RECIPES[target];
    const msg = `${recipe.buildingName}已${next ? '开启自动加工' : '暂停加工'}`;
    if (!state.offlineQuiet) state.lastToast = msg;
    return { ok: true, enabled: next, msg };
  }
  const tile = Array.isArray(state.tiles) ? state.tiles.find((t) => t.id === target) : null;
  if (!tile || !WORKSHOP_KINDS.includes(tile.kind)) {
    return { ok: false, msg: '未找到对应的集体工坊' };
  }
  const nextPaused = typeof forceVal === 'boolean' ? !forceVal : !tile.processPaused;
  tile.processPaused = nextPaused;
  const msg = `「${tile.name || tile.id}」已${nextPaused ? '暂停作业' : '恢复加工'}`;
  if (!state.offlineQuiet) state.lastToast = msg;
  return { ok: true, enabled: !nextPaused, paused: nextPaused, msg };
}

/** 每日推进所有已落成工坊的加工进度（由 simulation.tickDay 调用） */
export function tickProcessingDay(state) {
  if (!state || !state.goods || !state.processing || !state.processing.autoEnabled) {
    ensureProcessingState(state);
  }
  const tiles = Array.isArray(state.tiles) ? state.tiles : [];
  const workshops = tiles.filter((t) => t?.fog === 'unlocked' && PROCESSING_RECIPES[t.kind]);
  if (!workshops.length) return { produced: [], activeWorkshops: 0, pausedWorkshops: 0 };

  const workersByTile = new Map();
  for (const v of (Array.isArray(state.villagers) ? state.villagers : [])) {
    if (!v.assignedTileId || (v.sickTerms || 0) > 0 || (v.stamina ?? 100) <= 5) continue;
    const list = workersByTile.get(v.assignedTileId) || [];
    list.push(v);
    workersByTile.set(v.assignedTileId, list);
  }

  const produced = [];
  let activeWorkshops = 0;
  let pausedWorkshops = 0;
  const keeperBoost = isKeeperWorkshopBoostActive(state) ? 0.15 : 0;

  for (let wi = 0; wi < workshops.length; wi++) {
    const tile = workshops[wi];
    const recipe = PROCESSING_RECIPES[tile.kind];
    if (!recipe) continue;

    if (tile.processPaused || state.processing.autoEnabled[tile.kind] === false) {
      tile.processStatus = 'paused';
      tile.pausedByGrainReserve = false;
      pausedWorkshops += 1;
      continue;
    }

    const workers = workersByTile.get(tile.id);
    if (!workers || workers.length === 0) {
      tile.processStatus = 'no_workers';
      tile.pausedByGrainReserve = false;
      continue;
    }

    if (!tile.processInputLoaded) {
      const afford = checkInputsAffordability(state, recipe.inputs);
      if (!afford.ok) {
        tile.processStatus = 'no_input';
        tile.pausedByGrainReserve = afford.pausedByGrainReserve;
        continue;
      }
      tile.pausedByGrainReserve = false;
      spendInputs(state, recipe.inputs);
      tile.processInputLoaded = true;
    }

    let effSum = 0;
    for (const w of workers) {
      effSum += (w.efficiency || 1) * ((w.stamina ?? 80) < 25 ? 0.65 : 1);
      w.stamina = Math.max(8, +((w.stamina ?? 80) - 1.1).toFixed(2));
    }
    const specBonus = getWorkshopSpecialtyBonus(state, tile, workers).bonus;
    const level = (state.buildingLevels && state.buildingLevels[tile.id]) || tile.level || 1;
    const gain = +(8 * effSum * (1 + specBonus + keeperBoost) * (1 + (level - 1) * 0.2)).toFixed(2);

    tile.processProgress = +((tile.processProgress || 0) + gain).toFixed(2);
    tile.processStatus = 'running';
    tile.pausedByGrainReserve = false;
    activeWorkshops += 1;

    while (tile.processProgress >= recipe.workRequired) {
      const goodId = recipe.output.goodId;
      const oilBonus = tile.kind === 'oil_press' && goodId === 'oil' ? getRapeseedOilYieldBonus(state) : 0;
      const outAmt = Math.max(1, Math.round(clampNonNeg(recipe.output.amount) * (1 + oilBonus)));
      const good = getGoodDef(goodId);

      state.goods[goodId] = Math.floor(clampNonNeg(state.goods[goodId])) + outAmt;
      state.processing.producedTotal[goodId] = Math.floor(clampNonNeg(state.processing.producedTotal[goodId])) + outAmt;
      const wpBonus = getContractProcessingBonus(state);
      const batchWp = recipe.batchWorkpoints ? +(clampNonNeg(recipe.batchWorkpoints) * (1 + wpBonus)).toFixed(2) : 0;
      if (batchWp) {
        state.workpoints = clampNonNeg(state.workpoints) + batchWp;
        state.seasonWorkpoints = clampNonNeg(state.seasonWorkpoints) + batchWp;
      }

      tile.processProgress = +(tile.processProgress - recipe.workRequired).toFixed(2);
      tile.processInputLoaded = false;

      const entry = {
        tileId: tile.id,
        tileName: tile.name || recipe.buildingName,
        recipeId: recipe.id,
        goodId,
        goodName: good ? good.name : goodId,
        amount: outAmt,
        unit: good ? good.unit : '',
        workpoints: batchWp
      };
      produced.push(entry);
      pushProcessingLog(state, `${entry.tileName}产出 ${entry.goodName} +${outAmt}${entry.unit}`);

      if (!state.offlineQuiet) {
        const note = (oilBonus ? `·菜籽+${Math.round(oilBonus * 100)}%` : '') + (wpBonus && batchWp ? `·工分+${batchWp}` : '');
        pushFeedback(state, {
          type: 'process',
          tileId: tile.id,
          text: `+${outAmt}${entry.unit}${entry.goodName}${note}`,
          tone: 'gold'
        });
      }

      // 如果有结余进度，尝试立刻装入下一批原料，否则限制溢出的空转进度
      if (tile.processProgress > 0) {
        const nextAfford = checkInputsAffordability(state, recipe.inputs);
        if (nextAfford.ok) {
          tile.pausedByGrainReserve = false;
          spendInputs(state, recipe.inputs);
          tile.processInputLoaded = true;
        } else {
          tile.pausedByGrainReserve = nextAfford.pausedByGrainReserve;
          tile.processProgress = Math.min(tile.processProgress, recipe.workRequired * 0.25);
          break;
        }
      }
    }
  }

  return { produced, activeWorkshops, pausedWorkshops };
}

/** 计算供销社直接统购加工成品的基础工分与声望（供 sellProcessedGood 与公社高奖订单溢价复用） */
export function getProcessedGoodSellQuote(goodId, amount) {
  const good = getGoodDef(goodId);
  const qty = Math.floor(Number(amount));
  if (!good || !Number.isFinite(qty) || qty <= 0) {
    return {
      good: good || null,
      amount: 0,
      workpoints: 0,
      reputation: 0,
      exactReputation: 0
    };
  }
  const workpoints = Math.max(1, Math.round(qty * good.sellWorkpointsPerUnit));
  const batchSize = good.sellBatchSize || 10;
  const exactReputation = good.sellReputationPerBatch > 0
    ? (qty * good.sellReputationPerBatch) / batchSize
    : 0;
  const reputation = Math.floor(exactReputation);
  return {
    good,
    amount: qty,
    workpoints,
    reputation,
    exactReputation
  };
}

/** 供销社统购：售卖加工成品换取集体工分与声望 */
export function sellProcessedGood(state, goodId, amount) {
  ensureProcessingState(state);
  const good = getGoodDef(goodId);
  if (!good) return { ok: false, msg: '未知的加工物资' };
  const owned = Math.floor(state.goods[goodId] || 0);
  const qty = resolveQty(amount, owned);

  if (!Number.isFinite(qty) || qty <= 0) return { ok: false, msg: `当前没有可售卖的${good.name}` };
  if (owned < qty) return { ok: false, msg: `${good.name}库存不足（现有 ${owned}${good.unit}）` };

  state.goods[goodId] = owned - qty;
  state.processing.soldTotal[goodId] = (state.processing.soldTotal[goodId] || 0) + qty;

  const quote = getProcessedGoodSellQuote(goodId, qty);
  const wpGain = Math.round(quote.workpoints * (1 + getContractProcessingBonus(state)));
  const repGain = quote.reputation;

  state.workpoints = clampNonNeg(state.workpoints) + wpGain;
  state.seasonWorkpoints = clampNonNeg(state.seasonWorkpoints) + wpGain;
  if (repGain > 0) state.reputation = Math.min(100, (state.reputation ?? 55) + repGain);

  const repText = repGain > 0 ? `、声望 +${repGain}` : '';
  const msg = `供销社统购 ${qty}${good.unit}${good.name}：工分 +${wpGain}${repText}！`;
  pushProcessingLog(state, `统购售出 ${good.name} ${qty}${good.unit}（工分 +${wpGain}${repText}）`);
  if (!state.offlineQuiet) {
    state.lastToast = msg;
    pushFeedback(state, { type: 'sell', tileId: getHqTileId(state), text: `工分 +${wpGain}`, tone: 'gold' });
  }
  return { ok: true, goodId, sold: qty, workpoints: wpGain, reputation: repGain, msg };
}

/** 精面粉随时兑回集体口粮（1 斤面粉 = 2.2 斤口粮） */
export function convertFlourToGrain(state, amount) {
  ensureProcessingState(state);
  const good = PROCESSED_GOODS.flour;
  const owned = Math.floor(state.goods.flour || 0);
  const qty = resolveQty(amount, owned);

  if (!Number.isFinite(qty) || qty <= 0) return { ok: false, msg: '当前没有可兑换的精面粉' };
  if (owned < qty) return { ok: false, msg: `精面粉库存不足（现有 ${owned} 斤）` };

  const rawGrainGain = Math.round(qty * good.grainExchangeRatio);
  const before = state.grain || 0;
  const cap = typeof state.grainCap === 'number' && Number.isFinite(state.grainCap) ? state.grainCap : Infinity;
  const after = Math.min(cap, before + rawGrainGain);
  const grainAdded = Math.max(0, Math.round(after - before));

  if (grainAdded <= 0 && cap < Infinity) {
    return { ok: false, msg: '集体粮仓已满，暂无法兑回更多口粮' };
  }

  state.goods.flour = owned - qty;
  state.grain = after;
  state.processing.flourConvertedGrain += grainAdded;

  const msg = `已将 ${qty} 斤精面粉兑回 ${grainAdded} 斤集体口粮！`;
  pushProcessingLog(state, `精面粉 ${qty} 斤兑回口粮 +${grainAdded} 斤`);
  if (!state.offlineQuiet) {
    state.lastToast = msg;
    pushFeedback(state, { type: 'convert', tileId: getHqTileId(state), text: `口粮 +${grainAdded}斤`, tone: 'green' });
  }
  return { ok: true, flourUsed: qty, grainAdded, rawGrainGain, msg };
}

/** 竹编箩筐全场收获加成查询（每只 +1%，上限 +12%） */
export function getBasketHarvestBonus(state) {
  const baskets = Math.max(0, Math.floor((state && state.goods && state.goods.baskets) || 0));
  const def = PROCESSED_GOODS.baskets;
  const bonus = +Math.min(def.maxHarvestBonus, baskets * def.bonusPerBasket).toFixed(4);
  return {
    baskets,
    bonus,
    bonusPct: Math.round(bonus * 100),
    maxBonus: def.maxHarvestBonus,
    wearPerHarvest: baskets > 0 ? def.wearPerHarvest : 0
  };
}

/** 收获结算时调用：返回本次箩筐加成并小量磨损消耗 1 只箩筐 */
export function consumeBasketOnHarvest(state, count = 1) {
  ensureProcessingState(state);
  const info = getBasketHarvestBonus(state);
  if (info.baskets <= 0 || count <= 0) {
    return { bonus: 0, consumed: 0, remaining: 0 };
  }
  const consumed = Math.min(info.baskets, Math.max(1, Math.floor(count)));
  state.goods.baskets = Math.max(0, info.baskets - consumed);
  state.processing.basketsConsumed = (state.processing.basketsConsumed || 0) + consumed;
  return {
    bonus: info.bonus,
    consumed,
    remaining: state.goods.baskets
  };
}

/** 供 UI 与调试使用的加工链全览摘要 */
export function getProcessingSummary(state) {
  ensureProcessingState(state);
  const tiles = Array.isArray(state.tiles) ? state.tiles : [];
  const villagers = Array.isArray(state.villagers) ? state.villagers : [];

  const goodsList = GOOD_IDS.map((id) => {
    const def = PROCESSED_GOODS[id];
    const count = Math.floor(state.goods[id] || 0);
    return {
      ...def,
      count,
      producedTotal: state.processing.producedTotal[id] || 0,
      soldTotal: state.processing.soldTotal[id] || 0
    };
  });

  const workshops = tiles
    .filter((t) => t && WORKSHOP_KINDS.includes(t.kind))
    .map((t) => {
      const recipe = getRecipeByBuildingKind(t.kind);
      const workers = villagers.filter((v) => v.assignedTileId === t.id && (v.sickTerms || 0) <= 0);
      const spec = getWorkshopSpecialtyBonus(state, t);
      const ratio = recipe && recipe.workRequired > 0
        ? Math.min(1, Math.max(0, (t.processProgress || 0) / recipe.workRequired))
        : 0;
      const autoOn = !t.processPaused && state.processing.autoEnabled[t.kind] !== false;
      return {
        id: t.id,
        name: t.name || (recipe ? recipe.buildingName : t.kind),
        kind: t.kind,
        fog: t.fog,
        recipe,
        workersCount: workers.length,
        maxWorkers: t.maxWorkers || 2,
        progress: Math.round(t.processProgress || 0),
        workRequired: recipe ? recipe.workRequired : 100,
        ratio,
        inputLoaded: Boolean(t.processInputLoaded),
        paused: !autoOn,
        pausedByGrainReserve: Boolean(t.pausedByGrainReserve),
        status: t.fog !== 'unlocked' ? 'constructing' : (t.processStatus || (autoOn ? 'idle' : 'paused')),
        specBonusPct: Math.round(spec.bonus * 100),
        canAffordNext: recipe ? canAffordInputs(state, recipe.inputs) : false
      };
    });

  const recipes = WORKSHOP_KINDS.map((kind) => {
    const r = PROCESSING_RECIPES[kind];
    const builtCount = workshops.filter((w) => w.kind === kind && w.fog === 'unlocked').length;
    const buildingCount = workshops.filter((w) => w.kind === kind && w.fog !== 'unlocked').length;
    return {
      ...r,
      builtCount,
      buildingCount,
      autoEnabled: state.processing.autoEnabled[kind] !== false
    };
  });

  return {
    goods: { ...state.goods },
    goodsList,
    basketBonus: getBasketHarvestBonus(state),
    grainReserve: getGrainSafetyReserve(state),
    workshops,
    recipes,
    loops: PROCESSING_CHAIN_LOOPS,
    keeperBoostActive: isKeeperWorkshopBoostActive(state),
    totals: {
      produced: { ...state.processing.producedTotal },
      sold: { ...state.processing.soldTotal },
      flourConvertedGrain: state.processing.flourConvertedGrain,
      basketsConsumed: state.processing.basketsConsumed
    },
    log: [...state.processing.log]
  };
}
