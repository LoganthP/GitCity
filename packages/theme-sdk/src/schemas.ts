import { z } from 'zod';
import { BuildingStyleVariantSchema } from '@gitcity/shared-types';

const HexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a 6-digit hex code such as #168F80');

/**
 * Restricts community theme asset references to safe relative local paths
 * with allowed static extensions (no URLs, no path traversal, no executable JS).
 */
export const SafeAssetPathSchema = z
  .string()
  .min(1)
  .max(200)
  .refine(
    (p) =>
      !p.includes('..') &&
      !p.startsWith('/') &&
      !p.startsWith('\\') &&
      !/^[a-zA-Z]+:/.test(p) &&
      /\.(glb|gltf|png|jpg|jpeg|webp|svg)$/i.test(p),
    'Asset path must be a safe relative path ending in .glb, .gltf, .png, .jpg, .webp, or .svg',
  );

export const ThemeAssetRefSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{2,40}$/),
  path: SafeAssetPathSchema,
  maxBytes: z.number().int().positive().max(3_145_728), // 3 MB ceiling
});

export const ThemeManifestSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z0-9-]{2,32}$/, 'Theme ID must be lowercase alphanumeric with hyphens'),
  name: z.string().min(2).max(60),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, 'Version must follow semver (e.g. 1.0.0)'),
  author: z.string().min(1).max(80),
  license: z.string().min(1).max(40),
  description: z.string().min(10).max(240),
  palette: z.object({
    ground: HexColorSchema,
    groundSecondary: HexColorSchema,
    road: HexColorSchema,
    roadMarking: HexColorSchema,
    building: HexColorSchema,
    buildingSecondary: HexColorSchema,
    accent: HexColorSchema,
    sky: HexColorSchema,
    skyHorizon: HexColorSchema,
    water: HexColorSchema,
    foliage: HexColorSchema,
    windowLit: HexColorSchema,
    windowDim: HexColorSchema,
    textOnCanvas: HexColorSchema,
    parkBase: HexColorSchema,
  }),
  buildingDefaults: z.object({
    styleVariant: BuildingStyleVariantSchema,
    metalness: z.number().min(0).max(1),
    roughness: z.number().min(0).max(1),
    emissiveIntensity: z.number().min(0).max(2),
    wireframe: z.boolean().default(false),
    flatShading: z.boolean().default(false),
  }),
  environment: z.object({
    defaultTimeOfDay: z.enum(['day', 'sunset', 'night']),
    defaultWeather: z.enum(['clear', 'rain', 'snow', 'petals', 'stars']),
    treeStyle: z.enum(['deciduous', 'sakura', 'palm', 'pine', 'voxel', 'crystal', 'none']),
    waterEnabled: z.boolean(),
    gridOverlay: z.boolean().default(false),
    fogDensity: z.number().min(0).max(0.05),
  }),
  lighting: z.object({
    ambientColor: HexColorSchema,
    ambientIntensity: z.number().min(0).max(3),
    sunColor: HexColorSchema,
    sunIntensity: z.number().min(0).max(4),
    hemisphereSky: HexColorSchema,
    hemisphereGround: HexColorSchema,
  }),
  assets: z.array(ThemeAssetRefSchema).default([]),
  compatibility: z.object({
    engineVersion: z.string().default('1.0.0'),
    minSdkVersion: z.string().default('1.0.0'),
  }),
});

export type ThemeManifest = z.infer<typeof ThemeManifestSchema>;

export interface ThemeValidationResult {
  valid: boolean;
  theme?: ThemeManifest;
  errors: string[];
}

export function validateThemeManifest(input: unknown): ThemeValidationResult {
  const parsed = ThemeManifestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`,
      ),
    };
  }
  return {
    valid: true,
    theme: parsed.data,
    errors: [],
  };
}
