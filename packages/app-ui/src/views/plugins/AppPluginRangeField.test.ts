// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import AppPluginRangeField from './AppPluginRangeField.svelte';

let component: ReturnType<typeof mount>;
let host: HTMLElement;
afterEach(async () => {
  await unmount(component);
  host.remove();
});

describe('插件滑块配置', () => {
  it('拖动只更新读数，松手只提交一次', async () => {
    host = document.createElement('div');
    const onConfigure = vi.fn(async () => true);
    component = mount(AppPluginRangeField, {
      target: host,
      props: {
        field: {
          type: 'range',
          key: 'mask',
          label: '遮罩',
          description: '说明',
          min: 0,
          max: 100,
          step: 1,
          unit: '%',
          value: 0,
        },
        pluginId: 'background',
        onConfigure,
        disabled: false,
      },
    });
    flushSync();
    const input = host.querySelector('input')!;
    for (const value of ['20', '35', '65']) {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    flushSync();
    expect(host.querySelector('output')?.textContent).toBe('65%');
    expect(onConfigure).not.toHaveBeenCalled();
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() =>
      expect(onConfigure).toHaveBeenCalledExactlyOnceWith('background', 'mask', 65),
    );
  });
});
