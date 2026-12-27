import * as THREE from 'three';
import {
  WORLD_BOUNDS,
  GRID_CELL,
  GRID_BOUNDS,
  getTerrainHeight,
  gridToWorld,
  worldToGrid,
  getOrientedFootprint
} from '../../data/terrainMath.js';
import { BUILDING_CATALOG } from '../../data/buildingCatalog.js';
import { validatePlacement, findNearestValidSpot } from '../../engine/gridSystem.js';
import { getEntityWorldPos } from '../TerrainAndFoliage.js';
import { buildGhostGroup } from '../BuildingModels.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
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

/**
 * 建造 / 搬迁 / 拆路 3D 预览叠层与占地校验方法集（挂载至 FarmWorld3D.prototype）
 */
export const placementPreviewMethods = {
  _isPlacementMode() {
    return this.mode === 'build' || this.mode === 'move' || this.mode === 'road_erase';
  },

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
  },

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
  },

  _hasRoadAt(state, gx, gz) {
    if (!state || !state.roads) return false;
    if (Array.isArray(state.roads)) {
      return state.roads.some((r) => r && r.gx === gx && r.gz === gz);
    }
    if (typeof state.roads === 'object') {
      return Boolean(state.roads[`${gx},${gz}`]);
    }
    return false;
  },

  _clampGridForFootprint(gx, gz, fw, fd) {
    const minGx = GRID_BOUNDS.minGx;
    const maxGx = Math.max(minGx, GRID_BOUNDS.maxGx - fw + 1);
    const minGz = GRID_BOUNDS.minGz;
    const maxGz = Math.max(minGz, GRID_BOUNDS.maxGz - fd + 1);
    return {
      gx: clamp(Math.round(gx), minGx, maxGx),
      gz: clamp(Math.round(gz), minGz, maxGz)
    };
  },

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
  },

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
  },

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
  },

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
  },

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
  },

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
  },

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
  },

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
  },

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
  },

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
  },

  nudgePreview(dgx, dgz) {
    const p = this._placement;
    if (!p || !this._isPlacementMode()) return null;
    this._ghostFollowCenter = false;
    this._setPreviewGrid(p.gx + (dgx || 0), p.gz + (dgz || 0), { force: true });
    return this.getPreviewState();
  },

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
  },

  confirmPreview() {
    const info = this.getPreviewState();
    if (info && info.valid && this._placement && this._placement.world) {
      this.spawnTapRipple({ x: this._placement.world.x, z: this._placement.world.z }, true);
    }
    return info;
  },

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
  },

  _updatePlacementOverlay(timeSec) {
    if (!(this._isPlacementMode() && this._placement && this.buildOverlayRoot && this.buildOverlayRoot.visible)) {
      return;
    }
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
};
