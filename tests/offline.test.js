import test from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState } from '../src/data/initialState.js';
import { STAGE1_EVENTS } from '../src/data/events.js';
import {
  OFFLINE_MS_PER_DAY,
  OFFLINE_MAX_MS,
  OFFLINE_MAX_TICKS,
  OFFLINE_MIN_MS,
  OFFLINE_EFFICIENCY,
  ensureOfflineState,
  stampSaveTime,
  computeOfflineDays,
  formatAwayDuration,
  pickSafestChoice,
  simulateOffline,
  settleOffline,
  getSuperviseCost,
  canSupervise,
  claimOfflineBonus
} from '../src/engine/offline.js';

const HOUR = 60 * 60 * 1000;

function seededRng(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function plantedState() {
  const st = ensureOfflineState(createInitialState());
  // 让两块熟田接近成熟，保证离线期间必有收成
  st.tiles.forEach((t) => {
    if (t.kind === 'field' && t.fog === 'unlocked') {
      if (!t.cropId) t.cropId = 'rice';
      t.cropProgress = 95;
      t.moisture = 70;
      t.fertility = 80;
    }
  });
  return st;
}

test('offline: 时长折算 1 分钟 = 1 游戏日，2 分钟以下不结算', () => {
  assert.equal(OFFLINE_MS_PER_DAY, 60 * 1000);
  assert.equal(computeOfflineDays(0).days, 0);
  assert.equal(computeOfflineDays(59 * 1000).days, 0);
  assert.equal(computeOfflineDays(10 * 60 * 1000).days, 10);
  assert.equal(computeOfflineDays(HOUR).days, 60);
  assert.equal(computeOfflineDays(-5000).days, 0);
  assert.equal(formatAwayDuration(3 * HOUR + 25 * 60 * 1000), '3 小时 25 分钟');

  const st = ensureOfflineState(createInitialState());
  const now = 1_700_000_000_000;
  stampSaveTime(st, now - (OFFLINE_MIN_MS - 1000));
  const before = JSON.stringify({ y: st.year, t: st.termIndex, d: st.dayInTerm });
  assert.equal(settleOffline(st, now, { rng: seededRng() }), null);
  assert.equal(JSON.stringify({ y: st.year, t: st.termIndex, d: st.dayInTerm }), before);
  assert.equal(st.offline.report, null);
});

test('offline: 8 小时封顶且 tick 数受限、结算足够快', () => {
  const c = computeOfflineDays(30 * HOUR);
  assert.equal(c.capped, true);
  assert.equal(c.cappedMs, OFFLINE_MAX_MS);
  assert.equal(c.days, OFFLINE_MAX_TICKS);
  assert.ok(OFFLINE_MAX_TICKS <= 480);

  const st = plantedState();
  const now = 1_700_000_000_000;
  stampSaveTime(st, now - 30 * HOUR);
  const report = settleOffline(st, now, { rng: seededRng(7), timeBudgetMs: 5000 });
  assert.ok(report);
  assert.equal(report.capped, true);
  assert.ok(report.simulatedDays <= OFFLINE_MAX_TICKS);
  assert.ok(report.termsAdvanced >= 1);
  assert.ok(report.elapsedCpuMs < 1000, `结算耗时 ${report.elapsedCpuMs}ms`);
  assert.equal(st.lastSavedAt, now);
  assert.equal(st.activeModal ? st.activeModal.kind : null, st.victoryAchieved ? 'victory' : null);
  assert.equal(st.offlineQuiet, undefined);
  assert.equal(st.offline.report, report);
});

test('offline: 默认耗时预算下也会在 tick 上限内收敛', () => {
  const st = plantedState();
  const report = simulateOffline(st, 99999, { rng: seededRng(3) });
  assert.ok(report.simulatedDays <= OFFLINE_MAX_TICKS);
  assert.ok(report.simulatedDays > 0);
});

test('offline: 60% 效率，差额记入 pendingBonus', () => {
  const st = plantedState();
  const rng = seededRng(11);
  const report = simulateOffline(st, 30, { rng });
  assert.equal(OFFLINE_EFFICIENCY, 0.6);
  assert.ok(report.grossGrain > 0, '应有田间收成');
  assert.ok(report.grossWorkpoints > 0, '应有工分');
  // 入账约为 60%（收成按每次收获取整）
  assert.ok(Math.abs(report.keptWorkpoints - report.grossWorkpoints * 0.6) <= 1);
  assert.ok(Math.abs(report.keptGrain - report.grossGrain * 0.6) <= report.fields.reduce((s, f) => s + f.times, 0));
  const pb = st.offline.pendingBonus;
  assert.ok(Math.abs(pb.workpoints - report.grossWorkpoints * 0.4) <= 1);
  assert.ok(Math.abs(pb.grain - (report.grossGrain - report.keptGrain)) <= 1);
  assert.ok(report.fields.length >= 1);
  assert.ok(report.fields.every((f) => f.keptGrain <= f.grossGrain));

  // 对照：同一种子 100% 效率时工分更多
  const ref = plantedState();
  const full = simulateOffline(ref, 30, { rng: seededRng(11), efficiency: 1 });
  assert.equal(ref.offline.pendingBonus.workpoints, 0);
  assert.ok(full.keptWorkpoints > report.keptWorkpoints);
});

test('offline: 不流失人口、口粮不跌破保底线、事件自动选最稳妥选项', () => {
  const st = plantedState();
  st.grain = 120; // 低于警戒线 → 保底线 = 120
  const pop = st.villagers.length;
  // 离开前正挂着一个事件弹窗
  st.activeModal = { kind: 'event', payload: { eventId: 'scripted_drought' } };
  const report = simulateOffline(st, 200, { rng: seededRng(5), timeBudgetMs: 5000 });
  assert.ok(st.villagers.length >= pop);
  assert.ok(st.grain >= 120 - 1e-9);
  assert.ok(report.events.length >= 1);
  assert.equal(report.events[0].title, STAGE1_EVENTS.scripted_drought.title);
  assert.ok(!st.activeModal || st.activeModal.kind === 'victory');

  // 选项 C 会花 90 斤口粮，A 让体力大降；最稳妥应是 B
  const probe = plantedState();
  assert.equal(pickSafestChoice(probe, 'scripted_drought'), 'B');
  // 无损失选项并列时取排第一的
  assert.equal(pickSafestChoice(probe, 'terrace_campaign'), STAGE1_EVENTS.terrace_campaign.choices[0].id);
});

test('offline: 队长亲自督工补差到 100%', () => {
  const st = plantedState();
  simulateOffline(st, 30, { rng: seededRng(11) });
  st.offline.report = { simulatedDays: 30 };
  const pb = { ...st.offline.pendingBonus };
  const cost = getSuperviseCost(st);
  assert.ok(cost > 0);
  assert.equal(cost, Math.max(1, Math.ceil((pb.workpoints + pb.grain * 0.1) * 0.3)));
  st.workpoints = Math.max(st.workpoints, cost + 5);
  st.grain = 100;
  assert.equal(canSupervise(st), true);
  const wp0 = st.workpoints;
  const res = claimOfflineBonus(st, 'supervise');
  assert.equal(res.ok, true);
  assert.ok(Math.abs(st.workpoints - (wp0 - cost + pb.workpoints)) < 1e-6);
  assert.ok(Math.abs(st.grain - Math.min(st.grainCap, 100 + pb.grain)) < 1e-6);
  assert.equal(st.offline.pendingBonus.grain, 0);
  assert.equal(st.offline.pendingBonus.workpoints, 0);
  assert.equal(st.offline.report, null);

  // 工分不够时督工失败，pendingBonus 保留
  const poor = plantedState();
  poor.offline.pendingBonus = { grain: 200, workpoints: 100 };
  poor.workpoints = 0;
  assert.equal(canSupervise(poor), false);
  assert.equal(claimOfflineBonus(poor, 'supervise').ok, false);
  assert.equal(poor.offline.pendingBonus.workpoints, 100);

  // 收下：差额作废
  const r2 = claimOfflineBonus(poor, 'accept');
  assert.equal(r2.ok, true);
  assert.equal(poor.offline.pendingBonus.workpoints, 0);
  assert.equal(poor.offline.pendingBonus.grain, 0);
});

test('offline: 旧存档兼容（无 lastSavedAt / offline 字段）', () => {
  const old = createInitialState();
  delete old.lastSavedAt;
  delete old.offline;
  const raw = JSON.parse(JSON.stringify(old));
  ensureOfflineState(raw);
  assert.equal(raw.lastSavedAt, null);
  assert.deepEqual(raw.offline.pendingBonus, { grain: 0, workpoints: 0 });
  assert.equal(raw.offline.report, null);

  // 旧档首次读入：不结算，只补时间戳
  const now = 1_700_000_000_000;
  const day0 = raw.dayInTerm;
  assert.equal(settleOffline(raw, now), null);
  assert.equal(raw.lastSavedAt, now);
  assert.equal(raw.dayInTerm, day0);

  // 字段损坏也能规范化
  const broken = createInitialState();
  broken.lastSavedAt = 'yesterday';
  broken.offline = { pendingBonus: { grain: -5, workpoints: 'x' }, report: 'bad' };
  ensureOfflineState(broken);
  assert.equal(broken.lastSavedAt, null);
  assert.deepEqual(broken.offline.pendingBonus, { grain: 0, workpoints: 0 });
  assert.equal(broken.offline.report, null);

  // 幂等
  const again = JSON.stringify(ensureOfflineState(JSON.parse(JSON.stringify(broken))));
  assert.equal(again, JSON.stringify(broken));
});
