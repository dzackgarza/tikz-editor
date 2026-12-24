import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { markClosingPress } from "./closing-press";
import css from "./ToolbarToolPopup.module.css";

export function ToolbarToolPopup({
  open,
  onClose,
  popup,
  children,
  popupTestId,
  popupClassName,
  label = "Tool options",
  role = "dialog"
}: {
  open: boolean;
  onClose: () => void;
  popup: ReactNode;
  children: ReactNode;
  popupTestId?: string;
  popupClassName?: string;
  label?: string;
  role?: "dialog" | "menu";
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [popupPosition, setPopupPosition] = useState({ left: 0, top: 0, maxHeight: 0 });

  useLayoutEffect(() => {
    if (!open) return;
    function positionPopup(): void {
      const anchor = rootRef.current?.getBoundingClientRect();
      const popup = popupRef.current;
      if (!anchor || !popup) return;
      const rail = rootRef.current?.closest("[data-diagram-tools]");
      const side = rail?.getBoundingClientRect() ?? anchor;
      const dock = rail?.getAttribute("data-dock");
      const canvas = rail ? document.querySelector("[data-canvas-viewport]")?.getBoundingClientRect() : undefined;
      const bounds = canvas ?? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
      const width = popup.offsetWidth;
      const height = popup.scrollHeight;
      if (dock === "left" || dock === "right") {
        const left = dock === "left" ? side.right + 8 : side.left - width - 8;
        const top = Math.max(bounds.top + 8, Math.min(anchor.top - 8, bounds.bottom - height - 8));
        setPopupPosition({ left: Math.max(bounds.left + 8, Math.min(left, bounds.right - width - 8)), top, maxHeight: bounds.bottom - 8 - top });
        return;
      }
      const below = { top: side.bottom + 4, bottom: bounds.bottom - 8 };
      const above = { top: bounds.top + 8, bottom: side.top - 4 };
      const room = (range: typeof below) => range.bottom - range.top;
      const range = room(below) >= height ? below : room(above) >= height ? above : room(below) >= room(above) ? below : above;
      const top = range === below ? below.top : Math.max(above.top, above.bottom - height);
      setPopupPosition({
        left: Math.max(bounds.left + 8, Math.min(anchor.left, bounds.right - width - 8)),
        top,
        maxHeight: range.bottom - top
      });
    }
    positionPopup();
    window.addEventListener("resize", positionPopup);
    window.addEventListener("scroll", positionPopup, true);
    const resized = new ResizeObserver(positionPopup);
    const rail = rootRef.current?.closest("[data-diagram-tools]") ?? rootRef.current;
    if (rail) resized.observe(rail);
    if (popupRef.current) resized.observe(popupRef.current);
    return () => {
      window.removeEventListener("resize", positionPopup);
      window.removeEventListener("scroll", positionPopup, true);
      resized.disconnect();
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    function onPointerDown(event: PointerEvent): void {
      const target = event.target as Node | null;
      if (!target) {
        return;
      }
      if (!rootRef.current?.contains(target) && !popupRef.current?.contains(target)) {
        markClosingPress(event);
        onClose();
      }
    }

    window.addEventListener("pointerdown", onPointerDown, true);
    return () => { window.removeEventListener("pointerdown", onPointerDown, true); };
  }, [onClose, open]);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    window.dispatchEvent(new Event("tikz-embed-popover-opened"));
    const dismiss = () => { closeRef.current(); };
    window.addEventListener("tikz-embed-dismiss-popover", dismiss);
    return () => { window.removeEventListener("tikz-embed-dismiss-popover", dismiss); };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    // Escape is spent on the popup: the shortcuts of the canvas and the app would also leave the tool.
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }

    window.addEventListener("keydown", onKeyDown, true);
    return () => { window.removeEventListener("keydown", onKeyDown, true); };
  }, [onClose, open]);

  return (
    <div className={css.root} ref={rootRef}>
      {children}
      {open ? createPortal(
        <div
          ref={popupRef}
          className={[css.popup, popupClassName ?? ""].filter(Boolean).join(" ")}
          role={role}
          aria-label={label}
          data-testid={popupTestId}
          style={{ position: "fixed", ...popupPosition, overflowY: "auto" }}
        >
          {popup}
        </div>,
        document.body
      ) : null}
    </div>
  );
}

export function ToolbarPopupSection({
  title,
  children
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <section className={css.section}>
      {title ? <div className={css.sectionTitle}>{title}</div> : null}
      {children}
    </section>
  );
}

export type ToolbarPopupChoice = {
  id: string;
  label: string;
};

export type ToolbarPopupVisualChoice = {
  id: string;
  label: string;
  previewSvg?: string | null;
  preview?: ReactNode;
  opensMore?: boolean;
  disabled?: boolean;
};

export function ToolbarPopupChoiceList({
  label,
  choices,
  selectedId,
  onSelect
}: {
  label: string;
  choices: readonly ToolbarPopupChoice[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className={css.choiceList} role="listbox" aria-label={label}>
      {choices.map((choice) => {
        const selected = choice.id === selectedId;
        return (
          <button
            key={choice.id}
            type="button"
            role="option"
            aria-selected={selected}
            className={[css.choiceButton, selected ? css.choiceButtonSelected : ""].filter(Boolean).join(" ")}
            onClick={() => { onSelect(choice.id); }}
          >
            {choice.label}
          </button>
        );
      })}
    </div>
  );
}

export function ToolbarPopupVisualChoiceGrid({
  label,
  choices,
  selectedId,
  onSelect,
  dense = false,
  testIdPrefix
}: {
  label: string;
  choices: readonly ToolbarPopupVisualChoice[];
  selectedId: string;
  onSelect: (id: string) => void;
  dense?: boolean;
  testIdPrefix?: string;
}) {
  return (
    <div className={[css.visualChoiceGrid, dense ? css.visualChoiceGridDense : ""].filter(Boolean).join(" ")} role="listbox" aria-label={label}>
      {choices.map((choice) => {
        const selected = choice.id === selectedId;
        const testId = testIdPrefix ? `${testIdPrefix}-${choice.id.replace(/\s+/g, "-")}` : undefined;
        return (
          <button
            key={choice.id}
            type="button"
            role="option"
            aria-selected={selected}
            aria-haspopup={choice.opensMore ? "listbox" : undefined}
            data-testid={testId}
            data-choice={choice.id}
            disabled={choice.disabled}
            className={[css.visualChoiceButton, selected ? css.visualChoiceButtonSelected : ""].filter(Boolean).join(" ")}
            onClick={() => { onSelect(choice.id); }}
            title={choice.label}
          >
            <span className={css.visualChoicePreview} aria-hidden="true">
              {choice.preview ?? (choice.previewSvg ? <span dangerouslySetInnerHTML={{ __html: choice.previewSvg }} /> : choice.label[0])}
            </span>
            <span className={css.visualChoiceLabel}>{choice.label}</span>
          </button>
        );
      })}
    </div>
  );
}
