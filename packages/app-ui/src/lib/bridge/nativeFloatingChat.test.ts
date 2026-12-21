import { describe, expect, it, vi } from 'vitest';
const call = vi.hoisted(() => vi.fn());
vi.mock('$lib/appServer/runtime/dispatcher', () => ({ callNativeUiHost: call }));
import {
  applyFloatingChatEvent,
  subscribeFloatingChat,
  floatingChatRpc,
} from './nativeFloatingChat';
describe('原生浮窗通道', () => {
  it('只交给当前仍然存在的浮窗实例，不向其它会话发送操作', () => {
    const a = vi.fn(),
      b = vi.fn();
    const offA = subscribeFloatingChat('a', a),
      offB = subscribeFloatingChat('b', b);
    applyFloatingChatEvent({ surfaceId: 'a', type: 'panel', requestId: 1, panel: 'icon' });
    expect(a).toHaveBeenCalledOnce();
    expect(b).not.toHaveBeenCalled();
    offA();
    applyFloatingChatEvent({ surfaceId: 'a', type: 'returnChat' });
    expect(a).toHaveBeenCalledOnce();
    offB();
  });
  it('Mock 会话与真实会话都通过原生能力端口布局，不创建额外引擎', async () => {
    call.mockResolvedValueOnce({});
    await floatingChatRpc({ action: 'hide', surfaceId: 'a' });
    expect(call).toHaveBeenCalledWith('i-platform/floatingChat', {
      action: 'hide',
      surfaceId: 'a',
    });
  });
});
