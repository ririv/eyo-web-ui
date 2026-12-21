// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import LiquidGlassSurface from './LiquidGlassSurface.svelte';

let host: HTMLElement;
let component: ReturnType<typeof mount> | null = null;
let nextFrameId: number;
let pendingFrames: Map<number, FrameRequestCallback>;

function pointerEvent(type: string, pointerType: string, clientX = 50, clientY = 25) {
  const event = new Event(type, { bubbles: true });
  Object.defineProperties(event, {
    pointerType: { value: pointerType },
    clientX: { value: clientX },
    clientY: { value: clientY },
  });
  return event;
}

function touchEvent(type: string, touches: Array<{ clientX: number; clientY: number }>) {
  const event = new Event(type, { bubbles: true });
  Object.defineProperty(event, 'touches', { value: touches });
  return event;
}

function surface() {
  const element = host.querySelector<HTMLElement>('.liquid-glass-surface');
  if (!element) throw new Error('没有找到液态玻璃表面');
  element.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      top: 0,
      right: 100,
      bottom: 50,
      left: 0,
      width: 100,
      height: 50,
      toJSON: () => ({}),
    }) as DOMRect;
  return element;
}

function render(touchLifecycle: 'pointer' | 'android-touch' = 'pointer', followPointer = true) {
  component = mount(LiquidGlassSurface, { target: host, props: { touchLifecycle, followPointer } });
  flushSync();
  return surface();
}

function flushNextFrame(timestamp: number) {
  const entry = pendingFrames.entries().next().value;
  if (!entry) throw new Error('没有待执行的动画帧');
  const [id, frame] = entry;
  pendingFrames.delete(id);
  frame(timestamp);
  flushSync();
}

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  nextFrameId = 1;
  pendingFrames = new Map();
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn((callback: FrameRequestCallback) => {
      const id = nextFrameId++;
      pendingFrames.set(id, callback);
      return id;
    }),
  );
  vi.stubGlobal(
    'cancelAnimationFrame',
    vi.fn((id: number) => pendingFrames.delete(id)),
  );
});

afterEach(() => {
  if (component) void unmount(component);
  component = null;
  host.remove();
  vi.unstubAllGlobals();
});

describe('液态玻璃触摸光晕', () => {
  it('不跟随指针时保留玻璃表面，鼠标和 Android 触摸都不调度动画', () => {
    const element = render('android-touch', false);

    window.dispatchEvent(pointerEvent('pointermove', 'mouse'));
    window.dispatchEvent(touchEvent('touchstart', [{ clientX: 50, clientY: 25 }]));
    flushSync();

    expect(element.querySelector('.css-liquid-glass-renderer')).not.toBeNull();
    expect(element.style.getPropertyValue('--liquid-glass-energy')).toBe('0');
    expect(requestAnimationFrame).not.toHaveBeenCalled();
  });

  it('手指按下但尚未移动时立即显示光晕', () => {
    const element = render();

    window.dispatchEvent(pointerEvent('pointerdown', 'touch', 75, 30));
    flushNextFrame(0);

    expect(element.style.getPropertyValue('--liquid-glass-energy')).toBe('1');
    expect(element.style.getPropertyValue('--liquid-glass-pointer-x')).toBe('75%');
    expect(element.style.getPropertyValue('--liquid-glass-pointer-y')).toBe('60%');
  });

  it.each(['pointerup', 'pointercancel'])('%s 后以 ease-out 淡出触摸光晕', (endEvent) => {
    const element = render();

    window.dispatchEvent(pointerEvent('pointerdown', 'touch'));
    flushNextFrame(0);
    expect(element.style.getPropertyValue('--liquid-glass-energy')).toBe('1');

    window.dispatchEvent(pointerEvent(endEvent, 'touch'));
    flushSync();
    expect(element.style.getPropertyValue('--liquid-glass-energy')).toBe('1');

    flushNextFrame(0);
    flushNextFrame(75);
    expect(Number(element.style.getPropertyValue('--liquid-glass-energy'))).toBeCloseTo(0.125);

    flushNextFrame(150);
    expect(element.style.getPropertyValue('--liquid-glass-energy')).toBe('0');
    expect(pendingFrames.size).toBe(0);
  });

  it('松手时取消尚未绘制的触摸帧，避免光晕重新出现', () => {
    const element = render();

    window.dispatchEvent(pointerEvent('pointerdown', 'touch'));
    window.dispatchEvent(pointerEvent('pointerup', 'touch'));
    flushSync();

    expect(cancelAnimationFrame).toHaveBeenCalledWith(1);
    expect(pendingFrames.size).toBe(0);
    expect(element.style.getPropertyValue('--liquid-glass-energy')).toBe('0');
  });

  it('新的触摸移动会接管尚未结束的淡出', () => {
    const element = render();

    window.dispatchEvent(pointerEvent('pointerdown', 'touch'));
    flushNextFrame(0);
    window.dispatchEvent(pointerEvent('pointerup', 'touch'));
    flushNextFrame(0);
    flushNextFrame(75);

    window.dispatchEvent(pointerEvent('pointermove', 'touch', 80, 25));
    flushNextFrame(100);

    expect(element.style.getPropertyValue('--liquid-glass-energy')).toBe('1');
    expect(element.style.getPropertyValue('--liquid-glass-pointer-x')).toBe('80%');
    expect(pendingFrames.size).toBe(0);
  });

  it('Android 触摸仍存在时忽略 pointercancel，直到 touchend 才淡出', () => {
    const element = render('android-touch');

    window.dispatchEvent(touchEvent('touchstart', [{ clientX: 50, clientY: 25 }]));
    flushNextFrame(0);
    window.dispatchEvent(pointerEvent('pointercancel', 'touch'));
    flushSync();

    expect(element.style.getPropertyValue('--liquid-glass-energy')).toBe('1');
    expect(pendingFrames.size).toBe(0);

    window.dispatchEvent(touchEvent('touchend', []));
    flushNextFrame(0);
    flushNextFrame(150);

    expect(element.style.getPropertyValue('--liquid-glass-energy')).toBe('0');
  });

  it('鼠标松键后保留悬停光晕', () => {
    const element = render();

    window.dispatchEvent(pointerEvent('pointermove', 'mouse'));
    flushNextFrame(0);
    window.dispatchEvent(pointerEvent('pointerup', 'mouse'));
    flushSync();

    expect(element.style.getPropertyValue('--liquid-glass-energy')).toBe('1');
  });
});
