// 手绘感江淮过渡带「青禾村（红星三小队）」整幅活态地形与建筑单位 SVG 大地图
import { CROPS } from '../data/crops.js';
import { getTileWorkers } from '../engine/simulation.js';

// 12 个建筑/地块节点在 960x540 村落沙盘上的自然坐标布局
const NODE_POS = {
  A1: { x: 145, y: 105 }, // 村口大队部
  A2: { x: 375, y: 98  }, // 集体粮仓
  A3: { x: 605, y: 102 }, // 集体畜圈
  D2: { x: 825, y: 112 }, // 赤脚农技试验田
  B1: { x: 165, y: 262 }, // 熟田一号
  B2: { x: 405, y: 248 }, // 熟田二号
  B3: { x: 642, y: 232 }, // 微型自留地
  C3: { x: 825, y: 288 }, // 东洼苇滩荒地
  C1: { x: 170, y: 425 }, // 西坡灌木荒地
  D1: { x: 398, y: 438 }, // 北岭山地陡坡/梯田
  C2: { x: 615, y: 378 }, // 淤塞古渠水闸
  D3: { x: 825, y: 438 }  // 公社土路驿口
};

function renderWorkerSprites(workers, x, y) {
  if (!workers.length) return '';
  return workers.slice(0, 4).map((w, i) => {
    const ox = x - 34 + i * 22;
    const oy = y + 18 + (i % 2) * 5;
    const hatColor = w.tier === 'tech' ? '#e6d4a8' : w.tier === 'elder' ? '#b89462' : '#d8b774';
    const coatColor = w.id === 'v1' ? '#4f6544' : w.tier === 'tech' ? '#3f6d82' : '#4a647a';
    return `
      <g class="worker-unit" transform="translate(${ox}, ${oy})">
        <ellipse cx="0" cy="11" rx="6" ry="2.5" fill="rgba(42,32,22,0.28)"/>
        <rect x="-4" y="1" width="8" height="9" rx="2.5" fill="${coatColor}" stroke="#2a2016" stroke-width="0.9"/>
        <circle cx="0" cy="-3" r="3.6" fill="#f1cfb0" stroke="#2a2016" stroke-width="0.8"/>
        <path d="M-7 -4 Q0 -10 7 -4 Z" fill="${hatColor}" stroke="#7c5d33" stroke-width="0.8"/>
      </g>`;
  }).join('');
}

function renderUnitArt(tile, state) {
  const isContest = state.contest.active && state.contest.targetTileId === tile.id;

  // 浓雾遮蔽态
  if (tile.fog === 'shrouded') {
    return `
      <g class="unit-fog-shrouded">
        <ellipse cx="0" cy="4" rx="74" ry="42" fill="#d9ceb5" stroke="#a69578" stroke-width="1.3" stroke-dasharray="5 4"/>
        <path d="M-46 18 Q-12 -10 24 14 T62 12 L62 28 L-46 28 Z" fill="#b7a789" opacity="0.48"/>
        <ellipse cx="-24" cy="-8" rx="34" ry="16" fill="#f6efe0" opacity="0.85"/>
        <ellipse cx="18" cy="2" rx="40" ry="18" fill="#f6efe0" opacity="0.82"/>
        <ellipse cx="32" cy="-14" rx="26" ry="13" fill="#faf4e6" opacity="0.78"/>
        <text x="0" y="6" text-anchor="middle" font-size="13" fill="#6d5d47" font-family="serif" font-weight="700">迷雾未探</text>
      </g>`;
  }

  // 轮廓预览态（可开荒/修渠/修缮工程）
  if (tile.fog === 'preview') {
    const pct = Math.round((tile.projectProgress / tile.projectRequired) * 100);
    let sketch = '';
    if (tile.kind === 'canal') {
      sketch = `
        <path d="M-58 14 Q0 -16 58 8" fill="none" stroke="#8a7253" stroke-width="14" stroke-linecap="round"/>
        <path d="M-58 14 Q0 -16 58 8" fill="none" stroke="#cbb897" stroke-width="8" stroke-linecap="round" stroke-dasharray="6 5"/>
        <rect x="-12" y="-12" width="24" height="22" rx="2" fill="#d7c7a7" stroke="#6f5a3e" stroke-width="1.6"/>
        <line x1="-12" y1="-2" x2="12" y2="-2" stroke="#6f5a3e" stroke-width="1.4"/>`;
    } else if (tile.kind === 'research') {
      sketch = `
        <rect x="-40" y="-12" width="80" height="34" rx="3" fill="#efe6d1" stroke="#6d7c58" stroke-width="1.8" stroke-dasharray="5 3"/>
        <path d="M-45 -10 L0 -32 L45 -10" fill="none" stroke="#6d7c58" stroke-width="2" stroke-dasharray="5 3"/>
        <text x="0" y="10" text-anchor="middle" font-size="11.5" fill="#5e6c4b" font-family="serif">待修育种棚</text>`;
    } else if (tile.id === 'D1') {
      sketch = `
        <path d="M-56 20 Q0 -4 56 18 M-48 4 Q0 -16 48 4 M-36 -12 Q0 -26 36 -12" fill="none" stroke="#846b4c" stroke-width="3.2" stroke-dasharray="6 3"/>`;
    } else if (tile.kind === 'outpost') {
      sketch = `
        <path d="M-56 18 Q0 4 56 12" fill="none" stroke="#a68d67" stroke-width="12" stroke-dasharray="7 4"/>
        <rect x="-24" y="-16" width="48" height="26" rx="2" fill="#efe6d1" stroke="#7c6548" stroke-width="1.6" stroke-dasharray="4 3"/>`;
    } else {
      sketch = `
        <ellipse cx="-24" cy="4" rx="20" ry="14" fill="#8b9669" opacity="0.72"/>
        <ellipse cx="6" cy="-4" rx="24" ry="16" fill="#788858" opacity="0.72"/>
        <ellipse cx="32" cy="6" rx="18" ry="13" fill="#929d70" opacity="0.72"/>
        <circle cx="-12" cy="14" r="6" fill="#9c8a72"/>
        <circle cx="22" cy="16" r="5" fill="#9c8a72"/>`;
    }
    return `
      <g class="unit-preview">
        <ellipse cx="0" cy="4" rx="74" ry="42" fill="#e9ddc3" stroke="#998464" stroke-width="1.5" stroke-dasharray="6 3"/>
        ${sketch}
        <ellipse cx="-38" cy="-22" rx="24" ry="9" fill="#faf4e6" opacity="0.7"/>
        <ellipse cx="38" cy="-20" rx="22" ry="9" fill="#faf4e6" opacity="0.65"/>
        <rect x="-46" y="24" width="92" height="7" rx="3.5" fill="#cbbba0"/>
        <rect x="-46" y="24" width="${Math.round(0.92 * pct)}" height="7" rx="3.5" fill="#b87e22"/>
      </g>`;
  }

  // ===== 已解锁建筑单位 =====

  // A1 村口大队部
  if (tile.kind === 'hq') {
    const showRedFlag = state.redFlags > 0 || state.contest.active;
    return `
      <g class="unit-building">
        <ellipse cx="0" cy="24" rx="72" ry="22" fill="#d5c19a" opacity="0.75"/>
        <!-- 院墙与红瓦砖房 -->
        <rect x="-48" y="-10" width="84" height="36" rx="2" fill="#f7efe0" stroke="#6f593f" stroke-width="1.8"/>
        <polygon points="-56,-8 -6,-36 44,-8" fill="#a83b2e" stroke="#79241b" stroke-width="1.5"/>
        <rect x="-46" y="-8" width="80" height="7" fill="#b53429" opacity="0.88"/>
        <text x="-6" y="-2" text-anchor="middle" font-size="7.2" fill="#fff6e6" font-weight="700">为人民服务 · 红星三队</text>
        <rect x="-14" y="6" width="16" height="20" fill="#7c5636" stroke="#4d3520" stroke-width="1"/>
        <rect x="-38" y="4" width="14" height="12" fill="#5e808f" stroke="#4d3520" stroke-width="1"/>
        <rect x="12" y="4" width="14" height="12" fill="#5e808f" stroke="#4d3520" stroke-width="1"/>
        <!-- 旗杆与流动红旗 -->
        <line x1="52" y1="-36" x2="52" y2="26" stroke="#53402d" stroke-width="2.6"/>
        <circle cx="52" cy="-37" r="2.6" fill="#c48a2c"/>
        ${showRedFlag
          ? `<path class="flag-wave" d="M53 -35 Q67 -30 80 -34 L76 -20 Q64 -17 53 -21 Z" fill="#b53429" stroke="#8a2219" stroke-width="0.8"/>`
          : ''}
        ${state.contest.active
          ? `<circle class="pulse-ring" cx="-6" cy="-36" r="9" fill="none" stroke="#b53429" stroke-width="1.8"/>
             <circle class="pulse-ring" cx="-6" cy="-36" r="16" fill="none" stroke="#b53429" stroke-width="1.2" opacity="0.55"/>`
          : ''}
      </g>`;
  }

  // A2 集体粮仓
  if (tile.kind === 'granary') {
    const fillRatio = Math.max(0.06, Math.min(1, state.grain / state.grainCap));
    const fillH = Math.round(fillRatio * 34);
    const low = state.grain < state.grainWarningLine;
    return `
      <g class="unit-building">
        <ellipse cx="0" cy="25" rx="68" ry="20" fill="#d5c19a" opacity="0.75"/>
        <!-- 双筒土坯粮仓 -->
        <rect x="-46" y="-12" width="54" height="40" rx="3" fill="#ebdbb9" stroke="#755c3d" stroke-width="1.8"/>
        <rect x="-44" y="${26 - fillH}" width="50" height="${fillH}" fill="${low ? '#cf624a' : '#d29c3a'}" opacity="0.85"/>
        <line x1="-46" y1="18" x2="8" y2="18" stroke="#b53429" stroke-width="1.6" stroke-dasharray="3 2"/>
        <polygon points="-53,-10 -19,-34 15,-10" fill="#8f5c34" stroke="#623d20" stroke-width="1.5"/>
        <!-- 侧副仓 -->
        <rect x="12" y="-2" width="34" height="30" rx="3" fill="#e5d3ad" stroke="#755c3d" stroke-width="1.6"/>
        <polygon points="8,0 29,-18 50,0" fill="#9c683d" stroke="#623d20" stroke-width="1.3"/>
        <text x="-19" y="11" text-anchor="middle" font-size="11.5" fill="#2a2016" font-weight="700">${Math.floor(state.grain)}斤</text>
      </g>`;
  }

  // A3 集体畜圈
  if (tile.kind === 'livestock') {
    return `
      <g class="unit-building">
        <ellipse cx="0" cy="24" rx="70" ry="21" fill="#cfb68a" opacity="0.8"/>
        <!-- 草棚顶 -->
        <polygon points="-56,-14 -24,-32 8,-14" fill="#a8804c" stroke="#74552f" stroke-width="1.4"/>
        <line x1="-48" y1="-14" x2="-48" y2="14" stroke="#74552f" stroke-width="2.4"/>
        <line x1="0" y1="-14" x2="0" y2="14" stroke="#74552f" stroke-width="2.4"/>
        <!-- 木栅栏 -->
        <path d="M-54 6 H56 M-54 16 H56 M-44 -2 V22 M-14 -2 V22 M16 -2 V22 M46 -2 V22" stroke="#7c5b37" stroke-width="2.2"/>
        <!-- 老黄牛 -->
        <ellipse cx="-20" cy="10" rx="16" ry="9.5" fill="#9c6a3c" stroke="#5f3f21" stroke-width="1"/>
        <circle cx="-36" cy="5" r="5.5" fill="#9c6a3c"/>
        <path d="M-40 1 Q-44 -4 -37 -1 M-32 1 Q-28 -4 -35 -1" stroke="#f5ebd6" stroke-width="1.4" fill="none"/>
        <!-- 两头猪 -->
        <ellipse cx="22" cy="13" rx="10" ry="6.5" fill="#dda092" stroke="#9e675a" stroke-width="0.9"/>
        <ellipse cx="38" cy="16" rx="8.5" ry="5.5" fill="#dda092" stroke="#9e675a" stroke-width="0.9"/>
        <!-- 沤肥堆 -->
        <path d="M-56 25 Q-44 12 -30 25 Z" fill="#5e4528"/>
      </g>`;
  }

  // B3 微型自留地
  if (tile.kind === 'self_plot') {
    return `
      <g class="unit-field">
        <polygon points="-58,-12 52,-18 62,22 -48,28" fill="#9c7549" stroke="#6c5030" stroke-width="2" stroke-dasharray="6 3"/>
        <g fill="#4d7e42">
          <circle cx="-30" cy="-2" r="7"/><circle cx="-6" cy="-4" r="7"/><circle cx="18" cy="-5" r="7"/><circle cx="40" cy="-6" r="6.5"/>
          <circle cx="-24" cy="14" r="7"/><circle cx="0" cy="13" r="7"/><circle cx="24" cy="12" r="7"/><circle cx="44" cy="11" r="6.5"/>
        </g>
        <circle cx="18" cy="12" r="2.8" fill="#c94b34"/>
        <circle cx="40" cy="-6" r="2.8" fill="#c94b34"/>
        <circle cx="-6" cy="13" r="2.8" fill="#e0a938"/>
      </g>`;
  }

  // C2 已通水古渠水闸
  if (tile.kind === 'canal') {
    return `
      <g class="unit-canal">
        <ellipse cx="0" cy="6" rx="70" ry="34" fill="#d9d5bc" opacity="0.65"/>
        <path d="M-66 18 Q0 -16 66 8" fill="none" stroke="#367a94" stroke-width="20" stroke-linecap="round"/>
        <path class="water-flow" d="M-62 18 Q0 -16 62 8" fill="none" stroke="#a6dce8" stroke-width="3" stroke-dasharray="10 8"/>
        <!-- 石拱水闸桥 -->
        <rect x="-18" y="-14" width="36" height="24" rx="3" fill="#c4b596" stroke="#5c4c38" stroke-width="1.8"/>
        <path d="M-10 10 Q0 -2 10 10" fill="#2c6378"/>
        <line x1="-18" y1="-4" x2="18" y2="-4" stroke="#5c4c38" stroke-width="1.5"/>
      </g>`;
  }

  // D2 赤脚农技试验田
  if (tile.kind === 'research') {
    return `
      <g class="unit-building">
        <ellipse cx="0" cy="24" rx="68" ry="20" fill="#c6cfad" opacity="0.8"/>
        <rect x="-46" y="-8" width="92" height="32" rx="4" fill="#f7f2e3" stroke="#456b43" stroke-width="1.8"/>
        <path d="M-50 -6 Q0 -34 50 -6 Z" fill="#5e8761" stroke="#3f6142" stroke-width="1.5"/>
        <line x1="-16" y1="-6" x2="-16" y2="24" stroke="#b9c7ac" stroke-width="1.5"/>
        <line x1="16" y1="-6" x2="16" y2="24" stroke="#b9c7ac" stroke-width="1.5"/>
        <text x="0" y="13" text-anchor="middle" font-size="11" fill="#2b4f2f" font-family="serif" font-weight="700">良种育苗棚</text>
      </g>`;
  }

  // D3 公社土路驿口
  if (tile.kind === 'outpost') {
    const hasWell = state.techs.includes('diesel_well');
    const hasTractor = state.techs.includes('tractor');
    return `
      <g class="unit-building">
        <ellipse cx="0" cy="22" rx="70" ry="20" fill="#ccb58d" opacity="0.8"/>
        <rect x="-46" y="-12" width="46" height="30" rx="2" fill="#f4ebda" stroke="#755c3d" stroke-width="1.7"/>
        <polygon points="-50,-10 -23,-28 4,-10" fill="#8b5a34"/>
        <rect x="-28" y="4" width="11" height="14" fill="#6d4c2f"/>
        <!-- 机井水塔 -->
        ${hasWell
          ? `<rect x="10" y="-16" width="18" height="24" rx="2" fill="#3a7d96" stroke="#224e5f" stroke-width="1.6"/>
             <line x1="14" y1="8" x2="12" y2="22" stroke="#4c3d2c" stroke-width="2"/>
             <line x1="24" y1="8" x2="26" y2="22" stroke="#4c3d2c" stroke-width="2"/>`
          : `<circle cx="22" cy="8" r="8" fill="#b49d78" stroke="#755c3d" stroke-width="1.2" stroke-dasharray="3 2"/>`}
        <!-- 东方红手扶拖拉机 -->
        ${hasTractor
          ? `<g transform="translate(38, 10)">
               <rect x="-12" y="-10" width="24" height="13" rx="2" fill="#b53429" stroke="#792018" stroke-width="1"/>
               <circle cx="-6" cy="5" r="5" fill="#2a2016"/><circle cx="7" cy="5" r="6" fill="#2a2016"/>
             </g>`
          : ''}
      </g>`;
  }

  // 已开垦熟田 / 水田 / 层叠梯田
  const soilColor = tile.soilType === 'paddy'
    ? '#5b7c68'
    : tile.fertility >= 70
    ? '#7a5230'
    : tile.fertility >= 45
    ? '#9a7147'
    : '#bfa075';

  const cropFill = tile.cropId === 'wheat' || tile.cropId === 'dwarf_wheat'
    ? (tile.cropProgress >= 70 ? '#d8a132' : '#658c44')
    : tile.cropId === 'soybean'
    ? '#5f9452'
    : tile.cropId === 'hybrid_rice'
    ? (tile.cropProgress >= 75 ? '#d4a32f' : '#327535')
    : (tile.cropProgress >= 75 ? '#c89b38' : '#588a42');

  const sproutH = tile.cropId ? Math.max(6, Math.round((tile.cropProgress / 100) * 19)) : 0;
  let stalks = '';
  if (tile.cropId) {
    for (let r = 0; r < 3; r++) {
      const y = -8 + r * 14;
      for (let c = 0; c < 6; c++) {
        const x = -46 + c * 18 + (r % 2) * 4;
        stalks += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y - sproutH}" stroke="${cropFill}" stroke-width="3" stroke-linecap="round"/>`;
      }
    }
  }

  const terraceRings = tile.soilType === 'terrace'
    ? `<path d="M-64 16 Q0 -2 64 16 M-56 2 Q0 -14 56 2 M-44 -12 Q0 -24 44 -12" fill="none" stroke="#56391f" stroke-width="2.2" opacity="0.58"/>`
    : '';

  const waterBorder = tile.irrigated
    ? `<path d="M-64 26 L56 22" stroke="#3a7d96" stroke-width="6" stroke-linecap="round"/>
       <path class="water-flow" d="M-60 26 L52 22" stroke="#a6dce8" stroke-width="2" stroke-dasharray="8 6"/>`
    : '';

  const droughtCrack = tile.moisture < 32 && !tile.irrigated
    ? `<path d="M-30 -10 L-18 2 L-24 14 M22 -6 L34 6 L26 16" stroke="#4f331a" stroke-width="1.4" opacity="0.65" fill="none"/>`
    : '';

  return `
    <g class="unit-field">
      <polygon points="-66,-22 58,-26 68,24 -56,28" fill="${soilColor}" stroke="#593f25" stroke-width="1.8"/>
      <line x1="-58" y1="-8" x2="58" y2="-11" stroke="rgba(42,32,22,0.2)" stroke-width="1.4"/>
      <line x1="-56" y1="6" x2="60" y2="3" stroke="rgba(42,32,22,0.2)" stroke-width="1.4"/>
      <line x1="-54" y1="20" x2="62" y2="17" stroke="rgba(42,32,22,0.2)" stroke-width="1.4"/>
      ${terraceRings}
      ${droughtCrack}
      ${stalks}
      ${waterBorder}
      ${!tile.cropId ? `<text x="2" y="6" text-anchor="middle" font-size="12" fill="#faf4e6" opacity="0.9" font-family="serif">休耕待播</text>` : ''}
      ${isContest ? `<path class="flag-wave" d="M44 -34 L62 -28 L44 -20 Z" fill="#b53429"/><line x1="44" y1="-34" x2="44" y2="-8" stroke="#4c3520" stroke-width="2"/>` : ''}
    </g>`;
}

function getShortStatus(tile, state) {
  if (tile.fog === 'shrouded') return '未勘探';
  if (tile.fog === 'preview') return `工程 ${Math.round((tile.projectProgress / tile.projectRequired) * 100)}%`;
  if (tile.kind === 'field') {
    if (tile.moisture < 32) return '急缺水!';
    const crop = tile.cropId ? CROPS[tile.cropId] : null;
    return crop ? `${crop.shortName} ${Math.round(tile.cropProgress)}%` : `地力${Math.round(tile.fertility)}`;
  }
  if (tile.kind === 'livestock') return `积肥 ${Math.round(tile.manureProgress)}%`;
  if (tile.kind === 'self_plot') return state.selfPlotPausedTerms > 0 ? '抗旱暂停' : `收菜 ${Math.round(tile.harvestProgress)}%`;
  if (tile.kind === 'canal') return '通水灌溉';
  if (tile.kind === 'research') return '良种研发';
  if (tile.kind === 'outpost') return '连通公社';
  if (tile.kind === 'granary') return `容量${state.grainCap}`;
  return `声望 ${state.reputation}`;
}

export function renderVillageMapSvg(state) {
  const canalOpen = state.tiles.some((t) => t.id === 'C2' && t.fog === 'unlocked');
  const isWinter = state.termIndex >= 18 || state.termIndex <= 1;
  const isRain = state.weather === '喜雨';
  const isDrought = state.droughtActive;

  // 环境背景色调随节气/天气微调
  const groundTop = isWinter ? '#e5e3d8' : isDrought ? '#ebd7b0' : '#eadbc0';
  const groundBot = isWinter ? '#d4d0c2' : isDrought ? '#dfc291' : '#d8c299';

  // 渲染 12 个可交互建筑与地块单位
  const nodesSvg = state.tiles.map((tile) => {
    const pos = NODE_POS[tile.id];
    const selected = state.selectedTileId === tile.id;
    const workers = getTileWorkers(state, tile.id);
    const shortName = tile.name.replace(/（.*）/, '');
    const status = getShortStatus(tile, state);
    const isWarn = tile.fog === 'unlocked' && tile.kind === 'field' && (tile.moisture < 32 || tile.fertility < 45);
    const isContest = state.contest.active && state.contest.targetTileId === tile.id;

    return `
      <g class="map-node ${selected ? 'is-selected' : ''} fog-${tile.fog}"
         id="tile-${tile.id}" data-action="select-tile" data-tile="${tile.id}"
         transform="translate(${pos.x}, ${pos.y})" role="button" tabindex="0">
        ${selected ? `<ellipse cx="0" cy="4" rx="82" ry="49" fill="rgba(181,52,41,0.09)" stroke="#b53429" stroke-width="2.5"/>` : ''}
        ${renderUnitArt(tile, state)}
        ${renderWorkerSprites(workers, 0, 0)}

        <!-- 编号角标 -->
        <g transform="translate(-66, -34)">
          <rect x="0" y="0" width="26" height="17" rx="4" fill="#faf4e6" stroke="#9f8b6d" stroke-width="1"/>
          <text x="13" y="12.5" text-anchor="middle" font-size="10.5" font-weight="700" fill="#5c4b39">${tile.id}</text>
        </g>

        <!-- 驻守人数角标 -->
        ${tile.maxWorkers > 0 && tile.fog !== 'shrouded' ? `
          <g transform="translate(28, -34)">
            <rect x="0" y="0" width="40" height="17" rx="8.5" fill="${workers.length > 0 ? '#2a2016' : '#8a7a64'}"/>
            <text x="20" y="12" text-anchor="middle" font-size="10.5" font-weight="700" fill="#faf4e6">${workers.length}/${tile.maxWorkers}人</text>
          </g>` : ''}

        <!-- 底部手写名牌 -->
        <g transform="translate(0, 44)">
          <rect x="-72" y="-11" width="144" height="22" rx="5"
                fill="${selected ? '#fff9ee' : 'rgba(250,244,230,0.94)'}"
                stroke="${selected ? '#b53429' : isContest ? '#b53429' : '#bda988'}" stroke-width="${selected ? 1.6 : 1}"/>
          <text x="-65" y="3.5" font-size="11.5" font-family="serif" font-weight="700" fill="#2a2016">${shortName}</text>
          <text x="65" y="3.5" text-anchor="end" font-size="10.5" font-weight="700" fill="${isWarn ? '#bd5422' : '#466f3d'}">${status}</text>
        </g>
      </g>`;
  }).join('');

  // 装饰性小树与天气粒子
  const trees = [
    [45, 75], [260, 62], [492, 65], [712, 68], [920, 175],
    [48, 338], [285, 345], [512, 185], [715, 355], [915, 365]
  ].map(([tx, ty]) => `
    <g transform="translate(${tx},${ty})" opacity="0.72">
      <line x1="0" y1="6" x2="0" y2="15" stroke="#6c5030" stroke-width="2.4"/>
      <circle cx="0" cy="0" r="10" fill="${isWinter ? '#9ca892' : '#6f8e56'}"/>
      <circle cx="-6" cy="4" r="7" fill="${isWinter ? '#8b9781' : '#5e7d47'}"/>
      <circle cx="6" cy="4" r="7" fill="${isWinter ? '#a8b39e' : '#7b9961'}"/>
    </g>`).join('');

  const weatherFx = isRain
    ? `<g stroke="#4b8399" stroke-width="1.3" opacity="0.38">
         <line x1="120" y1="20" x2="108" y2="55"/><line x1="290" y1="40" x2="278" y2="75"/>
         <line x1="480" y1="15" x2="468" y2="50"/><line x1="690" y1="35" x2="678" y2="70"/>
         <line x1="860" y1="25" x2="848" y2="60"/><line x1="210" y1="190" x2="198" y2="225"/>
         <line x1="560" y1="220" x2="548" y2="255"/><line x1="780" y1="200" x2="768" y2="235"/>
       </g>`
    : isWinter
    ? `<g fill="#ffffff" opacity="0.65">
         <circle cx="110" cy="45" r="2.5"/><circle cx="280" cy="95" r="2"/><circle cx="460" cy="40" r="2.8"/>
         <circle cx="670" cy="80" r="2.2"/><circle cx="880" cy="55" r="2.5"/><circle cx="340" cy="310" r="2.4"/>
         <circle cx="720" cy="390" r="2.2"/><circle cx="150" cy="490" r="2.6"/>
       </g>`
    : '';

  return `
    <svg class="village-map-svg" viewBox="0 0 960 520" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="青禾村红星三小队实景大地图">
      <defs>
        <linearGradient id="valley-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${groundTop}"/>
          <stop offset="100%" stop-color="${groundBot}"/>
        </linearGradient>
      </defs>

      <!-- 地形底图与等高线 -->
      <rect width="960" height="520" rx="10" fill="url(#valley-bg)"/>
      <path d="M0 70 Q240 28 480 56 T960 44 L960 0 L0 0 Z" fill="#cbb791" opacity="0.45"/>
      <path d="M0 475 Q220 432 450 472 T960 458 L960 520 L0 520 Z" fill="#c7b084" opacity="0.48"/>

      <!-- 村落黄土小路网络（连通大队部、粮仓、畜圈、农田与公社驿口） -->
      <path d="M145 130 Q260 156 375 130 T605 135 Q715 150 825 140" fill="none" stroke="#c7b086" stroke-width="18" stroke-linecap="round"/>
      <path d="M145 130 Q260 156 375 130 T605 135 Q715 150 825 140" fill="none" stroke="#e4d4b2" stroke-width="10" stroke-linecap="round" stroke-dasharray="1 0"/>
      <path d="M295 145 Q292 260 285 360 Q285 435 398 440 Q610 448 825 445" fill="none" stroke="#c7b086" stroke-width="14" stroke-linecap="round"/>
      <path d="M295 145 Q292 260 285 360 Q285 435 398 440 Q610 448 825 445" fill="none" stroke="#e4d4b2" stroke-width="8" stroke-linecap="round"/>

      <!-- 贯穿全村的古渠主干水道（通水后由干涸转为蓝色活水） -->
      <path d="M960 320 Q760 355 615 378 Q460 398 280 328 Q160 288 0 315"
            fill="none" stroke="${canalOpen ? '#3a7d96' : '#a79271'}" stroke-width="${canalOpen ? 16 : 12}" stroke-linecap="round" opacity="${canalOpen ? 0.85 : 0.55}"/>
      ${canalOpen
        ? `<path class="water-flow" d="M960 320 Q760 355 615 378 Q460 398 280 328 Q160 288 0 315"
                 fill="none" stroke="#a6dce8" stroke-width="3" stroke-dasharray="12 10"/>`
        : ''}

      <!-- 村落林木与手绘指南针 -->
      ${trees}
      <g transform="translate(918, 42)" opacity="0.65">
        <circle cx="0" cy="0" r="18" fill="#faf4e6" stroke="#8e795c" stroke-width="1.2"/>
        <polygon points="0,-13 4,0 0,3 -4,0" fill="#b53429"/>
        <polygon points="0,13 4,0 0,-3 -4,0" fill="#6f5a3e"/>
        <text x="0" y="-19" text-anchor="middle" font-size="9" fill="#6f5a3e" font-family="serif" font-weight="700">北</text>
      </g>

      <!-- 12 个建筑与农田交互节点 -->
      ${nodesSvg}

      <!-- 气象氛围层 -->
      ${weatherFx}
    </svg>
  `;
}
