import { getSolarTerm, isWinterTerm } from '../../data/solarTerms.js';
import { CROPS, getUnlockedCrops } from '../../data/crops.js';
import { STAGE1_TECHS } from '../../data/tech.js';
import { BUILDING_CATALOG } from '../../data/buildingCatalog.js';
import { isBlueprintUnlocked, getPlacedCount } from '../../engine/gridSystem.js';
import {
  getTileWorkers,
  getIdleVillagers,
  getMilestones,
  getGuideStep,
  hasTech,
  hasUnlockedKind,
  getNextBuildingUpgrade,
  computeCropYieldBreakdown,
  getGrainForecast,
  getTiredVillagers,
  getPopulationSummary,
  getDormStats
} from '../../engine/simulation.js';
import { getBatchFarmSummary } from '../../engine/batchFarmOps.js';
import { getEntityWorldPos } from '../../world3d/TerrainAndFoliage.js';
import { sfx } from '../sound.js';
import { seasonKey } from '../icons.js';
import {
  renderTopHudHtml,
  renderSubHudHtml,
  renderToastHtml,
  renderDesktopCamChipHtml,
  renderThumbPadHtml,
  renderBuildBarHtml,
  renderQuickBarHtml,
  renderVillagerCardHtml
} from '../hudViews.js';
import {
  renderDockHtml,
  renderInspectorHtml,
  renderDrawerHtml,
  renderRosterGalleryItemsHtml,
  renderModalHtml
} from '../sheetViews.js';
import { attachSheetSwipeDismiss } from '../fxJuice.js';
import { getOrdersHudKey, getOrdersPanelKey, renderOrdersDrawerHtml } from '../ordersView.js';
import { getP1HudKey, getP1PanelKey, renderP1DrawerHtml } from '../p1Views.js';
import { getP2HudKey, getP2PanelKey, renderP2DrawerHtml } from '../p2Views.js';
import { haptic } from './feedbackController.js';

export function getShortStatus(state, tile) {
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

export function isActionableIndoorKind(kind) {
  return kind === 'indoor_feed_ox' || kind === 'indoor_manure' || kind === 'indoor_bonus';
}

export function buildRosterPanelKey(state, { mobile, ledgerTab, rosterFilter, rosterSpecFilter, rosterSearch, popSummary }) {
  const teamSig = (state.villagers || [])
    .map((v) => `${v.rosterId || v.name}:${v.specialty ? `${v.specialty.id}.${v.specialty.stars}.${v.specialty.exp}` : ''}`)
    .join(',');
  return `drawer|ledger|roster|${mobile}|${ledgerTab}|${rosterFilter}|${rosterSpecFilter}|${rosterSearch}|${popSummary.count}|${popSummary.cap}|${popSummary.vacant}|${teamSig}`;
}

export function hasAffordableTech(state) {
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

export function createHudUpdater(ctx) {
  let lastPanelKind = 'none';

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
    const mounts = {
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
    ctx.setMounts(mounts);

    attachSheetSwipeDismiss(mounts.panel, () => {
      sfx.tap();
      haptic(6);
      ctx.setOpenDrawer(null);
      ctx.clearSelectionInWorld();
      ctx.renderHud();
    });

    // 委托监听百人名录搜索框：就地刷新网格与计数，绝不丢失键盘焦点与中文输入法态
    mounts.panel.addEventListener('input', (e) => {
      const target = e.target;
      if (!target || target.id !== 'roster-search-input') return;
      const rosterSearch = target.value || '';
      ctx.setRosterSearch(rosterSearch);
      const gridEl = mounts.panel.querySelector('#roster-grid');
      const countEl = mounts.panel.querySelector('#roster-match-count');
      if (gridEl) {
        const state = ctx.getState();
        const rosterFilter = ctx.getRosterFilter();
        const rosterSpecFilter = ctx.getRosterSpecFilter();
        const res = renderRosterGalleryItemsHtml(state, { rosterFilter, rosterSpecFilter, rosterSearch });
        gridEl.innerHTML = res.html;
        if (countEl) countEl.textContent = `共 ${res.matchCount}/${res.totalCount}`;
        const popSummary = getPopulationSummary(state);
        ctx.getMountKeys().panel = buildRosterPanelKey(state, {
          mobile: ctx.isMobileViewport(),
          ledgerTab: ctx.getLedgerTab(),
          rosterFilter,
          rosterSpecFilter,
          rosterSearch,
          popSummary
        });
      } else {
        ctx.renderHud();
      }
    });
  }

  function renderHudCore() {
    const mounts = ctx.getMounts();
    if (!mounts) return false;
    const mountKeys = ctx.getMountKeys();
    const state = ctx.getState();
    const world3d = ctx.getWorld3d();
    const placementInfo = ctx.getPlacementInfo();
    const openDrawer = ctx.getOpenDrawer();
    const buildCategory = ctx.getBuildCategory();
    const ledgerTab = ctx.getLedgerTab();
    const p1Tab = ctx.getP1Tab();
    const p2Tab = ctx.getP2Tab();
    const rosterFilter = ctx.getRosterFilter();
    const rosterSpecFilter = ctx.getRosterSpecFilter();
    const rosterSearch = ctx.getRosterSearch();
    const panelMode = ctx.getPanelMode();
    const cropPickerOpen = ctx.getCropPickerOpen();
    const guideCollapsed = ctx.getGuideCollapsed();
    const touchMode = ctx.getTouchMode();

    ctx.feedback.trackResourceChanges();
    const resBump = ctx.feedback.getResBump();
    const { toastVisible, toastTone, toastShake, toastSeq } = ctx.feedback.getToastState();

    const term = getSolarTerm(state.termIndex);
    const sKey = seasonKey(term.season);
    if (mounts.root.dataset.season !== sKey) {
      mounts.root.dataset.season = sKey;
    }

    const inMode = world3d ? world3d.mode : 'outdoor';
    const inTileId = world3d ? world3d.interiorTileId : '';
    const mobile = ctx.isMobileViewport();
    const idleCount = getIdleVillagers(state).length;
    const tired = getTiredVillagers(state);
    const sickCount = state.villagers.filter((v) => v.sickTerms > 0).length;
    const ms = getMilestones(state);
    const msDone = ms.filter((m) => m.done).length;
    const gd = state.grain < state.grainWarningLine;
    const wc = state.droughtActive ? 'drought' : state.weather === '喜雨' ? 'rain' : '';
    const guide = getGuideStep(state);
    const inTile = inTileId ? ctx.getTileById(inTileId) : null;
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
    const qualityMode = typeof ctx.getQualityMode === 'function' ? ctx.getQualityMode() : 'hd';
    const topKey = `${mobile}|${sKey}|${inMode}|${inTileId}|${state.year}|${state.termIndex}|${state.dayInTerm}|${state.weather}|${wc}|${state.speed}|${muted}|${qualityMode}|${grainFloor}|${fc.runwayTerms}|${gd}|${popSummary.count}|${popSummary.cap}|${popSummary.vacant}|${popSummary.burnPerTerm}|${wpFloor}|${idleCount}|${state.manure}|${moraleRound}|${state.redFlags}|${msDone}|${resBump.grain}|${resBump.pop}|${resBump.workpoints}|${resBump.manure}|${resBump.redFlags}|${getOrdersHudKey(state)}|${getP1HudKey(state)}|${getP2HudKey(state)}|${highlightBtnId || ''}`;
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
        qualityMode,
        grainDanger: gd,
        weatherClass: wc,
        resBump,
        highlightBtnId
      });
      boundsChanged = true;
    }

    // 3. 次级悬浮条（建造/搬迁时自动收敛隐藏，让出全部顶部视野）
    const hideSubInBuild = placementActive;
    const batchSum = inMode ? null : getBatchFarmSummary(state);
    const batchKey = batchSum ? `${batchSum.dryCount}|${batchSum.waterableDryCount}|${batchSum.fertilizableCount}|${batchSum.fallowCount}|${batchSum.recommendedCropId || ''}` : '';
    const subKey = `${mobile}|${hideSubInBuild}|${guideCollapsed}|${inMode}|${inTileId}|${state.buildingLevels?.[inTileId] || 1}|${guide.step}|${guide.contextKind || ''}|${guide.actionDrawer || ''}|${guide.actionTab || ''}|${guide.title || ''}|${guide.focusTileId || ''}|${tired.length}|${batchKey}`;
    if (subKey !== mountKeys.sub) {
      mountKeys.sub = subKey;
      mounts.sub.innerHTML = hideSubInBuild ? '' : renderSubHudHtml({
        state,
        inMode,
        inTile,
        mobile,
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
    let selectedVillagerId = ctx.getSelectedVillagerId();
    const selVillager = selectedVillagerId ? ctx.getVillagerById(selectedVillagerId) : null;
    if (selectedVillagerId && !selVillager) {
      selectedVillagerId = null;
      ctx.setSelectedVillagerId(null);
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
    const selTile = ctx.getTileById(state.selectedTileId);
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
          panelKey = buildRosterPanelKey(state, { mobile, ledgerTab, rosterFilter, rosterSpecFilter, rosterSearch, popSummary });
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
      const dutyTile = selVillager.assignedTileId ? ctx.getTileById(selVillager.assignedTileId) : null;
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
        workers.map((w) => `${w.id}:${Math.round(w.stamina)}:${w.specialty ? w.specialty.stars : 1}`).join(','),
        state.contracts?.plots?.[selTile.id]
          ? `${state.contracts.plots[selTile.id].villagerId}:${state.contracts.plots[selTile.id].deliveredGrain}:${state.contracts.plots[selTile.id].quotaGrain}`
          : ''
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
        const dutyTile = selVillager.assignedTileId ? ctx.getTileById(selVillager.assignedTileId) : null;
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
    const techReady = hasAffordableTech(state);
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

    return boundsChanged;
  }

  return {
    initHudMounts,
    renderHudCore
  };
}
