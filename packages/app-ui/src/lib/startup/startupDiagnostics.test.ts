import { describe, expect, it, vi } from 'vitest';
import {
  classifyStartupUpdate,
  createStartupTrace,
  createStartupTracePublisher,
  STARTUP_TRACE_KEY,
  STARTUP_TRACE_LIMIT,
} from './startupDiagnostics';

function setup() {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
  const write = vi.fn();
  const storageError = vi.fn();
  const host = {
    storage,
    pageStartedAt: 123,
    now: () => new Date('2026-11-17T15:00:00Z'),
    write,
    storageError,
  };
  return { host, record: createStartupTrace(host), values, write, storageError };
}

describe('启动追踪', () => {
  it('无控制台的浏览器可补发已有记录，重连不清空原页面时间和事件', () => {
    const { host, record, values } = setup();
    record({ type: 'root-created', instance: '123:10' });
    const send = vi.fn();
    const error = vi.fn();
    const publish = createStartupTracePublisher({ ...host, pageStartedAt: 456, send, error });
    publish();
    publish();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0]).toEqual({
      pageStartedAt: 456,
      entries: [
        {
          at: '2026-11-17T15:00:00.000Z',
          pageStartedAt: 123,
          event: { type: 'root-created', instance: '123:10' },
        },
      ],
    });
    expect(send.mock.calls[1][0]).toEqual(send.mock.calls[0][0]);
    expect(JSON.parse(values.get(STARTUP_TRACE_KEY)!)).toHaveLength(1);
    expect(error).not.toHaveBeenCalled();
  });

  it('补发失败明确报告，不覆盖损坏记录，也不触发重新启动', () => {
    const { host, values } = setup();
    values.set(STARTUP_TRACE_KEY, '{invalid');
    const send = vi.fn();
    const error = vi.fn();
    const publish = createStartupTracePublisher({ ...host, send, error });
    publish();
    expect(send).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledOnce();
    expect(values.get(STARTUP_TRACE_KEY)).toBe('{invalid');
  });

  it('根组件重建、HMR 以及新文档刷新可以按同一条有界记录追溯', () => {
    const { host, record, values } = setup();
    record({ type: 'root-created', instance: 'first' });
    record({ type: 'hmr-before-update', targets: ['root'], count: 1 });
    // 重新创建记录器模拟模块热替换，存储不被清空。
    const next = createStartupTrace(host);
    next({ type: 'root-destroyed', instance: 'first' });
    next({ type: 'root-created', instance: 'second' });
    createStartupTrace({ ...host, pageStartedAt: 456 })({
      type: 'root-created',
      instance: 'third',
    });
    const entries = JSON.parse(values.get(STARTUP_TRACE_KEY)!);
    expect(entries.map((entry: { pageStartedAt: number }) => entry.pageStartedAt)).toEqual([
      123, 123, 123, 123, 456,
    ]);
    expect(entries[0].at).toBe('2026-11-17T15:00:00.000Z');
  });

  it('超过上限淘汰最旧记录，不累积内存或无限占用标签页存储', () => {
    const { record, values } = setup();
    for (let i = 0; i < STARTUP_TRACE_LIMIT + 20; i++)
      record({ type: 'root-created', instance: String(i) });
    const entries = JSON.parse(values.get(STARTUP_TRACE_KEY)!);
    expect(entries).toHaveLength(STARTUP_TRACE_LIMIT);
    expect(entries[0].event.instance).toBe('20');
    expect(entries.at(-1).event.instance).toBe(String(STARTUP_TRACE_LIMIT + 19));
  });

  it('存储不可用明确报警，控制台记录仍在，异常不打断应用', () => {
    const { host, write, storageError } = setup();
    const record = createStartupTrace({
      ...host,
      storage: {
        getItem() {
          throw new Error('denied');
        },
        setItem: vi.fn(),
      },
    });
    expect(() => record({ type: 'hmr-full-reload' })).not.toThrow();
    expect(write).toHaveBeenCalledOnce();
    expect(storageError).toHaveBeenCalledOnce();
  });

  it('损坏的存储明确报警而不悄悄覆盖', () => {
    const { record, values, storageError } = setup();
    values.set(STARTUP_TRACE_KEY, '{invalid');
    record({ type: 'hmr-error' });
    expect(storageError).toHaveBeenCalledOnce();
    expect(values.get(STARTUP_TRACE_KEY)).toBe('{invalid');
  });

  it.each([
    ['/src/App.svelte?t=secret', 'root'],
    ['/src/app.css', 'styles'],
    ['/src/lib/paraglide/messages.js', 'i18n'],
    ['/src/lib/stores/appState.svelte.ts', 'navigation'],
    ['/src/lib/navigation/viewTransition.ts', 'navigation'],
    ['/private/project/Component.svelte?token=secret', 'other'],
  ])('热更新 %s 只保留安全类别 %s', (path, expected) => {
    expect(classifyStartupUpdate(path)).toBe(expected);
  });
});
