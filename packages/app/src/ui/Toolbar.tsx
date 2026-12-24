import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { RiAddLine, RiDownloadCloudLine, RiMoreLine, RiArrowGoBackLine, RiArrowGoForwardLine, RiStackLine, RiSettings3Line, RiListSettingsLine } from "@remixicon/react";
import { Type } from "lucide-react";
import { useProjectNamedColorSwatches } from "../colors/project-named-colors";
import { useEditorStore } from "../store/store";
import { getActiveEditorPlatform } from "../platform/current";
import { NODE_SHAPE_OPTIONS } from "tikz-editor/edit/inspector";
import { ColorPicker, cssColorForToken } from "./ColorPicker";
import { getToolCapabilityStatus } from "./capabilities";
import { RenderedTooltip } from "./RenderedTooltip";
import { SnapControl } from "./SnapControl";
import {
  TOOL_BUTTONS,
  EquationIcon,
  GEOMETRY_FAMILIES,
  geometryChoiceFor,
  geometryChoiceVariant,
  NodeIcon,
  type GeometryChoice,
  type ToolPopupKind
} from "./tool-config";
import { GENERATED_NODE_SHAPE_PREVIEWS } from "./generated-node-shape-previews";
import { ToolbarToolPopup, ToolbarPopupSection, ToolbarPopupChoiceList, ToolbarPopupVisualChoiceGrid } from "./ToolbarToolPopup";
import popupCss from "./ToolbarToolPopup.module.css";
import type { ToolMode } from "../store/types";
import { useSettingsStore } from "../settings/useSettingsStore";
import { shortcutLabel, shortcutsFor } from "../settings/keybindings";
import { APP_MENU_COMMAND_IDS, type AppMenuCommandId } from "../app-menu";
import { ERASER_SIZE_MAX_PX, ERASER_SIZE_MIN_PX, MAX_PRESETS, type EraserMode, type PenStyle, type PresetTool, type ToolbarSettings } from "../settings/types";
import css from "./Toolbar.module.css";
import { useSelector } from "@xstate/react";
import { canvasSession, constructing, constructionFinishes, constructionName } from "./canvas-panel/canvas-session";
import { colourPropertyAction } from "./canvas-panel/bucket-fill";
import { publishOccupiedInsets } from "./canvas-panel/occupied-insets";
import { isNumericConstruction, ShapeNumericEntry } from "./ShapeNumericEntry";

const SHAPE_POPUP_CHOICES = NODE_SHAPE_OPTIONS.map((option) => ({
  id: option.value,
  label: option.label,
  previewSvg: GENERATED_NODE_SHAPE_PREVIEWS[option.value] ?? null
}));

type ToolbarDock = "left" | "right" | "top" | "bottom" | "floating";

function dockAt(x: number, y: number): ToolbarDock {
  const edge = 90;
  if (x < edge) return "left";
  if (x > window.innerWidth - edge) return "right";
  if (y < edge) return "top";
  if (y > window.innerHeight - edge) return "bottom";
  return "floating";
}

type DrawingTool = "select" | "lasso" | "pen" | "eraser" | "shapes" | "text" | "fill";
const DRAWING_TOOLS: readonly { tool: DrawingTool; label: string }[] = [
  { tool: "select", label: "Select" }, { tool: "lasso", label: "Lasso" }, { tool: "pen", label: "Pen" }, { tool: "eraser", label: "Eraser" },
  { tool: "shapes", label: "Shapes" }, { tool: "text", label: "Text" }, { tool: "fill", label: "Fill" }
];
const TOOL_SHORTCUT_COMMAND: Readonly<Record<DrawingTool, AppMenuCommandId>> = {
  select: APP_MENU_COMMAND_IDS.TOOL_SELECT,
  lasso: APP_MENU_COMMAND_IDS.TOOL_LASSO,
  pen: APP_MENU_COMMAND_IDS.INSERT_FREEHAND,
  eraser: APP_MENU_COMMAND_IDS.TOOL_ERASER,
  shapes: APP_MENU_COMMAND_IDS.INSERT_SHAPE,
  text: APP_MENU_COMMAND_IDS.INSERT_NODE,
  fill: APP_MENU_COMMAND_IDS.TOOL_BUCKET,
};
const LASSO_SHAPES: readonly { id: ToolbarSettings["lassoShape"]; label: string }[] = [
  { id: "freehand", label: "Freehand" }, { id: "ellipse", label: "Ellipse" }, { id: "rectangle", label: "Rectangle" }
];
const PEN_STYLES: readonly { id: PenStyle; label: string }[] = [
  { id: "solid", label: "Solid" }, { id: "dashed", label: "Dashed" }, { id: "dotted", label: "Dotted" }
];
const ERASER_MODES: readonly { id: EraserMode; label: string }[] = [
  { id: "partial", label: "Partial" }, { id: "whole", label: "Whole stroke" }
];
const PEN_WIDTH_MIN_PT = 0.1;
const PEN_WIDTH_MAX_PT = 10;
const TOOL_HOLD_MS = 420;
const TOOL_HOLD_SLOP_PX = 8;

function drawingToolFor(mode: ToolMode, geometry: GeometryChoice | null): DrawingTool | null {
  if (mode === "select") return "select";
  if (mode === "lasso") return "lasso";
  if (mode === "addFreehand") return "pen";
  if (mode === "erase") return "eraser";
  if (mode === "addNode") return "text";
  if (mode === "addBucket") return "fill";
  return geometry ? "shapes" : null;
}

type RailMenu = { kind: "tool"; tool: DrawingTool } | { kind: "colour"; index: number };

type ToolbarProps = {
  onInsertEquation?: () => void;
  updateChip?: {
    version: string;
    onClick: () => void;
  } | null;
};

export function Toolbar({ updateChip = null, onInsertEquation }: ToolbarProps) {
  const toolMode = useEditorStore((s) => s.toolMode);
  const isConstructing = useSelector(canvasSession, constructing);
  const constructionHasFinish = useSelector(canvasSession, constructionFinishes);
  const selectedElementIds = useEditorStore((s) => s.selectedElementIds);
  const sceneElements = useEditorStore((s) => s.snapshot.scene?.elements);
  const source = useEditorStore((s) => s.source);
  const editHandles = useEditorStore((s) => s.snapshot.editHandles);
  const activeFigureId = useEditorStore((s) => s.activeFigureId);
  const figureCount = useEditorStore((s) => s.snapshot.figures.length);
  const selectedAddShape = useEditorStore((s) => s.selectedAddShape);
  const selectedAddMatrixRows = useEditorStore((s) => s.selectedAddMatrixRows);
  const selectedAddMatrixColumns = useEditorStore((s) => s.selectedAddMatrixColumns);
  const dispatch = useEditorStore((s) => s.dispatch);
  const projectNamedColorSwatches = useProjectNamedColorSwatches();
  const namedColorLookup = useMemo(
    () => new Map(projectNamedColorSwatches.map((swatch) => [swatch.token, swatch.cssColor] as const)),
    [projectNamedColorSwatches]
  );
  const settings = useSettingsStore((s) => s.settings);
  const updateToolbarSettings = useSettingsStore((s) => s.updateToolbarSettings);
  const updateCanvasSettings = useSettingsStore((s) => s.updateCanvasSettings);
  const [openPopupMode, setOpenPopupMode] = useState<ToolMode | null>(null);
  const [exactColor, setExactColor] = useState("");
  const [geometryPage, setGeometryPage] = useState<"families" | "shape" | "matrix">("families");
  const geometryVariant = { circle: settings.toolbar.circleConstruction, arc: settings.toolbar.arcConstruction };
  const activeGeometry = geometryChoiceFor(toolMode, geometryVariant);
  const [lastGeometryId, setLastGeometryId] = useState(activeGeometry?.id ?? "addLine");
  useEffect(() => { if (activeGeometry) setLastGeometryId(activeGeometry.id); }, [activeGeometry]);
  const shownGeometry = activeGeometry ?? GEOMETRY_FAMILIES.flatMap((family) => family.choices).find((choice) => choice.id === lastGeometryId)!;
  const [dragPoint, setDragPoint] = useState<{ x: number; y: number } | null>(null);
  const [dockPreview, setDockPreview] = useState<{ dock: ToolbarDock; x: number; y: number } | null>(null);
  const dragReady = useRef(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const dragPointer = useRef<{ x: number; y: number } | null>(null);
  const dragAnchor = useRef({ x: 0.5, y: 0.5 });
  const dockGhost = useRef<HTMLElement | null>(null);
  const [matrixHoverSize, setMatrixHoverSize] = useState<{ rows: number; columns: number } | null>(null);
  const matrixPreviewRows = matrixHoverSize?.rows ?? selectedAddMatrixRows;
  const matrixPreviewColumns = matrixHoverSize?.columns ?? selectedAddMatrixColumns;
  const isDesktop = getActiveEditorPlatform().id.startsWith("desktop");
  const isMacDesktop =
    isDesktop &&
    typeof navigator !== "undefined" &&
    /(mac|iphone|ipad)/i.test(navigator.platform);
  const showAppTitle = !isDesktop;
  const embedded = getActiveEditorPlatform().id === "zettlr-embed";
  const shellChrome = embedded && new URLSearchParams(window.location.hash.slice(1)).get("shell") === "1";
  const dockMore = embedded && !shellChrome;
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [safeRect, setSafeRect] = useState<{ left: number; right: number; top: number; bottom: number } | null>(null);

  const activeTool = drawingToolFor(toolMode, activeGeometry);
  const presetTool: PresetTool | null = activeTool === null || activeTool === "eraser" || activeTool === "select" ? null : activeTool;
  const presets = presetTool ? settings.toolbar.presets[presetTool] : [];
  const activePresetIndex = presetTool ? settings.toolbar.activePreset[presetTool] : -1;
  const presetColour = presetTool ? presets[activePresetIndex] : undefined;
  const [menu, setMenu] = useState<RailMenu | null>(null);
  const [editingPresets, setEditingPresets] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const closeMenu = useCallback(() => { setMenu(null); setExactColor(""); setEditingPresets(false); setMoreOpen(false); }, []);
  const [lastTextKind, setLastTextKind] = useState<"text" | "equation">("text");
  const [penWidthDraft, setPenWidthDraft] = useState<string | null>(null);
  useEffect(() => {
    setMenu((current) => (current?.kind === "tool" && current.tool === activeTool ? current : null));
    setExactColor("");
    setEditingPresets(false);
  }, [activeTool]);
  const toolHoldTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toolHoldOrigin = useRef<{ x: number; y: number } | null>(null);
  const suppressToolClick = useRef(false);
  const cancelToolHold = useCallback(() => {
    if (toolHoldTimer.current !== null) clearTimeout(toolHoldTimer.current);
    toolHoldTimer.current = null;
    toolHoldOrigin.current = null;
  }, []);
  useEffect(() => cancelToolHold, [cancelToolHold]);
  useEffect(() => {
    if (presetColour === undefined || presetTool === "lasso") return;
    dispatch(presetTool === "fill"
      ? { type: "SET_BUCKET_FILL_COLOR", value: presetColour }
      : { type: "SET_CREATION_STROKE_COLOR", value: presetColour });
  }, [presetTool, presetColour, dispatch]);

  const refreshDragOffset = () => {
    const toolbar = toolbarRef.current?.closest<HTMLElement>("[data-diagram-tools]");
    if (!toolbar) return;
    const bounds = toolbar.getBoundingClientRect();
    dragOffset.current = {
      x: bounds.width * (0.5 - dragAnchor.current.x),
      y: bounds.height * (0.5 - dragAnchor.current.y)
    };
  };
  useLayoutEffect(() => {
    if (!dragPoint || !dragReady.current || !dragPointer.current) return;
    refreshDragOffset();
    const next = { x: dragPointer.current.x + dragOffset.current.x, y: dragPointer.current.y + dragOffset.current.y };
    if (Math.abs(next.x - dragPoint.x) > 0.5 || Math.abs(next.y - dragPoint.y) > 0.5) setDragPoint(next);
  }, [dragPoint]);

  useEffect(() => {
    if (!embedded) return;
    let viewport: HTMLElement | null = null;
    function measureCanvas() {
      if (!viewport?.isConnected) return;
      const bounds = viewport.getBoundingClientRect();
      if (bounds.width <= 16 || bounds.height <= 16) return;
      const cornerTop = Math.min(bounds.bottom, ...Array.from(
        document.querySelectorAll<HTMLElement>("[data-canvas-corner]"), (corner) => corner.getBoundingClientRect().top));
      const next = { left: bounds.left + 8, right: bounds.right - 8, top: bounds.top + 8, bottom: cornerTop - 8 };
      setSafeRect((current) => current?.left === next.left && current.right === next.right && current.top === next.top && current.bottom === next.bottom ? current : next);
    }
    const observer = new ResizeObserver(measureCanvas);
    function attachViewport() {
      if (viewport?.isConnected) return;
      observer.disconnect();
      viewport = document.querySelector<HTMLElement>("[data-canvas-viewport]");
      if (!viewport) return;
      observer.observe(viewport);
      if (viewport.parentElement) observer.observe(viewport.parentElement);
      measureCanvas();
    }
    const mounts = new MutationObserver(attachViewport);
    mounts.observe(document.getElementById("root") ?? document.body, { childList: true, subtree: true });
    attachViewport();
    window.addEventListener("resize", measureCanvas);
    return () => { mounts.disconnect(); observer.disconnect(); window.removeEventListener("resize", measureCanvas); };
  }, [embedded]);

  useLayoutEffect(() => {
    const toolbar = toolbarRef.current?.closest<HTMLElement>("[data-diagram-tools]");
    if (!toolbar || !dockPreview || dockPreview.dock === "floating") {
      dockGhost.current?.remove();
      dockGhost.current = null;
      return;
    }
    if (!dockGhost.current) {
      const ghost = toolbar.cloneNode(true) as HTMLElement;
      ghost.setAttribute("data-toolbar-preview", "");
      ghost.setAttribute("aria-hidden", "true");
      ghost.inert = true;
      toolbar.parentElement?.append(ghost);
      dockGhost.current = ghost;
    }
    const ghost = dockGhost.current;
    ghost.setAttribute("data-dock", dockPreview.dock);
    ghost.removeAttribute("style");
    if (dockPreview.dock === "left") {
      ghost.style.left = "44px";
      ghost.style.top = `${Math.max(0, Math.min(1, dockPreview.y / window.innerHeight)) * 100}%`;
    } else if (dockPreview.dock === "right") {
      ghost.style.right = "44px";
      ghost.style.top = `${Math.max(0, Math.min(1, dockPreview.y / window.innerHeight)) * 100}%`;
    } else if (dockPreview.dock === "top") {
      ghost.style.top = "60px";
      ghost.style.left = `${Math.max(0, Math.min(1, dockPreview.x / window.innerWidth)) * 100}%`;
    } else {
      ghost.style.bottom = "56px";
      ghost.style.left = `${Math.max(0, Math.min(1, dockPreview.x / window.innerWidth)) * 100}%`;
    }
    return () => {
      ghost.remove();
      dockGhost.current = null;
    };
  }, [dockPreview]);

  useLayoutEffect(() => {
    if (!embedded || dragPoint || !safeRect) return;
    const toolbar = toolbarRef.current?.closest<HTMLElement>("[data-diagram-tools]");
    if (!toolbar) return;
    function keepToolbarVisible() {
      const bounds = toolbar!.getBoundingClientRect();
      const x = Math.max((safeRect!.left + bounds.width / 2) / window.innerWidth,
        Math.min((safeRect!.right - bounds.width / 2) / window.innerWidth, settings.toolbar.x));
      const y = Math.max((safeRect!.top + bounds.height / 2) / window.innerHeight,
        Math.min((safeRect!.bottom - bounds.height / 2) / window.innerHeight, settings.toolbar.y));
      if (Math.abs(x - settings.toolbar.x) > 0.001 || Math.abs(y - settings.toolbar.y) > 0.001) updateToolbarSettings({ x, y });
    }
    keepToolbarVisible();
    const observer = new ResizeObserver(keepToolbarVisible);
    observer.observe(toolbar);
    window.addEventListener("resize", keepToolbarVisible);
    return () => { observer.disconnect(); window.removeEventListener("resize", keepToolbarVisible); };
  }, [embedded, dragPoint, safeRect, settings.toolbar, updateToolbarSettings]);

  const publishInsets = useCallback(() => {
    const toolbar = toolbarRef.current?.closest<HTMLElement>("[data-diagram-tools]");
    if (!embedded || !toolbar) return;
    const dock = toolbar.getAttribute("data-dock");
    const bounds = toolbar.getBoundingClientRect();
    publishOccupiedInsets({
      "--rail-inset-left": dock === "left" ? bounds.right : 0,
      "--rail-inset-right": dock === "right" ? window.innerWidth - bounds.left : 0,
      "--rail-inset-top": dock === "top" ? bounds.bottom : 0,
      "--rail-inset-bottom": dock === "bottom" ? window.innerHeight - bounds.top : 0
    });
  }, [embedded]);
  useLayoutEffect(publishInsets);
  useLayoutEffect(() => {
    const toolbar = toolbarRef.current?.closest<HTMLElement>("[data-diagram-tools]");
    if (!toolbar) return;
    const observer = new ResizeObserver(publishInsets);
    observer.observe(toolbar);
    window.addEventListener("resize", publishInsets);
    return () => { observer.disconnect(); window.removeEventListener("resize", publishInsets); };
  }, [publishInsets]);

  useEffect(() => {
    if (openPopupMode && openPopupMode !== "addShape" && openPopupMode !== "addMatrix" && openPopupMode !== toolMode) {
      setOpenPopupMode(null);
    }
  }, [openPopupMode, toolMode]);

  const closeAnyPopup = () => { setOpenPopupMode(null); closeMenu(); };

  const renderPopup = (popupKind: ToolPopupKind) => {
    if (popupKind === "shape-picker") {
      return (
        <ToolbarPopupSection title={embedded ? undefined : "Shape"}>
          <ToolbarPopupVisualChoiceGrid
            label="Node shapes"
            choices={SHAPE_POPUP_CHOICES}
            selectedId={selectedAddShape}
            onSelect={(id) => {
              dispatch({ type: "SET_ADD_SHAPE_PRESET", value: id as typeof selectedAddShape });
              dispatch({ type: "SET_TOOL_MODE", mode: "addShape" });
              closeAnyPopup();
            }}
            testIdPrefix="toolbar-shape-choice"
          />
        </ToolbarPopupSection>
      );
    }
    if (popupKind === "matrix-picker") {
      const maxColumns = 10;
      const maxRows = 8;
      const isSelected = (row: number, column: number): boolean =>
        row <= matrixPreviewRows && column <= matrixPreviewColumns;
      return (
        <ToolbarPopupSection title={embedded ? undefined : `Insert Matrix (${matrixPreviewColumns} x ${matrixPreviewRows})`}>
          <div
            className={popupCss.matrixPicker}
            role="listbox"
            aria-label="Matrix size"
            data-testid="toolbar-matrix-picker-grid"
            onMouseLeave={() => { setMatrixHoverSize(null); }}
          >
            {Array.from({ length: maxRows }, (_, rowIndex) => rowIndex + 1).map((row) => (
              <div key={row} className={popupCss.matrixPickerRow}>
                {Array.from({ length: maxColumns }, (_, columnIndex) => columnIndex + 1).map((column) => (
                  <button
                    key={`${row}-${column}`}
                    type="button"
                    role="option"
                    className={[
                      popupCss.matrixPickerCell,
                      isSelected(row, column) ? popupCss.matrixPickerCellSelected : ""
                    ].filter(Boolean).join(" ")}
                    onMouseEnter={() => { setMatrixHoverSize({ rows: row, columns: column }); }}
                    onFocus={() => { setMatrixHoverSize({ rows: row, columns: column }); }}
                    onClick={() => {
                      dispatch({ type: "SET_ADD_MATRIX_PRESET", rows: row, columns: column });
                      dispatch({ type: "SET_TOOL_MODE", mode: "addMatrix" });
                      setMatrixHoverSize(null);
                      closeAnyPopup();
                    }}
                    data-testid={`toolbar-matrix-picker-cell-${row}-${column}`}
                    aria-label={`${row} rows by ${column} columns`}
                    aria-selected={isSelected(row, column)}
                  />
                ))}
              </div>
            ))}
          </div>
        </ToolbarPopupSection>
      );
    }
    return null;
  };

  const geometryChoiceLabel = (choice: GeometryChoice) => constructionName(choice.mode, geometryChoiceVariant(choice, geometryVariant));
  const chooseGeometry = (choice: GeometryChoice) => {
    if (choice.more) {
      setGeometryPage(choice.more);
      return;
    }
    if (choice.construction) updateToolbarSettings(choice.construction);
    dispatch({ type: "SET_TOOL_MODE", mode: choice.mode });
    closeMenu();
  };

  const colourSelection = (value: string, target: "lines and text" | "fill") => {
    if (selectedElementIds.size === 0) return;
    const historyMergeKey = `color:${Date.now()}`;
    const inspected = { source, editHandles, parseOptions: { activeFigureId: activeFigureId ?? (figureCount > 1 ? null : undefined) } };
    for (const elementId of selectedElementIds) {
      const parts = (sceneElements ?? []).filter((part) => part.sourceRef.sourceId === elementId);
      const text = parts.find((part) => part.kind === "Text");
      const line = parts.find((part) => part.kind !== "Text");
      const writes = target === "fill"
        ? parts.slice(0, 1).map((part) => colourPropertyAction(part, inspected, "fill", value))
        : [
            ...(line ? [colourPropertyAction(line, inspected, "stroke", value)] : []),
            ...(text ? [colourPropertyAction(text, inspected, "text", value)] : [])
          ];
      for (const write of writes) {
        if (write.action) dispatch({ type: "APPLY_EDIT_ACTION", historyMergeKey, action: write.action });
      }
    }
  };
  const setPresets = (tool: PresetTool, colours: string[], active: number) => { updateToolbarSettings({
    presets: { ...settings.toolbar.presets, [tool]: colours },
    activePreset: { ...settings.toolbar.activePreset, [tool]: active }
  }); };
  const selectionKey = presetTool === "fill" ? "fill" : "lines and text";
  const tapPreset = (index: number) => {
    if (!presetTool) return;
    if (index === activePresetIndex) {
      setExactColor("");
      setMenu((current) => current?.kind === "colour" && current.index === index ? null : { kind: "colour", index });
      return;
    }
    setPresets(presetTool, presets, index);
    colourSelection(presets[index], selectionKey);
    closeMenu();
  };
  const addPreset = () => {
    if (!presetTool || presets.length >= MAX_PRESETS) return;
    const colours = [...presets, presets[activePresetIndex]];
    setPresets(presetTool, colours, colours.length - 1);
    setExactColor("");
    setMenu({ kind: "colour", index: colours.length - 1 });
  };
  const editPreset = (index: number, value: string) => {
    if (!presetTool) return;
    setPresets(presetTool, presets.map((colour, at) => at === index ? value : colour), index);
    colourSelection(value, selectionKey);
  };
  const movePreset = (index: number, offset: -1 | 1) => {
    if (!presetTool) return;
    const target = index + offset;
    const colours = presets.map((colour, at) => at === index ? presets[target] : at === target ? presets[index] : colour);
    setPresets(presetTool, colours, target);
    setMenu({ kind: "colour", index: target });
  };
  const removePreset = (index: number) => {
    if (!presetTool || presets.length <= 1) return;
    const colours = presets.filter((_, at) => at !== index);
    setPresets(presetTool, colours, Math.min(index, colours.length - 1));
    closeMenu();
  };

  const renderColourOptions = (index: number) => {
    const colour = presets[index];
    return <ToolbarPopupSection>
      <ColorPicker ariaLabel={`Colour ${index + 1}`} value={colour} syntaxValue={colour} allowNone={presetTool === "fill"}
        namedColorSwatches={projectNamedColorSwatches} onChange={(value) => { editPreset(index, value); }} />
      <form className={css.exactColorForm} onSubmit={(event) => {
        event.preventDefault();
        if (exactColor.trim()) { editPreset(index, exactColor.trim()); setExactColor(""); }
      }}>
        <label>Exact xcolor <input type="text" value={exactColor} placeholder={colour} onChange={(event) => { setExactColor(event.currentTarget.value); }} /></label>
        <button type="submit">Apply exact color</button>
      </form>
      <div className={css.presetActions}>
        <button type="button" aria-pressed={editingPresets} onClick={() => { setEditingPresets((current) => !current); }}>Edit</button>
        {editingPresets ? <>
          <button type="button" disabled={index === 0} onClick={() => { movePreset(index, -1); }}>Move earlier</button>
          <button type="button" disabled={index === presets.length - 1} onClick={() => { movePreset(index, 1); }}>Move later</button>
          <button type="button" disabled={presets.length <= 1} onClick={() => { removePreset(index); }}>Remove colour</button>
        </> : null}
      </div>
    </ToolbarPopupSection>;
  };

  const penWidth = settings.toolbar.penWidth;
  const setPenWidth = (text: string) => {
    setPenWidthDraft(text);
    const value = Number(text);
    if (text.trim() !== "" && Number.isFinite(value) && value >= PEN_WIDTH_MIN_PT && value <= PEN_WIDTH_MAX_PT) updateToolbarSettings({ penWidth: value });
  };
  const { penStyle, penOpacity, penSmoothing, keepOriginalStroke, eraserMode, eraserSize } = settings.toolbar;
  const simplification = settings.canvas.freehandSimplificationUnits;
  const eraserModeLabel = ERASER_MODES.find((mode) => mode.id === eraserMode)!.label;
  const renderPenMenu = () => <ToolbarPopupSection>
    <label className={css.menuField}>Width
      <input type="range" aria-label="Width" min={PEN_WIDTH_MIN_PT} max={PEN_WIDTH_MAX_PT} step={0.1} value={penWidth}
        onChange={(event) => { setPenWidthDraft(null); setPenWidth(event.currentTarget.value); }} />
      <input type="number" aria-label="Width value" min={PEN_WIDTH_MIN_PT} max={PEN_WIDTH_MAX_PT} step={0.1}
        value={penWidthDraft ?? String(penWidth)} onChange={(event) => { setPenWidth(event.currentTarget.value); }}
        onBlur={() => { setPenWidthDraft(null); }} />
    </label>
    <ToolbarPopupChoiceList label="Line style" choices={PEN_STYLES} selectedId={penStyle}
      onSelect={(style) => { updateToolbarSettings({ penStyle: style as PenStyle }); }} />
    <label className={css.menuField}>Opacity
      <input type="range" aria-label="Opacity" min={0.1} max={1} step={0.05} value={penOpacity}
        onChange={(event) => { updateToolbarSettings({ penOpacity: Number(event.currentTarget.value) }); }} />
      <output>{Math.round(penOpacity * 100)} %</output>
    </label>
    <label className={css.menuField}>Smoothing
      <input type="range" aria-label="Smoothing" min={0} max={1} step={0.05} value={penSmoothing}
        onChange={(event) => { updateToolbarSettings({ penSmoothing: Number(event.currentTarget.value) }); }} />
      <output>{penSmoothing.toFixed(2)}</output>
    </label>
    <label className={css.menuField}>Simplification
      <input type="range" aria-label="Simplification" min={0} max={2} step={0.05} value={simplification}
        onChange={(event) => { updateCanvasSettings({ freehandSimplificationUnits: Number(event.currentTarget.value) }); }} />
      <output>{simplification.toFixed(2)} cm</output>
    </label>
    <label className={css.menuCheck}>
      <input type="checkbox" aria-label="Keep original stroke" checked={keepOriginalStroke}
        onChange={(event) => { updateToolbarSettings({ keepOriginalStroke: event.currentTarget.checked }); }} />
      Keep original stroke
    </label>
  </ToolbarPopupSection>;

  const renderEraserMenu = () => <ToolbarPopupSection>
    <ToolbarPopupChoiceList label="Erase" choices={ERASER_MODES} selectedId={eraserMode}
      onSelect={(mode) => { updateToolbarSettings({ eraserMode: mode as EraserMode }); }} />
    <label className={css.menuField}>Size
      <input type="range" aria-label="Size" min={ERASER_SIZE_MIN_PX} max={ERASER_SIZE_MAX_PX} step={2} value={eraserSize}
        onChange={(event) => { updateToolbarSettings({ eraserSize: Number(event.currentTarget.value) }); }} />
      <output>{eraserSize} px</output>
    </label>
  </ToolbarPopupSection>;

  const renderShapesMenu = () => <ToolbarPopupSection>
    {isConstructing ? <div className={css.menuActions}>
      {}
      {constructionHasFinish ? <button type="button" onClick={() => { canvasSession.send({ type: "construction.finish" }); closeMenu(); }}>Finish</button> : null}
      <button type="button" onClick={() => { canvasSession.send({ type: "construction.cancel" }); closeMenu(); }}>Cancel</button>
    </div> : null}
    {geometryPage === "families" ? <>
      {isNumericConstruction(shownGeometry.id) ? <ShapeNumericEntry key={shownGeometry.id} construction={shownGeometry.id} onInserted={closeMenu} /> : null}
      {GEOMETRY_FAMILIES.map((family) => <div key={family.name} className={popupCss.family} role="group" aria-label={family.name}>
      <div className={popupCss.familyTitle}>{family.name}</div>
      <ToolbarPopupVisualChoiceGrid
        label={family.name}
        dense
        choices={family.choices.map((choice) => ({
          id: choice.id,
          label: geometryChoiceLabel(choice),
          preview: <choice.icon size={36} />,
          opensMore: choice.more !== undefined,
          disabled: getToolCapabilityStatus(choice.mode).status === "unsupported"
        }))}
        selectedId={shownGeometry.id}
        onSelect={(id) => { chooseGeometry(family.choices.find((choice) => choice.id === id)!); }}
      />
    </div>)}</> : <>
      <button type="button" className={popupCss.backButton} onClick={() => { setGeometryPage("families"); }}>‹ Shapes</button>
      {renderPopup(geometryPage === "shape" ? "shape-picker" : "matrix-picker")}
    </>}
  </ToolbarPopupSection>;

  const renderTextMenu = () => <ToolbarPopupSection>
    <ToolbarPopupVisualChoiceGrid
      label="Text"
      dense
      choices={[
        { id: "text", label: "Text", preview: <NodeIcon size={36} /> },
        { id: "equation", label: "Equation", preview: <EquationIcon size={36} />, disabled: !onInsertEquation }
      ]}
      selectedId={lastTextKind}
      onSelect={(id) => {
        const kind = id === "equation" ? "equation" : "text";
        setLastTextKind(kind);
        if (kind === "equation") onInsertEquation?.();
        else dispatch({ type: "SET_TOOL_MODE", mode: "addNode" });
        closeMenu();
      }}
    />
  </ToolbarPopupSection>;

  const renderToolMenu = (tool: DrawingTool) => {
    switch (tool) {
      case "select": return <ToolbarPopupSection><div>Select objects on the canvas.</div></ToolbarPopupSection>;
      case "lasso": return <ToolbarPopupSection><ToolbarPopupChoiceList
        label="Selection shape"
        choices={LASSO_SHAPES}
        selectedId={settings.toolbar.lassoShape}
        onSelect={(shape) => { updateToolbarSettings({ lassoShape: shape as ToolbarSettings["lassoShape"] }); closeMenu(); }}
      /></ToolbarPopupSection>;
      case "pen": return renderPenMenu();
      case "eraser": return renderEraserMenu();
      case "shapes": return renderShapesMenu();
      case "text": return renderTextMenu();
      case "fill": return renderColourOptions(activePresetIndex);
    }
  };

  const activateTool = (tool: DrawingTool) => {
    closeMenu();
    if (tool === "select") dispatch({ type: "SET_TOOL_MODE", mode: "select" });
    else if (tool === "lasso") dispatch({ type: "SET_TOOL_MODE", mode: "lasso" });
    else if (tool === "pen") dispatch({ type: "SET_TOOL_MODE", mode: "addFreehand" });
    else if (tool === "eraser") dispatch({ type: "SET_TOOL_MODE", mode: "erase" });
    else if (tool === "fill") dispatch({ type: "SET_TOOL_MODE", mode: "addBucket" });
    else if (tool === "text") {
      if (lastTextKind === "equation") onInsertEquation?.();
      else dispatch({ type: "SET_TOOL_MODE", mode: "addNode" });
    } else chooseGeometry(shownGeometry);
  };

  const openToolOptions = (tool: DrawingTool) => {
    if (tool !== activeTool) activateTool(tool);
    setGeometryPage("families");
    setExactColor("");
    setMenu({ kind: "tool", tool });
  };

  const tapTool = (tool: DrawingTool) => {
    if (tool === activeTool) {
      setGeometryPage("families");
      setExactColor("");
      setMenu((current) =>
        current?.kind === "tool" && current.tool === tool ? null : { kind: "tool", tool });
      return;
    }
    activateTool(tool);
  };

  const toolIcon = (tool: DrawingTool) => {
    const iconFor = (mode: ToolMode) => TOOL_BUTTONS.find((button) => button.mode === mode)!.icon;
    if (tool === "select") return iconFor("select");
    if (tool === "lasso") return iconFor("lasso");
    if (tool === "pen") return iconFor("addFreehand");
    if (tool === "eraser") return iconFor("erase");
    if (tool === "shapes") return shownGeometry.icon;
    if (tool === "text") return Type;
    return iconFor("addBucket");
  };

  const renderToolItem = ({ tool, label }: (typeof DRAWING_TOOLS)[number]) => {
    const active = tool === activeTool;
    const open = menu?.kind === "tool" && menu.tool === tool;
    const Icon = toolIcon(tool);
    const description = tool === "shapes" ? geometryChoiceLabel(shownGeometry)
      : tool === "eraser" ? eraserModeLabel
        : undefined;
    const [shortcut] = shortcutsFor(TOOL_SHORTCUT_COMMAND[tool], settings.keybindings);
    const tooltip = `${label}${description ? `: ${description}` : ""}${shortcut ? ` (${shortcutLabel(shortcut)})` : ""}`;
    const startHold = (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return;
      suppressToolClick.current = false;
      cancelToolHold();
      toolHoldOrigin.current = { x: event.clientX, y: event.clientY };
      toolHoldTimer.current = setTimeout(() => {
        toolHoldTimer.current = null;
        suppressToolClick.current = true;
        openToolOptions(tool);
      }, TOOL_HOLD_MS);
    };
    const moveHold = (event: ReactPointerEvent<HTMLButtonElement>) => {
      const origin = toolHoldOrigin.current;
      if (origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > TOOL_HOLD_SLOP_PX) {
        cancelToolHold();
      }
    };
    return <ToolbarToolPopup key={tool} label="Active Tool Menu" open={open} onClose={closeMenu} popup={open ? renderToolMenu(tool) : null}
      popupClassName={tool === "shapes" ? popupCss.geometryPicker : undefined}>
      <RenderedTooltip content={tooltip}>
        <button type="button" className={[css.btn, active ? css.btnActive : ""].filter(Boolean).join(" ")}
          aria-label={label} aria-description={description} aria-pressed={active}
          aria-haspopup="dialog" aria-expanded={open}
          onPointerDown={startHold} onPointerMove={moveHold} onPointerUp={cancelToolHold}
          onPointerCancel={() => { cancelToolHold(); suppressToolClick.current = false; }}
          onClick={() => {
            if (suppressToolClick.current) { suppressToolClick.current = false; return; }
            tapTool(tool);
          }}>
          <Icon size={18} />
        </button>
      </RenderedTooltip>
    </ToolbarToolPopup>;
  };

  const renderPreset = (colour: string, index: number) => {
    const active = index === activePresetIndex;
    const open = menu?.kind === "colour" && menu.index === index;
    return <ToolbarToolPopup key={`preset-${index}`} label="Colour options" open={open} onClose={closeMenu} popup={open ? renderColourOptions(index) : null}>
      <RenderedTooltip content={`Choose colour ${index + 1}`}>
      <button type="button" className={[css.btn, css.presetButton].join(" ")}
        aria-label={`Colour ${index + 1}: ${colour}`} aria-pressed={active} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => { tapPreset(index); }}>
        <span className={css.colorSwatch} style={{ background: cssColorForToken(colour, namedColorLookup) ?? "transparent" }} />
      </button>
      </RenderedTooltip>
    </ToolbarToolPopup>;
  };

  const finishToolbarDrag = (clientX: number, clientY: number) => {
    if (!dragReady.current) return;
    refreshDragOffset();
    dragPointer.current = null;
    dragReady.current = false;
    setDragPoint(null);
    setDockPreview(null);
    const dock = dockAt(clientX, clientY);
    const bounds = toolbarRef.current?.closest<HTMLElement>("[data-diagram-tools]")?.getBoundingClientRect();
    const width = bounds?.width ?? 44;
    const height = bounds?.height ?? 44;
    const requestedX = dock === "floating" ? clientX + dragOffset.current.x : clientX;
    const requestedY = dock === "floating" ? clientY + dragOffset.current.y : clientY;
    const centerX = Math.max((safeRect?.left ?? 0) + width / 2, Math.min((safeRect?.right ?? window.innerWidth) - width / 2, requestedX));
    const centerY = Math.max((safeRect?.top ?? 0) + height / 2, Math.min((safeRect?.bottom ?? window.innerHeight) - height / 2, requestedY));
    updateToolbarSettings({ dock, x: Math.max(0, Math.min(1, centerX / window.innerWidth)), y: Math.max(0, Math.min(1, centerY / window.innerHeight)) });
  };

  const toolbarElement = toolbarRef.current?.closest<HTMLElement>("[data-diagram-tools]");
  const bounds = toolbarElement?.getBoundingClientRect();
  const parentBounds = toolbarElement?.offsetParent?.getBoundingClientRect();
  const width = Math.min(bounds?.width ?? 44, safeRect ? safeRect.right - safeRect.left : window.innerWidth);
  const height = Math.min(bounds?.height ?? 44, safeRect ? safeRect.bottom - safeRect.top : window.innerHeight);
  const requestedX = dragPoint?.x ?? settings.toolbar.x * window.innerWidth;
  const requestedY = dragPoint?.y ?? settings.toolbar.y * window.innerHeight;
  const centerX = safeRect ? Math.max(safeRect.left + width / 2, Math.min(safeRect.right - width / 2, requestedX)) : requestedX;
  const centerY = safeRect ? Math.max(safeRect.top + height / 2, Math.min(safeRect.bottom - height / 2, requestedY)) : requestedY;
  const parentX = parentBounds?.left ?? 0, parentY = parentBounds?.top ?? 0;
  const dock = dragPoint ? "floating" : settings.toolbar.dock;
  const toolbarPosition = {
    ...(dock === "left" ? { left: (safeRect?.left ?? 44) - parentX, top: centerY - parentY }
      : dock === "right" ? { left: (safeRect?.right ?? window.innerWidth) - width - parentX, top: centerY - parentY }
        : dock === "top" ? { left: centerX - parentX, top: (safeRect?.top ?? 60) - parentY }
          : dock === "bottom" ? { left: centerX - parentX, top: (safeRect?.bottom ?? window.innerHeight) - height - parentY }
            : { left: centerX - parentX, top: centerY - parentY }),
    width: dock === "left" || dock === "right" ? undefined : "max-content",
    maxWidth: safeRect ? safeRect.right - safeRect.left : undefined,
    maxHeight: safeRect ? safeRect.bottom - safeRect.top : undefined,
    visibility: safeRect ? "visible" as const : "hidden" as const
  };
  const verticalDock = dock === "left" || dock === "right";
  const toolStripSize = safeRect ? (verticalDock
    ? { maxHeight: Math.max(44, safeRect.bottom - safeRect.top - 40) }
    : { maxWidth: Math.max(44, safeRect.right - safeRect.left - 40) }) : undefined;

  const renderShapeButton = () => {
    const mode = "addShape" as const;
    const toolDef = TOOL_BUTTONS.find((b) => b.mode === mode)!;
    const capability = getToolCapabilityStatus(mode);
    const unsupported = capability.status === "unsupported";
    const buttonTitle = unsupported
      ? `${toolDef.title}\n${capability.reason}`
      : toolDef.title;
    const Icon = toolDef.icon;
    const isActive = toolMode === mode;

    return (
      <ToolbarToolPopup
        key={mode}
        open={openPopupMode === mode}
        onClose={() => { setOpenPopupMode(null); }}
        popup={renderPopup("shape-picker")}
        popupTestId="toolbar-tool-popup-addShape"
      >
        <RenderedTooltip content={buttonTitle}>
          <button
            type="button"
            className={[css.btn, isActive ? css.btnActive : ""].filter(Boolean).join(" ")}
            aria-label={toolDef.label}
              aria-pressed={isActive}
            aria-haspopup="dialog"
            aria-expanded={openPopupMode === mode}
            disabled={unsupported}
            onClick={() => {
              setOpenPopupMode((current) => (current === mode ? null : mode));
            }}
          >
            <Icon size={18} />
          </button>
        </RenderedTooltip>
      </ToolbarToolPopup>
    );
  };

  const renderMatrixButton = () => {
    const mode = "addMatrix" as const;
    const toolDef = TOOL_BUTTONS.find((b) => b.mode === mode)!;
    const capability = getToolCapabilityStatus(mode);
    const unsupported = capability.status === "unsupported";
    const buttonTitle = unsupported
      ? `${toolDef.title}\n${capability.reason}`
      : toolDef.title;
    const Icon = toolDef.icon;
    const isActive = toolMode === mode;

    return (
      <ToolbarToolPopup
        key={mode}
        open={openPopupMode === mode}
        onClose={() => {
          setOpenPopupMode(null);
          setMatrixHoverSize(null);
        }}
        popup={renderPopup("matrix-picker")}
        popupTestId="toolbar-tool-popup-addMatrix"
      >
        <RenderedTooltip content={buttonTitle}>
          <button
            type="button"
            className={[css.btn, isActive ? css.btnActive : ""].filter(Boolean).join(" ")}
            aria-label={toolDef.label}
              aria-pressed={isActive}
            aria-haspopup="dialog"
            aria-expanded={openPopupMode === mode}
            disabled={unsupported}
            onClick={() => {
              setMatrixHoverSize(null);
              setOpenPopupMode((current) => (current === mode ? null : mode));
            }}
          >
            <Icon size={18} />
          </button>
        </RenderedTooltip>
      </ToolbarToolPopup>
    );
  };

  const renderStandardButton = (toolDef: (typeof TOOL_BUTTONS)[number]) => {
    const { mode, label, title, icon: Icon } = toolDef;
    const capability = getToolCapabilityStatus(mode);
    const unsupported = capability.status === "unsupported";
    const named = mode === "erase" ? `Eraser: ${eraserModeLabel}` : title;
    const buttonTitle = unsupported
      ? `${named}\n${capability.reason}`
      : named;
    const isActive = toolMode === mode;

    return (
      <RenderedTooltip key={mode} content={buttonTitle}>
        <button
          type="button"
          className={[css.btn, isActive ? css.btnActive : ""].filter(Boolean).join(" ")}
          aria-label={label}
          aria-pressed={isActive}
          disabled={unsupported}
          onClick={() => {
            dispatch({ type: "SET_TOOL_MODE", mode });
            setOpenPopupMode(null);
          }}
        >
          <Icon size={18} />
        </button>
      </RenderedTooltip>
    );
  };

  if (embedded) return <><div data-diagram-tools data-dock={dragPoint ? "floating" : settings.toolbar.dock} style={toolbarPosition}>
    <div ref={toolbarRef} className={css.embeddedTools}>
      {}
      <div className={css.grip} data-toolbar-grip aria-hidden="true"
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          const toolbar = event.currentTarget.closest<HTMLElement>("[data-diagram-tools]")!;
          const bounds = toolbar.getBoundingClientRect();
          dragAnchor.current = { x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height };
          dragPointer.current = { x: event.clientX, y: event.clientY };
          refreshDragOffset();
          dragReady.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          closeMenu();
          setMoreOpen(false);
          setDragPoint({ x: event.clientX + dragOffset.current.x, y: event.clientY + dragOffset.current.y });
          setDockPreview({ dock: dockAt(event.clientX, event.clientY), x: event.clientX, y: event.clientY });
        }}
        onPointerMove={(event) => {
          if (!dragReady.current) return;
          dragPointer.current = { x: event.clientX, y: event.clientY };
          refreshDragOffset();
          setDragPoint({ x: event.clientX + dragOffset.current.x, y: event.clientY + dragOffset.current.y });
          setDockPreview({ dock: dockAt(event.clientX, event.clientY), x: event.clientX, y: event.clientY });
        }}
        onPointerUp={(event) => { finishToolbarDrag(event.clientX, event.clientY); }}
        onPointerCancel={() => {
          dragPointer.current = null;
          dragReady.current = false;
          setDragPoint(null);
          setDockPreview(null);
        }} />
      <div className={css.toolGrid} style={toolStripSize}>
        {DRAWING_TOOLS.map(renderToolItem)}
        {presetTool ? <>
          <div className={css.toolSeparator} aria-hidden="true" />
          {presets.map(renderPreset)}
          <RenderedTooltip content="Add a colour preset">
            <button type="button" className={css.btn} aria-label="Add colour" disabled={presets.length >= MAX_PRESETS} onClick={addPreset}>
              <RiAddLine size={18} />
            </button>
          </RenderedTooltip>
        </> : null}
        <div className={css.toolSeparator} aria-hidden="true" />
        <SnapControl triggerClassName={css.btn} activeClassName={css.btnActive} />
        {dockMore ? <>
          <div className={css.toolSeparator} aria-hidden="true" />
          <ToolbarToolPopup label="More" open={moreOpen} onClose={() => { setMoreOpen(false); }} popup={moreOpen ? <ToolbarPopupSection>
            <div role="menu" aria-label="More" className={popupCss.choiceList}>
              {([
                ["undo", "Undo", RiArrowGoBackLine],
                ["redo", "Redo", RiArrowGoForwardLine],
                ["layers", "Layers", RiStackLine],
                ["properties", "Properties", RiListSettingsLine],
                ["settings", "Settings", RiSettings3Line],
              ] as const).map(([id, label, Icon]) => (
                <button key={id} type="button" role="menuitem" aria-label={label} className={css.btn} style={{ width: 44, height: 44 }}
                  onClick={() => {
                    setMoreOpen(false);
                    if (id === "undo") {
                      window.dispatchEvent(new Event("tikz-embed-undo-request"));
                    } else if (id === "redo") {
                      window.dispatchEvent(new Event("tikz-embed-redo-request"));
                    } else if (id === "layers") {
                      document.documentElement.dataset.embedPanel = document.documentElement.dataset.embedPanel === "layers" ? "" : "layers";
                      window.dispatchEvent(new Event("tikz-embed-panel"));
                    } else if (id === "properties") {
                      document.documentElement.dataset.embedPanel = document.documentElement.dataset.embedPanel === "properties" ? "" : "properties";
                      window.dispatchEvent(new Event("tikz-embed-panel"));
                    } else if (id === "settings") {
                      window.dispatchEvent(new Event("tikz-embed-settings-request"));
                    }
                  }}>
                  <Icon size={18} />
                </button>
              ))}
            </div>
          </ToolbarPopupSection> : null}>
            <RenderedTooltip content="Show more controls">
              <button type="button" className={[css.btn, moreOpen ? css.btnActive : ""].filter(Boolean).join(" ")}
                aria-label="More" aria-haspopup="dialog" aria-expanded={moreOpen}
                onClick={() => { closeMenu(); setMoreOpen((open) => !open); }}>
                <RiMoreLine size={18} />
              </button>
            </RenderedTooltip>
          </ToolbarToolPopup>
        </> : null}
      </div>
    </div>
  </div>{dockPreview ? createPortal(<div className={css.dockGuide} aria-hidden="true">
    {(["left", "top", "right", "bottom"] as const).map((dock) => <div key={dock}
      className={[css.dockZone, css[`dockZone${dock[0].toUpperCase()}${dock.slice(1)}`], dockPreview.dock === dock ? css.dockZoneActive : ""].filter(Boolean).join(" ")}
      data-dock-target={dock} />)}
  </div>, document.body) : null}</>;

  const toolbar = (
    <div ref={toolbarRef} className={`${css.toolbar}${isMacDesktop ? ` ${css.toolbarDesktop}` : ""}`} data-tauri-drag-region data-select="chrome">
      {showAppTitle ? (
        <>
          <span className={css.title}>
            TikZ Editor <span className={css.titleQualifier}>Web</span>
          </span>
          <div className={css.separator} />
        </>
      ) : null}

      <div className={css.group}>
        {TOOL_BUTTONS.flatMap((toolDef) => {
          const separator = toolDef.separatorBefore ? <div key={`sep-${toolDef.mode}`} className={css.separator} /> : null;
          let button;
          if (toolDef.mode === "addMatrix") {
            button = renderMatrixButton();
          } else if (toolDef.mode === "addShape") {
            button = renderShapeButton();
          } else {
            button = renderStandardButton(toolDef);
          }
          return separator ? [separator, button] : [button];
        })}
      </div>
      <div className={css.spacer} />
      {updateChip ? (
        <RenderedTooltip content={`Install update ${updateChip.version}`}>
          <button
            type="button"
            className={css.updateChip}
            onClick={updateChip.onClick}
            data-testid="toolbar-update-chip"
            aria-label={`Update available: ${updateChip.version}`}
          >
            <RiDownloadCloudLine size={15} aria-hidden="true" />
            <span>Update available</span>
          </button>
        </RenderedTooltip>
      ) : null}
    </div>
  );
  return toolbar;
}
