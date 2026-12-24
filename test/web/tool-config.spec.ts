import { describe, expect, it } from "vitest";
import {
  isToolCreateMode,
  toolModeAutoOpensPopup,
  toolModeHasPopup,
  toolModePopupKind
} from "../../packages/app/src/ui/tool-config.js";

describe("tool-config", () => {
  it("treats drawing tools as tool-create modes", () => {
    expect(isToolCreateMode("addBezier")).toBe(true);
    expect(isToolCreateMode("addPath")).toBe(true);
    expect(isToolCreateMode("addShape")).toBe(true);
    expect(isToolCreateMode("addFreehand")).toBe(true);
    expect(isToolCreateMode("addGrid")).toBe(true);
    expect(isToolCreateMode("select")).toBe(false);
  });

  it("exposes popup metadata for shape/matrix pickers but not freehand or rectangle", () => {
    expect(toolModeHasPopup("addFreehand")).toBe(false);
    expect(toolModePopupKind("addFreehand")).toBeNull();
    expect(toolModeHasPopup("addShape")).toBe(true);
    expect(toolModePopupKind("addShape")).toBe("shape-picker");
    expect(toolModeHasPopup("addMatrix")).toBe(true);
    expect(toolModePopupKind("addMatrix")).toBe("matrix-picker");
    expect(toolModeAutoOpensPopup("addShape")).toBe(false);
    expect(toolModeHasPopup("addRect")).toBe(false);
    expect(toolModePopupKind("addRect")).toBeNull();
  });
});
