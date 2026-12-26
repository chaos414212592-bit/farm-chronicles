// 1960s–70s 青禾村百人社员名录（120 名独立具名社员 + 共享 2D/3D 外观 DNA 契约）

export const APPEARANCE_ENUMS = {
  skin: ['fair', 'warm', 'tan', 'bronze'],
  hairStyle: [
    'short_crop',
    'side_part',
    'twin_braids',
    'single_braid',
    'bun',
    'bob',
    'balding_elder',
    'crew'
  ],
  hairColor: ['ink_black', 'charcoal', 'warm_brown', 'silver_grey'],
  hat: [
    'straw_conical',
    'straw_brim',
    'liberation_cap',
    'blue_worker_cap',
    'towel_wrap',
    'red_kerchief',
    'none'
  ],
  outfitStyle: [
    'mao_jacket',
    'cotton_vest',
    'floral_blouse',
    'work_overalls',
    'tech_shirt',
    'apron_tunic'
  ],
  outfitColor: [
    'indigo_blue',
    'army_green',
    'terracotta_red',
    'slate_grey',
    'ochre_cotton',
    'cream_shirt',
    'forest_green',
    'plum_floral',
    'navy_blue',
    'mustard_cloth'
  ],
  pantsColor: ['deep_navy', 'charcoal', 'khaki', 'olive', 'indigo'],
  accessory: ['red_scarf', 'towel_neck', 'satchel', 'glasses', 'mustache', 'none'],
  tool: ['hoe', 'shovel', 'sickle', 'bucket', 'clipboard', 'basket'],
  expression: ['smile', 'determined', 'gentle', 'cheerful']
};

export const TOOL_LABELS = {
  hoe: '铁锄',
  shovel: '铁锹',
  sickle: '镰刀',
  bucket: '水桶',
  clipboard: '农技本',
  basket: '竹筐'
};

const ENUM_SETS = Object.fromEntries(
  Object.entries(APPEARANCE_ENUMS).map(([key, vals]) => [key, new Set(vals)])
);

function pad3(n) {
  return String(n).padStart(3, '0');
}

function makeCharacter(
  index,
  name,
  gender,
  ageGroup,
  role,
  tier,
  efficiency,
  bio,
  app
) {
  return {
    rosterId: `char_${pad3(index)}`,
    name,
    gender,
    ageGroup,
    role,
    tier,
    efficiency,
    bio,
    appearance: {
      skin: app[0],
      hairStyle: app[1],
      hairColor: app[2],
      hat: app[3],
      outfitStyle: app[4],
      outfitColor: app[5],
      pantsColor: app[6],
      accessory: app[7],
      tool: app[8],
      bodyScale: { h: app[9], w: app[10] },
      expression: app[11]
    }
  };
}

// Tuple order for appearance:
// [skin, hairStyle, hairColor, hat, outfitStyle, outfitColor, pantsColor, accessory, tool, scaleH, scaleW, expression]
const RAW_ROSTER_SPECS = [
  // ===== 1–10: 10 名经典初始社员（严格保留原名、岗位、档位与效率） =====
  [
    '陈大柱', 'm', 'adult', '生产队长', 'strong', 1.15,
    '扛过铁锹带过队，全村人心里最踏实的主心骨。',
    ['tan', 'short_crop', 'ink_black', 'liberation_cap', 'mao_jacket', 'army_green', 'olive', 'towel_neck', 'shovel', 1.06, 1.07, 'determined']
  ],
  [
    '李建军', 'm', 'adult', '青壮劳力', 'strong', 1.05,
    '复员回乡的实诚汉子，翻地开沟一马当先。',
    ['bronze', 'crew', 'ink_black', 'straw_conical', 'cotton_vest', 'indigo_blue', 'deep_navy', 'towel_neck', 'hoe', 1.05, 1.06, 'determined']
  ],
  [
    '张卫东', 'm', 'adult', '青壮劳力', 'strong', 1.05,
    '肩宽力大爱抢重活，挑土修渠从不喊累。',
    ['tan', 'short_crop', 'charcoal', 'towel_wrap', 'work_overalls', 'slate_grey', 'charcoal', 'none', 'shovel', 1.07, 1.08, 'smile']
  ],
  [
    '王解放', 'm', 'adult', '青壮劳力', 'strong', 1.0,
    '性子爽朗干活利索，麦收抢种总冲在前头。',
    ['warm', 'side_part', 'ink_black', 'blue_worker_cap', 'mao_jacket', 'navy_blue', 'deep_navy', 'none', 'hoe', 1.03, 1.04, 'cheerful']
  ],
  [
    '赵红梅', 'f', 'adult', '铁姑娘队', 'strong', 1.05,
    '公社出了名的铁姑娘排头兵，割麦速度赛过小伙。',
    ['warm', 'twin_braids', 'ink_black', 'red_kerchief', 'floral_blouse', 'terracotta_red', 'deep_navy', 'red_scarf', 'sickle', 0.99, 0.96, 'determined']
  ],
  [
    '孙桂兰', 'f', 'adult', '青壮劳力', 'strong', 1.0,
    '手脚麻利心又细，管田护苗样样不含糊。',
    ['fair', 'bun', 'ink_black', 'straw_brim', 'apron_tunic', 'forest_green', 'indigo', 'none', 'basket', 0.97, 0.95, 'gentle']
  ],
  [
    '刘小栓', 'm', 'youth', '半劳力', 'half', 0.75,
    '机灵勤快的半大小伙，送水拾穗跑得比风快。',
    ['warm', 'crew', 'ink_black', 'straw_conical', 'cotton_vest', 'ochre_cotton', 'khaki', 'red_scarf', 'basket', 0.90, 0.90, 'cheerful']
  ],
  [
    '钱秀芬', 'f', 'youth', '半劳力', 'half', 0.75,
    '爱笑爱唱山歌的小姑娘，选种晒谷总有她帮忙。',
    ['fair', 'twin_braids', 'warm_brown', 'straw_brim', 'floral_blouse', 'mustard_cloth', 'indigo', 'none', 'basket', 0.89, 0.89, 'cheerful']
  ],
  [
    '林秀兰', 'f', 'adult', '赤脚农技员', 'tech', 1.1,
    '随身带着农技笔记，一心琢磨良种与测土施肥。',
    ['fair', 'bob', 'ink_black', 'none', 'tech_shirt', 'cream_shirt', 'deep_navy', 'glasses', 'clipboard', 0.98, 0.93, 'gentle']
  ],
  [
    '周老栓', 'm', 'elder', '老把式饲养员', 'elder', 0.9,
    '侍弄耕牛三十年的老行家，摸摸牛角就知旱涝。',
    ['bronze', 'balding_elder', 'silver_grey', 'straw_brim', 'cotton_vest', 'slate_grey', 'charcoal', 'mustache', 'bucket', 0.96, 0.98, 'smile']
  ],

  // ===== 11–120: 110 名完全独立具名社员（男 54 / 女 56，效率 0.82–1.12） =====
  [
    '吴大强', 'm', 'adult', '水利突击手', 'strong', 1.07,
    '修渠筑坝的硬骨头，一锹能甩出半丈远。',
    ['bronze', 'short_crop', 'ink_black', 'towel_wrap', 'cotton_vest', 'army_green', 'olive', 'towel_neck', 'shovel', 1.08, 1.09, 'determined']
  ],
  [
    '郑春生', 'm', 'adult', '育秧能手', 'strong', 1.04,
    '看云识天看水护秧，他撒下的秧苗最齐整。',
    ['warm', 'side_part', 'charcoal', 'straw_conical', 'mao_jacket', 'indigo_blue', 'indigo', 'none', 'hoe', 1.02, 1.01, 'gentle']
  ],
  [
    '冯秀英', 'f', 'adult', '铁姑娘队', 'strong', 1.06,
    '扎着双辫扛锄上坡，风里雨里从不掉队。',
    ['warm', 'twin_braids', 'ink_black', 'straw_brim', 'mao_jacket', 'forest_green', 'charcoal', 'towel_neck', 'hoe', 1.00, 0.97, 'determined']
  ],
  [
    '陈建国', 'm', 'adult', '民兵排长', 'strong', 1.08,
    '站姿笔挺口号响，抢险救灾永远冲在第一排。',
    ['tan', 'crew', 'ink_black', 'liberation_cap', 'mao_jacket', 'army_green', 'olive', 'satchel', 'shovel', 1.06, 1.05, 'determined']
  ],
  [
    '杨铁牛', 'm', 'adult', '开荒先锋', 'strong', 1.07,
    '人如其名力大如牛，荒坡乱石见了他都让路。',
    ['bronze', 'crew', 'charcoal', 'none', 'work_overalls', 'ochre_cotton', 'khaki', 'towel_neck', 'hoe', 1.08, 1.10, 'cheerful']
  ],
  [
    '朱翠花', 'f', 'adult', '采茶姑娘', 'strong', 1.02,
    '十指翻飞采春茶，山坡上总飘着她的欢快小调。',
    ['fair', 'single_braid', 'ink_black', 'straw_conical', 'floral_blouse', 'plum_floral', 'deep_navy', 'none', 'basket', 0.96, 0.94, 'cheerful']
  ],
  [
    '徐志强', 'm', 'youth', '返乡知青', 'tech', 1.09,
    '城里中学毕业回村，把物理化学全用进农田。',
    ['fair', 'side_part', 'ink_black', 'none', 'tech_shirt', 'cream_shirt', 'khaki', 'glasses', 'clipboard', 1.01, 0.95, 'smile']
  ],
  [
    '何玉兰', 'f', 'adult', '记工会计', 'tech', 1.10,
    '一把算盘打得噼啪响，全队工分账目分毫不差。',
    ['fair', 'bun', 'ink_black', 'none', 'tech_shirt', 'indigo_blue', 'deep_navy', 'satchel', 'clipboard', 0.97, 0.94, 'gentle']
  ],
  [
    '高胜利', 'm', 'adult', '拖拉机学徒', 'tech', 1.11,
    '听柴油机声就能断毛病，梦想开着铁牛耕遍青禾。',
    ['tan', 'short_crop', 'ink_black', 'blue_worker_cap', 'work_overalls', 'navy_blue', 'charcoal', 'towel_neck', 'shovel', 1.04, 1.03, 'cheerful']
  ],
  [
    '马翠莲', 'f', 'adult', '织布能手', 'strong', 1.03,
    '农忙下地割稻子，农闲织出全村最结实的土布。',
    ['warm', 'bun', 'charcoal', 'red_kerchief', 'apron_tunic', 'plum_floral', 'indigo', 'none', 'sickle', 0.96, 0.96, 'smile']
  ],
  [
    '罗二娃', 'm', 'youth', '放牛娃', 'half', 0.84,
    '吹着短笛放黄牛，哪片草坡最嫩他门儿清。',
    ['tan', 'crew', 'warm_brown', 'straw_brim', 'cotton_vest', 'mustard_cloth', 'khaki', 'none', 'bucket', 0.89, 0.90, 'cheerful']
  ],
  [
    '梁红霞', 'f', 'youth', '广播员', 'half', 0.86,
    '大喇叭里清亮的声音，每天清晨鼓舞全队士气。',
    ['fair', 'twin_braids', 'ink_black', 'none', 'tech_shirt', 'terracotta_red', 'deep_navy', 'red_scarf', 'clipboard', 0.92, 0.90, 'cheerful']
  ],
  [
    '宋援朝', 'm', 'adult', '木工瓦匠', 'strong', 1.06,
    '盖民房修粮仓离不了他，墨斗刨子手艺一绝。',
    ['tan', 'short_crop', 'charcoal', 'blue_worker_cap', 'cotton_vest', 'ochre_cotton', 'charcoal', 'none', 'shovel', 1.04, 1.05, 'determined']
  ],
  [
    '唐淑芬', 'f', 'adult', '育种助教', 'tech', 1.10,
    '帮着林秀兰做对比试验，田间记录密密麻麻。',
    ['fair', 'single_braid', 'ink_black', 'straw_brim', 'tech_shirt', 'cream_shirt', 'olive', 'satchel', 'clipboard', 0.98, 0.94, 'gentle']
  ],
  [
    '许大勇', 'm', 'adult', '挑水能手', 'strong', 1.05,
    '扁担压弯腰不弯，伏旱天里一趟能挑两百斤水。',
    ['bronze', 'crew', 'ink_black', 'towel_wrap', 'cotton_vest', 'slate_grey', 'deep_navy', 'towel_neck', 'bucket', 1.06, 1.08, 'determined']
  ],
  [
    '韩梅花', 'f', 'youth', '晒谷姑娘', 'half', 0.85,
    '翻谷扬场动作轻快，绝不浪费一颗金黄稻粒。',
    ['warm', 'twin_braids', 'ink_black', 'red_kerchief', 'apron_tunic', 'ochre_cotton', 'indigo', 'none', 'basket', 0.91, 0.91, 'smile']
  ],
  [
    '曹国强', 'm', 'adult', '水利测绘员', 'tech', 1.12,
    '挎着水平仪走遍沟壑，新渠走向全在他胸中。',
    ['warm', 'side_part', 'ink_black', 'liberation_cap', 'tech_shirt', 'army_green', 'olive', 'glasses', 'clipboard', 1.03, 0.99, 'determined']
  ],
  [
    '邓小芳', 'f', 'youth', '返乡知青', 'tech', 1.08,
    '手抄农技黑板报字迹工整，爱给乡亲讲新农法。',
    ['fair', 'bob', 'warm_brown', 'none', 'mao_jacket', 'indigo_blue', 'deep_navy', 'satchel', 'clipboard', 0.94, 0.91, 'cheerful']
  ],
  [
    '彭满仓', 'm', 'elder', '老粮仓管', 'elder', 0.95,
    '防潮防鼠有一套老法子，粮仓门锁钥匙随身带。',
    ['tan', 'balding_elder', 'silver_grey', 'blue_worker_cap', 'mao_jacket', 'slate_grey', 'charcoal', 'mustache', 'clipboard', 0.97, 1.00, 'gentle']
  ],
  [
    '曾巧云', 'f', 'adult', '饲养能手', 'strong', 1.03,
    '剁草拌料格外用心，圈里的猪崽牛犊油光水滑。',
    ['warm', 'bun', 'ink_black', 'straw_brim', 'apron_tunic', 'mustard_cloth', 'charcoal', 'none', 'bucket', 0.97, 0.98, 'smile']
  ],
  [
    '肖跃进', 'm', 'adult', '铁匠师傅', 'strong', 1.07,
    '风箱一拉火星四溅，全队的锄头镰刀都经他淬火。',
    ['bronze', 'short_crop', 'charcoal', 'towel_wrap', 'work_overalls', 'slate_grey', 'charcoal', 'towel_neck', 'hoe', 1.05, 1.09, 'determined']
  ],
  [
    '田大妮', 'f', 'adult', '铁姑娘队', 'strong', 1.06,
    '嗓门亮干劲足，插秧比赛连拿三年公社头名。',
    ['tan', 'single_braid', 'ink_black', 'straw_conical', 'cotton_vest', 'terracotta_red', 'deep_navy', 'towel_neck', 'sickle', 1.01, 0.99, 'cheerful']
  ],
  [
    '董庆丰', 'm', 'elder', '老把式农师', 'elder', 0.96,
    '节气谚语张口就来，哪块土宜麦宜稻一摸便知。',
    ['bronze', 'short_crop', 'silver_grey', 'straw_conical', 'mao_jacket', 'ochre_cotton', 'khaki', 'mustache', 'hoe', 0.98, 0.97, 'smile']
  ],
  [
    '袁秀珍', 'f', 'adult', '赤脚医生', 'tech', 1.11,
    '背着红十字药箱走村串户，草药针灸样样精通。',
    ['fair', 'bob', 'ink_black', 'none', 'tech_shirt', 'cream_shirt', 'indigo', 'satchel', 'clipboard', 0.96, 0.93, 'gentle']
  ],
  [
    '潘长顺', 'm', 'elder', '磨坊师傅', 'elder', 0.93,
    '石磨声里度过半辈子，磨出的白面又细又香。',
    ['warm', 'balding_elder', 'silver_grey', 'towel_wrap', 'apron_tunic', 'slate_grey', 'charcoal', 'mustache', 'basket', 0.95, 1.01, 'gentle']
  ],
  [
    '于金凤', 'f', 'adult', '妇女队长', 'strong', 1.07,
    '带头修梯田、组织夜校，村里姐妹都服她指挥。',
    ['warm', 'bob', 'ink_black', 'liberation_cap', 'mao_jacket', 'army_green', 'olive', 'red_scarf', 'shovel', 1.00, 0.96, 'determined']
  ],
  [
    '蒋石头', 'm', 'adult', '采石能手', 'strong', 1.08,
    '挥大锤凿青石毫不含糊，北岭梯田石堰全靠他。',
    ['bronze', 'crew', 'charcoal', 'none', 'cotton_vest', 'forest_green', 'charcoal', 'towel_neck', 'shovel', 1.08, 1.10, 'determined']
  ],
  [
    '蔡玉梅', 'f', 'adult', '供销代办', 'tech', 1.07,
    '跑公社调化肥换良种，嘴甜心细从不误农时。',
    ['fair', 'single_braid', 'warm_brown', 'none', 'floral_blouse', 'indigo_blue', 'deep_navy', 'satchel', 'basket', 0.97, 0.94, 'cheerful']
  ],
  [
    '魏向阳', 'm', 'adult', '排灌机手', 'tech', 1.11,
    '管着队里的水泵与机井，旱季里就是庄稼的救星。',
    ['tan', 'side_part', 'ink_black', 'blue_worker_cap', 'work_overalls', 'indigo_blue', 'deep_navy', 'none', 'bucket', 1.04, 1.02, 'determined']
  ],
  [
    '丁兰英', 'f', 'elder', '老绣娘', 'elder', 0.90,
    '眼神依然清亮，农忙帮着选豆种、缝补麻袋。',
    ['warm', 'bun', 'silver_grey', 'red_kerchief', 'floral_blouse', 'plum_floral', 'charcoal', 'none', 'basket', 0.93, 0.95, 'gentle']
  ],
  [
    '沈永红', 'm', 'adult', '水利突击手', 'strong', 1.05,
    '冬天光脚下水清淤泥，喊着号子把工期抢前半月。',
    ['tan', 'short_crop', 'ink_black', 'straw_brim', 'work_overalls', 'forest_green', 'olive', 'towel_neck', 'shovel', 1.05, 1.06, 'determined']
  ],
  [
    '卢春桃', 'f', 'youth', '采茶姑娘', 'half', 0.85,
    '清晨露水未干便背篓上坡，手快得像枝头春燕。',
    ['fair', 'twin_braids', 'ink_black', 'straw_conical', 'floral_blouse', 'terracotta_red', 'indigo', 'none', 'basket', 0.90, 0.90, 'cheerful']
  ],
  [
    '姚志远', 'm', 'youth', '返乡知青', 'tech', 1.09,
    '带着一箱农业科普书回乡，最爱琢磨高产密植。',
    ['fair', 'side_part', 'charcoal', 'blue_worker_cap', 'tech_shirt', 'cream_shirt', 'deep_navy', 'glasses', 'clipboard', 1.00, 0.95, 'gentle']
  ],
  [
    '姜淑兰', 'f', 'adult', '育秧能手', 'strong', 1.04,
    '浸种催芽精准控温，村头秧田年年青翠喜人。',
    ['warm', 'bun', 'ink_black', 'straw_conical', 'apron_tunic', 'indigo_blue', 'deep_navy', 'none', 'bucket', 0.98, 0.96, 'smile']
  ],
  [
    '崔大栓', 'm', 'adult', '赶车把式', 'strong', 1.06,
    '响鞭一甩满车粮食稳稳进仓，走夜路从不翻车。',
    ['bronze', 'short_crop', 'charcoal', 'straw_brim', 'mao_jacket', 'ochre_cotton', 'khaki', 'mustache', 'shovel', 1.05, 1.06, 'smile']
  ],
  [
    '谭秀娥', 'f', 'elder', '养蚕婆婆', 'elder', 0.91,
    '一辈子爱惜桑叶蚕茧，闲暇也帮村里照看菜畦。',
    ['warm', 'bun', 'silver_grey', 'none', 'apron_tunic', 'slate_grey', 'indigo', 'none', 'basket', 0.92, 0.94, 'gentle']
  ],
  [
    '陆爱国', 'm', 'adult', '农机修理工', 'tech', 1.12,
    '扳手起子不离身，脱粒机水车经他一修就顺溜。',
    ['tan', 'crew', 'ink_black', 'blue_worker_cap', 'work_overalls', 'navy_blue', 'charcoal', 'satchel', 'hoe', 1.04, 1.04, 'determined']
  ],
  [
    '汪桂花', 'f', 'adult', '炊事班长', 'strong', 1.02,
    '麦收大忙烧好绿豆汤送田头，大伙干活更有劲。',
    ['warm', 'bun', 'ink_black', 'red_kerchief', 'apron_tunic', 'cream_shirt', 'deep_navy', 'towel_neck', 'bucket', 0.97, 1.00, 'cheerful']
  ],
  [
    '范铁柱', 'm', 'adult', '挑担快手', 'strong', 1.07,
    '两筐农家肥健步如飞，山坡田埂如履平地。',
    ['bronze', 'short_crop', 'ink_black', 'towel_wrap', 'cotton_vest', 'ochre_cotton', 'olive', 'none', 'basket', 1.07, 1.08, 'determined']
  ],
  [
    '金小红', 'f', 'youth', '记工员', 'half', 0.87,
    '天天傍晚准时敲钟记工，字迹清秀大伙都夸好。',
    ['fair', 'bob', 'ink_black', 'none', 'tech_shirt', 'mustard_cloth', 'deep_navy', 'red_scarf', 'clipboard', 0.91, 0.90, 'smile']
  ],
  [
    '石永刚', 'm', 'adult', '砌墙瓦匠', 'strong', 1.05,
    '青砖瓦房砌得笔直方正，防风防雨能住五十年。',
    ['tan', 'crew', 'charcoal', 'straw_brim', 'work_overalls', 'slate_grey', 'khaki', 'towel_neck', 'shovel', 1.05, 1.05, 'determined']
  ],
  [
    '廖秋菊', 'f', 'adult', '铁姑娘队', 'strong', 1.06,
    '秋收抢割手起镰落，一身干练劲头不输男劳力。',
    ['warm', 'single_braid', 'ink_black', 'red_kerchief', 'mao_jacket', 'navy_blue', 'deep_navy', 'none', 'sickle', 0.99, 0.96, 'determined']
  ],
  [
    '贾老根', 'm', 'elder', '老渔把式', 'elder', 0.92,
    '熟知古渠水文深浅，哪段堤坝渗水一眼就看穿。',
    ['bronze', 'balding_elder', 'silver_grey', 'straw_conical', 'cotton_vest', 'indigo_blue', 'charcoal', 'mustache', 'bucket', 0.95, 0.97, 'smile']
  ],
  [
    '夏素琴', 'f', 'adult', '民办教师', 'tech', 1.08,
    '白天教娃识字算术，晚上帮大队办扫盲农技班。',
    ['fair', 'single_braid', 'ink_black', 'none', 'tech_shirt', 'forest_green', 'deep_navy', 'glasses', 'clipboard', 0.97, 0.92, 'gentle']
  ],
  [
    '韦振华', 'm', 'adult', '气象观测员', 'tech', 1.10,
    '自制土风标雨量筒，倒春寒来临前总能抢先预警。',
    ['warm', 'side_part', 'ink_black', 'liberation_cap', 'tech_shirt', 'cream_shirt', 'olive', 'satchel', 'clipboard', 1.02, 0.98, 'gentle']
  ],
  [
    '付玉珍', 'f', 'adult', '育秧能手', 'strong', 1.03,
    '选粒饱满、播种匀称，水田里的一把好手。',
    ['warm', 'twin_braids', 'charcoal', 'straw_brim', 'floral_blouse', 'indigo_blue', 'indigo', 'none', 'hoe', 0.97, 0.95, 'smile']
  ],
  [
    '方二虎', 'm', 'youth', '割草少年', 'half', 0.84,
    '背着大竹筐满山打猪草，干活利落还爱钻研。',
    ['tan', 'short_crop', 'ink_black', 'straw_conical', 'cotton_vest', 'forest_green', 'khaki', 'none', 'sickle', 0.90, 0.91, 'cheerful']
  ],
  [
    '白雪梅', 'f', 'youth', '赤脚护农员', 'tech', 1.09,
    '背着放大镜查虫情，用土法烟草水护住千亩苗。',
    ['fair', 'twin_braids', 'ink_black', 'straw_brim', 'tech_shirt', 'cream_shirt', 'deep_navy', 'satchel', 'bucket', 0.94, 0.91, 'determined']
  ],
  [
    '邹长林', 'm', 'elder', '护林老伯', 'elder', 0.94,
    '守着北岭松林几十年，修梯田时帮着选定水土线。',
    ['bronze', 'short_crop', 'silver_grey', 'straw_brim', 'mao_jacket', 'forest_green', 'olive', 'mustache', 'hoe', 0.98, 0.99, 'gentle']
  ],
  [
    '孟春花', 'f', 'adult', '采棉能手', 'strong', 1.04,
    '秋风起时腰系大布兜，一天采的棉花堆成小山。',
    ['warm', 'bun', 'warm_brown', 'red_kerchief', 'floral_blouse', 'mustard_cloth', 'deep_navy', 'none', 'basket', 0.98, 0.97, 'cheerful']
  ],
  [
    '熊大奎', 'm', 'adult', '打井先锋', 'strong', 1.08,
    '抡锤打钎虎虎生风，硬是在旱坡打出甜水井。',
    ['bronze', 'crew', 'ink_black', 'towel_wrap', 'work_overalls', 'navy_blue', 'charcoal', 'towel_neck', 'shovel', 1.08, 1.10, 'determined']
  ],
  [
    '秦秀莲', 'f', 'adult', '磨坊帮手', 'strong', 1.01,
    '筛面扬糠细致麻利，总把磨坊收拾得一尘不染。',
    ['fair', 'bun', 'ink_black', 'none', 'apron_tunic', 'ochre_cotton', 'indigo', 'towel_neck', 'basket', 0.96, 0.95, 'gentle']
  ],
  [
    '邱明亮', 'm', 'youth', '放羊娃', 'half', 0.83,
    '赶着羊群走遍山梁，顺带帮队里积下满圈羊粪肥。',
    ['warm', 'short_crop', 'warm_brown', 'straw_conical', 'cotton_vest', 'slate_grey', 'khaki', 'red_scarf', 'hoe', 0.88, 0.89, 'cheerful']
  ],
  [
    '江月娥', 'f', 'elder', '老药农', 'elder', 0.93,
    '认得百十种山野草药，秋收农忙常煮凉茶防暑。',
    ['warm', 'bun', 'silver_grey', 'straw_conical', 'apron_tunic', 'forest_green', 'charcoal', 'none', 'basket', 0.94, 0.93, 'gentle']
  ],
  [
    '尹向东', 'm', 'adult', '民兵副排长', 'strong', 1.06,
    '夜巡粮仓风雨无阻，白天扛锄下田照样争先进。',
    ['tan', 'short_crop', 'ink_black', 'liberation_cap', 'mao_jacket', 'army_green', 'olive', 'none', 'hoe', 1.05, 1.04, 'determined']
  ],
  [
    '薛丽华', 'f', 'adult', '良种试验员', 'tech', 1.12,
    '对杂交水稻父本母本烂熟于心，是农技站骨干。',
    ['fair', 'bob', 'ink_black', 'straw_brim', 'tech_shirt', 'indigo_blue', 'deep_navy', 'glasses', 'clipboard', 0.98, 0.94, 'determined']
  ],
  [
    '闫庆海', 'm', 'adult', '砖窑师傅', 'strong', 1.05,
    '看火色听窑声，烧出的青砖敲起来当当响。',
    ['bronze', 'crew', 'charcoal', 'blue_worker_cap', 'cotton_vest', 'terracotta_red', 'charcoal', 'towel_neck', 'shovel', 1.04, 1.07, 'smile']
  ],
  [
    '段小英', 'f', 'youth', '摘豆姑娘', 'half', 0.85,
    '大豆成熟时手脚飞快，笑称给大地种绿肥最光荣。',
    ['fair', 'twin_braids', 'ink_black', 'straw_brim', 'floral_blouse', 'forest_green', 'indigo', 'none', 'basket', 0.91, 0.90, 'cheerful']
  ],
  [
    '雷振国', 'm', 'adult', '拖拉机手', 'tech', 1.11,
    '公社农机站培训归来的好手，开起手扶拖拉机稳得很。',
    ['tan', 'side_part', 'ink_black', 'blue_worker_cap', 'mao_jacket', 'navy_blue', 'deep_navy', 'satchel', 'shovel', 1.05, 1.04, 'determined']
  ],
  [
    '侯桂香', 'f', 'elder', '粮仓看守婆', 'elder', 0.89,
    '耳聪目明责任心强，麻雀都别想偷啄一口队粮。',
    ['tan', 'bun', 'silver_grey', 'blue_worker_cap', 'mao_jacket', 'slate_grey', 'charcoal', 'none', 'basket', 0.93, 0.96, 'determined']
  ],
  [
    '龙大海', 'm', 'adult', '修渠石匠', 'strong', 1.07,
    '凿渠砌闸分毫不差，古渠通水那晚激动得落了泪。',
    ['bronze', 'short_crop', 'ink_black', 'towel_wrap', 'work_overalls', 'army_green', 'olive', 'none', 'shovel', 1.07, 1.08, 'determined']
  ],
  [
    '史翠兰', 'f', 'adult', '晒场把式', 'strong', 1.03,
    '看云抢收晒谷有绝活，阵雨来前总能把粮归垛。',
    ['warm', 'single_braid', 'charcoal', 'straw_brim', 'apron_tunic', 'terracotta_red', 'deep_navy', 'towel_neck', 'sickle', 0.98, 0.97, 'cheerful']
  ],
  [
    '陶建华', 'm', 'youth', '农技学徒', 'tech', 1.08,
    '跟着林秀兰学嫁接测肥，笔记本翻得卷了边。',
    ['fair', 'short_crop', 'ink_black', 'none', 'tech_shirt', 'indigo_blue', 'khaki', 'satchel', 'clipboard', 0.99, 0.95, 'smile']
  ],
  [
    '贺红英', 'f', 'adult', '铁姑娘队长', 'strong', 1.08,
    '哪有硬仗哪有她，带着姑娘们打响北岭开山第一炮。',
    ['warm', 'twin_braids', 'ink_black', 'liberation_cap', 'mao_jacket', 'army_green', 'olive', 'red_scarf', 'hoe', 1.01, 0.98, 'determined']
  ],
  [
    '顾老顺', 'm', 'elder', '编筐老匠', 'elder', 0.92,
    '青竹篾在手里翻飞，全队装粮的竹筐箩兜皆出他手。',
    ['tan', 'balding_elder', 'silver_grey', 'straw_brim', 'cotton_vest', 'ochre_cotton', 'khaki', 'mustache', 'basket', 0.95, 0.96, 'smile']
  ],
  [
    '毛秀云', 'f', 'adult', '供销记账员', 'tech', 1.07,
    '收购土产分发农具样样清楚，人称活账本。',
    ['fair', 'bob', 'charcoal', 'none', 'mao_jacket', 'slate_grey', 'deep_navy', 'glasses', 'clipboard', 0.96, 0.94, 'gentle']
  ],
  [
    '郝铁军', 'm', 'adult', '犁地能手', 'strong', 1.06,
    '扶起步犁一条直线，犁出的土垄深浅匀称漂亮。',
    ['bronze', 'crew', 'ink_black', 'straw_conical', 'mao_jacket', 'indigo_blue', 'deep_navy', 'towel_neck', 'hoe', 1.06, 1.06, 'determined']
  ],
  [
    '龚玉芳', 'f', 'youth', '养鸡姑娘', 'half', 0.84,
    '喂鸡捡蛋手脚轻巧，逢年过节给全队添不少油水。',
    ['fair', 'single_braid', 'warm_brown', 'red_kerchief', 'floral_blouse', 'cream_shirt', 'indigo', 'none', 'basket', 0.90, 0.90, 'cheerful']
  ],
  [
    '邵文博', 'm', 'youth', '返乡知青', 'tech', 1.10,
    '爱画农田规划图，把青禾村每条沟渠标得清清楚楚。',
    ['fair', 'side_part', 'ink_black', 'none', 'mao_jacket', 'slate_grey', 'charcoal', 'glasses', 'clipboard', 1.01, 0.94, 'gentle']
  ],
  [
    '万素芬', 'f', 'adult', '挑水能手', 'strong', 1.04,
    '肩挑两桶井水走田埂，菜园秧田全靠她润泽。',
    ['tan', 'bun', 'ink_black', 'straw_conical', 'apron_tunic', 'navy_blue', 'deep_navy', 'towel_neck', 'bucket', 0.99, 0.98, 'determined']
  ],
  [
    '钱小梅', 'f', 'youth', '送水姑娘', 'half', 0.85,
    '大热天挎着瓦罐给田头社员送凉茶，笑声最甜。',
    ['warm', 'twin_braids', 'ink_black', 'straw_brim', 'apron_tunic', 'terracotta_red', 'khaki', 'none', 'bucket', 0.90, 0.89, 'cheerful']
  ],
  [
    '严桂英', 'f', 'elder', '老接生婆', 'elder', 0.91,
    '全村一半小娃是她接生的，农忙时也帮着晒粮选种。',
    ['warm', 'bun', 'silver_grey', 'none', 'mao_jacket', 'plum_floral', 'charcoal', 'none', 'basket', 0.94, 0.97, 'gentle']
  ],
  [
    '覃永顺', 'm', 'adult', '梯田能手', 'strong', 1.07,
    '祖辈在山区修梯田，最懂怎么垒石坝留雨水。',
    ['bronze', 'short_crop', 'ink_black', 'straw_conical', 'cotton_vest', 'army_green', 'olive', 'none', 'hoe', 1.05, 1.06, 'determined']
  ],
  [
    '武春妮', 'f', 'youth', '拾穗姑娘', 'half', 0.82,
    '收割过后细细捡拾遗穗，颗粒归仓从不马虎。',
    ['warm', 'twin_braids', 'charcoal', 'red_kerchief', 'floral_blouse', 'ochre_cotton', 'deep_navy', 'none', 'basket', 0.88, 0.89, 'smile']
  ],
  [
    '戴建平', 'm', 'adult', '农田测土员', 'tech', 1.11,
    '抓一把土搓搓就能判酸碱，配施绿肥农家肥最准。',
    ['warm', 'side_part', 'charcoal', 'straw_brim', 'tech_shirt', 'cream_shirt', 'khaki', 'satchel', 'clipboard', 1.03, 0.99, 'gentle']
  ],
  [
    '莫彩霞', 'f', 'adult', '采桑能手', 'strong', 1.03,
    '干活利索爱帮邻居，春耕秋收总是满工分。',
    ['fair', 'single_braid', 'ink_black', 'straw_conical', 'floral_blouse', 'forest_green', 'indigo', 'none', 'sickle', 0.97, 0.95, 'cheerful']
  ],
  [
    '孔老满', 'm', 'elder', '老木匠', 'elder', 0.95,
    '修水车造谷耙手到擒来，村里农具离不了他。',
    ['tan', 'balding_elder', 'silver_grey', 'blue_worker_cap', 'work_overalls', 'ochre_cotton', 'charcoal', 'mustache', 'shovel', 0.97, 0.99, 'smile']
  ],
  [
    '汤淑贞', 'f', 'adult', '赤脚医生', 'tech', 1.10,
    '田头摔伤中暑第一时间赶到，乡亲们最信赖她。',
    ['fair', 'bun', 'ink_black', 'none', 'tech_shirt', 'cream_shirt', 'deep_navy', 'glasses', 'clipboard', 0.96, 0.94, 'gentle']
  ],
  [
    '康卫国', 'm', 'adult', '水利突击手', 'strong', 1.06,
    '扛麻袋堵管涌毫不含糊，是古渠闸口的守护神。',
    ['tan', 'crew', 'ink_black', 'liberation_cap', 'cotton_vest', 'navy_blue', 'deep_navy', 'towel_neck', 'shovel', 1.06, 1.07, 'determined']
  ],
  [
    '易小翠', 'f', 'youth', '育苗学徒', 'half', 0.86,
    '天天蹲在试验田边量苗高，盼着早日当上农技员。',
    ['fair', 'bob', 'warm_brown', 'straw_brim', 'tech_shirt', 'mustard_cloth', 'olive', 'satchel', 'bucket', 0.92, 0.90, 'cheerful']
  ],
  [
    '乔庆生', 'm', 'adult', '积肥能手', 'strong', 1.04,
    '沤绿肥堆塘泥样样在行，让薄地也能打出高产粮。',
    ['bronze', 'short_crop', 'charcoal', 'towel_wrap', 'mao_jacket', 'ochre_cotton', 'khaki', 'none', 'hoe', 1.03, 1.05, 'smile']
  ],
  [
    '赖金兰', 'f', 'elder', '老茶农', 'elder', 0.92,
    '炒春茶看火候全凭手感，农忙时照看秧田最仔细。',
    ['tan', 'bun', 'silver_grey', 'straw_conical', 'apron_tunic', 'mustard_cloth', 'charcoal', 'none', 'basket', 0.93, 0.94, 'gentle']
  ],
  [
    '樊二牛', 'm', 'youth', '看瓜少年', 'half', 0.83,
    '夏夜守着自留地瓜棚，顺带帮队里巡看渠水闸。',
    ['tan', 'crew', 'ink_black', 'straw_brim', 'cotton_vest', 'indigo_blue', 'indigo', 'red_scarf', 'hoe', 0.89, 0.92, 'cheerful']
  ],
  [
    '兰玉凤', 'f', 'adult', '铁姑娘队', 'strong', 1.05,
    '挥起铁锹挖土方不输壮汉，唱着劳动号子振奋人心。',
    ['warm', 'twin_braids', 'ink_black', 'red_kerchief', 'work_overalls', 'army_green', 'olive', 'towel_neck', 'shovel', 1.00, 0.97, 'determined']
  ],
  [
    '殷保国', 'm', 'adult', '水泵电工', 'tech', 1.12,
    '架电线修抽水机样样拿手，全村机电设备靠他护航。',
    ['warm', 'side_part', 'ink_black', 'blue_worker_cap', 'work_overalls', 'slate_grey', 'deep_navy', 'satchel', 'bucket', 1.04, 1.02, 'determined']
  ],
  [
    '施慧敏', 'f', 'youth', '返乡知青', 'tech', 1.09,
    '擅长绘制病虫害图谱，帮乡亲少走不少弯路。',
    ['fair', 'single_braid', 'ink_black', 'none', 'tech_shirt', 'terracotta_red', 'deep_navy', 'glasses', 'clipboard', 0.95, 0.91, 'smile']
  ],
  [
    '鲁大壮', 'm', 'adult', '扛包快手', 'strong', 1.08,
    '二百斤粮袋肩上一搭健步上垛，粮仓交粮全靠他。',
    ['bronze', 'crew', 'ink_black', 'towel_wrap', 'cotton_vest', 'indigo_blue', 'charcoal', 'towel_neck', 'basket', 1.08, 1.10, 'cheerful']
  ],
  [
    '葛春梅', 'f', 'adult', '饲猪能手', 'strong', 1.02,
    '摸索青贮饲料配方，让集体畜圈年年肥猪满栏。',
    ['warm', 'bun', 'charcoal', 'straw_brim', 'apron_tunic', 'forest_green', 'olive', 'none', 'bucket', 0.97, 0.99, 'smile']
  ],
  [
    '邢老五', 'm', 'elder', '赶驴老把式', 'elder', 0.90,
    '赶着毛驴走山道驮肥送种，脾气倔却心肠最热。',
    ['bronze', 'balding_elder', 'silver_grey', 'towel_wrap', 'mao_jacket', 'slate_grey', 'charcoal', 'mustache', 'hoe', 0.94, 0.97, 'determined']
  ],
  [
    '窦巧珍', 'f', 'adult', '缝纫能手', 'strong', 1.01,
    '修补麻袋棉衣一针一线见功夫，农忙照样下地抢收。',
    ['fair', 'single_braid', 'ink_black', 'none', 'floral_blouse', 'plum_floral', 'indigo', 'none', 'sickle', 0.96, 0.94, 'gentle']
  ],
  [
    '毕跃明', 'm', 'adult', '植保技术员', 'tech', 1.09,
    '深谙轮作倒茬与土法防虫，护得稻穗粒粒饱满。',
    ['warm', 'short_crop', 'ink_black', 'straw_brim', 'tech_shirt', 'army_green', 'olive', 'glasses', 'bucket', 1.02, 0.98, 'determined']
  ],
  [
    '倪秋月', 'f', 'youth', '记工助手', 'half', 0.85,
    '帮着抄写村志与工分榜，字迹娟秀人又勤快。',
    ['fair', 'bob', 'ink_black', 'none', 'floral_blouse', 'cream_shirt', 'deep_navy', 'red_scarf', 'clipboard', 0.91, 0.90, 'gentle']
  ],
  [
    '齐福生', 'm', 'elder', '老铁匠', 'elder', 0.94,
    '打铁四十载臂力不减，专给队里修补犁铧锄刃。',
    ['bronze', 'short_crop', 'silver_grey', 'towel_wrap', 'work_overalls', 'slate_grey', 'charcoal', 'mustache', 'hoe', 0.99, 1.04, 'determined']
  ],
  [
    '芦秀芝', 'f', 'adult', '割稻快手', 'strong', 1.06,
    '弯腰割稻又快又齐，稻茬留得像尺子量过一般。',
    ['tan', 'twin_braids', 'ink_black', 'straw_conical', 'apron_tunic', 'ochre_cotton', 'deep_navy', 'none', 'sickle', 0.99, 0.96, 'determined']
  ],
  [
    '焦铁山', 'm', 'adult', '开山放炮手', 'strong', 1.08,
    '胆大心细点炮精准，北岭崖石开梯田立下头功。',
    ['bronze', 'crew', 'charcoal', 'liberation_cap', 'work_overalls', 'army_green', 'olive', 'towel_neck', 'shovel', 1.07, 1.09, 'determined']
  ],
  [
    '温淑梅', 'f', 'elder', '老菜农', 'elder', 0.91,
    '自留地里四季不断青菜，育菜苗的手艺全村称赞。',
    ['warm', 'bun', 'silver_grey', 'straw_brim', 'floral_blouse', 'indigo_blue', 'indigo', 'none', 'hoe', 0.93, 0.95, 'smile']
  ],
  [
    '柳向荣', 'm', 'youth', '拖拉机学徒', 'tech', 1.08,
    '天天擦拭农机零件，盼着早日考下公社机手证。',
    ['warm', 'side_part', 'ink_black', 'blue_worker_cap', 'tech_shirt', 'navy_blue', 'deep_navy', 'towel_neck', 'shovel', 1.00, 0.98, 'cheerful']
  ],
  [
    '蓝小莲', 'f', 'youth', '采莲姑娘', 'half', 0.84,
    '东洼湿地长大水性极好，挖藕采菱帮队里创副业。',
    ['fair', 'twin_braids', 'ink_black', 'straw_conical', 'floral_blouse', 'mustard_cloth', 'indigo', 'none', 'basket', 0.90, 0.89, 'cheerful']
  ],
  [
    '谷丰年', 'm', 'adult', '插秧冠军', 'strong', 1.07,
    '双手齐插水田如飞，秧行横看竖看都成直线。',
    ['tan', 'short_crop', 'ink_black', 'straw_conical', 'cotton_vest', 'ochre_cotton', 'olive', 'towel_neck', 'hoe', 1.04, 1.04, 'cheerful']
  ],
  [
    '祝玉萍', 'f', 'adult', '农技记录员', 'tech', 1.10,
    '把每一茬作物的地力、墒情、产量整理得井井有条。',
    ['fair', 'single_braid', 'ink_black', 'none', 'tech_shirt', 'cream_shirt', 'charcoal', 'satchel', 'clipboard', 0.97, 0.93, 'gentle']
  ],
  [
    '关大鹏', 'm', 'adult', '水车能手', 'strong', 1.05,
    '踩龙骨水车脚力惊人，抗旱抢水能连踩两个时辰。',
    ['bronze', 'crew', 'ink_black', 'straw_brim', 'cotton_vest', 'forest_green', 'khaki', 'towel_neck', 'bucket', 1.06, 1.07, 'determined']
  ],
  [
    '郁红芳', 'f', 'adult', '铁姑娘队', 'strong', 1.05,
    '爱笑却最能吃苦，挑肥除草样样跑在最前头。',
    ['warm', 'twin_braids', 'ink_black', 'red_kerchief', 'mao_jacket', 'terracotta_red', 'deep_navy', 'none', 'hoe', 0.98, 0.96, 'cheerful']
  ],
  [
    '常老贵', 'm', 'elder', '老石匠', 'elder', 0.95,
    '打石碾、砌桥墩手艺精湛，一辈子跟石头打交道。',
    ['bronze', 'balding_elder', 'silver_grey', 'none', 'mao_jacket', 'slate_grey', 'charcoal', 'mustache', 'shovel', 0.97, 1.02, 'determined']
  ],
  [
    '曲桂芝', 'f', 'adult', '酿醋师傅', 'strong', 1.02,
    '高粱麦麸经她发酵醇香四溢，农忙也积极下田。',
    ['warm', 'bun', 'warm_brown', 'red_kerchief', 'apron_tunic', 'plum_floral', 'charcoal', 'none', 'bucket', 0.96, 0.98, 'smile']
  ],
  [
    '耿小蕾', 'f', 'youth', '送信姑娘', 'half', 0.86,
    '往返公社与青禾村报喜送信，脚底生风人人夸。',
    ['fair', 'bob', 'ink_black', 'liberation_cap', 'mao_jacket', 'army_green', 'olive', 'satchel', 'clipboard', 0.92, 0.90, 'cheerful']
  ],
  [
    '季春燕', 'f', 'youth', '返乡知青', 'tech', 1.09,
    '把温室育秧和绿肥轮作写进村报，点子多干劲足。',
    ['fair', 'twin_braids', 'ink_black', 'none', 'tech_shirt', 'indigo_blue', 'deep_navy', 'glasses', 'clipboard', 0.95, 0.92, 'cheerful']
  ],
  [
    '鲍长青', 'm', 'adult', '果树嫁接员', 'tech', 1.11,
    '在北岭坡试种抗旱果林，嫁接成活率十拿九稳。',
    ['warm', 'side_part', 'charcoal', 'straw_brim', 'mao_jacket', 'forest_green', 'khaki', 'satchel', 'sickle', 1.03, 1.00, 'gentle']
  ],
  [
    '戚凤兰', 'f', 'elder', '老养蜂人', 'elder', 0.93,
    '趁着油菜花开摆蜂箱，帮着庄稼授粉增产又酿蜜。',
    ['warm', 'bun', 'silver_grey', 'straw_brim', 'apron_tunic', 'ochre_cotton', 'indigo', 'none', 'basket', 0.94, 0.95, 'smile']
  ],
  [
    '宁铁锤', 'm', 'adult', '修桥能手', 'strong', 1.07,
    '青禾古渠上那座结实石板桥，就是他带头架起来的。',
    ['bronze', 'crew', 'ink_black', 'blue_worker_cap', 'work_overalls', 'mustard_cloth', 'charcoal', 'towel_neck', 'shovel', 1.06, 1.08, 'determined']
  ],
  [
    '岳秀华', 'f', 'adult', '生产副队长', 'strong', 1.08,
    '统筹派工条理清晰，和陈大柱一文一武撑起全队。',
    ['warm', 'bob', 'ink_black', 'blue_worker_cap', 'mao_jacket', 'indigo_blue', 'deep_navy', 'satchel', 'clipboard', 1.00, 0.96, 'determined']
  ]
];

export const VILLAGER_ROSTER = RAW_ROSTER_SPECS.map((spec, idx) =>
  makeCharacter(
    idx + 1,
    spec[0],
    spec[1],
    spec[2],
    spec[3],
    spec[4],
    spec[5],
    spec[6],
    spec[7]
  )
);

const ROSTER_BY_ID = new Map(VILLAGER_ROSTER.map((c) => [c.rosterId, c]));
const ROSTER_BY_NAME = new Map(VILLAGER_ROSTER.map((c) => [c.name, c]));

export function getRosterById(rosterId) {
  if (!rosterId || typeof rosterId !== 'string') return null;
  return ROSTER_BY_ID.get(rosterId) || null;
}

export function getRosterByName(name) {
  if (!name || typeof name !== 'string') return null;
  return ROSTER_BY_NAME.get(name) || null;
}

export function cloneAppearance(appearance) {
  return {
    skin: appearance.skin,
    hairStyle: appearance.hairStyle,
    hairColor: appearance.hairColor,
    hat: appearance.hat,
    outfitStyle: appearance.outfitStyle,
    outfitColor: appearance.outfitColor,
    pantsColor: appearance.pantsColor,
    accessory: appearance.accessory,
    tool: appearance.tool,
    bodyScale: {
      h: appearance.bodyScale.h,
      w: appearance.bodyScale.w
    },
    expression: appearance.expression
  };
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clampScale(val, min, max, fallback) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export function resolveVillagerAppearance(villager) {
  let matched = null;
  if (villager && typeof villager === 'object') {
    if (villager.rosterId) {
      matched = getRosterById(villager.rosterId);
    }
    if (!matched && villager.name) {
      matched = getRosterByName(villager.name);
      if (!matched) {
        const stripped = String(villager.name).replace(/\d+$/, '');
        if (stripped && stripped !== villager.name) {
          matched = getRosterByName(stripped);
        }
      }
    }
  }

  if (!matched) {
    const key =
      villager && typeof villager === 'object'
        ? `${villager.rosterId || ''}|${villager.id || ''}|${villager.name || ''}`
        : String(villager || 'default');
    const idx = hashString(key) % VILLAGER_ROSTER.length;
    matched = VILLAGER_ROSTER[idx];
  }

  const base = matched.appearance;
  const raw = villager && typeof villager === 'object' ? villager.appearance : null;
  if (!raw || typeof raw !== 'object') {
    return cloneAppearance(base);
  }

  const resolved = {};
  for (const key of Object.keys(APPEARANCE_ENUMS)) {
    resolved[key] = ENUM_SETS[key].has(raw[key]) ? raw[key] : base[key];
  }
  resolved.bodyScale = {
    h: clampScale(raw.bodyScale && raw.bodyScale.h, 0.88, 1.08, base.bodyScale.h),
    w: clampScale(raw.bodyScale && raw.bodyScale.w, 0.88, 1.10, base.bodyScale.w)
  };
  return resolved;
}
