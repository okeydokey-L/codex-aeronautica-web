import { useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { getFestivalSpec } from './codex-festivals';
import type { FestivalId } from './codex-festivals';

const EASE_UI = [0.23, 1, 0.32, 1] as const;

interface SnowFlake {
  x: number;
  y: number;
  size: number;
  vy: number;
  vx: number;
  phase: number;
  freq: number;
  alpha: number;
  crystal: boolean;
  rot: number;
  vrot: number;
}

/**
 * Create offscreen warm ivory-gold bokeh sprite (zero cold-blue/cold-white on parchment).
 */
function createWarmFlakeSprite(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 15);
    grad.addColorStop(0, 'rgba(246, 238, 216, 0.96)');
    grad.addColorStop(0.5, 'rgba(216, 188, 132, 0.65)');
    grad.addColorStop(1, 'rgba(216, 188, 132, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(16, 16, 15, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

/**
 * Create offscreen antique copperplate 6-fold dendritic snowflake sprite in champagne-gold & warm ivory.
 */
function createGoldCrystalSprite(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.translate(32, 32);
    ctx.strokeStyle = 'rgba(182, 143, 72, 0.92)';
    ctx.fillStyle = 'rgba(246, 238, 216, 0.96)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Central hexagonal plate
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      const px = Math.cos(a) * 4.8;
      const py = Math.sin(a) * 4.8;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 6 main spokes with two tiers of tapered fern-like branches + diamond tips
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const pa = a + Math.PI / 3;
      const pb = a - Math.PI / 3;

      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.moveTo(ca * 4.6, sa * 4.6);
      ctx.lineTo(ca * 24.5, sa * 24.5);
      ctx.stroke();

      // Inner & outer dendritic branches
      for (const [dist, len, lw] of [
        [10.5, 6.4, 1.15],
        [17.5, 4.8, 0.95],
      ] as const) {
        const bx = ca * dist;
        const by = sa * dist;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(pa) * len, by + Math.sin(pa) * len);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(pb) * len, by + Math.sin(pb) * len);
        ctx.stroke();
      }

      // Fine diamond finial tip
      const tx = ca * 25.5;
      const ty = sa * 25.5;
      ctx.beginPath();
      ctx.arc(tx, ty, 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return c;
}

/**
 * Lightweight 60fps warm ivory-gold snowfall & star-crystal canvas
 * (pre-rendered offscreen sprites, zero per-frame gradient allocations, pauses when tab is hidden).
 */
export function CodexWinterSnowfall() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bokehSprite = createWarmFlakeSprite();
    const crystalSprite = createGoldCrystalSprite();

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let flakes: SnowFlake[] = [];

    const seedFlakes = (w: number, h: number) => {
      const count = w < 768 ? 16 : 28;
      const list: SnowFlake[] = [];
      for (let i = 0; i < count; i++) {
        const tier = i < count * 0.54 ? 0 : i < count * 0.82 ? 1 : 2;
        const crystal = tier === 2;
        list.push({
          x: Math.random() * w,
          y: Math.random() * h,
          size: tier === 0 ? 5 + Math.random() * 4 : tier === 1 ? 8 + Math.random() * 4 : 13 + Math.random() * 5,
          vy: 14 + Math.random() * 14,
          vx: -4 + Math.random() * 8,
          phase: Math.random() * Math.PI * 2,
          freq: 0.4 + Math.random() * 0.55,
          alpha: 0.34 + Math.random() * 0.24,
          crystal,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.45,
        });
      }
      flakes = list;
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (flakes.length === 0) seedFlakes(width, height);
    };

    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    let last = performance.now();
    let hidden = document.hidden;

    const onVis = () => {
      hidden = document.hidden;
      if (!hidden) last = performance.now();
    };
    document.addEventListener('visibilitychange', onVis);

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (hidden) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;

      ctx.clearRect(0, 0, width, height);
      const t = now * 0.001;

      for (const f of flakes) {
        f.y += f.vy * dt;
        f.x += (f.vx + Math.sin(t * f.freq + f.phase) * 10) * dt;
        f.rot += f.vrot * dt;

        if (f.y > height + 16) {
          f.y = -16;
          f.x = Math.random() * width;
        }
        if (f.x < -16) f.x = width + 16;
        if (f.x > width + 16) f.x = -16;

        ctx.save();
        ctx.globalAlpha = f.alpha;
        if (f.crystal) {
          ctx.translate(f.x, f.y);
          ctx.rotate(f.rot);
          ctx.drawImage(crystalSprite, -f.size * 0.5, -f.size * 0.5, f.size, f.size);
        } else {
          ctx.drawImage(bokehSprite, f.x - f.size * 0.5, f.y - f.size * 0.5, f.size, f.size);
        }
        ctx.restore();
      }
    };

    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return <canvas ref={canvasRef} className="codex-winter-snow" aria-hidden="true" />;
}

const FESTIVAL_CORNER_ART: Record<Exclude<FestivalId, 'none'>, string> = {
  'winter-holiday': '/media/embed-winter-solstice.webp',
  'spring-festival': '/media/embed-spring-plum.webp',
  'aviation-day': '/media/embed-aviation-feather.webp',
  'mid-autumn': '/media/embed-midautumn-osmanthus.webp',
  'national-day': '/media/embed-national-clouds.webp',
  'qingming-kite': '/media/embed-qingming-kite.webp',
};

/**
 * Collision-free fine-art manuscript corner marginalia embedded flush inside a single
 * unoccupied card corner ('tr' or 'bl') across all 6 festivals.
 */
export function CodexCardSeasonEmbed({
  festival,
  variant = 'card',
  placement = 'tr',
}: {
  festival: FestivalId;
  variant?: 'card' | 'plate';
  placement?: 'tr' | 'bl';
}) {
  if (festival === 'none') return null;
  const artSrc = FESTIVAL_CORNER_ART[festival];

  return (
    <div
      className={`codex-season-embed codex-season-embed-${variant} codex-embed-theme-${festival}`}
      aria-hidden="true"
    >
      <div className={`codex-embed-corner codex-embed-${placement}`}>
        <img
          src={artSrc}
          alt=""
          className="codex-embed-img"
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      </div>
    </div>
  );
}

/**
 * Restrained 1-line manuscript rubrication note tucked inside Hero copy when a festival livery is active.
 */
export function CodexFestivalEditionNote({
  festival,
  reduced = false,
}: {
  festival: FestivalId;
  reduced?: boolean;
}) {
  const spec = useMemo(() => getFestivalSpec(festival), [festival]);

  return (
    <AnimatePresence mode="wait">
      {spec && (
        <m.div
          key={spec.id}
          className="codex-festival-edition-note"
          initial={reduced ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? undefined : { opacity: 0, y: -3 }}
          transition={{ duration: 0.22, ease: EASE_UI }}
        >
          <span
            className="codex-edition-gem"
            style={{ background: spec.accentColor }}
            aria-hidden="true"
          />
          <span className="codex-edition-latin">{spec.subtitle}</span>
          <span className="codex-edition-sep" aria-hidden="true">·</span>
          <strong className="codex-edition-livery">{spec.liveryName}</strong>
          <span className="codex-edition-date">{spec.dateHint}</span>
        </m.div>
      )}
    </AnimatePresence>
  );
}
