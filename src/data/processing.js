// 农村副业与深加工链数据目录（1965–1978 江淮生产队语境）
// 3 条核心加工配方（集体磨坊 / 土法榨油坊 / 竹编社）+ 1 条畜圈粪肥回田生态闭环说明

export const GOOD_IDS = ['flour', 'oil', 'baskets'];

export const PROCESSED_GOODS = {
  flour: {
    id: 'flour',
    name: '精面粉',
    unit: '斤',
    icon: 'grain',
    color: '#c88c22',
    sellWorkpointsPerUnit: 2.4,
    sellBatchSize: 10,
    sellReputationPerBatch: 1,
    grainExchangeRatio: 2.2,
    desc: '集体磨坊石磨细研的头道精白面粉。可随时按 1:2.2 兑回口粮应急，或由供销社统购换工分与声望。'
  },
  oil: {
    id: 'oil',
    name: '菜籽油',
    unit: '斤',
    icon: 'water-drop',
    color: '#9e6210',
    sellWorkpointsPerUnit: 5.5,
    sellBatchSize: 5,
    sellReputationPerBatch: 2,
    grainExchangeRatio: 0,
    desc: '土法木楔撞榨的江淮浓香菜籽油。供销社紧俏统购物资，售卖可获高额工分与声望。'
  },
  baskets: {
    id: 'baskets',
    name: '竹编箩筐',
    unit: '只',
    icon: 'manure',
    color: '#2f6a37',
    sellWorkpointsPerUnit: 4.5,
    sellBatchSize: 6,
    sellReputationPerBatch: 1,
    grainExchangeRatio: 0,
    bonusPerBasket: 0.01,
    maxHarvestBonus: 0.12,
    wearPerHarvest: 1,
    desc: '江淮青竹篾编结实箩筐。持有每只提供 +1% 全场收获加成（上限 +12%，收获时磨损 1 只），亦可售卖换工分。'
  }
};

export const WORKSHOP_KINDS = ['mill', 'oil_press', 'bamboo_shop'];

export const PROCESSING_RECIPES = {
  mill: {
    id: 'mill',
    buildingKind: 'mill',
    buildingName: '集体磨坊',
    name: '石磨磨面',
    inputs: { grain: 40 },
    output: { goodId: 'flour', amount: 25 },
    workRequired: 100,
    batchWorkpoints: 4,
    matchingSpecialties: ['wheat', 'keeper', 'veteran'],
    inputLabel: '余粮 40 斤',
    outputLabel: '精面粉 25 斤',
    usageLabel: '1 斤面粉可兑 2.2 斤口粮 / 供销社统购换工分与声望',
    note: '将丰收余粮进石磨细研成精面粉，既可作为高效备荒口粮储备（40 斤余粮磨成 25 斤面粉，兑回可得 55 斤口粮），也能售卖创收。'
  },
  oil_press: {
    id: 'oil_press',
    buildingKind: 'oil_press',
    buildingName: '土法榨油坊',
    name: '土法撞榨菜籽油',
    inputs: { grain: 35, manure: 1 },
    output: { goodId: 'oil', amount: 15 },
    workRequired: 120,
    batchWorkpoints: 6,
    matchingSpecialties: ['manure', 'tech', 'keeper', 'veteran'],
    inputLabel: '余粮 35 斤 + 农家肥 1 份',
    outputLabel: '菜籽油 15 斤',
    usageLabel: '供销社统购换高额工分 + 声望（每 5 斤声望 +2）',
    note: '选出饱实油料配以油料肥副产入木榨撞榨，出油金黄浓香，是公社供销社最抢手的副业硬通货。'
  },
  bamboo_shop: {
    id: 'bamboo_shop',
    buildingKind: 'bamboo_shop',
    buildingName: '竹编社',
    name: '青竹编箩筐',
    inputs: { workpoints: 12 },
    output: { goodId: 'baskets', amount: 6 },
    workRequired: 85,
    batchWorkpoints: 3,
    matchingSpecialties: ['plow', 'veteran'],
    inputLabel: '工分 12 分',
    outputLabel: '竹编箩筐 6 只',
    usageLabel: '持仓提升全场收获最高 +12%（12 只满额）或售卖换工分',
    note: '就地取材剖青竹篾编结实挑粮箩筐，抢收时少撒漏、省脚力，满持 12 只即可享 +12% 全场丰收加成。'
  }
};

// 完整农业—加工—肥田生态闭环说明（3 条加工链 + 1 条畜圈粪肥回田）
export const PROCESSING_CHAIN_LOOPS = [
  {
    id: 'mill_loop',
    title: '余粮 → 集体磨坊 → 精面粉',
    steps: ['熟田打粮', '集体磨坊（40 斤余粮）', '精面粉 25 斤', '1:2.2 兑回口粮 / 供销社统购'],
    kind: 'mill',
    highlight: '备荒增值 + 稳定创收'
  },
  {
    id: 'oil_loop',
    title: '余粮 + 农家肥 → 榨油坊 → 菜籽油',
    steps: ['余粮 35 斤 + 农家肥 1 份', '土法榨油坊撞榨', '菜籽油 15 斤', '供销社高额工分 + 声望'],
    kind: 'oil_press',
    highlight: '高附加值声望主引擎'
  },
  {
    id: 'bamboo_loop',
    title: '工分 → 竹编社 → 箩筐 → 反哺丰收',
    steps: ['工分 12 分', '竹编社编筐', '竹编箩筐 6 只', '全场收获最高 +12%（收获小耗）'],
    kind: 'bamboo_shop',
    highlight: '生产工具反哺全村粮食产量'
  },
  {
    id: 'livestock_manure_loop',
    title: '集体畜圈 → 农家肥 → 回田养地 / 供油坊',
    steps: ['集体畜圈养牛积肥', '产出农家肥', '施入熟田（地力 +18）或配油坊榨油', '稳产高产良性循环'],
    kind: 'livestock',
    highlight: '传统江淮种养结合生态闭环'
  }
];

export function getGoodDef(goodId) {
  return PROCESSED_GOODS[goodId] || null;
}

export function getRecipeDef(recipeId) {
  return PROCESSING_RECIPES[recipeId] || null;
}

export function getRecipeByBuildingKind(kind) {
  return PROCESSING_RECIPES[kind] || null;
}
