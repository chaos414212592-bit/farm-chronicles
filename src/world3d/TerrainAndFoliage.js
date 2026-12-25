import * as THREE from 'three';

// 96m x 72m 大型无缝江淮乡野盆地坐标配置（比初版扩大 3 倍，支持自由拖动与屏幕中心轴心旋转）
export const WORLD_BOUNDS = { minX: -40, maxX: 40, minZ: -29, maxZ: 29 };

// 12 个核心建筑/地块在 96x72 大盆地中的写实空间规划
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

// 蜿蜒贯穿全村的古渠主干路径控制点
export const CANAL_POINTS = [
  new THREE.Vector3(38, 0, -24),
  new THREE.Vector3(26, 0, -14),
  new THREE.Vector3(15, 0, -4),
  new THREE.Vector3(9,  0,  2),
  new THREE.Vector3(2,  0,  8),
  new THREE.Vector3(-8, 0, 17),
  new THREE.Vector3(-18, 0, 26),
  new THREE.Vector3(-28, 0, 35)
];

const canalCurve = new THREE.CatmullRomCurve3(CANAL_POINTS);
const canalSamples = canalCurve.getPoints(90);

function distToCanal(x, z) {
  let minD = 999;
  for (let i = 0; i < canalSamples.length; i++) {
    const p = canalSamples[i];
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < minD) minD = d;
  }
  return minD;
}

// 连续平滑地形高度场（北高南平、东有河谷、四周群山环抱）
export function getTerrainHeight(x, z) {
  let h = 0;

  // 北岭山地平滑抬升（z < -11）
  if (z < -11) {
    const t = Math.min(1, (-11 - z) / 22);
    h += t * t * 7.2;
    // 山脊微起伏
    h += Math.sin(x * 0.14) * Math.cos(z * 0.18) * t * 1.6;
  }

  // 外围柔和丘陵围合（让 96x72 大世界边缘自然过渡）
  const edgeX = Math.max(0, (Math.abs(x) - 31) / 17);
  const edgeZ = Math.max(0, (z - 25) / 11);
  h += edgeX * edgeX * 4.2 + edgeZ * edgeZ * 2.4;

  // 轻微自然地形起伏（村落中心和农田带保持平整）
  const centerFlat = Math.min(1, Math.hypot(x + 4, z - 4) / 24);
  h += (Math.sin(x * 0.11 + 1.2) * Math.cos(z * 0.13) * 0.45) * centerFlat;

  // 东洼苇滩略微下凹
  const dC3 = Math.hypot(x - 22, z + 6);
  if (dC3 < 8) {
    h -= (1 - dC3 / 8) * 0.35;
  }

  // 蜿蜒古渠下切河床
  const dc = distToCanal(x, z);
  if (dc < 3.4) {
    const cut = Math.cos((dc / 3.4) * (Math.PI / 2));
    h -= cut * cut * 1.15;
  }

  return h;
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

// 精建单孔青石拱桥（横跨古渠）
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

  // 两侧石护栏与望柱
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
    }
  }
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

function createPineTree(mats, scale = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 2.6, 6), mats.wood);
  trunk.position.y = 1.3;
  trunk.castShadow = true;
  g.add(trunk);

  // 4 层错落针叶盘
  const layers = [
    [1.65, 1.3, 1.25, mats.foliageDeep],
    [2.45, 1.05, 1.15, mats.foliageMid],
    [3.15, 0.8, 1.05, mats.foliageDeep],
    [3.75, 0.52, 0.85, mats.foliageMid]
  ];
  for (const [y, r, h, m] of layers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), m);
    cone.position.y = y;
    cone.rotation.y = y * 1.7;
    cone.castShadow = true;
    cone.receiveShadow = true;
    g.add(cone);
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

export function buildWorldTerrainAndFoliage(mats, canalOpen) {
  const root = new THREE.Group();
  root.name = 'WorldTerrainRoot';

  // 1. 96x72 高效细分连续高度场盆地地形
  const geo = new THREE.PlaneGeometry(96, 72, 72, 54);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getTerrainHeight(x, z));
  }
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

  // 4. 村落黄土道路网（贴合地形起伏）
  const mainRoad = createRibbonFromCurve([
    new THREE.Vector3(-36, 0, -3),
    new THREE.Vector3(-22, 0, 2),
    new THREE.Vector3(-11, 0, 0),
    new THREE.Vector3(1,   0, -1),
    new THREE.Vector3(11,  0, 4),
    new THREE.Vector3(16,  0, 14),
    new THREE.Vector3(24,  0, 26),
    new THREE.Vector3(34,  0, 34)
  ], 2.5, 0.08, mats.dirtRoad, 65);
  root.add(mainRoad);

  const westFarmRoad = createRibbonFromCurve([
    new THREE.Vector3(-12, 0, 0),
    new THREE.Vector3(-12, 0, 11),
    new THREE.Vector3(-12, 0, 22),
    new THREE.Vector3(-24, 0, 16)
  ], 2.0, 0.08, mats.dirtRoad, 36);
  root.add(westFarmRoad);

  const northPath = createRibbonFromCurve([
    new THREE.Vector3(-4, 0, -1),
    new THREE.Vector3(-3, 0, -10),
    new THREE.Vector3(-2, 0, -16)
  ], 1.8, 0.08, mats.dirtRoad, 24);
  root.add(northPath);

  // 跨渠单孔青石拱桥
  root.add(buildStoneArchBridge(mats, 5.5, 5.2, -0.78));
  root.add(buildStoneArchBridge(mats, 21.5, -10.5, -0.72));

  // 5. 多物种自然林木（老槐树、北岭马尾松林、河岸垂柳、村边竹林）
  const foliageGroup = new THREE.Group();
  foliageGroup.name = 'FoliageGroup';

  // 村口地标老槐树
  for (const [tx, tz, sc] of [[-5.5, -7.5, 1.35], [-16.5, -7.8, 1.15], [-25, -8, 1.2], [11.5, 15.5, 1.1], [-10, 21, 1.15]]) {
    const t = createLocustTree(mats, sc);
    t.position.set(tx, getTerrainHeight(tx, tz) - 0.1, tz);
    foliageGroup.add(t);
  }

  // 古渠两岸垂柳
  for (const [tx, tz, sc] of [[12.8, -1.5, 1.05], [16.5, -8.5, 1.15], [4.2, 9.2, 1.0], [-4.2, 17.5, 1.1], [29, -18, 1.2]]) {
    const t = createWillowTree(mats, sc);
    t.position.set(tx, getTerrainHeight(tx, tz) - 0.1, tz);
    foliageGroup.add(t);
  }

  // 村落边缘竹林
  for (const [tx, tz, sc] of [[24.5, 9.5, 1.15], [-24.5, 3.5, 1.05], [29, -1, 1.1]]) {
    const b = createBambooCluster(mats, sc);
    b.position.set(tx, getTerrainHeight(tx, tz) - 0.05, tz);
    foliageGroup.add(b);
  }

  // 北岭与四周外围成片马尾松林（约 55 棵，营造真实盆地森林感）
  const pineCoords = [
    [-34,-26,1.3],[-28,-24,1.15],[-22,-27,1.4],[-16,-25,1.2],[-10,-28,1.35],
    [6,-27,1.25],[12,-25,1.4],[18,-28,1.2],[24,-24,1.3],[32,-26,1.35],
    [-38,-14,1.25],[-35,-6,1.15],[-38,4,1.3],[-36,16,1.2],[-34,24,1.35],
    [35,-12,1.2],[38,-2,1.35],[36,8,1.2],[34,18,1.3],[38,25,1.25],
    [-20,-22,1.05],[10,-20,1.15],[15,-22,1.1],[-28,-17,1.15],[28,-16,1.1],
    [-32,20,1.1],[-22,27,1.2],[-8,28,1.15],[8,27,1.25],[14,29,1.1]
  ];
  for (const [tx, tz, sc] of pineCoords) {
    const p = createPineTree(mats, sc);
    p.position.set(tx, getTerrainHeight(tx, tz) - 0.15, tz);
    foliageGroup.add(p);
  }

  // 村边晒场稻草垛点缀
  for (const [hx, hz] of [[-23.5, 1.2], [-25.2, 2.4], [21.5, 13.5]]) {
    const hay = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.65, 10), mats.thatch);
    hay.position.set(hx, getTerrainHeight(hx, hz) + 0.8, hz);
    hay.castShadow = true;
    hay.receiveShadow = true;
    foliageGroup.add(hay);
  }

  root.add(foliageGroup);
  return { root, canalWater, foliageGroup };
}
