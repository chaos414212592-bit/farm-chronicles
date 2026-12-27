// 多策略无头 AI 玩家模拟器（100% 驱动真实游戏引擎，零伪造数据）
// 支持 3 种策略：steady（稳健种田流）、expander（激进扩建与工坊流）、casual（轻度挂机流）

import { performance } from 'node:perf_hooks';
import { createInitialState } from '../../src/data/initialState.js';
import { BUILDING_CATALOG } from '../../src/data/buildingCatalog.js';
import { CROPS, getUnlockedCrops } from '../../src/data/crops.js';
import { DAYS_PER_TERM, isWinterTerm } from '../../src/data/solarTerms.js';
import {
  tickDay,
  placeBuilding,
  plantCrop,
  applyManure,
  emergencyWater,
  researchTech,
  upgradeBuilding,
  recruitVillager,
  restTiredVillagers,
  autoAssignIdleVillagers,
  quickAssignToTile,
  startLaborContest,
  resolveEventChoice,
  getPopulationSummary,
  getUnlockedFields,
  getTileWorkers,
  isCanalUnlocked,
  hasTech
} from '../../src/engine/simulation.js';
import { isBlueprintUnlocked, getPlacedCount, findNearestValidSpot } from '../../src/engine/gridSystem.js';
import { deliverOrder, getOrderProgress } from '../../src/engine/orders.js';
import {
  sellProcessedGood,
  convertFlourToGrain,
  getProcessingSummary
} from '../../src/engine/processing.js';
import {
  AUTOMATION_ROLE_IDS,
  AUTOMATION_ROLES,
  unlockAutomationRole,
  assignAutomationOfficer,
  toggleAutomationOption
} from '../../src/engine/automation.js';
import { evaluateVillageScore } from '../../src/engine/villageScore.js';
import {
  claimFestivalReward,
  claimSeasonCollectionBonus,
  getActiveFestival,
  getAlmanacSummary
} from '../../src/engine/solarFestivals.js';
import { resolveVillagerStory } from '../../src/engine/villagerStories.js';
import {
  settleOffline,
  stampSaveTime,
  claimOfflineBonus,
  canSupervise,
  pickSafestChoice
} from '../../src/engine/offline.js';
import { getVillagerSpecialty } from '../../src/engine/specialties.js';

export const BOT_STRATEGIES = Object.freeze(['steady', 'expander', 'casual']);

const WORKSHOP_SET = new Set(['mill', 'oil_press', 'bamboo_shop']);

/**
 * 确定性 PRNG（Mulberry32），支持数字或字符串种子，返回 [0, 1) 浮点数序列。
 */
export function createSeededRng(seed = 101) {
  let h = 2166136261 >>> 0;
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    h = (Math.floor(seed) ^ 0x9e3779b9) >>> 0;
  } else {
    const str = String(seed ?? '101');
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
  }
  let state = h || 0x12345678;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 选出当前地块与节气下最优的已解锁作物 */
function pickBestCrop(state, tile) {
  const unlocked = getUnlockedCrops(state.techs || []);
  const sowable = unlocked.filter((c) => c.sowTerms.includes(state.termIndex));
  if (sowable.length === 0) return null;

  const byId = new Map(sowable.map((c) => [c.id, c]));
  const winter = isWinterTerm(state.termIndex);

  // 地力偏低且非寒冬时，优先大豆绿肥养地
  if (!winter && tile.fertility < 50 && byId.has('soybean')) {
    return 'soybean';
  }

  // 水田或有渠灌优先高产稻作（优先杂交稻，尤其是还没收获杂交稻时必抢种）
  const hybrid = byId.get('hybrid_rice');
  if (hybrid) {
    if (state.hybridRiceHarvested < 2 || tile.soilType === 'paddy' || tile.irrigated || tile.fertility >= 62) {
      return 'hybrid_rice';
    }
  }

  const rice = byId.get('rice');
  if (rice && (tile.soilType === 'paddy' || tile.irrigated || tile.moisture >= 58)) {
    return 'rice';
  }

  // 秋播/春播麦作
  if (byId.has('dwarf_wheat')) return 'dwarf_wheat';
  if (byId.has('wheat')) return 'wheat';
  if (rice) return 'rice';
  if (byId.has('soybean')) return 'soybean';

  return sowable[0].id;
}

/** 在指定偏好位置（世界坐标，单位米）附近尝试建造 1 座建筑 */
function tryPlaceBuilding(state, typeId, prefX = -12, prefZ = 6, minGrainAfter = 180) {
  const cat = BUILDING_CATALOG[typeId];
  if (!cat || cat.starterOnly) return false;
  const unlock = isBlueprintUnlocked(state, typeId);
  if (!unlock || !unlock.unlocked) return false;
  if (getPlacedCount(state, typeId) >= cat.maxCount) return false;

  const costG = cat.costGrain || 0;
  const costW = cat.costWorkpoints || 0;
  if ((state.grain || 0) - costG < minGrainAfter) return false;
  if ((state.workpoints || 0) < costW) return false;

  // 若已有同类建筑正在施工则不重复开坑
  if (cat.buildMode === 'construct') {
    const constructingSame = state.tiles.some((t) => t.type === typeId && t.fog === 'preview');
    if (constructingSame) return false;
  }

  const spot = findNearestValidSpot(state, typeId, prefX, prefZ, 0);
  if (!spot || !spot.ok) return false;
  const res = placeBuilding(state, typeId, spot.gx, spot.gz, spot.rotStep || 0);
  return Boolean(res && res.ok);
}

/** 铺设若干格道路以提升村容评分 */
function tryLayRoads(state, roadTypeId, targetCount, maxPerTerm = 4) {
  const cat = BUILDING_CATALOG[roadTypeId];
  if (!cat) return 0;
  const existing = (state.roads || []).filter((r) =>
    roadTypeId === 'road_stone' ? r.kind === 'stone' : true
  ).length;
  if (existing >= targetCount) return 0;

  let placed = 0;
  const anchors = [
    [-12, 0], [-11, 0], [-3, 0], [-2, 0], [-1, 0], [0, 0], [1, 0],
    [-10, -1], [-9, -1], [-7, -1], [-6, -1], [-5, -1], [-4, -1],
    [-10, 1], [-8, 1], [-7, 1], [-5, 1], [-3, 1], [-2, 1],
    [-11, -1], [-12, -1], [-13, -1], [-14, -1], [-14, 0], [-13, 0],
    [-10, -2], [-9, -2], [-7, -2], [-6, -2], [-5, -2], [-4, -2]
  ];
  for (const [gx, gz] of anchors) {
    if (placed >= maxPerTerm || existing + placed >= targetCount) break;
    if ((state.workpoints || 0) < (cat.costWorkpoints || 0) + 30) break;
    const res = placeBuilding(state, roadTypeId, gx, gz, 0);
    if (res && res.ok) placed += 1;
  }
  return placed;
}

/** 自动处理所有可交付的公社订单 */
function handleDeliverableOrders(state) {
  const orders = state.orderBoard && Array.isArray(state.orderBoard.orders)
    ? state.orderBoard.orders.slice()
    : [];
  let delivered = 0;
  for (const order of orders) {
    const prog = getOrderProgress(state, order);
    if (!prog || !prog.deliverable) continue;
    if (order.req && order.req.kind === 'grain_deliver') {
      const need = order.req.target || 0;
      if ((state.grain || 0) - need < 240) continue;
    }
    const res = deliverOrder(state, order.id);
    if (res && res.ok) delivered += 1;
  }
  return delivered;
}

/** 自动领取节气盛事与季节农谚奖励 */
function handleAlmanacAndFestivals(state) {
  const fest = getActiveFestival(state);
  if (fest && fest.canClaim) {
    claimFestivalReward(state);
  }
  const summary = getAlmanacSummary(state);
  if (summary && Array.isArray(summary.seasons)) {
    for (const s of summary.seasons) {
      if (s.completed && !s.claimed) {
        claimSeasonCollectionBonus(state, s.season);
      }
    }
  }
}

/** 自动阅读并回应待处理的社员小故事 */
function handlePendingStories(state) {
  const pending = state.stories && Array.isArray(state.stories.pending)
    ? state.stories.pending.slice()
    : [];
  let count = 0;
  for (const story of pending) {
    if (!story.choices || story.choices.length === 0) continue;
    const preferred = story.choices.find((c) => !c.effects || (c.effects.grain || 0) >= 0) || story.choices[0];
    const res = resolveVillagerStory(state, story.id, preferred.id);
    if (res && res.ok) count += 1;
  }
  return count;
}

/** 设立并委任自动化村委岗位 */
function handleAutomationRoles(state, { rolesToUnlock, wpReserve = 60, enableAutoContest = false }) {
  for (const roleId of rolesToUnlock) {
    const rs = state.automation && state.automation.roles && state.automation.roles[roleId];
    const def = AUTOMATION_ROLES[roleId];
    if (!rs || !def) continue;

    if (!rs.unlocked) {
      if ((state.workpoints || 0) >= (def.unlockCostWorkpoints || 0) + wpReserve) {
        unlockAutomationRole(state, roleId);
      }
    }

    if (rs.unlocked) {
      if (!rs.officerId && Array.isArray(state.villagers) && state.villagers.length > 0) {
        const taken = new Set(
          AUTOMATION_ROLE_IDS
            .map((id) => state.automation.roles[id]?.officerId)
            .filter(Boolean)
        );
        const preferred = def.preferredSpecialties || [];
        let bestV = null;
        let bestScore = -1;
        for (const v of state.villagers) {
          if (taken.has(v.id)) continue;
          const sp = getVillagerSpecialty(v);
          const matchRank = sp ? preferred.indexOf(sp.id) : -1;
          const score = (matchRank === 0 ? 10 : matchRank > 0 ? 6 : 1) + (sp ? sp.stars : 1);
          if (score > bestScore) {
            bestScore = score;
            bestV = v;
          }
        }
        if (bestV) {
          assignAutomationOfficer(state, roleId, bestV.id);
        }
      }

      if (roleId === 'keeper' && rs.options && !rs.options.autoDeliverOrders) {
        toggleAutomationOption(state, 'keeper', 'autoDeliverOrders', true);
      }
      if (roleId === 'scorer' && enableAutoContest && rs.options && !rs.options.autoContest) {
        toggleAutomationOption(state, 'scorer', 'autoContest', true);
      }
    }
  }
}

/** 田间播种、良种换茬、施肥、抗旱维护 */
function tendFields(state, { allowManure = true, allowWater = true, switchToHybrid = true } = {}) {
  const fields = getUnlockedFields(state);
  const winter = isWinterTerm(state.termIndex);
  const hasHybridTech = hasTech(state, 'hybrid_rice');
  const hasDwarfTech = hasTech(state, 'dwarf_wheat');
  let hybridGrowing = fields.some((f) => f.cropId === 'hybrid_rice');

  for (const tile of fields) {
    if (!tile.cropId) {
      const cropId = pickBestCrop(state, tile);
      if (cropId) {
        plantCrop(state, tile.id, cropId);
        if (cropId === 'hybrid_rice') hybridGrowing = true;
      }
    } else if (
      switchToHybrid &&
      hasHybridTech &&
      !winter &&
      state.hybridRiceHarvested < 2 &&
      !hybridGrowing &&
      tile.cropId !== 'hybrid_rice' &&
      (tile.cropProgress < 35 || tile.soilType === 'paddy' || tile.irrigated)
    ) {
      // 刚研发出杂交水稻时，主动在合适水田/刚播地块改种杂交水稻冲刺里程碑
      const res = plantCrop(state, tile.id, 'hybrid_rice');
      if (res && res.ok) hybridGrowing = true;
    } else if (
      hasDwarfTech &&
      tile.cropId === 'wheat' &&
      tile.cropProgress < 18 &&
      CROPS.dwarf_wheat.sowTerms.includes(state.termIndex)
    ) {
      // 良种升级：低进度传统冬小麦换茬为矮秆麦
      plantCrop(state, tile.id, 'dwarf_wheat');
    } else if (!winter && tile.fertility < 44 && tile.cropId !== 'soybean' && tile.cropProgress < 18) {
      // 瘦地自动轮作大豆绿肥
      plantCrop(state, tile.id, 'soybean');
    }

    if (allowManure && tile.fertility < 62 && (state.manure || 0) > 0) {
      applyManure(state, tile.id);
    }
    if (allowWater && tile.moisture < 38 && !tile.irrigated && (state.workpoints || 0) >= 25) {
      emergencyWater(state, tile.id);
    }
  }
}

/** 分配社员：先轮休疲惫社员，再优先保障重点工程、畜圈/农技站/工坊、熟田 */
function dispatchWorkers(state, { prioritizeWorkshops = false, reserveForProjects = true } = {}) {
  restTiredVillagers(state);

  if (reserveForProjects) {
    const previews = state.tiles
      .filter((t) => t.fog === 'preview' && !t.grainStalled)
      .sort((a, b) => {
        const prio = (t) => {
          if (t.kind === 'canal') return 0;
          if (t.kind === 'field') return 1;
          if (t.kind === 'research') return 2;
          if (t.kind === 'outpost') return 3;
          return 4;
        };
        return prio(a) - prio(b);
      });
    for (const p of previews) {
      const need = Math.max(0, (p.maxWorkers || 2) - getTileWorkers(state, p.id).length);
      for (let i = 0; i < need; i++) {
        const res = quickAssignToTile(state, p.id);
        if (!res || !res.ok) break;
      }
    }
  }

  const workshops = state.tiles.filter((t) => t.fog === 'unlocked' && WORKSHOP_SET.has(t.kind));
  for (const w of workshops) {
    const cur = getTileWorkers(state, w.id).length;
    const want = prioritizeWorkshops ? Math.min(2, w.maxWorkers || 2) : 1;
    for (let i = cur; i < want; i++) {
      const res = quickAssignToTile(state, w.id);
      if (!res || !res.ok) break;
    }
  }

  for (const t of state.tiles) {
    if (t.fog !== 'unlocked') continue;
    if (t.kind === 'livestock' && getTileWorkers(state, t.id).length === 0) {
      quickAssignToTile(state, t.id);
    }
    if (t.kind === 'research' && getTileWorkers(state, t.id).length === 0 && state.villagers.length >= 10) {
      quickAssignToTile(state, t.id);
    }
  }

  autoAssignIdleVillagers(state);
}

/** 研发科技（带余粮安全线） */
function tryResearchInOrder(state, techOrder, minGrainAfter = 220) {
  for (const techId of techOrder) {
    if (hasTech(state, techId)) continue;
    const res = researchTech(state, techId);
    if (res && res.ok) {
      if ((state.grain || 0) < minGrainAfter) break;
      return techId;
    }
  }
  return null;
}

/** 处理加工成品：缺粮时面粉兑粮，余量卖给供销社换工分声望，保留适量箩筐吃丰收加成 */
function manageProcessedGoods(state) {
  const goods = state.goods || {};
  if ((state.grain || 0) < 380 && (goods.flour || 0) >= 10) {
    convertFlourToGrain(state, Math.min(goods.flour, 25));
  } else if ((goods.flour || 0) >= 40) {
    sellProcessedGood(state, 'flour', 25);
  }
  if ((goods.oil || 0) >= 15) {
    sellProcessedGood(state, 'oil', goods.oil);
  }
  if ((goods.baskets || 0) >= 18) {
    sellProcessedGood(state, 'baskets', goods.baskets - 12);
  }
}

/** 处理当前弹窗，返回 true 表示已达成通关胜利 */
function handleActiveModal(state) {
  if (!state.activeModal) return false;
  const kind = state.activeModal.kind;
  if (kind === 'victory') {
    return true;
  }
  if (kind === 'event') {
    const eventId = state.activeModal.payload && state.activeModal.payload.eventId;
    const choiceId = pickSafestChoice(state, eventId);
    const res = choiceId ? resolveEventChoice(state, choiceId) : { ok: false };
    if (!res || !res.ok) state.activeModal = null;
    if (state.activeModal && state.activeModal.kind === 'victory') return true;
    return Boolean(state.victoryAchieved);
  }
  resolveEventChoice(state, 'ok');
  return Boolean(state.victoryAchieved);
}

/** 稳健种田流（steady）每节气决策 */
function decideSteady(state, rng) {
  handleDeliverableOrders(state);
  handleAlmanacAndFestivals(state);
  const storiesNow = handlePendingStories(state);
  manageProcessedGoods(state);

  const unlockedFields = getUnlockedFields(state);
  const pop = getPopulationSummary(state);

  // 1. 建筑规划：稳步建 4 块田、畜圈、农技站、粮仓、驿棚、水田/梯田、机井、工坊、民房
  if (unlockedFields.length < 3) {
    tryPlaceBuilding(state, 'field', -12, 16, 160);
  } else {
    if (getPlacedCount(state, 'livestock') < 1) tryPlaceBuilding(state, 'livestock', -22, 12, 180);
    if (getPlacedCount(state, 'research') < 1) tryPlaceBuilding(state, 'research', -14, -12, 180);
    if (unlockedFields.length < 4 && (state.grain || 0) > 420) {
      if (isCanalUnlocked(state) && getPlacedCount(state, 'paddy_field') < 2) {
        tryPlaceBuilding(state, 'paddy_field', 10, 8, 220);
      } else {
        tryPlaceBuilding(state, 'field', -4, 16, 220);
      }
    }
    if (getPlacedCount(state, 'outpost') < 1 && (state.grain || 0) > 420) {
      tryPlaceBuilding(state, 'outpost', -2, -12, 220);
    }
    if (getPlacedCount(state, 'granary') < 2 && (state.grain || 0) > 900) {
      tryPlaceBuilding(state, 'granary', -16, 12, 320);
    }
    if (getPlacedCount(state, 'bamboo_shop') < 1 && (state.grain || 0) > 380) {
      tryPlaceBuilding(state, 'bamboo_shop', -22, 2, 220);
    }
    if (getPlacedCount(state, 'mill') < 1 && (state.grain || 0) > 520 && state.villagers.length >= 11) {
      tryPlaceBuilding(state, 'mill', -22, -10, 260);
    }
    if (hasTech(state, 'diesel_well') && getPlacedCount(state, 'well') < 1) {
      tryPlaceBuilding(state, 'well', -12, 10, 220);
    }
    if (getPlacedCount(state, 'terrace') < 1 && (state.grain || 0) > 480) {
      tryPlaceBuilding(state, 'terrace', -10, -22, 260);
    }
    // 适度扩编至 14 人，不超载口粮
    if (pop.cap < 14 && (state.grain || 0) > 450) {
      tryPlaceBuilding(state, 'dorm', -24, -10, 260);
    }
  }

  if (pop.spareBeds > 0 && pop.count < 14 && (state.grain || 0) > 360) {
    recruitVillager(state, null, rng);
  }

  // 2. 研发科技：先铁农具 -> 矮秆麦 -> 杂交稻 -> 防潮扩容 -> 机井 -> 拖拉机
  if ((state.grain || 0) > 360) {
    tryResearchInOrder(state, [
      'iron_tools',
      'dwarf_wheat',
      'hybrid_rice',
      'granary_expand',
      'diesel_well',
      'tractor'
    ], 220);
  }

  // 3. 适度升级核心建筑
  if ((state.grain || 0) > 650 && (state.workpoints || 0) > 300) {
    const hq = state.tiles.find((t) => t.kind === 'hq');
    const resTile = state.tiles.find((t) => t.kind === 'research' && t.fog === 'unlocked');
    if (hq && (state.buildingLevels[hq.id] || 1) < 2) upgradeBuilding(state, hq.id);
    else if (resTile && (state.buildingLevels[resTile.id] || 1) < 2) upgradeBuilding(state, resTile.id);
  }

  // 4. 设立自动化岗位
  handleAutomationRoles(state, {
    rolesToUnlock: ['captain', 'keeper', 'scorer'],
    wpReserve: 140,
    enableAutoContest: false
  });

  // 5. 田间照料与派工
  tendFields(state, { allowManure: true, allowWater: true, switchToHybrid: true });
  dispatchWorkers(state, { prioritizeWorkshops: false, reserveForProjects: true });
  return storiesNow;
}

/** 激进扩建与工坊流（expander）每节气决策 */
function decideExpander(state, rng) {
  handleDeliverableOrders(state);
  handleAlmanacAndFestivals(state);
  const storiesNow = handlePendingStories(state);
  manageProcessedGoods(state);

  const unlockedFields = getUnlockedFields(state);
  const pop = getPopulationSummary(state);

  // 1. 尽早解锁 3 大自动化岗位并委任骨干
  handleAutomationRoles(state, {
    rolesToUnlock: ['captain', 'scorer', 'keeper'],
    wpReserve: 20,
    enableAutoContest: true
  });

  // 2. 积极扩建工坊 + 食堂 + 晒谷场 + 石板路 + 农田（注意保持口粮与人口匹配）
  if (unlockedFields.length < 3) {
    tryPlaceBuilding(state, 'field', -12, 16, 150);
  }
  if (getPlacedCount(state, 'bamboo_shop') < 1) {
    tryPlaceBuilding(state, 'bamboo_shop', -22, 2, 180);
  }
  if (getPlacedCount(state, 'threshing') < 1) {
    tryPlaceBuilding(state, 'threshing', -12, 8, 180);
  }
  if (getPlacedCount(state, 'livestock') < 1) {
    // 远离民房 >= 6m 保证卫生分区满分
    tryPlaceBuilding(state, 'livestock', -18, 16, 180);
  }
  if (unlockedFields.length >= 3) {
    if (getPlacedCount(state, 'research') < 1) tryPlaceBuilding(state, 'research', -14, -12, 180);
    if (getPlacedCount(state, 'canteen') < 1) tryPlaceBuilding(state, 'canteen', -18, -8, 200);
    if (getPlacedCount(state, 'mill') < 1) tryPlaceBuilding(state, 'mill', -22, -10, 200);
    if (unlockedFields.length < 5) {
      if (isCanalUnlocked(state) && getPlacedCount(state, 'paddy_field') < 2) {
        tryPlaceBuilding(state, 'paddy_field', 10, 8, 200);
      } else {
        tryPlaceBuilding(state, 'field', -4, 16, 200);
      }
    }
    if (unlockedFields.length >= 4 && getPlacedCount(state, 'oil_press') < 1) {
      tryPlaceBuilding(state, 'oil_press', -6, -12, 220);
    }
    if (getPlacedCount(state, 'outpost') < 1 && (state.grain || 0) > 380) {
      tryPlaceBuilding(state, 'outpost', 2, -12, 220);
    }
    if (getPlacedCount(state, 'granary') < 2 && (state.grain || 0) > 750) {
      tryPlaceBuilding(state, 'granary', -16, 10, 280);
    }
    if (hasTech(state, 'diesel_well') && getPlacedCount(state, 'well') < 1) {
      tryPlaceBuilding(state, 'well', -8, 10, 220);
    }
    if (getPlacedCount(state, 'terrace') < 1 && (state.grain || 0) > 450) {
      tryPlaceBuilding(state, 'terrace', -10, -22, 240);
    }
  }

  // 铺青石板路冲村容分
  if ((state.workpoints || 0) > 100) {
    tryLayRoads(state, 'road_stone', 14, 3);
  }

  // 扩编人手与熟田数量成比例（最多 18 人，避免口粮失衡）
  const targetPopCap = Math.min(18, 10 + Math.max(0, unlockedFields.length - 2) * 3);
  if (pop.cap < targetPopCap && (state.grain || 0) > 380) {
    tryPlaceBuilding(state, 'dorm', -24, -10, 220);
  }
  if (pop.spareBeds > 0 && pop.count < targetPopCap && (state.grain || 0) > 320) {
    recruitVillager(state, null, rng);
  }

  // 3. 科技与升级（只升级非过载建筑，避免盲目扩床位引发人口爆炸断粮）
  if ((state.grain || 0) > 340) {
    tryResearchInOrder(state, [
      'iron_tools',
      'dwarf_wheat',
      'hybrid_rice',
      'diesel_well',
      'granary_expand',
      'tractor'
    ], 200);
  }

  if ((state.grain || 0) > 550 && (state.workpoints || 0) > 220) {
    const upgradeTargets = state.tiles.filter(
      (t) => t.fog === 'unlocked' && (
        t.kind === 'hq' ||
        t.kind === 'granary' ||
        t.kind === 'research' ||
        (t.kind === 'dorm' && pop.cap < targetPopCap)
      )
    );
    for (const t of upgradeTargets) {
      const lv = (state.buildingLevels && state.buildingLevels[t.id]) || t.level || 1;
      if (lv < 3) {
        const res = upgradeBuilding(state, t.id);
        if (res && res.ok) break;
      }
    }
  }

  // 劳动竞赛冲刺工程或主粮田
  if (!state.contest.active && state.contest.cooldownTerms === 0 && (state.grain || 0) > 500 && state.morale >= 65) {
    const target = state.tiles.find((t) => t.fog === 'preview') || unlockedFields.find((t) => t.cropId);
    if (target) startLaborContest(state, target.id);
  }

  tendFields(state, { allowManure: true, allowWater: true, switchToHybrid: true });
  dispatchWorkers(state, { prioritizeWorkshops: true, reserveForProjects: true });
  return storiesNow;
}

/** 轻度挂机流（casual）低频操作 */
function decideCasual(state, rng, termCounter) {
  handleAlmanacAndFestivals(state);
  let storiesNow = 0;
  if (termCounter % 2 === 0) {
    handleDeliverableOrders(state);
    storiesNow += handlePendingStories(state);
    manageProcessedGoods(state);
  }

  const unlockedFields = getUnlockedFields(state);
  if (unlockedFields.length < 3 && (state.grain || 0) > 260) {
    tryPlaceBuilding(state, 'field', -12, 16, 180);
  } else if (termCounter % 3 === 0) {
    if (getPlacedCount(state, 'research') < 1 && (state.grain || 0) > 360) {
      tryPlaceBuilding(state, 'research', -14, -12, 220);
    } else if (getPlacedCount(state, 'bamboo_shop') < 1 && (state.grain || 0) > 360) {
      tryPlaceBuilding(state, 'bamboo_shop', -22, 2, 220);
    } else if (getPlacedCount(state, 'livestock') < 1 && (state.grain || 0) > 360) {
      tryPlaceBuilding(state, 'livestock', -22, 12, 220);
    }
  }

  handleAutomationRoles(state, {
    rolesToUnlock: ['captain', 'keeper'],
    wpReserve: 40,
    enableAutoContest: false
  });

  if (termCounter % 2 === 0 && (state.grain || 0) > 400) {
    tryResearchInOrder(state, ['iron_tools', 'dwarf_wheat', 'hybrid_rice'], 240);
  }

  tendFields(state, { allowManure: termCounter % 2 === 0, allowWater: false, switchToHybrid: true });
  restTiredVillagers(state);
  const idleProject = state.tiles.find((t) => t.fog === 'preview' && getTileWorkers(state, t.id).length === 0);
  if (idleProject) {
    quickAssignToTile(state, idleProject.id);
    quickAssignToTile(state, idleProject.id);
  }
  autoAssignIdleVillagers(state);
  return storiesNow;
}

/** 汇总单局模拟统计指标 */
function collectRunMetrics(state, { strategy, seed, victory, victoryYear, peakGrain, starveTicks, storiesResolvedCount, elapsedMs }) {
  const procSummary = getProcessingSummary(state);
  const producedTotal =
    (procSummary && procSummary.totals && procSummary.totals.produced) ||
    (state.processing && state.processing.producedTotal) ||
    { flour: 0, oil: 0, baskets: 0 };
  const goodsProduced =
    (producedTotal.flour || 0) + (producedTotal.oil || 0) + (producedTotal.baskets || 0);

  const automationUnlocked = AUTOMATION_ROLE_IDS.filter(
    (id) => Boolean(state.automation && state.automation.roles && state.automation.roles[id]?.unlocked)
  ).length;

  const villageEval = evaluateVillageScore(state);
  const villageScore = villageEval ? villageEval.score : 0;

  const historyLen = state.stories && Array.isArray(state.stories.resolvedHistory)
    ? state.stories.resolvedHistory.length
    : 0;
  const storiesResolved = Math.max(storiesResolvedCount || 0, historyLen);

  const almanacCollected = state.almanac && Array.isArray(state.almanac.collectedIds)
    ? state.almanac.collectedIds.length
    : 0;

  let maxSpecialtyStars = 1;
  for (const v of state.villagers || []) {
    const sp = getVillagerSpecialty(v);
    if (sp && sp.stars > maxSpecialtyStars) {
      maxSpecialtyStars = sp.stars;
    }
  }

  return {
    strategy,
    seed,
    victory: Boolean(victory),
    victoryYear: victory ? victoryYear : null,
    finalYear: state.year,
    finalGrain: Math.round(state.grain || 0),
    finalWorkpoints: Math.round(state.workpoints || 0),
    finalPop: Array.isArray(state.villagers) ? state.villagers.length : 0,
    finalReputation: Math.round(state.reputation || 0),
    rescueCount: state.rescueCount || 0,
    ordersCompleted: (state.orderBoard && state.orderBoard.completedCount) || 0,
    goodsProduced,
    automationUnlocked,
    villageScore,
    storiesResolved,
    almanacCollected,
    maxSpecialtyStars,
    peakGrain: Math.round(peakGrain),
    starveTicks,
    elapsedMs: +elapsedMs.toFixed(2)
  };
}

/**
 * 运行单局无头 AI 玩家模拟（最多 maxYears 年，默认 14 年 = 1965–1978）。
 */
export function runBotSimulation({ strategy = 'steady', seed = 101, maxYears = 14 } = {}) {
  if (!BOT_STRATEGIES.includes(strategy)) {
    throw new Error(`Unknown bot strategy: ${strategy}. Expected one of ${BOT_STRATEGIES.join(', ')}`);
  }

  const t0 = performance.now();
  const rng = createSeededRng(`${strategy}:${seed}`);
  const origRandom = Math.random;

  let state;
  let victory = false;
  let victoryYear = null;
  let peakGrain = 0;
  let starveTicks = 0;
  let storiesResolvedCount = 0;

  // 固定基准时钟用于 casual 策略离线出工结算，确保 100% 确定性
  let simClockMs = 1700000000000;

  try {
    Math.random = rng;
    state = createInitialState();
    peakGrain = state.grain || 0;
    stampSaveTime(state, simClockMs);

    const maxTerms = Math.max(1, Math.floor(maxYears * 24));
    const maxDays = maxTerms * DAYS_PER_TERM;

    let lastDecisionTerm = -1;
    let termsSinceOffline = 0;
    let daysSimulated = 0;

    while (daysSimulated < maxDays && state.totalTermsElapsed < maxTerms) {
      if (state.activeModal) {
        if (handleActiveModal(state)) {
          victory = true;
          victoryYear = state.year;
          break;
        }
      }

      if (state.victoryAchieved) {
        victory = true;
        victoryYear = state.year;
        break;
      }

      // 仅在节气切换时执行策略决策（避免每 tick 重复扫描，大幅提速）
      if (state.totalTermsElapsed !== lastDecisionTerm) {
        lastDecisionTerm = state.totalTermsElapsed;

        if (strategy === 'steady') {
          storiesResolvedCount += decideSteady(state, rng);
        } else if (strategy === 'expander') {
          storiesResolvedCount += decideExpander(state, rng);
        } else if (strategy === 'casual') {
          storiesResolvedCount += decideCasual(state, rng, state.totalTermsElapsed);
          termsSinceOffline += 1;
          // 轻度挂机流：每隔 4 个节气模拟一次 2–4 小时离线出工
          if (termsSinceOffline >= 4 && state.totalTermsElapsed >= 4 && !state.activeModal) {
            termsSinceOffline = 0;
            stampSaveTime(state, simClockMs);
            const awayHours = 2 + Math.floor(rng() * 3); // 2, 3, or 4 小时
            simClockMs += awayHours * 3600 * 1000;
            const report = settleOffline(state, simClockMs, { rng, timeBudgetMs: 10000 });
            if (report) {
              daysSimulated += report.simulatedDays || 0;
              if (state.grain > peakGrain) peakGrain = state.grain;
              claimOfflineBonus(state, canSupervise(state) ? 'supervise' : 'accept');
              if (state.victoryAchieved || (state.activeModal && state.activeModal.kind === 'victory')) {
                victory = true;
                victoryYear = state.year;
                break;
              }
              lastDecisionTerm = state.totalTermsElapsed;
              continue;
            }
          }
        }
      }

      tickDay(state, rng);
      daysSimulated += 1;
      if ((state.grain || 0) > peakGrain) peakGrain = state.grain;
      if ((state.grain || 0) <= 0) starveTicks += 1;

      if (state.victoryAchieved || (state.activeModal && state.activeModal.kind === 'victory')) {
        victory = true;
        victoryYear = state.year;
        break;
      }
    }
  } finally {
    Math.random = origRandom;
  }

  const elapsedMs = performance.now() - t0;
  return collectRunMetrics(state, {
    strategy,
    seed,
    victory,
    victoryYear,
    peakGrain,
    starveTicks,
    storiesResolvedCount,
    elapsedMs
  });
}

function avg(arr, selector) {
  if (!arr.length) return 0;
  return +(arr.reduce((s, x) => s + (Number(selector(x)) || 0), 0) / arr.length).toFixed(2);
}

/**
 * 批量运行全策略 × 多种子无头 AI 对局并汇总。
 */
export function runAllBotSimulations({
  seeds = [101, 202],
  strategies = BOT_STRATEGIES,
  maxYears = 14
} = {}) {
  const t0 = performance.now();
  const runs = [];
  for (const strategy of strategies) {
    for (const seed of seeds) {
      runs.push(runBotSimulation({ strategy, seed, maxYears }));
    }
  }

  const byStrategy = {};
  for (const strategy of strategies) {
    const group = runs.filter((r) => r.strategy === strategy);
    const victors = group.filter((r) => r.victory && r.victoryYear != null);
    byStrategy[strategy] = {
      runs: group.length,
      victoryRate: group.length ? +(victors.length / group.length).toFixed(2) : 0,
      avgVictoryYear: victors.length ? avg(victors, (r) => r.victoryYear) : null,
      avgFinalYear: avg(group, (r) => r.finalYear),
      avgFinalGrain: avg(group, (r) => r.finalGrain),
      avgFinalWorkpoints: avg(group, (r) => r.finalWorkpoints),
      avgFinalPop: avg(group, (r) => r.finalPop),
      avgFinalReputation: avg(group, (r) => r.finalReputation),
      avgRescueCount: avg(group, (r) => r.rescueCount),
      avgOrdersCompleted: avg(group, (r) => r.ordersCompleted),
      avgGoodsProduced: avg(group, (r) => r.goodsProduced),
      avgAutomationUnlocked: avg(group, (r) => r.automationUnlocked),
      avgVillageScore: avg(group, (r) => r.villageScore),
      avgStoriesResolved: avg(group, (r) => r.storiesResolved),
      avgAlmanacCollected: avg(group, (r) => r.almanacCollected),
      avgMaxSpecialtyStars: avg(group, (r) => r.maxSpecialtyStars),
      avgPeakGrain: avg(group, (r) => r.peakGrain),
      avgStarveTicks: avg(group, (r) => r.starveTicks),
      avgElapsedMs: avg(group, (r) => r.elapsedMs)
    };
  }

  return {
    runs,
    byStrategy,
    totalElapsedMs: +(performance.now() - t0).toFixed(2)
  };
}
