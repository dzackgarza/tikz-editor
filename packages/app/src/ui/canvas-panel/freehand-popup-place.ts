type Box = { left: number; top: number; right: number; bottom: number };

const STROKE_GAP_PX = 8;
/** The refinement's heading and one of its rows: a lower popup would show nothing to choose from. */
const LEAST_HEIGHT_PX = 160;

/**
 * The corner of the free canvas where the curve refinement leaves the stroke it refines in view.
 * Where the whole popup fits in no such corner, it takes the larger band above or below the stroke and scrolls there.
 */
export function placeFreehandPopup({ area, stroke, size }: {
  area: Box;
  stroke: Box;
  size: { width: number; height: number };
}): { left: number; top: number; maxHeight: number } {
  const maxHeight = Math.max(0, area.bottom - area.top);
  const height = Math.min(size.height, maxHeight);
  const trailing = area.right - size.width;
  const bottom = area.top + maxHeight - height;
  const corners = [
    { left: area.left, top: bottom },
    { left: trailing, top: bottom },
    { left: trailing, top: area.top },
    { left: area.left, top: area.top }
  ];
  const clearBy = (gap: number) => corners.find((corner) =>
    corner.left + size.width + gap <= stroke.left || corner.left >= stroke.right + gap ||
    corner.top + height + gap <= stroke.top || corner.top >= stroke.bottom + gap);
  const clear = clearBy(STROKE_GAP_PX) ?? clearBy(0);
  if (clear) return { ...clear, maxHeight };
  const above = stroke.top - STROKE_GAP_PX - area.top;
  const below = area.bottom - stroke.bottom - STROKE_GAP_PX;
  const band = Math.max(above, below);
  if (band < LEAST_HEIGHT_PX) return { ...corners[0], maxHeight };
  return { left: area.left, top: below >= above ? area.bottom - band : area.top, maxHeight: band };
}
