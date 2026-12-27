// 青禾村编年史 · 田间集体一键农事引擎（一键浇旱田 / 一键施农家肥 / 一键补种休耕田）
// 严格复用 simulation.js 单块农事函数与全部资源/体力/季节/科技约束，不凭空绕过规则。

import { CROPS, getUnlockedCrops } from '../data/crops.js';
import { isWinterTerm } from '../data/solarTerms.js';
import {
  emergencyWater,
  applyManure,
  plantCrop,
  getTileWorkers,
  getUnlockedFields,
  pushFeedback,
  getStamp
} from './simulation.js';

export const DRY_MOISTURE_THRESHOLD = 45;
export const FERTILITY_NEED_THRESHOLD = 70;
const MAX_BATCH_LOG = 12;

function safeUnlockedFields(state) {
  if (!state || !Array.isArray(state.tiles)) return [];
  return getUnlockedFields(state);
}

function recordBatchLog(state, op, { count, affectedTileIds, message }) {
  if (!state || typeof state !== 'object') return;
  if (!Array.isArray(state.batchFarmLog)) state.batchFarmLog = [];
  state.batchFarmLog.unshift({
    stamp: typeof state.year === 'number' && typeof state.termIndex === 'number'
      ? getStamp(state)
      : '',
    op,
    count,
    affectedTileIds: [...affectedTileIds],
    message
  });
  if (state.batchFarmLog.length > MAX_BATCH_LOG) {
    state.batchFarmLog.length = MAX_BATCH_LOG;
  }
}

/**
 * 按当前节气、科技解锁与旱情状态，推荐当前合法且收益最优的补种作物 ID。
 */
export function recommendCropForState(state) {
  const termIndex = Number.isFinite(state?.termIndex) ? state.termIndex : 2;
  const techs = Array.isArray(state?.techs) ? state.techs : [];
  const winter = isWinterTerm(termIndex);
  const drought = Boolean(state?.droughtActive);
  const unlocked = getUnlockedCrops(techs);
  const legal = unlocked.filter((c) => !winter || Boolean(c.isWinterHardy));
  if (legal.length === 0) return null;

  const idx = ((termIndex % 24) + 24) % 24;
  let best = legal[0];
  let bestScore = -Infinity;

  for (const crop of legal) {
    let score = (crop.baseYield || 0) / 15;
    if (Array.isArray(crop.idealSowTerms) && crop.idealSowTerms.includes(idx)) {
      score += 45;
    } else if (Array.isArray(crop.sowTerms) && crop.sowTerms.includes(idx)) {
      score += 20;
    }
    if (drought) {
      score += (crop.droughtResist || 0) * 60;
      if ((crop.waterNeed || 1) <= 0.85) score += 12;
      else if ((crop.waterNeed || 1) >= 1.2) score -= 18;
    }
    if (winter && crop.isWinterHardy) {
      score += 10;
    }
    if (score > bestScore) {
      bestScore = score;
      best = crop;
    }
  }
  return best.id;
}

/**
 * 统计当前田间集体一键农事摘要：
 * - dryCount: 墒情低于阈值的旱田总数
 * - waterableDryCount: 旱田中当前有健康社员可直接挑水浇灌的块数
 * - lowFertilityCount: 地力低于沃土阈值 (<70) 的熟田数
 * - availableManure: 当前农家肥库存份数
 * - fertilizableCount: 受农家肥库存约束后当前可施农家肥的农田数
 * - fallowCount: 当前可补种的休耕/空闲熟田数
 * - recommendedCropId / recommendedCropName: 当前季节推荐合法作物
 */
export function getBatchFarmSummary(state) {
  const fields = safeUnlockedFields(state);
  const termIndex = Number.isFinite(state?.termIndex) ? state.termIndex : 2;
  const isWinter = isWinterTerm(termIndex);
  const availableManure = Math.max(0, Math.floor(Number(state?.manure) || 0));

  let dryCount = 0;
  let waterableDryCount = 0;
  let lowFertilityCount = 0;
  let fallowCount = 0;

  for (const tile of fields) {
    if ((tile.moisture ?? 100) < DRY_MOISTURE_THRESHOLD) {
      dryCount += 1;
      const workers = getTileWorkers(state, tile.id);
      if (workers.length > 0 && workers.some((w) => (w.stamina ?? 0) >= 20)) {
        waterableDryCount += 1;
      }
    }
    if ((tile.fertility ?? 100) < FERTILITY_NEED_THRESHOLD) {
      lowFertilityCount += 1;
    }
    if (!tile.cropId) {
      fallowCount += 1;
    }
  }

  const fertilizableCount = Math.min(lowFertilityCount, availableManure);
  const recommendedCropId = recommendCropForState(state);
  const recCrop = recommendedCropId ? CROPS[recommendedCropId] : null;
  const recommendedCropName = recCrop ? recCrop.shortName : '';
  const totalActionable = dryCount + fertilizableCount + fallowCount;

  return {
    dryCount,
    waterableDryCount,
    lowFertilityCount,
    availableManure,
    fertilizableCount,
    fallowCount,
    recommendedCropId,
    recommendedCropName,
    isWinter,
    totalActionable,
    hasActionable: totalActionable > 0
  };
}

/**
 * 一键浇旱田：按墒情从低到高依次调用 emergencyWater(state, tile.id)，
 * 严格遵循驻地社员与体力 ≥20 约束，无法浇灌的地块优雅跳过并汇总反馈。
 */
export function batchWaterDryFields(state) {
  if (!state || !Array.isArray(state.tiles)) {
    const message = '当前村庄状态不可用，无法执行集体浇灌';
    return { ok: false, count: 0, message, msg: message, affectedTileIds: [] };
  }

  const dryTiles = safeUnlockedFields(state)
    .filter((t) => (t.moisture ?? 100) < DRY_MOISTURE_THRESHOLD)
    .sort((a, b) => (a.moisture ?? 0) - (b.moisture ?? 0));

  if (dryTiles.length === 0) {
    const message = '当前所有熟田墒情良好，暂无急需浇水的旱田';
    state.lastToast = message;
    return {
      ok: false,
      count: 0,
      message,
      msg: message,
      affectedTileIds: [],
      workpointsGained: 0,
      staminaSpent: 0,
      skippedCount: 0
    };
  }

  const affectedTileIds = [];
  let workpointsGained = 0;
  let staminaSpent = 0;
  let noWorkerSkipped = 0;
  let tiredSkipped = 0;

  for (const tile of dryTiles) {
    const workers = getTileWorkers(state, tile.id);
    if (workers.length === 0) {
      noWorkerSkipped += 1;
      continue;
    }
    if (workers.every((w) => (w.stamina ?? 0) < 20)) {
      tiredSkipped += 1;
      continue;
    }
    const stamBefore = workers.reduce((sum, w) => sum + (w.stamina ?? 0), 0);
    const wpBefore = state.workpoints || 0;
    const res = emergencyWater(state, tile.id);
    if (res && res.ok) {
      const stamAfter = workers.reduce((sum, w) => sum + (w.stamina ?? 0), 0);
      staminaSpent += Math.max(0, stamBefore - stamAfter);
      workpointsGained += Math.max(0, (state.workpoints || 0) - wpBefore);
      affectedTileIds.push(tile.id);
    } else {
      tiredSkipped += 1;
    }
  }

  const count = affectedTileIds.length;
  const skippedCount = noWorkerSkipped + tiredSkipped;

  if (count === 0) {
    const reason = noWorkerSkipped > 0 && tiredSkipped > 0
      ? '驻地缺人或社员体力透支'
      : noWorkerSkipped > 0
      ? '尚未派驻社员'
      : '驻地社员体力不足（需 ≥20）';
    const message = `有 ${dryTiles.length} 块旱田缺水，但${reason}，无法强行挑水`;
    state.lastToast = message;
    return {
      ok: false,
      count: 0,
      message,
      msg: message,
      affectedTileIds: [],
      workpointsGained: 0,
      staminaSpent: 0,
      skippedCount
    };
  }

  const skipNote = skippedCount > 0 ? `；另 ${skippedCount} 块因缺人或乏力暂缓` : '';
  const message = `集体挑水浇灌 ${count} 块旱田（工分 +${Math.round(workpointsGained)}，耗体力 ${Math.round(staminaSpent)}${skipNote}）`;
  state.lastToast = message;
  pushFeedback(state, {
    type: 'water',
    tileId: affectedTileIds[0],
    text: count > 1 ? `集体浇灌 ${count} 块田` : '+24 墒情',
    tone: 'water'
  });
  recordBatchLog(state, 'water', { count, affectedTileIds, message });

  return {
    ok: true,
    count,
    message,
    msg: message,
    affectedTileIds,
    workpointsGained: Math.round(workpointsGained),
    staminaSpent: Math.round(staminaSpent),
    skippedCount
  };
}

/**
 * 一键施农家肥：按地力从低到高依次调用 applyManure(state, tile.id)，
 * 严格受 state.manure 库存上限约束，用尽即优雅停止并统计消耗。
 */
export function batchManureFields(state) {
  if (!state || !Array.isArray(state.tiles)) {
    const message = '当前村庄状态不可用，无法执行集体施肥';
    return { ok: false, count: 0, message, msg: message, affectedTileIds: [], manureSpent: 0 };
  }

  const candidates = safeUnlockedFields(state)
    .filter((t) => (t.fertility ?? 100) < FERTILITY_NEED_THRESHOLD)
    .sort((a, b) => (a.fertility ?? 0) - (b.fertility ?? 0));

  if (candidates.length === 0) {
    const message = '当前熟田地力均已充足（≥70），无需追施农家肥';
    state.lastToast = message;
    return {
      ok: false,
      count: 0,
      message,
      msg: message,
      affectedTileIds: [],
      manureSpent: 0,
      skippedCount: 0
    };
  }

  if ((state.manure || 0) < 1) {
    const message = '农家肥库存不足，请先派人照看「集体畜圈」积肥';
    state.lastToast = message;
    return {
      ok: false,
      count: 0,
      message,
      msg: message,
      affectedTileIds: [],
      manureSpent: 0,
      skippedCount: candidates.length
    };
  }

  const affectedTileIds = [];
  let manureSpent = 0;

  for (const tile of candidates) {
    if ((state.manure || 0) < 1) break;
    const manureBefore = state.manure;
    const res = applyManure(state, tile.id);
    if (res && res.ok) {
      manureSpent += Math.max(0, manureBefore - state.manure);
      affectedTileIds.push(tile.id);
    } else {
      break;
    }
  }

  const count = affectedTileIds.length;
  const remaining = Math.max(0, candidates.length - count);
  const stopNote = remaining > 0 ? `；农家肥已用尽，尚余 ${remaining} 块待追肥` : '';
  const message = `集体追施农家肥 ${count} 块田（耗肥 ${manureSpent} 份，余 ${state.manure} 份${stopNote}）`;
  state.lastToast = message;
  pushFeedback(state, {
    type: 'work',
    tileId: affectedTileIds[0],
    text: count > 1 ? `集体追肥 ${count} 块田` : '+18 地力',
    tone: 'fert'
  });
  recordBatchLog(state, 'manure', { count, affectedTileIds, message });

  return {
    ok: true,
    count,
    message,
    msg: message,
    affectedTileIds,
    manureSpent,
    skippedCount: remaining
  };
}

/**
 * 一键补种休耕田：对所有空闲熟田调用 plantCrop(state, tile.id, targetCropId)，
 * 默认选用当前季节推荐合法作物；严格遵循科技解锁与冬闲耐寒约束。
 */
export function batchSowFallowFields(state, cropId) {
  if (!state || !Array.isArray(state.tiles)) {
    const message = '当前村庄状态不可用，无法执行集体补种';
    return { ok: false, count: 0, message, msg: message, affectedTileIds: [], cropId: null };
  }

  const fallowTiles = safeUnlockedFields(state).filter((t) => !t.cropId);
  if (fallowTiles.length === 0) {
    const message = '当前熟田均已播种，无空闲休耕田需要补种';
    state.lastToast = message;
    return {
      ok: false,
      count: 0,
      message,
      msg: message,
      affectedTileIds: [],
      cropId: null,
      skippedCount: 0
    };
  }

  const targetCropId = cropId || recommendCropForState(state);
  const crop = targetCropId ? CROPS[targetCropId] : null;
  if (!crop) {
    const message = '未找到当前季节可补种的合法作物';
    state.lastToast = message;
    return {
      ok: false,
      count: 0,
      message,
      msg: message,
      affectedTileIds: [],
      cropId: targetCropId || null,
      skippedCount: fallowTiles.length
    };
  }

  const affectedTileIds = [];
  let idealCount = 0;
  let lastFailMsg = '';

  for (const tile of fallowTiles) {
    const res = plantCrop(state, tile.id, targetCropId);
    if (res && res.ok) {
      affectedTileIds.push(tile.id);
      if (tile.sownIdeal) idealCount += 1;
    } else {
      lastFailMsg = (res && res.msg) || '当前季节无法播种该作物';
      break;
    }
  }

  const count = affectedTileIds.length;
  if (count === 0) {
    const message = lastFailMsg || `当前无法向休耕田补种「${crop.name}」`;
    state.lastToast = message;
    return {
      ok: false,
      count: 0,
      message,
      msg: message,
      affectedTileIds: [],
      cropId: targetCropId,
      cropName: crop.name,
      skippedCount: fallowTiles.length
    };
  }

  const idealNote = idealCount > 0 ? '（适期播种，产量 +15%）' : '';
  const message = `集体补种 ${count} 块休耕田：已播下「${crop.shortName}」${idealNote}`;
  state.lastToast = message;
  pushFeedback(state, {
    type: 'work',
    tileId: affectedTileIds[0],
    text: count > 1 ? `补种${crop.shortName}×${count}` : `播${crop.shortName}`,
    tone: 'gold'
  });
  recordBatchLog(state, 'sow', { count, affectedTileIds, message });

  return {
    ok: true,
    count,
    message,
    msg: message,
    affectedTileIds,
    cropId: targetCropId,
    cropName: crop.name,
    skippedCount: Math.max(0, fallowTiles.length - count)
  };
}
