import { describe, expect, it, vi } from 'vitest';
import type { ViteDevServer } from 'vite';
import { createStartupTraceRelay, STARTUP_TRACE_PAGE_LIMIT, startupTraceRelay } from './startupTraceRelay';
import {
  parseStartupTraceSnapshot, STARTUP_TRACE_LIMIT, STARTUP_TRACE_RELAY_EVENT, STARTUP_TRACE_RELAY_PATH,
  STARTUP_TRACE_RELAY_REQUEST, STARTUP_TRACE_RELAY_READY,
} from '../src/lib/startup/startupTraceProtocol';

function snapshot(pageStartedAt = 123) {
  return {
    pageStartedAt,
    entries: [{ at: '2026-11-19T08:41:00.000Z', pageStartedAt,
      event: { type: 'root-created', instance: `${pageStartedAt}:10` } }],
  };
}

describe('开发态启动日志同步', () => {
  it('只保留字段白名单，不转存前端额外传入的敏感内容', () => {
    const input = snapshot();
    const result = parseStartupTraceSnapshot({ ...input, content: 'secret', entries: [
      { ...input.entries[0], url: 'secret', event: { ...input.entries[0].event, text: 'secret' } },
    ] });
    expect(result).toEqual(input);
    expect(JSON.stringify(result)).not.toContain('secret');
  });

  it('记录和页面均有上限，重发替换快照而不累积重复记录', () => {
    const relay = createStartupTraceRelay();
    for (let i = 0; i <= STARTUP_TRACE_PAGE_LIMIT; i++) relay.receive(snapshot(i));
    expect(relay.read()).toHaveLength(STARTUP_TRACE_PAGE_LIMIT);
    expect(relay.read()[0].pageStartedAt).toBe(1);
    relay.receive(snapshot(1));
    expect(relay.read()).toHaveLength(STARTUP_TRACE_PAGE_LIMIT);
    expect(relay.read().at(-1)).toEqual(snapshot(1));
    expect(() => relay.receive({ ...snapshot(), entries: Array(STARTUP_TRACE_LIMIT + 1).fill(snapshot().entries[0]) }))
      .toThrow('数量无效');
    expect(relay.read()).toHaveLength(STARTUP_TRACE_PAGE_LIMIT);
  });

  it('拒绝未知事件、非法类别和非诊断标识，不把任意文本当日志转发', () => {
    for (const event of [
      { type: 'arbitrary-text', text: 'secret' },
      { type: 'root-created', instance: '/private/path' },
      { type: 'visibility', state: 'account-token' },
    ]) expect(() => parseStartupTraceSnapshot({ ...snapshot(), entries: [{ ...snapshot().entries[0], event }] }))
      .toThrow();
  });

  it('开发服务通过现有 WebSocket 接收，HTTP 只允许本机无跨站来源读取', () => {
    const on = vi.fn();
    const use = vi.fn();
    const warn = vi.fn();
    const server = { ws: { on }, middlewares: { use }, config: { logger: { warn } } } as unknown as ViteDevServer;
    const plugin = startupTraceRelay();
    expect(plugin.apply).toBe('serve');
    if (typeof plugin.configureServer !== 'function') throw new Error('缺少开发服务入口');
    plugin.configureServer(server);
    expect(on.mock.calls[0][0]).toBe(STARTUP_TRACE_RELAY_EVENT);
    on.mock.calls[0][1](snapshot());
    expect(on.mock.calls[1][0]).toBe(STARTUP_TRACE_RELAY_REQUEST);
    const send = vi.fn();
    on.mock.calls[1][1](undefined, { send });
    expect(send).toHaveBeenCalledExactlyOnceWith(STARTUP_TRACE_RELAY_READY);
    expect(use.mock.calls[0][0]).toBe(STARTUP_TRACE_RELAY_PATH);
    const handler = use.mock.calls[0][1];
    const response = () => ({ statusCode: 200, setHeader: vi.fn(), end: vi.fn() });
    const local = response();
    handler({ socket: { remoteAddress: '127.0.0.1' }, headers: {}, method: 'GET' }, local);
    expect(JSON.parse(local.end.mock.calls[0][0])).toEqual({ pages: [snapshot()] });
    for (const [remoteAddress, headers] of [
      ['192.168.1.2', {}],
      ['127.0.0.1', { origin: 'https://example.invalid' }],
      ['::1', { 'sec-fetch-site': 'cross-site' }],
    ] as const) {
      const rejected = response();
      handler({ socket: { remoteAddress }, headers, method: 'GET' }, rejected);
      expect(rejected.statusCode).toBe(403);
    }
    const rejected = response();
    handler({ socket: { remoteAddress: '::1' }, headers: {}, method: 'POST' }, rejected);
    expect(rejected.statusCode).toBe(405);
    on.mock.calls[0][1]({ entries: 'secret' });
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0][0]).not.toContain('secret');
  });
});
