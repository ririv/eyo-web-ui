import { MockAction } from '../actions';
import { createAndroidMockToolCall, MOCK_ANDROID_TOOL_CALL_PREFIX } from '../fixtures/androidTools';
import type { MockScenarioEntry } from './scenarioContext';

export const androidToolScenarios: MockScenarioEntry[] = [
  [MockAction.AndroidToolCall, (ctx, { activeId, session }, payload) => {
    if (typeof payload !== 'string') throw new Error('Android Mock 工具缺少名称');
    const id = `${MOCK_ANDROID_TOOL_CALL_PREFIX}${crypto.randomUUID()}`;
    const item = createAndroidMockToolCall(id, payload);
    // 每次点击添加独立演示轮，不改写已有会话历史，也不调用工具执行层。
    ctx.updateSession({
      turns: [...session.turns, {
        id,
        clientTurnId: null,
        rootTurnId: null,
        items: [item],
        itemsView: 'full',
        status: 'completed',
        error: null,
        startedAt: null,
        completedAt: null,
        durationMs: item.durationMs,
      }],
    }, activeId);
  }],
];
