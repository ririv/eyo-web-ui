import type { AppServerFileUpdateChange, AppServerTurn } from '@ririv/codex-api';
import { patchTurnItem, sessionWithTurns, upsertTurn } from '$lib/appServer/runtime/session-turns';
import type { MockScenarioContext } from './scenarioContext';

/** 手动观察结构化补丁快照从单文件变成多文件，再完成的展示。 */
export function showStreamingFilePatch(ctx: MockScenarioContext) {
  const state = ctx.getState();
  const threadId = state.view.activeSessionId;
  if (!threadId || !state.sessions[threadId]) return;
  const turnId = `mock-patch-${Date.now()}`;
  const itemId = `${turnId}-item`;
  const turn: AppServerTurn = {
    id: turnId,
    clientTurnId: null,
    rootTurnId: turnId,
    itemsView: 'full',
    status: 'inProgress',
    error: null,
    startedAt: Math.floor(Date.now() / 1000),
    completedAt: null,
    durationMs: null,
    items: [{ type: 'fileChange', id: itemId, status: 'inProgress', changes: [] }],
  };
  const session = state.sessions[threadId];
  ctx.update({
    sessions: {
      ...state.sessions,
      [threadId]: {
        ...sessionWithTurns(session, upsertTurn(session.turns, turn)),
        agentTurnRunning: true,
        currentTurnId: turnId,
        currentTurnStartedAtMs: Date.now(),
      },
    },
  });
  const first: AppServerFileUpdateChange = {
    path: 'example.py',
    kind: { type: 'add' },
    diff: 'print("First draft")',
  };
  const stages = [
    [first],
    [
      { ...first, diff: 'print("Ready")' },
      {
        path: 'test_example.py',
        kind: { type: 'add' as const },
        diff: 'def test_example():\n    assert True',
      },
    ],
  ];
  stages.forEach((changes, index) => {
    window.setTimeout(
      () => {
        const latest = ctx.getState();
        const current = latest.sessions[threadId];
        if (!current) return;
        const result = patchTurnItem(current.turns, turnId, itemId, (item) =>
          item.type === 'fileChange' ? { ...item, changes } : item,
        );
        ctx.update({
          sessions: { ...latest.sessions, [threadId]: sessionWithTurns(current, result.turns) },
        });
      },
      (index + 1) * 700,
    );
  });
  window.setTimeout(() => {
    const latest = ctx.getState();
    const current = latest.sessions[threadId];
    const active = current?.turns.find((entry) => entry.id === turnId);
    if (!current || !active) return;
    const completed: AppServerTurn = {
      ...active,
      status: 'completed',
      completedAt: Math.floor(Date.now() / 1000),
      durationMs: 2100,
      items: active.items.map((item) =>
        item.type === 'fileChange' ? { ...item, status: 'completed' } : item,
      ),
    };
    ctx.update({
      sessions: {
        ...latest.sessions,
        [threadId]: {
          ...sessionWithTurns(current, upsertTurn(current.turns, completed)),
          ...(current.currentTurnId === turnId
            ? { agentTurnRunning: false, currentTurnId: null, currentTurnStartedAtMs: null }
            : {}),
        },
      },
    });
  }, 2100);
}
