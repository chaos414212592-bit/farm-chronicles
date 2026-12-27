import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

import { createInitialState } from '../src/data/initialState.js';
import { CROPS } from '../src/data/crops.js';
import {
  DRY_MOISTURE_THRESHOLD,
  FERTILITY_NEED_THRESHOLD,
  recommendCropForState,
  getBatchFarmSummary,
  batchWaterDryFields,
  batchManureFields,
  batchSowFallowFields
} from '../src/engine/batchFarmOps.js';
import { renderBatchFarmBarHtml, renderSubHudHtml } from '../src/ui/hudViews.js';

if (typeof registerHooks === 'function') {
  registerHooks({
    load(url, context, nextLoad) {
      if (url.endsWith('.css')) {
        return { format: 'module', shortCircuit: true, source: '' };
      }
      return nextLoad(url, context);
    }
  });
}

const { createDrawerController } = await import('../src/ui/controllers/drawerController.js');

function addExtraField(state, id, overrides = {}) {
  const field = {
    id,
    type: 'field',
    kind: 'field',
    name: `测试熟田${id}`,
    fog: 'unlocked',
    soilType: 'loam',
    fertility: 60,
    moisture: 60,
    irrigated: false,
    cropId: null,
    cropProgress: 0,
    sownIdeal: false,
    maxWorkers: 2,
    synergies: {},
    worldX: 0,
    worldZ: 0,
    ...overrides
  };
  state.tiles.push(field);
  return field;
}

test('getBatchFarmSummary accurately counts dry, fertilizable (capped by manure), and fallow fields across seasons', () => {
  const s = createInitialState();
  // 初始状态：B1 (moisture 62, fert 76, wheat), B2 (moisture 58, fert 52, fallow), manure=3, termIndex=2 (惊蛰)
  const initSummary = getBatchFarmSummary(s);
  assert.equal(initSummary.dryCount, 0);
  assert.equal(initSummary.waterableDryCount, 0);
  assert.equal(initSummary.lowFertilityCount, 1);
  assert.equal(initSummary.availableManure, 3);
  assert.equal(initSummary.fertilizableCount, 1);
  assert.equal(initSummary.fallowCount, 1);
  assert.equal(initSummary.recommendedCropId, 'wheat');
  assert.equal(initSummary.hasActionable, true);

  // 添加 2 块低肥旱田 + 1 块未完工 preview 田（不应计入）
  addExtraField(s, 'B3', { moisture: 22, fertility: 38, cropId: 'wheat' }); // 无人驻守
  addExtraField(s, 'B4', { moisture: 30, fertility: 45, cropId: null });    // 分配健康社员
  addExtraField(s, 'B5', { fog: 'preview', moisture: 10, fertility: 10, cropId: null });
  s.villagers[2].assignedTileId = 'B4';
  s.villagers[2].stamina = 85;
  s.manure = 2; // 3 块低肥田（B2/B3/B4），但仅有 2 份农家肥

  const sum2 = getBatchFarmSummary(s);
  assert.equal(sum2.dryCount, 2, 'Should count unlocked dry fields B3 & B4 only, excluding preview B5');
  assert.equal(sum2.waterableDryCount, 1, 'Only B4 has a healthy worker');
  assert.equal(sum2.lowFertilityCount, 3, 'B2, B3, B4 all have fertility < 70');
  assert.equal(sum2.availableManure, 2);
  assert.equal(sum2.fertilizableCount, 2, 'fertilizableCount must be capped by available manure');
  assert.equal(sum2.fallowCount, 2, 'B2 & B4 are fallow unlocked fields');

  // 季节与科技推荐作物校验
  s.termIndex = 5; // 谷雨
  assert.equal(recommendCropForState(s), 'rice');
  s.techs.push('hybrid_rice');
  assert.equal(recommendCropForState(s), 'hybrid_rice');

  // 伏旱高温优先耐旱红薯
  s.termIndex = 10; // 小暑
  s.droughtActive = true;
  assert.equal(recommendCropForState(s), 'sweet_potato');

  // 严寒冬闲必须推荐越冬合法作物（不可推荐非耐寒稻/红薯）
  s.droughtActive = false;
  s.termIndex = 20; // 大雪（冬闲）
  const winterRec = recommendCropForState(s);
  assert.equal(CROPS[winterRec].isWinterHardy, true);
  assert.equal(winterRec, 'wheat');
  s.techs.push('dwarf_wheat');
  assert.equal(recommendCropForState(s), 'dwarf_wheat');

  // 空状态容错
  const emptySum = getBatchFarmSummary(null);
  assert.equal(emptySum.dryCount, 0);
  assert.equal(emptySum.fertilizableCount, 0);
  assert.equal(emptySum.fallowCount, 0);
  assert.equal(emptySum.hasActionable, false);
});

test('batchWaterDryFields waters dry fields driest-first, enforces worker & stamina rules, and handles zero dry fields gracefully', () => {
  const s = createInitialState();
  // 初始无旱田 -> 优雅返回 ok: false
  const noneRes = batchWaterDryFields(s);
  assert.equal(noneRes.ok, false);
  assert.equal(noneRes.count, 0);
  assert.deepEqual(noneRes.affectedTileIds, []);
  assert.ok(noneRes.message.length > 0);

  // 设置 B1 (2名健康社员) 墒情 28, B2 (1名健康社员) 墒情 22, 新增 B3 (无人) 墒情 15, 新增 B4 (社员体力 15<20) 墒情 20
  const b1 = s.tiles.find((t) => t.id === 'B1');
  const b2 = s.tiles.find((t) => t.id === 'B2');
  b1.moisture = 28;
  b2.moisture = 22;
  addExtraField(s, 'B3', { moisture: 15, fertility: 80, cropId: 'wheat' });
  addExtraField(s, 'B4', { moisture: 20, fertility: 80, cropId: 'wheat' });
  s.villagers[3].assignedTileId = 'B4';
  s.villagers[3].stamina = 15; // 体力透支 < 20

  const v1Before = s.villagers[0].stamina;
  const v5Before = s.villagers[4].stamina;
  const wpBefore = s.workpoints;

  const res = batchWaterDryFields(s);
  assert.equal(res.ok, true);
  assert.equal(res.count, 2);
  // 按最旱优先顺序：B2(22) -> B1(28)，跳过无人的 B3 和乏力的 B4
  assert.deepEqual(res.affectedTileIds, ['B2', 'B1']);
  assert.equal(res.skippedCount, 2);
  assert.ok(b2.moisture >= 46, `Expected B2 moisture boosted by >=24, got ${b2.moisture}`);
  assert.ok(b1.moisture >= 52, `Expected B1 moisture boosted by >=24, got ${b1.moisture}`);
  assert.equal(s.tiles.find((t) => t.id === 'B3').moisture, 15, 'Unstaffed field must not be watered');
  assert.equal(s.tiles.find((t) => t.id === 'B4').moisture, 20, 'Exhausted-worker field must not be watered');
  assert.equal(s.villagers[0].stamina, v1Before - 8, 'Worker stamina must decrease by 8 via emergencyWater');
  assert.equal(s.villagers[4].stamina, v5Before - 8, 'Worker stamina must decrease by 8 via emergencyWater');
  assert.equal(s.workpoints, wpBefore + 20, 'Each watered field grants +10 workpoints');
  assert.equal(res.workpointsGained, 20);
  assert.ok(res.message.includes('2 块旱田'));
  assert.equal(s.batchFarmLog[0].op, 'water');
  assert.equal(s.batchFarmLog[0].count, 2);

  // 剩下 2 块旱田均因缺人/乏力无法浇水 -> 优雅返回 ok: false
  const blockedRes = batchWaterDryFields(s);
  assert.equal(blockedRes.ok, false);
  assert.equal(blockedRes.count, 0);
  assert.deepEqual(blockedRes.affectedTileIds, []);
  assert.match(blockedRes.message, /无法强行挑水/);
});

test('batchManureFields respects manure inventory limit, prioritizes leanest fields, and handles empty stock/fertile fields gracefully', () => {
  const s = createInitialState();
  const b1 = s.tiles.find((t) => t.id === 'B1'); // fertility 76 (>= 70)
  const b2 = s.tiles.find((t) => t.id === 'B2'); // fertility 52
  const b3 = addExtraField(s, 'B3', { fertility: 30, moisture: 60, cropId: 'wheat' });
  const b4 = addExtraField(s, 'B4', { fertility: 44, moisture: 60, cropId: 'wheat' });
  s.manure = 2;

  const res = batchManureFields(s);
  assert.equal(res.ok, true);
  assert.equal(res.count, 2);
  assert.equal(res.manureSpent, 2);
  assert.equal(res.skippedCount, 1);
  // 最瘦优先：B3(30) -> B4(44)，库存归零后优雅停止，不触碰 B2(52) 与已肥沃的 B1(76)
  assert.deepEqual(res.affectedTileIds, ['B3', 'B4']);
  assert.equal(s.manure, 0);
  assert.ok(b3.fertility >= 48);
  assert.ok(b4.fertility >= 62);
  assert.equal(b2.fertility, 52, 'Should stop gracefully when manure runs out');
  assert.equal(b1.fertility, 76, 'Fertile field >= 70 must not consume manure');
  assert.match(res.message, /耗肥 2 份/);
  assert.match(res.message, /农家肥已用尽/);

  // 农家肥为 0 时再次调用 -> 优雅返回 ok: false 且不扣成负数
  const noManureRes = batchManureFields(s);
  assert.equal(noManureRes.ok, false);
  assert.equal(noManureRes.count, 0);
  assert.equal(s.manure, 0);
  assert.match(noManureRes.message, /农家肥库存不足/);

  // 全部熟田地力充足时 -> 优雅返回 ok: false
  s.manure = 5;
  b2.fertility = FERTILITY_NEED_THRESHOLD;
  b3.fertility = 85;
  b4.fertility = 90;
  const fullFertRes = batchManureFields(s);
  assert.equal(fullFertRes.ok, false);
  assert.equal(fullFertRes.count, 0);
  assert.equal(s.manure, 5);
});

test('batchSowFallowFields sows fallow fields with seasonal legal crop without overwriting active crops, and enforces winter & tech constraints', () => {
  const s = createInitialState();
  s.termIndex = 5; // 谷雨（春） -> 推荐 rice
  const b1 = s.tiles.find((t) => t.id === 'B1');
  b1.cropId = 'wheat';
  b1.cropProgress = 42;
  const b2 = s.tiles.find((t) => t.id === 'B2'); // fallow
  const b3 = addExtraField(s, 'B3', { cropId: null, fertility: 65 });

  // 未解锁良种不可强行补种
  const lockedRes = batchSowFallowFields(s, 'hybrid_rice');
  assert.equal(lockedRes.ok, false);
  assert.equal(lockedRes.count, 0);
  assert.equal(b2.cropId, null);

  // 自动按当季推荐补种
  const sowRes = batchSowFallowFields(s);
  assert.equal(sowRes.ok, true);
  assert.equal(sowRes.count, 2);
  assert.equal(sowRes.cropId, 'rice');
  assert.deepEqual(sowRes.affectedTileIds, ['B2', 'B3']);
  assert.equal(b2.cropId, 'rice');
  assert.equal(b3.cropId, 'rice');
  assert.equal(b2.sownIdeal, true, '谷雨补种水稻应触发适期播种');
  assert.equal(b1.cropId, 'wheat', 'Must never overwrite already growing field B1');
  assert.equal(b1.cropProgress, 42);

  // 无空闲休耕田时优雅返回
  const noneRes = batchSowFallowFields(s);
  assert.equal(noneRes.ok, false);
  assert.equal(noneRes.count, 0);
  assert.deepEqual(noneRes.affectedTileIds, []);

  // 冬闲期校验：不可强行播非耐寒作物，但自动推荐合法越冬小麦成功
  s.termIndex = 20; // 大雪（冬闲）
  b2.cropId = null;
  const winterBad = batchSowFallowFields(s, 'rice');
  assert.equal(winterBad.ok, false);
  assert.equal(winterBad.count, 0);
  assert.equal(b2.cropId, null);
  assert.match(winterBad.message, /冬闲/);

  const winterOk = batchSowFallowFields(s);
  assert.equal(winterOk.ok, true);
  assert.equal(winterOk.count, 1);
  assert.equal(winterOk.cropId, 'wheat');
  assert.equal(b2.cropId, 'wheat');
});

test('renderBatchFarmBarHtml auto-collapses when all counts are 0, renders active controls, integrates in renderSubHudHtml, and prevents XSS', () => {
  const s = createInitialState();
  const b1 = s.tiles.find((t) => t.id === 'B1');
  const b2 = s.tiles.find((t) => t.id === 'B2');

  // 三项均为 0 时自动收起为空字符串
  b1.moisture = 80;
  b1.fertility = 85;
  b2.moisture = 80;
  b2.fertility = 85;
  b2.cropId = 'wheat';
  assert.equal(renderBatchFarmBarHtml(s), '');
  assert.equal(renderBatchFarmBarHtml(s, { mobile: true }), '');

  // 三项均有可操作地块时渲染全部 3 个一键按钮
  b1.moisture = DRY_MOISTURE_THRESHOLD - 10;
  b2.fertility = 45;
  b2.cropId = null;
  s.manure = 2;

  const desktopHtml = renderBatchFarmBarHtml(s, { mobile: false });
  assert.match(desktopHtml, /id="batch-farm-bar"/);
  assert.match(desktopHtml, /data-batch-farm-op="water"/);
  assert.match(desktopHtml, /data-batch-farm-op="manure"/);
  assert.match(desktopHtml, /data-batch-farm-op="sow"/);
  assert.match(desktopHtml, /data-action="batch-farm-op"/);
  assert.match(desktopHtml, /一键浇旱\(1\)/);
  assert.match(desktopHtml, /一键施肥\(1\)/);
  assert.match(desktopHtml, /补种冬小麦\(1\)/);

  const mobileHtml = renderBatchFarmBarHtml(s, { mobile: true });
  assert.match(mobileHtml, /浇旱\(1\)/);
  assert.match(mobileHtml, /施肥\(1\)/);
  assert.match(mobileHtml, /补种\(1\)/);

  // 集成到室外 renderSubHudHtml，室内模式不渲染
  const outdoorSub = renderSubHudHtml({
    state: s,
    inMode: 'outdoor',
    inTile: null,
    guide: null,
    guideCollapsed: true,
    tiredCount: 0,
    mobile: true
  });
  assert.match(outdoorSub, /id="batch-farm-bar"/);

  const indoorSub = renderSubHudHtml({
    state: s,
    inMode: 'interior',
    inTile: { id: 'A1', name: '村口大队部' },
    guide: null,
    guideCollapsed: true,
    tiredCount: 0
  });
  assert.doesNotMatch(indoorSub, /id="batch-farm-bar"/);

  // XSS 防御验证（临时模拟恶意作物名并确保立即恢复）
  const origShortName = CROPS.wheat.shortName;
  try {
    CROPS.wheat.shortName = '<script>alert(1)</script>" onmouseover="x';
    const xssHtml = renderBatchFarmBarHtml(s, { mobile: false });
    assert.doesNotMatch(xssHtml, /<script>/i);
    assert.doesNotMatch(xssHtml, /onmouseover="x/);
    assert.ok(xssHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  } finally {
    CROPS.wheat.shortName = origShortName;
  }
});

test('drawerController.handleBatchFarmClick and handleSimActionClick execute batch ops, emit feedback/bursts, and refresh state', () => {
  const s = createInitialState();
  const b1 = s.tiles.find((t) => t.id === 'B1');
  const b2 = s.tiles.find((t) => t.id === 'B2');
  b1.moisture = 22;
  b2.fertility = 48;
  b2.cropId = null;
  s.manure = 2;

  let dirtyCalls = 0;
  let saveCalls = 0;
  let renderCalls = 0;
  const bursts = [];
  const handledResults = [];

  const ctrl = createDrawerController({
    getState: () => s,
    getWorld3d: () => ({
      spawnBurst(tileId, kind) {
        bursts.push({ tileId, kind });
      }
    }),
    markDirty: () => { dirtyCalls += 1; },
    saveState: () => { saveCalls += 1; },
    renderHud: () => { renderCalls += 1; },
    isMobileViewport: () => false,
    feedback: {
      handleSimAction(res, opts = {}) {
        handledResults.push(res);
        if (res && res.ok !== false) {
          if (opts.onOk) opts.onOk(res, { burstKeys: new Set() });
          return true;
        }
        return false;
      }
    }
  });

  // 1. 直接通过 handleBatchFarmClick 触发一键浇旱
  const waterEvt = {
    target: {
      closest: (sel) => (sel === '[data-batch-farm-op]' ? { disabled: false, dataset: { batchFarmOp: 'water' } } : null)
    }
  };
  assert.equal(ctrl.handleBatchFarmClick(waterEvt), true);
  assert.equal(handledResults.at(-1).ok, true);
  assert.deepEqual(handledResults.at(-1).affectedTileIds, ['B1']);
  assert.equal(dirtyCalls, 1);
  assert.equal(saveCalls, 1);
  assert.equal(renderCalls, 1);
  assert.deepEqual(bursts.at(-1), { tileId: 'B1', kind: 'water' });

  // 2. 通过 handleBatchFarmClick 触发一键施肥
  const manureEvt = {
    target: {
      closest: (sel) => (sel === '[data-batch-farm-op]' ? { disabled: false, dataset: { batchFarmOp: 'manure' } } : null)
    }
  };
  assert.equal(ctrl.handleBatchFarmClick(manureEvt), true);
  assert.equal(s.manure, 1);
  assert.deepEqual(bursts.at(-1), { tileId: 'B2', kind: 'manure' });

  // 3. 通过现有 data-action="batch-farm-op" -> handleSimActionClick 触发一键补种
  const sowOutcome = ctrl.handleSimActionClick('batch-farm-op', {
    dataset: { batchFarmOp: 'sow', crop: 'soybean' }
  });
  assert.equal(sowOutcome, 'save');
  assert.equal(b2.cropId, 'soybean');
  assert.deepEqual(bursts.at(-1), { tileId: 'B2', kind: 'work' });

  // 4. 无关事件或禁用按钮返回 false
  assert.equal(ctrl.handleBatchFarmClick({ target: { closest: () => null } }), false);
  assert.equal(
    ctrl.handleBatchFarmClick({ target: { closest: () => ({ disabled: true, dataset: { batchFarmOp: 'water' } }) } }),
    false
  );
});
