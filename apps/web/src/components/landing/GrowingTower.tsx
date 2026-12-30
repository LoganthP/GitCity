/** An isometric tower that gains a feature for each row of the map key. */
interface GrowingTowerProps {
  /** Index of the last row reached. */
  step: number;
}

const W = 74; // half width of a floor
const D = 37; // half depth
const FLOOR = 30;

function Block({ x, y, w, h, top, left, right }: { x: number; y: number; w: number; h: number; top: string; left: string; right: string }) {
  const d = w / 2;
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d={`M${-w} 0 L0 ${d} V${d - h} L${-w} ${-h} Z`} fill={left} />
      <path d={`M${w} 0 L0 ${d} V${d - h} L${w} ${-h} Z`} fill={right} />
      <path d={`M0 ${-d - h} L${w} ${-h} L0 ${d - h} L${-w} ${-h} Z`} fill={top} />
    </g>
  );
}

export function GrowingTower({ step }: GrowingTowerProps) {
  const coloured = step >= 1;
  const floors = step >= 2 ? 8 : 2;
  const tone = coloured
    ? { top: '#5fa0e6', left: '#2f6fb5', right: '#1f4f87' }
    : { top: '#c9d4cf', left: '#a9b8b1', right: '#8b9c94' };
  const roof = 330 - floors * FLOOR;
  return (
    <svg viewBox="0 0 420 460" className="tower w-full h-auto max-h-[62vh]" aria-hidden>
      <path d="M210 262 L396 355 L210 448 L24 355 Z" fill="var(--bg-surface-elevated)" stroke="var(--border-subtle)" strokeWidth="2" />
      <g className="tower-part" data-on={step >= 6}>
        {Array.from({ length: 28 }, (_, i) => {
          const col = i % 7;
          const row = Math.floor(i / 7);
          return (
            <g key={i} style={{ '--i': i } as React.CSSProperties} className="tower-day">
              <Block x={96 + col * 17 + row * 17} y={386 + col * 8.5 - row * 8.5 + 14} w={7} h={4 + ((i * 7) % 5) * 6} top="#4cc38a" left="#1f9d68" right="#0f7a4d" />
            </g>
          );
        })}
      </g>
      <g className="tower-part" data-on={step >= 4}>
        <Block x={210 + W + 26} y={330} w={24} h={78} top="#f7d774" left="#d8a31b" right="#a97b0c" />
        <Block x={210 + W + 2} y={352} w={18} h={46} top="#f7d774" left="#d8a31b" right="#a97b0c" />
      </g>
      {Array.from({ length: 8 }, (_, i) => (
        <g key={i} className="tower-floor" data-on={i < floors} style={{ '--i': Math.max(0, i - 2) } as React.CSSProperties}>
          <Block x={210} y={330 - i * FLOOR} w={W} h={FLOOR} {...tone} />
          {[0.2, 0.45, 0.7].map((u) => (
            <g key={u} fill="#fff3c4" fillOpacity={coloured ? 0.9 : 0.35}>
              <path d={`M${210 - W + W * u} ${330 - i * FLOOR + D * u - 9} l11 5.5 v-12 l-11 -5.5 Z`} />
              <path d={`M${210 + W - W * u} ${330 - i * FLOOR + D * u - 9} l-11 5.5 v-12 l11 -5.5 Z`} />
            </g>
          ))}
        </g>
      ))}
      <g className="tower-rider" style={{ transform: `translateY(${roof - 330}px)` }}>
        <g className="tower-part" data-on={step >= 3}>
          <path d="M210 330 v-34" stroke="var(--text-primary)" strokeWidth="4" />
          <path transform="translate(210 282)" d="M0 -20 5.6 -7 20 -6 9 3 12.4 17 0 9.4 -12.4 17 -9 3 -20 -6 -5.6 -7Z" fill="#f2b705" className="tower-star" />
        </g>
        <g className="tower-part" data-on={step >= 5} stroke="#e08600" strokeWidth="4" fill="none">
          <path d="M160 330 v-74 M112 262 h118 M160 246 l-44 16 M160 246 l66 16" />
          <path d="M122 262 v34" strokeWidth="2" className="tower-hook" />
        </g>
      </g>
    </svg>
  );
}
