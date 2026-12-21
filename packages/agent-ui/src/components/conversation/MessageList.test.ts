// @vitest-environment jsdom
import { flushSync, mount, tick, unmount, type Component, type ComponentProps } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { expect, it, vi } from 'vitest';
import { agentUiHostContext } from '../../host.js';
import { ChatRenderItemType, ExecStatus, type ChatRenderItem, type McpToolCall } from '../../model/index.js';
import MessageList from './MessageList.svelte';
import { provideConversationDisclosure } from './conversationDisclosure.svelte.js';

const ListWithDisclosure: Component<ComponentProps<typeof MessageList>> = (anchor, props) => {
  provideConversationDisclosure();
  return MessageList(anchor, props);
};

function reply(index: number, content = '回复'): ChatRenderItem[] {
  return [
    { type: ChatRenderItemType.UserMessage, turnId: `test-${index}`, data: { id: `user-${index}`, content: '问题' } },
    {
      type: ChatRenderItemType.AgentMessage,
      turnId: `test-${index}`,
      data: {
        id: `agent-${index}`,
        content,
        isStreaming: false,
        phase: 'final_answer',
        turnCompletedAtMs: 1_700_000_000_000,
        turnDurationMs: 5_000,
      },
    },
  ];
}

it('恢复时静态更新当前正文，只有恢复后的新增段落继续播放高度动画', async () => {
  function streaming(content: string): ChatRenderItem[] {
    return reply(1, content).map((item) => item.type === ChatRenderItemType.AgentMessage
      ? { ...item, data: { ...item.data, isStreaming: true } }
      : item);
  }
  const items = fromStore(writable(streaming('前台正文。')));
  const motion = fromStore(writable<'instant' | 'live'>('live'));
  const target = document.body.appendChild(document.createElement('div'));
  const view = mount(ListWithDisclosure, {
    target,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() }),
    props: {
      get items() { return items.current; },
      get updateMotion() { return motion.current; },
      threadId: 'test-thread', running: true, activeTurnId: 'test-1', runningStatus: null,
      onOpenThread: vi.fn(), onPreserveElementPosition: (_element, change) => change(),
    },
  });
  try {
    flushSync();
    const body = Array.from(target.querySelectorAll<HTMLElement>('.markdown-content'))
      .find((node) => node.textContent?.includes('前台正文。'))!;
    const viewport = body.parentElement!;
    vi.spyOn(body, 'getBoundingClientRect')
      .mockImplementation(() => new DOMRect(0, 0, 320, body.querySelectorAll('p').length * 24));
    vi.spyOn(viewport, 'getBoundingClientRect').mockImplementation(() => body.getBoundingClientRect());
    const animation = { onfinish: null, cancel: vi.fn() } as unknown as Animation;
    const animate = vi.spyOn(viewport, 'animate').mockReturnValue(animation);
    async function update(content: string) {
      flushSync(() => items.current = streaming(content));
      await tick();
      expect(body.isConnected).toBe(true);
      expect(body.textContent).toContain(content.split('\n\n').at(-1)!);
    }

    await update('前台正文。\n\n前台第二段。');
    expect(animate).toHaveBeenCalledOnce();
    flushSync(() => motion.current = 'instant');
    expect(animation.cancel).toHaveBeenCalledOnce();
    await update('前台正文。\n\n前台第二段。\n\n后台正文。');
    expect(body.textContent).toContain('后台正文。');
    flushSync(() => motion.current = 'live');
    await tick();
    expect(animate).toHaveBeenCalledOnce();

    await update('前台正文。\n\n前台第二段。\n\n后台正文。\n\n回前台的第一段。');
    expect(body.textContent).toContain('回前台的第一段。');
    expect(animate).toHaveBeenCalledTimes(2);
    expect(animate.mock.lastCall?.[0]).toMatchObject([{ height: '72px' }, { height: '96px' }]);
  } finally {
    await unmount(view);
    target.remove();
  }
});

it('更新当前会话设置时，已展开的搜索结果和图片不重新读取或折叠', async () => {
  const search: ChatRenderItem = {
    type: ChatRenderItemType.WebSearch,
    turnId: 'test-1',
    data: { id: 'search', actionType: 'search', detail: 'Vite', results: [], canReadCall: true },
  };
  const originalTurn = reply(1);
  const user = originalTurn[0]!;
  const answer = originalTurn[1]!;
  const viewed: ChatRenderItem = {
    type: ChatRenderItemType.ImageView,
    turnId: 'test-1',
    data: { id: 'view', path: '/view.png' },
  };
  const generated: ChatRenderItem = {
    type: ChatRenderItemType.ImageGeneration,
    turnId: 'test-1',
    data: {
      id: 'generated', status: 'completed', revisedPrompt: null,
      output: { type: 'file', fileId: 'image-file' }, savedPath: '/generated.png',
    },
  };
  const items = fromStore(writable<ChatRenderItem[]>([user, search, viewed, generated, answer]));
  const localFileUrl = vi.fn(async (path: string) => ({ url: `https://images.example${path}` }));
  const readWebSearchCall = vi.fn(async () => ({
    arguments: '{}',
    output: [{ type: 'input_text', text: JSON.stringify([{
      query: 'Vite',
      results: [{ title: 'Getting Started', url: 'https://vite.dev/guide/' }],
    }]) }],
    failed: false,
  }));
  const target = document.body.appendChild(document.createElement('div'));
  const view = mount(ListWithDisclosure, {
    target,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl, readWebSearchCall }),
    props: {
      get items() { return items.current; },
      threadId: 'test-thread', running: false, activeTurnId: null, runningStatus: null,
      onOpenThread: vi.fn(), onPreserveElementPosition: (_element, change) => change(),
    },
  });
  try {
    flushSync(() => target.querySelector<HTMLButtonElement>('.chat-turn-activity-disclosure')!.click());
    const row = () => [...target.querySelectorAll<HTMLButtonElement>('button.chat-agent-event-row')]
      .find((button) => button.textContent?.includes('Vite'));
    await vi.waitFor(() => expect(row()).toBeDefined());
    const header = row()!;
    flushSync(() => header.click());
    await vi.waitFor(() => expect(localFileUrl).toHaveBeenCalledTimes(2));
    const result = () => target.querySelector('a[href="https://vite.dev/guide/"]');
    const original = result();
    expect(original).not.toBeNull();

    // 权限发布会重新映射搜索事件，但调用和原始输出没有改变。
    const republished = () => [
      user,
      { ...search, data: { ...search.data } },
      { ...viewed, data: { ...viewed.data } },
      { ...generated, data: { ...generated.data } },
      answer,
    ];
    flushSync(() => items.current = republished());
    expect(row()).toBe(header);
    expect(header.getAttribute('aria-expanded')).toBe('true');
    expect(result()).toBe(original);

    // 切模型另外追加独立的提示，不应影响前一轮的工具。
    flushSync(() => items.current = [...republished(), {
      type: ChatRenderItemType.ModelSwitch,
      data: { id: 'model-switch', modelName: 'DeepSeek', icon: { type: 'image', src: '/provider.svg' } },
    }]);
    const decoration = target.querySelector<HTMLImageElement>('[role="status"] img[src="/provider.svg"]');
    expect(decoration?.draggable).toBe(false);
    expect(decoration?.closest('.notice-icon')?.getAttribute('aria-hidden')).toBe('true');
    const contentImage = target.querySelector<HTMLImageElement>('.selectable-content img');
    expect(contentImage).not.toBeNull();
    expect(contentImage?.closest('.notice-icon')).toBeNull();
    expect(row()).toBe(header);
    expect(result()).toBe(original);
    expect(readWebSearchCall).toHaveBeenCalledExactlyOnceWith('test-thread', 'search');
    expect(localFileUrl.mock.calls.map(([path]) => path).sort()).toEqual(['/generated.png', '/view.png']);
  } finally {
    await unmount(view);
    target.remove();
  }
});

it('正文文件链接携带所属会话，而网页仍由外链处理器打开', async () => {
  const openExternalUrl = vi.fn();
  const openMarkdownFileLink = vi.fn((_scope, href: string) => href === './报告.pdf');
  const target = document.body.appendChild(document.createElement('div'));
  const view = mount(ListWithDisclosure, {
    target,
    context: agentUiHostContext({ openExternalUrl, localFileUrl: vi.fn(), openMarkdownFileLink }),
    props: {
      items: reply(1, '[报告](./报告.pdf) · [网页](https://example.test/)'),
      threadId: 'source-thread', running: false, activeTurnId: null, runningStatus: null,
      onOpenThread: vi.fn(), onPreserveElementPosition: vi.fn(),
    },
  });
  try {
    await vi.waitFor(() => expect(target.querySelectorAll('a')).toHaveLength(2));
    const [file, web] = target.querySelectorAll('a');
    file!.click();
    expect(openMarkdownFileLink).toHaveBeenLastCalledWith({ threadId: 'source-thread' }, './报告.pdf');
    expect(openExternalUrl).not.toHaveBeenCalled();
    web!.click();
    expect(openExternalUrl).toHaveBeenCalledExactlyOnceWith('https://example.test/');
  } finally {
    await unmount(view);
    target.remove();
  }
});

it('MCP 进度和完成状态更新时复用同一张服务图标，切环境才重新加载', async () => {
  const picture = 'data:image/png;base64,aWNvbg==';
  const tool = fromStore(writable<McpToolCall>({
    id: 'call-1', server: 'docs', environmentId: 'remote', tool: 'lookup',
    arguments: { query: 'fibonacci' }, state: { type: 'running', progressMessage: null },
  }));
  const loadMcpToolIcon = vi.fn(async () => picture);
  const target = document.body.appendChild(document.createElement('div'));
  const view = mount(ListWithDisclosure, {
    target,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn(), loadMcpToolIcon }),
    props: {
      get items() { return [{ type: ChatRenderItemType.McpToolCall, data: tool.current }]; },
      threadId: 'test-thread', running: true, activeTurnId: null, runningStatus: null,
      onOpenThread: vi.fn(), onPreserveElementPosition: vi.fn(),
    },
  });
  try {
    const image = () => target.querySelector('.agent-event-row-leading-icon img');
    await vi.waitFor(() => {
      expect(image()?.getAttribute('src')).toBe(picture);
    });
    const original = image();
    for (const progressMessage of ['读取文件', '整理结果']) {
      flushSync(() => tool.current = {
        ...tool.current, state: { type: 'running', progressMessage },
      });
      expect(image()).toBe(original);
    }
    flushSync(() => tool.current = {
      ...tool.current, state: { type: 'completed', result: { content: [], structuredContent: null }, durationMs: 900 },
    });
    expect(image()).toBe(original);
    expect(loadMcpToolIcon).toHaveBeenCalledExactlyOnceWith(
      { threadId: 'test-thread' }, { name: 'docs', environmentId: 'remote' },
    );
    expect(target.querySelector('.agent-event-row-chevron')).not.toBeNull();

    flushSync(() => tool.current = { ...tool.current, environmentId: 'other' });
    expect(image()).toBeNull();
    await vi.waitFor(() => expect(image()?.getAttribute('src')).toBe(picture));
    expect(loadMcpToolIcon).toHaveBeenLastCalledWith(
      { threadId: 'test-thread' }, { name: 'docs', environmentId: 'other' },
    );
  } finally {
    await unmount(view);
    target.remove();
  }
});

it('有提问但还没有正文的轮次，收到工具仍复用原来的运行提示', async () => {
  const items = fromStore(writable([...reply(1), reply(2)[0]!]));
  const target = document.body.appendChild(document.createElement('div'));
  const view = mount(ListWithDisclosure, {
    target,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() }),
    props: {
      get items() { return items.current; },
      threadId: 'running-indicator',
      running: true,
      activeTurnId: 'test-2',
      runningStatus: { type: 'processing', title: null },
      onOpenThread: vi.fn(),
      onPreserveElementPosition: vi.fn(),
    },
  });
  const indicator = () => target.querySelector('.chat-agent-turn-footer-slot [role="status"]');
  const command = (id: string): ChatRenderItem => ({
    type: ChatRenderItemType.Exec, turnId: 'test-2',
    data: { id, command: 'ls', commandActions: [], status: ExecStatus.Running, output: '', exitCode: null, durationMs: null },
  });
  try {
    flushSync();
    const firstIndicator = indicator();
    const section = firstIndicator?.closest('.chat-flow-section');
    expect(section?.getAttribute('data-reading-anchor')).toBe('turn:test-2');
    expect(section?.classList.contains('chat-flow-section-status-only')).toBe(false);
    expect(section?.querySelector('.chat-agent-turn-running-spacer')).not.toBeNull();

    flushSync(() => items.current = [...items.current, command('command1')]);
    expect(indicator()).toBe(firstIndicator);
    expect(section?.getAttribute('data-reading-anchor')).toBe('turn:test-2');
    expect(section?.classList.contains('chat-flow-section-status-only')).toBe(false);
    const spacer = section?.querySelector('.chat-agent-turn-running-spacer');
    expect(spacer).not.toBeNull();

    flushSync(() => items.current = [...items.current, command('command2')]);
    expect(indicator()).toBe(firstIndicator);
    expect(section?.querySelector('.chat-agent-turn-running-spacer')).toBe(spacer);
  } finally {
    await unmount(view);
    target.remove();
  }
});

it('继续生成但尚无新内容时借用上一轮复制位置，停止空轮次后恢复旧复制栏', async () => {
  const active = fromStore(writable<string | null>(null));
  const items = fromStore(writable<ChatRenderItem[]>(reply(1)));
  const host = document.body.appendChild(document.createElement('div'));
  const view = mount(ListWithDisclosure, {
    target: host,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() }),
    props: {
      get items() { return items.current; },
      threadId: 'continue-in-place',
      get running() { return active.current !== null; },
      get activeTurnId() { return active.current; },
      get runningStatus() { return active.current ? { type: 'processing' as const, title: null } : null; },
      onOpenThread: vi.fn(),
      onPreserveElementPosition: vi.fn(),
    },
  });
  try {
    flushSync();
    const slots = () => [...host.querySelectorAll('.chat-agent-turn-footer-slot')];
    const oldSlot = slots()[0]!;
    expect(oldSlot.querySelector('copy-button')).not.toBeNull();

    flushSync(() => active.current = 'test-2');
    expect(slots()).toEqual([oldSlot]);
    expect(oldSlot.querySelector('[role="status"]')).not.toBeNull();
    expect(host.querySelector('[data-reading-anchor="turn:test-2"]')).toBeNull();

    flushSync(() => active.current = null);
    expect(slots()).toEqual([oldSlot]);
    expect(oldSlot.querySelector('copy-button')).not.toBeNull();

    flushSync(() => active.current = 'test-3');
    flushSync(() => items.current = [...items.current, {
      type: ChatRenderItemType.AgentMessage,
      turnId: 'test-3',
      data: { id: 'new-text', content: '继续后的正文', isStreaming: true, phase: 'commentary' },
    }]);
    const newTurn = host.querySelector('[data-reading-anchor="turn:test-3"]')!;
    expect(newTurn.querySelector('.chat-agent-turn-footer-slot [role="status"]')).not.toBeNull();
    expect(oldSlot.querySelector('copy-button')).not.toBeNull();
  } finally {
    await unmount(view);
    host.remove();
  }
});

it('停止回复时复制和用时使用原来的运行槽，不额外插入一行', async () => {
  const running = fromStore(writable(true));
  const target = document.body.appendChild(document.createElement('div'));
  const view = mount(ListWithDisclosure, {
    target,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() }),
    props: {
      items: reply(1),
      threadId: 'running-to-footer',
      get running() { return running.current; },
      get activeTurnId() { return running.current ? 'test-1' : null; },
      get runningStatus() { return running.current ? { type: 'processing' as const, title: null } : null; },
      onOpenThread: vi.fn(),
      onPreserveElementPosition: vi.fn(),
    },
  });
  try {
    flushSync();
    const slot = target.querySelector('.chat-agent-turn-footer-slot')!;
    expect(slot.querySelector('[role="status"]')).not.toBeNull();
    expect(slot.querySelector('copy-button')).toBeNull();

    flushSync(() => running.current = false);
    expect([...target.querySelectorAll('.chat-agent-turn-footer-slot')]).toEqual([slot]);
    expect(slot.querySelector('copy-button')).not.toBeNull();
    expect(slot.querySelector('time')).not.toBeNull();
  } finally {
    await unmount(view);
    target.remove();
  }
});

it.each(['prompt', 'blank-reply', 'empty'] as const)('没有正文就停止时，底栏收起且不生成复制按钮（%s）', async (shape) => {
  const running = fromStore(writable(true));
  const items = shape === 'empty' ? [] : reply(1);
  if (shape === 'prompt') items.pop();
  const lastItem = items.at(-1);
  if (shape === 'blank-reply' && lastItem?.type === ChatRenderItemType.AgentMessage) lastItem.data.content = ' \n';
  const host = document.body.appendChild(document.createElement('div'));
  const view = mount(ListWithDisclosure, {
    target: host,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() }),
    props: {
      items,
      threadId: 'stop-before-reply',
      get running() { return running.current; },
      get activeTurnId() { return running.current ? 'test-1' : null; },
      get runningStatus() { return running.current ? { type: 'processing' as const, title: null } : null; },
      onOpenThread: vi.fn(),
      onPreserveElementPosition: vi.fn(),
    },
  });
  const stubAnimate = Element.prototype.animate;
  const footerAnimations: Animation[] = [];
  const animate = vi.spyOn(Element.prototype, 'animate').mockImplementation(function (this: Element, ...args) {
    const animation = stubAnimate.apply(this, args);
    if (this.matches('.chat-agent-turn-footer')) footerAnimations.push(animation);
    return animation;
  });
  try {
    flushSync();
    const turn = host.querySelector('[data-reading-anchor="turn:test-1"]')!;
    const footer = host.querySelector('.chat-agent-turn-footer')!;
    const finish = (animation: Animation) => animation.onfinish?.call(animation, new Event('finish') as AnimationPlaybackEvent);
    // 驱动 Svelte 的 Web Animations 完成事件，不用等待模拟的墙钟时间。
    for (const animation of footerAnimations) finish(animation);
    footerAnimations.length = 0;
    flushSync(() => running.current = false);

    expect(footer.isConnected).toBe(true);
    expect(footerAnimations).toHaveLength(1);
    for (const animation of footerAnimations) finish(animation);
    expect(footer.isConnected).toBe(false);
    expect(host.querySelector('.chat-agent-turn-footer-slot copy-button')).toBeNull();
    expect(host.querySelector('[data-reading-anchor="turn:test-1"]')).toBe(turn);
  } finally {
    animate.mockRestore();
    await unmount(view);
    host.remove();
  }
});

it('从有历史且正在运行的主会话进入子 Agent，当帧卸载主会话的消息和底栏', async () => {
  const parentItems: ChatRenderItem[] = [
    ...reply(1),
    { type: ChatRenderItemType.ModelSwitch, data: { id: 'parent-model', modelName: '父会话模型', icon: null } },
    { type: ChatRenderItemType.UserMessage, turnId: 'test-2', data: { id: 'parent-user', content: '主会话问题' } },
  ];
  const childItems = reply(3);
  const thread = fromStore(writable<'parent' | 'child'>('parent'));
  const host = document.body.appendChild(document.createElement('div'));
  const view = mount(ListWithDisclosure, {
    target: host,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() }),
    props: {
      get threadId() { return thread.current; },
      get items() { return thread.current === 'parent' ? parentItems : childItems; },
      get running() { return thread.current === 'parent'; },
      get activeTurnId() { return thread.current === 'parent' ? 'test-2' : null; },
      get runningStatus() { return thread.current === 'parent' ? { type: 'processing' as const, title: null } : null; },
      onOpenThread: vi.fn(),
      onPreserveElementPosition: vi.fn(),
    },
  });
  try {
    const anchors = () => [...host.querySelectorAll('[data-reading-anchor]')].map((row) =>
      row.getAttribute('data-reading-anchor'),
    );
    const runningRow = () => host.querySelector('.chat-agent-turn-footer-slot [role="status"]');
    flushSync();
    const parentList = host.querySelector('.chat-flow-sections')!;
    expect(anchors()).toEqual(['turn:test-1', 'standalone:model_switch:parent-model', 'turn:test-2']);
    expect(runningRow()).not.toBeNull();

    flushSync(() => thread.current = 'child');
    expect(anchors()).toEqual(['turn:test-3']);
    expect(runningRow()).toBeNull();
    expect(parentList.isConnected).toBe(false);

    flushSync(() => thread.current = 'parent');
    expect(anchors()).toEqual(['turn:test-1', 'standalone:model_switch:parent-model', 'turn:test-2']);
    expect(runningRow()).not.toBeNull();
  } finally {
    await unmount(view);
    host.remove();
  }
});

it('最新回复常驻操作行，下一轮回复完成后旧回复的复制和时间一起改为按需显示', async () => {
  const items = writable(reply(1));
  const state = fromStore(items);
  const host = document.body.appendChild(document.createElement('div'));
  const view = mount(ListWithDisclosure, {
    target: host,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() }),
    props: {
      get items() {
        return state.current;
      },
      threadId: 'reply-footer',
      running: false,
      activeTurnId: null,
      runningStatus: null,
      onOpenThread: vi.fn(),
      onPreserveElementPosition: vi.fn(),
    },
  });
  try {
    const rows = () => [...host.querySelectorAll('.chat-agent-turn-footer-controls')];
    const hidesUntilHover = (row: Element) => row.classList.contains('can-hover:opacity-0');
    flushSync();
    expect(rows().map(hidesUntilHover)).toEqual([false]);

    flushSync(() => items.update((entries) => [...entries, ...reply(2)]));
    expect(rows().map(hidesUntilHover)).toEqual([true, false]);
    for (const row of rows()) {
      expect(row.querySelector('copy-button')).not.toBeNull();
      expect(row.querySelector('time')).not.toBeNull();
    }
  } finally {
    await unmount(view);
    host.remove();
  }
});
