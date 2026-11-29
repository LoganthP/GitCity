import { Compass, X } from 'lucide-react';
import type { CityDistrict, CityModel } from '@gitcity/shared-types';
import { getThemeById } from '@gitcity/theme-sdk';
import { uiOverlayIsolationProps } from '../utils/uiEvents.js';

interface MiniMapOverlayProps {
  city: CityModel;
  themeId: string;
  selectedBuildingId: string | null;
  onFocusDistrict: (d: CityDistrict) => void;
  onFocusPark: () => void;
  onFitCity: () => void;
  onClose: () => void;
}

export function MiniMapOverlay({
  city,
  themeId,
  selectedBuildingId,
  onFocusDistrict,
  onFocusPark,
  onFitCity,
  onClose,
}: MiniMapOverlayProps) {
  const theme = getThemeById(themeId);
  const pad = 8;
  const minX = city.bounds.minX - pad;
  const minZ = city.bounds.minZ - pad;
  const w = Math.max(80, city.bounds.width + pad * 2);
  const d = Math.max(80, city.bounds.depth + pad * 2);

  return (
    <div
      {...uiOverlayIsolationProps}
      className="fixed z-20 right-[5.75rem] bottom-24 hidden lg:block w-48 rounded-2xl p-2.5 glass-panel space-y-1.5"
      data-testid="city-minimap"
      aria-label="Interactive city mini-map"
    >
      <div className="flex items-center justify-between text-[11px] font-semibold">
        <button
          type="button"
          onClick={onFitCity}
          className="flex items-center gap-1 hover:text-[var(--accent-primary)] cursor-pointer"
          title="Fit full city"
        >
          <Compass className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
          <span>City Map</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
          aria-label="Hide mini-map"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      <svg
        viewBox={`${minX} ${minZ} ${w} ${d}`}
        className="w-full h-32 rounded-xl border border-[var(--border-subtle)]"
        style={{ backgroundColor: theme.palette.ground }}
      >
        {city.roads.map((r) => (
          <line
            key={r.id}
            x1={r.x1}
            y1={r.z1}
            x2={r.x2}
            y2={r.z2}
            stroke={theme.palette.road}
            strokeWidth={1.6}
            strokeOpacity={0.65}
          />
        ))}

        {city.districts.map((dist) => (
          <rect
            key={dist.id}
            x={dist.bounds.minX}
            y={dist.bounds.minZ}
            width={Math.max(4, dist.bounds.maxX - dist.bounds.minX)}
            height={Math.max(4, dist.bounds.maxZ - dist.bounds.minZ)}
            rx={3}
            fill={dist.accentColor}
            fillOpacity={0.18}
            stroke={dist.accentColor}
            strokeWidth={0.9}
            className="cursor-pointer hover:fill-opacity-35"
            onClick={() => onFocusDistrict(dist)}
          >
            <title>Focus {dist.name}</title>
          </rect>
        ))}

        {city.buildings.map((b) => (
          <rect
            key={b.id}
            x={b.position.x - b.footprint.width / 2}
            y={b.position.z - b.footprint.depth / 2}
            width={b.footprint.width}
            height={b.footprint.depth}
            fill={b.id === selectedBuildingId ? '#E7B86A' : b.color}
            pointerEvents="none"
          />
        ))}

        <rect
          x={city.calendarPark.origin.x - 1}
          y={city.calendarPark.origin.z - 1}
          width={Math.max(24, city.calendarPark.width) + 2}
          height={Math.max(7, city.calendarPark.depth) + 2}
          rx={2}
          fill={theme.palette.accent}
          fillOpacity={0.35}
          stroke={theme.palette.accent}
          strokeWidth={1}
          className="cursor-pointer"
          onClick={onFocusPark}
        >
          <title>Focus Contribution Calendar Park</title>
        </rect>
      </svg>
    </div>
  );
}
