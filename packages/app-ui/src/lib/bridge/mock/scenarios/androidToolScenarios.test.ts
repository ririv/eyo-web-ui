import { describe, expect, it, vi } from 'vitest';
import { ChatRenderItemType } from '@ririv/agent-ui';
import { MockAction, MockBridgeImpl } from '../../mock';
import { androidMockToolGroups } from '../fixtures/androidTools';
import { mockRenderItems } from '../fixtures';

describe('Android 原生工具 Mock', () => {
  it('各入口向独立轮次写入真实协议形状的工具记录，不调用执行接口', () => {
    const bridge = new MockBridgeImpl(() => {});
    const callV2 = vi.spyOn(bridge, 'callV2');
    const { view, sessions } = bridge.getState();
    const id = view.activeSessionId!;
    const original = sessions[id].turns;
    for (const [namespace, tools] of Object.entries(androidMockToolGroups)) {
      for (const [tool, fixture] of Object.entries(tools)) {
        bridge.debugTrigger(MockAction.AndroidToolCall, `${namespace}.${tool}`);
        const turn = bridge.getState().sessions[id].turns.at(-1)!;
        expect(turn.items).toEqual([expect.objectContaining({
          type: 'clientToolCall', namespace, tool: fixture.tool ?? tool,
          arguments: fixture.arguments,
          success: !fixture.failed,
        })]);
      }
    }
    const session = bridge.getState().sessions[id];
    expect(session.turns.slice(0, original.length)).toEqual(original);
    const preview = mockRenderItems(session).filter((item) =>
      item.type === ChatRenderItemType.ClientToolCall && item.data.tool === 'screenshot',
    );
    expect(preview).toContainEqual(expect.objectContaining({
      data: expect.objectContaining({
        namespace: 'android_display',
        imageUrls: [expect.stringMatching(/^data:image\/jpeg;base64,/)],
      }),
    }));
    expect(callV2).not.toHaveBeenCalled();
  });
});
