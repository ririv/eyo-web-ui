import { MockAction } from '$lib/bridge/mock/actions';
import { MOCK_PRIMARY_THREAD_ID } from '$lib/bridge/mock/fixtures/threadIds';
import type { BridgeClient } from '$lib/appServer';
import { appView } from '$lib/stores/appState.svelte';
import { allowsDirectInput } from '$lib/subagents/directInput';
import { mockStartupPreview } from '../mockStartupPreview.svelte';
import type { MockComposerFailure } from '$lib/bridge/mock/threads/composerFeedback';

type Preview =
  | { type: 'send'; threadId: string }
  | { type: 'interaction'; threadId: string; requestId: string }
  | { type: 'composer'; threadId: string; failure: MockComposerFailure };

let preview = $state.raw<Preview | null>(null);
let previewSequence = 0;

export const mockChatFailure = {
  get current() { return preview; },
  clear(current: Preview) {
    if (preview === current) preview = null;
  },
};

export async function openMockComposerFailure(bridge: BridgeClient, failure: MockComposerFailure) {
  const sequence = ++previewSequence;
  preview = null;
  const { threadId } = await bridge.rpc<{ threadId: string }>('i-mock/composer/prepare-failure', { failure });
  if (sequence !== previewSequence) return;
  mockStartupPreview.setMode('idle');
  appView.switchToChat();
  await bridge.openSession(threadId);
  if (sequence === previewSequence && bridge.navigation.activeThreadId === threadId) {
    preview = { type: 'composer', threadId, failure };
  }
}

export async function showMockChatFailure(bridge: BridgeClient, type: 'send' | 'interaction' | 'history') {
  const sequence = ++previewSequence;
  mockStartupPreview.setMode('idle');
  appView.switchToChat();
  preview = null;
  if (type === 'history') {
    const { threadId } = await bridge.rpc<{ threadId: string }>(
      'i-mock/history/create-initial-failure',
    );
    try {
      await bridge.openSession(threadId);
    } catch (error) {
      if (bridge.initialHistoryStatus(threadId) !== 'failed') throw error;
    }
    return;
  }
  const state = bridge.getSessionSnapshot();
  let threadId = bridge.navigation.activeThreadId ?? MOCK_PRIMARY_THREAD_ID;
  const session = state?.[threadId];
  if (!session || (type === 'send' && (!allowsDirectInput(session.sessionItem) ||
    session.pendingInteractions.length > 0))) {
    // 发送预览需要可见的输入栏；不消费当前会话的原请求。
    threadId = (await bridge.threadStart({})).thread.id;
  } else if (bridge.navigation.activeThreadId !== threadId) {
    await bridge.openSession(threadId);
  }
  if (sequence !== previewSequence) return;

  switch (type) {
    case 'send':
      preview = { type, threadId };
      return;
    case 'interaction': {
      bridge.debugTrigger(MockAction.UserInput, { placement: 'next' });
      const request = bridge.getSessionSnapshot()?.[threadId]?.pendingInteractions[0];
      if (request?.type !== 'userInput') throw new Error('Mock 询问卡片未进入队首');
      preview = { type, threadId, requestId: request.value.id };
      return;
    }
  }
}
