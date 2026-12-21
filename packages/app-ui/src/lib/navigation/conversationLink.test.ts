import { describe, expect, it, vi } from 'vitest';
import { formatAppRoute, parseAppRoute } from './appRoute';
import { connectConversationLinks } from './conversationLink';
import { formatConversationDeepLink, parseConversationDeepLink } from './conversationDeepLink';
import appLink from '../../../app-link.json';

const prefix = `${appLink.scheme}://threads/`;

describe('会话链接', () => {
  it('深度链接只携带会话 ID，应用内部路由可独立往返', () => {
    const route = { type: 'conversation', threadId: 'a/b#中' } as const;
    const href = formatConversationDeepLink(route.threadId);
    expect(href).toBe(`${prefix}a%2Fb%23%E4%B8%AD`);
    expect(parseConversationDeepLink(href)).toBe(route.threadId);
    expect(parseAppRoute(formatAppRoute(route))).toEqual(route);
    expect(parseAppRoute(formatAppRoute({ type: 'chat' }))).toEqual({ type: 'chat' });
  });

  it('拒绝其它协议、路由、无效编码和附带选项的深度链接', () => {
    for (const link of [
      'https://threads/thread-1',
      `${appLink.scheme}://settings/thread-1`,
      prefix, `${prefix}a/b`, `${prefix}%FF`, `${prefix}a?run=1`, `${prefix}a#b`,
    ]) expect(parseConversationDeepLink(link)).toBeNull();
  });

  it('冷启动按链接打开指定会话，重复导航事件不重载', async () => {
    let notify = () => {};
    let hash = '#/chat/thread-1';
    const open = vi.fn<(threadId: string) => Promise<void>>().mockResolvedValue(undefined);
    const links = connectConversationLinks({
      readHash: () => hash,
      listen: (listener) => {
        notify = listener;
        return () => {};
      },
      open,
      onError: vi.fn(),
    });
    expect(await links.ready).toBe('opened');
    notify();
    expect(open).toHaveBeenCalledExactlyOnceWith('thread-1');
    hash = '#/chat/thread-2';
    notify();
    expect(open).toHaveBeenLastCalledWith('thread-2');
    links.destroy();
  });

  it('打开已失效的链接只报告该目标的错误', async () => {
    const error = new Error('会话不存在');
    const open = vi.fn().mockRejectedValue(error);
    const onError = vi.fn();
    const links = connectConversationLinks({
      readHash: () => '#/chat/deleted',
      listen: () => () => {},
      open,
      onError,
    });
    expect(await links.ready).toBe('failed');
    expect(open).toHaveBeenCalledExactlyOnceWith('deleted');
    expect(onError).toHaveBeenCalledExactlyOnceWith('deleted', error, true);
    links.destroy();
  });
});
