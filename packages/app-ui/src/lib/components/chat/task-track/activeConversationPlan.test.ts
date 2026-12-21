import { PlanStepStatus, type PlanUpdate } from '@ririv/agent-ui';
import { describe, expect, it } from 'vitest';
import { RuntimeRenderEventType } from '$lib/types';
import { activeConversationPlan } from './activeConversationPlan';

function plan(id: string, status: PlanStepStatus): PlanUpdate {
  return { id, steps: [{ text: id, status }] };
}

describe('activeConversationPlan', () => {
  it('只读轮次身份，不读流式正文；按轮次顺序选择，而不是按附加状态的写入顺序', () => {
    const old = plan('old', PlanStepStatus.InProgress);
    const active = plan('current', PlanStepStatus.Pending);
    const streamingTurn = {
      id: 'current',
      get items(): never {
        throw new Error('选择计划不应读取消息');
      },
    };
    expect(activeConversationPlan({
      turns: [{ id: 'old' }, streamingTurn, { id: 'no-plan' }],
      turnOverlays: {
        current: { planUpdate: active },
        old: { planUpdate: old },
        removed: { planUpdate: plan('removed', PlanStepStatus.Pending) },
      },
      runtimeRenderEvents: [],
    })).toBe(active);
  });

  it('最新计划完成即收起，不展示更早的未完成计划', () => {
    expect(activeConversationPlan({
      turns: [{ id: 'old' }, { id: 'current' }],
      turnOverlays: {
        old: { planUpdate: plan('old', PlanStepStatus.InProgress) },
        current: { planUpdate: plan('current', PlanStepStatus.Completed) },
      },
      runtimeRenderEvents: [],
    })).toBeNull();
  });

  it('会话级计划事件按末尾顺序优先，Mock 完成事件仍能收起胶囊', () => {
    const active = plan('mock', PlanStepStatus.Pending);
    const source: Parameters<typeof activeConversationPlan>[0] = {
      turns: [{ id: 'real' }],
      turnOverlays: { real: { planUpdate: plan('real', PlanStepStatus.InProgress) } },
      runtimeRenderEvents: [{ type: RuntimeRenderEventType.PlanUpdate, data: active }],
    };
    expect(activeConversationPlan(source)).toBe(active);
    expect(activeConversationPlan({
      ...source,
      runtimeRenderEvents: [...source.runtimeRenderEvents, {
        type: RuntimeRenderEventType.PlanUpdate,
        data: plan('mock-done', PlanStepStatus.Completed),
      }],
    })).toBeNull();
  });
});
