import test from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState } from '../src/data/initialState.js';
import { SOLAR_TERMS } from '../src/data/solarTerms.js';

import {
  LEGACY_STORAGE_KEY,
  LEGACY_PERKS,
  LEGACY_MIN_YEAR,
  ensureLegacyState,
  recordLegacyHarvest,
  calculateChroniclePoints,
  canAscendEra,
  purchaseLegacyPerk,
  getLegacyBonuses,
  buildNextEraState,
  loadLegacyFromStorage
} from '../src/engine/legacy.js';

import {
  SOLAR_ALMANAC_CARDS,
  SOLAR_FESTIVALS,
  ensureAlmanacState,
  onAlmanacTermAdvance,
  claimSeasonCollectionBonus,
  claimFestivalReward,
  getActiveFestival,
  getFestivalBonuses,
  getAlmanacSummary
} from '../src/engine/solarFestivals.js';

import {
  VILLAGER_STORY_TEMPLATES,
  STORY_THEMES,
  ensureStoriesState,
  maybeTriggerVillagerStory,
  resolveVillagerStory,
  getStoryMigrationBonus,
  getStoriesSummary
} from '../src/engine/villagerStories.js';

import {
  getP2HudKey,
  getP2PanelKey,
  getP2BadgeCount,
  renderP2HudButtonHtml,
  renderP2DrawerHtml
} from '../src/ui/p2Views.js';

function createMockStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    _map: map
  };
}

// =========================================================================
// 1. 时代传承 / 转生村志点
// =========================================================================
test('Legacy catalog & chronicle points calculation scale with grain, pop, rep, flags, milestones, and victory', () => {
  assert.equal(LEGACY_STORAGE_KEY, 'farm_chronicles_legacy_v1');
  assert.ok(LEGACY_PERKS.length >= 6 && LEGACY_PERKS.length <= 8);
  for (const perk of LEGACY_PERKS) {
    assert.equal(perk.maxLevel, 3);
    assert.equal(perk.costs.length, 3);
    assert.equal(perk.levelSummary.length, 3);
  }

  const state = createInitialState();
  ensureLegacyState(state, null);

  // 1965 开局未满 1968 且未胜利 -> 不可转生
  const earlyCheck = canAscendEra(state);
  assert.equal(earlyCheck.ok, false);
  assert.equal(earlyCheck.minYear, LEGACY_MIN_YEAR);

  const basePts = calculateChroniclePoints(state);
  assert.ok(basePts.total >= 0);
  assert.ok(Array.isArray(basePts.breakdown) && basePts.breakdown.length >= 6);

  // 推进经营成果：累计产粮 3000、人口 16、声望 85、红旗 2、里程碑达成、步入 1969 且胜利
  recordLegacyHarvest(state, 3000);
  state.legacy.runStats.peakPopulation = 16;
  state.reputation = 85;
  state.redFlags = 2;
  state.year = 1969;
  state.victoryAchieved = true;
  // 模拟开垦第 3 块熟田 & 疏通古渠
  state.tiles.push({ id: 'F99', kind: 'field', fog: 'unlocked' });
  const canal = state.tiles.find((t) => t.kind === 'canal');
  if (canal) canal.fog = 'unlocked';

  const richPts = calculateChroniclePoints(state);
  assert.ok(richPts.total > basePts.total + 60, `expected substantial points, got ${richPts.total}`);
  assert.equal(richPts.metrics.victoryBonus, true);
  assert.equal(richPts.metrics.milestonesDone, 3); // 3 fields + canal + redFlag

  const readyCheck = canAscendEra(state);
  assert.equal(readyCheck.ok, true);
  assert.equal(readyCheck.projectedPoints, richPts.total);

  // 提前胜利（即使年份 < 1968）也允许载入村志
  state.year = 1966;
  assert.equal(canAscendEra(state).ok, true);
});

test('Legacy perk upgrades deduct points, cap at Lv.3, compute bonuses, and persist across buildNextEraState', () => {
  const storage = createMockStorage();
  const state = createInitialState();
  ensureLegacyState(state, null);
  ensureAlmanacState(state);
  ensureStoriesState(state);

  // 点亮部分农谚与故事，准备跨越世代验证保留
  state.almanac.collectedIds = [0, 1, 2, 4, 8];
  state.stories.unlockedIds = ['story_seed_listening', 'story_red_paper_window'];

  // 推进至 1968 年并积累成绩，开启第 2 世
  state.year = 1968;
  recordLegacyHarvest(state, 2500);
  state.redFlags = 2;
  state.reputation = 80;

  const gen2 = buildNextEraState(state, createInitialState, { storage });
  assert.ok(gen2, 'expected next era state to be created');
  assert.equal(gen2.year, 1965);
  assert.equal(gen2.legacy.generation, 2);
  assert.ok(gen2.legacy.points > 20);
  assert.equal(gen2.legacy.eraHistory.length, 1);
  assert.equal(gen2.legacy.eraHistory[0].generation, 1);

  // 农谚与社员人物志图鉴跨周目完整保留
  for (const termId of [0, 1, 2, 4, 8]) {
    assert.ok(gen2.almanac.collectedIds.includes(termId));
    assert.ok(gen2.legacy.archiveAlmanacIds.includes(termId));
  }
  assert.ok(gen2.stories.unlockedIds.includes('story_seed_listening'));
  assert.ok(gen2.stories.unlockedIds.includes('story_red_paper_window'));

  // 验证独立 storage key 已写入
  const saved = loadLegacyFromStorage(storage);
  assert.ok(saved);
  assert.equal(saved.generation, 2);

  // 购买天赋：老把式传帮带 Lv.3、江淮良种底子 Lv.2、集体基建积累 Lv.1、红旗声望 Lv.1
  gen2.legacy.points = 300;
  assert.equal(purchaseLegacyPerk(gen2.legacy, 'veteran_mentorship', storage).ok, true);
  assert.equal(purchaseLegacyPerk(gen2.legacy, 'veteran_mentorship', storage).ok, true);
  assert.equal(purchaseLegacyPerk(gen2.legacy, 'veteran_mentorship', storage).ok, true);
  // 满级后不可再买
  assert.equal(purchaseLegacyPerk(gen2.legacy, 'veteran_mentorship', storage).ok, false);

  assert.equal(purchaseLegacyPerk(gen2, 'jianghuai_seeds', storage).ok, true);
  assert.equal(purchaseLegacyPerk(gen2, 'jianghuai_seeds', storage).ok, true);
  assert.equal(purchaseLegacyPerk(gen2, 'collective_foundation', storage).ok, true);
  assert.equal(purchaseLegacyPerk(gen2, 'red_flag_prestige', storage).ok, true);
  assert.equal(purchaseLegacyPerk(gen2, 'artisan_housing', storage).ok, true);

  const bonuses = getLegacyBonuses(gen2);
  assert.equal(bonuses.yieldBonus, 0.10);
  assert.equal(bonuses.yieldMult, 1.1);
  assert.equal(bonuses.proficiencyMult, 1.75);
  assert.equal(bonuses.starterStarBoostCount, 2);
  assert.equal(bonuses.startGrain, 120);
  assert.equal(bonuses.startWorkpoints, 40);
  assert.equal(bonuses.startManure, 2);
  assert.equal(bonuses.startReputation, 8);
  assert.equal(bonuses.buildCostDiscount, 0.08);

  // 再次转生进入第 3 世，验证开局加成真实应用到新状态！
  gen2.year = 1970;
  const gen3 = buildNextEraState(gen2, createInitialState, { storage });
  assert.equal(gen3.legacy.generation, 3);
  assert.equal(gen3.grain, 460 + 120);
  assert.equal(gen3.workpoints, 40);
  assert.equal(gen3.manure, 3 + 2);
  assert.equal(gen3.reputation, 55 + 8);
  const twoStarVillagers = gen3.villagers.filter((v) => v.specialty && v.specialty.stars >= 2);
  assert.ok(twoStarVillagers.length >= 2, 'Lv.3 老把式传帮带应使开局至少 2 名社员升至 2 星');
});

// =========================================================================
// 2. 二十四节气农谚图鉴 & 6 大节气限时盛事
// =========================================================================
test('Solar almanac lights up all 24 solar term cards and grants seasonal 6-card collection bonuses', () => {
  assert.equal(SOLAR_ALMANAC_CARDS.length, 24);
  assert.equal(SOLAR_FESTIVALS.length, 6);
  for (let i = 0; i < 24; i++) {
    assert.equal(SOLAR_ALMANAC_CARDS[i].id, SOLAR_TERMS[i].id);
    assert.equal(SOLAR_ALMANAC_CARDS[i].name, SOLAR_TERMS[i].name);
    assert.ok(SOLAR_ALMANAC_CARDS[i].farmingTip.length > 6);
    assert.ok(SOLAR_ALMANAC_CARDS[i].historyNote.length > 6);
  }

  const state = createInitialState(); // 惊蛰 (termIndex = 2)
  ensureAlmanacState(state);
  assert.ok(state.almanac.collectedIds.includes(2));

  // 春季尚缺 5 张 -> 领奖应被拒
  assert.equal(claimSeasonCollectionBonus(state, '春').ok, false);

  // 模拟推进一整年 24 个节气
  for (let step = 0; step < 24; step++) {
    state.termIndex = (state.termIndex + 1) % 24;
    if (state.termIndex === 0) state.year += 1;
    state.totalTermsElapsed += 1;
    onAlmanacTermAdvance(state);
  }

  const summary = getAlmanacSummary(state);
  assert.equal(summary.collectedCount, 24);
  assert.equal(summary.claimableSeasonsCount, 4);

  const wpBefore = state.workpoints;
  const repBefore = state.reputation;
  const springRes = claimSeasonCollectionBonus(state, '春');
  assert.equal(springRes.ok, true);
  assert.ok(state.workpoints > wpBefore);
  assert.ok(state.reputation >= repBefore);

  // 不可重复领取同一季节奖
  assert.equal(claimSeasonCollectionBonus(state, '春').ok, false);
  // 英文季名同样支持
  assert.equal(claimSeasonCollectionBonus(state, 'winter').ok, true);
});

test('Solar festivals activate on target terms, evaluate goals, claim rewards, and auto-settle silently in offlineQuiet', () => {
  const state = createInitialState();
  ensureLegacyState(state, null);
  ensureAlmanacState(state);

  // 进入清明 (termId = 4): 抢种大会战
  state.termIndex = 4;
  state.totalTermsElapsed = 2;
  const adv = onAlmanacTermAdvance(state);
  assert.ok(adv.activatedFestival);
  assert.equal(adv.activatedFestival.id, 'qingming_sowing');
  assert.equal(state.activeModal, null);

  const buffs = getFestivalBonuses(state);
  assert.ok(buffs.buildSpeedBonus > 0);

  // 初始仅 B1 播种，未满 2 块熟田 -> 不可领奖
  assert.equal(getActiveFestival(state).canClaim, false);
  assert.equal(claimFestivalReward(state).ok, false);

  // 给 B2 播上大豆 -> 达成 2 块在播熟田
  const b2 = state.tiles.find((t) => t.id === 'B2');
  b2.cropId = 'soybean';
  const activeNow = getActiveFestival(state);
  assert.equal(activeNow.completed, true);
  assert.equal(activeNow.canClaim, true);

  const grainBefore = state.grain;
  const claimRes = claimFestivalReward(state);
  assert.equal(claimRes.ok, true);
  assert.ok(state.grain > grainBefore);
  assert.equal(claimFestivalReward(state).ok, false);

  // 测试 offlineQuiet 模式：大暑抗旱护苗达成但未手动领奖，在下一节气推进时自动静默结算且绝不弹窗
  state.offlineQuiet = true;
  state.termIndex = 11; // 大暑
  state.totalTermsElapsed = 9;
  const canal = state.tiles.find((t) => t.kind === 'canal');
  if (canal) canal.fog = 'unlocked'; // 古渠通水直接达成抗旱护苗
  onAlmanacTermAdvance(state);
  assert.equal(getActiveFestival(state).id, 'dashu_drought');
  assert.equal(getActiveFestival(state).completed, true);
  assert.equal(state.activeModal, null);

  // 推进至立秋 (12)，自动结算大暑盛事并点亮立秋农谚卡
  const wpBeforeAuto = state.workpoints;
  state.termIndex = 12;
  state.totalTermsElapsed = 10;
  const nextAdv = onAlmanacTermAdvance(state);
  assert.ok(nextAdv.autoSettledFestival && nextAdv.autoSettledFestival.ok);
  assert.ok(nextAdv.newlyLitCard && nextAdv.newlyLitCard.id === 12);
  assert.ok(state.workpoints > wpBeforeAuto);
  assert.equal(state.activeModal, null);
  delete state.offlineQuiet;
});

// =========================================================================
// 3. 社员小故事 & 人物志图鉴
// =========================================================================
test('Villager stories catalog has 22 templates across 4 themes, casts live villagers, never interrupts, and resolves effects', () => {
  assert.ok(VILLAGER_STORY_TEMPLATES.length >= 18 && VILLAGER_STORY_TEMPLATES.length <= 24);
  for (const themeId of ['mentorship', 'youth', 'marriage', 'craft']) {
    assert.ok(STORY_THEMES[themeId]);
    const count = VILLAGER_STORY_TEMPLATES.filter((t) => t.theme === themeId).length;
    assert.ok(count >= 4, `theme ${themeId} should have rich templates, got ${count}`);
  }

  const state = createInitialState();
  ensureLegacyState(state, null);
  ensureStoriesState(state);

  // 强制触发一篇老把式传艺故事，验证动态代入真实在队社员姓名且不弹窗
  const villagerNames = new Set(state.villagers.map((v) => v.name));
  const inst = maybeTriggerVillagerStory(state, () => 0.1, { force: true, templateId: 'story_seed_listening' });
  assert.ok(inst);
  assert.ok(villagerNames.has(inst.leadName));
  assert.ok(villagerNames.has(inst.partnerName));
  assert.notEqual(inst.leadId, inst.partnerId);
  assert.equal(inst.text.includes('{lead}'), false);
  assert.equal(inst.text.includes('{partner}'), false);
  assert.equal(state.activeModal, null);
  assert.equal(state.stories.pending.length, 1);
  assert.ok(state.stories.unlockedIds.includes('story_seed_listening'));
  assert.ok(state.legacy.archiveStoryIds.includes('story_seed_listening'));

  // 做出选择并验证熟练度经验与士气变化
  const partnerBefore = state.villagers.find((v) => v.id === inst.partnerId);
  const expBefore = partnerBefore.specialty.exp + (partnerBefore.specialty.stars - 1) * 10;
  const moraleBefore = state.morale;

  const res = resolveVillagerStory(state, inst.id, 'practice_soil');
  assert.equal(res.ok, true);
  assert.equal(state.stories.pending.length, 0);
  assert.equal(state.stories.resolvedHistory.length, 1);
  const expAfter = partnerBefore.specialty.exp + (partnerBefore.specialty.stars - 1) * 10;
  assert.ok(expAfter > expBefore, 'partner proficiency should increase');
  assert.ok(state.morale >= moraleBefore);

  // 婚嫁添丁故事触发迁入加成
  state.offlineQuiet = true;
  const wedding = maybeTriggerVillagerStory(state, () => 0.2, { force: true, templateId: 'story_red_paper_window' });
  assert.ok(wedding);
  assert.equal(state.activeModal, null, 'offlineQuiet should not open modal');
  delete state.offlineQuiet;

  const wRes = resolveVillagerStory(state, wedding.id, 'warm_wedding');
  assert.equal(wRes.ok, true);
  const boost = getStoryMigrationBonus(state);
  assert.equal(boost.active, true);
  assert.ok(boost.bonus > 0);
  assert.equal(boost.remainingTerms, 3);

  const summary = getStoriesSummary(state);
  assert.equal(summary.unlockedCount, 2);
  assert.equal(summary.totalTemplates, VILLAGER_STORY_TEMPLATES.length);
});

// =========================================================================
// 4. 旧存档兼容（缺失 legacy / almanac / stories）
// =========================================================================
test('Legacy save compatibility: bare save without P2 fields upgrades cleanly without losing existing data', () => {
  const oldSave = {
    year: 1967,
    termIndex: 8,
    totalTermsElapsed: 30,
    grain: 720,
    grainCap: 2000,
    workpoints: 180,
    seasonWorkpoints: 95,
    seasonGrainHarvested: 240,
    morale: 82,
    reputation: 68,
    manure: 4,
    redFlags: 1,
    tiles: [
      { id: 'A1', kind: 'hq', fog: 'unlocked', level: 1 },
      { id: 'B1', kind: 'field', fog: 'unlocked', fertility: 70, moisture: 65, cropId: 'rice' }
    ],
    villagers: [
      { id: 'v1', name: '陈大柱', gender: 'm', ageGroup: 'adult', role: '生产队长', tier: 'strong', stamina: 90, sickTerms: 0 },
      { id: 'v2', name: '林秀兰', gender: 'f', ageGroup: 'adult', role: '赤脚农技员', tier: 'tech', stamina: 88, sickTerms: 0 },
      { id: 'v3', name: '周老栓', gender: 'm', ageGroup: 'elder', role: '老把式饲养员', tier: 'elder', stamina: 85, sickTerms: 0 },
      { id: 'v4', name: '刘小栓', gender: 'm', ageGroup: 'youth', role: '半劳力', tier: 'half', stamina: 86, sickTerms: 0 }
    ],
    chronicle: []
  };

  ensureLegacyState(oldSave, null);
  ensureAlmanacState(oldSave);
  ensureStoriesState(oldSave);

  assert.equal(oldSave.grain, 720);
  assert.equal(oldSave.legacy.generation, 1);
  assert.ok(oldSave.almanac.collectedIds.includes(8));
  assert.equal(getActiveFestival(oldSave).id, 'mangzhong_rush');
  assert.equal(getActiveFestival(oldSave).completed, true); // seasonGrainHarvested 240 >= 200
  assert.deepEqual(oldSave.stories.pending, []);
});

// =========================================================================
// 5. UI 渲染与签名键 (`src/ui/p2Views.js`)
// =========================================================================
test('P2 UI renders all 3 tabs, HUD button badge counts, cache keys, and data-p2-action attributes', () => {
  const state = createInitialState();
  ensureLegacyState(state, null);
  ensureAlmanacState(state);
  ensureStoriesState(state);

  // 制造 3 类角标：1 个可领节气盛事 + 1 个待读故事 + 若干可购村志传承
  state.termIndex = 4;
  state.tiles.find((t) => t.id === 'B2').cropId = 'soybean';
  onAlmanacTermAdvance(state);
  maybeTriggerVillagerStory(state, () => 0.1, { force: true, templateId: 'story_oil_lamp_notes' });
  state.legacy.points = 50;

  const badge = getP2BadgeCount(state);
  assert.equal(badge.almanac, 1);
  assert.equal(badge.stories, 1);
  assert.ok(badge.legacy >= 1);
  assert.equal(badge.total, badge.almanac + badge.stories + badge.legacy);

  const hudKey1 = getP2HudKey(state);
  const hudBtn = renderP2HudButtonHtml({ state, mobile: false });
  assert.ok(hudBtn.includes('btn-p2'));
  assert.ok(hudBtn.includes(`>${badge.total}</em>`));

  // Tab 1: 节气农谚
  const almanacHtml = renderP2DrawerHtml(state, { activeTab: 'almanac', mobile: false });
  assert.ok(almanacHtml.includes('清明 · 抢种大会战'));
  assert.ok(almanacHtml.includes('data-p2-action="claim-festival"'));
  assert.ok(almanacHtml.includes('data-p2-action="claim-season"'));
  assert.ok(almanacHtml.includes('data-p2-action="switch-tab"'));

  // Tab 2: 社员故事
  const storiesHtml = renderP2DrawerHtml(state, { activeTab: 'stories', mobile: false });
  assert.ok(storiesHtml.includes('煤油灯下的农技本'));
  assert.ok(storiesHtml.includes('data-p2-action="story-choice"'));
  assert.ok(storiesHtml.includes('青禾人物志图鉴'));

  // Tab 3: 时代传承
  const legacyHtml = renderP2DrawerHtml(state, { activeTab: 'legacy', mobile: true });
  assert.ok(legacyHtml.includes('is-mobile'));
  assert.ok(legacyHtml.includes('老把式传帮带'));
  assert.ok(legacyHtml.includes('data-p2-action="buy-perk"'));
  assert.ok(legacyHtml.includes('data-p2-action="ascend-era"'));

  // 签名键在状态变化后能准确失效
  const panelKeyBefore = getP2PanelKey(state, 'almanac', false);
  claimFestivalReward(state);
  const panelKeyAfter = getP2PanelKey(state, 'almanac', false);
  const hudKey2 = getP2HudKey(state);
  assert.notEqual(panelKeyBefore, panelKeyAfter);
  assert.notEqual(hudKey1, hudKey2);
});
