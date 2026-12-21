import { describe, expect, it } from 'vitest';
import { buildApprovalCodePaletteAsset, buildNativePaletteAsset } from './nativePaletteAsset';
import { argb, NATIVE_PALETTE_TOKENS } from '../src/lib/theme/nativePalette';

describe('Android 内置配色资源', () => {
  it('审批命令的底色和词元色来自 Web 代码主题', () => {
    const { light, dark } = buildApprovalCodePaletteAsset();
    expect(light.background).toBe(argb(249, 250, 251, 255));
    expect(light.string).toBe(argb(47, 158, 68, 255));
    expect(dark.background).toBe(argb(30, 30, 30, 255));
    expect(dark.variable).toBe(argb(255, 169, 77, 255));
  });
  it('按 Web 主题定义生成两种模式的完整 ARGB 配色', () => {
    const { light, dark } = buildNativePaletteAsset();
    for (const colors of [light, dark]) {
      expect(Object.keys(colors).sort()).toEqual(Object.keys(NATIVE_PALETTE_TOKENS).sort());
      expect(Object.values(colors).every((color) => (color | 0) === color)).toBe(true);
    }
    expect(light.accentText).toBe(argb(255, 255, 255, 255));
    expect(dark.accentText).toBe(argb(26, 27, 30, 255));
    expect(dark.text).toBe(argb(245, 246, 247, 255));
    expect(light.surface >>> 24).toBe(240);
    expect(light.accent).toBe(argb(142, 81, 255, 255));
    expect(dark.accent).toBe(argb(166, 132, 255, 255));
    expect(light.border).toBe(argb(15, 23, 42, 19));
  });
});
