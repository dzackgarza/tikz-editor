import {
  RiAddLine,
  RiArrowDownLine,
  RiArrowDownSLine,
  RiArrowRightSLine,
  RiBringForward,
  RiEyeLine,
  RiLockLine,
  RiLockUnlockLine,
  RiEyeOffLine,
  RiSendBackward,
  RiSettings3Line
} from "@remixicon/react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent
} from "react";
import { getSharedEditAnalysisView } from "../../edit-analysis-manager";
import { ownMarkedStatementIds } from "../../store/element-locks";
import { useEditorStore } from "../../store/store";
import { SidePanel } from "../SidePanel";
import {
  actionAvailability,
  reorderSelection
} from "../editor-commands";
import { RenderedTooltip } from "../RenderedTooltip";
import { buildObjectsPanelModel, type ObjectsPanelNode } from "./model";
import css from "./ObjectsPanel.module.css";

type DropPlacement = "before" | "after";

type DropTarget = {
  id: string;
  placement: DropPlacement;
};

type FlatRow = {
  node: ObjectsPanelNode;
  depth: number;
};

type ObjectsAction = {
  id: "sendToBack" | "sendBackward" | "bringForward" | "bringToFront";
  label: string;
  enabled: boolean;
  reason?: string | null;
  icon: () => ReactElement;
  run: () => void;
};

export function ObjectsPanel() {
  const activeDocumentId = useEditorStore((s) => s.activeDocumentId);
  const activeFigureId = useEditorStore((s) => s.activeFigureId);
  const activeHandleId = useEditorStore((s) => s.activeHandleId);
  const sourceRevision = useEditorStore((s) => s.sourceRevision);
  const source = useEditorStore((s) => s.source);
  const snapshot = useEditorStore((s) => s.snapshot);
  const document = useEditorStore((state) => state.documents[state.activeDocumentId]);
  const lockedIds = useEditorStore((state) => state.lockedElementIds);
  const selectedIds = useEditorStore((s) => s.selectedElementIds);
  const dispatch = useEditorStore((s) => s.dispatch);

  const analysisView = useMemo(
    () => getSharedEditAnalysisView({
      documentId: activeDocumentId,
      sourceRevision,
      source,
      activeFigureId,
      snapshot
    }),
    [activeDocumentId, activeFigureId, snapshot, source, sourceRevision]
  );
  const model = useMemo(
    () => buildObjectsPanelModel({ analysisView, scene: snapshot.scene, selectedIds }),
    [analysisView, selectedIds, snapshot.scene]
  );

  const hiddenIds = useEditorStore((state) => state.hiddenElementIds);
  const ownLockedIds = useMemo(() => ownMarkedStatementIds(document, document.lockedStatements), [document]);
  const ownHiddenIds = useMemo(() => ownMarkedStatementIds(document, document.hiddenStatements), [document]);

  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [draggedIds, setDraggedIds] = useState<string[]>([]);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(null);
  const [layersOnly, setLayersOnly] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuNodeId, setMenuNodeId] = useState<string | null>(null);
  const [menuSelectionIds, setMenuSelectionIds] = useState<string[]>([]);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const pendingSelectionRef = useRef<{ ids: string[]; at: number } | null>(null);
  const pointerTypeRef = useRef<string>("mouse");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const settingsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!settingsOpen) {
      return;
    }
    const closeOutside = (event: PointerEvent) => {
      if (!settingsRef.current?.contains(event.target as Node)) {
        setSettingsOpen(false);
      }
    };
    window.addEventListener("pointerdown", closeOutside, true);
    return () => window.removeEventListener("pointerdown", closeOutside, true);
  }, [settingsOpen]);

  useEffect(() => {
    if (!menuNodeId) {
      return;
    }
    const closeOutside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuNodeId(null);
      }
    };
    const closeKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuNodeId(null);
    };
    window.addEventListener("pointerdown", closeOutside, true);
    window.addEventListener("keydown", closeKey);
    return () => {
      window.removeEventListener("pointerdown", closeOutside, true);
      window.removeEventListener("keydown", closeKey);
    };
  }, [menuNodeId]);

  useEffect(() => {
    if (editingId) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editingId]);

  useEffect(() => {
    if (selectedIds.size === 1) {
      setSelectionAnchorId([...selectedIds][0] ?? null);
    }
  }, [selectedIds]);

  const treeRows = useMemo(() => flattenNodes(model.nodes, collapsedIds), [collapsedIds, model.nodes]);
  const rows = useMemo(
    () => layersOnly ? treeRows.filter(({ node }) => node.isLayer) : treeRows,
    [layersOnly, treeRows]
  );
  const visibleIds = useMemo(() => rows.map(({ node }) => node.id), [rows]);
  const siblingOrder = useMemo(() => buildSiblingOrder(model.byId), [model.byId]);
  const commandContext = useMemo<Parameters<typeof actionAvailability>[0]>(
    () => ({
      source,
      activeFigureId,
      parseOptions: {
        activeFigureId,
        analysisView
      },
      figureCount: snapshot.figures.length,
      snapshotSource: snapshot.source,
      scene: snapshot.scene,
      editHandles: snapshot.editHandles,
      selectedElementIds: selectedIds,
      activeHandleId,
      dispatch
    }),
    [
      activeFigureId,
      analysisView,
      activeHandleId,
      dispatch,
      selectedIds,
      snapshot.editHandles,
      snapshot.figures.length,
      snapshot.scene,
      snapshot.source,
      source
    ]
  );
  const availability = useMemo(() => actionAvailability(commandContext), [commandContext]);
  const reorderActions = useMemo<readonly ObjectsAction[]>(() => [
    {
      id: "sendBackward",
      label: "Lower one step",
      enabled: availability["reorder-sendBackward"].enabled,
      reason: availability["reorder-sendBackward"].reason,
      icon: () => <RiSendBackward size={15} />,
      run: () => {
        reorderSelection(commandContext, "sendBackward");
      }
    },
    {
      id: "bringForward",
      label: "Raise one step",
      enabled: availability["reorder-bringForward"].enabled,
      reason: availability["reorder-bringForward"].reason,
      icon: () => <RiBringForward size={15} />,
      run: () => {
        reorderSelection(commandContext, "bringForward");
      }
    }
  ], [availability, commandContext]);

  const startRename = (node: ObjectsPanelNode) => {
    if (!node.canRename) {
      return;
    }
    setEditingId(node.id);
    setEditingValue(node.explicitName ?? "");
  };

  const commitRename = () => {
    if (!editingId) {
      return;
    }
    dispatch({
      type: "APPLY_EDIT_ACTION",
      action: {
        kind: "setProperty",
        elementId: model.byId.get(editingId)?.writeTargetId ?? editingId,
        level: "command",
        key: "name",
        value: editingValue.trim()
      }
    });
    setEditingId(null);
  };

  const openMenu = (node: ObjectsPanelNode, actionSelectionIds: readonly string[]) => {
    setMenuSelectionIds([...actionSelectionIds]);
    setMenuNodeId(node.id);
  };

  const toggleVisibility = (node: ObjectsPanelNode) => {
    dispatch({ type: "SET_STATEMENT_MARK", mark: "hidden", id: node.id, on: !hiddenIds.has(node.id) });
  };

  const applyAction = (action: Extract<Parameters<typeof dispatch>[0], { type: "APPLY_EDIT_ACTION" }>["action"]) => {
    dispatch({ type: "APPLY_EDIT_ACTION", action });
  };

  const createLayer = () => {
    const names = new Set(model.nodes.filter((node) => node.isLayer).map((node) => node.title));
    let number = names.size + 1;
    while (names.has(`Layer ${number}`)) number += 1;
    applyAction({ kind: "addLayer", name: `Layer ${number}` });
  };

  const handleDrop = (targetNode: ObjectsPanelNode, placement: DropPlacement) => {
    const movePlan = resolveMovePlan(siblingOrder, draggedIds, targetNode, placement);
    if (!movePlan) {
      return;
    }
    const mergeKey = `objects-reorder:${draggedIds.join(",")}:${Date.now().toString(36)}`;
    let currentIds = draggedIds;
    for (let step = 0; step < movePlan.steps; step += 1) {
      dispatch({
        type: "APPLY_EDIT_ACTION",
        historyMergeKey: mergeKey,
        action: {
          kind: "reorderElements",
          elementIds: currentIds,
          direction: movePlan.direction
        }
      });
      currentIds = [...useEditorStore.getState().selectedElementIds];
    }
  };

  const header = (
    <div className={css.toolbar} role="toolbar" aria-label="Layers header">
      <button type="button" className={css.iconButton} aria-label="New layer" onClick={createLayer}>
        <RiAddLine size={18} />
      </button>
      <div className={css.settingsWrap} ref={settingsRef}>
        <button
          type="button"
          className={css.iconButton}
          aria-label="Layers settings"
          aria-expanded={settingsOpen}
          onClick={() => setSettingsOpen((open) => !open)}
        >
          <RiSettings3Line size={18} />
        </button>
        {settingsOpen ? (
          <div className={css.settingsPopover} role="dialog" aria-label="Layers settings">
            <label className={css.settingsOption}>
              <input
                type="checkbox"
                checked={layersOnly}
                onChange={(event) => setLayersOnly(event.target.checked)}
              />
              Only show layers
            </label>
          </div>
        ) : null}
      </div>
      <div className={css.multiArrangeGroup} role="group" aria-label="Reorder selection actions">
        {reorderActions.map((action) => renderActionButton(action))}
      </div>
    </div>
  );

  if (rows.length === 0) {
    return (
      <SidePanel className={css.panel} data-testid="objects-panel">
        <SidePanel.Content className={css.content}>
          {header}
          <div className={css.empty}>No scene objects in the current figure.</div>
        </SidePanel.Content>
      </SidePanel>
    );
  }

  return (
    <SidePanel className={css.panel} data-testid="objects-panel">
      <SidePanel.Content className={css.content}>
        {header}
        <div className={css.tree}>
          {rows.map(({ node, depth }) => {
            const isEditing = editingId === node.id;
            const rowClasses = [
              css.row,
              node.selected ? css.rowSelected : "",
              dropTarget?.id === node.id && dropTarget.placement === "before" ? css.dropBefore : "",
              dropTarget?.id === node.id && dropTarget.placement === "after" ? css.dropAfter : ""
            ].filter(Boolean).join(" ");
            return (
              <div
                key={node.id}
                className={rowClasses}
                role={node.isLayer ? "group" : undefined}
                aria-label={node.isLayer ? `${node.title} layer` : undefined}
                data-objects-row={node.isLayer ? "layer" : "object"}
                data-layer-name={node.isLayer ? node.title : undefined}
                draggable={node.canDragReorder}
                onPointerDown={(event) => {
                  pointerTypeRef.current = event.pointerType;
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  pendingSelectionRef.current = null;
                  openMenu(node, [...selectedIds]);
                }}
                onClick={(event) => {
                  if (event.shiftKey) {
                    const anchorId = resolveRangeAnchor(selectionAnchorId, visibleIds, selectedIds);
                    if (anchorId) {
                      dispatch({
                        type: "SELECT_RANGE",
                        ids: resolveSelectionRange(visibleIds, anchorId, node.id)
                      });
                      return;
                    }
                  }
                  const pointerType = pointerTypeRef.current;
                  if (pointerType !== "mouse" && node.selected) {
                    const pending = pendingSelectionRef.current;
                    const actionSelectionIds =
                      pending && Date.now() - pending.at < 2_000 ? pending.ids : [...selectedIds];
                    pendingSelectionRef.current = null;
                    openMenu(node, actionSelectionIds);
                    return;
                  }
                  pendingSelectionRef.current =
                    pointerType !== "mouse" && !node.selected
                      ? { ids: [...selectedIds], at: Date.now() }
                      : null;
                  dispatch({
                    type: "SELECT",
                    id: node.id,
                    additive: event.metaKey || event.ctrlKey
                  });
                  setSelectionAnchorId(node.id);
                }}
                onDragStart={(event) => {
                  const nextDraggedIds = resolveDraggedIds(node, selectedIds, siblingOrder);
                  if (nextDraggedIds.length === 0) {
                    event.preventDefault();
                    return;
                  }
                  if (!hasSameSelection(nextDraggedIds, selectedIds)) {
                    dispatch({ type: "SELECT_RANGE", ids: nextDraggedIds });
                  }
                  setSelectionAnchorId(nextDraggedIds[0] ?? node.id);
                  setDraggedIds(nextDraggedIds);
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", nextDraggedIds.join(","));
                }}
                onDragEnd={() => {
                  setDraggedIds([]);
                  setDropTarget(null);
                }}
                onDragOver={(event) => {
                  if (!canDropOnNode(siblingOrder, draggedIds, node)) {
                    setDropTarget(null);
                    return;
                  }
                  event.preventDefault();
                  setDropTarget({ id: node.id, placement: resolvePlacement(event) });
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const placement = resolvePlacement(event);
                  handleDrop(node, placement === "before" ? "after" : "before");
                  setDraggedIds([]);
                  setDropTarget(null);
                }}
              >
                {node.childCount > 0 && !layersOnly ? <div className={css.treeCell}>
                  <RenderedTooltip content={collapsedIds.has(node.id) ? `Expand ${node.title}` : `Collapse ${node.title}`}>
                    <button
                      type="button"
                      className={css.iconButton}
                      onClick={(event) => {
                        event.stopPropagation();
                        setCollapsedIds((current) => {
                          const next = new Set(current);
                          if (next.has(node.id)) {
                            next.delete(node.id);
                          } else {
                            next.add(node.id);
                          }
                          return next;
                        });
                      }}
                      aria-label={collapsedIds.has(node.id) ? `Expand ${node.title}` : `Collapse ${node.title}`}
                    >
                      {collapsedIds.has(node.id) ? <RiArrowRightSLine size={16} /> : <RiArrowDownSLine size={16} />}
                    </button>
                  </RenderedTooltip>
                </div> : <div className={css.treeCell} aria-hidden="true" />}
                <div className={css.rowMain} style={{ paddingLeft: depth * 12 }}>
                  {isEditing ? (
                    <input
                      ref={inputRef}
                      aria-label={node.isLayer ? "Layer name" : "Name"}
                      className={css.titleInput}
                      value={editingValue}
                      onChange={(event) => { setEditingValue(event.target.value); }}
                      onBlur={commitRename}
                      onClick={(event) => { event.stopPropagation(); }}
                      onKeyDown={(event: ReactKeyboardEvent<HTMLInputElement>) => {
                        if (event.key === "Enter") {
                          commitRename();
                        } else if (event.key === "Escape") {
                          setEditingId(null);
                        }
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className={[css.title, css.titleButton].join(" ")}
                      aria-label={node.isLayer ? `${node.title} layer` : node.title}
                      onDoubleClick={(event: ReactMouseEvent<HTMLButtonElement>) => {
                        event.stopPropagation();
                        if (pointerTypeRef.current !== "mouse") return;
                        startRename(node);
                      }}
                    >
                      <span className={css.titleText}>{node.title}</span>
                      {node.title === node.label ? null : <span className={css.labelMeta}>{node.label}</span>}
                    </button>
                  )}
                </div>
                <div className={css.trailingActions}>
                <RenderedTooltip content={hiddenIds.has(node.id) && !ownHiddenIds.has(node.id) ? "Show the parent layer to show this object" : hiddenIds.has(node.id) ? `Show ${node.title}` : `Hide ${node.title}`}>
                  <button
                    type="button"
                    className={[css.iconButton, css.rowAffordance].join(" ")}
                    data-row-affordance="visibility"
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      toggleVisibility(node);
                    }}
                    disabled={lockedIds.has(node.id) || (hiddenIds.has(node.id) && !ownHiddenIds.has(node.id))}
                    aria-pressed={hiddenIds.has(node.id)}
                    aria-label={`${hiddenIds.has(node.id) && !ownHiddenIds.has(node.id) ? "Hidden by parent layer:" : hiddenIds.has(node.id) ? "Show" : "Hide"} ${node.title}`}
                  >
                    {hiddenIds.has(node.id) ? <RiEyeOffLine size={16} /> : <RiEyeLine size={16} />}
                  </button>
                </RenderedTooltip>
                <RenderedTooltip content={lockedIds.has(node.id) && !ownLockedIds.has(node.id) ? "Unlock the parent layer to edit this object" : lockedIds.has(node.id) ? `Unlock ${node.title}` : `Lock ${node.title}`}>
                  <button type="button" className={[css.iconButton, css.rowAffordance].join(" ")} data-row-affordance="lock" aria-label={`${lockedIds.has(node.id) && !ownLockedIds.has(node.id) ? "Locked by parent layer:" : lockedIds.has(node.id) ? "Unlock" : "Lock"} ${node.title}`}
                    title={lockedIds.has(node.id) && !ownLockedIds.has(node.id) ? "Unlock the parent layer to edit this object" : undefined}
                    disabled={lockedIds.has(node.id) && !ownLockedIds.has(node.id)}
                    aria-pressed={lockedIds.has(node.id)} onClick={(event) => { event.stopPropagation();
                      dispatch({ type: "SET_STATEMENT_MARK", mark: "locked", id: node.id, on: !lockedIds.has(node.id) });
                    }}>{lockedIds.has(node.id) ? <RiLockLine size={18} /> : <RiLockUnlockLine size={18} />}</button>
                </RenderedTooltip>
                </div>
              </div>
            );
          })}
        </div>
        {menuNodeId ? (() => {
          const node = model.byId.get(menuNodeId);
          if (!node) return null;
          const isLocked = lockedIds.has(node.id);
          const isOwnLock = ownLockedIds.has(node.id);
          const lockDisabled = isLocked && !isOwnLock;
          const menuItem = (label: string, onClick: () => void, disabled = false) => (
            <button type="button" role="menuitem" className={css.menuItem} disabled={disabled} onClick={(e) => { e.stopPropagation(); onClick(); setMenuNodeId(null); }}>{label}</button>
          );
          return (
            <div ref={menuRef} className={css.rowMenu} role="menu" aria-label={`Actions for ${node.title}`}>
              {menuItem("Rename", () => startRename(node), !node.canRename || isLocked)}
              {menuItem(isLocked ? "Unlock" : "Lock", () => dispatch({ type: "SET_STATEMENT_MARK", mark: "locked", id: node.id, on: !isLocked }), lockDisabled)}
              {menuItem("Raise", () => applyAction({ kind: "reorderElements", elementIds: [node.id], direction: "bringForward" }), node.index === (siblingOrder.get(node.parentKey)?.length ?? 1) - 1)}
              {menuItem("Lower", () => applyAction({ kind: "reorderElements", elementIds: [node.id], direction: "sendBackward" }), node.index === 0)}
              {menuItem("Move selection here", () => applyAction({ kind: "moveIntoScope", elementIds: [...menuSelectionIds], scopeId: node.id }), !node.isLayer || menuSelectionIds.length === 0 || isLocked)}
              {menuItem("Delete", () => applyAction({ kind: "deleteElements", elementIds: [node.id] }), !node.isLayer || isLocked)}
            </div>
          );
        })() : null}
      </SidePanel.Content>
    </SidePanel>
  );
}

function renderActionButton(action: ObjectsAction) {
  const title = action.enabled || !action.reason ? action.label : `${action.label}\n${action.reason}`;
  const Icon = action.icon;
  return (
    <RenderedTooltip key={action.id} content={title}>
      <button
        type="button"
        className={css.multiArrangeIconButton}
        aria-label={action.label}
        disabled={!action.enabled}
        onClick={() => {
          action.run();
        }}
      >
        <Icon />
      </button>
    </RenderedTooltip>
  );
}

function flattenNodes(
  nodes: readonly ObjectsPanelNode[],
  collapsedIds: ReadonlySet<string>,
  depth = 0
): FlatRow[] {
  const rows: FlatRow[] = [];
  for (const node of [...nodes].reverse()) {
    rows.push({ node, depth });
    if (!collapsedIds.has(node.id)) {
      rows.push(...flattenNodes(node.children, collapsedIds, depth + 1));
    }
  }
  return rows;
}

function resolvePlacement(event: ReactDragEvent<HTMLDivElement>): DropPlacement {
  const rect = event.currentTarget.getBoundingClientRect();
  return event.clientY < rect.top + rect.height / 2 ? "before" : "after";
}

function buildSiblingOrder(byId: ReadonlyMap<string, ObjectsPanelNode>): Map<string, ObjectsPanelNode[]> {
  const groups = new Map<string, ObjectsPanelNode[]>();
  for (const node of byId.values()) {
    const siblings = groups.get(node.parentKey);
    if (siblings) {
      siblings.push(node);
    } else {
      groups.set(node.parentKey, [node]);
    }
  }
  for (const siblings of groups.values()) {
    siblings.sort((left, right) => left.index - right.index);
  }
  return groups;
}

function resolveRangeAnchor(
  selectionAnchorId: string | null,
  visibleIds: readonly string[],
  selectedIds: ReadonlySet<string>
): string | null {
  if (selectionAnchorId && visibleIds.includes(selectionAnchorId)) {
    return selectionAnchorId;
  }
  for (const id of visibleIds) {
    if (selectedIds.has(id)) {
      return id;
    }
  }
  return null;
}

function resolveSelectionRange(visibleIds: readonly string[], anchorId: string, targetId: string): string[] {
  const anchorIndex = visibleIds.indexOf(anchorId);
  const targetIndex = visibleIds.indexOf(targetId);
  if (anchorIndex < 0 || targetIndex < 0) {
    return [targetId];
  }
  const start = Math.min(anchorIndex, targetIndex);
  const end = Math.max(anchorIndex, targetIndex);
  return visibleIds.slice(start, end + 1);
}

function resolveDraggedIds(
  node: ObjectsPanelNode,
  selectedIds: ReadonlySet<string>,
  siblingOrder: ReadonlyMap<string, readonly ObjectsPanelNode[]>
): string[] {
  if (!node.canDragReorder) {
    return [];
  }
  if (!selectedIds.has(node.id)) {
    return [node.id];
  }
  const siblings = siblingOrder.get(node.parentKey) ?? [];
  const selectedSiblingIds = siblings
    .filter((sibling) => selectedIds.has(sibling.id) && sibling.canDragReorder)
    .map((sibling) => sibling.id);
  if (selectedSiblingIds.length <= 1) {
    return [node.id];
  }
  if (!isContiguousSelection(siblings, new Set(selectedSiblingIds))) {
    return [node.id];
  }
  return selectedSiblingIds;
}

function hasSameSelection(ids: readonly string[], selectedIds: ReadonlySet<string>): boolean {
  if (ids.length !== selectedIds.size) {
    return false;
  }
  return ids.every((id) => selectedIds.has(id));
}

function canDropOnNode(
  siblingOrder: ReadonlyMap<string, readonly ObjectsPanelNode[]>,
  draggedIds: readonly string[],
  targetNode: ObjectsPanelNode
): boolean {
  if (draggedIds.length === 0 || draggedIds.includes(targetNode.id)) {
    return false;
  }
  const siblings = siblingOrder.get(targetNode.parentKey) ?? [];
  if (siblings.length === 0) {
    return false;
  }
  const draggedSet = new Set(draggedIds);
  if (!draggedIds.every((id) => siblings.some((node) => node.id === id))) {
    return false;
  }
  return isContiguousSelection(siblings, draggedSet);
}

function isContiguousSelection(
  siblings: readonly ObjectsPanelNode[],
  selectedIds: ReadonlySet<string>
): boolean {
  const selectedIndexes = siblings
    .map((sibling, index) => (selectedIds.has(sibling.id) ? index : -1))
    .filter((index) => index >= 0);
  if (selectedIndexes.length === 0) {
    return false;
  }
  const first = selectedIndexes[0] ?? 0;
  const last = selectedIndexes[selectedIndexes.length - 1] ?? first;
  return last - first + 1 === selectedIndexes.length;
}

function resolveMovePlan(
  siblingOrder: ReadonlyMap<string, readonly ObjectsPanelNode[]>,
  draggedIds: readonly string[],
  targetNode: ObjectsPanelNode,
  placement: DropPlacement
): { direction: "bringForward" | "sendBackward"; steps: number } | null {
  if (!canDropOnNode(siblingOrder, draggedIds, targetNode)) {
    return null;
  }
  const siblings = siblingOrder.get(targetNode.parentKey) ?? [];
  const draggedSet = new Set(draggedIds);
  const draggedBlock = siblings.filter((node) => draggedSet.has(node.id));
  const remaining = siblings.filter((node) => !draggedSet.has(node.id));
  const currentStart = siblings.findIndex((node) => node.id === draggedIds[0]);
  const targetIndex = remaining.findIndex((node) => node.id === targetNode.id);
  if (draggedBlock.length === 0 || currentStart < 0 || targetIndex < 0) {
    return null;
  }
  const insertionIndex = placement === "before" ? targetIndex : targetIndex + 1;
  const reordered = [
    ...remaining.slice(0, insertionIndex),
    ...draggedBlock,
    ...remaining.slice(insertionIndex)
  ];
  const nextStart = reordered.findIndex((node) => node.id === draggedBlock[0]?.id);
  const delta = nextStart - currentStart;
  if (delta === 0) {
    return null;
  }
  return {
    direction: delta > 0 ? "sendBackward" : "bringForward",
    steps: Math.abs(delta)
  };
}
