import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import { createInitialState } from '../src/data/initialState.js';
import { ensureSpecialtyState } from '../src/engine/specialties.js';
import {
  renderVillagerHoverTagHtml,
  renderVillagerCardHtml,
  renderThumbPadHtml
} from '../src/ui/hudViews.js';
import { FarmWorld3D, findVillagerRootFromObject } from '../src/world3d/Engine3D.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function makePickHost({ callbacks = {}, mode = 'outdoor' } = {}) {
  const host = Object.create(FarmWorld3D.prototype);
  host.mode = mode;
  host.callbacks = callbacks;
  host._pointerCount = 0;
  host._placement = null;
  host.selectedTileId = null;
  host.selectedVillagerId = null;
  host._selectedVillagerRef = null;
  host._hoveredVillagerId = null;
  host._lastVillagerHoverTs = 0;
  host.entityPosMap = new Map();
  host.nodesRoot = new THREE.Group();
  host.hitRoot = new THREE.Group();
  host.interiorScene = null;
  host.interiorHitRoot = new THREE.Group();
  host.animRefs = { villagers: [] };
  host.selectionRing = { visible: false, position: new THREE.Vector3(), scale: new THREE.Vector3(), userData: {} };
  host.hoverRing = { visible: false, position: new THREE.Vector3(), scale: new THREE.Vector3(), userData: {} };
  host.villagerSelectionRing = { visible: false, position: new THREE.Vector3(), scale: new THREE.Vector3() };
  host.tapRipples = [];
  host.canvas = {
    clientWidth: 1280,
    clientHeight: 720,
    style: { cursor: 'grab' },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 })
  };
  host.camera = new THREE.PerspectiveCamera(40, 1280 / 720, 0.4, 650);
  host.camera.position.set(0, 6, 12);
  host.camera.lookAt(0, 1, 0);
  host.camera.updateMatrixWorld(true);
  host.camera.updateProjectionMatrix();
  host.outdoorCam = {
    yaw: 0, targetYaw: 0,
    pitch: 0.5, targetPitch: 0.5,
    dist: 14, targetDist: 14,
    tx: 0, ty: 0, tz: 0,
    targetTx: 0, targetTy: 0, targetTz: 0
  };
  host.vel = { tx: 0, tz: 0, yaw: 0 };
  host.raycaster = new THREE.Raycaster();
  host.pointerNDC = new THREE.Vector2();
  host._tmpVec = new THREE.Vector3();
  host._tmpVec2 = new THREE.Vector3();
  host._groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  host._villagerRayHits = [];
  host._villagerWorldPos = new THREE.Vector3();
  host._villagerHeadPos = new THREE.Vector3();
  host._tmpVillagerMatch = { villagerId: null, root: null, hit: null };
  host._villagerHoverPayload = { villagerId: null, screenX: 0, screenY: 0 };
  return host;
}

function makeFakeVillagerMesh(villagerId, x = 0, y = 0, z = 0) {
  const root = new THREE.Group();
  root.position.set(x, y, z);
  root.userData.villagerId = villagerId;
  root.userData.tileId = 'B1';

  const torso = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 2.2, 1.4),
    new THREE.MeshBasicMaterial()
  );
  body.position.set(0, 1.1, 0);
  body.userData.tileId = 'B1';
  torso.add(body);
  root.add(torso);
  root.updateMatrixWorld(true);
  return { root, body };
}

test('renderVillagerHoverTagHtml renders villager name, specialty badge, stars, and on-duty/idle/sick status', () => {
  const state = createInitialState();
  ensureSpecialtyState(state);

  assert.equal(renderVillagerHoverTagHtml({ villager: null }), '');

  const busyV = state.villagers[0];
  busyV.specialty = { id: 'rice', stars: 3, exp: 2 };
  const tileB1 = state.tiles.find((t) => t.id === 'B1');
  busyV.assignedTileId = tileB1.id;

  const busyHtml = renderVillagerHoverTagHtml({
    villager: busyV,
    assignedTile: tileB1,
    screenX: 420,
    screenY: 260
  });
  assert.match(busyHtml, /id="villager-hover-tag"/);
  assert.match(busyHtml, /class="villager-hover-tag status-busy"/);
  assert.match(busyHtml, /left:420\.0px;top:260\.0px;/);
  assert.ok(busyHtml.includes(busyV.name));
  assert.ok(busyHtml.includes('★★★'));
  assert.match(busyHtml, /在岗·/);

  const idleV = state.villagers.find((v) => !v.assignedTileId);
  idleV.stamina = 85;
  idleV.sickTerms = 0;
  const idleHtml = renderVillagerHoverTagHtml({
    villager: idleV,
    assignedTile: null,
    screenX: 300,
    screenY: 200
  });
  assert.match(idleHtml, /status-idle/);
  assert.ok(idleHtml.includes('闲置待命'));

  const sickV = { ...idleV, sickTerms: 2 };
  const sickHtml = renderVillagerHoverTagHtml({ villager: sickV, screenX: 100, screenY: 120 });
  assert.match(sickHtml, /status-sick/);
  assert.ok(sickHtml.includes('病休(2节)'));
});

test('renderVillagerCardHtml renders 2D portrait, bio, 1-5 stars & exp bar, stamina, workpoints, and duty/idle actions', () => {
  const state = createInitialState();
  ensureSpecialtyState(state);

  assert.equal(renderVillagerCardHtml({ villager: null }), '');

  const tileB1 = state.tiles.find((t) => t.id === 'B1');
  const tileB2 = state.tiles.find((t) => t.id === 'B2');

  // 1. On-duty villager card (mid-star)
  const vBusy = state.villagers[0];
  vBusy.assignedTileId = tileB1.id;
  vBusy.stamina = 76;
  vBusy.workpoints = 128.7;
  vBusy.specialty = { id: 'wheat', stars: 3, exp: 2 };

  const busyCard = renderVillagerCardHtml({
    state,
    villager: vBusy,
    assignedTile: tileB1,
    selectedTile: tileB2,
    selectedTileWorkersCount: 1,
    enterAnim: true
  });
  assert.match(busyCard, /id="villager-card"/);
  assert.match(busyCard, /<svg[\s\S]*vc-portrait-svg/);
  assert.ok(busyCard.includes(vBusy.name));
  assert.ok(busyCard.includes(vBusy.role));
  assert.ok(busyCard.includes(vBusy.bio));
  assert.ok(busyCard.includes('★★★☆☆'));
  assert.ok(busyCard.includes('vc-spec-exp-fill'));
  assert.ok(busyCard.includes('76%'));
  assert.ok(busyCard.includes('128分'));
  assert.match(busyCard, /在岗 · B1/);
  assert.match(busyCard, /data-action="unassign"[^>]*data-villager="v1"/);
  assert.ok(busyCard.includes('调回休整'));
  assert.match(busyCard, /data-action="close-villager-card"/);

  // 2. Idle villager with open eligible selected tile -> direct assign CTA + ledger CTA
  const vIdle = state.villagers.find((v) => !v.assignedTileId);
  vIdle.specialty = { id: 'rice', stars: 5, exp: 0 };
  vIdle.stamina = 90;
  vIdle.sickTerms = 0;

  const idleCardWithTarget = renderVillagerCardHtml({
    state,
    villager: vIdle,
    assignedTile: null,
    selectedTile: tileB2,
    selectedTileWorkersCount: 1
  });
  assert.ok(idleCardWithTarget.includes('★★★★★'));
  assert.ok(idleCardWithTarget.includes('满星'));
  assert.ok(idleCardWithTarget.includes('闲置待命'));
  assert.match(
    idleCardWithTarget,
    new RegExp(`data-action="assign"[^>]*data-villager="${vIdle.id}"[^>]*data-tile="${tileB2.id}"`)
  );
  assert.match(idleCardWithTarget, /data-action="open-drawer"[^>]*data-drawer="ledger"/);
  assert.doesNotMatch(idleCardWithTarget, /data-action="unassign"/);

  // 3. Idle villager with full selected tile -> falls back to open-drawer ledger only
  const idleCardFullTile = renderVillagerCardHtml({
    state,
    villager: vIdle,
    assignedTile: null,
    selectedTile: tileB2,
    selectedTileWorkersCount: tileB2.maxWorkers
  });
  assert.doesNotMatch(idleCardFullTile, /data-action="assign"/);
  assert.match(idleCardFullTile, /data-action="open-drawer"[^>]*data-drawer="ledger"/);
  assert.ok(idleCardFullTile.includes('打开账本派工'));

  // 4. Mobile thumb pad hides when villager card is open
  assert.equal(
    renderThumbPadHtml({ panelMode: 'none', openDrawer: null, inMode: 'outdoor', villagerCardOpen: true }),
    ''
  );
});

test('findVillagerRootFromObject traverses nested hierarchy to userData.villagerId', () => {
  const { root, body } = makeFakeVillagerMesh('v7', 0, 0, 0);
  const found = findVillagerRootFromObject(body);
  assert.ok(found);
  assert.equal(found.villagerId, 'v7');
  assert.equal(found.root, root);

  const plainMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  assert.equal(findVillagerRootFromObject(plainMesh), null);
  assert.equal(findVillagerRootFromObject(null), null);
});

test('Engine3D _handleClick prioritizes villagers over tiles, ignores right-click and placement/interior modes', () => {
  const selectedVillagers = [];
  const selectedTiles = [];
  const host = makePickHost({
    callbacks: {
      onSelectVillager: (id) => selectedVillagers.push(id),
      onSelectTile: (id) => selectedTiles.push(id)
    }
  });

  const { root } = makeFakeVillagerMesh('v3', 0, 0, 0);
  host.nodesRoot.add(root);
  host.animRefs.villagers.push(root);

  // Add an overlapping tile hitbox behind/around the villager
  const tileBox = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), new THREE.MeshBasicMaterial());
  tileBox.position.set(0, 1, 0);
  tileBox.userData.tileId = 'B1';
  host.hitRoot.add(tileBox);
  host.hitRoot.updateMatrixWorld(true);
  host.entityPosMap.set('B1', { x: 0, z: 0, r: 4 });

  // Center of viewport (640, 360) hits villager v3
  host._handleClick(640, 360, 'mouse', 0);
  assert.deepEqual(selectedVillagers, ['v3']);
  assert.deepEqual(selectedTiles, []);
  assert.equal(host.selectedVillagerId, 'v3');
  assert.equal(host.villagerSelectionRing.visible, true);

  // Right-click (button 2) must NOT trigger villager selection
  selectedVillagers.length = 0;
  host._handleClick(640, 360, 'mouse', 2);
  assert.deepEqual(selectedVillagers, []);

  // Build mode must NOT trigger villager selection
  host.mode = 'build';
  host._placement = { mode: 'build', typeId: 'field_plot', gx: 0, gz: 0, rotStep: 0, valid: false, reason: '', terrainTags: [] };
  host._handleClick(640, 360, 'mouse', 0);
  assert.deepEqual(selectedVillagers, []);

  // Back to outdoor: clicking away from villager falls back to tile hit and clears villager halo
  host.mode = 'outdoor';
  host._placement = null;
  host.animRefs.villagers = [];
  host.nodesRoot.clear();
  host._handleClick(640, 360, 'mouse', 0);
  assert.deepEqual(selectedTiles, ['B1']);
  assert.equal(host.selectedVillagerId, null);
  assert.equal(host.villagerSelectionRing.visible, false);
});

test('Engine3D _updateHoverCursor throttles at 80ms, reuses buffers, and clears hover when leaving villager or dragging', () => {
  const hoverEvents = [];
  const host = makePickHost({
    callbacks: {
      onHoverVillager: (info) => hoverEvents.push(info ? { ...info } : null)
    }
  });

  const { root } = makeFakeVillagerMesh('v2', 0, 0, 0);
  host.nodesRoot.add(root);
  host.animRefs.villagers.push(root);

  const hitsRefBefore = host._villagerRayHits;
  const payloadRefBefore = host._villagerHoverPayload;

  // Initial hover at t=100ms hits v2
  host._updateHoverCursor(640, 360, 100);
  assert.equal(hoverEvents.length, 1);
  assert.equal(hoverEvents[0].villagerId, 'v2');
  assert.ok(Number.isFinite(hoverEvents[0].screenX));
  assert.ok(Number.isFinite(hoverEvents[0].screenY));
  assert.equal(host.canvas.style.cursor, 'pointer');

  // Within 80ms throttle window (t=140ms): does not spam callback
  host._updateHoverCursor(640, 360, 140);
  assert.equal(hoverEvents.length, 1);

  // After 80ms (t=200ms) moving pointer to empty corner clears hover
  host._updateHoverCursor(20, 20, 200);
  assert.equal(hoverEvents.length, 2);
  assert.equal(hoverEvents[1], null);

  // While dragging (_pointerCount > 0), hover detection is skipped
  host._pointerCount = 1;
  host._updateHoverCursor(640, 360, 320);
  assert.equal(hoverEvents.length, 2);

  // Same pre-allocated buffers reused (zero per-frame heap allocation)
  assert.equal(host._villagerRayHits, hitsRefBefore);
  assert.equal(host._villagerHoverPayload, payloadRefBefore);
});

test('Engine3D, app.js, and hud.css honor all evolution guardrails and wiring invariants', () => {
  const engineCode = readRepoFile('src/world3d/Engine3D.js');
  const appCode = readRepoFile('src/ui/app.js');
  const hudCss = readRepoFile('src/styles/hud.css');

  // Engine3D guardrails
  assert.match(engineCode, /shadowMap\.autoUpdate\s*=\s*false/);
  assert.doesNotMatch(engineCode, /transmission\s*:/);
  assert.match(engineCode, /sharedVillagerGeo/);
  assert.match(engineCode, /sharedVillagerMat/);
  assert.match(engineCode, /sharedVillagerTex/);
  assert.match(engineCode, /import\(['"]\.\/InteriorScenes\.js['"]\)/);

  // app.js wiring & guardrails
  assert.match(appCode, /onSelectVillager\s*\(/);
  assert.match(appCode, /onHoverVillager\s*\(/);
  assert.match(appCode, /case\s+'close-villager-card'/);
  const ensureIdx = appCode.indexOf('ensureOfflineState(state);');
  const settleIdx = appCode.indexOf('settleOffline(state, Date.now());');
  assert.ok(ensureIdx > 0 && settleIdx > ensureIdx);

  // hud.css pointer-events & card styling
  assert.match(hudCss, /\.villager-hover-tag\s*\{[^}]*pointer-events\s*:\s*none;/);
  assert.match(hudCss, /\.villager-card\s*\{[^}]*pointer-events\s*:\s*auto;/);
});
