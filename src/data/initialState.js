// 第一阶段自由营造版：7 座核心初始建筑（含 2 座社员民房）+ 14 格村落土路 + 10 名社员（1965年 · 惊蛰）

import { GRID_CELL, gridToWorld } from './terrainMath.js';
import { BUILDING_CATALOG } from './buildingCatalog.js';
import { VILLAGER_ROSTER, cloneAppearance } from './villagerRoster.js';
import { recomputeSpatialSynergies } from '../engine/gridSystem.js';
import { ensureOrdersState } from '../engine/orders.js';
import { ensureSpecialtyState } from '../engine/specialties.js';
import { ensureProcessingState } from '../engine/processing.js';
import { ensureAutomationState } from '../engine/automation.js';
import { ensureVillageScoreState } from '../engine/villageScore.js';
import { ensureLegacyState } from '../engine/legacy.js';
import { ensureAlmanacState } from '../engine/solarFestivals.js';
import { ensureStoriesState } from '../engine/villagerStories.js';

const STARTER_PRESETS = [
  { stamina: 95, assignedTileId: 'B1' },
  { stamina: 92, assignedTileId: 'B1' },
  { stamina: 90, assignedTileId: null },
  { stamina: 88, assignedTileId: null },
  { stamina: 92, assignedTileId: 'B2' },
  { stamina: 90, assignedTileId: null },
  { stamina: 86, assignedTileId: null },
  { stamina: 86, assignedTileId: null },
  { stamina: 94, assignedTileId: null },
  { stamina: 88, assignedTileId: null }
];

export function createInitialVillagers() {
  return VILLAGER_ROSTER.slice(0, 10).map((entry, idx) => {
    const preset = STARTER_PRESETS[idx] || { stamina: 90, assignedTileId: null };
    return {
      id: `v${idx + 1}`,
      rosterId: entry.rosterId,
      name: entry.name,
      gender: entry.gender,
      ageGroup: entry.ageGroup,
      role: entry.role,
      tier: entry.tier,
      efficiency: entry.efficiency,
      bio: entry.bio,
      appearance: cloneAppearance(entry.appearance),
      stamina: preset.stamina,
      assignedTileId: preset.assignedTileId,
      workpoints: 0,
      sickTerms: 0
    };
  });
}

function makeStarterTile(id, typeId, gx, gz, rotStep, extra) {
  const cat = BUILDING_CATALOG[typeId];
  const wpos = gridToWorld(gx, gz, cat.w, cat.d, rotStep);
  return {
    id,
    type: typeId,
    kind: cat.kind,
    gx,
    gz,
    w: cat.w,
    d: cat.d,
    rotStep,
    worldX: wpos.x,
    worldZ: wpos.z,
    rotY: wpos.rotY,
    r: wpos.r,
    labelY: cat.labelY,
    enterable: Boolean(cat.enterable),
    movable: cat.movable !== false,
    demolishable: cat.demolishable !== false,
    maxWorkers: cat.maxWorkers,
    level: 1,
    ...extra
  };
}

export function createInitialTiles() {
  return [
    makeStarterTile('A1', 'hq', -7, -4, 0, {
      name: '村口大队部',
      fog: 'unlocked',
      movable: true,
      demolishable: false,
      diaryNote: '红星生产大队第三小队队部，自带 2 个值班床位。黑板报上写着“鼓足干劲，保住全队口粮底线”，墙角挂着生产大队工分账本。'
    }),
    makeStarterTile('A2', 'granary', -11, -3, 0, {
      name: '集体粮仓',
      fog: 'unlocked',
      movable: true,
      demolishable: true,
      diaryNote: '土坯瓦顶集体粮仓，当前存粮 460 斤，可为 14m 内周边农田提供 +6% 产粮加成。低于 300 斤警戒线会引发慌乱！'
    }),
    makeStarterTile('D1', 'dorm', -15, -3, 0, {
      name: '社员民房（西院）',
      fog: 'unlocked',
      diaryNote: '土坯瓦顶的社员民房，提供 4 个床位与 +10% 休整体力恢复；可招募新社员并升级为青砖瓦房院与二层小楼。'
    }),
    makeStarterTile('D2', 'dorm', -2, -4, 0, {
      name: '社员民房（东院）',
      fog: 'unlocked',
      diaryNote: '大队部旁的社员民房，提供 4 个床位；新建或升级民房腾出空床位后，每节气可自然迁入或花口粮立即招募新社员！'
    }),
    makeStarterTile('B1', 'field', -11, 2, 0, {
      name: '熟田一号（黑土）',
      fog: 'unlocked',
      soilType: 'loam',
      fertility: 76,
      moisture: 62,
      irrigated: false,
      cropId: 'wheat',
      cropProgress: 38,
      sownIdeal: true,
      synergies: { granary: true, livestock: false, research: false, threshing: false },
      diaryNote: '去年秋分播下的越冬小麦已返青抽节，芒种前后即可抢收，是全队度过春荒的头号口粮！'
    }),
    makeStarterTile('B2', 'field', -5, 2, 0, {
      name: '熟田二号（临村地）',
      fog: 'unlocked',
      soilType: 'loam',
      fertility: 52,
      moisture: 58,
      irrigated: false,
      cropId: null,
      cropProgress: 0,
      sownIdeal: false,
      synergies: { granary: false, livestock: false, research: false, threshing: false },
      diaryNote: '连年种粮地力已跌到 52。林秀兰提醒：今春不妨先播一茬「大豆绿肥」或施点农家肥，把地养肥再打高产粮！'
    }),
    makeStarterTile('C2', 'canal_sluice', 3, 0, 0, {
      name: '淤塞古渠水闸',
      fog: 'preview',
      movable: false,
      demolishable: false,
      projectName: '疏通古渠水闸',
      projectRequired: 110,
      projectProgress: 0,
      projectGrainCost: 40,
      unlockTargetName: '通水古渠（全村灌溉）',
      diaryNote: '早年淤塞的老引水渠水闸。一旦疏通，清澈溪水可灌溉古渠 12m 内所有农田，并解锁「优质水田」蓝图！'
    })
  ];
}

export function createInitialRoads() {
  // 14 格干净串联 A1 / A2 / B1 / B2 的初始乡村土路（与 5 座建筑零重叠）
  const coords = [
    [-10, 0], [-9, 0], [-8, 0], [-7, 0], [-6, 0], [-5, 0], [-4, 0],
    [-8, -1], [-8, -2],
    [-9, 1], [-6, 1], [-6, 2], [-6, 3], [-4, 1]
  ];
  return coords.map(([gx, gz]) => ({
    gx,
    gz,
    kind: 'dirt',
    worldX: (gx + 0.5) * GRID_CELL,
    worldZ: (gz + 0.5) * GRID_CELL
  }));
}

export function createInitialState() {
  const state = {
    year: 1965,
    termIndex: 2, // 惊蛰开局
    dayInTerm: 1,
    totalTermsElapsed: 0,
    speed: 1, // 0 = 暂停, 1 = 1x, 2 = 2x
    autoPause: true,

    // 核心资源
    grain: 460,
    grainCap: 2000,
    grainWarningLine: 300,
    workpoints: 0,
    seasonWorkpoints: 0,
    seasonGrainHarvested: 0,
    morale: 76,
    reputation: 55,
    manure: 3,

    // 软失败与统计
    starveTerms: 0,
    rescueCount: 0,
    safeHarvestStreak: 0,
    quotaMultiplier: 1.0,
    selfPlotPausedTerms: 0,
    redFlags: 0,
    hybridRiceHarvested: 0,
    terraceUnlocked: false,
    terraceEventDone: false,
    hadSickThisSeason: false,
    weather: '晴暖',
    droughtActive: false,

    // 方案 C：劳动竞赛状态
    contest: {
      active: false,
      targetTileId: null,
      remainingTerms: 0,
      cooldownTerms: 0,
      usedCount: 0
    },

    // 已解锁科技与建筑等级（支持任意动态 ID 升至 Lv.3）
    techs: [],
    buildingLevels: { A1: 1, A2: 1, D1: 1, D2: 1 },
    indoorCooldowns: {},

    // 7 座初始建筑 + 14 格道路 + 10 名社员（7 名闲置待命，人口 10/10）
    tiles: createInitialTiles(),
    roads: createInitialRoads(),
    nextEntitySeq: 10,
    nextVillagerSeq: 11,
    lastRecruitTerm: -99,
    villagers: createInitialVillagers(),
    selectedTileId: 'B2',

    // 引导与事件
    triggeredEvents: [],
    activeModal: null, // { kind: 'event' | 'settlement' | 'rescue' | 'victory', payload }
    victoryAchieved: false,
    freePlayAfterVictory: false,

    // 3D/UI 飘字反馈队列
    recentFeedback: [],
    feedbackSeq: 0,

    // 村志记录
    chronicle: [
      {
        stamp: '1965年 · 惊蛰',
        title: '红星生产大队第三小队开账',
        text: '老队长陈大柱翻开新账本：眼下村头有大队部、粮仓、东西两院社员民房、两块熟田和淤塞古渠，10 名社员刚好住满，7 人正待命！打开底栏「营造」自由开垦熟田、建畜圈或加盖/升级民房扩员，再给熟田二号（B2）养养地力！'
      }
    ],
    lastToast: '1965年惊蛰开局：点击底栏「营造」自由规划村落与民房，或点选 B2 熟田播下大豆绿肥！'
  };

  recomputeSpatialSynergies(state);
  ensureOrdersState(state);
  ensureSpecialtyState(state);
  ensureProcessingState(state);
  ensureAutomationState(state);
  ensureVillageScoreState(state);
  ensureLegacyState(state);
  ensureAlmanacState(state);
  ensureStoriesState(state);
  return state;
}
