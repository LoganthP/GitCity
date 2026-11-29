import { useEffect } from 'react';
import { useCityStore } from '../stores/cityStore.js';

export function useAccessibilityPrefs() {
  const uiThemeMode = useCityStore((s) => s.uiThemeMode);
  const highContrast = useCityStore((s) => s.highContrast);
  const reducedMotion = useCityStore((s) => s.reducedMotion);

  useEffect(() => {
    const root = document.documentElement;
    const applyTheme = () => {
      let resolved: 'light' | 'dark' = 'light';
      if (uiThemeMode === 'dark') {
        resolved = 'dark';
      } else if (uiThemeMode === 'system') {
        resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      }
      root.setAttribute('data-ui-theme', resolved);
    };

    applyTheme();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', applyTheme);
    return () => mq.removeEventListener('change', applyTheme);
  }, [uiThemeMode]);

  useEffect(() => {
    const root = document.documentElement;
    if (highContrast) {
      root.setAttribute('data-contrast', 'high');
    } else {
      root.removeAttribute('data-contrast');
    }
  }, [highContrast]);

  useEffect(() => {
    const root = document.documentElement;
    if (reducedMotion) {
      root.setAttribute('data-motion', 'reduced');
    } else {
      root.removeAttribute('data-motion');
    }
  }, [reducedMotion]);
}
