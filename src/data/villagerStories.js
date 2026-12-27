// 社员小故事模板库（22 篇 1965–1978 江淮乡村有温度的人物小传）
// 4 大主题：老把式传艺（mentorship）、知青下乡（youth）、婚嫁添丁（marriage）、邻里互助/巧手革新（craft）

export const STORY_THEMES = {
  mentorship: {
    id: 'mentorship',
    name: '老把式传艺',
    short: '传艺',
    icon: 'tier-elder',
    color: '#7d5936',
    desc: '田埂拜师、手手相传的江淮农艺老规矩。'
  },
  youth: {
    id: 'youth',
    name: '知青下乡',
    short: '知青',
    icon: 'tier-tech',
    color: '#3d6f8f',
    desc: '油灯夜读、田间历练的青春与理想。'
  },
  marriage: {
    id: 'marriage',
    name: '婚嫁添丁',
    short: '喜事',
    icon: 'red-flag',
    color: '#b53126',
    desc: '红纸窗花、一篮红蛋里的乡村烟火与新户落脚。'
  },
  craft: {
    id: 'craft',
    name: '邻里互助 · 巧手革新',
    short: '互助',
    icon: 'plow',
    color: '#2f6a37',
    desc: '土法革新农具、风雨共披蓑衣的集体温情。'
  }
};

export const STORY_THEME_ORDER = ['mentorship', 'youth', 'marriage', 'craft'];

/**
 * 22 个社员小故事模板
 * cast.lead / cast.partner 按条件动态匹配 state.villagers 中的在队社员（未病休优先）。
 */
export const VILLAGER_STORY_TEMPLATES = [
  // ================= 一、老把式传艺（6 篇） =================
  {
    id: 'story_seed_listening',
    theme: 'mentorship',
    badge: '田埂拜师',
    title: '清晨抓泥辨地墒',
    conditions: { seasons: ['春', '夏'], minPop: 4 },
    cast: {
      lead: { ageGroups: ['elder'], tiers: ['elder'], specialties: ['veteran'] },
      partner: { ageGroups: ['youth', 'adult'], tiers: ['half', 'strong', 'tech'] }
    },
    text: '天刚蒙蒙亮，{lead}拽着{partner}蹲在熟田埂边，抓起一把湿润黑土攥成团又轻轻一捻：「捏得成团、落地就散，这才是下种最好的火候！光靠蛮力不行，得学会听土地说话。」',
    choices: [
      {
        id: 'practice_soil',
        label: '就地跟学半个晌午',
        hint: '{partner} 熟练经验 +2，{lead} 经验 +1，士气 +2',
        outcomeText: '{partner}跟着{lead}走遍几块熟田，把抓土辨墒的窍门记进心里，干活越发利索。',
        effects: { partnerExp: 2, leadExp: 1, morale: 2 }
      },
      {
        id: 'teach_whole_team',
        label: '喊大伙田头开个现场会',
        hint: '全队熟练经验 +1，工分 +18，全队体力 -2',
        outcomeText: '大伙围成一圈听{lead}示范，虽然多站了会儿脚酸，可全队种地的门道齐齐长进一截！',
        effects: { allExp: 1, workpoints: 18, allStamina: -2 }
      },
      {
        id: 'bring_tea',
        label: '先歇脚喝碗热茶再下地',
        hint: '两人体力 +12，{partner} 经验 +1，声望 +1',
        outcomeText: '{partner}替{lead}倒上大碗粗茶，一老一少边喝边聊，情谊越发深厚。',
        effects: { leadStamina: 12, partnerStamina: 12, partnerExp: 1, reputation: 1 }
      }
    ]
  },
  {
    id: 'story_sickle_rhythm',
    theme: 'mentorship',
    badge: '麦收窍门',
    title: '弯腰割麦的顺风手',
    conditions: { seasons: ['夏', '秋'], minPop: 4 },
    cast: {
      lead: { ageGroups: ['elder', 'adult'], tiers: ['elder', 'strong'], specialties: ['wheat', 'rice', 'veteran'] },
      partner: { ageGroups: ['youth', 'adult'], tiers: ['half', 'strong'] }
    },
    text: '日头渐毒，{partner}割了半亩地已累得直不起腰。{lead}接过镰刀在青石上蘸水磨出寒光，手腕轻带示范：「贴地三寸、顺风斜拉，腰省三成力，麦穗还不掉粒！」',
    choices: [
      {
        id: 'grind_sickles',
        label: '照着法子给全队磨一遍镰刀',
        hint: '{partner} 经验 +2，余粮 +35，工分 +15',
        outcomeText: '刀口快了，散落田埂的麦粒明显少了，收归粮仓的谷子多出好几斗！',
        effects: { partnerExp: 2, grain: 35, workpoints: 15 }
      },
      {
        id: 'pair_harvest',
        label: '一老一少搭伙包一行慢慢练',
        hint: '{lead} 与 {partner} 经验 +2，体力 +8',
        outcomeText: '两人一前一后唱起号子，节拍稳当，手艺练熟了还不累人。',
        effects: { leadExp: 2, partnerExp: 2, leadStamina: 8, partnerStamina: 8 }
      }
    ]
  },
  {
    id: 'story_ox_whisper',
    theme: 'mentorship',
    badge: '牛棚夜话',
    title: '老黄牛的脾气账',
    conditions: { minPop: 3 },
    cast: {
      lead: { specialties: ['livestock', 'veteran'], ageGroups: ['elder', 'adult'] },
      partner: { ageGroups: ['youth', 'adult'], tiers: ['half', 'strong'] }
    },
    text: '傍晚牛棚里飘着稻草香。{lead}领着{partner}给老黄牛拌温麸皮水：「耕牛跟人一样，春耕前要防乏，夜里添草得切三寸短。把它伺候舒坦了，顶得上五个壮劳力！」',
    choices: [
      {
        id: 'learn_feeding',
        label: '认真学铡草拌料与沤肥',
        hint: '农家肥 +2，{partner} 经验 +2，{lead} 经验 +1',
        outcomeText: '{partner}把牛棚拾掇得干净暖和，牛粪草料堆得又高又匀，多沤出两车好肥！',
        effects: { manure: 2, partnerExp: 2, leadExp: 1 }
      },
      {
        id: 'rest_ox',
        label: '多给牛添把豆秸，顺便休整',
        hint: '全队士气 +4，两人体力 +10，声望 +1',
        outcomeText: '老黄牛吃得欢实，全队见牲口壮实，干活心里更有底。',
        effects: { morale: 4, leadStamina: 10, partnerStamina: 10, reputation: 1 }
      }
    ]
  },
  {
    id: 'story_canal_level',
    theme: 'mentorship',
    badge: '土法测水',
    title: '一碗清水定渠坡',
    conditions: { minPop: 4 },
    cast: {
      lead: { specialties: ['water', 'plow', 'veteran'], ageGroups: ['elder', 'adult'] },
      partner: { ageGroups: ['youth', 'adult'], tiers: ['tech', 'strong', 'half'] }
    },
    text: '修沟引水最怕地势算错倒流。{lead}没用洋仪器，只端来一只盛满清水的粗瓷碗架在竹竿上，教{partner}眯眼三点一线找水平：「水往低处走，差半寸就多挑十担水！」',
    choices: [
      {
        id: 'draw_map',
        label: '把全村沟渠坡度画成土图纸',
        hint: '工分 +25，声望 +2，{partner} 经验 +2',
        outcomeText: '{partner}用红蓝铅笔绘出青禾村水系简图贴在大队部，全队修渠排灌事半功倍！',
        effects: { workpoints: 25, reputation: 2, partnerExp: 2 }
      },
      {
        id: 'dredge_now',
        label: '趁热打铁清通一段淤沟',
        hint: '余粮 +25，农家肥 +1，{lead} 与 {partner} 经验 +1',
        outcomeText: '清出来的黑河泥顺手抬到田边作底肥，一举两得！',
        effects: { grain: 25, manure: 1, leadExp: 1, partnerExp: 1 }
      }
    ]
  },
  {
    id: 'story_compost_heat',
    theme: 'mentorship',
    badge: '积肥绝活',
    title: '手探肥堆知冷暖',
    conditions: { minPop: 4 },
    cast: {
      lead: { specialties: ['manure', 'veteran'], ageGroups: ['elder', 'adult'] },
      partner: { ageGroups: ['youth', 'adult'] }
    },
    text: '肥坑旁热气腾腾，{lead}卷起袖口直接把手探进沤肥草堆试温，笑着冲{partner}点头：「烫手不烧心，正是发酵熟透的好土杂肥！下到瘦田里，一季就能把地力拉回来。」',
    choices: [
      {
        id: 'turn_compost',
        label: '一起翻堆添塘泥多沤一坑',
        hint: '农家肥 +2，{partner} 经验 +2，两人体力 -4',
        outcomeText: '两人挥锹翻出两堆油黑发亮的农家肥，瘦田这下有救了！',
        effects: { manure: 2, partnerExp: 2, leadStamina: -4, partnerStamina: -4 }
      },
      {
        id: 'record_formula',
        label: '记下草料塘泥配比推广全队',
        hint: '农家肥 +1，工分 +18，全队士气 +2',
        outcomeText: '土配方写上墙，队里每回沤肥成色都比从前匀实不少。',
        effects: { manure: 1, workpoints: 18, morale: 2 }
      }
    ]
  },
  {
    id: 'story_seed_selection',
    theme: 'mentorship',
    badge: '穗选留种',
    title: '金穗田里挑种王',
    conditions: { seasons: ['秋', '夏'], minPop: 4 },
    cast: {
      lead: { ageGroups: ['elder', 'adult'], specialties: ['rice', 'wheat', 'veteran'] },
      partner: { tiers: ['tech', 'half', 'strong'] }
    },
    text: '开镰前夕，{lead}带着{partner}提着竹篮先钻进金黄麦稻丛里，一株一株剪下最饱满沉甸的大穗单收单晒：「好种出好苗，哪怕今年口粮紧，种粮也绝不能混着吃！」',
    choices: [
      {
        id: 'separate_seeds',
        label: '精挑细选留足来年头等种',
        hint: '声望 +3，{lead} 与 {partner} 经验 +2，工分 +15',
        outcomeText: '单晒出来的头等良种金光灿灿，公社农技员来检查时连声夸青禾村有远见。',
        effects: { reputation: 3, leadExp: 2, partnerExp: 2, workpoints: 15 }
      },
      {
        id: 'share_neighbor',
        label: '匀出一小袋良种赠给困难邻队',
        hint: '声望 +5，全队士气 +4，余粮 -15',
        outcomeText: '邻队敲锣打鼓送来感谢信，青禾村在公社里的口碑更响亮了！',
        effects: { reputation: 5, morale: 4, grain: -15 }
      }
    ]
  },

  // ================= 二、知青下乡（5 篇） =================
  {
    id: 'story_oil_lamp_notes',
    theme: 'youth',
    badge: '油灯夜读',
    title: '煤油灯下的农技本',
    conditions: { minPop: 4 },
    cast: {
      lead: { tiers: ['tech', 'half'], specialties: ['tech', 'scorer'] },
      partner: { ageGroups: ['elder', 'adult'] }
    },
    text: '深夜村口万籁俱寂，队部窗纸还透着微黄灯光。{lead}伏在条凳上把白天记下的苗高、雨量、施肥账密密麻麻抄进泛黄笔记本，{partner}悄悄端来一碗热山芋汤。',
    choices: [
      {
        id: 'compile_manual',
        label: '整理成《青禾村农时备忘》',
        hint: '工分 +28，{lead} 经验 +2，声望 +2',
        outcomeText: '厚厚一册农时备忘挂在队部墙上，往后育秧追肥都有了明白账！',
        effects: { workpoints: 28, leadExp: 2, reputation: 2 }
      },
      {
        id: 'urge_sleep',
        label: '劝早些吹灯歇息保重身子',
        hint: '{lead} 体力 +18，全队士气 +3，{lead} 经验 +1',
        outcomeText: '{lead}喝完热汤暖了胃，笑着吹灭油灯，第二天精神头十足！',
        effects: { leadStamina: 18, morale: 3, leadExp: 1 }
      }
    ]
  },
  {
    id: 'story_first_blister',
    theme: 'youth',
    badge: '青春磨砺',
    title: '掌心的第一个血泡',
    conditions: { seasons: ['春', '夏'], minPop: 4 },
    cast: {
      lead: { ageGroups: ['youth'], tiers: ['half', 'tech'] },
      partner: { ageGroups: ['adult', 'elder'], tiers: ['strong', 'elder'] }
    },
    text: '头一回跟着连干整天水田插秧，{lead}掌心磨出两个亮晶晶的水泡，却咬紧嘴唇不肯先上岸。{partner}见状递过一小卷干净布条和晒干艾草：「好苗子得细水长流，缠好手掌咱慢慢来！」',
    choices: [
      {
        id: 'wrap_and_stay',
        label: '缠好布条改做轻省些的递秧活',
        hint: '{lead} 经验 +2，体力 +8，士气 +3',
        outcomeText: '{lead}把秧苗递得又准又稳，掌心护住了，心气儿也更足！',
        effects: { leadExp: 2, leadStamina: 8, morale: 3 }
      },
      {
        id: 'hold_praise',
        label: '晚饭后在大队部表扬这份韧劲',
        hint: '全队士气 +5，声望 +2，{lead} 经验 +1',
        outcomeText: '大伙拍手叫好，年轻社员们个个摩拳擦掌，誓要练成能独当一面的好把式。',
        effects: { morale: 5, reputation: 2, leadExp: 1 }
      }
    ]
  },
  {
    id: 'story_blackboard_news',
    theme: 'youth',
    badge: '村口板报',
    title: '黑板报上的农忙快板',
    conditions: { minMorale: 50, minPop: 4 },
    cast: {
      lead: { ageGroups: ['youth', 'adult'], tiers: ['half', 'tech', 'strong'] },
      partner: { specialties: ['scorer', 'veteran'], ageGroups: ['adult', 'elder'] }
    },
    text: '歇晌时，{lead}捏着半截彩色粉笔在村口黑板报画出一大片金黄稻浪，又请{partner}帮着把队里好人好事编成顺口溜：「东头渠水哗哗响，西院新谷堆满仓！」引得路过社员哈哈大笑。',
    choices: [
      {
        id: 'weekly_board',
        label: '定成每节气一期「青禾快板」',
        hint: '全队士气 +6，声望 +2，工分 +12',
        outcomeText: '黑板报成了全村最热闹的角落，谁家干得漂亮上榜，干劲能管一整季！',
        effects: { morale: 6, reputation: 2, workpoints: 12 }
      },
      {
        id: 'add_tips',
        label: '顺带抄上节气农谚与防火防旱提醒',
        hint: '声望 +3，全队经验 +1，士气 +2',
        outcomeText: '既鼓了士气又长了农事见识，连公社干事路过都抄了两句带回乡里。',
        effects: { reputation: 3, allExp: 1, morale: 2 }
      }
    ]
  },
  {
    id: 'story_rain_notebook',
    theme: 'youth',
    badge: '土气象站',
    title: '云脚与蚂蚁的晴雨表',
    conditions: { seasons: ['夏', '秋'], minPop: 4 },
    cast: {
      lead: { tiers: ['tech', 'half'], specialties: ['tech', 'water'] },
      partner: { ageGroups: ['elder', 'adult'] }
    },
    text: '江淮天气说变就变。{lead}在屋檐下挂起风向小布条与竹筒雨量器，每日对照{partner}口述的「朝霞不出门、燕子低飞雨」做记录，竟连续三次提前报准阵雨！',
    choices: [
      {
        id: 'advance_dry',
        label: '提前抢收晾晒场上的粮食',
        hint: '余粮 +45，声望 +2，{lead} 经验 +2',
        outcomeText: '暴雨倾盆前最后一簸箕谷子安全入仓，一粒也没淋湿！',
        effects: { grain: 45, reputation: 2, leadExp: 2 }
      },
      {
        id: 'share_commune',
        label: '把晴雨记录报送公社农技组',
        hint: '工分 +25，声望 +4，{lead} 经验 +1',
        outcomeText: '公社专门发来红纸表扬信，夸青禾村土洋结合有科学头脑！',
        effects: { workpoints: 25, reputation: 4, leadExp: 1 }
      }
    ]
  },
  {
    id: 'story_night_school',
    theme: 'youth',
    badge: '冬闲夜校',
    title: '寒夜煤油灯扫盲班',
    conditions: { seasons: ['冬', '春'], minPop: 5 },
    cast: {
      lead: { tiers: ['tech', 'half'], ageGroups: ['youth', 'adult'] },
      partner: { tiers: ['strong', 'elder'] }
    },
    text: '冬夜风紧，大队部里却热气暖融。{lead}搬出小黑板办起冬闲夜校，一笔一划教{partner}和乡亲们认农具字、算工分账。往常怕算糊涂账的社员这回也能自己拨算盘了。',
    choices: [
      {
        id: 'teach_accounting',
        label: '加开一节工分核算与农技识字课',
        hint: '全队经验 +1，工分 +22，声望 +3',
        outcomeText: '大伙既认了字又懂了账，全队干起活来更加透明齐心！',
        effects: { allExp: 1, workpoints: 22, reputation: 3 }
      },
      {
        id: 'cook_ginger',
        label: '熬一锅红薯姜汤慰劳夜校师生',
        hint: '全队体力 +8，士气 +5，余粮 -15',
        outcomeText: '热腾腾的姜汤喝下肚，大队部的读书声伴着笑声传出老远。',
        effects: { allStamina: 8, morale: 5, grain: -15 }
      }
    ]
  },

  // ================= 三、婚嫁添丁（5 篇） =================
  {
    id: 'story_red_paper_window',
    theme: 'marriage',
    badge: '红纸贴窗',
    title: '东院窗花红艳艳',
    conditions: { minMorale: 58, minPop: 6 },
    cast: {
      lead: { ageGroups: ['adult', 'youth'], genders: ['m'] },
      partner: { ageGroups: ['adult', 'youth'], genders: ['f'] }
    },
    text: '大伙盼了大半年，{lead}和{partner}终于定下婚期！队里不搞铺张，社员们凑出大红纸剪双喜窗花、借来八仙桌与搪瓷脸盆，准备在社员民房院里办一场热热闹闹的新式喜事。',
    choices: [
      {
        id: 'warm_wedding',
        label: '批 25 斤余粮办一桌简朴大锅喜面',
        hint: '余粮 -25，全队士气 +9，声望 +3，未来 3 节气迁入率大增',
        outcomeText: '红喜字贴上瓦房窗棂，热乎喜面香飘全村！邻村亲友见青禾村和睦富足，不少人动了投亲落户的念头。',
        effects: { grain: -25, morale: 9, reputation: 3, migrationBonusTerms: 3 }
      },
      {
        id: 'gift_tools',
        label: '公社记分贺喜，赠一对新锄头与红本子',
        hint: '工分 +20，全队士气 +5，新人各得经验 +1、体力 +10',
        outcomeText: '「新事新办、勤俭持家！」这对勤快小夫妻成了全队津津乐道的模范搭档。',
        effects: { workpoints: 20, morale: 5, leadExp: 1, partnerExp: 1, leadStamina: 10, partnerStamina: 10, migrationBonusTerms: 2 }
      }
    ]
  },
  {
    id: 'story_newborn_eggs',
    theme: 'marriage',
    badge: '喜添新丁',
    title: '竹篮里的红鸡蛋',
    conditions: { minPop: 6, minMorale: 55 },
    cast: {
      lead: { genders: ['f'], ageGroups: ['adult'] },
      partner: { ageGroups: ['elder', 'adult'] }
    },
    text: '民房院里传来响亮啼哭，队里添了个白白胖胖的新娃娃！{lead}家院门一大早就挤满道喜的乡亲，{partner}提着一篮染得通红的煮鸡蛋和小米笑得合不拢嘴：「人丁兴旺，青禾村越过越有盼头！」',
    choices: [
      {
        id: 'share_eggs',
        label: '全队分红蛋贺喜，放半天假贴补营养',
        hint: '全队士气 +8，全队体力 +8，余粮 -20，迁入率提升 3 节气',
        outcomeText: '人人手里攥着温热红鸡蛋，院里笑声不断，连邻村都听说青禾村日子过得红火！',
        effects: { morale: 8, allStamina: 8, grain: -20, migrationBonusTerms: 3 }
      },
      {
        id: 'plant_tree',
        label: '在院角栽棵小槐树记入村志',
        hint: '声望 +4，全队士气 +5，迁入率提升 2 节气',
        outcomeText: '小槐树苗迎风舒叶，村志里又添上一笔温暖的「喜添新丁」佳话。',
        effects: { reputation: 4, morale: 5, migrationBonusTerms: 2 }
      }
    ]
  },
  {
    id: 'story_matchmaker_ridge',
    theme: 'marriage',
    badge: '田埂牵线',
    title: '树荫下的热心媒人话',
    conditions: { minPop: 6 },
    cast: {
      lead: { ageGroups: ['elder', 'adult'] },
      partner: { ageGroups: ['youth', 'adult'] }
    },
    text: '午歇大槐树下，{lead}摇着蒲扇打量勤快实诚的{partner}，忽然一拍大腿：「邻村表妹家姑娘手脚利落又能织布，正打听咱青禾村有没有踏实后生，不如趁赶集日见个面！」',
    choices: [
      {
        id: 'arrange_meet',
        label: '爽快应下，趁赶集去说合',
        hint: '全队士气 +5，声望 +2，迁入率提升 3 节气',
        outcomeText: '两下聊得投缘，女方家听说青禾村粮仓满、民房整洁，连连点头称赞！',
        effects: { morale: 5, reputation: 2, migrationBonusTerms: 3 }
      },
      {
        id: 'focus_harvest',
        label: '笑着说等抢完这茬粮再摆酒',
        hint: '{partner} 经验 +2，工分 +18，士气 +3',
        outcomeText: '{partner}红着脸一头扎进地里干得更起劲，大伙笑称这是「添了双倍干劲」！',
        effects: { partnerExp: 2, workpoints: 18, morale: 3 }
      }
    ]
  },
  {
    id: 'story_dowry_chest',
    theme: 'marriage',
    badge: '工余巧作',
    title: '散发清香的樟木箱',
    conditions: { minPop: 5 },
    cast: {
      lead: { specialties: ['plow', 'veteran'], ageGroups: ['adult', 'elder'] },
      partner: { ageGroups: ['youth', 'adult'] }
    },
    text: '队里有年轻社员筹备婚事却买不起城里家具。{lead}趁雨天工余拾掇出几块陈年樟木料，带着{partner}刨花打榫、抹上桐油，竟亲手打出两只严丝合缝的樟木衣箱。',
    choices: [
      {
        id: 'gift_couple',
        label: '热热闹闹抬去当集体贺礼',
        hint: '全队士气 +7，声望 +3，迁入率提升 2 节气',
        outcomeText: '樟木箱摆进新房满屋清香，大伙都说在青禾村成家最暖心！',
        effects: { morale: 7, reputation: 3, migrationBonusTerms: 2 }
      },
      {
        id: 'open_carpenter',
        label: '顺势搭个木工角顺手修补队里农具',
        hint: '工分 +25，{lead} 与 {partner} 经验 +2',
        outcomeText: '不但婚事办得体面，队里十几把松了木柄的锄头铁锹也全修得结结实实！',
        effects: { workpoints: 25, leadExp: 2, partnerExp: 2 }
      }
    ]
  },
  {
    id: 'story_housewarming_noodles',
    theme: 'marriage',
    badge: '新居落脚',
    title: '青砖瓦房吃喜面',
    conditions: { requireVacantBed: true, minPop: 5 },
    cast: {
      lead: { ageGroups: ['adult', 'elder'] },
      partner: { ageGroups: ['youth', 'adult'] }
    },
    text: '新腾出的社员民房宽敞透亮，{lead}和{partner}烧起新灶擀出长长手擀面，热气顺着青瓦飘过村道：「屋子空着就等着迎新乡亲，谁家亲戚想来落户尽管来！」',
    choices: [
      {
        id: 'invite_neighbors',
        label: '托赶集社员传话欢迎新户迁入',
        hint: '全队士气 +6，声望 +2，迁入率大幅提升 4 节气',
        outcomeText: '青禾村新房宽敞、粮足人和的好消息传遍十里八乡，申请落户的乡亲络绎不绝！',
        effects: { morale: 6, reputation: 2, migrationBonusTerms: 4 }
      },
      {
        id: 'feast_team',
        label: '先请全队社员吃顿热面歇歇脚',
        hint: '全队体力 +12，士气 +6，余粮 -20',
        outcomeText: '一人一大海碗葱花喜面下肚，浑身乏气一扫而空！',
        effects: { allStamina: 12, morale: 6, grain: -20 }
      }
    ]
  },

  // ================= 四、邻里互助 / 巧手革新（6 篇） =================
  {
    id: 'story_threshing_roller',
    theme: 'craft',
    badge: '土法革新',
    title: '改良石磙打谷飞快',
    conditions: { minPop: 4 },
    cast: {
      lead: { specialties: ['plow', 'tech', 'wheat'], ageGroups: ['adult', 'youth'] },
      partner: { ageGroups: ['elder', 'adult'] }
    },
    text: '晒谷场老石磙转起来沉重又费牛力。{lead}琢磨了两天，找来硬枣木给轴心车出木轴套，再抹上菜籽油润滑；{partner}套牛一试，石磙转得呼呼生风，碎米还少了一大半！',
    choices: [
      {
        id: 'promote_roller',
        label: '把改装法子全队推广',
        hint: '工分 +30，余粮 +40，{lead} 经验 +2',
        outcomeText: '脱粒效率蹭蹭上涨，晒谷场一天的活半天就干完，净粮也多收了几十斤！',
        effects: { workpoints: 30, grain: 40, leadExp: 2 }
      },
      {
        id: 'reward_inventor',
        label: '给革新巧手记头功上红榜',
        hint: '声望 +4，全队士气 +4，{lead} 经验 +2',
        outcomeText: '大队部红纸表扬贴出来，全队掀起一股钻研农具土法革新的热潮！',
        effects: { reputation: 4, morale: 4, leadExp: 2 }
      }
    ]
  },
  {
    id: 'story_shared_raincoat',
    theme: 'craft',
    badge: '风雨同舟',
    title: '共披一件棕蓑衣',
    conditions: { seasons: ['春', '夏', '秋'], minPop: 4 },
    cast: {
      lead: { ageGroups: ['adult', 'elder'] },
      partner: { ageGroups: ['youth', 'adult'] }
    },
    text: '黑云翻墨，骤雨眼看砸下来，晒场上还有半场新谷没装袋！{lead}一把把唯一一件棕蓑衣披到{partner}肩上，两人喊着号子飞快装筐扛仓，淋成落汤鸡却保住了满地金黄谷子。',
    choices: [
      {
        id: 'dry_clothes',
        label: '赶紧生火烤衣喝姜水，记一笔抢粮功',
        hint: '余粮 +45，全队士气 +5，两人体力 +6',
        outcomeText: '火盆烤得暖烘烘，抢进仓的谷子一粒没发芽，大伙心里比火还热！',
        effects: { grain: 45, morale: 5, leadStamina: 6, partnerStamina: 6 }
      },
      {
        id: 'weave_raincoats',
        label: '雨停后组织编织一批新蓑衣斗笠',
        hint: '工分 +22，声望 +2，{lead} 与 {partner} 经验 +1',
        outcomeText: '队里库房多了十几件新蓑衣，往后风雨抢收再不怕淋湿着凉！',
        effects: { workpoints: 22, reputation: 2, leadExp: 1, partnerExp: 1 }
      }
    ]
  },
  {
    id: 'story_bamboo_winnow',
    theme: 'craft',
    badge: '雨日副业',
    title: '檐下巧手编竹筐',
    conditions: { minPop: 4 },
    cast: {
      lead: { specialties: ['manure', 'keeper', 'veteran'], ageGroups: ['elder', 'adult'] },
      partner: { ageGroups: ['youth', 'adult'] }
    },
    text: '淅沥小雨下不了地，{lead}和{partner}带着社员围坐队部廊下剖竹篾，竹丝在指尖翻飞，半天功夫便修补好十几个破粪筐，还新编出六只圆润结实的晒谷簸箕。',
    choices: [
      {
        id: 'equip_fields',
        label: '分发给积肥组与粮仓使用',
        hint: '农家肥 +2，工分 +18，{lead} 经验 +1',
        outcomeText: '新粪筐不漏泥、新簸箕扬谷净，农忙时节样样趁手！',
        effects: { manure: 2, workpoints: 18, leadExp: 1 }
      },
      {
        id: 'trade_coop',
        label: '多余簸箕交供销社换回补贴粮',
        hint: '余粮 +50，声望 +2',
        outcomeText: '供销社夸青禾村竹编手艺地道，顺手多换回来一袋实打实的余粮！',
        effects: { grain: 50, reputation: 2 }
      }
    ]
  },
  {
    id: 'story_midnight_sluice',
    theme: 'craft',
    badge: '深夜巡渠',
    title: '马灯下的堤坝蚁穴',
    conditions: { seasons: ['夏', '秋'], minPop: 4 },
    cast: {
      lead: { specialties: ['water', 'plow', 'veteran'], ageGroups: ['adult', 'elder'] },
      partner: { tiers: ['strong', 'half'] }
    },
    text: '上游水势猛涨，{lead}放心不下，半夜提着马灯邀{partner}沿渠堤巡查，果然在拐弯处发现一处冒浑水的蚁穴管涌！两人连忙扛草袋填黏土，生生堵住了决口险情。',
    choices: [
      {
        id: 'reinforce_bank',
        label: '天亮后全队加固整段渠堤',
        hint: '声望 +4，工分 +28，{lead} 与 {partner} 经验 +2',
        outcomeText: '青石黏土把渠堤夯得铁桶一般，下游禾苗安然无恙，公社通报表扬！',
        effects: { reputation: 4, workpoints: 28, leadExp: 2, partnerExp: 2 }
      },
      {
        id: 'rest_heroes',
        label: '特批两位护渠功臣休假一天并加餐',
        hint: '两人体力 +20，全队士气 +6，声望 +2',
        outcomeText: '「护住集体的渠，队里绝不亏待功臣！」全队人心贴得更紧了。',
        effects: { leadStamina: 20, partnerStamina: 20, morale: 6, reputation: 2 }
      }
    ]
  },
  {
    id: 'story_herb_soup',
    theme: 'craft',
    badge: '田头送暖',
    title: '地头大桶绿豆姜茶',
    conditions: { minPop: 4 },
    cast: {
      lead: { genders: ['f'], ageGroups: ['adult', 'elder', 'youth'] },
      partner: { ageGroups: ['adult', 'youth'] }
    },
    text: '农忙正紧，{lead}和{partner}天不亮就支起大铁锅，按节气熬了满满两挑清凉解暑的绿豆汤（寒天则是驱寒红糖姜茶），一步一晃挑到田埂边给大伙盛满粗瓷碗。',
    choices: [
      {
        id: 'drink_together',
        label: '歇一刻钟全队痛快喝碗热茶/凉汤',
        hint: '全队体力 +11，全队士气 +5',
        outcomeText: '清甜甘润落进喉咙，汗水与寒意一扫而空，社员们笑声朗朗重返岗位！',
        effects: { allStamina: 11, morale: 5 }
      },
      {
        id: 'pack_for_builders',
        label: '优先多盛给重活工地与远田社员',
        hint: '全队体力 +7，工分 +20，声望 +2',
        outcomeText: '重活工地上的汉子们喝完直竖大拇指，施工进度嗖嗖往前赶！',
        effects: { allStamina: 7, workpoints: 20, reputation: 2 }
      }
    ]
  },
  {
    id: 'story_abacus_audit',
    theme: 'craft',
    badge: '公道人心',
    title: '算盘珠子一分不差',
    conditions: { minPop: 5 },
    cast: {
      lead: { specialties: ['scorer', 'keeper'], ageGroups: ['adult', 'elder'] },
      partner: { ageGroups: ['adult', 'youth'] }
    },
    text: '傍晚收工，{lead}把工分总账与粮仓出入台账一页页摊在院心方桌上，请{partner}当众复核每一笔算盘珠子。账目清清爽爽，一斤粮、半分工都不含糊！',
    choices: [
      {
        id: 'post_ledger',
        label: '每节气把工分明细张榜公示',
        hint: '声望 +4，全队士气 +5，{lead} 经验 +2',
        outcomeText: '「咱青禾村的账本经得起晒太阳！」社员心里敞亮，干活更卖力。',
        effects: { reputation: 4, morale: 5, leadExp: 2 }
      },
      {
        id: 'audit_granary',
        label: '顺带盘点仓底扫出散粮归仓',
        hint: '余粮 +35，工分 +18，{lead} 经验 +1',
        outcomeText: '边边角角清扫归拢，又多清点出几十斤好粮，丝毫未糟蹋！',
        effects: { grain: 35, workpoints: 18, leadExp: 1 }
      }
    ]
  },
  {
    id: 'story_first_furrow',
    theme: 'mentorship',
    badge: '开春头犁',
    title: '青禾坡上的开年第一犁',
    conditions: { seasons: ['春', '夏'], minPop: 4 },
    cast: {
      lead: { ageGroups: ['elder', 'adult'], specialties: ['grain', 'veteran'] },
      partner: { ageGroups: ['youth', 'adult'] }
    },
    text: '春风刚吹软田埂，{lead}就领着{partner}踩着露水试犁头。老把式手把手教怎么看墒情定深浅：「浅了扎不住根，深了翻起生土，犁尖稳在四寸半才出好苗！」',
    choices: [
      {
        id: 'mark_furrow_depth',
        label: '在犁辕刻上刻度供全队传看',
        hint: '{partner} 经验 +2，工分 +18，声望 +2',
        outcomeText: '新老社员照着刻度齐刷刷开出笔直墒沟，开年头一茬活儿赢得满堂彩！',
        effects: { partnerExp: 2, workpoints: 18, reputation: 2 }
      },
      {
        id: 'extra_green_manure',
        label: '趁墒多翻一轮河泥草灰压底肥',
        hint: '农家肥 +2，全队士气 +4，{lead} 经验 +1',
        outcomeText: '肥沃泥灰均匀翻进耕层，今年头茬庄稼的底气更足了！',
        effects: { manure: 2, morale: 4, leadExp: 1 }
      }
    ]
  },
  {
    id: 'story_winter_seed_hearth',
    theme: 'craft',
    badge: '围炉选种',
    title: '冬夜火塘挑饱满穗种',
    conditions: { seasons: ['秋', '冬'], minPop: 4 },
    cast: {
      lead: { ageGroups: ['adult', 'elder'], specialties: ['seed', 'grain', 'keeper'] },
      partner: { ageGroups: ['youth', 'adult'] }
    },
    text: '窗外霜风阵阵，屋里炭火噼啪作响。{lead}在竹匾上摊开秋收留下的稻麦穗头，带着{partner}借着煤油灯一粒粒挑出最饱满匀称的良种，装进防潮瓦坛封口写上年份。',
    choices: [
      {
        id: 'seal_seed_jars',
        label: '单立一排「青禾良种坛」留待来年',
        hint: '声望 +3，{lead} 经验 +1，{partner} 经验 +2',
        outcomeText: '瓦坛码得整整齐齐，来年开春播下这批好种，准保出苗又齐又壮！',
        effects: { reputation: 3, leadExp: 1, partnerExp: 2 }
      },
      {
        id: 'roast_sweet_potatoes',
        label: '火塘边烤一锅红薯慰劳选种社员',
        hint: '全队体力 +8，全队士气 +5，工分 +14',
        outcomeText: '香喷喷的烤红薯掰开冒热气，冬夜选种干得热火朝天！',
        effects: { allStamina: 8, morale: 5, workpoints: 14 }
      }
    ]
  }
];

export const VILLAGER_STORY_BY_ID = Object.fromEntries(
  VILLAGER_STORY_TEMPLATES.map((t) => [t.id, t])
);

export function getStoryTemplate(id) {
  return VILLAGER_STORY_BY_ID[id] || null;
}
