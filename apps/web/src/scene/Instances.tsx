import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';

export interface InstanceSpot {
  x: number;
  y?: number;
  z: number;
  yaw?: number;
  scale?: number;
  scaleY?: number;
  color?: THREE.Color;
}

interface InstancesProps {
  name: string;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  depthMaterial?: THREE.Material;
  spots: InstanceSpot[];
  castShadow?: boolean;
  receiveShadow?: boolean;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Static InstancedMesh batch: one draw call for any number of identical props. */
export function Instances({ name, geometry, material, depthMaterial, spots, castShadow = false, receiveShadow = false }: InstancesProps) {
  const invalidate = useThree((s) => s.invalidate);
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(geometry, material, Math.max(1, spots.length));
    const matrix = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    spots.forEach((s, i) => {
      const k = s.scale ?? 1;
      matrix.compose(
        pos.set(s.x, s.y ?? 0, s.z),
        quat.setFromAxisAngle(UP, s.yaw ?? 0),
        scale.set(k, k * (s.scaleY ?? 1), k),
      );
      m.setMatrixAt(i, matrix);
      if (s.color) m.setColorAt(i, s.color);
    });
    m.count = spots.length;
    m.name = name;
    m.computeBoundingSphere();
    return m;
  }, [geometry, material, spots, name]);

  useEffect(() => {
    invalidate();
    return () => {
      mesh.dispose();
    };
  }, [mesh, invalidate]);

  if (spots.length === 0) return null;
  return (
    <primitive
      object={mesh}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      customDepthMaterial={depthMaterial}
    />
  );
}

/** Builds a geometry once per dependency change and frees the previous GPU buffers. */
export function useOwnedGeometry(factory: () => THREE.BufferGeometry, deps: unknown[]): THREE.BufferGeometry {
  const geometry = useMemo(factory, deps);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return geometry;
}
