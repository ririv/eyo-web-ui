import type { AppServerThreadItem, AppServerTurn } from '@ririv/codex-api';
import { randomId } from '@ririv/shared-kit';
import { sessionWithTurns, upsertTurn } from '$lib/appServer/runtime/session-turns';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import * as m from '$lib/paraglide/messages.js';
import { createParallelMockTools } from '../fixtures/parallelTools';
import { activeSession, delay, type MockScenarioContext } from '../scenarios/scenarioContext';
import type { MockNotify } from '../rpc';

export async function runParallelToolDemo(
  ctx: MockScenarioContext,
  notify: MockNotify,
  mode: 'oneBatch' | 'twoBatches',
) {
  const active = activeSession(ctx);
  if (!active || active.session.agentTurnRunning) {
    sharedMessageStore.info(m.mock_conversation_relay_idle_required());
    return;
  }
  const { activeId: threadId, session } = active;
  const startedAtMs = Date.now();
  const turn: AppServerTurn = {
    id: randomId(),
    clientTurnId: null,
    rootTurnId: null,
    status: 'inProgress',
    items: [],
    itemsView: 'full',
    error: null,
    startedAt: Math.floor(startedAtMs / 1000),
    completedAt: null,
    durationMs: null,
  };
  ctx.updateSession({
    ...sessionWithTurns(session, upsertTurn(session.turns, turn)),
    agentTurnRunning: true,
    currentTurnId: turn.id,
    currentTurnStartedAtMs: startedAtMs,
  }, threadId);
  notify('turn/started', { threadId, turn });
  const { started, completed } = createParallelMockTools();
  const current = () => {
    const value = ctx.getState().sessions[threadId];
    return value?.agentTurnRunning && value.currentTurnId === turn.id ? value : undefined;
  };
  const notifyItems = (method: 'item/started' | 'item/completed', batch: AppServerThreadItem[]) => {
    for (const item of batch) notify(method, { threadId, turnId: turn.id, item });
  };

  // 两个场景使用同样的三条工具通知，仅改变开始事件的发送批次。
  await delay(120);
  if (!current()) return;
  if (mode === 'oneBatch') {
    notifyItems('item/started', started);
  } else {
    notifyItems('item/started', started.slice(0, 2));
    await delay(380);
    if (!current()) return;
    notifyItems('item/started', started.slice(2));
  }
  await delay(650);
  if (!current()) return;
  notifyItems('item/completed', completed.filter((_, index) => index % 2 === 0));
  await delay(450);
  if (!current()) return;
  notifyItems('item/completed', completed.filter((_, index) => index % 2 !== 0));
  await delay(220);
  const latest = current();
  if (!latest) return;
  const finished = {
    ...turn, items: completed, status: 'completed' as const,
    completedAt: Math.floor(Date.now() / 1000), durationMs: Date.now() - startedAtMs,
  };
  notify('turn/completed', { threadId, turn: finished });
  ctx.updateSession({
    ...sessionWithTurns(latest, upsertTurn(latest.turns, finished)),
    agentTurnRunning: false, currentTurnId: null, currentTurnStartedAtMs: null,
  }, threadId);
}
