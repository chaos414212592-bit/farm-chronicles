import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MAP_SIZE,
  WORLD_BOUNDS,
  GRID_CELL,
  GRID_BOUNDS,
  CANAL_POINTS_2D,
  CANAL_SAMPLES_2D,
  distToCanal2D,
  getTerrainHeight,
  getTerrainZone,
  getOrientedFootprint,
  gridToWorld,
  worldToGrid
} from '../src/data/terrainMath.js';
import { BUILDING_CATALOG, BUILDABLE_IDS, BUILDING_CATEGORIES } from '../src/data/buildingCatalog.js';
import {
  isBlueprintUnlocked,
  getPlacedCount,
  validatePlacement,
  recomputeSpatialSynergies,
  findNearestValidSpot
} from '../src/engine/gridSystem.js';
import { createInitialState } from '../src/data/initialState.js';
import {
  APPEARANCE_ENUMS,
  TOOL_LABELS,
  VILLAGER_ROSTER,
  getRosterById,
  getRosterByName,
  resolveVillagerAppearance
} from '../src/data/villagerRoster.js';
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
  getMilestones,
  hasUnlockedKind,
  getMaxBuildingLevelByKind,
  placeBuilding,
  moveBuilding,
  demolishBuilding,
  removeRoadAt,
  POP_GRAIN_PER_TERM,
  HQ_POP_CAP,
  RECRUIT_COST_GRAIN,
  DORM_LEVEL_STATS,
  getDormStats,
  getPopulationCap,
  getDormRestBonus,
  getPopulationSummary,
  createRecruitVillager,
  recruitVillager,
  getNextBuildingUpgrade
} from '../src/engine/simulation.js';

const fixedRng = () => 0.5;

test('terrainMath pure-JS 10x bounds, canal distance, elevation, zones, and grid<->world roundtrip', () => {
  assert.deepEqual(MAP_SIZE, { width: 300, depth: 228 });
  assert.equal(MAP_SIZE.width * MAP_SIZE.depth, 68400);
  assert.deepEqual(WORLD_BOUNDS, { minX: -136, maxX: 136, minZ: -102, maxZ: 102 });
  assert.equal(GRID_CELL, 2);
  assert.deepEqual(GRID_BOUNDS, { minGx: -64, maxGx: 63, minGz: -48, maxGz: 47 });
  const gridW = GRID_BOUNDS.maxGx - GRID_BOUNDS.minGx + 1;
  const gridD = GRID_BOUNDS.maxGz - GRID_BOUNDS.minGz + 1;
  assert.equal(gridW, 128);
  assert.equal(gridD, 96);
  assert.equal(gridW * gridD, 12288);

  // Grand meandering canal passes right through starter village points (15, -4), (9, 2), (2, 8)
  assert.equal(CANAL_POINTS_2D.length, 13);
  assert.ok(CANAL_SAMPLES_2D.length >= 200, 'canal should have dense Catmull-Rom samples (~220)');
  for (const [cx, cz] of [[15, -4], [9, 2], [2, 8]]) {
    assert.ok(distToCanal2D(cx, cz) < 0.2, `canal should pass through (${cx}, ${cz})`);
    assert.equal(getTerrainZone(cx, cz), 'canal');
  }
  const minCanalH = Math.min(getTerrainHeight(9, 2), getTerrainHeight(2, 8), getTerrainHeight(15, -4));
  assert.ok(minCanalH <= -1.9, `deepened U-shaped canal floor should reach <= -1.9m (got ${minCanalH})`);

  // Starter B2 center (-6, 8) stays cleanly outside the 4.0m canal bank
  assert.ok(distToCanal2D(-6, 8) > 4.0, 'B2 center must be > 4.0m away from canal');
  assert.equal(getTerrainZone(-6, 8), 'flat');

  // Central village dry knoll around (-10, -4)
  assert.ok(getTerrainHeight(-10, -4) > 0.3, 'central village knoll should sit slightly proud of fields');

  // North hillside (z < -14) rising to dramatic northern mountains
  assert.equal(getTerrainZone(-10, -24), 'hillside');
  assert.ok(getTerrainHeight(-10, -30) > 0.5, 'north hillside should rise above basin');
  assert.ok(getTerrainHeight(0, -100) > 10.5, 'northern mountain edge should exceed cliff height threshold');

  // Vast eastern wetland basin (x in [16..88], z in [-14..24], outside canal)
  assert.equal(getTerrainZone(40, 0), 'wetland');
  assert.equal(getTerrainZone(70, 12), 'wetland');
  assert.ok(getTerrainHeight(40, 0) < -0.25, 'eastern wetland should form a gentle moist depression');

  // Flat basin
  assert.equal(getTerrainZone(-10, 0), 'flat');
  assert.equal(getTerrainZone(-80, 40), 'flat');

  // Cliff boundaries (outer frame & high mountain crests)
  assert.equal(getTerrainZone(130, 0), 'cliff');
  assert.equal(getTerrainZone(-130, 0), 'cliff');
  assert.equal(getTerrainZone(0, -98), 'cliff');
  assert.equal(getTerrainZone(0, 98), 'cliff');

  // Oriented footprint & grid <-> world roundtrip
  assert.deepEqual(getOrientedFootprint(4, 3, 0), { w: 4, d: 3 });
  assert.deepEqual(getOrientedFootprint(4, 3, 1), { w: 3, d: 4 });
  assert.deepEqual(getOrientedFootprint(4, 3, 2), { w: 4, d: 3 });
  assert.deepEqual(getOrientedFootprint(4, 3, 3), { w: 3, d: 4 });

  for (let rot = 0; rot < 4; rot++) {
    const wpos = gridToWorld(-7, 2, 4, 3, rot);
    const back = worldToGrid(wpos.x, wpos.z, 4, 3, rot);
    assert.deepEqual(back, { gx: -7, gz: 2 });
  }
});

test('initial state matches 7-unit starter village (7 tiles incl. D1/D2 dorms, 14 roads, 10/10 villagers) and 10x building caps', () => {
  const s = createInitialState();
  assert.equal(s.year, 1965);
  assert.equal(s.termIndex, 2);
  assert.equal(s.grain, 460);
  assert.equal(s.tiles.length, 7);
  assert.deepEqual(s.tiles.map((t) => t.id), ['A1', 'A2', 'D1', 'D2', 'B1', 'B2', 'C2']);
  assert.equal(s.villagers.length, 10);
  assert.equal(getIdleVillagers(s).length, 7);
  assert.equal(s.roads.length, 14);
  assert.equal(s.nextEntitySeq, 10);
  assert.equal(s.nextVillagerSeq, 11);
  assert.equal(s.lastRecruitTerm, -99);
  assert.equal(s.buildingLevels.D1, 1);
  assert.equal(s.buildingLevels.D2, 1);

  // Starter housing cap = HQ (2) + D1 (4) + D2 (4) = 10, rest bonus = 0.10 + 0.10 = 0.20
  assert.equal(HQ_POP_CAP, 2);
  assert.equal(POP_GRAIN_PER_TERM, 9);
  assert.equal(RECRUIT_COST_GRAIN, 55);
  assert.equal(getPopulationCap(s), 10);
  assert.equal(getDormRestBonus(s), 0.2);

  // Verify D1 & D2 sit cleanly on flat land, outside canal, with ZERO overlap with buildings or starter roads
  for (const dormId of ['D1', 'D2']) {
    const d = s.tiles.find((t) => t.id === dormId);
    assert.ok(d && d.kind === 'dorm' && d.fog === 'unlocked');
    const v = validatePlacement(s, 'dorm', d.gx, d.gz, d.rotStep, dormId);
    assert.equal(v.ok, true, `${dormId} placement must be valid: ${v.reason}`);
    for (let ix = d.gx; ix < d.gx + d.w; ix++) {
      for (let iz = d.gz; iz < d.gz + d.d; iz++) {
        assert.equal(
          s.roads.some((r) => r.gx === ix && r.gz === iz),
          false,
          `${dormId} cell (${ix},${iz}) must not overlap any starter road`
        );
      }
    }
  }

  const b1 = s.tiles.find((t) => t.id === 'B1');
  assert.equal(b1.cropProgress, 38);
  assert.equal(b1.synergies.granary, true, 'B1 is within 14m of A2 starter granary');

  assert.equal(BUILDING_CATEGORIES.length, 5);
  assert.equal(BUILDABLE_IDS.length, 13);
  assert.ok(BUILDING_CATALOG.hq && BUILDING_CATALOG.canal_sluice && BUILDING_CATALOG.well);
  assert.equal(BUILDING_CATALOG.dorm.name, '社员民房');
  assert.equal(BUILDING_CATALOG.dorm.labelY, 4.2);
  assert.match(BUILDING_CATALOG.hq.desc, /2 个床位/);

  // Raised 10x map building caps
  const expectedCaps = {
    field: 28,
    paddy_field: 12,
    terrace: 10,
    livestock: 6,
    self_plot: 6,
    granary: 8,
    research: 3,
    well: 12,
    outpost: 3,
    dorm: 12,
    threshing: 8,
    road_dirt: 600,
    road_stone: 600
  };
  for (const [id, cap] of Object.entries(expectedCaps)) {
    assert.equal(BUILDING_CATALOG[id].maxCount, cap, `${id} maxCount should be ${cap}`);
  }
});

test('validatePlacement enforces bounds, canal, hillside, wetland, overlap, and road rules', () => {
  const s = createInitialState();

  // Out of bounds (outside minGx: -64)
  const oob = validatePlacement(s, 'field', -66, 0, 0);
  assert.equal(oob.ok, false);
  assert.match(oob.reason, /边界/);

  // On canal river
  const onCanal = validatePlacement(s, 'field', 2, 0, 0);
  assert.equal(onCanal.ok, false);
  assert.match(onCanal.reason, /古渠/);

  // Flat building on hillside rejected
  const flatOnHill = validatePlacement(s, 'livestock', -10, -10, 0);
  assert.equal(flatOnHill.ok, false);
  assert.match(flatOnHill.reason, /坡地/);

  // Terrace requires hillside (z < -14)
  const terraceFlat = validatePlacement(s, 'terrace', -16, 2, 0);
  assert.equal(terraceFlat.ok, false);
  assert.match(terraceFlat.reason, /北岭山坡/);
  const terraceHill = validatePlacement(s, 'terrace', -10, -11, 0);
  assert.equal(terraceHill.ok, true);

  // Paddy field requires wetland or <=12m of canal
  const paddyFarDry = validatePlacement(s, 'paddy_field', -24, -4, 0);
  assert.equal(paddyFarDry.ok, false);
  assert.match(paddyFarDry.reason, /东洼湿滩|古渠/);
  const paddyWetland = validatePlacement(s, 'paddy_field', 14, 0, 0);
  assert.equal(paddyWetland.ok, true);

  // Overlap with A1 (-7..-4, -4..-2) rejected, unless ignoring A1
  const overlapA1 = validatePlacement(s, 'dorm', -7, -4, 0);
  assert.equal(overlapA1.ok, false);
  assert.match(overlapA1.reason, /重叠/);
  const ignoreSelf = validatePlacement(s, 'hq', -7, -4, 0, 'A1');
  assert.equal(ignoreSelf.ok, true);

  // Road on existing building rejected; same-kind road rejected; stone over dirt allowed
  const roadOnA1 = validatePlacement(s, 'road_dirt', -7, -4, 0);
  assert.equal(roadOnA1.ok, false);
  assert.match(roadOnA1.reason, /已有建筑占位/);

  const dupDirt = validatePlacement(s, 'road_dirt', -10, 0, 0);
  assert.equal(dupDirt.ok, false);
  assert.match(dupDirt.reason, /同类道路/);

  const stoneOverDirt = validatePlacement(s, 'road_stone', -10, 0, 0);
  assert.equal(stoneOverDirt.ok, true);

  // findNearestValidSpot finds clean valid spots from starter village for field, terrace, and paddy_field
  const spot = findNearestValidSpot(s, 'field', -10, 0, 0);
  assert.equal(spot.ok, true);
  assert.equal(validatePlacement(s, 'field', spot.gx, spot.gz, 0).ok, true);

  const terraceSpot = findNearestValidSpot(s, 'terrace', -10, -5, 0);
  assert.equal(terraceSpot.ok, true);
  assert.equal(getTerrainZone(terraceSpot.world.x, terraceSpot.world.z), 'hillside');

  const paddySpot = findNearestValidSpot(s, 'paddy_field', 26, 0, 0);
  assert.equal(paddySpot.ok, true);
  assert.equal(getTerrainZone(paddySpot.world.x, paddySpot.world.z), 'wetland');
});

test('placeBuilding supports construct vs instant modes, auto-clears roads, unlocks gated blueprints, and completes construction', () => {
  const s = createInitialState();
  s.grain = 600;
  s.workpoints = 300;

  // Research & granary start locked (need 3 unlocked fields)
  assert.equal(isBlueprintUnlocked(s, 'research').unlocked, false);
  assert.equal(isBlueprintUnlocked(s, 'granary').unlocked, false);
  assert.equal(placeBuilding(s, 'research', -2, -4, 0).ok, false);

  // Place a construct field directly over starter roads at (-10, 0) area -> auto-clears overlapped road tiles
  const roadsBefore = s.roads.length;
  const fieldSpot = validatePlacement(s, 'field', -16, -2, 0).ok
    ? { gx: -16, gz: -2 }
    : findNearestValidSpot(s, 'field', -28, 0, 0);
  const fRes = placeBuilding(s, 'field', fieldSpot.gx, fieldSpot.gz, 0);
  assert.equal(fRes.ok, true);
  assert.equal(fRes.tile.fog, 'preview', 'field uses construct buildMode');
  assert.equal(s.grain, 560, 'deducted 40 grain upfront');

  // Also test building over road clears road cell
  const dormSpot = { gx: -7, gz: 0 }; // overlaps starter dirt roads (-7,0), (-6,0), (-5,0) and (-6,1)
  assert.equal(validatePlacement(s, 'dorm', dormSpot.gx, dormSpot.gz, 0).ok, true);
  const dRes = placeBuilding(s, 'dorm', dormSpot.gx, dormSpot.gz, 0);
  assert.equal(dRes.ok, true);
  assert.equal(dRes.tile.fog, 'unlocked', 'dorm uses instant buildMode');
  assert.ok(s.roads.length < roadsBefore, 'placing building over roads auto-clears overlapped road tiles');

  // Assign 3 workers to finish constructing the 3rd field
  assert.equal(quickAssignToTile(s, fRes.tile.id).ok, true);
  assert.equal(quickAssignToTile(s, fRes.tile.id).ok, true);
  assert.equal(quickAssignToTile(s, fRes.tile.id).ok, true);

  for (let i = 0; i < 35; i++) {
    if (s.activeModal) resolveEventChoice(s, s.activeModal.kind === 'event' ? 'B' : 'ok');
    tickDay(s, fixedRng);
  }
  assert.equal(fRes.tile.fog, 'unlocked');
  assert.ok(s.recentFeedback.some((f) => f.tileId === fRes.tile.id && f.text === '落成!'));

  // Now 3 unlocked fields -> granary, research, and outpost unlock!
  assert.equal(isBlueprintUnlocked(s, 'granary').unlocked, true);
  assert.equal(isBlueprintUnlocked(s, 'research').unlocked, true);
  assert.equal(isBlueprintUnlocked(s, 'outpost').unlocked, true);

  // Instant granary adds +1500 grainCap immediately
  const capBefore = s.grainCap;
  const gSpot = findNearestValidSpot(s, 'granary', -18, -10, 0);
  const gRes = placeBuilding(s, 'granary', gSpot.gx, gSpot.gz, 0);
  assert.equal(gRes.ok, true);
  assert.equal(gRes.tile.fog, 'unlocked');
  assert.equal(s.grainCap, capBefore + 1500);
});

test('moveBuilding is FREE, rotates cleanly, blocks immovable C2, and recomputes auras', () => {
  const s = createInitialState();
  s.grain = 500;
  s.workpoints = 100;

  // C2 is not movable
  assert.equal(moveBuilding(s, 'C2', -2, -2, 0).ok, false);

  // Move A2 granary far east-south away from B1 -> B1 loses granary synergy; grain/wp unchanged
  const b1 = s.tiles.find((t) => t.id === 'B1');
  assert.equal(b1.synergies.granary, true);

  const farSpot = findNearestValidSpot(s, 'granary', 16, 18, 1);
  const grainBefore = s.grain;
  const wpBefore = s.workpoints;
  const mRes = moveBuilding(s, 'A2', farSpot.gx, farSpot.gz, 1);
  assert.equal(mRes.ok, true);
  assert.equal(s.grain, grainBefore, 'moveBuilding must be 100% free (grain)');
  assert.equal(s.workpoints, wpBefore, 'moveBuilding must be 100% free (workpoints)');
  assert.equal(mRes.tile.rotStep, 1);
  assert.equal(b1.synergies.granary, false, 'moving A2 far away removes granary synergy from B1');
});

test('demolishBuilding protects HQ, C2, and last granary; refunds 50% and cleans workers/grainCap', () => {
  const s = createInitialState();
  s.grain = 600;
  s.workpoints = 300;

  // Cannot demolish HQ, C2, or last granary A2
  assert.equal(demolishBuilding(s, 'A1').ok, false);
  assert.equal(demolishBuilding(s, 'C2').ok, false);
  assert.equal(demolishBuilding(s, 'A2').ok, false);

  // Place instant livestock (cost 45 grain, 20 wp), assign worker, then demolish
  const lSpot = findNearestValidSpot(s, 'livestock', -18, 0, 0);
  const lRes = placeBuilding(s, 'livestock', lSpot.gx, lSpot.gz, 0);
  assert.equal(lRes.ok, true);
  assert.equal(assignVillager(s, 'v10', lRes.tile.id).ok, true);

  const grainBefore = s.grain;
  const wpBefore = s.workpoints;
  const delRes = demolishBuilding(s, lRes.tile.id);
  assert.equal(delRes.ok, true);
  assert.equal(delRes.refundGrain, Math.round(45 * 0.5));
  assert.equal(delRes.refundWp, Math.round(20 * 0.5));
  assert.equal(s.grain, grainBefore + delRes.refundGrain);
  assert.equal(s.workpoints, wpBefore + delRes.refundWp);
  assert.equal(s.villagers.find((v) => v.id === 'v10').assignedTileId, null, 'worker unassigned on demolish');
  assert.equal(s.tiles.some((t) => t.id === lRes.tile.id), false);

  // Place extra granary then demolish it -> grainCap returns to 2000
  const fSpot = findNearestValidSpot(s, 'field', -17, -2, 0);
  const fRes = placeBuilding(s, 'field', fSpot.gx, fSpot.gz, 0);
  fRes.tile.fog = 'unlocked';
  const gSpot = findNearestValidSpot(s, 'granary', -17, -9, 0);
  const gRes = placeBuilding(s, 'granary', gSpot.gx, gSpot.gz, 0);
  assert.equal(gRes.ok, true);
  assert.equal(s.grainCap, 3500);

  assert.equal(demolishBuilding(s, gRes.tile.id).ok, true);
  assert.equal(s.grainCap, 2000);
});

test('road_dirt, road_stone upgrade, and removeRoadAt work cleanly', () => {
  const s = createInitialState();
  s.workpoints = 50;

  // Place dirt road on empty cell (-1, -1)
  const r1 = placeBuilding(s, 'road_dirt', -1, -1, 0);
  assert.equal(r1.ok, true);
  assert.equal(s.workpoints, 48);
  assert.equal(getPlacedCount(s, 'road_dirt'), 15);

  // Duplicate dirt road at same cell fails
  assert.equal(placeBuilding(s, 'road_dirt', -1, -1, 0).ok, false);

  // Upgrading dirt -> stone at (-1, -1) succeeds
  const r2 = placeBuilding(s, 'road_stone', -1, -1, 0);
  assert.equal(r2.ok, true);
  assert.equal(s.workpoints, 44);
  assert.equal(getPlacedCount(s, 'road_dirt'), 14);
  assert.equal(getPlacedCount(s, 'road_stone'), 1);

  // Remove road
  assert.equal(removeRoadAt(s, -1, -1).ok, true);
  assert.equal(getPlacedCount(s, 'road_stone'), 0);
  assert.equal(removeRoadAt(s, -1, -1).ok, false);
});

test('repairing C2 canal irrigates fields within 12m, unlocks paddy_field blueprint, and sets maxWorkers = 0', () => {
  const s = createInitialState();
  s.grain = 900;
  assert.equal(isBlueprintUnlocked(s, 'paddy_field').unlocked, false);

  quickAssignToTile(s, 'C2');
  quickAssignToTile(s, 'C2');
  quickAssignToTile(s, 'C2');

  for (let i = 0; i < 45; i++) {
    if (s.activeModal) resolveEventChoice(s, s.activeModal.kind === 'event' ? 'B' : 'ok');
    tickDay(s, fixedRng);
  }

  const c2 = s.tiles.find((t) => t.id === 'C2');
  const b2 = s.tiles.find((t) => t.id === 'B2');
  assert.equal(c2.fog, 'unlocked');
  assert.equal(c2.maxWorkers, 0);
  assert.equal(b2.irrigated, true, 'B2 is within 12m of the canal and becomes irrigated');
  assert.equal(isBlueprintUnlocked(s, 'paddy_field').unlocked, true);
});

test('well 12m irrigation aura and all 5 spatial synergies (granary, livestock, threshing, research, dorm)', () => {
  // 1. Well 12m irrigation aura on inland B1 (-18, 8)
  const sWell = createInitialState();
  sWell.grain = 600;
  sWell.workpoints = 300;
  sWell.techs.push('diesel_well');
  const b1 = sWell.tiles.find((t) => t.id === 'B1');
  assert.equal(b1.irrigated, false);
  assert.equal(isBlueprintUnlocked(sWell, 'well').unlocked, true);

  // Place well at (-14, 2) -> world (-26, 6), dist to B1 (-18, 8) = hypot(8, 2) = 8.25m <= 12m
  const wRes = placeBuilding(sWell, 'well', -14, 2, 0);
  assert.equal(wRes.ok, true);
  assert.equal(b1.irrigated, true, 'well within 12m irrigates inland field B1');

  // Move well far away to (10, 8) -> dist >> 12m -> B1 no longer irrigated
  const farW = findNearestValidSpot(sWell, 'well', 22, 16, 0);
  assert.equal(moveBuilding(sWell, wRes.tile.id, farW.gx, farW.gz, 0).ok, true);
  assert.equal(b1.irrigated, false);

  // 2. Granary (+6% yield)
  const sGran = createInitialState();
  const b1g = sGran.tiles.find((t) => t.id === 'B1');
  const b2g = sGran.tiles.find((t) => t.id === 'B2');
  b1g.fertility = 70;
  b1g.moisture = 70;
  b1g.sownIdeal = false;
  b2g.fertility = 70;
  b2g.moisture = 70;
  b2g.sownIdeal = false;
  assert.equal(b1g.synergies.granary, true);
  assert.equal(b2g.synergies.granary, false);
  const bdWith = computeCropYieldBreakdown(sGran, b1g, CROPS.wheat);
  const bdWithout = computeCropYieldBreakdown(sGran, b2g, CROPS.wheat);
  assert.ok(bdWith.tags.includes('粮仓+6%'));
  assert.equal(bdWith.total, Math.round(CROPS.wheat.baseYield * 1.06));
  assert.equal(bdWithout.total, CROPS.wheat.baseYield);

  // 3. Livestock (-20% fertility drop) & Threshing (+15% harvest workpoints)
  const sSyn = createInitialState();
  sSyn.grain = 600;
  sSyn.workpoints = 200;
  // Place livestock right next to B1 at (-16, 2) -> world (-28, 7), dist to B1 (-18, 8) = 10.05m <= 12m
  assert.equal(placeBuilding(sSyn, 'livestock', -16, 2, 0).ok, true);
  // Place threshing right next to B1 at (-13, 6) -> world (-24, 14), dist to B1 (-18, 8) = 8.49m <= 12m
  assert.equal(placeBuilding(sSyn, 'threshing', -13, 6, 0).ok, true);

  const b1s = sSyn.tiles.find((t) => t.id === 'B1');
  const b2s = sSyn.tiles.find((t) => t.id === 'B2');
  assert.equal(b1s.synergies.livestock, true);
  assert.equal(b1s.synergies.threshing, true);
  assert.equal(b2s.synergies.livestock, false);
  assert.equal(b2s.synergies.threshing, false);

  b1s.fertility = 80;
  b1s.cropId = 'rice'; // fertilityDelta = -10 -> with livestock: -8
  b2s.fertility = 80;
  b2s.cropId = 'rice'; // without livestock: -10
  b1s.sownIdeal = false;
  b2s.sownIdeal = false;
  b1s.synergies.granary = false; // equalize yield to compare harvest workpoints cleanly

  const wpBeforeB1 = sSyn.workpoints;
  harvestField(sSyn, b1s);
  const wpGainB1 = sSyn.workpoints - wpBeforeB1;
  assert.equal(b1s.fertility, 72, 'livestock reduces rice -10 fertility loss by 20% to -8');

  const wpBeforeB2 = sSyn.workpoints;
  harvestField(sSyn, b2s);
  const wpGainB2 = sSyn.workpoints - wpBeforeB2;
  assert.equal(b2s.fertility, 70, 'field without livestock loses full -10 fertility');
  assert.ok(wpGainB1 > wpGainB2, `threshing should boost harvest wp (${wpGainB1} > ${wpGainB2})`);

  // 4. Research (+10% crop growth)
  const sRes = createInitialState();
  sRes.grain = 600;
  sRes.workpoints = 200;
  sRes.villagers.forEach((v) => { v.assignedTileId = null; });
  // Unlock 3rd field far away so research blueprint unlocks
  const f3 = placeBuilding(sRes, 'field', -21, -4, 0);
  assert.equal(f3.ok, true);
  f3.tile.fog = 'unlocked';
  // Place research next to B1 at (-15, 2) -> world (-27, 7), dist to B1 (-18, 8) = 9.05m <= 14m
  const rBuild = placeBuilding(sRes, 'research', -15, 2, 0);
  assert.equal(rBuild.ok, true);
  rBuild.tile.fog = 'unlocked';
  recomputeSpatialSynergies(sRes);

  const b1r = sRes.tiles.find((t) => t.id === 'B1');
  const b2r = sRes.tiles.find((t) => t.id === 'B2');
  assert.equal(b1r.synergies.research, true);
  assert.equal(b2r.synergies.research, false);
  b1r.cropId = 'wheat';
  b1r.cropProgress = 0;
  b2r.cropId = 'wheat';
  b2r.cropProgress = 0;
  tickDay(sRes, fixedRng);
  assert.ok(
    Math.abs(b1r.cropProgress / b2r.cropProgress - 1.1) < 1e-6,
    'research aura should boost crop growth by exactly +10%'
  );

  // 5. Dorm (starter 2×Lv.1 = +20%, +1 Lv.1 = +30%, upgrading one to Lv.2 = +38%)
  const sDorm = createInitialState();
  sDorm.grain = 600;
  sDorm.workpoints = 300;
  const idleV = sDorm.villagers.find((v) => v.id === 'v3');
  idleV.stamina = 50;
  tickDay(sDorm, fixedRng);
  assert.ok(Math.abs(idleV.stamina - 56.6) < 1e-6, '2 starter Lv.1 dorms -> +20% (+6.6) idle recovery');

  const dormSpot1 = findNearestValidSpot(sDorm, 'dorm', -20, -2, 0);
  const newDorm = placeBuilding(sDorm, 'dorm', dormSpot1.gx, dormSpot1.gz, 0);
  assert.equal(newDorm.ok, true);
  idleV.stamina = 50;
  tickDay(sDorm, fixedRng);
  assert.ok(Math.abs(idleV.stamina - 57.15) < 1e-6, '3 Lv.1 dorms -> +30% (+7.15) idle recovery');

  assert.equal(upgradeBuilding(sDorm, newDorm.tile.id).ok, true);
  idleV.stamina = 50;
  tickDay(sDorm, fixedRng);
  assert.ok(Math.abs(idleV.stamina - 57.59) < 1e-6, '2 Lv.1 + 1 Lv.2 dorms -> +38% (+7.59) idle recovery');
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

test('free-placement Stage 1 victory: 3 fields + canal + research + hybrid rice + terrace', () => {
  const s = createInitialState();
  s.grain = 2500;
  s.workpoints = 1800;

  // Open C2 canal
  const c2 = s.tiles.find((t) => t.id === 'C2');
  c2.fog = 'unlocked';
  recomputeSpatialSynergies(s);

  // Build & finish a paddy field in wetland (3rd field!)
  const pSpot = findNearestValidSpot(s, 'paddy_field', 22, -4, 0);
  const pRes = placeBuilding(s, 'paddy_field', pSpot.gx, pSpot.gz, 0);
  assert.equal(pRes.ok, true);
  pRes.tile.fog = 'unlocked';
  recomputeSpatialSynergies(s);
  assert.equal(pRes.tile.soilType, 'paddy');

  // Build & unlock research station (dynamic tile ID!)
  const rSpot = findNearestValidSpot(s, 'research', -2, -4, 0);
  const rRes = placeBuilding(s, 'research', rSpot.gx, rSpot.gz, 0);
  assert.equal(rRes.ok, true);
  rRes.tile.fog = 'unlocked';
  assert.equal(hasUnlockedKind(s, 'research'), true);

  // Trigger terrace_campaign event -> unlocks terrace blueprint
  assert.equal(isBlueprintUnlocked(s, 'terrace').unlocked, false);
  s.activeModal = { kind: 'event', payload: { eventId: 'terrace_campaign' } };
  assert.equal(resolveEventChoice(s, 'A').ok, true);
  assert.equal(s.terraceUnlocked, true);
  assert.equal(isBlueprintUnlocked(s, 'terrace').unlocked, true);

  // Milestone 4 still false until terrace is actually built & unlocked (or redFlags >= 1)
  assert.equal(getMilestones(s).find((m) => m.id === 'red_flag').done, false);

  // Place & complete a terrace on north hillside
  const tSpot = findNearestValidSpot(s, 'terrace', -10, -18, 0);
  const tRes = placeBuilding(s, 'terrace', tSpot.gx, tSpot.gz, 0);
  assert.equal(tRes.ok, true);
  tRes.tile.fog = 'unlocked';
  assert.equal(getMilestones(s).find((m) => m.id === 'red_flag').done, true);

  // Research dwarf_wheat & hybrid_rice via dynamic research kind
  assert.equal(researchTech(s, 'dwarf_wheat').ok, true);
  assert.equal(researchTech(s, 'hybrid_rice').ok, true);

  // Plant & harvest hybrid rice on paddy field -> triggers Stage 1 victory!
  assert.equal(plantCrop(s, pRes.tile.id, 'hybrid_rice').ok, true);
  const yieldAmt = harvestField(s, pRes.tile);
  assert.ok(yieldAmt >= 500, `hybrid rice paddy yield should be >= 500, got ${yieldAmt}`);

  const milestones = getMilestones(s);
  assert.equal(milestones.every((m) => m.done), true);
  assert.equal(s.victoryAchieved, true);
  assert.equal(s.activeModal.kind, 'victory');
});

test('dynamic kind-based upgrades (granary, research, livestock) + indoor actions + granary_expand stacking', () => {
  const s = createInitialState();
  s.grain = 2600;
  s.workpoints = 2600;

  // Build 3rd field + research + livestock
  const f3Spot = findNearestValidSpot(s, 'field', -22, -2, 0);
  const f3 = placeBuilding(s, 'field', f3Spot.gx, f3Spot.gz, 0);
  assert.equal(f3.ok, true);
  f3.tile.fog = 'unlocked';
  const rSpot = findNearestValidSpot(s, 'research', -16, 2, 0);
  const rBuild = placeBuilding(s, 'research', rSpot.gx, rSpot.gz, 0);
  assert.equal(rBuild.ok, true);
  rBuild.tile.fog = 'unlocked';
  const lSpot = findNearestValidSpot(s, 'livestock', -20, 6, 0);
  const lBuild = placeBuilding(s, 'livestock', lSpot.gx, lSpot.gz, 0);
  assert.equal(lBuild.ok, true);

  // Upgrade A2 granary Lv.1 -> Lv.2 -> Lv.3
  assert.equal(upgradeBuilding(s, 'A2').ok, true);
  assert.equal(s.buildingLevels.A2, 2);
  assert.equal(s.grainCap, 3600);
  assert.equal(upgradeBuilding(s, 'A2').ok, true);
  assert.equal(s.buildingLevels.A2, 3);
  assert.equal(s.grainCap, 6500);
  assert.equal(researchTech(s, 'granary_expand').ok, true);
  assert.equal(s.grainCap, 8000);

  // Upgrade dynamic research tile Lv.1 -> Lv.2 -> Lv.3 (Lv.3 globally irrigates all fields!)
  assert.equal(upgradeBuilding(s, rBuild.tile.id).ok, true);
  assert.equal(getMaxBuildingLevelByKind(s, 'research'), 2);
  assert.equal(upgradeBuilding(s, rBuild.tile.id).ok, true);
  assert.equal(getMaxBuildingLevelByKind(s, 'research'), 3);
  assert.equal(s.tiles.find((t) => t.id === 'B1').irrigated, true, 'Lv.3 research globally irrigates fields');

  // Upgrade dynamic livestock tile & verify manure rate scales 1.6x / 2.0x
  assert.equal(upgradeBuilding(s, lBuild.tile.id).ok, true);
  assert.equal(s.buildingLevels[lBuild.tile.id], 2);

  // Indoor action on dynamic livestock tile
  const prevManure = s.manure;
  assert.equal(isIndoorActionReady(s, 'indoor_manure', lBuild.tile.id), true);
  assert.equal(performIndoorAction(s, 'indoor_manure', lBuild.tile.id).ok, true);
  assert.equal(s.manure, prevManure + 1);
  assert.equal(isIndoorActionReady(s, 'indoor_manure', lBuild.tile.id), false);
});

test('fallow, winter-paused, grain-stalled stamina recovery, restTiredVillagers, fillTileWorkers & autoAssignIdleVillagers', () => {
  const s = createInitialState();
  const v5 = s.villagers.find((v) => v.id === 'v5');
  v5.stamina = 60;

  s.termIndex = 20; // 大雪 (winter)
  const b1 = s.tiles.find((t) => t.id === 'B1');
  b1.cropId = 'rice';
  const v1 = s.villagers.find((v) => v.id === 'v1');
  v1.stamina = 50;

  // Assign v3 to C2 canal project (projectGrainCost: 40) with 0 grain -> stalls
  assignVillager(s, 'v3', 'C2');
  const v3 = s.villagers.find((v) => v.id === 'v3');
  v3.stamina = 55;
  s.grain = 0;

  tickDay(s, fixedRng);
  assert.equal(v5.stamina, 62, 'fallow worker recovers +2.0 stamina');
  assert.equal(v1.stamina, 52, 'winter-paused worker recovers +2.0 stamina');
  assert.equal(v3.stamina, 57, 'grain-stalled project worker recovers +2.0 stamina');
  assert.match(s.lastToast, /缺粮停工/);

  // restTiredVillagers
  v1.stamina = 20;
  v5.stamina = 25;
  assert.equal(getTiredVillagers(s).length, 2);
  const restRes = restTiredVillagers(s);
  assert.equal(restRes.ok, true);
  assert.equal(restRes.count, 2);

  // fillTileWorkers & autoAssignIdleVillagers
  const sFill = createInitialState();
  assert.equal(fillTileWorkers(sFill, 'B1').ok, true);
  assert.equal(getTileWorkers(sFill, 'B1').length, 3);
  const autoRes = autoAssignIdleVillagers(sFill);
  assert.equal(autoRes.ok, true);
  assert.ok(autoRes.assigned > 0);
});

test('events (spring_cold, mangzhong_rush, summer_storm), getGrainForecast, pushFeedback, and settlement festival recovery', () => {
  // spring_cold Choice A with 0 manure
  const s0 = createInitialState();
  s0.manure = 0;
  const b1 = s0.tiles.find((t) => t.id === 'B1');
  b1.cropProgress = 50;
  s0.activeModal = { kind: 'event', payload: { eventId: 'spring_cold' } };
  assert.equal(resolveEventChoice(s0, 'A').ok, true);
  assert.equal(b1.cropProgress, 40);

  // Year 2+ mangzhong_rush & summer_storm
  const s2 = createInitialState();
  s2.year = 1966;
  s2.termIndex = 7;
  s2.dayInTerm = 15;
  s2.triggeredEvents.push('terrace_campaign');
  const b1y2 = s2.tiles.find((t) => t.id === 'B1');
  b1y2.cropProgress = 40;
  tickDay(s2, fixedRng);
  assert.equal(s2.activeModal.payload.eventId, 'mangzhong_rush');
  const progBefore = b1y2.cropProgress;
  resolveEventChoice(s2, 'A');
  assert.equal(b1y2.cropProgress, progBefore + 18);

  // summer_storm protected by any Lv.2 granary
  s2.termIndex = 10;
  s2.dayInTerm = 15;
  s2.buildingLevels.A2 = 2;
  s2.grain = 500;
  tickDay(s2, fixedRng);
  assert.equal(s2.activeModal.payload.eventId, 'summer_storm');
  const gBefore = s2.grain;
  resolveEventChoice(s2, 'A');
  assert.equal(s2.grain, gBefore);

  // summer_storm unprotected loses 45 grain
  const sUnprot = createInitialState();
  sUnprot.grain = 300;
  STAGE1_EVENTS.summer_storm.choices[0].apply(sUnprot);
  assert.equal(sUnprot.grain, 255);

  // getGrainForecast & pushFeedback cap
  const sf = createInitialState();
  assert.equal(getGrainForecast(sf).burnPerTerm, 90);
  for (let i = 0; i < 15; i++) pushFeedback(sf, { type: 'test', tileId: 'B1', text: `#${i}` });
  assert.equal(sf.recentFeedback.length, 12);

  // Festival +15 stamina recovery at 秋分
  const sFest = createInitialState();
  sFest.villagers.forEach((v) => { v.assignedTileId = null; v.stamina = 60; });
  sFest.villagers[0].sickTerms = 2;
  sFest.termIndex = 14;
  sFest.dayInTerm = 15;
  tickDay(sFest, fixedRng);
  assert.equal(sFest.activeModal.kind, 'settlement');
  assert.ok(sFest.villagers[1].stamina >= 80);
  assert.equal(sFest.villagers[0].stamina, 64.5);
});

test('housing system: building new dorm and upgrading Lv.1 -> Lv.2 -> Lv.3 scales popCap, restBonus, and morale', () => {
  const s = createInitialState();
  s.grain = 1200;
  s.workpoints = 1000;
  s.morale = 70;

  assert.deepEqual(DORM_LEVEL_STATS[1], { cap: 4, restBonus: 0.10, title: '土坯民房' });
  assert.deepEqual(DORM_LEVEL_STATS[2], { cap: 7, restBonus: 0.18, title: '青砖瓦房院' });
  assert.deepEqual(DORM_LEVEL_STATS[3], { cap: 12, restBonus: 0.28, title: '二层新村小楼' });
  assert.deepEqual(getDormStats(0), DORM_LEVEL_STATS[1]);
  assert.deepEqual(getDormStats(99), DORM_LEVEL_STATS[3]);

  // Starter: HQ (2) + D1 (4) + D2 (4) = 10, rest = 0.20
  assert.equal(getPopulationCap(s), 10);
  assert.equal(getDormRestBonus(s), 0.2);

  // Build 3rd dorm -> popCap 10 -> 14, rest 0.20 -> 0.30, buildingLevels set to 1
  const spot = findNearestValidSpot(s, 'dorm', -20, -2, 0);
  const res = placeBuilding(s, 'dorm', spot.gx, spot.gz, 0);
  assert.equal(res.ok, true);
  assert.equal(s.buildingLevels[res.tile.id], 1);
  assert.equal(getPopulationCap(s), 14);
  assert.equal(getDormRestBonus(s), 0.3);

  // Upgrade new dorm Lv.1 -> Lv.2 (cap 4 -> 7, rest 0.10 -> 0.18, morale +2)
  const next2 = getNextBuildingUpgrade(s, res.tile.id);
  assert.equal(next2.nextLevel, 2);
  assert.equal(next2.name, '青砖瓦房院');
  assert.equal(next2.costGrain, 110);
  assert.equal(next2.costWorkpoints, 95);
  assert.equal(upgradeBuilding(s, res.tile.id).ok, true);
  assert.equal(s.buildingLevels[res.tile.id], 2);
  assert.equal(getPopulationCap(s), 17);
  assert.equal(getDormRestBonus(s), 0.38);
  assert.equal(s.morale, 72);

  // Upgrade new dorm Lv.2 -> Lv.3 (cap 7 -> 12, rest 0.18 -> 0.28, morale +4)
  const next3 = getNextBuildingUpgrade(s, res.tile.id);
  assert.equal(next3.nextLevel, 3);
  assert.equal(next3.name, '二层新村小楼');
  assert.equal(next3.costGrain, 220);
  assert.equal(next3.costWorkpoints, 200);
  assert.equal(upgradeBuilding(s, res.tile.id).ok, true);
  assert.equal(s.buildingLevels[res.tile.id], 3);
  assert.equal(getPopulationCap(s), 22);
  assert.equal(getDormRestBonus(s), 0.48);
  assert.equal(s.morale, 76);
  assert.equal(getNextBuildingUpgrade(s, res.tile.id), null);

  // Rest bonus caps cleanly at 1.5 even with many Lv.3 dorms
  for (let i = 0; i < 6; i++) {
    const sp = findNearestValidSpot(s, 'dorm', -30 - i * 8, 10, 0);
    const d = placeBuilding(s, 'dorm', sp.gx, sp.gz, 0);
    assert.equal(d.ok, true);
    s.buildingLevels[d.tile.id] = 3;
    d.tile.level = 3;
  }
  assert.equal(getDormRestBonus(s), 1.5);
});

test('manual recruitVillager deducts 55 grain, enforces 1-per-term cooldown, blocks when full, and resets next term', () => {
  const s = createInitialState();
  s.grain = 500;
  s.workpoints = 200;

  // Blocked when full (10/10)
  const fullRes = recruitVillager(s, 'D1', fixedRng);
  assert.equal(fullRes.ok, false);
  assert.match(fullRes.msg, /床位已满/);
  assert.equal(getPopulationSummary(s).canRecruitNow, false);

  // Upgrade D1 to Lv.2 -> 3 vacant beds (10/13)
  assert.equal(upgradeBuilding(s, 'D1').ok, true);
  assert.equal(getPopulationCap(s), 13);
  const summaryBefore = getPopulationSummary(s);
  assert.equal(summaryBefore.vacant, 3);
  assert.equal(summaryBefore.canRecruitNow, true);
  assert.equal(summaryBefore.recruitCostGrain, 55);

  // Recruit 1 villager -> deducts 55 grain, adds unique villager, sets cooldown
  const grainBefore = s.grain;
  const r1 = recruitVillager(s, 'D1', fixedRng);
  assert.equal(r1.ok, true);
  assert.equal(r1.tileId, 'D1');
  assert.equal(s.grain, grainBefore - RECRUIT_COST_GRAIN);
  assert.equal(s.villagers.length, 11);
  assert.equal(r1.villager.id, 'v11');
  assert.equal(r1.villager.stamina, 92);
  assert.equal(r1.villager.assignedTileId, null);
  assert.ok(r1.villager.efficiency >= 0.82 && r1.villager.efficiency <= 1.12);
  assert.equal(s.lastRecruitTerm, s.totalTermsElapsed);
  assert.ok(s.recentFeedback.some((f) => f.type === 'recruit' && f.tileId === 'D1' && f.text === '+1 新社员'));

  // Second recruit in same term blocked by cooldown
  assert.equal(getPopulationSummary(s).recruitOnCooldown, true);
  assert.equal(getPopulationSummary(s).canRecruitNow, false);
  const r2 = recruitVillager(s, 'D2', fixedRng);
  assert.equal(r2.ok, false);
  assert.match(r2.msg, /本节气已招募/);

  // Advance to next term (disable natural migration via high rng) -> cooldown clears
  s.dayInTerm = 15;
  tickDay(s, () => 0.99);
  assert.equal(getPopulationSummary(s).recruitOnCooldown, false);

  // Insufficient grain blocked
  s.grain = 40;
  const lowGrain = recruitVillager(s, null, fixedRng);
  assert.equal(lowGrain.ok, false);
  assert.match(lowGrain.msg, /55/);

  // With enough grain, recruiting without explicit tileId picks first unlocked dorm and avoids duplicate names
  s.grain = 200;
  const r3 = recruitVillager(s, null, fixedRng);
  assert.equal(r3.ok, true);
  assert.equal(s.villagers.length, 12);
  assert.equal(r3.villager.id, 'v12');
  const names = s.villagers.map((v) => v.name);
  assert.equal(new Set(names).size, names.length, 'all villager names must be unique');
});

test('natural migration on advanceTerm triggers when ready and rng < chance, and stays off when full or low grain/morale', () => {
  // 1. Does NOT trigger when full (10/10) even with rng = 0.01
  const sFull = createInitialState();
  sFull.grain = 900;
  sFull.morale = 90;
  sFull.dayInTerm = 15;
  assert.equal(getPopulationSummary(sFull).migrationReady, false);
  assert.match(getPopulationSummary(sFull).migrationReason, /床位已满/);
  tickDay(sFull, () => 0.01);
  assert.equal(sFull.villagers.length, 10);

  // 2. Does NOT trigger when low grain (< threshold)
  const sLowGrain = createInitialState();
  sLowGrain.grain = 400;
  sLowGrain.workpoints = 200;
  assert.equal(upgradeBuilding(sLowGrain, 'D1').ok, true);
  sLowGrain.grain = 200;
  sLowGrain.morale = 85;
  sLowGrain.dayInTerm = 15;
  assert.equal(getPopulationSummary(sLowGrain).migrationReady, false);
  assert.match(getPopulationSummary(sLowGrain).migrationReason, /存粮需/);
  tickDay(sLowGrain, () => 0.01);
  assert.equal(sLowGrain.villagers.length, 10);

  // 3. Does NOT trigger when low morale (< 60)
  const sLowMorale = createInitialState();
  sLowMorale.grain = 700;
  sLowMorale.workpoints = 200;
  assert.equal(upgradeBuilding(sLowMorale, 'D1').ok, true);
  sLowMorale.morale = 55;
  sLowMorale.dayInTerm = 15;
  assert.equal(getPopulationSummary(sLowMorale).migrationReady, false);
  assert.match(getPopulationSummary(sLowMorale).migrationReason, /士气需/);
  tickDay(sLowMorale, () => 0.01);
  assert.equal(sLowMorale.villagers.length, 10);

  // 4. Triggers cleanly when vacant > 0, grain & morale sufficient, and rng < migrationChance
  const sMig = createInitialState();
  sMig.grain = 800;
  sMig.workpoints = 200;
  assert.equal(upgradeBuilding(sMig, 'D1').ok, true);
  sMig.morale = 90; // 0.35 + 0.20 + 0.15 + 0.15 = 0.85
  const sum = getPopulationSummary(sMig);
  assert.equal(sum.migrationReady, true);
  assert.equal(sum.migrationChance, 0.85);
  assert.match(sum.migrationReason, /85%/);

  // rng above chance -> no migration
  sMig.dayInTerm = 15;
  tickDay(sMig, () => 0.95);
  assert.equal(sMig.villagers.length, 10);

  // rng below chance -> newcomer migrates in!
  sMig.dayInTerm = 15;
  tickDay(sMig, () => 0.2);
  assert.equal(sMig.villagers.length, 11);
  assert.ok(sMig.recentFeedback.some((f) => f.type === 'recruit' && f.text === '+1 新户迁入'));
  assert.match(sMig.chronicle[0].title, /新户迁入/);
});

test('per-capita grain consumption scales with villager count in getGrainForecast and tickDay', () => {
  const s = createInitialState();
  s.grain = 1000;
  s.villagers.forEach((v) => { v.assignedTileId = null; });

  // 10 villagers -> 90/term = 6/day
  assert.equal(getGrainForecast(s).burnPerTerm, 90);

  // Add 2 villagers -> 12 villagers -> 12 * 9 = 108/term = 7.2/day
  s.villagers.push(createRecruitVillager(s, fixedRng));
  s.villagers.push(createRecruitVillager(s, fixedRng));
  assert.equal(s.villagers.length, 12);
  assert.equal(getGrainForecast(s).burnPerTerm, 108);

  const before = s.grain;
  tickDay(s, fixedRng);
  assert.ok(Math.abs((before - s.grain) - (108 / 15)) < 1e-6, '12 villagers burn 108/15 = 7.2 grain/day');

  // With active labor contest (1.15x) -> Math.round(108 * 1.15) = 124
  s.contest.active = true;
  assert.equal(getGrainForecast(s).burnPerTerm, Math.round(12 * POP_GRAIN_PER_TERM * 1.15));
});

test('demolishBuilding blocks demolishing a dorm when it would drop popCap below villagers.length, and allows when spare beds exist', () => {
  const s = createInitialState();
  s.grain = 600;
  s.workpoints = 300;

  // At 10/10, demolishing D1 or D2 would drop popCap to 6 < 10 -> blocked
  const blockD1 = demolishBuilding(s, 'D1');
  assert.equal(blockD1.ok, false);
  assert.match(blockD1.msg, /仍有社员居住/);
  assert.equal(getPopulationCap(s), 10);

  // Place a 3rd dorm -> popCap 14 (4 spare beds)
  const spot = findNearestValidSpot(s, 'dorm', -20, -2, 0);
  const d3 = placeBuilding(s, 'dorm', spot.gx, spot.gz, 0);
  assert.equal(d3.ok, true);
  assert.equal(getPopulationCap(s), 14);

  // Recruit 1 villager -> 11/14 -> demolishing any Lv.1 dorm drops cap to 10 < 11 -> blocked!
  assert.equal(recruitVillager(s, d3.tile.id, fixedRng).ok, true);
  assert.equal(s.villagers.length, 11);
  assert.equal(demolishBuilding(s, d3.tile.id).ok, false);

  // Upgrade D2 to Lv.2 (+3 beds -> 11/17) -> demolishing Lv.1 d3 leaves 13 >= 11 -> allowed!
  assert.equal(upgradeBuilding(s, 'D2').ok, true);
  assert.equal(getPopulationCap(s), 17);
  const delOk = demolishBuilding(s, d3.tile.id);
  assert.equal(delOk.ok, true);
  assert.equal(delOk.refundGrain, 20);
  assert.equal(delOk.refundWp, 15);
  assert.equal(getPopulationCap(s), 13);
});

function assertValidAppearance(app, label = 'appearance') {
  assert.ok(app && typeof app === 'object', `${label} must be an object`);
  for (const [key, allowed] of Object.entries(APPEARANCE_ENUMS)) {
    assert.ok(allowed.includes(app[key]), `${label}.${key} (${app[key]}) must be in APPEARANCE_ENUMS.${key}`);
  }
  assert.ok(app.bodyScale && typeof app.bodyScale === 'object', `${label}.bodyScale must exist`);
  assert.ok(
    typeof app.bodyScale.h === 'number' && app.bodyScale.h >= 0.88 && app.bodyScale.h <= 1.08,
    `${label}.bodyScale.h (${app.bodyScale.h}) must be within [0.88, 1.08]`
  );
  assert.ok(
    typeof app.bodyScale.w === 'number' && app.bodyScale.w >= 0.88 && app.bodyScale.w <= 1.10,
    `${label}.bodyScale.w (${app.bodyScale.w}) must be within [0.88, 1.10]`
  );
}

test('villagerRoster defines 120 strictly unique named characters with valid appearance DNA, roles, tiers, bios, and tool labels', () => {
  assert.ok(VILLAGER_ROSTER.length >= 100);
  assert.equal(VILLAGER_ROSTER.length, 120);

  const validTiers = new Set(['strong', 'half', 'tech', 'elder']);
  const validGenders = new Set(['m', 'f']);
  const validAges = new Set(['youth', 'adult', 'elder']);
  const ids = new Set();
  const names = new Set();
  const visualCombos = new Set();

  for (const toolKey of APPEARANCE_ENUMS.tool) {
    assert.ok(typeof TOOL_LABELS[toolKey] === 'string' && TOOL_LABELS[toolKey].length > 0);
  }

  VILLAGER_ROSTER.forEach((ch, idx) => {
    const expectedId = `char_${String(idx + 1).padStart(3, '0')}`;
    assert.equal(ch.rosterId, expectedId);
    assert.equal(ids.has(ch.rosterId), false, `duplicate rosterId ${ch.rosterId}`);
    assert.equal(names.has(ch.name), false, `duplicate name ${ch.name}`);
    ids.add(ch.rosterId);
    names.add(ch.name);

    assert.ok(validGenders.has(ch.gender), `${ch.rosterId} gender valid`);
    assert.ok(validAges.has(ch.ageGroup), `${ch.rosterId} ageGroup valid`);
    assert.ok(typeof ch.role === 'string' && ch.role.trim().length > 0, `${ch.rosterId} role non-empty`);
    assert.ok(validTiers.has(ch.tier), `${ch.rosterId} tier valid`);
    assert.ok(
      typeof ch.efficiency === 'number' && ch.efficiency >= 0.75 && ch.efficiency <= 1.15,
      `${ch.rosterId} efficiency (${ch.efficiency}) in [0.75, 1.15]`
    );
    assert.ok(typeof ch.bio === 'string' && ch.bio.trim().length > 0, `${ch.rosterId} bio non-empty`);
    assertValidAppearance(ch.appearance, `${ch.rosterId} (${ch.name})`);

    const combo = [
      ch.gender,
      ch.appearance.hairStyle,
      ch.appearance.hat,
      ch.appearance.outfitStyle,
      ch.appearance.outfitColor,
      ch.appearance.accessory,
      ch.appearance.tool
    ].join('|');
    visualCombos.add(combo);

    assert.equal(getRosterById(ch.rosterId), ch);
    assert.equal(getRosterByName(ch.name), ch);
  });

  assert.equal(ids.size, 120);
  assert.equal(names.size, 120);
  assert.equal(visualCombos.size, 120, 'all 120 characters have distinct visual signatures');
});

test('starter villagers v1..v10 preserve iconic identity and carry rosterId, gender, ageGroup, bio, and cloned appearance DNA', () => {
  const s = createInitialState();
  const expectedStarterNames = [
    '陈大柱', '李建军', '张卫东', '王解放', '赵红梅',
    '孙桂兰', '刘小栓', '钱秀芬', '林秀兰', '周老栓'
  ];
  assert.deepEqual(s.villagers.map((v) => v.name), expectedStarterNames);
  assert.deepEqual(s.villagers.map((v) => v.id), ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10']);
  assert.equal(s.villagers[0].assignedTileId, 'B1');
  assert.equal(s.villagers[1].assignedTileId, 'B1');
  assert.equal(s.villagers[4].assignedTileId, 'B2');

  s.villagers.forEach((v, idx) => {
    const rosterEntry = VILLAGER_ROSTER[idx];
    assert.equal(v.rosterId, rosterEntry.rosterId);
    assert.equal(v.role, rosterEntry.role);
    assert.equal(v.tier, rosterEntry.tier);
    assert.equal(v.efficiency, rosterEntry.efficiency);
    assert.equal(v.gender, rosterEntry.gender);
    assert.equal(v.ageGroup, rosterEntry.ageGroup);
    assert.ok(typeof v.bio === 'string' && v.bio.length > 0);
    assertValidAppearance(v.appearance, v.id);
    assert.notEqual(v.appearance, rosterEntry.appearance, 'starter appearance must be safely cloned');
  });
});

test('recruiting 35 villagers in a row yields 35 distinct named roster characters with full appearance DNA, and overflow past 120 stays valid', () => {
  const s = createInitialState();
  const rosterNames = new Set(VILLAGER_ROSTER.map((c) => c.name));
  const seenNames = new Set(s.villagers.map((v) => v.name));
  const recruitedNames = [];

  for (let i = 0; i < 35; i++) {
    const v = createRecruitVillager(s, () => ((i * 37) % 100) / 100);
    s.villagers.push(v);
    assert.ok(rosterNames.has(v.name), `recruited ${v.name} must come from VILLAGER_ROSTER`);
    assert.equal(seenNames.has(v.name), false, `recruited ${v.name} must not duplicate existing villagers`);
    seenNames.add(v.name);
    recruitedNames.push(v.name);

    assert.ok(getRosterById(v.rosterId), `recruited ${v.id} must carry valid rosterId`);
    assert.ok(typeof v.bio === 'string' && v.bio.length > 0);
    assert.ok(v.gender === 'm' || v.gender === 'f');
    assertValidAppearance(v.appearance, v.id);
  }

  assert.equal(recruitedNames.length, 35);
  assert.equal(new Set(recruitedNames).size, 35);
  assert.equal(s.villagers.length, 45);

  // Exhaust remaining 75 unique roster slots, then verify 121st recruit gets unique numbered suffix + valid appearance
  for (let i = 0; i < 75; i++) {
    s.villagers.push(createRecruitVillager(s, fixedRng));
  }
  assert.equal(s.villagers.length, 120);
  assert.equal(new Set(s.villagers.map((v) => v.name)).size, 120);

  const overflow = createRecruitVillager(s, fixedRng);
  assert.match(overflow.name, /\d+$/);
  assert.equal(s.villagers.some((v) => v.name === overflow.name), false);
  assertValidAppearance(overflow.appearance, 'overflow');
});

test('resolveVillagerAppearance handles named legacy saves, unknown villagers, and partial overrides cleanly', () => {
  const legacyDazhu = resolveVillagerAppearance({ id: 'old1', name: '陈大柱' });
  assertValidAppearance(legacyDazhu, 'legacyDazhu');
  assert.deepEqual(legacyDazhu, getRosterByName('陈大柱').appearance);
  assert.notEqual(legacyDazhu, getRosterByName('陈大柱').appearance);

  const legacyUnknownA = resolveVillagerAppearance({ id: 'legacy99', name: '无名氏' });
  const legacyUnknownB = resolveVillagerAppearance({ id: 'legacy99', name: '无名氏' });
  assertValidAppearance(legacyUnknownA, 'legacyUnknownA');
  assert.deepEqual(legacyUnknownA, legacyUnknownB, 'fallback hash must be deterministic');

  const partial = resolveVillagerAppearance({
    id: 'old2',
    name: '林秀兰',
    appearance: { hat: 'straw_brim', skin: 'invalid_skin', bodyScale: { h: 9.9, w: 0.95 } }
  });
  assertValidAppearance(partial, 'partial');
  assert.equal(partial.hat, 'straw_brim');
  assert.equal(partial.skin, getRosterByName('林秀兰').appearance.skin);
  assert.equal(partial.bodyScale.h, 1.08);
  assert.equal(partial.bodyScale.w, 0.95);
});


