import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Box, Download } from 'lucide-react';
import FilePicker from './FilePicker';
import Field from './NumberField';
import { listenToTool, saveFile } from './tool-utils';
import { naca4, parseDat, reynolds, ribs, layout, fitFoil, svgRibs, dxfRibs } from './foil-math';
import AirfoilSculptor from './AirfoilSculptor';
import {
  DEFAULT_MORPH_PARAMS,
  MORPH_BASELINES,
  analyzeAirfoilGeometry,
  buildMorphedAirfoil,
  computeAtmosphere,
} from './rc-physics';
import type { AirfoilMorphParams } from './rc-physics';
import type { Point, Rib, RibOptions } from './foil-math';

const WingRibs3D = lazy(() => import('./WingRibs3D'));

// Coordinates from the UIUC Airfoil Coordinates Database (Prof. Michael Selig, Univ. of Illinois)
const presets = [
  ['clarky', 'Clark Y（平底经典练习翼）'],
  ['e205', 'Eppler 205（常规低雷诺数翼）'],
  ['sd7037', 'SD7037（低雷诺数滑翔王者）'],
  ['mh32', 'MH32（高速热气流滑翔翼）'],
  ['ag24', 'AG24（Drela 轻量薄翼型）'],
];

export default function Airfoil() {
  const [mode, M] = useState('morph');
  const [morphParams, setMorphParams] = useState<AirfoilMorphParams>(DEFAULT_MORPH_PARAMS);
  const [code, C] = useState('2412');
  const [dat, D] = useState('');
  const [imported, I] = useState<Point[] | null>(null);
  const [error, E] = useState('');
  const [preset, P] = useState('clarky');
  const [presetsData, PD] = useState<Record<string, Point[]>>({});
  const [presetError, PE] = useState('');
  const [root, R] = useState('240');
  const [tip, T] = useState('160');
  const [semi, S] = useState('600');
  const [count, N] = useState('7');
  const [speed, V] = useState('12');
  const [tempC, setTempC] = useState('20');
  const [altM, setAltM] = useState('0');
  const [reChord, K] = useState('220');
  const [labels, L] = useState(false);
  const [holes, H] = useState(true);
  const [percent, PP] = useState('30');
  const [diameter, DD] = useState('6');
  const [previewMode, setPreviewMode] = useState<'2d' | '3d'>('3d');

  useEffect(
    () =>
      listenToTool('airfoil', d => {
        if (d.root) R(d.root);
        if (d.tip) T(d.tip);
        if (d.semi) S(d.semi);
        if (d.root) K(d.root);
        if (d.morphParams) {
          setMorphParams(d.morphParams);
          M('morph');
        }
      }),
    []
  );

  useEffect(() => {
    if (mode !== 'preset' || presetsData[preset]) return;
    const controller = new AbortController();
    PE('');
    fetch(`${import.meta.env.BASE_URL}media/${preset}.dat`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw Error();
        return response.text();
      })
      .then(text => parseDat(text))
      .then(points => PD(old => ({ ...old, [preset]: points })))
      .catch(() => {
        if (!controller.signal.aborted) PE('无法读取内置翼型，请重新选择。');
      });
    return () => controller.abort();
  }, [mode, preset, presetsData]);

  function parse(text: string) {
    try {
      I(parseDat(text));
      E('');
    } catch (e) {
      I(null);
      E((e as Error).message);
    }
  }

  const morphed = useMemo(() => buildMorphedAirfoil(morphParams, 72), [morphParams]);

  let points: Point[] | null = null;
  let msg = '';
  try {
    points =
      mode === 'morph'
        ? morphed.points
        : mode === 'naca'
          ? naca4(code)
          : mode === 'dat'
            ? imported
            : presetsData[preset] || null;
  } catch (e) {
    msg = (e as Error).message;
  }

  const morphBaseName = MORPH_BASELINES.find(b => b.id === morphParams.baseId)?.shortName || 'Custom';
  const name =
    mode === 'morph'
      ? `${morphBaseName} 拖拽定制翼`
      : mode === 'naca'
        ? 'NACA ' + code
        : mode === 'dat'
          ? '导入翼型'
          : presets.find(([id]) => id === preset)?.[1]?.split('（')[0] || preset;
  const fitted = points && fitFoil(points);
  const geomStats = useMemo(() => (points ? analyzeAirfoilGeometry(points) : null), [points]);

  const atm = computeAtmosphere(+tempC, +altM);
  const re = reynolds(+speed, +reChord, atm.nu);

  const options: RibOptions = { labels, hole: holes ? { percent: +percent, diameter: +diameter } : undefined };
  let ribset: Rib[] | null = null;
  let ribError = '';
  if (points) {
    try {
      ribset = ribs(points, +root, +tip, +semi, +count);
      if (holes) layout(ribset, options);
    } catch (e) {
      ribError = (e as Error).message;
    }
  }

  const reRegimeAdvice =
    re === null
      ? ''
      : re < 60000
        ? '低雷诺数临界区（Re < 60,000）：厚翼型易出现层流分离泡与升力突降，建议选用 AG24 / SD7037 / 8% 以下薄翼型。'
        : re < 150000
          ? '典型固定翼航模区间（60k–150k）：Clark Y、SD7037、Eppler 205 与 NACA 2412 表现稳健。'
          : '中高雷诺数区（Re ≥ 150k）：附面层转捩充分，传统 NACA 四位数与厚翼型均可获得高 C_Lmax。';

  return (
    <>
      <div className="tool-heading">
        <span>05 / AIRFOIL &amp; 3D RIBS</span>
        <h2>翼型拖拽塑形、实时升力与 3D 肋片生成</h2>
        <p>直接在常规翼型上拖动控制点拉出想要的剖面并实时解算整翼升力，同步生成 3D 半翼肋片骨架与毫米级激光切割 SVG / DXF R12 图纸。</p>
      </div>

      {mode === 'morph' && (
        <div className="tool-card" style={{ marginBottom: 18 }}>
          <AirfoilSculptor
            params={morphParams}
            onChange={setMorphParams}
            wingAreaDm2={Number((((+root + +tip) * 0.5 * (+semi * 2)) / 10000).toFixed(1)) || 24}
            aspectRatio={Number(((+semi * 2) / Math.max(40, (+root + +tip) * 0.5)).toFixed(2)) || 6}
            chordMm={(+root + +tip) * 0.5 || 200}
            auwG={780}
            spanMm={(+semi || 600) * 2}
            rootMm={+root || 200}
            tipMm={+tip || 200}
            defaultSpeedMs={+speed || 12}
            tempC={+tempC}
            altM={+altM}
          />
        </div>
      )}

      <div className="tool-columns">
        <div className="tool-card">
          <label className="tool-field">
            翼型来源
            <select value={mode} onChange={e => M(e.target.value)}>
              <option value="morph">✨ 在常规翼型上拖拽改形（实时算升力）</option>
              <option value="naca">NACA 四位数解析方程</option>
              <option value="preset">UIUC 经典实测翼型库</option>
              <option value="dat">导入 Selig DAT 坐标</option>
            </select>
          </label>
          {mode === 'naca' && (
            <label className="tool-field">
              NACA 四位编号（弯度-弯度位置-厚度）
              <input value={code} inputMode="numeric" maxLength={4} onChange={e => C(e.target.value)} />
            </label>
          )}
          {mode === 'preset' && (
            <label className="tool-field">
              UIUC 经典翼型
              <select
                value={preset}
                onChange={e => {
                  PE('');
                  P(e.target.value);
                }}
              >
                {presets.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {mode === 'dat' && (
            <>
              <label className="tool-field">
                导入 DAT 文件（最大 200KB）
                <FilePicker
                  accept=".dat,.txt"
                  onChange={async e => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      if (file.size > 200000) throw Error('文件超过 200KB。');
                      const text = await file.text();
                      D(text);
                      parse(text);
                    } catch (err) {
                      I(null);
                      E((err as Error).message);
                    }
                  }}
                />
              </label>
              <label className="tool-field">
                或粘贴归一化坐标
                <textarea value={dat} maxLength={200000} onChange={e => D(e.target.value)} />
              </label>
              <button onClick={() => parse(dat)}>解析 DAT</button>
              <p className="tool-note">格式为可选名称行，再按尾缘 → 前缘 → 尾缘顺序每行填写 x y。</p>
            </>
          )}
          {(msg || (mode === 'dat' && error) || (mode === 'preset' && presetError)) && (
            <p className="tool-error" role="alert">
              {msg || (mode === 'dat' ? error : presetError)}
            </p>
          )}

          {geomStats && (
            <div className="extra-metrics" style={{ marginTop: 14 }}>
              <div className="result">
                <span>最大相对厚度 t/c</span>
                <strong>{geomStats.maxThickPct.toFixed(1)}%</strong>
                <small>位于 {geomStats.maxThickPosPct.toFixed(0)}% 弦长处</small>
              </div>
              <div className="result">
                <span>最大相对弯度 m/c</span>
                <strong>{geomStats.maxCamberPct.toFixed(2)}%</strong>
                <small>位于 {geomStats.maxCamberPosPct.toFixed(0)}% 弦长处</small>
              </div>
              <div className="result">
                <span>理论零升迎角 α_L0</span>
                <strong>{geomStats.estZeroLiftDeg.toFixed(2)}°</strong>
                <small>薄翼理论中弧线积分</small>
              </div>
            </div>
          )}

          <div className="input-grid airfoil-fields">
            <Field label="根弦（mm）" value={root} set={R} min="0" max="3000" />
            <Field label="梢弦（mm）" value={tip} set={T} min="0" max="3000" />
            <Field label="半翼展（mm）" value={semi} set={S} min="0" max="20000" />
            <Field label="单侧肋片数（含根梢）" value={count} set={N} min="2" max="30" step="1" />
          </div>
        </div>

        <div className="tool-card foil-preview">
          <div className="foil-preview-head">
            <h3>翼型与半翼预览</h3>
            <div className="view-mode-switch" role="tablist" aria-label="翼型预览模式">
              <button type="button" role="tab" aria-selected={previewMode === '2d'} onClick={() => setPreviewMode('2d')}>
                2D 剖面
              </button>
              <button type="button" role="tab" aria-selected={previewMode === '3d'} onClick={() => setPreviewMode('3d')}>
                <Box size={14} />
                3D 半翼骨架
              </button>
            </div>
          </div>

          {previewMode === '3d' ? (
            ribset ? (
              <Suspense fallback={<div className="wing-3d-loading">正在加载 3D 机翼骨架预览…</div>}>
                <WingRibs3D ribs={ribset} name={name} hole={holes ? { percent: +percent, diameter: +diameter } : undefined} />
              </Suspense>
            ) : (
              <p className="tool-note">请先输入有效的翼型与根梢弦/半翼展参数以生成 3D 骨架。</p>
            )
          ) : fitted && points ? (
            <>
              <svg viewBox="0 0 800 270" role="img" aria-label="等比例翼型外轮廓">
                <line x1={fitted.chord[0][0]} y1={fitted.chord[0][1]} x2={fitted.chord[1][0]} y2={fitted.chord[1][1]} stroke="#9a8464" strokeDasharray="5 5" />
                <polygon points={fitted.points.map(p => p.join(',')).join(' ')} fill="rgba(138, 83, 30, 0.14)" stroke="#2b1d11" strokeWidth="2.2" />
              </svg>
              <div className="foil-meta">
                <span>
                  {name} · {points.length} 坐标点
                </span>
                <span>归一化弦长 1.0</span>
              </div>
              <button
                onClick={() =>
                  saveFile('airfoil.dat', name + '\n' + points!.map(p => p.map(v => v.toFixed(7)).join(' ')).join('\n'), 'text/plain')
                }
              >
                <Download size={16} />
                导出标准 DAT 坐标
              </button>
            </>
          ) : (
            <p className="tool-note">{mode === 'preset' && !presetError ? '正在读取 UIUC 预设…' : '输入有效翼型后显示预览。'}</p>
          )}

          <details className="eng-adv-drawer" style={{ marginTop: 18 }}>
            <summary>
              <span>标准大气雷诺数核算（当前 Re = {re === null ? '—' : Math.round(re).toLocaleString('zh-CN')}）</span>
            </summary>
            <div className="eng-adv-body">
              <div className="input-grid">
                <Field label="空速（m/s）" value={speed} set={V} min="0" />
                <Field label="参考弦长（mm）" value={reChord} set={K} min="0" />
                <Field label="气温（°C）" value={tempC} set={setTempC} />
                <Field label="海拔（m）" value={altM} set={setAltM} />
              </div>
              <div className="extra-actions" style={{ marginTop: 12, marginBottom: 8 }}>
                <button disabled={!Number.isFinite(+root) || +root <= 0 || +root > 3000} onClick={() => K(root)}>
                  采用根弦
                </button>
                <button disabled={!Number.isFinite(+tip) || +tip <= 0 || +tip > 3000} onClick={() => K(tip)}>
                  采用梢弦
                </button>
              </div>
              <p className="tool-note" style={{ marginTop: 6 }}>
                运动黏度 ν = {(atm.nu * 1e5).toFixed(3)}×10⁻⁵ m²/s（ρ = {atm.rho.toFixed(3)} kg/m³）。{reRegimeAdvice}
              </p>
            </div>
          </details>
        </div>
      </div>

      <div className="tool-card rib-output">
        <h3>激光切割肋片外轮廓导出</h3>
        <div className="rib-options">
          <label className="check">
            <input type="checkbox" checked={labels} onChange={e => L(e.target.checked)} />
            导出肋片编号
          </label>
          <label className="check">
            <input type="checkbox" checked={holes} onChange={e => H(e.target.checked)} />
            添加圆形主梁碳管孔
          </label>
        </div>
        {holes && (
          <div className="input-grid">
            <Field label="主梁孔位（弦长 %）" value={percent} set={PP} min="0" max="100" />
            <Field label="碳管外径（mm）" value={diameter} set={DD} min="0" />
          </div>
        )}
        {ribError && (
          <p className="tool-error" role="alert">
            {ribError}
          </p>
        )}
        {ribset && (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>编号</th>
                    <th>距翼根 / mm</th>
                    <th>弦长 / mm</th>
                  </tr>
                </thead>
                <tbody>
                  {ribset.map((r, i) => (
                    <tr key={i}>
                      <td>R{i + 1}</td>
                      <td>{r.station.toFixed(2)}</td>
                      <td>{r.chord.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="export-row">
              <button disabled={!!ribError} onClick={() => saveFile('rib-outlines.svg', svgRibs(ribset!, options))}>
                <Download size={16} />
                导出 SVG（mm）
              </button>
              <button disabled={!!ribError} onClick={() => saveFile('rib-outlines.dxf', dxfRibs(ribset!, options), 'application/dxf')}>
                <Download size={16} />
                导出 DXF R12（mm）
              </button>
            </div>
            <details className="eng-cite-drawer">
              <summary>翼型坐标与低雷诺数边界层文献出处（NACA Report 824 / UIUC / Carmichael）</summary>
              <p className="eng-cite">
                NACA 四位数解析方程与薄翼理论零升迎角积分依据 I. H. Abbott &amp; A. E. von Doenhoff, <em>Theory of Wing Sections</em> (NACA Report 824)；经典翼型坐标源自 UIUC Airfoil Coordinates Database (M. S. Selig, Univ. of Illinois)；低雷诺数层流分离泡临界区间参照 B. H. Carmichael, <em>Low Reynolds Number Airfoil Survey</em> (NASA CR-165803)。
              </p>
            </details>
          </>
        )}
      </div>
    </>
  );
}
