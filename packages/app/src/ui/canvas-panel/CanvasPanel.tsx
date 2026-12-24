import { matchesCommand } from "../../settings/keybindings";
import { pressClosedAPopup } from "../closing-press";
import {
  RiAlignItemLeftLine, RiCheckLine, RiDeleteBinLine, RiFileCopyLine, RiGroup2Line, RiHistoryLine, RiLayoutColumnLine, RiMagicLine, RiMoreLine,
  RiPenNibLine, RiRoundedCorner, RiScissorsCutLine, RiTriangleLine, type RemixiconComponentType
} from "@remixicon/react";
import type { Statement } from "tikz-editor/ast/types";
import type paper from "paper";
import { lineIndentAtOffset } from "tikz-editor/edit/statement-ops";
import {
Suspense,
lazy,
memo,
useCallback,
useEffect,
useImperativeHandle,
useLayoutEffect,
useMemo,
useRef,
useState,
type ClipboardEvent as ReactClipboardEvent,
type DragEvent as ReactDragEvent,
type KeyboardEvent as ReactKeyboardEvent,
type MouseEvent as ReactMouseEvent,
type PointerEvent as ReactPointerEvent,
type SyntheticEvent as ReactSyntheticEvent,
type Ref
} from "react";
import { clientPoint as makeClientPoint,svgPoint as makeSvgPoint,worldPoint as makeWorldPoint,pt,px,svgBounds,viewportPoint } from "tikz-editor/coords/index";
import {
ADORNMENT_EDIT_NOOP_REASON,
PATH_ATTACHED_NODE_EDIT_NOOP_REASON,
PROPERTY_WRITE_CLEANUP_NOOP_REASON,
applyEditAction,
preflightPositionNodeRelativeToAction,
type EditAction,
type EditActionResult
} from "tikz-editor/edit/actions";
import { resolveFigureCoordinateFrame } from "tikz-editor/edit/coordinate-frame";
import { resolveEligibleExplicitPath } from "tikz-editor/edit/path-editing";
import { ensurePointHasName } from "tikz-editor/edit/point-naming";
import { resolvePropertyTarget } from "tikz-editor/edit/property-target";
import { parseTikzForEdit } from "tikz-editor/edit/parse-options";
import { applyMatrix, inverseMatrix } from "tikz-editor/semantic/transform";
import { PT_PER_CM,formatNumber } from "tikz-editor/edit/format";
import {
makeForeachTemplateTargetId,
resolvePropertyTargetFromParseResult
} from "tikz-editor/edit/property-target";
import { collectSourceWorldBounds, snapToUnitLattice, type SnapLine } from "tikz-editor/edit/snapping";
import { angleDeg, resolveDraggedRotateDeg } from "./rotate-handle";
import { renderTikzToSvg } from "tikz-editor/render/index";
import type {
EditHandle,
EditHandlePositioningContext,
NodeAnchorTarget,
SceneElement
} from "tikz-editor/semantic/types";
import type { SvgRenderModel } from "tikz-editor/svg";
import type { SvgDiffHints, SvgViewBox } from "tikz-editor/svg/index";
import {
getKnuthPlassCaretFromPoint,
getKnuthPlassLineRangeFromPoint
} from "tikz-editor/text/knuth-plass";
import { createMathJaxNodeTextEngine,getActiveMathJaxOutputJax } from "tikz-editor/text/mathjax-engine";
import type { NodeTextEngine,NodeTextLayoutKind } from "tikz-editor/text/types";
import { useShallow } from "zustand/react/shallow";
import { APP_MENU_COMMAND_IDS, type AppMenuCommandId } from "../../app-menu";
import { buildCanvasContextMenuDefinition } from "../../context-menu";
import { getSharedEditAnalysisSession,getSharedEditAnalysisView } from "../../edit-analysis-manager";
import { getActiveEditorPlatform } from "../../platform/current";
import { DEFAULT_PEN_WIDTH_PT, DEFAULT_SETTINGS, GRID_SIZE_MINOR_TARGET_PX, activeSnapRules } from "../../settings/types";
import { useSettingsStore } from "../../settings/useSettingsStore";
import { buildSnapshotEditSourceFingerprint } from "../../source-identity";
import { useEditorStore } from "../../store/store";
import { useSelector } from "@xstate/react";
import { canvasSession, changeTouches, offerIsCurrent, pathDraftRef, sameIds, setArcDraft, setFreehandResultOffer, setLockedSelection, setPathDraft, setPendingBezier, setSelectedNodeIndices, setTapDraft, setTouchNodeSelection, settleReplacedSource } from "./canvas-session";
import { ExactRange } from "../ExactRange";
import { strokeEnvelope, originalStrokeSchema, originalStrokes, smoothPolyline, unreadableStrokeRecords } from '../../original-ink';
import type { CanvasDragKind,CanvasTransform } from "../../store/types";
import { resolveBucketFillEdit } from "./bucket-fill";
import { recordDragPatchModeFullReason } from "./drag-patch-mode-debug";
import {
INITIAL_CANVAS_TEXT_EDIT_STATE,
isCanvasTextInputIntentType,
reduceCanvasTextEdit,
type CanvasTextEditAction
} from "./canvas-text-edit-machine";
import { CanvasPanelView } from "./CanvasPanelView";
import { useCanvasContextMenuController,useCanvasContextMenuState } from "./useCanvasContextMenus";
import {
appendFreehandToolPoint,
simplifyFreehandPoints,
sampleSelectedCurvePath,
firstStrokeRefit,
strokeRuns,
refitCurveRuns,
authoredCurvePath,
editAuthoredCurveNodes,
type FreehandInterpretation,
type FreehandPointerSample,
  originalInkDrawing,
  originalDrawingSource,
  authoredCurveEnds,
} from "./freehand-tool";
import { editSemanticCurveNodes } from "./semantic-curve-edit";
import { collectEraserStrokes, sweptStrokeIds, type EraserStroke } from "./eraser-sweep";
import { cuttablePath, pathStatementSpan, remainingStatements, sweepCapsule, type CuttablePath } from "./partial-erase";
import { OCCUPIED_INSETS_EVENT, occupiedInsets } from "./occupied-insets";
import { isFingerContact, POINT_HOLD_SLOP_PX, POINT_TARGET_RADIUS_PX, resolvePointTarget, whenTapped, type PointTargetMark } from "./point-target";
import freehandPopupCss from "./FreehandResultPopup.module.css";
import { SelectionStrip, type StripEntry } from "./SelectionStrip";
import { placeFreehandPopup } from "./freehand-popup-place";
import { placeSelectionStrip, strokeSamples, type StripBlocker } from "./selection-strip-place";
import { ALIGN_ITEMS, DISTRIBUTE_ITEMS, OBJECT_MENU_MORE_ITEMS } from "../../context-menu/canvas-context-menu";
import {
clamp,
clientToSvgPoint,
clientToWorldPoint,
viewportToSvgPoint,
viewportToWorldPoint,
worldToSvgPoint
} from "./geometry";
import type { HitRegion } from "./hit-regions";
import {
pickClosestSourceId
} from "./interaction-helpers";
import { resolveNodeAdornmentContextAction } from "./node-adornment-context-action";
import { collectRelativePositionTargetAnchors } from "./node-positioning-context-action";
import {
canvasDragKindFromDragState,
collectNewSourceIds,
collectSourceBounds,
dragCursorForState,
makeMergeKey,
mapPointToRectRegionLocal,
preferredNodeBoundsForSource,
previewArrowPoints,
rectHitRegionsForTargetId,
resolveRectHitRegionContentBox
} from "./panel-helpers";
import {
appendPathToolSegmentFromGesture,
generateAppendSegmentSource,
generatePathToolSource,
pathToolCurrentPoint,
pathToolHasDrawableSegments,
undoLastPathToolSegment,
type PathToolGestureSegment
} from "./path-tool";
import type { resolveResizeFrameForSource } from "./resize-frames";
import { isSvgPointWithinScopeBounds } from "./scope-overlay";
import {
clampSnapDebugOverlayRect,
summarizeSnapContextForDebug,
summarizeSnapLinesForDebug,
toDebugPoint,
type SnapDebugContextSummary,
type SnapDebugLineSummary,
type SnapDebugOverlayRect,
type SnapDebugPoint
} from "./snap-debug";
import { createSourceRenderOffsetMap } from "./text-offset-map";
import { applyTextMeasureFont,collectLogicalLineRanges,createVisualTextLayout,resolveVisualLineLeft } from "./text-visual-layout";
import type {
FrameMode, HandleDisplay,
ApplyActionFeedback,
ApplyActionWithFeedbackFn,
EditBase,
CanvasSnapshot,
DragState,
DragTooltipState,
EditableTextTarget,
FreehandResultOffer,
FreehandToolDraft,
GuideDragState,
GuidePreview,
GuidesState,
MagnifierState,
NodeAnchorOverlayState,
NodePositionLinkDisplay,
PendingAddedSelection,
PendingTouchViewport,
SnapDebugLogInput,
SourceBoundsMap,
StateSetter
} from "./types";
import { useCanvasDerivedState } from "./useCanvasDerivedState";
import { useCanvasDragController } from "./useCanvasDragController";
import { useCanvasElementInteractions } from "./useCanvasElementInteractions";
import { useCanvasGuideEffects } from "./useCanvasGuideEffects";
import { useCanvasGuidesAndRulers } from "./useCanvasGuidesAndRulers";
import { useCanvasHandleInteractions } from "./useCanvasHandleInteractions";
import { useCanvasKeyboardClipboard } from "./useCanvasKeyboardClipboard";
import { useCanvasSelectionDerivedState } from "./useCanvasSelectionDerivedState";
import { useCanvasSelectionInteractions } from "./useCanvasSelectionInteractions";
import { useCanvasSvgPatchInvalidation } from "./useCanvasSvgPatchInvalidation";
import { useCanvasTextEditingEffects } from "./useCanvasTextEditingEffects";
import { useCanvasToolInteractions } from "./useCanvasToolInteractions";
import { useCanvasViewportEffects } from "./useCanvasViewportEffects";
import { FIRST_FIGURE_ID, useCanvasViewportPersistence } from "./useCanvasViewportPersistence";
import { useBucketFillPreview,type BucketPreviewSession } from "./useBucketFillPreview";
import type { ClientPoint,SvgBounds,ViewportPoint,WorldPoint } from "../coords/types";
import { useEditorCommandRuntime, type CommandOrigin, type CanvasCommandHandle } from "../editor-command-runtime";
import { requestUndo } from "../../document-history";
import {
formatEquationText,
type EquationNodeTarget
} from "../equation-utils";
import { isSelectingTool } from "../tool-config";

type TextEditCaretOverlay = {
  left: number;
  top: number;
  height: number;
};

const EquationModal = lazy(async () => {
  const mod = await import("../EquationModal");
  return { default: mod.EquationModal };
});

type SnapDebugOverlayState = {
  atIso: string;
  phase: string;
  note: string | null;
  snapshotMatchesSource: boolean;
  dragKind: DragState["kind"] | null;
  rawPoint: SnapDebugPoint | null;
  rawDelta: SnapDebugPoint | null;
  snappedPoint: SnapDebugPoint | null;
  snappedDelta: SnapDebugPoint | null;
  offset: SnapDebugPoint | null;
  context: SnapDebugContextSummary | null;
  lineCount: number;
  lineSummary: SnapDebugLineSummary[];
};

const EMPTY_GUIDES: GuidesState = { vertical: [], horizontal: [] };

function canvasFigureContextKey(documentId: string, figureId: string | null): string {
  return `${documentId}::${figureId ?? FIRST_FIGURE_ID}`;
}

type SnapDebugOverlayDragState =
  | {
      kind: "move";
      startClient: ClientPoint;
      startLeft: number;
      startTop: number;
    }
  | {
      kind: "resize";
      startClient: ClientPoint;
      startWidth: number;
      startHeight: number;
    };

const RULER_SIZE = 24;
const MIN_SCALE = 0.05;
const SIMPLIFY_MAX_ESCALATION = 32;
const SIMPLIFY_MIN_TOLERANCE_UNITS = 0.01;
const DOUBLE_TAP_WINDOW_MS = 500;
const DOUBLE_TAP_SLOP_PX = 60;

type LatticePlanePoint = { x: number; y: number };

function latticeCoordinates(source: string, parseOptions: Parameters<typeof resolveFigureCoordinateFrame>[1]): {
  toLattice: (world: WorldPoint) => LatticePlanePoint;
  toWorld: (lattice: LatticePlanePoint) => WorldPoint;
} | null {
  const frame = resolveFigureCoordinateFrame(source, parseOptions);
  const inverse = inverseMatrix(frame);
  if (!inverse) return null;
  return {
    toLattice: (world) => {
      const local = applyMatrix(inverse, world);
      return { x: local.x / PT_PER_CM, y: local.y / PT_PER_CM };
    },
    toWorld: (lattice) => applyMatrix(frame, makeWorldPoint(pt(lattice.x * PT_PER_CM), pt(lattice.y * PT_PER_CM)))
  };
}
const MAX_SCALE = 20;
const NUDGE_STEP_PT = 0.05 * PT_PER_CM;
const NUDGE_STEP_SHIFT_PT = 0.25 * PT_PER_CM;
const ROTATE_HANDLE_OFFSET_PX = 24;
const EDIT_POINTS_DIM_OPACITY = 0.35;
const LEFT_RULER_DRAG_SOURCE_WIDTH_PX = 12;
const RESIZE_NOOP_REASON = "Resize would not change node constraints.";
const CANVAS_DRAG_CURSOR_LOCK_CLASS = "is-dragging-canvas-cursor-lock";
const IMPORTED_SVG_TARGET_RATIO = 0.3;
const IMPORTED_SVG_MIN_SCALE = 0.2;
const IMPORTED_SVG_MAX_SCALE = 3;

const DESKTOP_SVG_CLIPBOARD_FORMATS = [
  "image/svg+xml",
  "public.svg-image",
  "com.microsoft.image-svg-xml"
] as const;
const DESKTOP_KEYNOTE_CLIPBOARD_FORMATS = [
  "com.apple.apps.content-language.canvas-object-1.0"
] as const;
const DESKTOP_POWERPOINT_GVML_CLIPBOARD_FORMATS = [
  "com.microsoft.Art--GVML-ClipFormat"
] as const;
const DESKTOP_TIKZ_CLIPBOARD_FORMATS = [
  "web application/x-tikz-editor+json",
  "application/x-tikz-editor+json",
  "com.tikzeditor.tikz-json"
] as const;

type NodePositionTargetStatus = {
  anchor: NodeAnchorTarget;
  action: EditAction;
  result: EditActionResult;
  preview: { currentAnchor: WorldPoint; targetAnchor: WorldPoint } | null;
  usable: boolean;
  reason: string | null;
};

function formatNodePositionTargetFailureReason(input: {
  rawReason: string;
  currentNodeSourceId: string;
  target: NodeAnchorTarget;
  snapshot: CanvasSnapshot;
}): string {
  if (!input.rawReason.toLowerCase().includes("negative positioning distance")) {
    return `Cannot position relative to ${input.target.nodeName}: ${input.rawReason}`;
  }

  const currentAnchors = collectBasicNodeAnchors(input.snapshot, input.currentNodeSourceId);
  const targetAnchors = input.target.nodeSourceId
    ? collectBasicNodeAnchors(input.snapshot, input.target.nodeSourceId)
    : null;
  if (!currentAnchors || !targetAnchors) {
    return `Cannot position relative to ${input.target.nodeName}: this placement would require a negative positioning distance.`;
  }

  const horizontalOverlap = intervalsOverlap(
    currentAnchors.west.world.x,
    currentAnchors.east.world.x,
    targetAnchors.west.world.x,
    targetAnchors.east.world.x
  );
  const verticalOverlap = intervalsOverlap(
    currentAnchors.south.world.y,
    currentAnchors.north.world.y,
    targetAnchors.south.world.y,
    targetAnchors.north.world.y
  );

  if (horizontalOverlap && verticalOverlap) {
    return `Cannot position relative to ${input.target.nodeName}: the node boxes overlap, so a one-option relative placement would need a negative distance.`;
  }
  if (verticalOverlap) {
    return `Cannot position relative to ${input.target.nodeName}: the nodes overlap vertically, so a diagonal placement would need a negative vertical distance.`;
  }
  if (horizontalOverlap) {
    return `Cannot position relative to ${input.target.nodeName}: the nodes overlap horizontally, so a diagonal placement would need a negative horizontal distance.`;
  }

  return `Cannot position relative to ${input.target.nodeName}: this placement would require a negative positioning distance.`;
}

function collectBasicNodeAnchors(snapshot: CanvasSnapshot, sourceId: string): {
  north: NodeAnchorTarget;
  south: NodeAnchorTarget;
  east: NodeAnchorTarget;
  west: NodeAnchorTarget;
} | null {
  const anchors = new Map<string, NodeAnchorTarget>();
  for (const anchor of snapshot.semanticResult?.nodeAnchorTargets ?? []) {
    if (anchor.nodeSourceId === sourceId) {
      anchors.set(anchor.anchor, anchor);
    }
  }
  const north = anchors.get("north");
  const south = anchors.get("south");
  const east = anchors.get("east");
  const west = anchors.get("west");
  return north && south && east && west ? { north, south, east, west } : null;
}

function resolveNodePositionLinkEndpoints(
  context: EditHandlePositioningContext,
  direction: string
): { from: WorldPoint; to: WorldPoint } {
  const anchors = context.anchorOffsetsByDirection?.[direction];
  if (!anchors) {
    return { from: context.currentCenter, to: context.targetCenter };
  }
  return {
    from: worldPointWithOffset(context.currentCenter, anchors.currentAnchor),
    to: worldPointWithOffset(context.targetCenter, anchors.targetAnchor)
  };
}

function worldPointWithOffset(center: WorldPoint, offset: WorldPoint): WorldPoint {
  return makeWorldPoint(pt(center.x + offset.x), pt(center.y + offset.y));
}

function intervalsOverlap(a0: number, a1: number, b0: number, b1: number): boolean {
  const leftMin = Math.min(a0, a1);
  const leftMax = Math.max(a0, a1);
  const rightMin = Math.min(b0, b1);
  const rightMax = Math.max(b0, b1);
  return leftMin < rightMax && rightMin < leftMax;
}

const DOCUMENT_BOUNDS_OFF_MIN_PADDING_WORLD = 200;
const TEXT_CARET_OVERLAY_EPSILON_PX = 0.25;
const TEXTAREA_CARET_MIRROR_STYLE_PROPERTIES = [
  "box-sizing",
  "direction",
  "width",
  "height",
  "overflow-x",
  "overflow-y",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-top-style",
  "border-right-style",
  "border-bottom-style",
  "border-left-style",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "font",
  "font-family",
  "font-feature-settings",
  "font-kerning",
  "font-optical-sizing",
  "font-size",
  "font-stretch",
  "font-style",
  "font-variant",
  "font-variant-ligatures",
  "font-weight",
  "letter-spacing",
  "line-height",
  "tab-size",
  "text-align",
  "text-indent",
  "text-rendering",
  "text-transform",
  "word-spacing"
] as const;

function resolveTextareaLineHeightPx(textarea: HTMLTextAreaElement): number {
  const computed = textarea.ownerDocument.defaultView?.getComputedStyle(textarea);
  if (!computed) {
    return 16;
  }
  const lineHeight = Number.parseFloat(computed.lineHeight);
  if (Number.isFinite(lineHeight) && lineHeight > 0) {
    return lineHeight;
  }
  const fontSize = Number.parseFloat(computed.fontSize);
  if (Number.isFinite(fontSize) && fontSize > 0) {
    return fontSize * 1.2;
  }
  return 16;
}

function resolveTextareaCaretClientRect(textarea: HTMLTextAreaElement, offset: number): DOMRect | null {
  const documentRef = textarea.ownerDocument;
  const windowRef = documentRef.defaultView;
  if (!windowRef) {
    return null;
  }
  const computed = windowRef.getComputedStyle(textarea);
  const textareaRect = textarea.getBoundingClientRect();
  const mirror = documentRef.createElement("div");
  const marker = documentRef.createElement("span");
  const boundedOffset = clamp(offset, 0, textarea.value.length);
  const beforeCaret = textarea.value.slice(0, boundedOffset);
  const afterCaret = textarea.value.slice(boundedOffset);

  mirror.style.position = "fixed";
  mirror.style.visibility = "hidden";
  mirror.style.pointerEvents = "none";
  mirror.style.whiteSpace = "pre-wrap";
  mirror.style.wordWrap = "break-word";
  mirror.style.wordBreak = "break-word";
  mirror.style.overflowWrap = "break-word";
  mirror.style.overflow = "hidden";
  mirror.style.left = `${textareaRect.left}px`;
  mirror.style.top = `${textareaRect.top}px`;
  for (const property of TEXTAREA_CARET_MIRROR_STYLE_PROPERTIES) {
    mirror.style.setProperty(property, computed.getPropertyValue(property));
  }

  marker.style.display = "inline-block";
  marker.style.width = "0";
  marker.style.height = `${resolveTextareaLineHeightPx(textarea)}px`;
  marker.style.padding = "0";
  marker.style.border = "0";
  marker.style.margin = "0";
  marker.style.verticalAlign = "text-bottom";

  try {
    mirror.append(beforeCaret, marker, afterCaret);
    documentRef.body.append(mirror);
    const markerRect = marker.getBoundingClientRect();
    if (!Number.isFinite(markerRect.left) || !Number.isFinite(markerRect.top)) {
      return null;
    }
    const height = Math.max(1, markerRect.height || resolveTextareaLineHeightPx(textarea));
    return new windowRef.DOMRect(
      markerRect.left - textarea.scrollLeft,
      markerRect.top - textarea.scrollTop,
      1,
      height
    );
  } finally {
    mirror.remove();
  }
}

type TextSelectionDragMode = "char" | "word" | "line";

type TextLineRange = {
  start: number;
  end: number;
};

function resolveTextSelectionModeFromClickCount(clickCount: number): TextSelectionDragMode {
  if (clickCount >= 3) {
    return "line";
  }
  if (clickCount === 2) {
    return "word";
  }
  return "char";
}

function resolveWordSelectionRange(
  text: string,
  offset: number
): { start: number; end: number } {
  const boundedOffset = clamp(offset, 0, text.length);
  if (text.length === 0) {
    return { start: boundedOffset, end: boundedOffset };
  }

  let pivot = boundedOffset;
  if (pivot >= text.length) {
    pivot = text.length - 1;
  } else if (pivot > 0) {
    const currentChar = text[pivot] ?? "";
    const previousChar = text[pivot - 1] ?? "";
    if (/\s/.test(currentChar) && !/\s/.test(previousChar)) {
      pivot -= 1;
    }
  }

  const pivotChar = text[pivot] ?? "";
  const isWhitespaceRun = /\s/.test(pivotChar);
  let start = pivot;
  let end = pivot + 1;
  while (start > 0) {
    const previousChar = text[start - 1] ?? "";
    if ((/\s/.test(previousChar)) !== isWhitespaceRun) {
      break;
    }
    start -= 1;
  }
  while (end < text.length) {
    const nextChar = text[end] ?? "";
    if ((/\s/.test(nextChar)) !== isWhitespaceRun) {
      break;
    }
    end += 1;
  }
  return { start, end };
}

function resolveLogicalLineRangeForOffset(text: string, offset: number): TextLineRange {
  const boundedOffset = clamp(offset, 0, text.length);
  const ranges = collectLogicalLineRanges(text);
  const pivot = text.length === 0 ? 0 : Math.min(Math.max(0, boundedOffset), text.length - 1);
  for (const range of ranges) {
    if (pivot >= range.start && pivot < range.end) {
      return range;
    }
  }
  return ranges[ranges.length - 1] ?? { start: 0, end: text.length };
}

function resolveTextSelectionRangeForMode(
  text: string,
  mode: TextSelectionDragMode,
  offset: number,
  lineRange: TextLineRange | null = null
): TextLineRange {
  const boundedOffset = clamp(offset, 0, text.length);
  if (mode === "char") {
    return { start: boundedOffset, end: boundedOffset };
  }
  if (mode === "word") {
    return resolveWordSelectionRange(text, boundedOffset);
  }
  return lineRange ?? resolveLogicalLineRangeForOffset(text, boundedOffset);
}

function resolveTextSelectionRangeForDrag(
  text: string,
  mode: TextSelectionDragMode,
  anchorOffset: number,
  focusOffset: number,
  anchorLineRange: TextLineRange | null = null,
  focusLineRange: TextLineRange | null = null
): TextLineRange {
  const anchorRange = resolveTextSelectionRangeForMode(text, mode, anchorOffset, anchorLineRange);
  const focusRange = resolveTextSelectionRangeForMode(text, mode, focusOffset, focusLineRange);
  return {
    start: Math.min(anchorRange.start, focusRange.start),
    end: Math.max(anchorRange.end, focusRange.end)
  };
}

let fallbackTextMeasureContext: CanvasRenderingContext2D | null | undefined;

function getFallbackTextMeasureContext(): CanvasRenderingContext2D | null {
  if (fallbackTextMeasureContext !== undefined) {
    return fallbackTextMeasureContext;
  }
  if (typeof document === "undefined") {
    fallbackTextMeasureContext = null;
    return fallbackTextMeasureContext;
  }
  const canvas = document.createElement("canvas");
  fallbackTextMeasureContext = canvas.getContext("2d");
  return fallbackTextMeasureContext;
}

function applyFallbackMeasureFont(ctx: CanvasRenderingContext2D | null, target: EditableTextTarget): void {
  applyTextMeasureFont(ctx, target.style);
}

function estimateTextOffsetFromClient(
  target: EditableTextTarget,
  clientPoint: ClientPoint,
  interactionSvgElement: SVGSVGElement | null,
  viewportRef: { current: HTMLDivElement | null },
  svgResult: { viewBox: SvgViewBox } | null,
  canvasTransform: CanvasTransform
): number {
  const contentBox = resolveRectHitRegionContentBox(target.region);
  const svgPoint = clientToSvgPoint(clientPoint, interactionSvgElement) ?? (() => {
    const viewportPoint = viewportPointFromClient(clientPoint, viewportRef.current);
    return svgResult
      ? viewportToSvgPoint(viewportPoint, canvasTransform, svgResult.viewBox)
      : makeSvgPoint(pt(clientPoint.x), pt(clientPoint.y));
  })();
  const localPoint = mapPointToRectRegionLocal(svgPoint, target.region);
  const ctx = getFallbackTextMeasureContext();
  applyFallbackMeasureFont(ctx, target);
  const layout = createVisualTextLayout(
    target.text,
    target.renderSourceText ?? target.text,
    (text) => {
      if (!ctx) {
        return Number.NaN;
      }
      return ctx.measureText(text).width;
    },
    { syntax: target.usesMathJax ? "mathjax" : "plain" }
  );
  const ranges = layout.sourceLineRanges;

  const yRatio =
    contentBox.height <= 1e-6
      ? 0
      : clamp((localPoint.y - contentBox.y) / contentBox.height, 0, 0.999999);
  const lineIndex = Math.min(
    ranges.length - 1,
    Math.max(0, Math.floor(yRatio * ranges.length))
  );
  const lineWidth = layout.getLineWidth(lineIndex);
  const lineLeft = resolveVisualLineLeft(contentBox.width, lineWidth, target.style.textAlign);
  const localLineX = localPoint.x - contentBox.x - lineLeft;
  return layout.resolveSourceOffsetFromLineX(lineIndex, localLineX);
}

function estimateTextLineRangeFromClient(
  target: EditableTextTarget,
  clientPoint: ClientPoint,
  interactionSvgElement: SVGSVGElement | null,
  viewportRef: { current: HTMLDivElement | null },
  svgResult: { viewBox: SvgViewBox } | null,
  canvasTransform: CanvasTransform
): TextLineRange {
  const ranges = collectLogicalLineRanges(target.text);
  if (ranges.length === 0) {
    return { start: 0, end: 0 };
  }
  if (ranges.length === 1) {
    return ranges[0];
  }

  const contentBox = resolveRectHitRegionContentBox(target.region);
  const svgPoint = clientToSvgPoint(clientPoint, interactionSvgElement) ?? (() => {
    const viewportPoint = viewportPointFromClient(clientPoint, viewportRef.current);
    return svgResult
      ? viewportToSvgPoint(viewportPoint, canvasTransform, svgResult.viewBox)
      : makeSvgPoint(pt(clientPoint.x), pt(clientPoint.y));
  })();
  const localPoint = mapPointToRectRegionLocal(svgPoint, target.region);
  const yRatio =
    contentBox.height <= 1e-6
      ? 0
      : clamp((localPoint.y - contentBox.y) / contentBox.height, 0, 0.999999);
  const index = Math.min(ranges.length - 1, Math.max(0, Math.floor(yRatio * ranges.length)));
  return ranges[index] ?? ranges[ranges.length - 1];
}

function viewportPointFromClient(clientPoint: ClientPoint, viewport: HTMLDivElement | null): ViewportPoint {
  const rect = viewport?.getBoundingClientRect();
  return viewportPoint(
    px(rect ? clientPoint.x - rect.left : clientPoint.x),
    px(rect ? clientPoint.y - rect.top : clientPoint.y)
  );
}

function resolveFallbackTextLayoutKind(text: string, hasFixedWidth: boolean | undefined, isMatrixCell: boolean): NodeTextLayoutKind {
  if (isMatrixCell) {
    return "matrix-cell";
  }
  if (/\\\\(?:\[[^\]]*\])?/.test(text)) {
    return "explicit-multiline";
  }
  if (hasFixedWidth) {
    return "wrapped";
  }
  return "single-line";
}

function wholeLineSpan(source: string, span: { from: number; to: number }): { from: number; to: number } {
  const lineStart = source.lastIndexOf("\n", span.from - 1) + 1;
  const newline = source.indexOf("\n", span.to);
  const lineEnd = newline === -1 ? source.length : newline;
  if (source.slice(lineStart, span.from).trim() !== "" || source.slice(span.to, lineEnd).trim() !== "") return span;
  return { from: lineStart, to: newline === -1 ? lineEnd : newline + 1 };
}

function expandSvgViewBox(
  viewBox: SvgViewBox,
  viewportSize: { width: number; height: number },
  scale: number
): SvgViewBox {
  const safeScale = Math.max(scale, 1e-3);
  const viewportWorldExtent = Math.max(viewportSize.width, viewportSize.height) / safeScale;
  const padding = Math.max(DOCUMENT_BOUNDS_OFF_MIN_PADDING_WORLD, viewportWorldExtent * 2);
  return {
    x: viewBox.x - padding,
    y: viewBox.y - padding,
    width: viewBox.width + padding * 2,
    height: viewBox.height + padding * 2
  };
}

function mergeBoundsList(boundsList: readonly SvgBounds[]): SvgBounds | null {
  if (boundsList.length === 0) {
    return null;
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const bounds of boundsList) {
    minX = Math.min(minX, bounds.minX);
    minY = Math.min(minY, bounds.minY);
    maxX = Math.max(maxX, bounds.maxX);
    maxY = Math.max(maxY, bounds.maxY);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
    return null;
  }
  return svgBounds(pt(minX), pt(minY), pt(maxX), pt(maxY));
}

function boundsMaxDimension(bounds: SvgBounds): number {
  return Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
}

function formatScopeScale(scale: number): number {
  return Number(scale.toFixed(3));
}

function computeAutoScaleForImportedTikz(
  importedTikzSource: string,
  currentScene: { elements: SceneElement[] } | null,
  currentViewBox: SvgViewBox | null
): number | null {
  if (!currentScene || !currentViewBox || currentScene.elements.length === 0) {
    return null;
  }

  const currentBounds = mergeBoundsList([...collectSourceBounds(currentScene.elements, currentViewBox).values()]);
  if (!currentBounds) {
    return null;
  }
  const currentDimension = boundsMaxDimension(currentBounds);
  if (!Number.isFinite(currentDimension) || currentDimension <= 1e-6) {
    return null;
  }

  let importedRendered: ReturnType<typeof renderTikzToSvg>;
  try {
    importedRendered = renderTikzToSvg(importedTikzSource);
  } catch {
    return null;
  }

  const importedBounds = mergeBoundsList(
    [...collectSourceBounds(importedRendered.semantic.scene.elements, importedRendered.svg.viewBox).values()]
  );
  if (!importedBounds) {
    return null;
  }
  const importedDimension = boundsMaxDimension(importedBounds);
  if (!Number.isFinite(importedDimension) || importedDimension <= 1e-6) {
    return null;
  }

  const targetDimension = currentDimension * IMPORTED_SVG_TARGET_RATIO;
  const rawScale = targetDimension / importedDimension;
  const clampedScale = clamp(rawScale, IMPORTED_SVG_MIN_SCALE, IMPORTED_SVG_MAX_SCALE);
  if (!Number.isFinite(clampedScale) || Math.abs(clampedScale - 1) < 0.05) {
    return null;
  }
  return formatScopeScale(clampedScale);
}

function smoothFreehandPoints(points: readonly WorldPoint[], units: number): WorldPoint[] {
  return smoothPolyline(points, units).map((point) => makeWorldPoint(pt(point.x), pt(point.y)));
}

function refitAnchorSpacing(zoom: number): number {
  return 12 / Math.max(zoom, 0.01);
}

function refitRefinement(offer: FreehandResultOffer, toleranceUnits: number, smoothing: number): FreehandInterpretation | null {
  const toleranceWorld = toleranceUnits * PT_PER_CM;
  const ends = offer.originalStroke ? offer.originalStroke.ends : offer.curve.ends;
  let start = 0;
  const runs = offer.curve.runs.map((run) => {
    const points = smoothFreehandPoints(offer.draft.points.slice(start, run.end + 1), smoothing);
    start = run.end;
    return { points, straight: run.straight };
  });
  const fit = refitCurveRuns(runs, { toleranceWorld, ends: ends ?? {}, smoothJoints: offer.curve.autoSmooth,
    minAnchorSpacingWorld: refitAnchorSpacing(offer.zoom) });
  if (!fit) return null;
  return { source: fit.replace(/^\\draw/u, offer.curve.prefix), rawSource: offer.rawSource, kind: "curve" };
}

function fittedSegments(source: string): number {
  return (source.match(/\.\.\s+controls\b|--/gu) ?? []).length;
}

function firstRefit(offer: FreehandResultOffer, segments: number): { interpretation: FreehandInterpretation; toleranceUnits: number } | null {
  // The Pen's setting 0 draws every sample. It does not turn the Simplify command off.
  const set = offer.toleranceUnits || DEFAULT_SETTINGS.canvas.freehandSimplificationUnits;
  const first = firstStrokeRefit(offer.draft.points, { toleranceWorld: set * PT_PER_CM,
    leastToleranceWorld: SIMPLIFY_MIN_TOLERANCE_UNITS * PT_PER_CM, segments,
    minAnchorSpacingWorld: refitAnchorSpacing(offer.zoom), smoothJoints: offer.curve.autoSmooth });
  if (!first) return null;
  const toleranceUnits = first.toleranceWorld / PT_PER_CM;
  const interpretation = refitRefinement(offer, toleranceUnits, offer.smoothing);
  return interpretation && { interpretation, toleranceUnits };
}

function simplerRefit(offer: FreehandResultOffer, fromUnits: number, segments: number): { interpretation: FreehandInterpretation; toleranceUnits: number } | null {
  const startUnits = Math.max(fromUnits, SIMPLIFY_MIN_TOLERANCE_UNITS);
  for (let toleranceUnits = startUnits; toleranceUnits <= startUnits * SIMPLIFY_MAX_ESCALATION; toleranceUnits *= 2) {
    const interpretation = refitRefinement(offer, toleranceUnits, offer.smoothing);
    if (!interpretation) continue;
    const count = fittedSegments(interpretation.source);
    if (count >= 1 && count < segments) return { interpretation, toleranceUnits };
  }
  return null;
}



const freehandPointPattern = String.raw`\([+-]?(?:\d+(?:\.\d*)?|\.\d+),[+-]?(?:\d+(?:\.\d*)?|\.\d+)\)`;
const simpleFreehandPathPattern = new RegExp(
  String.raw`^\s*\\draw(?:\[[^\]]*\])?\s+${freehandPointPattern}(?:\s+\.\. controls ${freehandPointPattern} and ${freehandPointPattern} \.\. ${freehandPointPattern})+;\s*$`
);

export const CanvasPanel = memo(function CanvasPanel({
  repeatPreviewModel,
  onOpenRepeat,
  commandHandle
}: {
  commandHandle: Ref<CanvasCommandHandle>;
  repeatPreviewModel: SvgRenderModel | null;
  onOpenRepeat: () => void;
}) {
  const platform = getActiveEditorPlatform();
  const [prefersNonBlinkingTextInsertionIndicator, setPrefersNonBlinkingTextInsertionIndicator] = useState(false);
  const {
    assistantLockReason,
    source,
    activeFigureId,
    activeDocumentId,
    tabOrder,
    sourceRevision,
    snapshot,
    toolMode,
    selectedElementIds,
    lockedElementIds,
    activeHandleId,
    focusedScopeId,
    hoveredElementId,
    activeCanvasDragKind,
    activeSourceScrubSourceId,
    lastEditChangedSourceIds,
    lastEditChangeToken,
    lastEditWarningMessage,
    lastEditWarningToken,
    canvasTransform,
    fitToContentRequestToken,
    fitToContentModeActive,
    zoomRequestToken,
    zoomRequestDirection,
    zoomScaleRequestToken,
    zoomScaleRequestValue,
    showGrid,
    showTransparencyGrid,
    bucketFillColor,
    selectedAddShape,
    selectedAddMatrixRows,
    selectedAddMatrixColumns,
    creationStrokeColor,
    creationFillColor,
    showRulers,
    showGuides,
    showDocumentBounds,
    showDevPanel,
    dispatch
  } = useEditorStore(useShallow((s) => ({
    assistantLockReason: s.documents[s.activeDocumentId]?.assistantLockReason ?? null,
    source: s.source,
    activeFigureId: s.activeFigureId,
    activeDocumentId: s.activeDocumentId,
    tabOrder: s.tabOrder,
    sourceRevision: s.sourceRevision,
    snapshot: s.snapshot,
    toolMode: s.toolMode,
    selectedElementIds: s.selectedElementIds,
    lockedElementIds: s.lockedElementIds,
    activeHandleId: s.activeHandleId,
    focusedScopeId: s.focusedScopeId,
    hoveredElementId: s.hoveredElementId,
    activeCanvasDragKind: s.activeCanvasDragKind,
    activeSourceScrubSourceId: s.activeSourceScrubSourceId,
    lastEditChangedSourceIds: s.lastEditChangedSourceIds,
    lastEditChangeToken: s.lastEditChangeToken,
    lastEditWarningMessage: s.documents[s.activeDocumentId]?.lastEditWarningMessage ?? null,
    lastEditWarningToken: s.documents[s.activeDocumentId]?.lastEditWarningToken ?? 0,
    canvasTransform: s.canvasTransform,
    fitToContentRequestToken: s.fitToContentRequestToken,
    fitToContentModeActive: s.fitToContentModeActive,
    zoomRequestToken: s.zoomRequestToken,
    zoomRequestDirection: s.zoomRequestDirection,
    zoomScaleRequestToken: s.zoomScaleRequestToken,
    zoomScaleRequestValue: s.zoomScaleRequestValue,
    showGrid: s.showGrid,
    showTransparencyGrid: s.showTransparencyGrid,
    bucketFillColor: s.bucketFillColor,
    selectedAddShape: s.selectedAddShape,
    selectedAddMatrixRows: s.selectedAddMatrixRows,
    selectedAddMatrixColumns: s.selectedAddMatrixColumns,
    creationStrokeColor: s.creationStrokeColor,
    creationFillColor: s.creationFillColor,
    showRulers: s.showRulers,
    showGuides: s.showGuides,
    showDocumentBounds: s.showDocumentBounds,
    showDevPanel: s.showDevPanel,
    dispatch: s.dispatch
  })));
  const { latticeLock, snapObjects, snapAlignment } = useSettingsStore(useShallow((s) => activeSnapRules(s.settings.canvas)));
  const { gridSize, gridOpacity, handleSizePx, zoomSpeed, snapHapticsEnabled, mathJaxFont } = useSettingsStore(useShallow((s) => ({
    gridSize: s.settings.canvas.gridSize,
    gridOpacity: s.settings.canvas.gridOpacity,
    handleSizePx: s.settings.canvas.handleSizePx,
    zoomSpeed: s.settings.canvas.zoomSpeed,
    snapHapticsEnabled: s.settings.canvas.snapHapticsEnabled,
    mathJaxFont: s.settings.rendering.mathJaxFont
  })));
  const gridMinorTargetPx = GRID_SIZE_MINOR_TARGET_PX[gridSize];

  const baseSvgResult = snapshot.svg;
  const baseSvgModel = snapshot.svgModel;
  const [warning, setWarning] = useState<string | null>(null);
  const [dragTooltip, setDragTooltip] = useState<DragTooltipState | null>(null);
  const dragTooltipBoundaryRef = useRef<{ left: number; top: number; right: number; bottom: number } | null>(null);
  const [dragCursorLock, setDragCursorLock] = useState<string | null>(null);
  const [snapLines, setSnapLines] = useState<SnapLine[]>([]);
  const [snapDebug, setSnapDebug] = useState<SnapDebugOverlayState | null>(null);
  const [snapDebugRect, setSnapDebugRect] = useState<SnapDebugOverlayRect>({
    left: 10,
    top: 10,
    width: 460,
    height: 220
  });
  const activeGuideFigureKey = canvasFigureContextKey(activeDocumentId, activeFigureId);
  const [guidesByFigureKey, setGuidesByFigureKey] = useState(() => new Map<string, GuidesState>());
  const guides = guidesByFigureKey.get(activeGuideFigureKey) ?? EMPTY_GUIDES;
  const setGuides = useCallback<StateSetter<GuidesState>>(
    (update) => {
      setGuidesByFigureKey((current) => {
        const previous = current.get(activeGuideFigureKey) ?? EMPTY_GUIDES;
        const next = typeof update === "function" ? update(previous) : update;
        if (next === previous) {
          return current;
        }
        const updated = new Map(current);
        updated.set(activeGuideFigureKey, next);
        return updated;
      });
    },
    [activeGuideFigureKey]
  );
  const [guidePreview, setGuidePreview] = useState<GuidePreview | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const svgResult = useMemo(() => {
    if (!baseSvgResult) {
      return baseSvgResult;
    }
    return {
      ...baseSvgResult,
      viewBox: expandSvgViewBox(baseSvgResult.viewBox, viewportSize, canvasTransform.scale)
    };
  }, [baseSvgResult, canvasTransform.scale, viewportSize]);
  const hiddenElementIds = useEditorStore((s) => s.hiddenElementIds);
  const svgModel = useMemo(() => {
    if (!baseSvgModel || !svgResult) {
      return baseSvgModel;
    }
    const parts = hiddenElementIds.size === 0 ? baseSvgModel.parts : baseSvgModel.parts.filter((part) => !hiddenElementIds.has(part.sourceId));
    if (baseSvgModel.viewBox === svgResult.viewBox && parts === baseSvgModel.parts) {
      return baseSvgModel;
    }
    return {
      ...baseSvgModel,
      viewBox: svgResult.viewBox,
      parts
    };
  }, [baseSvgModel, hiddenElementIds, svgResult]);
  const [toolCursorWorld, setToolCursorWorld] = useState<WorldPoint | null>(null);
  const [magnifierState, setMagnifierState] = useState<MagnifierState | null>(null);
  const [freehandDraft, setFreehandDraftState] = useState<FreehandToolDraft | null>(null);
  const freehandDraftRef = useRef<FreehandToolDraft | null>(null);
  const [settlingInk, setSettlingInk] = useState<readonly FreehandToolDraft[]>([]);
  useEffect(() => {
    if (settlingInk.length > 0 && snapshot.source === source) setSettlingInk([]);
  }, [settlingInk, snapshot.source, source]);
  const strokeInsertionRef = useRef<{ source: string; documentId: string; activeFigureId: string | null; insertionOffset: number; figureEnd: number;
    inverse: NonNullable<ReturnType<typeof inverseMatrix>> } | null>(null);
  const setFreehandDraft = useCallback<StateSetter<FreehandToolDraft | null>>((update) => {
    const next = typeof update === "function" ? update(freehandDraftRef.current) : update;
    freehandDraftRef.current = next;
    setFreehandDraftState(next);
  }, []);
  const [hoveredHandleId, setHoveredHandleId] = useState<string | null>(null);
  const session = useSelector(canvasSession, (snapshot) => snapshot);
  const { construction, curve, refinement: freehandResultOffer } = session.context;
  const pathDraft = construction?.kind === "path" ? construction.draft : null;
  const pendingBezier = construction?.kind === "bezier" ? construction.draft : null;
  const arcDraft = construction?.kind === "arc" ? construction.draft : null;
  const tapDraft = construction?.kind === "taps" ? construction.draft : null;
  const { points: selectedNodeIndices, touchMultiple: touchNodeSelection } = curve;
  const { lockedSelection } = session.context;
  const heldSelection = lockedSelection ?? (session.matches({ work: { objects: "editingPoints" } }) ? selectedElementIds : null);
  const autoSmoothNodes = useSettingsStore((state) => state.settings.canvas.freehandAutoSmoothNodes);
  const simplificationUnits = useSettingsStore((state) => state.settings.canvas.freehandSimplificationUnits);

  useEffect(() => {
    const offer = canvasSession.getSnapshot().context.refinement;
    if (offer && (offer.sourceRevision !== sourceRevision || offer.documentId !== activeDocumentId)) setFreehandResultOffer(null);
  }, [activeDocumentId, sourceRevision]);
  const editParseOptions = useMemo(
    () => ({
      activeFigureId:
        activeFigureId ?? (snapshot.figures.length > 1 ? null : undefined),
      analysisView: getSharedEditAnalysisView({
        documentId: activeDocumentId,
        sourceRevision,
        source,
        activeFigureId,
        snapshot
      }),
      analysisSession: getSharedEditAnalysisSession()
    }),
    [activeDocumentId, activeFigureId, snapshot, source, sourceRevision]
  );

  const selectedCurve = useMemo(() => {
    if (snapshot.source !== source || selectedElementIds.size !== 1) return null;
    const selectedId = [...selectedElementIds][0];
    if (lockedElementIds.has(selectedId)) return null;
    const path = snapshot.scene?.elements.find((element) => element.sourceRef.sourceId === selectedId);
    if (path?.kind !== "Path" || resolveEligibleExplicitPath(source, selectedId, editParseOptions).kind !== "eligible") return null;
    const handles = snapshot.editHandles.filter((handle) => handle.kind === "path-point" && handle.sourceRef.sourceId === selectedId)
      .sort((left, right) => left.sourceRef.sourceSpan.from - right.sourceRef.sourceSpan.from);
    if (handles.length === 0) return null;
    const from = path.sourceRef.sourceSpan.from;
    return { path, from, original: source.slice(from, path.sourceRef.sourceSpan.to), handles };
  }, [editParseOptions, lockedElementIds, selectedElementIds, snapshot.editHandles, snapshot.scene, snapshot.source, source]);
  const selectedPathForFit = useMemo(() => {
    if (!selectedCurve || !simpleFreehandPathPattern.test(selectedCurve.original)) return null;
    const sourcePath = authoredCurvePath(selectedCurve.path, selectedCurve.original);
    return sourcePath ? { ...selectedCurve, sourcePath } : null;
  }, [selectedCurve]);
  const simplifiableCurve = useMemo(() => {
    if (!selectedCurve) return null;
    const { transform, commands } = selectedCurve.path;
    const local = sampleSelectedCurvePath({ ...selectedCurve.path, transform: undefined }, 1);
    const segments = commands.filter((command) => command.kind !== "M").length;
    if (!local || segments < 2) return null;
    const { points } = local.draft;
    const drawn = transform ? points.map((point) => applyMatrix(transform, point)) : points;
    return { ...selectedCurve, drawn, runs: local.runs, segments };
  }, [selectedCurve]);
  const { replaced } = session.context;
  useEffect(() => {
    if (!replaced) return;
    if (replaced.source !== source) { settleReplacedSource(); return; }
    if (snapshot.source !== source) return;
    settleReplacedSource();
    const { changed } = replaced;
    if (changed === null) { setSelectedNodeIndices(new Set()); return; }
    if (!selectedCurve || !curve.touchMultiple) return;
    const touched = (handle: EditHandle) => changed.some((range) => changeTouches(handle.sourceRef.sourceSpan, range));
    const anchorIndex = new Map(selectedCurve.handles.map((handle, index) => [handle.id, index]));
    const chosen = new Set(selectedCurve.handles.flatMap((handle, index) => touched(handle) ? [index] : []));
    if (chosen.size === 0) {
      const handles = snapshot.editHandles.filter((handle) => handle.sourceRef.sourceId === selectedCurve.path.sourceRef.sourceId)
        .sort((left, right) => left.sourceRef.sourceSpan.from - right.sourceRef.sourceSpan.from);
      handles.forEach((handle, index) => {
        if ((handle.kind !== "path-control" && handle.kind !== "path-bend") || !touched(handle)) return;
        for (const neighbor of [handles[index - 1], handles[index + 1]]) {
          const anchor = neighbor && anchorIndex.get(neighbor.id);
          if (anchor !== undefined) chosen.add(anchor);
        }
      });
    }
    if (chosen.size > 0) setSelectedNodeIndices(chosen);
  }, [curve.touchMultiple, replaced, selectedCurve, snapshot.editHandles, snapshot.source, source]);
  const contextualControlHandleIds = useMemo(() => {
    const relevant = new Set<string>();
    const sourceId = selectedCurve?.path.sourceRef.sourceId;
    const handles = snapshot.editHandles.filter((handle) => handle.sourceRef.sourceId === sourceId)
      .sort((left, right) => left.sourceRef.sourceSpan.from - right.sourceRef.sourceSpan.from);
    let nodeIndex = -1;
    handles.forEach((handle, index) => {
      if (handle.kind === "path-point") nodeIndex++;
      if (handle.id !== activeHandleId && !(handle.kind === "path-point" && selectedNodeIndices.has(nodeIndex))) return;
      if (handle.kind === "path-control" || handle.kind === "path-bend") relevant.add(handle.id);
      for (const neighbor of [handles[index - 1], handles[index + 1]]) {
        if (neighbor?.kind === "path-control" || neighbor?.kind === "path-bend") relevant.add(neighbor.id);
      }
    });
    return relevant;
  }, [activeHandleId, selectedNodeIndices, selectedCurve, snapshot.editHandles]);
  const [pathSegmentDraft, setPathSegmentDraft] = useState<Extract<DragState, { kind: "tool-path-segment" }> | null>(null);
  const [toolDraft, setToolDraft] = useState<Extract<DragState, { kind: "tool-create" }> | null>(null);
  const [bezierBendDraft, setBezierBendDraft] = useState<Extract<DragState, { kind: "tool-bezier-bend" }> | null>(null);
  const [frameMode, setFrameMode] = useState<FrameMode>("scale");
  useEffect(() => { setFrameMode("scale"); }, [selectedElementIds]);
  const pendingFrameToggleRef = useRef<number | null>(null);
  const cancelPendingFrameToggle = useCallback(() => {
    if (pendingFrameToggleRef.current === null) return false;
    window.clearTimeout(pendingFrameToggleRef.current);
    pendingFrameToggleRef.current = null;
    return true;
  }, []);
  useEffect(() => {
    window.addEventListener("dblclick", cancelPendingFrameToggle, true);
    return () => { window.removeEventListener("dblclick", cancelPendingFrameToggle, true); cancelPendingFrameToggle(); };
  }, [cancelPendingFrameToggle]);
  const handleSelectedElementPress = useCallback((press: Pick<PointerEvent, "pointerId" | "clientX" | "clientY" | "timeStamp">) => {
    if (cancelPendingFrameToggle()) return;
    whenTapped(press, useSettingsStore.getState().settings.canvas.pointMoveHoldMs, () => {
      pendingFrameToggleRef.current = window.setTimeout(() => {
        pendingFrameToggleRef.current = null;
        setFrameMode((current) => current === "scale" ? "rotate-shear" : "scale");
      }, DOUBLE_TAP_WINDOW_MS);
    });
  }, [cancelPendingFrameToggle]);
  const lastTapRef = useRef<{ target: string; at: number; x: number; y: number } | null>(null);
  const completesDoubleTap = useCallback((target: string, tap: { timeStamp: number; clientX: number; clientY: number }) => {
    const last = lastTapRef.current;
    const double = last !== null && last.target === target && tap.timeStamp - last.at <= DOUBLE_TAP_WINDOW_MS &&
      Math.hypot(tap.clientX - last.x, tap.clientY - last.y) <= DOUBLE_TAP_SLOP_PX;
    lastTapRef.current = double ? null : { target, at: tap.timeStamp, x: tap.clientX, y: tap.clientY };
    return double;
  }, []);
  const [marqueeDraft, setMarqueeDraft] = useState<Extract<DragState, { kind: "marquee" }> | null>(null);
  const [nodeAnchorOverlay, setNodeAnchorOverlay] = useState<NodeAnchorOverlayState | null>(null);
  const [canvasTextEditState, setCanvasTextEditState] = useState(INITIAL_CANVAS_TEXT_EDIT_STATE);
  const canvasTextEditStateRef = useRef(INITIAL_CANVAS_TEXT_EDIT_STATE);
  const textEditingSession = canvasTextEditState.session;
  const textSelectionOverlay = canvasTextEditState.selectionOverlay;
  const [pendingTextEditTargetId, setPendingTextEditTargetId] = useState<string | null>(null);
  const [pendingNodePositionTargetPick, setPendingNodePositionTargetPick] = useState<{ nodeSourceId: string } | null>(null);
  const suppressNodeAnchorClickRef = useRef(false);
  const [pendingNodePositionAnchorHoverSourceId, setPendingNodePositionAnchorHoverSourceId] = useState<string | null>(null);
  const [activeTextEngine, setActiveTextEngine] = useState<NodeTextEngine | null>(null);
  const [pathAttachedNodePreview, setPathAttachedNodePreview] = useState<{ sourceId: string; dx: number; dy: number } | null>(null);
  const [dragPatchMode, setDragPatchMode] = useState<"partial" | "full">("partial");
  const contextMenus = useCanvasContextMenuState();
  const { contextMenuState, setContextMenuState, contextMenuContextRef, contextMenuHandleIdOverride } = contextMenus;
  const [equationModalTarget, setEquationModalTarget] = useState<EquationNodeTarget | null>(null);
  const applyActionWithFeedbackRef = useRef<ApplyActionWithFeedbackFn | null>(null);
  const clearPendingNodePositionTargetPick = useCallback(() => {
    suppressNodeAnchorClickRef.current = false;
    setPendingNodePositionTargetPick(null);
    setPendingNodePositionAnchorHoverSourceId(null);
    setNodeAnchorOverlay(null);
  }, []);
  const bucketPreviewSessionRef = useRef<BucketPreviewSession | null>(null);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | null = null;

    const accessibility = platform.accessibility;
    if (!accessibility) {
      setPrefersNonBlinkingTextInsertionIndicator(false);
      return () => {};
    }

    const prefersPromise = accessibility.prefersNonBlinkingTextInsertionIndicator?.();
    if (prefersPromise) {
      void prefersPromise
        .then((value) => {
          if (!cancelled && typeof value === "boolean") {
            setPrefersNonBlinkingTextInsertionIndicator(value);
          }
        })
        .catch(() => {});
    }

    const bindResult = accessibility.bindPrefersNonBlinkingTextInsertionIndicatorChange?.((value) => {
      if (!cancelled) {
        setPrefersNonBlinkingTextInsertionIndicator(value);
      }
    });
    if (bindResult) {
      void Promise.resolve(bindResult)
        .then((nextUnlisten) => {
          if (!cancelled) {
            unlisten = nextUnlisten ?? null;
          } else {
            nextUnlisten?.();
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [platform.accessibility]);
  useLayoutEffect(() => {
    canvasTextEditStateRef.current = canvasTextEditState;
  }, [canvasTextEditState]);

  const emptiedTextRef = useRef<{
    sourceId: string;
    step: NonNullable<ReturnType<typeof useEditorStore.getState>["lastStep"]>;
  } | null>(null);

  const dispatchCanvasTextEditAction = useCallback((action: CanvasTextEditAction) => {
    const ended = canvasTextEditStateRef.current.session;
    const reduced = reduceCanvasTextEdit(canvasTextEditStateRef.current, action);
    canvasTextEditStateRef.current = reduced.state;
    setCanvasTextEditState(reduced.state);
    if (ended !== null && ended.sourceId !== reduced.state.session?.sourceId && ended.text.trimEnd() === "") {
      const step = useEditorStore.getState().lastStep;
      if (step?.mergeKey === ended.historyMergeKey) emptiedTextRef.current = { sourceId: ended.sourceId, step };
    }
    for (const effect of reduced.effects) {
      if (effect.type !== "apply_source_patch") {
        continue;
      }
      dispatch({
        type: "APPLY_EDIT_ACTION",
        action: {
          kind: "updateNodeText",
          elementId: effect.sourceId,
          text: effect.nextText
        },
        historyMergeKey: effect.historyMergeKey,
        precomputedResult: {
          kind: "success",
          newSource: effect.nextSource,
          patches: [
            {
              oldSpan: effect.previousSpan,
              newSpan: effect.changedSpan,
              replacement: effect.replacement
            }
          ],
          changedSourceIds: [effect.sourceId]
        }
      });
    }
  }, [dispatch]);

  const closeTextEditingSession = useCallback(() => {
    dispatchCanvasTextEditAction({ type: "session_close" });
  }, [dispatchCanvasTextEditAction]);

  const activeCanvasTextEditSourceId = textEditingSession?.sourceId ?? null;
  useEffect(() => {
    dispatch({ type: "SET_ACTIVE_CANVAS_TEXT_EDIT", sourceId: activeCanvasTextEditSourceId });
    return () => {
      dispatch({ type: "SET_ACTIVE_CANVAS_TEXT_EDIT", sourceId: null });
    };
  }, [activeCanvasTextEditSourceId, dispatch]);

  const canvasCommandStateRef = useRef<{
    source: string;
    selectedElementIds: ReadonlySet<string>;
    sceneElements: readonly SceneElement[];
    viewBox: SvgViewBox | null;
    editParseOptions: typeof editParseOptions;
  } | null>(null);
  canvasCommandStateRef.current = {
    source,
    selectedElementIds,
    sceneElements: snapshot.scene?.elements ?? [],
    viewBox: svgResult?.viewBox ?? null,
    editParseOptions
  };
  const handleAddNodeAdornmentCommand = useCallback((kind: "label" | "pin") => {
    const state = canvasCommandStateRef.current;
    if (!state) {
      return;
    }
    const result = resolveNodeAdornmentContextAction({
      source: state.source,
      clickedTargetId: contextMenuContextRef.current.clickedTargetId,
      selectedTargetId: state.selectedElementIds.size === 1 ? [...state.selectedElementIds][0] ?? null : null,
      clickedWorld: contextMenuContextRef.current.clickedWorld,
      sceneElements: state.sceneElements,
      viewBox: state.viewBox,
      adornmentKind: kind,
      text: kind === "pin" ? "Pin" : "Label",
      parseOptions: state.editParseOptions
    });
    if (result.kind !== "ready") {
      return;
    }
    dispatch({
      type: "APPLY_EDIT_ACTION",
      action: result.action
    });
    setPendingTextEditTargetId(result.pendingTextTargetId);
  }, [contextMenuContextRef, dispatch]);
  const handlePositionNodeRelativeToCommand = useCallback(() => {
    const state = canvasCommandStateRef.current;
    const selectedSourceId = state?.selectedElementIds.size === 1 ? [...state.selectedElementIds][0] ?? null : null;
    if (!selectedSourceId) {
      return;
    }
    closeTextEditingSession();
    clearPendingNodePositionTargetPick();
    setPendingNodePositionTargetPick({ nodeSourceId: selectedSourceId });
  }, [clearPendingNodePositionTargetPick, closeTextEditingSession]);
  const handleConvertNodePositionToAbsoluteCommand = useCallback(() => {
    const state = canvasCommandStateRef.current;
    const selectedSourceId = state?.selectedElementIds.size === 1 ? [...state.selectedElementIds][0] ?? null : null;
    const applyActionWithFeedback = applyActionWithFeedbackRef.current;
    if (!selectedSourceId || !applyActionWithFeedback) {
      return;
    }
    applyActionWithFeedback({
      kind: "convertNodePositionToAbsolute",
      nodeId: selectedSourceId
    });
    clearPendingNodePositionTargetPick();
  }, [clearPendingNodePositionTargetPick]);
  const handleOpenEditEquationCommand = useCallback((target: EquationNodeTarget) => {
    setEquationModalTarget(target);
  }, []);

  const commandRuntime = useEditorCommandRuntime({
    onAddNodeAdornment: handleAddNodeAdornmentCommand,
    onPositionNodeRelativeTo: handlePositionNodeRelativeToCommand,
    onConvertNodePositionToAbsolute: handleConvertNodePositionToAbsoluteCommand,
    onSimplifySelectedPath: simplifiableCurve ? () => { simplifySelectedPath(); } : undefined,
    onOpenEditEquation: handleOpenEditEquationCommand,
    onOpenRepeat,
    activeHandleIdOverride: contextMenuHandleIdOverride
  });
  useImperativeHandle(commandHandle, () => ({ runCommand: commandRuntime.runCommand }), [commandRuntime]);

  const dispatchCanvasTransform = useCallback(
    (transform: CanvasTransform) => {
      if (
        Math.abs(transform.translateX - canvasTransform.translateX) < 1e-9 &&
        Math.abs(transform.translateY - canvasTransform.translateY) < 1e-9 &&
        Math.abs(transform.scale - canvasTransform.scale) < 1e-9
      ) {
        return;
      }
      dispatch({ type: "SET_CANVAS_TRANSFORM", transform });
    },
    [canvasTransform.scale, canvasTransform.translateX, canvasTransform.translateY, dispatch]
  );

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const topRulerRef = useRef<SVGSVGElement | null>(null);
  const leftRulerRef = useRef<SVGSVGElement | null>(null);
  const interactionSvgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressNextBackgroundClickRef = useRef(false);
  const previousCanvasContextKeyRef = useRef(canvasFigureContextKey(activeDocumentId, activeFigureId));
  const pendingAddedSelectionRef = useRef<PendingAddedSelection | null>(null);
  const canvasTransformRef = useRef(canvasTransform);
  const autoViewRef = useRef<CanvasTransform | null>(null);
  const selectedElementIdsRef = useRef(selectedElementIds);
  const svgResultRef = useRef(svgResult);
  const sourceBoundsSvgRef = useRef<SourceBoundsMap>(new Map<string, SvgBounds>());
  const liveResizeFramesRef = useRef(new Map<string, ReturnType<typeof resolveResizeFrameForSource>>());
  const previousViewBoxRef = useRef<SvgViewBox | null>(null);
  const fitToContentModeActiveRef = useRef(fitToContentModeActive);
  fitToContentModeActiveRef.current = fitToContentModeActive;
  const setFitToContentModeActive = useCallback((active: boolean) => {
    fitToContentModeActiveRef.current = active;
    dispatch({ type: "SET_FIT_TO_CONTENT_MODE", active });
  }, [dispatch]);
  const navigateCanvas = useCallback((transform: CanvasTransform) => {
    if (fitToContentModeActiveRef.current) setFitToContentModeActive(false);
    autoViewRef.current = null;
    dispatchCanvasTransform(transform);
  }, [dispatchCanvasTransform, setFitToContentModeActive]);
  const guideDragRef = useRef<GuideDragState | null>(null);
  const snapDebugDragRef = useRef<SnapDebugOverlayDragState | null>(null);
  const textEngineRef = useRef<NodeTextEngine | null>(null);
  const svgLayerHostRef = useRef<HTMLDivElement | null>(null);
  const appliedPathAttachedNodePreviewRef = useRef<Array<{ element: SVGElement; transform: string | null }>>([]);
  const textEditTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const textEditPopupRef = useRef<HTMLDivElement | null>(null);
  const [textEditPopupHeight, setTextEditPopupHeight] = useState<number | null>(null);
  const [textEditCaretOverlay, setTextEditCaretOverlay] = useState<TextEditCaretOverlay | null>(null);
  const supportsFieldSizing = typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("field-sizing", "content");
  const textEditTextareaSizing = useMemo(() => {
    if (!textEditingSession || supportsFieldSizing) {
      return null;
    }

    const lines = textEditingSession.text.split(/\r?\n/);
    return {
      rows: Math.max(1, lines.length)
    };
  }, [supportsFieldSizing, textEditingSession]);
  const textSelectionDragRef = useRef<{
    pointerId: number;
    sourceId: string;
    sceneTextId: string;
    anchorOffset: number;
    mode: TextSelectionDragMode;
    anchorLineRange: TextLineRange | null;
  } | null>(null);
  const pendingTextEditPasteRef = useRef<string | null>(null);
  const pendingTextEditInsertTextRef = useRef<string | null>(null);

  useEffect(() => {
    if (!textEditingSession) {
      pendingTextEditPasteRef.current = null;
      pendingTextEditInsertTextRef.current = null;
    }
  }, [textEditingSession]);

  useEffect(() => {
    for (const entry of appliedPathAttachedNodePreviewRef.current) {
      if (entry.transform == null) {
        entry.element.removeAttribute("transform");
      } else {
        entry.element.setAttribute("transform", entry.transform);
      }
    }
    appliedPathAttachedNodePreviewRef.current = [];

    if (!pathAttachedNodePreview) {
      return;
    }
    const host = svgLayerHostRef.current;
    if (!host) {
      return;
    }
    const selector = `[data-source-id='${pathAttachedNodePreview.sourceId.replace(/'/g, "\\'")}']`;
    const elements = Array.from(host.querySelectorAll<SVGElement>(selector));
    if (elements.length === 0) {
      return;
    }
    appliedPathAttachedNodePreviewRef.current = elements.map((element) => {
      const transform = element.getAttribute("transform");
      const previewTransform =
        `translate(${formatNumber(pathAttachedNodePreview.dx)} ${formatNumber(pathAttachedNodePreview.dy)})` +
        (transform ? ` ${transform}` : "");
      element.setAttribute("transform", previewTransform);
      return { element, transform };
    });
  }, [pathAttachedNodePreview, snapshot.source]);

  const editedCurveIds = session.matches({ work: { objects: "editingPoints" } }) ? selectedElementIds : null;
  useEffect(() => {
    const host = svgLayerHostRef.current;
    if (!host || !editedCurveIds) return;
    const objects = Array.from(host.querySelectorAll<SVGElement>("[data-source-id]"));
    const edited = objects.filter((element) => editedCurveIds.has(element.getAttribute("data-source-id") ?? ""));
    const dimmed: Array<{ element: SVGElement; opacity: string }> = [];
    for (const element of objects) {
      if (edited.some((curve) => curve.contains(element) || element.contains(curve))) continue;
      if (dimmed.some((entry) => entry.element.contains(element))) continue;
      dimmed.push({ element, opacity: element.style.opacity });
      element.style.opacity = String(EDIT_POINTS_DIM_OPACITY);
    }
    return () => { for (const entry of dimmed) entry.element.style.opacity = entry.opacity; };
  }, [editedCurveIds, svgResult]);
  const pendingTouchViewportRef = useRef<PendingTouchViewport | null>(null);

  if (dragTooltip && !dragTooltipBoundaryRef.current && viewportRef.current) {
    const r = viewportRef.current.getBoundingClientRect();
    dragTooltipBoundaryRef.current = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  } else if (!dragTooltip) {
    dragTooltipBoundaryRef.current = null;
  }

  const setActiveCanvasDragKind = useCallback(
    (kind: CanvasDragKind | null) => {
      dispatch({ type: "SET_ACTIVE_CANVAS_DRAG", kind });
    },
    [dispatch]
  );

  const setDragState = useCallback(
    (next: DragState | null) => {
      dragRef.current = next;
      if (!next) {
        setNodeAnchorOverlay(null);
        setDragTooltip(null);
      }
      setDragCursorLock(dragCursorForState(next));
      setActiveCanvasDragKind(canvasDragKindFromDragState(next));
    },
    [setActiveCanvasDragKind]
  );

  useLayoutEffect(() => {
    const nextContextKey = canvasFigureContextKey(activeDocumentId, activeFigureId);
    if (previousCanvasContextKeyRef.current === nextContextKey) {
      return;
    }
    previousCanvasContextKeyRef.current = nextContextKey;

    pathDraftRef.current = null;
    freehandDraftRef.current = null;
    textSelectionDragRef.current = null;
    const pendingTouch = pendingTouchViewportRef.current;
    if (pendingTouch) {
      clearTimeout(pendingTouch.timer);
      pendingTouchViewportRef.current = null;
    }
    guideDragRef.current = null;
    document.body.classList.remove("is-dragging-guide-horizontal");
    document.body.classList.remove("is-dragging-guide-vertical");

    closeTextEditingSession();
    clearPendingNodePositionTargetPick();
    setPathDraft(null);
    setFreehandDraft(null);
    setPathSegmentDraft(null);
    setToolDraft(null);
    setBezierBendDraft(null);
    setPendingBezier(null);
    setMarqueeDraft(null);
    setMagnifierState(null);
    setPendingTextEditTargetId(null);
    setPathAttachedNodePreview(null);
    setToolCursorWorld(null);
    setNodeAnchorOverlay(null);
    setSnapLines([]);
    setGuidePreview(null);
    setContextMenuState(null);
    setWarning(null);
    dispatch({ type: "SET_HOVERED_ELEMENT", id: null });
    if (dragRef.current) {
      setDragState(null);
    }
  }, [
    activeDocumentId,
    activeFigureId,
    clearPendingNodePositionTargetPick,
    closeTextEditingSession,
    dispatch,
    setContextMenuState,
    setDragState,
    setFreehandDraft
  ]);

  const logSnapDebug = useCallback(
    (input: SnapDebugLogInput) => {
      if (!showDevPanel) {
        return;
      }

      const lines = input.lines ?? [];
      const nextSnapDebug = {
        atIso: new Date().toISOString(),
        phase: input.phase,
        note: input.note ?? null,
        snapshotMatchesSource: input.snapshotMatchesSource,
        dragKind: input.dragKind,
        rawPoint: toDebugPoint(input.rawPoint),
        rawDelta: toDebugPoint(input.rawDelta),
        snappedPoint: toDebugPoint(input.snappedPoint),
        snappedDelta: toDebugPoint(input.snappedDelta),
        offset: toDebugPoint(input.offset),
        context: summarizeSnapContextForDebug(input.context),
        lineCount: lines.length,
        lineSummary: summarizeSnapLinesForDebug(lines)
      };
      setSnapDebug(nextSnapDebug);
      dispatch({
        type: "SET_SNAP_DEBUG",
        snapDebug: nextSnapDebug,
        log: {
          id: `snap:${nextSnapDebug.atIso}:${nextSnapDebug.phase}`,
          atIso: nextSnapDebug.atIso,
          source: "snap",
          level: input.note ? "warning" : "info",
          message: input.note ? `${input.phase}: ${input.note}` : input.phase,
          data: {
            dragKind: nextSnapDebug.dragKind,
            snapshotMatchesSource: nextSnapDebug.snapshotMatchesSource,
            lineCount: nextSnapDebug.lineCount,
            context: nextSnapDebug.context
          }
        }
      });
    },
    [dispatch, showDevPanel]
  );

  const performSnapHapticFeedback = useCallback(() => {
    if (!snapHapticsEnabled) {
      return;
    }
    if (!platform.id.startsWith("desktop")) {
      return;
    }
    if (typeof navigator === "undefined" || !/(mac|iphone|ipad)/i.test(navigator.platform)) {
      return;
    }
    void platform.haptics?.performSnapFeedback?.();
  }, [platform, snapHapticsEnabled]);

  const onSnapDebugMovePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) {
        return;
      }
      snapDebugDragRef.current = {
        kind: "move",
        startClient: makeClientPoint(px(event.clientX), px(event.clientY)),
        startLeft: snapDebugRect.left,
        startTop: snapDebugRect.top
      };
      document.body.classList.add("is-dragging-snap-debug");
      event.preventDefault();
      event.stopPropagation();
    },
    [snapDebugRect.left, snapDebugRect.top]
  );

  const onSnapDebugResizePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) {
        return;
      }
      snapDebugDragRef.current = {
        kind: "resize",
        startClient: makeClientPoint(px(event.clientX), px(event.clientY)),
        startWidth: snapDebugRect.width,
        startHeight: snapDebugRect.height
      };
      document.body.classList.add("is-resizing-snap-debug");
      event.preventDefault();
      event.stopPropagation();
    },
    [snapDebugRect.height, snapDebugRect.width]
  );

  useEffect(() => {
    let cancelled = false;
    void createMathJaxNodeTextEngine({ font: mathJaxFont })
      .then((engine) => {
        if (!cancelled) {
          textEngineRef.current = engine;
          setActiveTextEngine(engine);
        }
      })
      .catch(() => {
        if (!cancelled) {
          textEngineRef.current = null;
          setActiveTextEngine(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mathJaxFont]);

  useEffect(() => {
    function onPointerMove(event: PointerEvent) {
      const drag = snapDebugDragRef.current;
      if (!drag) {
        return;
      }

      if (viewportSize.width <= 0 || viewportSize.height <= 0) {
        return;
      }

      if (drag.kind === "move") {
        setSnapDebugRect((current) =>
          clampSnapDebugOverlayRect(
            {
              ...current,
              left: drag.startLeft + (event.clientX - drag.startClient.x),
              top: drag.startTop + (event.clientY - drag.startClient.y)
            },
            viewportSize.width,
            viewportSize.height
          )
        );
        return;
      }

      setSnapDebugRect((current) =>
        clampSnapDebugOverlayRect(
            {
              ...current,
            width: drag.startWidth + (event.clientX - drag.startClient.x),
            height: drag.startHeight + (event.clientY - drag.startClient.y)
            },
          viewportSize.width,
          viewportSize.height
        )
      );
    }

    function clearSnapDebugDragState() {
      if (!snapDebugDragRef.current) {
        return;
      }
      snapDebugDragRef.current = null;
      document.body.classList.remove("is-dragging-snap-debug");
      document.body.classList.remove("is-resizing-snap-debug");
    }

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", clearSnapDebugDragState);
    window.addEventListener("pointercancel", clearSnapDebugDragState);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", clearSnapDebugDragState);
      window.removeEventListener("pointercancel", clearSnapDebugDragState);
      clearSnapDebugDragState();
    };
  }, [viewportSize.height, viewportSize.width]);

  useEffect(() => {
    if (!showDevPanel) {
      return;
    }
    if (viewportSize.width <= 0 || viewportSize.height <= 0) {
      return;
    }
    setSnapDebugRect((current) =>
      clampSnapDebugOverlayRect(current, viewportSize.width, viewportSize.height)
    );
  }, [showDevPanel, viewportSize.height, viewportSize.width]);

  const pendingNodePositionTargetAnchors = useMemo(
    () =>
      collectRelativePositionTargetAnchors({
        snapshot,
        sourceId: pendingNodePositionTargetPick?.nodeSourceId ?? null
      }),
    [pendingNodePositionTargetPick?.nodeSourceId, snapshot]
  );
  const pendingNodePositionTargetStatusBySourceId = useMemo(() => {
    const statusBySourceId = new Map<string, NodePositionTargetStatus>();
    if (!pendingNodePositionTargetPick || pendingNodePositionTargetAnchors.length === 0) {
      return statusBySourceId;
    }
    const sourceFingerprint = buildSnapshotEditSourceFingerprint({
      documentId: activeDocumentId,
      sourceRevision,
      sourceLength: source.length,
      sourceRefs: snapshot.editHandles.map((handle) => handle.sourceRef)
    });
    for (const anchor of pendingNodePositionTargetAnchors) {
      const targetSourceId = anchor.nodeSourceId?.trim();
      if (!targetSourceId) {
        continue;
      }
      const action: EditAction = {
        kind: "positionNodeRelativeTo",
        nodeId: pendingNodePositionTargetPick.nodeSourceId,
        targetNodeName: anchor.nodeName,
        targetNodeSourceId: targetSourceId
      };
      const preflight = preflightPositionNodeRelativeToAction(source, action, {
        evaluateOptions: { sourceFingerprint, textEngine: activeTextEngine },
        parseOptions: { ...editParseOptions, propertyWriteMode: "drag-frame", sourceFingerprint }
      });
      const { result } = preflight;
      if (result.kind === "success" || result.kind === "partial") {
        statusBySourceId.set(targetSourceId, {
          anchor,
          action,
          result,
          preview: preflight.preview,
          usable: true,
          reason: null
        });
        continue;
      }
      const rawReason = result.kind === "unsupported" ? result.reason : result.message;
      statusBySourceId.set(targetSourceId, {
        anchor,
        action,
        result,
        preview: null,
        usable: false,
        reason: formatNodePositionTargetFailureReason({
          rawReason,
          currentNodeSourceId: pendingNodePositionTargetPick.nodeSourceId,
          target: anchor,
          snapshot
        })
      });
    }
    return statusBySourceId;
  }, [
    activeDocumentId,
    activeTextEngine,
    editParseOptions,
    pendingNodePositionTargetAnchors,
    pendingNodePositionTargetPick,
    snapshot,
    source,
    sourceRevision
  ]);

  const pendingNodePositionHitRegionCursorByTargetId = useMemo(() => {
    if (!pendingNodePositionTargetPick) {
      return;
    }
    const cursorByTargetId = new Map<string, string>();
    for (const [sourceId, status] of pendingNodePositionTargetStatusBySourceId) {
      cursorByTargetId.set(sourceId, status.usable ? "pointer" : "not-allowed");
    }
    return cursorByTargetId;
  }, [pendingNodePositionTargetPick, pendingNodePositionTargetStatusBySourceId]);

  const pendingNodePositionEffectiveHoverSourceId = pendingNodePositionTargetPick
    ? pendingNodePositionAnchorHoverSourceId ?? hoveredElementId
    : null;

  const pendingNodePositionAnchorOverlay = useMemo<NodeAnchorOverlayState | null>(() => {
    if (!pendingNodePositionTargetPick || pendingNodePositionTargetAnchors.length === 0) {
      return null;
    }
    const hoveredStatus = pendingNodePositionEffectiveHoverSourceId
      ? pendingNodePositionTargetStatusBySourceId.get(pendingNodePositionEffectiveHoverSourceId)
      : null;
    const anchorStateBySourceId = new Map<string, { disabled?: boolean }>();
    for (const [sourceId, status] of pendingNodePositionTargetStatusBySourceId) {
      anchorStateBySourceId.set(sourceId, {
        disabled: !status.usable
      });
    }
    return {
      visibleAnchors: pendingNodePositionTargetAnchors,
      snappedAnchor: hoveredStatus?.usable ? hoveredStatus.anchor : null,
      anchorStateBySourceId,
      radiusScale: 1.45
    };
  }, [
    pendingNodePositionEffectiveHoverSourceId,
    pendingNodePositionTargetAnchors,
    pendingNodePositionTargetPick,
    pendingNodePositionTargetStatusBySourceId
  ]);

  const nodePositionTargetTooltip = useMemo(() => {
    if (!pendingNodePositionTargetPick || !pendingNodePositionEffectiveHoverSourceId || !svgResult) {
      return null;
    }
    const status = pendingNodePositionTargetStatusBySourceId.get(pendingNodePositionEffectiveHoverSourceId);
    if (!status || status.usable || !status.reason) {
      return null;
    }
    const viewportRect = viewportRef.current?.getBoundingClientRect();
    if (!viewportRect) {
      return null;
    }
    const svg = worldToSvgPoint(status.anchor.world, svgResult.viewBox);
    return {
      content: status.reason,
      anchor: {
        x: viewportRect.left + canvasTransform.translateX + (svg.x - svgResult.viewBox.x) * canvasTransform.scale,
        y: viewportRect.top + canvasTransform.translateY + (svg.y - svgResult.viewBox.y) * canvasTransform.scale
      }
    };
  }, [
    canvasTransform.scale,
    canvasTransform.translateX,
    canvasTransform.translateY,
    pendingNodePositionEffectiveHoverSourceId,
    pendingNodePositionTargetPick,
    pendingNodePositionTargetStatusBySourceId,
    svgResult
  ]);

  const nodePositionLinks = useMemo<NodePositionLinkDisplay[]>(() => {
    const links: NodePositionLinkDisplay[] = [];
    for (const handle of snapshot.editHandles) {
      if (
        handle.handleType !== "node-positioning" ||
        !selectedElementIds.has(handle.sourceRef.sourceId)
      ) {
        continue;
      }
      const targetCenterAnchor = snapshot.semanticResult?.nodeAnchorTargets.find(
        (anchor) =>
          anchor.anchor === "center" &&
          anchor.nodeName === handle.positioningContext.targetNodeName
      );
      const endpoints = resolveNodePositionLinkEndpoints(
        handle.positioningContext,
        handle.positioningContext.direction
      );
      links.push({
        key: `selected:${handle.id}`,
        sourceId: handle.sourceRef.sourceId,
        targetSourceId: targetCenterAnchor?.nodeSourceId,
        from: endpoints.from,
        to: endpoints.to
      });
    }

    if (pendingNodePositionTargetPick && pendingNodePositionEffectiveHoverSourceId) {
      const status = pendingNodePositionTargetStatusBySourceId.get(pendingNodePositionEffectiveHoverSourceId);
      if (status?.usable && status.preview) {
        links.push({
          key: `pending:${pendingNodePositionTargetPick.nodeSourceId}:${status.anchor.nodeSourceId ?? status.anchor.nodeName}`,
          sourceId: pendingNodePositionTargetPick.nodeSourceId,
          targetSourceId: status.anchor.nodeSourceId,
          from: status.preview.currentAnchor,
          to: status.preview.targetAnchor
        });
      }
    }

    return links;
  }, [
    pendingNodePositionEffectiveHoverSourceId,
    pendingNodePositionTargetPick,
    pendingNodePositionTargetStatusBySourceId,
    selectedElementIds,
    snapshot
  ]);

  useEffect(() => {
    if (!pendingNodePositionTargetPick) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      const isUndo = matchesCommand(APP_MENU_COMMAND_IDS.UNDO, event, useSettingsStore.getState().settings.keybindings);
      if (event.key !== "Escape" && !isUndo) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      clearPendingNodePositionTargetPick();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => { window.removeEventListener("keydown", handleKeyDown, true); };
  }, [clearPendingNodePositionTargetPick, pendingNodePositionTargetPick]);

  const {
    nodeAnchorTargets,
    matrixCellAnchorHints,
    dragCapability,
    directManipulationDisabledReasonBySourceId,
    draggableSourceIds,
    sceneTextByRegionKey,
    sourceBoundsSvg,
    matrixSelectionSourceIds,
    resizeFramesBySource,
    selectionBoxes,
    selectedAdornmentConnectors,
    adornmentHighlightBoxes,
    curveControlLines,
    marqueeBounds,
    handleDisplays,
    hitRegions,
    visibleRanges,
    viewportWorldBounds,
    scopeOverlay,
    selectionBounds
  } = useCanvasSelectionDerivedState({
    snapshot,
    selectedElementIds,
    svgResult,
    canvasTransform,
    marqueeDraft,
    toolMode,
    frameMode,
    viewportSize,
    ROTATE_HANDLE_OFFSET_PX
  });

  const selectedOriginal = useMemo(() => {
    if (snapshot.source !== source || selectedElementIds.size !== 1) return null;
    const selectedId = [...selectedElementIds][0];
    const find = (items: readonly Statement[]): Statement | null => {
      for (const statement of items) {
        if (statement.id === selectedId) return statement;
        if (statement.kind === "Scope") { const inner = find(statement.body); if (inner) return inner; }
      }
      return null;
    };
    const statement = find(snapshot.parseResult?.figure.body ?? []);
    if (!statement) return null;
    const entries = originalStrokes(source).filter(entry => statement.span.from >= entry.drawingFrom && statement.span.to <= entry.drawingTo);
    return entries.length === 1 ? entries[0] : null;
  }, [selectedElementIds, snapshot.parseResult, snapshot.source, source]);
  const unreadableStrokeWarning = useMemo(() => {
    const unreadable = unreadableStrokeRecords(source);
    if (unreadable.length === 0) return null;
    const line = source.slice(0, unreadable[0].from).split("\n").length;
    return `${unreadable.length} stroke record${unreadable.length === 1 ? "" : "s"} cannot be read (line ${line}: ${unreadable[0].reason}). The drawing stays in the figure as ordinary paths, and the record stays in the source.`;
  }, [source]);

  canvasTransformRef.current = canvasTransform;
  selectedElementIdsRef.current = selectedElementIds;
  svgResultRef.current = svgResult;
  sourceBoundsSvgRef.current = sourceBoundsSvg;
  liveResizeFramesRef.current = resizeFramesBySource;

  const formatFigureCoordinate = (value: number): string => String(Number(value.toFixed(2)));
  const [pointerPosition, setPointerPosition] = useState("");
  useEffect(() => {
    function onPointerMove(event: PointerEvent) {
      const viewport = viewportRef.current?.getBoundingClientRect();
      const svg = interactionSvgRef.current;
      const viewBox = svgResultRef.current?.viewBox;
      if (!viewport || !svg || !viewBox) return;
      const inside = event.clientX >= viewport.left && event.clientX <= viewport.right &&
        event.clientY >= viewport.top && event.clientY <= viewport.bottom;
      let next = "";
      if (inside) {
        const world = clientToWorldPoint(makeClientPoint(px(event.clientX), px(event.clientY)), svg, viewBox);
        if (world) next = `${formatFigureCoordinate(world.x / PT_PER_CM)}, ${formatFigureCoordinate(world.y / PT_PER_CM)}`;
      }
      setPointerPosition((current) => (current === next ? current : next));
    }
    window.addEventListener("pointermove", onPointerMove);
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, []);

  const {
    snapGuideInput,
    snapSettingsPatch,
    renderedGuides,
    rulers,
    gridLines,
    resolveGuideFromClient,
    isPointerOverGuideDeleteZone,
    onGuidePointerDown,
    onTopRulerPointerDown,
    onLeftRulerPointerDown
  } = useCanvasGuidesAndRulers({
    source,
    parseOptions: editParseOptions,
    showGuides,
    guides,
    guidePreview,
    latticeLock,
    snapObjects,
    snapAlignment,
    gridMinorTargetPx,
    canvasTransform,
    svgResult,
    visibleRanges,
    showGrid,
    showRulers,
    viewportRef,
    topRulerRef,
    svgResultRef,
    canvasTransformRef,
    guideDragRef,
    setGuidePreview,
    LEFT_RULER_DRAG_SOURCE_WIDTH_PX
  });

  const { toolPreview } = useCanvasDerivedState({
    svgResult,
    latticeLock,
    latticeTransform: snapSettingsPatch.latticeTransform,
    toolMode,
    toolDraft,
    toolCursorWorld,
    selectedAddShape,
    freehandDraft,
    settlingInk,
    pathDraft,
    pathSegmentDraft,
    pendingBezier,
    arcDraft,
    tapDraft,
    bezierBendDraft,
    canvasTransform
  });

  const { maxZoomScale, viewReady } = useCanvasViewportPersistence({
    fitToContentModeActive,
    fitToContentModeActiveRef,
    setFitToContentModeActive,
    activeCanvasDragKind,
    activeSourceScrubSourceId,
    snapshotSource: snapshot.source,
    source,
    lastEditChangeToken,
    coordinateFrame: snapSettingsPatch.latticeTransform,
    contentBounds: snapshot.scene?.bounds,
    selectionBounds,
    baseSvgResult,
    svgResult,
    viewportSize,
    previousViewBoxRef,
    dispatch,
    dispatchCanvasTransform,
    activeDocumentId,
    activeFigureId,
    tabOrder,
    canvasTransform,
    viewportRef,
    canvasTransformRef,
    autoViewRef,
    fitToContentRequestToken,
    zoomRequestToken,
    zoomRequestDirection,
    zoomScaleRequestToken,
    zoomScaleRequestValue,
    MIN_SCALE,
    MAX_SCALE
  });

  const copyWarningToClipboard = useCallback(() => {
    if (!warning) {
      return;
    }
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      return;
    }
    void navigator.clipboard.writeText(warning);
  }, [warning]);

  const onWarningBarKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key !== "Enter" && event.key !== " ") {
        return;
      }
      event.preventDefault();
      copyWarningToClipboard();
    },
    [copyWarningToClipboard]
  );

  const applyActionWithFeedback = useCallback(
    (action: EditAction, historyMergeKey?: string, base?: EditBase, recordInHistory?: boolean): ApplyActionFeedback => {
      const sourceForEdit = base?.source ?? source;
      const editHandles = base?.editHandles ?? snapshot.editHandles;
      const sourceFingerprint = base?.editHandles
        ? base.editHandles.find((handle) => handle.sourceRef.sourceFingerprint)?.sourceRef.sourceFingerprint
        : buildSnapshotEditSourceFingerprint({
            documentId: activeDocumentId,
            sourceRevision,
            sourceLength: sourceForEdit.length,
            sourceRefs: editHandles.map((handle) => handle.sourceRef)
          });
      const result = applyEditAction(sourceForEdit, editHandles, action, {
        evaluateOptions: { sourceFingerprint, textEngine: textEngineRef.current },
        parseOptions: { ...editParseOptions, propertyWriteMode: "drag-frame", sourceFingerprint }
      });

      if (result.kind === "success" || result.kind === "partial") {
        if (result.kind === "partial") {
          const skippedCount = result.skippedHandles.length;
          setWarning(`${result.reason} (${skippedCount} handle${skippedCount === 1 ? "" : "s"} skipped)`);
        }

        const sourceChanged = result.newSource !== (base?.editHandles ? source : sourceForEdit);
        if (sourceChanged) {
          dispatch({
            type: "APPLY_EDIT_ACTION",
            action,
            historyMergeKey,
            recordInHistory,
            precomputedSource: sourceForEdit,
            precomputedAgainstGestureBase: base?.editHandles != null,
            precomputedResult: result
          });
        }
        return { sourceChanged, newSource: sourceChanged ? result.newSource : undefined };
      }

      if (result.kind === "unsupported") {
        if (action.kind === "resizeElement" && result.reason === RESIZE_NOOP_REASON) {
          return { sourceChanged: false };
        }
        if (action.kind === "moveAdornment" && result.reason === ADORNMENT_EDIT_NOOP_REASON) {
          return { sourceChanged: false };
        }
        if (action.kind === "movePathAttachedNode" && result.reason === PATH_ATTACHED_NODE_EDIT_NOOP_REASON) {
          return { sourceChanged: false };
        }
        if (action.kind === "cleanupPropertyWrites" && result.reason === PROPERTY_WRITE_CLEANUP_NOOP_REASON) {
          return { sourceChanged: false };
        }
        setWarning(result.reason);
      } else {
        setWarning(result.message);
      }

      return { sourceChanged: false };
    },
    [activeDocumentId, dispatch, editParseOptions, source, sourceRevision, snapshot.editHandles]
  );

  const [transformPreview, setTransformPreview] = useState<WorldPoint[] | null>(null);
  const handleGroupScalePointerDown = useCallback((event: ReactPointerEvent<SVGElement>, cornerWorld: WorldPoint, pivotWorld: WorldPoint) => {
    event.preventDefault();
    event.stopPropagation();
    const svg = interactionSvgRef.current;
    const viewBox = svgResult?.viewBox;
    if (!svg || !viewBox) return;
    const elementIds = [...selectedElementIds];
    const latticeTransform = snapSettingsPatch.latticeTransform;
    const axis = { x: cornerWorld.x - pivotWorld.x, y: cornerWorld.y - pivotWorld.y };
    const axisLengthSquared = axis.x * axis.x + axis.y * axis.y;
    if (axisLengthSquared <= 1e-9) return;
    const factorAt = (clientX: number, clientY: number): number | null => {
      const raw = clientToWorldPoint(makeClientPoint(px(clientX), px(clientY)), svg, viewBox);
      if (!raw) return null;
      const world = latticeLock ? snapToUnitLattice(raw, latticeTransform) : raw;
      return Math.max(0.05, ((world.x - pivotWorld.x) * axis.x + (world.y - pivotWorld.y) * axis.y) / axisLengthSquared);
    };
    const pointerId = event.pointerId;
    const stopListening = () => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
    };
    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.stopPropagation();
      const factor = factorAt(moveEvent.clientX, moveEvent.clientY);
      if (factor === null) return;
      setDragTooltip({ kind: "resize", anchor: makeClientPoint(px(moveEvent.clientX), px(moveEvent.clientY)), rows: [{ label: "Scale", value: `×${formatNumber(factor)}` }] });
      setTransformPreview([pivotWorld, makeWorldPoint(pt(cornerWorld.x), pt(pivotWorld.y)), cornerWorld, makeWorldPoint(pt(pivotWorld.x), pt(cornerWorld.y))]
        .map((point) => makeWorldPoint(pt(pivotWorld.x + factor * (point.x - pivotWorld.x)), pt(pivotWorld.y + factor * (point.y - pivotWorld.y)))));
    };
    const onCancel = (cancelEvent: PointerEvent) => {
      if (cancelEvent.pointerId !== pointerId) return;
      stopListening();
      setDragTooltip(null);
      setTransformPreview(null);
    };
    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      upEvent.stopPropagation();
      stopListening();
      setDragTooltip(null);
      setTransformPreview(null);
      suppressNextBackgroundClickRef.current = true;
      const factor = factorAt(upEvent.clientX, upEvent.clientY);
      if (factor === null || Math.abs(factor - 1) < 1e-6) return;
      const scaled = elementIds.find((id) => {
        const resolved = resolvePropertyTarget(source, id, editParseOptions);
        return resolved.kind === "found" && (resolved.target.options?.entries ?? []).some((entry) => entry.kind === "kv" && /(^|\/)scale around$/.test(entry.key.trim()));
      });
      if (scaled) {
        setWarning(`${scaled} is already scaled around a point; remove that scale before dilating the selection.`);
        return;
      }
      const lattice = latticeCoordinates(source, editParseOptions);
      if (!lattice) {
        setWarning("This picture has a singular coordinate frame.");
        return;
      }
      const pivot = lattice.toLattice(pivotWorld);
      const value = `{${formatNumber(factor, { fractionDigits: 4 })}:(${formatNumber(pivot.x, { fractionDigits: 4 })},${formatNumber(pivot.y, { fractionDigits: 4 })})}`;
      const mergeKey = makeMergeKey("group-scale", elementIds.join(","), pointerId);
      for (const elementId of elementIds) {
        applyActionWithFeedback({ kind: "setProperty", elementId, level: "command", key: "scale around", value }, mergeKey);
      }
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
  }, [applyActionWithFeedback, editParseOptions, latticeLock, selectedElementIds, snapSettingsPatch.latticeTransform, source, svgResult]);
  const handleShearPointerDown = useCallback((event: ReactPointerEvent<SVGElement>, display: Extract<HandleDisplay, { kind: "shear" }>) => {
    event.preventDefault();
    event.stopPropagation();
    const svg = interactionSvgRef.current;
    const viewBox = svgResult?.viewBox;
    if (!svg || !viewBox) return;
    const lattice = latticeCoordinates(source, editParseOptions);
    if (!lattice) {
      setWarning("This picture has a singular coordinate frame.");
      return;
    }
    const { toLattice } = lattice;
    const edge = toLattice(display.edgeWorld);
    const pivot = toLattice(display.pivotWorld);
    const bounds = collectSourceWorldBounds(snapshot.scene?.elements ?? []).get(display.elementId);
    const outline = bounds ? [[bounds.minX, bounds.minY], [bounds.maxX, bounds.minY], [bounds.maxX, bounds.maxY], [bounds.minX, bounds.maxY]]
      .map(([x, y]) => toLattice(makeWorldPoint(pt(x), pt(y)))) : null;
    const vertical = display.role === "right" || display.role === "left";
    const span = vertical ? edge.x - pivot.x : edge.y - pivot.y;
    if (Math.abs(span) <= 1e-9) return;
    const latticeTransform = snapSettingsPatch.latticeTransform;
    const shearAt = (clientX: number, clientY: number): number | null => {
      const raw = clientToWorldPoint(makeClientPoint(px(clientX), px(clientY)), svg, viewBox);
      if (!raw) return null;
      const pointer = toLattice(latticeLock ? snapToUnitLattice(raw, latticeTransform) : raw);
      return (vertical ? pointer.y - edge.y : pointer.x - edge.x) / span;
    };
    const pointerId = event.pointerId;
    const stopListening = () => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
    };
    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.stopPropagation();
      const k = shearAt(moveEvent.clientX, moveEvent.clientY);
      if (k === null) return;
      setDragTooltip({ kind: "resize", anchor: makeClientPoint(px(moveEvent.clientX), px(moveEvent.clientY)), rows: [{ label: "Shear", value: formatNumber(k, { fractionDigits: 4 }) }] });
      if (outline) setTransformPreview(outline.map((point) => lattice.toWorld(vertical
        ? { x: point.x, y: point.y + k * (point.x - pivot.x) }
        : { x: point.x + k * (point.y - pivot.y), y: point.y })));
    };
    const onCancel = (cancelEvent: PointerEvent) => {
      if (cancelEvent.pointerId !== pointerId) return;
      stopListening();
      setDragTooltip(null);
      setTransformPreview(null);
    };
    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      upEvent.stopPropagation();
      stopListening();
      setDragTooltip(null);
      setTransformPreview(null);
      suppressNextBackgroundClickRef.current = true;
      const k = shearAt(upEvent.clientX, upEvent.clientY);
      if (k === null || Math.abs(k) < 1e-6) return;
      const resolved = resolvePropertyTarget(source, display.elementId, editParseOptions);
      if (resolved.kind === "found" && (resolved.target.options?.entries ?? []).some((entry) => entry.kind === "kv" && /(^|\/)cm$/.test(entry.key.trim()))) {
        setWarning(`${display.elementId} already has a cm transform; remove it before shearing on the canvas.`);
        return;
      }
      const n = (value: number) => formatNumber(value, { fractionDigits: 4 });
      const value = vertical ? `{1,${n(k)},0,1,(0,${n(-k * pivot.x)})}` : `{1,0,${n(k)},1,(${n(-k * pivot.y)},0)}`;
      applyActionWithFeedback({ kind: "setProperty", elementId: display.elementId, level: "command", key: "cm", value }, makeMergeKey("shear", display.elementId, pointerId));
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
  }, [applyActionWithFeedback, editParseOptions, latticeLock, snapSettingsPatch.latticeTransform, snapshot.scene, source, svgResult]);
  const handleGroupRotatePointerDown = useCallback((event: ReactPointerEvent<SVGElement>, centerWorld: WorldPoint) => {
    event.preventDefault();
    event.stopPropagation();
    const svg = interactionSvgRef.current;
    const viewBox = svgResult?.viewBox;
    if (!svg || !viewBox) return;
    const elementIds = [...selectedElementIds];
    const pointerWorld = (clientX: number, clientY: number) => clientToWorldPoint(makeClientPoint(px(clientX), px(clientY)), svg, viewBox);
    const startWorld = pointerWorld(event.clientX, event.clientY);
    if (!startWorld) return;
    const startPointerAngleDeg = angleDeg(centerWorld, startWorld);
    const boundsBySource = collectSourceWorldBounds(snapshot.scene?.elements ?? []);
    const selected = elementIds.flatMap((id) => { const bounds = boundsBySource.get(id); return bounds ? [bounds] : []; });
    const frameCorners = selected.length === 0 ? [] : (() => {
      const minX = Math.min(...selected.map((bounds) => bounds.minX)), maxX = Math.max(...selected.map((bounds) => bounds.maxX));
      const minY = Math.min(...selected.map((bounds) => bounds.minY)), maxY = Math.max(...selected.map((bounds) => bounds.maxY));
      return [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]];
    })();
    const degreesAt = (moveEvent: PointerEvent): number | null => {
      const world = pointerWorld(moveEvent.clientX, moveEvent.clientY);
      if (!world) return null;
      return resolveDraggedRotateDeg({
        baseRotateDeg: 0,
        startPointerAngleDeg,
        currentPointerAngleDeg: angleDeg(centerWorld, world),
        shiftKey: moveEvent.shiftKey,
        ctrlOrMetaKey: moveEvent.ctrlKey || moveEvent.metaKey
      });
    };
    const pointerId = event.pointerId;
    const stopListening = () => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
    };
    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.stopPropagation();
      const degrees = degreesAt(moveEvent);
      if (degrees === null) return;
      setDragTooltip({ kind: "resize", anchor: makeClientPoint(px(moveEvent.clientX), px(moveEvent.clientY)), rows: [{ label: "Rotate", value: `${formatNumber(degrees)}°` }] });
      const radians = degrees * Math.PI / 180;
      setTransformPreview(frameCorners.map(([x, y]) => makeWorldPoint(
        pt(centerWorld.x + (x - centerWorld.x) * Math.cos(radians) - (y - centerWorld.y) * Math.sin(radians)),
        pt(centerWorld.y + (x - centerWorld.x) * Math.sin(radians) + (y - centerWorld.y) * Math.cos(radians)))));
    };
    const onCancel = (cancelEvent: PointerEvent) => {
      if (cancelEvent.pointerId !== pointerId) return;
      stopListening();
      setDragTooltip(null);
      setTransformPreview(null);
    };
    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      upEvent.stopPropagation();
      stopListening();
      setDragTooltip(null);
      setTransformPreview(null);
      suppressNextBackgroundClickRef.current = true;
      const degrees = degreesAt(upEvent);
      if (degrees === null || Math.abs(degrees) < 1e-6) return;
      const rotated = elementIds.find((id) => {
        const resolved = resolvePropertyTarget(source, id, editParseOptions);
        return resolved.kind === "found" && (resolved.target.options?.entries ?? []).some((entry) => entry.kind === "kv" && /(^|\/)rotate around$/.test(entry.key.trim()));
      });
      if (rotated) {
        setWarning(`${rotated} is already rotated around a point; remove that rotation before turning the selection.`);
        return;
      }
      const lattice = latticeCoordinates(source, editParseOptions);
      if (!lattice) {
        setWarning("This picture has a singular coordinate frame.");
        return;
      }
      const center = lattice.toLattice(centerWorld);
      const value = `{${formatNumber(degrees, { fractionDigits: 4 })}:(${formatNumber(center.x, { fractionDigits: 4 })},${formatNumber(center.y, { fractionDigits: 4 })})}`;
      const mergeKey = makeMergeKey("group-rotate", elementIds.join(","), pointerId);
      for (const elementId of elementIds) {
        applyActionWithFeedback({ kind: "setProperty", elementId, level: "command", key: "rotate around", value }, mergeKey);
      }
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
  }, [applyActionWithFeedback, editParseOptions, selectedElementIds, snapshot.scene, source, svgResult]);
  applyActionWithFeedbackRef.current = applyActionWithFeedback;

  const queueSelectionForAddedElement = useCallback(
    (preferredWorld: WorldPoint, preferredSourceId?: string, editText = false) => {
      const beforeIds = new Set<string>();
      for (const element of snapshot.scene?.elements ?? []) {
        beforeIds.add(element.sourceRef.sourceId);
      }
      pendingAddedSelectionRef.current = { beforeIds, preferredWorld, preferredSourceId, editText };
    },
    [snapshot.scene]
  );

  const untypedTextRef = useRef<{
    sourceBefore: string;
    placedSource: string;
    lastStep: ReturnType<typeof useEditorStore.getState>["lastStep"];
    sourceId: string | null;
    inEdit: boolean;
  } | null>(null);

  const placeTextInEdit = useCallback(
    (action: EditAction, at: WorldPoint): ApplyActionFeedback => {
      const before = useEditorStore.getState();
      queueSelectionForAddedElement(at, undefined, true);
      const feedback = applyActionWithFeedback(action, undefined, undefined, false);
      if (feedback.newSource !== undefined) {
        untypedTextRef.current = { sourceBefore: before.source, placedSource: feedback.newSource, lastStep: before.lastStep, sourceId: null, inEdit: false };
      }
      return feedback;
    },
    [applyActionWithFeedback, queueSelectionForAddedElement]
  );

  const discardUntypedText = useCallback((): boolean => {
    const untyped = untypedTextRef.current;
    if (!untyped) return false;
    untypedTextRef.current = null;
    const current = useEditorStore.getState();
    if (current.source !== untyped.placedSource || current.lastStep !== untyped.lastStep) return false;
    pendingAddedSelectionRef.current = null;
    setPendingTextEditTargetId(null);
    dispatchCanvasTextEditAction({ type: "session_close" });
    if (untyped.sourceId !== null && current.selectedElementIds.has(untyped.sourceId)) dispatch({ type: "CLEAR_SELECTION" });
    dispatch({ type: "SET_SOURCE_TRANSIENT", source: untyped.sourceBefore });
    return true;
  }, [dispatch, dispatchCanvasTextEditAction]);

  useEffect(() => {
    const untyped = untypedTextRef.current;
    if (!untyped) return;
    if (textEditingSession !== null && textEditingSession.sourceId === untyped.sourceId) {
      untyped.inEdit = true;
      return;
    }
    if (untyped.inEdit) discardUntypedText();
  }, [discardUntypedText, textEditingSession]);

  useEffect(() => {
    if (toolMode !== "addNode") discardUntypedText();
  }, [discardUntypedText, toolMode]);

  const removeEmptiedText = useCallback((): boolean => {
    const emptied = emptiedTextRef.current;
    if (!emptied) return false;
    const current = useEditorStore.getState();
    if (current.lastStep !== emptied.step || current.source !== emptied.step.sourceAfter) {
      emptiedTextRef.current = null;
      return false;
    }
    if (snapshot.source !== current.source) return true;
    emptiedTextRef.current = null;
    const named = snapshot.semanticResult?.nodeAnchorTargets.some((target) => target.nodeSourceId === emptied.sourceId);
    const drawn = snapshot.scene?.elements.some(
      (part) => part.sourceRef.sourceId === emptied.sourceId && part.kind !== "Text"
    );
    if (named || drawn) return false;
    return applyActionWithFeedback({ kind: "deleteElement", elementId: emptied.sourceId }, emptied.step.mergeKey).sourceChanged;
  }, [applyActionWithFeedback, snapshot.scene, snapshot.semanticResult, snapshot.source]);

  useEffect(() => {
    removeEmptiedText();
  }, [removeEmptiedText, textEditingSession]);

  const commitPathToolSegment = useCallback((segment: PathToolGestureSegment) => {
    setPathDraft((previousDraft) => {
      if (!previousDraft) {
        return previousDraft;
      }
      return appendPathToolSegmentFromGesture(previousDraft, segment);
    });
    setPathSegmentDraft(null);
    setToolCursorWorld(segment.endWorld);
  }, []);

  const undoTransientCanvasStep = useCallback(() => {
    const construction = canvasSession.getSnapshot().context.construction;
    if (construction?.kind === "taps") {
      const points = construction.draft.points.slice(0, -1);
      setTapDraft(points.length > 0 ? { ...construction.draft, points } : null);
      setSnapLines([]);
      return true;
    }
    if (construction?.kind === "arc") {
      const { center, start, sweep } = construction.draft;
      setArcDraft(sweep !== undefined ? { center, start } : start !== undefined ? { center } : null);
      setSnapLines([]);
      return true;
    }
    const draft = pathDraftRef.current;
    if (draft) {
      const nextDraft = draft.segments.length > 0 ? undoLastPathToolSegment(draft) : null;
      pathDraftRef.current = nextDraft;
      setPathDraft(nextDraft);
      setPathSegmentDraft(null);
      setToolCursorWorld(nextDraft ? pathToolCurrentPoint(nextDraft) : null);
      setNodeAnchorOverlay(null);
      setSnapLines([]);
      if (dragRef.current?.kind === "tool-path-segment") {
        setDragState(null);
      }
      return true;
    }

    const activeDrag = dragRef.current;
    const hasBezierDraft =
      pendingBezier != null ||
      bezierBendDraft != null ||
      toolDraft?.toolMode === "addBezier" ||
      activeDrag?.kind === "tool-bezier-bend" ||
      (activeDrag?.kind === "tool-create" && activeDrag.toolMode === "addBezier");
    if (hasBezierDraft) {
      setPendingBezier(null);
      setBezierBendDraft(null);
      setToolDraft(null);
      setToolCursorWorld(null);
      setNodeAnchorOverlay(null);
      setSnapLines([]);
      if (
        activeDrag?.kind === "tool-bezier-bend" ||
        (activeDrag?.kind === "tool-create" && activeDrag.toolMode === "addBezier")
      ) {
        setDragState(null);
      }
      return true;
    }

    if (pendingNodePositionTargetPick) {
      clearPendingNodePositionTargetPick();
      setToolCursorWorld(null);
      setSnapLines([]);
      return true;
    }

    return false;
  }, [
    bezierBendDraft,
    clearPendingNodePositionTargetPick,
    pendingBezier,
    pendingNodePositionTargetPick,
    setDragState,
    toolDraft
  ]);

  const pointMoveHoldMs = useSettingsStore((state) => state.settings.canvas.pointMoveHoldMs);
  const pointTargetAt = useCallback((world: WorldPoint) => resolvePointTarget({ world, scale: canvasTransform.scale,
    handles: snapshot.editHandles, draggableHandleIds: dragCapability.draggableHandleIds, lockedSourceIds: lockedElementIds }),
  [canvasTransform.scale, dragCapability.draggableHandleIds, lockedElementIds, snapshot.editHandles]);
  const heldFingersRef = useRef(new Set<number>());
  useEffect(() => {
    const press = (event: PointerEvent) => { if (isFingerContact(event)) heldFingersRef.current.add(event.pointerId); };
    const release = (event: PointerEvent) => { heldFingersRef.current.delete(event.pointerId); };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", release, true);
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
    };
  }, []);
  const fingerHeld = useCallback(() => heldFingersRef.current.size > 0, []);
  const [pointHold, setPointHold] = useState<{ pointerId: number; world: WorldPoint; target: WorldPoint | null } | null>(null);

  const appendFreehandSamplePoint = useCallback((point: WorldPoint, sensor?: FreehandPointerSample): WorldPoint[] | null => {
    const current = freehandDraftRef.current;
    if (!current) return null;
    const next = appendFreehandToolPoint(current, point, sensor);
    freehandDraftRef.current = next;
    setFreehandDraft(next);
    return next.points;
  }, [setFreehandDraft]);

  const finalizeFreehandDraft = useCallback((overridePoints?: WorldPoint[]) => {
    const baseDraft = freehandDraftRef.current;
    const unattached =
      baseDraft && overridePoints
        ? {
            ...baseDraft,
            points: overridePoints.map((point) => ({ ...point }))
          }
        : baseDraft;
    const endTargets: { end: "start" | "end"; handle: EditHandle }[] = [];
    const draft = unattached?.samples && unattached.samples.length >= 2 ? (() => {
      const samples = [...unattached.samples], points = [...unattached.points];
      for (const [end, sampleIndex, pointIndex] of [["start", 0, 0], ["end", samples.length - 1, points.length - 1]] as const) {
        const target = pointTargetAt(makeWorldPoint(pt(samples[sampleIndex].x), pt(samples[sampleIndex].y)));
        if (!target) continue;
        samples[sampleIndex] = { ...samples[sampleIndex], x: target.handle.world.x, y: target.handle.world.y };
        points[pointIndex] = target.handle.world;
        endTargets.push({ end, handle: target.handle });
      }
      return { ...unattached, samples, points };
    })() : unattached;
    setNodeAnchorOverlay(null);
    setSnapLines([]);
    if (dragRef.current?.kind === "tool-freehand") {
      setDragState(null);
    }

    if (!draft?.samples || draft.samples.length < 2) {
      setFreehandDraft(null);
      setToolCursorWorld(null);
      return;
    }

    const current = useEditorStore.getState();
    const keptInsertion = strokeInsertionRef.current;
    const kept = keptInsertion !== null && endTargets.length === 0 && keptInsertion.documentId === current.activeDocumentId &&
      keptInsertion.activeFigureId === current.activeFigureId && keptInsertion.source === current.source ? keptInsertion : null;
    strokeInsertionRef.current = null;
    const parsed = kept ? null : parseTikzForEdit(current.source, editParseOptions);
    const figure = parsed ? parsed.figures.find((item) => item.id === parsed.activeFigureId) : null;
    if (parsed && ((!figure && current.source.trim().length > 0) || (parsed.figures.length > 1 && !current.activeFigureId))) {
      setWarning("Select a TikZ picture before drawing a freehand stroke.");
      setFreehandDraft(null); setToolCursorWorld(null); return;
    }
    const inverse = kept ? kept.inverse : inverseMatrix(resolveFigureCoordinateFrame(current.source, editParseOptions));
    if (!inverse) {
      setWarning("This picture has a singular coordinate frame.");
      setFreehandDraft(null); setToolCursorWorld(null); return;
    }
    const inFigure = kept !== null || figure != null;
    let namedSource = current.source;
    let namedFrom = Number.POSITIVE_INFINITY;
    const ends: { start?: string; end?: string } = {};
    for (const target of [...endTargets].sort((a, b) => b.handle.sourceRef.sourceSpan.from - a.handle.sourceRef.sourceSpan.from)) {
      const named = ensurePointHasName(namedSource, target.handle, editParseOptions);
      if (!named) continue;
      namedSource = named.source;
      ends[target.end] = named.reference;
      if (named.insertedAt !== null) namedFrom = Math.min(namedFrom, named.insertedAt);
    }
    const { toolbar, canvas } = useSettingsStore.getState().settings;
    const { penWidth, penStyle, penOpacity, penSmoothing, keepOriginalStroke } = toolbar;
    const simplification = canvas.freehandSimplificationUnits;
    const original = originalStrokeSchema.parse({ key: crypto.randomUUID(), color: creationStrokeColor, samples: draft.samples,
      ...(penOpacity === 1 ? {} : { opacity: penOpacity }),
      ...(penWidth === DEFAULT_PEN_WIDTH_PT ? {} : { lineWidth: penWidth }),
      ...(penStyle === "solid" ? {} : { lineStyle: penStyle }),
      ...(penSmoothing === 0 ? {} : { smoothing: penSmoothing }),
      ...(ends.start !== undefined || ends.end !== undefined ? { ends } : {}) });
    const sourceSamples = original.samples.map((sample) => {
      const point = applyMatrix(inverse, makeWorldPoint(pt(sample.x), pt(sample.y)));
      return { ...sample, x: point.x, y: point.y };
    });
    const drawnSamples = simplification === 0 ? sourceSamples : simplifyFreehandPoints(sourceSamples, simplification * PT_PER_CM);
    const rawSource = originalDrawingSource({ ...original, samples: drawnSamples });
    const recordStart = (text: string, end: number) => {
      const lineStart = text.lastIndexOf("\n", end - 1) + 1;
      return /^[ \t]*$/.test(text.slice(lineStart, end)) ? lineStart : end;
    };
    const insertionOffsetBefore = kept ? kept.insertionOffset : figure ? recordStart(current.source, figure.endSpan.from) : current.source.length;
    const namedFigure = kept || !parsed || namedSource === current.source ? figure
      : parseTikzForEdit(namedSource, editParseOptions).figures.find((item) => item.id === parsed.activeFigureId);
    const insertionOffset = kept ? kept.insertionOffset : namedFigure ? recordStart(namedSource, namedFigure.endSpan.from) : namedSource.length;
    const lineBreak = insertionOffset > 0 && namedSource[insertionOffset - 1] !== "\n" ? "\n" : "";
    const header = lineBreak + (inFigure ? "" : "\\begin{tikzpicture}\n");
    const keptDrawing = keepOriginalStroke ? strokeEnvelope(original, rawSource) : `\\begin{scope}\n${rawSource}\n\\end{scope}\n`;
    const insertion = header + keptDrawing + (inFigure ? "" : "\\end{tikzpicture}");
    const after = namedSource.slice(0, insertionOffset) + insertion + namedSource.slice(insertionOffset);
    const firstPoint = draft.points[0], lastPoint = draft.points[draft.points.length - 1];
    queueSelectionForAddedElement(makeWorldPoint(pt((firstPoint.x + lastPoint.x) / 2), pt((firstPoint.y + lastPoint.y) / 2)));
    const replaceFrom = Math.min(namedFrom, insertionOffsetBefore);
    dispatch({ type: "REPLACE_FREEHAND_RESULT", from: replaceFrom, before: current.source.slice(replaceFrom, insertionOffsetBefore),
      after: namedSource.slice(replaceFrom, insertionOffset) + insertion,
      expectedSourceRevision: current.sourceRevision, historyLabel: "Draw freehand stroke" });
    const rawState = useEditorStore.getState();
    if (rawState.source !== after) {
      pendingAddedSelectionRef.current = null;
      setWarning("The document changed before the stroke could be inserted.");
    } else {
      setSettlingInk((marks) => [...marks, draft]);
    }
    if (rawState.source === after && (kept || namedFigure)) {
      const figureEnd = (kept ? kept.figureEnd : namedFigure!.endSpan.from) + insertion.length;
      strokeInsertionRef.current = { source: after, documentId: rawState.activeDocumentId, activeFigureId: rawState.activeFigureId,
        insertionOffset: recordStart(after, figureEnd), figureEnd, inverse };
    }

    setFreehandDraft(null);
    setToolCursorWorld(null);
  }, [creationStrokeColor, dispatch, editParseOptions, pointTargetAt, queueSelectionForAddedElement, setDragState, setFreehandDraft]);

  const dismissFreehandOffer = useCallback(() => { canvasSession.send({ type: "refinement.close" }); }, []);

  const showFreehandPreview = useCallback((offer: FreehandResultOffer, interpretation: FreehandInterpretation, toleranceUnits: number, smoothing: number) => {
    const nextSource = offer.baseSource.slice(0, offer.from) + interpretation.source + offer.baseSource.slice(offer.from + offer.baselineDrawing.length);
    dispatch({ type: "SET_SOURCE_TRANSIENT", source: nextSource });
    setFreehandResultOffer({ ...offer, interpretation, toleranceUnits, smoothing, sourceRevision: useEditorStore.getState().sourceRevision });
  }, [dispatch]);
  const updateFreehandPreview = useCallback((toleranceUnits: number, smoothing: number) => {
    const offer = freehandResultOffer;
    if (!offer || !offerIsCurrent(offer)) return;
    const interpretation = refitRefinement(offer, toleranceUnits, smoothing);
    if (interpretation) showFreehandPreview(offer, interpretation, toleranceUnits, smoothing);
  }, [freehandResultOffer, showFreehandPreview]);
  const simplerRefinement = useMemo(() => freehandResultOffer
    ? simplerRefit(freehandResultOffer, freehandResultOffer.toleranceUnits * 2, fittedSegments(freehandResultOffer.interpretation.source))
    : null, [freehandResultOffer]);
  const simplifyRefinementAgain = useCallback(() => {
    const offer = freehandResultOffer;
    if (!offer || !offerIsCurrent(offer) || !simplerRefinement) return;
    showFreehandPreview(offer, simplerRefinement.interpretation, simplerRefinement.toleranceUnits, offer.smoothing);
  }, [freehandResultOffer, simplerRefinement, showFreehandPreview]);

  const applyFreehandSuggestion = useCallback(() => {
    const offer = freehandResultOffer;
    if (!offer || !offerIsCurrent(offer)) return;
    const { from, baselineDrawing: before, interpretation: { source: after } } = offer;
    dispatch({ type: "SET_SOURCE_TRANSIENT", source: offer.baseSource });
    dispatch({ type: "REPLACE_FREEHAND_RESULT", from, before, after,
      expectedSourceRevision: useEditorStore.getState().sourceRevision });
    const expected = offer.baseSource.slice(0, from) + after + offer.baseSource.slice(from + before.length);
    if (useEditorStore.getState().source !== expected) setWarning("The refit could not be applied.");
    setFreehandResultOffer(null);
  }, [dispatch, freehandResultOffer]);

  useEffect(() => {
    if (!freehandResultOffer) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" && !matchesCommand(APP_MENU_COMMAND_IDS.UNDO, event, useSettingsStore.getState().settings.keybindings)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const undoCommitted = event.key !== "Escape" && useEditorStore.getState().source === freehandResultOffer.baseSource;
      dismissFreehandOffer();
      if (undoCommitted) requestUndo();
    };
    window.addEventListener("keydown", onKey, true);
    return () => { window.removeEventListener("keydown", onKey, true); };
  }, [dismissFreehandOffer, dispatch, freehandResultOffer]);

  const simplifySelectedPath = useCallback(() => {
    if (!simplifiableCurve) return;
    const inverse = inverseMatrix(resolveFigureCoordinateFrame(source, editParseOptions));
    if (!inverse) { setWarning("This picture has a singular coordinate frame."); return; }
    const { original, from } = simplifiableCurve;
    const prefix = /^\s*\\draw(?:\[[^\]]*\])?/.exec(original)?.[0];
    if (!prefix) { setWarning("Simplify could not read this curve's draw command."); return; }
    const ink = selectedOriginal?.stroke ?? null;
    const rawWorldPoints = ink ? ink.samples.map((sample) => makeWorldPoint(pt(sample.x), pt(sample.y))) : simplifiableCurve.drawn;
    const current = useEditorStore.getState();
    const points = rawWorldPoints.map((point) => applyMatrix(inverse, point));
    const minAnchorSpacingWorld = refitAnchorSpacing(canvasTransform.scale);
    const offer: FreehandResultOffer = {
      draft: { points, minSampleDistanceWorld: 0 },
      interpretation: { source: original, rawSource: original, kind: "curve" },
      curve: { prefix, autoSmooth: autoSmoothNodes, ends: authoredCurveEnds(original),
        runs: ink ? strokeRuns(points, minAnchorSpacingWorld) : simplifiableCurve.runs },
      rawSource: original, originalStroke: ink, baselineDrawing: original, rawWorldPoints,
      strokeId: simplifiableCurve.path.sourceRef.sourceId, documentId: current.activeDocumentId, baseSource: current.source,
      smoothing: 0, from, toleranceUnits: simplificationUnits, zoom: canvasTransform.scale, strokeColor: creationStrokeColor,
      sourceRevision: current.sourceRevision
    };
    // A stroke still drawn through its samples gets its first refit; a curve gets a simpler one on each use.
    const simpler = ink && !/\.\.\s+controls\b/u.test(original)
      ? firstRefit(offer, simplifiableCurve.segments)
      : simplerRefit(offer, simplificationUnits, simplifiableCurve.segments);
    if (!simpler) { setWarning("This curve is already as simple as Simplify can make it."); return; }
    setWarning(null);
    showFreehandPreview(offer, simpler.interpretation, simpler.toleranceUnits, 0);
  }, [autoSmoothNodes, canvasTransform.scale, creationStrokeColor, editParseOptions, selectedOriginal, simplificationUnits, simplifiableCurve, showFreehandPreview, source]);

  const pendingOriginalSelectionRef = useRef<string | null>(null);
  useEffect(() => {
    const key = pendingOriginalSelectionRef.current;
    if (key === null || snapshot.source !== source) return;
    pendingOriginalSelectionRef.current = null;
    const entry = originalStrokes(source).find((candidate) => candidate.stroke.key === key);
    if (!entry) return;
    const first = (items: readonly Statement[]): Statement | null => {
      for (const statement of items) {
        if (statement.span.from >= entry.drawingFrom && statement.span.to <= entry.drawingTo) return statement;
        if (statement.kind === "Scope") { const inner = first(statement.body); if (inner) return inner; }
      }
      return null;
    };
    const statement = first(snapshot.parseResult?.figure.body ?? []);
    if (statement) dispatch({ type: "SELECT", id: statement.id, additive: false });
  }, [dispatch, snapshot.parseResult, snapshot.source, source]);

  const restoreOriginalStroke = (key: string) => {
    const current = useEditorStore.getState();
    const entry = originalStrokes(current.source).find((candidate) => candidate.stroke.key === key);
    if (!entry) return;
    const inverse = inverseMatrix(resolveFigureCoordinateFrame(current.source, editParseOptions));
    if (!inverse) { setWarning("This picture has a singular coordinate frame."); return; }
    const next = originalInkDrawing(entry.stroke, inverse);
    pendingOriginalSelectionRef.current = entry.stroke.key;
    dispatch({ type: "REPLACE_FREEHAND_RESULT", from: entry.drawingFrom,
      before: current.source.slice(entry.drawingFrom, entry.drawingTo), after: next,
      expectedSourceRevision: current.sourceRevision });
  };

  const finalizePathDraft = useCallback(
    (closed: boolean) => {
      const draft = pathDraftRef.current;
      setPathSegmentDraft(null);
      setNodeAnchorOverlay(null);
      setSnapLines([]);
      if (dragRef.current?.kind === "tool-path-segment") {
        setDragState(null);
      }

      if (!draft || !pathToolHasDrawableSegments(draft)) {
        setPathDraft(null);
        setToolCursorWorld(null);
        return;
      }

      if (draft.appendTarget) {
        const segSource = generateAppendSegmentSource(draft);
        if (!segSource) {
          setPathDraft(null);
          setToolCursorWorld(null);
          return;
        }
        const ok = applyActionWithFeedback({
          kind: "appendToPath",
          elementId: draft.appendTarget.elementId,
          end: draft.appendTarget.end,
          segmentSource: segSource
        });
        if (!ok.sourceChanged) {
          pendingAddedSelectionRef.current = null;
        }
      } else {
        const snippet = generatePathToolSource(draft, { closed, strokeColor: creationStrokeColor });
        if (!snippet) {
          setPathDraft(null);
          setToolCursorWorld(null);
          return;
        }
        const ok = applyActionWithFeedback({
          kind: "pasteStatements",
          snippets: [snippet],
          delta: makeWorldPoint(pt(0), pt(0))
        });
        if (!ok.sourceChanged) {
          pendingAddedSelectionRef.current = null;
        }
      }

      setPathDraft(null);
      setToolCursorWorld(null);
    },
    [applyActionWithFeedback, creationStrokeColor, setDragState]
  );

  const constructionInProgress = construction !== null || pathDraft !== null || pendingBezier != null;
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("tikz-embed-construction", { detail: { active: constructionInProgress } }));
  }, [constructionInProgress]);
  useEffect(() => {
    const undo = () => { undoTransientCanvasStep(); };
    window.addEventListener("tikz-embed-undo-construction", undo);
    return () => { window.removeEventListener("tikz-embed-undo-construction", undo); };
  }, [undoTransientCanvasStep]);

  useEffect(() => {
    const cancelled = canvasSession.on("construction.cancelled", () => {
      setPathSegmentDraft(null);
      setBezierBendDraft(null);
      setToolDraft(null);
      setNodeAnchorOverlay(null);
      setToolCursorWorld(null);
      setSnapLines([]);
      if (dragRef.current?.kind.startsWith("tool-")) setDragState(null);
    });
    const finished = canvasSession.on("construction.finished", () => { finalizePathDraft(false); });
    return () => {
      cancelled.unsubscribe();
      finished.unsubscribe();
    };
  }, [finalizePathDraft, setDragState]);

  

  const resolveEditableTextTarget = useCallback(
    (targetId: string, region: HitRegion | undefined): EditableTextTarget | null => {
      if (region?.shape !== "rect" || region.interactionMode === "move") {
        return null;
      }
      const sceneText = sceneTextByRegionKey.get(region.sceneTextKey ?? region.key);
      if (!sceneText) {
        return null;
      }
      let sourceSpan = sceneText.matrixCell?.textSpan ?? sceneText.textSourceSpan ?? sceneText.sourceRef.sourceSpan;
      let isForeachTemplateEdit = false;
      const foreachOrigin = sceneText.origin;
      if (
        snapshot.parseResult &&
        foreachOrigin &&
        foreachOrigin.foreachStack.length > 0 &&
        foreachOrigin.foreachTemplateLocalTargetId &&
        sceneText.sourceRef.sourceId.startsWith("foreach:")
      ) {
        const nestedLoopLocalIds = foreachOrigin.foreachStack.slice(1).map((frame) => frame.loopId);
        const templateTargetId = makeForeachTemplateTargetId(
          sceneText.sourceRef.sourceId,
          foreachOrigin.foreachTemplateLocalTargetId,
          nestedLoopLocalIds
        );
        const resolvedTemplate = resolvePropertyTargetFromParseResult(source, snapshot.parseResult, templateTargetId);
        if (
          resolvedTemplate.kind === "found" &&
          resolvedTemplate.target.textSpan &&
          resolvedTemplate.target.textSpan.to > resolvedTemplate.target.textSpan.from
        ) {
          sourceSpan = resolvedTemplate.target.textSpan;
          isForeachTemplateEdit = true;
        }
      }
      if (sourceSpan.to <= sourceSpan.from) {
        return null;
      }
      const sourceSlice = source.slice(sourceSpan.from, sourceSpan.to);
      if (sourceSlice.length === 0) {
        return null;
      }
      const textBlockWidth = sceneText.textBlockWidth ?? region.width;
      if (!(Number.isFinite(textBlockWidth) && textBlockWidth > 0)) {
        return null;
      }
      const popupAnchorWidth =
        sceneText.nodeVisualWidth != null && Number.isFinite(sceneText.nodeVisualWidth) && sceneText.nodeVisualWidth > 0
          ? sceneText.nodeVisualWidth
          : (region.contentWidth ?? region.width);
      const popupAnchorHeight =
        sceneText.nodeVisualHeight != null && Number.isFinite(sceneText.nodeVisualHeight) && sceneText.nodeVisualHeight > 0
          ? sceneText.nodeVisualHeight
          : (region.contentHeight ?? region.height);
      const preferredBounds =
        snapshot.scene && svgResult
          ? preferredNodeBoundsForSource(
              snapshot.scene.elements,
              targetId,
              svgResult.viewBox,
              sourceBoundsSvg.get(targetId) ?? null
            )
          : sourceBoundsSvg.get(targetId) ?? null;
      return {
        sourceId: targetId,
        sceneTextId: sceneText.id,
        sourceSpan,
        text: sourceSlice,
        renderSourceText:
          sceneText.textRenderInfo?.mode === "mathjax"
            ? sceneText.textRenderInfo.renderSourceText
            : sourceSlice,
        usesMathJax: sceneText.textRenderInfo?.mode === "mathjax",
        paragraphId:
          sceneText.textRenderInfo?.mode === "mathjax"
            ? sceneText.textRenderInfo.paragraphId
            : null,
        layoutKind:
          sceneText.textRenderInfo?.mode === "mathjax"
            ? sceneText.textRenderInfo.layoutKind
            : resolveFallbackTextLayoutKind(sourceSlice, sceneText.textHasFixedWidth, !!sceneText.matrixCell),
        style: sceneText.style,
        totalWidth: textBlockWidth,
        region,
        isForeachTemplateEdit,
        popupAnchorBox: preferredBounds
          ? svgBounds(pt(preferredBounds.minX), pt(preferredBounds.minY), pt(preferredBounds.maxX), pt(preferredBounds.maxY))
          : svgBounds(
              pt(region.cx - popupAnchorWidth / 2),
              pt(region.cy - popupAnchorHeight / 2),
              pt(region.cx + popupAnchorWidth / 2),
              pt(region.cy + popupAnchorHeight / 2)
            )
      };
    },
    [sceneTextByRegionKey, snapshot.parseResult, snapshot.scene, source, sourceBoundsSvg, svgResult]
  );

  const editableTextRegionKeys = useMemo(() => {
    const keys = new Set<string>();
    if (!isSelectingTool(toolMode)) {
      return keys;
    }
    for (const region of hitRegions) {
      if (region.shape === "rect" && region.interactionMode === "move") {
        continue;
      }
      if (resolveEditableTextTarget(region.targetId, region)) {
        keys.add(region.key);
      }
    }
    return keys;
  }, [hitRegions, resolveEditableTextTarget, toolMode]);

  const resolveEditableTextTargetById = useCallback(
    (targetId: string, preferredSceneTextId?: string | null): EditableTextTarget | null => {
      const candidates: EditableTextTarget[] = [];
      for (const region of rectHitRegionsForTargetId(hitRegions, targetId)) {
        const target = resolveEditableTextTarget(targetId, region);
        if (target) {
          candidates.push(target);
        }
      }
      if (candidates.length === 0) {
        return null;
      }
      if (preferredSceneTextId) {
        const preferred = candidates.find((candidate) => candidate.sceneTextId === preferredSceneTextId);
        if (preferred) {
          return preferred;
        }
      }
      return candidates[0] ?? null;
    },
    [hitRegions, resolveEditableTextTarget]
  );

  const resolveRenderedMathTextElement = useCallback((target: EditableTextTarget): SVGSVGElement | null => {
    const host = svgLayerHostRef.current;
    if (!host) {
      return null;
    }
    const candidates = Array.from(host.querySelectorAll<SVGSVGElement>('svg[data-text-renderer="mathjax"]'));
    for (const candidate of candidates) {
      if (candidate.getAttribute("data-scene-text-id") === target.sceneTextId) {
        return candidate;
      }
    }
    for (const candidate of candidates) {
      if (candidate.getAttribute("data-paragraph-id") === target.paragraphId) {
        return candidate;
      }
    }
    for (const candidate of candidates) {
      if (candidate.getAttribute("data-source-id") === target.sourceId) {
        return candidate;
      }
    }
    return null;
  }, []);

  const resolveTextOffsetFromClient = useCallback(
    async (target: EditableTextTarget, clientPoint: ClientPoint): Promise<number | null> => {
      if (target.isForeachTemplateEdit) {
        return null;
      }
      const outputJax = getActiveMathJaxOutputJax();
      const containerElement = resolveRenderedMathTextElement(target);
      const requiresParagraphGeometry = target.usesMathJax && target.layoutKind !== "single-line";
      if (!target.paragraphId || !outputJax || !containerElement) {
        if (requiresParagraphGeometry) {
          console.error("[canvas-text-edit] Missing paragraph geometry for multiline MathJax hit-testing.", {
            sourceId: target.sourceId,
            paragraphId: target.paragraphId,
            layoutKind: target.layoutKind
          });
          return null;
        }
        return estimateTextOffsetFromClient(
          target,
          clientPoint,
          interactionSvgRef.current,
          viewportRef,
          svgResult,
          canvasTransform
        );
      }
      const result = await getKnuthPlassCaretFromPoint(outputJax, {
        paragraphId: target.paragraphId,
        sourceText: target.renderSourceText,
        containerElement,
        clientPoint
      });
      if (!result.ok || result.offset == null) {
        return null;
      }
      const offsetMap = createSourceRenderOffsetMap(target.text, target.renderSourceText);
      return clamp(offsetMap.renderToSource(result.offset), 0, target.text.length);
    },
    [
      canvasTransform,
      resolveRenderedMathTextElement,
      svgResult,
      viewportRef
    ]
  );

  const resolveTextLineRangeFromClient = useCallback(
    async (target: EditableTextTarget, clientPoint: ClientPoint): Promise<TextLineRange | null> => {
      if (target.isForeachTemplateEdit) {
        return null;
      }
      const outputJax = getActiveMathJaxOutputJax();
      const containerElement = resolveRenderedMathTextElement(target);
      const requiresParagraphGeometry = target.usesMathJax && target.layoutKind !== "single-line";
      if (target.paragraphId && outputJax && containerElement) {
        const result = await getKnuthPlassLineRangeFromPoint(outputJax, {
          paragraphId: target.paragraphId,
          sourceText: target.renderSourceText,
          containerElement,
          clientPoint
        });
        if (result.ok && result.lineStartOffset != null && result.lineEndOffset != null) {
          const offsetMap = createSourceRenderOffsetMap(target.text, target.renderSourceText);
          const start = clamp(offsetMap.renderToSource(result.lineStartOffset), 0, target.text.length);
          const end = clamp(offsetMap.renderToSource(result.lineEndOffset), 0, target.text.length);
          return {
            start: Math.min(start, end),
            end: Math.max(start, end)
          };
        }
      }
      if (requiresParagraphGeometry) {
        console.error("[canvas-text-edit] Missing paragraph geometry for multiline MathJax line-range resolution.", {
          sourceId: target.sourceId,
          paragraphId: target.paragraphId,
          layoutKind: target.layoutKind
        });
        return null;
      }
      return estimateTextLineRangeFromClient(
        target,
        clientPoint,
        interactionSvgRef.current,
        viewportRef,
        svgResult,
        canvasTransform
      );
    },
    [
      canvasTransform,
      interactionSvgRef,
      resolveRenderedMathTextElement,
      svgResult,
      viewportRef
    ]
  );

  const startTextEditingSession = useCallback(
    (
      target: EditableTextTarget,
      selectionStart: number,
      selectionEnd: number,
      historyMergeKey?: string
    ) => {
      dispatchCanvasTextEditAction({
        type: "start_session",
        target,
        source,
        selectionStart,
        selectionEnd,
        historyMergeKey: historyMergeKey ?? makeMergeKey("canvas-text-edit", target.sourceId, Date.now())
      });
    },
    [dispatchCanvasTextEditAction, source]
  );

  const beginCanvasTextInteraction = useCallback(
    (event: ReactPointerEvent<SVGElement>, target: EditableTextTarget) => {
      if (event.shiftKey || event.ctrlKey || event.metaKey || event.button !== 0) {
        return;
      }
      suppressNextBackgroundClickRef.current = true;
      if (target.isForeachTemplateEdit) {
        event.preventDefault();
        startTextEditingSession(
          target,
          0,
          target.text.length,
          textEditingSession?.sourceId === target.sourceId ? textEditingSession.historyMergeKey : undefined
        );
        return;
      }
      const requestRevision = canvasTextEditState.asyncRequestRevision + 1;
      const baseInputRevision = canvasTextEditState.inputRevision;
      const existingHistoryMergeKey =
        textEditingSession?.sourceId === target.sourceId ? textEditingSession.historyMergeKey : undefined;
      const clickCount = event.detail >= 2 ? event.detail : 1;
      const mode = resolveTextSelectionModeFromClickCount(clickCount);
      const clientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
      const requiresParagraphGeometry = target.usesMathJax && target.layoutKind !== "single-line";
      const provisionalOffset = requiresParagraphGeometry
        ? 0
        : estimateTextOffsetFromClient(
            target,
            clientPoint,
            interactionSvgRef.current,
            viewportRef,
            svgResult,
            canvasTransform
          );
      const provisionalLineRange = mode === "line"
        ? resolveLogicalLineRangeForOffset(target.text, provisionalOffset)
        : null;
      const provisionalSelection = resolveTextSelectionRangeForMode(
        target.text,
        mode,
        provisionalOffset,
        provisionalLineRange
      );
      dispatchCanvasTextEditAction({
        type: "pointer_down_provisional",
        target,
        source,
        pointerId: event.pointerId,
        selectionStart: provisionalSelection.start,
        selectionEnd: provisionalSelection.end,
        anchorOffset: provisionalOffset,
        mode,
        anchorLineRange: provisionalLineRange,
        historyMergeKey: existingHistoryMergeKey ?? makeMergeKey("canvas-text-edit", target.sourceId, Date.now())
      });
      textSelectionDragRef.current = {
        pointerId: event.pointerId,
        sourceId: target.sourceId,
        sceneTextId: target.sceneTextId,
        anchorOffset: provisionalOffset,
        mode,
        anchorLineRange: provisionalLineRange
      };
      const pointerId = event.pointerId;
      const pointerCaptureTarget = event.currentTarget;
      const offsetPromise = resolveTextOffsetFromClient(target, clientPoint);
      const lineRangePromise = mode === "line"
        ? resolveTextLineRangeFromClient(target, clientPoint)
        : Promise.resolve<TextLineRange | null>(null);
      void Promise.all([offsetPromise, lineRangePromise]).then(([offset, lineRange]) => {
        const resolvedOffset = offset == null ? provisionalOffset : clamp(offset, 0, target.text.length);
        const resolvedLineRange = mode === "line"
          ? (
              lineRange
                ? {
                    start: clamp(lineRange.start, 0, target.text.length),
                    end: clamp(lineRange.end, 0, target.text.length)
                  }
                : provisionalLineRange
            )
          : null;
        const selection = resolveTextSelectionRangeForMode(
          target.text,
          mode,
          resolvedOffset,
          resolvedLineRange
        );
        dispatchCanvasTextEditAction({
          type: "pointer_resolved",
          requestRevision,
          baseInputRevision,
          sourceId: target.sourceId,
          sceneTextId: target.sceneTextId,
          pointerId,
          selectionStart: selection.start,
          selectionEnd: selection.end,
          anchorOffset: resolvedOffset,
          anchorLineRange: resolvedLineRange
        });
        if (textSelectionDragRef.current?.pointerId === pointerId) {
          textSelectionDragRef.current = {
            pointerId,
            sourceId: target.sourceId,
            sceneTextId: target.sceneTextId,
            anchorOffset: resolvedOffset,
            mode,
            anchorLineRange: resolvedLineRange
          };
        }
        try {
          pointerCaptureTarget.setPointerCapture(pointerId);
        } catch {
        }
      });
    },
    [
      canvasTransform,
      canvasTextEditState.asyncRequestRevision,
      canvasTextEditState.inputRevision,
      dispatchCanvasTextEditAction,
      interactionSvgRef,
      resolveTextLineRangeFromClient,
      resolveTextOffsetFromClient,
      source,
      startTextEditingSession,
      svgResult,
      textEditingSession,
      viewportRef
    ]
  );

  const dispatchTextEditBeforeInputIntent = useCallback(
    (nativeEvent: InputEvent, textarea: HTMLTextAreaElement) => {
      if (typeof nativeEvent.inputType !== "string") {
        return;
      }
      const inputType = nativeEvent.inputType;
      const isSupported = isCanvasTextInputIntentType(inputType);
      if (isSupported) {
        nativeEvent.preventDefault();
      }
      nativeEvent.stopPropagation();
      let data = nativeEvent.data;
      if (inputType === "insertFromDrop" && data == null) {
        data = nativeEvent.dataTransfer?.getData("text/plain") ?? null;
      }
      if (inputType === "insertText" && data == null) {
        data = pendingTextEditInsertTextRef.current;
      }
      if (inputType === "insertFromPaste" && data == null) {
        data = pendingTextEditPasteRef.current;
      }
      if (inputType === "insertFromPaste") {
        pendingTextEditPasteRef.current = null;
      }
      pendingTextEditInsertTextRef.current = null;
      dispatchCanvasTextEditAction({
        type: "textarea_input_intent",
        inputType,
        data,
        selectionStart: textarea.selectionStart ?? 0,
        selectionEnd: textarea.selectionEnd ?? 0
      });
    },
    [dispatchCanvasTextEditAction]
  );

  const handleTextEditTextareaSelect = useCallback((event: ReactSyntheticEvent<HTMLTextAreaElement>) => {
    const textarea = event.currentTarget;
    dispatchCanvasTextEditAction({
      type: "textarea_selection",
      selectionStart: textarea.selectionStart ?? 0,
      selectionEnd: textarea.selectionEnd ?? 0
    });
  }, [dispatchCanvasTextEditAction]);

  const stopTextEditTextareaClipboardPropagation = useCallback((event: ReactClipboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation();
  }, []);

  const handleTextEditTextareaPaste = useCallback((event: ReactClipboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation();
    pendingTextEditPasteRef.current = event.clipboardData.getData("text/plain");
  }, []);

  const handleTextEditTextareaDrop = useCallback((event: ReactDragEvent<HTMLTextAreaElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const textarea = event.currentTarget;
    dispatchCanvasTextEditAction({
      type: "textarea_input_intent",
      inputType: "insertFromDrop",
      data: event.dataTransfer.getData("text/plain"),
      selectionStart: textarea.selectionStart ?? 0,
      selectionEnd: textarea.selectionEnd ?? 0
    });
  }, [dispatchCanvasTextEditAction]);

  const handleTextEditTextareaKeyDown = useCallback((event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      textSelectionDragRef.current = null;
      dispatchCanvasTextEditAction({ type: "session_close" });
      return;
    }

    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const lowerKey = event.key.toLowerCase();
      let historyIntent: "historyUndo" | "historyRedo" | null = null;
      if (lowerKey === "z") {
        historyIntent = event.shiftKey ? "historyRedo" : "historyUndo";
      } else if (lowerKey === "y" && !event.shiftKey) {
        historyIntent = "historyRedo";
      }
      if (historyIntent) {
        pendingTextEditInsertTextRef.current = null;
        event.preventDefault();
        event.stopPropagation();
        const textarea = event.currentTarget;
        dispatchCanvasTextEditAction({
          type: "textarea_input_intent",
          inputType: historyIntent,
          data: null,
          selectionStart: textarea.selectionStart ?? 0,
          selectionEnd: textarea.selectionEnd ?? 0
        });
        return;
      }
    }

    if (event.ctrlKey || event.metaKey || event.altKey) {
      pendingTextEditInsertTextRef.current = null;
      event.stopPropagation();
      return;
    }
    pendingTextEditInsertTextRef.current = event.key.length === 1 ? event.key : null;
  }, [dispatchCanvasTextEditAction]);

  const handleTextEditPopupPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
  }, []);

  useLayoutEffect(() => {
    const textarea = textEditTextareaRef.current;
    if (!textEditingSession || !textarea) {
      return;
    }
    const handleBeforeInput = (event: Event) => {
      const inputEvent = event as InputEvent;
      if (typeof inputEvent.inputType !== "string") {
        return;
      }
      dispatchTextEditBeforeInputIntent(inputEvent, textarea);
    };
    textarea.addEventListener("beforeinput", handleBeforeInput);
    return () => { textarea.removeEventListener("beforeinput", handleBeforeInput); };
  }, [dispatchTextEditBeforeInputIntent, textEditingSession]);

  useEffect(() => {
    const textarea = textEditTextareaRef.current;
    if (!textEditingSession || !textarea || textEditPopupHeight == null) {
      return;
    }
    if (document.activeElement !== textarea) {
      textarea.focus({ preventScroll: true });
    }
    const start = clamp(textEditingSession.selectionStart, 0, textEditingSession.text.length);
    const end = clamp(textEditingSession.selectionEnd, 0, textEditingSession.text.length);
    if (textarea.selectionStart !== start || textarea.selectionEnd !== end) {
      textarea.setSelectionRange(start, end);
    }
  }, [textEditingSession, textEditPopupHeight]);

  useEffect(() => {
    const textarea = textEditTextareaRef.current;
    if (!textEditingSession || !textarea) {
      return;
    }
    const syncSelectionFromTextarea = () => {
      dispatchCanvasTextEditAction({
        type: "textarea_selection",
        selectionStart: textarea.selectionStart ?? 0,
        selectionEnd: textarea.selectionEnd ?? 0
      });
    };
    const handleDocumentSelectionChange = () => {
      if (document.activeElement === textarea) {
        syncSelectionFromTextarea();
      }
    };
    textarea.addEventListener("select", syncSelectionFromTextarea);
    textarea.addEventListener("mouseup", syncSelectionFromTextarea);
    document.addEventListener("selectionchange", handleDocumentSelectionChange);
    return () => {
      textarea.removeEventListener("select", syncSelectionFromTextarea);
      textarea.removeEventListener("mouseup", syncSelectionFromTextarea);
      document.removeEventListener("selectionchange", handleDocumentSelectionChange);
    };
  }, [dispatchCanvasTextEditAction, textEditingSession]);

  useLayoutEffect(() => {
    const textarea = textEditTextareaRef.current;
    if (!textEditingSession || !textarea) {
      setTextEditCaretOverlay(null);
      return;
    }
    if (textEditingSession.selectionStart !== textEditingSession.selectionEnd) {
      setTextEditCaretOverlay(null);
      return;
    }
    const syncTextEditCaretOverlay = () => {
      const currentTextarea = textEditTextareaRef.current;
      if (!currentTextarea) {
        setTextEditCaretOverlay(null);
        return;
      }
      const caretOffset = clamp(
        textEditingSession.selectionStart,
        0,
        textEditingSession.text.length
      );
      const measuredRect = resolveTextareaCaretClientRect(currentTextarea, caretOffset);
      if (!measuredRect) {
        setTextEditCaretOverlay(null);
        return;
      }
      const textareaRect = currentTextarea.getBoundingClientRect();
      const rawLeft = measuredRect.left - textareaRect.left;
      const rawTop = measuredRect.top - textareaRect.top;
      const minLeft = 0;
      const maxLeft = textareaRect.width;
      const height = Math.max(1, Math.min(measuredRect.height, textareaRect.height));
      const minTop = 0;
      const maxTop = textareaRect.height - height;
      const nextOverlay = {
        left: clamp(rawLeft, minLeft, maxLeft),
        top: clamp(rawTop, minTop, maxTop),
        height
      };
      setTextEditCaretOverlay((current) => {
        if (
          current &&
          Math.abs(current.left - nextOverlay.left) <= TEXT_CARET_OVERLAY_EPSILON_PX &&
          Math.abs(current.top - nextOverlay.top) <= TEXT_CARET_OVERLAY_EPSILON_PX &&
          Math.abs(current.height - nextOverlay.height) <= TEXT_CARET_OVERLAY_EPSILON_PX
        ) {
          return current;
        }
        return nextOverlay;
      });
    };

    syncTextEditCaretOverlay();
    textarea.addEventListener("focus", syncTextEditCaretOverlay);
    textarea.addEventListener("input", syncTextEditCaretOverlay);
    textarea.addEventListener("select", syncTextEditCaretOverlay);
    textarea.addEventListener("keyup", syncTextEditCaretOverlay);
    textarea.addEventListener("mouseup", syncTextEditCaretOverlay);
    textarea.addEventListener("scroll", syncTextEditCaretOverlay, { passive: true });
    const windowRef = textarea.ownerDocument.defaultView;
    windowRef?.addEventListener("resize", syncTextEditCaretOverlay);
    return () => {
      textarea.removeEventListener("focus", syncTextEditCaretOverlay);
      textarea.removeEventListener("input", syncTextEditCaretOverlay);
      textarea.removeEventListener("select", syncTextEditCaretOverlay);
      textarea.removeEventListener("keyup", syncTextEditCaretOverlay);
      textarea.removeEventListener("mouseup", syncTextEditCaretOverlay);
      textarea.removeEventListener("scroll", syncTextEditCaretOverlay);
      windowRef?.removeEventListener("resize", syncTextEditCaretOverlay);
    };
  }, [textEditingSession, textEditPopupHeight]);

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const drag = textSelectionDragRef.current;
      if (drag?.pointerId !== event.pointerId) {
        return;
      }
      if (event.pointerType === "mouse" && event.buttons === 0) {
        textSelectionDragRef.current = null;
        return;
      }
      const target = resolveEditableTextTargetById(drag.sourceId, drag.sceneTextId);
      if (!target) {
        textSelectionDragRef.current = null;
        return;
      }
      const requestRevision = canvasTextEditStateRef.current.asyncRequestRevision;
      const baseInputRevision = canvasTextEditStateRef.current.inputRevision;
      const clientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
      const offsetPromise = resolveTextOffsetFromClient(target, clientPoint);
      const lineRangePromise = drag.mode === "line"
        ? resolveTextLineRangeFromClient(target, clientPoint)
        : Promise.resolve<TextLineRange | null>(null);
      void Promise.all([offsetPromise, lineRangePromise]).then(([offset, focusLineRange]) => {
        const resolvedOffset = offset == null ? drag.anchorOffset : clamp(offset, 0, target.text.length);
        const selection = resolveTextSelectionRangeForDrag(
          target.text,
          drag.mode,
          drag.anchorOffset,
          resolvedOffset,
          drag.anchorLineRange,
          focusLineRange
        );
        dispatchCanvasTextEditAction({
          type: "drag_resolved",
          requestRevision,
          baseInputRevision,
          sourceId: target.sourceId,
          sceneTextId: target.sceneTextId,
          selectionStart: selection.start,
          selectionEnd: selection.end
        });
      });
    };

    const handlePointerUp = (event: PointerEvent) => {
      const drag = textSelectionDragRef.current;
      if (drag?.pointerId !== event.pointerId) {
        return;
      }
      textSelectionDragRef.current = null;
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [
    dispatchCanvasTextEditAction,
    resolveEditableTextTargetById,
    resolveTextLineRangeFromClient,
    resolveTextOffsetFromClient
  ]);

  useEffect(() => {
    if (!textEditingSession) {
      return;
    }
    const handleGlobalPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      if (viewportRef.current?.contains(target)) {
        return;
      }
      textSelectionDragRef.current = null;
      dispatchCanvasTextEditAction({ type: "session_close" });
    };
    window.addEventListener("pointerdown", handleGlobalPointerDown, true);
    return () => { window.removeEventListener("pointerdown", handleGlobalPointerDown, true); };
  }, [dispatchCanvasTextEditAction, textEditingSession]);

  const handleNodePositionTargetPick = useCallback(
    (targetId: string): boolean => {
      if (!pendingNodePositionTargetPick) {
        return false;
      }
      const target = pendingNodePositionTargetAnchors.find((anchor) => anchor.nodeSourceId === targetId);
      if (!target?.nodeSourceId) {
        return true;
      }
      const status = pendingNodePositionTargetStatusBySourceId.get(target.nodeSourceId);
      if (status && !status.usable) {
        return true;
      }
      const action: EditAction = status?.action ?? {
        kind: "positionNodeRelativeTo",
        nodeId: pendingNodePositionTargetPick.nodeSourceId,
        targetNodeName: target.nodeName,
        targetNodeSourceId: target.nodeSourceId
      };
      if (status?.result.kind === "success" || status?.result.kind === "partial") {
        if (status.result.kind === "partial") {
          const skippedCount = status.result.skippedHandles.length;
          setWarning(`${status.result.reason} (${skippedCount} handle${skippedCount === 1 ? "" : "s"} skipped)`);
        }
        dispatch({
          type: "APPLY_EDIT_ACTION",
          action,
          precomputedSource: source,
          precomputedResult: status.result
        });
      } else {
        applyActionWithFeedback(action);
      }
      clearPendingNodePositionTargetPick();
      return true;
    },
    [
      applyActionWithFeedback,
      clearPendingNodePositionTargetPick,
      dispatch,
      pendingNodePositionTargetAnchors,
      pendingNodePositionTargetPick,
      pendingNodePositionTargetStatusBySourceId,
      source
    ]
  );

  const handleNodeAnchorPointerDown = useCallback(
    (event: ReactPointerEvent<SVGCircleElement>, targetId: string) => {
      if (!handleNodePositionTargetPick(targetId)) {
        return;
      }
      suppressNodeAnchorClickRef.current = true;
      window.setTimeout(() => {
        suppressNodeAnchorClickRef.current = false;
      }, 0);
      event.preventDefault();
      event.stopPropagation();
      suppressNextBackgroundClickRef.current = true;
    },
    [handleNodePositionTargetPick, suppressNextBackgroundClickRef]
  );

  const handleNodeAnchorClick = useCallback(
    (event: ReactMouseEvent<SVGCircleElement>, targetId: string) => {
      if (suppressNodeAnchorClickRef.current) {
        suppressNodeAnchorClickRef.current = false;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (!handleNodePositionTargetPick(targetId)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      suppressNextBackgroundClickRef.current = true;
    },
    [handleNodePositionTargetPick, suppressNextBackgroundClickRef]
  );

  const { onElementPointerDown, onElementDoubleClick, insertPathPointAt } = useCanvasElementInteractions({
    onOpenEquationEditor: handleOpenEditEquationCommand,
    onSelectedElementPress: handleSelectedElementPress,
    svgResult,
    toolMode,
    selectedElementIds,
    suppressNextBackgroundClickRef,
    viewportRef,
    beginCanvasTextInteraction,
    closeTextEditingSession,
    interactionSvgRef,
    dispatch,
    draggableSourceIds,
    directManipulationDisabledReasonBySourceId,
    snapshot,
    source,
    setWarning,
    onBucketFillRegion: (region: HitRegion | undefined) => {
      const resolution = resolveBucketFillEdit({
        sourceId: region?.sourceId ?? "",
        colorToken: bucketFillColor,
        source: bucketPreviewSessionRef.current?.baseSource ?? source,
        elements: snapshot.scene?.elements ?? [],
        editHandles: snapshot.editHandles,
        activeFigureId,
        figureCount: snapshot.figures.length,
        propertyWriteMode: "commit"
      });

      if (resolution.kind !== "ready") {
        if (resolution.reason !== "setProperty would not change the source.") {
          setWarning(resolution.reason ?? "This item cannot be filled.");
        }
        return;
      }

      if (resolution.result.kind === "partial") {
        const skippedCount = resolution.result.skippedHandles.length;
        setWarning(`${resolution.result.reason} (${skippedCount} handle${skippedCount === 1 ? "" : "s"} skipped)`);
      }

      const preview = bucketPreviewSessionRef.current;
      bucketPreviewSessionRef.current = null;
      if (preview) dispatch({ type: "SET_SOURCE_TRANSIENT", documentId: preview.documentId, source: preview.baseSource, changedSourceIds: [preview.sourceId] });
      dispatch({
        type: "APPLY_EDIT_ACTION",
        action: resolution.action,
        precomputedResult: resolution.result
      });
    },
    setSnapLines,
    logSnapDebug,
    snapGuideInput,
    snapSettingsPatch,
    canvasTransform,
    viewportWorldBounds,
    setDragState,
    resolveEditableTextTarget,
    scopeOverlay,
    focusedScopeId,
    applyActionWithFeedback,
    activeFigureId,
    parseOptions: editParseOptions,
    onNodePositionTargetPick: handleNodePositionTargetPick
  });

  const {
    onHandlePointerDown,
    startHandleDrag,
    onResizeHandlePointerDown,
    onRotateHandlePointerDown
  } = useCanvasHandleInteractions({
    svgResult,
    toolMode,
    viewportRef,
    dispatch,
    closeTextEditingSession,
    setNodeAnchorOverlay,
    selectedElementIds,
    dragCapability,
    directManipulationDisabledReasonBySourceId,
    snapshot,
    source,
    setWarning,
    setSnapLines,
    logSnapDebug,
    snapGuideInput,
    snapSettingsPatch,
    canvasTransform,
    viewportWorldBounds,
    resizeFramesBySource,
    setDragState,
    interactionSvgRef
  });

  const resolveWorldFromViewportClient = useCallback(
    (clientPoint: ClientPoint): WorldPoint | null => {
      if (!svgResult) {
        return null;
      }
      const viewport = viewportRef.current;
      if (!viewport) {
        return null;
      }
      return viewportToWorldPoint(
        viewportPointFromClient(clientPoint, viewport),
        canvasTransform,
        svgResult.viewBox
      );
    },
    [canvasTransform, svgResult]
  );

  const startMarqueeSelection = useCallback(
    (pointerId: number, clientPoint: ClientPoint, additiveSelection: boolean): boolean => {
      const world = resolveWorldFromViewportClient(clientPoint);
      if (!world) {
        if (!additiveSelection) {
          dispatch({ type: "CLEAR_SELECTION" });
        }
        return false;
      }

      if (
        !additiveSelection &&
        svgResult &&
        focusedScopeId != null &&
        !isSvgPointWithinScopeBounds(focusedScopeId, worldToSvgPoint(world, svgResult.viewBox), scopeOverlay)
      ) {
        dispatch({ type: "SET_FOCUSED_SCOPE", scopeId: null });
      }

      dispatch({ type: "SET_HOVERED_ELEMENT", id: null });
      const nextMarquee: Extract<DragState, { kind: "marquee" }> = {
        kind: "marquee",
        pointerId,
        startWorld: world,
        currentWorld: world,
        additive: additiveSelection,
        baseSelectedIds: additiveSelection ? [...selectedElementIds] : [],
        shape: toolMode === "lasso" || platform.id === "zettlr-embed" ? useSettingsStore.getState().settings.toolbar.lassoShape : "rectangle",
        points: [world]
      };
      setDragState(nextMarquee);
      setMarqueeDraft(nextMarquee);
      setSnapLines([]);
      logSnapDebug({
        phase: "marquee-start",
        snapshotMatchesSource: snapshot.source === source,
        dragKind: "marquee",
        rawPoint: world,
        lines: []
      });
      return true;
    },
    [
      dispatch,
      focusedScopeId,
      logSnapDebug,
      platform.id,
      resolveWorldFromViewportClient,
      selectedElementIds,
      svgResult,
      setDragState,
      scopeOverlay,
      snapshot.source,
      source,
      toolMode
    ]
  );

  const { openCanvasContextMenuAt } = useCanvasContextMenuController({
    state: contextMenus,
    platform,
    commandBindings: commandRuntime.bindings,
    source,
    snapshot,
    toolMode,
    selectedElementIds,
    focusedScopeId,
    scopeOverlay,
    svgResult,
    canvasTransform,
    editParseOptions,
    viewportRef,
    dispatch
  });

  const openContextMenuRef = useRef(openCanvasContextMenuAt);
  openContextMenuRef.current = openCanvasContextMenuAt;
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let pending: { pointerId: number; x: number; y: number; sourceId: string | null; timer: ReturnType<typeof setTimeout> } | null = null;
    const cancel = () => { if (pending) clearTimeout(pending.timer); pending = null; };
    const swallowClick = (event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); };
    let liftingFinger: number | null = null;
    const lift = (event: PointerEvent) => {
      if (event.pointerId !== liftingFinger) return;
      liftingFinger = null;
      window.addEventListener("click", swallowClick, { capture: true, once: true });
      window.setTimeout(() => { window.removeEventListener("click", swallowClick, true); }, 400);
    };
    const down = (event: PointerEvent) => {
      const alreadyPressed = pending !== null;
      cancel();
      if (alreadyPressed || event.pointerType !== "touch" || !isSelectingTool(toolMode)) return;
      const element = event.target instanceof Element ? event.target.closest("[data-source-id], [data-hit-region-target-id]") : null;
      const sourceId = element?.getAttribute("data-source-id") ?? element?.getAttribute("data-hit-region-target-id") ?? null;
      const x = event.clientX, y = event.clientY;
      pending = { pointerId: event.pointerId, x, y, sourceId, timer: setTimeout(() => {
        const press = pending;
        pending = null;
        const scene = useEditorStore.getState().snapshot.scene;
        if (!press || (press.sourceId !== null && !scene?.elements.some((item) => item.sourceRef.sourceId === press.sourceId))) return;
        setDragState(null);
        setMarqueeDraft(null);
        suppressNextBackgroundClickRef.current = true;
        liftingFinger = press.pointerId;
        if (canvasSession.getSnapshot().context.curve.points.size > 0) return;
        openContextMenuRef.current(makeClientPoint(px(press.x), px(press.y)), press.sourceId,
          press.sourceId ? useEditorStore.getState().activeHandleId : null);
      }, 550) };
    };
    const move = (event: PointerEvent) => {
      if (pending?.pointerId === event.pointerId && Math.hypot(event.clientX - pending.x, event.clientY - pending.y) > 8) cancel();
    };
    viewport.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", lift, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", cancel, true);
    window.addEventListener("pointercancel", cancel, true);
    return () => {
      cancel();
      viewport.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", lift, true);
      window.removeEventListener("click", swallowClick, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", cancel, true);
      window.removeEventListener("pointercancel", cancel, true);
    };
  }, [setDragState, toolMode]);

  const { onElementContextMenu, onCanvasContextMenu } = useCanvasSelectionInteractions({
    openCanvasContextMenuAt,
    closeTextEditingSession,
    selectedElementIds,
    scopeOverlay,
    focusedScopeId,
    snapshot,
    svgResult,
    interactionSvgRef,
    canvasTransform
  });

  const {
    onBackgroundClick,
    onViewportPointerDown,
    onViewportPointerUp,
    onInteractionPointerDown,
    onInteractionPointerUp,
    onInteractionLostPointerCapture,
    onInteractionPointerMove,
    onInteractionPointerLeave,
    onInteractionPointerEnter
  } = useCanvasToolInteractions({
    viewportRef,
    toolMode,
    closeTextEditingSession,
    placeTextInEdit,
    discardUntypedText,
    removeEmptiedText,
    textInEdit: textEditingSession !== null || pendingTextEditTargetId !== null,
    startMarqueeSelection,
    pendingTouchViewportRef,
    selectionLocked: heldSelection !== null,
    suppressNextBackgroundClickRef,
    svgResult,
    setDragState,
    canvasTransform,
    interactionSvgRef,
    pendingBezier,
    arcDraft,
    setArcDraft,
    tapDraft,
    setTapDraft,
    creationFillColor,
    snapshot,
    source,
    setWarning,
    setSnapLines,
    setDragTooltip,
    logSnapDebug,
    snapGuideInput,
    snapSettingsPatch,
    viewportWorldBounds,
    nodeAnchorTargets,
    matrixCellAnchorHints,
    toolCursorWorld,
    setToolCursorWorld,
    setPathDraft,
    setPathSegmentDraft,
    setToolDraft,
    setBezierBendDraft,
    setPendingBezier,
    setNodeAnchorOverlay,
    setFreehandDraft,
    setMagnifierState,
    setDragCursorLock,
    pointTargetAt,
    fingerHeld,
    beginPointMove: startHandleDrag,
    armPointHold: (hold) => { setPointHold(hold); },
    pathDraftRef,
    finalizePathDraft,
    queueSelectionForAddedElement,
    applyActionWithFeedback,
    pendingAddedSelectionRef,
    dispatch,
    selectedAddMatrixRows,
    selectedAddMatrixColumns,
    creationStrokeColor,
    pathDraft,
    pathSegmentDraft,
    dragRef,
    toolDraft,
    bezierBendDraft,
    freehandDraft,
    parseOptions: editParseOptions,
    magnifierState
  });

  const onPointEditingPointerMove = useCallback((event: ReactPointerEvent<SVGSVGElement>) => {
    onInteractionPointerMove(event);
    if (event.pointerType !== "pen" || !session.matches({ work: { objects: "editingPoints" } })) return;
    const matrix = interactionSvgRef.current?.getScreenCTM();
    if (!matrix) return;
    let nearest: string | null = null;
    let distanceSquared = POINT_TARGET_RADIUS_PX ** 2;
    for (const display of handleDisplays) {
      if (display.kind !== "move-handle" || display.handle.kind !== "path-point" ||
        display.handle.sourceRef.sourceId !== selectedCurve?.path.sourceRef.sourceId) continue;
      const x = display.point.x * matrix.a + display.point.y * matrix.c + matrix.e;
      const y = display.point.x * matrix.b + display.point.y * matrix.d + matrix.f;
      const distance = (x - event.clientX) ** 2 + (y - event.clientY) ** 2;
      if (distance > distanceSquared) continue;
      nearest = display.handle.id;
      distanceSquared = distance;
    }
    setHoveredHandleId(nearest);
  }, [handleDisplays, onInteractionPointerMove, selectedCurve, session]);

  const eraserGestureRef = useRef<{ pointerId: number; last: { x: number; y: number }; strokes: EraserStroke[]; touched: Set<string>; mergeKey: string; baseSource: string;
    spans: Map<string, { from: number; to: number }>; region: paper.PathItem | null; radius: number; radiusPx: number; whole: boolean;
    toWorld: (point: { x: number; y: number }) => WorldPoint | null; cut: (id: string) => CuttablePath | null; cuts: Map<string, CuttablePath | null> } | null>(null);
  const eraseAt = useCallback((point: { x: number; y: number }) => {
    const gesture = eraserGestureRef.current;
    if (!gesture) return;
    const from = gesture.toWorld(gesture.last), to = gesture.toWorld(point);
    if (!from || !to) return;
    if (gesture.region && Math.hypot(to.x - from.x, to.y - from.y) < gesture.radius / 4) return;
    const ids = sweptStrokeIds(gesture.strokes, gesture.last, point, gesture.radiusPx).filter((id) => !gesture.touched.has(id));
    gesture.last = point;
    const capsule = sweepCapsule(from, to, gesture.radius);
    gesture.region = gesture.region ? gesture.region.unite(capsule, { insert: false }) : capsule;
    ids.forEach((id) => gesture.touched.add(id));
    if (gesture.touched.size === 0) return;
    const edits = [...gesture.touched].flatMap((id) => {
      const span = gesture.spans.get(id);
      if (!span) return [];
      if (gesture.whole) return [{ ...wholeLineSpan(gesture.baseSource, span), text: "" }];
      if (!gesture.cuts.has(id)) gesture.cuts.set(id, gesture.cut(id));
      const cut = gesture.cuts.get(id);
      const pieces = cut && gesture.region ? remainingStatements(cut, gesture.region, gesture.radius / 20) : [];
      if (pieces === null) return [];
      if (pieces.length === 0) return [{ ...wholeLineSpan(gesture.baseSource, span), text: "" }];
      return [{ ...span, text: pieces.join(`\n${lineIndentAtOffset(gesture.baseSource, span.from)}`) }];
    }).sort((left, right) => left.from - right.from);
    let after = gesture.baseSource;
    let end = Infinity;
    for (const edit of edits.reverse()) {
      if (edit.to > end) continue;
      after = after.slice(0, edit.from) + edit.text + after.slice(edit.to);
      end = edit.from;
    }
    const current = useEditorStore.getState();
    if (after === current.source) return;
    dispatch({ type: "REPLACE_FREEHAND_RESULT", from: 0, before: current.source, after, expectedSourceRevision: current.sourceRevision, historyMergeKey: gesture.mergeKey, historyLabel: "Erase strokes" });
  }, [dispatch]);
  useEffect(() => {
    const move = (event: PointerEvent) => {
      if (eraserGestureRef.current?.pointerId !== event.pointerId) return;
      event.preventDefault();
      eraseAt({ x: event.clientX, y: event.clientY });
    };
    const finish = (event: PointerEvent) => {
      if (eraserGestureRef.current?.pointerId !== event.pointerId) return;
      if (event.type === "pointerup") eraseAt({ x: event.clientX, y: event.clientY });
      eraserGestureRef.current = null;
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  }, [eraseAt]);
  const pendingPreviewGestureRef = useRef<((
    { origin: "svg"; event: ReactPointerEvent<SVGSVGElement> } |
    { origin: "viewport"; event: ReactPointerEvent<HTMLDivElement>; element: HTMLDivElement }
  ) & { events: PointerEvent[]; ended: boolean; cancelled: boolean;
    source: string; revision: number; documentId: string; tool: "addFreehand" | "erase";
  }) | null>(null);

  const startEraser = useCallback((event: ReactPointerEvent<SVGSVGElement>) => {
    const current = useEditorStore.getState();
    if (current.activeDocumentId === freehandResultOffer?.documentId && current.sourceRevision === freehandResultOffer.sourceRevision) {
      dismissFreehandOffer();
      const settled = useEditorStore.getState();
      if (event.button === 0 && (toolMode === "addFreehand" || toolMode === "erase")) {
        pendingPreviewGestureRef.current = { origin: "svg", event, events: [], ended: false, cancelled: false, source: settled.source,
          revision: settled.sourceRevision, documentId: settled.activeDocumentId, tool: toolMode };
        event.preventDefault(); event.stopPropagation();
        return;
      }
      if (settled.source !== source) { event.preventDefault(); event.stopPropagation(); return; }
    }
    if (toolMode !== "erase" || event.button !== 0) {
      if (isSelectingTool(toolMode) && heldSelection) {
        const target = event.target instanceof Element ? event.target.closest("[data-source-id], [data-hit-region-target-id]") : null;
        const sourceId = target?.getAttribute("data-source-id") ?? target?.getAttribute("data-hit-region-target-id");
        const blocked = target === null ? event.pointerType !== "touch" : !(sourceId && heldSelection.has(sourceId));
        if (blocked) { event.preventDefault(); event.stopPropagation(); }
      }
      return;
    }
    event.preventDefault(); event.stopPropagation();
    if (snapshot.source !== source) {
      pendingPreviewGestureRef.current = { origin: "svg", event, events: [], ended: false, cancelled: false, source,
        revision: sourceRevision, documentId: activeDocumentId, tool: "erase" };
      return;
    }
    const inkEntries = originalStrokes(source);
    const eligible = new Set(snapshot.scene?.elements.filter((element) => {
      if ((element.kind !== "Path" && element.kind !== "Circle" && element.kind !== "Ellipse") || lockedElementIds.has(element.sourceRef.sourceId)) return false;
      const span = element.sourceRef.sourceSpan;
      const envelope = inkEntries.find((entry) => span.from >= entry.drawingFrom && span.to <= entry.drawingTo);
      return !envelope || !snapshot.scene?.elements.some((component) => lockedElementIds.has(component.sourceRef.sourceId) && component.sourceRef.sourceSpan.from >= envelope.drawingFrom && component.sourceRef.sourceSpan.to <= envelope.drawingTo);
    }).map((element) => element.sourceRef.sourceId));
    const svg = interactionSvgRef.current, viewBox = svgResult?.viewBox;
    if (!svg || !viewBox) return;
    const toWorld = (point: { x: number; y: number }) => clientToWorldPoint(makeClientPoint(px(point.x), px(point.y)), svg, viewBox);
    const { eraserSize, eraserMode } = useSettingsStore.getState().settings.toolbar;
    const radiusPx = eraserSize / 2;
    const origin = toWorld({ x: event.clientX, y: event.clientY }), side = toWorld({ x: event.clientX + radiusPx, y: event.clientY });
    if (!origin || !side) return;
    const handles = snapshot.editHandles;
    const scene = snapshot.scene;
    eraserGestureRef.current = { pointerId: event.pointerId, last: { x: event.clientX, y: event.clientY },
      strokes: collectEraserStrokes(svgLayerHostRef.current, eligible), touched: new Set(), mergeKey: `erase-${event.pointerId}-${performance.now()}`,
      baseSource: source, spans: new Map(scene?.elements.filter((element) => element.kind === "Path" || element.kind === "Circle" || element.kind === "Ellipse").map((element) => {
        const span = element.sourceRef.sourceSpan;
        const entry = inkEntries.find((item) => span.from >= item.drawingFrom && span.to <= item.drawingTo);
        return [element.sourceRef.sourceId, entry ? { from: entry.from, to: entry.to } : pathStatementSpan(source, element.sourceRef.sourceId, editParseOptions) ?? span];
      })),
      region: null, radius: Math.hypot(side.x - origin.x, side.y - origin.y), radiusPx, whole: eraserMode === "whole", toWorld, cuts: new Map(),
      cut: (id) => {
        const element = scene?.elements.find((item) => item.sourceRef.sourceId === id);
        if (!element) return null;
        const span = element.sourceRef.sourceSpan;
        const entry = inkEntries.find((item) => span.from >= item.drawingFrom && span.to <= item.drawingTo);
        if (entry && source.slice(entry.drawingFrom, entry.drawingTo).trim() !== source.slice(span.from, span.to).trim()) return null;
        return cuttablePath(source, id, handles, editParseOptions, scene?.elements ?? []);
      } };
    dispatch({ type: "CLEAR_SELECTION" });
    eraseAt({ x: event.clientX, y: event.clientY });
  }, [activeDocumentId, dismissFreehandOffer, dispatch, editParseOptions, eraseAt, freehandResultOffer, heldSelection, lockedElementIds, snapshot.editHandles,
    snapshot.scene, snapshot.source, source, sourceRevision, svgResult?.viewBox, toolMode]);

  useEffect(() => {
    const collect = (event: PointerEvent) => {
      const pending = pendingPreviewGestureRef.current;
      if (pending?.event.pointerId !== event.pointerId) return;
      const samples = event.type === "pointermove" && typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [];
      pending.events.push(...(samples.length > 0 ? samples : [event]));
      if (event.type !== "pointermove") { pending.ended = true; pending.cancelled = event.type === "pointercancel"; }
    };
    window.addEventListener("pointermove", collect, true);
    window.addEventListener("pointerup", collect, true);
    window.addEventListener("pointercancel", collect, true);
    return () => {
      window.removeEventListener("pointermove", collect, true);
      window.removeEventListener("pointerup", collect, true);
      window.removeEventListener("pointercancel", collect, true);
    };
  }, []);

  useEffect(() => {
    const pending = pendingPreviewGestureRef.current;
    if (!pending) return;
    const current = useEditorStore.getState();
    if (pending.documentId !== activeDocumentId || pending.tool !== toolMode || pending.source !== source || pending.revision !== sourceRevision) {
      pendingPreviewGestureRef.current = null; return;
    }
    if (snapshot.source !== pending.source || current.source !== pending.source) return;
    pendingPreviewGestureRef.current = null;
    if (pending.cancelled) return;
    if (pending.tool === "addFreehand") {
      if (pending.origin === "svg") onInteractionPointerDown(pending.event);
      else {
        const resumedEvent: ReactPointerEvent<HTMLDivElement> = { ...pending.event, currentTarget: pending.element,
          preventDefault: () => { pending.event.preventDefault(); }, stopPropagation: () => { pending.event.stopPropagation(); },
          persist: () => { pending.event.persist(); }, isDefaultPrevented: () => pending.event.isDefaultPrevented(),
          isPropagationStopped: () => pending.event.isPropagationStopped() };
        onViewportPointerDown(resumedEvent);
      }
      if (dragRef.current?.kind !== "tool-freehand") return;
      let points = dragRef.current.points;
      for (const event of pending.events) {
        const world = resolveWorldFromViewportClient(makeClientPoint(px(event.clientX), px(event.clientY)));
        if (world) {
          const drag = dragRef.current;
          if (drag?.kind === "tool-freehand" && drag.hold && Math.hypot(event.clientX - drag.hold.startClient.x, event.clientY - drag.hold.startClient.y) > POINT_HOLD_SLOP_PX) drag.hold = null;
          points = appendFreehandSamplePoint(world, { event, world }) ?? points;
        }
      }
      const drag = dragRef.current;
      if (drag?.kind === "tool-freehand") setDragState({ ...drag, points });
      if (pending.ended) finalizeFreehandDraft(points);
    } else if (pending.origin === "svg") {
      startEraser(pending.event);
      for (const event of pending.events) eraseAt({ x: event.clientX, y: event.clientY });
      if (pending.ended) eraserGestureRef.current = null;
    }
  }, [activeDocumentId, appendFreehandSamplePoint, eraseAt, finalizeFreehandDraft, onInteractionPointerDown, onViewportPointerDown, resolveWorldFromViewportClient,
    setDragState, snapshot.source, source, sourceRevision, startEraser, toolMode]);

  const elementDoubleTap = (sourceId: string, at: ClientPoint) => {
    cancelPendingFrameToggle();
    if (selectedCurve?.path.sourceRef.sourceId !== sourceId) return;
    if (session.matches({ work: { objects: "selecting" } })) { setTouchNodeSelection(true); return; }
    if (session.matches({ work: { objects: "editingPoints" } })) insertPathPointAt(at, sourceId);
  };
  const elementDoubleTapRef = useRef(elementDoubleTap);
  elementDoubleTapRef.current = elementDoubleTap;
  const pressElement = useCallback((event: ReactPointerEvent<SVGElement>, sourceId: string, region?: HitRegion) => {
    onElementPointerDown(event, sourceId, region);
    if (!isSelectingTool(toolMode) || event.button !== 0) return;
    whenTapped(event, pointMoveHoldMs, (up) => {
      if (completesDoubleTap(`element:${sourceId}`, up)) elementDoubleTapRef.current(sourceId, makeClientPoint(px(up.clientX), px(up.clientY)));
    });
    const drag = dragRef.current;
    if (event.pointerType !== "pen" || drag?.kind !== "element" || drag.pointerId !== event.pointerId) return;
    const target = pointTargetAt(drag.startWorld);
    if (!target?.movable || !selectedCurve?.handles.some((handle) => handle.id === target.handle.id)) return;
    setPointHold({ pointerId: event.pointerId, world: drag.startWorld, target: target.handle.world });
  }, [completesDoubleTap, onElementPointerDown, pointMoveHoldMs, pointTargetAt, selectedCurve, toolMode]);

  const handleCurveNodePointerDown = useCallback((event: ReactPointerEvent<SVGElement>, handle: EditHandle) => {
    if (lockedElementIds.has(handle.sourceRef.sourceId)) { event.preventDefault(); event.stopPropagation(); return; }
    if (heldSelection && !heldSelection.has(handle.sourceRef.sourceId)) { event.stopPropagation(); return; }
    const movesPoint = event.pointerType === "pen" && fingerHeld();
    if (handle.kind === "path-point" && session.matches({ work: { objects: "selecting" } }) && !movesPoint) { pressElement(event, handle.sourceRef.sourceId); return; }
    if (handle.kind === "path-point" && selectedCurve) {
      const handles = snapshot.editHandles.filter((item) => item.kind === "path-point" && item.sourceRef.sourceId === handle.sourceRef.sourceId)
        .sort((left, right) => left.sourceRef.sourceSpan.from - right.sourceRef.sourceSpan.from);
      const index = handles.findIndex((item) => item.id === handle.id);
      if (index >= 0) {
        if (event.shiftKey || event.ctrlKey || event.metaKey) {
          event.preventDefault(); event.stopPropagation();
          setSelectedNodeIndices((indices) => { const next = new Set(indices); if (next.has(index)) next.delete(index); else next.add(index); return next; });
          dispatch({ type: "SET_ACTIVE_HANDLE", handleId: handle.id });
          return;
        }
        if (!touchNodeSelection) setSelectedNodeIndices(new Set([index]));
        else if (!selectedNodeIndices.has(index)) setSelectedNodeIndices((indices) => new Set(indices).add(index));
        else {
          whenTapped(event, pointMoveHoldMs, () => {
            setSelectedNodeIndices((indices) => { const next = new Set(indices); next.delete(index); return next; });
          });
        }
      }
    }
    onHandlePointerDown(event, handle);
  }, [dispatch, fingerHeld, heldSelection, lockedElementIds, onHandlePointerDown, pointMoveHoldMs, pressElement, selectedCurve, selectedNodeIndices, session, snapshot.editHandles, touchNodeSelection]);

  const selectedCurveId = selectedCurve?.path.sourceRef.sourceId ?? null;
  const selectedCurveIsDrawnPath = selectedPathForFit !== null;
  const selectedNodeActionCapabilities = useMemo(() => {
    if (selectedCurveId === null || selectedNodeIndices.size === 0) return { delete: false, smooth: false };
    if (selectedCurveIsDrawnPath) return { delete: true, smooth: true };
    return {
      delete: editSemanticCurveNodes(source, selectedCurveId, selectedNodeIndices, "delete", autoSmoothNodes, activeFigureId, lockedElementIds).kind === "success",
      smooth: editSemanticCurveNodes(source, selectedCurveId, selectedNodeIndices, "smooth", autoSmoothNodes, activeFigureId, lockedElementIds).kind === "success"
    };
  }, [activeFigureId, autoSmoothNodes, lockedElementIds, selectedCurveId, selectedCurveIsDrawnPath, selectedNodeIndices, source]);

  const editSelectedNodes = useCallback((operation: "delete" | "smooth") => {
    if (!selectedCurve || (operation === "delete" && selectedNodeIndices.size === 0)) return;
    const selected = selectedNodeIndices.size > 0 ? selectedNodeIndices : new Set(selectedCurve.handles.map((_, index) => index));
    if (selectedPathForFit) {
      const { path, sourcePath, original, from } = selectedPathForFit;
      const survivingCount = sourcePath.commands.length - (operation === "delete" ? selected.size : 0);
      if (survivingCount < 2) {
        const deletion = editSemanticCurveNodes(source, path.sourceRef.sourceId, selected, "delete", autoSmoothNodes, activeFigureId, lockedElementIds);
        if (deletion.kind !== "success") { setWarning(deletion.reason); return; }
        dispatch({ type: "REPLACE_FREEHAND_RESULT", from: 0, before: source, after: deletion.source, expectedSourceRevision: sourceRevision });
      } else {
        const after = editAuthoredCurveNodes(sourcePath, original, selected, operation, autoSmoothNodes);
        if (!after) { setWarning("Could not edit the selected curve nodes."); return; }
        dispatch({ type: "REPLACE_FREEHAND_RESULT", from, before: original, after, expectedSourceRevision: sourceRevision });
      }
    } else {
      const result = editSemanticCurveNodes(source, selectedCurve.path.sourceRef.sourceId, selectedNodeIndices, operation, autoSmoothNodes, activeFigureId, lockedElementIds);
      if (result.kind !== "success") { setWarning(result.reason); return; }
      dispatch({ type: "REPLACE_FREEHAND_RESULT", from: 0, before: source, after: result.source, expectedSourceRevision: sourceRevision });
    }
    setSelectedNodeIndices(new Set());
  }, [activeFigureId, autoSmoothNodes, dispatch, lockedElementIds, selectedCurve, selectedNodeIndices, selectedPathForFit, source, sourceRevision]);

  const popupClosingPressRef = useRef(false);
  const onViewportPointerDownCapture = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    popupClosingPressRef.current = pressClosedAPopup(event.nativeEvent) && toolMode !== "addFreehand" && toolMode !== "erase";
    if (popupClosingPressRef.current) event.stopPropagation();
  }, [toolMode]);
  const onViewportClickCapture = useCallback((event: ReactMouseEvent<HTMLDivElement>) => {
    if (!popupClosingPressRef.current) return;
    popupClosingPressRef.current = false;
    event.stopPropagation();
  }, []);

  const exitPointEditing = useCallback(() => {
    if (!canvasSession.getSnapshot().matches({ work: { objects: "editingPoints" } })) return false;
    setSelectedNodeIndices(new Set());
    setTouchNodeSelection(false);
    dispatch({ type: "SET_ACTIVE_HANDLE", handleId: null });
    return true;
  }, [dispatch]);
  const handleBackgroundClick = useCallback(
    (event: ReactMouseEvent<HTMLDivElement | SVGSVGElement>) => {
      if (event.target !== event.currentTarget || suppressNextBackgroundClickRef.current) { onBackgroundClick(event); return; }
      if (pendingNodePositionTargetPick) {
        event.preventDefault();
        clearPendingNodePositionTargetPick();
        return;
      }
      const doubleTap = completesDoubleTap("background", event);
      if (heldSelection) {
        setSelectedNodeIndices(new Set());
        if (doubleTap) exitPointEditing();
        return;
      }
      setSelectedNodeIndices(new Set());
      setHoveredHandleId(null);
      dispatch({ type: "SET_HOVERED_ELEMENT", id: null });
      dispatch({ type: "SET_ACTIVE_HANDLE", handleId: null });
      onBackgroundClick(event);
    },
    [clearPendingNodePositionTargetPick, completesDoubleTap, dispatch, exitPointEditing, heldSelection, onBackgroundClick, pendingNodePositionTargetPick]
  );
  useEffect(() => {
    if (!session.matches({ work: { objects: "editingPoints" } })) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea"))) return;
      exitPointEditing();
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => { window.removeEventListener("keydown", onKeyDown, true); };
  }, [exitPointEditing, session]);

  const {
    onViewportKeyDown,
    onViewportPaste,
    onViewportDragOver,
    onViewportDrop,
    onViewportCopy,
    onViewportCut
  } = useCanvasKeyboardClipboard({
    contextMenuState,
    setContextMenuState,
    toolMode,
    finalizePathDraft,
    undoTransientCanvasStep,
    setWarning,
    setFreehandDraft,
    dragRef,
    setDragState,
    dispatch,
    setToolCursorWorld,
    setSnapLines,
    setToolDraft,
    setBezierBendDraft,
    setPendingBezier,
    textEditingSession,
    closeTextEditingSession,
    setMarqueeDraft,
    selectedElementIds,
    activeHandleId,
    applyActionWithFeedback,
    snapshot,
    source,
    logSnapDebug,
    NUDGE_STEP_PT,
    NUDGE_STEP_SHIFT_PT,
    platform,
    DESKTOP_TIKZ_CLIPBOARD_FORMATS,
    DESKTOP_SVG_CLIPBOARD_FORMATS,
    DESKTOP_KEYNOTE_CLIPBOARD_FORMATS,
    DESKTOP_POWERPOINT_GVML_CLIPBOARD_FORMATS,
    computeAutoScaleForImportedTikz
  });

  useCanvasViewportEffects({
    dragRef,
    pendingTouchViewportRef,
    setDragState,
    setToolDraft,
    setToolCursorWorld,
    viewportRef,
    setViewportSize,
    canvasTransform,
    canvasTransformRef,
    autoViewRef,
    selectedElementIds,
    selectedElementIdsRef,
    svgResult,
    svgResultRef,
    sourceBoundsSvg,
    sourceBoundsSvgRef,
    resizeFramesBySource,
    liveResizeFramesRef,
    previousViewBoxRef,
    dispatchCanvasTransform,
    navigateCanvas,
    zoomSpeed,
    MIN_SCALE,
    MAX_SCALE: maxZoomScale,
  });

  useCanvasGuideEffects({
    guideDragRef,
    setGuidePreview,
    resolveGuideFromClient,
    isPointerOverGuideDeleteZone,
    setGuides,
    showGuides
  });

  useBucketFillPreview({
    toolMode,
    hoveredElementId,
    bucketFillColor,
    source,
    snapshot,
    activeDocumentId,
    activeFigureId,
    dispatch,
    bucketPreviewSessionRef
  });

  useEffect(() => {
    if (!lastEditWarningMessage) {
      return;
    }
    setWarning(lastEditWarningMessage);
  }, [lastEditWarningMessage, lastEditWarningToken]);

  useEffect(() => {
    if (!warning) return;

    const timer = window.setTimeout(() => { setWarning(null); }, 3200);
    return () => { window.clearTimeout(timer); };
  }, [warning]);

  useEffect(() => {
    if (toolMode === "magnify") {
      return;
    }
    if (magnifierState != null) {
      setMagnifierState(null);
    }
    if (dragCursorLock === "none") {
      setDragCursorLock(null);
    }
  }, [dragCursorLock, magnifierState, setDragCursorLock, setMagnifierState, toolMode]);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    const body = document.body;
    body.classList.remove(CANVAS_DRAG_CURSOR_LOCK_CLASS);
    body.style.removeProperty("--canvas-drag-cursor");

    if (!dragCursorLock) {
      return;
    }

    body.classList.add(CANVAS_DRAG_CURSOR_LOCK_CLASS);
    body.style.setProperty("--canvas-drag-cursor", dragCursorLock);
    return () => {
      body.classList.remove(CANVAS_DRAG_CURSOR_LOCK_CLASS);
      body.style.removeProperty("--canvas-drag-cursor");
    };
  }, [dragCursorLock]);

  useEffect(() => {
    if (showDevPanel) {
      return;
    }
    snapDebugDragRef.current = null;
    document.body.classList.remove("is-dragging-snap-debug");
    document.body.classList.remove("is-resizing-snap-debug");
    setSnapDebug(null);
  }, [showDevPanel]);

  useEffect(() => {
    if (snapshot.source === source) {
      return;
    }
    if (dragRef.current) {
      return;
    }
    setSnapLines([]);
  }, [snapshot.source, source]);

  const dragAffectedSourceIds = useCanvasSvgPatchInvalidation({
    activeCanvasDragKind,
    dragPatchMode,
    setDragPatchMode,
    lastEditChangeToken,
    lastEditChangedSourceIds,
    selectedElementIds,
    snapshot
  });

  useEffect(() => {
    if (isSelectingTool(toolMode)) {
      setFreehandDraft(null);
      setPathSegmentDraft(null);
      setToolDraft(null);
      setBezierBendDraft(null);
      setToolCursorWorld(null);
      setSnapLines([]);
      if (
        dragRef.current?.kind === "tool-create" ||
        dragRef.current?.kind === "tool-bezier-bend" ||
        dragRef.current?.kind === "tool-path-segment" ||
        dragRef.current?.kind === "tool-freehand"
      ) {
        setDragState(null);
      }
      return;
    }

    if (toolMode !== "addPath") {
      setPathSegmentDraft(null);
      if (dragRef.current?.kind === "tool-path-segment") {
        setDragState(null);
      }
    }

    if (toolMode !== "addFreehand") {
      setFreehandDraft(null);
      if (dragRef.current?.kind === "tool-freehand") {
        setDragState(null);
      }
    }

    if (toolMode !== "addBezier") {
      setBezierBendDraft(null);
      if (dragRef.current?.kind === "tool-bezier-bend") {
        setDragState(null);
      }
    }

    closeTextEditingSession();
    if (dragRef.current?.kind === "marquee") {
      setDragState(null);
      setMarqueeDraft(null);
    }
  }, [closeTextEditingSession, setDragState, setFreehandDraft, toolMode]);

  useCanvasTextEditingEffects({
    toolMode,
    textEditingSession,
    textEditAsyncRequestRevision: canvasTextEditState.asyncRequestRevision,
    dispatchCanvasTextEditAction,
    selectedElementIds,
    resolveEditableTextTargetById,
    resolveRenderedMathTextElement,
    viewportRef,
    pendingTextEditTargetId,
    snapshot,
    source,
    sourceRevision,
    startTextEditingSession,
    setPendingTextEditTargetId,
    canvasTransform,
    svgResult
  });

  useEffect(() => {
    const pending = pendingAddedSelectionRef.current;
    if (!pending) {
      return;
    }
    if (snapshot.source !== source || source !== useEditorStore.getState().source) {
      return;
    }
    if (snapshot.activeFigureId !== activeFigureId) {
      return;
    }

    const sceneElements = snapshot.scene?.elements ?? [];
    const newSourceIds = collectNewSourceIds(sceneElements, pending.beforeIds);
    pendingAddedSelectionRef.current = null;
    if (newSourceIds.length === 0) {
      return;
    }

    let inferredMatrixSourceId: string | null = null;
    for (const sourceId of newSourceIds) {
      const marker = ":matrix-cell:";
      const markerIndex = sourceId.indexOf(marker);
      if (markerIndex <= 0) {
        continue;
      }
      const parentId = sourceId.slice(0, markerIndex);
      if (newSourceIds.includes(parentId)) {
        inferredMatrixSourceId = parentId;
        break;
      }
    }

    const selectedId = pending.preferredSourceId && newSourceIds.includes(pending.preferredSourceId)
      ? pending.preferredSourceId
      : inferredMatrixSourceId ?? (
          newSourceIds.length === 1
            ? newSourceIds[0]
            : pickClosestSourceId(sceneElements, newSourceIds, pending.preferredWorld)
        );

    dispatch({ type: "SELECT", id: selectedId, additive: false });
    if (!pending.editText) return;
    setPendingTextEditTargetId(selectedId);
    if (untypedTextRef.current) untypedTextRef.current.sourceId = selectedId;
  }, [activeFigureId, dispatch, snapshot.activeFigureId, snapshot.scene, snapshot.source, source]);

  const dragControllerConfig = useMemo(() => ({
    applyActionWithFeedback,
    dispatch,
    dispatchCanvasTransform: navigateCanvas,
    logSnapDebug,
    queueSelectionForAddedElement,
    snapshotSource: snapshot.source,
    snapshotScene: snapshot.scene,
    snapshotEditHandles: snapshot.editHandles,
    nodeAnchorTargets,
    matrixCellAnchorHints,
    source,
    svgResult,
    dragRef,
    suppressNextBackgroundClickRef,
    svgResultRef,
    interactionSvgRef,
    liveResizeFramesRef,
    selectedElementIdsRef,
    sourceBoundsSvgRef,
    scopeOverlay,
    pendingAddedSelectionRef,
    setDragState,
    setSnapLines,
    setToolDraft,
    setBezierBendDraft,
    setPathSegmentDraft,
    commitPathToolSegment,
    appendFreehandSamplePoint,
    finalizeFreehandDraft,
    setPendingBezier,
    setToolCursorWorld,
    setMarqueeDraft,
    setNodeAnchorOverlay,
    setDragTooltip,
    setWarning,
    setPathAttachedNodePreview,
    selectedAddShape,
    creationStrokeColor,
    creationFillColor,
    onSnapFeedback: performSnapHapticFeedback
  }), [
    applyActionWithFeedback,
    appendFreehandSamplePoint,
    commitPathToolSegment,
    creationFillColor,
    creationStrokeColor,
    dispatch,
    navigateCanvas,
    dragRef,
    finalizeFreehandDraft,
    interactionSvgRef,
    liveResizeFramesRef,
    logSnapDebug,
    matrixCellAnchorHints,
    nodeAnchorTargets,
    pendingAddedSelectionRef,
    performSnapHapticFeedback,
    queueSelectionForAddedElement,
    scopeOverlay,
    selectedAddShape,
    selectedElementIdsRef,
    setBezierBendDraft,
    setDragState,
    setDragTooltip,
    setMarqueeDraft,
    setNodeAnchorOverlay,
    setPathAttachedNodePreview,
    setPathSegmentDraft,
    setSnapLines,
    setToolCursorWorld,
    setToolDraft,
    setWarning,
    snapshot.editHandles,
    snapshot.scene,
    snapshot.source,
    source,
    sourceBoundsSvgRef,
    suppressNextBackgroundClickRef,
    svgResult,
    svgResultRef
  ]);

  useCanvasDragController(dragControllerConfig);

  useEffect(() => () => { setActiveCanvasDragKind(null); }, [setActiveCanvasDragKind]);

  useEffect(() => {
    if (activeCanvasDragKind == null) {
      setPathAttachedNodePreview(null);
    }
  }, [activeCanvasDragKind]);

  const svgDiffHints = useMemo<SvgDiffHints | undefined>(() => {
    if (!activeCanvasDragKind || dragPatchMode !== "partial") {
      return;
    }
    if (!dragAffectedSourceIds || dragAffectedSourceIds.length === 0) {
      return;
    }
    return {
      affectedSourceIds: dragAffectedSourceIds
    };
  }, [activeCanvasDragKind, dragAffectedSourceIds, dragPatchMode]);

  const forceSvgReplaceAll = activeCanvasDragKind != null && dragPatchMode === "full";

  const onSvgPatchFallback = useCallback(
    (reason: "replaceDefs" | "replaceAll" | "patch-failure") => {
      if (!activeCanvasDragKind) {
        return;
      }
      recordDragPatchModeFullReason("svg-patch-fallback", {
        activeCanvasDragKind,
        reason
      });
      setDragPatchMode("full");
      if (reason === "patch-failure") {
        setWarning("SVG patching invariant failed; using full updates for this drag.");
      }
    },
    [activeCanvasDragKind]
  );

  const handleHalfSize = (handleSizePx / 2) / Math.max(canvasTransform.scale, 1e-3);
  const handleStrokeWidth = 1.2 / Math.max(canvasTransform.scale, 1e-3);
  const curveControlStrokeWidth = 1.1;
  const selectionStrokeWidth = 1.1;
  const selectionDragStrokeWidth = 12 / Math.max(canvasTransform.scale, 1e-3);
  const gridMinorStrokeWidth = 1;
  const gridMajorStrokeWidth = 1.25;
  const gridAxisStrokeWidth = 2;
  const guideStrokeWidth = 1;
  const guideHitStrokeWidth = 12;
  const snapStrokeWidth = 1;
  const snapCrossSize = 3 / Math.max(canvasTransform.scale, 1e-3);
  const snapSourceNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const target of snapshot.semanticResult?.nodeAnchorTargets ?? []) {
      if (target.nodeSourceId && !names.has(target.nodeSourceId)) {
        names.set(target.nodeSourceId, target.nodeName);
      }
    }
    return names;
  }, [snapshot.semanticResult?.nodeAnchorTargets]);
  const textEditPopup = useMemo(() => {
    if (!textEditingSession || !svgResult) {
      return null;
    }
    const minPadding = 12;
    const popupGap = 10;
    const popupChromeWidth = 14;
    const popupHeight = textEditPopupHeight ?? 0;
    const contentBox = resolveRectHitRegionContentBox(textEditingSession.region);
    const popupAnchorBox = textEditingSession.popupAnchorBox;
    const sourceBounds = popupAnchorBox ? undefined : sourceBoundsSvg.get(textEditingSession.sourceId);
    const anchorLeft = popupAnchorBox?.minX ?? sourceBounds?.minX ?? contentBox.x;
    const anchorRight = popupAnchorBox?.maxX ?? sourceBounds?.maxX ?? (contentBox.x + contentBox.width);
    const anchorTop = popupAnchorBox?.minY ?? sourceBounds?.minY ?? contentBox.y;
    const anchorBottom = popupAnchorBox?.maxY ?? sourceBounds?.maxY ?? (contentBox.y + contentBox.height);
    const leftEdge =
      canvasTransform.translateX + (anchorLeft - svgResult.viewBox.x) * canvasTransform.scale;
    const rightEdge =
      canvasTransform.translateX + (anchorRight - svgResult.viewBox.x) * canvasTransform.scale;
    const topEdge =
      canvasTransform.translateY + (anchorTop - svgResult.viewBox.y) * canvasTransform.scale;
    const bottomEdge =
      canvasTransform.translateY + (anchorBottom - svgResult.viewBox.y) * canvasTransform.scale;
    const centerX = (leftEdge + rightEdge) / 2;
    const nodeWidthPx = rightEdge - leftEdge;
    const contentWidthPx = Math.max(contentBox.width * canvasTransform.scale, 1);
    const maxWidth = clamp(Math.round(nodeWidthPx + 80), 160, viewportSize.width - minPadding * 2);
    const textareaWidth = clamp(
      Math.round(contentWidthPx),
      48,
      Math.max(48, maxWidth - popupChromeWidth)
    );
    let top = bottomEdge + popupGap;
    if (top + popupHeight > viewportSize.height - minPadding) {
      top = topEdge - popupHeight - popupGap;
    }
    return {
      centerX: clamp(centerX, minPadding + maxWidth / 2, viewportSize.width - minPadding - maxWidth / 2),
      top: clamp(top, minPadding, Math.max(minPadding, viewportSize.height - popupHeight - minPadding)),
      maxWidth,
      textareaWidth
    };
  }, [
    canvasTransform.scale,
    canvasTransform.translateX,
    canvasTransform.translateY,
    svgResult,
    sourceBoundsSvg,
    textEditingSession,
    textEditPopupHeight,
    viewportSize.height,
    viewportSize.width
  ]);

  useLayoutEffect(() => {
    const textarea = textEditTextareaRef.current;
    if (!textarea) {
      return;
    }
    if (!textEditingSession || supportsFieldSizing) {
      textarea.style.height = "";
      return;
    }

    textarea.style.height = "0px";
    textarea.style.height = `${Math.ceil(textarea.scrollHeight)}px`;
  }, [supportsFieldSizing, textEditingSession, textEditPopup?.textareaWidth]);

  useLayoutEffect(() => {
    if (!textEditingSession || !textEditPopup) {
      setTextEditPopupHeight(null);
      return;
    }

    const popup = textEditPopupRef.current;
    if (!popup) {
      return;
    }

    const nextHeight = Math.ceil(popup.getBoundingClientRect().height);
    setTextEditPopupHeight((currentHeight) => (currentHeight === nextHeight ? currentHeight : nextHeight));
  }, [textEditingSession, textEditPopup]);

  const hideNativeTextEditCaret =
    textEditingSession != null &&
    textEditingSession.selectionStart === textEditingSession.selectionEnd &&
    textEditCaretOverlay != null;

  const contextMenuDefinition = useMemo(
    () =>
      buildCanvasContextMenuDefinition({
        includeEditEquationForSingleNode: contextMenuState?.includeEditEquationForSingleNode ?? false,
        nodePositioningAction: contextMenuState?.nodePositioningAction ?? null,
        includePathSubmenuForSingleSelection: contextMenuState?.includePathSubmenuForSingleSelection ?? false,
        includeSimplifyPathForSingleSelection: contextMenuState?.includePathSubmenuForSingleSelection === true && simplifiableCurve !== null,
        includeFlattenForeach: contextMenuState?.includeFlattenForeach ?? false,
        includeMatrixMultiInsertRowAbove: contextMenuState?.includeMatrixMultiInsertRowAbove ?? false,
        includeMatrixMultiInsertRowBelow: contextMenuState?.includeMatrixMultiInsertRowBelow ?? false,
        includeMatrixMultiRemoveRow: contextMenuState?.includeMatrixMultiRemoveRow ?? false,
        includeMatrixMultiInsertColumnLeft: contextMenuState?.includeMatrixMultiInsertColumnLeft ?? false,
        includeMatrixMultiInsertColumnRight: contextMenuState?.includeMatrixMultiInsertColumnRight ?? false,
        includeMatrixMultiRemoveColumn: contextMenuState?.includeMatrixMultiRemoveColumn ?? false
      }),
    [
      contextMenuState?.includeEditEquationForSingleNode,
      contextMenuState?.nodePositioningAction,
      contextMenuState?.includePathSubmenuForSingleSelection,
      simplifiableCurve,
      contextMenuState?.includeFlattenForeach,
      contextMenuState?.includeMatrixMultiInsertRowAbove,
      contextMenuState?.includeMatrixMultiInsertRowBelow,
      contextMenuState?.includeMatrixMultiRemoveRow,
      contextMenuState?.includeMatrixMultiInsertColumnLeft,
      contextMenuState?.includeMatrixMultiInsertColumnRight,
      contextMenuState?.includeMatrixMultiRemoveColumn
    ]
  );

  const selectedOriginalKey = selectedOriginal?.stroke.key ?? null;
  const originalStrokeActions: StripEntry[] = selectedOriginalKey !== null ? [
    { kind: "action", label: "Restore Original Stroke", icon: RiHistoryLine, run: () => { restoreOriginalStroke(selectedOriginalKey); } }
  ] : [];
  const refinementOriginalKey = freehandResultOffer?.originalStroke?.key ?? null;
  const selectionControlsShown = isSelectingTool(toolMode);
  const selectionStrip = ((): StripEntry[] | null => {
    if (!selectionControlsShown || selectedElementIds.size === 0 || freehandResultOffer) return null;
    const commandAction = (label: string, icon: RemixiconComponentType, id: AppMenuCommandId): StripEntry[] =>
      commandRuntime.bindings[id].enabled ? [{ kind: "action", label, icon, run: () => { commandRuntime.runCommand(id, "context-menu"); } }] : [];
    const locked = lockedSelection !== null && sameIds(lockedSelection, selectedElementIds);
    const lock: StripEntry = { kind: "lock", locked, toggle: () => { setLockedSelection(locked ? null : new Set(selectedElementIds)); } };
    const duplicate = commandAction("Duplicate", RiFileCopyLine, APP_MENU_COMMAND_IDS.DUPLICATE);
    const group = commandAction("Group", RiGroup2Line, APP_MENU_COMMAND_IDS.GROUP);
    const ungroup = commandAction("Ungroup", RiGroup2Line, APP_MENU_COMMAND_IDS.UNGROUP);
    const more: StripEntry = { kind: "menu", label: "More", icon: RiMoreLine, items: OBJECT_MENU_MORE_ITEMS };
    if (selectedElementIds.size > 1) {
      return [
        { kind: "menu", label: "Align", icon: RiAlignItemLeftLine, items: ALIGN_ITEMS },
        { kind: "menu", label: "Distribute", icon: RiLayoutColumnLine, items: DISTRIBUTE_ITEMS },
        ...group,
        lock, ...duplicate, more
      ];
    }
    if (!selectedCurve) return [...originalStrokeActions, ...ungroup, lock, ...duplicate, more];
    const pointCount = selectedNodeIndices.size;
    if (pointCount === 0 && !touchNodeSelection) {
      return [
        { kind: "action", label: "Edit Points", icon: RiPenNibLine, run: () => { setTouchNodeSelection(true); } },
        ...(simplifiableCurve ? [{ kind: "action" as const, label: "Simplify", icon: RiMagicLine, run: simplifySelectedPath }] : []),
        ...originalStrokeActions, ...ungroup, lock, ...duplicate, more
      ];
    }
    return [
      ...(pointCount > 0 && selectedNodeActionCapabilities.smooth
        ? [{ kind: "action" as const, label: "Smooth", icon: RiRoundedCorner, run: () => { editSelectedNodes("smooth"); } }]
        : []),
      ...(pointCount === 1 ? commandAction("Corner", RiTriangleLine, APP_MENU_COMMAND_IDS.PATH_POINT_CORNER) : []),
      ...(pointCount === 1 ? commandAction("Split", RiScissorsCutLine, APP_MENU_COMMAND_IDS.PATH_SPLIT) : []),
      ...(selectedNodeActionCapabilities.delete
        ? [{ kind: "action" as const, label: "Delete", icon: RiDeleteBinLine, run: () => { editSelectedNodes("delete"); } }]
        : []),
      { kind: "action", label: "Done", icon: RiCheckLine, run: () => { exitPointEditing(); } }
    ];
  })();
  const [freehandPopupSize, setFreehandPopupSize] = useState({ width: 268, height: 240 });
  const measureFreehandPopup = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const measure = () => { setFreehandPopupSize({ width: element.offsetWidth, height: element.scrollHeight }); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => { observer.disconnect(); };
  }, []);
  const freehandPopupPosition = (() => {
    const viewport = viewportRef.current?.getBoundingClientRect();
    if (!freehandResultOffer || !svgResult || !viewport) return;
    const screen = freehandResultOffer.rawWorldPoints.map((point) => worldToSvgPoint(point, svgResult.viewBox)).map((point) => ({
      x: viewport.left + canvasTransform.translateX + (point.x - svgResult.viewBox.x) * canvasTransform.scale,
      y: viewport.top + canvasTransform.translateY + (point.y - svgResult.viewBox.y) * canvasTransform.scale
    }));
    const stroke = { left: Math.min(...screen.map((p) => p.x)), right: Math.max(...screen.map((p) => p.x)), top: Math.min(...screen.map((p) => p.y)), bottom: Math.max(...screen.map((p) => p.y)) };
    const insets = occupiedInsets();
    return placeFreehandPopup({
      area: {
        left: Math.max(viewport.left, insets.left) + 12,
        top: Math.max(viewport.top, insets.top) + 12,
        right: Math.min(viewport.right, window.innerWidth - insets.right) - 12,
        bottom: Math.min(viewport.bottom, window.innerHeight - insets.bottom) - 12
      },
      stroke,
      size: freehandPopupSize
    });
  })();
  const [selectionControlHeights, setSelectionControlHeights] = useState<ReadonlyMap<number, number>>(new Map());
  const [selectionControlRowWidth, setSelectionControlRowWidth] = useState<number | null>(null);
  const selectionControlObservers = useRef<{ content: MutationObserver; size: ResizeObserver } | null>(null);
  const measureSelectionControl = useCallback((element: HTMLDivElement | null) => {
    selectionControlObservers.current?.content.disconnect();
    selectionControlObservers.current?.size.disconnect();
    selectionControlObservers.current = null;
    if (!element) {
      setSelectionControlRowWidth(null);
      return;
    }
    const contentHeight = () => element.scrollHeight + element.offsetHeight - element.clientHeight;
    const measure = (known: ReadonlyMap<number, number>) => {
      const width = Number.parseFloat(element.style.width);
      const height = contentHeight();
      return known.get(width) === height ? known : new Map(known).set(width, height);
    };
    const measureRow = (known: ReadonlyMap<number, number>) => {
      const placed = element.style.width;
      element.style.width = "max-content";
      const rowWidth = Math.ceil(element.getBoundingClientRect().width);
      const rowHeight = contentHeight();
      element.style.width = placed;
      setSelectionControlRowWidth(rowWidth);
      return known.get(rowWidth) === rowHeight ? known : new Map(known).set(rowWidth, rowHeight);
    };
    const content = new MutationObserver(() => { setSelectionControlHeights(measure(measureRow(new Map()))); });
    content.observe(element, { childList: true, subtree: true, characterData: true });
    const size = new ResizeObserver(() => { setSelectionControlHeights(measure); });
    size.observe(element);
    selectionControlObservers.current = { content, size };
    setSelectionControlHeights(measure(measureRow(new Map())));
  }, []);
  const stripBlockerStrokes = useMemo(() => {
    const strokes = new Map<string, Array<{ x: number; y: number }> | null>();
    if (selectedElementIds.size === 0) return strokes;
    for (const region of hitRegions) {
      const known = strokes.get(region.sourceId);
      const samples = known === null ? null : strokeSamples(region, canvasTransform.scale);
      strokes.set(region.sourceId, samples && known !== null ? [...(known ?? []), ...samples] : null);
    }
    return strokes;
  }, [canvasTransform.scale, hitRegions, selectedElementIds]);
  const pointHoldActionsRef = useRef({ pointTargetAt, startHandleDrag, selectedCurve });
  pointHoldActionsRef.current = { pointTargetAt, startHandleDrag, selectedCurve };
  useEffect(() => {
    if (!pointHold) return;
    const timer = window.setTimeout(() => {
      setPointHold(null);
      const drag = dragRef.current;
      if (drag?.pointerId !== pointHold.pointerId) return;
      const { pointTargetAt, startHandleDrag, selectedCurve } = pointHoldActionsRef.current;
      const target = pointTargetAt(pointHold.world);
      if (!target?.movable) return;
      if (drag.kind === "tool-freehand" && drag.hold) {
        setFreehandDraft(null);
        startHandleDrag(target.handle, drag.pointerId);
        return;
      }
      if (drag.kind !== "element" || drag.lastAppliedTotalDelta.x !== 0 || drag.lastAppliedTotalDelta.y !== 0) return;
      const index = selectedCurve?.handles.findIndex((handle) => handle.id === target.handle.id) ?? -1;
      if (index < 0 || !startHandleDrag(target.handle, drag.pointerId)) return;
      const held = dragRef.current;
      if (held?.kind === "handle") held.fromPenHold = true;
      setSelectedNodeIndices(new Set([index]));
      dispatch({ type: "SET_ACTIVE_HANDLE", handleId: target.handle.id });
    }, pointMoveHoldMs);
    const release = (event: PointerEvent) => { if (event.pointerId === pointHold.pointerId) setPointHold(null); };
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", release, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
    };
  }, [dispatch, pointHold, pointMoveHoldMs, setFreehandDraft]);

  const pointTargetMark = ((): PointTargetMark | null => {
    if (toolMode === "erase" || toolMode === "addBucket") return null;
    const drag = dragRef.current;
    if (isSelectingTool(toolMode)) {
      if (drag?.kind === "handle" && drag.fromPenHold) return { world: drag.lastKnownWorld, state: "move", holdMs: pointMoveHoldMs };
      const holds = drag?.kind === "element" && drag.pointerId === pointHold?.pointerId && drag.lastAppliedTotalDelta.x === 0 && drag.lastAppliedTotalDelta.y === 0;
      return holds && pointHold?.target ? { world: pointHold.target, state: "hold", holdMs: pointMoveHoldMs } : null;
    }
    if (drag?.kind === "handle") return { world: drag.lastKnownWorld, state: "move", holdMs: pointMoveHoldMs };
    if (drag?.kind === "tool-freehand" && drag.hold && pointHold?.target) return { world: pointHold.target, state: "hold", holdMs: pointMoveHoldMs };
    const target = toolCursorWorld ? pointTargetAt(toolCursorWorld) : null;
    return target ? { world: target.handle.world, state: "attach", holdMs: pointMoveHoldMs } : null;
  })();

  const selectionPopupStyle = (() => {
    const viewport = viewportRef.current?.getBoundingClientRect();
    const insets = occupiedInsets();
    const leftEdge = Math.max((viewport?.left ?? 0), insets.left) + 8;
    const rightEdge = Math.min((viewport?.right ?? window.innerWidth), window.innerWidth - insets.right) - 8;
    const topEdge = Math.max((viewport?.top ?? 0), insets.top) + 8;
    const bottomEdge = Math.min((viewport?.bottom ?? window.innerHeight), window.innerHeight - insets.bottom) - 8;
    const width = Math.max(0, Math.min(selectionControlRowWidth ?? 300, Math.floor(rightEdge - leftEdge)));
    const bounds = [...selectedElementIds].flatMap((id) => {
      const box = sourceBoundsSvg.get(id) ?? scopeOverlay.boundsByScopeId.get(id);
      return box ? [box] : [];
    });
    if (!viewport || !svgResult || bounds.length === 0) return { left: leftEdge, top: topEdge, width, maxHeight: Math.max(0, bottomEdge - topEdge) };
    const toClientX = (x: number) => viewport.left + canvasTransform.translateX + (x - svgResult.viewBox.x) * canvasTransform.scale;
    const toClientY = (y: number) => viewport.top + canvasTransform.translateY + (y - svgResult.viewBox.y) * canvasTransform.scale;
    const box = {
      left: toClientX(Math.min(...bounds.map((item) => item.minX))) - 8, right: toClientX(Math.max(...bounds.map((item) => item.maxX))) + 8,
      top: toClientY(Math.min(...bounds.map((item) => item.minY))) - 8 - ROTATE_HANDLE_OFFSET_PX - 12, bottom: toClientY(Math.max(...bounds.map((item) => item.maxY))) + 8
    };
    const blockers = (selected: boolean): StripBlocker[] => [...sourceBoundsSvg].flatMap(([id, item]) => {
      if (selectedElementIds.has(id) !== selected || !stripBlockerStrokes.has(id)) return [];
      return [{
        bounds: { left: toClientX(item.minX), right: toClientX(item.maxX), top: toClientY(item.minY), bottom: toClientY(item.maxY) },
        stroke: stripBlockerStrokes.get(id)?.map((point) => ({ x: toClientX(point.x), y: toClientY(point.y) })) ?? null
      }];
    });
    const others = blockers(false);
    const own = blockers(true);
    const anyHeight: number = selectionControlHeights.values().next().value ?? 112;
    const area = { left: leftEdge, top: topEdge, right: rightEdge, bottom: bottomEdge };
    const place = (subject: typeof box, blockers: readonly StripBlocker[]) => placeSelectionStrip({
      area, subject, blockers, width,
      heightAt: (controlWidth) => Math.min(selectionControlHeights.get(controlWidth) ?? anyHeight, Math.max(0, bottomEdge - topEdge))
    });
    const over = (blockers: readonly StripBlocker[]) =>
      place({ left: box.left, right: box.right, top: topEdge, bottom: topEdge }, blockers) ??
      place({ left: box.left, right: box.right, top: bottomEdge, bottom: bottomEdge }, blockers);
    return place(box, others) ?? over([...others, ...own]) ?? place(box, []) ?? over(own) ??
      { left: leftEdge, top: topEdge, width, maxHeight: Math.max(0, bottomEdge - topEdge) };
  })();

  const scopeBoundsRef = useRef(scopeOverlay.boundsByScopeId);
  scopeBoundsRef.current = scopeOverlay.boundsByScopeId;
  useEffect(() => {
    let frame = 0;
    const keepSubjectClear = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const viewport = viewportRef.current?.getBoundingClientRect();
        const svg = svgResultRef.current;
        const bounds = [...selectedElementIdsRef.current].flatMap((id) => {
          const box = sourceBoundsSvgRef.current.get(id) ?? scopeBoundsRef.current.get(id);
          return box ? [box] : [];
        });
        if (!viewport || !svg || bounds.length === 0) return;
        const transform = canvasTransformRef.current;
        const insets = occupiedInsets();
        const toClientX = (x: number) => viewport.left + transform.translateX + (x - svg.viewBox.x) * transform.scale;
        const toClientY = (y: number) => viewport.top + transform.translateY + (y - svg.viewBox.y) * transform.scale;
        const shift = (low: number, high: number, min: number, max: number) =>
          high - low > max - min ? (min + max - low - high) / 2 : low < min ? min - low : high > max ? max - high : 0;
        const dx = shift(toClientX(Math.min(...bounds.map((box) => box.minX))), toClientX(Math.max(...bounds.map((box) => box.maxX))),
          Math.max(viewport.left, insets.left) + 8, Math.min(viewport.right, window.innerWidth - insets.right) - 8);
        const dy = shift(toClientY(Math.min(...bounds.map((box) => box.minY))), toClientY(Math.max(...bounds.map((box) => box.maxY))),
          Math.max(viewport.top, insets.top) + 8, Math.min(viewport.bottom, window.innerHeight - insets.bottom) - 8);
        if (dx === 0 && dy === 0) return;
        navigateCanvas({ ...transform, translateX: transform.translateX + dx, translateY: transform.translateY + dy });
      });
    };
    window.addEventListener(OCCUPIED_INSETS_EVENT, keepSubjectClear);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener(OCCUPIED_INSETS_EVENT, keepSubjectClear);
    };
  }, [navigateCanvas]);

  return (
    <>
      <CanvasPanelView
        viewReady={viewReady}
        prefersNonBlinkingTextInsertionIndicator={prefersNonBlinkingTextInsertionIndicator}
        showRulers={showRulers}
        viewportSize={viewportSize}
        topRulerRef={topRulerRef}
        leftRulerRef={leftRulerRef}
        onTopRulerPointerDown={onTopRulerPointerDown}
        onLeftRulerPointerDown={onLeftRulerPointerDown}
        onCanvasContextMenu={onCanvasContextMenu}
        rulers={rulers}
        LEFT_RULER_DRAG_SOURCE_WIDTH_PX={LEFT_RULER_DRAG_SOURCE_WIDTH_PX}
        toolMode={toolMode}
        viewportRef={viewportRef}
        onViewportKeyDown={onViewportKeyDown}
        onViewportCopy={onViewportCopy}
        onViewportCut={onViewportCut}
        onViewportPaste={onViewportPaste}
        onViewportDragOver={onViewportDragOver}
        onViewportDrop={onViewportDrop}
        onBackgroundClick={handleBackgroundClick}
        onViewportPointerDown={(event) => {
          const current = useEditorStore.getState();
          if (current.activeDocumentId === freehandResultOffer?.documentId && current.sourceRevision === freehandResultOffer.sourceRevision &&
            toolMode === "addFreehand" && event.button === 0 && event.target === event.currentTarget) {
            dismissFreehandOffer();
            const settled = useEditorStore.getState();
            pendingPreviewGestureRef.current = { origin: "viewport", event, element: event.currentTarget, events: [], ended: false, cancelled: false,
              source: settled.source, revision: settled.sourceRevision, documentId: settled.activeDocumentId, tool: "addFreehand" };
            event.preventDefault(); event.stopPropagation(); return;
          }
          if (isSelectingTool(toolMode) && heldSelection && event.target === event.currentTarget && event.pointerType !== "touch") {
            event.preventDefault();
            setSelectedNodeIndices(new Set());
            return;
          }
          onViewportPointerDown(event);
        }}
        onViewportPointerDownCapture={onViewportPointerDownCapture}
        onViewportClickCapture={onViewportClickCapture}
        onViewportPointerUp={onViewportPointerUp}
        svgResult={svgResult}
        noActiveFigure={snapshot.figures.length > 0 && snapshot.activeFigureId == null}
        assistantLockReason={assistantLockReason}
        snapshot={snapshot}
        svgModel={svgModel}
        svgLayerHostRef={svgLayerHostRef}
        canvasTransform={canvasTransform}
        showTransparencyGrid={showTransparencyGrid}
        showDocumentBounds={showDocumentBounds}
        svgDiffHints={svgDiffHints}
        forceSvgReplaceAll={forceSvgReplaceAll}
        onSvgPatchFallback={onSvgPatchFallback}
        repeatPreviewModel={repeatPreviewModel}
        interactionSvgRef={interactionSvgRef}
        onInteractionPointerDown={onInteractionPointerDown}
        onInteractionPointerDownCapture={startEraser}
        onInteractionPointerUp={onInteractionPointerUp}
        onInteractionLostPointerCapture={onInteractionLostPointerCapture}
        onInteractionPointerMove={onPointEditingPointerMove}
        onInteractionPointerEnter={onInteractionPointerEnter}
        onInteractionPointerLeave={onInteractionPointerLeave}
        gridLines={gridLines}
        gridOpacity={gridOpacity}
        gridMinorStrokeWidth={gridMinorStrokeWidth}
        gridMajorStrokeWidth={gridMajorStrokeWidth}
        gridAxisStrokeWidth={gridAxisStrokeWidth}
        visibleRanges={visibleRanges}
        showGuides={showGuides}
        renderedGuides={renderedGuides}
        guideStrokeWidth={guideStrokeWidth}
        guideHitStrokeWidth={guideHitStrokeWidth}
        onGuidePointerDown={onGuidePointerDown}
        snapLines={snapLines}
        snapSourceNames={snapSourceNames}
        snapStrokeWidth={snapStrokeWidth}
        snapCrossSize={snapCrossSize}
        toolPreview={toolPreview}
        handleStrokeWidth={handleStrokeWidth}
        previewArrowPoints={previewArrowPoints}
        hitRegions={hitRegions}
        hoveredElementId={heldSelection && hoveredElementId && !heldSelection.has(hoveredElementId) ? null : hoveredElementId}
        selectedElementIds={selectedElementIds}
        editableTextRegionKeys={editableTextRegionKeys}
        draggableSourceIds={draggableSourceIds}
        hitRegionCursorByTargetId={pendingNodePositionHitRegionCursorByTargetId}
        onElementPointerDown={(event, sourceId, region) => {
          if (toolMode === "erase" || lockedElementIds.has(sourceId)) { event.preventDefault(); event.stopPropagation(); return; }
          if (heldSelection && !heldSelection.has(sourceId)) { event.stopPropagation(); return; }
          setSelectedNodeIndices(new Set());
          dispatch({ type: "SET_ACTIVE_HANDLE", handleId: null });
          pressElement(event, sourceId, region);
        }}
        onElementContextMenu={(event, sourceId, region, handleId) => {
          const handle = handleId ? snapshot.editHandles.find((candidate) => candidate.id === handleId) : null;
          if (selectedNodeIndices.size > 1) { event.preventDefault(); event.stopPropagation(); return; }
          if (handle?.kind === "path-control" || handle?.kind === "path-bend") {
            event.preventDefault(); event.stopPropagation(); dispatch({ type: "SET_ACTIVE_HANDLE", handleId: handle.id }); return;
          }
          onElementContextMenu(event, sourceId, region, handleId);
        }}
        onElementDoubleClick={onElementDoubleClick}
        onHoverChange={(id: string | null) => { dispatch({ type: "SET_HOVERED_ELEMENT", id }); }}
        nodePositionLinks={nodePositionLinks}
        marqueeBounds={marqueeBounds}
        marqueeShape={marqueeDraft?.shape ?? "rectangle"}
        marqueePoints={marqueeDraft && svgResult ? marqueeDraft.points.map((point) => worldToSvgPoint(point, svgResult.viewBox)) : []}
        selectionBoxes={selectionBoxes}
        adornmentHighlightBoxes={adornmentHighlightBoxes}
        selectedAdornmentConnectors={selectedAdornmentConnectors}
        selectionStrokeWidth={selectionStrokeWidth}
        textSelectionOverlay={textSelectionOverlay}
        selectionDragStrokeWidth={selectionDragStrokeWidth}
        matrixSelectionSourceIds={matrixSelectionSourceIds}
        curveControlLines={curveControlLines.filter((line) => snapshot.editHandles.some((handle) => contextualControlHandleIds.has(handle.id) &&
          (Math.hypot(handle.world.x - line.from.x, handle.world.y - line.from.y) < 0.01 || Math.hypot(handle.world.x - line.to.x, handle.world.y - line.to.y) < 0.01)))}
        curveControlStrokeWidth={curveControlStrokeWidth}
        nodeAnchorOverlay={pendingNodePositionAnchorOverlay ?? nodeAnchorOverlay}
        onNodeAnchorPointerDown={pendingNodePositionTargetPick ? handleNodeAnchorPointerDown : undefined}
        onNodeAnchorClick={pendingNodePositionTargetPick ? handleNodeAnchorClick : undefined}
        onNodeAnchorHoverChange={
          pendingNodePositionTargetPick
            ? setPendingNodePositionAnchorHoverSourceId
            : undefined
        }
        nodePositionTargetTooltip={nodePositionTargetTooltip}
        handleHalfSize={handleHalfSize}
        pointTargetMark={pointTargetMark && svgResult ? { ...pointTargetMark, point: worldToSvgPoint(pointTargetMark.world, svgResult.viewBox) } : null}
        freehandRawPoints={freehandResultOffer && svgResult ? freehandResultOffer.rawWorldPoints.map((point) => worldToSvgPoint(point, svgResult.viewBox)) : []}
        freehandFitPoints={freehandResultOffer && svgResult && snapshot.source === source ? snapshot.editHandles.filter((handle) =>
          handle.sourceRef.sourceSpan.from >= freehandResultOffer.from && handle.sourceRef.sourceSpan.to <= freehandResultOffer.from + freehandResultOffer.interpretation.source.length &&
          (handle.kind === "path-point" || handle.kind === "node-position")).map((handle) => worldToSvgPoint(handle.world, svgResult.viewBox)) : []}
        hoveredHandleId={hoveredHandleId}
        onHandleHover={setHoveredHandleId}
        selectedNodeHandleIds={new Set(snapshot.editHandles.filter((handle) => handle.kind === "path-point" && handle.sourceRef.sourceId === selectedCurve?.path.sourceRef.sourceId)
          .sort((left, right) => left.sourceRef.sourceSpan.from - right.sourceRef.sourceSpan.from)
          .filter((_, index) => selectedNodeIndices.has(index)).map((handle) => handle.id))}
        handleDisplays={handleDisplays.filter((display) => display.kind !== "move-handle" || contextualControlHandleIds.has(display.handle.id) || (display.handle.kind !== "path-control" && display.handle.kind !== "path-bend"))}
        onHandlePointerDown={handleCurveNodePointerDown}
        onResizeHandlePointerDown={(event, sourceId, role, cursor) => {
          if (lockedElementIds.has(sourceId)) { event.preventDefault(); event.stopPropagation(); return; }
          onResizeHandlePointerDown(event, sourceId, role, cursor);
        }}
        onGroupScaleHandlePointerDown={handleGroupScalePointerDown}
        onShearHandlePointerDown={handleShearPointerDown}
        onGroupRotateHandlePointerDown={handleGroupRotatePointerDown}
        transformPreview={transformPreview && svgResult ? transformPreview.map((point) => worldToSvgPoint(point, svgResult.viewBox)) : null}
        onRotateHandlePointerDown={(event, sourceId, centerWorld, centerPivotWorld, cursor) => {
          if (lockedElementIds.has(sourceId)) { event.preventDefault(); event.stopPropagation(); return; }
          onRotateHandlePointerDown(event, sourceId, centerWorld, centerPivotWorld, cursor);
        }}
        platform={platform}
        pointerPosition={pointerPosition}
        contextMenuState={contextMenuState}
        commandRuntimeBindings={commandRuntime.bindings}
        contextMenuDefinition={contextMenuDefinition}
        onContextMenuClose={() => { setContextMenuState(null); }}
        onContextMenuCommandRun={(commandId: AppMenuCommandId, origin: CommandOrigin) => {
          commandRuntime.runCommand(commandId, origin);
          setContextMenuState(null);
        }}
        dragTooltip={dragTooltip}
        dragTooltipBoundary={dragTooltipBoundaryRef.current}
        warning={warning ?? unreadableStrokeWarning}
        copyWarningToClipboard={copyWarningToClipboard}
        onWarningBarKeyDown={onWarningBarKeyDown}
        textEditingSession={textEditingSession}
        textEditPopup={textEditPopup}
        textEditPopupHeight={textEditPopupHeight}
        textEditPopupRef={textEditPopupRef}
        textEditTextareaSizing={textEditTextareaSizing}
        textEditTextareaRef={textEditTextareaRef}
        textEditCaretOverlay={textEditCaretOverlay}
        hideNativeTextEditCaret={hideNativeTextEditCaret}
        onTextEditPopupPointerDown={handleTextEditPopupPointerDown}
        onTextEditTextareaSelect={handleTextEditTextareaSelect}
        onTextEditTextareaCopy={stopTextEditTextareaClipboardPropagation}
        onTextEditTextareaCut={stopTextEditTextareaClipboardPropagation}
        onTextEditTextareaPaste={handleTextEditTextareaPaste}
        onTextEditTextareaDrop={handleTextEditTextareaDrop}
        onTextEditTextareaKeyDown={handleTextEditTextareaKeyDown}
        showDevPanel={false}
        snapDebugRect={snapDebugRect}
        onSnapDebugMovePointerDown={onSnapDebugMovePointerDown}
        snapDebug={snapDebug}
        onSnapDebugResizePointerDown={onSnapDebugResizePointerDown}
        magnifierState={magnifierState}
        RULER_SIZE={RULER_SIZE}
      />
      {selectionStrip ? (
        <SelectionStrip entries={selectionStrip} bindings={commandRuntime.bindings} onCommandRun={commandRuntime.runCommand}
          measureRef={measureSelectionControl} style={selectionPopupStyle} />
      ) : null}
      {freehandResultOffer ? (
        <div ref={measureFreehandPopup} style={freehandPopupPosition} className={freehandPopupCss.popup}
          role="dialog" aria-label="Curve refinement" onPointerDown={(event) => { event.stopPropagation(); }}>
          <strong>Curve refinement</strong>
          <ExactRange label="Smoothing" min={0} max={1} step={0.01} value={freehandResultOffer.smoothing}
            onChange={(value) => { updateFreehandPreview(freehandResultOffer.toleranceUnits, value); }} />
          <ExactRange label="Simplification" min={0.01} max={2} step={0.01} value={freehandResultOffer.toleranceUnits}
            onChange={(value) => { updateFreehandPreview(value, freehandResultOffer.smoothing); }} />
          <div className={freehandPopupCss.actions}>
            <button type="button" disabled={!simplerRefinement} onClick={simplifyRefinementAgain}>Simplify again</button>
            <button type="button" onClick={() => { applyFreehandSuggestion(); }}>Accept</button>
            <button type="button" onClick={dismissFreehandOffer}>Cancel</button>
            {refinementOriginalKey !== null ? <button type="button" onClick={() => { dismissFreehandOffer(); restoreOriginalStroke(refinementOriginalKey); }}>Restore original</button> : null}
          </div>
        </div>
      ) : null}
      {equationModalTarget ? (
        <Suspense fallback={null}>
          <EquationModal
            mode="edit"
            initialLatex={equationModalTarget.latex}
            onClose={() => { setEquationModalTarget(null); }}
            onConfirm={(latex) => {
              dispatch({
                type: "APPLY_EDIT_ACTION",
                action: {
                  kind: "updateNodeText",
                  elementId: equationModalTarget.sourceId,
                  text: formatEquationText(latex, equationModalTarget.delimiter)
                }
              });
              setEquationModalTarget(null);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
});
