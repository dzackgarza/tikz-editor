import { KeyboardShortcutsSettings } from "./KeyboardShortcutsSettings";
import { useState } from "react";
import { useSettingsStore } from "../settings/useSettingsStore";
import { DEFAULT_SETTINGS, activePalette, type ColorScheme, type GridSize, type ToolbarDock } from "../settings/types";
import { Modal } from "./Modal";
import { ColorPicker, cssColorForToken } from "./ColorPicker";
import css from "./SettingsModal.module.css";

type CategoryId = "appearance" | "canvas" | "colors" | "keybindings";

const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: "appearance", label: "Appearance" },
  { id: "canvas", label: "Canvas" },
  { id: "colors", label: "Colors" },
  { id: "keybindings", label: "Keyboard shortcuts" }
];

let rememberedCategory: CategoryId = "appearance";

function Reset({ label, changed, onReset }: { label: string; changed: boolean; onReset: () => void }) {
  return changed
    ? <button type="button" className={css.resetButton} aria-label={`Reset ${label}`} title={`Reset ${label}`} onClick={onReset}>Reset</button>
    : null;
}

const systemScheme = (): Exclude<ColorScheme, "system"> =>
  window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";

type SettingsModalProps = {
  onClose: () => void;
};

export function SettingsModal({ onClose }: SettingsModalProps) {
  const [activeCategory, setActiveCategory] = useState<CategoryId>(rememberedCategory);
  const [selectedPaletteIndex, setSelectedPaletteIndex] = useState<number | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const selectCategory = (id: CategoryId) => {
    rememberedCategory = id;
    setActiveCategory(id);
  };
  const settings = useSettingsStore((s) => s.settings);
  const updateGeneralSettings = useSettingsStore((s) => s.updateGeneralSettings);
  const updateEditorSettings = useSettingsStore((s) => s.updateEditorSettings);
  const updateCanvasSettings = useSettingsStore((s) => s.updateCanvasSettings);
  const setActivePalette = useSettingsStore((s) => s.setActivePalette);
  const createColorCollection = useSettingsStore((s) => s.createColorCollection);
  const renameColorCollection = useSettingsStore((s) => s.renameColorCollection);
  const selectColorCollection = useSettingsStore((s) => s.selectColorCollection);
  const deleteColorCollection = useSettingsStore((s) => s.deleteColorCollection);
  const palette = activePalette(settings.colorPicker);
  const activeCollection = settings.colorPicker.collections.find((entry) => entry.id === settings.colorPicker.activeCollectionId)!;
  const updateToolbarSettings = useSettingsStore((s) => s.updateToolbarSettings);
  const defaultPalette = activePalette(DEFAULT_SETTINGS.colorPicker);
  const canvasReset = <Key extends keyof typeof settings.canvas>(key: Key, label: string) =>
    <Reset label={label} changed={settings.canvas[key] !== DEFAULT_SETTINGS.canvas[key]}
      onReset={() => { updateCanvasSettings({ [key]: DEFAULT_SETTINGS.canvas[key] }); }} />;
  const colorScheme = settings.general.colorScheme;

  const updatePaletteColor = (index: number, color: string) => {
    setActivePalette(palette.map((entry, entryIndex) => entryIndex === index ? color : entry));
  };

  return (
    <Modal
      onClose={onClose}
      size="lg"
      labelledBy="settings-title"
      dataTestId="settings-modal"
      className={css.dialog}
    >
      <Modal.Header
        title="Settings"
        titleId="settings-title"
        showCloseButton
        onClose={onClose}
        closeAriaLabel="Close settings"
      />

      <Modal.Body padding="none" scroll={false}>
        <div className={css.bodyLayout}>
          <nav className={css.sidebar}>
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={[css.navItem, activeCategory === cat.id ? css.navItemActive : ""].filter(Boolean).join(" ")}
                onClick={() => { selectCategory(cat.id); }}
                data-testid={`settings-category-${cat.id}`}
              >
                {cat.label}
              </button>
            ))}
          </nav>

          <div className={css.content}>
            {activeCategory === "appearance" && <div className={css.panel}>
              <div className={css.panelTitle}>Appearance</div>
              <div className={css.settingsGroup}>
                <div className={css.settingRow}>
                  <label className={css.settingLabel} htmlFor="setting-match-system">Match System Appearance</label>
                  <input id="setting-match-system" className={css.checkbox} type="checkbox" checked={colorScheme === "system"}
                    onChange={(event) => { updateGeneralSettings({ colorScheme: event.currentTarget.checked ? "system" : systemScheme() }); }} />
                </div>
                <div className={css.settingRow} role="radiogroup" aria-label="Appearance">
                  {(["light", "dark"] as const).map((scheme) => <label key={scheme} className={css.settingLabel}>
                    <input type="radio" name="setting-appearance" value={scheme} disabled={colorScheme === "system"}
                      checked={(colorScheme === "system" ? systemScheme() : colorScheme) === scheme}
                      onChange={() => { updateGeneralSettings({ colorScheme: scheme }); }} />
                    {scheme === "light" ? "Light" : "Dark"}
                  </label>)}
                </div>
              </div>
              <div className={css.resetRow}>
                <Reset label="Appearance" changed={colorScheme !== DEFAULT_SETTINGS.general.colorScheme}
                  onReset={() => { updateGeneralSettings({ colorScheme: DEFAULT_SETTINGS.general.colorScheme }); }} />
              </div>
            </div>}
            {activeCategory === "keybindings" && <KeyboardShortcutsSettings />}
            {activeCategory === "colors" && <div className={css.panel}>
              <div className={css.panelTitle}>Color Settings</div>
              <div className={css.settingsGroup}>
                <div className={css.settingRow}>
                  <label className={css.settingLabel} htmlFor="color-collection">Collection</label>
                  <select id="color-collection" className={css.select} value={activeCollection.id}
                    onChange={(event) => { setConfirmingDelete(false); setSelectedPaletteIndex(null); selectColorCollection(event.currentTarget.value); }}>
                    {settings.colorPicker.collections.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                  </select>
                </div>
                <div className={css.settingRow}>
                  <label className={css.settingLabel} htmlFor="color-collection-name">Collection name</label>
                  <input id="color-collection-name" value={activeCollection.name} onChange={(event) => renameColorCollection(activeCollection.id, event.currentTarget.value)} />
                </div>
                <div className={css.settingRow}>
                  <button type="button" onClick={() => { setConfirmingDelete(false); setSelectedPaletteIndex(null); createColorCollection(); }}>New collection</button>
                  {confirmingDelete
                    ? <><button type="button" onClick={() => { setConfirmingDelete(false); setSelectedPaletteIndex(null); deleteColorCollection(activeCollection.id); }}>Delete {activeCollection.name}</button>
                      <button type="button" onClick={() => setConfirmingDelete(false)}>Keep collection</button></>
                    : <button type="button" disabled={settings.colorPicker.collections.length === 1} onClick={() => setConfirmingDelete(true)}>Delete collection</button>}
                </div>
              </div>
              <div className={css.settingsGroup}>
                {palette.map((color, index) => <div className={css.settingRow} key={index}>
                  <label className={css.settingLabel} htmlFor={`palette-${index}`}>Color {index + 1}</label>
                  <button type="button" id={`palette-${index}`} className={css.palettePreview} aria-label={`Choose saved color ${index + 1}`}
                    style={{ background: cssColorForToken(color) ?? "transparent" }} onClick={() => setSelectedPaletteIndex(index)} />
                  <button type="button" onClick={() => { setSelectedPaletteIndex(null); setActivePalette(palette.filter((_, colorIndex) => colorIndex !== index)); }}>Remove</button>
                </div>)}
              </div>
              {selectedPaletteIndex !== null && <ColorPicker
                ariaLabel={`Palette color ${selectedPaletteIndex + 1}`} value={palette[selectedPaletteIndex]}
                syntaxValue={palette[selectedPaletteIndex]} allowNone={false}
                onChange={(color) => updatePaletteColor(selectedPaletteIndex, color)} />}
              <button type="button" onClick={() => setActivePalette([...palette, "black"])}>Add color</button>
              <div className={css.resetRow}>
                <Reset label="Colors" changed={palette.length !== defaultPalette.length || palette.some((color, index) => color !== defaultPalette[index])}
                  onReset={() => { setSelectedPaletteIndex(null); setActivePalette(defaultPalette); }} />
              </div>
            </div>}
            {activeCategory === "canvas" && (
              <div className={css.panel}>
                <div className={css.panelTitle}>Canvas</div>
                <div className={css.settingsGroup}>
                  <div className={css.settingRow}>
                    <label className={css.settingLabel} htmlFor="setting-grid-size">
                      Grid Size
                    </label>
                    <select
                      id="setting-grid-size"
                      className={css.select}
                      value={settings.canvas.gridSize}
                      onChange={(e) => { updateCanvasSettings({ gridSize: e.target.value as GridSize }); }}
                    >
                      <option value="fine">Fine</option>
                      <option value="standard">Standard</option>
                      <option value="coarse">Coarse</option>
                    </select>
                    {canvasReset("gridSize", "Grid Size")}
                  </div>

                  <div className={css.settingRow}>
                    <label className={css.settingLabel} htmlFor="setting-grid-opacity">
                      Grid Opacity
                      <span className={css.settingValue}>{settings.canvas.gridOpacity}%</span>
                    </label>
                    <input id="setting-grid-opacity" className={css.range} type="range" aria-label="Grid Opacity"
                      aria-valuetext={`${settings.canvas.gridOpacity}%`}
                      min={0} max={100} step={1} value={settings.canvas.gridOpacity}
                      onChange={(event) => { updateCanvasSettings({ gridOpacity: Number(event.currentTarget.value) }); }} />
                    {canvasReset("gridOpacity", "Grid Opacity")}
                  </div>

                  <div className={css.settingRow}>
                    <label className={css.settingLabel} htmlFor="setting-handle-size">
                      Edit Handle Size
                    </label>
                    <select
                      id="setting-handle-size"
                      className={css.select}
                      value={settings.canvas.handleSizePx}
                      onChange={(e) => { updateCanvasSettings({ handleSizePx: Number(e.target.value) }); }}
                    >
                      <option value={7}>Small</option>
                      <option value={9}>Medium</option>
                      <option value={11}>Large</option>
                    </select>
                    {canvasReset("handleSizePx", "Edit Handle Size")}
                  </div>

                  <div className={css.settingRow}>
                    <label className={css.settingLabel} htmlFor="setting-point-hold">
                      Hold to move a point
                      <span className={css.settingValue}>{settings.canvas.pointMoveHoldMs} ms</span>
                    </label>
                    <input id="setting-point-hold" className={css.range} type="range" aria-label="Hold to move a point"
                      aria-valuetext={`${settings.canvas.pointMoveHoldMs} ms`}
                      min={200} max={1000} step={50} value={settings.canvas.pointMoveHoldMs}
                      onChange={(event) => { updateCanvasSettings({ pointMoveHoldMs: Number(event.currentTarget.value) }); }} />
                    {canvasReset("pointMoveHoldMs", "Hold to move a point")}
                  </div>

                  <div className={css.settingRow}>
                    <label className={css.settingLabel} htmlFor="setting-auto-smooth">
                      Smooth surviving points
                    </label>
                    <input id="setting-auto-smooth" type="checkbox" checked={settings.canvas.freehandAutoSmoothNodes}
                      onChange={(event) => { updateCanvasSettings({ freehandAutoSmoothNodes: event.currentTarget.checked }); }} />
                    {canvasReset("freehandAutoSmoothNodes", "Smooth surviving points")}
                  </div>

                  <div className={css.settingRow}>
                    <label className={css.settingLabel} htmlFor="setting-zoom-speed">
                      Zoom Speed
                    </label>
                    <input
                      id="setting-zoom-speed"
                      className={css.range}
                      type="range"
                      min={0.0015}
                      max={0.009}
                      step={0.0005}
                      list="zoom-speed-ticks"
                      value={settings.canvas.zoomSpeed}
                      onChange={(e) => { updateCanvasSettings({ zoomSpeed: Number(e.target.value) }); }}
                    />
                    <datalist id="zoom-speed-ticks">
                      <option value={0.0045} />
                    </datalist>
                    {canvasReset("zoomSpeed", "Zoom Speed")}
                  </div>
                </div>

                <div className={css.settingsGroup}>
                  <div className={css.settingRow}>
                    <label className={css.settingLabel} htmlFor="setting-toolbar-position">
                      Toolbar Position
                    </label>
                    <select id="setting-toolbar-position" className={css.select} value={settings.toolbar.dock}
                      onChange={(event) => { updateToolbarSettings({ dock: event.target.value as ToolbarDock }); }}>
                      <option value="left">Left</option><option value="right">Right</option><option value="top">Top</option>
                      <option value="bottom">Bottom</option><option value="floating">Floating</option>
                    </select>
                    <Reset label="Toolbar Position" changed={settings.toolbar.dock !== DEFAULT_SETTINGS.toolbar.dock}
                      onReset={() => { updateToolbarSettings({ dock: DEFAULT_SETTINGS.toolbar.dock }); }} />
                  </div>

                  <div className={css.settingRow}>
                    <label className={css.settingLabel} htmlFor="setting-indent-size">
                      Generated Source Indent
                    </label>
                    <select id="setting-indent-size" className={css.select} value={settings.editor.indentSize}
                      onChange={(event) => { updateEditorSettings({ indentSize: Number(event.target.value) as 2 | 4 }); }}>
                      <option value={2}>2 spaces</option>
                      <option value={4}>4 spaces</option>
                    </select>
                    <Reset label="Generated Source Indent" changed={settings.editor.indentSize !== DEFAULT_SETTINGS.editor.indentSize}
                      onReset={() => { updateEditorSettings({ indentSize: DEFAULT_SETTINGS.editor.indentSize }); }} />
                  </div>
                </div>

              </div>
            )}
          </div>
        </div>
      </Modal.Body>
    </Modal>
  );
}
