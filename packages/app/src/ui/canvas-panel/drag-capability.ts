import type { EditHandle } from "tikz-editor/semantic/types";

export type DragCapability = {
  draggableHandleIds: ReadonlySet<string>;
  draggableSourceIds: ReadonlySet<string>;
};

export function computeDragCapability(editHandles: readonly EditHandle[]): DragCapability {
  const handlesById = new Map<string, EditHandle>();
  for (const handle of editHandles) {
    if (!handlesById.has(handle.id)) handlesById.set(handle.id, handle);
  }
  const rewriteTargetsByHandleId = new Map<string, EditHandle | null>();
  const targetIdsBySpan = new Map<string, Set<string>>();
  for (const handle of editHandles) {
    const rewriteTarget = handle.rewriteTargetHandleId ? handlesById.get(handle.rewriteTargetHandleId) ?? null : handle;
    rewriteTargetsByHandleId.set(handle.id, rewriteTarget);
  }
  for (const handle of editHandles) {
    const rewriteTarget = rewriteTargetsByHandleId.get(handle.id) ?? null;
    if (!rewriteTarget) continue;
    const key = spanKey(rewriteTarget);
    const ids = targetIdsBySpan.get(key);
    if (ids) ids.add(rewriteTarget.id);
    else targetIdsBySpan.set(key, new Set([rewriteTarget.id]));
  }
  const hasConflictingRewriteTarget = (rewriteTarget: EditHandle): boolean =>
    (targetIdsBySpan.get(spanKey(rewriteTarget))?.size ?? 0) > 1;

  const draggableHandleIds = new Set<string>();
  for (const handle of editHandles) {
    const rewriteTarget = rewriteTargetsByHandleId.get(handle.id) ?? null;
    if (!rewriteTarget) {
      continue;
    }
    if (rewriteTarget.rewriteMode === "unsupported") {
      if (!isNamedEndpointDetachHandle(handle)) {
        continue;
      }
      if (hasConflictingRewriteTarget(rewriteTarget)) {
        continue;
      }
      draggableHandleIds.add(handle.id);
      continue;
    }
    if (hasConflictingRewriteTarget(rewriteTarget)) {
      continue;
    }
    draggableHandleIds.add(handle.id);
  }

  const handlesBySourceId = new Map<string, EditHandle[]>();
  for (const handle of editHandles) {
    const sourceId = handle.sourceRef.sourceId;
    const existing = handlesBySourceId.get(sourceId);
    if (existing) {
      existing.push(handle);
    } else {
      handlesBySourceId.set(sourceId, [handle]);
    }
  }

  const draggableSourceIds = new Set<string>();
  for (const [sourceId, handles] of handlesBySourceId) {
    if (handles.length === 0) {
      continue;
    }
    const sourceFullyRewritable = handles.every((handle) => {
      const rewriteTarget = rewriteTargetsByHandleId.get(handle.id) ?? null;
      if (!rewriteTarget || rewriteTarget.rewriteMode === "unsupported") {
        return false;
      }
      return !hasConflictingRewriteTarget(rewriteTarget);
    });
    if (sourceFullyRewritable) {
      draggableSourceIds.add(sourceId);
    }
  }

  return { draggableHandleIds, draggableSourceIds };
}

function isNamedEndpointDetachHandle(handle: EditHandle): boolean {
  return handle.kind === "path-point" && handle.coordinateForm === "named";
}

function spanKey(handle: EditHandle): string {
  const span = handle.sourceRef.sourceSpan;
  return `${span.from}:${span.to}`;
}
