import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import {
  FarmWorld3D,
  FAR_PANORAMA_DIST,
  loadInteriorScenesModule,
  detectMobilePowerDevice,
  resolveInitialQualityMode,
  computeTargetFps
} from '../src/world3d/Engine3D.js';
import { createMaterialLibrary } from '../src/world3d/TextureFactory.js';
import {
  buildHQ,
  buildGranary,
  buildLivestock,
  buildTechHouse,
  buildDorm,
  buildCanteen
} from '../src/world3d/buildings/villageBuildings.js';
import {
  buildWell,
  buildThreshing,
  buildMill,
  buildOilPress,
  buildBambooShop,
  buildCanalSluice,
  buildOutpost
} from '../src/world3d/buildings/workshopBuildings.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function createRenderHost({ dist = 36, mode = 'outdoor' } = {}) {
  const host = Object.create(FarmWorld3D.prototype);
  host.mode = mode;
  host._pointerCount = 0;
  host._placement = null;
  host._lastState = null;
  host._frameCount = 0;
  host._smokeSkippedDt = 0;
  host._weatherSkippedDt = 0;
  host._smokeTimer = 0;
  host._smokeChimneyIdx = 0;
  host._smokeCursor = 0;
  host._lightTarget = null;
  host._burstDirty = false;
  host._burstSlots = [];
  host.tapRipples = [];
  host.keys = new Set();
  host.vel = { tx: 0, tz: 0, yaw: 0 };
  host._tmpVec = new THREE.Vector3();
  host._tmpVec2 = new THREE.Vector3();
  host._tmpDummy = new THREE.Object3D();
  host._villagerWorldPos = new THREE.Vector3();
  host._lastShadowCenter = { x: 0, z: 0 };
  host.sunLight = null;

  host.outdoorScene = new THREE.Scene();
  host.interiorScene = null;
  host._interiorActionGroups = new Map();
  host._interiorActionList = [];
  host.mats = {
    windUniform: { value: 0 },
    textures: { waterBump: { offset: { x: 0, y: 0 } } }
  };

  host.canvas = { clientWidth: 1280, clientHeight: 720 };
  host.camera = new THREE.PerspectiveCamera(40, 1280 / 720, 0.4, 650);
  host.camera.position.set(0, 14, 24);
  host.camera.lookAt(0, 0, 0);
  host.camera.updateMatrixWorld(true);
  host.camera.updateProjectionMatrix();

  host.outdoorCam = {
    yaw: 0.42, targetYaw: 0.42,
    pitch: 0.62, targetPitch: 0.62,
    dist, targetDist: dist,
    tx: 0, ty: 0, tz: 0,
    targetTx: 0, targetTy: 0, targetTz: 0
  };
  host.interiorCam = {
    yaw: 0.68, targetYaw: 0.68,
    pitch: 0.56, targetPitch: 0.56,
    dist: 15.5, targetDist: 15.5,
    tx: 0, ty: 1.4, tz: 0
  };

  host.selectionRing = { visible: false, scale: new THREE.Vector3(1, 1, 1), userData: { baseR: 5 } };
  host.villagerSelectionRing = { visible: false, position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1) };
  host.buildOverlayRoot = { visible: false };
  host.weatherPoints = { visible: false };
  host.smokePuffs = [];
  host.canalDucks = [];
  host.canalCurve = null;
  host.animRefs = {
    flags: [],
    villagers: [],
    drones: [],
    cropMeshes: [],
    animals: [],
    chimneys: [],
    readyIcons: []
  };

  host.villagerUpdateCalls = 0;
  host.villagerAnimator = {
    update() {
      host.villagerUpdateCalls += 1;
    }
  };

  host.renderCalls = 0;
  host.renderer = {
    info: {
      render: { calls: 24, triangles: 12340 },
      memory: { geometries: 18, textures: 9 }
    },
    shadowMap: { autoUpdate: false, needsUpdate: false },
    render() {
      host.renderCalls += 1;
    }
  };

  return host;
}

test('canalDucks animation reuses module-level scratch Vector3 targets in getPointAt/getTangentAt with zero allocation', () => {
  const host = createRenderHost({ dist: 36 });
  const baseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-40, 0.2, -10),
    new THREE.Vector3(-10, 0.2, 6),
    new THREE.Vector3(20, 0.2, -4),
    new THREE.Vector3(50, 0.2, 12)
  ]);

  const ptTargets = [];
  const tanTargets = [];
  host.canalCurve = {
    getPointAt(u, target) {
      ptTargets.push(target);
      return baseCurve.getPointAt(u, target);
    },
    getTangentAt(u, target) {
      tanTargets.push(target);
      return baseCurve.getTangentAt(u, target);
    }
  };

  const duckA = new THREE.Group();
  duckA.userData = { u: 0.15, speed: 0.02, lateral: 0.4, phase: 0.5 };
  const duckB = new THREE.Group();
  duckB.userData = { u: 0.55, speed: 0.015, lateral: -0.35, phase: 1.8 };
  host.canalDucks = [duckA, duckB];

  for (let f = 1; f <= 5; f++) {
    host.renderFrame(f * 0.5, 0.016);
  }

  assert.equal(ptTargets.length, 10, 'Expected 2 ducks × 5 frames = 10 getPointAt calls');
  assert.equal(tanTargets.length, 10, 'Expected 2 ducks × 5 frames = 10 getTangentAt calls');

  assert.ok(ptTargets[0] instanceof THREE.Vector3, 'getPointAt must receive a THREE.Vector3 target');
  assert.ok(tanTargets[0] instanceof THREE.Vector3, 'getTangentAt must receive a THREE.Vector3 target');
  assert.notEqual(ptTargets[0], tanTargets[0], 'Point and tangent scratch vectors must be distinct');

  for (let i = 1; i < ptTargets.length; i++) {
    assert.equal(ptTargets[i], ptTargets[0], 'All getPointAt calls must reuse the same scratch Vector3');
    assert.equal(tanTargets[i], tanTargets[0], 'All getTangentAt calls must reuse the same scratch Vector3');
  }

  assert.ok(Number.isFinite(duckA.position.x) && Number.isFinite(duckA.position.y) && Number.isFinite(duckA.position.z));
  assert.ok(Number.isFinite(duckB.rotation.y) && Number.isFinite(duckB.rotation.z));
});

test('projectToScreen reuses output object without mutating input Vector3 and supports custom out buffer', () => {
  const host = createRenderHost({ dist: 36 });
  const inputA = new THREE.Vector3(0, 0, 0);
  const inputB = new THREE.Vector3(2, 1, -1);

  const scrA = host.projectToScreen(inputA);
  assert.ok(scrA, 'Origin should project inside view frustum');
  assert.equal(inputA.x, 0);
  assert.equal(inputA.y, 0);
  assert.equal(inputA.z, 0);
  const firstX = scrA.x;
  const firstY = scrA.y;

  const scrB = host.projectToScreen(inputB);
  assert.ok(scrB);
  assert.equal(scrB, scrA, 'Consecutive projectToScreen calls without out should reuse scratch result object');
  assert.ok(scrB.x !== firstX || scrB.y !== firstY, 'Projected screen coordinates should update for distinct points');
  assert.equal(inputB.x, 2);
  assert.equal(inputB.y, 1);
  assert.equal(inputB.z, -1);

  const customOut = { x: -1, y: -1 };
  const scrCustom = host.projectToScreen(inputA, customOut);
  assert.equal(scrCustom, customOut, 'Custom out buffer should be populated and returned');
  assert.ok(Math.abs(customOut.x - firstX) < 1e-6);
  assert.ok(Math.abs(customOut.y - firstY) < 1e-6);

  // Point far behind camera returns null
  const behindCam = new THREE.Vector3(0, 60, 120);
  assert.equal(host.projectToScreen(behindCam), null);
});

test('far-panorama LOD (cameraDist > 85) throttles micro-decor animations to every other frame while keeping gameplay updates smooth', () => {
  assert.equal(FAR_PANORAMA_DIST, 85);

  const setupAnimatedHost = (dist) => {
    const host = createRenderHost({ dist });
    const flag = new THREE.Group();
    const animal = new THREE.Group();
    animal.position.set(4, 0, 4);
    const drone = new THREE.Group();
    const readyIcon = new THREE.Group();
    readyIcon.position.set(0, 2, 0);
    readyIcon.scale.set(1, 1, 1);

    host.animRefs.flags.push(flag);
    host.animRefs.animals.push(animal);
    host.animRefs.drones.push(drone);
    host.animRefs.readyIcons.push(readyIcon);

    const duck = new THREE.Group();
    duck.userData = { u: 0.2, speed: 0.02, lateral: 0, phase: 0 };
    host.canalDucks = [duck];

    let duckSamples = 0;
    const baseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-20, 0.2, 0),
      new THREE.Vector3(0, 0.2, 5),
      new THREE.Vector3(20, 0.2, 0)
    ]);
    host.canalCurve = {
      getPointAt(u, target) {
        duckSamples += 1;
        return baseCurve.getPointAt(u, target);
      },
      getTangentAt(u, target) {
        return baseCurve.getTangentAt(u, target);
      }
    };

    const smokeDts = [];
    const weatherDts = [];
    host._updateChimneySmoke = (_t, dt) => smokeDts.push(dt);
    host._updateWeatherPoints = (_t, dt) => weatherDts.push(dt);

    return {
      host,
      flag,
      animal,
      drone,
      readyIcon,
      getDuckSamples: () => duckSamples,
      smokeDts,
      weatherDts
    };
  };

  // 1) Near camera (dist = 40 <= 85): micro-decor updates every frame
  const near = setupAnimatedHost(40);
  for (let f = 1; f <= 6; f++) {
    near.host.renderFrame(f * 0.2, 0.016);
  }
  assert.equal(near.getDuckSamples(), 6, 'Near camera should animate canalDucks every frame');
  assert.equal(near.smokeDts.length, 6, 'Near camera should update chimney smoke every frame');
  assert.equal(near.weatherDts.length, 6, 'Near camera should update weather every frame');
  assert.equal(near.host.villagerUpdateCalls, 6);
  assert.equal(near.host.renderCalls, 6);

  // 2) Far panorama (dist = 110 > 85): micro-decor updates every other frame with accumulated dt
  const far = setupAnimatedHost(110);
  let animalMoves = 0;
  let flagMoves = 0;
  let readyIconMoves = 0;
  let droneMoves = 0;

  let prevAnimalY = far.animal.position.y;
  let prevAnimalRotY = far.animal.rotation.y;
  let prevFlagRotY = far.flag.rotation.y;
  let prevIconY = far.readyIcon.position.y;
  let prevDroneRotY = far.drone.rotation.y;

  for (let f = 1; f <= 6; f++) {
    far.host.renderFrame(f * 0.31, 0.016);
    if (far.animal.position.y !== prevAnimalY || far.animal.rotation.y !== prevAnimalRotY) {
      animalMoves += 1;
      prevAnimalY = far.animal.position.y;
      prevAnimalRotY = far.animal.rotation.y;
    }
    if (far.flag.rotation.y !== prevFlagRotY) {
      flagMoves += 1;
      prevFlagRotY = far.flag.rotation.y;
    }
    if (far.readyIcon.position.y !== prevIconY) {
      readyIconMoves += 1;
      prevIconY = far.readyIcon.position.y;
    }
    if (far.drone.rotation.y !== prevDroneRotY) {
      droneMoves += 1;
      prevDroneRotY = far.drone.rotation.y;
    }
  }

  assert.equal(far.getDuckSamples(), 3, 'Far panorama should halve canalDuck updates (3/6 frames)');
  assert.equal(animalMoves, 3, 'Far panorama should halve animal micro-sway updates (3/6 frames)');
  assert.equal(flagMoves, 3, 'Far panorama should halve flag micro-sway updates (3/6 frames)');
  assert.equal(far.smokeDts.length, 3, 'Far panorama should halve chimney smoke updates (3/6 frames)');
  assert.equal(far.weatherDts.length, 3, 'Far panorama should halve weather particle updates (3/6 frames)');

  // Accumulated dt preserves real-time speed on throttled frames
  for (const dt of far.smokeDts) {
    assert.ok(Math.abs(dt - 0.032) < 1e-6, `Expected accumulated smoke dt=0.032, got ${dt}`);
  }
  for (const dt of far.weatherDts) {
    assert.ok(Math.abs(dt - 0.032) < 1e-6, `Expected accumulated weather dt=0.032, got ${dt}`);
  }

  // Gameplay-relevant elements continue every frame
  assert.equal(readyIconMoves, 6, 'Harvest-ready icons must remain smooth every frame');
  assert.equal(droneMoves, 6, 'Drones must remain smooth every frame');
  assert.equal(far.host.villagerUpdateCalls, 6, 'VillagerAnimator (with own LOD) must still tick every frame');
  assert.equal(far.host.renderCalls, 6);
});

test('getRenderBudgetStats returns exact diagnostic schema and window.__farm3dStats is read-only when window exists', () => {
  const host = createRenderHost({ dist: 128.5 });
  host.animRefs.villagers = [{ id: 'v1' }, { id: 'v2' }, { id: 'v3' }, { id: 'v4' }];
  host.renderer.info = {
    render: { calls: 63, triangles: 41280 },
    memory: { geometries: 47, textures: 15 }
  };
  host.renderer.shadowMap.autoUpdate = false;

  const outdoorStats = host.getRenderBudgetStats();
  assert.deepEqual(Object.keys(outdoorStats).sort(), [
    'calls',
    'cameraDist',
    'geometries',
    'shadowAutoUpdate',
    'textures',
    'triangles',
    'villagerCount'
  ]);
  assert.deepEqual(outdoorStats, {
    calls: 63,
    triangles: 41280,
    geometries: 47,
    textures: 15,
    cameraDist: 128.5,
    villagerCount: 4,
    shadowAutoUpdate: false
  });

  // Interior mode reports interiorCam.dist
  host.mode = 'interior';
  host.interiorScene = new THREE.Scene();
  host.interiorCam.dist = 16.25;
  const interiorStats = host.getRenderBudgetStats();
  assert.equal(interiorStats.cameraDist, 16.25);

  // Safe fallback when renderer.info is absent
  const bareHost = Object.create(FarmWorld3D.prototype);
  assert.deepEqual(bareHost.getRenderBudgetStats(), {
    calls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    cameraDist: 0,
    villagerCount: 0,
    shadowAutoUpdate: false
  });

  // Node environment (no window) stays safe
  const prevWindow = globalThis.window;
  try {
    delete globalThis.window;
    assert.doesNotThrow(() => host._registerRenderBudgetHook());

    // Browser environment exposes read-only function window.__farm3dStats
    const mockWin = {};
    globalThis.window = mockWin;
    host.mode = 'outdoor';
    host.interiorScene = null;
    host._registerRenderBudgetHook();

    assert.equal(typeof mockWin.__farm3dStats, 'function');
    const desc = Object.getOwnPropertyDescriptor(mockWin, '__farm3dStats');
    assert.equal(desc.writable, false, 'window.__farm3dStats must be read-only (writable: false)');
    assert.deepEqual(mockWin.__farm3dStats(), outdoorStats);

    assert.throws(() => {
      mockWin.__farm3dStats = () => ({ hacked: true });
    }, TypeError, 'Assigning to read-only window.__farm3dStats must fail in strict mode');
  } finally {
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
  }
});

test('Engine3D.js and world3d modules honor all immutable performance and visual guardrails', async () => {
  const engineCode = readRepoFile('src/world3d/Engine3D.js');

  // 1) shadowMap.autoUpdate = false and never flipped to true
  assert.match(engineCode, /shadowMap\.autoUpdate\s*=\s*false/);
  assert.doesNotMatch(engineCode, /shadowMap\.autoUpdate\s*=\s*true/);

  // 2) Zero transmission anywhere in src/world3d/*.js
  const world3dDir = path.join(REPO_ROOT, 'src', 'world3d');
  for (const fname of fs.readdirSync(world3dDir)) {
    if (!fname.endsWith('.js')) continue;
    const src = fs.readFileSync(path.join(world3dDir, fname), 'utf8');
    assert.doesNotMatch(src, /transmission\s*:/, `${fname} must not use forbidden transmission property`);
  }

  // 3) sharedVillager* dispose guards preserved
  assert.match(engineCode, /sharedVillagerGeo/);
  assert.match(engineCode, /sharedVillagerMat/);
  assert.match(engineCode, /sharedVillagerTex/);

  // 4) InteriorScenes async lazy-load preserved (no top-level static import)
  assert.doesNotMatch(engineCode, /^\s*import\s+[\s\S]*?from\s+['"]\.\/InteriorScenes\.js['"]/m);
  assert.match(engineCode, /import\(['"]\.\/InteriorScenes\.js['"]\)/);
  assert.match(engineCode, /interiorLoadSeq/);
  const mod = await loadInteriorScenesModule();
  assert.equal(typeof mod.createInteriorScene, 'function');

  // 5) 3D villager picking & hover preserved
  assert.match(engineCode, /findVillagerRootFromObject/);
  assert.match(engineCode, /_pickVillagerHit/);
  assert.match(engineCode, /VILLAGER_HOVER_THROTTLE_MS/);

  // 6) Zero-allocation canalDucks curve sampling & scratch projectToScreen verified in source
  assert.match(engineCode, /canalCurve\.getPointAt\(\s*u\s*,\s*_duckPt\s*\)/);
  assert.match(engineCode, /canalCurve\.getTangentAt\(\s*u\s*,\s*_duckTan\s*\)/);
  assert.doesNotMatch(engineCode, /vec3\.clone\(\)\.project/);
});

test('all 13 village and workshop 3D buildings build cleanly across Lv1-Lv3 using shared geometries with zero transmission and safe disposeGroup', () => {
  const mats = createMaterialLibrary();
  const fp = { worldX: 8, worldZ: -6, rotY: 0.5, baseY: 1.0 };
  const state = {
    redFlags: 2,
    contest: { active: true },
    grain: 900,
    techs: { diesel_well: true, tractor: true }
  };

  const mkAnim = () => ({ chimneys: [], flags: [], animals: [], drones: [] });
  const cases = [];

  for (const lvl of [1, 2, 3]) {
    let anim = mkAnim();
    cases.push({ name: `hq_lv${lvl}`, group: buildHQ(mats, lvl, state, anim, fp), anim, minChimneys: lvl <= 2 ? 1 : 0, minFlags: 1 });

    anim = mkAnim();
    cases.push({ name: `granary_lv${lvl}`, group: buildGranary(mats, lvl, state, fp), anim });

    anim = mkAnim();
    cases.push({ name: `livestock_lv${lvl}`, group: buildLivestock(mats, lvl, anim, fp), anim, minAnimals: 3 });

    anim = mkAnim();
    cases.push({ name: `research_lv${lvl}`, group: buildTechHouse(mats, lvl, anim, fp), anim, minDrones: lvl === 3 ? 1 : 0 });

    anim = mkAnim();
    cases.push({ name: `dorm_lv${lvl}`, group: buildDorm(mats, lvl, anim, fp), anim, minChimneys: 1 });
  }

  let anim = mkAnim();
  cases.push({ name: 'canteen', group: buildCanteen(mats, anim, fp), anim, minChimneys: 2 });
  cases.push({ name: 'well', group: buildWell(mats, fp), anim: mkAnim() });
  cases.push({ name: 'threshing', group: buildThreshing(mats, fp), anim: mkAnim() });
  cases.push({ name: 'mill', group: buildMill(mats, mkAnim(), fp), anim: mkAnim() });

  anim = mkAnim();
  cases.push({ name: 'oil_press', group: buildOilPress(mats, anim, fp), anim, minChimneys: 1 });
  cases.push({ name: 'bamboo_shop', group: buildBambooShop(mats, fp), anim: mkAnim() });
  cases.push({ name: 'canal_sluice', group: buildCanalSluice(mats, fp), anim: mkAnim() });
  cases.push({ name: 'outpost', group: buildOutpost(mats, state, fp), anim: mkAnim() });

  const uniqueGeos = new Set();
  let totalMeshes = 0;

  for (const c of cases) {
    let meshCount = 0;
    c.group.traverse((obj) => {
      assert.equal(obj.isPointLight, undefined, `${c.name} must not contain PointLight`);
      if (!obj.isMesh) return;
      meshCount += 1;
      totalMeshes += 1;
      assert.ok(obj.geometry, `${c.name} mesh must have geometry`);
      assert.equal(obj.geometry.userData?.shared, true, `${c.name} geometry must be marked shared`);
      uniqueGeos.add(obj.geometry);

      const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mList) {
        assert.ok(m, `${c.name} mesh must have material`);
        assert.notEqual(m.type, 'MeshPhysicalMaterial', `${c.name} must not use MeshPhysicalMaterial`);
        assert.ok(!('transmission' in m) || !m.transmission, `${c.name} must not enable transmission`);
      }
    });

    assert.ok(meshCount > 0, `${c.name} must produce at least one mesh`);
    if (c.minChimneys) assert.ok(c.anim.chimneys.length >= c.minChimneys, `${c.name} chimney count mismatch`);
    if (c.minFlags) assert.ok(c.anim.flags.length >= c.minFlags, `${c.name} flag count mismatch`);
    if (c.minAnimals) assert.ok(c.anim.animals.length >= c.minAnimals, `${c.name} animal count mismatch`);
    if (c.minDrones) assert.ok(c.anim.drones.length >= c.minDrones, `${c.name} drone count mismatch`);
  }

  // Shared geometry pool should dramatically reduce unique BufferGeometry allocations across all 13 buildings
  assert.ok(totalMeshes >= 700, `Expected >= 700 total meshes across 23 variants, got ${totalMeshes}`);
  assert.ok(uniqueGeos.size < totalMeshes * 0.15, `Expected high shared geometry reuse (<15% unique), got ${uniqueGeos.size}/${totalMeshes}`);

  // Engine3D.disposeGroup must never dispose shared pooled geometries or shared materials
  const host = createRenderHost();
  host.sharedMaterials = new Set(Object.values(mats).filter((v) => v && v.isMaterial));
  let sharedGeoDisposed = 0;
  const origDisposes = new Map();
  for (const geo of uniqueGeos) {
    origDisposes.set(geo, geo.dispose);
    geo.dispose = () => {
      sharedGeoDisposed += 1;
    };
  }
  try {
    for (const c of cases) {
      host.disposeGroup(c.group);
    }
    assert.equal(sharedGeoDisposed, 0, 'disposeGroup must never call .dispose() on shared pooled building geometries');
  } finally {
    for (const [geo, fn] of origDisposes) {
      geo.dispose = fn;
    }
  }

  // Static guardrail: building modules strictly forbid MeshPhysicalMaterial and transmission
  for (const rel of [
    'src/world3d/buildings/buildingHelpers.js',
    'src/world3d/buildings/villageBuildings.js',
    'src/world3d/buildings/workshopBuildings.js'
  ]) {
    const src = readRepoFile(rel);
    assert.doesNotMatch(src, /MeshPhysicalMaterial/, `${rel} must not use MeshPhysicalMaterial`);
    assert.doesNotMatch(src, /transmission\s*:/, `${rel} must not use transmission`);
  }
});

test('mobile cool & power-saving profile defaults to eco on mobile, throttles FPS adaptively, and disables backdrop blur in CSS', () => {
  const mobileWin = {
    innerWidth: 390,
    navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) MicroMessenger/8.0' },
    matchMedia: () => ({ matches: true })
  };
  const desktopWin = {
    innerWidth: 1280,
    navigator: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/128.0' },
    matchMedia: () => ({ matches: false })
  };

  assert.equal(detectMobilePowerDevice(mobileWin), true);
  assert.equal(detectMobilePowerDevice(desktopWin), false);
  assert.equal(resolveInitialQualityMode(null, mobileWin), 'eco');
  assert.equal(resolveInitialQualityMode(null, desktopWin), 'hd');
  assert.equal(resolveInitialQualityMode('hd', mobileWin), 'hd');
  assert.equal(resolveInitialQualityMode('eco', desktopWin), 'eco');

  // Adaptive FPS schedule
  assert.equal(computeTargetFps({ qualityMode: 'eco', hidden: true }), 0);
  assert.equal(computeTargetFps({ qualityMode: 'hd', hidden: true }), 0);
  assert.equal(computeTargetFps({ qualityMode: 'eco', drawerOrModalOpen: true }), 12);
  assert.equal(computeTargetFps({ qualityMode: 'hd', drawerOrModalOpen: true }), 24);
  assert.equal(computeTargetFps({ qualityMode: 'eco', paused: true, cameraMoving: false }), 15);
  assert.equal(computeTargetFps({ qualityMode: 'eco', paused: false, cameraMoving: false }), 30);
  assert.equal(computeTargetFps({ qualityMode: 'eco', paused: false, cameraMoving: true }), 45);
  assert.equal(computeTargetFps({ qualityMode: 'hd', paused: false, cameraMoving: false }), 60);

  // Eco-mode CSS disables expensive mobile WebGL backdrop-filter blur
  const hudCss = readRepoFile('src/styles/hud.css');
  assert.match(hudCss, /body\.eco-mode[\s\S]*backdrop-filter:\s*none\s*!important/);
});

