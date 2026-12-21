import { describe, expect, it } from 'vitest';
import { ChatRenderItemType, type ChatRenderItem } from '@ririv/agent-ui';
import { deepseekColorIconUrl } from '@ririv/icons';
import { createInitialMockState } from './initialState';
import { mockPatchFromRenderItems, mockRenderItems } from './renderItems';
import { MOCK_OUTSIDE_IMAGE_PATH } from '../files/filePreview';

describe('固定 Mock 事件覆盖', () => {
  it('图片经过协议转换后仍保留完整展示数据', () => {
    const items: ChatRenderItem[] = [
      {
        type: ChatRenderItemType.ImageGeneration,
        data: {
          id: 'image',
          status: 'completed',
          revisedPrompt: '图片预览',
          output: { type: 'file', fileId: 'generated-image' },
          savedPath: MOCK_OUTSIDE_IMAGE_PATH,
        },
      },
      {
        type: ChatRenderItemType.ImageGeneration,
        data: {
          id: 'running',
          status: 'inProgress',
          revisedPrompt: null,
          output: { type: 'inline', result: '' },
          savedPath: null,
        },
      },
      { type: ChatRenderItemType.ImageView, data: { id: 'view', path: '/mock/photo.jpg' } },
    ];
    const session = createInitialMockState().sessions['mock-thread-id'];
    const patch = mockPatchFromRenderItems(items);
    expect(mockRenderItems({ ...session, ...patch })).toEqual(
      items.map((item) => ({ ...item, turnId: patch.turns[0].id })),
    );
  });

  it('保留正文与思考的流式阶段，完成后不再按增量渲染', () => {
    const session = createInitialMockState().sessions['mock-thread-id'];
    const prompt = {
      type: ChatRenderItemType.UserMessage,
      data: { id: 'prompt', content: '演示正文逐行生成' },
    } as const;
    for (const isStreaming of [true, false]) {
      const items: ChatRenderItem[] = [
        prompt,
        { type: ChatRenderItemType.Reasoning,
          data: { id: 'reasoning', content: '思考', summary: [], isStreaming } },
        { type: ChatRenderItemType.AgentMessage,
          data: { id: 'reply', content: '正文', phase: 'final_answer', isStreaming } },
      ];
      const patch = mockPatchFromRenderItems(items);
      expect(patch.turns.at(-1)?.status).toBe(isStreaming ? 'inProgress' : 'completed');
      expect(mockRenderItems({ ...session, ...patch })).toMatchObject(items);
    }
  });

  it('首页固定场景实际可渲染图片三种状态、独立审批和压缩标记', () => {
    const items = mockRenderItems(createInitialMockState().sessions['mock-thread-id']);
    const images = items.filter((item) => item.type === ChatRenderItemType.ImageGeneration);
    expect(images.map((item) => item.data.status)).toEqual(['completed', 'inProgress', 'failed']);
    expect(images[0].data.savedPath).toBe(MOCK_OUTSIDE_IMAGE_PATH);
    expect(items.find((item) => item.type === ChatRenderItemType.ImageView)?.data.path)
      .toBe(MOCK_OUTSIDE_IMAGE_PATH);
    for (const type of [
      ChatRenderItemType.GuardianReview,
      ChatRenderItemType.ContextCompaction,
    ]) {
      expect(items.some((item) => item.type === type)).toBe(true);
    }
  });

  it('默认会话保留模型切换和轮内交互，Fibonacci 轮次以唯一的最终回复结束', () => {
    const session = createInitialMockState().sessions['mock-thread-id'];
    const items = mockRenderItems(session);
    const turn = session.turns.find((turn) => turn.items.some((item) => item.id === 'final-agent-1'))!;
    expect(Math.floor(turn.completedAt! / 60) - Math.floor(turn.startedAt! / 60)).toBe(1);
    const user = items.findIndex((item) => item.data.id === '1');
    expect(items.slice(user - 2, user)).toMatchObject([
      { type: ChatRenderItemType.AgentMessage, data: { id: 'screenshot-final-1' } },
      {
        type: ChatRenderItemType.ModelSwitch,
        data: { modelName: 'DeepSeek Flash', icon: { type: 'image', src: deepseekColorIconUrl } },
      },
    ]);
    const activity = items.slice(user + 1, -1);
    expect(activity.some((item) => item.type === ChatRenderItemType.CollabToolCall)).toBe(true);
    expect(activity.some(
      (item) => item.type === ChatRenderItemType.GuardianReview && item.data.status === 'denied',
    )).toBe(true);
    expect(
      activity.filter((item) => item.type === ChatRenderItemType.RequestUserInput)
        .map((item) => item.data.state.type),
    ).toEqual(['pending', 'answered', 'cancelled']);
    expect(items.at(-1)).toMatchObject({
      type: ChatRenderItemType.AgentMessage,
      data: { id: 'final-agent-1', phase: 'final_answer', turnCompletedAtMs: turn.completedAt! * 1000 },
    });
    expect(
      items.slice(user + 1).filter(
        (item) => item.type === ChatRenderItemType.AgentMessage && item.data.phase === 'final_answer',
      ),
    ).toEqual([items.at(-1)]);
  });

  it('默认截图场景含有可折叠过程和最终回复', () => {
    const session = createInitialMockState().sessions['mock-thread-id'];
    expect(session.turns[0]?.items.map((item) => item.type)).toEqual([
      'userMessage',
      'reasoning',
      'clientToolCall',
      'agentMessage',
    ]);
    expect(mockRenderItems(session).find((item) => item.data.id === 'screenshot-tool-1')).toMatchObject({
      type: ChatRenderItemType.ClientToolCall,
      data: {
        namespace: 'android_screen',
        tool: 'screenshot',
        imageUrls: [expect.stringMatching(/^data:image\/jpeg;base64,/)],
      },
    });
  });

  it('纯白和纯黑测试图片直接显示在截图轮次的最终正文', () => {
    const state = createInitialMockState();
    const session = state.sessions[state.view.activeSessionId!];
    expect(mockRenderItems(session).find((item) => item.data.id === 'screenshot-final-1')).toMatchObject({
      type: ChatRenderItemType.AgentMessage,
      data: {
        phase: 'final_answer',
        content: expect.stringMatching(/!\[#FFFFFF\]\(<[^>]+\/pure-white\.svg(?:\?[^>]*)?>\)\n\n!\[#000000\]\(<[^>]+\/pure-black\.svg(?:\?[^>]*)?>\)/),
      },
    });
  });
});
