import { applyEditAction, type EditAction, type EditActionResult } from "tikz-editor/edit/actions";
import {
  getInspectorDescriptor,
  type InspectorProperty,
  type InspectorSnapshot
} from "tikz-editor/edit/inspector";
import type { SceneElement } from "tikz-editor/semantic/types";

export type BucketFillEditResolution =
  | {
      kind: "ready";
      sourceId: string;
      action: Extract<EditAction, { kind: "setProperty" }>;
      result: Extract<EditActionResult, { kind: "success" | "partial" }>;
    }
  | {
      kind: "noop";
      reason?: string;
    };

const COLOUR_PROPERTY_IDS = {
  fill: ["fill-color", "adornment-fill-color"],
  stroke: ["stroke-color", "adornment-draw-color"],
  text: ["node-text-color", "adornment-text-color", "text-color"]
} as const;

export type ColourRole = keyof typeof COLOUR_PROPERTY_IDS;

export function colourPropertyAction(
  element: SceneElement,
  snapshot: InspectorSnapshot,
  role: ColourRole,
  colorToken: string
): { action: Extract<EditAction, { kind: "setProperty" }> } | { action: null; reason: string | undefined } {
  const ids: readonly string[] = COLOUR_PROPERTY_IDS[role];
  const property = getInspectorDescriptor(element, snapshot).sections
    .flatMap((section) => section.properties)
    .find((candidate): candidate is Extract<InspectorProperty, { kind: "color" }> => candidate.kind === "color" && ids.includes(candidate.id));
  if (!property || !property.write.writable || property.write.elementId.length === 0) {
    return { action: null, reason: property?.write.reason };
  }
  return {
    action: {
      kind: "setProperty",
      elementId: property.write.elementId,
      level: property.write.level,
      key: property.write.key,
      value: colorToken,
      propertyId: property.write.propertyId,
      clearKeys: colorClearKeys(property.syntaxValue)
    }
  };
}

export function resolveBucketFillEdit(args: {
  sourceId: string;
  colorToken: string;
  source: string;
  elements: readonly SceneElement[];
  editHandles: InspectorSnapshot["editHandles"];
  activeFigureId: string | null;
  figureCount: number;
  propertyWriteMode?: "commit" | "preview";
}): BucketFillEditResolution {
  const {
    sourceId,
    colorToken,
    source,
    elements,
    editHandles,
    activeFigureId,
    figureCount,
    propertyWriteMode = "commit"
  } = args;

  const element = elements.find((candidate) => candidate.sourceRef.sourceId === sourceId);
  if (!element) {
    return { kind: "noop" };
  }

  const fill = colourPropertyAction(element, {
    source,
    editHandles,
    parseOptions: {
      activeFigureId:
        activeFigureId ?? (figureCount > 1 ? null : undefined)
    }
  }, "fill", colorToken);
  if (!fill.action) {
    return { kind: "noop", reason: fill.reason };
  }
  const action = fill.action;
  const result = applyEditAction(source, editHandles ?? [], action, {
    parseOptions: {
      activeFigureId:
        activeFigureId ?? (figureCount > 1 ? null : undefined),
      propertyWriteMode
    }
  });

  if ((result.kind !== "success" && result.kind !== "partial") || result.newSource === source) {
    return {
      kind: "noop",
      reason: result.kind === "unsupported" ? result.reason : result.kind === "error" ? result.message : undefined
    };
  }

  return {
    kind: "ready",
    sourceId,
    action,
    result
  };
}

function colorClearKeys(syntaxValue: string | null): string[] | undefined {
  const normalized = syntaxValue?.trim() ?? "";
  return normalized.length > 0 ? [normalized] : undefined;
}
