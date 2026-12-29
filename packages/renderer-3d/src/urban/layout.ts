import type { CityModel } from '@gitcity/shared-types';
import {
  clamp,
  distanceToRect,
  expandRect,
  fbm,
  offsetPath,
  pathLength,
  rectsOverlap,
  samplePath,
  seededRandom,
  smoothPath,
  smoothstep,
  type Rect,
  type Vec2,
  type Vec3,
} from './math.js';

/**
 * Derives a complete, believable urban plan (streets, blocks, waterfront, greenery, traffic lanes)
 * around the buildings produced by the city engine.
 *
 * The plan never moves, resizes or re-colours a repository building. Everything added here is
 * scenery: it is not clickable, carries no GitHub identity and no language colour. Infill between
 * repositories always stays lower than its neighbours; taller blocks only appear in the backdrop.
 */

export type StreetKind = 'boulevard' | 'avenue' | 'local' | 'bridge';

export interface StreetPath {
  id: string;
  kind: StreetKind;
  points: Vec2[];
  width: number;
  closed: boolean;
}

export interface SceneryLot {
  x: number;
  z: number;
  /** Uniform footprint size of the lot in world units. */
  size: number;
  /** Desired building height. */
  height: number;
  /** Quarter turns. */
  turn: number;
  seed: number;
}

export type TreeRole = 'street' | 'park' | 'forest';

export interface TreeSpot extends Vec3 {
  scale: number;
  role: TreeRole;
  seed: number;
}

export interface LampSpot extends Vec2 {
  yaw: number;
}

export interface TrafficLane {
  points: Vec3[];
  speed: number;
  kind: 'boulevard' | 'avenue' | 'local' | 'bridge';
}

export interface BridgeSpec {
  z: number;
  x1: number;
  x2: number;
  width: number;
  deckHeight: number;
}

export interface CoastSpec {
  /** Mean z of the southern shoreline; water lies beyond it. */
  seaZ: number;
  /** River centre x at z = 0. */
  riverX: number;
  riverHalfWidth: number;
}

export interface UrbanLayout {
  /** Centre line rectangle of the orbital boulevard that encloses every repository building. */
  core: Rect;
  coreRadius: number;
  coast: CoastSpec | null;
  bridge: BridgeSpec | null;
  roundabout: { radius: number; width: number } | null;
  streets: StreetPath[];
  parkRect: Rect | null;
  /** Paved lots under repository buildings. */
  repoPads: Rect[];
  districtPads: Rect[];
  infill: SceneryLot[];
  skyline: SceneryLot[];
  trees: TreeSpot[];
  lamps: LampSpot[];
  benches: LampSpot[];
  lanes: TrafficLane[];
  walkways: Vec2[][];
  shorelines: Vec2[][];
  turbines: Vec3[];
  lighthouse: Vec3 | null;
  /** Square area covered by the high-resolution street texture. */
  detailRect: Rect;
  /** Square area covered by the low-resolution surroundings texture. */
  regionRect: Rect;
  heightAt: (x: number, z: number) => number;
  /** Signed distance to the closest shoreline; negative values are water. */
  shoreDistance: (x: number, z: number) => number;
}

export interface UrbanLayoutOptions {
  water: boolean;
  /** 0..1 multiplier for scenery density, driven by the quality preset. */
  density?: number;
}

const BOULEVARD_WIDTH = 2.7;
const AVENUE_WIDTH = 1.8;
const LOCAL_WIDTH = 1.5;
const BLOCK_PITCH = 11;
const CORNER_RADIUS = 6;
export const WATER_LEVEL = -0.62;

const SEA_WOBBLE = (x: number): number =>
  Math.sin(x * 0.045 + 0.6) * 1.5 + Math.sin(x * 0.13) * 0.5;
const RIVER_MEANDER = (z: number): number => {
  const up = Math.max(0, -z - 10);
  return Math.sin(z * 0.035) * 1.2 + 1.2 + up * up * 0.0022;
};

export function shoreDistanceFor(coast: CoastSpec | null, x: number, z: number): number {
  if (!coast) return 1e3;
  const sea = coast.seaZ + SEA_WOBBLE(x) - z;
  const river = Math.abs(x - (coast.riverX + RIVER_MEANDER(z))) - coast.riverHalfWidth;
  return Math.min(sea, river);
}

function roundedRectPath(r: Rect, radius: number): Vec2[] {
  const pts: Vec2[] = [];
  const corner = (cx: number, cz: number, from: number): void => {
    for (let i = 0; i <= 8; i += 1) {
      const a = from + (i / 8) * (Math.PI / 2);
      pts.push({ x: cx + Math.cos(a) * radius, z: cz + Math.sin(a) * radius });
    }
  };
  corner(r.maxX - radius, r.maxZ - radius, 0);
  corner(r.minX + radius, r.maxZ - radius, Math.PI / 2);
  corner(r.minX + radius, r.minZ + radius, Math.PI);
  corner(r.maxX - radius, r.minZ + radius, Math.PI * 1.5);
  // Subdivide the straights so projections and offsets stay accurate.
  const out: Vec2[] = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]!;
    const steps = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 2));
    for (let s = 0; s < steps; s += 1) {
      out.push({ x: a.x + ((b.x - a.x) * s) / steps, z: a.z + ((b.z - a.z) * s) / steps });
    }
  });
  return out;
}

/** Uniform hash grid over sampled street points for quick "am I on a road?" checks. */
class StreetIndex {
  private readonly cells = new Map<string, Array<Vec2 & { half: number }>>();
  private static readonly SIZE = 4;

  add(street: StreetPath): void {
    for (const p of samplePath(street.points, 0.6, street.closed)) {
      const key = `${Math.floor(p.x / StreetIndex.SIZE)}:${Math.floor(p.z / StreetIndex.SIZE)}`;
      const list = this.cells.get(key);
      const entry = { x: p.x, z: p.z, half: street.width / 2 };
      if (list) list.push(entry);
      else this.cells.set(key, [entry]);
    }
  }

  /** Clearance from the kerb, capped at 4 units. */
  clearance(x: number, z: number): number {
    const cx = Math.floor(x / StreetIndex.SIZE);
    const cz = Math.floor(z / StreetIndex.SIZE);
    let best = StreetIndex.SIZE;
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        for (const p of this.cells.get(`${cx + i}:${cz + j}`) ?? []) {
          best = Math.min(best, Math.hypot(p.x - x, p.z - z) - p.half);
        }
      }
    }
    return best;
  }
}

/** Grid A* that threads an avenue between building footprints. */
function routeAvenue(start: Vec2, goal: Vec2, bounds: Rect, obstacles: Rect[]): Vec2[] | null {
  const step = 0.8;
  const clearance = AVENUE_WIDTH / 2 + 0.55;
  const cols = Math.ceil((bounds.maxX - bounds.minX) / step) + 1;
  const rows = Math.ceil((bounds.maxZ - bounds.minZ) / step) + 1;
  const penalty = new Float32Array(cols * rows);
  for (const o of obstacles) {
    const reach = clearance + 1.4;
    const i0 = Math.max(0, Math.floor((o.minX - reach - bounds.minX) / step));
    const i1 = Math.min(cols - 1, Math.ceil((o.maxX + reach - bounds.minX) / step));
    const j0 = Math.max(0, Math.floor((o.minZ - reach - bounds.minZ) / step));
    const j1 = Math.min(rows - 1, Math.ceil((o.maxZ + reach - bounds.minZ) / step));
    for (let j = j0; j <= j1; j += 1) {
      for (let i = i0; i <= i1; i += 1) {
        const d = distanceToRect(o, bounds.minX + i * step, bounds.minZ + j * step);
        const k = j * cols + i;
        if (d < clearance) penalty[k] = Infinity;
        else if (d < reach) penalty[k] = Math.max(penalty[k]!, (reach - d) * 1.2);
      }
    }
  }
  const toCell = (p: Vec2): [number, number] => [
    clamp(Math.round((p.x - bounds.minX) / step), 0, cols - 1),
    clamp(Math.round((p.z - bounds.minZ) / step), 0, rows - 1),
  ];
  const [si, sj] = toCell(start);
  const [gi, gj] = toCell(goal);
  const startK = sj * cols + si;
  const goalK = gj * cols + gi;
  if (penalty[startK] === Infinity || penalty[goalK] === Infinity) return null;

  const cost = new Float32Array(cols * rows).fill(Infinity);
  const from = new Int32Array(cols * rows).fill(-1);
  // Bucket queue: costs are small and bounded, so this beats a heap without extra code.
  const buckets: number[][] = [];
  const push = (k: number, f: number): void => {
    const b = Math.floor(f * 2);
    (buckets[b] ??= []).push(k);
  };
  cost[startK] = 0;
  push(startK, Math.hypot(gi - si, gj - sj));
  for (let b = 0; b < buckets.length; b += 1) {
    const bucket = buckets[b];
    if (!bucket) continue;
    while (bucket.length > 0) {
      const k = bucket.pop()!;
      if (k === goalK) {
        b = buckets.length;
        break;
      }
      const ci = k % cols;
      const cj = (k - ci) / cols;
      for (let dj = -1; dj <= 1; dj += 1) {
        for (let di = -1; di <= 1; di += 1) {
          if (!di && !dj) continue;
          const ni = ci + di;
          const nj = cj + dj;
          if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
          const nk = nj * cols + ni;
          const p = penalty[nk]!;
          if (p === Infinity) continue;
          const c = cost[k]! + Math.hypot(di, dj) + p;
          if (c < cost[nk]! - 1e-4) {
            cost[nk] = c;
            from[nk] = k;
            push(nk, c + Math.hypot(gi - ni, gj - nj));
          }
        }
      }
    }
  }
  if (cost[goalK] === Infinity) return null;

  const raw: Vec2[] = [];
  for (let k = goalK; k !== -1; k = from[k]!) {
    const i = k % cols;
    raw.push({ x: bounds.minX + i * step, z: bounds.minZ + ((k - i) / cols) * step });
  }
  raw.reverse();
  raw[0] = start;
  raw[raw.length - 1] = goal;

  // String pulling: drop way-points that can be skipped without touching a building.
  const visible = (a: Vec2, b: Vec2): boolean => {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5);
    for (let s = 0; s <= n; s += 1) {
      const x = a.x + ((b.x - a.x) * s) / n;
      const z = a.z + ((b.z - a.z) * s) / n;
      for (const o of obstacles) if (distanceToRect(o, x, z) < clearance) return false;
    }
    return true;
  };
  const pulled: Vec2[] = [raw[0]!];
  let i = 0;
  while (i < raw.length - 1) {
    let j = raw.length - 1;
    while (j > i + 1 && !visible(raw[i]!, raw[j]!)) j -= 1;
    pulled.push(raw[j]!);
    i = j;
  }
  // Cut corners gently: re-insert points next to each bend so smoothing stays local.
  const dense: Vec2[] = [];
  pulled.forEach((p, idx) => {
    const prev = pulled[idx - 1];
    const next = pulled[idx + 1];
    if (!prev || !next) {
      dense.push(p);
      return;
    }
    const near = (q: Vec2): Vec2 => {
      const len = Math.hypot(q.x - p.x, q.z - p.z);
      const t = Math.min(0.45, 1.8 / len);
      return { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t };
    };
    dense.push(near(prev), p, near(next));
  });
  return smoothPath(dense, 2);
}

function nearestIndex(points: Vec2[], p: Vec2): number {
  let best = 0;
  let bestD = Infinity;
  points.forEach((q, i) => {
    const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

const flat = (points: Vec2[], y = 0): Vec3[] => points.map((p) => ({ x: p.x, y, z: p.z }));

export function bridgeDeckHeight(bridge: BridgeSpec, x: number): number {
  const t = clamp((x - bridge.x1) / (bridge.x2 - bridge.x1), 0, 1);
  return Math.pow(Math.sin(t * Math.PI), 0.7) * bridge.deckHeight;
}

export function buildUrbanLayout(city: CityModel, options: UrbanLayoutOptions): UrbanLayout {
  const density = options.density ?? 1;
  const rng = seededRandom(`${city.seed}:urban`);
  // Separate stream: planting density may change with quality without moving a single building.
  const leaf = seededRandom(`${city.seed}:planting`);
  const footprints: Rect[] = city.buildings.map((b) => ({
    minX: b.position.x - b.footprint.width / 2,
    maxX: b.position.x + b.footprint.width / 2,
    minZ: b.position.z - b.footprint.depth / 2,
    maxZ: b.position.z + b.footprint.depth / 2,
  }));

  // --- 1. Orbital boulevard -------------------------------------------------------------------
  const occupied = footprints.reduce<Rect>(
    (r, f) => ({
      minX: Math.min(r.minX, f.minX),
      maxX: Math.max(r.maxX, f.maxX),
      minZ: Math.min(r.minZ, f.minZ),
      maxZ: Math.max(r.maxZ, f.maxZ),
    }),
    { minX: -16, maxX: 16, minZ: -16, maxZ: 16 },
  );
  const core = expandRect(occupied, 4.2);
  const coreRadius = Math.hypot(core.maxX - core.minX, core.maxZ - core.minZ) / 2;
  const boulevardPath = roundedRectPath(core, CORNER_RADIUS);
  const streets: StreetPath[] = [
    { id: 'boulevard', kind: 'boulevard', points: boulevardPath, width: BOULEVARD_WIDTH, closed: true },
  ];

  const park = city.calendarPark;
  const calendar = park.available && park.tiles.length > 0;
  const parkWidth = calendar ? Math.max(24, park.width) : 24;
  const parkRect: Rect = {
    minX: park.origin.x - 3.2,
    maxX: park.origin.x + parkWidth + 2.4,
    minZ: park.origin.z - 3.2,
    maxZ: park.origin.z + Math.max(7, park.depth) + 2.4,
  };

  // --- 2. Waterfront --------------------------------------------------------------------------
  const coast: CoastSpec | null = options.water
    ? {
        seaZ: parkRect.maxZ + 6.5,
        riverHalfWidth: 8,
        riverX: Math.max(core.maxX + 6.5, parkRect.maxX + 3) + 8,
      }
    : null;
  const shoreDistance = (x: number, z: number): number => shoreDistanceFor(coast, x, z);

  const heightAt = (x: number, z: number): number => {
    const s = shoreDistance(x, z);
    if (s < 0.9) return -0.35 - smoothstep(0.9, -4.5, s) * 3.4;
    const out = distanceToRect(core, x, z);
    const rise = smoothstep(64, 190, out);
    if (rise <= 0) return 0;
    // Keep the camera side (+x / +z) low so hills frame the skyline instead of hiding it.
    const len = Math.hypot(x, z) || 1;
    const facing = (x * 0.62 + z * 0.78) / len;
    const side = 1 - 0.86 * smoothstep(-0.1, 0.65, facing);
    const ridge = fbm(x * 0.014 + 11.3, z * 0.014 - 4.1, 5);
    return rise * side * smoothstep(4, 40, s) * (3 + Math.pow(ridge, 1.6) * 44);
  };

  // --- 3. Roundabout + avenues ----------------------------------------------------------------
  let roundabout: UrbanLayout['roundabout'] = null;
  for (const radius of [11, 10.2]) {
    const outer = radius + 1.9;
    if (footprints.every((f) => distanceToRect(f, 0, 0) > outer)) {
      roundabout = { radius, width: 1.9 };
      break;
    }
  }
  const avenues: Array<{ angle: number; street: StreetPath }> = [];
  const ringRadius = roundabout?.radius ?? 0;
  if (roundabout) {
    streets.push({
      id: 'roundabout',
      kind: 'avenue',
      width: roundabout.width,
      closed: true,
      points: Array.from({ length: 48 }, (_, i) => {
        const a = (i / 48) * Math.PI * 2;
        return { x: Math.cos(a) * ringRadius, z: Math.sin(a) * ringRadius };
      }),
    });
  }
  {
    const routes = city.roads.filter((r) => r.kind !== 'park_path').slice(0, 14);
    for (const road of routes) {
      const angle = Math.atan2(road.z2, road.x2);
      if (avenues.some((a) => Math.abs(Math.atan2(Math.sin(a.angle - angle), Math.cos(a.angle - angle))) < 0.34)) {
        continue;
      }
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      // Aim slightly past the district centre so the avenue runs alongside its buildings.
      const reach = Math.min(
        dx > 0 ? core.maxX / dx : dx < 0 ? core.minX / dx : Infinity,
        dz > 0 ? core.maxZ / dz : dz < 0 ? core.minZ / dz : Infinity,
      );
      const goalRaw = { x: dx * reach, z: dz * reach };
      const goal = {
        x: clamp(goalRaw.x, core.minX + (Math.abs(goalRaw.z - core.maxZ) < 0.1 || Math.abs(goalRaw.z - core.minZ) < 0.1 ? 9 : 0), core.maxX - (Math.abs(goalRaw.z - core.maxZ) < 0.1 || Math.abs(goalRaw.z - core.minZ) < 0.1 ? 9 : 0)),
        z: clamp(goalRaw.z, core.minZ + (Math.abs(goalRaw.x - core.maxX) < 0.1 || Math.abs(goalRaw.x - core.minX) < 0.1 ? 9 : 0), core.maxZ - (Math.abs(goalRaw.x - core.maxX) < 0.1 || Math.abs(goalRaw.x - core.minX) < 0.1 ? 9 : 0)),
      };
      // Dense cities have no room for a roundabout: avenues then begin at the plaza's edge.
      let from = ringRadius || 8.4;
      const blocked = (r: number): boolean =>
        footprints.some((f) => distanceToRect(f, dx * r, dz * r) < AVENUE_WIDTH / 2 + 0.6);
      while (!roundabout && from < reach * 0.6 && blocked(from)) from += 0.8;
      const start = { x: dx * from, z: dz * from };
      const obstacles = [...footprints, { minX: -6.6, maxX: 6.6, minZ: -6.6, maxZ: 6.6 }];
      const points = routeAvenue(start, goal, core, obstacles);
      if (!points) continue;
      const street: StreetPath = {
        id: `avenue-${road.id}`,
        kind: 'avenue',
        points,
        width: AVENUE_WIDTH,
        closed: false,
      };
      avenues.push({ angle, street });
      streets.push(street);
    }
    avenues.sort((a, b) => a.angle - b.angle);
  }

  // --- 4. Surrounding blocks ------------------------------------------------------------------
  const gridLines = (min: number, max: number, reach: number): number[] => {
    const lines: number[] = [];
    const before = Math.floor(reach / BLOCK_PITCH);
    for (let i = before; i >= 1; i -= 1) lines.push(min - i * BLOCK_PITCH);
    const inner = Math.max(1, Math.round((max - min) / BLOCK_PITCH));
    for (let i = 0; i <= inner; i += 1) lines.push(min + ((max - min) * i) / inner);
    for (let i = 1; i <= before; i += 1) lines.push(max + i * BLOCK_PITCH);
    return lines;
  };
  const xs = gridLines(core.minX, core.maxX, 66);
  const zs = gridLines(core.minZ, core.maxZ, 66);
  const cells = new Map<string, Rect>();
  const cellAllowed = (r: Rect): boolean => {
    const cx = (r.minX + r.maxX) / 2;
    const cz = (r.minZ + r.maxZ) / 2;
    if (cx > core.minX && cx < core.maxX && cz > core.minZ && cz < core.maxZ) return false;
    if (rectsOverlap(r, parkRect, 0.5)) return false;
    for (const [x, z] of [
      [r.minX, r.minZ],
      [r.maxX, r.minZ],
      [r.minX, r.maxZ],
      [r.maxX, r.maxZ],
      [cx, cz],
    ] as const) {
      if (shoreDistance(x, z) < 3.4) return false;
    }
    const out = distanceToRect(core, cx, cz);
    if (out > 58) return false;
    const farBank = coast !== null && cx > coast.riverX;
    const camSide = !coast && cz > core.maxZ;
    const falloff = smoothstep(18, 62, out);
    const chance = farBank ? 0.55 : camSide ? 0.35 : 1.05 - falloff * 0.8;
    return fbm(cx * 0.05 + 3, cz * 0.05, 2) * 0.55 + rng() * 0.45 < chance * 0.75;
  };
  for (let i = 0; i < xs.length - 1; i += 1) {
    for (let j = 0; j < zs.length - 1; j += 1) {
      const r: Rect = { minX: xs[i]!, maxX: xs[i + 1]!, minZ: zs[j]!, maxZ: zs[j + 1]! };
      if (cellAllowed(r)) cells.set(`${i}:${j}`, r);
    }
  }
  const onCore = (x: number, z: number): boolean =>
    x > core.minX - 0.01 && x < core.maxX + 0.01 && z > core.minZ - 0.01 && z < core.maxZ + 0.01;
  const addLocal = (id: string, a: Vec2, b: Vec2): void => {
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    if (onCore(mx, mz)) return;
    // Streets that meet a rounded boulevard corner are extended to its tangent point.
    const reachIn = (p: Vec2, q: Vec2): Vec2 => {
      const corner =
        (Math.abs(p.x - core.minX) < 0.1 || Math.abs(p.x - core.maxX) < 0.1) &&
        (Math.abs(p.z - core.minZ) < 0.1 || Math.abs(p.z - core.maxZ) < 0.1);
      if (!corner) return p;
      const len = Math.hypot(p.x - q.x, p.z - q.z);
      return {
        x: p.x + ((p.x - q.x) / len) * CORNER_RADIUS,
        z: p.z + ((p.z - q.z) / len) * CORNER_RADIUS,
      };
    };
    streets.push({
      id,
      kind: 'local',
      width: LOCAL_WIDTH,
      closed: false,
      points: [reachIn(a, b), reachIn(b, a)],
    });
  };
  for (let i = 0; i < xs.length; i += 1) {
    for (let j = 0; j < zs.length; j += 1) {
      if (j < zs.length - 1 && (cells.has(`${i}:${j}`) || cells.has(`${i - 1}:${j}`))) {
        addLocal(`v${i}-${j}`, { x: xs[i]!, z: zs[j]! }, { x: xs[i]!, z: zs[j + 1]! });
      }
      if (i < xs.length - 1 && (cells.has(`${i}:${j}`) || cells.has(`${i}:${j - 1}`))) {
        addLocal(`h${i}-${j}`, { x: xs[i]!, z: zs[j]! }, { x: xs[i + 1]!, z: zs[j]! });
      }
    }
  }

  // --- 5. Bridge ------------------------------------------------------------------------------
  let bridge: BridgeSpec | null = null;
  if (coast) {
    const interior = zs.filter((z) => z > core.minZ + 9 && z < core.maxZ - 9);
    const z = interior[Math.floor(interior.length / 2)] ?? (core.minZ + core.maxZ) / 2;
    const cx = coast.riverX + RIVER_MEANDER(z);
    bridge = {
      z,
      x1: cx - coast.riverHalfWidth - 2.4,
      x2: cx + coast.riverHalfWidth + 2.4,
      width: 2.5,
      deckHeight: 1.7,
    };
    const landing = xs.find((x) => x > bridge!.x2 + 2) ?? bridge.x2 + 8;
    streets.push(
      { id: 'bridge-west', kind: 'avenue', width: AVENUE_WIDTH, closed: false, points: [{ x: core.maxX, z }, { x: bridge.x1 + 0.2, z }] },
      { id: 'bridge-east', kind: 'avenue', width: AVENUE_WIDTH, closed: false, points: [{ x: bridge.x2 - 0.2, z }, { x: landing, z }] },
    );
  }

  const index = new StreetIndex();
  for (const s of streets) index.add(s);

  // --- 6. Infill between repository buildings ---------------------------------------------------
  const heights = city.buildings.map((b) => b.height).sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)] ?? 6;
  const topHeight = heights[heights.length - 1] ?? 10;
  const infillCap = clamp(medianHeight * 0.42, 1.25, 4.2);
  const lots: SceneryLot[] = [];
  const lotRects: Rect[] = [];
  const trees: TreeSpot[] = [];
  const freeOfRepos = (r: Rect, pad: number): boolean =>
    footprints.every((f) => !rectsOverlap(f, r, pad));
  const plazaRadius = roundabout ? roundabout.radius + 1.7 : 7;
  const pushTree = (x: number, z: number, scale: number, role: TreeRole): void => {
    trees.push({ x, y: Math.max(0, heightAt(x, z)), z, scale, role, seed: leaf() });
  };
  for (let x = core.minX + 3; x < core.maxX - 2; x += 3.1) {
    for (let z = core.minZ + 3; z < core.maxZ - 2; z += 3.1) {
      const size = 1.7 + rng() * 0.8;
      const px = x + (rng() - 0.5) * 0.35;
      const pz = z + (rng() - 0.5) * 0.35;
      const roll = rng();
      const seed = rng();
      if (Math.hypot(px, pz) < plazaRadius + size * 0.8) continue;
      const r: Rect = { minX: px - size / 2, maxX: px + size / 2, minZ: pz - size / 2, maxZ: pz + size / 2 };
      const clearCorner = Math.min(
        index.clearance(r.minX, r.minZ),
        index.clearance(r.maxX, r.minZ),
        index.clearance(r.minX, r.maxZ),
        index.clearance(r.maxX, r.maxZ),
        index.clearance(px, pz),
      );
      const green = fbm(px * 0.09 + 20, pz * 0.09, 2);
      if (roll < 0.74 && green < 0.44 && clearCorner > 0.75 && freeOfRepos(r, 0.85)) {
        lots.push({ x: px, z: pz, size, height: 0.9 + seed * (infillCap - 0.9), turn: Math.floor(rng() * 4), seed });
        lotRects.push(r);
      } else {
        const n = 1 + Math.floor(leaf() * 4 * density);
        for (let t = 0; t < n; t += 1) {
          const tx = px + (leaf() - 0.5) * 2.6;
          const tz = pz + (leaf() - 0.5) * 2.6;
          if (index.clearance(tx, tz) > 0.9 && footprints.every((f) => distanceToRect(f, tx, tz) > 0.7)) {
            pushTree(tx, tz, 0.75 + leaf() * 0.6, 'park');
          }
        }
      }
    }
  }

  // --- 7. Skyline blocks ------------------------------------------------------------------------
  const skyline: SceneryLot[] = [];
  const skylineCap = clamp(topHeight * 0.62, 4.2, 15);
  // Two soft "downtown" peaks behind the core give the horizon a readable silhouette.
  const peaks: Array<Vec2 & { r: number; h: number }> = [
    { x: core.minX - 14, z: core.minZ + 4, r: 26, h: 1 },
    { x: core.maxX * 0.35, z: core.minZ - 17, r: 24, h: 0.86 },
  ];
  for (const r of cells.values()) {
    const cx = (r.minX + r.maxX) / 2;
    const cz = (r.minZ + r.maxZ) / 2;
    const inner = Math.min(r.maxX - r.minX, r.maxZ - r.minZ) - LOCAL_WIDTH - 1.3;
    const farBank = coast !== null && cx > coast.riverX;
    const lift = peaks.reduce((m, p) => Math.max(m, p.h * Math.exp(-(((cx - p.x) ** 2 + (cz - p.z) ** 2) / (p.r * p.r)))), 0);
    if (rng() < 0.09) {
      for (let t = 0; t < 14 * density; t += 1) {
        pushTree(cx + (leaf() - 0.5) * inner, cz + (leaf() - 0.5) * inner, 0.8 + leaf() * 0.7, 'park');
      }
      continue;
    }
    const split = lift > 0.45 && rng() < 0.7 ? 2 : 3;
    const pitch = inner / split;
    for (let a = 0; a < split; a += 1) {
      for (let b = 0; b < split; b += 1) {
        const x = cx + (a - (split - 1) / 2) * pitch;
        const z = cz + (b - (split - 1) / 2) * pitch;
        const skip = rng();
        const seed = rng();
        if (skip < (farBank ? 0.42 : 0.12) || (split === 3 && a === 1 && b === 1)) {
          pushTree(x + (leaf() - 0.5), z + (leaf() - 0.5), 0.8 + leaf() * 0.5, 'park');
          continue;
        }
        const base = 1.3 + seed * 1.8;
        const tall = lift * skylineCap * (0.45 + rng() * 0.55);
        skyline.push({
          x,
          z,
          size: pitch * (0.72 + rng() * 0.12),
          height: farBank ? base * 0.8 : Math.max(base, tall),
          turn: Math.floor(rng() * 4),
          seed,
        });
      }
    }
  }

  // --- 8. Street furniture & greenery -----------------------------------------------------------
  const lamps: LampSpot[] = [];
  const benches: LampSpot[] = [];
  const bridgeClear = (x: number, z: number): boolean =>
    !bridge || Math.abs(z - bridge.z) > 2.4 || x < core.maxX || x > bridge.x2 + 4;
  const nearFootprint = (x: number, z: number, d: number): boolean =>
    footprints.some((f) => distanceToRect(f, x, z) < d);
  const lineStreet = (street: StreetPath, lampGap: number, treeGap: number): void => {
    const off = street.width / 2 + 0.42;
    samplePath(street.points, lampGap, street.closed, lampGap * 0.5).forEach((p, i) => {
      const side = i % 2 === 0 ? 1 : -1;
      const x = p.x - p.dz * off * side;
      const z = p.z + p.dx * off * side;
      if (index.clearance(x, z) > 0.2 && !nearFootprint(x, z, 0.3) && bridgeClear(x, z)) {
        lamps.push({ x, z, yaw: Math.atan2(p.dz * side, -p.dx * side) });
      }
    });
    for (const p of samplePath(street.points, treeGap, street.closed, treeGap * 0.2)) {
      for (const side of [1, -1]) {
        const scale = 0.62 + leaf() * 0.25;
        const x = p.x - p.dz * (off + 0.2) * side;
        const z = p.z + p.dx * (off + 0.2) * side;
        if (leaf() > 0.86 * density + 0.1) continue;
        if (
          index.clearance(x, z) > scale * 0.55 + 0.05 &&
          !nearFootprint(x, z, 0.75) &&
          lotRects.every((r) => distanceToRect(r, x, z) > 0.4) &&
          bridgeClear(x, z)
        ) {
          pushTree(x, z, scale, 'street');
        }
      }
    }
  };
  for (const s of streets) {
    if (s.kind === 'boulevard') lineStreet(s, 4.6, 2.3);
    else if (s.kind === 'avenue') lineStreet(s, 4.2, 2.9);
    else lineStreet(s, 11, 5.5);
  }

  const shorelines: Vec2[][] = [];
  const walkways: Vec2[][] = [];
  if (coast) {
    const west: Vec2[] = [];
    const riverEdgeX = (z: number, side: number): number =>
      coast.riverX + RIVER_MEANDER(z) + coast.riverHalfWidth * side;
    // South-west bank: sea front, rounded into the river's west bank.
    const mouthZ = (x: number): number => coast.seaZ + SEA_WOBBLE(x);
    const cornerX = riverEdgeX(coast.seaZ, -1);
    for (let x = -190; x < cornerX - 0.5; x += 2) west.push({ x, z: mouthZ(x) });
    for (let z = mouthZ(cornerX); z > -190; z -= 2) west.push({ x: riverEdgeX(z, -1), z });
    const east: Vec2[] = [];
    const eastX = riverEdgeX(coast.seaZ, 1);
    for (let z = -190; z < mouthZ(eastX); z += 2) east.push({ x: riverEdgeX(z, 1), z });
    for (let x = eastX; x < 220; x += 2) east.push({ x, z: mouthZ(x) });
    shorelines.push(west, east);

    const front = west.filter((p) => p.x > core.minX - 24 && p.z > core.minZ - 20);
    const inland = offsetPath(front, -1.0);
    samplePath(inland, 5.2).forEach((p) => {
      lamps.push({ x: p.x, z: p.z, yaw: Math.atan2(-p.dz, p.dx) + Math.PI / 2 });
    });
    samplePath(inland, 5.2, false, 2.6).forEach((p) => {
      benches.push({ x: p.x, z: p.z, yaw: Math.atan2(p.dx, p.dz) + Math.PI / 2 });
    });
    const stroll = offsetPath(front, -1.7);
    walkways.push([...stroll, ...offsetPath(front, -2.05).reverse()]);
    for (const p of samplePath(offsetPath(front, -3.1), 2.7)) {
      if (index.clearance(p.x, p.z) > 0.6 && distanceToRect(parkRect, p.x, p.z) > 0.7 && bridgeClear(p.x, p.z)) {
        pushTree(p.x, p.z, 0.8 + leaf() * 0.35, 'park');
      }
    }
  }

  // Lawns between the boulevard, the calendar park and the shore.
  for (let i = 0; i < 260 * density; i += 1) {
    const x = core.minX - 20 + leaf() * (core.maxX - core.minX + 34);
    const z = core.maxZ + 1.5 + leaf() * 26;
    if (shoreDistance(x, z) < 3.6 || distanceToRect(parkRect, x, z) < 0.9) continue;
    if (Math.abs(x - (park.origin.x + park.width / 2)) < 1.7 && z < parkRect.minZ) continue;
    if (index.clearance(x, z) < 1 || leaf() > 0.55) continue;
    if ([...cells.values()].some((c) => distanceToRect(c, x, z) < 0.2)) continue;
    pushTree(x, z, 0.8 + leaf() * 0.7, 'park');
  }

  // Forest on the hills.
  const forestTarget = Math.round(2600 * density * Math.min(1, density));
  for (let i = 0, placed = 0; i < forestTarget * 5 && placed < forestTarget; i += 1) {
    const a = leaf() * Math.PI * 2;
    const r = coreRadius + 24 + Math.sqrt(leaf()) * 120;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (shoreDistance(x, z) < 3 || index.clearance(x, z) < 1.2) continue;
    if (fbm(x * 0.022 + 40, z * 0.022, 3) < 0.49) continue;
    if ([...cells.values()].some((c) => distanceToRect(c, x, z) < 0.4)) continue;
    pushTree(x, z, 1.0 + leaf() * 0.9, 'forest');
    placed += 1;
  }

  // Civic plaza planting.
  if (roundabout) {
    for (let i = 0; i < 20; i += 1) {
      const a = (i / 20) * Math.PI * 2 + 0.08;
      pushTree(Math.cos(a) * (roundabout.radius - 1.55), Math.sin(a) * (roundabout.radius - 1.55), 0.62 + (i % 3) * 0.05, 'street');
    }
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2 + 0.2;
      benches.push({ x: Math.cos(a) * 3.7, z: Math.sin(a) * 3.7, yaw: -a + Math.PI / 2 });
    }
  }

  // --- 9. Traffic -------------------------------------------------------------------------------
  const lanes: TrafficLane[] = [];
  const reversed = [...boulevardPath].reverse();
  for (const off of [0.36, 0.94]) {
    lanes.push(
      { kind: 'boulevard', speed: off > 0.5 ? 2.5 : 3.2, points: flat(offsetPath(boulevardPath, off, true)) },
      { kind: 'boulevard', speed: off > 0.5 ? 2.6 : 3.3, points: flat(offsetPath(reversed, off, true)) },
    );
  }
  if (roundabout && avenues.length >= 2) {
    const n = boulevardPath.length;
    avenues.forEach((from, i) => {
      const to = avenues[(i + 1) % avenues.length]!;
      const outward = offsetPath(from.street.points, 0.42);
      const inward = offsetPath([...to.street.points].reverse(), 0.42);
      const a = nearestIndex(boulevardPath, from.street.points[from.street.points.length - 1]!);
      const b = nearestIndex(boulevardPath, to.street.points[to.street.points.length - 1]!);
      const inner = offsetPath(boulevardPath, 0.94, true);
      const along: Vec2[] = [];
      for (let k = (a + 1) % n, guard = 0; k !== b && guard < n; k = (k + 1) % n, guard += 1) {
        along.push(inner[k]!);
      }
      const ring: Vec2[] = [];
      let sweep = to.angle - from.angle;
      while (sweep <= 0) sweep += Math.PI * 2;
      const steps = Math.max(3, Math.round(sweep * 6));
      for (let s = 1; s < steps; s += 1) {
        const ang = to.angle - (sweep * s) / steps;
        ring.push({ x: Math.cos(ang) * (roundabout!.radius + 0.3), z: Math.sin(ang) * (roundabout!.radius + 0.3) });
      }
      const trim = (pts: Vec2[]): Vec2[] => (pts.length > 6 ? pts.slice(1, -2) : pts);
      lanes.push({
        kind: 'avenue',
        speed: 2.1,
        points: flat(smoothPath([...trim(outward), ...along, ...trim(inward), ...ring], 1, true)),
      });
    });
  }
  if (!roundabout) {
    for (const { street } of avenues) {
      const out = offsetPath(street.points, 0.42);
      const back = offsetPath([...street.points].reverse(), 0.42);
      if (pathLength(out) > 8) {
        lanes.push({ kind: 'avenue', speed: 1.9, points: flat(smoothPath([...out.slice(1, -1), ...back.slice(1, -1)], 1, true)) });
      }
    }
  }
  // Circuits around pairs of surrounding blocks.
  const cellKeys = [...cells.keys()].filter((k) => {
    const [i, j] = k.split(':').map(Number) as [number, number];
    return cells.has(`${i + 1}:${j}`) && distanceToRect(core, cells.get(k)!.minX, cells.get(k)!.minZ) < 34;
  });
  for (let c = 0; c < 10 && cellKeys.length > 0; c += 1) {
    const key = cellKeys.splice(Math.floor(rng() * cellKeys.length), 1)[0]!;
    const [i, j] = key.split(':').map(Number) as [number, number];
    const r: Rect = { minX: xs[i]!, maxX: xs[i + 2]!, minZ: zs[j]!, maxZ: zs[j + 1]! };
    const loop = roundedRectPath(expandRect(r, -0.36), 0.8);
    lanes.push({ kind: 'local', speed: 1.7, points: flat(loop) });
  }
  if (bridge) {
    const xStart = core.maxX - 0.2;
    const xEnd = Math.min(bridge.x2 + 9, coast!.riverX + 40);
    const out: Vec3[] = [];
    const back: Vec3[] = [];
    for (let x = xStart + 1.8; x <= xEnd; x += 1.1) {
      const y = bridgeDeckHeight(bridge, x);
      out.push({ x, y, z: bridge.z + 0.46 });
      back.push({ x, y, z: bridge.z - 0.46 });
    }
    lanes.push({ kind: 'bridge', speed: 2.8, points: [...out, ...back.reverse()] });
  }

  // --- 10. Walkways -----------------------------------------------------------------------------
  const kerb = BOULEVARD_WIDTH / 2 + 0.42;
  walkways.push(offsetPath(boulevardPath, kerb, true), offsetPath(reversed, kerb, true));
  for (const r of [3.1, 5.6, 7.1]) {
    walkways.push(
      Array.from({ length: 40 }, (_, i) => {
        const a = (i / 40) * Math.PI * 2;
        return { x: Math.cos(a) * r, z: Math.sin(a) * r };
      }),
    );
  }
  walkways.push(roundedRectPath(expandRect(parkRect, -0.75), 1));

  // --- 11. Distant landmarks --------------------------------------------------------------------
  const turbines: Vec3[] = [];
  for (let i = 0; i < 9; i += 1) {
    const a = Math.PI * (0.98 + i * 0.075);
    const r = coreRadius + 82 + (i % 3) * 13;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (shoreDistance(x, z) > 8) turbines.push({ x, y: heightAt(x, z), z });
  }
  let lighthouse: Vec3 | null = null;
  if (coast) {
    const x = coast.riverX + RIVER_MEANDER(coast.seaZ) + coast.riverHalfWidth + 7;
    lighthouse = { x, y: 0, z: coast.seaZ + SEA_WOBBLE(x) - 4 };
  }

  const square = (r: Rect): Rect => {
    const side = Math.max(r.maxX - r.minX, r.maxZ - r.minZ);
    const cx = (r.minX + r.maxX) / 2;
    const cz = (r.minZ + r.maxZ) / 2;
    return { minX: cx - side / 2, maxX: cx + side / 2, minZ: cz - side / 2, maxZ: cz + side / 2 };
  };

  return {
    core,
    coreRadius,
    coast,
    bridge,
    roundabout,
    streets,
    parkRect,
    repoPads: footprints.map((f) => expandRect(f, 0.55)),
    districtPads: city.districts.map((d) => ({ ...d.bounds })),
    infill: lots,
    skyline,
    trees,
    lamps,
    benches,
    lanes,
    walkways,
    shorelines,
    turbines,
    lighthouse,
    detailRect: square({
      minX: Math.min(core.minX, parkRect.minX) - 4,
      maxX: Math.max(core.maxX, parkRect.maxX) + 4,
      minZ: core.minZ - 4,
      maxZ: Math.max(core.maxZ, parkRect.maxZ) + 4,
    }),
    regionRect: square(expandRect(core, 82)),
    heightAt,
    shoreDistance,
  };
}
