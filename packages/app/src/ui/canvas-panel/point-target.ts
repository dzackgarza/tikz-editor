import type { EditHandle } from "tikz-editor/semantic/types";
import type { WorldPoint } from "../coords/types";


export const POINT_TARGET_RADIUS_PX = 12;
export const POINT_HOLD_SLOP_PX = 6;
const FINGER_MAX_CONTACT_PX = 44;

export type PointTarget = { handle: EditHandle; movable: boolean };

export type PointTargetMark = { world: WorldPoint; state: "attach" | "hold" | "move"; holdMs: number };

export function resolvePointTarget(input: {
  world: WorldPoint;
  scale: number;
  handles: readonly EditHandle[];
  draggableHandleIds: ReadonlySet<string>;
  lockedSourceIds: ReadonlySet<string>;
}): PointTarget | null {
  const reach = POINT_TARGET_RADIUS_PX / Math.max(input.scale, 1e-6);
  let best: EditHandle | null = null;
  let bestDistance = reach * reach;
  for (const handle of input.handles) {
    if (handle.kind !== "path-point" && handle.kind !== "node-position") continue;
    if (handle.coordinateForm === "named") continue;
    const distance = (handle.world.x - input.world.x) ** 2 + (handle.world.y - input.world.y) ** 2;
    if (distance > bestDistance) continue;
    best = handle;
    bestDistance = distance;
  }
  if (!best) return null;
  return { handle: best, movable: input.draggableHandleIds.has(best.id) && !input.lockedSourceIds.has(best.sourceRef.sourceId) };
}

export function whenTapped(
  press: Pick<PointerEvent, "pointerId" | "clientX" | "clientY" | "timeStamp">,
  holdMs: number,
  tapped: (up: PointerEvent) => void
): void {
  const { pointerId, clientX, clientY, timeStamp } = press;
  const settle = (up: PointerEvent) => {
    if (up.pointerId !== pointerId) return;
    window.removeEventListener("pointerup", settle);
    window.removeEventListener("pointercancel", settle);
    if (up.type !== "pointerup" || Math.hypot(up.clientX - clientX, up.clientY - clientY) > POINT_HOLD_SLOP_PX) return;
    if (up.timeStamp - timeStamp >= holdMs) return;
    window.setTimeout(() => { tapped(up); }, 0);
  };
  window.addEventListener("pointerup", settle);
  window.addEventListener("pointercancel", settle);
}

export function isFingerContact(event: PointerEvent): boolean {
  return event.pointerType === "touch" && event.width <= FINGER_MAX_CONTACT_PX && event.height <= FINGER_MAX_CONTACT_PX;
}
