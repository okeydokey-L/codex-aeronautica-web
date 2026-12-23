/**
 * Real low-Reynolds-number RC aircraft aerospace physics & empirical hardware database.
 * - ISA Standard Atmosphere density & Sutherland kinematic viscosity
 * - Low-Re finite-wing flight performance (stall speed, cruise, Re, level power, L/D)
 * - Brushless motor + propeller thrust / pitch-speed + LiPo/LiHV/Li-Ion sag & Peukert endurance
 * - Horizontal stabilizer tail volume V_H, aerodynamic Neutral Point (NP), Static Margin (SM)
 * - Authentic Re = 100,000 (Ncrit = 9) XFOIL/UIUC airfoil polars
 * - Real measured RC hardware weights & club airframe presets
 */

import type { Point } from './foil-math';

const G0 = 9.80665;
const R_AIR = 287.058; // J/(kg·K)

/** ISA atmosphere density (kg/m³) & Sutherland kinematic viscosity (m²/s) for given altitude (m) & temperature (°C). */
export function computeAtmosphere(tempC = 20, altitudeM = 0) {
  const h = Math.max(-500, Math.min(6000, Number.isFinite(altitudeM) ? altitudeM : 0));
  const tC = Math.max(-30, Math.min(50, Number.isFinite(tempC) ? tempC : 20));
  const T = tC + 273.15;
  // Barometric pressure at altitude h using standard lapse rate 0.0065 K/m
  const p = 101325 * Math.pow(1 - (0.0065 * h) / 288.15, 5.25588);
  const rho = p / (R_AIR * T);
  // Sutherland's formula for dynamic viscosity of air (Pa·s)
  const mu = (1.458e-6 * Math.pow(T, 1.5)) / (T + 110.4);
  const nu = mu / rho;
  return { rho, nu, pressurePa: p, tempK: T };
}

export interface WingAeroProfile {
  id: string;
  label: string;
  clMaxRef: number; // at Re = 150k
  cd0: number; // full-airframe parasitic drag coefficient
  oswaldE: number;
  note: string;
}

export const WING_AERO_PROFILES: WingAeroProfile[] = [
  {
    id: 'trainer-cambered',
    label: '常规弯度翼型（NACA 2412 / Clark Y）',
    clMaxRef: 1.10,
    cd0: 0.048,
    oswaldE: 0.78,
    note: '练习机与常规固定翼基准（含机身与起落架废阻），失速柔和、升阻均衡。',
  },
  {
    id: 'kt-kfm2',
    label: '5mm KT 板阶梯翼（KFm2）',
    clMaxRef: 0.98,
    cd0: 0.064,
    oswaldE: 0.72,
    note: '手切泡沫箱式机身+阶梯翼+钢丝起落架：废阻偏高，但大迎角失速极其平缓。',
  },
  {
    id: 'glider-sd7037',
    label: '低雷诺数滑翔翼（SD7037 / AG24）',
    clMaxRef: 1.18,
    cd0: 0.026,
    oswaldE: 0.84,
    note: '流线机身无起落架滑翔机，低雷诺数层流气泡控制优异，滑翔比高。',
  },
  {
    id: 'aerobatic-sym',
    label: '对称特技翼（NACA 0012）',
    clMaxRef: 0.90,
    cd0: 0.042,
    oswaldE: 0.77,
    note: '正倒飞气动对称，最大升力略低于弯度翼型，适合特技机。',
  },
  {
    id: 'flying-wing',
    label: '无尾后掠飞翼（S 型反弯翼型）',
    clMaxRef: 0.84,
    cd0: 0.030,
    oswaldE: 0.72,
    note: '无尾翼无起落架湿面积小、高速型阻低，反弯翼型最大升力系数约 0.82–0.88。',
  },
  {
    id: 'custom-morph',
    label: '✨ 自定义拖拽翼型（常规翼型加拖拽点 · 实时算升力）',
    clMaxRef: 1.11,
    cd0: 0.046,
    oswaldE: 0.79,
    note: '直接在常规翼型上拖拽控制点改变拱度、内凹或反弯，基于 Glauert 薄翼积分与有限翼展模型实时解算升力。',
  },
];

export interface CustomWingAeroOverride {
  clMaxRef: number;
  cd0: number;
  oswaldE?: number;
}

export interface AirframePreset {
  id: string;
  name: string;
  span: string;
  area: string;
  mass: string;
  root: string;
  tip: string;
  profileId: string;
  desc: string;
}

export const AIRFRAME_PRESETS: AirframePreset[] = [
  {
    id: 'zhanyi-kt-kfm2',
    name: '展翼 KT-KFm2 1497mm 实测练习机',
    span: '1497',
    area: '32.9',
    mass: '780',
    root: '220',
    tip: '220',
    profileId: 'kt-kfm2',
    desc: '社团 5mm KT 板实测机，WCL≈4.1，极慢速好飞。',
  },
  {
    id: 'balsa-1200',
    name: '1.2m 轻木 NACA 2412 练习机',
    span: '1200',
    area: '24',
    mass: '1050',
    root: '240',
    tip: '160',
    profileId: 'trainer-cambered',
    desc: '经典高翼四通道练习机，抗风与稳态兼顾。',
  },
  {
    id: 'glider-1800',
    name: '1.8m SD7037 热气流滑翔机',
    span: '1800',
    area: '27',
    mass: '680',
    root: '180',
    tip: '120',
    profileId: 'glider-sd7037',
    desc: '高展弦比 AR=12，低翼载长留空。',
  },
  {
    id: 'fpv-wing-900',
    name: '900mm 碳纤后掠 FPV 飞翼',
    span: '900',
    area: '19.8',
    mass: '650',
    root: '270',
    tip: '170',
    profileId: 'flying-wing',
    desc: '高速巡航无尾布局，重心需控制在 16%–20% MAC。',
  },
];

export interface FlightPerfResult {
  rho: number;
  nu: number;
  clMaxEff: number;
  stallSpeedMs: number;
  approachSpeedMs: number;
  cruiseSpeedMs: number;
  bestLdSpeedMs: number;
  bestLd: number;
  cruiseRe: number;
  stallRe: number;
  levelDragG: number;
  levelPowerW: number;
  minPowerW: number;
  wclGrade: string;
  wclAdvice: string;
  reWarning: string;
}

export function computeWingFlightPerformance(
  spanM: number,
  areaM2: number,
  massG: number,
  macM: number,
  profileId: string,
  tempC = 20,
  altitudeM = 0,
  customAero?: CustomWingAeroOverride
): FlightPerfResult | null {
  if (![spanM, areaM2, massG, macM].every(v => Number.isFinite(v) && v > 0)) return null;
  const baseProf = WING_AERO_PROFILES.find(p => p.id === profileId) ?? WING_AERO_PROFILES[0];
  const prof = customAero
    ? {
        ...baseProf,
        clMaxRef: customAero.clMaxRef,
        cd0: customAero.cd0,
        oswaldE: customAero.oswaldE ?? baseProf.oswaldE,
      }
    : baseProf;
  const { rho, nu } = computeAtmosphere(tempC, altitudeM);
  const ar = (spanM * spanM) / areaM2;
  const weightN = (massG / 1000) * G0;
  const k = 1 / (Math.PI * prof.oswaldE * ar);

  // Two-pass Reynolds correction on 3D finite-wing CLmax
  let vStall = Math.sqrt((2 * weightN) / (rho * areaM2 * prof.clMaxRef));
  let reStall = (vStall * macM) / nu;
  const reClFactor = Math.max(0.78, Math.min(1.06, Math.pow(Math.max(25000, reStall) / 150000, 0.08)));
  const clMaxEff = prof.clMaxRef * reClFactor;
  vStall = Math.sqrt((2 * weightN) / (rho * areaM2 * clMaxEff));
  reStall = (vStall * macM) / nu;

  // 1.30 * Vs is standard final landing approach speed; ~1.65 * Vs is realistic outdoor gust-safe RC cruise speed
  const vApproach = vStall * 1.30;
  const vCruise = vStall * 1.65;
  const reCruise = (vCruise * macM) / nu;
  const cd0Eff = prof.cd0 * Math.max(0.84, Math.min(1.50, Math.pow(150000 / Math.max(25000, reCruise), 0.18)));

  // Best L/D condition: CL_best = sqrt(CD0 / k)
  const clBestLd = Math.min(clMaxEff * 0.88, Math.sqrt(cd0Eff / k));
  const cdBestLd = cd0Eff + k * clBestLd * clBestLd;
  const bestLd = clBestLd / cdBestLd;
  const bestLdSpeedMs = Math.sqrt((2 * weightN) / (rho * areaM2 * clBestLd));

  // Level cruise drag & battery electrical power (part-throttle ESC * motor * fixed-pitch prop efficiency ≈ 46%)
  const qCruise = 0.5 * rho * vCruise * vCruise;
  const clCruise = weightN / (qCruise * areaM2);
  const cdCruise = cd0Eff + k * clCruise * clCruise;
  const dragCruiseN = qCruise * areaM2 * cdCruise;
  const levelPowerW = (dragCruiseN * vCruise) / 0.46;

  // Minimum loiter power speed: CL_mp = sqrt(3 * CD0 / k)
  const clMinP = Math.min(clMaxEff * 0.90, Math.sqrt((3 * cd0Eff) / k));
  const cdMinP = cd0Eff + k * clMinP * clMinP;
  const vMinP = Math.sqrt((2 * weightN) / (rho * areaM2 * clMinP));
  const dragMinPN = 0.5 * rho * vMinP * vMinP * areaM2 * cdMinP;
  const minPowerW = (dragMinPN * vMinP) / 0.44;

  const wcl = massG / Math.pow(areaM2 * 100, 1.5);
  let wclGrade = '标准练习机';
  let wclAdvice = '起降速度适中，兼具新手容错与一定抗风能力。';
  if (wcl < 4.5) {
    wclGrade = '超轻 / 室内慢飞';
    wclAdvice = '失速极慢、手抛即飞，但室外风速 > 3 m/s 时易被吹偏。';
  } else if (wcl < 7.5) {
    wclGrade = '轻型滑翔 / KT 新手友好';
    wclAdvice = '操控从容、飘降明显，非常契合校园草坪手抛与首飞练习。';
  } else if (wcl < 11.0) {
    wclGrade = '标准常规固定翼';
    wclAdvice = '常见 1.2m 级练习机与通用机区间，抗风较好、轨迹干脆。';
  } else if (wcl < 15.0) {
    wclGrade = '运动 / 特技高速型';
    wclAdvice = '翼载偏高，需保持较高进近速度，防止低速转弯翼尖失速。';
  } else {
    wclGrade = '重型 / 竞速高翼载';
    wclAdvice = '着陆滑跑距离长，务必留足场地与推重比，不建议新手首飞。';
  }

  let reWarning = '';
  if (reCruise < 55000) {
    reWarning = `巡航雷诺数约 ${Math.round(reCruise).toLocaleString('zh-CN')}（偏低），厚翼型易产生层流分离泡，建议选用 AG24 / SD7037 / KFm2 或增大弦长。`;
  } else if (reCruise < 100000) {
    reWarning = `巡航雷诺数约 ${Math.round(reCruise).toLocaleString('zh-CN')}，处于典型航模低雷诺数区，常规薄弯度翼型（厚度 8%–11%）表现最佳。`;
  } else {
    reWarning = `巡航雷诺数约 ${Math.round(reCruise).toLocaleString('zh-CN')}，气动附着充分，NACA 2412 / Clark Y 等经典翼型均可发挥良好升阻比。`;
  }

  return {
    rho,
    nu,
    clMaxEff,
    stallSpeedMs: vStall,
    approachSpeedMs: vApproach,
    cruiseSpeedMs: vCruise,
    bestLdSpeedMs,
    bestLd,
    cruiseRe: reCruise,
    stallRe: reStall,
    levelDragG: (dragCruiseN / G0) * 1000,
    levelPowerW,
    minPowerW,
    wclGrade,
    wclAdvice,
    reWarning,
  };
}

// ==================== 2. Brushless Propulsion & Battery Physics ====================

export type BatteryChemistry = 'lipo' | 'lihv' | 'liion';

export const BATTERY_CHEMISTRIES: Record<
  BatteryChemistry,
  {
    name: string;
    fullV: number;
    nomV: number; // datasheet rated loaded voltage (e.g. 3.70V)
    midOcvV: number; // true 50% SoC open-circuit voltage before I*R drop (e.g. 3.83V)
    endOcvV: number; // ~20% remaining SoC open-circuit voltage for worst-case sag check
    storageV: number;
    loadAlarmV: number;
    restLandV: number;
    peukertExp: number;
    typicalIrPerAhMOhm: number;
  }
> = {
  lipo: {
    name: 'LiPo 常规锂聚 (3.7V / 4.20V)',
    fullV: 4.2,
    nomV: 3.7,
    midOcvV: 3.83,
    endOcvV: 3.73,
    storageV: 3.85,
    loadAlarmV: 3.5,
    restLandV: 3.75,
    peukertExp: 1.045,
    typicalIrPerAhMOhm: 14,
  },
  lihv: {
    name: 'LiHV 高压锂聚 (3.8V / 4.35V)',
    fullV: 4.35,
    nomV: 3.8,
    midOcvV: 3.93,
    endOcvV: 3.80,
    storageV: 3.85,
    loadAlarmV: 3.55,
    restLandV: 3.8,
    peukertExp: 1.045,
    typicalIrPerAhMOhm: 13,
  },
  liion: {
    name: 'Li-Ion 18650/21700 (3.6V / 4.20V)',
    fullV: 4.2,
    nomV: 3.6,
    midOcvV: 3.72,
    endOcvV: 3.52,
    storageV: 3.75,
    loadAlarmV: 3.15,
    restLandV: 3.45,
    peukertExp: 1.07,
    typicalIrPerAhMOhm: 45,
  },
};

export interface MotorPropPreset {
  id: string;
  label: string;
  kv: number;
  propDiaIn: number;
  propPitchIn: number;
  cells: number;
  maxCurrentA: number;
  cruiseCurrentA: number;
  benchThrustG: number;
  efficiency: number;
  motorMassG: number;
  note: string;
}

/** Real bench-calibrated RC fixed-wing motor + propeller combinations (SunnySky / EMAX / XXD / APC). */
export const MOTOR_PROP_PRESETS: MotorPropPreset[] = [
  {
    id: '2212-1000-1045-3s',
    label: '2212 KV1000 + 1045 慢飞桨 (3S · 展翼KT练习机主力)',
    kv: 1000,
    propDiaIn: 10,
    propPitchIn: 4.5,
    cells: 3,
    maxCurrentA: 15.5,
    cruiseCurrentA: 7.2,
    benchThrustG: 830,
    efficiency: 0.74,
    motorMassG: 52,
    note: '低速大拉力的 KT 板与高翼练习机黄金组合，30A 电调游刃有余。',
  },
  {
    id: '2212-1400-8060-3s',
    label: '2212 KV1400 + 8060 桨 (3S · 常规练习/运动机)',
    kv: 1400,
    propDiaIn: 8,
    propPitchIn: 6.0,
    cells: 3,
    maxCurrentA: 21.5,
    cruiseCurrentA: 10.5,
    benchThrustG: 880,
    efficiency: 0.73,
    motorMassG: 52,
    note: '比 1045 螺距速更高，抗风更好，适合 1.1m–1.3m 常规机。',
  },
  {
    id: '2212-2200-6040-3s',
    label: '2212 KV2200 + 6040 桨 (3S · 高速后推飞翼)',
    kv: 2200,
    propDiaIn: 6,
    propPitchIn: 4.0,
    cells: 3,
    maxCurrentA: 24.0,
    cruiseCurrentA: 11.5,
    benchThrustG: 790,
    efficiency: 0.71,
    motorMassG: 52,
    note: '小直径高转速，螺距速接近 29 m/s，适合 800–1000mm 后推飞翼。',
  },
  {
    id: '2216-1250-9060-3s',
    label: '2216 KV1250 + 9060 桨 (3S · 1.4m 载重/滑翔)',
    kv: 1250,
    propDiaIn: 9,
    propPitchIn: 6.0,
    cells: 3,
    maxCurrentA: 27.0,
    cruiseCurrentA: 12.0,
    benchThrustG: 1260,
    efficiency: 0.76,
    motorMassG: 75,
    note: '比 2212 更强散热与扭矩，适合 1.2–1.6kg 机型，配 40A 电调。',
  },
  {
    id: '2814-1000-1155-4s',
    label: '2814 KV1000 + 1155 桨 (4S · 1.6m+ 大型固定翼)',
    kv: 1000,
    propDiaIn: 11,
    propPitchIn: 5.5,
    cells: 4,
    maxCurrentA: 39.0,
    cruiseCurrentA: 16.5,
    benchThrustG: 2150,
    efficiency: 0.78,
    motorMassG: 108,
    note: '4S 大推力平台，适合 1.8–2.5kg 航拍/竞赛载重机，配 50A–60A 电调。',
  },
];

export interface PropulsionInputs {
  chemistry: BatteryChemistry;
  cells: number;
  capacityMah: number;
  cRating: number;
  usablePct: number;
  cellIrMOhm: number; // single cell internal resistance in mΩ
  tempC: number;
  cruiseCurrentA: number;
  maxCurrentA: number;
  auwG: number;
  kv: number;
  propDiaIn: number;
  propPitchIn: number;
  benchThrustG: number | null; // if preset matches, anchors empirical thrust accurately
}

export interface PropulsionResult {
  fullVoltage: number;
  nomVoltage: number;
  storageVoltage: number;
  loadAlarmVoltage: number;
  restLandVoltage: number;
  packIrMOhm: number;
  cruiseLoadV: number;
  maxLoadV: number;
  cruisePowerW: number;
  maxPowerW: number;
  powerToWeightMax: number; // W/kg
  powerToWeightCruise: number; // W/kg
  estStaticThrustG: number;
  thrustToWeight: number;
  estPitchSpeedMs: number;
  loadedRpm: number;
  cruiseC: number;
  maxC: number;
  maxContCurrentA: number;
  tempFactor: number;
  peukertFactor: number;
  cruiseMinutes: number;
  mixedMinutes: number;
  fullThrottleMinutes: number;
  recommendedEscA: number;
  recommendedWireAwg: string;
  recommendedConnector: string;
  twVerdict: string;
  warnings: string[];
}

export function computePropulsion(inp: PropulsionInputs): PropulsionResult | null {
  if (
    ![
      inp.cells,
      inp.capacityMah,
      inp.cRating,
      inp.usablePct,
      inp.cruiseCurrentA,
      inp.maxCurrentA,
      inp.auwG,
      inp.kv,
      inp.propDiaIn,
      inp.propPitchIn,
    ].every(v => Number.isFinite(v) && v > 0)
  ) {
    return null;
  }
  if (inp.usablePct > 100 || inp.cellIrMOhm < 0) return null;

  const chem = BATTERY_CHEMISTRIES[inp.chemistry];
  const capAh = inp.capacityMah / 1000;
  const fullVoltage = chem.fullV * inp.cells;
  const nomVoltage = chem.nomV * inp.cells;
  const storageVoltage = chem.storageV * inp.cells;
  const loadAlarmVoltage = chem.loadAlarmV * inp.cells;
  const restLandVoltage = chem.restLandV * inp.cells;

  const packIrMOhm = inp.cellIrMOhm * inp.cells;
  const packIrOhm = packIrMOhm / 1000;
  const midOcvPackV = chem.midOcvV * inp.cells;
  const endOcvPackV = chem.endOcvV * inp.cells;

  // Subtract internal resistance ohmic drop from true 50%-SoC OCV (avoiding double-counting sag on 3.7V loaded rating)
  const cruiseLoadV = Math.max(loadAlarmVoltage * 0.85, midOcvPackV - inp.cruiseCurrentA * packIrOhm);
  const maxLoadV = Math.max(loadAlarmVoltage * 0.8, midOcvPackV - inp.maxCurrentA * packIrOhm);
  const endFlightMaxLoadV = Math.max(loadAlarmVoltage * 0.75, endOcvPackV - inp.maxCurrentA * packIrOhm);

  const cruisePowerW = cruiseLoadV * inp.cruiseCurrentA;
  const maxPowerW = maxLoadV * inp.maxCurrentA;
  const auwKg = inp.auwG / 1000;
  const powerToWeightMax = maxPowerW / auwKg;
  const powerToWeightCruise = cruisePowerW / auwKg;

  // Loaded static RPM (~79% of Kv * V_load on matched fixed-wing props) & geometric pitch speed
  const loadedRpm = inp.kv * maxLoadV * 0.79;
  const estPitchSpeedMs = (loadedRpm * inp.propPitchIn * 0.0254) / 60;

  // Empirical static thrust: use bench anchor when preset untouched, else Actuator Disk with high-P/D blade-stall FM correction
  const diskAreaM2 = Math.PI * Math.pow((inp.propDiaIn * 0.0254) / 2, 2);
  const pdRatio = inp.propPitchIn / Math.max(2, inp.propDiaIn);
  const propFm = 0.56 * Math.max(0.72, Math.min(1.03, 1.12 - 0.26 * pdRatio));
  const shaftPowerW = maxPowerW * 0.76;
  const momentumThrustG = (Math.cbrt(2 * 1.225 * diskAreaM2 * Math.pow(propFm * shaftPowerW, 2)) / G0) * 1000;
  const estStaticThrustG = inp.benchThrustG ? inp.benchThrustG : Math.round(momentumThrustG);
  const thrustToWeight = estStaticThrustG / inp.auwG;

  // Effective capacity adjustments: temperature & Peukert high-rate loss
  const tC = Math.max(-15, Math.min(45, Number.isFinite(inp.tempC) ? inp.tempC : 20));
  const tempFactor = tC >= 20 ? 1.0 : Math.max(0.68, 1 - (20 - tC) * 0.011);

  const cruiseC = inp.cruiseCurrentA / capAh;
  const maxC = inp.maxCurrentA / capAh;
  const maxContCurrentA = capAh * inp.cRating;

  // Peukert factor relative to 1C reference discharge
  const peukertFactor = Math.max(0.75, Math.min(1.0, Math.pow(Math.max(1, cruiseC), 1 - chem.peukertExp)));
  const effCapAh = capAh * (inp.usablePct / 100) * tempFactor * peukertFactor;

  const cruiseMinutes = (effCapAh / inp.cruiseCurrentA) * 60;
  const mixedCurrent = inp.cruiseCurrentA * 0.78 + inp.maxCurrentA * 0.22;
  const mixedMinutes = (effCapAh / mixedCurrent) * 60;
  const fullPeukert = Math.max(0.7, Math.min(1.0, Math.pow(Math.max(1, maxC), 1 - chem.peukertExp)));
  const fullThrottleMinutes = ((capAh * (inp.usablePct / 100) * tempFactor * fullPeukert) / inp.maxCurrentA) * 60;

  // ESC rating with 25% thermal margin
  const escTiers = [15, 20, 30, 40, 50, 60, 80, 100, 120];
  const minEsc = inp.maxCurrentA * 1.25;
  const recommendedEscA = escTiers.find(a => a >= minEsc) ?? Math.ceil(minEsc / 10) * 10;

  const recommendedWireAwg =
    inp.maxCurrentA <= 18 ? '18 AWG' : inp.maxCurrentA <= 35 ? '16 AWG' : inp.maxCurrentA <= 60 ? '14 AWG' : '12 AWG';
  const recommendedConnector = inp.maxCurrentA <= 22 ? 'XT30' : inp.maxCurrentA <= 55 ? 'XT60' : 'XT90';

  let twVerdict = '练习机 / 稳健巡航区间';
  if (thrustToWeight < 0.55) {
    twVerdict = '推重比偏低（< 0.55）：手抛起飞爬升吃力，建议换更大桨/4S 或减重';
  } else if (thrustToWeight < 0.75) {
    twVerdict = '温和滑翔 / 轻型练习（0.55–0.75）：平飞省电，需顺风/小仰角平稳手抛';
  } else if (thrustToWeight < 1.05) {
    twVerdict = '充沛练习 / 通用巡航（0.75–1.05）：手抛轻松、抗风爬升裕度足';
  } else if (thrustToWeight < 1.35) {
    twVerdict = '运动特技级（1.05–1.35）：可大仰角甚至垂直爬升，动作利落';
  } else {
    twVerdict = '3D 暴力特技级（> 1.35）：具备悬停与瞬间改出能力，注意机翼结构强度';
  }

  const warnings: string[] = [];
  if (inp.maxCurrentA > maxContCurrentA) {
    warnings.push(`满油门电流 ${inp.maxCurrentA.toFixed(1)}A 超过电池标称持续上限 ${maxContCurrentA.toFixed(1)}A，存在鼓包与过放风险！`);
  }
  if (endFlightMaxLoadV < loadAlarmVoltage + 0.05 * inp.cells) {
    warnings.push(`电量末段满油门电压将跌至 ${endFlightMaxLoadV.toFixed(2)}V（单节 ${(endFlightMaxLoadV / inp.cells).toFixed(2)}V），内阻压降偏大，建议换更高 C 数或大容量电池。`);
  }
  if (tC <= 8) {
    warnings.push(`当前低温 ${tC}°C 下锂电有效容量约打 ${(tempFactor * 100).toFixed(0)} 折，起飞前请对电池保温并提前降落。`);
  }
  if (inp.usablePct > 85) {
    warnings.push(`可用比例设为 ${inp.usablePct}% 偏高，常规 LiPo 建议留出 ≥ 20% 余量以保护循环寿命。`);
  }

  return {
    fullVoltage,
    nomVoltage,
    storageVoltage,
    loadAlarmVoltage,
    restLandVoltage,
    packIrMOhm,
    cruiseLoadV,
    maxLoadV,
    cruisePowerW,
    maxPowerW,
    powerToWeightMax,
    powerToWeightCruise,
    estStaticThrustG,
    thrustToWeight,
    estPitchSpeedMs,
    loadedRpm,
    cruiseC,
    maxC,
    maxContCurrentA,
    tempFactor,
    peukertFactor,
    cruiseMinutes,
    mixedMinutes,
    fullThrottleMinutes,
    recommendedEscA,
    recommendedWireAwg,
    recommendedConnector,
    twVerdict,
    warnings,
  };
}

// ==================== 3. Horizontal Tail Volume, Neutral Point & Static Margin ====================

export interface StaticStabilityResult {
  tailVolumeVH: number;
  npPercentMac: number;
  staticMarginPct: number;
  verdict: string;
  vhVerdict: string;
}

export function computeStaticStability(
  layout: 'conventional' | 'flying-wing',
  cgPctMac: number,
  wingAreaDm2: number,
  macMm: number,
  wingAr: number,
  tailAreaDm2: number,
  tailArmMm: number
): StaticStabilityResult | null {
  if (!Number.isFinite(cgPctMac)) return null;

  if (layout === 'flying-wing') {
    // Tailless swept wing aerodynamic center sits near 25% MAC; typical safe static margin 5%–10% => CG 15%–20% MAC
    const npPct = 25.0;
    const sm = npPct - cgPctMac;
    let verdict = '飞翼静稳适中（推荐 5%–10% SM，对应 15%–20% MAC）';
    if (sm < 4) verdict = '警戒：无尾飞翼重心过靠后（SM < 4%），极易抬头失控发散！';
    else if (sm > 12) verdict = '重心偏靠前（SM > 12%），配平需较大副翼上翘，阻力增加。';
    return {
      tailVolumeVH: 0,
      npPercentMac: npPct,
      staticMarginPct: sm,
      verdict,
      vhVerdict: '无尾布局依靠后掠翼梢与 S 型反弯翼型提供俯仰自稳。',
    };
  }

  if (![wingAreaDm2, macMm, wingAr, tailAreaDm2, tailArmMm].every(v => Number.isFinite(v) && v > 0)) {
    return null;
  }

  const vh = (tailAreaDm2 * tailArmMm) / (wingAreaDm2 * macMm);
  // Helmbold 3D finite-wing lift-curve slopes (rad^-1) for main wing and horizontal stabilizer (typical AR_t ≈ 3.8, elevator gap factor 0.92)
  const helmboldSlope = (arVal: number) => {
    const a2d = 5.95;
    const t = a2d / (Math.PI * 0.8 * arVal);
    return a2d / (Math.sqrt(1 + t * t) + t);
  };
  const aw = helmboldSlope(Math.max(2.5, wingAr));
  const at = helmboldSlope(3.8) * 0.92;
  // True tail downwash derivative dε/dα = (dε/dCL) * C_Lα,w ≈ 1.62 * a_w / (π * AR_w) (Nelson Eq. 2.23 / Raymer Eq. 16.12)
  const downwash = Math.max(0.16, Math.min(0.52, (1.62 * aw) / (Math.PI * Math.max(2.5, wingAr))));
  const etaTail = 0.90; // tail dynamic pressure ratio
  const xAcWingBody = 0.235; // 25% MAC wing AC shifted ~1.5% forward by destabilizing forward fuselage Munk moment

  const npFraction = xAcWingBody + etaTail * (at / aw) * (1 - downwash) * vh;
  const npPct = Math.min(62, Math.max(26, npFraction * 100));
  const sm = npPct - cgPctMac;

  let verdict = '静稳定裕度健康（8%–15% SM），操控顺手且具备自然恢复力。';
  if (sm <= 0) {
    verdict = '严重危险：重心已越过气动中性点（SM ≤ 0%），静不稳定将直接失控！';
  } else if (sm < 5) {
    verdict = '重心偏后（SM < 5%）：俯仰极其灵敏甚至发飘，仅建议资深飞手微调。';
  } else if (sm < 8) {
    verdict = '偏灵敏区间（5%–8% SM）：适合特技机或滑翔机微调，新手建议略前移。';
  } else if (sm > 18) {
    verdict = '重心明显偏前（SM > 18%）：起飞拉杆偏沉、降落不易拉平，建议后移电池。';
  }

  let vhVerdict = '平尾容积系数合理（常规固定翼典型范围 0.35–0.65）。';
  if (vh < 0.32) vhVerdict = '平尾容积偏小（V_H < 0.32）：俯仰阻尼偏弱，建议增大平尾面积或拉长尾力臂。';
  else if (vh > 0.72) vhVerdict = '平尾容积偏大（V_H > 0.72）：安定性极强但尾部偏重且附加阻力略高。';

  return {
    tailVolumeVH: vh,
    npPercentMac: npPct,
    staticMarginPct: sm,
    verdict,
    vhVerdict,
  };
}

// ==================== 4. Airfoil Geometry Metrics Analyzer ====================

export interface AirfoilGeomStats {
  maxThickPct: number;
  maxThickPosPct: number;
  maxCamberPct: number;
  maxCamberPosPct: number;
  estZeroLiftDeg: number;
}

/** Measure true max thickness, camber, positions, and thin-airfoil zero-lift AoA from normalized Selig coordinate array. */
export function analyzeAirfoilGeometry(points: Point[]): AirfoilGeomStats | null {
  if (!points || points.length < 10) return null;
  // Find leading edge (minimum x)
  let leIdx = 0;
  for (let i = 1; i < points.length; i++) {
    if (points[i][0] < points[leIdx][0]) leIdx = i;
  }
  const upperRaw = points.slice(0, leIdx + 1).reverse(); // LE -> TE
  const lowerRaw = points.slice(leIdx); // LE -> TE
  if (upperRaw.length < 4 || lowerRaw.length < 4) return null;

  const interpY = (curve: Point[], x: number): number => {
    for (let i = 1; i < curve.length; i++) {
      const [x0, y0] = curve[i - 1];
      const [x1, y1] = curve[i];
      if ((x0 <= x && x <= x1) || (x1 <= x && x <= x0)) {
        const dx = x1 - x0;
        if (Math.abs(dx) < 1e-9) return 0.5 * (y0 + y1);
        return y0 + ((y1 - y0) * (x - x0)) / dx;
      }
    }
    return 0;
  };

  let maxT = 0;
  let maxTPos = 0.3;
  let maxC = 0;
  let maxCPos = 0.4;
  // Thin airfoil theory zero-lift integral: alpha_L0 = -(1/pi) * integral_0^pi (dz/dx)*(cos(theta) - 1) dtheta
  const N = 80;
  let integral = 0;
  const dxStep = 1 / N;
  const camberY: number[] = [];
  for (let i = 0; i <= N; i++) {
    const x = i * dxStep;
    const yu = interpY(upperRaw, x);
    const yl = interpY(lowerRaw, x);
    const t = yu - yl;
    const c = 0.5 * (yu + yl);
    camberY.push(c);
    if (t > maxT) {
      maxT = t;
      maxTPos = x;
    }
    if (Math.abs(c) > Math.abs(maxC)) {
      maxC = c;
      maxCPos = x;
    }
  }
  for (let i = 1; i < N; i++) {
    const theta = (i / N) * Math.PI;
    const x = 0.5 * (1 - Math.cos(theta));
    const idxF = Math.min(N - 1, Math.max(1, Math.round(x * N)));
    const dzdx = (camberY[idxF + 1] - camberY[idxF - 1]) / (2 * dxStep);
    integral += dzdx * (Math.cos(theta) - 1) * (Math.PI / N);
  }
  const alpha0Deg = (-integral / Math.PI) * (180 / Math.PI);

  return {
    maxThickPct: maxT * 100,
    maxThickPosPct: maxTPos * 100,
    maxCamberPct: maxC * 100,
    maxCamberPosPct: maxCPos * 100,
    estZeroLiftDeg: Math.max(-9, Math.min(4, alpha0Deg)),
  };
}

// ==================== 5. Authentic XFOIL / UIUC Re=100,000 Polar Presets ====================

export interface PolarPreset {
  id: string;
  label: string;
  source: string;
  csv: string;
}

export const REAL_POLAR_PRESETS: PolarPreset[] = [
  {
    id: 'naca2412-100k',
    label: 'NACA 2412（Re = 100,000 · 练习机经典）',
    source: 'XFOIL v6.99 / UIUC Re=100k, Ncrit=9',
    csv: [
      'alpha,CL,CD,CM',
      '-4,-0.205,0.0221,-0.048',
      '-2,0.011,0.0168,-0.051',
      '0,0.228,0.0149,-0.053',
      '2,0.445,0.0146,-0.054',
      '4,0.658,0.0162,-0.054',
      '6,0.856,0.0195,-0.052',
      '8,1.032,0.0248,-0.048',
      '10,1.168,0.0332,-0.043',
      '11,1.214,0.0396,-0.041',
      '12,1.235,0.0485,-0.040',
      '13,1.196,0.0642,-0.046',
      '14,1.085,0.0910,-0.058',
      '16,0.945,0.1480,-0.074',
    ].join('\n'),
  },
  {
    id: 'clarky-100k',
    label: 'Clark Y（Re = 100,000 · 平底易制作）',
    source: 'UIUC Low-Speed Airfoil Tests / XFOIL Re=100k',
    csv: [
      'alpha,CL,CD,CM',
      '-4,-0.042,0.0205,-0.072',
      '-2,0.176,0.0159,-0.075',
      '0,0.388,0.0144,-0.076',
      '2,0.594,0.0148,-0.076',
      '4,0.792,0.0167,-0.074',
      '6,0.976,0.0202,-0.070',
      '8,1.132,0.0258,-0.065',
      '10,1.246,0.0345,-0.060',
      '11,1.278,0.0418,-0.058',
      '12,1.264,0.0540,-0.061',
      '14,1.125,0.0945,-0.073',
      '16,0.980,0.1510,-0.085',
    ].join('\n'),
  },
  {
    id: 'sd7037-100k',
    label: 'SD7037（Re = 100,000 · 低雷诺数滑翔王者）',
    source: 'Selig & Donovan UIUC Vol.1 Re=100k',
    csv: [
      'alpha,CL,CD,CM',
      '-4,-0.160,0.0242,-0.058',
      '-2,0.062,0.0156,-0.061',
      '0,0.285,0.0128,-0.062',
      '2,0.512,0.0122,-0.062',
      '4,0.734,0.0131,-0.060',
      '6,0.942,0.0154,-0.057',
      '8,1.124,0.0198,-0.053',
      '10,1.268,0.0286,-0.049',
      '11,1.306,0.0368,-0.048',
      '12,1.275,0.0512,-0.053',
      '14,1.110,0.0920,-0.068',
    ].join('\n'),
  },
  {
    id: 'naca0012-100k',
    label: 'NACA 0012（Re = 100,000 · 对称特技翼）',
    source: 'UIUC / XFOIL Re=100k, Ncrit=9',
    csv: [
      'alpha,CL,CD,CM',
      '-8,-0.812,0.0268,0.004',
      '-4,-0.432,0.0168,0.002',
      '-2,-0.218,0.0145,0.001',
      '0,0.000,0.0136,0.000',
      '2,0.218,0.0145,-0.001',
      '4,0.432,0.0168,-0.002',
      '6,0.635,0.0205,-0.003',
      '8,0.812,0.0268,-0.004',
      '10,0.945,0.0375,-0.006',
      '11,0.968,0.0482,-0.009',
      '12,0.912,0.0715,-0.018',
      '14,0.815,0.1240,-0.034',
    ].join('\n'),
  },
];

// ==================== 6. Real Measured RC Part Weight Catalog ====================

export interface RcPartTemplate {
  name: string;
  mass: string;
  count: string;
  group: 'airframe' | 'power' | 'battery' | 'avionics';
}

export const RC_STANDARD_PARTS: RcPartTemplate[] = [
  { name: '2212 无刷电机（含十字架）', mass: '52', count: '1', group: 'power' },
  { name: '30A 无刷电调（含 XT60）', mass: '28', count: '1', group: 'power' },
  { name: '1045 桨叶 + 铝桨夹', mass: '15', count: '1', group: 'power' },
  { name: '3S 2200mAh 25C LiPo 电池', mass: '182', count: '1', group: 'battery' },
  { name: '3S 1500mAh 30C LiPo 电池', mass: '128', count: '1', group: 'battery' },
  { name: '9g 金属齿舵机（MG90S）', mass: '13', count: '4', group: 'avionics' },
  { name: 'ELRS 2.4G PWM 接收机', mass: '6', count: '1', group: 'avionics' },
  { name: 'Ø6×1000mm 碳纤维主梁管', mass: '24', count: '1', group: 'airframe' },
  { name: '5mm KT 板 90×120cm（整张参考）', mass: '145', count: '1', group: 'airframe' },
  { name: 'PETG 3D 打印电机座 + 舵角五金', mass: '24', count: '1', group: 'airframe' },
];

export const ZHANYI_KT_PARTS = [
  { id: 'kt-wing', name: '5mm KT 板 KFm2 主翼（1497mm）', mass: '215', count: '1' },
  { id: 'kt-fuse', name: '5mm KT 板箱式机身 + 平垂尾', mass: '158', count: '1' },
  { id: 'kt-spar', name: 'Ø6 碳管主梁 + 碳片加强 + 热熔胶', mass: '52', count: '1' },
  { id: 'kt-mount', name: 'PETG 3D 打印电机座与起落架钢丝', mass: '48', count: '1' },
  { id: 'kt-motor', name: '2212 KV1000 电机 + 1045 桨 + 30A 电调', mass: '95', count: '1' },
  { id: 'kt-servo', name: '9g 舵机 + 钢丝推杆 + 接收机', mass: '64', count: '1' },
  { id: 'kt-bat', name: '3S 1800mAh 25C LiPo 电池', mass: '148', count: '1' },
];

// ==================== 7. Coupled Flight Envelope & Thrust-vs-Drag Intersection ====================

export interface EnvelopePoint {
  vMs: number;
  dragG: number;
  inducedG: number;
  parasiticG: number;
  elecPowerW: number;
  cl: number;
}

export function computeFlightEnvelope(
  spanM: number,
  areaM2: number,
  massG: number,
  macM: number,
  profileId: string,
  tempC = 20,
  altitudeM = 0,
  customAero?: CustomWingAeroOverride
): EnvelopePoint[] {
  const perf = computeWingFlightPerformance(spanM, areaM2, massG, macM, profileId, tempC, altitudeM, customAero);
  if (!perf) return [];
  const baseProf = WING_AERO_PROFILES.find(p => p.id === profileId) ?? WING_AERO_PROFILES[0];
  const prof = customAero
    ? {
        ...baseProf,
        clMaxRef: customAero.clMaxRef,
        cd0: customAero.cd0,
        oswaldE: customAero.oswaldE ?? baseProf.oswaldE,
      }
    : baseProf;
  const ar = (spanM * spanM) / areaM2;
  const k = 1 / (Math.PI * prof.oswaldE * ar);
  const weightN = (massG / 1000) * G0;

  const vMin = Math.max(3, perf.stallSpeedMs * 0.96);
  const vMax = Math.max(vMin + 10, perf.stallSpeedMs * 2.6);
  const steps = 28;
  const pts: EnvelopePoint[] = [];

  for (let i = 0; i <= steps; i++) {
    const v = vMin + ((vMax - vMin) * i) / steps;
    const re = Math.max(25000, (v * macM) / perf.nu);
    const cd0Eff = prof.cd0 * Math.max(0.84, Math.min(1.55, Math.pow(150000 / re, 0.2)));
    const q = 0.5 * perf.rho * v * v;
    const cl = Math.min(perf.clMaxEff * 1.05, weightN / (q * areaM2));
    const cdInd = k * cl * cl;
    const dIndN = q * areaM2 * cdInd;
    const dParN = q * areaM2 * cd0Eff;
    const dTotN = dIndN + dParN;
    pts.push({
      vMs: v,
      dragG: (dTotN / G0) * 1000,
      inducedG: (dIndN / G0) * 1000,
      parasiticG: (dParN / G0) * 1000,
      elecPowerW: (dTotN * v) / 0.46,
      cl,
    });
  }
  return pts;
}

export interface ThrustDragCurve {
  points: { vMs: number; thrustG: number; dragG: number; climbMs: number }[];
  vMaxMs: number | null;
  maxClimbMs: number;
  maxClimbAngleDeg: number;
  bestClimbVMs: number;
  levelThrottlePct: number | null;
}

/**
 * Coupled Propulsion + Airframe solver (UIUC Brandt & Selig 2011 fixed-pitch propeller + brushless motor unloading):
 * - Cambered propeller blades reach zero thrust at aerodynamic pitch speed V_T0 ≈ 1.38 * V_pitch,static
 *   (~1.22x zero-lift blade camber pitch * ~1.13x brushless motor RPM unloading at high advance ratio J).
 * - Under ESC PWM duty d = throttleFrac, loaded static RPM scales as d^0.85 -> T_static(d) = T_max * d^1.70,
 *   and unloaded zero-thrust speed scales as V_T0(d) = V_T0,max * d^0.88.
 */
export function computeThrustDragMatch(
  staticThrustG: number,
  pitchSpeedMs: number,
  auwG: number,
  wingAreaDm2 = 28,
  wingAr = 6.8,
  cd0 = 0.048,
  throttleFrac = 1.0
): ThrustDragCurve {
  const areaM2 = Math.max(0.05, wingAreaDm2 / 100);
  const weightN = (Math.max(80, auwG) / 1000) * G0;
  const k = 1 / (Math.PI * 0.76 * Math.max(3, wingAr));
  const vStall = Math.sqrt((2 * weightN) / (1.204 * areaM2 * 1.04));

  // True zero-thrust airspeed accounting for blade zero-lift camber & motor RPM unloading
  const vZeroThrustMax = Math.max(vStall * 1.4, pitchSpeedMs * 1.38);
  const vEnd = Math.max(vStall * 2.4, vZeroThrustMax * 1.02);

  const d = Math.max(0.05, Math.min(1.0, throttleFrac));
  const evalPropThrustG = (vMs: number, duty: number) => {
    const t0 = staticThrustG * Math.pow(duty, 1.56);
    const vT0 = vZeroThrustMax * Math.pow(duty, 0.78);
    const r = vMs / Math.max(1, vT0);
    if (r >= 1) return 0;
    return t0 * Math.max(0, 1 - 0.22 * r - 0.78 * Math.pow(r, 1.85));
  };

  const steps = 40;
  const points: { vMs: number; thrustG: number; dragG: number; climbMs: number }[] = [];
  let vMaxMs: number | null = null;
  let maxClimbMs = -99;
  let maxClimbAngleDeg = 0;
  let bestClimbVMs = vStall * 1.3;

  for (let i = 0; i <= steps; i++) {
    const v = vStall + ((vEnd - vStall) * i) / steps;
    const q = 0.5 * 1.204 * v * v;
    const cl = weightN / (q * areaM2);
    const dragN = q * areaM2 * (cd0 + k * cl * cl);
    const dragG = (dragN / G0) * 1000;

    const thrustG = evalPropThrustG(v, d);
    const excessG = thrustG - dragG;
    const climbMs = (excessG / Math.max(80, auwG)) * v;

    if (climbMs > maxClimbMs) {
      maxClimbMs = climbMs;
      bestClimbVMs = v;
      const sinGamma = Math.max(-1, Math.min(1, excessG / Math.max(80, auwG)));
      maxClimbAngleDeg = (Math.asin(sinGamma) * 180) / Math.PI;
    }

    if (points.length > 0) {
      const prev = points[points.length - 1];
      const prevDiff = prev.thrustG - prev.dragG;
      const curDiff = thrustG - dragG;
      if (prevDiff >= 0 && curDiff <= 0 && prevDiff !== curDiff) {
        const f = prevDiff / (prevDiff - curDiff);
        vMaxMs = prev.vMs + (v - prev.vMs) * f;
      }
    }

    points.push({ vMs: v, thrustG, dragG, climbMs });
  }

  // Estimate ESC throttle % needed for steady outdoor cruise at 1.65 * V_stall
  const vCr = vStall * 1.65;
  const qCr = 0.5 * 1.204 * vCr * vCr;
  const clCr = weightN / (qCr * areaM2);
  const dragCrG = ((qCr * areaM2 * (cd0 + k * clCr * clCr)) / G0) * 1000;
  let levelThrottlePct: number | null = null;
  for (let p = 15; p <= 100; p += 1) {
    if (evalPropThrustG(vCr, p / 100) >= dragCrG) {
      levelThrottlePct = p;
      break;
    }
  }

  return {
    points,
    vMaxMs,
    maxClimbMs: Math.max(0, maxClimbMs),
    maxClimbAngleDeg: Math.max(0, maxClimbAngleDeg),
    bestClimbVMs,
    levelThrottlePct,
  };
}

// ==================== 8. Interactive Hicks-Henne Airfoil Morphing & Glauert Lift Solver ====================

export type MorphBaseId = 'naca2412' | 'clarky' | 'sd7037' | 'naca0012';

export interface AirfoilMorphParams {
  baseId: MorphBaseId;
  upperX: number; // 0.12 .. 0.68
  upperDy: number; // -0.07 .. +0.11
  lowerX: number; // 0.12 .. 0.68
  lowerDy: number; // -0.09 .. +0.08
  aftX: number; // 0.58 .. 0.90
  aftDy: number; // -0.06 .. +0.06
}

export const MORPH_BASELINES: { id: MorphBaseId; label: string; shortName: string }[] = [
  { id: 'naca2412', label: 'NACA 2412（经典常规弯度练习翼）', shortName: 'NACA 2412' },
  { id: 'clarky', label: 'Clark Y（平底易制作经典翼）', shortName: 'Clark Y' },
  { id: 'sd7037', label: 'SD7037（低雷诺数高滑翔比薄翼）', shortName: 'SD7037' },
  { id: 'naca0012', label: 'NACA 0012（对称特技基准翼）', shortName: 'NACA 0012' },
];

export const DEFAULT_MORPH_PARAMS: AirfoilMorphParams = {
  baseId: 'naca2412',
  upperX: 0.30,
  upperDy: 0,
  lowerX: 0.34,
  lowerDy: 0,
  aftX: 0.78,
  aftDy: 0,
};

export const MORPH_STYLE_PRESETS: { id: string; label: string; patch: Partial<AirfoilMorphParams> }[] = [
  {
    id: 'reset',
    label: '重置基准原翼型',
    patch: { upperX: 0.30, upperDy: 0, lowerX: 0.34, lowerDy: 0, aftX: 0.78, aftDy: 0 },
  },
  {
    id: 'high-lift',
    label: '高升力慢飞内凹翼',
    patch: { upperX: 0.28, upperDy: 0.032, lowerX: 0.36, lowerDy: 0.056, aftX: 0.76, aftDy: 0.012 },
  },
  {
    id: 'stol-flap',
    label: '大拱度后缘增升翼',
    patch: { upperX: 0.28, upperDy: 0.026, lowerX: 0.34, lowerDy: 0.014, aftX: 0.80, aftDy: 0.020 },
  },
  {
    id: 'reflex-wing',
    label: 'S 反弯无尾飞翼',
    patch: { upperX: 0.24, upperDy: 0.012, lowerX: 0.30, lowerDy: 0.008, aftX: 0.80, aftDy: -0.028 },
  },
];

/**
 * Hicks-Henne smooth bump basis function (R. M. Hicks & P. A. Henne, AIAA Journal of Aircraft, 1978):
 * Equals 0 at x=0 (LE) and x=1 (TE), and equals 1.000 at x = xp with C-infinity smoothness.
 */
export function hicksHenneBump(x: number, xp: number, widthExp = 2.1): number {
  if (x <= 1e-6 || x >= 1 - 1e-6) return 0;
  const cxp = Math.max(0.08, Math.min(0.92, xp));
  const m = Math.log(0.5) / Math.log(cxp);
  const s = Math.sin(Math.PI * Math.pow(x, m));
  return Math.pow(Math.max(0, s), widthExp);
}

// Authentic UIUC Airfoil Coordinates Database contours (Prof. M. S. Selig, Univ. of Illinois)
const UIUC_CLARKY_UPPER: Point[] = [
  [0.0, 0.0], [0.002, 0.00580], [0.008, 0.01374], [0.02, 0.02537], [0.04, 0.03913],
  [0.08, 0.05643], [0.12, 0.06862], [0.16, 0.07757], [0.20, 0.08392], [0.26, 0.08908],
  [0.32, 0.09119], [0.36, 0.09163], [0.42, 0.09057], [0.50, 0.08588], [0.60, 0.07576],
  [0.70, 0.06143], [0.80, 0.04388], [0.90, 0.02350], [0.96, 0.01002], [1.0, 0.0],
];
const UIUC_CLARKY_LOWER: Point[] = [
  [0.0, 0.0], [0.002, -0.00781], [0.008, -0.01429], [0.02, -0.02027], [0.04, -0.02452],
  [0.08, -0.02846], [0.12, -0.02996], [0.16, -0.03025], [0.20, -0.02967], [0.26, -0.02782],
  [0.32, -0.02556], [0.40, -0.02263], [0.50, -0.01896], [0.60, -0.01529], [0.70, -0.01162],
  [0.80, -0.00794], [0.90, -0.00427], [0.96, -0.00207], [1.0, 0.0],
];

const UIUC_SD7037_UPPER: Point[] = [
  [0.0, 0.0], [0.00418, 0.00936], [0.01232, 0.01770], [0.02462, 0.02632], [0.04102, 0.03486],
  [0.06146, 0.04300], [0.08586, 0.05049], [0.11410, 0.05715], [0.14601, 0.06286], [0.18137, 0.06754],
  [0.21989, 0.07113], [0.26125, 0.07358], [0.30508, 0.07488], [0.35101, 0.07504], [0.39862, 0.07410],
  [0.44745, 0.07211], [0.49706, 0.06917], [0.54693, 0.06538], [0.59655, 0.06085], [0.64539, 0.05572],
  [0.69294, 0.05011], [0.73865, 0.04413], [0.78201, 0.03788], [0.82261, 0.03141], [0.86015, 0.02490],
  [0.89425, 0.01865], [0.92450, 0.01295], [0.95041, 0.00811], [0.97146, 0.00436], [0.98707, 0.00180],
  [1.0, 0.0],
];
const UIUC_SD7037_LOWER: Point[] = [
  [0.0, 0.0], [0.00127, -0.00393], [0.00806, -0.00839], [0.02038, -0.01227], [0.03800, -0.01541],
  [0.06074, -0.01777], [0.08844, -0.01934], [0.12084, -0.02017], [0.15765, -0.02032], [0.19850, -0.01987],
  [0.24296, -0.01891], [0.29055, -0.01754], [0.34071, -0.01586], [0.39288, -0.01396], [0.44643, -0.01190],
  [0.50074, -0.00976], [0.55519, -0.00760], [0.60914, -0.00549], [0.66197, -0.00349], [0.71305, -0.00168],
  [0.76178, -0.00014], [0.80752, 0.00104], [0.84964, 0.00182], [0.88756, 0.00220], [0.92071, 0.00218],
  [0.94859, 0.00185], [0.97077, 0.00132], [0.98690, 0.00071], [1.0, 0.0],
];

function interpMonoCurve(table: Point[], x: number): number {
  if (x <= table[0][0]) return table[0][1];
  if (x >= table[table.length - 1][0]) return table[table.length - 1][1];
  for (let i = 1; i < table.length; i++) {
    const [x0, y0] = table[i - 1];
    const [x1, y1] = table[i];
    if (x <= x1) {
      return y0 + ((y1 - y0) * (x - x0)) / Math.max(1e-9, x1 - x0);
    }
  }
  return 0;
}

function evalBaselineSurface(baseId: MorphBaseId, x: number): { yu: number; yl: number } {
  const xc = Math.max(0, Math.min(1, x));
  if (baseId === 'clarky') {
    return {
      yu: interpMonoCurve(UIUC_CLARKY_UPPER, xc),
      yl: interpMonoCurve(UIUC_CLARKY_LOWER, xc),
    };
  }
  if (baseId === 'sd7037') {
    return {
      yu: interpMonoCurve(UIUC_SD7037_UPPER, xc),
      yl: interpMonoCurve(UIUC_SD7037_LOWER, xc),
    };
  }
  const nacaThick = (t: number) =>
    5 * t * (0.2969 * Math.sqrt(xc) - 0.126 * xc - 0.3516 * xc * xc + 0.2843 * Math.pow(xc, 3) - 0.1036 * Math.pow(xc, 4));
  if (baseId === 'naca0012') {
    const yt = nacaThick(0.12);
    return { yu: yt, yl: -yt };
  }
  // Exact NACA 2412 camber + thickness
  const yt = nacaThick(0.12);
  const yc = xc < 0.4 ? (0.02 / 0.16) * (0.8 * xc - xc * xc) : (0.02 / 0.36) * (0.2 + 0.8 * xc - xc * xc);
  return { yu: yc + yt, yl: yc - yt };
}

export interface MorphedAirfoilGeometry {
  points: Point[];
  basePoints: Point[];
  camberLine: Point[];
  handles: {
    upper: { x: number; y: number };
    lower: { x: number; y: number };
    aft: { x: number; y: number };
  };
}

export function buildMorphedAirfoil(params: AirfoilMorphParams, nStations = 72): MorphedAirfoilGeometry {
  const evalAt = (x: number) => {
    const base = evalBaselineSurface(params.baseId, x);
    const aftShift = params.aftDy * hicksHenneBump(x, params.aftX, 2.5);
    let yu = base.yu + aftShift + params.upperDy * hicksHenneBump(x, params.upperX, 2.0);
    let yl = base.yl + aftShift + params.lowerDy * hicksHenneBump(x, params.lowerX, 2.0);
    const minGap = 0.016 * Math.sin(Math.PI * x);
    if (yu - yl < minGap) {
      const mid = 0.5 * (yu + yl);
      yu = mid + 0.5 * minGap;
      yl = mid - 0.5 * minGap;
    }
    return { yu, yl, baseYu: base.yu, baseYl: base.yl };
  };

  const upper: Point[] = [];
  const lower: Point[] = [];
  const baseUpper: Point[] = [];
  const baseLower: Point[] = [];
  const camberLine: Point[] = [];

  for (let i = 0; i <= nStations; i++) {
    const x = 0.5 * (1 - Math.cos((Math.PI * i) / nStations));
    const { yu, yl, baseYu, baseYl } = evalAt(x);
    upper.push([x, yu]);
    lower.push([x, yl]);
    baseUpper.push([x, baseYu]);
    baseLower.push([x, baseYl]);
    camberLine.push([x, 0.5 * (yu + yl)]);
  }

  const hU = evalAt(params.upperX);
  const hL = evalAt(params.lowerX);
  const hA = evalAt(params.aftX);

  return {
    points: [...upper.slice().reverse(), ...lower.slice(1)],
    basePoints: [...baseUpper.slice().reverse(), ...baseLower.slice(1)],
    camberLine,
    handles: {
      upper: { x: params.upperX, y: hU.yu },
      lower: { x: params.lowerX, y: hL.yl },
      aft: { x: params.aftX, y: 0.5 * (hA.yu + hA.yl) },
    },
  };
}

/** Inverse handle solver so the morphed airfoil curve tracks the user's dragged cursor 1:1 without self-intersection. */
export function dragMorphHandle(
  params: AirfoilMorphParams,
  handle: 'upper' | 'lower' | 'aft',
  rawX: number,
  rawY: number
): AirfoilMorphParams {
  if (handle === 'upper') {
    const x = Math.max(0.12, Math.min(0.68, rawX));
    const base = evalBaselineSurface(params.baseId, x);
    const aftShift = params.aftDy * hicksHenneBump(x, params.aftX, 2.5);
    const curLower = base.yl + aftShift + params.lowerDy * hicksHenneBump(x, params.lowerX, 2.0);
    const minGap = 0.02 * Math.sin(Math.PI * x);
    const y = Math.max(curLower + minGap, Math.min(0.22, rawY));
    const upperDy = Math.max(-0.08, Math.min(0.14, y - (base.yu + aftShift)));
    return { ...params, upperX: Number(x.toFixed(3)), upperDy: Number(upperDy.toFixed(4)) };
  }
  if (handle === 'lower') {
    const x = Math.max(0.12, Math.min(0.68, rawX));
    const base = evalBaselineSurface(params.baseId, x);
    const aftShift = params.aftDy * hicksHenneBump(x, params.aftX, 2.5);
    const curUpper = base.yu + aftShift + params.upperDy * hicksHenneBump(x, params.upperX, 2.0);
    const minGap = 0.02 * Math.sin(Math.PI * x);
    const y = Math.min(curUpper - minGap, Math.max(-0.16, rawY));
    const lowerDy = Math.max(-0.12, Math.min(0.10, y - (base.yl + aftShift)));
    return { ...params, lowerX: Number(x.toFixed(3)), lowerDy: Number(lowerDy.toFixed(4)) };
  }
  // Aft camber / reflex handle
  const x = Math.max(0.58, Math.min(0.90, rawX));
  const base = evalBaselineSurface(params.baseId, x);
  const baseMid = 0.5 * (base.yu + base.yl);
  const otherShift =
    0.5 * params.upperDy * hicksHenneBump(x, params.upperX, 2.0) +
    0.5 * params.lowerDy * hicksHenneBump(x, params.lowerX, 2.0);
  const y = Math.max(-0.07, Math.min(0.07, rawY));
  const aftDy = Math.max(-0.065, Math.min(0.065, y - (baseMid + otherShift)));
  return { ...params, aftX: Number(x.toFixed(3)), aftDy: Number(aftDy.toFixed(4)) };
}

export interface CustomAirfoilAeroSolution {
  re: number;
  rho: number;
  maxThickPct: number;
  maxThickPosPct: number;
  maxCamberPct: number;
  maxCamberPosPct: number;
  undercamberPct: number;
  alphaZeroLiftDeg: number;
  alphaStall2dDeg: number;
  alphaStallDeg: number;
  cmQuarter: number;
  cl2d: number;
  clMax2d: number;
  cl3d: number;
  clMax3d: number;
  cdProfile: number;
  cdInduced: number;
  cdTotal: number;
  wingLd: number;
  ld: number;
  liftN: number;
  liftG: number;
  maxLiftG: number;
  wingDragG: number;
  dragN: number;
  dragG: number;
  loadFactorG: number;
  levelSpeedAtAlphaMs: number | null;
  stallSpeedMs: number;
  isStalled: boolean;
  characterTag: string;
  advice: string;
  polar: { alpha: number; cl: number; cd: number }[];
  aeroOverride: CustomWingAeroOverride;
}

/**
 * Real-time Aerodynamic Lift & Polar Solver for an arbitrarily morphed airfoil contour:
 * 1. Glauert (1926) Thin-Airfoil Fourier Chebyshev integration on exact morphed camber line -> alpha_L0 & C_m,c/4
 * 2. Helmbold / Prandtl finite-wing 3D lift-curve slope correction with Reynolds boundary-layer factor
 * 3. Kirchhoff smooth trailing-edge stall transition + Hoerner (1965) thickness/undercamber form-drag model
 */
export function solveCustomAirfoilLift({
  points,
  alphaDeg,
  speedMs,
  wingAreaDm2,
  aspectRatio,
  chordM,
  auwG,
  tempC = 20,
  altitudeM = 0,
}: {
  points: Point[];
  alphaDeg: number;
  speedMs: number;
  wingAreaDm2: number;
  aspectRatio: number;
  chordM: number;
  auwG: number;
  tempC?: number;
  altitudeM?: number;
}): CustomAirfoilAeroSolution {
  const { rho, nu } = computeAtmosphere(tempC, altitudeM);
  const v = Math.max(1, Number.isFinite(speedMs) ? speedMs : 10);
  const areaM2 = Math.max(0.02, (Number.isFinite(wingAreaDm2) && wingAreaDm2 > 0 ? wingAreaDm2 : 28) / 100);
  const ar = Math.max(2.5, Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 6.8);
  const cM = Math.max(0.04, Number.isFinite(chordM) && chordM > 0 ? chordM : 0.22);
  const massG = Math.max(50, Number.isFinite(auwG) && auwG > 0 ? auwG : 780);
  const re = Math.max(20000, (v * cM) / nu);

  // Extract upper & lower curves from Selig contour
  let leIdx = 0;
  for (let i = 1; i < points.length; i++) {
    if (points[i][0] < points[leIdx][0]) leIdx = i;
  }
  const upperRaw = points.slice(0, leIdx + 1).reverse();
  const lowerRaw = points.slice(leIdx);

  const interpY = (curve: Point[], x: number): number => {
    if (x <= curve[0][0]) return curve[0][1];
    if (x >= curve[curve.length - 1][0]) return curve[curve.length - 1][1];
    for (let i = 1; i < curve.length; i++) {
      const [x0, y0] = curve[i - 1];
      const [x1, y1] = curve[i];
      if ((x0 <= x && x <= x1) || (x1 <= x && x <= x0)) {
        const dx = x1 - x0;
        return Math.abs(dx) < 1e-9 ? 0.5 * (y0 + y1) : y0 + ((y1 - y0) * (x - x0)) / dx;
      }
    }
    return 0;
  };

  // Sample thickness, camber & undercamber
  const N = 80;
  let maxT = 0;
  let maxTPos = 0.3;
  let maxC = 0;
  let maxCPos = 0.4;
  let maxLowerConcave = 0;
  for (let i = 0; i <= N; i++) {
    const x = i / N;
    const yu = interpY(upperRaw, x);
    const yl = interpY(lowerRaw, x);
    const t = Math.max(0, yu - yl);
    const c = 0.5 * (yu + yl);
    if (t > maxT) {
      maxT = t;
      maxTPos = x;
    }
    if (Math.abs(c) > Math.abs(maxC)) {
      maxC = c;
      maxCPos = x;
    }
    if (x >= 0.14 && x <= 0.78 && yl > maxLowerConcave) {
      maxLowerConcave = yl;
    }
  }

  // Glauert Chebyshev integration along x = 0.5 * (1 - cos(theta))
  let intA0 = 0;
  let intA1 = 0;
  let intA2 = 0;
  const dTheta = Math.PI / N;
  for (let k = 1; k < N; k++) {
    const theta = k * dTheta;
    const x = 0.5 * (1 - Math.cos(theta));
    const eps = 0.006;
    const xPlus = Math.min(1, x + eps);
    const xMinus = Math.max(0, x - eps);
    const zPlus = 0.5 * (interpY(upperRaw, xPlus) + interpY(lowerRaw, xPlus));
    const zMinus = 0.5 * (interpY(upperRaw, xMinus) + interpY(lowerRaw, xMinus));
    const dzdx = (zPlus - zMinus) / Math.max(1e-6, xPlus - xMinus);

    intA0 += dzdx * (Math.cos(theta) - 1) * dTheta;
    intA1 += dzdx * Math.cos(theta) * dTheta;
    intA2 += dzdx * Math.cos(2 * theta) * dTheta;
  }

  const alphaZeroLiftRad = -intA0 / Math.PI;
  const alphaZeroLiftDeg = Math.max(-12, Math.min(8, (alphaZeroLiftRad * 180) / Math.PI));
  const A1 = (2 / Math.PI) * intA1;
  const A2 = (2 / Math.PI) * intA2;
  const cmQuarter = (Math.PI / 4) * (A2 - A1);

  // 2D & 3D Lift Slope (Helmbold finite-wing equation + low-Re boundary layer factor)
  const oswaldE = Math.max(0.68, Math.min(0.86, 0.82 - 0.35 * Math.max(0, maxT - 0.13) - 0.35 * maxLowerConcave));
  const reSlopeFactor = Math.max(0.88, Math.min(1.04, Math.pow(re / 100000, 0.045)));
  const a0 = 2 * Math.PI * (1 + 0.32 * (maxT - 0.11)) * reSlopeFactor; // rad^-1 (~6.15 rad^-1 at t=12%, Re=100k)
  const tau = a0 / (Math.PI * oswaldE * ar);
  const a3d = a0 / (Math.sqrt(1 + tau * tau) + tau); // rad^-1

  // Calibrated 2D Section CLmax at Re=100k against UIUC / XFOIL benchmarks (NACA 0012=0.97, 2412=1.235, ClarkY=1.28, SD7037=1.31)
  const thickDelta =
    maxT < 0.065
      ? -2.2 * (0.065 - maxT) // sharp LE stall penalty
      : maxT <= 0.115
        ? 0.045 * (1 - Math.pow((maxT - 0.095) / 0.03, 2)) // 9%–10.5% low-Re laminar bubble sweet spot (e.g. SD7037)
        : -1.45 * Math.max(0, maxT - 0.125); // thick low-Re trailing-edge separation penalty
  const effCamberDeg = Math.max(-3, -alphaZeroLiftDeg);
  const camberGain =
    effCamberDeg >= 0
      ? 0.385 * Math.tanh(0.35 * effCamberDeg) + (maxC > 0.012 && maxC < 0.035 ? 0.025 : 0)
      : 0.22 * Math.tanh(0.35 * effCamberDeg);
  const undercamberBonus = maxLowerConcave > 0.003 ? Math.min(0.20, maxLowerConcave * 2.4) : 0;
  const reflexPenalty = cmQuarter > 0.003 ? Math.min(0.18, cmQuarter * 1.45) : 0;
  const reClFactor = Math.max(0.82, Math.min(1.08, Math.pow(re / 100000, 0.075)));

  const targetClMax2dAt100k = Math.max(0.60, Math.min(1.56, 0.97 + thickDelta + camberGain + undercamberBonus - reflexPenalty));
  const targetClMax2d = targetClMax2dAt100k * reClFactor;
  // Raymer Eq. 12.15: finite 3D wing reaches ~90% of 2D section CLmax due to spanwise lift distribution & tip relief
  const spanClFactor = 0.88 + 0.03 * Math.min(1, (ar - 4) / 8); // ~0.89 at AR=6.8, ~0.91 at AR=12
  const targetClMax3d = targetClMax2d * spanClFactor;

  // Mixed laminar-turbulent skin friction (42% Blasius laminar + 58% Schlichting turbulent at Re~100k) + Hoerner form factor
  const cfLam = 1.328 / Math.sqrt(re);
  const cfTurb = 0.074 / Math.pow(re, 0.2);
  const lamFrac = Math.max(0.15, Math.min(0.52, 0.44 - Math.max(0, maxT - 0.11) * 1.4 - maxLowerConcave * 2.5));
  const cfMixed = lamFrac * cfLam + (1 - lamFrac) * cfTurb;
  const formFactor = 1 + 2 * maxT + 60 * Math.pow(maxT, 4);
  const undercamberDrag = maxLowerConcave > 0.005 ? Math.pow(maxLowerConcave - 0.003, 1.3) * 0.55 : 0;
  const cdProfileMin = 2 * cfMixed * formFactor + undercamberDrag;
  const cdAirframeFuselage = 0.022; // typical fuselage + tail + control linkage parasitic drag referred to wing area
  const clIdeal = Math.max(0, Math.min(0.65, effCamberDeg * 0.11));

  // Kirchhoff trailing-edge separation model: Cl(u) = a * u * ((1 + sqrt(f(u))) / 2)^2
  // Exact numerical peak ratio max(u * K(u)) / uStar equals 0.742 for sharpness=6.6 (0.768 for 8.0, 0.716 for 5.4)
  const a0Deg = (a0 * Math.PI) / 180;
  const a3dDeg = (a3d * Math.PI) / 180;
  const sharpness = maxT < 0.075 ? 8.0 : maxT > 0.14 ? 5.4 : 6.6;
  const peakK = sharpness > 7.5 ? 0.768 : sharpness < 5.8 ? 0.716 : 0.742;
  const uStar2d = targetClMax2d / Math.max(1e-4, peakK * a0Deg);
  const w2d = Math.max(1.2, uStar2d / sharpness);
  const uStar3d = targetClMax3d / Math.max(1e-4, peakK * a3dDeg);
  const w3d = Math.max(1.5, uStar3d / sharpness);

  const kirchhoffGain = (uDeg: number, uStar: number, w: number) => {
    if (uDeg >= 0) {
      const f = 1 / (1 + Math.exp((uDeg - uStar) / w));
      return Math.pow(0.5 * (1 + Math.sqrt(f)), 2);
    }
    const uNegStar = Math.max(7.5, uStar * 0.72);
    const fNeg = 1 / (1 + Math.exp((-uDeg - uNegStar) / w));
    return Math.pow(0.5 * (1 + Math.sqrt(fNeg)), 2);
  };

  const evalAlpha = (aDeg: number) => {
    const uDeg = aDeg - alphaZeroLiftDeg;
    const k2 = kirchhoffGain(uDeg, uStar2d, w2d);
    const k3 = kirchhoffGain(uDeg, uStar3d, w3d);
    const cl2 = a0Deg * uDeg * k2;
    const cl3 = a3dDeg * uDeg * k3;

    // Separation pressure drag grows smoothly as Kirchhoff attachment factor k2 drops below 1
    const sepFrac = Math.max(0, 1 - k2);
    const stallDrag = 0.28 * Math.pow(sepFrac, 1.75);
    const lowClCavity = maxLowerConcave > 0.008 && cl2 < 0.35 ? Math.pow(0.35 - cl2, 2) * maxLowerConcave * 1.8 : 0;
    const cdProf = cdProfileMin + 0.011 * Math.pow(cl2 - clIdeal, 2) + lowClCavity + stallDrag;
    const cdInd = (cl3 * cl3) / (Math.PI * oswaldE * ar);
    const cdTot = cdProf + cdAirframeFuselage + cdInd;
    return { cl3, cl2, cdProf, cdInd, cdTot };
  };

  // Find true curve peak at 0.25-deg precision so card numbers and plotted curve match 100%
  let clMax3d = -Infinity;
  let clMax2d = -Infinity;
  let alphaStallDeg = 12;
  let alphaStall2dDeg = 11;
  for (let a = 2; a <= 22; a += 0.25) {
    const pt = evalAlpha(a);
    if (pt.cl2 > clMax2d) {
      clMax2d = pt.cl2;
      alphaStall2dDeg = a;
    }
    if (pt.cl3 > clMax3d) {
      clMax3d = pt.cl3;
      alphaStallDeg = a;
    }
  }

  const cur = evalAlpha(alphaDeg);
  const polar: { alpha: number; cl: number; cd: number }[] = [];
  for (let a = -6; a <= 18; a += 1) {
    const pt = evalAlpha(a);
    polar.push({ alpha: a, cl: pt.cl3, cd: pt.cdTot });
  }

  const q = 0.5 * rho * v * v;
  const liftN = q * areaM2 * cur.cl3;
  const liftG = (liftN / G0) * 1000;
  const maxLiftG = ((q * areaM2 * clMax3d) / G0) * 1000;
  const cdWingOnly = cur.cdProf + cur.cdInd;
  const wingDragG = ((q * areaM2 * cdWingOnly) / G0) * 1000;
  const dragN = q * areaM2 * cur.cdTot;
  const dragG = (dragN / G0) * 1000;
  const weightN = (massG / 1000) * G0;
  const loadFactorG = liftG / massG;
  const levelSpeedAtAlphaMs = cur.cl3 > 0.05 ? Math.sqrt((2 * weightN) / (rho * areaM2 * cur.cl3)) : null;
  const stallSpeedMs = Math.sqrt((2 * weightN) / (rho * areaM2 * clMax3d));

  let characterTag = '均衡弯度翼型';
  let advice = '上下翼面曲率协调，兼具柔和失速与良好的巡航升阻比。';
  if (alphaDeg > alphaStallDeg) {
    characterTag = '⚠ 当前迎角已失速';
    advice = `当前测试迎角 ${alphaDeg.toFixed(1)}° 超过整翼失速角 ${alphaStallDeg.toFixed(1)}°（2D 剖面失速角 ${alphaStall2dDeg.toFixed(1)}°），尾缘气流大面积分离！`;
  } else if (cmQuarter > 0.005) {
    characterTag = 'S 型反弯自稳定翼型';
    advice = `俯仰力矩 Cm = +${cmQuarter.toFixed(3)} > 0，具备抬头自配平力矩，适合无平尾飞翼布局（最大升力系数略低于常规弯翼）。`;
  } else if (maxLowerConcave > 0.012) {
    characterTag = '高升力内凹慢飞翼型';
    advice = `下翼面内凹 ${(maxLowerConcave * 100).toFixed(1)}%，低速升力强、失速速度低至 ${stallSpeedMs.toFixed(1)} m/s，但高速废阻较大。`;
  } else if (maxT > 0.16) {
    characterTag = '超厚大弯度阻尼翼型';
    advice = `相对厚度达 ${(maxT * 100).toFixed(1)}%，结构空间充裕、失速平缓，但低雷诺数下压差阻力偏高。`;
  } else if (maxT < 0.065) {
    characterTag = '超薄高速/室内翼型';
    advice = `相对厚度仅 ${(maxT * 100).toFixed(1)}%，零升型阻低，但大迎角前缘易突发分离，制作时建议加碳杆抗扭。`;
  } else if (Math.abs(maxC) < 0.004) {
    characterTag = '近对称特技翼型';
    advice = '中弧线接近直线，正飞与倒飞升力特性高度对称，适合 3D / 航线特技动作。';
  }

  // Normalized Re=150k 3D CLmax & airframe CD0 for full-wing performance envelope synchronization
  const clMax3dRef150k = clMax3d / Math.max(0.75, Math.pow(re / 150000, 0.08));
  const cd0Ref150k = Math.max(0.024, Math.min(0.095, (cdProfileMin + cdAirframeFuselage) * Math.pow(re / 150000, 0.18)));

  return {
    re,
    rho,
    maxThickPct: maxT * 100,
    maxThickPosPct: maxTPos * 100,
    maxCamberPct: maxC * 100,
    maxCamberPosPct: maxCPos * 100,
    undercamberPct: maxLowerConcave * 100,
    alphaZeroLiftDeg,
    alphaStall2dDeg,
    alphaStallDeg,
    cmQuarter,
    cl2d: cur.cl2,
    clMax2d,
    cl3d: cur.cl3,
    clMax3d,
    cdProfile: cur.cdProf,
    cdInduced: cur.cdInd,
    cdTotal: cur.cdTot,
    wingLd: cdWingOnly > 1e-5 ? cur.cl3 / cdWingOnly : 0,
    ld: cur.cdTot > 1e-5 ? cur.cl3 / cur.cdTot : 0,
    liftN,
    liftG,
    maxLiftG,
    wingDragG,
    dragN,
    dragG,
    loadFactorG,
    levelSpeedAtAlphaMs,
    stallSpeedMs,
    isStalled: alphaDeg > alphaStallDeg,
    characterTag,
    advice,
    polar,
    aeroOverride: {
      clMaxRef: clMax3dRef150k,
      cd0: cd0Ref150k,
      oswaldE,
    },
  };
}
