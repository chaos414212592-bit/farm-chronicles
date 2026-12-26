// 青禾村编年史 · 原创国风线条图标库（统一 viewBox="0 0 20 20"，零外部字体/CDN 依赖）

const SEASON_MAP = {
  春: 'spring',
  夏: 'summer',
  秋: 'autumn',
  冬: 'winter',
  spring: 'spring',
  summer: 'summer',
  autumn: 'autumn',
  winter: 'winter'
};

export function seasonKey(seasonCn) {
  return SEASON_MAP[seasonCn] || 'spring';
}

const ICONS = {
  // ===== 顶部栏：音频、倍速、四季、天气 =====
  'sound-on':
    '<path d="M3.5 8v4h3l4 3.2V4.8L6.5 8h-3z" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M13.4 7.4a3.8 3.8 0 0 1 0 5.2"/>' +
    '<path d="M15.6 5.2a6.8 6.8 0 0 1 0 9.6"/>',

  'sound-off':
    '<path d="M3.5 8v4h3l4 3.2V4.8L6.5 8h-3z" fill="currentColor" fill-opacity="0.12"/>' +
    '<path d="M13.5 7.5l4 5m0-5l-4 5"/>',

  pause:
    '<rect x="5" y="4" width="3.5" height="12" rx="1" fill="currentColor" fill-opacity="0.18"/>' +
    '<rect x="11.5" y="4" width="3.5" height="12" rx="1" fill="currentColor" fill-opacity="0.18"/>',

  play:
    '<path d="M6 4.4l10 5.6-10 5.6V4.4z" fill="currentColor" fill-opacity="0.18"/>',

  'speed-2x':
    '<path d="M3.5 5.2l5.8 4.8-5.8 4.8V5.2z" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M10.7 5.2l5.8 4.8-5.8 4.8V5.2z" fill="currentColor" fill-opacity="0.16"/>',

  'speed-4x':
    '<path d="M2.5 5.6l4.6 4.4-4.6 4.4"/>' +
    '<path d="M7.6 5.6l4.6 4.4-4.6 4.4"/>' +
    '<path d="M12.7 5.6l4.6 4.4-4.6 4.4"/>',

  'season-spring':
    '<path d="M10 17v-7.5"/>' +
    '<path d="M10 10.5C9.8 6.5 6.8 4.2 3.8 4.8c-.2 3.2 2.2 5.7 6.2 5.7z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M10 12.2c.3-3.6 3-5.8 6.2-5.2.1 3-2.1 5.2-6.2 5.2z" fill="currentColor" fill-opacity="0.14"/>' +
    '<path d="M6 17h8"/>',

  'season-summer':
    '<circle cx="10" cy="10" r="3.6" fill="currentColor" fill-opacity="0.2"/>' +
    '<path d="M10 2.5v2.2m0 10.6v2.2M2.5 10h2.2m10.6 0h2.2M4.7 4.7l1.6 1.6m7.4 7.4l1.6 1.6m0-10.6l-1.6 1.6m-7.4 7.4l-1.6 1.6"/>',

  'season-autumn':
    '<path d="M4.5 16.5C7 13.5 11.2 9 15.5 3.8"/>' +
    '<path d="M11 6.2c-.3-1.8.8-3 2.6-3.2-.1 1.8-1 2.9-2.6 3.2z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M8.5 9.2c-.3-1.8.8-3 2.6-3.2-.1 1.8-1 2.9-2.6 3.2z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M13.2 8.4c1.8-.2 3 .8 3.1 2.6-1.7.1-2.8-.8-3.1-2.6z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M10.4 11.4c1.8-.2 3 .8 3.1 2.6-1.7.1-2.8-.8-3.1-2.6z" fill="currentColor" fill-opacity="0.18"/>',

  'season-winter':
    '<path d="M10 2.5v15M3.5 6.2l13 7.6M16.5 6.2l-13 7.6"/>' +
    '<path d="M8.2 4.3L10 6l1.8-1.7M8.2 15.7L10 14l1.8 1.7"/>' +
    '<path d="M4.6 8.8l2.2-.5-.4-2.2M15.4 11.2l-2.2.5.4 2.2"/>' +
    '<path d="M15.4 8.8l-2.2-.5.4-2.2M4.6 11.2l2.2.5-.4 2.2"/>',

  'weather-sun':
    '<circle cx="10" cy="10" r="3.4" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M10 3v1.8m0 10.4V17M3 10h1.8m10.4 0H17M5.1 5.1l1.3 1.3m7.2 7.2l1.3 1.3m0-9.8l-1.3 1.3m-7.2 7.2l-1.3 1.3"/>',

  'weather-rain':
    '<path d="M5.5 11.5h9a3 3 0 0 0 .4-5.97A4.2 4.2 0 0 0 6.8 5.2a2.8 2.8 0 0 0-1.3 6.3z" fill="currentColor" fill-opacity="0.14"/>' +
    '<path d="M6.8 14l-1.1 2.8M10.3 14l-1.1 2.8M13.8 14l-1.1 2.8"/>',

  'weather-snow':
    '<path d="M5.5 11.5h9a3 3 0 0 0 .4-5.97A4.2 4.2 0 0 0 6.8 5.2a2.8 2.8 0 0 0-1.3 6.3z" fill="currentColor" fill-opacity="0.14"/>' +
    '<circle cx="6.8" cy="14.8" r="0.9" fill="currentColor" stroke="none"/>' +
    '<circle cx="10.2" cy="16.2" r="0.9" fill="currentColor" stroke="none"/>' +
    '<circle cx="13.5" cy="14.6" r="0.9" fill="currentColor" stroke="none"/>',

  'weather-drought':
    '<circle cx="10" cy="6.6" r="2.6" fill="currentColor" fill-opacity="0.22"/>' +
    '<path d="M10 2.2v1M5.6 6.6h-1.2m11.2 0h-1.2M6.8 3.6l-.8-.8m7.2.8l.8-.8"/>' +
    '<path d="M2.8 13.4h14.4"/>' +
    '<path d="M6.5 13.4l1.5 2-1 2.1M13 13.4l-1.4 2.2 1.2 1.9"/>',

  // ===== 资源条与核心荣誉 =====
  grain:
    '<path d="M10 17V4.5"/>' +
    '<path d="M10 6.5C8 6.2 6.8 5 7 3.2c1.8.2 3 1.4 3 3.3z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M10 6.5c2-.3 3.2-1.5 3-3.3-1.8.2-3 1.4-3 3.3z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M10 10.2C7.8 9.9 6.5 8.6 6.7 6.8c2 .2 3.3 1.5 3.3 3.4z" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M10 10.2c2.2-.3 3.5-1.6 3.3-3.4-2 .2-3.3 1.5-3.3 3.4z" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M10 13.8c-2-.3-3.2-1.5-3-3.2 1.8.2 3 1.4 3 3.2z" fill="currentColor" fill-opacity="0.14"/>' +
    '<path d="M10 13.8c2-.3 3.2-1.5 3-3.2-1.8.2-3 1.4-3 3.2z" fill="currentColor" fill-opacity="0.14"/>',

  workpoints:
    '<rect x="3.5" y="4" width="13" height="12" rx="1.8" fill="currentColor" fill-opacity="0.12"/>' +
    '<path d="M3.5 8.2h13M7.5 4v12M12.5 4v12"/>' +
    '<circle cx="7.5" cy="6.1" r="1" fill="currentColor" stroke="none"/>' +
    '<circle cx="12.5" cy="11.2" r="1" fill="currentColor" stroke="none"/>' +
    '<circle cx="7.5" cy="13.4" r="1" fill="currentColor" stroke="none"/>',

  manure:
    '<path d="M4.2 10.2h11.6l-1.5 5.6a1.4 1.4 0 0 1-1.35 1H7.05a1.4 1.4 0 0 1-1.35-1l-1.5-5.6z" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M5.5 10.2c.6-2.2 2.2-3.2 4.5-3.2s3.9 1 4.5 3.2"/>' +
    '<path d="M7.6 10.2l.7 6.4M12.4 10.2l-.7 6.4M5.4 13.4h9.2"/>' +
    '<path d="M8.5 5.2l.8-1.6M11.6 5.2l-.6-1.6"/>',

  morale:
    '<path d="M10 2.8l2 4.6 5 .5-3.8 3.3 1.1 4.9L10 13.5l-4.3 2.6 1.1-4.9L3 7.9l5-.5 2-4.6z" fill="currentColor" fill-opacity="0.18"/>',

  'red-flag':
    '<path d="M4.8 3v14.2"/>' +
    '<path d="M4.8 4.2c2.8-1.1 5.4.9 8.2-.2 1.1-.4 2-.5 2.7-.2v6.6c-.8-.3-1.7-.2-2.7.2-2.8 1.1-5.4-.9-8.2.2V4.2z" fill="currentColor" fill-opacity="0.22"/>',

  milestone:
    '<rect x="3.5" y="3.5" width="13" height="13" rx="2" fill="currentColor" fill-opacity="0.12"/>' +
    '<path d="M10 6.2l1.1 2.4 2.6.3-2 1.7.6 2.5L10 11.7l-2.3 1.4.6-2.5-2-1.7 2.6-.3L10 6.2z" fill="currentColor" fill-opacity="0.24"/>',

  // ===== 镜头、大拇指垫、导航 =====
  'cam-pan':
    '<path d="M10 3v14M3 10h14"/>' +
    '<path d="M7.6 5.4L10 3l2.4 2.4M7.6 14.6L10 17l2.4-2.4"/>' +
    '<path d="M5.4 7.6L3 10l2.4 2.4M14.6 7.6L17 10l-2.4 2.4"/>',

  'cam-orbit':
    '<path d="M15.8 7.2A6.5 6.5 0 1 0 16.4 11"/>' +
    '<path d="M13 7.4h3.2V4.2"/>' +
    '<circle cx="10" cy="10" r="1.8" fill="currentColor" fill-opacity="0.2"/>',

  'cam-rot-l':
    '<path d="M5.2 7.5A6 6 0 1 1 6 14.2"/>' +
    '<path d="M4.2 4.3v3.5h3.5"/>',

  'cam-rot-r':
    '<path d="M14.8 7.5A6 6 0 1 0 14 14.2"/>' +
    '<path d="M15.8 4.3v3.5h-3.5"/>',

  'cam-reset':
    '<circle cx="10" cy="10" r="4.5" fill="currentColor" fill-opacity="0.12"/>' +
    '<circle cx="10" cy="10" r="1.2" fill="currentColor" stroke="none"/>' +
    '<path d="M10 2.5v2.5m0 10v2.5M2.5 10H5m10 0h2.5"/>',

  'zoom-in':
    '<path d="M10 4.5v11M4.5 10h11"/>',

  'zoom-out':
    '<path d="M4.5 10h11"/>',

  'arrow-left':
    '<path d="M15.5 10h-11m0 0l4.5-4.5M4.5 10l4.5 4.5"/>',

  'arrow-right':
    '<path d="M4.5 10h11m0 0L11 5.5m4.5 4.5L11 14.5"/>',

  close:
    '<path d="M5.2 5.2l9.6 9.6m0-9.6l-9.6 9.6"/>',

  'chevron-down':
    '<path d="M5.2 7.6L10 12.6l4.8-5"/>',

  'chevron-up':
    '<path d="M5.2 12.4L10 7.4l4.8 5"/>',

  locate:
    '<path d="M10 17s5-4.6 5-8.5a5 5 0 1 0-10 0C5 12.4 10 17 10 17z" fill="currentColor" fill-opacity="0.16"/>' +
    '<circle cx="10" cy="8.5" r="1.8"/>',

  'enter-door':
    '<path d="M4.5 17V8.2a5.5 5.5 0 0 1 11 0V17" fill="currentColor" fill-opacity="0.12"/>' +
    '<path d="M3 17h14"/>' +
    '<path d="M8.5 11.5h4.2m0 0l-1.8-1.8m1.8 1.8l-1.8 1.8"/>',

  // ===== 底部 4-Tab Dock =====
  'tab-ledger':
    '<rect x="4" y="3.2" width="12" height="13.6" rx="1.6" fill="currentColor" fill-opacity="0.14"/>' +
    '<path d="M7 3.2v13.6M4 6.8h3M4 10h3M4 13.2h3"/>' +
    '<path d="M9.5 7.5h4M9.5 10.5h4M9.5 13.5h2.6"/>',

  'tab-contest':
    '<path d="M4.5 3v14"/>' +
    '<path d="M4.5 4.2l11.5 3.3-11.5 3.8V4.2z" fill="currentColor" fill-opacity="0.22"/>' +
    '<path d="M3 17h4"/>',

  'tab-tech':
    '<path d="M7.5 3.5h5M8.5 3.5v4l-3.6 6.2a1.8 1.8 0 0 0 1.55 2.7h7.1a1.8 1.8 0 0 0 1.55-2.7l-3.6-6.2v-4"/>' +
    '<path d="M6.4 12.2h7.2l1.3 2.2a1.2 1.2 0 0 1-1.05 1.8h-7.7a1.2 1.2 0 0 1-1.05-1.8l1.3-2.2z" fill="currentColor" fill-opacity="0.18"/>',

  'tab-chronicle':
    '<path d="M5.5 4.2h9a1.8 1.8 0 0 1 0 3.6h-1.2v8a1.8 1.8 0 0 1-1.8 1.8H5.5a1.8 1.8 0 0 1-1.8-1.8V6a1.8 1.8 0 0 1 1.8-1.8z" fill="currentColor" fill-opacity="0.14"/>' +
    '<path d="M6.6 8.5h4M6.6 11.5h4M6.6 14.5h2.4"/>' +
    '<path d="M13.3 7.8V6a1.8 1.8 0 0 1 1.8-1.8"/>',

  // ===== 快捷条 / 农田 / 详情操作 =====
  soil:
    '<path d="M3 11.5c2.2-1.2 4.4-1.2 7 0s4.8 1.2 7 0"/>' +
    '<path d="M3 15c2.2-1.2 4.4-1.2 7 0s4.8 1.2 7 0"/>' +
    '<path d="M4.2 8.2c2-1 4-1 5.8 0s3.8 1 5.8 0"/>' +
    '<circle cx="6.5" cy="5.2" r="0.9" fill="currentColor" stroke="none"/>' +
    '<circle cx="11" cy="4.4" r="0.9" fill="currentColor" stroke="none"/>' +
    '<circle cx="14.2" cy="5.6" r="0.8" fill="currentColor" stroke="none"/>',

  'water-drop':
    '<path d="M10 3.2C7.4 6.8 5.2 9.4 5.2 12a4.8 4.8 0 0 0 9.6 0c0-2.6-2.2-5.2-4.8-8.8z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M8.2 12.6a2 2 0 0 0 1.8 1.8"/>',

  'manure-apply':
    '<path d="M4 9.5h8.5l-1 4.2a1.2 1.2 0 0 1-1.15.9H6.15a1.2 1.2 0 0 1-1.15-.9L4 9.5z" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M5.2 9.5c.4-1.6 1.6-2.4 3-2.4s2.6.8 3 2.4"/>' +
    '<path d="M14.5 5.5v4.5m-2.2-2.2h4.4"/>' +
    '<circle cx="14.5" cy="14" r="0.9" fill="currentColor" stroke="none"/>' +
    '<circle cx="16.5" cy="15.8" r="0.8" fill="currentColor" stroke="none"/>',

  workers:
    '<circle cx="8" cy="6.6" r="2.4" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M3.5 16.2c.4-2.8 2.2-4.4 4.5-4.4s4.1 1.6 4.5 4.4"/>' +
    '<circle cx="14" cy="7.6" r="1.9" fill="currentColor" fill-opacity="0.12"/>' +
    '<path d="M13.2 12.2c1.8.3 3 1.6 3.4 4"/>',

  'fill-all':
    '<circle cx="7.5" cy="7" r="2.2" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M3.5 15.8c.4-2.4 1.9-3.8 4-3.8s3.6 1.4 4 3.8"/>' +
    '<path d="M14.5 5.5v6m-3-3h6"/>',

  upgrade:
    '<path d="M4 11.2L10 5.8l6 5.4"/>' +
    '<path d="M6.2 16v-5.2h7.6V16" fill="currentColor" fill-opacity="0.14"/>' +
    '<path d="M10 14.5V9.5m0 0l-1.8 1.8m1.8-1.8l1.8 1.8"/>',

  'tired-alert':
    '<path d="M10 3.2L2.8 15.8a1.2 1.2 0 0 0 1.05 1.8h12.3a1.2 1.2 0 0 0 1.05-1.8L10 3.2z" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M10 8v3.8"/>' +
    '<circle cx="10" cy="14.4" r="0.95" fill="currentColor" stroke="none"/>',

  detail:
    '<rect x="3.5" y="3.5" width="13" height="13" rx="2" fill="currentColor" fill-opacity="0.12"/>' +
    '<path d="M6.8 7.5h6.4M6.8 10.5h6.4M6.8 13.5h4"/>',

  ox:
    '<path d="M3.2 5.4c.5 2.4 2.2 3.6 4.2 3.4M16.8 5.4c-.5 2.4-2.2 3.6-4.2 3.4"/>' +
    '<path d="M6.2 8.8c0-1.4 1.6-2.2 3.8-2.2s3.8.8 3.8 2.2l-.7 5.2a2.2 2.2 0 0 1-2.18 1.9H9.08a2.2 2.2 0 0 1-2.18-1.9l-.7-5.2z" fill="currentColor" fill-opacity="0.16"/>' +
    '<circle cx="8.4" cy="10.4" r="0.7" fill="currentColor" stroke="none"/>' +
    '<circle cx="11.6" cy="10.4" r="0.7" fill="currentColor" stroke="none"/>' +
    '<path d="M8.5 13.8h3"/>',

  // ===== 作物图标（对应 CROPS IDs）=====
  'crop-wheat':
    '<path d="M10 17V4.2"/>' +
    '<path d="M10 7.4C7.8 7 6.8 5.6 7 4c1.8.3 3 1.6 3 3.4z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M10 7.4c2.2-.4 3.2-1.8 3-3.4-1.8.3-3 1.6-3 3.4z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M10 11.4c-2.2-.4-3.2-1.8-3-3.4 1.8.3 3 1.6 3 3.4z" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M10 11.4c2.2-.4 3.2-1.8 3-3.4-1.8.3-3 1.6-3 3.4z" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M7.2 15.6c.8-.9 1.7-1.4 2.8-1.4s2 .5 2.8 1.4"/>',

  'crop-dwarf_wheat':
    '<path d="M10 16.8V7.2"/>' +
    '<path d="M6.5 16.8h7"/>' +
    '<path d="M10 8.8c-2.6-.3-4-1.7-3.6-3.6 2.2.2 3.6 1.6 3.6 3.6z" fill="currentColor" fill-opacity="0.22"/>' +
    '<path d="M10 8.8c2.6-.3 4-1.7 3.6-3.6-2.2.2-3.6 1.6-3.6 3.6z" fill="currentColor" fill-opacity="0.22"/>' +
    '<path d="M10 12.6c-2.6-.3-4-1.7-3.6-3.4 2.2.2 3.6 1.5 3.6 3.4z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M10 12.6c2.6-.3 4-1.7 3.6-3.4-2.2.2-3.6 1.5-3.6 3.4z" fill="currentColor" fill-opacity="0.18"/>',

  'crop-rice':
    '<path d="M6.2 16.8c.2-6 2.8-10.8 7.6-12"/>' +
    '<path d="M13.8 4.8c2.2.4 3 2.4 2.2 4.6"/>' +
    '<circle cx="13.8" cy="7" r="1" fill="currentColor" stroke="none"/>' +
    '<circle cx="15.5" cy="9.4" r="1" fill="currentColor" stroke="none"/>' +
    '<circle cx="11.5" cy="6.6" r="1" fill="currentColor" stroke="none"/>' +
    '<path d="M6.6 13.8c-1.8-.8-2.8-2.2-3-4"/>',

  'crop-hybrid_rice':
    '<path d="M9.6 16.8c-.2-5.4-1.8-9.2-5.4-11.2"/>' +
    '<path d="M10.4 16.8c.2-5.8 2.2-10 6-11.6"/>' +
    '<circle cx="5.2" cy="7.6" r="1.05" fill="currentColor" stroke="none"/>' +
    '<circle cx="4.2" cy="10.2" r="1.05" fill="currentColor" stroke="none"/>' +
    '<circle cx="15.2" cy="7.4" r="1.05" fill="currentColor" stroke="none"/>' +
    '<circle cx="16.2" cy="10" r="1.05" fill="currentColor" stroke="none"/>' +
    '<circle cx="13.2" cy="5.8" r="1" fill="currentColor" stroke="none"/>' +
    '<path d="M7.5 16.8h5"/>',

  'crop-soybean':
    '<path d="M5 14.5C4.6 10.2 8.6 5.2 14.8 4.6c.4 4.8-3.4 9.8-9.8 9.9z" fill="currentColor" fill-opacity="0.16"/>' +
    '<circle cx="8" cy="12" r="1.15" fill="currentColor" stroke="none"/>' +
    '<circle cx="10.6" cy="9.6" r="1.15" fill="currentColor" stroke="none"/>' +
    '<circle cx="13" cy="7.2" r="1.05" fill="currentColor" stroke="none"/>' +
    '<path d="M12.5 14.5c1.5-1.2 3.2-1.4 4.5-.6-.6 1.8-2.2 2.6-4.5.6z" fill="currentColor" fill-opacity="0.16"/>',

  // ===== 社员劳力等级与状态 =====
  'tier-strong':
    '<path d="M10 3.2l2 4.3 4.7.5-3.5 3.1 1 4.6L10 13.3l-4.2 2.4 1-4.6-3.5-3.1 4.7-.5 2-4.3z" fill="currentColor" fill-opacity="0.22"/>',

  'tier-half':
    '<path d="M5.5 16.2l3.8-3.8"/>' +
    '<path d="M9.3 12.4c3.8-.6 6.2-3.4 5.7-7-2.6-.5-5.6 1.2-6.5 4.2" fill="currentColor" fill-opacity="0.16"/>',

  'tier-tech':
    '<path d="M3.5 6.2c2.2-.8 4.5-.6 6.5.8 2-1.4 4.3-1.6 6.5-.8v9.2c-2.2-.8-4.5-.6-6.5.8-2-1.4-4.3-1.6-6.5-.8V6.2z" fill="currentColor" fill-opacity="0.14"/>' +
    '<path d="M10 7v9.2"/>' +
    '<path d="M10 5V2.8"/>',

  'tier-elder':
    '<path d="M2.8 11.4L10 5.6l7.2 5.8c-2.2 1-4.6 1.4-7.2 1.4s-5-.4-7.2-1.4z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M7.5 12.8c.6 1.8 1.5 2.8 2.5 2.8s1.9-1 2.5-2.8"/>',

  'status-sick':
    '<rect x="3.5" y="3.5" width="13" height="13" rx="3" fill="currentColor" fill-opacity="0.14"/>' +
    '<path d="M10 6.5v7M6.5 10h7"/>',

  // ===== 科技树图标（严格匹配 STAGE1_TECHS[].icon）=====
  plow:
    '<path d="M3.5 6.5h3.5l3 6.5h6.5"/>' +
    '<path d="M11 13c1.6-1.8 3.6-2.5 5.5-2.2-1 2.4-2.8 3.8-5.5 4.2H7.2l2.8-2z" fill="currentColor" fill-opacity="0.18"/>' +
    '<circle cx="6.2" cy="14.2" r="1.8" fill="currentColor" fill-opacity="0.14"/>',

  granary:
    '<path d="M3.5 9.2L10 4l6.5 5.2H3.5z" fill="currentColor" fill-opacity="0.2"/>' +
    '<path d="M5 9.2V16h10V9.2" fill="currentColor" fill-opacity="0.12"/>' +
    '<path d="M3.2 16h13.6M8.2 16v-3.8a1.8 1.8 0 0 1 3.6 0V16"/>',

  wheat:
    '<path d="M10 17V4.2"/>' +
    '<path d="M10 7.4C7.8 7 6.8 5.6 7 4c1.8.3 3 1.6 3 3.4z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M10 7.4c2.2-.4 3.2-1.8 3-3.4-1.8.3-3 1.6-3 3.4z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M10 11.4c-2.2-.4-3.2-1.8-3-3.4 1.8.3 3 1.6 3 3.4z" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M10 11.4c2.2-.4 3.2-1.8 3-3.4-1.8.3-3 1.6-3 3.4z" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M7.2 15.6c.8-.9 1.7-1.4 2.8-1.4s2 .5 2.8 1.4"/>',

  rice:
    '<path d="M9.6 16.8c-.2-5.4-1.8-9.2-5.4-11.2"/>' +
    '<path d="M10.4 16.8c.2-5.8 2.2-10 6-11.6"/>' +
    '<circle cx="5.2" cy="7.6" r="1.05" fill="currentColor" stroke="none"/>' +
    '<circle cx="4.2" cy="10.2" r="1.05" fill="currentColor" stroke="none"/>' +
    '<circle cx="15.2" cy="7.4" r="1.05" fill="currentColor" stroke="none"/>' +
    '<circle cx="16.2" cy="10" r="1.05" fill="currentColor" stroke="none"/>' +
    '<path d="M7.5 16.8h5"/>',

  well:
    '<path d="M5 16.5V9.5h4.2v7" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M3.5 16.5h13"/>' +
    '<path d="M9.2 11h3.2c1.4 0 2.4.8 2.6 2.2"/>' +
    '<path d="M7.1 9.5V5.8h4.4"/>' +
    '<circle cx="15.2" cy="15.1" r="0.85" fill="currentColor" stroke="none"/>',

  tractor:
    '<rect x="7" y="6.8" width="7.2" height="4.8" rx="1.2" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M12.5 6.8V4.2h1.4"/>' +
    '<path d="M7 8.4L3.5 6.4m0 0h1.8"/>' +
    '<circle cx="10.2" cy="13.8" r="2.8" fill="currentColor" fill-opacity="0.14"/>' +
    '<circle cx="15.4" cy="14.6" r="1.6"/>',

  // ===== 弹窗、里程碑与编年史 =====
  'check-seal':
    '<rect x="3.2" y="3.2" width="13.6" height="13.6" rx="2.4" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M6.5 10.2l2.3 2.4 4.8-5.2"/>',

  'circle-open':
    '<circle cx="10" cy="10" r="5.6"/>',

  'dispatch-bell':
    '<path d="M4.2 8.4h2.8l6.8-3.8v10.8L7 11.6H4.2a1 1 0 0 1-1-1V9.4a1 1 0 0 1 1-1z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M6.4 11.6l1.1 4.2"/>' +
    '<path d="M16 7.8a3.2 3.2 0 0 1 0 4.4"/>',

  abacus:
    '<rect x="3.2" y="4" width="13.6" height="12" rx="1.6" fill="currentColor" fill-opacity="0.12"/>' +
    '<path d="M3.2 8h13.6M6.8 4v12M10 4v12M13.2 4v12"/>' +
    '<circle cx="6.8" cy="6" r="0.95" fill="currentColor" stroke="none"/>' +
    '<circle cx="10" cy="10.8" r="0.95" fill="currentColor" stroke="none"/>' +
    '<circle cx="13.2" cy="13.2" r="0.95" fill="currentColor" stroke="none"/>',

  'relief-sack':
    '<path d="M7.5 5.8L6.2 3.4h7.6l-1.3 2.4" fill="currentColor" fill-opacity="0.14"/>' +
    '<path d="M6.8 6.2h6.4c2 1.8 2.8 4.4 2.4 7.4a2.6 2.6 0 0 1-2.6 2.6H7a2.6 2.6 0 0 1-2.6-2.6c-.4-3 .4-5.6 2.4-7.4z" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M7.8 6.2h4.4M10 9.4v3.8M8.4 11.2h3.2"/>',

  'red-handprint':
    '<rect x="3" y="3" width="14" height="14" rx="2.6" fill="currentColor" fill-opacity="0.14"/>' +
    '<path d="M7.2 13.6c-.6-1.4-.4-3.8.6-5.2a3.2 3.2 0 0 1 5.2.6c.8 1.4.8 3.4 0 4.8"/>' +
    '<path d="M9.4 13.8c-.4-1-.3-2.6.4-3.4a1.4 1.4 0 0 1 2.2.4c.4.9.3 2.2-.2 3"/>' +
    '<path d="M10.4 11.4v1.4"/>',

  'speaker-badge':
    '<circle cx="10" cy="7.2" r="2.6" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M4.8 16c.6-2.8 2.6-4.2 5.2-4.2s4.6 1.4 5.2 4.2"/>' +
    '<rect x="2.8" y="2.8" width="14.4" height="14.4" rx="3" stroke-opacity="0.45"/>',

  // ===== 营造图鉴 / 自由摆放 / 搬迁拆除 / 新增村落建筑 =====
  'tab-build':
    '<path d="M4 16V4.2h3.2v8.6h8.8V16H4z" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M5.6 7h1.4M5.6 9.8h1.4M10.2 14.4v1.4M13 14.4v1.4"/>' +
    '<path d="M11.6 4.2l4.2 4.2-2.2 2.2-4.2-4.2 2.2-2.2z" fill="currentColor" fill-opacity="0.22"/>' +
    '<path d="M11.4 8.6l-2 2"/>',

  move:
    '<path d="M10 2.8v14.4M2.8 10h14.4"/>' +
    '<path d="M7.6 5.2L10 2.8l2.4 2.4M7.6 14.8L10 17.2l2.4-2.4"/>' +
    '<path d="M5.2 7.6L2.8 10l2.4 2.4M14.8 7.6L17.2 10l-2.4 2.4"/>' +
    '<rect x="8.2" y="8.2" width="3.6" height="3.6" rx="0.7" fill="currentColor" fill-opacity="0.22"/>',

  rotate:
    '<path d="M15.6 8.2A6 6 0 1 0 14.4 14"/>' +
    '<path d="M15.8 4.2v4.2h-4.2"/>' +
    '<rect x="7.8" y="7.8" width="4.4" height="4.4" rx="0.9" fill="currentColor" fill-opacity="0.18"/>',

  trash:
    '<path d="M4.2 6h11.6"/>' +
    '<path d="M7.8 6V4.2a1 1 0 0 1 1-1h2.4a1 1 0 0 1 1 1V6"/>' +
    '<path d="M5.6 6l.9 9.8a1.4 1.4 0 0 0 1.4 1.2h4.2a1.4 1.4 0 0 0 1.4-1.2L14.4 6" fill="currentColor" fill-opacity="0.14"/>' +
    '<path d="M8.4 9.2v4.8M11.6 9.2v4.8"/>',

  road:
    '<path d="M6.8 3.2L3.6 16.8h12.8L13.2 3.2H6.8z" fill="currentColor" fill-opacity="0.14"/>' +
    '<path d="M10 5.4v2.2M10 9.6v2.4M10 14v2"/>' +
    '<path d="M5.4 9.2h2.2M12.4 12.6h2.2"/>',

  dorm:
    '<path d="M2.8 9.6L10 4l7.2 5.6" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M4.5 9.6V16.4h11V9.6" fill="currentColor" fill-opacity="0.12"/>' +
    '<path d="M3 16.4h14"/>' +
    '<path d="M8.4 16.4v-4h3.2v4"/>' +
    '<rect x="5.8" y="11" width="1.6" height="1.8" rx="0.3" fill="currentColor" stroke="none"/>' +
    '<rect x="12.6" y="11" width="1.6" height="1.8" rx="0.3" fill="currentColor" stroke="none"/>',

  threshing:
    '<ellipse cx="10" cy="13.4" rx="6.8" ry="3.2" fill="currentColor" fill-opacity="0.14"/>' +
    '<rect x="6.6" y="6.8" width="6.8" height="4.4" rx="1.6" fill="currentColor" fill-opacity="0.22"/>' +
    '<path d="M10 4.4v9M13.4 9h2.8"/>',

  check:
    '<circle cx="10" cy="10" r="6.8" fill="currentColor" fill-opacity="0.14" stroke="none"/>' +
    '<path d="M5.2 10.4l3.2 3.4 6.6-7.2"/>',

  lock:
    '<rect x="4.8" y="9" width="10.4" height="7.4" rx="1.6" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M7 9V6.8a3 3 0 0 1 6 0V9"/>' +
    '<circle cx="10" cy="12.6" r="1" fill="currentColor" stroke="none"/>',

  hq:
    '<path d="M2.6 9.4L10 4l7.4 5.4" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M4.2 9.4V16.4h11.6V9.4" fill="currentColor" fill-opacity="0.12"/>' +
    '<path d="M2.8 16.4h14.4M8.4 16.4v-3.6h3.2v3.6"/>' +
    '<circle cx="10" cy="7.4" r="1.1" fill="currentColor" stroke="none"/>',

  canal:
    '<path d="M3 10.2h14v5.8H3z" fill="currentColor" fill-opacity="0.14"/>' +
    '<path d="M6.4 10.2V5.4h7.2v4.8" fill="currentColor" fill-opacity="0.18"/>' +
    '<path d="M10 5.4v4.8M4.5 13.4c1.8-.8 3.6-.8 5.5 0s3.7.8 5.5 0"/>'
};

const FALLBACK_BODY = '<circle cx="10" cy="10" r="2.2" fill="currentColor" stroke="none"/>';

export function icon(name, { size = 16, className = '' } = {}) {
  const body = ICONS[name] || FALLBACK_BODY;
  const cls = className ? `ui-ico ${className.trim()}` : 'ui-ico';
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export const ICON_NAMES = Object.keys(ICONS);
