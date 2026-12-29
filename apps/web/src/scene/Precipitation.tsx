import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createPrecipitationMaterial, seededRandom, type CityUniforms, type CityWeather } from '@gitcity/renderer-3d';

type Falling = Exclude<CityWeather, 'clear'>;

interface PrecipitationProps {
  weather: CityWeather;
  uniforms: CityUniforms;
  maxParticles: number;
  intensity: number;
  smooth: boolean;
}

/** Cross-fades between weather types: the old one thins out while the new one builds up. */
export function Precipitation({ weather, uniforms, maxParticles, intensity, smooth }: PrecipitationProps) {
  const [layers, setLayers] = useState<Falling[]>(weather === 'clear' ? [] : [weather]);
  useEffect(() => {
    if (weather !== 'clear') setLayers((l) => (l.includes(weather) ? l : [...l, weather]));
  }, [weather]);
  if (maxParticles === 0 || intensity <= 0) return null;
  return (
    <>
      {layers.map((kind) => (
        <Layer
          key={kind}
          kind={kind}
          active={kind === weather}
          uniforms={uniforms}
          count={Math.round(maxParticles * (kind === 'rain' ? 1.4 : kind === 'snow' ? 1 : 0.32) * (0.35 + intensity * 0.65))}
          smooth={smooth}
          onFaded={() => setLayers((l) => l.filter((k) => k !== kind))}
        />
      ))}
    </>
  );
}

function Layer({ kind, active, uniforms, count, smooth, onFaded }: { kind: Falling; active: boolean; uniforms: CityUniforms; count: number; smooth: boolean; onFaded: () => void }) {
  const invalidate = useThree((s) => s.invalidate);
  const amount = useRef({ value: smooth ? 0 : 1 });
  const object = useMemo(() => {
    const rng = seededRandom(kind);
    const lines = kind === 'rain';
    const n = lines ? count * 2 : count;
    const seed = new Float32Array(n * 3);
    const end = new Float32Array(n);
    for (let i = 0; i < count; i += 1) {
      const s = [rng(), rng(), rng()];
      const at = lines ? [i * 2, i * 2 + 1] : [i];
      at.forEach((k, e) => {
        seed.set(s, k * 3);
        end[k] = lines ? e : 0;
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    const m = createPrecipitationMaterial(kind, uniforms, amount.current);
    const o = lines ? new THREE.LineSegments(g, m) : new THREE.Points(g, m);
    o.frustumCulled = false;
    o.renderOrder = 5;
    o.name = `weather-${kind}`;
    o.userData.glbExclude = true;
    return o;
  }, [kind, count, uniforms]);

  useEffect(
    () => () => {
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    },
    [object],
  );

  useFrame((state, delta) => {
    const u = (object.material as THREE.ShaderMaterial).uniforms;
    const controls = state.controls as unknown as { target?: THREE.Vector3 } | null;
    // Centre the volume between the camera and its subject.
    (u.uCenter!.value as THREE.Vector3).copy(state.camera.position);
    if (controls?.target) (u.uCenter!.value as THREE.Vector3).lerp(controls.target, 0.3);
    const far = controls?.target ? state.camera.position.distanceTo(controls.target) : 60;
    const span = Math.min(150, Math.max(46, far * 1.15));
    (u.uSpan!.value as THREE.Vector3).set(span, Math.max(34, span * 0.55), span);
    u.uPixel!.value = state.gl.getPixelRatio();
    const goal = active ? 1 : 0;
    if (amount.current.value !== goal) {
      const step = smooth ? Math.min(delta, 0.08) * 0.55 : 1;
      amount.current.value = goal > amount.current.value ? Math.min(goal, amount.current.value + step) : Math.max(goal, amount.current.value - step);
      invalidate();
      if (!active && amount.current.value === 0) onFaded();
    }
  });
  return <primitive object={object} />;
}
