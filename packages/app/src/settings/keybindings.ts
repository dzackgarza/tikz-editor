import { z } from "zod";
import { APP_MENU_COMMAND_IDS as ID, APP_MENU_DEFINITION, type AppMenuCommandId, type AppMenuItem } from "../app-menu";

export type ShortcutOverrides = Partial<Record<AppMenuCommandId, string[]>>;
export type ShortcutEvent = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;
export type ShortcutCommand = { id: AppMenuCommandId; label: string; defaults: string[]; embedded: boolean };

const embeddedViewCommands = new Set<AppMenuCommandId>([
  ID.FIT_TO_CONTENT, ID.ZOOM_IN, ID.ZOOM_OUT, ID.TOGGLE_GRID, ID.TOGGLE_OUTPUT_BOUNDS,
  ID.TOGGLE_SNAPPING, ID.TOGGLE_LATTICE_LOCK, ID.TOGGLE_SNAP_OBJECTS, ID.TOGGLE_SNAP_ALIGNMENT,
  ID.TOGGLE_RULERS, ID.TOGGLE_GUIDES, ID.TOGGLE_INSPECTOR_PANEL, ID.TOGGLE_OBJECTS_PANEL, ID.OPEN_SETTINGS
]);
const GLOBAL_SHORTCUT_COMMAND_IDS = new Set<AppMenuCommandId>([
  ID.NEW_DOCUMENT, ID.OPEN_DOCUMENT, ID.SAVE_DOCUMENT, ID.CLOSE_DOCUMENT,
  ID.FORMAT_TIKZ, ID.TOGGLE_ASSISTANT_PANEL
]);
export function isShortcutCommandInScope(command: ShortcutCommand, embedded: boolean): boolean {
  return !embedded || command.embedded || GLOBAL_SHORTCUT_COMMAND_IDS.has(command.id);
}

const commands = new Map<AppMenuCommandId, ShortcutCommand>();
function collect(items: readonly AppMenuItem[], menu: string): void {
  for (const item of items) {
    if (item.kind === "submenu") { collect(item.items, item.label); continue; }
    if (item.kind !== "command") continue;
    const existing = commands.get(item.commandId);
    if (existing) {
      if (item.accelerator && !existing.defaults.includes(item.accelerator)) existing.defaults.push(item.accelerator);
      continue;
    }
    const embedded = /^(edit|path|tree|matrix|node|insert)\./.test(item.commandId) && item.commandId !== ID.FORMAT_TIKZ || embeddedViewCommands.has(item.commandId);
    commands.set(item.commandId, {
      id: item.commandId, label: `${menu}: ${item.label.replace(/\.\.\.$|…$/u, "")}`,
      defaults: item.accelerator ? [item.accelerator] : [], embedded
    });
  }
}
for (const section of APP_MENU_DEFINITION) collect(section.items, section.label);
const contextCommands: readonly [AppMenuCommandId, string, readonly string[]][] = [
  [ID.SELECT_ALL, "Edit: Select All", ["CmdOrCtrl+A"]], [ID.EDIT_EQUATION, "Node: Edit Equation", []],
  [ID.ADD_LABEL, "Node: Add Label", []], [ID.ADD_PIN, "Node: Add Pin", []],
  [ID.PATH_SIMPLIFY, "Path: Simplify Path", []],
  [ID.TREE_ADD_CHILD, "Tree: Add Child", []], [ID.TREE_ADD_SIBLING_BEFORE, "Tree: Add Sibling Before", []],
  [ID.TREE_ADD_SIBLING_AFTER, "Tree: Add Sibling After", []],
  [ID.MATRIX_ADD_ROW_END, "Matrix: Add Row", []], [ID.MATRIX_ADD_COLUMN_END, "Matrix: Add Column", []],
  [ID.MATRIX_INSERT_ROW_ABOVE, "Matrix: Insert Row Above", []], [ID.MATRIX_INSERT_ROW_BELOW, "Matrix: Insert Row Below", []],
  [ID.MATRIX_INSERT_COLUMN_LEFT, "Matrix: Insert Column Left", []], [ID.MATRIX_INSERT_COLUMN_RIGHT, "Matrix: Insert Column Right", []],
  [ID.MATRIX_REMOVE_ROW, "Matrix: Remove Row", []], [ID.MATRIX_REMOVE_COLUMN, "Matrix: Remove Column", []],
  [ID.MATRIX_TRANSPOSE, "Matrix: Transpose", []],
  [ID.NODE_POSITION_RELATIVE_TO, "Node: Position Relative To", []], [ID.NODE_CONVERT_TO_ABSOLUTE, "Node: Convert to Absolute Position", []],
  [ID.TOGGLE_GEOMETRY_CONSTRAINT, "Tool: Constrain Geometry", []],
  [ID.TOOL_SELECT, "Tool: Select", ["V"]], [ID.TOOL_LASSO, "Tool: Lasso", []], [ID.TOOL_ERASER, "Tool: Eraser", []],
  [ID.TOOL_MAGNIFY, "Tool: Magnify", ["M"]], [ID.TOOL_BUCKET, "Tool: Bucket", []],
  [ID.INSERT_ARC, "Insert: Arc", []], [ID.INSERT_POINT, "Insert: Point", []], [ID.INSERT_IMAGE, "Insert: Image", []]
];
for (const [id, label, defaults] of contextCommands) commands.set(id, { id, label, defaults: [...defaults], embedded: id !== ID.TOOL_MAGNIFY });
commands.set(ID.CLEAR_RECENT_FILES, { id: ID.CLEAR_RECENT_FILES, label: "File: Clear Recent Files", defaults: [], embedded: false });
for (const [id, shortcuts] of [[ID.FIT_TO_CONTENT, ["CmdOrCtrl+0"]],
  [ID.OPEN_DOCUMENT, ["CmdOrCtrl+O"]], [ID.ZOOM_IN, ["CmdOrCtrl+=", "CmdOrCtrl+Shift+="]], [ID.DELETE, ["Delete", "Backspace"]],
  [ID.TOGGLE_SNAPPING, ["Shift+%"]]] as const) {
  const command = commands.get(id);
  if (command) command.defaults = [...shortcuts];
}

export const SHORTCUT_COMMANDS: readonly ShortcutCommand[] = [...commands.values()];
const overrideSchema = z.record(z.string(), z.array(z.string().min(1)));
export function parseShortcutOverrides(value: unknown): ShortcutOverrides {
  const parsed = overrideSchema.safeParse(value);
  if (!parsed.success) return {};
  return Object.fromEntries(Object.entries(parsed.data).filter(([id, shortcuts]) =>
    commands.has(id as AppMenuCommandId) && shortcuts.every(shortcut => shortcutParts(shortcut) !== null)));
}
export function shortcutsFor(id: AppMenuCommandId, overrides: ShortcutOverrides): readonly string[] {
  return overrides[id] ?? commands.get(id)?.defaults ?? [];
}
function shortcutParts(shortcut: string): { key: string; modifiers: Set<string> } | null {
  const parts = shortcut.split("+");
  const key = parts.pop()?.toLowerCase();
  if (!key || parts.some(part => !["CmdOrCtrl", "Ctrl", "Meta", "Alt", "Shift"].includes(part))) return null;
  return { key, modifiers: new Set(parts) };
}
export function matchesShortcut(shortcut: string, event: ShortcutEvent): boolean {
  const parsed = shortcutParts(shortcut);
  if (!parsed) return false;
  const { key, modifiers } = parsed;
  return key === (event.key === " " ? "space" : event.key === "+" ? "=" : event.key.toLowerCase()) &&
    (modifiers.has("CmdOrCtrl") ? (event.ctrlKey || event.metaKey) && !(event.ctrlKey && event.metaKey)
      : event.ctrlKey === modifiers.has("Ctrl") && event.metaKey === modifiers.has("Meta")) &&
    event.altKey === modifiers.has("Alt") && event.shiftKey === modifiers.has("Shift");
}
export function matchesCommand(id: AppMenuCommandId, event: ShortcutEvent, overrides: ShortcutOverrides): boolean {
  return shortcutsFor(id, overrides).some(shortcut => matchesShortcut(shortcut, event));
}
export function recordShortcut(event: ShortcutEvent): string | null {
  if (["Control", "Meta", "Alt", "Shift", "Dead", "Unidentified"].includes(event.key)) return null;
  if (event.key === "Escape") return null;
  const modifiers = [event.ctrlKey && event.metaKey ? "Ctrl+Meta" : event.ctrlKey || event.metaKey ? "CmdOrCtrl" : "",
    event.altKey ? "Alt" : "", event.shiftKey ? "Shift" : ""].filter(Boolean);
  const key = event.key === " " ? "Space" : event.key === "+" ? "=" : event.key.length === 1 ? event.key.toUpperCase() : event.key;
  return [...modifiers, key].join("+");
}
export function shortcutLabel(shortcut: string): string {
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform);
  return shortcut.replace("CmdOrCtrl", mac ? "Cmd" : "Ctrl");
}
function shortcutEvents(shortcut: string): ShortcutEvent[] {
  const parts = shortcutParts(shortcut);
  if (!parts) return [];
  const controlKeys = parts.modifiers.has("CmdOrCtrl")
    ? [{ ctrlKey: true, metaKey: false }, { ctrlKey: false, metaKey: true }]
    : [{ ctrlKey: parts.modifiers.has("Ctrl"), metaKey: parts.modifiers.has("Meta") }];
  return controlKeys.map(keys => ({ key: parts.key, ...keys,
    altKey: parts.modifiers.has("Alt"), shiftKey: parts.modifiers.has("Shift") }));
}
export function sameShortcut(first: string, second: string): boolean {
  return shortcutEvents(first).some(event => matchesShortcut(second, event));
}
export function shortcutConflict(id: AppMenuCommandId, shortcut: string, overrides: ShortcutOverrides, embedded: boolean): ShortcutCommand | undefined {
  return SHORTCUT_COMMANDS.find(command => command.id !== id && isShortcutCommandInScope(command, embedded) &&
    shortcutsFor(command.id, overrides).some(binding => sameShortcut(binding, shortcut)));
}
function withShortcuts(overrides: ShortcutOverrides, id: AppMenuCommandId, shortcuts: readonly string[]): ShortcutOverrides {
  const defaults = commands.get(id)?.defaults ?? [];
  const next = { ...overrides };
  if (shortcuts.length === defaults.length && shortcuts.every((shortcut, index) => sameShortcut(shortcut, defaults[index]))) delete next[id];
  else next[id] = [...shortcuts];
  return next;
}
export function assignShortcuts(id: AppMenuCommandId, shortcuts: readonly string[] | undefined, overrides: ShortcutOverrides, embedded: boolean): ShortcutOverrides {
  const assigned = shortcuts ?? commands.get(id)?.defaults ?? [];
  let next = overrides;
  for (const shortcut of assigned) {
    const other = shortcutConflict(id, shortcut, next, embedded);
    if (other) next = withShortcuts(next, other.id, shortcutsFor(other.id, next).filter(binding => !sameShortcut(binding, shortcut)));
  }
  return withShortcuts(next, id, assigned);
}
export function menuShortcutLabel(id: AppMenuCommandId, overrides: ShortcutOverrides): string {
  const [shortcut] = shortcutsFor(id, overrides);
  return shortcut ? shortcutLabel(shortcut) : "";
}
