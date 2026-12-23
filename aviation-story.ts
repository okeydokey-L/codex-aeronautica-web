import type { ProceduralAircraftId } from './procedural-aircraft';

export type StoryModelSource =
  | { kind: 'procedural'; id: ProceduralAircraftId }
  | { kind: 'glb'; url: string; propDir: 1 | -1; explodeOffsets: Record<string, [number, number, number]> };

export interface StoryChapter {
  id: string;
  year: string;
  eraRange: string;
  roman: string;
  plateTitle: string;
  tag: string;
  title: string;
  subtitle: string;
  narrative: string;
  highlights: [string, string, string, string];
  metrics: {
    structure: string;
    aero: string;
    propulsion: string;
  };
  actionLabel: string;
  actionHref: string;
  secondaryLabel?: string;
  secondaryHref?: string;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  defaultExplode: number;
  model: StoryModelSource;
}

export const STORY_CHAPTERS: StoryChapter[] = [
  {
    id: 'wright-1903',
    year: '1903',
    eraRange: '1903 · 基蒂霍克',
    roman: '第 1 章',
    plateTitle: '图一 · 莱特飞行者一号（1903）',
    tag: '动力飞行的零点',
    title: '莱特飞行者一号（Wright Flyer I）',
    subtitle: '基蒂霍克 12 秒、36.5 米 —— 从手稿走进天空的第一次受控飞行',
    narrative:
      '莱特兄弟并未盲目堆砌马力，而是像文艺复兴工程师一样亲手打造木质风洞，逐片重测 200 余种翼型升阻数据，并在草稿本上完成了「翘曲机翼滚转 + 前置鸭翼俯仰 + 方向舵联动」的三轴控制闭环。',
    highlights: [
      '双层微弧亚麻蒙布机翼',
      '云杉翼间立柱与斜拉张线',
      '左右反向对转双推力木桨',
      '自建风洞实测气动极曲线',
    ],
    metrics: {
      structure: '云杉木框架 + 亚麻蒙布',
      aero: '薄弧双翼 · 前置双层鸭翼',
      propulsion: '12 hp 铝缸机 · 翘曲翼三轴控制',
    },
    actionLabel: '进入 3D 迷你风洞，重演迎角升力实验',
    actionHref: '#play/tunnel',
    cameraPos: [1.58, 0.72, 1.38],
    cameraTarget: [0, 0.04, 0],
    defaultExplode: 0,
    model: { kind: 'procedural', id: 'wright-flyer' },
  },
  {
    id: 'monoplane-1935',
    year: '1935',
    eraRange: '1930s–1950s',
    roman: '第 2 章',
    plateTitle: '图二 · 悬臂单翼机 · NACA 2412',
    tag: '悬臂单翼与翼型工业化',
    title: '悬臂单翼与 NACA 翼型体系',
    subtitle: '告别张线阻力，常规翼身尾布局与 NACA 四位数翼型成为航空通用语言',
    narrative:
      '随着金属应力蒙皮与厚翼梁结构成熟，机翼不再需要层层立柱和张线，阻力骤降。与此同时，NACA 系统化发布了四位数翼型实验图谱，让设计师第一次能像查工程手册一样按需挑选弯度与厚度。',
    highlights: [
      '无张线悬臂单翼与铆接应力蒙皮',
      'NACA 2412 经典平衡升阻翼型',
      'NACA 环形整流罩与 7 缸星型活塞机',
      '多窗格温室座舱与轮裤流线起落架',
    ],
    metrics: {
      structure: '铆接铝合金应力蒙皮 + 翼梁盒',
      aero: '悬臂下单翼 · NACA 2412 翼型族',
      propulsion: 'NACA 整流罩星型机 · 金属变距桨',
    },
    actionLabel: '去翼型台生成 NACA 2412 与 3D 肋片',
    actionHref: '#tools/airfoil',
    cameraPos: [1.38, 0.66, 1.24],
    cameraTarget: [0, 0.01, 0.02],
    defaultExplode: 0,
    model: { kind: 'procedural', id: 'monoplane-1935' },
  },
  {
    id: 'jetliner-1968',
    year: '1968',
    eraRange: '1960s–1980s',
    roman: '第 3 章',
    plateTitle: '图三 · 后掠翼双发喷气客机（Mach 0.82）',
    tag: '全球商业航空跃迁',
    title: '喷气干线与后掠翼商业时代',
    subtitle: '28° 后掠锥度下单翼 + 高涵道涡扇引擎，重塑现代民航工业',
    narrative:
      '为了延缓高亚声速巡航时的跨声速激波阻力，机翼从平直走向大后掠角；翼吊双发高涵道涡扇引擎既为机翼卸载了根部弯矩，又大幅降低油耗，航空由此成为连接世界的基础设施产业。',
    highlights: [
      '28° 后掠锥度下单翼减波阻',
      '翼尖融合小翼削弱翼尖涡',
      '翼吊双发高涵道涡扇短舱',
      '圆形气密增压铝合金机身',
    ],
    metrics: {
      structure: '航空铝合金 + 气密增压机身',
      aero: '28° 后掠翼 · 翼尖融合小翼',
      propulsion: '翼吊双发高涵道涡扇 · 液压助力',
    },
    actionLabel: '去参数台测算展弦比、翼载与 WCL',
    actionHref: '#tools/parameters',
    cameraPos: [1.78, 0.88, 1.48],
    cameraTarget: [0, 0.02, -0.02],
    defaultExplode: 0,
    model: { kind: 'procedural', id: 'jetliner' },
  },
  {
    id: 'flying-wing-2005',
    year: '2005',
    eraRange: '1990s–2010s',
    roman: '第 4 章',
    plateTitle: '图四 · 无尾后掠飞翼无人机',
    tag: '无尾飞翼与数字飞控革命',
    title: '无尾飞翼与无人机飞控时代',
    subtitle: '取消尾翼减阻增效，碳纤复材与 IMU+PID 闭环改写飞行器边界',
    narrative:
      '省去传统机身与尾翼的湿面积阻力，把升力与容积融为一体的无尾后掠飞翼，借助 S 型反弯自稳翼型与微机电陀螺仪数字闭环，让高速巡航、航拍测绘与个人 FPV 穿越机全面普及。',
    highlights: [
      '28° 后掠无尾飞翼极简减阻',
      'S 型反弯翼型（Reflex）自配平',
      '双翼尖小翼兼顾航向与增效',
      '无刷锂电 + 开源数字飞控闭环',
    ],
    metrics: {
      structure: '碳纤维 / 复合材料 / EPO',
      aero: '后掠无尾飞翼 · 反弯自稳翼型',
      propulsion: '锂电无刷后推 · IMU+PID 增稳',
    },
    actionLabel: '用 CSV 试验数据绘制升阻极曲线',
    actionHref: '#tools/curve',
    cameraPos: [1.48, 0.78, 1.32],
    cameraTarget: [0, 0.02, -0.02],
    defaultExplode: 0,
    model: { kind: 'procedural', id: 'flying-wing-2005' },
  },
  {
    id: 'kt-cad-2026',
    year: '2026',
    eraRange: '2020s–今日',
    roman: '第 5 章',
    plateTitle: '图五 · 实测 CAD · KT-KFm2 航模（1497 mm）',
    tag: '桌面制造与个人航模时代',
    title: '展翼航模社 · KT-KFm2 实测 CAD 航模',
    subtitle: '今天，从气动仿真、3D 翼肋到 5mm KT 板手切试飞，只需一张书桌',
    narrative:
      '从达芬奇的羊皮卷、莱特兄弟的风洞本，到今天浏览器里的开源计算工具——切一片耐失速的 KFm2 阶梯翼、3D 打印 PETG 电机座，在展翼航模社的工具台与三维风洞中完成验证，亲手把想法送上天空。',
    highlights: [
      '5mm KT 板手切 KFm2 阶梯翼',
      'Ø6 碳杆主梁 + 5° 多段上反',
      'PETG 3D 打印电机座与快拆',
      '实测 CAD 装配体直接三维检视',
    ],
    metrics: {
      structure: '5mm KT 板 + 碳杆 + PETG 打印',
      aero: 'KFm2 阶梯翼 · 易手切高容错',
      propulsion: '2212 无刷前拉 · 浏览器三维风洞',
    },
    actionLabel: '在 3D 展示台拆解这架 CAD 航模',
    actionHref: '#play/showroom',
    secondaryLabel: '导入你自己的 .glb 模型',
    secondaryHref: '#play/showroom',
    cameraPos: [1.40, 0.70, 1.20],
    cameraTarget: [0, 0.03, -0.14],
    defaultExplode: 0,
    model: {
      kind: 'glb',
      url: '/models/kt-tractor-aircraft.glb',
      propDir: 1,
      explodeOffsets: {
        fuselage: [0, 0, 0],
        wing: [0, 0.24, 0],
        wing_spar: [0, 0.33, 0],
        hstab: [0, 0, -0.2],
        vstab: [0, 0.16, -0.2],
        propeller: [0, 0, 0.2],
        landing_gear: [0, -0.16, 0],
        hardware: [0, 0.08, 0.08],
      },
    },
  },
];
