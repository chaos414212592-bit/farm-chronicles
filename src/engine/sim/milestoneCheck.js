import { BUILDING_CATALOG } from '../../data/buildingCatalog.js';
import { WORKSHOP_KINDS } from '../../data/processing.js';
import { evaluateEra2Badges } from '../../data/era2Preview.js';
import { isBlueprintUnlocked } from '../gridSystem.js';
import { getOrderProgress } from '../orders.js';
import { getAutomationSummary } from '../automation.js';
import { getAlmanacSummary } from '../solarFestivals.js';
import { evaluateVillageScore, VILLAGE_SCORE_TIERS } from '../villageScore.js';
import {
  addChronicle,
  hasTech,
  hasUnlockedKind,
  getUnlockedFields,
  isCanalUnlocked,
  getFastLegacyBonuses
} from './simCore.js';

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

export function checkVictory(state) {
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

function clampNonNegInt(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function resolveVillageTierLabel(score) {
  let label = VILLAGE_SCORE_TIERS[0] ? VILLAGE_SCORE_TIERS[0].label : '待整治';
  for (let i = 0; i < VILLAGE_SCORE_TIERS.length; i++) {
    if (score >= VILLAGE_SCORE_TIERS[i].min) {
      label = VILLAGE_SCORE_TIERS[i].label;
    }
  }
  return label;
}

/**
 * 汇总本局年度经营年鉴亮点（累计收粮 / 加工品 / 订单 / 村容峰值 / 在队星级社员 / S2 勋章达成数）
 * 纯只读查询：零副作用、完全兼容缺少新字段的旧存档。
 */
export function getVillageChronicleHighlights(state) {
  const s = state && typeof state === 'object' ? state : {};
  const year = Math.max(1965, Math.floor(Number(s.year) || 1965));
  const yearsElapsed = Math.max(1, year - 1965 + 1);
  const generation = Math.max(1, Math.floor(Number(s.legacy && s.legacy.generation) || 1));

  // 1) 累计收粮（优先取跨季累计统计，兼容旧档回退到本季收粮）
  const trackedGrain = clampNonNegInt(s.legacy && s.legacy.runStats && s.legacy.runStats.totalGrainHarvested);
  const seasonGrain = clampNonNegInt(s.seasonGrainHarvested);
  const totalGrainHarvested = Math.max(trackedGrain, seasonGrain);

  // 2) 工坊加工品累计（优先取 processing.producedTotal，兼容旧档回退到当前 goods 库存）
  const producedRaw = s.processing && typeof s.processing.producedTotal === 'object' && s.processing.producedTotal
    ? s.processing.producedTotal
    : {};
  const goodsRaw = s.goods && typeof s.goods === 'object' ? s.goods : {};
  const goodKeySet = new Set(['flour', 'oil', 'baskets', ...Object.keys(producedRaw), ...Object.keys(goodsRaw)]);
  const processedBreakdown = {};
  let processedGoodsTotal = 0;
  for (const k of goodKeySet) {
    const val = Math.max(clampNonNegInt(producedRaw[k]), clampNonNegInt(goodsRaw[k]));
    processedBreakdown[k] = val;
    processedGoodsTotal += val;
  }

  // 3) 公社任务订单完成数
  const ordersCompleted = Math.max(
    clampNonNegInt(s.orderBoard && s.orderBoard.completedCount),
    clampNonNegInt(s.legacy && s.legacy.runStats && s.legacy.runStats.ordersCompleted)
  );

  // 4) 村容峰值评分（零副作用实时测算 + 历史季末评比最高值）
  const scoreEval = evaluateVillageScore(s);
  const currentVillageScore = clampNonNegInt(scoreEval && scoreEval.score);
  const recordedBestScore = clampNonNegInt(s.villageReview && s.villageReview.bestScore);
  const peakVillageScore = Math.max(recordedBestScore, currentVillageScore);
  const villageTierLabel = resolveVillageTierLabel(peakVillageScore);

  // 5) 在队星级社员统计（2★及以上为星级骨干，同步统计最高星级与代表人物）
  const villagers = Array.isArray(s.villagers) ? s.villagers : [];
  let starredVillagersCount = 0;
  let eliteVillagersCount = 0;
  let maxVillagerStars = 0;
  let topVillager = null;
  for (let i = 0; i < villagers.length; i++) {
    const v = villagers[i];
    if (!v || typeof v !== 'object') continue;
    const rawStars = v.specialty && typeof v.specialty === 'object' ? Number(v.specialty.stars) : 1;
    const stars = Math.max(1, Math.min(5, Math.floor(Number.isFinite(rawStars) && rawStars > 0 ? rawStars : 1)));
    if (stars >= 2) starredVillagersCount += 1;
    if (stars >= 3) eliteVillagersCount += 1;
    if (stars > maxVillagerStars) {
      maxVillagerStars = stars;
      topVillager = { name: v.name || '社员', stars };
    }
  }

  // 6) S2 时代过渡特色勋章
  const era2Badges = evaluateEra2Badges(s);
  const marketTradesCount = clampNonNegInt(s.market && s.market.totalTrades);
  const redFlags = clampNonNegInt(s.redFlags);

  const items = [
    {
      id: 'grain',
      label: '累计收粮',
      value: totalGrainHarvested,
      display: `${totalGrainHarvested} 斤`,
      active: totalGrainHarvested > 0
    },
    {
      id: 'processed',
      label: '工坊加工',
      value: processedGoodsTotal,
      display: `${processedGoodsTotal} 份`,
      active: processedGoodsTotal > 0
    },
    {
      id: 'orders',
      label: '公社订单',
      value: ordersCompleted,
      display: `${ordersCompleted} 单`,
      active: ordersCompleted > 0
    },
    {
      id: 'villageScore',
      label: '村容峰值',
      value: peakVillageScore,
      display: `${peakVillageScore} 分 · ${villageTierLabel}`,
      active: peakVillageScore >= 45
    },
    {
      id: 'starredVillagers',
      label: '在队星级社员',
      value: starredVillagersCount,
      display: starredVillagersCount > 0 ? `${starredVillagersCount} 人（最高 ${maxVillagerStars}★）` : `0/${villagers.length} 人`,
      active: starredVillagersCount > 0
    },
    {
      id: 'era2Badges',
      label: 'S2 先声勋章',
      value: era2Badges.unlockedCount,
      display: `${era2Badges.unlockedCount}/${era2Badges.total} 枚`,
      active: era2Badges.unlockedCount > 0
    }
  ];

  return {
    year,
    yearsElapsed,
    generation,
    totalGrainHarvested,
    processedGoodsTotal,
    processedBreakdown,
    ordersCompleted,
    currentVillageScore,
    peakVillageScore,
    villageTierLabel,
    population: villagers.length,
    starredVillagersCount,
    eliteVillagersCount,
    maxVillagerStars,
    topVillager,
    marketTradesCount,
    redFlags,
    era2BadgesUnlocked: era2Badges.unlockedCount,
    era2BadgesTotal: era2Badges.total,
    era2Badges,
    items
  };
}
