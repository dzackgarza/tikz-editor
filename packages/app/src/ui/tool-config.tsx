import React from "react";
import { RiEraserLine } from "@remixicon/react";
import { Lasso } from "lucide-react";
import type { SnapToolPointerKind } from "tikz-editor/edit/snapping";
import type { ArcConstruction, CircleConstruction } from "../settings/types";
import type { ToolMode } from "../store/types";


function SelectIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 2L5 14L8.5 10.5L11 16L13 15L10.5 9.5L15 9L5 2Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

function EraserIcon({ size = 20 }: { size?: number }) {
  return <RiEraserLine size={size} />;
}

function LassoIcon({ size = 20 }: { size?: number }) {
  return <Lasso size={size} />;
}

function MagnifyIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="8" cy="8" r="4.8" />
      <path d="M11.4 11.4L16 16" />
    </svg>
  );
}

function NodeIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="16" height="14" stroke="currentColor" strokeOpacity="0.62" strokeDasharray="2 2" />
      <text x="10" y="13.5" fontSize="11" fontWeight="600" textAnchor="middle" fill="currentColor" stroke="none">A</text>
    </svg>
  );
}

function PointIcon({ size = 20 }: { size?: number }) {
  return <svg viewBox="0 0 20 20" width={size} height={size}><circle cx="10" cy="10" r="2.5" fill="currentColor" /></svg>;
}

function ImageIcon({ size = 20 }: { size?: number }) {
  return <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="3" width="16" height="14" rx="1" /><circle cx="7" cy="8" r="1.5" /><path d="m3 15 5-5 3 3 2-2 4 4" /></svg>;
}

function MatrixIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 3.5H3.2V16.5H5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M15 3.5H16.8V16.5H15" stroke="currentColor" strokeWidth="1.2" />
      <text x="7.4" y="8.7" fontSize="4.1" textAnchor="middle" fill="currentColor" stroke="none">a</text>
      <text x="12.6" y="8.7" fontSize="4.1" textAnchor="middle" fill="currentColor" stroke="none">b</text>
      <text x="7.4" y="13.5" fontSize="4.1" textAnchor="middle" fill="currentColor" stroke="none">c</text>
      <text x="12.6" y="13.5" fontSize="4.1" textAnchor="middle" fill="currentColor" stroke="none">d</text>
    </svg>
  );
}

function ShapeIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none">
      <polygon fill="currentColor" fillOpacity="0.55" points="7,0 9,5 14,5 10,8.5 12,14 7,11 2,14 3.5,8.5 0,5 5,5" />
      <polygon fill="currentColor" fillOpacity="0.9" points="7,10 14,10 14,7 19,13 14,19 14,16 7,16" />
    </svg>
  );
}

function PathIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 16L8 8L12 12L17 4" />
      <circle cx="3" cy="16" r="1.5" fill="currentColor" />
      <circle cx="8" cy="8" r="1.5" fill="currentColor" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
      <circle cx="17" cy="4" r="1.5" fill="currentColor" />
    </svg>
  );
}

function FreehandIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 14C5 10 7 8 10 9C13 10 14 14 17 6" />
    </svg>
  );
}

function LineIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="4" y1="16" x2="16" y2="4" />
    </svg>
  );
}

function ArrowIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="4" y1="16" x2="16" y2="4" />
      <polyline points="10,4 16,4 16,10" />
    </svg>
  );
}

function BezierIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 15C3 15 7 3 10 10C13 17 17 5 17 5" />
      <circle cx="3" cy="15" r="1.5" fill="currentColor" />
      <circle cx="17" cy="5" r="1.5" fill="currentColor" />
    </svg>
  );
}

function GridIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="14" height="14" />
      <line x1="3" y1="10" x2="17" y2="10" />
      <line x1="10" y1="3" x2="10" y2="17" />
    </svg>
  );
}

function RectIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="14" height="10" />
    </svg>
  );
}

function EllipseIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="10" cy="10" rx="7" ry="4.5" />
    </svg>
  );
}

function CircleIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="6.5" />
    </svg>
  );
}

function ArcIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M3 16a7 7 0 0 1 14 0" />
      <circle cx="10" cy="16" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function CircleCentreIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="6.5" />
      <line x1="10" y1="10" x2="16.5" y2="10" strokeOpacity="0.6" />
      <circle cx="10" cy="10" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="10" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}

function CircleDiameterIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="6.5" />
      <line x1="3.5" y1="10" x2="16.5" y2="10" strokeOpacity="0.6" />
      <circle cx="3.5" cy="10" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="10" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}

function CircleThreePointsIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="6.5" />
      <circle cx="10" cy="3.5" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="15.6" cy="13.3" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="4.4" cy="13.3" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}

function ArcCentreIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 16a7 7 0 0 1 14 0" />
      <path d="M3 16L10 16L17 16" strokeOpacity="0.6" />
      <circle cx="10" cy="16" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="3" cy="16" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="17" cy="16" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}

function ArcThreePointsIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 16a7 7 0 0 1 14 0" />
      <circle cx="3" cy="16" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="10" cy="9" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="17" cy="16" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}

function EquationIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="currentColor">
      <text x="3" y="14.5" fontSize="12" fontStyle="italic" fontFamily="serif">x</text>
      <text x="10" y="9" fontSize="7" fontFamily="serif">2</text>
      <text x="13" y="14.5" fontSize="9" fontFamily="serif">dx</text>
    </svg>
  );
}

export { EquationIcon, NodeIcon };

function BucketIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
      <path d="M19.2277 18.7323L20.9955 16.9645L22.7632 18.7323C23.7395 19.7086 23.7395 21.2915 22.7632 22.2678C21.7869 23.2441 20.204 23.2441 19.2277 22.2678C18.2514 21.2915 18.2514 19.7086 19.2277 18.7323ZM8.87861 1.07971L20.1923 12.3934C20.5828 12.7839 20.5828 13.4171 20.1923 13.8076L11.707 22.2929C11.3165 22.6834 10.6833 22.6834 10.2928 22.2929L1.80754 13.8076C1.41702 13.4171 1.41702 12.7839 1.80754 12.3934L9.58572 4.61525L7.4644 2.49393L8.87861 1.07971ZM10.9999 6.02946L3.92886 13.1005H18.071L10.9999 6.02946Z" />
    </svg>
  );
}

type ToolIconType = ({ size }: { size?: number }) => React.ReactElement;

export type ToolButtonDef = {
  mode: ToolMode;
  label: string;
  title: string;
  icon: ToolIconType;
  popupKind?: ToolPopupKind;
  autoOpenPopup?: boolean;
  separatorBefore?: true;
};

export type ToolPopupKind = "shape-picker" | "matrix-picker" | "line-picker";


export const TOOL_BUTTONS: readonly ToolButtonDef[] = [
  { mode: "select",     label: "Select",   title: "Select", icon: SelectIcon },
  { mode: "lasso",      label: "Lasso",    title: "Lasso selection",       icon: LassoIcon },
  { mode: "erase",      label: "Eraser",   title: "Eraser",      icon: EraserIcon },
  { mode: "magnify",    label: "Magnify",  title: "Magnify", icon: MagnifyIcon },
  { mode: "addNode",    label: "Node",     title: "Node", icon: NodeIcon,     separatorBefore: true },
  { mode: "addPoint",   label: "Point",    title: "Point",                    icon: PointIcon },
  { mode: "addImage",   label: "Image",    title: "Image",                    icon: ImageIcon },
  { mode: "addShape",   label: "Shape",    title: "Shape", icon: ShapeIcon,    popupKind: "shape-picker" },
  { mode: "addMatrix",  label: "Matrix",   title: "Matrix",                      icon: MatrixIcon,   popupKind: "matrix-picker" },
  { mode: "addLine",    label: "Line",     title: "Line", icon: LineIcon,     separatorBefore: true },
  { mode: "addArrow",   label: "Arrow",    title: "Arrow", icon: ArrowIcon },
  { mode: "addBezier",  label: "Bezier",   title: "Bezier", icon: BezierIcon },
  { mode: "addPath",    label: "Path",     title: "Path", icon: PathIcon },
  { mode: "addFreehand", label: "Freehand", title: "Freehand", icon: FreehandIcon },
  { mode: "addGrid",    label: "Grid",     title: "Grid",                        icon: GridIcon,     separatorBefore: true },
  { mode: "addRect",    label: "Rect",     title: "Rectangle", icon: RectIcon },
  { mode: "addEllipse", label: "Ellipse",  title: "Ellipse", icon: EllipseIcon },
  { mode: "addCircle",  label: "Circle",   title: "Circle", icon: CircleIcon },
  { mode: "addArc",     label: "Arc",      title: "Arc",                       icon: ArcIcon },
  { mode: "addBucket",  label: "Bucket",   title: "Bucket",                      icon: BucketIcon,   separatorBefore: true },
];

export const TOOL_CREATE_MODES = [
  "addPath",
  "addLine",
  "addArrow",
  "addBezier",
  "addFreehand",
  "addGrid",
  "addRect",
  "addEllipse",
  "addCircle",
  "addShape"
] as const;

export type ToolCreateMode = (typeof TOOL_CREATE_MODES)[number];

const TOOL_POPUP_KIND_MAP = new Map<ToolMode, ToolPopupKind>(
  TOOL_BUTTONS.flatMap((tool) => (tool.popupKind ? [[tool.mode, tool.popupKind] as const] : []))
);

const TOOL_CREATE_MODE_SET = new Set<ToolCreateMode>(TOOL_CREATE_MODES);

export function toolModePopupKind(mode: ToolMode): ToolPopupKind | null {
  return TOOL_POPUP_KIND_MAP.get(mode) ?? null;
}

export function toolModeHasPopup(mode: ToolMode): boolean {
  return toolModePopupKind(mode) != null;
}

export function toolModeAutoOpensPopup(mode: ToolMode): boolean {
  void mode;
  return false;
}

export function isToolCreateMode(mode: ToolMode): mode is ToolCreateMode {
  return TOOL_CREATE_MODE_SET.has(mode as ToolCreateMode);
}

export function toolCreateSnapKind(mode: ToolCreateMode): SnapToolPointerKind {
  if (mode === "addGrid" || mode === "addRect" || mode === "addEllipse" || mode === "addShape") {
    return "rect-corner";
  }
  if (mode === "addCircle") {
    return "circle-edge";
  }
  return "line-end";
}

export function shouldConstrainToolCreateToSquare(mode: ToolCreateMode): boolean {
  return mode === "addGrid" || mode === "addRect" || mode === "addEllipse";
}

export function toolCreateConstraintLabel(mode: ToolCreateMode): string {
  return shouldConstrainToolCreateToSquare(mode) ? "Square" : "Angle";
}

export type GeometryChoice = {
  id: string;
  mode: ToolMode;
  construction?: { circleConstruction: CircleConstruction } | { arcConstruction: ArcConstruction };
  icon: ToolIconType;
  more?: "shape" | "matrix";
};

export type GeometryFamily = { name: string; choices: readonly GeometryChoice[] };

export const GEOMETRY_FAMILIES: readonly GeometryFamily[] = [
  { name: "Lines and arrows", choices: [
    { id: "addPoint", mode: "addPoint", icon: PointIcon },
    { id: "addLine", mode: "addLine", icon: LineIcon },
    { id: "addArrow", mode: "addArrow", icon: ArrowIcon },
    { id: "addPath", mode: "addPath", icon: PathIcon }
  ] },
  { name: "Curves", choices: [{ id: "addBezier", mode: "addBezier", icon: BezierIcon }] },
  { name: "Circles and arcs", choices: [
    { id: "addCircle:centre", mode: "addCircle", construction: { circleConstruction: "centre" }, icon: CircleCentreIcon },
    { id: "addCircle:diameter", mode: "addCircle", construction: { circleConstruction: "diameter" }, icon: CircleDiameterIcon },
    { id: "addCircle:three-points", mode: "addCircle", construction: { circleConstruction: "three-points" }, icon: CircleThreePointsIcon },
    { id: "addArc:centre", mode: "addArc", construction: { arcConstruction: "centre" }, icon: ArcCentreIcon },
    { id: "addArc:three-points", mode: "addArc", construction: { arcConstruction: "three-points" }, icon: ArcThreePointsIcon }
  ] },
  { name: "Shapes", choices: [
    { id: "addRect", mode: "addRect", icon: RectIcon },
    { id: "addEllipse", mode: "addEllipse", icon: EllipseIcon },
    { id: "addShape", mode: "addShape", icon: ShapeIcon, more: "shape" }
  ] },
  { name: "Diagrams", choices: [
    { id: "addGrid", mode: "addGrid", icon: GridIcon },
    { id: "addMatrix", mode: "addMatrix", icon: MatrixIcon, more: "matrix" },
    { id: "addImage", mode: "addImage", icon: ImageIcon }
  ] }
];

const GEOMETRY_CHOICES = GEOMETRY_FAMILIES.flatMap((family) => family.choices);

export function geometryChoiceFor(mode: ToolMode, variant: { circle: CircleConstruction; arc: ArcConstruction }): GeometryChoice | null {
  const id = mode === "addCircle" ? `addCircle:${variant.circle}` : mode === "addArc" ? `addArc:${variant.arc}` : mode;
  return GEOMETRY_CHOICES.find((choice) => choice.id === id) ?? null;
}

export function geometryChoiceVariant(choice: GeometryChoice, current: { circle: CircleConstruction; arc: ArcConstruction }): { circle: CircleConstruction; arc: ArcConstruction } {
  if (!choice.construction) return current;
  return "circleConstruction" in choice.construction
    ? { ...current, circle: choice.construction.circleConstruction }
    : { ...current, arc: choice.construction.arcConstruction };
}

export const TOOL_HINTS: Partial<Record<ToolMode, string>> = {
  magnify: "Hold and drag to magnify the canvas",
  addFreehand: "Press and drag to draw",
};

export function isCreationToolMode(mode: ToolMode): boolean {
  return mode === "addArc" || mode === "addPoint" || mode === "addImage" || TOOL_CREATE_MODE_SET.has(mode as ToolCreateMode);
}

const SELECTING_TOOLS: ReadonlySet<ToolMode> = new Set(["select", "lasso"]);

export function isSelectingTool(mode: ToolMode): boolean {
  return SELECTING_TOOLS.has(mode);
}

export function toolSupportsStroke(mode: ToolMode): boolean {
  return !isSelectingTool(mode) && mode !== "erase" && mode !== "magnify" && mode !== "addBucket" && mode !== "addMatrix";
}

export function toolSupportsFill(mode: ToolMode): boolean {
  return mode === "addRect" || mode === "addEllipse" || mode === "addCircle" || mode === "addShape";
}

export function getToolLabel(mode: ToolMode): string {
  const def = TOOL_BUTTONS.find((b) => b.mode === mode);
  return def?.label ?? mode;
}
