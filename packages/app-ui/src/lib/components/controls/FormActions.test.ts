// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import FormActions from './FormActions.svelte';

const label = createRawSnippet(() => ({ render: () => '<span>保存</span>' }));

it('单操作与取消操作共享布局，分别调用自己的处理器', async () => {
  const target = document.createElement('div');
  document.body.append(target);
  const save = vi.fn();
  const cancel = vi.fn();
  const component = mount(FormActions, {
    target,
    props: {
      onclick: save,
      secondary: { label: '取消', onclick: cancel },
      children: label,
    },
  });
  flushSync();
  try {
    const buttons = target.querySelectorAll('button');
    expect([...buttons].map((button) => button.textContent?.trim())).toEqual(['取消', '保存']);
    buttons[0].click();
    expect(cancel).toHaveBeenCalledOnce();
    expect(save).not.toHaveBeenCalled();
    buttons[1].click();
    expect(save).toHaveBeenCalledOnce();
    expect([...buttons].every((button) => button.type === 'button')).toBe(true);
  } finally {
    await unmount(component);
    target.remove();
  }
});

it('禁用主操作不会执行保存，也不额外生成取消按钮', async () => {
  const target = document.createElement('div');
  const save = vi.fn();
  const component = mount(FormActions, {
    target,
    props: { onclick: save, disabled: true, children: label },
  });
  flushSync();
  try {
    const buttons = target.querySelectorAll('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].disabled).toBe(true);
    buttons[0].click();
    expect(save).not.toHaveBeenCalled();
  } finally {
    await unmount(component);
  }
});
