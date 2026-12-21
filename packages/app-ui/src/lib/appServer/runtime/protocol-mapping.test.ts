import { describe, expect, it } from 'vitest';
import type { AppServerThreadItem, AppServerTurn } from '@ririv/codex-api';
import { ChatRenderItemType, ExecStatus, type ChatRenderItem } from '@ririv/agent-ui';
import { type SessionListItem } from '$lib/types';
import { mockPatchFromRenderItems } from '$lib/bridge/mock/fixtures';
import { createSessionState } from '$lib/stores/sessionState';
import { mapV2ThreadItemToRenderItem, mapV2TurnToRenderItems } from './protocol-mapping';
import {
  renderItemsFromSession,
  sessionAfterThreadResume,
  sessionWithTurns,
  upsertTurn,
  upsertTurnItem,
} from './session-turns';

function turn(
  id: string,
  status: AppServerTurn['status'],
  startedAt: number | null,
): AppServerTurn {
  return {
    id,
    status,
    items: [],
    clientTurnId: null,
    rootTurnId: null,
    itemsView: 'full',
    error: null,
    startedAt,
    completedAt: status === 'inProgress' ? null : (startedAt ?? 0) + 1,
    durationMs: status === 'inProgress' ? null : 1_000,
  };
}

function sessionItem(threadId: string, title: string, lastModified: string): SessionListItem {
  return {
    threadId,
    title,
    lastModified,
    parentThreadId: null,
    agentNickname: null,
    agentRole: null,
    canAcceptDirectInput: true,
  };
}

it('子代理没有生成正文时仍显示父代理任务及供应商错误', () => {
  const error = 'DeepSeek 不支持 gpt-6.2-sol。';
  const items = mapV2TurnToRenderItems({
    ...turn('child-turn', 'failed', 1),
    items: [{ type: 'agentTaskMessage', id: 'amsg-task', text: '计算 37 × 23 + 19。' }],
    error: {
      message: JSON.stringify({ error: { message: error } }),
      additionalDetails: null,
      codexErrorInfo: null,
      misalignment: null,
    },
  });
  expect(items).toEqual([
    { type: ChatRenderItemType.ParentAgentTask, data: { id: 'amsg-task', text: '计算 37 × 23 + 19。' }, turnId: 'child-turn' },
    { type: ChatRenderItemType.TurnFailure, data: { id: 'child-turn', message: error }, turnId: 'child-turn' },
  ]);
});

it('手绘作为图片进入聊天正文，Mock 与正式协议来回转换时不丢附件', () => {
  const url = 'data:image/png;base64,iVBORw0KGgo=';
  const message: ChatRenderItem = {
    type: ChatRenderItemType.UserMessage,
    data: { id: 'sketch', content: '', imageUrls: [url], turnStartedAtMs: null },
  };
  const protocolItem = mockPatchFromRenderItems([message]).turns?.[0]?.items[0];
  expect(protocolItem).toMatchObject({ type: 'userMessage', content: [{ type: 'image', url }] });
  expect(mapV2ThreadItemToRenderItem(protocolItem!)).toEqual(message);
});

describe('未接入的代码审查模式', () => {
  it('保留历史协议项，但不把审查模式标记映射成普通聊天正文', () => {
    const items: AppServerThreadItem[] = [
      { type: 'enteredReviewMode', id: 'review-start', review: 'Review requested.' },
      { type: 'exitedReviewMode', id: 'review-end', review: 'No findings.' },
    ];
    const session = sessionWithTurns(
      createSessionState(sessionItem('review-thread', '审查历史', '')),
      [{ ...turn('review-turn', 'completed', 1), items }],
    );
    expect(session.turns[0].items).toEqual(items);
    expect(renderItemsFromSession(session)).toEqual([]);
  });
});

describe('网页搜索结果', () => {
  const source = { type: 'text_result', title: 'Python Tutorial', url: 'https://docs.python.org/3/tutorial/' };
  const search = {
    type: 'webSearch',
    id: 'search-1',
    query: 'fibonacci',
    action: { type: 'search', query: 'fibonacci', queries: null },
    results: null,
  } satisfies AppServerThreadItem;

  it('只展示有标题的 HTTP(S) 网页，并保留首条去重结果', () => {
    const mapped = mapV2ThreadItemToRenderItem({
      ...search,
      results: [
        source,
        { ...source, title: '重复标题' },
        { ...source, type: 'future_result', url: 'https://example.test/future' },
        { ...source, title: ' ', url: 'https://example.test/untitled' },
        { ...source, url: 'javascript:void(0)' },
        { ...source, url: 'https://name:secret@example.test/' },
        { ...source, url: '/relative' },
      ],
    });
    expect(mapped).toMatchObject({
      type: ChatRenderItemType.WebSearch,
      data: { detail: 'fibonacci', arguments: search.action, results: [{ title: source.title, url: source.url }] },
    });
  });

  it('后续缺少 results 的生命周期片段不会清除已收到的结果', () => {
    const started = { ...turn('search-turn', 'inProgress', 1), items: [search] };
    const received = upsertTurnItem([started], started.id, { ...search, results: [source] });
    const partial = upsertTurnItem(received, started.id, { ...search, query: '', action: null });
    const session = sessionWithTurns(createSessionState(sessionItem('thread', '搜索', '')), partial);
    expect(renderItemsFromSession(session)).toMatchObject([
      { type: ChatRenderItemType.WebSearch, data: { results: [{ title: source.title, url: source.url }] } },
    ]);
  });
});

describe('Turn 运行状态', () => {
  it('开始与完成跨分钟：用户消息取开始时间，Agent 取完成时间，未知时不推算', () => {
    const startedAt = Date.parse('2026-11-24T15:35:54Z') / 1000;
    const completedAt = Date.parse('2026-11-24T15:36:06Z') / 1000;
    const started: AppServerTurn = {
      ...turn('timed-turn', 'inProgress', startedAt),
      items: [
        {
          type: 'userMessage', id: 'user', clientId: null,
          content: [{ type: 'text', text: '开始', text_elements: [] }],
        },
        {
          type: 'agentMessage', id: 'agent', phase: 'final_answer', text: '完成',
          moderation: null, memoryCitation: null, delivery: null, questions: null,
        },
      ],
    };
    const session = sessionWithTurns(createSessionState(sessionItem('thread', '时间', '')), [started]);
    const ended: AppServerTurn = {
      ...started, status: 'completed', items: [], completedAt, durationMs: 12_400,
    };

    for (const completion of [null, completedAt]) {
      const updated = sessionWithTurns(session, upsertTurn(session.turns, { ...ended, completedAt: completion }));
      expect(renderItemsFromSession(updated)).toMatchObject([
        { type: ChatRenderItemType.UserMessage, data: { turnStartedAtMs: startedAt * 1000 } },
        { type: ChatRenderItemType.AgentMessage, data: {
          turnCompletedAtMs: completion === null ? null : completion * 1000,
          turnDurationMs: 12_400,
        } },
      ]);
    }
  });

  it('按 clientId 将服务端用户消息合并到已确认的本地消息', () => {
    const optimisticItem = {
      type: 'userMessage',
      id: 'client-message-1',
      clientId: 'client-message-1',
      content: [{ type: 'text', text: '立即显示', text_elements: [] }],
    } satisfies AppServerThreadItem;
    const serverItem = {
      ...optimisticItem,
      id: 'server-message-1',
    } satisfies AppServerThreadItem;
    const startedTurn = { ...turn('turn-1', 'inProgress', 10), items: [optimisticItem] };

    const afterItemStarted = upsertTurnItem([startedTurn], 'turn-1', serverItem);
    expect(afterItemStarted[0].items).toEqual([serverItem]);

    const afterTurnStarted = upsertTurn(afterItemStarted, {
      ...startedTurn,
      items: [serverItem],
    });
    expect(afterTurnStarted[0].items).toEqual([serverItem]);
  });

  it('从标准 inProgress Turn 建立会话运行态', () => {
    const session = createSessionState(sessionItem('thread-1', '测试', '2026-08-31T00:00:00.000Z'));

    const updated = sessionWithTurns(session, [
      turn('turn-1', 'completed', 10),
      turn('turn-2', 'inProgress', 20),
    ]);

    expect(updated.agentTurnRunning).toBe(true);
    expect(updated.currentTurnId).toBe('turn-2');
    expect(updated.currentTurnStartedAtMs).toBe(20_000);
  });

  it.each(['completed', 'interrupted', 'failed'] as const)('迟到的开始响应不恢复已 %s 的轮次', (status) => {
    const session = createSessionState(sessionItem('thread-1', '测试', ''));
    const ended = turn('turn-1', status, 10);
    const lateStarted = { ...turn('turn-1', 'inProgress', 10), items: [{
      type: 'userMessage', id: 'message-1', clientId: 'message-1',
      content: [{ type: 'text', text: '已发送', text_elements: [] }],
    }] } satisfies AppServerTurn;
    const updated = sessionWithTurns(session, upsertTurn([ended], lateStarted));
    expect(updated.turns[0]).toMatchObject({
      status, completedAt: ended.completedAt, durationMs: ended.durationMs, items: lateStarted.items,
    });
    expect(updated.agentTurnRunning).toBe(false);
    expect(updated.currentTurnId).toBeNull();
  });

  it('终态 Turn 清除会话运行态', () => {
    const session = {
      ...createSessionState(sessionItem('thread-1', '测试', '2026-08-31T00:00:00.000Z')),
      agentTurnRunning: true,
      currentTurnId: 'turn-1',
      currentTurnStartedAtMs: 10_000,
    };

    const updated = sessionWithTurns(session, [
      turn('turn-1', 'inProgress', 10),
      turn('turn-2', 'failed', 20),
    ]);

    expect(updated.agentTurnRunning).toBe(false);
    expect(updated.currentTurnId).toBeNull();
    expect(updated.currentTurnStartedAtMs).toBeNull();
  });

  it('恢复出的空闲线程会收敛未闭合动态工具调用', () => {
    const session = sessionWithTurns(
      createSessionState({
        threadId: 'thread-1',
        title: '测试',
        lastModified: '2026-08-31T00:00:00.000Z',
        parentThreadId: null,
        agentNickname: null,
        agentRole: null,
        canAcceptDirectInput: true,
      }),
      [
        {
          ...turn('turn-1', 'inProgress', 10),
          items: [
            {
              type: 'clientToolCall',
              id: 'call-1',
              namespace: 'app_plugin',
              tool: 'run',
              arguments: {},
              status: 'inProgress',
              contentItems: null,
              success: null,
              durationMs: null,
            },
          ],
        },
      ],
    );

    const updated = sessionAfterThreadResume(session, { type: 'idle' });

    expect(updated.agentTurnRunning).toBe(false);
    expect(updated.currentTurnId).toBeNull();
    expect(updated.turns.at(-1)).toEqual({
      ...turn('turn-1', 'interrupted', 10),
      completedAt: null,
      durationMs: null,
      items: [
        {
          type: 'clientToolCall',
          id: 'call-1',
          namespace: 'app_plugin',
          tool: 'run',
          arguments: {},
          status: 'failed',
          contentItems: null,
          success: false,
          durationMs: null,
        },
      ],
    });
  });
});

describe('计划协议映射', () => {
  it('将 plan-mode 正文与 update_plan 状态区分建模', () => {
    const item = {
      type: 'plan',
      id: 'proposed-plan-1',
      text: '## 实施计划\n\n- 完成协议映射',
    } satisfies AppServerThreadItem;

    expect(mapV2ThreadItemToRenderItem(item)).toEqual({
      type: ChatRenderItemType.ProposedPlan,
      data: {
        id: 'proposed-plan-1',
        text: '## 实施计划\n\n- 完成协议映射',
      },
    });
  });
});

describe('等待工具协议映射', () => {
  it('保留 clock.sleep 的等待时长', () => {
    const item = {
      type: 'sleep',
      id: 'sleep-1',
      durationMs: 30_000,
    } satisfies AppServerThreadItem;

    expect(mapV2ThreadItemToRenderItem(item)).toEqual({
      type: ChatRenderItemType.Sleep,
      data: { id: 'sleep-1', durationMs: 30_000 },
    });
  });
});

describe('动态工具协议映射', () => {
  it('将带说明的命令参数映射为命令展示', () => {
    const item = {
      type: 'clientToolCall',
      id: 'bash-1',
      namespace: null,
      tool: 'bash',
      arguments: {
        command: 'pwd && ls -la',
        description: 'Show working directory and list files',
        workdir: '/workspace',
        timeout_ms: 1200,
      },
      status: 'completed',
      contentItems: [{ type: 'inputText', text: '/workspace\nREADME.md' }],
      success: true,
      durationMs: 92,
    } satisfies AppServerThreadItem;

    expect(mapV2ThreadItemToRenderItem(item)).toEqual({
      type: ChatRenderItemType.ClientToolCall,
      data: {
        id: 'bash-1',
        namespace: null,
        tool: 'bash',
        status: ExecStatus.Success,
        presentation: {
          type: 'command',
          arguments: item.arguments,
          command: 'pwd && ls -la',
          description: 'Show working directory and list files',
          workdir: '/workspace',
        },
        output: '/workspace\nREADME.md',
        rawOutput: item.contentItems,
        imageUrls: [],
        durationMs: 92,
      },
    });
  });

  it('插件运行工具映射为插件展示并读取固化名称', () => {
    const item = {
      type: 'clientToolCall',
      id: 'plugin-1',
      namespace: 'app_plugin',
      tool: 'run',
      arguments: { pluginId: 'pet' },
      status: 'completed',
      contentItems: [
        { type: 'inputText', text: JSON.stringify({ name: { en: 'Pet', zh: '宠物' } }) },
      ],
      success: true,
      durationMs: 5,
    } satisfies AppServerThreadItem;

    const mapped = mapV2ThreadItemToRenderItem(item);
    expect(mapped?.type === ChatRenderItemType.ClientToolCall && mapped.data.presentation).toEqual(
      { type: 'plugin', arguments: { pluginId: 'pet' }, name: { en: 'Pet', zh: '宠物' } },
    );
  });

  it('普通动态工具保留原始参数', () => {
    const item = {
      type: 'clientToolCall',
      id: 'lookup-1',
      namespace: 'docs',
      tool: 'lookup',
      arguments: { query: 'Responses API' },
      status: 'inProgress',
      contentItems: null,
      success: null,
      durationMs: null,
    } satisfies AppServerThreadItem;

    expect(mapV2ThreadItemToRenderItem(item)).toEqual({
      type: ChatRenderItemType.ClientToolCall,
      data: {
        id: 'lookup-1',
        namespace: 'docs',
        tool: 'lookup',
        status: ExecStatus.Running,
        presentation: {
          type: 'generic',
          arguments: { query: 'Responses API' },
        },
        output: null,
        rawOutput: null,
        imageUrls: [],
        durationMs: null,
      },
    });
  });

  it('截图按原顺序保留独立预览，只接受工具回传的内联栅格图片', () => {
    const first = 'data:image/jpeg;base64,/9g=';
    const second = 'data:image/png;base64,iVBORw0KGgo=';
    const item = {
      type: 'clientToolCall',
      id: 'screen-shot',
      namespace: 'android_screen',
      tool: 'screenshot',
      arguments: {},
      status: 'completed',
      contentItems: [
        { type: 'inputText', text: '{"width":420,"height":280}' },
        { type: 'inputImage', imageUrl: first },
        { type: 'inputImage', imageUrl: 'https://example.invalid/screenshot.jpg' },
        { type: 'inputImage', imageUrl: 'data:image/svg+xml;base64,PHN2Zz4=' },
        { type: 'inputAudio', audioUrl: 'data:audio/wav;base64,UklGRg==' },
        { type: 'inputImage', imageUrl: second },
      ],
      success: true,
      durationMs: 50,
    } satisfies AppServerThreadItem;

    expect(mapV2ThreadItemToRenderItem(item)).toMatchObject({
      type: ChatRenderItemType.ClientToolCall,
      data: { output: '{"width":420,"height":280}', imageUrls: [first, second] },
    });
  });
});

describe('子 Agent 协议映射', () => {
  it('保留 V2 的无目标等待事件', () => {
    const item = {
      type: 'collabAgentToolCall',
      id: 'call-1',
      tool: 'wait',
      status: 'completed',
      senderThreadId: 'root',
      receiverThreadIds: [],
      prompt: null,
      model: null,
      reasoningEffort: null,
      agentsStates: {},
    } satisfies AppServerThreadItem;

    expect(mapV2ThreadItemToRenderItem(item)).toEqual({
      type: ChatRenderItemType.CollabToolCall,
      data: {
        kind: 'wait',
        id: 'call-1',
        status: ExecStatus.Success,
      },
    });
  });

  it('将 V2 子 Agent 活动映射为独立的活动变体', () => {
    const item = {
      type: 'subAgentActivity',
      model: 'gpt-5.6-sol',
      reasoningEffort: 'high',
      id: 'activity-1',
      kind: 'started',
      agentThreadId: 'child-1',
      agentPath: '/root/protocol_check',
    } satisfies AppServerThreadItem;

    expect(mapV2ThreadItemToRenderItem(item)).toEqual({
      type: ChatRenderItemType.CollabToolCall,
      data: {
        kind: 'activity',
        id: 'activity-1',
        activity: 'started',
        agentThreadId: 'child-1',
        agentName: null,
        agentPath: '/root/protocol_check',
        model: 'gpt-5.6-sol',
        reasoningEffort: 'high',
        status: ExecStatus.Success,
      },
    });
  });

  it('Mock 往返转换不会丢弃子 Agent 卡片', () => {
    const renderItem: ChatRenderItem = {
      type: ChatRenderItemType.CollabToolCall,
      data: {
        kind: 'activity',
        id: 'call-1',
        activity: 'started',
        agentThreadId: 'child-1',
        agentName: null,
        agentPath: '/root/protocol_check',
        status: ExecStatus.Success,
        model: 'gpt-5.6-sol',
        reasoningEffort: 'high',
      },
    };
    const session = {
      ...createSessionState({
        threadId: 'root',
        title: 'Mock',
        lastModified: '刚刚',
        parentThreadId: null,
        agentNickname: null,
        agentRole: null,
        canAcceptDirectInput: true,
      }),
      ...mockPatchFromRenderItems([renderItem]),
    };

    expect(renderItemsFromSession(session)).toEqual([
      { ...renderItem, turnId: session.turns[0].id },
    ]);
  });
});
