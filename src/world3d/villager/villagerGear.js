import * as THREE from 'three';

export function addPart(parent, geo, mat, x, y, z, opts = {}) {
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
  if (opts.lodDetail) {
    opts.lodDetail.push(m);
  }
  return m;
}

export function createSecondaryPivot(parent, x, y, z, secondaryList, spec, initRot = null) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  if (initRot) {
    pivot.rotation.set(initRot.x || 0, initRot.y || 0, initRot.z || 0);
  }
  pivot.userData.restRot = pivot.rotation.clone();
  parent.add(pivot);
  secondaryList.push({
    pivot,
    kind: spec.kind,
    stiffness: spec.stiffness,
    damping: spec.damping,
    maxAngle: spec.maxAngle,
    mass: spec.mass
  });
  return pivot;
}

/**
 * Attaches held working tool to the rightElbow hand socket at a natural working grip angle.
 * Registers hanging bucket / bamboo basket pivots into `secondaryList`.
 */
export function attachToolToElbow(rightElbow, tool, geos, pal, secondaryList, lodDetail) {
  const toolGroup = new THREE.Group();
  toolGroup.position.set(0, -0.192, 0.020);
  rightElbow.add(toolGroup);

  if (tool === 'shovel') {
    addPart(toolGroup, geos.shovelHandle, pal.toolWood, 0.08, -0.04, 0.28, { rx: Math.PI * 0.42, rz: -0.18 });
    addPart(toolGroup, geos.shovelGrip, pal.toolWood, -0.01, 0.09, -0.17, { rz: Math.PI * 0.5 });
    addPart(toolGroup, geos.shovelBlade, pal.toolIron, 0.16, -0.18, 0.75, { rx: Math.PI * 0.42, ry: -0.16 });
    addPart(toolGroup, geos.shovelTip, pal.toolIron, 0.18, -0.22, 0.87, { rx: Math.PI * 0.92, ry: Math.PI * 0.25, sx: 1.0, sy: 1.0, sz: 0.25 });
  } else if (tool === 'sickle') {
    addPart(toolGroup, geos.sickleHandle, pal.toolWood, 0, -0.01, 0.08, { rx: Math.PI * 0.48 });
    addPart(toolGroup, geos.sickleArc, pal.toolIron, 0.06, 0.01, 0.24, { rx: Math.PI * 0.5, rz: -0.55, sy: 1.0, sz: 0.35 });
  } else if (tool === 'bucket') {
    const hang = createSecondaryPivot(
      toolGroup,
      -0.02,
      -0.04,
      0.02,
      secondaryList,
      { kind: 'hang', stiffness: 18, damping: 3.6, maxAngle: 0.45, mass: 1.4 },
      { x: 0.28 } // Counter-rotate against elbow bend so bucket hangs plumb
    );
    addPart(hang, geos.bucketBail, pal.toolIron, 0, -0.02, 0);
    addPart(hang, geos.bucketBody, pal.toolWood, 0, -0.155, 0);
    addPart(hang, geos.bucketHoop, pal.toolIron, 0, -0.085, 0, { rx: Math.PI * 0.5 });
    addPart(hang, geos.bucketHoop, pal.toolIron, 0, -0.215, 0, { rx: Math.PI * 0.5, sx: 0.88, sy: 0.88, sz: 1.0 });
    addPart(hang, geos.bucketWater, pal.waterCyan, 0, -0.042, 0);
  } else if (tool === 'clipboard') {
    const board = new THREE.Group();
    board.position.set(0.11, 0.04, 0.10);
    board.rotation.set(-0.35, -0.28, 0.12);
    toolGroup.add(board);
    addPart(board, geos.ledgerCover, pal.ledgerRed, 0, 0, 0);
    addPart(board, geos.ledgerPages, pal.ledgerPage, 0, 0, 0.004);
    addPart(board, geos.pencil, pal.toolWood, 0.072, 0.02, 0.026, { rz: 0.22, lodDetail });
  } else if (tool === 'basket') {
    const basket = createSecondaryPivot(
      toolGroup,
      -0.03,
      -0.04,
      0.03,
      secondaryList,
      { kind: 'hang', stiffness: 20, damping: 4.0, maxAngle: 0.42, mass: 1.1 },
      { x: 0.28 }
    );
    addPart(basket, geos.basketArch, pal.basketRim, 0, -0.02, 0, { ry: Math.PI * 0.5 });
    addPart(basket, geos.basketBody, pal.bambooBasket, 0, -0.145, 0);
    addPart(basket, geos.basketRim, pal.basketRim, 0, -0.03, 0, { rx: Math.PI * 0.5 });
  } else {
    // Default: 'hoe' (铁锄) angled gently across body for natural 2-handed swing
    addPart(toolGroup, geos.hoeHandle, pal.toolWood, 0.08, -0.04, 0.27, { rx: Math.PI * 0.40, rz: -0.18 });
    addPart(toolGroup, geos.hoeSocket, pal.toolIron, 0.15, -0.17, 0.70, { rx: Math.PI * 0.40 });
    addPart(toolGroup, geos.hoeBlade, pal.toolIron, 0.15, -0.24, 0.72, { rx: 0.26 });
  }
}

export function addOutfitDetails(torsoPivot, style, isFemale, outfitTexMat, baseTorsoMat, pantsMat, geos, pal, secondaryList, lodDetail) {
  // Flared coat / tunic hem with subtle secondary sway (all non-overalls outfits)
  if (style !== 'work_overalls') {
    const hemPivot = createSecondaryPivot(torsoPivot, 0, 0.045, 0, secondaryList, {
      kind: 'hem',
      stiffness: 30,
      damping: 6.0,
      maxAngle: 0.22,
      mass: 0.70
    });
    const hemGeo = isFemale ? geos.coatHemFemale : geos.coatHemMale;
    addPart(hemPivot, hemGeo, baseTorsoMat, 0, 0, 0);
  }

  if (style === 'cotton_vest') {
    const vestGeo = isFemale ? geos.vestFemale : geos.vestMale;
    addPart(torsoPivot, vestGeo, outfitTexMat, 0, 0, 0);
    for (const by of [0.34, 0.25, 0.16]) {
      addPart(torsoPivot, geos.tinyButton, pal.whiteCloth, 0, by, isFemale ? 0.158 : 0.172, { lodDetail });
    }
  } else if (style === 'work_overalls') {
    addPart(torsoPivot, geos.overallStrapL, pantsMat, 0, 0, 0);
    addPart(torsoPivot, geos.overallStrapR, pantsMat, 0, 0, 0);
    for (const sx of [-0.092, 0.092]) {
      addPart(torsoPivot, geos.tinyButton, pal.buckle, sx, 0.315, 0.164, { lodDetail });
    }
  } else if (style === 'tech_shirt') {
    addPart(torsoPivot, geos.collarFlap, pal.whiteCloth, 0, 0.458, 0.01);
    addPart(torsoPivot, geos.collarFlap, pal.whiteCloth, 0, 0.458, 0.01, { sx: -1 });
  } else if (style === 'apron_tunic') {
    addPart(torsoPivot, geos.apronBib, pal.apronCloth, 0, 0, 0);
    const apronSkirtPivot = createSecondaryPivot(torsoPivot, 0, 0.115, 0, secondaryList, {
      kind: 'hem',
      stiffness: 24,
      damping: 5.0,
      maxAngle: 0.28,
      mass: 0.55
    });
    addPart(apronSkirtPivot, geos.apronSkirt, pal.apronCloth, 0, 0, 0);
    addPart(torsoPivot, geos.apronTieBow, pal.apronCloth, 0, 0.105, -0.162, {
      sx: 1.5,
      sy: 1.5,
      sz: 1.2,
      lodDetail
    });
  } else if (style === 'mao_jacket') {
    for (const by of [0.36, 0.27, 0.18]) {
      addPart(torsoPivot, geos.tinyButton, pal.button, 0, by, isFemale ? 0.150 : 0.166, { lodDetail });
    }
  }
  // 'floral_blouse' carries its rich woven calico print + diagonal 斜襟 piping in the Cloth CanvasTexture
}

export function addTorsoAccessory(torsoPivot, accessory, geos, pal, secondaryList, lodDetail) {
  if (accessory === 'red_scarf') {
    addPart(torsoPivot, geos.scarfCollar, pal.redRibbon, 0, 0.468, 0.01, { rx: Math.PI * 0.52 });
    addPart(torsoPivot, geos.scarfBib, pal.redRibbon, 0, 0.455, 0.135, { rx: -0.18 });
    const leftTailPivot = createSecondaryPivot(torsoPivot, -0.008, 0.435, 0.148, secondaryList, {
      kind: 'tail',
      stiffness: 28,
      damping: 4.6,
      maxAngle: 0.40,
      mass: 0.42
    });
    addPart(leftTailPivot, geos.scarfTail, pal.redRibbon, 0, 0, 0, { sx: -1 });
    const rightTailPivot = createSecondaryPivot(torsoPivot, 0.008, 0.435, 0.148, secondaryList, {
      kind: 'tail',
      stiffness: 26,
      damping: 4.5,
      maxAngle: 0.40,
      mass: 0.44
    });
    addPart(rightTailPivot, geos.scarfTail, pal.redRibbon, 0, 0, 0);
  } else if (accessory === 'towel_neck') {
    // Organic draped cotton towel over shoulders + independent swaying front ends (搭肩毛巾)
    addPart(torsoPivot, geos.towelNeckArch, pal.whiteCloth, 0, 0, 0);
    const rightEndPivot = createSecondaryPivot(torsoPivot, -0.128, 0.345, 0.155, secondaryList, {
      kind: 'tail',
      stiffness: 26,
      damping: 5.0,
      maxAngle: 0.36,
      mass: 0.60
    });
    addPart(rightEndPivot, geos.towelEndR, pal.whiteCloth, 0, 0, 0);
    addPart(rightEndPivot, geos.towelStripe, pal.redRibbon, 0.010, -0.120, 0.015, { rx: Math.PI * 0.5, lodDetail });

    const leftEndPivot = createSecondaryPivot(torsoPivot, 0.128, 0.345, 0.155, secondaryList, {
      kind: 'tail',
      stiffness: 25,
      damping: 4.9,
      maxAngle: 0.36,
      mass: 0.62
    });
    addPart(leftEndPivot, geos.towelEndL, pal.whiteCloth, 0, 0, 0);
    addPart(leftEndPivot, geos.towelStripe, pal.redRibbon, -0.010, -0.120, 0.015, { rx: Math.PI * 0.5, lodDetail });
  } else if (accessory === 'satchel') {
    // Contoured curved strap + swinging canvas bag pivoted at top strap attachment on left hip (+X)
    addPart(torsoPivot, geos.satchelStrap, pal.satchelStrap, 0, 0, 0);
    const bagPivot = createSecondaryPivot(torsoPivot, 0.212, 0.172, 0.005, secondaryList, {
      kind: 'bag',
      stiffness: 22,
      damping: 4.5,
      maxAngle: 0.34,
      mass: 1.2
    });
    addPart(bagPivot, geos.satchelBag, pal.satchelCanvas, 0, -0.090, 0, { ry: Math.PI * 0.5 });
  }
}

export function addHairStyle(headGroup, hairStyle, hairMat, hat, geos, pal, secondaryList, lodDetail) {
  const wearingTightCap = hat === 'liberation_cap' || hat === 'blue_worker_cap';

  if (hairStyle === 'balding_elder') {
    addPart(headGroup, geos.elderBand, hairMat, 0, 0, 0);
    return;
  }

  if (hairStyle === 'crew') {
    addPart(headGroup, geos.hairCapCrew, hairMat, 0, 0, 0);
    addPart(headGroup, geos.hairBackVolume, hairMat, 0, 0.205, -0.085, { sx: 1.06, sy: 0.82, sz: 0.76 });
    return;
  }

  // Smooth sculpted hair crown for remaining styles
  addPart(headGroup, geos.hairCapFull, hairMat, 0, 0, 0);
  addPart(headGroup, geos.hairBackVolume, hairMat, 0, 0.195, -0.082, { sx: 1.08, sy: 0.90, sz: 0.80 });

  if (hairStyle === 'short_crop') {
    addPart(headGroup, geos.sideSweepFringe, hairMat, 0, -0.004, -0.008, { sx: 0.94, sy: 0.88, sz: 0.92 });
    addPart(headGroup, geos.sideburnLock, hairMat, -0.184, 0.212, 0.032, { lodDetail });
    addPart(headGroup, geos.sideburnLock, hairMat, 0.184, 0.212, 0.032, { lodDetail });
  } else if (hairStyle === 'side_part') {
    addPart(headGroup, geos.sideSweepFringe, hairMat, 0, 0.004, 0);
    addPart(headGroup, geos.sideburnLock, hairMat, -0.184, 0.212, 0.032, { lodDetail });
    addPart(headGroup, geos.sideburnLock, hairMat, 0.184, 0.212, 0.032, { lodDetail });
  } else if (hairStyle === 'twin_braids') {
    // Organic sweeping curved bangs + dual swinging pigtails with red ribbon bows
    addPart(headGroup, geos.archBangs, hairMat, 0, 0, 0);
    for (const side of [-1, 1]) {
      const braidPivot = createSecondaryPivot(headGroup, side * 0.175, 0.205, -0.055, secondaryList, {
        kind: 'braid',
        stiffness: 26,
        damping: 5.2,
        maxAngle: 0.42,
        mass: 0.85
      });
      addPart(braidPivot, side > 0 ? geos.twinBraidL : geos.twinBraidR, hairMat, 0, 0, 0);
      addPart(braidPivot, geos.ribbonBow, pal.redRibbon, side * 0.037, -0.230, 0.035, {
        rz: side * 0.22,
        lodDetail
      });
      addPart(braidPivot, geos.ribbonKnot, pal.redRibbon, side * 0.037, -0.230, 0.043, { lodDetail });
    }
  } else if (hairStyle === 'single_braid') {
    addPart(headGroup, geos.archBangs, hairMat, 0, 0.004, -0.004, { sx: 0.96 });
    const braidPivot = createSecondaryPivot(headGroup, 0, 0.185, -0.182, secondaryList, {
      kind: 'braid',
      stiffness: 22,
      damping: 4.8,
      maxAngle: 0.45,
      mass: 1.0
    });
    addPart(braidPivot, geos.singleBraid, hairMat, 0, 0, 0);
    addPart(braidPivot, geos.ribbonBow, pal.redRibbon, 0.004, -0.257, -0.046, { lodDetail });
    addPart(braidPivot, geos.ribbonKnot, pal.redRibbon, 0.004, -0.257, -0.054, { lodDetail });
  } else if (hairStyle === 'bun') {
    addPart(headGroup, geos.sideSweepFringe, hairMat, 0, 0.004, -0.006, { sx: 0.92, sy: 0.85, sz: 0.90 });
    const bunY = wearingTightCap ? 0.205 : 0.258;
    addPart(headGroup, geos.hairBun, hairMat, 0, bunY, -0.208);
    addPart(headGroup, geos.hairpin, pal.woodPin, 0, bunY + 0.008, -0.218, { rz: 0.72, lodDetail });
    addPart(headGroup, geos.hairpinBead, pal.redRibbon, 0.075, bunY + 0.082, -0.218, { lodDetail });
  } else if (hairStyle === 'bob') {
    // Smooth enveloping curved chin-length bob + sweeping curved bangs
    addPart(headGroup, geos.bobShell, hairMat, 0, 0, 0);
    addPart(headGroup, geos.archBangs, hairMat, 0, 0, 0.004);
  }
}

export function addHeadwear(headGroup, hat, geos, pal, secondaryList, lodDetail) {
  if (!hat || hat === 'none') return;

  if (hat === 'straw_conical') {
    // Gracefully curved flared woven bamboo hat (斗笠) + swaying chin cord
    addPart(headGroup, geos.strawConical, pal.bambooHat, 0, 0.355, -0.006, { castShadow: true });
    addPart(headGroup, geos.strawConicalInner, pal.hatBand, 0, 0.362, -0.006, { rx: Math.PI * 0.5, lodDetail });
    const cordPivot = createSecondaryPivot(headGroup, 0, 0.228, 0.012, secondaryList, {
      kind: 'cord',
      stiffness: 20,
      damping: 4.2,
      maxAngle: 0.35,
      mass: 0.35
    });
    addPart(cordPivot, geos.strawConicalCord, pal.hatBand, 0, 0, 0, { rx: Math.PI });
  } else if (hat === 'straw_brim') {
    // Softly undulating wide-brim woven straw sunhat (草帽)
    addPart(headGroup, geos.strawBrim, pal.strawHat, 0, 0.352, -0.006, { castShadow: true });
    addPart(headGroup, geos.strawHatBand, pal.hatBandRed, 0, 0.398, -0.006, { rx: Math.PI * 0.5 });
  } else if (hat === 'liberation_cap') {
    // Rounded olive-green 1960s liberation cap + curved visor + 5-point red star (解放帽)
    const cap = new THREE.Group();
    cap.position.set(0, 0.325, -0.006);
    cap.rotation.x = -0.10;
    headGroup.add(cap);
    addPart(cap, geos.libCapCrown, pal.liberationCap, 0, 0, 0, { castShadow: true });
    addPart(cap, geos.curvedVisor, pal.liberationCap, 0, 0.015, 0.165, { rx: 0.16 });
    addPart(cap, geos.redStar, pal.redRibbon, 0, 0.068, 0.214, { lodDetail });
  } else if (hat === 'blue_worker_cap') {
    // Soft rounded blue worker cap + curved visor (蓝布工帽)
    const cap = new THREE.Group();
    cap.position.set(0, 0.320, -0.006);
    cap.rotation.x = -0.08;
    headGroup.add(cap);
    addPart(cap, geos.workerCapCrown, pal.blueWorkerCap, 0, 0, 0, { castShadow: true });
    addPart(cap, geos.curvedVisor, pal.capVisor, 0, 0.014, 0.168, { rx: 0.16 });
  } else if (hat === 'towel_wrap') {
    // Iconic knotted white farmer headcloth with fluttering side knot loops (白羊肚手巾)
    addPart(headGroup, geos.towelWrapBand, pal.whiteCloth, 0, 0.356, -0.004, { rx: Math.PI * 0.52, castShadow: true });
    addPart(headGroup, geos.towelWrapTop, pal.whiteCloth, 0, 0.012, -0.004);
    for (const side of [-1, 1]) {
      const knotPivot = createSecondaryPivot(headGroup, side * 0.095, 0.365, 0.155, secondaryList, {
        kind: 'tail',
        stiffness: 32,
        damping: 5.5,
        maxAngle: 0.30,
        mass: 0.45
      });
      addPart(knotPivot, side > 0 ? geos.towelKnotL : geos.towelKnotR, pal.whiteCloth, 0, 0, 0);
    }
  } else if (hat === 'red_kerchief') {
    // Soft draped calico headscarf framing the face + fluttering rear tails (红花头巾)
    addPart(headGroup, geos.kerchiefShell, pal.redKerchief, 0, 0.006, -0.006, { castShadow: true });
    const leftTailPivot = createSecondaryPivot(headGroup, 0.006, 0.145, -0.185, secondaryList, {
      kind: 'tail',
      stiffness: 24,
      damping: 4.5,
      maxAngle: 0.44,
      mass: 0.50
    });
    addPart(leftTailPivot, geos.kerchiefTail, pal.redKerchief, 0, 0, 0);
    const rightTailPivot = createSecondaryPivot(headGroup, -0.006, 0.145, -0.185, secondaryList, {
      kind: 'tail',
      stiffness: 23,
      damping: 4.4,
      maxAngle: 0.44,
      mass: 0.52
    });
    addPart(rightTailPivot, geos.kerchiefTail, pal.redKerchief, 0, 0, 0, { sx: -1 });
  }
}

/**
 * Pre-attaches lightweight default-hidden (visible = false) seasonal & weather gear
 * groups onto existing bones (torsoPivot / headGroup), using strictly pooled shared
 * geometries and materials (sharedVillagerGeo / sharedVillagerMat).
 */
export function addWeatherGear(torsoPivot, headGroup, app, isFemale, villager, idx, geos, pal, lodDetail) {
  const idTail = villager?.id ? villager.id.charCodeAt(villager.id.length - 1) : 0;
  const styleBit = Math.abs((idx | 0) + idTail) & 1;

  // 1. Winter quilted cotton vest/coat shell + plush fleece lapel + warm knit scarf
  const winterGroup = new THREE.Group();
  winterGroup.name = 'weatherWinterGear';
  winterGroup.visible = false;
  torsoPivot.add(winterGroup);

  const winterCoatMat = isFemale
    ? (styleBit === 0 ? pal.winterCoatMaroon : pal.winterCoatIndigo)
    : (styleBit === 0 ? pal.winterCoatIndigo : pal.winterCoatOlive);
  const winterScarfMat = styleBit === 0 ? pal.winterScarfRed : pal.winterScarfOchre;

  addPart(winterGroup, isFemale ? geos.winterVestFemale : geos.winterVestMale, winterCoatMat, 0, 0, 0);
  addPart(winterGroup, geos.winterLapelCollar, pal.winterFleece, 0, 0, 0);
  addPart(winterGroup, geos.winterScarfRing, winterScarfMat, 0, 0.476, 0.008, { rx: Math.PI * 0.51 });
  addPart(winterGroup, geos.winterScarfDrape, winterScarfMat, 0, 0, 0, { lodDetail });

  // 2. Jianghuai woven palm/rice-straw rain cloak (蓑衣肩披)
  const rainCloakGroup = new THREE.Group();
  rainCloakGroup.name = 'weatherRainCloak';
  rainCloakGroup.visible = false;
  torsoPivot.add(rainCloakGroup);

  addPart(rainCloakGroup, geos.rainCloakLower, pal.rainCloakStraw, 0, 0, 0);
  addPart(rainCloakGroup, geos.rainCloakUpper, pal.rainCloakStraw, 0, 0, 0);
  addPart(rainCloakGroup, geos.rainCloakCollar, pal.hatBand, 0, 0.468, 0.004, { rx: Math.PI * 0.5, lodDetail });

  // 3. Rain temporary bamboo conical hat (斗笠) — mounted ONLY when original hat === 'none'
  let rainHatGroup = null;
  if (app.hat === 'none') {
    rainHatGroup = new THREE.Group();
    rainHatGroup.name = 'weatherRainHat';
    rainHatGroup.visible = false;
    headGroup.add(rainHatGroup);

    addPart(rainHatGroup, geos.strawConical, pal.bambooHat, 0, 0.355, -0.006);
    addPart(rainHatGroup, geos.strawConicalInner, pal.hatBand, 0, 0.362, -0.006, { rx: Math.PI * 0.5, lodDetail });
  }

  // 4. Traditional Jianghuai tung-oil / vermilion bamboo-ribbed oil-paper umbrella (油纸伞)
  // Mounted on torsoPivot at left-hand holding socket, tilted gracefully overhead without tool conflict
  const umbrellaGroup = new THREE.Group();
  umbrellaGroup.name = 'weatherUmbrella';
  umbrellaGroup.position.set(0.205, 0.22, 0.275);
  umbrellaGroup.rotation.set(-0.20, 0, 0.21);
  umbrellaGroup.userData.restRot = umbrellaGroup.rotation.clone();
  umbrellaGroup.visible = false;
  torsoPivot.add(umbrellaGroup);

  const canopyMat = styleBit === 0 ? pal.umbrellaTung : pal.umbrellaVermilion;
  addPart(umbrellaGroup, geos.umbrellaShaft, pal.umbrellaBamboo, 0, 0.48, 0);
  addPart(umbrellaGroup, geos.umbrellaHandle, pal.umbrellaLacquer, 0, 0.01, 0);
  addPart(umbrellaGroup, geos.umbrellaCanopy, canopyMat, 0, 0, 0);
  addPart(umbrellaGroup, geos.umbrellaFinial, pal.umbrellaLacquer, 0, 1.012, 0, { lodDetail });
  addPart(umbrellaGroup, geos.umbrellaHub, pal.umbrellaBamboo, 0, 0.785, 0, { lodDetail });
  addPart(umbrellaGroup, geos.umbrellaStretcher, pal.umbrellaBamboo, 0, 0, 0, { lodDetail });

  return {
    winterGroup,
    rainCloakGroup,
    rainHatGroup,
    umbrellaGroup
  };
}
