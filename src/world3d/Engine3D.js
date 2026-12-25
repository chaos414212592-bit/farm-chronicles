import * as THREE from 'three';
import { createMaterialLibrary } from './TextureFactory.js';
import {
  WORLD_BOUNDS,
  NODE_WORLD_POS,
  getTerrainHeight,
  buildWorldTerrainAndFoliage
} from './TerrainAndFoliage.js';
import { buildNodeGroup } from './BuildingModels.js';
import { createInteriorScene } from './InteriorScenes.js';
import { isCanalUnlocked } from '../engine/simulation.js';
import { isWinterTerm } from '../data/solarTerms.js';

// Three.js 主引擎：室外 96x72 大地图 + 屏幕中心轴心轨道相机（左键拖动平移、右键绕当前屏幕中心 360° 旋转）+ 独立 3D 室内场景切换器

export class FarmWorld3D {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.mats = createMaterialLibrary();

    // ===== 室外大世界场景 =====
    this.outdoorScene = new THREE.Scene();
    this.outdoorScene.background = new THREE.Color(0xdbe8ef);
    this.outdoorScene.fog = new THREE.FogExp2(0xdbe8ef, 0.0085);

    this.hemiLight = new THREE.HemisphereLight(0xeef6ff, 0x7c6a4d, 0.92);
    this.outdoorScene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.0);
    this.sunLight.position.set(32, 46, 26);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 140;
    const sd = 40;
    this.sunLight.shadow.camera.left = -sd;
    this.sunLight.shadow.camera.right = sd;
    this.sunLight.shadow.camera.top = sd;
    this.sunLight.shadow.camera.bottom = -sd;
    this.sunLight.shadow.bias = -0.0004;
    this.outdoorScene.add(this.sunLight);

    this.worldRoot = new THREE.Group();
    this.outdoorScene.add(this.worldRoot);
    this.nodesRoot = new THREE.Group();
    this.outdoorScene.add(this.nodesRoot);

    this.camera = new THREE.PerspectiveCamera(40, 1.6, 0.4, 240);

    // 室外屏幕中心轴心相机（target 即当前屏幕正中央的 3D 地面焦点！）
    this.outdoorCam = {
      yaw: 0.42, targetYaw: 0.42,
      pitch: 0.62, targetPitch: 0.62,
      dist: 34, targetDist: 34,
      tx: -6, ty: 0.2, tz: 4,
      targetTx: -6, targetTy: 0.2, targetTz: 4
    };

    // 室内 3D 剖面场景状态与相机
    this.mode = 'outdoor'; // 'outdoor' | 'interior'
    this.interiorTileId = null;
    this.interiorScene = null;
    this.interiorHotspots = [];
    this.interiorCam = {
      yaw: 0.68, targetYaw: 0.68,
      pitch: 0.56, targetPitch: 0.56,
      dist: 15.5, targetDist: 15.5,
      tx: 0, ty: 1.4, tz: 0
    };

    this.animRefs = { flags: [], villagers: [], drones: [], cropMeshes: [] };
    this.lastCanalState = null;
    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();
    this.keys = new Set();

    this._bindControls();
    this._onResize();
    window.addEventListener('resize', () => this._onResize());
  }

  _onResize() {
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _bindControls() {
    let dragging = false;
    let dragMode = 'pan'; // 室外：左键平移大地图、右键绕屏幕中心旋转；室内：左/右键皆旋转
    let lastX = 0, lastY = 0, moved = 0;

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('pointerdown', (e) => {
      dragging = true;
      if (this.mode === 'interior') {
        dragMode = 'orbit';
      } else {
        dragMode = (e.button === 2 || e.button === 1 || e.shiftKey) ? 'orbit' : 'pan';
      }
      lastX = e.clientX;
      lastY = e.clientY;
      moved = 0;
      this.canvas.setPointerCapture(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (dragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        moved += Math.hypot(dx, dy);
        lastX = e.clientX;
        lastY = e.clientY;

        const cam = this.mode === 'interior' ? this.interiorCam : this.outdoorCam;
        if (dragMode === 'orbit') {
          // 严格以当前屏幕视角中心（cam.tx, cam.ty, cam.tz）为轴心旋转！
          cam.targetYaw -= dx * 0.0068;
          const minP = this.mode === 'interior' ? 0.25 : 0.26;
          const maxP = this.mode === 'interior' ? 1.15 : 1.24;
          cam.targetPitch = Math.max(minP, Math.min(maxP, cam.targetPitch + dy * 0.0055));
        } else {
          // 左键在大地图上沿当前屏幕水平面平滑拖动平移
          const panScale = cam.dist * 0.00145;
          const cosY = Math.cos(cam.yaw);
          const sinY = Math.sin(cam.yaw);
          // 屏幕右方向 = (cosY, -sinY), 屏幕前方向 = (-sinY, -cosY)
          const moveX = (-dx * cosY - dy * sinY) * panScale;
          const moveZ = (dx * sinY - dy * cosY) * panScale;
          cam.targetTx = Math.max(WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX, cam.targetTx + moveX));
          cam.targetTz = Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, cam.targetTz + moveZ));
          cam.targetTy = Math.max(0, getTerrainHeight(cam.targetTx, cam.targetTz));
        }
      } else {
        this._updateHoverCursor(e.clientX, e.clientY);
      }
    });

    this.canvas.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      if (moved < 6) {
        this._handleClick(e.clientX, e.clientY);
      }
    });

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const cam = this.mode === 'interior' ? this.interiorCam : this.outdoorCam;
      const minD = this.mode === 'interior' ? 8.5 : 11;
      const maxD = this.mode === 'interior' ? 23 : 60;
      cam.targetDist = Math.max(minD, Math.min(maxD, cam.targetDist + e.deltaY * 0.02));
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  _raycast(clientX, clientY, targetGroup) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    return this.raycaster.intersectObjects(targetGroup.children, true);
  }

  _updateHoverCursor(clientX, clientY) {
    if (this.mode === 'interior' && this.interiorScene) {
      const hits = this._raycast(clientX, clientY, this.interiorScene);
      const hitAction = hits.find((h) => h.object.userData.interiorAction);
      this.canvas.style.cursor = hitAction ? 'pointer' : 'grab';
      return;
    }
    const hits = this._raycast(clientX, clientY, this.nodesRoot);
    const hitTile = hits.find((h) => h.object.userData.tileId);
    this.canvas.style.cursor = hitTile ? 'pointer' : 'grab';
  }

  _handleClick(clientX, clientY) {
    if (this.mode === 'interior' && this.interiorScene) {
      const hits = this._raycast(clientX, clientY, this.interiorScene);
      const hit = hits.find((h) => h.object.userData.interiorAction);
      if (hit && this.callbacks.onInteriorAction) {
        this.callbacks.onInteriorAction(hit.object.userData.interiorAction);
      }
      return;
    }
    const hits = this._raycast(clientX, clientY, this.nodesRoot);
    const hit = hits.find((h) => h.object.userData.tileId);
    if (hit && this.callbacks.onSelectTile) {
      this.callbacks.onSelectTile(hit.object.userData.tileId);
    }
  }

  // ===== 室外/室内场景同步 =====
  syncWorld(state, inspectorOpen) {
    const canalOpen = isCanalUnlocked(state);
    if (this.lastCanalState !== canalOpen) {
      this.lastCanalState = canalOpen;
      while (this.worldRoot.children.length) this.worldRoot.remove(this.worldRoot.children[0]);
      const built = buildWorldTerrainAndFoliage(this.mats, canalOpen);
      this.worldRoot.add(built.root);
    }

    // 重建 12 个建筑与农田节点（含 Lv.1-Lv.3 形态变化与高密度作物）
    while (this.nodesRoot.children.length) this.nodesRoot.remove(this.nodesRoot.children[0]);
    this.animRefs = { flags: [], villagers: [], drones: [], cropMeshes: [] };

    state.tiles.forEach((tile) => {
      const sel = state.selectedTileId === tile.id && inspectorOpen;
      const g = buildNodeGroup(tile, state, this.mats, sel, this.animRefs);
      this.nodesRoot.add(g);
    });

    // 若正在室内场景，则刷新室内 3D 模型（如升级或存粮变化立即体现在室内！）
    if (this.mode === 'interior' && this.interiorTileId) {
      this._buildInterior(this.interiorTileId, state);
    }

    this._applyWeatherLighting(state);
    this.renderer.shadowMap.needsUpdate = true;
  }

  _applyWeatherLighting(state) {
    const winter = isWinterTerm(state.termIndex);
    let bg = 0xdbe8ef, sunCol = 0xfff1d6, sunInt = 2.0, fogDens = 0.008;
    if (state.droughtActive) {
      bg = 0xebd8b8; sunCol = 0xffdfaa; sunInt = 2.3; fogDens = 0.0095;
    } else if (state.weather === '喜雨') {
      bg = 0xc3d4dc; sunCol = 0xdce8f0; sunInt = 1.35; fogDens = 0.011;
    } else if (winter) {
      bg = 0xd9e1e6; sunCol = 0xf2f6ff; sunInt = 1.65; fogDens = 0.01;
    }
    this.outdoorScene.background.setHex(bg);
    this.outdoorScene.fog.color.setHex(bg);
    this.outdoorScene.fog.density = fogDens;
    this.sunLight.color.setHex(sunCol);
    this.sunLight.intensity = sunInt;
  }

  enterInterior(tileId, state) {
    this.mode = 'interior';
    this.interiorTileId = tileId;
    this.interiorCam.targetYaw = 0.68;
    this.interiorCam.targetPitch = 0.56;
    this.interiorCam.targetDist = 15.5;
    this._buildInterior(tileId, state);
    this.renderer.shadowMap.needsUpdate = true;
  }

  _buildInterior(tileId, state) {
    const built = createInteriorScene(tileId, state, this.mats);
    this.interiorScene = built.scene;
    this.interiorHotspots = built.hotspots;
  }

  exitInterior() {
    this.mode = 'outdoor';
    this.interiorTileId = null;
    this.interiorScene = null;
    this.interiorHotspots = [];
    this.renderer.shadowMap.needsUpdate = true;
  }

  focusTile(tileId) {
    const p = NODE_WORLD_POS[tileId];
    if (!p) return;
    this.outdoorCam.targetTx = p.x;
    this.outdoorCam.targetTz = p.z;
    this.outdoorCam.targetTy = Math.max(0, getTerrainHeight(p.x, p.z));
    this.outdoorCam.targetDist = Math.min(this.outdoorCam.targetDist, 24);
  }

  rotateBy(deltaYaw) {
    const cam = this.mode === 'interior' ? this.interiorCam : this.outdoorCam;
    cam.targetYaw += deltaYaw;
  }

  zoomBy(deltaDist) {
    const cam = this.mode === 'interior' ? this.interiorCam : this.outdoorCam;
    const minD = this.mode === 'interior' ? 8.5 : 11;
    const maxD = this.mode === 'interior' ? 23 : 60;
    cam.targetDist = Math.max(minD, Math.min(maxD, cam.targetDist + deltaDist));
  }

  resetCamera() {
    if (this.mode === 'interior') {
      this.interiorCam.targetYaw = 0.68;
      this.interiorCam.targetPitch = 0.56;
      this.interiorCam.targetDist = 15.5;
    } else {
      Object.assign(this.outdoorCam, {
        targetYaw: 0.42, targetPitch: 0.62, targetDist: 34,
        targetTx: -6, targetTy: 0.2, targetTz: 4
      });
    }
  }

  projectToScreen(vec3) {
    const v = vec3.clone().project(this.camera);
    if (v.z > 1) return null;
    return {
      x: (v.x * 0.5 + 0.5) * this.canvas.clientWidth,
      y: (-v.y * 0.5 + 0.5) * this.canvas.clientHeight
    };
  }

  _updateKeyboard(dt) {
    if (this.mode !== 'outdoor') return;
    const cam = this.outdoorCam;
    const speed = cam.dist * 0.85 * dt;
    const cosY = Math.cos(cam.yaw), sinY = Math.sin(cam.yaw);
    let forward = 0, right = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;
    if (this.keys.has('KeyQ')) cam.targetYaw -= 1.6 * dt;
    if (this.keys.has('KeyE')) cam.targetYaw += 1.6 * dt;

    if (forward || right) {
      cam.targetTx = Math.max(WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX, cam.targetTx + (right * cosY - forward * sinY) * speed));
      cam.targetTz = Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, cam.targetTz + (-right * sinY - forward * cosY) * speed));
      cam.targetTy = Math.max(0, getTerrainHeight(cam.targetTx, cam.targetTz));
    }
  }

  renderFrame(timeSec, dt) {
    this._updateKeyboard(dt);

    // 平滑阻尼更新当前激活相机（轴心 = cam.tx, cam.ty, cam.tz）
    const cam = this.mode === 'interior' ? this.interiorCam : this.outdoorCam;
    const k = Math.min(1, dt * 10);
    cam.yaw += (cam.targetYaw - cam.yaw) * k;
    cam.pitch += (cam.targetPitch - cam.pitch) * k;
    cam.dist += (cam.targetDist - cam.dist) * k;
    if (this.mode === 'outdoor') {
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

    // 动态环境动画：水波流动、红旗迎风飘扬、无人机悬停、3D 草帽社员劳作
    this.mats.textures.waterBump.offset.x = (timeSec * 0.14) % 1;
    this.mats.textures.waterBump.offset.y = (timeSec * 0.05) % 1;

    for (const flag of this.animRefs.flags) {
      flag.rotation.y = Math.sin(timeSec * 4.8) * 0.24;
    }
    for (const drone of this.animRefs.drones) {
      drone.position.y = 3.45 + Math.sin(timeSec * 3.5) * 0.16;
      drone.rotation.y = timeSec * 0.8;
    }
    for (const fig of this.animRefs.villagers) {
      const ph = timeSec * 4.0 + (fig.userData.phase || 0);
      fig.position.y = fig.userData.baseY + Math.abs(Math.sin(ph)) * 0.12;
      fig.position.x = fig.userData.baseX + Math.sin(ph * 0.55) * 0.28;
    }

    const activeScene = this.mode === 'interior' && this.interiorScene ? this.interiorScene : this.outdoorScene;
    this.renderer.render(activeScene, this.camera);
  }
}
