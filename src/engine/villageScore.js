// 村容整洁度评分与季末村容评比引擎（1965–1978 江淮新村建设）
// 四大维度各 25 分，满分 100：
//   1. 道路连通与铺装（25 分：临路连通 11 + 路网规模 5 + 青石主街 5 + 田垄阡陌 4）
//   2. 生活与卫生分区（25 分：食堂覆盖 8 + 活水/机井便利 2 + 畜圈卫生距离 ≥6m 10 + 民房品质 5）
//   3. 公共配套与水渠绿化（25 分：队部/粮仓 10 + 古渠绕村绿化 6 + 公共科教生态 5 + 配套多样性 4）
//   4. 工坊与生产秩序（25 分：工坊加工链 11 + 晒谷农机与成片熟田 5 + 粮安秩序 5 + 士气安康 4）
// 四档评级：待整治(<45) → 整洁村(45+) → 卫生模范村(70+) → 江淮红旗新村(88+)

import { BUILDING_CATALOG } from '../data/buildingCatalog.js';
import { WORKSHOP_KINDS } from '../data/processing.js';
import { getSolarTerm } from '../data/solarTerms.js';
import { distToCanal2D, getOrientedFootprint, gridToWorld, GRID_CELL } from '../data/terrainMath.js';
import { addChronicle, pushFeedback } from './simulation.js';

export const QUARTER_END_TERMS = [5, 11, 17, 23]; // 谷雨、大暑、霜降、大寒
export const CANTEEN_AURA_RADIUS = 14;
export const CANTEEN_DORM_REST_BONUS = 0.25;
export const LIVESTOCK_HYGIENE_MIN_DIST = 6;
export const CANAL_PADDY_YIELD_BONUS = 0.08;

export const VILLAGE_SCORE_TIERS = [
  {
    id: 'needs_work',
    label: '待整治',
    min: 0,
    migrationBonus: 0,
    reward: { workpoints: 0, reputation: 0 },
    desc: '村间道路与生活分区尚显杂乱，抓紧修路建食堂、拉开畜圈间距。'
  },
  {
    id: 'tidy',
    label: '整洁村',
    min: 45,
    migrationBonus: 0.04,
    reward: { workpoints: 20, reputation: 1 },
    desc: '村道通畅、院落规整，自然迁入概率 +4%。'
  },
  {
    id: 'hygiene_model',
    label: '卫生模范村',
    min: 70,
    migrationBonus: 0.08,
    reward: { workpoints: 45, reputation: 3 },
    desc: '公社点名表扬的卫生模范村，自然迁入概率 +8%！'
  },
  {
    id: 'red_flag_village',
    label: '江淮红旗新村',
    min: 88,
    migrationBonus: 0.14,
    reward: { workpoints: 80, reputation: 5 },
    desc: '青石街巷、渠水绕村、工坊齐备的新时代江淮样板村，自然迁入概率 +14%！'
  }
];

function getTileXY(tile) {
  if (typeof tile.worldX === 'number' && typeof tile.worldZ === 'number') {
    return { x: tile.worldX, z: tile.worldZ };
  }
  const cat = BUILDING_CATALOG[tile.type || tile.kind];
  const w = tile.w || (cat && cat.w) || 3;
  const d = tile.d || (cat && cat.d) || 3;
  const wp = gridToWorld(tile.gx || 0, tile.gz || 0, w, d, tile.rotStep || 0);
  return { x: wp.x, z: wp.z };
}

function getTileLevel(state, tile) {
  return (state && state.buildingLevels && state.buildingLevels[tile.id]) || tile.level || 1;
}

function isTileNearRoad(tile, roads) {
  if (!roads || roads.length === 0) return false;
  const cat = BUILDING_CATALOG[tile.type || tile.kind];
  const { w: fw, d: fd } = getOrientedFootprint(tile.w || (cat && cat.w) || 3, tile.d || (cat && cat.d) || 3, tile.rotStep || 0);
  const gx = typeof tile.gx === 'number' ? tile.gx : null;
  const gz = typeof tile.gz === 'number' ? tile.gz : null;

  if (gx !== null && gz !== null) {
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (r.gx >= gx - 1 && r.gx <= gx + fw && r.gz >= gz - 1 && r.gz <= gz + fd) {
        return true;
      }
    }
    return false;
  }

  const pos = getTileXY(tile);
  const reach = Math.max(fw, fd) * GRID_CELL * 0.5 + 2.5;
  return roads.some((r) => {
    const rx = typeof r.worldX === 'number' ? r.worldX : (r.gx + 0.5) * GRID_CELL;
    const rz = typeof r.worldZ === 'number' ? r.worldZ : (r.gz + 0.5) * GRID_CELL;
    return Math.hypot(pos.x - rx, pos.z - rz) <= reach;
  });
}

function resolveTier(score) {
  let out = VILLAGE_SCORE_TIERS[0];
  for (const t of VILLAGE_SCORE_TIERS) {
    if (score >= t.min) out = t;
  }
  return out;
}

/** 兼容旧档：初始化季末村容评比记录 */
export function ensureVillageScoreState(state) {
  if (!state || typeof state !== 'object') return state;
  if (!state.villageReview || typeof state.villageReview !== 'object' || Array.isArray(state.villageReview)) {
    state.villageReview = {};
  }
  const vr = state.villageReview;
  if (typeof vr.lastReviewTerm !== 'number' || !Number.isFinite(vr.lastReviewTerm)) vr.lastReviewTerm = -1;
  if (typeof vr.bestScore !== 'number' || !Number.isFinite(vr.bestScore)) vr.bestScore = 0;
  if (typeof vr.reviewCount !== 'number' || !Number.isFinite(vr.reviewCount)) vr.reviewCount = 0;
  if (!Array.isArray(vr.history)) vr.history = [];
  return state;
}

/** 计算单块水田临活水古渠的额外增产加成（+8%） */
export function getCanalPaddyYieldBonus(state, fieldTile) {
  if (!state || !fieldTile || fieldTile.kind !== 'field' || fieldTile.fog !== 'unlocked') return 0;
  if (fieldTile.soilType !== 'paddy') return 0;
  const canalOpen = (state.tiles || []).some((t) => t.kind === 'canal' && t.fog === 'unlocked');
  if (!canalOpen) return 0;
  const pos = getTileXY(fieldTile);
  return distToCanal2D(pos.x, pos.z) <= 12 ? CANAL_PADDY_YIELD_BONUS : 0;
}

/**
 * 综合评估村容整洁度（0–100）
 * 返回：{ score, tier, tierLabel, migrationBonus, breakdown, canteenDormBonusMap, canalPaddyBonusMap }
 */
export function evaluateVillageScore(state) {
  const tiles = Array.isArray(state && state.tiles) ? state.tiles : [];
  const roads = Array.isArray(state && state.roads) ? state.roads : [];
  const villagers = Array.isArray(state && state.villagers) ? state.villagers : [];
  const unlocked = tiles.filter((t) => t && t.fog === 'unlocked');
  const unlockedFields = unlocked.filter((t) => t.kind === 'field');
  const canalOpen = unlocked.some((t) => t.kind === 'canal');
  const hasWell = unlocked.some((t) => t.kind === 'well');
  const hasResearch = unlocked.some((t) => t.kind === 'research');
  const hasOutpost = unlocked.some((t) => t.kind === 'outpost');

  // ===== 维度 1：道路连通与铺装（25 分）=====
  // 兼顾院落临路、主街青石铺装，以及江淮村落特有的成片熟田与水渠阡陌整洁度
  const villageBuildings = unlocked.filter((t) => t.kind !== 'canal');
  const connectedCount = villageBuildings.filter((t) => isTileNearRoad(t, roads)).length;
  const connectedRatio = villageBuildings.length > 0 ? connectedCount / villageBuildings.length : 0;
  const totalRoads = roads.length;
  const stoneRoads = roads.filter((r) => r && r.kind === 'stone').length;

  const roadConnPts = totalRoads > 0
    ? Math.min(11, Math.round(connectedRatio * 8) + Math.min(3, Math.floor(connectedCount / 2)))
    : 0;
  const roadScalePts = Math.min(5, Math.floor(totalRoads / 5));
  const roadStonePts = Math.min(5, Math.round((Math.min(stoneRoads, 12) / 12) * 5));
  const fieldOrderPts = unlockedFields.length >= 3
    ? Math.min(4, (unlockedFields.length >= 4 ? 2 : 1) + (canalOpen ? 2 : 0))
    : 0;
  const roadsScore = Math.min(25, roadConnPts + roadScalePts + roadStonePts + fieldOrderPts);
  const roadsDetail = `临路 ${roadConnPts}/11 · 路网 ${roadScalePts}/5 · 青石 ${roadStonePts}/5 · 阡陌 ${fieldOrderPts}/4`;

  let roadsTip = '青石主街贯通全村、田垄阡陌整齐，路网典范！';
  if (unlockedFields.length < 3) {
    roadsTip = '开垦第 3 块以上成片熟田并疏通古渠，可形成整洁田垄阡陌（最高 +4 分）';
  } else if (stoneRoads < 12) {
    roadsTip = `将主干村道升级为青石板路（当前 ${stoneRoads}/12 格）可拿满 5 分铺装分`;
  } else if (connectedRatio < 0.75) {
    roadsTip = `当前 ${connectedCount}/${villageBuildings.length} 座建筑临路，用土路或石板路串联院落可提分`;
  } else if (totalRoads < 25) {
    roadsTip = `继续拓展村道网络（${totalRoads}/25 格）可拿满路网规模分`;
  }

  // ===== 维度 2：生活与卫生分区（25 分）=====
  const dorms = unlocked.filter((t) => t.kind === 'dorm');
  const canteens = unlocked.filter((t) => t.kind === 'canteen');
  const livestocks = unlocked.filter((t) => t.kind === 'livestock');

  const canteenDormBonusMap = {};
  let dormsNearCanteen = 0;
  for (const dorm of dorms) {
    const dp = getTileXY(dorm);
    const near = canteens.some((c) => {
      const cp = getTileXY(c);
      return Math.hypot(dp.x - cp.x, dp.z - cp.z) <= CANTEEN_AURA_RADIUS;
    });
    canteenDormBonusMap[dorm.id] = near ? CANTEEN_DORM_REST_BONUS : 0;
    if (near) dormsNearCanteen += 1;
  }

  let canteenPts = 0;
  if (canteens.length > 0) {
    const coverRatio = dorms.length > 0 ? dormsNearCanteen / dorms.length : 1;
    canteenPts = Math.min(8, 3 + Math.round(coverRatio * 5));
  }

  // 江淮村居用水便利：活水古渠绕村浆洗便利 (+1)，电灌机井饮水卫生 (+1)
  const waterConvPts = (canalOpen ? 1 : 0) + (hasWell ? 1 : 0);

  let hygieneViolations = 0;
  if (livestocks.length > 0 && dorms.length > 0) {
    for (const ls of livestocks) {
      const lp = getTileXY(ls);
      const tooClose = dorms.some((d) => {
        const dp = getTileXY(d);
        return Math.hypot(lp.x - dp.x, lp.z - dp.z) < LIVESTOCK_HYGIENE_MIN_DIST;
      });
      if (tooClose) hygieneViolations += 1;
    }
  }
  const hygienePts = livestocks.length === 0
    ? 6
    : Math.max(0, 10 - hygieneViolations * 5);

  const avgDormLv = dorms.length > 0
    ? dorms.reduce((sum, d) => sum + getTileLevel(state, d), 0) / dorms.length
    : 0;
  const housingPts = dorms.length > 0
    ? Math.min(5, Math.round(avgDormLv * 1.5 + (dorms.length >= 2 ? 1 : 0) + (dorms.length >= 3 ? 0.5 : 0)))
    : 0;

  const livingScore = Math.min(25, canteenPts + waterConvPts + hygienePts + housingPts);
  const livingDetail = `食堂 ${canteenPts}/8 · 用水 ${waterConvPts}/2 · 卫生 ${hygienePts}/10 · 民房 ${housingPts}/5`;

  let livingTip = '食堂临民房、渠井水便、畜圈远住户，生活卫生分区典范！';
  if (hygieneViolations > 0) {
    livingTip = `有 ${hygieneViolations} 座畜圈距社员民房不足 6m，建议免费搬迁拉开卫生距离`;
  } else if (livestocks.length === 0) {
    livingTip = '在距民房 ≥6m 处合理规划集体畜圈可获满额卫生分区 10 分';
  } else if (canteens.length === 0) {
    livingTip = '建造「大队食堂」并靠近社员民房（14m 内），既提村容又加速体力恢复 +25%';
  } else if (dormsNearCanteen < dorms.length) {
    livingTip = `尚有 ${dorms.length - dormsNearCanteen} 座民房未享食堂热饭覆盖，可调整布局`;
  } else if (waterConvPts < 2) {
    livingTip = '疏通古渠并加建电灌机井，可拿满 2 分村居用水便利分';
  } else if (housingPts < 5) {
    livingTip = '扩建第 3 院或升级社员民房至青砖瓦房/二层新村小楼可拿满人居加分';
  }

  // ===== 维度 3：公共配套与水渠绿化（25 分）=====
  const hq = unlocked.find((t) => t.kind === 'hq');
  const hqLv = hq ? getTileLevel(state, hq) : 0;
  const hqPts = hqLv >= 3 ? 6 : hqLv === 2 ? 4 : hqLv === 1 ? 3 : 0;

  const granaries = unlocked.filter((t) => t.kind === 'granary');
  const maxGranaryLv = granaries.reduce((m, g) => Math.max(m, getTileLevel(state, g)), 0);
  const granaryPts = granaries.length > 0
    ? Math.min(4, 2 + (granaries.length >= 2 || maxGranaryLv >= 2 ? 1 : 0) + (maxGranaryLv >= 3 || (granaries.length >= 2 && maxGranaryLv >= 2) ? 1 : 0))
    : 0;

  // 清溪绕村绿化景观：通水古渠直接 +6 分
  const canalPts = canalOpen ? 6 : 0;

  const hasGreenPlot = unlocked.some((t) => t.kind === 'self_plot' || t.soilType === 'terrace' || t.soilType === 'paddy');
  const facilityPts = (hasWell ? 2 : 0) + (hasResearch ? 2 : 0) + (hasGreenPlot ? 1 : 0);

  // 多类配套建筑多样性：统计除古渠与农田外的已建成建筑种类（开局自带队部/粮仓/民房 3 类，新增每类递进加分，上限 4 分）
  const facilityKinds = new Set(unlocked.filter((t) => t.kind !== 'canal' && t.kind !== 'field').map((t) => t.kind));
  const extraFacilityKinds = Math.max(0, facilityKinds.size - 3);
  const diversityPts = extraFacilityKinds >= 6
    ? 4
    : extraFacilityKinds >= 4
      ? 3
      : extraFacilityKinds >= 2
        ? 2
        : extraFacilityKinds >= 1
          ? 1
          : 0;

  const publicScore = Math.min(25, hqPts + granaryPts + canalPts + facilityPts + diversityPts);
  const publicDetail = `队仓 ${hqPts + granaryPts}/10 · 古渠 ${canalPts}/6 · 科教生态 ${facilityPts}/5 · 配套多样 ${diversityPts}/4`;

  let publicTip = '古渠清流、机井农技与多元配套样样齐全！';
  if (!canalOpen) {
    publicTip = '疏通「淤塞古渠水闸」通水绕村可直接 +6 绿化分与 +1 用水分，并助力临渠水田增产 +8%';
  } else if (extraFacilityKinds < 6) {
    publicTip = `已拓展 ${extraFacilityKinds}/6 类新增村落配套（畜圈/农技站/工坊/水井/驿棚/食堂等），补齐建筑多样性可拿满 4 分`;
  } else if (!hasWell || !hasResearch || !hasGreenPlot) {
    publicTip = '补建电灌机井、赤脚农技站或水田/梯田/自留地可完善水利生态配套';
  } else if (hqPts + granaryPts < 10) {
    publicTip = '升级村口大队部与扩建/升级粮仓可冲击公共配套满分';
  }

  // ===== 维度 4：工坊与生产秩序（25 分）=====
  const workshopTypes = new Set(unlocked.filter((t) => WORKSHOP_KINDS.includes(t.kind)).map((t) => t.kind));
  const workshopPts = workshopTypes.size >= 3
    ? 11
    : workshopTypes.size === 2
      ? 8
      : workshopTypes.size === 1
        ? 5
        : 0;

  const hasThreshing = unlocked.some((t) => t.kind === 'threshing');
  const fieldScalePts = unlockedFields.length >= 3 ? 1 : 0;
  const agriOrderPts = (hasThreshing ? 2 : 0) + (hasOutpost ? 2 : 0) + fieldScalePts;

  const warnLine = (state && state.grainWarningLine) || 300;
  const grain = (state && state.grain) || 0;
  const starveTerms = (state && state.starveTerms) || 0;
  const foodPts = grain >= warnLine && starveTerms === 0 ? 5 : grain > 0 ? 2 : 0;

  const morale = (state && state.morale) || 0;
  const sickCount = villagers.filter((v) => (v.sickTerms || 0) > 0).length;
  const orderPts = morale >= 70 && sickCount === 0 ? 4 : morale >= 50 ? 2 : 0;

  const prodScore = Math.min(25, workshopPts + agriOrderPts + foodPts + orderPts);
  const prodDetail = `工坊 ${workshopPts}/11 · 农机田场 ${agriOrderPts}/5 · 粮安 ${foodPts}/5 · 秩序 ${orderPts}/4`;

  let prodTip = '工坊齐备、仓廪充实、社员齐心，生产秩序井然！';
  if (workshopTypes.size < 3) {
    prodTip = `已建成 ${workshopTypes.size}/3 类集体工坊（磨坊/榨油坊/竹编社），补齐加工链可拿满 11 分`;
  } else if (!hasThreshing || !hasOutpost) {
    prodTip = '配齐「晒谷石碾场」与「农机驿棚」规范晾晒农机秩序可各 +2 分';
  } else if (fieldScalePts < 1) {
    prodTip = '开垦至 3 块以上成片熟田可拿满耕作规模分';
  } else if (foodPts < 5) {
    prodTip = '保持余粮在警戒线以上、杜绝断粮可拿满粮安秩序分';
  } else if (orderPts < 4) {
    prodTip = '保持高士气（≥70）并避免社员带病劳作可拿满秩序分';
  }

  // 临渠水田增产映射
  const canalPaddyBonusMap = {};
  for (const t of unlocked) {
    if (t.kind === 'field') {
      const b = getCanalPaddyYieldBonus(state, t);
      if (b > 0) canalPaddyBonusMap[t.id] = b;
    }
  }

  const score = Math.max(0, Math.min(100, roadsScore + livingScore + publicScore + prodScore));
  const tierObj = resolveTier(score);

  return {
    score,
    tier: tierObj.id,
    tierLabel: tierObj.label,
    tierDesc: tierObj.desc,
    migrationBonus: tierObj.migrationBonus,
    reward: tierObj.reward,
    breakdown: [
      { id: 'roads', label: '道路连通与铺装', score: roadsScore, max: 25, detail: roadsDetail, tip: roadsTip },
      { id: 'living', label: '生活与卫生分区', score: livingScore, max: 25, detail: livingDetail, tip: livingTip },
      { id: 'public', label: '公共配套与水渠绿化', score: publicScore, max: 25, detail: publicDetail, tip: publicTip },
      { id: 'production', label: '工坊与生产秩序', score: prodScore, max: 25, detail: prodDetail, tip: prodTip }
    ],
    canteenDormBonusMap,
    canalPaddyBonusMap,
    stats: {
      totalRoads,
      stoneRoads,
      connectedCount,
      buildingCount: villageBuildings.length,
      dormsNearCanteen,
      dormsTotal: dorms.length,
      hygieneViolations,
      workshopTypeCount: workshopTypes.size,
      fieldCount: unlockedFields.length,
      canalOpen,
      facilityKindCount: facilityKinds.size,
      extraFacilityKinds,
      canalPaddyCount: Object.keys(canalPaddyBonusMap).length
    }
  };
}

/** 民房临食堂体力恢复加速查询（传 dormTileOrId 查单院，不传查全队平均加成） */
export function getDormCanteenRestBonus(state, dormTileOrId) {
  const evalRes = evaluateVillageScore(state);
  const map = evalRes.canteenDormBonusMap || {};
  if (dormTileOrId) {
    const id = typeof dormTileOrId === 'string' ? dormTileOrId : dormTileOrId.id;
    return map[id] || 0;
  }
  const ids = Object.keys(map);
  if (ids.length === 0) return 0;
  const covered = ids.filter((id) => map[id] > 0).length;
  return +(CANTEEN_DORM_REST_BONUS * (covered / ids.length)).toFixed(4);
}

/** 村容评比带来的自然迁入概率加成（0 / 0.04 / 0.08 / 0.14） */
export function getVillageMigrationBonus(state) {
  return evaluateVillageScore(state).migrationBonus;
}

/** 距离下一次季末村容评比还剩几个节气 */
export function getTermsUntilNextReview(state) {
  const idx = (((state && state.termIndex) || 0) % 24 + 24) % 24;
  for (const q of QUARTER_END_TERMS) {
    if (q >= idx) return q - idx;
  }
  return 24 - idx + QUARTER_END_TERMS[0];
}

/** 节气推进钩子：每逢季末（节气 5/11/17/23）评定村容并发放工分与声望奖励 */
export function onVillageScoreTermAdvance(state) {
  ensureVillageScoreState(state);
  const termIndex = (((state && state.termIndex) || 0) % 24 + 24) % 24;
  const evaluation = evaluateVillageScore(state);

  if (!QUARTER_END_TERMS.includes(termIndex)) {
    return { reviewed: false, evaluation, reward: null };
  }

  const nowTerm = state.totalTermsElapsed || 0;
  if (state.villageReview.lastReviewTerm === nowTerm && state.villageReview.reviewCount > 0) {
    return { reviewed: false, evaluation, reward: null };
  }

  const reward = evaluation.reward || { workpoints: 0, reputation: 0 };
  if (reward.workpoints > 0) {
    state.workpoints = (state.workpoints || 0) + reward.workpoints;
    state.seasonWorkpoints = (state.seasonWorkpoints || 0) + reward.workpoints;
  }
  if (reward.reputation > 0) {
    state.reputation = Math.min(100, (state.reputation ?? 55) + reward.reputation);
  }

  const term = getSolarTerm(termIndex);
  const record = {
    stamp: `${state.year || 1965}年 · ${term.name}`,
    season: term.season,
    termIndex,
    score: evaluation.score,
    tier: evaluation.tier,
    tierLabel: evaluation.tierLabel,
    workpoints: reward.workpoints,
    reputation: reward.reputation
  };

  state.villageReview.lastReviewTerm = nowTerm;
  state.villageReview.reviewCount += 1;
  state.villageReview.bestScore = Math.max(state.villageReview.bestScore || 0, evaluation.score);
  state.villageReview.history.unshift(record);
  if (state.villageReview.history.length > 16) {
    state.villageReview.history.length = 16;
  }

  const rewardStr = reward.workpoints > 0 || reward.reputation > 0
    ? `奖工分 +${reward.workpoints}、声望 +${reward.reputation}`
    : '继续整治村容争取下季上榜';

  if (evaluation.tier === 'hygiene_model' || evaluation.tier === 'red_flag_village' || state.villageReview.reviewCount === 1) {
    addChronicle(
      state,
      `季末村容评比：${evaluation.tierLabel}（${evaluation.score}分）`,
      `${record.stamp}公社村容检查组评定青禾村为「${evaluation.tierLabel}」（${evaluation.score}/100 分），${rewardStr}！`
    );
  }

  // offlineQuiet 模式下严禁弹窗、严禁覆盖 lastToast
  if (!state.offlineQuiet) {
    const hq = (state.tiles || []).find((t) => t.kind === 'hq');
    if (hq) {
      pushFeedback(state, {
        type: 'village_review',
        tileId: hq.id,
        text: `${evaluation.tierLabel} ${evaluation.score}分`,
        tone: evaluation.score >= 70 ? 'gold' : 'green'
      });
    }
    if (!state.activeModal) {
      state.lastToast = `季末村容评比揭晓：「${evaluation.tierLabel}」（${evaluation.score} 分），${rewardStr}！`;
    }
  }

  return {
    reviewed: true,
    evaluation,
    reward,
    record
  };
}

/** UI 渲染摘要 */
export function getVillageScoreSummary(state) {
  ensureVillageScoreState(state);
  const evaluation = evaluateVillageScore(state);
  const nextTerms = getTermsUntilNextReview(state);
  const nextQuarterIdx = QUARTER_END_TERMS.find((q) => q >= ((((state && state.termIndex) || 0) % 24 + 24) % 24)) ?? QUARTER_END_TERMS[0];
  const nextQuarterName = getSolarTerm(nextQuarterIdx).name;
  return {
    ...evaluation,
    tiers: VILLAGE_SCORE_TIERS,
    nextReviewInTerms: nextTerms,
    nextReviewTermName: nextQuarterName,
    bestScore: Math.max(state.villageReview.bestScore || 0, evaluation.score),
    reviewCount: state.villageReview.reviewCount || 0,
    history: [...state.villageReview.history]
  };
}
