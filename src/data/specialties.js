// 社员特长图鉴（1965–1978 江淮农村生产队语境）
// 每种特长：对口地块/行动、加成通道与基础值、图标颜色、一句人物化描述。
// 加成通道（channel）：
//   yield       —— 对口农田收成
//   build       —— 在建工程施工进度
//   manureRate  —— 集体畜圈沤肥速度
//   manureApply —— 施农家肥的地力提升
//   water       —— 组织挑水浇地的墒情提升
//   research    —— 赤脚农技站科研工分
//   harvestWp   —— 收获记工分（全队兼职，在队即生效）
//   spoilGuard  —— 盛夏粮仓受潮损耗减免（全队兼职，在队即生效）

import { VILLAGER_ROSTER } from './villagerRoster.js';

export const SPECIALTY_IDS = [
  'rice',
  'wheat',
  'plow',
  'manure',
  'water',
  'livestock',
  'scorer',
  'tech',
  'keeper',
  'veteran'
];

export const SPECIALTIES = {
  rice: {
    id: 'rice',
    name: '种稻能手',
    short: '稻',
    icon: '🌾',
    color: '#2f6a37',
    duty: '种水稻的熟田（常规稻、杂交稻）',
    effectLabel: '稻田收成',
    channels: { yield: 0.10 },
    match: { kinds: ['field'], fog: 'unlocked', crops: ['rice', 'hybrid_rice'] },
    desc: '赤脚下田一天能插两亩秧，行距株距比尺子量的还齐。'
  },
  wheat: {
    id: 'wheat',
    name: '麦田把式',
    short: '麦',
    icon: '🌿',
    color: '#c88c22',
    duty: '种小麦的熟田（冬小麦、矮秆麦）',
    effectLabel: '麦田收成',
    channels: { yield: 0.10 },
    match: { kinds: ['field'], fog: 'unlocked', crops: ['wheat', 'dwarf_wheat'] },
    desc: '看一眼麦穗就知道哪天开镰，割麦捆个子又快又紧。'
  },
  plow: {
    id: 'plow',
    name: '犁田好手',
    short: '犁',
    icon: '⛏',
    color: '#8a5830',
    duty: '开荒整地、在建工程',
    effectLabel: '施工进度',
    channels: { build: 0.15 },
    match: { fog: 'preview' },
    desc: '扶犁吆牛一条直线到头，开荒挖土方是全队的排头兵。'
  },
  manure: {
    id: 'manure',
    name: '积肥能手',
    short: '肥',
    icon: '🧺',
    color: '#6b4a2b',
    duty: '熟田施肥、畜圈沤肥',
    effectLabel: '施肥增地力 / 沤肥',
    channels: { manureApply: 0.30, manureRate: 0.15 },
    match: { kinds: ['field', 'livestock'], fog: 'unlocked' },
    desc: '天不亮就背着粪筐拾粪，沤的土杂肥又黑又匀。'
  },
  water: {
    id: 'water',
    name: '水利能手',
    short: '水',
    icon: '💧',
    color: '#1f617a',
    duty: '挑水浇地、疏渠修闸',
    effectLabel: '浇水墒情 / 水利施工',
    channels: { water: 0.35, build: 0.15 },
    match: { kinds: ['field'], fog: 'unlocked', orPreviewKinds: ['canal', 'well'] },
    desc: '哪条沟哪道坎闭着眼都摸得清，抗旱挑水一肩两桶不歇脚。'
  },
  livestock: {
    id: 'livestock',
    name: '饲养员',
    short: '牧',
    icon: '🐂',
    color: '#9a5b2e',
    duty: '集体畜圈喂牛养猪',
    effectLabel: '畜圈沤肥',
    channels: { manureRate: 0.30 },
    match: { kinds: ['livestock'], fog: 'unlocked' },
    desc: '半夜起来给老黄牛添草料，牛棚收拾得比自家灶屋还干净。'
  },
  scorer: {
    id: 'scorer',
    name: '记分员',
    short: '记',
    icon: '📒',
    color: '#b53126',
    duty: '大队部记工评分（兼职，在队即生效）',
    effectLabel: '收获记工分',
    channels: { harvestWp: 0.15 },
    teamWide: true,
    match: { kinds: ['hq'] },
    desc: '工分本记得一清二楚，评工记分谁都服气。'
  },
  tech: {
    id: 'tech',
    name: '农技员',
    short: '技',
    icon: '🔬',
    color: '#3d6f8f',
    duty: '赤脚农技站育种试验',
    effectLabel: '科研工分',
    channels: { research: 0.25 },
    match: { kinds: ['research'], fog: 'unlocked' },
    desc: '油灯下抄写育种笔记，试验田里一蹲就是大半天。'
  },
  keeper: {
    id: 'keeper',
    name: '保管员',
    short: '管',
    icon: '🔑',
    color: '#7d5936',
    duty: '集体粮仓翻晒防潮（兼职，在队即生效）',
    effectLabel: '粮仓受潮减损',
    channels: { spoilGuard: 0.40 },
    teamWide: true,
    match: { kinds: ['granary'] },
    desc: '仓门钥匙从不离身，一粒粮食都要记在账上。'
  },
  veteran: {
    id: 'veteran',
    name: '老把式',
    short: '老',
    icon: '🌟',
    color: '#5e4b8b',
    duty: '田间、畜圈、农技站、工地样样都行',
    effectLabel: '全能小幅加成',
    channels: { yield: 0.04, build: 0.05, manureRate: 0.05, research: 0.05 },
    match: { kinds: ['field', 'livestock', 'research', 'canal', 'outpost'], anyFog: true },
    desc: '庄稼活干了一辈子，看天看地看苗情，后生们遇事都来讨主意。'
  }
};

// 同一地块多名对口社员时，各通道加成叠加上限
export const CHANNEL_CAPS = {
  yield: 0.30,
  build: 0.45,
  manureRate: 0.60,
  manureApply: 0.60,
  water: 0.60,
  research: 0.60,
  harvestWp: 0.40,
  spoilGuard: 0.85
};

// 熟练度：1–5 星；升到下一星所需「对口节气」数递增
export const MAX_STARS = 5;
export const STAR_THRESHOLDS = [0, 3, 5, 8, 12]; // index = 当前星级：升至 stars+1 所需经验
export const STAR_BONUS_STEP = 0.12;
export const STAR_TITLES = ['', '新手', '熟手', '巧手', '好把式', '远近闻名'];

export function getSpecialtyDef(id) {
  return SPECIALTIES[id] || null;
}

export function getStarThreshold(stars) {
  const s = Math.max(1, Math.min(MAX_STARS, Math.floor(Number(stars) || 1)));
  if (s >= MAX_STARS) return Infinity;
  return STAR_THRESHOLDS[s];
}

export function hashSeed(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// —— 工种关键词优先（命中即定），否则按劳力档位 + 农具候选池 seeded 抽取 ——
const ROLE_RULES = [
  [/副队长/, 'scorer'],
  [/积肥/, 'manure'],
  [/粮仓|保管|看守|磨坊/, 'keeper'],
  [/记工|会计|记账|广播|供销|送信|教师/, 'scorer'],
  [/饲养|放牛|放羊|饲猪|养鸡|赶车|赶驴|养蜂|养蚕/, 'livestock'],
  [/水利|挑水|打井|水车|排灌|水泵|修渠|送水|渔/, 'water'],
  [/育秧|插秧|割稻|采莲/, 'rice'],
  [/麦|拾穗|晒谷|晒场|摘豆/, 'wheat'],
  [/犁|开荒|梯田|开山|采石|砌墙|砖窑|木工|修桥|铁匠|瓦匠|石匠|木匠|编筐/, 'plow'],
  [/农技|育种|良种|测土|植保|嫁接|气象|拖拉机|农机|测绘|护农|育苗/, 'tech'],
  [/老把式|老药农|老茶农|老菜农|护林/, 'veteran']
];

const TOOL_POOLS = {
  strong: {
    hoe: ['rice', 'wheat', 'plow', 'rice', 'wheat'],
    shovel: ['plow', 'water', 'plow'],
    sickle: ['wheat', 'rice', 'wheat'],
    bucket: ['water', 'livestock', 'rice'],
    basket: ['manure', 'wheat', 'keeper'],
    clipboard: ['scorer', 'tech']
  },
  half: {
    hoe: ['manure', 'rice'],
    shovel: ['plow', 'manure'],
    sickle: ['wheat', 'manure'],
    bucket: ['livestock', 'water'],
    basket: ['manure', 'keeper', 'rice'],
    clipboard: ['scorer']
  },
  tech: {
    hoe: ['tech', 'plow'],
    shovel: ['tech', 'plow'],
    sickle: ['tech', 'rice'],
    bucket: ['tech', 'water'],
    basket: ['scorer', 'keeper'],
    clipboard: ['tech', 'scorer', 'manure', 'tech']
  },
  elder: {
    hoe: ['veteran', 'veteran', 'manure'],
    shovel: ['veteran', 'plow'],
    sickle: ['veteran', 'wheat'],
    bucket: ['veteran', 'livestock', 'water'],
    basket: ['veteran', 'keeper', 'manure'],
    clipboard: ['veteran', 'scorer']
  }
};

export function getSpecialtyCandidates(entry) {
  const tier = (entry && entry.tier) || 'strong';
  const tool = (entry && entry.appearance && entry.appearance.tool) || 'hoe';
  const pools = TOOL_POOLS[tier] || TOOL_POOLS.strong;
  return pools[tool] || pools.hoe || ['veteran'];
}

export function mapRosterEntryToSpecialty(entry) {
  if (!entry) return 'veteran';
  const role = String(entry.role || '');
  for (const [re, id] of ROLE_RULES) {
    if (re.test(role)) {
      return id;
    }
  }
  const pool = getSpecialtyCandidates(entry);
  const seed = hashSeed(`specialty|${entry.rosterId || entry.name || ''}`);
  return pool[seed % pool.length];
}

// 120 人确定性主特长映射：rosterId -> specialtyId
export const ROSTER_SPECIALTY_MAP = Object.freeze(
  Object.fromEntries(VILLAGER_ROSTER.map((entry) => [entry.rosterId, mapRosterEntryToSpecialty(entry)]))
);

const ROSTER_BY_NAME = new Map(VILLAGER_ROSTER.map((c) => [c.name, c]));
const ROSTER_BY_ID = new Map(VILLAGER_ROSTER.map((c) => [c.rosterId, c]));

export function findRosterEntryForVillager(v) {
  if (!v) return null;
  if (v.rosterId && ROSTER_BY_ID.has(v.rosterId)) return ROSTER_BY_ID.get(v.rosterId);
  if (v.name && ROSTER_BY_NAME.has(v.name)) return ROSTER_BY_NAME.get(v.name);
  if (v.name) {
    const stripped = String(v.name).replace(/\d+$/, '');
    if (ROSTER_BY_NAME.has(stripped)) return ROSTER_BY_NAME.get(stripped);
  }
  return null;
}

export function getRosterDefaultSpecialtyId(entryOrVillager) {
  const entry = findRosterEntryForVillager(entryOrVillager) || entryOrVillager;
  if (entry && entry.rosterId && ROSTER_SPECIALTY_MAP[entry.rosterId]) {
    return ROSTER_SPECIALTY_MAP[entry.rosterId];
  }
  return mapRosterEntryToSpecialty(entry);
}

export function getSpecialtyDistribution() {
  const counts = Object.fromEntries(SPECIALTY_IDS.map((id) => [id, 0]));
  for (const id of Object.values(ROSTER_SPECIALTY_MAP)) {
    counts[id] = (counts[id] || 0) + 1;
  }
  return counts;
}
