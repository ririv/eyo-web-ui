// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { afterEach, expect, it, vi } from 'vitest';
import { agentUiHostContext } from '../../host.js';
import { ChatRenderItemType, type ReasoningItem } from '../../model/index.js';
import * as m from '../../paraglide/messages.js';
import ChatRenderItemView from './ChatRenderItemView.svelte';

let view: ReturnType<typeof mount> | undefined;

afterEach(async () => {
  if (view) await unmount(view);
  view = undefined;
  document.body.replaceChildren();
  vi.useRealTimers();
});

function showReasoning(fields: Partial<ReasoningItem> | (() => Partial<ReasoningItem>)) {
  view = mount(ChatRenderItemView, {
    target: document.body,
    context: agentUiHostContext({
      openExternalUrl: vi.fn(),
      localFileUrl: vi.fn(),
    }),
    props: {
      get item() {
        return {
          type: ChatRenderItemType.Reasoning,
          data: {
            id: 'reasoning',
            summary: [],
            content: '',
            isStreaming: false,
            ...(typeof fields === 'function' ? fields() : fields),
          },
        };
      },
    },
  });
  flushSync();
  return document.querySelector<HTMLButtonElement>('button.chat-agent-event-row');
}

it('流式正文和摘要变化不改标题，计时按整秒更新并停在最终耗时', () => {
  vi.useFakeTimers();
  vi.setSystemTime(10_000);
  const state = new SvelteMap<string, Partial<ReasoningItem>>([['item', {
    isStreaming: true,
    content: '核对布局',
    timing: { type: 'running', startedAtMs: 9_000 },
  }]]);
  const row = showReasoning(() => state.get('item')!);
  const duration = row?.querySelector('.chat-caption-text');
  expect(duration?.textContent).toBe('1s');
  expect(row?.textContent).toContain(m.msg_reasoning());

  state.set('item', { ...state.get('item'), summary: ['补充摘要'], content: '核对布局。验证滚动。' });
  flushSync();
  expect(row?.textContent).not.toMatch(/补充摘要|核对布局|验证滚动/);
  expect(row?.querySelector('.chat-caption-text')).toBe(duration);

  vi.advanceTimersByTime(2_000);
  flushSync();
  expect(duration?.textContent).toBe('3s');
  state.set('item', {
    ...state.get('item'),
    isStreaming: false,
    timing: { type: 'finished', durationMs: 3_100 },
  });
  flushSync();
  vi.advanceTimersByTime(5_000);
  flushSync();
  expect(duration?.textContent).toBe('3s');
  expect(row?.getAttribute('aria-expanded')).toBe('false');

  row!.click();
  flushSync();
  expect(document.body.textContent).toContain('核对布局。验证滚动。');
});

it('只有摘要时也能展开阅读，历史事件不显示未经测量的耗时', () => {
  const row = showReasoning({ summary: ['**核对布局**', '验证滚动'] });
  expect(row?.textContent?.trim()).toBe(m.msg_reasoning());
  expect(row?.querySelector('.chat-caption-text')).toBeNull();
  expect(document.body.textContent).not.toContain('核对布局');
  row!.click();
  flushSync();
  expect(document.body.textContent).toContain('核对布局');
  expect(document.body.textContent).toContain('验证滚动');
});

it('思考没有文字时仍显示计时，完成后保留短耗时', () => {
  showReasoning({ timing: { type: 'finished', durationMs: 400 } });
  const row = document.querySelector('.chat-agent-event-row');
  expect(row?.querySelector('.chat-caption-text')?.textContent).toBe('0s');
  expect(row?.tagName).not.toBe('BUTTON');
});

it('展开的思考只在仍有未滚到的边缘渐隐，滚到底部露出最后一行', () => {
  const observers: Array<{ refresh: () => void; targets: Set<Element> }> = [];
  vi.stubGlobal('ResizeObserver', class {
    private targets = new Set<Element>();
    constructor(refresh: () => void) { observers.push({ refresh, targets: this.targets }); }
    observe(target: Element) { this.targets.add(target); }
    unobserve(target: Element) { this.targets.delete(target); }
    disconnect() { this.targets.clear(); }
  });
  try {
    const row = showReasoning({ content: '有内容的思考' });
    row!.click();
    flushSync();
    const viewport = document.querySelector<HTMLElement>('[data-tool-detail-scroll]')!;
    let height = 100;
    Object.defineProperties(viewport, {
      clientHeight: { value: 100 },
      scrollHeight: { get: () => height },
    });
    const layout = () => observers.filter(({ targets }) => targets.has(viewport))
      .forEach(({ refresh }) => refresh());
    layout();
    expect(viewport.style.maskImage).toBe('none');
    // jsdom 不解析带渐变的蒙版；核对实际写给 WebKit/Chromium 的渐隐方向。
    const write = vi.spyOn(viewport.style, 'setProperty');
    const mask = () => write.mock.calls.filter(([key]) => key === '-webkit-mask-image').at(-1)?.[1];
    try {
      height = 300;
      layout();
      expect(mask()).toMatch(/^linear-gradient\(to bottom, black 0,.*transparent 100%\)$/);
      viewport.scrollTop = 90;
      viewport.dispatchEvent(new Event('scroll'));
      expect(mask()).toMatch(/^linear-gradient\(to bottom, transparent 0,.*transparent 100%\)$/);
      viewport.scrollTop = 200;
      viewport.dispatchEvent(new Event('scroll'));
      expect(mask()).toMatch(/^linear-gradient\(to bottom, transparent 0,.*black 100%\)$/);
    } finally {
      write.mockRestore();
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
