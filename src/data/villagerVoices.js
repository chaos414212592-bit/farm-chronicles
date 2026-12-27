// 社员节气心声与丰收唠嗑语录库（紧凑数据驱动、零多余闭包 GC，100% 覆盖全部 120 名社员）
import { getSolarTerm } from './solarTerms.js';
import { getRosterDefaultSpecialtyId, hashSeed, SPECIALTIES } from './specialties.js';
import { CROPS } from './crops.js';

const VOICE_OFFSET_MAP = new WeakMap();

export function getVillagerVoiceOffset(villager) {
  return villager && typeof villager === 'object' ? (VOICE_OFFSET_MAP.get(villager) || 0) : 0;
}

export function setVillagerVoiceOffset(villager, offset) {
  if (!villager || typeof villager !== 'object') return 0;
  const n = Number.isFinite(offset) ? Math.max(0, Math.trunc(offset)) : 0;
  VOICE_OFFSET_MAP.set(villager, n);
  return n;
}

const WEATHER_TAGS = Object.freeze({ drought: '抗旱', rain: '喜雨', snow: '瑞雪', wind: '防风', sun: '晴暖' });
const WEATHER_MOODS = Object.freeze({ drought: 'alert', rain: 'cheerful', snow: 'cheerful', wind: 'alert', sun: 'cheerful' });
const SEASON_TAGS = Object.freeze({ 春: '春耕', 夏: '夏忙', 秋: '秋收', 冬: '冬修' });

const WEATHER_LINES = Object.freeze({
  drought: Object.freeze(['地皮晒得冒白烟，水桶扁担一刻不敢离肩，得把墒情抢回来！', '伏旱天一滴水赛过一粒金，赶紧查查古渠闸口和机井水位。', '日头烤得苗叶打卷，早晚凉快时抓紧挑水灌透根才稳当。']),
  rain: Object.freeze(['这场及时雨下到心坎里咯，禾苗喝足了水，晚上都听得见拔节声。', '雨落田间润透墒，顺手把田埂排水豁口清利索，免得低洼积涝。', '天降喜雨省了半天挑水工，正好腾出手来拾掇农具、沤土杂肥。']),
  snow: Object.freeze(['瑞雪像棉被盖住冬麦苗，既保暖又冻虫卵，来年必定丰收！', '雪花飘满青禾坡，大伙把畜圈草帘挂严实，老黄牛可不能受寒。', '今冬一场厚雪压地气，开春返青保准比往年壮实一截。']),
  wind: Object.freeze(['风势不小，赶紧去田头瞧瞧麦秆和菜架，别让大风刮倒了苗！', '大风天晒谷场得压紧草席，粮仓窗闩也要挨个巡一遍才安心。', '风刮得树梢直晃，大伙干活留神脚下，把棚架捆结实咯。']),
  sun: Object.freeze(['今儿日头通透暖和，正适合下地松土晒谷，干起活来浑身敞亮。', '云淡风轻好天色，趁着晴朗把农活往前赶一赶，工分准少不了。', '太阳照得田埂暖烘烘的，禾苗晒足日头，长势一天一个样！'])
});

const SEASON_LEADS = Object.freeze({
  春: Object.freeze(['开春地气通，', '春耕农时紧，']),
  夏: Object.freeze(['夏忙日头长，', '伏天抢农时，']),
  秋: Object.freeze(['秋风稻谷香，', '金秋收成紧，']),
  冬: Object.freeze(['冬闲人不闲，', '数九寒天里，'])
});

const SEASON_LINES = Object.freeze({
  春: Object.freeze(['一年之计在于春，犁深耙细把底墒留住，秋后粮仓才满当。', '春风吹绿青禾湾，抢在节气前头把种播下去，一茬都不耽误。', '清明谷雨前后最金贵，田埂走勤些，苗齐苗壮全队都踏实。', '春泥散发着新土香，趁早把农家肥拌进地里，地力足了才高产。']),
  夏: Object.freeze(['芒种双抢一刻千金，麦子刚上场就得抢插秧，大伙齐心顶上去！', '盛夏田间热浪滚，水肥跟得上、草除得勤，穗子就能灌得饱满。', '江淮伏天晴雨变脸快，盯紧沟渠墒情，一滴水也不能白白淌走。', '大太阳底下流大汗，等秋风一起满坡金黄，苦点累点都值当！']),
  秋: Object.freeze(['风吹稻浪沙沙响，磨快镰刀抢晴收割，一粒粮也不能落在地里。', '秋收完还得趁墒播冬麦，接上茬口，明年芒种口粮就有了着落。', '晒场谷堆越垒越高，晚风里全是新米香，大伙脸上的笑藏不住。', '颗粒归仓才算真丰收，翻晒扬净记好工分，队里账本清清楚楚。']),
  冬: Object.freeze(['立冬地冻停春作，正好修渠筑梯田、积攒农家肥，给来年打底子。', '寒冬腊月莫偷闲，修好水车农具、照料好耕牛，开春就能抢先手。', '数九天里盘点旧岁账本，补齐短板，明年青禾村还要更上一层楼。', '北风呼呼吹，屋里屋外拾掇暖和，积足肥力等惊蛰一声春雷！'])
});

const SPEC_LINES = Object.freeze({
  rice: Object.freeze(['秧床水深得勤看着，株行距齐整才能打出沉甸甸的稻穗。', '水田泥脚踩惯了，看一眼叶色就晓得该追肥还是换水。']),
  wheat: Object.freeze(['麦茬地讲究深翻保墒，镰刀平时磨亮了，开镰才利索。', '看麦穗低头的劲儿最解乏，管好越冬麦全队口粮就稳了一半。']),
  plow: Object.freeze(['扶犁开沟得走一条直线，荒坡乱石见了咱的铁锹也得让路。', '土方工程靠一锹一镐攒出来，地基夯结实能管几十年！']),
  manure: Object.freeze(['庄稼一枝花，全靠肥当家，土杂肥沤得黑亮均匀最养地。', '勤拾粪、多积绿肥，薄地也能养出油汪汪的高产黑土。']),
  water: Object.freeze(['哪条沟渠哪道闸闭着眼都摸得清，水路畅通庄稼就不怕旱。', '挑水清淤是硬功夫，把水引进每一块田，心里比喝蜜还甜。']),
  livestock: Object.freeze(['老黄牛是队里的半壁江山，草料切细、棚圈打扫净它才有力气。', '圈里猪肥牛壮，农家肥自然源源不断，这就是村里的聚宝盆。']),
  scorer: Object.freeze(['工分账本一笔不差，谁干得多谁干得好，大伙心里都有一杆秤。', '按劳计分公公道道，账目亮堂了，全队干劲才拧成一股绳。']),
  tech: Object.freeze(['测土配方和良种对比不能拍脑袋，把田间数据记准才能稳增产。', '土办法结合新农技，多做几回试验，荒坡水田都能翻番打粮。']),
  keeper: Object.freeze(['粮仓钥匙揣在兜里沉甸甸的，防潮防鼠勤翻晒，绝不损一两粮。', '存粮过冬心不慌，每袋新粮入仓前都得捏捏干湿度才放心。']),
  veteran: Object.freeze(['庄稼活急不得也慢不得，顺着节气摸准地气，收成错不了。', '看云识天、看土选种，老辈传下的门道跟后生们多唠唠才不失传。']),
  cook: Object.freeze(['灶台火旺饭菜香，农忙时多熬两大桶绿豆凉茶送田头，大伙更有劲！', '人是铁饭是钢，把伙食调剂舒坦了，社员下地干活脚底都生风。']),
  craft: Object.freeze(['梁木刨平、锄刃淬火、石堰垒紧，手艺过硬全村农具屋舍才耐用。', '墨斗一弹分毫不差，修好水车粮仓，大伙种地才没有后顾之忧。']),
  medic: Object.freeze(['干活再拼也得顾着身子骨，备好防暑草药和跌打膏，平安最要紧。', '田头刮蹭中暑千万别硬扛，早点喊我瞧瞧，歇足体力才好再上阵。']),
  mill: Object.freeze(['石磨推得匀、麻袋缝得密，把粮食细细加工归整，一点都不糟蹋。', '磨出的新面粉雪白喷香，全队劳作一季就盼着这口实在滋味。'])
});

const ROLE_CRAFT_RULES = Object.freeze([
  [/炊事|酿醋/, 'cook', '炊事帮厨'],
  [/木工|木匠|瓦匠|砌墙|砖窑|铁匠|石匠|编筐|修桥/, 'craft', '匠人好手'],
  [/医生|药农|接生/, 'medic', '赤脚医护'],
  [/磨坊|织布|缝纫/, 'mill', '加工能手']
]);

const STATUS_LINES = Object.freeze({
  sick: Object.freeze(['这会儿身子还在将养，先听大夫话把病养利索，好了马上归队干活！', '躺着也惦记地里的苗，等这阵缓过来，定把落下的工分补回来。', '多亏队里照顾让我休整，喝完这碗草药汤，过两节就能扛锄头了。']),
  tired: Object.freeze(['腿肚直打晃、腰杆也有点发酸，要是能歇半个节气喘口气就美咯。', '连轴转了几场重活，体力快见底了，喝口凉白开咱先缓一缓。', '累得汗珠直往下淌，队长要是人手倒得开，调我回民房歇一歇吧！']),
  highMorale: Object.freeze(['大伙心齐劲足，大喇叭一响浑身都是使不完的力气，今年红旗准拿稳！', '瞧着粮仓渐满、新房起脊，咱红星三小队的日子越过越有奔头！', '全队士气正旺，再难的硬仗咱齐心协力也能抢在节气前头拿下！']),
  lowMorale: Object.freeze(['大伙近来有点犯愁，不过只要口粮稳住、齐心咬牙扛过去，好日子就在前头。', '别泄气，先紧着口粮田和歇脚休整来，缓过这阵坎儿咱们重新振作！', '天道酬勤，就算暂时紧巴些，把地力养起来、人歇好了，照样翻身。']),
  midMorale: Object.freeze(['踏踏实实按节气走，派工不偏不倚，全队日子就能稳稳当当往前迈。', '青禾村一草一木都是大伙双手刨出来的，每天进步一点心里就热乎。', '有空多瞧瞧账本和农技站，把每个社员的特长用在对口活上最省劲。'])
});

const HARVEST_CHATTER = Object.freeze({
  wheat: Object.freeze(['冬小麦开镰咯！麦穗沉甸甸压弯腰，今年口粮底气足得很！', '新麦晒得金黄干爽，打进粮仓全队过夏都不发愁！']),
  dwarf_wheat: Object.freeze(['矮秆麦真抗风，穗大粒饱不倒伏，单产比老麦高出一大截！', '良种矮秆麦喜获丰收，科学种田果然让全队刮目相看！']),
  rice: Object.freeze(['常规稻满田金黄，镰刀刷刷响，新米煮粥能香飘半个村！', '古渠活水润出好稻谷，颗粒归仓，汗水一滴都没白流！']),
  hybrid_rice: Object.freeze(['三系杂交稻大丰收！穗子长得像狗尾巴，把粮仓都快撑满咯！', '杂交良种名不虚传，一亩顶过去一亩半，公社都要来取经啦！']),
  soybean: Object.freeze(['大豆荚摇得哗啦响，既打粮又给土地固氮回血，一举两得！', '收完这茬大豆绿肥，地力呼呼往上涨，下茬主粮准保高产！']),
  rapeseed: Object.freeze(['江淮油菜籽收得满筐满篓，送进榨油坊又能给全队添油香！', '金灿灿的油菜抢收腾茬，既赚工分又不耽误接茬插稻！']),
  sweet_potato: Object.freeze(['一锄头刨出一串胖红薯，耐旱又顶饱，真是旱坡保底的好庄稼！', '红薯堆成小山咯，蒸着甜、晒干耐存，口粮底线守得死死的！']),
  tea: Object.freeze(['春露秋韵采青忙，江南绿茶炒出清香，拿去集市准能换好价！', '北岭坡上的茶芽嫩得掐得出水，采茶工分高，全队干劲更足！']),
  _default: Object.freeze(['又是一茬好收成，颗粒归仓，大伙的工分本记满喜气！', '丰收锣鼓敲起来，汗水换来满仓粮，日子越过越红火！'])
});

function classifyWeather(state) {
  if (!state) return 'sun';
  const w = String(state.weather || '');
  if (state.droughtActive || /旱/.test(w)) return 'drought';
  if (/雨|涝/.test(w)) return 'rain';
  if (/雪|雹/.test(w)) return 'snow';
  if (/风|刮/.test(w)) return 'wind';
  return 'sun';
}

function resolveVoiceSpec(villager) {
  const defaultSpec = getRosterDefaultSpecialtyId(villager);
  const explicitSpec = villager && villager.specialty && villager.specialty.id ? villager.specialty.id : '';
  if (explicitSpec && explicitSpec !== defaultSpec && SPEC_LINES[explicitSpec]) {
    return { key: explicitSpec, label: (SPECIALTIES[explicitSpec] && SPECIALTIES[explicitSpec].name) || '社员' };
  }
  const role = String((villager && villager.role) || '');
  for (let i = 0; i < ROLE_CRAFT_RULES.length; i++) {
    const rule = ROLE_CRAFT_RULES[i];
    if (rule[0].test(role)) return { key: rule[1], label: rule[2] };
  }
  const key = (explicitSpec && SPEC_LINES[explicitSpec]) ? explicitSpec : (SPEC_LINES[defaultSpec] ? defaultSpec : 'veteran');
  return { key, label: (SPECIALTIES[key] && SPECIALTIES[key].name) || '庄稼把式' };
}

function pickFrom(pool, seed, step = 0) {
  return pool[(seed + step) % pool.length];
}

function normalizeOffset(v) {
  return Number.isFinite(v) ? Math.abs(Math.trunc(v)) : 0;
}

export function pickHarvestChatter(villager, cropId, state = null, variantOffset = 0) {
  const key = cropId && HARVEST_CHATTER[cropId] ? cropId : '_default';
  const vKey = (villager && (villager.rosterId || villager.id || villager.name)) || 'villager';
  const termIdx = state && Number.isFinite(state.termIndex) ? state.termIndex : 0;
  const seed = hashSeed(`harvest|${vKey}|${key}|${termIdx}`);
  const line = pickFrom(HARVEST_CHATTER[key], seed, normalizeOffset(variantOffset));
  if (key === '_default' && cropId && CROPS[cropId] && CROPS[cropId].shortName) {
    return `${CROPS[cropId].shortName}收成落地，${line}`;
  }
  return line;
}

export function pickVillagerVoice(villager, state = null, variantOffset = 0) {
  const term = getSolarTerm(state && Number.isFinite(state.termIndex) ? state.termIndex : 2);
  const season = SEASON_LINES[term.season] ? term.season : '春';
  const weatherKind = classifyWeather(state);
  const isSick = Boolean(villager && (villager.sickTerms || 0) > 0);
  const stamina = villager && Number.isFinite(villager.stamina) ? villager.stamina : 85;
  const morale = state && Number.isFinite(state.morale) ? state.morale : 70;
  const spec = resolveVoiceSpec(villager);
  const vKey = (villager && (villager.rosterId || villager.id || villager.name)) || 'villager';
  const seed = hashSeed(`voice|${vKey}|${term.id}|${weatherKind}`);
  const off = normalizeOffset(variantOffset);
  const slot = off % 4;
  const cycle = Math.floor(off / 4);

  const primaryKind = isSick ? 'sick'
    : stamina < 28 ? 'tired'
    : weatherKind !== 'sun' ? 'weather'
    : morale >= 80 ? 'highMorale'
    : morale <= 40 ? 'lowMorale'
    : 'specSeason';

  let mode = primaryKind;
  let step = cycle;
  if (slot === 1) mode = primaryKind === 'specSeason' ? 'season' : 'specSeason';
  else if (slot === 2) mode = primaryKind === 'weather' ? 'season' : 'weather';
  else if (slot === 3) {
    const tiles = state && Array.isArray(state.tiles) ? state.tiles : null;
    const dutyTile = tiles && villager && villager.assignedTileId
      ? tiles.find((t) => t.id === villager.assignedTileId)
      : null;
    if (dutyTile && dutyTile.kind === 'field' && dutyTile.cropId) {
      return { quote: pickHarvestChatter(villager, dutyTile.cropId, state, cycle), tag: '农忙唠嗑', mood: 'cheerful' };
    }
    if (primaryKind === 'highMorale' || primaryKind === 'lowMorale') {
      mode = 'season';
      step = cycle + 1;
    } else {
      mode = morale >= 80 ? 'highMorale' : morale <= 40 ? 'lowMorale' : 'midMorale';
    }
  }

  if (mode === 'sick') return { quote: pickFrom(STATUS_LINES.sick, seed, step), tag: '病休叮嘱', mood: 'weary' };
  if (mode === 'tired') return { quote: pickFrom(STATUS_LINES.tired, seed, step), tag: '歇脚唠嗑', mood: 'weary' };
  if (mode === 'weather') return { quote: pickFrom(WEATHER_LINES[weatherKind], seed, step), tag: `${term.name}·${WEATHER_TAGS[weatherKind]}`, mood: WEATHER_MOODS[weatherKind] };
  if (mode === 'highMorale') return { quote: pickFrom(STATUS_LINES.highMorale, seed, step), tag: `${term.name}·士气高涨`, mood: 'cheerful' };
  if (mode === 'lowMorale') return { quote: pickFrom(STATUS_LINES.lowMorale, seed, step), tag: `${term.name}·鼓劲宽心`, mood: 'weary' };
  if (mode === 'midMorale') return { quote: pickFrom(STATUS_LINES.midMorale, seed, step), tag: '队里家常', mood: 'steady' };
  if (mode === 'season') return { quote: pickFrom(SEASON_LINES[season], seed, step), tag: `${term.name}·${SEASON_TAGS[season]}`, mood: 'steady' };
  return {
    quote: `${pickFrom(SEASON_LEADS[season], seed, step)}${pickFrom(SPEC_LINES[spec.key], seed >>> 3, step)}`,
    tag: `${term.name}·${spec.label}`,
    mood: 'focused'
  };
}
