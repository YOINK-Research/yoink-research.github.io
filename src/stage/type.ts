import * as THREE from 'three';
import raw from './type-data.json';

export interface WordData { x0: number; x1: number; y0: number; y1: number; g: { c: string; x0: number; x1: number; y0: number; y1: number; d: string }[] }
export const WORDS = raw as unknown as Record<string, WordData>;

const RE = /([MLQCZ])([^MLQCZ]*)/g;

/** Outline data to shapes. Cap height is 1, baseline at y = 0. */
export function glyphShapes(d: string): THREE.Shape[] {
  const sp = new THREE.ShapePath();
  for (const m of d.matchAll(RE)) {
    const v = m[2].trim() ? m[2].trim().split(/\s+/).map(Number) : [];
    if (m[1] === 'M') sp.moveTo(v[0], v[1]);
    else if (m[1] === 'L') sp.lineTo(v[0], v[1]);
    else if (m[1] === 'Q') sp.quadraticCurveTo(v[0], v[1], v[2], v[3]);
    else if (m[1] === 'C') sp.bezierCurveTo(v[0], v[1], v[2], v[3], v[4], v[5]);
  }
  // TrueType outers run clockwise. Classify by containment instead of trusting winding.
  const paths = sp.subPaths.map((p) => {
    const pts = p.getPoints(10);
    return { p, pts, a: Math.abs(THREE.ShapeUtils.area(pts)) };
  }).sort((a, b) => b.a - a.a);
  const shapes: { s: THREE.Shape; pts: THREE.Vector2[] }[] = [];
  for (const { p, pts } of paths) {
    const host = shapes.find((s) => THREE.ShapeUtils.isClockWise(pts) !== THREE.ShapeUtils.isClockWise(s.pts) && inside(pts[0], s.pts));
    if (host) {
      const hole = new THREE.Path();
      hole.curves = p.curves;
      host.s.holes.push(hole);
    } else {
      const s = new THREE.Shape();
      s.curves = p.curves;
      shapes.push({ s, pts });
    }
  }
  return shapes.map((s) => s.s);
}

function inside(p: THREE.Vector2, poly: THREE.Vector2[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

/** One flat geometry for a whole word. */
export function wordGeometry(id: string, segments = 12): THREE.BufferGeometry {
  const shapes = WORDS[id].g.flatMap((g) => glyphShapes(g.d));
  return new THREE.ShapeGeometry(shapes, segments);
}
