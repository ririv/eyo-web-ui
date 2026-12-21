// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { agentUiHostContext, type AgentUiHost, type SystemTextSelectionToolbar } from '../../host.js';
import * as m from '../../paraglide/messages.js';
import AgentMessageContent from './AgentMessageContent.svelte';
import { messageQuoteText } from './messageTextRange.js';

const quote = vi.hoisted(() => vi.fn());
vi.mock('../../host.js', async (original) => ({
  ...await original<typeof import('../../host.js')>(),
  useMessageQuote: () => () => quote,
}));
vi.mock('./messageTextRange.js', async (original) => ({
  ...await original<typeof import('./messageTextRange.js')>(),
  caretBox: () => new DOMRect(20, 24, 0, 16),
  selectionToolbarBounds: () => new DOMRect(20, 24, 40, 16),
}));

class TestHighlight {
  constructor(readonly range: Range) {}
}

let host: HTMLElement;
let component: ReturnType<typeof mount> | undefined;
const highlights = new Map<string, TestHighlight>();
const selected = () => highlights.get('message-selection')?.range.toString();
const originalRects = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
const originalCaret = Object.getOwnPropertyDescriptor(document, 'caretPositionFromPoint');

beforeEach(() => {
  vi.useFakeTimers();
  quote.mockClear();
  vi.stubGlobal('CSS', { highlights });
  vi.stubGlobal('Highlight', TestHighlight);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [new DOMRect(0, 0, 40, 50)] });
  host = document.createElement('div');
  document.body.append(host);
});

afterEach(() => {
  if (component) void unmount(component);
  component = undefined;
  host.remove();
  if (originalRects) Object.defineProperty(Range.prototype, 'getClientRects', originalRects);
  else Reflect.deleteProperty(Range.prototype, 'getClientRects');
  if (originalCaret) Object.defineProperty(document, 'caretPositionFromPoint', originalCaret);
  else Reflect.deleteProperty(document, 'caretPositionFromPoint');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function render(toolbar?: SystemTextSelectionToolbar, lookupSelectedText?: AgentUiHost['lookupSelectedText']) {
  component = mount(AgentMessageContent, {
    target: host,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn(), systemTextSelectionToolbar: toolbar, lookupSelectedText }),
    props: { children: createRawSnippet(() => ({ render: () =>
      '<div class="selectable-content"><p>one selected word</p><button>操作</button><p>next paragraph</p></div>',
    })) },
  });
  flushSync();
  const body = host.querySelector('p')!;
  Object.defineProperty(document, 'caretPositionFromPoint', {
    configurable: true, value: () => ({ offsetNode: body.firstChild, offset: 7 }),
  });
  return body;
}

function pointer(target: HTMLElement, type: string, pointerType = 'touch') {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 20, clientY: 20 });
  Object.assign(event, { pointerType, pointerId: 1, isPrimary: true });
  target.dispatchEvent(event);
}

function hold(target: HTMLElement, pointerType = 'touch') {
  pointer(target, 'pointerdown', pointerType);
  vi.advanceTimersByTime(450);
  flushSync();
  pointer(target, 'pointerup', pointerType);
  flushSync();
}

describe('Agent 正文选区', () => {
  it('长按选中局部文字并保留选区，引用调整后的内容', () => {
    const body = render();
    hold(body);
    expect(selected()).toBe('selected');
    expect(document.getSelection()?.toString()).toBe('');
    expect(host.querySelector('[role="menu"]')).toBeNull();
    expect(host.querySelectorAll('[data-message-selection-edge]')).toHaveLength(2);
    const afterLongPress = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
    body.dispatchEvent(afterLongPress);
    expect(afterLongPress.defaultPrevented).toBe(true);
    expect(selected()).toBe('selected');

    host.querySelector('[data-message-selection-edge="end"]')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }),
    );
    flushSync();
    const button = [...host.querySelectorAll('button')].find((button) => button.textContent?.trim() === m.chat_selection_quote())!;
    button.click();
    flushSync();
    expect(quote).toHaveBeenCalledExactlyOnceWith('selecte');
    expect(selected()).toBeUndefined();
  });

  it('只使用已声明的系统菜单，并转发该选区的引用动作', () => {
    const toolbar = {
      selectionPaint: 'range-rects' as const,
      show: vi.fn(async () => {}), hide: vi.fn(async () => {}),
      onFinish: vi.fn((_id: string, _finish: Parameters<SystemTextSelectionToolbar['onFinish']>[1]) => () => {}),
    };
    hold(render(toolbar), 'pen');
    expect(host.querySelector('[data-message-selection-copy]')).toBeNull();
    expect(host.querySelector('.selection-rect')).not.toBeNull();
    const [id, finish] = toolbar.onFinish.mock.calls[0]!;
    expect(toolbar.show).toHaveBeenCalledWith(id, 'selected', expect.any(DOMRect), window.innerWidth, m.chat_selection_quote(), m.chat_selection_copy());
    finish('quote');
    flushSync();
    expect(quote).toHaveBeenCalledExactlyOnceWith('selected');
    expect(host.querySelector('.selection-rect')).toBeNull();
    expect(selected()).toBeUndefined();
  });

  it('浏览器选区菜单可主动查词，无须配置全文匹配', () => {
    const lookup = vi.fn<NonNullable<AgentUiHost['lookupSelectedText']>>();
    hold(render(undefined, lookup));
    expect(lookup).not.toHaveBeenCalled();
    const button = [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === m.chat_selection_lookup())!;
    button.click();
    flushSync();
    expect(lookup).toHaveBeenCalledExactlyOnceWith({ type: 'selection', term: 'selected', anchor: expect.any(Range) });
    expect(lookup.mock.calls[0]![0].anchor.toString()).toBe('selected');
    expect(selected()).toBeUndefined();
  });

  it('系统菜单收到查词操作后才把选中文字交给词典', () => {
    const toolbar = {
      show: vi.fn(async () => {}), hide: vi.fn(async () => {}),
      onFinish: vi.fn((_id: string, _finish: Parameters<SystemTextSelectionToolbar['onFinish']>[1]) => () => {}),
    };
    const lookup = vi.fn<NonNullable<AgentUiHost['lookupSelectedText']>>();
    hold(render(toolbar, lookup));
    const [id, finish] = toolbar.onFinish.mock.calls[0]!;
    expect(toolbar.show).toHaveBeenCalledWith(id, 'selected', expect.any(DOMRect), window.innerWidth,
      m.chat_selection_quote(), m.chat_selection_copy(), m.chat_selection_lookup());
    expect(lookup).not.toHaveBeenCalled();
    finish('lookup');
    flushSync();
    expect(lookup).toHaveBeenCalledExactlyOnceWith({ type: 'selection', term: 'selected', anchor: expect.any(Range) });
    expect(selected()).toBeUndefined();
  });

  it('没有 CSS Highlight 的 WebKit 仍显示选区和菜单', () => {
    vi.stubGlobal('Highlight', undefined);
    vi.stubGlobal('CSS', {});
    hold(render());
    expect(host.querySelector('.selection-rect')).not.toBeNull();
    expect(host.querySelectorAll('[data-message-selection-edge]')).toHaveLength(2);
    expect(host.querySelector('[data-message-selection-copy]')).not.toBeNull();
  });

  it('放过鼠标和交互控件，第二次真实点按关闭选区', () => {
    const body = render();
    hold(body, 'mouse');
    hold(host.querySelector('button')!);
    expect(selected()).toBeUndefined();
    hold(body);
    pointer(body, 'pointerdown');
    pointer(body, 'pointerup');
    body.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    flushSync();
    expect(selected()).toBeUndefined();
  });

  it('多段引用保留换行，不混入中间的控件文字', () => {
    const start = render();
    const end = host.querySelector('p:last-child')!;
    const range = document.createRange();
    range.setStart(start.firstChild!, 4);
    range.setEnd(end.firstChild!, 4);
    expect(messageQuoteText(range)).toBe('selected word\nnext');
  });
});
