import * as THREE from 'three';
import { getTerrainHeight } from '../../data/terrainMath.js';
import { isWinterTerm, getSolarTerm } from '../../data/solarTerms.js';

const BURST_POOL_SIZE = 48;
const BURST_EMIT_COUNT = 14;
const WEATHER_COUNT = 160;
const SMOKE_POOL_SIZE = 16;

const _smokePos = new THREE.Vector3();
const _WHITE = new THREE.Color(0xffffff);
const _tmpCol = new THREE.Color();
const _atmoOut = { near: null, far: null, skyDome: null };
const rnd = Math.random;
const sin = Math.sin;

const BURST_PALETTES = {
  harvest: [0xffd447, 0xffb703, 0xfff3b0],
  upgrade: [0xffd447, 0xd93829, 0xff7b47],
  water: [0x4fc3f7, 0x81d4fa, 0xe1f5fe],
  manure: [0x4caf50, 0x81c784, 0xc8e6c9],
  work: [0xfff3d6, 0xffe0a3, 0xf7c873]
};

// 四季调色 [bg, fog, skyDome, mNear, mFar, nearOp, farOp, fogDens, hemiSky, hemiGround, hemiInt, sunCol, sunInt, grass, fDeep, fMid, fWillow]
const SEASONS = {
  '春': [0xe2eef2, 0xdcece9, 0xe8f3f6, 0x63907c, 0x95b6b4, 0.74, 0.5, 0.0022, 0xf4f9ff, 0x837252, 0.96, 0xfff3dc, 2.02, 0xdff5be, 0x457539, 0x629648, 0x8cc25a],
  '夏': [0xcce4f5, 0xcde1ee, 0xd2e8f8, 0x467068, 0x7fa0ae, 0.78, 0.52, 0.0021, 0xe6f4ff, 0x726845, 0.95, 0xfff6e0, 2.15, 0xf4fce8, 0x3b6633, 0x527f3f, 0x6f994d],
  '秋': [0xecdcc4, 0xe9d4b6, 0xf2e3cc, 0x9b7952, 0xc2aa8e, 0.74, 0.5, 0.0024, 0xfff1dc, 0x8c6e46, 0.92, 0xffe0a8, 1.98, 0xead096, 0x9c6a2b, 0xd28b2c, 0xd9a83c],
  '冬': [0xd8e3ec, 0xd5dfe8, 0xdfe8f0, 0x758592, 0xa8b5c0, 0.68, 0.45, 0.0027, 0xe6eff8, 0x82898f, 0.88, 0xf0f5ff, 1.65, 0xdce6ee, 0x556b58, 0x758578, 0x9aa49c]
};

// 天气覆层 [bg, bgB, fog, fogB, sky, skyB, near, nearB, far, farB, nearOp, farOp, fogDens, hemiSky, hemiGround, hemiInt, sunCol, sunInt, grass?]
const OVERLAYS = {
  clear: null,
  rain: [0xbccdd7, 0.78, 0xb6c7d1, 0.82, 0xc0d0da, 0.78, 0x4e6068, 0.72, 0x82959f, 0.78, 0.78, 0.46, 0.0033, 0xd6e4ec, 0x626b64, 0.86, 0xdce8f0, 1.35],
  drought: [0xebd8b8, 0.78, 0xe6cfa8, 0.82, 0xf0dec0, 0.78, 0xa3855a, 0.68, 0xcbb692, 0.72, 0.7, 0.46, 0.0028, 0xfff0d4, 0x99794c, 0.92, 0xffd796, 2.3, 0xdcc088],
  snow: [0xe1eaf2, 0.76, 0xdde7f0, 0.82, 0xe6eef6, 0.78, 0x8697a6, 0.72, 0xb9c7d3, 0.78, 0.66, 0.42, 0.0031, 0xecf3fa, 0x959ea6, 0.9, 0xf3f7ff, 1.58]
};

const WEATHER_STYLES = {
  rain: [1, 0xc8e4f8, 0.85, 0.62],
  dust: [0, 0xe8c78a, 0.62, 0.46],
  snow: [0, 0xf7fbff, 0.62, 0.86],
  petals: [0, 0xf8bfd0, 0.56, 0.8]
};

function blendCol(base, ov, idx) {
  const c = new THREE.Color(base);
  if (ov) c.lerp(_tmpCol.setHex(ov[idx * 2]), ov[idx * 2 + 1]);
  return c;
}

function buildAtmospherePalette() {
  const table = {};
  for (const season of Object.keys(SEASONS)) {
    const b = SEASONS[season];
    const byW = {};
    for (const wk of Object.keys(OVERLAYS)) {
      const ov = OVERLAYS[wk];
      byW[wk] = Object.freeze({
        season, weather: wk,
        bg: blendCol(b[0], ov, 0),
        fog: blendCol(b[1], ov, 1),
        skyDome: blendCol(b[2], ov, 2),
        mountainNear: blendCol(b[3], ov, 3),
        mountainFar: blendCol(b[4], ov, 4),
        nearOpacity: ov ? ov[10] : b[5],
        farOpacity: ov ? ov[11] : b[6],
        fogDens: ov ? ov[12] : b[7],
        hemiSky: new THREE.Color(ov ? ov[13] : b[8]),
        hemiGround: new THREE.Color(ov ? ov[14] : b[9]),
        hemiInt: ov ? ov[15] : b[10],
        sunCol: new THREE.Color(ov ? ov[16] : b[11]),
        sunInt: ov ? ov[17] : b[12],
        grassHex: ov && ov[18] ? ov[18] : b[13],
        foliageDeepHex: b[14],
        foliageMidHex: b[15],
        foliageWillowHex: b[16]
      });
    }
    table[season] = Object.freeze(byW);
  }
  return Object.freeze(table);
}

// 模块级预分配 4×4 静态色彩调色板（运行期严格零 new THREE.Color() 分配）
export const ATMOSPHERE_PALETTE = buildAtmospherePalette();

export function resolveAtmosphereWeatherKey(state, termIdx, season) {
  const s = String((state && state.weather) || '');
  if ((state && state.droughtActive) || /旱/.test(s)) return 'drought';
  if (s === '喜雨' || /雨/.test(s)) return 'rain';
  if (/雪/.test(s) || (season === '冬' && termIdx >= 19)) return 'snow';
  return 'clear';
}

export function getAtmosphereTarget(season, weatherKey = 'clear') {
  const byS = ATMOSPHERE_PALETTE[season] || ATMOSPHERE_PALETTE['春'];
  return byS[weatherKey] || byS.clear;
}

function makeSpriteTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFallbackParticleSprite() {
  return makeSpriteTex(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
}

export function createRainStreakSprite() {
  return makeSpriteTex(32, 64, (ctx) => {
    ctx.strokeStyle = 'rgba(220,242,255,0.92)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(21, 6);
    ctx.lineTo(11, 58);
    ctx.stroke();
  });
}

function makeRingMesh(r0, r1, segs, color, opacity, order, y = 0) {
  const geo = new THREE.RingGeometry(r0, r1, segs);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  });
  const m = new THREE.Mesh(geo, mat);
  if (y) m.position.y = y;
  m.renderOrder = order;
  return [m, mat];
}

function syncAtmoMat(mat, prev, col, op, init) {
  if (!mat || (!init && mat === prev)) return prev;
  mat.color?.copy((!init && prev?.color) || col);
  if (op !== null && typeof mat.opacity === 'number') {
    mat.opacity = !init && Number.isFinite(prev?.opacity) ? prev.opacity : op;
  }
  return mat;
}

function shimmerWater(mat, t, wx, isPaddy) {
  const rain = wx === 1, dry = wx === 2;
  const s1 = 0.5 + 0.5 * sin(t * (rain ? 3.3 : dry ? 2.1 : 1.9));
  const s2 = 0.5 + 0.5 * sin(t * (rain ? 2.6 : 1.5) + 0.7);
  if (isPaddy) {
    mat.roughness = (rain ? 0.23 : dry ? 0.14 : 0.16) + 0.035 * s1;
    mat.metalness = (rain ? 0.09 : dry ? 0.16 : 0.12) + 0.04 * s2;
    mat.opacity = (rain ? 0.78 : dry ? 0.73 : 0.75) + 0.025 * sin(t * 1.5);
    if (typeof mat.bumpScale === 'number') mat.bumpScale = (rain ? 0.13 : dry ? 0.07 : 0.08) + 0.02 * sin(t * (rain ? 4.4 : 2.3));
  } else {
    mat.roughness = (rain ? 0.21 : dry ? 0.09 : 0.11) + (rain ? 0.05 : 0.04) * s1;
    mat.metalness = (rain ? 0.11 : dry ? 0.22 : 0.2) + (rain ? 0.04 : 0.07) * s2;
    mat.opacity = (rain ? 0.85 : dry ? 0.82 : 0.81) + 0.035 * sin(t * (rain ? 2.4 : 1.3));
    if (typeof mat.bumpScale === 'number') mat.bumpScale = (rain ? 0.2 : dry ? 0.12 : 0.13) + (rain ? 0.04 : 0.025) * sin(t * (rain ? 5 : 2.2) + 0.4);
  }
}

const wrapSpan = (v, c) => (v < c - 55 || v > c + 55 ? c + ((((v - c + 55) % 110) + 110) % 110) - 55 : v);

/**
 * 选中光环、点击波纹、反馈粒子池、四季动态光照与天气/炊烟/微动粒子方法集（挂载至 FarmWorld3D.prototype）
 */
export const weatherAndFxMethods = {
  _initSelectionAndHoverRings() {
    const sel = new THREE.Group();
    const [oM, oMat] = makeRingMesh(0.92, 1.03, 48, 0xd93829, 0.9, 2);
    const [iM, iMat] = makeRingMesh(0.83, 0.92, 48, 0xffd166, 0.35, 1, -0.01);
    this._selRingMat = oMat;
    this._selInnerMat = iMat;
    sel.add(oM, iM);
    sel.visible = false;
    sel.userData.baseR = 5;
    this.selectionRing = sel;

    const [hM, hMat] = makeRingMesh(0.95, 1.03, 40, 0xf4c553, 0.55, 1);
    this._hoverRingMat = hMat;
    this.hoverRing = hM;
    hM.visible = false;

    const vSel = new THREE.Group();
    const [vO, vOMat] = makeRingMesh(0.46, 0.58, 36, 0xd93829, 0.85, 2);
    const [vI, vIMat] = makeRingMesh(0.3, 0.46, 36, 0xffd166, 0.34, 1, -0.008);
    this._villagerSelOuterMat = vOMat;
    this._villagerSelInnerMat = vIMat;
    vSel.add(vO, vI);
    vSel.visible = false;
    this.villagerSelectionRing = vSel;
    this.fxRoot.add(sel, hM, vSel);
  },

  _initTapRipples() {
    this.tapRipples = [];
    this._rippleCursor = 0;
    const geo = new THREE.RingGeometry(0.76, 1, 32);
    geo.rotateX(-Math.PI / 2);
    geo.userData.shared = true;
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffdf7e, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.fxRoot.add(mesh);
      this.tapRipples.push({ mesh, mat, age: 1, maxAge: 0.46, startR: 0.5, endR: 3.4 });
    }
  },

  _initBurstPool() {
    this.burstMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.19, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), BURST_POOL_SIZE);
    this.burstMesh.castShadow = this.burstMesh.receiveShadow = this.burstMesh.frustumCulled = false;
    this._burstSlots = [];
    this._burstCursor = 0;
    this._burstDirty = false;
    const z = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < BURST_POOL_SIZE; i++) {
      this.burstMesh.setMatrixAt(i, z);
      this.burstMesh.setColorAt(i, _WHITE);
      this._burstSlots.push({ active: false, age: 1, maxAge: 0.85, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rot: 0, rotSpeed: 0, baseScale: 1 });
    }
    this.burstMesh.instanceMatrix.needsUpdate = true;
    if (this.burstMesh.instanceColor) this.burstMesh.instanceColor.needsUpdate = true;
    this.fxRoot.add(this.burstMesh);
  },

  _initWeatherPoints() {
    const pos = new Float32Array(WEATHER_COUNT * 3);
    this.weatherMeta = [];
    for (let i = 0; i < WEATHER_COUNT; i++) {
      pos[i * 3] = (rnd() - 0.5) * 110;
      pos[i * 3 + 1] = 0.8 + rnd() * 25;
      pos[i * 3 + 2] = (rnd() - 0.5) * 110;
      this.weatherMeta.push({ phase: rnd() * 6.283, speed: 0.8 + rnd() * 0.45, driftZ: (rnd() - 0.5) * 1.2 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.weatherMat = new THREE.PointsMaterial({ size: 0.55, map: this._particleTex, color: 0xf8bfd0, transparent: true, opacity: 0.78, depthWrite: false, sizeAttenuation: true });
    this.weatherPoints = new THREE.Points(geo, this.weatherMat);
    this.weatherPoints.frustumCulled = this.weatherPoints.visible = false;
    this.outdoorScene.add(this.weatherPoints);
  },

  _initChimneySmoke() {
    this.smokeGroup = new THREE.Group();
    this.smokePuffs = [];
    this._smokeTimer = this._smokeChimneyIdx = this._smokeCursor = 0;
    for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
      const mat = new THREE.SpriteMaterial({ map: this._particleTex, color: 0xf3efe6, transparent: true, opacity: 0, depthWrite: false });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.smokeGroup.add(sprite);
      this.smokePuffs.push({ sprite, mat, active: false, age: 1, maxAge: 3.4, x: 0, y: 0, z: 0, vx: 0.45, vy: 0.85, vz: 0.16, phase: rnd() * 6.283 });
    }
    this.outdoorScene.add(this.smokeGroup);
  },

  spawnTapRipple(wp, isHit = true) {
    if (!wp || !this.tapRipples?.length) return;
    const s = this.tapRipples[this._rippleCursor || 0];
    if (!s) return;
    this._rippleCursor = (this._rippleCursor + 1) % this.tapRipples.length;
    s.mesh.position.set(wp.x, getTerrainHeight(wp.x, wp.z) + 0.26, wp.z);
    s.mat.color.setHex(isHit ? 0xffd76e : 0xf2ece1);
    s.startR = isHit ? 0.65 : 0.35;
    s.endR = isHit ? 3.9 : 2.1;
    s.maxAge = isHit ? 0.48 : 0.38;
    s.age = 0;
    s.mesh.scale.set(s.startR, 1, s.startR);
    s.mat.opacity = 0.72;
    s.mesh.visible = true;
  },

  spawnBurst(tileId, kind = 'work') {
    const p = this.entityPosMap.get(tileId);
    if (!p) return;
    const pal = BURST_PALETTES[kind] || BURST_PALETTES.work;
    const baseY = getTerrainHeight(p.x, p.z) + Math.min(2.4, (p.labelY || 2.5) * 0.55);
    for (let i = 0; i < BURST_EMIT_COUNT; i++) {
      const idx = this._burstCursor;
      this._burstCursor = (idx + 1) % BURST_POOL_SIZE;
      const s = this._burstSlots[idx];
      const ang = (i / BURST_EMIT_COUNT) * 6.283 + (rnd() - 0.5) * 0.5;
      const spd = 1.4 + rnd() * 2.2, co = Math.cos(ang), si = sin(ang);
      s.active = true;
      s.age = 0;
      s.maxAge = 0.72 + rnd() * 0.34;
      s.x = p.x + co * (0.4 + rnd() * 1.1);
      s.y = baseY + rnd() * 0.55;
      s.z = p.z + si * (0.4 + rnd() * 1.1);
      s.vx = co * spd;
      s.vy = 3.2 + rnd() * 2.9;
      s.vz = si * spd;
      s.rot = rnd() * 6.283;
      s.rotSpeed = (rnd() - 0.5) * 8.5;
      s.baseScale = 0.75 + rnd() * 0.65;
      this._tmpColor.setHex(pal[i % pal.length]);
      this.burstMesh.setColorAt(idx, this._tmpColor);
    }
    if (this.burstMesh.instanceColor) this.burstMesh.instanceColor.needsUpdate = true;
    this._burstDirty = true;
  },

  _updateShadowCenter(cx, cz, force = false) {
    if (!this.sunLight || (!force && Math.hypot(cx - this._lastShadowCenter.x, cz - this._lastShadowCenter.z) <= 26)) return;
    const sx = Math.round(cx / 8) * 8, sz = Math.round(cz / 8) * 8;
    this._lastShadowCenter.x = sx;
    this._lastShadowCenter.z = sz;
    this.sunLight.position.set(sx + 56, 78, sz + 42);
    this.sunLight.target.position.set(sx, 0, sz);
    this.sunLight.target.updateMatrixWorld();
    this.renderer.shadowMap.needsUpdate = true;
  },

  _resolveAtmosphereRefs() {
    const ar = this.animRefs, ms = this.mats;
    let mMats = ar?.distantMountainMats || ms?.distantMountainMats || null;
    let sky = ar?.skyDomeMat || ms?.skyDomeMat || null;
    if ((!mMats || !sky) && this.worldRoot?.getObjectByName) {
      const ud = this.worldRoot.getObjectByName('MuseumDioramaPlinth')?.userData;
      if (ud) {
        mMats = mMats || ud.distantMountainMats || null;
        sky = sky || ud.skyDomeMat || null;
      }
    }
    if (ar && typeof ar === 'object') {
      if (mMats && !ar.distantMountainMats) ar.distantMountainMats = mMats;
      if (sky && !ar.skyDomeMat) ar.skyDomeMat = sky;
    }
    _atmoOut.near = Array.isArray(mMats) ? mMats[0] || null : mMats?.near || null;
    _atmoOut.far = Array.isArray(mMats) ? mMats[1] || null : mMats?.far || null;
    _atmoOut.skyDome = sky;
    return _atmoOut;
  },

  _applyWeatherLighting(state) {
    const st = state || {};
    const termIdx = (((st.termIndex || 0) % 24) + 24) % 24;
    const term = getSolarTerm(termIdx);
    const season = term ? term.season : (isWinterTerm(termIdx) ? '冬' : '春');
    const wk = resolveAtmosphereWeatherKey(st, termIdx, season);
    const t = getAtmosphereTarget(season, wk);

    if (this.mats) {
      this.mats.grass?.color?.setHex(t.grassHex);
      this.mats.foliageDeep?.color?.setHex(t.foliageDeepHex);
      this.mats.foliageMid?.color?.setHex(t.foliageMidHex);
      this.mats.foliageWillow?.color?.setHex(t.foliageWillowHex);
    }

    this._currentSeason = season;
    this._currentWeatherKey = wk;
    this._isRainyWeather = wk === 'rain';
    this._isDroughtWeather = wk === 'drought';
    if (this.blossomGroup) this.blossomGroup.visible = season === '春';
    if (this.snowCapGroup) this.snowCapGroup.visible = season === '冬';

    this._lightTarget = t;
    const atmo = this._resolveAtmosphereRefs();
    const init = !this._lightInitialized;
    if (init) {
      this._lightInitialized = true;
      const sc = this.outdoorScene;
      if (sc?.background?.isColor) sc.background.copy(t.bg);
      if (sc?.fog) {
        if (sc.fog.color?.isColor) sc.fog.color.copy(t.fog);
        if (typeof sc.fog.density === 'number') sc.fog.density = t.fogDens;
      }
      if (this.hemiLight) {
        this.hemiLight.color?.copy(t.hemiSky);
        this.hemiLight.groundColor?.copy(t.hemiGround);
        this.hemiLight.intensity = t.hemiInt;
      }
      if (this.sunLight) {
        this.sunLight.color?.copy(t.sunCol);
        this.sunLight.intensity = t.sunInt;
      }
      this.mats?.distantHill?.color?.copy(t.mountainFar);
    }
    this._boundSkyDomeMat = syncAtmoMat(atmo.skyDome, this._boundSkyDomeMat, t.skyDome, null, init);
    this._boundNearMountainMat = syncAtmoMat(atmo.near, this._boundNearMountainMat, t.mountainNear, t.nearOpacity, init);
    this._boundFarMountainMat = syncAtmoMat(atmo.far, this._boundFarMountainMat, t.mountainFar, t.farOpacity, init);
    this._setWeatherMode(wk === 'rain' ? 'rain' : wk === 'drought' ? 'dust' : wk === 'snow' ? 'snow' : season === '春' ? 'petals' : 'none');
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
    const s = WEATHER_STYLES[mode] || WEATHER_STYLES.petals;
    this.weatherMat.map = s[0] ? this._rainStreakTex : this._particleTex;
    this.weatherMat.color.setHex(s[1]);
    this.weatherMat.size = s[2];
    this.weatherMat.opacity = s[3];
    this.weatherMat.needsUpdate = true;
  },

  _updateLightingLerp(dt) {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    const t = this._lightTarget;
    if (!t || safeDt <= 0) return;
    const lk = 1 - Math.exp(-3.2 * safeDt), sc = this.outdoorScene;
    if (sc?.background?.isColor) sc.background.lerp(t.bg, lk);
    if (sc?.fog) {
      if (sc.fog.color?.isColor) sc.fog.color.lerp(t.fog, lk);
      if (typeof sc.fog.density === 'number') sc.fog.density += (t.fogDens - sc.fog.density) * lk;
    }
    if (this.hemiLight) {
      this.hemiLight.color?.lerp(t.hemiSky, lk);
      this.hemiLight.groundColor?.lerp(t.hemiGround, lk);
      this.hemiLight.intensity += (t.hemiInt - this.hemiLight.intensity) * lk;
    }
    if (this.sunLight) {
      this.sunLight.color?.lerp(t.sunCol, lk);
      this.sunLight.intensity += (t.sunInt - this.sunLight.intensity) * lk;
    }
    const atmo = this._resolveAtmosphereRefs();
    atmo.skyDome?.color?.lerp(t.skyDome, lk);
    if (atmo.near?.color) {
      atmo.near.color.lerp(t.mountainNear, lk);
      if (typeof atmo.near.opacity === 'number') atmo.near.opacity += (t.nearOpacity - atmo.near.opacity) * lk;
    }
    if (atmo.far?.color) {
      atmo.far.color.lerp(t.mountainFar, lk);
      if (typeof atmo.far.opacity === 'number') atmo.far.opacity += (t.farOpacity - atmo.far.opacity) * lk;
    }
    this.mats?.distantHill?.color?.lerp(t.mountainFar, lk);
  },

  _getWarmGlowBoost() {
    let boost = 1;
    const st = this._lastState;
    if (this._isRainyWeather || this.weatherMode === 'rain' || st?.weather === '喜雨') boost += 0.24;
    let season = this._currentSeason;
    if (!season && typeof st?.termIndex === 'number') {
      const term = getSolarTerm(st.termIndex);
      season = term ? term.season : (isWinterTerm(st.termIndex) ? '冬' : '春');
    }
    if (season === '冬' || this.weatherMode === 'snow') boost += 0.18;
    else if (season === '秋') boost += 0.1;
    const si = this.sunLight && Number.isFinite(this.sunLight.intensity) ? this.sunLight.intensity : null;
    if (si !== null && si < 1.85) boost += Math.min(1, (1.85 - si) / 0.85) * 0.16;
    return boost;
  },

  _updateGlowMeshes(timeSec) {
    const list = this.animRefs?.glowMeshes;
    if (!Array.isArray(list) || !list.length) return;
    const t = Number.isFinite(timeSec) ? timeSec : 0, boost = this._getWarmGlowBoost();
    for (let i = 0; i < list.length; i++) {
      const m = list[i], cfg = m?.material && m.userData?.pulseGlow;
      if (!cfg) continue;
      const val = Math.max(0.05, ((Number.isFinite(cfg.base) ? cfg.base : 0.8) + sin(t * (Number.isFinite(cfg.speed) ? cfg.speed : 2.5) + (Number.isFinite(cfg.phase) ? cfg.phase : i * 1.1)) * (Number.isFinite(cfg.amp) ? cfg.amp : 0.25)) * boost);
      const mat = m.material;
      if (Array.isArray(mat)) {
        for (let k = 0; k < mat.length; k++) if (typeof mat[k]?.emissiveIntensity === 'number') mat[k].emissiveIntensity = val;
      } else if (typeof mat.emissiveIntensity === 'number') {
        mat.emissiveIntensity = val;
      }
    }
  },

  _getWaterWeatherIdx() {
    const st = this._lastState;
    if (this._isRainyWeather || this.weatherMode === 'rain' || st?.weather === '喜雨') return 1;
    if (this._isDroughtWeather || this.weatherMode === 'dust' || st?.droughtActive) return 2;
    return 0;
  },

  _updateCanalWaterShimmer(timeSec) {
    if (!this.lastCanalState || !this.mats?.water) return;
    shimmerWater(this.mats.water, Number.isFinite(timeSec) ? timeSec : 0, this._getWaterWeatherIdx(), false);
  },

  _updatePaddyWaterShimmer(timeSec) {
    const t = Number.isFinite(timeSec) ? timeSec : 0, wx = this._getWaterWeatherIdx();
    const list = this.animRefs?.paddyWaterMats;
    if (Array.isArray(list) && list.length) {
      for (let i = 0; i < list.length; i++) if (list[i]) shimmerWater(list[i], t, wx, true);
    } else if (this.mats?.paddyWater) {
      shimmerWater(this.mats.paddyWater, t, wx, true);
    }
  },

  _updateRipeCropsMicroFx(timeSec) {
    const list = this.animRefs?.ripeCrops;
    if (!Array.isArray(list) || !list.length) return;
    const t = Number.isFinite(timeSec) ? timeSec : 0;
    const glow = 0.12 + 0.11 * (0.5 + 0.5 * sin(t * 2.1));
    let sharedDone = false;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (!m) continue;
      const c = m.userData?.ripeSway;
      if (m.rotation) m.rotation.z = sin(t * (Number.isFinite(c?.speed) ? c.speed : 1.85) + (Number.isFinite(c?.phase) ? c.phase : i * 0.7)) * (Number.isFinite(c?.amp) ? c.amp : 0.032);
      const mat = m.material;
      if (typeof mat?.emissiveIntensity === 'number') {
        if (mat === this.mats?.cropRipe) {
          if (sharedDone) continue;
          sharedDone = true;
        }
        if (mat.emissive?.getHex?.() === 0) mat.emissive.setHex(0xc88a1e);
        mat.emissiveIntensity = glow;
      }
    }
  },

  _updateSpinParts(timeSec) {
    const ar = this.animRefs;
    if (!ar) return;
    if (!ar._spinScanned && this.nodesRoot?.traverse) {
      ar._spinScanned = true;
      this.nodesRoot.traverse((o) => {
        if (o?.userData?.spinPart) {
          const arr = ar.spinParts || (ar.spinParts = []);
          if (!arr.includes(o)) arr.push(o);
        }
      });
    }
    const list = ar.spinParts;
    if (!Array.isArray(list) || !list.length) return;
    const t = Number.isFinite(timeSec) ? timeSec : 0;
    for (let i = 0; i < list.length; i++) {
      const o = list[i], c = o?.rotation && o.userData?.spinPart;
      if (!c) continue;
      o.rotation[c.axis === 'x' || c.axis === 'z' ? c.axis : 'y'] = t * (Number.isFinite(c.speed) ? c.speed : 0.9) + (Number.isFinite(c.phase) ? c.phase : i * 0.9);
    }
  },

  _updateAmbientMicroFx(timeSec) {
    this._updateGlowMeshes(timeSec);
    this._updateCanalWaterShimmer(timeSec);
    this._updatePaddyWaterShimmer(timeSec);
    this._updateRipeCropsMicroFx(timeSec);
    this._updateSpinParts(timeSec);
  },

  _updateWeatherPoints(timeSec, dt) {
    this._updateAmbientMicroFx(timeSec);
    if (!this.weatherPoints?.visible) return;
    const posAttr = this.weatherPoints.geometry.attributes.position, arr = posAttr.array;
    const mode = this.weatherMode, cx = this.outdoorCam.tx, cz = this.outdoorCam.tz, baseY = Math.max(0, this.outdoorCam.ty);
    for (let i = 0; i < WEATHER_COUNT; i++) {
      const m = this.weatherMeta[i], i3 = i * 3;
      let x = arr[i3], y = arr[i3 + 1], z = arr[i3 + 2];
      if (mode === 'rain') {
        x -= 3.6 * m.speed * dt; y -= 17.5 * m.speed * dt; z -= 1.1 * m.speed * dt;
      } else if (mode === 'dust') {
        x += (2.8 + sin(timeSec * 0.9 + m.phase) * 1.1) * m.speed * dt;
        y += sin(timeSec * 1.4 + m.phase) * 0.35 * dt - 0.15 * dt;
        z += (0.8 + m.driftZ * 0.5) * dt;
      } else if (mode === 'snow') {
        x += (sin(timeSec * 1.1 + m.phase) * 0.9 + 0.35) * dt;
        y -= 2.1 * m.speed * dt;
        z += Math.cos(timeSec * 0.9 + m.phase) * 0.65 * dt;
      } else {
        x += (sin(timeSec * 1.3 + m.phase) * 1.25 + 0.65) * dt;
        y -= 1.3 * m.speed * dt;
        z += Math.cos(timeSec + m.phase) * 0.85 * dt;
      }
      if (y < baseY + 0.3) {
        y = baseY + (mode === 'dust' ? 1.5 + rnd() * 11 : 21 + rnd() * 6);
        x = cx + (rnd() - 0.5) * 110;
        z = cz + (rnd() - 0.5) * 110;
      } else if (y > baseY + 28) {
        y = baseY + 1 + rnd() * 4;
      }
      arr[i3] = wrapSpan(x, cx);
      arr[i3 + 1] = y;
      arr[i3 + 2] = wrapSpan(z, cz);
    }
    posAttr.needsUpdate = true;
  },

  _updateChimneySmoke(timeSec, dt) {
    if (!this.smokePuffs?.length) return;
    const chs = this.animRefs?.chimneys, n = this.smokePuffs.length;
    if (chs?.length) {
      this._smokeTimer = (this._smokeTimer || 0) + dt;
      if (this._smokeTimer >= Math.max(0.24, 0.42 / Math.min(3, chs.length))) {
        this._smokeTimer = 0;
        const idx = (this._smokeChimneyIdx || 0) % chs.length, ch = chs[idx];
        this._smokeChimneyIdx = (idx + 1) % chs.length;
        let cx = 0, cy = 0, cz = 0;
        if (ch?.getWorldPosition) {
          const tp = this._tmpVec || _smokePos;
          ch.getWorldPosition(tp);
          cx = tp.x; cy = tp.y; cz = tp.z;
        } else if (ch) {
          cx = ch.x || 0; cy = ch.y || 0; cz = ch.z || 0;
        }
        const c = (this._smokeCursor || 0) % n, p = this.smokePuffs[c];
        this._smokeCursor = (c + 1) % n;
        p.active = p.sprite.visible = true;
        p.age = 0;
        p.maxAge = 3 + rnd() * 1.1;
        p.x = cx + (rnd() - 0.5) * 0.14;
        p.y = cy;
        p.z = cz + (rnd() - 0.5) * 0.14;
        p.vx = 0.42 + rnd() * 0.25;
        p.vy = 0.78 + rnd() * 0.28;
        p.vz = 0.14 + (rnd() - 0.5) * 0.18;
      }
    }
    for (let i = 0; i < n; i++) {
      const p = this.smokePuffs[i];
      if (!p.active) continue;
      p.age += dt;
      const t = p.age / p.maxAge;
      if (t >= 1) { p.active = p.sprite.visible = false; continue; }
      p.x += (p.vx + sin(timeSec * 1.4 + p.phase) * 0.16) * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.sprite.position.set(p.x, p.y, p.z);
      const sc = 0.48 + t * 1.45;
      p.sprite.scale.set(sc, sc, 1);
      p.mat.opacity = Math.min(1, t / 0.18) * (1 - t) * 0.34;
    }
  },

  _updateTapRipples(dt) {
    if (!this.tapRipples?.length) return;
    for (let i = 0; i < this.tapRipples.length; i++) {
      const r = this.tapRipples[i];
      if (!r.mesh.visible) continue;
      r.age += dt;
      const t = r.age / r.maxAge;
      if (t >= 1) { r.mesh.visible = false; continue; }
      const rad = r.startR + (r.endR - r.startR) * (1 - (1 - t) * (1 - t));
      r.mesh.scale.set(rad, 1, rad);
      r.mat.opacity = (1 - t) * 0.72;
    }
  },

  _updateBurstPool(dt) {
    if (!this._burstDirty || !this._burstSlots?.length || !this.burstMesh) return;
    let any = false;
    const d = this._tmpDummy;
    for (let i = 0; i < BURST_POOL_SIZE; i++) {
      const s = this._burstSlots[i];
      if (!s.active) continue;
      s.age += dt;
      const t = s.age / s.maxAge;
      if (t >= 1) {
        s.active = false;
        d.scale.set(0, 0, 0);
        d.updateMatrix();
        this.burstMesh.setMatrixAt(i, d.matrix);
        continue;
      }
      any = true;
      s.vy -= 8.8 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.rot += s.rotSpeed * dt;
      const sc = Math.max(0.001, s.baseScale * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85));
      d.position.set(s.x, s.y, s.z);
      d.rotation.set(s.rot, s.rot * 0.7, 0);
      d.scale.set(sc, sc, sc);
      d.updateMatrix();
      this.burstMesh.setMatrixAt(i, d.matrix);
    }
    this.burstMesh.instanceMatrix.needsUpdate = true;
    this._burstDirty = any;
  }
};
