// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { textInputSurface, type TextInputRequest } from './systemTextInput';

afterEach(() => vi.unstubAllGlobals());

const field: TextInputRequest = {
  title: '会话名称', message: '', value: '旧会话', placeholder: '',
  confirmText: '重命名', cancelText: '取消', kind: 'text', validation: 'nonBlank',
};

it('Android 端口发送输入参数，完成后可再次打开且不会混淆取消和清空', async () => {
  const port = { onmessage: null as ((event: MessageEvent<string>) => void) | null, postMessage: vi.fn() };
  vi.stubGlobal('webUiTextInput', port);
  const host = textInputSurface();
  if (host.type !== 'native') throw new Error('未找到 Android 输入端口');

  const first = host.request(field);
  expect(port.postMessage).toHaveBeenCalledExactlyOnceWith(JSON.stringify(field));
  port.onmessage!(new MessageEvent('message', { data: '{"type":"cancelled"}' }));
  await expect(first).resolves.toEqual({ type: 'cancelled' });

  const second = host.request({ ...field, validation: 'allowEmpty' });
  port.onmessage!(new MessageEvent('message', { data: '{"type":"confirmed","value":""}' }));
  await expect(second).resolves.toEqual({ type: 'confirmed', value: '' });
  expect(port.onmessage).toBeNull();
});
