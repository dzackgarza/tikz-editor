import { ZoomDisplayControl } from "./ZoomDisplayControl";
import { useEditorStore } from "../store/store";
import type { CanvasDragKind, ToolMode } from "../store/types";
import { getModifierKeyLabels, type ModifierKeyLabels } from "./key-labels";
import { useFrameTimingStats } from "./useFrameTimingStats";
import css from "./StatusBar.module.css";

export function StatusBar() {
  const snapshot = useEditorStore((s) => s.snapshot);
  const activeFigureId = useEditorStore((s) => s.activeFigureId);
  const currentDocument = useEditorStore((s) => s.documents[s.activeDocumentId] ?? null);
  const selectedIds = useEditorStore((s) => s.selectedElementIds);
  const pendingRequestId = useEditorStore((s) => s.pendingRequestId);
  const toolMode = useEditorStore((s) => s.toolMode);
  const activeCanvasDragKind = useEditorStore((s) => s.activeCanvasDragKind);
  const activeSourceScrubSourceId = useEditorStore((s) => s.activeSourceScrubSourceId);

  const showPerf = import.meta.env.DEV;
  const perfStats = useFrameTimingStats(activeCanvasDragKind, showPerf);

  const parseResult = snapshot.parseResult;
  const semanticResult = snapshot.semanticResult;
  const incrementalInfo = snapshot.incremental;

  const parseDiags = parseResult?.diagnostics ?? [];
  const semanticDiags = semanticResult?.diagnostics ?? [];
  const allDiags = [...parseDiags, ...semanticDiags];
  const errorCount = allDiags.filter((d) => d.severity === "error").length;
  const warnCount = allDiags.filter((d) => d.severity === "warning").length;

  const elementCount = snapshot.scene?.elements.length ?? 0;
  const selectedCount = selectedIds.size;
  const figures = snapshot.figures;
  const activeFigureIndex = activeFigureId ? figures.findIndex((figure) => figure.id === activeFigureId) : -1;
  const showFigureContext = figures.length > 1 && activeFigureIndex >= 0;
  const perfClassName =
    perfStats.maxFrameMs != null && perfStats.maxFrameMs >= 40
      ? css.error
      : perfStats.p95FrameMs != null && perfStats.p95FrameMs >= 20
        ? css.warning
        : css.ok;
  const perfSummary = perfStats.frameCount === 0
    ? "warming…"
    : `${formatPerf(perfStats.fps, 0)} fps · p95 ${formatPerf(perfStats.p95FrameMs)} ms · max ${formatPerf(perfStats.maxFrameMs)} ms`;
  const dragSummary = perfStats.dragFrameCount > 0
    ? ` · drag max ${formatPerf(perfStats.dragMaxFrameMs)} ms${activeCanvasDragKind ? ` (${activeCanvasDragKind})` : ""}`
    : "";
  const showIncrementalFallback =
    showPerf &&
    incrementalInfo != null &&
    (
      (incrementalInfo.parseStrategy === "full" &&
        incrementalInfo.parseFallbackReason !== undefined &&
        incrementalInfo.parseFallbackReason !== "no-previous-cache") ||
      (incrementalInfo.strategy === "full" &&
        incrementalInfo.fallbackReason !== "no-previous-cache")
    );
  const incrementalFallbackClass =
    incrementalInfo?.parseFallbackReason === "runtime-error" ||
    incrementalInfo?.fallbackReason === "runtime-error" ||
    incrementalInfo?.fallbackReason === "restore-failed"
      ? css.error
      : css.warning;
  const incrementalFallbackReason = [
    incrementalInfo?.parseStrategy === "full" && incrementalInfo.parseFallbackReason
      ? `parser ${incrementalInfo.parseFallbackReason}`
      : null,
    incrementalInfo?.strategy === "full" && incrementalInfo.fallbackReason
      ? `semantic ${incrementalInfo.fallbackReason}`
      : null
  ].filter(Boolean).join(" + ") || "unknown";
  const modifierHint = resolveModifierHint(
    activeCanvasDragKind,
    activeSourceScrubSourceId,
    toolMode,
    getModifierKeyLabels()
  );

  return (
    <div className={css.bar} data-testid="status-bar" data-select="chrome">
      <div className={css.group}>
        {showFigureContext && (
          <div className={css.cell}>
            <span>Figure {activeFigureIndex + 1} of {figures.length}</span>
          </div>
        )}

        <div className={css.cell}>
          <span>{elementCount} object{elementCount === 1 ? "" : "s"}</span>
        </div>

        {selectedCount > 0 && (
          <div className={css.cell}>
            <span>{selectedCount} selected</span>
          </div>
        )}

        {showPerf && (
          <div className={css.cell}>
            <span className={css.label}>Perf:</span>
            <span className={perfClassName}>
              {perfSummary}
              {dragSummary}
            </span>
          </div>
        )}

        {showIncrementalFallback && (
          <div className={css.cell}>
            <span className={css.label}>Inc:</span>
            <span className={incrementalFallbackClass}>
              fallback ({incrementalFallbackReason})
            </span>
          </div>
        )}

        {modifierHint && (
          <div className={css.cell}>
            <span className={css.label}>Modifiers:</span>
            <span className={css.hint}>{modifierHint}</span>
          </div>
        )}
      </div>

      <div className={css.spacer} />

      <div className={css.group}>
        {currentDocument?.dirty && (
          <div className={css.cell}>
            <span>Unsaved</span>
          </div>
        )}

        {currentDocument?.externalChangeStatus && currentDocument.externalChangeStatus !== "none" ? (
          <div className={css.cell}>
            <span className={css.warning}>
              {currentDocument.externalChangeStatus === "changed"
                ? "Changed on disk"
                : currentDocument.externalChangeStatus === "missing"
                  ? "File missing"
                  : currentDocument.externalChangeStatus === "permission-needed"
                    ? "File permission needed"
                    : "File sync error"}
            </span>
          </div>
        ) : null}

        {pendingRequestId && (
          <div className={css.cell}>
            <span>Computing...</span>
          </div>
        )}

        {errorCount > 0 && (
          <div className={css.cell}>
            <span className={css.error}>{errorCount} error{errorCount !== 1 ? "s" : ""}</span>
          </div>
        )}

        {warnCount > 0 && (
          <div className={css.cell}>
            <span className={css.warning}>{warnCount} warning{warnCount !== 1 ? "s" : ""}</span>
          </div>
        )}

        <ZoomDisplayControl triggerClassName={css.zoomAction} />
      </div>
    </div>
  );
}

function formatPerf(value: number | null, digits = 1): string {
  return value == null ? "—" : value.toFixed(digits);
}

function resolveModifierHint(
  activeCanvasDragKind: CanvasDragKind | null,
  activeSourceScrubSourceId: string | null,
  toolMode: ToolMode,
  keys: ModifierKeyLabels
): string | null {
  if (activeSourceScrubSourceId) {
    return `${keys.shift} adjust numbers more slowly · ${keys.alt} adjust numbers faster`;
  }

  switch (activeCanvasDragKind) {
    case "rotate":
      return `${keys.shift} snap to 15° increments · ${keys.primary} ignore snapping · ${keys.alt} rotate around center`;
    case "resize":
      return `${keys.shift} keep proportions`;
    case "element":
      return `${keys.primary} ignore snapping`;
    case "handle":
      return `${keys.primary} ignore snapping`;
    case "tool-create":
      return resolveToolCreateModifierHint(toolMode, keys);
    case "marquee":
      return `${keys.shift} or ${keys.primary} add to selection`;
    case "pan":
    case null:
      return null;
  }
}

function resolveToolCreateModifierHint(toolMode: ToolMode, keys: ModifierKeyLabels): string {
  const snapHint = `${keys.primary} ignore snapping`;
  switch (toolMode) {
    case "addRect":
      return `${keys.shift} draw a square · ${snapHint}`;
    case "addEllipse":
      return `${keys.shift} draw a circle · ${snapHint}`;
    case "addGrid":
      return `${keys.shift} draw a square grid · ${snapHint}`;
    case "select":
    case "lasso":
    case "erase":
    case "magnify":
    case "addBucket":
    case "addNode":
    case "addPoint":
    case "addImage":
    case "addMatrix":
    case "addShape":
    case "addPath":
    case "addFreehand":
    case "addLine":
    case "addCircle":
    case "addArc":
    case "addArrow":
    case "addBezier":
      return snapHint;
  }
}
