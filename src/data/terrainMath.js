// Pure-JS 2m micro-grid, canal distance, terrain elevation & zone math (ZERO Three.js dependency)

export const MAP_SIZE = { width: 300, depth: 228 }; // 68,400 m² (~10× expanded Jianghuai basin)
export const WORLD_BOUNDS = { minX: -136, maxX: 136, minZ: -102, maxZ: 102 };
export const GRID_CELL = 2;
export const GRID_BOUNDS = { minGx: -64, maxGx: 63, minGz: -48, maxGz: 47 }; // 128×96 = 12,288 buildable cells (-128..+128m × -96..+96m)

export const CANAL_POINTS_2D = [
  [148, -94],
  [116, -74],
  [84, -52],
  [54, -30],
  [32, -16],
  [15, -4],
  [9, 2],
  [2, 8],
  [-14, 22],
  [-38, 40],
  [-68, 58],
  [-104, 80],
  [-148, 106]
];

// Catmull-Rom 2D interpolation helper (uniform tension 0.5)
function catmullRom1D(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function buildCanalSamples(points, subdivPerSeg = 18) {
  const out = [];
  const n = points.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(n - 1, i + 2)];
    const steps = i === n - 2 ? subdivPerSeg : subdivPerSeg - 1;
    for (let s = 0; s <= steps; s++) {
      const t = s / subdivPerSeg;
      out.push([
        catmullRom1D(p0[0], p1[0], p2[0], p3[0], t),
        catmullRom1D(p0[1], p1[1], p2[1], p3[1], t)
      ]);
    }
  }
  return out;
}

// 12 segments × 18 subdivisions + 1 = 217 dense samples across the ~360m waterway
export const CANAL_SAMPLES_2D = buildCanalSamples(CANAL_POINTS_2D, 18);

// Precomputed per-segment AABB chunks for exact, fast distToCanal2D pruning
const CANAL_CHUNKS = (() => {
  const chunks = [];
  const segCount = CANAL_POINTS_2D.length - 1;
  const sub = 18;
  for (let c = 0; c < segCount; c++) {
    const start = c * sub;
    const end = Math.min(CANAL_SAMPLES_2D.length - 1, (c + 1) * sub);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = start; i <= end; i++) {
      const p = CANAL_SAMPLES_2D[i];
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minZ) minZ = p[1];
      if (p[1] > maxZ) maxZ = p[1];
    }
    chunks.push({ start, end, minX, maxX, minZ, maxZ });
  }
  return chunks;
})();

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function distToSegmentSq2D(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-9) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  let t = ((px - ax) * vx + (pz - az) * vz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const dx = px - (ax + t * vx);
  const dz = pz - (az + t * vz);
  return dx * dx + dz * dz;
}

export function distToCanal2D(x, z) {
  let minSq = 999999;
  for (let c = 0; c < CANAL_CHUNKS.length; c++) {
    const ch = CANAL_CHUNKS[c];
    const dxBox = x < ch.minX ? ch.minX - x : x > ch.maxX ? x - ch.maxX : 0;
    const dzBox = z < ch.minZ ? ch.minZ - z : z > ch.maxZ ? z - ch.maxZ : 0;
    if (dxBox * dxBox + dzBox * dzBox >= minSq) continue;
    for (let i = ch.start; i < ch.end; i++) {
      const a = CANAL_SAMPLES_2D[i];
      const b = CANAL_SAMPLES_2D[i + 1];
      const dSq = distToSegmentSq2D(x, z, a[0], a[1], b[0], b[1]);
      if (dSq < minSq) minSq = dSq;
    }
  }
  return Math.sqrt(minSq);
}

// Continuous Jianghuai terrain heightfield matching TerrainAndFoliage.js exactly
export function getTerrainHeight(x, z) {
  let h = 0;

  // 1. Northern Multi-Ridge Mountain Slope (z < -14): gentle terraced foothills (-14..-36) rising up to +13.5m
  let northT = 0;
  if (z < -14) {
    northT = Math.max(0, Math.min(1, (-14 - z) / 86));
    const baseRise = northT * 3.0 + northT * northT * 8.4;
    const ridge1 = Math.sin(x * 0.045) * Math.cos(z * 0.055) * 1.55;
    const ridge2 = Math.sin(x * 0.095 + 1.1) * Math.cos(z * 0.085 - 0.6) * 0.55;
    h += baseRise + (ridge1 + ridge2) * (northT * (1.2 - 0.2 * northT));
  }

  // 2. Outer Rim Hills (|x| > 118 or z > 84): natural cradling perimeter before diorama frame (±150, ±114)
  const edgeX = Math.max(0, (Math.abs(x) - 118) / 32);
  const edgeZ = Math.max(0, (z - 84) / 30);
  const northCornerDamp = 1 - 0.65 * northT;
  h += edgeX * edgeX * 5.2 * northCornerDamp + edgeZ * edgeZ * 3.8;

  // 3. Central Village Dry Knoll: gentle +0.38m plateau around (-10, -4) (radius 18m)
  const dKnoll = Math.hypot(x + 10, z + 4);
  if (dKnoll < 18) {
    const plateau = Math.cos((dKnoll / 18) * (Math.PI * 0.5));
    h += 0.38 * plateau * plateau;
  }

  // 4. Vast Eastern Wetland Basin (x in [16..88], z in [-24..24]): gentle -0.55m moist depression with smooth falloff
  const wetX = smoothstep(14, 24, x) * (1 - smoothstep(80, 92, x));
  const wetZ = smoothstep(-26, -16, z) * (1 - smoothstep(16, 26, z));
  const wetWeight = wetX * wetZ;
  h -= 0.55 * wetWeight;

  // 5. Gentle Rolling Meadow Undulation (±0.45m, ~35m wavelength) outside the flat village core & mountain slope
  const coreFlat = smoothstep(14, 28, Math.hypot(x + 8, z - 2));
  const hillFade = smoothstep(-24, -14, z);
  const wetDamp = 1 - 0.6 * wetWeight;
  const meadow =
    (Math.sin(x * 0.18 + 0.9) * Math.cos(z * 0.18 - 0.4) * 0.32 +
      Math.sin(x * 0.11 - z * 0.13 + 2.1) * 0.13) *
    coreFlat *
    hillFade *
    wetDamp;
  h += meadow;

  // 6. Deepened U-Shaped Carved Canal (dc < 4.2): flat deep floor (-2.05m for dc <= 1.5), steep banks (1.5..4.2)
  const dc = distToCanal2D(x, z);
  if (dc < 4.2) {
    if (dc <= 1.5) {
      h -= 2.05;
    } else {
      const u = (dc - 1.5) / (4.2 - 1.5);
      const bank = 1 - u * u * (3 - 2 * u);
      h -= bank * 2.05;
    }
  }

  return h;
}

export function getTerrainZone(x, z) {
  if (Math.abs(x) > 128 || z < -96 || z > 96) return 'cliff';
  if (z < -65 && getTerrainHeight(x, z) > 10.5) return 'cliff';
  if (distToCanal2D(x, z) < 4.0) return 'canal';
  if (z < -14) return 'hillside';
  if (x >= 16 && x <= 88 && z >= -26 && z <= 24) return 'wetland';
  return 'flat';
}

export function getOrientedFootprint(w, d, rotStep = 0) {
  const step = ((rotStep % 4) + 4) % 4;
  return (step & 1) ? { w: d, d: w } : { w, d };
}

export function gridToWorld(gx, gz, w, d, rotStep = 0) {
  const step = ((rotStep % 4) + 4) % 4;
  const { w: fw, d: fd } = getOrientedFootprint(w, d, step);
  return {
    x: (gx + fw / 2) * GRID_CELL,
    z: (gz + fd / 2) * GRID_CELL,
    rotY: step * (Math.PI / 2),
    r: Math.max(fw, fd) * GRID_CELL * 0.56,
    fw,
    fd
  };
}

export function worldToGrid(x, z, w, d, rotStep = 0) {
  const { w: fw, d: fd } = getOrientedFootprint(w, d, rotStep);
  return {
    gx: Math.round(x / GRID_CELL - fw / 2),
    gz: Math.round(z / GRID_CELL - fd / 2)
  };
}
