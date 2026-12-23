import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import Papa from 'papaparse';
import { Download } from 'lucide-react';
import FilePicker from './FilePicker';
import { saveFile } from './tool-utils';
import { REAL_POLAR_PRESETS } from './rc-physics';

const readoutNumber = new Intl.NumberFormat('zh-CN', {
  useGrouping: false,
  maximumFractionDigits: 4,
});

function parse(text: string) {
  if (text.length > 2_000_000) throw Error('CSV 超过 2MB，请缩小文件。');
  const data = Papa.parse<string[]>(text.trim().replace(/^\ufeff/, ''), { skipEmptyLines: 'greedy' });
  if (data.errors.length) throw Error('CSV 格式错误：' + data.errors[0].message);
  const [headers, ...rows] = data.data;
  if (!headers || headers.length < 2 || !rows.length || rows.length > 10000) {
    throw Error('需要表头、至少两列和 1–10000 条数据。');
  }
  if (rows.some(row => row.length !== headers.length)) throw Error('每行列数须与表头一致。');
  return { headers, rows };
}

function tick(value: number, range: number) {
  if (Math.abs(value) >= 1e10 || (value !== 0 && Math.abs(value) < 1e-9)) return value.toExponential(3);
  return value.toLocaleString('zh-CN', {
    maximumFractionDigits: Math.max(0, Math.min(12, 1 - Math.floor(Math.log10(range / 4)))),
  });
}

function domain(values: number[]) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min !== max) return [min, max];
  const margin = Math.max(1, Math.abs(min) * 0.05);
  return [min - margin, max + margin];
}

export default function Curve({ active = true }: { active?: boolean }) {
  const [presetId, setPresetId] = useState(REAL_POLAR_PRESETS[0].id);
  const [text, T] = useState(REAL_POLAR_PRESETS[0].csv);
  const [data, D] = useState<ReturnType<typeof parse> | null>(() => parse(REAL_POLAR_PRESETS[0].csv));
  const [error, E] = useState('');
  const [x, X] = useState(0);
  const [y, Y] = useState(1);
  const [divisor, B] = useState('');
  const [sorted, S] = useState(true);
  const [hover, H] = useState<number | null>(null);
  const [drawGen, setDrawGen] = useState(0);
  const svg = useRef<SVGSVGElement>(null);
  const polylineRef = useRef<SVGPolylineElement>(null);

  const points = useMemo(() => {
    const result: [number, number][] = [];
    for (const row of data?.rows || []) {
      const a = row[x]?.trim();
      const b = row[y]?.trim();
      const d = divisor === '' ? '1' : row[+divisor]?.trim();
      if (!a || !b || !d || ![+a, +b, +d].every(Number.isFinite) || +d === 0) continue;
      const value = +b / +d;
      if (Number.isFinite(value)) result.push([+a, value]);
    }
    return sorted ? result.sort((a, b) => a[0] - b[0]) : result;
  }, [data, x, y, divisor, sorted]);

  // Auto-extract aerodynamic peaks whenever alpha / CL / CD columns exist
  const aeroPeaks = useMemo(() => {
    if (!data) return null;
    const norm = data.headers.map(h => h.trim().toLowerCase());
    const iAlpha = norm.findIndex(h => h === 'alpha' || h === 'aoa' || h.includes('迎角'));
    const iCl = norm.findIndex(h => h === 'cl' || h.includes('升力'));
    const iCd = norm.findIndex(h => h === 'cd' || h.includes('阻力'));
    if (iCl < 0 || iCd < 0) return null;

    let clMax = -Infinity;
    let clMaxAlpha = '';
    let ldMax = -Infinity;
    let ldMaxAlpha = '';
    let cdMin = Infinity;
    let cdMinAlpha = '';

    for (const row of data.rows) {
      const cl = +row[iCl];
      const cd = +row[iCd];
      const al = iAlpha >= 0 ? row[iAlpha].trim() : '';
      if (!Number.isFinite(cl) || !Number.isFinite(cd) || cd <= 0) continue;
      if (cl > clMax) {
        clMax = cl;
        clMaxAlpha = al;
      }
      const ld = cl / cd;
      if (ld > ldMax) {
        ldMax = ld;
        ldMaxAlpha = al;
      }
      if (cd < cdMin) {
        cdMin = cd;
        cdMinAlpha = al;
      }
    }
    if (!Number.isFinite(clMax) || !Number.isFinite(ldMax)) return null;
    return { iAlpha, iCl, iCd, clMax, clMaxAlpha, ldMax, ldMaxAlpha, cdMin, cdMinAlpha };
  }, [data]);

  const [minX, maxX] = domain(points.map(p => p[0]));
  const [minY, maxY] = domain(points.map(p => p[1]));
  const dx = maxX - minX;
  const dy = maxY - minY;
  const valid = points.length > 0 && [dx, dy].every(n => Number.isFinite(n) && n > 0);
  const px = (v: number) => 75 + ((v - minX) / dx) * 650;
  const py = (v: number) => 350 - ((v - minY) / dy) * 295;
  const pointsAttr = useMemo(
    () => (valid ? points.map(([a, b]) => `${px(a)},${py(b)}`).join(' ') : ''),
    [points, valid, minX, dx, minY, dy]
  );
  const xLabel = data?.headers[x] || 'X';
  const yLabel = (data?.headers[y] || 'Y') + (divisor === '' ? '' : ' / ' + (data?.headers[+divisor] || '列 ' + (+divisor + 1)));
  const activePoint = hover !== null ? points[hover] : null;
  const activePreset = REAL_POLAR_PRESETS.find(p => p.id === presetId);

  useEffect(() => {
    const el = polylineRef.current;
    if (!active || !valid || !el) return;
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      el.style.transition = '';
      el.style.strokeDasharray = '';
      el.style.strokeDashoffset = '';
      return;
    }
    const len = el.getTotalLength();
    if (!Number.isFinite(len) || len <= 0) return;
    el.style.transition = 'none';
    el.style.strokeDasharray = `${len} ${len}`;
    el.style.strokeDashoffset = `${len}`;
    el.getBoundingClientRect();
    el.style.transition = 'stroke-dashoffset 520ms cubic-bezier(0.22, 1, 0.36, 1)';
    el.style.strokeDashoffset = '0';
    const timer = window.setTimeout(() => {
      if (polylineRef.current) {
        polylineRef.current.style.strokeDasharray = '';
        polylineRef.current.style.strokeDashoffset = '';
      }
    }, 560);
    return () => window.clearTimeout(timer);
  }, [pointsAttr, valid, active, drawGen]);

  function render(value: string, keepPreset = false) {
    H(null);
    if (!keepPreset) setPresetId('custom');
    try {
      D(parse(value));
      X(0);
      Y(1);
      B('');
      E('');
      setDrawGen(g => g + 1);
    } catch (err) {
      D(null);
      E((err as Error).message);
    }
  }

  function applyPolarPreset(id: string) {
    const found = REAL_POLAR_PRESETS.find(p => p.id === id);
    if (!found) return;
    setPresetId(id);
    T(found.csv);
    render(found.csv, true);
  }

  function track(event: PointerEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    if (p.x < 74 || p.x > 726 || p.y < 54 || p.y > 351) {
      H(null);
      return;
    }
    let nearest = 0;
    let best = Infinity;
    points.forEach(([a, b], i) => {
      const distance = (px(a) - p.x) ** 2 + (py(b) - p.y) ** 2;
      if (distance < best) {
        nearest = i;
        best = distance;
      }
    });
    H(nearest);
  }

  const columnOptions = data?.headers.map((h, i) => (
    <option value={i} key={i}>
      {h || '列 ' + (i + 1)}
    </option>
  ));

  return (
    <>
      <div className="tool-heading">
        <span>06 / AIRFOIL POLARS &amp; CSV</span>
        <h2>真实翼型极曲线与试验数据绘图</h2>
        <p>内置 4 套 Re = 100,000 低雷诺数真实翼型极曲线（XFOIL / UIUC），自动提取最大升力、最大升阻比与最小型阻，同时支持导入自定义风洞/XFOIL CSV。</p>
      </div>
      <div className="tool-columns">
        <div className="tool-card">
          <label className="tool-field" style={{ marginBottom: 12 }}>
            载入实测 / XFOIL 翼型极曲线预设
            <select value={presetId} onChange={e => (e.target.value === 'custom' ? setPresetId('custom') : applyPolarPreset(e.target.value))}>
              {REAL_POLAR_PRESETS.map(p => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
              <option value="custom">自定义上传 / 粘贴 CSV</option>
            </select>
          </label>
          {activePreset && <p className="tool-note" style={{ marginTop: -4, marginBottom: 12 }}>数据来源：{activePreset.source}</p>}

          <label className="tool-field">
            导入 CSV 文件（最大 2MB）
            <FilePicker
              accept=".csv,text/csv"
              onChange={async e => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  if (file.size > 2_000_000) throw Error('文件不能超过 2MB。');
                  const value = await file.text();
                  T(value);
                  render(value);
                } catch (err) {
                  E((err as Error).message);
                  D(null);
                }
              }}
            />
          </label>
          <label className="tool-field">
            或直接编辑 / 粘贴 CSV 数据
            <textarea value={text} onChange={e => T(e.target.value)} maxLength={2000000} />
          </label>
          <button onClick={() => render(text)}>解析并绘图</button>
          {error && (
            <p className="tool-error" role="alert">
              {error}
            </p>
          )}
          <p className="eng-cite">
            <strong>数据来源：</strong>
            内置极曲线来自 M. Drela (1989) MIT <em>XFOIL v6.99</em>（Re = 100,000，N_crit = 9 自由转捩）与 M. S. Selig et al. (1995), <em>Summary of Low-Speed Airfoil Data</em> (UIUC) 基准数据对照校准。
          </p>
        </div>

        <div className="tool-card plot-panel">
          {data ? (
            <>
              {aeroPeaks && (
                <>
                  <div className="extra-metrics" style={{ marginBottom: 14 }}>
                    <div className="result">
                      <span>最大升力系数 C_Lmax</span>
                      <strong>{aeroPeaks.clMax.toFixed(3)}</strong>
                      <small>{aeroPeaks.clMaxAlpha ? `临界迎角 α = ${aeroPeaks.clMaxAlpha}°` : '数据峰值'}</small>
                    </div>
                    <div className="result">
                      <span>最大升阻比 (L/D)_max</span>
                      <strong>{aeroPeaks.ldMax.toFixed(1)}</strong>
                      <small>{aeroPeaks.ldMaxAlpha ? `最佳巡航迎角 α = ${aeroPeaks.ldMaxAlpha}°` : 'CL/CD 峰值'}</small>
                    </div>
                    <div className="result">
                      <span>最小型阻 C_Dmin</span>
                      <strong>{aeroPeaks.cdMin.toFixed(4)}</strong>
                      <small>{aeroPeaks.cdMinAlpha ? `出现于 α = ${aeroPeaks.cdMinAlpha}°` : '阻力谷值'}</small>
                    </div>
                  </div>
                  <div className="extra-actions" style={{ marginBottom: 12 }}>
                    <button
                      type="button"
                      onClick={() => {
                        X(aeroPeaks.iAlpha >= 0 ? aeroPeaks.iAlpha : 0);
                        Y(aeroPeaks.iCl);
                        B('');
                        S(true);
                        H(null);
                      }}
                    >
                      升力曲线 CL-α
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        X(aeroPeaks.iAlpha >= 0 ? aeroPeaks.iAlpha : 0);
                        Y(aeroPeaks.iCl);
                        B(String(aeroPeaks.iCd));
                        S(true);
                        H(null);
                      }}
                    >
                      升阻比 (CL/CD)-α
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        X(aeroPeaks.iCd);
                        Y(aeroPeaks.iCl);
                        B('');
                        S(false);
                        H(null);
                      }}
                    >
                      标准极曲线 CL-CD
                    </button>
                  </div>
                </>
              )}

              <div className="input-grid">
                <label className="tool-field">
                  X 轴
                  <select
                    value={x}
                    onChange={e => {
                      X(+e.target.value);
                      H(null);
                    }}
                  >
                    {columnOptions}
                  </select>
                </label>
                <label className="tool-field">
                  Y 轴
                  <select
                    value={y}
                    onChange={e => {
                      Y(+e.target.value);
                      H(null);
                    }}
                  >
                    {columnOptions}
                  </select>
                </label>
                <label className="tool-field">
                  Y 轴分母
                  <select
                    value={divisor}
                    onChange={e => {
                      B(e.target.value);
                      H(null);
                    }}
                  >
                    <option value="">直接绘制 Y</option>
                    {columnOptions}
                  </select>
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={sorted}
                    onChange={e => {
                      S(e.target.checked);
                      H(null);
                    }}
                  />
                  按 X 从小到大连线
                </label>
              </div>
              {valid ? (
                <>
                  <svg
                    ref={svg}
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 800 430"
                    role="img"
                    aria-label={xLabel + ' 与 ' + yLabel + ' 曲线'}
                    onPointerMove={track}
                    onPointerDown={track}
                    onPointerLeave={() => H(null)}
                  >
                    <rect width="800" height="430" fill="#efe3c8" />
                    {Array.from({ length: 5 }, (_, i) => {
                      const a = minX + dx * (i / 4);
                      const b = minY + dy * (i / 4);
                      return (
                        <g key={i} fontSize="13" fill="#533c26">
                          <path d={`M75 ${py(b)}H725 M${px(a)} 55V350`} stroke="#cbb793" />
                          <text x="65" y={py(b) + 4} textAnchor="end">
                            {tick(b, dy)}
                          </text>
                          <text x={px(a)} y="375" textAnchor="middle">
                            {tick(a, dx)}
                          </text>
                        </g>
                      );
                    })}
                    <polyline
                      ref={polylineRef}
                      data-chart-line=""
                      points={pointsAttr}
                      fill="none"
                      stroke="#2b1d11"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {points.length < 300 &&
                      points.map(([a, b], i) => (
                        <circle
                          key={`${drawGen}-${x}-${y}-${divisor}-${i}`}
                          className="curve-point-dot"
                          style={{ animationDelay: `${Math.min(i * 35, 380)}ms` }}
                          cx={px(a)}
                          cy={py(b)}
                          r="3.2"
                          fill="#8a531e"
                        />
                      ))}
                    <text x="400" y="415" fill="#2b1d11" textAnchor="middle" fontSize="14">
                      {xLabel.slice(0, 60)}
                    </text>
                    <text x="20" y="200" fill="#2b1d11" fontSize="14" transform="rotate(-90 20 200)" textAnchor="middle">
                      {yLabel.slice(0, 32)}
                    </text>
                    {activePoint && (
                      <g data-chart-hover="" pointerEvents="none">
                        <path d={`M75 ${py(activePoint[1])}H725 M${px(activePoint[0])} 55V350`} stroke="#8a531e" strokeDasharray="4 4" />
                        <circle cx={px(activePoint[0])} cy={py(activePoint[1])} r="5" fill="#8a531e" />
                      </g>
                    )}
                  </svg>
                  <output className="curve-readout" aria-label="最近点读数">
                    {activePoint
                      ? xLabel + ': ' + readoutNumber.format(activePoint[0] || 0) + ' · ' + yLabel + ': ' + readoutNumber.format(activePoint[1] || 0)
                      : '将鼠标移至曲线查看任意数据点读数'}
                  </output>
                  <button
                    onClick={() => {
                      if (!svg.current) return;
                      const copy = svg.current.cloneNode(true) as SVGSVGElement;
                      copy.querySelector('[data-chart-hover]')?.remove();
                      const line = copy.querySelector('[data-chart-line]') as SVGElement | null;
                      if (line) line.removeAttribute('style');
                      saveFile('polar-curve.svg', new XMLSerializer().serializeToString(copy));
                    }}
                  >
                    <Download size={16} />
                    导出矢量 SVG
                  </button>
                </>
              ) : (
                <p className="tool-error">所选列没有可绘制的数据，或数值范围过大。</p>
              )}
              <p className="tool-note">
                有效数据点 {points.length} / {data.rows.length}。空值、非数值和零分母行已跳过。
              </p>
            </>
          ) : (
            <p className="tool-note">解析 CSV 后显示曲线。</p>
          )}
        </div>
      </div>
    </>
  );
}
