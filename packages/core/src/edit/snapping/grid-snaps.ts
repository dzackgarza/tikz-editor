import { worldPoint } from "../../coords/points.js";
import { pt } from "../../coords/scalars.js";
import type { WorldPoint } from "../../coords/points.js";

const GRID_STEPS_CM = [1, 2, 5, 10, 20, 50];
export const LATTICE_UNIT_PT = 28.4527559055;
const PT_PER_CM = LATTICE_UNIT_PT;

export function pickGridStepPt(scale: number, targetPixels: number): number {
  const minStepPt = targetPixels / Math.max(scale, 1e-6);

  for (const stepCm of GRID_STEPS_CM) {
    const stepPt = stepCm * PT_PER_CM;
    if (stepPt >= minStepPt) {
      return stepPt;
    }
  }

  return GRID_STEPS_CM[GRID_STEPS_CM.length - 1] * PT_PER_CM;
}

export function snapToNextMultiple(value: number, step: number, direction: -1 | 1): number {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) {
    return value + direction * step;
  }

  const normalized = value / step;
  const epsilon = 1e-9;
  const biased = normalized + direction * epsilon;
  const nextIndex = direction > 0 ? Math.ceil(biased) : Math.floor(biased);
  return nextIndex * step;
}

export function snapToUnitLattice(point: WorldPoint, transform?: import("./types.js").LatticeTransform): WorldPoint {
  const frame = transform ?? { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  const det = frame.a * frame.d - frame.b * frame.c;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return point;
  const dx = point.x - frame.e;
  const dy = point.y - frame.f;
  const x = Math.round((frame.d * dx - frame.c * dy) / det / LATTICE_UNIT_PT) * LATTICE_UNIT_PT;
  const y = Math.round((-frame.b * dx + frame.a * dy) / det / LATTICE_UNIT_PT) * LATTICE_UNIT_PT;
  return worldPoint(pt(frame.a * x + frame.c * y + frame.e), pt(frame.b * x + frame.d * y + frame.f));
}

export type LatticeArcEndpoint = { kind: "point"; point: WorldPoint } | { kind: "unavailable"; reason: string };

export function snapArcEndpointToLattice(center: WorldPoint, start: WorldPoint, pointer: WorldPoint, transform?: import("./types.js").LatticeTransform): LatticeArcEndpoint {
  if (transform) {
    const determinant = transform.a * transform.d - transform.b * transform.c;
    if (Math.abs(determinant) < 1e-12) return { kind: "unavailable", reason: "Restore an invertible figure transform before constructing an arc." };
    const local = (point: WorldPoint) => { const x = point.x - transform.e, y = point.y - transform.f; return worldPoint(pt((transform.d * x - transform.c * y) / determinant), pt((-transform.b * x + transform.a * y) / determinant)); };
    const result = snapArcEndpointToLattice(local(center), local(start), local(pointer));
    return result.kind === "unavailable" ? result : { kind: "point", point: worldPoint(pt(transform.a * result.point.x + transform.c * result.point.y + transform.e), pt(transform.b * result.point.x + transform.d * result.point.y + transform.f)) };
  }
  const cx = center.x / LATTICE_UNIT_PT, cy = center.y / LATTICE_UNIT_PT;
  const sx = start.x / LATTICE_UNIT_PT, sy = start.y / LATTICE_UNIT_PT;
  if ([cx, cy, sx, sy].some((value) => Math.abs(value - Math.round(value)) > 1e-7)) {
    return { kind: "unavailable", reason: "The arc center and start must be lattice points. Disable lattice lock to use these coordinates." };
  }
  const dx = Math.round(sx - cx), dy = Math.round(sy - cy);
  const radiusSquared = dx * dx + dy * dy;
  if (!(radiusSquared > 0) || !Number.isSafeInteger(radiusSquared)) return { kind: "unavailable", reason: "Choose a distinct lattice start point within the supported coordinate range." };
  const radius = Math.sqrt(radiusSquared);
  const candidates: Array<[number, number]> = [];
  const include = (x: number, y: number) => { candidates.push([x,y], [x,-y], [-x,y], [-x,-y], [y,x], [y,-x], [-y,x], [-y,-x]); };
  include(dx, dy);
  if (radius <= 4096) {
    for (let x = 0; x <= Math.floor(radius); x += 1) {
      const y = Math.round(Math.sqrt(radiusSquared - x * x));
      if (x * x + y * y === radiusSquared) include(x, y);
    }
  }
  const angle = Math.atan2(pointer.y - center.y, pointer.x - center.x);
  let best = candidates[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const distance = Math.abs(Math.atan2(Math.sin(Math.atan2(candidate[1],candidate[0]) - angle), Math.cos(Math.atan2(candidate[1],candidate[0]) - angle)));
    if (distance < bestDistance) { best = candidate; bestDistance = distance; }
  }
  return { kind: "point", point: worldPoint(pt((Math.round(cx) + best[0]) * LATTICE_UNIT_PT), pt((Math.round(cy) + best[1]) * LATTICE_UNIT_PT)) };
}
