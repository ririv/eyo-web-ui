import type { ConversationFlowSection } from './conversationTurns.js';

function createSectionSlot(section: ConversationFlowSection) {
  let current = $state.raw(section);
  return {
    key: section.key,
    get section() { return current; },
    update(section: ConversationFlowSection) { current = section; },
  };
}

/** 条目内容独立更新；只有分组的增删或顺序变化才发布新的列表。 */
export function createConversationSectionSlots() {
  type Slot = ReturnType<typeof createSectionSlot>;
  let slots = $state.raw<Slot[]>([]);
  let byKey = new Map<string, Slot>();
  let previousThreadId: string | undefined;

  return {
    get slots() { return slots; },
    update(threadId: string, sections: ConversationFlowSection[]) {
      const sameThread = previousThreadId === threadId;
      if (sameThread && sections.length === slots.length &&
        sections.every((section, index) => section.key === slots[index].key)) {
        for (let index = 0; index < sections.length; index++) slots[index].update(sections[index]);
        return;
      }
      const nextByKey = new Map<string, Slot>();
      slots = sections.map((section) => {
        const previous = sameThread ? byKey.get(section.key) : undefined;
        const slot = previous ?? createSectionSlot(section);
        previous?.update(section);
        nextByKey.set(section.key, slot);
        return slot;
      });
      byKey = nextByKey;
      previousThreadId = threadId;
    },
  };
}
