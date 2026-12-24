import { resolveSnapSettings, snapArcEndpointToLattice, type LatticeTransform, type SnapLine, type SnapSettingsPatch } from "tikz-editor/edit/snapping";
import { applyMatrix, inverseMatrix } from "tikz-editor/semantic/transform";
import { pt, worldPoint, worldTransform } from "tikz-editor/coords/index";
import type { WorldPoint } from "../coords/types";
import type { ArcDraft } from "./types";
import { nearestArcMagnetDegrees, resolveToolCreateCurrentWorld, withSnapTarget } from "./interaction-helpers";

export type ArcToolRules = {
  latticeLock: boolean;
  constrainAngle: boolean;
  bypassLattice: boolean;
  latticeTransform: LatticeTransform | undefined;
  reachWorld: number;
};

export type ArcToolPoint =
  | { point: WorldPoint; target: "engine" }
  | { point: WorldPoint; target: "none" }
  | { point: WorldPoint; target: "named"; label: string };

type ModifierKeys = { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean };

export function arcToolRules(event: ModifierKeys, constrainGeometry: boolean, settings: SnapSettingsPatch, zoom: number): ArcToolRules {
  return {
    latticeLock: Boolean(settings.latticeLock),
    constrainAngle: event.shiftKey || constrainGeometry,
    bypassLattice: event.ctrlKey || event.metaKey,
    latticeTransform: settings.latticeTransform,
    reachWorld: resolveSnapSettings(settings).thresholdPx / Math.max(zoom, 1e-6)
  };
}

export function resolveArcToolPoint(draft: ArcDraft, rawWorld: WorldPoint, snappedWorld: WorldPoint, rules: ArcToolRules): ArcToolPoint {
  if (draft.start === undefined) {
    if (!rules.constrainAngle) return { point: snappedWorld, target: "engine" };
    return { point: resolveToolCreateCurrentWorld(draft.center, snappedWorld, "addCircle", true, rules.latticeTransform), target: "named", label: "Angle" };
  }
  const t = rules.latticeTransform;
  const frame = t ? worldTransform(t.a, t.b, t.c, t.d, t.e, t.f) : worldTransform(1, 0, 0, 1, 0, 0);
  const inverse = inverseMatrix(frame);
  if (!inverse) return { point: draft.start, target: "none" };
  const center = applyMatrix(inverse, draft.center);
  const start = applyMatrix(inverse, draft.start);
  const pointer = applyMatrix(inverse, rawWorld);
  const radius = Math.hypot(start.x - center.x, start.y - center.y);
  const onCircle = (degrees: number): WorldPoint => {
    const radians = degrees * Math.PI / 180;
    return applyMatrix(frame, worldPoint(pt(center.x + radius * Math.cos(radians)), pt(center.y + radius * Math.sin(radians))));
  };
  const degrees = Math.atan2(pointer.y - center.y, pointer.x - center.x) * 180 / Math.PI;
  if (rules.constrainAngle) return { point: onCircle(Math.round(degrees / 15) * 15), target: "named", label: "Angle" };
  const free = onCircle(degrees);
  if (rules.latticeLock && !rules.bypassLattice) {
    const candidate = snapArcEndpointToLattice(draft.center, draft.start, rawWorld, t);
    if (candidate.kind === "point" && Math.hypot(candidate.point.x - free.x, candidate.point.y - free.y) <= rules.reachWorld) {
      return { point: candidate.point, target: "named", label: "Lattice" };
    }
  }
  const magnet = nearestArcMagnetDegrees(degrees);
  if (magnet !== null) return { point: onCircle(magnet), target: "named", label: "Angle" };
  return { point: free, target: "none" };
}

export function arcTargetLines(lines: readonly SnapLine[], resolved: ArcToolPoint): SnapLine[] {
  if (resolved.target === "engine") return [...lines];
  if (resolved.target === "none") return lines.filter((line) => line.type !== "target");
  return withSnapTarget(lines, resolved.point, resolved.label);
}
