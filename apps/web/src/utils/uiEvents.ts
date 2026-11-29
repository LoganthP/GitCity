import type React from 'react';

/**
 * Prevents pointer, wheel, and touch events inside floating UI panels
 * from propagating to the underlying Three.js canvas or triggering unintended zoom/pan.
 */
export const uiOverlayIsolationProps = {
  onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
  onPointerUp: (e: React.PointerEvent) => e.stopPropagation(),
  onWheel: (e: React.WheelEvent) => e.stopPropagation(),
  onTouchStart: (e: React.TouchEvent) => e.stopPropagation(),
};
