import { BUILDING_CATALOG } from '../../data/buildingCatalog.js';
import {
  placeBuilding,
  moveBuilding,
  removeRoadAt,
  upgradeBuilding,
  performIndoorAction
} from '../../engine/simulation.js';
import { sfx } from '../sound.js';
import { triggerSealStamp } from '../fxJuice.js';
import { resolveDefaultP2Tab } from '../p2Views.js';
import { haptic } from './feedbackController.js';

export function createPlacementController(ctx) {
  function exitBuildFlow() {
    const world3d = ctx.getWorld3d();
    if (world3d && (world3d.mode === 'build' || world3d.mode === 'move' || world3d.mode === 'road_erase')) {
      world3d.cancelBuildMode();
    }
    ctx.setPlacementInfo(null);
  }

  function startBuildPlacement(typeId) {
    const item = BUILDING_CATALOG[typeId];
    if (!item) return false;
    haptic(10);
    sfx.tap();
    ctx.setOpenDrawer(null);
    ctx.setPanelMode('none');
    ctx.setCropPickerOpen(false);
    ctx.setSelectedVillagerId(null);
    ctx.setHoveredVillager(null);
    const world3d = ctx.getWorld3d();
    world3d?.setSelectedVillager?.(null);
    ctx.renderVillagerHoverTag();
    if (world3d) {
      world3d.enterBuildMode(typeId, ctx.getState());
    }
    return true;
  }

  function startMovePlacement(tileId) {
    const tile = ctx.getTileById(tileId);
    if (!tile || tile.movable === false) {
      ctx.feedback.showToast('该天然地标不可搬迁', { tone: 'error', shake: true });
      sfx.error();
      ctx.renderHud();
      return false;
    }
    haptic(10);
    sfx.tap();
    ctx.clearVillagerSelection();
    ctx.setOpenDrawer(null);
    ctx.setPanelMode('none');
    ctx.setCropPickerOpen(false);
    const world3d = ctx.getWorld3d();
    if (world3d) {
      world3d.enterMoveMode(tileId, ctx.getState());
    }
    ctx.renderHud();
    return true;
  }

  function startRoadErase() {
    haptic(10);
    sfx.tap();
    ctx.clearVillagerSelection();
    ctx.setOpenDrawer(null);
    ctx.setPanelMode('none');
    ctx.setCropPickerOpen(false);
    const world3d = ctx.getWorld3d();
    if (world3d) {
      world3d.enterRoadEraseMode(ctx.getState());
    }
    ctx.renderHud();
  }

  function handleConfirmPlacement(info) {
    if (!info) return;
    if (info.mode === 'road_erase') {
      exitBuildFlow();
      ctx.renderHud();
      return;
    }
    if (!info.valid) {
      ctx.feedback.showToast(info.reason || '当前位置不可摆放', { tone: 'error', shake: true });
      sfx.error();
      haptic(18);
      return;
    }

    const state = ctx.getState();
    const world3d = ctx.getWorld3d();

    if (info.mode === 'build') {
      const item = BUILDING_CATALOG[info.typeId];
      const res = placeBuilding(state, info.typeId, info.gx, info.gz, info.rotStep);
      if (!ctx.feedback.handleSimAction(res)) {
        ctx.renderHud();
        return;
      }

      if (item && item.isRoad) {
        // 道路支持连续快铺：立即同步 3D 道路网格并保持铺路模式
        sfx.plant();
        haptic(8);
        if (world3d) {
          world3d.syncWorld(state, false);
          ctx.setWorldDirty(false);
          // 刷新当前光标格子的合法性状态（提示「此处已是同类道路」）
          world3d.nudgePreview?.(0, 0);
        }
        ctx.saveState();
        ctx.renderHud();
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
        ctx.setWorldDirty(false);
      }
      if (res.tile) {
        ctx.selectTileInWorld(res.tile.id, { onlyIfOccluded: true, zoom: false });
        world3d?.spawnBurst?.(res.tile.id, item?.buildMode === 'instant' ? 'upgrade' : 'work');
      }
      ctx.saveState();
      ctx.renderHud();
      return;
    }

    if (info.mode === 'move') {
      const res = moveBuilding(state, info.moveTileId, info.gx, info.gz, info.rotStep);
      if (!ctx.feedback.handleSimAction(res)) {
        ctx.renderHud();
        return;
      }
      haptic(12);
      sfx.assign(1);
      const movedId = info.moveTileId;
      exitBuildFlow();
      if (world3d) {
        world3d.syncWorld(state, true);
        ctx.setWorldDirty(false);
      }
      if (movedId && ctx.getTileById(movedId)) {
        ctx.selectTileInWorld(movedId, { onlyIfOccluded: true, zoom: false });
        world3d?.spawnBurst?.(movedId, 'work');
      }
      ctx.saveState();
      ctx.renderHud();
    }
  }

  function handleRoadEraseTap(gx, gz) {
    const state = ctx.getState();
    const world3d = ctx.getWorld3d();
    const res = removeRoadAt(state, gx, gz);
    if (ctx.feedback.handleSimAction(res, { onOk: () => sfx.unassign() })) {
      haptic(8);
      if (world3d) {
        world3d.syncWorld(state, false);
        ctx.setWorldDirty(false);
      }
      ctx.saveState();
    }
    ctx.renderHud();
  }

  function handleInteriorAction(act) {
    if (!act) return;
    const state = ctx.getState();
    haptic(12);
    if (act.kind === 'open_drawer') {
      sfx.tap();
      ctx.setOpenDrawer(act.drawer);
      if (act.drawer === 'p2') {
        ctx.setP2Tab(resolveDefaultP2Tab(state, ctx.getP2Tab()));
      }
      ctx.setPanelMode('none');
      ctx.setCropPickerOpen(false);
    } else if (act.kind === 'upgrade_building') {
      const res = upgradeBuilding(state, act.tileId);
      if (ctx.feedback.handleSimAction(res, { onOk: (_r, d) => { if (!d.playedUpgrade) sfx.upgrade(); } })) {
        ctx.markDirty();
      }
    } else {
      const res = performIndoorAction(state, act.kind, act.tileId);
      if (ctx.feedback.handleSimAction(res, {
        onOk: (_r, d) => {
          if (act.kind === 'indoor_manure') sfx.manure();
          else if (!d.playedHarvest) sfx.harvest();
        }
      })) {
        ctx.markDirty();
      }
    }
    ctx.saveState();
    ctx.renderHud();
  }

  return {
    exitBuildFlow,
    startBuildPlacement,
    startMovePlacement,
    startRoadErase,
    handleConfirmPlacement,
    handleRoadEraseTap,
    handleInteriorAction
  };
}
