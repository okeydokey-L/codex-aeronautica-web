import { ModuleNav, SiteFooter } from './SiteChrome';
import Field from './NumberField';
import { fmt, saveFile, listenToTool, saveCustomTunnelFoil, sendToTool } from './tool-utils';
import Curve from './Curve';
import Extras, { extraTabs } from './Extras';
import Airfoil from './Airfoil';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { m, useReducedMotion } from 'framer-motion';
import Papa from 'papaparse';
import {
  Calculator,
  Scale,
  LineChart,
  Plus,
  Trash2,
  Download,
  Plane,
  Crosshair,
  BatteryCharging,
  Box,
  Wind,
  Sparkles,
} from 'lucide-react';
import { wing, budget, Part } from './calculations';
import AirfoilSculptor from './AirfoilSculptor';
import {
  AIRFRAME_PRESETS,
  DEFAULT_MORPH_PARAMS,
  MORPH_BASELINES,
  RC_STANDARD_PARTS,
  WING_AERO_PROFILES,
  ZHANYI_KT_PARTS,
  buildMorphedAirfoil,
  computeFlightEnvelope,
  computeWingFlightPerformance,
  solveCustomAirfoilLift,
} from './rc-physics';
import type { AirfoilMorphParams, CustomWingAeroOverride } from './rc-physics';

const WingDesign3D = lazy(() => import('./WingDesign3D'));

type HighlightTarget = 'span' | 'root' | 'tip' | 'area' | null;

function FlightEnvelopeChart({
  spanM,
  areaM2,
  massG,
  macM,
  profileId,
  tempC,
  altM,
  stallSpeedMs,
  bestLdSpeedMs,
  cruiseSpeedMs,
  customAero,
}: {
  spanM: number;
  areaM2: number;
  massG: number;
  macM: number;
  profileId: string;
  tempC: number;
  altM: number;
  stallSpeedMs: number;
  bestLdSpeedMs: number;
  cruiseSpeedMs: number;
  customAero?: CustomWingAeroOverride;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const pts = useMemo(
    () => computeFlightEnvelope(spanM, areaM2, massG, macM, profileId, tempC, altM, customAero),
    [spanM, areaM2, massG, macM, profileId, tempC, altM, customAero]
  );

  if (pts.length < 2) return null;
  const vMin = pts[0].vMs;
  const vMax = pts[pts.length - 1].vMs;
  const maxDrag = Math.max(80, ...pts.map(p => p.dragG)) * 1.12;
  const maxPower = Math.max(40, ...pts.map(p => p.elecPowerW)) * 1.15;

  const W = 560;
  const H = 212;
  const padL = 48;
  const padR = 48;
  const px = (v: number) => padL + ((v - vMin) / Math.max(1, vMax - vMin)) * (W - padL - padR);
  const pyD = (g: number) => H - 34 - (Math.max(0, Math.min(maxDrag, g)) / maxDrag) * (H - 58);
  const pyP = (w: number) => H - 34 - (Math.max(0, Math.min(maxPower, w)) / maxPower) * (H - 58);

  const dTotPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${px(p.vMs).toFixed(1)},${pyD(p.dragG).toFixed(1)}`).join(' ');
  const dIndPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${px(p.vMs).toFixed(1)},${pyD(p.inducedG).toFixed(1)}`).join(' ');
  const pPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${px(p.vMs).toFixed(1)},${pyP(p.elecPowerW).toFixed(1)}`).join(' ');

  const active = hoverIdx !== null ? pts[hoverIdx] : null;

  return (
    <div className="eng-chart-card">
      <div className="eng-chart-head">
        <strong>空速—阻力与需用功率包线</strong>
        <span>
          失速 {stallSpeedMs.toFixed(1)} · 最佳滑翔 {bestLdSpeedMs.toFixed(1)} · 巡航 {cruiseSpeedMs.toFixed(1)} m/s
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="eng-chart-svg"
        role="img"
        aria-label="不同空速下的整机阻力与平飞需用功率曲线"
        onPointerMove={e => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * W;
          const v = vMin + ((relX - padL) / (W - padL - padR)) * (vMax - vMin);
          let best = 0;
          let bestD = Infinity;
          pts.forEach((p, idx) => {
            const dist = Math.abs(p.vMs - v);
            if (dist < bestD) {
              bestD = dist;
              best = idx;
            }
          });
          setHoverIdx(best);
        }}
        onPointerLeave={() => setHoverIdx(null)}
      >
        <rect width={W} height={H} fill="#f2e6cc" />
        {[0, 0.33, 0.67, 1].map(f => {
          const dg = maxDrag * f;
          const pw = maxPower * f;
          return (
            <g key={f} fontSize="9.5" fill="#6f573d">
              <line x1={padL} y1={pyD(dg)} x2={W - padR} y2={pyD(dg)} stroke="#d5c3a1" />
              <text x={padL - 5} y={pyD(dg) + 3} textAnchor="end">
                {Math.round(dg)}g
              </text>
              <text x={W - padR + 5} y={pyP(pw) + 3} textAnchor="start" fill="#8a531e">
                {Math.round(pw)}W
              </text>
            </g>
          );
        })}
        {[0, 0.25, 0.5, 0.75, 1].map(f => {
          const v = vMin + (vMax - vMin) * f;
          return (
            <text key={f} x={px(v)} y={H - 12} textAnchor="middle" fontSize="9.5" fill="#6f573d">
              {v.toFixed(0)} m/s
            </text>
          );
        })}

        {/* Key airspeed markers: Stall, Best L/D, Cruise */}
        {stallSpeedMs >= vMin && stallSpeedMs <= vMax && (
          <g>
            <line x1={px(stallSpeedMs)} y1="22" x2={px(stallSpeedMs)} y2={H - 34} stroke="#8f2e24" strokeDasharray="3 3" />
            <text x={px(stallSpeedMs) + 3} y="32" fontSize="9.5" fill="#8f2e24" fontWeight="600">
              V_s
            </text>
          </g>
        )}
        {bestLdSpeedMs >= vMin && bestLdSpeedMs <= vMax && (
          <g>
            <line x1={px(bestLdSpeedMs)} y1="22" x2={px(bestLdSpeedMs)} y2={H - 34} stroke="#3f4a36" strokeDasharray="3 3" />
            <text x={px(bestLdSpeedMs) + 3} y="32" fontSize="9.5" fill="#3f4a36" fontWeight="600">
              L/Dmax
            </text>
          </g>
        )}
        {cruiseSpeedMs >= vMin && cruiseSpeedMs <= vMax && (
          <g>
            <line x1={px(cruiseSpeedMs)} y1="22" x2={px(cruiseSpeedMs)} y2={H - 34} stroke="#8a531e" strokeDasharray="2 3" />
            <text x={px(cruiseSpeedMs) + 3} y="44" fontSize="9.5" fill="#8a531e" fontWeight="600">
              巡航
            </text>
          </g>
        )}

        <path d={dIndPath} fill="none" stroke="#8f7a5b" strokeWidth="1.2" strokeDasharray="4 3" />
        <path d={dTotPath} fill="none" stroke="#2b1d11" strokeWidth="2.1" />
        <path d={pPath} fill="none" stroke="#8a531e" strokeWidth="2.1" />

        {active && (
          <g pointerEvents="none">
            <line x1={px(active.vMs)} y1="22" x2={px(active.vMs)} y2={H - 34} stroke="#8a531e" strokeDasharray="3 3" />
            <circle cx={px(active.vMs)} cy={pyD(active.dragG)} r="4" fill="#2b1d11" />
            <circle cx={px(active.vMs)} cy={pyP(active.elecPowerW)} r="4" fill="#8a531e" />
          </g>
        )}

        <g fontSize="10" transform={`translate(${padL + 4}, 14)`}>
          <line x1="0" y1="-3" x2="12" y2="-3" stroke="#2b1d11" strokeWidth="2" />
          <text x="16" y="0" fill="#2b1d11" fontWeight="600">总阻力 D(V)</text>
          <line x1="94" y1="-3" x2="106" y2="-3" stroke="#8f7a5b" strokeWidth="1.4" strokeDasharray="3 2" />
          <text x="110" y="0" fill="#6f573d">诱导阻力</text>
          <line x1="170" y1="-3" x2="182" y2="-3" stroke="#8a531e" strokeWidth="2" />
          <text x="186" y="0" fill="#8a531e" fontWeight="600">需用电功率 P(V)</text>
        </g>
      </svg>

      <div className="eng-chart-readout">
        {active
          ? `空速 ${active.vMs.toFixed(1)} m/s (${(active.vMs * 3.6).toFixed(0)} km/h) · 总阻力 ${Math.round(active.dragG)}g（诱导 ${Math.round(active.inducedG)}g + 废阻 ${Math.round(active.parasiticG)}g）· 需用电功率 ${Math.round(active.elecPowerW)}W · C_L=${active.cl.toFixed(2)}`
          : '在曲线上移动鼠标，读取任意空速下的诱导阻力、废阻与平飞电功率'}
      </div>
    </div>
  );
}

function Parameters() {
  const [presetId, setPresetId] = useState('zhanyi-kt-kfm2');
  const [span, S] = useState('1497');
  const [area, A] = useState('32.9');
  const [mass, M] = useState('780');
  const [root, R] = useState('220');
  const [tip, T] = useState('220');
  const [profileId, setProfileId] = useState('kt-kfm2');
  const [morphParams, setMorphParams] = useState<AirfoilMorphParams>(DEFAULT_MORPH_PARAMS);
  const [tempC, setTempC] = useState('20');
  const [altM, setAltM] = useState('0');
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [activeParam, setActiveParam] = useState<HighlightTarget>(null);
  const pulseTimer = useRef<number | null>(null);

  const pulseParam = (target: HighlightTarget) => {
    setActiveParam(target);
    if (pulseTimer.current !== null) window.clearTimeout(pulseTimer.current);
    if (target) {
      pulseTimer.current = window.setTimeout(() => setActiveParam(null), 700);
    }
  };

  useEffect(() => {
    return () => {
      if (pulseTimer.current !== null) window.clearTimeout(pulseTimer.current);
    };
  }, []);

  useEffect(() => listenToTool('parameters', d => d.mass && M(d.mass)), []);

  const applyPreset = (id: string) => {
    const p = AIRFRAME_PRESETS.find(x => x.id === id);
    if (!p) return;
    setPresetId(id);
    S(p.span);
    A(p.area);
    M(p.mass);
    R(p.root);
    T(p.tip);
    setProfileId(p.profileId);
  };

  const setSpan = (v: string) => {
    setPresetId('custom');
    S(v);
    pulseParam('span');
  };
  const setArea = (v: string) => {
    setPresetId('custom');
    A(v);
    pulseParam('area');
  };
  const setRoot = (v: string) => {
    setPresetId('custom');
    R(v);
    pulseParam('root');
  };
  const setTip = (v: string) => {
    setPresetId('custom');
    T(v);
    pulseParam('tip');
  };

  const r = wing(+span / 1000, +area / 100, +mass, +root / 1000, +tip / 1000);
  const isCustomMorph = profileId === 'custom-morph';
  const morphedGeom = useMemo(
    () => (isCustomMorph ? buildMorphedAirfoil(morphParams, 72) : null),
    [isCustomMorph, morphParams]
  );
  const customAeroResult = useMemo(() => {
    if (!isCustomMorph || !morphedGeom || !r) return null;
    return solveCustomAirfoilLift({
      points: morphedGeom.points,
      alphaDeg: 4,
      speedMs: 10,
      wingAreaDm2: +area,
      aspectRatio: r.aspect,
      chordM: r.mac,
      auwG: +mass,
      tempC: +tempC,
      altitudeM: +altM,
    });
  }, [isCustomMorph, morphedGeom, r, area, mass, tempC, altM]);
  const customAero = customAeroResult?.aeroOverride;

  const perf = r
    ? computeWingFlightPerformance(+span / 1000, +area / 100, +mass, r.mac, profileId, +tempC, +altM, customAero)
    : null;
  const tipHalf = r ? Math.min(75, (+tip / +span) * 210) : 28;
  const rootHalf = r ? Math.min(85, (+root / +span) * 210) : 42;
  const activeProfile = WING_AERO_PROFILES.find(p => p.id === profileId) ?? WING_AERO_PROFILES[0];

  return (
    <>
      <div className="tool-heading">
        <span>01 / AIRFRAME &amp; FLIGHT PERFORMANCE</span>
        <h2>机翼几何与飞行性能计算</h2>
        <p>结合 ISA 标准大气、低雷诺数有限翼展极曲线与 WCL 立方翼载，从尺寸与重量直接算出失速速度、巡航雷诺数与平飞需用功率。</p>
      </div>

      {/* Interactive Custom Airfoil Drag-Morph & Lift Banner / Studio */}
      {isCustomMorph ? (
        <div className="tool-card" style={{ marginBottom: 18 }}>
          <AirfoilSculptor
            params={morphParams}
            onChange={setMorphParams}
            wingAreaDm2={+area > 0 ? +area : 32.9}
            aspectRatio={r ? r.aspect : 6.8}
            chordMm={r ? r.mac * 1000 : +root || 220}
            auwG={+mass > 0 ? +mass : 780}
            spanMm={+span > 0 ? +span : 1497}
            rootMm={+root > 0 ? +root : 220}
            tipMm={+tip > 0 ? +tip : 220}
            defaultSpeedMs={perf ? perf.cruiseSpeedMs : 10}
            tempC={+tempC}
            altM={+altM}
            onSendToRibs={() =>
              sendToTool('airfoil', {
                root,
                tip,
                semi: String(+span / 2),
                morphParams,
              })
            }
          />
        </div>
      ) : (
        <div className="foil-morph-banner">
          <div>
            <strong>
              <Sparkles size={15} /> 自定义翼型拖拽改形与升力计算
            </strong>
            <span>不用从零重画：直接在 NACA 2412 / Clark Y / SD7037 常规翼型上拖点拉出想要的拱度、内凹或反弯，实时算出整翼升力并与 3D 机翼联动。</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setPresetId('custom');
              setProfileId('custom-morph');
            }}
          >
            <Sparkles size={14} /> 开启拖拽自定义翼型
          </button>
        </div>
      )}

      <div className="tool-columns">
        <div className="tool-card parameter-input">
          <div className="panel-title">
            <h3>机型预设与输入</h3>
            <span>实时联动</span>
          </div>

          <label className="tool-field" style={{ marginBottom: 14 }}>
            套用真实航模参考机型
            <select value={presetId} onChange={e => (e.target.value === 'custom' ? setPresetId('custom') : applyPreset(e.target.value))}>
              {AIRFRAME_PRESETS.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="custom">自定义机身与机翼参数</option>
            </select>
          </label>

          <div className="input-grid">
            <div className="field-wrap" onFocusCapture={() => pulseParam('span')}>
              <Field label="翼展（mm）" value={span} set={setSpan} />
            </div>
            <div onFocusCapture={() => pulseParam('area')}>
              <Field label="实际机翼面积（dm²）" value={area} set={setArea} />
              <button
                className="area-fill"
                disabled={!wing(+span / 1000, 1, 1, +root / 1000, +tip / 1000)}
                onClick={() => {
                  const geometry = wing(+span / 1000, 1, 1, +root / 1000, +tip / 1000);
                  if (geometry) setArea((geometry.trapezoid * 100).toFixed(1));
                }}
              >
                采用梯形估算面积
              </button>
            </div>
            <Field label="起飞重量（g）" value={mass} set={v => { setPresetId('custom'); M(v); }} />
            <div className="field-wrap" onFocusCapture={() => pulseParam('root')}>
              <Field label="根弦长（mm）" value={root} set={setRoot} />
            </div>
            <div className="field-wrap" onFocusCapture={() => pulseParam('tip')}>
              <Field label="梢弦长（mm）" value={tip} set={setTip} />
            </div>
            <label className="tool-field" style={{ gridColumn: '1 / -1' }}>
              翼型气动类别
              <select value={profileId} onChange={e => setProfileId(e.target.value)}>
                {WING_AERO_PROFILES.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <details className="eng-adv-drawer">
            <summary>
              <span>场地大气环境修正（当前 {tempC || '20'}°C · 海拔 {altM || '0'} m）</span>
            </summary>
            <div className="eng-adv-body">
              <div className="input-grid">
                <Field label="场地气温（°C）" value={tempC} set={setTempC} />
                <Field label="场地海拔（m）" value={altM} set={setAltM} />
              </div>
            </div>
          </details>

          <p className="tool-note">{activeProfile.note}</p>

          <div className="extra-actions">
            <button
              disabled={!r}
              onClick={() =>
                sendToTool('airfoil', {
                  root,
                  tip,
                  semi: String(+span / 2),
                  ...(isCustomMorph ? { morphParams } : {}),
                })
              }
            >
              带入翼型与肋片
            </button>
            <button
              disabled={!r}
              onClick={() =>
                r &&
                sendToTool('cg', {
                  chord: (r.mac * 1000).toFixed(1),
                  area,
                  ar: r.aspect.toFixed(2),
                  layout: profileId === 'flying-wing' ? 'flying-wing' : 'conventional',
                })
              }
            >
              带入重心与静稳
            </button>
            <button
              disabled={!r}
              onClick={() =>
                r &&
                sendToTool('battery', {
                  mass,
                  area,
                  ar: r.aspect.toFixed(2),
                  profileId,
                })
              }
            >
              带入动力匹配
            </button>
            <a
              className="tool-link-btn"
              href="#play/tunnel"
              onClick={e => {
                if (isCustomMorph && morphedGeom && customAeroResult) {
                  e.preventDefault();
                  const baseMeta = MORPH_BASELINES.find(b => b.id === morphParams.baseId) ?? MORPH_BASELINES[0];
                  const isMod =
                    Math.abs(morphParams.upperDy) > 0.0005 ||
                    Math.abs(morphParams.lowerDy) > 0.0005 ||
                    Math.abs(morphParams.aftDy) > 0.0005;
                  saveCustomTunnelFoil({
                    name: isMod ? `${baseMeta.shortName}-Custom` : baseMeta.shortName,
                    points: morphedGeom.points,
                    spanMm: +span > 0 ? +span : 1497,
                    rootMm: +root > 0 ? +root : 220,
                    tipMm: +tip > 0 ? +tip : 220,
                    areaDm2: +area > 0 ? +area : 32.9,
                    massG: +mass > 0 ? +mass : 780,
                    zeroLiftDeg: customAeroResult.alphaZeroLiftDeg,
                    stallDeg: customAeroResult.alphaStallDeg,
                    clMaxRef: customAeroResult.aeroOverride.clMaxRef ?? 1.25,
                    cd0: customAeroResult.aeroOverride.cd0 ?? 0.02,
                    oswaldE: customAeroResult.aeroOverride.oswaldE ?? 0.78,
                    thicknessPct: customAeroResult.maxThickPct,
                    camberPct: customAeroResult.maxCamberPct,
                    updatedAt: Date.now(),
                  });
                }
              }}
            >
              <Wind size={14} /> 去 3D 迷你风洞试吹 ↗
            </a>
          </div>
        </div>

        <div className="tool-card results" aria-live="polite">
          {r && perf ? (
            <>
              <div className="panel-title">
                <h3>实时 3D 机翼与飞行包线</h3>
                <div className="wing-view-switch" role="group" aria-label="切换 3D 与 2D 视图">
                  <button type="button" className={viewMode === '3d' ? 'is-on' : ''} onClick={() => setViewMode('3d')}>
                    <Box size={13} /> 3D 实时机翼
                  </button>
                  <button type="button" className={viewMode === '2d' ? 'is-on' : ''} onClick={() => setViewMode('2d')}>
                    2D 工程平面
                  </button>
                </div>
              </div>

              {viewMode === '3d' ? (
                <Suspense fallback={<div className="wing-3d-fallback">正在加载参数化 3D 机翼工作室...</div>}>
                  <WingDesign3D
                    spanMm={+span}
                    rootMm={+root}
                    tipMm={+tip}
                    macMm={r.mac * 1000}
                    macYMm={r.macY * 1000}
                    profileId={profileId}
                    cruiseSpeedMs={perf.cruiseSpeedMs}
                    stallSpeedMs={perf.stallSpeedMs}
                    activeParam={activeParam}
                    customPoints={morphedGeom ? morphedGeom.points : undefined}
                  />
                </Suspense>
              ) : (
                <svg className="wing-plan" viewBox="0 0 560 194" role="img" aria-label="按翼展与根梢弦比例绘制的机翼平面">
                  <path
                    className={'wing-plan-shape' + (activeParam === 'area' ? ' is-active' : '')}
                    d={`M70 ${95 - tipHalf} L280 ${95 - rootHalf} L490 ${95 - tipHalf} V${95 + tipHalf} L280 ${95 + rootHalf} L70 ${95 + tipHalf} Z`}
                  />
                  <path d="M280 14V170 M54 95H506" stroke="#b39e7c" strokeDasharray="4 5" />
                  <g className={'wing-seg' + (activeParam === 'root' ? ' is-active' : '')}>
                    <line x1="280" y1={95 - rootHalf} x2="280" y2={95 + rootHalf} />
                    <line x1="274" y1={95 - rootHalf} x2="286" y2={95 - rootHalf} />
                    <line x1="274" y1={95 + rootHalf} x2="286" y2={95 + rootHalf} />
                    <text className="wing-seg-label" x="291" y={Math.max(24, 95 - rootHalf + 12)} fontSize="11">
                      根弦 {root}
                    </text>
                  </g>
                  <g className={'wing-seg' + (activeParam === 'tip' ? ' is-active' : '')}>
                    <line x1="70" y1={95 - tipHalf} x2="70" y2={95 + tipHalf} />
                    <line x1="490" y1={95 - tipHalf} x2="490" y2={95 + tipHalf} />
                    <text className="wing-seg-label" x="498" y={99} fontSize="11">
                      梢弦 {tip}
                    </text>
                  </g>
                  <g className={'wing-span-seg' + (activeParam === 'span' ? ' is-active' : '')}>
                    <path d="M70 155V168H490V155" fill="none" />
                    <text x="280" y="188" textAnchor="middle" fontSize="12">
                      翼展 {span} mm
                    </text>
                  </g>
                </svg>
              )}

              <div className={'eng-verdict ' + (r.wcl > 14 ? 'is-warn' : 'is-ok')}>
                <strong>
                  操控分级：{perf.wclGrade}（WCL = {fmt(r.wcl)} g/dm³ ≈ {fmt(r.wcl / 1.00115)} oz/ft³ · 翼载 {fmt(r.loading)} g/dm²）
                </strong>
                <span>{perf.wclAdvice}</span>
                {perf.reWarning && <span>{perf.reWarning}</span>}
              </div>

              <div className="eng-primary-band">
                <Result
                  label="失速速度 V_s（最低平飞边界）"
                  value={`${fmt(perf.stallSpeedMs)} m/s`}
                  formula={`约 ${fmt(perf.stallSpeedMs * 3.6)} km/h · 建议进近着陆 ${fmt(perf.approachSpeedMs)} m/s`}
                />
                <Result
                  label="推荐巡航速度"
                  value={`${fmt(perf.cruiseSpeedMs)} m/s`}
                  formula={`约 ${fmt(perf.cruiseSpeedMs * 3.6)} km/h（室外抗风约 1.65 × V_s）`}
                />
              </div>

              <FlightEnvelopeChart
                spanM={+span / 1000}
                areaM2={+area / 100}
                massG={+mass}
                macM={r.mac}
                profileId={profileId}
                tempC={+tempC}
                altM={+altM}
                stallSpeedMs={perf.stallSpeedMs}
                bestLdSpeedMs={perf.bestLdSpeedMs}
                cruiseSpeedMs={perf.cruiseSpeedMs}
                customAero={customAero}
              />

              <div className="results-grid" style={{ marginTop: 14 }}>
                <Result
                  label="巡航雷诺数 Re"
                  value={Math.round(perf.cruiseRe).toLocaleString('zh-CN')}
                  formula={`按 MAC = ${fmt(r.mac * 1000)} mm，ν = ${(perf.nu * 1e5).toFixed(2)}×10⁻⁵ m²/s`}
                />
                <Result
                  label="平飞电功率估算"
                  value={`${Math.round(perf.levelPowerW)} W`}
                  formula={`巡航阻力 ${Math.round(perf.levelDragG)} g · 最低留空约 ${Math.round(perf.minPowerW)} W`}
                />
                <Result
                  label="理论最大滑翔比"
                  value={`${fmt(perf.bestLd)} : 1`}
                  formula={`最佳滑翔速 ${fmt(perf.bestLdSpeedMs)} m/s · 展弦比 AR = ${fmt(r.aspect)}`}
                />
                <Result
                  label="平均气动弦 MAC"
                  value={fmt(r.mac * 1000) + ' mm'}
                  formula={`距翼根 ${fmt(r.macY * 1000)} mm · 梢根比 λ = ${fmt(r.taper)}`}
                />
              </div>

              <details className="eng-cite-drawer">
                <summary>理论模型与气动文献出处（ISO 2533 / Raymer / UIUC 实测）</summary>
                <p className="eng-cite">
                  大气密度与运动黏度采用 ISO 2533:1975 标准大气与 W. Sutherland (1893) 黏度方程；失速速度、诱导阻力与最佳滑翔比依据 D. P. Raymer, <em>Aircraft Design: A Conceptual Approach</em> (AIAA)；低雷诺数 Re 尺度修正与 WCL 分级参照 M. S. Selig et al. (UIUC) 与 M. Simons, <em>Model Aircraft Aerodynamics</em>。
                </p>
              </details>
            </>
          ) : (
            <p className="tool-error">请将尺寸与重量填为大于 0 的有限数值。</p>
          )}
        </div>
      </div>
    </>
  );
}

function Result({ label, value, formula }: { label: string; value: string; formula: string }) {
  const prevValue = useRef(value);
  const [pulseCount, setPulseCount] = useState(0);

  useEffect(() => {
    if (prevValue.current !== value) {
      prevValue.current = value;
      setPulseCount(c => c + 1);
    }
  }, [value]);

  return (
    <div className="result">
      <span>{label}</span>
      <strong key={pulseCount} className={pulseCount > 0 ? 'metric-value is-updated' : 'metric-value'}>
        {value}
      </strong>
      <small>{formula}</small>
    </div>
  );
}

function Weight() {
  const [parts, P] = useState<Part[]>(ZHANYI_KT_PARTS);
  const [limit, L] = useState('900');
  const [message, Q] = useState('');
  const r = budget(parts, +limit);
  const update = (id: string, key: keyof Part, v: string) =>
    P(parts.map(p => (p.id === id ? { ...p, [key]: v } : p)));

  useEffect(() => {
    try {
      const saved = localStorage.getItem('aeroclub-weight-v1');
      if (saved) {
        const d = JSON.parse(saved);
        if (
          Array.isArray(d.parts) &&
          d.parts.length <= 200 &&
          d.parts.every(
            (p: Part) =>
              typeof p.id === 'string' &&
              typeof p.name === 'string' &&
              typeof p.mass === 'string' &&
              typeof p.count === 'string'
          ) &&
          typeof d.limit === 'string'
        ) {
          P(d.parts);
          L(d.limit);
          Q('已恢复此浏览器保存的配重清单。');
        }
      }
    } catch {
      Q('无法读取本地预算，可继续计算。');
    }
  }, []);

  const batteryMass = parts
    .filter(p => /电池|lipo|lihv|18650|21700/i.test(p.name))
    .reduce((s, p) => s + (+p.mass || 0) * (+p.count || 0), 0);
  const batRatio = r && r.total > 0 ? (batteryMass / r.total) * 100 : 0;

  return (
    <>
      <div className="tool-heading">
        <span>04 / WEIGHT BUDGET</span>
        <h2>整机实测配重清单</h2>
        <p>内置社团 KT-KFm2 实测拆件单重与常用市售航模标准件，实时核算空重/电池配比，并一键同步起飞重量至气动与动力工具。</p>
      </div>
      <div className="tool-card">
        <div className="budget-actions">
          <Field label="目标限重（g）" value={limit} set={L} />
          <button
            onClick={() => {
              if (parts.length >= 200) return;
              P([
                ...parts,
                { id: crypto.randomUUID?.() || Date.now().toString(), name: '新零件', mass: '0', count: '1' },
              ]);
            }}
          >
            <Plus size={16} />
            添加空白行
          </button>
          <button
            onClick={() => {
              P(ZHANYI_KT_PARTS.map(x => ({ ...x })));
              L('900');
              Q('已载入展翼 KT-KFm2 1497mm 实测拆件重量清单（约 780g）。');
            }}
          >
            载入展翼 KT-KFm2 实测表
          </button>
          <button
            onClick={() => {
              try {
                localStorage.setItem('aeroclub-weight-v1', JSON.stringify({ parts, limit }));
                Q('已保存到当前浏览器。');
              } catch {
                Q('保存失败：浏览器存储不可用。');
              }
            }}
          >
            保存到本机
          </button>
          <button
            disabled={!r || r.total <= 0}
            onClick={() => {
              if (!r) return;
              sendToTool('parameters', { mass: String(Math.round(r.total)) });
            }}
          >
            带入气动参数
          </button>
          <button
            disabled={!r || r.total <= 0}
            onClick={() => {
              if (!r) return;
              sendToTool('battery', { mass: String(Math.round(r.total)) });
            }}
          >
            带入动力匹配
          </button>
          <button
            disabled={!r}
            onClick={() =>
              saveFile(
                '重量预算.csv',
                '\ufeff' +
                  Papa.unparse(
                    {
                      fields: ['部件', '单重(g)', '数量', '小计(g)'],
                      data: parts.map(p => [p.name, +p.mass, +p.count, +p.mass * +p.count]),
                    },
                    { escapeFormulae: true }
                  ),
                'text/csv;charset=utf-8'
              )
            }
          >
            <Download size={16} />
            导出 CSV
          </button>
        </div>

        <div className="eng-quick-parts">
          <span>快速添加实测标准件：</span>
          <div>
            {RC_STANDARD_PARTS.map(item => (
              <button
                key={item.name}
                type="button"
                className="eng-chip"
                onClick={() => {
                  if (parts.length >= 200) return;
                  P([
                    ...parts,
                    { id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`, name: item.name, mass: item.mass, count: item.count },
                  ]);
                }}
              >
                + {item.name}（{item.mass}g）
              </button>
            ))}
          </div>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>部件名称</th>
                <th>单重 / g</th>
                <th>数量</th>
                <th>小计 / g</th>
                <th>占比</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {parts.map(p => {
                const sub = p.mass !== '' && p.count !== '' && Number.isFinite(+p.mass * +p.count) ? +p.mass * +p.count : null;
                return (
                  <tr key={p.id}>
                    <td>
                      <input
                        aria-label="部件名称"
                        maxLength={100}
                        value={p.name}
                        onChange={e => update(p.id, 'name', e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={p.name + '单重'}
                        type="number"
                        min="0"
                        value={p.mass}
                        onChange={e => update(p.id, 'mass', e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={p.name + '数量'}
                        type="number"
                        min="1"
                        step="1"
                        value={p.count}
                        onChange={e => update(p.id, 'count', e.target.value)}
                      />
                    </td>
                    <td>{sub !== null ? fmt(sub) : '—'}</td>
                    <td>{sub !== null && r && r.total > 0 ? fmt((sub / r.total) * 100) + '%' : '—'}</td>
                    <td>
                      <button aria-label={'删除' + p.name} onClick={() => P(parts.filter(x => x.id !== p.id))}>
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {r ? (
          <div className="budget-summary" aria-live="polite">
            <Result label="起飞总重 AUW" value={fmt(r.total) + ' g'} formula="单重 × 数量逐项累加" />
            <Result
              label={r.remaining < 0 ? '已超目标限重' : '剩余配重余量'}
              value={fmt(Math.abs(r.remaining)) + ' g'}
              formula={'限重使用率 ' + fmt(r.percent) + '%'}
            />
            <Result
              label="电池重量占比"
              value={batteryMass > 0 ? fmt(batRatio) + ' %' : '未识别电池项'}
              formula={
                batteryMass > 0
                  ? batRatio > 36
                    ? '电池偏重（典型常规固定翼 18%–32%），注意翼载'
                    : batRatio < 15
                      ? '电池偏轻，续航可能较短'
                      : '处于常规电动固定翼健康区间（18%–32%）'
                  : '部件名含「电池/LiPo」时自动核算'
              }
            />
            <div className={'weight-meter ' + (r.remaining < 0 ? 'over' : '')}>
              <div style={{ width: Math.min(r.percent, 100) + '%' }} />
            </div>
          </div>
        ) : (
          <p className="tool-error">限重必须大于 0，单重不能为负，数量必须是正整数；请勿留空。</p>
        )}
        <p className="tool-note" role="status">
          {message || '标准件单重来源于社团电子秤实测与厂家公开规格；不同品牌线长与胶量会有 ±10% 差异。'}
        </p>
      </div>
    </>
  );
}

export default function Tools() {
  const [tab, T] = useState(() => location.hash.split('/')[1] || 'parameters');
  const reduced = useReducedMotion();

  useEffect(() => {
    const change = () => {
      const id = location.hash.split('/')[1] || 'parameters';
      if (['parameters', 'weight', 'curve', 'airfoil', ...extraTabs.map(t => t[0])].includes(id)) T(id);
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);

  return (
    <div className="tool-app">
      <ModuleNav section="tools" />
      <main>
        <div className="workspace-top">
          <div>
            <span className="workspace-label">设计工作台</span>
            <h1>把想法变成真实飞行参数。</h1>
          </div>
          <p>
            气动、动力、静稳与翼肋导出联动核算。
            <br />
            每项模型均标明航空理论与实测出处。
          </p>
        </div>
        <div className="tool-tabs" role="tablist" aria-label="计算工具">
          {[
            ['parameters', '气动与翼面', Calculator],
            ['battery', '动力与续航', BatteryCharging],
            ['cg', '重心与静稳', Crosshair],
            ['weight', '重量预算', Scale],
            ['airfoil', '翼型与肋片', Plane],
            ['curve', '极曲线对照', LineChart],
          ].map(([id, label, Icon]) => {
            const selected = tab === id;
            return (
              <button
                key={id as string}
                role="tab"
                id={'tab-' + id}
                aria-controls="tool-panel"
                aria-selected={selected}
                onClick={() => {
                  T(id as string);
                  location.hash = '#tools/' + id;
                }}
              >
                {selected && (
                  <m.span
                    layoutId={reduced ? undefined : 'tool-tab-indicator'}
                    className="tool-tab-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    aria-hidden="true"
                  />
                )}
                <span className="tool-tab-content">
                  {typeof Icon !== 'string' && <Icon size={17} />} {label as string}
                </span>
              </button>
            );
          })}
        </div>
        <section className="tool-body" id="tool-panel" role="tabpanel" aria-labelledby={'tab-' + tab}>
          <div hidden={tab !== 'parameters'}>
            <Parameters />
          </div>
          <div hidden={tab !== 'weight'}>
            <Weight />
          </div>
          <div hidden={tab !== 'curve'}>
            <Curve active={tab === 'curve'} />
          </div>
          <div hidden={tab !== 'airfoil'}>
            <Airfoil />
          </div>
          <Extras tab={tab} />
        </section>
      </main>
      <SiteFooter className="tool-footer" note="基于公开航空理论与低雷诺数实测模型初算，首飞前请结合静力测试与实机配平复核。" />
    </div>
  );
}
