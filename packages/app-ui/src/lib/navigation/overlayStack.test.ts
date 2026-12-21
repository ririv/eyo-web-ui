import { describe, expect, it, vi } from 'vitest';
import { createOverlayStack, type OverlayStackHost } from './overlayStack';

/**
 * 最小历史栈模型，同时覆盖同步派发和浏览器异步退栈。
 */
function createFakeHost(deferred = false) {
  const entries: unknown[] = [{ route: 'initial' }];
  let index = 0;
  const listeners = new Set<EventListener>();
  const pending: Array<() => void> = [];

  const emit = () => {
    const event = { state: entries[index] } as PopStateEvent;
    for (const listener of listeners) listener(event);
  };

  const host: OverlayStackHost & {
    position: () => number;
    navigate: (route: string) => void;
    pressBack: () => void;
    flushBack: () => void;
  } = {
    addEventListener: ((_type: string, listener: EventListener) => {
      listeners.add(listener);
    }) as Window['addEventListener'],
    removeEventListener: ((_type: string, listener: EventListener) => {
      listeners.delete(listener);
    }) as Window['removeEventListener'],
    history: {
      get state() {
        return entries[index];
      },
      pushState(state: unknown) {
        entries.splice(index + 1);
        entries.push(state);
        index += 1;
      },
      back() {
        const complete = () => {
          if (index === 0) return;
          index -= 1;
          emit();
        };
        if (deferred) pending.push(complete);
        else complete();
      },
    } as OverlayStackHost['history'],
    /** 当前指针位置。back() 只移动指针，不删除条目，浏览器也是如此。 */
    position: () => index,
    flushBack: () => {
      while (pending.length) pending.shift()!();
    },
    navigate: (route: string) => {
      entries.splice(index + 1);
      entries.push({ route });
      index += 1;
    },
    pressBack: () => {
      if (index === 0) return;
      index -= 1;
      emit();
    },
  };
  return host;
}

describe('overlayStack', () => {
  it('菜单退栈未完成时打开面板，关闭面板后仍留在原页面', () => {
    const host = createFakeHost(true);
    const stack = createOverlayStack(host);
    const closeMenu = stack.register({ dismiss: vi.fn() });
    closeMenu();
    const closePanel = stack.register({ dismiss: vi.fn() });
    host.flushBack();
    expect(host.position()).toBe(1);
    closePanel();
    host.flushBack();
    expect(host.history.state).toEqual({ route: 'initial' });
    expect(stack.depth).toBe(0);
  });

  it('异步退栈期间连续关闭多个浮层不会残留哨兵', () => {
    const host = createFakeHost(true);
    const stack = createOverlayStack(host);
    const closeFirst = stack.register({ dismiss: vi.fn() });
    const closeSecond = stack.register({ dismiss: vi.fn() });
    closeSecond();
    closeFirst();
    host.flushBack();
    expect(host.position()).toBe(0);
    expect(stack.depth).toBe(0);
  });
  it('返回键关掉最上层浮层，而不是离开当前页面', () => {
    const host = createFakeHost();
    const stack = createOverlayStack(host);
    const dismiss = vi.fn();

    stack.register({ dismiss });
    expect(stack.depth).toBe(1);

    host.pressBack();

    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(stack.depth).toBe(0);
    // 哨兵被消费掉，底下的路由记录原封不动。
    expect(host.history.state).toEqual({ route: 'initial' });
  });

  it('宿主返回键直接关掉最上层浮层并退掉它的哨兵', () => {
    const host = createFakeHost();
    const stack = createOverlayStack(host);
    const first = vi.fn();
    const second = vi.fn();
    stack.register({ dismiss: first });
    const unregisterSecond = stack.register({ dismiss: second });

    expect(stack.dismissTop()).toBe(true);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(host.position()).toBe(1);

    // 浮层关闭时组件仍会注销自己，不能再多退一条历史。
    unregisterSecond();
    expect(stack.dismissTop()).toBe(true);
    expect(stack.dismissTop()).toBe(false);
    expect(host.history.state).toEqual({ route: 'initial' });
  });

  it('多层浮层按后开先关的顺序响应返回键', () => {
    const host = createFakeHost();
    const stack = createOverlayStack(host);
    const first = vi.fn();
    const second = vi.fn();

    stack.register({ dismiss: first });
    stack.register({ dismiss: second });

    host.pressBack();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();

    host.pressBack();
    expect(first).toHaveBeenCalledTimes(1);
    expect(stack.depth).toBe(0);
  });

  it('浮层自行关闭时退掉哨兵，历史深度回到打开前', () => {
    const host = createFakeHost();
    const stack = createOverlayStack(host);
    const before = host.position();

    const unregister = stack.register({ dismiss: vi.fn() });
    expect(host.position()).toBe(before + 1);

    unregister();

    expect(stack.depth).toBe(0);
    expect(host.position()).toBe(before);
    expect(host.history.state).toEqual({ route: 'initial' });
  });

  it('自行关闭退掉的哨兵不会连带关掉下一层', () => {
    const host = createFakeHost();
    const stack = createOverlayStack(host);
    const lower = vi.fn();

    stack.register({ dismiss: lower });
    const unregisterUpper = stack.register({ dismiss: vi.fn() });

    unregisterUpper();

    expect(lower).not.toHaveBeenCalled();
    expect(stack.depth).toBe(1);
  });

  it('返回键关闭后再注销不会重复退历史', () => {
    const host = createFakeHost();
    const stack = createOverlayStack(host);
    const unregister = stack.register({ dismiss: vi.fn() });

    host.pressBack();
    const positionAfterBack = host.position();

    // 组件卸载时通常还会再调一次注销。
    unregister();

    expect(host.position()).toBe(positionAfterBack);
    expect(host.history.state).toEqual({ route: 'initial' });
  });

  it('不按开启顺序关闭也不会错位', () => {
    const host = createFakeHost();
    const stack = createOverlayStack(host);
    const lower = vi.fn();
    const upper = vi.fn();

    const unregisterLower = stack.register({ dismiss: lower });
    stack.register({ dismiss: upper });

    // 底下那层先关：哨兵只是计数，退一条即可。
    unregisterLower();
    expect(stack.depth).toBe(1);

    host.pressBack();
    expect(upper).toHaveBeenCalledTimes(1);
    expect(lower).not.toHaveBeenCalled();
  });

  it('浮层打开期间发生路由跳转后，返回键能一次穿过残留的哨兵', () => {
    const host = createFakeHost();
    const stack = createOverlayStack(host);

    stack.register({ dismiss: vi.fn() });
    // 浮层还开着就换了路由，哨兵被埋在历史中间，已经退不掉了。
    host.navigate('next');
    stack.destroy();

    const fresh = createOverlayStack(host);
    host.pressBack(); // 退出 next，落到死哨兵上

    // 应该自动穿过死哨兵回到最初的路由，而不是停在那里让用户再按一次。
    expect(host.history.state).toEqual({ route: 'initial' });
    expect(fresh.depth).toBe(0);
  });

  it('没有浮层时返回键不做任何拦截', () => {
    const host = createFakeHost();
    createOverlayStack(host);

    host.navigate('next');
    host.pressBack();

    expect(host.history.state).toEqual({ route: 'initial' });
  });

  it('从浮层打开设置后，注销浮层不会撤销刚进入的路由', () => {
    const host = createFakeHost();
    const stack = createOverlayStack(host);
    const unregister = stack.register({ dismiss: vi.fn() });
    host.navigate('settings/models');
    unregister();
    expect(stack.depth).toBe(0);
    expect(host.history.state).toEqual({ route: 'settings/models' });
    host.pressBack();
    expect(host.history.state).toEqual({ route: 'initial' });
  });
});
