import * as THREE from 'three';
import { createInitialState } from '../data/initialState.js';
import { getSolarTerm, isWinterTerm } from '../data/solarTerms.js';
import { CROPS, getUnlockedCrops } from '../data/crops.js';
import { STAGE1_TECHS } from '../data/tech.js';
import { BUILDING_CATALOG } from '../data/buildingCatalog.js';
import { isBlueprintUnlocked, getPlacedCount } from '../engine/gridSystem.js';
import {
  tickDay,
  getTileWorkers,
  getIdleVillagers,
  getMilestones,
  getGuideStep,
  hasTech,
  hasUnlockedKind,
  assignVillager,
  unassignVillager,
  quickAssignToTile,
  quickUnassignFromTile,
  fillTileWorkers,
  autoAssignIdleVillagers,
  plantCrop,
  applyManure,
  emergencyWater,
  startLaborContest,
  researchTech,
  getNextBuildingUpgrade,
  upgradeBuilding,
  performIndoorAction,
  resolveEventChoice,
  computeCropYieldBreakdown,
  getGrainForecast,
  getTiredVillagers,
  restTiredVillagers,
  isIndoorActionReady,
  placeBuilding,
  moveBuilding,
  demolishBuilding,
  removeRoadAt,
  getPopulationSummary,
  getDormStats,
  recruitVillager
} from '../engine/simulation.js';
import { FarmWorld3D } from '../world3d/Engine3D.js';
import { getEntityWorldPos, getTerrainHeight } from '../world3d/TerrainAndFoliage.js';
import { sfx } from './sound.js';
import { seasonKey } from './icons.js';
import {
  renderTopHudHtml,
  renderSubHudHtml,
  renderToastHtml,
  renderDesktopCamChipHtml,
  renderThumbPadHtml,
  renderBuildBarHtml,
  renderQuickBarHtml,
  renderWorldTagInnerHtml,
  renderIndoorHotspotInnerHtml,
  renderVillagerHoverTagHtml,
  renderVillagerCardHtml,
  resolveInitialGuideCollapsed,
  computeTopSafeBounds
} from './hudViews.js';
import {
  renderDockHtml,
  renderInspectorHtml,
  renderDrawerHtml,
  renderRosterGalleryItemsHtml,
  renderModalHtml
} from './sheetViews.js';
import {
  launchFlyingTokens,
  triggerSealStamp,
  triggerTermTransition,
  attachSheetSwipeDismiss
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
import { ensureOrdersState, deliverOrder, abandonOrder } from '../engine/orders.js';
import { getOrdersHudKey, getOrdersPanelKey, renderOrdersDrawerHtml } from './ordersView.js';
import { ensureProcessingState } from '../engine/processing.js';
import { ensureAutomationState } from '../engine/automation.js';
import { ensureVillageScoreState } from '../engine/villageScore.js';
import {
  getP1HudKey,
  getP1PanelKey,
  renderP1DrawerHtml,
  handleP1Action
} from './p1Views.js';
import {
  ensureLegacyState,
  loadLegacyFromStorage,
  saveLegacyToStorage,
  purchaseLegacyPerk,
  buildNextEraState
} from '../engine/legacy.js';
import {
  ensureAlmanacState,
  claimSeasonCollectionBonus,
  claimFestivalReward
} from '../engine/solarFestivals.js';
import {
  ensureStoriesState,
  resolveVillagerStory
} from '../engine/villagerStories.js';
import {
  getP2HudKey,
  getP2PanelKey,
  resolveDefaultP2Tab,
  renderP2DrawerHtml
} from './p2Views.js';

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

let state = loadState();
// 离线出工结算：读档后立即规范化并结算（须在下方各类 UI 快照之前，避免收成飘字/资源脉冲刷屏）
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
let world3d = null;
let worldDirty = true;

// 解耦 HUD 持久挂载节点与独立签名缓存
let mounts = null;
const mountKeys = { vignette: '', top: '', sub: '', toast: '', cam: '', thumb: '', villagerHover: '', panel: '', dock: '', modal: '' };
let lastPanelKind = 'none';

// 资源脉冲反馈与自动消失独立 Toast
let prevRes = {
  grain: Math.floor(state.grain),
  pop: state.villagers.length,
  workpoints: Math.floor(state.workpoints),
  manure: state.manure,
  redFlags: state.redFlags
};
const resBump = { grain: '', pop: '', workpoints: '', manure: '', redFlags: '' };
const resBumpTimers = {};

let lastFeedbackId = getMaxFeedbackId(state);
let toastVisible = Boolean(state.lastToast);
let toastTone = '';
let toastShake = false;
let toastSeq = 0;
let lastSeenToast = state.lastToast || '';
let toastTimer = null;

// 缓存上下安全区边界，避免 60fps 标签投影循环触发布局重排
let cachedTopSafeY = isMobileViewport() ? 156 : 76;
let cachedBottomSafeY = window.innerHeight - (isMobileViewport() ? 88 : 64);
let boundsRaf = 0;

let suppressNextLabelClick = false;

const hasSelection = () => panelMode !== 'none' && !placementInfo;

function getMaxFeedbackId(st) {
  if (!st || !Array.isArray(st.recentFeedback) || st.recentFeedback.length === 0) return 0;
  return st.recentFeedback.reduce((m, f) => (f && f.id > m ? f.id : m), 0);
}

function haptic(ms = 10) {
  try {
    if (navigator.vibrate) navigator.vibrate(ms);
  } catch {
    // ignore unsupported environments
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
        return p;
      }
    }
  } catch {
    // ignore storage errors
  }
  const fresh = createInitialState();
  ensureLegacyState(fresh, loadLegacyFromStorage());
  return fresh;
}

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

function showToast(msg, { tone = '', shake = false } = {}) {
  if (!msg) return;
  state.lastToast = msg;
  lastSeenToast = msg;
  toastTone = tone;
  toastShake = shake;
  toastSeq += 1;
  toastVisible = true;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastVisible = false;
    toastShake = false;
    renderHud();
  }, 3400);
}

function syncToastFromState() {
  if (state.lastToast && state.lastToast !== lastSeenToast) {
    showToast(state.lastToast);
  }
}

function triggerResBump(key, cls) {
  resBump[key] = cls;
  if (resBumpTimers[key]) clearTimeout(resBumpTimers[key]);
  resBumpTimers[key] = setTimeout(() => {
    resBump[key] = '';
    const el = document.getElementById(`res-val-${key}`);
    if (el) el.classList.remove('bump-up', 'bump-down');
  }, 460);
}

function trackResourceChanges() {
  const cur = {
    grain: Math.floor(state.grain),
    pop: state.villagers.length,
    workpoints: Math.floor(state.workpoints),
    manure: state.manure,
    redFlags: state.redFlags
  };
  const dGrain = cur.grain - prevRes.grain;
  if (dGrain >= 1) triggerResBump('grain', 'bump-up');
  else if (dGrain <= -15) triggerResBump('grain', 'bump-down');

  const dPop = cur.pop - prevRes.pop;
  if (dPop > 0) triggerResBump('pop', 'bump-up');
  else if (dPop < 0) triggerResBump('pop', 'bump-down');

  const dWp = cur.workpoints - prevRes.workpoints;
  if (dWp >= 8) triggerResBump('workpoints', 'bump-up');
  else if (dWp <= -1) triggerResBump('workpoints', 'bump-down');

  const dManure = cur.manure - prevRes.manure;
  if (dManure > 0) triggerResBump('manure', 'bump-up');
  else if (dManure < 0) triggerResBump('manure', 'bump-down');

  const dFlags = cur.redFlags - prevRes.redFlags;
  if (dFlags > 0) triggerResBump('redFlags', 'bump-up');
  else if (dFlags < 0) triggerResBump('redFlags', 'bump-down');

  prevRes = cur;
}

function resetResourceSnapshot() {
  prevRes = {
    grain: Math.floor(state.grain),
    pop: state.villagers.length,
    workpoints: Math.floor(state.workpoints),
    manure: state.manure,
    redFlags: state.redFlags
  };
  for (const k of Object.keys(resBump)) {
    resBump[k] = '';
    if (resBumpTimers[k]) clearTimeout(resBumpTimers[k]);
  }
}

function projectTileScreen(tileId) {
  let x = window.innerWidth * 0.5;
  let y = window.innerHeight * 0.42;
  const tile = tileId ? getTileById(tileId) : null;
  if (world3d && world3d.mode === 'outdoor' && tile) {
    const pos = getEntityWorldPos(tile);
    const baseY = getTerrainHeight(pos.x, pos.z);
    _projVec.set(pos.x, baseY + (pos.labelY || 2.4) + 0.55, pos.z);
    const scr = world3d.projectToScreen(_projVec);
    if (scr && scr.x >= 20 && scr.x <= window.innerWidth - 20 && scr.y >= 40 && scr.y <= window.innerHeight - 40) {
      x = scr.x;
      y = scr.y;
    }
  }
  return { x, y };
}

function spawnWorldPopup(tileId, text, tone = 'gold', staggerIdx = 0) {
  const layer = document.getElementById('fx-layer');
  if (!layer || !text) return;

  while (layer.children.length >= 6) {
    layer.removeChild(layer.firstElementChild);
  }

  const origin = projectTileScreen(tileId);
  const jitterX = (Math.random() - 0.5) * 24;
  const minY = cachedTopSafeY + 12;
  const maxY = Math.max(minY + 32, cachedBottomSafeY - 12);
  const clampedX = Math.max(56, Math.min(window.innerWidth - 56, origin.x + jitterX));
  const clampedY = Math.max(minY, Math.min(maxY, origin.y - staggerIdx * 24));

  const el = document.createElement('div');
  el.className = `fx-float tone-${tone || 'gold'}`;
  el.textContent = text;
  el.style.left = `${clampedX.toFixed(1)}px`;
  el.style.top = `${clampedY.toFixed(1)}px`;
  layer.appendChild(el);

  const cleanup = () => {
    if (el.parentNode) el.parentNode.removeChild(el);
  };
  el.addEventListener('animationend', cleanup, { once: true });
  setTimeout(cleanup, 1250);
}

function drainFeedback() {
  const empty = { burstKeys: new Set(), playedHarvest: false, playedUpgrade: false };
  if (!Array.isArray(state.recentFeedback) || state.recentFeedback.length === 0) return empty;
  const fresh = state.recentFeedback.filter((fb) => fb && fb.id > lastFeedbackId);
  if (fresh.length === 0) return empty;

  let playedHarvest = false;
  let playedUpgrade = false;
  const burstKeys = new Set();

  fresh.forEach((fb, idx) => {
    if (fb.id > lastFeedbackId) lastFeedbackId = fb.id;
    spawnWorldPopup(fb.tileId, fb.text, fb.tone || 'gold', idx);
    const origin = projectTileScreen(fb.tileId);

    let burstKind = null;
    if (fb.type === 'harvest' || fb.type === 'self_plot') {
      burstKind = 'harvest';
      launchFlyingTokens({
        fromX: origin.x,
        fromY: origin.y,
        targetSelector: '#res-val-grain',
        count: fb.type === 'harvest' ? 7 : 4,
        kind: 'grain',
        onArrive: () => triggerResBump('grain', 'bump-up')
      });
      if (!playedHarvest) {
        sfx.harvest();
        playedHarvest = true;
      }
    } else if (fb.type === 'upgrade' || fb.type === 'project' || fb.type === 'unlock' || fb.type === 'tech') {
      burstKind = 'upgrade';
      triggerSealStamp({
        label: fb.type === 'upgrade' ? '建筑蜕变' : fb.type === 'tech' ? '农技已推广' : '工程落成',
        sub: fb.text,
        tone: fb.type === 'upgrade' ? 'gold' : 'red'
      });
      if (!playedUpgrade) {
        sfx.upgrade();
        playedUpgrade = true;
      }
    } else if (fb.type === 'water') {
      burstKind = 'water';
    } else if (fb.type === 'manure') {
      burstKind = 'manure';
      launchFlyingTokens({
        fromX: origin.x,
        fromY: origin.y,
        targetSelector: '#res-val-manure',
        count: 4,
        kind: 'manure',
        onArrive: () => triggerResBump('manure', 'bump-up')
      });
    } else if (fb.type === 'work' || fb.type === 'contest') {
      burstKind = 'work';
    }

    if (burstKind && fb.tileId) {
      const bk = `${fb.tileId}:${burstKind}`;
      burstKeys.add(bk);
      world3d?.spawnBurst?.(fb.tileId, burstKind);
    }
  });

  return { burstKeys, playedHarvest, playedUpgrade };
}

function handleSimAction(res, { onOk, burstTileId, burstKind, popupTileId, popupText, popupTone } = {}) {
  if (res && res.ok === false) {
    showToast(res.msg || '当前无法执行此操作', { tone: 'error', shake: true });
    sfx.error();
    haptic(18);
    return false;
  }
  syncToastFromState();
  if (res && res.msg && res.msg !== lastSeenToast) {
    showToast(res.msg);
  }
  const drained = drainFeedback();
  if (popupText && popupTileId && drained.burstKeys.size === 0) {
    spawnWorldPopup(popupTileId, popupText, popupTone || 'gold', 0);
  }
  if (burstTileId && burstKind && !drained.burstKeys.has(`${burstTileId}:${burstKind}`)) {
    world3d?.spawnBurst?.(burstTileId, burstKind);
  }
  if (onOk) onOk(res, drained);
  return true;
}

let lastLabelOverlayKey = '';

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

function getVillagerById(villagerId) {
  if (!villagerId || !Array.isArray(state.villagers)) return null;
  return state.villagers.find((v) => v.id === villagerId) || null;
}

function renderVillagerHoverTag() {
  if (!mounts || !mounts.villagerHover) return;
  const inMode = world3d ? world3d.mode : 'outdoor';
  const suppressed = Boolean(
    placementInfo ||
    openDrawer ||
    state.activeModal ||
    isOfflineReportOpen() ||
    inMode !== 'outdoor' ||
    !hoveredVillager ||
    !hoveredVillager.villagerId
  );
  const v = suppressed ? null : getVillagerById(hoveredVillager.villagerId);
  if (!v) {
    if (mountKeys.villagerHover !== '') {
      mountKeys.villagerHover = '';
      mounts.villagerHover.innerHTML = '';
    }
    return;
  }
  const assignedTile = v.assignedTileId ? getTileById(v.assignedTileId) : null;
  const clampX = Math.max(96, Math.min(window.innerWidth - 96, hoveredVillager.screenX));
  const clampY = Math.max(66, Math.min(window.innerHeight - 48, hoveredVillager.screenY));
  const key = `${v.id}|${v.name}|${v.assignedTileId || ''}|${assignedTile ? assignedTile.name : ''}|${v.sickTerms || 0}|${Math.round(v.stamina ?? 100)}|${v.specialty ? `${v.specialty.id}.${v.specialty.stars}` : ''}|${Math.round(clampX)}|${Math.round(clampY)}`;
  if (key === mountKeys.villagerHover) return;
  mountKeys.villagerHover = key;
  mounts.villagerHover.innerHTML = renderVillagerHoverTagHtml({
    villager: v,
    assignedTile,
    screenX: clampX,
    screenY: clampY
  });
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

function selectVillagerInWorld(villagerId, { onlyIfOccluded = true } = {}) {
  const v = getVillagerById(villagerId);
  if (!v) return false;
  selectedVillagerId = villagerId;
  hoveredVillager = null;
  panelMode = 'none';
  cropPickerOpen = false;
  openDrawer = null;
  world3d?.setSelectedTile?.(null);
  world3d?.setSelectedVillager?.(villagerId);
  world3d?.focusVillager?.(villagerId, {
    uiOffsetY: isMobileViewport() ? 0.14 : 0.08,
    onlyIfOccluded,
    zoom: false
  });
  renderVillagerHoverTag();
  return true;
}

function clearVillagerSelection() {
  selectedVillagerId = null;
  hoveredVillager = null;
  world3d?.setSelectedVillager?.(null);
  renderVillagerHoverTag();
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
  renderVillagerHoverTag();
}

function clearSelectionInWorld() {
  panelMode = 'none';
  cropPickerOpen = false;
  openDrawer = null;
  selectedVillagerId = null;
  hoveredVillager = null;
  world3d?.setSelectedTile?.(null);
  world3d?.setSelectedVillager?.(null);
  renderVillagerHoverTag();
}

function exitBuildFlow() {
  if (world3d && (world3d.mode === 'build' || world3d.mode === 'move' || world3d.mode === 'road_erase')) {
    world3d.cancelBuildMode();
  }
  placementInfo = null;
}

function startBuildPlacement(typeId) {
  const item = BUILDING_CATALOG[typeId];
  if (!item) return false;
  haptic(10);
  sfx.tap();
  openDrawer = null;
  panelMode = 'none';
  cropPickerOpen = false;
  selectedVillagerId = null;
  hoveredVillager = null;
  world3d?.setSelectedVillager?.(null);
  renderVillagerHoverTag();
  if (world3d) {
    world3d.enterBuildMode(typeId, state);
  }
  return true;
}

function handleConfirmPlacement(info) {
  if (!info) return;
  if (info.mode === 'road_erase') {
    exitBuildFlow();
    renderHud();
    return;
  }
  if (!info.valid) {
    showToast(info.reason || '当前位置不可摆放', { tone: 'error', shake: true });
    sfx.error();
    haptic(18);
    return;
  }

  if (info.mode === 'build') {
    const item = BUILDING_CATALOG[info.typeId];
    const res = placeBuilding(state, info.typeId, info.gx, info.gz, info.rotStep);
    if (!handleSimAction(res)) {
      renderHud();
      return;
    }

    if (item && item.isRoad) {
      // 道路支持连续快铺：立即同步 3D 道路网格并保持铺路模式
      sfx.plant();
      haptic(8);
      if (world3d) {
        world3d.syncWorld(state, false);
        worldDirty = false;
        // 刷新当前光标格子的合法性状态（提示「此处已是同类道路」）
        world3d.nudgePreview?.(0, 0);
      }
      saveState();
      renderHud();
      return;
    }

    // 普通建筑/农田落成
    haptic(16);
    if (item && item.buildMode === 'instant') {
      sfx.upgrade();
      triggerSealStamp({ label: '营建落成', sub: item.name, tone: 'gold' });
    } else {
      sfx.plant();
    }
    exitBuildFlow();
    if (world3d) {
      world3d.syncWorld(state, true);
      worldDirty = false;
    }
    if (res.tile) {
      selectTileInWorld(res.tile.id, { onlyIfOccluded: true, zoom: false });
      world3d?.spawnBurst?.(res.tile.id, item?.buildMode === 'instant' ? 'upgrade' : 'work');
    }
    saveState();
    renderHud();
    return;
  }

  if (info.mode === 'move') {
    const res = moveBuilding(state, info.moveTileId, info.gx, info.gz, info.rotStep);
    if (!handleSimAction(res)) {
      renderHud();
      return;
    }
    haptic(12);
    sfx.assign(1);
    const movedId = info.moveTileId;
    exitBuildFlow();
    if (world3d) {
      world3d.syncWorld(state, true);
      worldDirty = false;
    }
    if (movedId && getTileById(movedId)) {
      selectTileInWorld(movedId, { onlyIfOccluded: true, zoom: false });
      world3d?.spawnBurst?.(movedId, 'work');
    }
    saveState();
    renderHud();
  }
}

function handleInteriorAction(act) {
  if (!act) return;
  haptic(12);
  if (act.kind === 'open_drawer') {
    sfx.tap();
    openDrawer = act.drawer;
    if (openDrawer === 'p2') {
      p2Tab = resolveDefaultP2Tab(state, p2Tab);
    }
    panelMode = 'none';
    cropPickerOpen = false;
  } else if (act.kind === 'upgrade_building') {
    const res = upgradeBuilding(state, act.tileId);
    if (handleSimAction(res, { onOk: (_r, d) => { if (!d.playedUpgrade) sfx.upgrade(); } })) {
      markDirty();
    }
  } else {
    const res = performIndoorAction(state, act.kind, act.tileId);
    if (handleSimAction(res, {
      onOk: (_r, d) => {
        if (act.kind === 'indoor_manure') sfx.manure();
        else if (!d.playedHarvest) sfx.harvest();
      }
    })) {
      markDirty();
    }
  }
  saveState();
  renderHud();
}

function initHudMounts() {
  const root = document.getElementById('hud-root');
  root.innerHTML = `
    <div id="hud-vignette" class="climate-vignette" aria-hidden="true"></div>
    <div class="hud-top-area">
      <div id="hud-top-mount" class="hud-mount"></div>
      <div id="hud-sub-mount" class="hud-mount"></div>
    </div>
    <div id="hud-toast-mount" class="hud-mount"></div>
    <div id="hud-cam-mount" class="hud-mount"></div>
    <div id="hud-thumb-mount" class="hud-mount"></div>
    <div id="hud-villager-hover-mount" class="hud-mount"></div>
    <div id="hud-panel-mount" class="hud-mount"></div>
    <div id="hud-dock-mount" class="hud-mount"></div>
    <div id="hud-modal-mount" class="hud-mount"></div>
  `;
  mounts = {
    root,
    vignette: document.getElementById('hud-vignette'),
    top: document.getElementById('hud-top-mount'),
    sub: document.getElementById('hud-sub-mount'),
    toast: document.getElementById('hud-toast-mount'),
    cam: document.getElementById('hud-cam-mount'),
    thumb: document.getElementById('hud-thumb-mount'),
    villagerHover: document.getElementById('hud-villager-hover-mount'),
    panel: document.getElementById('hud-panel-mount'),
    dock: document.getElementById('hud-dock-mount'),
    modal: document.getElementById('hud-modal-mount')
  };
  attachSheetSwipeDismiss(mounts.panel, () => {
    sfx.tap();
    haptic(6);
    openDrawer = null;
    clearSelectionInWorld();
    renderHud();
  });

  // 委托监听百人名录搜索框：就地刷新网格与计数，绝不丢失键盘焦点与中文输入法态
  mounts.panel.addEventListener('input', (e) => {
    const target = e.target;
    if (!target || target.id !== 'roster-search-input') return;
    rosterSearch = target.value || '';
    const gridEl = mounts.panel.querySelector('#roster-grid');
    const countEl = mounts.panel.querySelector('#roster-match-count');
    if (gridEl) {
      const res = renderRosterGalleryItemsHtml(state, { rosterFilter, rosterSpecFilter, rosterSearch });
      gridEl.innerHTML = res.html;
      if (countEl) countEl.textContent = `共 ${res.matchCount}/${res.totalCount}`;
      const popSummary = getPopulationSummary(state);
      mountKeys.panel = buildRosterPanelKey(isMobileViewport(), popSummary);
    } else {
      renderHud();
    }
  });
}

function buildRosterPanelKey(mobile, popSummary) {
  const teamSig = (state.villagers || [])
    .map((v) => `${v.rosterId || v.name}:${v.specialty ? `${v.specialty.id}.${v.specialty.stars}.${v.specialty.exp}` : ''}`)
    .join(',');
  return `drawer|ledger|roster|${mobile}|${ledgerTab}|${rosterFilter}|${rosterSpecFilter}|${rosterSearch}|${popSummary.count}|${popSummary.cap}|${popSummary.vacant}|${teamSig}`;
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
      if (!getVillagerById(villagerId)) return;
      haptic(8);
      sfx.tap();
      selectVillagerInWorld(villagerId, { onlyIfOccluded: true });
      renderHud();
    },
    onHoverVillager(info) {
      if (!info || !info.villagerId || placementInfo || openDrawer || state.activeModal || isOfflineReportOpen()) {
        if (hoveredVillager !== null) {
          hoveredVillager = null;
          renderVillagerHoverTag();
        }
        return;
      }
      hoveredVillager = {
        villagerId: info.villagerId,
        screenX: info.screenX,
        screenY: info.screenY
      };
      renderVillagerHoverTag();
    },
    onClearSelect() {
      if (placementInfo) return;
      if (panelMode !== 'none' || openDrawer || selectedVillagerId) {
        clearSelectionInWorld();
        renderHud();
      }
    },
    onInteriorAction(act) {
      handleInteriorAction(act);
    },
    onPlacementUpdate(info) {
      placementInfo = info;
      renderHud();
    },
    onPlacementConfirmTap(info) {
      handleConfirmPlacement(info);
    },
    onRoadEraseTap(gx, gz) {
      const res = removeRoadAt(state, gx, gz);
      if (handleSimAction(res, { onOk: () => sfx.unassign() })) {
        haptic(8);
        if (world3d) {
          world3d.syncWorld(state, false);
          worldDirty = false;
        }
        saveState();
      }
      renderHud();
    }
  });
  world3d.syncWorld(state, hasSelection());
  worldDirty = false;

  let prevTs = performance.now();
  function animate(ts) {
    const dt = Math.min(0.05, (ts - prevTs) * 0.001);
    prevTs = ts;
    if (worldDirty) {
      world3d.syncWorld(state, hasSelection());
      worldDirty = false;
    }
    world3d.renderFrame(ts * 0.001, dt);
    updateFloatingLabels();
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
}

function getShortStatus(tile) {
  if (tile.fog === 'shrouded') return '未探';
  if (tile.fog === 'preview') return `${Math.round((tile.projectProgress / tile.projectRequired) * 100)}%`;
  if (tile.kind === 'field') {
    if (tile.moisture < 32) return '缺水!';
    const c = tile.cropId ? CROPS[tile.cropId] : null;
    return c ? `${c.shortName} ${Math.round(tile.cropProgress)}%` : '待播!';
  }
  const lv = (state.buildingLevels && state.buildingLevels[tile.id]) || tile.level || 1;
  if (tile.kind === 'livestock') return `Lv.${lv}`;
  if (tile.kind === 'self_plot') return state.selfPlotPausedTerms > 0 ? '暂缓' : `${Math.round(tile.harvestProgress)}%`;
  if (tile.kind === 'canal') return '通水';
  if (tile.kind === 'research') return `Lv.${lv}`;
  if (tile.kind === 'outpost') return '农机';
  if (tile.kind === 'well') return '灌溉12m';
  if (tile.kind === 'dorm') return `Lv.${lv} · +${getDormStats(lv).cap}床`;
  if (tile.kind === 'threshing') return '工分+15%';
  if (tile.kind === 'granary') return `${Math.floor(state.grain)}斤`;
  return `Lv.${lv}`;
}

function isActionableIndoorKind(kind) {
  return kind === 'indoor_feed_ox' || kind === 'indoor_manure' || kind === 'indoor_bonus';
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
    const stat = getShortStatus(tile);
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

function hasAffordableTech() {
  return STAGE1_TECHS.some((tech) => {
    if (hasTech(state, tech.id)) return false;
    if (tech.requiresTech && !hasTech(state, tech.requiresTech)) return false;
    if (tech.requiresKind && !hasUnlockedKind(state, tech.requiresKind)) return false;
    if (!tech.requiresKind && tech.requiresTile) {
      const rt = state.tiles.find((t) => t.id === tech.requiresTile);
      if (!rt || rt.fog !== 'unlocked') return false;
    }
    return state.grain >= tech.costGrain && state.workpoints >= tech.costWorkpoints;
  });
}

function renderHud() {
  if (!mounts) return;

  trackResourceChanges();

  const term = getSolarTerm(state.termIndex);
  const sKey = seasonKey(term.season);
  if (mounts.root.dataset.season !== sKey) {
    mounts.root.dataset.season = sKey;
  }

  const inMode = world3d ? world3d.mode : 'outdoor';
  const inTileId = world3d ? world3d.interiorTileId : '';
  const mobile = isMobileViewport();
  const idleCount = getIdleVillagers(state).length;
  const tired = getTiredVillagers(state);
  const sickCount = state.villagers.filter((v) => v.sickTerms > 0).length;
  const ms = getMilestones(state);
  const msDone = ms.filter((m) => m.done).length;
  const gd = state.grain < state.grainWarningLine;
  const wc = state.droughtActive ? 'drought' : state.weather === '喜雨' ? 'rain' : '';
  const guide = getGuideStep(state);
  const inTile = inTileId ? getTileById(inTileId) : null;
  const fc = getGrainForecast(state);
  const popSummary = getPopulationSummary(state);
  const muted = sfx.isMuted();
  const grainFloor = Math.floor(state.grain);
  const wpFloor = Math.floor(state.workpoints);
  const moraleRound = Math.round(state.morale);
  const placementActive = Boolean(placementInfo);

  let boundsChanged = false;

  // 1. 气候/缺粮边缘氛围暗角
  const vigCls = `climate-vignette${state.droughtActive ? ' drought' : ''}${gd ? ' starve' : ''}`;
  if (vigCls !== mountKeys.vignette) {
    mountKeys.vignette = vigCls;
    mounts.vignette.className = vigCls;
  }

  // 2. 顶部主控条与五列资源条
  const highlightBtnId = (
    inMode === 'interior' ||
    placementActive ||
    !guide ||
    !guide.highlightBtnId ||
    (guide.actionDrawer && openDrawer === guide.actionDrawer)
  ) ? null : guide.highlightBtnId;
  const topKey = `${mobile}|${sKey}|${inMode}|${inTileId}|${state.year}|${state.termIndex}|${state.dayInTerm}|${state.weather}|${wc}|${state.speed}|${muted}|${grainFloor}|${fc.runwayTerms}|${gd}|${popSummary.count}|${popSummary.cap}|${popSummary.vacant}|${popSummary.burnPerTerm}|${wpFloor}|${idleCount}|${state.manure}|${moraleRound}|${state.redFlags}|${msDone}|${resBump.grain}|${resBump.pop}|${resBump.workpoints}|${resBump.manure}|${resBump.redFlags}|${getOrdersHudKey(state)}|${getP1HudKey(state)}|${getP2HudKey(state)}|${highlightBtnId || ''}`;
  if (topKey !== mountKeys.top) {
    mountKeys.top = topKey;
    mounts.top.innerHTML = renderTopHudHtml({
      state,
      term,
      inMode,
      inTile,
      mobile,
      idleCount,
      msDone,
      forecast: fc,
      popSummary,
      muted,
      grainDanger: gd,
      weatherClass: wc,
      resBump,
      highlightBtnId
    });
    boundsChanged = true;
  }

  // 3. 次级悬浮条（建造/搬迁时自动收敛隐藏，让出全部顶部视野）
  const hideSubInBuild = placementActive;
  const subKey = `${mobile}|${hideSubInBuild}|${guideCollapsed}|${inMode}|${inTileId}|${state.buildingLevels?.[inTileId] || 1}|${guide.step}|${guide.contextKind || ''}|${guide.actionDrawer || ''}|${guide.actionTab || ''}|${guide.title || ''}|${guide.focusTileId || ''}|${tired.length}`;
  if (subKey !== mountKeys.sub) {
    mountKeys.sub = subKey;
    mounts.sub.innerHTML = hideSubInBuild ? '' : renderSubHudHtml({
      state,
      inMode,
      inTile,
      guide,
      guideCollapsed,
      tiredCount: tired.length
    });
    boundsChanged = true;
  }

  // 3b. 独立脱离文档流的 Toast 浮条
  const showToastNow = toastVisible && Boolean(state.lastToast) && (!mobile || (panelMode !== 'detail' && !openDrawer));
  const toastText = showToastNow ? state.lastToast : '';
  const toastKey = `${toastText}|${toastTone}|${toastShake}|${toastSeq}`;
  if (toastKey !== mountKeys.toast) {
    mountKeys.toast = toastKey;
    mounts.toast.innerHTML = renderToastHtml({ toastText, toastTone, toastShake });
  }

  // 3c. 桌面端左下角独立镜头操控条（建造模式或移动端自动隐藏）
  const showCamChip = !mobile && !placementActive;
  const camKey = `${showCamChip}|${inMode}`;
  if (camKey !== mountKeys.cam) {
    mountKeys.cam = camKey;
    mounts.cam.innerHTML = showCamChip ? renderDesktopCamChipHtml({ inMode }) : '';
  }

  // 4. 手机端单手大拇指镜头垫
  const selVillager = selectedVillagerId ? getVillagerById(selectedVillagerId) : null;
  if (selectedVillagerId && !selVillager) {
    selectedVillagerId = null;
    world3d?.setSelectedVillager?.(null);
  }
  const villagerCardOpen = Boolean(selVillager && !placementActive && !openDrawer && inMode !== 'interior');
  const thumbKey = `${mobile}|${panelMode}|${Boolean(openDrawer)}|${placementActive}|${touchMode}|${inMode}|${cropPickerOpen}|${villagerCardOpen}`;
  if (thumbKey !== mountKeys.thumb) {
    mountKeys.thumb = thumbKey;
    mounts.thumb.innerHTML = renderThumbPadHtml({
      panelMode,
      openDrawer,
      cropPickerOpen,
      inMode,
      touchMode,
      placementActive,
      villagerCardOpen
    });
  }

  // 5. 面板挂载层（建造确认栏 / 社员人物卡片 / 快捷条 / 详情卡 / 5大抽屉；严格保活 .sheet-body 滚动位置）
  const selTile = getTileById(state.selectedTileId);
  let curPanelKind = 'none';
  let panelKey = 'none';
  if (placementActive) {
    curPanelKind = `buildbar:${placementInfo.mode}:${placementInfo.typeId || ''}`;
    panelKey = [
      'buildbar',
      mobile,
      placementInfo.mode,
      placementInfo.typeId || '',
      placementInfo.moveTileId || '',
      placementInfo.gx,
      placementInfo.gz,
      placementInfo.rotStep,
      placementInfo.valid,
      placementInfo.reason || '',
      (placementInfo.terrainTags || []).join(','),
      placementInfo.auraLabel || ''
    ].join('|');
  } else if (openDrawer) {
    curPanelKind = `drawer:${openDrawer}`;
    if (openDrawer === 'build') {
      panelKey = `drawer|build|${mobile}|${buildCategory}|${grainFloor}|${wpFloor}|${state.tiles.length}|${state.roads.length}|${state.techs.join(',')}|${Boolean(state.terraceUnlocked)}|${state.tiles.map((t) => `${t.id}:${t.type}:${t.fog}`).join(',')}`;
    } else if (openDrawer === 'ledger') {
      if (ledgerTab === 'roster') {
        panelKey = buildRosterPanelKey(mobile, popSummary);
      } else {
        panelKey = `drawer|ledger|team|${mobile}|${ledgerTab}|${state.selectedTileId}|${selTile ? selTile.fog : ''}|${grainFloor}|${idleCount}|${tired.length}|${popSummary.count}|${popSummary.cap}|${popSummary.vacant}|${popSummary.hasDorm}|${popSummary.canRecruitNow}|${popSummary.recruitOnCooldown}|${popSummary.migrationReady}|${popSummary.migrationReason || ''}|${state.lastRecruitTerm ?? -1}|${state.villagers.map((v) => `${v.id}:${v.assignedTileId || ''}:${Math.round(v.stamina)}:${Math.floor(v.workpoints)}:${v.sickTerms}:${v.specialty ? `${v.specialty.id}.${v.specialty.stars}.${v.specialty.exp}` : ''}`).join(',')}`;
      }
    } else if (openDrawer === 'contest') {
      panelKey = `drawer|contest|${state.contest.active}|${state.contest.targetTileId}|${state.contest.remainingTerms}|${state.contest.cooldownTerms}|${state.redFlags}|${grainFloor}|${Math.floor(state.seasonWorkpoints)}|${state.hadSickThisSeason}|${state.tiles.map((t) => `${t.id}:${t.fog}:${getTileWorkers(state, t.id).length}`).join(',')}`;
    } else if (openDrawer === 'tech') {
      panelKey = `drawer|tech|${state.techs.join(',')}|${grainFloor}|${wpFloor}|${state.tiles.map((t) => `${t.id}:${t.kind}:${t.fog}`).join(',')}`;
    } else if (openDrawer === 'orders') {
      panelKey = getOrdersPanelKey(state, mobile);
    } else if (openDrawer === 'p1') {
      panelKey = getP1PanelKey(state, p1Tab, mobile);
    } else if (openDrawer === 'p2') {
      panelKey = getP2PanelKey(state, p2Tab, mobile);
    } else {
      panelKey = `drawer|chronicle|${state.year}|${grainFloor}|${state.redFlags}|${ms.map((m) => `${m.done}:${m.detail}`).join('|')}|${state.chronicle.length}|${state.chronicle[0]?.stamp || ''}|${state.chronicle[0]?.title || ''}`;
    }
  } else if (inMode !== 'interior' && selVillager) {
    curPanelKind = `villager:${selVillager.id}`;
    const dutyTile = selVillager.assignedTileId ? getTileById(selVillager.assignedTileId) : null;
    const selTileWorkers = selTile ? getTileWorkers(state, selTile.id).length : 0;
    panelKey = [
      'villager-card',
      mobile,
      selVillager.id,
      selVillager.name,
      selVillager.assignedTileId || '',
      dutyTile ? dutyTile.name : '',
      Math.round(selVillager.stamina ?? 100),
      Math.floor(selVillager.workpoints || 0),
      selVillager.sickTerms || 0,
      selVillager.specialty ? `${selVillager.specialty.id}.${selVillager.specialty.stars}.${selVillager.specialty.exp}` : '',
      selTile ? `${selTile.id}:${selTile.fog}:${selTile.maxWorkers || 0}:${selTileWorkers}` : ''
    ].join('|');
  } else if (inMode !== 'interior' && panelMode !== 'none' && selTile) {
    curPanelKind = panelMode;
    const workers = getTileWorkers(state, selTile.id);
    const curLv = (state.buildingLevels && state.buildingLevels[selTile.id]) || selTile.level || 1;
    panelKey = [
      mobile,
      panelMode,
      cropPickerOpen,
      selTile.id,
      selTile.fog,
      selTile.name,
      selTile.cropId || '',
      Math.round(selTile.cropProgress || 0),
      Math.round(selTile.fertility || 0),
      Math.round(selTile.moisture || 0),
      selTile.irrigated,
      JSON.stringify(selTile.synergies || {}),
      Math.round(selTile.projectProgress || 0),
      selTile.oxHealth || 0,
      Math.round(selTile.manureProgress || 0),
      Math.round(selTile.harvestProgress || 0),
      idleCount,
      state.manure,
      grainFloor,
      wpFloor,
      state.termIndex,
      state.techs.join(','),
      state.contest.active,
      state.contest.targetTileId || '',
      state.contest.cooldownTerms,
      state.autoPause,
      curLv,
      popSummary.count,
      popSummary.cap,
      popSummary.vacant,
      popSummary.canRecruitNow,
      popSummary.recruitOnCooldown,
      popSummary.migrationReady,
      popSummary.migrationReason || '',
      state.lastRecruitTerm ?? -1,
      workers.map((w) => `${w.id}:${Math.round(w.stamina)}:${w.specialty ? w.specialty.stars : 1}`).join(',')
    ].join('|');
  }

  if (panelKey !== mountKeys.panel) {
    const enterAnim = curPanelKind !== lastPanelKind && curPanelKind !== 'none';
    const prevScroller = mounts.panel.querySelector('.sheet-body, .hud-drawer, .inspector-card');
    const prevScrollTop = (!enterAnim && prevScroller) ? prevScroller.scrollTop : 0;
    const activeEl = document.activeElement;
    const keepSearchFocus = Boolean(activeEl && activeEl.id === 'roster-search-input');
    const prevSelStart = keepSearchFocus ? activeEl.selectionStart : null;
    const prevSelEnd = keepSearchFocus ? activeEl.selectionEnd : null;

    mountKeys.panel = panelKey;
    lastPanelKind = curPanelKind;

    let html = '';
    if (placementActive) {
      const catItem = placementInfo.typeId ? BUILDING_CATALOG[placementInfo.typeId] : null;
      html = renderBuildBarHtml({ placement: placementInfo, catalogItem: catItem, mobile });
    } else if (openDrawer === 'orders') {
      html = renderOrdersDrawerHtml({ state, enterAnim });
    } else if (openDrawer === 'p1') {
      html = renderP1DrawerHtml(state, { activeTab: p1Tab, mobile, enterAnim });
    } else if (openDrawer === 'p2') {
      html = renderP2DrawerHtml(state, { activeTab: p2Tab, mobile, enterAnim });
    } else if (openDrawer) {
      html = renderDrawerHtml({
        state,
        openDrawer,
        selectedTile: selTile,
        enterAnim,
        buildCategory,
        ledgerTab,
        rosterFilter,
        rosterSpecFilter,
        rosterSearch,
        popSummary,
        isBlueprintUnlocked,
        getPlacedCount,
        getTileWorkers,
        getIdleVillagers,
        getTiredVillagers,
        hasTech,
        getMilestones
      });
    } else if (inMode !== 'interior' && selVillager) {
      const dutyTile = selVillager.assignedTileId ? getTileById(selVillager.assignedTileId) : null;
      const selTileWorkers = selTile ? getTileWorkers(state, selTile.id).length : 0;
      html = renderVillagerCardHtml({
        state,
        villager: selVillager,
        assignedTile: dutyTile,
        selectedTile: selTile,
        selectedTileWorkersCount: selTileWorkers,
        mobile,
        enterAnim
      });
    } else if (inMode !== 'interior' && selTile) {
      const pos = getEntityWorldPos(selTile);
      const workers = getTileWorkers(state, selTile.id);
      const unlockedCrops = getUnlockedCrops(state.techs);
      const canEnter = Boolean(pos && pos.enterable && selTile.fog === 'unlocked');
      const nextUp = selTile.fog === 'unlocked' ? getNextBuildingUpgrade(state, selTile.id) : null;
      const curLv = (state.buildingLevels && state.buildingLevels[selTile.id]) || selTile.level || 1;
      const dormStats = selTile.kind === 'dorm' ? getDormStats(curLv) : null;
      if (panelMode === 'quick') {
        html = renderQuickBarHtml({
          state,
          tile: selTile,
          pos,
          workers,
          idleCount,
          unlockedCrops,
          winterNow: isWinterTerm(state.termIndex),
          cropPickerOpen,
          mobile,
          enterAnim,
          nextUp,
          curLv,
          popSummary,
          dormStats,
          computeCropYieldBreakdown
        });
      } else if (panelMode === 'detail') {
        html = renderInspectorHtml({
          state,
          tile: selTile,
          pos,
          workers,
          unlockedCrops,
          term,
          canEnter,
          nextUp,
          curLv,
          enterAnim,
          popSummary,
          dormStats,
          computeCropYieldBreakdown
        });
      }
    }

    mounts.panel.innerHTML = html;
    if (prevScrollTop > 0) {
      const nextScroller = mounts.panel.querySelector('.sheet-body, .hud-drawer, .inspector-card');
      if (nextScroller) nextScroller.scrollTop = prevScrollTop;
    }
    if (keepSearchFocus) {
      const nextInput = mounts.panel.querySelector('#roster-search-input');
      if (nextInput) {
        nextInput.focus();
        if (typeof prevSelStart === 'number' && typeof prevSelEnd === 'number') {
          try {
            nextInput.setSelectionRange(prevSelStart, prevSelEnd);
          } catch {
            // ignore unsupported selection APIs
          }
        }
      }
    }
    boundsChanged = true;
  }

  // 6. 底部 5-Tab 图标工作台（营造 / 账本 / 竞赛 / 农技 / 村志）
  const ledgerAlert = tired.length > 0 || sickCount > 0;
  const techReady = hasAffordableTech();
  const contestActive = Boolean(state.contest.active);
  const dockKey = `${mobile}|${openDrawer || ''}|${placementActive}|${state.techs.length}|${msDone}|${popSummary.count}|${popSummary.cap}|${ledgerAlert}|${contestActive}|${techReady}`;
  if (dockKey !== mountKeys.dock) {
    mountKeys.dock = dockKey;
    mounts.dock.innerHTML = renderDockHtml({
      openDrawer,
      mobile,
      techCount: state.techs.length,
      techTotal: STAGE1_TECHS.length,
      msDone,
      villagerCount: popSummary.count,
      popSummary,
      ledgerAlert,
      contestActive,
      techReady,
      buildActive: placementActive
    });
    boundsChanged = true;
  }

  // 7. 复古红头文件弹框层
  const modalKey = state.activeModal ? JSON.stringify(state.activeModal) : 'none';
  if (modalKey !== mountKeys.modal) {
    mountKeys.modal = modalKey;
    mounts.modal.innerHTML = renderModalHtml({ state });
  }

  renderVillagerHoverTag();
  syncWorldLabelVisibility();

  if (boundsChanged) scheduleMeasureBounds();
}

document.addEventListener('change', (e) => {
  const p1Sel = e.target.closest && e.target.closest('[data-p1-action]');
  if (!p1Sel || p1Sel.tagName !== 'SELECT') return;
  const res = handleP1Action(
    state,
    p1Sel.dataset.p1Action,
    { ...p1Sel.dataset, villager: p1Sel.value },
    { setTab: (t) => { p1Tab = t; } }
  );
  if (res && res.handled) {
    handleSimAction(res, { onOk: () => sfx.tap() });
    saveState();
    renderHud();
  }
});

document.addEventListener('click', (e) => {
  if (suppressNextLabelClick && e.target.closest('#world-labels')) {
    suppressNextLabelClick = false;
    return;
  }

  // P1 工坊/自动化/村容 交互委托
  const p1El = e.target.closest('[data-p1-action]');
  if (p1El && p1El.tagName !== 'SELECT' && !p1El.disabled) {
    haptic(10);
    const res = handleP1Action(
      state,
      p1El.dataset.p1Action,
      { ...p1El.dataset },
      { setTab: (t) => { p1Tab = t; } }
    );
    if (res && res.handled) {
      if (p1El.dataset.p1Action === 'switch-tab') {
        sfx.tap();
      } else {
        handleSimAction(res, {
          onOk: () => {
            if (p1El.dataset.p1Action === 'unlock-role') sfx.upgrade();
            else sfx.tap();
          }
        });
      }
      saveState();
      renderHud();
      return;
    }
  }

  // P2 节气农谚/社员故事/时代传承 交互委托
  const p2El = e.target.closest('[data-p2-action]');
  if (p2El && p2El.dataset.p2Action !== 'open-drawer' && !p2El.disabled) {
    haptic(10);
    const p2Act = p2El.dataset.p2Action;
    if (p2Act === 'switch-tab') {
      sfx.tap();
      p2Tab = p2El.dataset.p2Tab || 'almanac';
    } else if (p2Act === 'close-drawer') {
      sfx.tap();
      openDrawer = null;
    } else if (p2Act === 'claim-festival') {
      const res = claimFestivalReward(state);
      handleSimAction(res, {
        onOk: () => {
          sfx.upgrade();
          triggerSealStamp({ label: '节气嘉奖', sub: '风物志已入账', tone: 'gold' });
        }
      });
    } else if (p2Act === 'claim-season') {
      const res = claimSeasonCollectionBonus(state, p2El.dataset.p2Season);
      handleSimAction(res, {
        onOk: () => {
          sfx.upgrade();
          triggerSealStamp({ label: '农谚集齐', sub: `${p2El.dataset.p2Season || ''}季满册`, tone: 'gold' });
        }
      });
    } else if (p2Act === 'story-choice') {
      const res = resolveVillagerStory(state, p2El.dataset.p2Story, p2El.dataset.p2Choice);
      handleSimAction(res, { onOk: () => sfx.tap() });
    } else if (p2Act === 'buy-perk') {
      const res = purchaseLegacyPerk(state, p2El.dataset.p2Perk);
      if (handleSimAction(res, {
        onOk: () => {
          sfx.upgrade();
          if (state.legacy) saveLegacyToStorage(state.legacy);
        }
      })) {
        markDirty();
      }
    } else if (p2Act === 'ascend-era') {
      const built = buildNextEraState(state, createInitialState);
      if (built && built.ok && built.nextState) {
        exitBuildFlow();
        state = built.nextState;
        ensureOfflineState(state);
        if (state.legacy) saveLegacyToStorage(state.legacy);
        lastFeedbackId = getMaxFeedbackId(state);
        lastTermStamp = `${state.year}|${state.termIndex}`;
        lastRedFlagCount = state.redFlags || 0;
        openDrawer = 'p2';
        p2Tab = 'legacy';
        p1Tab = 'processing';
        buildCategory = 'all';
        ledgerTab = 'team';
        rosterFilter = 'all';
        rosterSpecFilter = 'all';
        rosterSearch = '';
        panelMode = 'none';
        cropPickerOpen = false;
        selectedVillagerId = null;
        hoveredVillager = null;
        guideCollapsed = resolveInitialGuideCollapsed(state, {
          mobile: isMobileViewport(),
          storedPref: readGuideCollapsedPref()
        });
        resetResourceSnapshot();
        sfx.upgrade();
        triggerSealStamp({
          label: `第 ${state.legacy.generation} 世开启`,
          sub: `获村志点 +${built.earnedPoints || 0}`,
          tone: 'gold'
        });
        showToast(built.msg || `已载入村志，开启第 ${state.legacy.generation} 世新征程！`);
        if (world3d) {
          world3d.exitInterior();
          world3d.setSelectedTile?.(null);
          world3d.setSelectedVillager?.(null);
          world3d.resetCamera();
        }
        markDirty();
      } else {
        handleSimAction(built || { ok: false, msg: '暂未达到时代传承条件' });
      }
    }
    saveState();
    renderHud();
    return;
  }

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
      showToast(touchMode === 'orbit' ? '单指模式：绕屏幕中心 360° 旋转（双指随时缩放）' : '单指模式：拖动平移大地图（双指随时旋转/缩放）');
      renderHud();
      return;
    case 'select-tile':
      haptic(8);
      sfx.tap();
      exitBuildFlow();
      selectTileInWorld(el.dataset.tile, { onlyIfOccluded: true, zoom: false });
      break;
    case 'focus-tile': {
      haptic(8);
      sfx.tap();
      exitBuildFlow();
      const targetId = el.dataset.tile;
      if (targetId && getTileById(targetId)) {
        selectTileInWorld(targetId, { onlyIfOccluded: false, zoom: true });
      } else {
        // 如果引导目标是待新建建筑（如开垦新熟田/建造畜圈/建造农技站），直接打开「营造图鉴」！
        clearVillagerSelection();
        openDrawer = 'build';
        panelMode = 'none';
        cropPickerOpen = false;
      }
      break;
    }
    case 'open-detail':
      haptic(8);
      sfx.tap();
      clearVillagerSelection();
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
      clearVillagerSelection();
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
    case 'start-build': {
      if (!startBuildPlacement(el.dataset.type)) return;
      renderHud();
      return;
    }
    case 'open-build-dorm': {
      if (!startBuildPlacement('dorm')) return;
      renderHud();
      return;
    }
    case 'start-move': {
      const tileId = el.dataset.tile;
      const tile = getTileById(tileId);
      if (!tile || tile.movable === false) {
        showToast('该天然地标不可搬迁', { tone: 'error', shake: true });
        sfx.error();
        renderHud();
        return;
      }
      haptic(10);
      sfx.tap();
      clearVillagerSelection();
      openDrawer = null;
      panelMode = 'none';
      cropPickerOpen = false;
      if (world3d) {
        world3d.enterMoveMode(tileId, state);
      }
      renderHud();
      return;
    }
    case 'start-road-erase':
      haptic(10);
      sfx.tap();
      clearVillagerSelection();
      openDrawer = null;
      panelMode = 'none';
      cropPickerOpen = false;
      if (world3d) {
        world3d.enterRoadEraseMode(state);
      }
      renderHud();
      return;
    case 'build-rotate':
      haptic(6);
      sfx.tap();
      if (world3d) world3d.rotatePreview();
      return;
    case 'build-confirm':
      if (world3d) {
        const info = world3d.confirmPreview();
        handleConfirmPlacement(info);
      }
      return;
    case 'build-cancel':
      sfx.tap();
      exitBuildFlow();
      renderHud();
      return;
    case 'demolish-tile': {
      haptic(16);
      const res = demolishBuilding(state, el.dataset.tile);
      if (handleSimAction(res, { onOk: () => sfx.unassign() })) {
        clearSelectionInWorld();
        markDirty();
      }
      break;
    }
    case 'enter-interior':
      haptic(14);
      sfx.tap();
      exitBuildFlow();
      clearVillagerSelection();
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
      if (act) handleInteriorAction(act);
      return;
    }
    case 'upgrade-building': {
      haptic(18);
      const res = upgradeBuilding(state, el.dataset.tile);
      if (handleSimAction(res, {
        onOk: (_r, d) => { if (!d.playedUpgrade) sfx.upgrade(); },
        burstTileId: el.dataset.tile,
        burstKind: 'upgrade'
      })) {
        markDirty();
      }
      break;
    }
    case 'recruit-villager': {
      haptic(14);
      const targetTileId = el.dataset.tile || null;
      const res = recruitVillager(state, targetTileId);
      if (handleSimAction(res, {
        onOk: () => sfx.assign(2),
        burstTileId: res?.tileId || targetTileId,
        burstKind: 'upgrade',
        popupTileId: res?.tileId || targetTileId,
        popupText: '+1 新社员',
        popupTone: 'gold'
      })) {
        markDirty();
      }
      break;
    }
    case 'open-drawer': {
      haptic(8);
      sfx.tap();
      exitBuildFlow();
      clearVillagerSelection();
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
      exitBuildFlow();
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
        clearVillagerSelection();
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
    case 'quick-assign': {
      haptic(10);
      const res = quickAssignToTile(state, el.dataset.tile);
      if (handleSimAction(res, {
        onOk: () => sfx.assign(1),
        burstTileId: el.dataset.tile,
        burstKind: 'work',
        popupTileId: el.dataset.tile,
        popupText: '+1 社员',
        popupTone: 'gold'
      })) {
        markDirty();
      }
      break;
    }
    case 'quick-unassign': {
      haptic(8);
      const res = quickUnassignFromTile(state, el.dataset.tile);
      if (handleSimAction(res, { onOk: () => sfx.unassign() })) {
        markDirty();
      }
      break;
    }
    case 'fill-tile': {
      haptic(14);
      const res = fillTileWorkers(state, el.dataset.tile);
      if (handleSimAction(res, {
        onOk: (r) => sfx.assign(r?.assigned || 2),
        burstTileId: el.dataset.tile,
        burstKind: 'work',
        popupTileId: el.dataset.tile,
        popupText: `+${res?.assigned || 1} 满员`,
        popupTone: 'gold'
      })) {
        markDirty();
      }
      break;
    }
    case 'auto-assign': {
      haptic(14);
      const res = autoAssignIdleVillagers(state);
      if (handleSimAction(res, { onOk: (r) => sfx.assign(Math.min(4, r?.assigned || 2)) })) {
        markDirty();
      }
      break;
    }
    case 'rest-tired': {
      haptic(10);
      const res = restTiredVillagers(state);
      if (handleSimAction(res, { onOk: () => sfx.unassign() })) {
        markDirty();
      }
      break;
    }
    case 'assign': {
      haptic(8);
      const res = assignVillager(state, el.dataset.villager, el.dataset.tile);
      if (handleSimAction(res, {
        onOk: () => sfx.assign(1),
        burstTileId: el.dataset.tile,
        burstKind: 'work'
      })) {
        markDirty();
      }
      break;
    }
    case 'unassign': {
      const res = unassignVillager(state, el.dataset.villager);
      if (handleSimAction(res, { onOk: () => sfx.unassign() })) {
        markDirty();
      }
      break;
    }
    case 'plant': {
      haptic(10);
      const res = plantCrop(state, el.dataset.tile, el.dataset.crop);
      if (handleSimAction(res, {
        onOk: () => sfx.plant(),
        burstTileId: el.dataset.tile,
        burstKind: 'work'
      })) {
        cropPickerOpen = false;
        markDirty();
      }
      break;
    }
    case 'manure': {
      haptic(10);
      const res = applyManure(state, el.dataset.tile);
      if (handleSimAction(res, {
        onOk: () => sfx.manure(),
        burstTileId: el.dataset.tile,
        burstKind: 'manure',
        popupTileId: el.dataset.tile,
        popupText: '+18 地力',
        popupTone: 'fert'
      })) {
        markDirty();
      }
      break;
    }
    case 'water': {
      haptic(10);
      const res = emergencyWater(state, el.dataset.tile);
      if (handleSimAction(res, {
        onOk: () => sfx.water(),
        burstTileId: el.dataset.tile,
        burstKind: 'water',
        popupTileId: el.dataset.tile,
        popupText: '+24 墒情',
        popupTone: 'water'
      })) {
        markDirty();
      }
      break;
    }
    case 'contest': {
      haptic(16);
      const res = startLaborContest(state, el.dataset.tile);
      if (handleSimAction(res, {
        onOk: (_r, d) => { if (!d.playedUpgrade) sfx.upgrade(); },
        burstTileId: el.dataset.tile,
        burstKind: 'work'
      })) {
        markDirty();
      }
      break;
    }
    case 'tech': {
      haptic(16);
      const techObj = STAGE1_TECHS.find((t) => t.id === el.dataset.tech);
      const res = researchTech(state, el.dataset.tech);
      if (handleSimAction(res, {
        onOk: (_r, d) => {
          if (!d.playedUpgrade) sfx.upgrade();
          triggerSealStamp({ label: '农技已推广', sub: techObj ? techObj.name : '', tone: 'red' });
        }
      })) {
        markDirty();
      }
      break;
    }
    case 'resolve': {
      haptic(10);
      const res = resolveEventChoice(state, el.dataset.choice);
      if (handleSimAction(res, { onOk: () => sfx.tap() })) {
        markDirty();
      }
      break;
    }
    case 'order-deliver': {
      haptic(16);
      const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      const fx = rect ? rect.left + rect.width * 0.5 : window.innerWidth * 0.5;
      const fy = rect ? rect.top + rect.height * 0.5 : window.innerHeight * 0.5;
      const res = deliverOrder(state, el.dataset.order);
      if (handleSimAction(res, {
        onOk: (r) => {
          sfx.upgrade();
          const rw = (r && r.reward) || {};
          if (rw.workpoints) {
            launchFlyingTokens({
              fromX: fx,
              fromY: fy,
              targetSelector: '#res-val-workpoints',
              count: 5,
              kind: 'workpoints',
              onArrive: () => triggerResBump('workpoints', 'bump-up')
            });
          }
          if (rw.grain) {
            launchFlyingTokens({
              fromX: fx,
              fromY: fy,
              targetSelector: '#res-val-grain',
              count: 5,
              kind: 'grain',
              onArrive: () => triggerResBump('grain', 'bump-up')
            });
          }
          if (rw.manure) {
            launchFlyingTokens({
              fromX: fx,
              fromY: fy,
              targetSelector: '#res-val-manure',
              count: 3,
              kind: 'manure',
              onArrive: () => triggerResBump('manure', 'bump-up')
            });
          }
          if (r && r.tierChange && r.tierChange.up) {
            triggerSealStamp({ label: r.tierChange.tier.name, sub: '公社表彰 · 声望晋级', tone: 'gold' });
          } else {
            triggerSealStamp({ label: '任务已交付', sub: r?.order?.title || '', tone: 'red' });
          }
        }
      })) {
        markDirty();
      }
      break;
    }
    case 'order-reroll': {
      haptic(10);
      const res = abandonOrder(state, el.dataset.order);
      if (handleSimAction(res, { onOk: () => sfx.tap() })) {
        markDirty();
      }
      break;
    }
    case 'toggle-autopause':
      sfx.tap();
      state.autoPause = !state.autoPause;
      break;
    case 'reset':
      sfx.tap();
      exitBuildFlow();
      state = createInitialState();
      ensureLegacyState(state, loadLegacyFromStorage());
      ensureOfflineState(state);
      lastFeedbackId = getMaxFeedbackId(state);
      lastTermStamp = `${state.year}|${state.termIndex}`;
      lastRedFlagCount = state.redFlags || 0;
      openDrawer = null;
      buildCategory = 'all';
      ledgerTab = 'team';
      p1Tab = 'processing';
      p2Tab = 'almanac';
      rosterFilter = 'all';
      rosterSpecFilter = 'all';
      rosterSearch = '';
      panelMode = 'none';
      cropPickerOpen = false;
      selectedVillagerId = null;
      hoveredVillager = null;
      guideCollapsed = resolveInitialGuideCollapsed(state, {
        mobile: isMobileViewport(),
        storedPref: readGuideCollapsedPref()
      });
      resetResourceSnapshot();
      showToast(state.lastToast || '已重新开局（1965年 · 惊蛰）');
      if (world3d) {
        world3d.exitInterior();
        world3d.setSelectedTile?.(null);
        world3d.setSelectedVillager?.(null);
        world3d.resetCamera();
      }
      markDirty();
      break;
    default:
      return;
  }

  saveState();
  renderHud();
});

window.addEventListener('resize', () => {
  scheduleMeasureBounds();
  renderHud();
});

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.code === 'Space') {
    e.preventDefault();
    sfx.tap();
    state.speed = state.speed === 0 ? 1 : 0;
    renderHud();
  } else if (e.key === '1') {
    sfx.tap();
    state.speed = 1;
    renderHud();
  } else if (e.key === '2') {
    sfx.tap();
    state.speed = 2;
    renderHud();
  } else if (e.key === '3' || e.key === '4') {
    sfx.tap();
    state.speed = 4;
    renderHud();
  } else if (e.code === 'KeyR') {
    sfx.tap();
    if (placementInfo && world3d) {
      world3d.rotatePreview();
    } else if (world3d) {
      world3d.resetCamera();
    }
  } else if (e.code === 'Enter' && placementInfo && world3d) {
    e.preventDefault();
    handleConfirmPlacement(world3d.confirmPreview());
  } else if (e.code === 'Equal' || e.code === 'NumpadAdd') {
    if (world3d) world3d.zoomBy(-5);
  } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
    if (world3d) world3d.zoomBy(5);
  } else if (e.code === 'Escape') {
    if (placementInfo) {
      sfx.tap();
      exitBuildFlow();
      renderHud();
    } else if (world3d && world3d.mode === 'interior') {
      sfx.tap();
      const prevTile = world3d.interiorTileId;
      world3d.exitInterior();
      if (prevTile && getTileById(prevTile)) selectTileInWorld(prevTile, { onlyIfOccluded: true, zoom: false });
      else clearSelectionInWorld();
      renderHud();
    } else if (panelMode !== 'none' || openDrawer || selectedVillagerId) {
      sfx.tap();
      clearSelectionInWorld();
      renderHud();
    }
  }
});

initHudMounts();
bindWorldLabelDragPassthrough();
initThreeWorld();
if (state.lastToast) showToast(state.lastToast);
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
        showToast(res.msg, { tone: 'error', shake: true });
        return res;
      }
      haptic(10);
      if (mode === 'supervise') sfx.upgrade();
      else sfx.tap();
      showToast(res.msg);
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
  lastFeedbackId = getMaxFeedbackId(state);
  lastTermStamp = `${state.year}|${state.termIndex}`;
  lastRedFlagCount = state.redFlags || 0;
  resetResourceSnapshot();
  markDirty();
  showToast(state.lastToast);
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
  syncToastFromState();
  drainFeedback();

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
