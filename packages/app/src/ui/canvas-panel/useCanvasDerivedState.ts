import type { LatticeTransform } from "tikz-editor/edit/snapping";
import { useMemo } from "react";
import { appendArcCommand } from "tikz-editor/semantic/path/arc";
import { applyMatrix, inverseMatrix } from "tikz-editor/semantic/transform";
import { pt, worldPoint, worldTransform } from "tikz-editor/coords/index";
import { PT_PER_CM } from "tikz-editor/edit/format";
import type { ScenePathCommand } from "tikz-editor/semantic/types";
import type { WorldPoint } from "../coords/types";
import type { SvgViewBox } from "tikz-editor/svg/types";
import type { NodeShapePresetId } from "tikz-editor/edit/inspector";
import type { CanvasTransform, ToolMode } from "../../store/types";
import { arcThroughThree, circleOnDiameter, circleThroughThree, distanceSquared, fmt, worldToSvgPoint, worldToSvgY } from "./geometry";
import { resolveBezierControlsFromBend, type BezierLattice } from "./interaction-helpers";
import { resolveAddShapeDraft, resolveAddShapeOriginFromDrag } from "./add-shape-draft";
import {
  pathToolCanClose,
  pathToolCloseRadiusWorld,
  pathToolShouldClose
} from "./path-tool";
import { resolveFreehandPreviewSegments } from "./freehand-tool";
import { smoothPolyline } from "../../original-ink";
import { useSettingsStore } from "../../settings/useSettingsStore";
import { buildAnchoredGridPreviewLines } from "./panel-helpers";
import type { ArcDraft, TapDraft, CanvasSnapshot, DragState, FreehandToolDraft, PathToolDraft, PendingBezier } from "./types";
import type { ToolPreview } from "./overlays";
import { isSelectingTool } from "../tool-config";

const TOOL_PREVIEW_CIRCLE_RADIUS_PT = 0.8 * PT_PER_CM;
const TOOL_PREVIEW_GRID_STEP_PT = PT_PER_CM;
const TOOL_PREVIEW_GRID_MAX_LINES = 120;

function wp(x: number, y: number): WorldPoint {
  return worldPoint(pt(x), pt(y));
}

export type UseCanvasDerivedStateArgs = {
  svgResult: CanvasSnapshot["svg"];
  toolMode: ToolMode;
  toolDraft: Extract<DragState, { kind: "tool-create" }> | null;
  toolCursorWorld: WorldPoint | null;
  selectedAddShape: Exclude<NodeShapePresetId, "custom">;
  freehandDraft: FreehandToolDraft | null;
  settlingInk: readonly FreehandToolDraft[];
  pathDraft: PathToolDraft | null;
  pathSegmentDraft: Extract<DragState, { kind: "tool-path-segment" }> | null;
  pendingBezier: PendingBezier | null;
  arcDraft: ArcDraft | null;
  tapDraft: TapDraft | null;
  latticeLock: boolean;
  latticeTransform?: LatticeTransform;
  bezierBendDraft: Extract<DragState, { kind: "tool-bezier-bend" }> | null;
  canvasTransform: CanvasTransform;
};

export function useCanvasDerivedState(args: UseCanvasDerivedStateArgs) {
  const {
    svgResult,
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
    latticeLock,
    latticeTransform,
    bezierBendDraft,
    canvasTransform
  } = args;
  const bezierLattice: BezierLattice = latticeLock ? { transform: latticeTransform } : null;
  const penSmoothing = useSettingsStore((state) => state.settings.toolbar.penSmoothing);

  const toolPreview = useMemo((): ToolPreview | null => {
    if (!svgResult || isSelectingTool(toolMode)) {
      return null;
    }

    if (tapDraft && toolCursorWorld) {
      const [first, second] = tapDraft.points;
      const toSvg = (point: { x: number; y: number }) => worldToSvgPoint(wp(point.x, point.y), svgResult.viewBox);
      const line = (): ToolPreview => {
        const [from, to] = [toSvg(first), toSvg(toolCursorWorld)];
        return { kind: "line", x1: from.x, y1: from.y, x2: to.x, y2: to.y, arrow: false };
      };
      const circlePreview = (circle: { center: { x: number; y: number }; radius: number }): ToolPreview => {
        const center = toSvg(circle.center);
        return { kind: "circle", cx: center.x, cy: center.y, r: circle.radius };
      };
      if (tapDraft.construction === "circle-diameter") return circlePreview(circleOnDiameter(first, toolCursorWorld));
      if (!second) return line();
      const circle = circleThroughThree(first, second, toolCursorWorld);
      if (!circle) return line();
      if (tapDraft.construction === "circle-three-points") return circlePreview(circle);
      const { startAngle, sweep } = arcThroughThree(circle.center, first, second, toolCursorWorld);
      const commands: ScenePathCommand[] = [{ kind: "M", to: first }];
      appendArcCommand(commands, first, { rx: circle.radius, ry: circle.radius, startAngle, endAngle: startAngle + sweep }, worldTransform(1, 0, 0, 1, 0, 0));
      return { kind: "path", d: encodeArcPreview(commands, svgResult.viewBox) };
    }

    if (toolMode === "addArc" && arcDraft) {
      const center = worldToSvgPoint(arcDraft.center, svgResult.viewBox);
      const cursor = toolCursorWorld ? worldToSvgPoint(toolCursorWorld, svgResult.viewBox) : center;
      if (!arcDraft.start) {
        return { kind: "line", x1: center.x, y1: center.y, x2: cursor.x, y2: cursor.y, arrow: false };
      }
      if (latticeTransform) {
        const frame = worldTransform(latticeTransform.a, latticeTransform.b, latticeTransform.c, latticeTransform.d, latticeTransform.e, latticeTransform.f);
        const inverse = inverseMatrix(frame);
        if (inverse) {
          const centerLocal = applyMatrix(inverse, arcDraft.center), startLocal = applyMatrix(inverse, arcDraft.start);
          const endLocal = applyMatrix(inverse, toolCursorWorld ?? arcDraft.start);
          const radius = Math.hypot(startLocal.x - centerLocal.x, startLocal.y - centerLocal.y);
          const startAngle = Math.atan2(startLocal.y - centerLocal.y, startLocal.x - centerLocal.x) * 180 / Math.PI;
          const rawEnd = Math.atan2(endLocal.y - centerLocal.y, endLocal.x - centerLocal.x) * 180 / Math.PI;
          const sweep = rawEnd - startAngle + Math.round(((arcDraft.sweep ?? 0) - (rawEnd - startAngle)) / 360) * 360;
          const endAngle = startAngle + sweep;
          const commands: ScenePathCommand[] = [{ kind: "M", to: arcDraft.start }];
          appendArcCommand(commands, arcDraft.start, { rx: radius, ry: radius, startAngle, endAngle }, frame);
          return { kind: "path", d: encodeArcPreview(commands, svgResult.viewBox) };
        }
      }
      const radius = Math.hypot(arcDraft.start.x - arcDraft.center.x, arcDraft.start.y - arcDraft.center.y);
      const startAngle = Math.atan2(arcDraft.start.y - arcDraft.center.y, arcDraft.start.x - arcDraft.center.x);
      const endAngle = toolCursorWorld
        ? Math.atan2(toolCursorWorld.y - arcDraft.center.y, toolCursorWorld.x - arcDraft.center.x)
        : startAngle;
      const endWorld = wp(arcDraft.center.x + radius * Math.cos(endAngle), arcDraft.center.y + radius * Math.sin(endAngle));
      const end = worldToSvgPoint(endWorld, svgResult.viewBox);
      const start = worldToSvgPoint(arcDraft.start, svgResult.viewBox);
      const delta = Math.atan2(endWorld.y - arcDraft.center.y, endWorld.x - arcDraft.center.x) - startAngle;
      return { kind: "path", d: `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${Math.abs(delta) > Math.PI ? 1 : 0} ${delta < 0 ? 1 : 0} ${end.x} ${end.y}` };
    }

    if (toolMode === "addNode" || toolMode === "addPoint" || toolMode === "addImage" || toolMode === "addMatrix" || (toolMode === "addShape" && !toolDraft)) {
      const liveWorld = toolDraft?.currentWorld ?? toolCursorWorld;
      if (!liveWorld) {
        return null;
      }
      const point = worldToSvgPoint(liveWorld, svgResult.viewBox);
      return { kind: "node", x: point.x, y: point.y };
    }

    if (toolMode === "addFreehand") {
      const marks = freehandDraft && freehandDraft.points.length >= 2 ? [...settlingInk, freehandDraft] : settlingInk;
      if (marks.length === 0) {
        if (!toolCursorWorld) {
          return null;
        }
        const point = worldToSvgPoint(toolCursorWorld, svgResult.viewBox);
        return { kind: "cursor", x: point.x, y: point.y };
      }

      const segments: Extract<ToolPreview, { kind: "freehand" }>["segments"] = [];
      for (const mark of marks) {
      let start = true;
      const smoothed = penSmoothing === 0 ? mark
        : { ...mark, points: smoothPolyline(mark.points, penSmoothing).map((point) => worldPoint(pt(point.x), pt(point.y))) };
      for (const segment of resolveFreehandPreviewSegments(smoothed)) {
        if (segment.kind === "line") {
          const from = worldToSvgPoint(segment.from, svgResult.viewBox);
          const to = worldToSvgPoint(segment.to, svgResult.viewBox);
          segments.push({
            kind: "line",
            start,
            x1: from.x,
            y1: from.y,
            x2: to.x,
            y2: to.y
          });
          start = false;
          continue;
        }

        const from = worldToSvgPoint(segment.from, svgResult.viewBox);
        const c1 = worldToSvgPoint(segment.control1, svgResult.viewBox);
        const c2 = worldToSvgPoint(segment.control2, svgResult.viewBox);
        const to = worldToSvgPoint(segment.to, svgResult.viewBox);
        segments.push({
          kind: "bezier",
          start,
          x1: from.x,
          y1: from.y,
          c1x: c1.x,
          c1y: c1.y,
          c2x: c2.x,
          c2y: c2.y,
          x2: to.x,
          y2: to.y
        });
        start = false;
      }
      }

      return { kind: "freehand", segments };
    }

    const makeBezierPreview = (startWorld: WorldPoint, endWorld: WorldPoint, bendWorld: WorldPoint): ToolPreview => {
      const controls = resolveBezierControlsFromBend(startWorld, endWorld, bendWorld, bezierLattice);
      const start = worldToSvgPoint(startWorld, svgResult.viewBox);
      const end = worldToSvgPoint(controls.endWorld, svgResult.viewBox);
      const c1 = worldToSvgPoint(controls.control1, svgResult.viewBox);
      const c2 = worldToSvgPoint(controls.control2, svgResult.viewBox);
      return {
        kind: "bezier",
        x1: start.x,
        y1: start.y,
        c1x: c1.x,
        c1y: c1.y,
        c2x: c2.x,
        c2y: c2.y,
        x2: end.x,
        y2: end.y
      };
    };

    if (toolMode === "addPath") {
      if (!pathDraft) {
        if (!toolCursorWorld) {
          return null;
        }
        const point = worldToSvgPoint(toolCursorWorld, svgResult.viewBox);
        return { kind: "cursor", x: point.x, y: point.y };
      }

      const segments: Extract<ToolPreview, { kind: "complex-path" }>["segments"] = [];
      let currentWorldPoint = pathDraft.startWorld;
      for (const segment of pathDraft.segments) {
        const from = worldToSvgPoint(currentWorldPoint, svgResult.viewBox);
        if (segment.kind === "line") {
          const to = worldToSvgPoint(segment.to, svgResult.viewBox);
          segments.push({
            kind: "line",
            x1: from.x,
            y1: from.y,
            x2: to.x,
            y2: to.y
          });
          currentWorldPoint = segment.to;
          continue;
        }

        const c1 = worldToSvgPoint(segment.control1, svgResult.viewBox);
        const c2 = worldToSvgPoint(segment.control2, svgResult.viewBox);
        const to = worldToSvgPoint(segment.to, svgResult.viewBox);
        segments.push({
          kind: "bezier",
          x1: from.x,
          y1: from.y,
          c1x: c1.x,
          c1y: c1.y,
          c2x: c2.x,
          c2y: c2.y,
          x2: to.x,
          y2: to.y
        });
        currentWorldPoint = segment.to;
      }
      if (pathSegmentDraft) {
        if (pathSegmentDraft.isBending) {
          const controls = resolveBezierControlsFromBend(
            pathSegmentDraft.startWorld,
            pathSegmentDraft.endWorld,
            pathSegmentDraft.bendWorld,
            bezierLattice
          );
          const from = worldToSvgPoint(pathSegmentDraft.startWorld, svgResult.viewBox);
          const c1 = worldToSvgPoint(controls.control1, svgResult.viewBox);
          const c2 = worldToSvgPoint(controls.control2, svgResult.viewBox);
          const to = worldToSvgPoint(pathSegmentDraft.endWorld, svgResult.viewBox);
          segments.push({
            kind: "bezier",
            x1: from.x,
            y1: from.y,
            c1x: c1.x,
            c1y: c1.y,
            c2x: c2.x,
            c2y: c2.y,
            x2: to.x,
            y2: to.y
          });
        } else {
          const from = worldToSvgPoint(pathSegmentDraft.startWorld, svgResult.viewBox);
          const to = worldToSvgPoint(pathSegmentDraft.endWorld, svgResult.viewBox);
          segments.push({
            kind: "line",
            x1: from.x,
            y1: from.y,
            x2: to.x,
            y2: to.y
          });
        }
      } else if (toolCursorWorld) {
        const closeCandidate = pathToolShouldClose(
          pathDraft,
          toolCursorWorld,
          pathToolCloseRadiusWorld(canvasTransform.scale)
        );
        const candidateTarget = closeCandidate ? pathDraft.startWorld : toolCursorWorld;
        if (distanceSquared(currentWorldPoint, candidateTarget) > 1e-6) {
          const from = worldToSvgPoint(currentWorldPoint, svgResult.viewBox);
          const to = worldToSvgPoint(candidateTarget, svgResult.viewBox);
          segments.push({
            kind: "line",
            x1: from.x,
            y1: from.y,
            x2: to.x,
            y2: to.y
          });
        }
      }

      const start = worldToSvgPoint(pathDraft.startWorld, svgResult.viewBox);
      const closeCandidate =
        toolCursorWorld != null
          ? pathToolShouldClose(pathDraft, toolCursorWorld, pathToolCloseRadiusWorld(canvasTransform.scale))
          : false;
      return {
        kind: "complex-path",
        startX: start.x,
        startY: start.y,
        closeCandidate,
        canClose: pathToolCanClose(pathDraft),
        segments
      };
    }

    if (toolMode === "addBezier" && pendingBezier) {
      const midpoint = wp(
        (pendingBezier.startWorld.x + pendingBezier.endWorld.x) / 2,
        (pendingBezier.startWorld.y + pendingBezier.endWorld.y) / 2
      );
      const bendWorld = bezierBendDraft?.currentWorld ?? toolCursorWorld ?? midpoint;
      return makeBezierPreview(pendingBezier.startWorld, pendingBezier.endWorld, bendWorld);
    }

    const liveWorld = toolDraft?.currentWorld ?? toolCursorWorld;
    if (!liveWorld) {
      return null;
    }

    if (!toolDraft) {
      const point = worldToSvgPoint(liveWorld, svgResult.viewBox);
      return { kind: "cursor", x: point.x, y: point.y };
    }

    if (toolDraft.toolMode === "addBezier") {
      const midpoint = wp(
        (toolDraft.startWorld.x + toolDraft.currentWorld.x) / 2,
        (toolDraft.startWorld.y + toolDraft.currentWorld.y) / 2
      );
      return makeBezierPreview(toolDraft.startWorld, toolDraft.currentWorld, midpoint);
    }

    const start = worldToSvgPoint(toolDraft.startWorld, svgResult.viewBox);
    const end = worldToSvgPoint(toolDraft.currentWorld, svgResult.viewBox);

    if (toolDraft.toolMode === "addLine" || toolDraft.toolMode === "addArrow") {
      return {
        kind: "line",
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
        arrow: toolDraft.toolMode === "addArrow"
      };
    }

    if (toolDraft.toolMode === "addGrid") {
      const x = Math.min(start.x, end.x);
      const y = Math.min(start.y, end.y);
      const width = Math.abs(end.x - start.x);
      const height = Math.abs(end.y - start.y);
      const minWorldX = Math.min(toolDraft.startWorld.x, toolDraft.currentWorld.x);
      const maxWorldX = Math.max(toolDraft.startWorld.x, toolDraft.currentWorld.x);
      const minWorldY = Math.min(toolDraft.startWorld.y, toolDraft.currentWorld.y);
      const maxWorldY = Math.max(toolDraft.startWorld.y, toolDraft.currentWorld.y);
      const verticalLines = buildAnchoredGridPreviewLines(
        minWorldX,
        minWorldX,
        maxWorldX,
        TOOL_PREVIEW_GRID_STEP_PT,
        TOOL_PREVIEW_GRID_MAX_LINES
      );
      const horizontalLines = buildAnchoredGridPreviewLines(
        minWorldY,
        minWorldY,
        maxWorldY,
        TOOL_PREVIEW_GRID_STEP_PT,
        TOOL_PREVIEW_GRID_MAX_LINES
      ).map((worldY) => worldToSvgY(worldY, svgResult.viewBox));
      return {
        kind: "grid",
        x,
        y,
        width,
        height,
        verticalLines,
        horizontalLines
      };
    }

    if (
      toolDraft.toolMode === "addRect" ||
      toolDraft.toolMode === "addEllipse" ||
      toolDraft.toolMode === "addShape"
    ) {
      const x = Math.min(start.x, end.x);
      const y = Math.min(start.y, end.y);
      const width = Math.abs(end.x - start.x);
      const height = Math.abs(end.y - start.y);
      if (toolDraft.toolMode === "addShape") {
        const nodeOriginWorld = resolveAddShapeOriginFromDrag(
          selectedAddShape,
          toolDraft.startWorld,
          toolDraft.currentWorld
        );
        const draft = resolveAddShapeDraft(
          selectedAddShape,
          Math.abs(toolDraft.currentWorld.x - toolDraft.startWorld.x),
          Math.abs(toolDraft.currentWorld.y - toolDraft.startWorld.y)
        );
        const localBoundsCenter = wp(
          (draft.preview.bounds.minX + draft.preview.bounds.maxX) / 2,
          (draft.preview.bounds.minY + draft.preview.bounds.maxY) / 2
        );
        const centerWorld = wp(
          nodeOriginWorld.x + localBoundsCenter.x,
          nodeOriginWorld.y + localBoundsCenter.y
        );
        const center = worldToSvgPoint(centerWorld, svgResult.viewBox);
        if (draft.preview.kind === "circle") {
          return {
            kind: "circle",
            cx: center.x,
            cy: center.y,
            r: draft.preview.radius > 1e-4 ? draft.preview.radius : TOOL_PREVIEW_CIRCLE_RADIUS_PT
          };
        }
        if (draft.preview.kind === "ellipse") {
          return {
            kind: "ellipse",
            cx: center.x,
            cy: center.y,
            rx: draft.preview.rx,
            ry: draft.preview.ry
          };
        }
        return {
          kind: "path",
          d: encodeTranslatedPathPreview(
            draft.preview.commands,
            nodeOriginWorld.x,
            nodeOriginWorld.y,
            svgResult.viewBox
          )
        };
      }
      if (toolDraft.toolMode === "addRect") {
        return {
          kind: "rect",
          x,
          y,
          width,
          height
        };
      }
      return {
        kind: "ellipse",
        cx: x + width / 2,
        cy: y + height / 2,
        rx: width / 2,
        ry: height / 2
      };
    }

    if (latticeTransform) {
      const frame = worldTransform(latticeTransform.a, latticeTransform.b, latticeTransform.c, latticeTransform.d, latticeTransform.e, latticeTransform.f);
      const inverse = inverseMatrix(frame);
      if (inverse) {
        const center = applyMatrix(inverse, toolDraft.startWorld), edge = applyMatrix(inverse, toolDraft.currentWorld);
        const radius = Math.hypot(edge.x - center.x, edge.y - center.y) || TOOL_PREVIEW_CIRCLE_RADIUS_PT;
        let from = applyMatrix(frame, wp(center.x + radius, center.y));
        const commands: ScenePathCommand[] = [{ kind: "M", to: from }];
        for (let angle = 0; angle < 360; angle += 90) {
          from = appendArcCommand(commands, from, { rx: radius, ry: radius, startAngle: angle, endAngle: angle + 90 }, frame).endpoint;
        }
        commands.push({ kind: "Z" });
        return { kind: "path", d: encodeArcPreview(commands, svgResult.viewBox) };
      }
    }
    const dx = toolDraft.currentWorld.x - toolDraft.startWorld.x;
    const dy = toolDraft.currentWorld.y - toolDraft.startWorld.y;
    const radius = Math.hypot(dx, dy);

    return {
      kind: "circle",
      cx: start.x,
      cy: start.y,
      r: radius > 1e-4 ? radius : TOOL_PREVIEW_CIRCLE_RADIUS_PT
    };
  }, [arcDraft, tapDraft, latticeTransform, latticeLock, bezierBendDraft, canvasTransform.scale, freehandDraft, settlingInk, pathDraft, penSmoothing, pathSegmentDraft, pendingBezier, selectedAddShape, svgResult, toolCursorWorld, toolDraft, toolMode]);

  return {
    toolPreview
  };
}

function encodeTranslatedPathPreview(
  commands: readonly ScenePathCommand[],
  originWorldX: number,
  originWorldY: number,
  viewBox: SvgViewBox
): string {
  const parts: string[] = [];
  for (const command of commands) {
    if (command.kind === "M" || command.kind === "L") {
      const point = worldToSvgPoint(wp(command.to.x + originWorldX, command.to.y + originWorldY), viewBox);
      parts.push(`${command.kind} ${fmt(point.x)},${fmt(point.y)}`);
      continue;
    }
    if (command.kind === "C") {
      const c1 = worldToSvgPoint(wp(command.c1.x + originWorldX, command.c1.y + originWorldY), viewBox);
      const c2 = worldToSvgPoint(wp(command.c2.x + originWorldX, command.c2.y + originWorldY), viewBox);
      const to = worldToSvgPoint(wp(command.to.x + originWorldX, command.to.y + originWorldY), viewBox);
      parts.push(`C ${fmt(c1.x)},${fmt(c1.y)} ${fmt(c2.x)},${fmt(c2.y)} ${fmt(to.x)},${fmt(to.y)}`);
      continue;
    }
    if (command.kind === "A") {
      const to = worldToSvgPoint(wp(command.to.x + originWorldX, command.to.y + originWorldY), viewBox);
      parts.push(
        `A ${fmt(command.rx)} ${fmt(command.ry)} ${fmt(command.xAxisRotation)} ${command.largeArc ? 1 : 0} ${command.sweep ? 1 : 0} ${fmt(to.x)},${fmt(to.y)}`
      );
      continue;
    }
    parts.push("Z");
  }
  return parts.join(" ");
}

function encodeArcPreview(commands: readonly ScenePathCommand[], viewBox: SvgViewBox): string {
  return commands.map((command) => {
    if (command.kind === "Z") return "Z";
    const to = worldToSvgPoint(command.to, viewBox);
    if (command.kind === "A") return `A ${command.rx} ${command.ry} ${-command.xAxisRotation} ${command.largeArc ? 1 : 0} ${command.sweep ? 0 : 1} ${to.x} ${to.y}`;
    return `${command.kind} ${to.x} ${to.y}`;
  }).join(" ");
}
