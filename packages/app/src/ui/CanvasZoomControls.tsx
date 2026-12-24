import { useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { useEditorStore } from "../store/store";
import type { EditorAction } from "../store/types";
import { CANVAS_ZOOM_PRESET_PERCENTS, PRINTED_SIZE_SCALE } from "../store/workspace-state";
import { RenderedTooltip } from "./RenderedTooltip";
import { ToolbarToolPopup } from "./ToolbarToolPopup";
import css from "./CanvasZoomControls.module.css";

const zoomTo = (percent: number): EditorAction => ({ type: "REQUEST_ZOOM_SCALE", scale: (percent / 100) * PRINTED_SIZE_SCALE });

/** Zoom out, the readout with its menu, and Zoom in, at the canvas's lower trailing corner. */
export function CanvasZoomControls({ buttonClassName }: { buttonClassName: string }) {
  const [open, setOpen] = useState(false);
  const scale = useEditorStore((state) => state.canvasTransform.scale);
  const hasSelection = useEditorStore((state) => state.selectedElementIds.size > 0);
  const dispatch = useEditorStore((state) => state.dispatch);
  const readout = `${Math.round((scale / PRINTED_SIZE_SCALE) * 100)} %`;
  const items: { label: string; action: EditorAction; enabled?: boolean }[] = [
    { label: "Zoom to Fit", action: { type: "REQUEST_FIT_TO_CONTENT" } },
    { label: "Zoom to Selection", action: { type: "REQUEST_ZOOM", direction: "selection" }, enabled: hasSelection },
    { label: "Normal Size", action: zoomTo(100) },
    ...CANVAS_ZOOM_PRESET_PERCENTS.map((percent) => ({ label: `${percent} %`, action: zoomTo(percent) }))
  ];

  return <>
    <RenderedTooltip content="Zoom out">
      <button type="button" className={buttonClassName} aria-label="Zoom out"
        onClick={() => { dispatch({ type: "REQUEST_ZOOM", direction: "out" }); }}><ZoomOut size={18} aria-hidden="true" /></button>
    </RenderedTooltip>
    <ToolbarToolPopup open={open} onClose={() => { setOpen(false); }} role="menu" label="Zoom" popupClassName={css.menu}
      popup={items.map(({ label, action, enabled = true }) =>
        <button type="button" role="menuitem" key={label} className={css.item} disabled={!enabled}
          onClick={() => { setOpen(false); dispatch(action); }}>{label}</button>)}>
      <button type="button" className={buttonClassName} aria-label={`Zoom: ${readout}`} aria-haspopup="menu" aria-expanded={open}
        onClick={() => { setOpen((current) => !current); }}>{readout}</button>
    </ToolbarToolPopup>
    <RenderedTooltip content="Zoom in">
      <button type="button" className={buttonClassName} aria-label="Zoom in"
        onClick={() => { dispatch({ type: "REQUEST_ZOOM", direction: "in" }); }}><ZoomIn size={18} aria-hidden="true" /></button>
    </RenderedTooltip>
  </>;
}
