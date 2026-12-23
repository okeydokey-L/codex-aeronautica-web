import { useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { Download, RotateCcw, Sparkles, Wind } from 'lucide-react';
import { fmt, saveCustomTunnelFoil, saveFile } from './tool-utils';
import {
  MORPH_BASELINES,
  MORPH_STYLE_PRESETS,
  buildMorphedAirfoil,
  dragMorphHandle,
  solveCustomAirfoilLift,
} from './rc-physics';
import type { AirfoilMorphParams, CustomAirfoilAeroSolution, MorphBaseId } from './rc-physics';
import type { Point } from './foil-math';

interface AirfoilSculptorProps {
  params: AirfoilMorphParams;
  onChange: (next: AirfoilMorphParams) => void;
  wingAreaDm2: number;
  aspectRatio: number;
  chordMm: number;
  auwG: number;
  spanMm?: number;
  rootMm?: number;
  tipMm?: number;
  defaultSpeedMs?: number;
  tempC?: number;
  altM?: number;
  onSendToRibs?: (points: Point[], label: string) => void;
  compact?: boolean;
}

export default function AirfoilSculptor({
  params,
  onChange,
  wingAreaDm2,
  aspectRatio,
  chordMm,
  auwG,
  spanMm,
  rootMm,
  tipMm,
  defaultSpeedMs = 10,
  tempC = 20,
  altM = 0,
  onSendToRibs,
  compact = false,
}: AirfoilSculptorProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragging, setDragging] = useState<'upper' | 'lower' | 'aft' | null>(null);
  const [alphaDeg, setAlphaDeg] = useState(4.0);
  const [customSpeed, setCustomSpeed] = useState<number | null>(null);

  const speedMs = customSpeed ?? Math.max(4, Math.min(28, Number(defaultSpeedMs.toFixed(1)) || 10));

  const morphed = useMemo(() => buildMorphedAirfoil(params, 72), [params]);
  const aero: CustomAirfoilAeroSolution = useMemo(
    () =>
      solveCustomAirfoilLift({
        points: morphed.points,
        alphaDeg,
        speedMs,
        wingAreaDm2,
        aspectRatio,
        chordM: Math.max(0.05, chordMm / 1000),
        auwG,
        tempC,
        altitudeM: altM,
      }),
    [morphed.points, alphaDeg, speedMs, wingAreaDm2, aspectRatio, chordMm, auwG, tempC, altM]
  );

  // Coordinate mapping: normalized chord x in [0, 1], y in [-0.17, +0.23] -> SVG 680 x 256
  const W = 680;
  const H = 256;
  const x0 = 96;
  const chordPx = 516; // isotropic scale so airfoil thickness & camber are 1:1 true proportion!
  const yZero = 148;
  const toSvgX = (x: number) => x0 + x * chordPx;
  const toSvgY = (y: number) => yZero - y * chordPx;
  const fromSvgX = (sx: number) => (sx - x0) / chordPx;
  const fromSvgY = (sy: number) => (yZero - sy) / chordPx;

  const polyStr = (pts: Point[]) => pts.map(([x, y]) => `${toSvgX(x).toFixed(1)},${toSvgY(y).toFixed(1)}`).join(' ');
  const pathStr = (pts: Point[]) =>
    pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${toSvgX(x).toFixed(1)},${toSvgY(y).toFixed(1)}`).join(' ');

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!dragging || !svgRef.current) return;
    const ctm = svgRef.current.getScreenCTM();
    if (!ctm) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const nx = fromSvgX(pt.x);
    const ny = fromSvgY(pt.y);
    onChange(dragMorphHandle(params, dragging, nx, ny));
  };

  const stopDrag = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (dragging) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      setDragging(null);
    }
  };

  const baseMeta = MORPH_BASELINES.find(b => b.id === params.baseId) ?? MORPH_BASELINES[0];
  const isModified =
    Math.abs(params.upperDy) > 0.0005 || Math.abs(params.lowerDy) > 0.0005 || Math.abs(params.aftDy) > 0.0005;
  const customName = isModified ? `${baseMeta.shortName}-Custom` : baseMeta.shortName;

  // Lift arrow length scaled cleanly (clamped to canvas)
  const liftRatio = Math.max(-0.8, Math.min(1.85, aero.loadFactorG));
  const liftArrowLen = Math.round(liftRatio * 56);
  const acX = toSvgX(0.25);
  const acY = toSvgY(0.5 * (morphed.handles.upper.y * 0.6 + morphed.handles.lower.y * 0.4));

  // Mini CL-alpha chart helpers
  const pW = 240;
  const pH = 148;
  const pMinA = -6;
  const pMaxA = 18;
  const pMinCl = -0.5;
  const pMaxCl = 1.65;
  const pX = (a: number) => 34 + ((a - pMinA) / (pMaxA - pMinA)) * (pW - 46);
  const pY = (cl: number) => pH - 24 - ((Math.max(pMinCl, Math.min(pMaxCl, cl)) - pMinCl) / (pMaxCl - pMinCl)) * (pH - 38);
  const polarPath = aero.polar
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${pX(p.alpha).toFixed(1)},${pY(p.cl).toFixed(1)}`)
    .join(' ');

  return (
    <div className={'foil-sculptor' + (compact ? ' is-compact' : '')}>
      <div className="foil-sculptor-head">
        <div>
          <strong>
            <Sparkles size={15} /> 交互式翼型拖拽塑形与实时升力台架
          </strong>
          <span>在常规基准翼型上直接拖动控制点捏出目标剖面，实时积分计算升力、失速角与俯仰力矩</span>
        </div>
        <div className="foil-sculptor-presets">
          {MORPH_STYLE_PRESETS.map(pr => (
            <button
              key={pr.id}
              type="button"
              onClick={() => onChange({ ...params, ...pr.patch })}
            >
              {pr.id === 'reset' && <RotateCcw size={12} />} {pr.label}
            </button>
          ))}
        </div>
      </div>

      <div className="foil-sculptor-bar">
        <label className="foil-base-select">
          <span>基准常规翼型：</span>
          <select
            value={params.baseId}
            onChange={e =>
              onChange({
                ...params,
                baseId: e.target.value as MorphBaseId,
              })
            }
          >
            {MORPH_BASELINES.map(b => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </label>

        <div className="foil-sculptor-actions">
          <button
            type="button"
            onClick={() =>
              saveFile(
                `${customName.toLowerCase().replace(/\s+/g, '-')}.dat`,
                `${customName}\n` + morphed.points.map(p => `${p[0].toFixed(6)} ${p[1].toFixed(6)}`).join('\n'),
                'text/plain'
              )
            }
          >
            <Download size={13} /> 导出 .DAT 坐标
          </button>
          {onSendToRibs && (
            <button type="button" className="is-accent" onClick={() => onSendToRibs(morphed.points, customName)}>
              生成 3D 肋片与激光切割图 ↗
            </button>
          )}
          <button
            type="button"
            className="is-accent"
            onClick={() => {
              const effSpanMm =
                spanMm && spanMm > 0
                  ? spanMm
                  : Math.round(Math.sqrt(Math.max(0.5, aspectRatio * (wingAreaDm2 / 100))) * 1000);
              saveCustomTunnelFoil({
                name: customName,
                points: morphed.points,
                spanMm: effSpanMm,
                rootMm: rootMm && rootMm > 0 ? rootMm : chordMm,
                tipMm: tipMm && tipMm > 0 ? tipMm : chordMm,
                areaDm2: wingAreaDm2,
                massG: auwG,
                zeroLiftDeg: aero.alphaZeroLiftDeg,
                stallDeg: aero.alphaStallDeg,
                clMaxRef: aero.aeroOverride.clMaxRef ?? 1.25,
                cd0: aero.aeroOverride.cd0 ?? 0.02,
                oswaldE: aero.aeroOverride.oswaldE ?? 0.78,
                thicknessPct: aero.maxThickPct,
                camberPct: aero.maxCamberPct,
                updatedAt: Date.now(),
              });
            }}
          >
            <Wind size={13} /> 送入 3D 风洞试吹 ↗
          </button>
        </div>
      </div>

      {/* Interactive 1:1 True-Proportion Draggable Airfoil SVG */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className={'foil-sculptor-svg' + (dragging ? ' is-dragging' : '')}
        style={{ touchAction: 'none' }}
        role="img"
        aria-label="可拖拽控制点的常规翼型变形与升力矢量画布"
        onPointerMove={handlePointerMove}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
      >
        <defs>
          <pattern id="foilMorphGrid" width="25.8" height="25.8" patternUnits="userSpaceOnUse">
            <path d="M 25.8 0 L 0 0 0 25.8" fill="none" stroke="#d9c8a7" strokeWidth="0.65" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="#f2e6cc" />
        <rect width={W} height={H} fill="url(#foilMorphGrid)" opacity="0.72" />

        {/* Chord grid ticks: 0%, 25% (c/4), 50%, 75%, 100% */}
        {[0, 0.25, 0.5, 0.75, 1].map(f => (
          <g key={f}>
            <line x1={toSvgX(f)} y1="22" x2={toSvgX(f)} y2={H - 24} stroke="#cbb793" strokeDasharray={f === 0.25 ? '3 3' : '1 4'} />
            <text x={toSvgX(f)} y={H - 9} textAnchor="middle" fontSize="10" fill="#7c654b">
              {Math.round(f * 100)}%c
            </text>
          </g>
        ))}

        {/* Chord Reference Line */}
        <line x1={toSvgX(0) - 14} y1={yZero} x2={toSvgX(1) + 18} y2={yZero} stroke="#8a7456" strokeDasharray="5 4" strokeWidth="1.1" />

        {/* Incoming Freestream Wind Vectors tilted at AoA alpha */}
        <g transform={`translate(46, ${yZero}) rotate(${-alphaDeg})`}>
          {[-26, 0, 26].map(dy => (
            <g key={dy} transform={`translate(0, ${dy})`}>
              <line x1="-26" y1="0" x2="14" y2="0" stroke="#3f4a36" strokeWidth="1.5" />
              <polygon points="18,0 10,-4 10,4" fill="#3f4a36" />
            </g>
          ))}
          <text x="-4" y="-36" textAnchor="middle" fontSize="10" fill="#3f4a36" fontWeight="700">
            来流 α={alphaDeg > 0 ? `+${alphaDeg.toFixed(1)}` : alphaDeg.toFixed(1)}°
          </text>
        </g>

        {/* Ghost Original Baseline Contour for comparison */}
        <polygon
          points={polyStr(morphed.basePoints)}
          fill="none"
          stroke="#9c8665"
          strokeWidth="1.3"
          strokeDasharray="4 4"
        />

        {/* Morphed Airfoil Shape */}
        <polygon
          points={polyStr(morphed.points)}
          fill={aero.isStalled ? 'rgba(143, 46, 36, 0.16)' : 'rgba(138, 83, 30, 0.17)'}
          stroke="#2b1d11"
          strokeWidth="2.3"
        />

        {/* Mean Camber Line */}
        <path d={pathStr(morphed.camberLine)} fill="none" stroke="#8a531e" strokeWidth="1.3" strokeDasharray="4 3" />

        {/* Trailing-edge stall separation eddies if alpha > alpha_stall */}
        {aero.isStalled && (
          <g stroke="#8f2e24" fill="none" strokeWidth="1.3" opacity="0.8">
            <path d={`M ${toSvgX(0.55)} ${toSvgY(0.08)} C ${toSvgX(0.70)} ${toSvgY(0.16)}, ${toSvgX(0.88)} ${toSvgY(0.12)}, ${toSvgX(0.82)} ${toSvgY(0.06)}`} />
            <path d={`M ${toSvgX(0.75)} ${toSvgY(0.05)} C ${toSvgX(0.92)} ${toSvgY(0.13)}, ${toSvgX(1.06)} ${toSvgY(0.08)}, ${toSvgX(0.98)} ${toSvgY(0.02)}`} />
            <text x={toSvgX(0.78)} y={toSvgY(0.16)} fill="#8f2e24" stroke="none" fontSize="10.5" fontWeight="700">
              ⚠ 气流分离失速
            </text>
          </g>
        )}

        {/* Live Lift Force Vector at 25% Chord Aerodynamic Center */}
        {Math.abs(liftArrowLen) >= 4 && (
          <g pointerEvents="none">
            <line
              x1={acX}
              y1={acY}
              x2={acX}
              y2={acY - liftArrowLen}
              stroke={aero.isStalled ? '#8f2e24' : '#8a531e'}
              strokeWidth="2.8"
            />
            <polygon
              points={
                liftArrowLen >= 0
                  ? `${acX},${acY - liftArrowLen - 8} ${acX - 5.5},${acY - liftArrowLen + 2} ${acX + 5.5},${acY - liftArrowLen + 2}`
                  : `${acX},${acY - liftArrowLen + 8} ${acX - 5.5},${acY - liftArrowLen - 2} ${acX + 5.5},${acY - liftArrowLen - 2}`
              }
              fill={aero.isStalled ? '#8f2e24' : '#8a531e'}
            />
            <rect
              x={acX + 8}
              y={Math.max(10, Math.min(H - 42, acY - liftArrowLen - 10))}
              width="126"
              height="20"
              rx="2"
              fill="rgba(248, 239, 224, 0.94)"
              stroke={aero.isStalled ? '#8f2e24' : '#8a531e'}
              strokeWidth="1"
            />
            <text
              x={acX + 71}
              y={Math.max(24, Math.min(H - 28, acY - liftArrowLen + 4))}
              textAnchor="middle"
              fontSize="11"
              fontWeight="700"
              fill={aero.isStalled ? '#8f2e24' : '#8a531e'}
            >
              升力 {Math.round(aero.liftG)}g ({aero.loadFactorG.toFixed(2)}G)
            </text>
          </g>
        )}

        {/* Draggable Handle 1: Upper Surface Arch / Suction Peak */}
        <g
          className={'foil-drag-handle is-upper' + (dragging === 'upper' ? ' is-active' : '')}
          transform={`translate(${toSvgX(morphed.handles.upper.x)}, ${toSvgY(morphed.handles.upper.y)})`}
          onPointerDown={e => {
            e.stopPropagation();
            setDragging('upper');
            svgRef.current?.setPointerCapture(e.pointerId);
          }}
        >
          <circle r="24" fill="transparent" />
          <circle r="14" fill="rgba(138, 83, 30, 0.16)" />
          <circle r="7.5" fill="#8a531e" stroke="#faf2df" strokeWidth="2" />
          <text y="-16" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#8a531e">
            ① 拖上拱度
          </text>
        </g>

        {/* Draggable Handle 2: Lower Surface Belly / Undercamber */}
        <g
          className={'foil-drag-handle is-lower' + (dragging === 'lower' ? ' is-active' : '')}
          transform={`translate(${toSvgX(morphed.handles.lower.x)}, ${toSvgY(morphed.handles.lower.y)})`}
          onPointerDown={e => {
            e.stopPropagation();
            setDragging('lower');
            svgRef.current?.setPointerCapture(e.pointerId);
          }}
        >
          <circle r="24" fill="transparent" />
          <circle r="13" fill="rgba(43, 29, 17, 0.13)" />
          <circle r="7" fill="#2b1d11" stroke="#faf2df" strokeWidth="2" />
          <text y="22" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#2b1d11">
            ② 拖下腹/内凹
          </text>
        </g>

        {/* Draggable Handle 3: Trailing-Edge Flap / Reflex */}
        <g
          className={'foil-drag-handle is-aft' + (dragging === 'aft' ? ' is-active' : '')}
          transform={`translate(${toSvgX(morphed.handles.aft.x)}, ${toSvgY(morphed.handles.aft.y)})`}
          onPointerDown={e => {
            e.stopPropagation();
            setDragging('aft');
            svgRef.current?.setPointerCapture(e.pointerId);
          }}
        >
          <circle r="24" fill="transparent" />
          <circle r="13" fill="rgba(63, 74, 54, 0.15)" />
          <circle r="7" fill="#3f4a36" stroke="#faf2df" strokeWidth="2" />
          <text y="-15" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#3f4a36">
            ③ 后缘增升/反弯
          </text>
        </g>

        {/* Top-Right Legend */}
        <g fontSize="10" transform="translate(454, 18)" pointerEvents="none">
          <line x1="0" y1="-3" x2="14" y2="-3" stroke="#9c8665" strokeWidth="1.3" strokeDasharray="3 3" />
          <text x="18" y="0" fill="#6f573d">原基准翼型</text>
          <line x1="88" y1="-3" x2="102" y2="-3" stroke="#8a531e" strokeWidth="1.4" strokeDasharray="4 2" />
          <text x="106" y="0" fill="#8a531e">实时中弧线</text>
        </g>
      </svg>

      {/* Flight Condition Sliders: Angle of Attack & Airspeed */}
      <div className="foil-test-sliders">
        <div className="foil-slider-item">
          <div>
            <span>测试迎角 α：<strong>{alphaDeg > 0 ? `+${alphaDeg.toFixed(1)}` : alphaDeg.toFixed(1)}°</strong></span>
            <small>整翼失速 ≈ {aero.alphaStallDeg.toFixed(1)}°（2D剖面 {aero.alphaStall2dDeg.toFixed(1)}°）</small>
          </div>
          <input
            type="range"
            min="-4"
            max="18"
            step="0.5"
            value={alphaDeg}
            aria-label="测试飞行迎角"
            onChange={e => setAlphaDeg(Number(e.target.value))}
          />
        </div>

        <div className="foil-slider-item">
          <div>
            <span>测试空速 V：<strong>{speedMs.toFixed(1)} m/s</strong> ({(speedMs * 3.6).toFixed(0)} km/h)</span>
            <small>Re = {Math.round(aero.re).toLocaleString('zh-CN')}</small>
          </div>
          <input
            type="range"
            min="4"
            max="28"
            step="0.5"
            value={speedMs}
            aria-label="测试来流空速"
            onChange={e => setCustomSpeed(Number(e.target.value))}
          />
        </div>
      </div>

      {/* Live Lift Readout Grid + Mini CL(alpha) Curve */}
      <div className="foil-aero-dashboard">
        <div className="foil-aero-cards">
          <div className="foil-stat is-primary">
            <span>当前整翼产生升力 L</span>
            <strong>{Math.round(aero.liftG).toLocaleString('zh-CN')} g</strong>
            <small>
              {aero.liftN.toFixed(2)} N · 对比机重 ({Math.round(auwG)}g) ={' '}
              <b>{aero.loadFactorG.toFixed(2)} G</b>
              {aero.loadFactorG >= 1 ? '（可平飞/爬升）' : aero.levelSpeedAtAlphaMs ? `（需 ${aero.levelSpeedAtAlphaMs.toFixed(1)} m/s 平飞）` : '（正升力不足）'}
            </small>
          </div>

          <div className="foil-stat">
            <span>3D 整翼 C_L / 最大 C_Lmax</span>
            <strong>
              {aero.cl3d.toFixed(2)} <small>/ {aero.clMax3d.toFixed(2)}</small>
            </strong>
            <small>
              2D 剖面 C_l = {aero.cl2d.toFixed(2)}（max {aero.clMax2d.toFixed(2)}）· α_L0 = {aero.alphaZeroLiftDeg.toFixed(1)}°
            </small>
          </div>

          <div className="foil-stat">
            <span>纯机翼阻力 / 整机升阻比</span>
            <strong>
              {Math.round(aero.wingDragG)} g · {fmt(aero.ld)} : 1
            </strong>
            <small>
              含机身总阻 {Math.round(aero.dragG)}g（纯翼 L/D={fmt(aero.wingLd)}）· V_s={aero.stallSpeedMs.toFixed(1)} m/s
            </small>
          </div>

          <div className="foil-stat">
            <span>剖面几何与俯仰力矩 C_m</span>
            <strong>
              厚 {aero.maxThickPct.toFixed(1)}% · 弯 {aero.maxCamberPct.toFixed(1)}%
            </strong>
            <small>
              C_m(c/4) = {aero.cmQuarter >= 0 ? `+${aero.cmQuarter.toFixed(3)}` : aero.cmQuarter.toFixed(3)}
              {aero.cmQuarter > 0.005 ? '（正力矩自配平）' : '（常规低头力矩）'}
            </small>
          </div>
        </div>

        {/* Live Mini CL vs Alpha Polar Chart */}
        <div className="foil-mini-polar">
          <div className="foil-mini-polar-head">
            <span>实时升力曲线 C_L(α)</span>
            <span>AR={aspectRatio.toFixed(1)} · S={wingAreaDm2}dm²</span>
          </div>
          <svg viewBox={`0 0 ${pW} ${pH}`} role="img" aria-label="实时变形翼型的升力系数随迎角变化曲线">
            <rect width={pW} height={pH} fill="#f8efe0" />
            {[0, 0.5, 1.0, 1.5].map(v => (
              <g key={v} fontSize="9" fill="#7c654b">
                <line x1="34" y1={pY(v)} x2={pW - 12} y2={pY(v)} stroke={v === 0 ? '#b39e7c' : '#dfd0b4'} />
                <text x="30" y={pY(v) + 3} textAnchor="end">
                  {v.toFixed(1)}
                </text>
              </g>
            ))}
            {[-5, 0, 5, 10, 15].map(a => (
              <text key={a} x={pX(a)} y={pH - 8} textAnchor="middle" fontSize="9" fill="#7c654b">
                {a}°
              </text>
            ))}
            {/* Stall vertical line */}
            <line
              x1={pX(aero.alphaStallDeg)}
              y1="14"
              x2={pX(aero.alphaStallDeg)}
              y2={pH - 24}
              stroke="#8f2e24"
              strokeDasharray="2 3"
            />
            <path d={polarPath} fill="none" stroke="#2b1d11" strokeWidth="2" />
            {/* Current operating point */}
            <circle
              cx={pX(alphaDeg)}
              cy={pY(aero.cl3d)}
              r="4.5"
              fill={aero.isStalled ? '#8f2e24' : '#8a531e'}
              stroke="#faf2df"
              strokeWidth="1.5"
            />
          </svg>
        </div>
      </div>

      <div className={'eng-verdict ' + (aero.isStalled ? 'is-danger' : aero.loadFactorG < 0.85 ? 'is-warn' : 'is-ok')}>
        <strong>翼型气动诊断：{aero.characterTag}</strong>
        <span>{aero.advice}</span>
      </div>

      <details className="eng-cite-drawer">
        <summary>翼型参数化与薄翼积分出处（Hicks-Henne / Glauert / Hoerner）</summary>
        <p className="eng-cite">
          光滑控制点参数化采用 R. M. Hicks &amp; P. A. Henne, <em>Wing Design by Numerical Optimization</em> (AIAA Journal of Aircraft, 1978) 正弦凸起基函数；中弧线零升迎角与俯仰力矩采用 H. Glauert (1926) 薄翼傅里叶切比雪夫积分，结合 Helmbold 有限翼展斜率修正与 S. F. Hoerner (1965) 厚度型阻模型。
        </p>
      </details>
    </div>
  );
}
