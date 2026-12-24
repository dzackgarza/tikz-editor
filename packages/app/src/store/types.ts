import type { SessionSnapshot } from "../compute";
import type { EditAction, EditActionResult } from "tikz-editor/edit/actions";
import type { SourcePatch } from "tikz-editor/edit/types";
import type { NodeShapePresetId } from "tikz-editor/edit/inspector";
import type {
  AssistantItem,
  AssistantPendingApproval,
  AssistantThreadState,
  AssistantTurnStatus
} from "../platform/types";

export type ToolMode =
  | "select"
  | "lasso"
  | "erase"
  | "magnify"
  | "addBucket"
  | "addNode"
  | "addPoint"
  | "addImage"
  | "addMatrix"
  | "addShape"
  | "addPath"
  | "addFreehand"
  | "addLine"
  | "addGrid"
  | "addRect"
  | "addEllipse"
  | "addCircle"
  | "addArc"
  | "addArrow"
  | "addBezier";
export type CanvasDragKind = "element" | "resize" | "rotate" | "handle" | "pan" | "marquee" | "tool-create";
export type CanvasAid = "grid" | "rulers" | "guides" | "transparencyGrid" | "documentBounds";
export type ZoomRequestDirection = "in" | "out" | "selection";

export type DeveloperLogEntry = {
  id: string;
  atIso: string;
  source: "compute" | "editing" | "snap" | "ui";
  level: "info" | "warning" | "error";
  message: string;
  data?: unknown;
};

export type DeveloperSnapDebugState = {
  atIso: string;
  phase: string;
  note: string | null;
  snapshotMatchesSource: boolean;
  dragKind: string | null;
  rawPoint: unknown;
  rawDelta: unknown;
  snappedPoint: unknown;
  snappedDelta: unknown;
  offset: unknown;
  context: unknown;
  lineCount: number;
  lineSummary: unknown[];
};

export type CanvasTransform = {
  translateX: number;
  translateY: number;
  scale: number;
};

export type CanvasView = {
  scale: number;
  centerX: number;
  centerY: number;
};

export type HistoryEntry = {
  kind:
    | "move"
    | "move-handle"
    | "path-edit"
    | "set-property"
    | "add-element"
    | "delete"
    | "resize"
    | "reorder"
    | "align"
    | "distribute"
    | "flatten-foreach"
    | "freehand-fit";
  label: string;
  mergeKey?: string;
  backward: SourcePatch[];
  forward: SourcePatch[];
  sourceBefore: string;
  sourceAfter: string;
  selectedElementIdsBefore?: string[];
  selectedElementIdsAfter?: string[];
};

export type DocumentFileRef = {
  kind: "virtual" | "file" | "browser-file";
  name: string;
  handleId?: string;
  path?: string;
  provider?: "browser-fsa" | "download" | "desktop-fs";
};

export type FileRevision = {
  mtimeMs?: number;
  size?: number;
  hash: string;
};

export type ExternalChangeStatus = "none" | "changed" | "missing" | "permission-needed" | "error";

export type StatementMark = { from: number; to: number; text: string };

export type DocumentSession = {
  id: string;
  title: string;
  source: string;
  sourceRevision: number;
  activeFigureId: string | null;
  hasInitializedFigureSelection: boolean;
  snapshot: SessionSnapshot;
  pendingRequestId: string | null;
  lastEditChangedSourceIds: string[] | null;
  lastEditChangeToken: number;
  lastEditPatches: ReadonlyArray<{ oldSpan: { from: number; to: number }; newSpan: { from: number; to: number }; replacement: string }> | null;
  lastEditPatchBaseRevision: number | null;
  lastEditWarningMessage: string | null;
  lastEditWarningToken: number;
  lastStep: HistoryEntry | null;
  historyStep: number;
  selectedElementIds: ReadonlySet<string>;
  lockedStatements: StatementMark[];
  hiddenStatements: StatementMark[];
  focusedScopeId: string | null;
  activeHandleId: string | null;
  fileRef: DocumentFileRef | null;
  savedSource: string;
  dirty: boolean;
  diskRevision: FileRevision | null;
  lastKnownDiskSource: string | null;
  externalChangeStatus: ExternalChangeStatus;
  assistantThreadId: string | null;
  assistantWorkspacePath: string | null;
  assistantFigurePath: string | null;
  assistantPreviewPath: string | null;
  assistantItems: AssistantItem[];
  assistantPendingApprovals: AssistantPendingApproval[];
  assistantTurnStatus: AssistantTurnStatus;
  assistantCurrentTurnId: string | null;
  assistantLockReason: string | null;
  assistantLastSourceRevision: string | null;
  assistantError: string | null;
};

export type WorkspacePersistedState = {
  workspaceVersion: number;
  documents: Record<string, DocumentSession>;
  tabOrder: string[];
  activeDocumentId: string;
  recentDocumentIds: string[];
};

export type WorkspaceEphemeralState = {
  toolMode: ToolMode;
  canvasTransform: CanvasTransform;
  canvasView: CanvasView | null;
  pendingViewportRestore: { source: string; view: CanvasView | null; fitToContent: boolean } | null;
  hoveredElementId: string | null;
  activeCanvasDragKind: CanvasDragKind | null;
  activeSourceScrubSourceId: string | null;
  activeCanvasTextEditSourceId: string | null;
  showGrid: boolean;
  showTransparencyGrid: boolean;
  showRulers: boolean;
  showGuides: boolean;
  showDocumentBounds: boolean;
  bucketFillColor: string;
  selectedAddShape: Exclude<NodeShapePresetId, "custom">;
  selectedAddMatrixRows: number;
  selectedAddMatrixColumns: number;
  creationStrokeColor: string;
  creationFillColor: string;
  fitToContentRequestToken: number;
  fitToContentModeActive: boolean;
  canvasFitToContentScale: number | null;
  zoomRequestToken: number;
  zoomRequestDirection: ZoomRequestDirection | null;
  zoomScaleRequestToken: number;
  zoomScaleRequestValue: number | null;

  showSourcePanel: boolean;
  showInspectorPanel: boolean;
  showObjectsPanel: boolean;
  showStylesPanel: boolean;
  showFiguresPanel: boolean;
  showAssistantPanel: boolean;
  rightSidebarTab: "inspector" | "objects" | "styles" | "assistant";

  showDevPanel: boolean;
  developerLogs: DeveloperLogEntry[];
  snapDebug: DeveloperSnapDebugState | null;
};

export type EditorState = {
  source: string;
  sourceRevision: number;
  activeFigureId: string | null;
  snapshot: SessionSnapshot;
  pendingRequestId: string | null;
  lastEditChangedSourceIds: string[] | null;
  lastEditChangeToken: number;
  lastEditPatches: ReadonlyArray<{ oldSpan: { from: number; to: number }; newSpan: { from: number; to: number }; replacement: string }> | null;
  lastEditPatchBaseRevision: number | null;
  lastEditWarningMessage: string | null;
  lastEditWarningToken: number;

  lastStep: HistoryEntry | null;
  historyStep: number;

  selectedElementIds: ReadonlySet<string>;
  lockedElementIds: ReadonlySet<string>;
  hiddenElementIds: ReadonlySet<string>;
  focusedScopeId: string | null;
  activeHandleId: string | null;
  activeDocumentId: string;
  tabOrder: string[];
  documents: Record<string, DocumentSession>;
  workspaceVersion: number;
  recentDocumentIds: string[];

  toolMode: ToolMode;
  canvasTransform: CanvasTransform;
  canvasView: CanvasView | null;
  pendingViewportRestore: { source: string; view: CanvasView | null; fitToContent: boolean } | null;
  hoveredElementId: string | null;
  activeCanvasDragKind: CanvasDragKind | null;
  activeSourceScrubSourceId: string | null;
  activeCanvasTextEditSourceId: string | null;
  showGrid: boolean;
  showTransparencyGrid: boolean;
  showRulers: boolean;
  showGuides: boolean;
  showDocumentBounds: boolean;
  bucketFillColor: string;
  selectedAddShape: Exclude<NodeShapePresetId, "custom">;
  selectedAddMatrixRows: number;
  selectedAddMatrixColumns: number;
  creationStrokeColor: string;
  creationFillColor: string;
  fitToContentRequestToken: number;
  fitToContentModeActive: boolean;
  canvasFitToContentScale: number | null;
  zoomRequestToken: number;
  zoomRequestDirection: ZoomRequestDirection | null;
  zoomScaleRequestToken: number;
  zoomScaleRequestValue: number | null;

  showSourcePanel: boolean;
  showInspectorPanel: boolean;
  showObjectsPanel: boolean;
  showStylesPanel: boolean;
  showFiguresPanel: boolean;
  showAssistantPanel: boolean;
  rightSidebarTab: "inspector" | "objects" | "styles" | "assistant";

  showDevPanel: boolean;
  developerLogs: DeveloperLogEntry[];
  snapDebug: DeveloperSnapDebugState | null;
};

export type EditorAction =
  | { type: "CODE_EDITED"; source: string }
  | { type: "SOURCE_REPLACED"; source: string; selectedElementIds: ReadonlySet<string> }
  | { type: "SET_ACTIVE_FIGURE"; figureId: string | null; documentId?: string }
  | { type: "NEW_DOCUMENT"; source?: string; title?: string }
  | { type: "SWITCH_DOCUMENT"; documentId: string }
  | { type: "CLOSE_DOCUMENT"; documentId?: string }
  | { type: "CLOSE_ALL_DOCUMENTS" }
  | {
      type: "MARK_DOCUMENT_SAVED";
      documentId?: string;
      fileRef?: DocumentFileRef | null;
      diskRevision?: FileRevision | null;
      lastKnownDiskSource?: string | null;
    }
  | {
      type: "REPLACE_DOCUMENT_SOURCE_FROM_DISK";
      documentId?: string;
      source: string;
      fileRef?: DocumentFileRef | null;
      diskRevision: FileRevision;
    }
  | {
      type: "SET_DOCUMENT_LINKED_FILE_STATUS";
      documentId?: string;
      externalChangeStatus: ExternalChangeStatus;
      diskRevision?: FileRevision | null;
      lastKnownDiskSource?: string | null;
    }
  | {
      type: "APPLY_EDIT_ACTION";
      action: EditAction;
      historyMergeKey?: string;
      parseOptions?: {
        indentSize?: 2 | 4;
        propertyWriteMode?: "commit" | "preview" | "drag-frame" | "drag-end";
      };
      recordInHistory?: boolean;
      precomputedSource?: string;
      precomputedAgainstGestureBase?: boolean;
      precomputedResult?: Extract<EditActionResult, { kind: "success" | "partial" }>;
    }
  | {
      type: "SET_SOURCE_TRANSIENT";
      documentId?: string;
      source: string;
      changedSourceIds?: string[] | null;
    }
  | {
      type: "REPLACE_FREEHAND_RESULT";
      historyMergeKey?: string;
      historyLabel?: string;
      from: number;
      before: string;
      after: string;
      expectedSourceRevision: number;
    }
  | { type: "COMPUTE_REQUESTED"; requestId: string; documentId?: string }
  | { type: "SNAPSHOT_READY"; requestId: string; snapshot: SessionSnapshot; documentId?: string }
  | { type: "REORDER_TABS"; fromId: string; toId: string }
  | { type: "SET_RIGHT_SIDEBAR_TAB"; tab: "inspector" | "objects" | "styles" | "assistant" }
  | {
      type: "ASSISTANT_THREAD_READY";
      documentId?: string;
      threadId: string;
      workspacePath: string;
      figurePath: string;
      previewPath: string;
    }
  | { type: "ASSISTANT_THREAD_LOADED"; documentId?: string; state: AssistantThreadState }
  | { type: "ASSISTANT_NEW_CHAT"; documentId?: string }
  | { type: "ASSISTANT_TURN_STATUS"; documentId?: string; status: AssistantTurnStatus; turnId?: string | null; error?: string | null }
  | { type: "ASSISTANT_ITEM_STARTED"; documentId?: string; item: AssistantItem }
  | { type: "ASSISTANT_ITEM_UPDATED"; documentId?: string; item: AssistantItem }
  | { type: "ASSISTANT_ITEM_COMPLETED"; documentId?: string; item: AssistantItem }
  | { type: "ASSISTANT_ITEM_DELTA"; documentId?: string; itemId: string; deltaType: string; delta: string }
  | { type: "ASSISTANT_APPROVAL_REQUESTED"; documentId?: string; approval: AssistantPendingApproval }
  | { type: "ASSISTANT_APPROVAL_CLEARED"; documentId?: string; requestId: string }
  | {
      type: "ASSISTANT_SOURCE_UPDATED";
      documentId?: string;
      source: string;
      revisionToken: string;
      historyMergeKey?: string;
    }
  | { type: "ASSISTANT_SET_ERROR"; documentId?: string; message: string | null }
  | { type: "SET_STATEMENT_MARK"; mark: "locked" | "hidden"; id: string; on: boolean }
  | { type: "RESTORE_STATEMENT_MARKS"; locked: StatementMark[]; hidden: StatementMark[] }
  | { type: "SELECT"; id: string; additive: boolean }
  | { type: "SELECT_RANGE"; ids: string[] }
  | { type: "CLEAR_SELECTION"; preserveFocusedScope?: boolean }
  | { type: "SET_FOCUSED_SCOPE"; scopeId: string | null }
  | { type: "SET_ACTIVE_HANDLE"; handleId: string | null }
  | { type: "SET_TOOL_MODE"; mode: ToolMode }
  | { type: "RESTORE_CANVAS_VIEWPORT"; restore: EditorState["pendingViewportRestore"] }
  | { type: "SET_CANVAS_TRANSFORM"; transform: CanvasTransform }
  | { type: "SET_CANVAS_VIEW"; view: CanvasView }
  | { type: "SET_HOVERED_ELEMENT"; id: string | null }
  | { type: "SET_ACTIVE_CANVAS_DRAG"; kind: CanvasDragKind | null }
  | { type: "SET_ACTIVE_CANVAS_TEXT_EDIT"; sourceId: string | null }
  | { type: "SET_BUCKET_FILL_COLOR"; value: string }
  | { type: "SET_ADD_SHAPE_PRESET"; value: Exclude<NodeShapePresetId, "custom"> }
  | { type: "SET_ADD_MATRIX_PRESET"; rows: number; columns: number }
  | { type: "SET_CREATION_STROKE_COLOR"; value: string }
  | { type: "SET_CREATION_FILL_COLOR"; value: string }
  | { type: "SET_ACTIVE_SOURCE_SCRUB"; sourceId: string | null }
  | { type: "TOGGLE_CANVAS_AID"; aid: CanvasAid }
  | { type: "REQUEST_FIT_TO_CONTENT" }
  | { type: "SET_FIT_TO_CONTENT_MODE"; active: boolean }
  | { type: "SET_CANVAS_FIT_TO_CONTENT_SCALE"; scale: number | null }
  | { type: "REQUEST_ZOOM"; direction: ZoomRequestDirection }
  | { type: "REQUEST_ZOOM_SCALE"; scale: number }
  | { type: "TOGGLE_PANEL"; panel: "source" | "inspector" }
  | { type: "SYNC_LAYOUT_STATE"; sourceVisible: boolean; inspectorVisible: boolean; objectsVisible: boolean; stylesVisible: boolean; figuresVisible: boolean; assistantVisible: boolean; activeRightTab: "inspector" | "objects" | "styles" | "assistant" }
  | { type: "TOGGLE_DEV_PANEL" }
  | { type: "SET_SNAP_DEBUG"; snapDebug: DeveloperSnapDebugState | null; log?: DeveloperLogEntry }
  | { type: "PUSH_DEVELOPER_LOG"; log: DeveloperLogEntry }
  | { type: "CLEAR_DEVELOPER_LOGS" };
