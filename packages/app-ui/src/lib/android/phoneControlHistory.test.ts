import { describe, expect, it, vi } from 'vitest';
import { MockBridgeImpl } from '$lib/bridge/mock';
import { BaseClient } from '$lib/appServer/base-client';
import {
  clearPhoneControlHistory,
  PHONE_CONTROL_HISTORY_METHOD,
  readPhoneControlHistory,
  setPhoneControlHistoryEnabled,
} from './phoneControlHistory';

describe('手机操控记录', () => {
  it('保留正式读取接口返回的空记录', async () => {
    const client = new BaseClient();
    vi.spyOn(client, 'rpc').mockResolvedValue({ enabled: true, entries: [], nextCursor: null });
    expect(await readPhoneControlHistory(client, null)).toEqual({ enabled: true, entries: [], nextCursor: null });
  });

  it('无需触发场景即可读取和翻页查看 Mock 记录，刷新保留原记录', async () => {
    const mock = new MockBridgeImpl(() => {});
    const client = new BaseClient();
    vi.spyOn(client, 'rpc').mockImplementation((method, params) => mock.callV2(method, params));
    const first = await readPhoneControlHistory(client, null);
    expect(first.entries).toHaveLength(50);
    expect(first.enabled).toBe(true);
    expect(first.entries.slice(0, 4)).toMatchObject([
      { operation: 'primaryTap', result: 'succeeded' },
      { operation: 'displaySwipe', result: 'failed', failureReason: 'screenshotRequired' },
      { operation: 'shell', result: 'interrupted' },
      { operation: 'primaryUiTree', result: 'succeeded' },
    ]);
    expect(new Set(first.entries.map(({ threadId }) => threadId)).size).toBe(2);
    expect(first.entries.find(({ operation }) => operation === 'displayUiTree')).toMatchObject({ result: 'succeeded' });
    expect(new Set(first.entries.map(({ result }) => result))).toEqual(new Set(['succeeded', 'failed', 'interrupted']));
    expect(first.nextCursor).toBe(5);
    const second = await readPhoneControlHistory(client, first.nextCursor);
    expect(client.rpc).toHaveBeenLastCalledWith(PHONE_CONTROL_HISTORY_METHOD, { beforeId: 5 });
    expect(second.entries.map(({ id }) => id)).toEqual([4, 3, 2, 1]);
    expect(second.nextCursor).toBeNull();
    expect(await readPhoneControlHistory(client, null)).toEqual(first);
    expect(first.entries[0].detail).toEqual({ type: 'tap', point: { x: 0.42, y: 0.68 } });
    expect(first.entries[2].detail).toMatchObject({ type: 'shell', command: expect.stringContaining('getprop') });
    expect(first.entries[4].detail).toEqual({ type: 'key', code: 66, name: 'KEYCODE_ENTER' });
    expect(await setPhoneControlHistoryEnabled(client, false)).toEqual({ ...first, enabled: false });
    expect(await clearPhoneControlHistory(client)).toEqual({ enabled: false, entries: [], nextCursor: null });
    expect(await setPhoneControlHistoryEnabled(client, true)).toEqual({ enabled: true, entries: [], nextCursor: null });
  });
});
