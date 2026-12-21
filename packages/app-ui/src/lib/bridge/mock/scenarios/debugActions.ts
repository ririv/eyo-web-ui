import * as m from '../../../paraglide/messages.js';
import { sharedMessageStore } from '../../../stores/sharedMessageStore.svelte';
import { MockAction } from '../actions';
import type { MockInteractionResponses } from '../interactions/interactionResponses';
import type { MockReplyDemo } from '../turns/replyDemo';
import type { MockNotify } from '../rpc';
import { runMockAction } from '../scenarios';
import type { MockScenarioContext } from './scenarioContext';
import { isMockContextUsagePreset, mockTokenUsage } from '../turns/tokenUsage';
import type { MockTurns } from '../turns/turns';
import { runParallelToolDemo } from '../turns/parallelToolDemo';

interface MockBridgeActionEffects {
  notify: MockNotify;
  replyDemo: Pick<MockReplyDemo, 'stop' | 'setReplyDemoPhase'>;
  turns: Pick<MockTurns, 'missCompletion' | 'failNextStart'>;
  interactions: Pick<MockInteractionResponses, 'setMode'>;
}

export function runMockBridgeAction(
  ctx: MockScenarioContext,
  effects: MockBridgeActionEffects,
  action: MockAction,
  payload?: unknown,
) {
  if (action === MockAction.ParallelToolCallsOneBatch || action === MockAction.ParallelToolCallsTwoBatches) {
    const mode = action === MockAction.ParallelToolCallsOneBatch ? 'oneBatch' : 'twoBatches';
    void runParallelToolDemo(ctx, effects.notify, mode);
    return;
  }
  if (action === MockAction.ContextUsage) {
    if (
      !payload ||
      typeof payload !== 'object' ||
      !('preset' in payload) ||
      !isMockContextUsagePreset(payload.preset)
    ) {
      throw new Error('未知的 Mock 上下文用量场景');
    }
    const threadId =
      'threadId' in payload && typeof payload.threadId === 'string' ? payload.threadId : null;
    const turn = threadId ? ctx.getState().sessions[threadId]?.turns.at(-1) : undefined;
    if (!threadId || !turn) {
      sharedMessageStore.info(m.mock_context_usage_requires_turn());
      return;
    }
    const tokenUsage = mockTokenUsage(payload.preset);
    ctx.updateSession({ tokenUsage }, threadId);
    effects.notify('thread/tokenUsage/updated', {
      threadId,
      turnId: turn.id,
      tokenUsage,
    });
    return;
  }
  if (action === MockAction.ReplyInProgress || action === MockAction.ServerRetry) {
    effects.replyDemo.setReplyDemoPhase(
      action === MockAction.ReplyInProgress ? 'replying' : 'retrying',
    );
    return;
  }
  if (action === MockAction.FinalReplyInProgress) {
    effects.replyDemo.setReplyDemoPhase('finalReplying');
    return;
  }
  if (action === MockAction.StopReplyDemo) {
    effects.replyDemo.stop();
    return;
  }
  if (action === MockAction.MissTurnCompletion) {
    effects.turns.missCompletion(payload);
    return;
  }
  if (action === MockAction.ResumeForeground) {
    effects.notify('host/appServerResumed', {});
    return;
  }
  if (action === MockAction.EnterBackground) {
    effects.notify('host/appServerBackgrounded', {});
    return;
  }
  if (action === MockAction.FailNextTurnStart) {
    effects.turns.failNextStart();
    return;
  }
  if (action === MockAction.DisconnectInteractionResponse) {
    effects.interactions.setMode('disconnected');
    return;
  }
  if (action === MockAction.ReconnectInteractionResponse) {
    // 恢复连接只允许新的手动提交，不消费现有卡片，也不重放离线操作。
    effects.interactions.setMode('normal');
    return;
  }
  if (action === MockAction.FailNextInteractionResponse) {
    effects.interactions.setMode('failNext');
    return;
  }
  runMockAction(ctx, action, payload);
}
