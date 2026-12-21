// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { watchSettingsStatus } from './settingsStatusWatch';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('共用一个时钟，慢请求不重叠、不阻塞其它项，后台暂停，返回只补一次', async () => {
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const pending = Promise.withResolvers<void>();
  const slow = vi.fn(async () => pending.promise);
  const fast = vi.fn(async () => {});
  const stopSlow = watchSettingsStatus(slow);
  const stopFast = watchSettingsStatus(fast);
  const visible = (value: boolean) => {
    hidden.mockReturnValue(!value);
    document.dispatchEvent(new Event('visibilitychange'));
  };
  try {
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(4500);
    expect(slow).toHaveBeenCalledTimes(1);
    expect(fast).toHaveBeenCalledTimes(4);
    visible(false);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60000);
    expect(fast).toHaveBeenCalledTimes(4);
    visible(true);
    expect(fast).toHaveBeenLastCalledWith('resume');
    visible(false);
    visible(true);
    pending.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(slow).toHaveBeenCalledTimes(2);
    expect(slow).toHaveBeenLastCalledWith('resume');
  } finally {
    stopSlow();
    stopFast();
  }
  expect(vi.getTimerCount()).toBe(0);
  visible(false);
  visible(true);
  expect(vi.getTimerCount()).toBe(0);
});
