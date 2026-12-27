import { STAGE1_TECHS } from '../../data/tech.js';
import { BUILDING_CATALOG } from '../../data/buildingCatalog.js';
import { GRID_CELL, getTerrainZone } from '../../data/terrainMath.js';
import {
  isBlueprintUnlocked,
  getPlacedCount,
  validatePlacement,
  recomputeSpatialSynergies
} from '../gridSystem.js';
import { getLegacyBonuses } from '../legacy.js';
import {
  addChronicle,
  pushFeedback,
  isIndoorActionReady,
  hasTech,
  hasUnlockedKind
} from './simCore.js';
import { getDormStats, getPopulationCap } from './villagerOps.js';
import { checkVictory } from './milestoneCheck.js';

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
    tile.synergies = {
      granary: false,
      livestock: false,
      research: false,
      threshing: false,
      market: false,
      kiln: false,
      tractor: false
    };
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

// ===== 农技研发、建筑升级、室内交互与工程落成 =====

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

export function completeTileProject(state, tile) {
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
  } else if (tile.kind === 'brick_kiln') {
    tile.diaryNote = '社办砖瓦窑点火投产！红砖青瓦源源出窑，16m 内建筑施工提速 +18%。';
    addChronicle(state, '社办砖瓦窑点火落成！', '红砖拱顶马蹄窑正式烧窑，16m 内村落基建施工进度提速 +18%！');
  } else if (tile.kind === 'tractor_station') {
    tile.diaryNote = '拖拉机农机站竣工启用！东方红拖拉机驶入田头，18m 内农田长势与产粮 +12%。';
    addChronicle(state, '拖拉机农机站落成！', '农机棚建成投用，18m 内农田机耕联作长势与产粮 +12%！');
  } else if (tile.soilType === 'terrace') {
    tile.diaryNote = '层叠梯田蜿蜒盘踞北岭，保水固土能力极强，旱涝保收！';
    addChronicle(state, '大兵团胜利：山地层叠梯田建成！', '社员们把北岭陡坡改造成了稳产梯田，水土保持与抗旱能力永久跃升！');
  } else if (tile.soilType === 'paddy') {
    tile.diaryNote = `新落成的「${tile.name}」水土丰润，种植水稻天然增产 +15%！`;
    addChronicle(state, `水田落成：${tile.name}`, '新开垦一块优质水田，极适合种植高产水稻与杂交水稻！');
  } else if (tile.kind !== 'field') {
    tile.diaryNote = tile.diaryNote || `新落成的「${tile.name}」已正式投入使用！`;
    addChronicle(state, `工程落成：${tile.name}`, `「${tile.name}」圆满竣工并投入运行！`);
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
