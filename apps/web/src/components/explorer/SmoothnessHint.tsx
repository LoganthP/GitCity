import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Gauge, X } from 'lucide-react';
import type { QualityPreset } from '@gitcity/renderer-3d';
import { useCityStore } from '../../stores/cityStore.js';
import { uiOverlayIsolationProps } from '../../utils/uiEvents.js';
import { QUALITY_LABELS } from './ControlDock.js';

const LIGHTER: Partial<Record<QualityPreset, QualityPreset>> = { ultra: 'high', high: 'balanced', balanced: 'low' };
const JERKY_FPS = 28;
/** Each reading covers about two seconds; the scene needs a few to find its own best resolution. */
const READINGS = 4;

/** Offers the next lighter quality when this device keeps struggling with the current one. */
export function SmoothnessHint() {
  const fps = useCityStore((s) => s.measuredFps);
  const preset = useCityStore((s) => s.qualityPreset);
  const setPreset = useCityStore((s) => s.setQualityPreset);
  const slow = useRef(0);
  const [show, setShow] = useState(false);
  const dismissed = useRef(false);
  const lighter = LIGHTER[preset];

  useEffect(() => {
    slow.current = 0;
    setShow(false);
  }, [preset]);

  useEffect(
    () =>
      useCityStore.subscribe((state, before) => {
        if (state.measuredFps === before.measuredFps && state.recommendedPreset === before.recommendedPreset) return;
        if (state.measuredFps === null || document.hidden) return;
        slow.current = state.measuredFps < JERKY_FPS ? slow.current + 1 : 0;
        if (slow.current >= READINGS && !dismissed.current) setShow(true);
      }),
    [],
  );

  return (
    <AnimatePresence>
      {show && lighter && (
        <motion.div
          {...uiOverlayIsolationProps}
          role="status"
          initial={{ opacity: 0, y: -24, x: '-50%' }}
          animate={{ opacity: 1, y: 0, x: '-50%' }}
          exit={{ opacity: 0, y: -16, x: '-50%' }}
          transition={{ type: 'spring', stiffness: 380, damping: 28 }}
          className="fixed z-20 top-[var(--top)] left-1/2 flex items-center gap-2 pl-3.5 pr-1.5 h-12 rounded-2xl glass-panel text-[13px] whitespace-nowrap max-md:hidden"
        >
          <Gauge className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden />
          <span>
            {QUALITY_LABELS[preset]} runs at {fps} fps here.
          </span>
          <button type="button" onClick={() => setPreset(lighter)} className="h-9 px-3 rounded-xl btn-primary cursor-pointer">
            Use {QUALITY_LABELS[lighter]}
          </button>
          <button
            type="button"
            onClick={() => {
              dismissed.current = true;
              setShow(false);
            }}
            className="icon-btn"
            aria-label="Keep the current quality"
          >
            <X className="w-4 h-4" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
