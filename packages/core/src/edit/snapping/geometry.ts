import { worldBounds, worldPoint } from "../../coords/points.js";
import { pt } from "../../coords/scalars.js";
import type {
  SceneElement,
  ScenePathCommand,
  SceneText
} from "../../semantic/types.js";
import type { WorldBounds, WorldPoint } from "../../coords/points.js";
import type {
  SelectionGeometry,
  SelectionSnapPoint,
  SnapBounds,
  SnapFeatureKind,
  SnapFeaturePoint,
  SnapPoint,
  SnapSegment
} from "./types.js";

export const SNAP_EPSILON = 1e-6;

type AffineFrame = { a: number; b: number; c: number; d: number; e: number; f: number };

function mapPoint(point: WorldPoint, transform: AffineFrame | undefined): WorldPoint {
  if (!transform) {
    return worldPoint(pt(point.x), pt(point.y));
  }
  return worldPoint(
    pt(transform.a * point.x + transform.c * point.y + transform.e),
    pt(transform.b * point.x + transform.d * point.y + transform.f)
  );
}

export function mergeBounds(a: WorldBounds, b: WorldBounds): WorldBounds {
  return worldBounds(
    pt(Math.min(a.minX, b.minX)),
    pt(Math.min(a.minY, b.minY)),
    pt(Math.max(a.maxX, b.maxX)),
    pt(Math.max(a.maxY, b.maxY))
  );
}

export function boundsCenter(bounds: WorldBounds): WorldPoint {
  return worldPoint(
    pt((bounds.minX + bounds.maxX) / 2),
    pt((bounds.minY + bounds.maxY) / 2)
  );
}

export function boundsFromPoints(a: WorldPoint, b: WorldPoint): WorldBounds {
  return worldBounds(
    pt(Math.min(a.x, b.x)),
    pt(Math.min(a.y, b.y)),
    pt(Math.max(a.x, b.x)),
    pt(Math.max(a.y, b.y))
  );
}

export function translateBounds(bounds: WorldBounds, delta: WorldPoint): WorldBounds {
  return worldBounds(
    pt(bounds.minX + delta.x),
    pt(bounds.minY + delta.y),
    pt(bounds.maxX + delta.x),
    pt(bounds.maxY + delta.y)
  );
}

export function translatePoints<T extends WorldPoint>(points: readonly T[], delta: WorldPoint): T[] {
  return points.map((point) => ({
    ...point,
    ...worldPoint(pt(point.x + delta.x), pt(point.y + delta.y))
  }));
}

export function expandBounds(bounds: WorldBounds, padding: number): WorldBounds {
  return worldBounds(
    pt(bounds.minX - padding),
    pt(bounds.minY - padding),
    pt(bounds.maxX + padding),
    pt(bounds.maxY + padding)
  );
}

export function boundsIntersect(a: WorldBounds, b: WorldBounds): boolean {
  return !(
    a.maxX < b.minX - SNAP_EPSILON ||
    b.maxX < a.minX - SNAP_EPSILON ||
    a.maxY < b.minY - SNAP_EPSILON ||
    b.maxY < a.minY - SNAP_EPSILON
  );
}

export function rangeIntersection(a: [number, number], b: [number, number]): [number, number] | null {
  const lo = Math.max(a[0], b[0]);
  const hi = Math.min(a[1], b[1]);
  return hi < lo - SNAP_EPSILON ? null : [lo, hi];
}

export function rangesOverlap(a: [number, number], b: [number, number]): boolean {
  return rangeIntersection(a, b) !== null;
}

export function selectionSnapPointsFromBounds(bounds: WorldBounds): SelectionSnapPoint[] {
  const center = boundsCenter(bounds);
  return [
    { ...worldPoint(pt(bounds.minX), pt(bounds.minY)), role: "corner" },
    { ...worldPoint(pt(bounds.maxX), pt(bounds.minY)), role: "corner" },
    { ...worldPoint(pt(bounds.minX), pt(bounds.maxY)), role: "corner" },
    { ...worldPoint(pt(bounds.maxX), pt(bounds.maxY)), role: "corner" },
    { ...center, role: "center" }
  ];
}

export function collectSourceWorldBounds(elements: SceneElement[]): Map<string, SnapBounds> {
  const boundsBySource = new Map<string, SnapBounds>();

  for (const element of elements) {
    if (element.adornment) {
      continue;
    }
    const bounds = elementBoundsInWorld(element);
    if (!bounds) continue;
    addBoundsForSourceId(boundsBySource, element.sourceRef.sourceId, bounds);
    if (element.matrixCell) {
      addBoundsForSourceId(boundsBySource, element.matrixCell.matrixSourceId, bounds);
    }
  }

  return boundsBySource;
}

export function collectSourceReferenceBounds(elements: SceneElement[]): Map<string, SnapBounds> {
  const boundsBySource = new Map<string, SnapBounds>();

  for (const element of elements) {
    if (element.adornment) {
      continue;
    }
    if (!isElementReferenceSnappable(element)) {
      continue;
    }

    const bounds = elementBoundsInWorld(element);
    if (!bounds) continue;
    addBoundsForSourceId(boundsBySource, element.sourceRef.sourceId, bounds);
    if (element.matrixCell) {
      addBoundsForSourceId(boundsBySource, element.matrixCell.matrixSourceId, bounds);
    }
  }

  return boundsBySource;
}

function addBoundsForSourceId(boundsBySource: Map<string, SnapBounds>, sourceId: string, bounds: WorldBounds): void {
  const normalized = sourceId.trim();
  if (normalized.length === 0) {
    return;
  }
  const existing = boundsBySource.get(normalized);
  const merged = existing ? mergeBounds(existing, bounds) : bounds;
  boundsBySource.set(normalized, {
    ...merged,
    sourceId: normalized
  });
}

export function collectSourceSnapPoints(boundsBySource: Iterable<SnapBounds>): SnapPoint[] {
  const points: SnapPoint[] = [];

  for (const bounds of boundsBySource) {
    const { sourceId } = bounds;
    points.push(
      { ...worldPoint(pt(bounds.minX), pt(bounds.minY)), sourceId, role: "corner", edgeX: "left", edgeY: "bottom" },
      { ...worldPoint(pt(bounds.maxX), pt(bounds.minY)), sourceId, role: "corner", edgeX: "right", edgeY: "bottom" },
      { ...worldPoint(pt(bounds.minX), pt(bounds.maxY)), sourceId, role: "corner", edgeX: "left", edgeY: "top" },
      { ...worldPoint(pt(bounds.maxX), pt(bounds.maxY)), sourceId, role: "corner", edgeX: "right", edgeY: "top" },
      { ...boundsCenter(bounds), sourceId, role: "center", edgeX: "center", edgeY: "center" }
    );
  }

  return points;
}

export function collectSourceFeaturePoints(elements: readonly SceneElement[]): SnapFeaturePoint[] {
  const points: SnapFeaturePoint[] = [];

  for (const element of elements) {
    if (element.adornment) {
      continue;
    }
    const sourceId = element.sourceRef.sourceId.trim();
    if (sourceId.length === 0) {
      continue;
    }
    const feature = (point: WorldPoint, kind: SnapFeatureKind): SnapFeaturePoint => ({
      ...mapPoint(point, element.transform),
      kind,
      sourceIds: [sourceId]
    });

    if (element.kind === "Circle" || element.kind === "Ellipse") {
      points.push(feature(element.center, "center"));
      continue;
    }
    if (element.kind !== "Path") {
      continue;
    }

    for (const subpath of splitSubpaths(element.commands)) {
      const last = subpath.vertices.length - 1;
      subpath.vertices.forEach((vertex, index) => {
        const isEnd = !subpath.closed && (index === 0 || index === last);
        points.push(feature(vertex, isEnd ? "endpoint" : "corner"));
      });
    }
  }

  return points;
}

export function collectSourceStraightSegments(elements: readonly SceneElement[]): SnapSegment[] {
  const segments: SnapSegment[] = [];

  for (const element of elements) {
    if (element.adornment || element.kind !== "Path") {
      continue;
    }
    const sourceId = element.sourceRef.sourceId.trim();
    if (sourceId.length === 0) {
      continue;
    }

    let previous: WorldPoint | null = null;
    let subpathStart: WorldPoint | null = null;
    for (const command of element.commands) {
      if (command.kind === "Z") {
        if (previous && subpathStart) {
          segments.push({ sourceId, from: mapPoint(previous, element.transform), to: mapPoint(subpathStart, element.transform) });
        }
        previous = subpathStart;
        continue;
      }
      if (command.kind === "M") {
        subpathStart = command.to;
      } else if (command.kind === "L" && previous) {
        segments.push({ sourceId, from: mapPoint(previous, element.transform), to: mapPoint(command.to, element.transform) });
      }
      previous = command.to;
    }
  }

  return segments;
}

export function collectSegmentIntersections(segments: readonly SnapSegment[]): SnapFeaturePoint[] {
  const points: SnapFeaturePoint[] = [];

  for (let i = 0; i < segments.length; i += 1) {
    const first = segments[i];
    const r = { x: first.to.x - first.from.x, y: first.to.y - first.from.y };
    for (let j = i + 1; j < segments.length; j += 1) {
      const second = segments[j];
      if (second.sourceId === first.sourceId) {
        continue;
      }
      if (!boundsIntersect(boundsFromPoints(first.from, first.to), boundsFromPoints(second.from, second.to))) {
        continue;
      }
      const s = { x: second.to.x - second.from.x, y: second.to.y - second.from.y };
      const denominator = r.x * s.y - r.y * s.x;
      if (Math.abs(denominator) < SNAP_EPSILON) {
        continue;
      }
      const qp = { x: second.from.x - first.from.x, y: second.from.y - first.from.y };
      const t = (qp.x * s.y - qp.y * s.x) / denominator;
      const u = (qp.x * r.y - qp.y * r.x) / denominator;
      if (t <= SNAP_EPSILON || t >= 1 - SNAP_EPSILON || u <= SNAP_EPSILON || u >= 1 - SNAP_EPSILON) {
        continue;
      }
      points.push({
        ...worldPoint(pt(first.from.x + t * r.x), pt(first.from.y + t * r.y)),
        kind: "intersection",
        sourceIds: [first.sourceId, second.sourceId]
      });
    }
  }

  return points;
}

function splitSubpaths(commands: readonly ScenePathCommand[]): Array<{ vertices: WorldPoint[]; closed: boolean }> {
  const subpaths: Array<{ vertices: WorldPoint[]; closed: boolean }> = [];
  let current: { vertices: WorldPoint[]; closed: boolean } | null = null;

  for (const command of commands) {
    if (command.kind === "Z") {
      if (current) {
        current.closed = true;
      }
      current = null;
      continue;
    }
    if (command.kind === "M" || !current) {
      current = { vertices: [], closed: false };
      subpaths.push(current);
    }
    current.vertices.push(command.to);
  }

  return subpaths;
}

export function collectSelectionGeometryFromBounds(
  boundsBySource: ReadonlyMap<string, SnapBounds>,
  selectedSourceIds: readonly string[],
  elements: readonly SceneElement[]
): SelectionGeometry | null {
  let mergedBounds: WorldBounds | null = null;

  for (const sourceId of selectedSourceIds) {
    const sourceBounds = boundsBySource.get(sourceId);
    if (!sourceBounds) continue;
    mergedBounds = mergedBounds ? mergeBounds(mergedBounds, sourceBounds) : sourceBounds;
  }

  if (!mergedBounds) {
    return null;
  }

  const selected = new Set(selectedSourceIds);
  const featurePoints = collectSourceFeaturePoints(
    elements.filter((element) => selected.has(element.sourceRef.sourceId.trim()))
  ).map((point) => worldPoint(pt(point.x), pt(point.y)));

  return {
    bounds: mergedBounds,
    snapPoints: selectionSnapPointsFromBounds(mergedBounds),
    featurePoints
  };
}

export function collectSelectionGeometry(
  elements: SceneElement[],
  selectedSourceIds: readonly string[]
): SelectionGeometry | null {
  const boundsBySource = collectSourceWorldBounds(elements);
  return collectSelectionGeometryFromBounds(boundsBySource, selectedSourceIds, elements);
}

function elementBoundsInWorld(element: SceneElement): WorldBounds | null {
  if (element.kind === "Path") {
    const bounds = pathCommandBoundsInWorld(element.commands);
    if (!bounds) {
      return null;
    }
    return element.transform ? transformBounds(bounds, element.transform) : bounds;
  }

  if (element.kind === "Circle") {
    const bounds = worldBounds(
      pt(element.center.x - element.radius),
      pt(element.center.y - element.radius),
      pt(element.center.x + element.radius),
      pt(element.center.y + element.radius)
    );
    if (!element.transform) return bounds;
    const frame = element.transform;
    const cx = frame.a * element.center.x + frame.c * element.center.y + frame.e;
    const cy = frame.b * element.center.x + frame.d * element.center.y + frame.f;
    const rx = element.radius * Math.hypot(frame.a, frame.c);
    const ry = element.radius * Math.hypot(frame.b, frame.d);
    return worldBounds(pt(cx - rx), pt(cy - ry), pt(cx + rx), pt(cy + ry));
  }

  if (element.kind === "Ellipse") {
    const bounds = computeEllipseBounds(element.center.x, element.center.y, element.rx, element.ry, element.rotation ?? 0);
    return element.transform ? transformBounds(bounds, element.transform) : bounds;
  }

  const bounds = textBoundsInWorld(element);
  return element.transform ? transformBounds(bounds, element.transform) : bounds;
}

function isElementReferenceSnappable(element: SceneElement): boolean {
  if (element.kind !== "Path") {
    return true;
  }

  return pathIsClosed(element.commands);
}

function pathIsClosed(commands: readonly ScenePathCommand[]): boolean {
  return commands.some((command) => command.kind === "Z");
}

function textBoundsInWorld(element: SceneText): WorldBounds {
  const width = element.nodeVisualWidth ?? element.textBlockWidth ?? estimateTextBlockWidth(element.text, element.style.fontSize);
  const lineCount = Math.max(1, element.text.split("\n").length);
  const height = element.nodeVisualHeight ?? element.textBlockHeight ?? lineCount * element.style.fontSize * 1.15;

  return computeRotatedRectBounds(
    element.position.x,
    element.position.y,
    width,
    height,
    element.rotation ?? 0
  );
}

export function pathCommandBoundsInWorld(commands: readonly ScenePathCommand[]): WorldBounds | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let previous: WorldPoint | null = null;
  let subpathStart: WorldPoint | null = null;

  const includeX = (x: number) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
  };
  const includeY = (y: number) => {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  };
  const includePoint = (point: WorldPoint) => {
    includeX(point.x);
    includeY(point.y);
  };

  for (const command of commands) {
    if (command.kind === "Z") {
      previous = subpathStart;
      continue;
    }

    if (command.kind === "M") {
      subpathStart = command.to;
    }

    if (command.kind === "C") {
      if (previous) {
        for (const x of cubicAxisExtrema(previous.x, command.c1.x, command.c2.x, command.to.x)) {
          includeX(x);
        }
        for (const y of cubicAxisExtrema(previous.y, command.c1.y, command.c2.y, command.to.y)) {
          includeY(y);
        }
      } else {
        includePoint(command.c1);
        includePoint(command.c2);
      }
    }

    if (command.kind === "A" && previous) {
      const arc = arcBounds(previous, command);
      includeX(arc.minX);
      includeX(arc.maxX);
      includeY(arc.minY);
      includeY(arc.maxY);
    }

    includePoint(command.to);
    previous = command.to;
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
    return null;
  }

  return worldBounds(pt(minX), pt(minY), pt(maxX), pt(maxY));
}

function cubicAxisExtrema(p0: number, c1: number, c2: number, p3: number): number[] {
  const a = 3 * (-p0 + 3 * c1 - 3 * c2 + p3);
  const b = 6 * (p0 - 2 * c1 + c2);
  const c = 3 * (c1 - p0);

  const ts: number[] = [];
  if (Math.abs(a) < SNAP_EPSILON) {
    if (Math.abs(b) > SNAP_EPSILON) {
      ts.push(-c / b);
    }
  } else {
    const discriminant = b * b - 4 * a * c;
    if (discriminant >= 0) {
      const sqrtD = Math.sqrt(discriminant);
      ts.push((-b + sqrtD) / (2 * a), (-b - sqrtD) / (2 * a));
    }
  }

  const values: number[] = [];
  for (const t of ts) {
    if (t <= SNAP_EPSILON || t >= 1 - SNAP_EPSILON) {
      continue;
    }
    const u = 1 - t;
    values.push(u * u * u * p0 + 3 * u * u * t * c1 + 3 * u * t * t * c2 + t * t * t * p3);
  }
  return values;
}

function arcBounds(
  from: WorldPoint,
  command: { rx: number; ry: number; xAxisRotation: number; largeArc: boolean; sweep: boolean; to: WorldPoint }
): { minX: number; minY: number; maxX: number; maxY: number } {
  const endpointsOnly = {
    minX: Math.min(from.x, command.to.x),
    minY: Math.min(from.y, command.to.y),
    maxX: Math.max(from.x, command.to.x),
    maxY: Math.max(from.y, command.to.y)
  };

  let rx = Math.abs(command.rx);
  let ry = Math.abs(command.ry);
  if (rx < SNAP_EPSILON || ry < SNAP_EPSILON) {
    return endpointsOnly;
  }

  const phi = (command.xAxisRotation * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);

  const dx = (from.x - command.to.x) / 2;
  const dy = (from.y - command.to.y) / 2;
  const x1p = cosPhi * dx + sinPhi * dy;
  const y1p = -sinPhi * dx + cosPhi * dy;

  if (Math.abs(x1p) < SNAP_EPSILON && Math.abs(y1p) < SNAP_EPSILON) {
    return endpointsOnly;
  }

  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const scale = Math.sqrt(lambda);
    rx *= scale;
    ry *= scale;
  }

  const rxSq = rx * rx;
  const rySq = ry * ry;
  const numerator = rxSq * rySq - rxSq * y1p * y1p - rySq * x1p * x1p;
  const denominator = rxSq * y1p * y1p + rySq * x1p * x1p;
  const factor =
    (command.largeArc !== command.sweep ? 1 : -1) *
    Math.sqrt(Math.max(0, numerator / denominator));
  const cxp = (factor * rx * y1p) / ry;
  const cyp = (-factor * ry * x1p) / rx;

  const cx = cosPhi * cxp - sinPhi * cyp + (from.x + command.to.x) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (from.y + command.to.y) / 2;

  const startAngle = Math.atan2((y1p - cyp) / ry, (x1p - cxp) / rx);
  const endAngle = Math.atan2((-y1p - cyp) / ry, (-x1p - cxp) / rx);
  let sweepAngle = endAngle - startAngle;
  if (command.sweep && sweepAngle < 0) {
    sweepAngle += 2 * Math.PI;
  } else if (!command.sweep && sweepAngle > 0) {
    sweepAngle -= 2 * Math.PI;
  }

  const angleOnArc = (angle: number): boolean => {
    let delta = angle - startAngle;
    const twoPi = 2 * Math.PI;
    delta = ((delta % twoPi) + twoPi) % twoPi;
    return command.sweep ? delta <= sweepAngle : delta - twoPi >= sweepAngle;
  };

  const bounds = { ...endpointsOnly };
  const includeAngle = (angle: number) => {
    if (!angleOnArc(angle)) {
      return;
    }
    const x = cx + rx * Math.cos(angle) * cosPhi - ry * Math.sin(angle) * sinPhi;
    const y = cy + rx * Math.cos(angle) * sinPhi + ry * Math.sin(angle) * cosPhi;
    bounds.minX = Math.min(bounds.minX, x);
    bounds.maxX = Math.max(bounds.maxX, x);
    bounds.minY = Math.min(bounds.minY, y);
    bounds.maxY = Math.max(bounds.maxY, y);
  };

  const thetaX = Math.atan2(-ry * sinPhi, rx * cosPhi);
  const thetaY = Math.atan2(ry * cosPhi, rx * sinPhi);
  includeAngle(thetaX);
  includeAngle(thetaX + Math.PI);
  includeAngle(thetaY);
  includeAngle(thetaY + Math.PI);

  return bounds;
}

function computeEllipseBounds(cx: number, cy: number, rx: number, ry: number, rotation: number): WorldBounds {
  const theta = (rotation * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const extentX = Math.sqrt(rx * rx * cos * cos + ry * ry * sin * sin);
  const extentY = Math.sqrt(rx * rx * sin * sin + ry * ry * cos * cos);

  return worldBounds(pt(cx - extentX), pt(cy - extentY), pt(cx + extentX), pt(cy + extentY));
}

function computeRotatedRectBounds(cx: number, cy: number, width: number, height: number, rotation: number): WorldBounds {
  const halfWidth = width / 2;
  const halfHeight = height / 2;

  if (Math.abs(rotation) <= 1e-6) {
    return worldBounds(pt(cx - halfWidth), pt(cy - halfHeight), pt(cx + halfWidth), pt(cy + halfHeight));
  }

  const theta = (rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(theta));
  const sin = Math.abs(Math.sin(theta));
  const extentX = halfWidth * cos + halfHeight * sin;
  const extentY = halfWidth * sin + halfHeight * cos;

  return worldBounds(pt(cx - extentX), pt(cy - extentY), pt(cx + extentX), pt(cy + extentY));
}

function transformBounds(bounds: WorldBounds, transform: AffineFrame): WorldBounds {
  const corners: WorldPoint[] = [
    worldPoint(pt(bounds.minX), pt(bounds.minY)),
    worldPoint(pt(bounds.maxX), pt(bounds.minY)),
    worldPoint(pt(bounds.maxX), pt(bounds.maxY)),
    worldPoint(pt(bounds.minX), pt(bounds.maxY))
  ];
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const point of corners) {
    const mapped = mapPoint(point, transform);
    minX = Math.min(minX, mapped.x);
    minY = Math.min(minY, mapped.y);
    maxX = Math.max(maxX, mapped.x);
    maxY = Math.max(maxY, mapped.y);
  }
  return worldBounds(pt(minX), pt(minY), pt(maxX), pt(maxY));
}

function estimateTextBlockWidth(text: string, fontSize: number): number {
  const lines = text.split("\n");
  const maxChars = lines.reduce((max, line) => Math.max(max, line.length), 0);
  if (maxChars <= 0) return 0;
  return maxChars * fontSize * 0.7;
}

export function shiftPathCommand(command: ScenePathCommand, delta: WorldPoint): ScenePathCommand {
  if (command.kind === "Z") {
    return command;
  }
  if (command.kind === "A") {
    return {
      ...command,
      to: worldPoint(pt(command.to.x + delta.x), pt(command.to.y + delta.y))
    };
  }
  if (command.kind === "C") {
    return {
      ...command,
      c1: worldPoint(pt(command.c1.x + delta.x), pt(command.c1.y + delta.y)),
      c2: worldPoint(pt(command.c2.x + delta.x), pt(command.c2.y + delta.y)),
      to: worldPoint(pt(command.to.x + delta.x), pt(command.to.y + delta.y))
    };
  }
  return {
    ...command,
    to: worldPoint(pt(command.to.x + delta.x), pt(command.to.y + delta.y))
  };
}
