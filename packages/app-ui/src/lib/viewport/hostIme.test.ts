// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyHostImeAnimation,
  clearMockHostImeGeometry,
  installHostImeFocusTracking,
  setViewportGeometryOwner,
} from './hostIme';
import { installViewportLayout, viewportLayout, subscribeViewportGeometry } from './visualViewport';
import {
  sidebarTaskListViewport,
  SIDEBAR_TASK_LIST_AVAILABLE_HEIGHT,
} from '$lib/components/sidebar/sidebarTaskListViewport';

let dispose: () => void;
let pending: Map<number, FrameRequestCallback>;
let viewport: EventTarget & { height: number; offsetTop: number };
let shell: HTMLDivElement;
const value = (name: string) => document.documentElement.style.getPropertyValue(name);
const frame = (bottom: number) => ({
  viewportHeight: 800,
  bottom,
  safeBottom: 20,
  gestureLeft: 0,
  progress: 0.5,
  running: true,
});

beforeEach(() => {
  shell = document.createElement('div');
  document.body.append(shell);
  pending = new Map();
  let nextFrame = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    pending.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => pending.delete(id));
  viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0 });
  vi.stubGlobal('visualViewport', viewport);
  setViewportGeometryOwner('web');
  clearMockHostImeGeometry();
  dispose = installViewportLayout(shell);
});
afterEach(() => {
  dispose();
  shell.remove();
  setViewportGeometryOwner('web');
  clearMockHostImeGeometry();
  vi.unstubAllGlobals();
});

describe('Android IME 的单一视口几何', () => {
  it('系统左侧手势区可独立变化，不影响页面宽度和 IME 高度', () => {
    applyHostImeAnimation({ ...frame(20), gestureLeft: 30 });
    expect(value('--app-host-gesture-left')).toBe('30px');
    expect(shell.style.height).toBe('800px');
    expect(shell.style.width).toBe('');
    applyHostImeAnimation({ ...frame(20), gestureLeft: 18 });
    expect(value('--app-host-gesture-left')).toBe('18px');
    expect(shell.style.height).toBe('800px');
    clearMockHostImeGeometry();
    expect(value('--app-host-gesture-left')).toBe('0px');
  });

  it('侧栏搜索只限制任务列表高度，设置与聊天不随键盘开合', () => {
    const sidebar = document.createElement('aside');
    const input = document.createElement('input');
    const list = document.createElement('div');
    vi.spyOn(list, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 250, 200, 500));
    input.dataset.imeScope = 'sidebar';
    sidebar.append(input, list);
    shell.append(sidebar);
    const layout = sidebarTaskListViewport(list);
    const listHeight = () => list.style.getPropertyValue(SIDEBAR_TASK_LIST_AVAILABLE_HEIGHT);
    const chat = vi.fn();
    const unsubscribe = subscribeViewportGeometry(chat, 'shell');
    try {
      applyHostImeAnimation(frame(20));
      chat.mockClear();
      input.focus();
      applyHostImeAnimation(frame(120));
      applyHostImeAnimation(frame(300));
      expect(listHeight()).toBe('270px');
      expect(sidebar.style.height).toBe('');
      expect(shell.style.height).toBe('800px');
      input.blur();
      // 真机可能先收到无遮挡的终态，再收到收起动画的剩余帧。
      applyHostImeAnimation({ ...frame(20), running: false });
      applyHostImeAnimation(frame(180));
      expect(listHeight()).toBe('390px');
      expect(shell.style.height).toBe('800px');
      applyHostImeAnimation({ ...frame(20), running: false });
      expect(listHeight()).toBe('');
      expect(chat).not.toHaveBeenCalled();
    } finally {
      unsubscribe();
      layout.destroy();
    }
  });

  it('已经弹出键盘时从搜索切到聊天编辑框，同一遮挡几何立即交给根壳', () => {
    const search = document.createElement('input');
    search.dataset.imeScope = 'sidebar';
    const composer = document.createElement('textarea');
    shell.append(search, composer);
    const stopTracking = installHostImeFocusTracking();
    try {
      search.focus();
      applyHostImeAnimation(frame(300));
      expect(shell.style.height).toBe('800px');
      composer.focus();
      expect(shell.style.height).toBe('520px');
    } finally {
      stopTracking();
    }
  });

  it('逐帧高度只写外壳，不再发布会被整个页面继承的尺寸变量', () => {
    const rootWrites = vi.spyOn(document.documentElement.style, 'setProperty');
    for (const bottom of [100, 150, 200, 260]) applyHostImeAnimation(frame(bottom));
    expect(shell.style.height).toBe('560px');
    expect(value('--app-visual-viewport-height')).toBe('');
    expect(value('--app-visual-viewport-top')).toBe('');
    expect(rootWrites.mock.calls.map(([name]) => name)).toEqual(['--app-host-safe-bottom']);
    rootWrites.mockRestore();
  });

  it('副屏局部表面晚挂载也立即获得当前几何，销毁后解除订阅', () => {
    applyHostImeAnimation(frame(300));
    const surface = document.createElement('section');
    surface.style.height = '90px';
    const layout = viewportLayout(surface);
    expect(surface.style.height).toBe('520px');
    applyHostImeAnimation(frame(280));
    expect(surface.style.height).toBe('540px');
    expect(shell.style.height).toBe('540px');
    layout.destroy();
    applyHostImeAnimation(frame(100));
    expect(surface.style.height).toBe('90px');
  });

  it('尺寸消费者接收同一快照，不需要再次测量或等待下一帧', () => {
    const received: number[] = [];
    const unsubscribe = subscribeViewportGeometry(({ height }) => received.push(height));
    applyHostImeAnimation(frame(300));
    applyHostImeAnimation(frame(280));
    expect(received.slice(-2)).toEqual([520, 540]);
    unsubscribe();
    applyHostImeAnimation(frame(100));
    expect(received.at(-1)).toBe(540);
  });

  it('宿主帧立即生效并撤销浏览器确认帧，不再多等两帧', () => {
    expect(pending.size).toBe(1);
    applyHostImeAnimation(frame(300));
    expect(shell.style.height).toBe('520px');
    expect(shell.style.top).toBe('0px');
    expect(value('--app-host-safe-bottom')).toBe('20px');
    expect(value('--app-composer-safe-bottom')).toBe('');
    expect(pending.size).toBe(0);
  });

  it('浏览器迟到的缩放和滚动不能覆盖宿主键盘帧或重复扣高', () => {
    applyHostImeAnimation(frame(300));
    viewport.height = 500;
    viewport.offsetTop = 40;
    viewport.dispatchEvent(new Event('resize'));
    viewport.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    expect(pending.size).toBe(0);
    expect(shell.style.height).toBe('520px');
    expect(shell.style.top).toBe('0px');
  });

  it('键盘弹出、取消与收起都使用实际几何，不依赖动画进度猜方向', () => {
    for (const [bottom, height] of [
      [20, 800],
      [100, 720],
      [260, 560],
      [140, 680],
      [0, 800],
    ]) {
      applyHostImeAnimation(frame(bottom));
      expect(shell.style.height).toBe(`${height}px`);
    }
    expect(pending.size).toBe(0);
  });

  it('横竖屏使用新的宿主高度，导航栏不与 IME 相加', () => {
    applyHostImeAnimation({ ...frame(180), viewportHeight: 400, safeBottom: 24 });
    expect(shell.style.height).toBe('244px');
    applyHostImeAnimation({ ...frame(0), viewportHeight: 400, safeBottom: 24, running: false });
    expect(shell.style.height).toBe('400px');
  });

  it('浮窗只使用自身视口；返回主聊天立即恢复最新宿主值', () => {
    applyHostImeAnimation(frame(300));
    setViewportGeometryOwner('nativeFloating');
    expect(shell.style.height).toBe('');
    expect(value('--app-host-safe-bottom')).toBe('0px');
    expect(value('--app-composer-safe-bottom')).toBe('0px');
    applyHostImeAnimation(frame(280));
    expect(shell.style.height).toBe('');
    setViewportGeometryOwner('web');
    expect(shell.style.height).toBe('540px');
    expect(value('--app-host-safe-bottom')).toBe('20px');
    expect(value('--app-composer-safe-bottom')).toBe('');
  });

  it('没有 visualViewport 时也消费明确的宿主几何', () => {
    dispose();
    vi.stubGlobal('visualViewport', undefined);
    dispose = installViewportLayout(shell);
    applyHostImeAnimation(frame(250));
    expect(shell.style.height).toBe('570px');
  });

  it('宿主帧先于外壳挂载到达时，重新挂载立即恢复最新高度', () => {
    dispose();
    applyHostImeAnimation(frame(300));
    applyHostImeAnimation(frame(280));
    expect(shell.style.height).toBe('');
    dispose = installViewportLayout(shell);
    expect(shell.style.height).toBe('540px');
    expect(pending.size).toBe(0);
  });

  it('保留 CSS 小数像素，导航安全区改变时重新计算且只写一次', () => {
    applyHostImeAnimation(frame(300));
    const rootWrites = vi.spyOn(document.documentElement.style, 'setProperty');
    applyHostImeAnimation({
      ...frame(300),
      viewportHeight: 800.5,
      bottom: 300.25,
      safeBottom: 20.75,
    });
    expect(shell.style.height).toBe('521px');
    applyHostImeAnimation({
      ...frame(300),
      viewportHeight: 800.5,
      bottom: 280.5,
      safeBottom: 20.75,
    });
    expect(shell.style.height).toBe('540.75px');
    expect(rootWrites.mock.calls).toEqual([['--app-host-safe-bottom', '20.75px']]);
    rootWrites.mockRestore();
  });

  it('键盘遮挡超过宿主高度时使用零可用高度，关闭后正常恢复', () => {
    applyHostImeAnimation({ ...frame(900), viewportHeight: 400 });
    expect(shell.style.height).toBe('0px');
    applyHostImeAnimation({ ...frame(0), viewportHeight: 400, running: false });
    expect(shell.style.height).toBe('400px');
  });

  it('原生浮窗使用自己的浏览器几何，不消费外层宿主的 IME 遮挡', () => {
    applyHostImeAnimation(frame(300));
    viewport.height = 480.5;
    viewport.offsetTop = 6.25;
    setViewportGeometryOwner('nativeFloating');
    expect(shell.style.height).toBe('480.5px');
    expect(shell.style.top).toBe('6.25px');
    applyHostImeAnimation({ ...frame(360), viewportHeight: 900 });
    expect(shell.style.height).toBe('480.5px');
    expect(value('--app-host-safe-bottom')).toBe('0px');
    setViewportGeometryOwner('web');
    expect(shell.style.height).toBe('560px');
    expect(shell.style.top).toBe('0px');
  });

  it('明确退出模拟宿主后立即交回浏览器，并恢复浏览器更新', () => {
    applyHostImeAnimation(frame(300));
    viewport.height = 460;
    viewport.offsetTop = 15;
    clearMockHostImeGeometry();
    expect(shell.style.height).toBe('460px');
    expect(shell.style.top).toBe('15px');
    expect(value('--app-host-safe-bottom')).toBe('0px');
    expect(value('--app-composer-safe-bottom')).toBe('0px');
    viewport.height = 500;
    viewport.dispatchEvent(new Event('resize'));
    for (let step = 0; step < 2; step++) {
      const callbacks = [...pending.values()];
      pending.clear();
      callbacks.forEach((callback) => callback(performance.now()));
    }
    expect(shell.style.height).toBe('500px');
  });

  it.each([0, -1, NaN, Infinity])('拒绝无效的宿主高度 %s，不伪造本机几何', (height) => {
    applyHostImeAnimation(frame(100));
    expect(() => applyHostImeAnimation({ ...frame(300), viewportHeight: height })).toThrow();
    expect(shell.style.height).toBe('720px');
  });
});

describe('普通浏览器与 iOS 的视口路径', () => {
  function flushFrame() {
    const callbacks = [...pending.values()];
    pending.clear();
    callbacks.forEach((callback) => callback(performance.now()));
  }

  it('没有宿主通知时保持原有 visualViewport 确认和安全区规则', () => {
    viewport.height = 500;
    viewport.offsetTop = 10;
    viewport.dispatchEvent(new Event('resize'));
    flushFrame();
    expect(shell.style.height).toBe('');
    flushFrame();
    expect(shell.style.height).toBe('500px');
    expect(shell.style.top).toBe('10px');
    expect(value('--app-composer-safe-bottom')).toBe('0px');
    viewport.height = window.innerHeight;
    viewport.offsetTop = 0;
    viewport.dispatchEvent(new Event('resize'));
    flushFrame();
    flushFrame();
    expect(shell.style.height).toBe('');
    expect(value('--app-composer-safe-bottom')).toBe('');
  });

  it('卸载后不再响应宿主或浏览器回调', () => {
    dispose();
    applyHostImeAnimation(frame(300));
    viewport.dispatchEvent(new Event('resize'));
    flushFrame();
    expect(shell.style.height).toBe('');
    expect(pending.size).toBe(0);
  });
});
