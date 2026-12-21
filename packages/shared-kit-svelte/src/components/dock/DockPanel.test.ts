// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it } from 'vitest';
import DockFixture from './DockPanel.test.svelte';

it('标签新增、切换和关闭后只渲染宿主指定的当前内容', async () => {
  const instance = mount(DockFixture, { target: document.body });
  const content = () => [...document.querySelectorAll('[data-content]')].map((node) => node.textContent);
  const press = (selector: string) => {
    document.querySelector<HTMLButtonElement>(selector)!.click();
    flushSync();
  };
  try {
    expect(content()).toEqual(['Alpha']);
    press('button[aria-label="添加标签"]');
    expect(content()).toEqual(['Beta']);
    press('button[role="tab"][aria-selected="false"]');
    expect(content()).toEqual(['Alpha']);
    press('button[aria-label="关闭 Alpha"]');
    expect(content()).toEqual(['Beta']);
  } finally {
    await unmount(instance);
  }
});
