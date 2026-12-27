import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
  VillagerAnimator,
  CROSSFADE_DURATION,
  GAZE_MAX_YAW,
  GAZE_MAX_PITCH,
  LOD_MID_DIST,
  LOD_FAR_DIST,
  clearPoseCache,
  getPoseCache,
  createVillagerPersonality,
  valueNoise1D,
  fbmNoise1D,
  stepDampedSpring,
  stepSpringStiffnessDamping,
  solveTwoBoneLegIK,
  computeClampedGaze,
  createBlinkState,
  stepBlinkState,
  evaluateVillagerLOD,
  createEmptyPose,
  blendPose,
  evalWorkStrikeCycle,
  evalWalkTargetPose,
  evaluateActionTargetPose,
  applyProceduralMicroMotion
} from '../src/world3d/VillagerAnimator.js';
import { findRoadCommutePath } from '../src/engine/gridSystem.js';
import { getTerrainZone, GRID_CELL } from '../src/data/terrainMath.js';
import { createInitialState } from '../src/data/initialState.js';

/**
 * 构造完整契约测试用 3D 社员 rig（不依赖 DOM/Canvas）
 */
function createMockVillagerFig({
  id = 'v_test_1',
  mode = 'work',
  tool = 'hoe',
  x = 0,
  y = 0,
  z = 0,
  rotY = 0,
  phase = 0,
  withExtras = true
} = {}) {
  const root = new THREE.Group();
  root.position.set(x, y, z);
  root.rotation.y = rotY;

  const bodyRoot = new THREE.Bone();
  root.add(bodyRoot);

  const leftLeg = new THREE.Bone();
  leftLeg.position.set(0.092, 0.58, 0);
  bodyRoot.add(leftLeg);

  const leftKnee = new THREE.Bone();
  leftKnee.position.set(0, -0.26, 0);
  leftLeg.add(leftKnee);

  const rightLeg = new THREE.Bone();
  rightLeg.position.set(-0.092, 0.58, 0);
  bodyRoot.add(rightLeg);

  const rightKnee = new THREE.Bone();
  rightKnee.position.set(0, -0.26, 0);
  rightLeg.add(rightKnee);

  const torsoPivot = new THREE.Bone();
  torsoPivot.position.set(0, 0.57, 0);
  bodyRoot.add(torsoPivot);

  const leftArm = new THREE.Bone();
  leftArm.position.set(0.21, 0.415, 0);
  torsoPivot.add(leftArm);

  const leftElbow = new THREE.Bone();
  leftElbow.position.set(0, -0.202, 0);
  leftArm.add(leftElbow);

  const rightArm = new THREE.Bone();
  rightArm.position.set(-0.21, 0.415, 0);
  torsoPivot.add(rightArm);

  const rightElbow = new THREE.Bone();
  rightElbow.position.set(0, -0.202, 0);
  rightArm.add(rightElbow);

  const headGroup = new THREE.Bone();
  headGroup.position.set(0, 0.515, 0);
  torsoPivot.add(headGroup);

  const rig = {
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
    tool
  };

  const calls = { blinks: [], expressions: [] };

  if (withExtras) {
    const leftFoot = new THREE.Object3D();
    leftFoot.position.set(0, -0.32, 0);
    leftKnee.add(leftFoot);

    const rightFoot = new THREE.Object3D();
    rightFoot.position.set(0, -0.32, 0);
    rightKnee.add(rightFoot);

    const braidPivot = new THREE.Group();
    braidPivot.position.set(0.11, 0.14, -0.14);
    braidPivot.rotation.set(0.08, 0, 0.04);
    braidPivot.userData.restRot = braidPivot.rotation.clone();
    headGroup.add(braidPivot);

    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.20, -0.16);
    tailPivot.rotation.set(0.05, 0, 0);
    tailPivot.userData.restRot = tailPivot.rotation.clone();
    torsoPivot.add(tailPivot);

    const detailMesh1 = new THREE.Object3D();
    const detailMesh2 = new THREE.Object3D();
    torsoPivot.add(detailMesh1, detailMesh2);

    rig.feet = { left: leftFoot, right: rightFoot };
    rig.legLengths = { thigh: 0.26, shin: 0.32 };
    rig.secondary = [
      { pivot: braidPivot, kind: 'braid', stiffness: 26, damping: 4.4, maxAngle: 0.38, mass: 0.8 },
      { pivot: tailPivot, kind: 'tail', stiffness: 18, damping: 3.2, maxAngle: 0.42, mass: 0.5 }
    ];
    rig.lod = { detail: [detailMesh1, detailMesh2] };
    rig.face = {
      mesh: new THREE.Object3D(),
      baseExpression: 'smile',
      setBlink(closed) {
        calls.blinks.push(closed);
      },
      setExpression(name) {
        calls.expressions.push(name);
      }
    };
  }

  root.userData = {
    villagerId: id,
    mode,
    baseX: x,
    baseY: y,
    baseZ: z,
    baseRotY: rotY,
    phase,
    rig
  };
  root.updateMatrixWorld(true);

  return { fig: root, rig, calls };
}

function createCameraLookingAtOrigin(camZ = 12, camY = 6) {
  const cam = new THREE.PerspectiveCamera(45, 1.6, 0.4, 650);
  cam.position.set(0, camY, camZ);
  cam.lookAt(0, 0.8, 0);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

// ============================================================================
// 1. 阻尼弹簧收敛、帧率无关性与大 dt 稳定性
// ============================================================================

test('VillagerAnimator: damped spring converges across underdamped/critical/overdamped regimes and is frame-rate independent', () => {
  const regimes = [
    { name: 'underdamped', omega: 12, zeta: 0.65 },
    { name: 'critical', omega: 12, zeta: 1.0 },
    { name: 'overdamped', omega: 12, zeta: 1.45 }
  ];

  for (const r of regimes) {
    let val = 0;
    let vel = 0;
    const target = 1.25;
    for (let i = 0; i < 180; i++) {
      const next = stepDampedSpring(val, vel, target, r.omega, r.zeta, 1 / 60);
      val = next.value;
      vel = next.velocity;
      assert.ok(Number.isFinite(val) && Number.isFinite(vel), `${r.name} stays finite`);
    }
    assert.ok(Math.abs(val - target) < 1e-3, `${r.name} converges to target (got ${val})`);
    assert.ok(Math.abs(vel) < 1e-2, `${r.name} velocity settles (got ${vel})`);
  }

  // 帧率无关性：两步 0.016s 与一步 0.032s 解析解严格一致
  const half1 = stepDampedSpring(0.1, 0.4, 0.9, 10, 0.72, 0.016);
  const half2 = stepDampedSpring(half1.value, half1.velocity, 0.9, 10, 0.72, 0.016);
  const single = stepDampedSpring(0.1, 0.4, 0.9, 10, 0.72, 0.032);
  assert.ok(Math.abs(half2.value - single.value) < 1e-10, 'analytical spring is frame-rate independent');
  assert.ok(Math.abs(half2.velocity - single.velocity) < 1e-10, 'analytical velocity is frame-rate independent');
});

test('VillagerAnimator: damped spring stays strictly bounded under huge dt (tab-switch protection)', () => {
  const hugeDts = [0.5, 5.0, 60.0, 1e6];
  for (const dt of hugeDts) {
    const res = stepDampedSpring(0, 0, 1.0, 14, 0.7, dt);
    assert.ok(Number.isFinite(res.value) && Number.isFinite(res.velocity));
    assert.ok(Math.abs(res.value) <= 1.35, `value bounded for dt=${dt}: ${res.value}`);

    const sec = stepSpringStiffnessDamping(0, 2.0, 0.4, 28, 4.0, 0.8, dt);
    assert.ok(Number.isFinite(sec.value) && Number.isFinite(sec.velocity));
    assert.ok(Math.abs(sec.value) <= 1.5, `secondary spring bounded for dt=${dt}: ${sec.value}`);
  }
});

// ============================================================================
// 2. 2-Bone 脚贴地 IK 求解与节流采样
// ============================================================================

test('VillagerAnimator: solveTwoBoneLegIK is zero-offset on flat ground and exact on slopes', () => {
  const L1 = 0.26;
  const L2 = 0.32;

  // 平地零偏移
  const flat = solveTwoBoneLegIK(L1, L2, 0, -0.07, 0.09);
  assert.equal(flat.applied, false);
  assert.equal(flat.hipRx, -0.07);
  assert.equal(flat.kneeRx, 0.09);

  // 斜坡求解：验证正运动学准确抬升脚掌 liftHeight 且水平步幅 z0 不滑动
  const cases = [
    { lift: 0.08, baseHip: 0, baseKnee: 0 },
    { lift: 0.14, baseHip: -0.07, baseKnee: 0.09 },
    { lift: 0.10, baseHip: 0.06, baseKnee: 0.06 }
  ];

  for (const c of cases) {
    const y0 = -L1 * Math.cos(c.baseHip) - L2 * Math.cos(c.baseHip + c.baseKnee);
    const z0 = -L1 * Math.sin(c.baseHip) - L2 * Math.sin(c.baseHip + c.baseKnee);

    const solved = solveTwoBoneLegIK(L1, L2, c.lift, c.baseHip, c.baseKnee);
    assert.equal(solved.applied, true);
    assert.ok(solved.kneeRx > 0, 'knee flexes backward (+rx)');

    const yNew = -L1 * Math.cos(solved.hipRx) - L2 * Math.cos(solved.hipRx + solved.kneeRx);
    const zNew = -L1 * Math.sin(solved.hipRx) - L2 * Math.sin(solved.hipRx + solved.kneeRx);

    assert.ok(Math.abs((yNew - y0) - c.lift) < 1e-3, `foot lifts by ${c.lift} (got ${yNew - y0})`);
    assert.ok(Math.abs(zNew - z0) < 1e-3, `foot z stays planted at ${z0} (got ${zNew})`);
  }
});

test('VillagerAnimator: terrain height IK samples at ~0.5s intervals and bends higher foot on slope', () => {
  clearPoseCache();
  const animator = new VillagerAnimator();
  const cam = createCameraLookingAtOrigin(10, 4);

  // 平地对比斜坡
  const flatObj = createMockVillagerFig({ id: 'ik_flat', mode: 'idle', x: 0, z: 0, phase: 1.0 });
  const slopeObj = createMockVillagerFig({ id: 'ik_slope', mode: 'idle', x: 0, z: 0, phase: 1.0 });

  let flatCalls = 0;
  const flatTerrain = () => {
    flatCalls++;
    return 1.0;
  };
  let slopeCalls = 0;
  // +X（左脚）地势更高
  const slopeTerrain = (x) => {
    slopeCalls++;
    return 1.0 + x * 0.8;
  };

  // 连续更新 0.3s（<0.5s）：只应采样首帧一次（2 脚 = 2 次调用）
  for (let i = 0; i < 10; i++) {
    animator.update([flatObj.fig], 1.0 + i * 0.03, 0.03, cam, flatTerrain);
  }
  assert.equal(flatCalls, 2, 'flat terrain sampled once on first frame within 0.5s window');

  // 超过 0.5s 后触发第二次采样
  animator.update([flatObj.fig], 1.55, 0.03, cam, flatTerrain);
  assert.equal(flatCalls, 4, 'terrain resampled after 0.5s interval');

  // 斜坡上左脚地势高于右脚：bodyRoot 下沉且左膝弯曲角度更大
  const animFlat = new VillagerAnimator();
  const animSlope = new VillagerAnimator();
  animFlat.update([flatObj.fig], 2.0, 0.016, cam, () => 1.0);
  animSlope.update([slopeObj.fig], 2.0, 0.016, cam, slopeTerrain);

  assert.equal(slopeCalls, 2);
  assert.ok(
    slopeObj.rig.bodyRoot.position.y < flatObj.rig.bodyRoot.position.y - 0.02,
    'slope lowers bodyRoot toward lower foot'
  );
  assert.ok(
    slopeObj.rig.leftKnee.rotation.x > flatObj.rig.leftKnee.rotation.x + 0.15,
    'higher left foot bends knee via 2-bone IK'
  );
});

// ============================================================================
// 3. 1D Value Noise 有界平滑与确定性性格
// ============================================================================

test('VillagerAnimator: valueNoise1D and fbmNoise1D are strictly bounded in [-1, 1] and smooth', () => {
  let prev = valueNoise1D(-50, 7);
  let maxStepDiff = 0;
  let minVal = Infinity;
  let maxVal = -Infinity;

  for (let i = 0; i <= 2000; i++) {
    const x = -50 + i * 0.05;
    const v = valueNoise1D(x, 7);
    const f = fbmNoise1D(x, 7);
    assert.ok(v >= -1 && v <= 1, `valueNoise1D bounded: ${v}`);
    assert.ok(f >= -1 && f <= 1, `fbmNoise1D bounded: ${f}`);
    if (i > 0) {
      maxStepDiff = Math.max(maxStepDiff, Math.abs(v - prev));
    }
    prev = v;
    minVal = Math.min(minVal, v);
    maxVal = Math.max(maxVal, v);
  }

  assert.ok(maxStepDiff < 0.25, `valueNoise1D smooth across steps (maxDiff=${maxStepDiff})`);
  assert.ok(maxVal - minVal > 1.2, 'noise spans rich dynamic range');
  assert.equal(valueNoise1D(3.14159, 42), valueNoise1D(3.14159, 42), 'deterministic');
  assert.notEqual(valueNoise1D(3.14159, 42), valueNoise1D(3.14159, 99), 'seed-sensitive');
});

test('VillagerAnimator: deterministic personality varies tempo (0.86-1.14) and amplitude (0.85-1.15)', () => {
  const p1 = createVillagerPersonality('v1', 0.5);
  const p1Again = createVillagerPersonality('v1', 0.5);
  assert.deepEqual(p1, p1Again);

  const tempos = new Set();
  for (let i = 1; i <= 30; i++) {
    const p = createVillagerPersonality(`v${i}`, i * 1.7);
    assert.ok(p.tempo >= 0.86 && p.tempo <= 1.14, `tempo in [0.86, 1.14]: ${p.tempo}`);
    assert.ok(p.amplitude >= 0.85 && p.amplitude <= 1.15, `amplitude in [0.85, 1.15]: ${p.amplitude}`);
    tempos.add(Math.round(p.tempo * 10000));
  }
  assert.ok(tempos.size >= 25, 'different villagers receive distinct tempos');
});

// ============================================================================
// 4. 动作姿态层 + 农作发力曲线 + Crossfade 混合过渡
// ============================================================================

test('VillagerAnimator: strike curve & action poses cover all tools and crossfade smoothly on change/rebuild', () => {
  clearPoseCache();
  const cAnt = evalWorkStrikeCycle(0.07);
  const cLift = evalWorkStrikeCycle(0.60);
  const cImpact = evalWorkStrikeCycle(0.80);
  const cReb = evalWorkStrikeCycle(0.86);
  assert.ok(cAnt.anticipation > 0.5, 'anticipation precedes lift');
  assert.ok(cLift.lift > 0.95 && cLift.impact === 0, 'lift peaks near u=0.60');
  assert.ok(cImpact.impact > 0.95, 'impact peaks at u=0.80');
  assert.ok(Math.abs(cReb.rebound) > 0, 'post-impact rebound present');

  const pers = createVillagerPersonality('v_action', 0.3);
  const tools = ['hoe', 'shovel', 'sickle', 'bucket', 'basket', 'clipboard'];
  for (const tool of tools) {
    const pose = createEmptyPose();
    const res = evaluateActionTargetPose({ mode: 'work', tool }, 1.2, 0.3, pers, pose);
    applyProceduralMicroMotion(pose, 1.2, 0.3, pers, res.weightShiftScale);
    assert.ok(Number.isFinite(pose.rightArm.x) && Number.isFinite(pose.torsoPivot.x), `${tool} pose finite`);
  }

  // blendPose 验证
  const a = createEmptyPose();
  const b = createEmptyPose();
  a.torsoPivot.x = 0.0;
  b.torsoPivot.x = 0.4;
  const mid = blendPose(a, b, 0.5);
  assert.ok(Math.abs(mid.torsoPivot.x - 0.2) < 1e-9);

  // 同对象切换 mode/tool 触发 0.35s Crossfade（不瞬间跳变）
  const animator = new VillagerAnimator();
  const { fig, rig } = createMockVillagerFig({ id: 'v_fade', mode: 'work', tool: 'sickle', phase: 0.4 });
  animator.update([fig], 1.0, 0.016);
  const beforeTorsoX = rig.torsoPivot.rotation.x; // 割麦大幅前倾 (~0.34+)
  assert.ok(beforeTorsoX > 0.25, `sickle leans forward (${beforeTorsoX})`);

  // 立即切换为 idle 站姿
  rig.mode = 'idle';
  animator.update([fig], 1.0 + 0.05, 0.05);
  const midTorsoX = rig.torsoPivot.rotation.x;
  // 过渡 0.05s / 0.35s 仍在平滑过渡中，不会瞬间归零到 ~0.03
  assert.ok(midTorsoX > 0.18 && midTorsoX < beforeTorsoX, `crossfading smoothly (before=${beforeTorsoX}, mid=${midTorsoX})`);

  // 走完 Crossfade 周期后完全到达 idle 姿态
  for (let i = 1; i <= 12; i++) {
    animator.update([fig], 1.05 + i * 0.04, 0.04);
  }
  const afterTorsoX = rig.torsoPivot.rotation.x;
  assert.ok(afterTorsoX < 0.12, `settled into idle posture (${afterTorsoX})`);

  // 场景重建：用同一 villagerId 构造全新 fig（初始为 sickle）应在 2.5s 缓存期内从 idle 平滑 crossfade
  assert.ok(getPoseCache().has('v_fade'), 'pose cached by villagerId');
  const rebuilt = createMockVillagerFig({ id: 'v_fade', mode: 'work', tool: 'sickle', phase: 0.4 });
  const tRebuild = 1.6;
  animator.update([rebuilt.fig], tRebuild, 0.016);
  assert.ok(
    rebuilt.rig.torsoPivot.rotation.x < 0.16,
    `rebuilt villager crossfades from cached idle pose instead of snapping (${rebuilt.rig.torsoPivot.rotation.x})`
  );
  for (let i = 1; i <= 12; i++) {
    animator.update([rebuilt.fig], tRebuild + i * 0.04, 0.04);
  }
  assert.ok(
    rebuilt.rig.torsoPivot.rotation.x > 0.26,
    `rebuilt villager finishes crossfade into sickle pose (${rebuilt.rig.torsoPivot.rotation.x})`
  );
});

// ============================================================================
// 5. 次级动作弹簧限幅 & 眨眼/视线限幅/表情切换
// ============================================================================

test('VillagerAnimator: secondary motion pivots respond to motion/wind and never exceed maxAngle', () => {
  clearPoseCache();
  const animator = new VillagerAnimator();
  const { fig, rig } = createMockVillagerFig({ id: 'v_sec', mode: 'work', tool: 'hoe', phase: 0.2 });

  const braidRestX = rig.secondary[0].pivot.userData.restRot.x;
  const tailRestX = rig.secondary[1].pivot.userData.restRot.x;
  let tailMoved = false;

  for (let i = 0; i < 60; i++) {
    animator.update([fig], 0.5 + i * 0.02, 0.02);
    for (const item of rig.secondary) {
      const rr = item.pivot.userData.restRot;
      const dx = Math.abs(item.pivot.rotation.x - rr.x);
      const dz = Math.abs(item.pivot.rotation.z - rr.z);
      assert.ok(dx <= item.maxAngle + 1e-6, `${item.kind} rx within maxAngle (${dx} <= ${item.maxAngle})`);
      assert.ok(dz <= item.maxAngle + 1e-6, `${item.kind} rz within maxAngle (${dz} <= ${item.maxAngle})`);
    }
    if (Math.abs(rig.secondary[1].pivot.rotation.x - tailRestX) > 0.015) {
      tailMoved = true;
    }
  }
  assert.ok(tailMoved, 'tail secondary pivot visibly sways with wind/motion');
  assert.ok(Number.isFinite(rig.secondary[0].pivot.rotation.x - braidRestX));
});

test('VillagerAnimator: blink timing (2-6s interval, ~0.12s duration), gaze clamping (±0.58/±0.28), and expressions', () => {
  // 1. 眨眼状态机：模拟 60 秒验证闭合时长 ~0.105–0.135s 与自然连眨
  const blink = createBlinkState(42);
  let blinkCount = 0;
  let doubleBlinks = 0;
  let prevClosed = false;
  let closedDur = 0;
  let timeSinceLastEnd = 99;
  const dt = 0.01;

  for (let i = 0; i < 6000; i++) {
    const closed = stepBlinkState(blink, dt);
    if (closed) {
      closedDur += dt;
    }
    if (closed && !prevClosed) {
      blinkCount++;
      if (timeSinceLastEnd < 0.35) doubleBlinks++;
      closedDur = dt;
    } else if (!closed && prevClosed) {
      assert.ok(closedDur >= 0.09 && closedDur <= 0.16, `blink closed duration ~0.12s (got ${closedDur})`);
      timeSinceLastEnd = 0;
    } else if (!closed) {
      timeSinceLastEnd += dt;
    }
    prevClosed = closed;
  }
  assert.ok(blinkCount >= 8 && blinkCount <= 40, `reasonable blink count over 60s (${blinkCount})`);
  assert.ok(doubleBlinks >= 1, `occasional double-blink occurs (${doubleBlinks})`);

  // 2. 视线限幅纯函数
  const gLeft = computeClampedGaze({ x: 0, y: 1.4, z: 0 }, { x: 2.0, y: 2.6, z: 1.0 }, 0);
  assert.equal(gLeft.inRange, true);
  assert.ok(Math.abs(gLeft.yaw) <= GAZE_MAX_YAW + 1e-9, `yaw clamped to ±${GAZE_MAX_YAW}`);
  assert.ok(Math.abs(gLeft.pitch) <= GAZE_MAX_PITCH + 1e-9, `pitch clamped to ±${GAZE_MAX_PITCH}`);

  const gBehind = computeClampedGaze({ x: 0, y: 1.4, z: 0 }, { x: 0, y: 1.4, z: -2.0 }, 0);
  assert.equal(gBehind.inRange, false, 'peer directly behind does not snap neck');

  // 3. 闲聊双人 4m 内互相注视 + 眨眼/表情回调触发
  clearPoseCache();
  const animator = new VillagerAnimator();
  // pA 在 (-1, 0, 0) 面朝 +Z，pB 在 (1, 0, 1.5)（在 pA 左前方 +X/+Z，距离 ~2.5m < 4m）
  const pA = createMockVillagerFig({ id: 'gaze_a', mode: 'idle', x: -1.0, z: 0, rotY: 0, phase: 0.1 });
  const pB = createMockVillagerFig({ id: 'gaze_b', mode: 'idle', x: 1.0, z: 1.5, rotY: -2.2, phase: 1.4 });
  const worker = createMockVillagerFig({ id: 'worker_expr', mode: 'work', tool: 'hoe', x: 6.0, z: 0, phase: 0 });

  for (let i = 0; i < 360; i++) {
    animator.update([pA.fig, pB.fig, worker.fig], i * 0.02, 0.02);
  }
  assert.ok(pA.rig.headGroup.rotation.y > 0.2, `pA gazes left (+Y) toward nearby peer (${pA.rig.headGroup.rotation.y})`);
  assert.ok(Math.abs(pA.rig.headGroup.rotation.y) <= GAZE_MAX_YAW + 0.05);
  assert.ok(pA.calls.blinks.includes(true) && pA.calls.blinks.includes(false), 'idle villager blinks via rig.face.setBlink');
  assert.ok(worker.calls.expressions.includes('focus'), 'working hoe villager switches to focus on strike');
});

// ============================================================================
// 6. 距离 LOD 与视锥裁剪 + 渐进集成空值保护
// ============================================================================

test('VillagerAnimator: LOD tiers and frustum culling decimate updates and toggle detail/secondary/face', () => {
  // 纯函数分档验证
  const culled = evaluateVillagerLOD(100, false, 0, 0);
  assert.equal(culled.tier, 'culled');
  assert.equal(culled.shouldUpdate, false);

  const lod0 = evaluateVillagerLOD(LOD_MID_DIST * LOD_MID_DIST - 1, true, 1, 0);
  assert.equal(lod0.tier, 0);
  assert.equal(lod0.showDetail, true);
  assert.equal(lod0.runSecondary, true);
  assert.equal(lod0.runIK, true);
  assert.equal(lod0.runFace, true);
  assert.equal(lod0.frameStride, 1);

  const lod1Even = evaluateVillagerLOD((LOD_MID_DIST + 10) ** 2, true, 2, 0);
  const lod1Odd = evaluateVillagerLOD((LOD_MID_DIST + 10) ** 2, true, 3, 0);
  assert.equal(lod1Even.tier, 1);
  assert.equal(lod1Even.showDetail, false);
  assert.equal(lod1Even.runSecondary, false);
  assert.equal(lod1Even.runIK, false);
  assert.equal(lod1Even.runFace, true);
  assert.equal(lod1Even.shouldUpdate, true);
  assert.equal(lod1Odd.shouldUpdate, false);

  let lod2Updates = 0;
  for (let f = 0; f < 8; f++) {
    const r = evaluateVillagerLOD((LOD_FAR_DIST + 10) ** 2, true, f, 0);
    assert.equal(r.tier, 2);
    assert.equal(r.runFace, false);
    assert.equal(r.showDetail, false);
    if (r.shouldUpdate) lod2Updates++;
  }
  assert.equal(lod2Updates, 2, 'LOD2 (>70m) updates 1 out of every 4 frames');

  // 端到端相机视锥 + 三档距离验证
  clearPoseCache();
  const animator = new VillagerAnimator();
  const cam = new THREE.PerspectiveCamera(45, 1.6, 0.5, 400);
  cam.position.set(0, 6, 0);
  cam.lookAt(0, 0.8, -50);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();

  const near = createMockVillagerFig({ id: 'lod_near', mode: 'work', tool: 'hoe', x: 0, z: -20 });
  const mid = createMockVillagerFig({ id: 'lod_mid', mode: 'work', tool: 'hoe', x: 0, z: -50 });
  const far = createMockVillagerFig({ id: 'lod_far', mode: 'work', tool: 'hoe', x: 0, z: -90 });
  const behind = createMockVillagerFig({ id: 'lod_behind', mode: 'work', tool: 'hoe', x: 0, z: 30 });

  let midChanges = 0;
  let farChanges = 0;
  let prevMidTorso = null;
  let prevFarTorso = null;

  for (let i = 0; i < 20; i++) {
    animator.update([near.fig, mid.fig, far.fig, behind.fig], 1.0 + i * 0.05, 0.05, cam);
    if (prevMidTorso !== null && mid.rig.torsoPivot.rotation.x !== prevMidTorso) midChanges++;
    if (prevFarTorso !== null && far.rig.torsoPivot.rotation.x !== prevFarTorso) farChanges++;
    prevMidTorso = mid.rig.torsoPivot.rotation.x;
    prevFarTorso = far.rig.torsoPivot.rotation.x;
  }

  // 视锥外（相机背后）完全未更新
  assert.equal(behind.rig.torsoPivot.rotation.x, 0, 'off-frustum villager skipped completely');
  // LOD0 显示 detail，LOD1/LOD2 隐藏 detail
  assert.equal(near.rig.lod.detail[0].visible, true, 'LOD0 keeps detail visible');
  assert.equal(mid.rig.lod.detail[0].visible, false, 'LOD1 (>35m) hides detail meshes');
  assert.equal(far.rig.lod.detail[0].visible, false, 'LOD2 (>70m) hides detail meshes');
  // LOD1 约一半帧更新，LOD2 约 1/4 帧更新，且 LOD2 不调用眨眼/表情
  assert.ok(midChanges >= 7 && midChanges <= 12, `LOD1 updates ~1/2 frames (got ${midChanges}/19)`);
  assert.ok(farChanges >= 3 && farChanges <= 7, `LOD2 updates ~1/4 frames (got ${farChanges}/19)`);
  assert.equal(far.calls.blinks.length, 0, 'LOD2 (>70m) skips blink callbacks');
  assert.equal(far.calls.expressions.length, 0, 'LOD2 (>70m) skips expression callbacks');
});

test('VillagerAnimator: null-safe compatibility with legacy minimal rig (no secondary/face/lod/feet)', () => {
  clearPoseCache();
  const animator = new VillagerAnimator();
  const legacy = createMockVillagerFig({
    id: 'legacy_v1',
    mode: 'work',
    tool: 'hoe',
    withExtras: false
  });
  const cam = createCameraLookingAtOrigin(14, 5);
  assert.doesNotThrow(() => {
    for (let i = 0; i < 10; i++) {
      animator.update([legacy.fig], i * 0.02, 0.02, cam, () => 0);
    }
  });
  assert.ok(Number.isFinite(legacy.rig.rightArm.rotation.x));
  assert.ok(Number.isFinite(legacy.rig.headGroup.rotation.y));
});

// ============================================================================
// 7. 1×1 道路网格 BFS 寻路、无路避渠降级、步行步态与通勤 Crossfade
// ============================================================================

test('findRoadCommutePath: follows connected 1x1 road network via 4-neighbor BFS and respects node guard', () => {
  // 1. 初始村庄布局：A1（大队部）↔ B1/B2（熟田）已有连通初始土路
  const initState = createInitialState();
  const hq = initState.tiles.find((t) => t.id === 'A1');
  const fieldB1 = initState.tiles.find((t) => t.id === 'B1');
  const fieldB2 = initState.tiles.find((t) => t.id === 'B2');

  const roadKeySet = new Set(initState.roads.map((r) => `${r.gx},${r.gz}`));
  const pathA1B1 = findRoadCommutePath(initState, hq, fieldB1);
  assert.ok(pathA1B1.length >= 4, `A1->B1 uses starter road cells (len=${pathA1B1.length})`);
  assert.ok(Math.hypot(pathA1B1[0].x - hq.worldX, pathA1B1[0].z - hq.worldZ) < 0.01);
  assert.ok(Math.hypot(pathA1B1[pathA1B1.length - 1].x - fieldB1.worldX, pathA1B1[pathA1B1.length - 1].z - fieldB1.worldZ) < 0.01);

  // 中间所有路格节点均严格落在 1×1 道路中心线上
  for (let i = 1; i < pathA1B1.length - 1; i++) {
    const gx = Math.round(pathA1B1[i].x / GRID_CELL - 0.5);
    const gz = Math.round(pathA1B1[i].z / GRID_CELL - 0.5);
    assert.ok(roadKeySet.has(`${gx},${gz}`), `waypoint ${i} (${gx},${gz}) lies on starter road`);
  }

  const pathA1B2 = findRoadCommutePath(initState, hq, fieldB2);
  assert.ok(pathA1B2.length >= 4, `A1->B2 uses starter road cells (len=${pathA1B2.length})`);

  // 2. 自定义 L 形 1×1 路网：必须沿 L 形道路拐弯而非直线斜穿
  const lRoads = [
    { gx: -20, gz: -2, kind: 'dirt' },
    { gx: -19, gz: -2, kind: 'dirt' },
    { gx: -18, gz: -2, kind: 'dirt' },
    { gx: -17, gz: -2, kind: 'dirt' },
    { gx: -17, gz: -1, kind: 'dirt' },
    { gx: -17, gz: 0, kind: 'dirt' },
    { gx: -17, gz: 1, kind: 'dirt' },
    { gx: -17, gz: 2, kind: 'dirt' }
  ];
  const fromTile = { id: 'T1', kind: 'dorm', gx: -23, gz: -3, w: 3, d: 3, rotStep: 0 };
  const toTile = { id: 'T2', kind: 'field', gx: -16, gz: 1, w: 4, d: 4, rotStep: 0 };
  const lPath = findRoadCommutePath({ roads: lRoads }, fromTile, toTile);
  assert.ok(lPath.length >= 6, `L-road path traverses corner (${lPath.length} points)`);
  // 拐角路格 (-17, -2) -> (-33, -3) 必须在路径上
  const cornerWorldX = (-17 + 0.5) * GRID_CELL;
  const cornerWorldZ = (-2 + 0.5) * GRID_CELL;
  assert.ok(
    lPath.some((p) => Math.abs(p.x - cornerWorldX) < 0.01 && Math.abs(p.z - cornerWorldZ) < 0.01),
    'BFS route passes through the L-corner road centerline'
  );

  // 3. 节点上限保护：maxBfsNodes 极小时安全降级不卡死
  const capped = findRoadCommutePath({ roads: lRoads }, fromTile, toTile, { maxBfsNodes: 2 });
  assert.ok(Array.isArray(capped) && capped.length >= 2, 'node limit falls back safely');
});

test('findRoadCommutePath: degrades gracefully without roads and detours around canal when unbridged', () => {
  // 1. 平坦无路且不碰水渠：直接返回 2 点直线短途路径
  const flatA = { x: -24, z: 2 };
  const flatB = { x: -16, z: 6 };
  const direct = findRoadCommutePath({ roads: [] }, flatA, flatB);
  assert.equal(direct.length, 2, 'open flat land returns direct 2-point path');
  assert.deepEqual(direct[0], flatA);
  assert.deepEqual(direct[1], flatB);

  // 2. 中点落入古渠且未通桥：必须侧偏绕行，绝不让中点/绕行点落入 canal
  // 古渠主干经过 (9, 2)，取 (3, -2) -> (15, 6)，中点 (9, 2) 严格为 'canal'
  const westPt = { x: 3, z: -2 };
  const eastPt = { x: 15, z: 6 };
  const rawMid = { x: (westPt.x + eastPt.x) * 0.5, z: (westPt.z + eastPt.z) * 0.5 };
  assert.equal(getTerrainZone(rawMid.x, rawMid.z), 'canal', 'sanity: raw midpoint is inside canal');

  const detoured = findRoadCommutePath({ roads: [] }, westPt, eastPt);
  assert.equal(detoured.length, 3, 'canal-obstructed path inserts lateral detour waypoint');
  assert.notEqual(
    getTerrainZone(detoured[1].x, detoured[1].z),
    'canal',
    `detour waypoint (${detoured[1].x.toFixed(2)}, ${detoured[1].z.toFixed(2)}) stays outside canal`
  );

  // 3. 同侧微弯贴渠弦：侧偏绕行后整条折线零穿模水渠
  const sameSideA = { x: 0, z: 3 };
  const sameSideB = { x: 11, z: -6 };
  const sameSidePath = findRoadCommutePath({ roads: [] }, sameSideA, sameSideB);
  assert.ok(sameSidePath.length >= 2);
  for (let i = 0; i < sameSidePath.length - 1; i++) {
    const a = sameSidePath[i];
    const b = sameSidePath[i + 1];
    for (let s = 1; s < 6; s++) {
      const t = s / 6;
      const z = getTerrainZone(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
      assert.notEqual(z, 'canal', 'same-side detour keeps entire path out of canal');
    }
  }
});

test('VillagerAnimator: evalWalkTargetPose produces natural contralateral gait, knee flex, forward lean, and pelvis bob', () => {
  const pers = createVillagerPersonality('v_walker', 0.2);

  // 采样 1/4 周期（sin(ph) ≈ +1：左腿前迈、右臂前摆）与 3/4 周期（sin(ph) ≈ -1：右腿前迈、左臂前摆）
  const omega = 6.4 * pers.tempo;
  const tLeftFwd = (Math.PI * 0.5) / omega;
  const tRightFwd = (Math.PI * 1.5) / omega;
  const tMidStance = 0;

  const r1 = evalWalkTargetPose(tLeftFwd, pers);
  const r2 = evalWalkTargetPose(tRightFwd, pers);
  const rMid = evalWalkTargetPose(tMidStance, pers);

  // 对侧摆腿与摆臂（hipRx < 0 / arm.x < 0 为前摆）
  assert.ok(r1.pose.leftLeg.x < -0.25 && r1.pose.rightLeg.x > 0.25, 'left leg forward, right leg back at t1');
  assert.ok(r1.pose.rightArm.x < r1.pose.leftArm.x - 0.35, 'contralateral right arm forward at t1');
  assert.ok(r2.pose.rightLeg.x < -0.25 && r2.pose.leftLeg.x > 0.25, 'right leg forward, left leg back at t2');
  assert.ok(r2.pose.leftArm.x < r2.pose.rightArm.x - 0.35, 'contralateral left arm forward at t2');

  // 躯干轻微前倾 + 骨盆双倍步频起伏（中立支撑位高于跨步伸展位）
  assert.ok(r1.pose.torsoPivot.x > 0.03, `walking torso leans slightly forward (${r1.pose.torsoPivot.x})`);
  assert.ok(rMid.pose.bodyY > r1.pose.bodyY + 0.02, `pelvis bobs upward at mid-stance (${rMid.pose.bodyY} > ${r1.pose.bodyY})`);

  // 全周期膝盖只向后自然弯曲（kneeRx > 0），且空性格参数安全兼容
  for (let i = 0; i < 40; i++) {
    const res = evalWalkTargetPose(i * 0.05, i === 0 ? undefined : pers);
    assert.ok(res.pose.leftKnee.x > 0.02, 'left knee flexes naturally (>0)');
    assert.ok(res.pose.rightKnee.x > 0.02, 'right knee flexes naturally (>0)');
    assert.ok(Number.isFinite(res.pose.torsoPivot.y) && Number.isFinite(res.pose.bodyY));
  }
});

test('VillagerAnimator: commute walks along rotated-parent road path, follows terrain, turns smoothly, and crossfades to work on arrival', () => {
  clearPoseCache();
  const animator = new VillagerAnimator();

  // 模拟带旋转与偏移的建筑父节点 Group（验证世界↔局部坐标换算）
  const parentGroup = new THREE.Group();
  parentGroup.position.set(10, 0.5, -4);
  parentGroup.rotation.y = Math.PI / 2;

  const { fig, rig } = createMockVillagerFig({
    id: 'v_commute_1',
    mode: 'work',
    tool: 'sickle',
    x: 1.5,
    y: 0.32,
    z: -0.5,
    rotY: 0.4,
    phase: 0.2
  });
  parentGroup.add(fig);
  parentGroup.updateMatrixWorld(true);

  // 计算工位精确世界坐标（parentRotY = pi/2: wx = 10 + (-0.5) = 9.5, wz = -4 - 1.5 = -5.5）
  const workWorld = new THREE.Vector3();
  fig.getWorldPosition(workWorld);

  // L 形通勤路径：先向 +X 走 2.5m，再向 -Z 走 2.5m 抵达工位（总长 5.0m）
  const cornerPt = { x: workWorld.x, z: workWorld.z + 2.5 };
  const homePt = { x: cornerPt.x - 2.5, z: cornerPt.z };
  const commutePath = [homePt, cornerPt, { x: workWorld.x, z: workWorld.z }];

  fig.userData.commute = {
    path: commutePath,
    speed: 2.0,
    cycleDuration: 20,
    homeDwell: 2.0,
    initialPhase: 'inbound',
    initialProgress: 0,
    parentWorld: {
      x: parentGroup.position.x,
      y: parentGroup.position.y,
      z: parentGroup.position.z,
      rotY: parentGroup.rotation.y
    }
  };

  // 斜坡地形函数：验证行走过程中严格贴合 getTerrainHeight(wx, wz)
  const slopeTerrain = (wx, wz) => 0.4 + wx * 0.04 - wz * 0.02;

  const cam = new THREE.PerspectiveCamera(45, 1.6, 0.4, 400);
  cam.position.set(10, 12, 14);
  cam.lookAt(workWorld.x, 1.0, workWorld.z);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();

  let t = 0;
  const dt = 0.05;
  const worldPos = new THREE.Vector3();
  let maxSingleStepYawDelta = 0;
  let prevRotY = null;
  let seenWalkLegSwing = false;
  let arrivedTime = null;
  let torsoOnArrival = null;

  for (let step = 0; step < 90; step++) {
    t += dt;
    animator.update([fig], t, dt, cam, slopeTerrain);
    fig.getWorldPosition(worldPos);

    if (prevRotY !== null) {
      let dyaw = fig.rotation.y - prevRotY;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      maxSingleStepYawDelta = Math.max(maxSingleStepYawDelta, Math.abs(dyaw));
    }
    prevRotY = fig.rotation.y;

    const distToWork = Math.hypot(worldPos.x - workWorld.x, worldPos.z - workWorld.z);
    if (distToWork > 1.5) {
      // 行走中应紧贴地形高程，且双腿明显摆动
      const expectedY = slopeTerrain(worldPos.x, worldPos.z) + 0.04;
      assert.ok(
        Math.abs(worldPos.y - expectedY) < 0.12,
        `walking villager hugs terrain height (got ${worldPos.y.toFixed(3)}, expected ~${expectedY.toFixed(3)})`
      );
      if (Math.abs(rig.leftLeg.rotation.x - rig.rightLeg.rotation.x) > 0.3) {
        seenWalkLegSwing = true;
      }
      // 次级动作弹簧不超限幅
      for (const item of rig.secondary) {
        const rr = item.pivot.userData.restRot;
        assert.ok(Math.abs(item.pivot.rotation.x - rr.x) <= item.maxAngle + 1e-6);
        assert.ok(Math.abs(item.pivot.rotation.z - rr.z) <= item.maxAngle + 1e-6);
      }
    } else if (arrivedTime === null && distToWork < 0.02) {
      arrivedTime = t;
      torsoOnArrival = rig.torsoPivot.rotation.x;
    }
  }

  assert.ok(seenWalkLegSwing, 'villager swings legs naturally while walking');
  assert.ok(arrivedTime !== null, 'villager reaches workstation along road path');
  // 拐过 90° 弯道时每帧转向平滑，不瞬切
  assert.ok(maxSingleStepYawDelta < 0.75, `smooth corner turning without snap (maxStep=${maxSingleStepYawDelta.toFixed(3)})`);
  // 到岗首帧经 0.35s Crossfade 从步行微倾 (~0.09) 平滑过渡到割麦大前倾 (~0.34+)，绝不瞬切
  assert.ok(torsoOnArrival < 0.24, `crossfades smoothly on arrival instead of snapping (${torsoOnArrival})`);
  assert.ok(rig.torsoPivot.rotation.x > 0.26, `settles into sickle working posture after crossfade (${rig.torsoPivot.rotation.x})`);
  // 最终严格落回工位局部坐标，零漂移
  assert.ok(Math.abs(fig.position.x - 1.5) < 1e-6 && Math.abs(fig.position.z - (-0.5)) < 1e-6);
});

