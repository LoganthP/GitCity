/** Renders of the demonstration city, one per theme, made with the real 3D scene. */
const FILES = import.meta.glob<string>('../assets/previews/*.webp', { query: '?url', import: 'default', eager: true });

export const heroPreview = (themeId: string) => FILES[`../assets/previews/${themeId}.webp`];

const FILMS = import.meta.glob<string>('../assets/previews/*.mp4', { query: '?url', import: 'default', eager: true });
/** A eight-second loop of the same city; only the default theme has one. */
export const heroFilm = (themeId: string) => FILMS[`../assets/previews/${themeId}.mp4`];
