import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  buildBusGeometry,
  buildCarGeometry,
  buildFerryGeometry,
  buildHeadlightPoolGeometry,
  buildPedestrianGeometry,
  buildSailboatGeometry,
  buildTrainCarGeometry,
  buildTurbineRotorGeometry,
  buildVanGeometry,
  rgb,
  seededRandom,
  WATER_LEVEL,
  type QualitySettings,
  type Vec3,
} from '@gitcity/renderer-3d';
import type { ThemeManifest } from '@gitcity/theme-sdk';
import type { CityWorld } from './cityWorld.js';
import { GUIDEWAY_HEIGHT, guidewayPath } from './guideway.js';
import { useOwnedGeometry } from './Instances.js';

interface StreetLifeProps {
  world: CityWorld;
  theme: ThemeManifest;
  quality: QualitySettings;
  showRoads: boolean;
  showDecorations: boolean;
  vehiclesEnabled: boolean;
  pedestriansEnabled: boolean;
  environmentEnabled: boolean;
  animationSpeed: number;
}

/** Closed track resampled at uniform spacing, so motion along it is constant-speed and allocation-free. */
class Track {
  readonly length: number;
  private readonly data: Float32Array;
  private readonly count: number;

  constructor(points: Array<{ x: number; z: number; y?: number }>, step = 0.35) {
    const samples: number[] = [];
    let carry = 0;
    let total = 0;
    const n = points.length;
    for (let i = 0; i < n; i += 1) {
      const a = points[i]!;
      const b = points[(i + 1) % n]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 1e-6) continue;
      let t = carry;
      while (t < len) {
        const k = t / len;
        samples.push(a.x + (b.x - a.x) * k, (a.y ?? 0) + ((b.y ?? 0) - (a.y ?? 0)) * k, a.z + (b.z - a.z) * k);
        t += step;
      }
      carry = t - len;
      total += len;
    }
    this.data = new Float32Array(samples);
    this.count = samples.length / 3;
    this.length = total;
  }

  at(distance: number, out: THREE.Vector3): THREE.Vector3 {
    const u = ((distance / this.length) % 1 + 1) % 1;
    const f = u * this.count;
    const i = Math.floor(f) % this.count;
    const j = (i + 1) % this.count;
    const k = f - Math.floor(f);
    const d = this.data;
    return out.set(
      d[i * 3]! + (d[j * 3]! - d[i * 3]!) * k,
      d[i * 3 + 1]! + (d[j * 3 + 1]! - d[i * 3 + 1]!) * k,
      d[i * 3 + 2]! + (d[j * 3 + 2]! - d[i * 3 + 2]!) * k,
    );
  }
}

interface Rider {
  track: Track;
  offset: number;
  speed: number;
  wheelbase: number;
  phase: number;
}

const here = new THREE.Vector3();
const ahead = new THREE.Vector3();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const matrix = new THREE.Matrix4();

/** Orients +z along the track using front and rear axle positions, so long vehicles corner properly. */
function rideMatrix(track: Track, distance: number, wheelbase: number, lift = 0): THREE.Matrix4 {
  track.at(distance - wheelbase / 2, here);
  track.at(distance + wheelbase / 2, ahead);
  forward.subVectors(ahead, here).normalize();
  right.set(forward.z, 0, -forward.x).normalize();
  up.crossVectors(forward, right);
  matrix.makeBasis(right, up, forward);
  matrix.setPosition((here.x + ahead.x) / 2, (here.y + ahead.y) / 2 + lift, (here.z + ahead.z) / 2);
  return matrix;
}

const PAINTS = ['#d9dcdf', '#1d2126', '#8d949b', '#f2f2ef', '#7a1f1c', '#1f3d63', '#5b6a5a', '#b08a3e', '#3a3f45', '#c7ccd0'];

function useMovers(geometry: THREE.BufferGeometry, material: THREE.Material, count: number, name: string): THREE.InstancedMesh | null {
  const mesh = useMemo(() => {
    if (count === 0) return null;
    const m = new THREE.InstancedMesh(geometry, material, count);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.name = name;
    return m;
  }, [geometry, material, count, name]);
  useEffect(() => () => void mesh?.dispose(), [mesh]);
  return mesh;
}

export function StreetLife(props: StreetLifeProps) {
  const { world, theme, quality, showRoads, showDecorations } = props;
  return (
    <group name="street-life">
      {showRoads && quality.vehicles > 0 && <Traffic {...props} />}
      {quality.pedestrians > 0 && <Pedestrians {...props} />}
      {showRoads && <Train {...props} />}
      {world.layout.coast && <Boats {...props} />}
      {showDecorations && <TurbineRotors world={world} enabled={props.environmentEnabled} speed={props.animationSpeed} />}
      <FountainJets world={world} theme={theme} />
      {showDecorations && world.layout.lighthouse && <LighthouseBeam world={world} />}
    </group>
  );
}

function Traffic({ world, theme, quality, vehiclesEnabled, animationSpeed }: StreetLifeProps) {
  const { layout, materials, uniforms } = world;
  const invalidate = useThree((s) => s.invalidate);
  const car = useOwnedGeometry(buildCarGeometry, []);
  const van = useOwnedGeometry(buildVanGeometry, []);
  const bus = useOwnedGeometry(buildBusGeometry, []);
  const poolGeometry = useOwnedGeometry(buildHeadlightPoolGeometry, []);
  const clock = useRef(0);

  const fleets = useMemo(() => {
    const rng = seededRandom('traffic');
    const lanes = layout.lanes.map((l) => ({ track: new Track(l.points), lane: l }));
    const weight = lanes.map((l) => l.track.length * (l.lane.kind === 'local' ? 0.6 : 1));
    const sum = weight.reduce((a, b) => a + b, 0) || 1;
    const out: { car: Rider[]; van: Rider[]; bus: Rider[] } = { car: [], van: [], bus: [] };
    lanes.forEach(({ track, lane }, i) => {
      const n = Math.max(1, Math.min(Math.floor(track.length / 2.6), Math.round((quality.vehicles * weight[i]!) / sum)));
      for (let k = 0; k < n; k += 1) {
        const roll = rng();
        const kind = lane.kind === 'boulevard' && roll < 0.08 ? 'bus' : roll < 0.24 ? 'van' : 'car';
        out[kind].push({
          track,
          // Everybody in a lane shares its speed, so vehicles never drive through each other.
          speed: lane.speed,
          offset: ((k + (rng() - 0.5) * 0.45) / n) * track.length,
          wheelbase: kind === 'bus' ? 1.24 : kind === 'van' ? 0.68 : 0.5,
          phase: rng() * 10,
        });
      }
    });
    return out;
  }, [layout, quality.vehicles]);

  const cars = useMovers(car, materials.solid, fleets.car.length, 'cars');
  const vans = useMovers(van, materials.solid, fleets.van.length, 'vans');
  const buses = useMovers(bus, materials.solid, fleets.bus.length, 'buses');
  const all = useMemo(() => [...fleets.car, ...fleets.van, ...fleets.bus], [fleets]);

  const poolMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        name: 'headlight-pool',
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uLampPower: uniforms.uLampPower, uWet: uniforms.uWet },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
        fragmentShader: `varying vec2 vUv; uniform float uLampPower, uWet;
          void main(){ float z = 1. - vUv.y; float w = abs(vUv.x - .5) * 2.;
            float a = smoothstep(1., .0, z) * smoothstep(.0, .12, z) * smoothstep(.25 + z * .75, .0, w);
            gl_FragColor = vec4(vec3(1., .86, .62) * a * a * uLampPower * (.5 + uWet * .35), 1.); }`,
      }),
    [uniforms],
  );
  useEffect(() => () => poolMaterial.dispose(), [poolMaterial]);
  const pools = useMovers(poolGeometry, poolMaterial, all.length, 'headlight-pools');

  useEffect(() => {
    const rng = seededRandom('paint');
    const c = new THREE.Color();
    for (const mesh of [cars, vans]) {
      if (!mesh) continue;
      for (let i = 0; i < mesh.count; i += 1) mesh.setColorAt(i, c.set(rng() < 0.06 ? theme.palette.accent : PAINTS[Math.floor(rng() * PAINTS.length)]!));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    if (buses) {
      for (let i = 0; i < buses.count; i += 1) buses.setColorAt(i, c.set(theme.palette.accent).lerp(new THREE.Color('#ffffff'), 0.12));
      if (buses.instanceColor) buses.instanceColor.needsUpdate = true;
    }
  }, [cars, vans, buses, theme.palette.accent]);

  const update = (t: number): void => {
    let k = 0;
    for (const [mesh, list] of [[cars, fleets.car], [vans, fleets.van], [buses, fleets.bus]] as const) {
      if (!mesh) continue;
      for (let i = 0; i < list.length; i += 1) {
        const r = list[i]!;
        // Gentle speed variation, phase-locked per lane position.
        const m = rideMatrix(r.track, r.offset + t * r.speed + Math.sin(t * 0.35 + r.phase) * 0.12, r.wheelbase);
        mesh.setMatrixAt(i, m);
        pools?.setMatrixAt(k, m);
        k += 1;
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (pools) pools.instanceMatrix.needsUpdate = true;
  };

  useEffect(() => {
    update(clock.current);
    invalidate();
  }, [cars, vans, buses, pools]);

  useFrame((_, rawDelta) => {
    if (pools) pools.visible = uniforms.uLampPower.value > 0.05;
    if (!vehiclesEnabled) return;
    clock.current += Math.min(rawDelta, 0.08) * animationSpeed;
    update(clock.current);
  });

  return (
    <>
      {[cars, vans, buses].map((m) => m && <primitive key={m.name} object={m} castShadow receiveShadow />)}
      {pools && <primitive object={pools} userData={{ glbExclude: true }} />}
    </>
  );
}

const CLOTHES = ['#2b3a55', '#8c2f2b', '#d8d3c7', '#3d5a45', '#c48a3a', '#55606b', '#1f2225', '#7d5a78', '#e2e4e6'];

function Pedestrians({ world, quality, pedestriansEnabled, animationSpeed }: StreetLifeProps) {
  const { layout, materials } = world;
  const invalidate = useThree((s) => s.invalidate);
  const geometry = useOwnedGeometry(buildPedestrianGeometry, []);
  const clock = useRef(0);
  const walkers = useMemo(() => {
    const rng = seededRandom('walkers');
    const tracks = layout.walkways.filter((w) => w.length > 3).map((w) => new Track(w));
    const sum = tracks.reduce((a, t) => a + Math.min(t.length, 90), 0) || 1;
    const list: Array<Rider & { side: number }> = [];
    tracks.forEach((track) => {
      const n = Math.max(2, Math.round((quality.pedestrians * Math.min(track.length, 90)) / sum));
      for (let k = 0; k < n; k += 1) {
        list.push({
          track,
          offset: rng() * track.length,
          speed: 0.27 + rng() * 0.16,
          wheelbase: 0.3,
          phase: rng() * 6.28,
          side: (rng() - 0.5) * 0.32,
        });
      }
    });
    return list;
  }, [layout, quality.pedestrians]);
  const mesh = useMovers(geometry, materials.walk, walkers.length, 'pedestrians');

  useEffect(() => {
    if (!mesh) return;
    const rng = seededRandom('clothes');
    const c = new THREE.Color();
    for (let i = 0; i < mesh.count; i += 1) mesh.setColorAt(i, c.set(CLOTHES[Math.floor(rng() * CLOTHES.length)]!));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [mesh]);

  const update = (t: number): void => {
    if (!mesh) return;
    for (let i = 0; i < walkers.length; i += 1) {
      const w = walkers[i]!;
      const m = rideMatrix(w.track, w.offset + t * w.speed, w.wheelbase, 0.03 + Math.abs(Math.sin(t * w.speed * 19 + w.phase)) * 0.008);
      m.elements[12] += right.x * w.side;
      m.elements[14] += right.z * w.side;
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  useEffect(() => {
    update(clock.current);
    invalidate();
  }, [mesh]);
  useFrame((_, rawDelta) => {
    if (!pedestriansEnabled) return;
    clock.current += Math.min(rawDelta, 0.08) * animationSpeed;
    update(clock.current);
  });
  return mesh ? <primitive object={mesh} castShadow /> : null;
}

function Train({ world, theme, vehiclesEnabled, animationSpeed }: StreetLifeProps) {
  const { layout, materials } = world;
  const invalidate = useThree((s) => s.invalidate);
  const geometry = useOwnedGeometry(() => buildTrainCarGeometry(rgb(theme.palette.accent)), [theme]);
  const track = useMemo(() => new Track(guidewayPath(layout)), [layout]);
  const mesh = useMovers(geometry, materials.solid, 8, 'train');
  const clock = useRef(0);
  const update = (t: number): void => {
    if (!mesh) return;
    for (let i = 0; i < 8; i += 1) {
      const set = i < 4 ? 0 : track.length / 2;
      mesh.setMatrixAt(i, rideMatrix(track, set + t * 5.2 - (i % 4) * 1.82, 1.2, GUIDEWAY_HEIGHT + 0.03));
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  useEffect(() => {
    update(clock.current);
    invalidate();
  }, [mesh, track]);
  useFrame((_, rawDelta) => {
    if (!vehiclesEnabled) return;
    clock.current += Math.min(rawDelta, 0.08) * animationSpeed;
    update(clock.current);
  });
  return mesh ? <primitive object={mesh} castShadow /> : null;
}

function Boats({ world, theme, vehiclesEnabled, animationSpeed }: StreetLifeProps) {
  const { layout, materials } = world;
  const invalidate = useThree((s) => s.invalidate);
  const ferry = useOwnedGeometry(() => buildFerryGeometry(rgb(theme.palette.accent)), [theme]);
  const sail = useOwnedGeometry(buildSailboatGeometry, []);
  const tracks = useMemo(() => {
    const { seaZ, riverX } = layout.coast!;
    const loop = (cx: number, cz: number, rx: number, rz: number): Vec3[] =>
      Array.from({ length: 48 }, (_, i) => {
        const a = (i / 48) * Math.PI * 2;
        return { x: cx + Math.cos(a) * rx, y: 0, z: cz + Math.sin(a) * rz };
      });
    return {
      ferry: [new Track(loop(riverX - 34, seaZ + 15, 36, 6)), new Track(loop(riverX - 6, seaZ + 24, 52, 8))],
      sail: [0, 1, 2, 3, 4].map((i) => new Track(loop(riverX - 58 + i * 23, seaZ + 12 + ((i * 7) % 15), 7 + i, 3.4))),
    };
  }, [layout]);
  const ferries = useMovers(ferry, materials.solid, 2, 'ferries');
  const sails = useMovers(sail, materials.solid, 5, 'sailboats');
  const clock = useRef(0);
  const update = (t: number): void => {
    tracks.ferry.forEach((tr, i) => ferries?.setMatrixAt(i, rideMatrix(tr, t * 1.15 + i * 40, 2.4, WATER_LEVEL - 0.06 + Math.sin(t * 1.1 + i) * 0.03)));
    tracks.sail.forEach((tr, i) => {
      const m = rideMatrix(tr, t * 0.55 + i * 9, 0.9, WATER_LEVEL - 0.03 + Math.sin(t * 1.5 + i * 2) * 0.03);
      // Heel gently in the wind.
      m.multiply(new THREE.Matrix4().makeRotationZ(0.07 + Math.sin(t * 0.9 + i) * 0.05));
      sails?.setMatrixAt(i, m);
    });
    if (ferries) ferries.instanceMatrix.needsUpdate = true;
    if (sails) sails.instanceMatrix.needsUpdate = true;
  };
  useEffect(() => {
    update(clock.current);
    invalidate();
  }, [ferries, sails, tracks]);
  useFrame((_, rawDelta) => {
    if (!vehiclesEnabled) return;
    clock.current += Math.min(rawDelta, 0.08) * animationSpeed;
    update(clock.current);
  });
  return (
    <>
      {ferries && <primitive object={ferries} />}
      {sails && <primitive object={sails} />}
    </>
  );
}

function TurbineRotors({ world, enabled, speed }: { world: CityWorld; enabled: boolean; speed: number }) {
  const { layout, materials } = world;
  const invalidate = useThree((s) => s.invalidate);
  const geometry = useOwnedGeometry(buildTurbineRotorGeometry, []);
  const mesh = useMovers(geometry, materials.solid, layout.turbines.length, 'turbine-rotors');
  const angle = useRef(0);
  const scratch = useMemo(() => ({ m: new THREE.Matrix4(), r: new THREE.Matrix4() }), []);
  const update = (): void => {
    if (!mesh) return;
    layout.turbines.forEach((t, i) => {
      scratch.m.makeTranslation(t.x, t.y + 8.66, t.z + 0.5);
      scratch.r.makeRotationZ(angle.current * (0.85 + (i % 3) * 0.12) + i);
      mesh.setMatrixAt(i, scratch.m.multiply(scratch.r));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  useEffect(() => {
    update();
    invalidate();
  }, [mesh, layout]);
  useFrame((_, rawDelta) => {
    if (!enabled) return;
    angle.current += Math.min(rawDelta, 0.08) * speed * 0.95 * world.uniforms.uWind.value;
    update();
  });
  return mesh ? <primitive object={mesh} /> : null;
}

/** Ballistic water jets evaluated entirely on the GPU. */
function FountainJets({ world, theme }: { world: CityWorld; theme: ThemeManifest }) {
  const { uniforms } = world;
  const points = useMemo(() => {
    const n = 900;
    const seed = new Float32Array(n * 3);
    const rng = seededRandom('fountain');
    for (let i = 0; i < n * 3; i += 1) seed[i] = rng();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 4);
    const m = new THREE.ShaderMaterial({
      name: 'fountain-jets',
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: uniforms.uTime,
        uHorizon: uniforms.uHorizon,
        uSunColor: uniforms.uSunColor,
        uLampPower: uniforms.uLampPower,
        uTint: { value: new THREE.Color(theme.palette.water) },
      },
      vertexShader: `uniform float uTime; varying float vA;
        void main(){
          float jet = floor(position.x * 13.); bool core = jet > 11.5;
          float life = fract(uTime * (core ? .75 : .95) + position.y);
          float ang = jet / 12. * 6.2832;
          float t = life * (core ? 1.1 : .92);
          vec3 p = core ? vec3(0., .95, 0.) : vec3(cos(ang) * 1.55, .28, sin(ang) * 1.55);
          float spread = (position.z - .5) * .16;
          vec3 v = core ? vec3(cos(position.z * 6.28) * .32, 2.5, sin(position.z * 6.28) * .32) : vec3(-cos(ang) * 1.0 + spread, 2.0, -sin(ang) * 1.0 + spread);
          p += v * t; p.y -= 2.35 * t * t;
          vA = smoothstep(0., .08, life) * (1. - life * .7) * step(.2, p.y);
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(95. / -mv.z, 1., 9.);
        }`,
      fragmentShader: `varying float vA; uniform vec3 uHorizon, uSunColor, uTint; uniform float uLampPower;
        void main(){ float a = smoothstep(.5, .1, length(gl_PointCoord - .5)) * vA * .5;
          gl_FragColor = vec4(uHorizon * .85 + uSunColor * .3 + uTint * uLampPower * .75, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const p = new THREE.Points(g, m);
    p.name = 'fountain-jets';
    p.userData.glbExclude = true;
    return p;
  }, [uniforms, theme]);
  useEffect(
    () => () => {
      points.geometry.dispose();
      (points.material as THREE.Material).dispose();
    },
    [points],
  );
  return <primitive object={points} />;
}

function LighthouseBeam({ world }: { world: CityWorld }) {
  const { uniforms, layout } = world;
  const group = useRef<THREE.Group>(null);
  const { geometry, material } = useMemo(() => {
    const g = new THREE.CylinderGeometry(2.6, 0.12, 34, 20, 1, true);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, 17);
    const m = new THREE.ShaderMaterial({
      name: 'lighthouse-beam',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uNight: uniforms.uNight },
      vertexShader: 'varying float vZ; varying vec3 vN; varying vec3 vV; void main(){ vZ = position.z / 34.; vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vZ; varying vec3 vN; varying vec3 vV; uniform float uNight; void main(){ float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); gl_FragColor = vec4(vec3(1., .93, .74) * edge * pow(1. - vZ, 1.7) * .3 * uNight, 1.); }',
    });
    return { geometry: g, material: m };
  }, [uniforms]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(() => {
    if (!group.current) return;
    group.current.rotation.y = uniforms.uTime.value * 0.5;
    group.current.visible = uniforms.uNight.value > 0.03;
  });
  const p = layout.lighthouse!;
  return (
    <group ref={group} position={[p.x, p.y + 5.35, p.z]} userData={{ glbExclude: true }}>
      <mesh geometry={geometry} material={material} />
      <mesh geometry={geometry} material={material} rotation={[0, Math.PI, 0]} />
    </group>
  );
}
