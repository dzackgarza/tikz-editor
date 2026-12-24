const closingPresses = new WeakSet<Event>();

export function markClosingPress(event: Event): void {
  closingPresses.add(event);
}

export function pressClosedAPopup(event: Event): boolean {
  return closingPresses.has(event);
}
