import { memo, useState } from 'react';
import { Scan, X } from 'lucide-react';
import type { CityDistrict, CityModel } from '@gitcity/shared-types';
import { getThemeById } from '@gitcity/theme-sdk';
import { uiOverlayIsolationProps } from '../utils/uiEvents.js';

interface MiniMapOverlayProps {
  city: CityModel;
  themeId: string;
  selectedBuildingId: string | null;
  selectedDistrictId: string | null;
  onFocusDistrict: (d: CityDistrict) => void;
  onFocusPark: () => void;
  onFitCity: () => void;
  onClose: () => void;
}

export const MiniMapOverlay = memo(function MiniMapOverlay({
  city,
  themeId,
  selectedBuildingId,
  selectedDistrictId,
  onFocusDistrict,
  onFocusPark,
  onFitCity,
  onClose,
}: MiniMapOverlayProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const theme = getThemeById(themeId);
  const park = city.calendarPark;
  const parkBox = {
    x: park.origin.x - 1,
    z: park.origin.z - 1,
    w: Math.max(24, park.width) + 2,
    d: Math.max(7, park.depth) + 2,
  };

  // Frame what is actually drawn; the model's own bounds leave wide empty margins.
  const pad = 5;
  const minX = Math.min(parkBox.x, ...city.districts.map((d) => d.bounds.minX)) - pad;
  const maxX = Math.max(parkBox.x + parkBox.w, ...city.districts.map((d) => d.bounds.maxX)) + pad;
  const minZ = Math.min(parkBox.z, ...city.districts.map((d) => d.bounds.minZ)) - pad;
  const maxZ = Math.max(parkBox.z + parkBox.d, ...city.districts.map((d) => d.bounds.maxZ)) + pad;

  const selected = city.buildings.find((b) => b.id === selectedBuildingId);
  const selectedDistrict = city.districts.find((d) => d.id === (selected?.districtId ?? selectedDistrictId));
  const caption = hovered ?? selected?.name ?? selectedDistrict?.name ?? 'Click a district to fly there';

  return (
    <div
      {...uiOverlayIsolationProps}
      className="minimap-slot w-56 rounded-2xl p-2 glass-panel"
      data-testid="city-minimap"
      role="group"
      aria-label="Interactive city mini-map"
    >
      <div className="flex items-center justify-between pl-1.5 text-[13px] font-bold">
        City map
        <span className="flex">
          <button type="button" onClick={onFitCity} className="icon-btn !w-8 !h-8" aria-label="Show whole city" title="Show whole city">
            <Scan className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={onClose} className="icon-btn !w-8 !h-8" aria-label="Hide mini-map">
            <X className="w-3.5 h-3.5" />
          </button>
        </span>
      </div>

      <svg
        viewBox={`${minX} ${minZ} ${maxX - minX} ${maxZ - minZ}`}
        className="w-full h-auto max-h-64 rounded-xl"
        style={{ backgroundColor: theme.palette.ground }}
        onMouseLeave={() => setHovered(null)}
      >
        {city.roads.map((r) => (
          <line key={r.id} x1={r.x1} y1={r.z1} x2={r.x2} y2={r.z2} stroke={theme.palette.road} strokeWidth={1.4} strokeOpacity={0.55} />
        ))}
        {city.districts.map((d) => {
          const active = d.id === selectedDistrict?.id;
          return (
            <rect
              key={d.id}
              role="button"
              tabIndex={0}
              aria-label={`Fly to ${d.name}`}
              x={d.bounds.minX}
              y={d.bounds.minZ}
              width={Math.max(4, d.bounds.maxX - d.bounds.minX)}
              height={Math.max(4, d.bounds.maxZ - d.bounds.minZ)}
              rx={1.5}
              fill={d.accentColor}
              fillOpacity={active ? 0.5 : hovered === d.name ? 0.4 : 0.22}
              stroke={d.accentColor}
              strokeWidth={active ? 2 : 0.9}
              className="cursor-pointer"
              onMouseEnter={() => setHovered(d.name)}
              onFocus={() => setHovered(d.name)}
              onBlur={() => setHovered(null)}
              onClick={() => onFocusDistrict(d)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onFocusDistrict(d);
                }
              }}
            />
          );
        })}
        {city.buildings.map((b) => (
          <rect
            key={b.id}
            x={b.position.x - b.footprint.width / 2}
            y={b.position.z - b.footprint.depth / 2}
            width={b.footprint.width}
            height={b.footprint.depth}
            fill={b.color}
            pointerEvents="none"
          />
        ))}
        <rect
          role="button"
          tabIndex={0}
          aria-label="Fly to the contribution calendar park"
          x={parkBox.x}
          y={parkBox.z}
          width={parkBox.w}
          height={parkBox.d}
          rx={1.5}
          fill={theme.palette.accent}
          fillOpacity={0.4}
          stroke={theme.palette.accent}
          className="cursor-pointer"
          onMouseEnter={() => setHovered('Contribution calendar park')}
          onFocus={() => setHovered('Contribution calendar park')}
          onBlur={() => setHovered(null)}
          onClick={onFocusPark}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onFocusPark();
            }
          }}
        />
        {selected && (
          <g pointerEvents="none" transform={`translate(${selected.position.x} ${selected.position.z})`}>
            <circle r={4.2} fill="none" stroke="#fff" strokeWidth={2.4} />
            <circle r={4.2} fill="none" stroke="#111" strokeWidth={1.1} />
          </g>
        )}
      </svg>
      <p className="px-1.5 pt-1.5 text-xs font-semibold truncate" aria-live="polite">
        {caption}
      </p>
    </div>
  );
});
