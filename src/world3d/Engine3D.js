import * as THREE from 'three';
import { createMaterialLibrary } from './TextureFactory.js';
import {
  WORLD_BOUNDS,
  GRID_CELL,
  GRID_BOUNDS,
  getTerrainHeight,
  getTerrainZone,
  gridToWorld,
  worldToGrid,
  getOrientedFootprint
} from '../data/terrainMath.js';
import { BUILDING_CATALOG } from '../data/buildingCatalog.js';
import { validatePlacement, findNearestValidSpot, findRoadCommutePath } from '../engine/gridSystem.js';
import {
  buildWorldTerrainAndFoliage,
  buildRoadsGroup,
  getEntityWorldPos
} from './TerrainAndFoliage.js';
import { buildNodeGroup, buildGhostGroup } from './BuildingModels.js';
import { VillagerAnimator } from './VillagerAnimator.js';
import { createWorkParticlesSystem } from './WorkParticles3D.js';
import { isCanalUnlocked } from '../engine/simulation.js';
import { isWinterTerm, getSolarTerm } from '../data/solarTerms.js';

let _interiorScenesModule = null;
let _interiorScenesPromise = null;

export function loadInteriorScenesModule() {
  if (_interiorScenesModule) {
    return Promise.resolve(_interiorScenesModule);
  }
  if (!_interiorScenesPromise) {
    _interiorScenesPromise = import('./InteriorScenes.js')
      .then((mod) => {
        if (!mod || typeof mod.createInteriorScene !== 'function') {
          throw new Error('InteriorScenes module missing createInteriorScene');
        }
        _interiorScenesModule = mod;
        return mod;
      })
      .catch((err) => {
        _interiorScenesPromise = null;
        throw err;
      });
  }
  return _interiorScenesPromise;
}

// Three.js 主引擎：支持桌面键鼠 + 手机原生多点触控（1:1 贴地平移、惯性滑行、软边界回弹、
// 双指防误触捏合/旋转/俯仰、零重建 3D 选中与反馈粒子、四季动态光照与天气、无穿墙室内剖面相机）

const OVERSCROLL = 5.5;
const EDGE_RESIST = 0.3;
const INTERIOR_MIN_YAW = 0.15;
const INTERIOR_MAX_YAW = 1.42;
const INTERIOR_MIN_PITCH = 0.34;
const INTERIOR_MAX_PITCH = 1.06;

const BURST_POOL_SIZE = 48;
const BURST_EMIT_COUNT = 14;
const WEATHER_COUNT = 160;
const SMOKE_POOL_SIZE = 16;

// 10× 全景高空拉远降频阈值（镜头距离超过 85m 时对远距微观装饰隔帧更新）
export const FAR_PANORAMA_DIST = 85;

// 模块级复用 scratch 对象，消除每帧热循环（鸭群曲线采样、烟囱位置、标签投影）堆分配
const _duckPt = new THREE.Vector3();
const _duckTan = new THREE.Vector3();
const _smokePosScratch = new THREE.Vector3();
const _projScratch = new THREE.Vector3();
const _projOut = { x: 0, y: 0 };

let _activeWorld3D = null;

const BURST_PALETTES = {
  harvest: [0xffd447, 0xffb703, 0xfff3b0],
  upgrade: [0xffd447, 0xd93829, 0xff7b47],
  water:   [0x4fc3f7, 0x81d4fa, 0xe1f5fe],
  manure:  [0x4caf50, 0x81c784, 0xc8e6c9],
  work:    [0xfff3d6, 0xffe0a3, 0xf7c873]
};

const SEASON_THEMES = {
  '春': {
    bg: 0xe2eef2, fogDens: 0.0022,
    hemiSky: 0xf4f9ff, hemiGround: 0x837252, hemiInt: 0.96,
    sunCol: 0xfff3dc, sunInt: 2.02,
    grass: 0xdff5be, foliageDeep: 0x457539, foliageMid: 0x629648, foliageWillow: 0x8cc25a
  },
  '夏': {
    bg: 0xcce4f5, fogDens: 0.0021,
    hemiSky: 0xe6f4ff, hemiGround: 0x726845, hemiInt: 0.95,
    sunCol: 0xfff6e0, sunInt: 2.15,
    grass: 0xf4fce8, foliageDeep: 0x3b6633, foliageMid: 0x527f3f, foliageWillow: 0x6f994d
  },
  '秋': {
    bg: 0xecdcc4, fogDens: 0.0024,
    hemiSky: 0xfff1dc, hemiGround: 0x8c6e46, hemiInt: 0.92,
    sunCol: 0xffe0a8, sunInt: 1.98,
    grass: 0xead096, foliageDeep: 0x9c6a2b, foliageMid: 0xd28b2c, foliageWillow: 0xd9a83c
  },
  '冬': {
    bg: 0xd8e3ec, fogDens: 0.0027,
    hemiSky: 0xe6eff8, hemiGround: 0x82898f, hemiInt: 0.88,
    sunCol: 0xf0f5ff, sunInt: 1.65,
    grass: 0xdce6ee, foliageDeep: 0x556b58, foliageMid: 0x758578, foliageWillow: 0x9aa49c
  }
};

function createFallbackParticleSprite() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRainStreakSprite() {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.strokeStyle = 'rgba(220,242,255,0.92)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(21, 6);
  ctx.lineTo(11, 58);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFallbackGridTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);
  ctx.strokeStyle = 'rgba(246, 224, 152, 0.82)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 62, 62);
  ctx.fillStyle = 'rgba(255, 244, 200, 0.9)';
  ctx.fillRect(0, 0, 5, 5);
  ctx.fillRect(59, 0, 5, 5);
  ctx.fillRect(0, 59, 5, 5);
  ctx.fillRect(59, 59, 5, 5);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

const VILLAGER_HOVER_THROTTLE_MS = 80;

/**
 * 递归沿父链查找带 userData.villagerId 的社员根节点（供 3D Raycaster 拾取与悬停复用）
 */
export function findVillagerRootFromObject(obj) {
  let cur = obj;
  while (cur) {
    if (cur.userData && cur.userData.villagerId) {
      return { villagerId: cur.userData.villagerId, root: cur };
    }
    cur = cur.parent;
  }
  return null;
}

export class FarmWorld3D {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks || {};

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.mats = createMaterialLibrary();
    this.sharedMaterials = new Set();
    this._collectSharedMaterials();

    this._particleTex = (this.mats.textures && this.mats.textures.particleSprite) || createFallbackParticleSprite();
    this._rainStreakTex = createRainStreakSprite();

    // 不可见命中盒共享材质（hitRoot 不加入场景，0 GPU 开销）
    this.hitMat = new THREE.MeshBasicMaterial();
    this.sharedMaterials.add(this.hitMat);

    // ===== 室外大世界场景 =====
    this.outdoorScene = new THREE.Scene();
    this.outdoorScene.background = new THREE.Color(0xdbe8ef);
    this.outdoorScene.fog = new THREE.FogExp2(0xdbe8ef, 0.0022);

    this.hemiLight = new THREE.HemisphereLight(0xeef6ff, 0x7c6a4d, 0.92);
    this.outdoorScene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.0);
    this.sunLight.position.set(56, 78, 42);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const sd = 62;
    this.sunLight.shadow.camera.left = -sd;
    this.sunLight.shadow.camera.right = sd;
    this.sunLight.shadow.camera.top = sd;
    this.sunLight.shadow.camera.bottom = -sd;
    this.sunLight.shadow.bias = -0.0005;
    this.outdoorScene.add(this.sunLight);
    this.outdoorScene.add(this.sunLight.target);
    this._lastShadowCenter = { x: 0, z: 0 };

    this.worldRoot = new THREE.Group();
    this.outdoorScene.add(this.worldRoot);
    this.roadsRoot = new THREE.Group();
    this.outdoorScene.add(this.roadsRoot);
    this.nodesRoot = new THREE.Group();
    this.outdoorScene.add(this.nodesRoot);

    // 离线射线检测命中盒（不加入渲染场景树）
    this.hitRoot = new THREE.Group();
    this.interiorHitRoot = new THREE.Group();

    // 零重建 3D 选中环、悬停环、点击波纹、粒子特效层
    this.fxRoot = new THREE.Group();
    this.outdoorScene.add(this.fxRoot);

    // 2m 建造微网格、3D 虚影、占地底框与光环预览层（仅建造/搬迁/拆路模式显示）
    this.buildOverlayRoot = new THREE.Group();
    this.buildOverlayRoot.visible = false;
    this.outdoorScene.add(this.buildOverlayRoot);

    // 动态实体世界坐标映射（彻底解除静态 NODE_WORLD_POS 锁死）
    this.entityPosMap = new Map();
    this._lastState = null;

    // 季节 & 生态可选引用（兼容特性检测）
    this.blossomGroup = null;
    this.snowCapGroup = null;
    this.canalDucks = [];
    this.canalCurve = null;

    this.selectedTileId = null;
    this.selectedVillagerId = null;
    this._selectedVillagerRef = null;
    this._hoveredVillagerId = null;
    this._lastVillagerHoverTs = 0;
    this._lightTarget = null;
    this._lightInitialized = false;
    this.weatherMode = 'none';

    this._initSelectionAndHoverRings();
    this._initTapRipples();
    this._initBurstPool();
    this._initWeatherPoints();
    this._initChimneySmoke();
    this._initBuildOverlay();

    this.camera = new THREE.PerspectiveCamera(40, 1.6, 0.4, 650);

    // 手机单指操作模式：'pan'（单指拖动大地图）| 'orbit'（单指绕屏幕中心旋转）
    this.touchOneFingerMode = 'pan';

    const isPortrait = window.innerWidth < window.innerHeight;
    this.outdoorCam = {
      yaw: 0.42, targetYaw: 0.42,
      pitch: 0.62, targetPitch: 0.62,
      dist: isPortrait ? 44 : 36, targetDist: isPortrait ? 44 : 36,
      tx: -6, ty: 0.2, tz: 2,
      targetTx: -6, targetTy: 0.2, targetTz: 2
    };

    // 惯性滑行速度与指针状态
    this.vel = { tx: 0, tz: 0, yaw: 0 };
    this._pointerCount = 0;
    this._lastMoveTs = 0;

    // 场景模式：'outdoor' | 'build' | 'move' | 'road_erase' | 'interior'
    this.mode = 'outdoor';
    this._placement = null;
    this._placementStateRef = null;
    this._ghostFollowCenter = false;

    // 室内 3D 剖面场景状态与相机
    this.interiorTileId = null;
    this.interiorScene = null;
    this.interiorHotspots = [];
    this._interiorActionGroups = new Map();
    this._interiorActionList = [];
    this._hoveredInteriorId = null;
    this.interiorLoadSeq = 0;
    this.interiorLoading = false;
    this.interiorCam = {
      yaw: 0.68, targetYaw: 0.68,
      pitch: 0.56, targetPitch: 0.56,
      dist: isPortrait ? 19.5 : 15.5, targetDist: isPortrait ? 19.5 : 15.5,
      tx: 0, ty: 1.4, tz: 0
    };

    this.animRefs = this._createEmptyAnimRefs();
    this.villagerAnimator = new VillagerAnimator();
    this.workParticles = createWorkParticlesSystem(96);
    this.outdoorScene.add(this.workParticles.group);
    this._villagerHooks = {
      onWorkImpact: (ev) => {
        if (ev && this.workParticles) this.workParticles.emit(ev.kind, ev.x, ev.y, ev.z);
      }
    };
    this.lastCanalState = null;
    this.lastEntityLayoutSig = null;
    this.lastRoadsSig = null;
    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();
    this.keys = new Set();

    // 复用临时对象与远距降频计数，避免每帧 GC
    this._tmpVec = new THREE.Vector3();
    this._tmpVec2 = new THREE.Vector3();
    this._tmpDummy = new THREE.Object3D();
    this._tmpColor = new THREE.Color();
    this._groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._villagerRayHits = [];
    this._villagerWorldPos = new THREE.Vector3();
    this._villagerHeadPos = new THREE.Vector3();
    this._tmpVillagerMatch = { villagerId: null, root: null, hit: null };
    this._villagerHoverPayload = { villagerId: null, screenX: 0, screenY: 0 };
    this._frameCount = 0;
    this._smokeSkippedDt = 0;
    this._weatherSkippedDt = 0;

    this._bindControls();
    this._onResize();
    window.addEventListener('resize', () => this._onResize());
    this._registerRenderBudgetHook();
  }

  _registerRenderBudgetHook() {
    _activeWorld3D = this;
    if (typeof window === 'undefined') return;
    const desc = Object.getOwnPropertyDescriptor(window, '__farm3dStats');
    if (desc && !desc.configurable) return;
    Object.defineProperty(window, '__farm3dStats', {
      value: function farm3dRenderBudgetStats() {
        return _activeWorld3D ? _activeWorld3D.getRenderBudgetStats() : null;
      },
      writable: false,
      enumerable: true,
      configurable: true
    });
  }

  /**
   * 轻量渲染预算诊断快照（供近景/远景 Draw Call 与三角形审计采集）
   */
  getRenderBudgetStats() {
    const info = this.renderer && this.renderer.info;
    const renderInfo = info && info.render;
    const memInfo = info && info.memory;
    const isInterior = this.mode === 'interior' && Boolean(this.interiorScene);
    const activeCam = isInterior ? this.interiorCam : this.outdoorCam;
    const villagers = this.animRefs && this.animRefs.villagers;
    const shadowMap = this.renderer && this.renderer.shadowMap;
    return {
      calls: renderInfo && Number.isFinite(renderInfo.calls) ? renderInfo.calls : 0,
      triangles: renderInfo && Number.isFinite(renderInfo.triangles) ? renderInfo.triangles : 0,
      geometries: memInfo && Number.isFinite(memInfo.geometries) ? memInfo.geometries : 0,
      textures: memInfo && Number.isFinite(memInfo.textures) ? memInfo.textures : 0,
      cameraDist: activeCam && Number.isFinite(activeCam.dist) ? activeCam.dist : 0,
      villagerCount: Array.isArray(villagers) ? villagers.length : 0,
      shadowAutoUpdate: Boolean(shadowMap && shadowMap.autoUpdate)
    };
  }

  _collectSharedMaterials() {
    for (const val of Object.values(this.mats)) {
      if (!val) continue;
      if (val.isMaterial) {
        this.sharedMaterials.add(val);
      } else if (Array.isArray(val)) {
        for (const item of val) {
          if (item && item.isMaterial) this.sharedMaterials.add(item);
        }
      }
    }
  }

  _createEmptyAnimRefs() {
    return {
      flags: [],
      villagers: [],
      drones: [],
      cropMeshes: [],
      animals: [],
      chimneys: [],
      readyIcons: []
    };
  }

  disposeGroup(group) {
    if (!group) return;
    group.traverse((obj) => {
      // Three.js Sprite 共享全局内部 quad BufferGeometry，以及共享社员几何体，切勿 dispose
      if (
        obj.geometry &&
        !obj.isSprite &&
        !(obj.geometry.userData && (obj.geometry.userData.shared || obj.geometry.userData.sharedVillagerGeo))
      ) {
        obj.geometry.dispose();
      }
      if (obj.material) {
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of list) {
          if (!m || this.sharedMaterials.has(m) || m.userData?.sharedVillagerMat) continue;
          const texKeys = ['map', 'bumpMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'alphaMap'];
          let hasSharedVillagerTex = false;
          for (const k of texKeys) {
            const tex = m[k];
            if (tex && tex.userData?.sharedVillagerTex) {
              hasSharedVillagerTex = true;
              break;
            }
          }
          if (!hasSharedVillagerTex) {
            m.dispose();
          }
        }
      }
    });
    while (group.children.length) {
      group.remove(group.children[0]);
    }
  }

  _initSelectionAndHoverRings() {
    // 持久脉动选中环（零重建切换）
    const selGroup = new THREE.Group();
    const outerGeo = new THREE.RingGeometry(0.92, 1.03, 48);
    outerGeo.rotateX(-Math.PI / 2);
    this._selRingMat = new THREE.MeshBasicMaterial({
      color: 0xd93829,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const outerMesh = new THREE.Mesh(outerGeo, this._selRingMat);
    outerMesh.renderOrder = 2;
    selGroup.add(outerMesh);

    const innerGeo = new THREE.RingGeometry(0.83, 0.92, 48);
    innerGeo.rotateX(-Math.PI / 2);
    this._selInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const innerMesh = new THREE.Mesh(innerGeo, this._selInnerMat);
    innerMesh.position.y = -0.01;
    innerMesh.renderOrder = 1;
    selGroup.add(innerMesh);

    selGroup.visible = false;
    selGroup.userData.baseR = 5;
    this.selectionRing = selGroup;
    this.fxRoot.add(this.selectionRing);

    // 桌面端轻量悬停金环
    const hoverGeo = new THREE.RingGeometry(0.95, 1.03, 40);
    hoverGeo.rotateX(-Math.PI / 2);
    this._hoverRingMat = new THREE.MeshBasicMaterial({
      color: 0xf4c553,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.hoverRing = new THREE.Mesh(hoverGeo, this._hoverRingMat);
    this.hoverRing.visible = false;
    this.hoverRing.renderOrder = 1;
    this.fxRoot.add(this.hoverRing);

    // 社员脚下温和选中光环（零重建、跟随通勤社员实时移动）
    const vSelGroup = new THREE.Group();
    const vOuterGeo = new THREE.RingGeometry(0.46, 0.58, 36);
    vOuterGeo.rotateX(-Math.PI / 2);
    this._villagerSelOuterMat = new THREE.MeshBasicMaterial({
      color: 0xd93829,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const vOuterMesh = new THREE.Mesh(vOuterGeo, this._villagerSelOuterMat);
    vOuterMesh.renderOrder = 2;
    vSelGroup.add(vOuterMesh);

    const vInnerGeo = new THREE.RingGeometry(0.30, 0.46, 36);
    vInnerGeo.rotateX(-Math.PI / 2);
    this._villagerSelInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const vInnerMesh = new THREE.Mesh(vInnerGeo, this._villagerSelInnerMat);
    vInnerMesh.position.y = -0.008;
    vInnerMesh.renderOrder = 1;
    vSelGroup.add(vInnerMesh);

    vSelGroup.visible = false;
    this.villagerSelectionRing = vSelGroup;
    this.fxRoot.add(this.villagerSelectionRing);
  }

  _initTapRipples() {
    this.tapRipples = [];
    this._rippleCursor = 0;
    const geo = new THREE.RingGeometry(0.76, 1.0, 32);
    geo.rotateX(-Math.PI / 2);
    geo.userData.shared = true;
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffdf7e,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.fxRoot.add(mesh);
      this.tapRipples.push({ mesh, mat, age: 1, maxAge: 0.46, startR: 0.5, endR: 3.4 });
    }
  }

  _initBurstPool() {
    const geo = new THREE.OctahedronGeometry(0.19, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.burstMesh = new THREE.InstancedMesh(geo, mat, BURST_POOL_SIZE);
    this.burstMesh.castShadow = false;
    this.burstMesh.receiveShadow = false;
    this.burstMesh.frustumCulled = false;

    this._burstSlots = [];
    this._burstCursor = 0;
    this._burstDirty = false;
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < BURST_POOL_SIZE; i++) {
      this.burstMesh.setMatrixAt(i, zeroMat);
      this.burstMesh.setColorAt(i, white);
      this._burstSlots.push({
        active: false,
        age: 1,
        maxAge: 0.85,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        rot: 0, rotSpeed: 0, baseScale: 1
      });
    }
    this.burstMesh.instanceMatrix.needsUpdate = true;
    if (this.burstMesh.instanceColor) this.burstMesh.instanceColor.needsUpdate = true;
    this.fxRoot.add(this.burstMesh);
  }

  _initWeatherPoints() {
    const positions = new Float32Array(WEATHER_COUNT * 3);
    this.weatherMeta = [];
    for (let i = 0; i < WEATHER_COUNT; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 110;
      positions[i * 3 + 1] = 0.8 + Math.random() * 25;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 110;
      this.weatherMeta.push({
        phase: Math.random() * Math.PI * 2,
        speed: 0.8 + Math.random() * 0.45,
        driftX: (Math.random() - 0.5) * 1.4,
        driftZ: (Math.random() - 0.5) * 1.2
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.weatherMat = new THREE.PointsMaterial({
      size: 0.55,
      map: this._particleTex,
      color: 0xf8bfd0,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      sizeAttenuation: true
    });
    this.weatherPoints = new THREE.Points(geo, this.weatherMat);
    this.weatherPoints.frustumCulled = false;
    this.weatherPoints.visible = false;
    this.outdoorScene.add(this.weatherPoints);
  }

  _initChimneySmoke() {
    this.smokeGroup = new THREE.Group();
    this.smokePuffs = [];
    this._smokeTimer = 0;
    this._smokeChimneyIdx = 0;
    this._smokeCursor = 0;
    for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this._particleTex,
        color: 0xf3efe6,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.smokeGroup.add(sprite);
      this.smokePuffs.push({
        sprite, mat,
        active: false,
        age: 1, maxAge: 3.4,
        x: 0, y: 0, z: 0,
        vx: 0.45, vy: 0.85, vz: 0.16,
        phase: Math.random() * Math.PI * 2
      });
    }
    this.outdoorScene.add(this.smokeGroup);
  }

  _isPlacementMode() {
    return this.mode === 'build' || this.mode === 'move' || this.mode === 'road_erase';
  }

  _recenterBuildGrid(worldX, worldZ, force = false) {
    if (!this.gridPlane || !this.gridPlane.geometry) return;
    if (
      !force &&
      this._gridInitialized &&
      Math.hypot(worldX - this._gridCenter.x, worldZ - this._gridCenter.z) <= 12
    ) {
      return;
    }
    const snapX = Math.round(worldX / GRID_CELL) * GRID_CELL;
    const snapZ = Math.round(worldZ / GRID_CELL) * GRID_CELL;
    this._gridCenter.x = snapX;
    this._gridCenter.z = snapZ;
    this._gridInitialized = true;

    this.gridPlane.position.set(snapX, 0, snapZ);
    const posAttr = this.gridPlane.geometry.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const lx = posAttr.getX(i);
      const lz = posAttr.getZ(i);
      posAttr.setY(i, getTerrainHeight(snapX + lx, snapZ + lz) + 0.10);
    }
    posAttr.needsUpdate = true;
    this.gridPlane.geometry.computeBoundingSphere();
  }

  _initBuildOverlay() {
    // 虚影共享材质（优先采用 TextureFactory 提供的标准材质）
    this._ghostValidMat = this.mats.ghostValid || new THREE.MeshStandardMaterial({
      color: 0x38b86a,
      transparent: true,
      opacity: 0.56,
      depthWrite: false
    });
    this._ghostInvalidMat = this.mats.ghostInvalid || new THREE.MeshStandardMaterial({
      color: 0xd93829,
      transparent: true,
      opacity: 0.56,
      depthWrite: false
    });
    this.sharedMaterials.add(this._ghostValidMat);
    this.sharedMaterials.add(this._ghostInvalidMat);

    // 1. 局部跟随式 64m×64m（32×32 格）2m 微网格光环，自动吸附 2m 格线并贴合全图任意地形起伏
    let gridMat;
    if (this.mats.gridOverlay && this.mats.gridOverlay.isMaterial) {
      gridMat = this.mats.gridOverlay;
      if (gridMat.map) {
        gridMat.map.wrapS = THREE.RepeatWrapping;
        gridMat.map.wrapT = THREE.RepeatWrapping;
        gridMat.map.repeat.set(32, 32);
        gridMat.map.needsUpdate = true;
      }
      gridMat.transparent = true;
      gridMat.opacity = 0.42;
      gridMat.depthWrite = false;
      gridMat.side = THREE.DoubleSide;
      gridMat.polygonOffset = true;
      gridMat.polygonOffsetFactor = -1;
      gridMat.polygonOffsetUnits = -1;
    } else {
      const gridTex = (this.mats.gridOverlay && this.mats.gridOverlay.isTexture)
        ? this.mats.gridOverlay
        : (this.mats.textures && this.mats.textures.gridOverlay) || createFallbackGridTexture();
      gridTex.wrapS = THREE.RepeatWrapping;
      gridTex.wrapT = THREE.RepeatWrapping;
      gridTex.repeat.set(32, 32);
      gridTex.needsUpdate = true;
      gridMat = new THREE.MeshBasicMaterial({
        map: gridTex,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      });
    }
    this.sharedMaterials.add(gridMat);

    const gridGeo = new THREE.PlaneGeometry(64, 64, 32, 32);
    gridGeo.rotateX(-Math.PI / 2);

    this.gridPlane = new THREE.Mesh(gridGeo, gridMat);
    this.gridPlane.renderOrder = 2;
    this.gridPlane.castShadow = false;
    this.gridPlane.receiveShadow = false;
    this.buildOverlayRoot.add(this.gridPlane);

    this._gridCenter = { x: 0, z: 0 };
    this._gridInitialized = false;
    this._recenterBuildGrid(0, 0, true);

    // 2. 3D 建造虚影容器（外层定世界坐标与朝向，内层轻柔悬浮动画）
    this.ghostGroup = new THREE.Group();
    this.ghostModelContainer = new THREE.Group();
    this.ghostGroup.add(this.ghostModelContainer);
    this.buildOverlayRoot.add(this.ghostGroup);

    // 3. 锐利发光占地底框（fw×2m × fd×2m，四边实体边框 + 半透内填）
    this.ghostFootprint = new THREE.Group();
    const unitPlane = new THREE.PlaneGeometry(1, 1);
    unitPlane.rotateX(-Math.PI / 2);
    unitPlane.userData.shared = true;

    this._fpFillMat = new THREE.MeshBasicMaterial({
      color: 0x38b86a,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this._fpBorderMat = new THREE.MeshBasicMaterial({
      color: 0x52eb8f,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.sharedMaterials.add(this._fpFillMat);
    this.sharedMaterials.add(this._fpBorderMat);

    this._fpFill = new THREE.Mesh(unitPlane, this._fpFillMat);
    this._fpFill.renderOrder = 3;
    this.ghostFootprint.add(this._fpFill);

    this._fpBorders = {
      n: new THREE.Mesh(unitPlane, this._fpBorderMat),
      s: new THREE.Mesh(unitPlane, this._fpBorderMat),
      w: new THREE.Mesh(unitPlane, this._fpBorderMat),
      e: new THREE.Mesh(unitPlane, this._fpBorderMat)
    };
    for (const bar of Object.values(this._fpBorders)) {
      bar.renderOrder = 4;
      bar.position.y = 0.01;
      this.ghostFootprint.add(bar);
    }
    this.buildOverlayRoot.add(this.ghostFootprint);

    // 4. 实时空间加成光环（水井/粮仓/畜圈/农技站/晒谷场覆盖半径）
    this.ghostAuraRing = new THREE.Group();
    const auraDiscGeo = new THREE.CircleGeometry(1, 56);
    auraDiscGeo.rotateX(-Math.PI / 2);
    this._auraDiscMat = new THREE.MeshBasicMaterial({
      color: 0x2a7ea6,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const auraDisc = new THREE.Mesh(auraDiscGeo, this._auraDiscMat);
    auraDisc.renderOrder = 3;
    this.ghostAuraRing.add(auraDisc);

    const auraEdgeGeo = new THREE.RingGeometry(0.955, 1.0, 64);
    auraEdgeGeo.rotateX(-Math.PI / 2);
    this._auraRingMat = new THREE.MeshBasicMaterial({
      color: 0x2a7ea6,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const auraEdge = new THREE.Mesh(auraEdgeGeo, this._auraRingMat);
    auraEdge.position.y = 0.01;
    auraEdge.renderOrder = 4;
    this.ghostAuraRing.add(auraEdge);

    this.ghostAuraRing.visible = false;
    this.ghostAuraRing.userData.baseR = 12;
    this.buildOverlayRoot.add(this.ghostAuraRing);
  }

  _hasRoadAt(state, gx, gz) {
    if (!state || !state.roads) return false;
    if (Array.isArray(state.roads)) {
      return state.roads.some((r) => r && r.gx === gx && r.gz === gz);
    }
    if (typeof state.roads === 'object') {
      return Boolean(state.roads[`${gx},${gz}`]);
    }
    return false;
  }

  _clampGridForFootprint(gx, gz, fw, fd) {
    const minGx = GRID_BOUNDS.minGx;
    const maxGx = Math.max(minGx, GRID_BOUNDS.maxGx - fw + 1);
    const minGz = GRID_BOUNDS.minGz;
    const maxGz = Math.max(minGz, GRID_BOUNDS.maxGz - fd + 1);
    return {
      gx: clamp(Math.round(gx), minGx, maxGx),
      gz: clamp(Math.round(gz), minGz, maxGz)
    };
  }

  _buildPreviewMesh(catalogItem, isRoadErase = false) {
    this.disposeGroup(this.ghostModelContainer);
    this.ghostModelContainer.position.set(0, 0, 0);

    if (isRoadErase) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.24, 1.92), this._ghostInvalidMat);
      slab.position.y = 0.14;
      slab.castShadow = false;
      slab.receiveShadow = false;
      slab.renderOrder = 5;
      this.ghostModelContainer.add(slab);

      for (const ang of [Math.PI / 4, -Math.PI / 4]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 0.22), this._ghostInvalidMat);
        bar.position.y = 0.30;
        bar.rotation.y = ang;
        bar.castShadow = false;
        bar.receiveShadow = false;
        bar.renderOrder = 6;
        this.ghostModelContainer.add(bar);
      }
      return;
    }

    const ghost = buildGhostGroup(catalogItem, this.mats);
    if (ghost) {
      ghost.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          obj.renderOrder = 5;
        }
      });
      this.ghostModelContainer.add(ghost);
    }
  }

  _applyGhostTint(valid, isRoadErase = false) {
    const mat = (!isRoadErase && valid) ? this._ghostValidMat : this._ghostInvalidMat;
    this.ghostModelContainer.traverse((obj) => {
      if (obj.isMesh) {
        obj.material = mat;
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.renderOrder = 5;
      }
    });
  }

  _updateFootprintVisual(fw, fd, wx, wz, baseY, valid, isErase = false) {
    const width = fw * GRID_CELL;
    const depth = fd * GRID_CELL;
    const borderW = 0.15;

    this.ghostFootprint.position.set(wx, baseY + 0.14, wz);
    this._fpFill.scale.set(Math.max(0.2, width - borderW), 1, Math.max(0.2, depth - borderW));

    this._fpBorders.n.position.set(0, 0.01, -depth * 0.5 + borderW * 0.5);
    this._fpBorders.n.scale.set(width, 1, borderW);
    this._fpBorders.s.position.set(0, 0.01, depth * 0.5 - borderW * 0.5);
    this._fpBorders.s.scale.set(width, 1, borderW);

    const innerD = Math.max(0.1, depth - borderW * 2);
    this._fpBorders.w.position.set(-width * 0.5 + borderW * 0.5, 0.01, 0);
    this._fpBorders.w.scale.set(borderW, 1, innerD);
    this._fpBorders.e.position.set(width * 0.5 - borderW * 0.5, 0.01, 0);
    this._fpBorders.e.scale.set(borderW, 1, innerD);

    if (isErase) {
      this._fpFillMat.color.setHex(0xd93829);
      this._fpFillMat.opacity = valid ? 0.42 : 0.16;
      this._fpBorderMat.color.setHex(0xff5242);
      this._fpBorderMat.opacity = valid ? 0.96 : 0.58;
    } else if (valid) {
      this._fpFillMat.color.setHex(0x38b86a);
      this._fpFillMat.opacity = 0.26;
      this._fpBorderMat.color.setHex(0x52eb8f);
      this._fpBorderMat.opacity = 0.92;
    } else {
      this._fpFillMat.color.setHex(0xd93829);
      this._fpFillMat.opacity = 0.30;
      this._fpBorderMat.color.setHex(0xff5242);
      this._fpBorderMat.opacity = 0.94;
    }
  }

  _refreshPlacementPreview({ notify = true, onlyIfChanged = false } = {}) {
    const p = this._placement;
    if (!p || !this._isPlacementMode()) return null;
    const state = this._placementStateRef || this._lastState;
    const prevSig = `${p.gx}|${p.gz}|${p.rotStep}|${p.valid}|${p.reason}|${(p.terrainTags || []).join(',')}`;

    if (this.mode === 'road_erase') {
      const world = gridToWorld(p.gx, p.gz, 1, 1, 0);
      const baseY = getTerrainHeight(world.x, world.z);
      const hasRoad = this._hasRoadAt(state, p.gx, p.gz);
      p.world = world;
      p.valid = hasRoad;
      p.reason = hasRoad ? '' : '轻点道路格铲除';
      p.terrainTags = [];
      p.auraLabel = '';

      this._recenterBuildGrid(world.x, world.z, false);
      this.ghostGroup.position.set(world.x, baseY, world.z);
      this.ghostGroup.rotation.y = 0;
      this._applyGhostTint(false, true);
      this._updateFootprintVisual(1, 1, world.x, world.z, baseY, hasRoad, true);
      this.ghostAuraRing.visible = false;
    } else {
      const catalogItem = BUILDING_CATALOG[p.typeId];
      if (!catalogItem) return null;
      const res = validatePlacement(state, p.typeId, p.gx, p.gz, p.rotStep, p.moveTileId || null);
      const world = (res && res.world) || gridToWorld(p.gx, p.gz, catalogItem.w, catalogItem.d, p.rotStep);
      const baseY = getTerrainHeight(world.x, world.z);

      p.world = world;
      p.valid = Boolean(res && res.ok);
      p.reason = (res && res.reason) || '';
      p.terrainTags = Array.isArray(res && res.terrainTags) ? res.terrainTags : [];
      const aura = (res && res.auraPreview) || catalogItem.aura || null;
      p.auraLabel = aura && aura.label ? aura.label : '';

      this._recenterBuildGrid(world.x, world.z, false);
      this.ghostGroup.position.set(world.x, baseY, world.z);
      this.ghostGroup.rotation.y = world.rotY || 0;
      this._applyGhostTint(p.valid, false);
      this._updateFootprintVisual(world.fw, world.fd, world.x, world.z, baseY, p.valid, false);

      if (aura && aura.radius > 0) {
        const auraColor = p.valid ? (aura.color || '#2a7ea6') : '#d93829';
        this._auraDiscMat.color.set(auraColor);
        this._auraRingMat.color.set(auraColor);
        this._auraDiscMat.opacity = p.valid ? 0.14 : 0.08;
        this._auraRingMat.opacity = p.valid ? 0.72 : 0.42;
        this.ghostAuraRing.position.set(world.x, baseY + 0.11, world.z);
        this.ghostAuraRing.userData.baseR = aura.radius;
        this.ghostAuraRing.scale.set(aura.radius, 1, aura.radius);
        this.ghostAuraRing.visible = true;
      } else {
        this.ghostAuraRing.visible = false;
      }
    }

    const nextSig = `${p.gx}|${p.gz}|${p.rotStep}|${p.valid}|${p.reason}|${(p.terrainTags || []).join(',')}`;
    const info = this.getPreviewState();
    if (notify && (!onlyIfChanged || nextSig !== prevSig)) {
      this.callbacks.onPlacementUpdate?.(info);
    }
    return info;
  }

  _setPreviewGrid(gx, gz, { force = false } = {}) {
    const p = this._placement;
    if (!p || !this._isPlacementMode()) return false;
    let fw = 1;
    let fd = 1;
    if (this.mode !== 'road_erase') {
      const item = BUILDING_CATALOG[p.typeId];
      if (!item) return false;
      const fp = getOrientedFootprint(item.w, item.d, p.rotStep);
      fw = fp.w;
      fd = fp.d;
    }
    const clamped = this._clampGridForFootprint(gx, gz, fw, fd);
    if (!force && clamped.gx === p.gx && clamped.gz === p.gz) return false;
    p.gx = clamped.gx;
    p.gz = clamped.gz;
    this._refreshPlacementPreview({ notify: true });
    return true;
  }

  _snapWorldToPreviewGrid(worldX, worldZ) {
    const p = this._placement;
    if (!p || !this._isPlacementMode()) return false;
    if (this.mode === 'road_erase') {
      const g = worldToGrid(worldX, worldZ, 1, 1, 0);
      return this._setPreviewGrid(g.gx, g.gz);
    }
    const item = BUILDING_CATALOG[p.typeId];
    if (!item) return false;
    const g = worldToGrid(worldX, worldZ, item.w, item.d, p.rotStep);
    return this._setPreviewGrid(g.gx, g.gz);
  }

  enterBuildMode(typeId, state) {
    const catalogItem = BUILDING_CATALOG[typeId];
    if (!catalogItem) return null;
    if (this.mode === 'interior') {
      this.exitInterior();
    }

    const activeState = state || this._lastState;
    this._placementStateRef = activeState;
    this.mode = 'build';
    this._ghostFollowCenter = false;
    this._zeroVelocity();
    this.selectionRing.visible = false;
    this.hoverRing.visible = false;
    if (this.villagerSelectionRing) this.villagerSelectionRing.visible = false;
    this._clearHoveredVillager();

    const found = findNearestValidSpot(activeState, typeId, this.outdoorCam.tx, this.outdoorCam.tz, 0);
    let initGx = 0;
    let initGz = 0;
    if (found && Number.isFinite(found.gx) && Number.isFinite(found.gz)) {
      initGx = found.gx;
      initGz = found.gz;
    } else {
      const g = worldToGrid(this.outdoorCam.tx, this.outdoorCam.tz, catalogItem.w, catalogItem.d, 0);
      initGx = g.gx;
      initGz = g.gz;
    }
    const fp = getOrientedFootprint(catalogItem.w, catalogItem.d, 0);
    const clamped = this._clampGridForFootprint(initGx, initGz, fp.w, fp.d);

    this._placement = {
      mode: 'build',
      typeId,
      moveTileId: null,
      gx: clamped.gx,
      gz: clamped.gz,
      rotStep: 0,
      valid: false,
      reason: '',
      terrainTags: [],
      auraLabel: (catalogItem.aura && catalogItem.aura.label) || '',
      world: null
    };

    this._buildPreviewMesh(catalogItem, false);
    this._gridInitialized = false;
    this.buildOverlayRoot.visible = true;
    this.canvas.style.cursor = 'crosshair';
    const info = this._refreshPlacementPreview({ notify: true });

    // 若最佳落点位于当前视野外（例如北岭梯田或东洼水田），平滑牵引镜头过去方便观察
    if (this._placement.world) {
      const distToCam = Math.hypot(
        this._placement.world.x - this.outdoorCam.targetTx,
        this._placement.world.z - this.outdoorCam.targetTz
      );
      if (distToCam > 14) {
        this.outdoorCam.targetTx = clamp(this._placement.world.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
        this.outdoorCam.targetTz = clamp(this._placement.world.z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
        this.outdoorCam.targetTy = Math.max(0, getTerrainHeight(this.outdoorCam.targetTx, this.outdoorCam.targetTz));
      }
    }

    return info;
  }

  enterMoveMode(tileId, state) {
    const activeState = state || this._lastState;
    const tile = activeState && Array.isArray(activeState.tiles)
      ? activeState.tiles.find((t) => t.id === tileId)
      : null;
    if (!tile) return null;

    const typeId = (tile.type && BUILDING_CATALOG[tile.type])
      ? tile.type
      : (tile.kind && BUILDING_CATALOG[tile.kind] ? tile.kind : null);
    if (!typeId) return null;
    const catalogItem = BUILDING_CATALOG[typeId];

    if (this.mode === 'interior') {
      this.exitInterior();
    }

    this._placementStateRef = activeState;
    this.mode = 'move';
    this._ghostFollowCenter = false;
    this._zeroVelocity();
    this.selectionRing.visible = false;
    this.hoverRing.visible = false;
    if (this.villagerSelectionRing) this.villagerSelectionRing.visible = false;
    this._clearHoveredVillager();

    const rotStep = ((tile.rotStep || 0) % 4 + 4) % 4;
    let initGx = tile.gx;
    let initGz = tile.gz;
    if (!Number.isFinite(initGx) || !Number.isFinite(initGz)) {
      const pos = this.entityPosMap.get(tileId) || getEntityWorldPos(tile);
      const g = worldToGrid(pos.x, pos.z, catalogItem.w, catalogItem.d, rotStep);
      initGx = g.gx;
      initGz = g.gz;
    }
    const fp = getOrientedFootprint(catalogItem.w, catalogItem.d, rotStep);
    const clamped = this._clampGridForFootprint(initGx, initGz, fp.w, fp.d);

    this._placement = {
      mode: 'move',
      typeId,
      moveTileId: tileId,
      gx: clamped.gx,
      gz: clamped.gz,
      rotStep,
      valid: false,
      reason: '',
      terrainTags: [],
      auraLabel: (catalogItem.aura && catalogItem.aura.label) || '',
      world: null
    };

    this._buildPreviewMesh(catalogItem, false);
    this._gridInitialized = false;
    this.buildOverlayRoot.visible = true;
    this.canvas.style.cursor = 'crosshair';
    const info = this._refreshPlacementPreview({ notify: true });

    if (this._placement.world) {
      const distToCam = Math.hypot(
        this._placement.world.x - this.outdoorCam.targetTx,
        this._placement.world.z - this.outdoorCam.targetTz
      );
      if (distToCam > 16) {
        this.outdoorCam.targetTx = clamp(this._placement.world.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
        this.outdoorCam.targetTz = clamp(this._placement.world.z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
        this.outdoorCam.targetTy = Math.max(0, getTerrainHeight(this.outdoorCam.targetTx, this.outdoorCam.targetTz));
      }
    }

    return info;
  }

  enterRoadEraseMode(state) {
    if (this.mode === 'interior') {
      this.exitInterior();
    }
    const activeState = state || this._lastState;
    this._placementStateRef = activeState;
    this.mode = 'road_erase';
    this._ghostFollowCenter = false;
    this._zeroVelocity();
    this.selectionRing.visible = false;
    this.hoverRing.visible = false;
    if (this.villagerSelectionRing) this.villagerSelectionRing.visible = false;
    this._clearHoveredVillager();

    const g = worldToGrid(this.outdoorCam.tx, this.outdoorCam.tz, 1, 1, 0);
    const clamped = this._clampGridForFootprint(g.gx, g.gz, 1, 1);

    this._placement = {
      mode: 'road_erase',
      typeId: null,
      moveTileId: null,
      gx: clamped.gx,
      gz: clamped.gz,
      rotStep: 0,
      valid: false,
      reason: '',
      terrainTags: [],
      auraLabel: '',
      world: null
    };

    this._buildPreviewMesh(null, true);
    this._gridInitialized = false;
    this.buildOverlayRoot.visible = true;
    this.canvas.style.cursor = 'crosshair';
    return this._refreshPlacementPreview({ notify: true });
  }

  rotatePreview() {
    const p = this._placement;
    if (!p || (this.mode !== 'build' && this.mode !== 'move')) return null;
    const item = BUILDING_CATALOG[p.typeId];
    if (!item) return null;

    const oldWorld = p.world || gridToWorld(p.gx, p.gz, item.w, item.d, p.rotStep);
    p.rotStep = (p.rotStep + 1) % 4;
    if (item.w !== item.d) {
      const g = worldToGrid(oldWorld.x, oldWorld.z, item.w, item.d, p.rotStep);
      const fp = getOrientedFootprint(item.w, item.d, p.rotStep);
      const clamped = this._clampGridForFootprint(g.gx, g.gz, fp.w, fp.d);
      p.gx = clamped.gx;
      p.gz = clamped.gz;
    }
    return this._refreshPlacementPreview({ notify: true });
  }

  nudgePreview(dgx, dgz) {
    const p = this._placement;
    if (!p || !this._isPlacementMode()) return null;
    this._ghostFollowCenter = false;
    this._setPreviewGrid(p.gx + (dgx || 0), p.gz + (dgz || 0), { force: true });
    return this.getPreviewState();
  }

  getPreviewState() {
    const p = this._placement;
    if (!p || !this._isPlacementMode()) return null;
    return {
      mode: this.mode,
      typeId: p.typeId,
      moveTileId: p.moveTileId,
      gx: p.gx,
      gz: p.gz,
      rotStep: p.rotStep,
      valid: p.valid,
      reason: p.reason,
      terrainTags: Array.isArray(p.terrainTags) ? [...p.terrainTags] : [],
      auraLabel: p.auraLabel || ''
    };
  }

  confirmPreview() {
    const info = this.getPreviewState();
    if (info && info.valid && this._placement && this._placement.world) {
      this.spawnTapRipple({ x: this._placement.world.x, z: this._placement.world.z }, true);
    }
    return info;
  }

  cancelBuildMode() {
    const wasPlacement = this._isPlacementMode();
    if (wasPlacement) {
      this.mode = 'outdoor';
    }
    this._placement = null;
    this._placementStateRef = null;
    this._ghostFollowCenter = false;
    this.buildOverlayRoot.visible = false;
    this.disposeGroup(this.ghostModelContainer);
    this.ghostAuraRing.visible = false;
    if (wasPlacement) {
      this.canvas.style.cursor = 'grab';
      this.callbacks.onPlacementUpdate?.(null);
    }
  }

  setTouchMode(mode) {
    this.touchOneFingerMode = mode === 'orbit' ? 'orbit' : 'pan';
  }

  setSelectedTile(tileId) {
    this.selectedTileId = tileId || null;
    if (!tileId || this._isPlacementMode()) {
      if (this.selectionRing) this.selectionRing.visible = false;
      return;
    }
    const p = this.entityPosMap.get(tileId);
    if (!p) {
      if (this.selectionRing) this.selectionRing.visible = false;
      return;
    }
    const baseY = getTerrainHeight(p.x, p.z);
    if (this.selectionRing) {
      this.selectionRing.position.set(p.x, baseY + 0.24, p.z);
      this.selectionRing.userData.baseR = p.r;
      this.selectionRing.scale.set(p.r, 1, p.r);
      this.selectionRing.visible = true;
    }
    if (this.hoverRing && this.hoverRing.visible && this.hoverRing.userData.tileId === tileId) {
      this.hoverRing.visible = false;
    }
  }

  _findVillagerObjectById(villagerId) {
    if (!villagerId) return null;
    const list = this.animRefs && this.animRefs.villagers;
    if (!Array.isArray(list) || list.length === 0) return null;
    for (let i = 0; i < list.length; i++) {
      const fig = list[i];
      if (fig && fig.userData && fig.userData.villagerId === villagerId) {
        return fig;
      }
    }
    return null;
  }

  _clearHoveredVillager() {
    if (this._hoveredVillagerId != null) {
      this._hoveredVillagerId = null;
      if (this.callbacks && this.callbacks.onHoverVillager) {
        this.callbacks.onHoverVillager(null);
      }
    }
  }

  _pickVillagerHit(clientX, clientY, outMatch) {
    const list = this.animRefs && this.animRefs.villagers;
    if (!Array.isArray(list) || list.length === 0 || !this.raycaster) return null;
    this._setRayFromClient(clientX, clientY);
    const hits = this._villagerRayHits || (this._villagerRayHits = []);
    hits.length = 0;
    this.raycaster.intersectObjects(list, true, hits);
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!h || !h.object) continue;
      const found = findVillagerRootFromObject(h.object);
      if (found && found.root && found.root.visible !== false) {
        const res = outMatch || { villagerId: null, root: null, hit: null };
        res.villagerId = found.villagerId;
        res.root = found.root;
        res.hit = h;
        return res;
      }
    }
    return null;
  }

  _projectVillagerHeadScreen(root, fallbackX, fallbackY, outPayload) {
    const wp = this._villagerWorldPos || (this._villagerWorldPos = new THREE.Vector3());
    const hp = this._villagerHeadPos || (this._villagerHeadPos = new THREE.Vector3());
    if (root && typeof root.getWorldPosition === 'function' && this.camera && this.canvas) {
      root.getWorldPosition(wp);
      hp.set(wp.x, wp.y + 1.92, wp.z).project(this.camera);
      const w = this.canvas.clientWidth;
      const h = this.canvas.clientHeight;
      if (hp.z <= 1 && w > 0 && h > 0 && Number.isFinite(hp.x) && Number.isFinite(hp.y)) {
        outPayload.screenX = (hp.x * 0.5 + 0.5) * w;
        outPayload.screenY = (-hp.y * 0.5 + 0.5) * h;
        return true;
      }
    }
    outPayload.screenX = fallbackX;
    outPayload.screenY = fallbackY;
    return false;
  }

  setSelectedVillager(villagerId) {
    this.selectedVillagerId = villagerId || null;
    this._selectedVillagerRef = null;
    if (!this.selectedVillagerId || this._isPlacementMode() || this.mode !== 'outdoor') {
      if (this.villagerSelectionRing) this.villagerSelectionRing.visible = false;
      return;
    }
    const fig = this._findVillagerObjectById(this.selectedVillagerId);
    if (!fig) {
      if (this.villagerSelectionRing) this.villagerSelectionRing.visible = false;
      return;
    }
    this._selectedVillagerRef = fig;
    if (this.selectionRing) this.selectionRing.visible = false;
    if (this.villagerSelectionRing) {
      const wp = this._villagerWorldPos || (this._villagerWorldPos = new THREE.Vector3());
      if (typeof fig.getWorldPosition === 'function') {
        fig.getWorldPosition(wp);
      } else {
        wp.copy(fig.position);
      }
      const gy = getTerrainHeight(wp.x, wp.z);
      this.villagerSelectionRing.position.set(wp.x, Math.max(gy, wp.y) + 0.08, wp.z);
      this.villagerSelectionRing.scale.set(1, 1, 1);
      this.villagerSelectionRing.visible = true;
    }
  }

  focusVillager(villagerId, { uiOffsetY = 0.08, uiOffsetX = 0, onlyIfOccluded = true, zoom = false } = {}) {
    const fig = this._findVillagerObjectById(villagerId);
    if (!fig || !this.outdoorCam || !this.camera || !this.canvas) return false;
    const wp = this._villagerWorldPos || (this._villagerWorldPos = new THREE.Vector3());
    if (typeof fig.getWorldPosition === 'function') {
      fig.getWorldPosition(wp);
    } else {
      wp.copy(fig.position);
    }
    const baseY = Math.max(0, getTerrainHeight(wp.x, wp.z));
    const cam = this.outdoorCam;

    if (onlyIfOccluded) {
      const scr = this.projectToScreen(this._tmpVec.set(wp.x, Math.max(baseY, wp.y) + 1.0, wp.z));
      const w = Math.max(1, this.canvas.clientWidth);
      const h = Math.max(1, this.canvas.clientHeight);
      const isMobile = w <= 768;
      const leftSafe = Math.max(56, w * 0.08);
      const rightSafe = w - Math.max(56, w * 0.08) - (uiOffsetX < 0 ? Math.abs(uiOffsetX) * w * 1.45 : 0);
      const topSafe = isMobile ? 148 : 88;
      const bottomSafe = h - (isMobile ? 210 : 180) - (uiOffsetY > 0 ? uiOffsetY * h * 1.1 : 0);
      if (scr && scr.x >= leftSafe && scr.x <= rightSafe && scr.y >= topSafe && scr.y <= bottomSafe) {
        return true;
      }
    }

    this._zeroVelocity();
    const isPortrait = this.canvas.clientWidth < this.canvas.clientHeight;
    const dist = zoom ? Math.min(cam.targetDist, isPortrait ? 26 : 22) : cam.targetDist;
    if (zoom) cam.targetDist = dist;

    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const visH = 2 * dist * Math.tan(fovRad * 0.5);
    const visW = visH * this.camera.aspect;
    const shiftTowardCam = (uiOffsetY * visH) / Math.max(0.45, Math.sin(cam.targetPitch));
    const shiftRight = -uiOffsetX * visW;
    const sinY = Math.sin(cam.targetYaw);
    const cosY = Math.cos(cam.targetYaw);

    cam.targetTx = clamp(wp.x + sinY * shiftTowardCam + cosY * shiftRight, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
    cam.targetTz = clamp(wp.z + cosY * shiftTowardCam - sinY * shiftRight, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
    cam.targetTy = Math.max(0, getTerrainHeight(cam.targetTx, cam.targetTz));
    return true;
  }

  spawnTapRipple(worldPos, isHit = true) {
    if (!worldPos || !Array.isArray(this.tapRipples) || this.tapRipples.length === 0) return;
    const slot = this.tapRipples[this._rippleCursor || 0];
    if (!slot) return;
    this._rippleCursor = (this._rippleCursor + 1) % this.tapRipples.length;
    const groundY = getTerrainHeight(worldPos.x, worldPos.z);
    slot.mesh.position.set(worldPos.x, groundY + 0.26, worldPos.z);
    slot.mat.color.setHex(isHit ? 0xffd76e : 0xf2ece1);
    slot.startR = isHit ? 0.65 : 0.35;
    slot.endR = isHit ? 3.9 : 2.1;
    slot.maxAge = isHit ? 0.48 : 0.38;
    slot.age = 0;
    slot.mesh.scale.set(slot.startR, 1, slot.startR);
    slot.mat.opacity = 0.72;
    slot.mesh.visible = true;
  }

  spawnBurst(tileId, kind = 'work') {
    const p = this.entityPosMap.get(tileId);
    if (!p) return;
    const palette = BURST_PALETTES[kind] || BURST_PALETTES.work;
    const baseY = getTerrainHeight(p.x, p.z) + Math.min(2.4, (p.labelY || 2.5) * 0.55);

    for (let i = 0; i < BURST_EMIT_COUNT; i++) {
      const idx = this._burstCursor;
      this._burstCursor = (this._burstCursor + 1) % BURST_POOL_SIZE;
      const s = this._burstSlots[idx];
      const ang = (i / BURST_EMIT_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const spd = 1.4 + Math.random() * 2.2;
      s.active = true;
      s.age = 0;
      s.maxAge = 0.72 + Math.random() * 0.34;
      s.x = p.x + Math.cos(ang) * (0.4 + Math.random() * 1.1);
      s.y = baseY + Math.random() * 0.55;
      s.z = p.z + Math.sin(ang) * (0.4 + Math.random() * 1.1);
      s.vx = Math.cos(ang) * spd;
      s.vy = 3.2 + Math.random() * 2.9;
      s.vz = Math.sin(ang) * spd;
      s.rot = Math.random() * Math.PI * 2;
      s.rotSpeed = (Math.random() - 0.5) * 8.5;
      s.baseScale = 0.75 + Math.random() * 0.65;

      this._tmpColor.setHex(palette[i % palette.length]);
      this.burstMesh.setColorAt(idx, this._tmpColor);
    }
    if (this.burstMesh.instanceColor) this.burstMesh.instanceColor.needsUpdate = true;
    this._burstDirty = true;
  }

  _onResize() {
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // 手机竖屏自动适度放宽视场角，让村庄两侧不被裁切
    this.camera.fov = w < h ? 48 : 40;
    this.camera.updateProjectionMatrix();
  }

  _zeroVelocity() {
    this.vel.tx = 0;
    this.vel.tz = 0;
    this.vel.yaw = 0;
  }

  _panCamera(dx, dy, instDt = 0) {
    const cam = this.outdoorCam;
    const h = Math.max(1, this.canvas.clientHeight);
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const worldPerPx = (2 * cam.dist * Math.tan(fovRad * 0.5)) / h;
    const pitchComp = 1 / Math.max(0.42, Math.sin(cam.pitch));
    const cosY = Math.cos(cam.yaw);
    const sinY = Math.sin(cam.yaw);

    let moveX = (-dx * cosY - dy * sinY * pitchComp) * worldPerPx;
    let moveZ = (dx * sinY - dy * cosY * pitchComp) * worldPerPx;

    // 软边界阻尼（允许最多 5.5m 弹性越界，松手平滑弹回）
    if ((cam.targetTx < WORLD_BOUNDS.minX && moveX < 0) || (cam.targetTx > WORLD_BOUNDS.maxX && moveX > 0)) {
      moveX *= EDGE_RESIST;
    }
    if ((cam.targetTz < WORLD_BOUNDS.minZ && moveZ < 0) || (cam.targetTz > WORLD_BOUNDS.maxZ && moveZ > 0)) {
      moveZ *= EDGE_RESIST;
    }

    cam.targetTx = clamp(cam.targetTx + moveX, WORLD_BOUNDS.minX - OVERSCROLL, WORLD_BOUNDS.maxX + OVERSCROLL);
    cam.targetTz = clamp(cam.targetTz + moveZ, WORLD_BOUNDS.minZ - OVERSCROLL, WORLD_BOUNDS.maxZ + OVERSCROLL);
    const clampedX = clamp(cam.targetTx, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
    const clampedZ = clamp(cam.targetTz, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
    cam.targetTy = Math.max(0, getTerrainHeight(clampedX, clampedZ));

    if (instDt > 0) {
      const maxVel = Math.max(85, cam.dist * 2.4);
      const vx = clamp(moveX / instDt, -maxVel, maxVel);
      const vz = clamp(moveZ / instDt, -maxVel, maxVel);
      this.vel.tx = this.vel.tx * 0.45 + vx * 0.55;
      this.vel.tz = this.vel.tz * 0.45 + vz * 0.55;
    }
  }

  _orbitCamera(dx, dy, instDt = 0) {
    const isInterior = this.mode === 'interior';
    const cam = isInterior ? this.interiorCam : this.outdoorCam;
    const dYaw = -dx * 0.0072;
    cam.targetYaw += dYaw;
    if (isInterior) {
      cam.targetYaw = clamp(cam.targetYaw, INTERIOR_MIN_YAW, INTERIOR_MAX_YAW);
    }
    const minP = isInterior ? INTERIOR_MIN_PITCH : 0.26;
    const maxP = isInterior ? INTERIOR_MAX_PITCH : 1.24;
    cam.targetPitch = clamp(cam.targetPitch + dy * 0.0058, minP, maxP);

    if (instDt > 0) {
      const vyaw = clamp(dYaw / instDt, -6, 6);
      this.vel.yaw = this.vel.yaw * 0.45 + vyaw * 0.55;
    }
  }

  _bindControls() {
    // 追踪所有活跃触点（兼容鼠标 + 单指 + 双指防误触捏合/旋转/俯仰 + 标签拖动穿透 + 建造虚影拖拽）
    const activePointers = new Map(); // pointerId -> { x, y, startX, startY, type, button, external }
    let singleDragMode = 'pan';
    let singleMoved = 0;
    let dragStarted = false;
    let hadMultiTouch = false;
    let ghostGrabOffsetX = 0;
    let ghostGrabOffsetZ = 0;
    let prevPinchDist = 0;
    let prevPinchAngle = 0;
    let prevMidY = 0;
    let prevY1 = 0;
    let prevY2 = 0;
    let cumTwist = 0;
    let cumTilt = 0;
    let twistUnlocked = false;
    let tiltUnlocked = false;

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    const getTwoPointers = () => {
      const arr = Array.from(activePointers.values());
      return arr.length >= 2 ? [arr[0], arr[1]] : null;
    };

    const initMultiTouch = () => {
      hadMultiTouch = true;
      if (singleDragMode === 'drag_ghost') singleDragMode = 'pan';
      this._zeroVelocity();
      const pair = getTwoPointers();
      if (!pair) return;
      const [p1, p2] = pair;
      prevPinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      prevPinchAngle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      prevMidY = (p1.y + p2.y) * 0.5;
      prevY1 = p1.y;
      prevY2 = p2.y;
      cumTwist = 0;
      cumTilt = 0;
      twistUnlocked = false;
      tiltUnlocked = false;
    };

    const pickSingleDragMode = (pointerType, button, shiftKey) => {
      if (this.mode === 'interior') return 'orbit';
      if (pointerType === 'touch') return this.touchOneFingerMode;
      return (button === 2 || button === 1 || shiftKey) ? 'orbit' : 'pan';
    };

    // 暴露给 #world-labels 的拖动穿透入口
    this.startExternalDrag = (clientX, clientY, pointerId, pointerType = 'touch') => {
      if (activePointers.has(pointerId)) return;
      this._zeroVelocity();
      this._lastMoveTs = performance.now();
      activePointers.set(pointerId, {
        x: clientX,
        y: clientY,
        startX: clientX,
        startY: clientY,
        type: pointerType,
        button: 0,
        external: true
      });
      this._pointerCount = activePointers.size;

      if (activePointers.size === 1) {
        hadMultiTouch = false;
        singleMoved = 16;
        dragStarted = true; // 标签层已超过死区，立即开始丝滑拖动
        singleDragMode = pickSingleDragMode(pointerType, 0, false);
        if (pointerType === 'touch' && singleDragMode === 'pan' && (this.mode === 'build' || this.mode === 'move')) {
          this._ghostFollowCenter = true;
        }
      } else if (activePointers.size === 2) {
        initMultiTouch();
      }
    };

    const handleMove = (e) => {
      const ptr = activePointers.get(e.pointerId);
      if (!ptr) return;

      const dx = e.clientX - ptr.x;
      const dy = e.clientY - ptr.y;
      ptr.x = e.clientX;
      ptr.y = e.clientY;

      const now = performance.now();

      if (activePointers.size === 1 && !hadMultiTouch) {
        const step = Math.hypot(dx, dy);
        singleMoved += step;
        const slop = ptr.type === 'touch' ? 9 : 4;
        if (!dragStarted) {
          if (singleMoved < slop) return;
          dragStarted = true;
          this._lastMoveTs = now;
          if (singleDragMode === 'pan' && ptr.type === 'touch' && (this.mode === 'build' || this.mode === 'move')) {
            this._ghostFollowCenter = true;
          }
          if (singleDragMode !== 'drag_ghost') return;
        }
        const instDt = clamp((now - this._lastMoveTs) * 0.001, 0.008, 0.05);
        this._lastMoveTs = now;
        if (singleDragMode === 'drag_ghost') {
          this._zeroVelocity();
          if (this._raycastGroundPoint(e.clientX, e.clientY, this._tmpVec2)) {
            this._snapWorldToPreviewGrid(
              this._tmpVec2.x + ghostGrabOffsetX,
              this._tmpVec2.z + ghostGrabOffsetZ
            );
          }
        } else if (singleDragMode === 'orbit') {
          this._orbitCamera(dx, dy, instDt);
        } else {
          this._panCamera(dx, dy, instDt);
          if (ptr.type === 'touch' && (this.mode === 'build' || this.mode === 'move')) {
            this._ghostFollowCenter = true;
          }
        }
      } else if (activePointers.size >= 2) {
        const pair = getTwoPointers();
        if (!pair) return;
        const [p1, p2] = pair;
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const midY = (p1.y + p2.y) * 0.5;
        const dy1 = p1.y - prevY1;
        const dy2 = p2.y - prevY2;

        const isInterior = this.mode === 'interior';
        const cam = isInterior ? this.interiorCam : this.outdoorCam;
        const minD = isInterior ? 8.5 : 11;
        const maxD = isInterior ? 26 : 155;

        // 等比双指捏合缩放
        if (prevPinchDist > 12 && dist > 12) {
          cam.targetDist = clamp(cam.targetDist * (prevPinchDist / dist), minD, maxD);
        }

        // 双指扭转旋转（累计角位移 > 0.11 rad 才解锁，防捏合误旋）
        let dAngle = angle - prevPinchAngle;
        if (dAngle > Math.PI) dAngle -= Math.PI * 2;
        if (dAngle < -Math.PI) dAngle += Math.PI * 2;
        cumTwist += dAngle;
        if (!twistUnlocked && Math.abs(cumTwist) > 0.11) {
          twistUnlocked = true;
        }
        if (twistUnlocked) {
          cam.targetYaw -= dAngle * 1.15;
          if (isInterior) {
            cam.targetYaw = clamp(cam.targetYaw, INTERIOR_MIN_YAW, INTERIOR_MAX_YAW);
          }
        }

        // 双指同向垂直滑动调整俯仰（累计 > 16px 且双指同向 Y 移动才解锁）
        const dMidY = midY - prevMidY;
        const sameYDir = (dy1 * dy2) > 0;
        if (sameYDir) {
          cumTilt += dMidY;
        }
        if (!tiltUnlocked && sameYDir && Math.abs(cumTilt) > 16) {
          tiltUnlocked = true;
        }
        if (tiltUnlocked && sameYDir) {
          const minP = isInterior ? INTERIOR_MIN_PITCH : 0.26;
          const maxP = isInterior ? INTERIOR_MAX_PITCH : 1.24;
          cam.targetPitch = clamp(cam.targetPitch + dMidY * 0.0045, minP, maxP);
        }

        prevPinchDist = dist;
        prevPinchAngle = angle;
        prevMidY = midY;
        prevY1 = p1.y;
        prevY2 = p2.y;
      }
    };

    const handleEnd = (e) => {
      const ptr = activePointers.get(e.pointerId);
      if (!ptr) return;
      activePointers.delete(e.pointerId);
      this._pointerCount = activePointers.size;

      const isCancel = e.type === 'pointercancel';
      if (isCancel || singleDragMode === 'drag_ghost') {
        this._zeroVelocity();
      } else if (activePointers.size === 0) {
        // 手指抬起前停顿超过 75ms，不触发惯性甩出
        if (performance.now() - this._lastMoveTs > 75) {
          this._zeroVelocity();
        }
        if (!hadMultiTouch && !dragStarted && !ptr.external) {
          this._handleClick(e.clientX, e.clientY, ptr.type, ptr.button);
        }
      }

      if (activePointers.size === 0 && !isCancel && singleDragMode === 'drag_ghost' && !hadMultiTouch && !dragStarted && !ptr.external) {
        this._handleClick(e.clientX, e.clientY, ptr.type, ptr.button);
      }

      if (activePointers.size < 2) {
        prevPinchDist = 0;
      }
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic / unsupported pointer capture
      }
      this._clearHoveredVillager();
      this._zeroVelocity();
      this._lastMoveTs = performance.now();
      activePointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        type: e.pointerType,
        button: e.button,
        external: false
      });
      this._pointerCount = activePointers.size;

      if (activePointers.size === 1) {
        hadMultiTouch = false;
        singleMoved = 0;
        dragStarted = false;
        ghostGrabOffsetX = 0;
        ghostGrabOffsetZ = 0;

        if (
          e.pointerType === 'touch' &&
          (this.mode === 'build' || this.mode === 'move') &&
          this._placement &&
          this._placement.world
        ) {
          const w = this._placement.world;
          const grabRadius = Math.max(w.fw || 2, w.fd || 2) + 1.5;
          if (
            this._raycastGroundPoint(e.clientX, e.clientY, this._tmpVec2) &&
            Math.hypot(this._tmpVec2.x - w.x, this._tmpVec2.z - w.z) <= grabRadius
          ) {
            singleDragMode = 'drag_ghost';
            ghostGrabOffsetX = w.x - this._tmpVec2.x;
            ghostGrabOffsetZ = w.z - this._tmpVec2.z;
            this._ghostFollowCenter = false;
          } else {
            singleDragMode = pickSingleDragMode(e.pointerType, e.button, e.shiftKey);
          }
        } else {
          singleDragMode = pickSingleDragMode(e.pointerType, e.button, e.shiftKey);
        }
      } else if (activePointers.size === 2) {
        initMultiTouch();
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const ptr = activePointers.get(e.pointerId);
      if (!ptr) {
        if (e.pointerType === 'mouse') this._updateHoverCursor(e.clientX, e.clientY);
        return;
      }
      if (ptr.external) return; // 由 window 捕获器统一处理，防重复
      handleMove(e);
    });

    this.canvas.addEventListener('pointerup', (e) => {
      const ptr = activePointers.get(e.pointerId);
      if (ptr && ptr.external) return;
      handleEnd(e);
    });

    this.canvas.addEventListener('pointercancel', (e) => {
      const ptr = activePointers.get(e.pointerId);
      if (ptr && ptr.external) return;
      handleEnd(e);
    });

    this.canvas.addEventListener('pointerleave', () => {
      if (this.hoverRing) this.hoverRing.visible = false;
      this._hoveredInteriorId = null;
      this._clearHoveredVillager();
    });

    // 外部标签拖动穿透监听器
    window.addEventListener('pointermove', (e) => {
      const ptr = activePointers.get(e.pointerId);
      if (ptr && ptr.external) handleMove(e);
    }, { capture: true });

    window.addEventListener('pointerup', (e) => {
      const ptr = activePointers.get(e.pointerId);
      if (ptr && ptr.external) handleEnd(e);
    }, { capture: true });

    window.addEventListener('pointercancel', (e) => {
      const ptr = activePointers.get(e.pointerId);
      if (ptr && ptr.external) handleEnd(e);
    }, { capture: true });

    // 归一化等比滚轮缩放（兼容滚轮/触控板/不同 deltaMode）
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const isInterior = this.mode === 'interior';
      const cam = isInterior ? this.interiorCam : this.outdoorCam;
      const minD = isInterior ? 8.5 : 11;
      const maxD = isInterior ? 26 : 155;
      const raw = e.deltaMode === 1 ? e.deltaY * 28 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      const norm = clamp(raw, -140, 140);
      cam.targetDist = clamp(cam.targetDist * Math.exp(norm * 0.0014), minD, maxD);
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));

    // 防止切窗/锁屏导致按键卡死漂移
    window.addEventListener('blur', () => {
      this.keys.clear();
      this._zeroVelocity();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.keys.clear();
        this._zeroVelocity();
      }
    });
  }

  _setRayFromClient(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.pointerNDC.x = ((clientX - rect.left) / w) * 2 - 1;
    this.pointerNDC.y = -(((clientY - rect.top) / h) * 2 - 1);
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
  }

  _raycast(clientX, clientY, targetGroup) {
    if (!targetGroup || !targetGroup.children.length) return [];
    this._setRayFromClient(clientX, clientY);
    return this.raycaster.intersectObjects(targetGroup.children, true);
  }

  // 贴地射线求解（先求 y=0 平面，再做 2 次地形高度迭代，确保北岭山坡选址同样精准跟手）
  _raycastGroundPoint(clientX, clientY, outVec) {
    this._setRayFromClient(clientX, clientY);
    const ray = this.raycaster.ray;
    if (!ray.intersectPlane(this._groundPlane, outVec)) return false;
    if (Math.abs(ray.direction.y) > 0.05) {
      for (let i = 0; i < 2; i++) {
        const h = getTerrainHeight(outVec.x, outVec.z);
        if (Math.abs(h - outVec.y) < 0.04) break;
        const t = (h - ray.origin.y) / ray.direction.y;
        if (t > 0 && t < 650) {
          outVec.copy(ray.origin).addScaledVector(ray.direction, t);
        }
      }
    }
    return true;
  }

  _updateHoverCursor(clientX, clientY, nowMs) {
    if (this.mode === 'interior' && this.interiorScene) {
      this._clearHoveredVillager();
      if (this.hoverRing) this.hoverRing.visible = false;
      let hits = this._raycast(clientX, clientY, this.interiorScene);
      let hitAction = hits.find((h) => h.object.userData.interiorAction);
      if (!hitAction) {
        hits = this._raycast(clientX, clientY, this.interiorHitRoot);
        hitAction = hits.find((h) => h.object.userData.interiorAction);
      }
      this.canvas.style.cursor = hitAction ? 'pointer' : 'grab';
      this._hoveredInteriorId = hitAction ? hitAction.object.userData.interiorAction.id : null;
      return;
    }

    if (this._isPlacementMode()) {
      this._clearHoveredVillager();
      if (this.hoverRing) this.hoverRing.visible = false;
      this._ghostFollowCenter = false;
      if (this._raycastGroundPoint(clientX, clientY, this._tmpVec2)) {
        this._snapWorldToPreviewGrid(this._tmpVec2.x, this._tmpVec2.z);
      }
      if (this.mode === 'road_erase') {
        this.canvas.style.cursor = (this._placement && this._placement.valid) ? 'pointer' : 'crosshair';
      } else {
        this.canvas.style.cursor = (this._placement && this._placement.valid) ? 'crosshair' : 'not-allowed';
      }
      return;
    }

    if (this._pointerCount > 0) return;

    // 桌面悬停优先做 80ms 节流、零堆分配社员 Raycaster 检测
    const now = typeof nowMs === 'number'
      ? nowMs
      : (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
    const lastTs = this._lastVillagerHoverTs || 0;
    if (now - lastTs >= VILLAGER_HOVER_THROTTLE_MS) {
      this._lastVillagerHoverTs = now;
      const vMatch = this._pickVillagerHit(clientX, clientY, this._tmpVillagerMatch);
      if (vMatch) {
        this._hoveredVillagerId = vMatch.villagerId;
        this.canvas.style.cursor = 'pointer';
        if (this.hoverRing) this.hoverRing.visible = false;
        const payload = this._villagerHoverPayload || (this._villagerHoverPayload = { villagerId: null, screenX: 0, screenY: 0 });
        payload.villagerId = vMatch.villagerId;
        this._projectVillagerHeadScreen(vMatch.root, clientX, clientY, payload);
        if (this.callbacks && this.callbacks.onHoverVillager) {
          this.callbacks.onHoverVillager(payload);
        }
        return;
      }
      this._clearHoveredVillager();
    } else if (this._hoveredVillagerId != null) {
      this.canvas.style.cursor = 'pointer';
      if (this.hoverRing) this.hoverRing.visible = false;
      return;
    }

    // 桌面悬停仅测轻量命中盒，零性能损耗
    const hits = this._raycast(clientX, clientY, this.hitRoot);
    const hitTile = hits.find((h) => h.object.userData.tileId);
    if (hitTile) {
      const tileId = hitTile.object.userData.tileId;
      this.canvas.style.cursor = 'pointer';
      const p = this.entityPosMap.get(tileId);
      if (p && tileId !== this.selectedTileId) {
        const baseY = getTerrainHeight(p.x, p.z);
        this.hoverRing.position.set(p.x, baseY + 0.21, p.z);
        this.hoverRing.scale.set(p.r * 1.02, 1, p.r * 1.02);
        this.hoverRing.userData.tileId = tileId;
        this.hoverRing.visible = true;
      } else {
        this.hoverRing.visible = false;
      }
    } else {
      this.canvas.style.cursor = 'grab';
      this.hoverRing.visible = false;
    }
  }

  _handleClick(clientX, clientY, pointerType = 'mouse', button = 0) {
    if (this.mode === 'interior' && this.interiorScene) {
      let hits = this._raycast(clientX, clientY, this.interiorScene);
      let hit = hits.find((h) => h.object.userData.interiorAction);
      if (!hit) {
        hits = this._raycast(clientX, clientY, this.interiorHitRoot);
        hit = hits.find((h) => h.object.userData.interiorAction);
      }
      if (hit && this.callbacks.onInteriorAction) {
        this.callbacks.onInteriorAction(hit.object.userData.interiorAction);
      }
      return;
    }

    if (this.mode === 'road_erase') {
      if (pointerType === 'mouse' && button !== 0) return;
      if (this._raycastGroundPoint(clientX, clientY, this._tmpVec2)) {
        this._snapWorldToPreviewGrid(this._tmpVec2.x, this._tmpVec2.z);
        if (this._placement) {
          if (this._placement.valid && this._placement.world) {
            this.spawnTapRipple({ x: this._placement.world.x, z: this._placement.world.z }, true);
          }
          this.callbacks.onRoadEraseTap?.(this._placement.gx, this._placement.gz);
        }
      }
      return;
    }

    if (this.mode === 'build' || this.mode === 'move') {
      if (pointerType === 'mouse') {
        if (button !== 0) return;
        if (this._raycastGroundPoint(clientX, clientY, this._tmpVec2)) {
          this._snapWorldToPreviewGrid(this._tmpVec2.x, this._tmpVec2.z);
        }
        this.callbacks.onPlacementConfirmTap?.(this.getPreviewState());
        return;
      }

      // 移动端轻点地面：道路类直接点铺；建筑类将虚影移至点击位置供确认，防误点
      if (this._raycastGroundPoint(clientX, clientY, this._tmpVec2)) {
        this._ghostFollowCenter = false;
        this._snapWorldToPreviewGrid(this._tmpVec2.x, this._tmpVec2.z);
        const item = this._placement && BUILDING_CATALOG[this._placement.typeId];
        if (item && item.isRoad) {
          this.callbacks.onPlacementConfirmTap?.(this.getPreviewState());
        } else if (this._placement && this._placement.world) {
          this.spawnTapRipple({ x: this._placement.world.x, z: this._placement.world.z }, false);
        }
      }
      return;
    }

    // 室外点击：仅左键或触控生效（防止右键旋镜误触社员或地块）
    if (pointerType === 'mouse' && button !== 0) return;

    // 优先轻量 Raycaster 检测 3D 社员
    const vMatch = this._pickVillagerHit(clientX, clientY, this._tmpVillagerMatch);
    if (vMatch) {
      this._clearHoveredVillager();
      const wp = this._villagerWorldPos || (this._villagerWorldPos = new THREE.Vector3());
      if (vMatch.root && typeof vMatch.root.getWorldPosition === 'function') {
        vMatch.root.getWorldPosition(wp);
      } else if (vMatch.hit && vMatch.hit.point) {
        wp.copy(vMatch.hit.point);
      }
      if (typeof this.spawnTapRipple === 'function' && Array.isArray(this.tapRipples) && this.tapRipples.length > 0) {
        this.spawnTapRipple(wp, true);
      }
      this.setSelectedVillager(vMatch.villagerId);
      this.focusVillager(vMatch.villagerId, { uiOffsetY: 0.08, onlyIfOccluded: true, zoom: false });
      if (this.callbacks && this.callbacks.onSelectVillager) {
        this.callbacks.onSelectVillager(vMatch.villagerId);
      }
      return;
    }

    // 未命中社员，清除社员光环并照常走地块/建筑拾取
    if (this.selectedVillagerId) {
      this.setSelectedVillager(null);
    }

    // 先测可视建筑网格保证高建筑透视精准，未命中则回落到宽容命中盒（零漏点）
    let hits = this._raycast(clientX, clientY, this.nodesRoot);
    let hit = hits.find((h) => h.object.userData.tileId);
    if (!hit) {
      hits = this._raycast(clientX, clientY, this.hitRoot);
      hit = hits.find((h) => h.object.userData.tileId);
    }

    if (hit) {
      const tileId = hit.object.userData.tileId;
      const p = this.entityPosMap.get(tileId);
      const ripplePos = hit.point || (p ? (this._tmpVec || _projScratch).set(p.x, getTerrainHeight(p.x, p.z), p.z) : null);
      if (ripplePos) this.spawnTapRipple(ripplePos, true);
      if (this.callbacks.onSelectTile) {
        this.callbacks.onSelectTile(tileId);
      }
    } else {
      this._setRayFromClient(clientX, clientY);
      if (this.raycaster.ray.intersectPlane(this._groundPlane, this._tmpVec)) {
        this.spawnTapRipple(this._tmpVec, false);
      }
      if (this.callbacks.onClearSelect) {
        this.callbacks.onClearSelect();
      }
    }
  }

  _computeRoadsSig(roads) {
    if (!roads) return '';
    if (Array.isArray(roads)) {
      if (roads.length === 0) return '';
      return roads.map((r) => `${r.gx},${r.gz},${r.kind || r.roadKind || r.type || 'dirt'}`).join('|');
    }
    if (typeof roads === 'object') {
      const keys = Object.keys(roads);
      if (keys.length === 0) return '';
      keys.sort();
      return keys.map((k) => {
        const v = roads[k];
        const kind = (v && typeof v === 'object') ? (v.kind || v.roadKind || v.type || 'dirt') : v;
        return `${k}:${kind}`;
      }).join('|');
    }
    return '';
  }

  syncWorld(state, hasSelection) {
    this._lastState = state;
    const tiles = Array.isArray(state && state.tiles) ? state.tiles : [];
    const roads = (state && state.roads) || [];

    // 刷新动态实体世界坐标映射
    this.entityPosMap.clear();
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      const pos = getEntityWorldPos(tile);
      if (pos) this.entityPosMap.set(tile.id, pos);
    }

    const canalOpen = isCanalUnlocked(state);
    const entityLayoutSig = tiles
      .map((t) => {
        const p = this.entityPosMap.get(t.id);
        const px = p ? Math.round(p.x * 10) : 0;
        const pz = p ? Math.round(p.z * 10) : 0;
        return `${t.id}:${t.type || t.kind || ''}:${t.gx ?? ''},${t.gz ?? ''},${t.rotStep ?? 0}:${px},${pz}:${t.w ?? ''},${t.d ?? ''}`;
      })
      .join('|');

    // 仅在古渠通水状态或建筑布局发生变动时重建地形与林木（日常推进零重建开销）
    if (this.lastCanalState !== canalOpen || this.lastEntityLayoutSig !== entityLayoutSig) {
      this.lastCanalState = canalOpen;
      this.lastEntityLayoutSig = entityLayoutSig;
      this.disposeGroup(this.worldRoot);
      const built = buildWorldTerrainAndFoliage(this.mats, canalOpen, tiles, roads);
      this.worldRoot.add(built.root);
      this.blossomGroup = built.blossomGroup || null;
      this.snowCapGroup = built.snowCapGroup || null;
      this.canalDucks = Array.isArray(built.canalDucks) ? built.canalDucks : [];
      this.canalCurve = built.canalCurve || null;
    }

    // 仅在道路集合变化时快速重建实例化道路层（<1ms）
    const roadsSig = this._computeRoadsSig(roads);
    if (this.lastRoadsSig !== roadsSig) {
      this.lastRoadsSig = roadsSig;
      this.disposeGroup(this.roadsRoot);
      const rg = buildRoadsGroup(this.mats, roads);
      if (rg) this.roadsRoot.add(rg);
    }

    this.disposeGroup(this.nodesRoot);
    this.disposeGroup(this.hitRoot);
    this.animRefs = this._createEmptyAnimRefs();
    this._selectedVillagerRef = null;

    tiles.forEach((tile) => {
      const sel = state.selectedTileId === tile.id && !!hasSelection && this.mode === 'outdoor';
      const g = buildNodeGroup(tile, state, this.mats, sel, this.animRefs);
      this.nodesRoot.add(g);

      // 宽容不可见圆柱命中盒（不加入渲染场景，0 GPU 开销）
      const pos = this.entityPosMap.get(tile.id);
      if (pos) {
        const baseY = getTerrainHeight(pos.x, pos.z);
        const h = tile.fog === 'shrouded' ? 4.2 : 3.4;
        const r = Math.max(2.0, (pos.r || 4.8) * 1.15);
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 12), this.hitMat);
        cyl.position.set(pos.x, baseY + h * 0.5 - 0.15, pos.z);
        cyl.userData.tileId = tile.id;
        this.hitRoot.add(cyl);
      }
    });
    this.hitRoot.updateMatrixWorld(true);

    // 仅在场景重建时一次性为社员挂载通勤路径元数据（渲染循环零寻路开销）
    this._attachVillagerCommutes(state);

    // 同步持久 3D 选中环状态（建造/搬迁/拆路模式下自动隐藏）
    this.setSelectedTile(hasSelection && this.mode === 'outdoor' ? state.selectedTileId : null);
    if (this.selectedVillagerId && this.mode === 'outdoor' && !this._isPlacementMode()) {
      this.setSelectedVillager(this.selectedVillagerId);
    } else if (this.villagerSelectionRing) {
      this.villagerSelectionRing.visible = false;
    }

    // 若正处于建造/搬迁/拆路模式，同步最新 state 并刷新虚影校验状态
    if (this._isPlacementMode() && this._placement) {
      this._placementStateRef = state;
      this._refreshPlacementPreview({ notify: true, onlyIfChanged: true });
    }

    if (this.mode === 'interior' && this.interiorTileId) {
      this._buildInterior(this.interiorTileId, state);
    }

    this._applyWeatherLighting(state);
    this._updateShadowCenter(this.outdoorCam.tx, this.outdoorCam.tz, true);
  }

  _getTileDoorwayWorld(tile) {
    const pos = this.entityPosMap.get(tile.id) || getEntityWorldPos(tile);
    const cat = BUILDING_CATALOG[tile.type || tile.kind];
    const d = tile.d || cat?.d || 3;
    const rotY = pos.rotY || 0;
    const frontOffset = d * GRID_CELL * 0.5 + 0.55;
    const wx = pos.x + Math.sin(rotY) * frontOffset;
    const wz = pos.z + Math.cos(rotY) * frontOffset;
    const zone = getTerrainZone(wx, wz);
    if (zone === 'canal' || zone === 'cliff') {
      return { x: pos.x, z: pos.z };
    }
    return { x: wx, z: wz };
  }

  _isCommutePathDry(path) {
    if (!Array.isArray(path) || path.length < 2) return false;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(3, Math.ceil(segLen / 1.8));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const zone = getTerrainZone(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
        if (zone === 'canal' || zone === 'cliff') return false;
      }
    }
    return true;
  }

  _measureCommutePathLen(path) {
    let total = 0;
    for (let i = 1; i < path.length; i++) {
      total += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
    }
    return total;
  }

  _attachVillagerCommutes(state) {
    const villagers = this.animRefs && this.animRefs.villagers;
    if (!Array.isArray(villagers) || villagers.length === 0) return;
    const tiles = Array.isArray(state && state.tiles) ? state.tiles : [];
    if (tiles.length < 2) return;

    const tileById = new Map();
    const homeTiles = [];
    const strollTargets = [];
    const strollKinds = new Set([
      'hq', 'dorm', 'granary', 'threshing', 'canteen',
      'field', 'livestock', 'research', 'mill', 'oil_press', 'bamboo_shop'
    ]);

    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      if (!t || !t.id) continue;
      tileById.set(t.id, t);
      if (t.fog !== 'unlocked') continue;
      if (t.kind === 'dorm' || t.kind === 'hq') {
        homeTiles.push(t);
      }
      if (strollKinds.has(t.kind)) {
        strollTargets.push(t);
      }
    }

    if (homeTiles.length === 0 && strollTargets.length === 0) return;

    const pairPathCache = new Map();
    const getTilePairPath = (originTile, hostTile) => {
      const key = `${originTile.id}->${hostTile.id}`;
      if (pairPathCache.has(key)) return pairPathCache.get(key);
      const doorPt = this._getTileDoorwayWorld(originTile);
      const hostPos = this.entityPosMap.get(hostTile.id) || getEntityWorldPos(hostTile);
      const path = findRoadCommutePath(state, originTile, hostTile, {
        fromPoint: doorPt,
        toPoint: { x: hostPos.x, z: hostPos.z }
      });
      const valid = Array.isArray(path) && path.length >= 2 && this._isCommutePathDry(path);
      const len = valid ? this._measureCommutePathLen(path) : Infinity;
      const entry = {
        path: valid ? path : null,
        len,
        usesRoad: valid && path.length >= 3
      };
      pairPathCache.set(key, entry);
      return entry;
    };

    for (let i = 0; i < villagers.length; i++) {
      const fig = villagers[i];
      if (!fig || !fig.userData || !fig.userData.rig || !fig.parent) continue;
      const rig = fig.userData.rig;
      const hostTile = tileById.get(fig.userData.tileId);
      if (!hostTile) continue;

      const isIdle = rig.mode === 'idle';
      // 保留约一半闲聊社员在院落原地交谈（维持 4m 同伴注视互动），其余错峰沿村道散步串门
      if (isIdle && (i % 2 === 1)) continue;

      const pool = isIdle ? strollTargets : homeTiles;
      if (pool.length === 0) continue;

      const parentWorld = {
        x: fig.parent.position.x,
        y: fig.parent.position.y,
        z: fig.parent.position.z,
        rotY: fig.parent.rotation.y || 0
      };
      const bx = fig.userData.baseX ?? fig.position.x;
      const bz = fig.userData.baseZ ?? fig.position.z;
      const cosP = Math.cos(parentWorld.rotY);
      const sinP = Math.sin(parentWorld.rotY);
      const workWorld = {
        x: parentWorld.x + cosP * bx + sinP * bz,
        z: parentWorld.z - sinP * bx + cosP * bz
      };

      const candidates = [];
      for (let j = 0; j < pool.length; j++) {
        const origin = pool[j];
        if (!origin || origin.id === hostTile.id) continue;
        const cached = getTilePairPath(origin, hostTile);
        if (!cached.path || cached.len < 2.5 || cached.len > 95) continue;

        // 优先选择有 1×1 道路串联的路径；同为有路/无路时民房略优于大队部
        const roadBonus = cached.usesRoad ? -26 : 0;
        const dormBonus = !isIdle && origin.kind === 'dorm' ? -3.5 : 0;
        const score = cached.len + roadBonus + dormBonus;
        candidates.push({ origin, cached, score });
      }

      if (candidates.length === 0) continue;
      candidates.sort((a, b) => a.score - b.score);

      // 当存在多个相近的优质起点（如西院/东院民房或大队部）时，按社员序号自然分流
      const pickIdx = (candidates.length >= 2 && candidates[1].score - candidates[0].score < 14)
        ? (i % 2)
        : 0;
      const picked = candidates[pickIdx];
      const basePath = picked.cached.path;

      const finalPath = basePath.slice(0, basePath.length - 1).map((pt) => ({ x: pt.x, z: pt.z }));
      finalPath.push(workWorld);
      if (finalPath.length < 2 || !this._isCommutePathDry(finalPath)) continue;

      fig.userData.commute = {
        path: finalPath,
        speed: isIdle ? 1.15 : 1.35,
        cycleDuration: isIdle ? (26 + (i % 5) * 3) : undefined,
        homeDwell: isIdle ? 3.5 : undefined,
        parentWorld
      };
    }
  }

  _updateShadowCenter(cx, cz, force = false) {
    if (!this.sunLight) return;
    const dx = cx - this._lastShadowCenter.x;
    const dz = cz - this._lastShadowCenter.z;
    if (!force && Math.hypot(dx, dz) <= 26) return;
    const sx = Math.round(cx / 8) * 8;
    const sz = Math.round(cz / 8) * 8;
    this._lastShadowCenter.x = sx;
    this._lastShadowCenter.z = sz;
    this.sunLight.position.set(sx + 56, 78, sz + 42);
    this.sunLight.target.position.set(sx, 0, sz);
    this.sunLight.target.updateMatrixWorld();
    this.renderer.shadowMap.needsUpdate = true;
  }

  _applyWeatherLighting(state) {
    const termIdx = (((state.termIndex || 0) % 24) + 24) % 24;
    const term = getSolarTerm(termIdx);
    const season = term ? term.season : (isWinterTerm(termIdx) ? '冬' : '春');
    const base = SEASON_THEMES[season] || SEASON_THEMES['春'];

    let bg = base.bg;
    let fogDens = base.fogDens;
    let hemiSky = base.hemiSky;
    let hemiGround = base.hemiGround;
    let hemiInt = base.hemiInt;
    let sunCol = base.sunCol;
    let sunInt = base.sunInt;
    let grassCol = base.grass;

    if (state.droughtActive) {
      bg = 0xebd8b8;
      fogDens = 0.0028;
      hemiSky = 0xfff0d4;
      hemiGround = 0x99794c;
      hemiInt = 0.92;
      sunCol = 0xffd796;
      sunInt = 2.30;
      grassCol = 0xdcc088;
    } else if (state.weather === '喜雨') {
      bg = 0xc0d2dc;
      fogDens = 0.0033;
      hemiSky = 0xd6e4ec;
      hemiGround = 0x626b64;
      hemiInt = 0.86;
      sunCol = 0xdce8f0;
      sunInt = 1.35;
    }

    // 原地微调共享材质季节色相（保留常青松柏与竹林，0 重建开销）
    if (this.mats.grass) this.mats.grass.color.setHex(grassCol);
    if (this.mats.foliageDeep) this.mats.foliageDeep.color.setHex(base.foliageDeep);
    if (this.mats.foliageMid) this.mats.foliageMid.color.setHex(base.foliageMid);
    if (this.mats.foliageWillow) this.mats.foliageWillow.color.setHex(base.foliageWillow);

    if (this.blossomGroup) this.blossomGroup.visible = (season === '春');
    if (this.snowCapGroup) this.snowCapGroup.visible = (season === '冬');

    this._lightTarget = {
      bg: new THREE.Color(bg),
      hemiSky: new THREE.Color(hemiSky),
      hemiGround: new THREE.Color(hemiGround),
      sunCol: new THREE.Color(sunCol),
      fogDens,
      hemiInt,
      sunInt
    };

    if (!this._lightInitialized) {
      this._lightInitialized = true;
      this.outdoorScene.background.copy(this._lightTarget.bg);
      this.outdoorScene.fog.color.copy(this._lightTarget.bg);
      this.outdoorScene.fog.density = fogDens;
      this.hemiLight.color.copy(this._lightTarget.hemiSky);
      this.hemiLight.groundColor.copy(this._lightTarget.hemiGround);
      this.hemiLight.intensity = hemiInt;
      this.sunLight.color.copy(this._lightTarget.sunCol);
      this.sunLight.intensity = sunInt;
    }

    // 切换单 Draw Call 天气粒子模式
    let nextMode = 'none';
    if (state.weather === '喜雨') {
      nextMode = 'rain';
    } else if (state.droughtActive) {
      nextMode = 'dust';
    } else if (termIdx >= 19) {
      nextMode = 'snow';
    } else if (season === '春') {
      nextMode = 'petals';
    }
    this._setWeatherMode(nextMode);
  }

  _setWeatherMode(mode) {
    if (this.weatherMode === mode) return;
    this.weatherMode = mode;
    if (mode === 'none') {
      this.weatherPoints.visible = false;
      return;
    }
    this.weatherPoints.visible = true;
    if (mode === 'rain') {
      this.weatherMat.map = this._rainStreakTex;
      this.weatherMat.color.setHex(0xc8e4f8);
      this.weatherMat.size = 0.85;
      this.weatherMat.opacity = 0.62;
    } else if (mode === 'dust') {
      this.weatherMat.map = this._particleTex;
      this.weatherMat.color.setHex(0xe8c78a);
      this.weatherMat.size = 0.62;
      this.weatherMat.opacity = 0.46;
    } else if (mode === 'snow') {
      this.weatherMat.map = this._particleTex;
      this.weatherMat.color.setHex(0xf7fbff);
      this.weatherMat.size = 0.62;
      this.weatherMat.opacity = 0.86;
    } else {
      // Spring pink petals
      this.weatherMat.map = this._particleTex;
      this.weatherMat.color.setHex(0xf8bfd0);
      this.weatherMat.size = 0.56;
      this.weatherMat.opacity = 0.80;
    }
    this.weatherMat.needsUpdate = true;
  }

  enterInterior(tileId, state) {
    if (this._isPlacementMode()) {
      this.cancelBuildMode();
    }
    this.mode = 'interior';
    this.interiorTileId = tileId;
    this._zeroVelocity();
    if (this.hoverRing) this.hoverRing.visible = false;
    if (this.villagerSelectionRing) this.villagerSelectionRing.visible = false;
    this._clearHoveredVillager();

    const isPortrait = this.canvas.clientWidth < this.canvas.clientHeight;
    const targetDist = isPortrait ? 19.5 : 15.5;
    this.interiorCam.targetYaw = 0.68;
    this.interiorCam.targetPitch = 0.56;
    this.interiorCam.targetDist = targetDist;
    // 平滑推近入室滑行感
    this.interiorCam.yaw = 0.50;
    this.interiorCam.pitch = 0.62;
    this.interiorCam.dist = targetDist + 3.2;

    return this._buildInterior(tileId, state);
  }

  _clearInteriorScene() {
    if (this.interiorScene) {
      this.disposeGroup(this.interiorScene);
      this.interiorScene = null;
    }
    if (this.interiorHitRoot) {
      this.disposeGroup(this.interiorHitRoot);
    }
    this._interiorActionGroups.clear();
    if (Array.isArray(this._interiorActionList)) {
      this._interiorActionList.length = 0;
    }
    this._hoveredInteriorId = null;
    this.interiorHotspots = [];
  }

  _applyBuiltInterior(built) {
    this._clearInteriorScene();
    this.interiorScene = built ? built.scene : null;
    this.interiorHotspots = (built && built.hotspots) || [];
    if (!Array.isArray(this._interiorActionList)) {
      this._interiorActionList = [];
    }

    // 收集室内互动根节点用于桌面悬停轻脉动
    if (this.interiorScene) {
      for (const child of this.interiorScene.children) {
        let actId = child.userData && child.userData.interiorAction ? child.userData.interiorAction.id : null;
        if (!actId) {
          child.traverse((sub) => {
            if (!actId && sub.userData && sub.userData.interiorAction) {
              actId = sub.userData.interiorAction.id;
            }
          });
        }
        if (actId && !this._interiorActionGroups.has(actId)) {
          child.userData._origScale = child.scale.clone();
          this._interiorActionGroups.set(actId, child);
          this._interiorActionList.push({ id: actId, group: child });
        }
      }
    }

    // 为每个室内热点构建 1.8x1.8x1.8 宽容不可见命中盒，保证手机点选零漏点
    for (const sp of this.interiorHotspots) {
      if (!sp || !sp.pos) continue;
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), this.hitMat);
      box.position.set(sp.pos.x, Math.max(0.9, sp.pos.y - 0.65), sp.pos.z);
      box.userData.interiorAction = sp;
      this.interiorHitRoot.add(box);
    }
    if (this.interiorHitRoot) {
      this.interiorHitRoot.updateMatrixWorld(true);
    }
    if (this.renderer && this.renderer.shadowMap) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  async _buildInterior(tileId, state) {
    const seq = ++this.interiorLoadSeq;
    const customLoader = typeof this._interiorScenesLoader === 'function' ? this._interiorScenesLoader : null;

    // 模块已缓存时同步构建，避免室内状态刷新产生异步闪烁
    if (!customLoader && _interiorScenesModule) {
      this.interiorLoading = false;
      const built = _interiorScenesModule.createInteriorScene(tileId, state, this.mats);
      this._applyBuiltInterior(built);
      return built;
    }

    // 首次按需动态加载室内模块：先清理旧场景残留，防止快速切房闪现旧室内
    this._clearInteriorScene();
    this.interiorLoading = true;
    try {
      const mod = await (customLoader ? customLoader() : loadInteriorScenesModule());
      if (seq !== this.interiorLoadSeq || this.mode !== 'interior' || this.interiorTileId !== tileId) {
        return null;
      }
      this.interiorLoading = false;
      const latestState = this._lastState || state;
      const built = mod.createInteriorScene(tileId, latestState, this.mats);
      if (seq !== this.interiorLoadSeq || this.mode !== 'interior' || this.interiorTileId !== tileId) {
        if (built && built.scene) this.disposeGroup(built.scene);
        return null;
      }
      this._applyBuiltInterior(built);
      return built;
    } catch (err) {
      if (seq === this.interiorLoadSeq) {
        this.interiorLoading = false;
        if (this.mode === 'interior') {
          this.exitInterior();
        }
      }
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[Engine3D] Failed to lazy-load InteriorScenes:', err);
      }
      return null;
    }
  }

  exitInterior() {
    this.interiorLoadSeq += 1;
    this.interiorLoading = false;
    this.mode = 'outdoor';
    this.interiorTileId = null;
    this._zeroVelocity();
    this._clearInteriorScene();
    if (this.renderer && this.renderer.shadowMap) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  focusTile(tileId, { uiOffsetY = 0, uiOffsetX = 0, onlyIfOccluded = false, zoom = true } = {}) {
    const p = this.entityPosMap.get(tileId);
    if (!p) return;
    const baseY = Math.max(0, getTerrainHeight(p.x, p.z));
    const cam = this.outdoorCam;

    if (onlyIfOccluded) {
      const scr = this.projectToScreen(this._tmpVec.set(p.x, baseY + 1.0, p.z));
      const w = Math.max(1, this.canvas.clientWidth);
      const h = Math.max(1, this.canvas.clientHeight);
      const isMobile = w <= 768;
      const leftSafe = Math.max(56, w * 0.08);
      const rightSafe = w - Math.max(56, w * 0.08) - (uiOffsetX < 0 ? Math.abs(uiOffsetX) * w * 1.45 : 0);
      const topSafe = isMobile ? 148 : 88;
      const bottomSafe = h - (isMobile ? 96 : 72) - (uiOffsetY > 0 ? uiOffsetY * h * 1.5 : 0);
      if (scr && scr.x >= leftSafe && scr.x <= rightSafe && scr.y >= topSafe && scr.y <= bottomSafe) {
        return;
      }
    }

    this._zeroVelocity();

    const isPortrait = this.canvas.clientWidth < this.canvas.clientHeight;
    const dist = zoom ? Math.min(cam.targetDist, isPortrait ? 30 : 24) : cam.targetDist;
    if (zoom) {
      cam.targetDist = dist;
    }

    // 根据视口安全偏移计算目标点：
    // uiOffsetY > 0 -> 目标点向相机方向偏移，使地块处于快捷栏上方
    // uiOffsetX < 0 -> 目标点向右偏移，使地块处于右侧检查器左侧
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const visH = 2 * dist * Math.tan(fovRad * 0.5);
    const visW = visH * this.camera.aspect;
    const shiftTowardCam = (uiOffsetY * visH) / Math.max(0.45, Math.sin(cam.targetPitch));
    const shiftRight = -uiOffsetX * visW;
    const sinY = Math.sin(cam.targetYaw);
    const cosY = Math.cos(cam.targetYaw);

    cam.targetTx = clamp(p.x + sinY * shiftTowardCam + cosY * shiftRight, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
    cam.targetTz = clamp(p.z + cosY * shiftTowardCam - sinY * shiftRight, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
    cam.targetTy = Math.max(0, getTerrainHeight(cam.targetTx, cam.targetTz));
  }

  rotateBy(deltaYaw) {
    if (this.mode === 'interior') {
      const cam = this.interiorCam;
      const next = cam.targetYaw + deltaYaw;
      if (deltaYaw > 0) {
        cam.targetYaw = next > 1.32 ? 0.25 : Math.max(0.25, next);
      } else if (deltaYaw < 0) {
        cam.targetYaw = next < 0.25 ? 1.32 : Math.min(1.32, next);
      }
      return;
    }
    this.outdoorCam.targetYaw += deltaYaw;
  }

  zoomBy(deltaDist) {
    const isInterior = this.mode === 'interior';
    const cam = isInterior ? this.interiorCam : this.outdoorCam;
    const minD = isInterior ? 8.5 : 11;
    const maxD = isInterior ? 26 : 155;
    const scale = isInterior ? 1 : Math.max(0.65, cam.targetDist / 34);
    cam.targetDist = clamp(cam.targetDist + deltaDist * scale, minD, maxD);
  }

  resetCamera() {
    this._zeroVelocity();
    const isPortrait = this.canvas.clientWidth < this.canvas.clientHeight;
    if (this.mode === 'interior') {
      this.interiorCam.targetYaw = 0.68;
      this.interiorCam.targetPitch = 0.56;
      this.interiorCam.targetDist = isPortrait ? 19.5 : 15.5;
    } else {
      Object.assign(this.outdoorCam, {
        targetYaw: 0.42, targetPitch: 0.62, targetDist: isPortrait ? 44 : 36,
        targetTx: -6, targetTy: 0.2, targetTz: 2
      });
    }
  }

  projectToScreen(vec3, out) {
    if (!vec3 || !this.camera || !this.canvas) return null;
    _projScratch.copy(vec3).project(this.camera);
    if (_projScratch.z > 1) return null;
    const target = out || _projOut;
    target.x = (_projScratch.x * 0.5 + 0.5) * this.canvas.clientWidth;
    target.y = (-_projScratch.y * 0.5 + 0.5) * this.canvas.clientHeight;
    return target;
  }

  _updateKeyboard(dt) {
    if (this.mode === 'interior' || !this.keys || this.keys.size === 0) return;
    const cam = this.outdoorCam;
    const speed = (cam.dist * 0.95 + 4.0) * dt;
    const cosY = Math.cos(cam.yaw), sinY = Math.sin(cam.yaw);
    let forward = 0, right = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;
    if (this.keys.has('KeyQ')) cam.targetYaw -= 1.6 * dt;
    if (this.keys.has('KeyE')) cam.targetYaw += 1.6 * dt;

    if (forward || right) {
      this._zeroVelocity();
      cam.targetTx = clamp(cam.targetTx + (right * cosY - forward * sinY) * speed, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
      cam.targetTz = clamp(cam.targetTz + (-right * sinY - forward * cosY) * speed, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
      cam.targetTy = Math.max(0, getTerrainHeight(cam.targetTx, cam.targetTz));
    }
  }

  _updateLightingLerp(dt) {
    if (!this._lightTarget) return;
    const lk = 1 - Math.exp(-3.2 * dt);
    const t = this._lightTarget;
    this.outdoorScene.background.lerp(t.bg, lk);
    this.outdoorScene.fog.color.lerp(t.bg, lk);
    this.outdoorScene.fog.density += (t.fogDens - this.outdoorScene.fog.density) * lk;
    this.hemiLight.color.lerp(t.hemiSky, lk);
    this.hemiLight.groundColor.lerp(t.hemiGround, lk);
    this.hemiLight.intensity += (t.hemiInt - this.hemiLight.intensity) * lk;
    this.sunLight.color.lerp(t.sunCol, lk);
    this.sunLight.intensity += (t.sunInt - this.sunLight.intensity) * lk;
  }

  _updateWeatherPoints(timeSec, dt) {
    if (!this.weatherPoints || !this.weatherPoints.visible) return;
    const posAttr = this.weatherPoints.geometry.attributes.position;
    const arr = posAttr.array;
    const mode = this.weatherMode;
    const cx = this.outdoorCam.tx;
    const cz = this.outdoorCam.tz;
    const baseY = Math.max(0, this.outdoorCam.ty);
    const halfSpan = 55;
    const fullSpan = 110;

    for (let i = 0; i < WEATHER_COUNT; i++) {
      const m = this.weatherMeta[i];
      const i3 = i * 3;
      let x = arr[i3];
      let y = arr[i3 + 1];
      let z = arr[i3 + 2];

      if (mode === 'rain') {
        x -= 3.6 * m.speed * dt;
        y -= 17.5 * m.speed * dt;
        z -= 1.1 * m.speed * dt;
      } else if (mode === 'dust') {
        x += (2.8 + Math.sin(timeSec * 0.9 + m.phase) * 1.1) * m.speed * dt;
        y += Math.sin(timeSec * 1.4 + m.phase) * 0.35 * dt - 0.15 * dt;
        z += (0.8 + m.driftZ * 0.5) * dt;
      } else if (mode === 'snow') {
        x += (Math.sin(timeSec * 1.1 + m.phase) * 0.9 + 0.35) * dt;
        y -= 2.1 * m.speed * dt;
        z += Math.cos(timeSec * 0.9 + m.phase) * 0.65 * dt;
      } else {
        // Spring floating petals
        x += (Math.sin(timeSec * 1.3 + m.phase) * 1.25 + 0.65) * dt;
        y -= 1.3 * m.speed * dt;
        z += Math.cos(timeSec * 1.0 + m.phase) * 0.85 * dt;
      }

      if (y < baseY + 0.3) {
        y = baseY + (mode === 'dust' ? 1.5 + Math.random() * 11 : 21 + Math.random() * 6);
        x = cx + (Math.random() - 0.5) * fullSpan;
        z = cz + (Math.random() - 0.5) * fullSpan;
      } else if (y > baseY + 28) {
        y = baseY + 1.0 + Math.random() * 4;
      }

      let dx = x - cx;
      if (dx < -halfSpan || dx > halfSpan) {
        dx = ((((dx + halfSpan) % fullSpan) + fullSpan) % fullSpan) - halfSpan;
        x = cx + dx;
      }
      let dz = z - cz;
      if (dz < -halfSpan || dz > halfSpan) {
        dz = ((((dz + halfSpan) % fullSpan) + fullSpan) % fullSpan) - halfSpan;
        z = cz + dz;
      }

      arr[i3] = x;
      arr[i3 + 1] = y;
      arr[i3 + 2] = z;
    }
    posAttr.needsUpdate = true;
  }

  _updateChimneySmoke(timeSec, dt) {
    if (!Array.isArray(this.smokePuffs) || this.smokePuffs.length === 0) return;
    const chimneys = this.animRefs && this.animRefs.chimneys;
    const poolLen = this.smokePuffs.length;
    if (chimneys && chimneys.length > 0) {
      this._smokeTimer = (this._smokeTimer || 0) + dt;
      const emitInterval = Math.max(0.24, 0.42 / Math.min(3, chimneys.length));
      if (this._smokeTimer >= emitInterval) {
        this._smokeTimer = 0;
        const chIdx = (this._smokeChimneyIdx || 0) % chimneys.length;
        const ch = chimneys[chIdx];
        this._smokeChimneyIdx = (chIdx + 1) % chimneys.length;

        let cx = 0, cy = 0, cz = 0;
        if (ch && typeof ch.getWorldPosition === 'function') {
          const tmpPos = this._tmpVec || _smokePosScratch;
          ch.getWorldPosition(tmpPos);
          cx = tmpPos.x; cy = tmpPos.y; cz = tmpPos.z;
        } else if (ch) {
          cx = ch.x || 0; cy = ch.y || 0; cz = ch.z || 0;
        }

        const cursor = (this._smokeCursor || 0) % poolLen;
        const puff = this.smokePuffs[cursor];
        this._smokeCursor = (cursor + 1) % poolLen;
        puff.active = true;
        puff.age = 0;
        puff.maxAge = 3.0 + Math.random() * 1.1;
        puff.x = cx + (Math.random() - 0.5) * 0.14;
        puff.y = cy;
        puff.z = cz + (Math.random() - 0.5) * 0.14;
        puff.vx = 0.42 + Math.random() * 0.25;
        puff.vy = 0.78 + Math.random() * 0.28;
        puff.vz = 0.14 + (Math.random() - 0.5) * 0.18;
        puff.sprite.visible = true;
      }
    }

    for (let i = 0; i < poolLen; i++) {
      const p = this.smokePuffs[i];
      if (!p.active) continue;
      p.age += dt;
      const t = p.age / p.maxAge;
      if (t >= 1) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      p.x += (p.vx + Math.sin(timeSec * 1.4 + p.phase) * 0.16) * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.sprite.position.set(p.x, p.y, p.z);
      const sc = 0.48 + t * 1.45;
      p.sprite.scale.set(sc, sc, 1);
      const fadeIn = Math.min(1, t / 0.18);
      const fadeOut = 1 - t;
      p.mat.opacity = fadeIn * fadeOut * 0.34;
    }
  }

  _updateTapRipples(dt) {
    if (!Array.isArray(this.tapRipples) || this.tapRipples.length === 0) return;
    for (let i = 0; i < this.tapRipples.length; i++) {
      const r = this.tapRipples[i];
      if (!r.mesh.visible) continue;
      r.age += dt;
      const t = r.age / r.maxAge;
      if (t >= 1) {
        r.mesh.visible = false;
        continue;
      }
      const ease = 1 - (1 - t) * (1 - t);
      const rad = r.startR + (r.endR - r.startR) * ease;
      r.mesh.scale.set(rad, 1, rad);
      r.mat.opacity = (1 - t) * 0.72;
    }
  }

  _updateBurstPool(dt) {
    if (!this._burstDirty || !Array.isArray(this._burstSlots) || !this.burstMesh) return;
    let anyActive = false;
    const dummy = this._tmpDummy;

    for (let i = 0; i < BURST_POOL_SIZE; i++) {
      const s = this._burstSlots[i];
      if (!s.active) continue;
      s.age += dt;
      const t = s.age / s.maxAge;
      if (t >= 1) {
        s.active = false;
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        this.burstMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      anyActive = true;
      s.vy -= 8.8 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.rot += s.rotSpeed * dt;

      const pop = t < 0.15 ? t / 0.15 : 1 - ((t - 0.15) / 0.85);
      const sc = Math.max(0.001, s.baseScale * pop);
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(s.rot, s.rot * 0.7, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      this.burstMesh.setMatrixAt(i, dummy.matrix);
    }

    this.burstMesh.instanceMatrix.needsUpdate = true;
    this._burstDirty = anyActive;
  }

  _updateInteriorHoverPulse(timeSec, dt) {
    const list = this._interiorActionList;
    const lerpK = 1 - Math.exp(-14 * dt);
    const pulse = 1 + 0.032 * (0.5 + 0.5 * Math.sin(timeSec * 6.0));
    if (Array.isArray(list) && list.length > 0) {
      for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        const grp = entry.group;
        const orig = grp.userData._origScale;
        if (!orig) continue;
        const mul = entry.id === this._hoveredInteriorId ? pulse : 1.0;
        grp.scale.x += (orig.x * mul - grp.scale.x) * lerpK;
        grp.scale.y += (orig.y * mul - grp.scale.y) * lerpK;
        grp.scale.z += (orig.z * mul - grp.scale.z) * lerpK;
      }
      return;
    }
    if (!this._interiorActionGroups || this._interiorActionGroups.size === 0) return;
    for (const [id, grp] of this._interiorActionGroups.entries()) {
      const orig = grp.userData._origScale;
      if (!orig) continue;
      const mul = id === this._hoveredInteriorId ? pulse : 1.0;
      grp.scale.x += (orig.x * mul - grp.scale.x) * lerpK;
      grp.scale.y += (orig.y * mul - grp.scale.y) * lerpK;
      grp.scale.z += (orig.z * mul - grp.scale.z) * lerpK;
    }
  }

  renderFrame(timeSec, dt) {
    const safeDt = clamp(dt || 0.016, 0.0001, 0.08);
    this._frameCount = (this._frameCount || 0) + 1;
    this._updateKeyboard(safeDt);

    const isInterior = this.mode === 'interior' && Boolean(this.interiorScene);
    const cam = isInterior ? this.interiorCam : this.outdoorCam;

    // 释放后的惯性滑行 + 软边界平滑回弹
    if (this._pointerCount === 0 && this.vel) {
      const decay = Math.exp(-7.5 * safeDt);
      if (isInterior) {
        if (Math.abs(this.vel.yaw) > 0.01) {
          cam.targetYaw = clamp(cam.targetYaw + this.vel.yaw * safeDt, INTERIOR_MIN_YAW, INTERIOR_MAX_YAW);
          this.vel.yaw *= decay;
        } else {
          this.vel.yaw = 0;
        }
      } else {
        if (Math.abs(this.vel.tx) > 0.015 || Math.abs(this.vel.tz) > 0.015) {
          cam.targetTx = clamp(cam.targetTx + this.vel.tx * safeDt, WORLD_BOUNDS.minX - OVERSCROLL, WORLD_BOUNDS.maxX + OVERSCROLL);
          cam.targetTz = clamp(cam.targetTz + this.vel.tz * safeDt, WORLD_BOUNDS.minZ - OVERSCROLL, WORLD_BOUNDS.maxZ + OVERSCROLL);
          this.vel.tx *= decay;
          this.vel.tz *= decay;
        } else {
          this.vel.tx = 0;
          this.vel.tz = 0;
        }

        if (Math.abs(this.vel.yaw) > 0.01) {
          cam.targetYaw += this.vel.yaw * safeDt;
          this.vel.yaw *= decay;
        } else {
          this.vel.yaw = 0;
        }

        // 越界弹性回弹到 WORLD_BOUNDS 内部
        const springK = 1 - Math.exp(-10 * safeDt);
        let bounced = false;
        if (cam.targetTx < WORLD_BOUNDS.minX) {
          cam.targetTx += (WORLD_BOUNDS.minX - cam.targetTx) * springK;
          if (this.vel.tx < 0) this.vel.tx *= 0.45;
          bounced = true;
        } else if (cam.targetTx > WORLD_BOUNDS.maxX) {
          cam.targetTx += (WORLD_BOUNDS.maxX - cam.targetTx) * springK;
          if (this.vel.tx > 0) this.vel.tx *= 0.45;
          bounced = true;
        }
        if (cam.targetTz < WORLD_BOUNDS.minZ) {
          cam.targetTz += (WORLD_BOUNDS.minZ - cam.targetTz) * springK;
          if (this.vel.tz < 0) this.vel.tz *= 0.45;
          bounced = true;
        } else if (cam.targetTz > WORLD_BOUNDS.maxZ) {
          cam.targetTz += (WORLD_BOUNDS.maxZ - cam.targetTz) * springK;
          if (this.vel.tz > 0) this.vel.tz *= 0.45;
          bounced = true;
        }
        if (bounced || Math.abs(this.vel.tx) > 0.015 || Math.abs(this.vel.tz) > 0.015) {
          const cx = clamp(cam.targetTx, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
          const cz = clamp(cam.targetTz, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
          cam.targetTy = Math.max(0, getTerrainHeight(cx, cz));
        }
      }
    }

    // 帧率无关指数平滑阻尼
    const k = 1 - Math.exp(-12 * safeDt);
    cam.yaw += (cam.targetYaw - cam.yaw) * k;
    cam.pitch += (cam.targetPitch - cam.pitch) * k;
    cam.dist += (cam.targetDist - cam.dist) * k;
    if (!isInterior) {
      cam.tx += (cam.targetTx - cam.tx) * k;
      cam.ty += (cam.targetTy - cam.ty) * k;
      cam.tz += (cam.targetTz - cam.tz) * k;
    }

    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    this.camera.position.set(
      cam.tx + Math.sin(cam.yaw) * cp * cam.dist,
      cam.ty + sp * cam.dist,
      cam.tz + Math.cos(cam.yaw) * cp * cam.dist
    );
    this.camera.lookAt(cam.tx, cam.ty, cam.tz);

    if (isInterior) {
      this._updateInteriorHoverPulse(timeSec, safeDt);
    } else {
      // 高空全景（cameraDist > 85m）对非显著微观装饰自动隔帧降频，降低极限拉远 CPU/GPU 开销
      const isFarPanorama = cam.dist > FAR_PANORAMA_DIST;
      const runMicroAnim = !isFarPanorama || (this._frameCount & 1) === 0;

      // 室外动态生态、相机跟随阴影与季节氛围更新
      this._updateShadowCenter(cam.tx, cam.tz, false);
      this._updateLightingLerp(safeDt);

      if (this.mats && this.mats.windUniform) {
        this.mats.windUniform.value = timeSec;
      }
      if (this.mats && this.mats.textures && this.mats.textures.waterBump) {
        this.mats.textures.waterBump.offset.x = (timeSec * 0.14) % 1;
        this.mats.textures.waterBump.offset.y = (timeSec * 0.05) % 1;
      }

      const flags = this.animRefs && this.animRefs.flags;
      if (runMicroAnim && flags && flags.length) {
        const flagRotY = Math.sin(timeSec * 4.8) * 0.24;
        for (let i = 0; i < flags.length; i++) {
          flags[i].rotation.y = flagRotY;
        }
      }

      const drones = this.animRefs && this.animRefs.drones;
      if (drones && drones.length) {
        const droneY = 3.45 + Math.sin(timeSec * 3.5) * 0.16;
        const droneRotY = timeSec * 0.8;
        for (let i = 0; i < drones.length; i++) {
          const drone = drones[i];
          drone.position.y = droneY;
          drone.rotation.y = droneRotY;
        }
      }

      if (this.villagerAnimator && this.animRefs && this.animRefs.villagers) {
        this.villagerAnimator.update(
          this.animRefs.villagers,
          timeSec,
          safeDt,
          this.camera,
          getTerrainHeight,
          this._lastState,
          this._villagerHooks
        );
      }
      if (this.workParticles) {
        this.workParticles.update(safeDt, this.outdoorCam ? this.outdoorCam.dist : 0);
      }

      const animals = this.animRefs && this.animRefs.animals;
      if (runMicroAnim && animals && animals.length) {
        for (let i = 0; i < animals.length; i++) {
          const animal = animals[i];
          if (animal.userData.baseY === undefined) animal.userData.baseY = animal.position.y;
          if (animal.userData.baseRotY === undefined) animal.userData.baseRotY = animal.rotation.y;
          const ph = timeSec * 1.9 + (animal.userData.phase ?? i * 1.7);
          animal.position.y = animal.userData.baseY + Math.max(0, Math.sin(ph)) * 0.04;
          animal.rotation.y = animal.userData.baseRotY + Math.sin(ph * 0.45) * 0.16;
          animal.rotation.x = Math.sin(ph * 0.9) * 0.04;
        }
      }

      const readyIcons = this.animRefs && this.animRefs.readyIcons;
      if (readyIcons && readyIcons.length) {
        for (let i = 0; i < readyIcons.length; i++) {
          const icon = readyIcons[i];
          if (icon.userData.baseY === undefined) icon.userData.baseY = icon.position.y;
          if (icon.userData.baseScale === undefined) icon.userData.baseScale = icon.scale.x || 1;
          const ph = timeSec * 3.2 + (icon.userData.phase ?? i * 1.3);
          icon.position.y = icon.userData.baseY + Math.sin(ph) * 0.22;
          const sc = icon.userData.baseScale * (0.9 + Math.sin(ph * 1.5) * 0.16);
          icon.scale.set(sc, sc, 1);
        }
      }

      if (runMicroAnim && this.canalDucks && this.canalDucks.length > 0 && this.canalCurve) {
        const duckCount = this.canalDucks.length;
        for (let i = 0; i < duckCount; i++) {
          const duck = this.canalDucks[i];
          const offset = duck.userData.u ?? duck.userData.curveOffset ?? (i / duckCount);
          const speed = duck.userData.speed ?? 0.012;
          const lateral = duck.userData.lateral ?? 0;
          const phase = duck.userData.phase ?? i * 2.1;
          const u = 0.05 + ((((timeSec * speed + offset) % 0.88) + 0.88) % 0.88);
          const pt = this.canalCurve.getPointAt(u, _duckPt);
          const tan = this.canalCurve.getTangentAt(u, _duckTan);
          const tLen = Math.hypot(tan.x, tan.z) || 1;
          const nx = -tan.z / tLen;
          const nz = tan.x / tLen;
          const wx = pt.x + nx * lateral;
          const wz = pt.z + nz * lateral;
          const ly = getTerrainHeight(pt.x + nx * 1.9, pt.z + nz * 1.9) + 0.58;
          const ry = getTerrainHeight(pt.x - nx * 1.9, pt.z - nz * 1.9) + 0.58;
          const waterY = Math.abs(pt.y) > 0.01 ? pt.y : (ly + ry) * 0.5;
          duck.position.set(wx, waterY + Math.sin(timeSec * 3.6 + phase) * 0.045, wz);
          duck.rotation.y = Math.atan2(tan.x, tan.z);
          duck.rotation.z = Math.sin(timeSec * 2.8 + phase) * 0.06;
        }
      }

      if (this.selectionRing && this.selectionRing.visible) {
        const baseR = this.selectionRing.userData.baseR || 5;
        const wave = Math.sin(timeSec * 4.2);
        const r = baseR * (1 + wave * 0.028);
        this.selectionRing.scale.set(r, 1, r);
        this._selRingMat.opacity = 0.78 + wave * 0.18;
        this._selInnerMat.opacity = 0.24 + wave * 0.12;
      }

      if (this.villagerSelectionRing) {
        if (this.selectedVillagerId && this.mode === 'outdoor' && !this._isPlacementMode()) {
          let fig = this._selectedVillagerRef;
          if (!fig || !fig.parent) {
            fig = this._findVillagerObjectById(this.selectedVillagerId);
            this._selectedVillagerRef = fig;
          }
          if (fig && fig.visible !== false) {
            const vPos = this._villagerWorldPos || (this._villagerWorldPos = new THREE.Vector3());
            fig.getWorldPosition(vPos);
            const gy = getTerrainHeight(vPos.x, vPos.z);
            this.villagerSelectionRing.position.set(
              vPos.x,
              Math.max(gy, vPos.y) + 0.08,
              vPos.z
            );
            const vWave = Math.sin(timeSec * 4.6);
            const vSc = 1 + vWave * 0.06;
            this.villagerSelectionRing.scale.set(vSc, 1, vSc);
            this._villagerSelOuterMat.opacity = 0.76 + vWave * 0.18;
            this._villagerSelInnerMat.opacity = 0.24 + vWave * 0.10;
            this.villagerSelectionRing.visible = true;
          } else {
            this.villagerSelectionRing.visible = false;
          }
        } else if (this.villagerSelectionRing.visible) {
          this.villagerSelectionRing.visible = false;
        }
      }

      if (this._isPlacementMode() && this._placement && this.buildOverlayRoot && this.buildOverlayRoot.visible) {
        if (this._ghostFollowCenter && (this.mode === 'build' || this.mode === 'move')) {
          this._snapWorldToPreviewGrid(this.outdoorCam.tx, this.outdoorCam.tz);
          if (
            this._pointerCount === 0 &&
            Math.abs(this.vel.tx) < 0.02 &&
            Math.abs(this.vel.tz) < 0.02 &&
            Math.hypot(this.outdoorCam.targetTx - this.outdoorCam.tx, this.outdoorCam.targetTz - this.outdoorCam.tz) < 0.08
          ) {
            this._ghostFollowCenter = false;
          }
        }
        // 3D 虚影轻柔悬浮 ±0.05m（绝不触发 shadowMap 重建）
        this.ghostModelContainer.position.y = Math.sin(timeSec * 4.2) * 0.05;
        if (this.ghostAuraRing.visible) {
          const baseR = this.ghostAuraRing.userData.baseR || 12;
          const auraR = baseR * (1 + Math.sin(timeSec * 3.0) * 0.012);
          this.ghostAuraRing.scale.set(auraR, 1, auraR);
        }
        if (this._fpBorderMat) {
          const baseOp = this.mode === 'road_erase' && !this._placement.valid ? 0.56 : 0.86;
          this._fpBorderMat.opacity = clamp(baseOp + Math.sin(timeSec * 5.0) * 0.10, 0.35, 1.0);
        }
      }

      this._updateTapRipples(safeDt);
      this._updateBurstPool(safeDt);
      if (runMicroAnim) {
        const weatherDt = (this._weatherSkippedDt || 0) + safeDt;
        this._weatherSkippedDt = 0;
        this._updateWeatherPoints(timeSec, weatherDt);

        const smokeDt = (this._smokeSkippedDt || 0) + safeDt;
        this._smokeSkippedDt = 0;
        this._updateChimneySmoke(timeSec, smokeDt);
      } else {
        this._weatherSkippedDt = (this._weatherSkippedDt || 0) + safeDt;
        this._smokeSkippedDt = (this._smokeSkippedDt || 0) + safeDt;
      }
    }

    const activeScene = isInterior && this.interiorScene ? this.interiorScene : this.outdoorScene;
    this.renderer.render(activeScene, this.camera);
  }
}
