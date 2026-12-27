import * as THREE from 'three';
import { getEntityWorldPos, getTerrainHeight } from './TerrainAndFoliage.js';
import { getTileWorkers, getIdleVillagers } from '../engine/simulation.js';
import { createSculptedVillager3D } from './VillagerModels3D.js';
import {
  addShadowMesh,
  createOxModel,
  createPigModel
} from './buildings/buildingHelpers.js';
import {
  buildHQ,
  buildGranary,
  buildLivestock,
  buildTechHouse,
  buildDorm,
  buildCanteen
} from './buildings/villageBuildings.js';
import {
  buildWell,
  buildThreshing,
  buildMill,
  buildOilPress,
  buildBambooShop,
  buildCanalSluice,
  buildOutpost
} from './buildings/workshopBuildings.js';
import {
  buildFieldPlot,
  buildSelfPlot,
  buildPreviewSite,
  buildFogPlume
} from './buildings/fieldMeshes.js';
import {
  buildMarketStallMesh,
  buildBrickKilnMesh,
  buildTractorStationMesh,
  addS2GhostMeshes
} from './buildings/s2Buildings.js';

export { createOxModel, createPigModel };

// 确定性分配空闲社员到大队部（最多 2 人）与已解锁社员民居院落（每座最多 2 人，不重复出现）
function getTileIdleVillagers(state, tile) {
  if (!state || !tile) return [];
  if (tile.fog === 'shrouded' || tile.fog === 'preview') return [];
  if (tile.kind !== 'hq' && tile.kind !== 'dorm') return [];
  const idleAll = getIdleVillagers(state);
  if (!idleAll || idleAll.length === 0) return [];

  const tiles = Array.isArray(state.tiles) ? state.tiles : [];
  const hostTiles = [];
  for (const t of tiles) {
    if (t.kind === 'hq' && t.fog !== 'shrouded' && t.fog !== 'preview') hostTiles.push(t);
  }
  for (const t of tiles) {
    if (t.kind === 'dorm' && t.fog !== 'shrouded' && t.fog !== 'preview') hostTiles.push(t);
  }
  const hostIndex = hostTiles.findIndex((t) => t.id === tile.id);
  if (hostIndex < 0) return [];
  const start = hostIndex * 2;
  return idleAll.slice(start, start + 2);
}

// ========== 8. 建造/搬迁 3D 半透明虚影蓝图构造器（零阴影、匹配真实足迹与剪影）==========
export function buildGhostGroup(catalogItem, mats) {
  const g = new THREE.Group();
  const mat = (mats && mats.ghostValid) || new THREE.MeshStandardMaterial({
    color: 0x38b86a,
    transparent: true,
    opacity: 0.56,
    depthWrite: false
  });

  const addGhost = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    m.castShadow = false;
    m.receiveShadow = false;
    g.add(m);
    return m;
  };

  if (!catalogItem) {
    addGhost(new THREE.BoxGeometry(1.94, 0.18, 1.94), 0, 0.09, 0);
    return g;
  }

  // 1×1 道路块
  if (catalogItem.isRoad || catalogItem.kind === 'road') {
    addGhost(new THREE.BoxGeometry(1.94, 0.18, 1.94), 0, 0.09, 0);
    return g;
  }

  const w = (catalogItem.w || 3) * 2;
  const d = (catalogItem.d || 3) * 2;
  const kind = catalogItem.kind;

  if (kind === 'field') {
    if (catalogItem.soilType === 'terrace') {
      // 4 阶上升梯田虚影
      const tiers = [
        { z: 2.85, y: 0.35, tw: 9.2, td: 1.9 },
        { z: 0.95, y: 1.15, tw: 8.6, td: 1.9 },
        { z: -0.95, y: 1.98, tw: 8.0, td: 1.9 },
        { z: -2.85, y: 2.82, tw: 7.3, td: 1.85 }
      ];
      for (const t of tiers) {
        addGhost(new THREE.BoxGeometry(t.tw, 0.75, t.td), 0, t.y - 0.15, t.z);
      }
    } else if (catalogItem.soilType === 'paddy') {
      // 沉水田埂框 + 水面
      addGhost(new THREE.BoxGeometry(w - 0.4, 0.24, d - 0.4), 0, 0.14, 0);
      addGhost(new THREE.BoxGeometry(w - 0.2, 0.38, 0.35), 0, 0.22, (d - 0.55) / 2);
      addGhost(new THREE.BoxGeometry(w - 0.2, 0.38, 0.35), 0, 0.22, -(d - 0.55) / 2);
      addGhost(new THREE.BoxGeometry(0.35, 0.38, d - 0.5), -(w - 0.55) / 2, 0.22, 0);
      addGhost(new THREE.BoxGeometry(0.35, 0.38, d - 0.5), (w - 0.55) / 2, 0.22, 0);
    } else {
      // 常规熟田耕地
      addGhost(new THREE.BoxGeometry(w - 0.35, 0.3, d - 0.35), 0, 0.16, 0);
      for (let i = -2; i <= 2; i++) {
        addGhost(new THREE.BoxGeometry(w - 0.9, 0.12, 0.32), 0, 0.36, i * 1.2);
      }
    }
  } else if (kind === 'hq') {
    addGhost(new THREE.BoxGeometry(w - 0.4, 0.28, d - 0.4), 0, 0.14, 0);
    addGhost(new THREE.BoxGeometry(5.2, 2.2, 2.9), -0.3, 1.35, -0.8);
    addGhost(new THREE.ConeGeometry(3.4, 1.25, 4), -0.3, 3.05, -0.8, 0, Math.PI / 4, 0);
    addGhost(new THREE.CylinderGeometry(0.07, 0.08, 4.4, 6), 0.5, 2.3, 1.6);
  } else if (kind === 'granary') {
    addGhost(new THREE.BoxGeometry(w - 0.35, 0.26, d - 0.35), 0, 0.13, 0);
    for (const [cx, cz, r, h] of [[-1.15, -0.35, 1.25, 2.3], [1.2, 0.25, 1.08, 1.95]]) {
      addGhost(new THREE.CylinderGeometry(r, r, h, 14), cx, 0.26 + h / 2, cz);
      addGhost(new THREE.ConeGeometry(r + 0.25, 1.15, 14), cx, 0.26 + h + 0.55, cz);
    }
  } else if (kind === 'livestock') {
    addGhost(new THREE.BoxGeometry(w - 0.4, 0.2, d - 0.4), 0, 0.1, 0);
    addGhost(new THREE.BoxGeometry(3.6, 1.75, 2.2), -1.4, 1.05, -1.2);
    addGhost(new THREE.BoxGeometry(2.2, 1.35, 1.8), 1.8, 0.85, -1.3);
    addGhost(new THREE.BoxGeometry(w - 0.6, 0.65, 0.14), 0, 0.48, d / 2 - 0.35);
  } else if (kind === 'research') {
    addGhost(new THREE.BoxGeometry(w - 0.35, 0.24, d - 0.35), 0, 0.12, 0);
    addGhost(new THREE.BoxGeometry(2.3, 1.9, 2.6), -1.35, 1.15, -0.2);
    const archGeo = new THREE.CylinderGeometry(1.18, 1.18, 2.7, 12, 1, false, 0, Math.PI);
    archGeo.rotateZ(Math.PI / 2);
    archGeo.rotateY(Math.PI / 2);
    addGhost(archGeo, 1.15, 0.72, -0.2);
    addGhost(new THREE.BoxGeometry(2.4, 0.65, 2.5), 1.15, 0.52, -0.2);
  } else if (kind === 'self_plot') {
    addGhost(new THREE.BoxGeometry(w - 0.5, 0.26, d - 0.7), 0, 0.13, 0);
    addGhost(new THREE.BoxGeometry(w - 0.35, 0.52, 0.12), 0, 0.38, (d - 0.6) / 2);
    addGhost(new THREE.BoxGeometry(w - 0.35, 0.52, 0.12), 0, 0.38, -(d - 0.6) / 2);
  } else if (kind === 'well') {
    addGhost(new THREE.BoxGeometry(3.65, 0.28, 3.65), 0, 0.14, 0);
    addGhost(new THREE.BoxGeometry(1.52, 1.52, 1.48), -0.82, 0.96, -0.68);
    addGhost(new THREE.BoxGeometry(1.86, 0.16, 1.76), -0.82, 1.82, -0.68, 0.18, 0, 0);
    addGhost(new THREE.CylinderGeometry(0.28, 0.32, 1.0, 10), 0.72, 0.8, -0.65);
    addGhost(new THREE.TorusGeometry(0.34, 0.06, 8, 14), 0.72, 1.12, -0.32);
    addGhost(new THREE.BoxGeometry(2.15, 0.5, 1.15), -0.15, 0.45, 0.88);
  } else if (kind === 'dorm') {
    addGhost(new THREE.BoxGeometry(5.65, 0.34, 3.65), 0, 0.17, 0);
    addGhost(new THREE.BoxGeometry(1.35, 0.22, 0.44), 0, 0.11, 2.04);
    addGhost(new THREE.BoxGeometry(4.46, 1.78, 1.94), -0.15, 1.23, -0.58);
    // 横脊双坡民居屋顶剪影（前檐朝向院落）
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-1.14, 0);
    roofShape.lineTo(1.14, 0);
    roofShape.lineTo(0, 1.02);
    roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 4.90, bevelEnabled: false });
    roofGeo.translate(0, 0, -2.45);
    roofGeo.rotateY(Math.PI / 2);
    addGhost(roofGeo, -0.15, 2.10, -0.58);
    addGhost(new THREE.BoxGeometry(0.38, 1.16, 0.38), 1.55, 2.74, -1.02);
    addGhost(new THREE.BoxGeometry(1.85, 0.46, 0.08), -1.68, 0.57, 1.58);
    addGhost(new THREE.BoxGeometry(1.85, 0.46, 0.08), 1.68, 0.57, 1.58);
  } else if (kind === 'threshing') {
    addGhost(new THREE.CylinderGeometry(1.82, 1.9, 0.26, 20), 0, 0.13, 0);
    addGhost(new THREE.CylinderGeometry(0.66, 0.72, 0.45, 14), -0.68, 0.46, -0.35);
    addGhost(new THREE.CylinderGeometry(0.2, 0.2, 0.56, 10), -0.42, 0.86, -0.23, 0, 0.42, Math.PI / 2);
    addGhost(new THREE.BoxGeometry(1.56, 0.14, 1.12), 0.58, 0.3, 0.58, 0, -0.24, 0);
    addGhost(new THREE.ConeGeometry(0.48, 1.08, 10), 0.85, 0.78, -0.78);
  } else if (kind === 'mill') {
    addGhost(new THREE.BoxGeometry(5.65, 0.36, 5.65), 0, 0.18, 0);
    addGhost(new THREE.BoxGeometry(3.45, 2.1, 2.95), -0.55, 1.4, -0.62);
    addGhost(new THREE.TorusGeometry(0.92, 0.1, 8, 16), 1.62, 1.64, -0.62, 0, Math.PI / 2, 0);
    addGhost(new THREE.CylinderGeometry(0.62, 0.68, 0.56, 14), -1.35, 0.64, 1.72);
  } else if (kind === 'oil_press') {
    addGhost(new THREE.BoxGeometry(5.65, 0.36, 5.65), 0, 0.18, 0);
    addGhost(new THREE.BoxGeometry(3.40, 2.02, 2.70), -0.78, 1.37, -0.82);
    addGhost(new THREE.BoxGeometry(0.46, 1.5, 0.46), -2.02, 3.1, -1.62);
    addGhost(new THREE.BoxGeometry(1.75, 1.9, 2.65), 1.75, 1.3, -0.66);
  } else if (kind === 'bamboo_shop') {
    addGhost(new THREE.BoxGeometry(5.65, 0.34, 3.65), 0, 0.17, 0);
    addGhost(new THREE.BoxGeometry(4.25, 1.85, 2.15), -0.15, 1.26, -0.52);
    addGhost(new THREE.CylinderGeometry(0.32, 0.24, 0.52, 10), -1.35, 0.60, 1.15);
    addGhost(new THREE.CylinderGeometry(0.32, 0.24, 0.52, 10), 1.26, 0.60, 1.16);
  } else if (kind === 'canteen') {
    addGhost(new THREE.BoxGeometry(7.55, 0.38, 5.55), 0, 0.19, 0);
    addGhost(new THREE.BoxGeometry(5.15, 2.25, 2.86), -0.58, 1.50, -0.82);
    addGhost(new THREE.BoxGeometry(1.48, 1.62, 2.24), 2.68, 1.19, -0.86);
    addGhost(new THREE.BoxGeometry(1.56, 0.58, 0.72), -1.85, 0.67, 1.62);
    addGhost(new THREE.BoxGeometry(1.56, 0.58, 0.72), 0.85, 0.67, 1.62);
  } else if (kind === 'outpost') {
    addGhost(new THREE.BoxGeometry(w - 0.4, 0.26, d - 0.4), 0, 0.13, 0);
    addGhost(new THREE.BoxGeometry(3.4, 2.1, 2.8), -1.7, 1.25, -0.6);
    addGhost(new THREE.CylinderGeometry(1.0, 1.0, 2.8, 12), 1.75, 1.65, -0.55);
  } else if (addS2GhostMeshes(kind, addGhost)) {
    // S2 时代地标虚影由 buildings/s2Buildings.js 构建
  } else {
    addGhost(new THREE.BoxGeometry(w - 0.4, 1.6, d - 0.4), 0, 0.8, 0);
  }

  g.traverse((obj) => {
    obj.castShadow = false;
    obj.receiveShadow = false;
  });

  return g;
}

// 总入口：为单个节点构建完整 3D 组（支持任意自由摆放坐标、动态建筑等级、新建筑模型与在岗 3D 社员）
export function buildNodeGroup(tile, state, mats, isSelected, animRefs) {
  const pos = getEntityWorldPos(tile);
  const group = new THREE.Group();
  const baseY = getTerrainHeight(pos.x, pos.z);
  group.position.set(pos.x, baseY, pos.z);
  group.rotation.y = pos.rotY || 0;
  group.userData.tileId = tile.id;

  const level = (state.buildingLevels && state.buildingLevels[tile.id]) || tile.level || 1;
  const fp = { worldX: pos.x, worldZ: pos.z, rotY: pos.rotY || 0, baseY };

  let body;
  let workerBaseY = 0.28;
  if (tile.fog === 'shrouded') {
    body = buildFogPlume(mats);
  } else if (tile.fog === 'preview') {
    body = buildPreviewSite(mats, tile, fp);
    workerBaseY = 0.25;
  } else if (tile.kind === 'hq') {
    body = buildHQ(mats, level, state, animRefs, fp);
    body.scale.set(0.93, 0.96, 0.86);
    workerBaseY = 0.42;
  } else if (tile.kind === 'granary') {
    body = buildGranary(mats, level, state, fp);
    body.scale.set(0.82, 0.94, 0.95);
    workerBaseY = 0.38;
  } else if (tile.kind === 'livestock') {
    body = buildLivestock(mats, level, animRefs, fp);
    body.scale.set(0.93, 0.96, 0.9);
    workerBaseY = 0.29;
  } else if (tile.kind === 'research') {
    body = buildTechHouse(mats, level, animRefs, fp);
    body.scale.set(0.77, 0.94, 0.96);
    workerBaseY = 0.34;
  } else if (tile.kind === 'field') {
    body = buildFieldPlot(mats, tile, state, animRefs, fp);
    workerBaseY = tile.soilType === 'terrace' ? 0.45 : 0.28;
  } else if (tile.kind === 'self_plot') {
    body = buildSelfPlot(mats, fp);
    workerBaseY = 0.28;
  } else if (tile.kind === 'canal') {
    body = buildCanalSluice(mats, fp);
    workerBaseY = 0.32;
  } else if (tile.kind === 'well') {
    body = buildWell(mats, fp);
    workerBaseY = 0.36;
  } else if (tile.kind === 'dorm') {
    body = buildDorm(mats, level, animRefs, fp);
    workerBaseY = level >= 3 ? 0.42 : level === 2 ? 0.38 : 0.34;
  } else if (tile.kind === 'threshing') {
    body = buildThreshing(mats, fp);
    workerBaseY = 0.28;
  } else if (tile.kind === 'mill') {
    body = buildMill(mats, animRefs, fp);
    workerBaseY = 0.36;
  } else if (tile.kind === 'oil_press') {
    body = buildOilPress(mats, animRefs, fp);
    workerBaseY = 0.36;
  } else if (tile.kind === 'bamboo_shop') {
    body = buildBambooShop(mats, fp);
    workerBaseY = 0.34;
  } else if (tile.kind === 'canteen') {
    body = buildCanteen(mats, animRefs, fp);
    workerBaseY = 0.38;
  } else if (tile.kind === 'market_stall') {
    body = buildMarketStallMesh(mats, animRefs, fp);
    workerBaseY = 0.34;
  } else if (tile.kind === 'brick_kiln') {
    body = buildBrickKilnMesh(mats, animRefs, fp);
    workerBaseY = 0.38;
  } else if (tile.kind === 'tractor_station') {
    body = buildTractorStationMesh(mats, animRefs, fp);
    workerBaseY = 0.38;
  } else {
    body = buildOutpost(mats, state, fp);
    workerBaseY = 0.34;
  }
  group.add(body);

  // 竞赛红旗插到对应地块上
  if (state.contest && state.contest.active && state.contest.targetTileId === tile.id) {
    const flagX = Math.max(1.5, ((tile.w || 4) * 2) / 2 - 0.6);
    const flagZ = -Math.max(1.2, ((tile.d || 4) * 2) / 2 - 0.8);
    addShadowMesh(group, new THREE.CylinderGeometry(0.06, 0.07, 3.6, 6), mats.wood, flagX, 1.85, flagZ);
    const flagGeo = new THREE.PlaneGeometry(1.3, 0.78, 6, 2);
    flagGeo.translate(0.65, 0, 0);
    const flag = new THREE.Mesh(flagGeo, mats.redFlag);
    flag.position.set(flagX + 0.02, 3.25, flagZ);
    flag.castShadow = true;
    group.add(flag);
    if (animRefs && animRefs.flags) animRefs.flags.push(flag);
  }

  // 在岗精细 3D 社员与大队部/民居院落闲暇社员（按地块类型自然朝向作物/工位/交谈，告别陈列架排排站）
  if (tile.fog !== 'shrouded') {
    const workers = getTileWorkers(state, tile.id);
    const getNaturalWorkerSpot = (idx, total) => {
      if (tile.fog === 'preview') {
        const hw = Math.max(1.4, ((tile.w || 4) * 2) * 0.36);
        const hd = Math.max(1.4, ((tile.d || 4) * 2) * 0.36);
        const presets = [
          [-hw * 0.72, workerBaseY, hd * 0.78],
          [hw * 0.75, workerBaseY, hd * 0.62],
          [-hw * 0.80, workerBaseY, -hd * 0.35],
          [hw * 0.68, workerBaseY, -hd * 0.52],
          [0.15, workerBaseY, hd * 0.88],
          [-0.25, workerBaseY, -hd * 0.78]
        ];
        const p = presets[idx % presets.length];
        const rotInward = Math.atan2(-p[0], -p[2]) + (idx % 2 === 0 ? 0.14 : -0.14);
        return [p[0], p[1], p[2], rotInward];
      }
      if (tile.kind === 'field') {
        if (tile.soilType === 'terrace') {
          // 分布于四阶石砌梯田不同高程田埂与垄间，面朝梯田作物耕作
          const spots = [
            [-2.15, 0.49, 2.94, Math.PI - 0.52],
            [1.92, 1.29, 1.06, -Math.PI + 0.58],
            [-1.48, 2.12, -0.82, Math.PI - 0.46],
            [1.52, 2.96, -2.72, -Math.PI + 0.44],
            [0.32, 0.49, 2.90, Math.PI + 0.22],
            [-2.25, 1.29, 0.98, 1.95]
          ];
          return spots[idx % spots.length];
        }
        if (tile.soilType === 'paddy') {
          // 水田插秧/管水：沿浅水田垄分散站立，自然面朝稻田内侧
          const spots = [
            [-1.85, 0.32, 2.52, Math.PI - 0.42],
            [2.18, 0.32, 1.38, -Math.PI * 0.66],
            [-2.35, 0.32, -0.88, 1.24],
            [1.42, 0.32, -2.25, -0.46],
            [0.36, 0.32, 2.74, Math.PI + 0.20],
            [-0.78, 0.32, -2.38, 0.36]
          ];
          return spots[idx % spots.length];
        }
        // 常规旱田熟地：错落分布于田垄边缘与垄沟，面向田内作物锄地/巡田
        const spots = [
          [-2.05, 0.38, 2.44, Math.PI - 0.48],
          [2.24, 0.38, 1.26, -Math.PI * 0.62],
          [-2.40, 0.38, -0.96, 1.18],
          [1.36, 0.38, -2.34, -0.38],
          [0.44, 0.38, 2.66, Math.PI + 0.24],
          [-0.68, 0.38, -2.40, 0.38]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'self_plot') {
        const spots = [
          [-1.52, 0.30, 1.82, Math.PI - 0.56],
          [1.58, 0.30, 1.44, -Math.PI * 0.68],
          [-1.68, 0.30, -1.32, 0.96],
          [1.42, 0.30, -1.52, -0.82]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'livestock') {
        const spots = [
          [-1.92, workerBaseY, 2.22, Math.PI - 0.52],
          [1.64, workerBaseY, 2.16, -Math.PI + 0.58],
          [-0.12, workerBaseY, 2.28, Math.PI - 0.14],
          [-2.58, workerBaseY, 0.58, 1.38]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'research') {
        const spots = [
          [0.86, workerBaseY, 2.36, Math.PI - 0.18],
          [-1.28, workerBaseY, 2.12, Math.PI - 0.38],
          [2.02, workerBaseY, 1.84, -1.88],
          [-0.26, workerBaseY, 2.30, Math.PI + 0.24]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'granary') {
        const spots = [
          [-1.52, workerBaseY, 2.30, Math.PI - 0.44],
          [1.18, workerBaseY, 2.24, -Math.PI + 0.52],
          [0.06, workerBaseY, 2.46, Math.PI - 0.12]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'threshing') {
        const spots = [
          [-0.96, workerBaseY, 0.88, Math.PI - 0.54],
          [0.94, workerBaseY, 1.16, -Math.PI + 0.64],
          [0.14, workerBaseY, -1.10, 0.24]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'hq') {
        const spots = [
          [-1.72, workerBaseY, 1.62, Math.PI - 0.58],
          [1.76, workerBaseY, 1.56, -Math.PI + 0.62],
          [-0.58, workerBaseY, 2.18, 0.64],
          [0.72, workerBaseY, 2.14, -0.68]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'mill') {
        const spots = [
          [-0.48, workerBaseY, 1.88, -1.18],
          [0.62, workerBaseY, 1.82, Math.PI - 0.42]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'oil_press') {
        const spots = [
          [0.86, workerBaseY, 0.92, 1.15],
          [-0.64, workerBaseY, 1.24, Math.PI - 0.25]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'bamboo_shop') {
        const spots = [
          [-0.45, workerBaseY, 0.88, Math.PI - 0.22],
          [0.58, workerBaseY, 0.96, -Math.PI + 0.36]
        ];
        return spots[idx % spots.length];
      }
      const workerZBase = Math.min(2.35, ((tile.d || 3) * 2) / 2 - 0.72);
      const workerSpan = Math.min(1.25, total > 1 ? 2.8 / (total - 1) : 1.25);
      const workerStartX = total === 1 ? -0.42 : -((total - 1) * workerSpan) * 0.5;
      const wx = workerStartX + idx * workerSpan;
      const wz = workerZBase - (idx % 2) * 0.34;
      const rotInward = Math.atan2(-wx, -wz) + (idx % 2 === 0 ? 0.18 : -0.18);
      return [wx, workerBaseY, wz, rotInward];
    };

    workers.forEach((w, idx) => {
      const fig = createSculptedVillager3D(w, { mode: 'work', idx });
      const [wx, wy, wz, baseRotY] = getNaturalWorkerSpot(idx, workers.length);
      const phase = idx * 2.1 + pos.x * 0.7 + pos.z * 0.3;
      fig.position.set(wx, wy, wz);
      fig.rotation.y = baseRotY;
      Object.assign(fig.userData, { baseX: wx, baseY: wy, baseZ: wz, baseRotY, phase });
      if (fig.userData.rig) fig.userData.rig.phase = phase;
      group.add(fig);
      if (animRefs && animRefs.villagers) animRefs.villagers.push(fig);
    });

    const idleList = getTileIdleVillagers(state, tile);
    if (idleList.length > 0) {
      // 院落闲聊双人组：自然微侧面对彼此（±0.68 rad 经典 3/4 交谈站位）
      const spots = tile.kind === 'hq'
        ? [[-1.16, 2.08, 0.68], [1.22, 2.02, -0.72]]
        : [[-0.54, 1.16, 0.66], [0.56, 1.22, -0.70]];
      idleList.forEach((v, idx) => {
        const spot = spots[idx % spots.length];
        const fig = createSculptedVillager3D(v, { mode: 'idle', idx });
        const ix = spot[0];
        const iy = workerBaseY;
        const iz = spot[1];
        const baseRotY = spot[2];
        const phase = idx * 2.7 + pos.x * 0.9 + pos.z * 0.5;
        fig.position.set(ix, iy, iz);
        fig.rotation.y = baseRotY;
        Object.assign(fig.userData, { baseX: ix, baseY: iy, baseZ: iz, baseRotY, phase });
        if (fig.userData.rig) fig.userData.rig.phase = phase;
        group.add(fig);
        if (animRefs && animRefs.villagers) animRefs.villagers.push(fig);
      });
    }
  }

  // 递归标记 tileId 供 Raycaster 精确拾取
  group.traverse((obj) => {
    obj.userData.tileId = tile.id;
  });

  return group;
}
