import { pt, worldPoint, type WorldBounds } from "../coords/index.js";
import { applyMatrix, inverseMatrix } from "../semantic/transform.js";
import type { WorldTransform } from "../coords/transforms.js";
import { LATTICE_UNIT_PT } from "./snapping/grid-snaps.js";
import { PT_PER_CM } from "../coords/source.js";
import type { InspectorProperty } from "./inspector/types.js";

export type AxisLatticeScale = { x: number | null; y: number | null };

export function axisLatticeScale(frame: WorldTransform): AxisLatticeScale {
  return {
    x: Math.abs(frame.b) < 1e-9 ? Math.abs(frame.a) * LATTICE_UNIT_PT : null,
    y: Math.abs(frame.c) < 1e-9 ? Math.abs(frame.d) * LATTICE_UNIT_PT : null
  };
}

export function latticeStepCentimetres(frame: WorldTransform): { x: number; y: number } {
  const centimetres = (stepX: number, stepY: number) =>
    Number((Math.hypot(stepX, stepY) * LATTICE_UNIT_PT / PT_PER_CM).toFixed(3));
  return { x: centimetres(frame.a, frame.b), y: centimetres(frame.c, frame.d) };
}

type ShiftField = Extract<InspectorProperty, { kind: "number" }>;

export function latticeShiftField(field: Omit<ShiftField, "unit" | "ptPerUnit" | "value" | "defaultValue" | "step"> & {
  valuePt: number;
  defaultPt: number;
}, ptPerUnit: number | null): ShiftField {
  const { valuePt, defaultPt, ...rest } = field;
  if (ptPerUnit === null) {
    return { ...rest, value: valuePt, defaultValue: defaultPt, step: 0.1, unit: "pt", readOnlyReason: "This figure's lattice is skewed on this axis; move the element on the canvas instead." };
  }
  return { ...rest, value: valuePt / ptPerUnit, defaultValue: defaultPt / ptPerUnit, step: 0.25, ptPerUnit };
}

export type LatticeBounds = { x: number; y: number; width: number; height: number };

export function boundsInLatticeUnits(bounds: WorldBounds, frame: WorldTransform): LatticeBounds | null {
  const inverse = inverseMatrix(frame);
  if (!inverse) return null;
  const corners = [[bounds.minX, bounds.minY], [bounds.minX, bounds.maxY],
    [bounds.maxX, bounds.minY], [bounds.maxX, bounds.maxY]].map(([x, y]) => applyMatrix(inverse, worldPoint(pt(x), pt(y))));
  const x = Math.min(...corners.map(point => point.x)) / LATTICE_UNIT_PT;
  const y = Math.min(...corners.map(point => point.y)) / LATTICE_UNIT_PT;
  return { x, y, width: Math.max(...corners.map(point => point.x)) / LATTICE_UNIT_PT - x,
    height: Math.max(...corners.map(point => point.y)) / LATTICE_UNIT_PT - y };
}
