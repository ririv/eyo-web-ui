// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { ChatRenderItemType, type ChatRenderItem } from '../../model/index.js';
import { animateConversationInsertion, createConversationInsertion } from './conversationInsertion.js';

function message(id: string, content = id): ChatRenderItem {
  return { type: ChatRenderItemType.UserMessage, data: { id, content } };
}

it('只播同一会话新增的条目（包括插在已有条目之间的事件），每个条目只消费一次', () => {
  const insertion = createConversationInsertion();
  insertion.update('A', [message('existing'), message('tail')]);
  expect(insertion.take('user_message:existing')).toBeUndefined();

  insertion.update('A', [message('older'), message('existing'), message('new'), message('tail')]);
  expect(insertion.take('user_message:older')).toBeUndefined();
  expect(insertion.take('user_message:new')).toBeDefined();
  expect(insertion.take('user_message:new')).toBeUndefined();
  insertion.update('A', [message('older'), message('existing'), message('new', '后续更新'), message('tail')]);
  expect(insertion.take('user_message:new')).toBeUndefined();
  expect(insertion.take('user_message:existing')).toBeUndefined();
});

it('切换会话和替换历史不把整批内容当成新行，空会话可为第一条消息播放入场', () => {
  const insertion = createConversationInsertion();
  insertion.update('A', [message('a')]);
  insertion.update('A', [message('a'), message('unshown')]);
  insertion.update('B', [message('unshown')]);
  expect(insertion.take('user_message:unshown')).toBeUndefined();

  insertion.update('B', [message('snapshot')]);
  expect(insertion.take('user_message:snapshot')).toBeUndefined();
  insertion.update('C', []);
  insertion.update('C', [message('first')]);
  expect(insertion.take('user_message:first')).toBeDefined();
});

it('历史定位只建立基线；渲染时未挂载的条目不延迟到手动展开再播', () => {
  const insertion = createConversationInsertion();
  insertion.update('A', []);
  insertion.update('A', [message('history')], true);
  expect(insertion.take('user_message:history')).toBeUndefined();

  const settle = insertion.update('A', [message('history'), message('hidden')]);
  settle?.();
  expect(insertion.take('user_message:hidden')).toBeUndefined();
});

it('正文变化不重建入场批次，后续真正新增的条目仍能播放', () => {
  const insertion = createConversationInsertion();
  const earlier = message('earlier');
  insertion.update('A', [earlier]);
  const hiddenBatch = insertion.update('A', [earlier, message('streaming')]);
  expect(hiddenBatch).toBeTypeOf('function');

  expect(insertion.update('A', [earlier, message('streaming', '有新正文')])).toBeUndefined();
  expect(insertion.take('user_message:streaming')).toBeUndefined();

  insertion.update('A', [message('older'), earlier, message('streaming'), message('new')]);
  hiddenBatch?.();
  expect(insertion.take('user_message:older')).toBeUndefined();
  expect(insertion.take('user_message:new')).toBeDefined();
});

it('只测量仍然挂载的可见行，同批等待读取完布局后以相同时长开播', () => {
  const insertion = createConversationInsertion();
  insertion.update('A', []);
  const settle = insertion.update('A', ['a', 'b', 'c', 'empty', 'removed'].map((id) => message(id)));
  const measurements: string[] = [];
  const events: string[] = [];

  function add(id: string, height: number) {
    const row = document.createElement('div');
    const content = row.appendChild(document.createElement('div'));
    content.style.paddingBlockStart = '0px';
    vi.spyOn(row, 'getBoundingClientRect').mockImplementation(() => {
      measurements.push(id);
      return new DOMRect(0, 0, 300, height);
    });
    const animate = vi.spyOn(row, 'animate');
    const original = animate.getMockImplementation() ?? Element.prototype.animate;
    animate.mockImplementation((frames, options) => {
      events.push(`${id}:${measurements.length}`);
      return original.call(row, frames, options);
    });
    return { action: animateConversationInsertion(content, () => insertion.take(`user_message:${id}`)), animate };
  }

  const visible = [add('a', 22), add('b', 38), add('c', 38)];
  const empty = add('empty', 0);
  const removed = add('removed', 250);
  removed.action?.destroy();
  settle?.();
  expect(measurements).toEqual(['a', 'b', 'c', 'empty']);
  expect(events).toEqual(['a:4', 'b:4', 'c:4']);
  for (const row of visible) {
    expect(row.animate).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({ duration: 208 }));
  }
  expect(empty.animate).not.toHaveBeenCalled();
  expect(removed.animate).not.toHaveBeenCalled();
});

it('尾部新行保持完整高度，只推入外框，重叠的下一批从当前可见高度接续', () => {
  const insertion = createConversationInsertion();
  const earlier = message('earlier');
  const first = message('first');
  const next = message('next');
  insertion.update('A', [earlier]);
  const track = document.createElement('div');
  track.setAttribute('data-conversation-push-track', '');
  track.style.maskSize = '100% 100%';
  const previous = { playState: 'running', cancel: vi.fn(), onfinish: null } as unknown as Animation;
  const animateTrack = vi.spyOn(track, 'animate').mockReturnValue(previous);
  const measureTrack = vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 300, 60));

  function add(id: string, y: number, height: number) {
    const row = track.appendChild(document.createElement('div'));
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, y, 300, height));
    const content = row.appendChild(document.createElement('div'));
    content.style.paddingBlockStart = '16px';
    animateConversationInsertion(content, () => insertion.take(`user_message:${id}`));
    return { row: vi.spyOn(row, 'animate'), content: vi.spyOn(content, 'animate') };
  }

  add('earlier', 100, 22);
  const settleFirst = insertion.update('A', [earlier, first]);
  const firstRow = add('first', 122, 38);
  settleFirst?.();
  expect(animateTrack.mock.calls[0]?.[0]).toMatchObject([
    { height: '22px' }, { height: '30px' }, { height: '52px' }, { height: '60px' },
  ]);

  measureTrack.mockReturnValue(new DOMRect(0, 100, 300, 39));
  const settleNext = insertion.update('A', [earlier, first, next]);
  const nextRow = add('next', 160, 38);
  settleNext?.();
  expect(previous.cancel).toHaveBeenCalledOnce();
  expect(animateTrack.mock.calls[1]?.[0]).toMatchObject([
    { height: '39px', maskSize: '100% 100%' }, { height: '47px' }, { height: '90px' }, { height: '98px' },
  ]);
  expect(firstRow.row).not.toHaveBeenCalled();
  expect(firstRow.content).not.toHaveBeenCalled();
  expect(nextRow.row).not.toHaveBeenCalled();
  expect(nextRow.content).not.toHaveBeenCalled();
});

it('进入后台时取消正在展开的消息，也丢弃还没开始的入场动画', () => {
  const insertion = createConversationInsertion();
  const original = message('original');
  const animated = message('animated');
  const queued = message('queued');
  insertion.update('A', [original]);

  function add(id: string) {
    const row = document.createElement('div');
    const content = row.appendChild(document.createElement('div'));
    content.style.paddingBlockStart = '16px';
    const layout = { cancel: vi.fn(), onfinish: null } as unknown as Animation;
    const visual = { cancel: vi.fn(), onfinish: null } as unknown as Animation;
    const rowAnimate = vi.spyOn(row, 'animate').mockReturnValue(layout);
    const contentAnimate = vi.spyOn(content, 'animate').mockReturnValue(visual);
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 38));
    animateConversationInsertion(content, () => insertion.take(`user_message:${id}`));
    return { layout, visual, rowAnimate, contentAnimate };
  }

  const settleFirst = insertion.update('A', [original, animated]);
  const first = add('animated');
  settleFirst?.();
  expect(first.rowAnimate).toHaveBeenCalledOnce();
  expect(first.contentAnimate).toHaveBeenCalledOnce();
  const settleQueued = insertion.update('A', [original, animated, queued]);
  const waiting = add('queued');
  insertion.cancelMotion();
  settleQueued?.();
  expect(first.layout.cancel).toHaveBeenCalledOnce();
  expect(first.visual.cancel).toHaveBeenCalledOnce();
  expect(waiting.rowAnimate).not.toHaveBeenCalled();
  expect(waiting.contentAnimate).not.toHaveBeenCalled();

  const baseline = [original, animated, queued, message('background')];
  insertion.update('A', baseline, true);
  insertion.update('A', [...baseline, message('foreground')]);
  expect(insertion.take('user_message:queued')).toBeUndefined();
  expect(insertion.take('user_message:background')).toBeUndefined();
  expect(insertion.take('user_message:foreground')).toBeDefined();
});
