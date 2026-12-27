import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';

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
  buildReturnChecklist,
  simulateOffline,
  settleOffline,
  getSuperviseCost,
  canSupervise,
  claimOfflineBonus
} from '../src/engine/offline.js';

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    return nextLoad(url, context);
  }
});

const { renderOfflineReportHtml, renderOfflineSummaryHtml } = await import('../src/ui/offlineView.js');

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

test('offline: netDelta 精确对比离线前后口粮/工分/农家肥净结余', () => {
  const st = plantedState();
  // 添加一座已落成集体畜圈并安排社员，确保离线期间产出农家肥
  st.tiles.push({
    id: 'L1',
    type: 'livestock',
    kind: 'livestock',
    name: '集体畜圈',
    fog: 'unlocked',
    maxWorkers: 2,
    level: 1,
    manureProgress: 85,
    oxHealth: 80
  });
  st.villagers[2].assignedTileId = 'L1';
  st.villagers[3].assignedTileId = 'L1';

  const grain0 = st.grain;
  const wp0 = st.workpoints;
  const manure0 = st.manure;
  const report = simulateOffline(st, 30, { rng: seededRng(21) });

  assert.ok(report.netDelta && typeof report.netDelta === 'object');
  assert.equal(report.netDelta.grainNet, Math.round(st.grain - grain0));
  assert.equal(report.netDelta.workpointsNet, Math.round(st.workpoints - wp0));
  assert.equal(report.netDelta.manureDelta, Math.round(st.manure - manure0));
  assert.equal(report.netDelta.grainNet, report.grainNet);
  assert.equal(report.netDelta.workpointsNet, report.workpointsNet);
  assert.ok(report.netDelta.manureDelta >= 1, `应有农家肥净增，实际 ${report.netDelta.manureDelta}`);
});

test('offline: completedProjects 记录离线期间落成的建筑与公共工程', () => {
  const st = plantedState();
  const canal = st.tiles.find((t) => t.id === 'C2');
  assert.ok(canal && canal.fog === 'preview');
  canal.projectProgress = canal.projectRequired - 2;
  // 派两名社员到古渠水闸，确保离线期间竣工
  st.villagers[2].assignedTileId = 'C2';
  st.villagers[3].assignedTileId = 'C2';

  const report = simulateOffline(st, 15, { rng: seededRng(13) });
  assert.equal(canal.fog, 'unlocked');
  assert.ok(Array.isArray(report.completedProjects));
  assert.ok(report.completedProjects.includes(canal.name), `应包含落成工程 ${canal.name}`);

  // 再次离线且无工程完工时为空数组
  const report2 = simulateOffline(st, 5, { rng: seededRng(14) });
  assert.deepEqual(report2.completedProjects, []);
});

test('offline: progressMilestones 统计农谚、人物故事与社员升星增量', () => {
  const st = plantedState();
  // 让 1 号社员距离升星仅差一点熟练度，且仍在对口岗位干满节气
  const v1 = st.villagers[0];
  v1.assignedTileId = 'B1';
  v1.specialty = { id: 'paddy_hand', stars: 1, exp: 99 };
  // 确保有可触发故事（清零冷却）
  st.stories.lastTriggerTerm = -99;
  st.stories.dryStreak = 10;

  const almanac0 = new Set(st.almanac.collectedIds);
  const stories0 = new Set(st.stories.unlockedIds);
  const stars0 = v1.specialty.stars;

  const report = simulateOffline(st, 60, { rng: seededRng(31), timeBudgetMs: 5000 });
  const pm = report.progressMilestones;
  assert.ok(pm && typeof pm === 'object');
  const expectedAlmanac = st.almanac.collectedIds.filter((id) => !almanac0.has(id)).length;
  const expectedStories = st.stories.unlockedIds.filter((id) => !stories0.has(id)).length;

  assert.equal(pm.almanacUnlocked, expectedAlmanac);
  assert.ok(pm.almanacUnlocked >= 1, '推进多个节气应点亮新农谚');
  assert.equal(pm.storiesUnlocked, expectedStories);
  assert.ok(pm.storiesUnlocked >= 1, '推进多个节气应解锁新人物故事');
  assert.ok(v1.specialty.stars > stars0, '对口社员应完成升星');
  assert.ok(pm.specialtyStarsGained >= v1.specialty.stars - stars0);
});

test('offline: returnChecklist 按轻重排序且最多 4 条，覆盖熟田/旱田/订单/民房空位', () => {
  const st = createInitialState();
  // 1) 口粮充足、1 块熟田待收割、1 块旱田需灌溉、1 项订单可领奖、民房有空位
  st.grain = 900;
  const b1 = st.tiles.find((t) => t.id === 'B1');
  const b2 = st.tiles.find((t) => t.id === 'B2');
  b1.cropId = 'wheat';
  b1.cropProgress = 100;
  b1.moisture = 65;
  b2.cropId = 'rice';
  b2.cropProgress = 40;
  b2.moisture = 18;
  // 制造 1 项可交付订单
  st.orderBoard.orders = [
    { id: 'o1', title: '交公粮', req: { kind: 'grain', amount: 100 }, expiresAtTerm: 10 }
  ];
  // 留出 2 个民房空位
  st.villagers.splice(8, 2);
  // 再加待读故事以测试截断到 4 条
  st.stories.pending = [{ id: 's1', title: '测试故事' }];

  const list = buildReturnChecklist(st);
  assert.ok(Array.isArray(list));
  assert.equal(list.length, 4, '归队即办清单最多 4 条');
  assert.equal(list[0].id, 'mature_fields');
  assert.match(list[0].text, /1 块熟田待收割/);
  assert.equal(list[1].id, 'dry_fields');
  assert.match(list[1].text, /1 块旱田需灌溉/);
  assert.equal(list[2].id, 'orders_ready');
  assert.match(list[2].text, /1 项公社订单可领奖/);
  assert.equal(list[3].id, 'housing_slots');
  assert.match(list[3].text, /民房仍有 2 个空位可招募社员/);

  // 全部健康且满员满岗时为空
  const calm = createInitialState();
  calm.grain = 900;
  calm.orderBoard.orders = [];
  calm.stories.pending = [];
  calm.tiles.forEach((t) => {
    if (t.kind === 'field' && t.fog === 'unlocked') {
      t.cropId = 'wheat';
      t.cropProgress = 50;
      t.moisture = 70;
      t.fertility = 80;
    }
  });
  calm.villagers.forEach((v) => { v.assignedTileId = 'B1'; });
  assert.deepEqual(buildReturnChecklist(calm), []);
});

test('offline: 升级报告与 60%/督工双档结算完全兼容', () => {
  const st = plantedState();
  const now = 1_700_000_000_000;
  stampSaveTime(st, now - 45 * 60 * 1000);
  const report = settleOffline(st, now, { rng: seededRng(19) });
  assert.ok(report);
  assert.ok(report.netDelta && typeof report.netDelta.grainNet === 'number');
  assert.ok(Array.isArray(report.completedProjects));
  assert.ok(report.progressMilestones && typeof report.progressMilestones.almanacUnlocked === 'number');
  assert.ok(Array.isArray(report.returnChecklist));
  assert.ok(report.returnChecklist.length <= 4);

  const cost = getSuperviseCost(st);
  st.workpoints = Math.max(st.workpoints, cost + 10);
  assert.equal(canSupervise(st), true);
  const sup = claimOfflineBonus(st, 'supervise');
  assert.equal(sup.ok, true);
  assert.equal(st.offline.report, null);
});

test('offlineView: renderOfflineSummaryHtml 输出升级板块、无增量隐藏且防 XSS/NaN', () => {
  assert.equal(renderOfflineSummaryHtml, renderOfflineReportHtml);

  // 1) 全板块展示 + XSS 注入尝试
  const html = renderOfflineSummaryHtml({
    report: {
      awayMs: 90 * 60 * 1000,
      simulatedDays: 90,
      termsAdvanced: 6,
      startStamp: '1965年 · 惊蛰',
      endStamp: '1965年 · 芒种',
      efficiency: 0.6,
      keptGrain: 420,
      keptWorkpoints: 88,
      grainEaten: 180,
      netDelta: { grainNet: 240, workpointsNet: 88, manureDelta: -1 },
      completedProjects: ['通水古渠', '<img src=x onerror=alert(1)>'],
      progressMilestones: { almanacUnlocked: 3, storiesUnlocked: 2, specialtyStarsGained: 1 },
      returnChecklist: [
        { id: 'mature_fields', level: 'urgent', icon: 'wheat', text: '有 1 块熟田待收割' },
        { id: 'xss', level: 'tip', icon: 'detail', text: '<script>evil()</script>' }
      ],
      fields: [{ name: '<b>一号田</b>', crops: ['小麦'], times: 2, keptGrain: 420, grossGrain: 700 }],
      events: [{ stamp: '1965年', title: '<em>旱情</em>', choice: 'B', text: '稳妥应对' }]
    },
    pendingBonus: { grain: 280, workpoints: 58 },
    superviseCost: 26,
    canSupervise: true
  });

  assert.match(html, /ofl-net/);
  assert.match(html, /口粮净结余/);
  assert.match(html, /\+240 斤/);
  assert.match(html, /\+88 分/);
  assert.match(html, /-1 份/);
  assert.match(html, /ofl-milestones/);
  assert.match(html, /落成 · 通水古渠/);
  assert.match(html, /点亮农谚/);
  assert.match(html, /人物故事/);
  assert.match(html, /社员升星/);
  assert.match(html, /ofl-checklist/);
  assert.match(html, /有 1 块熟田待收割/);
  assert.ok(!html.includes('<script>evil()</script>'), '禁止未转义 script 标签');
  assert.ok(!html.includes('<img src=x onerror=alert(1)>'), '禁止未转义 img onerror');
  assert.ok(html.includes('&lt;script&gt;evil()&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!html.includes('NaN'), '渲染结果不应包含 NaN');

  // 2) 无里程碑增量与空清单时紧凑隐藏，且容错 NaN/旧报告缺字段
  const minimalHtml = renderOfflineSummaryHtml({
    report: {
      awayMs: NaN,
      simulatedDays: 'bad',
      termsAdvanced: undefined,
      startStamp: '1965年',
      endStamp: '1965年',
      efficiency: NaN,
      keptGrain: NaN,
      keptWorkpoints: Infinity,
      grainEaten: null,
      grainNet: NaN,
      workpointsNet: undefined,
      completedProjects: [],
      progressMilestones: { almanacUnlocked: 0, storiesUnlocked: 0, specialtyStarsGained: 0 },
      returnChecklist: [],
      fields: [],
      events: []
    }
  });
  assert.ok(minimalHtml.includes('ofl-net'), '净结余胶囊条始终渲染');
  assert.ok(!minimalHtml.includes('ofl-milestones'), '无进展增量时应紧凑隐藏里程碑板块');
  assert.ok(!minimalHtml.includes('ofl-checklist'), '无归队提醒时应隐藏清单板块');
  assert.ok(!minimalHtml.includes('NaN'), '异常输入不得出现 NaN');

  // 3) CSS 护栏：无 backdrop-filter 且包含新增样式类
  const css = fs.readFileSync(new URL('../src/styles/offline.css', import.meta.url), 'utf8');
  assert.ok(!/backdrop-filter/i.test(css), 'offline.css 不应新增 backdrop-filter');
  assert.ok(css.includes('.ofl-pill') && css.includes('.ofl-todo') && css.includes('.ofl-tag'));
});
