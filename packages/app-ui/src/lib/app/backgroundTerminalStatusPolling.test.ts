import { afterEach, expect, it, vi } from 'vitest';
import { startBackgroundTerminalStatusPolling } from './backgroundTerminalStatusPolling';

afterEach(() => vi.useRealTimers());

it('后台终端只在页面可见时刷新；上次尚未返回不重叠，最后一条结束后停止查询', async () => {
  vi.useFakeTimers();
  let visible = false;
  let ids = ['a'];
  let finish!: () => void;
  const refresh = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
  const stop = startBackgroundTerminalStatusPolling({
    visible: () => visible, readThreadIds: () => ids, refresh, onError: () => {},
  });
  await vi.advanceTimersByTimeAsync(2_000);
  expect(refresh).not.toHaveBeenCalled();
  visible = true;
  await vi.advanceTimersByTimeAsync(4_000);
  expect(refresh).toHaveBeenCalledExactlyOnceWith('a');
  finish();
  ids = [];
  await vi.advanceTimersByTimeAsync(2_000);
  expect(refresh).toHaveBeenCalledTimes(1);
  stop();
});
