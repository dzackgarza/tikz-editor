import { useState } from "react";
import { formatNumber } from "tikz-editor/edit/format";

import css from "./ExactRange.module.css";

type ExactRangeProps = { label: string; min: number; max: number; step: number; value: number; onChange: (value: number) => void };

export function ExactRange({ label, min, max, step, value, onChange }: ExactRangeProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const next = Number(draft);
    if (draft !== null && draft.trim() !== "" && Number.isFinite(next)) onChange(Math.min(max, Math.max(min, next)));
    setDraft(null);
  };
  return (
    <div className={css.field}>
      <span>{label}</span>
      <input className={css.value} type="number" inputMode="decimal" aria-label={`${label} value`} min={min} max={max} step={step}
        value={draft ?? formatNumber(value)} onChange={(event) => setDraft(event.currentTarget.value)} onBlur={commit}
        onKeyDown={(event) => { if (event.key === "Enter") commit(); }} />
      <input className={css.range} type="range" aria-label={label} min={min} max={max} step={step} value={value}
        onChange={(event) => onChange(Number(event.currentTarget.value))} />
    </div>
  );
}
