import { buildVisibleGaps } from "./gap-snaps.js";
import {
  boundsIntersect,
  collectSegmentIntersections,
  collectSourceFeaturePoints,
  collectSourceReferenceBounds,
  collectSourceSnapPoints,
  collectSourceStraightSegments,
  expandBounds
} from "./geometry.js";
import {
  DEFAULT_SNAP_SETTINGS,
  type BuildSnapContextInput,
  type SnapBounds,
  type SnapContext,
  type SnapSettings,
  type SnapSettingsPatch
} from "./types.js";
import type { WorldBounds, WorldPoint } from "../../coords/points.js";

export function resolveSnapSettings(patch?: SnapSettingsPatch, base: SnapSettings = DEFAULT_SNAP_SETTINGS): SnapSettings {
  if (!patch) {
    return {
      ...base,
      objects: { ...base.objects },
      points: { ...base.points },
      gaps: { ...base.gaps }
    };
  }

  return {
    latticeLock: patch.latticeLock ?? base.latticeLock,
    latticeTransform: patch.latticeTransform ?? base.latticeTransform,
    thresholdPx: patch.thresholdPx ?? base.thresholdPx,
    objects: {
      enabled: patch.objects?.enabled ?? base.objects.enabled
    },
    points: {
      enabled: patch.points?.enabled ?? base.points.enabled
    },
    gaps: {
      enabled: patch.gaps?.enabled ?? base.gaps.enabled,
      maxPairsPerAxis: patch.gaps?.maxPairsPerAxis ?? base.gaps.maxPairsPerAxis
    },
    bypassWithCtrlOrMeta: patch.bypassWithCtrlOrMeta ?? base.bypassWithCtrlOrMeta,
    viewportPaddingPx: patch.viewportPaddingPx ?? base.viewportPaddingPx
  };
}

export function buildSnapContext(input: BuildSnapContextInput): SnapContext {
  const settings = resolveSnapSettings(input.settings);
  const zoom = Math.max(input.zoom, 1e-6);
  const selectedSet = new Set(input.selectedSourceIds);
  const viewportWorld = input.viewportWorld ?? null;
  const viewportPaddingWorld = settings.viewportPaddingPx / zoom;
  const viewportFilter = viewportWorld ? expandBounds(viewportWorld, viewportPaddingWorld) : null;

  const sourceBounds = collectSourceReferenceBounds(input.sceneElements);
  const referenceBounds: SnapBounds[] = [];

  for (const bounds of sourceBounds.values()) {
    if (selectedSet.has(bounds.sourceId)) {
      continue;
    }

    if (viewportFilter && !boundsIntersect(bounds, viewportFilter)) {
      continue;
    }

    referenceBounds.push(bounds);
  }

  const referencePoints = collectSourceSnapPoints(referenceBounds);
  const unselected = input.sceneElements.filter((element) => !selectedSet.has(element.sourceRef.sourceId.trim()));
  const inViewport = (point: WorldPoint) => viewportFilter === null || pointInBounds(point, viewportFilter);
  const featurePoints = [
    ...collectSourceFeaturePoints(unselected),
    ...collectSegmentIntersections(collectSourceStraightSegments(unselected))
  ].filter(inViewport);
  const visibleGaps = settings.gaps.enabled
    ? buildVisibleGaps(referenceBounds, settings.gaps.maxPairsPerAxis)
    : { horizontal: [], vertical: [] };
  const guides = {
    x: normalizeGuideValues(input.guides?.x),
    y: normalizeGuideValues(input.guides?.y)
  };

  return {
    zoom,
    viewportWorld,
    selectedSourceIds: [...input.selectedSourceIds],
    guides,
    referencePoints,
    featurePoints,
    referenceBounds,
    visibleGaps,
    settings
  };
}

function pointInBounds(point: WorldPoint, bounds: WorldBounds): boolean {
  return point.x >= bounds.minX && point.x <= bounds.maxX && point.y >= bounds.minY && point.y <= bounds.maxY;
}

function normalizeGuideValues(values: readonly number[] | undefined): number[] {
  if (!values || values.length === 0) {
    return [];
  }

  const deduped = new Set<number>();
  for (const value of values) {
    if (!Number.isFinite(value)) {
      continue;
    }
    deduped.add(roundGuideValue(value));
  }

  return [...deduped].sort((a, b) => a - b);
}

function roundGuideValue(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
