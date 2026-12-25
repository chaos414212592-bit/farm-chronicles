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

// Three.js 主引擎：支持桌面键鼠 + 手机原生多点触控（单指平移/旋转切换、双指捏合缩放、双指旋转与俯仰，全部严格绕当前屏幕视角中心）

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

    // 手机单指操作模式：'pan'（单指拖动大地图）| 'orbit'（单指绕屏幕中心旋转）
    this.touchOneFingerMode = 'pan';

    const isPortrait = window.innerWidth < window.innerHeight;
    this.outdoorCam = {
      yaw: 0.42, targetYaw: 0.42,
      pitch: 0.62, targetPitch: 0.62,
      dist: isPortrait ? 40 : 34, targetDist: isPortrait ? 40 : 34,
      tx: -6, ty: 0.2, tz: 4,
      targetTx: -6, targetTy: 0.2, targetTz: 4
    };

    // 室内 3D 剖面场景状态与相机
    this.mode = 'outdoor';
    this.interiorTileId = null;
    this.interiorScene = null;
    this.interiorHotspots = [];
    this.interiorCam = {
      yaw: 0.68, targetYaw: 0.68,
      pitch: 0.56, targetPitch: 0.56,
      dist: isPortrait ? 19.5 : 15.5, targetDist: isPortrait ? 19.5 : 15.5,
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

  setTouchMode(mode) {
    this.touchOneFingerMode = mode === 'orbit' ? 'orbit' : 'pan';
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

  _panCamera(dx, dy) {
    const cam = this.outdoorCam;
    const panScale = cam.dist * 0.0016;
    const cosY = Math.cos(cam.yaw);
    const sinY = Math.sin(cam.yaw);
    const moveX = (-dx * cosY - dy * sinY) * panScale;
    const moveZ = (dx * sinY - dy * cosY) * panScale;
    cam.targetTx = Math.max(WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX, cam.targetTx + moveX));
    cam.targetTz = Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, cam.targetTz + moveZ));
    cam.targetTy = Math.max(0, getTerrainHeight(cam.targetTx, cam.targetTz));
  }

  _orbitCamera(dx, dy) {
    const cam = this.mode === 'interior' ? this.interiorCam : this.outdoorCam;
    cam.targetYaw -= dx * 0.0072;
    const minP = this.mode === 'interior' ? 0.25 : 0.26;
    const maxP = this.mode === 'interior' ? 1.15 : 1.24;
    cam.targetPitch = Math.max(minP, Math.min(maxP, cam.targetPitch + dy * 0.0058));
  }

  _bindControls() {
    // 追踪所有活跃触点（兼容鼠标 + 单指 + 双指捏合/旋转/俯仰）
    const activePointers = new Map(); // pointerId -> { x, y, startX, startY, type, button }
    let singleDragMode = 'pan';
    let singleMoved = 0;
    let hadMultiTouch = false;
    let prevPinchDist = 0;
    let prevPinchAngle = 0;
    let prevMidY = 0;

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    const getTwoPointers = () => {
      const arr = Array.from(activePointers.values());
      return arr.length >= 2 ? [arr[0], arr[1]] : null;
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      activePointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        type: e.pointerType,
        button: e.button
      });

      if (activePointers.size === 1) {
        hadMultiTouch = false;
        singleMoved = 0;
        if (this.mode === 'interior') {
          singleDragMode = 'orbit';
        } else if (e.pointerType === 'touch') {
          singleDragMode = this.touchOneFingerMode;
        } else {
          singleDragMode = (e.button === 2 || e.button === 1 || e.shiftKey) ? 'orbit' : 'pan';
        }
      } else if (activePointers.size === 2) {
        hadMultiTouch = true;
        const [p1, p2] = getTwoPointers();
        prevPinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        prevPinchAngle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        prevMidY = (p1.y + p2.y) / 2;
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!activePointers.has(e.pointerId)) {
        if (e.pointerType === 'mouse') this._updateHoverCursor(e.clientX, e.clientY);
        return;
      }

      const ptr = activePointers.get(e.pointerId);
      const dx = e.clientX - ptr.x;
      const dy = e.clientY - ptr.y;
      ptr.x = e.clientX;
      ptr.y = e.clientY;

      if (activePointers.size === 1 && !hadMultiTouch) {
        singleMoved += Math.hypot(dx, dy);
        if (singleDragMode === 'orbit') {
          this._orbitCamera(dx, dy);
        } else {
          this._panCamera(dx, dy);
        }
      } else if (activePointers.size >= 2) {
        // 双指：捏合缩放 + 双指扭转360°旋转 + 双指上下拖动调整俯仰角（全部绕当前屏幕中心！）
        const [p1, p2] = getTwoPointers();
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const midY = (p1.y + p2.y) / 2;

        const cam = this.mode === 'interior' ? this.interiorCam : this.outdoorCam;
        if (prevPinchDist > 10 && dist > 10) {
          const scaleDelta = (prevPinchDist - dist) * (cam.dist * 0.0045);
          const minD = this.mode === 'interior' ? 8.5 : 11;
          const maxD = this.mode === 'interior' ? 26 : 62;
          cam.targetDist = Math.max(minD, Math.min(maxD, cam.targetDist + scaleDelta));
        }

        // 处理角度跨越 ±PI 跳变
        let dAngle = angle - prevPinchAngle;
        if (dAngle > Math.PI) dAngle -= Math.PI * 2;
        if (dAngle < -Math.PI) dAngle += Math.PI * 2;
        cam.targetYaw -= dAngle * 1.15;

        // 双指整体上下滑动控制俯仰视角
        const dMidY = midY - prevMidY;
        const minP = this.mode === 'interior' ? 0.25 : 0.26;
        const maxP = this.mode === 'interior' ? 1.15 : 1.24;
        cam.targetPitch = Math.max(minP, Math.min(maxP, cam.targetPitch + dMidY * 0.0045));

        prevPinchDist = dist;
        prevPinchAngle = angle;
        prevMidY = midY;
      }
    });

    const onPointerEnd = (e) => {
      const ptr = activePointers.get(e.pointerId);
      activePointers.delete(e.pointerId);
      if (ptr && activePointers.size === 0 && !hadMultiTouch) {
        const tapLimit = ptr.type === 'touch' ? 14 : 6;
        if (singleMoved < tapLimit) {
          this._handleClick(e.clientX, e.clientY);
        }
      }
      if (activePointers.size < 2) {
        prevPinchDist = 0;
      }
    };

    this.canvas.addEventListener('pointerup', onPointerEnd);
    this.canvas.addEventListener('pointercancel', onPointerEnd);

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const cam = this.mode === 'interior' ? this.interiorCam : this.outdoorCam;
      const minD = this.mode === 'interior' ? 8.5 : 11;
      const maxD = this.mode === 'interior' ? 26 : 62;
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
    } else if (!hit && this.callbacks.onClearSelect) {
      this.callbacks.onClearSelect();
    }
  }

  syncWorld(state, inspectorOpen) {
    const canalOpen = isCanalUnlocked(state);
    if (this.lastCanalState !== canalOpen) {
      this.lastCanalState = canalOpen;
      while (this.worldRoot.children.length) this.worldRoot.remove(this.worldRoot.children[0]);
      const built = buildWorldTerrainAndFoliage(this.mats, canalOpen);
      this.worldRoot.add(built.root);
    }

    while (this.nodesRoot.children.length) this.nodesRoot.remove(this.nodesRoot.children[0]);
    this.animRefs = { flags: [], villagers: [], drones: [], cropMeshes: [] };

    state.tiles.forEach((tile) => {
      const sel = state.selectedTileId === tile.id && inspectorOpen;
      const g = buildNodeGroup(tile, state, this.mats, sel, this.animRefs);
      this.nodesRoot.add(g);
    });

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
    const isPortrait = this.canvas.clientWidth < this.canvas.clientHeight;
    this.interiorCam.targetYaw = 0.68;
    this.interiorCam.targetPitch = 0.56;
    this.interiorCam.targetDist = isPortrait ? 19.5 : 15.5;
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
    const isPortrait = this.canvas.clientWidth < this.canvas.clientHeight;
    this.outdoorCam.targetTx = p.x;
    this.outdoorCam.targetTz = p.z;
    this.outdoorCam.targetTy = Math.max(0, getTerrainHeight(p.x, p.z));
    this.outdoorCam.targetDist = Math.min(this.outdoorCam.targetDist, isPortrait ? 30 : 24);
  }

  rotateBy(deltaYaw) {
    const cam = this.mode === 'interior' ? this.interiorCam : this.outdoorCam;
    cam.targetYaw += deltaYaw;
  }

  zoomBy(deltaDist) {
    const cam = this.mode === 'interior' ? this.interiorCam : this.outdoorCam;
    const minD = this.mode === 'interior' ? 8.5 : 11;
    const maxD = this.mode === 'interior' ? 26 : 62;
    cam.targetDist = Math.max(minD, Math.min(maxD, cam.targetDist + deltaDist));
  }

  resetCamera() {
    const isPortrait = this.canvas.clientWidth < this.canvas.clientHeight;
    if (this.mode === 'interior') {
      this.interiorCam.targetYaw = 0.68;
      this.interiorCam.targetPitch = 0.56;
      this.interiorCam.targetDist = isPortrait ? 19.5 : 15.5;
    } else {
      Object.assign(this.outdoorCam, {
        targetYaw: 0.42, targetPitch: 0.62, targetDist: isPortrait ? 40 : 34,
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
