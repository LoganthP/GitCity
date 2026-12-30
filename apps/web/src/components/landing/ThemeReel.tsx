import { useCallback, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ThemeManifest } from '@gitcity/theme-sdk';
import { themePreview } from '../../utils/previews.js';
import { clamp, useMotionAllowed } from './motion.js';

interface ThemeReelProps {
  themes: ThemeManifest[];
  selected: string;
  onSelect: (id: string) => void;
}

/** Theme pictures on a turning reel. The one in the middle is the chosen theme. */
export function ThemeReel({ themes, selected, onSelect }: ThemeReelProps) {
  const reel = useRef<HTMLDivElement>(null);
  const allowed = useMotionAllowed();
  const settle = useRef(0);

  const draw = useCallback(() => {
    const el = reel.current;
    if (!el) return;
    const middle = el.getBoundingClientRect().left + el.clientWidth / 2;
    let nearest = 0;
    let best = Infinity;
    Array.from(el.children).forEach((child, i) => {
      const r = child.getBoundingClientRect();
      const offset = (r.left + r.width / 2 - middle) / r.width;
      if (Math.abs(offset) < best) {
        best = Math.abs(offset);
        nearest = i;
      }
      const d = allowed ? clamp(offset, -1.6, 1.6) : 0;
      const face = child.firstElementChild as HTMLElement;
      face.style.transform = `translateX(${-d * 12}%) translateZ(${-Math.abs(d) * 230}px) rotateY(${-d * 34}deg)`;
      (child as HTMLElement).style.zIndex = String(20 - Math.round(Math.abs(offset) * 4));
    });
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const theme = themes[nearest];
      if (theme) onSelect(theme.id);
    }, 140);
  }, [allowed, themes, onSelect]);

  useEffect(() => {
    const el = reel.current;
    if (!el) return;
    // Open on the current theme without animating or scrolling the page.
    const start = el.children[themes.findIndex((t) => t.id === selected)] as HTMLElement | undefined;
    if (start) el.scrollLeft = start.offsetLeft + start.offsetWidth / 2 - el.clientWidth / 2;
    draw();
    el.addEventListener('scroll', draw, { passive: true });
    window.addEventListener('resize', draw);
    return () => {
      window.clearTimeout(settle.current);
      el.removeEventListener('scroll', draw);
      window.removeEventListener('resize', draw);
    };
    // `selected` is only the starting position, so it is not a dependency.
  }, [draw]);

  const goTo = (index: number) => {
    const el = reel.current;
    const child = el?.children[clamp(index, 0, themes.length - 1)] as HTMLElement | undefined;
    if (!el || !child) return;
    el.scrollTo({ left: child.offsetLeft + child.offsetWidth / 2 - el.clientWidth / 2, behavior: allowed ? 'smooth' : 'auto' });
  };
  const current = themes.findIndex((t) => t.id === selected);

  return (
    <div>
      <div ref={reel} role="group" aria-label="City themes" className="theme-reel no-scrollbar">
        {themes.map((t, i) => (
          <div key={t.id} className="theme-frame">
            <button type="button" aria-pressed={t.id === selected} aria-label={t.name} onClick={() => goTo(i)} className="theme-face">
              <img src={themePreview(t.id)} alt="" loading="lazy" draggable={false} />
            </button>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-center gap-4 px-4">
        <button type="button" onClick={() => goTo(current - 1)} disabled={current <= 0} aria-label="Previous theme" className="icon-btn !w-12 !h-12 tactile-surface">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div key={selected} className="w-[min(26rem,60vw)] min-h-24 text-center swap-in" aria-live="polite">
          <p className="text-2xl font-extrabold">{themes[current]?.name}</p>
          <p className="mt-1 text-base leading-snug text-[var(--text-secondary)]">{themes[current]?.description}</p>
        </div>
        <button type="button" onClick={() => goTo(current + 1)} disabled={current >= themes.length - 1} aria-label="Next theme" className="icon-btn !w-12 !h-12 tactile-surface">
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
