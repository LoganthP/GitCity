import * as THREE from 'three';
import type { ThemeManifest } from '@gitcity/theme-sdk';
import type { CinematicLighting } from '../cinematic.js';
import { sunDirection } from '../cinematic.js';

const STATE_WIDTH = 64;

/**
 * Per-building runtime state (growth, highlight, occupancy) in a tiny float texture. Hovering,
 * selecting or scrubbing the timeline only rewrites a few texels — geometry is never touched.
 */
export class BuildingStateTexture {
  readonly texture: THREE.DataTexture;
  private readonly data: Float32Array;

  constructor(readonly count: number) {
    const rows = Math.max(1, Math.ceil(Math.max(1, count) / STATE_WIDTH));
    this.data = new Float32Array(STATE_WIDTH * rows * 4);
    for (let i = 0; i < this.data.length; i += 4) this.data[i] = 1;
    this.texture = new THREE.DataTexture(this.data, STATE_WIDTH, rows, THREE.RGBAFormat, THREE.FloatType);
    this.texture.needsUpdate = true;
  }

  get(row: number, channel: 0 | 1 | 2 | 3): number {
    return this.data[row * 4 + channel] ?? 0;
  }

  set(row: number, channel: 0 | 1 | 2 | 3, value: number): void {
    this.data[row * 4 + channel] = value;
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

export interface CityUniforms extends Record<string, THREE.IUniform> {
  uTime: THREE.IUniform<number>;
  uWindowGlow: THREE.IUniform<number>;
  uNight: THREE.IUniform<number>;
  uLampPower: THREE.IUniform<number>;
  uWet: THREE.IUniform<number>;
  uSnow: THREE.IUniform<number>;
  uWind: THREE.IUniform<number>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uHaze: THREE.IUniform<THREE.Color>;
  uZenith: THREE.IUniform<THREE.Color>;
  uHorizon: THREE.IUniform<THREE.Color>;
  uFogDensity: THREE.IUniform<number>;
  uStars: THREE.IUniform<number>;
  uCloudCover: THREE.IUniform<number>;
  uFocus: THREE.IUniform<number>;
  uBuildingLights: THREE.IUniform<number>;
  uWindowTint: THREE.IUniform<THREE.Color>;
  uState: THREE.IUniform<THREE.Texture | null>;
  uConcrete: THREE.IUniform<THREE.Texture | null>;
  uBrick: THREE.IUniform<THREE.Texture | null>;
}

export function createCityUniforms(theme: ThemeManifest): CityUniforms {
  return {
    uTime: { value: 0 },
    uWindowGlow: { value: 0.2 },
    uNight: { value: 0 },
    uLampPower: { value: 0 },
    uWet: { value: 0 },
    uSnow: { value: 0 },
    uWind: { value: 1 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.4) },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uHaze: { value: new THREE.Color(0.6, 0.7, 0.8) },
    uZenith: { value: new THREE.Color(0.2, 0.4, 0.7) },
    uHorizon: { value: new THREE.Color(0.6, 0.7, 0.8) },
    uFogDensity: { value: 0.002 },
    uStars: { value: 0 },
    uCloudCover: { value: 0.4 },
    uFocus: { value: 0 },
    uBuildingLights: { value: 1 },
    uWindowTint: { value: new THREE.Color(theme.palette.windowLit) },
    uState: { value: null },
    uConcrete: { value: null },
    uBrick: { value: null },
  };
}

export function applyLightingToUniforms(u: CityUniforms, l: CinematicLighting): void {
  u.uWindowGlow.value = l.windowGlow;
  u.uNight.value = l.night;
  u.uLampPower.value = l.lampPower;
  u.uWet.value = l.wetness;
  u.uSnow.value = l.snowCover;
  u.uWind.value = l.wind;
  sunDirection(l, u.uSunDir.value);
  u.uSunColor.value.copy(l.sunColor).multiplyScalar(l.sunIntensity / 3.2);
  u.uHaze.value.copy(l.haze);
  u.uZenith.value.copy(l.zenith);
  u.uHorizon.value.copy(l.horizon);
  u.uFogDensity.value = l.fogDensity;
  u.uStars.value = l.stars;
  u.uCloudCover.value = l.cloudCover;
}

const NOISE = /* glsl */ `
float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h12(i), h12(i+vec2(1,0)), f.x), mix(h12(i+vec2(0,1)), h12(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= .5; } return s; }
`;

/** Height-aware, sun-aware aerial perspective shared by every large surface. */
const HAZE_FUNCTION = /* glsl */ `
uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uHaze; uniform float uFogDensity;
vec3 applyHaze(vec3 col, vec3 wp){
  vec3 ray = wp - cameraPosition;
  float dist = length(ray);
  vec3 dir = ray / max(dist, 1e-4);
  float low = exp(-max(0., wp.y) * .045);
  float amount = 1. - exp(-pow(dist * uFogDensity * (.62 + .75 * low), 1.7));
  float glow = pow(max(dot(dir, uSunDir), 0.), 7.);
  return mix(col, uHaze + uSunColor * glow * .2, clamp(amount, 0., .985));
}
`;

const OUTPUT_GUARD =
  'outgoingLight = applyHaze(outgoingLight, vWPos);\n// One bad pixel would spread through the bloom pyramid, so nothing invalid or extreme leaves here.\nif (any(isnan(outgoingLight)) || any(isinf(outgoingLight))) outgoingLight = vec3(0.);\noutgoingLight = clamp(outgoingLight, 0., 5.);\n#include <opaque_fragment>';

const CITY_VERTEX_PARS = /* glsl */ `
attribute vec4 aCity;
uniform float uTime; uniform float uWind; uniform sampler2D uState;
flat varying vec4 vCity; varying vec2 vBay; varying vec3 vWPos; varying vec3 vWNor; varying vec3 vState;
`;

/** Displacement shared by the beauty and shadow passes. */
const CITY_DISPLACE = /* glsl */ `
vec3 cityState = vec3(1., 0., .3);
if (aCity.z > -.5) {
  int row = int(aCity.z + .5);
  cityState = texelFetch(uState, ivec2(row % ${STATE_WIDTH}, row / ${STATE_WIDTH}), 0).rgb;
  transformed.y *= cityState.r;
  if (cityState.r < .004) transformed *= 0.;
}
#ifdef CITY_SWAY
{
  vec2 root = vec2(0.);
  #ifdef USE_INSTANCING
    root = instanceMatrix[3].xz;
  #endif
  float bend = transformed.y * transformed.y * uWind;
  float gust = sin(uTime * 1.15 + root.x * .21 + root.y * .17) + .45 * sin(uTime * 2.6 + root.y * .6);
  transformed.x += gust * .02 * bend;
  transformed.z += gust * .012 * bend;
  if (aCity.x > 13.5 && aCity.x < 14.5)
    transformed += vec3(sin(uTime * 3.1 + position.y * 9. + root.x), sin(uTime * 2.7 + position.x * 8.), cos(uTime * 3.4 + position.z * 9.)) * .007 * uWind;
}
#endif
#ifdef CITY_WALK
{
  float phase = 0.;
  #ifdef USE_INSTANCING
    phase = instanceMatrix[3].x * 9. + instanceMatrix[3].z * 9.;
  #endif
  float swing = sin(phase * 2.1) * aCity.w;
  float pivot = position.y > .13 ? .27 : .15;
  transformed.z += swing * (pivot - position.y) * .5;
}
#endif
`;

const CITY_FRAGMENT_HEADER = /* glsl */ `
uniform float uTime; uniform float uWindowGlow; uniform float uNight; uniform float uLampPower; uniform float uWet; uniform float uSnow;
uniform float uFocus; uniform float uBuildingLights; uniform vec3 uWindowTint; uniform vec3 uZenith; uniform vec3 uHorizon;
uniform sampler2D uConcrete; uniform sampler2D uBrick;
flat varying vec4 vCity; varying vec2 vBay; varying vec3 vWPos; varying vec3 vWNor; varying vec3 vState;
${NOISE}
${HAZE_FUNCTION}
float cRough; float cMetal; vec3 cEmis; vec3 cNor;

float slot(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }

vec3 lampTone(float h){
  vec3 warm = mix(vec3(1., .62, .29), vec3(1., .82, .58), fract(h * 7.3));
  vec3 cool = vec3(.78, .9, 1.);
  return mix(mix(warm, cool, step(.86, fract(h * 13.7))), uWindowTint, .34);
}
`;

const CITY_SURFACE_FULL = /* glsl */ `
/** Interior mapping: each lit window shows a small room with depth instead of a flat colour. */
vec3 room(vec2 f, vec3 dir, float h){
  dir = normalize(dir + 1e-4);
  float tx = ((dir.x > 0. ? 1. : 0.) - f.x) / dir.x;
  float ty = ((dir.y > 0. ? 1. : 0.) - f.y) / dir.y;
  float tz = .85 / max(dir.z, .02);
  float t = min(min(tx, ty), tz);
  vec3 p = vec3(f, 0.) + dir * t;
  float shade;
  if (t == tz) shade = .72 + .3 * p.y - .4 * slot(p.x, fract(h * 5.1) * .6, fract(h * 5.1) * .6 + .28, .02) * step(p.y, .55);
  else if (t == ty) shade = dir.y > 0. ? .9 + 2.2 * slot(p.x, .35, .65, .06) * slot(p.z, .2, .6, .06) : .3;
  else shade = .5 + .22 * p.y;
  float blind = step(.62, fract(h * 31.7)) * step(1. - fract(h * 17.3) * .8, f.y);
  return lampTone(h) * mix(shade * exp(-p.z * .7), .5, blind);
}

/** One glazed bay. mask = visible glass, plain = same pane without anti-aliased frame. */
void glaze(inout vec3 albedo, float mask, vec2 cell, vec2 f, vec3 glass, vec3 dir, float occupancy, float metal, float power, vec3 T, float far){
  float h = h12(cell + vCity.y * 91.7);
  float rowBias = h12(vec2(cell.y, vCity.y * 53.1));
  float on = step(1. - occupancy, mix(h, rowBias, .22));
  float glow = smoothstep(.12, 1., uWindowGlow) * uBuildingLights;
  vec2 tilt = (h22(cell + 3.7) - .5) * .05;
  vec3 paneN = normalize(cNor + T * tilt.x + vec3(0., tilt.y, 0.));
  cNor = normalize(mix(cNor, paneN, mask * (1. - far)));
  albedo = mix(albedo, glass, mask);
  cMetal = mix(cMetal, metal * (1. - .55 * on * glow), mask);
  cRough = mix(cRough, .06 + .08 * h, mask);
  vec3 lit = room(f, dir, h) * on;
  vec3 avg = lampTone(floor(vCity.y * 40.) * .13 + .05) * .62 * occupancy;
  vec3 inside = mix(lit, avg, far);
  cEmis += inside * mask * power * (glow * glow * (vCity.z > -.5 ? 1.35 : .95) + .025);
}

void citySurface(inout vec3 base){
  int kind = int(vCity.x + .5);
  vec3 N = normalize(vWNor);
  cNor = N; cRough = .82; cMetal = 0.; cEmis = vec3(0.);
  vec3 T = abs(N.y) > .95 ? vec3(1., 0., 0.) : normalize(vec3(N.z, 0., -N.x));
  vec3 view = normalize(vWPos - cameraPosition);
  vec3 dir = vec3(dot(view, T), view.y, max(-dot(view, N), .02));
  vec2 bay = vBay;
  vec2 cell = floor(bay);
  vec2 f = fract(bay);
  vec2 fw = max(fwidth(bay), 1e-5);
  float far = smoothstep(.28, .95, max(fw.x, fw.y));
  vec2 w = clamp(fw * .7, .004, .5);
  float occupancy = vState.b;
  float seed = vCity.y;
  bool wall = kind <= 9 || kind == 10 || kind == 15 || kind == 16 || kind == 21;
  // Scanned micro-detail (normal XY + relative luminance), projected on the dominant plane.
  vec2 planar = abs(N.y) > .6 ? vWPos.xz : vec2(dot(vWPos, T), vWPos.y);
  vec3 grain = vec3(.5);
  float detailFade = 1. - smoothstep(20., 70., distance(vWPos, cameraPosition));
  if (wall) {
    grain = kind == 16 ? texture2D(uBrick, planar * 1.15).rgb : texture2D(uConcrete, planar * .42 + seed).rgb;
    if (grain.r + grain.g + grain.b < .01) grain = vec3(.5);
  }

  if (kind == 0) {            // unitised curtain wall
    float frame = slot(f.x, .045, .955, w.x) * slot(f.y, .05, .97, w.y);
    float spandrel = 1. - slot(f.y, .25, 1.2, w.y);
    float cover = mix(frame, .84, far);
    vec3 glass = base * mix(.85, 1.15, h12(cell + seed)) + .06;
    vec3 wallC = base * .34 + .05;
    base = mix(wallC, glass * .55, spandrel * .7);
    cRough = .38; cMetal = .55;
    glaze(base, cover * (1. - spandrel * (1. - far * .75)), cell, vec2(f.x, (f.y - .25) / .75), glass, dir, occupancy, .88, 1., T, far);
    base = mix(base, glass * .5, spandrel * cover * .6 * (1. - far));
  } else if (kind == 1 || kind == 16) {   // punched windows in render / brick
    float open = slot(f.x, .22, .78, w.x) * slot(f.y, .24, .8, w.y);
    float surround = slot(f.x, .17, .83, w.x) * slot(f.y, .17, .84, w.y);
    float cover = mix(open, .32, far);
    base *= .74 + .52 * grain.b;
    base = mix(base, kind == 16 ? base * .4 + vec3(.36, .33, .28) : base * 1.12, (surround - open) * (1. - far));
    float reveal = slot(f.y, .68, .8, w.y) * open;
    vec3 glass = vec3(.2, .24, .28);
    glaze(base, cover, cell, vec2((f.x - .22) / .56, (f.y - .24) / .56), glass, dir, occupancy * .9, .72, .95, T, far);
    float bar = (1. - slot(abs(f.x - .5), .012, 1., w.x)) * open * (1. - far);
    base = mix(base, vec3(.05), bar); cEmis *= 1. - bar * .8;
    base *= 1. - reveal * .4 * (1. - far);
  } else if (kind == 2) {     // ribbon windows
    float open = slot(f.y, .3, .84, w.y);
    float mull = slot(f.x, .03, .97, w.x);
    float cover = mix(open * mull, .5, far);
    base = mix(base, vec3(.62, .62, .6), .5) * (.8 + .4 * grain.b);
    glaze(base, cover, cell, vec2(f.x, (f.y - .3) / .54), vColor.rgb * .6 + .03, dir, occupancy, .8, 1., T, far);
  } else if (kind == 3) {     // vertical piers
    float open = slot(f.x, .3, .7, w.x) * slot(f.y, .1, .82, w.y);
    float recess = slot(f.x, .26, .74, w.x);
    float cover = mix(open, .28, far);
    base *= .8 + .4 * grain.b;
    base *= 1. - recess * .3 * (1. - far * .6);
    glaze(base, cover, cell, vec2((f.x - .3) / .4, (f.y - .1) / .72), vec3(.08, .1, .12), dir, occupancy, .55, 1., T, far);
  } else if (kind == 4) {     // shoji screens
    float open = slot(f.x, .1, .9, w.x) * slot(f.y, .16, .86, w.y);
    vec2 g = fract(vec2(f.x * 3., f.y * 4.));
    float lattice = 1. - slot(g.x, .06, .94, w.x * 3.) * slot(g.y, .06, .94, w.y * 4.);
    vec3 paper = base * 1.05;
    base = mix(vec3(.17, .085, .05), paper, mix(open * (1. - lattice), .55, far));
    float on = step(1. - occupancy - .15, h12(cell + seed * 17.));
    cEmis = vec3(1., .66, .34) * mix(open * (1. - lattice * .85), .5, far) * mix(on, occupancy, far) * pow(uWindowGlow, 2.) * 1.15 * uBuildingLights;
    cRough = .9;
  } else if (kind == 5) {     // ashlar masonry with lancet windows
    vec2 bl = vec2(planar.x * 3.2 + step(1., mod(planar.y * 6., 2.)) * .5, planar.y * 6.);
    vec2 bf = fract(bl);
    vec2 bw = clamp(fwidth(bl), .01, .5);
    float joint = 1. - slot(bf.x, .04, .96, bw.x) * slot(bf.y, .07, .93, bw.y);
    base *= mix(.78 + .4 * h12(floor(bl)), 1., smoothstep(.4, 1., bw.y)) * (.78 + .44 * grain.b);
    base *= 1. - joint * .32 * (1. - smoothstep(.3, .8, bw.y));
    float arch = .72 - 1.9 * (f.x - .5) * (f.x - .5) * 4.;
    float open = slot(f.x, .4, .6, w.x) * slot(f.y, .28, arch, w.y);
    float cover = mix(open, .08, far);
    glaze(base, cover, cell, f, vec3(.05), dir, occupancy, .1, 1.3, T, far);
  } else if (kind == 6) {     // cyber cladding
    float seam = 1. - slot(f.x, .03, .97, w.x) * slot(f.y, .05, .95, w.y);
    base *= .8 + .5 * h12(cell + 7.); cMetal = .75; cRough = .32;
    base = mix(base, vec3(.01), seam * .7 * (1. - far));
    float band = slot(f.y, .34, .62, w.y) * slot(f.x, .06, .94, w.x);
    float on = step(1. - occupancy * .85, h12(cell + seed * 31.));
    vec3 neon = mix(uWindowTint, vec3(.25, .85, 1.), step(.6, h12(cell * 1.7 + seed)));
    float glow = pow(uWindowGlow, 1.5) * uBuildingLights;
    cEmis = neon * mix(band * on, .16 * occupancy, far) * glow * 1.9;
    base = mix(base, vec3(.02), band * (1. - far) * .8);
  } else if (kind == 7) {     // shopfront
    float frame = slot(f.x, .05, .95, w.x) * slot(f.y, .08, .8, w.y);
    float cover = mix(frame, .62, far);
    base = base * .5;
    glaze(base, cover, cell, vec2(f.x, f.y / .8), vec3(.1, .12, .13), dir, .92, .4, 1.25, T, far);
    float sign = slot(f.y, .84, .93, w.y);
    cEmis += mix(vColor.rgb, lampTone(seed), .6) * sign * smoothstep(.2, 1., uWindowGlow) * .5 * (1. - far) * uBuildingLights;
  } else if (kind == 8) {     // structural diagrid
    vec2 q = bay * vec2(.5, .25);
    vec2 d = abs(fract(vec2(q.x + q.y, q.x - q.y)) - .5);
    float dw = clamp(max(fwidth(q.x), fwidth(q.y)), .004, .2);
    float brace = 1. - smoothstep(.0, .0 + dw * 1.4 + .03, .5 - max(d.x, d.y));
    float frame = slot(f.x, .04, .96, w.x) * slot(f.y, .06, .96, w.y);
    vec3 glass = base * mix(.6, .9, h12(cell + seed)) + .02;
    base = vec3(.5, .52, .54); cMetal = .7; cRough = .35;
    glaze(base, mix(frame, .85, far) * (1. - brace), cell, f, glass, dir, occupancy, .88, 1., T, far);
  } else if (kind == 9) {     // blueprint drafting lines
    float line = 1. - slot(f.x, .03, .97, w.x) * slot(f.y, .04, .96, w.y);
    float fine = 1. - slot(fract(f.x * 4.), .05, .95, w.x * 4.) * slot(fract(f.y * 4.), .05, .95, w.y * 4.);
    vec3 ink = vec3(.62, .84, 1.);
    base = mix(base, ink, mix(max(line * .85, fine * .16), .14, far));
    cEmis = ink * mix(line, .1, far) * (.12 + .5 * uWindowGlow) * uBuildingLights;
    cRough = .7;
  } else if (kind == 10) {
    base *= .72 + .56 * grain.b;
  } else if (kind == 11) {
    cRough = .3; cMetal = .85;
  } else if (kind == 12) {    // photovoltaic modules
    vec2 g = fract(bay * vec2(4., 4.));
    float grid = slot(g.x, .05, .95, w.x * 4.) * slot(g.y, .05, .95, w.y * 4.);
    base = mix(vec3(.35), base, mix(grid, .85, far)); cRough = .12; cMetal = .6;
  } else if (kind == 13) {
    cEmis = base * (max(uLampPower, uNight * .8) * 3.2 * max(vCity.w, .7) + .04);
    base *= .5;
  } else if (kind == 14) {
    // Leaves dissolve right in front of the lens instead of filling the frame.
    if (smoothstep(.7, 2.1, distance(vWPos, cameraPosition)) < h12(gl_FragCoord.xy)) discard;
    float leaf = vnoise(vWPos.xz * 9. + vWPos.y * 7.);
    base *= .68 + .64 * leaf; cRough = .95;
    base *= .72 + .42 * smoothstep(-.6, .9, N.y);
    // Thin leaves transmit low sun.
    cEmis = base * uSunColor * pow(max(dot(view, uSunDir), 0.), 3.) * .22;
  } else if (kind == 15) {    // ballasted roof
    base = mix(base, vec3(.3), .35) * (.62 + .76 * grain.b); cRough = .95;
  } else if (kind == 17) {
    float blink = smoothstep(.55, .75, sin(uTime * 2.1 + seed * 6.28 + vWPos.x * .3) * .5 + .5);
    cEmis = vec3(1., .07, .04) * (.15 + blink) * (uNight * 4.5 + .25);
  } else if (kind == 18) {
    float breathe = .88 + .12 * sin(uTime * .7 + seed * 20.);
    cEmis = base * (uWindowGlow * uWindowGlow * 4.6 * breathe + .06) * uBuildingLights; cRough = .4;
  } else if (kind == 19) {
    cRough = .28; cMetal = .25;
  } else if (kind == 20) {
    cRough = .06; cMetal = .5;
  } else if (kind == 21) {    // roof tiles
    float rib = abs(fract(vBay.x * 3.) - .5) * 2.;
    base *= mix(.66 + .5 * rib, .9, smoothstep(.2, .7, fw.x * 3.)); cRough = .7;
    base *= .82 + .36 * grain.b;
  } else if (kind == 22) {    // facade display
    vec2 s = vBay * vec2(5., 7.);
    float sweep = vnoise(vec2(s.x + uTime * .5, floor(s.y) * 3. + floor(uTime * .4)));
    float bars = step(.42, sweep) * slot(fract(s.y), .18, .8, .06);
    cEmis = mix(base, vec3(.5, .9, 1.), sweep * .5) * (bars * 1.15 + .12) * (.25 + uWindowGlow) * uBuildingLights;
    base = vec3(.02); cRough = .2;
  } else if (kind == 23) {
    base = mix(base, uHorizon, .35) * .8; cRough = .08; cMetal = .35;
  } else if (kind == 24) {
    base *= .7 + .6 * vnoise(vec2(vWPos.x * 14., vWPos.y * 5.));
  }

  if (wall) {
    vec2 bump = (grain.rg - .5) * (kind == 16 ? 1.1 : .55) * detailFade * (1. - cMetal);
    cNor = normalize(cNor + T * bump.x + (abs(N.y) > .6 ? vec3(0., 0., bump.y) : vec3(0., bump.y, 0.)));
    // Rain streaks and grounding contact shade.
    if (abs(N.y) < .5) base *= mix(1., .86 + .28 * vnoise(vec2(dot(vWPos, T) * 3.1, vWPos.y * .25 + seed * 9.)), .6);
  }
  if (kind != 14 && kind != 13) base *= mix(.66, 1., smoothstep(-.1, 1.5, vWPos.y));

  float up = smoothstep(.45, .85, N.y);
  float drift = uSnow > 0. ? smoothstep(.2, .6, vnoise(vWPos.xz * 1.3) * .6 + up * .55) * up * uSnow : 0.;
  base = mix(base, vec3(.83, .87, .93), drift); cRough = mix(cRough, .9, drift); cMetal *= 1. - drift;
  cRough *= 1. - .5 * uWet * (.4 + .6 * up);
  base *= 1. - .22 * uWet * (1. - cMetal);

  // Selection: the focused building gains a warm rim while the rest recede slightly.
  float grey = dot(base, vec3(.2126, .7152, .0722));
  float recede = uFocus * (1. - clamp(vState.g, 0., 1.));
  base = mix(base, vec3(grey), recede * .3) * (1. - recede * .16);
  cEmis *= 1. - recede * .35;
  float rim = pow(clamp(1. - dot(N, -view), 0., 1.), 2.4);
  float scan = smoothstep(.93, 1., sin(vWPos.y * 1.6 - uTime * 2.4) * .5 + .5);
  cEmis += vec3(1., .7, .32) * vState.g * (rim * .42 + scan * .12 + .015);
}
`;

/**
 * Low-power version: one generic window routine instead of sixteen facade types, no interiors or
 * scanned detail, and an analytic sky mirror because Lambert has no reflections.
 */
const CITY_SURFACE_LITE = /* glsl */ `
void citySurface(inout vec3 base){
  float kind = floor(vCity.x + .5);
  vec3 N = normalize(vWNor);
  cNor = N; cRough = .8; cMetal = 0.; cEmis = vec3(0.);
  float glow = uWindowGlow * uBuildingLights;
  float mirror = 0.;
  if (kind < 9.5 || kind == 16.) {
    vec4 frame = kind == 0. || kind > 6.5 && kind < 9.5 ? vec4(.05, .2, .95, .95)
      : kind == 2. ? vec4(.03, .3, .97, .84)
      : kind == 3. ? vec4(.3, .1, .7, .82)
      : kind == 5. ? vec4(.4, .28, .6, .7)
      : kind == 6. ? vec4(.06, .34, .94, .62) : vec4(.22, .25, .78, .8);
    vec2 cell = floor(vBay), f = vBay - cell;
    vec2 fw = fwidth(vBay);
    vec2 w = clamp(fw * .7, .005, .5);
    vec2 lo = smoothstep(frame.xy - w, frame.xy + w, f) * (1. - smoothstep(frame.zw - w, frame.zw + w, f));
    vec2 size = frame.zw - frame.xy;
    float pane = mix(lo.x * lo.y, size.x * size.y, smoothstep(.3, .95, max(fw.x, fw.y)));
    float h = h12(cell + vCity.y * 91.7);
    float on = kind == 7. ? 1. : step(1. - vState.b, h);
    bool tinted = kind == 0. || kind == 2. || kind == 8.;
    vec3 glass = tinted ? base * .7 + .04 : vec3(.12, .15, .18);
    base = mix(tinted ? base * .55 + .06 : base * .92, glass, pane);
    cEmis = lampTone(h) * on * pane * glow * glow * .85;
    mirror = pane * .55;
  } else if (kind == 11. || kind == 12. || kind == 20.) {
    mirror = .45;
  } else if (kind == 13.) {
    cEmis = base * max(uLampPower, uNight * .8) * 2.4 * max(vCity.w, .7);
  } else if (kind == 14.) {
    base *= .72 + .42 * smoothstep(-.6, .9, N.y);
  } else if (kind == 17.) {
    cEmis = vec3(1., .07, .04) * (.25 + uNight * 2.4);
  } else if (kind == 18. || kind == 22.) {
    cEmis = base * (glow * glow * 2.6 + .05);
  }
  if (mirror > 0.) {
    vec3 r = reflect(normalize(vWPos - cameraPosition), N);
    cEmis += (r.y < 0. ? uHorizon * .3 : mix(uHorizon, uZenith, min(r.y * 1.5, 1.))) * base * mirror;
  }
  base *= mix(.7, 1., smoothstep(-.1, 1.5, vWPos.y)) * (1. - .2 * uWet);
  base = mix(base, vec3(.83, .87, .93), smoothstep(.5, .85, N.y) * uSnow * .85);
  float recede = uFocus * (1. - min(vState.g, 1.));
  base *= 1. - recede * .22;
  cEmis += vec3(1., .7, .32) * vState.g * (.05 + .45 * pow(clamp(1. + dot(N, normalize(vWPos - cameraPosition)), 0., 1.), 2.));
}
`;

export type CityMaterialFlags = 'sway' | 'walk' | 'lite';

type SurfaceMaterial = THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;

/**
 * The city material: one PBR shader for all architecture, vehicles, trees and furniture.
 * `lite` swaps in Lambert lighting and drops interiors and scans for low-power presets.
 */
export function createCityMaterial(uniforms: CityUniforms, flags: CityMaterialFlags[] = []): SurfaceMaterial {
  const lite = flags.includes('lite');
  const mat = lite
    ? new THREE.MeshLambertMaterial({ vertexColors: true })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  mat.defines = { ...mat.defines };
  if (flags.includes('sway')) mat.defines.CITY_SWAY = '';
  if (flags.includes('walk')) mat.defines.CITY_WALK = '';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${CITY_VERTEX_PARS}`)
      .replace(
        '#include <color_vertex>',
        /* glsl */ `#include <color_vertex>
        #ifdef USE_INSTANCING_COLOR
          // Instance colours tint only paint, foliage and crystal surfaces.
          vColor.rgb = color.rgb * ((aCity.x > 18.5 && aCity.x < 19.5) || (aCity.x > 13.5 && aCity.x < 14.5) || (aCity.x > 17.5 && aCity.x < 18.5) ? instanceColor.rgb : vec3(1.));
        #endif`,
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${CITY_DISPLACE}`)
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
        vec4 cityWorld = vec4(transformed, 1.);
        vec3 cityNormal = normal;
        vCity = aCity;
        #ifdef USE_INSTANCING
          cityWorld = instanceMatrix * cityWorld;
          cityNormal = mat3(instanceMatrix) * cityNormal;
          vCity.y = fract(aCity.y + dot(instanceMatrix[3].xz, vec2(.173, .311)));
        #endif
        cityWorld = modelMatrix * cityWorld;
        vWPos = cityWorld.xyz;
        vWNor = normalize(mat3(modelMatrix) * cityNormal);
        vBay = uv;
        vState = cityState;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n#include <color_pars_fragment>\n${CITY_FRAGMENT_HEADER}${lite ? CITY_SURFACE_LITE : CITY_SURFACE_FULL}`)
      .replace('#include <packing>', '#include <packing>')
      .replace('#include <color_fragment>', '#include <color_fragment>\ncitySurface(diffuseColor.rgb);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(cRough, .045, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(cMetal, 0., 1.);')
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(cNor, 0.)).xyz);',
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += cEmis;')
      .replace('#include <opaque_fragment>', OUTPUT_GUARD)
      .replace('#include <fog_fragment>', '');
    // <color_pars_fragment> is hoisted above the surface code; drop the original include.
    const first = shader.fragmentShader.indexOf('#include <color_pars_fragment>') + 30;
    shader.fragmentShader =
      shader.fragmentShader.slice(0, first) +
      shader.fragmentShader.slice(first).replace('#include <color_pars_fragment>', '');
  };
  mat.customProgramCacheKey = () => `gitcity-surface-${flags.join('-')}`;
  return mat;
}

/** Shadow caster that follows the same growth, sway and walk displacement. */
export function createCityDepthMaterial(uniforms: CityUniforms, flags: CityMaterialFlags[] = []): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial();
  mat.defines = { ...mat.defines };
  if (flags.includes('sway')) mat.defines.CITY_SWAY = '';
  if (flags.includes('walk')) mat.defines.CITY_WALK = '';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aCity; uniform float uTime; uniform float uWind; uniform sampler2D uState;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${CITY_DISPLACE}`);
  };
  mat.customProgramCacheKey = () => `gitcity-depth-${flags.join('-')}`;
  return mat;
}

// ---------------------------------------------------------------------------------------------
// Terrain
// ---------------------------------------------------------------------------------------------

export interface TerrainUniforms extends Record<string, THREE.IUniform> {
  tDetail: THREE.IUniform<THREE.Texture | null>;
  tRegion: THREE.IUniform<THREE.Texture | null>;
  tPools: THREE.IUniform<THREE.Texture | null>;
  uDetailRect: THREE.IUniform<THREE.Vector4>;
  uRegionRect: THREE.IUniform<THREE.Vector4>;
  uAsphaltMap: THREE.IUniform<THREE.Texture | null>;
  uPaverMap: THREE.IUniform<THREE.Texture | null>;
  uGrassMap: THREE.IUniform<THREE.Texture | null>;
  uGrass: THREE.IUniform<THREE.Color>;
  uSoil: THREE.IUniform<THREE.Color>;
  uRock: THREE.IUniform<THREE.Color>;
  uSand: THREE.IUniform<THREE.Color>;
  uAsphalt: THREE.IUniform<THREE.Color>;
  uPaving: THREE.IUniform<THREE.Color>;
  uMarking: THREE.IUniform<THREE.Color>;
  uGridAccent: THREE.IUniform<THREE.Vector4>;
}

export function createTerrainUniforms(): TerrainUniforms {
  return {
    tDetail: { value: null },
    tRegion: { value: null },
    tPools: { value: null },
    uDetailRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uRegionRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uAsphaltMap: { value: null },
    uPaverMap: { value: null },
    uGrassMap: { value: null },
    uGrass: { value: new THREE.Color() },
    uSoil: { value: new THREE.Color() },
    uRock: { value: new THREE.Color() },
    uSand: { value: new THREE.Color() },
    uAsphalt: { value: new THREE.Color() },
    uPaving: { value: new THREE.Color() },
    uMarking: { value: new THREE.Color() },
    uGridAccent: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
}

export function createTerrainMaterial(city: CityUniforms, terrain: TerrainUniforms, lite = false): SurfaceMaterial {
  const mat = lite
    ? new THREE.MeshLambertMaterial()
    : new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  mat.defines = { ...mat.defines, ...(lite ? { CITY_LITE: '' } : {}) };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, city, terrain);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNor;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.)).xyz; vWNor = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
varying vec3 vWPos; varying vec3 vWNor;
uniform float uTime; uniform float uNight; uniform float uLampPower; uniform float uWet; uniform float uSnow; uniform float uBuildingLights;
uniform sampler2D tDetail, tRegion, tPools, uAsphaltMap, uPaverMap, uGrassMap;
uniform vec4 uDetailRect, uRegionRect, uGridAccent;
uniform vec3 uGrass, uSoil, uRock, uSand, uAsphalt, uPaving, uMarking;
${NOISE}
${HAZE_FUNCTION}
float gRough; vec3 gNor; vec3 gEmis;
vec2 rectUv(vec4 r, vec2 p){ return vec2((p.x - r.x) / r.z, 1. - (p.y - r.y) / r.w); }
float inside(vec2 uv){ vec2 e = smoothstep(vec2(0.), vec2(.004), uv) * smoothstep(vec2(0.), vec2(.004), 1. - uv); return e.x * e.y; }
void groundSurface(inout vec3 base){
  vec2 p = vWPos.xz;
  vec3 N = normalize(vWNor);
  vec2 duv = rectUv(uDetailRect, p), ruv = rectUv(uRegionRect, p);
  float useDetail = inside(duv);
  vec3 m = mix(texture2D(tRegion, ruv).rgb * inside(ruv), texture2D(tDetail, duv).rgb, useDetail);
  float dist = distance(vWPos, cameraPosition);
  float near = 1. - smoothstep(18., 80., dist);
  float road = smoothstep(.38, .62, m.r);
  float pave = smoothstep(.3, .55, m.g) * (1. - road);
  float plaza = smoothstep(.62, .8, m.g);
  float mark = smoothstep(.35, .65, m.b) * road;

  #ifdef CITY_LITE
    float tone = .72 + .5 * vnoise(p * .09);
    vec3 meadow = uGrass * tone * mix(1., .64, smoothstep(1., 12., vWPos.y));
    meadow = mix(meadow, uSand * .8, 1. - smoothstep(-.34, -.02, vWPos.y));
    base = mix(meadow, uPaving * mix(.94, 1.1, plaza), pave);
    base = mix(base, mix(uAsphalt * .95, uMarking * .8, mark), road);
    base = mix(base * (1. - .25 * uWet), vec3(.8, .85, .92), uSnow * .75 * (1. - road * .5));
    gNor = N; gRough = .9;
    vec3 glowPool = texture2D(tPools, duv).rgb * useDetail;
    gEmis = (base * 1.8 + .012) * glowPool * glowPool * max(uLampPower, uNight) * mix(2.6, 6.5, smoothstep(8., 70., dist));
    vec2 lg = abs(fract(p / 2.4 - .5) - .5) / fwidth(p / 2.4);
    gEmis += uGridAccent.rgb * (1. - min(min(lg.x, lg.y), 1.)) * (1. - smoothstep(50., 150., dist)) * (1. - road) * (1. - pave) * .3;
    return;
  #endif

  // Meadow: two scales of tonal variation plus mown texture near the camera.
  vec3 g1 = texture2D(uGrassMap, p * .23).rgb;
  vec3 g2 = texture2D(uGrassMap, p * .041 + .37).rgb;
  float patchy = fbm(p * .11);
  vec3 grass = mix(uGrass, uSoil, smoothstep(.5, .78, patchy) * .55);
  grass *= (.55 + .9 * mix(g2.b, g1.b, .3 + .4 * near)) * (.8 + .4 * fbm(p * .025 + 9.));
  float slope = 1. - N.y;
  float forest = smoothstep(1., 12., vWPos.y);
  grass = mix(grass, grass * vec3(.62, .66, .56), forest);
  grass = mix(grass, uRock * (.6 + .8 * g2.b), smoothstep(.3, .52, slope + (patchy - .5) * .2) * .8);
  float shore = 1. - smoothstep(-.34, -.02, vWPos.y);
  grass = mix(grass, uSand * (.55 + .5 * g1.b), shore);

  vec3 a = texture2D(uAsphaltMap, p * .55).rgb;
  float worn = fbm(p * .5 + 4.);
  vec3 asphalt = uAsphalt * (.62 + .5 * a.b + .32 * worn);
  asphalt = mix(asphalt, uMarking * .86, mark * (.72 + .28 * worn));

  vec3 s = texture2D(uPaverMap, p * mix(.62, .36, plaza)).rgb;
  float tileFade = 1. - smoothstep(40., 130., dist);
  vec3 paving = uPaving * mix(.94, 1.12, plaza) * (.62 + .76 * mix(.5, s.b, tileFade)) * (.86 + .28 * worn);

  base = mix(grass, paving, pave);
  base = mix(base, asphalt, road);
  // Kerb: pale granite edge with a dark gutter line, straight from the mask gradient.
  float edge = m.r * (1. - m.r) * 4.;
  base = mix(base, uPaving * 1.25, smoothstep(.45, 1., edge) * (1. - road) * near);
  base *= 1. - smoothstep(.3, 1., edge) * road * .4;

  vec2 bump = (g1.rg - .5) * 1.1 * (1. - pave) * (1. - road) + (s.rg - .5) * 1.3 * pave * tileFade + (a.rg - .5) * .7 * road;
  gNor = normalize(N + vec3(bump.x, 0., -bump.y) * mix(.25, 1., near));
  gRough = mix(mix(.97, .78, pave), .88, road);

  // Rain: darkened surface, glossy film and standing puddles in worn areas.
  float puddle = smoothstep(.5, .64, fbm(p * .33 + 21.)) * max(road, pave * .8);
  float film = uWet * mix(.35, 1., max(road, pave));
  base *= 1. - film * .42;
  gRough = mix(gRough, mix(.34, .05, puddle), film);
  vec2 rc = p * 3.; vec2 ri = floor(rc); vec2 rf = fract(rc) - .5 - (h22(ri) - .5) * .5;
  float age = fract(uTime * 1.3 + h12(ri)); float ring = sin((length(rf) - age * .4) * 40.) * exp(-abs(length(rf) - age * .4) * 24.) * (1. - age);
  vec3 wetN = normalize(vec3(rf.x * ring * 1.4, 1., rf.y * ring * 1.4));
  gNor = normalize(mix(gNor, wetN, film * max(puddle, road * .75) * smoothstep(.8, 1., N.y)));

  float drift = uSnow * smoothstep(.25, .7, fbm(p * .4 + 3.) + .42 - road * .3) * smoothstep(.55, .8, N.y);
  base = mix(base, vec3(.8, .85, .92) * (.86 + .22 * g1.b), drift);
  gRough = mix(gRough, .9, drift);

  // Baked street-light pools (one texture instead of hundreds of point lights).
  vec3 pool = texture2D(tPools, duv).rgb * useDetail;
  gEmis = (base * 1.8 + .012) * pool * pool * max(uLampPower, uNight) * mix(2.6, 6.5, smoothstep(8., 70., dist));
  gEmis += uMarking * mark * uGridAccent.w * .5;
  vec2 gl = abs(fract(p / 2.4 - .5) - .5) / fwidth(p / 2.4);
  float grid = (1. - min(min(gl.x, gl.y), 1.)) * (1. - smoothstep(50., 150., dist)) * (1. - road) * (1. - pave);
  gEmis += uGridAccent.rgb * grid * .3;
}`,
      )
      .replace('#include <color_fragment>', 'groundSurface(diffuseColor.rgb);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(gNor, 0.)).xyz);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gEmis;')
      .replace('#include <opaque_fragment>', OUTPUT_GUARD)
      .replace('#include <fog_fragment>', '');
  };
  mat.customProgramCacheKey = () => `gitcity-terrain-${lite}`;
  return mat;
}

// ---------------------------------------------------------------------------------------------
// Sky & water
// ---------------------------------------------------------------------------------------------

const SKY_FUNCTION = /* glsl */ `
uniform vec3 uZenith; uniform vec3 uHorizon;
vec3 skyGradient(vec3 d){
  float h = clamp(d.y, 0., 1.);
  vec3 c = mix(uHorizon, uZenith, 1. - pow(1. - h, 3.2));
  float s = max(dot(d, uSunDir), 0.);
  c += uSunColor * (pow(s, 5.) * .1 + pow(s, 48.) * .22) * (1. - h * .4);
  return c;
}
`;

export function createSkyMaterial(uniforms: CityUniforms, variant: 'view' | 'environment', lite = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: `gitcity-sky-${variant}`,
    side: THREE.BackSide,
    depthWrite: false,
    defines: { ...(variant === 'environment' ? { SKY_ENVIRONMENT: '' } : {}), ...(lite ? { CITY_LITE: '' } : {}) },
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){
        vDir = position;
        gl_Position = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.);
        #ifndef SKY_ENVIRONMENT
          gl_Position.z = gl_Position.w * .99999;
        #endif
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform float uTime, uStars, uCloudCover, uNight;
      uniform vec3 uSunDir, uSunColor, uHaze;
      ${NOISE}
      ${SKY_FUNCTION}
      void main(){
        vec3 d = normalize(vDir);
        vec3 col = skyGradient(d);
        #ifndef SKY_ENVIRONMENT
          // Stars twinkle individually; the Milky Way is a faint noise band.
          if (uStars > .01 && d.y > 0.) {
            vec2 sp = d.xz / (d.y + .35) * 46.;
            vec2 id = floor(sp); vec2 o = h22(id) - .5;
            float mag = h12(id + 5.);
            float tw = .7 + .3 * sin(uTime * (1. + mag * 3.) + mag * 40.);
            float star = smoothstep(.075, .0, length(fract(sp) - .5 - o * .7)) * step(.8, mag) * tw;
            float band = smoothstep(.45, .0, abs(d.x * .6 + d.z * .5 - .1)) * fbm(d.xz * 5.) * .05;
            col += (vec3(.85, .92, 1.) * star * 1.3 + vec3(.5, .55, .8) * band) * uStars * smoothstep(.02, .3, d.y);
          }
          float s = dot(d, uSunDir);
          float disc = mix(smoothstep(.99955, .99985, s) * 26., smoothstep(.99965, .9998, s) * 2.4, uNight);
          col += uSunColor * disc;
        #endif
        // Two drifting cloud decks lit from the sun side.
        if (d.y > .005) {
          vec2 cp = d.xz / (d.y + .16);
          vec2 drift = vec2(uTime * .006, uTime * .0025);
          #ifdef CITY_LITE
            float n = fbm(cp * 1.7 + drift);
          #else
            float n = fbm(cp * 1.35 + drift) * .68 + fbm(cp * 4.2 - drift * 1.7) * .32;
          #endif
          float cover = smoothstep(.68 - uCloudCover * .4, .96 - uCloudCover * .3, n);
          #ifdef CITY_LITE
            float lit = clamp(n * 1.2, 0., 1.);
          #else
          float lit = clamp((n - fbm(cp * 1.35 + drift + uSunDir.xz * .11)) * 3.2 + .62, 0., 1.);
          #endif
          vec3 shade = mix(uHorizon * .74, uHorizon + uSunColor * .34, lit);
          col = mix(col, shade, cover * smoothstep(.005, .2, d.y) * .82);
        }
        col = mix(uHaze, col, smoothstep(-.02, .13, d.y));
        #ifdef SKY_ENVIRONMENT
          if (d.y < 0.) col = mix(uHaze * .5, uHaze * .16, smoothstep(0., -.4, d.y));
        #endif
        gl_FragColor = vec4(col, 1.);
        #ifndef SKY_ENVIRONMENT
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        #endif
      }`,
  });
}

/**
 * Animated water. With `reflective` the shader is handed to three's planar Reflector, otherwise it
 * reflects the analytic sky, which costs a fraction and suits the lighter quality presets.
 */
export function createWaterShader(reflective: boolean, lite = false) {
  return {
    name: reflective ? 'gitcity-water-reflective' : 'gitcity-water',
    uniforms: {
      color: { value: new THREE.Color() },
      tDiffuse: { value: null as THREE.Texture | null },
      textureMatrix: { value: new THREE.Matrix4() },
      uDeep: { value: new THREE.Color('#0f3a4a') },
      uTime: { value: 0 },
      uNight: { value: 0 },
      uWet: { value: 0 },
      uWind: { value: 1 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color() },
      uHaze: { value: new THREE.Color() },
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uFogDensity: { value: 0.002 },
    },
    vertexShader: /* glsl */ `
      uniform mat4 textureMatrix; varying vec4 vProj; varying vec3 vWPos;
      void main(){
        vProj = textureMatrix * vec4(position, 1.);
        vWPos = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWPos, 1.);
      }`,
    fragmentShader: /* glsl */ `
      ${reflective ? '#define REFLECTIVE' : ''}
      uniform sampler2D tDiffuse; uniform vec3 color, uDeep; uniform float uTime, uNight, uWet, uWind;
      varying vec4 vProj; varying vec3 vWPos;
      ${NOISE}
      ${HAZE_FUNCTION}
      ${SKY_FUNCTION}
      vec2 swell(vec2 p){
        vec2 g = vec2(0.); float a = 1.; float t = uTime * .9;
        for (int i = 0; i < ${lite ? 1 : 4}; i++) {
          vec2 q = p + vec2(t * .35, t * .22) * (i % 2 == 0 ? 1. : -.8);
          float e = .14;
          float n = vnoise(q);
          g += vec2(vnoise(q + vec2(e, 0.)) - n, vnoise(q + vec2(0., e)) - n) / e * a;
          p = mat2(.8, .6, -.6, .8) * p * 2.1; a *= .55;
        }
        return g;
      }
      void main(){
        vec3 view = cameraPosition - vWPos;
        float dist = length(view); view /= dist;
        float calm = 1. / (1. + dist * .012);
        vec2 g = swell(vWPos.xz * .52) * .085 * uWind * calm;
        vec3 n = normalize(vec3(-g.x, 1., -g.y));
        float fres = .02 + .98 * pow(clamp(1. - dot(n, view), 0., 1.), 5.);
        vec3 r = reflect(-view, n); r.y = abs(r.y);
        #ifdef REFLECTIVE
          vec4 pr = vProj; pr.xy += g * vec2(.5, 1.5) * pr.w * .42;
          // Vertical smear keeps skyline lights as long, broken columns.
          vec3 refl = texture2DProj(tDiffuse, pr).rgb * .5;
          refl += texture2DProj(tDiffuse, pr + vec4(0., .008 * pr.w, 0., 0.)).rgb * .28;
          refl += texture2DProj(tDiffuse, pr - vec4(0., .013 * pr.w, 0., 0.)).rgb * .22;
        #else
          vec3 refl = skyGradient(r);
        #endif
        float light = dot(uHorizon, vec3(.3333)) + .02;
        vec3 body = uDeep * (light * 1.15 + max(uSunDir.y, 0.) * dot(uSunColor, vec3(.3333)) * .3);
        body += color * light * .16 * smoothstep(-.1, .2, g.x + g.y);
        vec3 c = mix(body, refl, clamp(fres * 1.15 + .05 + uNight * .3, 0., 1.));
        vec3 hv = normalize(view + uSunDir);
        float spec = pow(max(dot(n, hv), 0.), mix(420., 160., 1. - calm));
        c += uSunColor * spec * 2.6 * (1. - uWet * .8);
        c = clamp(c, 0., 16.);
        gl_FragColor = vec4(applyHaze(c, vWPos), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
}

/** GPU-animated precipitation: streaks for rain, sprites for snow, petals and night sparkles. */
export function createPrecipitationMaterial(kind: 'rain' | 'snow' | 'petals' | 'stars', uniforms: CityUniforms, amount: THREE.IUniform<number>): THREE.ShaderMaterial {
  const mode = { rain: 0, snow: 1, petals: 2, stars: 3 }[kind];
  return new THREE.ShaderMaterial({
    name: `gitcity-${kind}`,
    transparent: true,
    depthWrite: false,
    blending: kind === 'stars' ? THREE.AdditiveBlending : THREE.NormalBlending,
    defines: { MODE: mode },
    uniforms: { ...uniforms, uAmount: amount, uCenter: { value: new THREE.Vector3() }, uSpan: { value: new THREE.Vector3(90, 46, 90) }, uPixel: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed; attribute float aEnd;
      uniform float uTime, uWind, uPixel; uniform vec3 uCenter, uSpan;
      varying float vFade; varying float vSpin; varying float vSeed;
      void main(){
        float t = uTime;
        vec3 p = aSeed * uSpan;
        #if MODE == 0
          float speed = 26. + aSeed.x * 8.;
          p.y -= t * speed; p.x += t * 2.4 * uWind;
        #elif MODE == 1
          p.y -= t * (2.2 + aSeed.x * 1.6);
          p.x += sin(t * .7 + aSeed.z * 40.) * 1.2 + t * .7 * uWind; p.z += cos(t * .6 + aSeed.x * 40.) * 1.1;
        #elif MODE == 2
          p.y -= t * (1.2 + aSeed.x * .9);
          p.x += sin(t * .9 + aSeed.z * 50.) * 1.8 + t * 1.5 * uWind; p.z += cos(t * .8 + aSeed.x * 50.) * 1.4;
        #else
          p.y += sin(t * .3 + aSeed.x * 30.) * 1.5; p.x += sin(t * .2 + aSeed.z * 30.) * 2.;
        #endif
        // Wrap the volume around the camera focus so density never runs out.
        p.xz = mod(p.xz - uCenter.xz + uSpan.xz * .5, uSpan.xz) + uCenter.xz - uSpan.xz * .5;
        p.y = mod(p.y, uSpan.y) + max(0., uCenter.y - uSpan.y * .5);
        #if MODE == 0
          p += vec3(-.09 * uWind, 1., 0.) * aEnd * .85;
        #endif
        vec4 mv = viewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        float d = -mv.z;
        vFade = smoothstep(1., 5., d) * (1. - smoothstep(70., 130., d)) * (1. - aEnd * .8);
        vSeed = aSeed.x; vSpin = aSeed.z * 6.28 + t * (1. + aSeed.x * 2.);
        #if MODE == 1
          gl_PointSize = clamp(uPixel * (62. + aSeed.x * 60.) / d, 1.5, 14.);
        #elif MODE == 2
          gl_PointSize = clamp(uPixel * (130. + aSeed.x * 60.) / d, 2., 22.);
        #else
          gl_PointSize = clamp(uPixel * (60. + aSeed.x * 70.) / d, 1.5, 9.);
        #endif
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHorizon; uniform vec3 uSunColor; uniform float uAmount, uTime, uNight, uLampPower;
      varying float vFade; varying float vSpin; varying float vSeed;
      void main(){
        vec3 light = uHorizon * .9 + uSunColor * .22 + vec3(.05, .045, .035) * uLampPower;
        #if MODE == 0
          gl_FragColor = vec4(light + .05, .3 * vFade * uAmount);
        #else
          vec2 q = gl_PointCoord - .5;
          #if MODE == 1
            float a = smoothstep(.5, .12, length(q));
            gl_FragColor = vec4(light + .12, a * .85 * vFade * uAmount);
          #elif MODE == 2
            float c = cos(vSpin), s = sin(vSpin); q = mat2(c, s, -s, c) * q;
            q.x *= 1.3 + 1.1 * abs(sin(vSpin * .7));
            float a = smoothstep(.42, .34, length(q) + .16 * q.y);
            if (a < .05) discard;
            gl_FragColor = vec4(mix(vec3(.95, .42, .58), vec3(1., .74, .82), vSeed) * (light * 1.1 + .16), a * vFade * uAmount);
          #else
            float a = smoothstep(.5, .0, length(q)); a *= a * (.5 + .5 * sin(uTime * 2. + vSeed * 60.));
            gl_FragColor = vec4(vec3(.7, .85, 1.) * 1.1, a * vFade * uAmount);
          #endif
        #endif
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
