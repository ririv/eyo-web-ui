// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { agentUiHostContext } from '../../host.js';
import { ChatRenderItemType } from '../../model/index.js';
import ConversationTurnView from './ConversationTurnView.svelte';
import { provideConversationDisclosure } from './conversationDisclosure.svelte.js';
import { conversationFlowSections, lastConversationTurn } from './conversationTurns.js';

vi.mock('svelte/transition', async (importOriginal) => ({
  ...(await importOriginal<typeof import('svelte/transition')>()),
  slide: () => ({ duration: 0 }),
}));

const TurnWithDisclosure: typeof ConversationTurnView = (anchor, props) => {
  provideConversationDisclosure();
  return ConversationTurnView(anchor, props);
};

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => vi.unstubAllGlobals());

it('编辑提示不新增消息流间距，也不重新挂载回复', async () => {
  const turn = lastConversationTurn(
    conversationFlowSections([
      { type: ChatRenderItemType.UserMessage, turnId: 'one', data: { id: 'question', content: '问题' } },
      {
        type: ChatRenderItemType.AgentMessage,
        turnId: 'one',
        data: { id: 'reply', content: '回复', isStreaming: false, phase: 'final_answer' },
      },
    ]),
  )!;
  const editing = new SvelteMap([['isEditing', false]]);
  const host = document.body.appendChild(document.createElement('div'));
  const view = mount(TurnWithDisclosure, {
    target: host,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() }),
    props: {
      turn,
      threadId: 'history-edit',
      keepFooterVisible: false,
      runningStatus: null,
      onOpenThread: vi.fn(),
      onPreserveElementPosition: vi.fn(),
      get isEditing() {
        return editing.get('isEditing');
      },
    },
  });
  try {
    flushSync();
    const flow = host.querySelector('.chat-flow-section')!;
    const reply = flow.querySelector('.chat-agent-turn')!;
    const replySlot = flow.children[1]!;
    expect(replySlot.contains(reply)).toBe(true);
    expect(flow.children).toHaveLength(2);

    flushSync(() => editing.set('isEditing', true));
    const notice = flow.querySelector('[role="note"]')!;
    expect(replySlot.contains(notice)).toBe(true);
    expect(flow.children).toHaveLength(2);
    expect(flow.querySelector('.chat-agent-turn')).toBe(reply);

    flushSync(() => editing.set('isEditing', false));
    expect(flow.querySelector('[role="note"]')).toBeNull();
    expect(flow.children).toHaveLength(2);
    expect(flow.querySelector('.chat-agent-turn')).toBe(reply);
  } finally {
    await unmount(view);
    host.remove();
  }
});
