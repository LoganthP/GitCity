import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

export function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] px-4 sm:px-8 py-10">
      <div className="max-w-3xl mx-auto space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--accent-primary)]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to GitCity
        </Link>

        <div className="p-6 sm:p-8 rounded-3xl tactile-surface space-y-5">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-7 h-7 text-[var(--accent-primary)]" />
            <h1 className="font-display text-2xl sm:text-3xl font-bold">
              Privacy & Data Transparency
            </h1>
          </div>

          <section className="space-y-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              1. Public GitHub Data Only
            </h2>
            <p>
              GitCity queries only publicly accessible GitHub profile metadata, public
              repositories, languages, stargazers, forks, and public contribution calendar totals
              via official GitHub REST and GraphQL APIs. Private repositories are never queried
              or exposed.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              2. Caching & Browser Storage
            </h2>
            <p>
              Public API responses may be cached temporarily (default 30 minutes) on the server and
              CDN to respect GitHub rate limits. GitCity does not store user preferences in browser
              localStorage; shareable customizations are encoded directly in URL parameters.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              3. Optional Database Snapshots
            </h2>
            <p>
              Core city exploration and README SVG embeds work without any database. If a deployment
              enables optional Neon PostgreSQL storage, only user-initiated published city snapshots
              are stored, protected by a per-snapshot edit token.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              4. Zero Tracking
            </h2>
            <p>
              GitCity includes no third-party advertising trackers, behavioral analytics scripts, or
              cross-site cookies.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
