import { describe, expect, it, vi } from 'vitest';
import { ChatRenderItemType, ExecStatus, type ChatRenderItem } from '../../model/index.js';
import * as turnFooter from '../agent-turn-footer/agentTurnFooter.js';
import {
  agentTurnContentLayout,
  conversationFlowSections,
  createConversationFlowSections,
  lastConversationTurn,
  type ChatRenderEntry,
} from './conversationTurns.js';

function user(id: string): ChatRenderItem {
  return { type: ChatRenderItemType.UserMessage, data: { id, content: id } };
}

function agentMessage(
  id: string,
  content: string,
  phase: 'commentary' | 'final_answer' | null = null,
): ChatRenderItem {
  return {
    type: ChatRenderItemType.AgentMessage,
    data: {
      id,
      content,
      isStreaming: false,
      phase,
      turnCompletedAtMs: 3_000,
      turnDurationMs: 2_000,
    },
  };
}

function entries(items: ChatRenderItem[]): ChatRenderEntry[] {
  return items.map((item) => ({ item }));
}

function fromTurn(turnId: string, ...items: ChatRenderItem[]): ChatRenderItem[] {
  return items.map((item) => ({ ...item, turnId }));
}

function dynamicTool(id: string): ChatRenderItem {
  return {
    type: ChatRenderItemType.ClientToolCall,
    data: {
      id,
      namespace: 'app_plugin',
      tool: 'run',
      status: ExecStatus.Success,
      presentation: { type: 'generic', arguments: {} },
      output: null,
      imageUrls: [],
      durationMs: 100,
    },
  };
}

function answeredQuestion(): ChatRenderItem {
  return {
    type: ChatRenderItemType.RequestUserInput,
    data: {
      id: 'question',
      questions: [{ id: 'layout', header: '布局', question: '希望使用哪种布局？' }],
      state: { type: 'answered', answers: { layout: ['紧凑'] } },
    },
  };
}

it('插队消息显示在已经生成的回复后面，后续回复仍属于同一轮', () => {
  const before = agentMessage('before', '插队前的回复内容', 'final_answer');
  const steer = user('steer');
  const after = agentMessage('after', '插队后的回复', 'final_answer');
  const during = entries([before, steer]);
  expect(agentTurnContentLayout(during, false)).toEqual({
    type: 'processOnly', process: { type: 'inline', entries: during },
  });
  expect(agentTurnContentLayout(entries([before, steer, after]), true)).toEqual({
    type: 'withFinal', process: { type: 'inline', entries: during }, finalEntry: { item: after },
  });
});

describe('conversationFlowSections', () => {
  it('把用户消息及后续 Agent 事件聚合为同一轮', () => {
    const sections = conversationFlowSections([
      ...fromTurn('one', user('user-1'),
      agentMessage('agent-message-1', '准备运行'),
      dynamicTool('tool-1')),
    ]);

    expect(sections).toHaveLength(1);
    expect(sections[0]).toMatchObject({
      type: 'turn',
      ordinal: 1,
      origin: { type: 'user', turn: { entry: { item: { data: { id: 'user-1' } } } } },
      agentTurn: {
        entries: [
          { item: { data: { id: 'agent-message-1' } } },
          { item: { data: { id: 'tool-1' } } },
        ],
        footer: {
          copyText: '准备运行',
          completedAtMs: 3_000,
          durationMs: 2_000,
          artifacts: [],
        },
      },
    });
  });

  it('按轮次 ID 分开历史回复和两次会话询问，不把询问或回复折入前一轮', () => {
    const incoming = (id: string, question: string): ChatRenderItem => ({
      type: ChatRenderItemType.IncomingConversationQuestion,
      data: { id, fromThreadId: 'source', question },
    });
    const sections = conversationFlowSections([
      ...fromTurn('one', user('user-1'), agentMessage('agent-message-1', '第一轮', 'final_answer')),
      ...fromTurn('two', incoming('ask-1', '测试'), agentMessage('agent-message-2', '第二轮', 'final_answer')),
      ...fromTurn('three', incoming('ask-2', '你好'), agentMessage('agent-message-3', '第三轮', 'final_answer')),
    ]);

    expect(sections).toMatchObject([
      { type: 'turn', ordinal: 1, agentTurn: { footer: { copyText: '第一轮' } } },
      { type: 'turn', key: 'turn:two', origin: { type: 'conversation', item: { data: { question: '测试' } } },
        agentTurn: { entries: [{ item: { data: { content: '第二轮' } } }], footer: { copyText: '第二轮' } } },
      { type: 'turn', key: 'turn:three', origin: { type: 'conversation', item: { data: { question: '你好' } } },
        agentTurn: { entries: [{ item: { data: { content: '第三轮' } } }], footer: { copyText: '第三轮' } } },
    ]);
  });

  it('同一轮收到追加输入不会切轮，没有输入的协议轮次仍独立', () => {
    const sections = conversationFlowSections([
      ...fromTurn('one', user('initial'), user('steer'), agentMessage('agent-1', '第一轮')),
      ...fromTurn('two', agentMessage('agent-2', '第二轮')),
    ]);
    expect(sections).toMatchObject([
      { key: 'turn:one', origin: { type: 'user' }, agentTurn: { entries: [
        { item: { data: { id: 'steer' } } }, { item: { data: { id: 'agent-1' } } },
      ] } },
      { key: 'turn:two', origin: { type: 'withoutPrompt' } },
    ]);
  });

  it('已答复的询问仍是本轮事件，页脚不复制用户答案', () => {
    const question = answeredQuestion();
    const final = agentMessage('final', '已设置布局', 'final_answer');
    const sections = conversationFlowSections(fromTurn('one', user('user-1'), question, final));

    expect(sections).toMatchObject([
      {
        type: 'turn',
        origin: { type: 'user', turn: { entry: { item: { data: { id: 'user-1' } } } } },
        agentTurn: { entries: entries([question, final]), footer: { copyText: '已设置布局' } },
      },
    ]);
  });

  it('保留首条用户消息之前无法归属轮次的协议事件', () => {
    const sections = conversationFlowSections([dynamicTool('orphan-tool'), ...fromTurn('one', user('user-1'))]);

    expect(sections).toMatchObject([
      { type: 'standalone', entry: { item: { data: { id: 'orphan-tool' } } } },
      {
        type: 'turn',
        ordinal: 1,
        origin: { type: 'user', turn: { entry: { item: { data: { id: 'user-1' } } } } },
      },
    ]);
  });

  it('把模型切换作为两轮之间独立展示的提示', () => {
    const sections = conversationFlowSections([
      ...fromTurn('one', user('user-1'), agentMessage('agent-1', '第一轮')),
      { type: ChatRenderItemType.ModelSwitch, data: { id: 'switch-1', modelName: 'New Model', icon: null } },
      ...fromTurn('two', user('user-2')),
    ]);
    expect(sections).toMatchObject([
      { type: 'turn', ordinal: 1, agentTurn: { entries: [{ item: { data: { id: 'agent-1' } } }] } },
      { type: 'standalone', entry: { item: { type: ChatRenderItemType.ModelSwitch } } },
      { type: 'turn', ordinal: 2 },
    ]);
  });

  it('返回完整的最后一轮', () => {
    const sections = conversationFlowSections([
      ...fromTurn('one', user('user-1'), agentMessage('agent-message-1', '第一轮')),
      ...fromTurn('two', user('user-2'), dynamicTool('tool-2'), agentMessage('agent-message-2', '第二轮')),
    ]);

    expect(lastConversationTurn(sections)).toMatchObject({
      type: 'turn',
      ordinal: 2,
      origin: { type: 'user', turn: { entry: { item: { data: { id: 'user-2' } } } } },
      agentTurn: {
        entries: [
          { item: { data: { id: 'tool-2' } } },
          { item: { data: { id: 'agent-message-2' } } },
        ],
      },
    });
  });
});

describe('createConversationFlowSections', () => {
  it('流式更新只计算变化轮次的复制内容和产物', () => {
    const group = createConversationFlowSections();
    const history = Array.from({ length: 400 }, (_, i) =>
      fromTurn(`history-${i}`, user(`question-${i}`), agentMessage(`reply-${i}`, '历史回复')),
    ).flat();
    const [prompt, firstDelta] = fromTurn('stream', user('question'), agentMessage('reply', '正在'));
    const initial = group([...history, prompt, firstDelta]);
    const footer = vi.spyOn(turnFooter, 'agentTurnFooterFromItems');
    try {
      const [nextDelta] = fromTurn('stream', agentMessage('reply', '正在生成'));
      const updated = group([...history, prompt, nextDelta]);
      expect(footer).toHaveBeenCalledExactlyOnceWith([nextDelta]);
      expect(updated[399]).toBe(initial[399]);
      expect(group([...history, prompt, nextDelta])).toBe(updated);
      expect(footer).toHaveBeenCalledOnce();
    } finally {
      footer.mockRestore();
    }
  });

  it('旧轮次插入事件或末轮追加事件时，只重建变化的轮次并保留分割线', () => {
    const group = createConversationFlowSections();
    const first = fromTurn('one', user('first'), agentMessage('first-agent', '一'));
    const middle = fromTurn('two', user('second'), agentMessage('second-agent', '二'));
    const last = fromTurn('three', user('third'), agentMessage('third-agent', '三'));
    const divider: ChatRenderItem = {
      type: ChatRenderItemType.ModelSwitch, data: { id: 'switch', modelName: '模型', icon: null },
    };
    const initial = group([...first, divider, ...middle, ...last]);
    const [oldTool] = fromTurn('one', dynamicTool('old-tool'));
    const [newTool] = fromTurn('three', dynamicTool('new-tool'));
    const items = [first[0], oldTool, first[1], divider, ...middle, ...last, newTool];
    const updated = group(items);

    expect(updated).toEqual(conversationFlowSections(items));
    expect(updated[0]).not.toBe(initial[0]);
    expect(updated[1]).toBe(initial[1]);
    expect(updated[2]).toBe(initial[2]);
    expect(updated[3]).not.toBe(initial[3]);
    expect(group([...first, divider, ...middle, ...last])).toEqual(initial);
  });

  it('仅末轮更新时保持旧轮次引用，历史插入后仍匹配正确轮次', () => {
    const group = createConversationFlowSections();
    const [firstUser, firstAgent] = fromTurn('one', user('user-1'), agentMessage('agent-1', '完成'));
    const [secondUser, secondAgent] = fromTurn('two', user('user-2'), agentMessage('agent-2', '正在写'));
    const [settledAgent] = fromTurn('two', agentMessage('agent-2', '写完了'));
    const first = group([firstUser, firstAgent, secondUser, secondAgent]);
    const updated = group([firstUser, firstAgent, secondUser, settledAgent]);

    expect(updated[0]).toBe(first[0]);
    expect(updated[1]).not.toBe(first[1]);

    const prepended = group([
      ...fromTurn('older', user('older-user'), agentMessage('older-agent', '更早的回复')),
      firstUser,
      firstAgent,
      secondUser,
      settledAgent,
    ]);
    expect(prepended[1]).not.toBe(updated[0]);
    expect(prepended[1]).toMatchObject({ type: 'turn', ordinal: 2 });
  });
});

describe('agentTurnContentLayout', () => {
  it('运行中的轮次保持完整展示', () => {
    const turnEntries = entries([
      agentMessage('commentary', '处理中', 'commentary'),
      dynamicTool('tool'),
    ]);

    expect(agentTurnContentLayout(turnEntries, false)).toEqual({
      type: 'processOnly',
      process: { type: 'inline', entries: turnEntries },
    });
  });

  it('折叠明确最终回复之前的工作过程', () => {
    const turnEntries = entries([
      agentMessage('commentary', '处理中', 'commentary'),
      dynamicTool('tool'),
      agentMessage('final', '完成', 'final_answer'),
    ]);

    expect(agentTurnContentLayout(turnEntries, true)).toMatchObject({
      type: 'withFinal',
      process: { type: 'collapsible', entries: turnEntries.slice(0, 2) },
      finalEntry: turnEntries[2],
    });
  });

  it('计划方案作为轮次结果保留在工作过程外', () => {
    const turnEntries = entries([
      agentMessage('commentary', '确认约束', 'commentary'),
      { type: ChatRenderItemType.ProposedPlan, data: { id: 'plan', text: '## 计划方案' } },
    ]);
    expect(agentTurnContentLayout(turnEntries, true)).toEqual({
      type: 'withFinal',
      process: { type: 'collapsible', entries: [turnEntries[0]] },
      finalEntry: turnEntries[1],
    });
  });

  it('即使截图是唯一工具，带图的结果也属于可折叠过程', () => {
    const turnEntries = entries([
      {
        type: ChatRenderItemType.ClientToolCall,
        data: {
          id: 'screenshot',
          namespace: 'android_screen',
          tool: 'screenshot',
          status: ExecStatus.Success,
          presentation: { type: 'generic', arguments: {} },
          output: null,
          imageUrls: ['data:image/png;base64,iVBORw0KGgo='],
          durationMs: 100,
        },
      },
      agentMessage('final', '已打开 QQ', 'final_answer'),
    ]);

    expect(agentTurnContentLayout(turnEntries, true)).toEqual({
      type: 'withFinal',
      process: { type: 'collapsible', entries: [turnEntries[0]] },
      finalEntry: turnEntries[1],
    });
  });

  it('phase 为空时使用最后一条 Agent 消息作为最终回复', () => {
    const turnEntries = entries([dynamicTool('tool'), agentMessage('legacy-final', '完成')]);

    expect(agentTurnContentLayout(turnEntries, true)).toMatchObject({
      type: 'withFinal',
      process: { type: 'collapsible', entries: [turnEntries[0]] },
      finalEntry: turnEntries[1],
    });
  });

  it('最终回复之后到达的运行期事件仍归入工作过程', () => {
    const turnEntries = entries([
      dynamicTool('before-final'),
      agentMessage('final', '完成', 'final_answer'),
      dynamicTool('after-final'),
    ]);

    expect(agentTurnContentLayout(turnEntries, true)).toMatchObject({
      type: 'withFinal',
      process: { type: 'collapsible', entries: [turnEntries[0], turnEntries[2]] },
      finalEntry: turnEntries[1],
    });
  });

  it('已答复的询问和前后的工具一起归入非最终过程', () => {
    const turnEntries = entries([
      dynamicTool('before-answer'),
      answeredQuestion(),
      dynamicTool('after-answer'),
      agentMessage('final', '完成', 'final_answer'),
    ]);

    expect(agentTurnContentLayout(turnEntries, true)).toEqual({
      type: 'withFinal',
      process: { type: 'collapsible', entries: turnEntries.slice(0, 3) },
      finalEntry: turnEntries[3],
    });
    expect(agentTurnContentLayout(turnEntries, false)).toEqual({
      type: 'withFinal',
      process: { type: 'inline', entries: turnEntries.slice(0, 3) },
      finalEntry: turnEntries[3],
    });
  });

  it('只有 commentary 时不误判为最终回复', () => {
    const turnEntries = entries([agentMessage('commentary', '处理中', 'commentary')]);

    expect(agentTurnContentLayout(turnEntries, true)).toEqual({
      type: 'processOnly',
      process: { type: 'inline', entries: turnEntries },
    });
  });
});
