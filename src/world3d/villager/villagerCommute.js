/**
 * villagerCommute.js — 3D 社员通勤路径插值、坡面 2-Bone 脚贴地 IK 与通用基础数学
 */

export const IK_SAMPLE_INTERVAL = 0.5;
export const DEFAULT_WALK_SPEED = 1.35;
export const COMMUTE_MIN_CYCLE = 18;
export const COMMUTE_MAX_CYCLE = 32;
export const COMMUTE_TURN_RATE = 10.0;
export const COMMUTE_CACHE_TTL = 6.0;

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

export function nextRand01(seedState) {
  seedState.s = (Math.imul(seedState.s, 1664525) + 1013904223) >>> 0;
  return seedState.s / 4294967296;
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

export function updateFootIKSample(fig, rig, state, timeSec, getTerrainHeight, tmpVecA, tmpVecB) {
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
    leftMarker.getWorldPosition(tmpVecA);
    rightMarker.getWorldPosition(tmpVecB);
    lx = tmpVecA.x;
    lz = tmpVecA.z;
    rx = tmpVecB.x;
    rz = tmpVecB.z;
  } else {
    // 兼容旧 rig（无 rig.feet 标记）：按站位左右 ±0.092m 采样
    fig.getWorldPosition(tmpVecA);
    const e = fig.matrixWorld.elements;
    // 局部 +X 轴世界方向为列 0 (e[0], e[2])
    const xLen = Math.hypot(e[0], e[2]) || 1;
    const ux = e[0] / xLen;
    const uz = e[2] / xLen;
    const hipHalf = 0.092 * (fig.scale?.x || 1);
    lx = tmpVecA.x + ux * hipHalf;
    lz = tmpVecA.z + uz * hipHalf;
    rx = tmpVecA.x - ux * hipHalf;
    rz = tmpVecA.z - uz * hipHalf;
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

// ============================================================================
// 通勤路径采样与状态机辅助（零每帧 GC 分配）
// ============================================================================

export function computeCommutePathSig(path) {
  const n = path.length;
  const p0 = path[0];
  const pn = path[n - 1];
  const pm = path[n >> 1];
  return `${n}:${Math.round(p0.x * 4)},${Math.round(p0.z * 4)}->${Math.round(pm.x * 4)},${Math.round(pm.z * 4)}->${Math.round(pn.x * 4)},${Math.round(pn.z * 4)}`;
}

export function sampleCommutePolyline(path, cumLens, totalLen, dist, dirSign, outSample) {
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

export function buildCommuteRuntime(fig, commute, villagerId, personality, timeSec, commuteCache) {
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
    const cached = commuteCache && commuteCache.get(villagerId);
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

export function stepCommuteRuntime(fig, rig, state, timeSec, dt, getTerrainHeight, speedMul = 1.0, scratchWalkSample = null, commuteCache = null) {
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
      scratchWalkSample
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
  if (state.villagerId && commuteCache) {
    let cached = commuteCache.get(state.villagerId);
    if (!cached) {
      cached = {
        sig: cs.sig,
        phase: cs.phase,
        dist: cs.dist,
        timer: cs.timer,
        localYaw: cs.localYaw,
        time: timeSec
      };
      commuteCache.set(state.villagerId, cached);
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
