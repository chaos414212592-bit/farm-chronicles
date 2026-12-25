import { createInitialState } from '../data/initialState.js';
import { getSolarTerm, DAYS_PER_TERM } from '../data/solarTerms.js';
import { CROPS, getUnlockedCrops } from '../data/crops.js';
import { STAGE1_TECHS } from '../data/tech.js';
import { STAGE1_EVENTS } from '../data/events.js';
import {
  tickDay,
  getTileWorkers,
  getIdleVillagers,
  getMilestones,
  getGuideStep,
  hasTech,
  assignVillager,
  unassignVillager,
  quickAssignToTile,
  quickUnassignFromTile,
  plantCrop,
  applyManure,
  emergencyWater,
  startLaborContest,
  researchTech,
  resolveEventChoice
} from '../engine/simulation.js';
import { renderTileSvg } from './mapSvg.js';

const SAVE_KEY = 'farm_chronicles_stage1_v1';

let state = loadState();
let activeTab = 'ledger'; // 'ledger' | 'contest' | 'tech' | 'chronicle'
let tickTimer = null;

function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.tiles && parsed.villagers) return parsed;
    }
  } catch {
    // ignore storage errors in restricted sandboxes
  }
  return createInitialState();
}

function saveState() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

function resetGame() {
  state = createInitialState();
  saveState();
  render();
}

function startLoop() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = setInterval(() => {
    if (state.speed === 0 || state.activeModal) return;
    const steps = state.speed === 2 ? 2 : 1;
    for (let i = 0; i < steps; i++) {
      if (state.activeModal) break;
      tickDay(state);
    }
    if (state.dayInTerm === 1) saveState();
    render();
  }, 550);
}

function setSpeed(spd) {
  state.speed = spd;
  render();
}

function renderTopBar() {
  const term = getSolarTerm(state.termIndex);
  const termPct = Math.round(((state.dayInTerm - 1) / DAYS_PER_TERM) * 100);
  const grainDanger = state.grain < state.grainWarningLine;
  const grainPct = Math.min(100, Math.round((state.grain / state.grainCap) * 100));
  const warnPos = Math.min(95, Math.round((state.grainWarningLine / state.grainCap) * 100));
  const milestones = getMilestones(state);
  const doneCount = milestones.filter((m) => m.done).length;
  const idleCount = getIdleVillagers(state).length;
  const weatherClass = state.droughtActive ? 'drought' : (state.weather === '喜雨' ? 'rain' : '');

  return `
    <header class="top-bar">
      <div class="brand-block">
        <div class="era-seal">青禾<br/>三队</div>
        <div class="brand-titles">
          <h1>青禾村编年史 · 生产队长</h1>
          <div class="brand-sub">第一阶段（1965–1978）· 方案 A+C 集体工分池 & 劳动竞赛</div>
        </div>
      </div>

      <div class="time-controls" aria-label="节气与时间控制">
        <div class="term-display">
          <div class="term-main tabular">
            <span>${state.year}年 · ${term.name}</span>
            <span class="weather-chip ${weatherClass}">${state.weather}</span>
          </div>
          <div class="term-progress-track" title="本节气进度：第 ${state.dayInTerm}/${DAYS_PER_TERM} 天">
            <div class="term-progress-fill" style="width:${termPct}%"></div>
          </div>
        </div>
        <div class="speed-group">
          <button id="btn-speed-0" class="speed-btn ${state.speed === 0 ? 'active' : ''}" data-action="speed" data-val="0" title="暂停 (Space)">暂停</button>
          <button id="btn-speed-1" class="speed-btn ${state.speed === 1 ? 'active' : ''}" data-action="speed" data-val="1" title="标准农时 (1)">1x</button>
          <button id="btn-speed-2" class="speed-btn ${state.speed === 2 ? 'active' : ''}" data-action="speed" data-val="2" title="农忙加速 (2)">2x</button>
        </div>
      </div>

      <div class="resource-strip">
        <div class="res-pill ${grainDanger ? 'danger' : ''}" title="口粮警戒线：${state.grainWarningLine} 斤；仓库上限：${state.grainCap} 斤">
          <div class="res-label"><span>集体口粮</span><span>底线 ${state.grainWarningLine}</span></div>
          <div class="res-value tabular">${Math.floor(state.grain)} 斤</div>
          <div class="grain-bar-wrap">
            <div class="grain-bar-fill" style="width:${grainPct}%"></div>
            <div class="grain-warn-mark" style="left:${warnPos}%"></div>
          </div>
        </div>

        <div class="res-pill" title="累计集体工分（用于农技研发与赛季评先）">
          <div class="res-label"><span>累计工分</span><span>闲置 ${idleCount}人</span></div>
          <div class="res-value tabular">${Math.floor(state.workpoints)} 分</div>
        </div>

        <div class="res-pill" title="畜圈沤制农家肥，可直接给地块 +18 地力">
          <div class="res-label"><span>农家肥</span><span>士气 ${Math.round(state.morale)}</span></div>
          <div class="res-value tabular">${state.manure} 份</div>
        </div>

        <div class="res-pill" title="点击底栏「青禾村志」查看 4 项阶段跃迁条件">
          <div class="res-label"><span>流动红旗</span><span>跃迁 ${doneCount}/4</span></div>
          <div class="res-value tabular">${state.redFlags} 面</div>
        </div>
      </div>
    </header>
  `;
}

function renderGuideRibbon() {
  const guide = getGuideStep(state);
  return `
    <div class="guide-ribbon">
      <div class="guide-main">
        <span class="guide-badge">${guide.title}</span>
        <span class="guide-text">${guide.text}</span>
        <button class="btn-sm" data-action="select-tile" data-tile="${guide.focusTileId}">定位地块</button>
      </div>
      <div class="proverb-toast" title="${state.lastToast}">${state.lastToast}</div>
    </div>
  `;
}

function renderMapPanel() {
  const contestTile = state.contest.active
    ? state.tiles.find((t) => t.id === state.contest.targetTileId)
    : null;

  const cards = state.tiles.map((tile) => {
    const selected = state.selectedTileId === tile.id;
    const workers = getTileWorkers(state, tile.id);
    const isContestTarget = state.contest.active && state.contest.targetTileId === tile.id;

    let statusText = '';
    let statusClass = '';
    let barsHtml = '';

    if (tile.fog === 'shrouded') {
      statusText = tile.requiresTile ? `需先通 ${tile.requiresTile}` : tile.requiresEvent ? '待修梯田事件' : `需熟田≥${tile.requiresUnlockedFields}`;
    } else if (tile.fog === 'preview') {
      const pct = Math.round((tile.projectProgress / tile.projectRequired) * 100);
      statusText = `工程 ${pct}%`;
      barsHtml = `
        <div class="tile-mini-bars">
          <div class="mini-bar-row"><span>进度</span><div class="mini-track"><div class="mini-fill project" style="width:${pct}%"></div></div></div>
        </div>`;
    } else if (tile.kind === 'field') {
      const crop = tile.cropId ? CROPS[tile.cropId] : null;
      statusText = crop ? `${crop.shortName} ${Math.round(tile.cropProgress)}%` : '休耕待播';
      if (tile.moisture < 32) {
        statusText = '急缺水！';
        statusClass = 'warn';
      } else if (tile.fertility < 45) {
        statusClass = 'warn';
      } else if (crop) {
        statusClass = 'good';
      }
      barsHtml = `
        <div class="tile-mini-bars">
          <div class="mini-bar-row"><span>地力</span><div class="mini-track"><div class="mini-fill fert" style="width:${Math.round(tile.fertility)}%"></div></div><span class="tabular">${Math.round(tile.fertility)}</span></div>
          <div class="mini-bar-row"><span>墒情</span><div class="mini-track"><div class="mini-fill water" style="width:${Math.round(tile.moisture)}%"></div></div><span class="tabular">${Math.round(tile.moisture)}</span></div>
        </div>`;
    } else if (tile.kind === 'livestock') {
      statusText = `积肥 ${Math.round(tile.manureProgress)}%`;
      statusClass = 'good';
    } else if (tile.kind === 'self_plot') {
      statusText = state.selfPlotPausedTerms > 0 ? '抗旱暂停' : `收菜 ${Math.round(tile.harvestProgress)}%`;
    } else if (tile.kind === 'canal') {
      statusText = '灌溉生效中';
      statusClass = 'good';
    } else if (tile.kind === 'research') {
      statusText = '可研良种';
      statusClass = 'good';
    } else if (tile.kind === 'outpost') {
      statusText = '连通公社';
      statusClass = 'good';
    } else if (tile.kind === 'granary') {
      statusText = `容量 ${state.grainCap}`;
    } else {
      statusText = `声望 ${state.reputation}`;
    }

    return `
      <div class="tile-card fog-${tile.fog} ${selected ? 'selected' : ''} ${isContestTarget ? 'contest-active' : ''}"
           id="tile-${tile.id}" data-action="select-tile" data-tile="${tile.id}" role="button" tabindex="0">
        <div class="tile-svg-wrap">
          ${renderTileSvg(tile, state)}
          <span class="tile-code-tag">${tile.id}</span>
          ${tile.maxWorkers > 0 && tile.fog !== 'shrouded'
            ? `<span class="tile-worker-tag tabular">${workers.length}/${tile.maxWorkers}人</span>`
            : ''}
          ${isContestTarget ? `<span class="tile-flag-tag">竞赛中</span>` : ''}
        </div>
        <div class="tile-head">
          <span class="tile-name">${tile.name}</span>
          <span class="tile-status-chip ${statusClass} tabular">${statusText}</span>
        </div>
        ${barsHtml}
      </div>
    `;
  }).join('');

  return `
    <section class="map-panel" aria-label="青禾村活态沙盘大地图">
      <div class="map-header">
        <div class="map-title">
          <span>红星三小队 · 活态地形沙盘（12节点）</span>
          ${contestTile ? `<span class="contest-banner">红旗竞赛：${contestTile.name}（余 ${state.contest.remainingTerms} 节气）</span>` : ''}
        </div>
        <div class="map-legend">
          <span>蓝边水带=已灌溉</span>
          <span>虚线=待开荒/未勘探</span>
        </div>
      </div>
      <div class="map-grid">${cards}</div>
    </section>
  `;
}

function renderDiaryPanel() {
  const tile = state.tiles.find((t) => t.id === state.selectedTileId) || state.tiles[0];
  const workers = getTileWorkers(state, tile.id);
  const unlockedCrops = getUnlockedCrops(state.techs);
  const term = getSolarTerm(state.termIndex);

  const kicker = tile.kind === 'livestock'
    ? '《饲养日志》 · 周老栓手记'
    : tile.fog === 'preview'
    ? '《勘探工程簿》 · 待建任务'
    : '《农活日记页》 · 实时地块';

  let bodyHtml = '';

  if (tile.fog === 'shrouded') {
    const cond = tile.requiresTile
      ? `需先疏通/解锁地图节点「${tile.requiresTile}」`
      : tile.requiresEvent
      ? '开垦至 3 块熟田或步入 1966 年惊蛰触发「修梯田运动」后显露轮廓'
      : `需累计拥有至少 ${tile.requiresUnlockedFields} 块已开垦熟田`;
    bodyHtml = `
      <div class="diary-section">
        <div class="section-label"><span>驱雾前置条件</span></div>
        <div class="stat-box">${cond}</div>
      </div>`;
  } else if (tile.fog === 'preview') {
    const pct = Math.round((tile.projectProgress / tile.projectRequired) * 100);
    bodyHtml = `
      <div class="diary-section">
        <div class="section-label"><span>${tile.projectName}</span><span class="tabular">${pct}%</span></div>
        <div class="mini-track" style="height:9px"><div class="mini-fill project" style="width:${pct}%"></div></div>
        <div class="stat-grid">
          <div class="stat-box"><div class="stat-box-head"><span>预计耗粮</span><span class="stat-box-val tabular">${tile.projectGrainCost} 斤</span></div></div>
          <div class="stat-box"><div class="stat-box-head"><span>落成变为</span><span class="stat-box-val">${tile.unlockTargetName.replace(/（.*）/, '')}</span></div></div>
        </div>
      </div>`;
  } else if (tile.kind === 'field') {
    const crop = tile.cropId ? CROPS[tile.cropId] : null;
    const cropButtons = unlockedCrops.map((c) => {
      const active = tile.cropId === c.id;
      return `
        <button class="crop-btn ${active ? 'active' : ''}" data-action="plant" data-tile="${tile.id}" data-crop="${c.id}">
          <span class="crop-btn-name">${c.shortName} ${active ? '· 生长中' : ''}</span>
          <span class="crop-btn-meta">产${c.baseYield}斤 | 地力${c.fertilityDelta > 0 ? '+' + c.fertilityDelta : c.fertilityDelta}</span>
        </button>`;
    }).join('');

    bodyHtml = `
      <div class="stat-grid">
        <div class="stat-box">
          <div class="stat-box-head"><span>土壤地力</span><span class="stat-box-val tabular">${Math.round(tile.fertility)}/100</span></div>
          <div class="mini-track"><div class="mini-fill fert" style="width:${Math.round(tile.fertility)}%"></div></div>
        </div>
        <div class="stat-box">
          <div class="stat-box-head"><span>土壤墒情 ${tile.irrigated ? '· 有水渠' : ''}</span><span class="stat-box-val tabular">${Math.round(tile.moisture)}/100</span></div>
          <div class="mini-track"><div class="mini-fill water" style="width:${Math.round(tile.moisture)}%"></div></div>
        </div>
      </div>

      <div class="diary-section">
        <div class="section-label">
          <span>当前作物：${crop ? crop.name : '休耕空地'}</span>
          <span class="tabular">${crop ? Math.round(tile.cropProgress) + '%' : '点击下方播种'}</span>
        </div>
        ${crop ? `<div class="mini-track" style="height:8px"><div class="mini-fill crop" style="width:${Math.round(tile.cropProgress)}%"></div></div>` : ''}
        <div class="crop-picker">${cropButtons}</div>
      </div>

      <div class="action-row">
        <button class="btn-green btn-sm" data-action="manure" data-tile="${tile.id}" ${state.manure < 1 ? 'disabled' : ''}>施农家肥 (+18地力 / 剩${state.manure})</button>
        <button class="btn-water btn-sm" data-action="water" data-tile="${tile.id}" ${workers.length === 0 ? 'disabled' : ''}>挑水灌溉 (+24墒情)</button>
      </div>`;
  } else if (tile.kind === 'livestock') {
    bodyHtml = `
      <div class="stat-grid">
        <div class="stat-box"><div class="stat-box-head"><span>老黄牛健康</span><span class="stat-box-val tabular">${tile.oxHealth}%</span></div></div>
        <div class="stat-box"><div class="stat-box-head"><span>沤肥进度</span><span class="stat-box-val tabular">${Math.round(tile.manureProgress)}%</span></div></div>
      </div>`;
  } else if (tile.kind === 'self_plot') {
    bodyHtml = `
      <div class="stat-box">
        <div class="stat-box-head"><span>自留地收成进度</span><span class="stat-box-val tabular">${Math.round(tile.harvestProgress)}%</span></div>
        <div class="mini-track"><div class="mini-fill crop" style="width:${Math.round(tile.harvestProgress)}%"></div></div>
      </div>`;
  } else if (tile.kind === 'research') {
    bodyHtml = `
      <div class="stat-box">育种棚已就绪！点击底栏「<strong>土法农技</strong>」标签，消耗口粮与工分研发矮秆小麦与三系杂交水稻。</div>`;
  } else if (tile.kind === 'hq') {
    bodyHtml = `
      <div class="stat-box">
        <strong>节气农谚（${term.name}）：</strong>${term.proverb}
      </div>
      <div class="action-row">
        <button class="btn-sm" data-action="toggle-autopause">事件自动暂停：${state.autoPause ? '开' : '关'}</button>
        <button class="btn-sm" data-action="reset">重新开局（1965）</button>
      </div>`;
  }

  // 劳力槽位分配模块（对所有可派工节点显示）
  let laborHtml = '';
  if (tile.fog !== 'shrouded' && tile.maxWorkers > 0) {
    const canContest = !state.contest.active && state.contest.cooldownTerms === 0 && workers.length > 0;
    const workerChips = workers.length > 0
      ? workers.map((w) => `
          <span class="worker-chip">
            <span>${w.name}（体${Math.round(w.stamina)}）</span>
            <button title="调回休整" data-action="unassign" data-villager="${w.id}">×</button>
          </span>`).join('')
      : `<span style="font-size:12px;color:var(--ink-muted)">暂未派驻社员</span>`;

    laborHtml = `
      <div class="diary-section" style="border-top:1px dashed var(--border-hairline);padding-top:10px;">
        <div class="section-label">
          <span>劳力派驻（工分池）</span>
          <span class="tabular">${workers.length} / ${tile.maxWorkers} 人</span>
        </div>
        <div class="assigned-list">${workerChips}</div>
        <div class="action-row">
          <button id="btn-quick-assign" class="btn-primary btn-sm" data-action="quick-assign" data-tile="${tile.id}" ${workers.length >= tile.maxWorkers ? 'disabled' : ''}>+ 速派闲置社员</button>
          <button class="btn-sm" data-action="quick-unassign" data-tile="${tile.id}" ${workers.length === 0 ? 'disabled' : ''}>- 调回最累一人</button>
          <button class="btn-sm" data-action="contest" data-tile="${tile.id}" ${canContest ? '' : 'disabled'}>
            ${state.contest.active && state.contest.targetTileId === tile.id ? '红旗竞赛进行中' : state.contest.cooldownTerms > 0 ? `竞赛冷却(${state.contest.cooldownTerms}节气)` : '插红旗 · 劳动竞赛'}
          </button>
        </div>
      </div>`;
  }

  return `
    <aside class="diary-panel" aria-label="地块农活日记与操作">
      <div class="diary-header">
        <div>
          <div class="diary-kicker">${kicker}</div>
          <h2 class="diary-title">${tile.id} · ${tile.name}</h2>
        </div>
        <span class="diary-stamp">${term.name}</span>
      </div>
      <div class="diary-quote">“${tile.diaryNote}”</div>
      ${bodyHtml}
      ${laborHtml}
    </aside>
  `;
}

function renderWorkbench() {
  let content = '';
  const selectedTile = state.tiles.find((t) => t.id === state.selectedTileId);

  if (activeTab === 'ledger') {
    const cards = state.villagers.map((v) => {
      const assigned = v.assignedTileId ? state.tiles.find((t) => t.id === v.assignedTileId) : null;
      const canAssignSelected = selectedTile && selectedTile.fog !== 'shrouded' && selectedTile.maxWorkers > 0 && v.sickTerms <= 0 && v.assignedTileId !== selectedTile.id;
      return `
        <div class="villager-card ${v.sickTerms > 0 ? 'sick' : ''}">
          <div class="v-head">
            <span class="v-name">${v.name}</span>
            <span class="v-role">${v.role} · 效${Math.round(v.efficiency * 100)}%</span>
          </div>
          <div class="mini-bar-row">
            <span>体力</span>
            <div class="mini-track"><div class="mini-fill ${v.stamina < 30 ? 'project' : 'crop'}" style="width:${Math.round(v.stamina)}%"></div></div>
            <span class="tabular">${Math.round(v.stamina)}</span>
          </div>
          <div class="v-meta">
            <span>${v.sickTerms > 0 ? '生病休养中' : assigned ? `在岗：${assigned.id} ${assigned.name.replace(/（.*）/, '')}` : '村口闲置休整'}</span>
            <span class="tabular">${Math.floor(v.workpoints)}分</span>
          </div>
          <div class="action-row">
            ${canAssignSelected ? `<button class="btn-sm" data-action="assign" data-villager="${v.id}" data-tile="${selectedTile.id}">派往 ${selectedTile.id}</button>` : ''}
            ${assigned ? `<button class="btn-sm" data-action="unassign" data-villager="${v.id}">调回休整</button>` : ''}
          </div>
        </div>`;
    }).join('');
    content = `<div class="villager-grid">${cards}</div>`;
  } else if (activeTab === 'contest') {
    const eligibleTiles = state.tiles.filter((t) => t.fog !== 'shrouded' && t.maxWorkers > 0 && getTileWorkers(state, t.id).length > 0);
    const canStart = !state.contest.active && state.contest.cooldownTerms === 0;
    const targetButtons = eligibleTiles.length > 0
      ? eligibleTiles.map((t) => `
          <button class="btn-primary btn-sm" data-action="contest" data-tile="${t.id}" ${canStart ? '' : 'disabled'}>
            向 ${t.id} ${t.name} 插红旗
          </button>`).join('')
      : `<span style="font-size:12px;color:var(--ink-muted)">请先向任意地块派驻社员，即可发起劳动竞赛。</span>`;

    content = `
      <div class="contest-layout">
        <div class="contest-box">
          <div class="section-label"><span>主动动员：全队劳动竞赛（方案 C）</span><span>${state.contest.active ? `进行中（余 ${state.contest.remainingTerms} 节气）` : state.contest.cooldownTerms > 0 ? `冷却中（余 ${state.contest.cooldownTerms} 节气）` : '就绪可发动'}</span></div>
          <div style="font-size:12.5px;color:var(--ink-secondary)">
            开启后，目标地块获得 <strong>作业效率 +35%、工分 +20%</strong>（持续 2 个节气），但参与社员体力消耗 +40%、全队口粮消耗 +15%。适合在<strong>芒种双抢、修梯田或抢修古渠</strong>时冲刺使用！
          </div>
          <div class="action-row">${targetButtons}</div>
        </div>
        <div class="contest-box">
          <div class="section-label"><span>赛季评比：流动红旗条件（秋分 / 大寒结算）</span><span>已获 ${state.redFlags} 面</span></div>
          <div style="font-size:12.5px;color:var(--ink-secondary);line-height:1.7">
            • 结算时集体存粮 ≥ 警戒线（${Math.floor(state.grain)} / ${state.grainWarningLine} 斤）<br/>
            • 本季累计集体工分 ≥ 160 分（当前 ${Math.floor(state.seasonWorkpoints)} 分）<br/>
            • 本季无社员因过度劳累病倒（${state.hadSickThisSeason ? '本季已有病倒记录' : '全员健康'}）<br/>
            <strong>奖励</strong>：士气 +12、声望 +8、获赠农家肥 +2 份，队部升起流动红旗！
          </div>
        </div>
      </div>`;
  } else if (activeTab === 'tech') {
    const cards = STAGE1_TECHS.map((tech) => {
      const done = hasTech(state, tech.id);
      const reqTile = tech.requiresTile ? state.tiles.find((t) => t.id === tech.requiresTile) : null;
      const tileOk = !reqTile || reqTile.fog === 'unlocked';
      const techOk = !tech.requiresTech || hasTech(state, tech.requiresTech);
      const canBuy = !done && tileOk && techOk && state.grain >= tech.costGrain && state.workpoints >= tech.costWorkpoints;
      const lockMsg = !tileOk
        ? `需先修缮 ${reqTile.id} ${reqTile.name}`
        : !techOk
        ? '需先完成前置良种/农具'
        : '';

      return `
        <div class="tech-card ${done ? 'done' : ''}">
          <div>
            <div class="tech-era">${tech.branch} · ${tech.eraHint}</div>
            <div class="tech-name">${tech.name}</div>
            <div class="tech-desc">${tech.effectText}</div>
          </div>
          <div class="tech-foot">
            <span class="tabular">${done ? '已掌握推广' : `耗粮 ${tech.costGrain}斤 · 工分 ${tech.costWorkpoints}`}</span>
            ${done
              ? `<span style="color:var(--crop-green);font-weight:700">✓ 已生效</span>`
              : `<button class="btn-primary btn-sm" data-action="tech" data-tech="${tech.id}" ${canBuy ? '' : 'disabled'}>${lockMsg || '立项攻关'}</button>`}
          </div>
        </div>`;
    }).join('');
    content = `<div class="tech-grid">${cards}</div>`;
  } else {
    const milestones = getMilestones(state);
    const mHtml = milestones.map((m) => `
      <div class="milestone-card ${m.done ? 'done' : ''}">
        <div style="font-weight:700;font-size:13px">${m.done ? '✓ ' : '○ '}${m.title}</div>
        <div style="font-size:12px;color:var(--ink-secondary);margin-top:3px">${m.detail}</div>
      </div>`).join('');

    const logs = state.chronicle.map((c) => `
      <div class="chronicle-item">
        <div class="chronicle-stamp">${c.stamp} · ${c.title}</div>
        <div>${c.text}</div>
      </div>`).join('');

    content = `
      <div class="section-label" style="margin-bottom:6px"><span>跃迁至第二阶段（1979 联产承包动员）四项里程碑</span></div>
      <div class="milestone-grid">${mHtml}</div>
      <div class="section-label" style="margin-bottom:6px"><span>青禾村志 · 生产队大事记</span></div>
      <div class="chronicle-list">${logs}</div>`;
  }

  return `
    <section class="workbench" aria-label="时代核心工作台">
      <nav class="workbench-tabs" role="tablist">
        <button id="tab-ledger" class="tab-btn ${activeTab === 'ledger' ? 'active' : ''}" data-action="tab" data-tab="ledger">生产大队账本（10人）</button>
        <button id="tab-contest" class="tab-btn ${activeTab === 'contest' ? 'active' : ''}" data-action="tab" data-tab="contest">劳动竞赛 & 流动红旗</button>
        <button id="tab-tech" class="tab-btn ${activeTab === 'tech' ? 'active' : ''}" data-action="tab" data-tab="tech">土法农技（${state.techs.length}/${STAGE1_TECHS.length}）</button>
        <button id="tab-chronicle" class="tab-btn ${activeTab === 'chronicle' ? 'active' : ''}" data-action="tab" data-tab="chronicle">青禾村志 & 跃迁里程碑</button>
      </nav>
      <div class="workbench-body">${content}</div>
    </section>
  `;
}

function renderModal() {
  if (!state.activeModal) return '';
  const { kind, payload } = state.activeModal;

  if (kind === 'event') {
    const ev = STAGE1_EVENTS[payload.eventId];
    const choices = ev.choices.map((c) => `
      <button class="choice-btn" data-action="resolve" data-choice="${c.id}">
        <span class="choice-label">${c.label}</span>
        <span class="choice-hint">${c.hint}</span>
      </button>`).join('');
    return `
      <div class="modal-backdrop" role="dialog" aria-modal="true">
        <div class="modal-sheet">
          <span class="modal-type">${ev.type}</span>
          <h2 class="modal-title">${ev.title}</h2>
          <div class="modal-speaker">汇报人：${ev.speaker}</div>
          <div class="modal-body">${ev.desc}</div>
          <div class="choice-list">${choices}</div>
        </div>
      </div>`;
  }

  if (kind === 'settlement') {
    return `
      <div class="modal-backdrop" role="dialog" aria-modal="true">
        <div class="modal-sheet">
          <span class="modal-type">${payload.year}年 · ${payload.termName}工分结算</span>
          <h2 class="modal-title">${payload.wonRedFlag ? '喜获「流动红旗」· 按工分粮！' : '生产大队季度工分盘点'}</h2>
          <div class="settlement-stats">
            <div class="stat-box"><div class="stat-box-head"><span>本季总收获</span><span class="stat-box-val tabular">${payload.seasonHarvested} 斤</span></div></div>
            <div class="stat-box"><div class="stat-box-head"><span>当前粮仓存粮</span><span class="stat-box-val tabular">${payload.currentGrain} 斤</span></div></div>
            <div class="stat-box"><div class="stat-box-head"><span>本季集体工分</span><span class="stat-box-val tabular">${payload.seasonWorkpoints} 分</span></div></div>
            <div class="stat-box"><div class="stat-box-head"><span>每10工分折余粮</span><span class="stat-box-val tabular">${payload.workpointValue} 斤</span></div></div>
          </div>
          <div class="modal-body">
            ${payload.wonRedFlag
              ? '全队口粮稳固、出勤整齐且无一人病倒，公社授予「流动红旗」一面！全队士气 +12、声望 +8，并获赠 2 份优质农家肥。'
              : '账本已核清，优先保障了社员基础口粮底线。下个周期保持存粮高于警戒线、多积工分并注意社员体力休整，力争流动红旗！'}
          </div>
          <button class="btn-primary" data-action="resolve" data-choice="ok">合上账本，继续生产</button>
        </div>
      </div>`;
  }

  if (kind === 'rescue') {
    return `
      <div class="modal-backdrop" role="dialog" aria-modal="true">
        <div class="modal-sheet">
          <span class="modal-type">软失败兜底机制</span>
          <h2 class="modal-title">上级紧急调拨「返销粮」</h2>
          <div class="modal-body">
            粮仓告罄，社员濒临断粮！公社紧急调拨 <strong>+${payload.grainAdded} 斤救命返销粮</strong> 渡过难关。<br/><br/>
            代价：集体声望 -${payload.reputationLost}，连续安全丰收记录归零，且接下来一年口粮指标上浮 15%。抓紧派人照看自留地、抢收小麦并疏通古渠，一定能翻盘！
          </div>
          <button class="btn-primary" data-action="resolve" data-choice="ok">领粮救荒，重整旗鼓</button>
        </div>
      </div>`;
  }

  if (kind === 'victory') {
    return `
      <div class="modal-backdrop" role="dialog" aria-modal="true">
        <div class="modal-sheet">
          <span class="modal-type">阶段跃迁 · 1978–1979 时代转折</span>
          <h2 class="modal-title">按下红手印 · 迈向联产承包新时代！</h2>
          <div class="settlement-stats">
            <div class="stat-box"><div class="stat-box-head"><span>历时年份</span><span class="stat-box-val tabular">${payload.yearsSpent} 年</span></div></div>
            <div class="stat-box"><div class="stat-box-head"><span>集体存粮</span><span class="stat-box-val tabular">${payload.grain} 斤</span></div></div>
            <div class="stat-box"><div class="stat-box-head"><span>流动红旗</span><span class="stat-box-val tabular">${payload.redFlags} 面</span></div></div>
            <div class="stat-box"><div class="stat-box-head"><span>杂交稻丰收</span><span class="stat-box-val tabular">${payload.hybridRiceHarvested} 季</span></div></div>
          </div>
          <div class="modal-body">
            老队长陈大柱合上泛黄的《生产大队账本》，看着新修通的古渠、梯田与金浪滚滚的杂交水稻，欣慰地把担子交给了儿子陈建国。<br/><br/>
            第一阶段 MVP 全部里程碑已达成！第二阶段（1980s 单干农户 · 统购公粮、自由市择时交易与冬暖大棚）即将开启。
          </div>
          <div class="action-row">
            <button class="btn-primary" data-action="resolve" data-choice="ok">继续留在第一阶段自由经营</button>
            <button data-action="reset">重新开局（1965 惊蛰）</button>
          </div>
        </div>
      </div>`;
  }

  return '';
}

function render() {
  const root = document.getElementById('app');
  if (!root) return;
  root.innerHTML = `
    ${renderTopBar()}
    ${renderGuideRibbon()}
    <main class="main-stage">
      ${renderMapPanel()}
      ${renderDiaryPanel()}
    </main>
    ${renderWorkbench()}
    ${renderModal()}
  `;
}

function handleAction(el) {
  const action = el.dataset.action;
  if (!action) return;

  switch (action) {
    case 'speed':
      setSpeed(Number(el.dataset.val));
      return;
    case 'select-tile':
      state.selectedTileId = el.dataset.tile;
      break;
    case 'tab':
      activeTab = el.dataset.tab;
      break;
    case 'quick-assign':
      quickAssignToTile(state, el.dataset.tile);
      break;
    case 'quick-unassign':
      quickUnassignFromTile(state, el.dataset.tile);
      break;
    case 'assign':
      assignVillager(state, el.dataset.villager, el.dataset.tile);
      break;
    case 'unassign':
      unassignVillager(state, el.dataset.villager);
      break;
    case 'plant':
      plantCrop(state, el.dataset.tile, el.dataset.crop);
      break;
    case 'manure':
      applyManure(state, el.dataset.tile);
      break;
    case 'water':
      emergencyWater(state, el.dataset.tile);
      break;
    case 'contest':
      startLaborContest(state, el.dataset.tile);
      break;
    case 'tech':
      researchTech(state, el.dataset.tech);
      break;
    case 'resolve':
      resolveEventChoice(state, el.dataset.choice);
      break;
    case 'toggle-autopause':
      state.autoPause = !state.autoPause;
      break;
    case 'reset':
      resetGame();
      return;
    default:
      return;
  }

  saveState();
  render();
}

document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-action]');
  if (target && !target.disabled) {
    handleAction(target);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.code === 'Space') {
    e.preventDefault();
    setSpeed(state.speed === 0 ? 1 : 0);
  } else if (e.key === '1') {
    setSpeed(1);
  } else if (e.key === '2') {
    setSpeed(2);
  }
});

render();
startLoop();
