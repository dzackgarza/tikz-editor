import { describe, expect, it } from "vitest";
import { placeFreehandPopup } from "../../packages/app/src/ui/canvas-panel/freehand-popup-place.js";

const area = { left: 166, top: 60, right: 822, bottom: 990 };
const size = { width: 268, height: 362 };

describe("placeFreehandPopup", () => {
  it("takes the next corner when the first one only touches the stroke", () => {
    const beside = { left: 434, top: 738, right: 543, bottom: 764 };
    expect(placeFreehandPopup({ area, stroke: beside, size })).toEqual({ left: 554, top: 628, maxHeight: 930 });
  });

  it("goes to the top when the stroke reaches both lower corners", () => {
    const across = { left: 300, top: 738, right: 700, bottom: 764 };
    expect(placeFreehandPopup({ area, stroke: across, size })).toEqual({ left: 554, top: 60, maxHeight: 930 });
  });

  it("accepts a corner without a gap when no corner has one", () => {
    const low = { left: 170, top: 425, right: 818, bottom: 990 };
    expect(placeFreehandPopup({ area, stroke: low, size })).toEqual({ left: 554, top: 60, maxHeight: 930 });
  });
});
