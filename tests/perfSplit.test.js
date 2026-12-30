import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import { FarmWorld3D, loadInteriorScenesModule } from '../src/world3d/Engine3D.js';
import {
  VILLAGER_ROSTER,
  APPEARANCE_ENUMS,
  getRosterById
} from '../src/data/villagerRoster.js';
import { icon, ICON_NAMES } from '../src/ui/icons.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createMockInteriorHost(loader) {
  const host = Object.create(FarmWorld3D.prototype);
  host.mode = 'outdoor';
  host.interiorTileId = null;
  host.interiorScene = null;
  host.interiorHotspots = [];
  host._interiorActionGroups = new Map();
  host._hoveredInteriorId = null;
  host.interiorLoadSeq = 0;
  host.interiorLoading = false;
  host.interiorHitRoot = new THREE.Group();
  host.hitMat = new THREE.MeshBasicMaterial({ visible: false });
  host.sharedMaterials = new Set([host.hitMat]);
  host.mats = {};
  host.hoverRing = { visible: true };
  host.canvas = { clientWidth: 1280, clientHeight: 720 };
  host.interiorCam = { yaw: 0, pitch: 0, dist: 15, targetYaw: 0, targetPitch: 0, targetDist: 15, tx: 0, ty: 1.4, tz: 0 };
  host.vel = { tx: 1, tz: 1, yaw: 1 };
  host.renderer = { shadowMap: { autoUpdate: false, needsUpdate: false } };
  host._placement = null;
  host._lastState = null;
  host._interiorScenesLoader = loader;
  return host;
}

function makeFakeInteriorBuilt(tag) {
  const scene = new THREE.Scene();
  scene.name = `interior-${tag}`;
  const prop = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  prop.userData.interiorAction = { id: `act-${tag}`, label: `交互-${tag}`, kind: 'indoor_bonus', tileId: tag };
  scene.add(prop);
  const hotspots = [
    {
      id: `act-${tag}`,
      label: `交互-${tag}`,
      kind: 'indoor_bonus',
      tileId: tag,
      pos: new THREE.Vector3(0, 1.5, 0)
    }
  ];
  return { scene, hotspots };
}

test('vite.config.js preserves relative base and defines Vite 8 codeSplitting groups for Three.js and game layers', () => {
  const cfg = readRepoFile('vite.config.js');
  assert.match(cfg, /base:\s*['"]\.\/['"]/);
  assert.match(cfg, /rolldownOptions/);
  assert.match(cfg, /codeSplitting/);
  assert.match(cfg, /vendor-three-core/);
  assert.match(cfg, /vendor-three['"]/);
  assert.match(cfg, /InteriorScenes/);
});

test('Engine3D.js dynamically lazy-loads InteriorScenes.js with generation guard and honors all visual/perf guardrails', () => {
  const engineCode = readRepoFile('src/world3d/Engine3D.js');
  const interiorCode = readRepoFile('src/world3d/InteriorScenes.js');

  // Must not statically import InteriorScenes.js at top level
  assert.doesNotMatch(engineCode, /^\s*import\s+[\s\S]*?from\s+['"]\.\/InteriorScenes\.js['"]/m);
  // Must use dynamic import and generation counter
  assert.match(engineCode, /import\(['"]\.\/InteriorScenes\.js['"]\)/);
  assert.match(engineCode, /interiorLoadSeq/);

  // Immutable guardrails from evolution/lessons.md
  assert.match(engineCode, /shadowMap\.autoUpdate\s*=\s*false/);
  assert.match(engineCode, /sharedVillagerGeo/);
  assert.match(engineCode, /sharedVillagerMat/);
  assert.match(engineCode, /sharedVillagerTex/);
  assert.doesNotMatch(engineCode, /transmission\s*:/);
  assert.doesNotMatch(interiorCode, /transmission\s*:/);
});

test('loadInteriorScenesModule dynamically imports InteriorScenes.js and caches module instance', async () => {
  const modA = await loadInteriorScenesModule();
  const modB = await loadInteriorScenesModule();
  assert.equal(modA, modB, 'Repeated calls should return cached module reference');
  assert.equal(typeof modA.createInteriorScene, 'function');
});

test('enterInterior lazily builds interior scene, populates hotspots/hitboxes, and marks shadowMap dirty', async () => {
  const deferred = createDeferred();
  const host = createMockInteriorHost(() => deferred.promise);

  const loadPromise = host.enterInterior('A1', { tiles: [] });
  assert.equal(host.mode, 'interior');
  assert.equal(host.interiorTileId, 'A1');
  assert.equal(host.interiorLoading, true);
  assert.equal(host.interiorScene, null);

  deferred.resolve({
    createInteriorScene: (tileId) => makeFakeInteriorBuilt(tileId)
  });

  const built = await loadPromise;
  assert.ok(built);
  assert.equal(host.interiorLoading, false);
  assert.equal(host.interiorScene.name, 'interior-A1');
  assert.equal(host.interiorHotspots.length, 1);
  assert.equal(host.interiorHitRoot.children.length, 1);
  assert.equal(host._interiorActionGroups.has('act-A1'), true);
  assert.equal(host.renderer.shadowMap.needsUpdate, true);
});

test('rapid enter -> exit before async import resolves leaves zero stale interior scene or hotspots', async () => {
  const deferred = createDeferred();
  const host = createMockInteriorHost(() => deferred.promise);

  const loadPromise = host.enterInterior('D2', { tiles: [] });
  assert.equal(host.mode, 'interior');
  assert.equal(host.interiorLoading, true);

  // Player immediately clicks exit before chunk finishes loading
  host.exitInterior();
  assert.equal(host.mode, 'outdoor');
  assert.equal(host.interiorTileId, null);
  assert.equal(host.interiorLoading, false);

  let createCalled = false;
  deferred.resolve({
    createInteriorScene: (tileId) => {
      createCalled = true;
      return makeFakeInteriorBuilt(tileId);
    }
  });

  const res = await loadPromise;
  assert.equal(res, null);
  assert.equal(createCalled, false, 'Stale callback must not even construct discarded interior scene');
  assert.equal(host.mode, 'outdoor');
  assert.equal(host.interiorScene, null);
  assert.equal(host.interiorHotspots.length, 0);
  assert.equal(host.interiorHitRoot.children.length, 0);
});

test('rapid room switch (A1 -> D2) with out-of-order resolution keeps only latest room D2', async () => {
  const deferredA1 = createDeferred();
  const deferredD2 = createDeferred();
  let callCount = 0;
  const host = createMockInteriorHost(() => {
    callCount += 1;
    return callCount === 1 ? deferredA1.promise : deferredD2.promise;
  });

  const p1 = host.enterInterior('A1', { tiles: [] });
  const p2 = host.enterInterior('D2', { tiles: [] });

  // Newer room resolves first
  deferredD2.resolve({
    createInteriorScene: (tileId) => makeFakeInteriorBuilt(tileId)
  });
  await p2;
  assert.equal(host.interiorTileId, 'D2');
  assert.equal(host.interiorScene.name, 'interior-D2');

  // Older room resolves late — must be discarded
  deferredA1.resolve({
    createInteriorScene: (tileId) => makeFakeInteriorBuilt(tileId)
  });
  const res1 = await p1;
  assert.equal(res1, null);
  assert.equal(host.mode, 'interior');
  assert.equal(host.interiorTileId, 'D2');
  assert.equal(host.interiorScene.name, 'interior-D2');
  assert.equal(host.interiorHotspots.length, 1);
  assert.equal(host.interiorHotspots[0].tileId, 'D2');
});

test('async loader rejection degrades gracefully without unhandled rejection and returns to outdoor mode', async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    let attempts = 0;
    const host = createMockInteriorHost(() => {
      attempts += 1;
      if (attempts === 1) {
        return Promise.reject(new Error('Simulated chunk network failure'));
      }
      return Promise.resolve({
        createInteriorScene: (tileId) => makeFakeInteriorBuilt(tileId)
      });
    });

    const failed = await host.enterInterior('A2', { tiles: [] });
    assert.equal(failed, null);
    assert.equal(host.mode, 'outdoor');
    assert.equal(host.interiorLoading, false);
    assert.equal(host.interiorScene, null);

    // Retry succeeds cleanly
    const retried = await host.enterInterior('A2', { tiles: [] });
    assert.ok(retried);
    assert.equal(host.mode, 'interior');
    assert.equal(host.interiorScene.name, 'interior-A2');
  } finally {
    console.warn = originalWarn;
  }
});

test('built dist/assets JS chunks are all <= 440 KB, total gzip <= 425 KB, and InteriorScenes is isolated from initial preload', () => {
  const distAssetsDir = path.join(REPO_ROOT, 'dist', 'assets');
  if (!fs.existsSync(distAssetsDir)) {
    return;
  }
  const allAssets = fs.readdirSync(distAssetsDir);
  const jsFiles = allAssets.filter((f) => f.endsWith('.js'));
  assert.ok(jsFiles.length >= 6, `Expected fine-grained JS chunks, found ${jsFiles.length}`);

  let hasInteriorChunk = false;
  let hasThreeCore = false;
  let hasThreeVendor = false;
  let totalGzipBytes = 0;

  for (const name of allAssets) {
    const buf = fs.readFileSync(path.join(distAssetsDir, name));
    totalGzipBytes += zlib.gzipSync(buf, { level: 6 }).length;
    if (!name.endsWith('.js')) continue;
    const sizeKb = buf.length / 1024;
    assert.ok(sizeKb <= 440, `Chunk ${name} is ${sizeKb.toFixed(2)} KB (exceeds 440 KB budget)`);
    if (name.startsWith('InteriorScenes-')) hasInteriorChunk = true;
    if (name.startsWith('vendor-three-core-')) hasThreeCore = true;
    if (name.startsWith('vendor-three-') && !name.startsWith('vendor-three-core-')) hasThreeVendor = true;
  }

  const totalGzipKb = totalGzipBytes / 1024;
  assert.ok(totalGzipKb <= 425, `Total dist/assets gzip is ${totalGzipKb.toFixed(2)} KB (exceeds 425 KB budget)`);
  assert.equal(hasInteriorChunk, true, 'Expected separate lazy InteriorScenes-*.js chunk');
  assert.equal(hasThreeCore, true, 'Expected separate vendor-three-core-*.js chunk');
  assert.equal(hasThreeVendor, true, 'Expected separate vendor-three-*.js chunk');

  const distHtml = readRepoFile('dist/index.html');
  assert.match(distHtml, /src="\.\/assets\/index-[^"]+\.js"/);
  assert.doesNotMatch(distHtml, /InteriorScenes-[^"]+\.js/, 'InteriorScenes chunk must not be preloaded in index.html');
});

test('compact villagerRoster decodes all 120 characters losslessly with valid enums and scales', () => {
  assert.equal(VILLAGER_ROSTER.length, 120);
  const first = getRosterById('char_001');
  assert.ok(first);
  assert.equal(first.name, '陈大柱');
  assert.equal(first.role, '生产队长');
  assert.equal(first.tier, 'strong');
  assert.equal(first.efficiency, 1.15);
  assert.equal(first.appearance.hat, 'liberation_cap');
  assert.deepEqual(first.appearance.bodyScale, { h: 1.06, w: 1.07 });

  const last = getRosterById('char_120');
  assert.ok(last);
  assert.ok(last.name.length >= 2 && last.bio.length >= 8);
  for (const [k, vals] of Object.entries(APPEARANCE_ENUMS)) {
    assert.ok(vals.includes(last.appearance[k]), `char_120.${k} must be a valid enum value`);
  }
});

test('compact icons.js expands every SVG cleanly with zero residual tokens and preserves aliases', () => {
  assert.ok(ICON_NAMES.length >= 80);
  for (const name of ICON_NAMES) {
    const svg = icon(name);
    assert.match(svg, /^<svg class="ui-ico" width="16" height="16" viewBox="0 0 20 20"[\s\S]+<\/svg>$/);
    assert.doesNotMatch(svg, /[~!@$^`|?#_%]/, `Icon "${name}" must not leak raw compact tokens`);
  }
  assert.equal(icon('wheat'), icon('crop-wheat'), 'wheat icon alias must match crop-wheat byte-for-byte');
  assert.match(icon('unknown-fallback-name'), /<circle cx="10" cy="10" r="2\.2"/);
});

test('vite bundle slimming preserves UniformsLib.envmap dfgLUT for Desktop HD PCFShadowMap WebGL2 rendering', () => {
  const viteCfg = readRepoFile('vite.config.js');
  const m = viteCfg.match(/UNUSED_UNIFORMS_LIB_KEYS\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
  assert.ok(m, 'Expected UNUSED_UNIFORMS_LIB_KEYS in vite.config.js');
  assert.doesNotMatch(
    m[1],
    /['"]envmap['"]/,
    'UniformsLib.envmap holds dfgLUT required by MeshStandardMaterial; stripping it causes sampler unit 0 collision (GL_INVALID_OPERATION 1282) with PCFShadowMap'
  );
  const distAssetsDir = path.join(REPO_ROOT, 'dist', 'assets');
  if (fs.existsSync(distAssetsDir)) {
    const vendorThree = fs.readdirSync(distAssetsDir).find((f) => f.startsWith('vendor-three-') && !f.startsWith('vendor-three-core-') && f.endsWith('.js'));
    assert.ok(vendorThree, 'Expected built vendor-three chunk');
    const code = fs.readFileSync(path.join(distAssetsDir, vendorThree), 'utf8');
    assert.match(code, /dfgLUT:\{value:null\}/, 'Built vendor-three chunk must preserve dfgLUT:{value:null} inside UniformsLib.envmap');
  }
});


