import { useCallback, useEffect, useState, type MouseEvent as ReactMouseEvent, type MutableRefObject, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { viewportPoint, clientPoint as makeClientPoint, worldPoint, pt, px } from "tikz-editor/coords/index";
import { buildSnapContext, resolveSnapSettings, snapToolPointer, type SnapGuideInput, type SnapLine, type SnapSettingsPatch } from "tikz-editor/edit/snapping";
import type { EditHandle, NodeAnchorTarget } from "tikz-editor/semantic/types";
import type { PointTarget } from "./point-target";
import type { ClientPoint, WorldBounds, WorldPoint } from "../coords/types";
import type { CanvasTransform, ToolMode } from "../../store/types";
import { resolveEndpointAnchorSnap } from "./endpoint-anchor-snap";
import { arcThroughThree, circleOnDiameter, circleThroughThree, clientToWorldPoint, distanceSquared } from "./geometry";
import { useSettingsStore } from "../../settings/useSettingsStore";
import { activeSnapRules } from "../../settings/types";
import type { EditAction, ElementTemplate } from "tikz-editor/edit/actions";
import { createPathToolDraft, pathToolCloseRadiusWorld, pathToolCurrentPoint, pathToolShouldClose } from "./path-tool";
import { resolvePathEndpointSnap } from "./path-endpoint-snap";
import { resolveLabelHostSnap } from "./label-host-snap";
import { DEFAULT_NODE_TEXT } from "tikz-editor/edit/element-templates";
import { createFreehandToolDraft } from "./freehand-tool";
import { isToolCreateMode } from "../tool-config";
import { continueArcSweep, formatTooltipCoordinateRows, nodeAnchorTargetLabel, withSnapTarget } from "./interaction-helpers";
import { arcTargetLines, arcToolRules, resolveArcToolPoint } from "./arc-tool";
import type { MatrixCellAnchorHint } from "./endpoint-anchor-snap";
import type {
  ArcDraft,
  TapConstruction,
  TapDraft,
  ApplyActionFeedback,
  ApplyActionWithFeedbackFn,
  CanvasDispatch,
  CanvasEditParseOptions,
  CanvasSnapshot,
  DragState,
  DragTooltipState,
  FreehandToolDraft,
  MagnifierState,
  NodeAnchorOverlayState,
  PathToolDraft,
  PendingAddedSelection,
  PendingBezier,
  PendingTouchViewport,
  SnapDebugLogInput,
  StateSetter,
  ValueSetter
} from "./types";

export type UseCanvasToolInteractionsArgs = {
  viewportRef: RefObject<HTMLDivElement | null>;
  toolMode: ToolMode;
  closeTextEditingSession: () => void;
  startMarqueeSelection: (pointerId: number, clientPoint: ClientPoint, additiveSelection: boolean) => boolean;
  pendingTouchViewportRef: MutableRefObject<PendingTouchViewport | null>;
  selectionLocked: boolean;
  suppressNextBackgroundClickRef: MutableRefObject<boolean>;
  svgResult: CanvasSnapshot["svg"];
  setDragState: ValueSetter<DragState | null>;
  canvasTransform: CanvasTransform;
  interactionSvgRef: RefObject<SVGSVGElement | null>;
  pendingBezier: PendingBezier | null;
  arcDraft: ArcDraft | null;
  setArcDraft: StateSetter<ArcDraft | null>;
  tapDraft: TapDraft | null;
  setTapDraft: StateSetter<TapDraft | null>;
  snapshot: CanvasSnapshot;
  source: string;
  setWarning: StateSetter<string | null>;
  setSnapLines: StateSetter<SnapLine[]>;
  setDragTooltip: StateSetter<DragTooltipState | null>;
  logSnapDebug: (input: SnapDebugLogInput) => void;
  snapGuideInput: SnapGuideInput;
  snapSettingsPatch: SnapSettingsPatch;
  viewportWorldBounds: WorldBounds | null;
  nodeAnchorTargets: readonly NodeAnchorTarget[];
  matrixCellAnchorHints: readonly MatrixCellAnchorHint[];
  toolCursorWorld: WorldPoint | null;
  setToolCursorWorld: StateSetter<WorldPoint | null>;
  setPathDraft: StateSetter<PathToolDraft | null>;
  setPathSegmentDraft: StateSetter<Extract<DragState, { kind: "tool-path-segment" }> | null>;
  setToolDraft: StateSetter<Extract<DragState, { kind: "tool-create" }> | null>;
  setBezierBendDraft: StateSetter<Extract<DragState, { kind: "tool-bezier-bend" }> | null>;
  setPendingBezier: StateSetter<PendingBezier | null>;
  setNodeAnchorOverlay: StateSetter<NodeAnchorOverlayState | null>;
  setFreehandDraft: StateSetter<FreehandToolDraft | null>;
  setMagnifierState: StateSetter<MagnifierState | null>;
  setDragCursorLock: StateSetter<string | null>;
  pointTargetAt: (world: WorldPoint) => PointTarget | null;
  fingerHeld: () => boolean;
  beginPointMove: (handle: EditHandle, pointerId: number) => boolean;
  armPointHold: (hold: { pointerId: number; world: WorldPoint; target: WorldPoint | null }) => void;
  magnifierState: MagnifierState | null;
  pathDraftRef: MutableRefObject<PathToolDraft | null>;
  finalizePathDraft: (closed: boolean) => void;
  queueSelectionForAddedElement: (preferredWorld: WorldPoint, preferredSourceId?: string, editText?: boolean) => void;
  applyActionWithFeedback: ApplyActionWithFeedbackFn;
  placeTextInEdit: (action: EditAction, at: WorldPoint) => ApplyActionFeedback;
  discardUntypedText: () => boolean;
  removeEmptiedText: () => boolean;
  textInEdit: boolean;
  pendingAddedSelectionRef: MutableRefObject<PendingAddedSelection | null>;
  dispatch: CanvasDispatch;
  selectedAddMatrixRows: number;
  selectedAddMatrixColumns: number;
  creationStrokeColor: string;
  creationFillColor: string;
  pathDraft: PathToolDraft | null;
  pathSegmentDraft: Extract<DragState, { kind: "tool-path-segment" }> | null;
  dragRef: MutableRefObject<DragState | null>;
  toolDraft: Extract<DragState, { kind: "tool-create" }> | null;
  bezierBendDraft: Extract<DragState, { kind: "tool-bezier-bend" }> | null;
  freehandDraft: FreehandToolDraft | null;
  parseOptions: CanvasEditParseOptions;
};

function objectSnapping(snapSettingsPatch: SnapSettingsPatch, event: { ctrlKey: boolean; metaKey: boolean }): boolean {
  return snapSettingsPatch.objects?.enabled === true && !event.ctrlKey && !event.metaKey;
}

export function useCanvasToolInteractions(args: UseCanvasToolInteractionsArgs) {
  const {
    viewportRef,
    toolMode,
    closeTextEditingSession,
    startMarqueeSelection,
    pendingTouchViewportRef,
    selectionLocked,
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
    beginPointMove,
    armPointHold,
    magnifierState,
    pathDraftRef,
    finalizePathDraft,
    queueSelectionForAddedElement,
    applyActionWithFeedback,
    pendingAddedSelectionRef,
    dispatch,
    selectedAddMatrixRows,
    selectedAddMatrixColumns,
    creationStrokeColor,
    creationFillColor,
    pathDraft,
    pathSegmentDraft,
    dragRef,
    toolDraft,
    bezierBendDraft,
    freehandDraft,
    parseOptions,
    placeTextInEdit,
    discardUntypedText,
    removeEmptiedText,
    textInEdit
  } = args;
  const [deferredTextPress, setDeferredTextPress] = useState<{ world: WorldPoint; ctrlKey: boolean; metaKey: boolean } | null>(null);
  const labelHostAt = useCallback(
    (event: { ctrlKey: boolean; metaKey: boolean }, world: WorldPoint) =>
      toolMode === "addNode" && objectSnapping(snapSettingsPatch, event) && snapshot.source === source
        ? resolveLabelHostSnap({ pointerWorld: world, zoom: canvasTransform.scale, editHandles: snapshot.editHandles, source, parseOptions })
        : null,
    [canvasTransform.scale, parseOptions, snapSettingsPatch, snapshot.editHandles, snapshot.source, source, toolMode]
  );
  const finalizePendingTouchViewportTap = useCallback(
    (pointerId: number) => {
      const pending = pendingTouchViewportRef.current;
      if (pending?.pointerId !== pointerId) return false;
      clearTimeout(pending.timer);
      pendingTouchViewportRef.current = null;
      if (!pending.additiveSelection && !selectionLocked) {
        dispatch({ type: "CLEAR_SELECTION" });
      }
      return true;
    },
    [dispatch, pendingTouchViewportRef, selectionLocked]
  );

  useEffect(() => {
    function onWorldPointerMove(event: PointerEvent) {
      const pending = pendingTouchViewportRef.current;
      if (pending?.pointerId !== event.pointerId) return;
      const clientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
      const dx = clientPoint.x - pending.startClient.x;
      const dy = clientPoint.y - pending.startClient.y;
      if (dx * dx + dy * dy > 16) {
        clearTimeout(pending.timer);
        pendingTouchViewportRef.current = null;
        setDragState({
          kind: "pan",
          pointerId: pending.pointerId,
          startClient: pending.startClient,
          startTransform: pending.startTransform
        });
      }
    }

    function onWorldPointerUp(event: PointerEvent) {
      finalizePendingTouchViewportTap(event.pointerId);
    }

    window.addEventListener("pointermove", onWorldPointerMove);
    window.addEventListener("pointerup", onWorldPointerUp);
    window.addEventListener("pointercancel", onWorldPointerUp);
    return () => {
      window.removeEventListener("pointermove", onWorldPointerMove);
      window.removeEventListener("pointerup", onWorldPointerUp);
      window.removeEventListener("pointercancel", onWorldPointerUp);
      const pending = pendingTouchViewportRef.current;
      if (pending) {
        clearTimeout(pending.timer);
        pendingTouchViewportRef.current = null;
      }
    };
  }, [finalizePendingTouchViewportTap, pendingTouchViewportRef, setDragState]);

  const updateInitialPlacementTooltip = useCallback(
    (event: Pick<ReactPointerEvent<SVGSVGElement>, "clientX" | "clientY">, point: WorldPoint | null) => {
      const canShow =
        point != null &&
        !toolDraft &&
        !bezierBendDraft &&
        !pathSegmentDraft &&
        !pathDraft &&
        !pendingBezier &&
        !freehandDraft &&
        (toolMode === "addNode" ||
          toolMode === "addPoint" ||
          toolMode === "addImage" ||
          toolMode === "addMatrix" ||
          (isToolCreateMode(toolMode) && toolMode !== "addFreehand"));

      if (!canShow) {
        setDragTooltip(null);
        return;
      }

      setDragTooltip({
        kind: "tool-create",
        anchor: makeClientPoint(px(event.clientX), px(event.clientY)),
        rows: formatTooltipCoordinateRows(point, snapSettingsPatch.latticeTransform)
      });
    },
    [bezierBendDraft, freehandDraft, pathDraft, pathSegmentDraft, pendingBezier, setDragTooltip, snapSettingsPatch.latticeTransform, toolDraft, toolMode]
  );

  const onBackgroundClick = useCallback(
    (event: ReactMouseEvent<HTMLDivElement | SVGSVGElement>) => {
      if (suppressNextBackgroundClickRef.current) {
        suppressNextBackgroundClickRef.current = false;
        return;
      }
      if ((toolMode !== "select" && toolMode !== "lasso") || event.target !== event.currentTarget) {
        return;
      }
      if (event.shiftKey || event.ctrlKey || event.metaKey) {
        return;
      }
      dispatch({ type: "CLEAR_SELECTION" });
    },
    [dispatch, suppressNextBackgroundClickRef, toolMode]
  );

  const toolSnapContextNow = useCallback(
    () =>
      snapshot.scene
        ? buildSnapContext({
            sceneElements: snapshot.scene.elements,
            selectedSourceIds: [],
            guides: snapGuideInput,
            settings: snapSettingsPatch,
            zoom: canvasTransform.scale,
            viewportWorld: viewportWorldBounds
          })
        : null,
    [canvasTransform.scale, snapGuideInput, snapSettingsPatch, snapshot.scene, viewportWorldBounds]
  );

  const placeTapObject = useCallback(
    (
      world: WorldPoint,
      modifiers: { ctrlKey: boolean; metaKey: boolean },
      toolSnapContext: ReturnType<typeof toolSnapContextNow>,
      previewWorld: WorldPoint | null
    ): boolean => {
      setDragTooltip(null);
      const bypassSnap = modifiers.ctrlKey || modifiers.metaKey;
      const snapResult = toolSnapContext
          ? snapToolPointer({
              context: toolSnapContext,
              pointer: world,
              kind: "node",
              modifiers: { ctrlOrMeta: bypassSnap }
            })
          : { snappedPoint: world, offset: undefined, lines: [] as SnapLine[] };
      const snapSettings = resolveSnapSettings(snapSettingsPatch);
      const previewToleranceWorld = snapSettings.thresholdPx / Math.max(canvasTransform.scale, 1e-6);
      const previewMatchesClick =
        !bypassSnap &&
        previewWorld != null &&
        distanceSquared(world, previewWorld) <= previewToleranceWorld * previewToleranceWorld;
      const labelHost = toolMode === "addNode" ? labelHostAt(modifiers, world) : null;
      const nodeAt = labelHost?.world ?? (previewMatchesClick ? previewWorld : snapResult.snappedPoint ?? world);
      const imageFileName = toolMode === "addImage" ? window.prompt("Image path relative to this document:") : null;
      if (toolMode === "addImage" && !imageFileName) return false;
      if (imageFileName && (!/^[A-Za-z0-9_./ -]+\.(?:png|jpe?g|svg)$/iu.test(imageFileName.trim()) || imageFileName.includes("..") || imageFileName.startsWith("/"))) {
        setWarning("Image path must name a relative PNG, JPEG, or SVG file.");
        return false;
      }
      setSnapLines(snapResult.lines);
      logSnapDebug({
        phase: "tool-add-node",
        snapshotMatchesSource: true,
        dragKind: null,
        context: toolSnapContext,
        rawPoint: world,
        snappedPoint: nodeAt,
        offset: snapResult.offset,
        lines: snapResult.lines
      });
      const action: EditAction = labelHost ? {
        kind: "addPathAttachedNode",
        elementId: labelHost.sourceId,
        point: nodeAt,
        text: DEFAULT_NODE_TEXT,
        textColor: creationStrokeColor
      } : {
        kind: "addElement",
        template: toolMode === "addMatrix"
          ? {
              kind: "matrix",
              rows: selectedAddMatrixRows,
              columns: selectedAddMatrixColumns,
              matrixKind: "nodes"
            }
          : toolMode === "addPoint"
            ? { kind: "filledCircle", edge: worldPoint(pt(nodeAt.x + 1), pt(nodeAt.y)) }
            : toolMode === "addImage"
              ? { kind: "image", fileName: imageFileName! }
            : { kind: "node", textColor: creationStrokeColor },
        at: nodeAt
      };
      if (toolMode === "addPoint" || toolMode === "addImage") queueSelectionForAddedElement(nodeAt);
      const ok = toolMode === "addNode" ? placeTextInEdit(action, nodeAt) : applyActionWithFeedback(action);
      if (!ok.sourceChanged) {
        pendingAddedSelectionRef.current = null;
        return false;
      }
      setToolDraft(null);
      setToolCursorWorld(null);
      setSnapLines([]);
      return true;
    },
    [
      applyActionWithFeedback,
      canvasTransform.scale,
      creationStrokeColor,
      labelHostAt,
      logSnapDebug,
      pendingAddedSelectionRef,
      placeTextInEdit,
      queueSelectionForAddedElement,
      selectedAddMatrixColumns,
      selectedAddMatrixRows,
      setDragTooltip,
      setSnapLines,
      setToolCursorWorld,
      setToolDraft,
      setWarning,
      snapSettingsPatch,
      toolMode
    ]
  );

  useEffect(() => {
    if (!deferredTextPress || snapshot.source !== source || removeEmptiedText()) return;
    setDeferredTextPress(null);
    if (toolMode === "addNode") placeTapObject(deferredTextPress.world, deferredTextPress, toolSnapContextNow(), null);
  }, [deferredTextPress, placeTapObject, removeEmptiedText, snapshot.source, source, toolMode, toolSnapContextNow]);

  const textToolQuiet = toolMode === "addNode" && textInEdit;
  useEffect(() => {
    if (!textToolQuiet) return;
    setNodeAnchorOverlay(null);
    setToolCursorWorld(null);
    setSnapLines([]);
    setDragTooltip(null);
  }, [setDragTooltip, setNodeAnchorOverlay, setSnapLines, setToolCursorWorld, textToolQuiet]);

  const onInteractionPointerDown = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      viewportRef.current?.focus({ preventScroll: true });
      closeTextEditingSession();
      const additiveSelection = event.shiftKey || event.ctrlKey || event.metaKey;

      if (!svgResult) return;

      if (toolMode === "magnify" && event.button === 0) {
        setNodeAnchorOverlay(null);
        setToolCursorWorld(null);
        setSnapLines([]);
        setDragTooltip(null);
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
        }
        const viewport = viewportRef.current;
        if (!viewport) {
          return;
        }
        const rect = viewport.getBoundingClientRect();
        const clientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
        setMagnifierState({
          pointerId: event.pointerId,
          center: viewportPoint(px(clientPoint.x - rect.left), px(clientPoint.y - rect.top))
        });
        setDragCursorLock("none");
        event.preventDefault();
        return;
      }

      const canPan = event.button === 1 || (event.button === 0 && event.altKey) ||
        (event.pointerType === "touch" && toolMode !== "select" && toolMode !== "lasso");
      if (canPan) {
        const clientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
        setDragState({
          kind: "pan",
          pointerId: event.pointerId,
          startClient: clientPoint,
          startTransform: canvasTransform
        });
        event.preventDefault();
        return;
      }

      if (event.button === 0 && toolMode !== "select" && toolMode !== "lasso" && toolMode !== "erase") {
        const clientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
        const world = clientToWorldPoint(clientPoint, interactionSvgRef.current, svgResult.viewBox);
        if (!world) {
          return;
        }
        if (toolMode === "addBucket") {
          setToolCursorWorld(null);
          setNodeAnchorOverlay(null);
          setSnapLines([]);
          setDragTooltip(null);
          setWarning("Cannot fill the tikzpicture background.");
          event.preventDefault();
          return;
        }
        const pointTarget = event.pointerType === "touch" ? null : pointTargetAt(world);
        if (pointTarget?.movable && fingerHeld()) {
          beginPointMove(pointTarget.handle, event.pointerId);
          setToolCursorWorld(null);
          setSnapLines([]);
          event.preventDefault();
          return;
        }
        const drawDragKind: DragState["kind"] =
          toolMode === "addPath"
            ? "tool-path-segment"
            : toolMode === "addFreehand"
              ? "tool-freehand"
            : toolMode === "addBezier" && pendingBezier
              ? "tool-bezier-bend"
              : "tool-create";
        if (toolMode === "addNode" && (discardUntypedText() || removeEmptiedText() || snapshot.source !== source)) {
          setDeferredTextPress({ world, ctrlKey: event.ctrlKey, metaKey: event.metaKey });
          event.preventDefault();
          return;
        }
        if (snapshot.source !== source && toolMode !== "addFreehand") {
          setWarning("Wait for recompute to finish before starting a draw gesture.");
          setSnapLines([]);
          logSnapDebug({
            phase: "tool-start",
            note: "blocked: snapshot/source mismatch",
            snapshotMatchesSource: false,
            dragKind: drawDragKind,
            rawPoint: world,
            lines: []
          });
          return;
        }
        const toolSnapContext = toolSnapContextNow();
        const startSnapResult = toolSnapContext && toolMode !== "addFreehand"
          ? snapToolPointer({
              context: toolSnapContext,
              pointer: world,
              kind: toolMode === "addPath" ? "line-end" : "node",
              modifiers: { ctrlOrMeta: event.ctrlKey || event.metaKey }
            })
          : { snappedPoint: world, offset: undefined, lines: [] as SnapLine[], target: null };
        const snappedStart = startSnapResult.snappedPoint ?? world;
        const lineToolStartAnchorSnap =
          objectSnapping(snapSettingsPatch, event) && (toolMode === "addLine" || toolMode === "addArrow" || toolMode === "addPath")
            ? resolveEndpointAnchorSnap({
                pointerWorld: world,
                zoom: toolSnapContext?.zoom ?? canvasTransform.scale,
                nodeAnchorTargets,
                matrixCellAnchorHints
              })
            : null;
        const startEndpointAnchor = lineToolStartAnchorSnap?.snappedAnchor ?? null;
        const resolvedStart = startEndpointAnchor?.world ?? snappedStart;

        setToolCursorWorld(resolvedStart);
        event.preventDefault();

        const { circleConstruction, arcConstruction } = useSettingsStore.getState().settings.toolbar;
        const construction: TapConstruction | null = toolMode === "addCircle"
          ? circleConstruction === "diameter" ? "circle-diameter" : circleConstruction === "three-points" ? "circle-three-points" : null
          : toolMode === "addArc" && arcConstruction === "three-points" ? "arc-three-points" : null;
        if (construction) {
          const points = [...(tapDraft?.construction === construction ? tapDraft.points : []), resolvedStart];
          if (points.length < (construction === "circle-diameter" ? 2 : 3)) {
            setTapDraft({ construction, points });
            return;
          }
          setTapDraft(null);
          const [first, second, third] = points;
          const circle = construction === "circle-diameter" ? circleOnDiameter(first, second) : circleThroughThree(first, second, third);
          if (!circle) { setWarning("Choose three points that are not on one line."); return; }
          const center = worldPoint(pt(circle.center.x), pt(circle.center.y));
          const template: ElementTemplate = construction === "arc-three-points"
            ? (() => {
                const { startAngle, sweep } = arcThroughThree(circle.center, first, second, third);
                return { kind: "arc", start: first, end: third, startAngle, endAngle: startAngle + sweep, strokeColor: creationStrokeColor } as const;
              })()
            : { kind: "circle", edge: first, strokeColor: creationStrokeColor, fillColor: creationFillColor };
          queueSelectionForAddedElement(first);
          const result = applyActionWithFeedback({ kind: "addElement", template, at: center });
          if (!result.sourceChanged) pendingAddedSelectionRef.current = null;
          suppressNextBackgroundClickRef.current = true;
          setToolCursorWorld(null);
          setSnapLines([]);
          return;
        }

        if (toolMode === "addArc") {
          const draft = arcDraft;
          if (draft === null) {
            setArcDraft({ center: resolvedStart });
            return;
          }
          const arcPoint = resolveArcToolPoint(draft, world, resolvedStart, arcToolRules(event, activeSnapRules(useSettingsStore.getState().settings.canvas).constrainGeometry, snapSettingsPatch, canvasTransform.scale)).point;
          if (draft.start === undefined) {
            if (distanceSquared(draft.center, arcPoint) > 1e-8) {
              setArcDraft({ ...draft, start: arcPoint });
            }
            return;
          }
          if (distanceSquared(draft.center, world) <= 1e-8) return;
          queueSelectionForAddedElement(draft.start);
          const startAngle = Math.atan2(draft.start.y - draft.center.y, draft.start.x - draft.center.x) * 180 / Math.PI;
          const sweep = continueArcSweep(draft.center, draft.start, continueArcSweep(draft.center, draft.start, draft.sweep ?? 0, world), arcPoint);
          const result = applyActionWithFeedback({
            kind: "addElement",
            template: { kind: "arc", start: draft.start, end: arcPoint, startAngle, endAngle: startAngle + sweep, strokeColor: creationStrokeColor },
            at: draft.center
          });
          if (!result.sourceChanged) {
            pendingAddedSelectionRef.current = null;
            return;
          }
          setArcDraft(null);
          suppressNextBackgroundClickRef.current = true;
          setToolCursorWorld(null);
          setSnapLines([]);
          return;
        }

        if (toolMode === "addFreehand") {
          const nextFreehandDraft = createFreehandToolDraft(resolvedStart, canvasTransform.scale, { event: event.nativeEvent, world });
          setPathDraft(null);
          setPathSegmentDraft(null);
          setToolDraft(null);
          setBezierBendDraft(null);
          setPendingBezier(null);
          setSnapLines(startSnapResult.lines);
          setNodeAnchorOverlay(null);
          setFreehandDraft(nextFreehandDraft);
          setDragTooltip(null);
          const nextFreehandDrag: Extract<DragState, { kind: "tool-freehand" }> = {
            kind: "tool-freehand",
            pointerId: event.pointerId,
            points: nextFreehandDraft.points,
            hold: { startClient: clientPoint }
          };
          setDragState(nextFreehandDrag);
          armPointHold({ pointerId: event.pointerId, world, target: pointTarget?.movable ? pointTarget.handle.world : null });
          logSnapDebug({
            phase: "tool-freehand-start",
            snapshotMatchesSource: true,
            dragKind: "tool-freehand",
            rawPoint: world,
            snappedPoint: resolvedStart,
            lines: startSnapResult.lines
          });
          return;
        }

        if (toolMode === "addPath") {
          const activeDraft = pathDraftRef.current;
          if (!activeDraft) {
            const endpointSnap = objectSnapping(snapSettingsPatch, event) && snapshot.editHandles.length > 0
              ? resolvePathEndpointSnap({
                  pointerWorld: resolvedStart,
                  zoom: canvasTransform.scale,
                  editHandles: snapshot.editHandles,
                  source,
                  parseOptions
                })
              : null;
            const appendTarget = endpointSnap
              ? { elementId: endpointSnap.elementId, end: endpointSnap.end }
              : undefined;
            const draftStart = endpointSnap ? endpointSnap.world : resolvedStart;
            setPathDraft(
              createPathToolDraft(
                draftStart,
                appendTarget,
                endpointSnap || !startEndpointAnchor
                  ? undefined
                  : {
                      nodeName: startEndpointAnchor.nodeName,
                      nodeSourceId: startEndpointAnchor.nodeSourceId,
                      anchor: startEndpointAnchor.anchor
                    }
              )
            );
            setPathSegmentDraft(null);
            setToolDraft(null);
            setBezierBendDraft(null);
            setSnapLines(startSnapResult.lines);
            logSnapDebug({
              phase: "tool-path-start",
              snapshotMatchesSource: true,
              dragKind: null,
              context: toolSnapContext,
              rawPoint: world,
              snappedPoint: draftStart,
              offset: startSnapResult.offset,
              lines: startSnapResult.lines
            });
            return;
          }

          const closeRadiusWorld = pathToolCloseRadiusWorld(canvasTransform.scale);
          if (pathToolShouldClose(activeDraft, resolvedStart, closeRadiusWorld)) {
            finalizePathDraft(true);
            return;
          }

          if (event.detail >= 2) {
            finalizePathDraft(false);
            return;
          }

          const segmentStart = pathToolCurrentPoint(activeDraft);
          if (distanceSquared(segmentStart, resolvedStart) <= 1e-6) {
            setSnapLines(startSnapResult.lines);
            return;
          }

          const midpoint = worldPoint(
            pt((segmentStart.x + resolvedStart.x) / 2),
            pt((segmentStart.y + resolvedStart.y) / 2)
          );
          const nextPathSegmentDraft: Extract<DragState, { kind: "tool-path-segment" }> = {
            kind: "tool-path-segment",
            pointerId: event.pointerId,
            startWorld: segmentStart,
            endWorld: resolvedStart,
            endEndpointAnchor: startEndpointAnchor,
            startPointerWorld: resolvedStart,
            rawBendWorld: midpoint,
            bendWorld: midpoint,
            isBending: false,
            snapContext: toolSnapContext
          };
          setNodeAnchorOverlay(null);
          setToolDraft(null);
          setBezierBendDraft(null);
          setPathSegmentDraft(nextPathSegmentDraft);
          setDragState(nextPathSegmentDraft);
          setSnapLines([]);
          logSnapDebug({
            phase: "tool-path-segment-start",
            snapshotMatchesSource: true,
            dragKind: "tool-path-segment",
            context: toolSnapContext,
            rawPoint: world,
            snappedPoint: resolvedStart,
            offset: startSnapResult.offset,
            lines: startSnapResult.lines
          });
          return;
        }

        if (toolMode === "addBezier" && pendingBezier) {
          const bendSnap = toolSnapContext
            ? snapToolPointer({
                context: toolSnapContext,
                pointer: world,
                kind: "line-end",
                modifiers: { ctrlOrMeta: event.ctrlKey || event.metaKey }
              })
            : { snappedPoint: world, offset: undefined, lines: [] as SnapLine[] };
          const bendStart = bendSnap.snappedPoint ?? world;
          setToolCursorWorld(bendStart);
          setSnapLines([]);
          const nextBendDraft: Extract<DragState, { kind: "tool-bezier-bend" }> = {
            kind: "tool-bezier-bend",
            pointerId: event.pointerId,
            startWorld: pendingBezier.startWorld,
            endWorld: pendingBezier.endWorld,
            rawCurrentWorld: bendStart,
            currentWorld: bendStart,
            snapContext: toolSnapContext
          };
          setDragState(nextBendDraft);
          setBezierBendDraft(nextBendDraft);
          logSnapDebug({
            phase: "tool-bezier-bend-start",
            snapshotMatchesSource: true,
            dragKind: "tool-bezier-bend",
            context: toolSnapContext,
            rawPoint: world,
            snappedPoint: bendStart,
            offset: bendSnap.offset,
            lines: bendSnap.lines
          });
          return;
        }

        if (toolMode === "addNode" || toolMode === "addPoint" || toolMode === "addImage" || toolMode === "addMatrix") {
          event.preventDefault();
          event.stopPropagation();
          if (placeTapObject(world, event, toolSnapContext, toolCursorWorld)) suppressNextBackgroundClickRef.current = true;
          return;
        }

        if (isToolCreateMode(toolMode)) {
          setDragTooltip(null);
          setSnapLines([]);
          const nextDraft: Extract<DragState, { kind: "tool-create" }> = {
            kind: "tool-create",
            pointerId: event.pointerId,
            toolMode,
            startWorld: resolvedStart,
            startEndpointAnchor,
            rawCurrentWorld: resolvedStart,
            currentWorld: resolvedStart,
            activeEndpointAnchor: null,
            snapContext: toolSnapContext
          };
          setNodeAnchorOverlay(
            lineToolStartAnchorSnap && lineToolStartAnchorSnap.visibleAnchors.length > 0
              ? lineToolStartAnchorSnap
              : null
          );
          setBezierBendDraft(null);
          setDragState(nextDraft);
          setToolDraft(nextDraft);
          logSnapDebug({
            phase: "tool-start",
            snapshotMatchesSource: true,
            dragKind: "tool-create",
            context: toolSnapContext,
            rawPoint: world,
            snappedPoint: resolvedStart,
            lines: []
          });
        }
        return;
      }

      if ((toolMode === "select" || toolMode === "lasso") && event.button === 0 && event.target === event.currentTarget) {
        if (event.pointerType === "touch") {
          const pending = pendingTouchViewportRef.current;
          if (!event.isPrimary || (pending && pending.pointerId !== event.pointerId)) {
            if (pending) {
              clearTimeout(pending.timer);
              pendingTouchViewportRef.current = null;
            }
            if (dragRef.current?.kind === "pan" || dragRef.current?.kind === "marquee") {
              setDragState(null);
            }
            event.preventDefault();
            return;
          }
          const touchWorldPointerId = event.pointerId;
          const touchClientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
          const timer = setTimeout(() => {
            if (pendingTouchViewportRef.current?.pointerId === touchWorldPointerId) {
              pendingTouchViewportRef.current = null;
              startMarqueeSelection(touchWorldPointerId, touchClientPoint, additiveSelection);
            }
          }, 400);
          pendingTouchViewportRef.current = {
            pointerId: touchWorldPointerId,
            startClient: touchClientPoint,
            additiveSelection,
            startTransform: canvasTransform,
            timer
          };
          event.preventDefault();
        } else {
          const clientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
          if (startMarqueeSelection(event.pointerId, clientPoint, additiveSelection)) {
            event.preventDefault();
          }
        }
      }
    },
    [
      discardUntypedText,
      removeEmptiedText,
      placeTapObject,
      toolSnapContextNow,
      pointTargetAt,
      fingerHeld,
      beginPointMove,
      armPointHold,
      applyActionWithFeedback,
      canvasTransform,
      creationStrokeColor,
      creationFillColor,
      tapDraft,
      setTapDraft,
      finalizePathDraft,
      logSnapDebug,
      queueSelectionForAddedElement,
      setDragState,
      setNodeAnchorOverlay,
      snapshot.source,
      snapshot.editHandles,
      source,
      svgResult,
      startMarqueeSelection,
      nodeAnchorTargets,
      matrixCellAnchorHints,
      pendingBezier,
      arcDraft,
      setArcDraft,
      toolMode,
      toolCursorWorld,
      snapSettingsPatch,
      interactionSvgRef,
      dragRef,
      pathDraftRef,
      setBezierBendDraft,
      setFreehandDraft,
      setMagnifierState,
      setDragCursorLock,
      setPathDraft,
      setPathSegmentDraft,
      setPendingBezier,
      setSnapLines,
      setDragTooltip,
      closeTextEditingSession,
      setToolCursorWorld,
      setToolDraft,
      setWarning,
      parseOptions,
      viewportRef,
      pendingAddedSelectionRef,
      suppressNextBackgroundClickRef,
      pendingTouchViewportRef
    ]
  );

  const onViewportPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      viewportRef.current?.focus({ preventScroll: true });
      if (event.button !== 0 || event.target !== event.currentTarget) {
        return;
      }
      if (toolMode !== "select" && toolMode !== "lasso") {
        if (toolMode !== "magnify") {
          onInteractionPointerDown(event as unknown as ReactPointerEvent<SVGSVGElement>);
        }
        return;
      }
      closeTextEditingSession();
      const additiveSelection = event.shiftKey || event.ctrlKey || event.metaKey;
      const clientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
      if (startMarqueeSelection(event.pointerId, clientPoint, additiveSelection)) {
        event.preventDefault();
      }
    },
    [closeTextEditingSession, onInteractionPointerDown, startMarqueeSelection, toolMode, viewportRef]
  );

  const onInteractionPointerMove = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (!svgResult || toolMode === "select") {
        setNodeAnchorOverlay(null);
        setDragTooltip(null);
        return;
      }
      if (textToolQuiet) return;
      if (toolMode === "magnify") {
        const magnifier = magnifierState;
        if (magnifier?.pointerId !== event.pointerId) {
          setNodeAnchorOverlay(null);
          setToolCursorWorld(null);
          setSnapLines([]);
          setDragTooltip(null);
          return;
        }
        const viewport = viewportRef.current;
        if (!viewport) {
          return;
        }
        const rect = viewport.getBoundingClientRect();
        const clientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
        setMagnifierState({
          pointerId: magnifier.pointerId,
          center: viewportPoint(px(clientPoint.x - rect.left), px(clientPoint.y - rect.top))
        });
        event.preventDefault();
        return;
      }
      if (toolMode === "addBucket") {
        setToolCursorWorld(null);
        setNodeAnchorOverlay(null);
        setSnapLines([]);
        setDragTooltip(null);
        return;
      }
      if (pathSegmentDraft) {
        return;
      }

      const clientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
      const world = clientToWorldPoint(clientPoint, interactionSvgRef.current, svgResult.viewBox);
      if (!world) {
        setNodeAnchorOverlay(null);
        setDragTooltip(null);
        return;
      }
      if (toolMode === "addFreehand") {
        setToolCursorWorld(world);
        setNodeAnchorOverlay(null);
        setSnapLines([]);
        setDragTooltip(null);
        logSnapDebug({
          phase: "tool-hover-move",
          snapshotMatchesSource: snapshot.source === source,
          dragKind: dragRef.current?.kind ?? null,
          rawPoint: world,
          lines: []
        });
        return;
      }
      if (!snapshot.scene || snapshot.source !== source) {
        setToolCursorWorld(world);
        setNodeAnchorOverlay(null);
        setSnapLines([]);
        updateInitialPlacementTooltip(event, world);
        logSnapDebug({
          phase: "tool-hover-move",
          note: !snapshot.scene ? "no scene available" : "stale snapshot/source mismatch",
          snapshotMatchesSource: snapshot.source === source,
          dragKind: null,
          rawPoint: world,
          lines: []
        });
        return;
      }

      const snapContext = buildSnapContext({
        sceneElements: snapshot.scene.elements,
        selectedSourceIds: [],
        guides: snapGuideInput,
        settings: snapSettingsPatch,
        zoom: canvasTransform.scale,
        viewportWorld: viewportWorldBounds
      });
      const snapped = snapToolPointer({
        context: snapContext,
        pointer: world,
        kind: toolMode === "addPath" ? "line-end" : "node",
        modifiers: { ctrlOrMeta: event.ctrlKey || event.metaKey }
      });
      const showNodeAnchors =
        objectSnapping(snapSettingsPatch, event) &&
        !toolDraft &&
        !bezierBendDraft &&
        !pathSegmentDraft &&
        (toolMode === "addLine" || toolMode === "addArrow" || toolMode === "addPath");
      const hoverEndpointAnchorOverlay = showNodeAnchors
        ? resolveEndpointAnchorSnap({
            pointerWorld: world,
            zoom: snapContext.zoom,
            nodeAnchorTargets,
            matrixCellAnchorHints
          })
        : null;
      const hoverEndpointAnchor = hoverEndpointAnchorOverlay?.snappedAnchor ?? null;
      const hoverPathEndpoint =
        objectSnapping(snapSettingsPatch, event) && toolMode === "addPath" && !pathDraft && !pathSegmentDraft
          ? resolvePathEndpointSnap({
              pointerWorld: snapped.snappedPoint ?? world,
              zoom: canvasTransform.scale,
              editHandles: snapshot.editHandles,
              source,
              parseOptions
            })
          : null;
      const combinedOverlay = mergePathEndpointIntoOverlay(hoverEndpointAnchorOverlay, hoverPathEndpoint);
      setNodeAnchorOverlay(
        combinedOverlay && combinedOverlay.visibleAnchors.length > 0
          ? combinedOverlay
          : null
      );
      const closeCandidateWorld =
        toolMode === "addPath" &&
        pathDraft &&
        pathToolShouldClose(
          pathDraft,
          snapped.snappedPoint ?? world,
          pathToolCloseRadiusWorld(canvasTransform.scale)
        )
          ? pathDraft.startWorld
          : null;
      const hoverLabelHost = labelHostAt(event, world);
      let cursorWorld = closeCandidateWorld ?? hoverPathEndpoint?.world ?? hoverEndpointAnchor?.world ?? hoverLabelHost?.world ?? snapped.snappedPoint ?? world;
      let lines = snapped.lines;
      if (hoverPathEndpoint) lines = withSnapTarget(lines, hoverPathEndpoint.world, "Endpoint");
      else if (hoverEndpointAnchor) lines = withSnapTarget(lines, hoverEndpointAnchor.world, nodeAnchorTargetLabel(hoverEndpointAnchor));
      else if (hoverLabelHost) lines = withSnapTarget(lines, hoverLabelHost.world, "On line");
      if (toolMode === "addArc" && arcDraft) {
        const resolved = resolveArcToolPoint(arcDraft, world, cursorWorld, arcToolRules(event, activeSnapRules(useSettingsStore.getState().settings.canvas).constrainGeometry, snapSettingsPatch, canvasTransform.scale));
        cursorWorld = resolved.point;
        lines = arcTargetLines(lines, resolved);
        const sweep = arcDraft.start ? continueArcSweep(arcDraft.center, arcDraft.start, arcDraft.sweep ?? 0, world) : undefined;
        if (sweep !== arcDraft.sweep) setArcDraft({ ...arcDraft, sweep });
      }
      setToolCursorWorld(cursorWorld);
      updateInitialPlacementTooltip(event, cursorWorld);
      if (!toolDraft && !bezierBendDraft && !pathSegmentDraft) {
        setSnapLines(lines);
      }
      logSnapDebug({
        phase: "tool-hover-move",
        snapshotMatchesSource: true,
        dragKind: toolDraft ? "tool-create" : bezierBendDraft ? "tool-bezier-bend" : pathSegmentDraft ? "tool-path-segment" : null,
        context: snapContext,
        rawPoint: world,
        snappedPoint: snapped.snappedPoint ?? world,
        offset: snapped.offset,
        lines
      });
    },
    [
      textToolQuiet,
      labelHostAt,
      setArcDraft,
      canvasTransform.scale,
      logSnapDebug,
      nodeAnchorTargets,
      matrixCellAnchorHints,
      snapshot.scene,
      snapshot.source,
      snapshot.editHandles,
      source,
      setNodeAnchorOverlay,
      svgResult,
      bezierBendDraft,
      pathDraft,
      pathSegmentDraft,
      toolDraft,
      arcDraft,
      toolMode,
      snapGuideInput,
      snapSettingsPatch,
      viewportWorldBounds,
      interactionSvgRef,
      dragRef,
      setSnapLines,
      setToolCursorWorld,
      updateInitialPlacementTooltip,
      setDragTooltip,
      parseOptions,
      magnifierState,
      setMagnifierState,
      viewportRef
    ]
  );

  const onInteractionPointerLeave = useCallback(() => {
    if (toolMode === "magnify") {
      if (!magnifierState) {
        setNodeAnchorOverlay(null);
        setToolCursorWorld(null);
        setSnapLines([]);
      }
      return;
    }
    if (toolMode === "select" || toolDraft || bezierBendDraft || pathSegmentDraft || freehandDraft) {
      return;
    }
    setNodeAnchorOverlay(null);
    setToolCursorWorld(null);
    setSnapLines([]);
    setDragTooltip(null);
  }, [bezierBendDraft, freehandDraft, magnifierState, pathSegmentDraft, setDragTooltip, setNodeAnchorOverlay, setSnapLines, setToolCursorWorld, toolDraft, toolMode]);

  const onInteractionPointerEnter = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (!svgResult || toolMode === "select") {
        setNodeAnchorOverlay(null);
        setDragTooltip(null);
        return;
      }
      if (textToolQuiet) return;
      if (toolMode === "magnify") {
        if (magnifierState?.pointerId !== event.pointerId) {
          setNodeAnchorOverlay(null);
          setToolCursorWorld(null);
          setSnapLines([]);
          setDragTooltip(null);
        }
        return;
      }
      if (toolMode === "addBucket") {
        setToolCursorWorld(null);
        setNodeAnchorOverlay(null);
        setSnapLines([]);
        setDragTooltip(null);
        return;
      }
      if (pathSegmentDraft) {
        return;
      }
      const clientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
      const world = clientToWorldPoint(clientPoint, interactionSvgRef.current, svgResult.viewBox);
      if (!world) {
        setNodeAnchorOverlay(null);
        setDragTooltip(null);
        return;
      }
      if (toolMode === "addFreehand") {
        setToolCursorWorld(world);
        setNodeAnchorOverlay(null);
        setSnapLines([]);
        setDragTooltip(null);
        logSnapDebug({
          phase: "tool-hover-enter",
          snapshotMatchesSource: snapshot.source === source,
          dragKind: dragRef.current?.kind ?? null,
          rawPoint: world,
          lines: []
        });
        return;
      }
      if (!snapshot.scene || snapshot.source !== source) {
        setToolCursorWorld(world);
        setNodeAnchorOverlay(null);
        setSnapLines([]);
        updateInitialPlacementTooltip(event, world);
        logSnapDebug({
          phase: "tool-hover-enter",
          note: !snapshot.scene ? "no scene available" : "stale snapshot/source mismatch",
          snapshotMatchesSource: snapshot.source === source,
          dragKind: null,
          rawPoint: world,
          lines: []
        });
        return;
      }

      const snapContext = buildSnapContext({
        sceneElements: snapshot.scene.elements,
        selectedSourceIds: [],
        guides: snapGuideInput,
        settings: snapSettingsPatch,
        zoom: canvasTransform.scale,
        viewportWorld: viewportWorldBounds
      });
      const snapped = snapToolPointer({
        context: snapContext,
        pointer: world,
        kind: toolMode === "addPath" ? "line-end" : "node",
        modifiers: { ctrlOrMeta: event.ctrlKey || event.metaKey }
      });
      const showNodeAnchorsEnter =
        objectSnapping(snapSettingsPatch, event) &&
        !toolDraft &&
        !bezierBendDraft &&
        !pathSegmentDraft &&
        (toolMode === "addLine" || toolMode === "addArrow" || toolMode === "addPath");
      const hoverEndpointAnchorOverlay = showNodeAnchorsEnter
        ? resolveEndpointAnchorSnap({
            pointerWorld: world,
            zoom: snapContext.zoom,
            nodeAnchorTargets,
            matrixCellAnchorHints
          })
        : null;
      const hoverEndpointAnchor = hoverEndpointAnchorOverlay?.snappedAnchor ?? null;
      const hoverPathEndpointEnter =
        objectSnapping(snapSettingsPatch, event) && toolMode === "addPath" && !pathDraft && !pathSegmentDraft
          ? resolvePathEndpointSnap({
              pointerWorld: snapped.snappedPoint ?? world,
              zoom: canvasTransform.scale,
              editHandles: snapshot.editHandles,
              source,
              parseOptions
            })
          : null;
      const combinedOverlayEnter = mergePathEndpointIntoOverlay(hoverEndpointAnchorOverlay, hoverPathEndpointEnter);
      setNodeAnchorOverlay(
        combinedOverlayEnter && combinedOverlayEnter.visibleAnchors.length > 0
          ? combinedOverlayEnter
          : null
      );
      const closeCandidateWorld =
        toolMode === "addPath" &&
        pathDraft &&
        pathToolShouldClose(
          pathDraft,
          snapped.snappedPoint ?? world,
          pathToolCloseRadiusWorld(canvasTransform.scale)
        )
          ? pathDraft.startWorld
          : null;
      const hoverLabelHost = labelHostAt(event, world);
      let cursorWorld = closeCandidateWorld ?? hoverPathEndpointEnter?.world ?? hoverEndpointAnchor?.world ?? hoverLabelHost?.world ?? snapped.snappedPoint ?? world;
      let lines = snapped.lines;
      if (hoverPathEndpointEnter) lines = withSnapTarget(lines, hoverPathEndpointEnter.world, "Endpoint");
      else if (hoverEndpointAnchor) lines = withSnapTarget(lines, hoverEndpointAnchor.world, nodeAnchorTargetLabel(hoverEndpointAnchor));
      else if (hoverLabelHost) lines = withSnapTarget(lines, hoverLabelHost.world, "On line");
      if (toolMode === "addArc" && arcDraft) {
        const resolved = resolveArcToolPoint(arcDraft, world, cursorWorld, arcToolRules(event, activeSnapRules(useSettingsStore.getState().settings.canvas).constrainGeometry, snapSettingsPatch, canvasTransform.scale));
        cursorWorld = resolved.point;
        lines = arcTargetLines(lines, resolved);
        const sweep = arcDraft.start ? continueArcSweep(arcDraft.center, arcDraft.start, arcDraft.sweep ?? 0, world) : undefined;
        if (sweep !== arcDraft.sweep) setArcDraft({ ...arcDraft, sweep });
      }
      setToolCursorWorld(cursorWorld);
      updateInitialPlacementTooltip(event, cursorWorld);
      if (!toolDraft && !bezierBendDraft && !pathSegmentDraft) {
        setSnapLines(lines);
      }
      logSnapDebug({
        phase: "tool-hover-enter",
        snapshotMatchesSource: true,
        dragKind: toolDraft ? "tool-create" : bezierBendDraft ? "tool-bezier-bend" : pathSegmentDraft ? "tool-path-segment" : null,
        context: snapContext,
        rawPoint: world,
        snappedPoint: snapped.snappedPoint ?? world,
        offset: snapped.offset,
        lines
      });
    },
    [
      textToolQuiet,
      labelHostAt,
      setArcDraft,
      canvasTransform.scale,
      logSnapDebug,
      nodeAnchorTargets,
      matrixCellAnchorHints,
      snapshot.scene,
      snapshot.source,
      snapshot.editHandles,
      source,
      setNodeAnchorOverlay,
      svgResult,
      bezierBendDraft,
      pathDraft,
      pathSegmentDraft,
      toolDraft,
      arcDraft,
      toolMode,
      snapGuideInput,
      snapSettingsPatch,
      viewportWorldBounds,
      interactionSvgRef,
      dragRef,
      setSnapLines,
      setToolCursorWorld,
      updateInitialPlacementTooltip,
      setDragTooltip,
      parseOptions,
      magnifierState
    ]
  );

  const onInteractionPointerUp = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (toolMode === "magnify") {
        const magnifier = magnifierState;
        if (magnifier?.pointerId === event.pointerId) {
          setNodeAnchorOverlay(null);
          setToolCursorWorld(null);
          setSnapLines([]);
          setMagnifierState(null);
          setDragCursorLock(null);
        }
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }
      if (event.pointerType !== "touch") {
        return;
      }
      finalizePendingTouchViewportTap(event.pointerId);
    },
    [
      finalizePendingTouchViewportTap,
      magnifierState,
      setDragCursorLock,
      setMagnifierState,
      setNodeAnchorOverlay,
      setSnapLines,
      setToolCursorWorld,
      toolMode
    ]
  );

  const onInteractionLostPointerCapture = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (toolMode !== "magnify") {
        return;
      }
      const magnifier = magnifierState;
      if (magnifier?.pointerId !== event.pointerId) {
        return;
      }
      setNodeAnchorOverlay(null);
      setToolCursorWorld(null);
      setSnapLines([]);
      setMagnifierState(null);
      setDragCursorLock(null);
    },
    [magnifierState, setDragCursorLock, setMagnifierState, setNodeAnchorOverlay, setSnapLines, setToolCursorWorld, toolMode]
  );

  const onViewportPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType !== "touch") {
        return;
      }
      finalizePendingTouchViewportTap(event.pointerId);
    },
    [finalizePendingTouchViewportTap]
  );

  return {
    onBackgroundClick,
    onViewportPointerDown,
    onViewportPointerUp,
    onInteractionPointerDown,
    onInteractionPointerUp,
    onInteractionLostPointerCapture,
    onInteractionPointerMove,
    onInteractionPointerLeave,
    onInteractionPointerEnter
  };
}

function mergePathEndpointIntoOverlay(
  nodeOverlay: { visibleAnchors: NodeAnchorTarget[]; snappedAnchor: NodeAnchorTarget | null } | null,
  pathEndpoint: { elementId: string; end: string; world: WorldPoint } | null
): { visibleAnchors: NodeAnchorTarget[]; snappedAnchor: NodeAnchorTarget | null } | null {
  if (!pathEndpoint && !nodeOverlay) return null;

  const pathEndpointAnchor: NodeAnchorTarget | null = pathEndpoint
    ? {
        nodeName: `__path:${pathEndpoint.elementId}`,
        anchor: pathEndpoint.end,
        world: pathEndpoint.world,
        tier: "basic" as const
      }
    : null;

  const visibleAnchors = [
    ...(nodeOverlay?.visibleAnchors ?? []),
    ...(pathEndpointAnchor ? [pathEndpointAnchor] : [])
  ];

  const snappedAnchor = pathEndpointAnchor ?? nodeOverlay?.snappedAnchor ?? null;

  return { visibleAnchors, snappedAnchor };
}
