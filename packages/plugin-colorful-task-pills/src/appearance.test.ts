import { describe, expect, it } from 'vitest';
import { createColorfulTaskTrack } from './appearance';

const hue = (paint: string | undefined) => paint?.match(/hsl\((\d+)/)?.[1];

describe('任务胶囊配色插件', () => {
  it('保留可见胶囊颜色，并为重新出现的胶囊重新抽色', () => {
    const decorate = createColorfulTaskTrack(() => 0);
    const initial = decorate(['plan', 'subagents'], 'light');
    const expanded = decorate(['plan', 'subagents', 'terminals'], 'light');
    expect(expanded.plan).toEqual(initial.plan);
    expect(expanded.subagents).toEqual(initial.subagents);
    expect(
      new Set(
        [expanded.plan, expanded.subagents, expanded.terminals].map((value) =>
          hue(value?.foreground),
        ),
      ).size,
    ).toBe(3);

    decorate(['plan', 'terminals'], 'light');
    const returned = decorate(['plan', 'subagents', 'terminals'], 'light');
    expect(returned.subagents).not.toEqual(initial.subagents);
    expect(returned.plan).toEqual(initial.plan);
    expect(returned.terminals).toEqual(expanded.terminals);
  });

  it('先用完一轮色板再重用，同优先级颜色等概率抽取', () => {
    const decorate = createColorfulTaskTrack(() => 0);
    const reverse = createColorfulTaskTrack(() => 0.99);
    const first = decorate(['plan'], 'light').plan?.foreground;
    expect(first).not.toBe(reverse(['plan'], 'light').plan?.foreground);
    const drawn = [first];
    for (let i = 0; i < 6; i++) {
      decorate([], 'light');
      drawn.push(decorate(['plan'], 'light').plan?.foreground);
    }
    expect(new Set(drawn).size).toBe(7);
  });

  it('深浅主题保留色相', () => {
    const decorate = createColorfulTaskTrack(() => 0);
    const light = decorate(['plan', 'terminals'], 'light');
    const dark = decorate(['plan', 'terminals'], 'dark');
    expect(dark.plan?.foreground).not.toBe(light.plan?.foreground);
    expect(hue(dark.plan?.foreground)).toBe(hue(light.plan?.foreground));
    expect(decorate([], 'dark')).toEqual({});
  });
});
