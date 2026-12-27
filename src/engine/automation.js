// 村委自动化岗位引擎（生产队长 / 记分员 / 保管员）
// 存档字段：
//   state.automation —— { roles: { captain, scorer, keeper }, log: [], lastRunTerm: -1 }
// 解耦说明：
//   自动交付公社订单通过 hooks.deliverOrder(state, orderId) 注入，零耦合 orders.js

import { WORKSHOP_KINDS } from '../data/processing.js';
import { getGrainSafetyReserve } from './processing.js';
import { getVillagerSpecialty, getAssignFitScore } from './specialties.js';
import {
  getMilestones,
  addChronicle,
  pushFeedback,
  assignVillager,
  unassignVillager,
  startLaborContest,
  getTileWorkers,
  getIdleVillagers
} from './simulation.js';

const MAX_AUTO_LOG = 16;

export const AUTOMATION_ROLE_IDS = ['captain', 'scorer', 'keeper'];

export const AUTOMATION_ROLES = {
  captain: {
    id: 'captain',
    name: '生产队长',
    badge: '调',
    icon: 'workers',
    color: '#2f6a37',
    unlockCostWorkpoints: 80,
    minMilestones: 0,
    preferredSpecialties: ['veteran', 'plow', 'rice', 'wheat'],
    summary: '每节气初自动将疲惫社员撤下轮休，并按对口特长把闲置劳力派往农田、工地与集体工坊。',
    unlockHint: '消耗 80 工分设立生产队长岗位',
    defaultOptions: {
      autoRestTired: true,
      autoAssignFields: true,
      includeWorkshops: true
    },
    optionDefs: [
      { key: 'autoRestTired', label: '疲惫自动轮休', desc: '体力低于 30 的在岗社员自动撤下休整' },
      { key: 'autoAssignFields', label: '对口自动派工', desc: '按特长把闲置且体力 ≥45 的社员派往农田与工程' },
      { key: 'includeWorkshops', label: '工坊空岗补人', desc: '同步为集体磨坊、榨油坊、竹编社补足人手' }
    ]
  },
  scorer: {
    id: 'scorer',
    name: '记分员',
    badge: '记',
    icon: 'abacus',
    color: '#b53126',
    unlockCostWorkpoints: 120,
    minMilestones: 1,
    preferredSpecialties: ['scorer', 'tech', 'veteran'],
    summary: '每节气自动核算工分红利（+6%–15%，随委任者星级与对口特长递增）并记简报，可按条件自动发起劳动竞赛。',
    unlockHint: '完成至少 1 项跃迁里程碑，并消耗 120 工分设立',
    defaultOptions: {
      workpointDividend: true,
      autoContest: false
    },
    optionDefs: [
      { key: 'workpointDividend', label: '节气工分红利', desc: '每节气自动核算额外工分红利并写简报' },
      { key: 'autoContest', label: '自动发起竞赛', desc: '冷却完毕且口粮充裕、士气 ≥60 时自动挑田插红旗' }
    ]
  },
  keeper: {
    id: 'keeper',
    name: '保管员',
    badge: '管',
    icon: 'granary',
    color: '#8a5830',
    unlockCostWorkpoints: 150,
    minMilestones: 1,
    preferredSpecialties: ['keeper', 'manure', 'veteran'],
    summary: '专责粮仓防潮额外减损（35%–55%）、保障加工坊原料补给加速（+15%），并可开启节气末自动交付已达标公社订单。',
    unlockHint: '完成至少 1 项跃迁里程碑，并消耗 150 工分设立',
    defaultOptions: {
      moistureGuard: true,
      autoSupplyWorkshops: true,
      autoDeliverOrders: false
    },
    optionDefs: [
      { key: 'moistureGuard', label: '粮仓防潮护粮', desc: '盛夏防潮额外减损（随委任者星级最高减损 55%）' },
      { key: 'autoSupplyWorkshops', label: '工坊补给提速', desc: '自动调度工坊原料与成品入库，加工速度 +15%' },
      { key: 'autoDeliverOrders', label: '自动交付订单', desc: '节气交替时自动交付公社任务板中已达标的订单' }
    ]
  }
};

function pushAutoLog(state, text) {
  const auto = state && state.automation;
  if (!auto) return;
  if (!Array.isArray(auto.log)) auto.log = [];
  auto.log.unshift(text);
  if (auto.log.length > MAX_AUTO_LOG) auto.log.length = MAX_AUTO_LOG;
}

function getHqTileId(state) {
  const hq = Array.isArray(state && state.tiles) ? state.tiles.find((t) => t.kind === 'hq') : null;
  return hq ? hq.id : 'A1';
}

function countDoneMilestones(state) {
  try {
    return getMilestones(state).filter((m) => m.done).length;
  } catch {
    return 0;
  }
}

/** 兼容旧档：初始化 state.automation 三大岗位结构并校验委任社员有效性 */
export function ensureAutomationState(state) {
  if (!state || typeof state !== 'object') return state;
  if (!state.automation || typeof state.automation !== 'object' || Array.isArray(state.automation)) {
    state.automation = {};
  }
  const auto = state.automation;
  if (!auto.roles || typeof auto.roles !== 'object' || Array.isArray(auto.roles)) {
    auto.roles = {};
  }
  if (!Array.isArray(auto.log)) auto.log = [];
  if (typeof auto.lastRunTerm !== 'number' || !Number.isFinite(auto.lastRunTerm)) {
    auto.lastRunTerm = -1;
  }

  const villagerIds = new Set(Array.isArray(state.villagers) ? state.villagers.map((v) => v.id) : []);

  for (const roleId of AUTOMATION_ROLE_IDS) {
    const def = AUTOMATION_ROLES[roleId];
    let rs = auto.roles[roleId];
    if (!rs || typeof rs !== 'object') {
      rs = {};
      auto.roles[roleId] = rs;
    }
    rs.unlocked = Boolean(rs.unlocked);
    rs.enabled = typeof rs.enabled === 'boolean' ? rs.enabled : rs.unlocked;
    rs.officerId = rs.officerId && villagerIds.has(rs.officerId) ? rs.officerId : null;
    if (!rs.options || typeof rs.options !== 'object') {
      rs.options = {};
    }
    for (const [k, defaultVal] of Object.entries(def.defaultOptions)) {
      if (typeof rs.options[k] !== 'boolean') {
        rs.options[k] = defaultVal;
      }
    }
  }

  return state;
}

function getOfficerDetail(state, roleId) {
  const def = AUTOMATION_ROLES[roleId];
  const rs = state && state.automation && state.automation.roles && state.automation.roles[roleId];
  if (!def || !rs || !rs.officerId || !Array.isArray(state.villagers)) {
    return { villager: null, spec: null, stars: 1, isPreferred: false, isExactMatch: false, sick: false };
  }
  const villager = state.villagers.find((v) => v.id === rs.officerId) || null;
  if (!villager) {
    return { villager: null, spec: null, stars: 1, isPreferred: false, isExactMatch: false, sick: false };
  }
  const spec = getVillagerSpecialty(villager);
  const stars = spec ? spec.stars : 1;
  const preferred = def.preferredSpecialties || [];
  const isPreferred = Boolean(spec && preferred.includes(spec.id));
  const isExactMatch = Boolean(spec && preferred[0] === spec.id);
  const sick = (villager.sickTerms || 0) > 0;
  return { villager, spec, stars, isPreferred, isExactMatch, sick };
}

/** 记分员节气工分红利比例（6%–15%，随委任者星级与对口特长提升） */
export function getScorerDividendRate(state) {
  ensureAutomationState(state);
  const rs = state.automation.roles.scorer;
  if (!rs || !rs.unlocked || !rs.enabled || !rs.options.workpointDividend) return 0;
  const off = getOfficerDetail(state, 'scorer');
  if (!off.villager || off.sick) return 0.06;
  const starStep = (off.stars - 1) * 0.02;
  const matchBonus = off.isExactMatch ? 0.01 : off.isPreferred ? 0.005 : 0;
  return +Math.min(0.15, Math.max(0.06, 0.06 + starStep + matchBonus)).toFixed(4);
}

/** 保管员盛夏粮仓防潮额外减损比例（0 / 35%–55%），供 simulation.js 接线 */
export function getKeeperSpoilGuardBonus(state) {
  ensureAutomationState(state);
  const rs = state.automation.roles.keeper;
  if (!rs || !rs.unlocked || !rs.enabled || !rs.options.moistureGuard) return 0;
  const off = getOfficerDetail(state, 'keeper');
  if (!off.villager || off.sick) return 0.35;
  const starStep = (off.stars - 1) * 0.04;
  const matchBonus = off.isExactMatch ? 0.04 : off.isPreferred ? 0.02 : 0;
  return +Math.min(0.55, 0.35 + starStep + matchBonus).toFixed(4);
}

/** 解锁指定村委自动化岗位 */
export function unlockAutomationRole(state, roleId) {
  ensureAutomationState(state);
  const def = AUTOMATION_ROLES[roleId];
  if (!def) return { ok: false, msg: '未知自动化岗位' };
  const rs = state.automation.roles[roleId];
  if (rs.unlocked) {
    return { ok: false, msg: `「${def.name}」岗位已设立` };
  }

  const doneMilestones = countDoneMilestones(state);
  if (def.minMilestones > 0 && doneMilestones < def.minMilestones) {
    const msg = `设立「${def.name}」需先完成至少 ${def.minMilestones} 项跃迁里程碑（当前 ${doneMilestones}/${def.minMilestones}）`;
    if (!state.offlineQuiet) state.lastToast = msg;
    return { ok: false, msg };
  }

  const cost = def.unlockCostWorkpoints || 0;
  if ((state.workpoints || 0) < cost) {
    const msg = `集体工分不足（设立「${def.name}」需 ${cost} 工分，当前 ${Math.floor(state.workpoints || 0)}）`;
    if (!state.offlineQuiet) state.lastToast = msg;
    return { ok: false, msg };
  }

  state.workpoints = Math.max(0, (state.workpoints || 0) - cost);
  rs.unlocked = true;
  rs.enabled = true;

  const msg = `村委新设「${def.name}」岗位！快委任对口社员上任发挥专长。`;
  pushAutoLog(state, `新设岗位：${def.name}（消耗工分 ${cost}）`);
  addChronicle(state, `村委设岗：${def.name}`, `生产队正式设立「${def.name}」自动化岗位：${def.summary}`);
  if (!state.offlineQuiet) {
    state.lastToast = msg;
    pushFeedback(state, { type: 'auto_unlock', tileId: getHqTileId(state), text: `设岗:${def.name}`, tone: 'gold' });
  }
  return { ok: true, roleId, role: rs, msg };
}

/** 委任或卸任某自动化岗位的在队社员（同一社员不同时兼任两项村委岗） */
export function assignAutomationOfficer(state, roleId, villagerId) {
  ensureAutomationState(state);
  const def = AUTOMATION_ROLES[roleId];
  if (!def) return { ok: false, msg: '未知自动化岗位' };
  const rs = state.automation.roles[roleId];
  if (!rs.unlocked) {
    return { ok: false, msg: `请先设立「${def.name}」岗位` };
  }

  if (!villagerId) {
    rs.officerId = null;
    const msg = `已卸任「${def.name}」委任社员（岗位仍保持基础自动运行）`;
    if (!state.offlineQuiet) state.lastToast = msg;
    return { ok: true, roleId, officer: null, msg };
  }

  const villager = Array.isArray(state.villagers)
    ? state.villagers.find((v) => v.id === villagerId)
    : null;
  if (!villager) {
    return { ok: false, msg: '未找到该社员' };
  }

  // 若该社员原兼任其他自动化岗位，先从原岗位卸任
  for (const otherId of AUTOMATION_ROLE_IDS) {
    if (otherId !== roleId && state.automation.roles[otherId].officerId === villager.id) {
      state.automation.roles[otherId].officerId = null;
    }
  }

  rs.officerId = villager.id;
  const off = getOfficerDetail(state, roleId);
  const matchTag = off.isExactMatch ? '（特长完全对口！）' : off.isPreferred ? '（特长契合）' : '';
  const msg = `已委任「${villager.name}」担任${def.name}${matchTag}`;
  pushAutoLog(state, `委任 ${villager.name} 任${def.name}${matchTag}`);
  if (!state.offlineQuiet) state.lastToast = msg;
  return { ok: true, roleId, officer: villager, detail: off, msg };
}

/** 切换某岗位的总开关（key === 'enabled'）或单项子开关 */
export function toggleAutomationOption(state, roleId, key, forceVal) {
  ensureAutomationState(state);
  const def = AUTOMATION_ROLES[roleId];
  if (!def) return { ok: false, msg: '未知自动化岗位' };
  const rs = state.automation.roles[roleId];
  if (!rs.unlocked) {
    return { ok: false, msg: `请先设立「${def.name}」岗位` };
  }

  if (key === 'enabled') {
    const next = typeof forceVal === 'boolean' ? forceVal : !rs.enabled;
    rs.enabled = next;
    const msg = `「${def.name}」已${next ? '启用' : '暂停'}`;
    if (!state.offlineQuiet) state.lastToast = msg;
    return { ok: true, roleId, key: 'enabled', value: next, msg };
  }

  if (!(key in def.defaultOptions)) {
    return { ok: false, msg: `未知的岗位开关项：${key}` };
  }
  const next = typeof forceVal === 'boolean' ? forceVal : !rs.options[key];
  rs.options[key] = next;
  const optDef = def.optionDefs.find((o) => o.key === key);
  const msg = `${def.name}「${optDef ? optDef.label : key}」已${next ? '开启' : '关闭'}`;
  if (!state.offlineQuiet) state.lastToast = msg;
  return { ok: true, roleId, key, value: next, msg };
}

function getWorkshopFitScore(v, tile) {
  const sp = getVillagerSpecialty(v);
  if (!sp) return 0;
  if (tile.kind === 'mill' && (sp.id === 'wheat' || sp.id === 'keeper')) return 0.2 * sp.mult;
  if (tile.kind === 'oil_press' && (sp.id === 'manure' || sp.id === 'tech' || sp.id === 'keeper')) return 0.2 * sp.mult;
  if (tile.kind === 'bamboo_shop' && sp.id === 'plow') return 0.2 * sp.mult;
  if (sp.id === 'veteran') return 0.08 * sp.mult;
  return 0;
}

function scoreWorkerForTile(state, v, tile) {
  if (WORKSHOP_KINDS.includes(tile.kind)) {
    return getWorkshopFitScore(v, tile);
  }
  return getAssignFitScore(state, v, tile);
}

/** 节气交替时执行全部已解锁且启用的自动化岗位职责 */
export function runAutomationOnTermAdvance(state, hooks = {}) {
  ensureAutomationState(state);
  const savedToast = state.lastToast;
  const doAssign = typeof hooks.assignVillager === 'function' ? hooks.assignVillager : assignVillager;
  const doUnassign = typeof hooks.unassignVillager === 'function' ? hooks.unassignVillager : unassignVillager;
  const doStartContest = typeof hooks.startLaborContest === 'function' ? hooks.startLaborContest : startLaborContest;

  const report = {
    captain: { active: false, rested: 0, assigned: 0 },
    scorer: { active: false, rate: 0, bonusWorkpoints: 0, contestStartedTileId: null },
    keeper: { active: false, spoilGuardBonus: 0, workshopBoost: false, deliveredOrders: [] },
    actionsCount: 0,
    summaryParts: []
  };

  // ===== 1. 生产队长：轮休疲惫社员 + 对口派工至农田与加工坊 =====
  const cap = state.automation.roles.captain;
  if (cap.unlocked && cap.enabled) {
    report.captain.active = true;
    const off = getOfficerDetail(state, 'captain');
    const restThreshold = off.isPreferred && !off.sick ? 32 : 28;
    const assignMinStamina = 45;

    if (cap.options.autoRestTired) {
      for (const v of state.villagers || []) {
        if (!v.assignedTileId) continue;
        if ((v.sickTerms || 0) > 0 || (v.stamina ?? 100) < restThreshold) {
          const res = doUnassign(state, v.id);
          if (!res || res.ok !== false) {
            report.captain.rested += 1;
          }
        }
      }
    }

    if (cap.options.autoAssignFields) {
      const tiles = (state.tiles || []).filter((t) => {
        if (!t || t.fog === 'shrouded' || (t.maxWorkers || 0) <= 0) return false;
        if (WORKSHOP_KINDS.includes(t.kind)) {
          if (!cap.options.includeWorkshops) return false;
          if (t.fog === 'unlocked' && t.processPaused) return false;
        }
        return true;
      });

      const getVacancy = (tile) => {
        const current = getTileWorkers(state, tile.id).length;
        return Math.max(0, (tile.maxWorkers || 0) - current);
      };

      const freshIdle = () =>
        getIdleVillagers(state)
          .filter((v) => (v.sickTerms || 0) <= 0 && (v.stamina ?? 100) >= assignMinStamina)
          .sort((a, b) => (b.efficiency || 1) - (a.efficiency || 1) || (b.stamina || 0) - (a.stamina || 0));

      // 第一轮：优先把对口特长社员派到对口农田/工地/工坊
      for (const v of freshIdle()) {
        let bestTile = null;
        let bestFit = 0;
        for (const t of tiles) {
          if (getVacancy(t) <= 0) continue;
          const fit = scoreWorkerForTile(state, v, t);
          if (fit > bestFit) {
            bestFit = fit;
            bestTile = t;
          }
        }
        if (bestTile) {
          const r = doAssign(state, v.id, bestTile.id);
          if (r && r.ok) report.captain.assigned += 1;
        }
      }

      // 第二轮：先确保每块空岗的农田、加工坊与在建工程至少有 1 人值守，再填满剩余空位
      const priorityTiles = [
        ...tiles.filter((t) => t.fog === 'unlocked' && t.kind === 'field'),
        ...tiles.filter((t) => t.fog === 'unlocked' && WORKSHOP_KINDS.includes(t.kind)),
        ...tiles.filter((t) => t.fog === 'preview'),
        ...tiles.filter((t) => t.fog === 'unlocked' && (t.kind === 'livestock' || t.kind === 'research' || t.kind === 'self_plot'))
      ];

      for (const t of priorityTiles) {
        if (getTileWorkers(state, t.id).length > 0 || getVacancy(t) <= 0) continue;
        const pool = freshIdle();
        if (pool.length === 0) break;
        pool.sort((a, b) => scoreWorkerForTile(state, b, t) - scoreWorkerForTile(state, a, t) || (b.stamina || 0) - (a.stamina || 0));
        const r = doAssign(state, pool[0].id, t.id);
        if (r && r.ok) report.captain.assigned += 1;
      }

      for (const t of priorityTiles) {
        while (getVacancy(t) > 0) {
          const pool = freshIdle();
          if (pool.length === 0) break;
          pool.sort((a, b) => scoreWorkerForTile(state, b, t) - scoreWorkerForTile(state, a, t) || (b.stamina || 0) - (a.stamina || 0));
          const r = doAssign(state, pool[0].id, t.id);
          if (r && r.ok) report.captain.assigned += 1;
          else break;
        }
      }
    }

    if (report.captain.rested > 0 || report.captain.assigned > 0) {
      const part = `生产队长轮休 ${report.captain.rested} 人、派工 ${report.captain.assigned} 人`;
      report.summaryParts.push(part);
      pushAutoLog(state, part);
      report.actionsCount += report.captain.rested + report.captain.assigned;
    }
  }

  // ===== 2. 记分员：节气工分红利 + 可选自动发起劳动竞赛 =====
  const scr = state.automation.roles.scorer;
  if (scr.unlocked && scr.enabled) {
    report.scorer.active = true;
    const rate = getScorerDividendRate(state);
    report.scorer.rate = rate;

    if (scr.options.workpointDividend && rate > 0) {
      const baseWp = Math.max(20, Math.min(70, Math.round((Number(state.seasonWorkpoints) || 0) * 0.25)));
      const bonusWp = Math.max(2, Math.round(baseWp * rate));
      state.workpoints = (state.workpoints || 0) + bonusWp;
      state.seasonWorkpoints = (state.seasonWorkpoints || 0) + bonusWp;
      report.scorer.bonusWorkpoints = bonusWp;
      const part = `记分员核账红利（+${Math.round(rate * 100)}%）：工分 +${bonusWp}`;
      report.summaryParts.push(part);
      pushAutoLog(state, part);
      report.actionsCount += 1;
    }

    if (
      scr.options.autoContest &&
      state.contest &&
      !state.contest.active &&
      (state.contest.cooldownTerms || 0) <= 0 &&
      (state.morale || 0) >= 60 &&
      (state.grain || 0) >= (state.grainWarningLine || 300)
    ) {
      const candidates = (state.tiles || []).filter(
        (t) => t && t.fog !== 'shrouded' && (t.maxWorkers || 0) > 0 && getTileWorkers(state, t.id).length > 0
      );
      candidates.sort((a, b) => {
        const aScore = (a.kind === 'field' && a.cropId ? 30 : a.fog === 'preview' ? 20 : 10) + getTileWorkers(state, a.id).length * 4;
        const bScore = (b.kind === 'field' && b.cropId ? 30 : b.fog === 'preview' ? 20 : 10) + getTileWorkers(state, b.id).length * 4;
        return bScore - aScore;
      });
      if (candidates.length > 0) {
        const target = candidates[0];
        const res = doStartContest(state, target.id);
        if (res && res.ok) {
          report.scorer.contestStartedTileId = target.id;
          const part = `记分员自动在「${target.name || target.id}」发起劳动竞赛`;
          report.summaryParts.push(part);
          pushAutoLog(state, part);
          report.actionsCount += 1;
        }
      }
    }
  }

  // ===== 3. 保管员：防潮减损 + 工坊补给 + 自动交付达标订单 =====
  const kpr = state.automation.roles.keeper;
  if (kpr.unlocked && kpr.enabled) {
    report.keeper.active = true;
    report.keeper.spoilGuardBonus = getKeeperSpoilGuardBonus(state);
    report.keeper.workshopBoost = Boolean(kpr.options.autoSupplyWorkshops);

    if (kpr.options.autoSupplyWorkshops && state.processing && state.processing.autoEnabled) {
      for (const kind of WORKSHOP_KINDS) {
        if (state.processing.autoEnabled[kind] === undefined) {
          state.processing.autoEnabled[kind] = true;
        }
      }
    }

    if (kpr.options.autoDeliverOrders && typeof hooks.deliverOrder === 'function') {
      const orders = (state.orderBoard && Array.isArray(state.orderBoard.orders))
        ? [...state.orderBoard.orders]
        : [];
      for (const order of orders) {
        if (!order || !order.id) continue;
        if (typeof hooks.isOrderDeliverable === 'function' && !hooks.isOrderDeliverable(state, order)) {
          continue;
        }
        // 原粮类订单校验交付后余粮 >= 动态口粮留底线，防止保管员自动把救命口粮交空
        if (order.req && (order.req.kind === 'grain' || order.req.kind === 'crop')) {
          const needGrain = Math.max(0, Number(order.req.amount) || 0);
          const reserve = getGrainSafetyReserve(state);
          if ((state.grain || 0) - needGrain < reserve) {
            continue;
          }
        }
        const prevToast = state.lastToast;
        const res = hooks.deliverOrder(state, order.id);
        if (res && res.ok) {
          report.keeper.deliveredOrders.push({ id: order.id, title: order.title || order.id });
          const part = `保管员自动交付公社订单「${order.title || order.id}」`;
          report.summaryParts.push(part);
          pushAutoLog(state, part);
          report.actionsCount += 1;
        } else {
          state.lastToast = prevToast;
        }
      }
    }
  }

  state.automation.lastRunTerm = state.totalTermsElapsed || 0;

  // 离线安静模式绝不覆盖 toast
  if (state.offlineQuiet) {
    state.lastToast = savedToast;
  }

  return {
    ...report,
    summaryText: report.summaryParts.join('；')
  };
}

/** 供 UI 渲染的村委自动化总览 */
export function getAutomationSummary(state) {
  ensureAutomationState(state);
  const doneMilestones = countDoneMilestones(state);
  const villagers = Array.isArray(state.villagers) ? state.villagers : [];

  const roles = AUTOMATION_ROLE_IDS.map((roleId) => {
    const def = AUTOMATION_ROLES[roleId];
    const rs = state.automation.roles[roleId];
    const off = getOfficerDetail(state, roleId);
    const milestoneOk = doneMilestones >= (def.minMilestones || 0);
    const wpOk = (state.workpoints || 0) >= (def.unlockCostWorkpoints || 0);
    let unlockReason = '';
    if (!rs.unlocked) {
      if (!milestoneOk) unlockReason = `需先完成 ${def.minMilestones} 项跃迁里程碑（${doneMilestones}/${def.minMilestones}）`;
      else if (!wpOk) unlockReason = `工分不足（需 ${def.unlockCostWorkpoints} 分）`;
    }

    let effectReadout = '';
    if (roleId === 'captain') {
      effectReadout = off.isPreferred && !off.sick ? '疲惫轮休阈值 32 · 对口优派' : '疲惫轮休阈值 28 · 常规派工';
    } else if (roleId === 'scorer') {
      const ratePct = Math.round(getScorerDividendRate(state) * 100);
      effectReadout = rs.unlocked && rs.enabled ? `节气工分红利 +${ratePct}%` : '基础红利 +6%（5★对口最高 +15%）';
    } else if (roleId === 'keeper') {
      const guardPct = Math.round(getKeeperSpoilGuardBonus(state) * 100);
      effectReadout = rs.unlocked && rs.enabled ? `粮仓防潮减损 ${guardPct}% · 工坊提速 +15%` : '防潮减损 35%–55% · 工坊提速 +15%';
    }

    return {
      ...def,
      unlocked: rs.unlocked,
      enabled: rs.enabled,
      officerId: rs.officerId,
      officer: off.villager,
      officerSpec: off.spec,
      officerPreferred: off.isPreferred,
      officerExactMatch: off.isExactMatch,
      officerSick: off.sick,
      canUnlock: !rs.unlocked && milestoneOk && wpOk,
      unlockReason,
      effectReadout,
      options: def.optionDefs.map((od) => ({
        ...od,
        value: Boolean(rs.options[od.key])
      }))
    };
  });

  const availableOfficers = villagers
    .filter((v) => (v.sickTerms || 0) <= 0)
    .map((v) => {
      const sp = getVillagerSpecialty(v);
      return {
        id: v.id,
        name: v.name,
        role: v.role,
        specId: sp ? sp.id : 'veteran',
        specName: sp ? sp.name : '老把式',
        stars: sp ? sp.stars : 1
      };
    });

  return {
    roles,
    unlockedCount: roles.filter((r) => r.unlocked).length,
    activeCount: roles.filter((r) => r.unlocked && r.enabled).length,
    totalCount: roles.length,
    doneMilestones,
    availableOfficers,
    log: [...state.automation.log]
  };
}
