import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Code2,
  Compass,
  GitBranch,
  Layers,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { generateCityModel } from '@gitcity/city-engine';
import { createDemoDataset } from '@gitcity/data-normalizer';
import { listThemes } from '@gitcity/theme-sdk';
import { CityCanvas2DFallback } from '../scene/CityCanvas2DFallback.js';
import { useCityStore } from '../stores/cityStore.js';
import { parseGitHubUsernameInput } from '../utils/githubInput.js';
import { GITCITY_REPO_URL } from '../utils/repo.js';

const EXAMPLE_PROFILES = ['octocat', 'gaearon', 'sindresorhus', 'torvalds'];

export function LandingPage() {
  const navigate = useNavigate();
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [previewThemeId, setPreviewThemeId] = useState('emerald');

  const uiThemeMode = useCityStore((s) => s.uiThemeMode);
  const setUiThemeMode = useCityStore((s) => s.setUiThemeMode);
  const updateCustomization = useCityStore((s) => s.updateCustomization);

  const themes = useMemo(() => listThemes(), []);
  const demoCity = useMemo(() => {
    const dataset = createDemoDataset();
    return generateCityModel(dataset, { themeId: previewThemeId });
  }, [previewThemeId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseGitHubUsernameInput(input);
    if (!parsed.valid || !parsed.username) {
      setError(parsed.error);
      return;
    }
    setError(null);
    updateCustomization({ themeId: previewThemeId }, false);
    navigate(`/city/${encodeURIComponent(parsed.username)}?theme=${encodeURIComponent(previewThemeId)}`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Header */}
      <header className="sticky top-0 z-20 px-4 sm:px-8 py-3.5 flex items-center justify-between glass-panel border-t-0 border-x-0">
        <Link to="/" className="flex items-center gap-2.5 font-display font-bold text-lg">
          <span className="w-9 h-9 rounded-xl bg-[var(--accent-primary)] text-white flex items-center justify-center shadow-sm">
            <Building2 className="w-5 h-5" />
          </span>
          <span>GitCity</span>
        </Link>

        <nav className="flex items-center gap-2 sm:gap-3 text-sm">
          <Link
            to="/demo"
            className="px-3 py-2 rounded-xl tactile-surface text-xs font-semibold hover:border-[var(--accent-primary)] transition-colors touch-target flex items-center"
          >
            Demo Mode
          </Link>
          <Link
            to="/privacy"
            className="px-3 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hidden sm:flex items-center"
          >
            Privacy
          </Link>
          <button
            type="button"
            onClick={() => setUiThemeMode(uiThemeMode === 'dark' ? 'light' : 'dark')}
            className="p-2.5 rounded-xl tactile-surface cursor-pointer touch-target flex items-center justify-center"
            aria-label="Toggle light or dark interface theme"
          >
            {uiThemeMode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <a
            href={GITCITY_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="p-2.5 rounded-xl tactile-surface touch-target flex items-center justify-center"
            aria-label="GitCity GitHub Repository"
          >
            <GitBranch className="w-4 h-4" />
          </a>
        </nav>
      </header>

      {/* Hero + Immediate Action */}
      <main className="flex-1 px-4 sm:px-8 py-8 sm:py-12 max-w-7xl mx-auto w-full space-y-12">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold tactile-surface text-[var(--accent-primary)]">
              <Sparkles className="w-3.5 h-3.5" />
              Open-Source GitHub Contribution Universe
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08]">
              Every Commit Builds Your World.
            </h1>

            <p className="text-base sm:text-lg text-[var(--text-secondary)] max-w-xl leading-relaxed">
              Transform real GitHub repositories, programming languages, stars, forks, and
              contribution streaks into an interactive 3D procedural city you can explore, compare,
              and embed in your README.
            </p>

            <form onSubmit={handleSubmit} className="space-y-2.5 max-w-xl" noValidate>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => {
                    setInput(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="GitHub username or URL (e.g. octocat)"
                  aria-label="GitHub username or profile URL"
                  className="flex-1 px-4 py-3.5 rounded-2xl text-sm sm:text-base tactile-surface outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl text-sm sm:text-base font-semibold text-white bg-[var(--accent-primary)] hover:opacity-95 transition-opacity cursor-pointer touch-target shrink-0"
                >
                  Generate My City
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
              {error && (
                <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {error}
                </p>
              )}
            </form>

            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span>Explore real profiles:</span>
              {EXAMPLE_PROFILES.map((user) => (
                <Link
                  key={user}
                  to={`/city/${user}?theme=${previewThemeId}`}
                  className="px-2.5 py-1 rounded-full tactile-surface font-mono-stat hover:border-[var(--accent-primary)] transition-colors"
                >
                  @{user}
                </Link>
              ))}
            </div>
          </div>

          {/* Interactive Miniature Demonstration City */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl overflow-hidden tactile-surface shadow-lg">
              <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between text-xs">
                <span className="font-semibold flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[var(--accent-primary)]" />
                  Interactive Demonstration City
                </span>
                <Link
                  to="/demo"
                  className="font-semibold text-[var(--accent-primary)] hover:underline"
                >
                  Open Full 3D Demo →
                </Link>
              </div>
              <div className="h-72 sm:h-88">
                <CityCanvas2DFallback
                  city={demoCity}
                  themeId={previewThemeId}
                  compact
                  reasonLabel="Demonstration Mode · Sample Data"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Theme Previews */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl font-bold">10 Distinct Architectural Themes</h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Click any theme to preview its architectural identity above, or extend via the JSON Theme SDK.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {themes.map((t) => {
              const active = previewThemeId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPreviewThemeId(t.id)}
                  className={`p-3 rounded-2xl text-left transition-all cursor-pointer ${
                    active
                      ? 'ring-2 ring-[var(--accent-primary)] tactile-surface'
                      : 'tactile-surface opacity-90 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-2">
                    <span
                      className="w-5 h-5 rounded-lg border border-black/10"
                      style={{ backgroundColor: t.palette.sky }}
                    />
                    <span
                      className="w-5 h-5 rounded-lg border border-black/10"
                      style={{ backgroundColor: t.palette.accent }}
                    />
                    <span
                      className="w-5 h-5 rounded-lg border border-black/10"
                      style={{ backgroundColor: t.palette.ground }}
                    />
                  </div>
                  <div className="font-display font-semibold text-xs">{t.name}</div>
                  <div className="text-[11px] text-[var(--text-secondary)] line-clamp-2 mt-0.5">
                    {t.description}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* How GitHub Data Becomes a City */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl tactile-surface space-y-2">
            <Code2 className="w-5 h-5 text-[var(--accent-primary)]" />
            <h3 className="font-display font-bold text-base">Language Districts</h3>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Public repositories are deterministically clustered into technology quarters based on
              primary programming language and explicit repository topics.
            </p>
          </div>
          <div className="p-5 rounded-2xl tactile-surface space-y-2">
            <Layers className="w-5 h-5 text-[var(--accent-secondary)]" />
            <h3 className="font-display font-bold text-base">Metrics to Architecture</h3>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Logarithmic default-branch commits shape building height, stars crown rooftops with
              monuments, forks add satellites, and streaks power energy towers.
            </p>
          </div>
          <div className="p-5 rounded-2xl tactile-surface space-y-2">
            <Compass className="w-5 h-5 text-[var(--accent-gold)]" />
            <h3 className="font-display font-bold text-base">README & Export Ready</h3>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Generate live SVG embeds for your GitHub profile README, automate updates with our
              GitHub Action, or export PNG, JSON, GLB, and WebM.
            </p>
          </div>
        </section>

        {/* Open-Source & Privacy Footer Banner */}
        <section className="p-6 rounded-3xl tactile-surface flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-6 h-6 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display font-bold text-sm">
                Privacy-First & Open Source (MIT)
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 max-w-2xl">
                No login required. GitCity reads only public GitHub data via official APIs, never
                collects private repositories, and never uses browser localStorage or hidden trackers.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/privacy"
              className="px-3.5 py-2 rounded-xl tactile-surface text-xs font-semibold"
            >
              Read Privacy Policy
            </Link>
            <a
              href={GITCITY_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] text-white text-xs font-semibold"
            >
              <GitBranch className="w-3.5 h-3.5" />
              Contribute
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
