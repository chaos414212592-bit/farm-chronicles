import { renderVillagerHoverTagHtml } from '../hudViews.js';
import { isOfflineReportOpen } from '../offlineView.js';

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

  function selectVillagerInWorld(villagerId, { onlyIfOccluded = true } = {}) {
    const v = getVillagerById(villagerId);
    if (!v) return false;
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

  return {
    getVillagerById,
    renderVillagerHoverTag,
    selectVillagerInWorld,
    clearVillagerSelection,
    handleHoverVillager
  };
}
