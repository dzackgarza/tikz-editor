// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EditorAction } from "../../packages/app/src/store/types.js";

const PRINTED_SIZE_SCALE = 96 / 72.27;

const mocks = vi.hoisted(() => ({
  state: {
    canvasTransform: { translateX: 0, translateY: 0, scale: 1 },
    selectedElementIds: new Set<string>(),
    dispatch: vi.fn<(action: EditorAction) => void>()
  }
}));
vi.mock("../../packages/app/src/store/store", () => ({
  useEditorStore: <T,>(selector: (state: typeof mocks.state) => T) => selector(mocks.state)
}));

import { CanvasZoomControls } from "../../packages/app/src/ui/CanvasZoomControls.js";

describe("the canvas zoom controls", () => {
  let container: HTMLDivElement;
  let root: Root;
  const button = (name: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
  const press = (element: HTMLElement) => act(async () => { element.click(); });
  const items = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menu"][aria-label="Zoom"] [role="menuitem"]'));

  beforeEach(async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
    mocks.state.canvasTransform.scale = PRINTED_SIZE_SCALE * 0.5;
    mocks.state.selectedElementIds = new Set();
    mocks.state.dispatch.mockReset();
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  });
  const render = () => act(async () => { root.render(React.createElement(CanvasZoomControls, { buttonClassName: "corner" })); });

  it("steps out and in, on either side of the zoom it reads", async () => {
    await render();
    expect(Array.from(container.querySelectorAll("button"), (each) => each.getAttribute("aria-label"))).toEqual([
      "Zoom out", "Zoom: 50 %", "Zoom in"
    ]);
    await press(button("Zoom out"));
    await press(button("Zoom in"));
    expect(mocks.state.dispatch.mock.calls).toEqual([
      [{ type: "REQUEST_ZOOM", direction: "out" }],
      [{ type: "REQUEST_ZOOM", direction: "in" }]
    ]);
  });

  it("closes its menu at each choice, and offers the selection only when there is one", async () => {
    await render();
    await press(button("Zoom: 50 %"));
    expect(items().filter((item) => item.disabled).map((item) => item.textContent)).toEqual(["Zoom to Selection"]);
    await press(button("Zoom: 50 %"));

    mocks.state.selectedElementIds = new Set(["path:0"]);
    await render();
    const expected: [string, EditorAction][] = [
      ["Zoom to Fit", { type: "REQUEST_FIT_TO_CONTENT" }],
      ["Zoom to Selection", { type: "REQUEST_ZOOM", direction: "selection" }],
      ["Normal Size", { type: "REQUEST_ZOOM_SCALE", scale: PRINTED_SIZE_SCALE }],
      ...[10, 20, 50, 100, 200, 500, 1000].map((percent): [string, EditorAction] =>
        [`${percent} %`, { type: "REQUEST_ZOOM_SCALE", scale: (percent / 100) * PRINTED_SIZE_SCALE }])
    ];
    for (const [index, [label, action]] of expected.entries()) {
      await press(button("Zoom: 50 %"));
      expect(items().map((item) => item.textContent)).toEqual(expected.map(([name]) => name));
      await press(items()[index]);
      expect(items(), `${label} left the menu open`).toEqual([]);
      expect(mocks.state.dispatch).toHaveBeenLastCalledWith(action);
    }
  });

  it("spends Escape on its open menu, and leaves the next Escape to the shortcuts", async () => {
    const shortcut = vi.fn<(event: KeyboardEvent) => void>();
    window.addEventListener("keydown", shortcut);
    const escape = () => act(async () => {
      button("Zoom: 50 %").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    await render();
    await press(button("Zoom: 50 %"));
    expect(items()).not.toEqual([]);
    await escape();
    expect(items()).toEqual([]);
    expect(shortcut).not.toHaveBeenCalled();
    await escape();
    expect(shortcut).toHaveBeenCalledOnce();
    window.removeEventListener("keydown", shortcut);
  });
});
