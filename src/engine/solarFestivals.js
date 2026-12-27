// 二十四节气农谚图鉴 & 节气限时盛事引擎
//
// 存档字段：`state.almanac`
// 离线安静模式（`state.offlineQuiet === true`）下照常点亮农谚卡、激活并自动结算已达成的节气盛事，绝不弹窗。

import {
  ALMANAC_SEASONS,
  ALMANAC_SEASON_BY_CN,
  ALMANAC_SEASON_BY_KEY,
  SOLAR_ALMANAC_CARDS,
  SOLAR_FESTIVALS,
  getSolarAlmanacCard,
  getFestivalDefByTerm,
  getFestivalDefById
} from '../data/solarAlmanac.js';
import { getSolarTerm } from '../data/solarTerms.js';
import { getLegacyBonuses } from './legacy.js';

export { ALMANAC_SEASONS, SOLAR_ALMANAC_CARDS, SOLAR_FESTIVALS, getSolarAlmanacCard, getFestivalDefByTerm, getFestivalDefById };

export const ALMANAC_STATE_VERSION = 1;

function normalizeTermIndex(idx) {
  return ((Math.floor(Number(idx) || 0) % 24) + 24) % 24;
}

function uniqueSortedTerms(arr) {
  const set = new Set();
  if (Array.isArray(arr)) {
    for (const v of arr) {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 0 && n < 24) set.add(n);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

function appendChronicleSafe(state, title, text) {
  if (!state || !Array.isArray(state.chronicle)) return;
  const term = getSolarTerm(state.termIndex || 0);
  state.chronicle.unshift({
    stamp: `${state.year || 1965}年 · ${term.name}`,
    title,
    text
  });
  if (state.chronicle.length > 40) state.chronicle.pop();
}

function emitFeedbackSafe(state, { type, tileId = null, text, tone = 'gold' }) {
  if (!state || state.offlineQuiet) return;
  if (!Array.isArray(state.recentFeedback)) state.recentFeedback = [];
  const hq = Array.isArray(state.tiles) ? state.tiles.find((t) => t.kind === 'hq') : null;
  state.feedbackSeq = (state.feedbackSeq || 0) + 1;
  state.recentFeedback.push({
    id: state.feedbackSeq,
    type,
    tileId: tileId || (hq && hq.id) || null,
    text,
    tone
  });
  if (state.recentFeedback.length > 12) {
    state.recentFeedback.splice(0, state.recentFeedback.length - 12);
  }
}

function resolveSeasonMeta(seasonInput) {
  if (!seasonInput) return null;
  return ALMANAC_SEASON_BY_CN[seasonInput] || ALMANAC_SEASON_BY_KEY[seasonInput] || null;
}

function getUnlockedFieldsSafe(state) {
  if (!state || !Array.isArray(state.tiles)) return [];
  return state.tiles.filter((t) => t.kind === 'field' && t.fog === 'unlocked');
}

function evaluateFestivalGoal(state, def) {
  const fields = getUnlockedFieldsSafe(state);
  const sownFields = fields.filter((t) => Boolean(t.cropId));
  const avgFertility = fields.length > 0
    ? Math.round(fields.reduce((s, f) => s + (Number(f.fertility) || 0), 0) / fields.length)
    : 0;
  const avgMoisture = fields.length > 0
    ? Math.round(fields.reduce((s, f) => s + (Number(f.moisture) || 0), 0) / fields.length)
    : 0;
  const canalOpen = Array.isArray(state.tiles) && state.tiles.some((t) => t.kind === 'canal' && t.fog === 'unlocked');

  switch (def.goalKind) {
    case 'sown_fields': {
      const target = 2;
      const current = sownFields.length;
      return {
        current,
        target,
        unit: '块',
        ratio: Math.min(1, current / target),
        done: current >= target,
        detail: `已播熟田 ${current}/${target} 块`
      };
    }
    case 'fertility_and_sown': {
      const target = 58;
      const current = sownFields.length >= 1 ? avgFertility : 0;
      const done = sownFields.length >= 1 && avgFertility >= target;
      return {
        current: avgFertility,
        target,
        unit: '地力',
        ratio: sownFields.length >= 1 ? Math.min(1, current / target) : Math.min(0.45, avgFertility / (target * 2)),
        done,
        detail: sownFields.length >= 1
          ? `熟田均地力 ${avgFertility}/${target}（在播 ${sownFields.length} 块）`
          : `需先播下至少 1 块熟田（当前均地力 ${avgFertility}）`
      };
    }
    case 'harvest_or_wp': {
      const harvest = Math.round(Number(state.seasonGrainHarvested) || 0);
      const wp = Math.round(Number(state.seasonWorkpoints) || 0);
      const rHarvest = harvest / 200;
      const rWp = wp / 90;
      const useHarvest = rHarvest >= rWp;
      const done = harvest >= 200 || wp >= 90;
      return {
        current: useHarvest ? harvest : wp,
        target: useHarvest ? 200 : 90,
        unit: useHarvest ? '斤' : '工分',
        ratio: Math.min(1, Math.max(rHarvest, rWp)),
        done,
        detail: `本季产粮 ${harvest}/200 斤 · 本季工分 ${wp}/90`
      };
    }
    case 'moisture_guard': {
      const target = 55;
      const done = canalOpen || (fields.length > 0 && avgMoisture >= target);
      return {
        current: canalOpen ? target : avgMoisture,
        target,
        unit: '墒情',
        ratio: done ? 1 : Math.min(1, avgMoisture / target),
        done,
        detail: canalOpen ? '古渠已通水护苗达标' : `熟田平均墒情 ${avgMoisture}/${target}`
      };
    }
    case 'grain_reserve': {
      const grain = Math.floor(Number(state.grain) || 0);
      const harvest = Math.round(Number(state.seasonGrainHarvested) || 0);
      const rGrain = grain / 500;
      const rHarvest = harvest / 300;
      const useGrain = rGrain >= rHarvest;
      const done = grain >= 500 || harvest >= 300;
      return {
        current: useGrain ? grain : harvest,
        target: useGrain ? 500 : 300,
        unit: '斤',
        ratio: Math.min(1, Math.max(rGrain, rHarvest)),
        done,
        detail: `粮仓余粮 ${grain}/500 斤 · 本季产粮 ${harvest}/300 斤`
      };
    }
    case 'spring_kickoff': {
      const manure = Math.floor(Number(state.manure) || 0);
      const hasDorm = Array.isArray(state.tiles) && state.tiles.some(
        (t) => t.kind === 'dorm' && t.fog === 'unlocked'
      );
      const done = hasDorm || manure >= 2 || sownFields.length >= 1;
      const rManure = manure / 2;
      const rSown = sownFields.length / 1;
      const detail = hasDorm
        ? '社员民房就绪 · 迎春备耕达标'
        : sownFields.length >= 1
          ? `已有 ${sownFields.length} 块熟田在播达标`
          : `农家肥储备 ${manure}/2 · 在播熟田 ${sownFields.length}/1`;
      return {
        current: done ? 2 : manure,
        target: 2,
        unit: '肥',
        ratio: done ? 1 : Math.min(1, Math.max(rManure, rSown)),
        done,
        detail
      };
    }
    case 'autumn_storage': {
      const grain = Math.floor(Number(state.grain) || 0);
      const granaryCount = Array.isArray(state.tiles)
        ? state.tiles.filter((t) => t.kind === 'granary' && t.fog === 'unlocked').length
        : 0;
      const hasWorkshop = Array.isArray(state.tiles) && state.tiles.some(
        (t) => t.fog === 'unlocked' && (t.kind === 'mill' || t.kind === 'oil_press' || t.kind === 'bamboo_shop')
      );
      const hasFacility = granaryCount >= 2 || hasWorkshop;
      const target = 400;
      const done = grain >= target || hasFacility;
      return {
        current: done ? Math.max(grain, target) : grain,
        target,
        unit: '斤',
        ratio: done ? 1 : Math.min(1, grain / target),
        done,
        detail: hasFacility
          ? (granaryCount >= 2 ? '分粮仓已建成 · 囤粮达标' : '加工工坊已建成 · 晒秋囤储达标')
          : `粮仓余粮 ${grain}/${target} 斤`
      };
    }
    case 'winter_prep': {
      const manure = Math.floor(Number(state.manure) || 0);
      const hasInfra = Array.isArray(state.tiles) && state.tiles.some(
        (t) => t.fog === 'unlocked' && (t.kind === 'canal' || t.kind === 'well' || t.kind === 'livestock')
      );
      const done = manure >= 3 || hasInfra;
      return {
        current: done ? 3 : manure,
        target: 3,
        unit: '肥',
        ratio: done ? 1 : Math.min(1, manure / 3),
        done,
        detail: hasInfra ? '冬修水利/畜圈已立基达标' : `农家肥储备 ${manure}/3`
      };
    }
    default:
      return { current: 0, target: 1, unit: '', ratio: 0, done: false, detail: '' };
  }
}

function createFestivalInstance(state, def) {
  const evalRes = evaluateFestivalGoal(state, def);
  return {
    id: def.id,
    termId: def.termId,
    year: Math.floor(Number(state.year) || 1965),
    startedAtTerm: Math.floor(Number(state.totalTermsElapsed) || 0),
    completed: evalRes.done,
    claimed: false
  };
}

function applyRewardBundle(state, reward, mult = 1) {
  const applied = {};
  if (!reward || typeof reward !== 'object') return applied;
  const scale = (n) => Math.max(1, Math.round(n * mult));

  if (reward.workpoints) {
    const val = scale(reward.workpoints);
    state.workpoints = (Number(state.workpoints) || 0) + val;
    state.seasonWorkpoints = (Number(state.seasonWorkpoints) || 0) + val;
    applied.workpoints = val;
  }
  if (reward.grain) {
    const val = scale(reward.grain);
    const cap = Number(state.grainCap) || 2000;
    state.grain = Math.min(cap, (Number(state.grain) || 0) + val);
    applied.grain = val;
  }
  if (reward.manure) {
    const val = scale(reward.manure);
    state.manure = (Number(state.manure) || 0) + val;
    applied.manure = val;
  }
  if (reward.reputation) {
    const val = scale(reward.reputation);
    state.reputation = Math.min(100, (Number(state.reputation) || 55) + val);
    applied.reputation = val;
  }
  if (reward.morale) {
    const val = scale(reward.morale);
    state.morale = Math.min(100, (Number(state.morale) || 76) + val);
    applied.morale = val;
  }
  return applied;
}

function formatRewardParts(reward) {
  const parts = [];
  if (reward.grain) parts.push(`余粮 +${reward.grain}`);
  if (reward.workpoints) parts.push(`工分 +${reward.workpoints}`);
  if (reward.manure) parts.push(`农家肥 +${reward.manure}`);
  if (reward.reputation) parts.push(`声望 +${reward.reputation}`);
  if (reward.morale) parts.push(`士气 +${reward.morale}`);
  return parts.join('、');
}

function syncAlmanacToLegacyArchive(state, almanac) {
  if (state && state.legacy && typeof state.legacy === 'object') {
    const merged = uniqueSortedTerms([
      ...(Array.isArray(state.legacy.archiveAlmanacIds) ? state.legacy.archiveAlmanacIds : []),
      ...almanac.collectedIds
    ]);
    state.legacy.archiveAlmanacIds = merged;
    almanac.collectedIds = [...merged];
  }
}

/**
 * 规范化 `state.almanac`（兼容旧存档与新周目），并自动点亮当前节气农谚卡。
 */
export function ensureAlmanacState(state) {
  if (!state || typeof state !== 'object') return null;
  const curTerm = normalizeTermIndex(state.termIndex);
  const raw = state.almanac && typeof state.almanac === 'object' ? state.almanac : {};

  const collectedIds = uniqueSortedTerms([
    ...(Array.isArray(raw.collectedIds) ? raw.collectedIds : []),
    ...(state.legacy && Array.isArray(state.legacy.archiveAlmanacIds) ? state.legacy.archiveAlmanacIds : []),
    curTerm
  ]);

  const claimedSeasons = Array.isArray(raw.claimedSeasons)
    ? Array.from(new Set(raw.claimedSeasons.filter((s) => Boolean(ALMANAC_SEASON_BY_CN[s]))))
    : [];

  const almanac = {
    version: ALMANAC_STATE_VERSION,
    collectedIds,
    claimedSeasons,
    activeFestival: raw.activeFestival && typeof raw.activeFestival === 'object'
      ? { ...raw.activeFestival }
      : null,
    completedFestivals: Array.isArray(raw.completedFestivals) ? [...raw.completedFestivals] : [],
    festivalClaimCount: Math.max(0, Math.floor(Number(raw.festivalClaimCount) || 0)),
    lastProcessedTerm: typeof raw.lastProcessedTerm === 'number' ? raw.lastProcessedTerm : -1
  };

  // 若当前正好处于节气盛事对应节气且尚未建立实例，自动激活
  const curFestDef = getFestivalDefByTerm(curTerm);
  const curYear = Math.floor(Number(state.year) || 1965);
  if (curFestDef) {
    const af = almanac.activeFestival;
    if (!af || af.id !== curFestDef.id || af.year !== curYear) {
      const doneKey = `${curFestDef.id}@${curYear}`;
      if (!almanac.completedFestivals.includes(doneKey)) {
        almanac.activeFestival = createFestivalInstance(state, curFestDef);
      } else {
        almanac.activeFestival = {
          id: curFestDef.id,
          termId: curFestDef.termId,
          year: curYear,
          startedAtTerm: Math.floor(Number(state.totalTermsElapsed) || 0),
          completed: true,
          claimed: true
        };
      }
    }
  } else if (almanac.activeFestival && almanac.activeFestival.termId !== curTerm) {
    almanac.activeFestival = null;
  }

  // 实时刷新激活盛事的完成态（一旦完成即锁定为 completed=true 供领奖）
  if (almanac.activeFestival) {
    const def = getFestivalDefById(almanac.activeFestival.id);
    if (def) {
      const progress = evaluateFestivalGoal(state, def);
      if (progress.done) almanac.activeFestival.completed = true;
    } else {
      almanac.activeFestival = null;
    }
  }

  state.almanac = almanac;
  syncAlmanacToLegacyArchive(state, almanac);
  return almanac;
}

/**
 * 节气推进钩子：
 * 1) 结算上一节气已完成但尚未手动领取的限时盛事（离线安静模式与正常推进皆不丢奖、不弹模态框）
 * 2) 点亮新到达节气的农谚收藏卡，同步写入跨周目村志归档
 * 3) 若新节气对应 8 大节气盛事之一，自动激活盛事并给出实时目标与增益
 */
export function onAlmanacTermAdvance(state) {
  if (!state || typeof state !== 'object') {
    return { newlyLitCard: null, activatedFestival: null, autoSettledFestival: null, newlyReadySeasons: [] };
  }
  const curTerm = normalizeTermIndex(state.termIndex);
  const curYear = Math.floor(Number(state.year) || 1965);

  // 先确保旧结构存在但不提前覆盖上一节气的 activeFestival
  if (!state.almanac || typeof state.almanac !== 'object') {
    ensureAlmanacState(state);
  }
  const almanac = state.almanac;
  if (!Array.isArray(almanac.collectedIds)) almanac.collectedIds = [];
  if (!Array.isArray(almanac.claimedSeasons)) almanac.claimedSeasons = [];
  if (!Array.isArray(almanac.completedFestivals)) almanac.completedFestivals = [];

  // 1) 上一节气若有盛事且已过节气：若目标达成尚未领奖，则自动结算发奖（保证 offlineQuiet 与换季不丢奖）
  let autoSettledFestival = null;
  if (almanac.activeFestival && (almanac.activeFestival.termId !== curTerm || almanac.activeFestival.year !== curYear)) {
    const prevDef = getFestivalDefById(almanac.activeFestival.id);
    if (prevDef && !almanac.activeFestival.claimed) {
      const check = evaluateFestivalGoal(state, prevDef);
      if (almanac.activeFestival.completed || check.done) {
        almanac.activeFestival.completed = true;
        const settled = settleFestivalInternal(state, almanac.activeFestival, prevDef, true);
        if (settled.ok) autoSettledFestival = settled;
      }
    }
    almanac.activeFestival = null;
  }

  // 2) 点亮新节气农谚卡
  let newlyLitCard = null;
  if (!almanac.collectedIds.includes(curTerm)) {
    almanac.collectedIds = uniqueSortedTerms([...almanac.collectedIds, curTerm]);
    newlyLitCard = getSolarAlmanacCard(curTerm);
    syncAlmanacToLegacyArchive(state, almanac);
    if (newlyLitCard) {
      appendChronicleSafe(
        state,
        `收录节气农谚：${newlyLitCard.name}`,
        `「${newlyLitCard.proverb}」已收入二十四节气农谚图鉴（已集 ${almanac.collectedIds.length}/24）。`
      );
      emitFeedbackSafe(state, { type: 'almanac', text: `农谚+1 · ${newlyLitCard.name}`, tone: 'gold' });
    }
  } else {
    syncAlmanacToLegacyArchive(state, almanac);
  }

  // 检查是否恰好集齐了某季 6 张且尚未领奖
  const newlyReadySeasons = ALMANAC_SEASONS
    .filter((s) => !almanac.claimedSeasons.includes(s.season) && s.termIds.every((id) => almanac.collectedIds.includes(id)))
    .map((s) => s.season);

  // 3) 激活新节气限时盛事（若有）
  let activatedFestival = null;
  const festDef = getFestivalDefByTerm(curTerm);
  if (festDef) {
    const doneKey = `${festDef.id}@${curYear}`;
    if (!almanac.completedFestivals.includes(doneKey)) {
      almanac.activeFestival = createFestivalInstance(state, festDef);
      activatedFestival = getActiveFestival(state);
      emitFeedbackSafe(state, { type: 'festival', text: festDef.name, tone: 'gold' });
      if (!state.offlineQuiet && !state.activeModal) {
        state.lastToast = `节气盛事【${festDef.name}】开启！${festDef.buffLabel} · 目标：${festDef.goalLabel}（可到「风物志」查看）`;
      }
    }
  } else if (newlyLitCard && !state.offlineQuiet && !state.activeModal) {
    const seasonReady = newlyReadySeasons.includes(newlyLitCard.season);
    state.lastToast = seasonReady
      ? `点亮农谚卡【${newlyLitCard.name}】：「${newlyLitCard.proverb}」 · ${newlyLitCard.season}季图鉴已集齐，快去「风物志」领奖！`
      : `点亮农谚卡【${newlyLitCard.name}】：「${newlyLitCard.proverb}」（已收录至「风物志」）`;
  }

  almanac.lastProcessedTerm = Math.floor(Number(state.totalTermsElapsed) || 0);
  return { newlyLitCard, activatedFestival, autoSettledFestival, newlyReadySeasons };
}

function settleFestivalInternal(state, instance, def, auto = false) {
  const bonuses = getLegacyBonuses(state);
  const mult = bonuses.festivalRewardMult || 1;
  const applied = applyRewardBundle(state, def.reward, mult);

  instance.completed = true;
  instance.claimed = true;
  const doneKey = `${def.id}@${instance.year}`;
  if (!state.almanac.completedFestivals.includes(doneKey)) {
    state.almanac.completedFestivals.push(doneKey);
  }
  state.almanac.festivalClaimCount = (state.almanac.festivalClaimCount || 0) + 1;
  if (state.legacy && state.legacy.runStats) {
    state.legacy.runStats.festivalsCompleted = (state.legacy.runStats.festivalsCompleted || 0) + 1;
  }

  const rewardStr = formatRewardParts(applied);
  const title = auto ? `节气盛事自动结算：${def.name}` : `节气盛事告捷：${def.name}`;
  appendChronicleSafe(state, title, `达成「${def.goalLabel}」，全队获嘉奖：${rewardStr}！`);
  emitFeedbackSafe(state, { type: 'festival', text: `${def.termName}盛事达标!`, tone: 'gold' });

  const msg = `「${def.name}」目标达成，领取嘉奖：${rewardStr}！`;
  if (!state.offlineQuiet) {
    state.lastToast = msg;
  }
  return { ok: true, msg, festival: def, reward: applied, auto };
}

/** 领取当前节气限时盛事奖励 */
export function claimFestivalReward(state) {
  const almanac = ensureAlmanacState(state);
  if (!almanac || !almanac.activeFestival) {
    const msg = '当前节气暂无限时盛事可领取';
    if (state) state.lastToast = msg;
    return { ok: false, msg };
  }
  const inst = almanac.activeFestival;
  const def = getFestivalDefById(inst.id);
  if (!def) {
    const msg = '未知节气盛事';
    state.lastToast = msg;
    return { ok: false, msg };
  }
  if (inst.claimed) {
    const msg = `「${def.name}」嘉奖已领取`;
    state.lastToast = msg;
    return { ok: false, msg };
  }
  const evalRes = evaluateFestivalGoal(state, def);
  if (evalRes.done) inst.completed = true;
  if (!inst.completed) {
    const msg = `尚未达成目标：${evalRes.detail}`;
    state.lastToast = msg;
    return { ok: false, msg, progress: evalRes };
  }
  return settleFestivalInternal(state, inst, def, false);
}

/** 领取单季 6 张农谚集齐的季节里程碑奖励 */
export function claimSeasonCollectionBonus(state, season) {
  const almanac = ensureAlmanacState(state);
  const meta = resolveSeasonMeta(season);
  if (!almanac || !meta) {
    const msg = '未知的季节图鉴卷册';
    if (state) state.lastToast = msg;
    return { ok: false, msg };
  }
  if (almanac.claimedSeasons.includes(meta.season)) {
    const msg = `「${meta.title}」集齐奖励本周目已领取`;
    state.lastToast = msg;
    return { ok: false, msg };
  }
  const missing = meta.termIds.filter((id) => !almanac.collectedIds.includes(id));
  if (missing.length > 0) {
    const msg = `尚缺 ${missing.length} 张${meta.season}季农谚卡未点亮`;
    state.lastToast = msg;
    return { ok: false, msg, missing };
  }

  const applied = applyRewardBundle(state, meta.reward, 1);
  almanac.claimedSeasons.push(meta.season);
  const rewardStr = formatRewardParts(applied);
  appendChronicleSafe(state, `集齐农谚：${meta.title}`, `二十四节气${meta.season}季六张农谚全部点亮，获赠：${rewardStr}！`);
  emitFeedbackSafe(state, { type: 'almanac', text: `${meta.season}季图鉴集齐!`, tone: 'gold' });

  const msg = `集齐「${meta.title}」全部 6 张农谚！获得 ${rewardStr}。`;
  state.lastToast = msg;
  return { ok: true, msg, season: meta.season, reward: applied };
}

/** 获取当前激活的节气限时盛事（含实时进度），无盛事时返回 null */
export function getActiveFestival(state) {
  const almanac = ensureAlmanacState(state);
  if (!almanac || !almanac.activeFestival) return null;
  const inst = almanac.activeFestival;
  const def = getFestivalDefById(inst.id);
  if (!def) return null;
  const evalRes = evaluateFestivalGoal(state, def);
  if (evalRes.done) inst.completed = true;
  return {
    ...inst,
    def,
    name: def.name,
    termName: def.termName,
    atmosphereTag: def.atmosphereTag,
    desc: def.desc,
    buffLabel: def.buffLabel,
    buffs: { ...def.buffs },
    goalLabel: def.goalLabel,
    progress: evalRes.current,
    target: evalRes.target,
    unit: evalRes.unit,
    ratio: inst.completed ? 1 : evalRes.ratio,
    detail: evalRes.detail,
    reward: { ...def.reward },
    canClaim: Boolean(inst.completed && !inst.claimed)
  };
}

/** 获取当前节气盛事的实时数值增益（供 simulation.js 零侵入读取） */
export function getFestivalBonuses(state) {
  const active = state && state.almanac && state.almanac.activeFestival
    ? getFestivalDefById(state.almanac.activeFestival.id)
    : null;
  const b = (active && active.buffs) || {};
  return {
    activeFestivalId: active ? active.id : null,
    activeFestivalName: active ? active.name : null,
    atmosphereTag: active ? active.atmosphereTag : null,
    yieldBonus: b.yieldBonus || 0,
    buildSpeedBonus: b.buildSpeedBonus || 0,
    evapReduction: b.evapReduction || 0,
    waterBonus: b.waterBonus || 0,
    workpointsBonus: b.workpointsBonus || 0,
    manureBonus: b.manureBonus || 0
  };
}

/** UI 用：二十四节气农谚与节气盛事完整摘要 */
export function getAlmanacSummary(state) {
  const almanac = ensureAlmanacState(state);
  const collectedSet = new Set(almanac ? almanac.collectedIds : []);
  const claimedSet = new Set(almanac ? almanac.claimedSeasons : []);
  const curTerm = normalizeTermIndex(state && state.termIndex);
  const activeFestival = getActiveFestival(state);

  const cards = SOLAR_ALMANAC_CARDS.map((card) => ({
    ...card,
    collected: collectedSet.has(card.id),
    isCurrent: card.id === curTerm,
    festival: getFestivalDefByTerm(card.id)
  }));

  const seasons = ALMANAC_SEASONS.map((s) => {
    const litCount = s.termIds.filter((id) => collectedSet.has(id)).length;
    const completed = litCount >= s.termIds.length;
    const claimed = claimedSet.has(s.season);
    return {
      ...s,
      litCount,
      total: s.termIds.length,
      completed,
      claimed,
      canClaim: completed && !claimed,
      cards: s.termIds.map((id) => cards[id])
    };
  });

  const claimableSeasonsCount = seasons.filter((s) => s.canClaim).length;
  const claimableFestivalCount = activeFestival && activeFestival.canClaim ? 1 : 0;

  return {
    collectedCount: collectedSet.size,
    totalCount: SOLAR_ALMANAC_CARDS.length,
    currentTermId: curTerm,
    cards,
    seasons,
    activeFestival,
    claimableSeasonsCount,
    claimableFestivalCount,
    totalClaimableCount: claimableSeasonsCount + claimableFestivalCount,
    completedFestivalCount: almanac ? almanac.completedFestivals.length : 0
  };
}
