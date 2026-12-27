import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import {
  canUseCanvas,
  createFoliageLeafPair,
  createMaterialLibrary
} from '../src/world3d/TextureFactory.js';
import {
  createOrganicCanopyGeometry,
  buildWorldTerrainAndFoliage,
  buildRoadsGroup
} from '../src/world3d/TerrainAndFoliage.js';
import { buildNodeGroup } from '../src/world3d/BuildingModels.js';
import {
  buildDioramaFrameAndSkirt,
  getSharedDistantMountainGeometry,
  getSharedSkyDomeGeometry
} from '../src/world3d/terrain/terrainDiorama.js';
import {
  ATMOSPHERE_PALETTE,
  getAtmosphereTarget
} from '../src/world3d/engine/weatherAndFx.js';
import { FarmWorld3D } from '../src/world3d/Engine3D.js';
import { createInitialState } from '../src/data/initialState.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function createMockDocument() {
  const createdCanvases = [];
  const mockDoc = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const ops = { fillStyles: [], fillRects: 0, arcs: 0, strokes: 0, gradients: 0 };
      const canvas = {
        width: 0,
        height: 0,
        _ops: ops,
        getContext(type) {
          if (type !== '2d') return null;
          let currentFill = '';
          return {
            get fillStyle() { return currentFill; },
            set fillStyle(val) {
              currentFill = val;
              if (typeof val === 'string') ops.fillStyles.push(val);
            },
            strokeStyle: '',
            lineWidth: 1,
            lineCap: 'butt',
            fillRect() { ops.fillRects++; },
            clearRect() {},
            strokeRect() { ops.strokes++; },
            beginPath() {},
            closePath() {},
            moveTo() {},
            lineTo() {},
            bezierCurveTo() {},
            roundRect() {},
            arc() { ops.arcs++; },
            fill() {},
            stroke() { ops.strokes++; },
            save() {},
            restore() {},
            translate() {},
            rotate() {},
            scale() {},
            createLinearGradient() {
              ops.gradients++;
              return { addColorStop() {} };
            },
            createRadialGradient() {
              ops.gradients++;
              return { addColorStop() {} };
            }
          };
        }
      };
      createdCanvases.push(canvas);
      return canvas;
    }
  };
  return { mockDoc, createdCanvases };
}

test('TextureFactory degrades safely in Node without DOM (canUseCanvas guard)', () => {
  const prevDoc = globalThis.document;
  try {
    delete globalThis.document;
    assert.equal(canUseCanvas(), false);

    const pair = createFoliageLeafPair(109, 2, 2);
    assert.equal(pair.map, null);
    assert.equal(pair.bumpMap, null);

    const mats = createMaterialLibrary();
    assert.ok(mats.foliageDeep instanceof THREE.MeshStandardMaterial);
    assert.ok(mats.foliageMid instanceof THREE.MeshStandardMaterial);
    assert.ok(mats.foliageWillow instanceof THREE.MeshStandardMaterial);
    assert.ok(mats.foliageBamboo instanceof THREE.MeshStandardMaterial);
    assert.ok(mats.foliagePine instanceof THREE.MeshStandardMaterial);
    assert.ok(mats.shrubDark instanceof THREE.MeshStandardMaterial);
    assert.equal(mats.textures.foliageLeafMap, null);
    assert.equal(mats.textures.foliageLeafBump, null);
  } finally {
    if (prevDoc !== undefined) globalThis.document = prevDoc;
  }
});

test('createFoliageLeafPair & createMaterialLibrary generate 256x256 watercolor leaf maps with no transmission', () => {
  const prevDoc = globalThis.document;
  const { mockDoc } = createMockDocument();
  try {
    globalThis.document = mockDoc;
    assert.equal(canUseCanvas(), true);

    const mats = createMaterialLibrary();
    const { foliageLeafMap, foliageLeafBump } = mats.textures;

    assert.ok(foliageLeafMap instanceof THREE.CanvasTexture);
    assert.ok(foliageLeafBump instanceof THREE.CanvasTexture);
    assert.equal(foliageLeafMap.image.width, 256);
    assert.equal(foliageLeafMap.image.height, 256);
    assert.equal(foliageLeafBump.image.width, 256);
    assert.equal(foliageLeafBump.image.height, 256);
    assert.equal(foliageLeafMap.colorSpace, THREE.SRGBColorSpace);
    assert.equal(foliageLeafMap.wrapS, THREE.RepeatWrapping);
    assert.equal(foliageLeafMap.wrapT, THREE.RepeatWrapping);

    // 验证绘制了丰富的手绘叶簇笔触与宣纸明亮中性底色
    assert.ok(foliageLeafMap.image._ops.arcs >= 500, 'should paint layered leaf brush dabs');
    assert.ok(foliageLeafMap.image._ops.gradients >= 20, 'should paint watercolor washes');
    assert.equal(foliageLeafMap.image._ops.fillStyles[0], '#d8dad1', 'base should be bright neutral rice-paper tone');

    // 验证全部叶冠与灌木材质接入了手绘贴图、适度凹凸且无塑料高光
    const foliageKeys = ['foliageDeep', 'foliageMid', 'foliageWillow', 'foliageBamboo', 'foliagePine', 'shrubDark'];
    for (const key of foliageKeys) {
      const mat = mats[key];
      assert.ok(mat instanceof THREE.MeshStandardMaterial, `${key} must be MeshStandardMaterial`);
      assert.equal(mat.map, foliageLeafMap, `${key} should share foliageLeafMap`);
      assert.equal(mat.bumpMap, foliageLeafBump, `${key} should share foliageLeafBump`);
      assert.ok(
        mat.bumpScale >= 0.08 && mat.bumpScale <= 0.14,
        `${key}.bumpScale (${mat.bumpScale}) must be in [0.08, 0.14]`
      );
      assert.equal(mat.metalness, 0, `${key} should keep zero metalness`);
      assert.ok(mat.roughness >= 0.78, `${key} should stay matte watercolor finish`);
    }

    // 验证四季色相乘法切换不破坏贴图与凹凸引用
    const autumnHex = { foliageDeep: 0x9c6a2b, foliageMid: 0xd28b2c, foliageWillow: 0xd9a83c };
    for (const [key, hex] of Object.entries(autumnHex)) {
      mats[key].color.setHex(hex);
      assert.equal(mats[key].color.getHex(), hex);
      assert.equal(mats[key].map, foliageLeafMap);
      assert.equal(mats[key].bumpMap, foliageLeafBump);
    }

    // 严禁任何材质使用 MeshPhysicalMaterial 或 transmission
    for (const [key, val] of Object.entries(mats)) {
      const list = Array.isArray(val) ? val : [val];
      for (const m of list) {
        if (!m || !m.isMaterial) continue;
        assert.notEqual(m.type, 'MeshPhysicalMaterial', `${key} must not be MeshPhysicalMaterial`);
        assert.ok(!m.transmission || m.transmission === 0, `${key} must not enable transmission`);
      }
    }
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});

test('createOrganicCanopyGeometry produces lightweight perturbed low-poly geometry with UVs and flattened underside', () => {
  const geo = createOrganicCanopyGeometry(1.0, { detail: 1, seed: 17, amplitude: 0.17, flattenBottom: 0.24 });
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const norm = geo.attributes.normal;

  assert.ok(pos && pos.count > 0 && pos.count <= 300, `vertex count (${pos?.count}) should stay lightweight <= 300`);
  assert.ok(uv && uv.count === pos.count, 'geometry must preserve UV attribute for leaf texture');
  assert.ok(norm && norm.count === pos.count, 'geometry must compute normals');

  let minR = Infinity;
  let maxR = 0;
  let maxY = -Infinity;
  let minY = Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, y, z);
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
    if (y > maxY) maxY = y;
    if (y < minY) minY = y;

    const nLen = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
    assert.ok(Math.abs(nLen - 1) < 1e-4, 'vertex normals should be unit-length');
  }

  assert.ok(maxR - minR > 0.2, `organic radial spread (${(maxR - minR).toFixed(3)}) must break sphere uniformity`);
  assert.ok(Math.abs(minY) < maxY, 'underside should be flatter than crown top');
});

test('TerrainAndFoliage uses 4-5 broadleaf canopy clusters, setColorAt micro-variation, zero extra Draw Calls, and frozen static matrices', () => {
  const state = createInitialState();
  const mats = createMaterialLibrary();

  for (const canalOpen of [false, true]) {
    const built = buildWorldTerrainAndFoliage(mats, canalOpen, state.tiles, []);
    const instancedByName = new Map();
    built.root.traverse((obj) => {
      if (obj.isInstancedMesh) {
        instancedByName.set(obj.name, obj);
      }
    });

    // 保留精确 3 组阔叶树冠 InstancedMesh 批处理结构，绝不增加 Draw Call
    const canopyNames = [
      'BroadleafCanopyDeepInstanced',
      'BroadleafCanopyMidInstanced',
      'BroadleafCanopyWillowInstanced'
    ];
    const broadleafCanopyMeshes = [...instancedByName.keys()].filter((n) => n.startsWith('BroadleafCanopy'));
    assert.deepEqual(broadleafCanopyMeshes.sort(), [...canopyNames].sort());

    const trunks = instancedByName.get('BroadleafTrunksInstanced');
    assert.ok(trunks && trunks.count > 100);

    let totalPuffs = 0;
    const tmpCol = new THREE.Color();
    for (const name of canopyNames) {
      const mesh = instancedByName.get(name);
      assert.ok(mesh, `${name} should exist`);
      totalPuffs += mesh.count;
      assert.ok(mesh.instanceColor, `${name} must assign per-instance colors via setColorAt`);
      assert.ok(mesh.geometry.attributes.position.count <= 300, `${name} geometry must stay lightweight`);

      // 检查色相/明度微变确实存在（非完全一致的单一颜色）
      const colorSet = new Set();
      for (let i = 0; i < Math.min(mesh.count, 40); i++) {
        mesh.getColorAt(i, tmpCol);
        colorSet.add(`${tmpCol.r.toFixed(2)},${tmpCol.g.toFixed(2)},${tmpCol.b.toFixed(2)}`);
        assert.ok(tmpCol.r >= 0.72 && tmpCol.r <= 1.1, `${name} instanceColor.r out of range`);
        assert.ok(tmpCol.g >= 0.72 && tmpCol.g <= 1.1, `${name} instanceColor.g out of range`);
        assert.ok(tmpCol.b >= 0.70 && tmpCol.b <= 1.1, `${name} instanceColor.b out of range`);
      }
      assert.ok(colorSet.size >= 8, `${name} should have varied micro-tints across clusters`);
    }

    const avgClustersPerTree = totalPuffs / trunks.count;
    assert.ok(
      avgClustersPerTree >= 4.0 && avgClustersPerTree <= 5.0,
      `average clusters per broadleaf tree (${avgClustersPerTree.toFixed(2)}) must be in [4, 5]`
    );

    // 林缘灌木、竹冠、松冠均具备微色差
    for (const name of ['WoodlandShrubsInstanced', 'BambooTuftsInstanced', 'PineConesInstanced']) {
      const m = instancedByName.get(name);
      assert.ok(m && m.instanceColor, `${name} should have instanceColor variation`);
    }

    // 全部静态林木/灌木/岩石/芦苇/季节 InstancedMesh 必须冻结 matrixAutoUpdate = false
    assert.ok(instancedByName.size >= 12, 'expected full set of static instanced meshes');
    for (const [name, inst] of instancedByName.entries()) {
      assert.equal(inst.matrixAutoUpdate, false, `static InstancedMesh ${name} must set matrixAutoUpdate = false`);
    }
  }

  // 道路静态 InstancedMesh 也需冻结矩阵
  const roadsGroup = buildRoadsGroup(mats, [
    { gx: 0, gz: 0, kind: 'dirt' },
    { gx: 1, gz: 0, kind: 'stone' }
  ]);
  let roadInstCount = 0;
  roadsGroup.traverse((obj) => {
    if (obj.isInstancedMesh) {
      roadInstCount++;
      assert.equal(obj.matrixAutoUpdate, false, `${obj.name} must freeze matrixAutoUpdate = false`);
    }
  });
  assert.equal(roadInstCount, 2);
});

test('BuildingModels unfinished preview plot replaces 8 solid sphere shrubs with 2 frozen organic InstancedMeshes reusing foliageDeep/Mid', () => {
  const state = createInitialState();
  const mats = createMaterialLibrary();
  const previewTile = {
    id: 'B3_PREVIEW',
    name: '熟田3号',
    kind: 'field',
    soilType: 'normal',
    fog: 'preview',
    gx: 2,
    gz: 4,
    w: 4,
    d: 4,
    projectProgress: 0,
    projectRequired: 4
  };

  const group0 = buildNodeGroup(previewTile, state, mats, false, {});
  const instanced = [];
  let dodecaSphereCount = 0;
  group0.traverse((obj) => {
    if (obj.isInstancedMesh) instanced.push(obj);
    if (obj.isMesh && !obj.isInstancedMesh && obj.geometry?.type === 'DodecahedronGeometry') {
      dodecaSphereCount++;
    }
  });

  assert.equal(dodecaSphereCount, 0, 'preview farmland must not contain solid DodecahedronGeometry sphere bushes');
  assert.equal(instanced.length, 2, 'preview farmland shrubs should batch into exactly 2 InstancedMeshes');

  const deepInst = instanced.find((m) => m.name === 'PreviewShrubsDeepInstanced');
  const midInst = instanced.find((m) => m.name === 'PreviewShrubsMidInstanced');
  assert.ok(deepInst && midInst, 'should build PreviewShrubsDeepInstanced and PreviewShrubsMidInstanced');
  assert.equal(deepInst.material, mats.foliageDeep);
  assert.equal(midInst.material, mats.foliageMid);
  assert.equal(deepInst.matrixAutoUpdate, false);
  assert.equal(midInst.matrixAutoUpdate, false);
  assert.ok(deepInst.instanceColor && midInst.instanceColor, 'preview shrubs should have instanceColor variation');
  assert.ok(deepInst.count + midInst.count >= 24, '0% preview plot should render multi-cluster organic shrubs');

  // 随开荒进度推进（75%），灌木簇数量应明显减少
  const group75 = buildNodeGroup({ ...previewTile, projectProgress: 3 }, state, mats, false, {});
  let total75 = 0;
  group75.traverse((obj) => {
    if (obj.isInstancedMesh && obj.name.startsWith('PreviewShrubs')) total75 += obj.count;
  });
  assert.ok(total75 > 0 && total75 < deepInst.count + midInst.count, 'shrub clumps should shrink as clearing progresses');
});

test('world3d foliage source files strictly forbid MeshPhysicalMaterial and transmission', () => {
  for (const rel of [
    'src/world3d/TextureFactory.js',
    'src/world3d/TerrainAndFoliage.js',
    'src/world3d/BuildingModels.js'
  ]) {
    const code = readRepoFile(rel)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    assert.equal(/\bMeshPhysicalMaterial\b/.test(code), false, `${rel} must not use MeshPhysicalMaterial`);
    assert.equal(/\btransmission\s*:/.test(code), false, `${rel} must not use transmission`);
  }
});

function colorDist(a, b) {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

function assertFiniteColor(col, label) {
  assert.ok(col && col.isColor, `${label} must be a THREE.Color`);
  assert.ok(Number.isFinite(col.r) && Number.isFinite(col.g) && Number.isFinite(col.b), `${label} must have finite RGB`);
}

test('buildDioramaFrameAndSkirt builds shared dual-layer ink-wash mountains and seasonal sky dome with zero shadows, zero transmission, and safe disposal', () => {
  const mats = createMaterialLibrary();
  const animRefs = {};
  const frameA = buildDioramaFrameAndSkirt(mats, 300, 228, 96, 72, animRefs);
  assert.ok(frameA instanceof THREE.Group);
  assert.equal(frameA.name, 'MuseumDioramaPlinth');

  const mountainMesh = frameA.getObjectByName('DistantMountainSilhouetteRing');
  const skyDomeMesh = frameA.getObjectByName('SeasonalSkyDome');
  assert.ok(mountainMesh && mountainMesh.isMesh, 'DistantMountainSilhouetteRing must exist');
  assert.ok(skyDomeMesh && skyDomeMesh.isMesh, 'SeasonalSkyDome must exist');

  // 严格零阴影、静态冻结矩阵、共享低面数几何体
  for (const [label, mesh] of [
    ['DistantMountainSilhouetteRing', mountainMesh],
    ['SeasonalSkyDome', skyDomeMesh]
  ]) {
    assert.equal(mesh.castShadow, false, `${label} must not castShadow`);
    assert.equal(mesh.receiveShadow, false, `${label} must not receiveShadow`);
    assert.equal(mesh.matrixAutoUpdate, false, `${label} must freeze matrixAutoUpdate`);
    assert.equal(mesh.geometry.userData?.shared, true, `${label} geometry must be marked userData.shared = true`);
    assert.ok(
      mesh.geometry.attributes.position.count > 0 && mesh.geometry.attributes.position.count <= 500,
      `${label} geometry must stay low-poly (<= 500 verts)`
    );
    assert.ok(mesh.geometry.attributes.color, `${label} geometry must provide ink-wash vertex color gradient`);
  }

  assert.equal(mountainMesh.geometry, getSharedDistantMountainGeometry());
  assert.equal(skyDomeMesh.geometry, getSharedSkyDomeGeometry());
  assert.equal(mountainMesh.geometry.groups.length, 2, 'merged mountain geometry must split into far and near groups');
  assert.ok(Array.isArray(mountainMesh.material) && mountainMesh.material.length === 2);

  // 注册引用向后兼容 frameGroup.userData / mats / animRefs
  const mountainMats = animRefs.distantMountainMats;
  const skyDomeMat = animRefs.skyDomeMat;
  assert.ok(mountainMats && mountainMats.near && mountainMats.far, 'animRefs.distantMountainMats must expose near and far');
  assert.ok(skyDomeMat && skyDomeMat.isMaterial, 'animRefs.skyDomeMat must be registered');
  assert.equal(frameA.userData.distantMountainMats, mountainMats);
  assert.equal(frameA.userData.skyDomeMat, skyDomeMat);
  assert.equal(mats.distantMountainMats, mountainMats);
  assert.equal(mats.skyDomeMat, skyDomeMat);
  assert.notEqual(mountainMats.near, mountainMats.far, 'near and far ridges must use distinct materials');
  assert.ok(mountainMats.near.opacity > mountainMats.far.opacity, 'near ridge should be denser than far ink ridge');
  assert.equal(mountainMesh.material[0], mountainMats.far, 'far ridge draws first for painter-order alpha overlap');
  assert.equal(mountainMesh.material[1], mountainMats.near, 'near ridge draws second over far ridge');
  assert.equal(skyDomeMat.fog, false, 'skyDomeMat must disable fog so horizon gradient stays crisp');

  // 严禁 MeshPhysicalMaterial、transmission 与 PointLight
  frameA.traverse((obj) => {
    assert.equal(obj.isPointLight, undefined, 'diorama plinth must not add any PointLight');
    if (!obj.isMesh || !obj.material) return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of list) {
      assert.notEqual(m.type, 'MeshPhysicalMaterial');
      assert.ok(!('transmission' in m) || !m.transmission);
    }
  });

  // 再次构建复用同一份共享几何体，且 Engine3D.disposeGroup 绝不释放 shared 几何体
  const frameB = buildDioramaFrameAndSkirt(mats, 300, 228, 96, 72);
  assert.equal(frameB.getObjectByName('DistantMountainSilhouetteRing').geometry, mountainMesh.geometry);
  assert.equal(frameB.getObjectByName('SeasonalSkyDome').geometry, skyDomeMesh.geometry);

  const host = Object.create(FarmWorld3D.prototype);
  host.sharedMaterials = new Set(Object.values(mats).filter((v) => v && v.isMaterial));
  let sharedDisposed = 0;
  const origMountainDispose = mountainMesh.geometry.dispose;
  const origSkyDispose = skyDomeMesh.geometry.dispose;
  mountainMesh.geometry.dispose = () => { sharedDisposed += 1; };
  skyDomeMesh.geometry.dispose = () => { sharedDisposed += 1; };
  try {
    host.disposeGroup(frameA);
    assert.equal(sharedDisposed, 0, 'disposeGroup must never dispose shared mountain/sky dome geometries');
  } finally {
    mountainMesh.geometry.dispose = origMountainDispose;
    skyDomeMesh.geometry.dispose = origSkyDispose;
  }
});

test('weatherAndFx smoothly interpolates sky, exponential fog, and dual-layer ink-wash mountains across all 4 seasons x 4 weathers with zero NaN', () => {
  const mats = createMaterialLibrary();
  const worldRoot = new THREE.Group();
  const plinth = buildDioramaFrameAndSkirt(mats, 300, 228, 96, 72);
  worldRoot.add(plinth);

  const host = Object.create(FarmWorld3D.prototype);
  host.mats = mats;
  host.worldRoot = worldRoot;
  host.animRefs = {};
  host.outdoorScene = new THREE.Scene();
  host.outdoorScene.background = new THREE.Color(0xdbe8ef);
  host.outdoorScene.fog = new THREE.FogExp2(0xdbe8ef, 0.0022);
  host.hemiLight = new THREE.HemisphereLight(0xeef6ff, 0x7c6a4d, 0.92);
  host.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.0);
  host._lightTarget = null;
  host._lightInitialized = false;
  host.weatherMode = 'none';

  // 首次初始化应立即对齐春晴基调，并自动绑定远山与天幕材质
  host._applyWeatherLighting({ termIndex: 2, weather: '转暖', droughtActive: false });
  const springClear = getAtmosphereTarget('春', 'clear');
  assert.equal(host._lightTarget, springClear, '_lightTarget must reuse pre-allocated static palette entry');
  assert.ok(colorDist(host.outdoorScene.background, springClear.bg) < 1e-6);
  assert.ok(colorDist(host.outdoorScene.fog.color, springClear.fog) < 1e-6);
  assert.ok(colorDist(host.animRefs.skyDomeMat.color, springClear.skyDome) < 1e-6);
  assert.ok(colorDist(host.animRefs.distantMountainMats.near.color, springClear.mountainNear) < 1e-6);
  assert.ok(colorDist(host.animRefs.distantMountainMats.far.color, springClear.mountainFar) < 1e-6);

  // 验证非法 dt 不产生 NaN
  for (const badDt of [0, -0.05, Number.NaN]) {
    host._updateLightingLerp(badDt);
    assertFiniteColor(host.outdoorScene.background, 'background after bad dt');
    assertFiniteColor(host.outdoorScene.fog.color, 'fog after bad dt');
    assertFiniteColor(host.animRefs.distantMountainMats.near.color, 'near mountain after bad dt');
    assertFiniteColor(host.animRefs.distantMountainMats.far.color, 'far mountain after bad dt');
    assertFiniteColor(host.animRefs.skyDomeMat.color, 'sky dome after bad dt');
  }

  // 遍历 4 季 × 4 天气（晴/雨/旱/雪）平滑插值收敛验证
  const seasonCases = [
    { season: '春', termIndex: 3 },
    { season: '夏', termIndex: 8 },
    { season: '秋', termIndex: 14 },
    { season: '冬', termIndex: 18 }
  ];
  const weatherCases = [
    { key: 'clear', patch: { weather: '温和', droughtActive: false } },
    { key: 'rain', patch: { weather: '喜雨', droughtActive: false } },
    { key: 'drought', patch: { weather: '伏旱高温', droughtActive: true } },
    { key: 'snow', patch: { weather: '瑞雪', droughtActive: false } }
  ];

  for (const sc of seasonCases) {
    for (const wc of weatherCases) {
      const state = { termIndex: sc.termIndex, ...wc.patch };
      const expected = ATMOSPHERE_PALETTE[sc.season][wc.key];
      host._applyWeatherLighting(state);
      assert.equal(host._lightTarget, expected, `${sc.season}/${wc.key} must reuse static palette object`);

      const prevBgDist = colorDist(host.outdoorScene.background, expected.bg);
      const prevNearDist = colorDist(host.animRefs.distantMountainMats.near.color, expected.mountainNear);
      const prevFarDist = colorDist(host.animRefs.distantMountainMats.far.color, expected.mountainFar);

      // 单步应平滑前进（若初始有色差，单步不会瞬移也不会倒退）
      host._updateLightingLerp(0.05);
      const midNearDist = colorDist(host.animRefs.distantMountainMats.near.color, expected.mountainNear);
      if (prevNearDist > 0.02) {
        assert.ok(midNearDist < prevNearDist && midNearDist > 0.005, `${sc.season}/${wc.key} near ridge should lerp smoothly`);
      }

      // 连续推进 40 帧（2.0s）后全部通道平滑收敛且零 NaN
      for (let f = 0; f < 40; f++) {
        host._updateLightingLerp(0.05);
      }

      assertFiniteColor(host.outdoorScene.background, `${sc.season}/${wc.key} bg`);
      assertFiniteColor(host.outdoorScene.fog.color, `${sc.season}/${wc.key} fog`);
      assertFiniteColor(host.animRefs.skyDomeMat.color, `${sc.season}/${wc.key} skyDome`);
      assertFiniteColor(host.animRefs.distantMountainMats.near.color, `${sc.season}/${wc.key} near`);
      assertFiniteColor(host.animRefs.distantMountainMats.far.color, `${sc.season}/${wc.key} far`);

      assert.ok(colorDist(host.outdoorScene.background, expected.bg) < 0.015, `${sc.season}/${wc.key} bg did not converge`);
      assert.ok(colorDist(host.outdoorScene.fog.color, expected.fog) < 0.015, `${sc.season}/${wc.key} fog did not converge`);
      assert.ok(colorDist(host.animRefs.skyDomeMat.color, expected.skyDome) < 0.015, `${sc.season}/${wc.key} skyDome did not converge`);
      assert.ok(colorDist(host.animRefs.distantMountainMats.near.color, expected.mountainNear) < 0.015, `${sc.season}/${wc.key} near ridge did not converge`);
      assert.ok(colorDist(host.animRefs.distantMountainMats.far.color, expected.mountainFar) < 0.015, `${sc.season}/${wc.key} far ridge did not converge`);
      assert.ok(Math.abs(host.outdoorScene.fog.density - expected.fogDens) < 1e-4, `${sc.season}/${wc.key} fog density did not converge`);
      assert.ok(Math.abs(host.animRefs.distantMountainMats.near.opacity - expected.nearOpacity) < 0.01);
      assert.ok(Math.abs(host.animRefs.distantMountainMats.far.opacity - expected.farOpacity) < 0.01);
      if (prevBgDist > 0.02) {
        assert.ok(colorDist(host.outdoorScene.background, expected.bg) < prevBgDist);
      }
      if (prevFarDist > 0.02) {
        assert.ok(colorDist(host.animRefs.distantMountainMats.far.color, expected.mountainFar) < prevFarDist);
      }
    }
  }

  // 验证四季与雨天水墨主色具备清晰层次区分（春岚青翠 / 夏黛浓荫 / 秋岚金赭 / 冬雾苍灰 / 雨天烟墨）
  assert.ok(colorDist(ATMOSPHERE_PALETTE['春'].clear.mountainNear, ATMOSPHERE_PALETTE['秋'].clear.mountainNear) > 0.15);
  assert.ok(colorDist(ATMOSPHERE_PALETTE['夏'].clear.mountainNear, ATMOSPHERE_PALETTE['冬'].clear.mountainNear) > 0.15);
  assert.ok(colorDist(ATMOSPHERE_PALETTE['春'].clear.mountainNear, ATMOSPHERE_PALETTE['春'].rain.mountainNear) > 0.12);
  assert.ok(colorDist(ATMOSPHERE_PALETTE['春'].clear.mountainNear, ATMOSPHERE_PALETTE['春'].clear.mountainFar) > 0.15);

  // 验证地形重建后新远山材质无缝承接当前插值颜色（无单帧跳色）
  host._applyWeatherLighting({ termIndex: 14, weather: '凉爽', droughtActive: false });
  for (let f = 0; f < 4; f++) host._updateLightingLerp(0.05);
  const midColorBeforeRebuild = host.animRefs.distantMountainMats.near.color.clone();
  const rebuiltPlinth = buildDioramaFrameAndSkirt(mats, 300, 228, 96, 72);
  host.worldRoot.clear();
  host.worldRoot.add(rebuiltPlinth);
  host.animRefs = {};
  host._applyWeatherLighting({ termIndex: 14, weather: '凉爽', droughtActive: false });
  assert.ok(
    colorDist(host.animRefs.distantMountainMats.near.color, midColorBeforeRebuild) < 1e-6,
    'rebuilt distant mountain material must inherit live interpolated color without flashing'
  );
});

test('static guardrail: terrainDiorama.js and weatherAndFx.js have zero runtime new THREE.Color allocations, zero PointLight, and zero transmission', () => {
  for (const rel of [
    'src/world3d/terrain/terrainDiorama.js',
    'src/world3d/engine/weatherAndFx.js'
  ]) {
    const code = readRepoFile(rel)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    assert.equal(/\bMeshPhysicalMaterial\b/.test(code), false, `${rel} must not use MeshPhysicalMaterial`);
    assert.equal(/\btransmission\s*:/.test(code), false, `${rel} must not use transmission`);
    assert.equal(/\bPointLight\b/.test(code), false, `${rel} must not add PointLight`);
  }

  // weatherAndFxMethods 全部运行时方法（含 _applyWeatherLighting 与 _updateLightingLerp）严禁 new THREE.Color 堆分配
  const weatherCode = readRepoFile('src/world3d/engine/weatherAndFx.js')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  const methodsIdx = weatherCode.indexOf('export const weatherAndFxMethods');
  assert.ok(methodsIdx > 0, 'weatherAndFxMethods export must exist');
  const runtimeMethodsCode = weatherCode.slice(methodsIdx);
  assert.equal(
    /new\s+THREE\.Color\b/.test(runtimeMethodsCode),
    false,
    'weatherAndFxMethods must have zero runtime new THREE.Color allocations'
  );
});

