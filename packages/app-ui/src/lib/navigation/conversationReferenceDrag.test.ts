// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createConversationReferenceDrag } from './conversationReferenceDrag.svelte';

const reference = { threadId: 'test-thread', title: '预览会话' };
const point = { x: 280, y: 660 };
const sidebar = new DOMRect(0, 0, 256, 772);
let hit: HTMLElement | null;
let previousHitTest: PropertyDescriptor | undefined;

beforeEach(() => {
  previousHitTest = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => hit });
  hit = null;
});

afterEach(() => {
  // jsdom 未实现命中测试；用例提供实际落点对应的 DOM 节点。
  if (previousHitTest) Object.defineProperty(document, 'elementFromPoint', previousHitTest);
  else Reflect.deleteProperty(document, 'elementFromPoint');
  document.body.replaceChildren();
});

describe('会话引用拖放', () => {
  it('用松手时的命中节点决定目标，转场中的其它输入栏不写入', () => {
    const drag = createConversationReferenceDrag();
    const first = document.createElement('div');
    const second = document.createElement('div');
    const child = second.appendChild(document.createElement('span'));
    document.body.append(first, second);
    const insertFirst = vi.fn();
    const insertSecond = vi.fn();
    drag.register(first, insertFirst);
    drag.register(second, insertSecond);
    hit = first;
    drag.start(reference, point, sidebar, 'split');
    hit = child;
    drag.move(point);
    expect(drag.state).toMatchObject({ type: 'dragging', target: second });
    expect(drag.drop(point)).toBe(true);
    expect(insertFirst).not.toHaveBeenCalled();
    expect(insertSecond).toHaveBeenCalledOnce();
    expect(insertSecond).toHaveBeenCalledWith(reference);
    expect(drag.state.type).toBe('idle');
  });

  it('松手时输入栏已被遮挡或卸载，不写入草稿', () => {
    const drag = createConversationReferenceDrag();
    const editor = document.body.appendChild(document.createElement('div'));
    const overlay = document.body.appendChild(document.createElement('div'));
    const insert = vi.fn();
    const unregister = drag.register(editor, insert);
    hit = editor;
    drag.start(reference, point, sidebar, 'split');
    hit = overlay;
    expect(drag.drop(point)).toBe(false);
    hit = editor;
    drag.start(reference, point, sidebar, 'split');
    unregister();
    expect(drag.drop(point)).toBe(false);
    expect(insert).not.toHaveBeenCalled();
  });

  it('手势取消后不写入仍命中的输入栏', () => {
    const drag = createConversationReferenceDrag();
    const composer = document.body.appendChild(document.createElement('div'));
    const insert = vi.fn();
    drag.register(composer, insert);
    hit = composer;
    drag.start(reference, point, sidebar, 'split');
    drag.cancel();
    expect(drag.drop(point)).toBe(false);
    expect(insert).not.toHaveBeenCalled();
  });

  it('抽屉遮住输入栏时，曲线连接抽屉右侧和输入栏露出的上边缘', () => {
    const drag = createConversationReferenceDrag();
    const composer = document.body.appendChild(document.createElement('div'));
    vi.spyOn(composer, 'getBoundingClientRect').mockReturnValue(new DOMRect(16, 680, 627, 72));
    const unregister = drag.register(composer, vi.fn());
    drag.start(reference, point, sidebar, 'stacked');
    drag.move({ x: 355, y: 700 });
    expect(drag.state).toMatchObject({
      type: 'dragging',
      point: { x: 355, y: 700 },
      guide: { from: { x: 262, y: 552 }, to: { x: 434, y: 674 }, entry: 'top' },
    });
    unregister();
    expect(drag.state).toMatchObject({ type: 'dragging', guide: null });
  });

  it('分栏时指向输入栏边缘中点，与侧栏和输入栏都保留间距', () => {
    const drag = createConversationReferenceDrag();
    const composer = document.body.appendChild(document.createElement('div'));
    vi.spyOn(composer, 'getBoundingClientRect').mockReturnValue(new DOMRect(312, 680, 544, 72));
    drag.register(composer, vi.fn());
    drag.start(reference, { x: 80, y: 330 }, sidebar, 'split');
    expect(drag.state).toMatchObject({
      guide: { from: { x: 262, y: 520 }, to: { x: 306, y: 716 }, entry: 'left' },
    });
  });

  it('重播只是展示引导，旧动画的结束回调也不能结束新的重播', () => {
    const drag = createConversationReferenceDrag();
    const composer = document.body.appendChild(document.createElement('div'));
    vi.spyOn(composer, 'getBoundingClientRect').mockReturnValue(new DOMRect(312, 680, 544, 72));
    const insert = vi.fn();
    drag.register(composer, insert);
    hit = composer;
    drag.preview(sidebar, 'split');
    expect(drag.state).toMatchObject({ type: 'preview', guide: { to: { x: 306, y: 716 } } });
    expect(drag.drop(point)).toBe(false);
    drag.preview(sidebar, 'split');
    drag.finishPreview(1);
    expect(drag.state).toMatchObject({ type: 'preview', id: 2 });
    drag.finishPreview(2);
    expect(drag.state.type).toBe('idle');
    expect(insert).not.toHaveBeenCalled();
  });
});
