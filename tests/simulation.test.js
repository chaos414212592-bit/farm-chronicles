import test from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState } from '../src/data/initialState.js';
import {
  tickDay,
  quickAssignToTile,
  fillTileWorkers,
  autoAssignIdleVillagers,
  getTileWorkers,
  getIdleVillagers,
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
  assert.equal(s.grain, 420);
  assert.equal(s.tiles.length, 12);
  assert.equal(s.villagers.length, 10);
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
});

test('repairing C2 canal irrigates adjacent fields and reveals C3 paddy', () => {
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

  assert.equal(upgradeBuilding(s, 'A2').ok, true);
  assert.equal(s.buildingLevels.A2, 3);
  assert.equal(s.grainCap, 6500);

  assert.equal(upgradeBuilding(s, 'D2').ok, true);
  assert.equal(s.buildingLevels.D2, 2);
  assert.equal(upgradeBuilding(s, 'D2').ok, true);
  assert.equal(s.buildingLevels.D2, 3);
});

test('indoor scene interactive actions award bonuses and enforce per-term cooldown', () => {
  const s = createInitialState();
  const prevManure = s.manure;
  assert.equal(performIndoorAction(s, 'indoor_manure', 'A3').ok, true);
  assert.equal(s.manure, prevManure + 1);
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
