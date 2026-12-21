import { ChatRenderItemType, type ChatRenderItem } from '@ririv/agent-ui';
import { mapV2ThreadItemToRenderItem } from '$lib/appServer/runtime/protocol-mapping';
import * as m from '$lib/paraglide/messages.js';
import {
  createAndroidMockToolExamples,
  MOCK_ANDROID_SCREENSHOT_ID,
  MOCK_ANDROID_TOOL_CALL_PREFIX,
  MOCK_TOOL_EXAMPLES_ANCHOR,
} from './androidTools';

let androidExamples: ChatRenderItem[] | undefined;

const androidExampleTurnId = 'mock-android-tool-examples-turn';

function getAndroidExamples() {
  return (androidExamples ??= createAndroidMockToolExamples().map((call) => {
    const item = mapV2ThreadItemToRenderItem(call);
    if (item?.type !== ChatRenderItemType.ClientToolCall) {
      throw new Error(`Android Mock 工具未映射为工具记录：${call.id}`);
    }
    return { ...item, turnId: androidExampleTurnId };
  }));
}

function isAndroidToolMock(item: ChatRenderItem) {
  return item.type === ChatRenderItemType.ClientToolCall &&
    (item.data.id === MOCK_ANDROID_SCREENSHOT_ID ||
      item.data.id.startsWith(MOCK_ANDROID_TOOL_CALL_PREFIX));
}

/** 展示样例随模拟平台切换，不修改或搜索会话历史。 */
export function withMockPlatformToolExamples(items: ChatRenderItem[], platform: string): ChatRenderItem[] {
  if (platform !== 'android') return items.filter((item) => !isAndroidToolMock(item));

  const anchor = items.find((item) =>
    item.type === ChatRenderItemType.ClientToolCall && item.data.id === MOCK_TOOL_EXAMPLES_ANCHOR,
  );
  if (!anchor?.turnId) return items;

  // 等原示例轮结束再插入，保证已有回复和轮内事件不被切开。
  const insertAt = items.findLastIndex((item) => item.turnId === anchor.turnId) + 1;
  return [
    ...items.slice(0, insertAt),
    {
      type: ChatRenderItemType.IncomingConversationQuestion,
      turnId: androidExampleTurnId,
      data: {
        id: 'mock-android-tool-examples-question',
        fromThreadId: 'old-thread',
        question: m.mock_android_tools_question(),
      },
    },
    ...getAndroidExamples(),
    {
      type: ChatRenderItemType.AgentMessage,
      turnId: androidExampleTurnId,
      data: {
        id: 'mock-android-tool-examples-reply',
        content: m.mock_android_tools_reply(),
        phase: 'final_answer',
        isStreaming: false,
      },
    },
    ...items.slice(insertAt),
  ];
}
