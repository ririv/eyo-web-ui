// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  APP_VISUAL_VIEWPORT_CHANGE_EVENT,
  installViewportLayout,
  readViewportGeometry,
  setViewportGeometrySource,
  subscribeViewportGeometry,
  viewportLayout,
} from './visualViewport';

let shell: HTMLDivElement;
let viewport: EventTarget & { height: number; offsetTop: number };
let pending: Map<number, FrameRequestCallback>;
const cleanups: (() => void)[] = [];
const hostViewport = (height: number) =>
  setViewportGeometrySource({ type: 'host', height, layout: { type: 'shell' } });

function flushFrame() {
  const callbacks = [...pending.values()];
  pending.clear();
  callbacks.forEach((callback) => callback(performance.now()));
}

beforeEach(() => {
  pending = new Map();
  let nextFrame = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    pending.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => pending.delete(id));
  vi.stubGlobal('innerHeight', 800);
  viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 });
  vi.stubGlobal('visualViewport', viewport);
  setViewportGeometrySource({ type: 'browser' });
  shell = document.createElement('div');
  document.body.append(shell);
  cleanups.push(installViewportLayout(shell));
});

afterEach(() => {
  cleanups
    .splice(0)
    .reverse()
    .forEach((cleanup) => cleanup());
  shell.remove();
  setViewportGeometrySource({ type: 'browser' });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('浏览器视口局部布局', () => {
  it('宿主负责键盘时停用浏览器自动避让，退出宿主后恢复原策略', () => {
    cleanups.pop()!();
    let overlaysContent = false;
    const write = vi.fn((value: boolean) => (overlaysContent = value));
    const keyboard = {
      get overlaysContent() {
        return overlaysContent;
      },
      set overlaysContent(value: boolean) {
        write(value);
      },
    };
    vi.stubGlobal('navigator', { virtualKeyboard: keyboard });
    cleanups.push(installViewportLayout(shell));
    hostViewport(500);
    expect(overlaysContent).toBe(true);
    expect(shell.style.height).toBe('500px');
    hostViewport(450);
    expect(write).toHaveBeenCalledTimes(1);
    setViewportGeometrySource({ type: 'browser' });
    expect(overlaysContent).toBe(false);
    hostViewport(450);
    cleanups.pop()!();
    expect(overlaysContent).toBe(false);
  });

  it('晚挂载时接管键盘策略，原本的覆盖模式在卸载后仍保留', () => {
    cleanups.pop()!();
    const keyboard = { overlaysContent: true };
    vi.stubGlobal('navigator', { virtualKeyboard: keyboard });
    hostViewport(500);
    const dispose = installViewportLayout(shell);
    expect(keyboard.overlaysContent).toBe(true);
    setViewportGeometrySource({ type: 'nativeFloating' });
    expect(keyboard.overlaysContent).toBe(true);
    dispose();
    expect(keyboard.overlaysContent).toBe(true);
  });

  it('合并密集 resize/scroll，确认帧读取最新尺寸而不是排队时的旧值', () => {
    viewport.height = 620;
    viewport.dispatchEvent(new Event('resize'));
    viewport.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    expect(pending.size).toBe(1);
    flushFrame();
    viewport.height = 510.5;
    viewport.offsetTop = 12.25;
    viewport.dispatchEvent(new Event('scroll'));
    expect(pending.size).toBe(1);
    expect(shell.style.height).toBe('');
    flushFrame();
    expect(shell.style.height).toBe('510.5px');
    expect(shell.style.top).toBe('12.25px');
    expect(pending.size).toBe(0);
  });

  it('宿主接管时撤销已经进入第二阶段的浏览器确认帧', () => {
    viewport.height = 600;
    flushFrame();
    expect(pending.size).toBe(1);
    hostViewport(530);
    expect(pending.size).toBe(0);
    viewport.height = 440;
    viewport.dispatchEvent(new Event('resize'));
    flushFrame();
    expect(shell.style.height).toBe('530px');
  });

  it.each([
    { height: 799, type: 'layout' },
    { height: 798, type: 'layout' },
    { height: 797.5, type: 'visual' },
  ] as const)('按匹配容差处理 $height px 的浏览器尺寸', ({ height, type }) => {
    viewport.height = height;
    viewport.offsetTop = 3;
    flushFrame();
    flushFrame();
    expect(readViewportGeometry()).toEqual(
      type === 'layout' ? { type, height: 800, top: 0 } : { type, height, top: 3 },
    );
    expect(shell.style.height).toBe(type === 'layout' ? '' : `${height}px`);
    expect(shell.style.top).toBe(type === 'layout' ? '' : '3px');
  });

  it('视口高度不变、只有滚动偏移改变时也更新局部 top', () => {
    viewport.height = 500;
    flushFrame();
    flushFrame();
    viewport.offsetTop = 31.5;
    viewport.dispatchEvent(new Event('scroll'));
    flushFrame();
    flushFrame();
    expect(shell.style.height).toBe('500px');
    expect(shell.style.top).toBe('31.5px');
  });

  it('旋转后回到完整布局视口时移除内联尺寸，交还 dvh 与安全区规则', () => {
    viewport.height = 500;
    viewport.offsetTop = 10;
    flushFrame();
    flushFrame();
    vi.stubGlobal('innerHeight', 420);
    viewport.height = 420;
    viewport.offsetTop = 0;
    window.dispatchEvent(new Event('orientationchange'));
    flushFrame();
    flushFrame();
    expect(readViewportGeometry()).toEqual({ type: 'layout', height: 420, top: 0 });
    expect(shell.style.height).toBe('');
    expect(shell.style.top).toBe('');
    expect(document.documentElement.style.getPropertyValue('--app-composer-safe-bottom')).toBe('');
  });

  it('没有 visualViewport 时显式使用布局视口，窗口 resize 仍更新消费者', () => {
    cleanups.pop()!();
    vi.stubGlobal('visualViewport', undefined);
    cleanups.push(installViewportLayout(shell));
    const listener = vi.fn();
    cleanups.push(subscribeViewportGeometry(listener));
    flushFrame();
    flushFrame();
    vi.stubGlobal('innerHeight', 600);
    window.dispatchEvent(new Event('resize'));
    flushFrame();
    flushFrame();
    expect(listener).toHaveBeenLastCalledWith({ type: 'layout', height: 600, top: 0 });
    expect(shell.style.height).toBe('');
    expect(shell.style.top).toBe('');
  });

  it('同一几何重复上报不通知消费者或重写局部样式', () => {
    const listener = vi.fn();
    const changed = vi.fn();
    cleanups.push(subscribeViewportGeometry(listener));
    window.addEventListener(APP_VISUAL_VIEWPORT_CHANGE_EVENT, changed);
    cleanups.push(() => window.removeEventListener(APP_VISUAL_VIEWPORT_CHANGE_EVENT, changed));
    hostViewport(500);
    listener.mockClear();
    changed.mockClear();
    const mutation = new MutationObserver(vi.fn());
    mutation.observe(shell, { attributes: true, attributeFilter: ['style'] });
    for (let index = 0; index < 1000; index++) {
      hostViewport(500);
    }
    expect(listener).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    expect(mutation.takeRecords()).toHaveLength(0);
    mutation.disconnect();
    expect(pending.size).toBe(0);
  });

  it('尺寸相同但所有权改变时仍正确交接输入栏安全区', () => {
    viewport.height = 500;
    hostViewport(500);
    expect(document.documentElement.style.getPropertyValue('--app-composer-safe-bottom')).toBe('');
    setViewportGeometrySource({ type: 'nativeFloating' });
    expect(shell.style.height).toBe('500px');
    expect(document.documentElement.style.getPropertyValue('--app-composer-safe-bottom')).toBe(
      '0px',
    );
    hostViewport(500);
    expect(document.documentElement.style.getPropertyValue('--app-composer-safe-bottom')).toBe('');
  });

  it('销毁一个局部表面不影响其它表面的布局订阅，并恢复原内联样式', () => {
    const surface = document.createElement('section');
    surface.style.height = '70vh';
    surface.style.top = '12px';
    const layout = viewportLayout(surface);
    hostViewport(500);
    expect(surface.style.height).toBe('500px');
    layout.destroy();
    hostViewport(450);
    expect(surface.style.height).toBe('70vh');
    expect(surface.style.top).toBe('12px');
    expect(shell.style.height).toBe('450px');
  });

  it('反复安装和卸载只保留当前监听器，卸载后不再排队浏览器帧', () => {
    for (let index = 0; index < 5; index++) {
      cleanups.pop()!();
      expect(pending.size).toBe(0);
      window.dispatchEvent(new Event('resize'));
      viewport.dispatchEvent(new Event('scroll'));
      expect(pending.size).toBe(0);
      cleanups.push(installViewportLayout(shell));
    }
    const listener = vi.fn();
    cleanups.push(subscribeViewportGeometry(listener));
    listener.mockClear();
      hostViewport(510);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(shell.style.height).toBe('510px');
    expect(pending.size).toBe(0);
  });
});
