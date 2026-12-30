/** Renders of the demonstration city, made with the real 3D scene. `-hd` files are 2560 pixels wide. */
const STILLS = import.meta.glob<string>('../assets/previews/*.webp', { query: '?url', import: 'default', eager: true });
const FILMS = import.meta.glob<string>('../assets/previews/*.mp4', { query: '?url', import: 'default', eager: true });

/** The hero picture is drawn wider than the page, so most desktops need more than 1600 pixels. */
const wantsHd = () =>
  typeof window !== 'undefined' && window.innerWidth >= 1024 && window.innerWidth * window.devicePixelRatio > 1200;

/** A theme's picture, for the reel. */
export const themePreview = (themeId: string) => STILLS[`../assets/previews/${themeId}.webp`];

export const heroPreview = (themeId: string) =>
  (wantsHd() ? STILLS[`../assets/previews/${themeId}-hd.webp`] : undefined) ?? themePreview(themeId);

/** An eight-second loop of the same city; only the default theme has one. */
export const heroFilm = (themeId: string) =>
  (wantsHd() ? FILMS[`../assets/previews/${themeId}-hd.mp4`] : undefined) ?? FILMS[`../assets/previews/${themeId}.mp4`];
