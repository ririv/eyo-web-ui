import { describe, expect, it } from 'vitest';
import { parseAppPluginRange } from '@ririv/app-plugin-runtime';
import { mainContentMaskColor, mainContentMaskField } from './mainContentMask';

describe('主内容背景遮罩', () => {
  it.each([0, 35, 100])('接受合法百分比 %s', (value) => {
    expect(parseAppPluginRange(value, mainContentMaskField)).toBe(value);
    expect(mainContentMaskColor(value)).toBe(
      `color-mix(in srgb, var(--color-main-content-background) ${value}%, transparent)`,
    );
  });

  it.each([-1, 101, 0.5, NaN, '50', null])('拒绝持久化边界的无效数值 %s', (value) => {
    expect(() => parseAppPluginRange(value, mainContentMaskField)).toThrow();
  });
});
