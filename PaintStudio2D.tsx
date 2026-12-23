import { useRef, useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { defaultLivery, LIVERY_KEY, loadLivery } from './play-data';
import { saveFile } from './tool-utils';
import type { Livery } from './play-data';
import { AIRCRAFT_CATALOG, getAircraftSpec, loadAircraftId, saveAircraftId } from './aircraft-catalog';
import type { AircraftId } from './aircraft-catalog';

const PRESETS: { name: string; livery: Partial<Livery> }[] = [
  { name: '展翼天蓝', livery: { body: '#e4e7e9', wing: '#dce4e8', accent: '#4cb3f0', pattern: 'tips' } },
  { name: '日落橙', livery: { body: '#f2f0eb', wing: '#e8e4dc', accent: '#f97316', pattern: 'bands' } },
  { name: '碳黑竞速', livery: { body: '#242930', wing: '#1c2128', accent: '#22d3ee', pattern: 'bands' } },
  { name: '极地红白', livery: { body: '#f8fafc', wing: '#f1f5f9', accent: '#ef4444', pattern: 'tips' } },
];

/**
 * 多机型 2D 涂装设计器（1:1 同比例俯视 + 侧视精绘蓝图，严格 <clipPath> 裁剪防溢出，实时同步至 3D 展示台）
 */
export default function PaintStudio2D({
  livery: controlled,
  onChange,
  aircraftId: controlledAircraft,
  onAircraftChange,
}: {
  livery?: Livery;
  onChange?: (next: Livery) => void;
  aircraftId?: AircraftId;
  onAircraftChange?: (next: AircraftId) => void;
}) {
  const [internal, setInternal] = useState<Livery>(loadLivery);
  const [internalAircraft, setInternalAircraft] = useState<AircraftId>(loadAircraftId);
  const [status, setStatus] = useState('');
  const svgRef = useRef<SVGSVGElement>(null);

  const livery = controlled ?? internal;
  const aircraftId = controlledAircraft ?? internalAircraft;
  const spec = getAircraftSpec(aircraftId);

  function selectAircraft(next: AircraftId) {
    setInternalAircraft(next);
    onAircraftChange?.(next);
    saveAircraftId(next);
    setStatus(`已切换为「${getAircraftSpec(next).name}」，3D 展示台将同步切换。`);
  }

  function update(patch: Partial<Livery>) {
    const next: Livery = { ...livery, ...patch };
    setInternal(next);
    onChange?.(next);
    try {
      localStorage.setItem(LIVERY_KEY, JSON.stringify(next));
      setStatus('已实时同步至 3D 展示台。');
    } catch {
      setStatus('本地存储不可用，当前涂装仅保留在本次页面。');
    }
  }

  function exportSvg() {
    if (!svgRef.current) return;
    const xml = new XMLSerializer().serializeToString(svgRef.current);
    saveFile(`zhanyi-${aircraftId}-${livery.registration || 'custom'}.svg`, xml, 'image/svg+xml;charset=utf-8');
  }

  function exportPng() {
    if (!svgRef.current) return;
    const xml = new XMLSerializer().serializeToString(svgRef.current);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1920;
      canvas.height = 1040;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(png => {
          if (png) saveFile(`zhanyi-${aircraftId}-${livery.registration || 'custom'}.png`, png, 'image/png');
        }, 'image/png');
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  const hex = livery.wing.replace('#', '');
  const lum =
    0.299 * parseInt(hex.slice(0, 2), 16) +
    0.587 * parseInt(hex.slice(2, 4), 16) +
    0.114 * parseInt(hex.slice(4, 6), 16);
  const regInk = lum > 135 ? '#121820' : '#f1f5f9';
  const finColor = livery.pattern === 'plain' ? livery.body : livery.accent;

  return (
    <section className="play-experience" aria-labelledby="paint-title">
      <div className="play-heading">
        <div>
          <h2 id="paint-title">涂装设计器</h2>
          <p>支持 6 款经典航模与实测 CAD 自由切换与涂装定制，修改将实时同步到 3D 展示台。</p>
        </div>
        <span className="play-caption">1:1 精绘蓝图 · 裁剪防溢出</span>
      </div>

      <div className="preset-row aircraft-selector" role="group" aria-label="选择机型">
        {AIRCRAFT_CATALOG.map(a => (
          <button
            key={a.id}
            aria-pressed={aircraftId === a.id}
            onClick={() => selectAircraft(a.id)}
          >
            {a.name}
          </button>
        ))}
      </div>

      <div className="play-layout">
        <div className="play-stage">
          <svg
            ref={svgRef}
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 960 520"
            className="paint-canvas"
            style={{ width: '100%', height: 'auto', display: 'block' }}
            role="img"
            aria-label={`${spec.name}涂装预览，编号 ${livery.registration || '无'}`}
          >
            <defs>
              {/* Shared glossy composite shading & smoked glass canopy gradient */}
              <linearGradient id="bp-gloss" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
                <stop offset="48%" stopColor="#ffffff" stopOpacity="0.02" />
                <stop offset="100%" stopColor="#000000" stopOpacity="0.24" />
              </linearGradient>
              <linearGradient id="bp-canopy" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#334f6b" />
                <stop offset="48%" stopColor="#141e29" />
                <stop offset="100%" stopColor="#090e14" />
              </linearGradient>
              <pattern id="bp-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#d5c3a0" strokeWidth="0.9" />
              </pattern>
              <filter id="bp-shadow" x="-8%" y="-8%" width="116%" height="116%">
                <feDropShadow dx="0" dy="5" stdDeviation="5" floodColor="#3b2814" floodOpacity="0.22" />
              </filter>

              {/* Trainer ClipPaths */}
              <clipPath id="clip-trainer-top-wing">
                <path d="M 48 184 Q 40 186 40 194 L 40 230 Q 40 238 48 240 L 256 258 L 304 258 L 512 240 Q 520 238 520 230 L 520 194 Q 520 186 512 184 L 304 178 L 256 178 Z" />
              </clipPath>
              <clipPath id="clip-trainer-top-fuselage">
                <path d="M 268 90 Q 280 84 292 90 L 302.5 148 L 302.5 258 L 285 442 L 275 442 L 257.5 258 L 257.5 148 Z" />
              </clipPath>
              <clipPath id="clip-trainer-top-hstab">
                <path d="M 205 400 L 275 392 L 285 392 L 355 400 Q 360 401 360 406 L 360 424 Q 360 429 355 430 L 285 436 L 275 436 L 205 430 Q 200 429 200 424 L 200 406 Q 200 401 205 400 Z" />
              </clipPath>
              <clipPath id="clip-trainer-side-fuselage">
                <path d="M 568 249 Q 590 245 624 243 L 656 230 L 736 230 L 776 240 L 920 251 L 920 261 L 776 278 L 736 282 L 656 282 L 624 281 Q 590 278 568 271 Z" />
              </clipPath>
              <clipPath id="clip-trainer-side-vstab">
                <path d="M 854 248 L 882 188 Q 886 184 892 185 L 912 188 L 918 252 Z" />
              </clipPath>

              {/* Glider ClipPaths */}
              <clipPath id="clip-glider-top-wing">
                <path d="M 30 226 Q 26 230 28 236 L 34 246 Q 38 250 48 250 L 146 254 L 266 258 L 294 258 L 414 254 L 512 250 Q 522 250 526 246 L 532 236 Q 534 230 530 226 L 414 218 L 294 214 L 266 214 L 146 218 Z" />
              </clipPath>
              <clipPath id="clip-glider-top-fuselage">
                <path d="M 274 134 Q 280 128 286 134 L 291 182 L 290 256 L 285 332 L 282.5 446 L 277.5 446 L 275 332 L 270 256 L 269 182 Z" />
              </clipPath>
              <clipPath id="clip-glider-top-hstab">
                <path d="M 226 432 L 276 426 L 284 426 L 334 432 Q 337 433 337 437 L 337 443 Q 337 446 334 447 L 284 449 L 276 449 L 226 447 Q 223 446 223 443 L 223 437 Q 223 433 226 432 Z" />
              </clipPath>
              <clipPath id="clip-glider-side-fuselage">
                <path d="M 590 278 Q 618 267 664 266 L 716 267 L 766 273 L 904 275 L 904 282 L 766 286 L 716 293 L 664 294 Q 618 292 590 285 Z" />
              </clipPath>
              <clipPath id="clip-glider-side-vstab">
                <path d="M 862 276 L 886 228 Q 889 224 894 225 L 906 227 L 903 277 Z" />
              </clipPath>

              {/* Aerobatic ClipPaths */}
              <clipPath id="clip-aero-top-wing">
                <path d="M 55 194 Q 49 197 49 205 L 49 235 Q 49 243 56 246 L 254 275 L 306 275 L 504 246 Q 511 243 511 235 L 511 205 Q 511 197 505 194 L 306 174 L 254 174 Z" />
              </clipPath>
              <clipPath id="clip-aero-top-fuselage">
                <path d="M 267 96 Q 280 88 293 96 L 303 156 L 302 252 L 285 456 L 275 456 L 258 252 L 257 156 Z" />
              </clipPath>
              <clipPath id="clip-aero-top-hstab">
                <path d="M 200 412 L 274 394 L 286 394 L 360 412 Q 364 414 364 419 L 364 437 Q 364 442 359 443 L 286 452 L 274 452 L 201 443 Q 196 442 196 437 L 196 419 Q 196 414 200 412 Z" />
              </clipPath>
              <clipPath id="clip-aero-side-fuselage">
                <path d="M 554 249 Q 576 241 614 239 L 696 239 L 766 244 L 916 254 L 916 266 L 766 278 L 696 283 L 614 283 Q 576 280 554 271 Z" />
              </clipPath>
              <clipPath id="clip-aero-side-vstab">
                <path d="M 848 252 L 882 184 Q 886 180 892 181 L 914 185 L 918 256 Z" />
              </clipPath>

              {/* Flying Wing ClipPaths */}
              <clipPath id="clip-fw-top-wing">
                <path d="M 60 282 L 252 162 L 280 156 L 308 162 L 500 282 L 500 335 L 308 312 L 280 314 L 252 312 L 60 335 Z" />
              </clipPath>
              <clipPath id="clip-fw-top-fuselage">
                <path d="M 271 142 Q 280 132 289 142 L 308 188 L 310 264 L 296 332 L 280 338 L 264 332 L 250 264 L 252 188 Z" />
              </clipPath>
              <clipPath id="clip-fw-side-fuselage">
                <path d="M 628 268 Q 656 247 716 245 L 788 249 L 832 257 L 832 275 L 788 282 L 716 284 Q 656 283 628 274 Z" />
              </clipPath>
              <clipPath id="clip-fw-side-vstab">
                <path d="M 768 272 L 800 212 Q 804 208 810 209 L 826 213 L 820 278 L 804 282 Z" />
              </clipPath>
            </defs>

            <rect width="960" height="520" fill="#ecdfc1" />
            <rect width="960" height="520" fill="url(#bp-grid)" />

            <g fill="#755b3e" fontFamily="Georgia, system-ui, serif" fontSize="11.2" letterSpacing="1.2">
              <text x="36" y="36">TOP VIEW / 俯视图 · {spec.englishName}</text>
              <text x="548" y="152">SIDE PROFILE / 侧视图 (1:1 同比例)</text>
              <text x="36" y="494">ZHANYI AEROLAB · LIVERY STUDIO · {spec.airfoil}</text>
            </g>

            {/* ======================== 1. TRAINER & KT TRACTOR ======================== */}
            {(aircraftId === 'trainer' || aircraftId === 'kt-tractor') && (
              <>
                <g filter="url(#bp-shadow)">
                  <ellipse cx="280" cy="81" rx="54" ry="3.5" fill="#2b333d" stroke="#5c6c7e" strokeWidth="1.2" />
                  <path d="M 271 90 Q 280 65 289 90 Z" fill={livery.accent} stroke="#141a21" strokeWidth="1.3" />

                  <g clipPath="url(#clip-trainer-top-fuselage)">
                    <rect x="250" y="80" width="60" height="370" fill={livery.body} />
                    {livery.pattern !== 'plain' && <rect x="275" y="84" width="10" height="72" fill={livery.accent} opacity="0.9" />}
                    <rect x="250" y="80" width="60" height="370" fill="url(#bp-gloss)" />
                  </g>
                  <path d="M 268 90 Q 280 84 292 90 L 302.5 148 L 302.5 258 L 285 442 L 275 442 L 257.5 258 L 257.5 148 Z" fill="none" stroke="#182028" strokeWidth="1.8" />
                  <path d="M 263 154 Q 280 144 297 154 L 300 178 L 260 178 Z" fill="url(#bp-canopy)" stroke="#2f3f50" strokeWidth="1.1" />

                  <g clipPath="url(#clip-trainer-top-hstab)">
                    <rect x="196" y="388" width="168" height="52" fill={livery.wing} />
                    {livery.pattern === 'tips' && (<><rect x="196" y="388" width="28" height="52" fill={livery.accent} /><rect x="336" y="388" width="28" height="52" fill={livery.accent} /></>)}
                    {livery.pattern === 'bands' && <rect x="196" y="400" width="168" height="12" fill={livery.accent} />}
                    <rect x="196" y="388" width="168" height="52" fill="url(#bp-gloss)" />
                  </g>
                  <path d="M 205 400 L 275 392 L 285 392 L 355 400 Q 360 401 360 406 L 360 424 Q 360 429 355 430 L 285 436 L 275 436 L 205 430 Q 200 429 200 424 L 200 406 Q 200 401 205 400 Z" fill="none" stroke="#182028" strokeWidth="1.8" />
                  <line x1="205" y1="420" x2="355" y2="420" stroke="#182028" strokeWidth="1" strokeDasharray="4 3" opacity="0.45" />

                  <g clipPath="url(#clip-trainer-top-wing)">
                    <rect x="36" y="174" width="488" height="90" fill={livery.wing} />
                    {livery.pattern === 'tips' && (<><rect x="36" y="174" width="52" height="90" fill={livery.accent} /><rect x="472" y="174" width="52" height="90" fill={livery.accent} /></>)}
                    {livery.pattern === 'bands' && (<><rect x="36" y="185" width="488" height="14" fill={livery.accent} /><rect x="132" y="174" width="22" height="90" fill={livery.accent} opacity="0.88" /><rect x="406" y="174" width="22" height="90" fill={livery.accent} opacity="0.88" /></>)}
                    <rect x="36" y="174" width="488" height="90" fill="url(#bp-gloss)" />
                    <line x1="40" y1="202" x2="520" y2="202" stroke="#182028" strokeWidth="1" opacity="0.2" />
                    <line x1="60" y1="230" x2="215" y2="244" stroke="#182028" strokeWidth="1.1" opacity="0.42" />
                    <line x1="500" y1="230" x2="345" y2="244" stroke="#182028" strokeWidth="1.1" opacity="0.42" />
                    <text x="158" y="226" textAnchor="middle" fill={regInk} fontFamily="system-ui, sans-serif" fontSize="21" fontWeight="800" letterSpacing="2.2">{livery.registration}</text>
                  </g>
                  <path d="M 48 184 Q 40 186 40 194 L 40 230 Q 40 238 48 240 L 256 258 L 304 258 L 512 240 Q 520 238 520 230 L 520 194 Q 520 186 512 184 L 304 178 L 256 178 Z" fill="none" stroke="#182028" strokeWidth="2" />
                  <rect x="277" y="384" width="6" height="58" rx="3" fill={finColor} stroke="#182028" strokeWidth="1.3" />
                </g>

                <g filter="url(#bp-shadow)">
                  <line x1="544" y1="338" x2="928" y2="338" stroke="#2c3642" strokeWidth="1.5" strokeDasharray="6 5" />
                  <g stroke="#8e9aa8" strokeWidth="3.2" strokeLinecap="round">
                    <line x1="600" y1="278" x2="594" y2="328" />
                    <line x1="700" y1="282" x2="714" y2="326" />
                  </g>
                  <circle cx="594" cy="328" r="10" fill="#1b2026" stroke="#6c7a89" strokeWidth="2.2" />
                  <circle cx="714" cy="326" r="12" fill="#1b2026" stroke="#6c7a89" strokeWidth="2.2" />
                  <rect x="559" y="206" width="4.5" height="108" rx="2.2" fill="#2b333d" stroke="#5c6c7e" strokeWidth="1" />
                  <path d="M 568 250 Q 544 260 568 270 Z" fill={livery.accent} stroke="#141a21" strokeWidth="1.3" />

                  <g clipPath="url(#clip-trainer-side-vstab)">
                    <rect x="850" y="180" width="74" height="76" fill={finColor} />
                    <rect x="850" y="180" width="74" height="76" fill="url(#bp-gloss)" />
                    <line x1="898" y1="186" x2="895" y2="250" stroke="#182028" strokeWidth="1.1" opacity="0.45" />
                  </g>
                  <path d="M 854 248 L 882 188 Q 886 184 892 185 L 912 188 L 918 252 Z" fill="none" stroke="#182028" strokeWidth="1.8" />

                  <g clipPath="url(#clip-trainer-side-fuselage)">
                    <rect x="562" y="226" width="364" height="62" fill={livery.body} />
                    {livery.pattern !== 'plain' && <path d="M 568 258 L 920 253 L 920 259 L 568 265 Z" fill={livery.accent} />}
                    <rect x="562" y="226" width="364" height="62" fill="url(#bp-gloss)" />
                  </g>
                  <path d="M 568 249 Q 590 245 624 243 L 656 230 L 736 230 L 776 240 L 920 251 L 920 261 L 776 278 L 736 282 L 656 282 L 624 281 Q 590 278 568 271 Z" fill="none" stroke="#182028" strokeWidth="1.8" />
                  <path d="M 628 243 L 656 233 L 672 233 L 672 249 L 628 249 Z" fill="url(#bp-canopy)" stroke="#2f3f50" strokeWidth="1.1" />
                  <rect x="680" y="234" width="44" height="16" rx="3" fill="url(#bp-canopy)" stroke="#2f3f50" strokeWidth="1.1" />
                  <path d="M 654 228 Q 682 217 738 228 Q 692 231 654 228 Z" fill={livery.wing} stroke="#182028" strokeWidth="1.6" />
                  <rect x="862" y="253" width="46" height="5" rx="2.5" fill={livery.wing} stroke="#182028" strokeWidth="1.3" />
                </g>
              </>
            )}

            {/* ======================== 2. GLIDER & KT PUSHER ======================== */}
            {(aircraftId === 'glider' || aircraftId === 'kt-pusher') && (
              <>
                <g stroke="#263240" strokeWidth="1" fill="none">
                  <line x1="28" y1="68" x2="532" y2="68" strokeDasharray="3 4" />
                  <line x1="28" y1="62" x2="28" y2="74" />
                  <line x1="532" y1="62" x2="532" y2="74" />
                </g>
                <text x="280" y="62" textAnchor="middle" fill="#5e7085" fontFamily="system-ui, sans-serif" fontSize="10" letterSpacing="1.2">SPAN 1800 mm</text>

                <g filter="url(#bp-shadow)">
                  <ellipse cx="280" cy="126" rx="34" ry="2.6" fill="#2b333d" stroke="#64748b" strokeWidth="1" />
                  <path d="M 275 134 Q 280 118 285 134 Z" fill={livery.accent} stroke="#121820" strokeWidth="1.2" />

                  <g clipPath="url(#clip-glider-top-fuselage)">
                    <rect x="264" y="126" width="32" height="326" fill={livery.body} />
                    {livery.pattern !== 'plain' && <rect x="277" y="130" width="6" height="58" fill={livery.accent} opacity="0.9" />}
                    <rect x="264" y="126" width="32" height="326" fill="url(#bp-gloss)" />
                  </g>
                  <path d="M 274 134 Q 280 128 286 134 L 291 182 L 290 256 L 285 332 L 282.5 446 L 277.5 446 L 275 332 L 270 256 L 269 182 Z" fill="none" stroke="#182028" strokeWidth="1.6" />
                  <path d="M 273 162 Q 280 144 287 162 L 288 206 Q 280 212 272 206 Z" fill="url(#bp-canopy)" stroke="#385068" strokeWidth="1.1" />
                  <path d="M 276 164 Q 280 154 283 164 L 283 184" fill="none" stroke="#8ec5fc" strokeWidth="1.2" opacity="0.45" />

                  <g clipPath="url(#clip-glider-top-wing)">
                    <rect x="24" y="210" width="512" height="52" fill={livery.wing} />
                    {livery.pattern === 'tips' && (<><rect x="24" y="210" width="56" height="52" fill={livery.accent} /><rect x="480" y="210" width="56" height="52" fill={livery.accent} /></>)}
                    {livery.pattern === 'bands' && (<><rect x="24" y="218" width="512" height="9" fill={livery.accent} /><rect x="136" y="210" width="18" height="52" fill={livery.accent} opacity="0.88" /><rect x="406" y="210" width="18" height="52" fill={livery.accent} opacity="0.88" /></>)}
                    <rect x="24" y="210" width="512" height="52" fill="url(#bp-gloss)" />
                    <line x1="146" y1="216" x2="146" y2="256" stroke="#182028" strokeWidth="1" opacity="0.35" />
                    <line x1="414" y1="216" x2="414" y2="256" stroke="#182028" strokeWidth="1" opacity="0.35" />
                    <line x1="56" y1="244" x2="256" y2="251" stroke="#182028" strokeWidth="1" opacity="0.42" />
                    <line x1="504" y1="244" x2="304" y2="251" stroke="#182028" strokeWidth="1" opacity="0.42" />
                    <text x="195" y="241" textAnchor="middle" fill={regInk} fontFamily="system-ui, sans-serif" fontSize="14.5" fontWeight="800" letterSpacing="2">{livery.registration}</text>
                  </g>
                  <path d="M 30 226 Q 26 230 28 236 L 34 246 Q 38 250 48 250 L 146 254 L 266 258 L 294 258 L 414 254 L 512 250 Q 522 250 526 246 L 532 236 Q 534 230 530 226 L 414 218 L 294 214 L 266 214 L 146 218 Z" fill="none" stroke="#182028" strokeWidth="1.8" />

                  <g clipPath="url(#clip-glider-top-hstab)">
                    <rect x="220" y="424" width="120" height="28" fill={livery.wing} />
                    {livery.pattern === 'tips' && (<><rect x="220" y="424" width="20" height="28" fill={livery.accent} /><rect x="320" y="424" width="20" height="28" fill={livery.accent} /></>)}
                    {livery.pattern === 'bands' && <rect x="220" y="431" width="120" height="7" fill={livery.accent} />}
                    <rect x="220" y="424" width="120" height="28" fill="url(#bp-gloss)" />
                  </g>
                  <path d="M 226 432 L 276 426 L 284 426 L 334 432 Q 337 433 337 437 L 337 443 Q 337 446 334 447 L 284 449 L 276 449 L 226 447 Q 223 446 223 443 L 223 437 Q 223 433 226 432 Z" fill="none" stroke="#182028" strokeWidth="1.6" />
                </g>

                <g filter="url(#bp-shadow)">
                  <line x1="556" y1="306" x2="928" y2="306" stroke="#2c3642" strokeWidth="1.4" strokeDasharray="6 5" />
                  <rect x="582" y="250" width="3.5" height="66" rx="1.8" fill="#2b333d" stroke="#64748b" strokeWidth="0.9" />
                  <path d="M 590 278 Q 574 281.5 590 285 Z" fill={livery.accent} stroke="#121820" strokeWidth="1.1" />

                  <g clipPath="url(#clip-glider-side-vstab)">
                    <rect x="858" y="222" width="52" height="58" fill={finColor} />
                    <rect x="858" y="222" width="52" height="58" fill="url(#bp-gloss)" />
                    <line x1="895" y1="226" x2="893" y2="275" stroke="#182028" strokeWidth="1" opacity="0.45" />
                  </g>
                  <path d="M 862 276 L 886 228 Q 889 224 894 225 L 906 227 L 903 277 Z" fill="none" stroke="#182028" strokeWidth="1.6" />
                  <rect x="884" y="220" width="28" height="4.5" rx="2.2" fill={livery.wing} stroke="#182028" strokeWidth="1.2" />

                  <g clipPath="url(#clip-glider-side-fuselage)">
                    <rect x="586" y="262" width="322" height="36" fill={livery.body} />
                    {livery.pattern !== 'plain' && <path d="M 590 281 L 904 277 L 904 280 L 590 284 Z" fill={livery.accent} />}
                    <rect x="586" y="262" width="322" height="36" fill="url(#bp-gloss)" />
                  </g>
                  <path d="M 590 278 Q 618 267 664 266 L 716 267 L 766 273 L 904 275 L 904 282 L 766 286 L 716 293 L 664 294 Q 618 292 590 285 Z" fill="none" stroke="#182028" strokeWidth="1.6" />
                  <path d="M 604 274 Q 634 257 672 266 L 672 271 Q 636 272 604 274 Z" fill="url(#bp-canopy)" stroke="#385068" strokeWidth="1.1" />
                  <path d="M 616 270 Q 636 261 658 265" fill="none" stroke="#8ec5fc" strokeWidth="1.2" opacity="0.5" />
                  <path d="M 667 265 Q 686 258 712 266 Q 690 268 667 265 Z" fill={livery.wing} stroke="#182028" strokeWidth="1.4" />
                  <line x1="636" y1="295" x2="708" y2="295" stroke="#8e9aa8" strokeWidth="2.5" strokeLinecap="round" />
                </g>
              </>
            )}

            {/* ======================== 3. AEROBATIC ======================== */}
            {aircraftId === 'aerobatic' && (
              <>
                <g stroke="#263240" strokeWidth="1" fill="none">
                  <line x1="49" y1="58" x2="511" y2="58" strokeDasharray="3 4" />
                  <line x1="49" y1="52" x2="49" y2="64" />
                  <line x1="511" y1="52" x2="511" y2="64" />
                </g>
                <text x="280" y="52" textAnchor="middle" fill="#5e7085" fontFamily="system-ui, sans-serif" fontSize="10" letterSpacing="1.2">SPAN 1100 mm</text>

                <g filter="url(#bp-shadow)">
                  <ellipse cx="280" cy="84" rx="60" ry="3.8" fill="#2b333d" stroke="#64748b" strokeWidth="1.2" />
                  <path d="M 269 96 Q 280 68 291 96 Z" fill={livery.accent} stroke="#121820" strokeWidth="1.3" />

                  <g clipPath="url(#clip-aero-top-wing)">
                    <rect x="44" y="170" width="472" height="110" fill={livery.wing} />
                    {livery.pattern === 'tips' && (<><rect x="44" y="170" width="52" height="110" fill={livery.accent} /><rect x="464" y="170" width="52" height="110" fill={livery.accent} /></>)}
                    {livery.pattern === 'bands' && (<><rect x="44" y="188" width="472" height="16" fill={livery.accent} /><rect x="134" y="170" width="22" height="110" fill={livery.accent} opacity="0.88" /><rect x="404" y="170" width="22" height="110" fill={livery.accent} opacity="0.88" /></>)}
                    <rect x="44" y="170" width="472" height="110" fill="url(#bp-gloss)" />
                    <line x1="50" y1="205" x2="510" y2="205" stroke="#182028" strokeWidth="1" opacity="0.22" />
                    <line x1="62" y1="229" x2="246" y2="251" stroke="#182028" strokeWidth="1.2" opacity="0.48" />
                    <line x1="498" y1="229" x2="314" y2="251" stroke="#182028" strokeWidth="1.2" opacity="0.48" />
                    <text x="165" y="232" textAnchor="middle" fill={regInk} fontFamily="system-ui, sans-serif" fontSize="20" fontWeight="800" letterSpacing="2.2">{livery.registration}</text>
                  </g>
                  <path d="M 55 194 Q 49 197 49 205 L 49 235 Q 49 243 56 246 L 254 275 L 306 275 L 504 246 Q 511 243 511 235 L 511 205 Q 511 197 505 194 L 306 174 L 254 174 Z" fill="none" stroke="#182028" strokeWidth="1.9" />

                  <g clipPath="url(#clip-aero-top-hstab)">
                    <rect x="192" y="390" width="176" height="66" fill={livery.wing} />
                    {livery.pattern === 'tips' && (<><rect x="192" y="390" width="28" height="66" fill={livery.accent} /><rect x="340" y="390" width="28" height="66" fill={livery.accent} /></>)}
                    {livery.pattern === 'bands' && <rect x="192" y="408" width="176" height="13" fill={livery.accent} />}
                    <rect x="192" y="390" width="176" height="66" fill="url(#bp-gloss)" />
                  </g>
                  <path d="M 200 412 L 274 394 L 286 394 L 360 412 Q 364 414 364 419 L 364 437 Q 364 442 359 443 L 286 452 L 274 452 L 201 443 Q 196 442 196 437 L 196 419 Q 196 414 200 412 Z" fill="none" stroke="#182028" strokeWidth="1.7" />
                  <line x1="201" y1="430" x2="359" y2="430" stroke="#182028" strokeWidth="1" strokeDasharray="4 3" opacity="0.45" />

                  <g clipPath="url(#clip-aero-top-fuselage)">
                    <rect x="252" y="88" width="56" height="374" fill={livery.body} />
                    {livery.pattern !== 'plain' && <rect x="275" y="92" width="10" height="72" fill={livery.accent} opacity="0.92" />}
                    <rect x="252" y="88" width="56" height="374" fill="url(#bp-gloss)" />
                  </g>
                  <path d="M 267 96 Q 280 88 293 96 L 303 156 L 302 252 L 285 456 L 275 456 L 258 252 L 257 156 Z" fill="none" stroke="#182028" strokeWidth="1.8" />
                  <path d="M 264 196 Q 280 164 296 196 L 294 278 Q 280 314 266 278 Z" fill="url(#bp-canopy)" stroke="#3b536b" strokeWidth="1.2" />
                  <path d="M 271 198 Q 280 180 287 198 L 286 244" fill="none" stroke="#8ec5fc" strokeWidth="1.4" opacity="0.45" />
                  <rect x="277" y="388" width="6" height="68" rx="3" fill={finColor} stroke="#182028" strokeWidth="1.3" />
                </g>

                <g filter="url(#bp-shadow)">
                  <line x1="544" y1="336" x2="928" y2="336" stroke="#2c3642" strokeWidth="1.5" strokeDasharray="6 5" />
                  <g stroke="#8e9aa8" strokeWidth="3.2" strokeLinecap="round">
                    <line x1="654" y1="282" x2="644" y2="322" />
                    <line x1="898" y1="266" x2="908" y2="282" />
                  </g>
                  <path d="M 624 323 Q 638 311 664 316 Q 674 321 668 328 L 626 328 Q 620 327 624 323 Z" fill={finColor} stroke="#182028" strokeWidth="1.4" />
                  <circle cx="645" cy="328" r="7.5" fill="#181d23" stroke="#6c7a89" strokeWidth="1.8" />
                  <circle cx="910" cy="285" r="5" fill="#181d23" stroke="#6c7a89" strokeWidth="1.5" />
                  <rect x="544" y="204" width="4.8" height="112" rx="2.4" fill="#2b333d" stroke="#64748b" strokeWidth="1" />
                  <path d="M 554 249 Q 528 260 554 271 Z" fill={livery.accent} stroke="#121820" strokeWidth="1.3" />

                  <g clipPath="url(#clip-aero-side-vstab)">
                    <rect x="844" y="178" width="78" height="82" fill={finColor} />
                    <rect x="844" y="178" width="78" height="82" fill="url(#bp-gloss)" />
                    <line x1="896" y1="183" x2="893" y2="254" stroke="#182028" strokeWidth="1.1" opacity="0.48" />
                  </g>
                  <path d="M 848 252 L 882 184 Q 886 180 892 181 L 914 185 L 918 256 Z" fill="none" stroke="#182028" strokeWidth="1.7" />

                  <g clipPath="url(#clip-aero-side-fuselage)">
                    <rect x="550" y="236" width="370" height="52" fill={livery.body} />
                    {livery.pattern !== 'plain' && <path d="M 554 257 L 916 255 L 916 263 L 554 266 Z" fill={livery.accent} />}
                    <rect x="550" y="236" width="370" height="52" fill="url(#bp-gloss)" />
                  </g>
                  <path d="M 554 249 Q 576 241 614 239 L 696 239 L 766 244 L 916 254 L 916 266 L 766 278 L 696 283 L 614 283 Q 576 280 554 271 Z" fill="none" stroke="#182028" strokeWidth="1.8" />
                  <path d="M 622 239 Q 666 206 728 220 Q 754 227 770 244 L 622 239 Z" fill="url(#bp-canopy)" stroke="#3b536b" strokeWidth="1.3" />
                  <path d="M 642 233 Q 674 214 722 223" fill="none" stroke="#8ec5fc" strokeWidth="1.5" opacity="0.52" />
                  <path d="M 632 260 Q 664 252 728 260 Q 664 268 632 260 Z" fill={livery.wing} stroke="#182028" strokeWidth="1.5" />
                  <rect x="854" y="257" width="52" height="5" rx="2.5" fill={livery.wing} stroke="#182028" strokeWidth="1.3" />
                </g>
              </>
            )}

            {/* ======================== 4. FLYING WING ======================== */}
            {aircraftId === 'flying-wing' && (
              <>
                <g stroke="#263240" strokeWidth="1" fill="none">
                  <line x1="60" y1="92" x2="500" y2="92" strokeDasharray="3 4" />
                  <line x1="60" y1="86" x2="60" y2="98" />
                  <line x1="500" y1="86" x2="500" y2="98" />
                </g>
                <text x="280" y="86" textAnchor="middle" fill="#5e7085" fontFamily="system-ui, sans-serif" fontSize="10" letterSpacing="1.2">SPAN 1000 mm · 28° SWEEP</text>

                <g filter="url(#bp-shadow)">
                  <g clipPath="url(#clip-fw-top-wing)">
                    <rect x="54" y="150" width="452" height="192" fill={livery.wing} />
                    {livery.pattern === 'tips' && (<><rect x="54" y="150" width="52" height="192" fill={livery.accent} /><rect x="454" y="150" width="52" height="192" fill={livery.accent} /></>)}
                    {livery.pattern === 'bands' && (<><path d="M 54 294 L 252 174 L 308 174 L 506 294 L 506 314 L 308 194 L 252 194 L 54 314 Z" fill={livery.accent} /><rect x="136" y="150" width="20" height="192" fill={livery.accent} opacity="0.82" /><rect x="404" y="150" width="20" height="192" fill={livery.accent} opacity="0.82" /></>)}
                    <rect x="54" y="150" width="452" height="192" fill="url(#bp-gloss)" />
                    <line x1="70" y1="316" x2="246" y2="296" stroke="#182028" strokeWidth="1.2" opacity="0.5" />
                    <line x1="490" y1="316" x2="314" y2="296" stroke="#182028" strokeWidth="1.2" opacity="0.5" />
                    <text x="172" y="274" textAnchor="middle" fill={regInk} fontFamily="system-ui, sans-serif" fontSize="18" fontWeight="800" letterSpacing="2">{livery.registration}</text>
                  </g>
                  <path d="M 60 282 L 252 162 L 280 156 L 308 162 L 500 282 L 500 335 L 308 312 L 280 314 L 252 312 L 60 335 Z" fill="none" stroke="#182028" strokeWidth="2" />
                  <rect x="55" y="276" width="6" height="64" rx="3" fill={finColor} stroke="#182028" strokeWidth="1.3" />
                  <rect x="499" y="276" width="6" height="64" rx="3" fill={finColor} stroke="#182028" strokeWidth="1.3" />

                  <g clipPath="url(#clip-fw-top-fuselage)">
                    <rect x="246" y="130" width="68" height="214" fill={livery.body} />
                    {livery.pattern !== 'plain' && <rect x="275" y="136" width="10" height="44" fill={livery.accent} opacity="0.92" />}
                    <rect x="246" y="130" width="68" height="214" fill="url(#bp-gloss)" />
                  </g>
                  <path d="M 271 142 Q 280 132 289 142 L 308 188 L 310 264 L 296 332 L 280 338 L 264 332 L 250 264 L 252 188 Z" fill="none" stroke="#182028" strokeWidth="1.8" />
                  <rect x="274" y="128" width="12" height="8" rx="2.5" fill="#111820" stroke="#475c73" strokeWidth="1" />
                  <path d="M 263 172 Q 280 152 297 172 L 299 258 Q 280 272 261 258 Z" fill="url(#bp-canopy)" stroke="#3b536b" strokeWidth="1.2" />
                  <path d="M 271 174 Q 280 162 289 174 L 289 224" fill="none" stroke="#8ec5fc" strokeWidth="1.3" opacity="0.45" />

                  <rect x="272" y="340" width="16" height="9" rx="2" fill="#3a4554" stroke="#182028" strokeWidth="1.1" />
                  <ellipse cx="280" cy="354" rx="46" ry="3.4" fill="#2b333d" stroke="#64748b" strokeWidth="1.1" />
                  <path d="M 274 352 Q 280 370 286 352 Z" fill={livery.accent} stroke="#121820" strokeWidth="1.2" />
                </g>

                <g filter="url(#bp-shadow)">
                  <line x1="580" y1="306" x2="906" y2="306" stroke="#2c3642" strokeWidth="1.4" strokeDasharray="6 5" />
                  <rect x="835" y="259" width="8" height="14" rx="2" fill="#3a4554" stroke="#182028" strokeWidth="1.1" />
                  <rect x="844" y="220" width="4.4" height="92" rx="2.2" fill="#2b333d" stroke="#64748b" strokeWidth="1" />
                  <path d="M 847 260 Q 866 266 847 272 Z" fill={livery.accent} stroke="#121820" strokeWidth="1.2" />

                  <g clipPath="url(#clip-fw-side-fuselage)">
                    <rect x="622" y="240" width="214" height="48" fill={livery.body} />
                    {livery.pattern !== 'plain' && <path d="M 628 265 L 832 262 L 832 269 L 628 271 Z" fill={livery.accent} />}
                    <rect x="622" y="240" width="214" height="48" fill="url(#bp-gloss)" />
                  </g>
                  <path d="M 628 268 Q 656 247 716 245 L 788 249 L 832 257 L 832 275 L 788 282 L 716 284 Q 656 283 628 274 Z" fill="none" stroke="#182028" strokeWidth="1.7" />
                  <rect x="620" y="264" width="9" height="9" rx="2" fill="#111820" stroke="#475c73" strokeWidth="1.1" />
                  <path d="M 652 248 Q 702 232 762 244 L 762 249 L 652 249 Z" fill="url(#bp-canopy)" stroke="#3b536b" strokeWidth="1.1" />
                  <path d="M 668 244 Q 702 235 742 242" fill="none" stroke="#8ec5fc" strokeWidth="1.3" opacity="0.5" />

                  <g clipPath="url(#clip-fw-side-vstab)">
                    <rect x="764" y="204" width="66" height="82" fill={finColor} />
                    <rect x="764" y="204" width="66" height="82" fill="url(#bp-gloss)" />
                  </g>
                  <path d="M 768 272 L 800 212 Q 804 208 810 209 L 826 213 L 820 278 L 804 282 Z" fill="none" stroke="#182028" strokeWidth="1.7" />
                  <line x1="704" y1="286" x2="778" y2="286" stroke="#8e9aa8" strokeWidth="2.6" strokeLinecap="round" />
                </g>
              </>
            )}

            {/* Shared Spec Card */}
            <g transform="translate(548, 378)" fill="#8a97a6" fontFamily="system-ui, sans-serif" fontSize="11.5">
              <rect width="376" height="74" rx="10" fill="#131820" stroke="#24303e" strokeWidth="1.2" />
              <text x="16" y="28" fill="#cbd5e1" fontWeight="600">AIRFRAME GEOMETRY · 1:1 比例校核</text>
              <text x="16" y="52">
                翼展 {spec.spanMm} mm · 机长 {spec.lengthMm} mm · 翼型 {spec.airfoil}
              </text>
            </g>
          </svg>
          <p className="play-status" role="status">{status || `${spec.tagline} 所有图案均受蓝图轮廓严格裁剪。`}</p>
        </div>

        <div className="play-controls">
          <div className="preset-row">
            {PRESETS.map(p => (
              <button key={p.name} onClick={() => update(p.livery)} style={{ whiteSpace: 'nowrap' }}>
                {p.name}
              </button>
            ))}
          </div>

          <label className="tool-field">
            机身主色
            <input type="color" value={livery.body} onChange={e => update({ body: e.target.value })} />
          </label>
          <label className="tool-field">
            机翼主色
            <input type="color" value={livery.wing} onChange={e => update({ wing: e.target.value })} />
          </label>
          <label className="tool-field">
            条纹 / 强调色
            <input type="color" value={livery.accent} onChange={e => update({ accent: e.target.value })} />
          </label>
          <label className="tool-field">
            涂装样式
            <select value={livery.pattern} onChange={e => update({ pattern: e.target.value as Livery['pattern'] })}>
              <option value="tips">翼尖高亮</option>
              <option value="bands">翼展双条纹</option>
              <option value="plain">纯色极简</option>
            </select>
          </label>
          <label className="tool-field">
            机身/机翼编号（最多 12 位大写字母或数字）
            <input
              maxLength={12}
              value={livery.registration}
              onChange={e => update({ registration: e.target.value.toUpperCase().replace(/[^A-Z0-9 -]/g, '') })}
            />
          </label>

          <div className="play-actions paint-actions">
            <button className="play-primary" onClick={exportSvg} style={{ whiteSpace: 'nowrap' }}>
              <Download size={16} />导出 SVG
            </button>
            <button onClick={exportPng} style={{ whiteSpace: 'nowrap' }}>
              <Download size={16} />导出 PNG
            </button>
            <button onClick={() => update(defaultLivery)} aria-label="重置默认涂装">
              <RotateCcw size={16} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
