import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { BUILDING_CATALOG, BUILDABLE_IDS } from '../src/data/buildingCatalog.js';
import { ICON_NAMES } from '../src/ui/icons.js';
import { createInitialState } from '../src/data/initialState.js';
import {
  isBlueprintUnlocked,
  validatePlacement,
  findNearestValidSpot
} from '../src/engine/gridSystem.js';
import {
  placeBuilding,
  moveBuilding,
  demolishBuilding,
  quickAssignToTile,
  tickDay,
  resolveEventChoice
} from '../src/engine/simulation.js';
import { createMaterialLibrary } from '../src/world3d/TextureFactory.js';
import { buildGhostGroup, buildNodeGroup } from '../src/world3d/BuildingModels.js';
import {
  buildMarketStallMesh,
  buildBrickKilnMesh,
  buildTractorStationMesh
} from '../src/world3d/buildings/s2Buildings.js';
import { weatherAndFxMethods } from '../src/world3d/engine/weatherAndFx.js';

const fixedRng = () => 0.5;

function addUnlockedField(state, id, gx, gz) {
  const tile = {
    id,
    type: 'field',
    kind: 'field',
    name: `熟田${id}`,
    fog: 'unlocked',
    gx,
    gz,
    w: 4,
    d: 4,
    rotStep: 0,
    worldX: (gx + 2) * 2,
    worldZ: (gz + 2) * 2,
    rotY: 0,
    r: 4,
    maxWorkers: 3,
    level: 1,
    soilType: 'loam',
    fertility: 80,
    moisture: 65,
    irrigated: false,
    cropId: null,
    cropProgress: 0,
    sownIdeal: false,
    synergies: { granary: false, livestock: false, research: false, threshing: false }
  };
  state.tiles.push(tile);
  return tile;
}

function assertNoTransmissionOrPointLight(root, label) {
  let meshCount = 0;
  let emissiveCount = 0;
  root.traverse((obj) => {
    assert.equal(obj.isPointLight, undefined, `${label} must not contain PointLight`);
    if (obj.isMesh) {
      meshCount += 1;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        assert.ok(m, `${label} mesh must have material`);
        assert.notEqual(
          m.type,
          'MeshPhysicalMaterial',
          `${label} must not use MeshPhysicalMaterial`
        );
        assert.ok(
          !('transmission' in m) || !m.transmission,
          `${label} material must not enable transmission`
        );
        if (m.emissive && m.emissiveIntensity > 0) {
          emissiveCount += 1;
        }
      }
    }
  });
  return { meshCount, emissiveCount };
}

test('S2 era landmarks metadata in BUILDING_CATALOG and BUILDABLE_IDS (17 -> 20)', () => {
  assert.equal(BUILDABLE_IDS.length, 20);
  const s2Ids = ['market_stall', 'brick_kiln', 'tractor_station'];
  for (const id of s2Ids) {
    assert.ok(BUILDABLE_IDS.includes(id), `BUILDABLE_IDS should include ${id}`);
    const item = BUILDING_CATALOG[id];
    assert.ok(item, `BUILDING_CATALOG.${id} should exist`);
    assert.equal(item.id, id);
    assert.equal(item.kind, id);
    assert.equal(item.starterOnly, false);
    assert.equal(item.movable, true);
    assert.equal(item.demolishable, true);
    assert.equal(item.placementRule, 'flat');
    assert.ok(
      ICON_NAMES.includes(item.icon),
      `icon "${item.icon}" for ${id} must exist in src/ui/icons.js`
    );
  }

  // market_stall exact specs
  const market = BUILDING_CATALOG.market_stall;
  assert.equal(market.name, '自由集市摊位');
  assert.equal(market.category, 'village');
  assert.equal(market.w, 3);
  assert.equal(market.d, 3);
  assert.equal(market.maxCount, 4);
  assert.equal(market.buildMode, 'instant');
  assert.equal(market.costGrain, 60);
  assert.equal(market.costWorkpoints, 45);
  assert.equal(market.maxWorkers, 2);
  assert.deepEqual(market.unlock, { kind: 'fields', count: 3, label: '拥有3块熟田解锁集市摊位' });
  assert.deepEqual(market.aura, {
    radius: 14,
    kind: 'market',
    color: '#d46a2c',
    label: '14m内工坊与农田工分收益 +10%'
  });

  // brick_kiln exact specs
  const kiln = BUILDING_CATALOG.brick_kiln;
  assert.equal(kiln.name, '社办砖瓦窑');
  assert.equal(kiln.category, 'prod');
  assert.equal(kiln.w, 4);
  assert.equal(kiln.d, 3);
  assert.equal(kiln.maxCount, 3);
  assert.equal(kiln.buildMode, 'construct');
  assert.equal(kiln.costGrain, 75);
  assert.equal(kiln.costWorkpoints, 55);
  assert.equal(kiln.workRequired, 110);
  assert.equal(kiln.maxWorkers, 3);
  assert.deepEqual(kiln.unlock, { kind: 'fields', count: 4, label: '拥有4块熟田解锁砖瓦窑' });
  assert.deepEqual(kiln.aura, {
    radius: 16,
    kind: 'kiln',
    color: '#b44a2a',
    label: '16m内建筑施工提速 +18%'
  });

  // tractor_station exact specs
  const tractor = BUILDING_CATALOG.tractor_station;
  assert.equal(tractor.name, '拖拉机农机站');
  assert.equal(tractor.category, 'prod');
  assert.equal(tractor.w, 4);
  assert.equal(tractor.d, 4);
  assert.equal(tractor.maxCount, 2);
  assert.equal(tractor.buildMode, 'construct');
  assert.equal(tractor.costGrain, 95);
  assert.equal(tractor.costWorkpoints, 80);
  assert.equal(tractor.workRequired, 130);
  assert.equal(tractor.maxWorkers, 2);
  assert.deepEqual(tractor.unlock, { kind: 'fields', count: 4, label: '拥有4块熟田解锁农机站' });
  assert.deepEqual(tractor.aura, {
    radius: 18,
    kind: 'tractor',
    color: '#c43b2b',
    label: '18m内农田长势与产粮 +12%'
  });
});

test('S2 era landmarks support unlock gates, free placement, construction completion, move, and demolish', () => {
  const s = createInitialState();
  s.grain = 1200;
  s.workpoints = 600;

  // Initial state has 2 unlocked fields -> all 3 S2 landmarks start locked
  assert.equal(isBlueprintUnlocked(s, 'market_stall').unlocked, false);
  assert.equal(isBlueprintUnlocked(s, 'brick_kiln').unlocked, false);
  assert.equal(isBlueprintUnlocked(s, 'tractor_station').unlocked, false);

  // Unlock 3rd field -> market_stall unlocks; brick_kiln & tractor_station remain locked
  addUnlockedField(s, 'F3', -24, 2);
  assert.equal(isBlueprintUnlocked(s, 'market_stall').unlocked, true);
  assert.equal(isBlueprintUnlocked(s, 'brick_kiln').unlocked, false);
  assert.equal(isBlueprintUnlocked(s, 'tractor_station').unlocked, false);

  // Flat rule rejects hillside
  assert.equal(validatePlacement(s, 'market_stall', -10, -12, 0).ok, false);
  assert.equal(validatePlacement(s, 'brick_kiln', -10, -12, 0).ok, false);
  assert.equal(validatePlacement(s, 'tractor_station', -10, -12, 0).ok, false);

  // Place instant market_stall
  const mSpot = findNearestValidSpot(s, 'market_stall', -24, -4, 0);
  assert.equal(mSpot.ok, true);
  const grainBeforeM = s.grain;
  const wpBeforeM = s.workpoints;
  const mRes = placeBuilding(s, 'market_stall', mSpot.gx, mSpot.gz, 0);
  assert.equal(mRes.ok, true);
  assert.equal(mRes.tile.kind, 'market_stall');
  assert.equal(mRes.tile.fog, 'unlocked');
  assert.equal(s.grain, grainBeforeM - 60);
  assert.equal(s.workpoints, wpBeforeM - 45);

  // Unlock 4th field -> brick_kiln & tractor_station unlock
  addUnlockedField(s, 'F4', -30, 2);
  assert.equal(isBlueprintUnlocked(s, 'brick_kiln').unlocked, true);
  assert.equal(isBlueprintUnlocked(s, 'tractor_station').unlocked, true);

  // Place construct brick_kiln and finish via worker ticks
  const kSpot = findNearestValidSpot(s, 'brick_kiln', -34, -4, 0);
  assert.equal(kSpot.ok, true);
  const kRes = placeBuilding(s, 'brick_kiln', kSpot.gx, kSpot.gz, 0);
  assert.equal(kRes.ok, true);
  assert.equal(kRes.tile.kind, 'brick_kiln');
  assert.equal(kRes.tile.fog, 'preview');
  assert.equal(kRes.tile.projectRequired, 110);

  assert.equal(quickAssignToTile(s, kRes.tile.id).ok, true);
  assert.equal(quickAssignToTile(s, kRes.tile.id).ok, true);
  assert.equal(quickAssignToTile(s, kRes.tile.id).ok, true);
  for (let i = 0; i < 45 && kRes.tile.fog === 'preview'; i++) {
    if (s.activeModal) resolveEventChoice(s, s.activeModal.kind === 'event' ? 'B' : 'ok');
    tickDay(s, fixedRng);
  }
  assert.equal(kRes.tile.fog, 'unlocked', 'brick_kiln should complete construction cleanly');

  // Place construct tractor_station and finish via worker ticks
  const tSpot = findNearestValidSpot(s, 'tractor_station', -42, -4, 0);
  assert.equal(tSpot.ok, true);
  const tRes = placeBuilding(s, 'tractor_station', tSpot.gx, tSpot.gz, 0);
  assert.equal(tRes.ok, true);
  assert.equal(tRes.tile.kind, 'tractor_station');
  assert.equal(tRes.tile.fog, 'preview');
  assert.equal(tRes.tile.projectRequired, 130);

  assert.equal(quickAssignToTile(s, tRes.tile.id).ok, true);
  assert.equal(quickAssignToTile(s, tRes.tile.id).ok, true);
  for (let i = 0; i < 70 && tRes.tile.fog === 'preview'; i++) {
    if (s.activeModal) resolveEventChoice(s, s.activeModal.kind === 'event' ? 'B' : 'ok');
    tickDay(s, fixedRng);
  }
  assert.equal(tRes.tile.fog, 'unlocked', 'tractor_station should complete construction cleanly');

  // Move and demolish compatibility
  const mNewSpot = findNearestValidSpot(s, 'market_stall', -50, -4, 1);
  assert.equal(moveBuilding(s, mRes.tile.id, mNewSpot.gx, mNewSpot.gz, 1).ok, true);
  assert.equal(mRes.tile.rotStep, 1);

  const delM = demolishBuilding(s, mRes.tile.id);
  assert.equal(delM.ok, true);
  assert.equal(delM.refundGrain, 30);
  assert.equal(delM.refundWp, 23);

  const delK = demolishBuilding(s, kRes.tile.id);
  assert.equal(delK.ok, true);
  const delT = demolishBuilding(s, tRes.tile.id);
  assert.equal(delT.ok, true);
});

test('S2 era 3D building meshes and ghost groups build cleanly with zero transmission or PointLight', () => {
  const s = createInitialState();
  const mats = createMaterialLibrary();
  const fp = { worldX: -20, worldZ: 6, rotY: 0, baseY: 0 };

  // 1. Direct modular mesh builders
  const marketMesh = buildMarketStallMesh(mats, { chimneys: [] }, fp);
  assert.ok(marketMesh instanceof THREE.Group);
  const marketStats = assertNoTransmissionOrPointLight(marketMesh, 'buildMarketStallMesh');
  assert.ok(marketStats.meshCount >= 20, `market_stall should be richly detailed (${marketStats.meshCount})`);

  const kilnAnim = { chimneys: [] };
  const kilnMesh = buildBrickKilnMesh(mats, kilnAnim, fp);
  assert.ok(kilnMesh instanceof THREE.Group);
  const kilnStats = assertNoTransmissionOrPointLight(kilnMesh, 'buildBrickKilnMesh');
  assert.ok(kilnStats.meshCount >= 20, `brick_kiln should be richly detailed (${kilnStats.meshCount})`);
  assert.ok(kilnStats.emissiveCount >= 3, 'brick_kiln should have warm emissive kiln mouth glow');
  assert.equal(kilnAnim.chimneys.length, 1, 'brick_kiln should register its chimney smoke emitter');

  const tractorMesh = buildTractorStationMesh(mats, { chimneys: [] }, fp);
  assert.ok(tractorMesh instanceof THREE.Group);
  const tractorStats = assertNoTransmissionOrPointLight(tractorMesh, 'buildTractorStationMesh');
  assert.ok(tractorStats.meshCount >= 25, `tractor_station should be richly detailed (${tractorStats.meshCount})`);

  // 2. Dispatch through BuildingModels (buildGhostGroup + buildNodeGroup for both unlocked & preview)
  for (const kind of ['market_stall', 'brick_kiln', 'tractor_station']) {
    const cat = BUILDING_CATALOG[kind];
    const ghost = buildGhostGroup(cat, mats);
    assert.ok(ghost instanceof THREE.Group);
    assert.ok(ghost.children.length >= 4, `${kind} ghost should have multi-part silhouette`);
    assertNoTransmissionOrPointLight(ghost, `ghost:${kind}`);

    const tile = {
      id: `S2_${kind}`,
      type: kind,
      kind,
      name: cat.name,
      fog: 'unlocked',
      gx: -12,
      gz: 2,
      w: cat.w,
      d: cat.d,
      rotStep: 0,
      worldX: -20,
      worldZ: 6,
      rotY: 0,
      maxWorkers: cat.maxWorkers,
      level: 1
    };
    s.tiles.push(tile);

    const animRefs = { flags: [], villagers: [], chimneys: [], readyIcons: [] };
    const node = buildNodeGroup(tile, s, mats, false, animRefs);
    assert.ok(node instanceof THREE.Group);
    assert.equal(node.userData.tileId, tile.id);
    const stats = assertNoTransmissionOrPointLight(node, `node:${kind}`);
    assert.ok(stats.meshCount >= 20);
    if (kind === 'brick_kiln') {
      assert.equal(animRefs.chimneys.length, 1);
    }

    // Preview / construction site dispatch also works without error
    if (cat.buildMode === 'construct') {
      const previewNode = buildNodeGroup(
        { ...tile, fog: 'preview', projectRequired: cat.workRequired, projectProgress: 40 },
        s,
        mats,
        false,
        { flags: [], villagers: [], chimneys: [], readyIcons: [] }
      );
      assert.ok(previewNode instanceof THREE.Group);
      assertNoTransmissionOrPointLight(previewNode, `preview:${kind}`);
    }
  }
});

test('brick_kiln and market_stall safely register glowMeshes with pulseGlow metadata and zero PointLight/transmission', () => {
  const mats = createMaterialLibrary();
  const fp = { worldX: -14, worldZ: 8, rotY: 0.2, baseY: 0 };

  // Null animRefs must not throw
  assert.doesNotThrow(() => buildBrickKilnMesh(mats, null, fp));
  assert.doesNotThrow(() => buildMarketStallMesh(mats, null, fp));

  // Uninitialized glowMeshes array is lazily created on animRefs
  const kilnAnim = { chimneys: [] };
  const kilnMesh = buildBrickKilnMesh(mats, kilnAnim, fp);
  assertNoTransmissionOrPointLight(kilnMesh, 'brick_kiln:glow');
  assert.ok(Array.isArray(kilnAnim.glowMeshes), 'brick_kiln should initialize animRefs.glowMeshes');
  assert.ok(kilnAnim.glowMeshes.length >= 2, `brick_kiln should register ember & inner glow (${kilnAnim.glowMeshes.length})`);
  const hasKilnEmberSpec = kilnAnim.glowMeshes.some(
    (m) => m.userData?.pulseGlow?.base === 0.85 && m.userData?.pulseGlow?.amp === 0.35 && m.userData?.pulseGlow?.speed === 3.2
  );
  assert.ok(hasKilnEmberSpec, 'brick_kiln should register primary ember pulseGlow { base: 0.85, amp: 0.35, speed: 3.2 }');

  const marketAnim = {};
  const marketMesh = buildMarketStallMesh(mats, marketAnim, fp);
  assertNoTransmissionOrPointLight(marketMesh, 'market_stall:glow');
  assert.ok(Array.isArray(marketAnim.glowMeshes), 'market_stall should initialize animRefs.glowMeshes');
  assert.equal(marketAnim.glowMeshes.length, 2, 'market_stall should register two eaves-corner red lanterns');

  for (const m of [...kilnAnim.glowMeshes, ...marketAnim.glowMeshes]) {
    assert.equal(m.isMesh, true);
    assert.ok(m.material && m.material.type === 'MeshStandardMaterial');
    assert.ok(m.material.emissive, 'glow mesh material must define emissive');
    assert.ok(!('transmission' in m.material) || !m.material.transmission, 'glow mesh must have zero transmission');
    const cfg = m.userData.pulseGlow;
    assert.ok(cfg && Number.isFinite(cfg.base) && Number.isFinite(cfg.amp) && Number.isFinite(cfg.speed) && Number.isFinite(cfg.phase));
  }
});

test('warm glow breathing and opened canal water shimmer animate smoothly with zero NaN and zero object allocation', () => {
  const mats = createMaterialLibrary();
  const fp = { worldX: -12, worldZ: 4, rotY: 0, baseY: 0 };
  const animRefs = { chimneys: [] };
  buildBrickKilnMesh(mats, animRefs, fp);
  buildMarketStallMesh(mats, animRefs, { worldX: -22, worldZ: 6, rotY: 0, baseY: 0 });

  // Build isolated host binding weatherAndFxMethods directly
  const host = Object.create(weatherAndFxMethods);
  host.animRefs = animRefs;
  host.mats = mats;
  host.lastCanalState = true;
  host.weatherPoints = { visible: false };
  host.weatherMode = 'none';
  host._currentSeason = '春';
  host._isRainyWeather = false;
  host._isDroughtWeather = false;
  host.sunLight = { intensity: 2.02 };

  const emberMesh = animRefs.glowMeshes.find((m) => m.userData.pulseGlow.speed === 3.2);
  const lanternMesh = animRefs.glowMeshes.find((m) => m.userData.isEavesLantern);
  assert.ok(emberMesh && lanternMesh);

  const emberMatRef = emberMesh.material;
  const emberCfgRef = emberMesh.userData.pulseGlow;
  const lanternMatRef = lanternMesh.material;
  const waterMatRef = mats.water;

  const emberSamples = [];
  const lanternSamples = [];
  const waterRoughSamples = [];
  const waterOpacitySamples = [];

  for (let step = 0; step < 12; step++) {
    const t = step * 0.25;
    host._updateWeatherPoints(t, 0.016);
    assert.equal(emberMesh.material, emberMatRef, 'glow update must mutate material in-place without recreating it');
    assert.equal(emberMesh.userData.pulseGlow, emberCfgRef, 'glow update must not replace pulseGlow config');
    assert.equal(lanternMesh.material, lanternMatRef);
    assert.equal(host.mats.water, waterMatRef, 'water shimmer must mutate mats.water in-place');

    assert.ok(Number.isFinite(emberMatRef.emissiveIntensity) && emberMatRef.emissiveIntensity >= 0.05);
    assert.ok(Number.isFinite(lanternMatRef.emissiveIntensity) && lanternMatRef.emissiveIntensity >= 0.05);
    assert.ok(Number.isFinite(waterMatRef.roughness) && waterMatRef.roughness > 0 && waterMatRef.roughness < 1);
    assert.ok(Number.isFinite(waterMatRef.metalness) && waterMatRef.metalness >= 0 && waterMatRef.metalness <= 1);
    assert.ok(Number.isFinite(waterMatRef.opacity) && waterMatRef.opacity > 0.5 && waterMatRef.opacity <= 1);
    assert.ok(!('transmission' in waterMatRef) || !waterMatRef.transmission);

    emberSamples.push(emberMatRef.emissiveIntensity);
    lanternSamples.push(lanternMatRef.emissiveIntensity);
    waterRoughSamples.push(waterMatRef.roughness);
    waterOpacitySamples.push(waterMatRef.opacity);
  }

  // Smooth variation: range is non-zero and step-to-step deltas are bounded
  const emberRange = Math.max(...emberSamples) - Math.min(...emberSamples);
  const lanternRange = Math.max(...lanternSamples) - Math.min(...lanternSamples);
  const waterRange = Math.max(...waterRoughSamples) - Math.min(...waterRoughSamples);
  assert.ok(emberRange > 0.3, `ember glow should pulse visibly (range=${emberRange})`);
  assert.ok(lanternRange > 0.15, `lantern glow should breathe smoothly (range=${lanternRange})`);
  assert.ok(waterRange > 0.01, `canal water roughness should shimmer smoothly (range=${waterRange})`);
  for (let i = 1; i < emberSamples.length; i++) {
    assert.ok(Math.abs(emberSamples[i] - emberSamples[i - 1]) < 0.45, 'ember pulse transition must remain smooth');
  }

  // Non-finite timeSec must never produce NaN
  host._updateWeatherPoints(Number.NaN, 0.016);
  assert.ok(Number.isFinite(emberMatRef.emissiveIntensity));
  assert.ok(Number.isFinite(waterMatRef.roughness));

  // Winter / rainy / low-sunlight ambient boost brightens warm glow & shifts canal water to rain ripples
  const sampleT = 0.5;
  host._currentSeason = '春';
  host._isRainyWeather = false;
  host.weatherMode = 'none';
  host.sunLight.intensity = 2.02;
  host._updateAmbientMicroFx(sampleT);
  const springSunnyEmber = emberMatRef.emissiveIntensity;
  const sunnyRoughness = waterMatRef.roughness;
  const sunnyBumpScale = waterMatRef.bumpScale;

  host._currentSeason = '冬';
  host._isRainyWeather = true;
  host.weatherMode = 'rain';
  host.sunLight.intensity = 1.35;
  host._updateAmbientMicroFx(sampleT);
  const winterRainEmber = emberMatRef.emissiveIntensity;
  const rainyRoughness = waterMatRef.roughness;
  const rainyBumpScale = waterMatRef.bumpScale;

  assert.ok(
    winterRainEmber > springSunnyEmber * 1.2,
    `winter/rainy warm glow (${winterRainEmber}) should be brighter than spring sunny (${springSunnyEmber})`
  );
  assert.ok(
    rainyRoughness > sunnyRoughness && rainyBumpScale > sunnyBumpScale,
    `rainy canal water should soften specular & heighten ripples (rough ${sunnyRoughness}->${rainyRoughness}, bump ${sunnyBumpScale}->${rainyBumpScale})`
  );

  // When canal is closed (lastCanalState = false), mats.water is left untouched
  host.lastCanalState = false;
  waterMatRef.roughness = 0.14;
  waterMatRef.opacity = 0.84;
  host._updateCanalWaterShimmer(1.23);
  assert.equal(waterMatRef.roughness, 0.14);
  assert.equal(waterMatRef.opacity, 0.84);
});

