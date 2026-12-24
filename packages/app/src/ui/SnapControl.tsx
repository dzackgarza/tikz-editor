import { useState } from "react";
import type { SnapRuleKey } from "../settings/types";
import { useSettingsStore } from "../settings/useSettingsStore";
import { ToolbarToolPopup, ToolbarPopupSection } from "./ToolbarToolPopup";
import css from "./SnapControl.module.css";
import { Magnet } from "lucide-react";
import { RenderedTooltip } from "./RenderedTooltip";

const SNAP_RULES: readonly { key: SnapRuleKey; label: string }[] = [
  { key: "latticeLock", label: "Lattice" },
  { key: "snapObjects", label: "Objects" },
  { key: "snapAlignment", label: "Alignment" },
  { key: "constrainGeometry", label: "Angle" }
];

export function SnapControl({ triggerClassName, activeClassName }: { triggerClassName: string; activeClassName: string }) {
  const [open, setOpen] = useState(false);
  const canvas = useSettingsStore((state) => state.settings.canvas);
  const updateCanvasSettings = useSettingsStore((state) => state.updateCanvasSettings);

  return <>
    <RenderedTooltip content="Toggle snapping">
    <button type="button" className={`${triggerClassName} ${canvas.snapping ? activeClassName : ""}`}
      aria-label="Snap" aria-pressed={canvas.snapping} onClick={() => updateCanvasSettings({ snapping: !canvas.snapping })}>
      <Magnet size={18} />
    </button>
    </RenderedTooltip>
    <ToolbarToolPopup open={open} onClose={() => setOpen(false)} popup={
      <ToolbarPopupSection title="Snapping">
        <div className={css.rules}>{SNAP_RULES.map((rule) => (
          <button type="button" key={rule.key} className={css.rule} aria-label={rule.label} aria-pressed={canvas[rule.key]}
            disabled={!canvas.snapping} onClick={() => updateCanvasSettings({ [rule.key]: !canvas[rule.key] })}>
            {rule.label}
          </button>
        ))}</div>
      </ToolbarPopupSection>}>
      <RenderedTooltip content="Show snapping rules">
      <button type="button" className={triggerClassName} aria-label="Snapping rules"
        aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
      </button>
      </RenderedTooltip>
    </ToolbarToolPopup>
  </>;
}
