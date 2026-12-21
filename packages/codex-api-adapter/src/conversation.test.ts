import { describe, expect, it } from 'vitest';
import {
  toProtocolTurnStart,
  toProtocolUserInputs,
  toQueuedConversationTurn,
  toElicitationRequest,
} from './conversation';

describe('会话输入适配', () => {
  it('保留文件引用图像，不把 fileId 冒充 URL', () => {
    const image = { type: 'image' as const, fileId: 'file-1', detail: 'high' as const };
    expect(toProtocolUserInputs([image])).toEqual([image]);
    expect(
      toQueuedConversationTurn({ id: 'queue', clientUserMessageId: 'msg', input: [image] }).input,
    ).toEqual([image]);
  });

  it('未支持的身份验证挑战明确失败，不生成空表单', () => {
    expect(() =>
      toElicitationRequest({
        threadId: 'thread',
        turnId: null,
        serverName: 'server',
        mode: 'openai/userVerification',
        _meta: null,
        title: 'Verify',
        description: 'Verify account',
        challenge: 'opaque',
      }),
    ).toThrow('Unsupported MCP elicitation mode');
  });
  it('只在协议边界补充文本元素字段', () => {
    expect(
      toProtocolUserInputs([
        { type: 'text', text: '检查这里' },
        { type: 'skill', name: 'review', path: '/skills/review' },
      ]),
    ).toEqual([
      { type: 'text', text: '检查这里', text_elements: [] },
      { type: 'skill', name: 'review', path: '/skills/review' },
    ]);
  });

  it.each([
    ['default', 'plan', 'plan'],
    ['plan', 'chat', 'default'],
  ] as const)('把 %s 切换为 %s 时保留线程模型、思考强度并替换模式指令', (current, desired, mode) => {
    const request = toProtocolTurnStart({
      threadId: 'thread-1',
      input: [{ type: 'text', text: '先规划' }],
      mode: desired,
    }, {
      mode: current,
      settings: { model: 'deepseek-flash', reasoning_effort: 'high', developer_instructions: '旧模式指令' },
    });

    expect(request).toEqual({
      threadId: 'thread-1',
      input: [{ type: 'text', text: '先规划', text_elements: [] }],
      collaborationMode: {
        mode,
        settings: { model: 'deepseek-flash', reasoning_effort: 'high', developer_instructions: null },
      },
    });
  });

  it.each([['default', 'chat'], ['plan', 'plan']] as const)(
    '继续使用 %s 时不覆盖现有模式和指令', (mode, desired) => {
      const request = toProtocolTurnStart({ threadId: 'thread-1', input: [], mode: desired }, {
        mode,
        settings: { model: 'deepseek-flash', reasoning_effort: null, developer_instructions: '会话指令' },
      });
      expect(request).not.toHaveProperty('collaborationMode');
    },
  );

  it('旧会话的模型为空时不能再用空值覆盖模式', () => {
    expect(() => toProtocolTurnStart({ threadId: 'thread-1', input: [], mode: 'chat' }, {
      mode: 'plan', settings: { model: '', reasoning_effort: null, developer_instructions: null },
    })).toThrow('会话没有有效模型');
  });

  it('排队消息进入界面时移除协议专属文本字段', () => {
    expect(
      toQueuedConversationTurn({
        id: 'queued-1',
        clientUserMessageId: 'message-1',
        input: [{ type: 'text', text: '下一步', text_elements: [] }],
      }),
    ).toEqual({
      id: 'queued-1',
      clientUserMessageId: 'message-1',
      input: [{ type: 'text', text: '下一步' }],
    });
  });
});
