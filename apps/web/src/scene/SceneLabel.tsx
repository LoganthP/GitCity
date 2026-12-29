import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

export interface SceneLabelPart {
  text: string;
  className?: string;
}

export interface SceneLabelProps {
  /** Local position of the label anchor (inside the parent group). */
  position: [number, number, number];
  /** Same meaning as drei <Html distanceFactor>: larger values = larger labels. */
  distanceFactor: number;
  /** Class names for the visible label chip. */
  className: string;
  /** Text segments rendered inside the chip, in order. */
  parts: SceneLabelPart[];
  /** Optional colored dot rendered before the text. */
  dotColor?: string;
  /** Optional chip border color. */
  borderColor?: string;
}

const worldPos = new THREE.Vector3();
const camPos = new THREE.Vector3();
const camDir = new THREE.Vector3();
const projected = new THREE.Vector3();

/**
 * Lightweight replacement for drei's <Html> for static text labels.
 *
 * drei's <Html> mounts a separate React root per label and unmounts it during the parent
 * render, which under React 19 throws "Failed to execute 'removeChild' on 'Node'" whenever the
 * 3D scene unmounts (switching to 2D, leaving the page, changing user). It also renders labels
 * hundreds of times too large in orthographic/top-down mode. This component writes plain DOM
 * nodes imperatively, so mounting/unmounting is always safe, and scales the same in both
 * camera projections.
 */
export function SceneLabel({
  position,
  distanceFactor,
  className,
  parts,
  dotColor,
  borderColor,
}: SceneLabelProps) {
  const group = useRef<THREE.Group>(null);
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);

  const outer = useMemo(() => {
    const el = document.createElement('div');
    el.style.cssText =
      'position:absolute;top:0;left:0;pointer-events:none;transform-origin:0 0;will-change:transform;visibility:hidden;z-index:1;';
    return el;
  }, []);

  // Attach / detach the container next to the WebGL canvas.
  useLayoutEffect(() => {
    const target = gl.domElement.parentNode;
    if (!target) return undefined;
    target.appendChild(outer);
    invalidate();
    return () => {
      if (outer.parentNode) outer.parentNode.removeChild(outer);
    };
  }, [gl, outer, invalidate]);

  // Rebuild the label content whenever it changes.
  const partsKey = JSON.stringify(parts);
  useLayoutEffect(() => {
    const centerer = document.createElement('div');
    centerer.style.cssText = 'transform:translate3d(-50%,-50%,0);';
    const chip = document.createElement('div');
    chip.className = className;
    if (borderColor) chip.style.borderColor = borderColor;
    if (dotColor) {
      const dot = document.createElement('span');
      dot.className = 'inline-block w-2 h-2 rounded-full mr-1.5';
      dot.style.backgroundColor = dotColor;
      chip.appendChild(dot);
    }
    for (const part of JSON.parse(partsKey) as SceneLabelPart[]) {
      const span = document.createElement('span');
      if (part.className) span.className = part.className;
      span.textContent = part.text;
      chip.appendChild(span);
    }
    centerer.appendChild(chip);
    outer.replaceChildren(centerer);
    invalidate();
  }, [outer, className, borderColor, dotColor, partsKey, invalidate]);

  useFrame(() => {
    const node = group.current;
    if (!node) return;
    worldPos.setFromMatrixPosition(node.matrixWorld);
    camPos.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(camDir);
    const toObj = projected.copy(worldPos).sub(camPos);
    if (toObj.angleTo(camDir) > Math.PI / 2) {
      outer.style.visibility = 'hidden';
      return;
    }

    projected.copy(worldPos).project(camera);
    const x = (projected.x * size.width) / 2 + size.width / 2;
    const y = (-projected.y * size.height) / 2 + size.height / 2;

    let scale: number;
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      scale = ((camera as THREE.OrthographicCamera).zoom * distanceFactor) / Math.max(1, size.height);
    } else {
      const persp = camera as THREE.PerspectiveCamera;
      const dist = worldPos.distanceTo(camPos);
      const fov = ((persp.fov ?? 50) * Math.PI) / 180;
      scale = distanceFactor / Math.max(0.0001, 2 * Math.tan(fov / 2) * dist);
    }
    // Keep labels legible but never let them cover the whole viewport.
    scale = Math.min(1.25, Math.max(0.05, scale));

    outer.style.visibility = 'visible';
    outer.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${scale.toFixed(4)})`;
  });

  return <group ref={group} position={position} />;
}
