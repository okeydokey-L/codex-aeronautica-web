export class Fluid {
  constructor(density: number, numX: number, numY: number, cellSize: number);
  readonly numX: number;
  readonly numY: number;
  readonly u: Float32Array;
  readonly v: Float32Array;
  readonly s: Float32Array;
  readonly m: Float32Array;
  simulate(dt: number, gravity: number, iterations: number): void;
}
