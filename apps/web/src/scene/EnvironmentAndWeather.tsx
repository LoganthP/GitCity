import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { rectPolygon, GeometryBuilder, rgb, samplePath, scaleRgb, SURFACE, type QualitySettings, type ResolvedAtmosphere } from '@gitcity/renderer-3d';
import type { CityCustomization, CityDistrict, CityModel } from '@gitcity/shared-types';
import type { ThemeManifest } from '@gitcity/theme-sdk';
import { AtmosphereRig } from './AtmosphereRig.js';
import type { CityWorld } from './cityWorld.js';
import { useOwnedGeometry } from './Instances.js';
import { Precipitation } from './Precipitation.js';
import { SceneLabel } from './SceneLabel.js';
import { StreetLife } from './StreetLife.js';
import { StreetScenery } from './StreetScenery.js';
import { TerrainAndWater } from './TerrainAndWater.js';

interface EnvironmentAndWeatherProps {
  city: CityModel;
  world: CityWorld;
  theme: ThemeManifest;
  customization: CityCustomization;
  quality: QualitySettings;
  atmosphere: ResolvedAtmosphere;
  animationsEnabled: boolean;
  vehiclesEnabled: boolean;
  pedestriansEnabled: boolean;
  environmentMotionEnabled: boolean;
  animationSpeed: number;
  onSelectDistrict: (district: CityDistrict) => void;
}

/** Composes everything around the repository buildings: sky, light, land, water, streets and life. */
export function EnvironmentAndWeather({
  city,
  world,
  theme,
  customization,
  quality,
  atmosphere,
  animationsEnabled,
  vehiclesEnabled,
  pedestriansEnabled,
  environmentMotionEnabled,
  animationSpeed,
  onSelectDistrict,
}: EnvironmentAndWeatherProps) {
  const weather =
    customization.weather === 'theme_default'
      ? theme.environment.defaultWeather
      : customization.weather;

  return (
    <group name="city-environment">
      <AtmosphereRig
        world={world}
        theme={theme}
        atmosphere={atmosphere}
        weather={weather}
        quality={quality}
        shadowsEnabled={quality.shadows && customization.shadowQuality !== 'off'}
        customSky={Boolean(customization.skyColorOverride)}
        motionEnabled={environmentMotionEnabled}
        animationSpeed={animationSpeed}
        smoothTransitions={animationsEnabled}
      />
      <TerrainAndWater
        city={city}
        world={world}
        theme={theme}
        quality={quality}
        showRoads={customization.showRoads}
        showPark={customization.showCalendarPark}
      />
      <StreetScenery city={city} world={world} theme={theme} customization={customization} quality={quality} />
      <StreetLife
        world={world}
        theme={theme}
        quality={quality}
        showRoads={customization.showRoads}
        showDecorations={customization.showDecorations}
        vehiclesEnabled={vehiclesEnabled}
        pedestriansEnabled={pedestriansEnabled}
        environmentEnabled={environmentMotionEnabled}
        animationSpeed={animationSpeed}
      />
      <Districts city={city} world={world} showLabels={customization.showLabels} onSelectDistrict={onSelectDistrict} />
      <Precipitation
        weather={weather}
        uniforms={world.uniforms}
        maxParticles={quality.particlesEnabled ? quality.maxParticles : 0}
        intensity={customization.animationIntensity}
        smooth={animationsEnabled}
      />
      {theme.id === 'cosmic' && customization.showDecorations && (
        <OrbitalRing color={theme.palette.accent} glow={theme.palette.windowLit} animate={environmentMotionEnabled} radius={world.layout.coreRadius * 1.25} />
      )}
    </group>
  );
}

/** Clickable district ground, an inlaid kerb in the district's accent colour, and its name plate. */
function Districts({ city, world, showLabels, onSelectDistrict }: { city: CityModel; world: CityWorld; showLabels: boolean; onSelectDistrict: (d: CityDistrict) => void }) {
  const kerbs = useOwnedGeometry(() => {
    const b = new GeometryBuilder();
    const roads = world.layout.streets.flatMap((s) =>
      samplePath(s.points, 0.5, s.closed).map((p) => ({ x: p.x, z: p.z, r: s.width / 2 + 0.2 })),
    );
    const onRoad = (x: number, z: number, w: number, h: number) =>
      roads.some((p) => Math.abs(p.x - x) < w / 2 + p.r && Math.abs(p.z - z) < h / 2 + p.r);
    for (const d of city.districts) {
      const w = d.bounds.maxX - d.bounds.minX;
      const h = d.bounds.maxZ - d.bounds.minZ;
      const cx = (d.bounds.minX + d.bounds.maxX) / 2;
      const cz = (d.bounds.minZ + d.bounds.maxZ) / 2;
      // Corner brackets rather than a full outline: readable, but never a UI box on the street.
      const arm = Math.min(w, h) * 0.2;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const x = cx + (sx * w) / 2;
          const z = cz + (sz * h) / 2;
          b.surface(SURFACE.solid, scaleRgb(rgb(d.accentColor), 0.5));
          if (!onRoad(x - (sx * arm) / 2, z, arm, 0.14)) b.prism(rectPolygon(arm, 0.14, x - (sx * arm) / 2, z), 0, 0.025, { floors: 1, capKind: SURFACE.accentLight, capColor: rgb(d.accentColor) });
          if (!onRoad(x, z - (sz * arm) / 2, 0.14, arm)) b.prism(rectPolygon(0.14, arm, x, z - (sz * arm) / 2), 0, 0.025, { floors: 1, capKind: SURFACE.accentLight, capColor: rgb(d.accentColor) });
        }
      }
    }
    return b.build();
  }, [city.districts, world.layout]);

  return (
    <group name="districts">
      <mesh geometry={kerbs} material={world.materials.solid} receiveShadow />
      {city.districts.map((d) => {
        const w = Math.max(8, d.bounds.maxX - d.bounds.minX);
        const depth = Math.max(8, d.bounds.maxZ - d.bounds.minZ);
        return (
          <group key={d.id}>
            <mesh
              visible={false}
              position={[(d.bounds.minX + d.bounds.maxX) / 2, 0.03, (d.bounds.minZ + d.bounds.maxZ) / 2]}
              onClick={(e) => {
                e.stopPropagation();
                if (e.delta <= 6) onSelectDistrict(d);
              }}
            >
              <boxGeometry args={[w, 0.06, depth]} />
              <meshBasicMaterial />
            </mesh>
            {showLabels && (
              <SceneLabel
                position={[d.signPosition.x, 1.9, d.signPosition.z]}
                distanceFactor={48}
                className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider glass-panel whitespace-nowrap"
                borderColor={d.accentColor}
                dotColor={d.accentColor}
                parts={[{ text: d.name }]}
              />
            )}
          </group>
        );
      })}
    </group>
  );
}

function OrbitalRing({ color, glow, animate, radius }: { color: string; glow: string; animate: boolean; radius: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const tilt = useMemo(() => new THREE.Euler(Math.PI / 2.35, 0.2, 0), []);
  useFrame((_, delta) => {
    if (animate && ref.current) ref.current.rotation.z += Math.min(delta, 0.08) * 0.05;
  });
  return (
    <group position={[0, radius * 0.95, -radius * 0.5]} rotation={tilt}>
      <mesh ref={ref}>
        <torusGeometry args={[radius, 0.45, 10, 160]} />
        <meshStandardMaterial color={color} emissive={glow} emissiveIntensity={0.55} metalness={0.8} roughness={0.35} />
      </mesh>
    </group>
  );
}
