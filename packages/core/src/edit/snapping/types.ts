import { px } from "../../coords/scalars.js";
import type { Px } from "../../coords/scalars.js";
import type { WorldBounds, WorldPoint } from "../../coords/points.js";
import type { SceneElement } from "../../semantic/types.js";

export type Axis = "x" | "y";

export type SnapSettings = {
  latticeLock: boolean;
  latticeTransform?: LatticeTransform;
  thresholdPx: Px;
  objects: {
    enabled: boolean;
  };
  points: {
    enabled: boolean;
  };
  gaps: {
    enabled: boolean;
    maxPairsPerAxis: number;
  };
  bypassWithCtrlOrMeta: boolean;
  viewportPaddingPx: Px;
};

export const GRID_MINOR_TARGET_PX = 22;

export const DEFAULT_SNAP_SETTINGS: SnapSettings = {
  latticeLock: false,
  thresholdPx: px(8),
  objects: {
    enabled: true
  },
  points: {
    enabled: true
  },
  gaps: {
    enabled: true,
    maxPairsPerAxis: 100000
  },
  bypassWithCtrlOrMeta: true,
  viewportPaddingPx: px(12)
};

export type SnapSettingsPatch = {
  latticeLock?: boolean;
  latticeTransform?: LatticeTransform;
  thresholdPx?: Px;
  objects?: Partial<SnapSettings["objects"]>;
  points?: Partial<SnapSettings["points"]>;
  gaps?: Partial<SnapSettings["gaps"]>;
  bypassWithCtrlOrMeta?: boolean;
  viewportPaddingPx?: Px;
};

export type SnapModifiers = {
  ctrlOrMeta: boolean;
};

export type SnapPointRole = "corner" | "center";

export type SnapEdgeX = "left" | "center" | "right";
export type SnapEdgeY = "bottom" | "center" | "top";
export type SnapEdge = SnapEdgeX | SnapEdgeY | "guide" | "gap";

export type SnapPoint = WorldPoint & {
  sourceId: string;
  role: SnapPointRole;
  edgeX: SnapEdgeX;
  edgeY: SnapEdgeY;
};

export type SnapFeatureKind = "endpoint" | "corner" | "center" | "intersection";

export type SnapFeaturePoint = WorldPoint & {
  kind: SnapFeatureKind;
  sourceIds: string[];
};

export type SnapSegment = {
  sourceId: string;
  from: WorldPoint;
  to: WorldPoint;
};

export type SnapTarget =
  | { kind: SnapFeatureKind; point: WorldPoint; sourceIds: string[] }
  | { kind: "alignment"; axis: Axis; edge: SnapEdge }
  | { kind: "lattice" };

export function snapTargetLabel(target: SnapTarget): string {
  switch (target.kind) {
    case "endpoint":
      return "Endpoint";
    case "corner":
      return "Corner";
    case "center":
      return "Centre";
    case "intersection":
      return "Intersection";
    case "alignment":
      if (target.edge === "gap") {
        return "Equal gaps";
      }
      return `Aligned with ${target.edge === "center" ? "centre" : target.edge}`;
    case "lattice":
      return "Lattice";
  }
}

export type SelectionSnapPoint = WorldPoint & {
  role?: SnapPointRole;
};

export type SnapBounds = WorldBounds & {
  sourceId: string;
};

export type Gap = {
  startBounds: SnapBounds;
  endBounds: SnapBounds;
  startSide: [WorldPoint, WorldPoint];
  endSide: [WorldPoint, WorldPoint];
  overlap: [number, number];
  length: number;
};

export type SnapGuides = {
  x: number[];
  y: number[];
};

export type SnapGuideInput = {
  x?: readonly number[];
  y?: readonly number[];
};

export type SnapContext = {
  zoom: number;
  viewportWorld: WorldBounds | null;
  selectedSourceIds: string[];
  guides: SnapGuides;
  referencePoints: SnapPoint[];
  featurePoints: SnapFeaturePoint[];
  referenceBounds: SnapBounds[];
  visibleGaps: {
    horizontal: Gap[];
    vertical: Gap[];
  };
  settings: SnapSettings;
};

export type SnapLine =
  | {
      type: "points";
      axis: Axis;
      role?: SnapPointRole;
      points: WorldPoint[];
      sourceIds?: string[];
    }
  | {
      type: "gap";
      direction: "horizontal" | "vertical";
      gapKind: "center" | "equal";
      segments: Array<[WorldPoint, WorldPoint]>;
    }
  | { type: "pointer"; axis: Axis; from: WorldPoint; to: WorldPoint; sourceIds?: string[] }
  | { type: "target"; point: WorldPoint; label: string };

export type SnapResult = {
  offset: WorldPoint;
  snappedPoint?: WorldPoint;
  snappedDelta?: WorldPoint;
  target: SnapTarget | null;
  lines: SnapLine[];
};

export type SelectionGeometry = {
  bounds: WorldBounds;
  snapPoints: SelectionSnapPoint[];
  featurePoints: WorldPoint[];
};

export type BuildSnapContextInput = {
  sceneElements: SceneElement[];
  selectedSourceIds: readonly string[];
  zoom: number;
  viewportWorld?: WorldBounds | null;
  guides?: SnapGuideInput;
  settings?: SnapSettingsPatch;
};

export type SnapSelectionTranslationInput = {
  context: SnapContext;
  selection: SelectionGeometry;
  rawDelta: WorldPoint;
  latticeAnchor?: WorldPoint;
  latticeTransform?: LatticeTransform;
  modifiers?: SnapModifiers;
  settings?: SnapSettingsPatch;
  enabledAxis?: Axis | null;
};

export type SnapHandlePositionInput = {
  context: SnapContext;
  point: WorldPoint;
  latticeTransform?: LatticeTransform;
  sourceId?: string;
  allowSelfSnap?: boolean;
  modifiers?: SnapModifiers;
  settings?: SnapSettingsPatch;
};

export type SnapKeyboardNudgeInput = {
  anchor: WorldPoint | null;
  axis: Axis;
  direction: -1 | 1;
  step: number;
};

export type SnapToolPointerKind = "node" | "line-end" | "rect-corner" | "circle-edge";

export type SnapToolPointerInput = {
  context: SnapContext;
  pointer: WorldPoint;
  kind: SnapToolPointerKind;
  modifiers?: SnapModifiers;
  settings?: SnapSettingsPatch;
};

export type PointSnapCandidate = {
  kind: "point" | "guide";
  axis: Axis;
  from: WorldPoint;
  to: WorldPoint;
  offset: number;
  key: number;
  edge: SnapEdge;
  role?: SnapPointRole;
  sourceId?: string;
};

export type GapSnapDirection =
  | "center_horizontal"
  | "center_vertical"
  | "side_left"
  | "side_right"
  | "side_top"
  | "side_bottom";

export type GapSnapCandidate = {
  kind: "gap";
  axis: Axis;
  direction: GapSnapDirection;
  gap: Gap;
  offset: number;
};

export type AxisSnapCandidate = PointSnapCandidate | GapSnapCandidate;

export type AxisSnapBuckets = {
  x: AxisSnapCandidate[];
  y: AxisSnapCandidate[];
};

export type AxisMinOffset = {
  x: number;
  y: number;
};

export type LatticeTransform = { a: number; b: number; c: number; d: number; e: number; f: number };
