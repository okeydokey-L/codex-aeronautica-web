import type { Point } from './foil-math';

// Side profile stations from the trainer blueprint, in its SVG coordinates.
const parts: { points: Point[]; fill: string }[] = [
  { points: [[854,248],[882,188],[889,185],[912,188],[918,252]], fill: '#4a849e' },
  { points: [[836,251],[914,247],[927,251],[914,255],[836,256]], fill: '#9eb5c1' },
  { points: [[554,260],[568,249],[591,246],[624,243],[656,230],[736,230],[776,240],[920,251],[920,261],[776,278],[736,282],[656,282],[624,281],[590,278],[568,271]], fill: '#344958' },
  { points: [[628,243],[656,233],[672,233],[672,249],[628,249]], fill: '#172632' },
  { points: [[654,228],[675,222],[696,222],[717,224],[738,228],[707,230],[679,230]], fill: '#c3d1d8' },
];
const scale = .91;
const position = ([x,y]: Point): Point => [(x - 683) * scale, (y - 250) * scale];
export const trainerProfile = parts.map(part => ({ ...part, points: part.points.map(position) }));
export const trainerOutlines = trainerProfile.map(part => part.points);
export const trainerSeparationStation = position([692, 222]);

export function drawTrainer(ctx: CanvasRenderingContext2D) {
  const move = (x:number,y:number) => ctx.moveTo(...position([x,y]));
  const line = (x:number,y:number) => ctx.lineTo(...position([x,y]));
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#a6bbc7';
  ctx.beginPath();
  move(562,235); line(562,285);
  move(683,280); line(700,302);
  move(847,269); line(858,284);
  ctx.stroke();
  for (const [x,y,r] of [[700,303,9],[858,285,4]]) {
    ctx.beginPath();
    ctx.arc(...position([x,y]), r * scale, 0, 2*Math.PI);
    ctx.fillStyle = '#17222b';
    ctx.fill();
    ctx.stroke();
  }
  for (const part of trainerProfile) {
    ctx.beginPath();
    ctx.moveTo(...part.points[0]);
    for (const point of part.points.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    ctx.fillStyle = part.fill;
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  move(575,261); line(778,259); line(913,255);
  ctx.strokeStyle = '#65bbe3';
  ctx.stroke();
}
