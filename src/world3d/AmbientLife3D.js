import * as THREE from 'three';

/**
 * AmbientLife3D — 江淮村庄四季生态活态模块（纯 InstancedMesh 零 GC 对象池）
 *
 * 包含两套预分配 InstancedMesh（awake 时总 Draw Call <= 2，休眠时 0）：
 * 1. birdMesh（固定池 14 只）：轻巧折角双翼飞鸟单 BufferGeometry，绕村落与古渠上空
 *    y = 14..26m 优雅盘旋滑翔，通过绕前进轴翻滚 + 振翅缩放模拟家燕/白鹭/冬候鸟。
 * 2. ambientMesh（固定池 48 粒）：四季氛围微粒零分配切换色相、发光与运动曲线
 *    - 春：淡粉桃花/梨花瓣（微风斜飘、慢落翻滚）
 *    - 夏：暖黄绿萤火虫/夏光尘（古渠与树丛低空缓慢浮游闪烁）
 *    - 秋：金黄/赭红银杏枫叶（螺旋飘落）
 *    - 冬：轻盈洁白雪花（徐徐降落）
 *
 * 性能与渲染护栏：
 * - 所有 Object3D / Matrix4 / Color / TypedArray 构造函数一次性预分配，热循环零 GC
 * - castShadow = false, receiveShadow = false, frustumCulled = false
 * - 严守轻量材质护栏（仅使用 MeshLambertMaterial，不使用物理透射材质）
 * - cameraDist > 95m（极限拉远全景）自动零开销休眠（group.visible = false 跳过矩阵上传）
 */

export const AMBIENT_SEASONS = Object.freeze(['春', '夏', '秋', '冬']);
export const AMBIENT_SLEEP_DIST = 95;
export const AMBIENT_BIRD_COUNT = 14;
export const AMBIENT_PARTICLE_COUNT = 48;

const TWO_PI = Math.PI * 2;
const SEASON_TO_INDEX = Object.freeze({
  '春': 0,
  '夏': 1,
  '秋': 2,
  '冬': 3,
  spring: 0,
  summer: 1,
  autumn: 2,
  fall: 2,
  winter: 3
});

// 各季节活跃飞鸟数量、飞行速度系数与高度偏移（保证全季节 y 严格位于 14..26m）
const SEASON_BIRD_ACTIVE = new Uint8Array([14, 14, 10, 6]);
const SEASON_BIRD_SPEED_MUL = new Float32Array([1.0, 1.08, 0.82, 0.68]);
const SEASON_BIRD_ALT_OFFSET = new Float32Array([0.0, 0.6, 1.6, 2.2]);

// 四季飞鸟羽色表（春/夏：青黑家燕 + 白鹭；秋：大雁/苍鹭暖灰褐；冬：静谧霜灰候鸟）
const BIRD_SEASON_PALETTES = [
  [0x233447, 0xf2f6fa, 0x2d4259, 0xe8eff5],
  [0xf7fafd, 0x1f3042, 0xebf2f8, 0x2c4054],
  [0x6b5d52, 0x8c7b6b, 0xdcd4c8, 0x5c4f45],
  [0x5c6875, 0xdbe4ee, 0x768392, 0xcad5e0]
];

// 四季氛围微粒色板（春瓣/夏萤/秋叶/冬雪）
const PARTICLE_SEASON_PALETTES = [
  // 春：淡粉桃花与梨花瓣
  [0xffbdd4, 0xffd6e6, 0xfff0f6, 0xf7a6c2],
  // 夏：暖黄绿萤火虫与夏光尘
  [0xd6ff5c, 0xeeff87, 0xb8f24b, 0xffe875],
  // 秋：金黄银杏与赭红枫叶
  [0xe8a623, 0xd96624, 0xc73e20, 0xf2c94c],
  // 冬：轻盈洁白雪花
  [0xffffff, 0xf0f7ff, 0xe4f1fc, 0xf7fbff]
];

// 四季微粒材质参数（原地修改现有 MeshLambertMaterial，零重建）
const PARTICLE_EMISSIVE_HEX = new Uint32Array([0x3a1824, 0x8ec420, 0x331808, 0x4a5b6e]);
const PARTICLE_EMISSIVE_INT = new Float32Array([0.12, 0.85, 0.10, 0.26]);
const PARTICLE_OPACITY = new Float32Array([0.88, 0.92, 0.92, 0.86]);

// 飞鸟盘旋圆心锚点（覆盖村落核心、古渠中游、东西农田与南岸）
const BIRD_CENTER_ANCHORS = new Float32Array([
  0, 0,
  12, -4,
  -18, 14,
  24, -18,
  -28, -10,
  -34, 32,
  18, 18
]);

// 夏季萤火虫/夏光尘低空锚点（紧贴古渠水岸与村落林荫树丛）
const CANAL_GROVE_ANCHORS = new Float32Array([
  32, -16,
  22, -10,
  15, -4,
  9, 2,
  2, 8,
  -6, 15,
  -14, 22,
  -26, 31,
  -38, 40,
  -18, -12,
  20, 14,
  -8, -22,
  24, -2,
  -28, 6,
  6, -24,
  -20, 26
]);

/**
 * 解析季节输入：支持中文季节字面量（'春'|'夏'|'秋'|'冬'）、英文别名、
 * 二十四节气索引（0..23，含任意整数取模）或包含 season/termIndex 的对象。
 * 返回 0..3，无法识别时返回 fallbackIndex。
 */
export function resolveAmbientSeasonIndex(seasonOrTerm, fallbackIndex = 0) {
  if (seasonOrTerm === undefined || seasonOrTerm === null) {
    return fallbackIndex;
  }
  if (typeof seasonOrTerm === 'number') {
    if (!Number.isFinite(seasonOrTerm)) return fallbackIndex;
    const termIdx = ((Math.floor(seasonOrTerm) % 24) + 24) % 24;
    return Math.floor(termIdx / 6);
  }
  if (typeof seasonOrTerm === 'string') {
    const direct = SEASON_TO_INDEX[seasonOrTerm];
    if (direct !== undefined) return direct;
    const lower = SEASON_TO_INDEX[seasonOrTerm.trim().toLowerCase()];
    return lower !== undefined ? lower : fallbackIndex;
  }
  if (typeof seasonOrTerm === 'object') {
    if (seasonOrTerm.season !== undefined) {
      return resolveAmbientSeasonIndex(seasonOrTerm.season, fallbackIndex);
    }
    if (seasonOrTerm.termIndex !== undefined) {
      return resolveAmbientSeasonIndex(seasonOrTerm.termIndex, fallbackIndex);
    }
  }
  return fallbackIndex;
}

export function resolveAmbientSeason(seasonOrTerm, fallbackSeason = '春') {
  const fb = SEASON_TO_INDEX[fallbackSeason] !== undefined ? SEASON_TO_INDEX[fallbackSeason] : 0;
  return AMBIENT_SEASONS[resolveAmbientSeasonIndex(seasonOrTerm, fb)];
}

/**
 * 构建轻巧折角双翼飞鸟单 BufferGeometry（前进方向 +Z，上方 +Y，翼展 ~1.36m）
 * 包含流线鸟身、燕尾分叉与上扬再微收的折角左右翅，仅 12 个三角形。
 */
function createBirdGeometry() {
  const positions = new Float32Array([
    // 鸟身上脊左半（鼻尖 -> 背脊 -> 左肩）
    0.00, 0.02, 0.36,   0.00, 0.07, 0.04,  -0.08, 0.02, 0.05,
    // 鸟身上脊右半（鼻尖 -> 右肩 -> 背脊）
    0.00, 0.02, 0.36,   0.08, 0.02, 0.05,   0.00, 0.07, 0.04,
    // 鸟身后背左半（背脊 -> 尾根 -> 左肩）
    0.00, 0.07, 0.04,   0.00, 0.01, -0.24, -0.08, 0.02, 0.05,
    // 鸟身后背右半（背脊 -> 右肩 -> 尾根）
    0.00, 0.07, 0.04,   0.08, 0.02, 0.05,   0.00, 0.01, -0.24,
    // 分叉燕尾左羽
    0.00, 0.01, -0.20, -0.15, 0.02, -0.42,  0.00, 0.01, -0.29,
    // 分叉燕尾右羽
    0.00, 0.01, -0.20,  0.00, 0.01, -0.29,  0.15, 0.02, -0.42,
    // 右翼内段（上折翼角）
    0.06, 0.02, 0.12,   0.06, 0.01, -0.09,  0.36, 0.12, 0.04,
    0.06, 0.01, -0.09,  0.34, 0.10, -0.11,  0.36, 0.12, 0.04,
    // 右翼外段（后掠翼梢）
    0.36, 0.12, 0.04,   0.34, 0.10, -0.11,  0.68, 0.06, -0.17,
    // 左翼内段（对称上折翼角）
   -0.06, 0.02, 0.12,  -0.36, 0.12, 0.04,  -0.06, 0.01, -0.09,
   -0.06, 0.01, -0.09, -0.36, 0.12, 0.04,  -0.34, 0.10, -0.11,
    // 左翼外段（对称后掠翼梢）
   -0.36, 0.12, 0.04,  -0.68, 0.06, -0.17, -0.34, 0.10, -0.11
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 构建轻巧微弧菱形花瓣/叶片/雪片 BufferGeometry（仅 2 个三角形）
 */
function createAmbientParticleGeometry() {
  const positions = new Float32Array([
    0.00,  0.016,  0.12,  -0.09, -0.014, 0.00,   0.00,  0.016, -0.12,
    0.00,  0.016,  0.12,   0.00,  0.016, -0.12,  0.09, -0.014,  0.00
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

export class AmbientLife3D {
  /**
   * @param {{ season?: string|number, sleepDist?: number, seed?: number }} [options]
   */
  constructor(options = {}) {
    this.sleepDist =
      Number.isFinite(options.sleepDist) && options.sleepDist > 0
        ? options.sleepDist
        : AMBIENT_SLEEP_DIST;

    this.birdCapacity = AMBIENT_BIRD_COUNT;
    this.particleCapacity = AMBIENT_PARTICLE_COUNT;

    this.group = new THREE.Group();
    this.group.name = 'AmbientLife3D';

    // 预分配复用 scratch 对象（整个生命周期零每帧分配）
    this._scratchObj = new THREE.Object3D();
    this._scratchObj.rotation.order = 'YXZ';
    this._scratchColor = new THREE.Color();
    this._zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

    // 1. 盘旋飞鸟 InstancedMesh（固定池 14 只）
    const birdGeo = createBirdGeometry();
    const birdMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide
    });
    this.birdMesh = new THREE.InstancedMesh(birdGeo, birdMat, this.birdCapacity);
    this.birdMesh.name = 'AmbientLife_Birds';
    this.birdMesh.castShadow = false;
    this.birdMesh.receiveShadow = false;
    this.birdMesh.frustumCulled = false;
    this.birdMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    // 2. 四季氛围微粒 InstancedMesh（固定池 48 粒）
    const particleGeo = createAmbientParticleGeometry();
    const particleMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      emissive: 0x3a1824,
      emissiveIntensity: 0.12,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.ambientMesh = new THREE.InstancedMesh(particleGeo, particleMat, this.particleCapacity);
    this.ambientMesh.name = 'AmbientLife_Particles';
    this.ambientMesh.castShadow = false;
    this.ambientMesh.receiveShadow = false;
    this.ambientMesh.frustumCulled = false;
    this.ambientMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.group.add(this.birdMesh, this.ambientMesh);

    // 确定性 LCG 随机数状态
    this._rngState = ((options.seed ?? 0x7c31b5a9) >>> 0) || 0x7c31b5a9;

    // 预分配飞鸟轨道 TypedArray 参数池
    const bc = this.birdCapacity;
    this._birdCenterX = new Float32Array(bc);
    this._birdCenterZ = new Float32Array(bc);
    this._birdRadiusX = new Float32Array(bc);
    this._birdRadiusZ = new Float32Array(bc);
    this._birdBaseY = new Float32Array(bc);
    this._birdBobAmp = new Float32Array(bc);
    this._birdBobFreq = new Float32Array(bc);
    this._birdOmega = new Float32Array(bc);
    this._birdPhase = new Float32Array(bc);
    this._birdFlapFreq = new Float32Array(bc);
    this._birdScale = new Float32Array(bc);
    this._birdColorSlot = new Uint8Array(bc);

    // 预分配氛围微粒 TypedArray 状态池
    const pc = this.particleCapacity;
    this._pX = new Float32Array(pc);
    this._pY = new Float32Array(pc);
    this._pZ = new Float32Array(pc);
    this._pHomeX = new Float32Array(pc);
    this._pHomeZ = new Float32Array(pc);
    this._pPhase = new Float32Array(pc);
    this._pSpeed = new Float32Array(pc);
    this._pScale = new Float32Array(pc);
    this._pRadius = new Float32Array(pc);
    this._pRotX = new Float32Array(pc);
    this._pRotY = new Float32Array(pc);
    this._pRotZ = new Float32Array(pc);
    this._pSpinX = new Float32Array(pc);
    this._pSpinY = new Float32Array(pc);
    this._pSpinZ = new Float32Array(pc);
    this._pColorSlot = new Uint8Array(pc);

    this._initBirdsPool();
    this._initParticlesPool();

    this._seasonIndex = -1;
    this._activeBirds = 0;
    this._activeParticles = this.particleCapacity;
    this._sleeping = false;
    this._disposed = false;
    this._elapsed = 0;

    const initialSeasonIdx = resolveAmbientSeasonIndex(options.season, 0);
    this._applySeason(initialSeasonIdx);
    this._updateBirds(0);
    this._updateParticles(0, 0);
  }

  _nextRand() {
    this._rngState = (Math.imul(this._rngState, 1664525) + 1013904223) >>> 0;
    return this._rngState / 4294967296;
  }

  _initBirdsPool() {
    const anchorCount = BIRD_CENTER_ANCHORS.length / 2;
    for (let i = 0; i < this.birdCapacity; i++) {
      const aIdx = (i % anchorCount) * 2;
      this._birdCenterX[i] = BIRD_CENTER_ANCHORS[aIdx] + (this._nextRand() - 0.5) * 14;
      this._birdCenterZ[i] = BIRD_CENTER_ANCHORS[aIdx + 1] + (this._nextRand() - 0.5) * 14;
      this._birdRadiusX[i] = 14 + this._nextRand() * 22;
      this._birdRadiusZ[i] = 12 + this._nextRand() * 20;
      // 基准高度 14.8..22.2m，叠加振幅 0.45..0.95m 与季节偏移 0..2.2m -> 始终严格落于 14..26m
      this._birdBaseY[i] = 14.8 + this._nextRand() * 7.4;
      this._birdBobAmp[i] = 0.45 + this._nextRand() * 0.50;
      this._birdBobFreq[i] = 0.55 + this._nextRand() * 0.55;
      const dir = i % 2 === 0 ? 1 : -1;
      this._birdOmega[i] = dir * (0.14 + this._nextRand() * 0.14);
      this._birdPhase[i] = (i / this.birdCapacity) * TWO_PI + this._nextRand() * 0.45;
      this._birdFlapFreq[i] = 5.4 + this._nextRand() * 2.8;
      this._birdScale[i] = 0.85 + this._nextRand() * 0.45;
      this._birdColorSlot[i] = i % 4;
    }
  }

  _initParticlesPool() {
    const groveCount = CANAL_GROVE_ANCHORS.length / 2;
    for (let i = 0; i < this.particleCapacity; i++) {
      const gIdx = (i % groveCount) * 2;
      this._pHomeX[i] = CANAL_GROVE_ANCHORS[gIdx] + (this._nextRand() - 0.5) * 10;
      this._pHomeZ[i] = CANAL_GROVE_ANCHORS[gIdx + 1] + (this._nextRand() - 0.5) * 10;

      this._pX[i] = (this._nextRand() - 0.5) * 96;
      this._pY[i] = 0.8 + this._nextRand() * 12.6;
      this._pZ[i] = (this._nextRand() - 0.5) * 82;

      this._pPhase[i] = this._nextRand() * TWO_PI;
      this._pSpeed[i] = 0.78 + this._nextRand() * 0.56;
      this._pScale[i] = 0.78 + this._nextRand() * 0.55;
      this._pRadius[i] = 0.9 + this._nextRand() * 2.2;

      this._pRotX[i] = this._nextRand() * TWO_PI;
      this._pRotY[i] = this._nextRand() * TWO_PI;
      this._pRotZ[i] = this._nextRand() * TWO_PI;

      this._pSpinX[i] = (this._nextRand() - 0.5) * 3.2;
      this._pSpinY[i] = (this._nextRand() - 0.5) * 2.8;
      this._pSpinZ[i] = (this._nextRand() - 0.5) * 3.0;
      this._pColorSlot[i] = i % 4;
    }
  }

  /**
   * 零分配切换季节材质颜色、发光与活跃飞鸟数（不重建 Material/Geometry）
   */
  _applySeason(seasonIdx) {
    if (this._disposed) return;
    if (seasonIdx === this._seasonIndex) return;

    const prevSeason = this._seasonIndex;
    this._seasonIndex = seasonIdx;

    const birdPalette = BIRD_SEASON_PALETTES[seasonIdx];
    const activeBirds = SEASON_BIRD_ACTIVE[seasonIdx];
    this._activeBirds = activeBirds;

    for (let i = 0; i < this.birdCapacity; i++) {
      this._scratchColor.setHex(birdPalette[this._birdColorSlot[i]]);
      this.birdMesh.setColorAt(i, this._scratchColor);
      if (i >= activeBirds) {
        this.birdMesh.setMatrixAt(i, this._zeroMatrix);
      }
    }
    if (this.birdMesh.instanceColor) {
      this.birdMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.birdMesh.instanceColor.needsUpdate = true;
    }
    this.birdMesh.instanceMatrix.needsUpdate = true;

    const particlePalette = PARTICLE_SEASON_PALETTES[seasonIdx];
    const pMat = this.ambientMesh.material;
    pMat.emissive.setHex(PARTICLE_EMISSIVE_HEX[seasonIdx]);
    pMat.emissiveIntensity = PARTICLE_EMISSIVE_INT[seasonIdx];
    pMat.opacity = PARTICLE_OPACITY[seasonIdx];

    for (let i = 0; i < this.particleCapacity; i++) {
      this._scratchColor.setHex(particlePalette[this._pColorSlot[i]]);
      this.ambientMesh.setColorAt(i, this._scratchColor);
      // 从夏季低空萤火虫切回飘落型季节时，重新错落分布高度防止贴地扎堆
      if (prevSeason === 1 && seasonIdx !== 1) {
        this._pY[i] = 1.2 + (this._pPhase[i] / TWO_PI) * 12.2;
      }
    }
    if (this.ambientMesh.instanceColor) {
      this.ambientMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.ambientMesh.instanceColor.needsUpdate = true;
    }
  }

  setSeason(seasonOrTerm) {
    if (this._disposed) return AMBIENT_SEASONS[this._seasonIndex >= 0 ? this._seasonIndex : 0];
    const prevIdx = this._seasonIndex;
    const nextIdx = resolveAmbientSeasonIndex(
      seasonOrTerm,
      prevIdx >= 0 ? prevIdx : 0
    );
    this._applySeason(nextIdx);
    if (nextIdx !== prevIdx && !this._sleeping) {
      this._updateBirds(this._elapsed);
      this._updateParticles(0, this._elapsed);
    }
    return AMBIENT_SEASONS[this._seasonIndex];
  }

  _updateBirds(elapsed) {
    const sIdx = this._seasonIndex >= 0 ? this._seasonIndex : 0;
    const activeCount = this._activeBirds;
    const speedMul = SEASON_BIRD_SPEED_MUL[sIdx];
    const altOffset = SEASON_BIRD_ALT_OFFSET[sIdx];
    const obj = this._scratchObj;
    const mesh = this.birdMesh;

    for (let i = 0; i < activeCount; i++) {
      const omega = this._birdOmega[i] * speedMul;
      const theta = this._birdPhase[i] + elapsed * omega;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const rx = this._birdRadiusX[i];
      const rz = this._birdRadiusZ[i];
      const x = this._birdCenterX[i] + cosT * rx;
      const z = this._birdCenterZ[i] + sinT * rz;

      const bobFreq = this._birdBobFreq[i];
      const bobAmp = this._birdBobAmp[i];
      const bobPhase = elapsed * bobFreq + this._birdPhase[i] * 2.1;
      let y = this._birdBaseY[i] + altOffset + Math.sin(bobPhase) * bobAmp;
      if (y < 14.0) y = 14.0;
      else if (y > 26.0) y = 26.0;

      // 切线速度决定朝向，绕前进轴轻微翻滚 + 上下振翅缩放模拟滑翔/扇翅
      const vx = -sinT * rx * omega;
      const vz = cosT * rz * omega;
      const vy = Math.cos(bobPhase) * bobAmp * bobFreq;
      const horizSpeed = Math.hypot(vx, vz) || 1.0;

      const yaw = Math.atan2(vx, vz);
      const pitch = -Math.atan2(vy, horizSpeed) * 0.65;
      const bankSign = omega >= 0 ? 1 : -1;
      const roll = bankSign * (0.24 + 0.09 * Math.sin(theta * 2.0 + i));

      // 间歇振翅 + 滑翔节奏（无需修改顶点缓冲）
      const glideMod = 0.5 + 0.5 * Math.sin(elapsed * 0.72 + this._birdPhase[i] * 1.7);
      const flapCycle = Math.sin(elapsed * this._birdFlapFreq[i] + this._birdPhase[i] * 3.1);
      const baseSc = this._birdScale[i];
      const wingScaleY = baseSc * (0.96 + 0.44 * glideMod * flapCycle);

      obj.position.set(x, y, z);
      obj.rotation.set(pitch, yaw, roll);
      obj.scale.set(baseSc, wingScaleY > baseSc * 0.45 ? wingScaleY : baseSc * 0.45, baseSc);
      obj.updateMatrix();
      mesh.setMatrixAt(i, obj.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  }

  _updateParticles(dt, elapsed) {
    const sIdx = this._seasonIndex >= 0 ? this._seasonIndex : 0;
    const obj = this._scratchObj;
    const mesh = this.ambientMesh;
    const count = this.particleCapacity;

    if (sIdx === 1) {
      // 夏：暖黄绿萤火虫/夏光尘，沿古渠与村落树丛低空缓慢浮游闪烁
      for (let i = 0; i < count; i++) {
        const ph = this._pPhase[i];
        const spd = this._pSpeed[i];
        const rad = this._pRadius[i];
        const t = elapsed * spd;

        const x = this._pHomeX[i] + Math.sin(t * 0.55 + ph) * rad + Math.cos(t * 0.27 + ph * 1.9) * (rad * 0.45);
        const z = this._pHomeZ[i] + Math.cos(t * 0.48 + ph * 1.3) * rad + Math.sin(t * 0.31 + ph * 0.7) * (rad * 0.45);
        const y = 0.95 + (ph / TWO_PI) * 2.85 + Math.sin(t * 0.95 + ph * 2.3) * 0.52;

        this._pX[i] = x;
        this._pY[i] = y;
        this._pZ[i] = z;

        // 柔和微弱闪烁脉冲
        const twinkle = 0.52 + 0.48 * Math.sin(elapsed * (2.2 + spd * 1.4) + ph * 3.7);
        const sc = this._pScale[i] * (0.34 + 0.52 * twinkle);

        obj.position.set(x, y, z);
        obj.rotation.set(t * 0.4, t * 0.7 + ph, 0);
        obj.scale.set(sc, sc, sc);
        obj.updateMatrix();
        mesh.setMatrixAt(i, obj.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      return;
    }

    // 飘落型季节：0 春花瓣 / 2 秋落叶 / 3 冬雪花
    for (let i = 0; i < count; i++) {
      const ph = this._pPhase[i];
      const spd = this._pSpeed[i];
      const sc = this._pScale[i];

      let x = this._pX[i];
      let y = this._pY[i];
      let z = this._pZ[i];

      if (sIdx === 0) {
        // 春：微风斜飘、慢落轻旋花瓣
        const flutter = Math.sin(elapsed * 1.65 + ph);
        x += (0.95 * spd + flutter * 0.45) * dt;
        z += (0.42 * spd + Math.cos(elapsed * 1.25 + ph) * 0.32) * dt;
        y -= (0.52 * spd) * dt;

        this._pRotX[i] += this._pSpinX[i] * 0.75 * dt;
        this._pRotY[i] += this._pSpinY[i] * 0.85 * dt;
        this._pRotZ[i] += this._pSpinZ[i] * 0.70 * dt;
      } else if (sIdx === 2) {
        // 秋：银杏/枫叶螺旋飘落
        const swirlAngle = elapsed * (1.8 + spd * 0.65) + ph;
        const swirlR = this._pRadius[i] * 0.62;
        x += (0.38 * spd + Math.cos(swirlAngle) * swirlR) * dt;
        z += (-0.28 * spd + Math.sin(swirlAngle) * swirlR) * dt;
        y -= (0.88 * spd) * dt;

        this._pRotX[i] += this._pSpinX[i] * 1.25 * dt;
        this._pRotY[i] += (1.9 + spd) * dt;
        this._pRotZ[i] += this._pSpinZ[i] * 1.15 * dt;
      } else {
        // 冬：轻盈雪花徐徐降落
        x += (Math.sin(elapsed * 0.9 + ph) * 0.42 - 0.18 * spd) * dt;
        z += (Math.cos(elapsed * 0.75 + ph * 1.4) * 0.35 + 0.12 * spd) * dt;
        y -= (0.72 * spd) * dt;

        this._pRotX[i] += this._pSpinX[i] * 0.35 * dt;
        this._pRotY[i] += this._pSpinY[i] * 0.45 * dt;
        this._pRotZ[i] += this._pSpinZ[i] * 0.35 * dt;
      }

      // 村落视野范围平滑循环回卷
      if (x > 54) x -= 108;
      else if (x < -54) x += 108;
      if (z > 46) z -= 92;
      else if (z < -46) z += 92;
      if (y < 0.45) {
        y = 11.4 + (ph / TWO_PI) * 3.4;
      }

      this._pX[i] = x;
      this._pY[i] = y;
      this._pZ[i] = z;

      obj.position.set(x, y, z);
      obj.rotation.set(this._pRotX[i], this._pRotY[i], this._pRotZ[i]);

      if (sIdx === 0) {
        obj.scale.set(sc * 0.95, sc * 0.28, sc * 0.72);
      } else if (sIdx === 2) {
        obj.scale.set(sc * 1.22, sc * 0.24, sc * 0.96);
      } else {
        obj.scale.set(sc * 0.76, sc * 0.40, sc * 0.76);
      }
      obj.updateMatrix();
      mesh.setMatrixAt(i, obj.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * 每帧零 GC 推进四季生态
   * @param {number} dt 帧间隔秒数
   * @param {number} elapsed 累计运行秒数
   * @param {string|number|object} [season] 季节（'春'|'夏'|'秋'|'冬'）或节气索引 termIndex
   * @param {number} [cameraDist] 当前相机距焦点距离（> sleepDist 时静默休眠）
   */
  update(dt, elapsed, season, cameraDist) {
    if (this._disposed) return;

    // 极限拉远全景（cameraDist > 95m）：零开销静默休眠，跳过所有矩阵更新与上传
    if (Number.isFinite(cameraDist) && cameraDist > this.sleepDist) {
      this._sleeping = true;
      if (this.group.visible) {
        this.group.visible = false;
      }
      return;
    }

    this._sleeping = false;
    if (!this.group.visible) {
      this.group.visible = true;
    }

    const safeDt = Number.isFinite(dt) && dt > 0 ? (dt > 0.25 ? 0.25 : dt) : 0;
    let safeElapsed;
    if (Number.isFinite(elapsed)) {
      safeElapsed = elapsed;
      this._elapsed = elapsed;
    } else {
      this._elapsed += safeDt;
      safeElapsed = this._elapsed;
    }

    const targetSeasonIdx = resolveAmbientSeasonIndex(
      season,
      this._seasonIndex >= 0 ? this._seasonIndex : 0
    );
    if (targetSeasonIdx !== this._seasonIndex) {
      this._applySeason(targetSeasonIdx);
    }

    this._updateBirds(safeElapsed);
    this._updateParticles(safeDt, safeElapsed);
  }

  /**
   * 返回当前生态运行统计快照
   */
  getStats() {
    const isOff = this._disposed || this._sleeping;
    const activeBirds = isOff ? 0 : this._activeBirds;
    const activeParticles = isOff ? 0 : this._activeParticles;
    const drawCalls = isOff ? 0 : (activeBirds > 0 ? 1 : 0) + (activeParticles > 0 ? 1 : 0);
    return {
      activeBirds,
      activeParticles,
      season: AMBIENT_SEASONS[this._seasonIndex >= 0 ? this._seasonIndex : 0],
      sleeping: this._sleeping,
      drawCalls
    };
  }

  /**
   * 安全释放自有几何与材质（幂等）
   */
  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._sleeping = false;
    this._activeBirds = 0;
    this._activeParticles = 0;
    this.group.visible = false;

    this.birdMesh.visible = false;
    this.birdMesh.geometry.dispose();
    this.birdMesh.material.dispose();

    this.ambientMesh.visible = false;
    this.ambientMesh.geometry.dispose();
    this.ambientMesh.material.dispose();
  }
}
