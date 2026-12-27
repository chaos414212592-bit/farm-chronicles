// 社员小故事引擎（动态匹配真实在队社员 + 非打断式待读队列 + 人物志图鉴 + 互动结算）
//
// 设计原则：
// - 故事触发写入 `state.stories.pending`（上限 3 条），绝不弹出阻断玩法的模态框
// - `offlineQuiet` 模式下照常可安全推进与保留待读故事，不丢内容
// - 已解锁模板 ID 写入 `state.stories.unlockedIds`，并同步镜像到 `state.legacy.archiveStoryIds` 实现跨周目保留

import {
  STORY_THEMES,
  STORY_THEME_ORDER,
  VILLAGER_STORY_TEMPLATES,
  getStoryTemplate
} from '../data/villagerStories.js';
import { getSolarTerm } from '../data/solarTerms.js';
import { ensureSpecialtyState, getVillagerSpecialty, gainProficiency } from './specialties.js';

export { STORY_THEMES, STORY_THEME_ORDER, VILLAGER_STORY_TEMPLATES, getStoryTemplate };

export const STORIES_STATE_VERSION = 1;
export const MAX_PENDING_STORIES = 3;
export const STORY_TRIGGER_COOLDOWN_TERMS = 2;
export const STORY_BASE_TRIGGER_CHANCE = 0.50;
export const STORY_DRY_STREAK_STEP = 0.15;
export const STORY_PITY_DRY_STREAK = 4;
export const STORY_FIRST_YEAR_TERMS = 12;
export const STORY_FIRST_YEAR_TARGET = 2;
export const STORY_MIGRATION_BOOST_VALUE = 0.12;

function uniqueStrings(arr) {
  const set = new Set();
  if (Array.isArray(arr)) {
    for (const item of arr) {
      if (typeof item === 'string' && item.trim()) set.add(item.trim());
    }
  }
  return Array.from(set);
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

function getPopulationCapSafe(state) {
  if (!state || !Array.isArray(state.tiles)) return 10;
  let cap = 0;
  const dormBeds = { 1: 4, 2: 6, 3: 8 };
  for (const t of state.tiles) {
    if (t.fog !== 'unlocked') continue;
    if (t.kind === 'hq') cap += 2;
    if (t.kind === 'dorm') {
      const lv = (state.buildingLevels && state.buildingLevels[t.id]) || t.level || 1;
      cap += dormBeds[lv] || 4;
    }
  }
  return Math.max(2, cap);
}

function syncStoriesToLegacyArchive(state, stories) {
  if (state && state.legacy && typeof state.legacy === 'object') {
    const merged = uniqueStrings([
      ...(Array.isArray(state.legacy.archiveStoryIds) ? state.legacy.archiveStoryIds : []),
      ...stories.unlockedIds
    ]);
    state.legacy.archiveStoryIds = merged;
    stories.unlockedIds = [...merged];
  }
}

/** 规范化 `state.stories`（兼容旧存档与跨周目图鉴同步） */
export function ensureStoriesState(state) {
  if (!state || typeof state !== 'object') return null;
  const raw = state.stories && typeof state.stories === 'object' ? state.stories : {};
  const rawPending = Array.isArray(raw.pending)
    ? raw.pending.filter((p) => p && typeof p === 'object')
    : [];
  const unlockedIds = uniqueStrings([
    ...(Array.isArray(raw.unlockedIds) ? raw.unlockedIds : []),
    ...rawPending.map((p) => p.templateId),
    ...(state.legacy && Array.isArray(state.legacy.archiveStoryIds) ? state.legacy.archiveStoryIds : [])
  ]);

  const stories = {
    version: STORIES_STATE_VERSION,
    pending: rawPending.slice(0, MAX_PENDING_STORIES).map((p) => ({ ...p })),
    resolvedHistory: Array.isArray(raw.resolvedHistory) ? raw.resolvedHistory.slice(0, 24) : [],
    unlockedIds,
    nextSeq: Math.max(1, Math.floor(Number(raw.nextSeq) || 1)),
    lastTriggerTerm: typeof raw.lastTriggerTerm === 'number' ? raw.lastTriggerTerm : -99,
    dryStreak: Math.max(0, Math.floor(Number(raw.dryStreak) || 0)),
    migrationBoostTerms: Math.max(0, Math.floor(Number(raw.migrationBoostTerms) || 0)),
    migrationBoostValue: Number(raw.migrationBoostValue) || 0
  };
  if (stories.migrationBoostTerms <= 0) {
    stories.migrationBoostValue = 0;
  }

  state.stories = stories;
  syncStoriesToLegacyArchive(state, stories);
  return stories;
}

function scoreVillagerMatch(v, criteria) {
  if (!v || !criteria) return 1;
  let score = 0;
  let checked = 0;
  const sp = getVillagerSpecialty(v);

  if (Array.isArray(criteria.specialties) && criteria.specialties.length > 0) {
    checked += 1;
    if (sp && criteria.specialties.includes(sp.id)) score += 4;
  }
  if (Array.isArray(criteria.ageGroups) && criteria.ageGroups.length > 0) {
    checked += 1;
    if (criteria.ageGroups.includes(v.ageGroup)) score += 3;
  }
  if (Array.isArray(criteria.tiers) && criteria.tiers.length > 0) {
    checked += 1;
    if (criteria.tiers.includes(v.tier)) score += 2;
  }
  if (Array.isArray(criteria.genders) && criteria.genders.length > 0) {
    checked += 1;
    if (criteria.genders.includes(v.gender)) score += 3;
  }
  if (checked === 0) return 1;
  return score;
}

function pickFromWeighted(list, rng) {
  if (!list.length) return null;
  const idx = Math.max(0, Math.min(list.length - 1, Math.floor(rng() * list.length)));
  return list[idx];
}

function castVillagersForTemplate(state, tpl, rng) {
  const all = Array.isArray(state.villagers) ? state.villagers : [];
  if (all.length === 0) return null;
  const healthy = all.filter((v) => (v.sickTerms || 0) <= 0);
  const pool = healthy.length >= 2 ? healthy : all;

  const leadCriteria = (tpl.cast && tpl.cast.lead) || {};
  const leadScored = pool.map((v) => ({ v, s: scoreVillagerMatch(v, leadCriteria) }));
  const maxLeadScore = Math.max(...leadScored.map((x) => x.s));
  // 若模板有严格性别/老把式要求且全队无任何匹配，优先挑最高分（确保可灵活适配不同阵容，但严格性别条件若全队无人匹配则返回 null）
  if (Array.isArray(leadCriteria.genders) && leadCriteria.genders.length > 0) {
    const genderMatched = pool.filter((v) => leadCriteria.genders.includes(v.gender));
    if (genderMatched.length === 0) return null;
  }
  const leadCandidates = leadScored.filter((x) => x.s === maxLeadScore).map((x) => x.v);
  const lead = pickFromWeighted(leadCandidates, rng);
  if (!lead) return null;

  let partner = null;
  if (tpl.cast && tpl.cast.partner && pool.length >= 2) {
    const others = pool.filter((v) => v.id !== lead.id);
    const partnerCriteria = tpl.cast.partner;
    if (Array.isArray(partnerCriteria.genders) && partnerCriteria.genders.length > 0) {
      const genderOthers = others.filter((v) => partnerCriteria.genders.includes(v.gender));
      if (genderOthers.length === 0) return null;
    }
    const partnerScored = others.map((v) => ({ v, s: scoreVillagerMatch(v, partnerCriteria) }));
    const maxP = Math.max(...partnerScored.map((x) => x.s));
    const partnerCandidates = partnerScored.filter((x) => x.s === maxP).map((x) => x.v);
    partner = pickFromWeighted(partnerCandidates, rng);
  }
  return { lead, partner };
}

function matchesTemplateConditions(state, tpl) {
  const c = tpl.conditions || {};
  const villagers = Array.isArray(state.villagers) ? state.villagers : [];
  if (c.minPop && villagers.length < c.minPop) return false;
  if (c.minMorale && (Number(state.morale) || 0) < c.minMorale) return false;
  if (c.minYear && (Number(state.year) || 1965) < c.minYear) return false;
  if (c.minGrain && (Number(state.grain) || 0) < c.minGrain) return false;
  if (Array.isArray(c.seasons) && c.seasons.length > 0) {
    const term = getSolarTerm(state.termIndex || 0);
    if (!c.seasons.includes(term.season)) return false;
  }
  if (c.requireVacantBed) {
    const cap = getPopulationCapSafe(state);
    if (villagers.length >= cap) return false;
  }
  if (c.requireTileKind) {
    const has = Array.isArray(state.tiles) && state.tiles.some((t) => t.kind === c.requireTileKind && t.fog === 'unlocked');
    if (!has) return false;
  }
  return true;
}

function interpolateText(str, vars) {
  return String(str || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}

function buildStoryInstance(state, tpl, cast, seq) {
  const term = getSolarTerm(state.termIndex || 0);
  const lead = cast.lead;
  const partner = cast.partner || cast.lead;
  const vars = {
    lead: lead.name,
    leadRole: lead.role || '社员',
    partner: partner.name,
    partnerRole: partner.role || '社员',
    year: state.year || 1965,
    termName: term.name
  };

  return {
    id: `story_${seq}`,
    templateId: tpl.id,
    theme: tpl.theme,
    badge: tpl.badge,
    title: interpolateText(tpl.title, vars),
    text: interpolateText(tpl.text, vars),
    stamp: `${state.year || 1965}年 · ${term.name}`,
    createdAtTerm: Math.floor(Number(state.totalTermsElapsed) || 0),
    leadId: lead.id,
    leadName: lead.name,
    leadRole: lead.role || '社员',
    partnerId: cast.partner ? cast.partner.id : null,
    partnerName: cast.partner ? cast.partner.name : null,
    partnerRole: cast.partner ? (cast.partner.role || '社员') : null,
    choices: tpl.choices.map((ch) => ({
      id: ch.id,
      label: interpolateText(ch.label, vars),
      hint: interpolateText(ch.hint, vars),
      outcomeText: interpolateText(ch.outcomeText, vars),
      effects: { ...(ch.effects || {}) }
    }))
  };
}

function computeStoryTriggerChance(state, stories) {
  if (!state || !stories) {
    return {
      chance: STORY_BASE_TRIGGER_CHANCE,
      pityReady: false,
      firstYearBoostActive: false,
      dryStreak: 0,
      triggeredInRun: 0
    };
  }
  const nowTerm = Math.floor(Number(state.totalTermsElapsed) || 0);
  const triggeredInRun = Math.max(
    stories.pending.length + stories.resolvedHistory.length,
    Math.max(0, (stories.nextSeq || 1) - 1)
  );
  const dryStreak = Math.max(0, Math.floor(Number(stories.dryStreak) || 0));
  const firstYearBoostActive = nowTerm <= STORY_FIRST_YEAR_TERMS && triggeredInRun < STORY_FIRST_YEAR_TARGET;
  if (!firstYearBoostActive) {
    return {
      chance: STORY_BASE_TRIGGER_CHANCE,
      pityReady: false,
      firstYearBoostActive: false,
      dryStreak,
      triggeredInRun
    };
  }
  const pityReady = dryStreak >= STORY_PITY_DRY_STREAK;
  const chance = pityReady
    ? 1
    : Math.min(1, Number((STORY_BASE_TRIGGER_CHANCE + dryStreak * STORY_DRY_STREAK_STEP).toFixed(4)));
  return {
    chance,
    pityReady,
    firstYearBoostActive: true,
    dryStreak,
    triggeredInRun
  };
}

/**
 * 计算当前节气触发社员小故事的有效概率与保底状态：
 * - 首年内（前 12 节气且本周目已触发数 < 2）：每跳过 1 个冷却外节气概率 +0.15，达到 4 节气未触发时保底必出（1.0）
 * - 超出首年窗口或已触发满 2 篇后：恢复基础概率 0.50，保持前后期平滑节奏
 */
export function getStoryTriggerChance(state) {
  const stories = ensureStoriesState(state);
  return computeStoryTriggerChance(state, stories);
}

/**
 * 节气推进时尝试触发一篇社员小故事：
 * - 不弹模态框，仅加入 `state.stories.pending` 队列并点亮人物志图鉴 `unlockedIds`
 * - 首年内（前 12 节气且已触发数 < 2）提供递增加权（+0.15/冷却外节气）与 4 节气保底
 * - 优先抽取尚未解锁过的故事模板，提升收集体验
 * - `offlineQuiet` 模式下严格遵守 `MAX_PENDING_STORIES` 上限保护，不溢出不丢图鉴
 */
export function maybeTriggerVillagerStory(state, rng = Math.random, opts = {}) {
  if (!state || typeof state !== 'object') return null;
  const stories = ensureStoriesState(state);
  ensureSpecialtyState(state);

  // 先递减婚嫁添丁带来的迁入加成倒计时
  if (stories.migrationBoostTerms > 0 && !opts.skipCooldownTick) {
    stories.migrationBoostTerms -= 1;
    if (stories.migrationBoostTerms <= 0) {
      stories.migrationBoostTerms = 0;
      stories.migrationBoostValue = 0;
    }
  }

  if (stories.pending.length >= MAX_PENDING_STORIES) return null;

  const nowTerm = Math.floor(Number(state.totalTermsElapsed) || 0);
  let pityReady = false;
  if (!opts.force) {
    if (nowTerm - stories.lastTriggerTerm < STORY_TRIGGER_COOLDOWN_TERMS) return null;
    const pacing = computeStoryTriggerChance(state, stories);
    pityReady = pacing.pityReady;
    if (!pityReady && rng() > pacing.chance) {
      stories.dryStreak += 1;
      return null;
    }
  }

  const pendingTemplateIds = new Set(stories.pending.map((p) => p.templateId));
  const recentTemplateIds = new Set(stories.resolvedHistory.slice(0, 6).map((h) => h.templateId));
  const unlockedSet = new Set(stories.unlockedIds);

  let eligible = VILLAGER_STORY_TEMPLATES.filter((tpl) => {
    if (opts.templateId && tpl.id !== opts.templateId) return false;
    if (pendingTemplateIds.has(tpl.id)) return false;
    if (!opts.force && recentTemplateIds.has(tpl.id)) return false;
    if (!opts.force && !matchesTemplateConditions(state, tpl)) return false;
    return true;
  });

  if (eligible.length === 0 && (opts.force || pityReady) && !opts.templateId) {
    eligible = VILLAGER_STORY_TEMPLATES.filter(
      (tpl) => !pendingTemplateIds.has(tpl.id) && matchesTemplateConditions(state, tpl)
    );
    if (eligible.length === 0) {
      eligible = VILLAGER_STORY_TEMPLATES.filter((tpl) => !pendingTemplateIds.has(tpl.id));
    }
  }
  if (eligible.length === 0) {
    if (!opts.force) stories.dryStreak += 1;
    return null;
  }

  // 加权抽取：未解锁模板权重 3，已解锁模板权重 1
  const weighted = [];
  for (const tpl of eligible) {
    const w = unlockedSet.has(tpl.id) ? 1 : 3;
    for (let i = 0; i < w; i++) weighted.push(tpl);
  }

  // 尝试找到能成功选角的模板（保底/恒定 RNG 下加一层顺序兜底确保可成功选角）
  let chosenTpl = null;
  let chosenCast = null;
  for (let tries = 0; tries < 8; tries++) {
    const candidate = pickFromWeighted(weighted, rng);
    if (!candidate) break;
    const cast = castVillagersForTemplate(state, candidate, rng);
    if (cast) {
      chosenTpl = candidate;
      chosenCast = cast;
      break;
    }
  }
  if (!chosenTpl || !chosenCast) {
    for (const candidate of eligible) {
      const cast = castVillagersForTemplate(state, candidate, rng);
      if (cast) {
        chosenTpl = candidate;
        chosenCast = cast;
        break;
      }
    }
  }
  if (!chosenTpl || !chosenCast) {
    if (!opts.force) stories.dryStreak += 1;
    return null;
  }

  const instance = buildStoryInstance(state, chosenTpl, chosenCast, stories.nextSeq);
  stories.nextSeq += 1;
  stories.lastTriggerTerm = nowTerm;
  stories.dryStreak = 0;
  stories.pending.push(instance);

  if (!stories.unlockedIds.includes(chosenTpl.id)) {
    stories.unlockedIds.push(chosenTpl.id);
    syncStoriesToLegacyArchive(state, stories);
  }

  if (!state.offlineQuiet && !state.activeModal) {
    state.lastToast = `社员故事【${instance.title}】（${instance.leadName}）：打开「风物志」抽屉查看并回应！`;
  }
  return instance;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * 玩家对一篇待读社员小故事做出选择并结算效果。
 */
export function resolveVillagerStory(state, storyInstanceId, choiceId) {
  if (!state || typeof state !== 'object') {
    return { ok: false, msg: '无效状态' };
  }
  const stories = ensureStoriesState(state);
  ensureSpecialtyState(state);

  const idx = stories.pending.findIndex((s) => s.id === storyInstanceId);
  if (idx < 0) {
    const msg = '该社员故事已阅毕或不存在';
    state.lastToast = msg;
    return { ok: false, msg };
  }
  const story = stories.pending[idx];
  const choice = Array.isArray(story.choices)
    ? story.choices.find((c) => c.id === choiceId)
    : null;
  if (!choice) {
    const msg = '未找到该互动选项';
    state.lastToast = msg;
    return { ok: false, msg };
  }

  const ef = choice.effects || {};
  const villagers = Array.isArray(state.villagers) ? state.villagers : [];
  const lead = villagers.find((v) => v.id === story.leadId) || null;
  const partner = story.partnerId ? villagers.find((v) => v.id === story.partnerId) || null : null;

  const levelUps = [];
  const summaryParts = [];

  const grantExp = (v, amount) => {
    if (!v || !amount) return;
    const res = gainProficiency(state, v, amount);
    if (res && res.leveledUp) {
      levelUps.push({ villagerId: v.id, name: v.name, stars: res.stars, specName: res.specName });
    }
  };

  if (ef.leadExp && lead) {
    grantExp(lead, ef.leadExp);
    summaryParts.push(`${lead.name} 熟练经验 +${ef.leadExp}`);
  }
  if (ef.partnerExp && partner) {
    grantExp(partner, ef.partnerExp);
    summaryParts.push(`${partner.name} 熟练经验 +${ef.partnerExp}`);
  }
  if (ef.allExp) {
    for (const v of villagers) {
      if ((v.sickTerms || 0) <= 0) grantExp(v, ef.allExp);
    }
    summaryParts.push(`全队熟练经验 +${ef.allExp}`);
  }

  if (ef.leadStamina && lead) {
    lead.stamina = clamp((Number(lead.stamina) || 0) + ef.leadStamina, 5, 100);
    summaryParts.push(`${lead.name} 体力 ${ef.leadStamina > 0 ? '+' : ''}${ef.leadStamina}`);
  }
  if (ef.partnerStamina && partner) {
    partner.stamina = clamp((Number(partner.stamina) || 0) + ef.partnerStamina, 5, 100);
    summaryParts.push(`${partner.name} 体力 ${ef.partnerStamina > 0 ? '+' : ''}${ef.partnerStamina}`);
  }
  if (ef.allStamina) {
    for (const v of villagers) {
      v.stamina = clamp((Number(v.stamina) || 0) + ef.allStamina, 5, 100);
    }
    summaryParts.push(`全队体力 ${ef.allStamina > 0 ? '+' : ''}${ef.allStamina}`);
  }

  if (ef.grain) {
    const cap = Number(state.grainCap) || 2000;
    state.grain = clamp((Number(state.grain) || 0) + ef.grain, 0, cap);
    summaryParts.push(`余粮 ${ef.grain > 0 ? '+' : ''}${ef.grain}`);
  }
  if (ef.workpoints) {
    state.workpoints = Math.max(0, (Number(state.workpoints) || 0) + ef.workpoints);
    if (ef.workpoints > 0) {
      state.seasonWorkpoints = (Number(state.seasonWorkpoints) || 0) + ef.workpoints;
    }
    summaryParts.push(`工分 ${ef.workpoints > 0 ? '+' : ''}${ef.workpoints}`);
  }
  if (ef.manure) {
    state.manure = Math.max(0, (Number(state.manure) || 0) + ef.manure);
    summaryParts.push(`农家肥 ${ef.manure > 0 ? '+' : ''}${ef.manure}`);
  }
  if (ef.morale) {
    state.morale = clamp((Number(state.morale) || 76) + ef.morale, 15, 100);
    summaryParts.push(`士气 ${ef.morale > 0 ? '+' : ''}${ef.morale}`);
  }
  if (ef.reputation) {
    state.reputation = clamp((Number(state.reputation) || 55) + ef.reputation, 0, 100);
    summaryParts.push(`声望 ${ef.reputation > 0 ? '+' : ''}${ef.reputation}`);
  }
  if (ef.migrationBonusTerms && ef.migrationBonusTerms > 0) {
    stories.migrationBoostTerms = Math.max(stories.migrationBoostTerms, ef.migrationBonusTerms);
    stories.migrationBoostValue = STORY_MIGRATION_BOOST_VALUE;
    summaryParts.push(`迁入概率 +${Math.round(STORY_MIGRATION_BOOST_VALUE * 100)}%（持续 ${ef.migrationBonusTerms} 节气）`);
  }

  // 从待读队列移入已阅记录
  stories.pending.splice(idx, 1);
  const castNames = [story.leadName, story.partnerName].filter(Boolean);
  const record = {
    id: story.id,
    templateId: story.templateId,
    theme: story.theme,
    badge: story.badge,
    title: story.title,
    castNames,
    choiceId: choice.id,
    choiceLabel: choice.label,
    outcomeText: choice.outcomeText,
    effectsSummary: summaryParts.join('、'),
    stamp: story.stamp
  };
  stories.resolvedHistory.unshift(record);
  if (stories.resolvedHistory.length > 24) {
    stories.resolvedHistory.length = 24;
  }

  if (!stories.unlockedIds.includes(story.templateId)) {
    stories.unlockedIds.push(story.templateId);
    syncStoriesToLegacyArchive(state, stories);
  }

  appendChronicleSafe(
    state,
    `社员故事：${story.title}`,
    `${choice.outcomeText}${summaryParts.length ? `（${summaryParts.join('、')}）` : ''}`
  );
  emitFeedbackSafe(state, {
    type: 'story',
    tileId: (lead && lead.assignedTileId) || null,
    text: `人物志 · ${story.title}`,
    tone: 'gold'
  });

  const msg = `${choice.outcomeText}${summaryParts.length ? `（${summaryParts.join('、')}）` : ''}`;
  state.lastToast = msg;
  return {
    ok: true,
    msg,
    story: record,
    choice,
    effectsSummary: summaryParts,
    levelUps
  };
}

/** 婚嫁添丁带来的自然迁入概率加成（供 getPopulationSummary 读取） */
export function getStoryMigrationBonus(state) {
  const s = state && state.stories;
  if (!s || (s.migrationBoostTerms || 0) <= 0) {
    return { active: false, bonus: 0, remainingTerms: 0 };
  }
  return {
    active: true,
    bonus: Number(s.migrationBoostValue) || STORY_MIGRATION_BOOST_VALUE,
    remainingTerms: Math.floor(Number(s.migrationBoostTerms) || 0)
  };
}

/** UI 用：社员故事与人物志图鉴摘要 */
export function getStoriesSummary(state) {
  const stories = ensureStoriesState(state);
  const unlockedSet = new Set(stories ? stories.unlockedIds : []);
  const themes = STORY_THEME_ORDER.map((themeId) => {
    const def = STORY_THEMES[themeId];
    const items = VILLAGER_STORY_TEMPLATES
      .filter((t) => t.theme === themeId)
      .map((t) => ({
        id: t.id,
        title: t.title,
        badge: t.badge,
        theme: t.theme,
        unlocked: unlockedSet.has(t.id)
      }));
    const unlockedCount = items.filter((i) => i.unlocked).length;
    return {
      ...def,
      items,
      unlockedCount,
      total: items.length
    };
  });

  return {
    pending: stories ? stories.pending : [],
    pendingCount: stories ? stories.pending.length : 0,
    resolvedHistory: stories ? stories.resolvedHistory : [],
    unlockedIds: stories ? stories.unlockedIds : [],
    unlockedCount: unlockedSet.size,
    totalTemplates: VILLAGER_STORY_TEMPLATES.length,
    dryStreak: stories ? stories.dryStreak : 0,
    themes,
    migrationBoost: getStoryMigrationBonus(state)
  };
}
