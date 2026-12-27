import * as THREE from 'three';
import {
  clamp,
  lerp,
  smoothstep,
  wrapAngle,
  hashString,
  nextRand01
} from './villagerCommute.js';

/**
 * villagerPoses.js — 3D 社员个体性格、噪声微动、阻尼弹簧、眨眼注视、动作目标姿态与次级物理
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

export const GAZE_MAX_DIST = 4.0;
export const GAZE_MAX_YAW = 0.58;
export const GAZE_MAX_PITCH = 0.28;
export const MAX_SPRING_DT = 0.05;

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

export const SPRING_PARAMS = {
  headGroup: { omega: 9.5, zeta: 0.74 },
  leftArm: { omega: 13.5, zeta: 0.76 },
  leftElbow: { omega: 15.0, zeta: 0.70 },
  rightArm: { omega: 13.5, zeta: 0.76 },
  rightElbow: { omega: 15.0, zeta: 0.70 }
};

export function createJointSpring3(x = 0, y = 0, z = 0) {
  return { x, vx: 0, y, vy: 0, z, vz: 0 };
}

export function getSecondaryGravityCompliance(kind) {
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

export function resetSecondaryToRest(rig, state) {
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

export function updateSecondarySprings(fig, rig, state, timeSec, dt, torsoPitchVel, torsoYawVel, tmpVecA, tmpVecB, tmpVecC, tmpQuat) {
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
    pivot.getWorldPosition(tmpVecA);
    let accX = 0;
    let accY = 0;
    let accZ = 0;

    if (ss.hasPrev) {
      const vx = clamp((tmpVecA.x - ss.prevWorldPos.x) / safeDt, -5, 5);
      const vy = clamp((tmpVecA.y - ss.prevWorldPos.y) / safeDt, -5, 5);
      const vz = clamp((tmpVecA.z - ss.prevWorldPos.z) / safeDt, -5, 5);

      accX = clamp((vx - ss.prevWorldVel.x) / safeDt, -22, 22);
      accY = clamp((vy - ss.prevWorldVel.y) / safeDt, -22, 22);
      accZ = clamp((vz - ss.prevWorldVel.z) / safeDt, -22, 22);

      ss.prevWorldVel.set(vx, vy, vz);
    } else {
      ss.prevWorldVel.set(0, 0, 0);
      ss.hasPrev = true;
    }
    ss.prevWorldPos.copy(tmpVecA);

    // 2. 变换到父节点局部坐标系，同时计算重力方向
    const parentObj = pivot.parent || fig;
    parentObj.getWorldQuaternion(tmpQuat);
    tmpQuat.invert();

    // 局部加速度
    tmpVecB.set(accX, accY, accZ).applyQuaternion(tmpQuat);
    // 局部重力方向 (0, -1, 0)
    tmpVecC.set(0, -1, 0).applyQuaternion(tmpQuat);

    const gravCompliance = getSecondaryGravityCompliance(kind);
    const downY = Math.max(0.15, -tmpVecC.y);
    const gravTargetX = -Math.atan2(tmpVecC.z, downY) * gravCompliance;
    const gravTargetZ = Math.atan2(tmpVecC.x, downY) * gravCompliance;

    // 惯性加速度摆动：向前加速 (+localAcc.z) 使下垂物向后滞后 (+rx)；向左加速 (+localAcc.x) 使下垂物向右滞后 (-rz)
    const accScale = 0.032 * Math.sqrt(mass);
    const accTargetX = tmpVecB.z * accScale - torsoPitchVel * 0.045;
    const accTargetZ = -tmpVecB.x * accScale + torsoYawVel * 0.055;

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

export function updateVillagerFace(rig, state, dt, talkIntensity, effortIntensity, effectiveMode = rig.mode) {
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
