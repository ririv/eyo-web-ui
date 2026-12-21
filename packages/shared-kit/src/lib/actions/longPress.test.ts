import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createLongPressClickGuard, longPress, type LongPressDetail } from './longPress';
import { TOUCH_CALLOUT_NONE_CLASS } from '../styles/touch';

type Listener = (event: Event) => void;

/**
 * 仓库没有配置 DOM 测试环境，这里手搓一个够用的节点替身：
 * action 只用到事件收发、反馈属性和 ownerDocument.getSelection，无需完整 DOM。
 */
function createFakeNode() {
  const listeners = new Map<string, Set<Listener>>();
  const documentListeners = new Map<string, Set<Listener>>();
  const attributes = new Map<string, string>();
  const styles = new Map<string, string>();
  const classes = new Set<string>();
  const node = {
    classList: {
      toggle: (name: string, force: boolean) => {
        if (force) classes.add(name);
        else classes.delete(name);
      },
      remove: (name: string) => {
        classes.delete(name);
      },
      contains: (name: string) => classes.has(name),
    },
    setAttribute: (name: string, value: string) => {
      attributes.set(name, value);
    },
    removeAttribute: (name: string) => {
      attributes.delete(name);
    },
    hasAttribute: (name: string) => attributes.has(name),
    style: {
      setProperty: (name: string, value: string) => {
        styles.set(name, value);
      },
      removeProperty: (name: string) => {
        styles.delete(name);
      },
      getPropertyValue: (name: string) => styles.get(name) ?? '',
    },
    addEventListener(type: string, listener: Listener) {
      const set = listeners.get(type) ?? new Set<Listener>();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type: string, listener: Listener) {
      listeners.get(type)?.delete(listener);
    },
    ownerDocument: {
      getSelection: () => null,
      addEventListener(type: string, listener: Listener) {
        const set = documentListeners.get(type) ?? new Set<Listener>();
        set.add(listener);
        documentListeners.set(type, set);
      },
      removeEventListener(type: string, listener: Listener) {
        documentListeners.get(type)?.delete(listener);
      },
    },
  };

  function dispatch(type: string, init: Record<string, unknown> = {}, target = listeners) {
    const event = {
      type,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      pointerType: 'touch',
      pointerId: 1,
      isPrimary: true,
      clientX: 0,
      clientY: 0,
      detail: 1,
      button: 0,
      ...init,
    };
    // 事件替身只实现 action 用到的字段，两步断言绕过结构完整性检查。
    for (const listener of target.get(type) ?? []) listener(event as unknown as Event);
    return event;
  }

  // 同上，节点替身只实现 action 用到的接口。
  return { node: node as unknown as HTMLElement, dispatch, listeners, documentListeners };
}

function setup(overrides: Partial<Parameters<typeof longPress>[1]> = {}) {
  const fired: LongPressDetail[] = [];
  const fake = createFakeNode();
  const handle = longPress(fake.node, {
    haptic: false,
    onLongPress: (detail) => fired.push(detail),
    ...overrides,
  });
  return { ...fake, handle, fired };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('longPress', () => {
  it('未触发的取消不通知结束，触发后的文档与节点松手只通知一次', () => {
    const ended = vi.fn();
    const { dispatch, documentListeners } = setup({ onLongPressEnd: ended });
    dispatch('pointerdown');
    dispatch('pointerup');
    expect(ended).not.toHaveBeenCalled();
    dispatch('pointerdown');
    vi.advanceTimersByTime(450);
    expect(ended).not.toHaveBeenCalled();
    dispatch('pointerup', {}, documentListeners);
    dispatch('pointerup');
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('等待反馈与长按共用时长，触发后保持直到松手', () => {
    const { node, dispatch, fired } = setup({ duration: 600 });
    dispatch('pointerdown');
    expect(node.hasAttribute('data-long-press-feedback')).toBe(true);
    expect(node.style.getPropertyValue('--long-press-duration')).toBe('600ms');
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(599);
    expect(fired).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(fired).toHaveLength(1);
    expect(node.hasAttribute('data-long-press-feedback')).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(2000);
    expect(node.hasAttribute('data-long-press-feedback')).toBe(true);
    expect(fired).toHaveLength(1);
    dispatch('pointerup');
    expect(node.hasAttribute('data-long-press-feedback')).toBe(false);
    expect(node.style.getPropertyValue('--long-press-duration')).toBe('');
  });

  it('反馈可以独立于手势锚点，松手时只清理这次按下的反馈元素', () => {
    const original = createFakeNode().node;
    const next = createFakeNode().node;
    const { node, dispatch, fired, handle, documentListeners } = setup({ feedbackTarget: original });
    dispatch('pointerdown');
    expect(node.hasAttribute('data-long-press-feedback')).toBe(false);
    expect(original.hasAttribute('data-long-press-feedback')).toBe(true);
    expect(original.style.getPropertyValue('--long-press-duration')).toBe('450ms');

    handle.update({ feedbackTarget: next, haptic: false, onLongPress: (detail) => fired.push(detail) });
    vi.advanceTimersByTime(450);
    expect(fired[0]?.target).toBe(node);
    expect(original.hasAttribute('data-long-press-feedback')).toBe(true);
    expect(next.hasAttribute('data-long-press-feedback')).toBe(false);
    dispatch('pointerup', {}, documentListeners);
    expect(original.hasAttribute('data-long-press-feedback')).toBe(false);
    expect(original.style.getPropertyValue('--long-press-duration')).toBe('');

    dispatch('pointerdown');
    expect(next.hasAttribute('data-long-press-feedback')).toBe(true);
    handle.destroy();
    expect(next.hasAttribute('data-long-press-feedback')).toBe(false);
  });

  it.each(['pointerup', 'pointerleave', 'pointercancel'])('%s 立即清除等待反馈', (event) => {
    const { node, dispatch, fired } = setup();
    dispatch('pointerdown');
    vi.advanceTimersByTime(200);
    dispatch(event);
    expect(node.hasAttribute('data-long-press-feedback')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(450);
    expect(fired).toHaveLength(0);
  });

  it('拖动取消后可以重新按住', () => {
    const { node, dispatch, fired } = setup();
    dispatch('pointerdown');
    dispatch('pointermove', { clientY: 24 });
    expect(node.hasAttribute('data-long-press-feedback')).toBe(false);
    dispatch('pointerdown');
    expect(node.hasAttribute('data-long-press-feedback')).toBe(true);
    vi.advanceTimersByTime(450);
    expect(fired).toHaveLength(1);
  });

  it('额外手指不打断主指针的等待反馈', () => {
    const { node, dispatch, fired } = setup();
    dispatch('pointerdown');
    dispatch('pointerdown', { pointerId: 2, isPrimary: false });
    dispatch('pointerup', { pointerId: 2, isPrimary: false });
    expect(node.hasAttribute('data-long-press-feedback')).toBe(true);
    vi.advanceTimersByTime(450);
    expect(fired).toHaveLength(1);
  });

  it('禁用和销毁会清除反馈及计时器', () => {
    const { node, dispatch, handle, fired } = setup();
    dispatch('pointerdown');
    handle.update({ enabled: false, haptic: false, onLongPress: (detail) => fired.push(detail) });
    expect(node.hasAttribute('data-long-press-feedback')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    handle.update({ enabled: true, haptic: false, onLongPress: (detail) => fired.push(detail) });
    dispatch('pointerdown');
    handle.destroy();
    expect(node.hasAttribute('data-long-press-feedback')).toBe(false);
    expect(node.style.getPropertyValue('--long-press-duration')).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('原生菜单提前触发时结束等待，不再重复触发', () => {
    const { node, dispatch, fired } = setup();
    dispatch('pointerdown');
    vi.advanceTimersByTime(200);
    dispatch('contextmenu');
    expect(node.hasAttribute('data-long-press-feedback')).toBe(true);
    vi.advanceTimersByTime(450);
    expect(fired).toHaveLength(1);
    dispatch('pointerup');
    expect(node.hasAttribute('data-long-press-feedback')).toBe(false);
  });

  it.each(['pointerup', 'pointercancel'])(
    '菜单打开后离开原节点，文档上的 %s 仍能清除反馈',
    (event) => {
      const { node, dispatch, documentListeners } = setup();
      dispatch('pointerdown');
      vi.advanceTimersByTime(450);
      dispatch('pointerleave');
      expect(node.hasAttribute('data-long-press-feedback')).toBe(true);
      dispatch(event, { pointerId: 2 }, documentListeners);
      expect(node.hasAttribute('data-long-press-feedback')).toBe(true);
      dispatch(event, { pointerId: 1 }, documentListeners);
      expect(node.hasAttribute('data-long-press-feedback')).toBe(false);
    },
  );

  it('已触发后禁用或销毁也清除保持中的反馈', () => {
    const first = setup();
    first.dispatch('pointerdown');
    vi.advanceTimersByTime(450);
    first.handle.update({ enabled: false, onLongPress: vi.fn() });
    expect(first.node.hasAttribute('data-long-press-feedback')).toBe(false);
    first.handle.destroy();
    const second = setup();
    second.dispatch('pointerdown');
    vi.advanceTimersByTime(450);
    second.handle.destroy();
    expect(second.node.hasAttribute('data-long-press-feedback')).toBe(false);
  });

  it('按住足够久后触发', () => {
    const { node, dispatch, fired } = setup();
    dispatch('pointerdown');
    vi.advanceTimersByTime(450);
    expect(fired).toEqual([{ source: 'press', pointerType: 'touch', target: node, x: 0, y: 0 }]);
  });

  it('按住期间滑动超过容差则取消', () => {
    const { dispatch, fired } = setup();
    dispatch('pointerdown');
    dispatch('pointermove', { clientX: 0, clientY: 24 });
    vi.advanceTimersByTime(450);
    expect(fired).toHaveLength(0);
  });

  it('容差内的抖动不影响触发', () => {
    const { dispatch, fired } = setup();
    dispatch('pointerdown');
    dispatch('pointermove', { clientX: 3, clientY: 3 });
    vi.advanceTimersByTime(450);
    expect(fired).toHaveLength(1);
  });

  it('默认不响应鼠标按住', () => {
    const { node, dispatch, fired } = setup();
    dispatch('pointerdown', { pointerType: 'mouse' });
    expect(node.hasAttribute('data-long-press-feedback')).toBe(false);
    vi.advanceTimersByTime(450);
    expect(fired).toHaveLength(0);
  });

  it('笔默认参与长按', () => {
    const { dispatch, fired } = setup();
    dispatch('pointerdown', { pointerType: 'pen' });
    vi.advanceTimersByTime(450);
    expect(fired[0]?.pointerType).toBe('pen');
  });

  it('长按后吞掉系统补发的 contextmenu', () => {
    const { dispatch, fired } = setup();
    dispatch('pointerdown', { pointerType: 'pen' });
    vi.advanceTimersByTime(450);
    const event = dispatch('contextmenu');
    expect(event.preventDefault).toHaveBeenCalled();
    expect(fired).toHaveLength(1);
  });

  it('去重窗口过期后 contextmenu 恢复正常', () => {
    const { dispatch, fired } = setup();
    dispatch('pointerdown', { pointerType: 'pen' });
    vi.advanceTimersByTime(450);
    dispatch('contextmenu');
    dispatch('pointerup');
    vi.advanceTimersByTime(1000);
    dispatch('contextmenu');
    expect(fired).toHaveLength(2);
  });

  it('keyboard-only 只放行键盘触发的菜单键', () => {
    const { node, dispatch, fired } = setup({ contextMenu: 'keyboard-only' });
    dispatch('contextmenu', { detail: 1, button: 2 });
    expect(fired).toHaveLength(0);
    dispatch('contextmenu', { detail: 0, button: 0 });
    expect(fired).toEqual([{ source: 'contextmenu', pointerType: null, target: node, x: 0, y: 0 }]);
  });

  it('long-press-only 不接管鼠标右键，只抑制触摸长按带来的菜单事件', () => {
    const { dispatch, fired } = setup({ contextMenu: 'long-press-only' });
    const rightClick = () => dispatch('contextmenu', { pointerType: 'mouse', detail: 0, button: 2 });
    expect(rightClick().preventDefault).not.toHaveBeenCalled();
    expect(fired).toHaveLength(0);

    dispatch('pointerdown');
    expect(dispatch('contextmenu').preventDefault).toHaveBeenCalledOnce();
    expect(fired).toHaveLength(0);
    vi.advanceTimersByTime(450);
    expect(fired.map((event) => event.source)).toEqual(['press']);
    dispatch('pointerup');
    expect(rightClick().preventDefault).not.toHaveBeenCalled();
    expect(dispatch('contextmenu').preventDefault).toHaveBeenCalledOnce();
    expect(fired).toHaveLength(1);
  });

  it('enabled 为 false 时不触发', () => {
    const { dispatch, fired } = setup({ enabled: false });
    dispatch('pointerdown');
    vi.advanceTimersByTime(450);
    dispatch('contextmenu');
    expect(fired).toHaveLength(0);
  });

  it('接管长按期间关掉 iOS 系统 callout，停用时还回去', () => {
    // callout 不走 contextmenu 事件，只能靠 CSS 压掉，所以这里断言的是类名而非事件。
    const { node, handle } = setup();
    expect(node.classList.contains(TOUCH_CALLOUT_NONE_CLASS)).toBe(true);

    handle.update({ enabled: false, haptic: false, onLongPress: () => {} });
    expect(node.classList.contains(TOUCH_CALLOUT_NONE_CLASS)).toBe(false);

    handle.update({ enabled: true, haptic: false, onLongPress: () => {} });
    expect(node.classList.contains(TOUCH_CALLOUT_NONE_CLASS)).toBe(true);
  });

  it('初始即停用时不碰 callout', () => {
    const { node } = setup({ enabled: false });
    expect(node.classList.contains(TOUCH_CALLOUT_NONE_CLASS)).toBe(false);
  });

  it('destroy 后解绑全部监听', () => {
    const { handle, dispatch, listeners, documentListeners, node } = setup();
    dispatch('pointerdown');
    handle.destroy();
    for (const set of listeners.values()) expect(set.size).toBe(0);
    for (const set of documentListeners.values()) expect(set.size).toBe(0);
    expect(node.classList.contains(TOUCH_CALLOUT_NONE_CLASS)).toBe(false);
  });
});

describe('createLongPressClickGuard', () => {
  it('只抑制紧随其后的一次点击', () => {
    const guard = createLongPressClickGuard();
    expect(guard.shouldSuppress()).toBe(false);
    guard.arm();
    expect(guard.shouldSuppress()).toBe(true);
    expect(guard.shouldSuppress()).toBe(false);
  });
});
