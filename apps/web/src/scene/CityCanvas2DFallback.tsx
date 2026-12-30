import { useEffect, useMemo, useState } from 'react';
import type { CityBuilding, CityModel } from '@gitcity/shared-types';
import { getThemeById } from '@gitcity/theme-sdk';
import { useCityStore } from '../stores/cityStore.js';

interface CityCanvas2DFallbackProps {
  city: CityModel;
  themeId: string;
  selectedBuildingId?: string | null;
  onSelectBuilding?: (building: CityBuilding) => void;
  compact?: boolean;
  reasonLabel?: string;
  /** Build the city up block by block when it first appears. */
  rising?: boolean;
}

/**
 * Interactive 2D isometric fallback renderer consuming the shared CityModel.
 * Used automatically when WebGL is unsupported or context is lost, and selectable manually.
 */
export function CityCanvas2DFallback({
  city,
  themeId,
  selectedBuildingId,
  onSelectBuilding,
  compact = false,
  reasonLabel,
  rising = false,
}: CityCanvas2DFallbackProps) {
  const theme = getThemeById(themeId);
  const [zoom, setZoom] = useState(1);

  // The same zoom, fit and reset controls work in 2D and 3D.
  const command = useCityStore((s) => (compact ? null : s.cameraCommand));
  useEffect(() => {
    if (command?.type === 'zoom_in') setZoom((z) => Math.min(2.2, z + 0.2));
    else if (command?.type === 'zoom_out') setZoom((z) => Math.max(0.6, z - 0.2));
    else if (command?.type === 'fit_city' || command?.type === 'reset') setZoom(1);
  }, [command]);

  const width = compact ? 640 : 1100;
  const height = compact ? 380 : 680;
  const span = Math.max(city.bounds.width, city.bounds.depth, 60);
  const scale = ((Math.min(width, height) * 0.62) / span) * zoom;
  const originX = width * 0.5;
  const originY = height * 0.56;

  const project = (x: number, y: number, z: number) => ({
    px: originX + (x - z) * 0.866 * scale,
    py: originY + (x + z) * 0.5 * scale - y * scale * 1.15,
  });

  const sortedBuildings = useMemo(
    () =>
      [...city.buildings].sort(
        (a, b) => a.position.x + a.position.z - (b.position.x + b.position.z),
      ),
    [city.buildings],
  );

  const groundPoly = useMemo(() => {
    const gxMin = city.bounds.minX * 0.75;
    const gxMax = city.bounds.maxX * 0.75;
    const gzMin = city.bounds.minZ * 0.75;
    const gzMax = city.bounds.maxZ * 0.75;
    const pts = [
      project(gxMin, 0, gzMin),
      project(gxMax, 0, gzMin),
      project(gxMax, 0, gzMax),
      project(gxMin, 0, gzMax),
    ];
    return pts.map((p) => `${p.px.toFixed(1)},${p.py.toFixed(1)}`).join(' ');
  }, [city.bounds, scale]);

  return (
    <div
      className={`${rising ? 'city-rising' : ''} relative w-full h-full overflow-hidden select-none flex items-center justify-center`}
      style={{
        background: `linear-gradient(180deg, ${theme.palette.sky} 0%, ${theme.palette.skyHorizon} 100%)`,
      }}
      data-testid="city-2d-fallback"
    >
      {reasonLabel && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded-full text-xs font-medium glass-panel">
          {reasonLabel}
        </div>
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-full max-h-full"
        role={onSelectBuilding ? 'group' : 'img'}
        aria-label={`2D city view for ${city.username}`}
      >
        <polygon
          points={groundPoly}
          fill={theme.palette.ground}
          stroke={theme.palette.accent}
          strokeOpacity={0.3}
          strokeWidth={1.5}
        />

        {city.roads.map((road) => {
          const r1 = project(road.x1, 0, road.z1);
          const r2 = project(road.x2, 0, road.z2);
          return (
            <line
              key={road.id}
              x1={r1.px}
              y1={r1.py}
              x2={r2.px}
              y2={r2.py}
              stroke={theme.palette.road}
              strokeWidth={Math.max(1.5, road.width * scale * 0.65)}
              strokeOpacity={0.7}
              strokeLinecap="round"
            />
          );
        })}

        {sortedBuildings.map((b, order) => {
          const hw = b.footprint.width / 2;
          const hd = b.footprint.depth / 2;
          const h = b.height * 0.85;
          const p = (dx: number, dy: number, dz: number) =>
            project(b.position.x + dx, dy, b.position.z + dz);

          const b10 = p(hw, 0, -hd);
          const b11 = p(hw, 0, hd);
          const b01 = p(-hw, 0, hd);
          const t00 = p(-hw, h, -hd);
          const t10 = p(hw, h, -hd);
          const t11 = p(hw, h, hd);
          const t01 = p(-hw, h, hd);

          const isSelected = selectedBuildingId === b.id;
          const fill = b.isArchived ? '#8E9997' : b.color || theme.palette.building;

          return (
            <g
              key={b.id}
              className={`city-block ${onSelectBuilding ? 'cursor-pointer transition-opacity hover:opacity-90' : ''}`}
              style={rising ? ({ '--i': (order / sortedBuildings.length) * Math.min(60, sortedBuildings.length) } as React.CSSProperties) : undefined}
              onClick={onSelectBuilding ? () => onSelectBuilding(b) : undefined}
              role={onSelectBuilding ? 'button' : undefined}
              tabIndex={onSelectBuilding ? 0 : undefined}
              aria-label={
                onSelectBuilding ? `Repository ${b.name}, ${b.metrics.stars} stars` : undefined
              }
              onKeyDown={
                onSelectBuilding
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectBuilding(b);
                      }
                    }
                  : undefined
              }
            >
              <polygon
                points={`${b01.px},${b01.py} ${b11.px},${b11.py} ${t11.px},${t11.py} ${t01.px},${t01.py}`}
                fill={fill}
                fillOpacity={0.92}
                stroke={isSelected ? '#E7B86A' : theme.palette.textOnCanvas}
                strokeWidth={isSelected ? 2.2 : 0.6}
                strokeOpacity={isSelected ? 1 : 0.35}
              />
              <polygon
                points={`${b11.px},${b11.py} ${b10.px},${b10.py} ${t10.px},${t10.py} ${t11.px},${t11.py}`}
                fill={fill}
                fillOpacity={0.75}
                stroke={isSelected ? '#E7B86A' : theme.palette.textOnCanvas}
                strokeWidth={isSelected ? 2.2 : 0.6}
                strokeOpacity={isSelected ? 1 : 0.35}
              />
              <polygon
                points={`${t00.px},${t00.py} ${t10.px},${t10.py} ${t11.px},${t11.py} ${t01.px},${t01.py}`}
                fill={fill}
                stroke={isSelected ? '#E7B86A' : theme.palette.textOnCanvas}
                strokeWidth={isSelected ? 2.2 : 0.6}
                strokeOpacity={isSelected ? 1 : 0.35}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
