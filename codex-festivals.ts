export type FestivalId =
  | 'none'
  | 'spring-festival'
  | 'qingming-kite'
  | 'mid-autumn'
  | 'national-day'
  | 'aviation-day'
  | 'winter-holiday';

export interface FestivalSpec {
  id: Exclude<FestivalId, 'none'>;
  name: string;
  shortLabel: string;
  subtitle: string;
  ribbonText: string;
  dateHint: string;
  accentColor: string;
  secondaryColor: string;
  foilColor: string;
  rimLightColor: string;
  liveryName: string;
  sealTop: string;
  sealBottom: string;
  sealChar: string;
}

export const FESTIVAL_CATALOG: FestivalSpec[] = [
  {
    id: 'aviation-day',
    name: '国际民航日 · 莱特首飞纪念周',
    shortLabel: '飞行纪念周',
    subtitle: '国际民航日 · 莱特首飞周',
    ribbonText: '12.7 国际民航日 — 12.17 莱特首飞纪念周 · 致敬人类百廿年飞行史',
    dateHint: '12月7日 – 12月17日',
    accentColor: '#8a531e',
    secondaryColor: '#3f4a36',
    foilColor: '#b88c3e',
    rimLightColor: '#d4a86c',
    liveryName: '莱特首飞百廿年纪念涂装',
    sealTop: '国际民航日 · 纪念',
    sealBottom: '1903 首飞致敬',
    sealChar: '首飞',
  },
  {
    id: 'spring-festival',
    name: '春节 · 岁次迎春展翼',
    shortLabel: '春节特装',
    subtitle: '岁启新航 · 迎春特辑',
    ribbonText: '新春大吉 · 愿每一次手抛起飞皆顺风稳降，新岁长空展翼',
    dateHint: '农历除夕前 – 元宵',
    accentColor: '#943125',
    secondaryColor: '#4d3522',
    foilColor: '#be8f36',
    rimLightColor: '#daa86a',
    liveryName: '故宫朱磦泥金贺岁涂装',
    sealTop: '岁次迎春 · 展翼',
    sealBottom: '新岁顺风稳降',
    sealChar: '迎春',
  },
  {
    id: 'qingming-kite',
    name: '清明纸鸢季 · 东风放纸鸢',
    shortLabel: '纸鸢季',
    subtitle: '清明纸鸢 · 东风特辑',
    ribbonText: '清明东风起 · 从两千年前的木鸢纸鸢，到今天手里的固定翼航模',
    dateHint: '4月3日 – 4月6日',
    accentColor: '#3a5a45',
    secondaryColor: '#7a5a32',
    foilColor: '#b3904c',
    rimLightColor: '#c6b27d',
    liveryName: '松烟竹骨纸鸢涂装',
    sealTop: '清明纸鸢 · 东风',
    sealBottom: '古风纸鸢特辑',
    sealChar: '纸鸢',
  },
  {
    id: 'mid-autumn',
    name: '中秋 · 婵娟夜航',
    shortLabel: '中秋特装',
    subtitle: '中秋望月 · 夜航特辑',
    ribbonText: '但愿人长久，千里共长空 · 中秋赏月夜航手稿特辑',
    dateHint: '农历八月十三 – 十六',
    accentColor: '#2e4259',
    secondaryColor: '#5a452d',
    foilColor: '#c4943a',
    rimLightColor: '#dab36b',
    liveryName: '花青鎏金望月涂装',
    sealTop: '中秋望月 · 夜航',
    sealBottom: '千里共长空',
    sealChar: '望月',
  },
  {
    id: 'national-day',
    name: '国庆 · 长空五机编队',
    shortLabel: '国庆特装',
    subtitle: '国庆佳节 · 山河长空',
    ribbonText: '国庆佳节 · 五机编队掠空致敬，祝祖国航空事业蒸蒸日上',
    dateHint: '10月1日 – 10月7日',
    accentColor: '#963024',
    secondaryColor: '#4a3726',
    foilColor: '#bc8a2f',
    rimLightColor: '#d9a664',
    liveryName: '五机编队礼仪彩带涂装',
    sealTop: '国庆佳节 · 长空',
    sealBottom: '五机编队致敬',
    sealChar: '长空',
  },
  {
    id: 'winter-holiday',
    name: '冬日星航 · 圣诞与元旦',
    shortLabel: '冬日星航',
    subtitle: '岁末星航 · 冬日特辑',
    ribbonText: '冬日晴空与六角雪晶 · 祝你岁末顺遂，新年飞向更高天际',
    dateHint: '12月22日 – 1月3日',
    accentColor: '#2e4a3b',
    secondaryColor: '#8b3828',
    foilColor: '#c29e59',
    rimLightColor: '#d8be88',
    liveryName: '冬至松墨星金涂装',
    sealTop: '冬日星航 · 岁末',
    sealBottom: '雪晶星航特辑',
    sealChar: '星航',
  },
];

// Accurate Gregorian windows for Chinese Spring Festival (CNY -2d to +15d) & Mid-Autumn (-2d to +1d), 2025–2030
const LUNAR_WINDOWS: Record<number, { cny: [number, number, number, number]; midAutumn: [number, number, number, number] }> = {
  2025: { cny: [1, 27, 2, 12], midAutumn: [10, 4, 10, 7] },
  2026: { cny: [2, 15, 3, 3], midAutumn: [9, 23, 9, 26] },
  2027: { cny: [2, 4, 2, 20], midAutumn: [9, 13, 9, 16] },
  2028: { cny: [1, 24, 2, 9], midAutumn: [10, 1, 10, 4] },
  2029: { cny: [2, 11, 2, 27], midAutumn: [9, 20, 9, 23] },
  2030: { cny: [2, 1, 2, 17], midAutumn: [9, 10, 9, 13] },
};

function inMdRange(m: number, d: number, sm: number, sd: number, em: number, ed: number): boolean {
  const cur = m * 100 + d;
  const start = sm * 100 + sd;
  const end = em * 100 + ed;
  if (start <= end) return cur >= start && cur <= end;
  return cur >= start || cur <= end;
}

export function detectFestivalForDate(date: Date = new Date()): FestivalId {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();

  const lunar = LUNAR_WINDOWS[y];
  if (lunar) {
    if (inMdRange(m, d, ...lunar.cny)) return 'spring-festival';
    if (inMdRange(m, d, ...lunar.midAutumn)) return 'mid-autumn';
  }

  if (inMdRange(m, d, 4, 3, 4, 6)) return 'qingming-kite';
  if (inMdRange(m, d, 10, 1, 10, 7)) return 'national-day';
  if (inMdRange(m, d, 12, 7, 12, 17)) return 'aviation-day';
  if (inMdRange(m, d, 12, 22, 1, 3)) return 'winter-holiday';

  return 'none';
}

export function getFestivalSpec(id: FestivalId): FestivalSpec | null {
  if (id === 'none') return null;
  return FESTIVAL_CATALOG.find(f => f.id === id) ?? null;
}
