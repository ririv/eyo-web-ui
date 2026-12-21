// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import { createMockSession } from '$lib/bridge/mock/fixtures/session';
import { applyNativeEditorNotification } from '$lib/bridge/nativeEditor.svelte';
import NativeAgentViewportComposer from './NativeAgentViewportComposer.svelte';

const native = vi.hoisted(() => ({ call: vi.fn(), error: vi.fn() }));
vi.mock('$lib/bridge/nativeEditor.svelte', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  editorRpc: (params: unknown) => native.call('i-platform/editor', params),
}));
vi.mock('$lib/stores/sharedMessageStore.svelte', () => ({
  sharedMessageStore: { error: native.error },
}));
vi.mock('$lib/bridge/nativeTheme', () => ({
  observeNativePalette: (changed: (palette: Record<string, number>) => void) => {
    changed({
      text: 0,
      muted: 0,
      secondary: 0,
      surface: 0,
      glass: 0,
      border: 0,
      borderPopover: 0,
      accent: 0,
      accentText: 0,
    });
    return () => {};
  },
}));
let component: ReturnType<typeof mount> | undefined;
let editorId = '';
beforeEach(() => {
  editorId = '';
  native.call.mockImplementation(async (_method, params) => {
    if (params.action === 'open') {
      editorId = params.editorId;
      return snapshot('草稿');
    }
    if (params.action === 'begin') return { ...snapshot('权威快照'), submissionId: 7 };
    return {};
  });
});
afterEach(async () => {
  if (component) await unmount(component);
  component = undefined;
  document.body.replaceChildren();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});
function snapshot(text: string) {
  return {
    type: 'snapshot',
    editorId,
    revision: 1,
    content: { text, mentions: [] },
    selectionStart: 0,
    selectionEnd: 0,
    height: 48,
    focused: false,
  };
}
function render(running = false) {
  const session = createMockSession(
    'native-thread',
    '原生副屏',
    '2026-01-01T00:00:00Z',
    [],
    undefined,
    { type: 'root' },
    { type: 'none' },
  );
  session.agentTurnRunning = running;
  session.currentTurnId = running ? 'turn' : null;
  const state = writable('');
  const value = fromStore(state);
  const bridge = {
    submitConversationTurn: vi.fn().mockResolvedValue(null),
    turnInterrupt: vi.fn().mockResolvedValue(null),
  };
  component = mount(NativeAgentViewportComposer, {
    target: document.body,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    props: {
      threadId: 'native-thread',
      session,
      get value() {
        return value.current;
      },
      onValueChange: state.set,
    },
  });
  flushSync();
  return { bridge, state };
}
async function action(actionId: string) {
  await vi.waitFor(() => expect(editorId).not.toBe(''));
  await Promise.resolve();
  flushSync();
  applyNativeEditorNotification('host/nativeEditorChanged', { type: 'action', editorId, actionId });
}

it('正式连接器只创建原生嵌入编辑器，不产生 Web 输入或占位', async () => {
  render();
  await vi.waitFor(() =>
    expect(native.call).toHaveBeenCalledWith(
      'i-platform/editor',
      expect.objectContaining({
        action: 'open',
        presentation: expect.objectContaining({ shape: 'embedded', variant: 'compact' }),
      }),
    ),
  );
  expect(document.querySelector('textarea')).toBeNull();
  expect(document.querySelector('[data-native-composer]')).toBeNull();
});
it('发送使用原生权威快照，接受后完成对应事务', async () => {
  const { bridge } = render();
  await action('send');
  await vi.waitFor(() =>
    expect(bridge.submitConversationTurn).toHaveBeenCalledWith({
      threadId: 'native-thread',
      mode: 'chat',
      clientUserMessageId: expect.any(String),
      input: [{ type: 'text', text: '权威快照' }],
    }),
  );
  await vi.waitFor(() =>
    expect(native.call).toHaveBeenCalledWith('i-platform/editor', {
      action: 'finish',
      submissionId: 7,
      accepted: true,
    }),
  );
});
it('发送失败回执不接受，不自行清空草稿', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { bridge, state } = render();
  bridge.submitConversationTurn.mockRejectedValueOnce(new Error('发送失败'));
  await action('send');
  await vi.waitFor(() =>
    expect(native.call).toHaveBeenCalledWith('i-platform/editor', {
      action: 'finish',
      submissionId: 7,
      accepted: false,
    }),
  );
  expect(fromStore(state).current).toBe('草稿');
});
it('运行中空输入的停止仍调用原会话的中断接口', async () => {
  const { bridge, state } = render(true);
  await vi.waitFor(() => expect(editorId).not.toBe(''));
  await Promise.resolve();
  state.set('');
  flushSync();
  await action('stop');
  await vi.waitFor(() =>
    expect(bridge.turnInterrupt).toHaveBeenCalledWith('native-thread', 'turn'),
  );
  expect(bridge.submitConversationTurn).not.toHaveBeenCalled();
});
