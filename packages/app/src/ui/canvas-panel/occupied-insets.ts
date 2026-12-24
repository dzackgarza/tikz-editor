export type OccupiedInsets = { left: number; right: number; top: number; bottom: number };

export const OCCUPIED_INSETS_EVENT = "tikz-occupied-insets";

function inset(name: string): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
}

function railInsets(): OccupiedInsets {
  return { left: inset("--rail-inset-left"), right: inset("--rail-inset-right"), top: inset("--rail-inset-top"), bottom: inset("--rail-inset-bottom") };
}

export function restingInsets(): OccupiedInsets {
  const rail = railInsets();
  const sheet = inset("--panel-inset-bottom");
  const lift = Math.max(0, inset("--keyboard-inset-bottom") - rail.bottom);
  return {
    ...rail,
    right: Math.max(rail.right, inset("--panel-inset-right")),
    bottom: Math.max(rail.bottom, sheet > 0 ? sheet - lift : 0)
  };
}

export function occupiedInsets(): OccupiedInsets {
  const resting = restingInsets();
  return { ...resting, bottom: Math.max(inset("--panel-inset-bottom"), inset("--keyboard-inset-bottom"), resting.bottom) };
}

export function publishOccupiedInsets(insets: Readonly<Record<string, number>>): void {
  const root = document.documentElement.style;
  const changed = Object.entries(insets).filter(([name, size]) => root.getPropertyValue(name) !== `${size}px`);
  if (changed.length === 0) return;
  for (const [name, size] of changed) root.setProperty(name, `${size}px`);
  window.dispatchEvent(new Event(OCCUPIED_INSETS_EVENT));
}
