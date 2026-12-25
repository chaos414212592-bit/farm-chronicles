// 12 格活态沙盘手绘感动态 SVG 生成器（暖黄赭石、水墨迷雾、古渠水流、作物生长阶段）

export function renderTileSvg(tile, state) {
  const isDrought = state.droughtActive;
  const isWinter = state.termIndex >= 18 || state.termIndex <= 1;

  // 1. 浓雾遮蔽态
  if (tile.fog === 'shrouded') {
    return `
      <svg viewBox="0 0 160 90" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id="fog-${tile.id}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#ded4be"/>
            <stop offset="100%" stop-color="#c9bc9f"/>
          </linearGradient>
        </defs>
        <rect width="160" height="90" fill="url(#fog-${tile.id})"/>
        <path d="M0 68 Q40 44 82 62 T160 56 L160 90 L0 90 Z" fill="#b7a789" opacity="0.5"/>
        <ellipse cx="42" cy="36" rx="34" ry="15" fill="#f5eedf" opacity="0.72"/>
        <ellipse cx="95" cy="46" rx="44" ry="17" fill="#f5eedf" opacity="0.68"/>
        <ellipse cx="132" cy="30" rx="28" ry="13" fill="#f5eedf" opacity="0.6"/>
        <text x="80" y="53" text-anchor="middle" font-size="12" fill="#6d5d47" font-family="serif" font-weight="700">迷雾未探</text>
      </svg>`;
  }

  // 2. 轮廓预览态（可派人开荒/修渠/修缮）
  if (tile.fog === 'preview') {
    const pct = Math.round((tile.projectProgress / tile.projectRequired) * 100);
    const motif = tile.kind === 'canal'
      ? `<path d="M12 68 Q60 40 148 56" fill="none" stroke="#8a7456" stroke-width="11" stroke-linecap="round" stroke-dasharray="6 4"/>`
      : tile.kind === 'research'
      ? `<rect x="52" y="36" width="56" height="32" rx="3" fill="none" stroke="#7d674a" stroke-width="2" stroke-dasharray="4 3"/>
         <path d="M46 38 L80 18 L114 38" fill="none" stroke="#7d674a" stroke-width="2" stroke-dasharray="4 3"/>`
      : tile.id === 'D1'
      ? `<path d="M14 74 Q80 54 146 72 M22 58 Q80 40 138 56 M32 42 Q80 28 128 40" fill="none" stroke="#846b4c" stroke-width="3" stroke-dasharray="5 3"/>`
      : `<circle cx="48" cy="54" r="14" fill="#9ea37d" opacity="0.55"/>
         <circle cx="76" cy="48" r="18" fill="#8b946a" opacity="0.55"/>
         <circle cx="108" cy="56" r="15" fill="#9ea37d" opacity="0.55"/>`;

    return `
      <svg viewBox="0 0 160 90" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect width="160" height="90" fill="#e6d9bd"/>
        <path d="M0 72 Q50 62 160 70 L160 90 L0 90 Z" fill="#d3c19e"/>
        ${motif}
        <ellipse cx="32" cy="24" rx="28" ry="11" fill="#faf4e6" opacity="0.58"/>
        <ellipse cx="128" cy="22" rx="30" ry="11" fill="#faf4e6" opacity="0.52"/>
        <rect x="26" y="71" width="108" height="7" rx="3.5" fill="#cbbba0"/>
        <rect x="26" y="71" width="${Math.round(1.08 * pct)}" height="7" rx="3.5" fill="#b87e22"/>
      </svg>`;
  }

  // 3. 已解锁地标：村口大队部
  if (tile.kind === 'hq') {
    const showRedFlag = state.redFlags > 0 || state.contest.active;
    return `
      <svg viewBox="0 0 160 90" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect width="160" height="90" fill="${isWinter ? '#e3e4df' : '#efe3c6'}"/>
        <rect x="0" y="64" width="160" height="26" fill="#d3be97"/>
        <rect x="34" y="40" width="72" height="28" fill="#f7efe0" stroke="#7c6548" stroke-width="1.5"/>
        <polygon points="28,42 70,18 112,42" fill="#a83b2e"/>
        <rect x="63" y="50" width="14" height="18" fill="#7c5636"/>
        <rect x="42" y="48" width="12" height="10" fill="#5e7f8c"/>
        <rect x="86" y="48" width="12" height="10" fill="#5e7f8c"/>
        <line x1="126" y1="16" x2="126" y2="68" stroke="#5a4734" stroke-width="2.5"/>
        ${showRedFlag
          ? `<path d="M127 18 Q140 22 152 19 L148 31 Q138 33 127 30 Z" fill="#b53429"/>`
          : `<circle cx="126" cy="16" r="2.5" fill="#8b7355"/>`}
        ${state.contest.active
          ? `<circle cx="70" cy="24" r="6" fill="none" stroke="#b53429" stroke-width="1.5" opacity="0.8"/>
             <circle cx="70" cy="24" r="11" fill="none" stroke="#b53429" stroke-width="1.2" opacity="0.45"/>`
          : ''}
      </svg>`;
  }

  // 4. 集体粮仓
  if (tile.kind === 'granary') {
    const fillRatio = Math.max(0.05, Math.min(1, state.grain / state.grainCap));
    const fillH = Math.round(fillRatio * 34);
    const low = state.grain < state.grainWarningLine;
    return `
      <svg viewBox="0 0 160 90" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect width="160" height="90" fill="#ede0c3"/>
        <rect x="0" y="68" width="160" height="22" fill="#ceb88f"/>
        <rect x="44" y="34" width="72" height="38" rx="3" fill="#e8d6b2" stroke="#7d6443" stroke-width="1.8"/>
        <rect x="46" y="${70 - fillH}" width="68" height="${fillH}" fill="${low ? '#cf624a' : '#d29c3a'}" opacity="0.82"/>
        <polygon points="36,36 80,14 124,36" fill="#8f5c34"/>
        <line x1="44" y1="62" x2="116" y2="62" stroke="#b53429" stroke-width="1.5" stroke-dasharray="3 2"/>
        <text x="80" y="57" text-anchor="middle" font-size="12" fill="#2a2016" font-weight="700">${Math.floor(state.grain)}斤</text>
      </svg>`;
  }

  // 5. 集体畜圈
  if (tile.kind === 'livestock') {
    return `
      <svg viewBox="0 0 160 90" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect width="160" height="90" fill="#e9ddc1"/>
        <rect x="0" y="60" width="160" height="30" fill="#c7ad80"/>
        <path d="M22 44 H138 M22 54 H138 M32 38 V66 M66 38 V66 M100 38 V66 M132 38 V66" stroke="#7c5b37" stroke-width="2.5"/>
        <ellipse cx="62" cy="55" rx="16" ry="10" fill="#9c6a3c"/>
        <circle cx="46" cy="50" r="6" fill="#9c6a3c"/>
        <path d="M42 46 Q38 41 44 43 M49 46 Q53 41 47 43" stroke="#f5ebd6" stroke-width="1.5" fill="none"/>
        <ellipse cx="106" cy="60" rx="11" ry="7" fill="#d99a8c"/>
        <ellipse cx="122" cy="63" rx="9" ry="6" fill="#d99a8c"/>
        <path d="M18 76 Q28 65 40 76 Z" fill="#6b5030"/>
      </svg>`;
  }

  // 6. 微型自留地
  if (tile.kind === 'self_plot') {
    return `
      <svg viewBox="0 0 160 90" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect width="160" height="90" fill="#e8e2c7"/>
        <rect x="20" y="24" width="120" height="52" rx="6" fill="#9e784c" stroke="#6f5333" stroke-width="2" stroke-dasharray="6 3"/>
        <g fill="#4d7e42">
          <circle cx="42" cy="40" r="7"/><circle cx="66" cy="40" r="7"/><circle cx="90" cy="40" r="7"/><circle cx="114" cy="40" r="7"/>
          <circle cx="42" cy="60" r="7"/><circle cx="66" cy="60" r="7"/><circle cx="90" cy="60" r="7"/><circle cx="114" cy="60" r="7"/>
        </g>
        <circle cx="90" cy="60" r="3" fill="#c94b34"/>
        <circle cx="114" cy="40" r="3" fill="#c94b34"/>
      </svg>`;
  }

  // 7. 已通水古渠
  if (tile.kind === 'canal') {
    return `
      <svg viewBox="0 0 160 90" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect width="160" height="90" fill="#dfdbc3"/>
        <path d="M0 64 Q55 34 160 52 L160 76 Q55 58 0 86 Z" fill="#3a7d96"/>
        <path d="M16 68 Q65 46 144 62" fill="none" stroke="#a6dce8" stroke-width="2.2" stroke-dasharray="10 7"/>
        <path d="M12 52 Q58 28 148 44" fill="none" stroke="#5b8447" stroke-width="4" opacity="0.7"/>
      </svg>`;
  }

  // 8. 赤脚农技试验田
  if (tile.kind === 'research') {
    return `
      <svg viewBox="0 0 160 90" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect width="160" height="90" fill="#e4e6d2"/>
        <rect x="0" y="64" width="160" height="26" fill="#6f8d58"/>
        <rect x="34" y="34" width="92" height="34" rx="4" fill="#f7f2e3" stroke="#476c45" stroke-width="1.8"/>
        <path d="M30 36 Q80 12 130 36 Z" fill="#5e8761"/>
        <line x1="64" y1="36" x2="64" y2="68" stroke="#c3ccb5" stroke-width="1.5"/>
        <line x1="96" y1="36" x2="96" y2="68" stroke="#c3ccb5" stroke-width="1.5"/>
        <text x="80" y="56" text-anchor="middle" font-size="11.5" fill="#2e5232" font-family="serif" font-weight="700">良种育苗棚</text>
      </svg>`;
  }

  // 9. 公社土路驿口
  if (tile.kind === 'outpost') {
    const hasWell = state.techs.includes('diesel_well');
    const hasTractor = state.techs.includes('tractor');
    return `
      <svg viewBox="0 0 160 90" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect width="160" height="90" fill="#e7dcc2"/>
        <path d="M0 72 Q70 54 160 60 L160 80 Q70 72 0 90 Z" fill="#bfa67e"/>
        <rect x="26" y="30" width="44" height="30" fill="#f4ebda" stroke="#7c6548" stroke-width="1.5"/>
        <polygon points="22,32 48,18 74,32" fill="#8b5a34"/>
        ${hasWell ? `<circle cx="106" cy="46" r="10" fill="#3a7d96" stroke="#244f60" stroke-width="2"/>` : ''}
        ${hasTractor ? `<rect x="122" y="42" width="22" height="14" rx="2" fill="#b53429"/><circle cx="127" cy="58" r="5" fill="#2a2016"/><circle cx="140" cy="58" r="6" fill="#2a2016"/>` : ''}
      </svg>`;
  }

  // 10. 已开垦熟田 / 水田 / 梯田
  const soilColor = tile.fertility >= 70
    ? '#7a5230'
    : tile.fertility >= 45
    ? '#9a7147'
    : '#bfa075';

  const cropFill = tile.cropId === 'wheat' || tile.cropId === 'dwarf_wheat'
    ? (tile.cropProgress >= 70 ? '#d29a2e' : '#658c44')
    : tile.cropId === 'soybean'
    ? '#5f9452'
    : tile.cropId === 'hybrid_rice'
    ? (tile.cropProgress >= 75 ? '#c79b2c' : '#3a7a38')
    : (tile.cropProgress >= 75 ? '#c89b38' : '#588a42');

  const sproutH = tile.cropId ? Math.max(5, Math.round((tile.cropProgress / 100) * 20)) : 0;
  let cropStalks = '';
  if (tile.cropId) {
    for (let row = 0; row < 3; row++) {
      const y = 36 + row * 19;
      for (let col = 0; col < 6; col++) {
        const x = 22 + col * 23 + (row % 2) * 5;
        cropStalks += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y - sproutH}" stroke="${cropFill}" stroke-width="3" stroke-linecap="round"/>`;
      }
    }
  }

  const terraceLines = tile.soilType === 'terrace'
    ? `<path d="M6 34 Q80 22 154 34 M6 54 Q80 42 154 54 M6 74 Q80 62 154 74" fill="none" stroke="#5d3f24" stroke-width="2" opacity="0.5"/>`
    : '';

  const waterStrip = tile.irrigated
    ? `<rect x="0" y="79" width="160" height="11" fill="#3a7d96" opacity="0.85"/>
       <line x1="12" y1="84" x2="148" y2="84" stroke="#a6dce8" stroke-width="1.5" stroke-dasharray="8 6"/>`
    : '';

  const droughtCracks = (tile.moisture < 30 || isDrought) && !tile.irrigated
    ? `<path d="M24 24 L36 34 L30 48 M112 28 L124 40 L118 54" stroke="#57391e" stroke-width="1.2" opacity="0.55" fill="none"/>`
    : '';

  return `
    <svg viewBox="0 0 160 90" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="160" height="90" fill="${soilColor}"/>
      <line x1="8" y1="36" x2="152" y2="36" stroke="rgba(42,32,22,0.22)" stroke-width="1.5"/>
      <line x1="8" y1="55" x2="152" y2="55" stroke="rgba(42,32,22,0.22)" stroke-width="1.5"/>
      <line x1="8" y1="74" x2="152" y2="74" stroke="rgba(42,32,22,0.22)" stroke-width="1.5"/>
      ${terraceLines}
      ${droughtCracks}
      ${cropStalks}
      ${waterStrip}
      ${!tile.cropId ? `<text x="80" y="50" text-anchor="middle" font-size="12" fill="#f7efe0" opacity="0.88" font-family="serif">休耕待播</text>` : ''}
    </svg>`;
}
