import * as THREE from 'three';
import { WORLD_BOUNDS, getTerrainHeight } from '../../data/terrainMath.js';
import { BUILDING_CATALOG } from '../../data/buildingCatalog.js';
import { sampleRingTerrainY } from './worldSync.js';

export const OVERSCROLL = 5.5;
export const EDGE_RESIST = 0.3;
export const INTERIOR_MIN_YAW = 0.15;
export const INTERIOR_MAX_YAW = 1.42;
export const INTERIOR_MIN_PITCH = 0.34;
export const INTERIOR_MAX_PITCH = 1.06;
export const VILLAGER_HOVER_THROTTLE_MS = 80;

const _rippleFallbackVec = new THREE.Vector3();

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * 相机控制、桌面/触控输入绑定与射线拾取方法集（挂载至 FarmWorld3D.prototype）
 */
export const cameraControlMethods = {
  setTouchMode(mode) {
    this.touchOneFingerMode = mode === 'orbit' ? 'orbit' : 'pan';
  },

  _onResize() {
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // 手机竖屏自动适度放宽视场角，让村庄两侧不被裁切
    this.camera.fov = w < h ? 48 : 40;
    this.camera.updateProjectionMatrix();
  },

  _zeroVelocity() {
    this.vel.tx = 0;
    this.vel.tz = 0;
    this.vel.yaw = 0;
  },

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
  },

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
  },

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
  },

  _setRayFromClient(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.pointerNDC.x = ((clientX - rect.left) / w) * 2 - 1;
    this.pointerNDC.y = -(((clientY - rect.top) / h) * 2 - 1);
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
  },

  _raycast(clientX, clientY, targetGroup) {
    if (!targetGroup || !targetGroup.children.length) return [];
    this._setRayFromClient(clientX, clientY);
    return this.raycaster.intersectObjects(targetGroup.children, true);
  },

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
  },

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
        const ringR = Number.isFinite(p.r) && p.r > 0 ? p.r : 5;
        const hoverY = sampleRingTerrainY(p.x, p.z, ringR * 1.05, 0.21);
        this.hoverRing.position.set(p.x, hoverY, p.z);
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
  },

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
      const ripplePos = hit.point || (p ? (this._tmpVec || _rippleFallbackVec).set(p.x, getTerrainHeight(p.x, p.z), p.z) : null);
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
  },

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
  },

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
  },

  zoomBy(deltaDist) {
    const isInterior = this.mode === 'interior';
    const cam = isInterior ? this.interiorCam : this.outdoorCam;
    const minD = isInterior ? 8.5 : 11;
    const maxD = isInterior ? 26 : 155;
    const scale = isInterior ? 1 : Math.max(0.65, cam.targetDist / 34);
    cam.targetDist = clamp(cam.targetDist + deltaDist * scale, minD, maxD);
  },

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
  },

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
  },

  _updateCameraMotion(safeDt, isInterior, cam) {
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
  }
};
