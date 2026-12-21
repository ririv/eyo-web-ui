// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { drag, type DragOptions } from './drag';

let container: HTMLDivElement;
let child: HTMLButtonElement;
let captured: number[];

function pointer(
  type: string,
  init: { x: number; y: number; time?: number; pointerId?: number; isPrimary?: boolean },
) {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: init.pointerId ?? 1,
    pointerType: 'touch',
    isPrimary: init.isPrimary ?? true,
    clientX: init.x,
    clientY: init.y,
  });
  // jsdom 以创建时刻作时间戳，测速需要可控的时间。
  Object.defineProperty(event, 'timeStamp', { value: init.time ?? 0 });
  return event;
}

function press(type: string, x: number, y: number, time = 0) {
  child.dispatchEvent(pointer(type, { x, y, time }));
}

function pointerClick(detail = 1) {
  child.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }));
}

function setup(overrides: Partial<DragOptions> = {}) {
  const callbacks = {
    onStart: vi.fn(),
    onMove: vi.fn(),
    onEnd: vi.fn(),
    onCancel: vi.fn(),
  };
  const options: DragOptions = { axis: 'x', pointerTypes: ['touch'], ...callbacks, ...overrides };
  const handle = drag(container, options);
  return { handle, options, ...callbacks };
}

beforeEach(() => {
  container = document.createElement('div');
  child = document.createElement('button');
  container.append(child);
  document.body.append(container);
  captured = [];
  // jsdom 没有实现指针捕获，这里记下 action 的捕获与释放。
  container.setPointerCapture = (pointerId: number) => {
    captured.push(pointerId);
  };
  container.hasPointerCapture = (pointerId: number) => captured.includes(pointerId);
  container.releasePointerCapture = (pointerId: number) => {
    captured = captured.filter((id) => id !== pointerId);
  };
});

afterEach(() => container.remove());

describe('drag action', () => {
  it('默认按下即开始拖拽并捕获指针', () => {
    const { onStart } = setup();

    press('pointerdown', 100, 100);

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(captured).toEqual([1]);
  });

  it('设了 slop 时点按既不捕获也不通知，子元素照常收到 click', () => {
    const { onStart, onEnd } = setup({ slop: 10 });
    const clicked = vi.fn();
    child.addEventListener('click', clicked);

    press('pointerdown', 100, 100);
    press('pointermove', 94, 104);
    press('pointerup', 94, 104);
    pointerClick();

    expect(onStart).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
    expect(captured).toEqual([]);
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('越过 slop 且方向符合时，从越过阈值的位置开始拖拽', () => {
    const { onStart, onMove, onEnd } = setup({ slop: 10 });

    press('pointerdown', 200, 100, 0);
    press('pointermove', 188, 102, 16);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(captured).toEqual([1]);

    press('pointermove', 150, 110, 48);
    expect(onMove).toHaveBeenLastCalledWith(expect.objectContaining({ deltaX: -38, deltaY: 0 }));

    press('pointerup', 120, 110, 64);
    expect(onEnd).toHaveBeenCalledTimes(1);
    const release = onEnd.mock.calls[0][0];
    expect(release.deltaX).toBe(-68);
    expect(release.velocityX).toBeCloseTo(-68 / 48);
    expect(captured).toEqual([]);
  });

  it('越过 slop 时位移主要沿另一条轴，这次按压整个让给原生滚动', () => {
    const { onStart, onMove, onEnd } = setup({ slop: 10 });

    press('pointerdown', 200, 100);
    press('pointermove', 196, 115);
    press('pointermove', 120, 118);
    press('pointerup', 120, 118);

    expect(onStart).not.toHaveBeenCalled();
    expect(onMove).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
    expect(captured).toEqual([]);
  });

  it('用真正的按下目标判断方向，不符合时把整次按压让给其它手势', () => {
    const canActivate = vi.fn(({ deltaX }: Parameters<NonNullable<DragOptions['canActivate']>>[0]) => deltaX > 0);
    const { onStart, onEnd } = setup({ slop: 10, canActivate });
    press('pointerdown', 200, 100);
    press('pointermove', 180, 100);
    press('pointermove', 225, 100);
    press('pointerup', 230, 100);
    expect(canActivate).toHaveBeenCalledOnce();
    expect(canActivate).toHaveBeenCalledWith({
      startTarget: child, pointerType: 'touch', deltaX: -20, deltaY: 0,
    });
    expect(onStart).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();

    press('pointerdown', 200, 100);
    press('pointermove', 216, 100);
    press('pointerup', 230, 100);
    expect(onStart).toHaveBeenCalledOnce();
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it('拖过之后补发的 click 被拦下，键盘 click 与下一次点按不受影响', () => {
    setup({ slop: 10 });
    const clicked = vi.fn();
    child.addEventListener('click', clicked);

    press('pointerdown', 200, 100);
    press('pointermove', 170, 100);
    press('pointerup', 170, 100);
    pointerClick();
    expect(clicked).not.toHaveBeenCalled();

    press('pointerdown', 200, 100);
    press('pointermove', 170, 100);
    press('pointerup', 170, 100);
    pointerClick(0);
    expect(clicked).toHaveBeenCalledTimes(1);

    press('pointerdown', 100, 100);
    press('pointerup', 100, 100);
    pointerClick();
    expect(clicked).toHaveBeenCalledTimes(2);
  });

  it('拖拽中关掉 enabled 会通知 onCancel，之后松手不再回调', () => {
    const { handle, options, onCancel, onEnd } = setup({ slop: 10 });

    press('pointerdown', 200, 100);
    press('pointermove', 170, 100);
    handle.update({ ...options, enabled: false });
    press('pointerup', 150, 100);

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onEnd).not.toHaveBeenCalled();
    expect(captured).toEqual([]);
  });

  it('拖拽中丢失指针捕获按打断处理，之后松手不再回调', () => {
    const { onCancel, onEnd } = setup({ slop: 10 });

    press('pointerdown', 200, 100);
    press('pointermove', 170, 100);
    container.dispatchEvent(pointer('lostpointercapture', { x: 170, y: 100 }));
    press('pointerup', 150, 100);

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('子元素的隐式捕获转交给容器时，不会取消容器刚开始的拖动', () => {
    const { onMove, onEnd, onCancel } = setup({ slop: 10 });
    press('pointerdown', 200, 100);
    press('pointermove', 180, 100, 16);
    press('lostpointercapture', 180, 100, 17);
    press('pointermove', 145, 100, 32);
    press('pointerup', 110, 100, 48);
    expect(onMove).toHaveBeenCalledOnce();
    expect(onEnd).toHaveBeenCalledOnce();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('等待阶段指针移出节点，越过 slop 后仍能开始拖拽且不重复回调', () => {
    const { onStart, onMove, onEnd } = setup({ slop: 10 });
    const outside = (type: string, x: number) =>
      document.body.dispatchEvent(pointer(type, { x, y: 100 }));

    press('pointerdown', 200, 100);
    press('pointermove', 196, 100);
    // 小把手很快被移出，之后的移动落在节点外。
    outside('pointermove', 180);
    expect(onStart).toHaveBeenCalledTimes(1);

    outside('pointermove', 150);
    expect(onMove).toHaveBeenCalledTimes(1);
    // 拿到捕获后落在节点上的移动只由节点处理一次。
    press('pointermove', 140, 100);
    expect(onMove).toHaveBeenCalledTimes(2);

    outside('pointerup', 140);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('鼠标在窗口外松开后再移动，按松手收尾', () => {
    const { onEnd, onCancel } = setup({ pointerTypes: ['mouse'] });
    const mouse = (type: string, x: number, buttons: number, target: Element = child) => {
      const event = new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        buttons,
        clientX: x,
        clientY: 100,
      });
      target.dispatchEvent(event);
    };

    mouse('pointerdown', 100, 1);
    mouse('pointermove', 150, 1);
    // 捕获已失效，之后的移动落在别处。
    mouse('pointermove', 160, 0, document.body);

    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd.mock.calls[0][0]).toMatchObject({ deltaX: 60, x: 160 });
    expect(onCancel).not.toHaveBeenCalled();
    expect(captured).toEqual([]);
  });

  it('环境不上报 buttons 时不会把移动误当松手', () => {
    const { onEnd, onMove } = setup({ pointerTypes: ['mouse'] });
    const mouse = (type: string, x: number) =>
      child.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerId: 1,
          pointerType: 'mouse',
          isPrimary: true,
          buttons: 0,
          clientX: x,
          clientY: 100,
        }),
      );

    mouse('pointerdown', 100);
    mouse('pointermove', 150);
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onEnd).not.toHaveBeenCalled();

    // 松手事件落在节点外时由 window 兜底。
    document.body.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        clientX: 170,
        clientY: 100,
      }),
    );
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('拖拽中节点被卸载会通知 onCancel，等待阶段卸载则不通知', () => {
    const pending = setup({ slop: 10 });
    press('pointerdown', 200, 100);
    pending.handle.destroy();
    expect(pending.onCancel).not.toHaveBeenCalled();

    const dragging = setup({ slop: 10 });
    press('pointerdown', 200, 100);
    press('pointermove', 170, 100);
    dragging.handle.destroy();
    expect(dragging.onCancel).toHaveBeenCalledTimes(1);
  });

  it('只更新回调不会打断进行中的拖拽', () => {
    const { handle, options } = setup({ slop: 10 });
    const onMove = vi.fn();

    press('pointerdown', 200, 100);
    press('pointermove', 188, 100);
    handle.update({ ...options, onMove });
    press('pointermove', 150, 100);

    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ deltaX: -38 }));
  });

  it('pointercancel 在等待阶段不通知，拖拽中才通知 onCancel', () => {
    const { onCancel } = setup({ slop: 10 });

    press('pointerdown', 200, 100);
    press('pointercancel', 200, 100);
    expect(onCancel).not.toHaveBeenCalled();

    press('pointerdown', 200, 100);
    press('pointermove', 170, 100);
    press('pointercancel', 170, 100);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('第二根手指按下不会打断主指针的识别', () => {
    const { onStart } = setup({ slop: 10 });

    press('pointerdown', 200, 100);
    child.dispatchEvent(pointer('pointerdown', { x: 50, y: 50, pointerId: 2, isPrimary: false }));
    press('pointermove', 170, 100);

    expect(onStart).toHaveBeenCalledTimes(1);
  });
});
