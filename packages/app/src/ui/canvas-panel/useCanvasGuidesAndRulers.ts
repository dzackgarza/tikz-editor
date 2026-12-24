import { resolveFigureCoordinateFrame } from "tikz-editor/edit/coordinate-frame";
import type { EditParseOptions } from "tikz-editor/edit/parse-options";
import { applyMatrix, inverseMatrix } from "tikz-editor/semantic/transform";
import { pt, worldPoint } from "tikz-editor/coords/index";
import { useCallback, useLayoutEffect, useMemo, useState, type Dispatch, type MutableRefObject, type PointerEvent as ReactPointerEvent, type RefObject, type SetStateAction } from "react";
import { viewportPoint as makeViewportPoint, clientPoint as makeClientPoint, px } from "tikz-editor/coords/index";
import {
  buildRulerTicks,
  buildTicks,
  resolveOverlayGridSteps,
  toViewportXFromWorld,
  toViewportYFromWorld,
  viewportToWorldPoint,
  worldToSvgY,
  type RulerTick,
  type VisibleRanges
} from "./geometry";
import {
  isPointInsideRect,
  removeGuideValue,
  upsertGuideValue
} from "./panel-helpers";
import type { CanvasTransform } from "../../store/types";
import { useSettingsStore } from "../../settings/useSettingsStore";
import type { ClientPoint } from "../coords/types";
import type { GuideDragState, GuideOrientation, GuidePreview, GuidesState } from "./types";
import type { SvgViewBox } from "tikz-editor/svg/index";

export type GridLines = {
  transform?: string;
  xMin: number;
  xMax: number;
  verticalMinor: number[];
  verticalMajor: number[];
  verticalAxisX: number | null;
  horizontalMinor: number[];
  horizontalMajor: number[];
  horizontalAxisY: number | null;
  yMin: number;
  yMax: number;
};

export type UseCanvasGuidesAndRulersArgs = {
  source?: string;
  parseOptions?: EditParseOptions;
  showGuides: boolean;
  guides: GuidesState;
  guidePreview: GuidePreview | null;
  latticeLock: boolean;
  snapObjects: boolean;
  snapAlignment: boolean;
  gridMinorTargetPx: number;
  canvasTransform: CanvasTransform;
  svgResult: { viewBox: SvgViewBox } | null;
  visibleRanges: VisibleRanges | null;
  showGrid: boolean;
  showRulers: boolean;
  viewportRef: RefObject<HTMLDivElement | null>;
  topRulerRef: RefObject<SVGSVGElement | null>;
  svgResultRef: MutableRefObject<{ viewBox: SvgViewBox } | null>;
  canvasTransformRef: MutableRefObject<CanvasTransform>;
  guideDragRef: MutableRefObject<GuideDragState | null>;
  setGuidePreview: Dispatch<SetStateAction<GuidePreview | null>>;
  LEFT_RULER_DRAG_SOURCE_WIDTH_PX: number;
};

export function useCanvasGuidesAndRulers(args: UseCanvasGuidesAndRulersArgs) {
  const {
    source,
    parseOptions,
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
  } = args;

  const latticeTransform = useMemo(() => source != null ? resolveFigureCoordinateFrame(source, parseOptions) : undefined, [source, parseOptions]);
  const latticeRanges = useMemo(() => {
    if (!visibleRanges || !latticeTransform) return visibleRanges;
    const inverse = inverseMatrix(latticeTransform);
    if (!inverse) return visibleRanges;
    const corners = [visibleRanges.worldMinX, visibleRanges.worldMaxX].flatMap((x) => [visibleRanges.worldMinY, visibleRanges.worldMaxY].map((y) => applyMatrix(inverse, worldPoint(pt(x), pt(y)))));
    return { ...visibleRanges, worldMinX: Math.min(...corners.map((point) => point.x)), worldMaxX: Math.max(...corners.map((point) => point.x)), worldMinY: Math.min(...corners.map((point) => point.y)), worldMaxY: Math.max(...corners.map((point) => point.y)) };
  }, [visibleRanges, latticeTransform]);

  const snapGuideInput = useMemo(
    () => ({
      x: showGuides && snapAlignment ? guides.vertical : [],
      y: showGuides && snapAlignment ? guides.horizontal : []
    }),
    [guides.horizontal, guides.vertical, showGuides, snapAlignment]
  );

  const snapSettingsPatch = useMemo(
    () => ({
      latticeLock,
      latticeTransform,
      objects: {
        enabled: snapObjects
      },
      points: {
        enabled: snapAlignment
      },
      gaps: {
        enabled: snapAlignment
      }
    }),
    [latticeTransform, latticeLock, snapObjects, snapAlignment]
  );

  const renderedGuides = useMemo(() => {
    const vertical = [...guides.vertical];
    const horizontal = [...guides.horizontal];

    if (guidePreview) {
      if (guidePreview.hideValue != null) {
        if (guidePreview.orientation === "vertical") {
          removeGuideValue(vertical, guidePreview.hideValue);
        } else {
          removeGuideValue(horizontal, guidePreview.hideValue);
        }
      }

      if (guidePreview.visible !== false) {
        if (guidePreview.orientation === "vertical") {
          upsertGuideValue(vertical, guidePreview.value);
        } else {
          upsertGuideValue(horizontal, guidePreview.value);
        }
      }
    }

    return {
      vertical: vertical.sort((a, b) => a - b),
      horizontal: horizontal.sort((a, b) => a - b)
    };
  }, [guidePreview, guides.horizontal, guides.vertical]);

  const overlayGridSteps = useMemo(
    () => resolveOverlayGridSteps(canvasTransform.scale, gridMinorTargetPx),
    [canvasTransform.scale, gridMinorTargetPx]
  );

  const latticeTicks = useMemo(() => {
    if (!svgResult || !latticeRanges) {
      return {
        topTicks: [] as RulerTick[],
        leftTicks: [] as RulerTick[]
      };
    }

    const { majorStep, minorStep } = overlayGridSteps;
    const topTicks = buildTicks(
      latticeRanges.worldMinX,
      latticeRanges.worldMaxX,
      minorStep,
      majorStep,
      (value) => toViewportXFromWorld(latticeTransform ? latticeTransform.a * value + latticeTransform.e : value, svgResult.viewBox, canvasTransform)
    );

    const leftTicks = buildTicks(
      latticeRanges.worldMinY,
      latticeRanges.worldMaxY,
      minorStep,
      majorStep,
      (value) => toViewportYFromWorld(latticeTransform ? latticeTransform.d * value + latticeTransform.f : value, svgResult.viewBox, canvasTransform)
    );

    return { topTicks, leftTicks };
  }, [latticeTransform, canvasTransform, overlayGridSteps, svgResult, latticeRanges]);

  const uiFontSizePx = useSettingsStore((s) => s.settings.general.uiFontSizePx);
  const [labelFontPx, setLabelFontPx] = useState<number | null>(null);
  useLayoutEffect(() => {
    const ruler = topRulerRef.current;
    setLabelFontPx(ruler ? parseFloat(getComputedStyle(ruler).fontSize) : null);
  }, [topRulerRef, showRulers, uiFontSizePx]);

  const rulers = useMemo(() => {
    if (!svgResult || !visibleRanges || labelFontPx === null) {
      return {
        topTicks: [] as RulerTick[],
        leftTicks: [] as RulerTick[]
      };
    }
    return {
      topTicks: buildRulerTicks(visibleRanges.worldMinX, visibleRanges.worldMaxX, canvasTransform.scale, labelFontPx, (value) =>
        toViewportXFromWorld(value, svgResult.viewBox, canvasTransform)
      ),
      leftTicks: buildRulerTicks(visibleRanges.worldMinY, visibleRanges.worldMaxY, canvasTransform.scale, labelFontPx, (value) =>
        toViewportYFromWorld(value, svgResult.viewBox, canvasTransform)
      )
    };
  }, [canvasTransform, svgResult, visibleRanges, labelFontPx]);

  const gridLines = useMemo((): GridLines | null => {
    if (!svgResult || !visibleRanges || !showGrid) return null;

    const verticalMinor: number[] = [];
    const verticalMajor: number[] = [];
    let verticalAxisX: number | null = null;
    for (const tick of latticeTicks.topTicks) {
      if (isZeroGridValue(tick.worldValue)) {
        verticalAxisX = tick.worldValue;
        continue;
      }
      if (tick.major) {
        verticalMajor.push(tick.worldValue);
      } else {
        verticalMinor.push(tick.worldValue);
      }
    }

    const horizontalMinor: number[] = [];
    const horizontalMajor: number[] = [];
    let horizontalAxisY: number | null = null;
    for (const tick of latticeTicks.leftTicks) {
      const svgY = worldToSvgY(tick.worldValue, svgResult.viewBox);
      if (isZeroGridValue(tick.worldValue)) {
        horizontalAxisY = svgY;
        continue;
      }
      if (tick.major) {
        horizontalMajor.push(svgY);
      } else {
        horizontalMinor.push(svgY);
      }
    }

    const frame = latticeTransform;
    const k = 2 * svgResult.viewBox.y + svgResult.viewBox.height;
    return {
      transform: frame ? `matrix(${frame.a},${-frame.b},${-frame.c},${frame.d},${frame.c * k + frame.e},${k * (1 - frame.d) - frame.f})` : undefined,
      xMin: latticeRanges?.worldMinX ?? visibleRanges.worldMinX,
      xMax: latticeRanges?.worldMaxX ?? visibleRanges.worldMaxX,
      verticalMinor,
      verticalMajor,
      verticalAxisX,
      horizontalMinor,
      horizontalMajor,
      horizontalAxisY,
      yMin: worldToSvgY(latticeRanges?.worldMaxY ?? visibleRanges.worldMaxY, svgResult.viewBox),
      yMax: worldToSvgY(latticeRanges?.worldMinY ?? visibleRanges.worldMinY, svgResult.viewBox)
    };
  }, [latticeTransform, latticeRanges, latticeTicks, showGrid, svgResult, visibleRanges]);

  const resolveGuideFromClient = useCallback(
    (orientation: GuideOrientation, clientPoint: ClientPoint): { value: number; overViewport: boolean } | null => {
      const viewport = viewportRef.current;
      const currentSvg = svgResultRef.current;
      if (!viewport || !currentSvg) {
        return null;
      }

      const rect = viewport.getBoundingClientRect();
      const viewportPoint = makeViewportPoint(px(clientPoint.x - rect.left), px(clientPoint.y - rect.top));
      const world = viewportToWorldPoint(viewportPoint, canvasTransformRef.current, currentSvg.viewBox);
      return {
        value: orientation === "vertical" ? world.x : world.y,
        overViewport: isPointInsideRect(clientPoint, rect)
      };
    },
    [canvasTransformRef, svgResultRef, viewportRef]
  );

  const isPointerOverGuideDeleteZone = useCallback(
    (orientation: GuideOrientation, clientPoint: ClientPoint): boolean => {
      const viewportRect = viewportRef.current?.getBoundingClientRect();
      if (!viewportRect) {
        return false;
      }
      if (orientation === "horizontal") {
        return clientPoint.y <= viewportRect.top + 0.5;
      }
      return clientPoint.x <= viewportRect.left + 0.5;
    },
    [viewportRef]
  );

  const onGuidePointerDown = useCallback(
    (event: ReactPointerEvent<SVGLineElement>, orientation: GuideOrientation, value: number) => {
      if (!showGuides) {
        return;
      }
      if (event.button !== 0) {
        return;
      }
      const clientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
      const guide = resolveGuideFromClient(orientation, clientPoint);
      if (!guide) {
        return;
      }

      viewportRef.current?.focus({ preventScroll: true });
      guideDragRef.current = {
        pointerId: event.pointerId,
        orientation,
        source: "guide",
        sourceValue: value,
        value: guide.value,
        overViewport: guide.overViewport,
        overDeleteZone: isPointerOverGuideDeleteZone(orientation, clientPoint)
      };
      setGuidePreview(
        guide.overViewport
          ? { orientation, value: guide.value, hideValue: value }
          : null
      );
      document.body.classList.add(
        orientation === "horizontal" ? "is-dragging-guide-horizontal" : "is-dragging-guide-vertical"
      );
      event.preventDefault();
      event.stopPropagation();
    },
    [guideDragRef, isPointerOverGuideDeleteZone, resolveGuideFromClient, setGuidePreview, showGuides, viewportRef]
  );

  const onTopRulerPointerDown = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (!showGuides) {
        return;
      }
      if (event.button !== 0) {
        return;
      }
      const clientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
      const guide = resolveGuideFromClient("horizontal", clientPoint);
      if (!guide) {
        return;
      }

      viewportRef.current?.focus({ preventScroll: true });
      guideDragRef.current = {
        pointerId: event.pointerId,
        orientation: "horizontal",
        source: "ruler",
        value: guide.value,
        overViewport: guide.overViewport,
        overDeleteZone: false
      };
      setGuidePreview(guide.overViewport ? { orientation: "horizontal", value: guide.value } : null);
      document.body.classList.add("is-dragging-guide-horizontal");
      event.preventDefault();
      event.stopPropagation();
    },
    [guideDragRef, resolveGuideFromClient, setGuidePreview, showGuides, viewportRef]
  );

  const onLeftRulerPointerDown = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (!showGuides) {
        return;
      }
      if (event.button !== 0) {
        return;
      }

      const rect = event.currentTarget.getBoundingClientRect();
      const viewportPoint = makeViewportPoint(px(event.clientX - rect.left), px(event.clientY - rect.top));
      if (viewportPoint.x < rect.width - LEFT_RULER_DRAG_SOURCE_WIDTH_PX) {
        return;
      }

      const clientPoint = makeClientPoint(px(event.clientX), px(event.clientY));
      const guide = resolveGuideFromClient("vertical", clientPoint);
      if (!guide) {
        return;
      }

      viewportRef.current?.focus({ preventScroll: true });
      guideDragRef.current = {
        pointerId: event.pointerId,
        orientation: "vertical",
        source: "ruler",
        value: guide.value,
        overViewport: guide.overViewport,
        overDeleteZone: false
      };
      setGuidePreview(guide.overViewport ? { orientation: "vertical", value: guide.value } : null);
      document.body.classList.add("is-dragging-guide-vertical");
      event.preventDefault();
      event.stopPropagation();
    },
    [LEFT_RULER_DRAG_SOURCE_WIDTH_PX, guideDragRef, resolveGuideFromClient, setGuidePreview, showGuides, viewportRef]
  );

  return {
    snapGuideInput,
    snapSettingsPatch,
    renderedGuides,
    overlayGridSteps,
    rulers,
    gridLines,
    resolveGuideFromClient,
    isPointerOverGuideDeleteZone,
    onGuidePointerDown,
    onTopRulerPointerDown,
    onLeftRulerPointerDown
  };
}

function isZeroGridValue(value: number): boolean {
  return Math.abs(value) < 1e-8;
}
