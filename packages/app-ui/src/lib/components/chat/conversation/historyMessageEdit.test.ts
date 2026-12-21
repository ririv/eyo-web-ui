import { describe, expect, it } from 'vitest';
import {
  isCurrentHistoryMessageEdit,
  startHistoryMessageEdit,
  type EditingHistoryMessage,
} from './historyMessageEdit';

const edit: EditingHistoryMessage = {
  type: 'editing',
  threadId: 'thread-1',
  beforeTurnId: 'turn-2',
  originalContent: '原消息',
  previousDraft: '原草稿',
};

describe('历史消息编辑', () => {
  it('只把同一会话中的同一条消息识别为当前编辑目标', () => {
    expect(
      isCurrentHistoryMessageEdit(edit, { threadId: 'thread-1', beforeTurnId: 'turn-2' }),
    ).toBe(true);
    expect(
      isCurrentHistoryMessageEdit(edit, { threadId: 'thread-1', beforeTurnId: 'turn-1' }),
    ).toBe(false);
    expect(
      isCurrentHistoryMessageEdit(edit, { threadId: 'thread-2', beforeTurnId: 'turn-2' }),
    ).toBe(false);
  });

  it('切换编辑目标时保留进入编辑前的草稿', () => {
    const next = startHistoryMessageEdit(
      edit,
      { threadId: 'thread-1', beforeTurnId: 'turn-1', originalContent: '另一条消息' },
      '当前编辑内容',
    );

    expect(next.previousDraft).toBe('原草稿');
  });

});
