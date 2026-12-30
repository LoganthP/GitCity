import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, Contrast, Download, GitBranch, Moon, RefreshCw, Search, Sparkles, Sun } from 'lucide-react';
import { listThemes } from '@gitcity/theme-sdk';
import { useCityStore } from '../../stores/cityStore.js';
import { parseGitHubUsernameInput } from '../../utils/githubInput.js';
import { GITCITY_REPO_URL } from '../../utils/repo.js';
import { uiOverlayIsolationProps } from '../../utils/uiEvents.js';

const REFRESH_COOLDOWN_MS = 30_000;

function RefreshButton({ onRefresh, fetching }: { onRefresh: () => void; fetching: boolean }) {
  const [until, setUntil] = useState(0);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (until <= Date.now()) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [until]);
  return (
    <button
      type="button"
      disabled={left > 0}
      onClick={() => {
        setUntil(Date.now() + REFRESH_COOLDOWN_MS);
        onRefresh();
      }}
      className="icon-btn"
      aria-label="Refresh GitHub data"
      title={left > 0 ? `Refresh available in ${left}s` : 'Refresh GitHub data'}
    >
      <RefreshCw className={`w-4 h-4 ${fetching ? 'animate-spin' : ''}`} />
    </button>
  );
}

function AppearanceMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const mode = useCityStore((s) => s.uiThemeMode);
  const highContrast = useCityStore((s) => s.highContrast);
  const reducedMotion = useCityStore((s) => s.reducedMotion);
  const actions = useCityStore.getState();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="icon-btn" aria-label="Appearance and accessibility settings" aria-expanded={open}>
        {mode === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-60 rounded-2xl p-3 glass-panel panel-in space-y-2 text-[13px]">
          <div role="radiogroup" aria-label="Interface theme" className="grid grid-cols-3 rounded-xl p-0.5 bg-[var(--bg-hover)]">
            {(['light', 'dark', 'system'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => actions.setUiThemeMode(m)}
                className={`py-1.5 rounded-lg capitalize font-bold cursor-pointer ${mode === m ? 'bg-[var(--bg-surface)] shadow-sm' : ''}`}
              >
                {m}
              </button>
            ))}
          </div>
          <label className="flex items-center justify-between py-1 cursor-pointer">
            <span className="flex items-center gap-2"><Contrast className="w-4 h-4" aria-hidden /> High contrast</span>
            <input type="checkbox" className="w-4 h-4 accent-[var(--accent-primary)]" checked={highContrast} onChange={(e) => actions.setHighContrast(e.target.checked)} />
          </label>
          <label className="flex items-center justify-between py-1 cursor-pointer">
            <span className="flex items-center gap-2"><Sparkles className="w-4 h-4" aria-hidden /> Reduce motion</span>
            <input type="checkbox" className="w-4 h-4 accent-[var(--accent-primary)]" checked={reducedMotion} onChange={(e) => actions.setReducedMotion(e.target.checked)} />
          </label>
          <button
            type="button"
            onClick={() => {
              actions.resetWorkspace();
              setOpen(false);
            }}
            className="w-full py-2 rounded-xl tactile-surface font-bold cursor-pointer hover:bg-[var(--bg-surface-elevated)]"
          >
            Reset workspace
          </button>
        </div>
      )}
    </div>
  );
}

interface ExplorerHeaderProps {
  username: string;
  isDemo: boolean;
  years: number[];
  fetching: boolean;
  onRefresh: () => void;
}

export const ExplorerHeader = memo(function ExplorerHeader({ username, isDemo, years, fetching, onRefresh }: ExplorerHeaderProps) {
  const navigate = useNavigate();
  const [input, setInput] = useState(username);
  const [error, setError] = useState<string | null>(null);
  const themes = useMemo(() => listThemes(), []);
  const themeId = useCityStore((s) => s.customization.themeId);
  const selectedYear = useCityStore((s) => s.selectedYear);
  const actions = useCityStore.getState();

  useEffect(() => {
    setInput(username);
    setError(null);
  }, [username]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseGitHubUsernameInput(input);
    if (!parsed.valid || !parsed.username) {
      setError(parsed.error);
      return;
    }
    setError(null);
    navigate(`/city/${encodeURIComponent(parsed.username)}`);
  };

  const cluster = 'flex items-center gap-1 h-12 px-1.5 rounded-2xl glass-panel pointer-events-auto';
  const select = 'h-9 px-2 rounded-xl text-[13px] font-semibold bg-transparent hover:bg-[var(--bg-hover)] cursor-pointer';

  return (
    <header className="fixed z-30 top-2 left-[var(--edge)] right-[var(--edge)] flex items-start justify-between gap-2 pointer-events-none">
      <div {...uiOverlayIsolationProps} className={`${cluster} relative min-w-0`}>
        <Link to="/" className="flex items-center gap-2 pr-2 h-9 font-bold" aria-label="GitCity home">
          <span className="w-9 h-9 rounded-xl bg-[var(--sign-green)] text-white flex items-center justify-center">
            <Building2 className="w-[1.15rem] h-[1.15rem]" aria-hidden />
          </span>
          <span className="hidden sm:inline text-[17px]">GitCity</span>
        </Link>
        <form onSubmit={submit} className="flex items-center gap-1 min-w-0" role="search">
          <div className="relative min-w-0">
            <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" aria-hidden />
            <input
              type="text"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setError(null);
              }}
              placeholder={isDemo ? 'Your GitHub username' : 'GitHub username'}
              aria-label="Search GitHub username"
              aria-invalid={Boolean(error)}
              className="w-full max-w-48 h-9 pl-8 pr-2 rounded-xl text-sm tactile-surface"
            />
          </div>
          <button type="submit" className="h-9 px-3 rounded-xl text-[13px] btn-primary cursor-pointer">Go</button>
        </form>
        {error && (
          <p role="alert" className="absolute top-full left-0 mt-2 px-3 py-2 rounded-xl bg-red-700 text-white text-[13px] font-semibold shadow-lg">
            {error}
          </p>
        )}
      </div>

      <div {...uiOverlayIsolationProps} className={cluster}>
        {years.length > 0 && (
          <select
            aria-label="Contribution year"
            value={selectedYear ?? ''}
            onChange={(e) => actions.setSelectedYear(e.target.value ? Number(e.target.value) : null)}
            className={`${select} hidden md:block`}
          >
            <option value="">Last 12 months</option>
            {years.map((yr) => (
              <option key={yr} value={yr}>{yr}</option>
            ))}
          </select>
        )}
        <select
          aria-label="City theme"
          value={themeId}
          onChange={(e) => actions.updateCustomization({ themeId: e.target.value })}
          className={`${select} max-w-24 sm:max-w-none`}
        >
          {themes.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
        {!isDemo && <RefreshButton onRefresh={onRefresh} fetching={fetching} />}
        <AppearanceMenu />
        <a href={GITCITY_REPO_URL} target="_blank" rel="noopener noreferrer" className="icon-btn !hidden sm:!inline-flex" aria-label="GitCity GitHub Repository">
          <GitBranch className="w-4 h-4" />
        </a>
        <button
          type="button"
          onClick={() => actions.setActiveDock('export')}
          className="hidden sm:inline-flex h-9 items-center gap-1.5 px-3 rounded-xl text-[13px] btn-primary cursor-pointer"
        >
          <Download className="w-4 h-4" aria-hidden /> Export
        </button>
      </div>
    </header>
  );
});
