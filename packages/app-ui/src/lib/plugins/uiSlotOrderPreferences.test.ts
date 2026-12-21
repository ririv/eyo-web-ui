// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UiSlot } from '@ririv/app-plugin-runtime';
import { readUiSlotOrder, writeUiSlotOrder } from './uiSlotOrderPreferences';

describe('界面 Slot 顺序偏好', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('按列表原序保存并恢复稳定条目身份', () => {
    const order = {
      [UiSlot.MainContentBackground]: [
        { pluginId: 'test.mask', entryId: 'soft-mask' },
        { pluginId: 'test.texture', entryId: 'paper' },
      ],
    };
    writeUiSlotOrder(order);
    expect(readUiSlotOrder()).toEqual(order);
  });

  it('拒绝重复条目', () => {
    localStorage.setItem(
      'infinity.background-layer-order',
      JSON.stringify({
        [UiSlot.ShellBackground]: [
          { pluginId: 'test.texture', entryId: 'paper' },
          { pluginId: 'test.texture', entryId: 'paper' },
        ],
      }),
    );
    expect(() => readUiSlotOrder()).toThrow('重复条目');
  });
});
