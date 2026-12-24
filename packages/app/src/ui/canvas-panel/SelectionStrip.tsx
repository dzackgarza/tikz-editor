import { RiLockLine, RiLockUnlockLine, type RemixiconComponentType } from "@remixicon/react";
import { useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type Ref } from "react";
import type { AppMenuCommandId, AppMenuItem } from "../../app-menu";
import type { CommandBindings, CommandOrigin } from "../editor-command-runtime";
import { ContextMenuPopup, applicableContextItems } from "../CanvasContextMenu";
import css from "./FreehandResultPopup.module.css";

export type StripEntry =
  | { kind: "action"; label: string; icon: RemixiconComponentType; run: () => void }
  | { kind: "menu"; label: string; icon: RemixiconComponentType; items: readonly AppMenuItem[] }
  | { kind: "lock"; locked: boolean; toggle: () => void };

export function SelectionStrip({ entries, bindings, onCommandRun, measureRef, style }: {
  entries: readonly StripEntry[];
  bindings: CommandBindings;
  onCommandRun: (commandId: AppMenuCommandId, origin: CommandOrigin) => void;
  measureRef: Ref<HTMLDivElement>;
  style: CSSProperties;
}) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const pressed = useRef(false);
  const press = <E extends ReactMouseEvent<HTMLButtonElement>>(run: (event: E) => void) => (event: E) => {
    if (event.detail !== 0 && !pressed.current) return;
    pressed.current = false;
    run(event);
  };
  const shown = entries.filter((entry) => entry.kind !== "menu" || applicableContextItems(entry.items, bindings).length > 0);
  const expanded = shown.find((entry): entry is Extract<StripEntry, { kind: "menu" }> => entry.kind === "menu" && entry.label === openMenu) ?? null;
  return (
    <div ref={measureRef} role="toolbar" aria-label="Selection" className={`${css.rangeControls} ${css.strip}`} style={style}
      onPointerDown={(event) => { pressed.current = true; event.stopPropagation(); }}
      onKeyDown={(event) => { if (event.key === "Escape" && expanded) { event.stopPropagation(); setOpenMenu(null); } }}>
      <div className={css.stripRow}>
        {shown.map((entry) => {
          if (entry.kind === "lock") {
            const Icon = entry.locked ? RiLockLine : RiLockUnlockLine;
            return <button key="lock" type="button" className={css.lockToggle} aria-pressed={entry.locked} onClick={press(entry.toggle)}>
              <Icon aria-hidden size={18} /><span>Lock</span>
            </button>;
          }
          const Icon = entry.icon;
          if (entry.kind === "menu") {
            return <button key={entry.label} type="button" aria-haspopup="menu" aria-expanded={expanded?.label === entry.label}
              onClick={press(() => { setOpenMenu(expanded?.label === entry.label ? null : entry.label); })}>
              <Icon aria-hidden size={18} /><span>{entry.label}</span>
            </button>;
          }
          return <button key={entry.label} type="button" onClick={press(entry.run)}><Icon aria-hidden size={18} /><span>{entry.label}</span></button>;
        })}
      </div>
      {expanded ? <ContextMenuPopup items={expanded.items} path={expanded.label} bindings={bindings} origin="context-menu"
        onCommandRun={(commandId, origin) => { setOpenMenu(null); onCommandRun(commandId, origin); }} /> : null}
    </div>
  );
}
