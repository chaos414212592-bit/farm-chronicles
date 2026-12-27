// 公社任务板 · 订单模板（1965–1978 江淮农村：公粮、统购统销、支援兄弟队、战备粮、积肥、劳动竞赛……）
//
// 需求类型 req.kind：
//   grain        —— 从集体粮仓直接交付 N 斤口粮（交付时扣库存）
//   crop         —— 自挂单起收获指定作物累计 N 斤，且粮仓有 N 斤可交（交付时扣库存）
//   good         —— 交付集体工坊加工成品（精面粉/菜籽油/竹编箩筐，交付时扣 state.goods[goodId]，享 15%–30% 高奖溢价）
//   manure       —— 交付 N 份农家肥（扣库存）
//   workpoints   —— 出义务工，折合 N 工分（扣集体工分）
//   field_yield  —— 劳动竞赛指标：自挂单起任意一块田单季收获 ≥ N 斤（不扣库存）
//   sown_fields  —— 同时有 N 块已落成田地在种庄稼（不扣库存）
//   fertility    —— 任意一块田地力达到 N（不扣库存）
//
// 数量 = base × 年份系数 × 人口系数（取整到 step），奖励按 rewardPer 折算，最后再乘声望档位系数。

export const ORDER_TEMPLATES = [
  {
    id: 'summer_levy_wheat',
    title: '交夏征公粮 · 小麦',
    issuer: '公社粮管所',
    text: '夏粮入库，颗粒归公。粮管所通知本队按任务交售新麦，过秤记账、开具收据。',
    req: { kind: 'crop', cropIds: ['wheat', 'dwarf_wheat'], base: 150, step: 10 },
    reward: { workpoints: 0.28, reputation: 3 },
    terms: [6, 7, 8, 9, 10, 11],
    duration: [4, 6],
    weight: 3
  },
  {
    id: 'autumn_levy_rice',
    title: '交秋征公粮 · 稻谷',
    issuer: '公社粮管所',
    text: '秋收稻谷晒干扬净，送到粮站“爱国粮”大秤上。完成征购任务，队里脸上有光。',
    req: { kind: 'crop', cropIds: ['rice', 'hybrid_rice'], base: 180, step: 10 },
    reward: { workpoints: 0.28, reputation: 3 },
    terms: [10, 11, 12, 13, 14, 15, 16, 17],
    duration: [4, 6],
    weight: 3
  },
  {
    id: 'coop_soybean',
    title: '统购统销 · 供销社收购大豆',
    issuer: '公社供销合作社',
    text: '供销社按统购价收购黄豆，榨油、做豆腐供应城镇。交售后按价折记工分。',
    req: { kind: 'crop', cropIds: ['soybean'], base: 90, step: 10 },
    reward: { workpoints: 0.42, reputation: 2 },
    duration: [3, 6],
    weight: 2
  },
  {
    id: 'hybrid_seed_county',
    title: '制种上交 · 县良种场杂交稻种',
    issuer: '县农业局良种场',
    text: '三系杂交稻制种成功的消息传到县里，良种场点名要本队上交一批稻种推广全县。',
    req: { kind: 'crop', cropIds: ['hybrid_rice'], base: 160, step: 10 },
    reward: { workpoints: 0.4, reputation: 4 },
    requiresTech: 'hybrid_rice',
    duration: [4, 6],
    weight: 2
  },
  {
    id: 'dwarf_wheat_seed',
    title: '良种繁育 · 矮秆麦种外调',
    issuer: '地区农科所',
    text: '矮秆抗倒伏小麦在本队试种成功，农科所请队里留足种子后外调一批给兄弟公社。',
    req: { kind: 'crop', cropIds: ['dwarf_wheat'], base: 140, step: 10 },
    reward: { workpoints: 0.36, reputation: 3 },
    requiresTech: 'dwarf_wheat',
    duration: [4, 6],
    weight: 2
  },
  {
    id: 'aid_brother_team',
    title: '支援兄弟生产队 · 救急口粮',
    issuer: '红星大队部',
    text: '邻队遭了雹灾，青黄不接。大队号召“一方有难，八方支援”，请本队匀出一批口粮。',
    req: { kind: 'grain', base: 70, step: 10 },
    reward: { workpoints: 0.22, reputation: 3 },
    duration: [2, 4],
    weight: 3
  },
  {
    id: 'war_reserve_grain',
    title: '战备储备粮 · 深挖洞广积粮',
    issuer: '公社人民武装部',
    text: '“深挖洞，广积粮，不称霸。”公社要求各队上缴一批战备储备粮，封存入国家粮库。',
    req: { kind: 'grain', base: 120, step: 10 },
    reward: { workpoints: 0.22, reputation: 4 },
    minYear: 1969,
    duration: [4, 6],
    weight: 2
  },
  {
    id: 'army_support',
    title: '拥军优属 · 慰问驻军',
    issuer: '红星大队部',
    text: '八一前后，队里挑上新粮、挎着鸡蛋篮子去慰问驻地解放军，军民鱼水情深。',
    req: { kind: 'grain', base: 45, step: 5 },
    reward: { workpoints: 0.28, reputation: 2 },
    terms: [11, 12, 13, 22, 23, 0],
    duration: [2, 3],
    weight: 2
  },
  {
    id: 'spring_manure',
    title: '春耕备肥 · 积肥送肥',
    issuer: '公社农技站',
    text: '“庄稼一枝花，全靠肥当家。”春耕在即，请各队把沤好的农家肥挑到公社示范田。',
    req: { kind: 'manure', base: 2, step: 1 },
    reward: { workpoints: 12, grain: 12, reputation: 2 },
    terms: [22, 23, 0, 1, 2, 3, 4],
    duration: [3, 5],
    weight: 3
  },
  {
    id: 'pig_manure_drive',
    title: '一猪一亩 · 积肥竞赛',
    issuer: '红星大队部',
    text: '大队开展“一人一猪、一亩一猪”积肥运动，各队比一比谁送的农家肥多。',
    req: { kind: 'manure', base: 3, step: 1 },
    reward: { workpoints: 14, grain: 12, reputation: 2 },
    duration: [4, 6],
    weight: 1
  },
  {
    id: 'commune_waterworks',
    title: '公社水利工地 · 出义务工',
    issuer: '公社水利指挥部',
    text: '公社大会战开挖干渠，各队抽调劳力上工地。队里按工分出义务工，指挥部拨回口粮补助。',
    req: { kind: 'workpoints', base: 60, step: 10 },
    reward: { grain: 0.85, reputation: 3 },
    duration: [3, 5],
    weight: 2
  },
  {
    id: 'dazhai_winter_works',
    title: '农业学大寨 · 冬修水利',
    issuer: '县革委会生产指挥组',
    text: '冬闲变冬忙！学大寨、赶昔阳，各队冬季抽劳力修塘筑坝，开春受益。',
    req: { kind: 'workpoints', base: 80, step: 10 },
    reward: { grain: 0.8, reputation: 4 },
    terms: [17, 18, 19, 20, 21, 22],
    minYear: 1966,
    duration: [3, 5],
    weight: 3
  },
  {
    id: 'contest_field_yield',
    title: '劳动竞赛指标 · 高产田',
    issuer: '公社生产竞赛办公室',
    text: '公社评比“高产卫星田”：任意一块田单季收获达到指标，就给队里记上一功。',
    req: { kind: 'field_yield', base: 360, step: 10, popScale: false },
    reward: { workpoints: 24, reputation: 3 },
    duration: [4, 6],
    weight: 1.5
  },
  {
    id: 'spring_sowing_rush',
    title: '抢季节 · 春播下种',
    issuer: '红星大队部',
    text: '“清明前后，种瓜点豆。”大队要求各队不误农时，田里一块不空。',
    req: { kind: 'sown_fields', base: 2, step: 1, popScale: false, yearScale: false, fieldScale: true },
    reward: { workpoints: 16, grain: 14, reputation: 2 },
    terms: [2, 3, 4, 5, 6, 7, 8],
    duration: [2, 4],
    weight: 1.2
  },
  {
    id: 'model_test_field',
    title: '科学种田 · 样板田地力达标',
    issuer: '公社农技站',
    text: '农技站要在本队挑一块样板田，请把地力养到标准，好让各队来参观学习。',
    req: { kind: 'fertility', base: 78, step: 1, popScale: false, yearScale: false, cap: 95 },
    reward: { workpoints: 14, reputation: 2 },
    duration: [3, 6],
    weight: 1.2
  },
  // ===== 集体工坊精加工高奖任务单（需先落成对应工坊，较直接供销社统购享 20%–28% 溢价） =====
  {
    id: 'county_coop_flour',
    title: '县供销社调拨 · 精面粉',
    issuer: '县供销合作社',
    text: '县城粮店调拨石磨头道精白面粉，供销社按精加工优价结算，工分与声望均高于常规统购。',
    req: { kind: 'good', goodId: 'flour', base: 25, perPop: 1.5, step: 5, yearRate: 0.04 },
    requiresKind: 'mill',
    reward: { premium: 1.24, repPremium: 1.24 },
    featuredTag: '精加工高奖单',
    duration: [3, 5],
    weight: 2.5
  },
  {
    id: 'commune_canteen_flour',
    title: '公社食堂细粮供应 · 精面粉',
    issuer: '红星公社机关食堂',
    text: '农忙会战期间公社食堂加餐蒸白面馒头，特向磨坊队定购精面粉并按高奖单记功。',
    req: { kind: 'good', goodId: 'flour', base: 20, perPop: 1.5, step: 5, yearRate: 0.04 },
    requiresKind: 'mill',
    reward: { premium: 1.2, repPremium: 1.22 },
    featuredTag: '精加工高奖单',
    terms: [4, 5, 6, 7, 8, 9, 10, 11, 14, 15, 16, 17],
    duration: [3, 5],
    weight: 2.2
  },
  {
    id: 'coop_rapeseed_oil',
    title: '供销社统购急单 · 菜籽油',
    issuer: '公社供销合作社',
    text: '土法木榨浓香菜籽油供不应求，供销社下达优价急购指标，按高奖标准核发工分与红旗声望。',
    req: { kind: 'good', goodId: 'oil', base: 15, perPop: 1, step: 5, yearRate: 0.04 },
    requiresKind: 'oil_press',
    reward: { premium: 1.22, repPremium: 1.22 },
    featuredTag: '精加工高奖单',
    duration: [3, 6],
    weight: 2.5
  },
  {
    id: 'festival_oil_supply',
    title: '节庆保供 · 食用菜籽油',
    issuer: '县商业局副食品科',
    text: '秋收庆丰与迎春保供双节临近，商业局点名向榨油坊调运浓香菜籽油，奖额较统购大幅上浮。',
    req: { kind: 'good', goodId: 'oil', base: 10, perPop: 1, step: 5, yearRate: 0.04 },
    requiresKind: 'oil_press',
    reward: { premium: 1.28, repPremium: 1.26 },
    featuredTag: '精加工高奖单',
    terms: [14, 15, 16, 17, 18, 20, 21, 22, 23, 0, 1],
    duration: [3, 5],
    weight: 2.4
  },
  {
    id: 'harvest_bamboo_baskets',
    title: '夏收秋抢急调 · 竹编箩筐',
    issuer: '红星大队农机农具站',
    text: '挑粮抢收、积肥送肥都离不得结实青竹箩筐！大队急调一批箩筐支援兄弟队，按高奖单记功。',
    req: { kind: 'good', goodId: 'baskets', base: 6, perPop: 0.5, step: 2, yearRate: 0.04 },
    requiresKind: 'bamboo_shop',
    reward: { premium: 1.25, repPremium: 1.25 },
    featuredTag: '精加工高奖单',
    duration: [2, 4],
    weight: 2.5
  }
];

// S1→S2 过渡经济作物公社订单（不改动 S1 既有 20 条模板）
export const ERA_BRIDGE_ORDER_TEMPLATES = [
  {
    id: 'north_hill_tea_coop',
    title: '北岭新茶供销',
    issuer: '公社供销合作社',
    text: '供销社按价收购江南绿茶，按价折记工分。',
    req: { kind: 'crop', cropIds: ['tea'], base: 110, step: 10 },
    reward: { workpoints: 0.45, reputation: 3 },
    minYear: 1976,
    eraBridge: 'S1_TO_S2',
    duration: [4, 6],
    weight: 2
  },
  {
    id: 'rapeseed_oil_support',
    title: '菜籽榨油支援',
    issuer: '公社供销合作社',
    text: '供销社收购江淮油菜支援榨油坊榨油。',
    req: { kind: 'crop', cropIds: ['rapeseed'], base: 130, step: 10 },
    reward: { workpoints: 0.44, reputation: 3 },
    requiresTech: 'rapeseed_oil_breed',
    eraBridge: 'S1_TO_S2',
    duration: [4, 6],
    weight: 2
  },
  {
    id: 'upland_sweet_potato_delivery',
    title: '旱作杂粮余粮交售',
    issuer: '公社粮管所',
    text: '粮管所收购抗旱红薯余粮，过秤记账。',
    req: { kind: 'crop', cropIds: ['sweet_potato'], base: 150, step: 10 },
    reward: { workpoints: 0.38, reputation: 3 },
    minYear: 1976,
    eraBridge: 'S1_TO_S2',
    duration: [4, 6],
    weight: 1.8
  }
];

export const ALL_ORDER_TEMPLATES = [...ORDER_TEMPLATES, ...ERA_BRIDGE_ORDER_TEMPLATES];

export const ORDER_KIND_LABELS = {
  grain: '口粮',
  crop: '作物',
  good: '加工成品',
  manure: '农家肥',
  workpoints: '义务工',
  field_yield: '单田产量',
  sown_fields: '在种田块',
  fertility: '地力'
};

export function getOrderTemplate(templateId) {
  return ALL_ORDER_TEMPLATES.find((t) => t.id === templateId) || null;
}
