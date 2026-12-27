// 1960s–70s 青禾村百人社员名录（120 名独立具名社员 + 共享 2D/3D 外观 DNA 契约）
// 采用混合基数 Base90 紧凑 DNA 编码（每名社员 7 字节）+ 启动时一次性无损展开，100% 字节级等价。

const sp = (s) => s.split(' ');

export const APPEARANCE_ENUMS = {
  skin: sp('fair warm tan bronze'),
  hairStyle: sp('short_crop side_part twin_braids single_braid bun bob balding_elder crew'),
  hairColor: sp('ink_black charcoal warm_brown silver_grey'),
  hat: sp('straw_conical straw_brim liberation_cap blue_worker_cap towel_wrap red_kerchief none'),
  outfitStyle: sp('mao_jacket cotton_vest floral_blouse work_overalls tech_shirt apron_tunic'),
  outfitColor: sp('indigo_blue army_green terracotta_red slate_grey ochre_cotton cream_shirt forest_green plum_floral navy_blue mustard_cloth'),
  pantsColor: sp('deep_navy charcoal khaki olive indigo'),
  accessory: sp('red_scarf towel_neck satchel glasses mustache none'),
  tool: sp('hoe shovel sickle bucket clipboard basket'),
  expression: sp('smile determined gentle cheerful')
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

const AGE_GROUPS = sp('adult youth elder');
const TIER_LIST = sp('strong half tech elder');
const RADICES = [2, 3, 4, 41, 4, 8, 4, 7, 6, 10, 5, 6, 6, 4, 21, 22];

// 120 名社员文本列（name|role|bio，按编号 001–120 顺序严格保留）
const ROSTER_TEXT = `陈大柱|生产队长|扛过铁锹带过队，全村人心里最踏实的主心骨。
李建军|青壮劳力|复员回乡的实诚汉子，翻地开沟一马当先。
张卫东|青壮劳力|肩宽力大爱抢重活，挑土修渠从不喊累。
王解放|青壮劳力|性子爽朗干活利索，麦收抢种总冲在前头。
赵红梅|铁姑娘队|公社出了名的铁姑娘排头兵，割麦速度赛过小伙。
孙桂兰|青壮劳力|手脚麻利心又细，管田护苗样样不含糊。
刘小栓|半劳力|机灵勤快的半大小伙，送水拾穗跑得比风快。
钱秀芬|半劳力|爱笑爱唱山歌的小姑娘，选种晒谷总有她帮忙。
林秀兰|赤脚农技员|随身带着农技笔记，一心琢磨良种与测土施肥。
周老栓|老把式饲养员|侍弄耕牛三十年的老行家，摸摸牛角就知旱涝。
吴大强|水利突击手|修渠筑坝的硬骨头，一锹能甩出半丈远。
郑春生|育秧能手|看云识天看水护秧，他撒下的秧苗最齐整。
冯秀英|铁姑娘队|扎着双辫扛锄上坡，风里雨里从不掉队。
陈建国|民兵排长|站姿笔挺口号响，抢险救灾永远冲在第一排。
杨铁牛|开荒先锋|人如其名力大如牛，荒坡乱石见了他都让路。
朱翠花|采茶姑娘|十指翻飞采春茶，山坡上总飘着她的欢快小调。
徐志强|返乡知青|城里中学毕业回村，把物理化学全用进农田。
何玉兰|记工会计|一把算盘打得噼啪响，全队工分账目分毫不差。
高胜利|拖拉机学徒|听柴油机声就能断毛病，梦想开着铁牛耕遍青禾。
马翠莲|织布能手|农忙下地割稻子，农闲织出全村最结实的土布。
罗二娃|放牛娃|吹着短笛放黄牛，哪片草坡最嫩他门儿清。
梁红霞|广播员|大喇叭里清亮的声音，每天清晨鼓舞全队士气。
宋援朝|木工瓦匠|盖民房修粮仓离不了他，墨斗刨子手艺一绝。
唐淑芬|育种助教|帮着林秀兰做对比试验，田间记录密密麻麻。
许大勇|挑水能手|扁担压弯腰不弯，伏旱天里一趟能挑两百斤水。
韩梅花|晒谷姑娘|翻谷扬场动作轻快，绝不浪费一颗金黄稻粒。
曹国强|水利测绘员|挎着水平仪走遍沟壑，新渠走向全在他胸中。
邓小芳|返乡知青|手抄农技黑板报字迹工整，爱给乡亲讲新农法。
彭满仓|老粮仓管|防潮防鼠有一套老法子，粮仓门锁钥匙随身带。
曾巧云|饲养能手|剁草拌料格外用心，圈里的猪崽牛犊油光水滑。
肖跃进|铁匠师傅|风箱一拉火星四溅，全队的锄头镰刀都经他淬火。
田大妮|铁姑娘队|嗓门亮干劲足，插秧比赛连拿三年公社头名。
董庆丰|老把式农师|节气谚语张口就来，哪块土宜麦宜稻一摸便知。
袁秀珍|赤脚医生|背着红十字药箱走村串户，草药针灸样样精通。
潘长顺|磨坊师傅|石磨声里度过半辈子，磨出的白面又细又香。
于金凤|妇女队长|带头修梯田、组织夜校，村里姐妹都服她指挥。
蒋石头|采石能手|挥大锤凿青石毫不含糊，北岭梯田石堰全靠他。
蔡玉梅|供销代办|跑公社调化肥换良种，嘴甜心细从不误农时。
魏向阳|排灌机手|管着队里的水泵与机井，旱季里就是庄稼的救星。
丁兰英|老绣娘|眼神依然清亮，农忙帮着选豆种、缝补麻袋。
沈永红|水利突击手|冬天光脚下水清淤泥，喊着号子把工期抢前半月。
卢春桃|采茶姑娘|清晨露水未干便背篓上坡，手快得像枝头春燕。
姚志远|返乡知青|带着一箱农业科普书回乡，最爱琢磨高产密植。
姜淑兰|育秧能手|浸种催芽精准控温，村头秧田年年青翠喜人。
崔大栓|赶车把式|响鞭一甩满车粮食稳稳进仓，走夜路从不翻车。
谭秀娥|养蚕婆婆|一辈子爱惜桑叶蚕茧，闲暇也帮村里照看菜畦。
陆爱国|农机修理工|扳手起子不离身，脱粒机水车经他一修就顺溜。
汪桂花|炊事班长|麦收大忙烧好绿豆汤送田头，大伙干活更有劲。
范铁柱|挑担快手|两筐农家肥健步如飞，山坡田埂如履平地。
金小红|记工员|天天傍晚准时敲钟记工，字迹清秀大伙都夸好。
石永刚|砌墙瓦匠|青砖瓦房砌得笔直方正，防风防雨能住五十年。
廖秋菊|铁姑娘队|秋收抢割手起镰落，一身干练劲头不输男劳力。
贾老根|老渔把式|熟知古渠水文深浅，哪段堤坝渗水一眼就看穿。
夏素琴|民办教师|白天教娃识字算术，晚上帮大队办扫盲农技班。
韦振华|气象观测员|自制土风标雨量筒，倒春寒来临前总能抢先预警。
付玉珍|育秧能手|选粒饱满、播种匀称，水田里的一把好手。
方二虎|割草少年|背着大竹筐满山打猪草，干活利落还爱钻研。
白雪梅|赤脚护农员|背着放大镜查虫情，用土法烟草水护住千亩苗。
邹长林|护林老伯|守着北岭松林几十年，修梯田时帮着选定水土线。
孟春花|采棉能手|秋风起时腰系大布兜，一天采的棉花堆成小山。
熊大奎|打井先锋|抡锤打钎虎虎生风，硬是在旱坡打出甜水井。
秦秀莲|磨坊帮手|筛面扬糠细致麻利，总把磨坊收拾得一尘不染。
邱明亮|放羊娃|赶着羊群走遍山梁，顺带帮队里积下满圈羊粪肥。
江月娥|老药农|认得百十种山野草药，秋收农忙常煮凉茶防暑。
尹向东|民兵副排长|夜巡粮仓风雨无阻，白天扛锄下田照样争先进。
薛丽华|良种试验员|对杂交水稻父本母本烂熟于心，是农技站骨干。
闫庆海|砖窑师傅|看火色听窑声，烧出的青砖敲起来当当响。
段小英|摘豆姑娘|大豆成熟时手脚飞快，笑称给大地种绿肥最光荣。
雷振国|拖拉机手|公社农机站培训归来的好手，开起手扶拖拉机稳得很。
侯桂香|粮仓看守婆|耳聪目明责任心强，麻雀都别想偷啄一口队粮。
龙大海|修渠石匠|凿渠砌闸分毫不差，古渠通水那晚激动得落了泪。
史翠兰|晒场把式|看云抢收晒谷有绝活，阵雨来前总能把粮归垛。
陶建华|农技学徒|跟着林秀兰学嫁接测肥，笔记本翻得卷了边。
贺红英|铁姑娘队长|哪有硬仗哪有她，带着姑娘们打响北岭开山第一炮。
顾老顺|编筐老匠|青竹篾在手里翻飞，全队装粮的竹筐箩兜皆出他手。
毛秀云|供销记账员|收购土产分发农具样样清楚，人称活账本。
郝铁军|犁地能手|扶起步犁一条直线，犁出的土垄深浅匀称漂亮。
龚玉芳|养鸡姑娘|喂鸡捡蛋手脚轻巧，逢年过节给全队添不少油水。
邵文博|返乡知青|爱画农田规划图，把青禾村每条沟渠标得清清楚楚。
万素芬|挑水能手|肩挑两桶井水走田埂，菜园秧田全靠她润泽。
钱小梅|送水姑娘|大热天挎着瓦罐给田头社员送凉茶，笑声最甜。
严桂英|老接生婆|全村一半小娃是她接生的，农忙时也帮着晒粮选种。
覃永顺|梯田能手|祖辈在山区修梯田，最懂怎么垒石坝留雨水。
武春妮|拾穗姑娘|收割过后细细捡拾遗穗，颗粒归仓从不马虎。
戴建平|农田测土员|抓一把土搓搓就能判酸碱，配施绿肥农家肥最准。
莫彩霞|采桑能手|干活利索爱帮邻居，春耕秋收总是满工分。
孔老满|老木匠|修水车造谷耙手到擒来，村里农具离不了他。
汤淑贞|赤脚医生|田头摔伤中暑第一时间赶到，乡亲们最信赖她。
康卫国|水利突击手|扛麻袋堵管涌毫不含糊，是古渠闸口的守护神。
易小翠|育苗学徒|天天蹲在试验田边量苗高，盼着早日当上农技员。
乔庆生|积肥能手|沤绿肥堆塘泥样样在行，让薄地也能打出高产粮。
赖金兰|老茶农|炒春茶看火候全凭手感，农忙时照看秧田最仔细。
樊二牛|看瓜少年|夏夜守着自留地瓜棚，顺带帮队里巡看渠水闸。
兰玉凤|铁姑娘队|挥起铁锹挖土方不输壮汉，唱着劳动号子振奋人心。
殷保国|水泵电工|架电线修抽水机样样拿手，全村机电设备靠他护航。
施慧敏|返乡知青|擅长绘制病虫害图谱，帮乡亲少走不少弯路。
鲁大壮|扛包快手|二百斤粮袋肩上一搭健步上垛，粮仓交粮全靠他。
葛春梅|饲猪能手|摸索青贮饲料配方，让集体畜圈年年肥猪满栏。
邢老五|赶驴老把式|赶着毛驴走山道驮肥送种，脾气倔却心肠最热。
窦巧珍|缝纫能手|修补麻袋棉衣一针一线见功夫，农忙照样下地抢收。
毕跃明|植保技术员|深谙轮作倒茬与土法防虫，护得稻穗粒粒饱满。
倪秋月|记工助手|帮着抄写村志与工分榜，字迹娟秀人又勤快。
齐福生|老铁匠|打铁四十载臂力不减，专给队里修补犁铧锄刃。
芦秀芝|割稻快手|弯腰割稻又快又齐，稻茬留得像尺子量过一般。
焦铁山|开山放炮手|胆大心细点炮精准，北岭崖石开梯田立下头功。
温淑梅|老菜农|自留地里四季不断青菜，育菜苗的手艺全村称赞。
柳向荣|拖拉机学徒|天天擦拭农机零件，盼着早日考下公社机手证。
蓝小莲|采莲姑娘|东洼湿地长大水性极好，挖藕采菱帮队里创副业。
谷丰年|插秧冠军|双手齐插水田如飞，秧行横看竖看都成直线。
祝玉萍|农技记录员|把每一茬作物的地力、墒情、产量整理得井井有条。
关大鹏|水车能手|踩龙骨水车脚力惊人，抗旱抢水能连踩两个时辰。
郁红芳|铁姑娘队|爱笑却最能吃苦，挑肥除草样样跑在最前头。
常老贵|老石匠|打石碾、砌桥墩手艺精湛，一辈子跟石头打交道。
曲桂芝|酿醋师傅|高粱麦麸经她发酵醇香四溢，农忙也积极下田。
耿小蕾|送信姑娘|往返公社与青禾村报喜送信，脚底生风人人夸。
季春燕|返乡知青|把温室育秧和绿肥轮作写进村报，点子多干劲足。
鲍长青|果树嫁接员|在北岭坡试种抗旱果林，嫁接成活率十拿九稳。
戚凤兰|老养蜂人|趁着油菜花开摆蜂箱，帮着庄稼授粉增产又酿蜜。
宁铁锤|修桥能手|青禾古渠上那座结实石板桥，就是他带头架起来的。
岳秀华|生产副队长|统筹派工条理清晰，和陈大柱一文一武撑起全队。`;

// 每位社员 7 字符 Base90 混合基数紧凑 DNA 编码（取代 16 字符展开串，净省 >1 KB raw）：
// 按 RADICES 顺序打包 gender/ageGroup/tier/efficiency/10 项 appearance/bodyScale.h/bodyScale.w
const ROSTER_CODES =
  '*I?B`D$b02xk&$YT>]H%$9Y=^Wq#|#w^nW5#eLc,H5|aNp:w*.z;i*M;P2O=oP8`;Vd3e3X+B_5-$]qM)d}#' +
  'V*cvoZ5:ky%/0$/>4/u-$+}sp(N5FOQ_+J-)MZgfP8HVRXt}&v|0s|Q5`GR[@8+Suf:Do;{@gkJ)$vJcf[P8' +
  'U%(2m&$8LHY+m;:P39:$(JpI5Oz=fyWxVs3-d]SyQ5wtot7-${o2>b[5g5][jv3Z^@qqS8kP38il3=%4?1_5' +
  '5~DYw0$fHfcYG8l]I)}}&J/[bO:Dng#ZE%$EO>j?l;#3pr,J-/uTg{T5+L.<4*$jP[bR=DnX)jW%(Swa2xN5' +
  ';aj`5-$t41Har;ZA9B)&$|w`_yZ5H)lQ8k398m/XJ8xK#05z&*)YJjQ5F|JIZ7+]PS_2}=8`%nep3Z.1I%U5' +
  '5M#|t0${,ri0K5mM2{r3+_)J~UCD)`{=H)$Ej=rrV8(`y|n&$[hP,@l;GZAz|}&?N&T68D/uRh5-$6PC-sQ5' +
  'cj0U{F-$mx?ua5`~McNj3$DPRiG8xN+Kn*$EbxRKi;KXg~-M-f#iweU5uYlD*m;clCLR=D+AtJ4-$aXSt$d;' +
  '}8aR9}&T+<H+Q5q6e+Ws3$2vifP8NvJ~)*$~QDXao;:X=)0#$I;xX=ADOcfh95+PG?cnW55fZP:$(Np^a<}=' +
  'Y[9ot0$RxY+yN5c{.W4e31,$.(K5M;hf)w&1d72[l;~|>rfp3|}m}X[5BItLv0$,(`~P=D3#`AmG-Dz~9=i;' +
  '=2W?J,$:#H:^P8y_M;l&$x3rTnW5$6A}At3rV%K|N5STUF]o;ts114}=x3s@9}&#M2>VCDbRY-r-$bgC24b5';

const E = APPEARANCE_ENUMS;

function decodeDna(str, offset) {
  let n = 0;
  for (let k = 6; k >= 0; k--) {
    const c = str.charCodeAt(offset + k);
    n = n * 90 + (c > 92 ? c - 37 : c > 39 ? c - 36 : c - 35);
  }
  const v = new Array(16);
  for (let i = 15; i >= 0; i--) {
    v[i] = n % RADICES[i];
    n = Math.floor(n / RADICES[i]);
  }
  return v;
}

export const VILLAGER_ROSTER = ROSTER_TEXT.split('\n').map((line, idx) => {
  const [name, role, bio] = line.split('|');
  const d = decodeDna(ROSTER_CODES, idx * 7);
  return {
    rosterId: `char_${String(idx + 1).padStart(3, '0')}`,
    name,
    gender: d[0] ? 'f' : 'm',
    ageGroup: AGE_GROUPS[d[1]],
    role,
    tier: TIER_LIST[d[2]],
    efficiency: (d[3] + 75) / 100,
    bio,
    appearance: {
      skin: E.skin[d[4]],
      hairStyle: E.hairStyle[d[5]],
      hairColor: E.hairColor[d[6]],
      hat: E.hat[d[7]],
      outfitStyle: E.outfitStyle[d[8]],
      outfitColor: E.outfitColor[d[9]],
      pantsColor: E.pantsColor[d[10]],
      accessory: E.accessory[d[11]],
      tool: E.tool[d[12]],
      bodyScale: {
        h: (d[14] + 88) / 100,
        w: (d[15] + 89) / 100
      },
      expression: E.expression[d[13]]
    }
  };
});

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
