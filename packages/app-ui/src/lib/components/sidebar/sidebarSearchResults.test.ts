import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppServerThread, AppServerThreadListResponse } from '@ririv/codex-api';
import type { AppServerThreadSearchResponse } from '@ririv/codex-api';
import type { AppServerThreadSearchResult } from '@ririv/codex-api';
import type { ThreadSearchPartial } from '$lib/appServer/runtime/thread-search';
import {
  buildSidebarSearchRows,
  createSidebarHistorySearch,
  createSidebarTitleSearch,
  SIDEBAR_SEARCH_DELAY_MS,
} from './sidebarSearchResults';

const thread = (id: string, parentThreadId: string | null = null) =>
  ({ id, parentThreadId, name: id, preview: '' }) as AppServerThread;
const row = (id: string, parentThreadId: string | null = null): AppServerThreadSearchResult =>
  ({ thread: thread(id, parentThreadId), snippet: id });

function pendingSearch() {
  const { promise, resolve, reject } = Promise.withResolvers<AppServerThreadSearchResponse>();
  return {
    result: promise,
    cancel: vi.fn(async () => {}),
    finish: (data: AppServerThreadSearchResult[], nextCursor: string | null = null) =>
      resolve({ data, nextCursor, backwardsCursor: null }),
    fail: reject,
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('侧栏标题搜索', () => {
  function titlePage(ids: string[], nextCursor: string | null = null): AppServerThreadListResponse {
    return { data: ids.map((id) => thread(id)), nextCursor, backwardsCursor: null, readStates: null };
  }

  it('标题按后端游标分页，忽略换词后才返回的旧标题', async () => {
    const old = Promise.withResolvers<AppServerThreadListResponse>();
    const list = vi.fn()
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(titlePage(['new'], 'title-next'))
      .mockResolvedValueOnce(titlePage(['next']));
    const publish = vi.fn();
    const search = createSidebarTitleSearch(list, publish);
    search.search('旧词', null, []);
    search.search('新词', null, []);
    old.resolve(titlePage(['old']));
    await Promise.resolve();
    await Promise.resolve();
    const firstPage = publish.mock.lastCall?.[0];
    expect(firstPage).toEqual({
      kind: 'ready', rows: [{ thread: thread('new'), snippet: null }], nextCursor: 'title-next',
    });

    search.more('新词', firstPage);
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({
      searchTerm: '新词', cursor: 'title-next', useStateDbOnly: true, archived: false,
    }));
    await Promise.resolve();
    await Promise.resolve();
    expect(publish).toHaveBeenLastCalledWith({
      kind: 'ready',
      rows: [{ thread: thread('new'), snippet: null }, { thread: thread('next'), snippet: null }],
      nextCursor: null,
    });
  });

  it('同一会话命中正文后只补片段，标题结果保留原位置', () => {
    const titles = {
      kind: 'ready' as const,
      rows: [{ thread: thread('first'), snippet: null }, { thread: thread('both'), snippet: null }],
      nextCursor: null,
    };
    const history = { kind: 'loading' as const, rows: [row('body-only'), row('both')] };
    expect(buildSidebarSearchRows(titles, history, '新会话')).toEqual([
      { id: 'first', title: 'first', snippet: null },
      { id: 'both', title: 'both', snippet: 'both' },
      { id: 'body-only', title: 'body-only', snippet: 'body-only' },
    ]);
  });
});

describe('侧栏历史搜索', () => {
  it('去重显示增量结果，并以最终页为准', async () => {
    const request = pendingSearch();
    const provisional = vi.fn();
    const states: unknown[] = [];
    const search = createSidebarHistorySearch(
      (_, publish) => {
        provisional.mockImplementation(publish);
        return request;
      },
      (state) => states.push(state),
    );
    search.search('关键词', null, []);
    provisional([row('first'), row('first'), row('child', 'parent')]);
    expect(states.at(-1)).toEqual({ kind: 'loading', rows: [row('first')] });
    request.finish([row('second'), row('first')], 'next');
    await request.result;
    expect(states.at(-1)).toEqual({
      kind: 'ready',
      rows: [row('second'), row('first')],
      nextCursor: 'next',
    });
  });

  it('只发送防抖后的关键词，忽略已换词或已关闭的响应', async () => {
    vi.useFakeTimers();
    const first = pendingSearch();
    const second = pendingSearch();
    const start = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
    const publish = vi.fn();
    const search = createSidebarHistorySearch(start, publish);
    search.search('未完成输入', null, [], SIDEBAR_SEARCH_DELAY_MS);
    search.search('第一条', null, [], SIDEBAR_SEARCH_DELAY_MS);
    await vi.advanceTimersByTimeAsync(SIDEBAR_SEARCH_DELAY_MS);
    expect(start).toHaveBeenCalledTimes(1);
    expect(start.mock.calls[0][0]).toMatchObject({ searchTerm: '第一条' });
    search.search('第二条', null, []);
    expect(first.cancel).toHaveBeenCalledOnce();
    const reportFirst: ThreadSearchPartial = start.mock.calls[0][1];
    reportFirst([row('stale')]);
    first.finish([row('stale')]);
    await first.result;
    expect(publish).toHaveBeenLastCalledWith({ kind: 'loading', rows: [] });
    search.stop();
    expect(second.cancel).toHaveBeenCalledOnce();
    const count = publish.mock.calls.length;
    second.finish([row('closed')]);
    await second.result;
    expect(publish).toHaveBeenCalledTimes(count);
  });

  it('加载下一页失败保留上一页，并提供原游标供重试', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const request = pendingSearch();
    const publish = vi.fn();
    const search = createSidebarHistorySearch(() => request, publish);
    search.search('关键词', 'next', [row('previous')]);
    request.fail(new Error('disconnected'));
    await expect(request.result).rejects.toThrow('disconnected');
    expect(publish).toHaveBeenLastCalledWith({
      kind: 'error',
      rows: [row('previous')],
      retryCursor: 'next',
    });
  });

  it('切离搜索范围时取消当前页，只保留已确认的结果和下一页游标', async () => {
    const first = pendingSearch();
    const second = pendingSearch();
    const start = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
    const publish = vi.fn();
    const search = createSidebarHistorySearch(start, publish);
    search.search('关键词', null, []);
    first.finish([row('finished')], 'next');
    await first.result;
    const firstPage = publish.mock.lastCall?.[0];
    search.more('关键词', firstPage);
    start.mock.lastCall?.[1]([row('partial')]);
    search.suspend();
    expect(second.cancel).toHaveBeenCalledOnce();
    second.finish([row('late')]);
    await second.result;
    expect(publish).toHaveBeenLastCalledWith({
      kind: 'ready', rows: [row('finished')], nextCursor: 'next',
    });
  });
});
