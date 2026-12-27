import { defineConfig } from 'vite';

// ============================================================================
// 生产包体积与 Gzip 深度优化插件（100% 行为与视觉等价无损）
// 1) Three.js AST 级无损瘦身：
//    - 剥离本项目永不使用的 WebXR / PMREM 环境贴图 / MorphTargets / Clipping / UBO 子系统；
//    - 保留纯色 Scene.background 渲染路径，剪除立方体/模糊背景依赖链；
//    - 移除 three.core.js 中仅用于编辑器序列化的 toJSON 与未引用动画类顶层 prototype 副作用，释放 Rolldown 自动 Tree-Shaking；
//    - 剔除禁用的物理材质（transmission/clearcoat/iridescence/sheen/anisotropy 等）与未使用材质着色器片段，并对活跃 GLSL 做注释与空白压缩。
// 2) UI 模板字面量 AST 级空白压缩：
//    - 折叠 src/ui/*.js 中 HTML/SVG 模板字符串的标签间缩进换行（跳过 <pre>/<textarea>）。
// ============================================================================

const UNUSED_THREE_SHADER_CHUNKS = new Set([
  'alphahash_fragment',
  'alphahash_pars_fragment',
  'alphamap_fragment',
  'alphamap_pars_fragment',
  'aomap_fragment',
  'aomap_pars_fragment',
  'batching_pars_vertex',
  'batching_vertex',
  'clearcoat_normal_fragment_begin',
  'clearcoat_normal_fragment_maps',
  'clearcoat_pars_fragment',
  'clipping_planes_fragment',
  'clipping_planes_pars_fragment',
  'clipping_planes_pars_vertex',
  'clipping_planes_vertex',
  'cube_uv_reflection_fragment',
  'displacementmap_pars_vertex',
  'displacementmap_vertex',
  'dithering_fragment',
  'dithering_pars_fragment',
  'emissivemap_fragment',
  'emissivemap_pars_fragment',
  'envmap_common_pars_fragment',
  'envmap_fragment',
  'envmap_pars_fragment',
  'envmap_pars_vertex',
  'envmap_physical_pars_fragment',
  'envmap_vertex',
  'gradientmap_pars_fragment',
  'iridescence_fragment',
  'iridescence_pars_fragment',
  'lightmap_fragment',
  'lightmap_pars_fragment',
  'lightprobes_pars_fragment',
  'lights_phong_fragment',
  'lights_phong_pars_fragment',
  'lights_toon_fragment',
  'lights_toon_pars_fragment',
  'logdepthbuf_fragment',
  'logdepthbuf_pars_fragment',
  'logdepthbuf_pars_vertex',
  'logdepthbuf_vertex',
  'metalnessmap_pars_fragment',
  'morphcolor_vertex',
  'morphinstance_vertex',
  'morphnormal_vertex',
  'morphtarget_pars_vertex',
  'morphtarget_vertex',
  'normalmap_pars_fragment',
  'roughnessmap_pars_fragment',
  'specularmap_pars_fragment',
  'transmission_fragment',
  'transmission_pars_fragment',
  'background_vert',
  'background_frag',
  'backgroundCube_vert',
  'backgroundCube_frag',
  'cube_vert',
  'cube_frag',
  'distance_vert',
  'distance_frag',
  'equirect_vert',
  'equirect_frag',
  'linedashed_vert',
  'linedashed_frag',
  'meshmatcap_vert',
  'meshmatcap_frag',
  'meshnormal_vert',
  'meshnormal_frag',
  'meshphong_vert',
  'meshphong_frag',
  'meshtoon_vert',
  'meshtoon_frag',
  'shadow_vert',
  'shadow_frag',
  'vsm_vert',
  'vsm_frag'
]);

const DISABLED_GLSL_MACROS = new Set([
  'PHYSICAL',
  'IOR',
  'USE_SPECULAR',
  'USE_CLEARCOAT',
  'USE_CLEARCOATMAP',
  'USE_CLEARCOAT_ROUGHNESSMAP',
  'USE_CLEARCOAT_NORMALMAP',
  'USE_IRIDESCENCE',
  'USE_IRIDESCENCEMAP',
  'USE_IRIDESCENCE_THICKNESSMAP',
  'USE_SHEEN',
  'USE_SHEEN_COLORMAP',
  'USE_SHEEN_ROUGHNESSMAP',
  'USE_ANISOTROPY',
  'USE_ANISOTROPYMAP',
  'USE_TRANSMISSION',
  'USE_TRANSMISSIONMAP',
  'USE_THICKNESSMAP',
  'USE_DISPERSION',
  'USE_RETROREFLECTION',
  'USE_MORPHTARGETS',
  'USE_MORPHNORMALS',
  'USE_MORPHTANGENTS',
  'USE_MORPHCOLORS',
  'USE_INSTANCING_MORPH',
  'USE_BATCHING',
  'USE_BATCHING_COLOR',
  'USE_ENVMAP',
  'USE_LIGHTMAP',
  'USE_AOMAP',
  'USE_ALPHAMAP',
  'USE_EMISSIVEMAP',
  'USE_DISPLACEMENTMAP',
  'USE_NORMALMAP',
  'USE_NORMALMAP_OBJECTSPACE',
  'USE_NORMALMAP_TANGENTSPACE',
  'USE_ROUGHNESSMAP',
  'USE_METALNESSMAP',
  'USE_TANGENT',
  'USE_GRADIENTMAP',
  'USE_ALPHAHASH',
  'USE_LOGDEPTHBUF',
  'USE_SPECULARMAP',
  'USE_SPECULAR_COLORMAP',
  'USE_SPECULAR_INTENSITYMAP',
  'USE_DIFFUSE_ROUGHNESS',
  'USE_DIFFUSE_ROUGHNESSMAP',
  'USE_LIGHTPROBES',
  'USE_UV1',
  'USE_UV2',
  'USE_UV3',
  'FLAT_SHADED',
  'SHADOWMAP_TYPE_VSM',
  'USE_REVERSED_DEPTH_BUFFER',
  'DITHERING'
]);

const ZERO_COUNT_GLSL_MACROS = new Set([
  'NUM_SPOT_LIGHTS',
  'NUM_SPOT_LIGHT_COORDS',
  'NUM_SPOT_LIGHT_MAPS',
  'NUM_SPOT_LIGHT_SHADOWS',
  'NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS',
  'NUM_RECT_AREA_LIGHTS',
  'NUM_SUN_LIGHTS',
  'NUM_SUN_LIGHT_SHADOWS',
  'NUM_POINT_LIGHT_SHADOWS',
  'NUM_LIGHT_PROBE_GRIDS'
]);

const UNUSED_GLSL_FUNCTIONS = new Set([
  'LTC_Uv',
  'LTC_ClippedSphereFormFactor',
  'LTC_EdgeVectorFormFactor',
  'LTC_Evaluate',
  'IBLSheenBRDF',
  'EnvironmentBRDF',
  'computeSpecularOcclusion',
  'computeMultiBounceOcclusion',
  'ReinhardToneMapping',
  'CineonToneMapping',
  'agxDefaultContrastApprox',
  'AgXToneMapping',
  'NeutralToneMapping',
  'CustomToneMapping'
]);

const UNUSED_MATERIAL_REFRESHERS = new Set([
  'refreshUniformsDash',
  'refreshUniformsPhong',
  'refreshUniformsToon',
  'refreshUniformsPhysical',
  'refreshUniformsMatcap',
  'refreshUniformsDistance'
]);

const UNUSED_WEBGL_TEXTURES_FNS = {
  uploadCubeTexture: 'function uploadCubeTexture() {}',
  updateMultisampleRenderTarget: 'function updateMultisampleRenderTarget() {}',
  setTextureCube: 'function setTextureCube() {}',
  setTexture3D: 'function setTexture3D() {}',
  setTexture2DArray: 'function setTexture2DArray() {}',
  updateVideoTexture: 'function updateVideoTexture() {}',
  resizeImage: 'function resizeImage(image) { return image; }'
};

const UNUSED_WEBGL_RENDERER_THIS_METHODS = {
  copyTextureToTexture: 'function() {}',
  copyFramebufferToTexture: 'function() {}',
  readRenderTargetPixels: 'function() {}',
  readRenderTargetPixelsAsync: 'function() { return Promise.resolve(); }',
  compile: 'function() {}',
  compileAsync: 'function(s) { return Promise.resolve(s); }',
  setEffects: 'function() {}',
  setRenderTargetTextures: 'function() {}',
  setRenderTargetFramebuffer: 'function() {}',
  initTexture: 'function() {}',
  setDrawingBufferSize: 'function() {}'
};

const UNUSED_WEBGL_RENDERER_INNER_FNS = {
  renderTransmissionPass: 'function renderTransmissionPass() {}'
};

const UNUSED_EMPTY_TEXTURES = new Set([
  'empty3dTexture',
  'emptyArrayTexture',
  'emptyCubeTexture'
]);

const UNUSED_PATH_METHODS = new Set([
  'bezierCurveTo',
  'splineThru',
  'absarc',
  'arc',
  'absellipse',
  'ellipse'
]);

const UNUSED_CORE_CLASS_METHODS = {
  BufferGeometry: new Set(['computeTangents', 'toNonIndexed', 'mergeGroups']),
  InstancedMesh: new Set(['setMorphAt', 'getMorphAt']),
  Vector4: new Set(['setAxisAngleFromRotationMatrix']),
  Texture: new Set(['transformUv']),
  Triangle: new Set(['closestPointToPoint', 'intersectsBox']),
  Box3: new Set(['intersectsTriangle'])
};

const UNUSED_THREE_TYPE_FLAGS = new Set([
  'isCompressedTexture',
  'isCompressedArrayTexture',
  'isCompressedCubeTexture',
  'isVideoTexture',
  'isVideoFrameTexture',
  'isHTMLTexture',
  'isExternalTexture',
  'isData3DTexture',
  'isDataArrayTexture',
  'isCubeTexture',
  'isFramebufferTexture',
  'isWebGLCubeRenderTarget',
  'isWebGL3DRenderTarget',
  'isWebGLArrayRenderTarget',
  'isSpotLight',
  'isRectAreaLight',
  'isLightProbe',
  'isAmbientLight',
  'isMeshPhongMaterial',
  'isMeshToonMaterial',
  'isMeshMatcapMaterial',
  'isMeshNormalMaterial',
  'isMeshPhysicalMaterial',
  'isLineDashedMaterial',
  'isLineBasicMaterial',
  'isLine',
  'isLineSegments',
  'isLineLoop',
  'isBatchedMesh',
  'isLOD',
  'isInstancedBufferGeometry',
  'isGLBufferAttribute',
  'isArrayCamera',
  'isStereoCamera'
]);

const UNUSED_UNIFORMS_LIB_KEYS = new Set([
  'specularmap',
  'envmap',
  'aomap',
  'lightmap',
  'normalmap',
  'displacementmap',
  'emissivemap',
  'metalnessmap',
  'roughnessmap',
  'gradientmap'
]);

const DISABLED_PROGRAM_BOOL_PARAMS = new Set([
  'alphaHash',
  'alphaMap',
  'alphaMapUv',
  'anisotropy',
  'anisotropyMap',
  'anisotropyMapUv',
  'aoMap',
  'aoMapUv',
  'batching',
  'batchingColor',
  'clearcoat',
  'clearcoatMap',
  'clearcoatMapUv',
  'clearcoatNormalMap',
  'clearcoatNormalMapUv',
  'clearcoatRoughnessMap',
  'clearcoatRoughnessMapUv',
  'decodeVideoTexture',
  'decodeVideoTextureEmissive',
  'diffuseRoughness',
  'diffuseRoughnessMap',
  'diffuseRoughnessMapUv',
  'dispersion',
  'displacementMap',
  'displacementMapUv',
  'dithering',
  'emissiveMap',
  'emissiveMapUv',
  'envMap',
  'envMapPMREM',
  'flatShading',
  'gradientMap',
  'instancingMorph',
  'iridescence',
  'iridescenceMap',
  'iridescenceMapUv',
  'iridescenceThicknessMap',
  'iridescenceThicknessMapUv',
  'lightMap',
  'lightMapUv',
  'logarithmicDepthBuffer',
  'matcap',
  'metalnessMap',
  'metalnessMapUv',
  'morphColors',
  'morphNormals',
  'morphTargets',
  'normalMap',
  'normalMapObjectSpace',
  'normalMapTangentSpace',
  'normalMapUv',
  'packedNormalMap',
  'retroreflection',
  'reversedDepthBuffer',
  'roughnessMap',
  'roughnessMapUv',
  'sheen',
  'sheenColorMap',
  'sheenColorMapUv',
  'sheenRoughnessMap',
  'sheenRoughnessMapUv',
  'specularColorMap',
  'specularColorMapUv',
  'specularIntensityMap',
  'specularIntensityMapUv',
  'specularMap',
  'specularMapUv',
  'thicknessMap',
  'thicknessMapUv',
  'transmission',
  'transmissionMap',
  'transmissionMapUv',
  'vertexTangents',
  'vertexUv1s',
  'vertexUv2s',
  'vertexUv3s'
]);

const ZERO_PROGRAM_NUM_PARAMS = new Set([
  'numClipIntersection',
  'numClippingPlanes',
  'numLightProbeGrids',
  'numPointLightShadows',
  'numRectAreaLights',
  'numSpotLightMaps',
  'numSpotLightShadows',
  'numSpotLightShadowsWithMaps',
  'numSpotLights',
  'numSunLightShadows',
  'numSunLights',
  'morphTargetsCount'
]);

const UNUSED_CORE_PROTO_CLASSES = new Set([
  'KeyframeTrack',
  'BooleanKeyframeTrack',
  'ColorKeyframeTrack',
  'NumberKeyframeTrack',
  'QuaternionKeyframeTrack',
  'StringKeyframeTrack',
  'VectorKeyframeTrack',
  'PropertyBinding'
]);

const THREE_CORE_STUBS = {
  BatchedMesh: 'class BatchedMesh extends Mesh { constructor() { super(); this.isBatchedMesh = true; } }',
  PropertyBinding: 'class PropertyBinding { constructor() {} }',
  AnimationObjectGroup: 'class AnimationObjectGroup { constructor() { this.isAnimationObjectGroup = true; } }',
  MeshDistanceMaterial: 'class MeshDistanceMaterial extends Material { constructor() { super(); this.isMeshDistanceMaterial = true; this.type = "MeshDistanceMaterial"; } }',
  CubeTexture: 'class CubeTexture extends Texture { constructor() { super(); this.isCubeTexture = true; } }',
  CubeDepthTexture: 'class CubeDepthTexture extends Texture { constructor() { super(); this.isCubeDepthTexture = true; this.isCubeTexture = true; } }',
  ArrayCamera: 'class ArrayCamera extends PerspectiveCamera { constructor(cameras = []) { super(); this.isArrayCamera = true; this.cameras = cameras; } }'
};

const THREE_MODULE_STUBS = {
  WebXRManager: `class WebXRManager extends EventDispatcher {
    constructor() { super(); this.cameraAutoUpdate = true; this.enabled = false; this.isPresenting = false; }
    getCamera() { return null; }
    getController() { return null; }
    getControllerGrip() { return null; }
    getHand() { return null; }
    getFoveation() {}
    setFoveation() {}
    getFrame() { return null; }
    getReferenceSpace() { return null; }
    setReferenceSpace() {}
    setReferenceSpaceType() {}
    getSession() { return null; }
    setSession() { return Promise.resolve(); }
    setFramebufferScaleFactor() {}
    setAnimationLoop() {}
    updateCamera() {}
    getEnvironmentBlendMode() {}
    getDepthTexture() { return null; }
    hasDepthSensing() { return false; }
    getDepthSensingMesh() { return null; }
    dispose() {}
  }`,
  WebGLOutput: `function WebGLOutput() {
    return {
      begin() { return false; },
      end() {},
      setSize() {},
      setEffects() {},
      hasRenderPass() { return false; },
      isCompositing() { return false; },
      dispose() {}
    };
  }`,
  WebGLCubeRenderTarget: `class WebGLCubeRenderTarget extends WebGLRenderTarget {
    constructor(size = 1, options = {}) { super(size, size, options); this.isWebGLCubeRenderTarget = true; }
    fromEquirectangularTexture() { return this; }
    clear() {}
  }`,
  WebGLEnvironments: `function WebGLEnvironments() { return { get(t) { return t || null; }, dispose() {} }; }`,
  WebGLMorphtargets: `function WebGLMorphtargets() { return { update() {} }; }`,
  WebGLUniformsGroups: `function WebGLUniformsGroups() { return { bind() {}, update() {}, dispose() {} }; }`,
  WebGLClipping: `function WebGLClipping() {
    this.uniform = { value: null, needsUpdate: false };
    this.numPlanes = 0;
    this.numIntersection = 0;
    this.init = () => false;
    this.beginShadows = () => {};
    this.endShadows = () => {};
    this.setGlobalState = () => {};
    this.setState = () => {};
  }`,
  WebGLBackground: `function WebGLBackground(renderer, environments, state, objects, alpha, premultipliedAlpha) {
    const clearColor = new Color(0x000000);
    let clearAlpha = alpha === true ? 0 : 1;
    function setClear(color, a) {
      color.getRGB(_rgb, getUnlitUniformColorSpace(renderer));
      state.buffers.color.setClear(_rgb.r, _rgb.g, _rgb.b, a, premultipliedAlpha);
    }
    return {
      getClearColor: () => clearColor,
      setClearColor(color, a = 1) { clearColor.set(color); clearAlpha = a; setClear(clearColor, clearAlpha); },
      getClearAlpha: () => clearAlpha,
      setClearAlpha(a) { clearAlpha = a; setClear(clearColor, clearAlpha); },
      render(scene) {
        let forceClear = false;
        const bg = scene.isScene === true ? scene.background : null;
        if (bg === null) setClear(clearColor, clearAlpha);
        else if (bg && bg.isColor) { setClear(bg, 1); forceClear = true; }
        if (renderer.autoClear || forceClear) {
          state.buffers.depth.setTest(true);
          state.buffers.depth.setMask(true);
          state.buffers.color.setMask(true);
          renderer.clear(renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil);
        }
      },
      addToRenderList() {},
      dispose() {}
    };
  }`,
  WebGLUtils: `function WebGLUtils(gl) {
    function convert(p) {
      if (p === UnsignedByteType) return gl.UNSIGNED_BYTE;
      if (p === UnsignedShort4444Type) return gl.UNSIGNED_SHORT_4_4_4_4;
      if (p === UnsignedShort5551Type) return gl.UNSIGNED_SHORT_5_5_5_1;
      if (p === UnsignedInt5999Type) return gl.UNSIGNED_INT_5_9_9_9_REV;
      if (p === UnsignedInt101111Type) return gl.UNSIGNED_INT_10F_11F_11F_REV;
      if (p === ByteType) return gl.BYTE;
      if (p === ShortType) return gl.SHORT;
      if (p === UnsignedShortType) return gl.UNSIGNED_SHORT;
      if (p === IntType) return gl.INT;
      if (p === UnsignedIntType) return gl.UNSIGNED_INT;
      if (p === FloatType) return gl.FLOAT;
      if (p === HalfFloatType) return gl.HALF_FLOAT;
      if (p === AlphaFormat) return gl.ALPHA;
      if (p === RGBFormat) return gl.RGB;
      if (p === RGBAFormat) return gl.RGBA;
      if (p === DepthFormat) return gl.DEPTH_COMPONENT;
      if (p === DepthStencilFormat) return gl.DEPTH_STENCIL;
      if (p === RedFormat) return gl.RED;
      if (p === RedIntegerFormat) return gl.RED_INTEGER;
      if (p === RGFormat) return gl.RG;
      if (p === RGIntegerFormat) return gl.RG_INTEGER;
      if (p === RGBAIntegerFormat) return gl.RGBA_INTEGER;
      if (p === UnsignedInt248Type) return gl.UNSIGNED_INT_24_8;
      return gl[p] !== undefined ? gl[p] : null;
    }
    return { convert };
  }`
};

function applySourceEdits(code, edits) {
  if (!edits.length) return code;
  edits.sort((a, b) => b.start - a.start);
  let out = code;
  for (const e of edits) {
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  }
  return out;
}

function evalGlslExpr(rawExpr) {
  const s = rawExpr.trim();
  if (!s) return null;

  // Strip balanced outer parentheses
  if (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0;
    let wrapsAll = true;
    for (let i = 0; i < s.length - 1; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')') {
        depth--;
        if (depth === 0) {
          wrapsAll = false;
          break;
        }
      }
    }
    if (wrapsAll) return evalGlslExpr(s.slice(1, -1));
  }

  // Split top-level || then &&
  for (const op of ['||', '&&']) {
    let depth = 0;
    const parts = [];
    let last = 0;
    for (let i = 0; i < s.length - 1; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')') depth--;
      else if (depth === 0 && s.slice(i, i + 2) === op) {
        parts.push(s.slice(last, i));
        last = i + 2;
        i++;
      }
    }
    if (parts.length > 0) {
      parts.push(s.slice(last));
      const vals = parts.map(evalGlslExpr);
      if (op === '&&') {
        if (vals.includes(false)) return false;
        if (vals.every((v) => v === true)) return true;
        return null;
      }
      if (vals.includes(true)) return true;
      if (vals.every((v) => v === false)) return false;
      return null;
    }
  }

  if (s.startsWith('!')) {
    const inner = evalGlslExpr(s.slice(1));
    return inner === null ? null : !inner;
  }

  const mDef = s.match(/^defined\s*\(\s*(\w+)\s*\)$/) || s.match(/^defined\s+(\w+)$/);
  if (mDef) return DISABLED_GLSL_MACROS.has(mDef[1]) ? false : null;

  const mGt = s.match(/^(\w+)\s*>\s*0$/);
  if (mGt) return ZERO_COUNT_GLSL_MACROS.has(mGt[1]) ? false : null;

  const mLt = s.match(/^UNROLLED_LOOP_INDEX\s*<\s*(\w+)$/);
  if (mLt) return ZERO_COUNT_GLSL_MACROS.has(mLt[1]) ? false : null;

  return null;
}

function evalGlslDirective(trimmedLine) {
  const mIfdef = trimmedLine.match(/^#ifdef\s+(\w+)\s*$/);
  if (mIfdef) return DISABLED_GLSL_MACROS.has(mIfdef[1]) ? false : null;
  const mIfndef = trimmedLine.match(/^#ifndef\s+(\w+)\s*$/);
  if (mIfndef) return DISABLED_GLSL_MACROS.has(mIfndef[1]) ? true : null;
  const mIf = trimmedLine.match(/^#(?:if|elif)\s+(.+)$/);
  if (mIf) return evalGlslExpr(mIf[1]);
  return null;
}

function stripUnusedGlslBranches(src) {
  const lines = src.split('\n');
  const out = [];
  const stack = [];

  const isEmitting = () => stack.every((f) => f.curEmit);

  for (const line of lines) {
    const t = line.trim();
    if (/^#if(?:def|ndef)?\b/.test(t)) {
      const parentActive = isEmitting();
      if (!parentActive) {
        stack.push({ parentActive: false, branchTaken: false, hasEmittedIf: false, curEmit: false });
        continue;
      }
      const val = evalGlslDirective(t);
      if (val === false) {
        stack.push({ parentActive: true, branchTaken: false, hasEmittedIf: false, curEmit: false });
      } else if (val === true) {
        stack.push({ parentActive: true, branchTaken: true, hasEmittedIf: false, curEmit: true });
      } else {
        stack.push({ parentActive: true, branchTaken: false, hasEmittedIf: true, curEmit: true });
        out.push(line);
      }
      continue;
    }
    if (/^#elif\b/.test(t)) {
      const top = stack[stack.length - 1];
      if (!top || !top.parentActive) continue;
      if (top.branchTaken) {
        top.curEmit = false;
        continue;
      }
      const val = evalGlslDirective(t);
      if (val === false) {
        top.curEmit = false;
      } else if (val === true) {
        top.branchTaken = true;
        top.curEmit = true;
        if (top.hasEmittedIf) out.push('#else');
      } else {
        top.curEmit = true;
        if (top.hasEmittedIf) {
          out.push(line);
        } else {
          top.hasEmittedIf = true;
          out.push(t.replace(/^#elif\b/, '#if'));
        }
      }
      continue;
    }
    if (/^#else\b/.test(t)) {
      const top = stack[stack.length - 1];
      if (!top || !top.parentActive) continue;
      if (top.branchTaken) {
        top.curEmit = false;
      } else {
        top.branchTaken = true;
        top.curEmit = true;
        if (top.hasEmittedIf) out.push(line);
      }
      continue;
    }
    if (/^#endif\b/.test(t)) {
      const top = stack.pop();
      if (top && top.parentActive && top.hasEmittedIf) {
        out.push(line);
      }
      continue;
    }
    if (isEmitting()) out.push(line);
  }
  return out.join('\n');
}

function stripUnusedGlslFunctions(src) {
  let out = src;
  // Remove unused Rec.2020 matrices in tonemapping_pars_fragment (only used by AgXToneMapping)
  out = out.replace(/const\s+mat3\s+LINEAR_(?:REC2020_TO_LINEAR_SRGB|SRGB_TO_LINEAR_REC2020)\s*=\s*mat3\([\s\S]*?\)\s*;\s*/g, '');

  for (const fnName of UNUSED_GLSL_FUNCTIONS) {
    const re = new RegExp(`(?:void|float|vec[234]|mat[234])\\s+${fnName}\\s*\\([^)]*\\)\\s*\\{`, 'g');
    let m;
    while ((m = re.exec(out)) !== null) {
      let depth = 1;
      let i = m.index + m[0].length;
      while (i < out.length && depth > 0) {
        if (out[i] === '{') depth++;
        else if (out[i] === '}') depth--;
        i++;
      }
      if (depth === 0) {
        out = out.slice(0, m.index) + out.slice(i);
        re.lastIndex = m.index;
      }
    }
  }
  return out;
}

function minifyGlsl(src) {
  const withoutBlockComments = src.replace(/\/\*[\s\S]*?\*\//g, '');
  const pruned = stripUnusedGlslFunctions(stripUnusedGlslBranches(withoutBlockComments));
  const out = [];
  let pending = '';

  const flush = () => {
    if (pending) {
      out.push(pending);
      pending = '';
    }
  };

  for (const raw of pruned.split('\n')) {
    let line = raw.replace(/\/\/.*$/, '').trim();
    if (!line) continue;
    line = line.replace(/[ \t]+/g, ' ');
    if (line.startsWith('#')) {
      const mInc = line.match(/^#include\s*<(\w+)>$/);
      if (mInc && UNUSED_THREE_SHADER_CHUNKS.has(mInc[1])) continue;
      flush();
      out.push(line);
    } else {
      line = line.replace(/\s*([=+\-*/<>!&|,;?:(){}\[\]])\s*/g, '$1');
      if (!pending) {
        pending = line;
      } else {
        const needSpace = /\w/.test(pending[pending.length - 1]) && /\w/.test(line[0]);
        pending += (needSpace ? ' ' : '') + line;
      }
    }
  }
  flush();
  return out.join('\n');
}

function walkAst(node, visit) {
  if (!node || typeof node !== 'object') return;
  visit(node);
  for (const key of Object.keys(node)) {
    const val = node[key];
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item && typeof item === 'object' && item.type) walkAst(item, visit);
      }
    } else if (val && typeof val === 'object' && val.type) {
      walkAst(val, visit);
    }
  }
}

const UNUSED_SHADER_LIB_KEYS = new Set([
  'phong',
  'toon',
  'matcap',
  'dashed',
  'normal',
  'background',
  'backgroundCube',
  'cube',
  'equirect',
  'distance',
  'shadow',
  'vsm'
]);

function isPureAstExpr(node) {
  if (!node) return true;
  switch (node.type) {
    case 'Literal':
    case 'Identifier':
    case 'ThisExpression':
      return true;
    case 'TemplateLiteral':
      return node.expressions.every(isPureAstExpr);
    case 'BinaryExpression':
    case 'LogicalExpression':
      return isPureAstExpr(node.left) && isPureAstExpr(node.right);
    case 'UnaryExpression':
      return node.operator !== 'delete' && isPureAstExpr(node.argument);
    case 'ConditionalExpression':
      return isPureAstExpr(node.test) && isPureAstExpr(node.consequent) && isPureAstExpr(node.alternate);
    case 'MemberExpression':
      return isPureAstExpr(node.object) && (!node.computed || isPureAstExpr(node.property));
    default:
      return false;
  }
}

function collectPureWarnEdits(ast, edits, existingRanges) {
  const overlaps = (start, end) => existingRanges.some((r) => start < r.end && end > r.start);
  walkAst(ast, (node) => {
    if (
      node.type === 'ExpressionStatement' &&
      node.expression.type === 'CallExpression' &&
      node.expression.callee.type === 'Identifier' &&
      (node.expression.callee.name === 'warn' || node.expression.callee.name === 'warnOnce') &&
      node.expression.arguments.every(isPureAstExpr) &&
      !overlaps(node.start, node.end)
    ) {
      edits.push({ start: node.start, end: node.end, text: ';' });
    }
  });
}

function collectUnusedTypeFlagEdits(ast, edits, existingRanges) {
  const overlaps = (start, end) => existingRanges.some((r) => start < r.end && end > r.start);
  const walk = (node, parent) => {
    if (!node || typeof node !== 'object') return;
    if (
      node.type === 'MemberExpression' &&
      !node.computed &&
      node.property &&
      node.property.type === 'Identifier' &&
      UNUSED_THREE_TYPE_FLAGS.has(node.property.name) &&
      !(parent && parent.type === 'AssignmentExpression' && parent.left === node) &&
      !(parent && parent.type === 'UnaryExpression' && parent.operator === 'delete') &&
      isPureAstExpr(node.object) &&
      !overlaps(node.start, node.end)
    ) {
      edits.push({ start: node.start, end: node.end, text: 'false' });
      return;
    }
    for (const key of Object.keys(node)) {
      const val = node[key];
      if (Array.isArray(val)) {
        for (const item of val) {
          if (item && typeof item === 'object' && item.type) walk(item, node);
        }
      } else if (val && typeof val === 'object' && val.type) {
        walk(val, node);
      }
    }
  };
  walk(ast, null);
}

function collectDisabledProgramParamEdits(fnNode, edits, existingRanges, { foldProps = false, foldMaterial = false } = {}) {
  const overlaps = (start, end) => existingRanges.some((r) => start < r.end && end > r.start);
  const walk = (node, parent) => {
    if (!node || typeof node !== 'object') return;
    if (
      foldProps &&
      node.type === 'ExpressionStatement' &&
      node.expression &&
      node.expression.type === 'CallExpression' &&
      node.expression.callee &&
      node.expression.callee.type === 'MemberExpression' &&
      node.expression.callee.property &&
      node.expression.callee.property.name === 'push' &&
      node.expression.arguments.length === 1 &&
      node.expression.arguments[0].type === 'MemberExpression' &&
      !node.expression.arguments[0].computed &&
      node.expression.arguments[0].object &&
      node.expression.arguments[0].object.type === 'Identifier' &&
      node.expression.arguments[0].object.name === 'parameters' &&
      node.expression.arguments[0].property &&
      (DISABLED_PROGRAM_BOOL_PARAMS.has(node.expression.arguments[0].property.name) ||
        ZERO_PROGRAM_NUM_PARAMS.has(node.expression.arguments[0].property.name)) &&
      !overlaps(node.start, node.end)
    ) {
      edits.push({ start: node.start, end: node.end, text: ';' });
      return;
    }
    if (
      node.type === 'MemberExpression' &&
      !node.computed &&
      node.object &&
      node.object.type === 'Identifier' &&
      (node.object.name === 'parameters' || (foldMaterial && node.object.name === 'material')) &&
      node.property &&
      node.property.type === 'Identifier' &&
      !(parent && parent.type === 'AssignmentExpression' && parent.left === node) &&
      !(parent && parent.type === 'UnaryExpression' && parent.operator === 'delete') &&
      !overlaps(node.start, node.end)
    ) {
      const name = node.property.name;
      if (DISABLED_PROGRAM_BOOL_PARAMS.has(name)) {
        edits.push({ start: node.start, end: node.end, text: 'false' });
        return;
      }
      if (node.object.name === 'parameters' && ZERO_PROGRAM_NUM_PARAMS.has(name)) {
        edits.push({ start: node.start, end: node.end, text: '0' });
        return;
      }
    }
    if (
      foldProps &&
      node.type === 'Property' &&
      !node.computed &&
      node.key &&
      node.key.type === 'Identifier' &&
      node.value &&
      parent &&
      parent.type === 'ObjectExpression' &&
      !overlaps(node.value.start, node.value.end)
    ) {
      const name = node.key.name;
      if (DISABLED_PROGRAM_BOOL_PARAMS.has(name)) {
        edits.push({ start: node.value.start, end: node.value.end, text: 'false' });
        return;
      }
      if (ZERO_PROGRAM_NUM_PARAMS.has(name)) {
        edits.push({ start: node.value.start, end: node.value.end, text: '0' });
        return;
      }
    }
    for (const key of Object.keys(node)) {
      const val = node[key];
      if (Array.isArray(val)) {
        for (const item of val) {
          if (item && typeof item === 'object' && item.type) walk(item, node);
        }
      } else if (val && typeof val === 'object' && val.type) {
        walk(val, node);
      }
    }
  };
  walk(fnNode, null);
}

function createBundleSlimPlugin() {
  const glslSig = /(#ifdef|#ifndef|#include|#define|void |vec[234]|float |uniform |gl_|diffuseColor|transformed)/;

  return {
    name: 'farm-chronicles-bundle-slim',
    apply: 'build',
    transform(code, id) {
      if (/[\\/]node_modules[\\/]three[\\/]build[\\/]three\.core\.js$/.test(id)) {
        const ast = this.parse(code);
        const edits = [];
        for (const node of ast.body) {
          if (node.type === 'ClassDeclaration' && node.id && THREE_CORE_STUBS[node.id.name]) {
            edits.push({ start: node.start, end: node.end, text: THREE_CORE_STUBS[node.id.name] });
          } else if (node.type === 'ClassDeclaration' && node.body && node.body.body) {
            for (const member of node.body.body) {
              if (member.type === 'MethodDefinition' && member.key) {
                if (member.key.name === 'toJSON') {
                  edits.push({ start: member.start, end: member.end, text: 'toJSON() { return {}; }' });
                } else if (member.key.name === 'fromJSON') {
                  edits.push({
                    start: member.start,
                    end: member.end,
                    text: member.static ? 'static fromJSON() { return null; }' : 'fromJSON() { return this; }'
                  });
                } else if (node.id && node.id.name === 'Path' && UNUSED_PATH_METHODS.has(member.key.name)) {
                  edits.push({ start: member.start, end: member.end, text: `${member.key.name}() { return this; }` });
                } else if (node.id && UNUSED_CORE_CLASS_METHODS[node.id.name]?.has(member.key.name)) {
                  edits.push({ start: member.start, end: member.end, text: `${member.key.name}() { return this; }` });
                }
              }
            }
          } else if (node.type === 'VariableDeclaration') {
            for (const decl of node.declarations) {
              if (decl.id && decl.id.name === '_colorKeywords' && decl.init) {
                edits.push({ start: decl.init.start, end: decl.init.end, text: '{}' });
              } else if (decl.id && decl.id.name === 'Curves' && decl.init) {
                edits.push({
                  start: decl.init.start,
                  end: decl.init.end,
                  text: 'Object.freeze({ __proto__: null, CatmullRomCurve3, LineCurve, LineCurve3, QuadraticBezierCurve })'
                });
              }
            }
          } else if (
            node.type === 'ExpressionStatement' &&
            node.expression.type === 'AssignmentExpression' &&
            node.expression.left.type === 'MemberExpression' &&
            ((node.expression.left.object.type === 'MemberExpression' &&
              node.expression.left.object.property.name === 'prototype' &&
              node.expression.left.object.object.type === 'Identifier' &&
              UNUSED_CORE_PROTO_CLASSES.has(node.expression.left.object.object.name)) ||
              (node.expression.left.object.type === 'Identifier' &&
                THREE_CORE_STUBS[node.expression.left.object.name]))
          ) {
            edits.push({ start: node.start, end: node.end, text: '' });
          }
        }
        collectPureWarnEdits(ast, edits, edits.slice());
        collectUnusedTypeFlagEdits(ast, edits, edits.slice());
        return edits.length ? { code: applySourceEdits(code, edits), map: null } : null;
      }

      if (/[\\/]node_modules[\\/]three[\\/]build[\\/]three\.module\.js$/.test(id)) {
        const ast = this.parse(code);
        const edits = [];
        const unusedShaderVars = new Set(UNUSED_THREE_SHADER_CHUNKS);
        for (const node of ast.body) {
          if (node.type === 'VariableDeclaration') {
            for (const decl of node.declarations) {
              if (
                decl.id &&
                decl.id.name === 'ShaderChunk' &&
                decl.init &&
                decl.init.type === 'ObjectExpression'
              ) {
                for (const prop of decl.init.properties) {
                  if (
                    prop.type === 'Property' &&
                    prop.key &&
                    UNUSED_THREE_SHADER_CHUNKS.has(prop.key.name || prop.key.value) &&
                    prop.value &&
                    prop.value.type === 'Identifier'
                  ) {
                    unusedShaderVars.add(prop.value.name);
                  }
                }
              }
            }
          }
        }
        const vsmVars = new Set(['shadowMaterialVertical', 'shadowMaterialHorizontal', 'fullScreenTri', 'fullScreenMesh']);
        for (const node of ast.body) {
          if (
            (node.type === 'ClassDeclaration' || node.type === 'FunctionDeclaration') &&
            node.id &&
            THREE_MODULE_STUBS[node.id.name]
          ) {
            edits.push({ start: node.start, end: node.end, text: THREE_MODULE_STUBS[node.id.name] });
          } else if (
            node.type === 'ExpressionStatement' &&
            node.expression.type === 'AssignmentExpression' &&
            node.expression.left.type === 'MemberExpression' &&
            node.expression.left.object.type === 'Identifier' &&
            node.expression.left.object.name === 'ShaderLib' &&
            node.expression.left.property.name === 'physical'
          ) {
            edits.push({ start: node.start, end: node.end, text: 'ShaderLib.physical = ShaderLib.standard;' });
          } else if (node.type === 'FunctionDeclaration' && node.id && node.id.name === 'WebGLProgram') {
            collectDisabledProgramParamEdits(node, edits, edits.slice());
          } else if (node.type === 'FunctionDeclaration' && node.id && node.id.name === 'WebGLPrograms') {
            collectDisabledProgramParamEdits(node, edits, edits.slice(), { foldProps: true, foldMaterial: true });
          } else if (
            node.type === 'FunctionDeclaration' &&
            node.id &&
            node.id.name === 'WebGLMaterials' &&
            node.body &&
            Array.isArray(node.body.body)
          ) {
            for (const stmt of node.body.body) {
              if (stmt.type === 'FunctionDeclaration' && stmt.id && UNUSED_MATERIAL_REFRESHERS.has(stmt.id.name)) {
                edits.push({ start: stmt.start, end: stmt.end, text: `function ${stmt.id.name}() {}` });
              }
            }
            collectDisabledProgramParamEdits(node, edits, edits.slice(), { foldMaterial: true });
          } else if (
            node.type === 'FunctionDeclaration' &&
            node.id &&
            node.id.name === 'WebGLTextures' &&
            node.body &&
            Array.isArray(node.body.body)
          ) {
            for (const stmt of node.body.body) {
              if (stmt.type === 'FunctionDeclaration' && stmt.id && UNUSED_WEBGL_TEXTURES_FNS[stmt.id.name]) {
                edits.push({ start: stmt.start, end: stmt.end, text: UNUSED_WEBGL_TEXTURES_FNS[stmt.id.name] });
              }
            }
          } else if (
            node.type === 'FunctionDeclaration' &&
            node.id &&
            node.id.name === 'WebGLShadowMap' &&
            node.body &&
            Array.isArray(node.body.body)
          ) {
            for (const stmt of node.body.body) {
              if (stmt.type === 'FunctionDeclaration' && stmt.id && stmt.id.name === 'VSMPass') {
                edits.push({ start: stmt.start, end: stmt.end, text: 'function VSMPass() {}' });
              } else if (stmt.type === 'VariableDeclaration') {
                for (const d of stmt.declarations) {
                  if (d.id && vsmVars.has(d.id.name) && d.init) {
                    edits.push({ start: d.init.start, end: d.init.end, text: 'null' });
                  }
                }
              } else if (stmt.type === 'ExpressionStatement') {
                const slice = code.slice(stmt.start, stmt.end);
                if (slice.startsWith('shadowMaterialHorizontal.') || slice.startsWith('fullScreenTri.')) {
                  edits.push({ start: stmt.start, end: stmt.end, text: '' });
                }
              }
            }
          } else if (
            node.type === 'ClassDeclaration' &&
            node.id &&
            node.id.name === 'WebGLRenderer' &&
            node.body &&
            Array.isArray(node.body.body)
          ) {
            const ctor = node.body.body.find((m) => m.type === 'MethodDefinition' && m.kind === 'constructor');
            if (ctor && ctor.value && ctor.value.body && Array.isArray(ctor.value.body.body)) {
              for (const stmt of ctor.value.body.body) {
                if (stmt.type === 'FunctionDeclaration' && stmt.id && UNUSED_WEBGL_RENDERER_INNER_FNS[stmt.id.name]) {
                  edits.push({ start: stmt.start, end: stmt.end, text: UNUSED_WEBGL_RENDERER_INNER_FNS[stmt.id.name] });
                } else if (
                  stmt.type === 'ExpressionStatement' &&
                  stmt.expression.type === 'AssignmentExpression' &&
                  stmt.expression.left.type === 'MemberExpression' &&
                  stmt.expression.left.object.type === 'ThisExpression' &&
                  stmt.expression.left.property.type === 'Identifier' &&
                  UNUSED_WEBGL_RENDERER_THIS_METHODS[stmt.expression.left.property.name]
                ) {
                  const name = stmt.expression.left.property.name;
                  edits.push({
                    start: stmt.expression.right.start,
                    end: stmt.expression.right.end,
                    text: UNUSED_WEBGL_RENDERER_THIS_METHODS[name]
                  });
                }
              }
            }
          } else if (node.type === 'VariableDeclaration') {
            for (const decl of node.declarations) {
              if (decl.id && decl.id.type === 'Identifier' && decl.init) {
                if (UNUSED_EMPTY_TEXTURES.has(decl.id.name)) {
                  edits.push({ start: decl.init.start, end: decl.init.end, text: 'null' });
                } else if (decl.id.name === 'ShaderLib' && decl.init.type === 'ObjectExpression') {
                  for (const prop of decl.init.properties) {
                    if (prop.type === 'Property' && prop.key && UNUSED_SHADER_LIB_KEYS.has(prop.key.name || prop.key.value)) {
                      edits.push({ start: prop.value.start, end: prop.value.end, text: 'null' });
                    }
                  }
                } else if (decl.id.name === 'UniformsLib' && decl.init.type === 'ObjectExpression') {
                  for (const prop of decl.init.properties) {
                    if (prop.type === 'Property' && prop.key && UNUSED_UNIFORMS_LIB_KEYS.has(prop.key.name || prop.key.value)) {
                      edits.push({ start: prop.value.start, end: prop.value.end, text: '{}' });
                    }
                  }
                } else if (
                  node.declarations.length === 1 &&
                  decl.init.type === 'Literal' &&
                  typeof decl.init.value === 'string'
                ) {
                  if (unusedShaderVars.has(decl.id.name)) {
                    edits.push({ start: decl.init.start, end: decl.init.end, text: '""' });
                  } else if (decl.init.value.includes('\n') && glslSig.test(decl.init.value)) {
                    edits.push({
                      start: decl.init.start,
                      end: decl.init.end,
                      text: JSON.stringify(minifyGlsl(decl.init.value))
                    });
                  }
                }
              }
            }
          }
        }
        collectPureWarnEdits(ast, edits, edits.slice());
        collectUnusedTypeFlagEdits(ast, edits, edits.slice());
        let out = applySourceEdits(code, edits);
        out = out.replace(/\/\* glsl \*\/\s*`([^`]*)`/g, (_, glsl) => `\`${minifyGlsl(glsl)}\``);
        return { code: out, map: null };
      }

      if (/[\\/]src[\\/]ui[\\/].*\.js$/.test(id)) {
        const ast = this.parse(code);
        const edits = [];
        walkAst(ast, (node) => {
          if (node.type !== 'TemplateLiteral') return;
          const joined = node.quasis.map((q) => q.value.raw).join('');
          if (!joined.includes('<') || /<(pre|textarea)\b/i.test(joined)) {
            return;
          }
          for (let i = 0; i < node.quasis.length; i++) {
            const q = node.quasis[i];
            const raw = q.value.raw;
            if (!raw.includes('\n') && !raw.includes('<!--') && !raw.includes('  ') && !raw.includes(' />') && !raw.includes('style="')) continue;
            let compact = raw
              .replace(/<!--[\s\S]*?-->/g, '')
              .replace(/>\s+</g, '><')
              .replace(/\r?\n[ \t]+/g, ' ')
              .replace(/[ \t]+\r?\n/g, ' ')
              .replace(/[ \t]{2,}/g, ' ')
              .replace(/ \/>/g, '/>')
              .replace(/style="([^"]*)"/g, (_, st) => `style="${st.replace(/:\s+/g, ':').replace(/;\s+/g, ';').replace(/;$/, '')}"`);
            if (i === 0) compact = compact.replace(/^\s+</, '<');
            if (i === node.quasis.length - 1) compact = compact.replace(/>\s+$/, '>');
            if (compact !== raw) {
              edits.push({ start: q.start, end: q.end, text: compact });
            }
          }
        });
        return edits.length ? { code: applySourceEdits(code, edits), map: null } : null;
      }

      return null;
    }
  };
}

export default defineConfig({
  base: './',
  plugins: [createBundleSlimPlugin()],
  server: {
    host: '0.0.0.0',
    port: 4173
  },
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    target: 'esnext',
    minify: 'oxc',
    cssMinify: 'lightningcss',
    modulePreload: {
      polyfill: false
    },
    rolldownOptions: {
      treeshake: {
        propertyReadSideEffects: false,
        unknownGlobalSideEffects: false
      },
      output: {
        minify: {
          compress: {
            target: 'esnext',
            dropDebugger: true,
            joinVars: true,
            sequences: true,
            unused: true
          },
          mangle: {
            toplevel: true
          },
          codegen: {
            removeWhitespace: true,
            legalComments: 'none'
          }
        },
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              name: 'vendor-three-core',
              test: /[\\/]node_modules[\\/]three[\\/]build[\\/]three\.core\.js$/,
              priority: 50
            },
            {
              name: 'vendor-three',
              test: /[\\/]node_modules[\\/]three[\\/]/,
              priority: 40
            },
            {
              name: 'world3d',
              test: (id) =>
                /[\\/]src[\\/]world3d[\\/]/.test(id) && !/[\\/]InteriorScenes\.js$/.test(id),
              priority: 30
            },
            {
              name: 'game-data',
              test: (id) =>
                /[\\/]src[\\/]data[\\/]/.test(id) && !/[\\/]initialState\.js$/.test(id),
              priority: 25
            },
            {
              name: 'game-engine',
              test: (id) =>
                /[\\/]src[\\/]engine[\\/]/.test(id) || /[\\/]src[\\/]data[\\/]initialState\.js$/.test(id),
              priority: 22
            },
            {
              name: 'ui-sheets',
              test: /[\\/]src[\\/]ui[\\/](sheetViews|p1Views|p2Views|ordersView|marketView|villagerPortrait|offlineView|annualReportView|icons)\.js$/,
              priority: 20
            }
          ]
        }
      }
    }
  }
});
