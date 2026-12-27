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
  'morphcolor_vertex',
  'morphinstance_vertex',
  'morphnormal_vertex',
  'morphtarget_pars_vertex',
  'morphtarget_vertex',
  'specularmap_pars_fragment',
  'transmission_fragment',
  'transmission_pars_fragment',
  'background_vert',
  'background_frag',
  'backgroundCube_vert',
  'backgroundCube_frag',
  'cube_vert',
  'cube_frag',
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
  'USE_BATCHING',
  'USE_BATCHING_COLOR',
  'USE_ENVMAP',
  'USE_LIGHTMAP',
  'USE_AOMAP',
  'USE_EMISSIVEMAP',
  'USE_DISPLACEMENTMAP',
  'USE_ALPHAHASH',
  'USE_LOGDEPTHBUF',
  'USE_SPECULARMAP',
  'USE_SPECULAR_COLORMAP',
  'USE_SPECULAR_INTENSITYMAP',
  'USE_DIFFUSE_ROUGHNESS',
  'USE_DIFFUSE_ROUGHNESSMAP',
  'USE_LIGHTPROBES',
  'SHADOWMAP_TYPE_VSM',
  'USE_REVERSED_DEPTH_BUFFER',
  'DITHERING'
]);

const ZERO_COUNT_GLSL_MACROS = new Set([
  'NUM_SPOT_LIGHTS',
  'NUM_SPOT_LIGHT_COORDS',
  'NUM_SPOT_LIGHT_MAPS',
  'NUM_RECT_AREA_LIGHTS'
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
  AnimationObjectGroup: 'class AnimationObjectGroup { constructor() { this.isAnimationObjectGroup = true; } }'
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

function isDisabledGlslBranch(trimmedLine) {
  const mDef =
    trimmedLine.match(/^#ifdef\s+(\w+)\s*$/) ||
    trimmedLine.match(/^#if\s+defined\(\s*(\w+)\s*\)\s*$/);
  if (mDef && DISABLED_GLSL_MACROS.has(mDef[1])) return true;
  const mGt = trimmedLine.match(/^#if\s+(\w+)\s*>\s*0\s*$/);
  if (mGt && ZERO_COUNT_GLSL_MACROS.has(mGt[1])) return true;
  return false;
}

function stripUnusedGlslBranches(src) {
  const lines = src.split('\n');
  const out = [];
  const stack = [];
  let skipDepth = 0;

  for (const line of lines) {
    const t = line.trim();
    if (/^#if(?:def|ndef)?\b/.test(t)) {
      const disabled = isDisabledGlslBranch(t);
      stack.push({ disabled, inElse: false });
      if (disabled) skipDepth += 1;
      if (skipDepth === 0) out.push(line);
      continue;
    }
    if (/^#else\b/.test(t)) {
      const top = stack[stack.length - 1];
      if (top && top.disabled) {
        skipDepth -= 1;
        top.inElse = true;
        continue;
      }
      if (skipDepth === 0) out.push(line);
      continue;
    }
    if (/^#elif\b/.test(t)) {
      const top = stack[stack.length - 1];
      if (top && top.disabled) {
        skipDepth -= 1;
        top.disabled = false;
        if (skipDepth === 0) out.push(t.replace(/^#elif\b/, '#if'));
        continue;
      }
      if (skipDepth === 0) out.push(line);
      continue;
    }
    if (/^#endif\b/.test(t)) {
      const top = stack.pop();
      if (top && top.disabled) {
        if (!top.inElse) skipDepth -= 1;
        continue;
      }
      if (skipDepth === 0) out.push(line);
      continue;
    }
    if (skipDepth === 0) out.push(line);
  }
  return out.join('\n');
}

function minifyGlsl(src) {
  const withoutBlockComments = src.replace(/\/\*[\s\S]*?\*\//g, '');
  const pruned = stripUnusedGlslBranches(withoutBlockComments);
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
              if (member.type === 'MethodDefinition' && member.key && member.key.name === 'toJSON') {
                edits.push({ start: member.start, end: member.end, text: 'toJSON() { return {}; }' });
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
        for (const node of ast.body) {
          if (
            (node.type === 'ClassDeclaration' || node.type === 'FunctionDeclaration') &&
            node.id &&
            THREE_MODULE_STUBS[node.id.name]
          ) {
            edits.push({ start: node.start, end: node.end, text: THREE_MODULE_STUBS[node.id.name] });
          } else if (node.type === 'VariableDeclaration' && node.declarations.length === 1) {
            const decl = node.declarations[0];
            if (
              decl.id &&
              decl.id.type === 'Identifier' &&
              decl.init &&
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
            if (!raw.includes('\n') && !raw.includes('<!--') && !raw.includes('  ') && !raw.includes(' />')) continue;
            let compact = raw
              .replace(/<!--[\s\S]*?-->/g, '')
              .replace(/>\s+</g, '><')
              .replace(/\r?\n[ \t]+/g, ' ')
              .replace(/[ \t]+\r?\n/g, ' ')
              .replace(/[ \t]{2,}/g, ' ')
              .replace(/ \/>/g, '/>');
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
            }
          ]
        }
      }
    }
  }
});
