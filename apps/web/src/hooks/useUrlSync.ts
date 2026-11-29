import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { hasTheme } from '@gitcity/theme-sdk';
import { DEFAULT_CUSTOMIZATION, useCityStore } from '../stores/cityStore.js';

/**
 * Persists shareable city customization and selected year in URL query parameters
 * rather than browser storage.
 */
export function useUrlSync() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initializedRef = useRef(false);

  const customization = useCityStore((s) => s.customization);
  const selectedYear = useCityStore((s) => s.selectedYear);
  const updateCustomization = useCityStore((s) => s.updateCustomization);
  const setSelectedYear = useCityStore((s) => s.setSelectedYear);

  // Hydrate once on mount from URL params
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    const patch: Record<string, unknown> = {};
    const theme = searchParams.get('theme');
    if (theme && hasTheme(theme)) patch.themeId = theme;

    const time = searchParams.get('time');
    if (time === 'day' || time === 'sunset' || time === 'night' || time === 'auto') {
      patch.timeOfDay = time;
    }

    const weather = searchParams.get('weather');
    if (
      weather === 'clear' ||
      weather === 'rain' ||
      weather === 'snow' ||
      weather === 'petals' ||
      weather === 'stars' ||
      weather === 'theme_default'
    ) {
      patch.weather = weather;
    }

    const style = searchParams.get('style');
    if (
      style === 'theme_default' ||
      style === 'modern' ||
      style === 'stepped' ||
      style === 'minimal' ||
      style === 'voxel'
    ) {
      patch.buildingStyleOverride = style;
    }

    const labels = searchParams.get('labels');
    if (labels === '0' || labels === '1') patch.showLabels = labels === '1';

    const roads = searchParams.get('roads');
    if (roads === '0' || roads === '1') patch.showRoads = roads === '1';

    const park = searchParams.get('park');
    if (park === '0' || park === '1') patch.showCalendarPark = park === '1';

    const year = searchParams.get('year');
    if (year && /^\d{4}$/.test(year)) {
      setSelectedYear(Number(year));
    }

    if (Object.keys(patch).length > 0) {
      updateCustomization(patch, false);
    }
  }, [searchParams, setSelectedYear, updateCustomization]);

  // Sync non-default parameters back to URL
  useEffect(() => {
    if (!initializedRef.current) return;

    const next = new URLSearchParams();
    if (customization.themeId !== DEFAULT_CUSTOMIZATION.themeId) {
      next.set('theme', customization.themeId);
    }
    if (customization.timeOfDay !== DEFAULT_CUSTOMIZATION.timeOfDay) {
      next.set('time', customization.timeOfDay);
    }
    if (customization.weather !== DEFAULT_CUSTOMIZATION.weather) {
      next.set('weather', customization.weather);
    }
    if (customization.buildingStyleOverride !== DEFAULT_CUSTOMIZATION.buildingStyleOverride) {
      next.set('style', customization.buildingStyleOverride);
    }
    if (!customization.showLabels) next.set('labels', '0');
    if (!customization.showRoads) next.set('roads', '0');
    if (!customization.showCalendarPark) next.set('park', '0');
    if (selectedYear) next.set('year', String(selectedYear));

    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [customization, selectedYear, searchParams, setSearchParams]);
}
