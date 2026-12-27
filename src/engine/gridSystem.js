// 2m micro-grid placement validation, unlock checks, spatial synergy engine & spiral search

import {
  GRID_CELL,
  GRID_BOUNDS,
  distToCanal2D,
  getTerrainZone,
  getOrientedFootprint,
  gridToWorld,
  worldToGrid
} from '../data/terrainMath.js';
import { BUILDING_CATALOG } from '../data/buildingCatalog.js';

export function isBlueprintUnlocked(state, typeId) {
  const item = BUILDING_CATALOG[typeId];
  if (!item) return { unlocked: false, reason: '未知蓝图' };
  if (item.starterOnly) return { unlocked: false, reason: '初始核心建筑' };

  const unlock = item.unlock;
  if (!unlock || unlock.kind === 'always') {
    return { unlocked: true, reason: '' };
  }

  if (unlock.kind === 'fields') {
    const count = (state.tiles || []).filter((t) => t.kind === 'field' && t.fog === 'unlocked').length;
    if (count >= unlock.count) return { unlocked: true, reason: '' };
    return { unlocked: false, reason: unlock.label || `拥有${unlock.count}块熟田解锁` };
  }

  if (unlock.kind === 'canal') {
    const open = (state.tiles || []).some((t) => t.kind === 'canal' && t.fog === 'unlocked');
    if (open) return { unlocked: true, reason: '' };
    return { unlocked: false, reason: unlock.label || '疏通古渠水闸后解锁' };
  }

  if (unlock.kind === 'event') {
    const triggered = Array.isArray(state.triggeredEvents) && state.triggeredEvents.includes(unlock.eventId);
    const terraceFlag = unlock.eventId === 'terrace_campaign' && Boolean(state.terraceUnlocked || state.terraceEventDone);
    if (triggered || terraceFlag) return { unlocked: true, reason: '' };
    return { unlocked: false, reason: unlock.label || '需触发对应时代事件' };
  }

  if (unlock.kind === 'tech') {
    const techs = Array.isArray(state.techs) ? state.techs : [];
    const has =
      techs.includes(unlock.techId) ||
      (unlock.techId === 'well_irrigation' && techs.includes('diesel_well')) ||
      (unlock.techId === 'diesel_well' && techs.includes('well_irrigation'));
    if (has) return { unlocked: true, reason: '' };
    return { unlocked: false, reason: unlock.label || '需先研发对应农技' };
  }

  return { unlocked: true, reason: '' };
}

export function getPlacedCount(state, typeId) {
  const item = BUILDING_CATALOG[typeId];
  if (!item) return 0;

  if (item.isRoad) {
    return (state.roads || []).filter((r) => r.kind === item.roadKind).length;
  }

  return (state.tiles || []).filter((t) => {
    if (t.type) return t.type === typeId;
    if (t.kind !== item.kind) return false;
    if (item.soilType) return t.soilType === item.soilType;
    return !t.soilType || t.soilType === 'loam' || t.soilType === 'black';
  }).length;
}

function getTileWorldXY(tile) {
  if (typeof tile.worldX === 'number' && typeof tile.worldZ === 'number') {
    return { x: tile.worldX, z: tile.worldZ };
  }
  const cat = BUILDING_CATALOG[tile.type || tile.kind];
  const w = tile.w || cat?.w || 3;
  const d = tile.d || cat?.d || 3;
  const wpos = gridToWorld(tile.gx || 0, tile.gz || 0, w, d, tile.rotStep || 0);
  return { x: wpos.x, z: wpos.z };
}

export function validatePlacement(state, typeId, gx, gz, rotStep = 0, ignoreEntityId = null) {
  const item = BUILDING_CATALOG[typeId];
  if (!item) {
    return {
      ok: false,
      reason: '未知建筑蓝图',
      world: gridToWorld(gx, gz, 1, 1, 0),
      terrainTags: [],
      auraPreview: null
    };
  }

  const world = gridToWorld(gx, gz, item.w, item.d, rotStep);
  const { fw, fd } = world;
  const auraPreview = item.aura || null;

  // 1. Buildable grid bounds check
  if (
    gx < GRID_BOUNDS.minGx ||
    gx + fw - 1 > GRID_BOUNDS.maxGx ||
    gz < GRID_BOUNDS.minGz ||
    gz + fd - 1 > GRID_BOUNDS.maxGz
  ) {
    return { ok: false, reason: '超出村落可建造边界', world, terrainTags: [], auraPreview };
  }

  // 2. Terrain zone check for every occupied 2m cell
  const rule = item.placementRule || 'flat';
  let hasWetland = false;
  let hasHillside = false;
  let hasFlat = false;

  for (let ix = gx; ix < gx + fw; ix++) {
    for (let iz = gz; iz < gz + fd; iz++) {
      const cx = (ix + 0.5) * GRID_CELL;
      const cz = (iz + 0.5) * GRID_CELL;
      const zone = getTerrainZone(cx, cz);

      if (zone === 'cliff') {
        return { ok: false, reason: '超出村落边缘陡崖', world, terrainTags: [], auraPreview };
      }
      if (zone === 'canal') {
        return { ok: false, reason: '避开古渠河道', world, terrainTags: [], auraPreview };
      }
      if (zone === 'wetland') hasWetland = true;
      else if (zone === 'hillside') hasHillside = true;
      else hasFlat = true;
    }
  }

  if (rule === 'flat') {
    if (hasHillside) {
      return { ok: false, reason: '需建于平坦盆地（避开北岭坡地）', world, terrainTags: [], auraPreview };
    }
    if (hasWetland) {
      return { ok: false, reason: '需建于平坦硬地（避开东洼湿滩）', world, terrainTags: [], auraPreview };
    }
  } else if (rule === 'flat_or_wetland') {
    if (hasHillside) {
      return { ok: false, reason: '需建于平地或湿滩（避开北岭坡地）', world, terrainTags: [], auraPreview };
    }
  } else if (rule === 'near_water_or_wetland') {
    if (hasHillside) {
      return { ok: false, reason: '水田不可建于北岭山坡', world, terrainTags: [], auraPreview };
    }
    const nearCanal = distToCanal2D(world.x, world.z) <= 12;
    if (!hasWetland && !nearCanal) {
      return { ok: false, reason: '需建于东洼湿滩或古渠 12m 内', world, terrainTags: [], auraPreview };
    }
  } else if (rule === 'hillside') {
    if (hasFlat || hasWetland || !hasHillside) {
      return { ok: false, reason: '需建于北岭山坡（z < -14）', world, terrainTags: [], auraPreview };
    }
  }
  // 'any_land': cliff & canal already rejected above

  // 3. Non-overlap check against all placed tiles (excluding ignoreEntityId)
  const tiles = state.tiles || [];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (t.id === ignoreEntityId) continue;
    const tCat = BUILDING_CATALOG[t.type || t.kind];
    const { w: tw, d: td } = getOrientedFootprint(t.w || tCat?.w || 3, t.d || tCat?.d || 3, t.rotStep || 0);
    const tGx = typeof t.gx === 'number' ? t.gx : 0;
    const tGz = typeof t.gz === 'number' ? t.gz : 0;

    const overlap = gx < tGx + tw && gx + fw > tGx && gz < tGz + td && gz + fd > tGz;
    if (overlap) {
      const reason = item.isRoad
        ? '已有建筑占位'
        : `与「${(t.name || t.id).replace(/（.*）/, '')}」重叠`;
      return { ok: false, reason, world, terrainTags: [], auraPreview };
    }
  }

  // 4. Road-on-road check (buildings auto-clear roads; roads only reject same-kind duplicate)
  if (item.isRoad) {
    const existingRoad = (state.roads || []).find((r) => r.gx === gx && r.gz === gz);
    if (existingRoad && existingRoad.kind === item.roadKind) {
      return { ok: false, reason: '此处已是同类道路', world, terrainTags: [], auraPreview };
    }
  }

  // 5. Compute preview terrain & spatial synergy tags
  const terrainTags = [];
  const centerZone = getTerrainZone(world.x, world.z);
  const canalDist = distToCanal2D(world.x, world.z);
  const canalOpen = tiles.some((t) => t.kind === 'canal' && t.fog === 'unlocked');

  if (item.kind === 'field') {
    if (centerZone === 'wetland' || item.soilType === 'paddy') {
      terrainTags.push('东洼水田+15%');
    }
    if (item.soilType === 'terrace' || centerZone === 'hillside') {
      terrainTags.push('山地保水抗旱');
    }
    if (canalDist <= 12) {
      terrainTags.push(canalOpen ? '临渠渠灌' : '临古渠(通水即灌)');
    }
    const activeBuildings = tiles.filter((t) => t.fog === 'unlocked' && t.id !== ignoreEntityId);
    if (activeBuildings.some((b) => b.kind === 'well' && Math.hypot(world.x - getTileWorldXY(b).x, world.z - getTileWorldXY(b).z) <= 12)) {
      terrainTags.push('机井渠灌');
    }
    if (activeBuildings.some((b) => b.kind === 'granary' && Math.hypot(world.x - getTileWorldXY(b).x, world.z - getTileWorldXY(b).z) <= 14)) {
      terrainTags.push('粮仓+6%');
    }
    if (activeBuildings.some((b) => b.kind === 'livestock' && Math.hypot(world.x - getTileWorldXY(b).x, world.z - getTileWorldXY(b).z) <= 12)) {
      terrainTags.push('畜圈护地');
    }
    if (activeBuildings.some((b) => b.kind === 'research' && Math.hypot(world.x - getTileWorldXY(b).x, world.z - getTileWorldXY(b).z) <= 14)) {
      terrainTags.push('农技+10%');
    }
    if (activeBuildings.some((b) => b.kind === 'threshing' && Math.hypot(world.x - getTileWorldXY(b).x, world.z - getTileWorldXY(b).z) <= 12)) {
      terrainTags.push('晒场工分+15%');
    }
    if (activeBuildings.some((b) => b.kind === 'market_stall' && Math.hypot(world.x - getTileWorldXY(b).x, world.z - getTileWorldXY(b).z) <= 14)) {
      terrainTags.push('集市工分+10%');
    }
    if (activeBuildings.some((b) => b.kind === 'brick_kiln' && Math.hypot(world.x - getTileWorldXY(b).x, world.z - getTileWorldXY(b).z) <= 16)) {
      terrainTags.push('砖窑施工+18%');
    }
    if (activeBuildings.some((b) => b.kind === 'tractor_station' && Math.hypot(world.x - getTileWorldXY(b).x, world.z - getTileWorldXY(b).z) <= 18)) {
      terrainTags.push('农机站+12%');
    }
  } else if (auraPreview && auraPreview.radius > 0) {
    const coveredFields = tiles.filter((t) => {
      if (t.kind !== 'field' || t.fog !== 'unlocked' || t.id === ignoreEntityId) return false;
      const p = getTileWorldXY(t);
      return Math.hypot(world.x - p.x, world.z - p.z) <= auraPreview.radius;
    }).length;
    if (coveredFields > 0) {
      terrainTags.push(`覆盖 ${coveredFields} 块农田`);
    } else if (auraPreview.label) {
      terrainTags.push(auraPreview.label);
    }
  } else if (auraPreview && auraPreview.label) {
    terrainTags.push(auraPreview.label);
  }

  return { ok: true, reason: '', world, terrainTags, auraPreview };
}

export function recomputeSpatialSynergies(state) {
  const tiles = state.tiles || [];
  const canalOpen = tiles.some((t) => t.kind === 'canal' && t.fog === 'unlocked');

  const wells = tiles.filter((t) => t.kind === 'well' && t.fog === 'unlocked');
  const granaries = tiles.filter((t) => t.kind === 'granary' && t.fog === 'unlocked');
  const livestocks = tiles.filter((t) => t.kind === 'livestock' && t.fog === 'unlocked');
  const researches = tiles.filter((t) => t.kind === 'research' && t.fog === 'unlocked');
  const threshings = tiles.filter((t) => t.kind === 'threshing' && t.fog === 'unlocked');
  const markets = tiles.filter((t) => t.kind === 'market_stall' && t.fog === 'unlocked');
  const kilns = tiles.filter((t) => t.kind === 'brick_kiln' && t.fog === 'unlocked');
  const tractors = tiles.filter((t) => t.kind === 'tractor_station' && t.fog === 'unlocked');

  const hasResearchLv3 = researches.some((r) => {
    const lv = (state.buildingLevels && state.buildingLevels[r.id]) || r.level || 1;
    return lv >= 3;
  });

  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const pos = getTileWorldXY(tile);
    if (typeof tile.worldX !== 'number') tile.worldX = pos.x;
    if (typeof tile.worldZ !== 'number') tile.worldZ = pos.z;

    const nearMarket = markets.some((m) => {
      if (m.id === tile.id) return false;
      const mp = getTileWorldXY(m);
      return Math.hypot(pos.x - mp.x, pos.z - mp.z) <= 14;
    });
    const nearKiln = kilns.some((k) => {
      if (k.id === tile.id) return false;
      const kp = getTileWorldXY(k);
      return Math.hypot(pos.x - kp.x, pos.z - kp.z) <= 16;
    });
    const nearTractor = tractors.some((tr) => {
      if (tr.id === tile.id) return false;
      const tp = getTileWorldXY(tr);
      return Math.hypot(pos.x - tp.x, pos.z - tp.z) <= 18;
    });

    if (tile.kind !== 'field') {
      tile.synergies = {
        market: nearMarket,
        kiln: nearKiln,
        tractor: nearTractor
      };
      continue;
    }

    // Auto-upgrade soilType to paddy if field sits inside east wetland
    if (tile.soilType !== 'terrace' && getTerrainZone(pos.x, pos.z) === 'wetland') {
      tile.soilType = 'paddy';
    }

    const nearCanal = canalOpen && distToCanal2D(pos.x, pos.z) <= 12;
    const nearWell = wells.some((w) => {
      const wp = getTileWorldXY(w);
      return Math.hypot(pos.x - wp.x, pos.z - wp.z) <= 12;
    });

    tile.irrigated = Boolean(nearCanal || nearWell || hasResearchLv3);
    tile.synergies = {
      granary: granaries.some((g) => {
        const gp = getTileWorldXY(g);
        return Math.hypot(pos.x - gp.x, pos.z - gp.z) <= 14;
      }),
      livestock: livestocks.some((l) => {
        const lp = getTileWorldXY(l);
        return Math.hypot(pos.x - lp.x, pos.z - lp.z) <= 12;
      }),
      research: researches.some((r) => {
        const rp = getTileWorldXY(r);
        return Math.hypot(pos.x - rp.x, pos.z - rp.z) <= 14;
      }),
      threshing: threshings.some((th) => {
        const tp = getTileWorldXY(th);
        return Math.hypot(pos.x - tp.x, pos.z - tp.z) <= 12;
      }),
      market: nearMarket,
      kiln: nearKiln,
      tractor: nearTractor
    };
  }
}

export const recomputeBuildingSynergies = recomputeSpatialSynergies;

export function findNearestValidSpot(state, typeId, prefWorldX = 0, prefWorldZ = 0, rotStep = 0) {
  const item = BUILDING_CATALOG[typeId];
  if (!item) return null;

  const { w: fw, d: fd } = getOrientedFootprint(item.w, item.d, rotStep);
  const raw = worldToGrid(prefWorldX, prefWorldZ, item.w, item.d, rotStep);
  const clampGx = (gx) => Math.max(GRID_BOUNDS.minGx, Math.min(GRID_BOUNDS.maxGx - fw + 1, gx));
  const clampGz = (gz) => Math.max(GRID_BOUNDS.minGz, Math.min(GRID_BOUNDS.maxGz - fd + 1, gz));

  const startGx = clampGx(raw.gx);
  let startGz = clampGz(raw.gz);

  // For hillside-only blueprints (e.g. terrace), start search at the north hillside border (z < -14 -> iz <= -8)
  if (item.placementRule === 'hillside') {
    startGz = clampGz(Math.min(startGz, -7 - fd));
  }

  // Quick check at starting spot
  const v0 = validatePlacement(state, typeId, startGx, startGz, rotStep);
  if (v0.ok) return { gx: startGx, gz: startGz, rotStep, ...v0 };

  const maxRadius = Math.max(
    GRID_BOUNDS.maxGx - GRID_BOUNDS.minGx,
    GRID_BOUNDS.maxGz - GRID_BOUNDS.minGz
  );
  const fineRadius = 36;

  for (let r = 1; r <= maxRadius; r += r < fineRadius ? 1 : 2) {
    let best = null;
    let bestDistSq = Infinity;
    const step = r <= fineRadius ? 1 : 2;

    const tryCell = (gx, gz) => {
      if (
        gx < GRID_BOUNDS.minGx ||
        gx + fw - 1 > GRID_BOUNDS.maxGx ||
        gz < GRID_BOUNDS.minGz ||
        gz + fd - 1 > GRID_BOUNDS.maxGz
      ) {
        return;
      }
      const res = validatePlacement(state, typeId, gx, gz, rotStep);
      if (!res.ok) return;
      const distSq = (res.world.x - prefWorldX) ** 2 + (res.world.z - prefWorldZ) ** 2;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        best = { gx, gz, rotStep, ...res };
      }
    };

    for (let dx = -r; dx <= r; dx += step) {
      tryCell(startGx + dx, startGz - r);
      tryCell(startGx + dx, startGz + r);
    }
    for (let dz = -r + step; dz <= r - step; dz += step) {
      tryCell(startGx - r, startGz + dz);
      tryCell(startGx + r, startGz + dz);
    }
    if (best) return best;
  }

  return { gx: startGx, gz: startGz, rotStep, ...v0 };
}

// ============================================================================
// 1×1 道路网格轻量 BFS 寻路（社员通勤路径 + 无路避渠优雅降级）
// ============================================================================

const ROAD_BFS_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];

const DETOUR_ANGLES = [
  0,
  Math.PI * 0.25,
  Math.PI * 0.5,
  Math.PI * 0.75,
  Math.PI,
  -Math.PI * 0.75,
  -Math.PI * 0.5,
  -Math.PI * 0.25
];

function resolveCommuteAnchor(tile) {
  if (!tile || typeof tile !== 'object') return null;
  if (
    typeof tile.x === 'number' &&
    typeof tile.z === 'number' &&
    tile.gx === undefined &&
    tile.worldX === undefined
  ) {
    return { x: tile.x, z: tile.z, halfW: 0, halfD: 0 };
  }
  const pos = getTileWorldXY(tile);
  if (!Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return null;
  const cat = BUILDING_CATALOG[tile.type || tile.kind];
  const fp = getOrientedFootprint(
    tile.w || cat?.w || 3,
    tile.d || cat?.d || 3,
    tile.rotStep || 0
  );
  return {
    x: pos.x,
    z: pos.z,
    halfW: fp.w * GRID_CELL * 0.5,
    halfD: fp.d * GRID_CELL * 0.5
  };
}

function normalizeRoadCells(roads) {
  const list = [];
  const map = new Map();
  if (!roads) return { list, map };

  const pushCell = (gx, gz) => {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return;
    const igx = Math.round(gx);
    const igz = Math.round(gz);
    const key = `${igx},${igz}`;
    if (map.has(key)) return;
    const x = (igx + 0.5) * GRID_CELL;
    const z = (igz + 0.5) * GRID_CELL;
    const zone = getTerrainZone(x, z);
    if (zone === 'canal' || zone === 'cliff') return;
    const cell = { gx: igx, gz: igz, key, x, z };
    map.set(key, cell);
    list.push(cell);
  };

  if (Array.isArray(roads)) {
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (!r) continue;
      pushCell(r.gx, r.gz);
    }
  } else if (typeof roads === 'object') {
    const keys = Object.keys(roads);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = roads[k];
      if (v && typeof v === 'object' && typeof v.gx === 'number' && typeof v.gz === 'number') {
        pushCell(v.gx, v.gz);
      } else {
        const parts = k.split(',');
        if (parts.length === 2) {
          pushCell(Number(parts[0]), Number(parts[1]));
        }
      }
    }
  }
  return { list, map };
}

function distPointToAnchorEdge(px, pz, anchor) {
  const dx = Math.max(0, Math.abs(px - anchor.x) - anchor.halfW);
  const dz = Math.max(0, Math.abs(pz - anchor.z) - anchor.halfD);
  return Math.hypot(dx, dz);
}

function countSegmentCanalSamples(ax, az, bx, bz, samples = 8) {
  let hits = 0;
  for (let i = 1; i < samples; i++) {
    const t = i / samples;
    const sx = ax + (bx - ax) * t;
    const sz = az + (bz - az) * t;
    if (getTerrainZone(sx, sz) === 'canal') {
      hits++;
    }
  }
  return hits;
}

function hasBridgeNear(state, x, z, options) {
  if (options?.hasBridge === true) return true;
  const bridges = options?.bridges || state?.bridges;
  if (!Array.isArray(bridges) || bridges.length === 0) return false;
  for (let i = 0; i < bridges.length; i++) {
    const b = bridges[i];
    if (!b) continue;
    const bx = Array.isArray(b) ? b[0] : b.x;
    const bz = Array.isArray(b) ? b[1] : b.z;
    if (Number.isFinite(bx) && Number.isFinite(bz) && Math.hypot(x - bx, z - bz) <= 5.2) {
      return true;
    }
  }
  return false;
}

function dedupePolyline(points) {
  if (points.length <= 1) return points;
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = out[out.length - 1];
    const cur = points[i];
    if (Math.hypot(cur.x - prev.x, cur.z - prev.z) >= 0.05) {
      out.push(cur);
    } else if (i === points.length - 1 && out.length > 1) {
      out[out.length - 1] = cur;
    }
  }
  return out;
}

function buildFallbackCommutePath(state, startPt, endPt, options) {
  const mx = (startPt.x + endPt.x) * 0.5;
  const mz = (startPt.z + endPt.z) * 0.5;
  const midInCanal = getTerrainZone(mx, mz) === 'canal';
  const directHits = countSegmentCanalSamples(startPt.x, startPt.z, endPt.x, endPt.z, 8);

  if (!midInCanal && directHits === 0) {
    return [startPt, endPt];
  }
  if (hasBridgeNear(state, mx, mz, options)) {
    return [startPt, endPt];
  }

  // 查找落入水渠的阻塞基准点（优先取中点）
  let blockX = mx;
  let blockZ = mz;
  if (!midInCanal) {
    for (let i = 1; i < 8; i++) {
      const t = i / 8;
      const sx = startPt.x + (endPt.x - startPt.x) * t;
      const sz = startPt.z + (endPt.z - startPt.z) * t;
      if (getTerrainZone(sx, sz) === 'canal') {
        blockX = sx;
        blockZ = sz;
        break;
      }
    }
  }

  const dx = endPt.x - startPt.x;
  const dz = endPt.z - startPt.z;
  const segLen = Math.hypot(dx, dz) || 1;
  const perpX = -dz / segLen;
  const perpZ = dx / segLen;

  let best = null;
  let bestHits = Infinity;
  let bestPathLen = Infinity;

  const evalCandidate = (cx, cz) => {
    const zone = getTerrainZone(cx, cz);
    if (zone === 'canal' || zone === 'cliff') return;
    if (distToCanal2D(cx, cz) < 4.4) return;
    const hits =
      countSegmentCanalSamples(startPt.x, startPt.z, cx, cz, 6) +
      countSegmentCanalSamples(cx, cz, endPt.x, endPt.z, 6);
    const pathLen =
      Math.hypot(cx - startPt.x, cz - startPt.z) +
      Math.hypot(endPt.x - cx, endPt.z - cz);
    if (hits < bestHits || (hits === bestHits && pathLen < bestPathLen)) {
      bestHits = hits;
      bestPathLen = pathLen;
      best = { x: cx, z: cz };
    }
  };

  // 先尝试垂直侧偏，再辅以 8 向径向搜索（确保斜向穿渠时也能找到干地绕行点）
  const perpDists = [5.5, 8.0, 11.0, 14.5, 18.0];
  for (let i = 0; i < perpDists.length; i++) {
    const d = perpDists[i];
    evalCandidate(blockX + perpX * d, blockZ + perpZ * d);
    evalCandidate(blockX - perpX * d, blockZ - perpZ * d);
  }
  const radialDists = [6.0, 9.5, 13.5, 18.0];
  for (let r = 0; r < radialDists.length; r++) {
    const rad = radialDists[r];
    for (let a = 0; a < DETOUR_ANGLES.length; a++) {
      const ang = DETOUR_ANGLES[a];
      evalCandidate(blockX + Math.cos(ang) * rad, blockZ + Math.sin(ang) * rad);
    }
  }

  if (best) {
    return [startPt, best, endPt];
  }
  return [startPt, endPt];
}

/**
 * 轻量级 1×1 道路网格 BFS 通勤寻路纯函数：
 * - 若 state.roads 存在距起/终点边缘 ≤ 4m 的连通 1×1 道路，返回「起点 → 入口路格 → 道路中心线 → 出口路格 → 终点」
 * - 若无连通道路，优雅降级为直线或避开水渠（getTerrainZone === 'canal'）的侧偏绕行短途路径
 * @param {object} state
 * @param {object} fromTile
 * @param {object} toTile
 * @param {object} [options]
 * @returns {Array<{x: number, z: number}>}
 */
export function findRoadCommutePath(state, fromTile, toTile, options = {}) {
  const fromAnchor = resolveCommuteAnchor(fromTile);
  const toAnchor = resolveCommuteAnchor(toTile);
  if (!fromAnchor || !toAnchor) return [];

  const startPt = options.fromPoint && Number.isFinite(options.fromPoint.x) && Number.isFinite(options.fromPoint.z)
    ? { x: options.fromPoint.x, z: options.fromPoint.z }
    : { x: fromAnchor.x, z: fromAnchor.z };
  const endPt = options.toPoint && Number.isFinite(options.toPoint.x) && Number.isFinite(options.toPoint.z)
    ? { x: options.toPoint.x, z: options.toPoint.z }
    : { x: toAnchor.x, z: toAnchor.z };

  if (Math.hypot(endPt.x - startPt.x, endPt.z - startPt.z) < 0.05) {
    return [startPt];
  }

  const maxEntryDist = Number.isFinite(options.maxEntryDist) ? options.maxEntryDist : 4.0;
  const maxBfsNodes = Math.max(16, Number.isFinite(options.maxBfsNodes) ? Math.floor(options.maxBfsNodes) : 512);
  const { list: roadList, map: roadMap } = normalizeRoadCells(state?.roads);

  if (roadList.length > 0) {
    const startCandidates = [];
    const goalMap = new Map();

    for (let i = 0; i < roadList.length; i++) {
      const cell = roadList[i];
      const sEdge = distPointToAnchorEdge(cell.x, cell.z, fromAnchor);
      if (sEdge <= maxEntryDist + 1e-6) {
        const connectorBlocked =
          countSegmentCanalSamples(startPt.x, startPt.z, cell.x, cell.z, 4) > 0 &&
          !hasBridgeNear(state, (startPt.x + cell.x) * 0.5, (startPt.z + cell.z) * 0.5, options);
        if (!connectorBlocked) {
          startCandidates.push({
            cell,
            edgeDist: sEdge,
            centerDist: Math.hypot(cell.x - startPt.x, cell.z - startPt.z)
          });
        }
      }

      const gEdge = distPointToAnchorEdge(cell.x, cell.z, toAnchor);
      if (gEdge <= maxEntryDist + 1e-6) {
        const connectorBlocked =
          countSegmentCanalSamples(cell.x, cell.z, endPt.x, endPt.z, 4) > 0 &&
          !hasBridgeNear(state, (cell.x + endPt.x) * 0.5, (cell.z + endPt.z) * 0.5, options);
        if (!connectorBlocked) {
          goalMap.set(cell.key, {
            cell,
            edgeDist: gEdge,
            centerDist: Math.hypot(cell.x - endPt.x, cell.z - endPt.z)
          });
        }
      }
    }

    if (startCandidates.length > 0 && goalMap.size > 0) {
      startCandidates.sort((a, b) => (a.edgeDist - b.edgeDist) || (a.centerDist - b.centerDist));
      const goalCandidates = Array.from(goalMap.values()).sort(
        (a, b) => (a.edgeDist - b.edgeDist) || (a.centerDist - b.centerDist)
      );

      const runSingleSourceBfs = (startCell, targetKeySet) => {
        const queue = [startCell];
        const dist = new Map([[startCell.key, 0]]);
        const parent = new Map([[startCell.key, null]]);
        const reached = new Map();
        let head = 0;
        let visited = 0;

        while (head < queue.length && visited < maxBfsNodes) {
          const curr = queue[head++];
          const hops = dist.get(curr.key);
          visited++;

          if (targetKeySet.has(curr.key)) {
            reached.set(curr.key, hops);
            if (reached.size === targetKeySet.size) break;
          }

          for (let d = 0; d < 4; d++) {
            const ngx = curr.gx + ROAD_BFS_DIRS[d][0];
            const ngz = curr.gz + ROAD_BFS_DIRS[d][1];
            const nKey = `${ngx},${ngz}`;
            if (dist.has(nKey)) continue;
            const nextCell = roadMap.get(nKey);
            if (!nextCell) continue;
            dist.set(nKey, hops + 1);
            parent.set(nKey, curr.key);
            queue.push(nextCell);
          }
        }
        return { reached, parent };
      };

      // 从距起点边缘最近的入口路格出发，寻找距终点边缘最近的连通出口路格（贴合路网而非斜穿草地）
      const triedStarts = Math.min(startCandidates.length, 4);
      let bestChoice = null;
      for (let sIdx = 0; sIdx < triedStarts; sIdx++) {
        const sc = startCandidates[sIdx];
        const { reached, parent } = runSingleSourceBfs(sc.cell, goalMap);
        if (reached.size === 0) continue;

        for (let gIdx = 0; gIdx < goalCandidates.length; gIdx++) {
          const gc = goalCandidates[gIdx];
          if (!reached.has(gc.cell.key)) continue;
          const hops = reached.get(gc.cell.key);
          // 优先最小化离路起止边距离（贴近建筑门口进出路网），再以路格跳数作次级比较
          const score = (sc.edgeDist + gc.edgeDist) * 10 + hops * 0.35 + (sc.centerDist + gc.centerDist) * 0.05;
          if (!bestChoice || score < bestChoice.score) {
            bestChoice = { goalKey: gc.cell.key, parent, score };
          }
        }
        // 首选最近入口已连通时，若其与最近出口距离接近最优即可提前结束
        if (bestChoice && sc.edgeDist <= 1.5) break;
      }

      if (bestChoice) {
        const roadWaypoints = [];
        let traceKey = bestChoice.goalKey;
        while (traceKey !== null && traceKey !== undefined) {
          const cell = roadMap.get(traceKey);
          if (cell) roadWaypoints.push({ x: cell.x, z: cell.z });
          traceKey = bestChoice.parent.get(traceKey) ?? null;
        }
        roadWaypoints.reverse();
        return dedupePolyline([startPt, ...roadWaypoints, endPt]);
      }
    }
  }

  return dedupePolyline(buildFallbackCommutePath(state, startPt, endPt, options));
}

