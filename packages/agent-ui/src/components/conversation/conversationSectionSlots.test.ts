import { expect, it } from 'vitest';
import { ChatRenderItemType } from '../../model/index.js';
import { createConversationSectionSlots } from './conversationSectionSlots.svelte.js';
import { createConversationFlowSections } from './conversationTurns.js';

function reply(turnId: string, content: string) {
  return {
    type: ChatRenderItemType.AgentMessage,
    turnId,
    data: { id: turnId, content, phase: 'final_answer', isStreaming: true },
  } as const;
}

it('流式增量只更新当前轮内容，不发布新列表或替换历史轮次', () => {
  const group = createConversationFlowSections();
  const flow = createConversationSectionSlots();
  const history = Array.from({ length: 120 }, (_, i) => reply(`history-${i}`, '旧回复'));
  flow.update('test', group([...history, reply('current', '正在')]));
  const list = flow.slots;
  const historyValues = list.slice(0, -1).map((slot) => slot.section);
  const currentSlot = list.at(-1)!;
  const current = currentSlot.section;

  flow.update('test', group([...history, reply('current', '正在生成')]));

  expect(flow.slots).toBe(list);
  expect(list.at(-1)).toBe(currentSlot);
  expect(currentSlot.section).not.toBe(current);
  expect(currentSlot.section).toMatchObject({
    key: 'turn:current',
    agentTurn: { entries: [{ item: { data: { content: '正在生成' } } }] },
  });
  historyValues.forEach((section, index) => expect(list[index].section).toBe(section));
});

it('分页、删除和切会话时按新顺序发布，只有同会话的保留轮次复用', () => {
  const group = createConversationFlowSections();
  const flow = createConversationSectionSlots();
  const first = reply('first', '第一轮');
  const earlier = reply('earlier', '更旧的一轮');
  flow.update('test', group([first]));
  const firstSlot = flow.slots[0];

  flow.update('test', group([earlier, first]));
  expect(flow.slots.map((slot) => slot.key)).toEqual(['turn:earlier', 'turn:first']);
  expect(flow.slots[1]).toBe(firstSlot);

  flow.update('test', group([earlier]));
  expect(flow.slots.map((slot) => slot.key)).toEqual(['turn:earlier']);

  const earlierSlot = flow.slots[0];
  flow.update('another', group([earlier]));
  expect(flow.slots[0]).not.toBe(earlierSlot);
});
