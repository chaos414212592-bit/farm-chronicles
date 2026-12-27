// 离线出工结算：队长不在时，社员照常按节令出工（安静模式推进 tickDay）
//
// 时间折算说明：
// - 在线时 app.js 每 600ms 推进 1 个游戏日（1x 档；2x/4x 档每 600ms 推进 2/4 日）。
// - 离线时不按在线档位折算（8 小时在线 1x ≈ 133 年，显然不合理），而是按
//   「离线 1 分钟 = 1 个游戏日」的慢节奏折算，即在线 1x 节奏的 1/100。
// - 真实离线时长封顶 8 小时 → 最多 480 个游戏日（32 个节气），并另设 tick 上限
//   与耗时预算（默认 180ms），保证读档时结算不卡顿。
//
// 规则：
// - 推进期间不弹任何弹窗：时代/随机事件自动选「最稳妥」选项（对克隆存档逐个试算，
//   资源损失最小者胜出，平局取排第一的选项）；季度结算、返销粮等通知自动合上账本。
// - 离线期间不发生人口流失；口粮不跌破保底线（离开时存粮与警戒线的较小值，至少 1 斤）。
// - 离线效率 60%：田间收成与工分只入账 60%，差额记入 state.offline.pendingBonus，
//   玩家回来后可「队长亲自督工」花少量工分补齐到 100%。
//
// 供 @orders / @talent 的钩子：模拟期间 state.offlineQuiet === true（结束后删除），
// 你们在 tickDay / 节气推进里新增的弹窗逻辑可据此改为静默处理。

import {
  tickDay,
  resolveEventChoice,
  addChronicle,
  getStamp,
  getPopulationCap
} from './simulation.js';
import { getDeliverableOrderCount } from './orders.js';
import { STAGE1_EVENTS } from '../data/events.js';
import { CROPS } from '../data/crops.js';

/** 在线 1x 档：每个游戏日对应的真实毫秒数（与 app.js 中 setInterval 600ms 保持一致） */
export const ONLINE_MS_PER_DAY = 600;
/** 离线折算：每个游戏日对应的真实毫秒数（1 分钟 = 1 日） */
export const OFFLINE_MS_PER_DAY = 60 * 1000;
/** 离线时长封顶：8 小时 */
export const OFFLINE_MAX_MS = 8 * 60 * 60 * 1000;
/** 低于该离线时长不结算：2 分钟 */
export const OFFLINE_MIN_MS = 2 * 60 * 1000;
/** 单次结算最多推进的游戏日（tick）数 */
export const OFFLINE_MAX_TICKS = Math.floor(OFFLINE_MAX_MS / OFFLINE_MS_PER_DAY);
/** 离线效率 */
export const OFFLINE_EFFICIENCY = 0.6;
/** 结算耗时预算（毫秒） */
export const OFFLINE_TIME_BUDGET_MS = 180;
/** 督工花费系数：花费 = ceil((待补工分 + 待补口粮 × 0.1) × 系数) */
export const SUPERVISE_COST_RATE = 0.3;

const nowMs = () =>
  (typeof performance !== 'undefined' && performance && typeof performance.now === 'function')
    ? performance.now()
    : Date.now();

function num(v, fallback = 0) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/**
 * 规范化离线相关存档字段（新档、读档都要调用；对旧档安全）。
 * - state.lastSavedAt：上次「队长在场」时写档的时间戳（毫秒），旧档缺失则为 null（不结算）。
 * - state.offline.pendingBonus：离线 60% 效率造成的差额 { grain, workpoints }。
 * - state.offline.report：尚未确认的「出工日志」，null 表示没有。
 */
export function ensureOfflineState(state) {
  if (!state || typeof state !== 'object') return state;
  if (typeof state.lastSavedAt !== 'number' || !Number.isFinite(state.lastSavedAt)) {
    state.lastSavedAt = null;
  }
  if (!state.offline || typeof state.offline !== 'object') state.offline = {};
  const off = state.offline;
  if (!off.pendingBonus || typeof off.pendingBonus !== 'object') off.pendingBonus = {};
  off.pendingBonus.grain = Math.max(0, num(off.pendingBonus.grain));
  off.pendingBonus.workpoints = Math.max(0, num(off.pendingBonus.workpoints));
  if (off.report !== null && (typeof off.report !== 'object' || Array.isArray(off.report))) {
    off.report = null;
  }
  if (off.report === undefined) off.report = null;
  if ('offlineQuiet' in state) delete state.offlineQuiet;
  return state;
}

/** 写档前调用：记录时间戳 */
export function stampSaveTime(state, now = Date.now()) {
  if (state && typeof state === 'object') state.lastSavedAt = now;
  return state;
}

/** 真实离线时长 → 游戏日数 */
export function computeOfflineDays(elapsedMs) {
  const raw = Math.max(0, num(elapsedMs));
  const cappedMs = Math.min(raw, OFFLINE_MAX_MS);
  const days = Math.min(OFFLINE_MAX_TICKS, Math.floor(cappedMs / OFFLINE_MS_PER_DAY));
  return { elapsedMs: raw, cappedMs, days, capped: raw > OFFLINE_MAX_MS };
}

/** 中文时长：如「3 小时 25 分钟」 */
export function formatAwayDuration(ms) {
  const totalMin = Math.max(0, Math.floor(num(ms) / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h <= 0) return `${Math.max(1, m)} 分钟`;
  return m > 0 ? `${h} 小时 ${m} 分钟` : `${h} 小时`;
}

function snapshotLoss(before, after) {
  // 资源损失打分：越小越稳妥（只计损失，不计收益）
  const neg = (d) => (d < 0 ? -d : 0);
  const avgStamina = (st) => {
    const vs = Array.isArray(st.villagers) ? st.villagers : [];
    if (!vs.length) return 0;
    return vs.reduce((s, v) => s + num(v.stamina), 0) / vs.length;
  };
  return (
    neg(num(after.grain) - num(before.grain)) * 1 +
    neg(num(after.workpoints) - num(before.workpoints)) * 1 +
    neg(num(after.manure) - num(before.manure)) * 15 +
    neg(num(after.morale) - num(before.morale)) * 4 +
    neg(num(after.reputation) - num(before.reputation)) * 4 +
    neg(avgStamina(after) - avgStamina(before)) * 2 +
    neg((after.villagers || []).length - (before.villagers || []).length) * 500
  );
}

/**
 * 为事件挑选最稳妥的选项：对存档克隆逐个试算，资源损失最小者胜出，平局取靠前的（约定第一项最稳）。
 * 试算失败的选项视为风险极大。
 */
export function pickSafestChoice(state, eventId) {
  const ev = STAGE1_EVENTS[eventId];
  if (!ev || !Array.isArray(ev.choices) || ev.choices.length === 0) return null;
  let best = null;
  let bestLoss = Infinity;
  let base;
  try {
    base = JSON.parse(JSON.stringify(state));
  } catch {
    return ev.choices[0].id;
  }
  ev.choices.forEach((c) => {
    let loss = Infinity;
    try {
      const trial = JSON.parse(JSON.stringify(base));
      c.apply(trial);
      loss = snapshotLoss(base, trial);
    } catch {
      loss = Infinity;
    }
    if (loss < bestLoss) {
      bestLoss = loss;
      best = c.id;
    }
  });
  return best || ev.choices[0].id;
}

function choiceHeadline(label = '') {
  const idx = label.indexOf('：');
  return idx >= 0 ? label.slice(idx + 1) : label;
}

/**
 * 安静处理当前弹窗。返回 false 表示需要停止离线推进（如阶段胜利，留给玩家亲自看）。
 */
function quietResolveModal(state, log) {
  const modal = state.activeModal;
  if (!modal) return true;
  if (modal.kind === 'victory') return false;
  if (modal.kind === 'event') {
    const eventId = modal.payload && modal.payload.eventId;
    const ev = STAGE1_EVENTS[eventId];
    const choiceId = pickSafestChoice(state, eventId);
    const res = choiceId ? resolveEventChoice(state, choiceId) : { ok: false };
    if (!res || !res.ok) {
      state.activeModal = null;
    }
    const choice = ev && ev.choices.find((c) => c.id === choiceId);
    log.push({
      stamp: getStamp(state),
      title: ev ? ev.title : '突发事件',
      choice: choice ? `${choice.id} · ${choiceHeadline(choice.label)}` : '照常生产',
      text: (res && res.msg) || ''
    });
    return !(state.activeModal && state.activeModal.kind === 'victory');
  }
  if (modal.kind === 'settlement') {
    const p = modal.payload || {};
    log.push({
      stamp: `${p.year || state.year}年 · ${p.termName || ''}`,
      title: p.wonRedFlag ? '季度结算 · 喜获流动红旗' : '季度工分结算',
      choice: '自动合上账本',
      text: `本季收获 ${num(p.seasonHarvested)} 斤，记工分 ${num(p.seasonWorkpoints)} 分。`
    });
  } else if (modal.kind === 'rescue') {
    log.push({
      stamp: getStamp(state),
      title: '公社调拨返销粮',
      choice: '领粮救荒',
      text: `返销粮 +${num(modal.payload && modal.payload.grainAdded)} 斤。`
    });
  } else {
    log.push({ stamp: getStamp(state), title: '公社通知', choice: '已阅', text: '' });
  }
  resolveEventChoice(state, 'ok');
  if (state.activeModal && state.activeModal.kind !== 'victory') state.activeModal = null;
  return !state.activeModal;
}

function parseHarvestAmount(text) {
  const m = /\+?(\d+)/.exec(String(text || ''));
  return m ? Number(m[1]) : 0;
}

function snapshotIdSet(arr) {
  const set = new Set();
  if (Array.isArray(arr)) {
    for (const item of arr) {
      if (item !== null && item !== undefined) set.add(item);
    }
  }
  return set;
}

function countNewSetItems(beforeSet, afterArr) {
  if (!Array.isArray(afterArr) || afterArr.length === 0) return 0;
  const seen = new Set();
  let count = 0;
  for (const item of afterArr) {
    if (item === null || item === undefined || beforeSet.has(item) || seen.has(item)) continue;
    seen.add(item);
    count += 1;
  }
  return count;
}

function snapshotVillagerStars(villagers) {
  const map = new Map();
  if (!Array.isArray(villagers)) return map;
  for (const v of villagers) {
    if (!v || !v.id) continue;
    const stars = Math.max(1, Math.floor(num(v.specialty && v.specialty.stars, 1)));
    map.set(v.id, stars);
  }
  return map;
}

function countSpecialtyStarsGained(beforeMap, villagersAfter) {
  if (!Array.isArray(villagersAfter)) return 0;
  let gained = 0;
  for (const v of villagersAfter) {
    if (!v || !v.id) continue;
    const afterStars = Math.max(1, Math.floor(num(v.specialty && v.specialty.stars, 1)));
    const baseStars = beforeMap.has(v.id) ? beforeMap.get(v.id) : 1;
    if (afterStars > baseStars) gained += afterStars - baseStars;
  }
  return gained;
}

/**
 * 生成归队即办提醒清单（按轻重缓急排序，最多 4 条，只读无副作用）。
 * @returns {Array<{ id: string, level: 'urgent'|'warn'|'action'|'tip', icon: string, text: string }>}
 */
export function buildReturnChecklist(state, maxItems = 4) {
  if (!state || typeof state !== 'object') return [];
  const limit = Math.max(0, Math.min(4, Math.floor(num(maxItems, 4))));
  if (limit === 0) return [];

  const tiles = Array.isArray(state.tiles) ? state.tiles : [];
  const fields = tiles.filter((t) => t && t.kind === 'field' && t.fog === 'unlocked');
  const villagers = Array.isArray(state.villagers) ? state.villagers : [];
  const items = [];

  const grain = num(state.grain);
  const warningLine = num(state.grainWarningLine, 300);
  if (grain < warningLine) {
    items.push({
      id: 'grain_low',
      priority: 100,
      level: 'urgent',
      icon: 'relief-sack',
      text: `存粮仅余 ${Math.round(grain)} 斤（低于警戒线），优先保障口粮`
    });
  }

  const matureCount = fields.filter((t) => t.cropId && num(t.cropProgress) >= 100).length;
  const nearMatureCount = fields.filter((t) => t.cropId && num(t.cropProgress) >= 90 && num(t.cropProgress) < 100).length;
  if (matureCount > 0) {
    items.push({
      id: 'mature_fields',
      priority: 94,
      level: 'urgent',
      icon: 'wheat',
      text: `有 ${matureCount} 块熟田待收割`
    });
  } else if (nearMatureCount > 0) {
    items.push({
      id: 'near_mature_fields',
      priority: 90,
      level: 'action',
      icon: 'wheat',
      text: `有 ${nearMatureCount} 块熟田即将成熟待收割`
    });
  }

  const dryCount = fields.filter((t) => num(t.moisture, 100) < 30).length;
  if (dryCount > 0) {
    items.push({
      id: 'dry_fields',
      priority: 88,
      level: 'urgent',
      icon: 'water-drop',
      text: `有 ${dryCount} 块旱田需灌溉`
    });
  }

  const stalledProjects = tiles.filter((t) => t && t.fog === 'preview' && t.grainStalled).length;
  if (stalledProjects > 0) {
    items.push({
      id: 'stalled_projects',
      priority: 84,
      level: 'warn',
      icon: 'tired-alert',
      text: `有 ${stalledProjects} 项工程因缺粮暂时停工`
    });
  }

  const deliverableOrders = getDeliverableOrderCount(state);
  const claimableFestival = Boolean(
    state.almanac &&
    state.almanac.activeFestival &&
    state.almanac.activeFestival.completed &&
    !state.almanac.activeFestival.claimed
  );
  if (deliverableOrders > 0 && claimableFestival) {
    items.push({
      id: 'orders_ready',
      priority: 78,
      level: 'action',
      icon: 'check-seal',
      text: `有 ${deliverableOrders} 项公社订单与节气盛事可领奖`
    });
  } else if (deliverableOrders > 0) {
    items.push({
      id: 'orders_ready',
      priority: 78,
      level: 'action',
      icon: 'check-seal',
      text: `有 ${deliverableOrders} 项公社订单可领奖`
    });
  } else if (claimableFestival) {
    items.push({
      id: 'festival_ready',
      priority: 76,
      level: 'action',
      icon: 'check-seal',
      text: '当前节气盛事已达标，可前往领奖'
    });
  }

  const fallowFields = fields.filter((t) => !t.cropId);
  if (fallowFields.length > 0) {
    const lowFert = fallowFields.filter((t) => num(t.fertility, 100) < 35).length;
    items.push({
      id: 'fallow_fields',
      priority: 70,
      level: 'action',
      icon: 'plow',
      text: lowFert > 0
        ? `有 ${fallowFields.length} 块熟田空置待播（${lowFert} 块需施肥养地）`
        : `有 ${fallowFields.length} 块熟田空置待播种`
    });
  }

  const popCap = getPopulationCap(state);
  const vacancies = popCap - villagers.length;
  if (vacancies > 0) {
    items.push({
      id: 'housing_slots',
      priority: 62,
      level: 'tip',
      icon: 'dorm',
      text: `民房仍有 ${vacancies} 个空位可招募社员`
    });
  }

  const pendingStories = Array.isArray(state.stories && state.stories.pending)
    ? state.stories.pending.length
    : 0;
  if (pendingStories > 0) {
    items.push({
      id: 'pending_stories',
      priority: 56,
      level: 'tip',
      icon: 'tab-chronicle',
      text: `有 ${pendingStories} 则人物故事待翻阅回应`
    });
  }

  const idleCount = villagers.filter((v) => v && !v.assignedTileId && !(num(v.sickTerms) > 0)).length;
  const hasWorkTarget = tiles.some(
    (t) => t && t.fog !== 'shrouded' && num(t.maxWorkers) > 0 && (t.fog === 'preview' || t.kind === 'field' || t.kind === 'livestock')
  );
  if (idleCount >= 2 && hasWorkTarget) {
    items.push({
      id: 'idle_villagers',
      priority: 48,
      level: 'tip',
      icon: 'workers',
      text: `有 ${idleCount} 名社员空闲待命可派工`
    });
  }

  return items
    .sort((a, b) => b.priority - a.priority)
    .slice(0, limit)
    .map(({ id, level, icon, text }) => ({ id, level, icon, text }));
}

/**
 * 安静模式推进 days 个游戏日。
 * @param {object} state 已 ensureOfflineState 的存档
 * @param {number} days  目标游戏日数
 * @param {{ rng?: Function, timeBudgetMs?: number, efficiency?: number, awayMs?: number, capped?: boolean }} opts
 * @returns 出工日志 report
 */
export function simulateOffline(state, days, opts = {}) {
  ensureOfflineState(state);
  const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
  const budget = num(opts.timeBudgetMs, OFFLINE_TIME_BUDGET_MS);
  const eff = Math.min(1, Math.max(0, num(opts.efficiency, OFFLINE_EFFICIENCY)));
  const cut = 1 - eff;
  const targetDays = Math.max(0, Math.min(OFFLINE_MAX_TICKS, Math.floor(num(days))));

  const startStamp = getStamp(state);
  const startTerms = num(state.totalTermsElapsed);
  const startGrain = num(state.grain);
  const startWp = num(state.workpoints);
  const startManure = num(state.manure);
  const startSpeed = state.speed;
  const startAlmanacIds = snapshotIdSet(state.almanac && state.almanac.collectedIds);
  const startStoryIds = snapshotIdSet(state.stories && state.stories.unlockedIds);
  const startVillagerStars = snapshotVillagerStars(state.villagers);
  const unlockedTileIds = new Set(
    (state.tiles || []).filter((t) => t && t.fog === 'unlocked').map((t) => t.id)
  );
  const completedProjects = [];
  const collectCompletedProjects = () => {
    (state.tiles || []).forEach((t) => {
      if (!t || t.fog !== 'unlocked' || unlockedTileIds.has(t.id)) return;
      unlockedTileIds.add(t.id);
      const name = String(t.name || t.unlockTargetName || t.projectName || '新工程').trim();
      if (name) completedProjects.push(name);
    });
  };

  const grainFloor = Math.max(1, Math.min(startGrain, num(state.grainWarningLine, 300)));
  const events = [];
  const fieldMap = new Map();
  let grossGrain = 0;
  let cutGrain = 0;
  let grossWp = 0;
  let cutWp = 0;
  let grainEaten = 0;
  let floorTopUp = 0;
  let simulated = 0;
  let stoppedByVictory = false;
  let truncated = false;

  const t0 = nowMs();
  state.offlineQuiet = true;
  try {
    // 离开时若有未处理的弹窗，先按最稳妥方式处理
    if (state.activeModal && !quietResolveModal(state, events)) {
      stoppedByVictory = true;
    }
    collectCompletedProjects();

    for (let i = 0; i < targetDays && !stoppedByVictory; i++) {
      if (i > 0 && nowMs() - t0 > budget) {
        truncated = true;
        break;
      }
      const villagersBefore = Array.isArray(state.villagers) ? state.villagers.slice() : [];
      const cropBefore = new Map();
      (state.tiles || []).forEach((t) => {
        if (t.kind === 'field') cropBefore.set(t.id, t.cropId);
      });
      const fbSeqBefore = num(state.feedbackSeq);
      const grainBefore = num(state.grain);
      const wpBefore = num(state.workpoints);

      tickDay(state, rng);
      simulated += 1;
      collectCompletedProjects();

      // 田间收成 → 60% 入账
      let harvestThisTick = 0;
      (state.recentFeedback || []).forEach((f) => {
        if (!f || f.type !== 'harvest' || num(f.id) <= fbSeqBefore) return;
        const amount = parseHarvestAmount(f.text);
        if (amount <= 0) return;
        harvestThisTick += amount;
        const tile = (state.tiles || []).find((t) => t.id === f.tileId);
        const cropId = cropBefore.get(f.tileId) || (tile && tile.cropId);
        const crop = cropId && CROPS[cropId];
        const key = f.tileId || '?';
        const rec = fieldMap.get(key) || {
          tileId: key,
          name: tile ? tile.name : '大田',
          crops: [],
          times: 0,
          grossGrain: 0,
          keptGrain: 0
        };
        const cropName = crop ? crop.shortName : '杂粮';
        if (!rec.crops.includes(cropName)) rec.crops.push(cropName);
        rec.times += 1;
        rec.grossGrain += amount;
        const c = Math.min(Math.round(amount * cut), Math.max(0, num(state.grain) - grainFloor));
        state.grain = num(state.grain) - c;
        cutGrain += c;
        rec.keptGrain += amount - c;
        grossGrain += amount;
        fieldMap.set(key, rec);
      });

      // 工分 → 60% 入账
      const wpGain = num(state.workpoints) - wpBefore;
      if (wpGain > 0) {
        grossWp += wpGain;
        const c = wpGain * cut;
        state.workpoints = num(state.workpoints) - c;
        cutWp += c;
      }

      // 口粮消耗（含工程用粮，近似）
      const grainAfter = num(state.grain);
      const eaten = grainBefore + harvestThisTick - grainAfter;
      if (eaten > 0) grainEaten += eaten;

      // 离线期间不发生人口流失
      if (Array.isArray(state.villagers)) {
        const ids = new Set(state.villagers.map((v) => v.id));
        villagersBefore.forEach((v) => {
          if (!ids.has(v.id)) state.villagers.push(v);
        });
      }

      // 弹窗安静处理
      if (state.activeModal && !quietResolveModal(state, events)) {
        stoppedByVictory = true;
      }
      collectCompletedProjects();

      // 口粮保底
      if (num(state.grain) < grainFloor) {
        floorTopUp += grainFloor - num(state.grain);
        state.grain = grainFloor;
      }
    }
  } finally {
    delete state.offlineQuiet;
  }

  if (!stoppedByVictory) state.speed = startSpeed;

  const pb = state.offline.pendingBonus;
  pb.grain = Math.round((pb.grain + cutGrain) * 100) / 100;
  pb.workpoints = Math.round((pb.workpoints + cutWp) * 100) / 100;

  const termsAdvanced = num(state.totalTermsElapsed) - startTerms;
  const grainNet = Math.round(num(state.grain) - startGrain);
  const workpointsNet = Math.round(num(state.workpoints) - startWp);
  const manureDelta = Math.round(num(state.manure) - startManure);
  const netDelta = { grainNet, workpointsNet, manureDelta };
  const progressMilestones = {
    almanacUnlocked: countNewSetItems(startAlmanacIds, state.almanac && state.almanac.collectedIds),
    storiesUnlocked: countNewSetItems(startStoryIds, state.stories && state.stories.unlockedIds),
    specialtyStarsGained: countSpecialtyStarsGained(startVillagerStars, state.villagers)
  };
  const returnChecklist = buildReturnChecklist(state);

  const report = {
    awayMs: num(opts.awayMs, simulated * OFFLINE_MS_PER_DAY),
    capped: Boolean(opts.capped),
    targetDays,
    simulatedDays: simulated,
    termsAdvanced,
    startStamp,
    endStamp: getStamp(state),
    efficiency: eff,
    fields: Array.from(fieldMap.values()),
    grossGrain: Math.round(grossGrain),
    keptGrain: Math.round(grossGrain - cutGrain),
    grossWorkpoints: Math.round(grossWp),
    keptWorkpoints: Math.round(grossWp - cutWp),
    grainEaten: Math.round(grainEaten),
    grainFloor: Math.round(grainFloor),
    floorTopUp: Math.round(floorTopUp),
    grainNet,
    workpointsNet,
    netDelta,
    completedProjects,
    progressMilestones,
    returnChecklist,
    events,
    stoppedByVictory,
    truncated,
    elapsedCpuMs: Math.round(nowMs() - t0)
  };
  return report;
}

/**
 * 读档结算入口：离线超过 2 分钟则推进并生成出工日志（写入 state.offline.report）。
 * @returns report 或 null（无需结算）
 */
export function settleOffline(state, now = Date.now(), opts = {}) {
  ensureOfflineState(state);
  const last = state.lastSavedAt;
  if (typeof last !== 'number') {
    // 旧档没有时间戳：本次不结算，只补上时间戳
    state.lastSavedAt = now;
    return null;
  }
  const elapsed = now - last;
  if (!(elapsed >= OFFLINE_MIN_MS)) return null;
  if (state.victoryAchieved && !state.freePlayAfterVictory) {
    state.lastSavedAt = now;
    return null;
  }
  const conv = computeOfflineDays(elapsed);
  const report = simulateOffline(state, conv.days, { ...opts, awayMs: conv.elapsedMs, capped: conv.capped });
  state.lastSavedAt = now;
  if (report.simulatedDays <= 0 && report.events.length === 0) return null;

  state.offline.report = report;
  const summary = `社员们照常出工 ${report.simulatedDays} 天（推进 ${report.termsAdvanced} 个节气），收粮 ${report.keptGrain} 斤、记工分 ${report.keptWorkpoints} 分。`;
  addChronicle(state, `出工日志：队长离队 ${formatAwayDuration(report.awayMs)}`, summary);
  state.lastToast = `队长归队！${summary}`;
  return report;
}

/** 督工补差花费（工分），按待补差额比例计算 */
export function getSuperviseCost(state) {
  ensureOfflineState(state);
  const pb = state.offline.pendingBonus;
  const value = pb.workpoints + pb.grain * 0.1;
  if (value <= 0) return 0;
  return Math.max(1, Math.ceil(value * SUPERVISE_COST_RATE));
}

export function hasPendingBonus(state) {
  ensureOfflineState(state);
  const pb = state.offline.pendingBonus;
  return pb.grain >= 1 || pb.workpoints >= 1;
}

export function canSupervise(state) {
  return hasPendingBonus(state) && num(state.workpoints) >= getSuperviseCost(state);
}

/**
 * 关闭出工日志。
 * mode = 'accept'：收下 60% 的成果，差额作废；
 * mode = 'supervise'：队长亲自督工，花费工分领取 pendingBonus，效率补到 100%。
 */
export function claimOfflineBonus(state, mode = 'accept') {
  ensureOfflineState(state);
  const off = state.offline;
  const pb = off.pendingBonus;
  if (mode === 'supervise') {
    if (!hasPendingBonus(state)) {
      off.report = null;
      return { ok: true, msg: '离线出工已足额入账，无需督工。', cost: 0, grain: 0, workpoints: 0 };
    }
    const cost = getSuperviseCost(state);
    if (num(state.workpoints) < cost) {
      return { ok: false, msg: `工分不足：督工需要 ${cost} 分。`, cost, grain: 0, workpoints: 0 };
    }
    const grainBefore = num(state.grain);
    state.workpoints = num(state.workpoints) - cost + pb.workpoints;
    state.grain = Math.min(num(state.grainCap, Infinity), grainBefore + pb.grain);
    const gotGrain = Math.round(num(state.grain) - grainBefore);
    const gotWp = Math.round(pb.workpoints);
    pb.grain = 0;
    pb.workpoints = 0;
    off.report = null;
    const msg = `队长亲自督工补课：花 ${cost} 工分，补回口粮 ${gotGrain} 斤、工分 ${gotWp} 分，离线成果足额入账！`;
    state.lastToast = msg;
    addChronicle(state, '队长亲自督工', msg);
    return { ok: true, msg, cost, grain: gotGrain, workpoints: gotWp };
  }
  pb.grain = 0;
  pb.workpoints = 0;
  off.report = null;
  const msg = '出工日志已收下，社员们辛苦了！';
  state.lastToast = msg;
  return { ok: true, msg, cost: 0, grain: 0, workpoints: 0 };
}
