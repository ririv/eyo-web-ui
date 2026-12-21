// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it } from 'vitest';
import CopyButton from './CopyButton.svelte';

it('渲染复制按钮时注册自定义元素，并为多个实例生成按钮和图标', async () => {
  expect(customElements.get('copy-button')).toBeUndefined();
  const first = mount(CopyButton, { target: document.body, props: { content: '第一段' } });
  const second = mount(CopyButton, { target: document.body, props: { content: '第二段' } });
  try {
    flushSync();
    expect(customElements.get('copy-button')).toBeDefined();
    const buttons = document.querySelectorAll('copy-button');
    expect(buttons).toHaveLength(2);
    for (const [index, host] of buttons.entries()) {
      expect(host.shadowRoot?.querySelector('button svg')).toBeTruthy();
      expect(decodeURIComponent(host.getAttribute('content')!)).toBe(['第一段', '第二段'][index]);
    }
  } finally {
    await unmount(second);
    await unmount(first);
  }
});
