import { createInitialState } from '../../data/initialState.js';
import { STAGE1_TECHS } from '../../data/tech.js';
import {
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
  upgradeBuilding,
  resolveEventChoice,
  restTiredVillagers,
  demolishBuilding,
  recruitVillager
} from '../../engine/simulation.js';
import { ensureOfflineState } from '../../engine/offline.js';
import { deliverOrder, abandonOrder } from '../../engine/orders.js';
import {
  ensureLegacyState,
  loadLegacyFromStorage,
  saveLegacyToStorage,
  purchaseLegacyPerk,
  buildNextEraState
} from '../../engine/legacy.js';
import {
  claimSeasonCollectionBonus,
  claimFestivalReward
} from '../../engine/solarFestivals.js';
import { resolveVillagerStory } from '../../engine/villagerStories.js';
import { ensureMarketState } from '../../engine/market.js';
import {
  ensureContractState,
  assignContractPlot,
  unassignContractPlot
} from '../../engine/contractPlots.js';
import {
  batchWaterDryFields,
  batchManureFields,
  batchSowFallowFields
} from '../../engine/batchFarmOps.js';
import {
  computeAnnualReport,
  formatShareableReportText
} from '../../engine/annualReport.js';
import { sfx } from '../sound.js';
import { resolveInitialGuideCollapsed, renderBatchFarmBarHtml } from '../hudViews.js';
import { launchFlyingTokens, triggerSealStamp } from '../fxJuice.js';
import { handleP1Action } from '../p1Views.js';
import { handleMarketAction } from '../marketView.js';
import { haptic } from './feedbackController.js';

export function createDrawerController(ctx) {
  function handleP1SelectChange(e) {
    const p1Sel = e.target.closest && e.target.closest('[data-p1-action]');
    if (!p1Sel || p1Sel.tagName !== 'SELECT') return false;
    const res = handleP1Action(
      ctx.getState(),
      p1Sel.dataset.p1Action,
      { ...p1Sel.dataset, villager: p1Sel.value },
      { setTab: (t) => ctx.setP1Tab(t) }
    );
    if (res && res.handled) {
      ctx.feedback.handleSimAction(res, { onOk: () => sfx.tap() });
      ctx.saveState();
      ctx.renderHud();
    }
    return true;
  }

  function handleP1Click(e) {
    const p1El = e.target.closest('[data-p1-action]');
    if (!p1El || p1El.tagName === 'SELECT' || p1El.disabled) return false;
    haptic(10);
    const res = handleP1Action(
      ctx.getState(),
      p1El.dataset.p1Action,
      { ...p1El.dataset },
      { setTab: (t) => ctx.setP1Tab(t) }
    );
    if (res && res.handled) {
      if (p1El.dataset.p1Action === 'switch-tab') {
        sfx.tap();
      } else {
        ctx.feedback.handleSimAction(res, {
          onOk: () => {
            if (p1El.dataset.p1Action === 'unlock-role') sfx.upgrade();
            else sfx.tap();
          }
        });
      }
      ctx.saveState();
      ctx.renderHud();
      return true;
    }
    return false;
  }

  function handleMarketClick(e) {
    const marketEl = e.target.closest && e.target.closest('[data-market-action]');
    if (!marketEl || marketEl.disabled) return false;
    haptic(10);
    const action = marketEl.dataset.marketAction;
    const itemId = marketEl.dataset.marketItem;
    const supplyId = marketEl.dataset.marketSupply;
    const qty = marketEl.dataset.marketQty != null && marketEl.dataset.marketQty !== ''
      ? Number(marketEl.dataset.marketQty)
      : undefined;
    const res = handleMarketAction(ctx.getState(), { action, itemId, qty, supplyId });
    ctx.feedback.handleSimAction(res, {
      onOk: () => {
        sfx.playMarketDeal();
      }
    });
    ctx.saveState();
    ctx.renderHud();
    return true;
  }

  function handleP2Click(e) {
    const p2El = e.target.closest('[data-p2-action]');
    if (!p2El || p2El.dataset.p2Action === 'open-drawer' || p2El.disabled) return false;
    haptic(10);
    const state = ctx.getState();
    const p2Act = p2El.dataset.p2Action;
    if (p2Act === 'switch-tab') {
      sfx.tap();
      ctx.setP2Tab(p2El.dataset.p2Tab || 'almanac');
    } else if (p2Act === 'close-drawer') {
      sfx.tap();
      ctx.setOpenDrawer(null);
    } else if (p2Act === 'claim-festival') {
      const res = claimFestivalReward(state);
      ctx.feedback.handleSimAction(res, {
        onOk: () => {
          sfx.playFestivalChime();
          triggerSealStamp({ label: '节气嘉奖', sub: '风物志已入账', tone: 'gold' });
        }
      });
    } else if (p2Act === 'claim-season') {
      const res = claimSeasonCollectionBonus(state, p2El.dataset.p2Season);
      ctx.feedback.handleSimAction(res, {
        onOk: () => {
          sfx.playFestivalChime();
          triggerSealStamp({ label: '农谚集齐', sub: `${p2El.dataset.p2Season || ''}季满册`, tone: 'gold' });
        }
      });
    } else if (p2Act === 'story-choice') {
      const res = resolveVillagerStory(state, p2El.dataset.p2Story, p2El.dataset.p2Choice);
      ctx.feedback.handleSimAction(res, { onOk: () => sfx.tap() });
    } else if (p2Act === 'buy-perk') {
      const res = purchaseLegacyPerk(state, p2El.dataset.p2Perk);
      if (ctx.feedback.handleSimAction(res, {
        onOk: () => {
          sfx.upgrade();
          if (state.legacy) saveLegacyToStorage(state.legacy);
        }
      })) {
        ctx.markDirty();
      }
    } else if (p2Act === 'ascend-era') {
      const built = buildNextEraState(state, createInitialState);
      if (built && built.ok && built.nextState) {
        ctx.placement.exitBuildFlow();
        const nextState = built.nextState;
        ctx.setState(nextState);
        ensureMarketState(nextState);
        ensureContractState(nextState);
        ensureOfflineState(nextState);
        if (nextState.legacy) saveLegacyToStorage(nextState.legacy);
        ctx.feedback.syncFeedbackCursor();
        ctx.setLastTermStamp(`${nextState.year}|${nextState.termIndex}`);
        ctx.setLastRedFlagCount(nextState.redFlags || 0);
        ctx.setOpenDrawer('p2');
        ctx.setP2Tab('legacy');
        ctx.setP1Tab('processing');
        ctx.setBuildCategory('all');
        ctx.setLedgerTab('team');
        ctx.setRosterFilter('all');
        ctx.setRosterSpecFilter('all');
        ctx.setRosterSearch('');
        ctx.setPanelMode('none');
        ctx.setCropPickerOpen(false);
        ctx.setSelectedVillagerId(null);
        ctx.setHoveredVillager(null);
        ctx.setGuideCollapsed(resolveInitialGuideCollapsed(nextState, {
          mobile: ctx.isMobileViewport(),
          storedPref: ctx.readGuideCollapsedPref()
        }));
        ctx.feedback.resetResourceSnapshot();
        sfx.upgrade();
        triggerSealStamp({
          label: `第 ${nextState.legacy.generation} 世开启`,
          sub: `获村志点 +${built.earnedPoints || 0}`,
          tone: 'gold'
        });
        ctx.feedback.showToast(built.msg || `已载入村志，开启第 ${nextState.legacy.generation} 世新征程！`);
        const world3d = ctx.getWorld3d();
        if (world3d) {
          world3d.exitInterior();
          world3d.setSelectedTile?.(null);
          world3d.setSelectedVillager?.(null);
          world3d.resetCamera();
        }
        ctx.markDirty();
      } else {
        ctx.feedback.handleSimAction(built || { ok: false, msg: '暂未达到时代传承条件' });
      }
    }
    ctx.saveState();
    ctx.renderHud();
    return true;
  }

  function refreshLiveBatchFarmBar(state) {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const bar = document.getElementById('batch-farm-bar');
    if (!bar) return;
    const mobile = Boolean(ctx.isMobileViewport && ctx.isMobileViewport());
    const nextHtml = renderBatchFarmBarHtml(state, { mobile });
    if (nextHtml) {
      bar.outerHTML = nextHtml.trim();
    } else if (typeof bar.remove === 'function') {
      bar.remove();
    }
  }

  function executeBatchFarmOp(op, el) {
    const state = ctx.getState();
    let res = null;
    let burstKind = 'work';
    let playSound = () => sfx.tap();

    if (op === 'water') {
      res = batchWaterDryFields(state);
      burstKind = 'water';
      playSound = () => sfx.water();
    } else if (op === 'manure') {
      res = batchManureFields(state);
      burstKind = 'manure';
      playSound = () => sfx.manure();
    } else if (op === 'sow') {
      const cropId = el && el.dataset && el.dataset.crop ? el.dataset.crop : undefined;
      res = batchSowFallowFields(state, cropId);
      burstKind = 'work';
      playSound = () => sfx.plant();
    } else {
      return null;
    }

    haptic(12);
    if (ctx.feedback.handleSimAction(res, {
      onOk: (r, drained) => {
        playSound();
        const world3d = ctx.getWorld3d && ctx.getWorld3d();
        if (world3d && typeof world3d.spawnBurst === 'function' && Array.isArray(r?.affectedTileIds)) {
          r.affectedTileIds.slice(0, 6).forEach((tid) => {
            if (!drained || !drained.burstKeys || !drained.burstKeys.has(`${tid}:${burstKind}`)) {
              world3d.spawnBurst(tid, burstKind);
            }
          });
        }
      }
    })) {
      ctx.markDirty();
      refreshLiveBatchFarmBar(state);
    }
    return res;
  }

  function handleBatchFarmClick(e) {
    const batchEl = e && e.target && e.target.closest && e.target.closest('[data-batch-farm-op]');
    if (!batchEl || batchEl.disabled) return false;
    const op = batchEl.dataset ? batchEl.dataset.batchFarmOp : '';
    const res = executeBatchFarmOp(op, batchEl);
    if (!res) return false;
    ctx.saveState();
    ctx.renderHud();
    return true;
  }

  function handleSimActionClick(a, el) {
    const state = ctx.getState();
    switch (a) {
      case 'demolish-tile': {
        haptic(16);
        const res = demolishBuilding(state, el.dataset.tile);
        if (ctx.feedback.handleSimAction(res, { onOk: () => sfx.unassign() })) {
          ctx.clearSelectionInWorld();
          ctx.markDirty();
        }
        return 'save';
      }
      case 'upgrade-building': {
        haptic(18);
        const res = upgradeBuilding(state, el.dataset.tile);
        if (ctx.feedback.handleSimAction(res, {
          onOk: (_r, d) => { if (!d.playedUpgrade) sfx.upgrade(); },
          burstTileId: el.dataset.tile,
          burstKind: 'upgrade'
        })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'recruit-villager': {
        haptic(14);
        const targetTileId = el.dataset.tile || null;
        const res = recruitVillager(state, targetTileId);
        if (ctx.feedback.handleSimAction(res, {
          onOk: () => sfx.assign(2),
          burstTileId: res?.tileId || targetTileId,
          burstKind: 'upgrade',
          popupTileId: res?.tileId || targetTileId,
          popupText: '+1 新社员',
          popupTone: 'gold'
        })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'quick-assign': {
        haptic(10);
        const res = quickAssignToTile(state, el.dataset.tile);
        if (ctx.feedback.handleSimAction(res, {
          onOk: () => sfx.assign(1),
          burstTileId: el.dataset.tile,
          burstKind: 'work',
          popupTileId: el.dataset.tile,
          popupText: '+1 社员',
          popupTone: 'gold'
        })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'quick-unassign': {
        haptic(8);
        const res = quickUnassignFromTile(state, el.dataset.tile);
        if (ctx.feedback.handleSimAction(res, { onOk: () => sfx.unassign() })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'fill-tile': {
        haptic(14);
        const res = fillTileWorkers(state, el.dataset.tile);
        if (ctx.feedback.handleSimAction(res, {
          onOk: (r) => sfx.assign(r?.assigned || 2),
          burstTileId: el.dataset.tile,
          burstKind: 'work',
          popupTileId: el.dataset.tile,
          popupText: `+${res?.assigned || 1} 满员`,
          popupTone: 'gold'
        })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'auto-assign': {
        haptic(14);
        const res = autoAssignIdleVillagers(state);
        if (ctx.feedback.handleSimAction(res, { onOk: (r) => sfx.assign(Math.min(4, r?.assigned || 2)) })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'rest-tired': {
        haptic(10);
        const res = restTiredVillagers(state);
        if (ctx.feedback.handleSimAction(res, { onOk: () => sfx.unassign() })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'assign': {
        haptic(8);
        const res = assignVillager(state, el.dataset.villager, el.dataset.tile);
        if (ctx.feedback.handleSimAction(res, {
          onOk: () => sfx.assign(1),
          burstTileId: el.dataset.tile,
          burstKind: 'work'
        })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'unassign': {
        const res = unassignVillager(state, el.dataset.villager);
        if (ctx.feedback.handleSimAction(res, { onOk: () => sfx.unassign() })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'plant': {
        haptic(10);
        const res = plantCrop(state, el.dataset.tile, el.dataset.crop);
        if (ctx.feedback.handleSimAction(res, {
          onOk: () => sfx.plant(),
          burstTileId: el.dataset.tile,
          burstKind: 'work'
        })) {
          ctx.setCropPickerOpen(false);
          ctx.markDirty();
        }
        return 'save';
      }
      case 'manure': {
        haptic(10);
        const res = applyManure(state, el.dataset.tile);
        if (ctx.feedback.handleSimAction(res, {
          onOk: () => sfx.manure(),
          burstTileId: el.dataset.tile,
          burstKind: 'manure',
          popupTileId: el.dataset.tile,
          popupText: '+18 地力',
          popupTone: 'fert'
        })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'water': {
        haptic(10);
        const res = emergencyWater(state, el.dataset.tile);
        if (ctx.feedback.handleSimAction(res, {
          onOk: () => sfx.water(),
          burstTileId: el.dataset.tile,
          burstKind: 'water',
          popupTileId: el.dataset.tile,
          popupText: '+24 墒情',
          popupTone: 'water'
        })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'contest': {
        haptic(16);
        const res = startLaborContest(state, el.dataset.tile);
        if (ctx.feedback.handleSimAction(res, {
          onOk: (_r, d) => { if (!d.playedUpgrade) sfx.upgrade(); },
          burstTileId: el.dataset.tile,
          burstKind: 'work'
        })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'tech': {
        haptic(16);
        const techObj = STAGE1_TECHS.find((t) => t.id === el.dataset.tech);
        const res = researchTech(state, el.dataset.tech);
        if (ctx.feedback.handleSimAction(res, {
          onOk: (_r, d) => {
            if (!d.playedUpgrade) sfx.upgrade();
            triggerSealStamp({ label: '农技已推广', sub: techObj ? techObj.name : '', tone: 'red' });
          }
        })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'resolve': {
        haptic(10);
        const res = resolveEventChoice(state, el.dataset.choice);
        if (ctx.feedback.handleSimAction(res, { onOk: () => sfx.tap() })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'order-deliver': {
        haptic(16);
        const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
        const fx = rect ? rect.left + rect.width * 0.5 : window.innerWidth * 0.5;
        const fy = rect ? rect.top + rect.height * 0.5 : window.innerHeight * 0.5;
        const res = deliverOrder(state, el.dataset.order);
        if (ctx.feedback.handleSimAction(res, {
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
                onArrive: () => ctx.feedback.triggerResBump('workpoints', 'bump-up')
              });
            }
            if (rw.grain) {
              launchFlyingTokens({
                fromX: fx,
                fromY: fy,
                targetSelector: '#res-val-grain',
                count: 5,
                kind: 'grain',
                onArrive: () => ctx.feedback.triggerResBump('grain', 'bump-up')
              });
            }
            if (rw.manure) {
              launchFlyingTokens({
                fromX: fx,
                fromY: fy,
                targetSelector: '#res-val-manure',
                count: 3,
                kind: 'manure',
                onArrive: () => ctx.feedback.triggerResBump('manure', 'bump-up')
              });
            }
            if (r && r.tierChange && r.tierChange.up) {
              triggerSealStamp({ label: r.tierChange.tier.name, sub: '公社表彰 · 声望晋级', tone: 'gold' });
            } else {
              triggerSealStamp({ label: '任务已交付', sub: r?.order?.title || '', tone: 'red' });
            }
          }
        })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'order-reroll': {
        haptic(10);
        const res = abandonOrder(state, el.dataset.order);
        if (ctx.feedback.handleSimAction(res, { onOk: () => sfx.tap() })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'toggle-autopause':
        sfx.tap();
        state.autoPause = !state.autoPause;
        return 'save';
      case 'reset': {
        sfx.tap();
        ctx.placement.exitBuildFlow();
        const fresh = createInitialState();
        ensureLegacyState(fresh, loadLegacyFromStorage());
        ensureMarketState(fresh);
        ensureContractState(fresh);
        ensureOfflineState(fresh);
        ctx.setState(fresh);
        ctx.feedback.syncFeedbackCursor();
        ctx.setLastTermStamp(`${fresh.year}|${fresh.termIndex}`);
        ctx.setLastRedFlagCount(fresh.redFlags || 0);
        ctx.setOpenDrawer(null);
        ctx.setBuildCategory('all');
        ctx.setLedgerTab('team');
        ctx.setP1Tab('processing');
        ctx.setP2Tab('almanac');
        ctx.setRosterFilter('all');
        ctx.setRosterSpecFilter('all');
        ctx.setRosterSearch('');
        ctx.setPanelMode('none');
        ctx.setCropPickerOpen(false);
        ctx.setSelectedVillagerId(null);
        ctx.setHoveredVillager(null);
        ctx.setGuideCollapsed(resolveInitialGuideCollapsed(fresh, {
          mobile: ctx.isMobileViewport(),
          storedPref: ctx.readGuideCollapsedPref()
        }));
        ctx.feedback.resetResourceSnapshot();
        ctx.feedback.showToast(fresh.lastToast || '已重新开局（1965年 · 惊蛰）');
        const world3d = ctx.getWorld3d();
        if (world3d) {
          world3d.exitInterior();
          world3d.setSelectedTile?.(null);
          world3d.setSelectedVillager?.(null);
          world3d.resetCamera();
        }
        ctx.markDirty();
        return 'save';
      }
      case 'contract-assign': {
        haptic(12);
        const tileId = el?.dataset?.tile;
        let villagerId = el?.dataset?.villager || '';
        if (!villagerId && state && Array.isArray(state.villagers)) {
          const onTile = state.villagers.find((v) => v.assignedTileId === tileId);
          const idle = state.villagers.find((v) => !v.assignedTileId);
          villagerId = (onTile || idle || state.villagers[0])?.id || '';
        }
        const res = assignContractPlot(state, tileId, villagerId);
        if (ctx.feedback.handleSimAction(res, {
          onOk: (r) => {
            sfx.assign(1);
            triggerSealStamp({
              label: '包干到户',
              sub: r?.plot?.villagerName ? `${r.plot.villagerName} · 定额${r.plot.quotaGrain}斤` : '',
              tone: 'red'
            });
          },
          burstTileId: tileId,
          burstKind: 'work'
        })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'contract-clear': {
        haptic(8);
        const tileId = el?.dataset?.tile;
        const res = unassignContractPlot(state, tileId);
        if (ctx.feedback.handleSimAction(res, { onOk: () => sfx.unassign() })) {
          ctx.markDirty();
        }
        return 'save';
      }
      case 'batch-farm-op': {
        const op = el && el.dataset ? el.dataset.batchFarmOp : '';
        const res = executeBatchFarmOp(op, el);
        if (!res) return 'unhandled';
        return 'save';
      }
      case 'copy-annual-report': {
        haptic(8);
        const text = formatShareableReportText(computeAnnualReport(state));
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(text).catch(() => {});
        }
        sfx.tap();
        ctx.feedback.showToast('年度丰收志战报已复制，可直接转发微信！', 'ok');
        return 'save';
      }
      default:
        return 'unhandled';
    }
  }

  function handleKeydown(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    const state = ctx.getState();
    const world3d = ctx.getWorld3d();
    const placementInfo = ctx.getPlacementInfo();
    if (e.code === 'Space') {
      e.preventDefault();
      sfx.tap();
      state.speed = state.speed === 0 ? 1 : 0;
      ctx.renderHud();
    } else if (e.key === '1') {
      sfx.tap();
      state.speed = 1;
      ctx.renderHud();
    } else if (e.key === '2') {
      sfx.tap();
      state.speed = 2;
      ctx.renderHud();
    } else if (e.key === '3' || e.key === '4') {
      sfx.tap();
      state.speed = 4;
      ctx.renderHud();
    } else if (e.code === 'KeyR') {
      sfx.tap();
      if (placementInfo && world3d) {
        world3d.rotatePreview();
      } else if (world3d) {
        world3d.resetCamera();
      }
    } else if (e.code === 'Enter' && placementInfo && world3d) {
      e.preventDefault();
      ctx.placement.handleConfirmPlacement(world3d.confirmPreview());
    } else if (e.code === 'Equal' || e.code === 'NumpadAdd') {
      if (world3d) world3d.zoomBy(-5);
    } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
      if (world3d) world3d.zoomBy(5);
    } else if (e.code === 'Escape') {
      if (placementInfo) {
        sfx.tap();
        ctx.placement.exitBuildFlow();
        ctx.renderHud();
      } else if (world3d && world3d.mode === 'interior') {
        sfx.tap();
        const prevTile = world3d.interiorTileId;
        world3d.exitInterior();
        if (prevTile && ctx.getTileById(prevTile)) ctx.selectTileInWorld(prevTile, { onlyIfOccluded: true, zoom: false });
        else ctx.clearSelectionInWorld();
        ctx.renderHud();
      } else if (ctx.getPanelMode() !== 'none' || ctx.getOpenDrawer() || ctx.getSelectedVillagerId()) {
        sfx.tap();
        ctx.clearSelectionInWorld();
        ctx.renderHud();
      }
    }
  }

  return {
    handleP1SelectChange,
    handleP1Click,
    handleMarketClick,
    handleP2Click,
    handleBatchFarmClick,
    handleSimActionClick,
    handleKeydown
  };
}
