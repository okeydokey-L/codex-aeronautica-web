import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import Field from './NumberField';
import { fmt, listenToTool } from './tool-utils';
import {
  BATTERY_CHEMISTRIES,
  MOTOR_PROP_PRESETS,
  WING_AERO_PROFILES,
  computePropulsion,
  computeStaticStability,
  computeThrustDragMatch,
} from './rc-physics';
import type { BatteryChemistry } from './rc-physics';
import type { Dispatch, SetStateAction } from 'react';

type Save = <T>(key: string, initial: T, validate: (x: unknown) => x is T) => [T, Dispatch<SetStateAction<T>>, string];
const positive = (v: string) => v.trim() !== '' && Number.isFinite(+v) && +v > 0;
const finite = (v: string) => v.trim() !== '' && Number.isFinite(+v);

type Part = { id: string; name: string; mass: string; x: string };
type CGData = {
  rows: Part[];
  datum: string;
  chord: string;
  layout: 'conventional' | 'flying-wing';
  wingAreaDm2: string;
  wingAr: string;
  tailAreaDm2: string;
  tailArmMm: string;
};

const initialCG: CGData = {
  rows: [
    { id: 'motor', name: '电机+桨+电调', mass: '95', x: '45' },
    { id: 'battery', name: '3S 1800mAh 电池', mass: '148', x: '205' },
    { id: 'wing', name: '主翼与碳管主梁', mass: '267', x: '285' },
    { id: 'fuse', name: '机身、舵机与尾翼', mass: '270', x: '375' },
  ],
  datum: '200',
  chord: '220',
  layout: 'conventional',
  wingAreaDm2: '32.9',
  wingAr: '6.8',
  tailAreaDm2: '6.2',
  tailArmMm: '520',
};

const initialFlyingWingCG: CGData = {
  rows: [
    { id: 'fpv', name: '机头设备与飞控', mass: '65', x: '45' },
    { id: 'battery', name: '3S 1500mAh 电池', mass: '135', x: '85' },
    { id: 'wing', name: '后掠主翼与碳管', mass: '260', x: '160' },
    { id: 'motor', name: '尾部后推电机+桨', mass: '90', x: '255' },
  ],
  datum: '105',
  chord: '220',
  layout: 'flying-wing',
  wingAreaDm2: '19.8',
  wingAr: '4.1',
  tailAreaDm2: '0',
  tailArmMm: '0',
};

function validCG(x: unknown): x is CGData {
  const d = x as Partial<CGData> | null;
  return (
    !!d &&
    typeof d.datum === 'string' &&
    typeof d.chord === 'string' &&
    Array.isArray(d.rows) &&
    d.rows.length <= 200 &&
    d.rows.every(r => !!r && [r.id, r.name, r.mass, r.x].every(v => typeof v === 'string')) &&
    new Set(d.rows.map(r => r.id)).size === d.rows.length
  );
}

/**
 * Interactive Top-Down Aircraft Blueprint + Side Pitch-Balance Gauge:
 * Drag any component block directly along the fuselage rail to trim CG live!
 */
function InteractiveCGBlueprint({
  rows,
  datum,
  chord,
  cg,
  npPct,
  staticMarginPct,
  layout,
  tailAreaDm2,
  wingAreaDm2,
  tailArmMm,
  selectedId,
  onSelectPart,
  onDragPart,
}: {
  rows: Part[];
  datum: number;
  chord: number;
  cg: number;
  npPct: number | null;
  staticMarginPct: number | null;
  layout: 'conventional' | 'flying-wing';
  tailAreaDm2: number;
  wingAreaDm2: number;
  tailArmMm: number;
  selectedId: string;
  onSelectPart: (id: string) => void;
  onDragPart: (id: string, nextXmm: number) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const end = datum + chord;
  const tailX25 = layout === 'conventional' ? datum + 0.25 * chord + Math.max(chord * 1.1, tailArmMm || chord * 2.2) : end;
  const tailChord = layout === 'conventional' ? chord * Math.max(0.32, Math.min(0.68, Math.sqrt(tailAreaDm2 / Math.max(1, wingAreaDm2)) * 1.15)) : 0;
  const npX = npPct !== null ? datum + (npPct / 100) * chord : null;

  // Swept flying-wing planform geometry anchored to MAC (datum = 0% MAC, end = 100% MAC)
  const fwRootLE = datum - chord * 0.48;
  const fwRootTE = fwRootLE + chord * 1.24;
  const fwTipLE = datum + chord * 0.65;
  const fwTipTE = fwTipLE + chord * 0.72;

  const allX =
    layout === 'flying-wing'
      ? [
          fwRootLE - chord * 0.14,
          fwTipTE + chord * 0.32,
          datum,
          end,
          cg,
          ...rows.map(r => +r.x),
          ...(npX !== null ? [npX] : []),
        ]
      : [
          0,
          datum - chord * 0.45,
          end + chord * 0.25,
          tailX25 + tailChord * 0.85,
          cg,
          ...rows.map(r => +r.x),
          ...(npX !== null ? [npX] : []),
        ];
  const minX = Math.min(...allX);
  const maxX = Math.max(...allX);
  const spanX = Math.max(100, maxX - minX);

  const padL = 44;
  const padR = 44;
  const plotW = 680 - padL - padR;
  const px = (mm: number) => padL + ((mm - minX) / spanX) * plotW;
  const mmFromSvgX = (svgX: number) => minX + ((svgX - padL) / plotW) * spanX;

  const safeLo =
    layout === 'flying-wing'
      ? 0.15
      : npPct !== null
        ? Math.max(0.15, (npPct - 15) / 100)
        : 0.25;
  const safeHi =
    layout === 'flying-wing'
      ? 0.20
      : npPct !== null
        ? Math.max(safeLo + 0.04, (npPct - 8) / 100)
        : 0.33;

  const cy = 128;
  const wingHalfPx = layout === 'flying-wing' ? 92 : 96;
  const tailHalfPx = Math.max(28, Math.min(62, wingHalfPx * Math.sqrt(Math.max(0.08, tailAreaDm2 / Math.max(1, wingAreaDm2))) * 0.92));

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!draggingId || !svgRef.current) return;
    const ctm = svgRef.current.getScreenCTM();
    if (!ctm) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const clampedMm = Math.round(Math.max(minX - 40, Math.min(maxX + 40, mmFromSvgX(pt.x))));
    onDragPart(draggingId, clampedMm);
  };

  const stopDrag = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (draggingId) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      setDraggingId(null);
    }
  };

  // Pitch balance tilt angle for visual feedback: optimal SM ~11% => level 0°; too nose-heavy (>16%) => nose down; unstable (<4%) => nose up!
  const targetSm = layout === 'flying-wing' ? 7.5 : 11.5;
  const pitchTiltDeg =
    staticMarginPct === null
      ? 0
      : Math.max(-18, Math.min(20, (targetSm - staticMarginPct) * 1.15));

  return (
    <div className="cg-blueprint-wrap">
      <div className="cg-blueprint-head">
        <span>交互式俯视配平蓝图 — 直接左右拖拽机身中的「电池 / 部件」滑块调整重心</span>
        <span className="cg-pitch-badge">
          俯仰配平姿态：
          <strong>
            {staticMarginPct !== null && staticMarginPct < 5
              ? '偏尾重（易抬头失稳）'
              : staticMarginPct !== null && staticMarginPct > 18
                ? '偏头重（机头下沉）'
                : '均衡稳态'}
          </strong>
        </span>
      </div>

      <svg
        ref={svgRef}
        className={'cg-blueprint-svg' + (draggingId ? ' is-dragging' : '')}
        style={{ touchAction: 'none' }}
        viewBox="0 0 680 264"
        role="img"
        aria-label="可拖拽部件的飞机俯视重心与中性点工程蓝图"
        onPointerMove={handlePointerMove}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
      >
        {/* Subtle parchment grid & flying-wing clip path */}
        <defs>
          <pattern id="cgGrid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#d9c8a7" strokeWidth="0.6" />
          </pattern>
          {layout === 'flying-wing' && (
            <clipPath id="cgFlyingWingClip">
              <path
                d={`M ${px(fwRootLE)} ${cy}
                    Q ${px(fwRootLE + chord * 0.08)} ${cy - 14}, ${px(fwRootLE + chord * 0.22)} ${cy - 22}
                    L ${px(fwTipLE)} ${cy - wingHalfPx}
                    L ${px(fwTipTE)} ${cy - wingHalfPx}
                    L ${px(fwRootTE)} ${cy - 18}
                    L ${px(fwRootTE)} ${cy + 18}
                    L ${px(fwTipTE)} ${cy + wingHalfPx}
                    L ${px(fwTipLE)} ${cy + wingHalfPx}
                    L ${px(fwRootLE + chord * 0.22)} ${cy + 22}
                    Q ${px(fwRootLE + chord * 0.08)} ${cy + 14}, ${px(fwRootLE)} ${cy} Z`}
              />
            </clipPath>
          )}
        </defs>
        <rect width="680" height="264" fill="#f2e6cc" />
        <rect width="680" height="264" fill="url(#cgGrid)" opacity="0.65" />

        {/* Aircraft Planform Silhouette */}
        {layout === 'flying-wing' ? (
          <g>
            {/* Swept Tailless Flying-Wing Planform */}
            <path
              d={`M ${px(fwRootLE)} ${cy}
                  Q ${px(fwRootLE + chord * 0.08)} ${cy - 14}, ${px(fwRootLE + chord * 0.22)} ${cy - 22}
                  L ${px(fwTipLE)} ${cy - wingHalfPx}
                  L ${px(fwTipTE)} ${cy - wingHalfPx}
                  L ${px(fwRootTE)} ${cy - 18}
                  L ${px(fwRootTE)} ${cy + 18}
                  L ${px(fwTipTE)} ${cy + wingHalfPx}
                  L ${px(fwTipLE)} ${cy + wingHalfPx}
                  L ${px(fwRootLE + chord * 0.22)} ${cy + 22}
                  Q ${px(fwRootLE + chord * 0.08)} ${cy + 14}, ${px(fwRootLE)} ${cy} Z`}
              fill="rgba(185, 163, 125, 0.30)"
              stroke="#5c442c"
              strokeWidth="1.6"
            />
            {/* Central Equipment Bay Pod */}
            <path
              d={`M ${px(fwRootLE + chord * 0.06)} ${cy}
                  Q ${px(fwRootLE + chord * 0.18)} ${cy - 16}, ${px(fwRootLE + chord * 0.45)} ${cy - 16}
                  L ${px(fwRootTE - chord * 0.04)} ${cy - 13}
                  L ${px(fwRootTE - chord * 0.04)} ${cy + 13}
                  L ${px(fwRootLE + chord * 0.45)} ${cy + 16}
                  Q ${px(fwRootLE + chord * 0.18)} ${cy + 16}, ${px(fwRootLE + chord * 0.06)} ${cy} Z`}
              fill="rgba(243, 232, 207, 0.72)"
              stroke="#8a7456"
              strokeWidth="1.1"
              strokeDasharray="3 3"
            />
            {/* Wingtip Winglets (Vertical Stabilizer Endplates) */}
            <line x1={px(fwTipLE)} y1={cy - wingHalfPx} x2={px(fwTipTE)} y2={cy - wingHalfPx} stroke="#3f4a36" strokeWidth="3.2" />
            <line x1={px(fwTipLE)} y1={cy + wingHalfPx} x2={px(fwTipTE)} y2={cy + wingHalfPx} stroke="#3f4a36" strokeWidth="3.2" />
            {/* Elevon Hinge Lines */}
            <line
              x1={px(fwRootTE + (fwTipTE - fwRootTE) * 0.18 - chord * 0.16)}
              y1={cy - 18 - (wingHalfPx - 18) * 0.18}
              x2={px(fwTipTE - chord * 0.14)}
              y2={cy - wingHalfPx + 6}
              stroke="#7c654b"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <line
              x1={px(fwRootTE + (fwTipTE - fwRootTE) * 0.18 - chord * 0.16)}
              y1={cy + 18 + (wingHalfPx - 18) * 0.18}
              x2={px(fwTipTE - chord * 0.14)}
              y2={cy + wingHalfPx - 6}
              stroke="#7c654b"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            {/* Rear Pusher Propeller Disc */}
            <line x1={px(fwRootTE + chord * 0.04)} y1={cy - 22} x2={px(fwRootTE + chord * 0.04)} y2={cy + 22} stroke="#2b1d11" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        ) : (
          <g>
            {/* Main Wing */}
            <path
              d={`M ${px(datum)} ${cy - wingHalfPx}
                  L ${px(end)} ${cy - wingHalfPx}
                  L ${px(end)} ${cy + wingHalfPx}
                  L ${px(datum)} ${cy + wingHalfPx} Z`}
              fill="rgba(185, 163, 125, 0.28)"
              stroke="#5c442c"
              strokeWidth="1.5"
            />
            {/* Fuselage */}
            <path
              d={`M ${px(Math.min(0, datum - chord * 0.55))} ${cy - 12}
                  L ${px(end)} ${cy - 14}
                  L ${px(tailX25 + tailChord * 0.65)} ${cy - 6}
                  L ${px(tailX25 + tailChord * 0.65)} ${cy + 6}
                  L ${px(end)} ${cy + 14}
                  L ${px(Math.min(0, datum - chord * 0.55))} ${cy + 12} Z`}
              fill="rgba(243, 232, 207, 0.9)"
              stroke="#5c442c"
              strokeWidth="1.3"
            />
            {/* Horizontal Stabilizer (scales dynamically with S_t and L_t!) */}
            <rect
              x={px(tailX25 - tailChord * 0.25)}
              y={cy - tailHalfPx}
              width={Math.max(12, px(tailX25 + tailChord * 0.75) - px(tailX25 - tailChord * 0.25))}
              height={tailHalfPx * 2}
              fill="rgba(185, 163, 125, 0.34)"
              stroke="#5c442c"
              strokeWidth="1.3"
            />
            <text x={px(tailX25 + tailChord * 0.25)} y={cy - tailHalfPx - 6} textAnchor="middle" fill="#6f573d" fontSize="10.5">
              平尾 S_t ({tailAreaDm2} dm²)
            </text>
          </g>
        )}

        {/* Safe Static Margin Band on Wing (clipped neatly inside swept wing for flying-wing) */}
        <rect
          x={px(datum + safeLo * chord)}
          y={cy - wingHalfPx + 2}
          width={Math.max(4, px(datum + safeHi * chord) - px(datum + safeLo * chord))}
          height={wingHalfPx * 2 - 4}
          fill="#3f4a36"
          opacity="0.28"
          clipPath={layout === 'flying-wing' ? 'url(#cgFlyingWingClip)' : undefined}
        />
        <text
          x={0.5 * (px(datum + safeLo * chord) + px(datum + safeHi * chord))}
          y={cy - wingHalfPx - 6}
          textAnchor="middle"
          fill="#3f4a36"
          fontSize="10.5"
          fontWeight="600"
        >
          安全静稳带
        </text>

        {/* Red Dashed Neutral Point (NP) Line */}
        {npX !== null && (
          <g>
            <line
              x1={px(npX)}
              y1={cy - wingHalfPx - 4}
              x2={px(npX)}
              y2={cy + wingHalfPx + 14}
              stroke="#8f2e24"
              strokeWidth="1.8"
              strokeDasharray="4 3"
            />
            <text x={px(npX)} y={cy + wingHalfPx + 26} textAnchor="middle" fill="#8f2e24" fontSize="11" fontWeight="700">
              中性点 NP ({fmt(npPct!)}%)
            </text>
          </g>
        )}

        {/* Fuselage Datum Rail */}
        <line x1={padL - 8} y1={cy} x2={680 - padR + 8} y2={cy} stroke="#8a7456" strokeDasharray="3 4" />
        <text x={padL - 4} y={cy - 18} fill="#7c654b" fontSize="10.5">
          ← 机头
        </text>
        <text x={680 - padR + 4} y={cy - 18} textAnchor="end" fill="#7c654b" fontSize="10.5">
          机尾 →
        </text>

        {/* MAC 0% & 100% Markers */}
        <line x1={px(datum)} y1={cy + wingHalfPx} x2={px(datum)} y2={cy + wingHalfPx + 10} stroke="#533c26" />
        <line x1={px(end)} y1={cy + wingHalfPx} x2={px(end)} y2={cy + wingHalfPx + 10} stroke="#533c26" />
        <text x={px(datum)} y={cy + wingHalfPx + 22} textAnchor="middle" fill="#533c26" fontSize="10">
          0% MAC
        </text>
        <text x={px(end)} y={cy + wingHalfPx + 22} textAnchor="middle" fill="#533c26" fontSize="10">
          100%
        </text>

        {/* Live CG Crosshair Target */}
        <g transform={`translate(${px(cg)}, ${cy})`}>
          <circle r="10" fill="#faf2df" stroke="#8a531e" strokeWidth="2.2" />
          <path d="M 0 -10 A 10 10 0 0 1 10 0 L 0 0 Z" fill="#8a531e" />
          <path d="M 0 10 A 10 10 0 0 1 -10 0 L 0 0 Z" fill="#8a531e" />
          <text y="-15" textAnchor="middle" fill="#8a531e" fontSize="11.5" fontWeight="700">
            CG {fmt(cg)}mm
          </text>
        </g>

        {/* Draggable Component Tokens */}
        {rows.map((r, idx) => {
          const isBat = /电池|lipo|lihv|battery/i.test(r.name);
          const isPicked = r.id === selectedId || r.id === draggingId;
          const rx = px(+r.x);
          // Stagger label vertically so nearby parts stay readable
          const labelOffsetY = idx % 2 === 0 ? 34 : 52;
          return (
            <g
              key={r.id}
              className={'cg-drag-node' + (isPicked ? ' is-active' : '') + (isBat ? ' is-battery' : '')}
              transform={`translate(${rx}, ${cy})`}
              onPointerDown={e => {
                e.stopPropagation();
                onSelectPart(r.id);
                setDraggingId(r.id);
                svgRef.current?.setPointerCapture(e.pointerId);
              }}
              style={{ cursor: 'ew-resize' }}
            >
              <circle r="24" fill="transparent" />
              <line x1="0" y1="8" x2="0" y2={labelOffsetY - 11} stroke={isBat ? '#8a531e' : '#533c26'} strokeWidth="1" opacity="0.65" />
              <rect
                x={isBat ? -14 : -9}
                y={isBat ? -7 : -6}
                width={isBat ? 28 : 18}
                height={isBat ? 14 : 12}
                rx="1"
                fill={isBat ? '#8a531e' : '#2b1d11'}
                stroke={isPicked ? '#faf2df' : '#d7c39c'}
                strokeWidth={isPicked ? 2 : 1}
              />
              <rect
                x="-38"
                y={labelOffsetY - 12}
                width="76"
                height="18"
                fill={isPicked ? '#2b1d11' : 'rgba(248,239,224,0.92)'}
                stroke={isBat ? '#8a531e' : '#9e8664'}
                strokeWidth="1"
              />
              <text
                y={labelOffsetY}
                textAnchor="middle"
                fill={isPicked ? '#f5ebd4' : '#2b1d11'}
                fontSize="10"
                fontWeight="600"
              >
                {r.name.slice(0, 6)} {r.mass}g
              </text>
            </g>
          );
        })}

        {/* Mini Side-View Pitch Balance Indicator (Top-Right Corner) */}
        <g transform="translate(592, 46)">
          <rect x="-74" y="-32" width="148" height="62" fill="rgba(248,239,224,0.92)" stroke="#b39e7c" strokeWidth="1" />
          <line x1="-60" y1="4" x2="60" y2="4" stroke="#cbb793" strokeDasharray="2 3" />
          <g transform={`translate(0, 4) rotate(${pitchTiltDeg})`}>
            {layout === 'flying-wing' ? (
              <>
                {/* Sleek tailless reflex flying-wing side profile + wingtip winglet + pusher prop */}
                <path
                  d="M -38 2 C -26 -6, -4 -7, 26 -2 L 34 -4 L 34 2 L -30 4 Z"
                  fill="#2b1d11"
                />
                <path d="M 16 -2 L 30 -12 L 36 -11 L 30 1 Z" fill="#3f4a36" />
                <line x1="37" y1="-8" x2="37" y2="8" stroke="#8a531e" strokeWidth="2" />
              </>
            ) : (
              <>
                {/* Tiny side-profile fuselage + wing + fin */}
                <path d="M -42 0 L -26 -5 L 40 -2 L 44 -14 L 48 -14 L 46 2 L -36 3 Z" fill="#2b1d11" />
                <rect x="-12" y="-6" width="22" height="3.5" fill="#8a531e" />
              </>
            )}
          </g>
          <polygon points="0,8 -5,17 5,17" fill="#8a531e" />
          <text y="-18" textAnchor="middle" fill="#6f573d" fontSize="9.5">
            静稳俯仰平衡指示
          </text>
        </g>
      </svg>
    </div>
  );
}

export function CGTool({ useSaved, uid }: { useSaved: Save; uid: () => string }) {
  const [raw, save, warning] = useSaved('aerolab-cg-v2', initialCG, validCG);
  const data: CGData = {
    ...initialCG,
    ...raw,
    layout: raw.layout === 'flying-wing' ? 'flying-wing' : 'conventional',
    wingAreaDm2: raw.wingAreaDm2 ?? initialCG.wingAreaDm2,
    wingAr: raw.wingAr ?? initialCG.wingAr,
    tailAreaDm2: raw.tailAreaDm2 ?? initialCG.tailAreaDm2,
    tailArmMm: raw.tailArmMm ?? initialCG.tailArmMm,
  };
  const { rows, datum, chord, layout, wingAreaDm2, wingAr, tailAreaDm2, tailArmMm } = data;
  const [target, setTarget] = useState('28');
  const [moving, setMoving] = useState('battery');

  useEffect(
    () =>
      listenToTool('cg', d =>
        save(old => ({
          ...initialCG,
          ...old,
          chord: d.chord || old.chord,
          wingAreaDm2: d.area || old.wingAreaDm2 || initialCG.wingAreaDm2,
          wingAr: d.ar || old.wingAr || initialCG.wingAr,
          layout: d.layout === 'flying-wing' ? 'flying-wing' : old.layout || 'conventional',
        }))
      ),
    [save]
  );

  const updatePart = (id: string, key: 'name' | 'mass' | 'x', value: string) =>
    save(old => ({ ...initialCG, ...old, rows: old.rows.map(p => (p.id === id ? { ...p, [key]: value } : p)) }));

  const total = rows.reduce((sum, r) => sum + +r.mass, 0);
  const cg = total > 0 ? rows.reduce((sum, r) => sum + (+r.mass / total) * +r.x, 0) : NaN;
  const pct = ((cg - +datum) / +chord) * 100;
  const ok =
    rows.length > 0 &&
    rows.every(r => positive(r.mass) && finite(r.x)) &&
    finite(datum) &&
    positive(chord) &&
    [total, cg, pct].every(Number.isFinite);

  const stab = ok
    ? computeStaticStability(layout, pct, +wingAreaDm2, +chord, +wingAr, +tailAreaDm2, +tailArmMm)
    : null;

  const part = rows.find(r => r.id === moving) || rows[0];
  const desired = +datum + (+target / 100) * +chord;
  const delta = part ? (total * (desired - cg)) / +part.mass : NaN;
  const final = part ? +part.x + delta : NaN;
  const canTrim = ok && finite(target) && +target >= 0 && +target <= 100 && Number.isFinite(delta) && Number.isFinite(final);

  return (
    <>
      <div className="tool-heading">
        <span>03 / CG &amp; STABILITY BLUEPRINT</span>
        <h2>交互式重心与静稳定裕度蓝图</h2>
        <p>直接在飞机俯视蓝图上左右拖拽电池或任意部件，实时观察重心 CG、平尾中性点 NP 与静稳定裕度 SM 动态变化。</p>
      </div>
      <div className="tool-card">
        <div className="extra-actions">
          <button
            disabled={rows.length >= 200}
            onClick={() =>
              save(old => ({ ...initialCG, ...old, rows: [...old.rows, { id: uid(), name: '新部件', mass: '50', x: '200' }] }))
            }
          >
            添加部件
          </button>
          <label className="tool-field" style={{ minWidth: 220 }}>
            气动布局
            <select
              value={layout}
              onChange={e => {
                const next = e.target.value as 'conventional' | 'flying-wing';
                save(old => {
                  const isDefaultConv = old.rows.some(r => r.id === 'fuse') && old.rows.length === 4;
                  const isDefaultFw = old.rows.some(r => r.id === 'fpv') && old.rows.length === 4;
                  if (next === 'flying-wing' && isDefaultConv) {
                    return { ...initialFlyingWingCG };
                  }
                  if (next === 'conventional' && isDefaultFw) {
                    return { ...initialCG };
                  }
                  return { ...initialCG, ...old, layout: next };
                });
                setTarget(next === 'flying-wing' ? '18' : '30');
              }}
            >
              <option value="conventional">常规有尾布局（平尾容积法）</option>
              <option value="flying-wing">无尾后掠飞翼（15%–20% MAC）</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => {
              if (layout === 'flying-wing') {
                save(initialFlyingWingCG);
                setTarget('18');
                setMoving('battery');
              } else {
                save(initialCG);
                setTarget('30');
                setMoving('battery');
              }
            }}
          >
            套用{layout === 'flying-wing' ? '飞翼' : '练习机'}配重示例
          </button>
        </div>

        {ok && (
          <>
            <InteractiveCGBlueprint
              rows={rows}
              datum={+datum}
              chord={+chord}
              cg={cg}
              npPct={stab ? stab.npPercentMac : null}
              staticMarginPct={stab ? stab.staticMarginPct : null}
              layout={layout}
              tailAreaDm2={+tailAreaDm2 || 4.6}
              wingAreaDm2={+wingAreaDm2 || 32.9}
              tailArmMm={+tailArmMm || 520}
              selectedId={part?.id || ''}
              onSelectPart={setMoving}
              onDragPart={(id, nextX) => updatePart(id, 'x', String(nextX))}
            />

            {part && (
              <div className="cg-slider-bar">
                <label>
                  精调 <strong>{part.name}</strong> 位置：<code>{part.x} mm</code>
                </label>
                <input
                  type="range"
                  min={Math.round(+datum - +chord * 1.1)}
                  max={Math.round(+datum + +chord * 2.2)}
                  step="1"
                  value={+part.x || 0}
                  onChange={e => updatePart(part.id, 'x', e.target.value)}
                />
              </div>
            )}

            <div className="extra-metrics">
              <Metric label="整机总重" value={fmt(total) + ' g'} />
              <Metric label="重心距基准" value={fmt(cg) + ' mm'} />
              <Metric label="重心位置 (% MAC)" value={fmt(pct) + ' %'} />
              {stab && (
                <>
                  <Metric label="气动中性点 NP" value={fmt(stab.npPercentMac) + ' % MAC'} />
                  <Metric label="静稳定裕度 SM" value={fmt(stab.staticMarginPct) + ' %'} />
                  {layout === 'conventional' && <Metric label="平尾容积系数 V_H" value={fmt(stab.tailVolumeVH)} />}
                </>
              )}
            </div>

            {stab && (
              <div className={'eng-verdict ' + (stab.staticMarginPct < 5 ? 'is-danger' : stab.staticMarginPct > 18 ? 'is-warn' : 'is-ok')}>
                <strong>静稳判定：{stab.verdict}</strong>
                <span>{stab.vhVerdict}</span>
              </div>
            )}
          </>
        )}

        <div className="table-scroll cg-table" style={{ marginTop: 18 }}>
          <table>
            <thead>
              <tr>
                <th>部件（点击选中可微调）</th>
                <th>重量 / g</th>
                <th>距机头基准位置 / mm</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id} onClick={() => setMoving(r.id)}>
                  <td>
                    <input aria-label="重心部件名称" value={r.name} maxLength={80} onChange={e => updatePart(r.id, 'name', e.target.value)} />
                  </td>
                  <td>
                    <input aria-label={r.name + '重量'} type="number" min="0" value={r.mass} onChange={e => updatePart(r.id, 'mass', e.target.value)} />
                  </td>
                  <td>
                    <input aria-label={r.name + '位置'} type="number" value={r.x} onChange={e => updatePart(r.id, 'x', e.target.value)} />
                  </td>
                  <td>
                    <button
                      aria-label={'移除' + r.name}
                      onClick={e => {
                        e.stopPropagation();
                        save(old => ({ ...initialCG, ...old, rows: old.rows.filter(p => p.id !== r.id) }));
                      }}
                    >
                      移除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="input-grid extra-section">
          <Field label="MAC 前缘距基准（mm）" value={datum} set={v => save(old => ({ ...initialCG, ...old, datum: v }))} />
          <Field label="平均气动弦 MAC（mm）" min="0" value={chord} set={v => save(old => ({ ...initialCG, ...old, chord: v }))} />
          {layout === 'conventional' && (
            <>
              <Field label="主翼面积 S（dm²）" min="0" value={wingAreaDm2} set={v => save(old => ({ ...initialCG, ...old, wingAreaDm2: v }))} />
              <Field label="主翼展弦比 AR" min="0" value={wingAr} set={v => save(old => ({ ...initialCG, ...old, wingAr: v }))} />
              <Field label="平尾面积 S_t（dm²）" min="0" value={tailAreaDm2} set={v => save(old => ({ ...initialCG, ...old, tailAreaDm2: v }))} />
              <Field label="尾力臂 L_t（mm，翼25%到尾25%）" min="0" value={tailArmMm} set={v => save(old => ({ ...initialCG, ...old, tailArmMm: v }))} />
            </>
          )}
        </div>

        {!ok && (
          <p role="alert" className="tool-error">
            至少保留一个部件；重量与 MAC 须大于 0，位置须为有限数值。
          </p>
        )}

        <div className="trim-controls">
          <h3>反推电池 / 部件移动距离</h3>
          <div className="input-grid">
            <Field label="目标重心（% MAC）" value={target} set={setTarget} min="0" max="100" />
            <label className="tool-field">
              移动部件
              <select value={part?.id || ''} onChange={e => setMoving(e.target.value)} disabled={!part}>
                {rows.map(r => (
                  <option value={r.id} key={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {canTrim ? (
            <p className="trim-result" role="status">
              {Math.abs(delta) < 0.05 ? '当前已对准目标重心，无需移动' : `向${delta < 0 ? '机头（前）' : '机尾（后）'}移动 ${fmt(Math.abs(delta))} mm`} · 移动后位置 {fmt(final)} mm
            </p>
          ) : (
            <p className="tool-note">填写有效参数，并将目标重心设在 0%–100% MAC。</p>
          )}
        </div>

        <details className="eng-cite-drawer">
          <summary>静稳定度与中性点方程出处（Nelson / Etkin &amp; Reid / Nickel）</summary>
          <p className="eng-cite">
            平尾容积系数 V_H = (S_t·L_t)/(S·MAC)、有限翼展下洗梯度及全机中性点方程依据 R. C. Nelson, <em>Flight Stability and Automatic Control</em> (McGraw-Hill) 与 B. Etkin &amp; L. D. Reid, <em>Dynamics of Flight</em>；无尾飞翼 5%–10% SM 准则参照 K. Nickel &amp; M. Wohlfahrt, <em>Tailless Aircraft in Theory and Practice</em> (AIAA)。
          </p>
        </details>
        {warning && (
          <p className="tool-error" role="alert">
            {warning}
          </p>
        )}
      </div>
    </>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="result">
      <span>{label}</span>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  );
}

interface PowerState {
  presetId: string;
  chemistry: BatteryChemistry;
  cells: string;
  capacity: string;
  rate: string;
  usable: string;
  cellIr: string;
  tempC: string;
  cruiseCurrent: string;
  maxCurrent: string;
  auwG: string;
  kv: string;
  propDia: string;
  propPitch: string;
  benchThrust: string;
  wingAreaDm2: string;
  wingAr: string;
  profileId: string;
}

const initialPower: PowerState = {
  presetId: '2212-1000-1045-3s',
  chemistry: 'lipo',
  cells: '3',
  capacity: '1800',
  rate: '25',
  usable: '80',
  cellIr: '12',
  tempC: '20',
  cruiseCurrent: '7.2',
  maxCurrent: '15.5',
  auwG: '780',
  kv: '1000',
  propDia: '10',
  propPitch: '4.5',
  benchThrust: '830',
  wingAreaDm2: '32.9',
  wingAr: '6.8',
  profileId: 'kt-kfm2',
};

const cellOptions = ['2', '3', '4', '6'];

function validPower(x: unknown): x is PowerState {
  const d = x as Partial<PowerState> | null;
  return !!d && typeof d.capacity === 'string' && typeof d.maxCurrent === 'string' && cellOptions.includes(d.cells || '');
}

function ThrustDragChart({
  staticThrustG,
  pitchSpeedMs,
  auwG,
  wingAreaDm2,
  wingAr,
  cd0,
  throttlePct,
}: {
  staticThrustG: number;
  pitchSpeedMs: number;
  auwG: number;
  wingAreaDm2: number;
  wingAr: number;
  cd0: number;
  throttlePct: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const curve = useMemo(
    () => computeThrustDragMatch(staticThrustG, pitchSpeedMs, auwG, wingAreaDm2, wingAr, cd0, throttlePct / 100),
    [staticThrustG, pitchSpeedMs, auwG, wingAreaDm2, wingAr, cd0, throttlePct]
  );

  if (curve.points.length < 2) return null;
  const vMin = curve.points[0].vMs;
  const vMaxAxis = curve.points[curve.points.length - 1].vMs;
  const maxForce = Math.max(
    120,
    ...curve.points.map(p => Math.max(p.thrustG, p.dragG))
  ) * 1.1;

  const W = 580;
  const H = 228;
  const px = (v: number) => 54 + ((v - vMin) / Math.max(1, vMaxAxis - vMin)) * (W - 76);
  const py = (g: number) => H - 36 - (Math.max(0, Math.min(maxForce, g)) / maxForce) * (H - 58);

  const tPath = curve.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${px(p.vMs).toFixed(1)},${py(p.thrustG).toFixed(1)}`).join(' ');
  const dPath = curve.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${px(p.vMs).toFixed(1)},${py(p.dragG).toFixed(1)}`).join(' ');

  // Shaded excess-thrust polygon where T >= D
  const posPts = curve.points.filter(p => p.thrustG >= p.dragG);
  const excessArea =
    posPts.length >= 2
      ? [
          ...posPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${px(p.vMs).toFixed(1)},${py(p.thrustG).toFixed(1)}`),
          ...posPts.slice().reverse().map(p => `L${px(p.vMs).toFixed(1)},${py(p.dragG).toFixed(1)}`),
          'Z',
        ].join(' ')
      : '';

  const activePt = hoverIdx !== null ? curve.points[hoverIdx] : null;

  return (
    <div className="eng-chart-card">
      <div className="eng-chart-head">
        <strong>推力 vs 整机阻力实时极速求解（当前油门 {throttlePct}%）</strong>
        <span>
          {curve.vMaxMs
            ? `平飞极速 ${curve.vMaxMs.toFixed(1)} m/s (${(curve.vMaxMs * 3.6).toFixed(0)} km/h)`
            : '当前油门不足以维持平飞'}
          {' · '}最大爬升 {curve.maxClimbMs.toFixed(1)} m/s（{curve.maxClimbAngleDeg.toFixed(0)}°）
          {curve.levelThrottlePct ? ` · 巡航需约 ${curve.levelThrottlePct}% 油门` : ''}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="eng-chart-svg"
        role="img"
        aria-label="螺旋桨动态推力与整机阻力曲线交点图"
        onPointerMove={e => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * W;
          const v = vMin + ((relX - 54) / (W - 76)) * (vMaxAxis - vMin);
          let best = 0;
          let bestD = Infinity;
          curve.points.forEach((p, idx) => {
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
        {[0, 0.25, 0.5, 0.75, 1].map(f => {
          const val = maxForce * f;
          return (
            <g key={f} fontSize="10" fill="#6f573d">
              <line x1="54" y1={py(val)} x2={W - 22} y2={py(val)} stroke="#d5c3a1" />
              <text x="48" y={py(val) + 3} textAnchor="end">
                {Math.round(val)}g
              </text>
            </g>
          );
        })}
        {[0, 0.25, 0.5, 0.75, 1].map(f => {
          const v = vMin + (vMaxAxis - vMin) * f;
          return (
            <text key={f} x={px(v)} y={H - 14} textAnchor="middle" fontSize="10" fill="#6f573d">
              {v.toFixed(0)} m/s
            </text>
          );
        })}

        {excessArea && <path d={excessArea} fill="rgba(63, 74, 54, 0.16)" />}
        <path d={dPath} fill="none" stroke="#2b1d11" strokeWidth="2.1" />
        <path d={tPath} fill="none" stroke="#8a531e" strokeWidth="2.3" />

        {curve.vMaxMs !== null && (() => {
          const vx = px(curve.vMaxMs);
          const vy = py(curve.points.find(p => p.vMs >= curve.vMaxMs!)?.dragG ?? 0);
          const labelX = Math.max(96, Math.min(W - 68, vx));
          const labelY = Math.max(38, Math.min(H - 52, vy - 14));
          return (
            <g>
              <line
                x1={vx}
                y1="26"
                x2={vx}
                y2={H - 36}
                stroke="#8f2e24"
                strokeDasharray="3 3"
                strokeWidth="1.2"
              />
              <circle cx={vx} cy={vy} r="4.5" fill="#8f2e24" />
              <rect x={labelX - 46} y={labelY - 12} width="92" height="17" rx="2" fill="#f8efe0" stroke="#8f2e24" strokeWidth="0.9" />
              <text x={labelX} y={labelY} textAnchor="middle" fill="#8f2e24" fontSize="10" fontWeight="700">
                V_max {curve.vMaxMs.toFixed(1)} m/s
              </text>
            </g>
          );
        })()}

        {activePt && (
          <g pointerEvents="none">
            <line x1={px(activePt.vMs)} y1="22" x2={px(activePt.vMs)} y2={H - 36} stroke="#8a531e" strokeDasharray="3 3" />
            <circle cx={px(activePt.vMs)} cy={py(activePt.thrustG)} r="4" fill="#8a531e" />
            <circle cx={px(activePt.vMs)} cy={py(activePt.dragG)} r="4" fill="#2b1d11" />
          </g>
        )}

        {/* Legend */}
        <g fontSize="10.5" transform="translate(64, 16)">
          <line x1="0" y1="-3" x2="14" y2="-3" stroke="#8a531e" strokeWidth="2.3" />
          <text x="18" y="0" fill="#8a531e" fontWeight="600">可用推力 T(V)</text>
          <line x1="106" y1="-3" x2="120" y2="-3" stroke="#2b1d11" strokeWidth="2.1" />
          <text x="124" y="0" fill="#2b1d11" fontWeight="600">整机阻力 D(V)</text>
          <rect x="212" y="-8" width="12" height="9" fill="rgba(63,74,54,0.22)" />
          <text x="228" y="0" fill="#3f4a36">剩余推力（爬升余量）</text>
        </g>
      </svg>

      <div className="eng-chart-readout">
        {activePt
          ? `空速 ${activePt.vMs.toFixed(1)} m/s (${(activePt.vMs * 3.6).toFixed(0)} km/h) · 推力 ${Math.round(activePt.thrustG)}g · 阻力 ${Math.round(activePt.dragG)}g · 爬升率 ${activePt.climbMs >= 0 ? '+' : ''}${activePt.climbMs.toFixed(1)} m/s`
          : '滑动上方「油门推杆」或在图上移动鼠标，查看各空速下的推阻交点与爬升能力'}
      </div>
    </div>
  );
}

export function BatteryTool({ useSaved }: { useSaved: Save }) {
  const [raw, save, warning] = useSaved('aerolab-power-v2', initialPower, validPower);
  const d: PowerState = { ...initialPower, ...raw };
  const [throttle, setThrottle] = useState(100);

  useEffect(
    () =>
      listenToTool('battery', payload => {
        save(old => ({
          ...initialPower,
          ...old,
          auwG: payload.mass || old.auwG,
          wingAreaDm2: payload.area || old.wingAreaDm2 || initialPower.wingAreaDm2,
          wingAr: payload.ar || old.wingAr || initialPower.wingAr,
          profileId: payload.profileId || old.profileId || initialPower.profileId,
        }));
      }),
    [save]
  );

  const update = (key: keyof PowerState, value: string) =>
    save(old => {
      const next = { ...initialPower, ...old, [key]: value };
      if (['kv', 'propDia', 'propPitch', 'cells', 'maxCurrent'].includes(key)) {
        next.presetId = 'custom';
        next.benchThrust = '';
      }
      return next;
    });

  const applyPreset = (id: string) => {
    const p = MOTOR_PROP_PRESETS.find(x => x.id === id);
    if (!p) return;
    save(old => ({
      ...initialPower,
      ...old,
      presetId: p.id,
      cells: String(p.cells),
      kv: String(p.kv),
      propDia: String(p.propDiaIn),
      propPitch: String(p.propPitchIn),
      cruiseCurrent: String(p.cruiseCurrentA),
      maxCurrent: String(p.maxCurrentA),
      benchThrust: String(p.benchThrustG),
    }));
  };

  const res = computePropulsion({
    chemistry: d.chemistry,
    cells: +d.cells,
    capacityMah: +d.capacity,
    cRating: +d.rate,
    usablePct: +d.usable,
    cellIrMOhm: +d.cellIr,
    tempC: +d.tempC,
    cruiseCurrentA: +d.cruiseCurrent,
    maxCurrentA: +d.maxCurrent,
    auwG: +d.auwG,
    kv: +d.kv,
    propDiaIn: +d.propDia,
    propPitchIn: +d.propPitch,
    benchThrustG: d.benchThrust && +d.benchThrust > 0 ? +d.benchThrust : null,
  });

  const activePreset = MOTOR_PROP_PRESETS.find(p => p.id === d.presetId);
  const linkedProf = WING_AERO_PROFILES.find(p => p.id === d.profileId) ?? WING_AERO_PROFILES[1];

  // Live throttle-scaled telemetry matching brushless ESC PWM duty laws
  const tf = throttle / 100;
  const chemCfg = BATTERY_CHEMISTRIES[d.chemistry];
  const liveCurrentA = res ? Math.max(0.55, 0.55 + (+d.maxCurrent - 0.55) * Math.pow(tf, 2.35)) : 0;
  const liveThrustG = res ? Math.round(res.estStaticThrustG * Math.pow(tf, 1.70)) : 0;
  const liveLoadV = res
    ? Math.max(res.loadAlarmVoltage * 0.85, chemCfg.midOcvV * +d.cells - liveCurrentA * (res.packIrMOhm / 1000))
    : 0;
  const liveRpm = res ? Math.round(res.loadedRpm * Math.pow(tf, 0.85)) : 0;
  const spinDurationSec = Math.max(0.14, 1.4 - tf * 1.24);

  return (
    <>
      <div className="tool-heading">
        <span>02 / PROPULSION &amp; THRUST-DRAG BENCH</span>
        <h2>交互式动力台架与推阻极速匹配</h2>
        <p>推动油门杆观察电机转速、压降与瞬时推力，并将螺旋桨动态推力曲线与整机阻力曲线相交，直接求出真实极速与爬升率。</p>
      </div>

      <div className="tool-columns">
        <div className="tool-card">
          <div className="panel-title">
            <h3>动力与电池配置</h3>
            <span>内置实测套件</span>
          </div>

          <label className="tool-field" style={{ marginBottom: 14 }}>
            快速套用实测电机 + 桨叶组合
            <select value={d.presetId} onChange={e => (e.target.value === 'custom' ? update('presetId', 'custom') : applyPreset(e.target.value))}>
              {MOTOR_PROP_PRESETS.map(p => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
              <option value="custom">自定义电机 / 桨叶（启用动量盘理论推力）</option>
            </select>
          </label>
          {activePreset && <p className="tool-note" style={{ marginTop: -6, marginBottom: 14 }}>{activePreset.note}</p>}

          <div className="input-grid">
            <Field label="整机起飞重量（g）" value={d.auwG} set={v => update('auwG', v)} min="0" />
            <label className="tool-field">
              电池串数
              <select value={d.cells} onChange={e => update('cells', e.target.value)}>
                {cellOptions.map(n => (
                  <option key={n} value={n}>
                    {n}S
                  </option>
                ))}
              </select>
            </label>
            <Field label="电池容量（mAh）" value={d.capacity} set={v => update('capacity', v)} min="0" />
            <Field label="电机 KV 值" value={d.kv} set={v => update('kv', v)} min="0" />
            <Field label="巡航平均电流（A）" value={d.cruiseCurrent} set={v => update('cruiseCurrent', v)} min="0" />
            <Field label="满油门电流（A）" value={d.maxCurrent} set={v => update('maxCurrent', v)} min="0" />
            <Field label="桨叶直径（英寸）" value={d.propDia} set={v => update('propDia', v)} min="0" />
            <Field label="桨叶螺距（英寸）" value={d.propPitch} set={v => update('propPitch', v)} min="0" />
          </div>

          <details className="eng-adv-drawer">
            <summary>
              <span>
                电芯内阻与环境参数（{BATTERY_CHEMISTRIES[d.chemistry].name.split(' ')[0]} · {d.rate}C · 内阻 {d.cellIr}mΩ · {d.tempC}°C）
              </span>
            </summary>
            <div className="eng-adv-body">
              <div className="input-grid">
                <label className="tool-field" style={{ gridColumn: '1 / -1' }}>
                  电芯化学体系
                  <select value={d.chemistry} onChange={e => update('chemistry', e.target.value)}>
                    {(Object.keys(BATTERY_CHEMISTRIES) as BatteryChemistry[]).map(k => (
                      <option key={k} value={k}>
                        {BATTERY_CHEMISTRIES[k].name}
                      </option>
                    ))}
                  </select>
                </label>
                <Field label="持续放电倍率（C）" value={d.rate} set={v => update('rate', v)} min="0" />
                <Field label="单节内阻（mΩ）" value={d.cellIr} set={v => update('cellIr', v)} min="0" />
                <Field label="可用容量比例（%）" value={d.usable} set={v => update('usable', v)} min="10" max="100" />
                <Field label="室外气温（°C）" value={d.tempC} set={v => update('tempC', v)} />
              </div>
            </div>
          </details>

          {warning && (
            <p className="tool-error" role="alert">
              {warning}
            </p>
          )}
        </div>

        <div className="tool-card">
          <div className="panel-title">
            <h3>实时油门台架与推阻极速交点</h3>
            <span>{d.benchThrust ? '台架实测锚定' : '动量盘理论估算'}</span>
          </div>

          {res ? (
            <>
              {/* Interactive Spinning Propeller + Throttle Slider Bench */}
              <div className="prop-bench">
                <div className="prop-spinner-wrap" aria-hidden="true">
                  <svg viewBox="0 0 80 80" className="prop-svg">
                    <circle cx="40" cy="40" r="35" fill="none" stroke="#c9b694" strokeDasharray="3 4" />
                    <g
                      className="prop-blades"
                      style={{
                        transformOrigin: '40px 40px',
                        animationDuration: `${spinDurationSec}s`,
                      }}
                    >
                      <path d="M 40 8 C 46 18, 46 30, 40 38 C 34 30, 34 18, 40 8 Z" fill="#2b1d11" />
                      <path d="M 40 72 C 46 62, 46 50, 40 42 C 34 50, 34 62, 40 72 Z" fill="#2b1d11" />
                      <circle cx="40" cy="40" r="5.5" fill="#8a531e" stroke="#f5ebd4" strokeWidth="1.5" />
                    </g>
                  </svg>
                  <span className="prop-rpm-tag">{liveRpm} RPM</span>
                </div>

                <div className="prop-throttle-ctrl">
                  <div className="prop-throttle-top">
                    <span>油门推杆：<strong>{throttle}%</strong></span>
                    <span>
                      瞬时 <strong>{liveThrustG}g</strong> · <strong>{liveCurrentA.toFixed(1)}A</strong> ·{' '}
                      <strong>{liveLoadV.toFixed(2)}V</strong>
                    </span>
                  </div>
                  <input
                    type="range"
                    min="20"
                    max="100"
                    step="5"
                    value={throttle}
                    aria-label="模拟油门推杆百分比"
                    onChange={e => setThrottle(Number(e.target.value))}
                  />
                  <div className="prop-throttle-marks">
                    <button type="button" onClick={() => setThrottle(45)}>45% 省电巡航</button>
                    <button type="button" onClick={() => setThrottle(70)}>70% 爬升油门</button>
                    <button type="button" onClick={() => setThrottle(100)}>100% 满油门极速</button>
                  </div>
                </div>
              </div>

              <ThrustDragChart
                staticThrustG={res.estStaticThrustG}
                pitchSpeedMs={res.estPitchSpeedMs}
                auwG={+d.auwG}
                wingAreaDm2={+d.wingAreaDm2 || 32.9}
                wingAr={+d.wingAr || 6.8}
                cd0={linkedProf.cd0}
                throttlePct={throttle}
              />

              <div className={'eng-verdict ' + (res.thrustToWeight < 0.55 ? 'is-danger' : res.thrustToWeight < 0.75 ? 'is-warn' : 'is-ok')}>
                <strong>满油门推重比 T/W = {fmt(res.thrustToWeight)}（约 {res.estStaticThrustG} g 静推力）</strong>
                <span>{res.twVerdict}</span>
              </div>

              <div className="extra-metrics">
                <Metric label="混合实战续航" value={fmt(res.mixedMinutes) + ' 分钟'} sub="按 78% 巡航 + 22% 满油门" />
                <Metric label="纯巡航留空" value={fmt(res.cruiseMinutes) + ' 分钟'} sub={`含低温×${fmt(res.tempFactor)}与Peukert修正`} />
                <Metric label="满油门功重比" value={Math.round(res.powerToWeightMax) + ' W/kg'} sub={`满油门 ${fmt(res.maxPowerW)} W / 巡航 ${fmt(res.cruisePowerW)} W`} />
                <Metric label="推荐电调 / 线规" value={`${res.recommendedEscA}A · ${res.recommendedConnector}`} sub={`留 ≥25% 余量 · 主线 ${res.recommendedWireAwg}`} />
                <Metric label="满电 / 标称 / 储存" value={`${fmt(res.fullVoltage)} / ${fmt(res.nomVoltage)} / ${fmt(res.storageVoltage)} V`} sub={`整组内阻 ${fmt(res.packIrMOhm)} mΩ`} />
                <Metric label="满油门负载压降" value={fmt(res.maxLoadV) + ' V'} sub={`负载告警 ${fmt(res.loadAlarmVoltage)} V · 着陆空载 ${fmt(res.restLandVoltage)} V`} />
              </div>

              {res.warnings.length > 0 && (
                <div className="eng-warn-list" role="alert">
                  {res.warnings.map(w => (
                    <p key={w} className="tool-error">
                      ⚠ {w}
                    </p>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="tool-error" role="alert">
              请确保容量、电流、重量、KV、桨径/螺距均大于 0，可用比例在 1%–100% 之间。
            </p>
          )}

          <details className="eng-cite-drawer">
            <summary>动量盘推力与放电定律出处（Glauert / McCormick / Peukert）</summary>
            <p className="eng-cite">
              动态推力与静推力基于 H. Glauert (1935) / B. W. McCormick, <em>Aerodynamics, Aeronautics, and Flight Mechanics</em> 动量盘与螺距速衰减模型；内置 2212/2216/2814 套件锚定 SunnySky / APC Electric 官方拉力量测台架数据；高倍率容量折损依据 W. Peukert (1897) 电池放电定律。
            </p>
          </details>
        </div>
      </div>
    </>
  );
}
