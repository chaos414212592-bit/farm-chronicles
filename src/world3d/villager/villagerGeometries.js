import * as THREE from 'three';
import { smoothstep, tagSharedGeo } from './villagerMaterials.js';

let cachedGeos = null;

// ========== Organic Procedural Geometry Builders (Cached Shared Geometries) ==========

/**
 * Creates a smooth tapered tube along a 3D curve with rounded closed caps.
 * Eliminates blocky boxes and bead-chain braids for hair, ribbons, towels, and straps.
 */
function createTaperedTubeGeo(curve, tubularSegs, rFn, radialSegs = 8) {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions = [];
  const uvs = [];
  const indices = [];
  const ringCount = tubularSegs + 1;
  const cols = radialSegs + 1;
  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, P);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);
    // Smoothly pinch tips into soft rounded ends
    const endCap = i === 0 || i === tubularSegs ? 0.002 : 1.0;
    const r = Math.max(0.001, rFn(t) * endCap);

    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const vx = P.x + r * (ca * N.x + sa * B.x);
      const vy = P.y + r * (ca * N.y + sa * B.y);
      const vz = P.z + r * (ca * N.z + sa * B.z);
      positions.push(vx, vy, vz);
      uvs.push(j / radialSegs, t);
    }
  }

  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return tagSharedGeo(geo);
}

/**
 * Builds an ovalized LatheGeometry rotated by Math.PI so u = 0.5 faces +Z
 * and the UV seam is cleanly hidden along the back (-Z).
 */
function createOvalLatheGeo(profilePts, radialSegs = 20, scaleZ = 1.0, phiStart = 0, phiLength = Math.PI * 2) {
  const pts = profilePts.map(([r, y]) => new THREE.Vector2(Math.max(0.0015, r), y));
  const geo = new THREE.LatheGeometry(pts, radialSegs, phiStart, phiLength);
  geo.rotateY(Math.PI);
  if (scaleZ !== 1.0) {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setZ(i, pos.getZ(i) * scaleZ);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return tagSharedGeo(geo);
}

/**
 * Sculpted storybook head (~0.41m tall, ~0.39m wide) with soft tapered chin & warm cheeks.
 * Profile spaced uniformly in polar angle θ so CanvasTexture v maps predictably.
 */
function createSculptedHeadGeo() {
  const steps = 20;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const theta = 0.02 + t * (Math.PI - 0.04);
    const y = 0.235 - 0.205 * Math.cos(theta);
    const chinTaper = Math.exp(-Math.pow((theta - 0.36) / 0.30, 2));
    const cheekFull = Math.sin(2 * theta - 0.65);
    const r = 0.194 * Math.sin(theta) * (1 + 0.048 * cheekFull - 0.075 * chinTaper);
    pts.push([r, y]);
  }
  return createOvalLatheGeo(pts, 24, 0.94);
}

/**
 * Smooth sculpted hair cap hugging the head contour cleanly.
 */
function createHairCapGeo(coverage = 0.56, offset = 0.015) {
  const steps = 12;
  const pts = [];
  const startTheta = Math.PI * (1 - coverage);
  const endTheta = Math.PI - 0.02;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const theta = startTheta + t * (endTheta - startTheta);
    const y = 0.238 - (0.205 + offset) * Math.cos(theta);
    const r = (0.194 + offset) * Math.sin(theta) * (1 + 0.03 * Math.sin(theta));
    pts.push([r, y]);
  }
  return createOvalLatheGeo(pts, 20, 0.96);
}

/**
 * Enveloping chin-length bob hair shell open cleanly across the face (+Z).
 */
function createBobShellGeo() {
  const pts = [
    [0.168, 0.070],
    [0.198, 0.115],
    [0.214, 0.185],
    [0.216, 0.265],
    [0.202, 0.345],
    [0.162, 0.408],
    [0.088, 0.445]
  ];
  // LatheGeometry starts at phi=0 (+Z); after rotateY(PI), phi=0 is -Z,
  // so phiStart = -0.68*PI..+0.68*PI leaves front face (+Z) cleanly framed!
  const phiLength = Math.PI * 1.38;
  const phiStart = -phiLength * 0.5;
  return createOvalLatheGeo(pts, 18, 0.98, phiStart, phiLength);
}

/**
 * Sculpted male & female tailored jacket/tunic torsos with rounded shoulders,
 * contoured waist, and neatly tucked lower core overlapped by the swaying coat hem.
 * Evenly spaced in Y so garment textures align cleanly from collar (v=1) to hem (v=0).
 */
function createTorsoGeo(isFemale) {
  const profile = isFemale
    ? [
      [0.010, -0.050],
      [0.168, -0.040], // tucked inner base beneath animated coat hem
      [0.190, 0.025],
      [0.172, 0.095],  // gently nipped waist
      [0.168, 0.165],
      [0.182, 0.245],
      [0.196, 0.325],  // soft chest
      [0.192, 0.395],  // soft rounded shoulder slope
      [0.155, 0.445],
      [0.092, 0.482],  // neck collar base
      [0.010, 0.488]
    ]
    : [
      [0.010, -0.048],
      [0.166, -0.038], // tucked inner base beneath animated coat hem
      [0.192, 0.028],
      [0.188, 0.105],  // contoured waist
      [0.194, 0.185],
      [0.206, 0.270],
      [0.214, 0.350],  // broader chest & shoulders
      [0.208, 0.415],
      [0.165, 0.455],
      [0.098, 0.486],
      [0.010, 0.492]
    ];
  return createOvalLatheGeo(profile, 20, 0.78);
}

/**
 * Flared lower jacket/blouse coat hem (衣摆) pivoted at waist-hip (torso y = 0.045)
 * for subtle secondary sway. UVs are remapped into [0.0, 0.15] so woven cloth grain,
 * floral calico print, and bottom hem stitching continue seamlessly without pockets.
 */
function createCoatHemGeo(isFemale) {
  const profile = isFemale
    ? [
      [0.186, -0.094], // subtle inward-turned hem lip for cloth thickness
      [0.214, -0.104],
      [0.220, -0.090],
      [0.208, -0.036],
      [0.192, 0.014]
    ]
    : [
      [0.182, -0.088],
      [0.206, -0.096],
      [0.212, -0.082],
      [0.202, -0.030],
      [0.195, 0.014]
    ];
  const geo = createOvalLatheGeo(profile, 20, 0.79);
  const uv = geo.attributes.uv;
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      uv.setY(i, uv.getY(i) * 0.15);
    }
    uv.needsUpdate = true;
  }
  return geo;
}

/**
 * Builds a continuous skinned tubular BufferGeometry from one or more ring segments.
 * Each segment is `{ rings: [{ y, rx, rz?, zOffset?, v }], materialIndex }` ordered
 * from bottom to top (increasing y) for outward-facing counter-clockwise normals.
 * `weightFn(y)` returns `[w0, w1, w2]` for bones `[0, 1, 2]` (normalized to sum 1.0).
 */
function createSkinnedTubeGeo(segments, radialSegs, weightFn) {
  const positions = [];
  const uvs = [];
  const skinIndices = [];
  const skinWeights = [];
  const indices = [];
  const groups = [];
  const cols = radialSegs + 1;
  let baseVert = 0;

  for (const seg of segments) {
    const rings = seg.rings;
    const indexStart = indices.length;

    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i];
      const y = ring.y;
      const rx = Math.max(0.0015, ring.rx);
      const rz = Math.max(0.0015, ring.rz ?? ring.rx);
      const zOff = ring.zOffset || 0;
      const v = ring.v ?? (rings.length > 1 ? i / (rings.length - 1) : 0);

      const rawW = weightFn(y);
      let w0 = Math.max(0, rawW[0] || 0);
      let w1 = Math.max(0, rawW[1] || 0);
      let w2 = Math.max(0, rawW[2] || 0);
      const sum = w0 + w1 + w2;
      if (sum > 1e-6) {
        w0 /= sum;
        w1 /= sum;
        w2 /= sum;
      } else {
        w0 = 0;
        w1 = 1;
        w2 = 0;
      }

      for (let j = 0; j <= radialSegs; j++) {
        const u = j / radialSegs;
        const a = u * Math.PI * 2;
        const x = rx * Math.sin(a);
        const z = zOff + rz * Math.cos(a);
        positions.push(x, y, z);
        uvs.push(u, v);
        skinIndices.push(0, 1, 2, 0);
        skinWeights.push(w0, w1, w2, 0);
      }
    }

    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = baseVert + i * cols + j;
        const b = baseVert + i * cols + (j + 1);
        const c = baseVert + (i + 1) * cols + (j + 1);
        const d = baseVert + (i + 1) * cols + j;
        indices.push(a, b, c);
        indices.push(a, c, d);
      }
    }

    const indexCount = indices.length - indexStart;
    groups.push({ start: indexStart, count: indexCount, materialIndex: seg.materialIndex ?? 0 });
    baseVert += rings.length * cols;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  if (groups.length > 1) {
    for (const g of groups) {
      geo.addGroup(g.start, g.count, g.materialIndex);
    }
  }
  geo.computeVertexNormals();
  return tagSharedGeo(geo);
}

/**
 * Continuous skinned trouser leg tube (hip -> thigh -> knee -> calf -> ankle cuff).
 * Local space origin is the hip bone (y = 0); knee bone is at y = -0.26.
 * Bones: 0 = bodyRoot, 1 = hip (leftLeg/rightLeg), 2 = knee (leftKnee/rightKnee).
 */
function createSkinnedLegGeo() {
  const rings = [
    { y: -0.474, rx: 0.002, v: 0.00 },
    { y: -0.468, rx: 0.054, v: 0.02 },
    { y: -0.438, rx: 0.056, v: 0.08 },
    { y: -0.400, rx: 0.058, v: 0.16 },
    { y: -0.360, rx: 0.060, v: 0.24 },
    { y: -0.325, rx: 0.061, v: 0.30 },
    { y: -0.300, rx: 0.062, v: 0.35 },
    { y: -0.280, rx: 0.063, zOffset: 0.002, v: 0.39 },
    { y: -0.260, rx: 0.065, zOffset: 0.004, v: 0.43 }, // knee center
    { y: -0.240, rx: 0.067, zOffset: 0.003, v: 0.47 },
    { y: -0.215, rx: 0.070, v: 0.52 },
    { y: -0.185, rx: 0.073, v: 0.58 },
    { y: -0.140, rx: 0.076, v: 0.67 },
    { y: -0.090, rx: 0.078, v: 0.77 },
    { y: -0.045, rx: 0.078, v: 0.86 },
    { y: -0.010, rx: 0.074, v: 0.93 },
    { y: 0.018, rx: 0.056, v: 0.98 },
    { y: 0.036, rx: 0.002, v: 1.00 }
  ];

  const legWeightFn = (y) => {
    const tKnee = smoothstep(-0.205, -0.315, y); // smooth ±0.055m transition around knee (-0.26)
    const wRoot = 0.35 * smoothstep(-0.02, 0.036, y); // gentle blend into bodyRoot at hip crown
    const wKnee = (1 - wRoot) * tKnee;
    const wHip = 1 - wRoot - wKnee;
    return [wRoot, wHip, wKnee];
  };

  return createSkinnedTubeGeo([{ rings, materialIndex: 0 }], 12, legWeightFn);
}

function armSkinWeightFn(y) {
  const tElbow = smoothstep(-0.152, -0.252, y); // smooth ±0.050m transition around elbow (-0.202)
  const wTorso = 0.30 * smoothstep(0.005, 0.054, y); // gentle blend into torsoPivot at shoulder dome
  const wElbow = (1 - wTorso) * tElbow;
  const wShoulder = 1 - wTorso - wElbow;
  return [wTorso, wShoulder, wElbow];
}

/**
 * Continuous skinned long-sleeve arm tube (shoulder cap -> upper arm -> elbow -> forearm -> wrist).
 * Local space origin is the shoulder bone (y = 0); elbow bone is at y = -0.202.
 * Bones: 0 = torsoPivot, 1 = shoulder (leftArm/rightArm), 2 = elbow (leftElbow/rightElbow).
 */
function createSkinnedArmLongGeo() {
  const rings = [
    { y: -0.376, rx: 0.002, v: 0.00 },
    { y: -0.365, rx: 0.040, v: 0.03 },
    { y: -0.335, rx: 0.043, v: 0.10 },
    { y: -0.300, rx: 0.046, v: 0.18 },
    { y: -0.265, rx: 0.048, v: 0.26 },
    { y: -0.235, rx: 0.049, v: 0.33 },
    { y: -0.218, rx: 0.050, v: 0.37 },
    { y: -0.202, rx: 0.050, zOffset: -0.002, v: 0.41 }, // elbow center
    { y: -0.185, rx: 0.051, v: 0.45 },
    { y: -0.165, rx: 0.052, v: 0.50 },
    { y: -0.130, rx: 0.054, v: 0.58 },
    { y: -0.085, rx: 0.056, v: 0.68 },
    { y: -0.040, rx: 0.059, v: 0.78 },
    { y: -0.005, rx: 0.060, v: 0.87 },
    { y: 0.025, rx: 0.050, v: 0.94 },
    { y: 0.045, rx: 0.030, v: 0.98 },
    { y: 0.054, rx: 0.002, v: 1.00 }
  ];
  return createSkinnedTubeGeo([{ rings, materialIndex: 0 }], 12, armSkinWeightFn);
}

/**
 * Continuous skinned short-sleeve arm tube using 2 material groups:
 * group 0 (materialIndex 0 = cloth sleeve): shoulder dome -> short sleeve cuff hem
 * group 1 (materialIndex 1 = skin): tucked upper bare arm -> elbow -> bare forearm -> wrist
 */
function createSkinnedArmShortGeo() {
  const skinRings = [
    { y: -0.378, rx: 0.002, v: 0.00 },
    { y: -0.366, rx: 0.034, v: 0.06 },
    { y: -0.330, rx: 0.038, v: 0.24 },
    { y: -0.290, rx: 0.041, v: 0.44 },
    { y: -0.252, rx: 0.042, v: 0.64 },
    { y: -0.226, rx: 0.043, v: 0.77 },
    { y: -0.202, rx: 0.043, zOffset: -0.002, v: 0.89 }, // bare elbow
    { y: -0.180, rx: 0.044, v: 1.00 }                  // tucked cleanly inside sleeve cuff
  ];
  const sleeveRings = [
    { y: -0.188, rx: 0.045, v: 0.00 }, // inner sleeve hem lip meeting skin
    { y: -0.194, rx: 0.053, v: 0.03 }, // outer short-sleeve hem
    { y: -0.165, rx: 0.054, v: 0.15 },
    { y: -0.125, rx: 0.055, v: 0.31 },
    { y: -0.080, rx: 0.057, v: 0.48 },
    { y: -0.040, rx: 0.060, v: 0.64 },
    { y: -0.005, rx: 0.060, v: 0.78 },
    { y: 0.025, rx: 0.050, v: 0.90 },
    { y: 0.045, rx: 0.030, v: 0.97 },
    { y: 0.054, rx: 0.002, v: 1.00 }
  ];
  return createSkinnedTubeGeo(
    [
      { rings: sleeveRings, materialIndex: 0 },
      { rings: skinRings, materialIndex: 1 }
    ],
    12,
    armSkinWeightFn
  );
}

/**
 * Sleeveless sculpted cotton vest shell layered smoothly over shirt torso.
 */
function createVestGeo(isFemale) {
  const pad = 0.011;
  const profile = isFemale
    ? [
      [0.192 + pad, 0.015],
      [0.176 + pad, 0.095],
      [0.170 + pad, 0.175],
      [0.186 + pad, 0.270],
      [0.194 + pad, 0.355],
      [0.176 + pad, 0.425],
      [0.115 + pad, 0.468]
    ]
    : [
      [0.200 + pad, 0.015],
      [0.192 + pad, 0.105],
      [0.198 + pad, 0.195],
      [0.210 + pad, 0.290],
      [0.214 + pad, 0.370],
      [0.192 + pad, 0.435],
      [0.120 + pad, 0.472]
    ];
  return createOvalLatheGeo(profile, 18, 0.79);
}

/**
 * Sculpted rounded cloth shoe (千层底布鞋) upper + curved cotton sole — ZERO boxy bricks!
 */
function createShoeUpperGeo() {
  const pts = [
    [0.002, 0.0],
    [0.056, 0.004],
    [0.058, 0.024],
    [0.050, 0.048],
    [0.036, 0.062],
    [0.002, 0.066]
  ];
  const geo = createOvalLatheGeo(pts, 14, 1.62);
  // Shift slightly forward so heel stays under ankle and toe extends softly forward (+Z)
  geo.translate(0, 0, 0.026);
  return geo;
}

function createShoeSoleGeo() {
  const pts = [
    [0.002, 0.0],
    [0.060, 0.002],
    [0.062, 0.012],
    [0.058, 0.022],
    [0.002, 0.024]
  ];
  const geo = createOvalLatheGeo(pts, 14, 1.66);
  geo.translate(0, 0, 0.028);
  return geo;
}

/**
 * Curved rounded cap visor (crescent peak, NOT a flat box).
 */
function createCurvedVisorGeo() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.155, 0);
  shape.quadraticCurveTo(-0.145, 0.11, 0, 0.148);
  shape.quadraticCurveTo(0.145, 0.11, 0.155, 0);
  shape.quadraticCurveTo(0, 0.035, -0.155, 0);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 10
  });
  geo.rotateX(Math.PI * 0.5);
  // Add gentle arched downward curve across X
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, pos.getY(i) - x * x * 1.15 - z * 0.12);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return tagSharedGeo(geo);
}

/**
 * Crisp sculpted 5-point red star for the iconic 1960s liberation cap.
 */
function createFivePointStarGeo(outerR = 0.028, innerR = 0.012) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = Math.PI * 0.5 + (i * Math.PI) / 5;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: false });
  geo.translate(0, 0, -0.004);
  return tagSharedGeo(geo);
}

/**
 * 1960s-70s quilted rural winter cotton padded vest/jacket outer shell (棉袄/棉马甲外衬).
 * Tapers cleanly inside shoulder arm sockets to prevent arm-swing clipping.
 */
function createWinterVestGeo(isFemale) {
  const pad = 0.022;
  const profile = isFemale
    ? [
      [0.194 + pad, -0.018],
      [0.204 + pad, 0.040],
      [0.188 + pad, 0.115],
      [0.194 + pad, 0.195],
      [0.204 + pad, 0.285],
      [0.200 + pad, 0.355],
      [0.168 + pad, 0.415],
      [0.112 + pad, 0.456]
    ]
    : [
      [0.202 + pad, -0.018],
      [0.212 + pad, 0.045],
      [0.204 + pad, 0.120],
      [0.212 + pad, 0.205],
      [0.220 + pad, 0.295],
      [0.214 + pad, 0.365],
      [0.178 + pad, 0.422],
      [0.118 + pad, 0.460]
    ];
  return createOvalLatheGeo(profile, 20, 0.84);
}

/**
 * Layered Jianghuai woven palm/rice-straw rain cloak (蓑衣) shoulder cape with subtle
 * shaggy bottom-edge thatch flutes.
 */
function createRainCloakLayerGeo(profilePts, scaleZ = 0.86, fluteAmp = 0.012, radialSegs = 22) {
  const geo = createOvalLatheGeo(profilePts, radialSegs, scaleZ);
  const minY = profilePts[0][1];
  const maxY = profilePts[profilePts.length - 1][1];
  const span = Math.max(0.01, maxY - minY);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const lowerFactor = 1 - Math.max(0, Math.min(1, (y - minY) / span));
    if (lowerFactor > 0.2) {
      const ang = Math.atan2(z, x);
      const flute = Math.sin(ang * 11) * fluteAmp * lowerFactor * lowerFactor;
      const r = Math.hypot(x, z) || 1;
      pos.setX(i, x + (x / r) * flute);
      pos.setZ(i, z + (z / r) * flute);
      pos.setY(i, y + Math.cos(ang * 11) * fluteAmp * 0.45 * lowerFactor * lowerFactor);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Traditional 16-rib Jianghuai oiled-paper umbrella canopy (桐油黄/朱红竹骨油纸伞).
 */
function createUmbrellaCanopyGeo() {
  const profile = [
    [0.585, 0.825],
    [0.485, 0.874],
    [0.345, 0.925],
    [0.188, 0.968],
    [0.056, 0.994],
    [0.004, 1.002]
  ];
  return createOvalLatheGeo(profile, 16, 1.0);
}

/**
 * Module-level cached shared geometries for all sculpted body parts, hair, hats, accessories, and tools.
 */
export function getCharacterGeometries() {
  if (cachedGeos) return cachedGeos;

  // Curved organic braid paths — rooted at (0, 0, 0) for secondary swing pivots!
  const makeTwinBraidGeo = (side) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.037, -0.080, -0.013),
      new THREE.Vector3(side * 0.047, -0.173, 0.010),
      new THREE.Vector3(side * 0.030, -0.260, 0.043)
    ]);
    return createTaperedTubeGeo(
      curve,
      12,
      (t) => (0.044 * (1 - 0.42 * t)) * (1 + 0.12 * Math.sin(t * Math.PI * 7)),
      8
    );
  };

  const singleBraidCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.015, -0.090, -0.036),
    new THREE.Vector3(-0.012, -0.190, -0.044),
    new THREE.Vector3(0.006, -0.290, -0.033)
  ]);

  // Sweeping curved forehead bangs (ZERO BoxGeometry bangs!)
  const archBangsCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.148, 0.292, 0.102),
    new THREE.Vector3(-0.075, 0.345, 0.168),
    new THREE.Vector3(0, 0.352, 0.184),
    new THREE.Vector3(0.075, 0.345, 0.168),
    new THREE.Vector3(0.148, 0.292, 0.102)
  ]);

  const sideSweepCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.135, 0.312, 0.118),
    new THREE.Vector3(-0.032, 0.354, 0.176),
    new THREE.Vector3(0.088, 0.336, 0.162),
    new THREE.Vector3(0.162, 0.278, 0.088)
  ]);

  // Draped shoulder towel (搭肩毛巾): rigid upper neck arch + pivot-rooted hanging ends
  const towelArchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.128, 0.345, 0.155),
    new THREE.Vector3(-0.118, 0.478, 0.038),
    new THREE.Vector3(0, 0.502, -0.118),
    new THREE.Vector3(0.118, 0.478, 0.038),
    new THREE.Vector3(0.128, 0.345, 0.155)
  ]);

  const makeTowelEndGeo = (side) => {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.006, 0),
      new THREE.Vector3(-side * 0.006, -0.075, 0.010),
      new THREE.Vector3(-side * 0.013, -0.150, 0.017)
    ]);
    return createTaperedTubeGeo(c, 8, (t) => 0.031 - 0.003 * t, 7);
  };

  // Contoured diagonal satchel strap looping naturally around torso
  const satchelStrapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.135, 0.455, 0.068),
    new THREE.Vector3(-0.015, 0.315, 0.172),
    new THREE.Vector3(0.148, 0.155, 0.125),
    new THREE.Vector3(0.215, 0.095, 0.005),
    new THREE.Vector3(0.142, 0.175, -0.128),
    new THREE.Vector3(-0.015, 0.335, -0.168),
    new THREE.Vector3(-0.135, 0.455, -0.045)
  ], true);

  // Curved overall suspender straps
  const makeOverallStrap = (side) => {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.092, 0.315, 0.158),
      new THREE.Vector3(side * 0.112, 0.425, 0.108),
      new THREE.Vector3(side * 0.115, 0.468, -0.008),
      new THREE.Vector3(side * 0.105, 0.405, -0.125),
      new THREE.Vector3(side * 0.088, 0.245, -0.158)
    ]);
    return createTaperedTubeGeo(c, 10, () => 0.020, 6);
  };

  // Sculpted horseshoe elder hair band
  const elderBandCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.195, 0.225, 0.055),
    new THREE.Vector3(-0.188, 0.215, -0.082),
    new THREE.Vector3(0, 0.210, -0.186),
    new THREE.Vector3(0.188, 0.215, -0.082),
    new THREE.Vector3(0.195, 0.225, 0.055)
  ]);

  // Towel-wrap tucked side knot loops (rooted at (0, 0, 0) for secondary tail pivot)
  const makeKnotLoop = (side) => {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.070, 0.060, -0.023),
      new THREE.Vector3(side * 0.042, -0.008, -0.010),
      new THREE.Vector3(side * 0.056, -0.026, -0.006)
    ]);
    return createTaperedTubeGeo(c, 8, (t) => 0.022 + 0.015 * Math.sin(t * Math.PI), 6);
  };

  // Sculpted winged ribbon bow loop
  const bowLoopCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.044, 0.016, 0.012),
    new THREE.Vector3(-0.046, -0.016, 0.008),
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.044, 0.016, 0.012),
    new THREE.Vector3(0.046, -0.016, 0.008),
    new THREE.Vector3(0, 0, 0)
  ]);

  // Sculpted bamboo conical hat (斗笠) — graceful curved flare, NOT a rigid cone!
  const bambooConicalGeo = createOvalLatheGeo([
    [0.455, 0.000],
    [0.375, 0.036],
    [0.275, 0.085],
    [0.175, 0.142],
    [0.085, 0.194],
    [0.024, 0.222],
    [0.002, 0.228]
  ], 22, 1.0);

  // Softly undulating wide-brim farmer straw hat (草帽)
  const strawBrimGeo = createOvalLatheGeo([
    [0.405, 0.014],
    [0.360, 0.004],
    [0.285, 0.012],
    [0.220, 0.032],
    [0.212, 0.085],
    [0.192, 0.142],
    [0.135, 0.178],
    [0.055, 0.195],
    [0.002, 0.198]
  ], 24, 0.98);
  // Add gentle organic brim wave
  {
    const pos = strawBrimGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      if (r > 0.22) {
        const brimT = (r - 0.22) / 0.19;
        const ang = Math.atan2(z, x);
        pos.setY(i, pos.getY(i) + Math.cos(ang * 2) * 0.018 * brimT);
      }
    }
    pos.needsUpdate = true;
    strawBrimGeo.computeVertexNormals();
  }

  // Soft liberation cap crown (解放帽)
  const libCapCrownGeo = createOvalLatheGeo([
    [0.216, 0.000],
    [0.220, 0.055],
    [0.212, 0.112],
    [0.172, 0.142],
    [0.092, 0.152],
    [0.002, 0.155]
  ], 20, 0.97);

  // Soft blue worker cap dome (蓝布工帽)
  const workerCapCrownGeo = createOvalLatheGeo([
    [0.218, 0.000],
    [0.226, 0.048],
    [0.214, 0.106],
    [0.162, 0.152],
    [0.082, 0.174],
    [0.002, 0.180]
  ], 20, 0.97);

  // Draped calico headscarf dome (红花头巾)
  const kerchiefShellGeo = createOvalLatheGeo([
    [0.178, 0.065],
    [0.216, 0.145],
    [0.225, 0.235],
    [0.215, 0.325],
    [0.178, 0.398],
    [0.102, 0.442],
    [0.002, 0.456]
  ], 20, 0.99, -Math.PI * 0.68, Math.PI * 1.36);

  // Contoured linen apron upper bib (rigid) + lower skirt flap (pivoted at y = 0.115 for secondary sway)
  const apronBibGeo = createOvalLatheGeo([
    [0.190, 0.105],
    [0.187, 0.145],
    [0.185, 0.225],
    [0.194, 0.335]
  ], 14, 0.82, Math.PI * 0.72, Math.PI * 0.56);

  const apronSkirtGeo = createOvalLatheGeo([
    [0.226, -0.165],
    [0.212, -0.095],
    [0.200, -0.035],
    [0.192, 0.005]
  ], 14, 0.82, Math.PI * 0.70, Math.PI * 0.60);

  // Sculpted rounded satchel bag
  const satchelBagGeo = createOvalLatheGeo([
    [0.002, -0.105],
    [0.082, -0.095],
    [0.096, -0.035],
    [0.094, 0.055],
    [0.080, 0.098],
    [0.002, 0.104]
  ], 14, 0.56);

  // Low-cost circular ground contact shadow disk (lies flat in XZ plane)
  const contactShadowGeo = new THREE.CircleGeometry(0.28, 16);
  contactShadowGeo.rotateX(-Math.PI * 0.5);
  tagSharedGeo(contactShadowGeo);

  cachedGeos = {
    // Continuous skinned limbs & rigid terminal cuffs/shoes/hands
    legSkinned: createSkinnedLegGeo(),
    armLongSkinned: createSkinnedArmLongGeo(),
    armShortSkinned: createSkinnedArmShortGeo(),
    contactShadow: contactShadowGeo,

    legCuff: tagSharedGeo(new THREE.TorusGeometry(0.059, 0.013, 6, 12)),
    ankle: tagSharedGeo(new THREE.CylinderGeometry(0.042, 0.038, 0.058, 8)),
    shoeSole: createShoeSoleGeo(),
    shoeUpper: createShoeUpperGeo(),

    // Sculpted torsos, swaying coat hems, collars & vests
    torsoMale: createTorsoGeo(false),
    torsoFemale: createTorsoGeo(true),
    coatHemMale: createCoatHemGeo(false),
    coatHemFemale: createCoatHemGeo(true),
    vestMale: createVestGeo(false),
    vestFemale: createVestGeo(true),
    mandarinCollar: createOvalLatheGeo([
      [0.105, 0.000],
      [0.094, 0.025],
      [0.086, 0.055],
      [0.084, 0.062]
    ], 16, 0.90),
    collarFlap: createTaperedTubeGeo(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.032, -0.05),
        new THREE.Vector3(0.072, 0.022, 0.032),
        new THREE.Vector3(0.042, -0.014, 0.118)
      ]),
      8,
      (t) => 0.022 * (1 - 0.25 * t),
      6
    ),
    waistBelt: createOvalLatheGeo([
      [0.194, -0.022],
      [0.198, 0.000],
      [0.194, 0.022]
    ], 18, 0.80),
    waistBeltFemale: createOvalLatheGeo([
      [0.174, -0.018],
      [0.178, 0.000],
      [0.174, 0.018]
    ], 18, 0.80),
    beltBuckle: tagSharedGeo(new THREE.TorusGeometry(0.020, 0.006, 6, 10)),
    tinyButton: tagSharedGeo(new THREE.SphereGeometry(0.011, 6, 5)),
    overallStrapL: makeOverallStrap(1),
    overallStrapR: makeOverallStrap(-1),
    apronBib: apronBibGeo,
    apronSkirt: apronSkirtGeo,
    apronTieBow: createTaperedTubeGeo(bowLoopCurve, 14, () => 0.015, 6),

    // Organic torso accessories
    towelNeckArch: createTaperedTubeGeo(towelArchCurve, 16, (t) => 0.029 + 0.007 * Math.sin(t * Math.PI), 7),
    towelEndL: makeTowelEndGeo(1),
    towelEndR: makeTowelEndGeo(-1),
    towelStripe: tagSharedGeo(new THREE.TorusGeometry(0.030, 0.006, 6, 10)),
    scarfCollar: tagSharedGeo(new THREE.TorusGeometry(0.096, 0.022, 7, 14)),
    scarfBib: createOvalLatheGeo([
      [0.002, -0.145],
      [0.055, -0.065],
      [0.098, 0.005],
      [0.002, 0.018]
    ], 8, 0.24),
    scarfTail: createTaperedTubeGeo(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.022, -0.055, 0.012),
        new THREE.Vector3(0.036, -0.115, 0.005)
      ]),
      6,
      (t) => 0.016 * (1 - 0.45 * t),
      6
    ),
    satchelStrap: createTaperedTubeGeo(satchelStrapCurve, 24, () => 0.018, 6),
    satchelBag: satchelBagGeo,

    // Rigid arm cuff & soft sculpted hands
    sleeveCuff: tagSharedGeo(new THREE.TorusGeometry(0.049, 0.011, 6, 10)),
    handPalm: tagSharedGeo(new THREE.SphereGeometry(0.044, 10, 8)),
    handThumb: tagSharedGeo(new THREE.CapsuleGeometry(0.014, 0.024, 4, 6)),

    // Sculpted head & subtle 3D features
    neck: tagSharedGeo(new THREE.CylinderGeometry(0.058, 0.068, 0.095, 10)),
    sculptedHead: createSculptedHeadGeo(),
    ear: tagSharedGeo(new THREE.SphereGeometry(0.034, 8, 6)),
    noseTip: tagSharedGeo(new THREE.SphereGeometry(0.014, 6, 6)),
    glassesLens: tagSharedGeo(new THREE.TorusGeometry(0.038, 0.0052, 6, 16)),
    glassesBridge: tagSharedGeo(new THREE.CylinderGeometry(0.0045, 0.0045, 0.034, 6)),
    glassesArm: tagSharedGeo(new THREE.CylinderGeometry(0.0042, 0.0042, 0.135, 6)),

    // Organic sculpted hairstyles
    hairCapFull: createHairCapGeo(0.56, 0.016),
    hairCapCrew: createHairCapGeo(0.47, 0.012),
    hairBackVolume: tagSharedGeo(new THREE.SphereGeometry(0.162, 12, 10)),
    sideburnLock: tagSharedGeo(new THREE.CapsuleGeometry(0.018, 0.058, 5, 6)),
    archBangs: createTaperedTubeGeo(archBangsCurve, 14, (t) => 0.024 + 0.014 * Math.sin(t * Math.PI), 7),
    sideSweepFringe: createTaperedTubeGeo(sideSweepCurve, 14, (t) => 0.022 + 0.018 * Math.sin(t * Math.PI), 7),
    twinBraidL: makeTwinBraidGeo(1),
    twinBraidR: makeTwinBraidGeo(-1),
    singleBraid: createTaperedTubeGeo(
      singleBraidCurve,
      14,
      (t) => (0.056 * (1 - 0.42 * t)) * (1 + 0.12 * Math.sin(t * Math.PI * 8)),
      8
    ),
    ribbonBow: createTaperedTubeGeo(bowLoopCurve, 16, () => 0.012, 6),
    ribbonKnot: tagSharedGeo(new THREE.SphereGeometry(0.018, 8, 6)),
    hairBun: createOvalLatheGeo([
      [0.002, -0.072],
      [0.068, -0.055],
      [0.092, 0.000],
      [0.072, 0.056],
      [0.002, 0.074]
    ], 14, 0.90),
    hairpin: tagSharedGeo(new THREE.CylinderGeometry(0.006, 0.009, 0.21, 6)),
    hairpinBead: tagSharedGeo(new THREE.SphereGeometry(0.015, 7, 6)),
    bobShell: createBobShellGeo(),
    elderBand: createTaperedTubeGeo(elderBandCurve, 16, (t) => 0.026 + 0.014 * Math.sin(t * Math.PI), 7),

    // Organic sculpted headwear
    strawConical: bambooConicalGeo,
    strawConicalInner: tagSharedGeo(new THREE.TorusGeometry(0.185, 0.020, 6, 14)),
    strawConicalCord: tagSharedGeo(new THREE.TorusGeometry(0.135, 0.0055, 5, 14, Math.PI)),
    strawBrim: strawBrimGeo,
    strawHatBand: tagSharedGeo(new THREE.TorusGeometry(0.212, 0.016, 7, 20)),
    libCapCrown: libCapCrownGeo,
    workerCapCrown: workerCapCrownGeo,
    curvedVisor: createCurvedVisorGeo(),
    redStar: createFivePointStarGeo(0.026, 0.011),
    towelWrapBand: tagSharedGeo(new THREE.TorusGeometry(0.205, 0.042, 9, 18)),
    towelWrapTop: createHairCapGeo(0.45, 0.022),
    towelKnotL: makeKnotLoop(1),
    towelKnotR: makeKnotLoop(-1),
    kerchiefShell: kerchiefShellGeo,
    kerchiefTail: createTaperedTubeGeo(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.032, -0.070, -0.033),
        new THREE.Vector3(0.055, -0.143, -0.047)
      ]),
      8,
      (t) => 0.034 * (1 - 0.55 * t),
      6
    ),

    // Tools
    hoeHandle: tagSharedGeo(new THREE.CylinderGeometry(0.017, 0.019, 0.96, 7)),
    hoeBlade: tagSharedGeo(new THREE.BoxGeometry(0.19, 0.13, 0.020)),
    hoeSocket: tagSharedGeo(new THREE.CylinderGeometry(0.030, 0.030, 0.052, 7)),
    shovelHandle: tagSharedGeo(new THREE.CylinderGeometry(0.017, 0.019, 0.98, 7)),
    shovelGrip: tagSharedGeo(new THREE.CapsuleGeometry(0.012, 0.075, 4, 6)),
    shovelBlade: tagSharedGeo(new THREE.BoxGeometry(0.18, 0.018, 0.22)),
    shovelTip: tagSharedGeo(new THREE.ConeGeometry(0.092, 0.088, 4)),
    sickleHandle: tagSharedGeo(new THREE.CylinderGeometry(0.016, 0.018, 0.21, 7)),
    sickleArc: tagSharedGeo(new THREE.TorusGeometry(0.140, 0.015, 6, 12, Math.PI * 0.88)),
    bucketBody: tagSharedGeo(new THREE.CylinderGeometry(0.145, 0.114, 0.25, 12)),
    bucketHoop: tagSharedGeo(new THREE.TorusGeometry(0.138, 0.009, 5, 14)),
    bucketBail: tagSharedGeo(new THREE.TorusGeometry(0.140, 0.008, 5, 12, Math.PI)),
    bucketWater: tagSharedGeo(new THREE.CylinderGeometry(0.128, 0.128, 0.018, 12)),
    ledgerCover: tagSharedGeo(new THREE.BoxGeometry(0.19, 0.24, 0.024)),
    ledgerPages: tagSharedGeo(new THREE.BoxGeometry(0.176, 0.224, 0.028)),
    pencil: tagSharedGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6)),
    basketBody: tagSharedGeo(new THREE.CylinderGeometry(0.175, 0.118, 0.23, 12)),
    basketRim: tagSharedGeo(new THREE.TorusGeometry(0.175, 0.016, 6, 14)),
    basketArch: tagSharedGeo(new THREE.TorusGeometry(0.160, 0.013, 5, 12, Math.PI)),

    // Seasonal & weather gear (pooled shared geometries)
    winterVestMale: createWinterVestGeo(false),
    winterVestFemale: createWinterVestGeo(true),
    winterLapelCollar: createOvalLatheGeo(
      [
        [0.146, 0.432],
        [0.142, 0.464],
        [0.126, 0.492],
        [0.106, 0.496]
      ],
      16,
      0.88,
      -Math.PI * 0.74,
      Math.PI * 1.48
    ),
    winterScarfRing: tagSharedGeo(new THREE.TorusGeometry(0.114, 0.029, 8, 18)),
    winterScarfDrape: createTaperedTubeGeo(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.042, 0.464, 0.132),
        new THREE.Vector3(0.064, 0.376, 0.186),
        new THREE.Vector3(0.056, 0.278, 0.190)
      ]),
      8,
      (t) => 0.028 * (1 - 0.18 * t),
      7
    ),
    rainCloakLower: createRainCloakLayerGeo(
      [
        [0.274, 0.042],
        [0.264, 0.125],
        [0.252, 0.215],
        [0.234, 0.305]
      ],
      0.86,
      0.014,
      22
    ),
    rainCloakUpper: createRainCloakLayerGeo(
      [
        [0.292, 0.256],
        [0.276, 0.326],
        [0.246, 0.394],
        [0.184, 0.444],
        [0.116, 0.468]
      ],
      0.86,
      0.011,
      22
    ),
    rainCloakCollar: tagSharedGeo(new THREE.TorusGeometry(0.116, 0.016, 6, 16)),
    umbrellaShaft: tagSharedGeo(new THREE.CylinderGeometry(0.010, 0.012, 0.98, 6)),
    umbrellaHandle: tagSharedGeo(new THREE.CylinderGeometry(0.017, 0.016, 0.11, 7)),
    umbrellaCanopy: createUmbrellaCanopyGeo(),
    umbrellaFinial: tagSharedGeo(new THREE.CylinderGeometry(0.012, 0.022, 0.042, 7)),
    umbrellaHub: tagSharedGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.045, 7)),
    umbrellaStretcher: createOvalLatheGeo(
      [
        [0.220, 0.896],
        [0.024, 0.785]
      ],
      8,
      1.0
    )
  };

  return cachedGeos;
}
