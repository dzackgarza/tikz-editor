import type { CanvasCommandHandle, CanvasCommandId, CommandOrigin } from "./editor-command-runtime";
import { Suspense, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Layout, Model, Actions, DockLocation, type IJsonModel, type TabNode } from "flexlayout-react";
import { useEditorStore } from "../store/store";
import type { EditorAction } from "../store/types";
import { getActiveEditorPlatform } from "../platform/current";
import { loadDockLayout, saveDockLayout } from "../store/workspace-storage";
import { SourcePanel } from "./source-panel/SourcePanel";
import { CanvasPanel } from "./canvas-panel/CanvasPanel";
import { FigureNavigator } from "./FigureNavigator";
import { InspectorPanel } from "./inspector-panel/InspectorPanel";
import { ObjectsPanel } from "./objects-panel/ObjectsPanel";
import { StylesPanel } from "./StylesPanel";
import { AssistantPanel } from "./AssistantPanel";
import type { AssistantComposerImageAttachment } from "./assistant-image-attachments";
import type { SvgRenderModel } from "tikz-editor/svg";
import "flexlayout-react/style/gray.css";
import "./DockLayout.css";
import { OCCUPIED_INSETS_EVENT, publishOccupiedInsets } from "./canvas-panel/occupied-insets";


export const PANEL_IDS = {
  source: "source",
  canvas: "canvas",
  figureNavigator: "figure-navigator",
  inspector: "inspector",
  objects: "objects",
  styles: "styles",
  assistant: "assistant",
} as const;

const HOME_TABSET_IDS = ["source-tabset", "canvas-tabset", "right-tabset"] as const;

type PanelHome = {
  tabsetId: string;
  dockLocation: DockLocation;
  edgeLocation: DockLocation;
};

const PANEL_HOMES: Record<string, PanelHome> = {
  [PANEL_IDS.source]: {
    tabsetId: "source-tabset",
    dockLocation: DockLocation.CENTER,
    edgeLocation: DockLocation.LEFT,
  },
  [PANEL_IDS.figureNavigator]: {
    tabsetId: "canvas-tabset",
    dockLocation: DockLocation.BOTTOM,
    edgeLocation: DockLocation.BOTTOM,
  },
  [PANEL_IDS.inspector]: {
    tabsetId: "right-tabset",
    dockLocation: DockLocation.CENTER,
    edgeLocation: DockLocation.RIGHT,
  },
  [PANEL_IDS.objects]: {
    tabsetId: "right-tabset",
    dockLocation: DockLocation.CENTER,
    edgeLocation: DockLocation.RIGHT,
  },
  [PANEL_IDS.styles]: {
    tabsetId: "right-tabset",
    dockLocation: DockLocation.CENTER,
    edgeLocation: DockLocation.RIGHT,
  },
  [PANEL_IDS.assistant]: {
    tabsetId: "right-tabset",
    dockLocation: DockLocation.CENTER,
    edgeLocation: DockLocation.RIGHT,
  },
};


function isAssistantAvailable(): boolean {
  return typeof getActiveEditorPlatform().assistant?.startTurn === "function";
}

type LayoutJsonNode = {
  type: string;
  component?: string;
  children?: LayoutJsonNode[];
  [key: string]: unknown;
};

type FlexLayoutSelectionParent = {
  getSelectedNode(): { getId(): string } | null;
};

function isLayoutSelectionParent(value: unknown): value is FlexLayoutSelectionParent {
  return typeof value === "object" && value != null && "getSelectedNode" in value;
}

function buildDefaultLayout(): IJsonModel {
  const embedded = getActiveEditorPlatform().id === "zettlr-embed";
  const rightTabs: Array<{ type: "tab"; id: string; name: string; component: string; enableClose?: boolean }> = [
    { type: "tab", id: PANEL_IDS.inspector, name: "Properties", component: "inspector" },
    { type: "tab", id: PANEL_IDS.objects, name: "Layers", component: "objects" },
    { type: "tab", id: PANEL_IDS.styles, name: "Styles", component: "styles" },
  ];
  if (isAssistantAvailable()) {
    rightTabs.push({ type: "tab", id: PANEL_IDS.assistant, name: "Assistant", component: "assistant" });
  }

  const layout: IJsonModel = {
    global: {
      tabEnableClose: true,
      tabEnableRename: false,
      tabEnablePopout: false,
      splitterSize: 4,
      splitterExtra: 4,
      tabSetEnableMaximize: false,
      tabSetEnableSingleTabStretch: true,
      tabSetMinWidth: 150,
      tabSetMinHeight: 100,
    },
    layout: {
      type: "row",
      children: [
        {
          type: "tabset",
          weight: 30,
          id: "source-tabset",
          enableDeleteWhenEmpty: false,
          children: [
            { type: "tab", id: PANEL_IDS.source, name: "Source", component: "source" },
          ],
        },
        {
          type: "tabset",
          weight: 50,
          id: "canvas-tabset",
          enableDeleteWhenEmpty: false,
          children: [
            { type: "tab", id: PANEL_IDS.canvas, name: "Canvas", component: "canvas", enableClose: false },
          ],
        },
        {
          type: "tabset",
          weight: embedded ? 30 : 20,
          id: "right-tabset",
          enableDeleteWhenEmpty: false,
          children: rightTabs,
        },
      ],
    },
  };
  if (embedded) {
    layout.layout.children.shift();
  }
  return layout;
}

function sanitizeLayout(json: IJsonModel): IJsonModel {
  const normalizedGlobal = {
    ...json.global,
    tabSetEnableMaximize: false
  };
  const jsonWithNormalizedGlobal: IJsonModel = {
    ...json,
    global: normalizedGlobal
  };

  function transform(node: LayoutJsonNode | null): LayoutJsonNode | null {
    if (!node) return null;
    if (!isAssistantAvailable() && node.type === "tab" && node.component === "assistant") {
      return null;
    }
    let next = node;
    if (node.type === "tabset" && typeof node.id === "string" && (HOME_TABSET_IDS as readonly string[]).includes(node.id)) {
      next = { ...next, enableDeleteWhenEmpty: false };
    }
    if (next.children) {
      next = {
        ...next,
        children: next.children
          .map(transform)
          .filter((child): child is LayoutJsonNode => child != null)
      };
    }
    return next;
  }

  return {
    ...jsonWithNormalizedGlobal,
    layout: transform(jsonWithNormalizedGlobal.layout as LayoutJsonNode) as IJsonModel["layout"]
  };
}


function buildSourceOnTopLayout(): IJsonModel {
  const rightTabs: Array<{ type: "tab"; id: string; name: string; component: string; enableClose?: boolean }> = [
    { type: "tab", id: PANEL_IDS.inspector, name: "Properties", component: "inspector" },
    { type: "tab", id: PANEL_IDS.objects, name: "Layers", component: "objects" },
    { type: "tab", id: PANEL_IDS.styles, name: "Styles", component: "styles" },
  ];
  if (isAssistantAvailable()) {
    rightTabs.push({ type: "tab", id: PANEL_IDS.assistant, name: "Assistant", component: "assistant" });
  }

  return {
    global: buildDefaultLayout().global,
    layout: {
      type: "row",
      children: [
        {
          type: "row",
          weight: 75,
          children: [
            {
              type: "tabset",
              weight: 40,
              id: "source-tabset",
              enableDeleteWhenEmpty: false,
              children: [
                { type: "tab", id: PANEL_IDS.source, name: "Source", component: "source" },
              ],
            },
            {
              type: "tabset",
              weight: 60,
              id: "canvas-tabset",
              enableDeleteWhenEmpty: false,
              children: [
                { type: "tab", id: PANEL_IDS.canvas, name: "Canvas", component: "canvas", enableClose: false },
                { type: "tab", id: PANEL_IDS.figureNavigator, name: "Figures", component: "figure-navigator" },
              ],
            },
          ],
        },
        {
          type: "tabset",
          weight: 25,
          id: "right-tabset",
          enableDeleteWhenEmpty: false,
          children: rightTabs,
        },
      ],
    },
  };
}

function buildCanvasOnlyLayout(): IJsonModel {
  return {
    global: buildDefaultLayout().global,
    layout: {
      type: "row",
      children: [
        {
          type: "tabset",
          weight: 100,
          id: "canvas-tabset",
          enableDeleteWhenEmpty: false,
          children: [
            { type: "tab", id: PANEL_IDS.canvas, name: "Canvas", component: "canvas", enableClose: false },
          ],
        },
      ],
    },
  };
}

function buildWideInspectorLayout(): IJsonModel {
  const rightTabs: Array<{ type: "tab"; id: string; name: string; component: string; enableClose?: boolean }> = [
    { type: "tab", id: PANEL_IDS.inspector, name: "Properties", component: "inspector" },
    { type: "tab", id: PANEL_IDS.objects, name: "Layers", component: "objects" },
    { type: "tab", id: PANEL_IDS.styles, name: "Styles", component: "styles" },
  ];
  if (isAssistantAvailable()) {
    rightTabs.push({ type: "tab", id: PANEL_IDS.assistant, name: "Assistant", component: "assistant" });
  }

  return {
    global: buildDefaultLayout().global,
    layout: {
      type: "row",
      children: [
        {
          type: "tabset",
          weight: 50,
          id: "canvas-tabset",
          enableDeleteWhenEmpty: false,
          children: [
            { type: "tab", id: PANEL_IDS.canvas, name: "Canvas", component: "canvas", enableClose: false },
            { type: "tab", id: PANEL_IDS.source, name: "Source", component: "source" },
            { type: "tab", id: PANEL_IDS.figureNavigator, name: "Figures", component: "figure-navigator" },
          ],
        },
        {
          type: "tabset",
          weight: 50,
          id: "right-tabset",
          enableDeleteWhenEmpty: false,
          children: rightTabs,
        },
      ],
    },
  };
}

export const LAYOUT_PRESETS = {
  default: buildDefaultLayout,
  sourceOnTop: buildSourceOnTopLayout,
  canvasOnly: buildCanvasOnlyLayout,
  wideInspector: buildWideInspectorLayout,
} as const;

export type BuiltInWorkspaceId = keyof typeof LAYOUT_PRESETS;

export type BuiltInWorkspace = {
  id: BuiltInWorkspaceId;
  name: string;
  build: () => IJsonModel;
};

export const BUILT_IN_WORKSPACES: readonly BuiltInWorkspace[] = [
  { id: "default",        name: "Default",         build: buildDefaultLayout },
  { id: "sourceOnTop",    name: "Source on Top",   build: buildSourceOnTopLayout },
  { id: "canvasOnly",     name: "Canvas Only",     build: buildCanvasOnlyLayout },
  { id: "wideInspector",  name: "Wide Properties", build: buildWideInspectorLayout },
];


function syncLayoutStateToStore(model: Model, dispatch: (action: EditorAction) => void) {
  const sourceVisible = model.getNodeById(PANEL_IDS.source) != null;
  const inspectorVisible = model.getNodeById(PANEL_IDS.inspector) != null;
  const objectsVisible = model.getNodeById(PANEL_IDS.objects) != null;
  const stylesVisible = model.getNodeById(PANEL_IDS.styles) != null;
  const figuresVisible = model.getNodeById(PANEL_IDS.figureNavigator) != null;
  const assistantVisible = model.getNodeById(PANEL_IDS.assistant) != null;

  let activeRightTab: "inspector" | "objects" | "styles" | "assistant" = "inspector";
  const rightPanelIds = ["inspector", "objects", "styles", "assistant"] as const;
  for (const id of rightPanelIds) {
    const node = model.getNodeById(id);
    if (node?.getParent()) {
      const parent = node.getParent()!;
      if (isLayoutSelectionParent(parent)) {
        const selected = parent.getSelectedNode();
        if (selected?.getId() === id) {
          activeRightTab = id;
          break;
        }
      }
    }
  }

  dispatch({
    type: "SYNC_LAYOUT_STATE",
    sourceVisible,
    inspectorVisible,
    objectsVisible,
    stylesVisible,
    figuresVisible,
    assistantVisible,
    activeRightTab,
  });
}


export type DockLayoutProps = {
  repeatPreviewModel: SvgRenderModel | null;
  onOpenRepeat: () => void;
  onSubmitPrompt: (
    prompt: string,
    model: string | null,
    attachments: AssistantComposerImageAttachment[]
  ) => Promise<void>;
  onInterruptTurn: () => Promise<void>;
  onNewChat: () => void;
};

export type DockLayoutHandle = {
  getModel(): Model;
  getCurrentJson(): IJsonModel;
  runCanvasCommand(id: CanvasCommandId, origin: CommandOrigin): boolean;
  togglePanel(panelId: string): void;
  showPanel(panelId: string): void;
  applyPreset(preset: keyof typeof LAYOUT_PRESETS): void;
  applyLayoutJson(json: IJsonModel): void;
  resetLayout(): void;
};

let activeDockHandle: DockLayoutHandle | null = null;

const MemoSourcePanel = memo(SourcePanel);
const MemoCanvasPanel = memo(CanvasPanel);
const MemoFigureNavigator = memo(FigureNavigator);
const MemoInspectorPanel = memo(InspectorPanel);
const MemoObjectsPanel = memo(ObjectsPanel);
const MemoStylesPanel = memo(StylesPanel);
const MemoAssistantPanel = memo(AssistantPanel);

export function getDockLayoutHandle(): DockLayoutHandle | null {
  return activeDockHandle;
}

function createInitialModel(): Model {
  if (getActiveEditorPlatform().id === "zettlr-embed") {
    return Model.fromJson(buildCanvasOnlyLayout());
  }
  const persisted = loadDockLayout();
  const json = persisted
    ? sanitizeLayout(persisted)
    : buildDefaultLayout();
  try {
    return Model.fromJson(json);
  } catch {
    return Model.fromJson(buildDefaultLayout());
  }
}

const PORTRAIT_QUERY = "(orientation: portrait)";

function subscribePortrait(onChange: () => void): () => void {
  const query = window.matchMedia(PORTRAIT_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function isPortrait(): boolean {
  return window.matchMedia(PORTRAIT_QUERY).matches;
}

const EMBED_PANELS = { [PANEL_IDS.inspector]: "properties", [PANEL_IDS.objects]: "layers" } as const;
type EmbedPanel = (typeof EMBED_PANELS)[keyof typeof EMBED_PANELS];
const EMBED_PANEL_TITLES: Record<EmbedPanel, string> = { properties: "Properties", layers: "Layers" };

function readEmbedPanel(): EmbedPanel | null {
  const panel = document.documentElement.dataset.embedPanel;
  return panel === "properties" || panel === "layers" ? panel : null;
}

export function DockLayout({ repeatPreviewModel, onOpenRepeat, onSubmitPrompt, onInterruptTurn, onNewChat }: DockLayoutProps) {
  const embedded = getActiveEditorPlatform().id === "zettlr-embed";
  const dispatch = useEditorStore((s) => s.dispatch);
  const [model, setModel] = useState(createInitialModel);
  const [embedPanel, setEmbedPanelState] = useState(readEmbedPanel);
  const canvasCommandHandle = useRef<CanvasCommandHandle | null>(null);
  const inspectorOpen = embedPanel !== null;
  const portrait = useSyncExternalStore(subscribePortrait, isPortrait);
  const [sheetDetent, setSheetDetent] = useState<"medium" | "large">("medium");
  const inspectorRef = useRef<HTMLElement | null>(null);
  const sheetDragRef = useRef<{ pointerId: number; startY: number; startHeight: number; height: number; moved: boolean } | null>(null);

  useLayoutEffect(() => {
    const panel = inspectorRef.current;
    if (!panel) {
      publishOccupiedInsets({ "--panel-inset-right": 0, "--panel-inset-bottom": 0 });
      return;
    }
    const publish = () => {
      const bounds = panel.getBoundingClientRect();
      publishOccupiedInsets({
        "--panel-inset-right": portrait ? 0 : window.innerWidth - bounds.left,
        "--panel-inset-bottom": portrait ? window.innerHeight - bounds.top : 0
      });
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(panel);
    window.addEventListener(OCCUPIED_INSETS_EVENT, publish);
    return () => {
      observer.disconnect();
      window.removeEventListener(OCCUPIED_INSETS_EVENT, publish);
    };
  }, [inspectorOpen, portrait, sheetDetent]);

  useEffect(() => {
    if (!embedded) return;
    const update = () => setEmbedPanelState(readEmbedPanel());
    window.addEventListener("tikz-embed-panel", update);
    return () => window.removeEventListener("tikz-embed-panel", update);
  }, [embedded]);

  const setEmbedPanel = useCallback((panel: EmbedPanel | null) => {
    document.documentElement.dataset.embedPanel = panel ?? "";
    setEmbedPanelState(panel);
    window.dispatchEvent(new Event("tikz-embed-panel-changed"));
  }, []);
  const closeInspector = useCallback(() => setEmbedPanel(null), [setEmbedPanel]);

  const setSheetHeight = useCallback((height: number | null) => {
    const panel = inspectorRef.current;
    if (!panel) return;
    panel.style.height = height === null ? "" : `${Math.max(120, height)}px`;
    const bounds = panel.getBoundingClientRect();
    publishOccupiedInsets({
      "--panel-inset-right": 0,
      "--panel-inset-bottom": window.innerHeight - bounds.top
    });
  }, []);
  const onSheetGrabberPointerDown = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    const panel = inspectorRef.current;
    if (!panel) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    sheetDragRef.current = { pointerId: event.pointerId, startY: event.clientY, startHeight: panel.getBoundingClientRect().height, height: panel.getBoundingClientRect().height, moved: false };
  }, []);
  const onSheetGrabberPointerMove = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = sheetDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = drag.startY - event.clientY;
    if (Math.abs(delta) > 6) drag.moved = true;
    if (!drag.moved) return;
    drag.height = drag.startHeight + delta;
    setSheetHeight(drag.height);
  }, [setSheetHeight]);
  const finishSheetDrag = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = sheetDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    sheetDragRef.current = null;
    const delta = event.clientY - drag.startY;
    if (!drag.moved) {
      setSheetHeight(null);
      setSheetDetent((current) => (current === "medium" ? "large" : "medium"));
      return;
    }
    const viewportHeight = window.innerHeight;
    const largeHeight = viewportHeight * 0.72;
    const mediumHeight = viewportHeight * 0.42;
    if (delta > 80 && drag.height < mediumHeight * 0.85) {
      setSheetHeight(null);
      closeInspector();
      return;
    }
    const next = drag.height > (mediumHeight + largeHeight) / 2 ? "large" : "medium";
    setSheetHeight(null);
    setSheetDetent(next);
  }, [closeInspector, setSheetHeight]);
  const onSheetGrabberClick = useCallback(() => {
    if (sheetDragRef.current?.moved) return;
    setSheetHeight(null);
    setSheetDetent((current) => (current === "medium" ? "large" : "medium"));
  }, [setSheetHeight]);

  const factory = useCallback(
    (node: TabNode) => {
      const component = node.getComponent();
      switch (component) {
        case "source":
          return (
            <Suspense fallback={<div style={{ display: "grid", placeItems: "center", height: "100%" }}>Loading source editor…</div>}>
              <MemoSourcePanel />
            </Suspense>
          );
        case "canvas":
          return (
            <Suspense fallback={<div style={{ display: "grid", placeItems: "center", height: "100%" }}>Loading canvas…</div>}>
              <MemoCanvasPanel repeatPreviewModel={repeatPreviewModel} onOpenRepeat={onOpenRepeat} commandHandle={canvasCommandHandle} />
            </Suspense>
          );
        case "figure-navigator":
          return (
            <Suspense fallback={null}>
              <MemoFigureNavigator />
            </Suspense>
          );
        case "inspector":
          return <MemoInspectorPanel />;
        case "objects":
          return <MemoObjectsPanel />;
        case "styles":
          return <MemoStylesPanel />;
        case "assistant":
          return <MemoAssistantPanel onSubmitPrompt={onSubmitPrompt} onInterruptTurn={onInterruptTurn} onNewChat={onNewChat} />;
        case undefined:
          return <div>Unknown panel</div>;
        default:
          return <div>Unknown panel: {component}</div>;
      }
    },
    [repeatPreviewModel, onOpenRepeat, onSubmitPrompt, onInterruptTurn, onNewChat]
  );

  const onModelChange = useCallback(
    (_model: Model) => {
      saveDockLayout(_model.toJson());
      syncLayoutStateToStore(_model, dispatch);
    },
    [dispatch]
  );

  const modelRef = useRef(model);
  modelRef.current = model;

  const setModelRef = useRef(setModel);
  setModelRef.current = setModel;

  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;

  const handle = useMemo<DockLayoutHandle>(() => ({
    getModel: () => modelRef.current,
    getCurrentJson: () => modelRef.current.toJson(),
    runCanvasCommand: (id, origin) => canvasCommandHandle.current?.runCommand(id, origin) ?? false,
    togglePanel(panelId: string) {
      if (embedded) {
        if (panelId !== PANEL_IDS.inspector && panelId !== PANEL_IDS.objects) return;
        const panel = EMBED_PANELS[panelId];
        setEmbedPanel(readEmbedPanel() === panel ? null : panel);
        return;
      }
      const m = modelRef.current;
      const existing = m.getNodeById(panelId);
      if (existing) {
        m.doAction(Actions.deleteTab(panelId));
      } else {
        const home = PANEL_HOMES[panelId];
        const nameMap: Record<string, string> = {
          source: "Source",
          canvas: "Canvas",
          "figure-navigator": "Figures",
          inspector: "Properties",
          objects: "Layers",
          styles: "Styles",
          assistant: "Assistant",
        };
        const tabJson = { type: "tab", id: panelId, name: nameMap[panelId] ?? panelId, component: panelId };

        const homeTabset = home ? m.getNodeById(home.tabsetId) : null;
        if (home && homeTabset) {
          m.doAction(Actions.addNode(tabJson, home.tabsetId, home.dockLocation, -1));
        } else if (home) {
          const rootId = m.getRoot().getId();
          m.doAction(Actions.addNode(tabJson, rootId, home.edgeLocation, -1));
          const newTabset = m.getNodeById(panelId)?.getParent();
          if (newTabset && newTabset.getId() !== home.tabsetId) {
            m.doAction(Actions.updateNodeAttributes(newTabset.getId(), {
              id: home.tabsetId,
              enableDeleteWhenEmpty: false,
            }));
          }
        } else {
          m.doAction(Actions.addNode(tabJson, m.getFirstTabSet().getId(), DockLocation.CENTER, -1));
        }

        if (panelId === PANEL_IDS.figureNavigator) {
          const figTabset = m.getNodeById(PANEL_IDS.figureNavigator)?.getParent();
          if (figTabset) {
            m.doAction(Actions.updateNodeAttributes(figTabset.getId(), { weight: 15 }));
            const canvasTs = m.getNodeById("canvas-tabset");
            if (canvasTs) m.doAction(Actions.updateNodeAttributes("canvas-tabset", { weight: 85 }));
          }
        }
      }
      saveDockLayout(m.toJson());
      syncLayoutStateToStore(m, dispatchRef.current);
    },
    showPanel(panelId: string) {
      const m = modelRef.current;
      if (embedded && (panelId === PANEL_IDS.inspector || panelId === PANEL_IDS.objects) && readEmbedPanel() === EMBED_PANELS[panelId]) return;
      if (!embedded && m.getNodeById(panelId)) {
        m.doAction(Actions.selectTab(panelId));
        return;
      }
      this.togglePanel(panelId);
    },
    applyPreset(preset: keyof typeof LAYOUT_PRESETS) {
      if (embedded) return;
      const builder = LAYOUT_PRESETS[preset];
      this.applyLayoutJson(builder());
    },
    applyLayoutJson(json: IJsonModel) {
      if (embedded) return;
      const sanitized = sanitizeLayout(json);
      const newModel = Model.fromJson(sanitized);
      saveDockLayout(sanitized);
      syncLayoutStateToStore(newModel, dispatchRef.current);
      setModelRef.current(newModel);
    },
    resetLayout() {
      this.applyPreset("default");
    },
  }), [embedded]);

  useEffect(() => {
    activeDockHandle = handle;
    syncLayoutStateToStore(model, dispatch);
    return () => {
      if (activeDockHandle === handle) activeDockHandle = null;
    };
  }, [handle, model, dispatch]);

  const figureCount = useEditorStore((s) => s.snapshot.figures.length);
  const prevFigureCountRef = useRef(figureCount);
  useEffect(() => {
    const prev = prevFigureCountRef.current;
    prevFigureCountRef.current = figureCount;
    const m = modelRef.current;
    const figTabExists = m.getNodeById(PANEL_IDS.figureNavigator) != null;

    if (figureCount > 1 && !figTabExists && prev <= 1) {
      const canvasTabset = m.getNodeById("canvas-tabset");
      const firstTabSetId = m.getFirstTabSet().getId();
      const target = canvasTabset ? "canvas-tabset" : firstTabSetId;
      const added = Boolean(m.doAction(
        Actions.addNode(
          { type: "tab", id: PANEL_IDS.figureNavigator, name: "Figures", component: "figure-navigator" },
          target,
          DockLocation.BOTTOM,
          -1
        )
      ));
      if (added) {
        const figTabset = m.getNodeById(PANEL_IDS.figureNavigator)?.getParent();
        if (figTabset) {
          m.doAction(Actions.updateNodeAttributes(figTabset.getId(), { weight: 15 }));
          if (canvasTabset) {
            m.doAction(Actions.updateNodeAttributes("canvas-tabset", { weight: 85 }));
          }
        }
      }
      saveDockLayout(m.toJson());
      syncLayoutStateToStore(m, dispatchRef.current);
    } else if (figureCount <= 1 && figTabExists) {
      m.doAction(Actions.deleteTab(PANEL_IDS.figureNavigator));
      saveDockLayout(m.toJson());
      syncLayoutStateToStore(m, dispatchRef.current);
    }
  }, [figureCount]);

  return (
    <div className={embedded ? "embed-dock-layout" : "dock-layout"}>
      <Layout
        model={model}
        factory={factory}
        onModelChange={onModelChange}
        realtimeResize
      />
      {embedded && embedPanel !== null && (
        <aside key={embedPanel} ref={inspectorRef} className="embed-inspector" aria-labelledby="embed-panel-title"
          data-placement={portrait ? "sheet" : "side"} data-detent={portrait ? sheetDetent : undefined}>
          {portrait ? <button type="button" className="embed-inspector-grabber" aria-label={`Resize ${embedPanel.toLowerCase()}`} aria-expanded={sheetDetent === "large"}
            onPointerDown={onSheetGrabberPointerDown} onPointerMove={onSheetGrabberPointerMove} onPointerUp={finishSheetDrag} onPointerCancel={finishSheetDrag} onClick={onSheetGrabberClick}><span className="embed-inspector-grabber-pill" /></button> : null}
          <div className="embed-inspector-header">
            <h2 id="embed-panel-title">{EMBED_PANEL_TITLES[embedPanel]}</h2>
            <button type="button" className="embed-inspector-close" aria-label={`Close ${embedPanel}`} onClick={closeInspector}>×</button>
          </div>
          <div className="embed-inspector-content">
            {embedPanel === "properties" ? <MemoInspectorPanel /> : <MemoObjectsPanel />}
          </div>
        </aside>
      )}
    </div>
  );
}
