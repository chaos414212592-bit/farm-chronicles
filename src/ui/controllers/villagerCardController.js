import { renderVillagerHoverTagHtml, renderVillagerCardHtml } from '../hudViews.js';
import { isOfflineReportOpen } from '../offlineView.js';
import {
  pickVillagerVoice,
  getVillagerVoiceOffset,
  setVillagerVoiceOffset
} from '../../data/villagerVoices.js';

export function createVillagerCardController(ctx) {
  function getVillagerById(villagerId) {
    const state = ctx.getState();
    if (!villagerId || !Array.isArray(state.villagers)) return null;
    return state.villagers.find((v) => v.id === villagerId) || null;
  }

  function renderVillagerHoverTag() {
    const mounts = ctx.getMounts();
    const mountKeys = ctx.getMountKeys();
    if (!mounts || !mounts.villagerHover) return;
    const state = ctx.getState();
    const world3d = ctx.getWorld3d();
    const inMode = world3d ? world3d.mode : 'outdoor';
    const hoveredVillager = ctx.getHoveredVillager();
    const suppressed = Boolean(
      ctx.getPlacementInfo() ||
      ctx.getOpenDrawer() ||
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
    const assignedTile = v.assignedTileId ? ctx.getTileById(v.assignedTileId) : null;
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

  function renderSelectedVillagerCard({ enterAnim = false } = {}) {
    const mounts = ctx.getMounts?.();
    if (!mounts || !mounts.panel) return false;
    const state = ctx.getState();
    const world3d = ctx.getWorld3d?.();
    const inMode = world3d ? world3d.mode : 'outdoor';
    if (inMode === 'interior' || ctx.getPlacementInfo?.() || ctx.getOpenDrawer?.()) {
      return false;
    }
    const selId = ctx.getSelectedVillagerId?.();
    const v = selId ? getVillagerById(selId) : null;
    if (!v) return false;
    const dutyTile = v.assignedTileId ? ctx.getTileById?.(v.assignedTileId) : null;
    const selTile = state && state.selectedTileId ? ctx.getTileById?.(state.selectedTileId) : null;
    const selTileWorkersCount = selTile && Array.isArray(state && state.villagers)
      ? state.villagers.filter((w) => w.assignedTileId === selTile.id).length
      : 0;
    const mobile = Boolean(ctx.isMobileViewport?.());
    const voiceOffset = getVillagerVoiceOffset(v);
    mounts.panel.innerHTML = renderVillagerCardHtml({
      state,
      villager: v,
      assignedTile: dutyTile,
      selectedTile: selTile,
      selectedTileWorkersCount: selTileWorkersCount,
      mobile,
      enterAnim,
      voiceOffset
    });
    return true;
  }

  function getVoiceOffset(villagerId = null) {
    const id = villagerId || ctx.getSelectedVillagerId?.();
    const v = id ? getVillagerById(id) : null;
    return v ? getVillagerVoiceOffset(v) : 0;
  }

  function cycleVillagerVoice(villagerId = null) {
    const targetId = villagerId || ctx.getSelectedVillagerId?.();
    const v = targetId ? getVillagerById(targetId) : null;
    if (!v) return null;
    const nextOffset = getVillagerVoiceOffset(v) + 1;
    setVillagerVoiceOffset(v, nextOffset);
    renderSelectedVillagerCard({ enterAnim: false });
    return {
      offset: nextOffset,
      voice: pickVillagerVoice(v, ctx.getState(), nextOffset)
    };
  }

  function handleVillagerCardClick(event) {
    const target = event && event.target;
    const btn = target && typeof target.closest === 'function'
      ? target.closest('[data-villager-voice-next]')
      : null;
    if (!btn) return false;
    const vid = (btn.dataset && btn.dataset.villagerVoiceNext)
      || (typeof btn.getAttribute === 'function' && btn.getAttribute('data-villager-voice-next'))
      || ctx.getSelectedVillagerId?.();
    return Boolean(cycleVillagerVoice(vid));
  }

  function selectVillagerInWorld(villagerId, { onlyIfOccluded = true } = {}) {
    const v = getVillagerById(villagerId);
    if (!v) return false;
    setVillagerVoiceOffset(v, 0);
    ctx.setSelectedVillagerId(villagerId);
    ctx.setHoveredVillager(null);
    ctx.setPanelMode('none');
    ctx.setCropPickerOpen(false);
    ctx.setOpenDrawer(null);
    const world3d = ctx.getWorld3d();
    world3d?.setSelectedTile?.(null);
    world3d?.setSelectedVillager?.(villagerId);
    world3d?.focusVillager?.(villagerId, {
      uiOffsetY: ctx.isMobileViewport() ? 0.14 : 0.08,
      onlyIfOccluded,
      zoom: false
    });
    renderVillagerHoverTag();
    return true;
  }

  function clearVillagerSelection() {
    const prevId = ctx.getSelectedVillagerId?.();
    const prev = prevId ? getVillagerById(prevId) : null;
    if (prev) setVillagerVoiceOffset(prev, 0);
    ctx.setSelectedVillagerId(null);
    ctx.setHoveredVillager(null);
    ctx.getWorld3d()?.setSelectedVillager?.(null);
    renderVillagerHoverTag();
  }

  function handleHoverVillager(info) {
    const state = ctx.getState();
    if (
      !info ||
      !info.villagerId ||
      ctx.getPlacementInfo() ||
      ctx.getOpenDrawer() ||
      state.activeModal ||
      isOfflineReportOpen()
    ) {
      if (ctx.getHoveredVillager() !== null) {
        ctx.setHoveredVillager(null);
        renderVillagerHoverTag();
      }
      return;
    }
    ctx.setHoveredVillager({
      villagerId: info.villagerId,
      screenX: info.screenX,
      screenY: info.screenY
    });
    renderVillagerHoverTag();
  }

  const doc = ctx.document || (typeof document !== 'undefined' ? document : null);
  if (doc && typeof doc.addEventListener === 'function') {
    doc.addEventListener('click', handleVillagerCardClick);
  }

  function dispose() {
    if (doc && typeof doc.removeEventListener === 'function') {
      doc.removeEventListener('click', handleVillagerCardClick);
    }
  }

  return {
    getVillagerById,
    renderVillagerHoverTag,
    renderSelectedVillagerCard,
    getVoiceOffset,
    cycleVillagerVoice,
    handleVillagerCardClick,
    selectVillagerInWorld,
    clearVillagerSelection,
    handleHoverVillager,
    dispose
  };
}
