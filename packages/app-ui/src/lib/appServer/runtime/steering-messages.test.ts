import { describe, expect, it } from 'vitest';
import type { AppServerTurn, AppServerUserInput } from '@ririv/codex-api';
import { createMockSession } from '$lib/bridge/mock/fixtures/session';
import type { SessionStatePayload } from '$lib/types';
import { renderItemsFromSession, upsertTurnItem } from './session-turns';
import { createSteeringMessages } from './steering-messages';

function fixture() {
  const content: AppServerUserInput[] = [
    { type: 'text', text: '再检查这处', text_elements: [] },
    { type: 'image', url: 'data:image/png;base64,AAAA' },
  ];
  const active: AppServerTurn = {
    id: 'running-turn', itemsView: 'full', clientTurnId: null, rootTurnId: null,
    items: [{ type: 'userMessage', id: 'initial', clientId: null, content: [] }],
    status: 'inProgress', error: null, startedAt: 1, completedAt: null, durationMs: null,
  };
  const session = {
    ...createMockSession('thread', '测试', '刚刚', [], undefined, { type: 'root' }, { type: 'none' }),
    turns: [active], currentTurnId: active.id, agentTurnRunning: true,
  };
  const event = {
    type: 'userMessage' as const, id: 'server-item', clientId: 'client-message', content,
  };
  const confirmed = { ...session, turns: upsertTurnItem(session.turns, active.id, event) };
  const steering = createSteeringMessages();
  const accept = (clientId = 'client-message') => steering.accept('thread', active.id, clientId, content);
  const render = (state: SessionStatePayload = session) =>
    renderItemsFromSession(state, steering.forThread(state.sessionItem.threadId));
  return { active, session, confirmed, event, steering, accept, render };
}

describe('插队消息流', () => {
  it('回执一到就在当前轮次显示真实气泡和图片；正式事件沿用同一个气泡键', () => {
    const { session, confirmed, event, steering, accept, render } = fixture();
    accept();
    expect(session.turns[0].items.map((item) => item.id)).toEqual(['initial']);
    const afterAck = render();
    expect(afterAck).toMatchObject([
      { data: { id: 'initial' } },
      { type: 'user_message', turnId: 'running-turn', data: {
        id: 'client-message', content: '再检查这处', imageUrls: ['data:image/png;base64,AAAA'],
      } },
    ]);
    const completed = { ...confirmed, turns: upsertTurnItem(confirmed.turns, session.currentTurnId, event) };
    expect(render(confirmed)).toEqual(afterAck);
    expect(render(completed)).toEqual(afterAck);
    steering.reconcile(completed);
    expect(steering.forThread('thread')).toEqual([]);
    expect(render(completed)).toEqual(afterAck);
  });

  it('正式事件先到时不重复插入；同一轮的其他插队消息仍各自显示', () => {
    const { confirmed, accept, render } = fixture();
    accept();
    accept('other');
    expect(render(confirmed).map((item) => item.data.id)).toEqual(['initial', 'client-message', 'other']);
    expect(render({
      ...confirmed, sessionItem: { ...confirmed.sessionItem, threadId: 'other-thread' },
    }).map((item) => item.data.id)).toEqual(['initial', 'client-message']);
  });

  it('轮次结束而正式事件未到时保留原消息，标记未确认', () => {
    const { active, session, accept, render } = fixture();
    accept();
    const interrupted = {
      ...session, agentTurnRunning: false, currentTurnId: null,
      turns: [{ ...active, status: 'interrupted' as const, completedAt: 2 }],
    };
    expect(render(interrupted).at(-1)).toMatchObject({
      turnId: active.id, data: { id: 'client-message', content: '再检查这处', delivery: 'steer-unconfirmed' },
    });
  });
});
