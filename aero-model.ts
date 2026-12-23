import * as THREE from 'three';

export const AIR_DENSITY = 1.225; // kg/m^3 (ISA sea level)
export const KINEMATIC_VISCOSITY = 1.5e-5; // m^2/s (air ~20 C)
const RE_REF = 1.5e5;

export type AirfoilProfileKind = 'auto' | 'symmetric' | 'cambered' | 'high-camber' | 'kfm2';

export interface AeroInputs {
  spanM: number;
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
}

export interface AeroResult {
  cl: number;
  cd: number;
  cd0Effective: number;
  cdInduced: number;
  cdSeparation: number;
  ld: number;
  q: number;
  liftN: number;
  dragN: number;
  liftG: number;
  dragG: number;
  reynolds: number;
  ar: number;
  stallPosDeg: number;
  clMaxEffective: number;
  stallSpeedMs: number;
  trimAoaDeg: number | null;
  separation: number;
  stalled: boolean;
  nearStall: boolean;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const denom = e1 - e0;
  if (Math.abs(denom) < 1e-9) return x >= e1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - e0) / denom));
  return t * t * (3 - 2 * t);
}

function softClamp(x: number, limit: number, power = 3.8): number {
  if (limit <= 0) return 0;
  const u = x / limit;
  return (limit * u) / Math.pow(1 + Math.pow(Math.abs(u), power), 1 / power);
}

/**
 * Calibrated low-Reynolds-number finite swept-wing full-airframe semi-empirical solver.
 */
export function computeLowReAero(aoaDeg: number, speed: number, input: AeroInputs): AeroResult {
  const S = Math.max(0.03, input.wingAreaM2);
  const b = Math.max(0.2, input.spanM);
  const c = Math.max(0.04, input.meanChordM);
  const ar = (b * b) / S;
  const re = Math.max(2e4, (speed * c) / KINEMATIC_VISCOSITY);

  // Low-Reynolds-number viscous & laminar separation bubble corrections
  const reRatio = RE_REF / re;
  const cd0Effective = input.cd0 * Math.max(0.82, Math.min(1.65, Math.pow(reRatio, 0.22)));
  const reClFactor = Math.max(0.82, Math.min(1.06, Math.pow(re / RE_REF, 0.08)));
  const reStallShift = Math.max(-2.5, Math.min(1.0, 1.8 * Math.log10(re / RE_REF)));

  const stallPosDeg = input.stallDeg + reStallShift;
  const stallNegDeg = -Math.max(9.5, input.stallDeg * 0.78) - reStallShift * 0.5;
  const clMaxEffective = input.clMaxRef * reClFactor;

  // Swept finite-wing lift-curve slope (Helmbold / Lowry-Polhamus)
  const cosSweep = Math.cos((input.sweepDeg * Math.PI) / 180);
  const aCos = input.a2dPerRad * cosSweep;
  const slopeRad =
    aCos /
    (Math.sqrt(1 + Math.pow(aCos / (Math.PI * ar), 2)) + aCos / (Math.PI * input.oswaldE * ar));
  const slopeDeg = (slopeRad * Math.PI) / 180;

  const evalCl = (deg: number) => {
    const effDeg = deg - input.zeroLiftDeg;
    const effRad = (effDeg * Math.PI) / 180;
    const clLin = slopeDeg * effDeg;
    let clAtt: number;
    let sep: number;
    if (effDeg >= 0) {
      clAtt = softClamp(clLin, clMaxEffective * 1.12, 3.8);
      sep = smoothstep(stallPosDeg - input.stallSoftness * 0.1, stallPosDeg + input.stallSoftness * 1.15, deg);
    } else {
      const clMin = clMaxEffective * (Math.abs(input.zeroLiftDeg) < 0.3 ? 0.95 : 0.72);
      clAtt = softClamp(clLin, clMin * 1.12, 3.8);
      sep = smoothstep(stallNegDeg + input.stallSoftness * 0.1, stallNegDeg - input.stallSoftness * 1.15, deg);
    }
    const clSep = 1.05 * Math.sin(2 * effRad);
    return { cl: (1 - sep) * clAtt + sep * clSep, sep, effRad };
  };

  const { cl, sep, effRad } = evalCl(aoaDeg);
  const cdInduced = (cl * cl) / (Math.PI * input.oswaldE * ar);
  const cdSeparation = sep * (1.15 * Math.sin(effRad) * Math.sin(effRad));
  const cd = cd0Effective + cdInduced + cdSeparation;
  const ld = cd > 1e-6 ? cl / cd : 0;

  const q = 0.5 * AIR_DENSITY * speed * speed;
  const liftN = q * S * cl;
  const dragN = q * S * cd;
  const liftG = (liftN / 9.81) * 1000;
  const dragG = (dragN / 9.81) * 1000;

  const weightN = (Math.max(50, input.typicalMassG) / 1000) * 9.81;
  const peakCl = Math.max(0.35, evalCl(stallPosDeg).cl, evalCl(stallPosDeg - 1).cl, evalCl(stallPosDeg + 1).cl);
  const stallSpeedMs = Math.sqrt((2 * weightN) / (AIR_DENSITY * S * peakCl));

  const clReq = weightN / Math.max(0.05, q * S);
  let trimAoaDeg: number | null = null;
  if (clReq <= peakCl * 0.98) {
    let lo = input.zeroLiftDeg;
    let hi = stallPosDeg;
    for (let k = 0; k < 14; k++) {
      const mid = 0.5 * (lo + hi);
      if (evalCl(mid).cl < clReq) lo = mid;
      else hi = mid;
    }
    trimAoaDeg = 0.5 * (lo + hi);
  }

  const stalled = sep >= 0.32 || aoaDeg > stallPosDeg + 0.5 || aoaDeg < stallNegDeg - 0.5;
  const nearStall = !stalled && (sep > 0.04 || aoaDeg >= stallPosDeg - 2.2);

  return {
    cl,
    cd,
    cd0Effective,
    cdInduced,
    cdSeparation,
    ld,
    q,
    liftN,
    dragN,
    liftG,
    dragG,
    reynolds: Math.round(re),
    ar,
    stallPosDeg,
    clMaxEffective: peakCl,
    stallSpeedMs,
    trimAoaDeg,
    separation: sep,
    stalled,
    nearStall,
  };
}

export interface SlicedAirfoilProfile {
  valid: boolean;
  stationFrac: number;
  chordM: number;
  thicknessPct: number; // e.g., 11.8 (%)
  camberPct: number; // e.g., 2.1 (%)
  detectedKind: Exclude<AirfoilProfileKind, 'auto'>;
  // Normalized [s in 0..1, y/c] upper & lower points for mini SVG preview
  upper: [number, number][];
  lower: [number, number][];
}

export interface MeasuredGlbGeometry {
  spanM: number;
  lengthM: number;
  heightM: number;
  wingAreaM2: number;
  meanChordM: number;
  ar: number;
  sweepDeg: number;
  wingY: number;
  typicalMassG: number;
  unitAutoScaledFromMm: boolean;
  slice: SlicedAirfoilProfile;
}

/**
 * Intersect a 3D mesh hierarchy with vertical Y-Z planes at x = ±stationFrac * halfSpan
 * to measure the actual wing airfoil relative thickness (t/c), camber (m/c), and profile.
 */
function sliceWingAirfoil(
  root: THREE.Object3D,
  box: THREE.Box3,
  unitScale: number
): SlicedAirfoilProfile {
  const size = box.getSize(new THREE.Vector3());
  const midX = 0.5 * (box.min.x + box.max.x);
  const halfSpanRaw = size.x * 0.5;
  const stationFrac = 0.36;
  const targetPlanes = [midX + stationFrac * halfSpanRaw, midX - stationFrac * halfSpanRaw];

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  // Collect (z, y) intersection points on each slice plane
  const planeHits: [number, number][][] = [[], []];

  const intersectEdge = (p1: THREE.Vector3, p2: THREE.Vector3, xPlane: number, out: [number, number][]) => {
    const d1 = p1.x - xPlane;
    const d2 = p2.x - xPlane;
    if ((d1 >= 0 && d2 <= 0) || (d1 <= 0 && d2 >= 0)) {
      const denom = p2.x - p1.x;
      if (Math.abs(denom) < 1e-8) return;
      const t = (xPlane - p1.x) / denom;
      if (t >= 0 && t <= 1) {
        out.push([p1.z + (p2.z - p1.z) * t, p1.y + (p2.y - p1.y) * t]);
      }
    }
  };

  root.traverse(obj => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    // Skip obvious non-wing parts like propeller/landing gear when named
    const lname = (obj.name || '').toLowerCase();
    if (lname.includes('prop') || lname.includes('gear') || lname.includes('wheel')) return;

    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    const index = mesh.geometry.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    const step = triCount > 50000 ? Math.ceil(triCount / 18000) : 1;

    for (let t = 0; t < triCount; t += step) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      vA.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);

      const minTx = Math.min(vA.x, vB.x, vC.x);
      const maxTx = Math.max(vA.x, vB.x, vC.x);

      for (let pi = 0; pi < 2; pi++) {
        const xp = targetPlanes[pi];
        if (xp < minTx || xp > maxTx) continue;
        intersectEdge(vA, vB, xp, planeHits[pi]);
        intersectEdge(vB, vC, xp, planeHits[pi]);
        intersectEdge(vC, vA, xp, planeHits[pi]);
      }
    }
  });

  // Choose the side with richer slice samples
  const pts = planeHits[0].length >= planeHits[1].length ? planeHits[0] : planeHits[1];
  if (pts.length < 6) {
    return {
      valid: false,
      stationFrac,
      chordM: 0,
      thicknessPct: 10,
      camberPct: 1.8,
      detectedKind: 'cambered',
      upper: [],
      lower: [],
    };
  }

  let zMin = Infinity;
  let zMax = -Infinity;
  for (const [z] of pts) {
    if (z < zMin) zMin = z;
    if (z > zMax) zMax = z;
  }
  const chordRaw = zMax - zMin;
  const chordM = chordRaw * unitScale;
  if (chordM < 0.03) {
    return {
      valid: false,
      stationFrac,
      chordM: 0,
      thicknessPct: 10,
      camberPct: 1.8,
      detectedKind: 'cambered',
      upper: [],
      lower: [],
    };
  }

  // Bucket points along chord s in [0 (LE at zMax), 1 (TE at zMin)]
  const BINS = 22;
  const binMax = new Array<number>(BINS).fill(-Infinity);
  const binMin = new Array<number>(BINS).fill(Infinity);
  for (const [z, y] of pts) {
    const s = (zMax - z) / chordRaw;
    const b = Math.max(0, Math.min(BINS - 1, Math.floor(s * BINS)));
    if (y > binMax[b]) binMax[b] = y;
    if (y < binMin[b]) binMin[b] = y;
  }

  // Interpolate any sparse interior bins (common on flat KT-board rectangular panels!)
  const filledBins: number[] = [];
  for (let b = 0; b < BINS; b++) {
    if (binMax[b] > -Infinity && binMin[b] < Infinity) filledBins.push(b);
  }
  if (filledBins.length < 2) {
    return {
      valid: false,
      stationFrac,
      chordM,
      thicknessPct: 10,
      camberPct: 1.8,
      detectedKind: 'cambered',
      upper: [],
      lower: [],
    };
  }

  const interpBin = (arr: number[], b: number) => {
    if (arr[b] !== Infinity && arr[b] !== -Infinity) return arr[b];
    let left = -1;
    let right = -1;
    for (let k = b - 1; k >= 0; k--) {
      if (arr[k] !== Infinity && arr[k] !== -Infinity) { left = k; break; }
    }
    for (let k = b + 1; k < BINS; k++) {
      if (arr[k] !== Infinity && arr[k] !== -Infinity) { right = k; break; }
    }
    if (left >= 0 && right >= 0) {
      const f = (b - left) / (right - left);
      return arr[left] + (arr[right] - arr[left]) * f;
    }
    return left >= 0 ? arr[left] : right >= 0 ? arr[right] : 0;
  };

  const upperRaw: number[] = [];
  const lowerRaw: number[] = [];
  for (let b = 0; b < BINS; b++) {
    upperRaw.push(interpBin(binMax, b));
    lowerRaw.push(interpBin(binMin, b));
  }

  // Reference chord line from LE center (b=0) to TE center (b=BINS-1)
  const yLE = 0.5 * (upperRaw[0] + lowerRaw[0]);
  const yTE = 0.5 * (upperRaw[BINS - 1] + lowerRaw[BINS - 1]);

  let maxThick = 0;
  let maxCamber = 0;
  let flatBottomVar = 0;
  let stepDrop = 0;
  const upper: [number, number][] = [];
  const lower: [number, number][] = [];

  for (let b = 0; b < BINS; b++) {
    const s = (b + 0.5) / BINS;
    const yChord = yLE + (yTE - yLE) * s;
    const thick = (upperRaw[b] - lowerRaw[b]) / chordRaw;
    const mid = (0.5 * (upperRaw[b] + lowerRaw[b]) - yChord) / chordRaw;
    if (thick > maxThick) maxThick = thick;
    if (Math.abs(mid) > Math.abs(maxCamber)) maxCamber = mid;
    if (b > 1 && b < BINS - 2) {
      flatBottomVar = Math.max(flatBottomVar, Math.abs(lowerRaw[b] - lowerRaw[1]) / chordRaw);
      const drop = (upperRaw[b - 1] - upperRaw[b]) / chordRaw;
      if (s > 0.30 && s < 0.72 && drop > stepDrop) stepDrop = drop;
    }
    upper.push([s, (upperRaw[b] - yChord) / chordRaw]);
    lower.push([s, (lowerRaw[b] - yChord) / chordRaw]);
  }

  const thicknessPct = Math.max(2, Math.min(28, maxThick * 100));
  const camberPct = Math.max(-2.5, Math.min(8.5, maxCamber * 100));

  let detectedKind: Exclude<AirfoilProfileKind, 'auto'> = 'cambered';
  if ((stepDrop > 0.015 && flatBottomVar < 0.02) || thicknessPct < 5.2) {
    detectedKind = 'kfm2';
  } else if (Math.abs(camberPct) < 0.85) {
    detectedKind = 'symmetric';
  } else if (camberPct >= 3.2) {
    detectedKind = 'high-camber';
  }

  return {
    valid: true,
    stationFrac,
    chordM,
    thicknessPct,
    camberPct,
    detectedKind,
    upper,
    lower,
  };
}

/**
 * Derive calibrated AeroInputs from measured GLB geometry + optional manual overrides.
 */
export function buildCustomAeroInputs(
  geom: MeasuredGlbGeometry,
  profileChoice: AirfoilProfileKind,
  massOverrideG: number | null
): AeroInputs {
  const kind = profileChoice === 'auto' ? geom.slice.detectedKind : profileChoice;
  const swept = geom.sweepDeg > 16;
  const massG = massOverrideG && massOverrideG >= 50 ? massOverrideG : geom.typicalMassG;

  // Base defaults per airfoil category
  let zeroLiftDeg = -2.0;
  let stallDeg = 13.5;
  let clMaxRef = 1.08;
  let a2dPerRad = 5.85;
  let stallSoftness = 3.8;
  let cd0 = swept ? 0.034 : 0.048;
  let oswaldE = swept ? 0.70 : 0.75;

  if (kind === 'symmetric') {
    zeroLiftDeg = 0.0;
    stallDeg = 12.5;
    clMaxRef = 0.94;
    a2dPerRad = 5.80;
    stallSoftness = 3.4;
    cd0 = swept ? 0.032 : 0.044;
  } else if (kind === 'high-camber') {
    zeroLiftDeg = -3.8;
    stallDeg = 14.2;
    clMaxRef = 1.24;
    a2dPerRad = 6.0;
    stallSoftness = 3.8;
    cd0 = swept ? 0.036 : 0.042;
    oswaldE = swept ? 0.72 : 0.79;
  } else if (kind === 'kfm2') {
    zeroLiftDeg = geom.slice.valid && geom.slice.camberPct < 0.6 ? -0.8 : -2.2;
    stallDeg = 16.0;
    clMaxRef = 1.02;
    a2dPerRad = 5.20;
    stallSoftness = 5.8;
    cd0 = swept ? 0.044 : 0.062;
    oswaldE = 0.72;
  }

  // When using 'auto' and we got a valid real 3D mesh slice, refine zeroLiftDeg & stallDeg from sliced camber & thickness!
  if (profileChoice === 'auto' && geom.slice.valid && kind !== 'kfm2') {
    zeroLiftDeg = Math.max(-5.0, Math.min(1.5, -1.02 * geom.slice.camberPct));
    // Moderate thickness (10–14%) resists LE stall slightly better than very thin (<6%) foils
    const thickBonus = Math.max(-1.8, Math.min(1.4, (geom.slice.thicknessPct - 10) * 0.28));
    stallDeg = Math.max(11.0, Math.min(16.0, stallDeg + thickBonus));
    clMaxRef = Math.max(0.82, Math.min(1.28, 0.92 + Math.max(0, geom.slice.camberPct) * 0.085));
  }

  if (swept) {
    stallDeg += 1.2;
    clMaxRef *= 0.90;
  }

  return {
    spanM: geom.spanM,
    wingAreaM2: geom.wingAreaM2,
    meanChordM: geom.meanChordM,
    stallDeg,
    zeroLiftDeg,
    cd0,
    oswaldE,
    sweepDeg: geom.sweepDeg,
    a2dPerRad,
    clMaxRef,
    stallSoftness,
    typicalMassG: massG,
  };
}

/**
 * Measure physical span, length, top-down projected planform area, sweep angle,
 * and 3D sliced airfoil thickness/camber of any loaded Three.js GLB/GLTF aircraft.
 */
export function measureGlbGeometry(root: THREE.Object3D): MeasuredGlbGeometry {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const maxRaw = Math.max(size.x, size.y, size.z, 0.001);

  const unitScale = maxRaw > 20 ? 0.001 : 1.0;
  const spanM = Math.max(0.25, size.x * unitScale);
  const lengthM = Math.max(0.2, size.z * unitScale);
  const heightM = Math.max(0.04, size.y * unitScale);

  const GRID = 160;
  const grid = new Uint8Array(GRID * GRID);
  const minX = box.min.x;
  const minZ = box.min.z;
  const invSpan = 1 / Math.max(1e-6, size.x);
  const invLen = 1 / Math.max(1e-6, size.z);

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  root.traverse(obj => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    // Skip propeller when measuring wing planform & leading-edge sweep
    const lname = (obj.name || '').toLowerCase();
    if (lname.includes('prop')) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    const index = mesh.geometry.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    const step = triCount > 40000 ? Math.ceil(triCount / 15000) : 1;

    for (let t = 0; t < triCount; t += step) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      vA.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);

      const ax = (vA.x - minX) * invSpan * (GRID - 1);
      const az = (vA.z - minZ) * invLen * (GRID - 1);
      const bx = (vB.x - minX) * invSpan * (GRID - 1);
      const bz = (vB.z - minZ) * invLen * (GRID - 1);
      const cx = (vC.x - minX) * invSpan * (GRID - 1);
      const cz = (vC.z - minZ) * invLen * (GRID - 1);

      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
      const x1 = Math.min(GRID - 1, Math.ceil(Math.max(ax, bx, cx)));
      const z0 = Math.max(0, Math.floor(Math.min(az, bz, cz)));
      const z1 = Math.min(GRID - 1, Math.ceil(Math.max(az, bz, cz)));

      const denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(denom) < 1e-6) {
        grid[z0 * GRID + x0] = 1;
        continue;
      }
      const invD = 1 / denom;
      for (let gz = z0; gz <= z1; gz++) {
        for (let gx = x0; gx <= x1; gx++) {
          const w1 = ((bz - cz) * (gx - cx) + (cx - bx) * (gz - cz)) * invD;
          const w2 = ((cz - az) * (gx - cx) + (ax - cx) * (gz - cz)) * invD;
          const w3 = 1 - w1 - w2;
          if (w1 >= -0.02 && w2 >= -0.02 && w3 >= -0.02) {
            grid[gz * GRID + gx] = 1;
          }
        }
      }
    }
  });

  let filled = 0;
  for (let i = 0; i < grid.length; i++) filled += grid[i];
  const bboxArea = spanM * lengthM;
  const rawProjectedArea = bboxArea * (filled / (GRID * GRID));
  const wingAreaM2 = Math.max(0.05, Math.min(bboxArea * 0.92, rawProjectedArea * 0.84));
  const meanChordM = wingAreaM2 / spanM;
  const ar = (spanM * spanM) / wingAreaM2;

  // Measure leading-edge sweep directly from the rasterized top-down grid at 34% vs 82% semi-span
  // (works accurately even on low-poly flat-panel CAD wings & ignores propeller discs!)
  const findLeadingEdgeZ = (spanFracFromCenter: number): number | null => {
    const colR = Math.min(GRID - 1, Math.max(0, Math.round((0.5 + 0.5 * spanFracFromCenter) * (GRID - 1))));
    const colL = Math.min(GRID - 1, Math.max(0, Math.round((0.5 - 0.5 * spanFracFromCenter) * (GRID - 1))));
    let bestGz = -1;
    for (const col of [colR, colL]) {
      for (let gz = GRID - 1; gz >= 0; gz--) {
        if (grid[gz * GRID + col]) {
          if (gz > bestGz) bestGz = gz;
          break;
        }
      }
    }
    if (bestGz < 0) return null;
    return (bestGz / (GRID - 1)) * lengthM;
  };

  const zIn = findLeadingEdgeZ(0.34);
  const zOut = findLeadingEdgeZ(0.82);
  let sweepDeg = 0;
  if (zIn !== null && zOut !== null) {
    const dz = Math.max(0, zIn - zOut);
    const dx = Math.max(0.05, (0.82 - 0.34) * spanM * 0.5);
    sweepDeg = Math.max(0, Math.min(45, (Math.atan2(dz, dx) * 180) / Math.PI));
  }

  const slice = sliceWingAirfoil(root, box, unitScale);
  const typicalMassG = Math.round(wingAreaM2 * 100 * 36);

  return {
    spanM,
    lengthM,
    heightM,
    wingAreaM2,
    meanChordM,
    ar,
    sweepDeg,
    wingY: 0.02,
    typicalMassG,
    unitAutoScaledFromMm: unitScale < 1,
    slice,
  };
}
