import { parseShortcutOverrides } from "./keybindings";
import type { AppSettings } from "./types";
import { DEFAULT_SETTINGS, ERASER_SIZE_MAX_PX, ERASER_SIZE_MIN_PX, MAX_PRESETS, PRESET_TOOLS, type ToolbarDock, type ToolbarSettings } from "./types";
import { getActiveEditorPlatform } from "../platform/current";

const STORAGE_KEY = "tikz-editor:settings";
const SETTINGS_VERSION = 1;
const MIN_FORMATTER_MAX_LINE_LENGTH = 40;
const MAX_FORMATTER_MAX_LINE_LENGTH = 240;

export function loadSettings(): AppSettings {
  try {
    const raw = getActiveEditorPlatform().persistence.load(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsedRaw = JSON.parse(raw) as unknown;
    if (parsedRaw == null || typeof parsedRaw !== "object") {
      return DEFAULT_SETTINGS;
    }
    const parsedCandidate = (parsedRaw as { settings?: unknown }).settings;
    if (parsedCandidate == null || typeof parsedCandidate !== "object") {
      return DEFAULT_SETTINGS;
    }
    const parsed = parsedCandidate as Partial<AppSettings>;
    const parsedFormatterMaxLineLength =
      typeof parsed.editor?.formatterMaxLineLength === "number"
        ? clampFormatterMaxLineLength(parsed.editor.formatterMaxLineLength)
        : DEFAULT_SETTINGS.editor.formatterMaxLineLength;
    return {
      keybindings: parseShortcutOverrides(parsed.keybindings),
      general: {
        ...DEFAULT_SETTINGS.general,
        ...parsed.general
      },
      editor: {
        ...DEFAULT_SETTINGS.editor,
        ...parsed.editor,
        formatterMaxLineLength: parsedFormatterMaxLineLength
      },
      canvas: {
        ...DEFAULT_SETTINGS.canvas,
        ...parsed.canvas,
        freehandSimplificationUnits: typeof parsed.canvas?.freehandSimplificationUnits === "number" && Number.isFinite(parsed.canvas.freehandSimplificationUnits) ? Math.max(0, Math.min(2, parsed.canvas.freehandSimplificationUnits)) : 0.25,
        snapping: typeof parsed.canvas?.snapping === "boolean" ? parsed.canvas.snapping : DEFAULT_SETTINGS.canvas.snapping,
        latticeLock: typeof parsed.canvas?.latticeLock === "boolean" ? parsed.canvas.latticeLock : DEFAULT_SETTINGS.canvas.latticeLock,
        snapObjects: typeof parsed.canvas?.snapObjects === "boolean" ? parsed.canvas.snapObjects : DEFAULT_SETTINGS.canvas.snapObjects,
        snapAlignment: typeof parsed.canvas?.snapAlignment === "boolean" ? parsed.canvas.snapAlignment : DEFAULT_SETTINGS.canvas.snapAlignment,
        constrainGeometry: typeof parsed.canvas?.constrainGeometry === "boolean" ? parsed.canvas.constrainGeometry : DEFAULT_SETTINGS.canvas.constrainGeometry,
        freehandAutoSmoothNodes: typeof parsed.canvas?.freehandAutoSmoothNodes === "boolean" ? parsed.canvas.freehandAutoSmoothNodes : true,
        pointMoveHoldMs: typeof parsed.canvas?.pointMoveHoldMs === "number" && Number.isFinite(parsed.canvas.pointMoveHoldMs)
          ? Math.max(200, Math.min(1000, parsed.canvas.pointMoveHoldMs))
          : DEFAULT_SETTINGS.canvas.pointMoveHoldMs,
        gridOpacity: typeof parsed.canvas?.gridOpacity === "number" && Number.isFinite(parsed.canvas.gridOpacity)
          ? Math.max(0, Math.min(100, parsed.canvas.gridOpacity))
          : DEFAULT_SETTINGS.canvas.gridOpacity,
        showGrid: typeof parsed.canvas?.showGrid === "boolean" ? parsed.canvas.showGrid : DEFAULT_SETTINGS.canvas.showGrid,
        showTransparencyGrid: typeof parsed.canvas?.showTransparencyGrid === "boolean" ? parsed.canvas.showTransparencyGrid : DEFAULT_SETTINGS.canvas.showTransparencyGrid,
        showRulers: typeof parsed.canvas?.showRulers === "boolean" ? parsed.canvas.showRulers : DEFAULT_SETTINGS.canvas.showRulers,
        showGuides: typeof parsed.canvas?.showGuides === "boolean" ? parsed.canvas.showGuides : DEFAULT_SETTINGS.canvas.showGuides,
        showDocumentBounds: typeof parsed.canvas?.showDocumentBounds === "boolean" ? parsed.canvas.showDocumentBounds : DEFAULT_SETTINGS.canvas.showDocumentBounds
      },
      colorPicker: {
        ...DEFAULT_SETTINGS.colorPicker,
        ...parsed.colorPicker,
        ...loadColorCollections(parsed.colorPicker)
      },
      toolbar: {
        dock: isToolbarDock(parsed.toolbar?.dock) ? parsed.toolbar.dock : DEFAULT_SETTINGS.toolbar.dock,
        lassoShape: parsed.toolbar?.lassoShape === "ellipse" || parsed.toolbar?.lassoShape === "rectangle" ? parsed.toolbar.lassoShape : "freehand",
        circleConstruction: parsed.toolbar?.circleConstruction === "diameter" || parsed.toolbar?.circleConstruction === "three-points" ? parsed.toolbar.circleConstruction : "centre",
        arcConstruction: parsed.toolbar?.arcConstruction === "three-points" ? "three-points" : "centre",
        x: typeof parsed.toolbar?.x === "number" && Number.isFinite(parsed.toolbar.x) ? parsed.toolbar.x : DEFAULT_SETTINGS.toolbar.x,
        y: typeof parsed.toolbar?.y === "number" && Number.isFinite(parsed.toolbar.y) ? parsed.toolbar.y : DEFAULT_SETTINGS.toolbar.y,
        penWidth: typeof parsed.toolbar?.penWidth === "number" && Number.isFinite(parsed.toolbar.penWidth) && parsed.toolbar.penWidth > 0
          ? parsed.toolbar.penWidth : DEFAULT_SETTINGS.toolbar.penWidth,
        penStyle: parsed.toolbar?.penStyle === "dashed" || parsed.toolbar?.penStyle === "dotted" ? parsed.toolbar.penStyle : "solid",
        penOpacity: inRange(parsed.toolbar?.penOpacity, 0.1, 1) ?? DEFAULT_SETTINGS.toolbar.penOpacity,
        penSmoothing: inRange(parsed.toolbar?.penSmoothing, 0, 1) ?? DEFAULT_SETTINGS.toolbar.penSmoothing,
        keepOriginalStroke: typeof parsed.toolbar?.keepOriginalStroke === "boolean" ? parsed.toolbar.keepOriginalStroke : DEFAULT_SETTINGS.toolbar.keepOriginalStroke,
        eraserMode: parsed.toolbar?.eraserMode === "whole" ? "whole" : "partial",
        eraserSize: inRange(parsed.toolbar?.eraserSize, ERASER_SIZE_MIN_PX, ERASER_SIZE_MAX_PX) ?? DEFAULT_SETTINGS.toolbar.eraserSize,
        ...loadPresets(parsed.toolbar)
      },
      rendering: {
        ...DEFAULT_SETTINGS.rendering,
        ...parsed.rendering
      }
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadColorCollections(colorPicker: Partial<AppSettings["colorPicker"]> | undefined): Pick<AppSettings["colorPicker"], "collections" | "activeCollectionId"> {
  const collections = colorPicker?.collections;
  const valid = Array.isArray(collections) && collections.length > 0 && collections.every((entry) =>
    typeof entry?.id === "string" && typeof entry.name === "string" && Array.isArray(entry.colors) && entry.colors.every((color) => typeof color === "string"));
  if (!valid || !collections.some((entry) => entry.id === colorPicker?.activeCollectionId)) {
    return { collections: DEFAULT_SETTINGS.colorPicker.collections, activeCollectionId: DEFAULT_SETTINGS.colorPicker.activeCollectionId };
  }
  return { collections, activeCollectionId: colorPicker!.activeCollectionId! };
}

function loadPresets(toolbar: Partial<ToolbarSettings> | undefined): Pick<ToolbarSettings, "presets" | "activePreset"> {
  const presets = { ...DEFAULT_SETTINGS.toolbar.presets };
  const activePreset = { ...DEFAULT_SETTINGS.toolbar.activePreset };
  for (const tool of PRESET_TOOLS) {
    const colors = toolbar?.presets?.[tool];
    const active = toolbar?.activePreset?.[tool];
    if (!Array.isArray(colors) || colors.length === 0 || colors.length > MAX_PRESETS ||
      !colors.every((color) => typeof color === "string" && color.trim().length > 0)) continue;
    presets[tool] = colors;
    activePreset[tool] = typeof active === "number" && Number.isInteger(active) && active >= 0 && active < colors.length ? active : 0;
  }
  return { presets, activePreset };
}

function inRange(value: number | undefined, min: number, max: number): number | undefined {
  return typeof value === "number" && value >= min && value <= max ? value : undefined;
}

function isToolbarDock(value: string | undefined): value is ToolbarDock {
  return value === "left" || value === "right" || value === "top" || value === "bottom" || value === "floating";
}

function clampFormatterMaxLineLength(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SETTINGS.editor.formatterMaxLineLength;
  }
  const rounded = Math.round(value);
  return Math.max(MIN_FORMATTER_MAX_LINE_LENGTH, Math.min(MAX_FORMATTER_MAX_LINE_LENGTH, rounded));
}

export function saveSettings(settings: AppSettings): void {
  try {
    getActiveEditorPlatform().persistence.save(
      STORAGE_KEY,
      JSON.stringify({
        settingsVersion: SETTINGS_VERSION,
        settings
      })
    );
  } catch {
  }
}
