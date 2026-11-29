export interface Aabb2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Simple deterministic 2D spatial index to guarantee zero overlapping footprints.
 */
export class SpatialIndex {
  private readonly boxes: Aabb2D[] = [];

  public insert(box: Aabb2D): void {
    this.boxes.push(box);
  }

  public collides(candidate: Aabb2D, padding = 0): boolean {
    const cMinX = candidate.minX - padding;
    const cMaxX = candidate.maxX + padding;
    const cMinZ = candidate.minZ - padding;
    const cMaxZ = candidate.maxZ + padding;

    for (let i = 0; i < this.boxes.length; i += 1) {
      const b = this.boxes[i]!;
      const overlapX = cMinX < b.maxX && cMaxX > b.minX;
      const overlapZ = cMinZ < b.maxZ && cMaxZ > b.minZ;
      if (overlapX && overlapZ) {
        return true;
      }
    }
    return false;
  }

  public getAll(): ReadonlyArray<Aabb2D> {
    return this.boxes;
  }
}

export function createCenteredBox(x: number, z: number, width: number, depth: number): Aabb2D {
  return {
    minX: x - width / 2,
    maxX: x + width / 2,
    minZ: z - depth / 2,
    maxZ: z + depth / 2,
  };
}
