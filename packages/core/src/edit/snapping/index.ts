import { worldPoint } from "../../coords/points.js";
import { pt } from "../../coords/scalars.js";
import type { WorldPoint } from "../../coords/points.js";
import { buildSnapContext, resolveSnapSettings } from "./context.js";
import { createGapSnapLines, collectGapSnaps } from "./gap-snaps.js";
import {
  SNAP_EPSILON,
  boundsCenter,
  translateBounds,
  translatePoints
} from "./geometry.js";
import { pickGridStepPt, snapToNextMultiple, snapToUnitLattice, snapArcEndpointToLattice, LATTICE_UNIT_PT } from "./grid-snaps.js";
import {
  SNAP_CLUSTER_BREAK_PX,
  collectGuideSnaps,
  collectPointSnaps,
  createEmptySnapBuckets,
  createMinOffset,
  createPointSnapLines,
  createPointerLinesForPointSnap,
  pointSnapOffset
} from "./point-snaps.js";
import {
  snapTargetLabel,
  type Axis,
  type AxisSnapBuckets,
  type AxisSnapCandidate,
  type GapSnapCandidate,
  type LatticeTransform,
  type SelectionGeometry,
  type SnapContext,
  type SnapFeaturePoint,
  type SnapHandlePositionInput,
  type SnapKeyboardNudgeInput,
  type SnapLine,
  type SnapPoint,
  type SnapResult,
  type SnapSelectionTranslationInput,
  type SnapSettings,
  type SnapSettingsPatch,
  type SnapTarget,
  type SnapToolPointerInput
} from "./types.js";

export {
  buildSnapContext,
  pickGridStepPt,
  resolveSnapSettings,
  snapTargetLabel,
  snapToNextMultiple,
  snapToUnitLattice,
  snapArcEndpointToLattice,
  LATTICE_UNIT_PT
};

export {
  boundsFromPoints,
  collectSelectionGeometry,
  collectSelectionGeometryFromBounds,
  collectSourceWorldBounds,
  pathCommandBoundsInWorld,
  selectionSnapPointsFromBounds
} from "./geometry.js";

export type * from "./types.js";

export function snapSelectionTranslation(input: SnapSelectionTranslationInput): SnapResult {
  const settings = effectiveSettings(input.context, input.settings);
  const zero = worldPoint(pt(0), pt(0));

  if (shouldBypassSnapping(settings, input.modifiers)) {
    return { offset: zero, snappedDelta: input.rawDelta, target: null, lines: [] };
  }

  const thresholdWorld = settings.thresholdPx / input.context.zoom;
  const moved = translateSelection(input.selection, input.rawDelta);

  if (settings.objects.enabled) {
    const pair = nearestFeaturePair(moved.featurePoints, input.context.featurePoints, thresholdWorld);
    if (pair) {
      const offset = worldPoint(pt(pair.feature.x - pair.own.x), pt(pair.feature.y - pair.own.y));
      const target = featureTarget(pair.feature);
      return {
        offset,
        snappedDelta: worldPoint(pt(input.rawDelta.x + offset.x), pt(input.rawDelta.y + offset.y)),
        target,
        lines: [targetLine(target.point, target)]
      };
    }
  }

  const firstPass = collectPointGridAndGapSnaps({
    context: input.context,
    settings,
    selection: moved,
    includeGaps: true,
    enabledAxis: input.enabledAxis,
    thresholdWorld,
    clusterBreakWorld: SNAP_CLUSTER_BREAK_PX / input.context.zoom
  });
  const xHeld = firstPass.nearest.x.length > 0;
  const yHeld = firstPass.nearest.y.length > 0;
  const alignmentOffset = worldPoint(pt(firstPass.nearest.x[0]?.offset ?? 0), pt(firstPass.nearest.y[0]?.offset ?? 0));

  const anchor = input.latticeAnchor ?? zero;
  const movedAnchor = worldPoint(pt(anchor.x + input.rawDelta.x), pt(anchor.y + input.rawDelta.y));
  const lattice = latticeFill(
    settings,
    input.latticeTransform ?? settings.latticeTransform,
    movedAnchor,
    worldPoint(pt(movedAnchor.x + alignmentOffset.x), pt(movedAnchor.y + alignmentOffset.y)),
    xHeld,
    yHeld
  );
  const offset = worldPoint(pt(lattice.point.x - movedAnchor.x), pt(lattice.point.y - movedAnchor.y));
  const snapped = translateSelection(moved, offset);

  const secondPass = collectPointGridAndGapSnaps({
    context: input.context,
    settings,
    selection: snapped,
    includeGaps: true,
    enabledAxis: input.enabledAxis,
    thresholdWorld: 0,
    clusterBreakWorld: SNAP_CLUSTER_BREAK_PX / input.context.zoom
  });

  const target = alignmentTarget(firstPass.nearest) ?? (lattice.applied ? { kind: "lattice" as const } : null);
  const lines: SnapLine[] = [
    ...createPointSnapLines(secondPass.nearest),
    ...createGapSnapLines(snapped.bounds, collectGapCandidates(secondPass.nearest))
  ];
  if (target) {
    lines.push(targetLine(boundsCenter(snapped.bounds), target));
  }

  return {
    offset,
    snappedDelta: worldPoint(pt(input.rawDelta.x + offset.x), pt(input.rawDelta.y + offset.y)),
    target,
    lines
  };
}

export function snapHandlePosition(input: SnapHandlePositionInput): SnapResult {
  const settings = effectiveSettings(input.context, input.settings);

  if (shouldBypassSnapping(settings, input.modifiers)) {
    return { offset: worldPoint(pt(0), pt(0)), snappedPoint: input.point, target: null, lines: [] };
  }

  const ownSource = input.allowSelfSnap ? null : input.sourceId ?? null;
  return snapPointWithPrecedence({
    context: input.context,
    settings,
    pointer: input.point,
    referencePoints: ownSource
      ? input.context.referencePoints.filter((point) => point.sourceId !== ownSource)
      : input.context.referencePoints,
    featurePoints: ownSource
      ? input.context.featurePoints.filter((point) => !point.sourceIds.includes(ownSource))
      : input.context.featurePoints,
    latticeTransform: input.latticeTransform ?? settings.latticeTransform
  });
}

export function snapKeyboardNudge(input: SnapKeyboardNudgeInput): SnapResult {
  const fallback = input.direction * input.step;

  let axisDelta = fallback;
  if (input.anchor) {
    const current = input.axis === "x" ? input.anchor.x : input.anchor.y;
    const next = snapToNextMultiple(current, input.step, input.direction);
    axisDelta = next - current;
    if (Math.abs(axisDelta) < input.step * 1e-6) {
      axisDelta = fallback;
    }
  }

  const rawDelta = input.axis === "x"
    ? worldPoint(pt(axisDelta), pt(0))
    : worldPoint(pt(0), pt(axisDelta));

  return {
    offset: worldPoint(pt(0), pt(0)),
    snappedDelta: rawDelta,
    target: null,
    lines: []
  };
}

export function snapToolPointer(input: SnapToolPointerInput): SnapResult {
  const settings = effectiveSettings(input.context, input.settings);

  if (shouldBypassSnapping(settings, input.modifiers)) {
    return { offset: worldPoint(pt(0), pt(0)), snappedPoint: input.pointer, target: null, lines: [] };
  }

  return snapPointWithPrecedence({
    context: input.context,
    settings,
    pointer: input.pointer,
    referencePoints: input.context.referencePoints,
    featurePoints: input.context.featurePoints,
    latticeTransform: settings.latticeTransform
  });
}

export function snapGridPointer(input: SnapToolPointerInput): SnapResult {
  const settings = effectiveSettings(input.context, input.settings);
  if (settings.latticeLock || shouldBypassSnapping(settings, input.modifiers)) {
    return snapToolPointer(input);
  }

  const snappedPoint = snapToUnitLattice(input.pointer, settings.latticeTransform);
  const target: SnapTarget = { kind: "lattice" };
  return {
    offset: worldPoint(pt(snappedPoint.x - input.pointer.x), pt(snappedPoint.y - input.pointer.y)),
    snappedPoint,
    target,
    lines: [{ type: "pointer", axis: "x", from: snappedPoint, to: input.pointer }, targetLine(snappedPoint, target)]
  };
}

function snapPointWithPrecedence({
  context,
  settings,
  pointer,
  referencePoints,
  featurePoints,
  latticeTransform
}: {
  context: SnapContext;
  settings: SnapSettings;
  pointer: WorldPoint;
  referencePoints: SnapPoint[];
  featurePoints: SnapFeaturePoint[];
  latticeTransform: LatticeTransform | undefined;
}): SnapResult {
  const thresholdWorld = settings.thresholdPx / context.zoom;

  if (settings.objects.enabled) {
    const feature = nearestFeature(featurePoints, pointer, thresholdWorld);
    if (feature) {
      const target = featureTarget(feature);
      return {
        offset: worldPoint(pt(target.point.x - pointer.x), pt(target.point.y - pointer.y)),
        snappedPoint: target.point,
        target,
        lines: [targetLine(target.point, target)]
      };
    }
  }

  const firstPass = collectPointAndGuideSnaps({
    context,
    settings,
    selectionPoints: [pointer],
    referencePoints,
    thresholdWorld,
    clusterBreakWorld: SNAP_CLUSTER_BREAK_PX / context.zoom
  });
  const alignmentOffset = pointSnapOffset(firstPass.nearest);
  const aligned = worldPoint(pt(pointer.x + alignmentOffset.x), pt(pointer.y + alignmentOffset.y));
  const lattice = latticeFill(
    settings,
    latticeTransform,
    pointer,
    aligned,
    firstPass.nearest.x.length > 0,
    firstPass.nearest.y.length > 0
  );
  const snappedPoint = lattice.point;

  const secondPass = collectPointAndGuideSnaps({
    context,
    settings,
    selectionPoints: [snappedPoint],
    referencePoints,
    thresholdWorld: 0,
    clusterBreakWorld: SNAP_CLUSTER_BREAK_PX / context.zoom
  });

  const target = alignmentTarget(firstPass.nearest) ?? (lattice.applied ? { kind: "lattice" as const } : null);
  const lines: SnapLine[] = [
    ...createPointSnapLines(secondPass.nearest),
    ...createPointerLinesForPointSnap(secondPass.nearest, snappedPoint)
  ];
  if (target) {
    lines.push(targetLine(snappedPoint, target));
  }

  return {
    offset: worldPoint(pt(snappedPoint.x - pointer.x), pt(snappedPoint.y - pointer.y)),
    snappedPoint,
    target,
    lines
  };
}

function latticeFill(
  settings: SnapSettings,
  transform: LatticeTransform | undefined,
  raw: WorldPoint,
  aligned: WorldPoint,
  xHeld: boolean,
  yHeld: boolean
): { point: WorldPoint; applied: boolean } {
  if (!settings.latticeLock) {
    return { point: aligned, applied: false };
  }
  const lattice = snapToUnitLattice(raw, transform);
  const axisAligned = !transform || (Math.abs(transform.b) < SNAP_EPSILON && Math.abs(transform.c) < SNAP_EPSILON);
  if (axisAligned) {
    return {
      point: worldPoint(pt(xHeld ? aligned.x : lattice.x), pt(yHeld ? aligned.y : lattice.y)),
      applied: !xHeld || !yHeld
    };
  }
  if (xHeld || yHeld) {
    return { point: aligned, applied: false };
  }
  return { point: lattice, applied: true };
}

function nearestFeature(
  featurePoints: readonly SnapFeaturePoint[],
  pointer: WorldPoint,
  thresholdWorld: number
): SnapFeaturePoint | null {
  let best: SnapFeaturePoint | null = null;
  let bestDistance = thresholdWorld + SNAP_EPSILON;
  for (const feature of featurePoints) {
    const distance = Math.hypot(feature.x - pointer.x, feature.y - pointer.y);
    if (distance < bestDistance) {
      best = feature;
      bestDistance = distance;
    }
  }
  return best;
}

function nearestFeaturePair(
  ownPoints: readonly WorldPoint[],
  featurePoints: readonly SnapFeaturePoint[],
  thresholdWorld: number
): { own: WorldPoint; feature: SnapFeaturePoint } | null {
  let best: { own: WorldPoint; feature: SnapFeaturePoint } | null = null;
  let bestDistance = thresholdWorld + SNAP_EPSILON;
  for (const own of ownPoints) {
    for (const feature of featurePoints) {
      const distance = Math.hypot(feature.x - own.x, feature.y - own.y);
      if (distance < bestDistance) {
        best = { own, feature };
        bestDistance = distance;
      }
    }
  }
  return best;
}

function featureTarget(feature: SnapFeaturePoint): SnapTarget & { point: WorldPoint } {
  return { kind: feature.kind, point: worldPoint(pt(feature.x), pt(feature.y)), sourceIds: feature.sourceIds };
}

function alignmentTarget(nearest: AxisSnapBuckets): SnapTarget | null {
  const x = nearest.x[0];
  const y = nearest.y[0];
  const winner: { axis: Axis; candidate: AxisSnapCandidate } | null =
    x && y
      ? Math.abs(x.offset) <= Math.abs(y.offset) ? { axis: "x", candidate: x } : { axis: "y", candidate: y }
      : x ? { axis: "x", candidate: x } : y ? { axis: "y", candidate: y } : null;
  if (!winner) {
    return null;
  }
  return {
    kind: "alignment",
    axis: winner.axis,
    edge: winner.candidate.kind === "gap" ? "gap" : winner.candidate.edge
  };
}

function targetLine(point: WorldPoint, target: SnapTarget): SnapLine {
  return { type: "target", point, label: snapTargetLabel(target) };
}

function translateSelection(selection: SelectionGeometry, delta: WorldPoint): SelectionGeometry {
  return {
    bounds: translateBounds(selection.bounds, delta),
    snapPoints: translatePoints(selection.snapPoints, delta),
    featurePoints: translatePoints(selection.featurePoints, delta)
  };
}

function collectPointGridAndGapSnaps({
  context,
  settings,
  selection,
  includeGaps,
  enabledAxis,
  thresholdWorld,
  clusterBreakWorld
}: {
  context: SnapContext;
  settings: SnapSettings;
  selection: SelectionGeometry;
  includeGaps: boolean;
  enabledAxis?: Axis | null;
  thresholdWorld: number;
  clusterBreakWorld?: number;
}): {
  nearest: AxisSnapBuckets;
} {
  const nearest = createEmptySnapBuckets();
  const minOffset = createMinOffset(thresholdWorld, enabledAxis);

  if (settings.points.enabled) {
    collectPointSnaps({
      selectionPoints: selection.snapPoints,
      referencePoints: context.referencePoints,
      minOffset,
      nearest,
      enabledAxis,
      clusterBreakWorld
    });
  }

  collectGuideSnaps({
    selectionPoints: selection.snapPoints,
    guides: context.guides,
    minOffset,
    nearest,
    enabledAxis
  });

  if (includeGaps && settings.gaps.enabled) {
    collectGapSnaps({
      selectionBounds: selection.bounds,
      visibleGaps: context.visibleGaps,
      minOffset,
      nearest,
      enabledAxis
    });
  }

  return { nearest };
}

function collectPointAndGuideSnaps({
  context,
  settings,
  selectionPoints,
  referencePoints,
  thresholdWorld,
  clusterBreakWorld
}: {
  context: SnapContext;
  settings: SnapSettings;
  selectionPoints: WorldPoint[];
  referencePoints: SnapPoint[];
  thresholdWorld: number;
  clusterBreakWorld?: number;
}): {
  nearest: AxisSnapBuckets;
} {
  const nearest = createEmptySnapBuckets();
  const minOffset = createMinOffset(thresholdWorld, null);

  if (settings.points.enabled) {
    collectPointSnaps({
      selectionPoints,
      referencePoints,
      minOffset,
      nearest,
      enabledAxis: null,
      clusterBreakWorld
    });
  }

  collectGuideSnaps({
    selectionPoints,
    guides: context.guides,
    minOffset,
    nearest,
    enabledAxis: null
  });

  return {
    nearest
  };
}

function collectGapCandidates(nearest: AxisSnapBuckets): GapSnapCandidate[] {
  return [...nearest.x, ...nearest.y].filter((snap): snap is GapSnapCandidate => snap.kind === "gap");
}

function shouldBypassSnapping(settings: SnapSettings, modifiers?: { ctrlOrMeta: boolean }): boolean {
  return settings.bypassWithCtrlOrMeta && Boolean(modifiers?.ctrlOrMeta);
}

function effectiveSettings(context: SnapContext, patch?: SnapSettingsPatch): SnapSettings {
  return resolveSnapSettings(patch, context.settings);
}
