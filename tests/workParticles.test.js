import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';

import {
  createWorkParticlesSystem,
  WORK_PARTICLE_KINDS,
  DEFAULT_MAX_PARTICLES,
  WORK_PARTICLE_SLEEP_DIST
} from '../src/world3d/WorkParticles3D.js';
import {
  VillagerAnimator,
  clearPoseCache,
  createVillagerPersonality
} from '../src/world3d/VillagerAnimator.js';

function createMockVillager({
  id = 'v_wp_1',
  mode = 'work',
  tool = 'hoe',
  x = 0,
  y = 0,
  z = 0,
  rotY = 0,
  phase = 0,
  commute = null
} = {}) {
  const root = new THREE.Group();
  root.position.set(x, y, z);
  root.rotation.y = rotY;

  const bodyRoot = new THREE.Bone();
  root.add(bodyRoot);
  const leftLeg = new THREE.Bone();
  const leftKnee = new THREE.Bone();
  leftLeg.add(leftKnee);
  bodyRoot.add(leftLeg);
  const rightLeg = new THREE.Bone();
  const rightKnee = new THREE.Bone();
  rightLeg.add(rightKnee);
  bodyRoot.add(rightLeg);
  const torsoPivot = new THREE.Bone();
  bodyRoot.add(torsoPivot);
  const leftArm = new THREE.Bone();
  const leftElbow = new THREE.Bone();
  leftArm.add(leftElbow);
  torsoPivot.add(leftArm);
  const rightArm = new THREE.Bone();
  const rightElbow = new THREE.Bone();
  rightArm.add(rightElbow);
  torsoPivot.add(rightArm);
  const headGroup = new THREE.Bone();
  torsoPivot.add(headGroup);

  root.userData = {
    villagerId: id,
    phase,
    baseX: x,
    baseY: y,
    baseZ: z,
    baseRotY: rotY,
    commute,
    rig: {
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
    }
  };
  return root;
}

function createLookAtCamera(camX, camY, camZ, targetX = 0, targetY = 0.85, targetZ = 0) {
  const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.4, 500);
  cam.position.set(camX, camY, camZ);
  cam.lookAt(targetX, targetY, targetZ);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

test('WorkParticles3D: creates 3 pooled InstancedMeshes with strict shadow/culling/no-transmission guardrails', () => {
  const sys = createWorkParticlesSystem();
  assert.equal(sys.getActiveCount(), 0);
  assert.ok(sys.group instanceof THREE.Group);
  assert.equal(sys.group.children.length, WORK_PARTICLE_KINDS.length);

  for (const child of sys.group.children) {
    assert.ok(child instanceof THREE.InstancedMesh);
    assert.equal(child.count, DEFAULT_MAX_PARTICLES);
    assert.equal(child.castShadow, false);
    assert.equal(child.receiveShadow, false);
    assert.equal(child.frustumCulled, false);
    assert.equal(child.visible, false);

    const mat = child.material;
    assert.ok(
      mat instanceof THREE.MeshLambertMaterial || mat instanceof THREE.MeshBasicMaterial,
      'particle material must be MeshLambertMaterial or MeshBasicMaterial'
    );
    assert.ok(!('transmission' in mat) || !(mat.transmission > 0), 'transmission is strictly forbidden');
  }

  sys.dispose();
});

test('WorkParticles3D: emits dirt/water/chaff, simulates parabolic arc, and recycles to zero scale on landing/expiry', () => {
  const sys = createWorkParticlesSystem(48);
  const dirtMesh = sys.group.children[0];
  const waterMesh = sys.group.children[1];
  const chaffMesh = sys.group.children[2];

  const spawnedDirt = sys.emit('dirt', 10, 2, -4, 6);
  const spawnedWater = sys.emit('water', 12, 2, -4, 5);
  const spawnedChaff = sys.emit('chaff', 14, 2, -4, 4);
  assert.equal(spawnedDirt, 6);
  assert.equal(spawnedWater, 5);
  assert.equal(spawnedChaff, 4);
  assert.equal(sys.getActiveCount(), 15);
  assert.equal(dirtMesh.visible, true);
  assert.equal(waterMesh.visible, true);
  assert.equal(chaffMesh.visible, true);

  // Sample slot 0 (dirt) height over parabolic trajectory
  const mat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();

  dirtMesh.getMatrixAt(0, mat);
  mat.decompose(pos, quat, scale);
  const y0 = pos.y;
  assert.ok(scale.x > 0, 'spawned particle should be visible with non-zero scale');

  // Step upward phase (~80ms)
  for (let i = 0; i < 5; i++) {
    sys.update(0.016, 15);
  }
  dirtMesh.getMatrixAt(0, mat);
  mat.decompose(pos, quat, scale);
  const yPeak = pos.y;
  assert.ok(yPeak > y0 + 0.05, `expected dirt particle to rise on parabola: y0=${y0}, yPeak=${yPeak}`);

  // Step through full flight until all particles land/expire (~1.5s)
  for (let i = 0; i < 100; i++) {
    sys.update(0.016, 15);
  }
  assert.equal(sys.getActiveCount(), 0);
  assert.equal(dirtMesh.visible, false);
  assert.equal(waterMesh.visible, false);
  assert.equal(chaffMesh.visible, false);

  // Recycled slot matrix must be scaled to 0 (upper 3x3 all zeros)
  dirtMesh.getMatrixAt(0, mat);
  assert.equal(mat.elements[0], 0);
  assert.equal(mat.elements[5], 0);
  assert.equal(mat.elements[10], 0);

  // Invalid inputs should degrade safely
  assert.equal(sys.emit('unknown_kind', 0, 0, 0, 5), 0);
  assert.equal(sys.emit('dirt', NaN, 0, 0, 5), 0);
  assert.equal(sys.emit('dirt', 0, 0, 0, 0), 0);
  assert.equal(sys.getActiveCount(), 0);

  sys.dispose();
});

test('WorkParticles3D: ring buffer safely overwrites slots above maxParticles across kinds', () => {
  const maxParticles = 12;
  const sys = createWorkParticlesSystem(maxParticles);
  const dirtMesh = sys.group.children[0];
  const waterMesh = sys.group.children[1];
  const chaffMesh = sys.group.children[2];

  sys.emit('dirt', 0, 0, 0, 10);
  assert.equal(sys.getActiveCount(), 10);

  // Overwrite wrap-around with water
  sys.emit('water', 1, 0, 1, 8);
  assert.equal(sys.getActiveCount(), maxParticles);

  // Overwrite entire buffer with chaff (> capacity single emit)
  sys.emit('chaff', 2, 0, 2, 30);
  assert.equal(sys.getActiveCount(), maxParticles);
  assert.equal(dirtMesh.visible, false, 'overwritten dirt mesh should auto-hide');
  assert.equal(waterMesh.visible, false, 'overwritten water mesh should auto-hide');
  assert.equal(chaffMesh.visible, true);

  // Coarse step expires everything cleanly
  sys.update(2.0, 12);
  assert.equal(sys.getActiveCount(), 0);
  assert.equal(chaffMesh.visible, false);

  sys.dispose();
});

test('WorkParticles3D: enters zero-cost silent sleep when cameraDist > 50 and resumes when closer', () => {
  const sys = createWorkParticlesSystem(24);
  const dirtMesh = sys.group.children[0];
  sys.emit('dirt', 0, 1, 0, 6);
  sys.update(0.016, 20);
  assert.equal(sys.group.visible, true);

  const beforeMat = new THREE.Matrix4();
  const afterMat = new THREE.Matrix4();
  dirtMesh.getMatrixAt(0, beforeMat);
  const versionBeforeSleep = dirtMesh.instanceMatrix.version;

  // Move camera beyond sleep distance (> 50m)
  sys.update(0.1, WORK_PARTICLE_SLEEP_DIST + 5);
  assert.equal(sys.group.visible, false, 'group must hide during far-distance sleep');
  assert.equal(dirtMesh.instanceMatrix.version, versionBeforeSleep, 'must not upload matrices while sleeping');
  dirtMesh.getMatrixAt(0, afterMat);
  assert.deepEqual(Array.from(afterMat.elements), Array.from(beforeMat.elements), 'positions must freeze while sleeping');

  // Emitting while sleeping is ignored at zero cost
  const activeBefore = sys.getActiveCount();
  assert.equal(sys.emit('water', 0, 1, 0, 6), 0);
  assert.equal(sys.getActiveCount(), activeBefore);

  // Return camera within active distance (<= 50m)
  sys.update(0.016, 30);
  assert.equal(sys.group.visible, true);
  assert.ok(dirtMesh.instanceMatrix.version > versionBeforeSleep, 'matrix buffer version should advance after waking');
  assert.equal(sys.emit('water', 0, 1, 0, 4), 4);
  assert.equal(sys.getActiveCount(), activeBefore + 4);

  // Dispose renders system inert
  sys.dispose();
  assert.equal(sys.getActiveCount(), 0);
  assert.equal(sys.emit('dirt', 0, 0, 0, 4), 0);
  sys.update(0.016, 10);
  assert.equal(sys.getActiveCount(), 0);
});

test('WorkParticles3D: source enforces zero per-frame allocations and zero transmission', () => {
  const srcPath = path.resolve(process.cwd(), 'src/world3d/WorkParticles3D.js');
  const src = fs.readFileSync(srcPath, 'utf8');

  assert.doesNotMatch(src, /transmission\s*:/, 'WorkParticles3D must never configure material transmission');

  const emitIdx = src.indexOf('function emit(');
  const updateIdx = src.indexOf('function update(');
  const disposeIdx = src.indexOf('function dispose(');
  assert.ok(emitIdx > 0 && updateIdx > emitIdx && disposeIdx > updateIdx);

  const hotLoopSrc = src.slice(emitIdx, disposeIdx);
  assert.doesNotMatch(hotLoopSrc, /new\s+THREE\./, 'emit/update must not allocate any THREE objects');
  assert.doesNotMatch(hotLoopSrc, /new\s+(Float32Array|Uint8Array|Array|Object)\b/, 'emit/update must not allocate buffers');
});

test('VillagerAnimator: emits onWorkImpact once per cycle on rising edge for hoe/shovel (dirt), sickle (chaff), bucket (water)', () => {
  clearPoseCache();
  const animator = new VillagerAnimator();

  const hoeFig = createMockVillager({ id: 'v_hoe', tool: 'hoe', x: 10, y: 1, z: 5, rotY: Math.PI / 2, phase: 0 });
  const shovelFig = createMockVillager({ id: 'v_shovel', tool: 'shovel', x: 12, y: 1, z: 5, rotY: 0, phase: 0.2 });
  const sickleFig = createMockVillager({ id: 'v_sickle', tool: 'sickle', x: 8, y: 1, z: 5, rotY: 0, phase: 0 });
  const bucketFig = createMockVillager({ id: 'v_bucket', tool: 'bucket', x: 6, y: 1, z: 5, rotY: 0, phase: 0 });
  const clipboardFig = createMockVillager({ id: 'v_clip', tool: 'clipboard', x: 4, y: 1, z: 5, rotY: 0, phase: 0 });
  const basketFig = createMockVillager({ id: 'v_basket', tool: 'basket', x: 2, y: 1, z: 5, rotY: 0, phase: 0 });
  const idleFig = createMockVillager({ id: 'v_idle', mode: 'idle', tool: 'hoe', x: 0, y: 1, z: 5, rotY: 0, phase: 0 });

  const cam = createLookAtCamera(8, 8, 22, 8, 1, 5);
  const getTerrainHeight = (x, z) => 1.0 + x * 0.05;

  const eventsByKind = { dirt: [], chaff: [], water: [] };
  const allEvents = [];
  const hooks = {
    onWorkImpact(ev) {
      allEvents.push(ev);
      if (eventsByKind[ev.kind]) eventsByKind[ev.kind].push(ev);
    }
  };

  // Run 4.0s at 60fps (~240 frames)
  const dt = 1 / 60;
  let t = 0;
  for (let i = 0; i < 240; i++) {
    animator.update(
      [hoeFig, shovelFig, sickleFig, bucketFig, clipboardFig, basketFig, idleFig],
      t,
      dt,
      cam,
      getTerrainHeight,
      null,
      hooks
    );
    t += dt;
  }

  // Hoe (~0.66Hz) + Shovel (~0.62Hz) over 4s -> ~2-3 cycles each => 4..6 total dirt events (never spamming 60/s!)
  assert.ok(eventsByKind.dirt.length >= 4 && eventsByKind.dirt.length <= 7, `expected 4-7 dirt impacts, got ${eventsByKind.dirt.length}`);
  // Sickle (~2.85 rad/s => ~0.45Hz) over 4s -> 1..2 chaff impacts
  assert.ok(eventsByKind.chaff.length >= 1 && eventsByKind.chaff.length <= 3, `expected 1-3 chaff impacts, got ${eventsByKind.chaff.length}`);
  // Bucket (~2.1 rad/s => ~0.33Hz) over 4s -> 1..2 water impacts
  assert.ok(eventsByKind.water.length >= 1 && eventsByKind.water.length <= 3, `expected 1-3 water impacts, got ${eventsByKind.water.length}`);

  // Verify hoe world-space impact coordinate lies in front of rotated villager (+X when rotY = PI/2) and follows terrain height
  const hoeEvents = eventsByKind.dirt.filter((e) => e.x < 11.2);
  assert.ok(hoeEvents.length >= 2, 'hoe villager should emit dirt impacts');
  for (const ev of hoeEvents) {
    assert.ok(ev.x > 10.4 && ev.x < 10.9, `expected hoe impact ahead along +X (~10.62), got ${ev.x}`);
    assert.ok(Math.abs(ev.z - 5.05) < 0.25, `expected hoe impact near z=5.05, got ${ev.z}`);
    const expectedGround = getTerrainHeight(ev.x, ev.z);
    assert.ok(Math.abs(ev.y - (expectedGround + 0.05)) < 0.02, `expected terrain-aligned y, got ${ev.y}`);
  }

  // Clipboard, basket, and idle villagers must emit zero events
  const nonEmittingAnimator = new VillagerAnimator();
  const nonEmittingEvents = [];
  for (let i = 0; i < 180; i++) {
    nonEmittingAnimator.update(
      [clipboardFig, basketFig, idleFig],
      i * dt,
      dt,
      cam,
      getTerrainHeight,
      null,
      { onWorkImpact: (ev) => nonEmittingEvents.push(ev) }
    );
  }
  assert.equal(nonEmittingEvents.length, 0, 'clipboard/basket/idle villagers must never emit work impacts');
});

test('VillagerAnimator: suppresses onWorkImpact during commuting walk and at far LOD (> 35m / > 45m), and remains backwards-compatible without hooks', () => {
  clearPoseCache();
  const animator = new VillagerAnimator();

  // Commuting villager currently walking along path
  const walkingFig = createMockVillager({
    id: 'v_walk_commute',
    mode: 'work',
    tool: 'hoe',
    x: 0,
    y: 0,
    z: 0,
    commute: {
      path: [
        { x: 0, z: 0 },
        { x: 20, z: 0 }
      ],
      initialPhase: 'inbound',
      initialProgress: 0.1,
      speed: 1.0
    }
  });

  // Far villager at 52m (> 35m LOD0 and > 45m guard)
  const farFig = createMockVillager({
    id: 'v_far',
    mode: 'work',
    tool: 'hoe',
    x: 0,
    y: 0,
    z: -52
  });

  const cam = createLookAtCamera(0, 5, 10, 0, 0.85, -20);
  const events = [];
  const dt = 1 / 60;

  // Step 3s: walkingFig stays in 'inbound' walk (speed=1.0 over 18m remaining), farFig stays at 62m distance
  for (let i = 0; i < 180; i++) {
    animator.update([walkingFig, farFig], i * dt, dt, cam, null, null, {
      onWorkImpact: (ev) => events.push(ev)
    });
  }
  assert.equal(events.length, 0, 'walking and far-LOD (>45m) villagers must not emit impacts');

  // Legacy 6-arg invocation (no hooks parameter) works seamlessly
  const legacyFig = createMockVillager({ id: 'v_legacy', mode: 'work', tool: 'hoe', x: 0, y: 0, z: 0 });
  assert.doesNotThrow(() => {
    for (let i = 0; i < 120; i++) {
      animator.update([legacyFig], i * dt, dt, cam, null, null);
    }
  });
});

test('End-to-end integration: VillagerAnimator hooks drive WorkParticles3D cleanly', () => {
  clearPoseCache();
  const animator = new VillagerAnimator();
  const particles = createWorkParticlesSystem(96);

  const fig = createMockVillager({ id: 'v_e2e', mode: 'work', tool: 'hoe', x: 0, y: 0, z: 0, phase: 0 });
  const pers = createVillagerPersonality('v_e2e', 0);
  const cam = createLookAtCamera(0, 6, 12, 0, 0.85, 0);
  const hooks = {
    onWorkImpact: (ev) => particles.emit(ev.kind, ev.x, ev.y, ev.z)
  };

  let peakActive = 0;
  let impactCalls = 0;
  const countedHooks = {
    onWorkImpact: (ev) => {
      impactCalls++;
      hooks.onWorkImpact(ev);
    }
  };

  const dt = 1 / 60;
  // Simulate 2 full strike cycles
  const simSec = (2.1 / (0.66 * pers.tempo));
  const frames = Math.ceil(simSec / dt);
  for (let i = 0; i < frames; i++) {
    animator.update([fig], i * dt, dt, cam, null, null, countedHooks);
    particles.update(dt, 14);
    const active = particles.getActiveCount();
    if (active > peakActive) peakActive = active;
  }

  assert.equal(impactCalls, 2, `expected exactly 2 strike impacts over 2.1 cycles, got ${impactCalls}`);
  assert.ok(peakActive >= 7, `expected active particles from dirt bursts, peak=${peakActive}`);

  // Let remaining particles finish flying
  for (let i = 0; i < 80; i++) {
    particles.update(dt, 14);
  }
  assert.equal(particles.getActiveCount(), 0);
  particles.dispose();
});
