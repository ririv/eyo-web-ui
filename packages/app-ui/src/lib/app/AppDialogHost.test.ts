// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import AppDialogHost from './AppDialogHost.svelte';
import { dialogStore } from '$lib/stores/dialogStore.svelte';
import type { SystemTextInput, TextInputResult } from '$lib/bridge/systemTextInput';

let mounted: ReturnType<typeof mount> | undefined;

afterEach(async () => {
  dialogStore.close();
  if (mounted) await unmount(mounted);
  mounted = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it('网页共用输入弹窗：原值、非空校验和确认', () => {
  mounted = mount(AppDialogHost, { target: document.body });
  const onConfirm = vi.fn();
  dialogStore.prompt({ title: '重命名会话', value: '旧名称', onConfirm });
  flushSync();
  const input = document.querySelector<HTMLInputElement>('input')!;
  expect(input.value).toBe('旧名称');
  input.value = ' ';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(onConfirm).not.toHaveBeenCalled();

  input.value = '新名称';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }));
  expect(onConfirm).not.toHaveBeenCalled();
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(onConfirm).toHaveBeenCalledExactlyOnceWith('新名称');
  expect(dialogStore.isOpen).toBe(false);
});

it.each([
  { type: 'confirmed', value: '新名称' },
  { type: 'cancelled' },
] satisfies TextInputResult[])('原生输入返回 $type 时不挂载 Web 输入框', async (result) => {
  const requestTextInput = vi.fn<SystemTextInput>().mockResolvedValue(result);
  vi.stubGlobal('codexBridge', { platform: 'ios', requestTextInput });
  mounted = mount(AppDialogHost, { target: document.body });
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  dialogStore.prompt({ title: '重命名会话', value: '旧名称', onConfirm, onCancel });
  flushSync();
  expect(document.querySelector('input')).toBeNull();
  expect(requestTextInput).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    title: '重命名会话', value: '旧名称', kind: 'text', validation: 'nonBlank',
  }));
  await vi.waitFor(() => expect(dialogStore.isOpen).toBe(false));
  if (result.type === 'confirmed') {
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith(result.value);
    expect(onCancel).not.toHaveBeenCalled();
  } else {
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledOnce();
  }
});
