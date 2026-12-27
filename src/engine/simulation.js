import { DAYS_PER_TERM, getSolarTerm, isWinterTerm } from '../data/solarTerms.js';
import { CROPS, getUnlockedCrops } from '../data/crops.js';
import {
  getTileSpecialtyBonus,
  getTeamSpecialtyBonus
} from './specialties.js';
import { recordOrderHarvest } from './orders.js';
import {
  tickProcessingDay,
  getBasketHarvestBonus,
  consumeBasketOnHarvest
} from './processing.js';
import { getCanalPaddyYieldBonus } from './villageScore.js';
import {
  recordLegacyHarvest,
  getLegacyBonuses
} from './legacy.js';
import { getFestivalBonuses } from './solarFestivals.js';
import { addMarketSpecialtyStock } from './market.js';
import { recordContractHarvest } from './contractPlots.js';
import {
  addChronicle,
  pushFeedback,
  hasTech,
  getMaxBuildingLevelByKind,
  getFastLegacyBonuses
} from './sim/simCore.js';
import {
  POP_GRAIN_PER_TERM,
  getTileWorkers,
  getDormRestBonus
} from './sim/villagerOps.js';
import { checkVictory } from './sim/milestoneCheck.js';
import { completeTileProject } from './sim/buildingOps.js';
import { advanceTerm } from './sim/termAdvance.js';

// Re-export all modularized simulation APIs to preserve 100% backward compatibility
export {
  getStamp,
  addChronicle,
  pushFeedback,
  isIndoorActionReady,
  hasTech,
  isTileUnlocked,
  hasUnlockedKind,
  getMaxBuildingLevelByKind,
  getUnlockedFields,
  isCanalUnlocked
} from './sim/simCore.js';

export {
  getTileWorkers,
  getIdleVillagers,
  getTiredVillagers,
  restTiredVillagers,
  POP_GRAIN_PER_TERM,
  HQ_POP_CAP,
  RECRUIT_COST_GRAIN,
  DORM_LEVEL_STATS,
  getDormStats,
  getPopulationCap,
  getDormRestBonus,
  getGrainForecast,
  getPopulationSummary,
  createRecruitVillager,
  recruitVillager,
  assignVillager,
  unassignVillager,
  quickAssignToTile,
  quickUnassignFromTile,
  fillTileWorkers,
  autoAssignIdleVillagers
} from './sim/villagerOps.js';

export {
  getMilestones,
  getGuideStep
} from './sim/milestoneCheck.js';

export {
  BUILDING_UPGRADES,
  getNextBuildingUpgrade,
  upgradeBuilding,
  placeBuilding,
  moveBuilding,
  demolishBuilding,
  removeRoadAt,
  researchTech,
  performIndoorAction
} from './sim/buildingOps.js';

export {
  resolveEventChoice
} from './sim/termAdvance.js';

// ===== 农事操作：播种 / 施肥 / 挑水 / 劳动竞赛 =====

export function plantCrop(state, tileId, cropId) {
  const tile = state.tiles.find((t) => t.id === tileId);
  const crop = CROPS[cropId];
  if (!tile || tile.kind !== 'field' || tile.fog !== 'unlocked') {
    return { ok: false, msg: '只能向已开垦的熟田播种' };
  }
  if (!crop) return { ok: false, msg: '未知作物' };
  const unlocked = getUnlockedCrops(state.techs).some((c) => c.id === cropId);
  if (!unlocked) return { ok: false, msg: '尚未研发该良种' };
  if (isWinterTerm(state.termIndex) && !crop.isWinterHardy) {
    return { ok: false, msg: `严寒冬闲期不可播种「${crop.name}」，可先养地或等惊蛰后播种` };
  }

  tile.cropId = cropId;
  tile.cropProgress = 0;
  tile.sownIdeal = crop.idealSowTerms.includes(state.termIndex);
  const timingNote = tile.sownIdeal ? '（适期播种，产量 +15%！）' : '';
  state.lastToast = `已在「${tile.name}」播下 ${crop.name}${timingNote}`;
  return { ok: true, msg: state.lastToast };
}

export function applyManure(state, tileId) {
  const tile = state.tiles.find((t) => t.id === tileId);
  if (!tile || tile.kind !== 'field' || tile.fog !== 'unlocked') {
    return { ok: false, msg: '只能给已开垦熟田施用农家肥' };
  }
  if (state.manure < 1) {
    return { ok: false, msg: '农家肥不足，请建造并派人照看「集体畜圈」积肥' };
  }
  state.manure -= 1;
  const manureSpec = getTileSpecialtyBonus(state, tile).manureApply; // 社员特长：积肥能手
  tile.fertility = Math.min(100, tile.fertility + Math.round(18 * (1 + manureSpec)));
  state.lastToast = `向「${tile.name}」施用 1 份农家肥，地力升至 ${Math.round(tile.fertility)}！`;
  return { ok: true, msg: state.lastToast };
}

export function emergencyWater(state, tileId) {
  const tile = state.tiles.find((t) => t.id === tileId);
  if (!tile || tile.kind !== 'field' || tile.fog !== 'unlocked') {
    return { ok: false, msg: '只能给已开垦农田挑水灌溉' };
  }
  const workers = getTileWorkers(state, tileId);
  if (workers.length === 0) {
    return { ok: false, msg: '请先向该地块派驻至少 1 名社员再组织挑水浇地' };
  }
  if (workers.every((w) => w.stamina < 20)) {
    return { ok: false, msg: '驻地社员体力透支，无法强行挑水' };
  }
  workers.forEach((w) => { w.stamina = Math.max(10, w.stamina - 8); });
  const waterSpec = getTileSpecialtyBonus(state, tile, { workers }).water; // 社员特长：水利能手
  const festWater = getFestivalBonuses(state).waterBonus || 0;
  tile.moisture = Math.min(100, tile.moisture + Math.round(24 * (1 + waterSpec + festWater)));
  state.workpoints += 10;
  state.seasonWorkpoints += 10;
  state.lastToast = `组织社员突击挑水灌溉「${tile.name}」，墒情升至 ${Math.round(tile.moisture)}！`;
  return { ok: true, msg: state.lastToast };
}

export function startLaborContest(state, tileId) {
  const tile = state.tiles.find((t) => t.id === tileId);
  if (!tile || tile.fog === 'shrouded' || tile.maxWorkers <= 0) {
    return { ok: false, msg: '请选择一块可作业的农田或待建工程发起劳动竞赛' };
  }
  if (state.contest.active) {
    return { ok: false, msg: '当前已有正在进行中的劳动竞赛' };
  }
  if (state.contest.cooldownTerms > 0) {
    return { ok: false, msg: `劳动竞赛休整冷却中（还需 ${state.contest.cooldownTerms} 个节气）` };
  }
  if (getTileWorkers(state, tileId).length === 0) {
    return { ok: false, msg: `请先向「${tile.name}」派驻社员再插红旗开展竞赛` };
  }
  state.contest.active = true;
  state.contest.targetTileId = tileId;
  state.contest.remainingTerms = 2;
  state.contest.cooldownTerms = 4;
  state.contest.usedCount += 1;
  state.morale = Math.min(100, state.morale + 6);
  addChronicle(state, '大喇叭响起：开展劳动竞赛！', `红旗插上「${tile.name}」！未来 2 个节气作业效率 +35%、工分 +20%，请留意参与社员体力与口粮消耗。`);
  state.lastToast = `红旗插上「${tile.name}」！劳动竞赛已启动（效率 +35%，持续 2 节气）。`;
  return { ok: true, msg: state.lastToast };
}

// ===== 作物产量计算与收割 =====

function isTerraceTile(tile) {
  if (!tile) return false;
  if (tile.soilType === 'terrace' || tile.type === 'terrace') return true;
  if (tile.terrain === 'terrace' || tile.terrain === 'north_hill' || tile.terrain === 'hillside') return true;
  if (tile.zone === 'north_hill' || tile.region === 'north_hill') return true;
  const tags = tile.terrainTags || tile.tags;
  return Array.isArray(tags) && (tags.includes('terrace') || tags.includes('north_hill'));
}

export function computeCropYieldBreakdown(state, tile, crop) {
  const tags = [];

  // 地力系数
  let fFertility = 1.0;
  if (tile.fertility >= 70) {
    fFertility = 1.0 + ((tile.fertility - 70) / 30) * 0.15;
  } else if (tile.fertility >= 40) {
    fFertility = 0.75 + ((tile.fertility - 40) / 30) * 0.25;
  } else {
    fFertility = 0.5 + (tile.fertility / 40) * 0.25;
  }
  const fertPct = Math.round((fFertility - 1) * 100);
  if (fertPct > 0) tags.push(`沃土+${fertPct}%`);
  else if (fertPct < 0) tags.push(`瘦地${fertPct}%`);

  // 墒情系数
  let fMoisture = 1.0;
  if (tile.moisture < 30) {
    const resist = (crop.droughtResist || 0) + (isTerraceTile(tile) ? 0.25 : 0);
    fMoisture = Math.min(1.0, 0.65 + resist * 0.35);
  } else if (tile.moisture < 45) {
    fMoisture = 0.88;
  }
  const moistPct = Math.round((fMoisture - 1) * 100);
  if (moistPct < 0) tags.push(`旱损${moistPct}%`);

  const fTiming = tile.sownIdeal ? 1.15 : 1.0;
  if (fTiming !== 1.0) tags.push('适期+15%');

  const fPaddy = (tile.soilType === 'paddy' && crop.paddyBonus) ? crop.paddyBonus : 1.0;
  if (fPaddy !== 1.0) tags.push(`水田+${Math.round((fPaddy - 1) * 100)}%`);

  const fTerrace = (isTerraceTile(tile) && crop.terraceBonus > 1) ? crop.terraceBonus : 1.0;
  if (fTerrace !== 1.0) tags.push(`梯田+${Math.round((fTerrace - 1) * 100)}%`);

  const fMorale = state.morale >= 80 ? 1.08 : state.morale < 40 ? 0.88 : 1.0;
  if (fMorale > 1.0) tags.push('高士气+8%');
  else if (fMorale < 1.0) tags.push('低士气-12%');

  const researchLv = getMaxBuildingLevelByKind(state, 'research');
  const fTechHouse = researchLv >= 3 ? 1.25 : researchLv === 2 ? 1.12 : 1.0;
  if (researchLv === 2) tags.push('农技屋+12%');
  else if (researchLv >= 3) tags.push('农技屋+25%');

  // 空间邻接加成：14m 内粮仓产粮 +6%
  const hasGranaryAura = Boolean(tile.synergies && tile.synergies.granary);
  const fGranary = hasGranaryAura ? 1.06 : 1.0;
  if (hasGranaryAura) tags.push('粮仓+6%');

  // S2 空间邻接加成：18m 内拖拉机农机站单产 +12%
  const hasTractorAura = Boolean(tile.synergies && tile.synergies.tractor);
  const fTractorAura = hasTractorAura ? 1.12 : 1.0;
  if (hasTractorAura) tags.push('农机站+12%');

  // S2 农政科技加成：联产承包责任制全队作物单产 +10%
  const hasContractTech = hasTech(state, 'contract_responsibility');
  const fContractTech = hasContractTech ? 1.10 : 1.0;
  if (hasContractTech) tags.push('联产承包+10%');

  // 社员特长：对口在岗社员按星级增产
  const specYield = getTileSpecialtyBonus(state, tile, { cropId: tile.cropId ? crop.id : null }).yield; // 休耕地不计
  const fSpecialty = 1 + specYield;
  if (specYield > 0) tags.push(`社员特长+${Math.round(specYield * 100)}%`);

  // P1 布局加成（水田临渠）+ 加工链竹编箩筐加成
  const canalPaddyBonus = getCanalPaddyYieldBonus(state, tile) || 0;
  const fCanalPaddy = 1 + canalPaddyBonus;
  if (canalPaddyBonus > 0) tags.push(`临渠水田+${Math.round(canalPaddyBonus * 100)}%`);

  const basketBonus = getBasketHarvestBonus(state).bonus || 0;
  const fBasket = 1 + basketBonus;
  if (basketBonus > 0) tags.push(`竹编箩筐+${Math.round(basketBonus * 100)}%`);

  // P2 时代传承良种底子 + 节气限时盛事加成
  const legacyYieldMult = getLegacyBonuses(state).yieldMult || 1;
  if (legacyYieldMult > 1) tags.push(`良种传承+${Math.round((legacyYieldMult - 1) * 100)}%`);
  const festYieldBonus = getFestivalBonuses(state).yieldBonus || 0;
  const fFestYield = 1 + festYieldBonus;
  if (festYieldBonus > 0) tags.push(`节气盛事+${Math.round(festYieldBonus * 100)}%`);

  const total = Math.round(
    crop.baseYield * fFertility * fMoisture * fTiming * fPaddy * fTerrace * fMorale * fTechHouse * fGranary
      * fTractorAura * fContractTech * fSpecialty * fCanalPaddy * fBasket * legacyYieldMult * fFestYield
  );
  return { total, tags };
}

export function computeCropYield(state, tile, crop) {
  return computeCropYieldBreakdown(state, tile, crop).total;
}

export function harvestField(state, tile) {
  const crop = CROPS[tile.cropId];
  if (!crop) return 0;

  const yieldAmount = computeCropYield(state, tile, crop);
  const usedBasket = getBasketHarvestBonus(state).bonus > 0;
  state.grain = Math.min(state.grainCap, state.grain + yieldAmount);
  state.seasonGrainHarvested += yieldAmount;
  recordOrderHarvest(state, crop.id, yieldAmount, tile.id);
  recordLegacyHarvest(state, yieldAmount);
  recordContractHarvest(state, tile.id, yieldAmount);
  if (usedBasket) consumeBasketOnHarvest(state, 1);

  // 12m 内集体畜圈光环：地力衰减 -20%
  let fertDelta = crop.fertilityDelta;
  if (fertDelta < 0 && tile.synergies && tile.synergies.livestock) {
    fertDelta = Math.round(fertDelta * 0.8);
  }
  tile.fertility = Math.max(15, Math.min(100, tile.fertility + fertDelta));

  // 收获记工分（12m 内晒谷石碾场光环 +15% + 作物采摘高工分加成 + 记分员特长 + 节气盛事）
  const baseHarvestWp = Math.max(3, Math.round(yieldAmount * 0.016));
  const hasThreshing = Boolean(tile.synergies && tile.synergies.threshing);
  const cropWpMult = (Number.isFinite(crop.workpointsBonus) && crop.workpointsBonus > 0) ? crop.workpointsBonus : 1.0;
  const scorerBonus = getTeamSpecialtyBonus(state, 'harvestWp').value; // 社员特长：记分员
  const festWpBonus = getFestivalBonuses(state).workpointsBonus || 0;
  const harvestWp = Math.round(
    (hasThreshing ? Math.round(baseHarvestWp * 1.15) : baseHarvestWp) * cropWpMult * (1 + scorerBonus + festWpBonus)
  );
  state.workpoints = (Number.isFinite(Number(state.workpoints)) ? Number(state.workpoints) : 0) + harvestWp;
  state.seasonWorkpoints = (Number.isFinite(Number(state.seasonWorkpoints)) ? Number(state.seasonWorkpoints) : 0) + harvestWp;

  pushFeedback(state, { type: 'harvest', tileId: tile.id, text: `+${yieldAmount}斤`, tone: 'grain' });

  // 经济特产作物（如江南绿茶）：收获自动折算直入自由集市特产库存
  const specialtyKey = crop.specialtyKey || crop.specialtyGoodId;
  let specialtyAdded = 0;
  if (specialtyKey) {
    const ratio = (Number.isFinite(crop.specialtyRatio) && crop.specialtyRatio > 0) ? crop.specialtyRatio : 0.055;
    const rawQty = Math.max(4, Math.round(yieldAmount * ratio));
    const stockRes = addMarketSpecialtyStock(state, specialtyKey, rawQty);
    if (stockRes && stockRes.ok) {
      specialtyAdded = stockRes.added;
      const specLabel = specialtyKey === 'tea' ? '绿茶' : crop.shortName;
      pushFeedback(state, {
        type: 'market_specialty',
        tileId: tile.id,
        text: `${specLabel}入集市特产库 +${specialtyAdded}斤`,
        tone: 'gold'
      });
    }
  }

  if (crop.id === 'hybrid_rice') {
    state.hybridRiceHarvested += 1;
    if (state.hybridRiceHarvested === 1) {
      addChronicle(state, '良种里程碑：三系杂交水稻首获丰收！', `「${tile.name}」单块爆收 ${yieldAmount} 斤东方魔稻，全村老少围在晒谷场欢呼雀跃！`);
    }
  }

  const fertNote = fertDelta > 0
    ? `土壤地力恢复 +${fertDelta}`
    : `地力 ${fertDelta}`;
  const specialtyNote = specialtyAdded > 0
    ? `，${specialtyKey === 'tea' ? '绿茶' : crop.shortName}入集市特产库 +${specialtyAdded} 斤`
    : '';
  let toastMsg = `「${tile.name}」喜收 ${crop.shortName} ${yieldAmount} 斤（${fertNote}，工分 +${harvestWp}${specialtyNote}）！`;

  const winterBlocked = isWinterTerm(state.termIndex) && !crop.isWinterHardy;
  if (!winterBlocked && tile.fertility >= 35) {
    tile.cropProgress = 0;
    tile.sownIdeal = crop.idealSowTerms.includes(state.termIndex);
  } else {
    tile.cropId = null;
    tile.cropProgress = 0;
    tile.sownIdeal = false;
    const haltNote = winterBlocked
      ? '冬闲停播：天寒暂停自动连播，可改种冬小麦或冬修水利'
      : '地力不足停播：地力低于 35，请施农家肥或改种大豆绿肥养地';
    toastMsg = `「${tile.name}」喜收 ${crop.shortName} ${yieldAmount} 斤${specialtyNote}，${haltNote}！`;
  }
  state.lastToast = toastMsg;

  checkVictory(state);
  return yieldAmount;
}

// ===== 每日实时模拟主循环 =====

function getGlobalEfficiencyMultiplier(state) {
  let mult = 1.0;
  if (hasTech(state, 'iron_tools')) mult += 0.20;
  if (hasTech(state, 'tractor')) mult += 0.25;
  const hqLv = getMaxBuildingLevelByKind(state, 'hq');
  if (hqLv >= 2) mult += 0.12;
  if (hqLv >= 3) mult += 0.18;
  const hasHealthyOx = state.tiles.some(
    (t) => t.kind === 'livestock' && t.fog === 'unlocked' && (t.oxHealth || 0) >= 60
  );
  if (hasHealthyOx) mult += 0.10;
  if (state.morale >= 85) mult += 0.10;
  else if (state.morale < 35) mult -= 0.15;
  if (state.grain <= 0) mult -= 0.25;
  return Math.max(0.45, mult);
}

export function tickDay(state, rng = Math.random) {
  if (state.activeModal) return;

  const term = getSolarTerm(state.termIndex);
  const globalMult = getGlobalEfficiencyMultiplier(state);
  const staminaCostScale = hasTech(state, 'iron_tools') ? 0.85 : 1.0;
  const hasDieselWell = hasTech(state, 'diesel_well');
  const tractorBonus = hasTech(state, 'tractor') ? 1.45 : 1.0;
  const legacyB = getFastLegacyBonuses(state);
  const festB = getFestivalBonuses(state);
  const evapBonusMult = (legacyB.evapMult || 1) * (festB.evapMult || 1);
  const festGrowthBoost = 1 + (festB.growthBonus || 0);
  const winterTermNow = isWinterTerm(state.termIndex);

  // 已落成社员民房按等级累计休整体力恢复加成（上限 +150%）
  const idleStaminaRecovery = 5.5 * (1 + getDormRestBonus(state));

  // 1. 每日按人口消耗口粮（每人 9 斤/节气；10 人基准 90 斤/节气 = 6 斤/日）
  const villagers = state.villagers;
  const tiles = state.tiles;
  const pop = Math.max(1, villagers.length);
  const contestActive = Boolean(state.contest && state.contest.active);
  const contestTargetId = contestActive ? state.contest.targetTileId : null;
  const contestGrainMult = contestActive ? 1.15 : 1.0;
  const dailyGrainEat = ((pop * POP_GRAIN_PER_TERM) / DAYS_PER_TERM) * contestGrainMult * state.quotaMultiplier;
  state.grain = Math.max(0, state.grain - dailyGrainEat);

  // 单遍索引地块与在岗健康社员，避免每帧 O(tiles × villagers) 重复扫描与临时数组分配
  const tileById = new Map();
  let hasPreviewTile = false;
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    tileById.set(t.id, t);
    if (t.fog === 'preview') hasPreviewTile = true;
  }
  const workersByTile = new Map();
  for (let i = 0; i < villagers.length; i++) {
    const v = villagers[i];
    if (!v.assignedTileId || v.sickTerms > 0) continue;
    let list = workersByTile.get(v.assignedTileId);
    if (!list) {
      list = [];
      workersByTile.set(v.assignedTileId, list);
    }
    list.push(v);
  }
  const emptyWorkers = [];

  // 预检缺粮停工工程
  let stalledPreviewIds = null;
  if (hasPreviewTile) {
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      if (tile.fog !== 'preview' || !tile.projectGrainCost) continue;
      const workers = workersByTile.get(tile.id);
      if (!workers || workers.length === 0) continue;
      let workerPower = 0;
      for (let j = 0; j < workers.length; j++) {
        const w = workers[j];
        workerPower += w.efficiency * (w.stamina < 25 ? 0.6 : 1.0);
      }
      const contestBoost = contestTargetId === tile.id ? 1.35 : 1.0;
      const specBuild = 1 + getTileSpecialtyBonus(state, tile, { workers }).build; // 社员特长：施工提速
      const kilnAuraBoost = (tile.synergies && tile.synergies.kiln) ? 1.18 : 1.0;
      const delta = workerPower * 1.65 * globalMult * contestBoost * tractorBonus * specBuild * kilnAuraBoost;
      const grainNeeded = (delta / tile.projectRequired) * tile.projectGrainCost;
      if (grainNeeded > 0 && state.grain < grainNeeded * 0.5) {
        if (!stalledPreviewIds) stalledPreviewIds = new Set();
        stalledPreviewIds.add(tile.id);
      }
    }
  }

  // 2. 社员体力与休养更新
  let anyVillagerSickened = false;
  for (let i = 0; i < villagers.length; i++) {
    const v = villagers[i];
    if (v.sickTerms > 0) {
      v.stamina = Math.min(100, v.stamina + 4.5);
      continue;
    }
    if (!v.assignedTileId) {
      v.stamina = Math.min(100, v.stamina + idleStaminaRecovery);
      continue;
    }
    const tile = tileById.get(v.assignedTileId);
    if (!tile) {
      v.assignedTileId = null;
      continue;
    }

    const isFallowField = tile.fog === 'unlocked' && tile.kind === 'field' && !tile.cropId;
    const isWinterPausedField =
      tile.fog === 'unlocked' &&
      tile.kind === 'field' &&
      Boolean(tile.cropId && CROPS[tile.cropId] && winterTermNow && !CROPS[tile.cropId].isWinterHardy);
    const isGrainStalledProject = tile.fog === 'preview' && Boolean(stalledPreviewIds && stalledPreviewIds.has(tile.id));

    if (isFallowField || isWinterPausedField || isGrainStalledProject) {
      v.stamina = Math.min(100, v.stamina + 2.0);
      continue;
    }

    const isProject = tile.fog === 'preview';
    const isContestTarget = contestTargetId === tile.id;
    let drain = isProject ? 1.85 : 1.15;
    if (isContestTarget) drain *= 1.4;
    drain *= staminaCostScale;

    v.stamina = Math.max(5, v.stamina - drain);

    if (tile.kind !== 'self_plot') {
      const basePts = isProject ? 1.2 : 0.75;
      const isMarketBoostedTile = !isProject && (
        tile.kind === 'field' ||
        tile.kind === 'mill' ||
        tile.kind === 'oil_press' ||
        tile.kind === 'bamboo_shop'
      );
      const marketAuraBoost = (isMarketBoostedTile && tile.synergies && tile.synergies.market) ? 1.10 : 1.0;
      const fieldCrop = (!isProject && tile.kind === 'field' && tile.cropId) ? CROPS[tile.cropId] : null;
      const cropWpBoost = (fieldCrop && Number.isFinite(fieldCrop.workpointsBonus) && fieldCrop.workpointsBonus > 0)
        ? fieldCrop.workpointsBonus
        : 1.0;
      const pts = (basePts / DAYS_PER_TERM) * (isContestTarget ? 1.2 : 1.0) * marketAuraBoost * cropWpBoost;
      v.workpoints += pts;
      state.workpoints += pts;
      state.seasonWorkpoints += pts;
    }

    if (v.stamina < 18 && rng() < 0.05) {
      v.sickTerms = 1;
      v.assignedTileId = null;
      state.hadSickThisSeason = true;
      state.lastToast = `${v.name} 过度劳累病倒，已回村休养 1 个节气！`;
      anyVillagerSickened = true;
    }
  }

  // 若当日有社员病倒离岗，刷新受影响的岗位列表
  if (anyVillagerSickened) {
    workersByTile.clear();
    for (let i = 0; i < villagers.length; i++) {
      const v = villagers[i];
      if (!v.assignedTileId || v.sickTerms > 0) continue;
      let list = workersByTile.get(v.assignedTileId);
      if (!list) {
        list = [];
        workersByTile.set(v.assignedTileId, list);
      }
      list.push(v);
    }
  }

  // 3. 各地块每日实时演进
  const baseEvapPerDay = (term.evap / DAYS_PER_TERM) * (state.droughtActive ? 1.55 : 1.0);
  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    if (tile.fog === 'shrouded') continue;
    const workers = workersByTile.get(tile.id) || emptyWorkers;
    const isContestTarget = contestTargetId === tile.id;
    const contestBoost = isContestTarget ? 1.35 : 1.0;

    let workerPower = 0;
    for (let j = 0; j < workers.length; j++) {
      const w = workers[j];
      workerPower += w.efficiency * (w.stamina < 25 ? 0.6 : 1.0);
    }

    // 3a. 在建工程施工推进（含 16m 内社办砖瓦窑 +18% 邻接光环）
    if (tile.fog === 'preview' && workerPower > 0) {
      const specBuild = 1 + getTileSpecialtyBonus(state, tile, { workers }).build; // 社员特长：施工提速
      const kilnAuraBoost = (tile.synergies && tile.synergies.kiln) ? 1.18 : 1.0;
      const delta = workerPower * 1.65 * globalMult * contestBoost * tractorBonus * specBuild * kilnAuraBoost;
      const grainNeeded = (delta / tile.projectRequired) * (tile.projectGrainCost || 0);
      if (grainNeeded <= 0 || state.grain >= grainNeeded * 0.5) {
        tile.grainStalled = false;
        if (grainNeeded > 0) {
          state.grain = Math.max(0, state.grain - grainNeeded);
        }
        tile.projectProgress = Math.min(tile.projectRequired, tile.projectProgress + delta);

        if (tile.projectProgress >= tile.projectRequired) {
          completeTileProject(state, tile);
        }
      } else if (!tile.grainStalled) {
        tile.grainStalled = true;
        state.lastToast = `缺粮停工：「${tile.name}」因集体口粮不足暂时停工，请先保障口粮！`;
      }
      continue;
    }

    // 3b. 集体畜圈：产农家肥（按建筑自身等级倍率）
    if (tile.kind === 'livestock' && tile.fog === 'unlocked') {
      let rate = workerPower > 0 ? 4.8 * workerPower : 1.0;
      const lv = (state.buildingLevels && state.buildingLevels[tile.id]) || tile.level || 1;
      rate *= (lv === 3 ? 2.0 : lv === 2 ? 1.6 : 1.0);
      if (workerPower > 0) rate *= 1 + getTileSpecialtyBonus(state, tile, { workers }).manureRate; // 社员特长：饲养员/积肥能手
      tile.manureProgress = (tile.manureProgress || 0) + rate;
      if (tile.manureProgress >= 100) {
        tile.manureProgress -= 100;
        state.manure += 1;
        state.lastToast = '集体畜圈沤肥成熟：农家肥 +1 份！';
        pushFeedback(state, { type: 'manure', tileId: tile.id, text: '+1份 农家肥', tone: 'fert' });
      }
      continue;
    }

    // 3c. 微型自留地：补充口粮与士气
    if (tile.kind === 'self_plot' && tile.fog === 'unlocked') {
      if (state.selfPlotPausedTerms > 0 || workerPower <= 0) continue;
      tile.harvestProgress = (tile.harvestProgress || 0) + 2.6 * workerPower;
      if (tile.harvestProgress >= 100) {
        tile.harvestProgress -= 100;
        state.grain = Math.min(state.grainCap, state.grain + 58);
        state.morale = Math.min(100, state.morale + 2);
        state.lastToast = '微型自留地喜收杂粮鲜菜：口粮 +58 斤，士气 +2！';
      }
      continue;
    }

    // 3d. 已落成赤脚农技站：驻守社员产出科研工分
    if (tile.kind === 'research' && tile.fog === 'unlocked') {
      if (workerPower > 0) {
        let hasTechWorker = false;
        for (let j = 0; j < workers.length; j++) {
          if (workers[j].tier === 'tech') {
            hasTechWorker = true;
            break;
          }
        }
        const researchPts = workerPower * 0.14 * (hasTechWorker ? 1.4 : 1.0)
          * (1 + getTileSpecialtyBonus(state, tile, { workers }).research); // 社员特长：农技员
        state.workpoints += researchPts;
        state.seasonWorkpoints += researchPts;
      }
      continue;
    }

    // 3e. 已开垦熟田/水田/梯田
    if (tile.kind === 'field' && tile.fog === 'unlocked') {
      const crop = tile.cropId ? CROPS[tile.cropId] : null;
      let evap = baseEvapPerDay * (crop ? crop.waterNeed : 0.7);
      if (tile.irrigated) evap *= 0.4;
      if (tile.soilType === 'terrace') evap *= 0.7;
      if (hasDieselWell) evap *= 0.6;
      evap *= evapBonusMult;
      tile.moisture = Math.max(5, tile.moisture - evap);

      if (tile.irrigated && tile.moisture < 68) {
        tile.moisture = Math.min(72, tile.moisture + 0.65);
      }
      if (hasDieselWell && tile.moisture < 75) {
        tile.moisture = Math.min(78, tile.moisture + 0.55);
      }
      if (workerPower > 0 && tile.moisture < 50) {
        tile.moisture = Math.min(60, tile.moisture + 0.55 * workerPower);
      }

      // 作物生长（含 14m 内农技站长势 +10%、18m 内农机站长势 +12% 邻接光环与节气盛事增益）
      if (crop) {
        const winterPause = winterTermNow && !crop.isWinterHardy;
        if (!winterPause) {
          const basePerDay = 100 / (crop.growthTerms * DAYS_PER_TERM);
          const careBoost = 0.58 + Math.min(0.72, workerPower * 0.30);
          const waterPenalty = tile.moisture < 28 ? 0.6 : 1.0;
          const researchAuraBoost = (tile.synergies && tile.synergies.research) ? 1.10 : 1.0;
          const tractorAuraBoost = (tile.synergies && tile.synergies.tractor) ? 1.12 : 1.0;
          tile.cropProgress = Math.min(
            100,
            tile.cropProgress + basePerDay * careBoost * globalMult * contestBoost * waterPenalty * researchAuraBoost * tractorAuraBoost * festGrowthBoost
          );

          if (tile.cropProgress >= 100) {
            harvestField(state, tile);
          }
        }
      }
    }
  }

  // 3f. P1 加工链日推进（磨坊/榨油坊/竹编社）
  tickProcessingDay(state);

  // 4. 日历推进
  state.dayInTerm += 1;
  if (state.dayInTerm > DAYS_PER_TERM) {
    state.dayInTerm = 1;
    advanceTerm(state, rng);
  }
}
