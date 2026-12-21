import { expect, it, vi } from 'vitest';
import { chatGptLoginFor, DeviceCodeRequestTimeout, requestDeviceCodeWithDeadline } from './chatGptLogin.svelte';

const browserFlow = (loginId: string) => ({ type: 'browser' as const, loginId, authUrl: 'https://example.invalid/authorize' });

it('完成通知抢在启动响应前到达时，不会重新显示授权等待', async () => {
  const login = chatGptLoginFor({});
  const response = Promise.withResolvers<string>();
  const starting = login.start(() => response.promise, browserFlow);
  login.finish('current');
  response.resolve('current');
  await starting;
  expect(login.flow).toEqual({ type: 'idle' });
});

it('新的设备码登录不会被上一条浏览器登录的迟到响应覆盖', async () => {
  const login = chatGptLoginFor({});
  const response = Promise.withResolvers<string>();
  const first = login.start(() => response.promise, browserFlow);
  const deviceCode = {
    type: 'deviceCode',
    loginId: 'device',
    verificationUrl: 'https://example.invalid/activate',
    userCode: 'TEST-0000',
  } as const;
  await login.start(async () => deviceCode, (next) => next);
  response.resolve('browser');
  await first;
  login.finish('browser');
  expect(login.flow).toEqual(deviceCode);
  login.finish('device');
  expect(login.flow).toEqual({ type: 'idle' });
});

it('主动取消收到失败通知时，不把取消误报成登录失败', async () => {
  const login = chatGptLoginFor({});
  await login.start(async () => 'current', browserFlow);
  const pending = Promise.withResolvers<void>();
  const cancelling = login.cancel('current', () => pending.promise);
  expect(login.finish('current')).toBe(false);
  pending.resolve();
  await cancelling;
  expect(login.flow).toEqual({ type: 'idle' });
});

it('设备码超时会退出等待，迟到响应只用于取消该次登录', async () => {
  vi.useFakeTimers();
  try {
    const response = Promise.withResolvers<string>();
    const onLateResponse = vi.fn();
    const result = requestDeviceCodeWithDeadline(response.promise, 30_000, onLateResponse);
    const timeout = expect(result).rejects.toBeInstanceOf(DeviceCodeRequestTimeout);
    await vi.advanceTimersByTimeAsync(30_000);
    await timeout;
    response.resolve('late-login-id');
    await response.promise;
    expect(onLateResponse).toHaveBeenCalledExactlyOnceWith('late-login-id');
  } finally {
    vi.useRealTimers();
  }
});
