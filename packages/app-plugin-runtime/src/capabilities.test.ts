import { describe, expect, it } from 'vitest';
import { AppPluginCapability, parseAppPluginCapabilities } from './types';

describe('应用插件能力声明', () => {
  it('保留合法且互不重复的能力', () => {
    expect(
      parseAppPluginCapabilities([AppPluginCapability.Theme, AppPluginCapability.UiSlots]),
    ).toEqual(['theme', 'uiSlots']);
  });

  it('拒绝未知能力', () => {
    expect(() => parseAppPluginCapabilities(['unknown'])).toThrow(
      'capabilities[0] 不是受支持的插件能力',
    );
  });

  it('拒绝重复能力', () => {
    expect(() => parseAppPluginCapabilities(['theme', 'theme'])).toThrow(
      'capabilities 包含重复能力',
    );
  });
});
