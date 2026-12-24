import type { AxisLatticeScale } from "tikz-editor/edit/lattice-units";
import { Modal } from "./Modal";
import css from "./RepeatModal.module.css";

type RepeatModalProps = {
  columns: number;
  rows: number;
  horizontalStepPt: number;
  verticalStepPt: number;
  selectionWidthPt: number;
  selectionHeightPt: number;
  scale: AxisLatticeScale;
  onColumnsChange: (value: number) => void;
  onRowsChange: (value: number) => void;
  onHorizontalStepChange: (valuePt: number) => void;
  onVerticalStepChange: (valuePt: number) => void;
  onClose: () => void;
  onConfirm: () => void;
};

export function RepeatModal({
  columns,
  rows,
  horizontalStepPt,
  verticalStepPt,
  selectionWidthPt,
  selectionHeightPt,
  scale,
  onColumnsChange,
  onRowsChange,
  onHorizontalStepChange,
  onVerticalStepChange,
  onClose,
  onConfirm
}: RepeatModalProps) {
  const confirmDisabled = columns <= 1 && rows <= 1;
  const horizontal = axisReading(scale.x);
  const vertical = axisReading(scale.y);

  return (
    <Modal
      variant="panel"
      onClose={onClose}
      labelledBy="repeat-modal-title"
      dataTestId="repeat-modal"
      draggable
      closeOnBackdrop
      initialWidth={344}
      className={css.modal}
    >
      <Modal.Header
        title="Repeat"
        titleId="repeat-modal-title"
        draggable
        showCloseButton
        onClose={onClose}
        closeAriaLabel="Close repeat dialog"
      />

      <Modal.Body padding="compact">
        <div className={css.grid}>
          <label className={css.field}>
            <span>Columns</span>
            <input
              data-testid="repeat-columns-input"
              type="number"
              min={1}
              step={1}
              value={columns}
              onChange={(event) => { onColumnsChange(Number(event.target.value)); }}
            />
          </label>
          <label className={css.field}>
            <span>Rows</span>
            <input
              data-testid="repeat-rows-input"
              type="number"
              min={1}
              step={1}
              value={rows}
              onChange={(event) => { onRowsChange(Number(event.target.value)); }}
            />
          </label>
          <label className={css.field}>
            <span>{horizontal.label("H step")}</span>
            <input
              data-testid="repeat-horizontal-step-input"
              type="number"
              step={0.1}
              value={formatUiNumber(horizontal.fromPt(horizontalStepPt))}
              onChange={(event) => { onHorizontalStepChange(horizontal.toPt(Number(event.target.value))); }}
            />
          </label>
          <label className={css.field}>
            <span>{vertical.label("V step")}</span>
            <input
              data-testid="repeat-vertical-step-input"
              type="number"
              step={0.1}
              value={formatUiNumber(vertical.fromPt(verticalStepPt))}
              onChange={(event) => { onVerticalStepChange(vertical.toPt(Number(event.target.value))); }}
            />
          </label>
        </div>

        <div className={css.metrics}>
          <div className={css.metricRow}>
            <span className={css.metricLabel}>Selection</span>
            <strong>{horizontal.format(selectionWidthPt)} × {vertical.format(selectionHeightPt)}</strong>
          </div>
          <div className={css.metricRow}>
            <span className={css.metricLabel}>Gap</span>
            <strong>
              <span data-testid="repeat-horizontal-gap">{horizontal.format(horizontalStepPt - selectionWidthPt)}</span>
              {" × "}
              <span data-testid="repeat-vertical-gap">{vertical.format(verticalStepPt - selectionHeightPt)}</span>
            </strong>
          </div>
        </div>
      </Modal.Body>

      <Modal.Footer>
        <Modal.SecondaryButton onClick={onClose}>Cancel</Modal.SecondaryButton>
        <Modal.PrimaryButton
          onClick={onConfirm}
          disabled={confirmDisabled}
          data-testid="repeat-confirm-button"
        >
          Apply
        </Modal.PrimaryButton>
      </Modal.Footer>
    </Modal>
  );
}

function axisReading(ptPerUnit: number | null) {
  const fromPt = (valuePt: number) => ptPerUnit === null ? valuePt : valuePt / ptPerUnit;
  return {
    label: (name: string) => ptPerUnit === null ? `${name} (pt)` : name,
    fromPt,
    toPt: (value: number) => !Number.isFinite(value) ? 0 : ptPerUnit === null ? value : value * ptPerUnit,
    format: (valuePt: number) => ptPerUnit === null ? `${formatUiNumber(valuePt)} pt` : formatUiNumber(fromPt(valuePt))
  };
}

function formatUiNumber(value: number): string {
  if (!Number.isFinite(value)) {
    return "0";
  }
  return Number.parseFloat(value.toFixed(3)).toString();
}
