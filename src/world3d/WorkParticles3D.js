import * as THREE from 'three';

/**
 * WorkParticles3D — 农事劳作微反馈零 GC 池化 3D 粒子系统
 *
 * 特性：
 * - 3 个预分配 InstancedMesh（dirt 暖褐泥土碎屑、water 清透水珠飞沫、chaff 金黄麦屑稻芒）
 * - 统一预分配 TypedArray 环状缓冲 + 复用 scratch Object3D / Matrix4，运行时零 GC 分配
 * - 严守渲染护栏：无 transmission、castShadow = false、receiveShadow = false、frustumCulled = false
 * - 抛物线重力 + 空气阻尼 + 落地/生命结束缩放到 0 隐藏；无活跃粒子自动隐藏 Mesh（0 Draw Call）
 * - 相机距离 > 50m 时静默休眠零更新消耗
 */

export const WORK_PARTICLE_KINDS = Object.freeze(['dirt', 'water', 'chaff']);
export const DEFAULT_MAX_PARTICLES = 96;
export const WORK_PARTICLE_SLEEP_DIST = 50;

const KIND_TO_INDEX = {
  dirt: 0,
  water: 1,
  chaff: 2
};

// 按种类索引 [0: dirt, 1: water, 2: chaff] 的物理与外观参数（纯数值查表，零每帧分配）
const KIND_DEFAULT_COUNT = new Uint8Array([7, 9, 8]);
const KIND_GRAVITY = new Float32Array([9.2, 8.4, 3.8]);
const KIND_DRAG = new Float32Array([0.85, 1.15, 2.45]);
const KIND_SPEED_MIN = new Float32Array([0.65, 0.78, 0.55]);
const KIND_SPEED_SPAN = new Float32Array([1.05, 1.10, 1.00]);
const KIND_VY_MIN = new Float32Array([1.65, 1.35, 1.10]);
const KIND_VY_SPAN = new Float32Array([1.15, 1.05, 0.85]);
const KIND_LIFE_MIN = new Float32Array([0.42, 0.36, 0.58]);
const KIND_LIFE_SPAN = new Float32Array([0.26, 0.24, 0.36]);
const KIND_SCALE_MIN = new Float32Array([0.70, 0.65, 0.78]);
const KIND_SCALE_SPAN = new Float32Array([0.65, 0.55, 0.52]);
const KIND_SPIN_SPAN = new Float32Array([9.5, 6.0, 13.5]);
const KIND_SPAWN_R = new Float32Array([0.09, 0.10, 0.15]);
const KIND_SPAWN_Y_MIN = new Float32Array([0.03, 0.06, 0.08]);
const KIND_SPAWN_Y_SPAN = new Float32Array([0.06, 0.09, 0.16]);

const KIND_PALETTES = [
  // dirt: 暖褐湿润与向阳土块
  [0x7c5434, 0x93663f, 0x634128, 0xa87a4e],
  // water: 清透水珠与飞沫白花
  [0x8ee2ff, 0xc4f2ff, 0x63c8f0, 0xe8faff],
  // chaff: 金黄麦屑与稻芒碎秸
  [0xe8be4a, 0xf5d66e, 0xd4a032, 0xf7e396]
];

const TWO_PI = Math.PI * 2;

function createKindMesh(kindIndex, capacity, zeroMatrix) {
  let geo;
  let mat;
  if (kindIndex === 0) {
    // 泥土碎屑：低面数不规则多面体土块
    geo = new THREE.DodecahedronGeometry(0.052, 0);
    mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  } else if (kindIndex === 1) {
    // 水珠飞沫：清透半透水滴（严格使用 opacity，绝不使用 transmission）
    geo = new THREE.IcosahedronGeometry(0.038, 0);
    mat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      emissive: 0x2c7896,
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.84,
      depthWrite: false
    });
  } else {
    // 麦屑稻芒：细长金黄碎秸
    geo = new THREE.BoxGeometry(0.095, 0.016, 0.024);
    mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  }

  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.name = `WorkParticles_${WORK_PARTICLE_KINDS[kindIndex]}`;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const paletteHex = KIND_PALETTES[kindIndex];
  const color = new THREE.Color();
  for (let i = 0; i < capacity; i++) {
    mesh.setMatrixAt(i, zeroMatrix);
    color.setHex(paletteHex[i % paletteHex.length]);
    mesh.setColorAt(i, color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) {
    mesh.instanceColor.needsUpdate = true;
  }

  return mesh;
}

/**
 * 创建零 GC 池化农事劳作粒子系统
 * @param {number} [maxParticles=96]
 * @returns {{
 *   group: THREE.Group,
 *   emit: (kind: 'dirt'|'water'|'chaff', x: number, y: number, z: number, count?: number) => number,
 *   update: (dt: number, cameraDist?: number) => void,
 *   dispose: () => void,
 *   getActiveCount: () => number
 * }}
 */
export function createWorkParticlesSystem(maxParticles = DEFAULT_MAX_PARTICLES) {
  const capacity = Math.max(
    1,
    Math.floor(Number.isFinite(maxParticles) && maxParticles > 0 ? maxParticles : DEFAULT_MAX_PARTICLES)
  );

  const group = new THREE.Group();
  group.name = 'WorkParticles3D';

  // 预分配复用 scratch 变换对象（全生命周期复用，零每帧分配）
  const scratchObj = new THREE.Object3D();
  const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

  const meshes = [
    createKindMesh(0, capacity, zeroMatrix),
    createKindMesh(1, capacity, zeroMatrix),
    createKindMesh(2, capacity, zeroMatrix)
  ];
  group.add(meshes[0], meshes[1], meshes[2]);

  // 预分配 TypedArray 环状粒子池
  const active = new Uint8Array(capacity);
  const kindArr = new Uint8Array(capacity);
  const px = new Float32Array(capacity);
  const py = new Float32Array(capacity);
  const pz = new Float32Array(capacity);
  const vx = new Float32Array(capacity);
  const vy = new Float32Array(capacity);
  const vz = new Float32Array(capacity);
  const groundY = new Float32Array(capacity);
  const age = new Float32Array(capacity);
  const maxAge = new Float32Array(capacity);
  const baseScale = new Float32Array(capacity);
  const rx = new Float32Array(capacity);
  const ry = new Float32Array(capacity);
  const rz = new Float32Array(capacity);
  const vrx = new Float32Array(capacity);
  const vry = new Float32Array(capacity);
  const vrz = new Float32Array(capacity);

  const kindCounts = new Int32Array(3);
  const dirtyFlags = new Uint8Array(3);

  let cursor = 0;
  let activeCount = 0;
  let sleeping = false;
  let disposed = false;
  let rngState = 0x51a7c3d9;

  function nextRand() {
    rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
    return rngState / 4294967296;
  }

  function flushDirtyMeshes() {
    for (let k = 0; k < 3; k++) {
      if (dirtyFlags[k]) {
        const mesh = meshes[k];
        mesh.instanceMatrix.needsUpdate = true;
        mesh.visible = kindCounts[k] > 0;
        dirtyFlags[k] = 0;
      }
    }
  }

  function emit(kind, x, y, z, count) {
    if (disposed || sleeping) return 0;
    const kindIdx = KIND_TO_INDEX[kind];
    if (kindIdx === undefined) return 0;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return 0;

    let spawnCount;
    if (count === undefined || count === null) {
      spawnCount = KIND_DEFAULT_COUNT[kindIdx];
    } else if (!Number.isFinite(count) || count <= 0) {
      return 0;
    } else {
      spawnCount = Math.floor(count);
    }
    if (spawnCount <= 0) return 0;
    if (spawnCount > capacity) spawnCount = capacity;

    const speedMin = KIND_SPEED_MIN[kindIdx];
    const speedSpan = KIND_SPEED_SPAN[kindIdx];
    const vyMin = KIND_VY_MIN[kindIdx];
    const vySpan = KIND_VY_SPAN[kindIdx];
    const lifeMin = KIND_LIFE_MIN[kindIdx];
    const lifeSpan = KIND_LIFE_SPAN[kindIdx];
    const scaleMin = KIND_SCALE_MIN[kindIdx];
    const scaleSpan = KIND_SCALE_SPAN[kindIdx];
    const spinSpan = KIND_SPIN_SPAN[kindIdx];
    const spawnR = KIND_SPAWN_R[kindIdx];
    const spawnYMin = KIND_SPAWN_Y_MIN[kindIdx];
    const spawnYSpan = KIND_SPAWN_Y_SPAN[kindIdx];

    const mesh = meshes[kindIdx];
    const angleStep = TWO_PI / spawnCount;
    const angleBase = nextRand() * TWO_PI;

    for (let n = 0; n < spawnCount; n++) {
      const slot = cursor;
      cursor = cursor + 1;
      if (cursor >= capacity) cursor = 0;

      if (active[slot] === 1) {
        const oldKind = kindArr[slot];
        if (oldKind !== kindIdx) {
          meshes[oldKind].setMatrixAt(slot, zeroMatrix);
          dirtyFlags[oldKind] = 1;
          kindCounts[oldKind]--;
          kindCounts[kindIdx]++;
        }
      } else {
        active[slot] = 1;
        activeCount++;
        kindCounts[kindIdx]++;
      }

      kindArr[slot] = kindIdx;

      const az = angleBase + n * angleStep + (nextRand() - 0.5) * angleStep * 0.72;
      const cosA = Math.cos(az);
      const sinA = Math.sin(az);
      const rOff = nextRand() * spawnR;
      const spd = speedMin + nextRand() * speedSpan;

      px[slot] = x + cosA * rOff;
      py[slot] = y + spawnYMin + nextRand() * spawnYSpan;
      pz[slot] = z + sinA * rOff;

      vx[slot] = cosA * spd;
      vy[slot] = vyMin + nextRand() * vySpan;
      vz[slot] = sinA * spd;

      groundY[slot] = y - 0.04;
      age[slot] = 0;
      maxAge[slot] = lifeMin + nextRand() * lifeSpan;
      baseScale[slot] = scaleMin + nextRand() * scaleSpan;

      rx[slot] = nextRand() * TWO_PI;
      ry[slot] = nextRand() * TWO_PI;
      rz[slot] = nextRand() * TWO_PI;

      vrx[slot] = (nextRand() - 0.5) * spinSpan;
      vry[slot] = (nextRand() - 0.5) * spinSpan;
      vrz[slot] = (nextRand() - 0.5) * spinSpan;

      const initSc = baseScale[slot] * 0.55;
      scratchObj.position.set(px[slot], py[slot], pz[slot]);
      scratchObj.rotation.set(rx[slot], ry[slot], rz[slot]);
      if (kindIdx === 1) {
        scratchObj.scale.set(initSc * 0.85, initSc * 1.25, initSc * 0.85);
      } else {
        scratchObj.scale.set(initSc, initSc, initSc);
      }
      scratchObj.updateMatrix();
      mesh.setMatrixAt(slot, scratchObj.matrix);
      dirtyFlags[kindIdx] = 1;
    }

    flushDirtyMeshes();
    return spawnCount;
  }

  function update(dt, cameraDist) {
    if (disposed) return;

    // 远距休眠（cameraDist > 50m）：隐藏并立即跳过所有粒子迭代与 GPU 上传
    if (Number.isFinite(cameraDist) && cameraDist > WORK_PARTICLE_SLEEP_DIST) {
      sleeping = true;
      if (group.visible) group.visible = false;
      return;
    }

    sleeping = false;
    if (!group.visible) group.visible = true;

    if (activeCount === 0) return;
    if (!Number.isFinite(dt) || dt <= 0) return;

    for (let i = 0; i < capacity; i++) {
      if (active[i] === 0) continue;

      const k = kindArr[i];
      const nextAge = age[i] + dt;
      age[i] = nextAge;
      const lifeRatio = nextAge / maxAge[i];

      const g = KIND_GRAVITY[k];
      const dragFactor = Math.exp(-KIND_DRAG[k] * dt);
      vx[i] *= dragFactor;
      vz[i] *= dragFactor;

      const curVy = vy[i];
      const nextY = py[i] + curVy * dt - 0.5 * g * dt * dt;
      const nextVy = curVy - g * dt;

      px[i] += vx[i] * dt;
      py[i] = nextY;
      pz[i] += vz[i] * dt;
      vy[i] = nextVy;

      // 生命结束或回落触地：缩放到 0 隐藏并回收槽位
      if (lifeRatio >= 1 || (nextY <= groundY[i] && nextVy <= 0)) {
        active[i] = 0;
        activeCount--;
        kindCounts[k]--;
        meshes[k].setMatrixAt(i, zeroMatrix);
        dirtyFlags[k] = 1;
        continue;
      }

      rx[i] += vrx[i] * dt;
      ry[i] += vry[i] * dt;
      rz[i] += vrz[i] * dt;

      let env;
      if (lifeRatio < 0.12) {
        env = 0.55 + 0.45 * (lifeRatio / 0.12);
      } else if (lifeRatio < 0.45) {
        env = 1.0;
      } else {
        env = 1.0 - (lifeRatio - 0.45) / 0.55;
      }
      const sc = baseScale[i] * (env > 0.001 ? env : 0.001);

      scratchObj.position.set(px[i], py[i], pz[i]);
      scratchObj.rotation.set(rx[i], ry[i], rz[i]);
      if (k === 1) {
        scratchObj.scale.set(sc * 0.85, sc * 1.25, sc * 0.85);
      } else {
        scratchObj.scale.set(sc, sc, sc);
      }
      scratchObj.updateMatrix();
      meshes[k].setMatrixAt(i, scratchObj.matrix);
      dirtyFlags[k] = 1;
    }

    flushDirtyMeshes();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    active.fill(0);
    activeCount = 0;
    kindCounts.fill(0);
    dirtyFlags.fill(0);
    group.visible = false;
    for (let k = 0; k < 3; k++) {
      meshes[k].visible = false;
      meshes[k].geometry.dispose();
      meshes[k].material.dispose();
    }
  }

  function getActiveCount() {
    return activeCount;
  }

  return {
    group,
    emit,
    update,
    dispose,
    getActiveCount
  };
}
