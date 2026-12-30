import { useMemo } from 'react';
import { Star } from 'lucide-react';
import type { CityModel } from '@gitcity/shared-types';
import { useCityStore } from '../../stores/cityStore.js';

/** Names the building under the pointer, or the selected one, without relying on the 3D labels. */
export function HoverReadout({ city, inspecting }: { city: CityModel; inspecting: boolean }) {
  const hoveredId = useCityStore((s) => s.hoveredBuildingId);
  const selectedId = useCityStore((s) => s.selectedBuilding?.id ?? null);
  const byId = useMemo(() => new Map(city.buildings.map((b) => [b.id, b])), [city]);
  // The inspector already names the selection.
  const id = hoveredId && hoveredId !== selectedId ? hoveredId : inspecting ? null : selectedId;
  const building = id ? byId.get(id) : undefined;
  if (!building) return null;
  const district = city.districts.find((d) => d.id === building.districtId);
  return (
    <div
      data-testid="hover-readout"
      className="fixed z-10 top-[var(--top)] left-1/2 -translate-x-1/2 max-w-[min(26rem,36vw)] hidden lg:flex items-center gap-2.5 px-3.5 py-1.5 rounded-xl glass-panel text-[13px] pointer-events-none"
    >
      <span className="w-2.5 h-2.5 rounded-[3px] shrink-0" style={{ backgroundColor: building.color }} aria-hidden />
      <span className="font-bold truncate">{building.name}</span>
      <span className="text-[var(--text-secondary)] truncate shrink-0">{district?.name}</span>
      <span className="flex items-center gap-1 font-semibold font-mono-stat">
        <Star className="w-3.5 h-3.5" aria-label="Stars" /> {building.metrics.stars}
      </span>
    </div>
  );
}
