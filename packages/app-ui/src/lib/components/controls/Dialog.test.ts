// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import Dialog from './Dialog.svelte';
import TextInputDialog from './TextInputDialog.svelte';

let component: ReturnType<typeof mount> | undefined;
afterEach(async () => {
  if (component) await unmount(component);
  component = undefined;
  document.body.replaceChildren();
});

function render() {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  component = mount(Dialog, {
    target: host,
    props: {
      isOpen: true,
      title: '确认',
      confirmText: '确认',
      cancelText: '取消',
      onConfirm,
      onCancel,
    },
  });
  flushSync();
  return { onConfirm, onCancel };
}

it('取消按钮的 Enter 不会被全局监听变成确认', () => {
  const { onConfirm, onCancel } = render();
  const cancel = Array.from(document.querySelectorAll('button')).find(
    (b) => b.textContent === '取消',
  )!;
  const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  cancel.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
  expect(onConfirm).not.toHaveBeenCalled();
  // jsdom 不合成原生按钮键盘激活产生的 click。
  cancel.click();
  expect(onCancel).toHaveBeenCalledOnce();
});

it('输入法选词不提交，普通 Enter 提交输入框', () => {
  const onConfirm = vi.fn();
  component = mount(TextInputDialog, {
    target: document.body,
    props: {
      options: { title: '确认', value: '测试', onConfirm },
      onConfirm,
      onCancel: vi.fn(),
    },
  });
  flushSync();
  const input = document.querySelector('input')!;
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }),
  );
  expect(onConfirm).not.toHaveBeenCalled();
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(onConfirm).toHaveBeenCalledWith('测试');
});

it('完全访问确认框收紧竖向间距，保留关闭按钮触摸区和读屏描述', async () => {
  const target = document.body.appendChild(document.createElement('div'));
  const component = mount(Dialog, {
    target,
    props: {
      isOpen: true,
      title: '完全访问',
      message: '后续任务不再请求批准。',
      intent: 'danger',
      headingIcon: 'warning',
      onConfirm: vi.fn(),
    },
  });

  try {
    flushSync();
    const dialog = target.querySelector<HTMLElement>('[role="dialog"]')!;
    const title = document.getElementById(dialog.getAttribute('aria-labelledby')!)!;
    const description = document.getElementById(dialog.getAttribute('aria-describedby')!)!;
    expect(description.textContent).toBe('后续任务不再请求批准。');
    expect(title.parentElement?.contains(description)).toBe(false);
    const actions = description.nextElementSibling!;
    const paddingScope = dialog.querySelector<HTMLElement>('[style*="--dialog-padding-inline"]')!;
    expect(paddingScope.style.getPropertyValue('--dialog-padding-inline')).toBe('1rem');
    expect(title.parentElement?.classList.contains('pt-2')).toBe(true);
    expect(title.parentElement?.querySelector('button')?.classList.contains('touch-target')).toBe(true);
    for (const section of [title.parentElement!, description, actions]) {
      expect(section.classList.contains('px-[var(--dialog-padding-inline)]')).toBe(true);
    }
    expect(actions.classList.contains('py-3')).toBe(true);
    const icon = dialog.querySelector('svg.lucide-circle-alert')!;
    expect(icon.nextElementSibling).toBe(title);
    expect(icon.getAttribute('width')).toBe('16');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
  } finally {
    await unmount(component);
    target.remove();
  }
});
