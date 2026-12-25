// 二十四节气与江淮过渡带物候配置（每节气 15 游戏日，全年 360 游戏日）

export const DAYS_PER_TERM = 15;

export const SOLAR_TERMS = [
  { id: 0,  name: '立春', season: '春', temp: '微寒', rainChance: 0.35, evap: 1.4, proverb: '立春雨水到，早起晚睡觉，备好农具待春耕。', keyNode: '春备' },
  { id: 1,  name: '雨水', season: '春', temp: '渐暖', rainChance: 0.50, evap: 1.5, proverb: '雨水有雨庄稼好，大春小春一片宝。' },
  { id: 2,  name: '惊蛰', season: '春', temp: '转暖', rainChance: 0.40, evap: 1.8, proverb: '惊蛰一犁土，春分地气通，开荒备播正当时。', keyNode: '惊蛰开耕' },
  { id: 3,  name: '春分', season: '春', temp: '温和', rainChance: 0.45, evap: 2.0, proverb: '春分麦起身，一刻值千金。' },
  { id: 4,  name: '清明', season: '春', temp: '暖润', rainChance: 0.55, evap: 2.2, proverb: '清明前后，种瓜点豆。' },
  { id: 5,  name: '谷雨', season: '春', temp: '暖和', rainChance: 0.50, evap: 2.4, proverb: '谷雨种稻又点豆，莫误春播好农时。', keyNode: '谷雨春播' },
  { id: 6,  name: '立夏', season: '夏', temp: '初热', rainChance: 0.40, evap: 3.0, proverb: '立夏麦秀齐，早稻忙追肥。' },
  { id: 7,  name: '小满', season: '夏', temp: '渐热', rainChance: 0.45, evap: 3.3, proverb: '小满麦粒渐饱满，防风防旱记心间。' },
  { id: 8,  name: '芒种', season: '夏', temp: '炎热', rainChance: 0.40, evap: 3.8, proverb: '芒种忙，麦上场，稻插秧——全年最吃紧的双抢到了！', keyNode: '芒种双抢' },
  { id: 9,  name: '夏至', season: '夏', temp: '酷热', rainChance: 0.35, evap: 4.5, proverb: '夏至不过不热，江淮梅雨与伏旱交替。' },
  { id: 10, name: '小暑', season: '夏', temp: '酷热', rainChance: 0.25, evap: 5.2, proverb: '小暑大暑，上蒸下煮，水渠不畅易生大旱！', keyNode: '小暑防旱' },
  { id: 11, name: '大暑', season: '夏', temp: '酷暑', rainChance: 0.20, evap: 5.6, proverb: '伏天一滴水，秋后一粒粮。' },
  { id: 12, name: '立秋', season: '秋', temp: '秋老虎', rainChance: 0.30, evap: 4.2, proverb: '立秋稻抽穗，谨防秋老虎抽干地墒。' },
  { id: 13, name: '处暑', season: '秋', temp: '转凉', rainChance: 0.35, evap: 3.2, proverb: '处暑满地黄，家家修廪仓。' },
  { id: 14, name: '白露', season: '秋', temp: '凉爽', rainChance: 0.35, evap: 2.5, proverb: '白露早，寒露迟，秋分种麦正当时。' },
  { id: 15, name: '秋分', season: '秋', temp: '凉爽', rainChance: 0.30, evap: 2.2, proverb: '秋分稻见黄，颗粒归仓按工分粮！', keyNode: '秋分结算' },
  { id: 16, name: '寒露', season: '秋', temp: '微冷', rainChance: 0.25, evap: 1.8, proverb: '寒露抢种冬小麦，保住来年芒种粮。' },
  { id: 17, name: '霜降', season: '秋', temp: '初霜', rainChance: 0.20, evap: 1.5, proverb: '霜降见霜，露天秋作收尾入库。' },
  { id: 18, name: '立冬', season: '冬', temp: '寒冷', rainChance: 0.25, evap: 1.0, proverb: '立冬地冻停春作，正是冬修水利、积肥开荒好时候。', keyNode: '立冬冬闲' },
  { id: 19, name: '小雪', season: '冬', temp: '严寒', rainChance: 0.30, evap: 0.8, proverb: '小雪雪满天，来年必丰年。' },
  { id: 20, name: '大雪', season: '冬', temp: '严寒', rainChance: 0.35, evap: 0.7, proverb: '大雪盖冬麦，盖住麦苗暖又肥。' },
  { id: 21, name: '冬至', season: '冬', temp: '数九', rainChance: 0.25, evap: 0.6, proverb: '冬至大如年，畜圈积肥莫偷闲。' },
  { id: 22, name: '小寒', season: '冬', temp: '极寒', rainChance: 0.25, evap: 0.6, proverb: '小寒修梯田，开春多打粮。' },
  { id: 23, name: '大寒', season: '冬', temp: '岁末', rainChance: 0.30, evap: 0.7, proverb: '瑞雪兆丰年，大寒岁末总盘点，翻开新岁账本！', keyNode: '大寒总盘点' }
];

export function getSolarTerm(index) {
  return SOLAR_TERMS[((index % 24) + 24) % 24];
}

export function isWinterTerm(termIndex) {
  const idx = ((termIndex % 24) + 24) % 24;
  return idx >= 18 || idx <= 1; // 立冬至雨水
}
