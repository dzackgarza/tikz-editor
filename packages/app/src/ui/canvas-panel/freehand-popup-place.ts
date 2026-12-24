type Box = { left: number; top: number; right: number; bottom: number };

const STROKE_GAP_PX = 8;

/** The corner of the free canvas where the curve refinement leaves the stroke it refines in view. */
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
  return { ...(clearBy(STROKE_GAP_PX) ?? clearBy(0) ?? corners[0]), maxHeight };
}
