import * as THREE from 'three';
import {
  WORLD_BOUNDS,
  CANAL_POINTS_2D,
  getTerrainHeight,
  getTerrainZone,
  distToCanal2D,
  GRID_CELL,
  GRID_BOUNDS,
  gridToWorld
} from '../data/terrainMath.js';

export { WORLD_BOUNDS, getTerrainHeight, getTerrainZone };

// 旧版 12 节点兼容兜底坐标表（新架构优先读取 tile.worldX / tile.worldZ 或 gridToWorld）
export const NODE_WORLD_POS = {
  // A 区：青禾村核心村落（中央偏北微高台地）
  A1: { x: -11, z: -6,  r: 5.5, rotY: 0.08,  enterable: true,  labelY: 5.2 }, // 村口大队部
  A2: { x: -20, z: -2,  r: 5.2, rotY: 0.15,  enterable: true,  labelY: 5.0 }, // 集体粮仓
  A3: { x:  17, z: 10,  r: 5.8, rotY: -0.25, enterable: true,  labelY: 4.4 }, // 集体畜圈/牧场
  D2: { x:   5, z: 14,  r: 5.2, rotY: -0.1,  enterable: true,  labelY: 4.5 }, // 赤脚农技站/科技屋

  // B 区：中心连片农田带与自留地
  B1: { x: -18, z:  9,  r: 5.8, rotY: 0,     enterable: false, labelY: 2.6 }, // 熟田一号（黑土）
  B2: { x:  -6, z:  6,  r: 5.8, rotY: 0,     enterable: false, labelY: 2.6 }, // 熟田二号（临村地）
  B3: { x:  -2, z: 16,  r: 4.6, rotY: 0.05,  enterable: false, labelY: 2.4 }, // 微型自留地

  // C 区：西坡拓荒带 & 东洼水乡古渠带
  C1: { x: -28, z: 10,  r: 5.8, rotY: 0.06,  enterable: false, labelY: 2.8 }, // 西坡灌木荒地
  C2: { x:   9, z:  2,  r: 5.2, rotY: -0.45, enterable: false, labelY: 3.2 }, // 古渠石拱水闸
  C3: { x:  22, z: -6,  r: 6.2, rotY: -0.12, enterable: false, labelY: 2.6 }, // 东洼苇滩水田

  // D 区：北岭山地梯田 & 南郊公社公路驿口
  D1: { x:  -2, z: -19, r: 7.2, rotY: 0,     enterable: false, labelY: 5.8 }, // 北岭山地梯田
  D3: { x:  22, z: 21,  r: 5.8, rotY: -0.35, enterable: false, labelY: 4.6 }  // 公社土路驿口/农机站
};

// 统一读取任意自由摆放实体的 3D 世界坐标（自动兜底 gridToWorld 与旧表）
export function getEntityWorldPos(tile) {
  if (!tile) {
    return { x: 0, z: 0, rotY: 0, r: 5.2, enterable: false, labelY: 3.4 };
  }
  if (typeof tile.worldX === 'number' && typeof tile.worldZ === 'number') {
    return {
      x: tile.worldX,
      z: tile.worldZ,
      rotY: tile.rotY || 0,
      r: tile.r || 5.2,
      enterable: Boolean(tile.enterable),
      labelY: tile.labelY || 3.4
    };
  }
  if (typeof tile.gx === 'number' && typeof tile.gz === 'number') {
    const pos = gridToWorld(tile.gx, tile.gz, tile.w || 3, tile.d || 3, tile.rotStep || 0);
    return {
      x: pos.x,
      z: pos.z,
      rotY: typeof tile.rotY === 'number' ? tile.rotY : pos.rotY || 0,
      r: tile.r || pos.r || 5.2,
      enterable: Boolean(tile.enterable),
      labelY: tile.labelY || 3.4
    };
  }
  const legacy = NODE_WORLD_POS[tile.id];
  if (legacy) {
    return { ...legacy };
  }
  return {
    x: 0,
    z: 0,
    rotY: tile.rotY || 0,
    r: tile.r || 5.2,
    enterable: Boolean(tile.enterable),
    labelY: tile.labelY || 3.4
  };
}

// 蜿蜒贯穿全村的古渠主干路径控制点（与 terrainMath.js 同源）
export const CANAL_POINTS = CANAL_POINTS_2D.map(([x, z]) => new THREE.Vector3(x, 0, z));
const canalCurve = new THREE.CatmullRomCurve3(CANAL_POINTS);
const canalSamples = canalCurve.getPoints(90);

function normalizeRoads(roads) {
  if (!roads) return [];
  const rawList = Array.isArray(roads)
    ? roads
    : Object.entries(roads).map(([key, val]) => {
        if (val && typeof val === 'object') return val;
        const [gx, gz] = key.split(',').map(Number);
        return { gx, gz, kind: val };
      });

  const out = [];
  for (const r of rawList) {
    if (!r || typeof r.gx !== 'number' || typeof r.gz !== 'number') continue;
    if (r.gx < GRID_BOUNDS.minGx - 2 || r.gx > GRID_BOUNDS.maxGx + 2) continue;
    if (r.gz < GRID_BOUNDS.minGz - 2 || r.gz > GRID_BOUNDS.maxGz + 2) continue;
    const kindStr = r.kind || r.roadKind || r.type || 'dirt';
    const isStone = kindStr === 'stone' || kindStr === 'road_stone';
    const world = gridToWorld(r.gx, r.gz, 1, 1, 0);
    out.push({
      gx: r.gx,
      gz: r.gz,
      kind: isStone ? 'stone' : 'dirt',
      x: typeof r.worldX === 'number' ? r.worldX : world.x,
      z: typeof r.worldZ === 'number' ? r.worldZ : world.z
    });
  }
  return out;
}

// 独立轻量 InstancedMesh 玩家道路组（<1ms 独立重建，无需重算整张地形）
export function buildRoadsGroup(mats, roads = []) {
  const group = new THREE.Group();
  group.name = 'PlayerRoadsGroup';

  const normalized = normalizeRoads(roads);
  if (normalized.length === 0) return group;

  const dirtList = [];
  const stoneList = [];
  for (const r of normalized) {
    if (r.kind === 'stone') stoneList.push(r);
    else dirtList.push(r);
  }

  const dummy = new THREE.Object3D();
  const clampTilt = (v) => Math.max(-0.26, Math.min(0.26, v));

  const fillInstanced = (list, geo, mat, name) => {
    if (list.length === 0) return;
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    inst.name = name;
    inst.castShadow = false;
    inst.receiveShadow = true;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const ry = getTerrainHeight(r.x, r.z) + 0.05;
      const hXm = getTerrainHeight(r.x - 0.8, r.z);
      const hXp = getTerrainHeight(r.x + 0.8, r.z);
      const hZm = getTerrainHeight(r.x, r.z - 0.8);
      const hZp = getTerrainHeight(r.x, r.z + 0.8);
      dummy.position.set(r.x, ry, r.z);
      dummy.rotation.set(
        clampTilt(Math.atan2(hZm - hZp, 1.6)),
        0,
        clampTilt(Math.atan2(hXp - hXm, 1.6))
      );
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  };

  fillInstanced(dirtList, new THREE.BoxGeometry(1.96, 0.14, 1.96), mats.dirtRoad, 'DirtRoadsInstanced');
  fillInstanced(stoneList, new THREE.BoxGeometry(1.94, 0.16, 1.94), mats.stoneRoad || mats.stoneWall, 'StoneRoadsInstanced');

  return group;
}

function createRibbonFromCurve(points, width, yOffset, mat, segments = 70) {
  const curve = new THREE.CatmullRomCurve3(points);
  const pts = curve.getPoints(segments);
  const positions = [];
  const uvs = [];
  const indices = [];

  let accumDist = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    if (i > 0) accumDist += p.distanceTo(prev);

    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;

    const lx = p.x + nx * (width / 2);
    const lz = p.z + nz * (width / 2);
    const rx = p.x - nx * (width / 2);
    const rz = p.z - nz * (width / 2);

    const ly = getTerrainHeight(lx, lz) + yOffset;
    const ry = getTerrainHeight(rx, rz) + yOffset;

    positions.push(lx, ly, lz, rx, ry, rz);
    uvs.push(0, accumDist * 0.12, 1, accumDist * 0.12);

    if (i < pts.length - 1) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();

  const mesh = new THREE.Mesh(geom, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// 获取古渠曲线上某点处的水面高度（与 createRibbonFromCurve 保持一致）
function getCanalWaterY(u) {
  const p = canalCurve.getPointAt(u);
  const tan = canalCurve.getTangentAt(u);
  const len = Math.hypot(tan.x, tan.z) || 1;
  const nx = -tan.z / len;
  const nz = tan.x / len;
  const hw = 1.9;
  const ly = getTerrainHeight(p.x + nx * hw, p.z + nz * hw) + 0.58;
  const ry = getTerrainHeight(p.x - nx * hw, p.z - nz * hw) + 0.58;
  return (ly + ry) * 0.5;
}

// 精建单孔青石拱桥（横跨古渠 + 桥头成对红灯笼）
function buildStoneArchBridge(mats, x, z, rotY) {
  const g = new THREE.Group();
  const baseY = getTerrainHeight(x, z) + 0.55;
  g.position.set(x, baseY, z);
  g.rotation.y = rotY;

  const deck = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.42, 3.0), mats.stoneWall);
  deck.position.y = 0.52;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // 两端桥墩与桥台台阶
  for (const sx of [-2.2, 2.2]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.35, 3.1), mats.stoneWall);
    pier.position.set(sx, -0.1, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    g.add(pier);

    const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.3, 2.9), mats.stoneWall);
    ramp.position.set(sx + Math.sign(sx) * 0.9, 0.22, 0);
    ramp.rotation.z = -Math.sign(sx) * 0.28;
    ramp.receiveShadow = true;
    g.add(ramp);
  }

  // 两侧石护栏、望柱与桥头红灯笼
  const lanternBodyGeo = new THREE.SphereGeometry(0.17, 8, 6);
  const lanternCapGeo = new THREE.CylinderGeometry(0.09, 0.1, 0.06, 6);
  for (const sz of [-1.35, 1.35]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.48, 0.22), mats.stoneWall);
    rail.position.set(0, 0.92, sz);
    rail.castShadow = true;
    g.add(rail);
    for (const px of [-2.3, -1.1, 0, 1.1, 2.3]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.72, 0.32), mats.stoneWall);
      post.position.set(px, 1.0, sz);
      post.castShadow = true;
      g.add(post);

      // 桥头四根望柱挂红灯笼（emissive 红暖光，不投阴影）
      if (Math.abs(px) > 2.0) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.65, 5), mats.wood);
        pole.position.set(px, 1.65, sz);
        pole.castShadow = false;
        g.add(pole);

        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.04), mats.wood);
        arm.position.set(px - Math.sign(px) * 0.12, 1.92, sz);
        arm.castShadow = false;
        g.add(arm);

        const lx = px - Math.sign(px) * 0.22;
        const lantern = new THREE.Mesh(lanternBodyGeo, mats.lanternGlow);
        lantern.position.set(lx, 1.72, sz);
        lantern.scale.set(0.95, 1.25, 0.95);
        lantern.castShadow = false;
        g.add(lantern);

        const topCap = new THREE.Mesh(lanternCapGeo, mats.gold);
        topCap.position.set(lx, 1.92, sz);
        topCap.castShadow = false;
        g.add(topCap);
      }
    }
  }
  return g;
}

// 村心灵魂地标：青石晒场圆坪 + 石碾 + 木顶古井
function buildVillageHeart(mats, x, z) {
  const g = new THREE.Group();
  const baseY = getTerrainHeight(x, z);
  g.position.set(x, baseY, z);

  // 圆形石板晒场碾坪
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.6, 0.14, 18), mats.stoneWall);
  pad.position.set(-0.3, 0.05, 0.05);
  pad.receiveShadow = true;
  pad.castShadow = false;
  g.add(pad);

  // 石碾盘与石碾磙子
  const millBase = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.74, 0.42, 14), mats.stoneWall);
  millBase.position.set(-0.35, 0.32, 0.05);
  millBase.castShadow = true;
  millBase.receiveShadow = true;
  g.add(millBase);

  const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.52, 6), mats.wood);
  pivot.position.set(-0.35, 0.72, 0.05);
  pivot.castShadow = false;
  g.add(pivot);

  const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.56, 10), mats.stoneWall);
  roller.rotation.z = Math.PI / 2;
  roller.rotation.y = 0.4;
  roller.position.set(-0.08, 0.72, 0.16);
  roller.castShadow = true;
  g.add(roller);

  const handle = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.06, 0.07), mats.woodLight);
  handle.position.set(0.1, 0.76, 0.25);
  handle.rotation.y = 0.4;
  handle.castShadow = false;
  g.add(handle);

  // 旁侧青石古井 + 辘轳木亭
  const well = new THREE.Group();
  well.position.set(1.65, 0, -0.35);

  const curb = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.62, 0.56, 10), mats.stoneWall);
  curb.position.y = 0.28;
  curb.castShadow = true;
  curb.receiveShadow = true;
  well.add(curb);

  const wellWater = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 10), mats.water);
  wellWater.position.y = 0.44;
  wellWater.castShadow = false;
  well.add(wellWater);

  for (const sx of [-0.52, 0.52]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.55, 6), mats.wood);
    post.position.set(sx, 1.05, 0);
    post.castShadow = true;
    well.add(post);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.15, 6), mats.woodLight);
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, 1.2, 0);
  axle.castShadow = false;
  well.add(axle);

  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.22, 8), mats.woodLight);
  bucket.position.set(0.28, 0.68, 0.35);
  bucket.castShadow = false;
  well.add(bucket);

  // 古井小青瓦人字顶
  for (const side of [-1, 1]) {
    const eave = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.08, 1.32), mats.greyTile);
    eave.position.set(side * 0.36, 1.98, 0);
    eave.rotation.z = -side * 0.48;
    eave.castShadow = true;
    well.add(eave);
  }
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 1.36), mats.greyTile);
  ridge.position.set(0, 2.2, 0);
  ridge.castShadow = false;
  well.add(ridge);

  g.add(well);
  return g;
}

// 路边木栅栏（不投阴影以保持轻量化）
function buildWoodenFence(mats, x1, z1, x2, z2, posts = 5) {
  const g = new THREE.Group();
  const dx = x2 - x1;
  const dz = z2 - z1;
  const dist = Math.hypot(dx, dz);
  const angle = Math.atan2(-dz, dx);

  for (let i = 0; i < posts; i++) {
    const t = i / Math.max(1, posts - 1);
    const px = x1 + dx * t;
    const pz = z1 + dz * t;
    const py = getTerrainHeight(px, pz);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.68, 0.1), mats.wood);
    post.position.set(px, py + 0.32, pz);
    post.castShadow = false;
    post.receiveShadow = true;
    g.add(post);
  }

  const mx = (x1 + x2) * 0.5;
  const mz = (z1 + z2) * 0.5;
  const my = getTerrainHeight(mx, mz);
  for (const ry of [0.28, 0.54]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(dist, 0.06, 0.06), mats.woodLight);
    rail.position.set(mx, my + ry, mz);
    rail.rotation.y = angle;
    rail.castShadow = false;
    g.add(rail);
  }
  return g;
}

// 粮仓旁木牛车
function buildBullockCart(mats, x, z, rotY) {
  const g = new THREE.Group();
  g.position.set(x, getTerrainHeight(x, z), z);
  g.rotation.y = rotY;

  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 1.1), mats.wood);
  bed.position.set(0, 0.56, 0);
  bed.castShadow = true;
  bed.receiveShadow = true;
  g.add(bed);

  for (const sz of [-0.52, 0.52]) {
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.32, 0.07), mats.woodLight);
    sideRail.position.set(0, 0.78, sz);
    sideRail.castShadow = false;
    g.add(sideRail);

    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.1, 12), mats.wood);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(-0.1, 0.46, sz * 1.22);
    wheel.castShadow = true;
    g.add(wheel);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.07, 0.07), mats.wood);
    shaft.position.set(1.42, 0.38, sz * 0.65);
    shaft.rotation.z = -0.22;
    shaft.castShadow = false;
    g.add(shaft);
  }

  // 车上装载粮袋
  const sack1 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.32, 0.48), mats.burlap);
  sack1.position.set(-0.28, 0.78, -0.15);
  sack1.rotation.y = 0.12;
  sack1.castShadow = false;
  g.add(sack1);

  const sack2 = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.3, 0.46), mats.strawHay);
  sack2.position.set(0.32, 0.76, 0.14);
  sack2.rotation.y = -0.18;
  sack2.castShadow = false;
  g.add(sack2);

  return g;
}

// 粮仓旁晒谷竹席（金黄谷粒摊晒 + 木耙）
function buildDryingMat(mats, x, z, rotY) {
  const g = new THREE.Group();
  g.position.set(x, getTerrainHeight(x, z) + 0.04, z);
  g.rotation.y = rotY;

  const matMesh = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.05, 1.85), mats.woodLight);
  matMesh.receiveShadow = true;
  matMesh.castShadow = false;
  g.add(matMesh);

  // 摊开的金黄谷堆
  const grain1 = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.92, 0.14, 12), mats.gold);
  grain1.position.set(-0.42, 0.08, 0.05);
  grain1.scale.set(1.1, 0.8, 0.85);
  grain1.castShadow = false;
  g.add(grain1);

  const grain2 = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 0.12, 12), mats.gold);
  grain2.position.set(0.55, 0.07, -0.12);
  grain2.scale.set(0.95, 0.8, 0.95);
  grain2.castShadow = false;
  g.add(grain2);

  // 旁侧晒谷木耙
  const rakeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.35, 5), mats.wood);
  rakeHandle.rotation.z = Math.PI / 2;
  rakeHandle.rotation.y = 0.35;
  rakeHandle.position.set(0.45, 0.1, 0.72);
  rakeHandle.castShadow = false;
  g.add(rakeHandle);

  const rakeHead = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.48), mats.wood);
  rakeHead.rotation.y = 0.35;
  rakeHead.position.set(1.02, 0.11, 0.5);
  rakeHead.castShadow = false;
  g.add(rakeHead);

  return g;
}

// 古渠河埠头青石洗衣台阶
function buildCanalWashingSteps(mats, u) {
  const g = new THREE.Group();
  const p = canalCurve.getPointAt(u);
  const tan = canalCurve.getTangentAt(u);
  const len = Math.hypot(tan.x, tan.z) || 1;
  const nx = -tan.z / len;
  const nz = tan.x / len;
  // 放置在河道西/村落一侧岸坡
  const side = -1;
  const sx = p.x + nx * side * 2.25;
  const sz = p.z + nz * side * 2.25;
  const bankY = getTerrainHeight(sx, sz);

  g.position.set(sx, bankY, sz);
  g.rotation.y = Math.atan2(nx * -side, nz * -side);

  for (let i = 0; i < 4; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.22, 0.42), mats.stoneWall);
    step.position.set(0, 0.04 - i * 0.16, i * 0.36);
    step.receiveShadow = true;
    step.castShadow = false;
    g.add(step);
  }
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.16, 10), mats.woodLight);
  basin.position.set(0.42, 0.12, 0.35);
  basin.castShadow = false;
  g.add(basin);

  return g;
}

// 河面低多边形小浮鸭
function createDuckModel(mats) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), mats.duckWhite);
  body.scale.set(1.0, 0.72, 1.45);
  body.position.set(0, 0.08, 0);
  body.castShadow = false;
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), mats.duckWhite);
  head.position.set(0, 0.25, 0.24);
  head.castShadow = false;
  g.add(head);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 5), mats.duckBeak);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.24, 0.38);
  beak.castShadow = false;
  g.add(beak);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.14, 5), mats.duckWhite);
  tail.rotation.x = -0.8;
  tail.position.set(0, 0.15, -0.32);
  tail.castShadow = false;
  g.add(tail);

  return g;
}

// 多物种精细 3D 树木建模（告别单圆锥假树）
function createLocustTree(mats, scale = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 2.3, 7), mats.wood);
  trunk.position.y = 1.15;
  trunk.rotation.z = 0.06;
  trunk.castShadow = true;
  g.add(trunk);

  // 分叉主枝
  for (const [rx, rz, ox, oz] of [[0.45, 0.3, 0.35, 0.2], [-0.4, -0.35, -0.3, -0.25], [0.2, -0.5, -0.2, 0.3]]) {
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 1.4, 6), mats.wood);
    br.position.set(ox, 2.3, oz);
    br.rotation.set(rx, 0, rz);
    br.castShadow = true;
    g.add(br);
  }

  // 宽阔伞状多簇树冠
  const puffs = [
    [0, 3.25, 0, 1.35, 0.95, 1.3, mats.foliageDeep],
    [-0.95, 2.95, 0.45, 0.95, 0.78, 0.9, mats.foliageMid],
    [0.95, 3.05, -0.35, 1.0, 0.82, 0.95, mats.foliageDeep],
    [0.25, 3.65, 0.55, 0.88, 0.72, 0.85, mats.foliageMid],
    [-0.55, 3.5, -0.65, 0.9, 0.7, 0.88, mats.foliageMid]
  ];
  for (const [x, y, z, rx, ry, rz, m] of puffs) {
    const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1), m);
    leaf.position.set(x, y, z);
    leaf.scale.set(rx, ry, rz);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    g.add(leaf);
  }
  g.scale.setScalar(scale);
  return g;
}

function createWillowTree(mats, scale = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 2.4, 7), mats.wood);
  trunk.position.set(0, 1.15, 0);
  trunk.rotation.z = 0.14;
  trunk.castShadow = true;
  g.add(trunk);

  const top = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 1), mats.foliageWillow);
  top.position.set(0.25, 2.75, 0);
  top.scale.set(1.25, 0.85, 1.15);
  top.castShadow = true;
  g.add(top);

  // 下垂柳丝簇
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const drape = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.65, 5), mats.foliageWillow);
    drape.position.set(0.25 + Math.cos(a) * 0.95, 1.75, Math.sin(a) * 0.95);
    drape.rotation.z = Math.PI;
    drape.castShadow = true;
    g.add(drape);
  }
  g.scale.setScalar(scale);
  return g;
}

function createBambooCluster(mats, scale = 1) {
  const g = new THREE.Group();
  const offsets = [[0,0,3.2], [0.35,0.22,2.7], [-0.32,0.18,2.9], [0.15,-0.32,2.4], [-0.25,-0.25,3.0]];
  for (const [bx, bz, h] of offsets) {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, h, 5), mats.foliageBamboo);
    stalk.position.set(bx, h / 2, bz);
    stalk.rotation.set((bx - 0.1) * 0.12, 0, -bz * 0.12);
    stalk.castShadow = true;
    g.add(stalk);

    const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), mats.foliageWillow);
    tuft.position.set(bx, h - 0.2, bz);
    tuft.scale.set(1.1, 0.65, 1.1);
    tuft.castShadow = true;
    g.add(tuft);
  }
  g.scale.setScalar(scale);
  return g;
}

export function buildWorldTerrainAndFoliage(mats, canalOpen, placedTiles = [], roads = []) {
  const root = new THREE.Group();
  root.name = 'WorldTerrainRoot';

  // 预提取所有已摆放实体与道路的动态净空包围盒（用于伐树清障）
  const entityBoxes = [];
  const villageAnchors = [];
  for (const t of placedTiles || []) {
    if (!t) continue;
    const p = getEntityWorldPos(t);
    const baseW = t.w || 4;
    const baseD = t.d || 4;
    const odd = ((t.rotStep || 0) & 1) === 1;
    const fw = typeof t.fw === 'number' ? t.fw : (odd ? baseD : baseW);
    const fd = typeof t.fd === 'number' ? t.fd : (odd ? baseW : baseD);
    entityBoxes.push({
      x: p.x,
      z: p.z,
      halfW: (fw * GRID_CELL) / 2 + 1.8,
      halfD: (fd * GRID_CELL) / 2 + 1.8
    });
    if (t.kind !== 'field' && t.kind !== 'canal' && t.fog !== 'shrouded') {
      villageAnchors.push([p.x, p.z]);
    }
  }
  const roadPoints = normalizeRoads(roads);

  const isAreaClear = (tx, tz, extraPad = 0) => {
    for (let i = 0; i < entityBoxes.length; i++) {
      const b = entityBoxes[i];
      if (Math.abs(tx - b.x) < b.halfW + extraPad && Math.abs(tz - b.z) < b.halfD + extraPad) {
        return false;
      }
    }
    for (let i = 0; i < roadPoints.length; i++) {
      const r = roadPoints[i];
      if (Math.hypot(tx - r.x, tz - r.z) < 1.8 + extraPad) {
        return false;
      }
    }
    return true;
  };

  // 1. 96x72 高效细分连续高度场盆地地形 + 生态顶点色过渡（渠畔青苔、村心夯土、北岭岩灰）
  const geo = new THREE.PlaneGeometry(96, 72, 72, 54);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cBase = new THREE.Color(0.98, 0.99, 0.94);
  const cMoss = new THREE.Color(0.68, 0.9, 0.68);
  const cVillageEarth = new THREE.Color(1.0, 0.87, 0.67);
  const cRockHill = new THREE.Color(0.76, 0.74, 0.68);
  const tmpCol = new THREE.Color();

  const earthAnchors = villageAnchors.length > 0
    ? villageAnchors
    : [[-10, -5], [-19, -3], [-14.5, -1.5]];

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = getTerrainHeight(x, z);
    pos.setY(i, h);

    tmpCol.copy(cBase);

    // 渠畔湿润青苔绿
    const dc = distToCanal2D(x, z);
    if (dc < 5.8) {
      const t = Math.pow(1 - dc / 5.8, 1.35);
      tmpCol.lerp(cMoss, t * 0.72);
    }

    // 村落核心建筑周边暖黄夯土接地
    let dVillage = 999;
    for (let j = 0; j < earthAnchors.length; j++) {
      const d = Math.hypot(x - earthAnchors[j][0], z - earthAnchors[j][1]);
      if (d < dVillage) dVillage = d;
    }
    if (dVillage < 8.5) {
      const t = Math.pow(1 - dVillage / 8.5, 1.45);
      tmpCol.lerp(cVillageEarth, t * 0.62);
    }

    // 北岭与高坡灰橄榄岩土（h > 2.6）
    if (h > 2.6) {
      const t = Math.min(1, (h - 2.6) / 3.6);
      tmpCol.lerp(cRockHill, t * 0.82);
    }

    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, mats.grass);
  terrain.receiveShadow = true;
  root.add(terrain);

  // 2. 浮空沙盘厚实土石底座剖面（围绕 96x72 外缘）
  const skirtMat = mats.stoneWall;
  const northSkirt = new THREE.Mesh(new THREE.BoxGeometry(96.4, 8, 1.2), skirtMat);
  northSkirt.position.set(0, -3.2, -36.2);
  const southSkirt = new THREE.Mesh(new THREE.BoxGeometry(96.4, 6, 1.2), skirtMat);
  southSkirt.position.set(0, -3.0, 36.2);
  const westSkirt = new THREE.Mesh(new THREE.BoxGeometry(1.2, 7, 73), skirtMat);
  westSkirt.position.set(-48.2, -3.2, 0);
  const eastSkirt = new THREE.Mesh(new THREE.BoxGeometry(1.2, 7, 73), skirtMat);
  eastSkirt.position.set(48.2, -3.2, 0);
  root.add(northSkirt, southSkirt, westSkirt, eastSkirt);

  // 3. 蜿蜒古渠与水面（通水前为干涸河床，通水后为波光粼粼蓝水）
  const canalWater = createRibbonFromCurve(
    CANAL_POINTS,
    canalOpen ? 3.8 : 2.8,
    canalOpen ? 0.58 : 0.14,
    canalOpen ? mats.water : mats.dryCanal,
    88
  );
  canalWater.name = 'CanalWaterSurface';
  root.add(canalWater);

  // 4. 南郊公社外联土路（仅保留 z > 22 景致入口，村内道路全交由玩家自由铺设！）
  const southCommuneEntry = createRibbonFromCurve([
    new THREE.Vector3(21, 0, 23.5),
    new THREE.Vector3(26, 0, 28.5),
    new THREE.Vector3(33, 0, 34.5)
  ], 2.4, 0.08, mats.dirtRoad, 18);
  root.add(southCommuneEntry);

  // 跨渠单孔青石拱桥（含桥头成对红灯笼）
  root.add(buildStoneArchBridge(mats, 5.5, 5.2, -0.78));
  root.add(buildStoneArchBridge(mats, 21.5, -10.5, -0.72));

  // 4.5 乡村烟火叙事景观道具（受动态实体/道路净空约束，建造覆盖时自动退让）
  if (isAreaClear(-14.5, -1.5, 0.6)) {
    root.add(buildVillageHeart(mats, -14.5, -1.5));
  }
  const decorativeFences = [
    [-7.8, 1.4, -2.4, 1.1, 5],
    [-13.7, 4.6, -13.7, 10.6, 5],
    [0.4, 0.9, 3.1, 2.1, 4]
  ];
  for (const [x1, z1, x2, z2, posts] of decorativeFences) {
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;
    if (isAreaClear(x1, z1) && isAreaClear(x2, z2) && isAreaClear(mx, mz)) {
      root.add(buildWoodenFence(mats, x1, z1, x2, z2, posts));
    }
  }
  if (isAreaClear(-16.4, 2.3)) {
    root.add(buildBullockCart(mats, -16.4, 2.3, 0.32));
  }
  if (isAreaClear(-21.8, 3.4, 0.4)) {
    root.add(buildDryingMat(mats, -21.8, 3.4, -0.18));
  }
  root.add(buildCanalWashingSteps(mats, 0.56));

  // 5. 多物种自然林木（老槐树、InstancedMesh 北岭常绿松林、河岸垂柳、村边竹林 — 动态清障！）
  const foliageGroup = new THREE.Group();
  foliageGroup.name = 'FoliageGroup';

  // 村口地标老槐树
  const locustCoords = [
    [-5.5, -7.5, 1.35],
    [-16.5, -7.8, 1.15],
    [-25, -8, 1.2],
    [11.5, 15.5, 1.1],
    [-10, 21, 1.15],
    [-13.4, 13.6, 0.85],
    [2.2, 18.6, 0.85]
  ];
  for (const [tx, tz, sc] of locustCoords) {
    if (!isAreaClear(tx, tz)) continue;
    const t = createLocustTree(mats, sc);
    t.position.set(tx, getTerrainHeight(tx, tz) - 0.1, tz);
    foliageGroup.add(t);
  }

  // 古渠两岸垂柳
  for (const [tx, tz, sc] of [[12.8, -1.5, 1.05], [16.5, -8.5, 1.15], [4.2, 9.2, 1.0], [-4.2, 17.5, 1.1], [29, -18, 1.2]]) {
    if (!isAreaClear(tx, tz)) continue;
    const t = createWillowTree(mats, sc);
    t.position.set(tx, getTerrainHeight(tx, tz) - 0.1, tz);
    foliageGroup.add(t);
  }

  // 村落边缘竹林
  for (const [tx, tz, sc] of [[24.5, 9.5, 1.15], [-24.5, 3.5, 1.05], [29, -1, 1.1]]) {
    if (!isAreaClear(tx, tz)) continue;
    const b = createBambooCluster(mats, sc);
    b.position.set(tx, getTerrainHeight(tx, tz) - 0.05, tz);
    foliageGroup.add(b);
  }

  // 北岭与四周外围成片马尾松林（2 个 InstancedMesh，过滤被建筑/道路占用的松树）
  const pineCoords = [
    [-34,-26,1.3],[-28,-24,1.15],[-22,-27,1.4],[-16,-25,1.2],[-10,-28,1.35],
    [6,-27,1.25],[12,-25,1.4],[18,-28,1.2],[24,-24,1.3],[32,-26,1.35],
    [-38,-14,1.25],[-35,-6,1.15],[-38,4,1.3],[-36,16,1.2],[-34,24,1.35],
    [35,-12,1.2],[38,-2,1.35],[36,8,1.2],[34,18,1.3],[38,25,1.25],
    [-20,-22,1.05],[10,-20,1.15],[15,-22,1.1],[-28,-17,1.15],[28,-16,1.1],
    [-32,20,1.1],[-22,27,1.2],[-8,28,1.15],[8,27,1.25],[14,29,1.1]
  ];
  const activePines = pineCoords.filter(([tx, tz]) => isAreaClear(tx, tz));
  const dummy = new THREE.Object3D();

  if (activePines.length > 0) {
    const pineTrunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 2.6, 6);
    const pineConeGeo = new THREE.ConeGeometry(1.0, 1.0, 7);
    const pineTrunks = new THREE.InstancedMesh(pineTrunkGeo, mats.wood, activePines.length);
    const pineCones = new THREE.InstancedMesh(pineConeGeo, mats.foliagePine, activePines.length * 4);
    pineTrunks.castShadow = true;
    pineTrunks.receiveShadow = true;
    pineCones.castShadow = true;
    pineCones.receiveShadow = true;

    const pineLayers = [
      [1.65, 1.3, 1.25],
      [2.45, 1.05, 1.15],
      [3.15, 0.8, 1.05],
      [3.75, 0.52, 0.85]
    ];
    let coneIdx = 0;
    activePines.forEach(([tx, tz, sc], idx) => {
      const ty = getTerrainHeight(tx, tz) - 0.15;
      dummy.position.set(tx, ty + 1.3 * sc, tz);
      dummy.rotation.set(0, idx * 0.7, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      pineTrunks.setMatrixAt(idx, dummy.matrix);

      for (const [ly, r, h] of pineLayers) {
        dummy.position.set(tx, ty + ly * sc, tz);
        dummy.rotation.set(0, ly * 1.7 + idx * 0.5, 0);
        dummy.scale.set(r * sc, h * sc, r * sc);
        dummy.updateMatrix();
        pineCones.setMatrixAt(coneIdx++, dummy.matrix);
      }
    });
    pineTrunks.instanceMatrix.needsUpdate = true;
    pineCones.instanceMatrix.needsUpdate = true;
    foliageGroup.add(pineTrunks, pineCones);
  }

  // 村边晒场稻草垛点缀
  for (const [hx, hz] of [[-23.5, 1.2], [-25.2, 2.4], [21.5, 13.5]]) {
    if (!isAreaClear(hx, hz)) continue;
    const hay = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.65, 10), mats.thatch);
    hay.position.set(hx, getTerrainHeight(hx, hz) + 0.8, hz);
    hay.castShadow = true;
    hay.receiveShadow = true;
    foliageGroup.add(hay);
  }
  root.add(foliageGroup);

  // 6. 春季桃花/槐花簇群（跟随存活老槐树动态过滤，不投阴影）
  const blossomGroup = new THREE.Group();
  blossomGroup.name = 'SpringBlossomGroup';
  blossomGroup.visible = false;
  const blossomAnchors = [
    [-5.5, -7.5, 1.35],
    [-16.5, -7.8, 1.15],
    [-13.4, 13.6, 0.85],
    [2.2, 18.6, 0.85],
    [-10, 21, 1.15]
  ].filter(([ax, az]) => isAreaClear(ax, az));
  const blossomOffsets = [
    [0.9, 3.4, 0.55, 0.62],
    [-0.95, 3.2, 0.6, 0.56],
    [0.2, 3.95, -0.55, 0.58],
    [-0.55, 3.7, -0.75, 0.52],
    [1.1, 2.95, -0.45, 0.5],
    [-0.1, 3.55, 0.95, 0.55]
  ];
  if (blossomAnchors.length > 0) {
    const blossomGeo = new THREE.DodecahedronGeometry(1, 1);
    const blossomInst = new THREE.InstancedMesh(
      blossomGeo,
      mats.blossom,
      blossomAnchors.length * blossomOffsets.length
    );
    blossomInst.castShadow = false;
    blossomInst.receiveShadow = false;
    let bIdx = 0;
    for (const [ax, az, sc] of blossomAnchors) {
      const ay = getTerrainHeight(ax, az) - 0.1;
      for (const [ox, oy, oz, rad] of blossomOffsets) {
        dummy.position.set(ax + ox * sc, ay + oy * sc, az + oz * sc);
        dummy.rotation.set(bIdx * 0.4, bIdx * 0.9, 0);
        dummy.scale.set(rad * sc * 1.15, rad * sc * 0.78, rad * sc * 1.05);
        dummy.updateMatrix();
        blossomInst.setMatrixAt(bIdx++, dummy.matrix);
      }
    }
    blossomInst.instanceMatrix.needsUpdate = true;
    blossomGroup.add(blossomInst);
  }
  root.add(blossomGroup);

  // 7. 冬季北岭残雪与松冠积雪（由 Engine3D 按冬令切换可见，不投阴影）
  const snowCapGroup = new THREE.Group();
  snowCapGroup.name = 'WinterSnowCapGroup';
  snowCapGroup.visible = false;

  // 松树顶冠积雪帽（跟随存活松树动态生成）
  if (activePines.length > 0) {
    const pineSnowGeo = new THREE.ConeGeometry(1.0, 0.65, 7);
    const pineSnowInst = new THREE.InstancedMesh(pineSnowGeo, mats.snowCap, activePines.length * 2);
    pineSnowInst.castShadow = false;
    pineSnowInst.receiveShadow = true;
    let sIdx = 0;
    activePines.forEach(([tx, tz, sc], idx) => {
      const ty = getTerrainHeight(tx, tz) - 0.15;
      for (const [ly, r] of [[3.95, 0.5], [3.32, 0.76]]) {
        dummy.position.set(tx, ty + ly * sc, tz);
        dummy.rotation.set(0, idx * 0.5 + ly, 0);
        dummy.scale.set(r * sc, sc * 0.65, r * sc);
        dummy.updateMatrix();
        pineSnowInst.setMatrixAt(sIdx++, dummy.matrix);
      }
    });
    pineSnowInst.instanceMatrix.needsUpdate = true;
    snowCapGroup.add(pineSnowInst);
  }

  // 北岭高脊薄雪斑块（避让新修梯田）
  const ridgePatches = [
    [-30, -24, 5.2, 3.6], [-20, -25, 6.0, 4.0], [-10, -27, 5.5, 3.8],
    [2, -26, 6.2, 4.2], [14, -25, 5.8, 3.8], [26, -24, 5.6, 3.8],
    [-24, -19, 4.4, 3.0], [18, -20, 4.8, 3.2], [-34, -18, 4.2, 3.2]
  ].filter(([px, pz]) => isAreaClear(px, pz));
  if (ridgePatches.length > 0) {
    const patchGeo = new THREE.CylinderGeometry(1.0, 1.15, 0.14, 12);
    const patchInst = new THREE.InstancedMesh(patchGeo, mats.snowCap, ridgePatches.length);
    patchInst.castShadow = false;
    patchInst.receiveShadow = true;
    ridgePatches.forEach(([px, pz, rx, rz], idx) => {
      const py = getTerrainHeight(px, pz) + 0.04;
      dummy.position.set(px, py, pz);
      dummy.rotation.set(0.18, idx * 0.7, 0);
      dummy.scale.set(rx, 1, rz);
      dummy.updateMatrix();
      patchInst.setMatrixAt(idx, dummy.matrix);
    });
    patchInst.instanceMatrix.needsUpdate = true;
    snowCapGroup.add(patchInst);
  }
  root.add(snowCapGroup);

  // 8. 通水后的古渠生机：沿岸 Instanced 芦苇/香蒲 + 3 只低多边形浮鸭
  const canalDucks = [];
  if (canalOpen) {
    const reedEntries = [];
    const cattailEntries = [];
    for (let i = 4; i < canalSamples.length - 4; i += 2) {
      const p = canalSamples[i];
      // 避开两座拱桥、水闸及洗衣台阶区域
      if (
        Math.hypot(p.x - 5.5, p.z - 5.2) < 4.2 ||
        Math.hypot(p.x - 21.5, p.z + 10.5) < 4.2 ||
        Math.hypot(p.x - 9, p.z - 2) < 4.0 ||
        Math.hypot(p.x - 0.2, p.z - 9.8) < 2.8
      ) {
        continue;
      }
      const prev = canalSamples[i - 1];
      const next = canalSamples[i + 1];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      const nx = -tz / len;
      const nz = tx / len;

      for (const side of [-1, 1]) {
        const dist = 1.92 + ((i * 17 + (side > 0 ? 5 : 11)) % 10) * 0.055;
        const rx = p.x + nx * side * dist;
        const rz = p.z + nz * side * dist;
        if (!isAreaClear(rx, rz, -1.0)) continue;
        const ry = getTerrainHeight(rx, rz);
        const h = 0.72 + ((i * 23) % 10) * 0.055;
        reedEntries.push({ x: rx, y: ry, z: rz, h, tilt: ((i % 5) - 2) * 0.08, rotY: i * 1.1 + side });
        if ((i + (side > 0 ? 1 : 0)) % 3 === 0) {
          cattailEntries.push({ x: rx, y: ry + h * 0.84, z: rz, rotY: i * 1.1 + side });
        }
      }
    }

    if (reedEntries.length > 0) {
      const reedGeo = new THREE.ConeGeometry(0.06, 1.0, 4);
      const reedInst = new THREE.InstancedMesh(reedGeo, mats.reedMat, reedEntries.length);
      reedInst.castShadow = false;
      reedInst.receiveShadow = false;
      reedEntries.forEach((r, idx) => {
        dummy.position.set(r.x, r.y + r.h * 0.45, r.z);
        dummy.rotation.set(r.tilt, r.rotY, r.tilt * 0.6);
        dummy.scale.set(1, r.h, 1);
        dummy.updateMatrix();
        reedInst.setMatrixAt(idx, dummy.matrix);
      });
      reedInst.instanceMatrix.needsUpdate = true;
      root.add(reedInst);
    }

    if (cattailEntries.length > 0) {
      const catGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.22, 5);
      const catInst = new THREE.InstancedMesh(catGeo, mats.wood, cattailEntries.length);
      catInst.castShadow = false;
      catInst.receiveShadow = false;
      cattailEntries.forEach((c, idx) => {
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(0, c.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        catInst.setMatrixAt(idx, dummy.matrix);
      });
      catInst.instanceMatrix.needsUpdate = true;
      root.add(catInst);
    }

    // 3 只河面悠游小浮鸭
    const duckStarts = [0.24, 0.58, 0.78];
    duckStarts.forEach((u, idx) => {
      const duck = createDuckModel(mats);
      const pt = canalCurve.getPointAt(u);
      const tan = canalCurve.getTangentAt(u);
      const wy = getCanalWaterY(u);
      duck.position.set(pt.x, wy, pt.z);
      duck.rotation.y = Math.atan2(tan.x, tan.z);
      duck.userData = {
        u,
        speed: 0.011 + idx * 0.0022,
        lateral: (idx - 1) * 0.42,
        baseY: wy,
        phase: idx * 2.1
      };
      root.add(duck);
      canalDucks.push(duck);
    });
  }

  return { root, canalWater, foliageGroup, blossomGroup, snowCapGroup, canalDucks, canalCurve };
}
