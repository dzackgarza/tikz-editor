export function tikzColorValue(value: string): { color: string; opacity: number | null } {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/iu.exec(value.trim());
  if (hex) {
    const [red, green, blue] = hex.slice(1, 4).map((part) => Number.parseInt(part, 16));
    const alpha = hex[4] === undefined ? 255 : Number.parseInt(hex[4], 16);
    return { color: `{rgb,255:red,${red};green,${green};blue,${blue}}`, opacity: alpha / 255 };
  }
  if (value.trim().startsWith("#")) throw new Error(`Colour ${value} is neither #rrggbb nor #rrggbbaa.`);
  const rgba = /^rgba\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d*(?:\.\d+)?)\s*\)$/iu.exec(value.trim());
  if (!rgba) return { color: value, opacity: null };
  const channels = rgba.slice(1, 4).map((part) => Math.round(Math.max(0, Math.min(255, Number(part)))));
  const opacity = Math.max(0, Math.min(1, Number(rgba[4])));
  return { color: `{rgb,255:red,${channels[0]};green,${channels[1]};blue,${channels[2]}}`, opacity };
}

export function tikzColorOptions(key: "draw" | "fill" | "text", value: string): string[] {
  const { color, opacity } = tikzColorValue(value);
  return [`${key}=${color}`, ...(opacity !== null && opacity < 1 ? [`${key} opacity=${opacity}`] : [])];
}
