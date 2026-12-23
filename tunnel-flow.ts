import type { Point } from './foil-math';

export const tunnel = { width: 760, height: 380, cx: 310, cy: 195, chord: 220 };
const inlet = 12;
const outlet = 748;
const pitch = 17;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function blendAircraftEdge(profile: number[], start: number, end: number, sign: number, center: number, wakeCenter: number) {
  // Extend steep parts of the silhouette into the approaching flow and wake.
  // The wider downstream influence avoids a straight drop behind the fin.
  return profile.map((_, x) => {
    const baseline = sign * (wakeCenter - center) * smooth((x - end) / 170);
    let offset = baseline;
    for (let i = Math.max(start, x - 160); i <= Math.min(end, x + 100); i++) {
      const distance = (x - i) / (x >= i ? 160 : 100);
      offset = Math.max(offset, sign * (profile[i] - center) - 95 * distance ** 2);
    }
    return center + sign * offset;
  });
}

// Construct schematic, obstacle-aware paths in screen space. Each branch
// follows the outline until the tail or the indicated separation station.
export function makeTunnelFlow(profiles: Point[][], angle: number, stalled: boolean, lift: number, separationStation?: Point) {
  const { cx, cy } = tunnel;
  const c = Math.cos(angle), s = Math.sin(angle);
  const rotate = ([x,y]: Point): Point => [cx + x*c - y*s, cy + x*s + y*c];
  const outlines = profiles.map(profile => profile.map(rotate));
  const outline = outlines.flat();
  const nose = outline.reduce((a, b) => a[0] < b[0] ? a : b);
  const tail = outline.reduce((a, b) => a[0] > b[0] ? a : b);
  function surface(x: number, upper: boolean) {
    if (x <= nose[0]) return nose[1];
    if (x >= tail[0]) return tail[1];
    let edge = upper ? Infinity : -Infinity;
    for (const profile of outlines) profile.forEach(([a, b], index) => {
      const [d, e] = profile[(index + 1) % profile.length];
      if (Math.min(a, d) <= x && x < Math.max(a, d)) {
        const y = mix(b, e, (x - a) / (d - a));
        edge = upper ? Math.min(edge, y) : Math.max(edge, y);
      }
    });
    return Number.isFinite(edge) ? edge : cy;
  }
  const splitX = separationStation ? rotate(separationStation)[0] : mix(nose[0], tail[0], .46);
  const upper = angle >= 0;
  const splitY = surface(splitX, upper);
  const endY = cy + 10 * lift;
  const topEdge = Array.from({length: outlet + 2}, (_, x) => surface(x, true));
  const lowerEdge = Array.from({length: outlet + 2}, (_, x) => surface(x, false));
  const start = Math.ceil(nose[0]), end = Math.floor(tail[0]);
  const aircraftTop = separationStation && blendAircraftEdge(topEdge, start, end, -1, cy, endY);
  const aircraftBottom = separationStation && blendAircraftEdge(lowerEdge, start, end, 1, cy, endY);
  return {
    separation: stalled ? [splitX, splitY] as Point : null,
    sample(x: number, lane: number, top: boolean, time: number) {
      const sign = top ? -1 : 1;
      const gap = 5 + lane * pitch;
      const incident = cy + sign * gap;
      const follows = 1 - lane / 10;
      const separating = stalled && top === upper;
      const downstream = Math.max(0, x - splitX);
      const wake = separating ? smooth(downstream / 140) * Math.max(0, 1 - lane / 5) : 0;
      const profile = top ? topEdge : lowerEdge;
      const column = Math.floor(x);
      const boundary = mix(profile[column], profile[column + 1], x - column);
      let edge: number;
      const aircraftEdge = top ? aircraftTop : aircraftBottom;
      if (aircraftEdge) edge = mix(aircraftEdge[column], aircraftEdge[column + 1], x - column);
      else if (x < nose[0]) edge = mix(cy, nose[1], smooth((x - nose[0] + 105) / 105));
      else if (x <= tail[0]) edge = boundary;
      else edge = mix(tail[1], endY, smooth((x - tail[0]) / 235));
      if (separating && downstream > 0) {
        const detached = mix(splitY, endY, smooth(downstream / 310)) +
          sign * smooth(downstream / 210) * (26 + 9 * Math.sin(downstream / 25 - time * 3 + lane * .24));
        edge = top ? Math.min(edge, detached) : Math.max(edge, detached);
      }
      const y = mix(incident, edge + sign * gap, follows);
      const clear = x >= nose[0] && x <= tail[0] ? boundary + sign * 4 : y;
      return { y: top ? Math.min(y, clear) : Math.max(y, clear), wake };
    },
  };
}

type SmokeSample = { x: number; y: number; width: number; density: number };

function drawRibbon(ctx: CanvasRenderingContext2D, samples: SmokeSample[], scale: number) {
  ctx.beginPath();
  samples.forEach(({ x, y, width, density }, i) => {
    const edge = y - width * scale * density;
    if (i === 0) ctx.moveTo(x, edge);
    else ctx.lineTo(x, edge);
  });
  for (let i = samples.length - 1; i >= 0; i--) {
    const { x, y, width, density } = samples[i];
    ctx.lineTo(x, y + width * scale * density);
  }
  ctx.closePath();
  ctx.fill();
}

export function makeSmokeRenderer() {
  return (ctx: CanvasRenderingContext2D, flow: ReturnType<typeof makeTunnelFlow>, mode: 'smoke' | 'lines', travel: number, time: number) => {
    for (const top of [true, false]) {
      for (let lane = 0; lane < 9; lane++) {
        if (mode === 'lines') {
          for (let x = inlet; x < outlet; x += 4) {
            const next = Math.min(x + 4, outlet);
            const a = flow.sample(x, lane, top, time);
            const b = flow.sample(next, lane, top, time);
            ctx.strokeStyle = a.wake > .18 ? '#f5a27e' : '#75c2db';
            ctx.globalAlpha = .35 + .5 * Math.sin((x - travel + lane * 3) * .043) ** 2;
            ctx.beginPath();
            ctx.moveTo(x, a.y);
            ctx.lineTo(next, b.y);
            ctx.stroke();
          }
        } else {
          const samples: SmokeSample[] = [];
          const phase = lane * 2.17 + (top ? 0 : 1.7);
          const separation = flow.separation;
          const showsWake = separation && flow.sample(outlet, lane, top, time).wake > 0;
          const color = ctx.createLinearGradient(inlet, 0, outlet, 0);
          color.addColorStop(0, 'rgba(164,217,232,.46)');
          if (showsWake) {
            const start = (separation[0] - inlet) / (outlet - inlet);
            color.addColorStop(start, 'rgba(173,220,231,.39)');
            color.addColorStop(start + .2, 'rgba(235,174,148,.32)');
            color.addColorStop(1, 'rgba(229,168,145,.07)');
          } else color.addColorStop(1, 'rgba(190,222,230,.16)');

          for (let x = inlet; x <= outlet; x += 4) {
            const { y, wake } = flow.sample(x, lane, top, time);
            const progress = (x - inlet) / (outlet - inlet);
            const drift = (x - travel) * .031 + phase;
            const texture = Math.sin(drift) + .45 * Math.sin(drift * 2 + phase);
            samples.push({
              x,
              y: y + (0.15 + 2.7 * wake) * texture * progress,
              width: 1.3 + 2.8 * progress + 11 * wake,
              density: 1 + (.13 + .15 * wake) * texture * smooth(progress * 5),
            });
          }
          ctx.fillStyle = color;
          // Translucent layers soften the edges without blurring the foil or arrows.
          for (const [width, opacity] of [[2, .10], [1.55, .14], [1.18, .22], [.8, .34], [.38, .5]]) {
            ctx.globalAlpha = opacity;
            drawRibbon(ctx, samples, width);
          }
        }
      }
    }
    ctx.globalAlpha = 1;
  };
}
