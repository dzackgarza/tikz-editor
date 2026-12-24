import { describe, expect, it } from "vitest";
import { PT_PER_CM } from "../../packages/core/src/edit/format.js";
import {
  appendFreehandToolPoint,
  catmullRomToBezierSegments,
  createFreehandToolDraft,
  firstStrokeRefit,
  generateFreehandToolSource,
  interpretFreehandToolSource,
  refitCurveRuns,
  refitError,
  resolveFreehandPreviewSegments,
  simplifyFreehandPoints,
  strokeRuns
} from "../../packages/app/src/ui/canvas-panel/freehand-tool.js";
import { wp } from "../coords-helpers.js";
import { geometryTraces } from "./geometry-traces.js";

const cm = (value: number): number => value * PT_PER_CM;

describe("freehand-tool", () => {
  it("decimates live points with a minimum spacing threshold", () => {
    const draft = createFreehandToolDraft(wp(cm(0), cm(0)), 1);
    const near = appendFreehandToolPoint(draft, wp(cm(0.02), cm(0)));
    const far = appendFreehandToolPoint(near, wp(cm(0.6), cm(0)));

    expect(near.points).toHaveLength(1);
    expect(far.points).toHaveLength(2);
  });

  it("simplifies points while preserving endpoints", () => {
    const points = [
      wp(cm(0), cm(0)),
      wp(cm(0.01), cm(0.01)),
      wp(cm(0.02), cm(0.02)),
      wp(cm(0.7), cm(0.5))
    ];

    const simplified = simplifyFreehandPoints(points, cm(0.05));
    expect(simplified[0]).toEqual(points[0]);
    expect(simplified[simplified.length - 1]).toEqual(points[points.length - 1]);
    expect(simplified.length).toBeLessThan(points.length);
  });

  // The corpus bounds are for the first Simplify from the default setting, at the zoom where 12 px are 4.5 pt.
  it.each(geometryTraces)("keeps the first refit of $name within its error, or keeps the samples", ({ points, error }) => {
    const samples = points.map(([x, y]) => wp(x, y));
    const minAnchorSpacingWorld = 4.5;
    const first = firstStrokeRefit(samples, { toleranceWorld: cm(0.25), leastToleranceWorld: cm(0.01), segments: samples.length - 1,
      minAnchorSpacingWorld, smoothJoints: true });
    if (points.length === 3) {
      expect(first).toBeNull();
      return;
    }
    let start = 0;
    const runs = strokeRuns(samples, minAnchorSpacingWorld).map(({ end, straight }) => {
      const run = { points: samples.slice(start, end + 1), straight };
      start = end;
      return run;
    });
    const refit = refitCurveRuns(runs, { toleranceWorld: first!.toleranceWorld, ends: {}, minAnchorSpacingWorld, smoothJoints: true })!;
    expect(refit.match(/controls/gu)!.length).toBeLessThan(samples.length - 1);
    expect(refitError(samples, refit)).toBeLessThanOrEqual(error + 0.3);
  });

  it("measures the refit's error in both directions", () => {
    const line = [wp(0, 0), wp(cm(1), 0)];
    const straight = "\\draw (0,0) .. controls (0.3,0) and (0.6,0) .. (1,0);";
    expect(refitError(line, straight)).toBeCloseTo(0, 6);
    expect(refitError([...line, wp(cm(1), cm(1))], straight)).toBeCloseTo(cm(1), 6);
    expect(refitError(line, "\\draw (0,0) .. controls (0,1) and (1,1) .. (1,0);")).toBeCloseTo(cm(0.75), 6);
  });

  it("converts Catmull-Rom points into cubic Bezier segments", () => {
    const points = [
      wp(cm(0), cm(0)),
      wp(cm(1), cm(0.5)),
      wp(cm(2), cm(0.2)),
      wp(cm(3), cm(1))
    ];

    const segments = catmullRomToBezierSegments(points);
    expect(segments).toHaveLength(points.length - 1);
    expect(segments[0]?.to).toEqual(points[1]);
    expect(segments[1]?.to).toEqual(points[2]);
  });

  it("returns null for degenerate drafts and a TikZ draw statement for valid drafts", () => {
    const degenerate = createFreehandToolDraft(wp(cm(0), cm(0)), 1);
    const withTwoPoints = appendFreehandToolPoint(degenerate, wp(cm(0.8), cm(0)));
    expect(generateFreehandToolSource(withTwoPoints)).toBeNull();

    const withThreePoints = appendFreehandToolPoint(withTwoPoints, wp(cm(2), cm(1.2)));
    const source = generateFreehandToolSource(withThreePoints);
    expect(source).not.toBeNull();
    expect(source).toContain("\\draw");
    expect(source).toContain(".. controls");
  });

  it("applies creation stroke color to generated freehand paths", () => {
    const draft = [
      wp(cm(0), cm(0)),
      wp(cm(1), cm(0.5)),
      wp(cm(2), cm(0))
    ].reduce((currentDraft, point, index) => {
      return index === 0 ? currentDraft : appendFreehandToolPoint(currentDraft, point);
    }, createFreehandToolDraft(wp(cm(0), cm(0)), 1));

    const source = generateFreehandToolSource(draft, { strokeColor: "red" });
    expect(source).not.toBeNull();
    expect(source).toContain("\\draw[draw=red]");
  });

  it("fits fewer curve segments to a stroke at a larger tolerance", () => {
    const points = Array.from({ length: 41 }, (_, index) =>
      wp(cm(index * 0.1), cm(0.3 * Math.sin(index * 0.6))));
    let draft = createFreehandToolDraft(points[0], 1);
    for (let i = 1; i < points.length; i += 1) {
      draft = appendFreehandToolPoint(draft, points[i]);
    }

    const tight = interpretFreehandToolSource(draft, 1, { preserveCurve: true, toleranceWorld: cm(0.02) });
    const loose = interpretFreehandToolSource(draft, 1, { preserveCurve: true, toleranceWorld: cm(0.5) });
    expect(tight?.kind).toBe("curve");
    expect(loose?.kind).toBe("curve");
    const tightControls = (tight?.source.match(/\.\. controls/g) ?? []).length;
    const looseControls = (loose?.source.match(/\.\. controls/g) ?? []).length;
    expect(tightControls).toBeGreaterThan(looseControls);
  });

  it("previews one curve segment between each two sampled points", () => {
    const points = [
      wp(cm(0), cm(0)),
      wp(cm(0.45), cm(0.02)),
      wp(cm(0.9), cm(0.04)),
      wp(cm(1.35), cm(0.02)),
      wp(cm(1.8), cm(0))
    ];
    let draft = createFreehandToolDraft(points[0], 1);
    for (let i = 1; i < points.length; i += 1) {
      draft = appendFreehandToolPoint(draft, points[i]);
    }

    const segments = resolveFreehandPreviewSegments(draft);
    expect(segments.map((segment) => segment.to)).toEqual(points.slice(1));
  });
});
