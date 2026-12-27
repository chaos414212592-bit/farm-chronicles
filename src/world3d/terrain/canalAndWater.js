import * as THREE from 'three';
import {
  CANAL_POINTS_2D,
  distToCanal2D,
  getTerrainHeight
} from '../../data/terrainMath.js';
import { seededRand, freezeStaticInstancedMesh } from './terrainDiorama.js';

// 依据地形两侧驳岸高度计算某渠段处的真实水面高程（严格约束在深化 U 形河槽内）
export function computeCanalSectionMetrics(x, z, nx, nz) {
  const floorY = getTerrainHeight(x, z);
  const leftBankY = getTerrainHeight(x + nx * 4.4, z + nz * 4.4);
  const rightBankY = getTerrainHeight(x - nx * 4.4, z - nz * 4.4);
  const avgBankY = (leftBankY + rightBankY) * 0.5;
  const minBankY = Math.min(leftBankY, rightBankY);
  let waterY = Math.min(minBankY - 0.36, avgBankY - 0.62);
  waterY = Math.max(floorY + 1.18, waterY);
  // 避免精确落于 0.00 触发 Engine3D pt.y 兜底分支
  if (Math.abs(waterY) < 0.025) waterY = waterY >= 0 ? 0.025 : -0.025;
  return { floorY, leftBankY, rightBankY, avgBankY, waterY };
}

// 蜿蜒贯穿 300×228 全流域的 360m 古渠主干 3D 曲线（控制点 Y 直接承载真实水面高程，供浮鸭顺流滑行）
export const CANAL_POINTS = CANAL_POINTS_2D.map(([x, z], idx) => {
  const prev = CANAL_POINTS_2D[Math.max(0, idx - 1)];
  const next = CANAL_POINTS_2D[Math.min(CANAL_POINTS_2D.length - 1, idx + 1)];
  const tx = next[0] - prev[0];
  const tz = next[1] - prev[1];
  const len = Math.hypot(tx, tz) || 1;
  const nx = -tz / len;
  const nz = tx / len;
  const { waterY } = computeCanalSectionMetrics(x, z, nx, nz);
  return new THREE.Vector3(x, waterY, z);
});
export const canalCurve = new THREE.CatmullRomCurve3(CANAL_POINTS);
const CANAL_BRIDGE_TS = [0.24, 0.62, 0.80];

// =====================================================================
// C. 深化 U 形古渠：连续青石护坡驳岸 + 枯水期卵石/裂泥/残洼 vs 通水期碧流
// =====================================================================
function sampleCanalCrossSections(segments = 180) {
  const pts = canalCurve.getPoints(segments);
  const sections = [];
  let accumDist = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    if (i > 0) accumDist += Math.hypot(p.x - prev.x, p.z - prev.z);

    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    const metrics = computeCanalSectionMetrics(p.x, p.z, nx, nz);
    sections.push({
      u: i / segments,
      x: p.x,
      z: p.z,
      tx: tx / len,
      tz: tz / len,
      nx,
      nz,
      dist: accumDist,
      ...metrics
    });
  }
  return sections;
}

// 连续双侧青石阶梯护坡驳岸（单 DrawCall 合并左右岸）
function buildCanalRevetmentBanks(mats, sections) {
  const positions = [];
  const uvs = [];
  const indices = [];

  // 剖面控制点（距河中心横向距离 d -> 高程），自外向内阶梯收坡
  for (const side of [-1, 1]) {
    const startVert = positions.length / 3;
    const profCount = 5;

    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      const bankY = side > 0 ? s.leftBankY : s.rightBankY;
      // 保证顶沿略高于水面至少 0.48m，山坡段也能稳稳锁水
      const copingY = Math.max(bankY + 0.14, s.waterY + 0.48);
      const midStepY = Math.max(s.floorY + 0.85, copingY - 0.88);
      const toeY = s.floorY - 0.28;

      const profile = [
        [4.25, bankY - 0.14, 0.0],   // 外侧埋入草坡锚脚
        [3.85, copingY, 0.22],       // 压顶青石外缘
        [3.18, copingY, 0.42],       // 压顶青石内缘
        [2.52, midStepY, 0.72],      // 中腰护坡阶台
        [1.92, toeY, 1.0]            // 河床底脚深埋
      ];

      const uCoord = s.dist * 0.24;
      for (let k = 0; k < profCount; k++) {
        const [d, y, vCoord] = profile[k];
        positions.push(s.x + s.nx * side * d, y, s.z + s.nz * side * d);
        uvs.push(uCoord, vCoord);
      }
    }

    for (let i = 0; i < sections.length - 1; i++) {
      for (let k = 0; k < profCount - 1; k++) {
        const a = startVert + i * profCount + k;
        const b = a + 1;
        const c = startVert + (i + 1) * profCount + k;
        const d = c + 1;
        if (side > 0) {
          indices.push(a, c, b, b, c, d);
        } else {
          indices.push(a, b, c, b, d, c);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mats.canalStone || mats.stoneWall);
  mesh.name = 'CanalStoneRevetmentBanks';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

// 渠道水面（通水期）或凹槽干裂河床（枯水期）
function buildCanalChannelSurface(mats, sections, canalOpen) {
  const positions = [];
  const uvs = [];
  const indices = [];

  if (canalOpen) {
    // 通水期：波光粼粼的平展流动水面，边缘严丝合缝嵌入左右青石驳岸
    const halfW = 2.88;
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      const lx = s.x + s.nx * halfW;
      const lz = s.z + s.nz * halfW;
      const rx = s.x - s.nx * halfW;
      const rz = s.z - s.nz * halfW;
      positions.push(lx, s.waterY, lz, rx, s.waterY, rz);
      uvs.push(0, s.dist * 0.14, 1, s.dist * 0.14);
      if (i < sections.length - 1) {
        const b = i * 2;
        indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
  } else {
    // 枯水期：微凹干裂泥沙河床（4 点 U 形截面，紧贴深切河底，绝非平坦公路）
    const offsets = [
      [-2.25, 0.36, 0.0],
      [-1.05, 0.08, 0.3],
      [1.05, 0.08, 0.7],
      [2.25, 0.36, 1.0]
    ];
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      const vCoord = s.dist * 0.22;
      for (let k = 0; k < offsets.length; k++) {
        const [lat, dy, uCoord] = offsets[k];
        const px = s.x + s.nx * lat;
        const pz = s.z + s.nz * lat;
        const jitter = Math.sin(s.dist * 0.45 + k * 1.7) * 0.04;
        positions.push(px, s.floorY + dy + jitter, pz);
        uvs.push(uCoord, vCoord);
      }
      if (i < sections.length - 1) {
        for (let k = 0; k < offsets.length - 1; k++) {
          const a = i * 4 + k;
          const b = a + 1;
          const c = (i + 1) * 4 + k;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = canalOpen ? mats.water : (mats.dryRiverbed || mats.dryCanal);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'CanalWaterSurface';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

// 有机浅水洼网格生成器（东洼湿地雨洼 & 枯水渠残存小水洼复用，采用 MeshStandardMaterial 湿地水面材质）
function createOrganicPuddleMesh(mats, cx, cz, rx, rz, yOffset, seed, forceY = null) {
  const rng = seededRand(seed);
  const segs = 16;
  const positions = [];
  const uvs = [];
  const indices = [];

  const baseY = forceY !== null ? forceY : getTerrainHeight(cx, cz) + yOffset;
  positions.push(cx, baseY, cz);
  uvs.push(0.5, 0.5);

  const lobeA = 2 + Math.floor(rng() * 3);
  const lobeB = 3 + Math.floor(rng() * 3);
  const phA = rng() * Math.PI * 2;
  const phB = rng() * Math.PI * 2;
  const rot = rng() * Math.PI;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);

  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const mod = 1 + Math.sin(a * lobeA + phA) * 0.22 + Math.cos(a * lobeB + phB) * 0.14;
    const lx = Math.cos(a) * rx * mod;
    const lz = Math.sin(a) * rz * mod;
    const wx = cx + lx * cosR - lz * sinR;
    const wz = cz + lx * sinR + lz * cosR;
    const wy = forceY !== null ? forceY : Math.max(baseY - 0.04, getTerrainHeight(wx, wz) + yOffset);
    positions.push(wx, wy, wz);
    uvs.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
  }

  for (let i = 1; i <= segs; i++) {
    indices.push(0, i + 1, i);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mats.wetlandPuddle || mats.paddyWater);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

// 精建单孔青石拱桥（横跨加宽青石驳岸古渠 + 桥头成对暖红灯笼）
function buildStoneArchBridge(mats, u) {
  const g = new THREE.Group();
  const pt = canalCurve.getPointAt(u);
  const tan = canalCurve.getTangentAt(u);
  const tLen = Math.hypot(tan.x, tan.z) || 1;
  const nx = -tan.z / tLen;
  const nz = tan.x / tLen;
  const { floorY, leftBankY, rightBankY, waterY } = computeCanalSectionMetrics(pt.x, pt.z, nx, nz);
  const deckBaseY = Math.max(leftBankY, rightBankY, waterY + 0.72) + 0.12;
  const pierDepth = Math.max(2.6, deckBaseY - floorY + 0.7);

  g.position.set(pt.x, deckBaseY, pt.z);
  g.rotation.y = Math.atan2(tan.x, tan.z);

  const stoneMat = mats.canalStone || mats.stoneWall;
  const deckLen = 8.4;

  // 微拱青石桥面（主桥跨 + 两侧缓坡引桥）
  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckLen, 0.44, 3.2), stoneMat);
  deck.position.y = 0.56;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // 拱券石环点缀
  for (const ax of [-1.75, 0, 1.75]) {
    const archBlock = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.28, 3.24), mats.stoneWall);
    const lift = ax === 0 ? 0.28 : 0.08;
    archBlock.position.set(ax, lift, 0);
    archBlock.rotation.z = ax === 0 ? 0 : -Math.sign(ax) * 0.24;
    archBlock.castShadow = false;
    archBlock.receiveShadow = true;
    g.add(archBlock);
  }

  // 两端深埋桥墩与引桥石坡道（直插河床，绝不悬空）
  for (const sx of [-3.55, 3.55]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.35, pierDepth, 3.32), stoneMat);
    pier.position.set(sx, 0.4 - pierDepth * 0.5, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    g.add(pier);

    const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.34, 3.1), mats.stoneWall);
    ramp.position.set(sx + Math.sign(sx) * 1.18, 0.22, 0);
    ramp.rotation.z = -Math.sign(sx) * 0.26;
    ramp.receiveShadow = true;
    g.add(ramp);
  }

  // 两侧青石护栏、望柱与桥头四盏暖红灯笼
  const lanternBodyGeo = new THREE.SphereGeometry(0.18, 8, 6);
  const lanternCapGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.06, 6);
  for (const sz of [-1.46, 1.46]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(deckLen - 0.3, 0.48, 0.24), mats.stoneWall);
    rail.position.set(0, 0.98, sz);
    rail.castShadow = true;
    g.add(rail);
    for (const px of [-3.8, -1.9, 0, 1.9, 3.8]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.78, 0.34), stoneMat);
      post.position.set(px, 1.06, sz);
      post.castShadow = true;
      g.add(post);

      if (Math.abs(px) > 3.2) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.72, 5), mats.wood);
        pole.position.set(px, 1.74, sz);
        pole.castShadow = false;
        g.add(pole);

        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.045), mats.wood);
        arm.position.set(px - Math.sign(px) * 0.14, 2.04, sz);
        arm.castShadow = false;
        g.add(arm);

        const lx = px - Math.sign(px) * 0.26;
        const lantern = new THREE.Mesh(lanternBodyGeo, mats.lanternGlow);
        lantern.position.set(lx, 1.82, sz);
        lantern.scale.set(0.95, 1.28, 0.95);
        lantern.castShadow = false;
        g.add(lantern);

        const topCap = new THREE.Mesh(lanternCapGeo, mats.gold);
        topCap.position.set(lx, 2.04, sz);
        topCap.castShadow = false;
        g.add(topCap);
      }
    }
  }
  return { group: g, x: pt.x, z: pt.z };
}

// 古渠河埠头青石洗衣台阶
function buildCanalWashingSteps(mats, u) {
  const g = new THREE.Group();
  const p = canalCurve.getPointAt(u);
  const tan = canalCurve.getTangentAt(u);
  const len = Math.hypot(tan.x, tan.z) || 1;
  const nx = -tan.z / len;
  const nz = tan.x / len;
  const side = -1;
  const sx = p.x + nx * side * 3.3;
  const sz = p.z + nz * side * 3.3;
  const bankY = getTerrainHeight(p.x + nx * side * 4.3, p.z + nz * side * 4.3);

  g.position.set(sx, bankY + 0.06, sz);
  g.rotation.y = Math.atan2(nx * -side, nz * -side);

  const stoneMat = mats.canalStone || mats.stoneWall;
  for (let i = 0; i < 5; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.24, 0.44), stoneMat);
    step.position.set(0, 0.04 - i * 0.2, i * 0.36);
    step.receiveShadow = true;
    step.castShadow = false;
    g.add(step);
  }
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.16, 10), mats.woodLight);
  basin.position.set(0.42, 0.12, 0.35);
  basin.castShadow = false;
  g.add(basin);

  return { group: g, x: p.x, z: p.z };
}

// 河面低多边形小浮鸭
function createDuckModel(mats) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), mats.duckWhite);
  body.scale.set(1.0, 0.72, 1.45);
  body.position.set(0, 0.08, 0);
  body.castShadow = false;
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), mats.duckWhite);
  head.position.set(0, 0.26, 0.25);
  head.castShadow = false;
  g.add(head);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.15, 5), mats.duckBeak);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.25, 0.4);
  beak.castShadow = false;
  g.add(beak);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.15, 5), mats.duckWhite);
  tail.rotation.x = -0.8;
  tail.position.set(0, 0.16, -0.34);
  tail.castShadow = false;
  g.add(tail);

  return g;
}

// 构建古渠结构（青石驳岸、水面/干河床、3 座青石拱桥、河埠头洗衣台阶）
export function buildCanalStructures(root, mats, canalOpen) {
  const canalSections = sampleCanalCrossSections(180);
  root.add(buildCanalRevetmentBanks(mats, canalSections));

  const canalWater = buildCanalChannelSurface(mats, canalSections, canalOpen);
  root.add(canalWater);

  // 3 座间距舒朗的跨渠青石拱桥（远离 C2 水闸 (9, 3)，均带暖红灯笼）
  const bridgeCoords = [];
  for (const bt of CANAL_BRIDGE_TS) {
    const builtBridge = buildStoneArchBridge(mats, bt);
    root.add(builtBridge.group);
    bridgeCoords.push([builtBridge.x, builtBridge.z]);
  }

  // 河埠头青石洗衣台阶（紧邻起始村落南渠岸，避开水闸与拱桥）
  const washSteps = buildCanalWashingSteps(mats, 0.54);
  root.add(washSteps.group);

  const isNearCanalLandmark = (px, pz) => {
    if (Math.hypot(px - 9, pz - 3) < 5.0) return true; // C2 水闸
    if (Math.hypot(px - washSteps.x, pz - washSteps.z) < 3.6) return true;
    for (let i = 0; i < bridgeCoords.length; i++) {
      if (Math.hypot(px - bridgeCoords[i][0], pz - bridgeCoords[i][1]) < 5.2) return true;
    }
    return false;
  };

  return { canalWater, canalSections, isNearCanalLandmark };
}

// 构建古渠生态细节（枯水期卵石/残洼/枯芦苇 vs 通水期碧流芦苇/香蒲/小浮鸭）
export function buildCanalEcology(root, mats, canalOpen, canalSections, isNearCanalLandmark, isAreaClear, rng, dummy) {
  const canalDucks = [];

  if (!canalOpen) {
    // 枯水期：~165 枚 Instanced 扁圆河床卵石 + 5 处残存小水洼 + 枯芦苇丛
    const cobbleEntries = [];
    for (let i = 0; i < 190; i++) {
      const idx = 3 + Math.floor(rng() * (canalSections.length - 6));
      const s = canalSections[idx];
      if (isNearCanalLandmark(s.x, s.z)) continue;
      const lat = (rng() - 0.5) * 3.1;
      const cx = s.x + s.nx * lat;
      const cz = s.z + s.nz * lat;
      const cy = s.floorY + 0.08 + Math.abs(lat) * 0.06;
      const rad = 0.22 + rng() * 0.34;
      cobbleEntries.push({
        x: cx,
        y: cy,
        z: cz,
        sx: rad * (0.9 + rng() * 0.5),
        sy: rad * (0.34 + rng() * 0.24),
        sz: rad * (0.85 + rng() * 0.45),
        rotY: rng() * Math.PI * 2,
        tilt: (rng() - 0.5) * 0.25,
        shade: 0.72 + rng() * 0.34
      });
      if (cobbleEntries.length >= 165) break;
    }

    if (cobbleEntries.length > 0) {
      const cobbleGeo = new THREE.DodecahedronGeometry(1.0, 0);
      const cobbleInst = new THREE.InstancedMesh(
        cobbleGeo,
        mats.riverCobble || mats.limestone,
        cobbleEntries.length
      );
      cobbleInst.name = 'DryCanalCobblesInstanced';
      cobbleInst.castShadow = false;
      cobbleInst.receiveShadow = false;
      const col = new THREE.Color();
      for (let i = 0; i < cobbleEntries.length; i++) {
        const c = cobbleEntries[i];
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(c.tilt, c.rotY, c.tilt * 0.6);
        dummy.scale.set(c.sx, c.sy, c.sz);
        dummy.updateMatrix();
        cobbleInst.setMatrixAt(i, dummy.matrix);
        col.setRGB(c.shade, c.shade * 0.97, c.shade * 0.92);
        cobbleInst.setColorAt(i, col);
      }
      freezeStaticInstancedMesh(cobbleInst);
      root.add(cobbleInst);
    }

    // 枯水渠底 5 处残存积水小洼
    const dryPuddleUs = [0.16, 0.34, 0.50, 0.69, 0.88];
    for (let i = 0; i < dryPuddleUs.length; i++) {
      const idx = Math.floor(dryPuddleUs[i] * (canalSections.length - 1));
      const s = canalSections[idx];
      if (isNearCanalLandmark(s.x, s.z)) continue;
      const puddle = createOrganicPuddleMesh(
        mats,
        s.x,
        s.z,
        1.45 + (i % 2) * 0.35,
        2.6 + (i % 3) * 0.55,
        0.16,
        910 + i * 17,
        s.floorY + 0.16
      );
      puddle.name = `DryCanalPuddle_${i}`;
      root.add(puddle);
    }

    // 枯水期沿岸枯芦苇（InstancedMesh）
    const dryReeds = [];
    for (let i = 5; i < canalSections.length - 5; i += 2) {
      const s = canalSections[i];
      if (isNearCanalLandmark(s.x, s.z)) continue;
      for (const side of [-1, 1]) {
        if (rng() > 0.52) continue;
        const dist = 2.4 + rng() * 1.1;
        const rx = s.x + s.nx * side * dist;
        const rz = s.z + s.nz * side * dist;
        if (!isAreaClear(rx, rz, -0.8)) continue;
        const ry = getTerrainHeight(rx, rz);
        dryReeds.push({
          x: rx,
          y: ry,
          z: rz,
          h: 0.62 + rng() * 0.52,
          tilt: (rng() - 0.5) * 0.38,
          rotY: rng() * Math.PI * 2
        });
      }
    }
    if (dryReeds.length > 0) {
      const dryReedGeo = new THREE.ConeGeometry(0.055, 1.0, 4);
      const dryReedInst = new THREE.InstancedMesh(dryReedGeo, mats.dryReed || mats.strawHay, dryReeds.length);
      dryReedInst.name = 'DryCanalReedsInstanced';
      dryReedInst.castShadow = false;
      dryReedInst.receiveShadow = false;
      for (let i = 0; i < dryReeds.length; i++) {
        const r = dryReeds[i];
        dummy.position.set(r.x, r.y + r.h * 0.42, r.z);
        dummy.rotation.set(r.tilt, r.rotY, r.tilt * 0.7);
        dummy.scale.set(1, r.h, 1);
        dummy.updateMatrix();
        dryReedInst.setMatrixAt(i, dummy.matrix);
      }
      freezeStaticInstancedMesh(dryReedInst);
      root.add(dryReedInst);
    }
  } else {
    // 通水期：~130 株沿岸翠绿芦苇与香蒲 + 4 只顺流滑行低多边形小浮鸭
    const reedEntries = [];
    const cattailEntries = [];
    for (let i = 4; i < canalSections.length - 4; i += 2) {
      const s = canalSections[i];
      if (isNearCanalLandmark(s.x, s.z)) continue;
      for (const side of [-1, 1]) {
        if (rng() > 0.88) continue;
        const dist = 2.85 + rng() * 0.85;
        const rx = s.x + s.nx * side * dist;
        const rz = s.z + s.nz * side * dist;
        if (!isAreaClear(rx, rz, -0.9)) continue;
        const ry = Math.max(s.waterY - 0.12, getTerrainHeight(rx, rz));
        const h = 0.78 + rng() * 0.58;
        const rotY = rng() * Math.PI * 2;
        reedEntries.push({ x: rx, y: ry, z: rz, h, tilt: (rng() - 0.5) * 0.22, rotY });
        if (reedEntries.length % 3 === 0) {
          cattailEntries.push({ x: rx, y: ry + h * 0.84, z: rz, rotY });
        }
      }
    }

    if (reedEntries.length > 0) {
      const reedGeo = new THREE.ConeGeometry(0.06, 1.0, 4);
      const reedInst = new THREE.InstancedMesh(reedGeo, mats.reedMat, reedEntries.length);
      reedInst.name = 'CanalLushReedsInstanced';
      reedInst.castShadow = false;
      reedInst.receiveShadow = false;
      for (let i = 0; i < reedEntries.length; i++) {
        const r = reedEntries[i];
        dummy.position.set(r.x, r.y + r.h * 0.45, r.z);
        dummy.rotation.set(r.tilt, r.rotY, r.tilt * 0.6);
        dummy.scale.set(1, r.h, 1);
        dummy.updateMatrix();
        reedInst.setMatrixAt(i, dummy.matrix);
      }
      freezeStaticInstancedMesh(reedInst);
      root.add(reedInst);
    }

    if (cattailEntries.length > 0) {
      const catGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.22, 5);
      const catInst = new THREE.InstancedMesh(catGeo, mats.wood, cattailEntries.length);
      catInst.name = 'CanalCattailsInstanced';
      catInst.castShadow = false;
      catInst.receiveShadow = false;
      for (let i = 0; i < cattailEntries.length; i++) {
        const c = cattailEntries[i];
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(0, c.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        catInst.setMatrixAt(i, dummy.matrix);
      }
      freezeStaticInstancedMesh(catInst);
      root.add(catInst);
    }

    // 4 只河面悠游小浮鸭（360m 长渠舒缓航速）
    const duckStarts = [0.20, 0.42, 0.64, 0.84];
    duckStarts.forEach((u, idx) => {
      const duck = createDuckModel(mats);
      const pt = canalCurve.getPointAt(u);
      const tan = canalCurve.getTangentAt(u);
      duck.position.set(pt.x, pt.y, pt.z);
      duck.rotation.y = Math.atan2(tan.x, tan.z);
      duck.userData = {
        u,
        speed: 0.0046 + idx * 0.0009,
        lateral: (idx % 2 === 0 ? -1 : 1) * (0.35 + (idx % 3) * 0.18),
        baseY: pt.y,
        phase: idx * 1.9
      };
      root.add(duck);
      canalDucks.push(duck);
    });
  }

  return canalDucks;
}

// ===================================================================
// D. 东洼湿地水洼苇荡地标 & 北岭青灰山岩露头（建造覆盖时动态清障）
// ===================================================================
export function buildWetlandAndOutcrops(root, mats, halfW, halfD, isAreaClear, rng, dummy) {
  const wetlandPuddleSpecs = [
    [25, -4, 4.4, 3.2],
    [38, 6, 5.2, 3.6],
    [48, -11, 4.8, 3.4],
    [58, 12, 5.6, 3.8],
    [66, -3, 4.6, 3.5],
    [32, 15, 3.8, 2.8]
  ];
  const wetlandReeds = [];
  const wetlandCattails = [];

  for (let i = 0; i < wetlandPuddleSpecs.length; i++) {
    const [px, pz, rx, rz] = wetlandPuddleSpecs[i];
    if (distToCanal2D(px, pz) < 6.0) continue;
    if (!isAreaClear(px, pz, Math.max(rx, rz) * 0.55)) continue;
    const puddle = createOrganicPuddleMesh(mats, px, pz, rx, rz, 0.06, 1300 + i * 31);
    puddle.name = `EastWetlandPuddle_${i}`;
    root.add(puddle);

    // 围绕每个水洼外缘丛生翠绿湿地芦苇/蒲草
    const ringCount = 22;
    for (let k = 0; k < ringCount; k++) {
      const ang = (k / ringCount) * Math.PI * 2 + rng() * 0.35;
      const distMul = 0.92 + rng() * 0.58;
      const wx = px + Math.cos(ang) * rx * distMul;
      const wz = pz + Math.sin(ang) * rz * distMul;
      if (distToCanal2D(wx, wz) < 5.0 || !isAreaClear(wx, wz, -0.4)) continue;
      const wy = getTerrainHeight(wx, wz);
      const h = 0.85 + rng() * 0.72;
      const rotY = rng() * Math.PI * 2;
      wetlandReeds.push({ x: wx, y: wy, z: wz, h, tilt: (rng() - 0.5) * 0.25, rotY });
      if (k % 3 === 0) {
        wetlandCattails.push({ x: wx, y: wy + h * 0.86, z: wz, rotY });
      }
    }
  }

  // 东洼湿地区域其余自然分散苇丛（x ∈ [20, 76], z ∈ [-20, 18]）
  const extraMarshClumps = [
    [22, 8], [30, -14], [43, -2], [53, 3], [62, -14], [72, 8], [46, 16], [74, -10]
  ];
  for (const [cx, cz] of extraMarshClumps) {
    if (distToCanal2D(cx, cz) < 5.5) continue;
    for (let k = 0; k < 10; k++) {
      const a = rng() * Math.PI * 2;
      const r = 0.4 + rng() * 2.6;
      const wx = cx + Math.cos(a) * r;
      const wz = cz + Math.sin(a) * r;
      if (distToCanal2D(wx, wz) < 5.0 || !isAreaClear(wx, wz, -0.4)) continue;
      const wy = getTerrainHeight(wx, wz);
      const h = 0.75 + rng() * 0.65;
      const rotY = rng() * Math.PI * 2;
      wetlandReeds.push({ x: wx, y: wy, z: wz, h, tilt: (rng() - 0.5) * 0.26, rotY });
      if (k % 4 === 0) {
        wetlandCattails.push({ x: wx, y: wy + h * 0.85, z: wz, rotY });
      }
    }
  }

  if (wetlandReeds.length > 0) {
    const wReedGeo = new THREE.ConeGeometry(0.065, 1.0, 4);
    const wReedInst = new THREE.InstancedMesh(wReedGeo, mats.reedMat, wetlandReeds.length);
    wReedInst.name = 'WetlandReedsInstanced';
    wReedInst.castShadow = false;
    wReedInst.receiveShadow = false;
    for (let i = 0; i < wetlandReeds.length; i++) {
      const r = wetlandReeds[i];
      dummy.position.set(r.x, r.y + r.h * 0.46, r.z);
      dummy.rotation.set(r.tilt, r.rotY, r.tilt * 0.5);
      dummy.scale.set(1, r.h, 1);
      dummy.updateMatrix();
      wReedInst.setMatrixAt(i, dummy.matrix);
    }
    freezeStaticInstancedMesh(wReedInst);
    root.add(wReedInst);
  }
  if (wetlandCattails.length > 0) {
    const wCatGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.24, 5);
    const wCatInst = new THREE.InstancedMesh(wCatGeo, mats.wood, wetlandCattails.length);
    wCatInst.name = 'WetlandCattailsInstanced';
    wCatInst.castShadow = false;
    wCatInst.receiveShadow = false;
    for (let i = 0; i < wetlandCattails.length; i++) {
      const c = wetlandCattails[i];
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, c.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      wCatInst.setMatrixAt(i, dummy.matrix);
    }
    freezeStaticInstancedMesh(wCatInst);
    root.add(wCatInst);
  }

  // 北岭青灰山岩露头（~50 块棱角石灰岩沿北岭脊线、坡折线聚落分布，动态避让梯田/建筑）
  const limestoneRocks = [];
  const northOutcropClusters = [
    [-118, -76, 4], [-92, -62, 4], [-68, -82, 5], [-46, -54, 4], [-22, -74, 5],
    [4, -84, 5], [26, -58, 4], [52, -78, 5], [82, -88, 4], [116, -64, 4],
    [-82, -34, 3], [-32, -30, 3], [14, -36, 3], [44, -44, 3], [-126, -38, 3]
  ];
  for (const [cx, cz, count] of northOutcropClusters) {
    for (let k = 0; k < count; k++) {
      const rx = cx + (rng() - 0.5) * 14;
      const rz = cz + (rng() - 0.5) * 11;
      if (Math.abs(rx) > halfW - 6 || rz < -halfD + 6 || rz > -16) continue;
      if (distToCanal2D(rx, rz) < 6.2 || !isAreaClear(rx, rz, 1.1)) continue;
      const sx = 1.15 + rng() * 1.95;
      const sy = 0.72 + rng() * 1.35;
      const sz = 1.0 + rng() * 1.75;
      const ry = getTerrainHeight(rx, rz) + sy * 0.28;
      limestoneRocks.push({
        x: rx,
        y: ry,
        z: rz,
        sx,
        sy,
        sz,
        rx: (rng() - 0.5) * 0.45,
        ry: rng() * Math.PI * 2,
        rz: (rng() - 0.5) * 0.45
      });
    }
  }

  return limestoneRocks;
}
