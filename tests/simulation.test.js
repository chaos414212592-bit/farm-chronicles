import test from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState } from '../src/data/initialState.js';
import { CROPS } from '../src/data/crops.js';
import { STAGE1_EVENTS } from '../src/data/events.js';
import {
  tickDay,
  assignVillager,
  unassignVillager,
  quickAssignToTile,
  fillTileWorkers,
  autoAssignIdleVillagers,
  getTileWorkers,
  getIdleVillagers,
  getTiredVillagers,
  restTiredVillagers,
  getGrainForecast,
  isIndoorActionReady,
  pushFeedback,
  computeCropYield,
  computeCropYieldBreakdown,
  plantCrop,
  applyManure,
  startLaborContest,
  researchTech,
  upgradeBuilding,
  performIndoorAction,
  resolveEventChoice,
  harvestField,
  getMilestones
} from '../src/engine/simulation.js';

const fixedRng = () => 0.5;

test('initial state matches Stage 1 MVP spec (12 tiles, 10 villagers, 1965 惊蛰)', () => {
  const s = createInitialState();
  assert.equal(s.year, 1965);
  assert.equal(s.termIndex, 2);
  assert.equal(s.grain, 460);
  assert.equal(s.tiles.length, 12);
  assert.equal(s.villagers.length, 10);
  assert.equal(s.tiles.find((t) => t.id === 'B1').cropProgress, 38);
  assert.deepEqual(s.recentFeedback, []);
  assert.equal(s.feedbackSeq, 0);
});

test('assigning workers to C1 reclaims wasteland and unlocks new fertile field', () => {
  const s = createInitialState();
  assert.equal(quickAssignToTile(s, 'C1').ok, true);
  assert.equal(quickAssignToTile(s, 'C1').ok, true);
  assert.equal(quickAssignToTile(s, 'C1').ok, true);

  for (let i = 0; i < 40; i++) {
    if (s.activeModal) resolveEventChoice(s, s.activeModal.kind === 'event' ? 'B' : 'ok');
    tickDay(s, fixedRng);
  }

  const c1 = s.tiles.find((t) => t.id === 'C1');
  assert.equal(c1.fog, 'unlocked');
  assert.match(c1.name, /熟田三号/);
  const d3 = s.tiles.find((t) => t.id === 'D3');
  assert.equal(d3.fog, 'preview', '3 unlocked fields should reveal D3 outpost preview');
  assert.ok(s.recentFeedback.some((f) => f.tileId === 'C1' && f.text === '落成!'));
});

test('repairing C2 canal irrigates adjacent fields, reveals C3 paddy, and sets maxWorkers = 0', () => {
  const s = createInitialState();
  s.grain = 900;
  quickAssignToTile(s, 'C2');
  quickAssignToTile(s, 'C2');
  quickAssignToTile(s, 'C2');

  for (let i = 0; i < 45; i++) {
    if (s.activeModal) resolveEventChoice(s, s.activeModal.kind === 'event' ? 'B' : 'ok');
    tickDay(s, fixedRng);
  }

  const c2 = s.tiles.find((t) => t.id === 'C2');
  const b1 = s.tiles.find((t) => t.id === 'B1');
  const c3 = s.tiles.find((t) => t.id === 'C3');
  assert.equal(c2.fog, 'unlocked');
  assert.equal(c2.maxWorkers, 0);
  assert.equal(b1.irrigated, true);
  assert.equal(c3.fog, 'preview');
});

test('soybean green manure and organic manure restore soil fertility', () => {
  const s = createInitialState();
  const b2 = s.tiles.find((t) => t.id === 'B2');
  const startFert = b2.fertility;

  assert.equal(applyManure(s, 'B2').ok, true);
  assert.equal(b2.fertility, startFert + 18);

  assert.equal(plantCrop(s, 'B2', 'soybean').ok, true);
  b2.fertility = 60;
  const harvested = harvestField(s, b2);
  assert.ok(harvested > 100);
  assert.equal(b2.fertility, 78);
});

test('labor contest activates boost, consumes cooldown, and ends after 2 terms', () => {
  const s = createInitialState();
  s.grain = 1000;
  const res = startLaborContest(s, 'B1');
  assert.equal(res.ok, true);
  assert.equal(s.contest.active, true);
  assert.equal(s.contest.remainingTerms, 2);
  assert.equal(startLaborContest(s, 'B2').ok, false);

  for (let i = 0; i < 32; i++) {
    if (s.activeModal) resolveEventChoice(s, s.activeModal.kind === 'event' ? 'B' : 'ok');
    tickDay(s, fixedRng);
  }
  assert.equal(s.contest.active, false);
});

test('soft-failure rescue triggers 返销粮 (+350 grain) when grain hits 0 for a full term', () => {
  const s = createInitialState();
  s.grain = 1;
  s.dayInTerm = 14;
  tickDay(s, fixedRng);
  tickDay(s, fixedRng);

  assert.equal(s.rescueCount, 1);
  assert.ok(s.grain >= 340);
  assert.equal(s.activeModal.kind, 'rescue');
});

test('researching hybrid rice and completing all 4 milestones triggers Stage 1 victory', () => {
  const s = createInitialState();
  s.grain = 2200;
  s.workpoints = 1200;
  s.safeHarvestStreak = 2;
  s.redFlags = 1;

  // 解锁 D2, C2 以及至少 5 块熟田
  ['C1', 'C2', 'C3', 'D1', 'D2'].forEach((id) => {
    const t = s.tiles.find((x) => x.id === id);
    t.fog = 'unlocked';
  });

  assert.equal(researchTech(s, 'dwarf_wheat').ok, true);
  assert.equal(researchTech(s, 'hybrid_rice').ok, true);

  assert.equal(plantCrop(s, 'C3', 'hybrid_rice').ok, true);
  const c3 = s.tiles.find((t) => t.id === 'C3');
  const yieldAmt = harvestField(s, c3);
  assert.ok(yieldAmt >= 500, `hybrid rice paddy yield should be >= 500, got ${yieldAmt}`);

  const milestones = getMilestones(s);
  assert.equal(milestones.every((m) => m.done), true);
  assert.equal(s.victoryAchieved, true);
  assert.equal(s.activeModal.kind, 'victory');
});

test('upgrading A2 granary and D2 tech house advances Lv.1 -> Lv.2 -> Lv.3 with real bonuses', () => {
  const s = createInitialState();
  s.grain = 1600;
  s.workpoints = 1600;
  s.tiles.find((t) => t.id === 'D2').fog = 'unlocked';

  assert.equal(upgradeBuilding(s, 'A2').ok, true);
  assert.equal(s.buildingLevels.A2, 2);
  assert.equal(s.grainCap, 3600);
  assert.ok(s.recentFeedback.some((f) => f.tileId === 'A2' && f.text === '蜕变 Lv.2!'));

  assert.equal(upgradeBuilding(s, 'A2').ok, true);
  assert.equal(s.buildingLevels.A2, 3);
  assert.equal(s.grainCap, 6500);

  assert.equal(upgradeBuilding(s, 'D2').ok, true);
  assert.equal(s.buildingLevels.D2, 2);
  assert.equal(upgradeBuilding(s, 'D2').ok, true);
  assert.equal(s.buildingLevels.D2, 3);
});

test('indoor scene interactive actions award bonuses, seasonWorkpoints, and enforce per-term cooldown', () => {
  const s = createInitialState();
  const prevManure = s.manure;
  assert.equal(isIndoorActionReady(s, 'indoor_manure', 'A3'), true);
  assert.equal(performIndoorAction(s, 'indoor_manure', 'A3').ok, true);
  assert.equal(s.manure, prevManure + 1);
  assert.equal(s.seasonWorkpoints, 15);
  assert.equal(isIndoorActionReady(s, 'indoor_manure', 'A3'), false);
  assert.equal(performIndoorAction(s, 'indoor_manure', 'A3').ok, false);
});

test('fillTileWorkers and autoAssignIdleVillagers dispatch idle labor in 1 tap', () => {
  const s = createInitialState();
  const resFill = fillTileWorkers(s, 'B1');
  assert.equal(resFill.ok, true);
  assert.equal(getTileWorkers(s, 'B1').length, 3);

  const idleBefore = getIdleVillagers(s).length;
  assert.ok(idleBefore > 0);
  const resAuto = autoAssignIdleVillagers(s);
  assert.equal(resAuto.ok, true);
  assert.equal(resAuto.assigned, idleBefore);
  assert.equal(getIdleVillagers(s).length, 0);
});

test('computeCropYieldBreakdown returns matching total and concise non-1.0 tags, and waterNeed drives evaporation', () => {
  const s = createInitialState();
  s.morale = 85;
  s.buildingLevels.D2 = 2;
  const c3 = s.tiles.find((t) => t.id === 'C3');
  c3.fog = 'unlocked';
  c3.fertility = 90; // +10%
  c3.moisture = 70;
  c3.sownIdeal = true;

  const breakdown = computeCropYieldBreakdown(s, c3, CROPS.hybrid_rice);
  assert.equal(breakdown.total, computeCropYield(s, c3, CROPS.hybrid_rice));
  assert.ok(breakdown.tags.includes('沃土+10%'));
  assert.ok(breakdown.tags.includes('适期+15%'));
  assert.ok(breakdown.tags.includes('水田+15%'));
  assert.ok(breakdown.tags.includes('高士气+8%'));
  assert.ok(breakdown.tags.includes('农技屋+12%'));

  // waterNeed evap difference: rice (1.35) evaporates faster than soybean (0.75) and fallow (0.7)
  const sEvap = createInitialState();
  sEvap.termIndex = 10; // 小暑 high evap
  sEvap.villagers.forEach((v) => { v.assignedTileId = null; });
  const b1 = sEvap.tiles.find((t) => t.id === 'B1');
  const b2 = sEvap.tiles.find((t) => t.id === 'B2');
  const c1 = sEvap.tiles.find((t) => t.id === 'C1');
  c1.fog = 'unlocked';
  [b1, b2, c1].forEach((t) => {
    t.irrigated = false;
    t.moisture = 70;
  });
  b1.cropId = 'rice';
  b2.cropId = 'soybean';
  c1.cropId = null;

  tickDay(sEvap, fixedRng);
  assert.ok(b1.moisture < b2.moisture, 'rice should lose more moisture than soybean');
  assert.ok(b2.moisture < c1.moisture, 'soybean should lose more moisture than fallow');
});

test('fallow, winter-paused, and grain-stalled assignments recover +2 stamina/day, plus restTiredVillagers & quickAssign deprioritization', () => {
  const s = createInitialState();
  // B2 starts fallow with v5 assigned
  const v5 = s.villagers.find((v) => v.id === 'v5');
  v5.stamina = 60;

  // Put rice on B1 and set winter term so B1 is winter-paused for v1
  s.termIndex = 20; // 大雪 (winter)
  const b1 = s.tiles.find((t) => t.id === 'B1');
  b1.cropId = 'rice';
  const v1 = s.villagers.find((v) => v.id === 'v1');
  v1.stamina = 50;

  // Assign v3 to C1 preview project and drain grain to 0 so project stalls
  assignVillager(s, 'v3', 'C1');
  const v3 = s.villagers.find((v) => v.id === 'v3');
  v3.stamina = 55;
  s.grain = 0;

  tickDay(s, fixedRng);
  assert.equal(v5.stamina, 62, 'fallow field worker recovers +2.0 stamina');
  assert.equal(v1.stamina, 52, 'winter-paused field worker recovers +2.0 stamina');
  assert.equal(v3.stamina, 57, 'grain-stalled project worker recovers +2.0 stamina');
  assert.match(s.lastToast, /缺粮停工/);

  // 1-time toast: second stalled day does not overwrite toast
  s.lastToast = 'custom';
  tickDay(s, fixedRng);
  assert.equal(s.lastToast, 'custom');

  // getTiredVillagers & restTiredVillagers
  v1.stamina = 20;
  v5.stamina = 25;
  const tired = getTiredVillagers(s);
  assert.equal(tired.length, 2);
  const restRes = restTiredVillagers(s);
  assert.equal(restRes.ok, true);
  assert.equal(restRes.count, 2);
  assert.equal(v1.assignedTileId, null);
  assert.equal(v5.assignedTileId, null);

  // quickAssignToTile deprioritizes stamina < 30 even if higher efficiency
  const sAssign = createInitialState();
  sAssign.villagers.forEach((v) => { v.assignedTileId = null; });
  sAssign.villagers.forEach((v) => { v.stamina = 20; });
  const healthyV = sAssign.villagers.find((v) => v.id === 'v8'); // lower efficiency half-laborer
  healthyV.stamina = 60;
  const q1 = quickAssignToTile(sAssign, 'B1');
  assert.equal(q1.ok, true);
  assert.equal(healthyV.assignedTileId, 'B1', 'healthy villager (>=30) is picked over fatigued stronger villagers');

  // When only fatigued remain, allow with warning toast
  const q2 = quickAssignToTile(sAssign, 'B1');
  assert.equal(q2.ok, true);
  assert.match(sAssign.lastToast, /疲劳社员/);
});

test('A3 Lv.2/3 manure rate, oxHealth drift, D2 unlocked research bonus, and granary_expand stacking with A2 Lv.3', () => {
  // A3 Lv.1 vs Lv.2 vs Lv.3 manure rate
  const measureA3Rate = (level) => {
    const s = createInitialState();
    s.buildingLevels.A3 = level;
    const a3 = s.tiles.find((t) => t.id === 'A3');
    a3.manureProgress = 0;
    tickDay(s, fixedRng);
    return a3.manureProgress;
  };
  const r1 = measureA3Rate(1);
  const r2 = measureA3Rate(2);
  const r3 = measureA3Rate(3);
  assert.ok(Math.abs(r2 - r1 * 1.6) < 1e-6, 'A3 Lv.2 should multiply manure rate by 1.6x');
  assert.ok(Math.abs(r3 - r1 * 2.0) < 1e-6, 'A3 Lv.3 should multiply manure rate by 2.0x');

  // A3 oxHealth drift in advanceTerm (-6 unstaffed, +4 staffed)
  const sOx = createInitialState();
  const a3Ox = sOx.tiles.find((t) => t.id === 'A3');
  a3Ox.oxHealth = 80;
  unassignVillager(sOx, 'v10');
  sOx.dayInTerm = 15;
  tickDay(sOx, fixedRng);
  assert.equal(a3Ox.oxHealth, 74);

  assignVillager(sOx, 'v10', 'A3');
  sOx.dayInTerm = 15;
  tickDay(sOx, fixedRng);
  assert.equal(a3Ox.oxHealth, 78);

  // D2 unlocked staffed research workpoints (normal vs tech specialist 1.5x)
  const measureD2Wp = (villagerId) => {
    const s = createInitialState();
    s.villagers.forEach((v) => { v.assignedTileId = null; });
    const d2 = s.tiles.find((t) => t.id === 'D2');
    d2.fog = 'unlocked';
    assignVillager(s, villagerId, 'D2');
    const before = s.workpoints;
    tickDay(s, fixedRng);
    return s.workpoints - before;
  };
  const wpNormal = measureD2Wp('v4'); // efficiency 1.0, tier strong
  const wpTech = measureD2Wp('v9');   // efficiency 1.1, tier tech (1.5x research bonus)
  assert.ok(wpNormal > 1.8, 'unlocked D2 generates research workpoints');
  assert.ok(wpTech > wpNormal * 1.4, 'tech villager gets 1.5x research bonus on D2');

  // granary_expand stacks with A2 Lv.3 in either order and prevents summer moisture spoilage
  const sCap = createInitialState();
  sCap.grain = 2000;
  sCap.workpoints = 2000;
  assert.equal(upgradeBuilding(sCap, 'A2').ok, true); // 3600
  assert.equal(upgradeBuilding(sCap, 'A2').ok, true); // 6500
  assert.equal(researchTech(sCap, 'granary_expand').ok, true);
  assert.equal(sCap.grainCap, 8000, 'granary_expand adds +1500 on top of A2 Lv.3 (6500 -> 8000)');

  // Reverse order: granary_expand first, then A2 Lv.2 & Lv.3
  const sCap2 = createInitialState();
  sCap2.grain = 2000;
  sCap2.workpoints = 2000;
  assert.equal(researchTech(sCap2, 'granary_expand').ok, true);
  assert.equal(sCap2.grainCap, 3500);
  assert.equal(upgradeBuilding(sCap2, 'A2').ok, true);
  assert.equal(sCap2.grainCap, 5100);
  assert.equal(upgradeBuilding(sCap2, 'A2').ok, true);
  assert.equal(sCap2.grainCap, 8000);

  // Summer spoilage without granary_expand
  const sSpoil = createInitialState();
  sSpoil.grain = 1006; // after 6 daily eat -> 1000 -> spoil round((1000-600)*0.03) = 12
  sSpoil.termIndex = 8; // advances to 9 (夏至)
  sSpoil.dayInTerm = 15;
  sSpoil.villagers.forEach((v) => { v.assignedTileId = null; });
  tickDay(sSpoil, fixedRng);
  assert.equal(sSpoil.termIndex, 9);
  assert.equal(sSpoil.grain, 988);
  assert.match(sSpoil.lastToast, /受潮损耗/);
});

test('Milestone 4 requires D1 unlocked or redFlags >= 1 (not terraceEventDone alone)', () => {
  const s = createInitialState();
  s.terraceEventDone = true;
  assert.equal(getMilestones(s).find((m) => m.id === 'red_flag').done, false);

  s.tiles.find((t) => t.id === 'D1').fog = 'unlocked';
  assert.equal(getMilestones(s).find((m) => m.id === 'red_flag').done, true);

  s.tiles.find((t) => t.id === 'D1').fog = 'preview';
  s.redFlags = 1;
  assert.equal(getMilestones(s).find((m) => m.id === 'red_flag').done, true);
});

test('spring_cold Choice A checks manure >= 2 (no free frost immunity at 0 manure)', () => {
  // With manure = 0 -> half frost penalty -10% cropProgress + warning toast
  const s0 = createInitialState();
  s0.manure = 0;
  const b1 = s0.tiles.find((t) => t.id === 'B1');
  b1.cropProgress = 50;
  s0.activeModal = { kind: 'event', payload: { eventId: 'spring_cold' } };
  const res0 = resolveEventChoice(s0, 'A');
  assert.equal(res0.ok, true);
  assert.equal(s0.manure, 0);
  assert.equal(b1.cropProgress, 40);
  assert.match(s0.lastToast, /农家肥不足/);

  // With manure = 3 -> deducts 2, full protection, +60 workpoints
  const s2 = createInitialState();
  s2.manure = 3;
  const b1Ok = s2.tiles.find((t) => t.id === 'B1');
  b1Ok.cropProgress = 50;
  s2.activeModal = { kind: 'event', payload: { eventId: 'spring_cold' } };
  const res2 = resolveEventChoice(s2, 'A');
  assert.equal(res2.ok, true);
  assert.equal(s2.manure, 1);
  assert.equal(b1Ok.cropProgress, 50);
  assert.equal(s2.workpoints, 60);
});

test('Year 2+ mid-game events mangzhong_rush and summer_storm trigger and apply effects', () => {
  const s = createInitialState();
  s.year = 1966;
  s.termIndex = 7; // advances to 8 (芒种)
  s.dayInTerm = 15;
  s.triggeredEvents.push('terrace_campaign');
  const b1 = s.tiles.find((t) => t.id === 'B1');
  b1.cropProgress = 40;
  tickDay(s, fixedRng);
  assert.equal(s.activeModal.kind, 'event');
  assert.equal(s.activeModal.payload.eventId, 'mangzhong_rush');
  const progBefore = b1.cropProgress;
  const wpBefore = s.workpoints;
  resolveEventChoice(s, 'A');
  assert.equal(b1.cropProgress, progBefore + 18);
  assert.equal(s.workpoints, wpBefore + 35);

  // summer_storm at termIndex 11 (大暑) with A2 Lv.2 protection -> zero loss
  s.termIndex = 10;
  s.dayInTerm = 15;
  s.buildingLevels.A2 = 2;
  s.grain = 500;
  tickDay(s, fixedRng);
  assert.equal(s.activeModal.kind, 'event');
  assert.equal(s.activeModal.payload.eventId, 'summer_storm');
  const grainBefore = s.grain;
  resolveEventChoice(s, 'A');
  assert.equal(s.grain, grainBefore);

  // summer_storm Choice A without protection loses 45 grain
  const sUnprot = createInitialState();
  sUnprot.grain = 300;
  STAGE1_EVENTS.summer_storm.choices[0].apply(sUnprot);
  assert.equal(sUnprot.grain, 255);
});

test('getGrainForecast, pushFeedback cap, harvest auto-replant halt toast, and settlement +15 stamina', () => {
  const s = createInitialState();
  const f1 = getGrainForecast(s);
  assert.equal(f1.burnPerTerm, 90);
  assert.equal(f1.runwayTerms, +(460 / 90).toFixed(1));

  s.contest.active = true;
  const f2 = getGrainForecast(s);
  assert.equal(f2.burnPerTerm, Math.round(90 * 1.15));

  // pushFeedback caps at 12
  for (let i = 0; i < 15; i++) {
    pushFeedback(s, { type: 'test', tileId: 'B1', text: `#${i}` });
  }
  assert.equal(s.recentFeedback.length, 12);
  assert.equal(s.feedbackSeq, 15);
  assert.equal(s.recentFeedback[11].text, '#14');

  // Auto-replant halt toast on low fertility
  const b1 = s.tiles.find((t) => t.id === 'B1');
  b1.fertility = 35; // wheat delta -8 -> 27 < 35 -> halts
  harvestField(s, b1);
  assert.equal(b1.cropId, null);
  assert.match(s.lastToast, /地力不足停播/);

  // Festival +15 stamina recovery at 秋分 (termIndex 15)
  const sFest = createInitialState();
  sFest.villagers.forEach((v) => { v.assignedTileId = null; v.stamina = 60; });
  sFest.villagers[0].sickTerms = 2; // stays sick after -1 -> no festival recovery
  sFest.termIndex = 14;
  sFest.dayInTerm = 15;
  tickDay(sFest, fixedRng);
  assert.equal(sFest.activeModal.kind, 'settlement');
  assert.ok(sFest.villagers[1].stamina >= 80, 'non-sick villager gets idle +5.5 and festival +15 stamina');
  assert.equal(sFest.villagers[0].stamina, 64.5, 'sick villager only gets +4.5 sick recovery, not +15 festival');
});
