import * as THREE from 'three';
import {
  createBuildingBase,
  buildSpec,
  addBox,
  addCyl,
  addShadowMesh
} from './buildingHelpers.js';

// S2 时代（1979–1992 改革新风）专用共享材质（全部 MeshStandardMaterial）
const S2M = [
  [0x2b6294, 0.84, 0.02], // 0 canopyBlue
  [0xf1eadc, 0.86, 0.02], // 1 canopyWhite
  [0xc92c22, 0.68, 0.04], // 2 redPaper
  [0xc99a36, 0.42, 0.55], // 3 brass
  [0xff6e1c, 0.45, 0, 0xff4500, 1.45], // 4 kilnEmber
  [0x5c2216, 0.84, 0, 0xd93c12, 0.72], // 5 kilnInnerGlow
  [0x2c2928, 0.96, 0.04], // 6 kilnSoot
  [0x67727a, 0.88, 0.04], // 7 blueBrick
  [0xa17c56, 0.94], // 8 rawClayBrick
  [0xc82a20, 0.44, 0.18], // 9 tractorRed
  [0x26292c, 0.88, 0.14], // 10 tractorDark
  [0x2e6854, 0.48, 0.34], // 11 drumGreen
  [0xb65228, 0.56, 0.28], // 12 drumRust
  [0xd93829, 0.48, 0.02, 0xff5a1f, 0.72] // 13 marketLantern
].map(([color, roughness, metalness = 0, emissive, emissiveIntensity]) =>
  new THREE.MeshStandardMaterial(
    emissive ? { color, roughness, metalness, emissive, emissiveIntensity } : { color, roughness, metalness }
  )
);

const S2_FIXED = {
  water: S2M[0],
  whiteWall: S2M[1],
  redFlag: S2M[2],
  adobe: S2M[3],
  soilNormal: S2M[6],
  thatch: S2M[8],
  earthWall: S2M[7],
  pigPink: S2M[9],
  soilWet: S2M[10],
  biogasGreen: S2M[11],
  oxBrown: S2M[12],
  walnutWood: S2M[4]
};

let _archGeo = null;
function getArchGeo() {
  if (!_archGeo) {
    _archGeo = new THREE.TorusGeometry(0.56, 0.16, 8, 12, Math.PI);
    _archGeo.userData.shared = true;
  }
  return _archGeo;
}

function s2Mats(m) {
  const sw = m.stoneWall, wl = m.woodLight || m.wood, mt = m.darkMetal || S2M[10], wm = m.windowWarm || S2M[4];
  return {
    ...m,
    ...S2_FIXED,
    stoneRoad: m.stoneRoad || m.dirtRoad || sw,
    dirtRoad: m.dirtRoad || m.stoneRoad || sw,
    redTile: m.redTile || m.greyTile,
    greyBrick: m.greyBrick || sw,
    greyTile: m.greyTile || m.redTile,
    woodLight: wl,
    darkMetal: mt,
    steel: m.steel || mt,
    windowWarm: wm,
    glass: m.glass || wm,
    gold: m.gold || S2M[3],
    strawHay: m.strawHay || wl,
    burlap: m.burlap || m.adobe || wl,
    foliageMid: m.foliageMid || m.cropRice || S2M[11],
    lanternGlow: m.lanternGlow || m.windowWarm || S2M[13],
    foliageBamboo: m.lampEnamel || S2M[11],
    solar: m.bulbGlow || wm
  };
}

const getPhase = (fp) => (((fp && fp.worldX) || 0) * 0.37 + ((fp && fp.worldZ) || 0) * 0.53) % (Math.PI * 2);

function regGlow(animRefs, mesh, base, amp, speed, phase) {
  if (!mesh) return mesh;
  mesh.userData.pulseGlow = { base, amp, speed, phase };
  if (animRefs && typeof animRefs === 'object') {
    if (!Array.isArray(animRefs.glowMeshes)) animRefs.glowMeshes = [];
    animRefs.glowMeshes.push(mesh);
  }
  return mesh;
}

function addSub(parent, bm, spec, x, y, z, ry = 0, rz = 0, sc = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (ry) g.rotation.y = ry;
  if (rz) g.rotation.z = rz;
  if (sc !== 1) g.scale.setScalar(sc);
  buildSpec(g, bm, spec);
  parent.add(g);
  return g;
}

// ========== 1. 自由集市摊位（3×3 = 6m×6m）==========
const MARKET_BASE =
  'o 14 235 14 -125,125 118 215;o 296 14 18 0 232 215;!f 218 42 8 0 204 217;!y 192 5 9 0 220,188 218;!*L 13 8 6 -118,118 198 230 92 125 92;o 210 10 10 0 68,36 -235;!o 11 82 11 -95,0,95 41 -235';
const SACK_SPEC = '@k 22 28 52 10 0 26 0 0 0 0 106 100 84;!@k 11 17 12 8 0 55 0;!#f 11 1.8 6 10 0 50 0 H';
const BASKET_BASE = '@h 30 22 36 10 0 18 0;!#O 29 2.8 6 12 0 35 0 H;';
const BASKET_SPECS = [
  BASKET_BASE + '!*y 24 8 6 0 32 0 100 48 100',
  BASKET_BASE + '!%F 11 -8 36 -5;!%F 11 9 36 -4;!%F 11 0 36 8'
];
const SCALE_SPEC =
  '!@o 1.8 2.4 92 6 0 16 0 0 0 H;!@q 1.2 = 18 6 -22 22 0;!@a 14 10 4 10 -34 5 0;!@q 0.8 = 12 6 -34 11 0;!@q 4.2 5 9 8 24 6 0;!@q 0.7 = 10 6 24 12 0';

export function buildMarketStallMesh(mats, animRefs = null, fp = {}) {
  const bm = s2Mats(mats);
  const [g, u] = createBuildingBase(bm, fp, 5.65, 5.65, 0.34, 0.34, 2, [0, 3.125, 2.05]);
  const ph = getPhase(fp);
  buildSpec(u, bm, MARKET_BASE);

  for (const s of [-1, 1]) {
    const cx = s * 166, ix = cx - s * 72, ox = cx + s * 72, v = ix - s * 11, t = s * 18;
    buildSpec(
      u, bm,
      `o 11 205 11 ${ox} 102 -195,-30,135;o 11 178 11 ${ix} 89 -195,-30,135;o 10 10 355 ${ox} 204 -30;o 10 10 355 ${ix} 178 -30;` +
      `u 176 6 51 ${cx} 195 -186,-82,22,126 0 0 ${t};!u 4 22 51 ${v} 170 -186,-82,22,126;` +
      `w 176 6 51 ${cx} 195 -134,-30,74 0 0 ${t};!w 4 22 51 ${v} 170 -134,-30,74;` +
      `O 118 10 325 ${cx} 68 -30;!o 98 64 10 ${cx} 32 -172,-30,112;` +
      `!f 6 42 72 ${ix - s * 6} 144 96;!y 7 6 56 ${ix - s * 6.5} 150 96;!*L 11 8 6 ${ix - s * 12} 148 142 94 126 94`
    );
    const lantern = u.children[u.children.length - 1];
    lantern.userData.isEavesLantern = true;
    regGlow(animRefs, lantern, 0.72, 0.22, 2.2, ph + (s > 0 ? 0.85 : 0));
  }

  for (const [x, y, z, ry, sc] of [
    [-1.02, 0, -1.48, 0.2, 1], [-0.96, 0, -0.82, -0.3, 0.94], [1.64, 0.73, 0.36, 0.15, 0.82],
    [0.98, 0, -1.25, -0.25, 1.02], [-0.32, 0, -2.02, 0.1, 0.95], [0.28, 0, -2.05, -0.2, 0.92]
  ]) addSub(u, bm, SACK_SPEC, x, y, z, ry, 0, sc);

  for (const [x, y, z, v] of [
    [-1.66, 0.73, -1.35, 0], [-1.66, 0.73, -0.58, 1], [-1.66, 0.73, 0.18, 0],
    [1.66, 0.73, -1.28, 1], [1.66, 0.73, -0.45, 0], [1.02, 0, 1.15, 0]
  ]) addSub(u, bm, BASKET_SPECS[v], x, y, z);

  addSub(u, bm, SCALE_SPEC, -1.54, 0.74, 0.88, Math.PI / 2 - 0.18);
  addSub(u, bm, SCALE_SPEC, 1.52, 0.74, 0.98, Math.PI / 2 + 0.22);
  return g;
}

// ========== 2. 社办砖瓦窑（4×3 = 8m×6m）==========
const KILN_SPEC =
  '@s 204 222 48 12 -135 24 -62;@r 178 204 152 12 -135 124 -62;r 46 146 72 -331,61 73 -52;' +
  '+r 180 14 8 -135 194 -62 100 72 100;#s 56 10 8 14 -135 316 -62 H;@n 46 52 20 10 -135 322 -62;' +
  'r 44 124 86 -201,-69 62 126;r 182 36 92 -135 138 126;!n 92 102 14 -135 52 114;' +
  '!s 196 6 105 -135 3 204;!@m 2.5 = 175 6 -53 10 198 H 28 0;' +
  'r 115 96 92 -242 48 -136 0 45 0;r 106 115 106 -302 58 -178;@r 32 48 345 10 -302 282 -178;' +
  '!#m 42 3 6 12 -302 235 -178 H;!#m 36 3 6 12 -302 355 -178 H;@s 42 36 18 10 -302 456 -178;' +
  'o 13 176 13 115,325 88 -225,-55;G 255 12 215 220 182 -140 14;t 46 38 56 156,220,284 22,62 -145';
const CART_SPEC = 'O 86 12 54 0 38 0;E 56 28 42 -5 58 0;@o 24 = 9 12 -46 24 0 H;!o 58 6 6 52 42 -22,22;!o 6 36 6 32 18 -22,22';

export function buildBrickKilnMesh(mats, animRefs = null, fp = {}) {
  const bm = s2Mats(mats);
  const [g, u] = createBuildingBase(bm, fp, 7.55, 5.55, 0.38, 0.38, 1, [0.55, 3.075, 2.0]);
  const ph = getPhase(fp);

  buildSpec(u, bm, KILN_SPEC);
  addShadowMesh(u, getArchGeo(), bm.redBrick, -1.35, 0.98, 1.64);
  regGlow(animRefs, addBox(u, 0.84, 0.86, 0.12, S2M[5], -1.35, 0.52, 1.30, 0, 0, 0, false), 0.72, 0.24, 2.5, ph + 0.75);

  const embers = [[0, 0.18, 0.24, 0.22], [-0.24, 0.14, 0.28, 0.17], [0.24, 0.15, 0.26, 0.18], [0.06, 0.26, 0.16, 0.16], [-0.14, 0.24, 0.14, 0.15]];
  for (let i = 0; i < embers.length; i++) {
    const [ex, ey, ez, r] = embers[i];
    buildSpec(u, bm, `!%U ${r * 100} ${(-1.35 + ex) * 100} ${ey * 100} ${(1.26 + ez) * 100}`);
    const coal = u.children[u.children.length - 1];
    coal.scale.set(r * 1.15, r * 0.72, r * 1.05);
    if (i === 0) regGlow(animRefs, coal, 0.85, 0.35, 3.2, ph);
  }

  if (animRefs && Array.isArray(animRefs.chimneys)) {
    const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp || {};
    const co = Math.cos(rotY), si = Math.sin(rotY);
    animRefs.chimneys.push({ x: worldX - 3.02 * co - 1.78 * si, y: baseY + 5.1, z: worldZ + 3.02 * si - 1.78 * co });
  }

  for (const [sx, sz, layers, isRed] of [[1.52, 0.86, 4, 0], [2.86, 0.86, 3, 0], [2.68, 1.94, 2, 0], [1.38, 1.96, 3, 1]]) {
    const mat = isRed ? bm.redBrick : S2M[7];
    for (let l = 0; l < layers; l++) {
      const sh = l === layers - 1 ? 0.16 : 0;
      addBox(u, 1.16 - sh, 0.24, 0.78 - sh * 0.5, mat, sx, 0.12 + l * 0.245, sz);
    }
  }
  addSub(u, bm, CART_SPEC, 0.32, 0, 1.82, -0.35);
  return g;
}

// ========== 3. 拖拉机农机站（4×4 = 8m×8m）==========
const TRACTOR_SHED =
  'r 636 44 326 0 22 -168;g 632 224 26 0 152 -316;g 28 224 322 -302,302 152 -168;' +
  'g 186 224 26 -223,223 152 -20;g 276 64 28 0 232 -20;' +
  '!n 268 202 10 0 102 -292;O 215 12 68 0 72 -256;!o 10 70 56 -92,92 35 -256;!*W 16 8 6 0 198 -148;' +
  '~Rg 356 128 662 0 262 -168 H;!f 285 36 8 0 234 -4;!y 258 6 9 0 234 -2;' +
  '!o 102 76 10 -222,222 154 -10;!l 86 60 11 -222,222 154 -8;' +
  '!o 68 14 50 252 7 252;O 96 56 62 148 28 256;#q 36 12 8 14 306 42 45 22 -50 0;' +
  '@m 5.5 7.5 335 8 322 168 295;!m 72 6 6 288 330 295;!^B 24 14 10 258 324 295;!*P 9 8 6 258 314 295';
const TRACTOR_BODY =
  'q 215 26 88 0 56 0;p 138 78 86 -44 104 0;!e 8 64 72 -114 104 0;!y 122 7 89 -44 108 0;' +
  '!@m 9 = 12 10 -112 112 -32,32 0 0 H;!@W 7 = 4 10 -118 112 -32,32 0 0 H;' +
  '@m 5.5 6.5 82 8 -82 176 -22;!@m 9 5.5 8 8 -82 218 -22;@q 11 = 38 8 -58 156 24;' +
  'p 92 52 104 62 96 0;p 98 10 108 62 188 0;!p 7 68 7 22,102 152 -46,46;!l 5 54 82 22 152 0;!#q 15 2.4 6 12 44 132 0 45 H 0;' +
  'q 172 12 34 -4 8 -62,62;q 166 10 34 -4 66 -62,62;q 142 22 24 -4 38 -62,62;' +
  '@q 36 = 36 12 72 38 -62,62 H;!@p 20 = 38 10 72 38 -62,62 H;@q 30 = 34 12 -78 34 -62,62 H;!@p 16 = 36 10 -78 34 -62,62 H;' +
  '!@p 14 = 36 8 -34,0,34 20 -62,62 H;m 54 8 92 132 44 0;!e 24 32 6 146 26 -32,0,32 0 0 28';

export function buildTractorStationMesh(mats, animRefs = null, fp = {}) {
  const bm = s2Mats(mats);
  const [g, u] = createBuildingBase(bm, fp, 7.55, 7.55, 0.38, 0.38, 2, [0.2, 4.075, 2.75]);
  buildSpec(u, bm, TRACTOR_SHED);

  for (const s of [-1, 1]) {
    addSub(u, bm, `o 126 198 10 ${-s * 64} 99 0;!O 116 10 13 ${-s * 64} 162,42 0;!m 32 8 14 ${-s * 22} 162,42 0`, s * 1.32, 0, -0.1, -s * 0.44);
  }
  addSub(u, bm, TRACTOR_BODY, -0.92, 0, 1.68, 0.34);
  for (const [dx, dy, dz, mc, hz] of [[2.26, 0.39, 1.18, 'b', 0], [2.92, 0.39, 1.24, 'x', 0], [2.58, 0.39, 1.82, 'b', 0], [2.52, 0.4, 2.52, 'x', 1]]) {
    addSub(u, bm, `@${mc} 28 = 78 12 0 0 0;!#m 28.5 2.2 6 12 0 -18,18 0 H`, dx, dy, dz, 0, hz ? Math.PI / 2 : 0);
  }
  return g;
}

// 供 BuildingModels.js 的 buildGhostGroup 复用（全部几何体共享池化，userData.shared = true）
const GHOSTS = {
  market_stall: [[0, 5.65, 0.34, 5.65, 0, 0.17, 0], [0, 1.75, 1.85, 3.6, -1.66, 1.26, -0.3], [0, 1.75, 1.85, 3.6, 1.66, 1.26, -0.3], [0, 2.6, 0.46, 0.18, 0, 2.38, 2.15]],
  brick_kiln: [[0, 7.55, 0.38, 5.55, 0, 0.19, 0], [12, 1.8, 2.08, 2.2, -1.35, 1.48, -0.62], [10, 0.36, 0.5, 4.4, -3.02, 2.58, -1.78], [0, 2.5, 1.8, 2.1, 2.2, 1.28, -1.4], [0, 2.35, 0.92, 1.75, 2.15, 0.84, 1.35]],
  tractor_station: [[0, 7.55, 0.38, 7.55, 0, 0.19, 0], [0, 6.35, 2.65, 3.3, 0, 1.7, -1.68], [0, 2.2, 1.55, 1.4, -0.92, 1.15, 1.68, 0.34], [10, 0.3, 0.3, 0.82, 2.55, 0.78, 1.5]]
};
const _tmpG = new THREE.Group();

export function addS2GhostMeshes(kind, addGhost) {
  const list = GHOSTS[kind];
  if (!list) return false;
  for (let i = 0; i < list.length; i++) {
    const [seg, a, b, c, x, y, z, ry = 0] = list[i];
    const ref = seg ? addCyl(_tmpG, a, b, c, seg, null, 0, 0, 0) : addBox(_tmpG, a, b, c, null, 0, 0, 0);
    _tmpG.children.length = 0;
    const m = addGhost(ref.geometry, x, y, z, 0, ry, 0);
    m.scale.copy(ref.scale);
  }
  return true;
}
