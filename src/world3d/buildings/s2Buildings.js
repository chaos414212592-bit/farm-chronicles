import * as THREE from 'three';
import { getTerrainHeight } from '../TerrainAndFoliage.js';

// S2 时代（1979–1992 改革新风）专用共享材质（全部为 MeshStandardMaterial，严禁 MeshPhysicalMaterial / transmission）
const S2_MATS = {
  canopyBlue: new THREE.MeshStandardMaterial({ color: 0x2b6294, roughness: 0.84, metalness: 0.02 }),
  canopyWhite: new THREE.MeshStandardMaterial({ color: 0xf1eadc, roughness: 0.86, metalness: 0.02 }),
  redPaper: new THREE.MeshStandardMaterial({ color: 0xc92c22, roughness: 0.68, metalness: 0.04 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xc99a36, roughness: 0.42, metalness: 0.55 }),
  kilnEmber: new THREE.MeshStandardMaterial({
    color: 0xff6e1c,
    emissive: 0xff4500,
    emissiveIntensity: 1.45,
    roughness: 0.45,
    metalness: 0.0
  }),
  kilnInnerGlow: new THREE.MeshStandardMaterial({
    color: 0x5c2216,
    emissive: 0xd93c12,
    emissiveIntensity: 0.72,
    roughness: 0.84,
    metalness: 0.0
  }),
  kilnSoot: new THREE.MeshStandardMaterial({ color: 0x2c2928, roughness: 0.96, metalness: 0.04 }),
  blueBrick: new THREE.MeshStandardMaterial({ color: 0x67727a, roughness: 0.88, metalness: 0.04 }),
  rawClayBrick: new THREE.MeshStandardMaterial({ color: 0xa17c56, roughness: 0.94, metalness: 0.0 }),
  tractorRed: new THREE.MeshStandardMaterial({ color: 0xc82a20, roughness: 0.44, metalness: 0.18 }),
  tractorDark: new THREE.MeshStandardMaterial({ color: 0x26292c, roughness: 0.88, metalness: 0.14 }),
  drumGreen: new THREE.MeshStandardMaterial({ color: 0x2e6854, roughness: 0.48, metalness: 0.34 }),
  drumRust: new THREE.MeshStandardMaterial({ color: 0xb65228, roughness: 0.56, metalness: 0.28 }),
  marketLantern: new THREE.MeshStandardMaterial({
    color: 0xd93829,
    emissive: 0xff5a1f,
    emissiveIntensity: 0.72,
    roughness: 0.48,
    metalness: 0.02
  })
};

const EAVES_LANTERN_GEO = new THREE.SphereGeometry(0.11, 8, 6);
EAVES_LANTERN_GEO.userData.shared = true;

function addShadowMesh(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addNoShadowMesh(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = false;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function createGableRoof(w, h, d, roofMat, gableMat) {
  const g = new THREE.Group();
  const halfW = w / 2;
  const slopeLen = Math.hypot(halfW, h);
  const angle = Math.atan2(h, halfW);

  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(slopeLen + 0.15, 0.14, d + 0.35), roofMat);
    panel.position.set(side * (halfW / 2), h / 2, 0);
    panel.rotation.z = -side * angle;
    panel.castShadow = true;
    panel.receiveShadow = true;
    g.add(panel);
  }

  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, d + 0.42), roofMat);
  ridge.position.set(0, h + 0.04, 0);
  ridge.castShadow = true;
  g.add(ridge);

  const shape = new THREE.Shape();
  shape.moveTo(-halfW, 0);
  shape.lineTo(halfW, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(shape, { depth: d - 0.06, bevelEnabled: false });
  gableGeo.translate(0, 0, -(d - 0.06) / 2);
  const gable = new THREE.Mesh(gableGeo, gableMat);
  gable.castShadow = true;
  gable.receiveShadow = true;
  g.add(gable);

  return g;
}

function sampleFootprintMinRel(worldX, worldZ, rotY, baseY, w, d) {
  if (typeof worldX !== 'number' || typeof worldZ !== 'number' || typeof baseY !== 'number') {
    return 0;
  }
  const cosR = Math.cos(rotY || 0);
  const sinR = Math.sin(rotY || 0);
  const hw = w * 0.5;
  const hd = d * 0.5;
  const pts = [
    [0, 0],
    [-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd],
    [0, -hd], [0, hd], [-hw, 0], [hw, 0]
  ];
  let minRel = 0;
  for (let i = 0; i < pts.length; i++) {
    const lx = pts[i][0];
    const lz = pts[i][1];
    const wx = worldX + lx * cosR + lz * sinR;
    const wz = worldZ - lx * sinR + lz * cosR;
    const rel = getTerrainHeight(wx, wz) - baseY;
    if (rel < minRel) minRel = rel;
  }
  return minRel;
}

// 复用青石深裙边自适应挡土台基规范（坡地/河岸绝不悬空）
function buildDeepStoneFoundation(
  g,
  { w, d, topH, baseY = 0, worldX = 0, worldZ = 0, rotY = 0, topMat, skirtMat, corniceMat = null, steps = null }
) {
  const minTerrainRel = sampleFootprintMinRel(worldX, worldZ, rotY, baseY, w, d);
  const skirtBottom = Math.min(-0.85, minTerrainRel - 0.45);
  const skirtH = Math.max(0.4, topH - skirtBottom);

  addShadowMesh(g, new THREE.BoxGeometry(w, skirtH, d), skirtMat || topMat, 0, (topH + skirtBottom) * 0.5, 0);

  const capMat = corniceMat || topMat || skirtMat;
  addShadowMesh(g, new THREE.BoxGeometry(w + 0.16, 0.12, d + 0.16), capMat, 0, topH - 0.05, 0);

  if (topMat && corniceMat && topMat !== corniceMat) {
    addNoShadowMesh(g, new THREE.BoxGeometry(Math.max(0.4, w - 0.12), 0.04, Math.max(0.4, d - 0.12)), topMat, 0, topH, 0);
  }

  if (steps) {
    const sx = typeof steps.x === 'number' ? steps.x : 0;
    const sz = typeof steps.z === 'number' ? steps.z : d * 0.5 + 0.30;
    const sw = typeof steps.width === 'number' ? steps.width : 1.9;
    const stepMat = steps.mat || corniceMat || skirtMat || topMat;
    const stepBottom = Math.min(skirtBottom, minTerrainRel - 0.45);

    const step1Top = topH * 0.68;
    addShadowMesh(
      g,
      new THREE.BoxGeometry(sw, Math.max(0.25, step1Top - stepBottom), 0.40),
      stepMat,
      sx,
      (step1Top + stepBottom) * 0.5,
      sz - 0.14
    );

    const step2Top = topH * 0.34;
    addShadowMesh(
      g,
      new THREE.BoxGeometry(sw + 0.16, Math.max(0.20, step2Top - stepBottom), 0.40),
      stepMat,
      sx,
      (step2Top + stepBottom) * 0.5,
      sz + 0.22
    );
  }

  return { topH, skirtBottom };
}

function registerChimneyEmitter(animRefs, fp, topH, lx, ly, lz) {
  if (!animRefs || !Array.isArray(animRefs.chimneys)) return;
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp || {};
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  animRefs.chimneys.push({
    x: worldX + lx * cosR + lz * sinR,
    y: baseY + topH + ly,
    z: worldZ - lx * sinR + lz * cosR
  });
}

function registerGlowMesh(animRefs, mesh, pulseGlow) {
  if (!mesh) return mesh;
  mesh.userData.pulseGlow = pulseGlow;
  if (animRefs && typeof animRefs === 'object') {
    if (!Array.isArray(animRefs.glowMeshes)) {
      animRefs.glowMeshes = [];
    }
    animRefs.glowMeshes.push(mesh);
  }
  return mesh;
}

// ============================================================================
// 1. 自由集市摊位（3×3 = 6m×6m）
// 青石深裙边台基 + 双排木架蓝白布棚 + 粮袋 / 竹筐 / 红纸招牌 / 秤杆点缀
// ============================================================================
export function buildMarketStallMesh(mats, animRefs = null, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.34;
  const sitePhase = ((worldX || 0) * 0.37 + (worldZ || 0) * 0.53) % (Math.PI * 2);

  const stoneMat = mats.stoneWall;
  const paveMat = mats.stoneRoad || mats.dirtRoad || stoneMat;
  const woodMat = mats.wood;
  const woodLightMat = mats.woodLight || woodMat;
  const burlapMat = mats.burlap || mats.adobe || woodLightMat;
  const strawMat = mats.strawHay || woodLightMat;
  const goldMat = mats.gold || S2_MATS.brass;
  const produceGreenMat = mats.foliageMid || mats.cropRice || S2_MATS.drumGreen;
  const lanternMat = mats.lanternGlow || mats.windowWarm || S2_MATS.marketLantern;

  buildDeepStoneFoundation(g, {
    w: 5.65,
    d: 5.65,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    topMat: paveMat,
    skirtMat: stoneMat,
    corniceMat: stoneMat,
    steps: { x: 0, z: 5.65 / 2 + 0.30, width: 2.05 }
  });

  const upper = new THREE.Group();
  upper.position.y = topH;
  g.add(upper);

  // 入口集市简易双柱木牌坊 + 红纸招牌横匾 + 双暖灯笼
  for (const px of [-1.25, 1.25]) {
    addShadowMesh(upper, new THREE.BoxGeometry(0.14, 2.35, 0.14), woodMat, px, 1.18, 2.15);
  }
  addShadowMesh(upper, new THREE.BoxGeometry(2.96, 0.14, 0.18), woodMat, 0, 2.32, 2.15);
  addNoShadowMesh(upper, new THREE.BoxGeometry(2.18, 0.42, 0.08), S2_MATS.redPaper, 0, 2.04, 2.17);
  addNoShadowMesh(upper, new THREE.BoxGeometry(1.92, 0.05, 0.09), goldMat, 0, 2.20, 2.18);
  addNoShadowMesh(upper, new THREE.BoxGeometry(1.92, 0.05, 0.09), goldMat, 0, 1.88, 2.18);
  for (const lx of [-1.18, 1.18]) {
    const lantern = addNoShadowMesh(upper, new THREE.SphereGeometry(0.13, 8, 6), lanternMat, lx, 1.98, 2.30);
    lantern.scale.set(0.92, 1.25, 0.92);
  }

  // 双排对称木架蓝白条纹布棚（左 x = -1.68，右 x = +1.68，中间留热闹通道）
  const buildStallRow = (side) => {
    const row = new THREE.Group();
    const cx = side * 1.66;
    const innerX = cx - side * 0.72;
    const outerX = cx + side * 0.72;

    // 4 根木立柱 + 纵向顶梁 + 横向椽杆
    for (const pz of [-1.95, -0.30, 1.35]) {
      addShadowMesh(row, new THREE.BoxGeometry(0.11, 2.05, 0.11), woodMat, outerX, 1.02, pz);
      addShadowMesh(row, new THREE.BoxGeometry(0.11, 1.78, 0.11), woodMat, innerX, 0.89, pz);
    }
    addShadowMesh(row, new THREE.BoxGeometry(0.10, 0.10, 3.55), woodMat, outerX, 2.04, -0.30);
    addShadowMesh(row, new THREE.BoxGeometry(0.10, 0.10, 3.55), woodMat, innerX, 1.78, -0.30);

    // 蓝白交替条纹斜坡布棚（7 瓣拼接，极具 80 年代乡集辨识度）
    const stripeCount = 7;
    const totalLen = 3.64;
    const stripeLen = totalLen / stripeCount;
    const tiltZ = side * 0.18;
    for (let i = 0; i < stripeCount; i++) {
      const sz = -0.30 - totalLen * 0.5 + (i + 0.5) * stripeLen;
      const mat = i % 2 === 0 ? S2_MATS.canopyBlue : S2_MATS.canopyWhite;
      addShadowMesh(row, new THREE.BoxGeometry(1.76, 0.06, stripeLen - 0.01), mat, cx, 1.95, sz, 0, 0, tiltZ);
      // 朝向中轴通道的布帘下摆
      addNoShadowMesh(
        row,
        new THREE.BoxGeometry(0.04, 0.22, stripeLen - 0.01),
        mat,
        innerX - side * 0.11,
        1.70,
        sz
      );
    }

    // 木架檐角补挂轻巧红灯笼（复用标准材质 emissive + 零分配呼吸微动，零 PointLight / 零 transmission）
    const eavesLantern = addNoShadowMesh(
      row,
      EAVES_LANTERN_GEO,
      lanternMat,
      innerX - side * 0.12,
      1.48,
      1.42
    );
    eavesLantern.scale.set(0.94, 1.26, 0.94);
    eavesLantern.userData.isEavesLantern = true;
    registerGlowMesh(animRefs, eavesLantern, {
      base: 0.72,
      amp: 0.22,
      speed: 2.2,
      phase: sitePhase + (side > 0 ? 0.85 : 0)
    });

    // 摊位木货台
    addShadowMesh(row, new THREE.BoxGeometry(1.18, 0.10, 3.25), woodLightMat, cx, 0.68, -0.30);
    for (const lz of [-1.72, -0.30, 1.12]) {
      addNoShadowMesh(row, new THREE.BoxGeometry(0.98, 0.64, 0.10), woodMat, cx, 0.32, lz);
    }

    // 摊位前侧小红纸价目招牌
    addNoShadowMesh(row, new THREE.BoxGeometry(0.06, 0.42, 0.72), S2_MATS.redPaper, innerX - side * 0.06, 1.44, 0.96);
    addNoShadowMesh(row, new THREE.BoxGeometry(0.07, 0.06, 0.56), goldMat, innerX - side * 0.065, 1.50, 0.96);

    upper.add(row);
  };

  buildStallRow(-1);
  buildStallRow(1);

  // 辅助：鼓胀麻布粮袋
  const addGrainSack = (x, y, z, ry = 0, scale = 1) => {
    const sack = addShadowMesh(upper, new THREE.CylinderGeometry(0.22 * scale, 0.28 * scale, 0.52 * scale, 10), burlapMat, x, y + 0.26 * scale, z, 0, ry, 0);
    sack.scale.set(1.06, 1.0, 0.84);
    addNoShadowMesh(upper, new THREE.CylinderGeometry(0.11 * scale, 0.17 * scale, 0.12 * scale, 8), burlapMat, x, y + 0.55 * scale, z);
    addNoShadowMesh(upper, new THREE.TorusGeometry(0.11 * scale, 0.018 * scale, 6, 10), S2_MATS.redPaper, x, y + 0.50 * scale, z, Math.PI / 2, 0, 0);
  };

  // 辅助：江淮圆口竹筐 + 筐内农产（金黄稻谷或青绿时蔬）
  const addBambooBasket = (x, y, z, contentType = 'grain') => {
    addShadowMesh(upper, new THREE.CylinderGeometry(0.30, 0.22, 0.36, 10), strawMat, x, y + 0.18, z);
    addNoShadowMesh(upper, new THREE.TorusGeometry(0.29, 0.028, 6, 12), woodLightMat, x, y + 0.35, z, Math.PI / 2, 0, 0);
    if (contentType === 'grain') {
      const mound = addNoShadowMesh(upper, new THREE.SphereGeometry(0.24, 8, 6), goldMat, x, y + 0.32, z);
      mound.scale.set(1.0, 0.48, 1.0);
    } else {
      for (const [ox, oz] of [[-0.08, -0.05], [0.09, -0.04], [0.0, 0.08]]) {
        addNoShadowMesh(upper, new THREE.DodecahedronGeometry(0.11, 0), produceGreenMat, x + ox, y + 0.36, z + oz);
      }
    }
  };

  // 辅助：传统木杆秤（秤杆 + 黄铜秤砣 + 秤盘）
  const addSteelyardScale = (x, y, z, ry = 0) => {
    const sc = new THREE.Group();
    sc.position.set(x, y, z);
    sc.rotation.y = ry;
    // 秤杆
    addNoShadowMesh(sc, new THREE.CylinderGeometry(0.018, 0.024, 0.92, 6), woodMat, 0, 0.16, 0, 0, 0, Math.PI / 2);
    // 提钮支架
    addNoShadowMesh(sc, new THREE.CylinderGeometry(0.012, 0.012, 0.18, 6), S2_MATS.tractorDark, -0.22, 0.22, 0);
    // 秤盘
    addNoShadowMesh(sc, new THREE.CylinderGeometry(0.14, 0.10, 0.04, 10), S2_MATS.brass, -0.34, 0.05, 0);
    addNoShadowMesh(sc, new THREE.CylinderGeometry(0.008, 0.008, 0.12, 6), S2_MATS.tractorDark, -0.34, 0.11, 0);
    // 秤砣
    addNoShadowMesh(sc, new THREE.CylinderGeometry(0.042, 0.05, 0.09, 8), S2_MATS.tractorDark, 0.24, 0.06, 0);
    addNoShadowMesh(sc, new THREE.CylinderGeometry(0.007, 0.007, 0.10, 6), S2_MATS.tractorDark, 0.24, 0.12, 0);
    upper.add(sc);
  };

  // 左排摊位陈列：竹筐、蔬菜、粮袋与台面杆秤
  addBambooBasket(-1.66, 0.73, -1.35, 'grain');
  addBambooBasket(-1.66, 0.73, -0.58, 'veg');
  addBambooBasket(-1.66, 0.73, 0.18, 'grain');
  addSteelyardScale(-1.54, 0.74, 0.88, Math.PI / 2 - 0.18);
  addGrainSack(-1.02, 0.0, -1.48, 0.2, 1.0);
  addGrainSack(-0.96, 0.0, -0.82, -0.3, 0.94);

  // 右排摊位陈列：粮袋、竹筐、油坛与杆秤
  addBambooBasket(1.66, 0.73, -1.28, 'veg');
  addBambooBasket(1.66, 0.73, -0.45, 'grain');
  addGrainSack(1.64, 0.73, 0.36, 0.15, 0.82);
  addSteelyardScale(1.52, 0.74, 0.98, Math.PI / 2 + 0.22);
  addGrainSack(0.98, 0.0, -1.25, -0.25, 1.02);
  addBambooBasket(1.02, 0.0, 1.15, 'grain');

  // 后方木护栏与备用粮袋垛
  addShadowMesh(upper, new THREE.BoxGeometry(2.1, 0.10, 0.10), woodMat, 0, 0.68, -2.35);
  addShadowMesh(upper, new THREE.BoxGeometry(2.1, 0.10, 0.10), woodMat, 0, 0.36, -2.35);
  for (const rx of [-0.95, 0, 0.95]) {
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.11, 0.82, 0.11), woodMat, rx, 0.41, -2.35);
  }
  addGrainSack(-0.32, 0.0, -2.02, 0.1, 0.95);
  addGrainSack(0.28, 0.0, -2.05, -0.2, 0.92);

  return g;
}

// ============================================================================
// 2. 社办砖瓦窑（4×3 = 8m×6m）
// 青石深裙边台基 + 厚重红砖拱顶马蹄窑 + 高耸红砖烟囱 + 青砖垛 + 炭火自发光窑口（无 PointLight）
// ============================================================================
export function buildBrickKilnMesh(mats, animRefs = null, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.38;

  const stoneMat = mats.stoneWall;
  const yardMat = mats.dirtRoad || mats.stoneRoad || stoneMat;
  const redBrickMat = mats.redBrick;
  const greyTileMat = mats.greyTile || mats.redTile;
  const woodMat = mats.wood;
  const woodLightMat = mats.woodLight || woodMat;
  const metalMat = mats.darkMetal || S2_MATS.tractorDark;

  buildDeepStoneFoundation(g, {
    w: 7.55,
    d: 5.55,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    topMat: yardMat,
    skirtMat: stoneMat,
    corniceMat: stoneMat,
    steps: { x: 0.55, z: 5.55 / 2 + 0.30, width: 2.0 }
  });

  const upper = new THREE.Group();
  upper.position.y = topH;
  g.add(upper);

  // 1. 厚重红砖拱顶马蹄窑主体（坐落于左后 x = -1.35, z = -0.62）
  const kx = -1.35;
  const kz = -0.62;
  // 窑基石砌护裙
  addShadowMesh(upper, new THREE.CylinderGeometry(2.04, 2.22, 0.48, 12), stoneMat, kx, 0.24, kz);
  // 马蹄窑红砖窑身（上收圆鼓形）
  addShadowMesh(upper, new THREE.CylinderGeometry(1.78, 2.04, 1.52, 12), redBrickMat, kx, 1.24, kz);
  // 两侧红砖加固扶壁
  for (const bx of [-1.96, 1.96]) {
    addShadowMesh(upper, new THREE.BoxGeometry(0.46, 1.46, 0.72), redBrickMat, kx + bx, 0.73, kz + 0.10);
  }
  // 红砖圆拱穹顶（半球微压扁，凸显传统马蹄窑轮廓）
  const dome = addShadowMesh(
    upper,
    new THREE.SphereGeometry(1.80, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
    redBrickMat,
    kx,
    1.94,
    kz
  );
  dome.scale.set(1.0, 0.72, 1.0);
  // 窑顶青石封口圈与闷火瓦盖
  addShadowMesh(upper, new THREE.TorusGeometry(0.56, 0.10, 8, 14), stoneMat, kx, 3.16, kz, Math.PI / 2, 0, 0);
  addShadowMesh(upper, new THREE.CylinderGeometry(0.46, 0.52, 0.20, 10), S2_MATS.kilnSoot, kx, 3.22, kz);

  // 2. 正面红砖拱券窑门 + 温暖炭火光感（严格使用 MeshStandardMaterial emissive，不用 PointLight）
  const mouthZ = kz + 1.88;
  // 左右厚砖门垛与门额
  addShadowMesh(upper, new THREE.BoxGeometry(0.44, 1.24, 0.86), redBrickMat, kx - 0.66, 0.62, mouthZ);
  addShadowMesh(upper, new THREE.BoxGeometry(0.44, 1.24, 0.86), redBrickMat, kx + 0.66, 0.62, mouthZ);
  addShadowMesh(upper, new THREE.BoxGeometry(1.82, 0.36, 0.92), redBrickMat, kx, 1.38, mouthZ);
  // 半圆红砖拱券
  addShadowMesh(
    upper,
    new THREE.TorusGeometry(0.56, 0.16, 8, 12, Math.PI),
    redBrickMat,
    kx,
    0.98,
    mouthZ + 0.38
  );
  // 窑膛深处暗影背板与赤红窑内暖光壁
  const sitePhase = ((worldX || 0) * 0.37 + (worldZ || 0) * 0.53) % (Math.PI * 2);
  addNoShadowMesh(upper, new THREE.BoxGeometry(0.92, 1.02, 0.14), S2_MATS.kilnSoot, kx, 0.52, mouthZ - 0.12);
  const innerGlow = addNoShadowMesh(upper, new THREE.BoxGeometry(0.84, 0.86, 0.12), S2_MATS.kilnInnerGlow, kx, 0.52, mouthZ + 0.04);
  registerGlowMesh(animRefs, innerGlow, {
    base: 0.72,
    amp: 0.24,
    speed: 2.5,
    phase: sitePhase + 0.75
  });
  // 窑口炽热炭火堆（多块高低错落的自发光红炭；复用同一材质，由主炭块驱动零分配呼吸脉动）
  const emberSpecs = [
    [0, 0.18, 0.24, 0.22],
    [-0.24, 0.14, 0.28, 0.17],
    [0.24, 0.15, 0.26, 0.18],
    [0.06, 0.26, 0.16, 0.16],
    [-0.14, 0.24, 0.14, 0.15]
  ];
  for (let i = 0; i < emberSpecs.length; i++) {
    const [ex, ey, ez, r] = emberSpecs[i];
    const coal = addNoShadowMesh(upper, new THREE.DodecahedronGeometry(r, 0), S2_MATS.kilnEmber, kx + ex, ey, mouthZ + ez);
    coal.scale.set(1.15, 0.72, 1.05);
    if (i === 0) {
      registerGlowMesh(animRefs, coal, {
        base: 0.85,
        amp: 0.35,
        speed: 3.2,
        phase: sitePhase
      });
    }
  }
  // 窑口前青石耐火炭灰坪 + 斜放长柄铁火钩
  addNoShadowMesh(upper, new THREE.BoxGeometry(1.96, 0.06, 1.05), stoneMat, kx, 0.03, mouthZ + 0.78);
  addNoShadowMesh(upper, new THREE.CylinderGeometry(0.025, 0.025, 1.75, 6), metalMat, kx + 0.82, 0.10, mouthZ + 0.72, Math.PI / 2, 0.28, 0);

  // 3. 高耸红砖大烟囱（窑尾连通烟道，注册炊烟粒子发射点）
  const cx = -3.02;
  const cz = -1.78;
  // 水平烟道连廊
  addShadowMesh(upper, new THREE.BoxGeometry(1.15, 0.96, 0.92), redBrickMat, -2.42, 0.48, -1.36, 0, 0.45, 0);
  // 烟囱底座 + 收分主筒 + 铁箍 + 青石顶冠
  addShadowMesh(upper, new THREE.BoxGeometry(1.06, 1.15, 1.06), redBrickMat, cx, 0.58, cz);
  addShadowMesh(upper, new THREE.CylinderGeometry(0.32, 0.48, 3.45, 10), redBrickMat, cx, 2.82, cz);
  addNoShadowMesh(upper, new THREE.TorusGeometry(0.42, 0.03, 6, 12), metalMat, cx, 2.35, cz, Math.PI / 2, 0, 0);
  addNoShadowMesh(upper, new THREE.TorusGeometry(0.36, 0.03, 6, 12), metalMat, cx, 3.55, cz, Math.PI / 2, 0, 0);
  addShadowMesh(upper, new THREE.CylinderGeometry(0.42, 0.36, 0.18, 10), stoneMat, cx, 4.56, cz);
  registerChimneyEmitter(animRefs, fp, topH, cx, 4.72, cz);

  // 4. 右后方简易木架晾坯棚（防雨晾晒土坯）
  for (const [px, pz] of [[1.15, -2.25], [3.25, -2.25], [1.15, -0.55], [3.25, -0.55]]) {
    addShadowMesh(upper, new THREE.BoxGeometry(0.13, 1.76, 0.13), woodMat, px, 0.88, pz);
  }
  addShadowMesh(upper, new THREE.BoxGeometry(2.55, 0.12, 2.15), greyTileMat, 2.20, 1.82, -1.40, 0.14, 0, 0);
  // 棚下木架上整齐排列未烧土坯砖
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      addShadowMesh(
        upper,
        new THREE.BoxGeometry(0.46, 0.38, 0.56),
        S2_MATS.rawClayBrick,
        1.56 + col * 0.64,
        0.22 + row * 0.40,
        -1.45
      );
    }
  }

  // 5. 前院码放整齐的青砖垛（多层级叠砌，体现砖瓦窑产出）+ 红砖小垛 + 运砖木推车
  const addBrickStack = (sx, sz, layers, mat) => {
    for (let l = 0; l < layers; l++) {
      const shrink = l === layers - 1 ? 0.16 : 0;
      addShadowMesh(
        upper,
        new THREE.BoxGeometry(1.16 - shrink, 0.24, 0.78 - shrink * 0.5),
        mat,
        sx,
        0.12 + l * 0.245,
        sz
      );
    }
  };
  addBrickStack(1.52, 0.86, 4, S2_MATS.blueBrick);
  addBrickStack(2.86, 0.86, 3, S2_MATS.blueBrick);
  addBrickStack(2.68, 1.94, 2, S2_MATS.blueBrick);
  addBrickStack(1.38, 1.96, 3, redBrickMat);

  // 院中木独轮运砖小推车
  const cart = new THREE.Group();
  cart.position.set(0.32, 0, 1.82);
  cart.rotation.y = -0.35;
  addShadowMesh(cart, new THREE.BoxGeometry(0.86, 0.12, 0.54), woodLightMat, 0, 0.38, 0);
  addShadowMesh(cart, new THREE.BoxGeometry(0.56, 0.28, 0.42), S2_MATS.blueBrick, -0.05, 0.58, 0);
  addShadowMesh(cart, new THREE.CylinderGeometry(0.24, 0.24, 0.09, 12), woodMat, -0.46, 0.24, 0, Math.PI / 2, 0, 0);
  for (const hz of [-0.22, 0.22]) {
    addNoShadowMesh(cart, new THREE.BoxGeometry(0.58, 0.06, 0.06), woodMat, 0.52, 0.42, hz);
    addNoShadowMesh(cart, new THREE.BoxGeometry(0.06, 0.36, 0.06), woodMat, 0.32, 0.18, hz);
  }
  upper.add(cart);

  return g;
}

// ============================================================================
// 3. 拖拉机农机站（4×4 = 8m×8m）
// 青石深裙边台基 + 青砖大木门农机棚 + 院坪微缩「东方红」红色履带/轮式拖拉机 + 备件油桶
// ============================================================================
export function buildTractorStationMesh(mats, animRefs = null, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.38;

  const stoneMat = mats.stoneWall;
  const yardMat = mats.stoneRoad || mats.dirtRoad || stoneMat;
  const greyBrickMat = mats.greyBrick || stoneMat;
  const redBrickMat = mats.redBrick;
  const redTileMat = mats.redTile || mats.greyTile;
  const woodMat = mats.wood;
  const woodLightMat = mats.woodLight || woodMat;
  const metalMat = mats.darkMetal || S2_MATS.tractorDark;
  const steelMat = mats.steel || metalMat;
  const glassMat = mats.glass;
  const warmMat = mats.windowWarm || S2_MATS.kilnEmber;
  const goldMat = mats.gold || S2_MATS.brass;

  buildDeepStoneFoundation(g, {
    w: 7.55,
    d: 7.55,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    topMat: yardMat,
    skirtMat: stoneMat,
    corniceMat: stoneMat,
    steps: { x: 0.2, z: 7.55 / 2 + 0.30, width: 2.75 }
  });

  const upper = new THREE.Group();
  upper.position.y = topH;
  g.add(upper);

  // 1. 青砖大木门农机棚（坐落于后半部 z = -1.68，宽 6.4m × 深 3.3m）
  const sx = 0;
  const sz = -1.68;
  // 红砖勒脚 + 青砖后墙与两侧墙 + 正面左右墙垛（中留 2.7m 宽车库大门洞）
  addShadowMesh(upper, new THREE.BoxGeometry(6.36, 0.44, 3.26), redBrickMat, sx, 0.22, sz);
  // 后墙
  addShadowMesh(upper, new THREE.BoxGeometry(6.32, 2.24, 0.26), greyBrickMat, sx, 1.52, sz - 1.48);
  // 左右山墙
  addShadowMesh(upper, new THREE.BoxGeometry(0.28, 2.24, 3.22), greyBrickMat, sx - 3.02, 1.52, sz);
  addShadowMesh(upper, new THREE.BoxGeometry(0.28, 2.24, 3.22), greyBrickMat, sx + 3.02, 1.52, sz);
  // 正面左右墙垛与门楣
  addShadowMesh(upper, new THREE.BoxGeometry(1.86, 2.24, 0.26), greyBrickMat, sx - 2.23, 1.52, sz + 1.48);
  addShadowMesh(upper, new THREE.BoxGeometry(1.86, 2.24, 0.26), greyBrickMat, sx + 2.23, 1.52, sz + 1.48);
  addShadowMesh(upper, new THREE.BoxGeometry(2.76, 0.64, 0.28), greyBrickMat, sx, 2.32, sz + 1.48);

  // 棚内幽深背景、检修工作台与暖黄工作灯
  addNoShadowMesh(upper, new THREE.BoxGeometry(2.68, 2.02, 0.10), S2_MATS.kilnSoot, sx, 1.02, sz - 1.24);
  addShadowMesh(upper, new THREE.BoxGeometry(2.15, 0.12, 0.68), woodLightMat, sx, 0.72, sz - 0.88);
  addNoShadowMesh(upper, new THREE.BoxGeometry(0.10, 0.70, 0.56), woodMat, sx - 0.92, 0.35, sz - 0.88);
  addNoShadowMesh(upper, new THREE.BoxGeometry(0.10, 0.70, 0.56), woodMat, sx + 0.92, 0.35, sz - 0.88);
  addNoShadowMesh(upper, new THREE.SphereGeometry(0.16, 8, 6), warmMat, sx, 1.98, sz + 0.20);

  // 双坡大瓦顶 + 门楣大红农机站标语牌匾 + 屋脊五角红星饰
  const roof = createGableRoof(3.56, 1.28, 6.62, redTileMat, greyBrickMat);
  roof.rotation.y = Math.PI / 2;
  roof.position.set(sx, 2.62, sz);
  upper.add(roof);
  addNoShadowMesh(upper, new THREE.BoxGeometry(2.85, 0.36, 0.08), S2_MATS.redPaper, sx, 2.34, sz + 1.64);
  addNoShadowMesh(upper, new THREE.BoxGeometry(2.58, 0.06, 0.09), goldMat, sx, 2.34, sz + 1.66);
  // 门前两侧工业钢窗
  for (const wx of [-2.22, 2.22]) {
    addNoShadowMesh(upper, new THREE.BoxGeometry(1.02, 0.76, 0.10), woodMat, wx, 1.54, sz + 1.58);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.86, 0.60, 0.11), glassMat || warmMat, wx, 1.54, sz + 1.60);
  }

  // 对开宽阔大木车库门（左右两扇微向外敞开，配铁合页与横木撑）
  for (const side of [-1, 1]) {
    const doorPivot = new THREE.Group();
    doorPivot.position.set(side * 1.32, 0, sz + 1.58);
    doorPivot.rotation.y = -side * 0.44;
    const leafX = -side * 0.64;
    addShadowMesh(doorPivot, new THREE.BoxGeometry(1.26, 1.98, 0.10), woodMat, leafX, 0.99, 0);
    addNoShadowMesh(doorPivot, new THREE.BoxGeometry(1.16, 0.10, 0.13), woodLightMat, leafX, 1.62, 0);
    addNoShadowMesh(doorPivot, new THREE.BoxGeometry(1.16, 0.10, 0.13), woodLightMat, leafX, 0.42, 0);
    addNoShadowMesh(doorPivot, new THREE.BoxGeometry(0.32, 0.08, 0.14), metalMat, -side * 0.22, 1.62, 0);
    addNoShadowMesh(doorPivot, new THREE.BoxGeometry(0.32, 0.08, 0.14), metalMat, -side * 0.22, 0.42, 0);
    upper.add(doorPivot);
  }

  // 2. 院坪精致微缩「东方红」红色履带/轮式拖拉机（停于宽敞前坪左侧，蓄势待发）
  const tractor = new THREE.Group();
  tractor.position.set(-0.92, 0, 1.68);
  tractor.rotation.y = 0.34;

  // 底盘大梁
  addShadowMesh(tractor, new THREE.BoxGeometry(2.15, 0.26, 0.88), S2_MATS.tractorDark, 0, 0.56, 0);
  // 经典方正「东方红」红色发动机罩
  addShadowMesh(tractor, new THREE.BoxGeometry(1.38, 0.78, 0.86), S2_MATS.tractorRed, -0.44, 1.04, 0);
  // 车头金属散热格栅 + 金色铭牌腰线 + 双暖光大灯
  addNoShadowMesh(tractor, new THREE.BoxGeometry(0.08, 0.64, 0.72), steelMat, -1.14, 1.04, 0);
  addNoShadowMesh(tractor, new THREE.BoxGeometry(1.22, 0.07, 0.89), goldMat, -0.44, 1.08, 0);
  for (const lz of [-0.32, 0.32]) {
    addNoShadowMesh(tractor, new THREE.CylinderGeometry(0.09, 0.09, 0.12, 10), metalMat, -1.12, 1.12, lz, 0, 0, Math.PI / 2);
    addNoShadowMesh(tractor, new THREE.CylinderGeometry(0.07, 0.07, 0.04, 10), warmMat, -1.18, 1.12, lz, 0, 0, Math.PI / 2);
  }
  // 竖直排气管与空气滤清器
  addShadowMesh(tractor, new THREE.CylinderGeometry(0.055, 0.065, 0.82, 8), metalMat, -0.82, 1.76, -0.22);
  addNoShadowMesh(tractor, new THREE.CylinderGeometry(0.09, 0.055, 0.08, 8), metalMat, -0.82, 2.18, -0.22);
  addShadowMesh(tractor, new THREE.CylinderGeometry(0.11, 0.11, 0.38, 8), S2_MATS.tractorDark, -0.58, 1.56, 0.24);

  // 红色驾驶室（顶棚 + 4 柱 + 前挡风玻璃 + 座椅与方向盘）
  addShadowMesh(tractor, new THREE.BoxGeometry(0.92, 0.52, 1.04), S2_MATS.tractorRed, 0.62, 0.96, 0);
  addShadowMesh(tractor, new THREE.BoxGeometry(0.98, 0.10, 1.08), S2_MATS.tractorRed, 0.62, 1.88, 0);
  for (const [cx, cz] of [[0.22, -0.46], [0.22, 0.46], [1.02, -0.46], [1.02, 0.46]]) {
    addNoShadowMesh(tractor, new THREE.BoxGeometry(0.07, 0.68, 0.07), S2_MATS.tractorRed, cx, 1.52, cz);
  }
  addNoShadowMesh(tractor, new THREE.BoxGeometry(0.05, 0.54, 0.82), glassMat || warmMat, 0.22, 1.52, 0);
  addNoShadowMesh(tractor, new THREE.TorusGeometry(0.15, 0.024, 6, 12), S2_MATS.tractorDark, 0.44, 1.32, 0, 0.45, Math.PI / 2, 0);

  // 左右履带/驱动轮行走机构（履带盒 + 大后驱动轮 + 前引导轮 + 3 组红毂负重轮）
  for (const szSide of [-0.62, 0.62]) {
    // 履带外廓与底履带板
    addShadowMesh(tractor, new THREE.BoxGeometry(1.72, 0.12, 0.34), S2_MATS.tractorDark, -0.04, 0.08, szSide);
    addShadowMesh(tractor, new THREE.BoxGeometry(1.66, 0.10, 0.34), S2_MATS.tractorDark, -0.04, 0.66, szSide);
    addShadowMesh(tractor, new THREE.BoxGeometry(1.42, 0.22, 0.24), S2_MATS.tractorDark, -0.04, 0.38, szSide);
    // 后大驱动轮 & 前引导轮
    addShadowMesh(tractor, new THREE.CylinderGeometry(0.36, 0.36, 0.36, 12), S2_MATS.tractorDark, 0.72, 0.38, szSide, Math.PI / 2, 0, 0);
    addNoShadowMesh(tractor, new THREE.CylinderGeometry(0.20, 0.20, 0.38, 10), S2_MATS.tractorRed, 0.72, 0.38, szSide, Math.PI / 2, 0, 0);
    addShadowMesh(tractor, new THREE.CylinderGeometry(0.30, 0.30, 0.34, 12), S2_MATS.tractorDark, -0.78, 0.34, szSide, Math.PI / 2, 0, 0);
    addNoShadowMesh(tractor, new THREE.CylinderGeometry(0.16, 0.16, 0.36, 10), S2_MATS.tractorRed, -0.78, 0.34, szSide, Math.PI / 2, 0, 0);
    // 中间 3 组红毂负重小轮
    for (const rx of [-0.34, 0.0, 0.34]) {
      addNoShadowMesh(tractor, new THREE.CylinderGeometry(0.14, 0.14, 0.36, 8), S2_MATS.tractorRed, rx, 0.20, szSide, Math.PI / 2, 0, 0);
    }
  }
  // 车尾三点悬挂铁犁架
  addShadowMesh(tractor, new THREE.BoxGeometry(0.54, 0.08, 0.92), metalMat, 1.32, 0.44, 0);
  for (const pz of [-0.32, 0, 0.32]) {
    addNoShadowMesh(tractor, new THREE.BoxGeometry(0.24, 0.32, 0.06), steelMat, 1.46, 0.26, pz, 0, 0, 0.28);
  }
  upper.add(tractor);

  // 3. 右侧院坪备件油桶区 + 备用轮与工业绿搪瓷罩灯柱
  const addOilDrum = (dx, dy, dz, mat, horizontal = false) => {
    const drum = new THREE.Group();
    drum.position.set(dx, dy, dz);
    if (horizontal) drum.rotation.z = Math.PI / 2;
    addShadowMesh(drum, new THREE.CylinderGeometry(0.28, 0.28, 0.78, 12), mat, 0, 0, 0);
    addNoShadowMesh(drum, new THREE.TorusGeometry(0.285, 0.022, 6, 12), metalMat, 0, 0.18, 0, Math.PI / 2, 0, 0);
    addNoShadowMesh(drum, new THREE.TorusGeometry(0.285, 0.022, 6, 12), metalMat, 0, -0.18, 0, Math.PI / 2, 0, 0);
    upper.add(drum);
  };
  addOilDrum(2.26, 0.39, 1.18, S2_MATS.drumGreen, false);
  addOilDrum(2.92, 0.39, 1.24, S2_MATS.drumRust, false);
  addOilDrum(2.58, 0.39, 1.82, S2_MATS.drumGreen, false);
  // 卧式垫木柴油桶
  addNoShadowMesh(upper, new THREE.BoxGeometry(0.68, 0.14, 0.50), woodMat, 2.52, 0.07, 2.52);
  addOilDrum(2.52, 0.40, 2.52, S2_MATS.drumRust, true);

  // 备件木工具箱 + 斜靠备用大轮胎
  addShadowMesh(upper, new THREE.BoxGeometry(0.96, 0.56, 0.62), woodLightMat, 1.48, 0.28, 2.56);
  addShadowMesh(upper, new THREE.TorusGeometry(0.36, 0.12, 8, 14), S2_MATS.tractorDark, 3.06, 0.42, 0.45, 0.22, -0.5, 0);

  // 院角高杆工业绿搪瓷罩灯（无 PointLight，纯 emissive 灯泡光感）
  const lampX = 3.22;
  const lampZ = 2.95;
  addShadowMesh(upper, new THREE.CylinderGeometry(0.055, 0.075, 3.35, 8), metalMat, lampX, 1.68, lampZ);
  addNoShadowMesh(upper, new THREE.BoxGeometry(0.72, 0.06, 0.06), metalMat, lampX - 0.34, 3.30, lampZ);
  addNoShadowMesh(
    upper,
    new THREE.ConeGeometry(0.24, 0.14, 10),
    mats.lampEnamel || S2_MATS.drumGreen,
    lampX - 0.64,
    3.24,
    lampZ
  );
  addNoShadowMesh(upper, new THREE.SphereGeometry(0.09, 8, 6), mats.bulbGlow || warmMat, lampX - 0.64, 3.14, lampZ);

  return g;
}

// 供 BuildingModels.js 的 buildGhostGroup 复用，保持主文件精简
export function addS2GhostMeshes(kind, addGhost) {
  if (kind === 'market_stall') {
    addGhost(new THREE.BoxGeometry(5.65, 0.34, 5.65), 0, 0.17, 0);
    addGhost(new THREE.BoxGeometry(1.75, 1.85, 3.60), -1.66, 1.26, -0.30);
    addGhost(new THREE.BoxGeometry(1.75, 1.85, 3.60), 1.66, 1.26, -0.30);
    addGhost(new THREE.BoxGeometry(2.60, 0.46, 0.18), 0, 2.38, 2.15);
    return true;
  }
  if (kind === 'brick_kiln') {
    addGhost(new THREE.BoxGeometry(7.55, 0.38, 5.55), 0, 0.19, 0);
    addGhost(new THREE.CylinderGeometry(1.80, 2.08, 2.20, 12), -1.35, 1.48, -0.62);
    addGhost(new THREE.CylinderGeometry(0.36, 0.50, 4.40, 10), -3.02, 2.58, -1.78);
    addGhost(new THREE.BoxGeometry(2.50, 1.80, 2.10), 2.20, 1.28, -1.40);
    addGhost(new THREE.BoxGeometry(2.35, 0.92, 1.75), 2.15, 0.84, 1.35);
    return true;
  }
  if (kind === 'tractor_station') {
    addGhost(new THREE.BoxGeometry(7.55, 0.38, 7.55), 0, 0.19, 0);
    addGhost(new THREE.BoxGeometry(6.35, 2.65, 3.30), 0, 1.70, -1.68);
    addGhost(new THREE.BoxGeometry(2.20, 1.55, 1.40), -0.92, 1.15, 1.68, 0, 0.34, 0);
    addGhost(new THREE.CylinderGeometry(0.30, 0.30, 0.82, 10), 2.55, 0.78, 1.50);
    return true;
  }
  return false;
}
