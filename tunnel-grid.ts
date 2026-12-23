import type { Point } from './foil-math';
import { Fluid } from './tunnel-euler.js';
import { tunnel } from './tunnel-flow';

const cell = 6;
const columns = Math.ceil(tunnel.width / cell);
const rows = Math.ceil(tunnel.height / cell);
const dt = 1 / 60;

function contains([x, y]: Point, polygon: Point[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i], [c, d] = polygon[j];
    if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) inside = !inside;
  }
  return inside;
}

export function createTunnelGrid(profiles: Point[][], angle: number, speed: number) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const polygons = profiles.map(profile => profile.map(([x, y]): Point => [
    tunnel.cx + x * cos - y * sin, tunnel.cy + x * sin + y * cos,
  ]));
  const fluid = new Fluid(1.225, columns, rows, cell);
  const stride = fluid.numY;
  // Compress the playback speed so the injected smoke stays visible.
  const inlet = speed * 35;
  for (let x = 0; x < fluid.numX; x++) for (let y = 0; y < stride; y++) {
    const point: Point = [(x - .5) * cell, (y - .5) * cell];
    fluid.s[x * stride + y] = Number(x > 0 && y > 0 && y < stride - 1 &&
      !polygons.some(polygon => contains(point, polygon)));
  }
  for (let x = 1; x < fluid.numX; x++) for (let y = 1; y <= rows; y++) {
    const i = x * stride + y;
    fluid.u[i] = fluid.s[i] && (x === 1 || fluid.s[i - stride]) ? inlet : 0;
  }
  const layer = document.createElement('canvas');
  layer.width = columns;
  layer.height = rows;
  const context = layer.getContext('2d')!;
  const image = context.createImageData(columns, rows);
  let phase = 0;
  return {
    advance(steps: number) {
      for (let i = 0; i < steps; i++) {
        phase++;
        for (let y = 1; y <= rows; y++) {
          fluid.u[stride + y] = inlet;
          fluid.m[y] = y % 5 === 2 ? .15 + .12 * Math.sin(phase * .14 + y * .2) : 1;
        }
        fluid.simulate(dt, 0, 24);
      }
    },
    draw(ctx: CanvasRenderingContext2D) {
      for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
        const i = (x + 1) * stride + y + 1, p = (x + y * columns) * 4;
        image.data[p] = 166;
        image.data[p + 1] = 220;
        image.data[p + 2] = 238;
        image.data[p + 3] = fluid.s[i] ? Math.pow(Math.max(0, 1 - fluid.m[i]), .8) * 205 : 0;
      }
      context.putImageData(image, 0, 0);
      ctx.drawImage(layer, 0, 0, columns * cell, rows * cell);
    },
  };
}
