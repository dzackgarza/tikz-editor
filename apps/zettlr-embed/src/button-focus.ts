
const BUTTON =
	'button, summary, [role="button"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="radio"], [role="option"], [role="tab"]';
const TEXT_FIELD = 'input, textarea, select, [contenteditable]';

export function keepFocusAtButtonPress(event: MouseEvent): void {
	if (!(event.target instanceof Element) || event.target.closest(BUTTON) === null) return;
	if (document.activeElement?.closest(TEXT_FIELD)) return;
	event.preventDefault();
}
