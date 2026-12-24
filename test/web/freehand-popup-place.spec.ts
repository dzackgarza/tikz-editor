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

  it("is lower than its content where only a band above the stroke is free", () => {
    const short = { left: 166, top: 205, right: 798, bottom: 569 };
    const middle = { left: 433, top: 451, right: 543, bottom: 478 };
    expect(placeFreehandPopup({ area: short, stroke: middle, size })).toEqual({ left: 166, top: 205, maxHeight: 238 });
  });

  it("takes the band below a stroke in the upper part", () => {
    const short = { left: 166, top: 205, right: 798, bottom: 569 };
    const middle = { left: 433, top: 280, right: 543, bottom: 306 };
    expect(placeFreehandPopup({ area: short, stroke: middle, size })).toEqual({ left: 166, top: 314, maxHeight: 255 });
  });

  it("keeps the first corner when no band can show the refinement's controls", () => {
    const low = { left: 166, top: 205, right: 798, bottom: 500 };
    const middle = { left: 433, top: 340, right: 543, bottom: 366 };
    expect(placeFreehandPopup({ area: low, stroke: middle, size })).toEqual({ left: 166, top: 205, maxHeight: 295 });
  });
});
