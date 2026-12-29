import { offsetPath, type UrbanLayout, type Vec2 } from '@gitcity/renderer-3d';

export const GUIDEWAY_HEIGHT = 2.35;

/** The elevated line shadows the outer verge of the boulevard. */
export function guidewayPath(layout: UrbanLayout): Vec2[] {
  const boulevard = layout.streets.find((s) => s.kind === 'boulevard')!;
  // The boulevard path runs clockwise seen from above, so a negative offset is the outer side.
  return offsetPath(boulevard.points, -2.35, true);
}
