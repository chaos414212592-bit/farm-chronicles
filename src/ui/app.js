import * as THREE from 'three';
import { createInitialState } from '../data/initialState.js';
import { getSolarTerm } from '../data/solarTerms.js';
import {
  tickDay,
  getTileWorkers,
  getGuideStep,
  isIndoorActionReady
} from '../engine/simulation.js';
import {
  FarmWorld3D,
  QUALITY_STORAGE_KEY,
  resolveInitialQualityMode,
  computeTargetFps
} from '../world3d/Engine3D.js';
import { getEntityWorldPos, getTerrainHeight } from '../world3d/TerrainAndFoliage.js';
import { sfx } from './sound.js';
import { seasonKey } from './icons.js';
import {
  renderWorldTagInnerHtml,
  renderIndoorHotspotInnerHtml,
  resolveInitialGuideCollapsed,
  computeTopSafeBounds
} from './hudViews.js';
import {
  triggerSealStamp,
  triggerTermTransition
} from './fxJuice.js';
import {
  ensureOfflineState,
  stampSaveTime,
  settleOffline,
  getSuperviseCost,
  canSupervise,
  claimOfflineBonus,
  OFFLINE_MIN_MS
} from '../engine/offline.js';
import { showOfflineReport, isOfflineReportOpen } from './offlineView.js';
import { ensureSpecialtyState } from '../engine/specialties.js';
import { ensureOrdersState } from '../engine/orders.js';
import { ensureProcessingState } from '../engine/processing.js';
import { ensureAutomationState } from '../engine/automation.js';
import { ensureVillageScoreState } from '../engine/villageScore.js';
import { ensureLegacyState, loadLegacyFromStorage } from '../engine/legacy.js';
import { ensureAlmanacState } from '../engine/solarFestivals.js';
import { ensureStoriesState } from '../engine/villagerStories.js';
import { ensureMarketState } from '../engine/market.js';
import { ensureContractState } from '../engine/contractPlots.js';
import { resolveDefaultP2Tab } from './p2Views.js';
import { createFeedbackController, haptic } from './controllers/feedbackController.js';
import { createVillagerCardController } from './controllers/villagerCardController.js';
import { createPlacementController } from './controllers/placementController.js';
import {
  createHudUpdater,
  getShortStatus,
  isActionableIndoorKind
} from './controllers/hudUpdater.js';
import { createDrawerController } from './controllers/drawerController.js';

// 升级存档版本号：自由摆放沙盘体系采用动态坐标与 roads 数组
const SAVE_KEY = 'farm_chronicles_three_v2';
const GUIDE_PREF_KEY = 'farm_chronicles_guide_collapsed_v1';
const isMobileViewport = () => window.innerWidth <= 768;
const isLandscapePhone = () => window.innerHeight <= 540 && window.innerWidth > window.innerHeight;
const _projVec = new THREE.Vector3();

function readGuideCollapsedPref() {
  try {
    return localStorage.getItem(GUIDE_PREF_KEY);
  } catch {
    return null;
  }
}

function writeGuideCollapsedPref(collapsed) {
  try {
    localStorage.setItem(GUIDE_PREF_KEY, collapsed ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (
        p &&
        Array.isArray(p.tiles) &&
        p.tiles.length > 0 &&
        p.tiles.every((t) => typeof t.worldX === 'number' && typeof t.worldZ === 'number') &&
        Array.isArray(p.villagers)
      ) {
        if (!p.buildingLevels) p.buildingLevels = { A1: 1, A2: 1 };
        if (!p.indoorCooldowns) p.indoorCooldowns = {};
        if (!Array.isArray(p.recentFeedback)) p.recentFeedback = [];
        if (!Array.isArray(p.roads)) p.roads = [];
        if (typeof p.nextEntitySeq !== 'number') p.nextEntitySeq = 20;
        if (typeof p.lastRecruitTerm !== 'number') p.lastRecruitTerm = -99;
        if (typeof p.nextVillagerSeq !== 'number') p.nextVillagerSeq = p.villagers.length + 1;
        ensureSpecialtyState(p);
        ensureOrdersState(p);
        ensureProcessingState(p);
        ensureAutomationState(p);
        ensureVillageScoreState(p);
        ensureLegacyState(p, loadLegacyFromStorage());
        ensureAlmanacState(p);
        ensureStoriesState(p);
        ensureMarketState(p);
        ensureContractState(p);
        return p;
      }
    }
  } catch {
    // ignore storage errors
  }
  const fresh = createInitialState();
  ensureLegacyState(fresh, loadLegacyFromStorage());
  ensureMarketState(fresh);
  ensureContractState(fresh);
  return fresh;
}

let state = loadState();
// 离线出工结算：读档后立即规范化并结算（须在下方各类 UI 快照之前，避免收成飘字/资源脉冲刷屏）
ensureMarketState(state);
ensureContractState(state);
ensureOfflineState(state);
settleOffline(state, Date.now());
let lastTermStamp = `${state.year}|${state.termIndex}`;
let lastRedFlagCount = state.redFlags || 0;
let openDrawer = null;
let buildCategory = 'all';
let ledgerTab = 'team';
let p1Tab = 'processing';
let p2Tab = 'almanac';
let rosterFilter = 'all';
let rosterSpecFilter = 'all';
let rosterSearch = '';
// 建造 / 搬迁 / 拆路 实时预览状态（由 Engine3D.onPlacementUpdate 同步）
let placementInfo = null;
// 两级渐进式面板：'none' -> 'quick'（轻量快捷栏） -> 'detail'（完整详情卡）
let panelMode = 'none';
let cropPickerOpen = false;
let selectedVillagerId = null;
let hoveredVillager = null;
let guideCollapsed = resolveInitialGuideCollapsed(state, {
  mobile: isMobileViewport(),
  storedPref: readGuideCollapsedPref()
});
let touchMode = 'pan'; // 'pan' | 'orbit'
let qualityMode = resolveInitialQualityMode();
let world3d = null;
let worldDirty = true;
let labelsDirty = true;

function applyQualityBodyClass(mode) {
  if (typeof document === 'undefined' || !document.body) return;
  document.body.classList.toggle('eco-mode', mode === 'eco');
  document.body.classList.toggle('hd-force', mode === 'hd');
}

function writeQualityPref(mode) {
  try {
    localStorage.setItem(QUALITY_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}
applyQualityBodyClass(qualityMode);

// 解耦 HUD 持久挂载节点与独立签名缓存
let mounts = null;
const mountKeys = { vignette: '', top: '', sub: '', toast: '', cam: '', thumb: '', villagerHover: '', panel: '', dock: '', modal: '' };

// 缓存上下安全区边界，避免 60fps 标签投影循环触发布局重排
let cachedTopSafeY = isMobileViewport() ? 156 : 76;
let cachedBottomSafeY = window.innerHeight - (isMobileViewport() ? 88 : 64);
let boundsRaf = 0;

let suppressNextLabelClick = false;
let lastLabelOverlayKey = '';
let lastLabelPoseKey = '';
let lastLabelSyncTs = 0;

const hasSelection = () => panelMode !== 'none' && !placementInfo;

function saveState() {
  try {
    // 页面隐藏期间保留「离开那一刻」的时间戳，回来/重开时按真实离队时长结算
    if (typeof document === 'undefined' || !document.hidden) stampSaveTime(state);
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

function markDirty() {
  worldDirty = true;
}

function getTileById(tileId) {
  return state.tiles.find((t) => t.id === tileId) || null;
}

function focusSelectedTile(tileId, { onlyIfOccluded = true, zoom = false } = {}) {
  if (!world3d || !tileId) return;
  const mobile = isMobileViewport();
  world3d.focusTile(tileId, {
    uiOffsetY: mobile ? 0.11 : 0,
    uiOffsetX: !mobile && panelMode === 'detail' ? -0.10 : 0,
    onlyIfOccluded,
    zoom
  });
}

function selectTileInWorld(tileId, { zoom = false, onlyIfOccluded = true } = {}) {
  if (!getTileById(tileId)) return;
  state.selectedTileId = tileId;
  selectedVillagerId = null;
  hoveredVillager = null;
  panelMode = 'quick';
  cropPickerOpen = false;
  openDrawer = null;
  world3d?.setSelectedVillager?.(null);
  world3d?.setSelectedTile?.(tileId);
  focusSelectedTile(tileId, { onlyIfOccluded, zoom });
  villagerCtrl.renderVillagerHoverTag();
}

function clearSelectionInWorld() {
  panelMode = 'none';
  cropPickerOpen = false;
  openDrawer = null;
  selectedVillagerId = null;
  hoveredVillager = null;
  world3d?.setSelectedTile?.(null);
  world3d?.setSelectedVillager?.(null);
  villagerCtrl.renderVillagerHoverTag();
}

// ===== 子控制器装配 =====

const feedback = createFeedbackController({
  getState: () => state,
  getTileById,
  getWorld3d: () => world3d,
  getSafeBounds: () => ({ topSafeY: cachedTopSafeY, bottomSafeY: cachedBottomSafeY }),
  renderHud: () => renderHud(),
  projVec: _projVec
});

const villagerCtrl = createVillagerCardController({
  getState: () => state,
  getTileById,
  getWorld3d: () => world3d,
  getMounts: () => mounts,
  getMountKeys: () => mountKeys,
  getPlacementInfo: () => placementInfo,
  getOpenDrawer: () => openDrawer,
  getSelectedVillagerId: () => selectedVillagerId,
  setSelectedVillagerId: (v) => { selectedVillagerId = v; },
  getHoveredVillager: () => hoveredVillager,
  setHoveredVillager: (v) => { hoveredVillager = v; },
  setPanelMode: (v) => { panelMode = v; },
  setCropPickerOpen: (v) => { cropPickerOpen = v; },
  setOpenDrawer: (v) => { openDrawer = v; },
  isMobileViewport
});

const placementCtrl = createPlacementController({
  getState: () => state,
  getTileById,
  getWorld3d: () => world3d,
  setWorldDirty: (v) => { worldDirty = v; },
  markDirty,
  setPlacementInfo: (v) => { placementInfo = v; },
  setOpenDrawer: (v) => { openDrawer = v; },
  getOpenDrawer: () => openDrawer,
  setP2Tab: (v) => { p2Tab = v; },
  getP2Tab: () => p2Tab,
  setPanelMode: (v) => { panelMode = v; },
  setCropPickerOpen: (v) => { cropPickerOpen = v; },
  setSelectedVillagerId: (v) => { selectedVillagerId = v; },
  setHoveredVillager: (v) => { hoveredVillager = v; },
  clearVillagerSelection: () => villagerCtrl.clearVillagerSelection(),
  renderVillagerHoverTag: () => villagerCtrl.renderVillagerHoverTag(),
  selectTileInWorld,
  feedback,
  saveState,
  renderHud: () => renderHud()
});

const hudUpdater = createHudUpdater({
  getState: () => state,
  getTileById,
  getVillagerById: (id) => villagerCtrl.getVillagerById(id),
  getWorld3d: () => world3d,
  getQualityMode: () => qualityMode,
  isMobileViewport,
  getMounts: () => mounts,
  setMounts: (m) => { mounts = m; },
  getMountKeys: () => mountKeys,
  getPlacementInfo: () => placementInfo,
  getOpenDrawer: () => openDrawer,
  setOpenDrawer: (v) => { openDrawer = v; },
  getBuildCategory: () => buildCategory,
  getLedgerTab: () => ledgerTab,
  getP1Tab: () => p1Tab,
  getP2Tab: () => p2Tab,
  getRosterFilter: () => rosterFilter,
  getRosterSpecFilter: () => rosterSpecFilter,
  getRosterSearch: () => rosterSearch,
  setRosterSearch: (v) => { rosterSearch = v; },
  getPanelMode: () => panelMode,
  getCropPickerOpen: () => cropPickerOpen,
  getSelectedVillagerId: () => selectedVillagerId,
  setSelectedVillagerId: (v) => { selectedVillagerId = v; },
  getGuideCollapsed: () => guideCollapsed,
  getTouchMode: () => touchMode,
  clearSelectionInWorld,
  feedback,
  renderHud: () => renderHud()
});

const drawerCtrl = createDrawerController({
  getState: () => state,
  setState: (s) => { state = s; },
  getTileById,
  getWorld3d: () => world3d,
  markDirty,
  feedback,
  placement: placementCtrl,
  getPlacementInfo: () => placementInfo,
  getOpenDrawer: () => openDrawer,
  setOpenDrawer: (v) => { openDrawer = v; },
  setP1Tab: (v) => { p1Tab = v; },
  setP2Tab: (v) => { p2Tab = v; },
  setBuildCategory: (v) => { buildCategory = v; },
  setLedgerTab: (v) => { ledgerTab = v; },
  setRosterFilter: (v) => { rosterFilter = v; },
  setRosterSpecFilter: (v) => { rosterSpecFilter = v; },
  setRosterSearch: (v) => { rosterSearch = v; },
  getPanelMode: () => panelMode,
  setPanelMode: (v) => { panelMode = v; },
  setCropPickerOpen: (v) => { cropPickerOpen = v; },
  getSelectedVillagerId: () => selectedVillagerId,
  setSelectedVillagerId: (v) => { selectedVillagerId = v; },
  setHoveredVillager: (v) => { hoveredVillager = v; },
  setGuideCollapsed: (v) => { guideCollapsed = v; },
  isMobileViewport,
  readGuideCollapsedPref,
  setLastTermStamp: (v) => { lastTermStamp = v; },
  setLastRedFlagCount: (v) => { lastRedFlagCount = v; },
  selectTileInWorld,
  clearSelectionInWorld,
  saveState,
  renderHud: () => renderHud()
});

// ===== 3D 悬浮标签层级收敛、安全区度量与实时投影 =====

function syncWorldLabelVisibility() {
  const wrap = document.getElementById('world-labels');
  if (!wrap) return;
  const mobile = isMobileViewport();
  const inMode = world3d ? world3d.mode : 'outdoor';
  const placementActive = Boolean(placementInfo);
  const drawerOpen = !placementActive && Boolean(openDrawer);
  const modalOpen = Boolean(state.activeModal) || isOfflineReportOpen();
  const mobileDetailOpen = Boolean(
    mobile &&
    !placementActive &&
    inMode !== 'interior' &&
    panelMode === 'detail' &&
    getTileById(state.selectedTileId)
  );
  const obscured = drawerOpen || modalOpen || mobileDetailOpen;
  const nextKey = `${drawerOpen ? 1 : 0}|${modalOpen ? 1 : 0}|${obscured ? 1 : 0}`;
  if (nextKey === lastLabelOverlayKey) return;
  lastLabelOverlayKey = nextKey;

  wrap.classList.toggle('drawer-open', drawerOpen);
  wrap.classList.toggle('modal-open', modalOpen);
  if (obscured) {
    wrap.dataset.obscured = 'true';
    wrap.setAttribute('aria-hidden', 'true');
  } else {
    delete wrap.dataset.obscured;
    wrap.removeAttribute('aria-hidden');
  }

  if (mounts && mounts.root) {
    mounts.root.classList.toggle('drawer-open', drawerOpen);
    mounts.root.classList.toggle('modal-open', modalOpen);
    if (obscured) mounts.root.dataset.obscured = 'true';
    else delete mounts.root.dataset.obscured;
  }
}

function scheduleMeasureBounds() {
  if (boundsRaf) return;
  boundsRaf = requestAnimationFrame(() => {
    boundsRaf = 0;
    const mobile = isMobileViewport();
    const landscapeShort = isLandscapePhone();
    const topArea = document.querySelector('.hud-top-area');
    const subStack = document.querySelector('.hud-sub-stack');
    const tiredChip = document.querySelector('.tired-chip');
    const topBounds = computeTopSafeBounds({
      topAreaBottom: topArea ? topArea.getBoundingClientRect().bottom : 0,
      subStackBottom: subStack ? subStack.getBoundingClientRect().bottom : 0,
      tiredChipBottom: tiredChip ? tiredChip.getBoundingClientRect().bottom : 0,
      mobile,
      landscapeShort
    });
    if (topArea || subStack || tiredChip) {
      document.documentElement.style.setProperty('--top-chrome-h', `${topBounds.chromeBottom}px`);
    }
    cachedTopSafeY = topBounds.topSafeY;

    if (landscapeShort) {
      cachedBottomSafeY = window.innerHeight - 24;
      return;
    }

    const bb = document.getElementById('build-bar');
    const drawer = document.querySelector('.hud-drawer');
    const vc = document.getElementById('villager-card');
    const qb = document.getElementById('quick-bar');
    const dock = document.querySelector('.hud-dock');
    const anchor = bb || drawer || vc || qb || dock;
    if (anchor) {
      const r = anchor.getBoundingClientRect();
      cachedBottomSafeY = Math.max(cachedTopSafeY + 60, Math.floor(r.top) - 10);
    } else {
      cachedBottomSafeY = window.innerHeight - (mobile ? 88 : 64);
    }
  });
}

function bindWorldLabelDragPassthrough() {
  const wrap = document.getElementById('world-labels');
  if (!wrap) return;

  wrap.addEventListener('pointerdown', (e) => {
    if (wrap.dataset.obscured === 'true') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const pid = e.pointerId;
    const ptype = e.pointerType;
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    const onMove = (me) => {
      if (me.pointerId !== pid) return;
      if (!moved && Math.hypot(me.clientX - startX, me.clientY - startY) > 10) {
        moved = true;
        suppressNextLabelClick = true;
        window.removeEventListener('pointermove', onMove);
        world3d?.startExternalDrag?.(me.clientX, me.clientY, pid, ptype);
      }
    };

    const onUp = (ue) => {
      if (ue.pointerId !== pid) return;
      cleanup();
      if (moved) {
        setTimeout(() => { suppressNextLabelClick = false; }, 120);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}

function initThreeWorld() {
  const canvas = document.getElementById('canvas3d');
  world3d = new FarmWorld3D(canvas, {
    onSelectTile(tileId) {
      if (placementInfo) return;
      haptic(8);
      sfx.tap();
      selectTileInWorld(tileId, { onlyIfOccluded: true, zoom: false });
      renderHud();
    },
    onSelectVillager(villagerId) {
      if (placementInfo) return;
      if (!villagerCtrl.getVillagerById(villagerId)) return;
      haptic(8);
      sfx.tap();
      villagerCtrl.selectVillagerInWorld(villagerId, { onlyIfOccluded: true });
      renderHud();
    },
    onHoverVillager(info) {
      villagerCtrl.handleHoverVillager(info);
    },
    onClearSelect() {
      if (placementInfo) return;
      if (panelMode !== 'none' || openDrawer || selectedVillagerId) {
        clearSelectionInWorld();
        renderHud();
      }
    },
    onInteriorAction(act) {
      placementCtrl.handleInteriorAction(act);
    },
    onPlacementUpdate(info) {
      placementInfo = info;
      renderHud();
    },
    onPlacementConfirmTap(info) {
      placementCtrl.handleConfirmPlacement(info);
    },
    onRoadEraseTap(gx, gz) {
      placementCtrl.handleRoadEraseTap(gx, gz);
    },
    qualityMode
  });
  world3d.syncWorld(state, hasSelection());
  worldDirty = false;
  labelsDirty = true;

  let prevRenderTs = performance.now();
  function animate(ts) {
    requestAnimationFrame(animate);
    if (document.hidden) {
      prevRenderTs = ts;
      return;
    }
    const cameraMoving = typeof world3d.isCameraActive === 'function' ? world3d.isCameraActive() : false;
    const drawerOrModalOpen = Boolean(openDrawer || state.activeModal || isOfflineReportOpen());
    const targetFps = computeTargetFps({
      qualityMode,
      hidden: false,
      drawerOrModalOpen,
      paused: state.speed === 0,
      cameraMoving: cameraMoving || Boolean(placementInfo)
    });
    const minIntervalMs = targetFps > 0 ? (1000 / targetFps) - 1.2 : Infinity;
    const elapsedMs = ts - prevRenderTs;
    if (!worldDirty && elapsedMs < minIntervalMs) {
      return;
    }
    const dt = Math.min(0.08, Math.max(0.001, elapsedMs * 0.001));
    prevRenderTs = ts;
    if (worldDirty) {
      world3d.syncWorld(state, hasSelection());
      worldDirty = false;
      labelsDirty = true;
    }
    world3d.renderFrame(ts * 0.001, dt);
    const poseKey = typeof world3d.getCameraPoseSig === 'function'
      ? `${world3d.getCameraPoseSig()}|${window.innerWidth}x${window.innerHeight}|${drawerOrModalOpen ? 1 : 0}|${state.selectedTileId || ''}|${panelMode}`
      : '';
    if (labelsDirty || poseKey !== lastLabelPoseKey || ts - lastLabelSyncTs >= 250) {
      lastLabelPoseKey = poseKey;
      lastLabelSyncTs = ts;
      labelsDirty = false;
      updateFloatingLabels();
    }
  }
  requestAnimationFrame(animate);
}

function updateFloatingLabels() {
  if (!world3d) return;
  const wrap = document.getElementById('world-labels');
  if (!wrap) return;

  syncWorldLabelVisibility();

  // 建造/搬迁/拆路模式下暂时隐藏建筑名牌，确保拖拽虚影与网格选址完全无干扰
  if (world3d.mode === 'build' || world3d.mode === 'move' || world3d.mode === 'road_erase') {
    if (wrap.style.display !== 'none') wrap.style.display = 'none';
    return;
  }
  if (wrap.style.display === 'none') wrap.style.display = '';

  const mobile = isMobileViewport();

  if (world3d.mode === 'interior') {
    wrap.classList.remove('compact');
    delete wrap.dataset.lod;
    const spots = world3d.interiorHotspots || [];
    const spotStates = spots.map((sp) => {
      if (!isActionableIndoorKind(sp.kind)) return '';
      return isIndoorActionReady(state, sp.kind, sp.tileId || world3d.interiorTileId) ? 'ready' : 'done';
    });
    const sigAll = `in|${world3d.interiorTileId}|${spots.map((s, i) => `${s.label}:${spotStates[i]}`).join('|')}`;
    if (wrap.dataset.modeSig !== sigAll) {
      wrap.dataset.modeSig = sigAll;
      wrap.innerHTML = spots.map((sp, i) => {
        const isAction = isActionableIndoorKind(sp.kind);
        const ready = spotStates[i] === 'ready';
        const stateCls = isAction ? (ready ? ' spot-ready' : ' spot-done') : '';
        return `
          <button class="world-tag interior-tag${stateCls}" id="ihot-${i}" data-action="interior-hot" data-idx="${i}">
            ${renderIndoorHotspotInnerHtml({ spot: sp, ready, isAction })}
          </button>`;
      }).join('');
    }
    const padX = mobile ? 84 : 76;
    const minY = Math.max(mobile ? 148 : 96, cachedTopSafeY);
    const maxY = Math.min(window.innerHeight - (mobile ? 88 : 74), cachedBottomSafeY);
    spots.forEach((sp, i) => {
      const el = document.getElementById(`ihot-${i}`);
      if (!el) return;
      const scr = world3d.projectToScreen(sp.pos);
      if (!scr) {
        el.style.display = 'none';
      } else {
        el.style.display = 'inline-flex';
        const x = Math.max(padX, Math.min(window.innerWidth - padX, scr.x));
        const y = Math.max(minY, Math.min(maxY, scr.y));
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, calc(-100% - 6px))`;
      }
    });
    return;
  }

  // 三档焦距分级显隐
  const camDist = world3d.outdoorCam ? world3d.outdoorCam.dist : 34;
  const nextLod = camDist < 28 ? 'close' : camDist > 44 ? 'far' : 'mid';
  if (wrap.dataset.lod !== nextLod) {
    wrap.dataset.lod = nextLod;
  }
  wrap.classList.toggle('compact', nextLod === 'far');

  // 实体列表动态增删时同步重建标签 DOM
  const outdoorSig = `out|${state.tiles.map((t) => t.id).join(',')}`;
  if (wrap.dataset.modeSig !== outdoorSig) {
    wrap.dataset.modeSig = outdoorSig;
    wrap.innerHTML = state.tiles.map((t) => `<div class="world-tag" id="wtag-${t.id}" data-action="select-tile" data-tile="${t.id}"></div>`).join('');
  }

  const minOutY = cachedTopSafeY;
  const maxOutY = cachedBottomSafeY;
  for (const tile of state.tiles) {
    const el = document.getElementById(`wtag-${tile.id}`);
    if (!el) continue;
    const pos = getEntityWorldPos(tile);
    const baseY = getTerrainHeight(pos.x, pos.z);
    _projVec.set(pos.x, baseY + pos.labelY, pos.z);
    const scr = world3d.projectToScreen(_projVec);
    if (!scr || scr.x < -50 || scr.x > window.innerWidth + 50 || scr.y < minOutY || scr.y > maxOutY) {
      el.style.display = 'none';
      continue;
    }
    el.style.display = 'inline-flex';
    el.style.transform = `translate3d(${scr.x.toFixed(1)}px, ${scr.y.toFixed(1)}px, 0) translate(-50%, calc(-100% - 6px))`;

    const sel = state.selectedTileId === tile.id && hasSelection();
    const workers = getTileWorkers(state, tile.id).length;
    const stat = getShortStatus(state, tile);
    const urgentWater = tile.fog === 'unlocked' && tile.kind === 'field' && tile.moisture < 32;
    const urgentFert = tile.fog === 'unlocked' && tile.kind === 'field' && tile.fertility < 40;
    const fallow = tile.fog === 'unlocked' && tile.kind === 'field' && !tile.cropId;
    const contestActive = state.contest.active && state.contest.targetTileId === tile.id;
    const warn = urgentWater || urgentFert || fallow;
    const shortName = tile.name.replace(/（.*）/, '');
    const canEnter = Boolean(pos.enterable && tile.fog === 'unlocked');
    const sig = `${mobile}|${sel}|${tile.fog}|${shortName}|${stat}|${workers}|${canEnter}|${urgentWater}|${urgentFert}|${contestActive}|${warn}`;
    if (el.dataset.sig !== sig) {
      el.dataset.sig = sig;
      el.className = `world-tag fog-${tile.fog}${sel ? ' selected' : ''}${urgentWater ? ' urgent-water' : ''}${urgentFert ? ' urgent-fert' : ''}${contestActive ? ' contest-active' : ''}`;
      el.innerHTML = renderWorldTagInnerHtml({ tile, shortName, stat, warn, canEnter, workers, mobile });
    }
  }
}

function renderHud() {
  if (!mounts) return;
  const boundsChanged = hudUpdater.renderHudCore();
  villagerCtrl.renderVillagerHoverTag();
  syncWorldLabelVisibility();
  if (boundsChanged) scheduleMeasureBounds();
}

// ===== 全局事件监听与单点委托 =====

document.addEventListener('change', (e) => {
  drawerCtrl.handleP1SelectChange(e);
});

document.addEventListener('click', (e) => {
  if (suppressNextLabelClick && e.target.closest('#world-labels')) {
    suppressNextLabelClick = false;
    return;
  }

  if (drawerCtrl.handleP1Click(e)) return;
  if (drawerCtrl.handleMarketClick(e)) return;
  if (drawerCtrl.handleP2Click(e)) return;

  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const a = el.dataset.action;

  switch (a) {
    case 'speed':
      haptic(8);
      sfx.tap();
      state.speed = Number(el.dataset.val);
      break;
    case 'toggle-mute':
      haptic(6);
      sfx.toggleMute();
      renderHud();
      return;
    case 'toggle-quality':
      haptic(8);
      sfx.tap();
      qualityMode = qualityMode === 'eco' ? 'hd' : 'eco';
      writeQualityPref(qualityMode);
      applyQualityBodyClass(qualityMode);
      if (world3d && typeof world3d.setQualityMode === 'function') {
        world3d.setQualityMode(qualityMode);
      }
      labelsDirty = true;
      feedback.showToast(
        qualityMode === 'eco'
          ? '已切至「清凉省电」模式（30 FPS · 关闭毛玻璃 · 降功耗防发烫）'
          : '已切至「高清流畅」模式（高帧率 · 柔和阴影 · 毛玻璃）'
      );
      renderHud();
      return;
    case 'toggle-guide':
      sfx.tap();
      guideCollapsed = !guideCollapsed;
      writeGuideCollapsedPref(guideCollapsed);
      renderHud();
      return;
    case 'toggle-touch-mode':
      haptic(10);
      sfx.tap();
      touchMode = touchMode === 'pan' ? 'orbit' : 'pan';
      if (world3d) world3d.setTouchMode(touchMode);
      feedback.showToast(touchMode === 'orbit' ? '单指模式：绕屏幕中心 360° 旋转（双指随时缩放）' : '单指模式：拖动平移大地图（双指随时旋转/缩放）');
      renderHud();
      return;
    case 'select-tile':
      haptic(8);
      sfx.tap();
      placementCtrl.exitBuildFlow();
      selectTileInWorld(el.dataset.tile, { onlyIfOccluded: true, zoom: false });
      break;
    case 'focus-tile': {
      haptic(8);
      sfx.tap();
      placementCtrl.exitBuildFlow();
      const targetId = el.dataset.tile;
      if (targetId && getTileById(targetId)) {
        selectTileInWorld(targetId, { onlyIfOccluded: false, zoom: true });
      } else {
        // 如果引导目标是待新建建筑（如开垦新熟田/建造畜圈/建造农技站），直接打开「营造图鉴」！
        villagerCtrl.clearVillagerSelection();
        openDrawer = 'build';
        panelMode = 'none';
        cropPickerOpen = false;
      }
      break;
    }
    case 'open-detail':
      haptic(8);
      sfx.tap();
      villagerCtrl.clearVillagerSelection();
      panelMode = 'detail';
      cropPickerOpen = false;
      openDrawer = null;
      if (!isMobileViewport() && state.selectedTileId) {
        focusSelectedTile(state.selectedTileId, { onlyIfOccluded: true, zoom: false });
      }
      break;
    case 'back-quick':
      haptic(6);
      sfx.tap();
      panelMode = 'quick';
      cropPickerOpen = false;
      break;
    case 'close-panel':
      sfx.tap();
      clearSelectionInWorld();
      break;
    case 'close-villager-card':
      sfx.tap();
      villagerCtrl.clearVillagerSelection();
      renderHud();
      return;
    case 'toggle-crop-picker':
      haptic(6);
      sfx.tap();
      cropPickerOpen = !cropPickerOpen;
      renderHud();
      return;
    case 'build-cat':
      sfx.tap();
      buildCategory = el.dataset.cat || 'all';
      renderHud();
      return;
    case 'ledger-tab':
      sfx.tap();
      ledgerTab = el.dataset.tab || 'team';
      renderHud();
      return;
    case 'roster-filter':
      sfx.tap();
      rosterFilter = el.dataset.filter || 'all';
      renderHud();
      return;
    case 'roster-spec-filter':
      sfx.tap();
      rosterSpecFilter = el.dataset.spec || 'all';
      renderHud();
      return;
    case 'start-build':
      if (!placementCtrl.startBuildPlacement(el.dataset.type)) return;
      renderHud();
      return;
    case 'open-build-dorm':
      if (!placementCtrl.startBuildPlacement('dorm')) return;
      renderHud();
      return;
    case 'start-move':
      placementCtrl.startMovePlacement(el.dataset.tile);
      return;
    case 'start-road-erase':
      placementCtrl.startRoadErase();
      return;
    case 'build-rotate':
      haptic(6);
      sfx.tap();
      if (world3d) world3d.rotatePreview();
      return;
    case 'build-confirm':
      if (world3d) placementCtrl.handleConfirmPlacement(world3d.confirmPreview());
      return;
    case 'build-cancel':
      sfx.tap();
      placementCtrl.exitBuildFlow();
      renderHud();
      return;
    case 'enter-interior':
      haptic(14);
      sfx.tap();
      placementCtrl.exitBuildFlow();
      villagerCtrl.clearVillagerSelection();
      if (world3d) {
        openDrawer = null;
        panelMode = 'none';
        cropPickerOpen = false;
        world3d.enterInterior(el.dataset.tile, state);
      }
      break;
    case 'exit-interior':
      haptic(10);
      sfx.tap();
      if (world3d) {
        const prevTile = world3d.interiorTileId;
        world3d.exitInterior();
        if (prevTile && getTileById(prevTile)) {
          selectTileInWorld(prevTile, { onlyIfOccluded: true, zoom: false });
        } else {
          clearSelectionInWorld();
        }
      }
      break;
    case 'interior-hot': {
      const idx = Number(el.dataset.idx);
      const act = world3d && world3d.interiorHotspots && world3d.interiorHotspots[idx];
      if (act) placementCtrl.handleInteriorAction(act);
      return;
    }
    case 'open-drawer': {
      haptic(8);
      sfx.tap();
      placementCtrl.exitBuildFlow();
      villagerCtrl.clearVillagerSelection();
      openDrawer = el.dataset.drawer || 'ledger';
      if (openDrawer === 'p2') {
        p2Tab = el.dataset.guideTab || resolveDefaultP2Tab(state, p2Tab);
      }
      panelMode = 'none';
      cropPickerOpen = false;
      world3d?.setSelectedTile?.(null);
      break;
    }
    case 'drawer': {
      haptic(8);
      sfx.tap();
      placementCtrl.exitBuildFlow();
      const targetDrawer = el.dataset.drawer;
      const guideTab = el.dataset.guideTab;
      openDrawer = openDrawer === targetDrawer ? null : targetDrawer;
      if (openDrawer) {
        if (openDrawer === 'p1' && guideTab) p1Tab = guideTab;
        if (openDrawer === 'p2') {
          p2Tab = guideTab || resolveDefaultP2Tab(state, p2Tab);
        }
        if (openDrawer === 'p1') {
          const activeGuide = getGuideStep(state);
          if (activeGuide && activeGuide.actionDrawer === 'p1') {
            if (!state.guideSeen || typeof state.guideSeen !== 'object') state.guideSeen = {};
            if (activeGuide.contextKind === 'p1_auto') state.guideSeen.p1Auto = true;
            else state.guideSeen.p1Workshop = true;
          }
        }
        villagerCtrl.clearVillagerSelection();
        panelMode = 'none';
        cropPickerOpen = false;
        world3d?.setSelectedTile?.(null);
      }
      break;
    }
    case 'close-drawer':
      sfx.tap();
      openDrawer = null;
      break;
    case 'cam-rot-l':
      sfx.tap();
      if (world3d) world3d.rotateBy(-0.48);
      return;
    case 'cam-rot-r':
      sfx.tap();
      if (world3d) world3d.rotateBy(0.48);
      return;
    case 'cam-zoom-in':
      sfx.tap();
      if (world3d) world3d.zoomBy(-5);
      return;
    case 'cam-zoom-out':
      sfx.tap();
      if (world3d) world3d.zoomBy(5);
      return;
    case 'cam-reset':
      sfx.tap();
      if (world3d) world3d.resetCamera();
      return;
    default: {
      const outcome = drawerCtrl.handleSimActionClick(a, el);
      if (outcome === 'unhandled') return;
      break;
    }
  }

  saveState();
  renderHud();
});

window.addEventListener('resize', () => {
  scheduleMeasureBounds();
  renderHud();
});

document.addEventListener('keydown', (e) => {
  drawerCtrl.handleKeydown(e);
});

// ===== 启动挂载与主循环 =====

hudUpdater.initHudMounts();
bindWorldLabelDragPassthrough();
initThreeWorld();
if (state.lastToast) feedback.showToast(state.lastToast);
renderHud();
scheduleMeasureBounds();

// ---- 离线出工结算：出工日志弹窗 + 隐藏/关闭页面存档 + 定时存档 ----
function presentOfflineReport() {
  const rep = state.offline && state.offline.report;
  if (!rep) return;
  showOfflineReport({
    report: rep,
    pendingBonus: state.offline.pendingBonus,
    superviseCost: getSuperviseCost(state),
    canSupervise: canSupervise(state),
    onChoose: (mode) => {
      const res = claimOfflineBonus(state, mode);
      if (!res.ok) {
        feedback.showToast(res.msg, { tone: 'error', shake: true });
        return res;
      }
      haptic(10);
      if (mode === 'supervise') sfx.upgrade();
      else sfx.tap();
      feedback.showToast(res.msg);
      saveState();
      renderHud();
      queueMicrotask(syncWorldLabelVisibility);
      return res;
    }
  });
  syncWorldLabelVisibility();
}
presentOfflineReport();

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stampSaveTime(state);
    saveState();
    return;
  }
  if (isOfflineReportOpen() || typeof state.lastSavedAt !== 'number') return;
  if (Date.now() - state.lastSavedAt < OFFLINE_MIN_MS) return;
  const rep = settleOffline(state, Date.now());
  if (!rep) return;
  feedback.syncFeedbackCursor();
  lastTermStamp = `${state.year}|${state.termIndex}`;
  lastRedFlagCount = state.redFlags || 0;
  feedback.resetResourceSnapshot();
  markDirty();
  feedback.showToast(state.lastToast);
  saveState();
  renderHud();
  presentOfflineReport();
});
window.addEventListener('beforeunload', saveState);
window.addEventListener('pagehide', saveState);
setInterval(() => {
  if (!document.hidden) saveState();
}, 20000);

setInterval(() => {
  if (state.speed === 0 || state.activeModal) return;
  if (document.hidden || isOfflineReportOpen()) return; // 离线结算接管隐藏期间；出工日志未合上时暂停
  const steps = state.speed === 4 ? 4 : state.speed === 2 ? 2 : 1;
  for (let i = 0; i < steps; i++) {
    if (state.activeModal) break;
    tickDay(state);
  }
  feedback.syncToastFromState();
  feedback.drainFeedback();

  // 节气交替水墨印章过场 & 流动红旗朱红落印
  const curTermStamp = `${state.year}|${state.termIndex}`;
  if (curTermStamp !== lastTermStamp) {
    lastTermStamp = curTermStamp;
    if (!state.activeModal) {
      const term = getSolarTerm(state.termIndex);
      triggerTermTransition({
        year: state.year,
        termName: term.name,
        seasonKey: seasonKey(term.season),
        keyNode: term.keyNode || '',
        proverb: term.proverb || ''
      });
    }
  }
  if ((state.redFlags || 0) > lastRedFlagCount) {
    lastRedFlagCount = state.redFlags;
    triggerSealStamp({ label: '流动红旗', sub: `累计获颁 ${state.redFlags} 面`, tone: 'red' });
  }

  markDirty();
  if (state.dayInTerm === 1) saveState();
  renderHud();
}, 600);
