// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import { fromStore, writable } from 'svelte/store';
import * as m from './paraglide/messages.js';
import ImageViewer from './ImageViewer.svelte';

it('图片查看器注册返回层并在卸载时注销', async () => {
  const unregister = vi.fn();
  const register = vi.fn(() => unregister);
  const onClose = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(ImageViewer, {
    target: host,
    props: { presentation: { type: 'fullscreen', open: true, onClose }, src: 'data:image/png;base64,' },
    context: new Map([[Symbol.for('shared-kit-svelte.dismiss-layer'), { register }]]),
  });
  flushSync();
  expect(register).toHaveBeenCalledOnce();
  (register.mock.calls[0] as unknown as [{ dismiss: () => void }])[0].dismiss();
  expect(onClose).toHaveBeenCalledOnce();
  await unmount(component);
  expect(unregister).toHaveBeenCalledOnce();
  host.remove();
});

function touch(x: number, y: number) {
  return { clientX: x, clientY: y } as Touch;
}

function sendTouch(node: Element, type: string, touches: Touch[], changedTouches = touches) {
  const event = new TouchEvent(type, { bubbles: true, cancelable: true, touches, changedTouches });
  flushSync(() => node.dispatchEvent(event));
  return event;
}

it.each([
  { direction: '右', label: m.image_viewer_rotate_right, step: 90 },
  { direction: '左', label: m.image_viewer_rotate_left, step: -90 },
])('向$direction连续旋转超过一圈时保持角度递进，不在整圈后回零', async ({ label, step }) => {
  vi.useFakeTimers();
  try {
    await withViewer((dialog) => {
      const image = dialog.querySelector('img')!;
      const button = dialog.querySelector<HTMLButtonElement>(`button[aria-label="${label()}"]`)!;
      for (let turn = 1; turn <= 5; turn += 1) {
        flushSync(() => button.click());
        flushSync(() => vi.advanceTimersByTime(250));
        expect(image.style.transform).toContain(`rotate(${turn * step}deg)`);
      }
    });
  } finally {
    vi.useRealTimers();
  }
});

async function withViewer(
  verify: (dialog: HTMLElement, onClose: ReturnType<typeof vi.fn>) => void,
) {
  const host = document.createElement('div');
  document.body.append(host);
  const onClose = vi.fn();
  const component = mount(ImageViewer, {
    target: host,
    props: { presentation: { type: 'fullscreen', open: true, onClose }, src: 'data:image/png;base64,' },
  });
  try {
    flushSync();
    verify(document.querySelector<HTMLElement>('[role="dialog"]')!, onClose);
  } finally {
    await unmount(component);
    host.remove();
  }
}

it('再次打开时，挂载到页面的第一张图已重置旋转、缩放和平移', async () => {
  const preference = vi.spyOn(prefersReducedMotion, 'current', 'get').mockReturnValue(true);
  const host = document.createElement('div');
  document.body.append(host);
  const open = fromStore(writable(false));
  const mountedPoses: string[] = [];
  const append = document.body.append.bind(document.body);
  const portal = vi.spyOn(document.body, 'append').mockImplementation((...nodes) => {
    for (const node of nodes) {
      if (node instanceof HTMLElement && node.matches('[role="dialog"]')) {
        mountedPoses.push(node.querySelector('img')!.style.transform);
      }
    }
    append(...nodes);
  });
  const component = mount(ImageViewer, {
    target: host,
    props: {
      get presentation() { return { type: 'fullscreen', open: open.current, onClose: () => { open.current = false; } } as const; },
      src: 'data:image/png;base64,',
    },
  });
  try {
    flushSync(() => { open.current = true; });
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    flushSync(() => {
      dialog.querySelector<HTMLButtonElement>(`[aria-label="${m.image_viewer_rotate_right()}"]`)!.click();
      dialog.querySelector<HTMLButtonElement>(`[aria-label="${m.image_viewer_zoom_in()}"]`)!.click();
    });
    const image = dialog.querySelector('img')!;
    sendTouch(image, 'touchstart', [touch(10, 10)]);
    sendTouch(image, 'touchmove', [touch(50, 40)]);
    sendTouch(image, 'touchend', [], [touch(50, 40)]);
    expect(image.style.transform).toBe('translate3d(40px, 30px, 0) scale(1.25) rotate(90deg)');

    flushSync(() => dialog.querySelector<HTMLButtonElement>('button[tabindex="-1"]')!.click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    flushSync(() => { open.current = true; });

    expect(mountedPoses).toEqual([
      'translate3d(0px, 0px, 0) scale(1) rotate(0deg)',
      'translate3d(0px, 0px, 0) scale(1) rotate(0deg)',
    ]);
  } finally {
    await unmount(component);
    portal.mockRestore();
    preference.mockRestore();
    host.remove();
  }
});

it.each(['img', 'button[tabindex="-1"]'])('从 %s 向下拖动到阈值后，松手才关闭', async (selector) => {
  await withViewer((dialog, onClose) => {
    const image = dialog.querySelector('img')!;
    const target = dialog.querySelector(selector)!;
    sendTouch(target, 'touchstart', [touch(10, 10)]);
    expect(sendTouch(target, 'touchmove', [touch(25, 120)]).defaultPrevented).toBe(true);
    expect(image.style.transform).toContain('110px');
    expect(onClose).not.toHaveBeenCalled();
    sendTouch(target, 'touchend', [], [touch(25, 120)]);
    expect(onClose).toHaveBeenCalledOnce();
    expect(image.style.transform).toContain('110px');
    flushSync(() => dialog.querySelector<HTMLButtonElement>('button[tabindex="-1"]')!.click());
    expect(onClose).toHaveBeenCalledOnce();
  });
});

it('下拉关闭外层查看器时，内部图片也启动离场动画', async () => {
  const preference = vi.spyOn(prefersReducedMotion, 'current', 'get').mockReturnValue(false);
  const animate = vi.spyOn(Element.prototype, 'animate');
  const host = document.body.appendChild(document.createElement('div'));
  const open = fromStore(writable(true));
  const view = mount(ImageViewer, {
    target: host,
    props: {
      get presentation() { return { type: 'fullscreen', open: open.current, onClose: () => { open.current = false; } } as const; },
      src: 'data:image/png;base64,',
    },
  });
  try {
    flushSync();
    const image = document.querySelector<HTMLImageElement>('[role="dialog"] img')!;
    await vi.waitFor(() => expect(animate.mock.contexts).toContain(image));
    sendTouch(image, 'touchstart', [touch(10, 10)]);
    sendTouch(image, 'touchmove', [touch(10, 142)]);
    animate.mockClear();
    sendTouch(image, 'touchend', [], [touch(10, 142)]);
    expect(open.current).toBe(false);
    expect(image.style.transform).toContain('132px');
    await vi.waitFor(() => expect(animate.mock.contexts).toContain(image));
  } finally {
    await unmount(view);
    animate.mockRestore();
    preference.mockRestore();
    host.remove();
  }
});

it('短拖、横滑、中止都不关闭，并恢复原位置', async () => {
  await withViewer((dialog, onClose) => {
    const image = dialog.querySelector('img')!;
    const backdrop = dialog.querySelector('button[tabindex="-1"]')!;
    sendTouch(backdrop, 'touchstart', [touch(10, 10)]);
    sendTouch(backdrop, 'touchmove', [touch(10, 50)]);
    expect(sendTouch(backdrop, 'touchend', [], [touch(10, 50)]).defaultPrevented).toBe(true);
    expect(image.style.transform).toContain('translate3d(0px, 0px, 0)');

    sendTouch(image, 'touchstart', [touch(10, 10)]);
    sendTouch(image, 'touchmove', [touch(140, 25)]);
    sendTouch(image, 'touchmove', [touch(140, 155)]);
    sendTouch(image, 'touchend', [], [touch(140, 155)]);
    expect(image.style.transform).toContain('translate3d(0px, 0px, 0)');

    sendTouch(image, 'touchstart', [touch(10, 10)]);
    sendTouch(image, 'touchmove', [touch(10, 140)]);
    sendTouch(image, 'touchcancel', [], [touch(10, 140)]);
    expect(image.style.transform).toContain('translate3d(0px, 0px, 0)');
    expect(onClose).not.toHaveBeenCalled();
  });
});

it('双指缩放松开一根手指不关闭，放大后单指拖动只平移', async () => {
  await withViewer((dialog, onClose) => {
    const image = dialog.querySelector('img')!;
    sendTouch(image, 'touchstart', [touch(10, 10)]);
    sendTouch(image, 'touchstart', [touch(10, 10), touch(50, 10)], [touch(50, 10)]);
    sendTouch(image, 'touchmove', [touch(10, 10), touch(90, 10)]);
    expect(image.style.transform).toContain('scale(2)');
    sendTouch(image, 'touchend', [touch(10, 10)], [touch(90, 10)]);
    sendTouch(image, 'touchmove', [touch(10, 150)]);
    sendTouch(image, 'touchend', [], [touch(10, 150)]);
    expect(image.style.transform).toContain('translate3d(0px, 0px, 0)');

    sendTouch(image, 'touchstart', [touch(10, 10)]);
    sendTouch(image, 'touchmove', [touch(10, 150)]);
    sendTouch(image, 'touchend', [], [touch(10, 150)]);
    expect(image.style.transform).toContain('translate3d(0px, 140px, 0)');
    expect(onClose).not.toHaveBeenCalled();
  });
});

it('内嵌查看器不注册模态返回；切换图片会清除上一张的姿态', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const register = vi.fn();
  const src = fromStore(writable('/first.png'));
  const view = mount(ImageViewer, {
    target: host,
    context: new Map([[Symbol.for('shared-kit-svelte.dismiss-layer'), { register }]]),
    props: { get src() { return src.current; }, alt: '示例图片', presentation: { type: 'inline' } },
  });
  try {
    flushSync();
    const image = host.querySelector('img')!;
    expect(host.querySelector('[role="group"]')).not.toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(register).not.toHaveBeenCalled();
    expect(host.querySelector(`[aria-label="${m.image_viewer_close()}"]`)).toBeNull();
    sendTouch(image, 'touchstart', [touch(10, 10)]);
    sendTouch(image, 'touchmove', [touch(10, 150)]);
    sendTouch(image, 'touchend', [], [touch(10, 150)]);
    expect(image.style.transform).toContain('translate3d(0px, 0px, 0)');
    flushSync(() => host.querySelector<HTMLButtonElement>(`[aria-label="${m.image_viewer_rotate_right()}"]`)!.click());
    expect(image.style.transform).toContain('rotate(90deg)');
    flushSync(() => { src.current = '/second.png'; });
    const next = host.querySelector('img[src="/second.png"]') as HTMLImageElement;
    expect(next.style.transform).toBe('translate3d(0px, 0px, 0) scale(1) rotate(0deg)');
  } finally {
    await unmount(view);
    host.remove();
  }
});

it('原图比例可超过普通放大范围；重置回到适配窗口的姿态', async () => {
  const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
  const natural = vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(1000);
  try {
    await withViewer((dialog) => {
      const image = dialog.querySelector('img')!;
      const actual = dialog.querySelector<HTMLButtonElement>(`[aria-label="${m.image_viewer_actual_size()}"]`)!;
      expect(actual.disabled).toBe(true);
      flushSync(() => image.dispatchEvent(new Event('load')));
      expect(actual.disabled).toBe(false);
      flushSync(() => actual.click());
      expect(image.style.transform).toContain('scale(5)');
      flushSync(() => dialog.querySelector<HTMLButtonElement>(`[aria-label="${m.image_viewer_reset()}"]`)!.click());
      expect(image.style.transform).toBe('translate3d(0px, 0px, 0) scale(1) rotate(0deg)');
    });
  } finally {
    natural.mockRestore();
    width.mockRestore();
  }
});

it('滚轮放大以指针为中心，鼠标拖拽被取消后不会继续平移', async () => {
  await withViewer((dialog) => {
    const image = dialog.querySelector('img')!;
    vi.spyOn(image, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 100));
    const wheel = new WheelEvent('wheel', { cancelable: true, bubbles: true, deltaY: -100, clientX: 150, clientY: 50 });
    flushSync(() => image.dispatchEvent(wheel));
    expect(wheel.defaultPrevented).toBe(true);
    expect(image.style.transform).toContain('scale(1.15)');
    expect(parseFloat(/translate3d\(([^p]+)/.exec(image.style.transform)![1])).toBeCloseTo(-7.5);
    Object.defineProperty(image, 'setPointerCapture', { value: vi.fn() });
    function mouse(type: string, clientX: number) {
      const event = new MouseEvent(type, { bubbles: true, clientX, clientY: 50 });
      Object.defineProperties(event, { pointerType: { value: 'mouse' }, pointerId: { value: 4 } });
      flushSync(() => image.dispatchEvent(event));
    }
    mouse('pointerdown', 150);
    mouse('pointermove', 180);
    expect(image.setPointerCapture).toHaveBeenCalledWith(4);
    const moved = image.style.transform;
    expect(parseFloat(/translate3d\(([^p]+)/.exec(moved)![1])).toBeCloseTo(22.5);
    mouse('pointercancel', 180);
    mouse('pointermove', 240);
    expect(image.style.transform).toBe(moved);
  });
});
