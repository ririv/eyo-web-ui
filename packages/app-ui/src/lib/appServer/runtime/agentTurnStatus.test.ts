import { describe, expect, it } from 'vitest';
import { activeTurnRunningStatus } from './agentTurnStatus';
import { createInitialMockState } from '$lib/bridge/mock/fixtures/initialState';
import { mapV2ThreadItemToRenderItem } from '$lib/appServer/runtime/protocol-mapping';
import { ChatRenderItemType } from '@ririv/agent-ui';
describe('本轮运行状态', () => {
  it('轮次结束后不继续显示处理或迟到的重连提示', () => {
    const session = createInitialMockState().sessions['mock-running-thread-id'];
    const turnId = session.currentTurnId!;
    session.agentTurnRunning = false;
    expect(activeTurnRunningStatus(session, null)).toBeNull();
    expect(activeTurnRunningStatus(session, {
      type: 'turnRetry', threadId: session.sessionItem.threadId, turnId, message: '正在重连',
    })).toBeNull();
  });

  it('审批、问答和表单均不显示轮次提示，清空请求后再恢复运行或重试提示', () => {
    const session = createInitialMockState().sessions['mock-running-thread-id'];
    const retry = {
      type: 'turnRetry' as const,
      threadId: session.sessionItem.threadId,
      turnId: session.currentTurnId!,
      message: '重试中',
    };
    session.pendingInteractions.push({
      type: 'approval',
      value: { id: 'approval', command: 'pwd', kind: 'exec', environment: { type: 'unreported' } },
    });
    expect(activeTurnRunningStatus(session, retry)).toBeNull();
    session.pendingInteractions.push({
      type: 'elicitation',
      value: { requestId: 'elicitation', serverName: 'test', message: '确认' },
    });
    session.pendingInteractions.push({
      type: 'userInput',
      value: { id: 'input', questions: [] },
    });
    expect(activeTurnRunningStatus(session, retry)).toBeNull();
    session.pendingInteractions.shift();
    expect(activeTurnRunningStatus(session, retry)).toBeNull();
    session.pendingInteractions.shift();
    expect(activeTurnRunningStatus(session, retry)).toBeNull();
    session.pendingInteractions.shift();
    expect(activeTurnRunningStatus(session, retry)).toEqual({
      type: 'retrying',
      message: '重试中',
    });
    expect(activeTurnRunningStatus(session, null)).toEqual({
      type: 'processing',
      title: null,
    });
  });
  it.each([
    { summary: ['摘要'], content: [], expectedContent: '' },
    { summary: [], content: ['正文'], expectedContent: '正文' },
    {
      summary: ['旧摘要', '新摘要'],
      content: ['正文一', '正文二'],
      expectedContent: '正文一\n正文二',
    },
    {
      summary: ['旧摘要', '  '],
      content: ['正文'],
      expectedContent: '正文',
    },
  ])('思考摘要和详情正文分别映射：$summary / $content', ({ summary, content, expectedContent }) => {
    const item = mapV2ThreadItemToRenderItem({ type: 'reasoning', id: 'r', summary, content });
    expect(item).toEqual({
      type: ChatRenderItemType.Reasoning,
      data: { id: 'r', summary, content: expectedContent, isStreaming: false },
    });
  });

  it('只有思考摘要时不拿它冒充阶段标题', () => {
    const session = createInitialMockState().sessions['mock-running-thread-id'];
    expect(activeTurnRunningStatus(session, null)).toEqual({ type: 'processing', title: null });
  });

  it('只把当前会话当前 Turn 的重试显示为运行状态', () => {
    const session = createInitialMockState().sessions['mock-running-thread-id'];
    const retry = {
      type: 'turnRetry' as const,
      threadId: session.sessionItem.threadId,
      turnId: session.currentTurnId!,
      message: '正在重试',
    };
    expect(activeTurnRunningStatus(session, retry)).toEqual({
      type: 'retrying',
      message: '正在重试',
    });
    expect(activeTurnRunningStatus(session, { ...retry, turnId: 'another-turn' })).toEqual({
      type: 'processing',
      title: null,
    });
  });
});
