// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { systemTextInput } from './systemTextInput';
import type { SystemTextInput, TextInputResult } from '$lib/bridge/systemTextInput';

afterEach(() => vi.unstubAllGlobals());

it('浏览器字段仍可直接输入', () => {
  const input = document.createElement('input');
  systemTextInput(input);
  expect(input.readOnly).toBe(false);
  expect(input.hasAttribute('aria-haspopup')).toBe(false);
});

it('原生多行输入只在确认后提交一次，并保留换行', async () => {
  const request = vi.fn<SystemTextInput>()
    .mockResolvedValueOnce({ type: 'cancelled' })
    .mockResolvedValueOnce({ type: 'confirmed', value: '第一行\n第二行' });
  vi.stubGlobal('codexBridge', { platform: 'ios', requestTextInput: request });
  const input = document.createElement('textarea');
  input.value = '原文本';
  const onInput = vi.fn();
  const onChange = vi.fn();
  input.addEventListener('input', onInput);
  input.addEventListener('change', onChange);
  const action = systemTextInput(input)!;
  expect(input.readOnly).toBe(true);
  input.click();
  await Promise.resolve();
  expect(input.value).toBe('原文本');
  expect(onInput).not.toHaveBeenCalled();
  expect(onChange).not.toHaveBeenCalled();
  input.click();
  await Promise.resolve();
  expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'multiline', value: '原文本' }));
  expect(input.value).toBe('第一行\n第二行');
  expect(onInput).toHaveBeenCalledOnce();
  expect(onChange).toHaveBeenCalledOnce();
  action.destroy();
});

it('原生密码编辑结果不会写入已卸载的字段', async () => {
  const reply = Promise.withResolvers<TextInputResult>();
  const request = vi.fn<SystemTextInput>().mockReturnValue(reply.promise);
  vi.stubGlobal('codexBridge', { platform: 'ios', requestTextInput: request });
  const input = document.createElement('input');
  input.type = 'password';
  const action = systemTextInput(input)!;
  input.click();
  expect(request).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'password' }));
  action.destroy();
  reply.resolve({ type: 'confirmed', value: 'test-password' });
  await Promise.resolve();
  expect(input.value).toBe('');
});
