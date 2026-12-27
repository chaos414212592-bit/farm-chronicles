import * as THREE from 'three';
import { smoothstep, tagSharedGeo } from './villagerMaterials.js';

const PI = Math.PI;
const TAU = PI * 2;
let cachedGeos = null;

// ========== Parametric Shared Geometry Builders (100% Tagged sharedVillagerGeo + shared) ==========

const nums = (s) => s.split(' ').map(Number);

function makeMeshGeo(pos, uv, idx, sIdx, sWt, groups) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (sIdx) {
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sWt, 4));
  }
  geo.setIndex(idx);
  if (groups && groups.length > 1) for (const [s, c, m] of groups) geo.addGroup(s, c, m);
  geo.computeVertexNormals();
  return tagSharedGeo(geo);
}

function addQuadStrip(idx, base, rows, rSegs, flip) {
  const cols = rSegs + 1;
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < rSegs; j++) {
      const a = base + i * cols + j, b = a + 1, c = b + cols, d = a + cols;
      if (flip) idx.push(a, d, b, d, c, b);
      else idx.push(a, b, c, a, c, d);
    }
  }
}

function createTaperedTubeGeo(ptsStr, segs, rFn, rSegs, closed, xSign = 1) {
  const flat = nums(ptsStr), ctrl = [];
  for (let i = 0; i < flat.length; i += 3) {
    ctrl.push(new THREE.Vector3((flat[i] * xSign) / 1000, flat[i + 1] / 1000, flat[i + 2] / 1000));
  }
  const curve = new THREE.CatmullRomCurve3(ctrl, closed);
  const { normals, binormals } = curve.computeFrenetFrames(segs, false);
  const pos = [], uv = [], idx = [], P = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, P);
    const N = normals[i], B = binormals[i], r = Math.max(0.001, rFn(t) * (i === 0 || i === segs ? 0.002 : 1));
    for (let j = 0; j <= rSegs; j++) {
      const a = (j / rSegs) * TAU, ca = Math.cos(a), sa = Math.sin(a);
      pos.push(P.x + r * (ca * N.x + sa * B.x), P.y + r * (ca * N.y + sa * B.y), P.z + r * (ca * N.z + sa * B.z));
      uv.push(j / rSegs, t);
    }
  }
  addQuadStrip(idx, 0, segs + 1, rSegs, true);
  return makeMeshGeo(pos, uv, idx);
}

function createOvalLatheGeo(profilePts, rSegs = 20, scaleZ = 1, phiStart = 0, phiLen = TAU) {
  const geo = new THREE.LatheGeometry(
    profilePts.map(([r, y]) => new THREE.Vector2(Math.max(0.0015, r), y)),
    rSegs, phiStart, phiLen
  );
  geo.rotateY(PI);
  if (scaleZ !== 1) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * scaleZ);
    p.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return tagSharedGeo(geo);
}

const cloneScaled = (geo, sx, sy, sz) => { const g = geo.clone(); g.scale(sx, sy, sz); return tagSharedGeo(g); };

// Continuous skinned tubular geometry builder (shared by legs, long-sleeve & short-sleeve arms)
function buildSkinnedLimb(segSpecs, j0, j1, r0, r1, rw) {
  const rSegs = 12, pos = [], uv = [], sIdx = [], sWt = [], idx = [], groups = [];
  let base = 0;
  for (const [knots, n, jointY, jointZ, mi] of segSpecs) {
    const start = idx.length, y0 = knots[0][0], span = knots[knots.length - 1][0] - y0 || 1;
    for (let i = 0; i < n; i++) {
      const y = i === 0 ? y0 : i === n - 1 ? y0 + span : y0 + (i / (n - 1)) * span;
      let k = 0;
      while (k < knots.length - 2 && knots[k + 1][0] < y) k++;
      const [ya, ra] = knots[k], [yb, rb] = knots[k + 1];
      const rx = Math.max(0.0015, ra + (rb - ra) * (yb === ya ? 0 : (y - ya) / (yb - ya)));
      const zOff = jointZ ? jointZ * Math.exp(-Math.pow((y - jointY) / 0.022, 2)) : 0;
      const w0 = rw * smoothstep(r0, r1, y), w2 = (1 - w0) * smoothstep(j0, j1, y), w1 = 1 - w0 - w2;
      for (let j = 0; j <= rSegs; j++) {
        const u = j / rSegs, a = u * TAU;
        pos.push(rx * Math.sin(a), y, zOff + rx * Math.cos(a));
        uv.push(u, (y - y0) / span);
        sIdx.push(0, 1, 2, 0);
        sWt.push(w0, w1, w2, 0);
      }
    }
    addQuadStrip(idx, base, n, rSegs, false);
    groups.push([start, idx.length - start, mi]);
    base += n * (rSegs + 1);
  }
  return makeMeshGeo(pos, uv, idx, sIdx, sWt, groups);
}

// ========== Data-Driven Shared Geometry Tables (Millimeter Fixed-Point) ==========

const TORSO_M = [[10, -48], [166, -38], [192, 28], [188, 105], [194, 185], [206, 270], [214, 350], [208, 415], [165, 455], [98, 486], [10, 492]]
  .map(([r, y]) => [r / 1000, y / 1000]);

// key|ptsMm|rSegs|scaleZ|phiStartPI|phiLenPI|postTag
const LATHE_TABLE =
  'bobShell|168 70 198 115 214 185 216 265 202 345 162 408 88 445|18|0.98|-0.69|1.38;' +
  'coatHemMale|182 -88 206 -96 212 -82 202 -30 195 14|20|0.79|0|2|hem;' +
  'shoeUpper|2 0 56 4 58 24 50 48 36 62 2 66|14|1.62|0|2|z26;' +
  'shoeSole|2 0 60 2 62 12 58 22 2 24|14|1.66|0|2|z28;' +
  'umbrellaCanopy|585 825 485 874 345 925 188 968 56 994 4 1002|16|1;' +
  'strawConical|455 0 375 36 275 85 175 142 85 194 24 222 2 228|22|1;' +
  'strawBrim|405 14 360 4 285 12 220 32 212 85 192 142 135 178 55 195 2 198|24|0.98|0|2|brim;' +
  'libCapCrown|216 0 220 55 212 112 172 142 92 152 2 155|20|0.97;' +
  'kerchiefShell|178 65 216 145 225 235 215 325 178 398 102 442 2 456|20|0.99|-0.68|1.36;' +
  'apronBib|190 105 187 145 185 225 194 335|14|0.82|0.72|0.56;' +
  'apronSkirt|226 -165 212 -95 200 -35 192 5|14|0.82|0.7|0.6;' +
  'satchelBag|2 -105 82 -95 96 -35 94 55 80 98 2 104|14|0.56;' +
  'mandarinCollar|105 0 94 25 86 55 84 62|16|0.9;' +
  'waistBelt|194 -22 198 0 194 22|18|0.8;' +
  'scarfBib|2 -145 55 -65 98 5 2 18|8|0.24;' +
  'hairBun|2 -72 68 -55 92 0 72 56 2 74|14|0.9;' +
  'winterLapelCollar|146 432 142 464 126 492 106 496|16|0.88|-0.74|1.48;' +
  'rainCloakLower|274 42 264 125 252 215 234 305|22|0.86|0|2|f14;' +
  'rainCloakUpper|292 256 276 326 246 394 184 444 116 468|22|0.86|0|2|f11;' +
  'umbrellaStretcher|220 896 24 785|8|1';

// key|ptsMm|segs|rSegs|mode(1=lin,2=arch,3=braid)|a|b|flags(1=closed,2=mirrorLR)
const TUBE_TABLE =
  'singleBraid|0 0 0 15 -90 -36 -12 -190 -44 6 -290 -33|14|8|3|0.056|8;' +
  'archBangs|-148 292 102 -75 345 168 0 352 184 75 345 168 148 292 102|14|7|2|0.024|0.014;' +
  'sideSweepFringe|-135 312 118 -32 354 176 88 336 162 162 278 88|14|7|2|0.022|0.018;' +
  'towelNeckArch|-128 345 155 -118 478 38 0 502 -118 118 478 38 128 345 155|16|7|2|0.029|0.007;' +
  'satchelStrap|-135 455 68 -15 315 172 148 155 125 215 95 5 142 175 -128 -15 335 -168 -135 455 -45|24|6|1|0.018|0|1;' +
  'elderBand|-195 225 55 -188 215 -82 0 210 -186 188 215 -82 195 225 55|16|7|2|0.026|0.014;' +
  'ribbonBow|0 0 0 -44 16 12 -46 -16 8 0 0 0 44 16 12 46 -16 8 0 0 0|16|6|1|0.012|0;' +
  'collarFlap|0 32 -50 72 22 32 42 -14 118|8|6|1|0.022|-0.0055;' +
  'scarfTail|0 0 0 22 -55 12 36 -115 5|6|6|1|0.016|-0.0072;' +
  'kerchiefTail|0 0 0 32 -70 -33 55 -143 -47|8|6|1|0.034|-0.0187;' +
  'winterScarfDrape|42 464 132 64 376 186 56 278 190|8|7|1|0.028|-0.005;' +
  'twinBraid|0 0 0 37 -80 -13 47 -173 10 30 -260 43|12|8|3|0.044|7|2;' +
  'towelEnd|0 6 0 -6 -75 10 -13 -150 17|8|7|1|0.031|-0.003|2;' +
  'overallStrap|92 315 158 112 425 108 115 468 -8 105 405 -125 88 245 -158|10|6|1|0.02|0|2;' +
  'towelKnot|0 0 0 70 60 -23 42 -8 -10 56 -26 -6|8|6|2|0.022|0.015|2';

const PRIM_TABLE =
  'legCuff t 59 13 6 12;ankle c 42 38 58 8;beltBuckle t 20 6 6 10;tinyButton s 11 6 5;' +
  'towelStripe t 30 6 6 10;scarfCollar t 96 22 7 14;sleeveCuff t 49 11 6 10;handPalm s 44 10 8;' +
  'handThumb p 14 24 4 6;neck c 58 68 95 10;ear s 34 8 6;noseTip s 14 6 6;glassesLens t 38 5.2 6 16;' +
  'glassesBridge c 4.5 = 34 6;glassesArm c 4.2 = 135 6;hairBackVolume s 162 12 10;sideburnLock p 18 58 5 6;' +
  'ribbonKnot s 18 8 6;hairpin c 6 9 210 6;strawConicalInner t 185 20 6 14;' +
  'strawConicalCord t 135 5.5 5 14 1;strawHatBand t 212 16 7 20;towelWrapBand t 205 42 9 18;' +
  'hoeHandle c 17 19 960 7;hoeBlade b 190 130 20;hoeSocket c 30 = 52 7;' +
  'shovelGrip p 12 75 4 6;shovelBlade b 180 18 220;shovelTip k 92 88 4;sickleHandle c 16 18 210 7;' +
  'sickleArc t 140 15 6 12 0.88;bucketBody c 145 114 250 12;bucketHoop t 138 9 5 14;bucketBail t 140 8 5 12 1;' +
  'bucketWater c 128 = 18 12;ledgerCover b 190 240 24;ledgerPages b 176 224 28;pencil c 8 = 160 6;' +
  'basketBody c 175 118 230 12;basketRim t 175 16 6 14;basketArch t 160 13 5 12 1;winterScarfRing t 114 29 8 18;' +
  'rainCloakCollar t 116 16 6 16;umbrellaShaft c 10 12 980 6;umbrellaHandle c 17 16 110 7;' +
  'umbrellaFinial c 12 22 42 7;umbrellaHub c 22 = 45 7';

/**
 * Module-level cached shared geometries for all sculpted body parts, hair, hats, accessories, and tools.
 */
export function getCharacterGeometries() {
  if (cachedGeos) return cachedGeos;

  const contactShadow = new THREE.CircleGeometry(0.28, 16);
  contactShadow.rotateX(-PI * 0.5);

  const polarLathe = (n, th0, th1, rFn, y0, ry, rSegs, sz) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const th = th0 + (i / n) * (th1 - th0);
      pts.push([rFn(th), y0 - ry * Math.cos(th)]);
    }
    return createOvalLatheGeo(pts, rSegs, sz);
  };
  const hairCap = (cov, off) => polarLathe(12, PI * (1 - cov), PI - 0.02, (th) => (0.194 + off) * Math.sin(th) * (1 + 0.03 * Math.sin(th)), 0.238, 0.205 + off, 20, 0.96);

  const vSh = new THREE.Shape().moveTo(-0.155, 0).quadraticCurveTo(-0.145, 0.11, 0, 0.148).quadraticCurveTo(0.145, 0.11, 0.155, 0).quadraticCurveTo(0, 0.035, -0.155, 0);
  const curvedVisor = new THREE.ExtrudeGeometry(vSh, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 2, curveSegments: 10 });
  curvedVisor.rotateX(PI * 0.5);
  {
    const p = curvedVisor.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - p.getX(i) ** 2 * 1.15 - p.getZ(i) * 0.12);
    p.needsUpdate = true;
    curvedVisor.computeVertexNormals();
  }

  const sSh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i & 1 ? 0.011 : 0.026, a = PI * 0.5 + (i * PI) / 5;
    sSh[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  const redStar = new THREE.ExtrudeGeometry(sSh.closePath(), { depth: 0.008, bevelEnabled: false });
  redStar.translate(0, 0, -0.004);

  const torsoF = TORSO_M.map(([r, y], i) => [i === 0 || i === 10 ? 0.01 : r * 0.94 * (1 - 0.05 * Math.exp(-Math.pow((y - 0.14) / 0.09, 2))), y * 0.992]);
  const makeShell = (pts, lo, hi, pad, sz, segs, pinch) => createOvalLatheGeo(
    pts.slice(lo, hi).map(([r, y], k, arr) => [r + pad - (pinch && k === arr.length - 2 ? 0.016 : 0), y + (pinch && k === 0 ? 0.02 : 0)]),
    segs, sz
  );

  const legK = [[-0.474, 0.002], [-0.468, 0.054], [-0.26, 0.065], [-0.115, 0.078], [-0.045, 0.078], [-0.01, 0.074], [0.018, 0.056], [0.036, 0.002]];
  const armTop = [[-0.005, 0.06], [0.025, 0.05], [0.045, 0.03], [0.054, 0.002]];

  const g = {
    contactShadow: tagSharedGeo(contactShadow),
    sculptedHead: polarLathe(20, 0.02, PI - 0.02, (th) => 0.194 * Math.sin(th) * (1 + 0.048 * Math.sin(2 * th - 0.65) - 0.075 * Math.exp(-Math.pow((th - 0.36) / 0.3, 2))), 0.235, 0.205, 24, 0.94),
    hairCapFull: hairCap(0.56, 0.016),
    hairCapCrew: hairCap(0.47, 0.012),
    towelWrapTop: hairCap(0.45, 0.022),
    curvedVisor: tagSharedGeo(curvedVisor),
    redStar: tagSharedGeo(redStar),
    legSkinned: buildSkinnedLimb([[legK, 18, -0.26, 0.004, 0]], -0.205, -0.315, -0.02, 0.036, 0.35),
    armLongSkinned: buildSkinnedLimb([[[[-0.376, 0.002], [-0.365, 0.04], [-0.202, 0.05], ...armTop], 17, -0.202, -0.002, 0]], -0.152, -0.252, 0.005, 0.054, 0.3),
    armShortSkinned: buildSkinnedLimb([
      [[[-0.188, 0.045], [-0.194, 0.053], [-0.165, 0.054], ...armTop], 10, -0.202, 0, 0],
      [[[-0.378, 0.002], [-0.366, 0.034], [-0.29, 0.041], [-0.202, 0.043], [-0.18, 0.044]], 8, -0.202, -0.002, 1]
    ], -0.152, -0.252, 0.005, 0.054, 0.3),
    torsoMale: createOvalLatheGeo(TORSO_M, 20, 0.78),
    torsoFemale: createOvalLatheGeo(torsoF, 20, 0.78),
    vestMale: makeShell(TORSO_M, 2, 10, 0.013, 0.79, 18),
    vestFemale: makeShell(torsoF, 2, 10, 0.013, 0.79, 18),
    winterVestMale: makeShell(TORSO_M, 1, 10, 0.024, 0.84, 20, true),
    winterVestFemale: makeShell(torsoF, 1, 10, 0.024, 0.84, 20, true)
  };

  for (const row of LATHE_TABLE.split(';')) {
    const [key, str, rs, sz, p0 = 0, pL = 2, tag] = row.split('|');
    const flat = nums(str), pts = [];
    for (let i = 0; i < flat.length; i += 2) pts.push([flat[i] / 1000, flat[i + 1] / 1000]);
    const geo = createOvalLatheGeo(pts, +rs, +sz, +p0 * PI, +pL * PI);
    if (tag === 'hem') {
      const u = geo.attributes.uv;
      for (let i = 0; i < u.count; i++) u.setY(i, u.getY(i) * 0.15);
      u.needsUpdate = true;
    } else if (tag && tag[0] === 'z') {
      geo.translate(0, 0, +tag.slice(1) / 1000);
    } else if (tag) {
      const p = geo.attributes.position, isBrim = tag === 'brim';
      const amp = isBrim ? 0.018 : +tag.slice(1) / 1000, minY = pts[0][1], span = Math.max(0.01, pts[pts.length - 1][1] - minY);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z), ang = Math.atan2(z, x);
        if (isBrim) {
          if (r > 0.22) p.setY(i, y + Math.cos(ang * 2) * amp * ((r - 0.22) / 0.19));
        } else {
          const lf = 1 - Math.max(0, Math.min(1, (y - minY) / span));
          if (lf > 0.2) {
            const f = Math.sin(ang * 11) * amp * lf * lf, inv = r || 1;
            p.setXYZ(i, x + (x / inv) * f, y + Math.cos(ang * 11) * amp * 0.45 * lf * lf, z + (z / inv) * f);
          }
        }
      }
      p.needsUpdate = true;
      geo.computeVertexNormals();
    }
    g[key] = geo;
  }

  g.coatHemFemale = cloneScaled(g.coatHemMale, 1.035, 1.07, 1.035);
  g.waistBeltFemale = cloneScaled(g.waistBelt, 0.9, 0.82, 0.9);
  g.workerCapCrown = cloneScaled(g.libCapCrown, 1.02, 1.15, 1.02);

  for (const row of TUBE_TABLE.split(';')) {
    const [key, str, segs, rSegs, mode, a, b, flags = 0] = row.split('|');
    const na = +a, nb = +b, m = +mode, fl = +flags;
    const rFn = m === 1 ? (t) => na + nb * t : m === 2 ? (t) => na + nb * Math.sin(t * PI) : (t) => na * (1 - 0.42 * t) * (1 + 0.12 * Math.sin(t * PI * nb));
    if (fl === 2) {
      g[`${key}L`] = createTaperedTubeGeo(str, +segs, rFn, +rSegs, false, 1);
      g[`${key}R`] = createTaperedTubeGeo(str, +segs, rFn, +rSegs, false, -1);
    } else {
      g[key] = createTaperedTubeGeo(str, +segs, rFn, +rSegs, fl === 1);
    }
  }

  for (const row of PRIM_TABLE.split(';')) {
    const [key, kind, ...raw] = row.split(' ');
    const v = raw.map((x, i) => (x === '=' ? +raw[i - 1] : +x)), m = (i) => v[i] / 1000;
    g[key] = tagSharedGeo(
      kind === 'c' ? new THREE.CylinderGeometry(m(0), m(1), m(2), v[3])
        : kind === 't' ? new THREE.TorusGeometry(m(0), m(1), v[2], v[3], v[4] ? v[4] * PI : TAU)
          : kind === 's' ? new THREE.SphereGeometry(m(0), v[1], v[2])
            : kind === 'b' ? new THREE.BoxGeometry(m(0), m(1), m(2))
              : kind === 'p' ? new THREE.CapsuleGeometry(m(0), m(1), v[2], v[3])
                : new THREE.ConeGeometry(m(0), m(1), v[2])
    );
  }
  g.apronTieBow = g.ribbonBow;
  g.shovelHandle = g.hoeHandle;
  g.hairpinBead = g.noseTip;

  cachedGeos = g;
  return cachedGeos;
}
