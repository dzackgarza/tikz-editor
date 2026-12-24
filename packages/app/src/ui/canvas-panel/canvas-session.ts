import type { MutableRefObject } from "react";
import type { Span } from "tikz-editor/ast/types";
import { walkStatements } from "tikz-editor/ast/walk";
import { parseTikzForEdit } from "tikz-editor/edit/parse-options";
import { assign, createActor, emit, setup, type SnapshotFrom } from "xstate";

import type { ArcConstruction, CircleConstruction } from "../../settings/types";
import { useSettingsStore } from "../../settings/useSettingsStore";
import { useEditorStore } from "../../store/store";
import type { ToolMode } from "../../store/types";
import type { ArcDraft, FreehandResultOffer, PathToolDraft, PendingBezier, StateSetter, TapDraft } from "./types";

export type ConstructionVariant = { circle: CircleConstruction; arc: ArcConstruction };

export type Construction =
  | { kind: "taps"; draft: TapDraft }
  | { kind: "arc"; draft: ArcDraft }
  | { kind: "path"; draft: PathToolDraft }
  | { kind: "bezier"; draft: PendingBezier };

export type CurveSession = {
  points: ReadonlySet<number>;
  touchMultiple: boolean;
};

export type ReplacedSource = { source: string; changed: readonly Span[] | null };

type SessionContext = {
  tool: ToolMode;
  variant: ConstructionVariant;
  construction: Construction | null;
  curve: CurveSession;
  lockedSelection: ReadonlySet<string> | null;
  refinement: FreehandResultOffer | null;
  replaced: ReplacedSource | null;
};

type SessionEvent =
  | { type: "tool.chosen"; tool: ToolMode; variant: ConstructionVariant }
  | { type: "construction.set"; construction: Construction }
  | { type: "construction.clear"; kind: Construction["kind"] }
  | { type: "construction.cancel" }
  | { type: "construction.finish" }
  | { type: "selection.changed"; ids: ReadonlySet<string> }
  | { type: "selection.lock"; ids: ReadonlySet<string> | null }
  | { type: "curve.points"; points: ReadonlySet<number> }
  | { type: "curve.touchMultiple"; on: boolean }
  | { type: "refinement.offer"; offer: FreehandResultOffer }
  | { type: "refinement.close" }
  | { type: "source.replaced"; replaced: ReplacedSource | null };

const IDLE_CURVE: CurveSession = { points: new Set(), touchMultiple: false };

export function sameIds(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  return left.size === right.size && [...left].every((id) => right.has(id));
}

const DRAWING_TOOLS: ReadonlySet<ToolMode> = new Set(["addFreehand", "erase", "addBucket", "magnify"]);
const SELECTING_TOOLS: ReadonlySet<ToolMode> = new Set(["select", "lasso"]);

export function offerIsCurrent(offer: FreehandResultOffer): boolean {
  const { activeDocumentId, sourceRevision } = useEditorStore.getState();
  return activeDocumentId === offer.documentId && sourceRevision === offer.sourceRevision;
}

export const canvasSessionMachine = setup({
  types: {
    context: {} as SessionContext,
    events: {} as SessionEvent,
    input: {} as { tool: ToolMode; variant: ConstructionVariant },
    emitted: {} as { type: "construction.cancelled" } | { type: "construction.finished" }
  },
  guards: {
    drawingTool: ({ context }) => DRAWING_TOOLS.has(context.tool),
    selectingTool: ({ context }) => SELECTING_TOOLS.has(context.tool),
    editsPoints: ({ context }) => context.curve.points.size > 0 || context.curve.touchMultiple
  },
  actions: {
    settleRefinement: ({ context }) => {
      const offer = context.refinement;
      if (offer && offerIsCurrent(offer)) useEditorStore.getState().dispatch({ type: "SET_SOURCE_TRANSIENT", source: offer.baseSource });
    }
  }
}).createMachine({
  id: "session",
  context: ({ input }) => ({ tool: input.tool, variant: input.variant, construction: null, curve: IDLE_CURVE, lockedSelection: null, refinement: null, replaced: null }),
  initial: "work",
  on: {
    "tool.chosen": {
      target: ".work.route",
      actions: ["settleRefinement", assign(({ event }) => ({ tool: event.tool, variant: event.variant, construction: null, curve: IDLE_CURVE, lockedSelection: null }))]
    },
    "source.replaced": { actions: assign(({ event }) => ({ replaced: event.replaced })) }
  },
  states: {
    work: {
      initial: "route",
      entry: assign({ refinement: null }),
      on: {
        "refinement.offer": { target: "refining", actions: assign(({ event }) => ({ refinement: event.offer })) }
      },
      states: {
        route: {
          always: [{ guard: "drawingTool", target: "drawing" }, { guard: "selectingTool", target: "objects" }, { target: "constructing" }]
        },
        drawing: {},
        constructing: {
          on: {
            "construction.set": { actions: assign(({ event }) => ({ construction: event.construction })) },
            "construction.clear": { actions: assign(({ context, event }) => ({ construction: context.construction?.kind === event.kind ? null : context.construction })) },
            "construction.cancel": { actions: [assign({ construction: null }), emit({ type: "construction.cancelled" })] },
            "construction.finish": { guard: ({ context }) => context.construction?.kind === "path", actions: emit({ type: "construction.finished" }) }
          }
        },
        objects: {
          initial: "selecting",
          on: {
            "selection.changed": {
              target: ".selecting",
              actions: assign(({ context, event }) => ({
                curve: { ...context.curve, points: new Set<number>() },
                lockedSelection: context.lockedSelection !== null && sameIds(context.lockedSelection, event.ids) ? context.lockedSelection : null
              }))
            },
            "selection.lock": { actions: assign(({ event }) => ({ lockedSelection: event.ids })) },
            "curve.points": { target: ".selecting", actions: assign(({ context, event }) => ({ curve: { ...context.curve, points: event.points } })) },
            "curve.touchMultiple": { target: ".selecting", actions: assign(({ context, event }) => ({ curve: { ...context.curve, touchMultiple: event.on } })) }
          },
          states: {
            selecting: { always: { guard: "editsPoints", target: "editingPoints" } },
            editingPoints: { always: { guard: ({ context }) => context.curve.points.size === 0 && !context.curve.touchMultiple, target: "selecting" } }
          }
        },
        resume: { type: "history", history: "deep", target: "route" }
      }
    },
    refining: {
      on: {
        "refinement.offer": { actions: assign(({ event }) => ({ refinement: event.offer })) },
        "refinement.close": { target: "#session.work.resume", actions: "settleRefinement" }
      }
    }
  }
});

export type CanvasSessionSnapshot = SnapshotFrom<typeof canvasSessionMachine>;

function chosenVariant(): ConstructionVariant {
  const { circleConstruction, arcConstruction } = useSettingsStore.getState().settings.toolbar;
  return { circle: circleConstruction, arc: arcConstruction };
}

export const canvasSession = createActor(canvasSessionMachine, { input: { tool: useEditorStore.getState().toolMode, variant: chosenVariant() } }).start();

let followedSelection = useEditorStore.getState().selectedElementIds;
function followStore(): void {
  const { toolMode: tool, selectedElementIds } = useEditorStore.getState();
  if (selectedElementIds !== followedSelection) {
    followedSelection = selectedElementIds;
    canvasSession.send({ type: "selection.changed", ids: selectedElementIds });
  }
  const variant = chosenVariant();
  const { context } = canvasSession.getSnapshot();
  if (context.tool === tool && context.variant.circle === variant.circle && context.variant.arc === variant.arc) return;
  canvasSession.send({ type: "tool.chosen", tool, variant });
}
useEditorStore.subscribe(followStore);
useSettingsStore.subscribe(followStore);

export function sessionStateName(snapshot: CanvasSessionSnapshot): "drawing" | "constructing" | "selecting" | "editingPoints" | "refining" {
  if (snapshot.matches("refining")) return "refining";
  if (snapshot.matches({ work: "drawing" })) return "drawing";
  if (snapshot.matches({ work: { objects: "editingPoints" } })) return "editingPoints";
  if (snapshot.matches({ work: "objects" })) return "selecting";
  return "constructing";
}

export function constructionName(tool: ToolMode, variant: ConstructionVariant): string {
  switch (tool) {
    case "addArc": return variant.arc === "three-points" ? "Arc through three points" : "Arc";
    case "addCircle": return variant.circle === "three-points" ? "Circle through three points" : variant.circle === "diameter" ? "Circle on a diameter" : "Circle";
    case "addLine": return "Line";
    case "addArrow": return "Arrow";
    case "addPath": return "Path";
    case "addBezier": return "Curve";
    case "addPoint": return "Point";
    case "addEllipse": return "Ellipse";
    case "addRect": return "Rectangle";
    case "addGrid": return "Grid";
    case "addShape": return "Node shape";
    case "addMatrix": return "Matrix";
    case "addNode": return "Text";
    case "addImage": return "Image";
    default: return tool;
  }
}

export function constructionFinishes(snapshot: CanvasSessionSnapshot): boolean {
  return snapshot.matches({ work: "constructing" }) && snapshot.context.construction?.kind === "path";
}

export function constructing(snapshot: CanvasSessionSnapshot): boolean {
  return snapshot.matches({ work: "constructing" }) && snapshot.context.construction !== null;
}

function readConstruction(): Construction | null {
  return canvasSession.getSnapshot().context.construction;
}

function sendDraft(kind: Construction["kind"], construction: Construction | null): void {
  canvasSession.send(construction ? { type: "construction.set", construction } : { type: "construction.clear", kind });
}

export const setPathDraft: StateSetter<PathToolDraft | null> = (update) => {
  const current = readConstruction();
  const next = typeof update === "function" ? update(current?.kind === "path" ? current.draft : null) : update;
  sendDraft("path", next && { kind: "path", draft: next });
};
export const setPendingBezier: StateSetter<PendingBezier | null> = (update) => {
  const current = readConstruction();
  const next = typeof update === "function" ? update(current?.kind === "bezier" ? current.draft : null) : update;
  sendDraft("bezier", next && { kind: "bezier", draft: next });
};
export const setArcDraft: StateSetter<ArcDraft | null> = (update) => {
  const current = readConstruction();
  const next = typeof update === "function" ? update(current?.kind === "arc" ? current.draft : null) : update;
  sendDraft("arc", next && { kind: "arc", draft: next });
};
export const setTapDraft: StateSetter<TapDraft | null> = (update) => {
  const current = readConstruction();
  const next = typeof update === "function" ? update(current?.kind === "taps" ? current.draft : null) : update;
  sendDraft("taps", next && { kind: "taps", draft: next });
};

export function changeTouches(span: Span, range: Span): boolean {
  if (range.from === range.to) return span.from < range.from && range.from < span.to;
  return span.from < range.to && range.from < span.to;
}

export function replaceSource(replaced: ReplacedSource): void {
  const { activeFigureId, dispatch, selectedElementIds } = useEditorStore.getState();
  const { changed } = replaced;
  const selected = new Set<string>();
  walkStatements(parseTikzForEdit(replaced.source, { activeFigureId }).figure.body, {
    onStatement: (statement) => {
      const keep = changed === null
        ? selectedElementIds.has(statement.id)
        : statement.kind === "Path" && changed.some((range) => changeTouches(statement.span, range));
      if (keep) selected.add(statement.id);
    }
  });
  dispatch({ type: "SOURCE_REPLACED", source: replaced.source, selectedElementIds: selected });
  canvasSession.send({ type: "source.replaced", replaced });
}

export function settleReplacedSource(): void {
  canvasSession.send({ type: "source.replaced", replaced: null });
}

export function setLockedSelection(ids: ReadonlySet<string> | null): void {
  canvasSession.send({ type: "selection.lock", ids });
}
export const setSelectedNodeIndices: StateSetter<ReadonlySet<number>> = (update) => {
  const points = typeof update === "function" ? update(canvasSession.getSnapshot().context.curve.points) : update;
  canvasSession.send({ type: "curve.points", points });
};
export function setTouchNodeSelection(on: boolean): void {
  canvasSession.send({ type: "curve.touchMultiple", on });
}
export function setFreehandResultOffer(offer: FreehandResultOffer | null): void {
  canvasSession.send(offer ? { type: "refinement.offer", offer } : { type: "refinement.close" });
}


export const pathDraftRef: MutableRefObject<PathToolDraft | null> = {
  get current() {
    const current = readConstruction();
    return current?.kind === "path" ? current.draft : null;
  },
  set current(draft) {
    setPathDraft(draft);
  }
};
