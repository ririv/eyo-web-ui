import { describe, expect, it } from 'vitest';
import type { SessionStatePayload } from '$lib/types';
import { backgroundTasksWithOutput } from './backgroundTerminalOutput';

describe('后台终端输出', () => {
  it('只读取匹配命令 item 的输出，并保留 Mock 输出', () => {
    const session = {
      activeBackgroundTasks: [
        { id: '42', itemId: 'command-1', command: 'sleep 10' },
        { id: '43', itemId: 'missing', command: 'sleep 20' },
        { id: 'mock', itemId: 'mock', command: 'echo mock', output: 'mock output' },
      ],
      turns: [
        {
          items: [
            { type: 'commandExecution', id: 'other', aggregatedOutput: 'wrong output' },
            { type: 'commandExecution', id: 'command-1', aggregatedOutput: 'live output' },
          ],
        },
      ],
    } as SessionStatePayload;

    expect(backgroundTasksWithOutput(session)).toEqual([
      { id: '42', itemId: 'command-1', command: 'sleep 10', output: 'live output' },
      { id: '43', itemId: 'missing', command: 'sleep 20', output: null },
      { id: 'mock', itemId: 'mock', command: 'echo mock', output: 'mock output' },
    ]);
  });
});
