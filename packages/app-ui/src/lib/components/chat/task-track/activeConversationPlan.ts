import { PlanStepStatus, type PlanUpdate } from '@ririv/agent-ui';
import { RuntimeRenderEventType, type SessionStatePayload } from '$lib/types';

type PlanSource = Pick<SessionStatePayload, 'runtimeRenderEvents' | 'turnOverlays'> & {
  turns: readonly Pick<SessionStatePayload['turns'][number], 'id'>[];
};

function latestPlan({ turns, turnOverlays, runtimeRenderEvents }: PlanSource): PlanUpdate | null {
  // 与时间线顺序一致：会话级计划事件在轮次之后，轮次计划按已加载轮次的顺序取最新。
  const trailingPlan = runtimeRenderEvents.findLast((event) => event.type === RuntimeRenderEventType.PlanUpdate);
  if (trailingPlan) return trailingPlan.data;

  for (let index = turns.length - 1; index >= 0; index--) {
    const plan = turnOverlays[turns[index].id]?.planUpdate;
    if (plan) return plan;
  }
  return null;
}

/** 任务胶囊只依赖计划和轮次身份，不读取或转换聊天正文。 */
export function activeConversationPlan(source: PlanSource): PlanUpdate | null {
  const plan = latestPlan(source);
  if (plan && plan.steps.length > 0 &&
    plan.steps.every((step) => step.status === PlanStepStatus.Completed)) return null;
  return plan;
}
