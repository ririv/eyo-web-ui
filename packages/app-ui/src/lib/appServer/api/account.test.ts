import { expect, it, vi } from 'vitest';
import type { AppServerLoginAccountParams } from '@ririv/codex-api';
import type { BaseClient } from '../base-client';
import { createAccountApi } from './account';

it('未开启实验功能时不发送 ChatGPT 登录请求，API 密钥登录仍可用', async () => {
  const rpc = vi.fn().mockResolvedValue({ type: 'apiKey' });
  const account = createAccountApi({ rpc } as unknown as BaseClient);
  const loginRequests: AppServerLoginAccountParams[] = [
    { type: 'chatgpt' },
    { type: 'chatgptDeviceCode' },
    { type: 'chatgptAuthTokens', accessToken: 'test-token', chatgptAccountId: 'test-account' },
  ];
  for (const params of loginRequests) {
    await expect(account.accountLoginStart(params)).rejects.toThrow('ChatGPT 登录实验功能未启用');
  }
  expect(rpc).not.toHaveBeenCalled();

  const params = { type: 'apiKey', apiKey: 'test-key' } as const;
  await expect(account.accountLoginStart(params)).resolves.toEqual({ type: 'apiKey' });
  expect(rpc).toHaveBeenCalledExactlyOnceWith('account/login/start', params);
});
