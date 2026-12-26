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

  const hasResearchLv3 = researches.some((r) => {
    const lv = (state.buildingLevels && state.buildingLevels[r.id]) || r.level || 1;
    return lv >= 3;
  });

  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const pos = getTileWorldXY(tile);
    if (typeof tile.worldX !== 'number') tile.worldX = pos.x;
    if (typeof tile.worldZ !== 'number') tile.worldZ = pos.z;

    if (tile.kind !== 'field') continue;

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
      })
    };
  }
}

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
