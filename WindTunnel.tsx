import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Wind } from 'lucide-react';
import { naca4 } from './foil-math';
import type { Point } from './foil-math';
import { makeSmokeRenderer, makeTunnelFlow, tunnel } from './tunnel-flow';
import { drawTrainer, trainerOutlines, trainerSeparationStation } from './tunnel-aircraft';
import { createTunnelGrid } from './tunnel-grid';
import { CUSTOM_TUNNEL_EVENT, loadCustomTunnelFoil } from './tool-utils';
import type { CustomTunnelFoilPayload } from './tool-utils';
import WindTunnel3D from './WindTunnel3D';

const AIR_DENSITY = 1.225;
const KINEMATIC_VISCOSITY = 1.5e-5;
const REFERENCE_CHORD = 0.2;

type FoilPreset = { code: string; name: string; stallDeg: number; zeroLiftDeg: number };

const FOIL_PRESETS: FoilPreset[] = [
  { code: '0012', name: 'NACA 0012 · 对称翼型', stallDeg: 14, zeroLiftDeg: 0 },
  { code: '2412', name: 'NACA 2412 · 经典练习机', stallDeg: 15.5, zeroLiftDeg: -2.1 },
  { code: '4412', name: 'NACA 4412 · 高升力弯度', stallDeg: 16, zeroLiftDeg: -4.2 },
];


function estimateAero(preset: FoilPreset, aoaDeg: number) {
  const eff = aoaDeg - preset.zeroLiftDeg;
  const stalled = aoaDeg > preset.stallDeg || aoaDeg < -13;
  let cl: number;
  if (!stalled) {
    cl = 0.105 * eff;
  } else if (aoaDeg > preset.stallDeg) {
    const peak = 0.105 * (preset.stallDeg - preset.zeroLiftDeg);
    const over = aoaDeg - preset.stallDeg;
    cl = Math.max(0.45, peak * Math.exp(-over / 7.5));
  } else {
    cl = -0.75;
  }
  const cd0 = 0.018;
  const cd = cd0 + 0.045 * cl * cl + (stalled ? 0.065 * Math.min(12, Math.abs(aoaDeg) - preset.stallDeg + 2) : 0);
  const ld = cd > 0 ? cl / cd : 0;
  return { cl, cd, ld, stalled, nearStall: !stalled && aoaDeg >= preset.stallDeg - 2.5 };
}

/**
 * 迷你风洞实验室（2D 实时烟流可视化 + 失速涡流演示）
 */
export default function WindTunnel({ active = true }: { active?: boolean }) {
  const [customFoil, setCustomFoil] = useState<CustomTunnelFoilPayload | null>(
    () => loadCustomTunnelFoil()?.payload ?? null
  );
  const [foilCode, setFoilCode] = useState(() =>
    loadCustomTunnelFoil()?.fromSession ? 'custom' : '2412'
  );
  const [subject, setSubject] = useState<'foil' | 'trainer' | '3d'>('3d');
  const [aoa, setAoa] = useState(6);
  const [speed, setSpeed] = useState(14);
  const [showVectors, setShowVectors] = useState(true);
  const [running, setRunning] = useState(true);
  const [engine, setEngine] = useState<'schematic' | 'grid'>('schematic');
  const [mode, setMode] = useState<'smoke' | 'lines'>('smoke');

  useEffect(() => {
    const onCustomFoil = (e: Event) => {
      const detail = (e as CustomEvent<CustomTunnelFoilPayload>).detail;
      if (detail) {
        setCustomFoil(detail);
        setFoilCode('custom');
        setSubject('3d');
      }
    };
    window.addEventListener(CUSTOM_TUNNEL_EVENT, onCustomFoil);
    return () => window.removeEventListener(CUSTOM_TUNNEL_EVENT, onCustomFoil);
  }, []);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const is3D = subject === '3d';
  const isTrainer = subject === 'trainer';
  const isCustomFoil = !isTrainer && foilCode === 'custom' && customFoil !== null;
  const preset: FoilPreset = isCustomFoil && customFoil
    ? {
        code: 'custom',
        name: `✨ ${customFoil.name}（自定义拖拽翼型）`,
        stallDeg: customFoil.stallDeg,
        zeroLiftDeg: customFoil.zeroLiftDeg,
      }
    : isTrainer
      ? FOIL_PRESETS[1]
      : FOIL_PRESETS.find(f => f.code === foilCode) ?? FOIL_PRESETS[1];
  const profiles = useMemo(
    () =>
      isTrainer
        ? trainerOutlines
        : isCustomFoil && customFoil
          ? [customFoil.points.map(([x, y]): Point => [(x - 0.25) * tunnel.chord, -y * tunnel.chord])]
          : [naca4(preset.code, 48).map(([x, y]): Point => [(x - 0.25) * tunnel.chord, -y * tunnel.chord])],
    [isTrainer, isCustomFoil, customFoil, preset.code]
  );
  const aero = useMemo(() => estimateAero(preset, aoa), [preset, aoa]);
  const reynolds = Math.round(speed * REFERENCE_CHORD / KINEMATIC_VISCOSITY);
  const dynamicPressure = 0.5 * AIR_DENSITY * speed ** 2;

  const stateRef = useRef({ aoa, speed, showVectors, running, aero, profiles, mode, isTrainer, engine });
  stateRef.current = { aoa, speed, showVectors, running, aero, profiles, mode, isTrainer, engine };

  useEffect(() => {
    if (!active || is3D) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);

    const { width: W, height: H, cx, cy, chord: chordPx } = tunnel;
    const drawSmoke = makeSmokeRenderer();
    let flow: ReturnType<typeof makeTunnelFlow> | null = null;
    let flowAngle = NaN;
    let flowProfiles: Point[][] | null = null;
    let travel = 0;
    let grid: ReturnType<typeof createTunnelGrid> | null = null;
    let gridState: typeof stateRef.current | null = null;
    let gridTime = 0;

    let raf = 0;
    let time = 0;
    let previousFrame: number | null = null;
    let previousState: typeof stateRef.current | null = null;

    const render = (now: number) => {
      raf = requestAnimationFrame(render);
      const frameScale = previousFrame === null ? 0 : Math.min((now - previousFrame) / (1000 / 60), 2);
      previousFrame = now;
      if (!stateRef.current.running && previousState === stateRef.current) return;
      previousState = stateRef.current;
      const { aoa: curAoa, speed: curSpeed, showVectors: curVec, running: isRun, aero: curAero, profiles, mode, isTrainer, engine } =
        stateRef.current;

      if (isRun) time += frameScale / 60 * (curSpeed / 12);

      ctx.fillStyle = '#14110e';
      ctx.fillRect(0, 0, W, H);

      // Warm brass optical wind-tunnel walls & sight-grid
      ctx.strokeStyle = 'rgba(216, 192, 152, 0.08)';
      ctx.lineWidth = 1;
      for (let gx = 40; gx < W; gx += 60) {
        ctx.beginPath();
        ctx.moveTo(gx, 14);
        ctx.lineTo(gx, H - 14);
        ctx.stroke();
      }
      ctx.strokeStyle = '#5c4830';
      ctx.lineWidth = 2;
      ctx.strokeRect(8, 12, W - 16, H - 24);

      const rad = (curAoa * Math.PI) / 180;
      if (!flow || flowAngle !== curAoa || flowProfiles !== profiles) {
        flow = makeTunnelFlow(profiles, rad, curAero.stalled, curAero.cl, isTrainer ? trainerSeparationStation : undefined);
        flowAngle = curAoa;
        flowProfiles = profiles;
      }
      if (isRun) travel = (travel + frameScale * (1.6 + curSpeed * .22)) % (736 * 160);
      ctx.save();
      ctx.beginPath();
      ctx.rect(9, 13, W - 18, H - 26);
      ctx.clip();
      if (engine === 'grid') {
        if (!grid || gridState?.aoa !== curAoa || gridState.profiles !== profiles || gridState.speed !== curSpeed) {
          grid = createTunnelGrid(profiles, rad, curSpeed);
          gridState = stateRef.current;
          grid.advance(2);
          gridTime = 0;
        }
        if (isRun) {
          gridTime += frameScale;
          const steps = Math.floor(gridTime);
          if (steps) grid.advance(steps);
          gridTime -= steps;
        }
        grid.draw(ctx);
      } else {
        grid = null;
        drawSmoke(ctx, flow, mode, travel, time);
      }
      ctx.restore();

      // Draw rotated NACA airfoil cross-section
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rad);
      if (isTrainer) drawTrainer(ctx);
      else {
      ctx.beginPath();
      profiles[0].forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = '#2a2118';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = curAero.stalled ? '#f87171' : '#efe3c8';
      ctx.stroke();

      // Chord line
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(239,227,200,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-0.25 * chordPx, 0);
      ctx.lineTo(0.75 * chordPx, 0);
      ctx.stroke();
      ctx.setLineDash([]);
      }
      ctx.restore();

      if (engine === 'schematic' && flow.separation) {
        const [x, y] = flow.separation;
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#f5a27e';
        ctx.fill();
      }

      // Lift & Drag vectors
      if (curVec) {
        const pressureRatio = (curSpeed / 16) ** 2;
        const liftLen = Math.max(-95, Math.min(110, curAero.cl * 62 * pressureRatio));
        const dragLen = Math.min(115, curAero.cd * 160 * pressureRatio);

        // Lift arrow (vertical)
        drawArrow(ctx, cx, cy, cx, cy - liftLen, '#38bdf8', '升力 L');
        // Drag arrow (horizontal)
        drawArrow(ctx, cx, cy, cx + dragLen, cy, '#fb923c', '阻力 D');
      }

      // Stall warning overlay
      if (engine === 'schematic' && curAero.stalled) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
        ctx.fillRect(W - 210, 22, 188, 34);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(W - 210, 22, 188, 34);
        ctx.fillStyle = '#fca5a5';
        ctx.font = '700 13px system-ui, sans-serif';
        ctx.fillText(isTrainer ? '主翼失速示意' : '临界失速 · 上翼面气流分离', W - 198, 44);
      }
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [active, is3D]);

  return (
    <section className="play-experience" aria-labelledby="tunnel-title">
      <div className="play-heading">
        <div>
          <h2 id="tunnel-title">迷你风洞实验室</h2>
          <p>拖动迎角与风速，实时观察 2D 翼型绕流或 3D 整机烟流、翼尖涡旋与临界失速分离。</p>
        </div>
        <span className="play-caption">
          {is3D ? '三维风洞 · 含实测 CAD 航模' : engine === 'grid' ? '二维不可压缩流场 · 教学分辨率' : '定性教学演示'}
        </span>
      </div>

      <div className="preset-row" role="tablist" aria-label="风洞测试模式" style={{ marginBottom: '12px' }}>
        <button
          role="tab"
          aria-selected={is3D}
          className={is3D ? 'play-primary' : ''}
          style={{ whiteSpace: 'nowrap' }}
          onClick={() => setSubject('3d')}
        >
          3D 整机风洞
        </button>
        <button
          role="tab"
          aria-selected={subject === 'foil'}
          className={subject === 'foil' ? 'play-primary' : ''}
          style={{ whiteSpace: 'nowrap' }}
          onClick={() => setSubject('foil')}
        >
          2D 单翼型截面
        </button>
        <button
          role="tab"
          aria-selected={subject === 'trainer'}
          className={subject === 'trainer' ? 'play-primary' : ''}
          style={{ whiteSpace: 'nowrap' }}
          onClick={() => setSubject('trainer')}
        >
          2D 整机侧视
        </button>
      </div>

      {is3D ? (
        <WindTunnel3D
          active={active && is3D}
          aoa={aoa}
          speed={speed}
          running={running}
          showVectors={showVectors}
          onAoaChange={setAoa}
          onSpeedChange={setSpeed}
          onRunningChange={setRunning}
          onShowVectorsChange={setShowVectors}
          onReset={() => {
            setAoa(6);
            setSpeed(14);
            setShowVectors(true);
            setRunning(true);
          }}
        />
      ) : (
      <div className="play-layout">
        <div className="play-stage">
          <div className="tunnel-viewport-frame">
            <div className="tunnel-bezel-bar">
              <span className="tunnel-bezel-title">
                <span className="tunnel-bezel-dot" aria-hidden="true" />
                二维烟流观测窗 · {isTrainer ? '高翼练习机 · 整机侧视' : preset.name}
              </span>
              <span
                className={
                  'tunnel-bezel-status' +
                  (engine !== 'grid' && aero.stalled ? ' is-stall' : engine !== 'grid' && aero.nearStall ? ' is-warn' : '')
                }
              >
                {engine === 'grid'
                  ? '二维欧拉网格 · 烟雾'
                  : `${isTrainer ? '主翼：' : ''}${aero.stalled ? '失速分离' : aero.nearStall ? '接近临界迎角' : '附着层流'}`}
              </span>
            </div>
            <div className="tunnel-glass-bezel">
              <canvas
                ref={canvasRef}
                width={1520}
                height={760}
                className="flight-scene"
                style={{ width: '100%', height: 'auto', borderRadius: 0, display: 'block' }}
                aria-label={`风洞${engine === 'grid' ? '二维流场' : mode === 'smoke' ? '烟雾' : '烟线'}演示，${isTrainer ? '整机侧视，' : ''}当前迎角 ${aoa} 度，风速 ${speed} 米每秒`}
              />
            </div>
          </div>

          <div className="flight-stats tunnel-stats">
            <div>
              <span>{isTrainer ? '主翼参考 CL' : '估算升力系数 CL'}</span>
              <strong>{aero.cl.toFixed(2)}</strong>
            </div>
            <div>
              <span>{isTrainer ? '主翼参考 CD' : '估算阻力系数 CD'}</span>
              <strong>{aero.cd.toFixed(3)}</strong>
            </div>
            <div>
              <span>{isTrainer ? '主翼参考升阻比' : '升阻比 L / D'}</span>
              <strong>{aero.ld.toFixed(1)}</strong>
            </div>
            <div>
              <span>雷诺数 · 弦长 200 mm</span>
              <strong>{reynolds.toLocaleString('zh-CN')}</strong>
            </div>
            <div>
              <span>动压</span>
              <strong>{dynamicPressure.toFixed(1)} <small>Pa</small></strong>
            </div>
            <div>
              <span>{isTrainer ? '主翼参考升力 / 面积' : '估算升力 / 参考面积'}</span>
              <strong>{(dynamicPressure * aero.cl).toFixed(1)} <small>N/m²</small></strong>
            </div>
          </div>
        </div>

        <div className="play-controls">
          <label className="tool-field">测试对象
            <select value={subject} onChange={e => setSubject(e.target.value === 'trainer' ? 'trainer' : 'foil')}>
              <option value="foil">单翼型截面</option>
              <option value="trainer">高翼练习机（整机侧视）</option>
            </select>
          </label>
          {!isTrainer && (
          <label className="tool-field">
            测试翼型
            <select value={foilCode} onChange={e => setFoilCode(e.target.value)}>
              {customFoil && (
                <option value="custom">✨ 自定义拖拽：{customFoil.name}</option>
              )}
              {FOIL_PRESETS.map(f => (
                <option key={f.code} value={f.code}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          )}

          <label className="play-range">
            迎角（AoA） <output>{aoa > 0 ? `+${aoa}` : aoa}°</output>
            <input type="range" min="-8" max="22" step="0.5" value={aoa} onChange={e => setAoa(+e.target.value)} />
          </label>

          <label className="play-range">
            风洞风速 <output>{speed} m/s</output>
            <input type="range" min="6" max="28" step="1" value={speed} onChange={e => setSpeed(+e.target.value)} />
          </label>

          <label className="tool-field">流场模式
            <select value={engine} onChange={e => setEngine(e.target.value === 'grid' ? 'grid' : 'schematic')}>
              <option value="schematic">烟带示意</option>
              <option value="grid">二维网格求解</option>
            </select>
          </label>
          {engine === 'schematic' && <label className="tool-field">气流显示
            <select value={mode} onChange={e => setMode(e.target.value === 'lines' ? 'lines' : 'smoke')}>
              <option value="smoke">烟雾</option>
              <option value="lines">烟线</option>
            </select>
          </label>}
          <label className="check">
            <input type="checkbox" checked={showVectors} onChange={e => setShowVectors(e.target.checked)} />
            {isTrainer ? '显示主翼参考升阻力箭头' : '显示升力 / 阻力矢量箭头'}
          </label>

          <div className="play-actions">
            <button className="play-primary" onClick={() => setRunning(r => !r)}>
              {running ? <Pause size={16} /> : <Play size={16} />}
              {running ? '暂停烟流' : '继续烟流'}
            </button>
            <button
              onClick={() => {
                setAoa(6);
                setSpeed(14);
                setFoilCode('2412');
                setShowVectors(true);
                setRunning(true);
                setMode('smoke');
                setEngine('schematic');
              }}
              aria-label="重置风洞参数"
            >
              <RotateCcw size={16} />
            </button>
          </div>

          <p className="play-note">
            {engine === 'grid' ? '烟雾随欧拉网格速度移动。升阻力与雷诺数为独立参考，网格结果仅用于定性观察。' : isTrainer ? '二维整机绕流示意。系数与箭头按 NACA 2412 主翼估算，未计入机身、尾翼和螺旋桨的气动力。' : `示意临界迎角 ${preset.stallDeg}°。橙点表示示意分离位置，橙色烟流表示下游尾迹。`}
          </p>
        </div>
      </div>
      )}
    </section>
  );
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  label: string
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  if (Math.hypot(dx, dy) < 6) return;
  const ang = Math.atan2(dy, dx);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - 9 * Math.cos(ang - 0.45), y1 - 9 * Math.sin(ang - 0.45));
  ctx.lineTo(x1 - 9 * Math.cos(ang + 0.45), y1 - 9 * Math.sin(ang + 0.45));
  ctx.closePath();
  ctx.fill();
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText(label, x1 + 6, y1 + 4);
}
