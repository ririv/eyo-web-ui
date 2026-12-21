// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import ConversationScrollTestHarness from './ConversationScrollTestHarness.svelte';
import type { BridgeClient } from '$lib/appServer';
import { readReadingPosition, writeReadingPosition } from './readingPosition';

let host: HTMLElement;
let component: ReturnType<typeof mount> | null = null;
let animationCallbacks: FrameRequestCallback[];
let resizeCallbacks: (() => void)[];

beforeEach(() => {
  localStorage.clear();
  host = document.createElement('div');
  document.body.append(host);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  animationCallbacks = [];
  resizeCallbacks = [];
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    animationCallbacks.push(callback);
    return animationCallbacks.length;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resizeCallbacks.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  if (component) void unmount(component);
  component = null;
  host.remove();
  vi.unstubAllGlobals();
});

function setupScrollGeometry(
  props: {
    initialThreadId?: string;
    history?: boolean;
    bridge?: BridgeClient;
    distinctReadingAnchors?: boolean;
    cachedTurnCount?: number;
  } = {},
) {
  component = mount(ConversationScrollTestHarness, { target: host, props });
  flushSync();

  const container = host.querySelector<HTMLDivElement>('[data-testid="container"]');
  const target = host.querySelector<HTMLDivElement>('[data-testid="target"]');
  const showBottom = host.querySelector<HTMLOutputElement>('[data-testid="show-bottom"]');
  if (!container || !target || !showBottom) throw new Error('滚动测试结构不完整');

  let scrollTop = 1000;
  let scrollHeight = 1500;
  let clientHeight = 500;
  Object.defineProperties(container, {
    clientHeight: { configurable: true, get: () => clientHeight },
    scrollHeight: { configurable: true, get: () => scrollHeight },
    scrollTop: {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = Math.min(Math.max(0, value), Math.max(0, scrollHeight - clientHeight));
      },
    },
  });
  const setContentHeight = (height: number) => {
    scrollHeight = height;
    scrollTop = Math.min(scrollTop, Math.max(0, height - clientHeight));
  };
  /** 模拟展开/收起等只改变尺寸、不派发 scroll 的布局变化；浏览器会把越界位置钳制回底部。 */
  const resizeContent = (height: number) => {
    setContentHeight(height);
    resizeCallbacks.forEach((callback) => callback());
    animationCallbacks.splice(0).forEach((callback) => callback(performance.now()));
    flushSync();
  };
  container.getBoundingClientRect = () => ({
    top: 0,
    bottom: 500,
    left: 0,
    right: 300,
    width: 300,
    height: 500,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  target.getBoundingClientRect = () => ({
    top: -100,
    bottom: 0,
    left: 0,
    right: 300,
    width: 300,
    height: 100,
    x: 0,
    y: -100,
    toJSON: () => ({}),
  });
  host.querySelector<HTMLElement>('[data-testid="reading-anchor"]')!.getBoundingClientRect =
    () => ({
      ...container.getBoundingClientRect(),
      top: -scrollTop,
      bottom: scrollHeight - scrollTop,
      height: scrollHeight,
    });
  const resizeViewport = (height: number) => {
    clientHeight = height;
    scrollTop = Math.min(scrollTop, Math.max(0, scrollHeight - height));
    resizeCallbacks.forEach((callback) => callback());
    flushSync();
  };
  return { container, target, showBottom, setContentHeight, resizeContent, resizeViewport };
}

describe('conversationScroll', () => {
  it('首屏只挂载最近轮次，追加不挤出旧正文，本地历史用完才分页', async () => {
    const loadHistory = vi.fn(async () => {});
    const { container, setContentHeight } = setupScrollGeometry({
      initialThreadId: 'a', history: true, cachedTurnCount: 35,
      bridge: { loadHistory } as unknown as BridgeClient,
    });
    await tick();
    await tick();
    const sections = () => container.querySelectorAll('[data-reading-anchor^="turn:"]').length;
    const history = [...host.querySelectorAll('button')].find((button) => button.textContent === '历史')!;
    const append = [...host.querySelectorAll('button')].find((button) => button.textContent === '追加轮次')!;
    expect(sections()).toBe(16);
    flushSync(() => append.click());
    expect(sections()).toBe(17);

    container.scrollTop = 300;
    expect(container.querySelector('[data-reading-anchor="turn:19"]')).not.toBeNull();
    flushSync(() => history.click());
    setContentHeight(2100);
    await vi.waitFor(() => expect(container.scrollTop).toBe(900));
    expect(sections()).toBe(33);
    expect(loadHistory).not.toHaveBeenCalled();

    await click('会话 B');
    expect(sections()).toBe(16);
    await click('会话 A');
    expect(sections()).toBe(33);
    expect(container.scrollTop).toBe(900);

    flushSync(() => history.click());
    await vi.waitFor(() =>
      expect(host.querySelector('[data-testid="loading-history"]')?.textContent).toBe('false'),
    );
    expect(sections()).toBe(36);
    expect(loadHistory).not.toHaveBeenCalled();
    flushSync(() => history.click());
    expect(loadHistory).toHaveBeenCalledExactlyOnceWith('a', 'older');
  });

  it('冷恢复的阅读锚点在已缓存的旧轮次时，不请求后端历史', async () => {
    writeReadingPosition(localStorage, 'a', { type: 'reading', anchorId: 'turn:2', offset: -100 });
    const loadHistory = vi.fn(async () => {});
    const { container } = setupScrollGeometry({
      initialThreadId: 'a', history: true, cachedTurnCount: 35,
      bridge: { loadHistory } as unknown as BridgeClient,
    });
    await vi.waitFor(() => {
      expect(host.querySelector('[data-testid="restoring-position"]')?.textContent).toBe('false');
      expect(container.querySelector('[data-reading-anchor="turn:2"]')).not.toBeNull();
    });
    expect(loadHistory).not.toHaveBeenCalled();
  });

  it('分页失败保留现有消息位置，手动重试后清除分页错误', async () => {
    const loadHistory = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    const { container } = setupScrollGeometry({
      initialThreadId: 'a', history: true, bridge: { loadHistory } as unknown as BridgeClient,
    });
    await vi.waitFor(() => {
      flushSync();
      expect(host.querySelector('[data-testid="restoring-position"]')?.textContent).toBe('false');
    });
    const historyButton = [...host.querySelectorAll('button')].find((button) => button.textContent === '历史')!;
    const failure = host.querySelector('[data-testid="history-failure"]')!;
    const top = container.scrollTop;
    historyButton.click();
    await vi.waitFor(() => { flushSync(); expect(failure.textContent).toBe('pagination'); });
    expect(container.scrollTop).toBe(top);
    expect(loadHistory).toHaveBeenCalledExactlyOnceWith('a', 'older');
    historyButton.click();
    await vi.waitFor(() => { flushSync(); expect(failure.textContent).toBe(''); });
    expect(loadHistory).toHaveBeenCalledTimes(2);
  });
  it('冷恢复的锚点在旧历史页时只读分页后定位', async () => {
    writeReadingPosition(localStorage, 'a', {
      type: 'reading',
      anchorId: 'older-turn',
      offset: -300,
    });
    const loadHistory = vi.fn(async () => {
      host.querySelector<HTMLElement>('[data-testid="reading-anchor"]')!.dataset.readingAnchor =
        'older-turn';
    });
    const { container } = setupScrollGeometry({
      initialThreadId: 'a',
      history: true,
      bridge: { loadHistory } as unknown as BridgeClient,
    });
    await vi.waitFor(() => expect(container.scrollTop).toBe(300));
    expect(loadHistory).toHaveBeenCalledExactlyOnceWith('a', 'older');
  });

  it('切换会话后迟到的阅读恢复不得抢回新会话位置', async () => {
    writeReadingPosition(localStorage, 'a', {
      type: 'reading',
      anchorId: 'older-turn',
      offset: -300,
    });
    let finish!: () => void;
    const loadHistory = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { container } = setupScrollGeometry({
      initialThreadId: 'a',
      history: true,
      bridge: { loadHistory } as unknown as BridgeClient,
    });
    await vi.waitFor(() => expect(loadHistory).toHaveBeenCalledOnce());
    await click('会话 B');
    container.scrollTop = 600;
    container.dispatchEvent(new Event('scroll'));
    finish();
    await tick();
    await tick();
    expect(container.scrollTop).toBe(600);
  });

  it('用户触摸中断尚未完成的阅读恢复', async () => {
    writeReadingPosition(localStorage, 'a', {
      type: 'reading',
      anchorId: 'older-turn',
      offset: -300,
    });
    let finish!: () => void;
    const loadHistory = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { container } = setupScrollGeometry({
      initialThreadId: 'a',
      history: true,
      bridge: { loadHistory } as unknown as BridgeClient,
    });
    await vi.waitFor(() => expect(loadHistory).toHaveBeenCalledOnce());
    container.dispatchEvent(new Event('pointerdown'));
    container.scrollTop = 650;
    finish();
    await tick();
    await tick();
    expect(container.scrollTop).toBe(650);
  });
  it('WebView 页面重建后恢复阅读锚点，不回到底部', async () => {
    const first = setupScrollGeometry({ initialThreadId: 'a' });
    await tick();
    await tick();
    first.container.scrollTop = 420;
    first.container.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('pagehide'));
    await unmount(component!);
    component = null;
    const restored = setupScrollGeometry({ initialThreadId: 'a' });
    await tick();
    await tick();
    flushSync();
    expect(restored.container.scrollTop).toBe(420);
    expect(restored.showBottom.textContent).toBe('true');
  });

  it('连续滚动时不查询阅读锚点，停滑后只保存一次最新位置', async () => {
    const { container } = setupScrollGeometry({ initialThreadId: 'a' });
    await tick();
    await tick();
    const query = vi.spyOn(container, 'querySelectorAll');
    vi.useFakeTimers();
    try {
      for (const top of [950, 800, 510, 420]) {
        container.scrollTop = top;
        container.dispatchEvent(new Event('scroll'));
        vi.advanceTimersByTime(40);
      }
      expect(query).not.toHaveBeenCalled();
      expect(readReadingPosition(localStorage, 'a')).toBeUndefined();

      vi.advanceTimersByTime(160);
      expect(query).toHaveBeenCalledExactlyOnceWith('[data-reading-anchor]');
      expect(readReadingPosition(localStorage, 'a')).toEqual({
        type: 'reading', anchorId: 'test-turn', offset: -420,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('停滑计时尚未结束时切换会话，保存旧正文而不是新正文的锚点', async () => {
    const { container } = setupScrollGeometry({
      initialThreadId: 'a', distinctReadingAnchors: true,
    });
    await tick();
    await tick();
    container.scrollTop = 410;
    container.dispatchEvent(new Event('scroll'));
    expect(readReadingPosition(localStorage, 'a')).toBeUndefined();

    const openSecond = [...host.querySelectorAll('button')].find((button) => button.textContent === '会话 B')!;
    flushSync(() => openSecond.click());
    expect(container.querySelector('[data-reading-anchor="b"]')).not.toBeNull();
    expect(readReadingPosition(localStorage, 'a')).toEqual({
      type: 'reading', anchorId: 'a', offset: -410,
    });
  });

  it('页面进入后台时立即保存尚未到达停滑计时的位置', async () => {
    const { container } = setupScrollGeometry({ initialThreadId: 'a' });
    await tick();
    await tick();
    container.scrollTop = 380;
    container.dispatchEvent(new Event('scroll'));
    expect(readReadingPosition(localStorage, 'a')).toBeUndefined();

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    try {
      document.dispatchEvent(new Event('visibilitychange'));
      expect(readReadingPosition(localStorage, 'a')).toEqual({
        type: 'reading', anchorId: 'test-turn', offset: -380,
      });
    } finally {
      visibility.mockRestore();
    }
  });

  it('重建前跟随最新消息时仍恢复到底部', async () => {
    setupScrollGeometry({ initialThreadId: 'a' });
    await tick();
    await tick();
    window.dispatchEvent(new Event('pagehide'));
    await unmount(component!);
    component = null;
    const restored = setupScrollGeometry({ initialThreadId: 'a' });
    await tick();
    await tick();
    expect(restored.container.scrollTop).toBe(1000);
  });
  it('键盘逐帧改变视口时，在绘制前贴底，不再排队下一帧追赶', async () => {
    const { container, showBottom, resizeViewport } = setupScrollGeometry();
    await tick();
    for (const height of [480, 430, 360, 300, 340, 410, 500]) {
      resizeViewport(height);
      expect(container.scrollTop).toBe(1500 - height);
      expect(animationCallbacks).toHaveLength(0);
      expect(showBottom.textContent).toBe('false');
    }
  });

  it('键盘弹出和收起不把阅读历史的用户拉回底部', async () => {
    const { container, showBottom, resizeViewport } = setupScrollGeometry();
    await tick();
    container.scrollTop = 400;
    container.dispatchEvent(new Event('scroll'));
    for (const height of [400, 300, 500]) {
      resizeViewport(height);
      expect(container.scrollTop).toBe(400);
      expect(showBottom.textContent).toBe('true');
      expect(animationCallbacks).toHaveLength(0);
    }
  });

  it('超过一屏的新内容先触发浏览器滚动事件，也继续跟随最新消息', async () => {
    const { container, showBottom, setContentHeight, resizeContent } = setupScrollGeometry();
    await tick();
    resizeContent(1500);
    setContentHeight(3600);
    container.scrollTop = 1080;
    container.dispatchEvent(new Event('scroll'));
    expect(container.scrollTop).toBe(3100);

    resizeContent(3900);
    expect(container.scrollTop).toBe(3400);
    expect(showBottom.textContent).toBe('false');
  });

  it('长内容进来前主动上滑，布局通知晚到也不会抢回位置', async () => {
    const { container, showBottom, setContentHeight, resizeContent } = setupScrollGeometry();
    await tick();
    container.dispatchEvent(new WheelEvent('wheel', { deltaY: -80 }));
    setContentHeight(3600);
    container.scrollTop = 920;
    container.dispatchEvent(new Event('scroll'));
    resizeContent(3900);
    expect(container.scrollTop).toBe(920);
    expect(showBottom.textContent).toBe('true');
  });

  it.each([
    { height: 4000, pin: 1300, deltas: [200, 200] },
    { height: 5000, pin: 2900, deltas: [2000] },
    { height: 500, pin: 0, deltas: [100] },
  ])('滚轮停靠在 $pin，剩余位移进框内（正文高度 $height）', async ({ height, pin, deltas }) => {
    const { container, setContentHeight } = setupScrollGeometry();
    await tick();
    setContentHeight(height);
    container.getBoundingClientRect = () => ({ top: 0, bottom: 500, height: 500 }) as DOMRect;
    const area = document.createElement('div');
    area.dataset.nestedScroll = '';
    Object.defineProperties(area, {
      scrollHeight: { value: 900 },
      clientHeight: { value: 400 },
    });
    area.getBoundingClientRect = () =>
      ({ top: pin - container.scrollTop, bottom: pin + 400 - container.scrollTop }) as DOMRect;
    container.appendChild(area);
    animationCallbacks.length = 0;

    const ticks = deltas.map((deltaY) => new WheelEvent('wheel', { deltaY, cancelable: true }));
    let maxPage = 0;
    for (const event of ticks) container.dispatchEvent(event);
    for (let frame = 0; frame < 60 && animationCallbacks.length; frame += 1) {
      animationCallbacks.shift()?.(frame * 16);
      maxPage = Math.max(maxPage, container.scrollTop);
    }

    expect(ticks.every((event) => event.defaultPrevented)).toBe(true);
    expect(maxPage).toBe(pin);
    expect(container.scrollTop).toBe(pin);
    expect(area.scrollTop).toBeCloseTo(100, 0);
  });

  it('存在长思考时仍放行横向滚动和触控板缩放', async () => {
    const { container } = setupScrollGeometry();
    await tick();
    const area = container.appendChild(document.createElement('div'));
    area.dataset.nestedScroll = '';
    Object.defineProperties(area, { scrollHeight: { value: 800 }, clientHeight: { value: 300 } });
    for (const options of [{ deltaX: 120 }, { ctrlKey: true, deltaY: -120 }]) {
      const event = new WheelEvent('wheel', { ...options, cancelable: true });
      container.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(container.scrollTop).toBe(1000);
    expect(area.scrollTop).toBe(0);
  });

  it('在展开的工具输出内滚动，不会暂停聊天列表的跟随', async () => {
    const { container, resizeContent } = setupScrollGeometry();
    await tick();
    const detail = document.createElement('div');
    detail.dataset.toolDetailScroll = '';
    Object.defineProperties(detail, {
      scrollHeight: { value: 600 },
      clientHeight: { value: 150 },
    });
    container.appendChild(detail);
    detail.scrollTop = 200;
    detail.dispatchEvent(new WheelEvent('wheel', { deltaY: -80, bubbles: true }));
    resizeContent(3600);
    expect(container.scrollTop).toBe(3100);

    // 到顶部后滚轮会传给正文，应提前解除贴底跟随。
    detail.scrollTop = 0;
    detail.dispatchEvent(new WheelEvent('wheel', { deltaY: -80, bubbles: true }));
    resizeContent(3900);
    expect(container.scrollTop).toBe(3100);
  });

  it('短内容在键盘缩小时变为可滚动内容，仍在绘制前跟随到底', async () => {
    const { container, showBottom, resizeContent, resizeViewport } = setupScrollGeometry();
    await tick();
    resizeContent(400);
    expect(container.scrollTop).toBe(0);
    for (const height of [450, 350, 280, 350, 500]) {
      resizeViewport(height);
      expect(container.scrollTop).toBe(Math.max(0, 400 - height));
      expect(showBottom.textContent).toBe('false');
      expect(animationCallbacks).toHaveLength(0);
    }
  });

  it('阅读历史时流式内容增长与键盘缩放交错，不覆盖阅读位置', async () => {
    const { container, showBottom, resizeContent, resizeViewport } = setupScrollGeometry();
    await tick();
    container.scrollTop = 400;
    container.dispatchEvent(new Event('scroll'));
    for (const [contentHeight, viewportHeight] of [
      [1600, 400],
      [1800, 300],
      [2000, 500],
    ]) {
      resizeContent(contentHeight);
      resizeViewport(viewportHeight);
      expect(container.scrollTop).toBe(400);
      expect(showBottom.textContent).toBe('true');
      expect(animationCallbacks).toHaveLength(0);
    }
  });

  it('残余惯性事件不会取消回底动画', async () => {
    const { container, showBottom } = setupScrollGeometry();
    container.scrollTop = 700;
    container.dispatchEvent(new Event('scroll'));
    await click('到底部');
    container.scrollTop = 650;
    container.dispatchEvent(new Event('scroll'));
    animationCallbacks.shift()?.(performance.now() + 30);
    container.scrollTop -= 20;
    container.dispatchEvent(new Event('scroll'));
    animationCallbacks.shift()?.(performance.now() + 1000);
    flushSync();
    expect(container.scrollTop).toBe(1000);
    expect(showBottom.textContent).toBe('false');
  });

  it.each(['pointerdown', 'touchstart', 'wheel', 'keydown'])(
    '新的 %s 输入仍然可以中断回底动画',
    async (type) => {
      const { container, showBottom } = setupScrollGeometry();
      container.scrollTop = 700;
      container.dispatchEvent(new Event('scroll'));
      await click('到底部');
      const event =
        type === 'wheel'
          ? new WheelEvent(type, { deltaY: 24 })
          : type === 'keydown'
            ? new KeyboardEvent(type, { key: 'PageUp', bubbles: true })
            : new Event(type, { bubbles: true });
      if (type === 'touchstart')
        Object.defineProperty(event, 'touches', { value: [{ clientY: 200 }] });
      container.dispatchEvent(event);
      animationCallbacks.shift()?.(performance.now() + 1000);
      flushSync();
      expect(container.scrollTop).toBe(700);
      expect(showBottom.textContent).toBe('true');
    },
  );

  async function click(text: string) {
    Array.from(host.querySelectorAll('button'))
      .find((button) => button.textContent === text)!
      .click();
    flushSync();
    await tick();
    flushSync();
    await vi.waitFor(() =>
      expect(host.querySelector('[data-testid="restoring-position"]')?.textContent).toBe('false'),
    );
  }

  it('返回会话恢复阅读位置，贴底的会话仍跟随最新内容', async () => {
    const { container, showBottom } = setupScrollGeometry({
      initialThreadId: 'a',
    });
    await tick();
    container.scrollTop = 400;
    container.dispatchEvent(new Event('scroll'));
    await click('会话 B');
    expect(container.scrollTop).toBe(1000);
    await click('会话 A');
    expect(container.scrollTop).toBe(400);
    expect(showBottom.textContent).toBe('true');
    await click('流式更新');
    expect(container.scrollTop).toBe(400);
    await click('会话 B');
    expect(container.scrollTop).toBe(1000);
    expect(showBottom.textContent).toBe('false');
  });

  it.each(['resolve', 'reject'] as const)('旧历史请求 %s 不清理新会话请求', async (outcome) => {
    let resolveA!: () => void;
    let rejectA!: (reason: Error) => void;
    let resolveB!: () => void;
    const loadHistory = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve, reject) => {
            resolveA = resolve;
            rejectA = reject;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveB = resolve;
          }),
      );
    const { container } = setupScrollGeometry({
      initialThreadId: 'a',
      history: true,
      bridge: { loadHistory } as unknown as BridgeClient,
    });
    await tick();
    await click('历史');
    await click('会话 B');
    container.scrollTop = 300;
    container.dispatchEvent(new Event('scroll'));
    await click('历史');
    if (outcome === 'resolve') resolveA();
    else rejectA(new Error('late A failure'));
    await tick();
    await tick();
    expect(host.querySelector('[data-testid="loading-history"]')?.textContent).toBe('true');
    expect(container.scrollTop).toBe(300);
    resolveB();
    await tick();
    await tick();
    flushSync();
    await vi.waitFor(() =>
      expect(host.querySelector('[data-testid="loading-history"]')?.textContent).toBe('false'),
    );
    expect(container.scrollTop).toBe(300);
  });
  it('生成期间向上滚轮会在滚动发生前暂停跟随', () => {
    const { container, showBottom, resizeContent } = setupScrollGeometry();

    container.dispatchEvent(new WheelEvent('wheel', { deltaY: -24 }));
    flushSync();
    expect(showBottom.textContent).toBe('false');
    resizeContent(1800);

    expect(container.scrollTop).toBe(1000);
    expect(showBottom.textContent).toBe('true');
  });

  it('生成期间向下滑动手指会在滚动发生前暂停跟随', () => {
    const { container, showBottom, resizeContent } = setupScrollGeometry();
    const touch = (type: string, clientY: number) => {
      const event = new Event(type, { bubbles: true });
      Object.defineProperty(event, 'touches', {
        value: type === 'touchend' ? [] : [{ clientY }],
      });
      return event;
    };

    container.dispatchEvent(touch('touchstart', 200));
    container.dispatchEvent(touch('touchmove', 240));
    resizeContent(1800);

    expect(container.scrollTop).toBe(1000);
    expect(showBottom.textContent).toBe('true');
  });

  it('内容不足一屏时，向上手势不会出现回到底部按钮', () => {
    const { container, showBottom } = setupScrollGeometry();
    Object.defineProperty(container, 'scrollHeight', { configurable: true, value: 500 });
    const touch = (type: string, clientY: number) => {
      const event = new Event(type, { bubbles: true });
      Object.defineProperty(event, 'touches', { value: [{ clientY }] });
      return event;
    };

    container.dispatchEvent(touch('touchstart', 200));
    container.dispatchEvent(touch('touchmove', 260));
    container.dispatchEvent(new WheelEvent('wheel', { deltaY: -24 }));
    flushSync();

    expect(showBottom.textContent).toBe('false');
  });

  it('收起内容后不足一屏时，回到底部按钮随之消失', () => {
    const { container, showBottom, resizeContent } = setupScrollGeometry();
    container.scrollTop = 600;
    container.dispatchEvent(new Event('scroll'));
    flushSync();
    expect(showBottom.textContent).toBe('true');

    resizeContent(400);

    expect(showBottom.textContent).toBe('false');
  });

  it('用户上滑后会撤销已经排队的自动到底部写入', async () => {
    const { container, showBottom } = setupScrollGeometry();
    await tick();

    host.querySelector<HTMLButtonElement>('button[aria-label="流式更新"]')?.click();
    flushSync();
    container.dispatchEvent(new WheelEvent('wheel', { deltaY: -24 }));
    container.scrollTop = 700;
    container.dispatchEvent(new Event('scroll'));
    await tick();
    flushSync();

    expect(container.scrollTop).toBe(700);
    expect(showBottom.textContent).toBe('true');
  });

  it('从底部轻微上滑也会立即停止跟随', async () => {
    const { container, showBottom } = setupScrollGeometry();
    container.dispatchEvent(new Event('scroll'));
    await tick();

    container.dispatchEvent(new WheelEvent('wheel', { deltaY: -24 }));
    container.scrollTop = 950;
    container.dispatchEvent(new Event('scroll'));
    await tick();
    flushSync();

    expect(container.scrollTop).toBe(950);
    expect(showBottom.textContent).toBe('true');
  });

  it('向最新消息滚动时不会吸走最后 80px，真正到底后才恢复跟随', async () => {
    const { container, showBottom, resizeContent } = setupScrollGeometry();
    await tick();

    async function scrollTo(top: number) {
      container.scrollTop = top;
      container.dispatchEvent(new Event('scroll'));
      await tick();
      flushSync();
    }

    await scrollTo(760);
    await scrollTo(920);
    expect(container.scrollTop).toBe(920);
    expect(showBottom.textContent).toBe('true');
    resizeContent(1700);
    expect(container.scrollTop).toBe(920);

    await scrollTo(1199);
    expect(showBottom.textContent).toBe('false');
    resizeContent(1850);
    expect(container.scrollTop).toBe(1350);
    expect(showBottom.textContent).toBe('false');
  });

  it('以元素为锚点更新布局时会暂停贴底', async () => {
    const { container, showBottom, resizeContent } = setupScrollGeometry();

    host.querySelector<HTMLButtonElement>('button[aria-label="保持位置更新"]')?.click();
    await tick();
    resizeContent(1800);

    expect(container.scrollTop).toBe(1000);
    expect(showBottom.textContent).toBe('true');
  });

  it.each([
    ['展开过程', '收起过程'],
    ['编辑历史消息', '取消编辑'],
  ])('贴底时「%s」固定锚点，「%s」回到底部后重新跟随', async (open, close) => {
    const { container, target, showBottom, resizeContent } = setupScrollGeometry();
    await tick();
    const rect = target.getBoundingClientRect();
    target.getBoundingClientRect = () => ({ ...rect, top: 1260 - container.scrollTop });

    for (let i = 0; i < 2; i += 1) {
      await click(open);
      for (let frame = 1; frame <= 16; frame += 1) {
        if (frame === 14) container.scrollTop += 200;
        resizeContent(1500 + frame * 125);
        expect(container.scrollTop).toBe(1000);
      }
      expect(showBottom.textContent).toBe('true');

      await click(close);
      resizeContent(1900);
      expect(showBottom.textContent).toBe('true');
      resizeContent(1500);
      expect(container.scrollTop).toBe(1000);
      expect(showBottom.textContent).toBe('false');
    }

    resizeContent(1600);
    expect(container.scrollTop).toBe(1100);
    expect(showBottom.textContent).toBe('false');
  });

  it.each([
    ['展开过程', '收起过程'],
    ['编辑历史消息', '取消编辑'],
  ])('「%s」后主动上滑，「%s」及后续内容增长不会拉回底部', async (open, close) => {
    const { container, showBottom, resizeContent } = setupScrollGeometry();
    await tick();
    await click(open);
    resizeContent(3500);

    container.dispatchEvent(new WheelEvent('wheel', { deltaY: -200 }));
    container.scrollTop = 800;
    container.dispatchEvent(new Event('scroll'));
    await click(close);
    resizeContent(1500);
    resizeContent(1600);
    expect(container.scrollTop).toBe(800);
    expect(showBottom.textContent).toBe('true');
  });

  it('生成时过程和正文高度变化，保持贴底且不显示回底箭头', async () => {
    const { container, showBottom, resizeContent } = setupScrollGeometry();
    await tick();
    for (const height of [1800, 3600, 3900, 1650, 1750]) {
      resizeContent(height);
      expect(container.scrollTop).toBe(height - 500);
      expect(showBottom.textContent).toBe('false');
    }
  });

  it('从底部附近定位时不会把动画首帧误判为继续跟随底部', async () => {
    const { container, showBottom } = setupScrollGeometry();

    host.querySelector<HTMLButtonElement>('button[aria-label="定位"]')?.click();
    await tick();
    await vi.waitFor(() => expect(animationCallbacks).toHaveLength(1));

    animationCallbacks.shift()?.(performance.now() + 30);
    container.dispatchEvent(new Event('scroll'));
    flushSync();
    expect(showBottom.textContent).toBe('true');

    animationCallbacks.shift()?.(performance.now() + 1000);
    flushSync();
    expect(container.scrollTop).toBe(700);
    expect(showBottom.textContent).toBe('true');
  });

  it('回到底部按钮平滑滚动，并在完成后恢复跟随最新消息', async () => {
    const { container, showBottom } = setupScrollGeometry();
    container.scrollTop = 700;
    container.dispatchEvent(new Event('scroll'));

    host.querySelector<HTMLButtonElement>('button[aria-label="到底部"]')?.click();
    await tick();
    await vi.waitFor(() => expect(animationCallbacks).toHaveLength(1));

    animationCallbacks.shift()?.(performance.now() + 30);
    container.dispatchEvent(new Event('scroll'));
    flushSync();
    expect(showBottom.textContent).toBe('true');

    animationCallbacks.shift()?.(performance.now() + 1000);
    flushSync();
    expect(container.scrollTop).toBe(1000);
    expect(showBottom.textContent).toBe('false');
  });

  it('回底动画尚未完成时弹出键盘，仍滚到缩小后的视口底部', async () => {
    const { container, showBottom, resizeViewport } = setupScrollGeometry();
    container.scrollTop = 700;
    container.dispatchEvent(new Event('scroll'));
    await click('到底部');
    await vi.waitFor(() => expect(animationCallbacks).toHaveLength(1));

    animationCallbacks.shift()?.(performance.now() + 40);
    resizeViewport(300);
    animationCallbacks.shift()?.(performance.now() + 1000);
    flushSync();
    expect(container.scrollTop).toBe(1200);
    expect(showBottom.textContent).toBe('false');
  });
});
