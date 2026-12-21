// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createKeyboardTrack, type KeyboardCurve } from './iosKeyboardSpring';
import type { KeyboardMotionScope } from './chatKeyboardTargets';
import { COMPOSER_SAFE_BOTTOM, IOS_WINDOW_SAFE_BOTTOM } from './iosKeyboardSafeArea';
import { IOS_KEYBOARD_HISTORY_OVERLAP } from './iosChatKeyboardMotion';
import {
  IOS_KEYBOARD_HEIGHT, IOS_KEYBOARD_LAYOUT_ATTRIBUTE, IOS_KEYBOARD_PROGRESS,
  IOS_KEYBOARD_VIEWPORT_ATTRIBUTE, IOS_UNOCCLUDED_HEIGHT,
  installIosKeyboardMotion, type DockedKeyboardTransition,
} from './iosKeyboardMotion';

const spring: KeyboardCurve = {
  kind: 'spring', mass: 1, stiffness: 555.0265, damping: 47.118, velocity: 0, seconds: 0.3833, overdamping: false,
};

function iosKeyboardKeyframes(from: number, to: number, hold = 0, curve: KeyboardCurve = spring) {
  return createKeyboardTrack(from, to, hold, curve).frames();
}

function setup(platform = 'ios', allowsMotion = true, hasDockedKeyboardTransitions = true,
  scope: KeyboardMotionScope = 'settings') {
  let receive: ((transition: DockedKeyboardTransition) => void) | undefined;
  let inputModeChanged: (() => void) | undefined;
  let height = 768;
  const unsubscribe = vi.fn(() => { receive = undefined; });
  window.codexBridge = {
    platform,
    onKeyboardInputModeChange(listener) {
      inputModeChanged = listener;
      return () => { inputModeChanged = undefined; };
    },
    onAgentPort: () => () => {},
    onDockedKeyboardTransition: hasDockedKeyboardTransitions ? (listener) => {
      receive = listener;
      return unsubscribe;
    } : undefined,
  };
  const motionQuery = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', () => motionQuery);
  let onResize: ((value: number) => void) | undefined;
  function observeHostHeight(listener: (value: number) => void) {
    onResize = listener;
    listener(height);
    return () => { onResize = undefined; };
  }
  const shell = document.createElement('main');
  document.body.append(shell);
  vi.spyOn(shell, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 400, height));
  const animations: { cancel: ReturnType<typeof vi.fn>; onfinish: (() => void) | null }[] = [];
  shell.animate = vi.fn(() => {
    const animation = { cancel: vi.fn(), onfinish: null };
    animations.push(animation);
    return animation as unknown as Animation;
  });
  return {
    shell, animations, unsubscribe, motionQuery,
    switchKeyboard: () => inputModeChanged?.(),
    dispose: installIosKeyboardMotion(shell, () => allowsMotion ? scope : 'none', observeHostHeight),
    setHeight: (value: number) => { height = value; onResize?.(value); },
    notify: (transition: Omit<DockedKeyboardTransition, 'unoccludedHeight' | 'bottomSafeArea' | 'keyboardTop' | 'curve'>
      & { curve?: DockedKeyboardTransition['curve']; unoccludedHeight?: number; bottomSafeArea?: number; keyboardTop?: number }) =>
      receive?.({ unoccludedHeight: 768, bottomSafeArea: 0, keyboardTop: transition.height, curve: spring, ...transition }),
  };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
  delete window.codexBridge;
  vi.unstubAllGlobals();
});

it('只过渡键盘内容区的高度和停靠进度，不动画外壳高度', () => {
  const harness = setup();
  harness.notify({ type: 'docked', height: 366, durationMs: 280 });
  expect(harness.shell.animate).toHaveBeenCalledWith(
    [
      { [IOS_KEYBOARD_HEIGHT]: '768px', [IOS_KEYBOARD_PROGRESS]: '0' },
      { [IOS_KEYBOARD_HEIGHT]: '366px', [IOS_KEYBOARD_PROGRESS]: '1' },
    ],
    expect.objectContaining({ duration: expect.closeTo(280, 6) }),
  );
  expect(harness.shell.hasAttribute(IOS_KEYBOARD_LAYOUT_ATTRIBUTE)).toBe(true);
  expect(harness.shell.style.getPropertyValue(IOS_UNOCCLUDED_HEIGHT)).toBe('768px');
  expect(harness.shell.style.height).toBe('');
  expect(harness.shell.style.top).toBe('');
  harness.notify({ type: 'docked', height: 366, durationMs: 280 });
  expect(harness.animations).toHaveLength(1);
  harness.animations[0].onfinish?.();
  expect(harness.animations[0].cancel).toHaveBeenCalledTimes(1);
  expect(harness.shell.style.getPropertyValue(IOS_KEYBOARD_PROGRESS)).toBe('1');
  harness.dispose();
  expect(harness.unsubscribe).toHaveBeenCalledTimes(1);
  expect(harness.shell.hasAttribute(IOS_KEYBOARD_LAYOUT_ATTRIBUTE)).toBe(false);
  expect(harness.shell.style.getPropertyValue(IOS_KEYBOARD_PROGRESS)).toBe('');
  expect(harness.shell.style.getPropertyValue(IOS_KEYBOARD_HEIGHT)).toBe('');
});

it('展开期间收起时，从当前呈现位置反向过渡', () => {
  const harness = setup();
  harness.notify({ type: 'docked', height: 366, durationMs: 280 });
  harness.setHeight(510);
  harness.shell.style.setProperty(IOS_KEYBOARD_HEIGHT, '510px');
  harness.shell.style.setProperty(IOS_KEYBOARD_PROGRESS, '0.6');
  harness.notify({ type: 'dismissed', height: 768, durationMs: 250 });
  expect(harness.animations[0].cancel).toHaveBeenCalledTimes(1);
  expect(harness.shell.animate).toHaveBeenLastCalledWith(
    [
      { [IOS_KEYBOARD_HEIGHT]: '510px', [IOS_KEYBOARD_PROGRESS]: '0.6' },
      { [IOS_KEYBOARD_HEIGHT]: '768px', [IOS_KEYBOARD_PROGRESS]: '0' },
    ],
    expect.objectContaining({ duration: expect.closeTo(250, 6) }),
  );
  harness.animations[0].onfinish?.();
  expect(harness.animations[1].cancel).not.toHaveBeenCalled();
  harness.dispose();
  expect(harness.animations[1].cancel).toHaveBeenCalledTimes(1);
});

it('启用减少动态效果时取消当前动画且不再插值', () => {
  const harness = setup();
  harness.notify({ type: 'docked', height: 366, durationMs: 280 });
  harness.motionQuery.matches = true;
  harness.motionQuery.dispatchEvent(new Event('change'));
  harness.notify({ type: 'dismissed', height: 768, durationMs: 250 });
  expect(harness.animations).toHaveLength(1);
  expect(harness.animations[0].cancel).toHaveBeenCalledTimes(1);
  expect(harness.shell.style.getPropertyValue(IOS_KEYBOARD_PROGRESS)).toBe('0');
  harness.dispose();
});

it('非 iOS 宿主不激活键盘动画', () => {
  const harness = setup('android');
  harness.notify({ type: 'docked', height: 366, durationMs: 280 });
  expect(harness.animations).toHaveLength(0);
  expect(harness.shell.hasAttribute(IOS_KEYBOARD_VIEWPORT_ATTRIBUTE)).toBe(false);
  harness.dispose();
});

it('按原生停靠键盘能力决定是否禁止根文档滚动，不区分 iPhone 和 iPad', () => {
  const root = document.documentElement;
  const legacyHost = setup('ios', true, false);
  expect(root.hasAttribute('data-ios-docked-keyboard-host')).toBe(false);
  legacyHost.dispose();

  const dockedHost = setup();
  expect(root.hasAttribute('data-ios-docked-keyboard-host')).toBe(true);
  dockedHost.notify({ type: 'docked', height: 366, durationMs: 280 });
  dockedHost.notify({ type: 'dismissed', height: 768, durationMs: 250 });
  dockedHost.notify({ type: 'docked', height: 366, durationMs: 280 });
  expect(root.hasAttribute('data-ios-docked-keyboard-host')).toBe(true);
  dockedHost.dispose();
  expect(root.hasAttribute('data-ios-docked-keyboard-host')).toBe(false);
});

it('iPhone 首次弹键盘后立刻被系统弹窗打断，不用中间视口重设根壳', () => {
  const harness = setup('ios', true, true, 'chat');
  harness.setHeight(731);
  harness.notify({ type: 'docked', height: 731, durationMs: 250, unoccludedHeight: 874 });
  harness.setHeight(840);
  harness.notify({ type: 'dismissed', height: 874, durationMs: 250, unoccludedHeight: 874 });
  expect(harness.shell.style.getPropertyValue(IOS_UNOCCLUDED_HEIGHT)).toBe('874px');
  expect(harness.shell.style.top).toBe('');
  expect(harness.shell.style.height).toBe('');

  harness.setHeight(874);
  expect(harness.shell.hasAttribute(IOS_KEYBOARD_VIEWPORT_ATTRIBUTE)).toBe(false);
  harness.dispose();
});

it('反复展开和收起时外壳不采用动画高度，宿主恢复全高后才解除', () => {
  const harness = setup();
  // WebKit 可能已报告缩水后的视口；侧栏以宿主未遮挡的高度为准。
  harness.setHeight(690);
  harness.notify({ type: 'docked', height: 366, durationMs: 280, unoccludedHeight: 768 });
  expect(harness.shell.style.getPropertyValue(IOS_UNOCCLUDED_HEIGHT)).toBe('768px');

  harness.setHeight(510);
  harness.notify({ type: 'dismissed', height: 768, durationMs: 250 });
  harness.animations[1].onfinish?.();
  expect(harness.shell.hasAttribute(IOS_KEYBOARD_VIEWPORT_ATTRIBUTE)).toBe(true);

  harness.notify({ type: 'docked', height: 366, durationMs: 280 });
  harness.setHeight(366);
  harness.animations[2].onfinish?.();
  expect(harness.shell.style.getPropertyValue(IOS_UNOCCLUDED_HEIGHT)).toBe('768px');

  harness.notify({ type: 'dismissed', height: 768, durationMs: 250 });
  harness.animations[3].onfinish?.();
  expect(harness.shell.hasAttribute(IOS_KEYBOARD_VIEWPORT_ATTRIBUTE)).toBe(true);
  harness.setHeight(768);
  expect(harness.shell.hasAttribute(IOS_KEYBOARD_VIEWPORT_ATTRIBUTE)).toBe(false);
  expect(harness.shell.style.getPropertyValue(IOS_UNOCCLUDED_HEIGHT)).toBe('');
  harness.dispose();
});

it('键盘收起时保留同一套布局，连续过渡回未停靠的位置', () => {
  const harness = setup();
  harness.notify({ type: 'docked', height: 366, durationMs: 280 });
  harness.animations[0].onfinish?.();
  harness.setHeight(366);
  harness.notify({ type: 'dismissed', height: 768, durationMs: 250 });
  expect(harness.shell.animate).toHaveBeenLastCalledWith([
    { [IOS_KEYBOARD_HEIGHT]: '366px', [IOS_KEYBOARD_PROGRESS]: '1' },
    { [IOS_KEYBOARD_HEIGHT]: '768px', [IOS_KEYBOARD_PROGRESS]: '0' },
  ], expect.objectContaining({ duration: expect.closeTo(250, 6) }));
  harness.animations[1].onfinish?.();
  expect(harness.shell.hasAttribute(IOS_KEYBOARD_LAYOUT_ATTRIBUTE)).toBe(true);
  expect(harness.shell.style.getPropertyValue(IOS_KEYBOARD_PROGRESS)).toBe('0');
  harness.dispose();
});

it('不承担键盘过渡的页面只同步停靠终点，不启动动画', () => {
  const harness = setup('ios', false);
  harness.notify({ type: 'docked', height: 366, durationMs: 280 });
  expect(harness.shell.style.getPropertyValue(IOS_KEYBOARD_PROGRESS)).toBe('1');
  expect(harness.animations).toHaveLength(0);
  harness.notify({ type: 'dismissed', height: 768, durationMs: 250 });
  expect(harness.shell.style.getPropertyValue(IOS_KEYBOARD_PROGRESS)).toBe('0');
  expect(harness.animations).toHaveLength(0);
  harness.dispose();
});

function chatHarness(following: boolean) {
  vi.useFakeTimers();
  const harness = setup('ios', true, true, 'chat');
  const root = document.createElement('section');
  const composer = document.createElement('div');
  const scroll = document.createElement('div');
  const flow = document.createElement('div');
  root.setAttribute('data-keyboard-chat', '');
  composer.setAttribute('data-keyboard-shift', 'bottom');
  composer.setAttribute('data-ios-keyboard-inset', '');
  scroll.setAttribute('data-keyboard-scroll', '');
  if (following) scroll.setAttribute('data-keyboard-follow', '');
  flow.setAttribute('data-keyboard-flow', '');
  root.append(composer, scroll);
  scroll.append(flow);
  const content = document.createElement('div');
  content.className = 'app-keyboard-content';
  content.append(root);
  harness.shell.append(content);
  const height = () => Number.parseFloat(content.style.blockSize
    || harness.shell.style.getPropertyValue(IOS_KEYBOARD_HEIGHT) || String(harness.shell.getBoundingClientRect().height));
  Object.defineProperties(scroll, {
    scrollHeight: { value: 1400 },
    clientHeight: { get: height },
  });
  scroll.scrollTop = following ? 632 : 300;
  let visualOffset = 0;
  composer.getBoundingClientRect = () => new DOMRect(0, height() - 40 + visualOffset, 200, 40);
  flow.getBoundingClientRect = () => new DOMRect(0, -scroll.scrollTop + visualOffset, 200, 1400);
  const createAnimation = (element: HTMLElement) => {
    const animations: { onfinish: (() => void) | null; cancel: ReturnType<typeof vi.fn>; startTime?: number; currentTime: number; effect: { setKeyframes: ReturnType<typeof vi.fn> } }[] = [];
    element.animate = vi.fn(() => {
      const animation = { onfinish: null, currentTime: 0, effect: { setKeyframes: vi.fn() },
        cancel: vi.fn(() => { visualOffset = 0; }) };
      animations.push(animation);
      return animation as unknown as Animation;
    });
    return animations;
  };
  const composerAnimations = createAnimation(composer);
  const scrollAnimations = createAnimation(scroll);
  createAnimation(flow);
  return { ...harness, height, content, scroll, composer, flow, composerAnimations, scrollAnimations,
    setVisualOffset: (offset: number) => { visualOffset = offset; } };
}

it('搜狗首开 755 → 539 → 471：只更新原动画后段，最后按最新高度贴底', () => {
  const h = chatHarness(true);
  h.setHeight(874);
  h.scroll.scrollTop = 526;
  const start = performance.now();
  for (const [time, height] of [[0, 755], [87, 539], [115, 471]]) {
    vi.advanceTimersByTime(start + time - performance.now());
    for (const animation of [...h.composerAnimations, ...h.scrollAnimations]) animation.currentTime = time;
    h.notify({ type: 'docked', height, unoccludedHeight: 874, bottomSafeArea: 34, durationMs: 383 });
  }
  for (const animations of [h.composerAnimations, h.scrollAnimations]) {
    expect(animations).toHaveLength(1);
    const [animation] = animations;
    expect(animation.startTime).toBe(start);
    expect(animation.cancel).not.toHaveBeenCalled();
    const changes = animation.effect.setKeyframes.mock.calls;
    expect(changes).toHaveLength(2);
    expect(changes[0][0].at(-1).transform).toBe('translateY(-301px)');
    expect(changes[1][0].at(-1).transform).toBe('translateY(-369px)');
  }
  h.scrollAnimations[0].onfinish?.();
  expect(h.height()).toBe(471);
  expect(h.scroll.scrollTop).toBe(929);
  h.dispose();
});

function stagedKeyboard() {
  const h = chatHarness(true);
  vi.stubGlobal('screen', { width: 400, height: 768 });
  const editor = document.createElement('div');
  editor.setAttribute('contenteditable', 'true');
  editor.tabIndex = 0;
  h.composer.append(editor);
  editor.focus();
  vi.advanceTimersByTime(72);
  for (const height of [649, 433, 365]) {
    h.notify({ type: 'docked', height, durationMs: 380 });
    vi.advanceTimersByTime(60);
  }
  h.scrollAnimations.at(-1)?.onfinish?.();
  editor.blur();
  h.notify({ type: 'dismissed', height: 768, durationMs: 380 });
  h.scrollAnimations.at(-1)?.onfinish?.();
  editor.focus();
  return { ...h, editor };
}

it('分段报高后再次聚焦：静止段与弹簧同批提交，真实通知确认后不重建动画', () => {
  const h = stagedKeyboard();
  const staged = h.composerAnimations.at(-1)!;
  expect(h.composer.animate).toHaveBeenLastCalledWith(iosKeyboardKeyframes(0, -403, 72 / 452),
    { duration: 452, fill: 'both' });
  expect(h.height()).toBe(768);
  const scheduled = staged.startTime!;
  vi.advanceTimersByTime(55);
  h.notify({ type: 'docked', height: 365, durationMs: 380 });
  expect(staged.startTime).toBe(scheduled - 17);
  expect(h.scrollAnimations.at(-1)?.startTime).toBe(staged.startTime);
  vi.advanceTimersByTime(100);
  expect(h.composerAnimations.at(-1)).toBe(staged);
  expect(staged.cancel).not.toHaveBeenCalled();
  h.scrollAnimations.at(-1)?.onfinish?.();
  expect(h.height()).toBe(365);
  h.dispose();
});

it.each(['没有停靠通知', '失焦', '切后台', '改高'] as const)('预备平移遇到%s不写入旧高度', (reason) => {
  const h = stagedKeyboard();
  const staged = h.composerAnimations.at(-1)!;
  const stale = h.scrollAnimations.at(-1)!;
  if (reason === '失焦') h.editor.blur();
  if (reason === '切后台') document.dispatchEvent(new Event('visibilitychange'));
  if (reason === '改高') h.notify({ type: 'docked', height: 410, durationMs: 380 });
  if (reason === '没有停靠通知') vi.advanceTimersByTime(100);
  expect(staged.cancel).toHaveBeenCalledOnce();
  stale.onfinish?.();
  expect(h.height()).toBe(768);
  if (reason === '改高') {
    h.scrollAnimations.at(-1)?.onfinish?.();
    expect(h.height()).toBe(410);
  }
  h.dispose();
});

it('搜狗切到系统再切回，外框高度不变也按本次通知进场', () => {
  const h = stagedKeyboard();
  vi.advanceTimersByTime(55);
  h.notify({ type: 'docked', height: 365, durationMs: 380 });
  h.scrollAnimations.at(-1)?.onfinish?.();
  h.switchKeyboard();
  h.switchKeyboard();
  expect(h.height()).toBe(365);
  h.editor.blur();
  h.notify({ type: 'dismissed', height: 768, durationMs: 0 });
  // 零时长收起后浏览器会把 scrollTop 限制在新的滚动范围内，jsdom 不会自动处理。
  h.scroll.scrollTop = h.scroll.scrollHeight - h.scroll.clientHeight;
  const count = h.composerAnimations.length;
  h.editor.focus();
  expect(h.composerAnimations).toHaveLength(count);
  h.notify({ type: 'docked', height: 365, durationMs: 320 });
  h.notify({ type: 'docked', height: 365, durationMs: 0 });
  expect(h.composerAnimations).toHaveLength(count + 1);
  expect(h.composer.animate).toHaveBeenLastCalledWith(iosKeyboardKeyframes(0, -403),
    { duration: 320, fill: 'both' });
  h.scrollAnimations.at(-1)?.onfinish?.();
  h.setHeight(365);
  h.editor.blur();
  h.notify({ type: 'dismissed', height: 768, durationMs: 250 });
  expect(h.composer.animate).toHaveBeenLastCalledWith(iosKeyboardKeyframes(-403, 0),
    { duration: 250, fill: 'both' });
  h.dispose();
});

it('准备阶段换输入法，撤销旧动画，保留新外框的完整高度', () => {
  const h = stagedKeyboard();
  const pending = h.composerAnimations.at(-1)!;
  h.switchKeyboard();
  expect(pending.cancel).toHaveBeenCalledOnce();
  h.notify({ type: 'docked', height: 349, durationMs: 380 });
  h.scrollAnimations.at(-1)?.onfinish?.();
  expect(h.height()).toBe(349);
  h.dispose();
});

it.each(['收起期间', '停稳后'] as const)('%s换到不同高度的输入法，不再复用分段进场', (when) => {
  const h = stagedKeyboard();
  vi.advanceTimersByTime(55);
  if (when === '停稳后') {
    h.notify({ type: 'docked', height: 365, durationMs: 380 });
    h.scrollAnimations.at(-1)?.onfinish?.();
    vi.advanceTimersByTime(500);
  }
  h.notify({ type: 'docked', height: 410, durationMs: 380 });
  h.scrollAnimations.at(-1)?.onfinish?.();
  expect(h.height()).toBe(410);
  h.editor.blur();
  h.notify({ type: 'dismissed', height: 768, durationMs: 0 });
  const count = h.composerAnimations.length;
  h.editor.focus();
  expect(h.composerAnimations).toHaveLength(count);
  h.dispose();
});

it('预排后本轮首条通知曲线变化，用当次曲线并锁定到本轮结束', () => {
  const h = stagedKeyboard();
  const pending = h.composerAnimations.at(-1)!;
  const curve: KeyboardCurve = { kind: 'bezier', points: [0, 0, 1, 1] };
  vi.advanceTimersByTime(55);
  h.notify({ type: 'docked', height: 365, durationMs: 350, curve });
  expect(pending.cancel).toHaveBeenCalledOnce();
  const current = h.composerAnimations.at(-1)!;
  expect(h.composer.animate).toHaveBeenLastCalledWith(iosKeyboardKeyframes(0, -403, 0, curve),
    { duration: 350, fill: 'both' });
  current.currentTime = 70;
  vi.advanceTimersByTime(70);
  h.notify({ type: 'docked', height: 340, durationMs: 383, curve: spring });
  expect(h.composerAnimations.at(-1)).toBe(current);
  const line = createKeyboardTrack(0, -403, 0, curve);
  expect(current.effect.setKeyframes).toHaveBeenCalledWith(line.retarget(0.2, -428));
  h.scrollAnimations.at(-1)?.onfinish?.();
  expect(h.height()).toBe(340);
  h.dispose();
});

it('预备动画时开始翻阅，随后收到的通知仍能提交实际高度', () => {
  const h = stagedKeyboard();
  h.scroll.dispatchEvent(new Event('pointerdown'));
  expect(h.height()).toBe(768);
  vi.advanceTimersByTime(55);
  h.notify({ type: 'docked', height: 365, durationMs: 380 });
  vi.advanceTimersByTime(100);
  h.scrollAnimations.at(-1)?.onfinish?.();
  expect(h.height()).toBe(365);
  h.dispose();
});

it('单次报高后重复聚焦和失焦只等本次原生通知，不按上次的时长或高度先行移动', () => {
  const h = chatHarness(true);
  vi.stubGlobal('screen', { width: 400, height: 768 });
  const editor = document.createElement('div');
  editor.setAttribute('contenteditable', 'true');
  editor.tabIndex = 0;
  h.composer.append(editor);
  for (const [index, height] of [366, 412].entries()) {
    editor.dispatchEvent(Object.assign(new Event('pointerup', { bubbles: true }), {
      pointerType: 'touch', isPrimary: true,
    }));
    editor.focus();
    vi.advanceTimersByTime(index ? 80 : 220);
    expect(h.composerAnimations).toHaveLength(index * 2);
    expect(h.shell.hasAttribute(IOS_KEYBOARD_VIEWPORT_ATTRIBUTE)).toBe(false);
    h.notify({ type: 'docked', height, durationMs: 380 });
    expect(h.composer.animate).toHaveBeenLastCalledWith(iosKeyboardKeyframes(0, height - 768),
      { duration: 380, fill: 'both' });
    expect(h.composerAnimations.at(-1)?.startTime).toBe(performance.now());
    h.scrollAnimations.at(-1)?.onfinish?.();
    editor.blur();
    vi.advanceTimersByTime(50);
    expect(h.composerAnimations).toHaveLength(index * 2 + 1);
    expect(h.height()).toBe(height);
    h.notify({ type: 'dismissed', height: 768, durationMs: 300 });
    expect(h.composerAnimations.at(-1)?.startTime).toBe(performance.now());
    expect(h.scrollAnimations.at(-1)?.startTime).toBe(performance.now());
    h.scrollAnimations.at(-1)?.onfinish?.();
  }
  h.dispose();
});

it('测量耗时从剩余时长扣除，输入栏和正文从当前位置同时出发并同一时刻结束', () => {
  const h = chatHarness(true);
  const rect = h.composer.getBoundingClientRect;
  vi.spyOn(h.composer, 'getBoundingClientRect').mockImplementationOnce(() => {
    vi.advanceTimersByTime(12);
    return rect();
  });
  const start = performance.now();
  h.notify({ type: 'docked', height: 366, durationMs: 280 });
  for (const element of [h.scroll, h.composer]) {
    expect(element.animate).toHaveBeenCalledWith(iosKeyboardKeyframes(0, -402), { duration: 268, fill: 'both' });
  }
  expect(h.scrollAnimations[0].startTime).toBe(start + 12);
  expect(h.composerAnimations[0].startTime).toBe(start + 12);
  h.dispose();
});

it('测量时原生动画已结束就提交真实视口，不再补播或保留临时布局', () => {
  const h = chatHarness(true);
  const rect = h.composer.getBoundingClientRect;
  vi.spyOn(h.composer, 'getBoundingClientRect').mockImplementationOnce(() => {
    vi.advanceTimersByTime(12);
    return rect();
  });
  h.notify({ type: 'docked', height: 366, durationMs: 8 });
  expect(h.composerAnimations).toHaveLength(0);
  expect(h.scrollAnimations).toHaveLength(0);
  expect(h.height()).toBe(366);
  expect(h.shell.style.minBlockSize).toBe('');
  h.dispose();
});

it('聊天只平移输入栏和贴底正文，最后一次性更新滚动视口', () => {
  const h = chatHarness(true);
  const writes = vi.spyOn(h.shell.style, 'setProperty');
  h.notify({ type: 'docked', height: 366, durationMs: 280 });
  // 贴底长会话在第一帧之前不能为了测量滚动范围，把整页改到终点再改回去。
  expect(writes).not.toHaveBeenCalledWith(IOS_KEYBOARD_HEIGHT, '366px');
  const expected = iosKeyboardKeyframes(0, -402);
  expect(h.composer.animate).toHaveBeenCalledWith(expected, expect.objectContaining({ duration: expect.closeTo(280, 6) }));
  expect(h.scroll.animate).toHaveBeenCalledWith(expected, expect.objectContaining({ duration: expect.closeTo(280, 6) }));
  expect(h.flow.animate).not.toHaveBeenCalled();
  expect(h.shell.animate).not.toHaveBeenCalled();
  expect(h.height()).toBe(768);
  expect(h.scroll.scrollTop).toBe(632);
  h.scrollAnimations[0].onfinish?.();
  expect(h.height()).toBe(366);
  expect(h.scroll.scrollTop).toBe(1034);
  h.dispose();
});

it('停靠过程中相同终点的零时长通知不会截断正在播放的动画', () => {
  const h = chatHarness(true);
  const dock = { type: 'docked', height: 366, bottomSafeArea: 34 } as const;
  h.notify({ ...dock, durationMs: 280 });
  h.notify({ ...dock, durationMs: 0 });
  expect(h.composerAnimations).toHaveLength(1);
  expect(h.composerAnimations[0].cancel).not.toHaveBeenCalled();
  expect(h.height()).toBe(768);
  h.notify({ ...dock, height: 400, durationMs: 0 });
  expect(h.composerAnimations[0].cancel).toHaveBeenCalledOnce();
  expect(h.height()).toBe(400);
  h.dispose();
});

it('正文延伸到键盘上沿，历史栏补发只更新停稳后的延伸量，收起时清除', () => {
  const h = chatHarness(true);
  const overlap = () => h.shell.style.getPropertyValue(IOS_KEYBOARD_HISTORY_OVERLAP);
  h.notify({ type: 'docked', height: 410, keyboardTop: 410, durationMs: 280 });
  h.notify({ type: 'docked', height: 366, keyboardTop: 410, durationMs: 250 });
  expect(h.composerAnimations).toHaveLength(1);
  expect(overlap()).toBe('');
  h.scrollAnimations[0].onfinish?.();
  expect(overlap()).toBe('44px');
  expect(h.height()).toBe(366);
  h.notify({ type: 'dismissed', height: 768, keyboardTop: 768, durationMs: 250 });
  h.scrollAnimations.at(-1)?.onfinish?.();
  expect(h.height()).toBe(768);
  expect(overlap()).toBe('');
  h.dispose();
});

it('贴底会话进场保留安全区，只平移未被安全区占用的行程，取消时解除锁定', () => {
  const h = chatHarness(true);
  const chat = h.composer.closest<HTMLElement>('[data-keyboard-chat]')!;
  const reserve = document.createElement('div');
  reserve.setAttribute('data-ios-keyboard-inset', '');
  h.flow.append(reserve);
  const mask = document.createElement('div');
  mask.setAttribute('data-keyboard-mask', '');
  chat.append(mask);
  mask.append(h.scroll);
  const readInput = vi.spyOn(h.composer, 'getBoundingClientRect');
  const readFlow = vi.spyOn(h.flow, 'getBoundingClientRect');
  const lock = vi.spyOn(reserve.style, 'setProperty');
  h.notify({ type: 'docked', height: 366, durationMs: 280, bottomSafeArea: 34 });
  expect(h.composerAnimations[0].startTime).toEqual(expect.any(Number));
  expect(h.composerAnimations[0].startTime).toBe(h.scrollAnimations[0].startTime);
  expect(h.shell.style.minBlockSize).toBe('768px');
  expect(chat.style.getPropertyValue(COMPOSER_SAFE_BOTTOM)).toBe('');
  expect(chat.style.getPropertyValue(IOS_WINDOW_SAFE_BOTTOM)).toBe('');
  expect(h.composer.style.getPropertyValue(COMPOSER_SAFE_BOTTOM)).toBe('34px');
  expect(reserve.style.getPropertyValue(COMPOSER_SAFE_BOTTOM)).toBe('34px');
  expect(mask.style.getPropertyValue(IOS_WINDOW_SAFE_BOTTOM)).toBe('34px');
  // 位置必须在锁定布局前读完，不允许写入安全区后再同步测量。
  for (const read of [readInput, readFlow]) {
    expect(read).toHaveBeenCalledOnce();
    expect(read).toHaveBeenCalledBefore(lock);
  }
  const frames = iosKeyboardKeyframes(0, -368);
  expect(h.composer.animate).toHaveBeenCalledWith(frames, expect.any(Object));
  expect(h.scroll.animate).toHaveBeenCalledWith(frames, expect.any(Object));
  h.dispose();
  expect(h.shell.style.minBlockSize).toBe('');
  expect(h.shell.style.maxBlockSize).toBe('');
  expect(h.composer.style.getPropertyValue(COMPOSER_SAFE_BOTTOM)).toBe('');
  expect(reserve.style.getPropertyValue(COMPOSER_SAFE_BOTTOM)).toBe('');
  expect(mask.style.getPropertyValue(IOS_WINDOW_SAFE_BOTTOM)).toBe('');
});

it('从带正向偏移的画面展开键盘时，只移动视口，不扩张正文滚动范围', () => {
  const h = chatHarness(true);
  const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
  h.notify({ type: 'docked', height: 480, durationMs: 280 });
  h.setVisualOffset(240);
  clock.mockReturnValue(230);
  h.notify({ type: 'docked', height: 366, durationMs: 280 });
  expect(h.scroll.animate).toHaveBeenCalledOnce();
  expect(h.scrollAnimations[0].effect.setKeyframes.mock.calls[0][0].at(-1).transform).toBe('translateY(-402px)');
  expect(h.flow.animate).not.toHaveBeenCalled();
  expect(h.scroll.scrollTop).toBe(632);
  h.scrollAnimations[0].onfinish?.();
  expect(h.scroll.scrollTop).toBe(1034);
  h.dispose();
  clock.mockRestore();
});

it('翻看历史时不移动正文或调整滚动位置，动画可以从当前显示位置反转', () => {
  const h = chatHarness(false);
  h.notify({ type: 'docked', height: 366, durationMs: 280 });
  h.setVisualOffset(-220);
  h.notify({ type: 'dismissed', height: 768, durationMs: 250 });
  expect(h.composer.animate).toHaveBeenLastCalledWith(
    iosKeyboardKeyframes(-220, 0),
    expect.objectContaining({ duration: expect.closeTo(250, 6) }),
  );
  expect(h.composerAnimations[0].cancel).toHaveBeenCalledTimes(1);
  expect(h.scroll.animate).not.toHaveBeenCalled();
  expect(h.flow.animate).not.toHaveBeenCalled();
  h.composerAnimations[1].onfinish?.();
  expect(h.scroll.scrollTop).toBe(300);
  h.dispose();
});

it('收起时先建立宽松的视口，再从上一个编辑位置平滑回到底部', () => {
  const h = chatHarness(true);
  h.notify({ type: 'docked', height: 366, durationMs: 280 });
  h.scrollAnimations[0].onfinish?.();
  h.setHeight(366);
  h.notify({ type: 'dismissed', height: 768, durationMs: 250 });
  expect(h.content.style.blockSize).toBe('768px');
  expect(h.shell.style.getPropertyValue(IOS_KEYBOARD_HEIGHT)).toBe('366px');
  const expected = iosKeyboardKeyframes(-402, 0);
  expect(h.composer.animate).toHaveBeenLastCalledWith(expected, expect.objectContaining({ duration: expect.closeTo(250, 6) }));
  expect(h.scroll.animate).toHaveBeenLastCalledWith(expected, expect.objectContaining({ duration: expect.closeTo(250, 6) }));
  expect(h.scroll.scrollTop).toBe(632);
  h.scrollAnimations[1].onfinish?.();
  expect(h.content.style.blockSize).toBe('');
  expect(h.shell.hasAttribute(IOS_KEYBOARD_VIEWPORT_ATTRIBUTE)).toBe(true);
  h.setHeight(768);
  expect(h.shell.hasAttribute(IOS_KEYBOARD_VIEWPORT_ATTRIBUTE)).toBe(false);
  h.dispose();
});

it('收起中重新弹出时从临时大视口接手，旧动画结束不能清掉新布局', () => {
  const h = chatHarness(true);
  h.notify({ type: 'docked', height: 366, durationMs: 250 });
  h.scrollAnimations[0].onfinish?.();
  h.notify({ type: 'dismissed', height: 768, durationMs: 250 });
  const closing = h.scrollAnimations[1];
  h.setVisualOffset(-190);
  h.notify({ type: 'docked', height: 366, durationMs: 250 });
  expect(h.composer.animate).toHaveBeenLastCalledWith(iosKeyboardKeyframes(-190, -402), expect.any(Object));
  expect(closing.cancel).toHaveBeenCalledOnce();
  closing.onfinish?.();
  expect(h.content.style.blockSize).toBe('768px');
  h.scrollAnimations[2].onfinish?.();
  expect(h.content.style.blockSize).toBe('');
  expect(h.content.style.alignSelf).toBe('');
  expect(h.height()).toBe(366);
  expect(h.scroll.scrollTop).toBe(1034);
  h.dispose();
});

it('首页按实测位置平移，减少动态效果启用后直接落在目标布局', () => {
  const h = chatHarness(false);
  h.composer.setAttribute('data-keyboard-shift', 'layout');
  h.composer.getBoundingClientRect = () => new DOMRect(0, h.height() * 0.4, 200, 40);
  h.notify({ type: 'docked', height: 368, durationMs: 280 });
  const [frames, options] = vi.mocked(h.composer.animate).mock.calls[0];
  expect((options as KeyframeAnimationOptions).duration).toBeCloseTo(280);
  expect(Number.parseFloat((frames as Keyframe[]).at(-1)!.transform!.toString().slice('translateY('.length))).toBeCloseTo(-160);
  expect(h.height()).toBe(768);
  h.motionQuery.matches = true;
  h.motionQuery.dispatchEvent(new Event('change'));
  expect(h.height()).toBe(368);
  expect(h.composerAnimations[0].cancel).toHaveBeenCalledTimes(1);
  h.dispose();
});

it('收键盘时把底部安全区算进输入栏终点，WebKit 晚恢复也不回弹', () => {
  const h = chatHarness(false);
  let browserInset = 34;
  let onResize: (() => void) | undefined;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { onResize = callback; }
    observe() {}
    disconnect() { onResize = undefined; }
  });
  const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(() => new DOMRect(0, 0, 0, browserInset));
  const inset = () => Number.parseFloat(h.composer.style.getPropertyValue(COMPOSER_SAFE_BOTTOM)
    || h.shell.style.getPropertyValue(COMPOSER_SAFE_BOTTOM) || String(browserInset));
  h.composer.getBoundingClientRect = () => new DOMRect(0, h.height() - 40 - inset(), 200, 40);
  try {
    h.notify({ type: 'docked', height: 366, durationMs: 280, bottomSafeArea: 34 });
    h.composerAnimations[0].onfinish?.();
    browserInset = 0;
    expect(h.shell.style.getPropertyValue(IOS_WINDOW_SAFE_BOTTOM)).toBe('34px');
    expect(h.shell.style.getPropertyValue(COMPOSER_SAFE_BOTTOM)).toBe('0px');
    h.setHeight(366);
    h.notify({ type: 'dismissed', height: 768, durationMs: 280, bottomSafeArea: 34 });
    // 输入栏从 366 到 734，而不是先到 768 再跳回去。
    expect(h.composer.animate).toHaveBeenLastCalledWith(
      iosKeyboardKeyframes(-368, 0),
      expect.objectContaining({ duration: expect.closeTo(280, 6) }),
    );
    h.setHeight(768);
    h.composerAnimations[1].onfinish?.();
    expect(h.shell.style.getPropertyValue(COMPOSER_SAFE_BOTTOM)).toBe('34px');
    expect(h.shell.style.getPropertyValue(IOS_WINDOW_SAFE_BOTTOM)).toBe('34px');
    expect(h.composer.getBoundingClientRect().bottom).toBe(734);
    browserInset = 34;
    onResize?.();
    expect(h.shell.style.getPropertyValue(COMPOSER_SAFE_BOTTOM)).toBe('');
    expect(h.shell.style.getPropertyValue(IOS_WINDOW_SAFE_BOTTOM)).toBe('');
    expect(h.composer.getBoundingClientRect().bottom).toBe(734);
  } finally {
    h.dispose();
    bounds.mockRestore();
  }
});

it.each(['单次报高', '历史栏补发', '重复同一外框', '停稳后高度变化'])('%s：开合按实测终点播放，不预排下次动画', (scenario) => {
  const h = chatHarness(true);
  const curve = spring;
  vi.stubGlobal('screen', { width: 400, height: 768 });
  const editor = document.createElement('div');
  editor.setAttribute('contenteditable', 'true');
  editor.tabIndex = 0;
  h.composer.append(editor);
  editor.focus();
  vi.advanceTimersByTime(70);
  const firstHeight = scenario === '历史栏补发' ? 410 : 366;
  h.notify({ type: 'docked', height: firstHeight, durationMs: 380 });
  expect(h.composer.animate).toHaveBeenLastCalledWith(iosKeyboardKeyframes(0, firstHeight - 768, 0, curve),
    { duration: 380, fill: 'both' });
  if (scenario === '历史栏补发' || scenario === '重复同一外框') {
    vi.advanceTimersByTime(40);
    h.notify({ type: 'docked', height: 366, keyboardTop: firstHeight, durationMs: 340 });
    expect(h.composerAnimations).toHaveLength(1);
  }
  h.scrollAnimations[0].onfinish?.();
  expect(h.height()).toBe(366);
  if (scenario === '停稳后高度变化') {
    vi.advanceTimersByTime(400);
    h.notify({ type: 'docked', height: 346, durationMs: 0 });
  }
  const finalHeight = scenario === '停稳后高度变化' ? 346 : 366;
  h.setHeight(finalHeight);
  editor.blur();
  h.notify({ type: 'dismissed', height: 768, durationMs: 250 });
  expect(h.composer.animate).toHaveBeenLastCalledWith(iosKeyboardKeyframes(finalHeight - 768, 0, 0, curve), { duration: 250, fill: 'both' });
  h.setHeight(768);
  h.scrollAnimations[1].onfinish?.();
  editor.focus();
  expect(h.composerAnimations).toHaveLength(2);
  h.dispose();
});
