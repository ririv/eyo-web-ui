// @vitest-environment jsdom
import { mount, tick, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { expect, it, vi } from 'vitest';
import { agentUiHostContext } from '../../host.js';
import { ChatRenderItemType, ExecStatus } from '../../model/index.js';
import chatTypography from '../../styles/chat-typography.css?raw';
import { agentTurnContentLayout, type AgentTurn } from '../conversation/conversationTurns.js';
import AgentTurnContent from './AgentTurnContent.svelte';
import type { AgentTurnRunningStatus } from './agentTurnRunningStatus.js';

vi.mock('../conversation/conversationDisclosure.svelte.js', async () => {
  const { SvelteSet } = await import('svelte/reactivity');
  return { conversationDisclosure: () => new SvelteSet<string>() };
});

vi.mock('svelte/motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('svelte/motion')>()),
  prefersReducedMotion: { current: true },
}));

function hostContext() {
  return agentUiHostContext({
    openExternalUrl: () => {},
    localFileUrl: async () => { throw new Error('此场景不读取文件'); },
  });
}

it('批量新增工具行时，行间距计入每条新行的动画高度', async () => {
  const entries: AgentTurn['entries'] = Array.from({ length: 10 }, (_, index) => ({
    item: {
      type: ChatRenderItemType.Exec,
      data: {
        id: String(index), command: `task-${index}`, commandActions: [], status: ExecStatus.Running,
        output: '', exitCode: null, durationMs: null,
      },
    },
  }));
  const turn = fromStore(writable<AgentTurn>({ entries: [], footer: null }));
  const stylesheet = document.createElement('style');
  stylesheet.textContent = chatTypography;
  document.head.append(stylesheet);
  const host = document.createElement('div');
  host.style.setProperty('--chat-flow-gap', '16px');
  document.body.append(host);
  const component = mount(AgentTurnContent, {
    target: host,
    context: hostContext(),
    props: {
      get turn() { return turn.current; },
      get contentLayout() { return agentTurnContentLayout(turn.current.entries, false); },
      active: true, runningStatus: { type: 'processing', title: null }, turnKey: 'turn', threadId: 'thread',
      onOpenThread: () => {},
      onPreserveElementPosition: (_, update) => update(),
    },
  });
  try {
    expect(host.querySelector('.chat-agent-turn-running-spacer')).toBeNull();
    turn.current = { entries: entries.slice(0, 1), footer: null };
    await tick();
    const spacer = host.querySelector('.chat-agent-turn-running-spacer');
    expect(spacer).not.toBeNull();
    const process = host.querySelector('.chat-agent-turn-process')!;
    const first = process.firstElementChild;
    turn.current = { entries, footer: null };
    await tick();
    const rows = [...process.children];
    expect(rows).toHaveLength(10);
    expect(rows[0]).toBe(first);
    expect(host.querySelector('.chat-agent-turn-running-spacer')).toBe(spacer);
    expect([...process.classList].some((name) => name.startsWith('gap-'))).toBe(false);
    expect(getComputedStyle(rows[0].firstElementChild!).paddingBlockStart).toMatch(/^(?:0(?:px)?)?$/);
    expect(rows.slice(1).map((row) => getComputedStyle(row.firstElementChild!).paddingBlockStart))
      .toEqual(Array(9).fill('var(--chat-flow-gap)'));
  } finally {
    await unmount(component);
    host.remove();
    stylesheet.remove();
  }
});

it('运行提示始终跟在当轮内容后，最终回复开始和重试时复用同一个提示', async () => {
  const process = {
    item: {
      type: ChatRenderItemType.AgentMessage,
      data: { id: 'process', content: '正在核对', phase: 'commentary', isStreaming: false },
    },
  } as const;
  const finalReply = {
    item: {
      type: ChatRenderItemType.AgentMessage,
      data: { id: 'final', content: '核对完成', phase: 'final_answer', isStreaming: true },
    },
  } as const;
  const turn = fromStore(writable<AgentTurn>({ entries: [process], footer: null }));
  const active = fromStore(writable(true));
  const status = fromStore(writable<AgentTurnRunningStatus | null>({ type: 'processing', title: null }));
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(AgentTurnContent, {
    target: host,
    context: hostContext(),
    props: {
      get turn() { return turn.current; },
      get active() { return active.current; },
      get contentLayout() { return agentTurnContentLayout(turn.current.entries, !active.current); },
      get runningStatus() { return status.current; },
      turnKey: 'turn', threadId: 'thread',
      onOpenThread: () => {},
      onPreserveElementPosition: (_, update) => update(),
    },
  });

  try {
    await tick();
    const indicator = host.querySelector('[role="status"]')!;
    const processSection = host.querySelector('.chat-agent-turn-process')!;
    expect(indicator).not.toBeNull();
    expect(processSection.contains(indicator)).toBe(false);

    turn.current = { entries: [process, finalReply], footer: null };
    await tick();
    const finalSection = host.querySelector('.chat-agent-turn-final')!;
    expect(finalSection.compareDocumentPosition(indicator) & Node.DOCUMENT_POSITION_FOLLOWING)
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(host.querySelector('[role="status"]')).toBe(indicator);

    status.current = { type: 'retrying', message: '请求失败，正在重试' };
    await tick();
    expect(host.querySelector('[role="status"]')).toBe(indicator);
    expect(indicator.querySelector('.sr-only')?.textContent).toBe('请求失败，正在重试');

    status.current = null;
    await tick();
    expect(indicator.isConnected).toBe(false);
    expect(finalSection.nextElementSibling).toBeNull();

    status.current = { type: 'processing', title: null };
    await tick();
    expect(host.querySelector('[role="status"]')).not.toBeNull();
    active.current = false;
    await tick();
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(host.querySelector('.chat-agent-turn-final')).not.toBeNull();
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('完成时复用并收起运行中的过程，重新展开保持原顺序', async () => {
  const screenshots = ['android_screen', 'android_display'].map((namespace) => ({
    item: {
      type: ChatRenderItemType.ClientToolCall,
      data: {
        id: namespace,
        namespace,
        tool: 'screenshot',
        status: ExecStatus.Success,
        presentation: { type: 'generic', arguments: {} },
        output: null,
        imageUrls: ['data:image/png;base64,iVBORw0KGgo='],
        durationMs: 40,
      },
    },
  }) as const);
  const commentary = {
    item: {
      type: ChatRenderItemType.AgentMessage,
      data: { id: 'between', content: '准备切换到副屏', phase: 'commentary', isStreaming: false },
    },
  } as const;
  const final = {
    item: {
      type: ChatRenderItemType.AgentMessage,
      data: { id: 'final', content: '主屏和副屏已截图', phase: 'final_answer', isStreaming: false },
    },
  } as const;
  const turn: AgentTurn = {
    entries: [screenshots[0], commentary, screenshots[1], final],
    footer: null,
  };
  const active = fromStore(writable(true));
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(AgentTurnContent, {
    target: host,
    context: hostContext(),
    props: {
      turn,
      get active() { return active.current; },
      get contentLayout() { return agentTurnContentLayout(turn.entries, !active.current); },
      runningStatus: null,
      turnKey: 'turn', threadId: 'thread',
      onOpenThread: () => {},
      onPreserveElementPosition: (_, update) => update(),
    },
  });

  const images = () => [...host.querySelectorAll('img')];
  try {
    await tick();
    const runningImages = images();
    expect(runningImages).toHaveLength(2);
    expect(host.querySelector('.chat-turn-activity-disclosure')).toBeNull();
    const process = host.querySelector('.chat-agent-turn-process')!;
    const runningRows = [...process.querySelectorAll('.chat-flow-item')];
    const processContainer = process.parentElement!.parentElement!;
    vi.spyOn(processContainer, 'getBoundingClientRect').mockReturnValueOnce(new DOMRect(0, 120, 320, 100));
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const completion = Promise.withResolvers<void>();
    const animate = vi.fn(() => ({ finished: completion.promise, cancel: vi.fn() }));
    Object.defineProperty(processContainer, 'animate', { value: animate });

    active.current = false;
    await tick();
    const summary = host.querySelector<HTMLButtonElement>('.chat-turn-activity-disclosure')!;
    const finalReply = host.querySelector('.chat-agent-turn-final')!;
    expect(summary.ariaExpanded).toBe('false');
    expect(host.querySelector('.chat-agent-turn-process')).toBe(process);
    expect(images()).toEqual(runningImages);
    expect(animate).toHaveBeenCalledExactlyOnceWith(
      [expect.objectContaining({ height: '100px' }), expect.objectContaining({ height: '0px' })],
      expect.objectContaining({ duration: 180 }),
    );
    expect(processContainer.inert).toBe(false);
    expect(processContainer.contains(finalReply)).toBe(false);
    expect(finalReply.textContent?.trim()).toBe('主屏和副屏已截图');

    completion.resolve();
    await tick();
    expect(processContainer.inert).toBe(true);
    expect(processContainer.style.height).toBe('0px');
    summary.click();
    await tick();
    await tick();
    expect(summary.ariaExpanded).toBe('true');
    expect([...process.querySelectorAll('.chat-flow-item')]).toEqual(runningRows);
    expect(runningRows[1].textContent?.trim()).toBe('准备切换到副屏');
    const expandedImages = images();
    expect(expandedImages).toHaveLength(2);
    expect(expandedImages.every((image) => process.contains(image))).toBe(true);
    expect(expandedImages.every((image) => image.closest('[inert]') === null)).toBe(true);

    summary.click();
    await tick();
    expect(summary.ariaExpanded).toBe('false');
    const collapsedProcess = process.parentElement!.parentElement!;
    expect(collapsedProcess.style.height).toBe('0px');
    expect(collapsedProcess.inert).toBe(true);
    expect(expandedImages.every((image) => collapsedProcess.contains(image))).toBe(true);
    expect(finalReply.closest('[inert]')).toBeNull();
  } finally {
    await unmount(component);
    host.remove();
    vi.unstubAllGlobals();
  }
});
