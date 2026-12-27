import * as THREE from 'three';
import { hasTech } from '../../engine/simulation.js';
import {
  createBuildingBase,
  buildSpec,
  addBox,
  addCyl,
  sampleFootprintMinRel
} from './buildingHelpers.js';

const regSpin = (ar, o, axis, speed, fp, off = 0) => {
  o.userData.spinPart = { axis, speed, phase: (((fp.worldX || 0) * 0.37 + (fp.worldZ || 0) * 0.53 + off) % 6.283) };
  if (ar && typeof ar === 'object') (ar.spinParts || (ar.spinParts = [])).push(o);
  return o;
};

// 6A. 电灌机井（2×2 = 4m×4m）：青石井台 + 红砖小泵房红瓦斜顶 + 绿色铸铁水泵飞轮 + 蓄水石槽 + 拱形混凝土出水口
export function buildWell(mats, fp = {}, animRefs = null) {
  const [g, u] = createBuildingBase(mats, fp, 3.65, 3.65, 0.36, 0.14, 0);
  buildSpec(u, mats, 'r 152 152 148 -82 96 -68;R 186 14 176 -82 182 -68 18;o 62 105 10 -82 75 8;!m 46 34 8 -82 138 8;@s 42 48 42 12 72 42 -65;@b 24 28 92 10 72 98 -65;@m 8 = 115 8 10 134 -65 0 0 H;@m 8.5 = 105 8 72 135 -5 H;@m 8 = 72 8 72 102 44;s 215 16 115 -15 28 88;s 215 44 14 -15 52 140,36;s 14 44 105 -115,85 52 88;_u 188 90 -15 62 88');

  const wheel = new THREE.Group();
  wheel.position.set(0.72, 1.12, -0.32);
  buildSpec(wheel, mats, '#b 34 5.5 8 16 0 0 0;!m 62 6 5 0 0 0;!m 6 62 5 0 0 0;!@y 9 = 12 8 0 0 0 H');
  u.add(regSpin(animRefs, wheel, 'z', 1.35, fp));

  const outlet = new THREE.Group();
  outlet.position.set(1.32, 0.22, 0.88);
  buildSpec(outlet, mats, 's 75 42 16 0 22 -34,34;<w 38 62 12 0 34 0;!_u 95 48 18 16 0');
  u.add(outlet);
  return g;
}

// 6C. 晒谷石碾场（2×2 = 4m×4m）：深埋圆形青石晒场 + 精雕石碾盘与石滚 + 金黄晒谷竹席 + 堆叠稻草垛
export function buildThreshing(mats, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.28;
  const sb = Math.min(-0.85, sampleFootprintMinRel(worldX, worldZ, rotY, baseY, 3.84, 3.84) - 0.45);
  addCyl(g, 1.84, 1.96, Math.max(0.5, topH - sb), 22, mats.stoneWall, 0, (topH + sb) * 0.5, 0);
  buildSpec(g, mats, '@S 194 196 10 22 0 24 0;!@d 162 165 5 20 0 29.5 0');

  const u = new THREE.Group();
  u.position.y = 0.1;
  g.add(u);
  buildSpec(u, mats, '^t 48 108 10 85 72 -78;!@o 26.88 29.76 8 10 85 63.36 -78;^t 38 86 10 128 61 -32;!@o 21.28 23.56 8 10 128 54.12 -32');

  const mill = new THREE.Group();
  mill.position.set(-0.68, 0.18, -0.35);
  buildSpec(mill, mats, '@s 66 72 42 16 0 21 0;!@o 6.5 7.5 50 6 0 62 0;@s 20 = 56 12 26 62 12 0 42 H;!O 108 6 7 42 66 20 0 42;!o 6 6 52 4 66 2 0 42');
  u.add(mill);

  const drying = new THREE.Group();
  drying.position.set(0.58, 0.22, 0.58);
  drying.rotation.y = -0.24;
  buildSpec(drying, mats, '!O 156 5 112 0 0 0;!@y 42 56 16 12 -24 8 4 0 0 0 115 85 90;!@y 32 44 13 12 34 7 -10 0 0 0 100 85 95;!@o 2.5 = 95 5 15 8 44 0 32 H;!o 6 8 36 56 9 30 0 32');
  u.add(drying);
  return g;
}

// 6D. 集体磨坊（3×3 = 6m×6m）：深埋青石台基 + 青砖粉墙磨房青瓦顶 + 侧挂大木水轮水槽 + 露天石磨盘与面粉麻袋垛
export function buildMill(mats, animRefs, fp = {}) {
  const [g, u] = createBuildingBase(mats, fp, 5.65, 5.65, 0.36, 0.36, 2, [-0.35, 3.125, 1.65]);
  buildSpec(u, mats, 'g 345 72 295 -55 36 -62;w 338 138 288 -55 141 -62;~Gw 308 115 366 -55 208 -62 H;o 92 142 10 -55 71 87;!f 148 28 7 -55 172 88;!y 132 5 8 -55 172 90;!o 68 62 9 -158,48 124 86;!W 54 48 11 -158,48 124 87;s 88 42 265 178 21 -62;!_u 58 238 178 43.5 -62;@o 10 = 112 8 140 128 -62 0 0 H;@s 62 68 34 16 -135 17 172;@w 24 28 44 10 115 22 148 0 0 0 105 100 85;@k 24 28 44 10 168 22 154 0 0 0 105 100 85;@w 24 28 44 10 138 22 198 0 0 0 105 100 85;@w 24 28 44 10 142 56 166 0 0 0 105 100 85');

  const millStone = new THREE.Group();
  millStone.position.set(-1.35, 0.46, 1.72);
  buildSpec(millStone, mats, '@S 54 56 24 16 0 0 0;!@o 6 = 44 6 32 22 18 20 0 -25');
  u.add(regSpin(animRefs, millStone, 'y', 0.65, fp, 1.2));

  const wheelRim = new THREE.Group();
  wheelRim.position.set(1.62, 1.28, -0.62);
  buildSpec(wheelRim, mats, '#o 92 9 8 18 0 0 0 0 H;O 10 176 12 0 0 0;O 10 12 176 0 0 0');
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    addBox(wheelRim, 0.32, 0.08, 0.26, mats.woodLight, 0, Math.cos(ang) * 0.92, Math.sin(ang) * 0.92, ang, 0, 0, false);
  }
  u.add(regSpin(animRefs, wheelRim, 'x', 0.95, fp));
  return g;
}

// 6E. 土法榨油坊（3×3 = 6m×6m）：深埋石台基 + 红砖瓦顶蒸料房烟囱 + 侧棚大木撞榨槽与悬石锤 + 满院金黄油缸与油饼垛
export function buildOilPress(mats, animRefs, fp = {}) {
  const [g, u] = createBuildingBase(mats, fp, 5.65, 5.65, 0.36, 0.36, 1, [0, 3.125, 1.7]);
  buildSpec(u, mats, 'r 340 202 270 -78 101 -82;~Rr 286 108 360 -78 202 -82 H;&r -202 274 -162 46 148 58 12 352 362;o 92 138 10 -82 69 56;!f 136 26 7 -82 164 57;!W 72 56 10 -184 118 55;o 14 188 14 108,242 94 -185,52;G 175 12 275 175 194 -66 0 0 -14;@U 28 30 208 10 175 72 -68 H;s 55 44 42 175 22 -145,8;!O 18 48 16 175 106 -92;!O 18 44 16 175 104 -52;!@O 3 = 92 6 175 148 18;@s 16 18 52 8 175 102 18 H;@x 30 24 62 12 -165 31 165;!@y 26 = 5 12 -165 61 165;@x 30 24 62 12 -92 31 182;!@y 26 = 5 12 -92 61 182;@x 30 24 62 12 -18 31 168;!@y 26 = 5 12 -18 61 168;@h 34 = 10 12 156 6,17,28,39 166;@h 34 = 10 12 208 6,17 185', animRefs, fp, 0.36);
  return g;
}

// 6F. 竹编社（3×2 = 6m×4m）：深埋青石土院台基 + 江淮敞开式竹木工棚 + 靠墙青竹捆与修竹丛 + 满院竹编箩筐展示垛
export function buildBambooShop(mats, fp = {}) {
  const [g, u] = createBuildingBase(mats, fp, 5.65, 3.65, 0.34, 0.34, 1, [0, 2.105, 1.48]);
  let spec = 'a 420 178 24 -15 89 -142;a 24 178 192 -214 89 -52;o 14 182 14 -214,-15,186 91 38;o 14 182 14 186 91 -142;~Ga 226 94 442 -15 180 -52 H;O 285 12 72 -32 64 -68;!o 10 62 60 -152,88 31 -68;!*W 14 8 6 -32 156 -58;!f 118 24 6 -15 172 48;@C 4.5 5.5 225 6 224,235,246 102 -88,-66 0 0 24;!@C 4 5 165 6 238 82 75;!%B 36 238 152 75';
  for (const [bx, by, bz] of [
    [-168, 22, 112], [-104, 22, 118], [-136, 58, 115],
    [98, 22, 114], [156, 22, 118], [126, 58, 116],
    [-92, 84, -68], [22, 84, -68]
  ]) {
    spec += `;@h 28 21 38 10 ${bx} ${by} ${bz};!#O 27 3.2 6 12 ${bx} ${by + 18} ${bz} H`;
  }
  buildSpec(u, mats, spec);
  return g;
}

// 古渠水闸
export function buildCanalSluice(mats, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const pb = Math.min(-0.9, sampleFootprintMinRel(worldX, worldZ, rotY, baseY, 5.8, 3.8) - 0.45);
  const pH = Math.max(1.5, 1.53 - pb);
  for (const px of [-1.65, 1.65]) addBox(g, 1.1, pH, 3.8, mats.stoneWall, px, (1.53 + pb) * 0.5, 0);
  buildSpec(g, mats, 'u 580 35 360 0 25 0;s 480 36 360 0 155 0;o 260 135 22 0 145 -120;o 360 24 28 0 235 -120');
  return g;
}

// 公社公路驿口
export function buildOutpost(mats, state, fp = {}) {
  const [g, u] = createBuildingBase(mats, fp, 7.6, 5.6, 0.34, 0.08, 1, [-1.7, 3.12, 1.8]);
  let spec = 'r 340 210 280 -170 128 -60;~Gr 380 95 310 -170 232 -60;o 95 145 12 -170 100 82';
  if (hasTech(state, 'diesel_well') || hasTech(state, 'well_irrigation')) {
    spec += ';m 18 280 18 110,240 155 -120,10;@u 105 = 150 14 175 355 -55;^R 120 72 14 175 465 -55';
  }
  buildSpec(u, mats, spec);

  if (hasTech(state, 'tractor')) {
    const tr = new THREE.Group();
    tr.position.set(1.6, 0.26, 1.65);
    tr.rotation.y = -0.35;
    buildSpec(tr, mats, 'f 190 78 105 0 75 0;o 75 65 92 45 132 0;@m 8 = 85 8 -68 135 0;@m 54 = 24 12 50 54 -60,60 H;@m 36 = 20 12 -58 36 -60,60 H');
    u.add(tr);
  }
  return g;
}
