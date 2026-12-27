import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import {
  AmbientLife3D,
  AMBIENT_SEASONS,
  AMBIENT_SLEEP_DIST,
  AMBIENT_BIRD_COUNT,
  AMBIENT_PARTICLE_COUNT,
  resolveAmbientSeason
} from '../src/world3d/AmbientLife3D.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function assertAllMatricesFinite(mesh, label) {
  const mat = new THREE.Matrix4();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, mat);
    for (let e = 0; e < 16; e++) {
      assert.ok(
        Number.isFinite(mat.elements[e]),
        `${label} slot ${i} matrix element[${e}] must be finite, got ${mat.elements[e]}`
      );
    }
  }
}

function getInstancePosition(mesh, index, outVec = new THREE.Vector3()) {
  const mat = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  mesh.getMatrixAt(index, mat);
  mat.decompose(outVec, quat, scale);
  return { pos: outVec, quat, scale, mat };
}

test('AmbientLife3D: instantiates exactly 2 InstancedMeshes (drawCalls <= 2) with strict shadow/culling/no-transmission guardrails', () => {
  const ambient = new AmbientLife3D();

  assert.equal(AMBIENT_SLEEP_DIST, 95);
  assert.equal(AMBIENT_BIRD_COUNT, 14);
  assert.equal(AMBIENT_PARTICLE_COUNT, 48);
  assert.deepEqual(AMBIENT_SEASONS, ['春', '夏', '秋', '冬']);

  assert.ok(ambient.group instanceof THREE.Group);
  assert.equal(ambient.group.children.length, 2, 'must contain exactly 2 InstancedMeshes (birdMesh + ambientMesh)');
  assert.ok(ambient.birdMesh instanceof THREE.InstancedMesh);
  assert.ok(ambient.ambientMesh instanceof THREE.InstancedMesh);
  assert.equal(ambient.birdMesh.count, 14);
  assert.equal(ambient.ambientMesh.count, 48);

  const stats = ambient.getStats();
  assert.equal(stats.activeBirds, 14);
  assert.equal(stats.activeParticles, 48);
  assert.equal(stats.season, '春');
  assert.equal(stats.sleeping, false);
  assert.ok(stats.drawCalls <= 2 && stats.drawCalls === 2);

  for (const mesh of [ambient.birdMesh, ambient.ambientMesh]) {
    assert.equal(mesh.castShadow, false, `${mesh.name} castShadow must be false`);
    assert.equal(mesh.receiveShadow, false, `${mesh.name} receiveShadow must be false`);
    assert.equal(mesh.frustumCulled, false, `${mesh.name} frustumCulled must be false`);

    const mat = mesh.material;
    assert.ok(
      mat instanceof THREE.MeshLambertMaterial || mat instanceof THREE.MeshBasicMaterial,
      `${mesh.name} must use lightweight MeshLambertMaterial/MeshBasicMaterial`
    );
    assert.ok(!(mat instanceof THREE.MeshPhysicalMaterial), 'MeshPhysicalMaterial is strictly forbidden');
    assert.ok(!('transmission' in mat) || !(mat.transmission > 0), 'transmission is strictly forbidden');

    // Geometry vertex buffers must be valid and finite
    const posAttr = mesh.geometry.getAttribute('position');
    assert.ok(posAttr && posAttr.count >= 6);
    for (let i = 0; i < posAttr.array.length; i++) {
      assert.ok(Number.isFinite(posAttr.array[i]), `${mesh.name} geometry vertex must be finite`);
    }
  }

  assertAllMatricesFinite(ambient.birdMesh, 'initial birdMesh');
  assertAllMatricesFinite(ambient.ambientMesh, 'initial ambientMesh');

  ambient.dispose();
});

test('AmbientLife3D: switches all 4 seasons zero-allocation (by Chinese label and termIndex) with distinct colors, bird counts, and NaN-free motion', () => {
  const ambient = new AmbientLife3D({ season: '春' });
  const origBirdMat = ambient.birdMesh.material;
  const origBirdGeo = ambient.birdMesh.geometry;
  const origParticleMat = ambient.ambientMesh.material;
  const origParticleGeo = ambient.ambientMesh.geometry;

  const seasonColorSignatures = {};
  const seasonEmissiveHex = {};
  const seasonActiveBirds = {};
  const colorScratch = new THREE.Color();

  let elapsed = 0;
  const dt = 1 / 60;

  for (const season of AMBIENT_SEASONS) {
    // Advance 30 frames (~0.5s)
    ambient.update(dt, elapsed, season, 42);
    const birdBefore = getInstancePosition(ambient.birdMesh, 0);
    const particleBefore = getInstancePosition(ambient.ambientMesh, 0);

    for (let f = 1; f <= 30; f++) {
      elapsed += dt;
      ambient.update(dt, elapsed, season, 42);
    }

    const birdAfter = getInstancePosition(ambient.birdMesh, 0);
    const particleAfter = getInstancePosition(ambient.ambientMesh, 0);

    // Must never recreate geometries or materials on season switch
    assert.equal(ambient.birdMesh.material, origBirdMat, 'birdMesh material must be reused');
    assert.equal(ambient.birdMesh.geometry, origBirdGeo, 'birdMesh geometry must be reused');
    assert.equal(ambient.ambientMesh.material, origParticleMat, 'ambientMesh material must be reused');
    assert.equal(ambient.ambientMesh.geometry, origParticleGeo, 'ambientMesh geometry must be reused');

    // Positions must evolve with zero NaN across every slot
    assertAllMatricesFinite(ambient.birdMesh, `birdMesh (${season})`);
    assertAllMatricesFinite(ambient.ambientMesh, `ambientMesh (${season})`);
    assert.ok(
      birdBefore.pos.distanceTo(birdAfter.pos) > 0.2,
      `bird should soar across sky in ${season}`
    );
    assert.ok(
      particleBefore.pos.distanceTo(particleAfter.pos) > 0.05,
      `ambient particles should animate in ${season}`
    );

    const stats = ambient.getStats();
    assert.equal(stats.season, season);
    assert.equal(stats.sleeping, false);
    assert.equal(stats.drawCalls, 2);
    assert.equal(stats.activeParticles, 48);
    seasonActiveBirds[season] = stats.activeBirds;

    // Every active bird strictly flies within y = 14..26m; inactive birds are zero-scaled
    for (let i = 0; i < AMBIENT_BIRD_COUNT; i++) {
      const b = getInstancePosition(ambient.birdMesh, i);
      if (i < stats.activeBirds) {
        assert.ok(
          b.pos.y >= 14.0 && b.pos.y <= 26.0,
          `active bird ${i} in ${season} must stay in y=14..26m, got ${b.pos.y}`
        );
        assert.ok(b.scale.x > 0 && b.scale.y > 0 && b.scale.z > 0, 'active bird must have positive scale');
      } else {
        assert.equal(b.mat.elements[0], 0, `inactive bird ${i} in ${season} must be zero-scaled`);
        assert.equal(b.mat.elements[5], 0, `inactive bird ${i} in ${season} must be zero-scaled`);
        assert.equal(b.mat.elements[10], 0, `inactive bird ${i} in ${season} must be zero-scaled`);
      }
    }

    // Summer fireflies stay low over ancient canal & groves (y < 5.2m)
    if (season === '夏') {
      for (let i = 0; i < AMBIENT_PARTICLE_COUNT; i++) {
        const p = getInstancePosition(ambient.ambientMesh, i);
        assert.ok(
          p.pos.y >= 0.3 && p.pos.y <= 5.2,
          `summer firefly ${i} should float low over canal/groves, got y=${p.pos.y}`
        );
      }
    }

    // Capture season color signature
    ambient.ambientMesh.getColorAt(0, colorScratch);
    seasonColorSignatures[season] = colorScratch.getHex();
    seasonEmissiveHex[season] = ambient.ambientMesh.material.emissive.getHex();
  }

  // All 4 seasons must have distinct particle colors and distinct emissive moods
  assert.equal(
    new Set(Object.values(seasonColorSignatures)).size,
    4,
    `each season must have a distinct particle palette: ${JSON.stringify(seasonColorSignatures)}`
  );
  assert.equal(
    new Set(Object.values(seasonEmissiveHex)).size,
    4,
    `each season must configure a distinct emissive tint: ${JSON.stringify(seasonEmissiveHex)}`
  );

  // Spring/Summer have full flock (14), Autumn/Winter scale down gracefully
  assert.equal(seasonActiveBirds['春'], 14);
  assert.equal(seasonActiveBirds['夏'], 14);
  assert.ok(seasonActiveBirds['秋'] < 14 && seasonActiveBirds['秋'] > 0);
  assert.ok(seasonActiveBirds['冬'] < seasonActiveBirds['秋'] && seasonActiveBirds['冬'] > 0);

  // Also verify numeric termIndex mapping (0..5 春, 6..11 夏, 12..17 秋, 18..23 冬, plus negative/wrap)
  assert.equal(resolveAmbientSeason(0), '春');
  assert.equal(resolveAmbientSeason(8), '夏');
  assert.equal(resolveAmbientSeason(15), '秋');
  assert.equal(resolveAmbientSeason(21), '冬');
  assert.equal(resolveAmbientSeason(-1), '冬');
  assert.equal(resolveAmbientSeason(26), '春');

  ambient.update(dt, elapsed + dt, 14, 38);
  assert.equal(ambient.getStats().season, '秋');
  ambient.update(dt, elapsed + 2 * dt, 22, 38);
  assert.equal(ambient.getStats().season, '冬');

  ambient.dispose();
});

test('AmbientLife3D: enters zero-cost sleep when cameraDist > 95 and wakes cleanly when zooming back in', () => {
  const ambient = new AmbientLife3D({ season: '春' });
  ambient.update(0.016, 1.0, '春', 45);
  assert.equal(ambient.group.visible, true);
  assert.equal(ambient.getStats().sleeping, false);
  assert.equal(ambient.getStats().drawCalls, 2);

  // Snapshot matrix versions and slot 0 transforms right before sleep
  const birdVerBefore = ambient.birdMesh.instanceMatrix.version;
  const partVerBefore = ambient.ambientMesh.instanceMatrix.version;
  const birdMatBefore = new THREE.Matrix4();
  const partMatBefore = new THREE.Matrix4();
  ambient.birdMesh.getMatrixAt(0, birdMatBefore);
  ambient.ambientMesh.getMatrixAt(0, partMatBefore);

  // Move camera past sleep threshold (> 95m)
  ambient.update(0.05, 2.5, '秋', AMBIENT_SLEEP_DIST + 1);
  ambient.update(0.05, 4.0, '秋', 140);

  assert.equal(ambient.group.visible, false, 'group must hide during far-panorama sleep');
  const sleepStats = ambient.getStats();
  assert.equal(sleepStats.sleeping, true);
  assert.equal(sleepStats.drawCalls, 0);
  assert.equal(sleepStats.activeBirds, 0);
  assert.equal(sleepStats.activeParticles, 0);

  // Zero GPU matrix uploads and completely frozen transforms while sleeping
  assert.equal(ambient.birdMesh.instanceMatrix.version, birdVerBefore, 'must not upload bird matrices while sleeping');
  assert.equal(
    ambient.ambientMesh.instanceMatrix.version,
    partVerBefore,
    'must not upload particle matrices while sleeping'
  );
  const birdMatDuring = new THREE.Matrix4();
  const partMatDuring = new THREE.Matrix4();
  ambient.birdMesh.getMatrixAt(0, birdMatDuring);
  ambient.ambientMesh.getMatrixAt(0, partMatDuring);
  assert.deepEqual(Array.from(birdMatDuring.elements), Array.from(birdMatBefore.elements));
  assert.deepEqual(Array.from(partMatDuring.elements), Array.from(partMatBefore.elements));

  // Boundary check: exactly 95m wakes back up and applies the latest season
  ambient.update(0.016, 4.5, '秋', AMBIENT_SLEEP_DIST);
  assert.equal(ambient.group.visible, true);
  const wakeStats = ambient.getStats();
  assert.equal(wakeStats.sleeping, false);
  assert.equal(wakeStats.season, '秋');
  assert.equal(wakeStats.drawCalls, 2);
  assert.ok(ambient.birdMesh.instanceMatrix.version > birdVerBefore, 'bird matrix version should advance on wake');
  assert.ok(
    ambient.ambientMesh.instanceMatrix.version > partVerBefore,
    'particle matrix version should advance on wake'
  );

  ambient.dispose();
});

test('AmbientLife3D: degrades safely on NaN/invalid inputs and becomes inert after idempotent dispose()', () => {
  const ambient = new AmbientLife3D({ season: '夏' });

  assert.doesNotThrow(() => {
    ambient.update(NaN, NaN, 'unknown_season', NaN);
    ambient.update(-1, Infinity, null, 30);
    ambient.update(5.0, 12.0, undefined, 30);
  });

  assert.equal(ambient.getStats().season, '夏');
  assertAllMatricesFinite(ambient.birdMesh, 'post-invalid-input birdMesh');
  assertAllMatricesFinite(ambient.ambientMesh, 'post-invalid-input ambientMesh');

  // Dispose must be idempotent and render update() a safe no-op
  ambient.dispose();
  ambient.dispose();

  const statsAfterDispose = ambient.getStats();
  assert.equal(statsAfterDispose.drawCalls, 0);
  assert.equal(statsAfterDispose.activeBirds, 0);
  assert.equal(statsAfterDispose.activeParticles, 0);
  assert.equal(ambient.group.visible, false);

  const birdVerDisposed = ambient.birdMesh.instanceMatrix.version;
  ambient.update(0.016, 20.0, '冬', 25);
  assert.equal(ambient.birdMesh.instanceMatrix.version, birdVerDisposed);
  assert.equal(ambient.group.visible, false);
});

test('AmbientLife3D: static source scan enforces zero hot-loop allocations, zero MeshPhysicalMaterial, and zero transmission', () => {
  const srcPath = path.join(REPO_ROOT, 'src/world3d/AmbientLife3D.js');
  const src = fs.readFileSync(srcPath, 'utf8');

  // Strict global rendering guardrails
  assert.doesNotMatch(src, /transmission/, 'AmbientLife3D must never use transmission');
  assert.doesNotMatch(src, /MeshPhysicalMaterial/, 'AmbientLife3D must never use MeshPhysicalMaterial');

  // Extract hot-loop runtime section from _applySeason through dispose()
  const applyIdx = src.indexOf('_applySeason(');
  const disposeIdx = src.indexOf('dispose()');
  assert.ok(applyIdx > 0 && disposeIdx > applyIdx, 'expected runtime methods between _applySeason and dispose');

  const hotLoopSrc = src.slice(applyIdx, disposeIdx);
  assert.doesNotMatch(hotLoopSrc, /new\s+THREE\./, 'runtime update/season loop must not allocate any THREE.* objects');
  assert.doesNotMatch(
    hotLoopSrc,
    /new\s+(Float32Array|Uint8Array|Uint32Array|Int32Array|Array|Object)\b/,
    'runtime update/season loop must not allocate typed arrays or containers'
  );
});
