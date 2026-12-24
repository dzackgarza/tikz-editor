import { useEffect, useLayoutEffect, type MutableRefObject, type RefObject } from "react";
import { viewportPoint as makeViewportPoint, clientPoint, px } from "tikz-editor/coords/index";
import { canvasViewOf, clamp, distanceSquared, viewportToSvgPoint } from "./geometry";
import { resolveToolCreateCurrentWorld } from "./interaction-helpers";
import type { ClientPoint, SvgPoint, ViewportPoint, WorldPoint } from "../coords/types";
import type { CanvasTransform } from "../../store/types";
import type { CanvasSnapshot, DragState, PendingTouchViewport, SourceBoundsMap, StateSetter, ValueSetter } from "./types";
import type { ResizeFrame } from "./resize-frames";
import type { SvgViewBox } from "tikz-editor/svg/types";
import { useEditorStore } from "../../store/store";

export type UseCanvasViewportEffectsArgs = {
  dragRef: MutableRefObject<DragState | null>;
  pendingTouchViewportRef: MutableRefObject<PendingTouchViewport | null>;
  setDragState: ValueSetter<DragState | null>;
  setToolDraft: StateSetter<Extract<DragState, { kind: "tool-create" }> | null>;
  setToolCursorWorld: StateSetter<WorldPoint | null>;
  viewportRef: RefObject<HTMLDivElement | null>;
  setViewportSize: StateSetter<{ width: number; height: number }>;
  canvasTransform: CanvasTransform;
  canvasTransformRef: MutableRefObject<CanvasTransform>;
  autoViewRef: MutableRefObject<CanvasTransform | null>;
  selectedElementIds: ReadonlySet<string>;
  selectedElementIdsRef: MutableRefObject<ReadonlySet<string>>;
  svgResult: CanvasSnapshot["svg"];
  svgResultRef: MutableRefObject<CanvasSnapshot["svg"]>;
  sourceBoundsSvg: SourceBoundsMap;
  sourceBoundsSvgRef: MutableRefObject<SourceBoundsMap>;
  resizeFramesBySource: ReadonlyMap<string, ResizeFrame | null>;
  liveResizeFramesRef: MutableRefObject<ReadonlyMap<string, ResizeFrame | null>>;
  previousViewBoxRef: MutableRefObject<SvgViewBox | null>;
  dispatchCanvasTransform: (transform: CanvasTransform) => void;
  navigateCanvas: (transform: CanvasTransform) => void;
  zoomSpeed: number;
  MIN_SCALE: number;
  MAX_SCALE: number;
};

export function useCanvasViewportEffects(args: UseCanvasViewportEffectsArgs) {
  const {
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
    MAX_SCALE
  } = args;

  useEffect(() => {
    const onModifierKeyChange = (event: KeyboardEvent) => {
      if (event.key !== "Shift") {
        return;
      }

      const drag = dragRef.current;
      if (drag?.kind !== "tool-create") {
        return;
      }

      const nextWorld = resolveToolCreateCurrentWorld(
        drag.startWorld,
        drag.rawCurrentWorld,
        drag.toolMode,
        event.type === "keydown",
        drag.snapContext?.settings.latticeTransform
      );
      if (distanceSquared(nextWorld, drag.currentWorld) <= 1e-12) {
        return;
      }

      drag.currentWorld = nextWorld;
      setToolDraft({ ...drag });
      setToolCursorWorld(nextWorld);
    };

    window.addEventListener("keydown", onModifierKeyChange);
    window.addEventListener("keyup", onModifierKeyChange);
    return () => {
      window.removeEventListener("keydown", onModifierKeyChange);
      window.removeEventListener("keyup", onModifierKeyChange);
    };
  }, [dragRef, setToolCursorWorld, setToolDraft]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    let visibleSize: { width: number; height: number } | null = null;
    const updateSize = () => {
      const rect = viewport.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        if (visibleSize !== null) {
          const current = canvasTransformRef.current;
          const next = {
            translateX: current.translateX + (rect.width - visibleSize.width) / 2,
            translateY: current.translateY + (rect.height - visibleSize.height) / 2,
            scale: current.scale
          };
          if (autoViewRef.current !== null && sameTransform(autoViewRef.current, current)) autoViewRef.current = next;
          canvasTransformRef.current = next;
          useEditorStore.getState().dispatch({ type: "SET_CANVAS_TRANSFORM", transform: next });
        }
        visibleSize = { width: rect.width, height: rect.height };
      }
      setViewportSize({
        width: rect.width,
        height: rect.height
      });
    };

    updateSize();

    const observer = new ResizeObserver(() => { updateSize(); });
    observer.observe(viewport);

    return () => { observer.disconnect(); };
  }, [autoViewRef, canvasTransformRef, setViewportSize, viewportRef]);

  useLayoutEffect(() => {
    canvasTransformRef.current = canvasTransform;
  }, [canvasTransform, canvasTransformRef]);

  useEffect(() => {
    selectedElementIdsRef.current = selectedElementIds;
  }, [selectedElementIds, selectedElementIdsRef]);

  useEffect(() => {
    svgResultRef.current = svgResult;
  }, [svgResult, svgResultRef]);

  useEffect(() => {
    sourceBoundsSvgRef.current = sourceBoundsSvg;
  }, [sourceBoundsSvg, sourceBoundsSvgRef]);

  useEffect(() => {
    liveResizeFramesRef.current = resizeFramesBySource;
  }, [liveResizeFramesRef, resizeFramesBySource]);

  useLayoutEffect(() => {
    if (!svgResult) {
      previousViewBoxRef.current = null;
      return;
    }

    const previous = previousViewBoxRef.current;
    previousViewBoxRef.current = svgResult.viewBox;
    if (!previous) return;

    const sameX = Math.abs(previous.x - svgResult.viewBox.x) < 1e-6;
    const sameY = Math.abs(previous.y - svgResult.viewBox.y) < 1e-6;
    const sameW = Math.abs(previous.width - svgResult.viewBox.width) < 1e-6;
    const sameH = Math.abs(previous.height - svgResult.viewBox.height) < 1e-6;
    if (sameX && sameY && sameW && sameH) return;

    const currentTransform = canvasTransformRef.current;
    const scale = currentTransform.scale;

    const translateX = currentTransform.translateX + (svgResult.viewBox.x - previous.x) * scale;
    const translateY =
      currentTransform.translateY +
      ((previous.y + previous.height) - (svgResult.viewBox.y + svgResult.viewBox.height)) * scale;

    if (autoViewRef.current !== null && sameTransform(autoViewRef.current, currentTransform)) autoViewRef.current = { translateX, translateY, scale };
    dispatchCanvasTransform({ translateX, translateY, scale });
  }, [autoViewRef, canvasTransformRef, dispatchCanvasTransform, previousViewBoxRef, svgResult]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const state = useEditorStore.getState();
    if (!svgResult || !viewport || state.pendingViewportRestore !== null || state.canvasTransform !== canvasTransform) return;
    const size = viewport.getBoundingClientRect();
    if (size.width <= 0 || size.height <= 0) return;
    const view = canvasViewOf(canvasTransform, svgResult.viewBox, size);
    const shown = state.canvasView;
    if (shown !== null && Math.abs(shown.scale - view.scale) < 1e-9 &&
        Math.abs(shown.centerX - view.centerX) < 1e-6 && Math.abs(shown.centerY - view.centerY) < 1e-6) return;
    state.dispatch({ type: "SET_CANVAS_VIEW", view });
  }, [canvasTransform, svgResult, viewportRef]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const activeTouchPointers = new Map<number, ClientPoint>();
    const activePens = new Set<number>();
    const ignoredTouches = new Set<number>();
    let pinchGesture:
      | {
          baseScale: number;
          baseSvgPoint: SvgPoint;
          baseDistance: number;
        }
      | null = null;

    const clearPendingTouchViewport = () => {
      const pending = pendingTouchViewportRef.current;
      if (!pending) {
        return;
      }
      clearTimeout(pending.timer);
      pendingTouchViewportRef.current = null;
    };

    const touchPair = () => {
      const [first, second] = [...activeTouchPointers.values()];
      if (!first || !second) {
        return null;
      }
      return { first, second };
    };

    const beginPinchGesture = () => {
      const currentSvg = svgResultRef.current;
      const pair = touchPair();
      if (!currentSvg || !pair) {
        pinchGesture = null;
        return;
      }
      const center = midpointLocal(pair.first, pair.second, viewport);
      const distance = touchDistance(pair.first, pair.second);
      if (!Number.isFinite(distance) || distance <= 0) {
        pinchGesture = null;
        return;
      }
      const currentTransform = canvasTransformRef.current;
      pinchGesture = {
        baseScale: currentTransform.scale,
        baseSvgPoint: viewportToSvgPoint(center, currentTransform, currentSvg.viewBox),
        baseDistance: distance
      };
    };

    const updatePinchGesture = () => {
      const currentSvg = svgResultRef.current;
      const pair = touchPair();
      if (!currentSvg || !pair || !pinchGesture) {
        return;
      }
      const distance = touchDistance(pair.first, pair.second);
      if (!Number.isFinite(distance) || distance <= 0) {
        return;
      }
      const center = midpointLocal(pair.first, pair.second, viewport);
      const nextScale = clamp(
        pinchGesture.baseScale * (distance / pinchGesture.baseDistance),
        MIN_SCALE,
        MAX_SCALE
      );
      const translateX = center.x - (pinchGesture.baseSvgPoint.x - currentSvg.viewBox.x) * nextScale;
      const translateY = center.y - (pinchGesture.baseSvgPoint.y - currentSvg.viewBox.y) * nextScale;

      navigateCanvas({ translateX, translateY, scale: nextScale });
    };

    const onWheel = (event: WheelEvent) => {
      const currentSvg = svgResultRef.current;
      if (!currentSvg) return;
      const currentTransform = canvasTransformRef.current;

      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        event.stopPropagation();
      }

      const rect = viewport.getBoundingClientRect();
      const viewportPoint = makeViewportPoint(px(event.clientX - rect.left), px(event.clientY - rect.top));

      if (event.ctrlKey || event.metaKey) {
        const deltaModeFactor =
          event.deltaMode === 1
            ? 16
            : event.deltaMode === 2
              ? Math.max(1, viewport.clientHeight)
              : 1;
        const zoomFactor = Math.exp(-event.deltaY * deltaModeFactor * zoomSpeed);
        const nextScale = clamp(currentTransform.scale * zoomFactor, MIN_SCALE, MAX_SCALE);
        const svgPoint = viewportToSvgPoint(viewportPoint, currentTransform, currentSvg.viewBox);
        const translateX = viewportPoint.x - (svgPoint.x - currentSvg.viewBox.x) * nextScale;
        const translateY = viewportPoint.y - (svgPoint.y - currentSvg.viewBox.y) * nextScale;

        navigateCanvas({ translateX, translateY, scale: nextScale });
        return;
      }

      navigateCanvas({
        translateX: currentTransform.translateX - event.deltaX,
        translateY: currentTransform.translateY - event.deltaY,
        scale: currentTransform.scale
      });
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "pen") {
        activePens.add(event.pointerId);
        for (const id of activeTouchPointers.keys()) ignoredTouches.add(id);
        activeTouchPointers.clear();
        pinchGesture = null;
        clearPendingTouchViewport();
        if (dragRef.current?.kind === "pan" || dragRef.current?.kind === "marquee") setDragState(null);
        return;
      }
      if (event.pointerType === "touch" && activePens.size > 0) {
        ignoredTouches.add(event.pointerId);
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (event.pointerType !== "touch") {
        return;
      }
      activeTouchPointers.set(event.pointerId, clientPoint(px(event.clientX), px(event.clientY)));
      if (activeTouchPointers.size < 2) {
        return;
      }
      clearPendingTouchViewport();
      if (dragRef.current?.kind === "pan" || dragRef.current?.kind === "marquee") {
        setDragState(null);
      }
      beginPinchGesture();
      updatePinchGesture();
      event.preventDefault();
      event.stopImmediatePropagation();
    };

    const onPointerMove = (event: PointerEvent) => {
      if (ignoredTouches.has(event.pointerId)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (event.pointerType !== "touch" || !activeTouchPointers.has(event.pointerId)) {
        return;
      }
      activeTouchPointers.set(event.pointerId, clientPoint(px(event.clientX), px(event.clientY)));
      if (!pinchGesture) {
        return;
      }
      updatePinchGesture();
      event.preventDefault();
      event.stopImmediatePropagation();
    };

    const onPointerUp = (event: PointerEvent) => {
      activePens.delete(event.pointerId);
      if (ignoredTouches.delete(event.pointerId)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (event.pointerType !== "touch" || !activeTouchPointers.has(event.pointerId)) {
        return;
      }
      activeTouchPointers.delete(event.pointerId);
      if (activeTouchPointers.size >= 2) {
        beginPinchGesture();
        return;
      }
      pinchGesture = null;
    };

    viewport.addEventListener("wheel", onWheel, { passive: false });
    viewport.addEventListener("pointerdown", onPointerDown, { passive: false, capture: true });
    window.addEventListener("pointermove", onPointerMove, { passive: false, capture: true });
    window.addEventListener("pointerup", onPointerUp, { passive: false, capture: true });
    window.addEventListener("pointercancel", onPointerUp, { passive: false, capture: true });

    return () => {
      viewport.removeEventListener("wheel", onWheel);
      viewport.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerUp, true);
      activeTouchPointers.clear();
      pinchGesture = null;
    };
  }, [
    MAX_SCALE,
    MIN_SCALE,
    canvasTransformRef,
    navigateCanvas,
    dragRef,
    pendingTouchViewportRef,
    setDragState,
    svgResultRef,
    viewportRef,
    zoomSpeed
  ]);
}

function midpointLocal(
  first: ClientPoint,
  second: ClientPoint,
  viewport: HTMLDivElement
): ViewportPoint {
  const rect = viewport.getBoundingClientRect();
  return makeViewportPoint(
    px((first.x + second.x) / 2 - rect.left),
    px((first.y + second.y) / 2 - rect.top)
  );
}

function touchDistance(
  first: ClientPoint,
  second: ClientPoint
): number {
  return Math.hypot(second.x - first.x, second.y - first.y);
}

export function sameTransform(left: CanvasTransform, right: CanvasTransform): boolean {
  return Math.abs(left.translateX - right.translateX) < 0.5 && Math.abs(left.translateY - right.translateY) < 0.5 &&
    Math.abs(left.scale - right.scale) < 1e-6;
}
