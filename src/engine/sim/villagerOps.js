import { VILLAGER_ROSTER, cloneAppearance } from '../../data/villagerRoster.js';
import {
  compareSpecialtyFit,
  planSpecialistAssignments,
  rollRecruitSpecialty
} from '../specialties.js';
import { getReputationBonuses } from '../orders.js';
import {
  CANTEEN_AURA_RADIUS,
  CANTEEN_DORM_REST_BONUS,
  getVillageMigrationBonus
} from '../villageScore.js';
import { getStoryMigrationBonus } from '../villagerStories.js';
import {
  addChronicle,
  pushFeedback,
  getFastLegacyBonuses
} from './simCore.js';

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

// ===== 人口与可升级民房系统 =====

export const POP_GRAIN_PER_TERM = 9;
export const HQ_POP_CAP = 2;
export const RECRUIT_COST_GRAIN = 55;
export const DORM_LEVEL_STATS = {
  1: { cap: 4, restBonus: 0.10, title: '土坯民房' },
  2: { cap: 7, restBonus: 0.18, title: '青砖瓦房院' },
  3: { cap: 12, restBonus: 0.28, title: '二层新村小楼' }
};

export function getDormStats(level = 1) {
  const lv = Math.max(1, Math.min(3, Math.floor(Number(level) || 1)));
  return DORM_LEVEL_STATS[lv];
}

export function getPopulationCap(state) {
  const tiles = (state && state.tiles) || [];
  let cap = 0;
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (t.fog !== 'unlocked') continue;
    if (t.kind === 'hq') {
      cap += HQ_POP_CAP;
    } else if (t.kind === 'dorm') {
      const lv = (state.buildingLevels && state.buildingLevels[t.id]) || t.level || 1;
      cap += getDormStats(lv).cap;
    }
  }
  return cap;
}

export function getDormRestBonus(state) {
  const tiles = (state && state.tiles) || [];
  let bonus = 0;
  const dorms = [];
  const canteens = [];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (!t || t.fog !== 'unlocked') continue;
    if (t.kind === 'dorm') {
      const lv = (state.buildingLevels && state.buildingLevels[t.id]) || t.level || 1;
      bonus += getDormStats(lv).restBonus;
      dorms.push(t);
    } else if (t.kind === 'canteen') {
      canteens.push(t);
    }
  }
  let canteenBonus = 0;
  if (dorms.length > 0 && canteens.length > 0) {
    const r2 = CANTEEN_AURA_RADIUS * CANTEEN_AURA_RADIUS;
    let covered = 0;
    for (let i = 0; i < dorms.length; i++) {
      const d = dorms[i];
      const dx = typeof d.worldX === 'number' ? d.worldX : 0;
      const dz = typeof d.worldZ === 'number' ? d.worldZ : 0;
      for (let j = 0; j < canteens.length; j++) {
        const c = canteens[j];
        const cx = typeof c.worldX === 'number' ? c.worldX : 0;
        const cz = typeof c.worldZ === 'number' ? c.worldZ : 0;
        const ddx = dx - cx;
        const ddz = dz - cz;
        if (ddx * ddx + ddz * ddz <= r2) {
          covered += 1;
          break;
        }
      }
    }
    canteenBonus = +(CANTEEN_DORM_REST_BONUS * (covered / dorms.length)).toFixed(4);
  }
  const legacyRest = getFastLegacyBonuses(state).restBonus || 0;
  return Math.min(1.5, +(bonus + canteenBonus + legacyRest).toFixed(4));
}

export function getGrainForecast(state) {
  const pop = Math.max(1, (state.villagers && state.villagers.length) || 0);
  const contestMult = state.contest && state.contest.active ? 1.15 : 1.0;
  const quotaMult = state.quotaMultiplier || 1.0;
  const burnPerTerm = Math.round(pop * POP_GRAIN_PER_TERM * contestMult * quotaMult);
  const runwayTerms = +(state.grain / Math.max(1, burnPerTerm)).toFixed(1);
  return { burnPerTerm, runwayTerms };
}

export function getPopulationSummary(state) {
  const villagers = (state && state.villagers) || [];
  const count = villagers.length;
  const cap = getPopulationCap(state);
  const vacant = Math.max(0, cap - count);
  const idle = getIdleVillagers(state).length;
  const sick = villagers.filter((v) => v.sickTerms > 0).length;
  const hasDorm = ((state && state.tiles) || []).some((t) => t.kind === 'dorm' && t.fog === 'unlocked');
  const burnPerTerm = getGrainForecast(state).burnPerTerm;
  const lastRecruitTerm = typeof state.lastRecruitTerm === 'number' ? state.lastRecruitTerm : -99;
  const totalTermsElapsed = typeof state.totalTermsElapsed === 'number' ? state.totalTermsElapsed : 0;
  const recruitOnCooldown = lastRecruitTerm >= totalTermsElapsed;
  // 声望档位加成（公社任务板 orders.js）：招募费折扣、自然迁入概率加成
  const repBonus = getReputationBonuses(state);
  const recruitCostGrain = Math.max(1, Math.round(RECRUIT_COST_GRAIN * repBonus.recruitCostMult));
  const canRecruitNow = hasDorm && vacant > 0 && !recruitOnCooldown && state.grain >= recruitCostGrain;

  const migrationGrainThreshold = Math.max(state.grainWarningLine || 300, burnPerTerm * 2);
  const migrationReady =
    hasDorm &&
    vacant > 0 &&
    state.grain >= migrationGrainThreshold &&
    state.morale >= 60;

  let migrationChance = 0;
  if (migrationReady) {
    const villageMigBonus = getVillageMigrationBonus(state) || 0;
    const storyMigBonus = getStoryMigrationBonus(state).bonus || 0;
    migrationChance = Math.min(
      0.85,
      +(
        0.35 +
        (state.morale >= 75 ? 0.20 : 0) +
        (state.morale >= 88 ? 0.15 : 0) +
        (state.grain >= burnPerTerm * 4 ? 0.15 : 0) +
        repBonus.migrationChanceBonus +
        villageMigBonus +
        storyMigBonus
      ).toFixed(4)
    );
  }

  let migrationReason = '';
  if (!hasDorm) {
    migrationReason = '无可用民房';
  } else if (vacant <= 0) {
    migrationReason = '床位已满，建/升民房扩员';
  } else if (state.grain < migrationGrainThreshold) {
    migrationReason = `存粮需 ≥ ${migrationGrainThreshold} 斤`;
  } else if (state.morale < 60) {
    migrationReason = '全队士气需 ≥ 60';
  } else {
    migrationReason = `满足迁入条件（节气概率 ${Math.round(migrationChance * 100)}%）`;
  }

  return {
    count,
    cap,
    vacant,
    idle,
    sick,
    hasDorm,
    burnPerTerm,
    canRecruitNow,
    recruitCostGrain,
    recruitOnCooldown,
    migrationReady,
    migrationChance,
    migrationReason
  };
}

export function createRecruitVillager(state, rng = Math.random) {
  const villagers = state.villagers || [];
  const existingMax = villagers.reduce((maxId, v) => {
    const match = /^v(\d+)$/.exec(v.id || '');
    return match ? Math.max(maxId, Number(match[1])) : maxId;
  }, 0);
  const seq = Math.max(state.nextVillagerSeq || 11, existingMax + 1);
  state.nextVillagerSeq = seq + 1;

  const usedRosterIds = new Set(villagers.map((v) => v.rosterId).filter(Boolean));
  const usedNames = new Set(villagers.map((v) => v.name).filter(Boolean));
  const available = VILLAGER_ROSTER.filter(
    (entry) => !usedRosterIds.has(entry.rosterId) && !usedNames.has(entry.name)
  );

  let chosen;
  let name;
  if (available.length > 0) {
    const idx = Math.max(0, Math.min(available.length - 1, Math.floor(rng() * available.length)));
    chosen = available[idx];
    name = chosen.name;
  } else {
    const fallbackPool = VILLAGER_ROSTER.slice(10);
    chosen = fallbackPool[seq % fallbackPool.length] || VILLAGER_ROSTER[seq % VILLAGER_ROSTER.length];
    name = `${chosen.name}${seq}`;
  }

  return {
    id: `v${seq}`,
    rosterId: chosen.rosterId,
    name,
    gender: chosen.gender,
    ageGroup: chosen.ageGroup,
    role: chosen.role,
    tier: chosen.tier,
    efficiency: chosen.efficiency,
    bio: chosen.bio,
    appearance: cloneAppearance(chosen.appearance),
    stamina: 92,
    assignedTileId: null,
    workpoints: 0,
    sickTerms: 0,
    specialty: rollRecruitSpecialty(state, chosen, seq)
  };
}

export function recruitVillager(state, tileId = null, rng = Math.random) {
  let targetDorm = null;
  if (tileId) {
    const t = state.tiles.find((x) => x.id === tileId);
    if (!t || t.kind !== 'dorm' || t.fog !== 'unlocked') {
      const msg = '需选择已落成的社员民房才能招募社员';
      state.lastToast = msg;
      return { ok: false, msg };
    }
    targetDorm = t;
  } else {
    targetDorm = state.tiles.find((x) => x.kind === 'dorm' && x.fog === 'unlocked') || null;
    if (!targetDorm) {
      const msg = '村内尚无可用社员民房，请先在「营造」中建造民房';
      state.lastToast = msg;
      return { ok: false, msg };
    }
  }

  const summary = getPopulationSummary(state);
  if (summary.vacant <= 0) {
    const msg = '全村床位已满，请先新建或升级社员民房腾出空床位';
    state.lastToast = msg;
    return { ok: false, msg };
  }
  if (summary.recruitOnCooldown) {
    const msg = '本节气已招募过新社员，下个节气再来吧';
    state.lastToast = msg;
    return { ok: false, msg };
  }
  if (state.grain < summary.recruitCostGrain) {
    const msg = `集体口粮不足（招募需 ${summary.recruitCostGrain} 斤）`;
    state.lastToast = msg;
    return { ok: false, msg };
  }

  state.grain -= summary.recruitCostGrain;
  state.lastRecruitTerm = state.totalTermsElapsed;
  const villager = createRecruitVillager(state, rng);
  state.villagers.push(villager);

  const dormLabel = targetDorm.name.replace(/（.*）/, '');
  const msg = `招募成功！新社员「${villager.name}」（${villager.role}）已入住${dormLabel}（人口 ${state.villagers.length}/${summary.cap}）！`;
  state.lastToast = msg;
  addChronicle(
    state,
    `喜迎新社员：${villager.name}`,
    `集体备粮 ${summary.recruitCostGrain} 斤安家落户，「${villager.name}」（${villager.role}，效率 ${villager.efficiency}）正式加入第三小队！`
  );
  pushFeedback(state, { type: 'recruit', tileId: targetDorm.id, text: '+1 新社员', tone: 'gold' });
  return { ok: true, villager, tileId: targetDorm.id, msg };
}

// ===== 社员派工与智能调度 =====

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
    const specFit = compareSpecialtyFit(state, tile, a, b); // 社员特长：对口者优先
    if (specFit !== 0) return specFit;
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
  let assigned = 0;
  // 社员特长：先把闲置的对口专长社员派往对口地块
  for (const p of planSpecialistAssignments(state, eligible, getIdleVillagers(state))) {
    if (assignVillager(state, p.villagerId, p.tileId).ok) assigned += 1;
  }
  const priorityOrder = [
    ...eligible.filter((t) => t.fog === 'unlocked' && t.kind === 'field'),
    ...eligible.filter((t) => t.fog === 'preview'),
    ...eligible.filter((t) => t.fog === 'unlocked' && (t.kind === 'livestock' || t.kind === 'research' || t.kind === 'self_plot'))
  ];

  for (const tile of priorityOrder) {
    if (getIdleVillagers(state).length === 0) break;
    if (getTileWorkers(state, tile.id).length === 0) {
      if (quickAssignToTile(state, tile.id).ok) assigned += 1;
    }
  }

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
