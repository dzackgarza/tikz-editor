export function requestUndo(): void {
  window.dispatchEvent(new Event("tikz-embed-undo-request"));
}

export function requestRedo(): void {
  window.dispatchEvent(new Event("tikz-embed-redo-request"));
}
