import * as THREE from 'three';
import { resolveVillagerAppearance } from '../data/villagerRoster.js';

const DEFAULT_APPEARANCE = {
  skin: 'warm',
  hairStyle: 'short_crop',
  hairColor: 'ink_black',
  hat: 'straw_brim',
  outfitStyle: 'mao_jacket',
  outfitColor: 'indigo_blue',
  pantsColor: 'deep_navy',
  accessory: 'none',
  tool: 'hoe',
  bodyScale: { h: 1.0, w: 1.0 },
  expression: 'smile'
};

let cachedPalette = null;
let cachedGeos = null;

function createSharedMat(color, opts = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.86,
    metalness: opts.metalness ?? 0.04,
    ...(opts.side ? { side: opts.side } : {})
  });
  mat.userData.sharedVillagerMat = true;
  return mat;
}

function tagSharedGeo(geo) {
  geo.userData.sharedVillagerGeo = true;
  geo.userData.shared = true;
  return geo;
}

/**
 * Module-level cached shared material palette for all 3D sculpted villagers.
 * Zero per-character material allocations; protected from disposeGroup().
 */
export function getCharacterPalette() {
  if (cachedPalette) return cachedPalette;

  cachedPalette = {
    skin: {
      fair: createSharedMat(0xf5cfa8, { roughness: 0.72 }),
      warm: createSharedMat(0xe8b88a, { roughness: 0.74 }),
      tan: createSharedMat(0xd59a69, { roughness: 0.76 }),
      bronze: createSharedMat(0xb87a4b, { roughness: 0.78 })
    },
    hair: {
      ink_black: createSharedMat(0x1f1d20, { roughness: 0.78 }),
      charcoal: createSharedMat(0x3c3a3e, { roughness: 0.80 }),
      warm_brown: createSharedMat(0x5c3f2e, { roughness: 0.78 }),
      silver_grey: createSharedMat(0xb8bec4, { roughness: 0.76 })
    },
    outfit: {
      indigo_blue: createSharedMat(0x2d4d73, { roughness: 0.88 }),
      army_green: createSharedMat(0x52643d, { roughness: 0.88 }),
      terracotta_red: createSharedMat(0xc44b3b, { roughness: 0.86 }),
      slate_grey: createSharedMat(0x6b747d, { roughness: 0.88 }),
      ochre_cotton: createSharedMat(0xc4954c, { roughness: 0.90 }),
      cream_shirt: createSharedMat(0xefe7d5, { roughness: 0.84 }),
      forest_green: createSharedMat(0x386646, { roughness: 0.88 }),
      plum_floral: createSharedMat(0x8b4260, { roughness: 0.86 }),
      navy_blue: createSharedMat(0x24344d, { roughness: 0.88 }),
      mustard_cloth: createSharedMat(0xbf8e32, { roughness: 0.88 })
    },
    pants: {
      deep_navy: createSharedMat(0x1e2b3e, { roughness: 0.90 }),
      charcoal: createSharedMat(0x34383d, { roughness: 0.90 }),
      khaki: createSharedMat(0x9e8863, { roughness: 0.90 }),
      olive: createSharedMat(0x465337, { roughness: 0.90 }),
      indigo: createSharedMat(0x2b4363, { roughness: 0.90 })
    },
    shoe: createSharedMat(0x262324, { roughness: 0.88 }),
    shoeSole: createSharedMat(0xd8d0c0, { roughness: 0.92 }),
    eye: createSharedMat(0x161414, { roughness: 0.22, metalness: 0.05 }),
    blush: createSharedMat(0xe8847c, { roughness: 0.78 }),
    mouth: createSharedMat(0x8f443c, { roughness: 0.74 }),
    redRibbon: createSharedMat(0xd9362b, { roughness: 0.78 }),
    redKerchief: createSharedMat(0xd63d34, { roughness: 0.84, side: THREE.DoubleSide }),
    whiteCloth: createSharedMat(0xf2ede2, { roughness: 0.86 }),
    apronCloth: createSharedMat(0xe4decb, { roughness: 0.90 }),
    floralDot: createSharedMat(0xf5c85c, { roughness: 0.78 }),
    strawHat: createSharedMat(0xd9b56a, { roughness: 0.84, side: THREE.DoubleSide }),
    bambooHat: createSharedMat(0xc49e52, { roughness: 0.84, side: THREE.DoubleSide }),
    hatBand: createSharedMat(0x3a2b1e, { roughness: 0.88 }),
    liberationCap: createSharedMat(0x4f6239, { roughness: 0.86 }),
    blueWorkerCap: createSharedMat(0x2c496e, { roughness: 0.86 }),
    capVisor: createSharedMat(0x1f2e42, { roughness: 0.82 }),
    satchelCanvas: createSharedMat(0x7d7b54, { roughness: 0.90 }),
    satchelStrap: createSharedMat(0x615f42, { roughness: 0.90 }),
    belt: createSharedMat(0x3b2d22, { roughness: 0.82 }),
    buckle: createSharedMat(0xc8a44d, { roughness: 0.42, metalness: 0.48 }),
    button: createSharedMat(0x2b2725, { roughness: 0.65 }),
    glassesRim: createSharedMat(0x222020, { roughness: 0.42, metalness: 0.35 }),
    toolWood: createSharedMat(0x8a5f38, { roughness: 0.82 }),
    toolIron: createSharedMat(0x4a5057, { roughness: 0.42, metalness: 0.48 }),
    bambooBasket: createSharedMat(0xbfa05e, { roughness: 0.86 }),
    basketRim: createSharedMat(0x8c6d35, { roughness: 0.86 }),
    ledgerRed: createSharedMat(0xb8322a, { roughness: 0.76 }),
    ledgerPage: createSharedMat(0xf4eedc, { roughness: 0.90 }),
    waterCyan: createSharedMat(0x5bb9cf, { roughness: 0.20, metalness: 0.12 }),
    woodPin: createSharedMat(0x6b4423, { roughness: 0.72 })
  };

  return cachedPalette;
}

/**
 * Module-level cached shared geometries for all villager body parts, hairstyles,
 * headwear, outfits, accessories, and tools.
 */
function getCharacterGeometries() {
  if (cachedGeos) return cachedGeos;

  cachedGeos = {
    // Legs & shoes
    legTrouser: tagSharedGeo(new THREE.CylinderGeometry(0.088, 0.072, 0.40, 10)),
    legCuff: tagSharedGeo(new THREE.CylinderGeometry(0.078, 0.076, 0.056, 10)),
    ankle: tagSharedGeo(new THREE.CylinderGeometry(0.052, 0.048, 0.06, 8)),
    shoeSole: tagSharedGeo(new THREE.BoxGeometry(0.116, 0.024, 0.196)),
    shoeUpper: tagSharedGeo(new THREE.BoxGeometry(0.110, 0.072, 0.172)),
    shoeToe: tagSharedGeo(new THREE.SphereGeometry(0.056, 8, 6)),

    // Torso & outfit base
    pelvisHem: tagSharedGeo(new THREE.CylinderGeometry(0.186, 0.214, 0.14, 12)),
    torsoCore: tagSharedGeo(new THREE.CylinderGeometry(0.205, 0.184, 0.44, 12)),
    shoulderYoke: tagSharedGeo(new THREE.SphereGeometry(0.208, 12, 8)),
    collarRing: tagSharedGeo(new THREE.CylinderGeometry(0.094, 0.126, 0.066, 10)),
    waistBelt: tagSharedGeo(new THREE.CylinderGeometry(0.198, 0.198, 0.048, 12)),
    beltBuckle: tagSharedGeo(new THREE.BoxGeometry(0.052, 0.056, 0.022)),

    // Outfit details
    placket: tagSharedGeo(new THREE.BoxGeometry(0.036, 0.38, 0.020)),
    tinyButton: tagSharedGeo(new THREE.SphereGeometry(0.014, 6, 5)),
    chestPocket: tagSharedGeo(new THREE.BoxGeometry(0.084, 0.082, 0.022)),
    pocketFlap: tagSharedGeo(new THREE.BoxGeometry(0.088, 0.022, 0.026)),
    vestOuter: tagSharedGeo(new THREE.CylinderGeometry(0.212, 0.192, 0.39, 12)),
    lapelDiag: tagSharedGeo(new THREE.BoxGeometry(0.028, 0.17, 0.022)),
    lapelVert: tagSharedGeo(new THREE.BoxGeometry(0.026, 0.26, 0.020)),
    floralDot: tagSharedGeo(new THREE.SphereGeometry(0.017, 6, 5)),
    overallBib: tagSharedGeo(new THREE.BoxGeometry(0.21, 0.22, 0.038)),
    overallStrap: tagSharedGeo(new THREE.BoxGeometry(0.042, 0.22, 0.024)),
    overallBackStrap: tagSharedGeo(new THREE.BoxGeometry(0.042, 0.28, 0.024)),
    collarFlap: tagSharedGeo(new THREE.BoxGeometry(0.072, 0.052, 0.018)),
    penClip: tagSharedGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.065, 5)),
    apronSkirt: tagSharedGeo(new THREE.BoxGeometry(0.27, 0.34, 0.026)),
    apronBib: tagSharedGeo(new THREE.BoxGeometry(0.18, 0.15, 0.024)),
    apronTie: tagSharedGeo(new THREE.BoxGeometry(0.07, 0.09, 0.024)),

    // Torso accessories
    scarfCollar: tagSharedGeo(new THREE.TorusGeometry(0.105, 0.026, 7, 12)),
    scarfBib: tagSharedGeo(new THREE.ConeGeometry(0.115, 0.18, 4)),
    scarfTip: tagSharedGeo(new THREE.BoxGeometry(0.034, 0.12, 0.016)),
    towelNeckLoop: tagSharedGeo(new THREE.TorusGeometry(0.128, 0.036, 7, 12, Math.PI * 1.35)),
    towelTail: tagSharedGeo(new THREE.BoxGeometry(0.088, 0.31, 0.034)),
    towelStripe: tagSharedGeo(new THREE.BoxGeometry(0.090, 0.022, 0.038)),
    satchelStrap: tagSharedGeo(new THREE.BoxGeometry(0.046, 0.56, 0.024)),
    satchelBag: tagSharedGeo(new THREE.BoxGeometry(0.105, 0.20, 0.185)),
    satchelFlap: tagSharedGeo(new THREE.BoxGeometry(0.116, 0.095, 0.192)),

    // Arms & hands
    shoulderCap: tagSharedGeo(new THREE.SphereGeometry(0.072, 8, 6)),
    upperSleeve: tagSharedGeo(new THREE.CylinderGeometry(0.066, 0.058, 0.20, 8)),
    sleeveCuff: tagSharedGeo(new THREE.CylinderGeometry(0.063, 0.063, 0.036, 8)),
    forearm: tagSharedGeo(new THREE.CylinderGeometry(0.050, 0.044, 0.16, 8)),
    handSphere: tagSharedGeo(new THREE.SphereGeometry(0.056, 8, 6)),

    // Head & expressive face
    neck: tagSharedGeo(new THREE.CylinderGeometry(0.068, 0.078, 0.10, 8)),
    headSphere: tagSharedGeo(new THREE.SphereGeometry(0.215, 12, 10)),
    ear: tagSharedGeo(new THREE.SphereGeometry(0.042, 6, 6)),
    eye: tagSharedGeo(new THREE.SphereGeometry(0.024, 8, 6)),
    eyebrow: tagSharedGeo(new THREE.BoxGeometry(0.056, 0.012, 0.012)),
    nose: tagSharedGeo(new THREE.SphereGeometry(0.020, 6, 6)),
    blush: tagSharedGeo(new THREE.SphereGeometry(0.032, 8, 6)),
    mouthSmile: tagSharedGeo(new THREE.TorusGeometry(0.034, 0.008, 5, 8, Math.PI)),
    mouthCheerful: tagSharedGeo(new THREE.TorusGeometry(0.042, 0.010, 5, 8, Math.PI)),
    mouthGentle: tagSharedGeo(new THREE.TorusGeometry(0.028, 0.007, 5, 8, Math.PI)),
    mouthFirm: tagSharedGeo(new THREE.BoxGeometry(0.056, 0.012, 0.012)),
    glassesLens: tagSharedGeo(new THREE.TorusGeometry(0.044, 0.0065, 6, 12)),
    glassesBridge: tagSharedGeo(new THREE.BoxGeometry(0.044, 0.008, 0.008)),
    glassesArm: tagSharedGeo(new THREE.BoxGeometry(0.008, 0.008, 0.14)),
    mustacheWing: tagSharedGeo(new THREE.BoxGeometry(0.048, 0.018, 0.018)),

    // Hairstyles
    hairCapFull: tagSharedGeo(new THREE.SphereGeometry(0.224, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58)),
    hairCapCrew: tagSharedGeo(new THREE.SphereGeometry(0.221, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.50)),
    hairBackNape: tagSharedGeo(new THREE.SphereGeometry(0.16, 10, 7)),
    sideburn: tagSharedGeo(new THREE.BoxGeometry(0.036, 0.095, 0.065)),
    sidePartFringe: tagSharedGeo(new THREE.BoxGeometry(0.22, 0.068, 0.11)),
    braidBeadLg: tagSharedGeo(new THREE.SphereGeometry(0.052, 8, 6)),
    braidBeadMd: tagSharedGeo(new THREE.SphereGeometry(0.045, 8, 6)),
    braidBeadSm: tagSharedGeo(new THREE.SphereGeometry(0.036, 8, 6)),
    singleBraidLg: tagSharedGeo(new THREE.SphereGeometry(0.068, 8, 6)),
    singleBraidMd: tagSharedGeo(new THREE.SphereGeometry(0.058, 8, 6)),
    singleBraidSm: tagSharedGeo(new THREE.SphereGeometry(0.046, 8, 6)),
    ribbonBow: tagSharedGeo(new THREE.BoxGeometry(0.072, 0.028, 0.028)),
    ribbonKnot: tagSharedGeo(new THREE.SphereGeometry(0.022, 6, 5)),
    hairBun: tagSharedGeo(new THREE.SphereGeometry(0.092, 10, 8)),
    hairpin: tagSharedGeo(new THREE.CylinderGeometry(0.008, 0.010, 0.22, 6)),
    bobSide: tagSharedGeo(new THREE.BoxGeometry(0.068, 0.195, 0.165)),
    bobBack: tagSharedGeo(new THREE.BoxGeometry(0.28, 0.19, 0.10)),
    bobBangs: tagSharedGeo(new THREE.BoxGeometry(0.24, 0.056, 0.06)),
    elderRing: tagSharedGeo(new THREE.TorusGeometry(0.186, 0.046, 7, 12, Math.PI * 1.25)),
    elderTuft: tagSharedGeo(new THREE.SphereGeometry(0.046, 7, 6)),

    // Headwear
    strawConical: tagSharedGeo(new THREE.ConeGeometry(0.47, 0.23, 14)),
    strawConicalInner: tagSharedGeo(new THREE.CylinderGeometry(0.20, 0.22, 0.048, 12)),
    strawConicalTip: tagSharedGeo(new THREE.ConeGeometry(0.058, 0.05, 8)),
    strawBrimDisk: tagSharedGeo(new THREE.CylinderGeometry(0.41, 0.43, 0.026, 16)),
    strawBrimCrown: tagSharedGeo(new THREE.CylinderGeometry(0.175, 0.215, 0.135, 14)),
    strawBrimTop: tagSharedGeo(new THREE.SphereGeometry(0.175, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    strawHatBand: tagSharedGeo(new THREE.CylinderGeometry(0.219, 0.221, 0.034, 14)),
    libCapCrown: tagSharedGeo(new THREE.CylinderGeometry(0.222, 0.234, 0.128, 12)),
    libCapVisor: tagSharedGeo(new THREE.BoxGeometry(0.28, 0.022, 0.15)),
    redStar: tagSharedGeo(new THREE.OctahedronGeometry(0.028, 0)),
    workerCapDome: tagSharedGeo(new THREE.SphereGeometry(0.234, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54)),
    workerCapRim: tagSharedGeo(new THREE.CylinderGeometry(0.232, 0.236, 0.045, 12)),
    towelWrapBand: tagSharedGeo(new THREE.TorusGeometry(0.212, 0.046, 8, 14)),
    towelWrapTop: tagSharedGeo(new THREE.SphereGeometry(0.214, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.45)),
    towelKnotEar: tagSharedGeo(new THREE.ConeGeometry(0.052, 0.145, 7)),
    kerchiefDome: tagSharedGeo(new THREE.SphereGeometry(0.235, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58)),
    kerchiefDrape: tagSharedGeo(new THREE.BoxGeometry(0.052, 0.19, 0.16)),
    kerchiefTail: tagSharedGeo(new THREE.ConeGeometry(0.065, 0.17, 5)),

    // Tools
    hoeHandle: tagSharedGeo(new THREE.CylinderGeometry(0.019, 0.021, 0.96, 6)),
    hoeBlade: tagSharedGeo(new THREE.BoxGeometry(0.20, 0.135, 0.024)),
    hoeSocket: tagSharedGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.055, 6)),
    shovelHandle: tagSharedGeo(new THREE.CylinderGeometry(0.019, 0.021, 0.98, 6)),
    shovelGrip: tagSharedGeo(new THREE.BoxGeometry(0.095, 0.024, 0.024)),
    shovelBlade: tagSharedGeo(new THREE.BoxGeometry(0.185, 0.022, 0.23)),
    shovelTip: tagSharedGeo(new THREE.ConeGeometry(0.095, 0.09, 4)),
    sickleHandle: tagSharedGeo(new THREE.CylinderGeometry(0.018, 0.020, 0.22, 6)),
    sickleArc: tagSharedGeo(new THREE.TorusGeometry(0.145, 0.017, 5, 10, Math.PI * 0.88)),
    bucketBody: tagSharedGeo(new THREE.CylinderGeometry(0.15, 0.118, 0.26, 10)),
    bucketHoop: tagSharedGeo(new THREE.TorusGeometry(0.142, 0.010, 5, 12)),
    bucketBail: tagSharedGeo(new THREE.TorusGeometry(0.145, 0.009, 5, 10, Math.PI)),
    bucketWater: tagSharedGeo(new THREE.CylinderGeometry(0.134, 0.134, 0.020, 10)),
    ledgerCover: tagSharedGeo(new THREE.BoxGeometry(0.20, 0.25, 0.028)),
    ledgerPages: tagSharedGeo(new THREE.BoxGeometry(0.184, 0.232, 0.032)),
    pencil: tagSharedGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.17, 5)),
    basketBody: tagSharedGeo(new THREE.CylinderGeometry(0.18, 0.122, 0.24, 10)),
    basketRim: tagSharedGeo(new THREE.TorusGeometry(0.18, 0.018, 6, 12)),
    basketArch: tagSharedGeo(new THREE.TorusGeometry(0.165, 0.014, 5, 10, Math.PI))
  };

  return cachedGeos;
}

function addPart(parent, geo, mat, x, y, z, opts = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (opts.rx || opts.ry || opts.rz) {
    m.rotation.set(opts.rx || 0, opts.ry || 0, opts.rz || 0);
  }
  if (opts.sx !== undefined || opts.sy !== undefined || opts.sz !== undefined) {
    m.scale.set(opts.sx ?? 1, opts.sy ?? 1, opts.sz ?? 1);
  }
  m.castShadow = Boolean(opts.castShadow);
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

function normalizeAppearance(villager) {
  let resolved = null;
  try {
    if (typeof resolveVillagerAppearance === 'function') {
      resolved = resolveVillagerAppearance(villager);
    }
  } catch {
    resolved = null;
  }
  const direct = villager && villager.appearance && typeof villager.appearance === 'object'
    ? villager.appearance
    : null;
  const merged = {
    ...DEFAULT_APPEARANCE,
    ...(resolved || {}),
    ...(direct || {})
  };
  const bs = merged.bodyScale && typeof merged.bodyScale === 'object' ? merged.bodyScale : DEFAULT_APPEARANCE.bodyScale;
  const h = typeof bs.h === 'number' && Number.isFinite(bs.h) ? Math.min(1.12, Math.max(0.84, bs.h)) : 1.0;
  const w = typeof bs.w === 'number' && Number.isFinite(bs.w) ? Math.min(1.14, Math.max(0.84, bs.w)) : 1.0;
  merged.bodyScale = { h, w };
  return merged;
}

function buildLeg(geos, pal, pantsMat, skinMat) {
  const leg = new THREE.Group();
  // Hip pivot is at y = 0.56 in character root, so bottom of shoe sole rests at local y = -0.56 (world y = 0)
  addPart(leg, geos.legTrouser, pantsMat, 0, -0.20, 0);
  addPart(leg, geos.legCuff, pal.whiteCloth, 0, -0.405, 0);
  addPart(leg, geos.ankle, skinMat, 0, -0.455, 0);
  // Cloth shoe with crisp pale cotton sole (千层底布鞋)
  addPart(leg, geos.shoeSole, pal.shoeSole, 0, -0.548, 0.032);
  addPart(leg, geos.shoeUpper, pal.shoe, 0, -0.502, 0.022);
  addPart(leg, geos.shoeToe, pal.shoe, 0, -0.510, 0.104, { sx: 0.96, sy: 0.64, sz: 0.86 });
  return leg;
}

function buildArm(geos, pal, sleeveMat, cuffMat, skinMat) {
  const arm = new THREE.Group();
  addPart(arm, geos.shoulderCap, sleeveMat, 0, -0.01, 0);
  addPart(arm, geos.upperSleeve, sleeveMat, 0, -0.105, 0);
  addPart(arm, geos.sleeveCuff, cuffMat, 0, -0.208, 0);
  addPart(arm, geos.forearm, skinMat, 0, -0.292, 0.020, { rx: -0.18 });
  addPart(arm, geos.handSphere, skinMat, 0, -0.376, 0.044);
  return arm;
}

function attachToolToArm(rightArm, tool, geos, pal) {
  const toolGroup = new THREE.Group();
  toolGroup.position.set(0, -0.376, 0.052);
  rightArm.add(toolGroup);

  if (tool === 'shovel') {
    addPart(toolGroup, geos.shovelHandle, pal.toolWood, 0, -0.06, 0.30, { rx: Math.PI * 0.42 });
    addPart(toolGroup, geos.shovelGrip, pal.toolWood, 0, 0.08, -0.17);
    addPart(toolGroup, geos.shovelBlade, pal.toolIron, 0, -0.21, 0.78, { rx: Math.PI * 0.42 });
    addPart(toolGroup, geos.shovelTip, pal.toolIron, 0, -0.25, 0.91, { rx: Math.PI * 0.92, ry: Math.PI * 0.25, sx: 1.0, sy: 1.0, sz: 0.25 });
  } else if (tool === 'sickle') {
    addPart(toolGroup, geos.sickleHandle, pal.toolWood, 0, -0.02, 0.08, { rx: Math.PI * 0.48 });
    addPart(toolGroup, geos.sickleArc, pal.toolIron, 0.06, 0.01, 0.25, { rx: Math.PI * 0.5, rz: -0.55, sy: 1.0, sz: 0.35 });
  } else if (tool === 'bucket') {
    const hang = new THREE.Group();
    hang.position.set(-0.02, -0.06, 0.02);
    toolGroup.add(hang);
    addPart(hang, geos.bucketBail, pal.toolIron, 0, -0.02, 0);
    addPart(hang, geos.bucketBody, pal.toolWood, 0, -0.16, 0);
    addPart(hang, geos.bucketHoop, pal.toolIron, 0, -0.09, 0, { rx: Math.PI * 0.5 });
    addPart(hang, geos.bucketHoop, pal.toolIron, 0, -0.22, 0, { rx: Math.PI * 0.5, sx: 0.88, sy: 0.88, sz: 1.0 });
    addPart(hang, geos.bucketWater, pal.waterCyan, 0, -0.045, 0);
  } else if (tool === 'clipboard') {
    const board = new THREE.Group();
    board.position.set(0.08, 0.05, 0.14);
    board.rotation.set(-0.42, -0.24, 0.10);
    toolGroup.add(board);
    addPart(board, geos.ledgerCover, pal.ledgerRed, 0, 0, 0);
    addPart(board, geos.ledgerPages, pal.ledgerPage, 0, 0, 0.004);
    addPart(board, geos.pencil, pal.toolWood, 0.075, 0.02, 0.028, { rz: 0.22 });
  } else if (tool === 'basket') {
    const basket = new THREE.Group();
    basket.position.set(-0.04, -0.05, 0.05);
    toolGroup.add(basket);
    addPart(basket, geos.basketArch, pal.basketRim, 0, -0.02, 0, { ry: Math.PI * 0.5 });
    addPart(basket, geos.basketBody, pal.bambooBasket, 0, -0.15, 0);
    addPart(basket, geos.basketRim, pal.basketRim, 0, -0.03, 0, { rx: Math.PI * 0.5 });
  } else {
    // Default: 'hoe' (铁锄)
    addPart(toolGroup, geos.hoeHandle, pal.toolWood, 0, -0.05, 0.28, { rx: Math.PI * 0.40 });
    addPart(toolGroup, geos.hoeSocket, pal.toolIron, 0, -0.18, 0.72, { rx: Math.PI * 0.40 });
    addPart(toolGroup, geos.hoeBlade, pal.toolIron, 0, -0.25, 0.74, { rx: 0.26 });
  }
}

function addOutfitDetails(torsoPivot, style, outfitMat, pantsMat, geos, pal) {
  if (style === 'cotton_vest') {
    // Sleeveless vest layered cleanly over white cotton undershirt
    addPart(torsoPivot, geos.vestOuter, outfitMat, 0, 0.245, 0, { sx: 1.07, sy: 1.0, sz: 0.80 });
    addPart(torsoPivot, geos.placket, pal.button, 0, 0.26, 0.168, { sx: 0.65, sy: 0.92, sz: 0.75 });
    for (const by of [0.36, 0.26, 0.16]) {
      addPart(torsoPivot, geos.tinyButton, pal.whiteCloth, 0, by, 0.178);
    }
  } else if (style === 'floral_blouse') {
    // Diagonal side-buttoned lapel (斜襟) + festive floral accents
    addPart(torsoPivot, geos.lapelDiag, pal.whiteCloth, 0.055, 0.41, 0.158, { rz: 0.68 });
    addPart(torsoPivot, geos.lapelVert, pal.whiteCloth, 0.112, 0.22, 0.158);
    for (const by of [0.34, 0.25, 0.16]) {
      addPart(torsoPivot, geos.tinyButton, pal.floralDot, 0.114, by, 0.170);
    }
    const dots = [
      [-0.10, 0.35, 0.156],
      [-0.04, 0.24, 0.165],
      [-0.13, 0.18, 0.145],
      [0.03, 0.14, 0.162],
      [-0.08, 0.30, -0.152],
      [0.09, 0.22, -0.154]
    ];
    for (const [dx, dy, dz] of dots) {
      addPart(torsoPivot, geos.floralDot, pal.floralDot, dx, dy, dz, { sx: 1.0, sy: 1.0, sz: 0.45 });
    }
  } else if (style === 'work_overalls') {
    // Bib overalls & dual suspender straps over lighter shirt
    addPart(torsoPivot, geos.overallBib, pantsMat, 0, 0.27, 0.146);
    addPart(torsoPivot, geos.chestPocket, outfitMat, 0, 0.275, 0.168, { sx: 1.25, sy: 0.95, sz: 0.85 });
    for (const sx of [-0.095, 0.095]) {
      addPart(torsoPivot, geos.overallStrap, pantsMat, sx, 0.41, 0.135, { rx: -0.25 });
      addPart(torsoPivot, geos.overallBackStrap, pantsMat, sx, 0.34, -0.142, { rx: 0.12 });
      addPart(torsoPivot, geos.tinyButton, pal.buckle, sx, 0.365, 0.168);
    }
  } else if (style === 'tech_shirt') {
    // Crisp pointed shirt collar + placket + chest pocket with pen clip
    addPart(torsoPivot, geos.collarFlap, pal.whiteCloth, -0.056, 0.468, 0.118, { ry: -0.28, rz: -0.42 });
    addPart(torsoPivot, geos.collarFlap, pal.whiteCloth, 0.056, 0.468, 0.118, { ry: 0.28, rz: 0.42 });
    addPart(torsoPivot, geos.placket, pal.whiteCloth, 0, 0.26, 0.159, { sx: 0.85, sy: 0.95, sz: 0.7 });
    for (const by of [0.38, 0.29, 0.20]) {
      addPart(torsoPivot, geos.tinyButton, pal.button, 0, by, 0.168);
    }
    addPart(torsoPivot, geos.chestPocket, pal.whiteCloth, 0.095, 0.325, 0.156);
    addPart(torsoPivot, geos.penClip, pal.redRibbon, 0.112, 0.365, 0.166, { rz: -0.08 });
  } else if (style === 'apron_tunic') {
    // Work cloth apron tied cleanly at waist
    addPart(torsoPivot, geos.apronSkirt, pal.apronCloth, 0, 0.12, 0.164);
    addPart(torsoPivot, geos.apronBib, pal.apronCloth, 0, 0.33, 0.158);
    addPart(torsoPivot, geos.chestPocket, pal.whiteCloth, 0, 0.16, 0.178, { sx: 1.5, sy: 0.9, sz: 0.65 });
    addPart(torsoPivot, geos.apronTie, pal.apronCloth, -0.032, 0.08, -0.166, { rz: 0.26 });
    addPart(torsoPivot, geos.apronTie, pal.apronCloth, 0.032, 0.08, -0.166, { rz: -0.26 });
  } else {
    // Default: 'mao_jacket' (中山装/人民服: twin chest pockets + dark button placket)
    addPart(torsoPivot, geos.placket, pal.button, 0, 0.255, 0.160, { sx: 0.72, sy: 0.96, sz: 0.7 });
    for (const by of [0.40, 0.31, 0.22, 0.13]) {
      addPart(torsoPivot, geos.tinyButton, pal.button, 0, by, 0.170);
    }
    for (const px of [-0.095, 0.095]) {
      addPart(torsoPivot, geos.chestPocket, outfitMat, px, 0.325, 0.156);
      addPart(torsoPivot, geos.pocketFlap, pal.button, px, 0.362, 0.162, { sy: 0.72 });
      addPart(torsoPivot, geos.chestPocket, outfitMat, px, 0.155, 0.158, { sx: 1.06, sy: 1.05 });
    }
  }
}

function addTorsoAccessory(torsoPivot, accessory, geos, pal) {
  if (accessory === 'red_scarf') {
    addPart(torsoPivot, geos.scarfCollar, pal.redRibbon, 0, 0.482, 0.01, { rx: Math.PI * 0.52 });
    addPart(torsoPivot, geos.scarfBib, pal.redRibbon, 0, 0.395, 0.164, { rx: Math.PI, ry: Math.PI * 0.25, sx: 1.15, sy: 1.0, sz: 0.28 });
    addPart(torsoPivot, geos.scarfTip, pal.redRibbon, -0.022, 0.335, 0.174, { rz: 0.22 });
    addPart(torsoPivot, geos.scarfTip, pal.redRibbon, 0.022, 0.335, 0.174, { rz: -0.22 });
  } else if (accessory === 'towel_neck') {
    // Iconic 1960s farmer white cotton towel draped over both shoulders (搭肩毛巾)
    addPart(torsoPivot, geos.towelNeckLoop, pal.whiteCloth, 0, 0.485, -0.015, { rx: Math.PI * 0.5, rz: Math.PI * 0.82 });
    for (const sx of [-0.118, 0.118]) {
      addPart(torsoPivot, geos.towelTail, pal.whiteCloth, sx, 0.325, 0.158, { rx: -0.06 });
      addPart(torsoPivot, geos.towelStripe, pal.redRibbon, sx, 0.205, 0.168);
    }
  } else if (accessory === 'satchel') {
    // Diagonal canvas strap across chest + side pouch on left hip (+X, clear of right-hand tool)
    addPart(torsoPivot, geos.satchelStrap, pal.satchelStrap, 0, 0.28, 0.168, { rz: 0.62 });
    addPart(torsoPivot, geos.satchelStrap, pal.satchelStrap, 0, 0.28, -0.164, { rz: -0.62 });
    addPart(torsoPivot, geos.satchelBag, pal.satchelCanvas, 0.215, 0.075, 0.015);
    addPart(torsoPivot, geos.satchelFlap, pal.satchelStrap, 0.222, 0.128, 0.015);
  }
}

function addHairStyle(headGroup, hairStyle, hairMat, hat, geos, pal) {
  const wearingTightCap = hat === 'liberation_cap' || hat === 'blue_worker_cap';

  if (hairStyle === 'balding_elder') {
    // Smooth warm crown + sculpted horseshoe hair ring around back and temples
    addPart(headGroup, geos.elderRing, hairMat, 0, 0.215, -0.025, { rx: Math.PI * 0.5, rz: -Math.PI * 0.12 });
    addPart(headGroup, geos.elderTuft, hairMat, -0.195, 0.215, 0.045, { sx: 0.65, sy: 0.9, sz: 0.9 });
    addPart(headGroup, geos.elderTuft, hairMat, 0.195, 0.215, 0.045, { sx: 0.65, sy: 0.9, sz: 0.9 });
    return;
  }

  if (hairStyle === 'crew') {
    addPart(headGroup, geos.hairCapCrew, hairMat, 0, 0.226, -0.008, { sx: 0.98, sy: 1.02, sz: 0.97 });
    addPart(headGroup, geos.hairBackNape, hairMat, 0, 0.195, -0.095, { sx: 1.12, sy: 0.85, sz: 0.80 });
    return;
  }

  // Shared neat hair crown for the other 6 styles
  addPart(headGroup, geos.hairCapFull, hairMat, 0, 0.222, -0.012, { sx: 0.99, sy: 1.03, sz: 0.98 });
  addPart(headGroup, geos.hairBackNape, hairMat, 0, 0.185, -0.092, { sx: 1.15, sy: 0.95, sz: 0.85 });

  if (hairStyle === 'short_crop') {
    addPart(headGroup, geos.sideburn, hairMat, -0.192, 0.195, 0.042);
    addPart(headGroup, geos.sideburn, hairMat, 0.192, 0.195, 0.042);
  } else if (hairStyle === 'side_part') {
    addPart(headGroup, geos.sidePartFringe, hairMat, 0.032, 0.342, 0.128, { rz: -0.18 });
    addPart(headGroup, geos.sideburn, hairMat, -0.192, 0.195, 0.042);
    addPart(headGroup, geos.sideburn, hairMat, 0.192, 0.195, 0.042);
  } else if (hairStyle === 'twin_braids') {
    // Two iconic hanging braided pigtails with bright red ribbons!
    addPart(headGroup, geos.bobBangs, hairMat, 0, 0.345, 0.132, { sx: 0.88, sy: 0.85, sz: 0.9 });
    for (const side of [-1, 1]) {
      const bx = side * 0.196;
      addPart(headGroup, geos.braidBeadLg, hairMat, bx, 0.155, -0.042);
      addPart(headGroup, geos.braidBeadMd, hairMat, bx + side * 0.014, 0.088, -0.056);
      addPart(headGroup, geos.braidBeadSm, hairMat, bx + side * 0.022, 0.026, -0.062);
      // Bright red hair ribbon bow at braid tie
      addPart(headGroup, geos.ribbonBow, pal.redRibbon, bx + side * 0.024, -0.012, -0.052, { rz: side * 0.25 });
      addPart(headGroup, geos.ribbonKnot, pal.redRibbon, bx + side * 0.024, -0.012, -0.038);
    }
  } else if (hairStyle === 'single_braid') {
    // Single thicker braid draping down the back with bright red tie
    addPart(headGroup, geos.singleBraidLg, hairMat, 0, 0.145, -0.215);
    addPart(headGroup, geos.singleBraidMd, hairMat, 0, 0.065, -0.228);
    addPart(headGroup, geos.singleBraidSm, hairMat, 0, -0.008, -0.232);
    addPart(headGroup, geos.ribbonBow, pal.redRibbon, 0, -0.052, -0.236);
    addPart(headGroup, geos.ribbonKnot, pal.redRibbon, 0, -0.052, -0.252);
  } else if (hairStyle === 'bun') {
    const bunY = wearingTightCap ? 0.195 : 0.248;
    addPart(headGroup, geos.hairBun, hairMat, 0, bunY, -0.224);
    addPart(headGroup, geos.hairpin, pal.woodPin, 0, bunY + 0.01, -0.236, { rz: 0.72 });
  } else if (hairStyle === 'bob') {
    // Chin-length rounded bob framing cheeks
    addPart(headGroup, geos.bobSide, hairMat, -0.188, 0.148, 0.012, { rz: 0.08 });
    addPart(headGroup, geos.bobSide, hairMat, 0.188, 0.148, 0.012, { rz: -0.08 });
    addPart(headGroup, geos.bobBack, hairMat, 0, 0.142, -0.158);
    addPart(headGroup, geos.bobBangs, hairMat, 0, 0.342, 0.140);
  }
}

function addHeadwear(headGroup, hat, geos, pal) {
  if (!hat || hat === 'none') return;

  if (hat === 'straw_conical') {
    // Broad woven bamboo conical hat (斗笠)
    addPart(headGroup, geos.strawConical, pal.bambooHat, 0, 0.455, -0.008, { castShadow: true });
    addPart(headGroup, geos.strawConicalInner, pal.hatBand, 0, 0.365, -0.008);
    addPart(headGroup, geos.strawConicalTip, pal.hatBand, 0, 0.578, -0.008);
  } else if (hat === 'straw_brim') {
    // Classic wide-brim farmer straw hat (草帽)
    addPart(headGroup, geos.strawBrimDisk, pal.strawHat, 0, 0.382, -0.005, { castShadow: true });
    addPart(headGroup, geos.strawBrimCrown, pal.strawHat, 0, 0.455, -0.005, { castShadow: true });
    addPart(headGroup, geos.strawBrimTop, pal.strawHat, 0, 0.518, -0.005);
    addPart(headGroup, geos.strawHatBand, pal.hatBand, 0, 0.405, -0.005);
  } else if (hat === 'liberation_cap') {
    // Iconic 1960s olive-green liberation cap + red star emblem (解放帽)
    const cap = new THREE.Group();
    cap.position.set(0, 0.395, -0.006);
    cap.rotation.x = -0.09;
    headGroup.add(cap);
    addPart(cap, geos.libCapCrown, pal.liberationCap, 0, 0.025, 0, { castShadow: true });
    addPart(cap, geos.libCapVisor, pal.liberationCap, 0, -0.032, 0.195, { rx: 0.22 });
    addPart(cap, geos.redStar, pal.redRibbon, 0, 0.028, 0.232, { sx: 1.0, sy: 1.0, sz: 0.45 });
  } else if (hat === 'blue_worker_cap') {
    // Rounded indigo/navy worker cap + stiff dark visor (蓝布工帽)
    const cap = new THREE.Group();
    cap.position.set(0, 0.338, -0.005);
    cap.rotation.x = -0.06;
    headGroup.add(cap);
    addPart(cap, geos.workerCapDome, pal.blueWorkerCap, 0, 0, 0, { castShadow: true });
    addPart(cap, geos.workerCapRim, pal.blueWorkerCap, 0, 0.015, 0);
    addPart(cap, geos.libCapVisor, pal.capVisor, 0, 0.005, 0.198, { rx: 0.22 });
  } else if (hat === 'towel_wrap') {
    // Iconic knotted white headcloth wrap with twin side knot ears (白羊肚手巾)
    addPart(headGroup, geos.towelWrapBand, pal.whiteCloth, 0, 0.358, -0.004, { rx: Math.PI * 0.52, castShadow: true });
    addPart(headGroup, geos.towelWrapTop, pal.whiteCloth, 0, 0.285, -0.005, { sx: 1.03, sy: 0.94, sz: 1.02 });
    addPart(headGroup, geos.towelKnotEar, pal.whiteCloth, -0.155, 0.405, 0.135, { rx: 0.28, rz: 0.72 });
    addPart(headGroup, geos.towelKnotEar, pal.whiteCloth, 0.155, 0.405, 0.135, { rx: 0.28, rz: -0.72 });
  } else if (hat === 'red_kerchief') {
    // Draped bright red headscarf tied at nape (红花头巾)
    addPart(headGroup, geos.kerchiefDome, pal.redKerchief, 0, 0.242, -0.018, { rx: -0.22, castShadow: true });
    addPart(headGroup, geos.kerchiefDrape, pal.redKerchief, -0.195, 0.155, -0.025, { rz: 0.10 });
    addPart(headGroup, geos.kerchiefDrape, pal.redKerchief, 0.195, 0.155, -0.025, { rz: -0.10 });
    addPart(headGroup, geos.kerchiefTail, pal.redKerchief, -0.055, 0.095, -0.215, { rx: -0.35, rz: 0.22 });
    addPart(headGroup, geos.kerchiefTail, pal.redKerchief, 0.055, 0.095, -0.215, { rx: -0.35, rz: -0.22 });
  }
}

/**
 * Builds a finely sculpted, articulated low-poly 3D diorama villager (~1.55m tall at scale 1.0)
 * driven by the shared 120-character appearance DNA.
 */
export function createSculptedVillager3D(villager, { mode = 'work', idx = 0 } = {}) {
  const pal = getCharacterPalette();
  const geos = getCharacterGeometries();
  const app = normalizeAppearance(villager);

  const skinMat = pal.skin[app.skin] || pal.skin.warm;
  const hairMat = pal.hair[app.hairColor] || pal.hair.ink_black;
  const outfitMat = pal.outfit[app.outfitColor] || pal.outfit.indigo_blue;
  const pantsMat = pal.pants[app.pantsColor] || pal.pants.deep_navy;

  const root = new THREE.Group();
  root.scale.set(app.bodyScale.w, app.bodyScale.h, app.bodyScale.w);

  // 1. Articulated Legs (pivoted at hip y = 0.56)
  const leftLeg = buildLeg(geos, pal, pantsMat, skinMat);
  leftLeg.position.set(0.105, 0.56, 0);
  root.add(leftLeg);

  const rightLeg = buildLeg(geos, pal, pantsMat, skinMat);
  rightLeg.position.set(-0.105, 0.56, 0);
  root.add(rightLeg);

  // 2. Articulated Torso (pivoted at waist y = 0.58)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.58, 0);
  root.add(torsoPivot);

  const baseTorsoMat = app.outfitStyle === 'cotton_vest' || app.outfitStyle === 'work_overalls'
    ? pal.whiteCloth
    : outfitMat;
  const hemMat = app.outfitStyle === 'work_overalls' ? pantsMat : outfitMat;
  const collarMat = app.outfitStyle === 'tech_shirt' || app.outfitStyle === 'cotton_vest'
    ? pal.whiteCloth
    : outfitMat;

  addPart(torsoPivot, geos.pelvisHem, hemMat, 0, 0.025, 0, { sx: 1.05, sy: 1.0, sz: 0.80 });
  addPart(torsoPivot, geos.torsoCore, baseTorsoMat, 0, 0.245, 0, { sx: 1.06, sy: 1.0, sz: 0.78, castShadow: true });
  addPart(torsoPivot, geos.shoulderYoke, baseTorsoMat, 0, 0.44, 0, { sx: 1.12, sy: 0.42, sz: 0.78 });
  addPart(torsoPivot, geos.collarRing, collarMat, 0, 0.495, 0);
  addPart(torsoPivot, geos.waistBelt, pal.belt, 0, 0.095, 0, { sx: 1.07, sy: 1.0, sz: 0.82 });
  addPart(torsoPivot, geos.beltBuckle, pal.buckle, 0, 0.095, 0.168);

  addOutfitDetails(torsoPivot, app.outfitStyle, outfitMat, pantsMat, geos, pal);
  addTorsoAccessory(torsoPivot, app.accessory, geos, pal);

  // 3. Articulated Arms (pivoted at shoulders x = ±0.24, y = 0.44 inside torsoPivot)
  // Facing +Z: character's anatomical left is +X, anatomical right is -X.
  const sleeveMat = app.outfitStyle === 'cotton_vest' || app.outfitStyle === 'work_overalls'
    ? pal.whiteCloth
    : outfitMat;
  const cuffMat = app.outfitStyle === 'mao_jacket' ? outfitMat : pal.whiteCloth;

  const leftArm = buildArm(geos, pal, sleeveMat, cuffMat, skinMat);
  leftArm.position.set(0.24, 0.44, 0);
  torsoPivot.add(leftArm);

  const rightArm = buildArm(geos, pal, sleeveMat, cuffMat, skinMat);
  rightArm.position.set(-0.24, 0.44, 0);
  torsoPivot.add(rightArm);

  if (mode === 'work') {
    attachToolToArm(rightArm, app.tool, geos, pal);
  }

  // 4. Articulated Head (pivoted at neck y = 0.54 inside torsoPivot)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.54, 0);
  torsoPivot.add(headGroup);

  addPart(headGroup, geos.neck, skinMat, 0, 0.03, 0);
  addPart(headGroup, geos.headSphere, skinMat, 0, 0.215, 0, { sx: 0.97, sy: 1.04, sz: 0.95, castShadow: true });
  addPart(headGroup, geos.ear, skinMat, -0.20, 0.205, 0, { sx: 0.65, sy: 1.05, sz: 0.80 });
  addPart(headGroup, geos.ear, skinMat, 0.20, 0.205, 0, { sx: 0.65, sy: 1.05, sz: 0.80 });

  // Expressive Face (+Z)
  addPart(headGroup, geos.eye, pal.eye, -0.075, 0.218, 0.188);
  addPart(headGroup, geos.eye, pal.eye, 0.075, 0.218, 0.188);

  const browTilt = app.expression === 'determined' ? -0.22 : app.expression === 'gentle' ? 0.14 : 0.06;
  addPart(headGroup, geos.eyebrow, hairMat, -0.075, 0.266, 0.186, { rz: browTilt });
  addPart(headGroup, geos.eyebrow, hairMat, 0.075, 0.266, 0.186, { rz: -browTilt });

  addPart(headGroup, geos.nose, skinMat, 0, 0.186, 0.204, { sx: 0.85, sy: 0.92, sz: 0.88 });
  addPart(headGroup, geos.blush, pal.blush, -0.125, 0.168, 0.172, { sx: 1.15, sy: 0.65, sz: 0.35 });
  addPart(headGroup, geos.blush, pal.blush, 0.125, 0.168, 0.172, { sx: 1.15, sy: 0.65, sz: 0.35 });

  if (app.expression === 'determined') {
    addPart(headGroup, geos.mouthFirm, pal.mouth, 0, 0.136, 0.194);
  } else if (app.expression === 'cheerful') {
    addPart(headGroup, geos.mouthCheerful, pal.mouth, 0, 0.152, 0.192, { rz: Math.PI });
  } else if (app.expression === 'gentle') {
    addPart(headGroup, geos.mouthGentle, pal.mouth, 0, 0.146, 0.194, { rz: Math.PI });
  } else {
    addPart(headGroup, geos.mouthSmile, pal.mouth, 0, 0.148, 0.194, { rz: Math.PI });
  }

  // Face accessories
  if (app.accessory === 'glasses') {
    addPart(headGroup, geos.glassesLens, pal.glassesRim, -0.075, 0.218, 0.206);
    addPart(headGroup, geos.glassesLens, pal.glassesRim, 0.075, 0.218, 0.206);
    addPart(headGroup, geos.glassesBridge, pal.glassesRim, 0, 0.220, 0.210);
    addPart(headGroup, geos.glassesArm, pal.glassesRim, -0.125, 0.220, 0.135, { ry: -0.35 });
    addPart(headGroup, geos.glassesArm, pal.glassesRim, 0.125, 0.220, 0.135, { ry: 0.35 });
  } else if (app.accessory === 'mustache') {
    addPart(headGroup, geos.mustacheWing, hairMat, -0.028, 0.156, 0.202, { rz: 0.22 });
    addPart(headGroup, geos.mustacheWing, hairMat, 0.028, 0.156, 0.202, { rz: -0.22 });
  }

  // Hairstyles & Period Headwear
  addHairStyle(headGroup, app.hairStyle, hairMat, app.hat, geos, pal);
  addHeadwear(headGroup, app.hat, geos, pal);

  const phase = idx * 2.1;
  root.userData.villagerId = villager?.id || null;
  root.userData.mode = mode;
  root.userData.rig = {
    torsoPivot,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    mode,
    phase,
    tool: app.tool
  };

  return root;
}
