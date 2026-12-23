export type AircraftId =
  | 'trainer'
  | 'glider'
  | 'aerobatic'
  | 'flying-wing'
  | 'kt-tractor'
  | 'kt-pusher';

export interface AircraftSpec {
  id: AircraftId;
  name: string;
  shortName: string;
  englishName: string;
  tagline: string;
  modelUrl: string;
  svgUrl: string;
  spanMm: number;
  lengthMm: number;
  airfoil: string;
  wingAreaM2: number;
  meanChordM: number;
  stallDeg: number;
  zeroLiftDeg: number;
  cd0: number;
  oswaldE: number;
  sweepDeg: number;
  a2dPerRad: number;
  clMaxRef: number;
  stallSoftness: number;
  typicalMassG: number;
  wingY: number;
  gridY: number;
  minDistance: number;
  maxDistance: number;
  propDir: 1 | -1;
  cameraTarget: [number, number, number];
  cameraViews: { id: string; label: string; pos: [number, number, number] }[];
  explodeOffsets: Record<string, [number, number, number]>;
}

export const AIRCRAFT_KEY = 'aerolab-aircraft-v1';

export const AIRCRAFT_CATALOG: AircraftSpec[] = [
  {
    id: 'trainer',
    name: '上单翼练习机',
    shortName: '练习机',
    englishName: '1.2m HIGH-WING TRAINER',
    tagline: '经典上单翼 + 前三点起落架，稳定好飞，适合入门训练。',
    modelUrl: '/models/trainer-aircraft.glb',
    svgUrl: '/media/trainer-livery-2d.svg',
    spanMm: 1200,
    lengthMm: 880,
    airfoil: 'NACA 2412',
    wingAreaM2: 0.204,
    meanChordM: 0.17,
    stallDeg: 13.5,
    zeroLiftDeg: -2.0,
    cd0: 0.048,
    oswaldE: 0.76,
    sweepDeg: 2,
    a2dPerRad: 5.95,
    clMaxRef: 1.14,
    stallSoftness: 3.8,
    typicalMassG: 1150,
    wingY: 0.085,
    gridY: -0.195,
    minDistance: 0.85,
    maxDistance: 4.2,
    propDir: 1,
    cameraTarget: [0, 0.02, -0.02],
    cameraViews: [
      { id: 'iso', label: '3/4 视角', pos: [1.15, 0.62, 1.05] },
      { id: 'top', label: '俯视', pos: [0.01, 1.85, 0.01] },
      { id: 'side', label: '侧视', pos: [1.65, 0.12, 0] },
      { id: 'front', label: '正视', pos: [0, 0.22, 1.55] },
    ],
    explodeOffsets: {
      fuselage: [0, 0, 0],
      canopy: [0, 0.08, 0.06],
      wing: [0, 0.24, 0],
      hstab: [0, 0, -0.18],
      vstab: [0, 0.14, -0.18],
      propeller: [0, 0, 0.18],
      landing_gear: [0, -0.16, 0],
    },
  },
  {
    id: 'glider',
    name: '大展弦比滑翔机',
    shortName: '滑翔机',
    englishName: '1.8m THERMAL GLIDER',
    tagline: '多段上反机翼 + T 型尾翼 + 机头折桨，专为热气流长航时滑翔设计。',
    modelUrl: '/models/glider-aircraft.glb',
    svgUrl: '/media/glider-livery-2d.svg',
    spanMm: 1800,
    lengthMm: 1120,
    airfoil: 'NACA 2410',
    wingAreaM2: 0.225,
    meanChordM: 0.125,
    stallDeg: 13.0,
    zeroLiftDeg: -2.2,
    cd0: 0.025,
    oswaldE: 0.84,
    sweepDeg: 3,
    a2dPerRad: 6.05,
    clMaxRef: 1.2,
    stallSoftness: 3.6,
    typicalMassG: 980,
    wingY: 0.055,
    gridY: -0.075,
    minDistance: 1.0,
    maxDistance: 5.2,
    propDir: 1,
    cameraTarget: [0, 0.05, -0.10],
    cameraViews: [
      { id: 'iso', label: '3/4 视角', pos: [1.45, 0.72, 1.30] },
      { id: 'top', label: '俯视', pos: [0.01, 2.35, -0.05] },
      { id: 'side', label: '侧视', pos: [1.95, 0.16, -0.10] },
      { id: 'front', label: '正视', pos: [0, 0.28, 1.95] },
    ],
    explodeOffsets: {
      fuselage: [0, 0, 0],
      canopy: [0, 0.11, 0.08],
      wing: [0, 0.26, 0],
      hstab: [0, 0.22, -0.22],
      vstab: [0, 0.10, -0.18],
      propeller: [0, 0, 0.20],
      landing_gear: [0, -0.10, 0],
    },
  },
  {
    id: 'aerobatic',
    name: '轻型特技竞速机',
    shortName: '特技机',
    englishName: '1.1m AEROBATIC SPORT',
    tagline: '对称中单翼 + 流线泡式座舱 + 轮裤后三点起落架，滚转凌厉。',
    modelUrl: '/models/aerobatic-aircraft.glb',
    svgUrl: '/media/aerobatic-livery-2d.svg',
    spanMm: 1100,
    lengthMm: 920,
    airfoil: 'NACA 0012',
    wingAreaM2: 0.203,
    meanChordM: 0.185,
    stallDeg: 12.5,
    zeroLiftDeg: 0.0,
    cd0: 0.044,
    oswaldE: 0.75,
    sweepDeg: 5,
    a2dPerRad: 5.85,
    clMaxRef: 0.96,
    stallSoftness: 3.4,
    typicalMassG: 1050,
    wingY: 0.0,
    gridY: -0.198,
    minDistance: 0.80,
    maxDistance: 4.0,
    propDir: 1,
    cameraTarget: [0, 0.01, -0.04],
    cameraViews: [
      { id: 'iso', label: '3/4 视角', pos: [1.10, 0.56, 1.02] },
      { id: 'top', label: '俯视', pos: [0.01, 1.78, -0.02] },
      { id: 'side', label: '侧视', pos: [1.62, 0.10, -0.04] },
      { id: 'front', label: '正视', pos: [0, 0.18, 1.50] },
    ],
    explodeOffsets: {
      fuselage: [0, 0, 0],
      canopy: [0, 0.15, 0.02],
      wing: [0, -0.16, 0.06],
      hstab: [0, 0, -0.20],
      vstab: [0, 0.15, -0.20],
      propeller: [0, 0, 0.20],
      landing_gear: [0, -0.22, 0],
    },
  },
  {
    id: 'flying-wing',
    name: '三角飞翼 FPV',
    shortName: '飞翼 FPV',
    englishName: '1.0m SWEPT FPV WING',
    tagline: '28° 后掠无尾飞翼 + 双翼尖小翼 + 后推电机，高速巡航与穿越利器。',
    modelUrl: '/models/flying-wing-aircraft.glb',
    svgUrl: '/media/flying-wing-livery-2d.svg',
    spanMm: 1000,
    lengthMm: 455,
    airfoil: 'NACA 2311 Reflex',
    wingAreaM2: 0.23,
    meanChordM: 0.23,
    stallDeg: 14.5,
    zeroLiftDeg: -1.0,
    cd0: 0.03,
    oswaldE: 0.7,
    sweepDeg: 28,
    a2dPerRad: 5.75,
    clMaxRef: 0.88,
    stallSoftness: 4.5,
    typicalMassG: 680,
    wingY: 0.008,
    gridY: -0.072,
    minDistance: 0.72,
    maxDistance: 3.6,
    propDir: -1,
    cameraTarget: [0, 0.02, 0.05],
    cameraViews: [
      { id: 'iso', label: '3/4 视角', pos: [0.95, 0.52, 0.92] },
      { id: 'top', label: '俯视', pos: [0.01, 1.55, 0.04] },
      { id: 'side', label: '侧视', pos: [1.35, 0.12, 0.04] },
      { id: 'front', label: '正视', pos: [0, 0.20, 1.32] },
    ],
    explodeOffsets: {
      fuselage: [0, 0, 0],
      canopy: [0, 0.14, 0.06],
      wing: [0, -0.12, 0],
      vstab: [0, 0.14, -0.08],
      propeller: [0, 0, -0.20],
      landing_gear: [0, -0.14, 0],
    },
  },
  {
    id: 'kt-tractor',
    name: 'KT-KFm2 前拉练习机',
    shortName: 'KT 前拉',
    englishName: '1.5m KT KFm2 TRACTOR',
    tagline: '实测 CAD 装配体（fly3）：5° 多段上反 KFm2 阶梯翼 + 2212 前拉电机 + 副翼 + 主起落架。',
    modelUrl: '/models/kt-tractor-aircraft.glb',
    svgUrl: '/media/trainer-livery-2d.svg',
    spanMm: 1497,
    lengthMm: 985,
    airfoil: 'KFm2 阶梯翼',
    wingAreaM2: 0.314,
    meanChordM: 0.21,
    stallDeg: 16.0,
    zeroLiftDeg: -2.2,
    cd0: 0.064,
    oswaldE: 0.72,
    sweepDeg: 0,
    a2dPerRad: 5.2,
    clMaxRef: 1.04,
    stallSoftness: 5.8,
    typicalMassG: 950,
    wingY: 0.05,
    gridY: -0.18,
    minDistance: 0.95,
    maxDistance: 4.8,
    propDir: 1,
    cameraTarget: [0, 0.02, -0.15],
    cameraViews: [
      { id: 'iso', label: '3/4 视角', pos: [1.35, 0.68, 1.15] },
      { id: 'top', label: '俯视', pos: [0.01, 2.15, -0.15] },
      { id: 'side', label: '侧视', pos: [1.85, 0.12, -0.15] },
      { id: 'front', label: '正视', pos: [0, 0.22, 1.75] },
    ],
    explodeOffsets: {
      fuselage: [0, 0, 0],
      wing: [0, 0.24, 0],
      wing_spar: [0, 0.32, 0],
      hstab: [0, 0, -0.20],
      vstab: [0, 0.16, -0.20],
      propeller: [0, 0, 0.20],
      landing_gear: [0, -0.16, 0],
      hardware: [0, 0.08, 0.08],
    },
  },
  {
    id: 'kt-pusher',
    name: 'KT-KFm2 背推滑翔机',
    shortName: 'KT 背推',
    englishName: '1.6m KT KFm2 PUSHER',
    tagline: '实测 CAD 装配体（fly4）：10° 大上反 KFm2 阶梯翼 + 2216 背推电机塔 + 压低尾撑。',
    modelUrl: '/models/kt-pusher-aircraft.glb',
    svgUrl: '/media/glider-livery-2d.svg',
    spanMm: 1588,
    lengthMm: 1145,
    airfoil: 'KFm2 阶梯翼',
    wingAreaM2: 0.365,
    meanChordM: 0.23,
    stallDeg: 16.5,
    zeroLiftDeg: -2.4,
    cd0: 0.06,
    oswaldE: 0.73,
    sweepDeg: 0,
    a2dPerRad: 5.2,
    clMaxRef: 1.06,
    stallSoftness: 5.8,
    typicalMassG: 1180,
    wingY: 0.06,
    gridY: -0.07,
    minDistance: 1.0,
    maxDistance: 5.0,
    propDir: -1,
    cameraTarget: [0, 0.04, -0.12],
    cameraViews: [
      { id: 'iso', label: '3/4 视角', pos: [1.42, 0.72, 1.25] },
      { id: 'top', label: '俯视', pos: [0.01, 2.28, -0.12] },
      { id: 'side', label: '侧视', pos: [1.95, 0.16, -0.12] },
      { id: 'front', label: '正视', pos: [0, 0.26, 1.85] },
    ],
    explodeOffsets: {
      fuselage: [0, 0, 0],
      wing: [0, 0.24, 0],
      wing_spar: [0, 0.33, 0],
      hstab: [0, 0, -0.22],
      vstab: [0, 0.16, -0.22],
      propeller: [0, 0.14, -0.20],
      hardware: [0, 0.10, 0],
    },
  },
];

export function getAircraftSpec(id: AircraftId): AircraftSpec {
  return AIRCRAFT_CATALOG.find(a => a.id === id) ?? AIRCRAFT_CATALOG[0];
}

export function loadAircraftId(): AircraftId {
  try {
    const raw = localStorage.getItem(AIRCRAFT_KEY);
    if (raw && AIRCRAFT_CATALOG.some(a => a.id === raw)) return raw as AircraftId;
  } catch {}
  return 'trainer';
}

export function saveAircraftId(id: AircraftId): void {
  try {
    localStorage.setItem(AIRCRAFT_KEY, id);
  } catch {}
}

export interface PartInspectionMeta {
  label: string;
  role: string;
  tip: string;
  toolHref?: string;
  toolLabel?: string;
}

export const PART_INSPECTION_META: Record<string, PartInspectionMeta> = {
  wing: {
    label: '主翼（Wing）',
    role: '升力与滚转控制核心',
    tip: '翼型弯度与展弦比直接决定升阻比与失速速度，25% 平均气动弦（MAC）附近为气动中心。',
    toolHref: '#tools/airfoil',
    toolLabel: '打开翼型与肋片',
  },
  fuselage: {
    label: '机身（Fuselage）',
    role: '设备舱与主承力结构',
    tip: '承载电池、飞控/接收机与舵机，前后配重布局决定了重心（CG）是否落在安全静稳定裕度内。',
    toolHref: '#tools/weight',
    toolLabel: '打开重量预算',
  },
  canopy: {
    label: '座舱盖（Canopy）',
    role: '气动整流与电池快拆口',
    tip: '保持机身前段流线连续以降低压差阻力，同时便于外场快速更换锂电池与微调前后重心。',
    toolHref: '#tools/cg',
    toolLabel: '打开重心计算',
  },
  hstab: {
    label: '水平尾翼（H-Stab）',
    role: '俯仰静稳定与配平控制',
    tip: '通过升降舵产生俯仰恢复力矩；尾力臂越长，平尾所需面积越小、配平阻力越低。',
    toolHref: '#tools/cg',
    toolLabel: '核对重心与配平',
  },
  vstab: {
    label: '垂直尾翼 / 翼尖小翼（V-Stab）',
    role: '航向稳定与抑制侧滑',
    tip: '提供偏航方向静稳定性；飞翼构型的双翼尖小翼同时还能削弱翼尖涡流、提升有效展弦比。',
    toolHref: '#tools/parameters',
    toolLabel: '打开机翼参数',
  },
  propeller: {
    label: '动力螺旋桨组（Propulsion）',
    role: '拉力 / 推力输出与滑流加速',
    tip: '桨径与螺距需与电机 KV 及电池 S 数匹配；推重比与满油电流建议在试飞前做静态测算。',
    toolHref: '#tools/power',
    toolLabel: '打开动力估算',
  },
  landing_gear: {
    label: '起落架（Landing Gear）',
    role: '起降滑跑与着陆缓冲',
    tip: '前三点布局地面方向稳定好起飞，后三点阻力更小且适合草地滑跑；主轮位置需兼顾防拿大顶。',
    toolHref: '#tools/weight',
    toolLabel: '核算结构重量',
  },
  wing_spar: {
    label: '主翼碳杆大梁（Wing Spar）',
    role: '机翼抗弯主承力梁',
    tip: '通常布置在翼型最大厚度处（约 25%–32% 弦长），承受拉起过载时的主要弯矩。',
    toolHref: '#tools/airfoil',
    toolLabel: '设置主梁参考孔',
  },
  hardware: {
    label: '舵机与舵面传动（Linkage）',
    role: '舵面偏转执行机构',
    tip: '飞前需逐一检查中立点、舵面行程方向与连杆防松，避免高速飞行发生舵面颤振。',
    toolHref: '#tools/checklist',
    toolLabel: '打开飞前检查单',
  },
};
