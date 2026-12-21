import { describe, expect, it } from 'vitest';
import { agentTurnContentLayout, ChatRenderItemType, conversationFlowSections } from '@ririv/agent-ui';
import * as m from '$lib/paraglide/messages.js';
import {
  androidMockToolGroups,
  MOCK_ANDROID_SCREENSHOT_ID,
  MOCK_TOOL_EXAMPLES_ANCHOR,
} from './androidTools';
import { createInitialMockState, MOCK_PRIMARY_THREAD_ID } from './initialState';
import { mockRenderItems } from './renderItems';
import { withMockPlatformToolExamples } from './platformToolExamples';

describe('默认聊天的 Android 工具展示', () => {
  it('Android 在原工作过程之后用独立 Agent 轮次展示全部工具和 Godot', () => {
    const items = mockRenderItems(createInitialMockState().sessions[MOCK_PRIMARY_THREAD_ID]);
    const anchor = items.find((item) => item.data.id === MOCK_TOOL_EXAMPLES_ANCHOR)!;
    const endOfOriginalTurn = items.findLastIndex((item) => item.turnId === anchor.turnId);
    const expected = Object.entries(androidMockToolGroups).flatMap(([namespace, tools]) =>
      Object.entries(tools).map(([tool, fixture]) => `${namespace}.${fixture.tool ?? tool}`),
    );
    const projection = withMockPlatformToolExamples(items, 'android');
    const added = projection.slice(endOfOriginalTurn + 1, endOfOriginalTurn + 3 + expected.length);
    const [question] = added;
    const tools = added.slice(1, -1);
    expect(question).toMatchObject({
      type: ChatRenderItemType.IncomingConversationQuestion,
      data: { fromThreadId: 'old-thread', question: m.mock_android_tools_question() },
    });
    expect(tools.map((item) =>
      item.type === ChatRenderItemType.ClientToolCall && `${item.data.namespace}.${item.data.tool}`,
    )).toEqual(expected);
    expect(expected).toEqual(expect.arrayContaining(['godot.preview', 'godot.export']));
    expect(tools.flatMap((item) => item.type === ChatRenderItemType.ClientToolCall && item.data.tool === 'export'
      ? [item.data.presentation.arguments]
      : [])).toEqual(['apk', 'web', 'pck', 'source'].map((format) => expect.objectContaining({ format })));
    const reply = added.at(-1)!;
    expect(reply).toMatchObject({
      type: ChatRenderItemType.AgentMessage,
      turnId: expect.any(String),
      data: { content: m.mock_android_tools_reply(), phase: 'final_answer', isStreaming: false },
    });
    expect(reply.turnId).not.toBe(anchor.turnId);
    expect(added.every((item) => item.turnId === reply.turnId)).toBe(true);
    const demo = conversationFlowSections(projection).find(
      (section) => section.type === 'turn' && section.key === `turn:${reply.turnId}`,
    );
    if (demo?.type !== 'turn') throw new Error('Android 工具演示没有形成独立轮次');
    expect(demo.origin).toEqual({ type: 'conversation', item: question });
    expect(agentTurnContentLayout(demo.agentTurn.entries, true)).toMatchObject({
      type: 'withFinal',
      process: { type: 'collapsible', entries: tools.map((item) => ({ item })) },
      finalEntry: { item: reply },
    });
    expect(projection.filter((item) => !added.includes(item))).toEqual(items);
    expect(withMockPlatformToolExamples(items, 'android')).toEqual(projection);
  });

  it('非 Android 不显示新增样例及原有 Android 截图，查看图像保持可见', () => {
    const items = mockRenderItems(createInitialMockState().sessions[MOCK_PRIMARY_THREAD_ID]);
    for (const platform of ['ios', 'macos', 'windows', 'linux']) {
      const ids = withMockPlatformToolExamples(items, platform).map((item) => item.data.id);
      expect(ids).toContain('image-view-1');
      expect(ids).not.toContain(MOCK_ANDROID_SCREENSHOT_ID);
      expect(ids).not.toContain('mock-android-tool-examples-question');
      expect(ids).not.toContain('mock-android-tool-examples-reply');
      expect(ids).toHaveLength(items.length - 1);
    }
    expect(items.some((item) => item.data.id === MOCK_ANDROID_SCREENSHOT_ID)).toBe(true);
  });
});
