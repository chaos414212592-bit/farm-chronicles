// 二十四节气农谚图鉴 + 8 大节气限时盛事（1965–1978 江淮乡村农时风物志）
// 基于 src/data/solarTerms.js 完整扩充每张农谚收藏卡与四季里程碑奖励

import { SOLAR_TERMS } from './solarTerms.js';

export const ALMANAC_SEASONS = [
  {
    season: '春',
    key: 'spring',
    title: '春卷 · 惊蛰开耕',
    color: '#4c8c4a',
    tint: 'rgba(76, 140, 74, 0.12)',
    termIds: [0, 1, 2, 3, 4, 5],
    reward: { workpoints: 45, reputation: 5, grain: 80 },
    seal: '春耕'
  },
  {
    season: '夏',
    key: 'summer',
    title: '夏卷 · 芒种双抢',
    color: '#277a72',
    tint: 'rgba(39, 122, 114, 0.12)',
    termIds: [6, 7, 8, 9, 10, 11],
    reward: { workpoints: 55, reputation: 6, grain: 100 },
    seal: '双抢'
  },
  {
    season: '秋',
    key: 'autumn',
    title: '秋卷 · 金穗归仓',
    color: '#c8851d',
    tint: 'rgba(200, 133, 29, 0.14)',
    termIds: [12, 13, 14, 15, 16, 17],
    reward: { workpoints: 60, reputation: 6, grain: 120 },
    seal: '归仓'
  },
  {
    season: '冬',
    key: 'winter',
    title: '冬卷 · 瑞雪冬修',
    color: '#4c728f',
    tint: 'rgba(76, 114, 143, 0.13)',
    termIds: [18, 19, 20, 21, 22, 23],
    reward: { workpoints: 50, reputation: 5, manure: 3 },
    seal: '冬修'
  }
];

export const ALMANAC_SEASON_BY_CN = Object.fromEntries(
  ALMANAC_SEASONS.map((s) => [s.season, s])
);

export const ALMANAC_SEASON_BY_KEY = Object.fromEntries(
  ALMANAC_SEASONS.map((s) => [s.key, s])
);

const ALMANAC_ENRICHMENT = [
  // 0 立春
  {
    emblem: '🌿',
    iconName: 'season-spring',
    phenology: '东风解冻 · 蛰虫始振',
    loreProverb: '一年之计在于春，立春先修犁与耙；人误地一时，地误人一年。',
    farmingTip: '抓紧检修农具、盘点粮仓与备肥，为惊蛰开耕留足壮劳力。',
    historyNote: '六十年代江淮生产队立春前后常开「春备动员会」，社员把铁锄铁犁磨得雪亮。'
  },
  // 1 雨水
  {
    emblem: '🌧️',
    iconName: 'weather-rain',
    phenology: '獭祭鱼 · 草木萌动',
    loreProverb: '春雨贵如油，下得满街流；麦苗喝足水，谷仓不用愁。',
    farmingTip: '趁春雨润墒检查冬小麦返青情况，低地提前清沟防渍。',
    historyNote: '江淮春雨绵密，老把式清晨踩泥听声，一眼便能看出哪块地底墒最足。'
  },
  // 2 惊蛰
  {
    emblem: '⚡',
    iconName: 'plow',
    phenology: '桃始华 · 仓庚鸣',
    loreProverb: '过了惊蛰节，春耕不能歇；九九加一九，耕牛遍地走。',
    farmingTip: '开荒整地与播大豆绿肥的黄金起点，低地力田块宜先养地再种主粮。',
    historyNote: '1965年惊蛰，青禾村三小队正是从这一天敲响上工钟，开启十年拓荒路。'
  },
  // 3 春分
  {
    emblem: '🌾',
    iconName: 'crop-wheat',
    phenology: '玄鸟至 · 雷乃发声',
    loreProverb: '春分麦起身，肥水要紧跟；一刻值千金，莫负阳春辰。',
    farmingTip: '冬小麦进入拔节期，补施农家肥可显著拉高芒种收成，亦需提防倒春寒。',
    historyNote: '倒春寒一来，公社高音喇叭连夜广播「熏烟护麦」，全村火堆照亮田埂。'
  },
  // 4 清明
  {
    emblem: '🌱',
    iconName: 'soil',
    phenology: '桐始华 · 虹始见',
    loreProverb: '清明前后，种瓜点豆；早稻浸种，莫误春候。',
    farmingTip: '常规稻与春作开始适播，抢种大会战期间扩播熟田可赢取额外工分与声望。',
    historyNote: '清明插柳踏青之余，生产队把秧田整得平如镜面，只待谷雨撒下饱满稻种。'
  },
  // 5 谷雨
  {
    emblem: '💧',
    iconName: 'crop-rice',
    phenology: '萍始生 · 戴胜降于桑',
    loreProverb: '雨生百谷，谷雨育秧；秧好一半谷，苗壮满仓粮。',
    farmingTip: '常规稻与杂交稻的适期播窗口！配合养肥熟田育出壮秧，秋后高产无忧。',
    historyNote: '七十年代良种推广期，赤脚农技站最忙的便是谷雨前后做对比育秧试验田。'
  },
  // 6 立夏
  {
    emblem: '☀️',
    iconName: 'season-summer',
    phenology: '蝼蝈鸣 · 蚯蚓出',
    loreProverb: '立夏见三新，麦穗扬花紧；田头勤中耕，除草莫留根。',
    farmingTip: '气温转热、蒸发加快，提早疏通古渠或打水井，为盛夏抗旱打好提前量。',
    historyNote: '江淮农家立夏有「称人」「吃立夏蛋」旧俗，祈愿盛夏苦干不疰夏、不病倒。'
  },
  // 7 小满
  {
    emblem: '🌾',
    iconName: 'wheat',
    phenology: '苦菜秀 · 麦秋至',
    loreProverb: '小满不满，干断田坎；麦粒渐灌浆，风调粮满仓。',
    farmingTip: '麦田临近成熟、稻田需水渐增，合理调配劳力休整，备战下节气芒种双抢。',
    historyNote: '小满动三车——水车、油车、丝车齐转，江淮水乡的龙骨水车踩得哗哗作响。'
  },
  // 8 芒种
  {
    emblem: '🔥',
    iconName: 'red-flag',
    phenology: '螳螂生 · 鵙始鸣',
    loreProverb: '芒种忙，麦上场，稻插秧；龙口夺粮争朝夕，一刻松劲误一季。',
    farmingTip: '全年最吃紧的双抢节点！抢收越冬麦同时抢插晚稻，善用劳动竞赛与老把式带队。',
    historyNote: '1960–70年代双抢大会战，社员天未亮即下田，午饭由炊事班挑到田埂边吃。'
  },
  // 9 夏至
  {
    emblem: '🌤️',
    iconName: 'weather-sun',
    phenology: '鹿角解 · 蝉始鸣',
    loreProverb: '夏至不过不热，江淮梅伏相接；防潮顾粮仓，防旱看渠闸。',
    farmingTip: '盛夏高湿开始，未建扩容防潮仓时存粮超 600 斤易受潮损耗，记着派保管员照看。',
    historyNote: '「冬至饺子夏至面」，新麦刚脱粒磨成雪白新面，队里常在这一天改善伙食。'
  },
  // 10 小暑
  {
    emblem: '🌡️',
    iconName: 'weather-drought',
    phenology: '温风至 · 蟋蟀居宇',
    loreProverb: '小暑大暑，上蒸下煮；水渠若不通，庄稼干焦土。',
    farmingTip: '伏旱高发期！已通水古渠与水井可稳住 12m 农田墒情，无灌田块要及时挑水浇地。',
    historyNote: '老一辈常说「水利是农业的命脉」，一遇小暑伏旱，全队老少轮班提桶车水。'
  },
  // 11 大暑
  {
    emblem: '💦',
    iconName: 'water-drop',
    phenology: '腐草为萤 · 土润溽暑',
    loreProverb: '伏天一滴水，秋后一粒粮；早晚下田干，午间树荫凉。',
    farmingTip: '蒸发量达全年峰值，注意社员体力避免中暑病休，大暑「抗旱护苗」期间浇水效率大增。',
    historyNote: '盛夏大暑，生产队普遍实行「两头干、中间歇」避暑作息，田头必备大桶绿豆汤。'
  },
  // 12 立秋
  {
    emblem: '🍂',
    iconName: 'season-autumn',
    phenology: '凉风至 · 白露降',
    loreProverb: '立秋稻抽穗，秋老虎最咬人；晒场早扫净，镰刀再磨新。',
    farmingTip: '晚稻进入抽穗灌浆关键期，别因初见凉意就放松防旱与粮仓防潮。',
    historyNote: '江淮民间有「啃秋」之风，社员在队部院里分食甜瓜，盼着秋收颗粒归仓。'
  },
  // 13 处暑
  {
    emblem: '🏡',
    iconName: 'threshing',
    phenology: '鹰乃祭鸟 · 天地始肃',
    loreProverb: '处暑满地黄，家家修廪仓；晒谷抢晴天，莫待秋雨长。',
    farmingTip: '秋粮陆续成熟，修好晒谷场并贴近农田布置，可为周边农田提供额外收获加成。',
    historyNote: '处暑前后稻穗低垂，晒谷场上的石磙碌碡重新套上老黄牛，打谷声传遍山洼。'
  },
  // 14 白露
  {
    emblem: '🌾',
    iconName: 'crop-dwarf_wheat',
    phenology: '鸿雁来 · 玄鸟归',
    loreProverb: '白露早，寒露迟，秋分种麦正当时；早整麦茬地，来年不误事。',
    farmingTip: '冬小麦与矮秆麦进入适期秋播窗口！趁土地腾茬及时翻耕下种。',
    historyNote: '白露夜凉露重，早起下田裤脚尽湿，但秋高气爽正是社员干劲最足的时节。'
  },
  // 15 秋分
  {
    emblem: '🏆',
    iconName: 'granary',
    phenology: '雷始收声 · 蛰虫坯户',
    loreProverb: '秋分稻见黄，颗粒归仓按工分粮；红旗挂上墙，全队喜洋洋。',
    farmingTip: '秋分举行工分分粮大结算与「丰收庆典」！保持口粮、工分达标且无人病休可夺流动红旗。',
    historyNote: '每年秋分晒场最热闹：记分员亮出工分总账，家家推着小车领回金灿灿的新谷。'
  },
  // 16 寒露
  {
    emblem: '🍁',
    iconName: 'soil',
    phenology: '鸿雁来宾 · 菊有黄华',
    loreProverb: '寒露抢种冬小麦，种晚一茬少打一斗粮。',
    farmingTip: '越冬小麦最后适期！抓紧把秋收后腾出的熟田补种上耐寒麦种。',
    historyNote: '寒露风起，江淮一带连夜抢播越冬麦，确保开春返青前长出三叶一心壮苗。'
  },
  // 17 霜降
  {
    emblem: '🌫️',
    iconName: 'crop-soybean',
    phenology: '豺乃祭兽 · 草木黄落',
    loreProverb: '霜降见霜，露天秋作收尾入库；红薯入窖，冬麦盖土。',
    farmingTip: '非耐寒作物即将入冬停长，抓紧收尾入仓，腾出人手准备冬季基建与积肥。',
    historyNote: '霜降一过，田里满是金黄豆秸与稻草垛，家家户户把干柴与冬菜码得齐齐整整。'
  },
  // 18 立冬
  {
    emblem: '❄️',
    iconName: 'season-winter',
    phenology: '水始冰 · 地始冻',
    loreProverb: '立冬地冻停春作，正是冬修水利、积肥开荒好时候。',
    farmingTip: '非耐寒作物进入冬眠期，把社员调去修建民房、畜圈、梯田或研发农技最划算！',
    historyNote: '北方南方皆兴「冬修水利」：寒风中红旗招展，社员挥镐开渠筑坝，为来年蓄水。'
  },
  // 19 小雪
  {
    emblem: '🌨️',
    iconName: 'weather-snow',
    phenology: '虹藏不见 · 闭塞而成冬',
    loreProverb: '小雪雪满天，来年必丰年；腌菜封坛口，畜圈勤添草。',
    farmingTip: '冬闲期照看好集体畜圈老黄牛，持续沤制农家肥，开春地力便有保障。',
    historyNote: '小雪飘落，社员在暖和的牛棚边铡草积肥，老把式则趁雪天给大家讲农时掌故。'
  },
  // 20 大雪
  {
    emblem: '⛄',
    iconName: 'ox',
    phenology: '鹖鴠不鸣 · 虎始交',
    loreProverb: '瑞雪兆丰年，大雪盖冬麦；麦苗盖上棉被睡，来年枕着馒头睡。',
    farmingTip: '雪天可自然补充农田底墒；适合安排劳力进农技站攻关良种与铁农具。',
    historyNote: '鹅毛大雪压弯竹梢，越冬麦在厚雪下稳稳越冬，冻死了越冬虫卵，来年少病虫害。'
  },
  // 21 冬至
  {
    emblem: '🏮',
    iconName: 'canal',
    phenology: '蚯蚓结 · 麋角解',
    loreProverb: '冬至大如年，数九修渠莫偷闲；一冬夯好渠与肥，三春打粮笑开颜。',
    farmingTip: '冬至「冬修水利节」激活期间施工与积肥皆有加成，是冲刺大工程的最佳档期。',
    historyNote: '「冬至大如年」，寒夜大队部飘出热腾腾的饺子与面条香，修渠归来的社员浑身暖意。'
  },
  // 22 小寒
  {
    emblem: '⛏️',
    iconName: 'upgrade',
    phenology: '雁北乡 · 鹊始巢',
    loreProverb: '小寒大寒，冷成冰团；小寒修梯田，开春多打粮。',
    farmingTip: '趁年前最后两个冬闲节气升级民房、粮仓或完成工程收尾，让社员满体力迎新岁。',
    historyNote: '数九寒天里，山坡上的石头垒出一层层梯田，青禾村的良田一亩亩向山脚延伸。'
  },
  // 23 大寒
  {
    emblem: '🧧',
    iconName: 'tab-chronicle',
    phenology: '鸡乳 · 征鸟厉疾',
    loreProverb: '大寒迎年岁末盘，工分账本一笔清；旧岁仓满红旗艳，新岁策马再开耕。',
    farmingTip: '岁末总盘点结算！检查存粮安全线与工分达标情况，争取把年度流动红旗带进新年。',
    historyNote: '大寒一过便是新年，大队部贴起崭新红春联，青禾村编年史又翻过厚重一页。'
  }
];

export const SOLAR_ALMANAC_CARDS = SOLAR_TERMS.map((term, idx) => {
  const seasonMeta = ALMANAC_SEASON_BY_CN[term.season] || ALMANAC_SEASONS[0];
  const extra = ALMANAC_ENRICHMENT[idx] || ALMANAC_ENRICHMENT[0];
  return {
    id: term.id,
    name: term.name,
    season: term.season,
    seasonKey: seasonMeta.key,
    seasonColor: seasonMeta.color,
    temp: term.temp,
    keyNode: term.keyNode || null,
    proverb: term.proverb,
    loreProverb: extra.loreProverb,
    farmingTip: extra.farmingTip,
    emblem: extra.emblem,
    iconName: extra.iconName,
    phenology: extra.phenology,
    historyNote: extra.historyNote
  };
});

export function getSolarAlmanacCard(termId) {
  const idx = ((Number(termId) % 24) + 24) % 24;
  return SOLAR_ALMANAC_CARDS[idx] || null;
}

/**
 * 8 大节气限时盛事：到达对应节气自动激活，提供实时增益 + 限时目标 + 专属氛围标签 + 额外嘉奖
 */
export const SOLAR_FESTIVALS = [
  {
    id: 'lichun_plow',
    termId: 0,
    termName: '立春',
    name: '立春 · 迎春开犁礼',
    atmosphereTag: '东风解冻 · 迎春开犁',
    season: '春',
    icon: 'season-spring',
    desc: '东风解冻春雷将动，全队磨亮铁犁、备足冬肥、检视农田与民房，热火朝天迎来开春头一犁！',
    buffLabel: '春备施工 +10%，农家肥积肥 +12%',
    buffs: { buildSpeedBonus: 0.10, manureBonus: 0.12 },
    goalKind: 'spring_kickoff',
    goalLabel: '已有民房，或农家肥 ≥ 2 份，或在播熟田 ≥ 1 块',
    reward: { workpoints: 25, manure: 2, reputation: 3, morale: 4 }
  },
  {
    id: 'qingming_sowing',
    termId: 4,
    termName: '清明',
    name: '清明 · 抢种大会战',
    atmosphereTag: '春雨催耕 · 抢种会战',
    season: '春',
    icon: 'plow',
    desc: '清明前后雨润泥松，全队擂响春耕战鼓，把熟田尽早播上春粮与豆秧！',
    buffLabel: '施工进度 +12%，农田保墒更稳',
    buffs: { buildSpeedBonus: 0.12, evapReduction: 0.10 },
    goalKind: 'sown_fields',
    goalLabel: '全队至少 2 块熟田处于在播状态',
    reward: { workpoints: 35, grain: 70, reputation: 4, morale: 5 }
  },
  {
    id: 'guyu_seedling',
    termId: 5,
    termName: '谷雨',
    name: '谷雨 · 育秧比武',
    atmosphereTag: '谷雨播百谷 · 育秧赛巧手',
    season: '春',
    icon: 'crop-rice',
    desc: '谷雨适播百谷，社员们在秧田比拼地力养护与整地手艺，培育一茬好壮秧！',
    buffLabel: '作物长势提速，收获单产 +8%',
    buffs: { yieldBonus: 0.08, workpointsBonus: 0.10 },
    goalKind: 'fertility_and_sown',
    goalLabel: '在播熟田 ≥ 1 块且熟田平均地力 ≥ 58',
    reward: { workpoints: 40, manure: 2, reputation: 4, morale: 4 }
  },
  {
    id: 'mangzhong_rush',
    termId: 8,
    termName: '芒种',
    name: '芒种 · 双抢突击',
    atmosphereTag: '龙口夺粮 · 双抢突击',
    season: '夏',
    icon: 'red-flag',
    desc: '麦黄稻急，全年最紧迫的「双抢」打响！全队突击收麦插秧、争创工分高峰。',
    buffLabel: '双抢增产 +10%，记工分 +15%',
    buffs: { yieldBonus: 0.10, workpointsBonus: 0.15 },
    goalKind: 'harvest_or_wp',
    goalLabel: '本季已收粮 ≥ 200 斤，或本季工分 ≥ 90',
    reward: { workpoints: 50, grain: 100, reputation: 5, morale: 6 }
  },
  {
    id: 'dashu_drought',
    termId: 11,
    termName: '大暑',
    name: '大暑 · 抗旱护苗',
    atmosphereTag: '伏天护苗 · 人定胜天',
    season: '夏',
    icon: 'water-drop',
    desc: '赤日炎炎似火烧，全队修渠挑水保田墒，绝不让伏旱晒蔫一株好禾苗！',
    buffLabel: '水分蒸发 -20%，挑水抗旱 +25%',
    buffs: { evapReduction: 0.20, waterBonus: 0.25 },
    goalKind: 'moisture_guard',
    goalLabel: '熟田平均墒情 ≥ 55，或已疏通古渠水闸',
    reward: { workpoints: 45, grain: 80, reputation: 5, morale: 6 }
  },
  {
    id: 'qiufen_harvest',
    termId: 15,
    termName: '秋分',
    name: '秋分 · 丰收庆典',
    atmosphereTag: '稻菽千重浪 · 晒场庆丰收',
    season: '秋',
    icon: 'granary',
    desc: '金穗垂头晒场欢歌，家家户户喜迎秋分丰收庆典，把颗粒归仓写进村志！',
    buffLabel: '秋收单产 +12%，全队干劲倍增',
    buffs: { yieldBonus: 0.12, workpointsBonus: 0.10 },
    goalKind: 'grain_reserve',
    goalLabel: '集体粮仓余粮 ≥ 500 斤，或本季产粮 ≥ 300 斤',
    reward: { workpoints: 60, grain: 110, reputation: 6, morale: 8 }
  },
  {
    id: 'shuangjiang_storage',
    termId: 17,
    termName: '霜降',
    name: '霜降 · 晒秋囤粮会',
    atmosphereTag: '霜降见霜 · 晒秋囤粮',
    season: '秋',
    icon: 'threshing',
    desc: '霜降秋收归拢，晒谷场翻晒金黄稻谷、粮仓与工坊紧锣密鼓囤储过冬口粮与加工物资！',
    buffLabel: '秋末单产 +8%，记工分 +8%',
    buffs: { yieldBonus: 0.08, workpointsBonus: 0.08 },
    goalKind: 'autumn_storage',
    goalLabel: '粮仓余粮 ≥ 400 斤，或已建分粮仓/加工工坊',
    reward: { workpoints: 30, grain: 60, reputation: 4, morale: 5 }
  },
  {
    id: 'dongzhi_waterworks',
    termId: 21,
    termName: '冬至',
    name: '冬至 · 冬修水利节',
    atmosphereTag: '数九寒天 · 冬修兴水利',
    season: '冬',
    icon: 'canal',
    desc: '冬闲人不闲！社员挥镐兴修水利、畜圈广积冬肥，为来年丰收夯实根基。',
    buffLabel: '冬修施工 +20%，畜圈积肥 +20%',
    buffs: { buildSpeedBonus: 0.20, manureBonus: 0.20 },
    goalKind: 'winter_prep',
    goalLabel: '农家肥 ≥ 3，或已建成古渠/水井/畜圈任一项',
    reward: { workpoints: 50, manure: 3, reputation: 5, morale: 5 }
  }
];

export const SOLAR_FESTIVALS_BY_TERM = Object.fromEntries(
  SOLAR_FESTIVALS.map((f) => [f.termId, f])
);

export const SOLAR_FESTIVALS_BY_ID = Object.fromEntries(
  SOLAR_FESTIVALS.map((f) => [f.id, f])
);

export function getFestivalDefByTerm(termId) {
  const idx = ((Number(termId) % 24) + 24) % 24;
  return SOLAR_FESTIVALS_BY_TERM[idx] || null;
}

export function getFestivalDefById(id) {
  return SOLAR_FESTIVALS_BY_ID[id] || null;
}
