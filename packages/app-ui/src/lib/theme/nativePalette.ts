/** Web 主题到原生控件语义色的唯一映射。 */
export const NATIVE_PALETTE_TOKENS = {
  text: '--color-composer-text',
  muted: '--color-input-placeholder',
  secondary: '--color-text-secondary',
  surface: '--color-surface-input',
  glass: '--color-surface-glass',
  border: '--color-border-subtle',
  borderPopover: '--color-border-popover',
  pending: '--color-task-pending',
  accent: '--color-accent',
  accentText: '--color-primary-button-foreground',
} as const;

export type NativePalette = Record<keyof typeof NATIVE_PALETTE_TOKENS, number>;

export function mapNativePalette(convert: (token: string) => number): NativePalette {
  return Object.fromEntries(
    Object.entries(NATIVE_PALETTE_TOKENS).map(([key, token]) => [key, convert(token)]),
  ) as NativePalette;
}

export function argb(red: number, green: number, blue: number, alpha: number): number {
  return (alpha << 24) | (red << 16) | (green << 8) | blue;
}

/** 静态共享色使用 sRGB；直接转换可避免 Canvas 对低透明度颜色的预乘误差。 */
export function readStaticSrgb(value: string): number | undefined {
  const hex = /^#([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.exec(value)?.[1];
  if (hex) {
    const expanded = hex.length < 5 ? hex.replace(/./g, (digit) => digit.repeat(2)) : hex;
    const [red, green, blue, alpha = 255] = expanded.match(/../g)!.map((n) => parseInt(n, 16));
    return argb(red, green, blue, alpha);
  }
  const rgba = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d*\.?\d+)\s*\)$/.exec(value);
  if (!rgba) return undefined;
  const [red, green, blue, alpha] = rgba.slice(1).map(Number);
  if (red > 255 || green > 255 || blue > 255 || alpha > 1) return undefined;
  return argb(red, green, blue, Math.round(alpha * 255));
}
