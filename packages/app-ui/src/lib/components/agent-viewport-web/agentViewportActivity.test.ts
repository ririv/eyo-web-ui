import { describe, expect, it } from 'vitest';
import { updateViewportActivity } from './agentViewportActivity';

describe('副屏完成提醒', () => {
  it('首次进入空闲会话不伪造未读，运行完成后保留圆点', () => {
    const idle = { threadId: 'a', status: 'idle' } as const;
    expect(updateViewportActivity(idle, 'a', false, false).status).toBe('idle');
    const running = updateViewportActivity(idle, 'a', true, false);
    expect(running.status).toBe('running');
    const unread = updateViewportActivity(running, 'a', false, false);
    expect(unread.status).toBe('unread');
    expect(updateViewportActivity(unread, 'a', false, false).status).toBe('unread');
    expect(updateViewportActivity(unread, 'a', false, true).status).toBe('idle');
  });
  it('正在查看正文时完成不留未读，切换会话不串提醒', () => {
    const running = { threadId: 'a', status: 'running' } as const;
    expect(updateViewportActivity(running, 'a', false, true).status).toBe('idle');
    expect(updateViewportActivity(running, 'b', false, false).status).toBe('idle');
    expect(updateViewportActivity(running, 'b', true, false)).toEqual({
      threadId: 'b',
      status: 'running',
    });
  });
});
