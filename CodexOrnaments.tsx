/**
 * Pure vector Da Vinci Codex manuscript ornaments & technical marginalia:
 * - Astrolabe / Vitruvian Wind-Rose ambient watermark
 * - Winged-compass folio divider
 * - Antique burnt-ochre Ex Libris seal stamp
 * - Flight-path dashed trajectory flourish
 * - 5 era-specific corner blueprint glyphs (1903 / 1935 / 1968 / 2005 / 2026)
 */

export function CodexAstrolabeRose({ className = '' }: { className?: string }) {
  const ticks = Array.from({ length: 36 }, (_, i) => i * 10);
  return (
    <svg
      viewBox="0 0 420 420"
      className={`codex-astrolabe ${className}`}
      aria-hidden="true"
    >
      <g fill="none" stroke="currentColor">
        {/* Outer calibrated degree rings */}
        <circle cx="210" cy="210" r="196" strokeWidth="1" opacity="0.55" />
        <circle cx="210" cy="210" r="184" strokeWidth="0.7" strokeDasharray="3 5" opacity="0.5" />
        <circle cx="210" cy="210" r="142" strokeWidth="0.9" opacity="0.45" />
        <circle cx="210" cy="210" r="96" strokeWidth="0.8" strokeDasharray="5 4" opacity="0.4" />
        <circle cx="210" cy="210" r="34" strokeWidth="1" opacity="0.55" />

        {/* 36 compass degree ticks */}
        {ticks.map(deg => {
          const rad = (deg * Math.PI) / 180;
          const major = deg % 90 === 0;
          const med = deg % 30 === 0;
          const r1 = major ? 172 : med ? 178 : 186;
          const r2 = 196;
          return (
            <line
              key={deg}
              x1={210 + Math.cos(rad) * r1}
              y1={210 + Math.sin(rad) * r1}
              x2={210 + Math.cos(rad) * r2}
              y2={210 + Math.sin(rad) * r2}
              strokeWidth={major ? 1.4 : med ? 1 : 0.65}
              opacity={major ? 0.72 : 0.45}
            />
          );
        })}

        {/* Inscribed Vitruvian square & diagonal construction lines */}
        <rect x="74" y="74" width="272" height="272" strokeWidth="0.7" opacity="0.3" />
        <line x1="20" y1="210" x2="400" y2="210" strokeWidth="0.75" strokeDasharray="4 6" opacity="0.42" />
        <line x1="210" y1="20" x2="210" y2="400" strokeWidth="0.75" strokeDasharray="4 6" opacity="0.42" />
        <line x1="74" y1="74" x2="346" y2="346" strokeWidth="0.6" strokeDasharray="2 6" opacity="0.3" />
        <line x1="346" y1="74" x2="74" y2="346" strokeWidth="0.6" strokeDasharray="2 6" opacity="0.3" />

        {/* Eight-point Renaissance compass star */}
        <path
          d="M210 124 L222 198 L296 210 L222 222 L210 296 L198 222 L124 210 L198 198 Z"
          strokeWidth="1.05"
          opacity="0.52"
        />
        <path
          d="M158 158 L206 198 L262 158 L222 206 L262 262 L214 222 L158 262 L198 214 Z"
          strokeWidth="0.75"
          opacity="0.32"
        />

        {/* Golden-ratio aerodynamic arc */}
        <path d="M 96 210 A 114 114 0 0 1 210 96 A 70 70 0 0 1 280 166" strokeWidth="1" opacity="0.45" />
      </g>
      <g fill="currentColor" fontFamily="Georgia, serif" fontStyle="italic" fontSize="11" opacity="0.65" textAnchor="middle">
        <text x="210" y="42">N · 0°</text>
        <text x="382" y="214">E</text>
        <text x="210" y="388">S</text>
        <text x="38" y="214">W</text>
      </g>
    </svg>
  );
}

export function CodexFolioDivider({ label }: { label: string }) {
  return (
    <div className="codex-folio-divider" aria-hidden="true">
      <span className="codex-divider-line" />
      <div className="codex-divider-emblem">
        <svg viewBox="0 0 168 30" className="codex-divider-svg">
          <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
            {/* Symmetrical drafting wings flanking a compass diamond */}
            <path d="M 8 15 Q 34 6 62 14 Q 44 16 24 20" strokeWidth="1.15" />
            <path d="M 22 12 Q 42 11 58 15" strokeWidth="0.85" opacity="0.7" />
            <path d="M 160 15 Q 134 6 106 14 Q 124 16 144 20" strokeWidth="1.15" />
            <path d="M 146 12 Q 126 11 110 15" strokeWidth="0.85" opacity="0.7" />
            {/* Center compass diamond & divider needle */}
            <polygon points="84,4 94,15 84,26 74,15" strokeWidth="1.2" />
            <circle cx="84" cy="15" r="2.4" fill="currentColor" />
            <line x1="65" y1="15" x2="72" y2="15" strokeWidth="1" />
            <line x1="96" y1="15" x2="103" y2="15" strokeWidth="1" />
          </g>
        </svg>
        <span className="codex-divider-label">{label}</span>
      </div>
      <span className="codex-divider-line" />
    </div>
  );
}

export function CodexWaxSeal({
  topText = '展翼航模社藏印',
  bottomText = '1903 — 2026',
  centerChar = '展翼',
  className = '',
}: {
  topText?: string;
  bottomText?: string;
  centerChar?: string;
  className?: string;
}) {
  return (
    <div className={`codex-wax-seal ${className}`} aria-hidden="true">
      <svg viewBox="0 0 116 116" className="codex-wax-seal-svg">
        <defs>
          <path id="sealTopArc" d="M 18,58 A 40,40 0 1,1 98,58" />
          <path id="sealBotArc" d="M 98,58 A 40,40 0 1,1 18,58" />
        </defs>
        <g fill="none" stroke="currentColor">
          <circle cx="58" cy="58" r="53" strokeWidth="1.6" />
          <circle cx="58" cy="58" r="48" strokeWidth="0.8" strokeDasharray="2.5 3" />
          <circle cx="58" cy="58" r="31" strokeWidth="1.1" />
          {/* Tiny drafting wing beneath center monogram */}
          <path d="M 35 66 Q 58 58 81 66" strokeWidth="0.9" opacity="0.75" />
          <circle cx="58" cy="36" r="1.6" fill="currentColor" />
          <circle cx="58" cy="80" r="1.6" fill="currentColor" />
        </g>
        <text fill="currentColor" fontSize="7.8" fontFamily="'Songti SC', 'Noto Serif SC', Georgia, serif" letterSpacing="2.2">
          <textPath href="#sealTopArc" startOffset="50%" textAnchor="middle">
            {topText}
          </textPath>
        </text>
        <text fill="currentColor" fontSize="7.4" fontFamily="'Songti SC', 'Noto Serif SC', Georgia, serif" letterSpacing="2" opacity="0.86">
          <textPath href="#sealBotArc" startOffset="50%" textAnchor="middle">
            {bottomText}
          </textPath>
        </text>
        <text
          x="58"
          y="62"
          textAnchor="middle"
          fill="currentColor"
          fontFamily="Georgia, 'Songti SC', serif"
          fontWeight="700"
          fontSize="16"
          letterSpacing="2"
        >
          {centerChar}
        </text>
      </svg>
    </div>
  );
}

export function CodexFlightArcFlourish() {
  return (
    <svg viewBox="0 0 260 54" className="codex-flight-arc" aria-hidden="true">
      <g fill="none" stroke="currentColor">
        <path d="M 8 44 Q 96 6 226 18" strokeWidth="1.1" strokeDasharray="4 4" opacity="0.65" />
        <circle cx="8" cy="44" r="2.8" fill="currentColor" opacity="0.7" />
        {/* Tiny antique ink glider silhouette heading right-upward */}
        <path
          d="M 224 18 L 248 12 L 233 24 L 231 19 Z M 233 24 L 228 28 L 229 21"
          fill="currentColor"
          fillOpacity="0.18"
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

export function CodexEraGlyph({ chapterId }: { chapterId: string }) {
  switch (chapterId) {
    case 'wright-1903':
      return (
        <svg viewBox="0 0 120 72" className="codex-era-glyph" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeWidth="1.2">
            {/* Biplane double-wing truss & cross-bracing wires */}
            <path d="M 14 22 Q 60 14 106 22" />
            <path d="M 14 48 Q 60 40 106 48" />
            <line x1="28" y1="20" x2="28" y2="46" />
            <line x1="60" y1="18" x2="60" y2="44" />
            <line x1="92" y1="20" x2="92" y2="46" />
            <line x1="28" y1="20" x2="60" y2="44" strokeDasharray="2 2" opacity="0.7" />
            <line x1="60" y1="18" x2="28" y2="46" strokeDasharray="2 2" opacity="0.7" />
            <line x1="60" y1="18" x2="92" y2="46" strokeDasharray="2 2" opacity="0.7" />
            <line x1="92" y1="20" x2="60" y2="44" strokeDasharray="2 2" opacity="0.7" />
            <path d="M 38 58 Q 60 64 82 58" opacity="0.75" />
          </g>
        </svg>
      );
    case 'monoplane-1935':
      return (
        <svg viewBox="0 0 120 72" className="codex-era-glyph" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeWidth="1.2">
            {/* 7-cylinder NACA radial star + NACA 2412 airfoil curve */}
            <circle cx="34" cy="36" r="20" />
            <circle cx="34" cy="36" r="7" />
            {[0, 1, 2, 3, 4, 5, 6].map(i => {
              const a = (i / 7) * Math.PI * 2 - Math.PI / 2;
              return (
                <line
                  key={i}
                  x1={34 + Math.cos(a) * 7}
                  y1={36 + Math.sin(a) * 7}
                  x2={34 + Math.cos(a) * 18}
                  y2={36 + Math.sin(a) * 18}
                />
              );
            })}
            <path d="M 62 38 C 68 24, 90 25, 112 38 C 92 42, 72 42, 62 38 Z" />
            <line x1="58" y1="38" x2="115" y2="38" strokeDasharray="2 3" opacity="0.65" />
          </g>
        </svg>
      );
    case 'jetliner-1968':
      return (
        <svg viewBox="0 0 120 72" className="codex-era-glyph" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeWidth="1.2">
            {/* Swept-wing top planform + Mach shock cone lines */}
            <line x1="60" y1="10" x2="60" y2="62" strokeWidth="2" />
            <path d="M 60 22 L 106 46 L 102 52 L 60 36 L 18 52 L 14 46 Z" />
            <path d="M 60 52 L 78 62 L 60 60 L 42 62 Z" />
            <path d="M 60 8 L 114 40 M 60 8 L 6 40" strokeDasharray="3 3" opacity="0.55" />
          </g>
        </svg>
      );
    case 'flying-wing-2005':
      return (
        <svg viewBox="0 0 120 72" className="codex-era-glyph" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeWidth="1.2">
            {/* Tailless swept flying wing chevron + IMU gyro ring */}
            <path d="M 60 16 L 108 46 L 100 54 L 60 36 L 20 54 L 12 46 Z" />
            <ellipse cx="60" cy="40" rx="22" ry="9" strokeDasharray="3 3" opacity="0.65" />
            <circle cx="60" cy="27" r="3" />
          </g>
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 120 72" className="codex-era-glyph" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeWidth="1.2">
            {/* KFm2 stepped airfoil cross-section + Ø6 carbon spar circle + dimension ticks */}
            <path d="M 14 42 L 16 32 L 64 32 L 64 38 L 108 42 L 14 42 Z" />
            <circle cx="42" cy="37" r="4" />
            <line x1="14" y1="54" x2="108" y2="54" opacity="0.7" />
            <line x1="14" y1="49" x2="14" y2="59" opacity="0.7" />
            <line x1="108" y1="49" x2="108" y2="59" opacity="0.7" />
            <line x1="64" y1="22" x2="64" y2="50" strokeDasharray="2 2" opacity="0.65" />
          </g>
        </svg>
      );
  }
}
