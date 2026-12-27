import * as THREE from 'three';
import { getTerrainHeight } from '../../data/terrainMath.js';
import { isWinterTerm, getSolarTerm } from '../../data/solarTerms.js';

const BURST_POOL_SIZE = 48;
const BURST_EMIT_COUNT = 14;
const WEATHER_COUNT = 160;
const SMOKE_POOL_SIZE = 16;

// 复用烟囱位置 scratch 向量与静态临时色对象，避免热循环堆分配
const _smokePosScratch = new THREE.Vector3();
const _WHITE_COLOR = new THREE.Color(0xffffff);
const _tmpBlendColor = new THREE.Color();
const _atmosphereRefsOut = { near: null, far: null, skyDome: null };

const BURST_PALETTES = {
  harvest: [0xffd447, 0xffb703, 0xfff3b0],
  upgrade: [0xffd447, 0xd93829, 0xff7b47],
  water:   [0x4fc3f7, 0x81d4fa, 0xe1f5fe],
  manure:  [0x4caf50, 0x81c784, 0xc8e6c9],
  work:    [0xfff3d6, 0xffe0a3, 0xf7c873]
};

// 四季基准光影与江淮水墨景深调色（春岚青翠、夏黛浓荫、秋岚金赭、冬雾苍灰）
const SEASON_THEMES = {
  '春': {
    bg: 0xe2eef2, fog: 0xdcece9, skyDome: 0xe8f3f6,
    mountainNear: 0x63907c, mountainFar: 0x95b6b4,
    nearOpacity: 0.74, farOpacity: 0.50,
    fogDens: 0.0022,
    hemiSky: 0xf4f9ff, hemiGround: 0x837252, hemiInt: 0.96,
    sunCol: 0xfff3dc, sunInt: 2.02,
    grass: 0xdff5be, foliageDeep: 0x457539, foliageMid: 0x629648, foliageWillow: 0x8cc25a
  },
  '夏': {
    bg: 0xcce4f5, fog: 0xcde1ee, skyDome: 0xd2e8f8,
    mountainNear: 0x467068, mountainFar: 0x7fa0ae,
    nearOpacity: 0.78, farOpacity: 0.52,
    fogDens: 0.0021,
    hemiSky: 0xe6f4ff, hemiGround: 0x726845, hemiInt: 0.95,
    sunCol: 0xfff6e0, sunInt: 2.15,
    grass: 0xf4fce8, foliageDeep: 0x3b6633, foliageMid: 0x527f3f, foliageWillow: 0x6f994d
  },
  '秋': {
    bg: 0xecdcc4, fog: 0xe9d4b6, skyDome: 0xf2e3cc,
    mountainNear: 0x9b7952, mountainFar: 0xc2aa8e,
    nearOpacity: 0.74, farOpacity: 0.50,
    fogDens: 0.0024,
    hemiSky: 0xfff1dc, hemiGround: 0x8c6e46, hemiInt: 0.92,
    sunCol: 0xffe0a8, sunInt: 1.98,
    grass: 0xead096, foliageDeep: 0x9c6a2b, foliageMid: 0xd28b2c, foliageWillow: 0xd9a83c
  },
  '冬': {
    bg: 0xd8e3ec, fog: 0xd5dfe8, skyDome: 0xdfe8f0,
    mountainNear: 0x758592, mountainFar: 0xa8b5c0,
    nearOpacity: 0.68, farOpacity: 0.45,
    fogDens: 0.0027,
    hemiSky: 0xe6eff8, hemiGround: 0x82898f, hemiInt: 0.88,
    sunCol: 0xf0f5ff, sunInt: 1.65,
    grass: 0xdce6ee, foliageDeep: 0x556b58, foliageMid: 0x758578, foliageWillow: 0x9aa49c
  }
};

// 天气水墨覆层（晴/雨天烟墨/伏旱晴燥/瑞雪苍茫），在模块加载期一次性烘焙为静态 THREE.Color
const WEATHER_OVERLAYS = {
  clear: null,
  rain: {
    bg: 0xbccdd7, bgBlend: 0.78,
    fog: 0xb6c7d1, fogBlend: 0.82,
    skyDome: 0xc0d0da, skyBlend: 0.78,
    mountainNear: 0x4e6068, nearBlend: 0.72,
    mountainFar: 0x82959f, farBlend: 0.78,
    nearOpacity: 0.78, farOpacity: 0.46,
    fogDens: 0.0033,
    hemiSky: 0xd6e4ec, hemiGround: 0x626b64, hemiInt: 0.86,
    sunCol: 0xdce8f0, sunInt: 1.35
  },
  drought: {
    bg: 0xebd8b8, bgBlend: 0.78,
    fog: 0xe6cfa8, fogBlend: 0.82,
    skyDome: 0xf0dec0, skyBlend: 0.78,
    mountainNear: 0xa3855a, nearBlend: 0.68,
    mountainFar: 0xcbb692, farBlend: 0.72,
    nearOpacity: 0.70, farOpacity: 0.46,
    fogDens: 0.0028,
    hemiSky: 0xfff0d4, hemiGround: 0x99794c, hemiInt: 0.92,
    sunCol: 0xffd796, sunInt: 2.30,
    grass: 0xdcc088
  },
  snow: {
    bg: 0xe1eaf2, bgBlend: 0.76,
    fog: 0xdde7f0, fogBlend: 0.82,
    skyDome: 0xe6eef6, skyBlend: 0.78,
    mountainNear: 0x8697a6, nearBlend: 0.72,
    mountainFar: 0xb9c7d3, farBlend: 0.78,
    nearOpacity: 0.66, farOpacity: 0.42,
    fogDens: 0.0031,
    hemiSky: 0xecf3fa, hemiGround: 0x959ea6, hemiInt: 0.90,
    sunCol: 0xf3f7ff, sunInt: 1.58
  }
};

function makeBlendedColor(baseHex, targetHex, blend) {
  const col = new THREE.Color(baseHex);
  if (typeof targetHex === 'number' && blend > 0) {
    _tmpBlendColor.setHex(targetHex);
    col.lerp(_tmpBlendColor, blend);
  }
  return col;
}

function buildAtmospherePalette() {
  const table = {};
  const seasons = Object.keys(SEASON_THEMES);
  const weathers = Object.keys(WEATHER_OVERLAYS);

  for (let s = 0; s < seasons.length; s++) {
    const season = seasons[s];
    const base = SEASON_THEMES[season];
    const byWeather = {};
    for (let w = 0; w < weathers.length; w++) {
      const wk = weathers[w];
      const ov = WEATHER_OVERLAYS[wk];
      byWeather[wk] = Object.freeze({
        season,
        weather: wk,
        bg: ov ? makeBlendedColor(base.bg, ov.bg, ov.bgBlend) : new THREE.Color(base.bg),
        fog: ov ? makeBlendedColor(base.fog, ov.fog, ov.fogBlend) : new THREE.Color(base.fog),
        skyDome: ov ? makeBlendedColor(base.skyDome, ov.skyDome, ov.skyBlend) : new THREE.Color(base.skyDome),
        mountainNear: ov
          ? makeBlendedColor(base.mountainNear, ov.mountainNear, ov.nearBlend)
          : new THREE.Color(base.mountainNear),
        mountainFar: ov
          ? makeBlendedColor(base.mountainFar, ov.mountainFar, ov.farBlend)
          : new THREE.Color(base.mountainFar),
        nearOpacity: ov ? ov.nearOpacity : base.nearOpacity,
        farOpacity: ov ? ov.farOpacity : base.farOpacity,
        fogDens: ov ? ov.fogDens : base.fogDens,
        hemiSky: new THREE.Color(ov ? ov.hemiSky : base.hemiSky),
        hemiGround: new THREE.Color(ov ? ov.hemiGround : base.hemiGround),
        hemiInt: ov ? ov.hemiInt : base.hemiInt,
        sunCol: new THREE.Color(ov ? ov.sunCol : base.sunCol),
        sunInt: ov ? ov.sunInt : base.sunInt,
        grassHex: ov && typeof ov.grass === 'number' ? ov.grass : base.grass,
        foliageDeepHex: base.foliageDeep,
        foliageMidHex: base.foliageMid,
        foliageWillowHex: base.foliageWillow
      });
    }
    table[season] = Object.freeze(byWeather);
  }
  return Object.freeze(table);
}

// 模块级预分配 4×4 静态色彩调色板（运行期严格零 new THREE.Color() 分配）
export const ATMOSPHERE_PALETTE = buildAtmospherePalette();

export function resolveAtmosphereWeatherKey(state, termIdx, season) {
  const weatherStr = String((state && state.weather) || '');
  if ((state && state.droughtActive) || /旱/.test(weatherStr)) {
    return 'drought';
  }
  if (weatherStr === '喜雨' || /雨/.test(weatherStr)) {
    return 'rain';
  }
  if (/雪/.test(weatherStr) || (season === '冬' && termIdx >= 19)) {
    return 'snow';
  }
  return 'clear';
}

export function getAtmosphereTarget(season, weatherKey = 'clear') {
  const bySeason = ATMOSPHERE_PALETTE[season] || ATMOSPHERE_PALETTE['春'];
  return bySeason[weatherKey] || bySeason.clear;
}

export function createFallbackParticleSprite() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRainStreakSprite() {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.strokeStyle = 'rgba(220,242,255,0.92)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(21, 6);
  ctx.lineTo(11, 58);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 选中光环、点击波纹、反馈粒子池、四季动态光照与天气/炊烟粒子方法集（挂载至 FarmWorld3D.prototype）
 */
export const weatherAndFxMethods = {
  _initSelectionAndHoverRings() {
    // 持久脉动选中环（零重建切换）
    const selGroup = new THREE.Group();
    const outerGeo = new THREE.RingGeometry(0.92, 1.03, 48);
    outerGeo.rotateX(-Math.PI / 2);
    this._selRingMat = new THREE.MeshBasicMaterial({
      color: 0xd93829,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const outerMesh = new THREE.Mesh(outerGeo, this._selRingMat);
    outerMesh.renderOrder = 2;
    selGroup.add(outerMesh);

    const innerGeo = new THREE.RingGeometry(0.83, 0.92, 48);
    innerGeo.rotateX(-Math.PI / 2);
    this._selInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const innerMesh = new THREE.Mesh(innerGeo, this._selInnerMat);
    innerMesh.position.y = -0.01;
    innerMesh.renderOrder = 1;
    selGroup.add(innerMesh);

    selGroup.visible = false;
    selGroup.userData.baseR = 5;
    this.selectionRing = selGroup;
    this.fxRoot.add(this.selectionRing);

    // 桌面端轻量悬停金环
    const hoverGeo = new THREE.RingGeometry(0.95, 1.03, 40);
    hoverGeo.rotateX(-Math.PI / 2);
    this._hoverRingMat = new THREE.MeshBasicMaterial({
      color: 0xf4c553,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.hoverRing = new THREE.Mesh(hoverGeo, this._hoverRingMat);
    this.hoverRing.visible = false;
    this.hoverRing.renderOrder = 1;
    this.fxRoot.add(this.hoverRing);

    // 社员脚下温和选中光环（零重建、跟随通勤社员实时移动）
    const vSelGroup = new THREE.Group();
    const vOuterGeo = new THREE.RingGeometry(0.46, 0.58, 36);
    vOuterGeo.rotateX(-Math.PI / 2);
    this._villagerSelOuterMat = new THREE.MeshBasicMaterial({
      color: 0xd93829,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const vOuterMesh = new THREE.Mesh(vOuterGeo, this._villagerSelOuterMat);
    vOuterMesh.renderOrder = 2;
    vSelGroup.add(vOuterMesh);

    const vInnerGeo = new THREE.RingGeometry(0.30, 0.46, 36);
    vInnerGeo.rotateX(-Math.PI / 2);
    this._villagerSelInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const vInnerMesh = new THREE.Mesh(vInnerGeo, this._villagerSelInnerMat);
    vInnerMesh.position.y = -0.008;
    vInnerMesh.renderOrder = 1;
    vSelGroup.add(vInnerMesh);

    vSelGroup.visible = false;
    this.villagerSelectionRing = vSelGroup;
    this.fxRoot.add(this.villagerSelectionRing);
  },

  _initTapRipples() {
    this.tapRipples = [];
    this._rippleCursor = 0;
    const geo = new THREE.RingGeometry(0.76, 1.0, 32);
    geo.rotateX(-Math.PI / 2);
    geo.userData.shared = true;
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffdf7e,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.fxRoot.add(mesh);
      this.tapRipples.push({ mesh, mat, age: 1, maxAge: 0.46, startR: 0.5, endR: 3.4 });
    }
  },

  _initBurstPool() {
    const geo = new THREE.OctahedronGeometry(0.19, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.burstMesh = new THREE.InstancedMesh(geo, mat, BURST_POOL_SIZE);
    this.burstMesh.castShadow = false;
    this.burstMesh.receiveShadow = false;
    this.burstMesh.frustumCulled = false;

    this._burstSlots = [];
    this._burstCursor = 0;
    this._burstDirty = false;
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < BURST_POOL_SIZE; i++) {
      this.burstMesh.setMatrixAt(i, zeroMat);
      this.burstMesh.setColorAt(i, _WHITE_COLOR);
      this._burstSlots.push({
        active: false,
        age: 1,
        maxAge: 0.85,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        rot: 0, rotSpeed: 0, baseScale: 1
      });
    }
    this.burstMesh.instanceMatrix.needsUpdate = true;
    if (this.burstMesh.instanceColor) this.burstMesh.instanceColor.needsUpdate = true;
    this.fxRoot.add(this.burstMesh);
  },

  _initWeatherPoints() {
    const positions = new Float32Array(WEATHER_COUNT * 3);
    this.weatherMeta = [];
    for (let i = 0; i < WEATHER_COUNT; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 110;
      positions[i * 3 + 1] = 0.8 + Math.random() * 25;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 110;
      this.weatherMeta.push({
        phase: Math.random() * Math.PI * 2,
        speed: 0.8 + Math.random() * 0.45,
        driftX: (Math.random() - 0.5) * 1.4,
        driftZ: (Math.random() - 0.5) * 1.2
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.weatherMat = new THREE.PointsMaterial({
      size: 0.55,
      map: this._particleTex,
      color: 0xf8bfd0,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      sizeAttenuation: true
    });
    this.weatherPoints = new THREE.Points(geo, this.weatherMat);
    this.weatherPoints.frustumCulled = false;
    this.weatherPoints.visible = false;
    this.outdoorScene.add(this.weatherPoints);
  },

  _initChimneySmoke() {
    this.smokeGroup = new THREE.Group();
    this.smokePuffs = [];
    this._smokeTimer = 0;
    this._smokeChimneyIdx = 0;
    this._smokeCursor = 0;
    for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this._particleTex,
        color: 0xf3efe6,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.smokeGroup.add(sprite);
      this.smokePuffs.push({
        sprite, mat,
        active: false,
        age: 1, maxAge: 3.4,
        x: 0, y: 0, z: 0,
        vx: 0.45, vy: 0.85, vz: 0.16,
        phase: Math.random() * Math.PI * 2
      });
    }
    this.outdoorScene.add(this.smokeGroup);
  },

  spawnTapRipple(worldPos, isHit = true) {
    if (!worldPos || !Array.isArray(this.tapRipples) || this.tapRipples.length === 0) return;
    const slot = this.tapRipples[this._rippleCursor || 0];
    if (!slot) return;
    this._rippleCursor = (this._rippleCursor + 1) % this.tapRipples.length;
    const groundY = getTerrainHeight(worldPos.x, worldPos.z);
    slot.mesh.position.set(worldPos.x, groundY + 0.26, worldPos.z);
    slot.mat.color.setHex(isHit ? 0xffd76e : 0xf2ece1);
    slot.startR = isHit ? 0.65 : 0.35;
    slot.endR = isHit ? 3.9 : 2.1;
    slot.maxAge = isHit ? 0.48 : 0.38;
    slot.age = 0;
    slot.mesh.scale.set(slot.startR, 1, slot.startR);
    slot.mat.opacity = 0.72;
    slot.mesh.visible = true;
  },

  spawnBurst(tileId, kind = 'work') {
    const p = this.entityPosMap.get(tileId);
    if (!p) return;
    const palette = BURST_PALETTES[kind] || BURST_PALETTES.work;
    const baseY = getTerrainHeight(p.x, p.z) + Math.min(2.4, (p.labelY || 2.5) * 0.55);

    for (let i = 0; i < BURST_EMIT_COUNT; i++) {
      const idx = this._burstCursor;
      this._burstCursor = (this._burstCursor + 1) % BURST_POOL_SIZE;
      const s = this._burstSlots[idx];
      const ang = (i / BURST_EMIT_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const spd = 1.4 + Math.random() * 2.2;
      s.active = true;
      s.age = 0;
      s.maxAge = 0.72 + Math.random() * 0.34;
      s.x = p.x + Math.cos(ang) * (0.4 + Math.random() * 1.1);
      s.y = baseY + Math.random() * 0.55;
      s.z = p.z + Math.sin(ang) * (0.4 + Math.random() * 1.1);
      s.vx = Math.cos(ang) * spd;
      s.vy = 3.2 + Math.random() * 2.9;
      s.vz = Math.sin(ang) * spd;
      s.rot = Math.random() * Math.PI * 2;
      s.rotSpeed = (Math.random() - 0.5) * 8.5;
      s.baseScale = 0.75 + Math.random() * 0.65;

      this._tmpColor.setHex(palette[i % palette.length]);
      this.burstMesh.setColorAt(idx, this._tmpColor);
    }
    if (this.burstMesh.instanceColor) this.burstMesh.instanceColor.needsUpdate = true;
    this._burstDirty = true;
  },

  _updateShadowCenter(cx, cz, force = false) {
    if (!this.sunLight) return;
    const dx = cx - this._lastShadowCenter.x;
    const dz = cz - this._lastShadowCenter.z;
    if (!force && Math.hypot(dx, dz) <= 26) return;
    const sx = Math.round(cx / 8) * 8;
    const sz = Math.round(cz / 8) * 8;
    this._lastShadowCenter.x = sx;
    this._lastShadowCenter.z = sz;
    this.sunLight.position.set(sx + 56, 78, sz + 42);
    this.sunLight.target.position.set(sx, 0, sz);
    this.sunLight.target.updateMatrixWorld();
    this.renderer.shadowMap.needsUpdate = true;
  },

  _resolveAtmosphereRefs() {
    let mountainMats = (this.animRefs && this.animRefs.distantMountainMats) || null;
    let skyDomeMat = (this.animRefs && this.animRefs.skyDomeMat) || null;

    if (!mountainMats && this.mats && this.mats.distantMountainMats) {
      mountainMats = this.mats.distantMountainMats;
    }
    if (!skyDomeMat && this.mats && this.mats.skyDomeMat) {
      skyDomeMat = this.mats.skyDomeMat;
    }

    if ((!mountainMats || !skyDomeMat) && this.worldRoot && typeof this.worldRoot.getObjectByName === 'function') {
      const plinth = this.worldRoot.getObjectByName('MuseumDioramaPlinth');
      if (plinth && plinth.userData) {
        if (!mountainMats && plinth.userData.distantMountainMats) {
          mountainMats = plinth.userData.distantMountainMats;
        }
        if (!skyDomeMat && plinth.userData.skyDomeMat) {
          skyDomeMat = plinth.userData.skyDomeMat;
        }
      }
    }

    if (this.animRefs && typeof this.animRefs === 'object') {
      if (mountainMats && !this.animRefs.distantMountainMats) {
        this.animRefs.distantMountainMats = mountainMats;
      }
      if (skyDomeMat && !this.animRefs.skyDomeMat) {
        this.animRefs.skyDomeMat = skyDomeMat;
      }
    }

    let nearMat = null;
    let farMat = null;
    if (Array.isArray(mountainMats)) {
      nearMat = mountainMats[0] || null;
      farMat = mountainMats[1] || null;
    } else if (mountainMats && typeof mountainMats === 'object') {
      nearMat = mountainMats.near || null;
      farMat = mountainMats.far || null;
    }

    _atmosphereRefsOut.near = nearMat;
    _atmosphereRefsOut.far = farMat;
    _atmosphereRefsOut.skyDome = skyDomeMat;
    return _atmosphereRefsOut;
  },

  _applyWeatherLighting(state) {
    const safeState = state || {};
    const termIdx = (((safeState.termIndex || 0) % 24) + 24) % 24;
    const term = getSolarTerm(termIdx);
    const season = term ? term.season : (isWinterTerm(termIdx) ? '冬' : '春');
    const weatherKey = resolveAtmosphereWeatherKey(safeState, termIdx, season);
    const target = getAtmosphereTarget(season, weatherKey);

    // 原地微调共享材质季节色相（保留常青松柏与竹林，0 重建开销）
    if (this.mats) {
      if (this.mats.grass && this.mats.grass.color) this.mats.grass.color.setHex(target.grassHex);
      if (this.mats.foliageDeep && this.mats.foliageDeep.color) this.mats.foliageDeep.color.setHex(target.foliageDeepHex);
      if (this.mats.foliageMid && this.mats.foliageMid.color) this.mats.foliageMid.color.setHex(target.foliageMidHex);
      if (this.mats.foliageWillow && this.mats.foliageWillow.color) this.mats.foliageWillow.color.setHex(target.foliageWillowHex);
    }

    this._currentSeason = season;
    this._currentWeatherKey = weatherKey;
    this._isRainyWeather = weatherKey === 'rain';
    this._isDroughtWeather = weatherKey === 'drought';

    if (this.blossomGroup) this.blossomGroup.visible = (season === '春');
    if (this.snowCapGroup) this.snowCapGroup.visible = (season === '冬');

    // 直接引用模块级预分配静态调色条目（零 new THREE.Color / 零堆分配）
    this._lightTarget = target;
    const atmo = this._resolveAtmosphereRefs();

    if (!this._lightInitialized) {
      this._lightInitialized = true;
      if (this.outdoorScene && this.outdoorScene.background && this.outdoorScene.background.isColor) {
        this.outdoorScene.background.copy(target.bg);
      }
      if (this.outdoorScene && this.outdoorScene.fog) {
        if (this.outdoorScene.fog.color && this.outdoorScene.fog.color.isColor) {
          this.outdoorScene.fog.color.copy(target.fog);
        }
        if (typeof this.outdoorScene.fog.density === 'number') {
          this.outdoorScene.fog.density = target.fogDens;
        }
      }
      if (this.hemiLight) {
        if (this.hemiLight.color) this.hemiLight.color.copy(target.hemiSky);
        if (this.hemiLight.groundColor) this.hemiLight.groundColor.copy(target.hemiGround);
        this.hemiLight.intensity = target.hemiInt;
      }
      if (this.sunLight) {
        if (this.sunLight.color) this.sunLight.color.copy(target.sunCol);
        this.sunLight.intensity = target.sunInt;
      }
      if (atmo.skyDome && atmo.skyDome.color) {
        atmo.skyDome.color.copy(target.skyDome);
      }
      if (atmo.near && atmo.near.color) {
        atmo.near.color.copy(target.mountainNear);
        if (typeof atmo.near.opacity === 'number') atmo.near.opacity = target.nearOpacity;
      }
      if (atmo.far && atmo.far.color) {
        atmo.far.color.copy(target.mountainFar);
        if (typeof atmo.far.opacity === 'number') atmo.far.opacity = target.farOpacity;
      }
      if (this.mats && this.mats.distantHill && this.mats.distantHill.color) {
        this.mats.distantHill.color.copy(target.mountainFar);
      }
      this._boundSkyDomeMat = atmo.skyDome;
      this._boundNearMountainMat = atmo.near;
      this._boundFarMountainMat = atmo.far;
    } else {
      // 地形重建产生新天幕/远山材质实例时无缝承接上一帧色值，避免单帧跳色
      if (atmo.skyDome && atmo.skyDome !== this._boundSkyDomeMat) {
        if (atmo.skyDome.color) {
          const prevSky = this._boundSkyDomeMat && this._boundSkyDomeMat.color;
          atmo.skyDome.color.copy(prevSky || target.skyDome);
        }
        this._boundSkyDomeMat = atmo.skyDome;
      }
      if (atmo.near && atmo.near !== this._boundNearMountainMat) {
        if (atmo.near.color) {
          const prevNear = this._boundNearMountainMat && this._boundNearMountainMat.color;
          atmo.near.color.copy(prevNear || target.mountainNear);
        }
        if (typeof atmo.near.opacity === 'number') {
          const prevOp = this._boundNearMountainMat && this._boundNearMountainMat.opacity;
          atmo.near.opacity = Number.isFinite(prevOp) ? prevOp : target.nearOpacity;
        }
        this._boundNearMountainMat = atmo.near;
      }
      if (atmo.far && atmo.far !== this._boundFarMountainMat) {
        if (atmo.far.color) {
          const prevFar = this._boundFarMountainMat && this._boundFarMountainMat.color;
          atmo.far.color.copy(prevFar || target.mountainFar);
        }
        if (typeof atmo.far.opacity === 'number') {
          const prevOp = this._boundFarMountainMat && this._boundFarMountainMat.opacity;
          atmo.far.opacity = Number.isFinite(prevOp) ? prevOp : target.farOpacity;
        }
        this._boundFarMountainMat = atmo.far;
      }
    }

    // 切换单 Draw Call 天气粒子模式
    let nextMode = 'none';
    if (weatherKey === 'rain') {
      nextMode = 'rain';
    } else if (weatherKey === 'drought') {
      nextMode = 'dust';
    } else if (weatherKey === 'snow') {
      nextMode = 'snow';
    } else if (season === '春') {
      nextMode = 'petals';
    }
    this._setWeatherMode(nextMode);
  },

  _setWeatherMode(mode) {
    if (this.weatherMode === mode) return;
    this.weatherMode = mode;
    if (!this.weatherPoints || !this.weatherMat) return;
    if (mode === 'none') {
      this.weatherPoints.visible = false;
      return;
    }
    this.weatherPoints.visible = true;
    if (mode === 'rain') {
      this.weatherMat.map = this._rainStreakTex;
      this.weatherMat.color.setHex(0xc8e4f8);
      this.weatherMat.size = 0.85;
      this.weatherMat.opacity = 0.62;
    } else if (mode === 'dust') {
      this.weatherMat.map = this._particleTex;
      this.weatherMat.color.setHex(0xe8c78a);
      this.weatherMat.size = 0.62;
      this.weatherMat.opacity = 0.46;
    } else if (mode === 'snow') {
      this.weatherMat.map = this._particleTex;
      this.weatherMat.color.setHex(0xf7fbff);
      this.weatherMat.size = 0.62;
      this.weatherMat.opacity = 0.86;
    } else {
      // Spring pink petals
      this.weatherMat.map = this._particleTex;
      this.weatherMat.color.setHex(0xf8bfd0);
      this.weatherMat.size = 0.56;
      this.weatherMat.opacity = 0.80;
    }
    this.weatherMat.needsUpdate = true;
  },

  _updateLightingLerp(dt) {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    if (!this._lightTarget || safeDt <= 0) return;
    const lk = 1 - Math.exp(-3.2 * safeDt);
    const t = this._lightTarget;

    if (this.outdoorScene) {
      if (this.outdoorScene.background && this.outdoorScene.background.isColor) {
        this.outdoorScene.background.lerp(t.bg, lk);
      }
      if (this.outdoorScene.fog) {
        if (this.outdoorScene.fog.color && this.outdoorScene.fog.color.isColor) {
          this.outdoorScene.fog.color.lerp(t.fog, lk);
        }
        if (typeof this.outdoorScene.fog.density === 'number') {
          this.outdoorScene.fog.density += (t.fogDens - this.outdoorScene.fog.density) * lk;
        }
      }
    }
    if (this.hemiLight) {
      if (this.hemiLight.color) this.hemiLight.color.lerp(t.hemiSky, lk);
      if (this.hemiLight.groundColor) this.hemiLight.groundColor.lerp(t.hemiGround, lk);
      this.hemiLight.intensity += (t.hemiInt - this.hemiLight.intensity) * lk;
    }
    if (this.sunLight) {
      if (this.sunLight.color) this.sunLight.color.lerp(t.sunCol, lk);
      this.sunLight.intensity += (t.sunInt - this.sunLight.intensity) * lk;
    }

    const atmo = this._resolveAtmosphereRefs();
    if (atmo.skyDome && atmo.skyDome.color) {
      atmo.skyDome.color.lerp(t.skyDome, lk);
    }
    if (atmo.near && atmo.near.color) {
      atmo.near.color.lerp(t.mountainNear, lk);
      if (typeof atmo.near.opacity === 'number') {
        atmo.near.opacity += (t.nearOpacity - atmo.near.opacity) * lk;
      }
    }
    if (atmo.far && atmo.far.color) {
      atmo.far.color.lerp(t.mountainFar, lk);
      if (typeof atmo.far.opacity === 'number') {
        atmo.far.opacity += (t.farOpacity - atmo.far.opacity) * lk;
      }
    }
    if (this.mats && this.mats.distantHill && this.mats.distantHill.color) {
      this.mats.distantHill.color.lerp(t.mountainFar, lk);
    }
  },

  _getWarmGlowBoost() {
    let boost = 1.0;
    const st = this._lastState;
    const isRain = Boolean(
      this._isRainyWeather || this.weatherMode === 'rain' || (st && st.weather === '喜雨')
    );
    let season = this._currentSeason || null;
    if (!season && st && typeof st.termIndex === 'number') {
      const term = getSolarTerm(st.termIndex);
      season = term ? term.season : (isWinterTerm(st.termIndex) ? '冬' : '春');
    }
    const isWinter = season === '冬' || this.weatherMode === 'snow';
    const isAutumnDusk = season === '秋';

    if (isRain) boost += 0.24;
    if (isWinter) boost += 0.18;
    else if (isAutumnDusk) boost += 0.10;

    const sunInt = this.sunLight && Number.isFinite(this.sunLight.intensity) ? this.sunLight.intensity : null;
    if (sunInt !== null && sunInt < 1.85) {
      const lowLightRatio = Math.min(1, (1.85 - sunInt) / 0.85);
      boost += lowLightRatio * 0.16;
    }
    return boost;
  },

  _updateGlowMeshes(timeSec) {
    const glowMeshes = this.animRefs && this.animRefs.glowMeshes;
    if (!Array.isArray(glowMeshes) || glowMeshes.length === 0) return;
    const t = Number.isFinite(timeSec) ? timeSec : 0;
    const boost = this._getWarmGlowBoost();

    for (let i = 0; i < glowMeshes.length; i++) {
      const mesh = glowMeshes[i];
      if (!mesh || !mesh.material) continue;
      const cfg = mesh.userData && mesh.userData.pulseGlow;
      if (!cfg) continue;
      const base = Number.isFinite(cfg.base) ? cfg.base : 0.8;
      const amp = Number.isFinite(cfg.amp) ? cfg.amp : 0.25;
      const speed = Number.isFinite(cfg.speed) ? cfg.speed : 2.5;
      const phase = Number.isFinite(cfg.phase) ? cfg.phase : i * 1.1;
      const nextIntensity = Math.max(0.05, (base + Math.sin(t * speed + phase) * amp) * boost);

      const mat = mesh.material;
      if (Array.isArray(mat)) {
        for (let m = 0; m < mat.length; m++) {
          if (mat[m] && typeof mat[m].emissiveIntensity === 'number') {
            mat[m].emissiveIntensity = nextIntensity;
          }
        }
      } else if (typeof mat.emissiveIntensity === 'number') {
        mat.emissiveIntensity = nextIntensity;
      }
    }
  },

  _updateCanalWaterShimmer(timeSec) {
    if (!this.lastCanalState || !this.mats || !this.mats.water) return;
    const waterMat = this.mats.water;
    const t = Number.isFinite(timeSec) ? timeSec : 0;
    const st = this._lastState;
    const isRain = Boolean(
      this._isRainyWeather || this.weatherMode === 'rain' || (st && st.weather === '喜雨')
    );
    const isDrought = Boolean(
      this._isDroughtWeather || this.weatherMode === 'dust' || (st && st.droughtActive)
    );

    if (isRain) {
      // 雨天轻涟：水面略增漫反射与细密雨滴波纹起伏，全部原地标量更新
      waterMat.roughness = 0.21 + 0.05 * (0.5 + 0.5 * Math.sin(t * 3.4));
      waterMat.metalness = 0.11 + 0.04 * (0.5 + 0.5 * Math.sin(t * 2.6 + 0.5));
      waterMat.opacity = 0.85 + 0.03 * Math.sin(t * 2.4);
      if (typeof waterMat.bumpScale === 'number') {
        waterMat.bumpScale = 0.20 + 0.04 * Math.sin(t * 5.0);
      }
    } else if (isDrought) {
      // 盛夏晴燥：强日照锐利高光粼粼微闪
      waterMat.roughness = 0.09 + 0.035 * (0.5 + 0.5 * Math.sin(t * 2.1));
      waterMat.metalness = 0.22 + 0.07 * (0.5 + 0.5 * Math.sin(t * 1.55 + 0.7));
      waterMat.opacity = 0.82 + 0.03 * Math.sin(t * 1.35);
      if (typeof waterMat.bumpScale === 'number') {
        waterMat.bumpScale = 0.12 + 0.02 * Math.sin(t * 2.3 + 0.4);
      }
    } else {
      // 晴朗日照：柔和粼粼微光与清透微澜律动
      waterMat.roughness = 0.11 + 0.04 * (0.5 + 0.5 * Math.sin(t * 1.9));
      waterMat.metalness = 0.20 + 0.07 * (0.5 + 0.5 * Math.sin(t * 1.45 + 0.8));
      waterMat.opacity = 0.81 + 0.04 * Math.sin(t * 1.25);
      if (typeof waterMat.bumpScale === 'number') {
        waterMat.bumpScale = 0.13 + 0.025 * Math.sin(t * 2.2 + 0.5);
      }
    }
  },

  _updateAmbientMicroFx(timeSec) {
    this._updateGlowMeshes(timeSec);
    this._updateCanalWaterShimmer(timeSec);
  },

  _updateWeatherPoints(timeSec, dt) {
    this._updateAmbientMicroFx(timeSec);
    if (!this.weatherPoints || !this.weatherPoints.visible) return;
    const posAttr = this.weatherPoints.geometry.attributes.position;
    const arr = posAttr.array;
    const mode = this.weatherMode;
    const cx = this.outdoorCam.tx;
    const cz = this.outdoorCam.tz;
    const baseY = Math.max(0, this.outdoorCam.ty);
    const halfSpan = 55;
    const fullSpan = 110;

    for (let i = 0; i < WEATHER_COUNT; i++) {
      const m = this.weatherMeta[i];
      const i3 = i * 3;
      let x = arr[i3];
      let y = arr[i3 + 1];
      let z = arr[i3 + 2];

      if (mode === 'rain') {
        x -= 3.6 * m.speed * dt;
        y -= 17.5 * m.speed * dt;
        z -= 1.1 * m.speed * dt;
      } else if (mode === 'dust') {
        x += (2.8 + Math.sin(timeSec * 0.9 + m.phase) * 1.1) * m.speed * dt;
        y += Math.sin(timeSec * 1.4 + m.phase) * 0.35 * dt - 0.15 * dt;
        z += (0.8 + m.driftZ * 0.5) * dt;
      } else if (mode === 'snow') {
        x += (Math.sin(timeSec * 1.1 + m.phase) * 0.9 + 0.35) * dt;
        y -= 2.1 * m.speed * dt;
        z += Math.cos(timeSec * 0.9 + m.phase) * 0.65 * dt;
      } else {
        // Spring floating petals
        x += (Math.sin(timeSec * 1.3 + m.phase) * 1.25 + 0.65) * dt;
        y -= 1.3 * m.speed * dt;
        z += Math.cos(timeSec * 1.0 + m.phase) * 0.85 * dt;
      }

      if (y < baseY + 0.3) {
        y = baseY + (mode === 'dust' ? 1.5 + Math.random() * 11 : 21 + Math.random() * 6);
        x = cx + (Math.random() - 0.5) * fullSpan;
        z = cz + (Math.random() - 0.5) * fullSpan;
      } else if (y > baseY + 28) {
        y = baseY + 1.0 + Math.random() * 4;
      }

      let dx = x - cx;
      if (dx < -halfSpan || dx > halfSpan) {
        dx = ((((dx + halfSpan) % fullSpan) + fullSpan) % fullSpan) - halfSpan;
        x = cx + dx;
      }
      let dz = z - cz;
      if (dz < -halfSpan || dz > halfSpan) {
        dz = ((((dz + halfSpan) % fullSpan) + fullSpan) % fullSpan) - halfSpan;
        z = cz + dz;
      }

      arr[i3] = x;
      arr[i3 + 1] = y;
      arr[i3 + 2] = z;
    }
    posAttr.needsUpdate = true;
  },

  _updateChimneySmoke(timeSec, dt) {
    if (!Array.isArray(this.smokePuffs) || this.smokePuffs.length === 0) return;
    const chimneys = this.animRefs && this.animRefs.chimneys;
    const poolLen = this.smokePuffs.length;
    if (chimneys && chimneys.length > 0) {
      this._smokeTimer = (this._smokeTimer || 0) + dt;
      const emitInterval = Math.max(0.24, 0.42 / Math.min(3, chimneys.length));
      if (this._smokeTimer >= emitInterval) {
        this._smokeTimer = 0;
        const chIdx = (this._smokeChimneyIdx || 0) % chimneys.length;
        const ch = chimneys[chIdx];
        this._smokeChimneyIdx = (chIdx + 1) % chimneys.length;

        let cx = 0, cy = 0, cz = 0;
        if (ch && typeof ch.getWorldPosition === 'function') {
          const tmpPos = this._tmpVec || _smokePosScratch;
          ch.getWorldPosition(tmpPos);
          cx = tmpPos.x; cy = tmpPos.y; cz = tmpPos.z;
        } else if (ch) {
          cx = ch.x || 0; cy = ch.y || 0; cz = ch.z || 0;
        }

        const cursor = (this._smokeCursor || 0) % poolLen;
        const puff = this.smokePuffs[cursor];
        this._smokeCursor = (cursor + 1) % poolLen;
        puff.active = true;
        puff.age = 0;
        puff.maxAge = 3.0 + Math.random() * 1.1;
        puff.x = cx + (Math.random() - 0.5) * 0.14;
        puff.y = cy;
        puff.z = cz + (Math.random() - 0.5) * 0.14;
        puff.vx = 0.42 + Math.random() * 0.25;
        puff.vy = 0.78 + Math.random() * 0.28;
        puff.vz = 0.14 + (Math.random() - 0.5) * 0.18;
        puff.sprite.visible = true;
      }
    }

    for (let i = 0; i < poolLen; i++) {
      const p = this.smokePuffs[i];
      if (!p.active) continue;
      p.age += dt;
      const t = p.age / p.maxAge;
      if (t >= 1) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      p.x += (p.vx + Math.sin(timeSec * 1.4 + p.phase) * 0.16) * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.sprite.position.set(p.x, p.y, p.z);
      const sc = 0.48 + t * 1.45;
      p.sprite.scale.set(sc, sc, 1);
      const fadeIn = Math.min(1, t / 0.18);
      const fadeOut = 1 - t;
      p.mat.opacity = fadeIn * fadeOut * 0.34;
    }
  },

  _updateTapRipples(dt) {
    if (!Array.isArray(this.tapRipples) || this.tapRipples.length === 0) return;
    for (let i = 0; i < this.tapRipples.length; i++) {
      const r = this.tapRipples[i];
      if (!r.mesh.visible) continue;
      r.age += dt;
      const t = r.age / r.maxAge;
      if (t >= 1) {
        r.mesh.visible = false;
        continue;
      }
      const ease = 1 - (1 - t) * (1 - t);
      const rad = r.startR + (r.endR - r.startR) * ease;
      r.mesh.scale.set(rad, 1, rad);
      r.mat.opacity = (1 - t) * 0.72;
    }
  },

  _updateBurstPool(dt) {
    if (!this._burstDirty || !Array.isArray(this._burstSlots) || !this.burstMesh) return;
    let anyActive = false;
    const dummy = this._tmpDummy;

    for (let i = 0; i < BURST_POOL_SIZE; i++) {
      const s = this._burstSlots[i];
      if (!s.active) continue;
      s.age += dt;
      const t = s.age / s.maxAge;
      if (t >= 1) {
        s.active = false;
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        this.burstMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      anyActive = true;
      s.vy -= 8.8 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.rot += s.rotSpeed * dt;

      const pop = t < 0.15 ? t / 0.15 : 1 - ((t - 0.15) / 0.85);
      const sc = Math.max(0.001, s.baseScale * pop);
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(s.rot, s.rot * 0.7, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      this.burstMesh.setMatrixAt(i, dummy.matrix);
    }

    this.burstMesh.instanceMatrix.needsUpdate = true;
    this._burstDirty = anyActive;
  }
};
