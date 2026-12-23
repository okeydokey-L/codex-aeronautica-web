export const playTabs = [
  {id: 'flight', label: '纸飞机挑战', description: '调角度、换机翼，看看这次能飞多远。'},
  {id: 'paint', label: '涂装设计器', description: '为自己的飞机配色、编号，导出设计图。'},
  {id: 'showroom', label: '3D 展示台', description: '转一转、拆开看，让你的涂装立体起来。'},
  {id: 'tunnel', label: '迷你风洞', description: '调迎角、看烟流，直观观察升力与失速分离。'},
] as const;

export type Livery = {body: string; wing: string; accent: string; pattern: 'tips' | 'bands' | 'plain'; registration: string};
export const defaultLivery: Livery = {body: '#e4e7e9', wing: '#dce4e8', accent: '#4cb3f0', pattern: 'tips', registration: 'ZY-001'};
export const LIVERY_KEY = 'aerolab-livery-v1';
export function validLivery(value: unknown): value is Livery {
  if (!value || typeof value !== 'object') return false;
  const p = value as Livery;
  return [p.body, p.wing, p.accent].every(c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
    && ['tips', 'bands', 'plain'].includes(p.pattern)
    && typeof p.registration === 'string' && /^[A-Z0-9 -]{0,12}$/.test(p.registration);
}
export function loadLivery(): Livery {
  try {const data = JSON.parse(localStorage.getItem(LIVERY_KEY) || 'null'); if (validLivery(data)) return data;} catch {}
  return {...defaultLivery};
}
export const paperModels = [
  {id: 'glider', name: '宽翼滑翔', description: '升力充足，阻力也大', lift: .72, drag: .09, area: .018},
  {id: 'balanced', name: '经典折翼', description: '平衡升力与滑行速度', lift: .5, drag: .055, area: .014},
  {id: 'dart', name: '尖头飞镖', description: '冲得快，下降也更快', lift: .28, drag: .035, area: .01},
] as const;
export type PaperId = typeof paperModels[number]['id'];
export type FlightPoint = {x: number; y: number; t: number; angle: number};
export type Flight = {points: FlightPoint[]; distance: number; duration: number; height: number};

// A deterministic, game model with steady horizontal wind. All layouts weigh 8 g and launch from 1.5 m.
// Lift is perpendicular to air-relative velocity; quadratic drag opposes it. This is not a design solver.
// A trimmed flexible wing sheds lift at high speed rather than holding a fixed CL.
export function simulateFlight(model: PaperId, angle: number, speed: number, wind = 0): Flight {
  const plane = paperModels.find(p => p.id === model);
  if (!plane || !Number.isFinite(wind) || Math.abs(wind)>3 || !Number.isFinite(angle) || !Number.isFinite(speed) || angle < 5 || angle > 60 || speed < 4 || speed > 18) throw Error('投掷参数超出范围。');
  const dt = 1 / 120, mass = .008, rho = 1.225;
  let vx = speed * Math.cos(angle * Math.PI / 180), vy = speed * Math.sin(angle * Math.PI / 180);
  let x = 0, y = 1.5, t = 0, height = y;
  const points: FlightPoint[] = [{x, y, t, angle: Math.atan2(vy, vx)}];
  for (let step = 0; step < 7200; step++) {
    const relativeX = vx - wind;
    const v = Math.max(.001, Math.hypot(relativeX, vy));
    const q = .5 * rho * v * v * plane.area / mass;
    // Simplified passive trim: support stays below weight, fading at low airspeed.
    // This preserves the launch direction instead of creating a high-speed loop.
    const support = model === 'glider' ? .98 : model === 'balanced' ? .90 : .72;
    const trimmedLift = 9.81 * support * (1 - Math.exp(-v * v / 36));
    const cl = Math.min(plane.lift, trimmedLift / q);
    const cd = plane.drag + .09 * cl * cl;
    const ax = q * (-cd * relativeX / v - cl * vy / v);
    const ay = q * (-cd * vy / v + cl * relativeX / v) - 9.81;
    vx += ax * dt; vy += ay * dt;
    const nx = x + vx * dt, ny = y + vy * dt;
    if (ny <= 0) {
      const f = y / (y - ny);
      points.push({x: x + (nx - x) * f, y: 0, t: t + dt * f, angle: Math.atan2(vy, vx)});
      break;
    }
    x = nx; y = ny; t += dt; height = Math.max(height, y);
    if (step % 3 === 0) points.push({x, y, t, angle: Math.atan2(vy, vx)});
    if (step === 7199) throw Error('本轮飞行未能完成，请调整参数。');
  }
  const last = points[points.length - 1];
  return {points, distance: last.x, duration: last.t, height};
}

export type FlightRecord = {distance: number; angle: number; speed: number; model: PaperId};
export const RECORD_KEY = 'aerolab-paper-record-v2';
export function readRecord(): FlightRecord | null {
  try {
    const r = JSON.parse(localStorage.getItem(RECORD_KEY) || 'null');
    if (r && paperModels.some(p => p.id === r.model) && Number.isFinite(r.distance) && r.distance >= 0 && r.distance <= 1000
      && Number.isFinite(r.angle) && r.angle >= 5 && r.angle <= 60 && Number.isFinite(r.speed) && r.speed >= 4 && r.speed <= 18) return r;
  } catch {}
  return null;
}
