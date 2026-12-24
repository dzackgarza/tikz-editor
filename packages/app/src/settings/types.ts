import type { ShortcutOverrides } from "./keybindings";
export type EditorSettings = {
  wordWrap: boolean;
  fontSize: number;
  lineNumbers: boolean;
  indentSize: 2 | 4;
  formatterReflowLongOptions: boolean;
  formatterMaxLineLength: number;
};

export type ColorPickerAccuracy = "approximate" | "exact";

export const TOOLBAR_TOOL_IDS = [
  "select", "lasso", "erase", "addFreehand", "line", "addBezier", "addArc", "addPoint",
  "color", "shape", "addMatrix", "addImage", "addNode", "addGrid", "addBucket", "undo", "redo", "palette"
] as const;
export type ToolbarToolId = (typeof TOOLBAR_TOOL_IDS)[number];
export type ToolbarDock = "top" | "left" | "bottom" | "right" | "floating";
export type CircleConstruction = "centre" | "diameter" | "three-points";
export type ArcConstruction = "centre" | "three-points";
export const PRESET_TOOLS = ["lasso", "pen", "shapes", "text", "fill"] as const;
export type PresetTool = (typeof PRESET_TOOLS)[number];
export const MAX_PRESETS = 12;
export const DEFAULT_PEN_WIDTH_PT = 0.4;
export type PenStyle = "solid" | "dashed" | "dotted";
export type EraserMode = "partial" | "whole";
export const ERASER_SIZE_MIN_PX = 4;
export const ERASER_SIZE_MAX_PX = 80;
export const DEFAULT_ERASER_SIZE_PX = 20;
export type ToolbarSettings = {
  dock: ToolbarDock; x: number; y: number; lassoShape: "freehand" | "ellipse" | "rectangle";
  circleConstruction: CircleConstruction;
  arcConstruction: ArcConstruction;
  penWidth: number;
  penStyle: PenStyle;
  penOpacity: number;
  penSmoothing: number;
  keepOriginalStroke: boolean;
  eraserMode: EraserMode;
  eraserSize: number;
  presets: Record<PresetTool, string[]>;
  activePreset: Record<PresetTool, number>;
};

export type GridSize = "fine" | "standard" | "coarse";

export type ColorScheme = "system" | "light" | "dark";

export type GeneralSettings = {
  uiFontSizePx: number;
  colorScheme: ColorScheme;
  canvasInvert: boolean;
};

export type CanvasSettings = {
  freehandSimplificationUnits: number;
  freehandAutoSmoothNodes: boolean;
  snapping: boolean;
  latticeLock: boolean;
  snapObjects: boolean;
  snapAlignment: boolean;
  constrainGeometry: boolean;
  gridSize: GridSize;
  gridOpacity: number;
  showGrid: boolean;
  showTransparencyGrid: boolean;
  showRulers: boolean;
  showGuides: boolean;
  showDocumentBounds: boolean;
  handleSizePx: number;
  zoomSpeed: number;
  snapHapticsEnabled: boolean;
  pointMoveHoldMs: number;
};

export type MathJaxFont =
  | "mathjax-newcm"
  | "mathjax-asana"
  | "mathjax-bonum"
  | "mathjax-dejavu"
  | "mathjax-fira"
  | "mathjax-modern"
  | "mathjax-pagella"
  | "mathjax-schola"
  | "mathjax-stix2"
  | "mathjax-termes"
  | "mathjax-tex";

export type RenderingSettings = {
  mathJaxFont: MathJaxFont;
};

export type AppSettings = {
  keybindings: ShortcutOverrides;
  general: GeneralSettings;
  editor: EditorSettings;
  canvas: CanvasSettings;
  colorPicker: {
    accuracy: ColorPickerAccuracy;
    collections: ColorCollection[];
    activeCollectionId: string;
  };
  toolbar: ToolbarSettings;
  rendering: RenderingSettings;
};

export const GRID_SIZE_MINOR_TARGET_PX: Record<GridSize, number> = {
  fine: 12,
  standard: 22,
  coarse: 44
};

export const EDITOR_FONT_SIZE_MIN_PX = 8;
export const EDITOR_FONT_SIZE_MAX_PX = 20;
export const EDITOR_FONT_SIZE_OPTIONS = Array.from(
  { length: EDITOR_FONT_SIZE_MAX_PX - EDITOR_FONT_SIZE_MIN_PX + 1 },
  (_, index) => EDITOR_FONT_SIZE_MIN_PX + index
);

export const DEFAULT_SETTINGS: AppSettings = {
  keybindings: {},
  general: {
    uiFontSizePx: 11,
    colorScheme: "system",
    canvasInvert: false
  },
  editor: {
    wordWrap: true,
    fontSize: 12,
    lineNumbers: true,
    indentSize: 2,
    formatterReflowLongOptions: true,
    formatterMaxLineLength: 100
  },
  canvas: {
    freehandSimplificationUnits: 0.25,
    freehandAutoSmoothNodes: true,
    snapping: true,
    latticeLock: true,
    snapObjects: true,
    snapAlignment: true,
    constrainGeometry: false,
    gridSize: "standard",
    gridOpacity: 70,
    showGrid: true,
    showTransparencyGrid: false,
    showRulers: true,
    showGuides: true,
    showDocumentBounds: true,
    handleSizePx: 9,
    zoomSpeed: 0.0045,
    snapHapticsEnabled: true,
    pointMoveHoldMs: 450
  },
  colorPicker: {
    accuracy: "approximate",
    collections: [{ id: "default", name: "Default", colors: ["black", "white", "red", "orange", "yellow", "green", "blue", "violet"] }],
    activeCollectionId: "default"
  },
  toolbar: {
    dock: "bottom",
    lassoShape: "freehand",
    circleConstruction: "centre",
    arcConstruction: "centre",
    x: 0.5,
    y: 0.5,
    penWidth: DEFAULT_PEN_WIDTH_PT,
    penStyle: "solid",
    penOpacity: 1,
    penSmoothing: 0,
    keepOriginalStroke: true,
    eraserMode: "partial",
    eraserSize: DEFAULT_ERASER_SIZE_PX,
    presets: {
      lasso: ["black", "blue", "red"],
      pen: ["black", "blue", "red"],
      shapes: ["black", "blue", "red"],
      text: ["black", "blue", "red"],
      fill: ["yellow!30", "blue!20", "red!20"]
    },
    activePreset: { lasso: 0, pen: 0, shapes: 0, text: 0, fill: 0 }
  },
  rendering: {
    mathJaxFont: "mathjax-newcm"
  }
};

export type ColorCollection = { id: string; name: string; colors: string[] };

export function activePalette(colorPicker: AppSettings["colorPicker"]): string[] {
  const collection = colorPicker.collections.find((entry) => entry.id === colorPicker.activeCollectionId);
  if (!collection) throw new Error(`Active colour collection ${colorPicker.activeCollectionId} is not among the saved collections.`);
  return collection.colors;
}

export type SnapRuleKey = "latticeLock" | "snapObjects" | "snapAlignment" | "constrainGeometry";

export function activeSnapRules(canvas: CanvasSettings): Pick<CanvasSettings, SnapRuleKey> {
  return {
    latticeLock: canvas.snapping && canvas.latticeLock,
    snapObjects: canvas.snapping && canvas.snapObjects,
    snapAlignment: canvas.snapping && canvas.snapAlignment,
    constrainGeometry: canvas.snapping && canvas.constrainGeometry
  };
}
