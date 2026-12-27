import * as THREE from 'three';
import {
  WORLD_BOUNDS,
  GRID_CELL,
  getTerrainHeight,
  getTerrainZone
} from '../../data/terrainMath.js';
import { BUILDING_CATALOG } from '../../data/buildingCatalog.js';
import { findRoadCommutePath } from '../../engine/gridSystem.js';
import {
  buildWorldTerrainAndFoliage,
  buildRoadsGroup,
  getEntityWorldPos
} from '../TerrainAndFoliage.js';
import { buildNodeGroup } from '../BuildingModels.js';
import { isCanalUnlocked } from '../../engine/simulation.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

const SQRT1_2 = Math.SQRT1_2;

/**
 * 零堆分配光环高程采样：取中心与半径圆周 8 方位地形最高值并柔和抬升，防止坡地/河岸埋地
 */
export function sampleRingTerrainY(x, z, radius, lift = 0.24) {
  let maxY = getTerrainHeight(x, z);
  const r = Number.isFinite(radius) && radius > 0 ? radius : 0;
  if (r > 0) {
    const d = r * SQRT1_2;
    let h = getTerrainHeight(x + r, z);
    if (h > maxY) maxY = h;
    h = getTerrainHeight(x - r, z);
    if (h > maxY) maxY = h;
    h = getTerrainHeight(x, z + r);
    if (h > maxY) maxY = h;
    h = getTerrainHeight(x, z - r);
    if (h > maxY) maxY = h;
    h = getTerrainHeight(x + d, z + d);
    if (h > maxY) maxY = h;
    h = getTerrainHeight(x - d, z + d);
    if (h > maxY) maxY = h;
    h = getTerrainHeight(x + d, z - d);
    if (h > maxY) maxY = h;
    h = getTerrainHeight(x - d, z - d);
    if (h > maxY) maxY = h;
  }
  return maxY + lift;
}

/**
 * 室外地形/建筑/道路增量同步、社员选中/聚焦与通勤路径挂载方法集（挂载至 FarmWorld3D.prototype）
 */
export const worldSyncMethods = {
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
    const ringR = Number.isFinite(p.r) && p.r > 0 ? p.r : 5;
    const ringY = sampleRingTerrainY(p.x, p.z, ringR * 1.05, 0.24);
    if (this.selectionRing) {
      this.selectionRing.position.set(p.x, ringY, p.z);
      this.selectionRing.userData.baseR = p.r;
      this.selectionRing.scale.set(p.r, 1, p.r);
      this.selectionRing.visible = true;
    }
    if (this.hoverRing && this.hoverRing.visible && this.hoverRing.userData.tileId === tileId) {
      this.hoverRing.visible = false;
    }
  },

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
  },

  _clearHoveredVillager() {
    if (this._hoveredVillagerId != null) {
      this._hoveredVillagerId = null;
      if (this.callbacks && this.callbacks.onHoverVillager) {
        this.callbacks.onHoverVillager(null);
      }
    }
  },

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
  },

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
  },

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
  },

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
  },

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
  },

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
  },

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
  },

  _measureCommutePathLen(path) {
    let total = 0;
    for (let i = 1; i < path.length; i++) {
      total += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
    }
    return total;
  },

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
};
