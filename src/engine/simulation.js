import { DAYS_PER_TERM, getSolarTerm, isWinterTerm } from '../data/solarTerms.js';
import { CROPS, getUnlockedCrops } from '../data/crops.js';
import { STAGE1_TECHS } from '../data/tech.js';
import { STAGE1_EVENTS } from '../data/events.js';
import { BUILDING_CATALOG } from '../data/buildingCatalog.js';
import { GRID_CELL, getTerrainZone } from '../data/terrainMath.js';
import { VILLAGER_ROSTER, cloneAppearance } from '../data/villagerRoster.js';
import {
  isBlueprintUnlocked,
  getPlacedCount,
  validatePlacement,
  recomputeSpatialSynergies
} from './gridSystem.js';
import {
  getTileSpecialtyBonus,
  getTeamSpecialtyBonus,
  compareSpecialtyFit,
  planSpecialistAssignments,
  accrueSpecialtyTerm,
  rollRecruitSpecialty
} from './specialties.js';
import {
  recordOrderHarvest,
  onOrdersTermAdvance,
  getReputationBonuses,
  deliverOrder,
  getOrderProgress
} from './orders.js';
import { WORKSHOP_KINDS } from '../data/processing.js';
import {
  tickProcessingDay,
  getBasketHarvestBonus,
  consumeBasketOnHarvest
} from './processing.js';
import {
  runAutomationOnTermAdvance,
  getKeeperSpoilGuardBonus,
  getAutomationSummary
} from './automation.js';
import {
  onVillageScoreTermAdvance,
  CANTEEN_AURA_RADIUS,
  CANTEEN_DORM_REST_BONUS,
  getCanalPaddyYieldBonus,
  getVillageMigrationBonus
} from './villageScore.js';
import {
  recordLegacyHarvest,
  getLegacyBonuses
} from './legacy.js';
import {
  onAlmanacTermAdvance,
  getFestivalBonuses,
  getAlmanacSummary
} from './solarFestivals.js';
import {
  maybeTriggerVillagerStory,
  getStoryMigrationBonus
} from './villagerStories.js';

export function getStamp(state) {
  const term = getSolarTerm(state.termIndex);
  return `${state.year}年 · ${term.name}`;
}

export function addChronicle(state, title, text) {
  state.chronicle.unshift({
    stamp: getStamp(state),
    title,
    text
  });
  if (state.chronicle.length > 40) state.chronicle.pop();
}

export function pushFeedback(state, { type, tileId, text, tone = 'gold' }) {
  if (!Array.isArray(state.recentFeedback)) state.recentFeedback = [];
  state.feedbackSeq = (state.feedbackSeq || 0) + 1;
  const entry = { id: state.feedbackSeq, type, tileId, text, tone };
  state.recentFeedback.push(entry);
  if (state.recentFeedback.length > 12) {
    state.recentFeedback.splice(0, state.recentFeedback.length - 12);
  }
  return entry;
}

export function getTileWorkers(state, tileId) {
  return state.villagers.filter((v) => v.assignedTileId === tileId && v.sickTerms <= 0);
}

export function getIdleVillagers(state) {
  return state.villagers.filter((v) => !v.assignedTileId && v.sickTerms <= 0);
}

export function getTiredVillagers(state) {
  return state.villagers.filter((v) => v.assignedTileId && v.sickTerms <= 0 && v.stamina < 28);
}

export function restTiredVillagers(state) {
  const tired = getTiredVillagers(state);
  if (tired.length === 0) {
    const msg = '当前没有体力低于 28 的在岗疲劳社员';
    state.lastToast = msg;
    return { ok: false, count: 0, msg };
  }
  tired.forEach((v) => {
    v.assignedTileId = null;
  });
  const msg = `已一键调回 ${tired.length} 名疲劳社员休整恢复体力！`;
  state.lastToast = msg;
  return { ok: true, count: tired.length, msg };
}

// ===== 人口与可升级民房系统 =====

export const POP_GRAIN_PER_TERM = 9;
export const HQ_POP_CAP = 2;
export const RECRUIT_COST_GRAIN = 55;
export const DORM_LEVEL_STATS = {
  1: { cap: 4, restBonus: 0.10, title: '土坯民房' },
  2: { cap: 7, restBonus: 0.18, title: '青砖瓦房院' },
  3: { cap: 12, restBonus: 0.28, title: '二层新村小楼' }
};

export function getDormStats(level = 1) {
  const lv = Math.max(1, Math.min(3, Math.floor(Number(level) || 1)));
  return DORM_LEVEL_STATS[lv];
}

export function getPopulationCap(state) {
  const tiles = (state && state.tiles) || [];
  let cap = 0;
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (t.fog !== 'unlocked') continue;
    if (t.kind === 'hq') {
      cap += HQ_POP_CAP;
    } else if (t.kind === 'dorm') {
      const lv = (state.buildingLevels && state.buildingLevels[t.id]) || t.level || 1;
      cap += getDormStats(lv).cap;
    }
  }
  return cap;
}

const DEFAULT_LEGACY_BONUSES = Object.freeze({
  yieldMult: 1,
  evapMult: 1,
  restBonus: 0,
  buildCostMult: 1
});

function getFastLegacyBonuses(state) {
  const perks = state && state.legacy && state.legacy.perks;
  if (!perks || typeof perks !== 'object') return DEFAULT_LEGACY_BONUSES;
  for (const k in perks) {
    if (perks[k] > 0) return getLegacyBonuses(state);
  }
  return DEFAULT_LEGACY_BONUSES;
}

export function getDormRestBonus(state) {
  const tiles = (state && state.tiles) || [];
  let bonus = 0;
  const dorms = [];
  const canteens = [];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (!t || t.fog !== 'unlocked') continue;
    if (t.kind === 'dorm') {
      const lv = (state.buildingLevels && state.buildingLevels[t.id]) || t.level || 1;
      bonus += getDormStats(lv).restBonus;
      dorms.push(t);
    } else if (t.kind === 'canteen') {
      canteens.push(t);
    }
  }
  let canteenBonus = 0;
  if (dorms.length > 0 && canteens.length > 0) {
    const r2 = CANTEEN_AURA_RADIUS * CANTEEN_AURA_RADIUS;
    let covered = 0;
    for (let i = 0; i < dorms.length; i++) {
      const d = dorms[i];
      const dx = typeof d.worldX === 'number' ? d.worldX : 0;
      const dz = typeof d.worldZ === 'number' ? d.worldZ : 0;
      for (let j = 0; j < canteens.length; j++) {
        const c = canteens[j];
        const cx = typeof c.worldX === 'number' ? c.worldX : 0;
        const cz = typeof c.worldZ === 'number' ? c.worldZ : 0;
        const ddx = dx - cx;
        const ddz = dz - cz;
        if (ddx * ddx + ddz * ddz <= r2) {
          covered += 1;
          break;
        }
      }
    }
    canteenBonus = +(CANTEEN_DORM_REST_BONUS * (covered / dorms.length)).toFixed(4);
  }
  const legacyRest = getFastLegacyBonuses(state).restBonus || 0;
  return Math.min(1.5, +(bonus + canteenBonus + legacyRest).toFixed(4));
}

export function getGrainForecast(state) {
  const pop = Math.max(1, (state.villagers && state.villagers.length) || 0);
  const contestMult = state.contest && state.contest.active ? 1.15 : 1.0;
  const quotaMult = state.quotaMultiplier || 1.0;
  const burnPerTerm = Math.round(pop * POP_GRAIN_PER_TERM * contestMult * quotaMult);
  const runwayTerms = +(state.grain / Math.max(1, burnPerTerm)).toFixed(1);
  return { burnPerTerm, runwayTerms };
}

export function getPopulationSummary(state) {
  const villagers = (state && state.villagers) || [];
  const count = villagers.length;
  const cap = getPopulationCap(state);
  const vacant = Math.max(0, cap - count);
  const idle = getIdleVillagers(state).length;
  const sick = villagers.filter((v) => v.sickTerms > 0).length;
  const hasDorm = ((state && state.tiles) || []).some((t) => t.kind === 'dorm' && t.fog === 'unlocked');
  const burnPerTerm = getGrainForecast(state).burnPerTerm;
  const lastRecruitTerm = typeof state.lastRecruitTerm === 'number' ? state.lastRecruitTerm : -99;
  const totalTermsElapsed = typeof state.totalTermsElapsed === 'number' ? state.totalTermsElapsed : 0;
  const recruitOnCooldown = lastRecruitTerm >= totalTermsElapsed;
  // 声望档位加成（公社任务板 orders.js）：招募费折扣、自然迁入概率加成
  const repBonus = getReputationBonuses(state);
  const recruitCostGrain = Math.max(1, Math.round(RECRUIT_COST_GRAIN * repBonus.recruitCostMult));
  const canRecruitNow = hasDorm && vacant > 0 && !recruitOnCooldown && state.grain >= recruitCostGrain;

  const migrationGrainThreshold = Math.max(state.grainWarningLine || 300, burnPerTerm * 2);
  const migrationReady =
    hasDorm &&
    vacant > 0 &&
    state.grain >= migrationGrainThreshold &&
    state.morale >= 60;

  let migrationChance = 0;
  if (migrationReady) {
    const villageMigBonus = getVillageMigrationBonus(state) || 0;
    const storyMigBonus = getStoryMigrationBonus(state).bonus || 0;
    migrationChance = Math.min(
      0.85,
      +(
        0.35 +
        (state.morale >= 75 ? 0.20 : 0) +
        (state.morale >= 88 ? 0.15 : 0) +
        (state.grain >= burnPerTerm * 4 ? 0.15 : 0) +
        repBonus.migrationChanceBonus +
        villageMigBonus +
        storyMigBonus
      ).toFixed(4)
    );
  }

  let migrationReason = '';
  if (!hasDorm) {
    migrationReason = '无可用民房';
  } else if (vacant <= 0) {
    migrationReason = '床位已满，建/升民房扩员';
  } else if (state.grain < migrationGrainThreshold) {
    migrationReason = `存粮需 ≥ ${migrationGrainThreshold} 斤`;
  } else if (state.morale < 60) {
    migrationReason = '全队士气需 ≥ 60';
  } else {
    migrationReason = `满足迁入条件（节气概率 ${Math.round(migrationChance * 100)}%）`;
  }

  return {
    count,
    cap,
    vacant,
    idle,
    sick,
    hasDorm,
    burnPerTerm,
    canRecruitNow,
    recruitCostGrain,
    recruitOnCooldown,
    migrationReady,
    migrationChance,
    migrationReason
  };
}

export function createRecruitVillager(state, rng = Math.random) {
  const villagers = state.villagers || [];
  const existingMax = villagers.reduce((maxId, v) => {
    const match = /^v(\d+)$/.exec(v.id || '');
    return match ? Math.max(maxId, Number(match[1])) : maxId;
  }, 0);
  const seq = Math.max(state.nextVillagerSeq || 11, existingMax + 1);
  state.nextVillagerSeq = seq + 1;

  const usedRosterIds = new Set(villagers.map((v) => v.rosterId).filter(Boolean));
  const usedNames = new Set(villagers.map((v) => v.name).filter(Boolean));
  const available = VILLAGER_ROSTER.filter(
    (entry) => !usedRosterIds.has(entry.rosterId) && !usedNames.has(entry.name)
  );

  let chosen;
  let name;
  if (available.length > 0) {
    const idx = Math.max(0, Math.min(available.length - 1, Math.floor(rng() * available.length)));
    chosen = available[idx];
    name = chosen.name;
  } else {
    const fallbackPool = VILLAGER_ROSTER.slice(10);
    chosen = fallbackPool[seq % fallbackPool.length] || VILLAGER_ROSTER[seq % VILLAGER_ROSTER.length];
    name = `${chosen.name}${seq}`;
  }

  return {
    id: `v${seq}`,
    rosterId: chosen.rosterId,
    name,
    gender: chosen.gender,
    ageGroup: chosen.ageGroup,
    role: chosen.role,
    tier: chosen.tier,
    efficiency: chosen.efficiency,
    bio: chosen.bio,
    appearance: cloneAppearance(chosen.appearance),
    stamina: 92,
    assignedTileId: null,
    workpoints: 0,
    sickTerms: 0,
    specialty: rollRecruitSpecialty(state, chosen, seq)
  };
}

export function recruitVillager(state, tileId = null, rng = Math.random) {
  let targetDorm = null;
  if (tileId) {
    const t = state.tiles.find((x) => x.id === tileId);
    if (!t || t.kind !== 'dorm' || t.fog !== 'unlocked') {
      const msg = '需选择已落成的社员民房才能招募社员';
      state.lastToast = msg;
      return { ok: false, msg };
    }
    targetDorm = t;
  } else {
    targetDorm = state.tiles.find((x) => x.kind === 'dorm' && x.fog === 'unlocked') || null;
    if (!targetDorm) {
      const msg = '村内尚无可用社员民房，请先在「营造」中建造民房';
      state.lastToast = msg;
      return { ok: false, msg };
    }
  }

  const summary = getPopulationSummary(state);
  if (summary.vacant <= 0) {
    const msg = '全村床位已满，请先新建或升级社员民房腾出空床位';
    state.lastToast = msg;
    return { ok: false, msg };
  }
  if (summary.recruitOnCooldown) {
    const msg = '本节气已招募过新社员，下个节气再来吧';
    state.lastToast = msg;
    return { ok: false, msg };
  }
  if (state.grain < summary.recruitCostGrain) {
    const msg = `集体口粮不足（招募需 ${summary.recruitCostGrain} 斤）`;
    state.lastToast = msg;
    return { ok: false, msg };
  }

  state.grain -= summary.recruitCostGrain;
  state.lastRecruitTerm = state.totalTermsElapsed;
  const villager = createRecruitVillager(state, rng);
  state.villagers.push(villager);

  const dormLabel = targetDorm.name.replace(/（.*）/, '');
  const msg = `招募成功！新社员「${villager.name}」（${villager.role}）已入住${dormLabel}（人口 ${state.villagers.length}/${summary.cap}）！`;
  state.lastToast = msg;
  addChronicle(
    state,
    `喜迎新社员：${villager.name}`,
    `集体备粮 ${summary.recruitCostGrain} 斤安家落户，「${villager.name}」（${villager.role}，效率 ${villager.efficiency}）正式加入第三小队！`
  );
  pushFeedback(state, { type: 'recruit', tileId: targetDorm.id, text: '+1 新社员', tone: 'gold' });
  return { ok: true, villager, tileId: targetDorm.id, msg };
}

export function isIndoorActionReady(state, kind, tileId) {
  return ((state.indoorCooldowns && state.indoorCooldowns[`${kind}_${tileId || ''}`]) || 0) <= state.totalTermsElapsed;
}

export function hasTech(state, techId) {
  return Array.isArray(state.techs) && state.techs.includes(techId);
}

export function isTileUnlocked(state, tileId) {
  const t = state.tiles.find((x) => x.id === tileId);
  return Boolean(t && t.fog === 'unlocked');
}

export function hasUnlockedKind(state, kind) {
  return state.tiles.some((t) => t.kind === kind && t.fog === 'unlocked');
}

export function getMaxBuildingLevelByKind(state, kind) {
  let maxLv = 0;
  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    if (t.kind === kind && t.fog === 'unlocked') {
      const lv = (state.buildingLevels && state.buildingLevels[t.id]) || t.level || 1;
      if (lv > maxLv) maxLv = lv;
    }
  }
  return maxLv;
}

export function getUnlockedFields(state) {
  return state.tiles.filter((t) => t.kind === 'field' && t.fog === 'unlocked');
}

export function isCanalUnlocked(state) {
  return hasUnlockedKind(state, 'canal');
}

export function getMilestones(state) {
  const fields = getUnlockedFields(state).length;
  const canal = isCanalUnlocked(state);
  const hasHybrid = hasTech(state, 'hybrid_rice');
  const hasTerrace = state.tiles.some((t) => t.soilType === 'terrace' && t.fog === 'unlocked');
  return [
    {
      id: 'reclaim_fields',
      title: '开垦扩田固根基',
      detail: `拥有至少 3 块已落成熟田/水田/梯田（当前 ${fields}/3）`,
      done: fields >= 3
    },
    {
      id: 'open_canal',
      title: '疏通古渠兴水利',
      detail: `疏通古渠水闸引水灌溉（${canal ? '已通水' : '未通水'}）`,
      done: canal
    },
    {
      id: 'hybrid_rice',
      title: '良种革命 · 杂交水稻',
      detail: `研发三系杂交水稻并收获至少 1 季（${hasHybrid ? `已收 ${state.hybridRiceHarvested} 季` : '未研发'}）`,
      done: hasHybrid && state.hybridRiceHarvested >= 1
    },
    {
      id: 'red_flag',
      title: '集体荣光 · 红旗或梯田',
      detail: `获得至少 1 面流动红旗（${state.redFlags}）或建成山地层叠梯田（${hasTerrace ? '已建成' : '未建成'}）`,
      done: state.redFlags >= 1 || hasTerrace
    }
  ];
}

function getMainlineGuideStep(state) {
  const unlockedFields = getUnlockedFields(state);
  const previewField = state.tiles.find((t) => t.kind === 'field' && t.fog === 'preview');
  const fallowField = unlockedFields.find((t) => !t.cropId);
  const hasLivestock = state.tiles.some((t) => t.kind === 'livestock');
  const canalTile = state.tiles.find((t) => t.kind === 'canal');
  const researchTile = state.tiles.find((t) => t.kind === 'research');

  if (unlockedFields.length < 3) {
    if (previewField) {
      return {
        step: 1,
        title: '步骤 1/6 · 派工落成新熟田',
        text: `点选在建的「${previewField.name.replace(/（.*）/, '')}」，指派 2–3 名闲置社员完成开垦施工！`,
        focusTileId: previewField.id
      };
    }
    return {
      step: 1,
      title: '步骤 1/6 · 自由营造扩熟田',
      text: '打开底栏「营造」图鉴，在平坦盆地自由选址开垦第 3 块熟田，再派闲置青壮前往施工！',
      focusTileId: 'A1'
    };
  }
  if (fallowField) {
    return {
      step: 2,
      title: '步骤 2/6 · 绿肥养地保丰收',
      text: `点开休耕中的「${fallowField.name.replace(/（.*）/, '')}」，播下「大豆绿肥」养肥土壤或播下主粮！`,
      focusTileId: fallowField.id
    };
  }
  if (!hasLivestock) {
    return {
      step: 3,
      title: '步骤 3/6 · 选址搭建集体畜圈',
      text: '在底栏「营造」中选址建一座「集体畜圈」（瞬间落成），养牛积肥并让 12m 内农田地力衰减 -20%！',
      focusTileId: 'B1'
    };
  }
  if (canalTile && canalTile.fog !== 'unlocked') {
    return {
      step: 4,
      title: '步骤 4/6 · 疏通古渠抗旱',
      text: '派人疏通「C2 淤塞古渠水闸」，通水后古渠 12m 内农田自动渠灌，并解锁「优质水田」蓝图！',
      focusTileId: canalTile.id
    };
  }
  if (!hasUnlockedKind(state, 'research')) {
    if (researchTile && researchTile.fog === 'preview') {
      return {
        step: 5,
        title: '步骤 5/6 · 完工赤脚农技站',
        text: '派社员完成「赤脚农技站」施工，即可让林秀兰带队攻关矮秆麦与三系杂交水稻！',
        focusTileId: researchTile.id
      };
    }
    return {
      step: 5,
      title: '步骤 5/6 · 营造赤脚农技站',
      text: '已拥有 3 块熟田！打开底栏「营造」选址建造「赤脚农技站」，解锁良种研发并加速周边农田！',
      focusTileId: 'A1'
    };
  }
  if (!state.victoryAchieved) {
    return {
      step: 6,
      title: '步骤 6/6 · 冲击阶段跃迁（1978 大包干）',
      text: '在「农技」攻关三系杂交水稻并收获 1 季，同时赢得流动红旗或修筑北岭梯田，迎接时代转折！',
      focusTileId: researchTile ? researchTile.id : 'A1'
    };
  }
  return {
    step: 7,
    title: '第一阶段已圆满达成',
    text: '红星三小队已昂首迈向 1979 联产承包新时代！你可继续自由营造青禾村或开启新档。',
    focusTileId: 'A1'
  };
}

const GUIDE_WORKSHOP_ORDER = ['bamboo_shop', 'mill', 'oil_press'];

export function getGuideStep(state) {
  const mainStep = getMainlineGuideStep(state);
  if (!state || state.victoryAchieved) return mainStep;

  const tiles = Array.isArray(state.tiles) ? state.tiles : [];
  const unlockedFields = getUnlockedFields(state);
  const previewField = tiles.find((t) => t.kind === 'field' && t.fog === 'preview');
  const fallowField = unlockedFields.find((t) => !t.cropId);
  const inOpeningBeat =
    unlockedFields.length < 3 &&
    Boolean(fallowField) &&
    (state.totalTermsElapsed || 0) < 1 &&
    (state.workpoints || 0) <= 0;
  const buildingFirstField = unlockedFields.length < 3 && Boolean(previewField);

  // 1. 首张公社任务单达标（累计完成 === 0，且已渡过开局首步，不打断在建第 3 块熟田）
  const orderBoard = state.orderBoard;
  if (!inOpeningBeat && !buildingFirstField && orderBoard && Array.isArray(orderBoard.orders)) {
    const completedOrders = typeof orderBoard.completedCount === 'number' ? orderBoard.completedCount : 0;
    if (completedOrders === 0) {
      const deliverableOrders = orderBoard.orders.filter((o) => getOrderProgress(state, o).deliverable).length;
      if (deliverableOrders > 0) {
        return {
          step: mainStep.step,
          contextKind: 'orders',
          title: '公社任务 · 首张任务单已达标',
          text: `已有 ${deliverableOrders} 张公社任务单满足交付条件，点「查看」打开任务板交付，立领工分与公社声望！`,
          focusTileId: mainStep.focusTileId,
          actionDrawer: 'orders',
          actionLabel: '查看',
          highlightBtnId: 'btn-orders'
        };
      }
    }
  }

  // 2. 风物志：待读社员小故事或可领节气农谚/盛事奖励
  const pendingStories = state.stories && Array.isArray(state.stories.pending)
    ? state.stories.pending.length
    : 0;
  const claimableAlmanac = state.almanac && typeof state.almanac === 'object'
    ? getAlmanacSummary(state).totalClaimableCount
    : 0;
  if (pendingStories > 0 || claimableAlmanac > 0) {
    const title = pendingStories > 0 && claimableAlmanac > 0
      ? '风物志 · 故事与节气奖待领'
      : pendingStories > 0
        ? '风物志 · 社员小故事待读'
        : '风物志 · 节气农谚奖励可领';
    const text = pendingStories > 0 && claimableAlmanac > 0
      ? `有 ${pendingStories} 篇社员小故事待读、${claimableAlmanac} 项节气农谚奖励可领，点「前往」打开风物志查收！`
      : pendingStories > 0
        ? `有 ${pendingStories} 篇社员日常小故事待抉择，点「前往」打开风物志倾听乡亲心声并领奖励！`
        : `有 ${claimableAlmanac} 项节气农谚/盛事奖励已达标，点「前往」打开风物志一键领取！`;
    return {
      step: mainStep.step,
      contextKind: 'p2',
      title,
      text,
      focusTileId: mainStep.focusTileId,
      actionDrawer: 'p2',
      actionTab: pendingStories > 0 && claimableAlmanac === 0 ? 'stories' : 'almanac',
      actionLabel: '前往',
      highlightBtnId: 'btn-p2'
    };
  }

  // 3. 工坊村务：尚无任何工坊且具备解锁与建造成本（如竹编社可建），或村委自动化岗位可解锁
  const guideSeen = (state.guideSeen && typeof state.guideSeen === 'object') ? state.guideSeen : null;
  if (!buildingFirstField) {
    if (state.automation && state.automation.roles && !(guideSeen && guideSeen.p1Auto)) {
      const autoSummary = getAutomationSummary(state);
      const unlockableRole = autoSummary.roles.find((r) => r.canUnlock);
      if (unlockableRole) {
        return {
          step: mainStep.step,
          contextKind: 'p1_auto',
          title: `工坊村务 · 可设立「${unlockableRole.name}」`,
          text: `已满足「${unlockableRole.name}」设立条件，点「前往」打开工坊村务委任骨干开启节气自动化！`,
          focusTileId: mainStep.focusTileId,
          actionDrawer: 'p1',
          actionTab: 'automation',
          actionLabel: '前往',
          highlightBtnId: 'btn-p1'
        };
      }
    }

    const hasWorkshop = tiles.some((t) => t && WORKSHOP_KINDS.includes(t.kind));
    if (!hasWorkshop && !(guideSeen && guideSeen.p1Workshop)) {
      const buildCostMult = getFastLegacyBonuses(state).buildCostMult || 1;
      const buildableWorkshopId = GUIDE_WORKSHOP_ORDER.find((typeId) => {
        const cat = BUILDING_CATALOG[typeId];
        if (!cat || !isBlueprintUnlocked(state, typeId).unlocked) return false;
        const cg = Math.round((cat.costGrain || 0) * buildCostMult);
        const cw = Math.round((cat.costWorkpoints || 0) * buildCostMult);
        return (state.grain || 0) >= cg && (state.workpoints || 0) >= cw;
      });
      if (buildableWorkshopId) {
        const cat = BUILDING_CATALOG[buildableWorkshopId];
        return {
          step: mainStep.step,
          contextKind: 'p1_workshop',
          title: `工坊村务 · 可建「${cat.name}」`,
          text: `资源已够建造「${cat.name}」开展副业深加工，点「前往」先看工坊配方与村务收益闭环！`,
          focusTileId: mainStep.focusTileId,
          actionDrawer: 'p1',
          actionTab: 'processing',
          actionLabel: '前往',
          highlightBtnId: 'btn-p1'
        };
      }
    }
  }

  return mainStep;
}

// ===== 自由营造：放置建筑 / 免费搬迁 / 拆除 / 道路铺设与铲除 =====

function makePlacedDisplayName(state, typeId, item) {
  if (typeId === 'field') {
    const num = state.tiles.filter((t) => t.kind === 'field').length + 1;
    return `熟田${num}号`;
  }
  if (typeId === 'paddy_field') {
    const num = state.tiles.filter((t) => t.type === 'paddy_field').length + 1;
    return `优质水田${num}号`;
  }
  if (typeId === 'terrace') {
    const num = state.tiles.filter((t) => t.type === 'terrace').length + 1;
    return `北岭梯田${num}号`;
  }
  if (typeId === 'granary') {
    const num = state.tiles.filter((t) => t.kind === 'granary').length;
    return num >= 1 ? `分粮仓${num}号` : '集体粮仓';
  }
  return item.name;
}

function clearOverlappedRoads(state, gx, gz, fw, fd) {
  if (!Array.isArray(state.roads) || state.roads.length === 0) return;
  state.roads = state.roads.filter(
    (r) => !(r.gx >= gx && r.gx < gx + fw && r.gz >= gz && r.gz < gz + fd)
  );
}

export function placeBuilding(state, typeId, gx, gz, rotStep = 0) {
  const item = BUILDING_CATALOG[typeId];
  if (!item) return { ok: false, tile: null, msg: '未知建筑蓝图' };

  const unlock = isBlueprintUnlocked(state, typeId);
  if (!unlock.unlocked) {
    state.lastToast = unlock.reason;
    return { ok: false, tile: null, msg: unlock.reason };
  }

  const placed = getPlacedCount(state, typeId);
  if (placed >= item.maxCount) {
    const msg = `「${item.name}」已达建造上限（${item.maxCount}）`;
    state.lastToast = msg;
    return { ok: false, tile: null, msg };
  }

  const buildCostMult = getLegacyBonuses(state).buildCostMult || 1;
  const costGrain = Math.round((item.costGrain || 0) * buildCostMult);
  const costWp = Math.round((item.costWorkpoints || 0) * buildCostMult);
  if (state.grain < costGrain) {
    const msg = `集体口粮不足（需要 ${costGrain} 斤）`;
    state.lastToast = msg;
    return { ok: false, tile: null, msg };
  }
  if (state.workpoints < costWp) {
    const msg = `累计集体工分不足（需要 ${costWp} 分）`;
    state.lastToast = msg;
    return { ok: false, tile: null, msg };
  }

  const v = validatePlacement(state, typeId, gx, gz, rotStep);
  if (!v.ok) {
    state.lastToast = v.reason;
    return { ok: false, tile: null, msg: v.reason };
  }

  state.grain -= costGrain;
  state.workpoints -= costWp;

  // 1x1 道路铺设（直接写入 state.roads）
  if (item.isRoad) {
    if (!Array.isArray(state.roads)) state.roads = [];
    const existingIdx = state.roads.findIndex((r) => r.gx === gx && r.gz === gz);
    if (existingIdx >= 0) {
      state.roads.splice(existingIdx, 1);
    }
    const road = {
      gx,
      gz,
      kind: item.roadKind,
      worldX: (gx + 0.5) * GRID_CELL,
      worldZ: (gz + 0.5) * GRID_CELL
    };
    state.roads.push(road);
    const msg = `已铺设「${item.name}」`;
    state.lastToast = msg;
    return { ok: true, tile: null, road, msg };
  }

  // 清理建筑基底覆盖的旧道路
  clearOverlappedRoads(state, gx, gz, v.world.fw, v.world.fd);

  state.nextEntitySeq = (state.nextEntitySeq || 10) + 1;
  const id = `${typeId.slice(0, 2).toUpperCase()}${state.nextEntitySeq}`;
  const normRot = ((rotStep % 4) + 4) % 4;
  const isConstruct = item.buildMode === 'construct';
  const finalName = makePlacedDisplayName(state, typeId, item);

  const tile = {
    id,
    type: typeId,
    kind: item.kind,
    name: isConstruct ? `${finalName}（施工中）` : finalName,
    fog: isConstruct ? 'preview' : 'unlocked',
    gx,
    gz,
    w: item.w,
    d: item.d,
    rotStep: normRot,
    worldX: v.world.x,
    worldZ: v.world.z,
    rotY: v.world.rotY,
    r: v.world.r,
    labelY: item.labelY || 3.4,
    enterable: Boolean(item.enterable),
    movable: item.movable !== false,
    demolishable: item.demolishable !== false,
    maxWorkers: item.maxWorkers || 0,
    level: 1,
    costGrainPaid: costGrain,
    costWorkpointsPaid: costWp,
    diaryNote: item.desc
  };

  if (item.kind === 'field') {
    const zone = getTerrainZone(v.world.x, v.world.z);
    tile.soilType = item.soilType || (zone === 'wetland' ? 'paddy' : 'loam');
    tile.fertility = tile.soilType === 'terrace' ? 82 : tile.soilType === 'paddy' ? 84 : 80;
    tile.moisture = tile.soilType === 'paddy' ? 76 : 62;
    tile.irrigated = false;
    tile.cropId = null;
    tile.cropProgress = 0;
    tile.sownIdeal = false;
    tile.synergies = { granary: false, livestock: false, research: false, threshing: false };
  } else if (item.kind === 'livestock') {
    tile.oxHealth = 90;
    tile.pigCount = 2;
    tile.manureProgress = 25;
  } else if (item.kind === 'self_plot') {
    tile.fertility = 80;
    tile.moisture = 65;
    tile.harvestProgress = 20;
  }

  if (isConstruct) {
    tile.projectName = `修建${finalName}`;
    tile.projectRequired = item.workRequired || 100;
    tile.projectProgress = 0;
    tile.projectGrainCost = 0; // 口粮已在选址动工时一次性扣除
    tile.unlockTargetName = finalName;
  }

  state.tiles.push(tile);

  if (!state.buildingLevels) state.buildingLevels = {};
  if (BUILDING_UPGRADES[item.kind]) {
    state.buildingLevels[id] = 1;
  }

  if (item.kind === 'granary' && !isConstruct) {
    state.grainCap += 1500;
  }

  recomputeSpatialSynergies(state);
  state.selectedTileId = id;

  const msg = isConstruct
    ? `已选址开工「${finalName}」，快派社员前往施工落成！`
    : `营造落成！「${finalName}」已投入使用！`;
  state.lastToast = msg;
  pushFeedback(state, {
    type: isConstruct ? 'build_start' : 'build',
    tileId: id,
    text: isConstruct ? '开工!' : '落成!',
    tone: 'gold'
  });
  addChronicle(state, isConstruct ? `规划开工：${finalName}` : `新建落成：${finalName}`, item.desc);
  checkVictory(state);

  return { ok: true, tile, msg };
}

export function moveBuilding(state, tileId, gx, gz, rotStep = 0) {
  const tile = state.tiles.find((t) => t.id === tileId);
  if (!tile) return { ok: false, tile: null, msg: '未找到该建筑' };
  if (tile.movable === false) {
    const msg = '该核心地标不可搬迁';
    state.lastToast = msg;
    return { ok: false, tile: null, msg };
  }

  const typeId = tile.type || tile.kind;
  const v = validatePlacement(state, typeId, gx, gz, rotStep, tileId);
  if (!v.ok) {
    state.lastToast = v.reason;
    return { ok: false, tile: null, msg: v.reason };
  }

  const normRot = ((rotStep % 4) + 4) % 4;
  tile.gx = gx;
  tile.gz = gz;
  tile.rotStep = normRot;
  tile.worldX = v.world.x;
  tile.worldZ = v.world.z;
  tile.rotY = v.world.rotY;
  tile.r = v.world.r;

  clearOverlappedRoads(state, gx, gz, v.world.fw, v.world.fd);
  recomputeSpatialSynergies(state);

  const msg = `已将「${tile.name.replace(/（.*）/, '')}」免费搬迁至新址！`;
  state.lastToast = msg;
  pushFeedback(state, { type: 'move', tileId: tile.id, text: '已搬迁', tone: 'gold' });
  return { ok: true, tile, msg };
}

export function demolishBuilding(state, tileId) {
  const idx = state.tiles.findIndex((t) => t.id === tileId);
  if (idx < 0) return { ok: false, msg: '未找到该建筑' };
  const tile = state.tiles[idx];

  if (tile.demolishable === false) {
    const msg = '该核心地标不可拆除';
    state.lastToast = msg;
    return { ok: false, msg };
  }
  if (tile.kind === 'hq' && state.tiles.filter((t) => t.kind === 'hq').length <= 1) {
    const msg = '不可拆除最后一座村口大队部';
    state.lastToast = msg;
    return { ok: false, msg };
  }
  if (tile.kind === 'granary' && state.tiles.filter((t) => t.kind === 'granary').length <= 1) {
    const msg = '不可拆除最后一座集体粮仓';
    state.lastToast = msg;
    return { ok: false, msg };
  }
  if (tile.kind === 'dorm' && tile.fog === 'unlocked') {
    const lv = (state.buildingLevels && state.buildingLevels[tileId]) || tile.level || 1;
    const capAfter = getPopulationCap(state) - getDormStats(lv).cap;
    if (capAfter < state.villagers.length) {
      const msg = '该民房仍有社员居住，请先新建或升级其他民房腾出床位后再拆除';
      state.lastToast = msg;
      return { ok: false, msg };
    }
  }

  // 释放驻守社员
  state.villagers.forEach((v) => {
    if (v.assignedTileId === tileId) v.assignedTileId = null;
  });

  // 若正在对该建筑开展劳动竞赛则提前收旗
  if (state.contest && state.contest.active && state.contest.targetTileId === tileId) {
    state.contest.active = false;
    state.contest.targetTileId = null;
    state.contest.remainingTerms = 0;
  }

  // 返还 50% 建造成本
  const cat = BUILDING_CATALOG[tile.type || tile.kind];
  const paidGrain = typeof tile.costGrainPaid === 'number' ? tile.costGrainPaid : (cat?.costGrain || 0);
  const paidWp = typeof tile.costWorkpointsPaid === 'number' ? tile.costWorkpointsPaid : (cat?.costWorkpoints || 0);
  const refundGrain = Math.round(paidGrain * 0.5);
  const refundWp = Math.round(paidWp * 0.5);

  // 若为额外粮仓则扣减相应储粮上限
  if (tile.kind === 'granary' && tile.fog === 'unlocked') {
    const lv = (state.buildingLevels && state.buildingLevels[tileId]) || tile.level || 1;
    const capLoss = 1500 + (lv >= 2 ? 1600 : 0) + (lv >= 3 ? 2900 : 0);
    state.grainCap = Math.max(2000, state.grainCap - capLoss);
  }

  state.grain = Math.min(state.grainCap, state.grain + refundGrain);
  state.workpoints += refundWp;

  state.tiles.splice(idx, 1);
  if (state.buildingLevels && tileId in state.buildingLevels) {
    delete state.buildingLevels[tileId];
  }
  if (state.selectedTileId === tileId) {
    state.selectedTileId = null;
  }

  recomputeSpatialSynergies(state);

  const msg = `已拆除「${tile.name.replace(/（.*）/, '')}」（返还口粮 ${refundGrain} 斤、工分 ${refundWp} 分）`;
  state.lastToast = msg;
  return { ok: true, refundGrain, refundWp, msg };
}

export function removeRoadAt(state, gx, gz) {
  if (!Array.isArray(state.roads)) {
    return { ok: false, msg: '此处没有道路' };
  }
  const idx = state.roads.findIndex((r) => r.gx === gx && r.gz === gz);
  if (idx < 0) {
    return { ok: false, msg: '此处没有道路' };
  }
  state.roads.splice(idx, 1);
  const msg = '已铲除该格道路';
  state.lastToast = msg;
  return { ok: true, msg };
}

// ===== 社员派工、耕种与劳动竞赛 =====

export function assignVillager(state, villagerId, tileId) {
  const v = state.villagers.find((x) => x.id === villagerId);
  const tile = state.tiles.find((t) => t.id === tileId);
  if (!v || !tile) return { ok: false, msg: '无效的社员或地块' };
  if (v.sickTerms > 0) return { ok: false, msg: `${v.name} 正在休养，暂不可派工` };
  if (tile.fog === 'shrouded') return { ok: false, msg: '该区域仍被浓雾遮蔽，尚未显露轮廓' };
  if (tile.maxWorkers <= 0) return { ok: false, msg: '该地标无需派驻社员' };

  const current = getTileWorkers(state, tileId);
  if (v.assignedTileId === tileId) return { ok: true, msg: '已在当前岗位' };
  if (current.length >= tile.maxWorkers) {
    return { ok: false, msg: `${tile.name} 人手已满（最多 ${tile.maxWorkers} 人）` };
  }
  v.assignedTileId = tileId;
  state.lastToast = `已指派 ${v.name} 前往「${tile.name}」作业。`;
  return { ok: true, msg: state.lastToast };
}

export function unassignVillager(state, villagerId) {
  const v = state.villagers.find((x) => x.id === villagerId);
  if (!v) return { ok: false, msg: '未找到该社员' };
  v.assignedTileId = null;
  state.lastToast = `${v.name} 已调回休整，正在恢复体力。`;
  return { ok: true, msg: state.lastToast };
}

export function quickAssignToTile(state, tileId) {
  const tile = state.tiles.find((t) => t.id === tileId);
  if (!tile || tile.fog === 'shrouded' || tile.maxWorkers <= 0) {
    return { ok: false, msg: '当前地块无法派工' };
  }
  const current = getTileWorkers(state, tileId);
  if (current.length >= tile.maxWorkers) {
    return { ok: false, msg: '该地块劳力槽位已满' };
  }
  const idle = getIdleVillagers(state);
  if (idle.length === 0) {
    return { ok: false, msg: '当前无闲置社员，请先从其他地块调人或让疲劳社员休整' };
  }
  const sortPool = (pool) => [...pool].sort((a, b) => {
    const specFit = compareSpecialtyFit(state, tile, a, b); // 社员特长：对口者优先
    if (specFit !== 0) return specFit;
    if (tile.kind === 'research') {
      if (a.tier === 'tech') return -1;
      if (b.tier === 'tech') return 1;
    }
    if (tile.kind === 'livestock') {
      if (a.tier === 'elder') return -1;
      if (b.tier === 'elder') return 1;
    }
    return (b.stamina * b.efficiency) - (a.stamina * a.efficiency);
  });
  const healthy = sortPool(idle.filter((v) => v.stamina >= 30));
  const fatigued = sortPool(idle.filter((v) => v.stamina < 30));
  const chosen = healthy.length > 0 ? healthy[0] : fatigued[0];
  const res = assignVillager(state, chosen.id, tileId);
  if (res.ok && healthy.length === 0) {
    state.lastToast = `提示：仅剩疲劳社员，已勉强指派 ${chosen.name}（体力 ${Math.round(chosen.stamina)}）前往「${tile.name}」，请注意安排休整！`;
    res.msg = state.lastToast;
  }
  return res;
}

export function quickUnassignFromTile(state, tileId) {
  const workers = getTileWorkers(state, tileId).sort((a, b) => a.stamina - b.stamina);
  if (workers.length === 0) return { ok: false, msg: '当前地块没有驻守社员' };
  return unassignVillager(state, workers[0].id);
}

export function fillTileWorkers(state, tileId) {
  const tile = state.tiles.find((t) => t.id === tileId);
  if (!tile || tile.fog === 'shrouded' || tile.maxWorkers <= 0) {
    return { ok: false, assigned: 0, msg: '当前地块无法派工' };
  }
  let assigned = 0;
  while (getTileWorkers(state, tileId).length < tile.maxWorkers && getIdleVillagers(state).length > 0) {
    const res = quickAssignToTile(state, tileId);
    if (!res.ok) break;
    assigned += 1;
  }
  if (assigned === 0) {
    const cur = getTileWorkers(state, tileId).length;
    state.lastToast = cur >= tile.maxWorkers ? '该地块劳力已满员' : '暂无闲置社员可增派';
    return { ok: false, assigned: 0, msg: state.lastToast };
  }
  state.lastToast = `已为「${tile.name.replace(/（.*）/, '')}」一键增派 ${assigned} 名社员！`;
  return { ok: true, assigned, msg: state.lastToast };
}

export function autoAssignIdleVillagers(state) {
  const idleStart = getIdleVillagers(state).length;
  if (idleStart === 0) {
    state.lastToast = '当前全员均已上岗或休整，无闲置社员';
    return { ok: false, assigned: 0, msg: state.lastToast };
  }

  const eligible = state.tiles.filter((t) => t.fog !== 'shrouded' && t.maxWorkers > 0);
  let assigned = 0;
  // 社员特长：先把闲置的对口专长社员派往对口地块
  for (const p of planSpecialistAssignments(state, eligible, getIdleVillagers(state))) {
    if (assignVillager(state, p.villagerId, p.tileId).ok) assigned += 1;
  }
  const priorityOrder = [
    ...eligible.filter((t) => t.fog === 'unlocked' && t.kind === 'field'),
    ...eligible.filter((t) => t.fog === 'preview'),
    ...eligible.filter((t) => t.fog === 'unlocked' && (t.kind === 'livestock' || t.kind === 'research' || t.kind === 'self_plot'))
  ];

  for (const tile of priorityOrder) {
    if (getIdleVillagers(state).length === 0) break;
    if (getTileWorkers(state, tile.id).length === 0) {
      if (quickAssignToTile(state, tile.id).ok) assigned += 1;
    }
  }

  const fillOrder = [
    ...eligible.filter((t) => t.fog === 'preview'),
    ...eligible.filter((t) => t.fog === 'unlocked' && t.kind === 'field'),
    ...eligible.filter((t) => t.fog === 'unlocked' && t.kind !== 'field')
  ];
  for (const tile of fillOrder) {
    while (getTileWorkers(state, tile.id).length < tile.maxWorkers && getIdleVillagers(state).length > 0) {
      if (quickAssignToTile(state, tile.id).ok) assigned += 1;
      else break;
    }
  }

  if (assigned === 0) {
    state.lastToast = '所有可派工地块均已满员';
    return { ok: false, assigned: 0, msg: state.lastToast };
  }
  state.lastToast = `智能派工完成：已将 ${assigned} 名闲置社员分配至农田与在建工程！`;
  return { ok: true, assigned, msg: state.lastToast };
}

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

export function researchTech(state, techId) {
  const tech = STAGE1_TECHS.find((t) => t.id === techId);
  if (!tech) return { ok: false, msg: '未知农技项目' };
  if (hasTech(state, techId)) return { ok: false, msg: '已掌握该项农技' };
  if (tech.requiresTech && !hasTech(state, tech.requiresTech)) {
    return { ok: false, msg: '需先完成前置良种或农具研发' };
  }
  if (tech.requiresKind && !hasUnlockedKind(state, tech.requiresKind)) {
    const label = tech.requiresLabel || tech.requiresKind;
    return { ok: false, msg: `需先在「营造」中建成「${label}」` };
  }
  if (tech.requiresTile) {
    const reqTile = state.tiles.find((t) => t.id === tech.requiresTile);
    if (!reqTile || reqTile.fog !== 'unlocked') {
      return { ok: false, msg: `需先修缮/解锁地图上的「${reqTile ? reqTile.name : tech.requiresTile}」` };
    }
  }
  if (state.grain < tech.costGrain) {
    return { ok: false, msg: `集体口粮不足（需要 ${tech.costGrain} 斤）` };
  }
  if (state.workpoints < tech.costWorkpoints) {
    return { ok: false, msg: `累计集体工分不足（需要 ${tech.costWorkpoints} 分）` };
  }

  state.grain -= tech.costGrain;
  state.workpoints -= tech.costWorkpoints;
  state.techs.push(techId);

  if (techId === 'granary_expand') {
    state.grainCap += 1500;
  }
  if (techId === 'diesel_well') {
    recomputeSpatialSynergies(state);
  }

  addChronicle(state, `土法农技突破：${tech.name}`, tech.effectText);
  state.lastToast = `研发成功：${tech.name}！`;
  return { ok: true, msg: state.lastToast };
}

// 核心建筑按 kind 配置 Lv.1 → Lv.2 → Lv.3 形态蜕变与增益（支持任意动态 ID）
export const BUILDING_UPGRADES = {
  hq: [
    null,
    { name: '二层村委小楼 + 供销代销点', costGrain: 200, costWorkpoints: 200, desc: '升级为二层青砖村委楼与供销门市：全队效率 +12%，声望 +10！' },
    { name: '乡村振兴数字与直播中心', costGrain: 360, costWorkpoints: 380, desc: '蜕变为现代新中式数字展厅：全队效率再 +18%，士气与声望大幅提升！' }
  ],
  granary: [
    null,
    { name: '青砖防潮大粮库', costGrain: 180, costWorkpoints: 180, desc: '土坯筒仓升级为青砖天窗大粮库：储粮容量再 +1,600 斤！' },
    { name: '波纹钢板立筒仓群与冷链月台', costGrain: 340, costWorkpoints: 360, desc: '升级为现代金属钢板筒仓群：储粮容量再 +2,900 斤！' }
  ],
  livestock: [
    null,
    { name: '红砖养殖场 + 户用沼气池', costGrain: 180, costWorkpoints: 180, desc: '新增绿色圆形沼气池穹顶：积肥速度 +60%，立即赠农家肥 +2！' },
    { name: '现代生态循环种养牧场', costGrain: 340, costWorkpoints: 360, desc: '升级为双沼气罐恒温生态牧场：积肥翻倍，全队熟田地力 +10！' }
  ],
  research: [
    null,
    { name: '青砖钢架玻璃农业科技屋', costGrain: 220, costWorkpoints: 240, desc: '竹木拱棚升级为钢架玻璃温室与气象百叶箱：全队作物单产 +12%！' },
    { name: '物联网数字农业中枢（配无人机坪）', costGrain: 400, costWorkpoints: 460, desc: '蜕变为光伏智慧温室与屋顶无人机起降中枢：全队单产 +25%，全局抗旱保墒！' }
  ],
  dorm: [
    null,
    { name: '青砖瓦房院', costGrain: 110, costWorkpoints: 95, desc: '土坯民房升级为青砖黛瓦合院：床位增至 7 人（+3），休整体力恢复提升至 +18%，士气 +2！' },
    { name: '二层新村小楼', costGrain: 220, costWorkpoints: 200, desc: '蜕变为敞亮二层新村小楼：床位增至 12 人（+5），休整体力恢复提升至 +28%，士气 +4！' }
  ]
};

export function getNextBuildingUpgrade(state, tileId) {
  const tile = state.tiles.find((t) => t.id === tileId);
  if (!tile) return null;
  const list = BUILDING_UPGRADES[tile.kind];
  if (!list) return null;
  const lv = (state.buildingLevels && state.buildingLevels[tileId]) || tile.level || 1;
  return list[lv] ? { nextLevel: lv + 1, ...list[lv] } : null;
}

export function upgradeBuilding(state, tileId) {
  const tile = state.tiles.find((t) => t.id === tileId);
  const info = getNextBuildingUpgrade(state, tileId);
  if (!tile || !info) return { ok: false, msg: '该建筑已达当前最高形态' };
  if (tile.fog !== 'unlocked') return { ok: false, msg: '请先修缮解锁该建筑后再升级' };
  const buildCostMult = getLegacyBonuses(state).buildCostMult || 1;
  const costGrain = Math.round(info.costGrain * buildCostMult);
  const costWp = Math.round(info.costWorkpoints * buildCostMult);
  if (state.grain < costGrain) return { ok: false, msg: `集体口粮不足（需 ${costGrain} 斤）` };
  if (state.workpoints < costWp) return { ok: false, msg: `累计工分不足（需 ${costWp} 分）` };

  state.grain -= costGrain;
  state.workpoints -= costWp;
  if (!state.buildingLevels) state.buildingLevels = {};
  state.buildingLevels[tileId] = info.nextLevel;
  tile.level = info.nextLevel;
  tile.name = `${info.name}（Lv.${info.nextLevel}）`;

  if (tile.kind === 'hq') {
    state.reputation = Math.min(100, state.reputation + 12);
    state.morale = Math.min(100, state.morale + 10);
  } else if (tile.kind === 'granary') {
    state.grainCap += info.nextLevel === 2 ? 1600 : 2900;
  } else if (tile.kind === 'livestock') {
    state.manure += 2;
    if (info.nextLevel === 3) {
      state.tiles.forEach((t) => {
        if (t.kind === 'field' && t.fog === 'unlocked') t.fertility = Math.min(100, t.fertility + 10);
      });
    }
  } else if (tile.kind === 'research' && info.nextLevel === 3) {
    recomputeSpatialSynergies(state);
  } else if (tile.kind === 'dorm') {
    state.morale = Math.min(100, state.morale + (info.nextLevel === 3 ? 4 : 2));
  }

  addChronicle(state, `建筑形态蜕变：${info.name}`, info.desc);
  state.lastToast = `升级落成！${tile.id} 3D 形态已蜕变为 Lv.${info.nextLevel}「${info.name}」！`;
  pushFeedback(state, { type: 'upgrade', tileId, text: `蜕变 Lv.${info.nextLevel}!`, tone: 'gold' });
  return { ok: true, msg: state.lastToast };
}

export function performIndoorAction(state, kind, tileId) {
  if (!state.indoorCooldowns) state.indoorCooldowns = {};
  const cdKey = `${kind}_${tileId || ''}`;
  if (!isIndoorActionReady(state, kind, tileId)) {
    state.lastToast = '本节气已照料过该室内设施，下个节气再来吧！';
    return { ok: false, msg: state.lastToast };
  }
  state.indoorCooldowns[cdKey] = state.totalTermsElapsed + 1;

  const targetTile = state.tiles.find((t) => t.id === tileId);

  if (kind === 'indoor_feed_ox') {
    const livestock = (targetTile && targetTile.kind === 'livestock')
      ? targetTile
      : state.tiles.find((t) => t.kind === 'livestock');
    if (livestock) livestock.oxHealth = 100;
    state.workpoints += 25;
    state.seasonWorkpoints += 25;
    state.morale = Math.min(100, state.morale + 3);
    state.lastToast = '亲手给老黄牛添足干草：健康 100%，全队工分 +25！';
    return { ok: true, msg: state.lastToast };
  }
  if (kind === 'indoor_manure') {
    state.manure += 1;
    state.workpoints += 15;
    state.seasonWorkpoints += 15;
    state.lastToast = '清理猪栏积攒优质农家肥：农家肥 +1 份，工分 +15！';
    return { ok: true, msg: state.lastToast };
  }
  if (kind === 'indoor_bonus') {
    state.workpoints += 25;
    state.seasonWorkpoints += 25;
    state.reputation = Math.min(100, state.reputation + 2);
    const isGranary = (targetTile && targetTile.kind === 'granary') || tileId === 'A2';
    state.lastToast = isGranary
      ? '完成粮仓翻晒防潮巡检：工分 +25，声望 +2！'
      : '巡检育秧苗床记录长势：工分 +25，良种研发更近一步！';
    return { ok: true, msg: state.lastToast };
  }
  return { ok: false, msg: '未知室内动作' };
}

export function resolveEventChoice(state, choiceId) {
  if (!state.activeModal) return { ok: false, msg: '当前没有待处理的弹框' };

  if (state.activeModal.kind === 'event') {
    const ev = STAGE1_EVENTS[state.activeModal.payload.eventId];
    const choice = ev && ev.choices.find((c) => c.id === choiceId);
    if (!choice) return { ok: false, msg: '无效选项' };
    const resultText = choice.apply(state);
    addChronicle(state, `${ev.title}（${choice.id}）`, resultText);
    state.lastToast = resultText;
    state.activeModal = null;
    checkVictory(state);
    return { ok: true, msg: resultText };
  }

  if (state.activeModal.kind === 'victory') {
    state.freePlayAfterVictory = true;
  }
  state.activeModal = null;
  return { ok: true, msg: '已确认' };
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
    const resist = (crop.droughtResist || 0) + (tile.soilType === 'terrace' ? 0.25 : 0);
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
    crop.baseYield * fFertility * fMoisture * fTiming * fPaddy * fMorale * fTechHouse * fGranary * fSpecialty
      * fCanalPaddy * fBasket * legacyYieldMult * fFestYield
  );
  return { total, tags };
}

export function computeCropYield(state, tile, crop) {
  return computeCropYieldBreakdown(state, tile, crop).total;
}

function checkVictory(state) {
  if (state.victoryAchieved) return;
  const milestones = getMilestones(state);
  if (milestones.every((m) => m.done)) {
    state.victoryAchieved = true;
    state.speed = 0;
    addChronicle(
      state,
      '时代转折：1978–1979 联产承包动员！',
      '红星三小队扩垦良田、修通古渠、育成三系杂交水稻并荣获集体荣光。老队长陈大柱合上泛黄账本，儿子陈建国正准备按下红手印，迈向充满活力的 80 年代单干与自由市！'
    );
    state.activeModal = {
      kind: 'victory',
      payload: {
        yearsSpent: state.year - 1965 + 1,
        grain: Math.floor(state.grain),
        redFlags: state.redFlags,
        hybridRiceHarvested: state.hybridRiceHarvested,
        rescueCount: state.rescueCount
      }
    };
  }
}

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
      const delta = workerPower * 1.65 * globalMult * contestBoost * tractorBonus * specBuild;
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
      const pts = (basePts / DAYS_PER_TERM) * (isContestTarget ? 1.2 : 1.0);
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

    // 3a. 在建工程施工推进
    if (tile.fog === 'preview' && workerPower > 0) {
      const specBuild = 1 + getTileSpecialtyBonus(state, tile, { workers }).build; // 社员特长：施工提速
      const delta = workerPower * 1.65 * globalMult * contestBoost * tractorBonus * specBuild;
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

      // 作物生长（含 14m 内农技站长势 +10% 邻接光环与节气盛事增益）
      if (crop) {
        const winterPause = winterTermNow && !crop.isWinterHardy;
        if (!winterPause) {
          const basePerDay = 100 / (crop.growthTerms * DAYS_PER_TERM);
          const careBoost = 0.58 + Math.min(0.72, workerPower * 0.30);
          const waterPenalty = tile.moisture < 28 ? 0.6 : 1.0;
          const researchAuraBoost = (tile.synergies && tile.synergies.research) ? 1.10 : 1.0;
          tile.cropProgress = Math.min(
            100,
            tile.cropProgress + basePerDay * careBoost * globalMult * contestBoost * waterPenalty * researchAuraBoost * festGrowthBoost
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

function completeTileProject(state, tile) {
  tile.fog = 'unlocked';
  tile.name = tile.unlockTargetName || tile.name.replace(/（施工中）/, '');
  tile.projectProgress = tile.projectRequired;
  tile.grainStalled = false;

  if (tile.kind === 'canal' || tile.kind === 'outpost') {
    tile.maxWorkers = 0;
  }

  recomputeSpatialSynergies(state);

  if (tile.kind === 'canal') {
    state.tiles.forEach((t) => {
      if (t.kind === 'field' && t.fog === 'unlocked' && t.irrigated) {
        t.moisture = Math.min(100, t.moisture + 25);
      }
    });
    tile.diaryNote = '清澈溪水顺着古渠哗哗流入田间！古渠 12m 内农田已获永久渠灌覆盖，且已解锁「优质水田」蓝图。';
    addChronicle(state, '水利工程完工：古渠通水！', '淤塞多年的古渠重焕生机，古渠 12m 内熟田全部通水抗旱，并解锁「优质水田」蓝图！');
  } else if (tile.kind === 'research') {
    tile.diaryNote = '赤脚农技站修葺一新！可进 3D 室内巡检、加成 14m 内农田长势 +10%，并在「农技」研发矮秆麦与杂交水稻。';
    addChronicle(state, '赤脚农技站落成！', '育种试验基地正式运转，快去底栏「农技」带领林秀兰攻关良种革命吧！');
  } else if (tile.kind === 'outpost') {
    tile.diaryNote = '农机驿棚已贯通公社！现在可在「农技」中研发机井与手扶拖拉机。';
    addChronicle(state, '农机驿棚落成！', '打通公社农机联络点，解锁机井排灌与手扶拖拉机研发资格。');
  } else if (tile.soilType === 'terrace') {
    tile.diaryNote = '层叠梯田蜿蜒盘踞北岭，保水固土能力极强，旱涝保收！';
    addChronicle(state, '大兵团胜利：山地层叠梯田建成！', '社员们把北岭陡坡改造成了稳产梯田，水土保持与抗旱能力永久跃升！');
  } else if (tile.soilType === 'paddy') {
    tile.diaryNote = `新落成的「${tile.name}」水土丰润，种植水稻天然增产 +15%！`;
    addChronicle(state, `水田落成：${tile.name}`, '新开垦一块优质水田，极适合种植高产水稻与杂交水稻！');
  } else {
    tile.diaryNote = `新开垦的「${tile.name}」黑土松软、肥力充沛，快选好作物抢抓农时播种！`;
    addChronicle(state, `开荒捷报：${tile.name}落成`, '全队新增一块高肥力熟田！');
  }

  if (state.contest.active && state.contest.targetTileId === tile.id) {
    state.contest.active = false;
    state.contest.targetTileId = null;
    state.contest.remainingTerms = 0;
  }

  if (tile.kind !== 'field') {
    state.villagers.forEach((v) => {
      if (v.assignedTileId === tile.id) v.assignedTileId = null;
    });
  }

  state.reputation = Math.min(100, state.reputation + 5);
  state.lastToast = `工程完工！已落成「${tile.name}」。`;
  pushFeedback(state, { type: 'project', tileId: tile.id, text: '落成!', tone: 'gold' });
  checkVictory(state);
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
  if (usedBasket) consumeBasketOnHarvest(state, 1);

  // 12m 内集体畜圈光环：地力衰减 -20%
  let fertDelta = crop.fertilityDelta;
  if (fertDelta < 0 && tile.synergies && tile.synergies.livestock) {
    fertDelta = Math.round(fertDelta * 0.8);
  }
  tile.fertility = Math.max(15, Math.min(100, tile.fertility + fertDelta));

  // 收获记工分（12m 内晒谷石碾场光环 +15% + 记分员特长 + 节气盛事）
  const baseHarvestWp = Math.max(3, Math.round(yieldAmount * 0.016));
  const hasThreshing = Boolean(tile.synergies && tile.synergies.threshing);
  const scorerBonus = getTeamSpecialtyBonus(state, 'harvestWp').value; // 社员特长：记分员
  const festWpBonus = getFestivalBonuses(state).workpointsBonus || 0;
  const harvestWp = Math.round(
    (hasThreshing ? Math.round(baseHarvestWp * 1.15) : baseHarvestWp) * (1 + scorerBonus + festWpBonus)
  );
  state.workpoints += harvestWp;
  state.seasonWorkpoints += harvestWp;

  pushFeedback(state, { type: 'harvest', tileId: tile.id, text: `+${yieldAmount}斤`, tone: 'grain' });

  if (crop.id === 'hybrid_rice') {
    state.hybridRiceHarvested += 1;
    if (state.hybridRiceHarvested === 1) {
      addChronicle(state, '良种里程碑：三系杂交水稻首获丰收！', `「${tile.name}」单块爆收 ${yieldAmount} 斤东方魔稻，全村老少围在晒谷场欢呼雀跃！`);
    }
  }

  const fertNote = fertDelta > 0
    ? `土壤地力恢复 +${fertDelta}`
    : `地力 ${fertDelta}`;
  let toastMsg = `「${tile.name}」喜收 ${crop.shortName} ${yieldAmount} 斤（${fertNote}，工分 +${harvestWp}）！`;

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
    toastMsg = `「${tile.name}」喜收 ${crop.shortName} ${yieldAmount} 斤，${haltNote}！`;
  }
  state.lastToast = toastMsg;

  checkVictory(state);
  return yieldAmount;
}

function advanceTerm(state, rng) {
  state.totalTermsElapsed += 1;
  state.termIndex += 1;
  if (state.termIndex >= 24) {
    state.termIndex = 0;
    state.year += 1;
    if (state.quotaMultiplier > 1.0 && state.safeHarvestStreak >= 1) {
      state.quotaMultiplier = 1.0;
    }
  }

  const term = getSolarTerm(state.termIndex);

  applySpecialtyTermProgress(state); // 社员特长：对口岗位干满一个节气累积熟练度

  state.villagers.forEach((v) => {
    if (v.sickTerms > 0) v.sickTerms -= 1;
  });

  if (state.selfPlotPausedTerms > 0) {
    state.selfPlotPausedTerms -= 1;
  }

  // 所有已落成集体畜圈的老黄牛健康度随照看情况变化
  state.tiles.forEach((t) => {
    if (t.kind === 'livestock' && t.fog === 'unlocked' && typeof t.oxHealth === 'number') {
      const oxDelta = getTileWorkers(state, t.id).length > 0 ? 4 : -6;
      t.oxHealth = Math.max(30, Math.min(100, t.oxHealth + oxDelta));
    }
  });

  // 公社任务板：到期结算（只扣少量声望）+ 补单（不弹窗）
  onOrdersTermAdvance(state);

  // P1 村委三岗自动化 + 季末村容评比（不弹窗）
  runAutomationOnTermAdvance(state, {
    deliverOrder,
    isOrderDeliverable: (s, o) => getOrderProgress(s, o).deliverable
  });
  onVillageScoreTermAdvance(state);

  // P2 二十四节气农谚点亮与限时盛事 + 社员小故事（均不弹窗，离线安静模式兼容）
  onAlmanacTermAdvance(state);
  maybeTriggerVillagerStory(state, rng);

  if (state.contest.active) {
    state.contest.remainingTerms -= 1;
    if (state.contest.remainingTerms <= 0) {
      state.contest.active = false;
      state.contest.targetTileId = null;
      state.lastToast = '本轮劳动竞赛圆满结束，红旗收起，注意安排社员休整。';
    }
  } else if (state.contest.cooldownTerms > 0) {
    state.contest.cooldownTerms -= 1;
  }

  state.droughtActive = false;
  const roll = rng();
  if (term.season === '冬' && roll < term.rainChance) {
    state.weather = '瑞雪';
    state.tiles.forEach((t) => {
      if (t.kind === 'field' && t.fog === 'unlocked') t.moisture = Math.min(100, t.moisture + 8);
    });
  } else if (roll < term.rainChance) {
    state.weather = '喜雨';
    state.tiles.forEach((t) => {
      if (t.kind === 'field' && t.fog === 'unlocked') t.moisture = Math.min(100, t.moisture + 14);
    });
  } else if ((term.id === 10 || term.id === 11 || term.id === 12) && roll > 0.62) {
    state.weather = '伏旱高温';
    state.droughtActive = true;
  } else {
    state.weather = term.temp;
  }

  if (term.keyNode) {
    state.lastToast = `节气节点【${term.keyNode}】${term.name}：${term.proverb}`;
  }

  if (state.termIndex >= 9 && state.termIndex <= 12 && !hasTech(state, 'granary_expand') && state.grain > 600) {
    const keeperGuard = Math.min(
      0.85,
      getTeamSpecialtyBonus(state, 'spoilGuard').value + (getKeeperSpoilGuardBonus(state) || 0)
    ); // 社员特长 + 保管员自动化防潮减损
    const spoil = Math.round((state.grain - 600) * 0.03 * (1 - keeperGuard));
    if (spoil > 0) {
      state.grain = Math.max(0, state.grain - spoil);
      state.lastToast = `盛夏防潮预警：粮仓未完成防潮扩容，存粮受潮损耗 ${spoil} 斤！`;
    }
  }

  if (state.grain <= 0) {
    state.starveTerms += 1;
    state.morale = Math.max(15, state.morale - 12);
    if (state.starveTerms >= 1) {
      state.starveTerms = 0;
      state.rescueCount += 1;
      state.safeHarvestStreak = 0;
      state.grain = Math.min(state.grainCap, state.grain + 350);
      state.reputation = Math.max(0, state.reputation - 12);
      state.quotaMultiplier = 1.15;
      addChronicle(state, '软失败兜底：上级调拨返销粮', '全队口粮告罄，公社紧急调拨 350 斤救命返销粮保住社员！声望 -12，接下来需抓紧丰产还账翻盘。');
      openModal(state, 'rescue', {
        grainAdded: 350,
        reputationLost: 12,
        rescueCount: state.rescueCount
      });
      return;
    }
  } else {
    state.starveTerms = 0;
    if (state.grain < state.grainWarningLine) {
      state.morale = Math.max(25, state.morale - 3);
    } else if (state.grain > state.grainWarningLine * 2) {
      state.morale = Math.min(100, state.morale + 2);
    }
  }

  // 自然迁入：存粮充裕、士气良好且有空床位时，节气交替概率吸引新社员迁入
  if (state.grain > 0 && !state.activeModal) {
    const popSummary = getPopulationSummary(state);
    if (popSummary.migrationReady && rng() < popSummary.migrationChance) {
      const targetDorm = state.tiles.find((t) => t.kind === 'dorm' && t.fog === 'unlocked');
      const newcomer = createRecruitVillager(state, rng);
      state.villagers.push(newcomer);
      const dormName = targetDorm ? targetDorm.name.replace(/（.*）/, '') : '社员民房';
      state.lastToast = `喜报：新社员「${newcomer.name}」（${newcomer.role}）慕名迁入${dormName}（人口 ${state.villagers.length}/${popSummary.cap}）！`;
      addChronicle(
        state,
        `新户迁入：${newcomer.name}`,
        `青禾村粮足人和、新房宽敞，邻村「${newcomer.name}」（${newcomer.role}）主动申请落户加入生产队！`
      );
      if (targetDorm) {
        pushFeedback(state, { type: 'recruit', tileId: targetDorm.id, text: '+1 新户迁入', tone: 'gold' });
      }
    }
  }

  if (state.termIndex === 15 || state.termIndex === 23) {
    runSeasonSettlement(state, term.name);
    return;
  }

  if (state.termIndex === 10 && !state.triggeredEvents.includes('scripted_drought') && !isCanalUnlocked(state)) {
    state.triggeredEvents.push('scripted_drought');
    state.droughtActive = true;
    state.weather = '旱情吃紧';
    openModal(state, 'event', { eventId: 'scripted_drought' });
    return;
  }

  if (
    !state.triggeredEvents.includes('terrace_campaign') &&
    (getUnlockedFields(state).length >= 3 || (state.year >= 1966 && state.termIndex === 2))
  ) {
    state.triggeredEvents.push('terrace_campaign');
    openModal(state, 'event', { eventId: 'terrace_campaign' });
    return;
  }

  if (state.year >= 1966 && state.termIndex === 8 && !state.triggeredEvents.includes('mangzhong_rush')) {
    state.triggeredEvents.push('mangzhong_rush');
    openModal(state, 'event', { eventId: 'mangzhong_rush' });
    return;
  }
  if (
    state.year >= 1966 &&
    state.termIndex >= 11 &&
    state.termIndex <= 12 &&
    !state.triggeredEvents.includes('summer_storm')
  ) {
    state.triggeredEvents.push('summer_storm');
    openModal(state, 'event', { eventId: 'summer_storm' });
    return;
  }

  if (state.totalTermsElapsed >= 6) {
    const endangered = state.grain < state.grainWarningLine * 1.2;
    if (state.termIndex === 3 && !state.triggeredEvents.includes(`cold_${state.year}`) && rng() < (endangered ? 0.12 : 0.35)) {
      state.triggeredEvents.push(`cold_${state.year}`);
      openModal(state, 'event', { eventId: 'spring_cold' });
      return;
    }
    if ((state.termIndex === 6 || state.termIndex === 13) && !state.triggeredEvents.includes(`help_${state.year}`) && rng() < (endangered ? 0.55 : 0.28)) {
      state.triggeredEvents.push(`help_${state.year}`);
      openModal(state, 'event', { eventId: 'neighbor_help' });
      return;
    }
  }
}

function applySpecialtyTermProgress(state) {
  const levelUps = accrueSpecialtyTerm(state);
  levelUps.forEach((u) => {
    const tileId = u.tileId || (state.tiles.find((t) => t.kind === 'hq') || {}).id || null;
    pushFeedback(state, { type: 'proficiency', tileId, text: `${u.name} ${u.specName}★${u.stars}`, tone: 'gold' });
    if (u.stars >= 3) {
      addChronicle(state, `社员练成${u.title}：${u.name}`, `「${u.name}」在本行当里越干越精，${u.specName}熟练度升至 ${u.stars} 星（${u.title}），对口岗位加成再上一层！`);
    }
  });
  return levelUps;
}

function runSeasonSettlement(state, termName) {
  state.villagers.forEach((v) => {
    if (v.sickTerms <= 0) {
      v.stamina = Math.min(100, v.stamina + 15);
    }
  });

  const wonRedFlag =
    state.grain >= state.grainWarningLine &&
    state.seasonWorkpoints >= 160 &&
    !state.hadSickThisSeason;

  if (state.grain >= state.grainWarningLine) {
    state.safeHarvestStreak += 1;
  }

  if (wonRedFlag) {
    state.redFlags += 1;
    state.morale = Math.min(100, state.morale + 12);
    state.reputation = Math.min(100, state.reputation + 8);
    state.manure += 2;
  }

  const workpointValue = state.seasonWorkpoints > 0
    ? ((Math.max(0, state.grain - state.grainWarningLine) / state.seasonWorkpoints) * 10).toFixed(1)
    : '0.0';

  const summary = {
    termName,
    year: state.year,
    seasonHarvested: Math.round(state.seasonGrainHarvested),
    currentGrain: Math.floor(state.grain),
    seasonWorkpoints: Math.round(state.seasonWorkpoints),
    workpointValue,
    wonRedFlag,
    hadSick: state.hadSickThisSeason
  };

  addChronicle(
    state,
    `${termName}工分分粮结算`,
    `本季收获 ${summary.seasonHarvested} 斤、记工分 ${summary.seasonWorkpoints} 分（每10工分折余粮 ${workpointValue} 斤）。${wonRedFlag ? '荣获「流动红旗」，全队士气大涨并获赠农家肥 +2！' : '继续稳住口粮与社员健康，下季力争流动红旗！'}`
  );

  state.seasonWorkpoints = 0;
  state.seasonGrainHarvested = 0;
  state.hadSickThisSeason = false;

  checkVictory(state);
  if (!state.activeModal) {
    openModal(state, 'settlement', summary);
  }
}

function openModal(state, kind, payload) {
  state.activeModal = { kind, payload };
  if (state.autoPause) {
    state.speed = 0;
  }
}
