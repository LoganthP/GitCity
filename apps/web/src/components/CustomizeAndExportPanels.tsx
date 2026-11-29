import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  GitPullRequest,
  Palette,
  Redo2,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldAlert,
  Sliders,
  Sparkles,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  buildGitCityEmbed,
  buildScheduledWorkflowYaml,
  contributionSvgVariants,
  extractParkSpecFromCity,
  renderCityToSvg,
  renderContributionParkToSvg,
  renderContributionSkylineToSvg,
  validatePublicHttpsUrl,
  type ParkAnimationStyle,
  type ParkBackgroundStyle,
} from '@gitcity/renderer-svg';
import {
  CityCustomizationSchema,
  type CityCustomization,
  type CityModel,
} from '@gitcity/shared-types';
import { listThemes } from '@gitcity/theme-sdk';
import type { CitySceneHandle } from '../scene/CityScene3D.js';
import {
  ApiRequestError,
  commitGitHubProfilePublish,
  fetchGitHubProfileRepoStatus,
  fetchServerConfig,
  logoutGitHubProfile,
  previewGitHubProfilePublish,
  publishCustomCity,
  type GitHubPublishCommitResult,
  type GitHubPublishPreview,
  type ProfilePublishPayload,
} from '../services/api.js';
import { useCityStore } from '../stores/cityStore.js';
import { GITCITY_ACTION_REF } from '../utils/repo.js';
import { drawSvgFrame, encodeSvgGif } from '../utils/parkExport.js';
import { uiOverlayIsolationProps } from '../utils/uiEvents.js';

interface CustomizationStudioProps {
  city: CityModel;
  onClose: () => void;
}

export function CustomizationStudio({ city, onClose }: CustomizationStudioProps) {
  const customization = useCityStore((s) => s.customization);
  const undoStack = useCityStore((s) => s.undoStack);
  const redoStack = useCityStore((s) => s.redoStack);
  const updateCustomization = useCityStore((s) => s.updateCustomization);
  const replaceCustomization = useCityStore((s) => s.replaceCustomization);
  const resetCustomization = useCityStore((s) => s.resetCustomization);
  const undo = useCityStore((s) => s.undoCustomization);
  const redo = useCityStore((s) => s.redoCustomization);

  const [jsonText, setJsonText] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  const themes = useMemo(() => listThemes(), []);

  const handleExportJson = () => {
    setJsonText(JSON.stringify(customization, null, 2));
    setStatusMsg('Customization JSON generated below.');
  };

  const handleImportJson = () => {
    try {
      const parsed = CityCustomizationSchema.parse(JSON.parse(jsonText));
      replaceCustomization(parsed);
      setStatusMsg('Imported customization configuration.');
    } catch {
      setStatusMsg('Invalid customization JSON.');
    }
  };

  const handleCopyShareUrl = async () => {
    const ok = await copyToClipboard(window.location.href);
    setStatusMsg(ok ? 'Shareable URL copied to clipboard.' : `Copy failed — share this URL: ${window.location.href}`);
  };

  const handlePublish = async () => {
    if (city.isDemo) {
      setStatusMsg('Switch to a real GitHub profile before publishing.');
      return;
    }
    setPublishing(true);
    setStatusMsg(null);
    try {
      const res = await publishCustomCity({
        username: city.username,
        title: `${city.username}'s ${customization.themeId} city`,
        themeId: customization.themeId,
        customization,
      });
      setStatusMsg(`Published! City ID: ${res.record.id}`);
    } catch (err) {
      setStatusMsg(
        err instanceof Error
          ? err.message
          : 'Database storage is unavailable on this server.',
      );
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div
      {...uiOverlayIsolationProps}
      className="fixed z-30 inset-x-3 bottom-20 md:inset-x-auto md:left-4 md:bottom-24 md:w-[30rem] max-h-[62vh] overflow-y-auto rounded-2xl p-4 glass-panel space-y-4"
      data-testid="customization-studio"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Palette className="w-5 h-5 text-[var(--accent-primary)]" />
          <h2 className="font-display text-base font-bold">City Customization Studio</h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={undo}
            disabled={undoStack.length === 0}
            className="p-2 rounded-lg tactile-surface disabled:opacity-40 cursor-pointer"
            aria-label="Undo customization"
            title="Undo"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={redoStack.length === 0}
            className="p-2 rounded-lg tactile-surface disabled:opacity-40 cursor-pointer"
            aria-label="Redo customization"
            title="Redo"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={resetCustomization}
            className="p-2 rounded-lg tactile-surface cursor-pointer"
            aria-label="Reset customization to defaults"
            title="Reset to default"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-black/5 cursor-pointer"
            aria-label="Close customization studio"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div>
        <div className="text-xs font-semibold mb-2">City Theme ({themes.length})</div>
        <div className="grid grid-cols-2 gap-1.5">
          {themes.map((t) => {
            const active = customization.themeId === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => updateCustomization({ themeId: t.id })}
                className={`p-2 rounded-xl text-left text-xs flex items-center gap-2 cursor-pointer transition-all ${
                  active
                    ? 'ring-2 ring-[var(--accent-primary)] tactile-surface font-semibold'
                    : 'tactile-surface opacity-90 hover:opacity-100'
                }`}
              >
                <span
                  className="w-4 h-4 rounded-full shrink-0 border border-black/10"
                  style={{ backgroundColor: t.palette.accent }}
                />
                <span className="truncate">{t.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <label className="space-y-1">
          <span className="font-medium text-[var(--text-secondary)]">Time of Day</span>
          <select
            value={customization.timeOfDay}
            onChange={(e) =>
              updateCustomization({
                timeOfDay: e.target.value as CityCustomization['timeOfDay'],
              })
            }
            className="w-full p-2 rounded-xl tactile-surface"
          >
            <option value="day">Daylight</option>
            <option value="sunset">Golden Sunset</option>
            <option value="night">Night</option>
            <option value="auto">Theme Default</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="font-medium text-[var(--text-secondary)]">Weather</span>
          <select
            value={customization.weather}
            onChange={(e) =>
              updateCustomization({
                weather: e.target.value as CityCustomization['weather'],
              })
            }
            className="w-full p-2 rounded-xl tactile-surface"
          >
            <option value="theme_default">Theme Default</option>
            <option value="clear">Clear Sky</option>
            <option value="rain">Rain</option>
            <option value="snow">Snowfall</option>
            <option value="petals">Sakura Petals</option>
            <option value="stars">Starfield</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="font-medium text-[var(--text-secondary)]">Building Style</span>
          <select
            value={customization.buildingStyleOverride}
            onChange={(e) =>
              updateCustomization({
                buildingStyleOverride: e.target.value as CityCustomization['buildingStyleOverride'],
              })
            }
            className="w-full p-2 rounded-xl tactile-surface"
          >
            <option value="theme_default">Theme Default</option>
            <option value="modern">Modern Glass</option>
            <option value="stepped">Stepped Campus</option>
            <option value="minimal">Minimalist Prism</option>
            <option value="voxel">Voxel Blocks</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="font-medium text-[var(--text-secondary)]">Shadow Quality</span>
          <select
            value={customization.shadowQuality}
            onChange={(e) =>
              updateCustomization({
                shadowQuality: e.target.value as CityCustomization['shadowQuality'],
              })
            }
            className="w-full p-2 rounded-xl tactile-surface"
          >
            <option value="off">Off</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        {(
          [
            ['showLabels', 'World Labels'],
            ['showRoads', 'Roads & Paths'],
            ['showDecorations', 'Monuments & Trees'],
            ['showCalendarPark', 'Calendar Park'],
          ] as const
        ).map(([key, label]) => (
          <label
            key={key}
            className="flex items-center justify-between p-2.5 rounded-xl tactile-surface cursor-pointer"
          >
            <span>{label}</span>
            <input
              type="checkbox"
              checked={customization[key]}
              onChange={(e) => updateCustomization({ [key]: e.target.checked })}
              className="accent-[var(--accent-primary)] w-4 h-4"
            />
          </label>
        ))}
      </div>

      <div className="space-y-2 text-xs">
        <div className="flex justify-between">
          <span className="font-medium flex items-center gap-1">
            <Sliders className="w-3.5 h-3.5" /> District Spacing
          </span>
          <span className="font-mono-stat">{customization.districtSpacing.toFixed(2)}x</span>
        </div>
        <input
          type="range"
          min={0.8}
          max={1.5}
          step={0.05}
          value={customization.districtSpacing}
          onChange={(e) => updateCustomization({ districtSpacing: Number(e.target.value) })}
          className="w-full accent-[var(--accent-primary)]"
        />
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        <button
          type="button"
          onClick={handleCopyShareUrl}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl tactile-surface cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5" /> Copy Share URL
        </button>
        <button
          type="button"
          onClick={handleExportJson}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl tactile-surface cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> Export JSON
        </button>
        <button
          type="button"
          onClick={handlePublish}
          disabled={publishing}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent-primary)] text-white cursor-pointer disabled:opacity-50"
        >
          <Upload className="w-3.5 h-3.5" /> {publishing ? 'Publishing…' : 'Publish Snapshot'}
        </button>
      </div>

      <div className="space-y-1.5">
        <textarea
          value={jsonText}
          onChange={(e) => setJsonText(e.target.value)}
          placeholder="Paste customization JSON here to import…"
          rows={3}
          className="w-full p-2 rounded-xl text-[11px] font-mono-stat tactile-surface"
        />
        {jsonText && (
          <button
            type="button"
            onClick={handleImportJson}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-secondary)] text-white cursor-pointer"
          >
            Apply Imported JSON
          </button>
        )}
      </div>

      {statusMsg && (
        <div className="text-xs text-[var(--accent-primary)] font-medium">{statusMsg}</div>
      )}
    </div>
  );
}

interface ExportPanelProps {
  city: CityModel;
  themeId: string;
  selectedYear: number | null;
  calendarLoading: boolean;
  sceneRef: React.RefObject<CitySceneHandle | null>;
  onClose: () => void;
}

const CITY_EXPORT_PRESETS = [
  { id: 'github-profile', label: 'GitHub Profile README', width: 900, height: 480 },
  { id: 'github-repo', label: 'GitHub Repo README', width: 840, height: 420 },
  { id: 'linkedin', label: 'LinkedIn Post', width: 1200, height: 627 },
  { id: 'social-square', label: 'Social Square', width: 1080, height: 1080 },
  { id: 'wallpaper', label: 'Desktop Wallpaper', width: 1920, height: 1080 },
  { id: 'slides', label: 'Presentation Slide', width: 1600, height: 900 },
] as const;

const PARK_DIMENSIONS = [
  { id: 'standard', label: 'Standard README', skyline: [900, 558], park: [960, 240] },
  { id: 'wide', label: 'Large README', skyline: [1200, 744], park: [1200, 300] },
  { id: 'hd', label: 'High Resolution', skyline: [1600, 992], park: [1600, 400] },
] as const;

interface ParkSettings {
  layout: 'skyline' | 'park';
  theme: string;
  animation: ParkAnimationStyle;
  duration: number;
  dimensions: (typeof PARK_DIMENSIONS)[number]['id'];
  background: ParkBackgroundStyle;
  labels: boolean;
  stats: boolean;
  branding: boolean;
  color: string;
}

const ORIGINAL_PARK_SETTINGS: ParkSettings = {
  layout: 'skyline',
  theme: 'github-dark',
  animation: 'wave',
  duration: 9,
  dimensions: 'standard',
  background: 'theme',
  labels: false,
  stats: true,
  branding: true,
  color: '',
};

function getPublicBaseUrl(input: string): string | null {
  return validatePublicHttpsUrl(input);
}

const SNIPPET_CLASSES = 'w-full p-2 rounded-lg bg-black/5 dark:bg-black/30 text-[11px] font-mono-stat whitespace-pre-wrap break-all overflow-auto select-text';

/** Clipboard API with a textarea fallback for non-secure (http://LAN) deployments. */
async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function rasterizeSvgToPngBlob(svg: string, width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas context unavailable.');
  await drawSvgFrame(context, svg);
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!png) throw new Error('Unable to encode PNG.');
  return png;
}

export function ExportPanel({ city, themeId, selectedYear, calendarLoading, sceneRef, onClose }: ExportPanelProps) {
  const [studioTab, setStudioTab] = useState<'park' | 'city'>('park');

  const [park, setPark] = useState<ParkSettings>(ORIGINAL_PARK_SETTINGS);
  const [embedFormat, setEmbedFormat] = useState<'repo-svg' | 'live-svg' | 'repo-gif'>('repo-svg');
  const [customPublicDomain, setCustomPublicDomain] = useState('');
  const [actionRef, setActionRef] = useState(GITCITY_ACTION_REF);
  const [parkBusy, setParkBusy] = useState(false);
  const [enableAutoRefresh, setEnableAutoRefresh] = useState(true);
  const [publishPreview, setPublishPreview] = useState<GitHubPublishPreview | null>(null);
  const [publishResult, setPublishResult] = useState<GitHubPublishCommitResult | null>(null);
  const [publishError, setPublishError] = useState<{
    code: string;
    message: string;
    details?: Record<string, unknown>;
  } | null>(null);
  const updatePark = (patch: Partial<ParkSettings>) => {
    setPark((current) => ({ ...current, ...patch }));
    setPublishPreview(null);
    setPublishResult(null);
    setPublishError(null);
  };

  const queryClient = useQueryClient();

  // Full City Export state
  const [presetId, setPresetId] = useState<string>('github-profile');
  const [angle, setAngle] = useState<'isometric' | 'front' | 'topdown'>('isometric');
  const [showStats, setShowStats] = useState(true);

  const [progress, setProgress] = useState<number | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const themes = useMemo(() => listThemes(), []);
  const serverConfigQuery = useQuery({
    queryKey: ['server-config'],
    queryFn: ({ signal }) => fetchServerConfig(signal),
    staleTime: 60_000 * 10,
  });

  const profileRepoQuery = useQuery({
    queryKey: ['github-profile-repo'],
    queryFn: ({ signal }) => fetchGitHubProfileRepoStatus(signal),
    staleTime: 30_000,
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ghError = params.get('gh_error');
    if (ghError) {
      setPublishError({
        code: ghError,
        message: `GitHub connection did not complete (${ghError}). You can try again or use the offline bundle below.`,
      });
    }
  }, []);

  const parkDim = PARK_DIMENSIONS.find((dimension) => dimension.id === park.dimensions) ?? PARK_DIMENSIONS[0];
  const [parkWidth, parkHeight] = parkDim[park.layout];
  const parkSpec = useMemo(() => {
    const spec = extractParkSpecFromCity(city);
    return city.isDemo ? spec : { ...spec, year: selectedYear };
  }, [city, selectedYear]);

  const renderPark = useCallback((animated: boolean, background = park.background) => {
    const common = {
      width: parkWidth,
      height: parkHeight,
      background,
      accentColor: park.color || undefined,
      showLabels: park.labels,
      showStats: park.stats,
      showBranding: park.branding,
    };
    return park.layout === 'skyline'
      ? renderContributionSkylineToSvg(parkSpec, {
          ...common,
          theme: park.theme,
          animation: animated ? park.animation : 'none',
          durationSec: park.duration,
        })
      : renderContributionParkToSvg(parkSpec, {
          ...common,
          themeId: park.theme,
          animated,
          animationStyle: park.animation,
          animationDurationSec: park.duration,
        });
  }, [park, parkHeight, parkSpec, parkWidth]);

  const animatedParkSvg = useMemo(() => renderPark(true), [renderPark]);
  const [previewUrl, setPreviewUrl] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([animatedParkSvg], { type: 'image/svg+xml' }));
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [animatedParkSvg]);

  const isLocalHost = useMemo(
    () => /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i.test(window.location.hostname),
    [],
  );
  const rawCandidatePublicUrl =
    customPublicDomain.trim() || serverConfigQuery.data?.data.publicAppUrl || window.location.origin;
  const configuredPublicUrl = getPublicBaseUrl(rawCandidatePublicUrl);
  const publicBaseUrl = configuredPublicUrl || 'https://your-gitcity.vercel.app';

  const parkAsset = 'assets/gitcity-contribution.svg';
  const [systemSvg, lightSvg, darkSvg] = contributionSvgVariants(parkAsset);
  const svgAssets = [systemSvg, lightSvg, darkSvg];
  const gifAsset = 'assets/gitcity-contribution.gif';

  const embedBundle = useMemo(
    () =>
      configuredPublicUrl
        ? buildGitCityEmbed({
            username: parkSpec.username,
            isDemo: city.isDemo,
            publicBaseUrl: configuredPublicUrl,
            format: embedFormat,
            layout: park.layout,
            theme: park.theme,
            animation: park.animation,
            durationSec: park.duration,
            background: park.background,
            width: parkWidth,
            height: parkHeight,
            labels: park.labels,
            stats: park.stats,
            branding: park.branding,
            color: park.color || undefined,
            year: selectedYear,
          })
        : null,
    [
      city.isDemo,
      configuredPublicUrl,
      embedFormat,
      park,
      parkHeight,
      parkSpec.username,
      parkWidth,
      selectedYear,
    ],
  );

  const embedImageSrc =
    embedBundle?.imageSrc ??
    (embedFormat === 'repo-svg'
      ? `./${parkAsset}`
      : embedFormat === 'repo-gif'
        ? `./${gifAsset}`
        : null);
  const parkLink = embedBundle?.cityUrl ?? null;
  const embedImageUrl = embedFormat === 'live-svg' ? (embedBundle?.imageSrc ?? null) : embedImageSrc;
  const parkMarkdown =
    embedBundle?.markdown ??
    (embedImageSrc ? `![Explore ${parkSpec.username}’s GitCity](${embedImageSrc})` : '');
  const parkHtml =
    embedBundle?.html ??
    (embedImageSrc
      ? embedFormat === 'repo-svg'
        ? `<picture>\n  <source media="(prefers-color-scheme: dark)" srcset="./${darkSvg.path}">\n  <source media="(prefers-color-scheme: light)" srcset="./${lightSvg.path}">\n  <img src="./${parkAsset}" alt="Explore ${parkSpec.username}’s GitCity" width="${parkWidth}" />\n</picture>`
        : `<img src="${embedImageSrc}" alt="Explore ${parkSpec.username}’s GitCity" width="${parkWidth}" />`
      : '');

  const validActionRef = /^[\w.-]+\/[\w.-]+@[\w./-]+$/.test(actionRef.trim());
  const workflowYaml =
    validActionRef && (embedFormat === 'repo-svg' || embedFormat === 'repo-gif')
      ? buildScheduledWorkflowYaml({
          actionRef: actionRef.trim(),
          username: parkSpec.username,
          format: embedFormat === 'repo-gif' ? 'repo-gif' : 'repo-svg',
          layout: park.layout,
          theme: park.theme,
          animation: park.animation,
          durationSec: park.duration,
          background: park.background,
          width: parkWidth,
          height: parkHeight,
          labels: park.labels,
          stats: park.stats,
          branding: park.branding,
          color: park.color || undefined,
          year: selectedYear,
          isDemo: city.isDemo,
        })
      : '';

  const buildPublishRequestPayload = (commitMode: 'direct' | 'pull_request' = 'direct'): ProfilePublishPayload | null => {
    if (!configuredPublicUrl) return null;
    return {
      targetUsername: parkSpec.username,
      publicAppUrl: configuredPublicUrl,
      format: embedFormat,
      layout: park.layout,
      themeId: park.theme,
      animation: park.animation,
      background: park.background,
      accentColor: park.color || undefined,
      durationSec: park.duration,
      width: parkWidth,
      height: parkHeight,
      showLabels: park.labels,
      showStats: park.stats,
      showBranding: park.branding,
      year: selectedYear ?? null,
      includeWorkflow: embedFormat !== 'live-svg' && enableAutoRefresh,
      commitMode,
      actionRef: validActionRef ? actionRef.trim() : GITCITY_ACTION_REF,
      useDemo: city.isDemo,
    };
  };

  const previewMutation = useMutation({
    mutationFn: async () => {
      const payload = buildPublishRequestPayload('direct');
      if (!payload) {
        throw new ApiRequestError(
          'VALIDATION_ERROR',
          'Enter a valid public HTTPS GitCity URL before previewing.',
          400,
        );
      }
      return previewGitHubProfilePublish(payload);
    },
    onSuccess: (data) => {
      setPublishPreview(data);
      setPublishError(null);
      setPublishResult(null);
    },
    onError: (err) => {
      setPublishPreview(null);
      if (err instanceof ApiRequestError) {
        setPublishError({ code: err.code, message: err.message, details: err.details });
      } else {
        setPublishError({
          code: 'INTERNAL_ERROR',
          message: err instanceof Error ? err.message : 'Unable to preview README changes.',
        });
      }
    },
  });

  const commitMutation = useMutation({
    mutationFn: async (commitMode: 'direct' | 'pull_request') => {
      const payload = buildPublishRequestPayload(commitMode);
      if (!payload) {
        throw new ApiRequestError(
          'VALIDATION_ERROR',
          'Enter a valid public HTTPS GitCity URL before publishing.',
          400,
        );
      }
      return commitGitHubProfilePublish(payload);
    },
    onSuccess: (data) => {
      setPublishResult(data);
      setPublishError(null);
      void queryClient.invalidateQueries({ queryKey: ['github-profile-repo'] });
    },
    onError: (err) => {
      if (err instanceof ApiRequestError) {
        setPublishError({ code: err.code, message: err.message, details: err.details });
      } else {
        setPublishError({
          code: 'GITHUB_PUBLISH_FAILED',
          message: err instanceof Error ? err.message : 'Publishing to GitHub failed.',
        });
      }
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: () => logoutGitHubProfile(),
    onSuccess: () => {
      setPublishPreview(null);
      setPublishResult(null);
      setPublishError(null);
      void queryClient.invalidateQueries({ queryKey: ['github-profile-repo'] });
    },
  });

  const cliCommands = [
    'corepack pnpm install --frozen-lockfile',
    'corepack pnpm --filter @gitcity/cli... build',
    [
      'node packages/cli/dist/bin.js export',
      `--username ${parkSpec.username}`,
      park.layout === 'skyline' ? '--layout skyline' : '--park',
      embedFormat === 'repo-gif'
        ? '--format gif'
        : park.layout === 'skyline'
          ? '--format skyline'
          : '--format animated-svg',
      `--theme ${park.theme} --width ${parkWidth} --height ${parkHeight}`,
      `--animation ${park.animation}`,
      embedFormat !== 'repo-gif' && '--appearance-bundle',
      park.duration && `--duration ${park.duration}`,
      `--labels ${park.labels} --stats ${park.stats} --branding ${park.branding}`,
      park.color && `--color "${park.color}"`,
      selectedYear && `--year ${selectedYear}`,
      city.isDemo ? '--demo' : '--require-calendar',
      `--output ${embedFormat === 'repo-gif' ? gifAsset : parkAsset}`,
    ].filter(Boolean).join(' '),
  ].join('\n');

  // Full City Export snippet (kept compatible with existing E2E selector)
  const preset = CITY_EXPORT_PRESETS.find((p) => p.id === presetId) ?? CITY_EXPORT_PRESETS[0];
  const citySvgQuery = `username=${encodeURIComponent(city.username)}&theme=${encodeURIComponent(
    themeId,
  )}&width=${preset.width}&height=${preset.height}&stats=${showStats}${
    city.isDemo ? '&demo=true' : ''
  }`;
  const cityReadmeMarkdown = `[![My GitCity](${publicBaseUrl}/api/svg?${citySvgQuery})](${publicBaseUrl}/city/${encodeURIComponent(
    city.username,
  )}?theme=${encodeURIComponent(themeId)})`;

  const copyText = async (key: string, text: string) => {
    const ok = await copyToClipboard(text);
    setCopiedKey(ok ? key : null);
    if (!ok) {
      setExportMessage('Copy failed — select the snippet text and copy it manually.');
      return;
    }
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const downloadPark = async (format: 'animated.svg' | 'static.svg' | 'gif' | 'png') => {
    setParkBusy(true);
    setProgress(5);
    setExportMessage(format === 'gif' ? 'Encoding animated GIF…' : null);
    const filename = `gitcity-${park.layout}-${parkSpec.username}-${park.theme}${format.endsWith('.svg') ? '-' : '.'}${format}`;
    try {
      let blob: Blob;
      const rasterBackground = park.background === 'system'
        ? window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
        : park.background;
      if (format === 'gif') {
        // Include the staggered rise time so late bars finish before the final frame.
        const riseTail = park.layout === 'skyline' && park.animation === 'rise' ? park.duration * 0.28 + 0.12 : 0;
        blob = await encodeSvgGif(
          renderPark(true, rasterBackground), parkWidth, parkHeight, park.duration + riseTail,
          !riseTail, setProgress,
        );
      } else if (format === 'png') {
        blob = await rasterizeSvgToPngBlob(renderPark(false, rasterBackground), parkWidth, parkHeight);
      } else {
        blob = new Blob([format === 'animated.svg' ? animatedParkSvg : renderPark(false)], {
          type: 'image/svg+xml;charset=utf-8',
        });
      }
      triggerDownload(blob, filename);
      setExportMessage(`Download started for ${filename}.`);
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'Image export failed.');
    } finally {
      setParkBusy(false);
      setProgress(null);
    }
  };

  const workflowPath = '.github/workflows/gitcity.yml';
  const downloadSvgBundle = async (includeWorkflow = false) => {
    setParkBusy(true);
    setExportMessage(null);
    try {
      const { strToU8, zipSync } = await import('fflate');
      const files = Object.fromEntries(svgAssets.map(({ path, background }) =>
        [path, strToU8(renderPark(true, background))],
      ));
      if (includeWorkflow && workflowYaml) files[workflowPath] = strToU8(`${workflowYaml}\n`);
      const repositoryImage = `![Explore ${parkSpec.username}’s GitCity](./${parkAsset})`;
      const readmeSnippet = parkLink
        ? `[${repositoryImage}](${parkLink})`
        : `[${repositoryImage}](https://YOUR-DEPLOYED-GITCITY.vercel.app/city/${encodeURIComponent(parkSpec.username)})`;
      files['GITCITY-README.md'] = strToU8(`# Add GitCity to your profile

Copy the SVGs from the ZIP's assets/ folder into the assets/ folder at the root of your profile repository. The filenames are ready to use.

Paste this snippet into the repository's existing README.md (replace the destination domain if you have not entered your Public GitCity URL yet):

<!-- GITCITY:START -->
${readmeSnippet}
<!-- GITCITY:END -->

The default SVG follows the browser's light or dark preference. Use gitcity-contribution-light.svg or gitcity-contribution-dark.svg for a fixed appearance.

${includeWorkflow
  ? `Copy ${workflowPath} to the same path in the profile repository. If that path already has a workflow, review it before replacing it. Commit to the default branch, then use Actions → Update GitCity README SVG → Run workflow. The action source (${actionRef.trim()}) must contain this GitCity release.`
  : 'Download the optional scheduled workflow from GitCity if you want GitHub to regenerate all three files.'}
`);
      triggerDownload(new Blob([new Uint8Array(zipSync(files))], { type: 'application/zip' }),
        `gitcity-${parkSpec.username}-${includeWorkflow ? 'github-setup' : 'svg-bundle'}.zip`);
      setExportMessage('Download started for the System, Light, and Dark SVG bundle.');
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'SVG bundle export failed.');
    } finally {
      setParkBusy(false);
    }
  };

  // City Export handlers
  const handleCitySvgExport = () => {
    setProgress(50);
    const svg = renderCityToSvg(city, {
      width: preset.width,
      height: preset.height,
      themeId,
      showStats,
      cameraAngle: angle,
    });
    triggerDownload(
      new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
      `gitcity-${city.username}-${themeId}.svg`,
    );
    setProgress(100);
    setExportMessage('City SVG exported successfully.');
    window.setTimeout(() => setProgress(null), 1200);
  };

  const handleCityPngExport = async () => {
    setProgress(35);
    setExportMessage(null);
    try {
      const svg = renderCityToSvg(city, {
        width: preset.width,
        height: preset.height,
        themeId,
        showStats,
        cameraAngle: angle,
      });
      const pngBlob = await rasterizeSvgToPngBlob(svg, preset.width, preset.height);
      triggerDownload(pngBlob, `gitcity-${city.username}-${preset.width}x${preset.height}.png`);
      setProgress(100);
      setExportMessage(`City PNG (${preset.width}×${preset.height}) exported.`);
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'PNG export failed.');
    } finally {
      window.setTimeout(() => setProgress(null), 1200);
    }
  };

  const handleViewportSnapshot = async () => {
    const webglDataUrl = sceneRef.current?.capturePngDataUrl();
    if (!webglDataUrl) {
      setExportMessage('3D snapshot requires active WebGL view.');
      return;
    }
    const res = await fetch(webglDataUrl);
    const blob = await res.blob();
    triggerDownload(blob, `gitcity-3d-${city.username}-${themeId}.png`);
    setExportMessage('3D viewport PNG snapshot captured.');
  };

  const handleJsonExport = () => {
    setProgress(50);
    const json = JSON.stringify(city, null, 2);
    triggerDownload(
      new Blob([json], { type: 'application/json' }),
      `gitcity-${city.username}-model.json`,
    );
    setProgress(100);
    setExportMessage('Normalized CityModel JSON exported.');
    window.setTimeout(() => setProgress(null), 1200);
  };

  const handleGlbExport = async () => {
    if (!sceneRef.current) {
      setExportMessage('GLB export requires the active 3D WebGL view.');
      return;
    }
    setProgress(30);
    try {
      const blob = await sceneRef.current.exportGlbBlob();
      setProgress(90);
      triggerDownload(blob, `gitcity-${city.username}-${themeId}.glb`);
      setProgress(100);
      setExportMessage('GLB 3D model exported.');
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'GLB export failed.');
    } finally {
      window.setTimeout(() => setProgress(null), 1200);
    }
  };

  const webmSupported =
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype;

  const handleWebmExport = async () => {
    const canvas = sceneRef.current?.getCanvasElement();
    if (!canvas || !webmSupported) {
      setExportMessage('WebM recording is unsupported in this browser or 2D mode.');
      return;
    }
    setProgress(15);
    setExportMessage('Recording 3-second WebM clip…');
    try {
      const stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      const done = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
      });
      recorder.start();
      await new Promise((r) => setTimeout(r, 3000));
      recorder.stop();
      await done;
      setProgress(95);
      triggerDownload(
        new Blob(chunks, { type: 'video/webm' }),
        `gitcity-${city.username}-${themeId}.webm`,
      );
      setProgress(100);
      setExportMessage('WebM video exported.');
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'WebM recording failed.');
    } finally {
      window.setTimeout(() => setProgress(null), 1200);
    }
  };

  return (
    <div
      {...uiOverlayIsolationProps}
      className="fixed z-30 inset-x-3 bottom-20 md:inset-x-auto md:left-4 md:bottom-24 md:w-[42rem] lg:w-[52rem] max-h-[72vh] overflow-y-auto overscroll-contain rounded-2xl p-4 glass-panel space-y-3.5"
      data-testid="export-panel"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-[var(--accent-primary)]" />
          <h2 className="font-display text-base font-bold">README Embed Studio & Exports</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-xl hover:bg-black/5 cursor-pointer"
          aria-label="Close export panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Studio Mode Switcher */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl tactile-surface text-xs">
        <button
          type="button"
          onClick={() => setStudioTab('park')}
          className={`py-2 rounded-lg font-semibold cursor-pointer ${
            studioTab === 'park'
              ? 'bg-[var(--accent-primary)] text-white'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          Animated Contribution Park
        </button>
        <button
          type="button"
          onClick={() => setStudioTab('city')}
          className={`py-2 rounded-lg font-semibold cursor-pointer ${
            studioTab === 'city'
              ? 'bg-[var(--accent-primary)] text-white'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          Full City & 3D Exports
        </button>
      </div>

      {progress !== null && (
        <div className="space-y-1">
          <div className="w-full h-2 rounded-full bg-black/10 overflow-hidden">
            <div
              className="h-full bg-[var(--accent-primary)] transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="text-[11px] font-mono-stat text-[var(--text-secondary)]">
            Export progress: {progress}%
          </div>
        </div>
      )}

      {exportMessage && (
        <div role="status" className="text-xs font-medium text-[var(--accent-primary)]">{exportMessage}</div>
      )}

      {studioTab === 'park' ? (
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">Live export preview</h3>
            <button
              type="button"
              onClick={() => setPark(ORIGINAL_PARK_SETTINGS)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg tactile-surface cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset to original
            </button>
          </div>
          <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
            <div className="rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-black/5 dark:bg-white/5">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Live Animated Contribution Park Preview"
                  className="block object-contain w-full max-h-[44vh]"
                  data-testid="park-live-preview"
                />
              )}
              {calendarLoading && <p role="status" className="p-2">Loading the selected contribution calendar…</p>}
              {!calendarLoading && !parkSpec.available && (
                <p className="bg-amber-500/10 p-2">
                  Contribution data is unavailable for this profile. Configure GITHUB_TOKEN on the GitCity server and refresh the profile.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
              <label className="space-y-1">
                <span>Layout</span>
                <select
                  aria-label="Park layout"
                  value={park.layout}
                  onChange={(event) => updatePark(event.target.value === 'park'
                    ? { layout: 'park', theme: themeId, labels: true, duration: 6 }
                    : { layout: 'skyline', theme: 'github-dark', labels: false, duration: 9 })}
                  className="w-full p-2 rounded-xl tactile-surface"
                >
                  <option value="skyline">Original 3D skyline</option>
                  <option value="park">Classic Contribution Park</option>
                </select>
              </label>
              <label className="space-y-1">
                <span>Theme</span>
                <select
                  aria-label="Park embed theme"
                  value={park.theme}
                  onChange={(event) => updatePark({ theme: event.target.value, color: '' })}
                  className="w-full p-2 rounded-xl tactile-surface"
                >
                  {park.layout === 'skyline' && (
                    <>
                      <option value="github-dark">Original GitHub Dark</option>
                      <option value="github">GitHub Light</option>
                      <option value="auto">GitHub Automatic</option>
                    </>
                  )}
                  {themes.map((theme) => <option key={theme.id} value={theme.id}>{theme.name}</option>)}
                </select>
              </label>
              <div className="space-y-1">
                <label htmlFor="park-custom-color">Custom accent</label>
                <div className="flex items-center gap-2">
                  <input
                    id="park-custom-color"
                    type="color"
                    value={park.color || (themes.find((theme) => theme.id === park.theme)?.palette.accent ?? '#3fb950')}
                    onChange={(event) => updatePark({ color: event.target.value })}
                    className="h-8 w-12 rounded-lg tactile-surface cursor-pointer"
                  />
                  {park.color && (
                    <button type="button" onClick={() => updatePark({ color: '' })} className="underline cursor-pointer">
                      Clear color
                    </button>
                  )}
                </div>
              </div>
              <label className="space-y-1">
                <span>Animation</span>
                <select
                  aria-label="Park animation style"
                  value={park.animation}
                  onChange={(event) => updatePark({ animation: event.target.value as ParkAnimationStyle })}
                  className="w-full p-2 rounded-xl tactile-surface"
                >
                  <option value="wave">Isometric Wave</option>
                  <option value="rise">Progressive Rise</option>
                  <option value="pulse">Activity Pulse</option>
                  <option value="chronological">Chronological</option>
                </select>
              </label>
              <label className="space-y-1">
                <span>Background</span>
                <select
                  aria-label="Park background"
                  value={park.background}
                  onChange={(event) => updatePark({ background: event.target.value as ParkBackgroundStyle })}
                  className="w-full p-2 rounded-xl tactile-surface"
                >
                  <option value="theme">Theme Background</option>
                  <option value="dark">GitHub Dark</option>
                  <option value="light">GitHub Light</option>
                  <option value="system">System (browser theme)</option>
                  <option value="transparent">Transparent</option>
                </select>
              </label>
              <label className="space-y-1">
                <span>Dimensions</span>
                <select
                  aria-label="Park image dimensions"
                  value={park.dimensions}
                  onChange={(event) => updatePark({ dimensions: event.target.value as ParkSettings['dimensions'] })}
                  className="w-full p-2 rounded-xl tactile-surface"
                >
                  {PARK_DIMENSIONS.map((dimension) => (
                    <option key={dimension.id} value={dimension.id}>
                      {dimension.label} ({dimension[park.layout].join('×')})
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 col-span-full">
                <span>Animation duration ({park.duration}s)</span>
                <input
                  type="range"
                  min={3}
                  max={9}
                  step={0.5}
                  value={park.duration}
                  onChange={(event) => updatePark({ duration: Number(event.target.value) })}
                  className="block w-full accent-[var(--accent-primary)] mt-2"
                />
              </label>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {([
              ['labels', 'Month Labels'],
              ['stats', 'Stats Card'],
              ['branding', 'Branding'],
            ] as const).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between gap-1 p-2 rounded-xl tactile-surface cursor-pointer">
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={park[key]}
                  onChange={(event) => updatePark({ [key]: event.target.checked })}
                  className="accent-[var(--accent-primary)] w-3.5 h-3.5 shrink-0"
                />
              </label>
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {([
              ['animated.svg', 'Animated SVG'],
              ['gif', 'Download GIF'],
              ['static.svg', 'Static SVG'],
              ['png', 'Download PNG'],
            ] as const).map(([format, label]) => (
              <button
                key={format}
                type="button"
                disabled={parkBusy || calendarLoading}
                onClick={() => void downloadPark(format)}
                className={`p-2 rounded-xl font-semibold cursor-pointer disabled:opacity-50 ${format === 'animated.svg'
                  ? 'text-white bg-[var(--accent-primary)]'
                  : 'tactile-surface'}`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={parkBusy || calendarLoading || !parkSpec.available}
            onClick={() => void downloadSvgBundle()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl tactile-surface font-semibold cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> Download SVG bundle (System, Light, Dark)
          </button>
          {(park.background === 'system' || park.theme === 'auto') &&
            <p>SVG follows the browser theme. GIF and PNG capture the current appearance when downloaded.</p>}
          <section className="p-3 rounded-xl tactile-surface space-y-2.5">
            <h3 className="font-semibold">Add the image to GitHub</h3>
            <label className="block space-y-1">
              <span>Image source</span>
              <select
                aria-label="Image source"
                value={embedFormat}
                onChange={(event) => {
                  setEmbedFormat(event.target.value as typeof embedFormat);
                  setPublishPreview(null);
                  setPublishResult(null);
                  setPublishError(null);
                }}
                className="w-full p-2 rounded-lg tactile-surface"
              >
                <option value="repo-svg">Animated SVG (Repository bundle)</option>
                <option value="repo-gif">Animated GIF (Repository asset)</option>
                <option value="live-svg">Live SVG from deployed GitCity</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span>Public GitCity URL {embedFormat === 'live-svg' ? '(required)' : '(required for clickable profile link)'}</span>
              <input
                type="url"
                value={customPublicDomain}
                onChange={(event) => {
                  setCustomPublicDomain(event.target.value);
                  setPublishPreview(null);
                  setPublishError(null);
                }}
                placeholder={configuredPublicUrl ?? 'https://your-gitcity.vercel.app'}
                className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-mono-stat bg-black/5 dark:bg-black/25"
              />
            </label>
            {!configuredPublicUrl && (
              <p
                role="status"
                data-testid="public-url-required-notice"
                className="text-[11px] p-2 rounded-lg bg-amber-500/10 text-amber-800 dark:text-amber-300"
              >
                {isLocalHost && !customPublicDomain.trim()
                  ? 'Running on localhost — enter your deployed public HTTPS GitCity URL (for example https://your-gitcity.vercel.app) so visitors clicking your animation open your interactive GitCity.'
                  : 'Enter a publicly reachable HTTPS GitCity URL (localhost, IP hosts, and plain HTTP are rejected).'}
              </p>
            )}
            <div
              className="grid gap-1.5 p-2 rounded-lg bg-black/5 dark:bg-black/20 text-[11px]"
              data-testid="embed-destination-preview"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-semibold text-[var(--text-secondary)]">Image asset (imageSrc):</span>
                <code className="font-mono-stat break-all">
                  {embedImageSrc || 'Enter a public HTTPS URL to build the Live SVG endpoint'}
                </code>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-semibold text-[var(--text-secondary)]">Interactive city (cityUrl):</span>
                <code className="font-mono-stat break-all">
                  {parkLink || 'Enter your deployed Production URL above'}
                </code>
              </div>
            </div>
            {embedFormat === 'live-svg' ? (
              <div className="space-y-2">
                <h4 className="font-semibold">Live SVG from deployed GitCity</h4>
                <ol className="list-decimal pl-4 space-y-1">
                  <li>Deploy GitCity over HTTPS (for example on Vercel) and set <code>GITHUB_TOKEN</code> so it can read GitHub contribution calendars.</li>
                  <li>Paste your deployed Production URL above. Publishing writes only the marked README block — no asset files are uploaded.</li>
                  <li>Notice: GitHub proxies images through Camo (`camo.githubusercontent.com`) and may cache responses briefly after server cache expiry.</li>
                </ol>
                <a href="https://vercel.com/docs/git" target="_blank" rel="noreferrer" className="underline">Vercel Git deployment guide</a>
              </div>
            ) : (
              <ol className="list-decimal pl-4 space-y-1">
                <li>{embedFormat === 'repo-svg'
                  ? 'Saves three adaptive variants (assets/gitcity-contribution.svg, -light.svg, -dark.svg) plus the marked README link.'
                  : `Saves ${gifAsset} plus the marked README link.`}</li>
                <li>Clicking the animation on your GitHub profile opens <code>{parkLink ?? `${publicBaseUrl}/city/${parkSpec.username}`}</code>.</li>
                <li>Use the 6-hourly GitHub Actions workflow below to keep your repository-hosted animation synchronized with new contributions.</li>
              </ol>
            )}
            {parkMarkdown && (
              <>
                <pre className={SNIPPET_CLASSES} data-testid="park-markdown-snippet"><code>{parkMarkdown}</code></pre>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={!configuredPublicUrl}
                    onClick={() => copyText('md', parkMarkdown)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--accent-primary)] text-white cursor-pointer disabled:opacity-50"
                  >
                    {copiedKey === 'md' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedKey === 'md' ? 'Copied' : 'Copy Markdown'}
                  </button>
                  <button
                    type="button"
                    disabled={!configuredPublicUrl}
                    onClick={() => copyText('html', parkHtml)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg tactile-surface cursor-pointer disabled:opacity-50"
                  >
                    {copiedKey === 'html' ? <Check className="w-3 h-3" /> : <Code2 className="w-3 h-3" />}
                    {copiedKey === 'html' ? 'Copied' : 'Copy HTML'}
                  </button>
                  {embedFormat === 'live-svg' && embedImageUrl && (
                    <a href={embedImageUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg tactile-surface">
                      <ExternalLink className="w-3 h-3" /> Open Image URL
                    </a>
                  )}
                </div>
              </>
            )}

            {/* Add to GitHub Profile (GitHub App OAuth + Atomic Commit / PR Flow) */}
            <div
              className="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-2.5"
              data-testid="add-to-github-profile"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <GitBranch className="w-4 h-4 text-[var(--accent-primary)]" />
                  <h4 className="font-semibold">Add to GitHub Profile</h4>
                </div>
                {profileRepoQuery.data?.connected && profileRepoQuery.data.user && (
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="text-[var(--text-secondary)]">
                      Signed in as <strong>@{profileRepoQuery.data.user.login}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => disconnectMutation.mutate()}
                      disabled={disconnectMutation.isPending}
                      className="underline cursor-pointer"
                    >
                      Disconnect
                    </button>
                  </div>
                )}
              </div>

              {profileRepoQuery.isLoading ? (
                <p role="status" className="text-[var(--text-secondary)]">Checking GitHub App connection…</p>
              ) : !profileRepoQuery.data?.configured ? (
                <div className="p-2.5 rounded-lg bg-black/5 dark:bg-black/25 space-y-2" data-testid="github-app-unconfigured">
                  <p>
                    One-click GitHub publishing uses a repository-scoped GitHub App (<code>GITHUB_APP_CLIENT_ID</code> / <code>GITHUB_APP_CLIENT_SECRET</code> on the server). Download your asset bundle below and paste the Markdown above into your profile repository’s <code>README.md</code>.
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {embedFormat === 'repo-gif' ? (
                      <button
                        type="button"
                        disabled={parkBusy || calendarLoading}
                        onClick={() => void downloadPark('gif')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--accent-primary)] text-white font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" /> Download GIF
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={parkBusy || calendarLoading || !parkSpec.available}
                        onClick={() => void downloadSvgBundle(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--accent-primary)] text-white font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" /> Download SVG + Workflow ZIP
                      </button>
                    )}
                    <a
                      href={`https://github.com/${encodeURIComponent(parkSpec.username)}/${encodeURIComponent(parkSpec.username)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg tactile-surface"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Open Profile Repository on GitHub
                    </a>
                  </div>
                </div>
              ) : !profileRepoQuery.data.connected ? (
                <div className="p-2.5 rounded-lg bg-black/5 dark:bg-black/25 space-y-2" data-testid="github-connect-card">
                  <p>
                    Connect with the GitHub App to locate your public <code>&lt;username&gt;/&lt;username&gt;</code> profile repository and update <code>README.md</code> safely inside <code>&lt;!-- GITCITY:START --&gt;</code> markers.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/api/auth/github/login?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-primary)] text-white font-semibold"
                    >
                      <GitBranch className="w-3.5 h-3.5" /> Connect GitHub to Publish
                    </a>
                    {profileRepoQuery.data.installAppUrl && (
                      <a
                        href={profileRepoQuery.data.installAppUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg tactile-surface"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Manage App Access
                      </a>
                    )}
                  </div>
                </div>
              ) : profileRepoQuery.data.repository && !profileRepoQuery.data.repository.exists ? (
                <div className="p-2.5 rounded-lg bg-amber-500/10 space-y-2" data-testid="profile-repo-missing-card">
                  <div className="flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-semibold">
                        Profile repository <code>{profileRepoQuery.data.repository.fullName}</code> was not found
                      </p>
                      <p>
                        Create a public repository named <code>{profileRepoQuery.data.repository.repo}</code> initialized with a README on GitHub, or download the files and copy the Markdown above manually.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <a
                      href={profileRepoQuery.data.repository.createRepoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--accent-primary)] text-white font-semibold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Create {profileRepoQuery.data.repository.fullName} on GitHub
                    </a>
                    <button
                      type="button"
                      onClick={() => void profileRepoQuery.refetch()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg tactile-surface cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Recheck Repository
                    </button>
                    {embedFormat === 'repo-gif' ? (
                      <button
                        type="button"
                        disabled={parkBusy || calendarLoading}
                        onClick={() => void downloadPark('gif')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg tactile-surface cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" /> Download GIF
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={parkBusy || calendarLoading || !parkSpec.available}
                        onClick={() => void downloadSvgBundle(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg tactile-surface cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" /> Download Bundle
                      </button>
                    )}
                  </div>
                </div>
              ) : profileRepoQuery.data.repository ? (
                <div className="p-2.5 rounded-lg bg-black/5 dark:bg-black/25 space-y-2.5" data-testid="github-publish-ready">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold">{profileRepoQuery.data.repository.fullName}</span>
                      <span className="ml-2 text-[var(--text-secondary)]">
                        branch <code>{profileRepoQuery.data.repository.defaultBranch}</code>
                      </span>
                      {profileRepoQuery.data.repository.isPrivate && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300">
                          Private repo — profile READMEs must be public to appear on your profile
                        </span>
                      )}
                    </div>
                    {embedFormat !== 'live-svg' && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full tactile-surface">
                        {profileRepoQuery.data.repository.workflowExists
                          ? 'Scheduled refresh workflow: Active'
                          : 'Scheduled refresh workflow: Not installed'}
                      </span>
                    )}
                  </div>

                  {!profileRepoQuery.data.repository.canPush && (
                    <div className="p-2 rounded-lg bg-amber-500/10 space-y-1.5" data-testid="insufficient-permissions-card">
                      <p className="font-semibold">
                        Repository write access is required on {profileRepoQuery.data.repository.fullName}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {profileRepoQuery.data.repository.installAppUrl && (
                          <a
                            href={profileRepoQuery.data.repository.installAppUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--accent-primary)] text-white font-semibold"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Grant Access on GitHub
                          </a>
                        )}
                        <a
                          href={profileRepoQuery.data.repository.htmlUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg tactile-surface"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Open Repository
                        </a>
                      </div>
                    </div>
                  )}

                  {embedFormat !== 'live-svg' && (
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg tactile-surface cursor-pointer">
                      <span>Install/update 6-hourly refresh workflow (<code>.github/workflows/gitcity.yml</code>)</span>
                      <input
                        type="checkbox"
                        checked={enableAutoRefresh}
                        onChange={(e) => {
                          setEnableAutoRefresh(e.target.checked);
                          setPublishPreview(null);
                        }}
                        className="accent-[var(--accent-primary)] w-3.5 h-3.5 shrink-0"
                      />
                    </label>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!configuredPublicUrl || previewMutation.isPending || commitMutation.isPending}
                      onClick={() => previewMutation.mutate()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg tactile-surface font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {previewMutation.isPending ? 'Loading preview…' : 'Preview Repository Changes'}
                    </button>
                    <button
                      type="button"
                      disabled={
                        !configuredPublicUrl ||
                        !profileRepoQuery.data.repository.canPush ||
                        commitMutation.isPending ||
                        previewMutation.isPending
                      }
                      onClick={() => commitMutation.mutate('direct')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-primary)] text-white font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {commitMutation.isPending ? 'Publishing…' : 'Add to GitHub Profile'}
                    </button>
                  </div>

                  {publishPreview && (
                    <div
                      className="p-2.5 rounded-lg border border-[var(--border-subtle)] space-y-2"
                      data-testid="github-publish-preview"
                    >
                      <div className="font-semibold">
                        Planned single commit on {publishPreview.repository.fullName} ({publishPreview.repository.defaultBranch})
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                        {publishPreview.filesToWrite.map((file) => (
                          <li key={file}><code>{file}</code></li>
                        ))}
                      </ul>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        README action: {publishPreview.readmeAction === 'updated'
                          ? 'Update existing <!-- GITCITY:START --> block (surrounding text preserved)'
                          : 'Insert marked <!-- GITCITY:START --> block'}
                      </div>
                      <pre className={`${SNIPPET_CLASSES} max-h-40`}><code>{publishPreview.updatedReadme}</code></pre>
                    </div>
                  )}

                  {publishError && (
                    <div
                      role="alert"
                      data-testid="github-publish-error"
                      className="p-2.5 rounded-lg bg-amber-500/10 space-y-2"
                    >
                      <p className="font-semibold text-amber-800 dark:text-amber-300">{publishError.message}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {publishError.code === 'BRANCH_PROTECTED' && (
                          <button
                            type="button"
                            disabled={commitMutation.isPending}
                            onClick={() => commitMutation.mutate('pull_request')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-primary)] text-white font-semibold cursor-pointer disabled:opacity-50"
                          >
                            <GitPullRequest className="w-3.5 h-3.5" /> Create Pull Request Instead
                          </button>
                        )}
                        {typeof publishError.details?.installUrl === 'string' && (
                          <a
                            href={publishError.details.installUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg tactile-surface"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Update GitHub App Permissions
                          </a>
                        )}
                        {embedFormat === 'repo-gif' ? (
                          <button
                            type="button"
                            disabled={parkBusy}
                            onClick={() => void downloadPark('gif')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg tactile-surface cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" /> Download GIF
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={parkBusy}
                            onClick={() => void downloadSvgBundle(enableAutoRefresh)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg tactile-surface cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" /> Download Bundle
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {publishResult && (
                    <div
                      role="status"
                      data-testid="github-publish-success"
                      className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-2"
                    >
                      <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          {publishResult.mode === 'pull_request'
                            ? `Opened Pull Request #${publishResult.prNumber ?? ''} in ${publishResult.repository}`
                            : `Published to ${publishResult.repository} (${publishResult.branch})`}
                        </span>
                      </div>
                      <div className="text-[11px]">
                        Updated {publishResult.updatedPaths.join(', ')}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <a
                          href={publishResult.profileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--accent-primary)] text-white font-semibold"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> View GitHub Profile
                        </a>
                        <a
                          href={publishResult.cityUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg tactile-surface font-semibold"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Open Interactive GitCity
                        </a>
                        <a
                          href={publishResult.prUrl || publishResult.commitUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg tactile-surface"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> {publishResult.prUrl ? 'View Pull Request' : 'View Commit'}
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </section>

          <section className="p-3 rounded-xl tactile-surface space-y-2">
            {(embedFormat === 'repo-svg' || embedFormat === 'repo-gif') && (
              <>
                <h3 className="font-semibold">Optional 6-hourly GitHub README auto-refresh</h3>
                <label className="block space-y-1">
                  <span>GitCity action source (owner/repository@ref)</span>
                  <input
                    value={actionRef}
                    onChange={(event) => setActionRef(event.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg font-mono-stat bg-black/5 dark:bg-black/25"
                  />
                </label>
                <ol className="list-decimal pl-4 space-y-1">
                  <li>Enter the source repository and branch or tag where you published this GitCity version. GitHub Actions must be able to read that repository.</li>
                  <li>Add this workflow at <code>{workflowPath}</code> on your profile repository’s default branch (automatically included when publishing via “Add to GitHub Profile” above).</li>
                  <li>
                    {embedFormat === 'repo-gif'
                      ? `Runs every 6 hours and regenerates ${gifAsset}, committing only when your contribution calendar changes.`
                      : 'Runs every 6 hours and regenerates all three adaptive SVGs in assets/, committing only when data changes.'}
                  </li>
                </ol>
                <p>If GitHub denies calendar access, add an Actions secret named <code>GITCITY_TOKEN</code> with read access to the selected calendar. Existing assets remain intact if a scheduled run fails.</p>
                {workflowYaml ? (
                  <>
                    <pre className={`${SNIPPET_CLASSES} max-h-64`} tabIndex={0} aria-label="GitHub Actions workflow"><code>{workflowYaml}</code></pre>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => copyText('workflow', workflowYaml)} className="px-2.5 py-1.5 rounded-lg tactile-surface cursor-pointer">
                        {copiedKey === 'workflow' ? 'Copied YAML' : 'Copy Workflow YAML'}
                      </button>
                      <button type="button" onClick={() => triggerDownload(new Blob([`${workflowYaml}\n`], { type: 'text/yaml' }), 'gitcity.yml')} className="px-2.5 py-1.5 rounded-lg tactile-surface cursor-pointer">
                        Download Workflow YAML
                      </button>
                      {embedFormat === 'repo-svg' && (
                        <button
                          type="button"
                          disabled={parkBusy || calendarLoading || !parkSpec.available}
                          onClick={() => void downloadSvgBundle(true)}
                          className="px-2.5 py-1.5 rounded-lg tactile-surface cursor-pointer disabled:opacity-50"
                        >
                          Download GitHub setup ZIP
                        </button>
                      )}
                    </div>
                  </>
                ) : <p role="status">Use the format owner/repository@ref to generate workflow YAML.</p>}
              </>
            )}
            <h3 className="font-semibold pt-2">Local export commands</h3>
            <p>Run from the GitCity project folder with Node.js 22. For real profiles, set <code>GITHUB_TOKEN</code> in your terminal environment first.</p>
            <pre className={SNIPPET_CLASSES} tabIndex={0} aria-label="Local export commands"><code>{cliCommands}</code></pre>
            <button type="button" onClick={() => copyText('commands', cliCommands)} className="px-2.5 py-1.5 rounded-lg tactile-surface cursor-pointer">
              {copiedKey === 'commands' ? 'Copied Commands' : 'Copy Commands'}
            </button>
          </section>
        </div>
      ) : (
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="font-medium text-[var(--text-secondary)]">Preset</span>
              <select
                value={presetId}
                onChange={(e) => setPresetId(e.target.value)}
                className="w-full p-2 rounded-xl tactile-surface"
              >
                {CITY_EXPORT_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.width}×{p.height})
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[var(--text-secondary)]">Camera Angle</span>
              <select
                value={angle}
                onChange={(e) => setAngle(e.target.value as 'isometric' | 'front' | 'topdown')}
                className="w-full p-2 rounded-xl tactile-surface"
              >
                <option value="isometric">Isometric</option>
                <option value="front">Skyline Front</option>
                <option value="topdown">Top-Down Map</option>
              </select>
            </label>
          </div>

          <label className="flex items-center justify-between p-2.5 rounded-xl tactile-surface cursor-pointer">
            <span>Include City Stats Overlay</span>
            <input
              type="checkbox"
              checked={showStats}
              onChange={(e) => setShowStats(e.target.checked)}
              className="accent-[var(--accent-primary)] w-4 h-4"
            />
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleCitySvgExport}
              className="p-2.5 rounded-xl font-semibold text-white bg-[var(--accent-primary)] cursor-pointer touch-target"
            >
              Export SVG
            </button>
            <button
              type="button"
              onClick={handleCityPngExport}
              className="p-2.5 rounded-xl font-semibold text-white bg-[var(--accent-secondary)] cursor-pointer touch-target"
            >
              Export PNG
            </button>
            <button
              type="button"
              onClick={handleViewportSnapshot}
              className="p-2.5 rounded-xl font-semibold tactile-surface cursor-pointer touch-target"
            >
              3D Snapshot
            </button>
            <button
              type="button"
              onClick={handleJsonExport}
              className="p-2.5 rounded-xl font-semibold tactile-surface cursor-pointer touch-target"
            >
              Export JSON
            </button>
            <button
              type="button"
              onClick={handleGlbExport}
              className="p-2.5 rounded-xl font-semibold tactile-surface cursor-pointer touch-target"
            >
              Export 3D GLB
            </button>
            {webmSupported && (
              <button
                type="button"
                onClick={handleWebmExport}
                className="p-2.5 rounded-xl font-semibold tactile-surface cursor-pointer touch-target"
              >
                Record WebM
              </button>
            )}
          </div>
        </div>
      )}

      {/* Always-accessible City README Markdown reference */}
      <div className="p-3 rounded-xl tactile-surface space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">Full City README Markdown</span>
          <button
            type="button"
            onClick={() => copyText('city-md', cityReadmeMarkdown)}
            disabled={!configuredPublicUrl}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[var(--accent-primary)] text-white cursor-pointer disabled:opacity-50"
          >
            {copiedKey === 'city-md' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            {copiedKey === 'city-md' ? 'Copied' : 'Copy Markdown'}
          </button>
        </div>
        {!configuredPublicUrl && (
          <p className="text-xs">Enter a public HTTPS GitCity URL in Animated Contribution Park to copy a working city embed.</p>
        )}
        <pre className={SNIPPET_CLASSES} data-testid="readme-markdown-snippet">
          {cityReadmeMarkdown}
        </pre>
      </div>
    </div>
  );
}
