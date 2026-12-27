// 二十四节气农谚图鉴 + 8 大节气限时盛事（1965–1978 江淮乡村农时风物志）
// 基于 src/data/solarTerms.js 紧凑行表编码 + 模块加载期一次性无损解码，100% 保持原导出等价。

import { SOLAR_TERMS } from './solarTerms.js';

const RW_DICT = { w: 'workpoints', m: 'manure', r: 'reputation', o: 'morale', g: 'grain' };
const BF_DICT = {
  b: 'buildSpeedBonus',
  m: 'manureBonus',
  e: 'evapReduction',
  y: 'yieldBonus',
  w: 'workpointsBonus',
  a: 'waterBonus'
};

function decodePairs(raw, dict) {
  const out = {};
  for (const p of raw.split(',')) out[dict[p[0]]] = +p.slice(1);
  return out;
}

const hexToTint = (hex, a) =>
  `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${a})`;

const SEASON_RAW = `春|spring|春卷 · 惊蛰开耕|#4c8c4a|0.12|春耕|w45,r5,g80
夏|summer|夏卷 · 芒种双抢|#277a72|0.12|双抢|w55,r6,g100
秋|autumn|秋卷 · 金穗归仓|#c8851d|0.14|归仓|w60,r6,g120
冬|winter|冬卷 · 瑞雪冬修|#4c728f|0.13|冬修|w50,r5,m3`;

export const ALMANAC_SEASONS = SEASON_RAW.split('\n').map((line, idx) => {
  const [season, key, title, color, alpha, seal, reward] = line.split('|');
  return {
    season,
    key,
    title,
    color,
    tint: hexToTint(color, alpha),
    termIds: [0, 1, 2, 3, 4, 5].map((k) => idx * 6 + k),
    reward: decodePairs(reward, RW_DICT),
    seal
  };
});

export const ALMANAC_SEASON_BY_CN = Object.fromEntries(
  ALMANAC_SEASONS.map((s) => [s.season, s])
);

export const ALMANAC_SEASON_BY_KEY = Object.fromEntries(
  ALMANAC_SEASONS.map((s) => [s.key, s])
);

// 24 节气农谚扩充表：emblem|iconName|phenology|loreProverb|farmingTip|historyNote
const ENRICH_LINES = `🌿|season-spring|东风解冻 · 蛰虫始振|一年之计在于春，立春先修犁与耙；人误地一时，地误人一年。|抓紧检修农具、盘点粮仓与备肥，为惊蛰开耕留足壮劳力。|六十年代江淮生产队立春前后常开「春备动员会」，社员把铁锄铁犁磨得雪亮。
🌧️|weather-rain|獭祭鱼 · 草木萌动|春雨贵如油，下得满街流；麦苗喝足水，谷仓不用愁。|趁春雨润墒检查冬小麦返青情况，低地提前清沟防渍。|江淮春雨绵密，老把式清晨踩泥听声，一眼便能看出哪块地底墒最足。
⚡|plow|桃始华 · 仓庚鸣|过了惊蛰节，春耕不能歇；九九加一九，耕牛遍地走。|开荒整地与播大豆绿肥的黄金起点，低地力田块宜先养地再种主粮。|1965年惊蛰，青禾村三小队正是从这一天敲响上工钟，开启十年拓荒路。
🌾|crop-wheat|玄鸟至 · 雷乃发声|春分麦起身，肥水要紧跟；一刻值千金，莫负阳春辰。|冬小麦进入拔节期，补施农家肥可显著拉高芒种收成，亦需提防倒春寒。|倒春寒一来，公社高音喇叭连夜广播「熏烟护麦」，全村火堆照亮田埂。
🌱|soil|桐始华 · 虹始见|清明前后，种瓜点豆；早稻浸种，莫误春候。|常规稻与春作开始适播，抢种大会战期间扩播熟田可赢取额外工分与声望。|清明插柳踏青之余，生产队把秧田整得平如镜面，只待谷雨撒下饱满稻种。
💧|crop-rice|萍始生 · 戴胜降于桑|雨生百谷，谷雨育秧；秧好一半谷，苗壮满仓粮。|常规稻与杂交稻的适期播窗口！配合养肥熟田育出壮秧，秋后高产无忧。|七十年代良种推广期，赤脚农技站最忙的便是谷雨前后做对比育秧试验田。
☀️|season-summer|蝼蝈鸣 · 蚯蚓出|立夏见三新，麦穗扬花紧；田头勤中耕，除草莫留根。|气温转热、蒸发加快，提早疏通古渠或打水井，为盛夏抗旱打好提前量。|江淮农家立夏有「称人」「吃立夏蛋」旧俗，祈愿盛夏苦干不疰夏、不病倒。
🌾|wheat|苦菜秀 · 麦秋至|小满不满，干断田坎；麦粒渐灌浆，风调粮满仓。|麦田临近成熟、稻田需水渐增，合理调配劳力休整，备战下节气芒种双抢。|小满动三车——水车、油车、丝车齐转，江淮水乡的龙骨水车踩得哗哗作响。
🔥|red-flag|螳螂生 · 鵙始鸣|芒种忙，麦上场，稻插秧；龙口夺粮争朝夕，一刻松劲误一季。|全年最吃紧的双抢节点！抢收越冬麦同时抢插晚稻，善用劳动竞赛与老把式带队。|1960–70年代双抢大会战，社员天未亮即下田，午饭由炊事班挑到田埂边吃。
🌤️|weather-sun|鹿角解 · 蝉始鸣|夏至不过不热，江淮梅伏相接；防潮顾粮仓，防旱看渠闸。|盛夏高湿开始，未建扩容防潮仓时存粮超 600 斤易受潮损耗，记着派保管员照看。|「冬至饺子夏至面」，新麦刚脱粒磨成雪白新面，队里常在这一天改善伙食。
🌡️|weather-drought|温风至 · 蟋蟀居宇|小暑大暑，上蒸下煮；水渠若不通，庄稼干焦土。|伏旱高发期！已通水古渠与水井可稳住 12m 农田墒情，无灌田块要及时挑水浇地。|老一辈常说「水利是农业的命脉」，一遇小暑伏旱，全队老少轮班提桶车水。
💦|water-drop|腐草为萤 · 土润溽暑|伏天一滴水，秋后一粒粮；早晚下田干，午间树荫凉。|蒸发量达全年峰值，注意社员体力避免中暑病休，大暑「抗旱护苗」期间浇水效率大增。|盛夏大暑，生产队普遍实行「两头干、中间歇」避暑作息，田头必备大桶绿豆汤。
🍂|season-autumn|凉风至 · 白露降|立秋稻抽穗，秋老虎最咬人；晒场早扫净，镰刀再磨新。|晚稻进入抽穗灌浆关键期，别因初见凉意就放松防旱与粮仓防潮。|江淮民间有「啃秋」之风，社员在队部院里分食甜瓜，盼着秋收颗粒归仓。
🏡|threshing|鹰乃祭鸟 · 天地始肃|处暑满地黄，家家修廪仓；晒谷抢晴天，莫待秋雨长。|秋粮陆续成熟，修好晒谷场并贴近农田布置，可为周边农田提供额外收获加成。|处暑前后稻穗低垂，晒谷场上的石磙碌碡重新套上老黄牛，打谷声传遍山洼。
🌾|crop-dwarf_wheat|鸿雁来 · 玄鸟归|白露早，寒露迟，秋分种麦正当时；早整麦茬地，来年不误事。|冬小麦与矮秆麦进入适期秋播窗口！趁土地腾茬及时翻耕下种。|白露夜凉露重，早起下田裤脚尽湿，但秋高气爽正是社员干劲最足的时节。
🏆|granary|雷始收声 · 蛰虫坯户|秋分稻见黄，颗粒归仓按工分粮；红旗挂上墙，全队喜洋洋。|秋分举行工分分粮大结算与「丰收庆典」！保持口粮、工分达标且无人病休可夺流动红旗。|每年秋分晒场最热闹：记分员亮出工分总账，家家推着小车领回金灿灿的新谷。
🍁|soil|鸿雁来宾 · 菊有黄华|寒露抢种冬小麦，种晚一茬少打一斗粮。|越冬小麦最后适期！抓紧把秋收后腾出的熟田补种上耐寒麦种。|寒露风起，江淮一带连夜抢播越冬麦，确保开春返青前长出三叶一心壮苗。
🌫️|crop-soybean|豺乃祭兽 · 草木黄落|霜降见霜，露天秋作收尾入库；红薯入窖，冬麦盖土。|非耐寒作物即将入冬停长，抓紧收尾入仓，腾出人手准备冬季基建与积肥。|霜降一过，田里满是金黄豆秸与稻草垛，家家户户把干柴与冬菜码得齐齐整整。
❄️|season-winter|水始冰 · 地始冻|立冬地冻停春作，正是冬修水利、积肥开荒好时候。|非耐寒作物进入冬眠期，把社员调去修建民房、畜圈、梯田或研发农技最划算！|北方南方皆兴「冬修水利」：寒风中红旗招展，社员挥镐开渠筑坝，为来年蓄水。
🌨️|weather-snow|虹藏不见 · 闭塞而成冬|小雪雪满天，来年必丰年；腌菜封坛口，畜圈勤添草。|冬闲期照看好集体畜圈老黄牛，持续沤制农家肥，开春地力便有保障。|小雪飘落，社员在暖和的牛棚边铡草积肥，老把式则趁雪天给大家讲农时掌故。
⛄|ox|鹖鴠不鸣 · 虎始交|瑞雪兆丰年，大雪盖冬麦；麦苗盖上棉被睡，来年枕着馒头睡。|雪天可自然补充农田底墒；适合安排劳力进农技站攻关良种与铁农具。|鹅毛大雪压弯竹梢，越冬麦在厚雪下稳稳越冬，冻死了越冬虫卵，来年少病虫害。
🏮|canal|蚯蚓结 · 麋角解|冬至大如年，数九修渠莫偷闲；一冬夯好渠与肥，三春打粮笑开颜。|冬至「冬修水利节」激活期间施工与积肥皆有加成，是冲刺大工程的最佳档期。|「冬至大如年」，寒夜大队部飘出热腾腾的饺子与面条香，修渠归来的社员浑身暖意。
⛏️|upgrade|雁北乡 · 鹊始巢|小寒大寒，冷成冰团；小寒修梯田，开春多打粮。|趁年前最后两个冬闲节气升级民房、粮仓或完成工程收尾，让社员满体力迎新岁。|数九寒天里，山坡上的石头垒出一层层梯田，青禾村的良田一亩亩向山脚延伸。
🧧|tab-chronicle|鸡乳 · 征鸟厉疾|大寒迎年岁末盘，工分账本一笔清；旧岁仓满红旗艳，新岁策马再开耕。|岁末总盘点结算！检查存粮安全线与工分达标情况，争取把年度流动红旗带进新年。|大寒一过便是新年，大队部贴起崭新红春联，青禾村编年史又翻过厚重一页。`.split('\n');

export const SOLAR_ALMANAC_CARDS = SOLAR_TERMS.map((term, idx) => {
  const seasonMeta = ALMANAC_SEASON_BY_CN[term.season] || ALMANAC_SEASONS[0];
  const [emblem, iconName, phenology, loreProverb, farmingTip, historyNote] =
    (ENRICH_LINES[idx] || ENRICH_LINES[0]).split('|');
  return {
    id: term.id,
    name: term.name,
    season: term.season,
    seasonKey: seasonMeta.key,
    seasonColor: seasonMeta.color,
    temp: term.temp,
    keyNode: term.keyNode || null,
    proverb: term.proverb,
    loreProverb,
    farmingTip,
    emblem,
    iconName,
    phenology,
    historyNote
  };
});

export function getSolarAlmanacCard(termId) {
  const idx = ((Number(termId) % 24) + 24) % 24;
  return SOLAR_ALMANAC_CARDS[idx] || null;
}

// 8 大节气限时盛事：id|termId|titleSuffix|atmosphereTag|icon|desc|buffLabel|buffs|goalKind|goalLabel|reward
const FESTIVAL_RAW = `lichun_plow|0|迎春开犁礼|东风解冻 · 迎春开犁|season-spring|东风解冻春雷将动，全队磨亮铁犁、备足冬肥、检视农田与民房，热火朝天迎来开春头一犁！|春备施工 +10%，农家肥积肥 +12%|b0.1,m0.12|spring_kickoff|已有民房，或农家肥 ≥ 2 份，或在播熟田 ≥ 1 块|w25,m2,r3,o4
qingming_sowing|4|抢种大会战|春雨催耕 · 抢种会战|plow|清明前后雨润泥松，全队擂响春耕战鼓，把熟田尽早播上春粮与豆秧！|施工进度 +12%，农田保墒更稳|b0.12,e0.1|sown_fields|全队至少 2 块熟田处于在播状态|w35,g70,r4,o5
guyu_seedling|5|育秧比武|谷雨播百谷 · 育秧赛巧手|crop-rice|谷雨适播百谷，社员们在秧田比拼地力养护与整地手艺，培育一茬好壮秧！|作物长势提速，收获单产 +8%|y0.08,w0.1|fertility_and_sown|在播熟田 ≥ 1 块且熟田平均地力 ≥ 58|w40,m2,r4,o4
mangzhong_rush|8|双抢突击|龙口夺粮 · 双抢突击|red-flag|麦黄稻急，全年最紧迫的「双抢」打响！全队突击收麦插秧、争创工分高峰。|双抢增产 +10%，记工分 +15%|y0.1,w0.15|harvest_or_wp|本季已收粮 ≥ 200 斤，或本季工分 ≥ 90|w50,g100,r5,o6
dashu_drought|11|抗旱护苗|伏天护苗 · 人定胜天|water-drop|赤日炎炎似火烧，全队修渠挑水保田墒，绝不让伏旱晒蔫一株好禾苗！|水分蒸发 -20%，挑水抗旱 +25%|e0.2,a0.25|moisture_guard|熟田平均墒情 ≥ 55，或已疏通古渠水闸|w45,g80,r5,o6
qiufen_harvest|15|丰收庆典|稻菽千重浪 · 晒场庆丰收|granary|金穗垂头晒场欢歌，家家户户喜迎秋分丰收庆典，把颗粒归仓写进村志！|秋收单产 +12%，全队干劲倍增|y0.12,w0.1|grain_reserve|集体粮仓余粮 ≥ 500 斤，或本季产粮 ≥ 300 斤|w60,g110,r6,o8
shuangjiang_storage|17|晒秋囤粮会|霜降见霜 · 晒秋囤粮|threshing|霜降秋收归拢，晒谷场翻晒金黄稻谷、粮仓与工坊紧锣密鼓囤储过冬口粮与加工物资！|秋末单产 +8%，记工分 +8%|y0.08,w0.08|autumn_storage|粮仓余粮 ≥ 400 斤，或已建分粮仓/加工工坊|w30,g60,r4,o5
dongzhi_waterworks|21|冬修水利节|数九寒天 · 冬修兴水利|canal|冬闲人不闲！社员挥镐兴修水利、畜圈广积冬肥，为来年丰收夯实根基。|冬修施工 +20%，畜圈积肥 +20%|b0.2,m0.2|winter_prep|农家肥 ≥ 3，或已建成古渠/水井/畜圈任一项|w50,m3,r5,o5`;

export const SOLAR_FESTIVALS = FESTIVAL_RAW.split('\n').map((line) => {
  const [id, tid, suffix, atmosphereTag, icon, desc, buffLabel, buffs, goalKind, goalLabel, reward] =
    line.split('|');
  const termId = +tid;
  const term = SOLAR_TERMS[termId];
  return {
    id,
    termId,
    termName: term.name,
    name: `${term.name} · ${suffix}`,
    atmosphereTag,
    season: term.season,
    icon,
    desc,
    buffLabel,
    buffs: decodePairs(buffs, BF_DICT),
    goalKind,
    goalLabel,
    reward: decodePairs(reward, RW_DICT)
  };
});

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
