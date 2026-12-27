import * as THREE from 'three';

/**
 * VillagerAnimator — 程序化去木偶感 3D 社员动画系统
 *
 * 特性：
 * 1. 基于 villagerId/phase 的确定性个体性格（节奏、幅度、体态微倾、惯用手偏置）
 * 2. 分层动作目标姿态（锄/锹、割麦、提桶/挎筐、农技巡田、闲聊待机）+ 程序化微动层（呼吸、重心切换与腿部补偿、C2 1D Value Noise、蓄力预备与收势余震）
 * 3. 重叠动作（Overlapping Action）：头与双臂采用帧率无关解析阻尼弹簧追随目标角，形成躯干先动、头臂缓冲滞后的自然惯性
 * 4. 次级动作弹簧（rig.secondary）：世界空间加速度 + 躯干旋转 + 重力平衡 + tail/cord 微风扰动，按 maxAngle 严格限幅
 * 5. 动作交叉淡入淡出（Crossfade）：模块级 Map(villagerId -> { pose, time }) 缓存 ~2.5s，重建或 mode/tool 切换时 ~0.35s 平滑过渡
 * 6. 眨眼、表情与视线：2–6s 随机眨眼（~0.12s 闭合，偶发连眨）、4m 闲聊同伴注视（yaw ±0.58 / pitch ±0.28）、农忙注视作物/工具、交谈切 talk / 发力切 focus
 * 7. 廉价 2-Bone 脚贴地 IK：首帧或每 ~0.5s 采样左右脚世界地形高程，平地零开销/零偏移，斜坡重心落低脚并弯曲高脚髋膝
 * 8. 距离 LOD 与视锥裁剪：视锥外跳过；>35m 隐藏 detail、跳次级与 IK、2 帧一更；>70m 4 帧一更且跳表情/眨眼；不触碰 renderer.shadowMap
 */

export const JOINT_NAMES = [
  'bodyRoot',
  'torsoPivot',
  'headGroup',
  'leftArm',
  'leftElbow',
  'rightArm',
  'rightElbow',
  'leftLeg',
  'leftKnee',
  'rightLeg',
  'rightKnee'
];

export const OVERLAP_JOINTS = ['headGroup', 'leftArm', 'leftElbow', 'rightArm', 'rightElbow'];

export const LOD_MID_DIST = 35;
export const LOD_FAR_DIST = 70;
export const LOD_MID_DIST_SQ = LOD_MID_DIST * LOD_MID_DIST;
export const LOD_FAR_DIST_SQ = LOD_FAR_DIST * LOD_FAR_DIST;
export const WORK_IMPACT_MAX_DIST = 45;
export const WORK_IMPACT_MAX_DIST_SQ = WORK_IMPACT_MAX_DIST * WORK_IMPACT_MAX_DIST;
export const WORK_IMPACT_TRIGGER_THRESHOLD = 0.82;
export const WORK_IMPACT_REARM_THRESHOLD = 0.25;

export const CROSSFADE_CACHE_TTL = 2.5;
export const CROSSFADE_DURATION = 0.35;
export const GAZE_MAX_DIST = 4.0;
export const GAZE_MAX_YAW = 0.58;
export const GAZE_MAX_PITCH = 0.28;
export const IK_SAMPLE_INTERVAL = 0.5;
export const MAX_SPRING_DT = 0.05;
export const DEFAULT_WALK_SPEED = 1.35;
export const COMMUTE_MIN_CYCLE = 18;
export const COMMUTE_MAX_CYCLE = 32;
export const COMMUTE_TURN_RATE = 10.0;
export const COMMUTE_CACHE_TTL = 6.0;

// 模块级姿态缓存：跨场景节点重建保留最近 ~2.5s 姿态用于 0.35s Crossfade
const _poseCache = new Map();
// 模块级通勤进度缓存：跨场景重建保留社员沿路行走进度，杜绝重建瞬移回原点
const _commuteCache = new Map();

export function getPoseCache() {
  return _poseCache;
}

export function clearPoseCache() {
  _poseCache.clear();
  _commuteCache.clear();
}

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function wrapAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// ============================================================================
// 确定性哈希与个体性格
// ============================================================================

export function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str ?? '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function nextRand01(seedState) {
  seedState.s = (Math.imul(seedState.s, 1664525) + 1013904223) >>> 0;
  return seedState.s / 4294967296;
}

export function createVillagerPersonality(villagerId, phase = 0) {
  const phaseBits = Math.floor((Number.isFinite(phase) ? phase : 0) * 1000) | 0;
  const baseSeed = villagerId
    ? (hashString(villagerId) ^ Math.imul(phaseBits, 2654435761)) >>> 0
    : (hashString(`anon_${phaseBits}`) ^ 0x9e3779b9) >>> 0;
  const rng = { s: baseSeed || 1337 };

  const rTempo = nextRand01(rng);
  const rAmp = nextRand01(rng);
  const rTiltX = nextRand01(rng);
  const rTiltZ = nextRand01(rng);
  const rHand = nextRand01(rng);
  const rBreath = nextRand01(rng);
  const rShift = nextRand01(rng);
  const rNoise = nextRand01(rng);
  const rBlink = nextRand01(rng);
  const rGaze = nextRand01(rng);

  return {
    tempo: lerp(0.86, 1.14, rTempo),
    amplitude: lerp(0.85, 1.15, rAmp),
    postureTiltX: lerp(-0.04, 0.045, rTiltX),
    postureTiltZ: lerp(-0.028, 0.028, rTiltZ),
    handedness: lerp(-0.07, 0.07, rHand),
    breathRate: lerp(1.65, 2.25, rBreath),
    weightShiftRate: lerp(0.24, 0.40, rShift),
    noiseSeed: rNoise * 997.3,
    blinkSeed: ((Math.floor(rBlink * 0xfffffffe) + 1) >>> 0),
    gazeYawBias: lerp(-0.06, 0.06, rGaze)
  };
}

// ============================================================================
// C2 平滑 1D Value Noise（严格有界于 [-1, 1]）
// ============================================================================

function hashLattice1D(i) {
  let n = Math.imul(i | 0, 374761393);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = (n ^ (n >>> 16)) >>> 0;
  return (n / 2147483647.5) - 1.0;
}

export function valueNoise1D(x, seed = 0) {
  const sx = x + seed * 0.137;
  const i0 = Math.floor(sx);
  const f = sx - i0;
  // Quintic smoothstep: 6f^5 - 15f^4 + 10f^3 (C2 连续，导数与二阶导数在格点为 0)
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  const v0 = hashLattice1D(i0);
  const v1 = hashLattice1D(i0 + 1);
  return clamp(v0 + (v1 - v0) * u, -1, 1);
}

export function fbmNoise1D(x, seed = 0) {
  const n1 = valueNoise1D(x, seed);
  const n2 = valueNoise1D(x * 2.17 + 19.3, seed + 53.1);
  return clamp(n1 * 0.68 + n2 * 0.32, -1, 1);
}

// ============================================================================
// 帧率无关解析阻尼弹簧（无条件稳定，大 dt 限幅不爆帧）
// ============================================================================

/**
 * 解析求解二阶阻尼弹簧 x'' + 2*zeta*omega*x' + omega^2*(x - target) = 0
 * 返回更新后的 { value, velocity }。
 */
export function stepDampedSpring(value, velocity, target, omega, zeta, dt, maxDt = MAX_SPRING_DT) {
  if (!Number.isFinite(dt) || dt <= 0) {
    return { value, velocity };
  }
  const h = Math.min(dt, maxDt);
  const w = Math.max(0.001, omega);
  const z = Math.max(0.01, zeta);
  const x0 = value - target;
  const v0 = velocity;

  let xNew;
  let vNew;

  if (z < 0.999) {
    // 欠阻尼：带柔和自然缓冲余振
    const wd = w * Math.sqrt(1 - z * z);
    const expTerm = Math.exp(-z * w * h);
    const cosTerm = Math.cos(wd * h);
    const sinTerm = Math.sin(wd * h);
    const A = x0;
    const B = (v0 + z * w * x0) / wd;
    xNew = target + expTerm * (A * cosTerm + B * sinTerm);
    vNew = expTerm * ((B * wd - A * z * w) * cosTerm - (A * wd + B * z * w) * sinTerm);
  } else if (z <= 1.001) {
    // 临界阻尼：最快无过冲收敛
    const expTerm = Math.exp(-w * h);
    const c2 = v0 + w * x0;
    xNew = target + expTerm * (x0 + c2 * h);
    vNew = expTerm * (v0 - c2 * w * h);
  } else {
    // 过阻尼
    const s = w * Math.sqrt(z * z - 1);
    const r1 = -z * w + s;
    const r2 = -z * w - s;
    const denom = r1 - r2;
    const c1 = (v0 - r2 * x0) / denom;
    const c2 = x0 - c1;
    const e1 = Math.exp(r1 * h);
    const e2 = Math.exp(r2 * h);
    xNew = target + c1 * e1 + c2 * e2;
    vNew = c1 * r1 * e1 + c2 * r2 * e2;
  }

  return {
    value: Number.isFinite(xNew) ? xNew : target,
    velocity: Number.isFinite(vNew) ? vNew : 0
  };
}

export function stepSpringStiffnessDamping(
  value,
  velocity,
  target,
  stiffness,
  damping,
  mass = 1.0,
  dt = 0.016,
  maxDt = MAX_SPRING_DT
) {
  const m = Math.max(0.05, mass || 1.0);
  const k = Math.max(0.5, stiffness || 20);
  const c = Math.max(0.05, damping || 4);
  const omega = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));
  return stepDampedSpring(value, velocity, target, omega, zeta, dt, maxDt);
}

// ============================================================================
// 解析 2-Bone 脚贴地 IK（矢状面 Y-Z，平地零开销/零偏移）
// ============================================================================

/**
 * 给定大腿长 thighLen、小腿长 shinLen、需要抬高脚底的高度 liftHeight（局部单位），
 * 以及当前动作基础角 baseHipRx/baseKneeRx（hipRx < 0 前抬、kneeRx > 0 后屈），
 * 保持脚掌水平步幅 z0 不变，解析求解新的 { hipRx, kneeRx, applied }。
 */
export function solveTwoBoneLegIK(thighLen, shinLen, liftHeight, baseHipRx = 0, baseKneeRx = 0) {
  if (!Number.isFinite(liftHeight) || liftHeight <= 1e-4) {
    return { hipRx: baseHipRx, kneeRx: baseKneeRx, applied: false };
  }

  const L1 = Math.max(0.05, thighLen || 0.26);
  const L2 = Math.max(0.05, shinLen || 0.32);

  // 计算当前姿态下脚掌相对髋关节的矢状面坐标 (z0, y0)
  const y0 = -L1 * Math.cos(baseHipRx) - L2 * Math.cos(baseHipRx + baseKneeRx);
  const z0 = -L1 * Math.sin(baseHipRx) - L2 * Math.sin(baseHipRx + baseKneeRx);
  const h0 = Math.max(0.05, -y0);

  const minReach = Math.abs(L1 - L2) + 0.015;
  const maxReach = L1 + L2 - 0.0005;
  const hTarget = Math.max(minReach, h0 - liftHeight);
  const d = clamp(Math.hypot(z0, hTarget), minReach, maxReach);

  // 目标方向与 -Y 轴的夹角（前向 +Z 为正）
  const phi = Math.atan2(z0, hTarget);
  const cosAlpha = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const cosGamma = clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);

  const alpha = Math.acos(cosAlpha);
  const beta = Math.PI - Math.acos(cosGamma); // 膝盖向后弯曲为正值

  const hipRx = -(phi + alpha);
  const kneeRx = beta;

  return { hipRx, kneeRx, applied: true };
}

// ============================================================================
// 视线注视限幅求解（面向 +Z，+pitch 低头、-pitch 抬头）
// ============================================================================

export function computeClampedGaze(
  fromPos,
  toPos,
  facingYaw,
  maxYaw = GAZE_MAX_YAW,
  maxPitch = GAZE_MAX_PITCH
) {
  const dx = toPos.x - fromPos.x;
  const dy = toPos.y - fromPos.y;
  const dz = toPos.z - fromPos.z;
  const horizDist = Math.hypot(dx, dz);
  if (horizDist < 1e-4) {
    return { yaw: 0, pitch: 0, inRange: false };
  }
  const worldYaw = Math.atan2(dx, dz);
  const relYaw = wrapAngle(worldYaw - facingYaw);
  const rawPitch = -Math.atan2(dy, horizDist);

  // 背后的目标超过 115° 不强行扭头
  if (Math.abs(relYaw) > 2.0) {
    return { yaw: 0, pitch: 0, inRange: false };
  }

  return {
    yaw: clamp(relYaw, -maxYaw, maxYaw),
    pitch: clamp(rawPitch, -maxPitch, maxPitch),
    inRange: true
  };
}

// ============================================================================
// 眨眼状态机（2–6s 随机间隔，~0.12s 闭合，偶发连眨）
// ============================================================================

export function createBlinkState(seed = 1337) {
  const rng = { s: (seed >>> 0) || 1337 };
  const initialWait = 2.0 + nextRand01(rng) * 4.0;
  return {
    rng,
    timer: initialWait,
    isBlinking: false,
    blinkElapsed: 0,
    blinkDuration: 0.12,
    isSecondBlink: false
  };
}

export function stepBlinkState(blinkState, dt) {
  if (!Number.isFinite(dt) || dt <= 0) return blinkState.isBlinking;
  const safeDt = Math.min(dt, 0.25);

  if (blinkState.isBlinking) {
    blinkState.blinkElapsed += safeDt;
    if (blinkState.blinkElapsed >= blinkState.blinkDuration) {
      blinkState.isBlinking = false;
      blinkState.blinkElapsed = 0;
      // 约 18% 概率触发自然连眨
      if (!blinkState.isSecondBlink && nextRand01(blinkState.rng) < 0.18) {
        blinkState.isSecondBlink = true;
        blinkState.timer = 0.13 + nextRand01(blinkState.rng) * 0.08;
      } else {
        blinkState.isSecondBlink = false;
        blinkState.timer = 2.0 + nextRand01(blinkState.rng) * 4.0;
      }
    }
  } else {
    blinkState.timer -= safeDt;
    if (blinkState.timer <= 0) {
      blinkState.isBlinking = true;
      blinkState.blinkElapsed = 0;
      blinkState.blinkDuration = 0.105 + nextRand01(blinkState.rng) * 0.03;
    }
  }
  return blinkState.isBlinking;
}

// ============================================================================
// 距离 LOD 与视锥裁剪判定
// ============================================================================

export function evaluateVillagerLOD(distSq, inFrustum, frameIndex, staggerSlot = 0) {
  if (!inFrustum) {
    return {
      tier: 'culled',
      shouldUpdate: false,
      showDetail: false,
      runSecondary: false,
      runIK: false,
      runFace: false,
      frameStride: 0
    };
  }
  if (distSq <= LOD_MID_DIST_SQ) {
    return {
      tier: 0,
      shouldUpdate: true,
      showDetail: true,
      runSecondary: true,
      runIK: true,
      runFace: true,
      frameStride: 1
    };
  }
  if (distSq <= LOD_FAR_DIST_SQ) {
    return {
      tier: 1,
      shouldUpdate: ((frameIndex + staggerSlot) % 2) === 0,
      showDetail: false,
      runSecondary: false,
      runIK: false,
      runFace: true,
      frameStride: 2
    };
  }
  return {
    tier: 2,
    shouldUpdate: ((frameIndex + staggerSlot) % 4) === 0,
    showDetail: false,
    runSecondary: false,
    runIK: false,
    runFace: false,
    frameStride: 4
  };
}

// ============================================================================
// 姿态结构辅助与 Crossfade 混合
// ============================================================================

export function createEmptyPose() {
  const pose = {
    bodyX: 0,
    bodyY: 0,
    torsoScaleY: 1
  };
  for (let i = 0; i < JOINT_NAMES.length; i++) {
    pose[JOINT_NAMES[i]] = { x: 0, y: 0, z: 0 };
  }
  return pose;
}

export function copyPose(src, dst = createEmptyPose()) {
  dst.bodyX = src.bodyX;
  dst.bodyY = src.bodyY;
  dst.torsoScaleY = src.torsoScaleY;
  for (let i = 0; i < JOINT_NAMES.length; i++) {
    const name = JOINT_NAMES[i];
    const s = src[name];
    const d = dst[name];
    d.x = s.x;
    d.y = s.y;
    d.z = s.z;
  }
  return dst;
}

export function blendPose(poseA, poseB, alpha, out = createEmptyPose()) {
  const t = clamp(alpha, 0, 1);
  out.bodyX = lerp(poseA.bodyX, poseB.bodyX, t);
  out.bodyY = lerp(poseA.bodyY, poseB.bodyY, t);
  out.torsoScaleY = lerp(poseA.torsoScaleY, poseB.torsoScaleY, t);
  for (let i = 0; i < JOINT_NAMES.length; i++) {
    const name = JOINT_NAMES[i];
    const a = poseA[name];
    const b = poseB[name];
    const o = out[name];
    o.x = lerp(a.x, b.x, t);
    o.y = lerp(a.y, b.y, t);
    o.z = lerp(a.z, b.z, t);
  }
  return out;
}

function setJ(pose, name, x, y, z) {
  const j = pose[name];
  j.x = x;
  j.y = y;
  j.z = z;
}

// ============================================================================
// 非对称农作发力曲线（含蓄力预备与收势余震）
// ============================================================================

/**
 * 非对称农作发力曲线：
 * - 0.00..0.10 蓄力预备下沉（anticipation）
 * - 0.06..0.62 蓄力上扬并带短暂顶点悬停（lift）
 * - 0.62..0.79 干脆加速下劈/落锹（impact）
 * - 0.79..1.00 落地缓冲吸收与阻尼余震回弹（settle + rebound）
 */
export function evalWorkStrikeCycle(u) {
  const t = ((u % 1) + 1) % 1;

  // 蓄力预备：起势前轻微沉肩屈膝
  let anticipation = 0;
  if (t < 0.14) {
    const k = t / 0.14;
    anticipation = Math.sin(k * Math.PI);
  }

  if (t < 0.62) {
    const k = clamp((t - 0.04) / 0.58, 0, 1);
    // 略偏柔和顶点停顿的蓄力上扬
    const lift = 0.5 - 0.5 * Math.cos(Math.PI * Math.pow(k, 0.92));
    return { lift, impact: 0, anticipation, rebound: 0 };
  }

  if (t < 0.80) {
    const k = (t - 0.62) / 0.18;
    const ease = k * k * (3 - 2 * k);
    return { lift: 1 - ease, impact: ease, anticipation: 0, rebound: 0 };
  }

  const k = (t - 0.80) / 0.20;
  const settle = (1 - k) * (1 - k);
  // 落地收势阻尼余震（低幅高频衰减震荡）
  const rebound = Math.sin(k * Math.PI * 2.1) * Math.exp(-k * 3.4) * 0.22;
  return { lift: 0, impact: settle, anticipation: 0, rebound };
}

// ============================================================================
// 分层动作目标姿态评估（纯函数，支持外部直接测试）
// ============================================================================

export function evalIdleTargetPose(timeSec, phaseOffset, personality, outPose = createEmptyPose()) {
  const t = timeSec * personality.tempo + phaseOffset;
  const amp = personality.amplitude;
  const seed = personality.noiseSeed;

  // 使用 C2 Value Noise 替代单调纯正弦，形成自然停顿与呼吸感交谈
  const talkNoise = 0.5 + 0.5 * fbmNoise1D(t * 0.42, seed + 11);
  const talkGate = smoothstep(0.46, 0.88, talkNoise);
  const gestureWave = fbmNoise1D(t * 2.4, seed + 23) * talkGate * amp;
  const headDriftY = fbmNoise1D(t * 0.35, seed + 37) * 0.26 * amp;
  const headDriftX = fbmNoise1D(t * 0.62, seed + 41) * 0.055;
  const headDriftZ = fbmNoise1D(t * 0.41, seed + 59) * 0.048;

  outPose.bodyX = 0;
  outPose.bodyY = -0.006;
  outPose.torsoScaleY = 1;

  setJ(outPose, 'bodyRoot', 0, fbmNoise1D(t * 0.30, seed + 3) * 0.055, 0);
  setJ(
    outPose,
    'torsoPivot',
    0.024 + personality.postureTiltX,
    fbmNoise1D(t * 0.32, seed + 7) * 0.065 + personality.handedness * 0.35,
    fbmNoise1D(t * 0.38, seed + 13) * 0.024 + personality.postureTiltZ
  );

  // 非对称放松站姿（一脚微前、膝盖微松）
  setJ(outPose, 'leftLeg', -0.07, 0, 0);
  setJ(outPose, 'rightLeg', 0.06, 0, 0);
  setJ(outPose, 'leftKnee', 0.09, 0, 0);
  setJ(outPose, 'rightKnee', 0.06, 0, 0);

  // 自然微屈双臂 + 偶发交谈抬手
  setJ(outPose, 'leftArm', -0.06 - talkGate * 0.22 * amp + gestureWave * 0.16, 0, 0.14);
  setJ(outPose, 'leftElbow', -0.28 - talkGate * 0.42 * amp + gestureWave * 0.18, 0, 0);

  const rightMicro = fbmNoise1D(t * 0.58, seed + 71) * 0.06 * amp;
  setJ(outPose, 'rightArm', -0.08 + rightMicro - talkGate * 0.06, 0, -0.14);
  setJ(outPose, 'rightElbow', -0.30 + rightMicro * 1.1 - talkGate * 0.10, 0, 0);

  setJ(
    outPose,
    'headGroup',
    0.028 + headDriftX + gestureWave * 0.05,
    headDriftY + personality.gazeYawBias,
    headDriftZ
  );

  return {
    pose: outPose,
    talkIntensity: talkGate,
    effortIntensity: 0,
    weightShiftScale: 1.0,
    impactKind: null,
    impactSignal: 0,
    impactCycle: 0
  };
}

export function evalClipboardTargetPose(timeSec, phaseOffset, personality, outPose = createEmptyPose()) {
  const t = timeSec * personality.tempo + phaseOffset;
  const amp = personality.amplitude;
  const seed = personality.noiseSeed;

  const writeBurst = smoothstep(0.15, 0.75, 0.5 + 0.5 * fbmNoise1D(t * 0.78, seed + 19));
  const writeTick = Math.sin(t * 4.8) * writeBurst * amp;
  // 抬头看苗 vs 低头记录（平滑噪声驱动的自然观察节奏）
  const lookUp = clamp(fbmNoise1D(t * 0.55, seed + 29) * 1.15, -1, 1);

  outPose.bodyX = 0;
  outPose.bodyY = -0.008;
  outPose.torsoScaleY = 1;

  setJ(outPose, 'bodyRoot', 0, fbmNoise1D(t * 0.36, seed + 5) * 0.055, 0);
  setJ(
    outPose,
    'torsoPivot',
    0.058 + personality.postureTiltX * 0.7,
    fbmNoise1D(t * 0.44, seed + 9) * 0.085,
    0.015 + personality.postureTiltZ * 0.6
  );

  setJ(outPose, 'leftLeg', -0.07, 0, 0);
  setJ(outPose, 'rightLeg', 0.06, 0, 0);
  setJ(outPose, 'leftKnee', 0.09, 0, 0);
  setJ(outPose, 'rightKnee', 0.07, 0, 0);

  // 右臂稳托红皮本
  setJ(outPose, 'rightArm', -0.46 + fbmNoise1D(t * 0.9, seed + 33) * 0.025, 0.12, -0.06);
  setJ(outPose, 'rightElbow', -0.84 + fbmNoise1D(t * 1.1, seed + 47) * 0.04, 0.15, 0);

  // 左手执笔点写
  setJ(outPose, 'leftArm', -0.54 + writeTick * 0.075, -0.18, -0.26);
  setJ(outPose, 'leftElbow', -0.76 + writeTick * 0.125, -0.22, 0);

  // 视线在红皮本（低头偏右）与田间作物（抬头扫视）间自然切换
  const lookDownWeight = clamp(0.5 - lookUp * 0.5, 0, 1);
  const headPitch = lerp(-0.02, 0.25, lookDownWeight);
  const headYaw = lerp(fbmNoise1D(t * 0.48, seed + 61) * 0.30, -0.10, lookDownWeight * 0.7);
  setJ(outPose, 'headGroup', headPitch, headYaw, fbmNoise1D(t * 0.42, seed + 67) * 0.04);

  return {
    pose: outPose,
    talkIntensity: 0,
    effortIntensity: writeBurst * lookDownWeight,
    weightShiftScale: 0.7,
    impactKind: null,
    impactSignal: 0,
    impactCycle: 0
  };
}

export function evalSickleTargetPose(timeSec, phaseOffset, personality, outPose = createEmptyPose()) {
  const ph = timeSec * 2.85 * personality.tempo + phaseOffset;
  const amp = personality.amplitude;
  const seed = personality.noiseSeed;

  const sweep = Math.sin(ph);
  const cutAccel = (Math.pow(Math.max(0, sweep), 1.65) - Math.pow(Math.max(0, -sweep), 1.2)) * amp;
  // 蓄力预备与收势微震
  const followShake = Math.sin(ph * 2.0) * Math.max(0, sweep) * 0.035;
  const organicMod = 1 + fbmNoise1D(timeSec * 0.65, seed + 83) * 0.08;

  outPose.bodyX = 0;
  outPose.bodyY = -0.062 + Math.cos(ph) * 0.011;
  outPose.torsoScaleY = 1;

  setJ(outPose, 'bodyRoot', 0, cutAccel * 0.065, 0);
  setJ(
    outPose,
    'torsoPivot',
    0.34 + Math.max(0, cutAccel) * 0.085 + personality.postureTiltX * 0.5,
    -0.12 + cutAccel * 0.35 * organicMod + personality.handedness * 0.4,
    cutAccel * 0.062
  );

  setJ(outPose, 'leftLeg', -0.22 - Math.max(0, cutAccel) * 0.03, 0, 0);
  setJ(outPose, 'rightLeg', 0.14 - Math.max(0, cutAccel) * 0.02, 0, 0);
  setJ(outPose, 'leftKnee', 0.36 + Math.max(0, cutAccel) * 0.05, 0, 0);
  setJ(outPose, 'rightKnee', 0.26 + Math.max(0, cutAccel) * 0.04, 0, 0);

  setJ(outPose, 'rightArm', -0.60 + cutAccel * 0.22 + followShake, -0.22 + cutAccel * 0.62, -0.18);
  setJ(outPose, 'rightElbow', -0.50 - cutAccel * 0.21 + followShake * 1.2, 0.12, 0);

  setJ(outPose, 'leftArm', -0.72 - cutAccel * 0.16, 0.12, -0.18);
  setJ(outPose, 'leftElbow', -0.56 + cutAccel * 0.16, -0.14, 0);

  // 农忙视线：紧盯镰刀与麦穗弧线
  setJ(
    outPose,
    'headGroup',
    0.18 + Math.max(0, cutAccel) * 0.06,
    cutAccel * 0.24 + personality.gazeYawBias * 0.5,
    -cutAccel * 0.05
  );

  return {
    pose: outPose,
    talkIntensity: 0,
    effortIntensity: clamp(Math.max(0, sweep), 0, 1),
    weightShiftScale: 0.35,
    impactKind: 'chaff',
    impactSignal: Math.max(0, sweep),
    impactCycle: Math.floor(ph / (Math.PI * 2) - 0.22)
  };
}

export function evalCarryTargetPose(timeSec, phaseOffset, personality, outPose = createEmptyPose()) {
  const ph = timeSec * 2.1 * personality.tempo + phaseOffset;
  const amp = personality.amplitude;
  const seed = personality.noiseSeed;

  const sway = (Math.sin(ph) * 0.72 + fbmNoise1D(timeSec * 0.85, seed + 91) * 0.28) * amp;

  outPose.bodyX = 0;
  outPose.bodyY = -0.014 - Math.abs(sway) * 0.015;
  outPose.torsoScaleY = 1;

  setJ(outPose, 'bodyRoot', 0, sway * 0.08, 0);
  setJ(
    outPose,
    'torsoPivot',
    0.07 + Math.max(0, sway) * 0.04 + personality.postureTiltX * 0.6,
    sway * 0.12,
    0.055 + sway * 0.045 + personality.postureTiltZ * 0.5
  );

  setJ(outPose, 'leftLeg', -0.09 + sway * 0.05, 0, 0);
  setJ(outPose, 'rightLeg', 0.08 - sway * 0.05, 0, 0);
  setJ(outPose, 'leftKnee', 0.12 + Math.abs(sway) * 0.05, 0, 0);
  setJ(outPose, 'rightKnee', 0.10 + Math.abs(sway) * 0.05, 0, 0);

  setJ(outPose, 'rightArm', -0.14 + sway * 0.10, 0, -0.16);
  setJ(outPose, 'rightElbow', -0.36 + sway * 0.07, 0, 0);

  setJ(outPose, 'leftArm', -0.10 - sway * 0.14, 0, 0.20 + sway * 0.04);
  setJ(outPose, 'leftElbow', -0.42 - sway * 0.09, 0, 0);

  setJ(
    outPose,
    'headGroup',
    0.045 + fbmNoise1D(timeSec * 0.75, seed + 101) * 0.05,
    fbmNoise1D(timeSec * 0.45, seed + 107) * 0.28 + personality.gazeYawBias,
    -sway * 0.04
  );

  return {
    pose: outPose,
    talkIntensity: 0,
    effortIntensity: clamp(Math.abs(sway) * 0.45, 0, 0.5),
    weightShiftScale: 0.65,
    impactKind: null,
    impactSignal: Math.max(0, Math.sin(ph)),
    impactCycle: Math.floor(ph / (Math.PI * 2) - 0.22)
  };
}

export function evalStrikeTargetPose(timeSec, phaseOffset, personality, tool, outPose = createEmptyPose()) {
  const amp = personality.amplitude;
  const seed = personality.noiseSeed;
  const isShovel = tool === 'shovel';
  const baseFreq = isShovel ? 0.62 : 0.66;
  const u = timeSec * baseFreq * personality.tempo + phaseOffset * 0.19;
  const { lift, impact, anticipation, rebound } = evalWorkStrikeCycle(u);

  const l = lift * amp;
  const imp = impact * amp;
  const ant = anticipation * amp;
  const reb = rebound * amp;
  const hand = personality.handedness;

  // 锹与锄的细微动作差异：铁锹略低、前推更沉；铁锄高举弧度更大
  const shovelLiftMul = isShovel ? 0.84 : 1.0;
  const shovelPitchBias = isShovel ? 0.06 : 0;

  outPose.bodyX = 0;
  outPose.bodyY = -0.014 - ant * 0.016 - imp * 0.048 - Math.max(0, reb) * 0.018;
  outPose.torsoScaleY = 1;

  setJ(
    outPose,
    'bodyRoot',
    0,
    -0.05 + l * 0.062 - imp * 0.042 + hand * 0.4,
    0
  );
  setJ(
    outPose,
    'torsoPivot',
    0.14 + shovelPitchBias + ant * 0.05 - l * 0.16 * shovelLiftMul + imp * 0.30 + reb * 0.10 + personality.postureTiltX * 0.5,
    -0.14 + l * 0.21 - imp * 0.16 + hand * 0.5,
    -0.04 + l * 0.06 + personality.postureTiltZ * 0.4
  );

  // 前后错步扎实下盘 + 预备微蹲 + 落锄缓冲屈膝
  const kneeBoost = ant * 0.06 + imp * 0.24 + Math.max(0, reb) * 0.08;
  setJ(outPose, 'leftLeg', -0.14 - imp * 0.11 - ant * 0.03, 0, 0);
  setJ(outPose, 'rightLeg', 0.12 - imp * 0.05 - ant * 0.02, 0, 0);
  setJ(outPose, 'leftKnee', 0.15 + kneeBoost, 0, 0);
  setJ(outPose, 'rightKnee', 0.12 + kneeBoost * 0.88, 0, 0);

  // 右臂主力举锄/锹 + 左臂扶柄协同 + 落点震颤回弹
  setJ(
    outPose,
    'rightArm',
    -0.56 + ant * 0.10 - l * 0.82 * shovelLiftMul + imp * 0.72 + reb * 0.26,
    0.12 + hand * 0.3,
    -0.12 + imp * 0.08
  );
  setJ(
    outPose,
    'rightElbow',
    -0.44 + ant * 0.08 - l * 0.52 * shovelLiftMul + imp * 0.36 + reb * 0.22,
    0.08,
    0
  );

  setJ(
    outPose,
    'leftArm',
    -0.48 + ant * 0.08 - l * 0.66 * shovelLiftMul + imp * 0.58 + reb * 0.20,
    -0.22,
    -0.34
  );
  setJ(
    outPose,
    'leftElbow',
    -0.42 + ant * 0.06 - l * 0.42 * shovelLiftMul + imp * 0.26 + reb * 0.18,
    -0.24,
    0
  );

  // 视线随农具轨迹：上举微抬眼、落锄紧盯土块落点
  const microScan = fbmNoise1D(timeSec * 0.7, seed + 113) * 0.04;
  setJ(
    outPose,
    'headGroup',
    0.12 - l * 0.11 + imp * 0.19 + reb * 0.06,
    0.08 - l * 0.08 + imp * 0.06 + microScan,
    0
  );

  return {
    pose: outPose,
    talkIntensity: 0,
    effortIntensity: clamp(imp * 1.05 + (l > 0.75 ? (l - 0.75) * 1.4 : 0), 0, 1),
    weightShiftScale: 0.25,
    impactKind: 'dirt',
    impactSignal: impact,
    impactCycle: Math.floor(u - 0.78)
  };
}

const DEFAULT_WALK_PERSONALITY = {
  tempo: 1.0,
  amplitude: 1.0,
  postureTiltX: 0,
  postureTiltZ: 0,
  noiseSeed: 0
};

/**
 * 程序化行走步态目标姿态：
 * - 自然对侧摆臂（左腿前迈时右臂前摆，右腿前迈时左臂前摆）
 * - 迈步腿屈膝提腿 + 支撑腿微屈缓冲（kneeRx 始终 ≥ 0.04，绝不反弯）
 * - 躯干轻微前倾 + 骨盆/肩部反相微扭转 + 双倍步频骨盆起伏（脚踏实地感）
 * - 自然驱动既有重叠弹簧与次级弹簧（辫子/衣摆/领巾/提桶随步伐惯性摆动）
 */
export function evalWalkTargetPose(timeSec, personality = DEFAULT_WALK_PERSONALITY, phaseOffset = 0, outPose = createEmptyPose()) {
  const pers = personality || DEFAULT_WALK_PERSONALITY;
  const tempo = Number.isFinite(pers.tempo) ? pers.tempo : 1.0;
  const amp = Number.isFinite(pers.amplitude) ? pers.amplitude : 1.0;
  const seed = Number.isFinite(pers.noiseSeed) ? pers.noiseSeed : 0;
  const tiltX = Number.isFinite(pers.postureTiltX) ? pers.postureTiltX : 0;
  const tiltZ = Number.isFinite(pers.postureTiltZ) ? pers.postureTiltZ : 0;

  // ~6.4 rad/s 对应 ~1.02 完整双步周期/秒（~2.04 步/秒 × ~0.66m 步幅 ≈ 1.35 m/s，防滑冰）
  const ph = timeSec * 6.4 * tempo + phaseOffset;
  const s = Math.sin(ph);
  const c2 = Math.cos(2 * ph);

  // 摆动腿在迈步通过中点时达到最大屈膝，支撑腿保留轻微缓冲屈膝
  const leftSwingKnee = Math.max(0, Math.cos(ph - 0.35));
  const rightSwingKnee = Math.max(0, -Math.cos(ph - 0.35));

  outPose.bodyX = 0;
  // 双倍步频骨盆起伏：跨步最低、单腿支撑中点略抬，整体略下沉确保双脚贴地
  outPose.bodyY = -0.018 + c2 * 0.026 * amp;
  outPose.torsoScaleY = 1;

  setJ(outPose, 'bodyRoot', 0, s * 0.085 * amp, -s * 0.032 * amp);
  setJ(
    outPose,
    'torsoPivot',
    0.085 + 0.018 * c2 + tiltX * 0.5,
    -s * 0.11 * amp,
    s * 0.036 * amp + tiltZ * 0.4
  );

  // 双腿交替摆动（hipRx < 0 前抬，kneeRx > 0 后屈）
  setJ(outPose, 'leftLeg', -0.44 * amp * s - 0.03, 0, 0);
  setJ(outPose, 'rightLeg', 0.44 * amp * s - 0.03, 0, 0);
  setJ(outPose, 'leftKnee', 0.06 + leftSwingKnee * 0.56 * amp, 0, 0);
  setJ(outPose, 'rightKnee', 0.06 + rightSwingKnee * 0.56 * amp, 0, 0);

  // 对侧自然摆臂（s > 0 左腿前迈 -> 右臂前摆 rightArm.x < 0、左臂后摆 leftArm.x > 0）
  setJ(outPose, 'rightArm', -0.08 - 0.38 * amp * s, 0, -0.13);
  setJ(outPose, 'rightElbow', -0.26 - Math.max(0, s) * 0.32 * amp, 0, 0);
  setJ(outPose, 'leftArm', -0.08 + 0.38 * amp * s, 0, 0.13);
  setJ(outPose, 'leftElbow', -0.26 - Math.max(0, -s) * 0.32 * amp, 0, 0);

  // 头部轻微稳像并带自然扫视
  const headLook = fbmNoise1D(timeSec * 0.45, seed + 149) * 0.08;
  setJ(outPose, 'headGroup', -0.035 - 0.015 * c2, s * 0.035 + headLook, -s * 0.018);

  return {
    pose: outPose,
    talkIntensity: 0,
    effortIntensity: 0.22,
    weightShiftScale: 0.0,
    impactKind: null,
    impactSignal: 0,
    impactCycle: 0
  };
}

/**
 * 统一目标姿态入口
 */
export function evaluateActionTargetPose(rig, timeSec, phaseOffset, personality, outPose = createEmptyPose(), modeOverride = null) {
  const mode = modeOverride || rig.mode;
  if (mode === 'walk') {
    return evalWalkTargetPose(timeSec, personality, phaseOffset, outPose);
  }
  if (mode === 'idle') {
    return evalIdleTargetPose(timeSec, phaseOffset, personality, outPose);
  }
  if (rig.tool === 'clipboard') {
    return evalClipboardTargetPose(timeSec, phaseOffset, personality, outPose);
  }
  if (rig.tool === 'sickle') {
    return evalSickleTargetPose(timeSec, phaseOffset, personality, outPose);
  }
  if (rig.tool === 'bucket' || rig.tool === 'basket') {
    const res = evalCarryTargetPose(timeSec, phaseOffset, personality, outPose);
    if (rig.tool === 'bucket') {
      res.impactKind = 'water';
    }
    return res;
  }
  return evalStrikeTargetPose(timeSec, phaseOffset, personality, rig.tool, outPose);
}

/**
 * 叠加程序化微动层：
 * - 胸肩呼吸起伏
 * - 缓慢重心左右切换（双腿外展角精确补偿，彻底避免鞋底滑动）
 * - 极轻 1D Value Noise 活体微动
 */
export function applyProceduralMicroMotion(pose, timeSec, phaseOffset, personality, weightShiftScale = 1.0) {
  const seed = personality.noiseSeed;

  // 1. 自然胸肩呼吸起伏（叠加轻度噪声打破机械等幅）
  const breathMod = 0.85 + 0.15 * valueNoise1D(timeSec * 0.22, seed + 211);
  const breath = Math.sin(timeSec * personality.breathRate + phaseOffset) * breathMod;
  pose.torsoScaleY = 1 + breath * 0.013;
  pose.bodyY -= breath * 0.0018;
  pose.torsoPivot.x += breath * 0.012;
  pose.leftArm.z += breath * 0.014;
  pose.rightArm.z -= breath * 0.014;

  // 2. 缓慢重心左右切换（带双腿精确角补偿，脚底严格贴地不滑冰）
  const shiftRaw = fbmNoise1D(timeSec * personality.weightShiftRate, seed + 131);
  const shift = shiftRaw * weightShiftScale;
  const maxBodyX = 0.0085;
  const bodyX = shift * maxBodyX;
  pose.bodyX = bodyX;
  // 髋高约 0.58m：旋转腿绕 Z 轴 -asin(bodyX / 0.58) 保持鞋底 X 坐标不动
  const legCompZ = -Math.asin(clamp(bodyX / 0.58, -0.04, 0.04));
  pose.leftLeg.z += legCompZ;
  pose.rightLeg.z += legCompZ;
  // 承重腿微直、非承重腿微松
  pose.leftKnee.x = Math.max(0, pose.leftKnee.x - shift * 0.032);
  pose.rightKnee.x = Math.max(0, pose.rightKnee.x + shift * 0.032);
  // 骨盆与脊柱对侧微平衡
  pose.torsoPivot.z -= shift * 0.018;
  pose.bodyRoot.y += shift * 0.022;

  // 3. 活体极微噪声扰动（防止任何静止帧完全凝固）
  const microTorsoY = valueNoise1D(timeSec * 0.45, seed + 173) * 0.014;
  const microHeadX = valueNoise1D(timeSec * 0.72, seed + 191) * 0.016;
  pose.torsoPivot.y += microTorsoY;
  pose.headGroup.x += microHeadX;
}

// ============================================================================
// 主动画控制器类 VillagerAnimator
// ============================================================================

const SPRING_PARAMS = {
  headGroup: { omega: 9.5, zeta: 0.74 },
  leftArm: { omega: 13.5, zeta: 0.76 },
  leftElbow: { omega: 15.0, zeta: 0.70 },
  rightArm: { omega: 13.5, zeta: 0.76 },
  rightElbow: { omega: 15.0, zeta: 0.70 }
};

function createJointSpring3(x = 0, y = 0, z = 0) {
  return { x, vx: 0, y, vy: 0, z, vz: 0 };
}

function getSecondaryGravityCompliance(kind) {
  switch (kind) {
    case 'hang':
      return 0.85;
    case 'bag':
      return 0.72;
    case 'braid':
      return 0.58;
    case 'tail':
    case 'cord':
      return 0.52;
    case 'hem':
      return 0.42;
    default:
      return 0.5;
  }
}

// ============================================================================
// 通勤路径采样与状态机辅助（零每帧 GC 分配）
// ============================================================================

function computeCommutePathSig(path) {
  const n = path.length;
  const p0 = path[0];
  const pn = path[n - 1];
  const pm = path[n >> 1];
  return `${n}:${Math.round(p0.x * 4)},${Math.round(p0.z * 4)}->${Math.round(pm.x * 4)},${Math.round(pm.z * 4)}->${Math.round(pn.x * 4)},${Math.round(pn.z * 4)}`;
}

function sampleCommutePolyline(path, cumLens, totalLen, dist, dirSign, outSample) {
  const n = path.length;
  const d = clamp(dist, 0, totalLen);

  let segIdx = 0;
  for (let i = 0; i < n - 1; i++) {
    if (d <= cumLens[i + 1] || i === n - 2) {
      segIdx = i;
      break;
    }
  }

  const a = path[segIdx];
  const b = path[segIdx + 1];
  const segLen = Math.max(1e-5, cumLens[segIdx + 1] - cumLens[segIdx]);
  const frac = clamp((d - cumLens[segIdx]) / segLen, 0, 1);

  outSample.x = a.x + (b.x - a.x) * frac;
  outSample.z = a.z + (b.z - a.z) * frac;
  outSample.progress = totalLen > 1e-5 ? d / totalLen : 1;

  let dx = ((b.x - a.x) / segLen) * dirSign;
  let dz = ((b.z - a.z) / segLen) * dirSign;

  // 在路网拐角 ±0.45m 范围内提前轻柔混入下一段切向，过弯丝滑自然
  const cornerLook = 0.45;
  if (dirSign > 0 && segIdx + 1 < n - 1) {
    const rem = cumLens[segIdx + 1] - d;
    if (rem < cornerLook) {
      const c = path[segIdx + 2];
      const nextLen = Math.max(1e-5, cumLens[segIdx + 2] - cumLens[segIdx + 1]);
      const ndx = (c.x - b.x) / nextLen;
      const ndz = (c.z - b.z) / nextLen;
      const w = (1 - rem / cornerLook) * 0.5;
      dx = dx * (1 - w) + ndx * w;
      dz = dz * (1 - w) + ndz * w;
    }
  } else if (dirSign < 0 && segIdx > 0) {
    const rem = d - cumLens[segIdx];
    if (rem < cornerLook) {
      const prev = path[segIdx - 1];
      const prevLen = Math.max(1e-5, cumLens[segIdx] - cumLens[segIdx - 1]);
      const ndx = (prev.x - a.x) / prevLen;
      const ndz = (prev.z - a.z) / prevLen;
      const w = (1 - rem / cornerLook) * 0.5;
      dx = dx * (1 - w) + ndx * w;
      dz = dz * (1 - w) + ndz * w;
    }
  }

  const len = Math.hypot(dx, dz);
  if (len > 1e-5) {
    outSample.dirX = dx / len;
    outSample.dirZ = dz / len;
  } else {
    outSample.dirX = 0;
    outSample.dirZ = 1;
  }
  return outSample;
}

function buildCommuteRuntime(fig, commute, villagerId, personality, timeSec) {
  if (!commute || !Array.isArray(commute.path) || commute.path.length < 2) return null;
  const path = commute.path;
  const n = path.length;
  const cumLens = new Array(n);
  cumLens[0] = 0;
  for (let i = 1; i < n; i++) {
    const dx = path[i].x - path[i - 1].x;
    const dz = path[i].z - path[i - 1].z;
    cumLens[i] = cumLens[i - 1] + Math.hypot(dx, dz);
  }
  const totalLen = cumLens[n - 1];
  if (!Number.isFinite(totalLen) || totalLen < 0.25) return null;

  const sig = computeCommutePathSig(path);
  const seed = hashString(`${villagerId || 'v'}:${sig}`);
  const rng = { s: seed || 7919 };
  const rCycle = nextRand01(rng);
  const rDwell = nextRand01(rng);
  const rInit = nextRand01(rng);
  const rFrac = nextRand01(rng);

  const workInterval = Number.isFinite(commute.cycleDuration) && commute.cycleDuration > 0
    ? commute.cycleDuration
    : lerp(COMMUTE_MIN_CYCLE, COMMUTE_MAX_CYCLE, rCycle);
  const homeDwell = Number.isFinite(commute.homeDwell) && commute.homeDwell > 0
    ? commute.homeDwell
    : lerp(2.5, 4.5, rDwell);
  const baseSpeed = Number.isFinite(commute.speed) && commute.speed > 0
    ? commute.speed
    : DEFAULT_WALK_SPEED;
  const speed = baseSpeed * (personality?.tempo || 1.0);
  const baseRotY = Number.isFinite(fig.userData?.baseRotY) ? fig.userData.baseRotY : (fig.rotation?.y || 0);

  let phase = 'working';
  let dist = totalLen;
  let timer = lerp(4.5, workInterval, rFrac);
  let localYaw = baseRotY;
  let restoredFromCache = false;

  // 若跨场景重建且路径未变，优先恢复上次通勤进度
  if (villagerId && !commute.initialPhase) {
    const cached = _commuteCache.get(villagerId);
    if (
      cached &&
      cached.sig === sig &&
      timeSec - cached.time <= COMMUTE_CACHE_TTL &&
      timeSec >= cached.time - 0.1
    ) {
      phase = cached.phase;
      dist = clamp(cached.dist, 0, totalLen);
      timer = cached.timer;
      localYaw = cached.localYaw;
      restoredFromCache = true;
    }
  }

  if (!restoredFromCache) {
    if (commute.initialPhase) {
      phase = commute.initialPhase;
      const initProg = Number.isFinite(commute.initialProgress)
        ? clamp(commute.initialProgress, 0, 1)
        : (phase === 'inbound' ? 0 : phase === 'at_home' ? 0 : 1);
      dist = totalLen * initProg;
      if (Number.isFinite(commute.initialTimer)) {
        timer = Math.max(0, commute.initialTimer);
      } else {
        timer = phase === 'at_home' ? homeDwell : workInterval;
      }
    } else if (rInit < 0.34) {
      // 约 1/3 社员开局正在沿路赶往岗位（35%~75% 进度），村道即刻鲜活
      phase = 'inbound';
      dist = totalLen * lerp(0.35, 0.75, rFrac);
      timer = workInterval;
    }
  }

  // 若初始处于行走段，初始化朝向为路径切向
  if (!restoredFromCache && (phase === 'inbound' || phase === 'outbound')) {
    const parentRotY = commute.parentWorld?.rotY ?? fig.parent?.rotation?.y ?? 0;
    const tmp = { x: 0, z: 0, dirX: 0, dirZ: 1, progress: 0 };
    sampleCommutePolyline(path, cumLens, totalLen, dist, phase === 'inbound' ? 1 : -1, tmp);
    localYaw = wrapAngle(Math.atan2(tmp.dirX, tmp.dirZ) - parentRotY);
  }

  return {
    path,
    cumLens,
    totalLen,
    sig,
    speed,
    workInterval,
    homeDwell,
    walkGroundOffset: Number.isFinite(commute.walkGroundOffset) ? commute.walkGroundOffset : 0.04,
    homeYOffset: Number.isFinite(commute.homeYOffset) ? commute.homeYOffset : 0.08,
    phase,
    dist,
    timer,
    localYaw
  };
}

export class VillagerAnimator {
  constructor() {
    this._states = new WeakMap();
    this._frameIndex = 0;
    this._lastPruneTime = 0;

    // 复用临时数学对象，避免每帧 GC
    this._frustum = new THREE.Frustum();
    this._projScreenMatrix = new THREE.Matrix4();
    this._tmpSphere = new THREE.Sphere();
    this._tmpVecA = new THREE.Vector3();
    this._tmpVecB = new THREE.Vector3();
    this._tmpVecC = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpCamPos = new THREE.Vector3();
    this._scratchTargetPose = createEmptyPose();
    this._scratchBlendedPose = createEmptyPose();
    this._scratchWalkSample = { x: 0, z: 0, dirX: 0, dirZ: 1, progress: 0 };

    // 复用闲聊注视位置缓存
    this._idlePool = [];
    this._idlePoolCount = 0;
  }

  /**
   * 清理过期跨重建姿态缓存（可选在 scene rebuild 时调用）
   */
  prunePoseCache(nowSec) {
    if (!Number.isFinite(nowSec)) return;
    for (const [id, entry] of _poseCache.entries()) {
      if (nowSec - entry.time > CROSSFADE_CACHE_TTL || nowSec < entry.time - 1.0) {
        _poseCache.delete(id);
      }
    }
    if (_poseCache.size > 400) {
      let toDrop = _poseCache.size - 300;
      for (const key of _poseCache.keys()) {
        _poseCache.delete(key);
        if (--toDrop <= 0) break;
      }
    }
    for (const [id, entry] of _commuteCache.entries()) {
      if (nowSec - entry.time > COMMUTE_CACHE_TTL || nowSec < entry.time - 1.0) {
        _commuteCache.delete(id);
      }
    }
    if (_commuteCache.size > 400) {
      let toDrop = _commuteCache.size - 300;
      for (const key of _commuteCache.keys()) {
        _commuteCache.delete(key);
        if (--toDrop <= 0) break;
      }
    }
  }

  _getOrCreateState(fig, rig, timeSec, index) {
    let st = this._states.get(fig);
    if (st) {
      if (fig.userData?.commute !== st.commuteRef) {
        st.commuteRef = fig.userData?.commute || null;
        st.commute = st.commuteRef
          ? buildCommuteRuntime(fig, st.commuteRef, st.villagerId, st.personality, timeSec)
          : null;
      }
      return st;
    }

    const villagerId = fig.userData?.villagerId || null;
    const phase = fig.userData?.phase ?? rig.phase ?? 0;
    const personality = createVillagerPersonality(villagerId, phase);

    // 检查模块级姿态缓存，决定是否在场景重建后启动 Crossfade
    let crossfade = null;
    let seedPose = null;
    if (villagerId) {
      const cached = _poseCache.get(villagerId);
      if (cached && timeSec - cached.time <= CROSSFADE_CACHE_TTL && timeSec >= cached.time - 0.1) {
        seedPose = copyPose(cached.pose);
        crossfade = {
          fromPose: seedPose,
          elapsed: 0,
          duration: CROSSFADE_DURATION
        };
      }
    }

    const springs = {};
    for (let i = 0; i < OVERLAP_JOINTS.length; i++) {
      const name = OVERLAP_JOINTS[i];
      const sp = seedPose ? seedPose[name] : null;
      springs[name] = createJointSpring3(sp ? sp.x : 0, sp ? sp.y : 0, sp ? sp.z : 0);
    }

    const commuteRef = fig.userData?.commute || null;
    const commute = commuteRef
      ? buildCommuteRuntime(fig, commuteRef, villagerId, personality, timeSec)
      : null;

    st = {
      villagerId,
      personality,
      staggerSlot: index & 3,
      springsInitialized: !!seedPose,
      hasAppliedOnce: false,
      lastMode: rig.mode,
      lastTool: rig.tool,
      lastUpdateTime: timeSec,
      lastAppliedPose: seedPose ? copyPose(seedPose) : createEmptyPose(),
      crossfade,
      springs,
      blink: createBlinkState(personality.blinkSeed),
      lastBlinkClosed: false,
      currentExpression: rig.face?.baseExpression || null,
      gazeYaw: 0,
      gazePitch: 0,
      prevTorsoYaw: 0,
      prevTorsoPitch: 0,
      detailVisible: true,
      secondaryStates: null,
      secondaryActive: false,
      commuteRef,
      commute,
      workImpactArmed: false,
      lastImpactCycle: null,
      ik: {
        lastSampleTime: -Infinity,
        bodyDrop: 0,
        leftLift: 0,
        rightLift: 0,
        active: false
      }
    };

    this._states.set(fig, st);
    return st;
  }

  _setDetailVisible(rig, state, visible) {
    if (state.detailVisible === visible) return;
    state.detailVisible = visible;
    const detailList = rig.lod?.detail;
    if (!Array.isArray(detailList)) return;
    for (let i = 0; i < detailList.length; i++) {
      const mesh = detailList[i];
      if (mesh) mesh.visible = visible;
    }
  }

  _resetSecondaryToRest(rig, state) {
    if (!state.secondaryActive) return;
    state.secondaryActive = false;
    const secList = rig.secondary;
    if (!Array.isArray(secList) || !state.secondaryStates) return;
    for (let i = 0; i < secList.length; i++) {
      const item = secList[i];
      const ss = state.secondaryStates[i];
      if (!item?.pivot || !ss) continue;
      ss.angX = 0;
      ss.velX = 0;
      ss.angZ = 0;
      ss.velZ = 0;
      ss.hasPrev = false;
      item.pivot.rotation.set(ss.restRot.x, ss.restRot.y, ss.restRot.z);
    }
  }

  _updateFootIKSample(fig, rig, state, timeSec, getTerrainHeight) {
    if (typeof getTerrainHeight !== 'function') {
      state.ik.active = false;
      return;
    }
    if (timeSec - state.ik.lastSampleTime < IK_SAMPLE_INTERVAL && state.ik.lastSampleTime !== -Infinity) {
      return;
    }
    state.ik.lastSampleTime = timeSec;

    let lx, lz, rx, rz;
    const leftMarker = rig.feet?.left;
    const rightMarker = rig.feet?.right;

    if (leftMarker && rightMarker) {
      leftMarker.updateWorldMatrix(true, false);
      rightMarker.updateWorldMatrix(true, false);
      leftMarker.getWorldPosition(this._tmpVecA);
      rightMarker.getWorldPosition(this._tmpVecB);
      lx = this._tmpVecA.x;
      lz = this._tmpVecA.z;
      rx = this._tmpVecB.x;
      rz = this._tmpVecB.z;
    } else {
      // 兼容旧 rig（无 rig.feet 标记）：按站位左右 ±0.092m 采样
      fig.getWorldPosition(this._tmpVecA);
      const e = fig.matrixWorld.elements;
      // 局部 +X 轴世界方向为列 0 (e[0], e[2])
      const xLen = Math.hypot(e[0], e[2]) || 1;
      const ux = e[0] / xLen;
      const uz = e[2] / xLen;
      const hipHalf = 0.092 * (fig.scale?.x || 1);
      lx = this._tmpVecA.x + ux * hipHalf;
      lz = this._tmpVecA.z + uz * hipHalf;
      rx = this._tmpVecA.x - ux * hipHalf;
      rz = this._tmpVecA.z - uz * hipHalf;
    }

    const hL = getTerrainHeight(lx, lz);
    const hR = getTerrainHeight(rx, rz);
    if (!Number.isFinite(hL) || !Number.isFinite(hR)) {
      state.ik.active = false;
      return;
    }

    const diff = hL - hR;
    // 平地短路：零开销、零偏移
    if (Math.abs(diff) < 0.003) {
      state.ik.bodyDrop = 0;
      state.ik.leftLift = 0;
      state.ik.rightLift = 0;
      state.ik.active = false;
      return;
    }

    const scaleY = Math.max(0.5, fig.scale?.y || 1);
    const thigh = rig.legLengths?.thigh ?? 0.26;
    const shin = rig.legLengths?.shin ?? 0.32;
    const maxLift = (thigh + shin) * 0.42;
    const localDiff = clamp(Math.abs(diff) / scaleY, 0, maxLift);

    state.ik.bodyDrop = localDiff * 0.5;
    if (diff > 0) {
      state.ik.leftLift = localDiff;
      state.ik.rightLift = 0;
    } else {
      state.ik.leftLift = 0;
      state.ik.rightLift = localDiff;
    }
    state.ik.active = true;
  }

  _updateSecondarySprings(fig, rig, state, timeSec, dt, torsoPitchVel, torsoYawVel) {
    const secList = rig.secondary;
    if (!Array.isArray(secList) || secList.length === 0) return;

    if (!state.secondaryStates || state.secondaryStates.length !== secList.length) {
      state.secondaryStates = secList.map((item) => {
        const pivot = item?.pivot;
        const rr = pivot?.userData?.restRot;
        const restRot = rr
          ? { x: rr.x || 0, y: rr.y || 0, z: rr.z || 0 }
          : pivot
            ? { x: pivot.rotation.x, y: pivot.rotation.y, z: pivot.rotation.z }
            : { x: 0, y: 0, z: 0 };
        return {
          restRot,
          prevWorldPos: new THREE.Vector3(),
          prevWorldVel: new THREE.Vector3(),
          hasPrev: false,
          angX: 0,
          velX: 0,
          angZ: 0,
          velZ: 0
        };
      });
    }

    state.secondaryActive = true;
    // 确保父骨骼最新旋转已写入 matrixWorld
    fig.updateMatrixWorld(true);

    const safeDt = clamp(dt, 0.001, MAX_SPRING_DT);
    const phase = fig.userData?.phase ?? rig.phase ?? 0;
    const seed = state.personality.noiseSeed;

    for (let i = 0; i < secList.length; i++) {
      const item = secList[i];
      const pivot = item?.pivot;
      const ss = state.secondaryStates[i];
      if (!pivot || !ss) continue;

      const kind = item.kind || 'hang';
      const stiffness = item.stiffness ?? 26;
      const damping = item.damping ?? 4.5;
      const mass = Math.max(0.05, item.mass ?? 1.0);
      const maxAngle = Math.max(0.02, item.maxAngle ?? 0.45);

      // 1. 计算挂点世界空间加速度
      pivot.getWorldPosition(this._tmpVecA);
      let accX = 0;
      let accY = 0;
      let accZ = 0;

      if (ss.hasPrev) {
        const vx = clamp((this._tmpVecA.x - ss.prevWorldPos.x) / safeDt, -5, 5);
        const vy = clamp((this._tmpVecA.y - ss.prevWorldPos.y) / safeDt, -5, 5);
        const vz = clamp((this._tmpVecA.z - ss.prevWorldPos.z) / safeDt, -5, 5);

        accX = clamp((vx - ss.prevWorldVel.x) / safeDt, -22, 22);
        accY = clamp((vy - ss.prevWorldVel.y) / safeDt, -22, 22);
        accZ = clamp((vz - ss.prevWorldVel.z) / safeDt, -22, 22);

        ss.prevWorldVel.set(vx, vy, vz);
      } else {
        ss.prevWorldVel.set(0, 0, 0);
        ss.hasPrev = true;
      }
      ss.prevWorldPos.copy(this._tmpVecA);

      // 2. 变换到父节点局部坐标系，同时计算重力方向
      const parentObj = pivot.parent || fig;
      parentObj.getWorldQuaternion(this._tmpQuat);
      this._tmpQuat.invert();

      // 局部加速度
      this._tmpVecB.set(accX, accY, accZ).applyQuaternion(this._tmpQuat);
      // 局部重力方向 (0, -1, 0)
      this._tmpVecC.set(0, -1, 0).applyQuaternion(this._tmpQuat);

      const gravCompliance = getSecondaryGravityCompliance(kind);
      const downY = Math.max(0.15, -this._tmpVecC.y);
      const gravTargetX = -Math.atan2(this._tmpVecC.z, downY) * gravCompliance;
      const gravTargetZ = Math.atan2(this._tmpVecC.x, downY) * gravCompliance;

      // 惯性加速度摆动：向前加速 (+localAcc.z) 使下垂物向后滞后 (+rx)；向左加速 (+localAcc.x) 使下垂物向右滞后 (-rz)
      const accScale = 0.032 * Math.sqrt(mass);
      const accTargetX = this._tmpVecB.z * accScale - torsoPitchVel * 0.045;
      const accTargetZ = -this._tmpVecB.x * accScale + torsoYawVel * 0.055;

      // 3. 微风扰动：对 tail / cord 明显叠加柔和飘动，braid / hem 轻微飘动
      let windX = 0;
      let windZ = 0;
      if (kind === 'tail' || kind === 'cord') {
        const gust = 0.5 + 0.5 * fbmNoise1D(timeSec * 0.85 + phase * 0.4 + i * 1.3, seed + 307);
        const flutter = fbmNoise1D(timeSec * 2.9 + phase + i * 2.1, seed + 331);
        windX = (0.05 + gust * 0.11 + flutter * 0.065);
        windZ = fbmNoise1D(timeSec * 1.9 + phase * 0.7 + i, seed + 353) * (0.06 + gust * 0.08);
      } else if (kind === 'hem' || kind === 'braid') {
        windX = fbmNoise1D(timeSec * 1.6 + phase + i, seed + 379) * 0.028;
        windZ = fbmNoise1D(timeSec * 1.3 + phase + i * 1.7, seed + 397) * 0.025;
      }

      const targetX = clamp(gravTargetX + accTargetX + windX, -maxAngle, maxAngle);
      const targetZ = clamp(gravTargetZ + accTargetZ + windZ, -maxAngle, maxAngle);

      const resX = stepSpringStiffnessDamping(ss.angX, ss.velX, targetX, stiffness, damping, mass, safeDt);
      const resZ = stepSpringStiffnessDamping(ss.angZ, ss.velZ, targetZ, stiffness, damping, mass, safeDt);

      ss.angX = clamp(resX.value, -maxAngle, maxAngle);
      ss.velX = ss.angX === resX.value ? resX.velocity : 0;
      ss.angZ = clamp(resZ.value, -maxAngle, maxAngle);
      ss.velZ = ss.angZ === resZ.value ? resZ.velocity : 0;

      pivot.rotation.set(ss.restRot.x + ss.angX, ss.restRot.y, ss.restRot.z + ss.angZ);
    }
  }

  _stepCommute(fig, rig, state, timeSec, dt, getTerrainHeight, speedMul = 1.0) {
    const cs = state.commute;
    if (!cs) {
      if (fig.userData?.baseX !== undefined) fig.position.x = fig.userData.baseX;
      if (fig.userData?.baseY !== undefined) fig.position.y = fig.userData.baseY;
      if (fig.userData?.baseZ !== undefined) fig.position.z = fig.userData.baseZ;
      if (fig.userData?.baseRotY !== undefined) fig.rotation.y = fig.userData.baseRotY;
      return rig.mode;
    }

    const commute = state.commuteRef;
    const prevPhase = cs.phase;
    const stepDist = cs.speed * speedMul * dt;

    if (cs.phase === 'working') {
      cs.timer -= dt * speedMul;
      if (cs.timer <= 0) {
        cs.phase = 'outbound';
        cs.dist = cs.totalLen;
      }
    } else if (cs.phase === 'outbound') {
      cs.dist -= stepDist;
      if (cs.dist <= 0) {
        cs.dist = 0;
        cs.phase = 'at_home';
        cs.timer = cs.homeDwell;
      }
    } else if (cs.phase === 'at_home') {
      cs.timer -= dt * speedMul;
      if (cs.timer <= 0) {
        cs.phase = 'inbound';
        cs.dist = 0;
      }
    } else if (cs.phase === 'inbound') {
      cs.dist += stepDist;
      if (cs.dist >= cs.totalLen) {
        cs.dist = cs.totalLen;
        cs.phase = 'working';
        cs.timer = cs.workInterval;
      }
    }

    // 停步到岗/到家时重置脚贴地 IK 采样时钟，立即贴合目标点地形坡度
    if (prevPhase !== cs.phase && (cs.phase === 'working' || cs.phase === 'at_home')) {
      state.ik.lastSampleTime = -Infinity;
    }

    const baseX = fig.userData?.baseX ?? fig.position.x;
    const baseY = fig.userData?.baseY ?? fig.position.y;
    const baseZ = fig.userData?.baseZ ?? fig.position.z;
    const baseRotY = fig.userData?.baseRotY ?? 0;

    if (cs.phase === 'working') {
      fig.position.x = baseX;
      fig.position.y = baseY;
      fig.position.z = baseZ;
      const yawDiff = wrapAngle(baseRotY - cs.localYaw);
      if (Math.abs(yawDiff) < 0.002) {
        cs.localYaw = baseRotY;
      } else {
        cs.localYaw = wrapAngle(cs.localYaw + yawDiff * (1 - Math.exp(-COMMUTE_TURN_RATE * dt)));
      }
      fig.rotation.y = cs.localYaw;
    } else {
      const dirSign = cs.phase === 'outbound' ? -1 : 1;
      const sample = sampleCommutePolyline(
        cs.path,
        cs.cumLens,
        cs.totalLen,
        cs.dist,
        dirSign,
        this._scratchWalkSample
      );
      const pw = commute?.parentWorld;
      const parentX = pw ? pw.x : (fig.parent ? fig.parent.position.x : 0);
      const parentY = pw ? pw.y : (fig.parent ? fig.parent.position.y : 0);
      const parentZ = pw ? pw.z : (fig.parent ? fig.parent.position.z : 0);
      const parentRotY = pw ? (pw.rotY || 0) : (fig.parent ? (fig.parent.rotation.y || 0) : 0);

      let wy = parentY + baseY;
      if (typeof getTerrainHeight === 'function') {
        const terrainY = getTerrainHeight(sample.x, sample.z);
        if (Number.isFinite(terrainY)) {
          let y = terrainY + cs.walkGroundOffset;
          const workWorldY = parentY + baseY;
          const distToWork = cs.totalLen - cs.dist;
          if (distToWork < 1.4) {
            const blend = 1 - smoothstep(0, 1.4, distToWork);
            y = lerp(y, workWorldY, blend);
          } else if (cs.dist < 1.0) {
            const blend = 1 - smoothstep(0, 1.0, cs.dist);
            y = lerp(y, terrainY + cs.homeYOffset, blend);
          }
          wy = y;
        }
      }

      const dx = sample.x - parentX;
      const dz = sample.z - parentZ;
      const cosP = Math.cos(parentRotY);
      const sinP = Math.sin(parentRotY);
      fig.position.x = cosP * dx - sinP * dz;
      fig.position.y = wy - parentY;
      fig.position.z = sinP * dx + cosP * dz;

      if (cs.phase === 'inbound' || cs.phase === 'outbound') {
        const targetWorldYaw = Math.atan2(sample.dirX, sample.dirZ);
        const targetLocalYaw = wrapAngle(targetWorldYaw - parentRotY);
        const yawAlpha = 1 - Math.exp(-COMMUTE_TURN_RATE * dt);
        cs.localYaw = wrapAngle(cs.localYaw + wrapAngle(targetLocalYaw - cs.localYaw) * yawAlpha);
      }
      fig.rotation.y = cs.localYaw;
    }

    // 复用缓存槽保存跨重建通勤状态（零每帧 GC）
    if (state.villagerId) {
      let cached = _commuteCache.get(state.villagerId);
      if (!cached) {
        cached = {
          sig: cs.sig,
          phase: cs.phase,
          dist: cs.dist,
          timer: cs.timer,
          localYaw: cs.localYaw,
          time: timeSec
        };
        _commuteCache.set(state.villagerId, cached);
      } else {
        cached.sig = cs.sig;
        cached.phase = cs.phase;
        cached.dist = cs.dist;
        cached.timer = cs.timer;
        cached.localYaw = cs.localYaw;
        cached.time = timeSec;
      }
    }

    if (cs.phase === 'inbound' || cs.phase === 'outbound') return 'walk';
    if (cs.phase === 'at_home') return 'idle';
    return rig.mode;
  }

  _updateFace(rig, state, dt, talkIntensity, effortIntensity, effectiveMode = rig.mode) {
    const face = rig.face;
    if (!face) return;

    // 1. 随机眨眼（边沿触发，避免冗余材质切换）
    const closed = stepBlinkState(state.blink, dt);
    if (closed !== state.lastBlinkClosed) {
      state.lastBlinkClosed = closed;
      face.setBlink?.(closed);
    }

    // 2. 表情状态切换
    const baseExpr = face.baseExpression || 'smile';
    let desiredExpr = baseExpr;
    if (effectiveMode === 'idle') {
      if (talkIntensity > 0.56) {
        desiredExpr = 'talk';
      }
    } else if (effectiveMode !== 'walk') {
      if (effortIntensity > 0.54) {
        desiredExpr = 'focus';
      }
    }

    if (desiredExpr !== state.currentExpression) {
      state.currentExpression = desiredExpr;
      face.setExpression?.(desiredExpr);
    }
  }

  _applyIdleGaze(fig, rig, state, worldPos, facingYaw, pose, dt) {
    let bestDistSq = GAZE_MAX_DIST * GAZE_MAX_DIST;
    let bestPeer = null;

    for (let i = 0; i < this._idlePoolCount; i++) {
      const peer = this._idlePool[i];
      if (peer.fig === fig) continue;
      const dx = peer.x - worldPos.x;
      const dy = peer.y - worldPos.y;
      const dz = peer.z - worldPos.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > 0.01 && dSq < bestDistSq) {
        bestDistSq = dSq;
        bestPeer = peer;
      }
    }

    let targetGazeYaw = 0;
    let targetGazePitch = 0;

    if (bestPeer) {
      const scaleY = fig.scale?.y || 1;
      const fromHead = this._tmpVecA.set(worldPos.x, worldPos.y + 1.38 * scaleY, worldPos.z);
      const toHead = this._tmpVecB.set(bestPeer.x, bestPeer.y + 1.38 * bestPeer.scaleY, bestPeer.z);
      const torsoWorldYaw = facingYaw + pose.bodyRoot.y + pose.torsoPivot.y;
      const gaze = computeClampedGaze(fromHead, toHead, torsoWorldYaw, GAZE_MAX_YAW, GAZE_MAX_PITCH);
      if (gaze.inRange) {
        targetGazeYaw = gaze.yaw;
        targetGazePitch = gaze.pitch;
      }
    }

    // 平滑追随注视方向
    const gazeK = 1 - Math.exp(-6.5 * Math.min(dt, 0.1));
    state.gazeYaw += (targetGazeYaw - state.gazeYaw) * gazeK;
    state.gazePitch += (targetGazePitch - state.gazePitch) * gazeK;

    if (bestPeer) {
      // 有同伴时以注视同伴为主，保留 30% 原有闲聊自然微动
      pose.headGroup.y = clamp(pose.headGroup.y * 0.30 + state.gazeYaw, -GAZE_MAX_YAW, GAZE_MAX_YAW);
      pose.headGroup.x = clamp(pose.headGroup.x * 0.35 + state.gazePitch, -GAZE_MAX_PITCH, GAZE_MAX_PITCH);
    } else {
      pose.headGroup.y = clamp(pose.headGroup.y + state.gazeYaw, -GAZE_MAX_YAW, GAZE_MAX_YAW);
      pose.headGroup.x = clamp(pose.headGroup.x + state.gazePitch, -GAZE_MAX_PITCH, GAZE_MAX_PITCH);
    }
  }

  /**
   * 轻量季节/天气装扮切换（冬季棉袄/围巾、雨天蓑衣/斗笠/油纸伞）：
   * 仅做布尔 visible 赋值与标量旋转，零每帧对象分配；>70m（LOD2）自动隐藏非关键细节。
   */
  _updateWeatherGear(rig, state, lod, isWinter, isRaining, effectiveMode, timeSec, phaseOffset) {
    const wg = rig.weatherGear;
    if (!wg) return false;

    // >70m 远距 LOD 自动隐藏非关键天气装扮
    if (lod.tier === 2) {
      if (wg.winterGroup && wg.winterGroup.visible) wg.winterGroup.visible = false;
      if (wg.rainCloakGroup && wg.rainCloakGroup.visible) wg.rainCloakGroup.visible = false;
      if (wg.rainHatGroup && wg.rainHatGroup.visible) wg.rainHatGroup.visible = false;
      if (wg.umbrellaGroup && wg.umbrellaGroup.visible) wg.umbrellaGroup.visible = false;
      return false;
    }

    const showWinter = isWinter;
    const isCommuting = Boolean(
      state.commute && (state.commute.phase === 'outbound' || state.commute.phase === 'inbound')
    );
    const preferUmbrella = isCommuting || effectiveMode === 'idle' || effectiveMode === 'walk';

    const showUmbrella = Boolean(isRaining && preferUmbrella && wg.umbrellaGroup);
    const showRainCloak = Boolean(isRaining && !showUmbrella);
    const showRainHat = showRainCloak;

    if (wg.winterGroup && wg.winterGroup.visible !== showWinter) {
      wg.winterGroup.visible = showWinter;
    }
    if (wg.rainCloakGroup && wg.rainCloakGroup.visible !== showRainCloak) {
      wg.rainCloakGroup.visible = showRainCloak;
    }
    if (wg.rainHatGroup && wg.rainHatGroup.visible !== showRainHat) {
      wg.rainHatGroup.visible = showRainHat;
    }
    if (wg.umbrellaGroup && wg.umbrellaGroup.visible !== showUmbrella) {
      wg.umbrellaGroup.visible = showUmbrella;
    }

    // 油纸伞随步伐/微风轻柔小幅摆动（纯标量运算，零分配）
    if (showUmbrella && wg.umbrellaGroup && (lod.shouldUpdate || !state.hasAppliedOnce)) {
      const umb = wg.umbrellaGroup;
      const rr = umb.userData && umb.userData.restRot;
      const baseX = rr ? rr.x : -0.20;
      const baseY = rr ? rr.y : 0;
      const baseZ = rr ? rr.z : 0.21;
      const tempo = state.personality ? state.personality.tempo : 1.0;

      let swayX;
      let swayZ;
      if (isCommuting || effectiveMode === 'walk') {
        const stridePh = timeSec * 6.4 * tempo + phaseOffset;
        swayX = Math.cos(2 * stridePh) * 0.032 + Math.sin(timeSec * 1.45 + phaseOffset) * 0.022;
        swayZ = Math.sin(stridePh) * 0.048 + Math.cos(timeSec * 1.15 + phaseOffset * 0.7) * 0.024;
      } else {
        swayX = Math.cos(timeSec * 1.05 + phaseOffset * 0.7) * 0.028;
        swayZ = Math.sin(timeSec * 1.4 + phaseOffset) * 0.038;
      }
      umb.rotation.x = baseX + swayX;
      umb.rotation.y = baseY;
      umb.rotation.z = baseZ + swayZ;
    }

    return showUmbrella;
  }

  /**
   * 计算社员脚前农具冲击点的世界坐标并回调 onWorkImpact（零每帧临时对象分配）
   */
  _invokeWorkImpact(fig, kind, wx, wy, wz, getTerrainHeight, onWorkImpact) {
    const e = fig.matrixWorld.elements;
    const xLen = Math.hypot(e[0], e[2]) || 1;
    const ux = e[0] / xLen;
    const uz = e[2] / xLen;
    const zLen = Math.hypot(e[8], e[10]) || 1;
    const fx = e[8] / zLen;
    const fz = e[10] / zLen;
    const scaleXZ = Math.max(0.5, fig.scale?.x || 1);
    const scaleY = Math.max(0.5, fig.scale?.y || 1);

    let forwardDist = 0.62;
    let sideOffset = -0.05;
    let heightOffset = 0.05;
    if (kind === 'chaff') {
      forwardDist = 0.50;
      sideOffset = -0.08;
      heightOffset = 0.28;
    } else if (kind === 'water') {
      forwardDist = 0.44;
      sideOffset = -0.22;
      heightOffset = 0.34;
    }

    const ix = wx + (fx * forwardDist + ux * sideOffset) * scaleXZ;
    const iz = wz + (fz * forwardDist + uz * sideOffset) * scaleXZ;
    let groundY = wy;
    if (typeof getTerrainHeight === 'function') {
      const th = getTerrainHeight(ix, iz);
      if (Number.isFinite(th)) groundY = th;
    }
    const iy = groundY + heightOffset * scaleY;

    onWorkImpact({ kind, x: ix, y: iy, z: iz });
  }

  /**
   * 仅在近景（LOD 0 且 <= 45m）、非通勤/待机态的农作冲击峰值上升沿触发一次回调
   */
  _handleWorkImpact(fig, state, lod, distSq, effectiveMode, actionResult, wx, wy, wz, rawGap, getTerrainHeight, onWorkImpact) {
    const kind = actionResult.impactKind;
    if (
      !kind ||
      effectiveMode === 'walk' ||
      effectiveMode === 'idle' ||
      lod.tier !== 0 ||
      distSq > WORK_IMPACT_MAX_DIST_SQ
    ) {
      state.workImpactArmed = false;
      state.lastImpactCycle = null;
      return;
    }

    const signal = actionResult.impactSignal;
    const cycle = actionResult.impactCycle;

    // 首帧或经历较长跳帧/入镜：先对齐周期相位，不误触发
    if (state.lastImpactCycle === null || rawGap > 0.35) {
      state.lastImpactCycle = cycle;
      state.workImpactArmed = signal < 0.5;
      return;
    }

    const cycleCrossed = cycle === state.lastImpactCycle + 1;
    if (state.workImpactArmed && (signal >= WORK_IMPACT_TRIGGER_THRESHOLD || cycleCrossed)) {
      state.workImpactArmed = false;
      state.lastImpactCycle = cycle;
      if (onWorkImpact) {
        this._invokeWorkImpact(fig, kind, wx, wy, wz, getTerrainHeight, onWorkImpact);
      }
      return;
    }

    state.lastImpactCycle = cycle;
    if (!state.workImpactArmed && signal < WORK_IMPACT_REARM_THRESHOLD) {
      state.workImpactArmed = true;
    }
  }

  /**
   * 每帧驱动所有社员动画
   * @param {THREE.Object3D[]} villagers
   * @param {number} timeSec
   * @param {number} dt
   * @param {THREE.Camera|null} camera
   * @param {((x:number, z:number)=>number)|null} getTerrainHeight
   * @param {object|null} worldState
   * @param {{ onWorkImpact?: (event: { kind: 'dirt'|'water'|'chaff', x: number, y: number, z: number }) => void }|null} [hooks]
   */
  update(villagers, timeSec, dt, camera = null, getTerrainHeight = null, worldState = null, hooks = null) {
    if (!Array.isArray(villagers) || villagers.length === 0) return;

    this._frameIndex++;
    const safeDt = clamp(Number.isFinite(dt) && dt > 0 ? dt : 0.016, 0.0001, 0.08);
    const commuteSpeedMul = worldState && worldState.speed >= 2 ? 1.35 : 1.0;
    const onWorkImpact = hooks && typeof hooks.onWorkImpact === 'function' ? hooks.onWorkImpact : null;

    // 季节与天气装扮全局判定（每帧计算一次，零对象分配）
    const rawTermIndex = worldState && Number.isFinite(worldState.termIndex)
      ? (((worldState.termIndex % 24) + 24) % 24)
      : -1;
    const weatherStr = worldState && typeof worldState.weather === 'string' ? worldState.weather : '';
    const isWinter = Boolean(worldState && (rawTermIndex >= 18 || weatherStr === '瑞雪'));
    const isRaining = Boolean(worldState && (weatherStr === '喜雨' || /雨/.test(weatherStr)));

    // 每 2 秒清理一次过期跨重建姿态缓存
    if (timeSec - this._lastPruneTime > 2.0) {
      this._lastPruneTime = timeSec;
      this.prunePoseCache(timeSec);
    }

    // 1. 构建视锥与相机位置（若传入有效 camera）
    let hasCamera = false;
    if (camera && camera.projectionMatrix && camera.matrixWorldInverse) {
      camera.updateMatrixWorld?.();
      this._projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this._frustum.setFromProjectionMatrix(this._projScreenMatrix);
      camera.getWorldPosition(this._tmpCamPos);
      hasCamera = true;
    }

    // 2. 预收集闲聊社员世界坐标，供 4m 内同伴注视使用
    this._idlePoolCount = 0;
    for (let i = 0; i < villagers.length; i++) {
      const fig = villagers[i];
      if (!fig) continue;
      const rig = fig.userData?.rig;
      if (!rig || rig.mode !== 'idle') continue;

      if (fig.userData?.commute) {
        const prevCs = this._states.get(fig)?.commute;
        if (prevCs && (prevCs.phase === 'inbound' || prevCs.phase === 'outbound')) {
          continue;
        }
      } else {
        if (fig.userData.baseX !== undefined) fig.position.x = fig.userData.baseX;
        if (fig.userData.baseY !== undefined) fig.position.y = fig.userData.baseY;
        if (fig.userData.baseZ !== undefined) fig.position.z = fig.userData.baseZ;
        if (fig.userData.baseRotY !== undefined) fig.rotation.y = fig.userData.baseRotY;
      }
      fig.updateWorldMatrix(true, false);
      fig.getWorldPosition(this._tmpVecA);

      let entry = this._idlePool[this._idlePoolCount];
      if (!entry) {
        entry = { fig: null, x: 0, y: 0, z: 0, scaleY: 1 };
        this._idlePool[this._idlePoolCount] = entry;
      }
      entry.fig = fig;
      entry.x = this._tmpVecA.x;
      entry.y = this._tmpVecA.y;
      entry.z = this._tmpVecA.z;
      entry.scaleY = fig.scale?.y || 1;
      this._idlePoolCount++;
    }

    // 3. 逐社员更新
    for (let i = 0; i < villagers.length; i++) {
      const fig = villagers[i];
      if (!fig) continue;
      const rig = fig.userData?.rig;

      if (!rig) {
        if (fig.userData?.baseX !== undefined) fig.position.x = fig.userData.baseX;
        if (fig.userData?.baseY !== undefined) fig.position.y = fig.userData.baseY;
        if (fig.userData?.baseZ !== undefined) fig.position.z = fig.userData.baseZ;
        if (fig.userData?.baseRotY !== undefined) fig.rotation.y = fig.userData.baseRotY;
        continue;
      }

      const state = this._getOrCreateState(fig, rig, timeSec, i);
      const effectiveMode = this._stepCommute(fig, rig, state, timeSec, safeDt, getTerrainHeight, commuteSpeedMul);

      fig.updateWorldMatrix(true, false);
      fig.getWorldPosition(this._tmpVecC);
      const wx = this._tmpVecC.x;
      const wy = this._tmpVecC.y;
      const wz = this._tmpVecC.z;

      let distSq = 0;
      let inFrustum = true;
      if (hasCamera) {
        const dx = wx - this._tmpCamPos.x;
        const dy = (wy + 0.85) - this._tmpCamPos.y;
        const dz = wz - this._tmpCamPos.z;
        distSq = dx * dx + dy * dy + dz * dz;
        this._tmpSphere.center.set(wx, wy + 0.85, wz);
        this._tmpSphere.radius = 1.65;
        inFrustum = this._frustum.intersectsSphere(this._tmpSphere);
      }

      const lod = evaluateVillagerLOD(distSq, inFrustum, this._frameIndex, state.staggerSlot);

      // 视锥外直接跳过
      if (lod.tier === 'culled') {
        state.workImpactArmed = false;
        state.lastImpactCycle = null;
        continue;
      }

      const phaseOffset = fig.userData?.phase ?? rig.phase ?? 0;

      // LOD 细节显示/隐藏（边沿触发）
      this._setDetailVisible(rig, state, lod.showDetail);

      // 季节与天气装扮切换（冬季棉袄/雨天蓑衣斗笠/闲聊通勤油纸伞，>70m 自动隐藏）
      const holdingUmbrella = this._updateWeatherGear(
        rig,
        state,
        lod,
        isWinter,
        isRaining,
        effectiveMode,
        timeSec,
        phaseOffset
      );

      // >35m 时重置次级动作至静息态并跳过次级弹簧与 IK（同时停用近景农作冲击发射）
      if (!lod.runSecondary) {
        this._resetSecondaryToRest(rig, state);
        state.workImpactArmed = false;
        state.lastImpactCycle = null;
      }

      // >70m 跳过表情/眨眼（若刚好闭眼先恢复睁眼）
      if (!lod.runFace && state.lastBlinkClosed) {
        state.lastBlinkClosed = false;
        rig.face?.setBlink?.(false);
      }

      // 远距降频跳帧（首帧强制更新，避免刚入镜呈现初始 T/A 姿势）
      if (!lod.shouldUpdate && state.hasAppliedOnce) {
        continue;
      }

      // 计算该社员距离上次实际更新的真实时间增量（降频后动画速率仍与近处一致）
      const rawGap = state.hasAppliedOnce ? (timeSec - state.lastUpdateTime) : safeDt;
      if (rawGap > 0.5 && state.secondaryStates) {
        for (let s = 0; s < state.secondaryStates.length; s++) {
          state.secondaryStates[s].hasPrev = false;
        }
      }
      const effDt = state.hasAppliedOnce
        ? clamp(rawGap, safeDt, 0.1)
        : safeDt;
      state.lastUpdateTime = timeSec;

      // 检测同一对象上 effectiveMode（walk / work / idle）或 tool 变更，触发 0.35s Crossfade
      if (state.hasAppliedOnce && (effectiveMode !== state.lastMode || rig.tool !== state.lastTool)) {
        state.crossfade = {
          fromPose: copyPose(state.lastAppliedPose),
          elapsed: 0,
          duration: CROSSFADE_DURATION
        };
        state.workImpactArmed = false;
        state.lastImpactCycle = null;
      }
      state.lastMode = effectiveMode;
      state.lastTool = rig.tool;

      // A. 动作目标姿态层
      const actionResult = evaluateActionTargetPose(
        rig,
        timeSec,
        phaseOffset,
        state.personality,
        this._scratchTargetPose,
        effectiveMode
      );

      // A2. 近景农作冲击瞬态粒子发射钩子（每周期上升沿至多触发 1 次）
      this._handleWorkImpact(
        fig,
        state,
        lod,
        distSq,
        effectiveMode,
        actionResult,
        wx,
        wy,
        wz,
        rawGap,
        getTerrainHeight,
        onWorkImpact
      );

      // B. 程序化微动层
      applyProceduralMicroMotion(
        this._scratchTargetPose,
        timeSec,
        phaseOffset,
        state.personality,
        actionResult.weightShiftScale
      );

      // 雨天打伞时左臂轻抬自然握持伞柄，经重叠弹簧平滑过渡，与右手农具互不干扰
      if (holdingUmbrella) {
        const umbSway = Math.sin(timeSec * 1.4 + phaseOffset) * 0.024;
        this._scratchTargetPose.leftArm.x = -0.56 + umbSway;
        this._scratchTargetPose.leftArm.y = 0.05;
        this._scratchTargetPose.leftArm.z = 0.06;
        this._scratchTargetPose.leftElbow.x = -0.84 + umbSway * 0.6;
        this._scratchTargetPose.leftElbow.y = 0;
        this._scratchTargetPose.leftElbow.z = 0;
      }

      // C. 闲聊注视同伴视线（LOD0/LOD1，行走时不歪头盯路人）
      if (effectiveMode === 'idle' && lod.runFace) {
        const e = fig.matrixWorld.elements;
        const facingYaw = Math.atan2(e[8], e[10]);
        this._applyIdleGaze(fig, rig, state, this._tmpVecC, facingYaw, this._scratchTargetPose, effDt);
      }

      // D. 廉价 2-Bone 脚贴地 IK（仅 LOD0 且站定姿态；行走中双腿摆动由步态与地形高程驱动）
      if (lod.runIK && effectiveMode !== 'walk') {
        this._updateFootIKSample(fig, rig, state, timeSec, getTerrainHeight);
        if (state.ik.active) {
          const thigh = rig.legLengths?.thigh ?? 0.26;
          const shin = rig.legLengths?.shin ?? 0.32;
          this._scratchTargetPose.bodyY -= state.ik.bodyDrop;
          if (state.ik.leftLift > 0) {
            const solved = solveTwoBoneLegIK(
              thigh,
              shin,
              state.ik.leftLift,
              this._scratchTargetPose.leftLeg.x,
              this._scratchTargetPose.leftKnee.x
            );
            this._scratchTargetPose.leftLeg.x = solved.hipRx;
            this._scratchTargetPose.leftKnee.x = solved.kneeRx;
          }
          if (state.ik.rightLift > 0) {
            const solved = solveTwoBoneLegIK(
              thigh,
              shin,
              state.ik.rightLift,
              this._scratchTargetPose.rightLeg.x,
              this._scratchTargetPose.rightKnee.x
            );
            this._scratchTargetPose.rightLeg.x = solved.hipRx;
            this._scratchTargetPose.rightKnee.x = solved.kneeRx;
          }
        }
      }

      // E. Crossfade 交叉淡入淡出
      let finalTarget = this._scratchTargetPose;
      if (state.crossfade) {
        state.crossfade.elapsed += effDt;
        const rawAlpha = state.crossfade.elapsed / state.crossfade.duration;
        const alpha = smoothstep(0, 1, rawAlpha);
        finalTarget = blendPose(state.crossfade.fromPose, this._scratchTargetPose, alpha, this._scratchBlendedPose);
        if (rawAlpha >= 1) {
          state.crossfade = null;
        }
      }

      // F. 重叠动作（头与双臂用解析阻尼弹簧追随，躯干与下盘直接响应先动）
      const applied = state.lastAppliedPose;
      applied.bodyX = finalTarget.bodyX;
      applied.bodyY = finalTarget.bodyY;
      applied.torsoScaleY = finalTarget.torsoScaleY;

      // 躯干与下盘直接跟随目标（先动）
      const directJoints = ['bodyRoot', 'torsoPivot', 'leftLeg', 'leftKnee', 'rightLeg', 'rightKnee'];
      for (let j = 0; j < directJoints.length; j++) {
        const name = directJoints[j];
        const src = finalTarget[name];
        const dst = applied[name];
        dst.x = src.x;
        dst.y = src.y;
        dst.z = src.z;
      }

      // 头与双臂弹簧滞后追随（重叠动作）
      if (!state.springsInitialized) {
        for (let j = 0; j < OVERLAP_JOINTS.length; j++) {
          const name = OVERLAP_JOINTS[j];
          const src = finalTarget[name];
          const sp = state.springs[name];
          sp.x = src.x; sp.vx = 0;
          sp.y = src.y; sp.vy = 0;
          sp.z = src.z; sp.vz = 0;
          applied[name].x = src.x;
          applied[name].y = src.y;
          applied[name].z = src.z;
        }
        state.prevTorsoPitch = applied.torsoPivot.x;
        state.prevTorsoYaw = applied.torsoPivot.y;
        state.springsInitialized = true;
      } else {
        for (let j = 0; j < OVERLAP_JOINTS.length; j++) {
          const name = OVERLAP_JOINTS[j];
          const src = finalTarget[name];
          const sp = state.springs[name];
          const cfg = SPRING_PARAMS[name];

          const rx = stepDampedSpring(sp.x, sp.vx, src.x, cfg.omega, cfg.zeta, effDt);
          const ry = stepDampedSpring(sp.y, sp.vy, src.y, cfg.omega, cfg.zeta, effDt);
          const rz = stepDampedSpring(sp.z, sp.vz, src.z, cfg.omega, cfg.zeta, effDt);

          sp.x = rx.value; sp.vx = rx.velocity;
          sp.y = ry.value; sp.vy = ry.velocity;
          sp.z = rz.value; sp.vz = rz.velocity;

          applied[name].x = sp.x;
          applied[name].y = sp.y;
          applied[name].z = sp.z;
        }
      }
      state.hasAppliedOnce = true;

      // G. 写入骨骼/关节节点（全部做空值保护）
      if (rig.bodyRoot) {
        rig.bodyRoot.position.x = applied.bodyX;
        rig.bodyRoot.position.y = applied.bodyY;
        rig.bodyRoot.rotation.set(applied.bodyRoot.x, applied.bodyRoot.y, applied.bodyRoot.z);
      }
      if (rig.torsoPivot) {
        rig.torsoPivot.scale.y = applied.torsoScaleY;
        rig.torsoPivot.rotation.set(applied.torsoPivot.x, applied.torsoPivot.y, applied.torsoPivot.z);
      }
      if (rig.leftLeg) rig.leftLeg.rotation.set(applied.leftLeg.x, applied.leftLeg.y, applied.leftLeg.z);
      if (rig.leftKnee) rig.leftKnee.rotation.set(applied.leftKnee.x, applied.leftKnee.y, applied.leftKnee.z);
      if (rig.rightLeg) rig.rightLeg.rotation.set(applied.rightLeg.x, applied.rightLeg.y, applied.rightLeg.z);
      if (rig.rightKnee) rig.rightKnee.rotation.set(applied.rightKnee.x, applied.rightKnee.y, applied.rightKnee.z);
      if (rig.leftArm) rig.leftArm.rotation.set(applied.leftArm.x, applied.leftArm.y, applied.leftArm.z);
      if (rig.leftElbow) rig.leftElbow.rotation.set(applied.leftElbow.x, applied.leftElbow.y, applied.leftElbow.z);
      if (rig.rightArm) rig.rightArm.rotation.set(applied.rightArm.x, applied.rightArm.y, applied.rightArm.z);
      if (rig.rightElbow) rig.rightElbow.rotation.set(applied.rightElbow.x, applied.rightElbow.y, applied.rightElbow.z);
      if (rig.headGroup) rig.headGroup.rotation.set(applied.headGroup.x, applied.headGroup.y, applied.headGroup.z);

      // 计算躯干角速度供次级弹簧参考
      const torsoPitchVel = clamp((applied.torsoPivot.x - state.prevTorsoPitch) / Math.max(0.004, effDt), -8, 8);
      const torsoYawVel = clamp((applied.torsoPivot.y - state.prevTorsoYaw) / Math.max(0.004, effDt), -8, 8);
      state.prevTorsoPitch = applied.torsoPivot.x;
      state.prevTorsoYaw = applied.torsoPivot.y;

      // H. 次级动作弹簧（仅 LOD0）
      if (lod.runSecondary) {
        this._updateSecondarySprings(fig, rig, state, timeSec, effDt, torsoPitchVel, torsoYawVel);
      }

      // I. 眨眼与表情（LOD0 / LOD1）
      if (lod.runFace) {
        this._updateFace(rig, state, effDt, actionResult.talkIntensity, actionResult.effortIntensity, effectiveMode);
      }

      // J. 更新模块级 Crossfade 姿态缓存（复用缓存对象避免 GC）
      if (state.villagerId) {
        let cached = _poseCache.get(state.villagerId);
        if (!cached) {
          cached = { pose: createEmptyPose(), time: timeSec, mode: effectiveMode, tool: rig.tool };
          _poseCache.set(state.villagerId, cached);
        }
        copyPose(applied, cached.pose);
        cached.time = timeSec;
        cached.mode = effectiveMode;
        cached.tool = rig.tool;
      }
    }
  }
}
