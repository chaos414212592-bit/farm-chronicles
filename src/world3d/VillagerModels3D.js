import * as THREE from 'three';
import {
  resolveVillagerAppearance,
  getRosterById,
  getRosterByName
} from '../data/villagerRoster.js';
import {
  DEFAULT_APPEARANCE,
  VALID_EXPRESSIONS,
  getContactShadowMaterial,
  getFaceMaterial,
  getClothMaterial,
  getCharacterPalette
} from './villager/villagerMaterials.js';
import { getCharacterGeometries } from './villager/villagerGeometries.js';
import {
  addPart,
  attachToolToElbow,
  addOutfitDetails,
  addTorsoAccessory,
  addHairStyle,
  addHeadwear,
  addWeatherGear
} from './villager/villagerGear.js';

export { getCharacterPalette };

function resolveVillagerMeta(villager) {
  let matched = null;
  if (villager && typeof villager === 'object') {
    if (villager.rosterId) matched = getRosterById(villager.rosterId);
    if (!matched && villager.name) {
      matched = getRosterByName(villager.name);
      if (!matched) {
        const stripped = String(villager.name).replace(/\d+$/, '');
        if (stripped && stripped !== villager.name) matched = getRosterByName(stripped);
      }
    }
  }
  const gender = (villager && villager.gender) || (matched && matched.gender) || 'm';
  const ageGroup = (villager && villager.ageGroup) || (matched && matched.ageGroup) || 'adult';
  return { gender, ageGroup };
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

/**
 * Continuous skinned 2-bone leg: hipBone -> kneeBone + rigid cuff, ankle, cloth shoe & IK foot marker.
 * Hip bone at y = 0.58; knee bone at y = -0.26; shoe sole bottom & footMarker at local y = -0.320 -> world y = 0.000!
 */
function buildSkinnedLegRig(root, bodyRoot, sideName, hipX, geos, pal, pantsMat, skinMat) {
  const hipBone = new THREE.Bone();
  hipBone.name = `${sideName}Leg`;
  hipBone.position.set(hipX, 0.58, 0);
  bodyRoot.add(hipBone);

  const kneeBone = new THREE.Bone();
  kneeBone.name = `${sideName}Knee`;
  kneeBone.position.set(0, -0.26, 0);
  hipBone.add(kneeBone);

  // Rigid lower cuff, ankle, and rounded cloth shoe (千层底布鞋) resting strictly at local y = -0.320 (world y = 0.000)
  addPart(kneeBone, geos.legCuff, pal.whiteCloth, 0, -0.208, 0, { rx: Math.PI * 0.5 });
  addPart(kneeBone, geos.ankle, skinMat, 0, -0.244, 0);
  addPart(kneeBone, geos.shoeSole, pal.shoeSole, 0, -0.320, 0);
  addPart(kneeBone, geos.shoeUpper, pal.shoe, 0, -0.302, 0);

  // Ground-contact IK marker at exact shoe sole bottom
  const footMarker = new THREE.Object3D();
  footMarker.name = `${sideName}Foot`;
  footMarker.position.set(0, -0.320, 0);
  kneeBone.add(footMarker);

  // Continuous skinned trouser tube (bound after root.updateMatrixWorld(true) in unit rotation)
  const legMesh = new THREE.SkinnedMesh(geos.legSkinned, pantsMat);
  legMesh.name = `${sideName}LegMesh`;
  legMesh.position.set(hipX, 0.58, 0);
  legMesh.frustumCulled = false;
  legMesh.castShadow = false;
  legMesh.receiveShadow = false;
  root.add(legMesh);

  return {
    hipBone,
    kneeBone,
    footMarker,
    legMesh,
    bones: [bodyRoot, hipBone, kneeBone]
  };
}

/**
 * Continuous skinned 2-bone arm: shoulderBone -> elbowBone + rigid cuff & soft sculpted hand.
 * Bones remain at unit rotation until skeleton binding; default relaxed pose is applied post-bind.
 */
function buildSkinnedArmRig(
  root,
  torsoPivot,
  sideName,
  shoulderX,
  geos,
  pal,
  sleeveMat,
  cuffMat,
  skinMat,
  longSleeve,
  sideSign,
  lodDetail
) {
  const shoulderBone = new THREE.Bone();
  shoulderBone.name = `${sideName}Arm`;
  shoulderBone.position.set(shoulderX, 0.415, 0);
  torsoPivot.add(shoulderBone);

  const elbowBone = new THREE.Bone();
  elbowBone.name = `${sideName}Elbow`;
  elbowBone.position.set(0, -0.202, 0);
  shoulderBone.add(elbowBone);

  if (longSleeve) {
    addPart(elbowBone, geos.sleeveCuff, cuffMat, 0, -0.158, 0, {
      rx: Math.PI * 0.5,
      sx: 0.90,
      sy: 0.90,
      sz: 0.90
    });
  } else {
    addPart(shoulderBone, geos.sleeveCuff, cuffMat, 0, -0.184, 0, { rx: Math.PI * 0.5 });
  }

  // Soft sculpted hand with subtle thumb silhouette (thumb listed in LOD details)
  addPart(elbowBone, geos.handPalm, skinMat, 0, -0.188, 0.008, { sx: 0.88, sy: 1.05, sz: 0.95 });
  addPart(elbowBone, geos.handThumb, skinMat, -sideSign * 0.030, -0.182, 0.032, {
    rx: 0.55,
    rz: sideSign * 0.45,
    lodDetail
  });

  // Continuous skinned arm tube (long sleeve single-mat or short sleeve 2-material-group)
  const armGeo = longSleeve ? geos.armLongSkinned : geos.armShortSkinned;
  const armMat = longSleeve ? sleeveMat : [sleeveMat, skinMat];
  const armMesh = new THREE.SkinnedMesh(armGeo, armMat);
  armMesh.name = `${sideName}ArmMesh`;
  armMesh.position.set(shoulderX, 0.57 + 0.415, 0);
  armMesh.frustumCulled = false;
  armMesh.castShadow = false;
  armMesh.receiveShadow = false;
  root.add(armMesh);

  return {
    shoulderBone,
    elbowBone,
    armMesh,
    bones: [torsoPivot, shoulderBone, elbowBone]
  };
}

/**
 * Builds a refined, storybook-sculpted, skinned-mesh 3D villager (~1.58m tall at scale 1.0)
 * with 11-bone hierarchy, continuous smoothstep-skinned limbs, secondary motion pivots,
 * blinking/expressive face rig, LOD detail list, ground contact shadow, and IK foot markers.
 */
export function createSculptedVillager3D(villager, { mode = 'work', idx = 0 } = {}) {
  const pal = getCharacterPalette();
  const geos = getCharacterGeometries();
  const app = normalizeAppearance(villager);
  const { gender, ageGroup } = resolveVillagerMeta(villager);
  const isFemale = gender === 'f';

  const skinMat = pal.skin[app.skin] || pal.skin.warm;
  const hairMat = pal.hair[app.hairColor] || pal.hair.ink_black;
  const pantsMat = pal.pants[app.pantsColor] || pal.pants.deep_navy;
  const clothMat = getClothMaterial(app.outfitStyle, app.outfitColor, app.pantsColor);
  const baseExpression = VALID_EXPRESSIONS.has(app.expression) ? app.expression : 'smile';
  const hasMustache = app.accessory === 'mustache';
  const faceMat = getFaceMaterial(
    app.skin,
    baseExpression,
    gender,
    ageGroup,
    hasMustache,
    app.hairColor,
    false
  );

  const secondary = [];
  const lodDetail = [];

  // Keep root at identity scale until after SkinnedMesh.bind() so bind poses are clean & unscaled
  const root = new THREE.Group();

  // Ground contact shadow disk directly under root so squats on bodyRoot keep shadow planted
  const contactShadow = addPart(root, geos.contactShadow, getContactShadowMaterial(), 0, 0.006, 0);
  contactShadow.name = 'contactShadow';

  // Body root bone allows knee-bend squat lowering while keeping shoes grounded at y = 0.000
  const bodyRoot = new THREE.Bone();
  bodyRoot.name = 'bodyRoot';
  root.add(bodyRoot);

  // 1. Continuous Skinned 2-Bone Legs (hips at y = 0.58; knees at -0.26; soles at -0.32 -> y = 0.000)
  const hipX = isFemale ? 0.088 : 0.096;
  const leftLegBuilt = buildSkinnedLegRig(root, bodyRoot, 'left', hipX, geos, pal, pantsMat, skinMat);
  const leftLeg = leftLegBuilt.hipBone;
  const leftKnee = leftLegBuilt.kneeBone;

  const rightLegBuilt = buildSkinnedLegRig(root, bodyRoot, 'right', -hipX, geos, pal, pantsMat, skinMat);
  const rightLeg = rightLegBuilt.hipBone;
  const rightKnee = rightLegBuilt.kneeBone;

  // 2. Sculpted Tailored Torso Bone (pivoted at waist y = 0.57 inside bodyRoot)
  const torsoPivot = new THREE.Bone();
  torsoPivot.name = 'torsoPivot';
  torsoPivot.position.set(0, 0.57, 0);
  bodyRoot.add(torsoPivot);

  const torsoGeo = isFemale ? geos.torsoFemale : geos.torsoMale;
  const baseTorsoMat = app.outfitStyle === 'cotton_vest' ? pal.whiteCloth : clothMat;
  addPart(torsoPivot, torsoGeo, baseTorsoMat, 0, 0, 0, { castShadow: true });

  const collarMat = app.outfitStyle === 'tech_shirt' || app.outfitStyle === 'cotton_vest' || app.outfitStyle === 'work_overalls'
    ? pal.whiteCloth
    : (pal.outfit[app.outfitColor] || pal.outfit.indigo_blue);
  addPart(torsoPivot, geos.mandarinCollar, collarMat, 0, 0.468, 0);

  if (app.outfitStyle !== 'floral_blouse' && app.outfitStyle !== 'apron_tunic') {
    const beltGeo = isFemale ? geos.waistBeltFemale : geos.waistBelt;
    addPart(torsoPivot, beltGeo, pal.belt, 0, 0.105, 0);
    addPart(torsoPivot, geos.beltBuckle, pal.buckle, 0, 0.105, isFemale ? 0.146 : 0.162, { lodDetail });
  }

  addOutfitDetails(
    torsoPivot,
    app.outfitStyle,
    isFemale,
    clothMat,
    baseTorsoMat,
    pantsMat,
    geos,
    pal,
    secondary,
    lodDetail
  );
  addTorsoAccessory(torsoPivot, app.accessory, geos, pal, secondary, lodDetail);

  // 3. Continuous Skinned 2-Bone Arms (tucked organically into rounded shoulders)
  // Facing +Z: anatomical left is +X, anatomical right is -X.
  const shoulderX = isFemale ? 0.198 : 0.214;
  const sleeveBaseMat = app.outfitStyle === 'cotton_vest' || app.outfitStyle === 'work_overalls'
    ? pal.whiteCloth
    : (pal.outfit[app.outfitColor] || pal.outfit.indigo_blue);
  const cuffMat = app.outfitStyle === 'mao_jacket' ? sleeveBaseMat : pal.whiteCloth;
  const longSleeve = app.outfitStyle === 'mao_jacket' || app.outfitStyle === 'floral_blouse';

  const leftArmBuilt = buildSkinnedArmRig(
    root,
    torsoPivot,
    'left',
    shoulderX,
    geos,
    pal,
    sleeveBaseMat,
    cuffMat,
    skinMat,
    longSleeve,
    1,
    lodDetail
  );
  const leftArm = leftArmBuilt.shoulderBone;
  const leftElbow = leftArmBuilt.elbowBone;

  const rightArmBuilt = buildSkinnedArmRig(
    root,
    torsoPivot,
    'right',
    -shoulderX,
    geos,
    pal,
    sleeveBaseMat,
    cuffMat,
    skinMat,
    longSleeve,
    -1,
    lodDetail
  );
  const rightArm = rightArmBuilt.shoulderBone;
  const rightElbow = rightArmBuilt.elbowBone;

  if (mode === 'work') {
    attachToolToElbow(rightElbow, app.tool, geos, pal, secondary, lodDetail);
  }

  // 4. Sculpted Head Bone with Blinking/Expressive Face Rig (pivoted at neck y = 0.515 inside torsoPivot)
  const headGroup = new THREE.Bone();
  headGroup.name = 'headGroup';
  headGroup.position.set(0, 0.515, 0);
  torsoPivot.add(headGroup);

  addPart(headGroup, geos.neck, skinMat, 0, 0.032, 0);
  const headMesh = addPart(headGroup, geos.sculptedHead, faceMat, 0, 0, 0, { castShadow: true });
  addPart(headGroup, geos.ear, skinMat, -0.188, 0.215, -0.004, { sx: 0.58, sy: 1.05, sz: 0.78, lodDetail });
  addPart(headGroup, geos.ear, skinMat, 0.188, 0.215, -0.004, { sx: 0.58, sy: 1.05, sz: 0.78, lodDetail });
  // Very subtle sculpted nose hint to catch warm sunlight from 3/4 diorama angles
  addPart(headGroup, geos.noseTip, skinMat, 0, 0.182, 0.180, { sx: 0.85, sy: 0.78, sz: 0.65, lodDetail });

  // Delicate metallic wire-frame glasses when accessory === 'glasses'
  if (app.accessory === 'glasses') {
    addPart(headGroup, geos.glassesLens, pal.glassesRim, -0.068, 0.228, 0.184, { lodDetail });
    addPart(headGroup, geos.glassesLens, pal.glassesRim, 0.068, 0.228, 0.184, { lodDetail });
    addPart(headGroup, geos.glassesBridge, pal.glassesRim, 0, 0.232, 0.186, { rz: Math.PI * 0.5, lodDetail });
    addPart(headGroup, geos.glassesArm, pal.glassesRim, -0.114, 0.228, 0.122, { rx: Math.PI * 0.5, rz: 0.30, lodDetail });
    addPart(headGroup, geos.glassesArm, pal.glassesRim, 0.114, 0.228, 0.122, { rx: Math.PI * 0.5, rz: -0.30, lodDetail });
  }

  // Organic Sculpted Hair & Woven Period Headwear (with secondary pivots & LOD detail tagging)
  addHairStyle(headGroup, app.hairStyle, hairMat, app.hat, geos, pal, secondary, lodDetail);
  addHeadwear(headGroup, app.hat, geos, pal, secondary, lodDetail);

  // Pre-attached default-hidden seasonal & weather gear (winter coat/scarf, rain cloak/hat, oil-paper umbrella)
  const weatherGear = addWeatherGear(torsoPivot, headGroup, app, isFemale, villager, idx, geos, pal, lodDetail);

  // 5. Bind all SkinnedMeshes in strict unit-rotation rest pose, then apply relaxed pose & bodyScale
  root.updateMatrixWorld(true);
  leftLegBuilt.legMesh.bind(new THREE.Skeleton(leftLegBuilt.bones));
  rightLegBuilt.legMesh.bind(new THREE.Skeleton(rightLegBuilt.bones));
  leftArmBuilt.armMesh.bind(new THREE.Skeleton(leftArmBuilt.bones));
  rightArmBuilt.armMesh.bind(new THREE.Skeleton(rightArmBuilt.bones));

  // Apply natural relaxed arm pose AFTER skeleton binding
  leftArm.rotation.z = 0.14;
  rightArm.rotation.z = -0.14;
  leftElbow.rotation.x = -0.28;
  rightElbow.rotation.x = -0.28;

  root.scale.set(app.bodyScale.w, app.bodyScale.h, app.bodyScale.w);
  root.updateMatrixWorld(true);

  // 6. Face Rig controller (shared cached material swap, Node-safe)
  let faceBlinking = false;
  let faceExpression = baseExpression;
  const syncFaceMaterial = () => {
    const nextMat = getFaceMaterial(
      app.skin,
      faceExpression,
      gender,
      ageGroup,
      hasMustache,
      app.hairColor,
      faceBlinking
    );
    if (headMesh.material !== nextMat) {
      headMesh.material = nextMat;
    }
  };
  const face = {
    mesh: headMesh,
    baseExpression,
    setBlink(closed) {
      const next = Boolean(closed);
      if (next === faceBlinking) return;
      faceBlinking = next;
      syncFaceMaterial();
    },
    setExpression(name) {
      const next = typeof name === 'string' && VALID_EXPRESSIONS.has(name) ? name : baseExpression;
      if (next === faceExpression) return;
      faceExpression = next;
      syncFaceMaterial();
    }
  };

  // 7. Capture initial Euler restPose for all 11 bones
  const restPose = {
    bodyRoot: bodyRoot.rotation.clone(),
    torsoPivot: torsoPivot.rotation.clone(),
    headGroup: headGroup.rotation.clone(),
    leftArm: leftArm.rotation.clone(),
    leftElbow: leftElbow.rotation.clone(),
    rightArm: rightArm.rotation.clone(),
    rightElbow: rightElbow.rotation.clone(),
    leftLeg: leftLeg.rotation.clone(),
    leftKnee: leftKnee.rotation.clone(),
    rightLeg: rightLeg.rotation.clone(),
    rightKnee: rightKnee.rotation.clone()
  };

  const phase = idx * 2.1;
  root.userData.villagerId = villager?.id || null;
  root.userData.mode = mode;
  root.userData.rig = {
    bodyRoot,
    torsoPivot,
    headGroup,
    leftArm,
    leftElbow,
    rightArm,
    rightElbow,
    leftLeg,
    leftKnee,
    rightLeg,
    rightKnee,
    mode,
    phase,
    tool: app.tool,
    secondary,
    face,
    lod: { detail: lodDetail },
    weatherGear,
    contactShadow,
    feet: { left: leftLegBuilt.footMarker, right: rightLegBuilt.footMarker },
    legLengths: { thigh: 0.26, shin: 0.32 },
    armLengths: { upper: 0.202, lower: 0.19 },
    restPose
  };

  return root;
}
