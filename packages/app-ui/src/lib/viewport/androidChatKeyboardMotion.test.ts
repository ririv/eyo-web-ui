// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  applyHostImeAnimation, clearMockHostImeGeometry, installHostImeFocusTracking, setViewportGeometryOwner,
  startHostImeTransition,
} from './hostIme';
import { installViewportLayout, readViewportGeometry } from './visualViewport';

let shell: HTMLElement;
let input: HTMLElement;
let scroll: HTMLElement;
let dispose: () => void;
let scope: 'chat' | 'settings';
let remeasure: () => void;

function frame(inset: number, running = true, viewportHeight = 800) {
  applyHostImeAnimation({
    viewportHeight, bottom: inset + 20, safeBottom: 20, gestureLeft: 0,
    running, progress: 0.5,
  });
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { remeasure = callback; }
    observe() {}
    disconnect() {}
  });
  shell = document.createElement('div');
  shell.innerHTML = `<main data-keyboard-chat>
    <div data-keyboard-mask>
      <div data-keyboard-scroll data-keyboard-follow style="padding-bottom:8px">
        <div data-keyboard-flow><article></article><div class="chat-flow-bottom-reserve"></div></div>
      </div>
    </div>
    <footer data-keyboard-shift="bottom"></footer>
  </main>`;
  document.body.append(shell);
  input = shell.querySelector('footer')!;
  scroll = shell.querySelector<HTMLElement>('[data-keyboard-scroll]')!;
  Object.defineProperties(scroll, {
    scrollHeight: { configurable: true, value: 2000 },
    clientHeight: { get: () => parseFloat(shell.style.height) },
  });
  scope = 'chat';
  frame(0, false);
  dispose = installViewportLayout(shell, () => scope);
});

afterEach(() => {
  dispose();
  shell.remove();
  setViewportGeometryOwner('web');
  clearMockHostImeGeometry();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function timedChat() {
  const cancel = vi.fn();
  const animate = vi.fn((_frames: Keyframe[]) => ({ cancel, startTime: 0 }));
  for (const element of [input, scroll, scroll.parentElement!]) {
    Object.defineProperty(element, 'animate', { value: animate });
  }
  const callbacks = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    callbacks.set(++id, fn);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (key: number) => callbacks.delete(key));
  const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
  const wallClock = vi.spyOn(Date, 'now').mockReturnValue(1010);
  const geometry = { viewportHeight: 800, safeBottom: 20, gestureLeft: 0, durationMs: 200,
    startedAtMs: 1000, samples: [0, 0.75, 1] };
  // 定时通道先扣除 10 ms 桥接耗时，单调时钟的起止时刻分别是 90 和 290。
  const opening = { ...geometry, bottom: 0, targetBottom: 320 };
  function tick(now: number) {
    wallClock.mockReturnValue(910 + now);
    clock.mockReturnValue(now);
    const pending = [...callbacks.values()];
    callbacks.clear();
    for (const callback of pending) callback(now);
  }
  return { animate, cancel, callbacks, opening, tick };
}

it('键盘尚在导航栏范围内时不抬升，越过后只扣一次安全区', () => {
  const { animate, opening } = timedChat();
  startHostImeTransition({ ...opening, samples: [0, 1 / 32, 0.5, 1] });
  expect(animate.mock.calls[0][0].map(key => key.translate)).toEqual([
    '0 0px', '0 0px', '0 -140px', '0 -300px',
  ]);
});

it('宿主先到终点时继续播放，最后一次采样再交给真实布局', () => {
  const { animate, cancel, callbacks, opening, tick } = timedChat();
  startHostImeTransition(opening);
  tick(190);
  frame(300, false);
  tick(240);
  expect(readViewportGeometry().height).toBe(540);
  expect(shell.style.height).toBe('800px');
  expect(animate).toHaveBeenCalledTimes(3);
  expect(cancel).not.toHaveBeenCalled();
  tick(290);
  expect(shell.style.height).toBe('500px');
  expect(scroll.scrollTop).toBe(1500);
  expect(cancel).toHaveBeenCalledTimes(3);
  expect(callbacks.size).toBe(0);
});

it('网页先播完时停在末帧，宿主确认后才释放平移并应用实测高度', () => {
  const { callbacks, cancel, opening, tick } = timedChat();
  startHostImeTransition(opening);
  tick(290);
  expect(callbacks.size).toBe(0);
  expect(readViewportGeometry().height).toBe(500);
  expect(shell.style.height).toBe('800px');
  expect(cancel).not.toHaveBeenCalled();
  frame(265, false);
  expect(shell.style.height).toBe('535px');
  expect(scroll.scrollTop).toBe(1465);
  expect(cancel).toHaveBeenCalledTimes(3);
});

it('重连实测帧取代尚未播完的曲线和提前确认的终点', () => {
  const { callbacks, cancel, opening, tick } = timedChat();
  startHostImeTransition(opening);
  tick(190);
  frame(300, false);
  frame(120);
  expect(callbacks.size).toBe(0);
  expect(cancel).toHaveBeenCalledTimes(3);
  tick(310);
  expect(input.style.translate).toBe('0 -120px');
  expect(readViewportGeometry().height).toBe(680);
  frame(0, false);
  expect(input.style.translate).toBe('');
  expect(shell.style.height).toBe('800px');
});

it('换窗口后反向以新窗口实测值起步，不继承旧曲线的位置', () => {
  const { animate, opening, tick } = timedChat();
  startHostImeTransition(opening);
  tick(200);
  startHostImeTransition({ ...opening, viewportHeight: 700, startedAtMs: 1100, bottom: 120, targetBottom: 0 });
  expect(animate.mock.calls[3][0]).toEqual([
    { translate: '0 -100px' }, { translate: '0 -10px' }, { translate: '0 0px' },
  ]);
  expect(shell.style.height).toBe('700px');
  tick(390);
  frame(0, false, 700);
  expect(readViewportGeometry().height).toBe(700);
});

it('系统提前确认展开后立即反向，从屏上位置接手且只在真实结束时交接', () => {
  const { animate, cancel, opening, tick } = timedChat();
  startHostImeTransition(opening);
  expect(animate.mock.results.map(result => result.value.startTime)).toEqual([90, 90, 90]);
  tick(190);
  expect(readViewportGeometry().height).toBe(580);
  frame(300, false);
  expect(shell.style.height).toBe('800px');
  expect(cancel).not.toHaveBeenCalled();
  tick(200);
  startHostImeTransition({ ...opening, startedAtMs: 1100, bottom: 320, targetBottom: 0 });
  expect(cancel).toHaveBeenCalledTimes(3);
  expect(animate.mock.calls[3][0]).toEqual([
    { translate: '0 -220px' }, { translate: '0 -40px' }, { translate: '0 0px' },
  ]);
  tick(390);
  frame(0, false);
  expect(cancel).toHaveBeenCalledTimes(6);
  expect(scroll.parentElement!.hasAttribute('data-android-ime-motion')).toBe(false);
});

it('全高只排版一次，真实遮挡同步驱动输入栏和正文；静止帧同高也要交接', () => {
  for (const inset of [80, 161.5, 270, 150, 300]) {
    frame(inset);
    expect(shell.style.height).toBe('800px');
    expect(readViewportGeometry('shell').height).toBe(800 - inset);
    expect(readViewportGeometry().height).toBe(800 - inset);
    expect(input.style.translate).toBe(`0 -${inset}px`);
    expect(scroll.style.translate).toBe(input.style.translate);
  }
  frame(300, false);
  expect(shell.style.height).toBe('500px');
  // 不触发 ResizeObserver，交接时的第一位读者也必须看到最终位置。
  expect(scroll.scrollTop).toBe(1500);
  expect(input.style.translate).toBe('');
  expect(scroll.style.translate).toBe('');
  expect(scroll.parentElement!.style.maskSize).toBe('');
  frame(300);
  expect(shell.style.height).toBe('800px');
  expect(input.style.translate).toBe('0 -300px');
  frame(120, true, 700);
  expect(shell.style.height).toBe('700px');
  expect(input.style.translate).toBe('0 -120px');
  frame(0, false, 700);
  expect(input.style.translate).toBe('');
});

function shortChat() {
  Object.defineProperty(scroll, 'scrollHeight', { value: 800 });
  vi.spyOn(scroll, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 800));
  const rect = vi.spyOn(scroll.querySelector('.chat-flow-bottom-reserve')!, 'getBoundingClientRect');
  rect.mockReturnValue(new DOMRect(0, 500, 400, 92));
  return rect;
}

it('定时开合中流式输出只在留白改变时重建位移，起点不变', () => {
  const rect = shortChat();
  const { animate, opening, tick } = timedChat();
  startHostImeTransition(opening);
  tick(190);
  remeasure();
  expect(animate).toHaveBeenCalledTimes(3);
  expect(animate.mock.calls[1][0].map(key => key.translate)).toEqual(['0 0px', '0 -20px', '0 -100px']);
  rect.mockReturnValue(new DOMRect(0, 580, 400, 92));
  remeasure();
  expect(animate.mock.calls[4][0].map(key => key.translate)).toEqual(['0 0px', '0 -100px', '0 -180px']);
  expect(animate.mock.results.slice(3).map(result => result.value.startTime)).toEqual([90, 90, 90]);
});

it('定时开合中手动翻阅立即使用当前可见高度，后续采样不再抢回动画', () => {
  const { animate, cancel, opening, tick } = timedChat();
  startHostImeTransition(opening);
  tick(190);
  scroll.dispatchEvent(new Event('pointerdown'));
  expect(shell.style.height).toBe('580px');
  expect(cancel).toHaveBeenCalledTimes(3);
  tick(240);
  expect(shell.style.height).toBe('540px');
  expect(animate).toHaveBeenCalledTimes(3);
  tick(290);
  frame(300, false);
  frame(220);
  expect(input.style.translate).toBe('0 -220px');
});

it('短会话先用完空白，流式内容增高时按新的剩余空间上移', () => {
  const rect = shortChat();
  frame(160);
  expect(scroll.style.translate).toBe('');
  frame(240);
  expect(scroll.style.translate).toBe('0 -40px');
  expect(rect).toHaveBeenCalledTimes(1);
  rect.mockReturnValue(new DOMRect(0, 580, 400, 92));
  remeasure();
  expect(scroll.style.translate).toBe('0 -120px');
});

it('收起时不提前丢失全高布局截掉的历史锚点', () => {
  scroll.removeAttribute('data-keyboard-follow');
  frame(300, false);
  // 用户离底 100px；恢复全高后浏览器会把 1400 截为 1200。
  Object.defineProperty(scroll, 'scrollTop', {
    get: () => Math.min(1400, scroll.scrollHeight - scroll.clientHeight), set: vi.fn(),
  });
  frame(300);
  expect(scroll.style.translate).toBe('0 -200px');
  frame(240);
  expect(scroll.style.translate).toBe('0 -200px');
  frame(120);
  expect(scroll.style.translate).toBe('0 -120px');
  frame(0, false);
  expect(scroll.style.translate).toBe('');
});

it('新任务的留白耗尽后只收缩最近任务，输入栏仍然贴底', () => {
  scroll.parentElement!.remove();
  input.insertAdjacentHTML('beforebegin', `
    <div data-keyboard-spacer style="min-height:24px"></div>
    <h1 data-keyboard-shift="layout"></h1>
    <section data-keyboard-recent data-keyboard-shift="layout"></section>`);
  const spacer = shell.querySelector('[data-keyboard-spacer]')!;
  const title = shell.querySelector('h1')!;
  const recent = shell.querySelector('section')!;
  vi.spyOn(spacer, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 144));
  frame(100);
  expect(title.style.translate).toBe('0 -50px');
  frame(300);
  expect(title.style.translate).toBe('0 -120px');
  expect(recent.style.clipPath).toBe('inset(0 0 60px)');
  expect(input.style.translate).toBe('0 -300px');
  frame(300, false);
  expect(recent.style.clipPath).toBe('');
  expect(input.style.translate).toBe('');
});

it('阅读历史不移动正文，手动滚动时切回真实滚动范围直到本次动画结束', () => {
  scroll.removeAttribute('data-keyboard-follow');
  scroll.scrollTop = 600;
  frame(100);
  expect(scroll.style.translate).toBe('');
  expect(input.style.translate).toBe('0 -100px');
  scroll.dispatchEvent(new Event('pointerdown'));
  expect(shell.style.height).toBe('700px');
  expect(input.style.translate).toBe('');
  frame(170);
  expect(shell.style.height).toBe('630px');
  frame(200, false);
  frame(190);
  expect(input.style.translate).toBe('0 -190px');
  expect(scroll.scrollTop).toBe(600);
});

it('侧栏搜索接手后只约束侧栏，离开聊天后设置页按真实高度排版', () => {
  const stop = installHostImeFocusTracking();
  const search = document.createElement('input');
  search.dataset.imeScope = 'sidebar';
  const editor = document.createElement('textarea');
  shell.append(search, editor);
  try {
    frame(200);
    search.focus();
    expect(input.style.translate).toBe('');
    expect(readViewportGeometry('sidebar').height).toBe(600);
    expect(shell.style.height).toBe('800px');
    editor.focus();
    expect(input.style.translate).toBe('0 -200px');
    scope = 'settings';
    frame(240);
    expect(input.style.translate).toBe('');
    expect(shell.style.height).toBe('560px');
  } finally {
    stop();
  }
});

it('替换输入栏、切换原生整卡和卸载均不遗留位移或遮罩', () => {
  frame(100);
  const next = input.cloneNode(false) as HTMLElement;
  next.removeAttribute('style');
  input.replaceWith(next);
  frame(170);
  expect(input.style.translate).toBe('');
  expect(next.style.translate).toBe('0 -170px');
  setViewportGeometryOwner('nativeFloating');
  expect(next.style.translate).toBe('');
  expect(shell.hasAttribute('data-host-ime')).toBe(false);
  setViewportGeometryOwner('web');
  expect(next.style.translate).toBe('0 -170px');
  dispose();
  expect(next.style.translate).toBe('');
  expect(shell.querySelector('[data-android-ime-motion]')).toBeNull();
  expect(shell.style.height).toBe('');
});
