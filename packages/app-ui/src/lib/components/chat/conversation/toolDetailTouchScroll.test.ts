// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createToolDetailTouchScroll } from './toolDetailTouchScroll';

afterEach(() => vi.unstubAllGlobals());

function fixture(innerTop = 370, outerTop = 500, height = 2000) {
  const frames = new Map<number, FrameRequestCallback>();
  let nextId = 0;
  let frameTime = performance.now();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextId, callback);
    return nextId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
  const body = document.createElement('div');
  const detail = document.createElement('div');
  detail.dataset.toolDetailScroll = 'overflow';
  body.append(detail);
  Object.defineProperties(body, {
    clientHeight: { value: 600 },
    scrollHeight: { value: height },
  });
  Object.defineProperties(detail, {
    clientHeight: { value: 160 },
    scrollHeight: { value: 560 },
  });
  body.scrollTop = outerTop;
  detail.scrollTop = innerTop;
  const handoff = vi.fn();
  const release = vi.fn();
  const chain = createToolDetailTouchScroll({ onBodyHandoff: handoff, onBodyRelease: release });
  function event(type: string, y: number, at: number, x = 0) {
    const ending = type === 'touchend' || type === 'touchcancel';
    return { type, target: detail, timeStamp: at,
      touches: ending ? [] : [{ identifier: 1, clientX: x, clientY: y }],
    } as unknown as TouchEvent;
  }
  return {
    chain, handoff, release, detail, body,
    pendingFrames: () => frames.size,
    frame: (elapsed = 16) => {
      frameTime = Math.max(frameTime, performance.now()) + elapsed;
      const callbacks = [...frames.values()];
      frames.clear();
      for (const callback of callbacks) callback(frameTime);
    },
    position: () => [detail.scrollTop, body.scrollTop],
    start: (y: number, at = 0, mode: 'normal' | 'isolated' = 'normal') => chain.start(
      event('touchstart', y, at), body, mode, '[data-nested-scroll]',
    ),
    drag: (y: number, at: number, x = 0) => chain.drag(event('touchmove', y, at, x)),
    end: (at: number, reduced = true) => chain.end(event('touchend', 0, at), reduced),
    cancel: () => chain.end(event('touchcancel', 0, 0), false),
  };
}

describe('工具详情触摸接力', () => {
  it('越过底部后正文独占，反向也不再滚内框，下一次触摸才重新分配', () => {
    const view = fixture();
    view.start(200);
    view.drag(162, 30);
    expect(view.position()).toEqual([400, 500]);
    view.drag(138, 60);
    expect(view.position()).toEqual([400, 524]);
    view.drag(170, 90);
    expect(view.position()).toEqual([400, 492]);
    expect(view.handoff).toHaveBeenCalledOnce();
    view.end(100);
    expect(view.release).toHaveBeenCalledOnce();
    view.start(170, 120);
    view.drag(200, 155);
    expect(view.position()).toEqual([378, 492]);
  });

  it('正文只要消费过位移，即使随后到顶，反向时仍然由正文滚动', () => {
    const view = fixture(20, 10);
    view.start(100);
    view.drag(147, 25);
    expect(view.position()).toEqual([0, 0]);
    view.drag(126, 50);
    expect(view.position()).toEqual([0, 21]);
    expect(view.handoff).toHaveBeenCalledOnce();
  });

  it.each([
    { innerTop: 20, outerTop: 0, edge: 0, direction: 1 },
    { innerTop: 380, outerTop: 1400, edge: 400, direction: -1 },
  ])('正文已在边缘时不提前接手；反向后还是内框滚动 ($edge)', ({
    innerTop, outerTop, edge, direction,
  }) => {
    const view = fixture(innerTop, outerTop);
    view.start(200);
    view.drag(200 + direction * 47, 25);
    expect(view.position()).toEqual([edge, outerTop]);
    expect(view.handoff).not.toHaveBeenCalled();
    expect(view.chain.ownsBody).toBe(false);
    view.drag(200 + direction * 26, 50);
    expect(view.position()).toEqual([edge + direction * 21, outerTop]);
    view.end(55);
    expect(view.release).not.toHaveBeenCalled();
  });

  it('开头略偏横向也能识别后续竖拖，不丢失阈值之外的累计位移', () => {
    const view = fixture(100);
    view.start(200);
    view.drag(188, 15, 13);
    expect(view.position()).toEqual([100, 500]);
    view.drag(171, 30, 13);
    expect(view.position()).toEqual([121, 500]);
    expect(view.handoff).not.toHaveBeenCalled();
  });

  it('松手后的惯性沿同一次接力继续，取消或新手势不会继承惯性', () => {
    const view = fixture(350);
    view.start(200);
    view.drag(174, 20);
    view.drag(150, 40);
    view.end(45, false);
    expect(view.position()).toEqual([392, 500]);
    view.frame(40);
    expect(view.position()[0]).toBe(400);
    expect(view.position()[1]).toBeGreaterThan(500);
    view.start(120, 100);
    expect(view.pendingFrames()).toBe(0);
    view.drag(153, 120);
    expect(view.position()[0]).toBe(375);
    view.cancel();
    expect(view.pendingFrames()).toBe(0);
  });

  it('连着两次触摸更新不等动画帧，接手后的反向立即滚正文', () => {
    const view = fixture();
    view.start(200);
    view.drag(146, 8);
    expect(view.position()).toEqual([400, 516]);
    view.drag(166, 12);
    expect(view.position()).toEqual([400, 496]);
    expect(view.pendingFrames()).toBe(0);
    expect(view.handoff).toHaveBeenCalledOnce();
  });

  it('隔离内框直到惯性结束；取消或新输入会恢复原生滚动', () => {
    const view = fixture(350);
    const isolated = () => view.detail.hasAttribute('data-tool-detail-touch-isolated');
    const bodyIsolated = () => view.body.hasAttribute('data-tool-detail-touch-body-isolated');
    view.start(200, 0, 'isolated');
    expect(isolated()).toBe(true);
    expect(bodyIsolated()).toBe(true);
    view.drag(170, 20);
    view.drag(130, 40);
    expect(view.chain.ownsBody).toBe(true);
    view.end(45, false);
    expect(isolated()).toBe(true);
    expect(bodyIsolated()).toBe(true);
    for (let frame = 0; frame < 80 && view.pendingFrames() > 0; frame++) view.frame(16);
    expect(isolated()).toBe(false);
    expect(bodyIsolated()).toBe(false);

    view.start(200, 1000, 'isolated');
    expect(isolated()).toBe(true);
    view.cancel();
    expect(isolated()).toBe(false);
    expect(bodyIsolated()).toBe(false);

    view.start(200, 1100, 'isolated');
    view.start(200, 1200, 'normal');
    expect(isolated()).toBe(false);
  });
});

describe('长思考触摸接力', () => {
  function pinnedView(pin = 500, height = 2000) {
    const view = fixture(370, 500, height);
    const area = view.body.appendChild(document.createElement('div'));
    area.dataset.nestedScroll = '';
    let contentHeight = 900;
    Object.defineProperties(area, { clientHeight: { value: 400 }, scrollHeight: { get: () => contentHeight } });
    view.body.getBoundingClientRect = () => ({ top: 0, bottom: 600 }) as DOMRect;
    area.getBoundingClientRect = () =>
      ({ top: pin - view.body.scrollTop, bottom: pin + 400 - view.body.scrollTop }) as DOMRect;
    return { ...view, area, grow: (extra: number) => { contentHeight += extra; } };
  }

  it('惯性期间思考继续增长，先读新增内容，再交还正文', () => {
    const view = pinnedView();
    document.body.append(view.body);
    try {
      delete view.detail.dataset.toolDetailScroll;
      view.area.scrollTop = 450;
      view.start(200);
      view.drag(160, 20);
      view.end(25, false);
      view.grow(250);
      view.frame(40);
      expect(view.body.scrollTop).toBe(500);
      expect(view.area.scrollTop).toBeGreaterThan(500);
      view.frame(200);
      expect(view.area.scrollTop).toBe(750);
      expect(view.body.scrollTop).toBeGreaterThan(500);
      view.chain.stop();
    } finally {
      view.body.remove();
    }
  });

  it('没有展开的长思考时，普通正文不截获触摸', () => {
    const view = fixture();
    delete view.detail.dataset.toolDetailScroll;
    view.start(400);
    expect(view.drag(50, 40)).toBe(false);
    view.end(50, false);
    expect(view.pendingFrames()).toBe(0);
    expect(view.handoff).not.toHaveBeenCalled();
  });

  it.each([1, -1])('三屏外起滑，松手后的惯性仍停靠并进入思考区（方向 %i）', (sign) => {
    const pin = 2200;
    const view = pinnedView(pin, 5000);
    document.body.append(view.body);
    try {
      delete view.detail.dataset.toolDetailScroll;
      view.body.scrollTop = pin - sign * 1850;
      const initial = sign > 0 ? 0 : 500;
      view.area.scrollTop = initial;
      const y = sign > 0 ? 560 : 40;
      view.start(y);
      view.drag(y - sign * 240, 30);
      view.drag(y - sign * 520, 60);
      view.end(70, false);
      expect(view.body.scrollTop).toBe(pin - sign * 1338);
      expect(view.area.scrollTop).toBe(initial);
      for (let i = 0; i < 140 && view.pendingFrames(); i++) {
        view.frame();
        expect((view.body.scrollTop - pin) * sign).toBeLessThanOrEqual(0);
      }
      expect(view.body.scrollTop).toBe(pin);
      expect((view.area.scrollTop - initial) * sign).toBeGreaterThan(100);
      expect(view.release).toHaveBeenCalledOnce();
    } finally {
      view.body.remove();
    }
  });

  it.each([1, -1])('松手后惯性从思考框连续进入正文，再按下立即停止（方向 %i）', (sign) => {
    const view = pinnedView();
    document.body.append(view.body);
    try {
      delete view.detail.dataset.toolDetailScroll;
      view.area.scrollTop = sign > 0 ? 445 : 55;
      view.start(200);
      view.drag(200 - sign * 28, 20);
      view.drag(200 - sign * 48, 40);
      view.end(45, false);
      expect(view.body.scrollTop).toBe(500);
      view.frame(35);
      expect(view.area.scrollTop).toBe(sign > 0 ? 500 : 0);
      const after = view.body.scrollTop;
      expect((after - 500) * sign).toBeGreaterThan(0);
      view.frame();
      expect((view.body.scrollTop - after) * sign).toBeGreaterThan(0);
      view.start(140, 150);
      expect(view.pendingFrames()).toBe(0);
    } finally {
      view.body.remove();
    }
  });

  it('从工具详情开始时先耗尽工具，再按正文路径进入长思考', () => {
    const view = pinnedView();
    view.start(200);
    view.drag(132, 30);
    expect(view.position()).toEqual([400, 500]);
    expect(view.area.scrollTop).toBe(30);
    expect(view.handoff).toHaveBeenCalledOnce();
    view.end(40);
  });

  it('正文先滚到标题贴顶，再滚思考内容，并取消原生滚动', () => {
    const body = document.body.appendChild(document.createElement('div'));
    const text = body.appendChild(document.createElement('p'));
    const area = body.appendChild(document.createElement('div'));
    area.dataset.nestedScroll = '';
    Object.defineProperties(body, { clientHeight: { value: 100 }, scrollHeight: { value: 1000 } });
    Object.defineProperties(area, { clientHeight: { value: 80 }, scrollHeight: { value: 280 } });
    const rect = (top: number, height: number) => ({ top, bottom: top + height }) as DOMRect;
    vi.spyOn(body, 'getBoundingClientRect').mockImplementation(() => rect(0, 100));
    vi.spyOn(area, 'getBoundingClientRect').mockImplementation(() => rect(300 - body.scrollTop, 80));
    body.scrollTop = 200;
    const chain = createToolDetailTouchScroll({ onBodyHandoff: vi.fn(), onBodyRelease: vi.fn() });
    const preventDefault = vi.fn();
    const touch = (type: string, y: number, at: number) => ({
      type, target: text, timeStamp: at, cancelable: true, preventDefault,
      touches: type === 'touchend' ? [] : [{ identifier: 1, clientX: 0, clientY: y }],
    }) as unknown as TouchEvent;

    chain.start(touch('touchstart', 500, 0), body, 'normal', '[data-nested-scroll]');
    chain.drag(touch('touchmove', 492, 10));
    chain.drag(touch('touchmove', 342, 20));

    expect([body.scrollTop, area.scrollTop]).toEqual([300, 50]);
    expect(preventDefault).toHaveBeenCalledTimes(2);
    chain.end(touch('touchend', 0, 30), true);
    body.remove();
  });
});
