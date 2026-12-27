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
