import test from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState } from '../src/data/initialState.js';
import { ORDER_TEMPLATES, getOrderTemplate } from '../src/data/orders.js';
import { CROPS } from '../src/data/crops.js';
import { DAYS_PER_TERM } from '../src/data/solarTerms.js';
import {
  tickDay,
  harvestField,
  getPopulationSummary,
  recruitVillager,
  RECRUIT_COST_GRAIN
} from '../src/engine/simulation.js';
import {
  BASE_ORDER_SLOTS,
  MAX_ORDER_SLOTS,
  ORDER_EXPIRE_REPUTATION_PENALTY,
  REPUTATION_TIERS,
  ensureOrdersState,
  getOrderSlots,
  isTemplateEligible,
  createOrderFromTemplate,
  getOrderProgress,
  getDeliverableOrderCount,
  deliverOrder,
  abandonOrder,
  canRerollOrder,
  onOrdersTermAdvance,
  recordOrderHarvest,
  getReputationTier,
  getReputationProgress,
  getReputationBonuses,
  applyRecruitCostDiscount
} from '../src/engine/orders.js';
import {
  renderOrdersHudButtonHtml,
  renderOrdersDrawerHtml,
  getOrdersHudKey,
  getOrdersPanelKey
} from '../src/ui/ordersView.js';

test('ORDER_TEMPLATES has at least 12 valid templates and only offers unlocked crops', () => {
  assert.ok(ORDER_TEMPLATES.length >= 12, `expected >= 12 templates, got ${ORDER_TEMPLATES.length}`);
  const ids = new Set();
  for (const tpl of ORDER_TEMPLATES) {
    assert.ok(tpl.id && !ids.has(tpl.id), `duplicate/empty template id: ${tpl.id}`);
    ids.add(tpl.id);
    assert.ok(tpl.title && tpl.issuer && tpl.text);
    assert.ok(tpl.req && tpl.req.kind && tpl.req.base > 0);
    const [dMin, dMax] = tpl.duration || [2, 6];
    assert.ok(dMin >= 2 && dMax <= 6 && dMin <= dMax);
  }

  const state = createInitialState();
  // 1965 开局未解锁矮秆麦、杂交稻，也不能出 minYear: 1969 的战备粮
  assert.equal(isTemplateEligible(state, getOrderTemplate('hybrid_seed_county')), false);
  assert.equal(isTemplateEligible(state, getOrderTemplate('dwarf_wheat_seed')), false);
  assert.equal(isTemplateEligible(state, getOrderTemplate('war_reserve_grain')), false);

  // 解锁对应科技和年份后允许刷出
  state.techs.push('hybrid_rice', 'dwarf_wheat');
  state.year = 1970;
  assert.equal(isTemplateEligible(state, getOrderTemplate('hybrid_seed_county')), true);
  assert.equal(isTemplateEligible(state, getOrderTemplate('dwarf_wheat_seed')), true);
  assert.equal(isTemplateEligible(state, getOrderTemplate('war_reserve_grain')), true);

  // 小麦公粮在未研发矮秆麦时只包含 wheat；研发后包含 wheat 与 dwarf_wheat
  const sEarly = createInitialState();
  const oEarly = createOrderFromTemplate(sEarly, getOrderTemplate('summer_levy_wheat'), () => 0.5);
  assert.deepEqual(oEarly.req.cropIds, ['wheat']);

  sEarly.techs.push('dwarf_wheat');
  const oLate = createOrderFromTemplate(sEarly, getOrderTemplate('summer_levy_wheat'), () => 0.5);
  assert.deepEqual(oLate.req.cropIds, ['wheat', 'dwarf_wheat']);
});

test('order generation scales quantities with year and population and respects 3 -> 5 slot progression', () => {
  const state = createInitialState();
  assert.equal(getOrderSlots(state), BASE_ORDER_SLOTS);
  assert.equal(state.orderBoard.orders.length, BASE_ORDER_SLOTS);
  for (const o of state.orderBoard.orders) {
    assert.ok(o.duration >= 2 && o.duration <= 6);
  }

  // 年份与人口增加时，订单需求量按比例上浮
  const tpl = getOrderTemplate('aid_brother_team');
  const earlyOrder = createOrderFromTemplate(state, tpl, () => 0.5);

  state.year = 1974;
  for (let i = 0; i < 10; i++) {
    state.villagers.push({ ...state.villagers[0], id: `vx${i}`, name: `扩员${i}` });
  }
  const lateOrder = createOrderFromTemplate(state, tpl, () => 0.5);
  assert.ok(lateOrder.req.amount > earlyOrder.req.amount, `${lateOrder.req.amount} should > ${earlyOrder.req.amount}`);

  // 声望升至「先进生产队」→ 4 槽；再完成 2 项里程碑 → 5 槽（上限）
  state.reputation = 75;
  assert.equal(getOrderSlots(state), 4);
  state.redFlags = 1;
  state.tiles.find((t) => t.id === 'C2').fog = 'unlocked';
  state.tiles.find((t) => t.id === 'C2').kind = 'canal';
  assert.equal(getOrderSlots(state), MAX_ORDER_SLOTS);

  // 触发补单后挂满 5 张
  onOrdersTermAdvance(state, () => 0.5);
  assert.equal(state.orderBoard.orders.length, MAX_ORDER_SLOTS);
});

test('deliverOrder deducts inventory, grants rewards, records harvest progress, and refills board', () => {
  const state = createInitialState();
  const grainTpl = getOrderTemplate('aid_brother_team');
  const cropTpl = getOrderTemplate('summer_levy_wheat');
  const manureTpl = getOrderTemplate('spring_manure');
  const yieldTpl = getOrderTemplate('contest_field_yield');

  const oGrain = createOrderFromTemplate(state, grainTpl, () => 0.5);
  const oCrop = createOrderFromTemplate(state, cropTpl, () => 0.5);
  const oManure = createOrderFromTemplate(state, manureTpl, () => 0.5);
  const oYield = createOrderFromTemplate(state, yieldTpl, () => 0.5);
  state.orderBoard.orders = [oGrain, oCrop, oManure, oYield];

  // 1. 口粮单：库存不足时拦截，足够时扣口粮并发工分与声望
  state.grain = oGrain.req.amount - 1;
  assert.equal(deliverOrder(state, oGrain.id).ok, false);

  state.grain = 500;
  const wpBefore = state.workpoints;
  const repBefore = state.reputation;
  const resGrain = deliverOrder(state, oGrain.id);
  assert.equal(resGrain.ok, true);
  assert.equal(state.grain, 500 - oGrain.req.amount);
  assert.equal(state.workpoints, wpBefore + oGrain.reward.workpoints);
  assert.equal(state.reputation, repBefore + oGrain.reward.reputation);
  assert.equal(state.orderBoard.completedCount, 1);

  // 2. 作物单 & 单田产量竞赛单：通过 harvestField 钩子累计进度
  const b1 = state.tiles.find((t) => t.id === 'B1');
  b1.cropId = 'wheat';
  b1.fertility = 90;
  b1.moisture = 80;
  b1.sownIdeal = true;
  const harvested = harvestField(state, b1);
  assert.ok(harvested > 0);
  assert.equal(oCrop.progress, harvested);
  assert.equal(oYield.best, harvested);

  // 离线安静模式下作物订单进度按 60% 记账，与离线 60% 收成保持一致
  const beforeQuiet = oCrop.progress;
  state.offlineQuiet = true;
  recordOrderHarvest(state, 'wheat', 100, b1.id);
  delete state.offlineQuiet;
  assert.equal(oCrop.progress, beforeQuiet + 60);

  // 交付农家肥单：扣农家肥，发余粮/工分/声望
  state.manure = 5;
  const grainBeforeManure = state.grain;
  const resManure = deliverOrder(state, oManure.id);
  assert.equal(resManure.ok, true);
  assert.equal(state.manure, 5 - oManure.req.amount);
  assert.equal(state.grain, grainBeforeManure + oManure.reward.grain);

  // 交付高产竞赛单：达标不扣库存
  oYield.best = oYield.req.amount;
  const grainBeforeYield = state.grain;
  const resYield = deliverOrder(state, oYield.id);
  assert.equal(resYield.ok, true);
  assert.equal(state.grain, grainBeforeYield);
});

test('abandonOrder rerolls for free once per solar term without reputation penalty', () => {
  const state = createInitialState();
  const repBefore = state.reputation;
  const first = state.orderBoard.orders[0];
  assert.equal(canRerollOrder(state), true);

  const res1 = abandonOrder(state, first.id, () => 0.3);
  assert.equal(res1.ok, true);
  assert.equal(state.reputation, repBefore);
  assert.equal(canRerollOrder(state), false);
  assert.notEqual(state.orderBoard.orders[0].id, first.id);

  // 同节气第二次换单被拦
  const res2 = abandonOrder(state, state.orderBoard.orders[0].id, () => 0.3);
  assert.equal(res2.ok, false);

  // 推进一节气后恢复换单次数
  state.totalTermsElapsed += 1;
  assert.equal(canRerollOrder(state), true);
});

test('expired orders deduct small reputation penalty without resource penalty, refill, and stay modal-free', () => {
  const state = createInitialState();
  state.grain = 800;
  state.workpoints = 120;
  state.manure = 4;
  state.reputation = 60;
  state.orderBoard.orders[0].expiresAtTerm = state.totalTermsElapsed + 1;
  const expiringId = state.orderBoard.orders[0].id;

  // 经 tickDay 推进 1 个完整节气（含离线安静模式检查）
  state.offlineQuiet = true;
  state.lastToast = '保持安静';
  for (let d = 0; d < DAYS_PER_TERM; d++) {
    tickDay(state, () => 0.5);
  }
  delete state.offlineQuiet;

  assert.equal(state.orderBoard.expiredCount, 1);
  assert.equal(state.reputation, 60 - ORDER_EXPIRE_REPUTATION_PENALTY);
  assert.equal(state.manure, 4); // 不罚资源
  assert.ok(state.workpoints >= 120); // 不罚工分
  assert.equal(state.orderBoard.orders.some((o) => o.id === expiringId), false);
  assert.equal(state.orderBoard.orders.length, BASE_ORDER_SLOTS);
  assert.equal(state.activeModal, null);
});

test('reputation tiers (普通生产队 -> 先进生产队 -> 模范大队) drive bonuses and recruit/migration hooks', () => {
  assert.deepEqual(
    REPUTATION_TIERS.map((t) => t.name),
    ['普通生产队', '先进生产队', '模范大队']
  );

  const state = createInitialState();
  // 给一个空床位、充足口粮与士气以观察招募费与迁入概率
  state.buildingLevels.D1 = 2;
  state.grain = 900;
  state.morale = 76;

  state.reputation = 55;
  assert.equal(getReputationTier(state).name, '普通生产队');
  const progOrd = getReputationProgress(state);
  assert.equal(progOrd.toNext, 15);
  const popOrd = getPopulationSummary(state);
  assert.equal(popOrd.recruitCostGrain, RECRUIT_COST_GRAIN);

  state.reputation = 75;
  assert.equal(getReputationTier(state).name, '先进生产队');
  const bonusAdv = getReputationBonuses(state);
  assert.equal(bonusAdv.recruitCostMult, 0.9);
  assert.equal(bonusAdv.orderSlotBonus, 1);
  assert.ok(bonusAdv.migrationChanceBonus > 0);
  const popAdv = getPopulationSummary(state);
  assert.equal(popAdv.recruitCostGrain, applyRecruitCostDiscount(state, RECRUIT_COST_GRAIN));
  assert.ok(popAdv.recruitCostGrain < popOrd.recruitCostGrain);
  assert.ok(popAdv.migrationChance > popOrd.migrationChance);

  // 实际招募按折后口粮扣减
  const grainBefore = state.grain;
  const rRes = recruitVillager(state, 'D1', () => 0.1);
  assert.equal(rRes.ok, true);
  assert.equal(state.grain, grainBefore - popAdv.recruitCostGrain);

  state.reputation = 95;
  assert.equal(getReputationTier(state).name, '模范大队');
  assert.equal(getReputationProgress(state).next, null);
  assert.equal(getReputationBonuses(state).recruitCostMult, 0.8);
});

test('ensureOrdersState normalizes legacy saves missing orderBoard or reputation and renders UI cleanly', () => {
  const legacy = createInitialState();
  delete legacy.orderBoard;
  delete legacy.reputation;

  ensureOrdersState(legacy);
  assert.equal(typeof legacy.reputation, 'number');
  assert.equal(legacy.reputation, 55);
  assert.ok(legacy.orderBoard && Array.isArray(legacy.orderBoard.orders));
  assert.equal(legacy.orderBoard.orders.length, BASE_ORDER_SLOTS);

  // 混入损坏条目时自动过滤并补齐
  legacy.orderBoard.orders.push({ id: 'broken', templateId: 'nonexistent' });
  ensureOrdersState(legacy);
  assert.equal(legacy.orderBoard.orders.every((o) => Boolean(getOrderTemplate(o.templateId))), true);

  // UI 渲染烟测（顶部按钮、角标、红头抽屉与缓存签名）
  const btnHtml = renderOrdersHudButtonHtml({ state: legacy, mobile: false });
  assert.ok(btnHtml.includes('id="btn-orders"'));
  assert.ok(btnHtml.includes('任务板'));

  const drawerHtml = renderOrdersDrawerHtml({ state: legacy, enterAnim: true });
  assert.ok(drawerHtml.includes('drawer-orders'));
  assert.ok(drawerHtml.includes('红星人民公社革命委员会'));
  assert.ok(drawerHtml.includes('普通生产队'));
  assert.ok(getOrdersHudKey(legacy).startsWith('orders:'));
  assert.ok(getOrdersPanelKey(legacy, false).startsWith('drawer|orders|'));

  // 可交付角标随库存变化更新
  const readyBefore = getDeliverableOrderCount(legacy);
  const grainOrder = createOrderFromTemplate(legacy, getOrderTemplate('aid_brother_team'), () => 0.5);
  legacy.orderBoard.orders[0] = grainOrder;
  legacy.grain = grainOrder.req.amount + 50;
  assert.equal(getOrderProgress(legacy, grainOrder).deliverable, true);
  assert.ok(getDeliverableOrderCount(legacy) >= Math.max(1, readyBefore));
  assert.ok(renderOrdersHudButtonHtml({ state: legacy }).includes('orders-hud-badge'));
});
