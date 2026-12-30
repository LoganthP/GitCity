import { useEffect, useRef } from 'react';
import { clamp, easeOut, mix, smooth, span, useFrameLoop, useMotionAllowed } from './motion.js';

type Kind = 'commit' | 'star' | 'district' | 'pull' | 'days' | 'repo';
interface Sign {
  /** Percent of the stage from its centre, and depth in pixels. */
  at: [x: number, y: number, z: number];
  turn: number;
  kind: Kind;
  text: string;
  colour?: string;
}

/** Everyday GitHub things, as the street furniture they turn into. All invented examples. */
const SIGNS: Sign[] = [
  { at: [6, -38, 60], turn: -7, kind: 'commit', text: 'Fix login redirect' },
  { at: [31, -41, -140], turn: 6, kind: 'district', text: 'TypeScript', colour: '#2f6fb5' },
  { at: [47, -20, 40], turn: -5, kind: 'star', text: '128' },
  { at: [22, 34, 90], turn: 5, kind: 'pull', text: 'Add dark mode' },
  { at: [46, 26, -120], turn: 9, kind: 'commit', text: 'First commit' },
  { at: [2, 42, -60], turn: -8, kind: 'days', text: '' },
  { at: [-13, -46, -260], turn: 8, kind: 'repo', text: 'weather-app' },
  { at: [-34, -47, -120], turn: -6, kind: 'district', text: 'Python', colour: '#b7791f' },
  { at: [-46, 41, -40], turn: 7, kind: 'commit', text: 'Write the README' },
  { at: [-22, 46, -320], turn: -10, kind: 'star', text: '12' },
  { at: [38, 4, -480], turn: 11, kind: 'repo', text: 'dotfiles' },
  { at: [14, -14, -620], turn: -9, kind: 'pull', text: 'Bump to v2' },
  { at: [57, -44, -520], turn: 8, kind: 'days', text: '' },
  { at: [30, 16, -700], turn: 6, kind: 'district', text: 'Rust', colour: '#a8472a' },
];

const DAYS = [1, 0, 2, 3, 1, 4, 2, 0, 3, 4, 2, 1, 3, 2, 4, 4, 1, 0, 2, 3, 4];

function Face({ sign }: { sign: Sign }) {
  switch (sign.kind) {
    case 'star':
      return (
        <span className="fly fly-diamond">
          <span>
            <b>★</b>
            {sign.text}
          </span>
        </span>
      );
    case 'district':
      return (
        <span className="fly fly-guide" style={{ background: sign.colour }}>
          <span>{sign.text}</span>
        </span>
      );
    case 'pull':
      return (
        <span className="fly fly-work">
          <b>Pull request</b>
          {sign.text}
        </span>
      );
    case 'days':
      return (
        <span className="fly fly-days">
          {DAYS.map((d, i) => (
            <i key={i} style={{ opacity: 0.18 + d * 0.2 }} />
          ))}
        </span>
      );
    case 'repo':
      return <span className="fly fly-street">{sign.text}</span>;
    default:
      return (
        <span className="fly fly-commit">
          <i />
          {sign.text}
        </span>
      );
  }
}

interface FlyingSignsProps {
  /** 0 at rest, 1 when every sign has landed. */
  progress: React.RefObject<number>;
  active: boolean;
  onLand: () => void;
}

/** Signs drifting in front of the city. Scrolling sends them down into it, one after another. */
export function FlyingSigns({ progress, active, onLand }: FlyingSignsProps) {
  const stage = useRef<HTMLDivElement>(null);
  const items = useRef<Array<HTMLDivElement | null>>([]);
  const landed = useRef<boolean[]>([]);
  const born = useRef(0);
  const size = useRef({ w: 1, h: 1 });
  const allowed = useMotionAllowed();

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      size.current = { w: el.clientWidth, h: el.clientHeight };
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useFrameLoop((now, _dt, pointer) => {
    born.current ||= now;
    const t = (now - born.current) / 1000;
    const { w, h } = size.current;
    const k = clamp(w / 1500, 0.62, 1.5);
    const goal = { x: w * 0.13, y: h * 0.02 };
    SIGNS.forEach((sign, i) => {
      const el = items.current[i];
      if (!el) return;
      const [bx, by, bz] = sign.at;
      const seed = i * 1.7;
      const intro = easeOut(clamp((t - 0.5 - i * 0.06) / 1.7));
      const g = smooth(span(progress.current, 0.04 + i * 0.035, 0.42 + i * 0.035));
      const depth = 1 + bz / 700;
      const driftX = Math.sin(t * 0.5 + seed) * 15 - pointer.x * 95 * depth;
      const driftY = Math.cos(t * 0.63 + seed) * 18 - pointer.y * 70 * depth;
      const x = mix((bx / 100) * w * intro + driftX, goal.x + Math.sin(seed * 5) * w * 0.07, g);
      const y = mix((by / 100) * h * intro + driftY, goal.y + Math.cos(seed * 3) * h * 0.05, g) - Math.sin(g * Math.PI) * h * 0.2;
      const z = mix(mix(-1400, bz, intro), -500, g);
      const free = 1 - g;
      el.style.transform =
        `translate3d(${x}px, ${y}px, ${z}px) translate(-50%, -50%)` +
        ` rotateY(${(Math.sin(t * 0.45 + seed) * 15 + pointer.x * 34) * free + Math.sin(g * Math.PI) * 160}deg)` +
        ` rotateX(${-pointer.y * 26 * free}deg)` +
        ` rotate(${(sign.turn + Math.sin(t * 0.37 + seed) * 4) * free}deg) scale(${k * mix(1, 0.3, g)})`;
      el.style.opacity = String(Math.min(1, intro * 1.5) * (1 - span(g, 0.86, 1)));
      const down = g > 0.95;
      if (down && !landed.current[i]) onLand();
      landed.current[i] = down;
    });
  }, allowed && active);

  if (!allowed) return null;
  return (
    <div ref={stage} aria-hidden className="absolute inset-0 overflow-hidden pointer-events-none hidden md:block" style={{ perspective: '1100px' }}>
      {SIGNS.map((sign, i) => (
        <div
          key={i}
          ref={(el) => {
            items.current[i] = el;
          }}
          className="absolute left-1/2 top-1/2 will-change-transform opacity-0"
        >
          <Face sign={sign} />
        </div>
      ))}
    </div>
  );
}
