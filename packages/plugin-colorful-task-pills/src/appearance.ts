import type { TaskPillKind, TaskTrackAppearance, TaskTrackPaint } from '@ririv/shared-kit';

const PALETTE = [15, 52, 104, 154, 192, 227, 335] as const;

const SCHEMES = {
  light: {
    fill: '70% 57%',
    foreground: '64% 21%',
    rest: 0.2,
    active: 0.3,
  },
  dark: {
    fill: '62% 52%',
    foreground: '67% 85%',
    rest: 0.18,
    active: 0.28,
  },
} as const;

/** 每次出现时，从使用次数最少且未被占用的色相中等概率抽取。 */
export function createColorfulTaskTrack(random = Math.random): ReturnType<TaskTrackAppearance> {
  let current = new Map<TaskPillKind, number>();
  const draws = new Map<number, number>(PALETTE.map((hue) => [hue, 0]));

  return (visible, scheme) => {
    const next = new Map<TaskPillKind, number>();
    for (const kind of visible) {
      const hue = current.get(kind);
      if (hue !== undefined) next.set(kind, hue);
    }

    const used = new Set(next.values());
    for (const kind of visible) {
      if (next.has(kind)) continue;
      const available = PALETTE.filter((hue) => !used.has(hue));
      const lowest = Math.min(...available.map((hue) => draws.get(hue)!));
      const candidates = available.filter((hue) => draws.get(hue) === lowest);
      const hue = candidates[Math.floor(random() * candidates.length)]!;
      next.set(kind, hue);
      used.add(hue);
      draws.set(hue, lowest + 1);
    }

    current = next;
    const colors = SCHEMES[scheme];
    const paint: { -readonly [K in keyof TaskTrackPaint]: TaskTrackPaint[K] } = {};
    const fillColor = (hue: number, alpha: number) => `hsl(${hue} ${colors.fill} / ${alpha})`;
    const solidFill = (color: string) => `linear-gradient(${color}, ${color})`;

    for (const kind of visible) {
      const hue = next.get(kind)!;
      const active = fillColor(hue, colors.active);
      paint[kind] = {
        foreground: `hsl(${hue} ${colors.foreground})`,
        fill: solidFill(fillColor(hue, colors.rest)),
        activeFill: solidFill(active),
        badgeFill: active,
      };
    }

    return paint;
  };
}
