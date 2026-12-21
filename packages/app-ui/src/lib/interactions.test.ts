import { describe, expect, it } from 'vitest';
import { enqueueInteraction, removeInteraction } from './interactions';
import type { PendingInteraction } from '@ririv/agent-ui';

const input = (id: string): PendingInteraction => ({
  type: 'userInput',
  value: { id, questions: [] },
});

describe('待回复交互队列', () => {
  it('同类和异类请求按到达顺序排队，后来的请求不替换队首', () => {
    const first = input('one');
    const second = input('two');
    const approval: PendingInteraction = {
      type: 'approval',
      value: { id: 'three', kind: 'exec', environment: { type: 'unreported' }, command: 'pwd' },
    };
    const queue = enqueueInteraction(enqueueInteraction([first], second), approval);
    expect(queue).toEqual([first, second, approval]);
    expect(queue[0]).toBe(first);
    expect(removeInteraction(queue, 'userInput', 'one')).toEqual([second, approval]);
  });

  it('队尾过期只移除对应请求，不改正在填写的队首', () => {
    const first = input('one');
    expect(removeInteraction([first, input('two')], 'userInput', 'two')).toEqual([first]);
    expect(removeInteraction([first], 'approval', 'one')).toEqual([first]);
  });

  it('同一请求更新不改变顺序，相同 ID 的不同类型不合并', () => {
    const first = input('one');
    const second = input('two');
    const update = input('one');
    expect(enqueueInteraction([first, second], update)).toEqual([update, second]);
    expect(
      enqueueInteraction([first], {
        type: 'elicitation',
        value: { requestId: 'one', serverName: 'mcp', message: 'confirm' },
      }),
    ).toHaveLength(2);
  });
});
