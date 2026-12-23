import {forwardRef} from 'react';
import type {Livery} from './play-data';

// The same high-wing trainer silhouette used for the procedural 3D model.
export const PlaneDrawing = forwardRef<SVGSVGElement, {paint: Livery}>(({paint}, ref) => (
  <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600" width="900" height="600" role="img" aria-label={'航模涂装预览 '+paint.registration}>
    <rect width="900" height="600" fill="#141414"/>
    <g stroke="#34383b" strokeWidth="2" strokeLinejoin="round">
      <path d="M437 416 L276 476 L276 499 L441 482 L459 482 L624 499 L624 476 L463 416Z" fill={paint.wing}/>
      <path d="M432 200 L80 257 L80 325 L437 308 L463 308 L820 325 L820 257 L468 200Z" fill={paint.wing}/>
      {paint.pattern === 'tips' && <g fill={paint.accent}><path d="M80 257L158 244V321L80 325Z"/><path d="M820 257L742 244V321L820 325Z"/></g>}
      {paint.pattern === 'bands' && <g fill={paint.accent}><path d="M184 240L222 234V318L184 320Z"/><path d="M716 240L678 234V318L716 320Z"/></g>}
      <path d="M450 73 Q470 76 476 156 L471 306 L459 483 Q450 514 441 483 L429 306 L424 156 Q430 76 450 73Z" fill={paint.body}/>
      <path d="M431 172 Q450 158 469 172L467 214Q450 224 433 214Z" fill="#263b48"/>
      <path d="M450 362L456 475L450 496L444 475Z" fill={paint.accent}/>
      <path d="M437 304L90 321 M463 304L810 321" fill="none" stroke="#646c71" strokeWidth="1"/>
      <path d="M404 96 Q450 85 496 96 Q450 107 404 96Z" fill="#434343"/>
      <ellipse cx="450" cy="96" rx="8" ry="13" fill={paint.accent}/>
    </g>
    <text x="565" y="287" fill="#17191c" fontFamily="Arial,sans-serif" fontWeight="600" fontSize="23" textAnchor="middle">{paint.registration}</text>
    <text x="40" y="550" fill="#a4a4a4" fontFamily="Arial,sans-serif" fontSize="15">ZHANYI AEROLAB</text>
    <text x="860" y="550" textAnchor="end" fill="#a4a4a4" fontFamily="Arial,sans-serif" fontSize="15">{paint.registration}</text>
  </svg>
));
