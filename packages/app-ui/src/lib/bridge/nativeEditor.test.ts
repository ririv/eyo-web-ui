import { describe, expect, it, vi } from 'vitest';
const call = vi.hoisted(() => vi.fn());
vi.mock('$lib/appServer/runtime/dispatcher', () => ({ callNativeUiHost: call }));
import {
  applyNativeEditorNotification,
  editorRpc,
  nativeEditorHost,
  subscribeNativeEditor,
  nativeControlActions,
  serializeNativePresentation,
  type NativeComposerPresentation,
} from './nativeEditor.svelte';

describe('原生编辑器宿主协议', () => {
  it('只消费宿主明确声明的能力', () => {
    expect(nativeEditorHost.available).toBe(false);
    applyNativeEditorNotification('host/nativeEditorAvailable', {
      available: true,
      floatingChat: true,
    });
    expect(nativeEditorHost.available).toBe(true);
    applyNativeEditorNotification('host/nativeEditorAvailable', {
      available: false,
      floatingChat: false,
    });
    expect(nativeEditorHost.available).toBe(false);
  });

  it('只把快照交给仍然挂载的实例', () => {
    const a = vi.fn();
    const b = vi.fn();
    const closeA = subscribeNativeEditor('a', a);
    const closeB = subscribeNativeEditor('b', b);
    applyNativeEditorNotification('host/nativeEditorChanged', { editorId: 'a' });
    expect(a).toHaveBeenCalledOnce();
    expect(b).not.toHaveBeenCalled();
    closeA();
    applyNativeEditorNotification('host/nativeEditorChanged', { editorId: 'a' });
    expect(a).toHaveBeenCalledOnce();
    closeB();
  });

  it('平台编辑动作直接使用协商后的宿主通道', async () => {
    call.mockResolvedValueOnce({});
    await editorRpc({ action: 'read', editorId: 'editor' });
    expect(call).toHaveBeenCalledWith('i-platform/editor', { action: 'read', editorId: 'editor' });
  });

  it('原生控件只携带数据，动作仍由当前客户端绑定处理', () => {
    const run = vi.fn();
    const open = vi.fn();
    const presentation: NativeComposerPresentation = {
      variant: 'main',
      shape: 'card',
      busy: false,
      controls: [
        {
          type: 'menu',
          id: 'model',
          label: '模型',
          onOpen: open,
          items: [{ type: 'action', id: 'select', label: '测试模型', run }],
        },
      ],
      primary: {
        empty: null,
        filled: { type: 'action', id: 'send', label: '发送', run },
        secondary: null,
      },
    };
    const actions = nativeControlActions(presentation);
    actions.get('open:model')?.();
    actions.get('select')?.();
    expect(open).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledOnce();
    expect(JSON.stringify(serializeNativePresentation(presentation))).not.toMatch(/run|onOpen/);
    expect(actions.has('不存在的旧动作')).toBe(false);
  });
});
