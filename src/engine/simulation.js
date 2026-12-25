import { DAYS_PER_TERM, getSolarTerm, isWinterTerm } from '../data/solarTerms.js';
import { CROPS, getUnlockedCrops } from '../data/crops.js';
import { STAGE1_TECHS } from '../data/tech.js';
import { STAGE1_EVENTS } from '../data/events.js';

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

export function getGrainForecast(state) {
  const contestMult = state.contest && state.contest.active ? 1.15 : 1.0;
  const quotaMult = state.quotaMultiplier || 1.0;
  const burnPerTerm = Math.round(90 * contestMult * quotaMult);
  const runwayTerms = +(state.grain / Math.max(1, burnPerTerm)).toFixed(1);
  return { burnPerTerm, runwayTerms };
}

export function isIndoorActionReady(state, kind, tileId) {
  return ((state.indoorCooldowns && state.indoorCooldowns[`${kind}_${tileId || ''}`]) || 0) <= state.totalTermsElapsed;
}

export function hasTech(state, techId) {
  return state.techs.includes(techId);
}

export function isTileUnlocked(state, tileId) {
  const t = state.tiles.find((x) => x.id === tileId);
  return Boolean(t && t.fog === 'unlocked');
}

export function getUnlockedFields(state) {
  return state.tiles.filter((t) => t.kind === 'field' && t.fog === 'unlocked');
}

export function isCanalUnlocked(state) {
  return isTileUnlocked(state, 'C2');
}

export function getMilestones(state) {
  const fields = getUnlockedFields(state).length;
  const canal = isCanalUnlocked(state);
  const d1Unlocked = isTileUnlocked(state, 'D1');
  return [
    {
      id: 'grain_safe',
      title: '守住口粮底线',
      detail: `连续 2 季无返销粮（${state.safeHarvestStreak}/2）且存粮 ≥ 1,500 斤（当前 ${Math.floor(state.grain)}）`,
      done: state.safeHarvestStreak >= 2 && state.grain >= 1500
    },
    {
      id: 'reclaim_canal',
      title: '拓荒固本通古渠',
      detail: `已开垦熟田/梯田 ≥ 5 块（${fields}/5）且疏通 C2 古渠（${canal ? '已通水' : '未通水'}）`,
      done: fields >= 5 && canal
    },
    {
      id: 'hybrid_rice',
      title: '良种革命 · 杂交水稻',
      detail: `在试验田研发并收获至少 1 季三系杂交水稻（已收 ${state.hybridRiceHarvested} 季）`,
      done: state.hybridRiceHarvested >= 1
    },
    {
      id: 'red_flag',
      title: '集体荣光 · 红旗或梯田',
      detail: `获得至少 1 面流动红旗（${state.redFlags}）或建成 D1 层叠梯田（${d1Unlocked ? '已建成' : '未建成'}）`,
      done: state.redFlags >= 1 || d1Unlocked
    }
  ];
}

export function getGuideStep(state) {
  const c1 = state.tiles.find((t) => t.id === 'C1');
  const b2 = state.tiles.find((t) => t.id === 'B2');
  const c2 = state.tiles.find((t) => t.id === 'C2');
  const d2 = state.tiles.find((t) => t.id === 'D2');

  if (c1 && c1.fog !== 'unlocked' && getTileWorkers(state, 'C1').length === 0 && c1.projectProgress === 0) {
    return {
      step: 1,
      title: '步骤 1/6 · 开荒扩田',
      text: '点选地图上的「C1 西坡灌木荒地」，从右侧账本指派 2–3 名闲置青壮开始人力开荒！',
      focusTileId: 'C1'
    };
  }
  if (b2 && !b2.cropId) {
    return {
      step: 2,
      title: '步骤 2/6 · 绿肥养地',
      text: '点开「B2 熟田二号」农活日记，种下「大豆绿肥」（或施农家肥）把偏瘦的土壤地力养起来。',
      focusTileId: 'B2'
    };
  }
  if (state.contest.usedCount === 0) {
    return {
      step: 3,
      title: '步骤 3/6 · 劳动竞赛冲刺',
      text: '在底栏切到「劳动竞赛」或右侧农活日记中，对开荒/麦收地块开启一次【劳动竞赛】，体验效率 +35% 的冲刺感！',
      focusTileId: c1 && c1.fog !== 'unlocked' ? 'C1' : 'B1'
    };
  }
  if (c2 && c2.fog !== 'unlocked') {
    return {
      step: 4,
      title: '步骤 4/6 · 疏通古渠抗旱',
      text: '夏季伏旱将至！抓紧派人疏通「C2 淤塞古渠」，为周边农田提供永久灌溉覆盖并显露东洼苇滩。',
      focusTileId: 'C2'
    };
  }
  if (d2 && d2.fog !== 'unlocked') {
    return {
      step: 5,
      title: '步骤 5/6 · 修缮农技试验田',
      text: '派人修缮「D2 赤脚农技试验田」，让林秀兰带队攻关矮秆小麦与「三系杂交水稻」！',
      focusTileId: 'D2'
    };
  }
  if (!state.victoryAchieved) {
    return {
      step: 6,
      title: '步骤 6/6 · 冲击阶段跃迁（1978 大包干）',
      text: '在「土法农技」攻关三系杂交水稻、开垦 5 块良田、攒足 1,500 斤集体存粮，迎接时代转折！',
      focusTileId: 'D2'
    };
  }
  return {
    step: 7,
    title: '第一阶段已圆满达成',
    text: '红星三小队已昂首迈向 1979 联产承包新时代！你可继续自由经营或开启新档。',
    focusTileId: 'A1'
  };
}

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
    // 农技试验田优先林秀兰，畜圈优先周老栓，其余按体力与效率排序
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
  const priorityOrder = [
    // 第一轮：优先给空岗熟田、在建工程、畜圈各派 1 人保证不停工
    ...eligible.filter((t) => t.fog === 'unlocked' && t.kind === 'field'),
    ...eligible.filter((t) => t.fog === 'preview'),
    ...eligible.filter((t) => t.fog === 'unlocked' && (t.kind === 'livestock' || t.kind === 'research' || t.kind === 'self_plot'))
  ];

  let assigned = 0;
  for (const tile of priorityOrder) {
    if (getIdleVillagers(state).length === 0) break;
    if (getTileWorkers(state, tile.id).length === 0) {
      if (quickAssignToTile(state, tile.id).ok) assigned += 1;
    }
  }

  // 第二轮：将剩余闲置劳力依次补满在建工程与熟田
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
    return { ok: false, msg: '农家肥不足，请派人照看「A3 集体畜圈」积肥' };
  }
  state.manure -= 1;
  tile.fertility = Math.min(100, tile.fertility + 18);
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
  tile.moisture = Math.min(100, tile.moisture + 24);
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
    state.tiles.forEach((t) => {
      if (t.kind === 'field') t.irrigated = true;
    });
  }

  addChronicle(state, `土法农技突破：${tech.name}`, tech.effectText);
  state.lastToast = `研发成功：${tech.name}！`;
  return { ok: true, msg: state.lastToast };
}

// 核心建筑 Lv.1 → Lv.2 → Lv.3 形态蜕变与增益配置
export const BUILDING_UPGRADES = {
  A1: [
    null,
    { name: '二层村委小楼 + 供销代销点', costGrain: 200, costWorkpoints: 200, desc: '升级为二层青砖村委楼与供销门市：全队效率 +12%，声望 +10！' },
    { name: '乡村振兴数字与直播中心', costGrain: 360, costWorkpoints: 380, desc: '蜕变为现代新中式数字展厅：全队效率再 +18%，士气与声望大幅提升！' }
  ],
  A2: [
    null,
    { name: '青砖防潮大粮库', costGrain: 180, costWorkpoints: 180, desc: '土坯筒仓升级为青砖天窗大粮库：储粮容量提升至 3,600 斤！' },
    { name: '波纹钢板立筒仓群与冷链月台', costGrain: 340, costWorkpoints: 360, desc: '升级为现代金属钢板筒仓群：储粮容量跃升至 6,500 斤！' }
  ],
  A3: [
    null,
    { name: '红砖养殖场 + 户用沼气池', costGrain: 180, costWorkpoints: 180, desc: '新增绿色圆形沼气池穹顶：积肥速度 +60%，立即赠农家肥 +2！' },
    { name: '现代生态循环种养牧场', costGrain: 340, costWorkpoints: 360, desc: '升级为双沼气罐恒温生态牧场：积肥翻倍，全队熟田地力 +10！' }
  ],
  D2: [
    null,
    { name: '青砖钢架玻璃农业科技屋', costGrain: 220, costWorkpoints: 240, desc: '竹木拱棚升级为钢架玻璃温室与气象百叶箱：全队作物单产 +12%！' },
    { name: '物联网数字农业中枢（配无人机坪）', costGrain: 400, costWorkpoints: 460, desc: '蜕变为光伏智慧温室与屋顶无人机起降中枢：全队单产 +25%，全局抗旱保墒！' }
  ]
};

export function getNextBuildingUpgrade(state, tileId) {
  const list = BUILDING_UPGRADES[tileId];
  if (!list) return null;
  const lv = (state.buildingLevels && state.buildingLevels[tileId]) || 1;
  return list[lv] ? { nextLevel: lv + 1, ...list[lv] } : null;
}

export function upgradeBuilding(state, tileId) {
  const tile = state.tiles.find((t) => t.id === tileId);
  const info = getNextBuildingUpgrade(state, tileId);
  if (!tile || !info) return { ok: false, msg: '该建筑已达当前最高形态' };
  if (tile.fog !== 'unlocked') return { ok: false, msg: '请先修缮解锁该建筑后再升级' };
  if (state.grain < info.costGrain) return { ok: false, msg: `集体口粮不足（需 ${info.costGrain} 斤）` };
  if (state.workpoints < info.costWorkpoints) return { ok: false, msg: `累计工分不足（需 ${info.costWorkpoints} 分）` };

  state.grain -= info.costGrain;
  state.workpoints -= info.costWorkpoints;
  if (!state.buildingLevels) state.buildingLevels = { A1: 1, A2: 1, A3: 1, D2: 1 };
  state.buildingLevels[tileId] = info.nextLevel;
  tile.name = `${info.name}（Lv.${info.nextLevel}）`;

  if (tileId === 'A1') {
    state.reputation = Math.min(100, state.reputation + 12);
    state.morale = Math.min(100, state.morale + 10);
  } else if (tileId === 'A2') {
    const techBonus = hasTech(state, 'granary_expand') ? 1500 : 0;
    const targetCap = (info.nextLevel === 2 ? 3600 : 6500) + techBonus;
    state.grainCap = Math.max(state.grainCap, targetCap);
  } else if (tileId === 'A3') {
    state.manure += 2;
    if (info.nextLevel === 3) {
      state.tiles.forEach((t) => {
        if (t.kind === 'field' && t.fog === 'unlocked') t.fertility = Math.min(100, t.fertility + 10);
      });
    }
  } else if (tileId === 'D2' && info.nextLevel === 3) {
    state.tiles.forEach((t) => {
      if (t.kind === 'field') t.irrigated = true;
    });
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

  if (kind === 'indoor_feed_ox') {
    const a3 = state.tiles.find((t) => t.id === 'A3');
    if (a3) a3.oxHealth = 100;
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
    state.lastToast = tileId === 'A2'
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
    checkFogUnlocks(state);
    checkVictory(state);
    return { ok: true, msg: resultText };
  }

  // settlement / rescue / victory confirm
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

  const d2Lv = (state.buildingLevels && state.buildingLevels.D2) || 1;
  const fTechHouse = d2Lv === 3 ? 1.25 : d2Lv === 2 ? 1.12 : 1.0;
  if (d2Lv === 2) tags.push('农技屋+12%');
  else if (d2Lv === 3) tags.push('农技屋+25%');

  const total = Math.round(crop.baseYield * fFertility * fMoisture * fTiming * fPaddy * fMorale * fTechHouse);
  return { total, tags };
}

export function computeCropYield(state, tile, crop) {
  return computeCropYieldBreakdown(state, tile, crop).total;
}

function checkFogUnlocks(state) {
  const unlockedFieldCount = getUnlockedFields(state).length;
  const canalOpen = isCanalUnlocked(state);

  state.tiles.forEach((t) => {
    if (t.fog !== 'shrouded') return;
    if (t.requiresTile === 'C2' && canalOpen) {
      t.fog = 'preview';
      addChronicle(state, '晨雾散开：发现东洼苇滩', '古渠通水排涝后，东侧肥沃苇滩（C3）已显露轮廓，开垦后极适合种植三系杂交水稻！');
    }
    if (t.requiresUnlockedFields && unlockedFieldCount >= t.requiresUnlockedFields) {
      t.fog = 'preview';
      addChronicle(state, '晨雾散开：公社土路驿口', '全队熟田已初具规模！东南方向公社土路驿口（D3）显露轮廓，修通后可打机井、申请手扶拖拉机！');
    }
  });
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
      '红星三小队守住了口粮底线、修通古渠、育成三系杂交水稻并荣获集体荣光。老队长陈大柱合上泛黄账本，儿子陈建国正准备按下红手印，迈向充满活力的 80 年代单干与自由市！'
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
  const a1Lv = (state.buildingLevels && state.buildingLevels.A1) || 1;
  if (a1Lv >= 2) mult += 0.12;
  if (a1Lv >= 3) mult += 0.18;
  const livestock = state.tiles.find((t) => t.id === 'A3');
  if (livestock && livestock.oxHealth >= 60) mult += 0.10;
  if (state.morale >= 85) mult += 0.10;
  else if (state.morale < 35) mult -= 0.15;
  if (state.grain <= 0) mult -= 0.25; // 饥饿减产
  return Math.max(0.45, mult);
}

export function tickDay(state, rng = Math.random) {
  if (state.activeModal) return;

  const term = getSolarTerm(state.termIndex);
  const globalMult = getGlobalEfficiencyMultiplier(state);
  const staminaCostScale = hasTech(state, 'iron_tools') ? 0.85 : 1.0;

  // 1. 每日基础口粮消耗（全队10人基准：90 斤/节气 = 6 斤/日）
  const contestGrainMult = state.contest.active ? 1.15 : 1.0;
  const dailyGrainEat = (90 / DAYS_PER_TERM) * contestGrainMult * state.quotaMultiplier;
  state.grain = Math.max(0, state.grain - dailyGrainEat);

  // 预检缺粮停工工程（供社员体力回气判断使用）
  const stalledPreviewIds = new Set();
  const tractorBonus = hasTech(state, 'tractor') ? 1.45 : 1.0;
  state.tiles.forEach((tile) => {
    if (tile.fog !== 'preview') return;
    const workers = getTileWorkers(state, tile.id);
    if (workers.length === 0) return;
    const workerPower = workers.reduce((sum, w) => sum + w.efficiency * (w.stamina < 25 ? 0.6 : 1.0), 0);
    const isContestTarget = state.contest.active && state.contest.targetTileId === tile.id;
    const contestBoost = isContestTarget ? 1.35 : 1.0;
    const delta = workerPower * 1.65 * globalMult * contestBoost * tractorBonus;
    const grainNeeded = (delta / tile.projectRequired) * (tile.projectGrainCost || 0);
    if (state.grain < grainNeeded * 0.5) {
      stalledPreviewIds.add(tile.id);
    }
  });

  // 2. 社员体力与休养更新
  state.villagers.forEach((v) => {
    if (v.sickTerms > 0) {
      v.stamina = Math.min(100, v.stamina + 4.5);
      return;
    }
    if (!v.assignedTileId) {
      v.stamina = Math.min(100, v.stamina + 5.5);
      return;
    }
    const tile = state.tiles.find((t) => t.id === v.assignedTileId);
    if (!tile) {
      v.assignedTileId = null;
      return;
    }

    const isFallowField = tile.fog === 'unlocked' && tile.kind === 'field' && !tile.cropId;
    const isWinterPausedField =
      tile.fog === 'unlocked' &&
      tile.kind === 'field' &&
      Boolean(tile.cropId && CROPS[tile.cropId] && isWinterTerm(state.termIndex) && !CROPS[tile.cropId].isWinterHardy);
    const isGrainStalledProject = tile.fog === 'preview' && stalledPreviewIds.has(tile.id);

    // 休耕田、冬闲停长田或因缺粮停工工程不扣体力，缓慢恢复 +2.0/日
    if (isFallowField || isWinterPausedField || isGrainStalledProject) {
      v.stamina = Math.min(100, v.stamina + 2.0);
      return;
    }

    const isProject = tile.fog === 'preview';
    const isContestTarget = state.contest.active && state.contest.targetTileId === tile.id;
    let drain = isProject ? 1.85 : 1.15;
    if (isContestTarget) drain *= 1.4;
    drain *= staminaCostScale;

    v.stamina = Math.max(5, v.stamina - drain);

    // 每日工分累积（自留地不计集体工分）
    if (tile.kind !== 'self_plot') {
      const basePts = isProject ? 12 : 8;
      const pts = (basePts / DAYS_PER_TERM) * (isContestTarget ? 1.2 : 1.0);
      v.workpoints += pts;
      state.workpoints += pts;
      state.seasonWorkpoints += pts;
    }

    // 极低体力病倒风险
    if (v.stamina < 18 && rng() < 0.05) {
      v.sickTerms = 1;
      v.assignedTileId = null;
      state.hadSickThisSeason = true;
      state.lastToast = `${v.name} 过度劳累病倒，已回村休养 1 个节气！`;
    }
  });

  // 3. 各地块每日实时演进
  state.tiles.forEach((tile) => {
    if (tile.fog === 'shrouded') return;
    const workers = getTileWorkers(state, tile.id);
    const isContestTarget = state.contest.active && state.contest.targetTileId === tile.id;
    const contestBoost = isContestTarget ? 1.35 : 1.0;

    // 计算有效劳力总和
    const workerPower = workers.reduce((sum, w) => {
      const fatigueMult = w.stamina < 25 ? 0.6 : 1.0;
      return sum + w.efficiency * fatigueMult;
    }, 0);

    // 3a. 轮廓预览态：推进开荒/修渠/修梯田/育种棚工程
    if (tile.fog === 'preview' && workerPower > 0) {
      const delta = (workerPower * 1.65 * globalMult * contestBoost * tractorBonus);
      // 按进度比例消耗工程口粮
      const grainNeeded = (delta / tile.projectRequired) * (tile.projectGrainCost || 0);
      if (state.grain >= grainNeeded * 0.5) {
        tile.grainStalled = false;
        state.grain = Math.max(0, state.grain - grainNeeded);
        tile.projectProgress = Math.min(tile.projectRequired, tile.projectProgress + delta);

        if (tile.projectProgress >= tile.projectRequired) {
          completeTileProject(state, tile);
        }
      } else if (!tile.grainStalled) {
        tile.grainStalled = true;
        state.lastToast = `缺粮停工：「${tile.name}」因集体口粮不足暂时停工，请先保障口粮！`;
      }
      return;
    }

    // 3b. 畜圈：产农家肥（接入 A3 建筑等级倍率）
    if (tile.kind === 'livestock') {
      let rate = workerPower > 0 ? 4.8 * workerPower : 1.0;
      const a3Lv = (state.buildingLevels && state.buildingLevels.A3) || 1;
      rate *= (a3Lv === 3 ? 2.0 : a3Lv === 2 ? 1.6 : 1.0);
      tile.manureProgress += rate;
      if (tile.manureProgress >= 100) {
        tile.manureProgress -= 100;
        state.manure += 1;
        state.lastToast = '集体畜圈沤肥成熟：农家肥 +1 份！';
        pushFeedback(state, { type: 'manure', tileId: tile.id, text: '+1份 农家肥', tone: 'fert' });
      }
      return;
    }

    // 3c. 微型自留地：补充家庭口粮与士气
    if (tile.kind === 'self_plot') {
      if (state.selfPlotPausedTerms > 0 || workerPower <= 0) return;
      tile.harvestProgress += 2.6 * workerPower;
      if (tile.harvestProgress >= 100) {
        tile.harvestProgress -= 100;
        state.grain = Math.min(state.grainCap, state.grain + 58);
        state.morale = Math.min(100, state.morale + 2);
        state.lastToast = '微型自留地喜收杂粮鲜菜：口粮 +58 斤，士气 +2！';
      }
      return;
    }

    // 3d. 已解锁农技试验田（D2）：驻守社员产出科研工分
    if (tile.kind === 'research' && tile.fog === 'unlocked') {
      if (workerPower > 0) {
        const hasTechWorker = workers.some((w) => w.tier === 'tech');
        const researchPts = workerPower * 1.4 * (hasTechWorker ? 1.5 : 1.0);
        state.workpoints += researchPts;
        state.seasonWorkpoints += researchPts;
      }
      return;
    }

    // 3e. 已开垦熟田/水田/梯田
    if (tile.kind === 'field' && tile.fog === 'unlocked') {
      // 墒情蒸发与灌溉维持（按作物需水系数区分蒸发速度）
      let evap = (term.evap / DAYS_PER_TERM) * (state.droughtActive ? 1.55 : 1.0);
      evap *= (tile.cropId && CROPS[tile.cropId] ? CROPS[tile.cropId].waterNeed : 0.7);
      if (tile.irrigated) evap *= 0.4;
      if (tile.soilType === 'terrace') evap *= 0.7;
      if (hasTech(state, 'diesel_well')) evap *= 0.6;
      tile.moisture = Math.max(5, tile.moisture - evap);

      // 灌溉设施缓慢补水
      if (tile.irrigated && tile.moisture < 68) {
        tile.moisture = Math.min(72, tile.moisture + 0.65);
      }
      if (hasTech(state, 'diesel_well') && tile.moisture < 75) {
        tile.moisture = Math.min(78, tile.moisture + 0.55);
      }
      // 驻守社员顺手松土保墒
      if (workerPower > 0 && tile.moisture < 50) {
        tile.moisture = Math.min(60, tile.moisture + 0.55 * workerPower);
      }

      // 作物生长
      if (tile.cropId) {
        const crop = CROPS[tile.cropId];
        const winterPause = isWinterTerm(state.termIndex) && !crop.isWinterHardy;
        if (!winterPause) {
          const basePerDay = 100 / (crop.growthTerms * DAYS_PER_TERM);
          const careBoost = 0.65 + Math.min(1.1, workerPower * 0.42);
          const waterPenalty = tile.moisture < 28 ? 0.6 : 1.0;
          tile.cropProgress = Math.min(
            100,
            tile.cropProgress + basePerDay * careBoost * globalMult * contestBoost * waterPenalty
          );

          if (tile.cropProgress >= 100) {
            harvestField(state, tile);
          }
        }
      }
    }
  });

  // 4. 日历推进
  state.dayInTerm += 1;
  if (state.dayInTerm > DAYS_PER_TERM) {
    state.dayInTerm = 1;
    advanceTerm(state, rng);
  }
}

function completeTileProject(state, tile) {
  tile.fog = 'unlocked';
  tile.name = tile.unlockTargetName || tile.name;
  tile.projectProgress = tile.projectRequired;
  tile.grainStalled = false;

  if (tile.kind === 'canal' || tile.kind === 'outpost') {
    tile.maxWorkers = 0;
  }

  if (tile.id === 'C2') {
    state.tiles.forEach((t) => {
      if (['B1', 'B2', 'C1', 'C3'].includes(t.id)) {
        t.irrigated = true;
        t.moisture = Math.min(100, t.moisture + 25);
      }
    });
    tile.diaryNote = '清澈溪水顺着古渠哗哗流入田间！周边四块农田已获永久灌溉覆盖，抗旱能力大幅提升。';
    addChronicle(state, '水利工程完工：古渠通水！', '淤塞多年的古渠重焕生机，周边熟田全部通水抗旱，东侧低洼苇滩（C3）同步显露轮廓！');
  } else if (tile.id === 'D2') {
    tile.diaryNote = '育种棚修葺一新！林秀兰已在底栏「土法农技」中列出矮秆小麦与三系杂交水稻攻关清单。';
    addChronicle(state, '赤脚农技试验田落成！', '育种试验基地正式运转，快去底栏「土法农技」带领林秀兰攻关良种革命吧！');
  } else if (tile.id === 'D3') {
    tile.diaryNote = '土路已连通公社！现在可以在「土法农技」中申报机井抽水站与东方红手扶拖拉机。';
    addChronicle(state, '公社土路驿口贯通！', '打通对外交通，解锁机电排灌机井与手扶拖拉机研发资格。');
  } else if (tile.id === 'D1') {
    tile.diaryNote = '层叠梯田蜿蜒盘踞北岭，保水固土能力极强，旱涝保收！';
    addChronicle(state, '大兵团胜利：层叠梯田建成！', '社员们把北岭陡坡改造成了稳产梯田，水土保持与抗旱能力永久跃升！');
  } else {
    tile.diaryNote = `新开垦的「${tile.name}」黑土松软、肥力充沛，快在上方选好作物抢抓农时播种！`;
    addChronicle(state, `开荒捷报：${tile.name}落成`, `迷雾散去，全队新增一块高肥力耕地！`);
  }

  // 若竞赛目标完工，提前结束本次竞赛保留剩余士气
  if (state.contest.active && state.contest.targetTileId === tile.id) {
    state.contest.active = false;
    state.contest.targetTileId = null;
    state.contest.remainingTerms = 0;
  }

  // 非农田工程完工后自动释放社员
  if (tile.kind !== 'field') {
    state.villagers.forEach((v) => {
      if (v.assignedTileId === tile.id) v.assignedTileId = null;
    });
  }

  state.reputation = Math.min(100, state.reputation + 5);
  state.lastToast = `工程完工！迷雾消散，已解锁「${tile.name}」。`;
  pushFeedback(state, { type: 'project', tileId: tile.id, text: '落成!', tone: 'gold' });
  checkFogUnlocks(state);
  checkVictory(state);
}

export function harvestField(state, tile) {
  const crop = CROPS[tile.cropId];
  if (!crop) return 0;

  const yieldAmount = computeCropYield(state, tile, crop);
  state.grain = Math.min(state.grainCap, state.grain + yieldAmount);
  state.seasonGrainHarvested += yieldAmount;
  tile.fertility = Math.max(15, Math.min(100, tile.fertility + crop.fertilityDelta));

  pushFeedback(state, { type: 'harvest', tileId: tile.id, text: `+${yieldAmount}斤`, tone: 'grain' });

  if (crop.id === 'hybrid_rice') {
    state.hybridRiceHarvested += 1;
    if (state.hybridRiceHarvested === 1) {
      addChronicle(state, '良种里程碑：三系杂交水稻首获丰收！', `「${tile.name}」单块爆收 ${yieldAmount} 斤东方魔稻，全村老少围在晒谷场欢呼雀跃！`);
    }
  }

  const fertNote = crop.fertilityDelta > 0
    ? `土壤地力恢复 +${crop.fertilityDelta}`
    : `地力 ${crop.fertilityDelta}`;
  let toastMsg = `「${tile.name}」喜收 ${crop.shortName} ${yieldAmount} 斤（${fertNote}）！`;

  // 自动连播（若当前节气允许且非冬闲禁种作物）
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
    // 次年恢复指标倍率（若去年曾领返销粮）
    if (state.quotaMultiplier > 1.0 && state.safeHarvestStreak >= 1) {
      state.quotaMultiplier = 1.0;
    }
  }

  const term = getSolarTerm(state.termIndex);

  // 病员休养倒计时
  state.villagers.forEach((v) => {
    if (v.sickTerms > 0) v.sickTerms -= 1;
  });

  if (state.selfPlotPausedTerms > 0) {
    state.selfPlotPausedTerms -= 1;
  }

  // 集体畜圈老黄牛健康度随照看情况缓步变化
  const a3 = state.tiles.find((t) => t.id === 'A3');
  if (a3 && typeof a3.oxHealth === 'number') {
    const oxDelta = getTileWorkers(state, 'A3').length > 0 ? 4 : -6;
    a3.oxHealth = Math.max(30, Math.min(100, a3.oxHealth + oxDelta));
  }

  // 劳动竞赛与冷却倒计时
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

  // 天气检定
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

  // 关键节气节点农谚提示
  if (term.keyNode) {
    state.lastToast = `节气节点【${term.keyNode}】${term.name}：${term.proverb}`;
  }

  // 盛夏潮热损耗（夏至~立秋）：未研发防潮扩容且存粮超 600 斤时轻微霉损
  if (state.termIndex >= 9 && state.termIndex <= 12 && !hasTech(state, 'granary_expand') && state.grain > 600) {
    const spoil = Math.round((state.grain - 600) * 0.03);
    if (spoil > 0) {
      state.grain = Math.max(0, state.grain - spoil);
      state.lastToast = `盛夏防潮预警：粮仓未完成防潮扩容，存粮受潮损耗 ${spoil} 斤！`;
    }
  }

  // 口粮警戒与软失败兜底检定
  if (state.grain <= 0) {
    state.starveTerms += 1;
    state.morale = Math.max(15, state.morale - 12);
    if (state.starveTerms >= 1) {
      // 触发软失败兜底：返销粮救济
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

  // 秋分 (15) 与 大寒 (23) 赛季工分结算与流动红旗评定
  if (state.termIndex === 15 || state.termIndex === 23) {
    runSeasonSettlement(state, term.name);
    return;
  }

  // 脚本事件与时代事件检定
  // 1. 第 1 年小暑脚本旱情警报（若古渠未通水）
  if (state.termIndex === 10 && !state.triggeredEvents.includes('scripted_drought') && !isCanalUnlocked(state)) {
    state.triggeredEvents.push('scripted_drought');
    state.droughtActive = true;
    state.weather = '旱情吃紧';
    openModal(state, 'event', { eventId: 'scripted_drought' });
    return;
  }

  // 2. 修梯田运动（熟田 >= 3 或 第 2 年惊蛰触发）
  if (
    !state.triggeredEvents.includes('terrace_campaign') &&
    (getUnlockedFields(state).length >= 3 || (state.year >= 1966 && state.termIndex === 2))
  ) {
    state.triggeredEvents.push('terrace_campaign');
    openModal(state, 'event', { eventId: 'terrace_campaign' });
    return;
  }

  // 3. 第 2 年起中期历史农事事件（芒种双抢突击、大暑暴雨防霉护粮）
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

  // 4. 随机事件（避开新手期第1年前半，且受濒危保护）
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

function runSeasonSettlement(state, termName) {
  // 秋分/大寒节日休整：全队未病倒社员恢复 +15 体力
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

  // 重置半年度统计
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
