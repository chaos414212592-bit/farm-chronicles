import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInitialState } from '../src/data/initialState.js';
import { getMilestones } from '../src/engine/simulation.js';
import {
  ANNUAL_GRADE_THRESHOLDS,
  computeAnnualReport,
  formatShareableReportText
} from '../src/engine/annualReport.js';
import { renderAnnualReportCardHtml } from '../src/ui/annualReportView.js';
import { renderDrawerHtml } from '../src/ui/sheetViews.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function assertAllNumbersFinite(obj, prefix = 'report') {
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'number') {
      assert.equal(Number.isFinite(v), true, `${prefix}.${k} must be finite, got ${v}`);
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      assertAllNumbersFinite(v, `${prefix}.${k}`);
    }
  }
}

function makeTierState(overrides = {}) {
  const s = createInitialState();
  Object.assign(s, {
    year: 1972,
    termIndex: 23,
    grain: 500,
    seasonGrainHarvested: 0,
    redFlags: 0,
    techs: [],
    orderBoard: { completedCount: 0 },
    villageReview: { bestScore: 20, history: [], reviewCount: 1, lastReviewTerm: 23 },
    market: { totalTrades: 0, totalWorkpointsEarned: 0, soldLifetime: {} },
    contracts: { plots: {}, totalSurplusGrain: 0, totalBonusWp: 0, settledSeasons: 0, lastSettlement: null },
    almanac: { collectedIds: [] },
    stories: { unlockedIds: [] },
    legacy: { generation: 1, runStats: { totalGrainHarvested: 0, ordersCompleted: 0 }, archive: { almanacIds: [], storyIds: [] } }
  }, overrides);
  return s;
}

// =========================================================================
// 1. S / A / B / C 四档评级阈值与纯只读确定性
// =========================================================================
test('computeAnnualReport accurately scores S / A / B / C grade tiers deterministically without mutating state', () => {
  assert.deepEqual(ANNUAL_GRADE_THRESHOLDS, { S: 85, A: 65, B: 40, C: 0 });

  // C 档：开局/低分状态 (< 40)
  const stateC = makeTierState({ year: 1965, grain: 300 });
  const snapBefore = JSON.stringify(stateC);
  const repC = computeAnnualReport(stateC);
  assert.equal(JSON.stringify(stateC), snapBefore, 'computeAnnualReport must not mutate state');
  assert.equal(repC.grade, 'C');
  assert.ok(repC.totalScore < ANNUAL_GRADE_THRESHOLDS.B, `expected C < 40, got ${repC.totalScore}`);
  assert.equal(repC.eraId, 'era1');
  assert.ok(repC.headline.length > 0);

  // 确定性校验：连续调用完全一致
  assert.deepEqual(computeAnnualReport(stateC), repC);

  // B 档：稳产增收 (40–64)
  const stateB = makeTierState({
    year: 1969,
    grain: 750,
    redFlags: 1,
    techs: ['double_plow', 'dwarf_wheat'],
    orderBoard: { completedCount: 3 },
    villageReview: { bestScore: 58, history: [], reviewCount: 2, lastReviewTerm: 23 },
    market: { totalTrades: 3, totalWorkpointsEarned: 110, soldLifetime: { grain: 100 } },
    almanac: { collectedIds: ['t0', 't1', 't2', 't3', 't4', 't5'] },
    stories: { unlockedIds: ['s1', 's2', 's3'] },
    legacy: { generation: 1, runStats: { totalGrainHarvested: 1500, ordersCompleted: 3 }, archive: { almanacIds: [], storyIds: [] } }
  });
  stateB.villagers[0].specialty = { id: 'paddy', stars: 3, exp: 0 };
  stateB.villagers[0].workpoints = 90;
  const repB = computeAnnualReport(stateB);
  assert.equal(repB.grade, 'B');
  assert.ok(repB.totalScore >= ANNUAL_GRADE_THRESHOLDS.B && repB.totalScore < ANNUAL_GRADE_THRESHOLDS.A, `expected B in [40,65), got ${repB.totalScore}`);

  // A 档：五谷丰登模范大队 (65–84)
  const stateA = makeTierState({
    year: 1975,
    grain: 1100,
    redFlags: 2,
    techs: ['double_plow', 'dwarf_wheat', 'hybrid_rice', 'well_irrigation', 'hand_tractor'],
    orderBoard: { completedCount: 5 },
    villageReview: { bestScore: 76, history: [], reviewCount: 4, lastReviewTerm: 23 },
    market: { totalTrades: 6, totalWorkpointsEarned: 280, soldLifetime: { grain: 200, flour: 50 } },
    contracts: { plots: {}, totalSurplusGrain: 90, totalBonusWp: 40, settledSeasons: 1, lastSettlement: null },
    almanac: { collectedIds: Array.from({ length: 12 }, (_, i) => `al_${i}`) },
    stories: { unlockedIds: Array.from({ length: 8 }, (_, i) => `st_${i}`) },
    legacy: { generation: 1, runStats: { totalGrainHarvested: 2600, ordersCompleted: 5 }, archive: { almanacIds: [], storyIds: [] } }
  });
  stateA.villagers[1].specialty = { id: 'breeder', stars: 4, exp: 0 };
  stateA.villagers[1].workpoints = 140;
  const repA = computeAnnualReport(stateA);
  assert.equal(repA.grade, 'A');
  assert.ok(repA.totalScore >= ANNUAL_GRADE_THRESHOLDS.A && repA.totalScore < ANNUAL_GRADE_THRESHOLDS.S, `expected A in [65,85), got ${repA.totalScore}`);

  // S 档：江淮红旗丰收样板村 (>= 85) + S2 时代标记
  const stateS = makeTierState({
    year: 1979,
    victoryAchieved: true,
    grain: 1600,
    redFlags: 4,
    techs: ['double_plow', 'dwarf_wheat', 'hybrid_rice', 'well_irrigation', 'hand_tractor', 'contract_responsibility'],
    orderBoard: { completedCount: 9 },
    villageReview: { bestScore: 92, history: [], reviewCount: 8, lastReviewTerm: 23 },
    market: { totalTrades: 12, totalWorkpointsEarned: 680, soldLifetime: { grain: 300, tea: 80 } },
    contracts: { plots: {}, totalSurplusGrain: 260, totalBonusWp: 120, settledSeasons: 3, lastSettlement: null },
    almanac: { collectedIds: Array.from({ length: 20 }, (_, i) => `al_${i}`) },
    stories: { unlockedIds: Array.from({ length: 18 }, (_, i) => `st_${i}`) },
    legacy: { generation: 2, runStats: { totalGrainHarvested: 3800, ordersCompleted: 9 }, archive: { almanacIds: [], storyIds: [] } }
  });
  stateS.villagers[2].specialty = { id: 'breeder', stars: 5, exp: 0 };
  stateS.villagers[2].workpoints = 260;
  const repS = computeAnnualReport(stateS);
  assert.equal(repS.grade, 'S');
  assert.ok(repS.totalScore >= ANNUAL_GRADE_THRESHOLDS.S, `expected S >= 85, got ${repS.totalScore}`);
  assert.equal(repS.eraId, 'era2');
  assert.equal(repS.generation, 2);
  assert.equal(repS.contractSurplusGrain, 260);
  assert.equal(repS.marketSoldUnits, 380);
  assert.equal(repS.proverbsUnlocked, 20);
  assert.equal(repS.storiesUnlocked, 18);
});

// =========================================================================
// 2. 空态 / 旧存档 / NaN 与脏数据健壮性（绝无 NaN）
// =========================================================================
test('computeAnnualReport and formatShareableReportText handle null, empty, legacy, and corrupt NaN states safely', () => {
  for (const input of [null, undefined, {}, { year: Number.NaN, grain: -100, redFlags: Infinity }]) {
    const rep = computeAnnualReport(input);
    assertAllNumbersFinite(rep);
    assert.equal(rep.year, 1965);
    assert.equal(rep.grade, 'C');
    assert.equal(rep.starVillager, null);
    const txt = formatShareableReportText(rep);
    assert.doesNotMatch(txt, /NaN|undefined|null/);
  }

  // 旧存档缺少 market / contracts / almanac / stories / orderBoard / legacy + 脏字段
  const legacyCorrupt = {
    year: 'bad-year',
    termIndex: Number.NaN,
    grain: Number.NaN,
    seasonGrainHarvested: -999,
    redFlags: 'NaN',
    techs: [null, '', 'double_plow', 'double_plow'],
    villagers: [
      null,
      { id: 'v1', name: '张老实', specialty: { id: 'paddy', stars: Number.NaN }, workpoints: Number.NaN, efficiency: -2 }
    ],
    market: { totalTrades: Infinity, totalWorkpointsEarned: Number.NaN, soldLifetime: { grain: Number.NaN, tea: 15 } },
    contracts: { plots: 'bad', totalSurplusGrain: Number.NaN, totalBonusWp: -10 }
  };
  const rep = computeAnnualReport(legacyCorrupt);
  assertAllNumbersFinite(rep);
  assert.equal(rep.year, 1965);
  assert.equal(rep.termIndex, 0);
  assert.equal(rep.currentGrain, 0);
  assert.equal(rep.totalGrainHarvested, 0);
  assert.equal(rep.techCount, 1);
  assert.equal(rep.marketSoldUnits, 15);
  assert.equal(rep.starVillager.name, '张老实');
  assert.equal(rep.starVillager.stars, 1);
  assert.equal(rep.starVillager.workpoints, 0);

  const shareText = formatShareableReportText(rep);
  assert.doesNotMatch(shareText, /NaN|undefined|null/);
});

// =========================================================================
// 3. 高光代表社员识别（星级优先 -> 工分优先 -> 效率优先）
// =========================================================================
test('computeAnnualReport selects highlight star villager by stars, then workpoints, then efficiency', () => {
  const s = makeTierState({
    villagers: [
      { id: 'v1', name: '甲社员', role: '青壮劳力', efficiency: 1.3, workpoints: 300, specialty: { id: 'paddy', stars: 3 } },
      { id: 'v2', name: '乙社员', role: '农技专才', efficiency: 1.1, workpoints: 120, specialty: { id: 'breeder', stars: 4 } },
      { id: 'v3', name: '丙社员', role: '老把式', efficiency: 1.0, workpoints: 210, specialty: { id: 'veteran', stars: 4 } },
      { id: 'v4', name: '丁社员', role: '青壮劳力', efficiency: 1.25, workpoints: 210, specialty: { id: 'water', stars: 4 } }
    ]
  });
  const rep = computeAnnualReport(s);
  // v3 与 v4 同为 4★ 且同为 210 工分，v4 效率更高（1.25 > 1.0）
  assert.equal(rep.starVillager.id, 'v4');
  assert.equal(rep.starVillager.name, '丁社员');
  assert.equal(rep.starVillager.stars, 4);
  assert.equal(rep.starVillager.workpoints, 210);

  // 提升 v2 到 5★ 后，星级优先胜过更高工分
  s.villagers[1].specialty.stars = 5;
  const rep2 = computeAnnualReport(s);
  assert.equal(rep2.starVillager.id, 'v2');
  assert.equal(rep2.starVillager.name, '乙社员');
  assert.equal(rep2.starVillager.stars, 5);
});

// =========================================================================
// 4. 微信纯文本战报格式校验
// =========================================================================
test('formatShareableReportText produces joyful WeChat-ready plain text summary with all core metrics', () => {
  const s = makeTierState({
    year: 1978,
    termIndex: 23,
    grain: 1280,
    redFlags: 3,
    orderBoard: { completedCount: 7 },
    villageReview: { bestScore: 86, history: [], reviewCount: 4, lastReviewTerm: 23 },
    market: { totalTrades: 9, totalWorkpointsEarned: 420, soldLifetime: { grain: 250 } },
    contracts: { plots: {}, totalSurplusGrain: 185, totalBonusWp: 65, settledSeasons: 2, lastSettlement: null },
    almanac: { collectedIds: ['a1', 'a2', 'a3', 'a4', 'a5'] },
    stories: { unlockedIds: ['st1', 'st2', 'st3'] },
    legacy: { generation: 1, runStats: { totalGrainHarvested: 3100, ordersCompleted: 7 }, archive: { almanacIds: [], storyIds: [] } }
  });
  s.villagers[0].name = '林秀兰';
  s.villagers[0].specialty = { id: 'breeder', stars: 5, exp: 0 };
  s.villagers[0].workpoints = 240;

  const rep = computeAnnualReport(s);
  const text = formatShareableReportText(rep);

  assert.match(text, /【青禾村年度丰收志 · 1978年（大寒）】/);
  assert.match(text, new RegExp(`年度评级：${rep.grade}级`));
  assert.match(text, /累计收粮：3100 斤（当前余粮 1280 斤）/);
  assert.match(text, /红旗 3 面 · 公社订单 7 单 · 村容 86 分/);
  assert.match(text, /集市成交 9 笔（\+420分） · 承包超产留成 185 斤/);
  assert.match(text, /农谚 5\/24 · 人物志 3\/24/);
  assert.match(text, /高光社员：林秀兰（5★/);
  assert.match(text, /来自《青禾村编年史》/);
  assert.doesNotMatch(text, /<[^>]+>/, 'shareable text must be plain text without HTML tags');
  assert.doesNotMatch(text, /NaN|undefined|null/);

  // 支持直接传入原始 state 兜底
  assert.equal(formatShareableReportText(s), text);
});

// =========================================================================
// 5. renderAnnualReportCardHtml 渲染结构与 XSS 防护
// =========================================================================
test('renderAnnualReportCardHtml renders compact card reusing existing CSS classes and escapes all XSS payloads', () => {
  const s = makeTierState({
    year: 1976,
    grain: 980,
    redFlags: 2,
    orderBoard: { completedCount: 4 },
    market: { totalTrades: 5, totalWorkpointsEarned: 180, soldLifetime: {} },
    contracts: { plots: {}, totalSurplusGrain: 120, totalBonusWp: 45, settledSeasons: 1, lastSettlement: null },
    villagers: [
      {
        id: 'v_xss',
        name: '<img src=x onerror="alert(1)">张铁牛',
        role: '<script>evil()</script>',
        workpoints: 188,
        specialty: { id: 'paddy', stars: 4 }
      }
    ]
  });

  const html = renderAnnualReportCardHtml(s);
  assert.match(html, /class="chron-hero"/);
  assert.match(html, /class="modal-kpi-grid"/);
  assert.equal((html.match(/class="kpi-cell"/g) || []).length, 4, 'should render 4 core KPI cells');
  assert.match(html, /class="syn-chip /);
  assert.match(html, /class="btn-primary btn-sm"/);
  assert.match(html, /data-action="copy-annual-report"/);
  assert.match(html, /年度丰收志/);
  assert.match(html, /一键复制战报/);

  // XSS 严密转义检查
  assert.doesNotMatch(html, /<img\s+src=x/i);
  assert.doesNotMatch(html, /<script>/i);
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;张铁牛/);
});

// =========================================================================
// 6. 村志抽屉集成与代码体积护栏
// =========================================================================
test('chronicle drawer embeds annual report card at top while preserving milestones and chronicle timeline', () => {
  const state = createInitialState();
  state.year = 1973;
  state.grain = 880;
  state.redFlags = 2;

  const drawerHtml = renderDrawerHtml({
    state,
    openDrawer: 'chronicle',
    getMilestones
  });

  assert.match(drawerHtml, /drawer-chronicle/);
  const reportIdx = drawerHtml.indexOf('data-action="copy-annual-report"');
  const milestoneIdx = drawerHtml.indexOf('第一阶段跃迁进度');
  const timelineIdx = drawerHtml.indexOf('大队纪事录');

  assert.ok(reportIdx > 0, 'annual report card must be present in chronicle drawer');
  assert.ok(milestoneIdx > reportIdx, 'annual report card must appear at top before milestone progress');
  assert.ok(timelineIdx > milestoneIdx, 'existing chronicle timeline must remain intact');
  assert.match(drawerHtml, /红星生产大队第三小队开账/);

  // 体积与行数护栏检查
  const sheetSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/ui/sheetViews.js'), 'utf8');
  const sheetLines = sheetSrc.split('\n').length;
  const sheetBytes = Buffer.byteLength(sheetSrc, 'utf8');
  assert.ok(sheetLines < 1650, `sheetViews.js lines ${sheetLines} should stay well below 1650`);
  assert.ok(sheetBytes < 75 * 1024, `sheetViews.js bytes ${sheetBytes} should stay well below 75KB`);

  const reportSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/engine/annualReport.js'), 'utf8');
  const reportLines = reportSrc.split('\n').length;
  assert.ok(reportLines <= 185, `annualReport.js should stay concise, got ${reportLines} lines`);
});
