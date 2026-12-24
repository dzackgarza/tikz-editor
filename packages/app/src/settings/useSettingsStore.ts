import type { ShortcutOverrides } from "./keybindings";
import { create } from "zustand";
import type { AppSettings } from "./types";
import { activePalette } from "./types";
import { loadSettings, saveSettings } from "./storage";

type SettingsStore = {
  settings: AppSettings;
  setKeybindings: (keybindings: ShortcutOverrides) => void;
  resetKeybindings: () => void;
  updateGeneralSettings: (patch: Partial<AppSettings["general"]>) => void;
  updateEditorSettings: (patch: Partial<AppSettings["editor"]>) => void;
  updateCanvasSettings: (patch: Partial<AppSettings["canvas"]>) => void;
  setActivePalette: (colors: string[]) => void;
  createColorCollection: () => void;
  renameColorCollection: (id: string, name: string) => void;
  selectColorCollection: (id: string) => void;
  deleteColorCollection: (id: string) => void;
  updateToolbarSettings: (patch: Partial<AppSettings["toolbar"]>) => void;
};

type SetSettings = (update: (state: SettingsStore) => Partial<SettingsStore>) => void;

function updateColorPicker(set: SetSettings, change: (colorPicker: AppSettings["colorPicker"]) => AppSettings["colorPicker"]): void {
  set((state) => {
    const next: AppSettings = { ...state.settings, colorPicker: change(state.settings.colorPicker) };
    saveSettings(next);
    return { settings: next };
  });
}

export const useSettingsStore = create<SettingsStore>((set) => ({
  settings: loadSettings(),
  setKeybindings: (keybindings) => {
    set((state) => {
      const next = { ...state.settings, keybindings };
      saveSettings(next);
      return { settings: next };
    });
  },
  resetKeybindings: () => {
    set((state) => {
      const next = { ...state.settings, keybindings: {} };
      saveSettings(next);
      return { settings: next };
    });
  },
  updateGeneralSettings: (patch) => {
    set((state) => {
      const next: AppSettings = {
        ...state.settings,
        general: { ...state.settings.general, ...patch }
      };
      saveSettings(next);
      return { settings: next };
    });
  },
  updateEditorSettings: (patch) => {
    set((state) => {
      const next: AppSettings = {
        ...state.settings,
        editor: { ...state.settings.editor, ...patch }
      };
      saveSettings(next);
      return { settings: next };
    });
  },
  updateCanvasSettings: (patch) => {
    set((state) => {
      const next: AppSettings = {
        ...state.settings,
        canvas: { ...state.settings.canvas, ...patch }
      };
      saveSettings(next);
      return { settings: next };
    });
  },
  setActivePalette: (colors) => {
    updateColorPicker(set, (colorPicker) => ({
      ...colorPicker,
      collections: colorPicker.collections.map((entry) => entry.id === colorPicker.activeCollectionId ? { ...entry, colors } : entry)
    }));
  },
  createColorCollection: () => {
    updateColorPicker(set, (colorPicker) => {
      const id = `collection-${Date.now()}`;
      const collection = { id, name: `Collection ${colorPicker.collections.length + 1}`, colors: [...activePalette(colorPicker)] };
      return { ...colorPicker, collections: [...colorPicker.collections, collection], activeCollectionId: id };
    });
  },
  renameColorCollection: (id, name) => {
    updateColorPicker(set, (colorPicker) => ({
      ...colorPicker,
      collections: colorPicker.collections.map((entry) => entry.id === id ? { ...entry, name } : entry)
    }));
  },
  selectColorCollection: (id) => {
    updateColorPicker(set, (colorPicker) => {
      if (!colorPicker.collections.some((entry) => entry.id === id)) throw new Error(`No colour collection ${id}.`);
      return { ...colorPicker, activeCollectionId: id };
    });
  },
  deleteColorCollection: (id) => {
    updateColorPicker(set, (colorPicker) => {
      if (colorPicker.collections.length === 1) throw new Error("The last colour collection cannot be deleted.");
      const collections = colorPicker.collections.filter((entry) => entry.id !== id);
      return { ...colorPicker, collections, activeCollectionId: colorPicker.activeCollectionId === id ? collections[0].id : colorPicker.activeCollectionId };
    });
  },
  updateToolbarSettings: (patch) => {
    set((state) => {
      const next: AppSettings = {
        ...state.settings,
        toolbar: { ...state.settings.toolbar, ...patch }
      };
      saveSettings(next);
      return { settings: next };
    });
  }
}));

export function reloadEditorSettings(): void {
  useSettingsStore.setState({ settings: loadSettings() });
}

export function getEditorSettings(): AppSettings {
  return useSettingsStore.getState().settings;
}
