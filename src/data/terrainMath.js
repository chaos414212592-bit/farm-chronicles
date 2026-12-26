// Pure-JS 2m micro-grid, canal distance, terrain elevation & zone math (ZERO Three.js dependency)

export const WORLD_BOUNDS = { minX: -40, maxX: 40, minZ: -29, maxZ: 29 };
export const GRID_CELL = 2;
export const GRID_BOUNDS = { minGx: -18, maxGx: 17, minGz: -13, maxGz: 12 }; // 36×26 cells = 72m×52m buildable basin

export const CANAL_POINTS_2D = [
  [38, -24],
  [26, -14],
  [15, -4],
  [9, 2],
  [2, 8],
  [-8, 17],
  [-18, 26],
  [-28, 35]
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

function buildCanalSamples(points, subdivPerSeg = 14) {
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

export const CANAL_SAMPLES_2D = buildCanalSamples(CANAL_POINTS_2D, 14);

function distToSegment2D(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-9) return Math.hypot(px - ax, pz - az);
  let t = ((px - ax) * vx + (pz - az) * vz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz));
}

export function distToCanal2D(x, z) {
  let minD = 999;
  for (let i = 0; i < CANAL_SAMPLES_2D.length - 1; i++) {
    const a = CANAL_SAMPLES_2D[i];
    const b = CANAL_SAMPLES_2D[i + 1];
    const d = distToSegment2D(x, z, a[0], a[1], b[0], b[1]);
    if (d < minD) minD = d;
  }
  return minD;
}

// Continuous terrain heightfield matching TerrainAndFoliage.js exactly
export function getTerrainHeight(x, z) {
  let h = 0;

  // 北岭山地平滑抬升（z < -11）
  if (z < -11) {
    const t = Math.min(1, (-11 - z) / 22);
    h += t * t * 7.2;
    h += Math.sin(x * 0.14) * Math.cos(z * 0.18) * t * 1.6;
  }

  // 外围柔和丘陵围合
  const edgeX = Math.max(0, (Math.abs(x) - 31) / 17);
  const edgeZ = Math.max(0, (z - 25) / 11);
  h += edgeX * edgeX * 4.2 + edgeZ * edgeZ * 2.4;

  // 轻微自然地形起伏（村落中心和农田带保持平整）
  const centerFlat = Math.min(1, Math.hypot(x + 4, z - 4) / 24);
  h += (Math.sin(x * 0.11 + 1.2) * Math.cos(z * 0.13) * 0.45) * centerFlat;

  // 东洼苇滩略微下凹
  const dC3 = Math.hypot(x - 22, z + 6);
  if (dC3 < 8) {
    h -= (1 - dC3 / 8) * 0.35;
  }

  // 蜿蜒古渠下切河床
  const dc = distToCanal2D(x, z);
  if (dc < 3.4) {
    const cut = Math.cos((dc / 3.4) * (Math.PI / 2));
    h -= cut * cut * 1.15;
  }

  return h;
}

export function getTerrainZone(x, z) {
  if (Math.abs(x) > 36 || z < -25 || z > 25) return 'cliff';
  if (distToCanal2D(x, z) < 3.3) return 'canal';
  if (z < -11) return 'hillside';
  if (x >= 13 && z >= -11 && z <= 7) return 'wetland';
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
