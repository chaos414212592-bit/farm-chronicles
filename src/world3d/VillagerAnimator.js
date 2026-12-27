import * as THREE from 'three';
import {
  IK_SAMPLE_INTERVAL,
  DEFAULT_WALK_SPEED,
  COMMUTE_MIN_CYCLE,
  COMMUTE_MAX_CYCLE,
  COMMUTE_TURN_RATE,
  COMMUTE_CACHE_TTL,
  clamp,
  lerp,
  smoothstep,
  wrapAngle,
  hashString,
  solveTwoBoneLegIK,
  updateFootIKSample,
  buildCommuteRuntime,
  stepCommuteRuntime
} from './villager/villagerCommute.js';
import {
  JOINT_NAMES,
  OVERLAP_JOINTS,
  GAZE_MAX_DIST,
  GAZE_MAX_YAW,
  GAZE_MAX_PITCH,
  MAX_SPRING_DT,
  SPRING_PARAMS,
  createVillagerPersonality,
  valueNoise1D,
  fbmNoise1D,
  stepDampedSpring,
  stepSpringStiffnessDamping,
  createJointSpring3,
  computeClampedGaze,
  createBlinkState,
  stepBlinkState,
  createEmptyPose,
  copyPose,
  blendPose,
  evalWorkStrikeCycle,
  evalIdleTargetPose,
  evalClipboardTargetPose,
  evalSickleTargetPose,
  evalCarryTargetPose,
  evalStrikeTargetPose,
  evalWalkTargetPose,
  evaluateActionTargetPose,
  applyProceduralMicroMotion,
  resetSecondaryToRest,
  updateSecondarySprings,
  updateVillagerFace
} from './villager/villagerPoses.js';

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

export {
  JOINT_NAMES,
  OVERLAP_JOINTS,
  GAZE_MAX_DIST,
  GAZE_MAX_YAW,
  GAZE_MAX_PITCH,
  IK_SAMPLE_INTERVAL,
  MAX_SPRING_DT,
  DEFAULT_WALK_SPEED,
  COMMUTE_MIN_CYCLE,
  COMMUTE_MAX_CYCLE,
  COMMUTE_TURN_RATE,
  COMMUTE_CACHE_TTL,
  clamp,
  lerp,
  smoothstep,
  wrapAngle,
  hashString,
  createVillagerPersonality,
  valueNoise1D,
  fbmNoise1D,
  stepDampedSpring,
  stepSpringStiffnessDamping,
  solveTwoBoneLegIK,
  computeClampedGaze,
  createBlinkState,
  stepBlinkState,
  createEmptyPose,
  copyPose,
  blendPose,
  evalWorkStrikeCycle,
  evalIdleTargetPose,
  evalClipboardTargetPose,
  evalSickleTargetPose,
  evalCarryTargetPose,
  evalStrikeTargetPose,
  evalWalkTargetPose,
  evaluateActionTargetPose,
  applyProceduralMicroMotion
};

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
// 主动画控制器类 VillagerAnimator
// ============================================================================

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
          ? buildCommuteRuntime(fig, st.commuteRef, st.villagerId, st.personality, timeSec, _commuteCache)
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
      ? buildCommuteRuntime(fig, commuteRef, villagerId, personality, timeSec, _commuteCache)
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
    resetSecondaryToRest(rig, state);
  }

  _updateFootIKSample(fig, rig, state, timeSec, getTerrainHeight) {
    updateFootIKSample(fig, rig, state, timeSec, getTerrainHeight, this._tmpVecA, this._tmpVecB);
  }

  _updateSecondarySprings(fig, rig, state, timeSec, dt, torsoPitchVel, torsoYawVel) {
    updateSecondarySprings(
      fig,
      rig,
      state,
      timeSec,
      dt,
      torsoPitchVel,
      torsoYawVel,
      this._tmpVecA,
      this._tmpVecB,
      this._tmpVecC,
      this._tmpQuat
    );
  }

  _stepCommute(fig, rig, state, timeSec, dt, getTerrainHeight, speedMul = 1.0) {
    return stepCommuteRuntime(
      fig,
      rig,
      state,
      timeSec,
      dt,
      getTerrainHeight,
      speedMul,
      this._scratchWalkSample,
      _commuteCache
    );
  }

  _updateFace(rig, state, dt, talkIntensity, effortIntensity, effectiveMode = rig.mode) {
    updateVillagerFace(rig, state, dt, talkIntensity, effortIntensity, effectiveMode);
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
