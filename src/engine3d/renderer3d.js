// 轻量级零依赖 WebGL 3D 渲染器（支持透视轨道相机、半球光+太阳光+高光材质、大气雾效、3D射线拾取与坐标投影）

const VERT_SRC = `
attribute vec3 aPos;
attribute vec3 aNorm;
attribute vec3 aColor;
attribute float aSpec;

uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uModel;

varying vec3 vNormal;
varying vec3 vColor;
varying vec3 vWorldPos;
varying float vSpec;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(uModel) * aNorm);
  vColor = aColor;
  vSpec = aSpec;
  gl_Position = uProj * uView * wp;
}
`;

const FRAG_SRC = `
precision mediump float;

varying vec3 vNormal;
varying vec3 vColor;
varying vec3 vWorldPos;
varying float vSpec;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform float uHighlight;

void main() {
  vec3 N = normalize(vNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCamPos - vWorldPos);

  // 半球环境光（天光 + 地面暖反光），让背光面通透自然
  float hemi = N.y * 0.5 + 0.5;
  vec3 ambient = mix(uGroundColor, uSkyColor, hemi) * 0.58;

  // 柔和漫反射太阳光（带轻微 wrap lighting 模拟微缩模型柔光）
  float ndl = max(dot(N, L), 0.0);
  float wrap = max((dot(N, L) + 0.25) / 1.25, 0.0);
  vec3 diffuse = uSunColor * (ndl * 0.58 + wrap * 0.22);

  // 水面/玻璃 Blinn-Phong 高光
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 28.0) * vSpec * 0.65;

  // 边缘轮廓提亮（Rim Light）增强 3D 建模立体感
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.14;

  vec3 col = vColor * (ambient + diffuse) + vec3(1.0, 0.96, 0.88) * (spec + rim);

  // 选中/悬停轻微暖光提亮
  col = mix(col, col * 1.22 + vec3(0.08, 0.05, 0.02), uHighlight);

  // 柔和远景大气雾
  float dist = length(uCamPos - vWorldPos);
  float fogFactor = smoothstep(32.0, 68.0, dist);
  col = mix(col, uFogColor, fogFactor * 0.65);

  gl_FragColor = vec4(col, 1.0);
}
`;

// 4x4 列主序矩阵工具
export function mat4Identity() {
  return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
}

export function mat4Perspective(fovRad, aspect, near, far) {
  const f = 1 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0
  ]);
}

export function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1
  ]);
}

export function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

export function mat4TRS(tx, ty, tz, ry = 0, sx = 1, sy = 1, sz = 1) {
  const c = Math.cos(ry), s = Math.sin(ry);
  return new Float32Array([
    c * sx, 0, -s * sx, 0,
    0, sy, 0, 0,
    s * sz, 0, c * sz, 0,
    tx, ty, tz, 1
  ]);
}

// 3D 程序化网格构建器（支持立方体、斜坡屋顶、圆柱、圆锥、低多边形球体、自定义三角形）
export class MeshBuilder {
  constructor() {
    this.data = []; // interleaved: x, y, z, nx, ny, nz, r, g, b, spec
  }

  tri(p1, p2, p3, color, spec = 0) {
    const ux = p2[0] - p1[0], uy = p2[1] - p1[1], uz = p2[2] - p1[2];
    const vx = p3[0] - p1[0], vy = p3[1] - p1[1], vz = p3[2] - p1[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    const [r, g, b] = color;
    this.data.push(
      p1[0], p1[1], p1[2], nx, ny, nz, r, g, b, spec,
      p2[0], p2[1], p2[2], nx, ny, nz, r, g, b, spec,
      p3[0], p3[1], p3[2], nx, ny, nz, r, g, b, spec
    );
  }

  quad(p1, p2, p3, p4, color, spec = 0) {
    this.tri(p1, p2, p3, color, spec);
    this.tri(p1, p3, p4, color, spec);
  }

  // 带轻微底部暗化（AO）的 3D 立方体
  box(cx, cy, cz, sx, sy, sz, color, spec = 0, rotY = 0) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const xf = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];

    const v0 = xf(-hx, -hy,  hz), v1 = xf( hx, -hy,  hz), v2 = xf( hx,  hy,  hz), v3 = xf(-hx,  hy,  hz);
    const v4 = xf(-hx, -hy, -hz), v5 = xf( hx, -hy, -hz), v6 = xf( hx,  hy, -hz), v7 = xf(-hx,  hy, -hz);

    const topCol = [Math.min(1, color[0] * 1.06), Math.min(1, color[1] * 1.06), Math.min(1, color[2] * 1.06)];
    const sideCol = [color[0] * 0.96, color[1] * 0.96, color[2] * 0.96];
    const botCol = [color[0] * 0.78, color[1] * 0.78, color[2] * 0.78];

    this.quad(v0, v1, v2, v3, sideCol, spec); // front
    this.quad(v5, v4, v7, v6, sideCol, spec); // back
    this.quad(v4, v0, v3, v7, sideCol, spec); // left
    this.quad(v1, v5, v6, v2, sideCol, spec); // right
    this.quad(v3, v2, v6, v7, topCol, spec);  // top
    this.quad(v4, v5, v1, v0, botCol, spec);  // bottom
  }

  // 双坡人字屋顶（经典中国乡村瓦房，外向 CCW 绕序）
  gableRoof(cx, baseY, cz, width, height, depth, color, rotY = 0) {
    const hw = width / 2, hd = depth / 2;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const xf = (x, y, z) => [cx + x * c + z * s, baseY + y, cz - x * s + z * c];

    const fl = xf(-hw, 0,  hd), fr = xf(hw, 0,  hd), fm = xf(0, height,  hd);
    const bl = xf(-hw, 0, -hd), br = xf(hw, 0, -hd), bm = xf(0, height, -hd);

    const gableCol = [color[0] * 0.86, color[1] * 0.86, color[2] * 0.86];
    this.quad(fl, fm, bm, bl, color, 0.1);
    this.quad(fr, br, bm, fm, color, 0.1);
    this.tri(fl, fr, fm, gableCol, 0);
    this.tri(br, bl, bm, gableCol, 0);
  }

  // 圆柱 / 圆台 / 圆锥（粮仓、水塔、树干、草帽、农机轮子，外向 CCW 绕序）
  cylinder(cx, baseY, cz, rBot, rTop, height, segs, color, spec = 0) {
    const topY = baseY + height;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);

      const b0 = [cx + c0 * rBot, baseY, cz + s0 * rBot];
      const b1 = [cx + c1 * rBot, baseY, cz + s1 * rBot];
      const t0 = [cx + c0 * rTop, topY,  cz + s0 * rTop];
      const t1 = [cx + c1 * rTop, topY,  cz + s1 * rTop];

      if (rTop > 0.001) {
        this.quad(b0, t0, t1, b1, color, spec);
        this.tri([cx, topY, cz], t1, t0, [Math.min(1, color[0] * 1.07), Math.min(1, color[1] * 1.07), Math.min(1, color[2] * 1.07)], spec);
      } else {
        this.tri(b0, [cx, topY, cz], b1, color, spec);
      }
      if (rBot > 0.001) {
        this.tri([cx, baseY, cz], b0, b1, [color[0] * 0.8, color[1] * 0.8, color[2] * 0.8], spec);
      }
    }
  }

  // 低多边形菱面球体（树冠、蓬松云雾、岩石，外向 CCW 绕序）
  icosphere(cx, cy, cz, rx, ry, rz, color, spec = 0) {
    const rings = 4, segs = 7;
    const pts = [];
    for (let r = 0; r <= rings; r++) {
      const phi = (r / rings) * Math.PI;
      const row = [];
      for (let s = 0; s <= segs; s++) {
        const theta = (s / segs) * Math.PI * 2;
        row.push([
          cx + Math.sin(phi) * Math.cos(theta) * rx,
          cy + Math.cos(phi) * ry,
          cz + Math.sin(phi) * Math.sin(theta) * rz
        ]);
      }
      pts.push(row);
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const p00 = pts[r][s], p10 = pts[r + 1][s], p11 = pts[r + 1][s + 1], p01 = pts[r][s + 1];
        if (r < rings - 1) this.tri(p00, p11, p10, color, spec);
        if (r > 0) this.tri(p00, p01, p11, color, spec);
      }
    }
  }

  // 水平扁圆盘（接触阴影、水塘、圆环）
  disc(cx, y, cz, radius, segs, color, spec = 0) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      this.tri(
        [cx, y, cz],
        [cx + Math.cos(a1) * radius, y, cz + Math.sin(a1) * radius],
        [cx + Math.cos(a0) * radius, y, cz + Math.sin(a0) * radius],
        color, spec
      );
    }
  }

  // 水平高亮圆环（3D 选中指示环）
  ring(cx, y, cz, rIn, rOut, segs, color) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      this.quad(
        [cx + c0 * rIn, y, cz + s0 * rIn],
        [cx + c1 * rIn, y, cz + s1 * rIn],
        [cx + c1 * rOut, y, cz + s1 * rOut],
        [cx + c0 * rOut, y, cz + s0 * rOut],
        color, 0.2
      );
    }
  }

  toFloat32Array() {
    return new Float32Array(this.data);
  }
}

export class WebGL3DScene {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' })
      || canvas.getContext('experimental-webgl', { antialias: true });
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl;

    this.prog = this._createProgram(VERT_SRC, FRAG_SRC);
    gl.useProgram(this.prog);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    this.loc = {
      aPos: gl.getAttribLocation(this.prog, 'aPos'),
      aNorm: gl.getAttribLocation(this.prog, 'aNorm'),
      aColor: gl.getAttribLocation(this.prog, 'aColor'),
      aSpec: gl.getAttribLocation(this.prog, 'aSpec'),
      uProj: gl.getUniformLocation(this.prog, 'uProj'),
      uView: gl.getUniformLocation(this.prog, 'uView'),
      uModel: gl.getUniformLocation(this.prog, 'uModel'),
      uSunDir: gl.getUniformLocation(this.prog, 'uSunDir'),
      uSunColor: gl.getUniformLocation(this.prog, 'uSunColor'),
      uSkyColor: gl.getUniformLocation(this.prog, 'uSkyColor'),
      uGroundColor: gl.getUniformLocation(this.prog, 'uGroundColor'),
      uCamPos: gl.getUniformLocation(this.prog, 'uCamPos'),
      uFogColor: gl.getUniformLocation(this.prog, 'uFogColor'),
      uHighlight: gl.getUniformLocation(this.prog, 'uHighlight')
    };

    // 轨道相机状态（平滑阻尼）
    this.camera = {
      yaw: 0.54,
      targetYaw: 0.54,
      pitch: 0.64,
      targetPitch: 0.64,
      dist: 24.5,
      targetDist: 24.5,
      tx: 0, ty: 0.4, tz: 0.3,
      targetTx: 0, targetTy: 0.4, targetTz: 0.3
    };

    this.meshes = []; // { buf, count, model, highlight }
    this.proj = mat4Identity();
    this.view = mat4Identity();
    this.vp = mat4Identity();
    this.eye = [0, 15, 20];
  }

  _compile(type, src) {
    const gl = this.gl;
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s));
    }
    return s;
  }

  _createProgram(vs, fs) {
    const gl = this.gl;
    const p = gl.createProgram();
    gl.attachShader(p, this._compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, this._compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(p));
    }
    return p;
  }

  uploadMesh(float32Data) {
    const gl = this.gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, float32Data, gl.STATIC_DRAW);
    return { buf, count: float32Data.length / 10 };
  }

  deleteMesh(mesh) {
    if (mesh && mesh.buf) this.gl.deleteBuffer(mesh.buf);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
    this.aspect = w / h;
  }

  updateCamera() {
    const c = this.camera;
    const lerp = 0.16;
    c.yaw += (c.targetYaw - c.yaw) * lerp;
    c.pitch += (c.targetPitch - c.pitch) * lerp;
    c.dist += (c.targetDist - c.dist) * lerp;
    c.tx += (c.targetTx - c.tx) * lerp;
    c.ty += (c.targetTy - c.ty) * lerp;
    c.tz += (c.targetTz - c.tz) * lerp;

    const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    const ex = c.tx + Math.sin(c.yaw) * cp * c.dist;
    const ey = c.ty + sp * c.dist;
    const ez = c.tz + Math.cos(c.yaw) * cp * c.dist;
    this.eye = [ex, ey, ez];

    this.proj = mat4Perspective(38 * Math.PI / 180, this.aspect || 1.6, 0.5, 140);
    this.view = mat4LookAt(this.eye, [c.tx, c.ty, c.tz], [0, 1, 0]);
    this.vp = mat4Multiply(this.proj, this.view);
  }

  // 将 3D 世界坐标投影到 CSS 像素坐标（用于悬浮 3D 名牌与精确拾取）
  projectToScreen(wx, wy, wz) {
    const m = this.vp;
    const cx = m[0] * wx + m[4] * wy + m[8] * wz + m[12];
    const cy = m[1] * wx + m[5] * wy + m[9] * wz + m[13];
    const cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
    if (cw <= 0.01) return null;
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    return {
      x: (ndcX * 0.5 + 0.5) * w,
      y: (-ndcY * 0.5 + 0.5) * h,
      depth: cw
    };
  }

  // 屏幕坐标转 3D 射线与地面 y=0.5 的交点（用于 3D 拾取）
  pickWorldPoint(clientX, clientY, planeY = 0.5) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);

    // 由相机基底向量直接构造透视射线（避免 4x4 求逆误差）
    const c = this.camera;
    const eye = this.eye;
    let fx = c.tx - eye[0], fy = c.ty - eye[1], fz = c.tz - eye[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;

    // right = normalize(forward x up)
    let rx = -fz, ry = 0, rz = fx;
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; rz /= rl;

    // camUp = right x forward
    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    const tanHalf = Math.tan(19 * Math.PI / 180);
    const aspect = rect.width / rect.height;
    let dx = fx + rx * nx * tanHalf * aspect + ux * ny * tanHalf;
    let dy = fy + ry * nx * tanHalf * aspect + uy * ny * tanHalf;
    let dz = fz + rz * nx * tanHalf * aspect + uz * ny * tanHalf;
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl; dy /= dl; dz /= dl;

    if (Math.abs(dy) < 0.001) return null;
    const t = (planeY - eye[1]) / dy;
    if (t < 0) return null;
    return [eye[0] + dx * t, planeY, eye[2] + dz * t];
  }

  render(drawList, env) {
    this.resize();
    this.updateCamera();
    const gl = this.gl;
    const loc = this.loc;

    const bg = env.bgColor;
    gl.clearColor(bg[0], bg[1], bg[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(loc.uProj, false, this.proj);
    gl.uniformMatrix4fv(loc.uView, false, this.view);
    gl.uniform3fv(loc.uSunDir, env.sunDir);
    gl.uniform3fv(loc.uSunColor, env.sunColor);
    gl.uniform3fv(loc.uSkyColor, env.skyColor);
    gl.uniform3fv(loc.uGroundColor, env.groundColor);
    gl.uniform3fv(loc.uCamPos, this.eye);
    gl.uniform3fv(loc.uFogColor, bg);

    const stride = 10 * 4;
    for (const item of drawList) {
      if (!item || !item.mesh || item.mesh.count === 0) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, item.mesh.buf);
      gl.enableVertexAttribArray(loc.aPos);
      gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(loc.aNorm);
      gl.vertexAttribPointer(loc.aNorm, 3, gl.FLOAT, false, stride, 3 * 4);
      gl.enableVertexAttribArray(loc.aColor);
      gl.vertexAttribPointer(loc.aColor, 3, gl.FLOAT, false, stride, 6 * 4);
      gl.enableVertexAttribArray(loc.aSpec);
      gl.vertexAttribPointer(loc.aSpec, 1, gl.FLOAT, false, stride, 9 * 4);

      gl.uniformMatrix4fv(loc.uModel, false, item.model || mat4Identity());
      gl.uniform1f(loc.uHighlight, item.highlight || 0);
      gl.drawArrays(gl.TRIANGLES, 0, item.mesh.count);
    }
  }
}
