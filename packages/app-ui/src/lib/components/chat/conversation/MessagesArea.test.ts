// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync, mount, unmount, type Component, type ComponentProps } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { agentUiHostContext, ChatRenderItemType, provideConversationDisclosure } from '@ririv/agent-ui';
import { createSessionState } from '$lib/stores/sessionState';
import { mockPatchFromRenderItems } from '$lib/bridge/mock/fixtures';
import { createSteeringMessages } from '$lib/appServer/runtime/steering-messages';
import { upsertTurnItem } from '$lib/appServer/runtime/session-turns';
import * as m from '$lib/paraglide/messages.js';
import MessagesArea from './MessagesArea.svelte';

const MessagesWithDisclosure: Component<ComponentProps<typeof MessagesArea>> = (anchor, props) => {
  provideConversationDisclosure();
  return MessagesArea(anchor, props);
};

function mountMessages(
  overrides: Partial<ComponentProps<typeof MessagesArea>>,
  getTaskPanelHeight = () => 0,
) {
  const host = document.body.appendChild(document.createElement('div'));
  const session = createSessionState({
    threadId: 'messages-top-spacing', title: '布局测试', lastModified: '',
    parentThreadId: null, agentNickname: null, agentRole: null, canAcceptDirectInput: true,
  });
  const component = mount(MessagesWithDisclosure, {
    target: host,
    context: agentUiHostContext({
      openExternalUrl: vi.fn(),
      localFileUrl: vi.fn(),
    }),
    props: {
      sessions: {},
      interactionContentHeight: 0,
      runningStatus: null,
      pendingInitialScroll: false,
      followingLatest: false,
      isLoadingHistory: false,
      onScroll: vi.fn(),
      onPointerDown: vi.fn(),
      onKeyDown: vi.fn(),
      onTouchEnd: vi.fn(),
      onTouchMove: vi.fn(),
      onTouchStart: vi.fn(),
      onWheel: vi.fn(),
      onLoadHistory: vi.fn(),
      onRetryInitialHistory: vi.fn(),
      onOpenThread: vi.fn(),
      historyMessageEditMode: { type: 'idle' },
      queuedConversationTurns: [],
      activeQueuedSubmissionId: null,
      onManageQueuedConversationTurn: vi.fn(),
      onRemoveQueuedConversationTurn: vi.fn(),
      onSteerQueuedConversationTurn: vi.fn(),
      onPreserveElementPosition: vi.fn(),
      get extraTopSpace() { return getTaskPanelHeight(); },
      ...overrides,
      get session() { return overrides.session ?? session; },
      get steeringMessages() { return overrides.steeringMessages ?? []; },
    },
  });
  flushSync();
  return { host, component };
}

it('插队回执直接在正文呈现气泡，正式事件复用同一个 DOM 节点', async () => {
  const threadId = 'steering-transcript';
  const turnId = 'active';
  const initial = {
    ...createSessionState({
      threadId, title: '插队测试', lastModified: '', parentThreadId: null,
      agentNickname: null, agentRole: null, canAcceptDirectInput: true,
    }),
    agentTurnRunning: true,
    currentTurnId: turnId,
    turns: [{
      id: turnId, clientTurnId: null, rootTurnId: null, itemsView: 'full' as const, status: 'inProgress' as const,
      startedAt: 1, completedAt: null, durationMs: null, error: null,
      items: [{ type: 'userMessage' as const, id: 'initial', clientId: null, content: [] }],
    }],
  };
  const state = fromStore(writable<ComponentProps<typeof MessagesArea>['session']>(initial));
  const steering = createSteeringMessages();
  const input = [{ type: 'text' as const, text: '再检查这处', text_elements: [] }];
  const { host, component } = mountMessages({
    get session() { return state.current; },
    get steeringMessages() { return steering.forThread(threadId); },
  });
  try {
    const bubbles = () => [...host.querySelectorAll('[role="group"]')]
      .filter((node) => node.textContent?.trim() === '再检查这处');
    expect(bubbles()).toEqual([]);
    flushSync(() => steering.accept(threadId, turnId, 'client-id', input));
    expect(bubbles()).toHaveLength(1);
    const bubble = bubbles()[0];
    expect(bubble.closest('[data-reading-anchor="turn:active"]')).not.toBeNull();
    flushSync(() => {
      state.current = { ...initial, turns: upsertTurnItem(initial.turns, turnId, {
        type: 'userMessage', id: 'server-id', clientId: 'client-id', content: input,
      }) };
      steering.reconcile(state.current);
    });
    expect(bubbles()).toHaveLength(1);
    expect(bubbles()[0]).toBe(bubble);
  } finally {
    await unmount(component);
    host.remove();
  }
});

it.each([0, 40, 136])('顶部任务占位为 %s px 时仍保留含安全区的标题栏高度', async (extraTopSpace) => {
  const { host, component } = mountMessages({ extraTopSpace });
  try {
    const scrollRegion = host.querySelector('#messages-scroll-region');
    expect(scrollRegion?.getAttribute('style'))
      .toContain(`padding-top: calc(var(--app-header-height) + 1rem + ${extraTopSpace}px)`);
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('逐帧消费顶部面板留白，不再对正文叠加位移动画', async () => {
  const panelHeight = writable(0);
  const height = fromStore(panelHeight);
  const { host, component } = mountMessages({}, () => height.current);
  try {
    const scroll = host.querySelector<HTMLElement>('#messages-scroll-region')!;
    const flow = host.querySelector<HTMLElement>('.chat-message-flow')!;
    const flowAnimate = vi.fn();
    const scrollAnimate = vi.fn();
    flow.animate = flowAnimate;
    scroll.animate = scrollAnimate;
    scroll.scrollTop = 689;

    for (const reserve of [42, 172, 87, 0]) {
      flushSync(() => panelHeight.set(reserve));
      expect(scroll.getAttribute('style'))
        .toContain(`padding-top: calc(var(--app-header-height) + 1rem + ${reserve}px)`);
    }
    expect(scroll.scrollTop).toBe(689);
    expect(flowAnimate).not.toHaveBeenCalled();
    expect(scrollAnimate).not.toHaveBeenCalled();
  } finally {
    await unmount(component);
    host.remove();
  }
});

it.each([false, true])('只在跟随最后消息时标记键盘平移目标：%s', async (followingLatest) => {
  const { host, component } = mountMessages({ followingLatest });
  try {
    const region = host.querySelector('[data-keyboard-scroll]');
    expect(region?.hasAttribute('data-keyboard-follow')).toBe(followingLatest);
    expect(region?.querySelector('[data-keyboard-flow]')).not.toBeNull();
    expect(region?.closest('[data-keyboard-mask]')).toBe(host.querySelector('.messages-viewport'));
    expect(region?.querySelector('[data-ios-keyboard-inset]')).toBe(host.querySelector('.chat-flow-bottom-reserve'));
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('首次读取失败且没有正文时，重试位于空白态并重新读取首页', async () => {
  const onRetryInitialHistory = vi.fn().mockResolvedValue(undefined);
  const onLoadHistory = vi.fn();
  const { host, component } = mountMessages({
    historyFailure: 'initial', onRetryInitialHistory, onLoadHistory,
  });
  try {
    const state = host.querySelector('.chat-history-empty-failure');
    expect(state?.querySelector('[role="alert"]')?.textContent?.trim()).toBeTruthy();
    expect(state?.nextElementSibling?.classList.contains('chat-flow-bottom-reserve')).toBe(true);
    expect(host.querySelector('.chat-history-content')).toBeNull();
    const retry = state?.querySelector('button');
    expect(retry?.getAttribute('aria-label')).toBe(m.chat_retry_in_place());
    expect(retry?.textContent?.trim()).toBe('');
    retry?.click();
    expect(onRetryInitialHistory).toHaveBeenCalledOnce();
    expect(onLoadHistory).not.toHaveBeenCalled();
  } finally {
    await unmount(component);
    host.remove();
  }
});

it.each(['initial', 'pagination'] as const)('已有正文时保留消息并使用行内重试：%s', async (historyFailure) => {
  const session = createSessionState({
    threadId: 'cached-history', title: '历史测试', lastModified: '',
    parentThreadId: null, agentNickname: null, agentRole: null, canAcceptDirectInput: true,
  });
  const history = mockPatchFromRenderItems([{
    type: ChatRenderItemType.UserMessage,
    data: { id: 'cached-user-message', content: '有一条已加载的消息。' },
  }]);
  const onRetryInitialHistory = vi.fn().mockResolvedValue(undefined);
  const onLoadHistory = vi.fn();
  const { host, component } = mountMessages({
    session: { ...session, ...history }, historyFailure, onRetryInitialHistory, onLoadHistory,
  });
  try {
    expect(host.querySelector('.chat-history-empty-failure')).toBeNull();
    const historyContent = host.querySelector('.chat-history-content');
    expect(historyContent?.textContent).toContain('有一条已加载的消息。');
    historyContent?.querySelector('.retry-trigger')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onRetryInitialHistory).toHaveBeenCalledTimes(historyFailure === 'initial' ? 1 : 0);
    expect(onLoadHistory).toHaveBeenCalledTimes(historyFailure === 'pagination' ? 1 : 0);
  } finally {
    await unmount(component);
    host.remove();
  }
});
