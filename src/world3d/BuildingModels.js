import * as THREE from 'three';
import { getEntityWorldPos, getTerrainHeight } from './TerrainAndFoliage.js';
import { getTileWorkers, getIdleVillagers } from '../engine/simulation.js';
import { createSculptedVillager3D } from './VillagerModels3D.js';
import { addBox, addCyl, buildSpec, getSharedFlagGeo, createOxModel, createPigModel } from './buildings/buildingHelpers.js';
import { buildHQ, buildGranary, buildLivestock, buildTechHouse, buildDorm, buildCanteen } from './buildings/villageBuildings.js';
import { buildWell, buildThreshing, buildMill, buildOilPress, buildBambooShop, buildCanalSluice, buildOutpost } from './buildings/workshopBuildings.js';
import { buildFieldPlot, buildSelfPlot, buildPreviewSite, buildFogPlume } from './buildings/fieldMeshes.js';
import { buildMarketStallMesh, buildBrickKilnMesh, buildTractorStationMesh, addS2GhostMeshes } from './buildings/s2Buildings.js';

export { createOxModel, createPigModel };

function getTileIdleVillagers(state, tile) {
  const k = tile?.kind;
  if (!state || !tile || tile.fog === 'shrouded' || tile.fog === 'preview' || (k !== 'hq' && k !== 'dorm')) return [];
  const idleAll = getIdleVillagers(state);
  if (!idleAll?.length) return [];
  const ok = (t, kind) => t.kind === kind && t.fog !== 'shrouded' && t.fog !== 'preview';
  const tiles = Array.isArray(state.tiles) ? state.tiles : [];
  const i = [...tiles.filter((t) => ok(t, 'hq')), ...tiles.filter((t) => ok(t, 'dorm'))].findIndex((t) => t.id === tile.id);
  return i < 0 ? [] : idleAll.slice(i * 2, i * 2 + 2);
}

// 建造/搬迁 3D 半透明虚影蓝图（复用 buildingHelpers 共享几何池，零阴影）
const GHOST_SPECS = {
  terrace: 's 920 80 190 0 20 290;s 860 80 190 0 100 100;s 800 80 190 0 180 -100;s 730 80 190 0 270 -290',
  hq: 's 520 220 290 -30 140 -80;^s 340 130 4 -30 300 -80 0 78.5 0;@s 8 = 440 6 50 230 160',
  granary: '@s 130 = 230 14 -120 140 -40;^s 150 120 14 -120 310 -40;@s 110 = 200 14 120 120 30;^s 130 120 14 120 280 30',
  livestock: 's 360 180 220 -140 110 -120;s 220 140 180 180 90 -130',
  research: 's 230 190 260 -140 120 -20;<s 120 270 12 120 70 -20 H;s 240 70 250 120 50 -20',
  well: 's 150 150 150 -80 100 -70;s 190 20 180 -80 180 -70 18 0 0;@s 30 = 100 10 70 80 -70;#s 34 6 8 14 70 110 -30;s 220 50 120 -20 50 90',
  dorm: 's 140 20 40 0 10 200;s 450 180 190 -20 120 -60;~ss 230 100 490 -20 210 -60 H;s 40 120 40 160 270 -100;s 190 50 8 -170,170 60 160',
  threshing: '@s 180 190 30 20 0 15 0;@s 70 = 50 14 -70 50 -40;@s 20 = 60 10 -40 90 -20 0 42 H;s 160 14 110 60 30 60 0 -24 0;^s 50 110 10 90 80 -80',
  mill: 's 350 210 300 -60 140 -60;#s 90 10 8 16 160 160 -60 0 H 0;@s 60 70 60 14 -140 60 170',
  oil_press: 's 340 200 270 -80 140 -80;s 50 150 50 -200 310 -160;s 180 190 270 180 130 -70',
  bamboo_shop: 's 430 190 220 -20 130 -50;@s 30 24 50 10 -140,130 60 120',
  canteen: 's 520 230 290 -60 150 -80;s 150 160 220 270 120 -90;s 160 60 70 -190,90 70 160',
  outpost: 's 340 210 280 -170 130 -60;@s 100 = 280 12 180 170 -60'
};

export function buildGhostGroup(item, mats) {
  const g = new THREE.Group();
  const mat = mats?.ghostValid || new THREE.MeshStandardMaterial({ color: 0x38b86a, transparent: true, opacity: 0.56, depthWrite: false });
  const addGhost = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    g.add(m);
    return m;
  };
  if (!item || item.isRoad || item.kind === 'road') {
    addBox(g, 1.94, 0.18, 1.94, mat, 0, 0.09, 0, 0, 0, 0, false, false);
    return g;
  }
  const w = (item.w || 3) * 2, d = (item.d || 3) * 2, kind = item.kind;
  if (kind === 'field') {
    if (item.soilType === 'terrace') buildSpec(g, { stoneWall: mat }, GHOST_SPECS.terrace);
    else if (item.soilType === 'paddy') {
      addBox(g, w - 0.4, 0.24, d - 0.4, mat, 0, 0.14, 0);
      for (const s of [-1, 1]) {
        addBox(g, w - 0.2, 0.38, 0.35, mat, 0, 0.22, s * (d - 0.55) / 2);
        addBox(g, 0.35, 0.38, d - 0.5, mat, s * (w - 0.55) / 2, 0.22, 0);
      }
    } else {
      addBox(g, w - 0.35, 0.3, d - 0.35, mat, 0, 0.16, 0);
      for (let i = -2; i <= 2; i++) addBox(g, w - 0.9, 0.12, 0.32, mat, 0, 0.36, i * 1.2);
    }
  } else if (kind === 'self_plot') {
    addBox(g, w - 0.5, 0.26, d - 0.7, mat, 0, 0.13, 0);
    for (const s of [-1, 1]) addBox(g, w - 0.35, 0.52, 0.12, mat, 0, 0.38, s * (d - 0.6) / 2);
  } else if (GHOST_SPECS[kind]) {
    if (kind !== 'threshing') addBox(g, w - 0.38, 0.32, d - 0.38, mat, 0, 0.16, 0);
    buildSpec(g, { stoneWall: mat }, GHOST_SPECS[kind]);
    if (kind === 'livestock') addBox(g, w - 0.6, 0.65, 0.14, mat, 0, 0.48, d / 2 - 0.35);
  } else if (!addS2GhostMeshes(kind, addGhost)) {
    addBox(g, w - 0.4, 1.6, d - 0.4, mat, 0, 0.8, 0);
  }
  g.traverse((o) => { o.castShadow = o.receiveShadow = false; });
  return g;
}

// 建筑构造分发表：[fn, sig(1:mlsaf,2:mlsf,3:mlaf,4:mf,5:maf), workerBaseY, sx?, sy?, sz?]
const BUILDER_MAP = {
  hq: [buildHQ, 1, 0.42, 0.93, 0.96, 0.86],
  granary: [buildGranary, 2, 0.38, 0.82, 0.94, 0.95],
  livestock: [buildLivestock, 3, 0.29, 0.93, 0.96, 0.9],
  research: [buildTechHouse, 3, 0.34, 0.77, 0.94, 0.96],
  self_plot: [buildSelfPlot, 4, 0.3],
  canal: [buildCanalSluice, 4, 0.32],
  well: [buildWell, 4, 0.36],
  threshing: [buildThreshing, 4, 0.28],
  bamboo_shop: [buildBambooShop, 4, 0.34],
  mill: [buildMill, 5, 0.36],
  oil_press: [buildOilPress, 5, 0.36],
  canteen: [buildCanteen, 5, 0.38],
  market_stall: [buildMarketStallMesh, 5, 0.34],
  brick_kiln: [buildBrickKilnMesh, 5, 0.38],
  tractor_station: [buildTractorStationMesh, 5, 0.38]
};
const RING_SPOTS = [[-0.68, 0.82], [0.74, 0.44], [-0.8, -0.32], [0.46, -0.78], [0.14, 0.88], [-0.24, -0.8]];
const APRON_Z = { threshing: 1.02, oil_press: 1.08, bamboo_shop: 0.92, mill: 1.85, hq: 1.88 };

// 总入口：为单个节点构建完整 3D 组
export function buildNodeGroup(tile, state, mats, _isSelected, animRefs) {
  const pos = getEntityWorldPos(tile);
  const group = new THREE.Group();
  const baseY = getTerrainHeight(pos.x, pos.z);
  group.position.set(pos.x, baseY, pos.z);
  group.rotation.y = pos.rotY || 0;

  const lv = state.buildingLevels?.[tile.id] || tile.level || 1;
  const fp = { worldX: pos.x, worldZ: pos.z, rotY: pos.rotY || 0, baseY };

  let body, workerBaseY = 0.34;
  if (tile.fog === 'shrouded') {
    body = buildFogPlume(mats);
  } else if (tile.fog === 'preview') {
    body = buildPreviewSite(mats, tile, fp);
    workerBaseY = 0.25;
  } else if (tile.kind === 'field') {
    body = buildFieldPlot(mats, tile, state, animRefs, fp);
    workerBaseY = tile.soilType === 'terrace' ? 0.45 : tile.soilType === 'paddy' ? 0.32 : 0.38;
  } else if (tile.kind === 'dorm') {
    body = buildDorm(mats, lv, animRefs, fp);
    workerBaseY = lv >= 3 ? 0.42 : lv === 2 ? 0.38 : 0.34;
  } else {
    const e = BUILDER_MAP[tile.kind];
    if (e) {
      const [fn, sig, wy, sx, sy, sz] = e;
      body = sig === 1 ? fn(mats, lv, state, animRefs, fp)
        : sig === 2 ? fn(mats, lv, state, fp)
          : sig === 3 ? fn(mats, lv, animRefs, fp)
            : sig === 4 ? fn(mats, fp) : fn(mats, animRefs, fp);
      if (sx) body.scale.set(sx, sy, sz);
      workerBaseY = wy;
    } else {
      body = buildOutpost(mats, state, fp);
    }
  }
  group.add(body);

  if (state.contest?.active && state.contest.targetTileId === tile.id) {
    const fx = Math.max(1.5, (tile.w || 4) - 0.6), fz = -Math.max(1.2, (tile.d || 4) - 0.8);
    addCyl(group, 0.06, 0.07, 3.6, 6, mats.wood, fx, 1.85, fz);
    const flag = new THREE.Mesh(getSharedFlagGeo(), mats.redFlag);
    flag.position.set(fx + 0.02, 3.25, fz);
    flag.scale.set(1.3 / 1.45, 0.78 / 0.85, 1);
    flag.castShadow = true;
    group.add(flag);
    animRefs?.flags?.push(flag);
  }

  if (tile.fog !== 'shrouded') {
    const place = (v, mode, idx, x, y, z, rotY, phase) => {
      const fig = createSculptedVillager3D(v, { mode, idx });
      fig.position.set(x, y, z);
      fig.rotation.y = rotY;
      Object.assign(fig.userData, { baseX: x, baseY: y, baseZ: z, baseRotY: rotY, phase });
      if (fig.userData.rig) fig.userData.rig.phase = phase;
      group.add(fig);
      animRefs?.villagers?.push(fig);
    };

    const workers = getTileWorkers(state, tile.id);
    const n = workers.length;
    workers.forEach((w, idx) => {
      let wx, wy = workerBaseY, wz, rot;
      if (tile.fog !== 'preview' && tile.kind === 'field' && tile.soilType === 'terrace') {
        const tier = idx % 4;
        wx = (idx & 1 ? 1 : -1) * (idx >= 4 ? -0.9 : 1.85);
        wy = 0.49 + tier * 0.82;
        wz = 2.94 - tier * 1.88;
        rot = Math.atan2(-wx, -wz) + (idx & 1 ? -0.25 : 0.25);
      } else if (tile.fog === 'preview' || tile.kind === 'field' || tile.kind === 'self_plot') {
        const sc = tile.kind === 'self_plot' ? 0.57 : 0.74;
        const [fx, fz] = RING_SPOTS[idx % 6];
        wx = Math.max(1.4, (tile.w || 4) * sc) * fx;
        wz = Math.max(1.4, (tile.d || 4) * sc) * fz;
        rot = Math.atan2(-wx, -wz) + (idx & 1 ? -0.16 : 0.16);
      } else {
        const span = Math.min(1.25, n > 1 ? 2.8 / (n - 1) : 1.25);
        wx = (n === 1 ? -0.42 : -((n - 1) * span) * 0.5) + idx * span;
        wz = (APRON_Z[tile.kind] ?? Math.min(2.35, (tile.d || 3) - 0.72)) - (idx & 1) * 0.3;
        rot = Math.atan2(-wx, -wz) + (idx & 1 ? -0.18 : 0.18);
      }
      place(w, 'work', idx, wx, wy, wz, rot, idx * 2.1 + pos.x * 0.7 + pos.z * 0.3);
    });

    const idleSpots = tile.kind === 'hq' ? [[-1.16, 2.08, 0.68], [1.22, 2.02, -0.72]] : [[-0.54, 1.16, 0.66], [0.56, 1.22, -0.7]];
    getTileIdleVillagers(state, tile).forEach((v, idx) => {
      const [ix, iz, rot] = idleSpots[idx % 2];
      place(v, 'idle', idx, ix, workerBaseY, iz, rot, idx * 2.7 + pos.x * 0.9 + pos.z * 0.5);
    });
  }

  group.traverse((o) => { o.userData.tileId = tile.id; });
  return group;
}
