// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import * as m from '../../paraglide/messages.js';
import { agentUiHostContext, type SystemTextSelectionToolbar } from '../../host.js';
import UserMessageContent from './UserMessageContent.svelte';

vi.mock('./messageTextRange.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('./messageTextRange.js')>(),
  // jsdom 不做排版；选区边界仍使用真实的 DOM Range。
  caretBox: () => new DOMRect(20, 24, 0, 16),
  selectionToolbarBounds: () => new DOMRect(20, 24, 40, 16),
}));

/**
 * jsdom 没有实现 PointerEvent，这里用 MouseEvent 补出 action 用到的字段。
 * 只补 pointerType / pointerId 和坐标，其余走 MouseEvent 自带的。
 */
class FakePointerEvent extends MouseEvent {
  pointerType: string;
  pointerId: number;

  constructor(type: string, init: MouseEventInit & { pointerType?: string } = {}) {
    super(type, { bubbles: true, cancelable: true, ...init });
    this.pointerType = init.pointerType ?? 'touch';
    this.pointerId = 1;
  }
}

let host: HTMLElement;
// mount 返回的组件实例类型由 Svelte 推导，这里只需要能传回 unmount。
let component: ReturnType<typeof mount> | null = null;

function render({ isEditing = false, onEdit, timeMs, systemTextSelectionToolbar }: {
  isEditing?: boolean;
  onEdit?: (bubble: HTMLElement) => void;
  timeMs?: number;
  systemTextSelectionToolbar?: SystemTextSelectionToolbar;
} = {}) {
  component = mount(UserMessageContent, {
    target: host,
    context: agentUiHostContext({
      openExternalUrl: vi.fn(),
      localFileUrl: vi.fn(),
      systemTextSelectionToolbar,
    }),
    props: {
      copyText: '你好',
      isEditing,
      onEdit,
      timeMs,
      children: createRawSnippet(() => ({ render: () => '<span>你好</span>' })),
    },
  });
  // Svelte 5 的 use: action 跑在 effect 里，不冲刷一次就还没绑上事件监听，
  // 后面派发的 pointerdown 会没有人接。
  flushSync();
  const bubble = host.querySelector<HTMLElement>('[role="group"]');
  if (!bubble) throw new Error('没有找到消息气泡');
  return bubble;
}

describe('UserMessageContent 编辑状态', () => {
  it('编辑操作把被点击消息的实际气泡交给滚动锚定', () => {
    const onEdit = vi.fn();
    const bubble = render({ onEdit });
    host.querySelector<HTMLButtonElement>(`button[title="${m.common_edit()}"]`)!.click();
    expect(onEdit).toHaveBeenCalledExactlyOnceWith(bubble);
  });

  it('只把正在编辑的消息气泡标记为定位目标', () => {
    const editingBubble = render({ isEditing: true });
    expect(editingBubble.getAttribute('data-history-edit-target')).toBe('true');

    void unmount(component!);
    component = null;
    host.replaceChildren();

    const idleBubble = render();
    expect(idleBubble.hasAttribute('data-history-edit-target')).toBe(false);
  });

  it('编辑徽标为窄气泡提供可隐藏的单行文案', () => {
    render({ isEditing: true });

    const status = host.querySelector<HTMLElement>('[role="status"]');
    const label = status?.querySelector<HTMLElement>('.editing-message-status-label');
    if (!status || !label) throw new Error('没有找到编辑状态徽标');

    expect(status.classList.contains('whitespace-nowrap')).toBe(true);
    expect(status.getAttribute('aria-label')).toBe(label.textContent);
    expect(status.closest('.editing-message-adornment')).not.toBeNull();
  });
});


/**
 * 菜单由 {#if open} 控制，出现即代表长按走通了。
 * Svelte 5 的状态变更是异步调度的，断言前必须冲刷一次，否则读到的还是旧 DOM。
 */
function menuIsOpen() {
  flushSync();
  return document.body.querySelector('[role="menu"]') !== null;
}

function press(target: HTMLElement, init: MouseEventInit & { pointerType?: string } = {}) {
  target.dispatchEvent(new FakePointerEvent('pointerdown', { clientX: 0, clientY: 0, ...init }));
}

function move(target: HTMLElement, x: number, y: number) {
  target.dispatchEvent(
    new FakePointerEvent('pointermove', { clientX: x, clientY: y, pointerType: 'touch' }),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  host = document.createElement('div');
  document.body.append(host);
});

afterEach(() => {
  if (component) void unmount(component);
  component = null;
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('UserMessageContent 长按', () => {
  it('按住不动够久会打开菜单，不全选正文', () => {
    const bubble = render();
    press(bubble);
    vi.advanceTimersByTime(450);
    expect(menuIsOpen()).toBe(true);
    expect(document.getSelection()?.toString()).toBe('');
  });

  it.each(['网页', '系统'] as const)('%s选择文字在菜单退场后显示两个手柄，调整选区后可取消', async (mode) => {
    const toolbar = {
      menuAnchor: 'range-and-handles' as const,
      show: vi.fn(async (..._args: Parameters<SystemTextSelectionToolbar['show']>) => {}),
      hide: vi.fn(async () => {}),
      onFinish: vi.fn((_id: string, _finish: (result: 'dismissed' | 'quote') => void) => () => {}),
    };
    const bubble = render({ systemTextSelectionToolbar: mode === '系统' ? toolbar : undefined });
    const getRect = HTMLElement.prototype.getBoundingClientRect;
    const handleRects = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-message-selection-edge') ? new DOMRect(20, 24, 44, 44) : getRect.call(this);
    });
    class TestHighlight {
      constructor(readonly range: Range) {}
    }
    const highlights = new Map<string, TestHighlight>();
    vi.stubGlobal('CSS', { highlights });
    vi.stubGlobal('Highlight', TestHighlight);
    const clientRects = vi.spyOn(bubble.querySelector('span')!, 'getClientRects')
      .mockReturnValue([new DOMRect(0, 0, 40, 16)] as unknown as DOMRectList);
    const selectedText = () => highlights.get('message-selection')?.range.toString();
    press(bubble);
    vi.advanceTimersByTime(450);
    flushSync();

    const menu = document.body.querySelector<HTMLElement>('[role="menu"]')!;
    const select = [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
      .find((item) => item.textContent?.trim() === m.chat_select_message_text())!;
    select.click();
    flushSync();
    expect(selectedText()).toBeUndefined();

    menu.dispatchEvent(new CustomEvent('outroend'));
    await vi.waitFor(() => expect(selectedText()).toBe('你好'));
    expect(bubble.querySelector('[data-message-menu-outline]')).toBeNull();
    expect(document.getSelection()?.toString()).toBe('');
    expect(host.querySelectorAll('[data-message-selection-edge]')).toHaveLength(2);
    expect(Boolean(host.querySelector('[data-message-selection-copy]'))).toBe(mode === '网页');

    const end = host.querySelector<HTMLButtonElement>('[data-message-selection-edge="end"]')!;
    end.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    flushSync();
    expect(selectedText()).toBe('你');

    if (mode === '系统') {
      const [selectionId] = toolbar.onFinish.mock.calls[0]!;
      expect(toolbar.show).toHaveBeenCalledWith(selectionId, '你好', expect.any(DOMRect), window.innerWidth, null, m.chat_selection_copy());
      expect(toolbar.show.mock.calls[0]?.[2].bottom).toBe(68);
      expect(toolbar.show).toHaveBeenLastCalledWith(selectionId, '你', expect.any(DOMRect), window.innerWidth, null, m.chat_selection_copy());
      end.setPointerCapture = vi.fn();
      press(end);
      flushSync();
      expect(toolbar.hide).toHaveBeenCalledWith(selectionId);
      expect(selectedText()).toBe('你');
      end.dispatchEvent(new FakePointerEvent('pointerup'));
      flushSync();
      const releaseClick = new MouseEvent('click', { detail: 1, bubbles: true, cancelable: true });
      bubble.dispatchEvent(releaseClick);
      flushSync();
      expect(releaseClick.defaultPrevented).toBe(true);
      expect(selectedText()).toBe('你');
      const [resumedId, finish] = toolbar.onFinish.mock.calls.at(-1)!;
      expect(resumedId).not.toBe(selectionId);
      expect(toolbar.show).toHaveBeenLastCalledWith(resumedId, '你', expect.any(DOMRect), window.innerWidth, null, m.chat_selection_copy());
      finish('dismissed');
      flushSync();
      expect(toolbar.hide).toHaveBeenCalledWith(resumedId);
    } else {
      document.body.click();
    }
    flushSync();
    expect(selectedText()).toBeUndefined();
    expect(host.querySelector('[data-message-selection]')).toBeNull();
    clientRects.mockRestore();
    handleRects.mockRestore();
    press(bubble);
    vi.advanceTimersByTime(450);
    flushSync();
    expect(document.body.querySelector(`button[aria-label="${m.common_close()}"]`)).not.toBeNull();
  });

  it('长按菜单脱离消息遮罩，编辑仍使用实际的消息气泡', () => {
    const onEdit = vi.fn();
    host.style.maskImage = 'linear-gradient(transparent, black)';
    const bubble = render({ onEdit, timeMs: Date.UTC(2026, 3, 1, 7, 41, 20) });
    press(bubble);
    vi.advanceTimersByTime(450);
    flushSync();

    const menu = document.body.querySelector('[role="menu"]')!;
    expect(menu.parentElement).toBe(document.body);
    expect(host.contains(menu)).toBe(false);
    expect(menu.lastElementChild?.textContent?.trim()).toMatch(/2026/);
    const button = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
      .find((item) => item.textContent?.trim() === m.common_edit())!;
    button.click();
    flushSync();
    expect(onEdit).toHaveBeenCalledExactlyOnceWith(bubble);
    expect(document.body.querySelector(`button[aria-label="${m.common_close()}"]`)).toBeNull();
  });

  it('点菜单外的透明层只关闭菜单，不操作消息', () => {
    const onEdit = vi.fn();
    const bubble = render({ onEdit });
    press(bubble);
    vi.advanceTimersByTime(450);
    flushSync();
    const backdrop = document.body.querySelector<HTMLButtonElement>(
      `button[aria-label="${m.common_close()}"]`,
    )!;
    expect(backdrop.parentElement).toBe(document.body);
    backdrop.click();
    flushSync();
    expect(backdrop.isConnected).toBe(false);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('气泡只在菜单显示期间描边，退场后恢复操作条并去掉描边', () => {
    const bubble = render({ onEdit: vi.fn() });
    const actions = host.querySelector<HTMLElement>('[data-message-inline-actions]')!;
    const outline = () => bubble.querySelector('[data-message-menu-outline]');
    expect(actions.inert).toBe(false);
    expect(outline()).toBeNull();

    press(bubble);
    vi.advanceTimersByTime(450);
    flushSync();
    const menu = document.body.querySelector('[role="menu"]')!;
    expect(actions.inert).toBe(true);
    expect(actions.classList.contains('invisible')).toBe(true);
    expect(outline()).not.toBeNull();

    document.body.querySelector<HTMLButtonElement>(`button[aria-label="${m.common_close()}"]`)!.click();
    flushSync();
    expect(actions.inert).toBe(true);
    expect(outline()).not.toBeNull();
    menu.dispatchEvent(new CustomEvent('outroend'));
    flushSync();
    expect(actions.inert).toBe(false);
    expect(actions.classList.contains('invisible')).toBe(false);
    expect(outline()).toBeNull();
  });

  it('按住后拖动不会打开菜单', () => {
    const bubble = render();
    press(bubble);
    // 水平拖动：纵向滚动列表不会因此接管手势，浏览器不补发 pointercancel，
    // 这正是修复前会误弹菜单的那段窗口。
    move(bubble, 30, 0);
    vi.advanceTimersByTime(450);
    expect(menuIsOpen()).toBe(false);
  });

  it('拖动幅度在容差内仍然算长按', () => {
    const bubble = render();
    press(bubble);
    move(bubble, 4, 4);
    vi.advanceTimersByTime(450);
    expect(menuIsOpen()).toBe(true);
  });

  it('时长不够不会打开菜单', () => {
    const bubble = render();
    press(bubble);
    vi.advanceTimersByTime(300);
    expect(menuIsOpen()).toBe(false);
  });

  it('抬手会取消计时', () => {
    const bubble = render();
    press(bubble);
    bubble.dispatchEvent(new FakePointerEvent('pointerup'));
    vi.advanceTimersByTime(450);
    expect(menuIsOpen()).toBe(false);
  });

  it('鼠标按住不触发长按', () => {
    const bubble = render();
    press(bubble, { pointerType: 'mouse' });
    vi.advanceTimersByTime(450);
    expect(menuIsOpen()).toBe(false);
  });

  it('笔按住会触发长按', () => {
    const bubble = render();
    press(bubble, { pointerType: 'pen' });
    vi.advanceTimersByTime(450);
    expect(menuIsOpen()).toBe(true);
  });
});

describe('UserMessageContent 系统菜单事件', () => {
  it('鼠标右键即使 detail 为 0，也让给浏览器原生菜单', () => {
    const bubble = render();
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      detail: 0,
      button: 2,
    });
    bubble.dispatchEvent(event);
    expect(menuIsOpen()).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  it('键盘菜单事件不会打开触摸专用菜单', () => {
    const bubble = render();
    // Shift+F10 / ContextMenu 键派发的 contextmenu：Chromium 给 detail 0。
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, detail: 0 });
    bubble.dispatchEvent(event);
    expect(menuIsOpen()).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  it('长按之后系统补发的 contextmenu 不会打断已开的菜单', () => {
    const bubble = render();
    press(bubble, { pointerType: 'pen' });
    vi.advanceTimersByTime(450);
    flushSync();
    expect(document.body.querySelectorAll('[role="menu"]')).toHaveLength(1);

    // Windows 笔长按手势会在自定义菜单弹出后再补一次 contextmenu。
    // 注意这条只验证接线不出错：真正的 bug 是浏览器原生菜单叠上来，它不在
    // 我们的 DOM 里，组件层测不到。去重语义由 longPress action 自己的测试保证。
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, detail: 0 });
    bubble.dispatchEvent(event);
    flushSync();
    expect(document.body.querySelectorAll('[role="menu"]')).toHaveLength(1);
    expect(event.defaultPrevented).toBe(true);
  });
});
