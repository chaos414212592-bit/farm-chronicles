import * as THREE from 'three';
import { getTerrainHeight } from '../../data/terrainMath.js';

const HPI = Math.PI / 2;

// ========== 共享几何缓存池（统一标记 userData.shared = true，与 Engine3D.disposeGroup 销毁护栏一致）==========
const _geoPool = new Map();

function cachedGeo(key, factory) {
  let geo = _geoPool.get(key);
  if (!geo) {
    geo = factory();
    geo.userData.shared = true;
    _geoPool.set(key, geo);
  }
  return geo;
}

const unitBox = () => cachedGeo('b', () => new THREE.BoxGeometry(1, 1, 1));

export function getSharedFlagGeo() {
  return cachedGeo('f', () => {
    const g = new THREE.PlaneGeometry(1.45, 0.85, 6, 2);
    g.translate(0.72, 0, 0);
    return g;
  });
}

function placeMesh(parent, geo, mat, x, y, z, rx, ry, rz, cast, recv, sx, sy, sz) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  if (sx !== undefined) m.scale.set(sx, sy, sz);
  m.castShadow = cast;
  m.receiveShadow = recv;
  parent.add(m);
  return m;
}

export function addShadowMesh(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  return placeMesh(parent, geo, mat, x, y, z, rx, ry, rz, true, true);
}

export function addNoShadowMesh(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  return placeMesh(parent, geo, mat, x, y, z, rx, ry, rz, false, true);
}

export function addBox(parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, cast = true, recv = true) {
  return placeMesh(parent, unitBox(), mat, x, y, z, rx, ry, rz, cast, recv, w, h, d);
}

export function addCyl(parent, rt, rb, h, segs, mat, x, y, z, rx = 0, ry = 0, rz = 0, cast = true, sx = 1, sy = 1, sz = 1) {
  const r = rb > 0 ? +(rt / rb).toFixed(4) : 0;
  return placeMesh(parent, cachedGeo(`c${r}_${segs}`, () => new THREE.CylinderGeometry(r, 1, 1, segs)), mat, x, y, z, rx, ry, rz, cast, true, rb * sx, h * sy, rb * sz);
}

// 通用辅助：双坡人字瓦顶（带出檐与屋脊，完全复用共享几何）
export function createGableRoof(w, h, d, roofMat, gableMat) {
  const g = new THREE.Group();
  const hw = w / 2;
  const sl = Math.hypot(hw, h);
  const ang = Math.atan2(h, hw);
  for (const s of [-1, 1]) addBox(g, sl + 0.15, 0.14, d + 0.35, roofMat, s * (hw / 2), h / 2, 0, 0, 0, -s * ang);
  addBox(g, 0.22, 0.2, d + 0.42, roofMat, 0, h + 0.04, 0, 0, 0, 0, true, false);
  const gableGeo = cachedGeo('g', () => {
    const sh = new THREE.Shape();
    sh.moveTo(-0.5, 0);
    sh.lineTo(0.5, 0);
    sh.lineTo(0, 1);
    sh.closePath();
    const eg = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false });
    eg.translate(0, 0, -0.5);
    return eg;
  });
  placeMesh(g, gableGeo, gableMat, 0, 0, 0, 0, 0, 0, true, true, w, h, d - 0.06);
  return g;
}

// ========== 紧凑蓝图解码器（厘米定点数 + 共享几何池，100% 无损等价展开）==========
const MAT_CODES = 'rRwsSgGoOmWlfyatebdhupxFBLPcnqkEUT';
const MAT_KEYS = 'redBrick,redTile,whiteWall,stoneWall,stoneRoad,greyBrick,greyTile,wood,woodLight,darkMetal,windowWarm,glass,redFlag,gold,adobe,thatch,steel,biogasGreen,dirtRoad,strawHay,water,pigPink,oxBrown,foliageMid,foliageBamboo,lanternGlow,solar,bambooCulm,soilNormal,soilWet,burlap,earthWall,walnutWood,redTile'.split(',');
const MAT_FALLBACK = { S: 's', L: 'W', E: 'a', U: 'o', T: 'G', c: 'O', C: 'B' };

function getMat(mats, ch) {
  const idx = MAT_CODES.indexOf(ch === 'C' ? 'c' : ch);
  return (idx >= 0 && mats[MAT_KEYS[idx]]) || (MAT_FALLBACK[ch] ? getMat(mats, MAT_FALLBACK[ch]) : mats.stoneWall);
}

const num = (s) => (s === 'H' ? HPI : s === '-H' ? -HPI : s ? +s / 100 : 0);
const list = (s) => s.split(',').map(num);

// 解析 ';' 分隔的建筑构件指令：
// 盒体 [!]m w h d x y z [rx ry rz] | 坡顶 ~rg w h d x y z [ry] | 圆柱 [!]@m rt rb(=同rt) h segs x y z [rx ry rz sx sy sz]
// 圆锥 [!]^m r h segs x y z [rx ry rz] | 球/半球 [!]*m/[!]+m r ws hs x y z [sx sy sz]
// 灌木 !%m r x y z | 圆环 [!]#m r tube rs ts x y z [rx ry rz] | 拱棚 [!]<m r len segs x y z [ry] | 水面 [!]_m w d x y z
// 烟囱 &m x y z w h capW capH capY smokeY
export function buildSpec(parent, mats, spec, animRefs, fp, upperY = 0, sc = null) {
  const cmds = spec.split(';');
  for (let i = 0; i < cmds.length; i++) {
    const raw = cmds[i];
    if (!raw) continue;
    const t = raw.split(' ');
    let op = t[0];
    let cast = true;
    if (op[0] === '!') {
      cast = false;
      op = op.slice(1);
    }
    const c0 = op[0];
    if (c0 === '~') {
      const roof = createGableRoof(num(t[1]), num(t[2]), num(t[3]), getMat(mats, op[1]), getMat(mats, op[2]));
      if (t[7]) roof.rotation.y = num(t[7]);
      roof.position.set(num(t[4]), num(t[5]), num(t[6]));
      parent.add(roof);
    } else if (c0 === '&') {
      const x = num(t[1]), y = num(t[2]), z = num(t[3]), w = num(t[4]), cw = num(t[6]);
      addBox(parent, w, num(t[5]), w, getMat(mats, op[1]), x, y, z);
      addBox(parent, cw, num(t[7]), cw, mats.stoneWall, x, num(t[8]), z);
      if (animRefs && animRefs.chimneys) {
        const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp || {};
        const co = Math.cos(rotY), si = Math.sin(rotY);
        const sx = x * (sc ? sc[0] : 1), sy = sc ? sc[1] : 1, sz = z * (sc ? sc[2] : 1);
        animRefs.chimneys.push({ x: worldX + sx * co + sz * si, y: baseY + (num(t[9]) + upperY) * sy, z: worldZ - sx * si + sz * co });
      }
    } else if (c0 === '<') {
      const segs = +t[3];
      const geo = cachedGeo(`a${segs}`, () => {
        const g = new THREE.CylinderGeometry(1, 1, 1, segs, 1, false, 0, Math.PI);
        g.rotateZ(HPI);
        return g;
      });
      placeMesh(parent, geo, getMat(mats, op[1]), num(t[4]), num(t[5]), num(t[6]), 0, num(t[7]), 0, true, cast, num(t[2]), num(t[1]), num(t[1]));
    } else if (c0 === '_') {
      placeMesh(parent, cachedGeo('p', () => new THREE.PlaneGeometry(1, 1)), getMat(mats, op[1]), num(t[3]), num(t[4]), num(t[5]), -HPI, 0, 0, false, cast, num(t[1]), num(t[2]), 1);
    } else {
      const typed = '@^*+%#'.includes(c0);
      const mat = getMat(mats, typed ? op[1] : c0);
      const pIdx = c0 === '@' || c0 === '#' ? 5 : c0 === '%' ? 2 : 4;
      const xs = list(t[pIdx]), ys = list(t[pIdx + 1]), zs = list(t[pIdx + 2]);
      for (const x of xs) {
        for (const y of ys) {
          for (const z of zs) {
            if (!typed) {
              addBox(parent, num(t[1]), num(t[2]), num(t[3]), mat, x, y, z, num(t[7]), num(t[8]), num(t[9]), cast);
            } else if (c0 === '@') {
              const rt = num(t[1]), rb = t[2] === '=' ? rt : num(t[2]);
              addCyl(parent, rt, rb, num(t[3]), +t[4], mat, x, y, z, num(t[8]), num(t[9]), num(t[10]), cast, t[11] ? num(t[11]) : 1, t[12] ? num(t[12]) : 1, t[13] ? num(t[13]) : 1);
            } else if (c0 === '^') {
              const r = num(t[1]);
              placeMesh(parent, cachedGeo(`k${+t[3]}`, () => new THREE.ConeGeometry(1, 1, +t[3])), mat, x, y, z, num(t[7]), num(t[8]), num(t[9]), cast, true, r, num(t[2]), r);
            } else if (c0 === '*' || c0 === '+') {
              const r = num(t[1]), ws = +t[2], hs = +t[3], half = c0 === '+';
              const geo = cachedGeo(`s${ws}_${hs}_${half ? 1 : 0}`, () =>
                half ? new THREE.SphereGeometry(1, ws, hs, 0, Math.PI * 2, 0, HPI) : new THREE.SphereGeometry(1, ws, hs)
              );
              placeMesh(parent, geo, mat, x, y, z, 0, 0, 0, cast, true, r * (t[7] ? num(t[7]) : 1), r * (t[8] ? num(t[8]) : 1), r * (t[9] ? num(t[9]) : 1));
            } else if (c0 === '%') {
              const r = num(t[1]);
              placeMesh(parent, cachedGeo('d', () => new THREE.DodecahedronGeometry(1, 0)), mat, x, y, z, 0, 0, 0, cast, true, r, r, r);
            } else {
              const r = num(t[1]), tube = num(t[2]), rs = +t[3], ts = +t[4], k = r > 0 ? +(tube / r).toFixed(4) : 0.1;
              placeMesh(parent, cachedGeo(`t${k}_${rs}_${ts}`, () => new THREE.TorusGeometry(1, k, rs, ts)), mat, x, y, z, num(t[8]), num(t[9]), num(t[10]), cast, true, r, r, r);
            }
          }
        }
      }
    }
  }
}

// 通用建筑台基 + 上层组初始化：mode 0=青石院+路石压顶，1=夯土院+青石压顶，2=路石院+青石压顶
export function createBuildingBase(mats, fp, w, d, topH, upperY, mode = 0, steps = null, scaleY = 1) {
  const g = new THREE.Group();
  const sw = mats.stoneWall;
  const sr = mats.stoneRoad || sw;
  buildAdaptiveFoundation(g, {
    ...fp, w, d, topH, scaleY,
    topMat: mode === 1 ? mats.dirtRoad : mode === 2 ? sr : sw,
    skirtMat: sw,
    corniceMat: mode === 0 ? sr : sw,
    steps: steps ? { x: steps[0], z: steps[1], width: steps[2] } : null
  });
  const upper = new THREE.Group();
  upper.position.y = upperY;
  g.add(upper);
  return [g, upper];
}

// 为使用 mats.grass（vertexColors: true）的田埂方块填充白色顶点色，兼容四季草地染色
export function createVertexColoredBox(w, h, d) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const colors = new Float32Array(geo.attributes.position.count * 3);
  colors.fill(1.0);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

export function createOxModel(mats) {
  const g = new THREE.Group();
  buildSpec(g, mats, 'x 115 58 56 0 62 0;x 45 42 42 -68 82 0 0 0 18;o 24 24 34 -92 72 0;@w 3 5 30 6 -72 108 -22 -45 0 20;@w 3 5 30 6 -72 108 22 45 0 20;o 14 44 14 -40,42 22 -18,18');
  return g;
}

export function createPigModel(mats, scale = 1) {
  const g = new THREE.Group();
  buildSpec(g, mats, 'p 76 42 42 0 36 0;p 30 28 32 -45 38 0;@p 9 10 10 6 -62 33 0 0 0 H;p 10 22 10 -24,24 11 -13,13');
  g.scale.setScalar(scale);
  return g;
}

function samplePtsMinRel(worldX, worldZ, rotY, baseY, pts, initMin = 0) {
  const c = Math.cos(rotY || 0), s = Math.sin(rotY || 0);
  let minRel = initMin;
  for (let i = 0; i < pts.length; i++) {
    const [lx, lz] = pts[i];
    const rel = getTerrainHeight(worldX + lx * c + lz * s, worldZ - lx * s + lz * c) - baseY;
    if (rel < minRel) minRel = rel;
  }
  return minRel;
}

// 9 点地形采样（中心 + 4 旋转角点 + 4 边中点），返回相对 baseY 的最低地形差
export function sampleFootprintMinRel(worldX, worldZ, rotY, baseY, w, d) {
  if (typeof worldX !== 'number' || typeof worldZ !== 'number' || typeof baseY !== 'number') return 0;
  const hw = w * 0.5, hd = d * 0.5;
  return samplePtsMinRel(worldX, worldZ, rotY, baseY, [
    [0, 0], [-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd], [0, -hd], [0, hd], [-hw, 0], [hw, 0]
  ]);
}

// 通用自适应深埋挡土台基 + 压顶线脚 + 可选石砌入口台阶（杜绝任何坡地/河岸悬空角）
export function buildAdaptiveFoundation(
  g,
  { w, d, topH, baseY = 0, worldX = 0, worldZ = 0, rotY = 0, scaleY = 1, topMat, skirtMat, corniceMat = null, steps = null }
) {
  const minTerrainRel = sampleFootprintMinRel(worldX, worldZ, rotY, baseY, w, d);
  const invSY = scaleY > 0 && scaleY < 1 ? 1 / scaleY : 1;
  const skirtBottom = Math.min(-0.85, minTerrainRel * invSY - 0.45);
  const capMat = corniceMat || topMat || skirtMat;

  addBox(g, w, Math.max(0.4, topH - skirtBottom), d, skirtMat || topMat, 0, (topH + skirtBottom) * 0.5, 0);
  addBox(g, w + 0.16, 0.12, d + 0.16, capMat, 0, topH - 0.05, 0);
  if (topMat && corniceMat && topMat !== corniceMat) {
    addBox(g, Math.max(0.4, w - 0.12), 0.04, Math.max(0.4, d - 0.12), topMat, 0, topH, 0, 0, 0, 0, false);
  }
  if (steps) {
    const sx = steps.x ?? 0, sz = steps.z ?? d * 0.5 + 0.32, sw = steps.width ?? 1.8;
    const stepMat = steps.mat || capMat;
    const stepMinRel = typeof worldX === 'number' && typeof worldZ === 'number'
      ? samplePtsMinRel(worldX, worldZ, rotY, baseY, [[sx, sz + 0.35], [sx - sw * 0.5, sz + 0.35], [sx + sw * 0.5, sz + 0.35]], minTerrainRel)
      : minTerrainRel;
    const sb = Math.min(skirtBottom, stepMinRel * invSY - 0.45);
    const s1 = topH * 0.68, s2 = topH * 0.34;
    addBox(g, sw, Math.max(0.25, s1 - sb), 0.4, stepMat, sx, (s1 + sb) * 0.5, sz - 0.14);
    addBox(g, sw + 0.16, Math.max(0.2, s2 - sb), 0.4, stepMat, sx, (s2 + sb) * 0.5, sz + 0.22);
  }
  return { topH, skirtBottom, minTerrainRel };
}
