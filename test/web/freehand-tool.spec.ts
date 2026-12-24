import { describe, expect, it } from "vitest";
import { PT_PER_CM } from "../../packages/core/src/edit/format.js";
import {
  appendFreehandToolPoint,
  catmullRomToBezierSegments,
  createFreehandToolDraft,
  generateFreehandToolSource,
  interpretFreehandToolSource,
  refitCurveRuns,
  resolveFreehandPreviewSegments,
  simplifyFreehandPoints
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

  it.each(geometryTraces)("refits $name within the simplification tolerance", ({ points }) => {
    const toleranceWorld = cm(0.25);
    const refit = refitCurveRuns([{ points: points.map(([x, y]) => wp(x, y)), straight: false }],
      { toleranceWorld, ends: {}, minAnchorSpacingWorld: 0, smoothJoints: true })!;
    const anchors = [...refit.matchAll(/\((-?[\d.]+),(-?[\d.]+)\)/gu)].map((match) => [cm(Number(match[1])), cm(Number(match[2]))]);
    const curve: number[][] = [];
    for (let i = 0; i + 3 < anchors.length; i += 3) {
      for (let step = 0; step <= 100; step += 1) {
        const v = step / 100, w = 1 - v;
        curve.push([0, 1].map((axis) => w ** 3 * anchors[i][axis] + 3 * w * w * v * anchors[i + 1][axis] +
          3 * w * v * v * anchors[i + 2][axis] + v ** 3 * anchors[i + 3][axis]));
      }
    }
    const toSegment = ([x, y]: number[], [ax, ay]: number[], [bx, by]: number[]) => {
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - ax - t * dx, y - ay - t * dy);
    };
    const toPolyline = (point: number[], line: readonly number[][]) =>
      Math.min(...line.slice(1).map((end, index) => toSegment(point, line[index], end)));
    expect(curve.length).toBeGreaterThan(0);
    expect(Math.max(...points.map((point) => toPolyline(point, curve))), "a sample is off the refit").toBeLessThanOrEqual(toleranceWorld);
    // Three samples up to 75 pt apart leave the pen's path between them unknown, so only the samples bound the refit there.
    if (points.length > 3) {
      expect(Math.max(...curve.map((point) => toPolyline(point, points))), "the refit leaves the stroke").toBeLessThanOrEqual(toleranceWorld);
    }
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
