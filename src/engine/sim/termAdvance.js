import { getSolarTerm } from '../../data/solarTerms.js';
import { STAGE1_EVENTS } from '../../data/events.js';
import {
  getTeamSpecialtyBonus,
  accrueSpecialtyTerm
} from '../specialties.js';
import {
  onOrdersTermAdvance,
  deliverOrder,
  getOrderProgress
} from '../orders.js';
import {
  runAutomationOnTermAdvance,
  getKeeperSpoilGuardBonus
} from '../automation.js';
import { onVillageScoreTermAdvance } from '../villageScore.js';
import { onAlmanacTermAdvance } from '../solarFestivals.js';
import { maybeTriggerVillagerStory } from '../villagerStories.js';
import { onMarketTermAdvance } from '../market.js';
import { settleSeasonContracts } from '../contractPlots.js';
import {
  addChronicle,
  pushFeedback,
  hasTech,
  getUnlockedFields,
  isCanalUnlocked,
  openModal
} from './simCore.js';
import {
  getTileWorkers,
  getPopulationSummary,
  createRecruitVillager
} from './villagerOps.js';
import { checkVictory } from './milestoneCheck.js';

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
    checkVictory(state);
    return { ok: true, msg: resultText };
  }

  if (state.activeModal.kind === 'victory') {
    state.freePlayAfterVictory = true;
  }
  state.activeModal = null;
  return { ok: true, msg: '已确认' };
}

export function applySpecialtyTermProgress(state) {
  const levelUps = accrueSpecialtyTerm(state);
  levelUps.forEach((u) => {
    const tileId = u.tileId || (state.tiles.find((t) => t.kind === 'hq') || {}).id || null;
    pushFeedback(state, { type: 'proficiency', tileId, text: `${u.name} ${u.specName}★${u.stars}`, tone: 'gold' });
    if (u.stars >= 3) {
      addChronicle(state, `社员练成${u.title}：${u.name}`, `「${u.name}」在本行当里越干越精，${u.specName}熟练度升至 ${u.stars} 星（${u.title}），对口岗位加成再上一层！`);
    }
  });
  return levelUps;
}

export function runSeasonSettlement(state, termName) {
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

  state.seasonWorkpoints = 0;
  state.seasonGrainHarvested = 0;
  state.hadSickThisSeason = false;

  checkVictory(state);
  if (!state.activeModal) {
    openModal(state, 'settlement', summary);
  }
}

export function advanceTerm(state, rng) {
  const prevSeason = getSolarTerm(state.termIndex).season;
  state.totalTermsElapsed += 1;
  state.termIndex += 1;
  if (state.termIndex >= 24) {
    state.termIndex = 0;
    state.year += 1;
    if (state.quotaMultiplier > 1.0 && state.safeHarvestStreak >= 1) {
      state.quotaMultiplier = 1.0;
    }
  }

  const term = getSolarTerm(state.termIndex);

  applySpecialtyTermProgress(state); // 社员特长：对口岗位干满一个节气累积熟练度

  state.villagers.forEach((v) => {
    if (v.sickTerms > 0) v.sickTerms -= 1;
  });

  if (state.selfPlotPausedTerms > 0) {
    state.selfPlotPausedTerms -= 1;
  }

  // 所有已落成集体畜圈的老黄牛健康度随照看情况变化
  state.tiles.forEach((t) => {
    if (t.kind === 'livestock' && t.fog === 'unlocked' && typeof t.oxHealth === 'number') {
      const oxDelta = getTileWorkers(state, t.id).length > 0 ? 4 : -6;
      t.oxHealth = Math.max(30, Math.min(100, t.oxHealth + oxDelta));
    }
  });

  // 公社任务板：到期结算（只扣少量声望）+ 补单（不弹窗）
  onOrdersTermAdvance(state);

  // P1 村委三岗自动化 + 季末村容评比（不弹窗）
  runAutomationOnTermAdvance(state, {
    deliverOrder,
    isOrderDeliverable: (s, o) => getOrderProgress(s, o).deliverable
  });
  onVillageScoreTermAdvance(state);

  // P2 二十四节气农谚点亮与限时盛事 + 社员小故事（均不弹窗，离线安静模式兼容）
  onAlmanacTermAdvance(state);
  maybeTriggerVillagerStory(state, rng);

  // S2 自由集市：节气行情刷新与防通胀额度重置（不弹窗，离线安静模式兼容）
  onMarketTermAdvance(state);

  // S2 联产承包责任制：跨季结算包干田定额与超产留成（未解锁科技时零成本直接返回）
  if (prevSeason !== term.season) {
    settleSeasonContracts(state, prevSeason);
  }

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

  if (term.keyNode) {
    state.lastToast = `节气节点【${term.keyNode}】${term.name}：${term.proverb}`;
  }

  if (state.termIndex >= 9 && state.termIndex <= 12 && !hasTech(state, 'granary_expand') && state.grain > 600) {
    const keeperGuard = Math.min(
      0.85,
      getTeamSpecialtyBonus(state, 'spoilGuard').value + (getKeeperSpoilGuardBonus(state) || 0)
    ); // 社员特长 + 保管员自动化防潮减损
    const spoil = Math.round((state.grain - 600) * 0.03 * (1 - keeperGuard));
    if (spoil > 0) {
      state.grain = Math.max(0, state.grain - spoil);
      state.lastToast = `盛夏防潮预警：粮仓未完成防潮扩容，存粮受潮损耗 ${spoil} 斤！`;
    }
  }

  if (state.grain <= 0) {
    state.starveTerms += 1;
    state.morale = Math.max(15, state.morale - 12);
    if (state.starveTerms >= 1) {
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

  // 自然迁入：存粮充裕、士气良好且有空床位时，节气交替概率吸引新社员迁入
  if (state.grain > 0 && !state.activeModal) {
    const popSummary = getPopulationSummary(state);
    if (popSummary.migrationReady && rng() < popSummary.migrationChance) {
      const targetDorm = state.tiles.find((t) => t.kind === 'dorm' && t.fog === 'unlocked');
      const newcomer = createRecruitVillager(state, rng);
      state.villagers.push(newcomer);
      const dormName = targetDorm ? targetDorm.name.replace(/（.*）/, '') : '社员民房';
      state.lastToast = `喜报：新社员「${newcomer.name}」（${newcomer.role}）慕名迁入${dormName}（人口 ${state.villagers.length}/${popSummary.cap}）！`;
      addChronicle(
        state,
        `新户迁入：${newcomer.name}`,
        `青禾村粮足人和、新房宽敞，邻村「${newcomer.name}」（${newcomer.role}）主动申请落户加入生产队！`
      );
      if (targetDorm) {
        pushFeedback(state, { type: 'recruit', tileId: targetDorm.id, text: '+1 新户迁入', tone: 'gold' });
      }
    }
  }

  if (state.termIndex === 15 || state.termIndex === 23) {
    runSeasonSettlement(state, term.name);
    return;
  }

  if (state.termIndex === 10 && !state.triggeredEvents.includes('scripted_drought') && !isCanalUnlocked(state)) {
    state.triggeredEvents.push('scripted_drought');
    state.droughtActive = true;
    state.weather = '旱情吃紧';
    openModal(state, 'event', { eventId: 'scripted_drought' });
    return;
  }

  if (
    !state.triggeredEvents.includes('terrace_campaign') &&
    (getUnlockedFields(state).length >= 3 || (state.year >= 1966 && state.termIndex === 2))
  ) {
    state.triggeredEvents.push('terrace_campaign');
    openModal(state, 'event', { eventId: 'terrace_campaign' });
    return;
  }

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
