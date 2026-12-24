import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type RefObject
} from "react";
import { OCCUPIED_INSETS_EVENT, occupiedInsets, restingInsets } from "./occupied-insets";
import type { LatticeTransform } from "tikz-editor/edit/snapping";
import type { WorldBounds } from "tikz-editor/coords/points";
import { px, viewportPoint } from "tikz-editor/coords/index";

import { useEditorStore } from "../../store/store";
import { PRINTED_SIZE_SCALE } from "../../store/workspace-state";
import type { CanvasDragKind, CanvasTransform, ZoomRequestDirection } from "../../store/types";
import { clamp, transformShowing, viewportToSvgPoint } from "./geometry";
import { sameTransform } from "./useCanvasViewportEffects";
import type { CanvasDispatch, CanvasSnapshot, SelectionBounds, ValueSetter } from "./types";

type FigureViewportState = {
  transform: CanvasTransform;
  fitToContentModeActive: boolean;
};

export type UseCanvasViewportPersistenceArgs = {
  coordinateFrame?: LatticeTransform;
  contentBounds: WorldBounds | undefined;
  selectionBounds: readonly SelectionBounds[];
  baseSvgResult: CanvasSnapshot["svg"];
  svgResult: CanvasSnapshot["svg"];
  viewportSize: { width: number; height: number };
  previousViewBoxRef: MutableRefObject<NonNullable<CanvasSnapshot["svg"]>["viewBox"] | null>;
  dispatch: CanvasDispatch;
  dispatchCanvasTransform: (transform: CanvasTransform) => void;
  activeDocumentId: string;
  activeFigureId: string | null;
  tabOrder: readonly string[];
  canvasTransform: CanvasTransform;
  fitToContentModeActive: boolean;
  fitToContentModeActiveRef: MutableRefObject<boolean>;
  setFitToContentModeActive: ValueSetter<boolean>;
  viewportRef: RefObject<HTMLDivElement | null>;
  canvasTransformRef: MutableRefObject<CanvasTransform>;
  autoViewRef: MutableRefObject<CanvasTransform | null>;
  fitToContentRequestToken: number;
  zoomRequestToken: number;
  zoomRequestDirection: ZoomRequestDirection | null;
  zoomScaleRequestToken: number;
  zoomScaleRequestValue: number | null;
  activeCanvasDragKind: CanvasDragKind | null;
  activeSourceScrubSourceId: string | null;
  snapshotSource: string;
  source: string;
  lastEditChangeToken: number;
  MIN_SCALE: number;
  MAX_SCALE: number;
};

export function useCanvasViewportPersistence({
  coordinateFrame,
  contentBounds,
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
  fitToContentModeActive,
  fitToContentModeActiveRef,
  setFitToContentModeActive,
  viewportRef,
  canvasTransformRef,
  autoViewRef,
  fitToContentRequestToken,
  zoomRequestToken,
  zoomRequestDirection,
  zoomScaleRequestToken,
  zoomScaleRequestValue,
  activeCanvasDragKind,
  activeSourceScrubSourceId,
  snapshotSource,
  source,
  lastEditChangeToken,
  MIN_SCALE,
  MAX_SCALE
}: UseCanvasViewportPersistenceArgs): { maxZoomScale: number; viewReady: boolean } {
  const pendingRestore = useEditorStore(state => state.pendingViewportRestore);
  const renderReady = useEditorStore(state => state.pendingRequestId === null &&
    state.snapshot.activeFigureId === state.activeFigureId);
  const viewportStateByFigureKeyRef = useRef(new Map<string, FigureViewportState>());
  const visitedFigureKeysRef = useRef(new Set<string>());
  const previousFigureViewportKeyRef = useRef<string | null>(null);
  const pendingFirstVisitAutoFitKeyRef = useRef<string | null>(null);
  const [installedViewKey, setInstalledViewKey] = useState<string | null>(null);

  const contentBox = useMemo(
    () => contentBounds && {
      x: contentBounds.minX,
      y: contentBounds.minY,
      width: Math.max(1, contentBounds.maxX - contentBounds.minX),
      height: Math.max(1, contentBounds.maxY - contentBounds.minY)
    },
    [contentBounds]
  );

  const fitToContentScale = useMemo(
    () => computeFitToContentScale(contentBox, viewportSize.width, viewportSize.height, MIN_SCALE, MAX_SCALE),
    [contentBox, MAX_SCALE, MIN_SCALE, viewportSize.height, viewportSize.width]
  );

  useEffect(() => {
    dispatch({ type: "SET_CANVAS_FIT_TO_CONTENT_SCALE", scale: fitToContentScale });
  }, [dispatch, fitToContentScale]);

  const maxZoomScale = Math.max(MAX_SCALE, fitToContentScale == null ? MAX_SCALE : fitToContentScale * 2);

  const fitBox = useCallback((box: { x: number; y: number; width: number; height: number } | undefined): boolean => {
    const renderViewBox = svgResult?.viewBox ?? baseSvgResult?.viewBox;
    if (!box || !renderViewBox || !viewportRef.current) return false;

    const free = railFreeArea(viewportRef.current);
    const scale = computeFitToContentScale(box, free.width, free.height, MIN_SCALE, MAX_SCALE);
    if (scale == null) {
      return false;
    }

    const fitLeft = free.left + (free.width - box.width * scale) / 2;
    const fitTop = free.top + (free.height - box.height * scale) / 2;
    const translateX = fitLeft - (box.x - renderViewBox.x) * scale;
    const translateY = fitTop - (box.y - renderViewBox.y) * scale;

    dispatchCanvasTransform({ translateX, translateY, scale });
    return true;
  }, [baseSvgResult, dispatchCanvasTransform, MAX_SCALE, MIN_SCALE, svgResult, viewportRef]);
  const fitToContent = useCallback((): boolean => fitBox(contentBox), [contentBox, fitBox]);

  const centerOrigin = useCallback((): boolean => {
    const viewBox = baseSvgResult?.viewBox ?? svgResult?.viewBox;
    const renderViewBox = svgResult?.viewBox ?? viewBox;
    const viewport = viewportRef.current;
    if (!viewBox || !renderViewBox || !viewport || viewport.clientWidth <= 0 || viewport.clientHeight <= 0) return false;
    const frame = coordinateFrame ?? { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    const free = railFreeArea(viewport);
    const scale = clamp(PRINTED_SIZE_SCALE, MIN_SCALE, MAX_SCALE);
    previousViewBoxRef.current = renderViewBox;
    const transform = {
      translateX: free.left + free.width / 2 + (viewBox.x - frame.e) * scale - (viewBox.x - renderViewBox.x) * scale,
      translateY: free.top + free.height / 2 - (viewBox.y + viewBox.height - frame.f) * scale - (viewBox.y - renderViewBox.y) * scale,
      scale
    };
    autoViewRef.current = transform;
    dispatchCanvasTransform(transform);
    return true;
  }, [autoViewRef, baseSvgResult, coordinateFrame, dispatchCanvasTransform, MAX_SCALE, MIN_SCALE, previousViewBoxRef, svgResult, viewportRef]);

  useEffect(() => {
    let insets = occupiedInsets();
    const recentre = () => {
      const next = occupiedInsets();
      const shiftX = ((next.left - insets.left) - (next.right - insets.right)) / 2;
      const shiftY = ((next.top - insets.top) - (next.bottom - insets.bottom)) / 2;
      insets = next;
      const current = canvasTransformRef.current;
      if (autoViewRef.current === null || !sameTransform(autoViewRef.current, current)) return;
      const moved = { translateX: current.translateX + shiftX, translateY: current.translateY + shiftY, scale: current.scale };
      autoViewRef.current = moved;
      canvasTransformRef.current = moved;
      dispatchCanvasTransform(moved);
    };
    window.addEventListener(OCCUPIED_INSETS_EVENT, recentre);
    return () => window.removeEventListener(OCCUPIED_INSETS_EVENT, recentre);
  }, [autoViewRef, canvasTransformRef, dispatchCanvasTransform]);

  const fitFrameRef = useRef<string | null>(null);
  useEffect(() => {
    fitFrameRef.current ??= JSON.stringify(restingInsets());
    const refit = () => {
      const next = JSON.stringify(restingInsets());
      if (next === fitFrameRef.current) return;
      fitFrameRef.current = next;
      if (fitToContentModeActiveRef.current) fitToContent();
    };
    window.addEventListener(OCCUPIED_INSETS_EVENT, refit);
    return () => window.removeEventListener(OCCUPIED_INSETS_EVENT, refit);
  }, [fitToContent, fitToContentModeActiveRef]);

  const activeFigureViewportKey = useMemo(
    () => makeFigureViewportKey(activeDocumentId, activeFigureId),
    [activeDocumentId, activeFigureId]
  );
  const saveFigureViewportState = useCallback(
    (key: string, transform: CanvasTransform, fitToContentActive: boolean) => {
      viewportStateByFigureKeyRef.current.set(key, {
        transform: {
          translateX: transform.translateX,
          translateY: transform.translateY,
          scale: transform.scale
        },
        fitToContentModeActive: fitToContentActive
      });
      visitedFigureKeysRef.current.add(key);
    },
    []
  );

  useEffect(() => {
    const openDocuments = new Set(tabOrder);
    for (const key of viewportStateByFigureKeyRef.current.keys()) {
      const delimiter = key.indexOf("::");
      const documentId = delimiter >= 0 ? key.slice(0, delimiter) : key;
      if (!openDocuments.has(documentId)) {
        viewportStateByFigureKeyRef.current.delete(key);
        visitedFigureKeysRef.current.delete(key);
        if (pendingFirstVisitAutoFitKeyRef.current === key) {
          pendingFirstVisitAutoFitKeyRef.current = null;
        }
      }
    }
  }, [tabOrder]);

  useLayoutEffect(() => {
    if (pendingRestore) {
      if (!renderReady || source !== pendingRestore.source || snapshotSource !== source || !baseSvgResult || !svgResult ||
          viewportSize.width <= 0 || viewportSize.height <= 0) return;
      if (pendingRestore.view === null) {
        viewportStateByFigureKeyRef.current.delete(activeFigureViewportKey);
        visitedFigureKeysRef.current.delete(activeFigureViewportKey);
        pendingFirstVisitAutoFitKeyRef.current = activeFigureViewportKey;
        dispatch({ type: "RESTORE_CANVAS_VIEWPORT", restore: null });
        return;
      }
      const { view } = pendingRestore;
      if (canvasTransform.scale !== view.scale) {
        dispatchCanvasTransform({ ...canvasTransform, scale: view.scale });
        return;
      }
      const transform = transformShowing(view, svgResult.viewBox, viewportSize);
      previousViewBoxRef.current = svgResult.viewBox;
      saveFigureViewportState(activeFigureViewportKey, transform, pendingRestore.fitToContent);
      pendingFirstVisitAutoFitKeyRef.current = null;
      previousFigureViewportKeyRef.current = activeFigureViewportKey;
      setFitToContentModeActive(pendingRestore.fitToContent);
      dispatch({ type: "SET_CANVAS_VIEW", view });
      dispatchCanvasTransform(transform);
      dispatch({ type: "RESTORE_CANVAS_VIEWPORT", restore: null });
      setInstalledViewKey(activeFigureViewportKey);
      return;
    }
    if (!renderReady || snapshotSource !== source || !baseSvgResult || !svgResult) return;
    const pendingAutoFit = pendingFirstVisitAutoFitKeyRef.current === activeFigureViewportKey;
    if (previousFigureViewportKeyRef.current === activeFigureViewportKey && !pendingAutoFit) {
      return;
    }

    const previousKey = previousFigureViewportKeyRef.current;
    if (previousKey && previousKey !== activeFigureViewportKey) {
      const previousTransform = canvasTransformRef.current;
      saveFigureViewportState(previousKey, previousTransform, fitToContentModeActiveRef.current);
    }

    const savedState = viewportStateByFigureKeyRef.current.get(activeFigureViewportKey);
    if (savedState) {
      pendingFirstVisitAutoFitKeyRef.current = null;
      if (fitToContentModeActiveRef.current !== savedState.fitToContentModeActive) {
        setFitToContentModeActive(savedState.fitToContentModeActive);
      }
      dispatchCanvasTransform(savedState.transform);
      previousFigureViewportKeyRef.current = activeFigureViewportKey;
      setInstalledViewKey(activeFigureViewportKey);
      return;
    }

    const hasVisited = visitedFigureKeysRef.current.has(activeFigureViewportKey);
    if (!hasVisited || pendingAutoFit) {
      visitedFigureKeysRef.current.add(activeFigureViewportKey);
      const fitted = contentBox !== undefined;
      if (fitToContentModeActiveRef.current !== fitted) {
        setFitToContentModeActive(fitted);
      }
      const didFit = fitted ? fitToContent() : centerOrigin();
      previousFigureViewportKeyRef.current = activeFigureViewportKey;
      if (didFit) {
        pendingFirstVisitAutoFitKeyRef.current = null;
        setInstalledViewKey(activeFigureViewportKey);
      } else {
        pendingFirstVisitAutoFitKeyRef.current = activeFigureViewportKey;
        setInstalledViewKey(null);
      }
      return;
    }

    pendingFirstVisitAutoFitKeyRef.current = null;
    previousFigureViewportKeyRef.current = activeFigureViewportKey;
    setInstalledViewKey(activeFigureViewportKey);
  }, [
    activeFigureViewportKey,
    pendingRestore, renderReady, source, snapshotSource, baseSvgResult, svgResult, dispatch,
    canvasTransform.scale, previousViewBoxRef, viewportSize.width, viewportSize.height,
    canvasTransformRef,
    dispatchCanvasTransform,
    centerOrigin,
    contentBox,
    fitToContent,
    fitToContentModeActiveRef,
    saveFigureViewportState,
    setFitToContentModeActive
  ]);

  useEffect(() => {
    if (previousFigureViewportKeyRef.current !== activeFigureViewportKey) {
      return;
    }
    if (!visitedFigureKeysRef.current.has(activeFigureViewportKey)) {
      return;
    }
    if (pendingFirstVisitAutoFitKeyRef.current === activeFigureViewportKey) {
      return;
    }
    const current = useEditorStore.getState();
    if (current.activeDocumentId !== activeDocumentId || current.activeFigureId !== activeFigureId) return;
    saveFigureViewportState(activeFigureViewportKey, current.canvasTransform, current.fitToContentModeActive);
  }, [activeDocumentId, activeFigureId, activeFigureViewportKey, canvasTransform, fitToContentModeActive, saveFigureViewportState]);

  const handledFitRequestRef = useRef(0);
  useEffect(() => {
    if (fitToContentRequestToken <= 0) {
      return;
    }
    if (fitToContentRequestToken === handledFitRequestRef.current) {
      return;
    }
    handledFitRequestRef.current = fitToContentRequestToken;
    if (!fitToContentModeActiveRef.current) {
      setFitToContentModeActive(true);
    }
    fitToContent();
  }, [fitToContent, fitToContentModeActiveRef, fitToContentRequestToken, setFitToContentModeActive]);

  const handledZoomRequestRef = useRef(0);
  useEffect(() => {
    if (zoomRequestToken <= 0) {
      return;
    }
    if (zoomRequestToken === handledZoomRequestRef.current) {
      return;
    }
    handledZoomRequestRef.current = zoomRequestToken;
    if (!zoomRequestDirection || !svgResult || !viewportRef.current) {
      return;
    }
    if (zoomRequestDirection === "selection") {
      if (fitBox(selectionBox(selectionBounds)) && fitToContentModeActiveRef.current) {
        setFitToContentModeActive(false);
      }
      return;
    }

    const currentTransform = canvasTransformRef.current;
    const centerX = viewportRef.current.clientWidth / 2;
    const centerY = viewportRef.current.clientHeight / 2;
    const zoomFactor = zoomRequestDirection === "in" ? 1.15 : 1 / 1.15;
    const nextScale = clamp(currentTransform.scale * zoomFactor, MIN_SCALE, maxZoomScale);
    if (Math.abs(nextScale - currentTransform.scale) < 1e-9) {
      return;
    }

    const svgPoint = viewportToSvgPoint(
      viewportPoint(px(centerX), px(centerY)),
      currentTransform,
      svgResult.viewBox
    );
    const translateX = centerX - (svgPoint.x - svgResult.viewBox.x) * nextScale;
    const translateY = centerY - (svgPoint.y - svgResult.viewBox.y) * nextScale;

    if (fitToContentModeActiveRef.current) {
      setFitToContentModeActive(false);
    }
    dispatchCanvasTransform({ translateX, translateY, scale: nextScale });
  }, [
    canvasTransformRef,
    dispatchCanvasTransform,
    fitBox,
    fitToContentModeActiveRef,
    maxZoomScale,
    MIN_SCALE,
    selectionBounds,
    setFitToContentModeActive,
    svgResult,
    viewportRef,
    zoomRequestDirection,
    zoomRequestToken
  ]);

  const handledZoomScaleRequestRef = useRef(0);
  useEffect(() => {
    if (zoomScaleRequestToken <= 0) {
      return;
    }
    if (zoomScaleRequestToken === handledZoomScaleRequestRef.current) {
      return;
    }
    handledZoomScaleRequestRef.current = zoomScaleRequestToken;
    if (!svgResult || !viewportRef.current || zoomScaleRequestValue == null) {
      return;
    }

    const currentTransform = canvasTransformRef.current;
    const nextScale = clamp(zoomScaleRequestValue, MIN_SCALE, maxZoomScale);
    if (Math.abs(nextScale - currentTransform.scale) < 1e-9) {
      return;
    }

    const centerX = viewportRef.current.clientWidth / 2;
    const centerY = viewportRef.current.clientHeight / 2;
    const svgPoint = viewportToSvgPoint(
      viewportPoint(px(centerX), px(centerY)),
      currentTransform,
      svgResult.viewBox
    );
    const translateX = centerX - (svgPoint.x - svgResult.viewBox.x) * nextScale;
    const translateY = centerY - (svgPoint.y - svgResult.viewBox.y) * nextScale;

    if (fitToContentModeActiveRef.current) {
      setFitToContentModeActive(false);
    }
    dispatchCanvasTransform({ translateX, translateY, scale: nextScale });
  }, [
    canvasTransformRef,
    dispatchCanvasTransform,
    fitToContentModeActiveRef,
    maxZoomScale,
    MIN_SCALE,
    setFitToContentModeActive,
    svgResult,
    viewportRef,
    zoomScaleRequestToken,
    zoomScaleRequestValue
  ]);

  useEffect(() => {
    if (!fitToContentModeActive) {
      return;
    }
    if (!fitToContentModeActiveRef.current) {
      return;
    }
    if (!svgResult) {
      return;
    }
    if (activeCanvasDragKind || activeSourceScrubSourceId) {
      return;
    }
    if (snapshotSource !== source) {
      return;
    }
    if (viewportSize.width <= 0 || viewportSize.height <= 0) {
      return;
    }
    fitToContent();
  }, [
    activeCanvasDragKind,
    activeSourceScrubSourceId,
    fitToContent,
    fitToContentModeActive,
    fitToContentModeActiveRef,
    lastEditChangeToken,
    snapshotSource,
    source,
    svgResult,
    viewportSize.height,
    viewportSize.width
  ]);

  return { maxZoomScale, viewReady: pendingRestore === null && installedViewKey === activeFigureViewportKey };
}

function selectionBox(selection: readonly SelectionBounds[]): { x: number; y: number; width: number; height: number } | undefined {
  if (selection.length === 0) return undefined;
  const minX = Math.min(...selection.map(({ bounds }) => bounds.minX));
  const minY = Math.min(...selection.map(({ bounds }) => bounds.minY));
  return {
    x: minX,
    y: minY,
    width: Math.max(1, Math.max(...selection.map(({ bounds }) => bounds.maxX)) - minX),
    height: Math.max(1, Math.max(...selection.map(({ bounds }) => bounds.maxY)) - minY)
  };
}

function computeFitToContentScale(
  fitViewBox: { width: number; height: number } | null | undefined,
  viewportWidth: number,
  viewportHeight: number,
  minScale: number,
  maxScale: number
): number | null {
  if (
    !fitViewBox ||
    viewportWidth <= 0 ||
    viewportHeight <= 0 ||
    fitViewBox.width <= 0 ||
    fitViewBox.height <= 0
  ) {
    return null;
  }
  const availableWidth = Math.max(1, viewportWidth - 44 * 2);
  const availableHeight = Math.max(1, viewportHeight - 44 * 2);
  return clamp(
    Math.min(availableWidth / fitViewBox.width, availableHeight / fitViewBox.height),
    minScale,
    maxScale
  );
}

export const FIRST_FIGURE_ID = "figure:0";

function makeFigureViewportKey(documentId: string, figureId: string | null): string {
  return `${documentId}::${figureId ?? FIRST_FIGURE_ID}`;
}

function railFreeArea(viewport: HTMLElement): { left: number; top: number; width: number; height: number } {
  const rect = viewport.getBoundingClientRect();
  const insets = restingInsets();
  const left = Math.max(0, insets.left - rect.left);
  const right = Math.max(0, insets.right - (window.innerWidth - rect.right));
  const top = Math.max(0, insets.top - rect.top);
  const bottom = Math.max(0, insets.bottom - (window.innerHeight - rect.bottom));
  return { left, top, width: Math.max(1, viewport.clientWidth - left - right), height: Math.max(1, viewport.clientHeight - top - bottom) };
}
