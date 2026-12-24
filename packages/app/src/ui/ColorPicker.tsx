import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { hexToHsva, hsvaToHex, hsvaToRgba, rgbaToHex, rgbaToHsva, type HsvaColor } from "@uiw/color-convert";
import Alpha from "@uiw/react-color-alpha";
import EditableInput from "@uiw/react-color-editable-input";
import ShadeSlider from "@uiw/react-color-shade-slider";
import Wheel from "@uiw/react-color-wheel";
import type { RgbColor } from "xcolor-rgb-convert";
import { normalizeColor } from "tikz-editor/semantic/style/colors";
import { BASIC_PICKER_COLOR_SET } from "../colors/color-palette";
import type { NamedColorSwatch } from "../colors/project-named-colors";
import { activePalette } from "../settings/types";
import { useSettingsStore } from "../settings/useSettingsStore";
import { markClosingPress } from "./closing-press";
import css from "./ColorPicker.module.css";

const BUILTIN_COLOR_SET = BASIC_PICKER_COLOR_SET;
const POPOVER_GAP_PX = 8;
const POPOVER_VIEWPORT_PADDING_PX = 8;
const POPOVER_MIN_HEIGHT_PX = 120;
const POPOVER_MAX_HEIGHT_PX = 620;
const DEFAULT_CUSTOM_RGB: RgbColor = { r: 0, g: 0, b: 0 };

export type ColorPickerProps = {
  ariaLabel: string;
  allowNone: boolean;
  namedColorSwatches?: readonly NamedColorSwatch[];
  value: string | null;
  syntaxValue?: string | null;
  mixed?: boolean;
  disabled?: boolean;
  triggerLabelClassName?: string;
  onChange: (value: string) => void;
};

export function ColorPickerField({
  ariaLabel,
  allowNone,
  namedColorSwatches = [],
  value,
  syntaxValue = null,
  mixed = false,
  disabled = false,
  triggerLabelClassName,
  onChange
}: ColorPickerProps) {
  const [open, setOpen] = useState(false);
  const [popoverPosition, setPopoverPosition] = useState({ left: 0, top: 0, maxHeight: POPOVER_MAX_HEIGHT_PX });
  const rootRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const normalizedNamedColorSwatches = useMemo(
    () => normalizeNamedColorSwatches(namedColorSwatches),
    [namedColorSwatches]
  );
  const namedColorLookup = useMemo(
    () => buildNamedColorLookup(normalizedNamedColorSwatches),
    [normalizedNamedColorSwatches]
  );
  const normalizedValue = normalizeColorToken(value);
  const normalizedSyntaxValue = normalizeColorToken(syntaxValue);
  const displayLabel = mixed ? "mixed" : (normalizedSyntaxValue ?? normalizedValue ?? "none");
  const displaySwatchToken = mixed ? null : (normalizedValue && /^rgba?\(/i.test(normalizedValue) ? normalizedValue : normalizedSyntaxValue ?? normalizedValue ?? "none");
  const displaySwatchColor = displaySwatchToken
    ? cssColorForToken(displaySwatchToken, namedColorLookup)
    : null;

  useEffect(() => {
    if (!open) {
      return;
    }

    function onPointerDown(event: PointerEvent): void {
      const target = event.target as Node | null;
      if (!target) {
        return;
      }
      if (!rootRef.current?.contains(target) && !popoverRef.current?.contains(target)) {
        markClosingPress(event);
        setOpen(false);
      }
    }

    window.addEventListener("pointerdown", onPointerDown, true);
    return () => { window.removeEventListener("pointerdown", onPointerDown, true); };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => { window.removeEventListener("keydown", onKeyDown); };
  }, [open]);

  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  useLayoutEffect(() => {
    if (!open) {
      return;
    }

    function updatePopoverPlacement(): void {
      const root = rootRef.current;
      const popover = popoverRef.current;
      if (!root || !popover) {
        return;
      }

      const rootRect = root.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rootRect.bottom - POPOVER_VIEWPORT_PADDING_PX - POPOVER_GAP_PX;
      const spaceAbove = rootRect.top - POPOVER_VIEWPORT_PADDING_PX - POPOVER_GAP_PX;
      const naturalHeight = popover.scrollHeight;
      const popoverWidth = Math.ceil(popover.getBoundingClientRect().width);
      const shouldOpenUpward = naturalHeight > spaceBelow && spaceAbove > spaceBelow;
      const availableSpace = shouldOpenUpward ? spaceAbove : spaceBelow;
      const boundedMaxHeight = Math.min(
        POPOVER_MAX_HEIGHT_PX,
        Math.max(POPOVER_MIN_HEIGHT_PX, Math.floor(availableSpace))
      );
      const left = Math.max(POPOVER_VIEWPORT_PADDING_PX, Math.min(rootRect.left, window.innerWidth - popoverWidth - POPOVER_VIEWPORT_PADDING_PX));
      const top = shouldOpenUpward
        ? rootRect.top - Math.min(naturalHeight, boundedMaxHeight) - POPOVER_GAP_PX
        : rootRect.bottom + POPOVER_GAP_PX;
      setPopoverPosition((current) => current.left === left && current.top === top && current.maxHeight === boundedMaxHeight
        ? current : { left, top, maxHeight: boundedMaxHeight });
    }

    updatePopoverPlacement();
    window.addEventListener("resize", updatePopoverPlacement);
    window.addEventListener("scroll", updatePopoverPlacement, true);
    return () => {
      window.removeEventListener("resize", updatePopoverPlacement);
      window.removeEventListener("scroll", updatePopoverPlacement, true);
    };
  }, [open]);

  return (
    <div className={css.fieldRoot} ref={rootRef}>
      <button
        type="button"
        className={[css.triggerButton, open ? css.triggerButtonOpen : ""].filter(Boolean).join(" ")}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => {
          if (disabled) {
            return;
          }
          setOpen((current) => !current);
        }}
      >
        <span className={css.triggerValue}>
          <span
            className={[
              css.triggerSwatch,
              displayLabel === "none" || mixed ? css.triggerSwatchNone : ""
            ]
              .filter(Boolean)
              .join(" ")}
            style={displaySwatchColor != null ? { background: displaySwatchColor } : undefined}
            aria-hidden="true"
          />
          <span className={[css.triggerLabel, triggerLabelClassName ?? ""].filter(Boolean).join(" ")}>{mixed ? "Mixed" : displayLabel === "none" ? "None" : displayLabel}</span>
        </span>
        <span className={css.triggerCaret} aria-hidden="true">
          <svg className={css.triggerCaretIcon} viewBox="0 0 12 8" focusable="false">
            <path d="M1.5 1.5L6 6.5L10.5 1.5" />
          </svg>
        </span>
      </button>
      {open ? createPortal(
        <div
          className={css.popover}
          ref={popoverRef}
          style={{ left: `${popoverPosition.left}px`, top: `${popoverPosition.top}px`, maxHeight: `${popoverPosition.maxHeight}px` }}
        >
          <ColorPicker
            ariaLabel={ariaLabel}
            value={value}
            syntaxValue={syntaxValue}
            allowNone={allowNone}
            namedColorSwatches={normalizedNamedColorSwatches}
            mixed={mixed}
            disabled={disabled}
            onChange={onChange}
          />
        </div>, document.body
      ) : null}
    </div>
  );
}

export function ColorPicker({ ariaLabel, allowNone, namedColorSwatches = [], value, syntaxValue = null, disabled = false, onChange }: ColorPickerProps) {
  const settings = useSettingsStore((state) => state.settings.colorPicker);
  const setActivePalette = useSettingsStore((state) => state.setActivePalette);
  const palette = activePalette(settings);
  const lookup = useMemo(() => buildNamedColorLookup(normalizeNamedColorSwatches(namedColorSwatches)), [namedColorSwatches]);
  const token = value && /^rgba?\(/i.test(value) ? value : syntaxValue ?? value ?? "black";
  const [hsva, setHsva] = useState(() => hsvaForToken(token, lookup));
  const [exactColor, setExactColor] = useState(() => syntaxValue ?? value ?? "");
  const emitted = useRef<string | null>(null);
  useEffect(() => {
    if (token !== emitted.current) setHsva(hsvaForToken(token, lookup));
  }, [token, lookup]);
  useEffect(() => {
    setExactColor(syntaxValue ?? value ?? "");
  }, [syntaxValue, value]);
  const emit = (next: HsvaColor) => {
    const color = { ...next, a: Math.round(next.a * 100) / 100 };
    const { r, g, b } = hsvaToRgba(color);
    const emittedValue = color.a === 1 ? rgbaToHex({ r, g, b, a: 1 }) : `rgba(${r},${g},${b},${color.a})`;
    setHsva(color);
    emitted.current = emittedValue;
    onChange(emittedValue);
  };
  const colors = [...new Set([...palette, ...namedColorSwatches.map((swatch) => swatch.token), ...(allowNone ? ["none"] : [])])];
  return <div className={css.coherentPicker} role="group" aria-label={ariaLabel}>
    <div className={css.savedSwatches} role="group" aria-label="Palette">
      {colors.map((color) => <button key={color} type="button" disabled={disabled} aria-label={color}
        aria-pressed={token === color} style={{ background: cssColorForToken(color, lookup) ?? "transparent" }} onClick={() => { onChange(color); }}>{color === "none" ? "∅" : ""}</button>)}
    </div>
    <div className={css.wheelRow}>
      {}
      <Wheel aria-label="Colour wheel" color={{ ...hsva, v: 100 }} width={WHEEL_SIZE_PX} height={WHEEL_SIZE_PX}
        onChange={(result) => { if (!disabled) emit({ ...hsva, h: result.hsva.h, s: result.hsva.s, v: hsva.v === 0 ? 100 : hsva.v }); }} />
      <ShadeSlider hsva={hsva} direction="vertical" width={SLIDER_THICKNESS_PX} height={WHEEL_SIZE_PX}
        innerProps={sliderProps("Shade", hsva.v, 0, 100)} onChange={(shade) => { if (!disabled) emit({ ...hsva, v: shade.v }); }} />
    </div>
    <Alpha hsva={hsva} width="100%" height={SLIDER_THICKNESS_PX}
      innerProps={sliderProps("Opacity", hsva.a, 0, 1)} onChange={(alpha) => { if (!disabled) emit({ ...hsva, a: alpha.a }); }} />
    <div className={css.customRow}>
      <EditableInput label="Hex" value={hsvaToHex(hsva).replace(/^#/, "")} disabled={disabled}
        style={HEX_FIELD_STYLE} inputStyle={{ fontSize: "inherit" }}
        onChange={(_event, hex) => { if (typeof hex === "string") emit({ ...hexToHsva(hex), a: hsva.a }); }} />
      <button type="button" disabled={disabled || palette.includes(token)} onClick={() => { setActivePalette([...palette, token]); }}>Save color</button>
    </div>
    <form className={css.exactColorForm} onSubmit={(event) => { event.preventDefault(); const next = exactColor.trim(); if (next) { onChange(next); setExactColor(next); } }}>
      <label className={css.exactColorLabel}>
        <span>Exact xcolor</span>
        <input className={css.exactColorInput} aria-label="Exact xcolor" type="text" value={exactColor} disabled={disabled} onChange={(event) => { setExactColor(event.currentTarget.value); }} />
      </label>
      <button type="submit" disabled={disabled || exactColor.trim().length === 0}>Apply</button>
    </form>
  </div>;
}

const WHEEL_SIZE_PX = 200;
const SLIDER_THICKNESS_PX = 44;
const HEX_FIELD_STYLE: CSSProperties & Record<"--editable-input-label-color" | "--editable-input-color", string> = {
  fontSize: 14,
  "--editable-input-label-color": "var(--text-muted)",
  "--editable-input-color": "var(--text)",
};

function sliderProps(label: string, now: number, min: number, max: number): HTMLAttributes<HTMLDivElement> {
  return { role: "slider", "aria-label": label, "aria-valuemin": min, "aria-valuemax": max, "aria-valuenow": Math.round(now * 100) / 100 };
}

function hsvaForToken(token: string, lookup: ReadonlyMap<string, string>): HsvaColor {
  const resolved = cssColorForToken(token, lookup) ?? "#000000";
  const rgba = resolved.match(/^rgba?\(\s*([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i);
  if (rgba) return rgbaToHsva({ r: Number(rgba[1]), g: Number(rgba[2]), b: Number(rgba[3]), a: Number(rgba[4] ?? 1) });
  return rgbaToHsva({ ...resolveCustomRgbFromDriver(token, lookup), a: 1 });
}

function resolveCustomRgbFromDriver(
  driverValue: string | null,
  namedColorLookup: ReadonlyMap<string, string>
): RgbColor {
  if (driverValue) {
    const resolved = resolveColorTokenToRgbForPicker(driverValue, namedColorLookup, "black");
    if (resolved) {
      return clampRgbColor(resolved);
    }
  }
  return { ...DEFAULT_CUSTOM_RGB };
}

function clampRgbColor(rgb: RgbColor): RgbColor {
  return {
    r: clampRgbByte(rgb.r),
    g: clampRgbByte(rgb.g),
    b: clampRgbByte(rgb.b)
  };
}

function clampRgbByte(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  if (value <= 0) {
    return 0;
  }
  if (value >= 255) {
    return 255;
  }
  return Math.round(value);
}

function normalizeColorToken(value: string | null): string | null {
  if (value == null) {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  return normalized.length === 0 ? null : normalized;
}

function normalizeNamedColorSwatches(swatches: readonly NamedColorSwatch[]): NamedColorSwatch[] {
  const normalized: NamedColorSwatch[] = [];
  const seen = new Set<string>();

  for (const swatch of swatches) {
    const token = normalizeColorToken(swatch.token);
    const cssColor = swatch.cssColor.trim();
    if (!token || cssColor.length === 0 || BUILTIN_COLOR_SET.has(token) || seen.has(token)) {
      continue;
    }
    seen.add(token);
    normalized.push({
      token,
      cssColor
    });
  }

  return normalized;
}

function buildNamedColorLookup(swatches: readonly NamedColorSwatch[]): ReadonlyMap<string, string> {
  const lookup = new Map<string, string>();
  for (const swatch of swatches) {
    lookup.set(swatch.token, swatch.cssColor);
  }
  return lookup;
}

export function cssColorForToken(token: string, namedColorLookup: ReadonlyMap<string, string> | null = null): string | null {
  const normalizedToken = normalizeColorToken(token);
  if (!normalizedToken || normalizedToken === "none") {
    return null;
  }

  const namedColor = namedColorLookup?.get(normalizedToken);
  if (namedColor) {
    return namedColor;
  }

  const mixedColor = resolveMixedColorForPicker(normalizedToken, namedColorLookup);
  if (mixedColor) {
    return mixedColor;
  }

  const normalized = normalizeColor(normalizedToken);
  if (normalized.length === 0 || normalized === "none") {
    return null;
  }
  return normalized;
}

function resolveMixedColorForPicker(
  raw: string,
  namedColorLookup: ReadonlyMap<string, string> | null
): string | null {
  const parts = raw.split("!").map((part) => part.trim());
  if (parts.length <= 1 || !parts[0]) {
    return null;
  }

  let current = resolveColorTokenToRgbForPicker(parts[0], namedColorLookup, "black");
  if (!current) {
    return null;
  }

  let cursor = 1;
  while (cursor < parts.length) {
    const percentageRaw = parts[cursor];
    const percentage = Number(percentageRaw);
    if (!percentageRaw || !Number.isFinite(percentage)) {
      return null;
    }
    cursor += 1;

    const mixToken = parts[cursor] && parts[cursor].length > 0 ? parts[cursor] : "white";
    if (parts[cursor] && parts[cursor].length > 0) {
      cursor += 1;
    }

    const mixColor = resolveColorTokenToRgbForPicker(mixToken, namedColorLookup, "white");
    if (!mixColor) {
      return null;
    }

    const t = clamp01(percentage / 100);
    current = {
      r: current.r * t + mixColor.r * (1 - t),
      g: current.g * t + mixColor.g * (1 - t),
      b: current.b * t + mixColor.b * (1 - t)
    };
  }

  return rgbToHex(current);
}

function resolveColorTokenToRgbForPicker(
  tokenRaw: string,
  namedColorLookup: ReadonlyMap<string, string> | null,
  relativeFallback: string
): { r: number; g: number; b: number } | null {
  const token = tokenRaw.trim().toLowerCase();
  if (token.length === 0) {
    return null;
  }
  const resolvedToken = token === "." ? relativeFallback : token;

  const namedColor = namedColorLookup?.get(resolvedToken);
  if (namedColor) {
    return hexToRgb(namedColor);
  }

  const normalized = normalizeColor(resolvedToken);
  if (!isHexColor(normalized)) {
    return null;
  }
  return hexToRgb(normalized);
}

function isHexColor(input: string): boolean {
  return /^#[0-9a-f]{3}$/iu.test(input) || /^#[0-9a-f]{6}$/iu.test(input);
}

function normalizeHex(input: string): string {
  const raw = input.trim().toLowerCase().replace(/^#/, "");
  if (raw.length === 3) {
    return `#${raw
      .split("")
      .map((char) => `${char}${char}`)
      .join("")}`;
  }
  return `#${raw}`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHex(hex).replace(/^#/, "");
  const parsed = Number.parseInt(normalized, 16);
  return {
    r: (parsed >> 16) & 255,
    g: (parsed >> 8) & 255,
    b: parsed & 255
  };
}

function rgbToHex(rgb: { r: number; g: number; b: number }): string {
  return (
    "#" +
    [rgb.r, rgb.g, rgb.b]
      .map((component) => Math.round(Math.max(0, Math.min(255, component))))
      .map((component) => component.toString(16).padStart(2, "0"))
      .join("")
  );
}

function clamp01(value: number): number {
  if (value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1;
  }
  return value;
}
