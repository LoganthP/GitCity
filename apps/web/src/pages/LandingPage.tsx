import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, GitBranch, Hand, Moon, Sun, X } from 'lucide-react';
import { getThemeById, listThemes } from '@gitcity/theme-sdk';
import readmePark from '../assets/previews/readme-park.svg';
import { FlyingSigns } from '../components/landing/FlyingSigns.js';
import { GrowingTower } from '../components/landing/GrowingTower.js';
import { HeroCity } from '../components/landing/HeroCity.js';
import { ThemeReel } from '../components/landing/ThemeReel.js';
import { Letters, Rise } from '../components/landing/Words.js';
import {
  approach,
  clamp,
  mix,
  smooth,
  span,
  useFrameLoop,
  useMagnetic,
  useMotionAllowed,
} from '../components/landing/motion.js';
import { useCityStore } from '../stores/cityStore.js';
import { parseGitHubUsernameInput } from '../utils/githubInput.js';
import { GITCITY_REPO_URL } from '../utils/repo.js';

const EXAMPLE_PROFILES = ['octocat', 'gaearon', 'sindresorhus', 'torvalds'];

const MAP_KEY: Array<[string, string]> = [
  ['A repository', 'One building. On very large profiles, smaller repositories share one.'],
  ['Its main language', 'The district it stands in, and its colour on the map.'],
  ['Commits', 'Height. Each extra floor takes more commits than the last.'],
  ['Stars', 'A beacon on the roof.'],
  ['Forks', 'Smaller blocks beside the tower.'],
  ['Pull requests', 'A crane at work.'],
  ['Your year of contributions', 'The calendar park at the edge of town, one plot per day.'],
];

const NAV: Array<[string, string]> = [
  ['themes', 'Themes'],
  ['map-key', 'How it works'],
  ['readme', 'README embeds'],
];

// Same order, started so that the default theme has neighbours on both sides of the reel.
const allThemes = listThemes();
const themes = [...allThemes.slice(6), ...allThemes.slice(0, 6)];
const HEADER = 56;

/** Links share one highlight that slides to whichever the pointer or keyboard is on. */
function GlidingNav() {
  const pill = useRef<HTMLSpanElement>(null);
  const glide = (e: React.SyntheticEvent<HTMLElement>) => {
    const link = (e.target as HTMLElement).closest('a');
    if (!link || !pill.current) return;
    pill.current.style.cssText = `opacity:1;width:${link.offsetWidth}px;transform:translateX(${link.offsetLeft}px)`;
  };
  const hide = () => {
    if (pill.current) pill.current.style.opacity = '0';
  };
  const link = 'relative h-11 items-center px-3.5';
  return (
    <nav aria-label="Site" className="relative flex text-sm font-semibold" onPointerOver={glide} onFocus={glide} onPointerLeave={hide} onBlur={hide}>
      <span ref={pill} aria-hidden className="absolute top-1 left-0 h-9 rounded-xl bg-[var(--bg-hover)] opacity-0 transition-[transform,width,opacity] duration-400 ease-[var(--ease-glide)]" />
      {NAV.map(([id, label]) => (
        <a key={id} href={`#${id}`} className={`${link} hidden md:flex`}>{label}</a>
      ))}
      <Link to="/demo" className={`${link} flex`}>Demo city</Link>
    </nav>
  );
}

function Wordmark() {
  const ref = useRef<HTMLDivElement>(null);
  const weights = useRef<number[]>([]);
  const [visible, setVisible] = useState(false);
  const allowed = useMotionAllowed();
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(([e]) => setVisible(Boolean(e?.isIntersecting)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  useFrameLoop((now, dt, pointer) => {
    const host = ref.current;
    if (!host) return;
    const boxes = Array.from(host.children, (c) => c.getBoundingClientRect());
    Array.from(host.children).forEach((c, i) => {
      const box = boxes[i]!;
      const near = pointer.py > box.top - 160 ? clamp(1 - Math.abs(pointer.px - box.left - box.width / 2) / (window.innerWidth * 0.17)) : 0;
      const want = mix(260 + (Math.sin(now / 900 - i * 0.55) + 1) * 110, 900, smooth(near));
      const w = approach(weights.current[i] ?? 400, want, 8, dt);
      weights.current[i] = w;
      (c as HTMLElement).style.fontWeight = String(Math.round(w));
      (c as HTMLElement).style.transform = `translateY(${(-(w - 260) / 640) * 0.08}em)`;
    });
  }, visible && allowed);
  return (
    <div ref={ref} aria-hidden className="flex justify-center select-none leading-[0.9] tracking-[-0.05em] text-[clamp(5rem,25vw,30rem)] font-medium">
      {[...'GitCity'].map((c, i) => (
        <span key={i} className="inline-block w-auto">{c}</span>
      ))}
    </div>
  );
}

/** The key's rows and the tower they build. The tower keeps what earlier rows added. */
function MapKey() {
  const [step, setStep] = useState(0);
  const list = useRef<HTMLDListElement>(null);
  const pointed = useRef(false);
  useEffect(() => {
    const rows = Array.from(list.current?.children ?? []);
    const observer = new IntersectionObserver(
      (entries) => {
        if (pointed.current) return;
        for (const e of entries) if (e.isIntersecting) setStep(rows.indexOf(e.target));
      },
      { rootMargin: '-46% 0px -46% 0px' },
    );
    rows.forEach((r) => observer.observe(r));
    return () => observer.disconnect();
  }, []);
  return (
    <div className="mt-10 grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-8 lg:gap-16 items-start">
      <div className="hidden sm:block lg:sticky lg:top-24">
        <GrowingTower step={step} />
      </div>
      <dl
        ref={list}
        onPointerLeave={() => {
          pointed.current = false;
        }}
      >
        {MAP_KEY.map(([from, to], i) => (
          <div
            key={from}
            data-on={i === step}
            onPointerEnter={() => {
              pointed.current = true;
              setStep(i);
            }}
            className="key-row py-5 lg:py-6 px-5 -mx-5 rounded-2xl"
          >
            <dt className="text-2xl sm:text-3xl tracking-tight">{from}</dt>
            <dd className="mt-1 text-lg text-[var(--text-secondary)]">{to}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function TiltedReadme() {
  const ref = useRef<HTMLDivElement>(null);
  const allowed = useMotionAllowed();
  return (
    <div
      style={{ perspective: '1100px' }}
      onPointerMove={(e) => {
        if (!allowed || !ref.current || e.pointerType === 'touch') return;
        const r = e.currentTarget.getBoundingClientRect();
        ref.current.style.transform = `rotateY(${((e.clientX - r.left) / r.width - 0.5) * 16}deg) rotateX(${(0.5 - (e.clientY - r.top) / r.height) * 14}deg) translateZ(24px)`;
      }}
      onPointerLeave={() => {
        if (ref.current) ref.current.style.transform = '';
      }}
    >
      <div ref={ref} className="spring rounded-2xl overflow-hidden border border-[var(--border-subtle)] shadow-[var(--shadow-soft)] bg-[var(--bg-surface)]">
        <img src={readmePark} alt="Contribution park image as it appears in a README, drawn from sample data" className="w-full" />
      </div>
    </div>
  );
}

export function LandingPage() {
  const navigate = useNavigate();
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [themeId, setThemeId] = useState('emerald');
  const [live, setLive] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const uiThemeMode = useCityStore((s) => s.uiThemeMode);
  const setUiThemeMode = useCityStore((s) => s.setUiThemeMode);
  const updateCustomization = useCityStore((s) => s.updateCustomization);
  const allowed = useMotionAllowed();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseGitHubUsernameInput(input);
    if (!parsed.valid || !parsed.username) {
      setError(parsed.error);
      return;
    }
    setError(null);
    updateCustomization({ themeId }, false);
    navigate(`/city/${encodeURIComponent(parsed.username)}?theme=${encodeURIComponent(themeId)}`);
  };

  // Scroll drives the opening: signs fly into the city, the sign tips back and the next line arrives.
  const hero = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const sign = useRef<HTMLDivElement>(null);
  const after = useRef<HTMLParagraphElement>(null);
  const flash = useRef<HTMLSpanElement>(null);
  const sheets = useRef<HTMLDivElement>(null);
  const [heroInView, setHeroInView] = useState(true);

  useFrameLoop((_now, dt, pointer) => {
    const el = hero.current;
    if (!el) return;
    const vh = window.innerHeight;
    const pinned = el.offsetHeight > vh * 1.6;
    const inView = window.scrollY < el.offsetHeight;
    if (inView !== heroInView) setHeroInView(inView);
    const want = pinned && !live ? clamp(window.scrollY / (vh * 1.05)) : 0;
    progress.current = Math.abs(want - progress.current) < 0.0004 ? want : approach(progress.current, want, 9, dt);
    const p = progress.current;
    if (inView && sign.current && after.current) {
      const away = smooth(span(p, 0.3, 0.78));
      sign.current.style.transform = `perspective(1200px) translate3d(${-away * 34}vw, ${away * 6}vh, 0) rotateY(${pointer.x * 7 * (1 - away) + away * 38}deg) rotateX(${-pointer.y * 6 * (1 - away)}deg)`;
      sign.current.style.opacity = String(1 - span(away, 0.45, 0.95));
      sign.current.style.pointerEvents = away > 0.5 ? 'none' : '';
      const arrive = smooth(span(p, 0.6, 0.95));
      after.current.style.opacity = String(arrive);
      after.current.style.transform = `translate3d(0, ${(1 - arrive) * 9}vh, 0)`;
    }
    // Each sheet sinks back a little while the next one slides over it.
    const list = Array.from(sheets.current?.children ?? []) as HTMLElement[];
    const wide = window.innerWidth >= 1024;
    list.forEach((sheet, i) => {
      const next = list[i + 1];
      const face = sheet.firstElementChild as HTMLElement;
      const under = wide && next ? clamp((vh - next.getBoundingClientRect().top) / (vh - HEADER)) : 0;
      const value = under > 0 && under < 1 ? under.toFixed(3) : under >= 1 ? '1' : '0';
      if (face.dataset.under === value) return;
      face.dataset.under = value;
      face.style.transform = under ? `scale(${1 - under * 0.06})` : '';
      face.style.setProperty('--cover', String(under * 0.45));
    });
  }, allowed);

  // Tall sheets scroll to their end before they stick, so nothing is ever cut off.
  useEffect(() => {
    const host = sheets.current;
    if (!host) return;
    const measure = () => {
      for (const sheet of Array.from(host.children) as HTMLElement[]) {
        const top = Math.min(HEADER, window.innerHeight - sheet.offsetHeight);
        sheet.style.setProperty('--stick', `${top}px`);
      }
    };
    const observer = new ResizeObserver(measure);
    for (const sheet of Array.from(host.children)) observer.observe(sheet);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const land = useCallback(() => {
    flash.current?.getAnimations().forEach((a) => a.cancel());
    flash.current?.animate(
      [
        { opacity: 0.75, transform: 'translate(-50%, -50%) scale(0.25)' },
        { opacity: 0, transform: 'translate(-50%, -50%) scale(1.5)' },
      ],
      { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }, []);
  const markDrawn = useCallback(() => setDrawn(true), []);
  const stopLive = () => {
    setLive(false);
    setDrawn(false);
  };

  const cta = useMagnetic<HTMLButtonElement>(0.2);
  const demo = useMagnetic<HTMLAnchorElement>(0.2);
  const guide = useMagnetic<HTMLAnchorElement>(0.2);
  const palette = getThemeById(themeId).palette;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-40 h-14 px-4 sm:px-8 flex items-center gap-1 bg-[var(--bg-surface-glass)] border-b border-[var(--border-subtle)]">
        <Link to="/" className="group mr-auto flex items-center gap-2.5 font-bold text-xl">
          <span className="spring w-9 h-9 rounded-xl bg-[var(--sign-green)] text-white flex items-center justify-center group-hover:-rotate-6 group-hover:scale-110">
            <Building2 className="w-5 h-5" aria-hidden />
          </span>
          GitCity
        </Link>
        <GlidingNav />
        <button
          type="button"
          onClick={() => setUiThemeMode(uiThemeMode === 'dark' ? 'light' : 'dark')}
          className="icon-btn !w-11 !h-11"
          aria-label="Toggle light or dark interface theme"
        >
          {uiThemeMode === 'dark' ? <Sun key="sun" className="w-5 h-5 spin-in" /> : <Moon key="moon" className="w-5 h-5 spin-in" />}
        </button>
        <a href={GITCITY_REPO_URL} target="_blank" rel="noopener noreferrer" className="icon-btn !w-11 !h-11" aria-label="GitCity GitHub Repository">
          <GitBranch className="w-5 h-5" />
        </a>
      </header>

      <main>
        <section ref={hero} className={allowed && !live ? 'lg:h-[310vh]' : ''}>
          <div className="sticky top-14 min-h-[calc(100svh-3.5rem)] lg:h-[calc(100svh-3.5rem)] overflow-hidden flex items-end lg:items-center">
            <HeroCity themeId={themeId} live={live} progress={progress} onDrawn={markDrawn} />
            <span ref={flash} aria-hidden className="landing-flash" />
            {!live && <FlyingSigns progress={progress} active={heroInView} onLand={land} />}

            <div className="relative w-full max-w-[110rem] mx-auto px-3 sm:px-8 py-4 pt-[34svh] lg:py-0 pointer-events-none">
              <div ref={sign} className={`guide-sign sign-in w-full max-w-[36rem] pointer-events-auto ${live ? 'lg:!hidden' : ''}`}>
                <div className="guide-sign-face px-5 py-6 sm:px-8 sm:py-8">
                  <h1 className="text-[clamp(1.9rem,8.6vw,3.55rem)] leading-none font-extrabold tracking-[-0.03em]">
                    <Letters lines={['Every Commit', 'Builds Your World.']} />
                  </h1>
                  <p className="mt-4 text-base sm:text-lg leading-snug max-w-[26rem]">
                    Type a GitHub username and walk through its public work as a 3D city.
                  </p>
                  <form onSubmit={handleSubmit} noValidate className="mt-6">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={input}
                        onChange={(e) => {
                          setInput(e.target.value);
                          setError(null);
                        }}
                        placeholder="Username or profile link"
                        aria-label="GitHub username or profile URL"
                        aria-invalid={Boolean(error)}
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        className="sm:flex-1 min-w-0 h-13 px-4 rounded-xl text-base font-semibold bg-white text-[#10231d] placeholder:text-[#5a6e66] placeholder:font-normal"
                      />
                      <button ref={cta} type="submit" className="lean h-13 px-5 rounded-xl text-base font-extrabold bg-[var(--accent-gold)] text-[#1c1600] cursor-pointer shrink-0">
                        Generate My City
                      </button>
                    </div>
                    {error && <p role="alert" className="mt-2 text-sm font-bold text-[#ffe08a]">{error}</p>}
                  </form>
                  <p className="mt-4 text-sm flex flex-wrap gap-x-3 gap-y-1">
                    Or visit
                    {EXAMPLE_PROFILES.map((user) => (
                      <Link key={user} to={`/city/${user}?theme=${themeId}`} className="font-bold underline underline-offset-4 decoration-1 hover:decoration-2">
                        {user}
                      </Link>
                    ))}
                  </p>
                </div>
              </div>
            </div>

            {allowed && (
              <p ref={after} aria-hidden className="absolute inset-x-0 bottom-[9vh] px-8 hidden lg:block text-center opacity-0 pointer-events-none">
                <span className="guide-sign inline-block">
                  <span className="guide-sign-face block px-9 py-4 text-[clamp(2rem,4.2vw,5rem)] leading-tight font-extrabold tracking-[-0.03em]">Push code. Watch it rise.</span>
                </span>
              </p>
            )}

            <button
              type="button"
              onClick={() => (live ? stopLive() : setLive(true))}
              className="spring absolute right-4 sm:right-8 bottom-6 hidden lg:inline-flex items-center gap-2 h-12 px-4 rounded-2xl glass-panel text-sm font-bold cursor-pointer hover:-translate-y-1"
            >
              {live ? <X className="w-4 h-4" aria-hidden /> : <Hand className="w-4 h-4" aria-hidden />}
              {!live ? 'Take the controls' : drawn ? 'Done. Drag to look around' : 'Starting the 3D city…'}
            </button>
          </div>
        </section>

        <div ref={sheets} className={allowed && !live ? 'relative lg:-mt-[100vh]' : 'relative'}>
          <section id="themes" className="sheet scroll-mt-14">
            <div
              className="sheet-face overflow-hidden pt-16 sm:pt-20 pb-12 transition-[background-color] duration-700"
              style={{ backgroundColor: `color-mix(in oklab, ${palette.accent} 14%, var(--bg-canvas))` }}
            >
              <div className="px-4 sm:px-8 text-center">
                <Rise className="text-4xl sm:text-6xl font-extrabold tracking-[-0.03em]">Ten ways to build it</Rise>
                <p className="mt-3 text-lg text-[var(--text-secondary)]">Same streets, different city. The one in the middle is the one you get.</p>
              </div>
              <ThemeReel themes={themes} selected={themeId} onSelect={setThemeId} />
            </div>
          </section>

          <section id="map-key" className="sheet scroll-mt-14">
            <div className={`sheet-face bg-[var(--bg-surface)] px-4 sm:px-8 pt-16 sm:pt-20 pb-16 ${allowed ? 'lg:pb-[44vh]' : ''}`}>
              <div className="max-w-[80rem] mx-auto">
                <Rise className="text-4xl sm:text-6xl font-extrabold tracking-[-0.03em]">How to read the city</Rise>
                <p className="mt-3 text-lg text-[var(--text-secondary)] max-w-2xl">
                  Every building comes from real public data. If GitHub does not share a number, GitCity says so instead of guessing.
                </p>
                <MapKey />
              </div>
            </div>
          </section>

          <section id="readme" className="sheet scroll-mt-14">
            <div className="sheet-face bg-[var(--bg-canvas)] px-4 sm:px-8 pt-16 sm:pt-20 overflow-hidden">
              <div className="max-w-[80rem] mx-auto grid lg:grid-cols-2 gap-10 lg:gap-16 items-center">
                <div>
                  <Rise className="text-4xl sm:text-6xl font-extrabold tracking-[-0.03em]">Put it on your GitHub profile</Rise>
                  <p className="mt-4 text-lg leading-relaxed text-[var(--text-secondary)] max-w-xl">
                    Open your city, choose Export, and GitCity writes the README image, the link back to your
                    city and a GitHub Action that redraws it on a schedule. You can also save the city as PNG,
                    SVG, video, or a GLB model for other 3D tools.
                  </p>
                  <div className="mt-7 flex flex-wrap gap-3">
                    <Link ref={demo} to="/demo" className="lean h-13 px-6 flex items-center rounded-xl btn-primary text-base">Try the demo city</Link>
                    <a ref={guide} href={`${GITCITY_REPO_URL}#readme`} target="_blank" rel="noopener noreferrer" className="lean h-13 px-6 flex items-center rounded-xl tactile-surface text-base font-bold">
                      Read the setup guide
                    </a>
                  </div>
                </div>
                <TiltedReadme />
              </div>

              <footer className="mt-20">
                <Wordmark />
                <div className="mt-8 pb-8 max-w-[80rem] mx-auto flex flex-wrap items-center justify-between gap-x-8 gap-y-3 text-sm">
                  <p className="max-w-2xl text-[var(--text-secondary)]">
                    GitCity is open source (MIT). It reads public GitHub data only, needs no login to look around, and has no trackers.
                  </p>
                  <div className="flex gap-5 font-bold">
                    <Link to="/privacy" className="underline-offset-4 hover:underline">Privacy</Link>
                    <a href={GITCITY_REPO_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">Source code</a>
                  </div>
                </div>
              </footer>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
