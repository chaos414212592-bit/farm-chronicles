import * as THREE from 'three';
import { createMaterialLibrary } from './TextureFactory.js';
import { getTerrainHeight } from '../data/terrainMath.js';
import { VillagerAnimator } from './VillagerAnimator.js';
import { createWorkParticlesSystem } from './WorkParticles3D.js';
import { AmbientLife3D } from './AmbientLife3D.js';
import { placementPreviewMethods } from './engine/placementPreview.js';
import { cameraControlMethods, VILLAGER_HOVER_THROTTLE_MS } from './engine/cameraControls.js';
import {
  weatherAndFxMethods,
  createFallbackParticleSprite,
  createRainStreakSprite
} from './engine/weatherAndFx.js';
import { worldSyncMethods } from './engine/worldSync.js';

export { VILLAGER_HOVER_THROTTLE_MS };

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

// 10× 全景高空拉远降频阈值（镜头距离超过 85m 时对远距微观装饰隔帧更新）
export const FAR_PANORAMA_DIST = 85;
export const QUALITY_STORAGE_KEY = 'farm_chronicles_quality_v1';
export const ECO_DEEP_IDLE_MS = 10000;

/**
 * 检测移动端/触屏设备，用于默认启用「清凉省电」渲染档位
 */
export function detectMobilePowerDevice(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return false;
  try {
    const coarse = typeof win.matchMedia === 'function' && win.matchMedia('(pointer: coarse)').matches;
    const ua = String(win.navigator && win.navigator.userAgent || '');
    const uaMobile = /Android|iPhone|iPad|iPod|Mobile|MicroMessenger/i.test(ua);
    const narrow = Number(win.innerWidth || 0) > 0 && win.innerWidth <= 820;
    return Boolean(uaMobile || (coarse && narrow));
  } catch {
    return false;
  }
}

export function resolveInitialQualityMode(storedMode, win = typeof window !== 'undefined' ? window : null) {
  if (storedMode === 'eco' || storedMode === 'hd') return storedMode;
  try {
    const saved = win && win.localStorage ? win.localStorage.getItem(QUALITY_STORAGE_KEY) : null;
    if (saved === 'eco' || saved === 'hd') return saved;
  } catch {
    // 忽略无痕模式或隐私存储异常
  }
  return detectMobilePowerDevice(win) ? 'eco' : 'hd';
}

/**
 * 自适应目标帧率：切后台停渲染；抽屉/暂停降频；省电档平时 30 FPS、手指拖动瞬间 45 FPS、长时间静止进一步稳频
 */
export function computeTargetFps({
  qualityMode = 'hd',
  hidden = false,
  drawerOrModalOpen = false,
  paused = false,
  cameraMoving = false,
  idleMs = 0
} = {}) {
  if (hidden) return 0;
  const isEco = qualityMode === 'eco';
  if (drawerOrModalOpen) return isEco ? 12 : 24;
  if (paused && !cameraMoving) return isEco ? 15 : 30;
  if (isEco) {
    if (cameraMoving) return 45;
    if (idleMs >= ECO_DEEP_IDLE_MS) return 20;
    return 30;
  }
  return 60;
}

// 模块级复用 scratch 对象，消除每帧热循环（鸭群曲线采样、标签投影）堆分配
const _duckPt = new THREE.Vector3();
const _duckTan = new THREE.Vector3();
const _projScratch = new THREE.Vector3();
const _projOut = { x: 0, y: 0 };

let _activeWorld3D = null;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function installPrototypeMethods(proto, ...methodGroups) {
  for (const group of methodGroups) {
    for (const key of Object.keys(group)) {
      Object.defineProperty(proto, key, {
        value: group[key],
        writable: true,
        configurable: true,
        enumerable: false
      });
    }
  }
}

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

    this.qualityMode = resolveInitialQualityMode(this.callbacks.qualityMode);
    const isEco = this.qualityMode === 'eco';

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isEco,
      powerPreference: isEco ? 'default' : 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isEco ? 1.15 : 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = isEco ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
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
    const shadowSize = isEco ? 512 : 1024;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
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
    this.ambientLife = new AmbientLife3D();
    this.outdoorScene.add(this.ambientLife.group);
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
    this._ambientSkippedDt = 0;
    this._ecoIdleMs = 0;

    this._bindControls();
    this._onResize();
    window.addEventListener('resize', () => this._onResize());
    this._registerRenderBudgetHook();
  }

  setQualityMode(mode) {
    const next = mode === 'eco' ? 'eco' : 'hd';
    const isEco = next === 'eco';
    const maxDpr = isEco ? 1.15 : 1.5;
    const targetFps = computeTargetFps({ qualityMode: next });
    const changed = this.qualityMode !== next;
    if (!changed) {
      return { mode: next, changed: false, maxDpr, targetFps };
    }
    this.qualityMode = next;
    this._ecoIdleMs = 0;
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    if (this.renderer) {
      this.renderer.setPixelRatio(Math.min(dpr, maxDpr));
      if (this.renderer.shadowMap) {
        this.renderer.shadowMap.type = isEco ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
        this.renderer.shadowMap.autoUpdate = false;
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
    if (this.sunLight && this.sunLight.shadow) {
      const sz = isEco ? 512 : 1024;
      if (this.sunLight.shadow.mapSize.x !== sz) {
        this.sunLight.shadow.mapSize.set(sz, sz);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
        if (this.renderer && this.renderer.shadowMap) {
          this.renderer.shadowMap.needsUpdate = true;
        }
      }
    }
    if (typeof this._onResize === 'function') this._onResize();
    return { mode: next, changed: true, maxDpr, targetFps };
  }

  isCameraActive() {
    if (this._pointerCount > 0 || (this.keys && this.keys.size > 0)) return true;
    const isEco = this.qualityMode === 'eco';
    const v = this.vel;
    const velPosEps = isEco ? 0.03 : 0.015;
    const velYawEps = isEco ? 0.008 : 0.002;
    if (v && (Math.abs(v.tx) > velPosEps || Math.abs(v.tz) > velPosEps || Math.abs(v.yaw) > velYawEps)) return true;
    const isInterior = this.mode === 'interior' && Boolean(this.interiorScene);
    const cam = isInterior ? this.interiorCam : this.outdoorCam;
    if (!cam) return false;
    const posEps = isEco ? 0.035 : 0.02;
    const angEps = isEco ? 0.0035 : 0.002;
    const distEps = isEco ? 0.07 : 0.04;
    return (
      (Number.isFinite(cam.targetTx) && Math.abs(cam.tx - cam.targetTx) > posEps) ||
      (Number.isFinite(cam.targetTz) && Math.abs(cam.tz - cam.targetTz) > posEps) ||
      (Number.isFinite(cam.targetYaw) && Math.abs(cam.yaw - cam.targetYaw) > angEps) ||
      (Number.isFinite(cam.targetPitch) && Math.abs(cam.pitch - cam.targetPitch) > angEps) ||
      (Number.isFinite(cam.targetDist) && Math.abs(cam.dist - cam.targetDist) > distEps)
    );
  }

  getCameraPoseSig() {
    const isInterior = this.mode === 'interior' && Boolean(this.interiorScene);
    const cam = isInterior ? this.interiorCam : this.outdoorCam;
    if (!cam) return `${this.mode}|0`;
    return `${this.mode}|${Math.round(cam.tx * 20)}|${Math.round(cam.tz * 20)}|${Math.round(cam.yaw * 200)}|${Math.round(cam.pitch * 200)}|${Math.round(cam.dist * 20)}`;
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

  projectToScreen(vec3, out) {
    if (!vec3 || !this.camera || !this.canvas) return null;
    _projScratch.copy(vec3).project(this.camera);
    if (_projScratch.z > 1) return null;
    const target = out || _projOut;
    target.x = (_projScratch.x * 0.5 + 0.5) * this.canvas.clientWidth;
    target.y = (-_projScratch.y * 0.5 + 0.5) * this.canvas.clientHeight;
    return target;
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
    const isEco = this.qualityMode === 'eco';
    const cameraActive = this.isCameraActive();
    if (isEco && !cameraActive) {
      this._ecoIdleMs = (this._ecoIdleMs || 0) + safeDt * 1000;
      if (this.vel) {
        this.vel.tx = 0;
        this.vel.tz = 0;
        this.vel.yaw = 0;
      }
      if (cam) {
        if (Number.isFinite(cam.targetYaw)) cam.yaw = cam.targetYaw;
        if (Number.isFinite(cam.targetPitch)) cam.pitch = cam.targetPitch;
        if (Number.isFinite(cam.targetDist)) cam.dist = cam.targetDist;
        if (!isInterior) {
          if (Number.isFinite(cam.targetTx)) cam.tx = cam.targetTx;
          if (Number.isFinite(cam.targetTy)) cam.ty = cam.targetTy;
          if (Number.isFinite(cam.targetTz)) cam.tz = cam.targetTz;
        }
      }
    } else {
      this._ecoIdleMs = 0;
    }
    this._updateCameraMotion(safeDt, isInterior, cam);

    if (isInterior) {
      this._updateInteriorHoverPulse(timeSec, safeDt);
    } else {
      // 高空全景（cameraDist > 85m）或手机省电档对非显著微观装饰自动隔帧降频；长时间无手势静止时进一步稳频
      const isFarPanorama = cam.dist > FAR_PANORAMA_DIST;
      const isEcoLongIdle = isEco && !cameraActive && (this._ecoIdleMs || 0) >= ECO_DEEP_IDLE_MS;
      const runMicroAnim = isEcoLongIdle
        ? (this._frameCount & 3) === 0
        : ((!isFarPanorama && !isEco) || (this._frameCount & 1) === 0);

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
      if (this.ambientLife) {
        if (runMicroAnim) {
          const ambDt = (this._ambientSkippedDt || 0) + safeDt;
          this._ambientSkippedDt = 0;
          const termIdx = this._lastState ? this._lastState.termIndex : 0;
          this.ambientLife.update(ambDt, timeSec, termIdx, this.outdoorCam ? this.outdoorCam.dist : 0);
        } else {
          this._ambientSkippedDt = (this._ambientSkippedDt || 0) + safeDt;
        }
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

      this._updatePlacementOverlay(timeSec);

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

installPrototypeMethods(
  FarmWorld3D.prototype,
  placementPreviewMethods,
  cameraControlMethods,
  weatherAndFxMethods,
  worldSyncMethods
);
