import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, RefObject } from 'react';
import { m } from 'framer-motion';
import { naca4 } from './foil-math';
import { getFestivalSpec } from './codex-festivals';
import type { FestivalId } from './codex-festivals';

const EASE_CODEX = [0.23, 1, 0.32, 1] as const;

export interface CodexIntroOverlayProps {
  /** The model viewport provides the landing bounds without a duplicate airfoil. */
  targetRef: RefObject<HTMLDivElement | null>;
  /** Fired as the parchment leaves part so homepage hero typography begins staggering in */
  onRevealStart: () => void;
  /** Fired once the overlay has cleanly handed off or been skipped */
  onComplete: () => void;
  /** Reduced-motion fallback when manually replayed */
  reduced?: boolean;
  /** Active festival livery accent */
  festival?: FestivalId;
}

type IntroPhase = 'draw' | 'unfold' | 'handoff' | 'skipping';

interface FlipFlight {
  dx: number;
  dy: number;
  scale: number;
  useFlip: boolean;
}

function buildIntroAirfoilPath(): string {
  const pts = naca4('2412');
  return (
    pts
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${(52 + x * 442).toFixed(2)},${(156 - y * 442).toFixed(2)}`)
      .join(' ') + ' Z'
  );
}

export default function CodexIntroOverlay({
  targetRef,
  onRevealStart,
  onComplete,
  reduced = false,
  festival = 'none',
}: CodexIntroOverlayProps) {
  const [phase, setPhase] = useState<IntroPhase>('draw');
  const [flight, setFlight] = useState<FlipFlight>({ dx: 0, dy: 0, scale: 1, useFlip: false });
  const sourceSvgRef = useRef<HTMLDivElement>(null);
  const revealedRef = useRef(false);
  const completedRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const festivalSpec = useMemo(() => getFestivalSpec(festival), [festival]);

  const foilPath = useMemo(() => buildIntroAirfoilPath(), []);

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  const triggerReveal = useCallback(() => {
    if (revealedRef.current) return;
    revealedRef.current = true;
    onRevealStart();
  }, [onRevealStart]);

  const triggerComplete = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  }, [onComplete]);

  const handleSkip = useCallback(() => {
    if (completedRef.current) return;
    clearAllTimers();
    triggerReveal();
    setPhase('skipping');
    const t = window.setTimeout(() => {
      triggerComplete();
    }, 300);
    timersRef.current.push(t);
  }, [clearAllTimers, triggerReveal, triggerComplete]);

  // Lock page scroll while the closed codex is unfolding; unconditionally unlock on cleanup
  useEffect(() => {
    const rootEl = document.documentElement;
    rootEl.classList.add('codex-intro-lock');
    return () => {
      rootEl.classList.remove('codex-intro-lock');
    };
  }, []);

  // Keyboard skip accessibility (Escape / Enter / Space)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleSkip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSkip]);

  // Choreographed 2.6s 5-beat timeline (or gentle 1.1s fade if reduced-motion replay)
  useEffect(() => {
    clearAllTimers();

    if (reduced) {
      const t1 = window.setTimeout(() => {
        triggerReveal();
        setPhase('skipping');
      }, 720);
      const t2 = window.setTimeout(() => {
        triggerComplete();
      }, 1100);
      timersRef.current.push(t1, t2);
      return clearAllTimers;
    }

    // Beat 3 (1.22s): measure exact FLIP landing coordinates inside the model viewport, then unfold folio
    const tUnfold = window.setTimeout(() => {
      const srcEl = sourceSvgRef.current;
      const dstEl = targetRef.current;
      let nextFlight: FlipFlight = { dx: 0, dy: -22, scale: 0.94, useFlip: false };

      if (srcEl && dstEl) {
        const srcRect = srcEl.getBoundingClientRect();
        const dstRect = dstEl.getBoundingClientRect();
        const isDesktopInFold =
          window.innerWidth >= 900 &&
          dstRect.width > 120 &&
          dstRect.height > 60 &&
          dstRect.top >= 0 &&
          dstRect.bottom <= window.innerHeight * 1.06;

        if (isDesktopInFold && srcRect.width > 0 && srcRect.height > 0) {
          const dx = dstRect.left + dstRect.width / 2 - (srcRect.left + srcRect.width / 2);
          const dy = dstRect.top + dstRect.height / 2 - (srcRect.top + srcRect.height / 2);
          const scale = Math.min(dstRect.width / srcRect.width, dstRect.height / srcRect.height);
          nextFlight = { dx, dy, scale, useFlip: true };
        }
      }

      setFlight(nextFlight);
      setPhase('unfold');
    }, 1220);

    // Beat 4 (1.60s): start homepage hero copy stagger while the leaves are parting
    const tReveal = window.setTimeout(() => {
      triggerReveal();
    }, 1600);

    // Beat 4b (2.06s): gliding airfoil has settled squarely over Tabula I — crossfade seamlessly
    const tHandoff = window.setTimeout(() => {
      setPhase('handoff');
    }, 2060);

    // Beat 5 (2.56s): unmount overlay cleanly
    const tDone = window.setTimeout(() => {
      triggerComplete();
    }, 2560);

    timersRef.current.push(tUnfold, tReveal, tHandoff, tDone);
    return clearAllTimers;
  }, [reduced, targetRef, clearAllTimers, triggerReveal, triggerComplete]);

  const isUnfolding = phase === 'unfold' || phase === 'handoff';
  const isSkipping = phase === 'skipping';

  const plateAnimate = isSkipping
    ? { opacity: 0, scale: 0.97 }
    : phase === 'draw'
      ? { x: 0, y: 0, scale: 1, opacity: 1 }
      : flight.useFlip
        ? {
            x: flight.dx,
            y: flight.dy,
            scale: flight.scale,
            opacity: phase === 'handoff' ? 0 : 1,
          }
        : {
            x: 0,
            y: -26,
            scale: 0.93,
            opacity: 0,
          };

  const plateTransition = isSkipping
    ? { duration: 0.26, ease: EASE_CODEX }
    : phase === 'handoff'
      ? { opacity: { duration: 0.34, ease: 'easeOut' as const }, x: { duration: 0 }, y: { duration: 0 }, scale: { duration: 0 } }
      : { duration: 0.78, ease: EASE_CODEX };

  return (
    <m.div
      className="codex-intro-stage"
      role="dialog"
      aria-modal="true"
      aria-label="展翼航模社达芬奇手稿开卷动画"
      initial={{ opacity: 1 }}
      animate={{ opacity: isSkipping ? 0 : 1 }}
      transition={{ duration: 0.28, ease: EASE_CODEX }}
      onClick={handleSkip}
    >
      {/* Left Parchment Folio Leaf */}
      <m.div
        className="codex-intro-leaf codex-intro-leaf-left"
        initial={{ x: '0%', rotateY: 0 }}
        animate={isUnfolding ? { x: '-103%', rotateY: 16 } : { x: '0%', rotateY: 0 }}
        transition={{ duration: 0.88, ease: EASE_CODEX }}
        aria-hidden="true"
      >
        <div className="codex-intro-sketch-ghost codex-intro-sketch-left" />
        <div className="codex-intro-leaf-border" />
        <span className="codex-intro-folio-mark">第一卷 · 序页</span>
      </m.div>

      {/* Right Parchment Folio Leaf */}
      <m.div
        className="codex-intro-leaf codex-intro-leaf-right"
        initial={{ x: '0%', rotateY: 0 }}
        animate={isUnfolding ? { x: '103%', rotateY: -16 } : { x: '0%', rotateY: 0 }}
        transition={{ duration: 0.88, ease: EASE_CODEX }}
        aria-hidden="true"
      >
        <div className="codex-intro-sketch-ghost codex-intro-sketch-right" />
        <div className="codex-intro-leaf-border" />
        <span className="codex-intro-folio-mark">1903 — 2026</span>
      </m.div>

      {/* Center Book Gutter Spine Highlight (dissolves as folio parts) */}
      <m.div
        className="codex-intro-spine"
        initial={{ opacity: 1 }}
        animate={{ opacity: isUnfolding || isSkipping ? 0 : 1 }}
        transition={{ duration: 0.32, ease: EASE_CODEX }}
        aria-hidden="true"
      />

      {/* Center Ink-Draw Plate & Editorial Title */}
      <div className="codex-intro-center">
        <m.div
          className="codex-intro-header"
          initial={{ opacity: 0, y: 8 }}
          animate={isUnfolding || isSkipping ? { opacity: 0, y: -12 } : { opacity: 1, y: 0 }}
          transition={{ duration: isUnfolding ? 0.32 : 0.45, ease: EASE_CODEX }}
        >
          <span className="codex-intro-latin">百廿年航空手稿 · 1903—2026</span>
          <span className="codex-intro-sub">展翼航模社 · 从 1903 羊皮手稿到个人飞行器</span>
        </m.div>

        {/* Exact 540x292 Tabula I Airfoil SVG — glides via FLIP directly onto the homepage Tabula I */}
        <m.div
          ref={sourceSvgRef}
          className="codex-intro-svg-box"
          initial={{ opacity: 1, x: 0, y: 0, scale: 1 }}
          animate={plateAnimate}
          transition={plateTransition}
        >
          <svg
            viewBox="0 0 540 292"
            className="codex-intro-svg"
            aria-hidden="true"
          >
            {/* Vitruvian compass circles & drafting crosshairs */}
            <g fill="none" stroke="#b9a37d" strokeWidth="0.95">
              <m.circle
                cx="163"
                cy="156"
                r="114"
                strokeDasharray="3 5"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 0.9 }}
                transition={{ duration: 0.52, ease: EASE_CODEX }}
              />
              <m.circle
                cx="163"
                cy="156"
                r="68"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 0.85 }}
                transition={{ duration: 0.46, delay: 0.08, ease: EASE_CODEX }}
              />
              <m.line
                x1="20"
                y1="156"
                x2="520"
                y2="156"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 0.78 }}
                transition={{ duration: 0.42, delay: 0.06, ease: EASE_CODEX }}
              />
              <m.line
                x1="163"
                y1="24"
                x2="163"
                y2="274"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 0.78 }}
                transition={{ duration: 0.42, delay: 0.1, ease: EASE_CODEX }}
              />
              <m.path
                d="M 163 156 L 306 62 M 163 156 L 466 96"
                strokeDasharray="4 4"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 0.75 }}
                transition={{ duration: 0.45, delay: 0.16, ease: EASE_CODEX }}
              />
              <m.path
                d="M 231 156 A 68 68 0 0 0 216 112"
                stroke="#8a531e"
                strokeWidth="1.2"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.35, delay: 0.48, ease: EASE_CODEX }}
              />
            </g>

            {/* Da Vinci ornithopter feathered spar sketch */}
            <g fill="none" stroke="#8c7152" strokeWidth="1.1">
              <m.path
                d="M 56 142 Q 170 46 344 66 Q 444 80 502 130"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 0.92 }}
                transition={{ duration: 0.56, delay: 0.2, ease: EASE_CODEX }}
              />
              <m.path
                d="M 106 106 L 148 154 M 164 80 L 204 154 M 232 66 L 270 154 M 304 66 L 340 154 M 378 78 L 410 152"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 0.85 }}
                transition={{ duration: 0.48, delay: 0.34, ease: EASE_CODEX }}
              />
              {[
                [164, 80],
                [232, 66],
                [304, 66],
              ].map(([cx, cy], idx) => (
                <m.circle
                  key={`${cx}-${cy}`}
                  cx={cx}
                  cy={cy}
                  r="3"
                  fill="#f3e8cf"
                  stroke="#533c26"
                  initial={{ scale: 0.84, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.22, delay: 0.46 + idx * 0.06, ease: EASE_CODEX }}
                />
              ))}
            </g>

            {/* NACA 2412 Airfoil Ink Wash Fill */}
            <m.path
              d={foilPath}
              fill="rgba(138, 83, 30, 0.13)"
              stroke="none"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.4, delay: 0.78, ease: EASE_CODEX }}
            />

            {/* NACA 2412 Airfoil Quill-Pen Iron-Gall Ink Stroke */}
            <m.path
              d={foilPath}
              fill="none"
              stroke="#2b1d11"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ pathLength: 0, opacity: 0.9 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.82, delay: 0.28, ease: EASE_CODEX }}
            />

            {/* 25% MAC Aerodynamic Center + Lift Vector */}
            <m.circle
              cx="163"
              cy="156"
              r="5"
              fill="#f3e8cf"
              stroke="#8a531e"
              strokeWidth="2"
              initial={{ scale: 0.84, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.26, delay: 0.74, ease: EASE_CODEX }}
            />
            <m.line
              x1="163"
              y1="151"
              x2="163"
              y2="48"
              stroke="#8a531e"
              strokeWidth="1.6"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.34, delay: 0.78, ease: EASE_CODEX }}
            />
            <m.polygon
              points="163,40 158,52 168,52"
              fill="#8a531e"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.96, ease: EASE_CODEX }}
            />
            <m.text
              x="175"
              y="54"
              fill="#8a531e"
              fontFamily="Georgia, serif"
              fontStyle="italic"
              fontSize="12"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.28, delay: 0.96, ease: EASE_CODEX }}
            >
              L · 升力矢量 (25% MAC)
            </m.text>
            <m.text
              x="238"
              y="140"
              fill="#533c26"
              fontFamily="Georgia, serif"
              fontStyle="italic"
              fontSize="11.5"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.28, delay: 0.96, ease: EASE_CODEX }}
            >
              α · 迎角
            </m.text>
          </svg>
        </m.div>

        {/* Bottom Antique Ochre Seal & Motto */}
        <m.div
          className="codex-intro-seal"
          initial={{ opacity: 0, scale: 0.92, y: 8 }}
          animate={
            isUnfolding || isSkipping
              ? { opacity: 0, scale: 0.95, y: 12 }
              : { opacity: 1, scale: 1, y: 0 }
          }
          transition={{ duration: isUnfolding ? 0.28 : 0.42, delay: isUnfolding ? 0 : 0.56, ease: EASE_CODEX }}
        >
          <span
            className="codex-intro-seal-stamp"
            style={
              festivalSpec
                ? ({ '--intro-accent': festivalSpec.accentColor } as CSSProperties)
                : undefined
            }
          >
            {festivalSpec ? `展翼 · ${festivalSpec.shortLabel}` : '展翼 · NACA 2412'}
          </span>
          <span className="codex-intro-seal-caption">正在展开 120 年飞行手稿</span>
        </m.div>
      </div>

      {/* Subtle Skip Control */}
      <m.button
        type="button"
        className="codex-intro-skip"
        initial={{ opacity: 0 }}
        animate={{ opacity: isUnfolding || isSkipping ? 0 : 0.92 }}
        transition={{ duration: 0.3, delay: isUnfolding ? 0 : 0.22 }}
        onClick={e => {
          e.stopPropagation();
          handleSkip();
        }}
      >
        跳过开场 · Esc
      </m.button>
    </m.div>
  );
}
