// 社员小故事模板库（24 篇 1965–1978 江淮乡村有温度的人物小传）
// 4 大主题：老把式传艺（mentorship）、知青下乡（youth）、婚嫁添丁（marriage）、邻里互助/巧手革新（craft）
// 采用紧凑行表编码 + 模块加载期一次性无损解码，确保与原导出对象 100% 深度等价。

const THEME_RAW = `mentorship|老把式传艺|传艺|tier-elder|#7d5936|田埂拜师、手手相传的江淮农艺老规矩。
youth|知青下乡|知青|tier-tech|#3d6f8f|油灯夜读、田间历练的青春与理想。
marriage|婚嫁添丁|喜事|red-flag|#b53126|红纸窗花、一篮红蛋里的乡村烟火与新户落脚。
craft|邻里互助 · 巧手革新|互助|plow|#2f6a37|土法革新农具、风雨共披蓑衣的集体温情。`;

export const STORY_THEME_ORDER = [];
export const STORY_THEMES = Object.fromEntries(
  THEME_RAW.split('\n').map((line) => {
    const [id, name, short, icon, color, desc] = line.split('|');
    STORY_THEME_ORDER.push(id);
    return [id, { id, name, short, icon, color, desc }];
  })
);

const sp = (s) => s.split(' ');
const SEASONS = '春夏秋冬';
const AGES = sp('elder youth adult');
const TIERS = sp('elder half strong tech');
const SPECS = sp('veteran wheat rice livestock water plow manure tech scorer keeper grain seed');
const GENDERS = sp('m f');
const FX_KEYS = sp('partnerExp leadExp morale allExp workpoints allStamina leadStamina partnerStamina reputation grain manure migrationBonusTerms');
const HINT_LABELS = '@ 经验|$ 经验|全队士气|全队经验|工分|全队体力|$ 体力|@ 体力|声望|余粮|农家肥'.split('|');

const decodeList = (code, dict) => [...code].map((ch) => dict[parseInt(ch, 36)]);
const expandTokens = (s) => s.replace(/\$/g, '{lead}').replace(/@/g, '{partner}');

function decodeCond(raw) {
  const [se, mp, mm, vb] = raw.split('/');
  const out = {};
  if (se) out.seasons = [...se].map((ch) => SEASONS[+ch]);
  if (mp) out.minPop = +mp;
  if (mm) out.minMorale = +mm;
  if (vb) out.requireVacantBed = true;
  return out;
}

function decodeCast(raw) {
  const [a, t, s, g] = raw.split('/');
  const out = {};
  if (a) out.ageGroups = decodeList(a, AGES);
  if (t) out.tiers = decodeList(t, TIERS);
  if (s) out.specialties = decodeList(s, SPECS);
  if (g) out.genders = decodeList(g, GENDERS);
  return out;
}

function decodeChoiceFx(rawFx, hintOverride) {
  const effects = {};
  const items = rawFx.split(',').map((p) => {
    const shortMorale = p[0] === 'C';
    const idx = shortMorale ? 2 : p.charCodeAt(0) - 97;
    const val = +p.slice(1);
    effects[FX_KEYS[idx]] = val;
    return { idx, shortMorale, val };
  });
  if (hintOverride) return { effects, hint: expandTokens(hintOverride) };
  const parts = [];
  for (let i = 0; i < items.length; i++) {
    const { idx, shortMorale, val } = items[i];
    const next = items[i + 1];
    const sign = val > 0 ? '+' : '';
    if (idx === 11) {
      parts.push(`迁入率提升 ${val} 节气`);
    } else if (idx === 6 && next && next.idx === 7 && next.val === val) {
      parts.push(`两人体力 ${sign}${val}`);
      i++;
    } else if (idx === 1 && next && next.idx === 0 && next.val === val) {
      parts.push(`$ 与 @ 经验 ${sign}${val}`);
      i++;
    } else {
      parts.push(`${shortMorale ? '士气' : HINT_LABELS[idx]} ${sign}${val}`);
    }
  }
  return { effects, hint: expandTokens(parts.join('，')) };
}

// 紧凑故事表：主行 id(省略 story_)|themeIdx|badge|title|cond|leadCast|partnerCast|text
// 选项行 >choiceId|label|hintOverride(空则由 effects 无损推导)|outcomeText|effects
const STORY_RAW = `seed_listening|0|田埂拜师|清晨抓泥辨地墒|01/4|0/0/0|12/123|天刚蒙蒙亮，$拽着@蹲在熟田埂边，抓起一把湿润黑土攥成团又轻轻一捻：「捏得成团、落地就散，这才是下种最好的火候！光靠蛮力不行，得学会听土地说话。」
>practice_soil|就地跟学半个晌午|@ 熟练经验 +2，$ 经验 +1，士气 +2|@跟着$走遍几块熟田，把抓土辨墒的窍门记进心里，干活越发利索。|a2,b1,c2
>teach_whole_team|喊大伙田头开个现场会|全队熟练经验 +1，工分 +18，全队体力 -2|大伙围成一圈听$示范，虽然多站了会儿脚酸，可全队种地的门道齐齐长进一截！|d1,e18,f-2
>bring_tea|先歇脚喝碗热茶再下地||@替$倒上大碗粗茶，一老一少边喝边聊，情谊越发深厚。|g12,h12,a1,i1
sickle_rhythm|0|麦收窍门|弯腰割麦的顺风手|12/4|02/02/120|12/12|日头渐毒，@割了半亩地已累得直不起腰。$接过镰刀在青石上蘸水磨出寒光，手腕轻带示范：「贴地三寸、顺风斜拉，腰省三成力，麦穗还不掉粒！」
>grind_sickles|照着法子给全队磨一遍镰刀||刀口快了，散落田埂的麦粒明显少了，收归粮仓的谷子多出好几斗！|a2,j35,e15
>pair_harvest|一老一少搭伙包一行慢慢练|$ 与 @ 经验 +2，体力 +8|两人一前一后唱起号子，节拍稳当，手艺练熟了还不累人。|b2,a2,g8,h8
ox_whisper|0|牛棚夜话|老黄牛的脾气账|/3|02//30|12/12|傍晚牛棚里飘着稻草香。$领着@给老黄牛拌温麸皮水：「耕牛跟人一样，春耕前要防乏，夜里添草得切三寸短。把它伺候舒坦了，顶得上五个壮劳力！」
>learn_feeding|认真学铡草拌料与沤肥||@把牛棚拾掇得干净暖和，牛粪草料堆得又高又匀，多沤出两车好肥！|k2,a2,b1
>rest_ox|多给牛添把豆秸，顺便休整||老黄牛吃得欢实，全队见牲口壮实，干活心里更有底。|c4,g10,h10,i1
canal_level|0|土法测水|一碗清水定渠坡|/4|02//450|12/321|修沟引水最怕地势算错倒流。$没用洋仪器，只端来一只盛满清水的粗瓷碗架在竹竿上，教@眯眼三点一线找水平：「水往低处走，差半寸就多挑十担水！」
>draw_map|把全村沟渠坡度画成土图纸||@用红蓝铅笔绘出青禾村水系简图贴在大队部，全队修渠排灌事半功倍！|e25,i2,a2
>dredge_now|趁热打铁清通一段淤沟||清出来的黑河泥顺手抬到田边作底肥，一举两得！|j25,k1,b1,a1
compost_heat|0|积肥绝活|手探肥堆知冷暖|/4|02//60|12|肥坑旁热气腾腾，$卷起袖口直接把手探进沤肥草堆试温，笑着冲@点头：「烫手不烧心，正是发酵熟透的好土杂肥！下到瘦田里，一季就能把地力拉回来。」
>turn_compost|一起翻堆添塘泥多沤一坑||两人挥锹翻出两堆油黑发亮的农家肥，瘦田这下有救了！|k2,a2,g-4,h-4
>record_formula|记下草料塘泥配比推广全队||土配方写上墙，队里每回沤肥成色都比从前匀实不少。|k1,e18,c2
seed_selection|0|穗选留种|金穗田里挑种王|21/4|02//210|/312|开镰前夕，$带着@提着竹篮先钻进金黄麦稻丛里，一株一株剪下最饱满沉甸的大穗单收单晒：「好种出好苗，哪怕今年口粮紧，种粮也绝不能混着吃！」
>separate_seeds|精挑细选留足来年头等种||单晒出来的头等良种金光灿灿，公社农技员来检查时连声夸青禾村有远见。|i3,b2,a2,e15
>share_neighbor|匀出一小袋良种赠给困难邻队||邻队敲锣打鼓送来感谢信，青禾村在公社里的口碑更响亮了！|i5,c4,j-15
oil_lamp_notes|1|油灯夜读|煤油灯下的农技本|/4|/31/78|02|深夜村口万籁俱寂，队部窗纸还透着微黄灯光。$伏在条凳上把白天记下的苗高、雨量、施肥账密密麻麻抄进泛黄笔记本，@悄悄端来一碗热山芋汤。
>compile_manual|整理成《青禾村农时备忘》||厚厚一册农时备忘挂在队部墙上，往后育秧追肥都有了明白账！|e28,b2,i2
>urge_sleep|劝早些吹灯歇息保重身子||$喝完热汤暖了胃，笑着吹灭油灯，第二天精神头十足！|g18,c3,b1
first_blister|1|青春磨砺|掌心的第一个血泡|01/4|1/13|20/20|头一回跟着连干整天水田插秧，$掌心磨出两个亮晶晶的水泡，却咬紧嘴唇不肯先上岸。@见状递过一小卷干净布条和晒干艾草：「好苗子得细水长流，缠好手掌咱慢慢来！」
>wrap_and_stay|缠好布条改做轻省些的递秧活|$ 经验 +2，体力 +8，士气 +3|$把秧苗递得又准又稳，掌心护住了，心气儿也更足！|b2,g8,c3
>hold_praise|晚饭后在大队部表扬这份韧劲||大伙拍手叫好，年轻社员们个个摩拳擦掌，誓要练成能独当一面的好把式。|c5,i2,b1
blackboard_news|1|村口板报|黑板报上的农忙快板|/4/50|12/132|20//80|歇晌时，$捏着半截彩色粉笔在村口黑板报画出一大片金黄稻浪，又请@帮着把队里好人好事编成顺口溜：「东头渠水哗哗响，西院新谷堆满仓！」引得路过社员哈哈大笑。
>weekly_board|定成每节气一期「青禾快板」||黑板报成了全村最热闹的角落，谁家干得漂亮上榜，干劲能管一整季！|c6,i2,e12
>add_tips|顺带抄上节气农谚与防火防旱提醒||既鼓了士气又长了农事见识，连公社干事路过都抄了两句带回乡里。|i3,d1,C2
rain_notebook|1|土气象站|云脚与蚂蚁的晴雨表|12/4|/31/74|02|江淮天气说变就变。$在屋檐下挂起风向小布条与竹筒雨量器，每日对照@口述的「朝霞不出门、燕子低飞雨」做记录，竟连续三次提前报准阵雨！
>advance_dry|提前抢收晾晒场上的粮食||暴雨倾盆前最后一簸箕谷子安全入仓，一粒也没淋湿！|j45,i2,b2
>share_commune|把晴雨记录报送公社农技组||公社专门发来红纸表扬信，夸青禾村土洋结合有科学头脑！|e25,i4,b1
night_school|1|冬闲夜校|寒夜煤油灯扫盲班|30/5|12/31|/20|冬夜风紧，大队部里却热气暖融。$搬出小黑板办起冬闲夜校，一笔一划教@和乡亲们认农具字、算工分账。往常怕算糊涂账的社员这回也能自己拨算盘了。
>teach_accounting|加开一节工分核算与农技识字课||大伙既认了字又懂了账，全队干起活来更加透明齐心！|d1,e22,i3
>cook_ginger|熬一锅红薯姜汤慰劳夜校师生||热腾腾的姜汤喝下肚，大队部的读书声伴着笑声传出老远。|f8,C5,j-15
red_paper_window|2|红纸贴窗|东院窗花红艳艳|/6/58|21///0|21///1|大伙盼了大半年，$和@终于定下婚期！队里不搞铺张，社员们凑出大红纸剪双喜窗花、借来八仙桌与搪瓷脸盆，准备在社员民房院里办一场热热闹闹的新式喜事。
>warm_wedding|批 25 斤余粮办一桌简朴大锅喜面|余粮 -25，全队士气 +9，声望 +3，未来 3 节气迁入率大增|红喜字贴上瓦房窗棂，热乎喜面香飘全村！邻村亲友见青禾村和睦富足，不少人动了投亲落户的念头。|j-25,c9,i3,l3
>gift_tools|公社记分贺喜，赠一对新锄头与红本子|工分 +20，全队士气 +5，新人各得经验 +1、体力 +10|「新事新办、勤俭持家！」这对勤快小夫妻成了全队津津乐道的模范搭档。|e20,c5,b1,a1,g10,h10,l2
newborn_eggs|2|喜添新丁|竹篮里的红鸡蛋|/6/55|2///1|02|民房院里传来响亮啼哭，队里添了个白白胖胖的新娃娃！$家院门一大早就挤满道喜的乡亲，@提着一篮染得通红的煮鸡蛋和小米笑得合不拢嘴：「人丁兴旺，青禾村越过越有盼头！」
>share_eggs|全队分红蛋贺喜，放半天假贴补营养||人人手里攥着温热红鸡蛋，院里笑声不断，连邻村都听说青禾村日子过得红火！|c8,f8,j-20,l3
>plant_tree|在院角栽棵小槐树记入村志||小槐树苗迎风舒叶，村志里又添上一笔温暖的「喜添新丁」佳话。|i4,c5,l2
matchmaker_ridge|2|田埂牵线|树荫下的热心媒人话|/6|02|12|午歇大槐树下，$摇着蒲扇打量勤快实诚的@，忽然一拍大腿：「邻村表妹家姑娘手脚利落又能织布，正打听咱青禾村有没有踏实后生，不如趁赶集日见个面！」
>arrange_meet|爽快应下，趁赶集去说合||两下聊得投缘，女方家听说青禾村粮仓满、民房整洁，连连点头称赞！|c5,i2,l3
>focus_harvest|笑着说等抢完这茬粮再摆酒||@红着脸一头扎进地里干得更起劲，大伙笑称这是「添了双倍干劲」！|a2,e18,C3
dowry_chest|2|工余巧作|散发清香的樟木箱|/5|20//50|12|队里有年轻社员筹备婚事却买不起城里家具。$趁雨天工余拾掇出几块陈年樟木料，带着@刨花打榫、抹上桐油，竟亲手打出两只严丝合缝的樟木衣箱。
>gift_couple|热热闹闹抬去当集体贺礼||樟木箱摆进新房满屋清香，大伙都说在青禾村成家最暖心！|c7,i3,l2
>open_carpenter|顺势搭个木工角顺手修补队里农具||不但婚事办得体面，队里十几把松了木柄的锄头铁锹也全修得结结实实！|e25,b2,a2
housewarming_noodles|2|新居落脚|青砖瓦房吃喜面|/5//1|20|12|新腾出的社员民房宽敞透亮，$和@烧起新灶擀出长长手擀面，热气顺着青瓦飘过村道：「屋子空着就等着迎新乡亲，谁家亲戚想来落户尽管来！」
>invite_neighbors|托赶集社员传话欢迎新户迁入|全队士气 +6，声望 +2，迁入率大幅提升 4 节气|青禾村新房宽敞、粮足人和的好消息传遍十里八乡，申请落户的乡亲络绎不绝！|c6,i2,l4
>feast_team|先请全队社员吃顿热面歇歇脚||一人一大海碗葱花喜面下肚，浑身乏气一扫而空！|f12,C6,j-20
threshing_roller|3|土法革新|改良石磙打谷飞快|/4|21//571|02|晒谷场老石磙转起来沉重又费牛力。$琢磨了两天，找来硬枣木给轴心车出木轴套，再抹上菜籽油润滑；@套牛一试，石磙转得呼呼生风，碎米还少了一大半！
>promote_roller|把改装法子全队推广||脱粒效率蹭蹭上涨，晒谷场一天的活半天就干完，净粮也多收了几十斤！|e30,j40,b2
>reward_inventor|给革新巧手记头功上红榜||大队部红纸表扬贴出来，全队掀起一股钻研农具土法革新的热潮！|i4,c4,b2
shared_raincoat|3|风雨同舟|共披一件棕蓑衣|012/4|20|12|黑云翻墨，骤雨眼看砸下来，晒场上还有半场新谷没装袋！$一把把唯一一件棕蓑衣披到@肩上，两人喊着号子飞快装筐扛仓，淋成落汤鸡却保住了满地金黄谷子。
>dry_clothes|赶紧生火烤衣喝姜水，记一笔抢粮功||火盆烤得暖烘烘，抢进仓的谷子一粒没发芽，大伙心里比火还热！|j45,c5,g6,h6
>weave_raincoats|雨停后组织编织一批新蓑衣斗笠||队里库房多了十几件新蓑衣，往后风雨抢收再不怕淋湿着凉！|e22,i2,b1,a1
bamboo_winnow|3|雨日副业|檐下巧手编竹筐|/4|02//690|12|淅沥小雨下不了地，$和@带着社员围坐队部廊下剖竹篾，竹丝在指尖翻飞，半天功夫便修补好十几个破粪筐，还新编出六只圆润结实的晒谷簸箕。
>equip_fields|分发给积肥组与粮仓使用||新粪筐不漏泥、新簸箕扬谷净，农忙时节样样趁手！|k2,e18,b1
>trade_coop|多余簸箕交供销社换回补贴粮||供销社夸青禾村竹编手艺地道，顺手多换回来一袋实打实的余粮！|j50,i2
midnight_sluice|3|深夜巡渠|马灯下的堤坝蚁穴|12/4|20//450|/21|上游水势猛涨，$放心不下，半夜提着马灯邀@沿渠堤巡查，果然在拐弯处发现一处冒浑水的蚁穴管涌！两人连忙扛草袋填黏土，生生堵住了决口险情。
>reinforce_bank|天亮后全队加固整段渠堤||青石黏土把渠堤夯得铁桶一般，下游禾苗安然无恙，公社通报表扬！|i4,e28,b2,a2
>rest_heroes|特批两位护渠功臣休假一天并加餐||「护住集体的渠，队里绝不亏待功臣！」全队人心贴得更紧了。|g20,h20,c6,i2
herb_soup|3|田头送暖|地头大桶绿豆姜茶|/4|201///1|21|农忙正紧，$和@天不亮就支起大铁锅，按节气熬了满满两挑清凉解暑的绿豆汤（寒天则是驱寒红糖姜茶），一步一晃挑到田埂边给大伙盛满粗瓷碗。
>drink_together|歇一刻钟全队痛快喝碗热茶/凉汤||清甜甘润落进喉咙，汗水与寒意一扫而空，社员们笑声朗朗重返岗位！|f11,c5
>pack_for_builders|优先多盛给重活工地与远田社员||重活工地上的汉子们喝完直竖大拇指，施工进度嗖嗖往前赶！|f7,e20,i2
abacus_audit|3|公道人心|算盘珠子一分不差|/5|20//89|21|傍晚收工，$把工分总账与粮仓出入台账一页页摊在院心方桌上，请@当众复核每一笔算盘珠子。账目清清爽爽，一斤粮、半分工都不含糊！
>post_ledger|每节气把工分明细张榜公示||「咱青禾村的账本经得起晒太阳！」社员心里敞亮，干活更卖力。|i4,c5,b2
>audit_granary|顺带盘点仓底扫出散粮归仓||边边角角清扫归拢，又多清点出几十斤好粮，丝毫未糟蹋！|j35,e18,b1
first_furrow|0|开春头犁|青禾坡上的开年第一犁|01/4|02//a0|12|春风刚吹软田埂，$就领着@踩着露水试犁头。老把式手把手教怎么看墒情定深浅：「浅了扎不住根，深了翻起生土，犁尖稳在四寸半才出好苗！」
>mark_furrow_depth|在犁辕刻上刻度供全队传看||新老社员照着刻度齐刷刷开出笔直墒沟，开年头一茬活儿赢得满堂彩！|a2,e18,i2
>extra_green_manure|趁墒多翻一轮河泥草灰压底肥||肥沃泥灰均匀翻进耕层，今年头茬庄稼的底气更足了！|k2,c4,b1
winter_seed_hearth|3|围炉选种|冬夜火塘挑饱满穗种|23/4|20//ba9|12|窗外霜风阵阵，屋里炭火噼啪作响。$在竹匾上摊开秋收留下的稻麦穗头，带着@借着煤油灯一粒粒挑出最饱满匀称的良种，装进防潮瓦坛封口写上年份。
>seal_seed_jars|单立一排「青禾良种坛」留待来年||瓦坛码得整整齐齐，来年开春播下这批好种，准保出苗又齐又壮！|i3,b1,a2
>roast_sweet_potatoes|火塘边烤一锅红薯慰劳选种社员||香喷喷的烤红薯掰开冒热气，冬夜选种干得热火朝天！|f8,c5,e14`;

export const VILLAGER_STORY_TEMPLATES = [];
for (const line of STORY_RAW.split('\n')) {
  if (line[0] === '>') {
    const [id, label, hintOverride, outcomeText, fx] = line.slice(1).split('|');
    const { effects, hint } = decodeChoiceFx(fx, hintOverride);
    VILLAGER_STORY_TEMPLATES[VILLAGER_STORY_TEMPLATES.length - 1].choices.push({
      id,
      label: expandTokens(label),
      hint,
      outcomeText: expandTokens(outcomeText),
      effects
    });
  } else {
    const [sid, tidx, badge, title, cond, lead, partner, text] = line.split('|');
    VILLAGER_STORY_TEMPLATES.push({
      id: 'story_' + sid,
      theme: STORY_THEME_ORDER[+tidx],
      badge,
      title,
      conditions: decodeCond(cond),
      cast: { lead: decodeCast(lead), partner: decodeCast(partner) },
      text: expandTokens(text),
      choices: []
    });
  }
}

export const VILLAGER_STORY_BY_ID = Object.fromEntries(
  VILLAGER_STORY_TEMPLATES.map((t) => [t.id, t])
);

export function getStoryTemplate(id) {
  return VILLAGER_STORY_BY_ID[id] || null;
}
