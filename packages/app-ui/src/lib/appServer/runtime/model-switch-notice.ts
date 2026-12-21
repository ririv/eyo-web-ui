import type { ThreadModelContext } from '../api/thread';
import type { BridgeRuntimeClient } from './root-client';
import { RuntimeRenderEventType, type ConversationModelIdentity, type SessionStatePayload } from '$lib/types';
import { providerIconAsset } from '$lib/components/controls/providerIconAssets';
import { replaceClientSessions } from './state-publication';

type ConfirmedModelContext = Pick<ThreadModelContext, 'model' | 'modelProvider' | 'next'>;

function sameModel(a: ConversationModelIdentity, b: ConversationModelIdentity) {
  return a.model === b.model && a.modelProvider === b.modelProvider;
}

export function withConfirmedThreadModel(
  session: SessionStatePayload,
  context: ConfirmedModelContext,
  modelName: string | null,
): SessionStatePayload {
  // 下次选择可能尚未应用、正在重载或已经失败，不能按意图显示成功。
  if (context.next) return session;
  const { model, modelProvider } = context;
  const confirmed = { model, modelProvider };
  const boundary = session.modelBoundary;
  if (!boundary) return { ...session, modelBoundary: { type: 'unchanged', model: confirmed } };
  if (sameModel(boundary.model, confirmed)) return session;
  const previous = boundary.type === 'awaitingTurn' ? boundary.previous : boundary.model;
  if (sameModel(previous, confirmed)) {
    return { ...session, modelBoundary: { type: 'unchanged', model: confirmed } };
  }
  return {
    ...session,
    modelBoundary: {
      type: 'awaitingTurn', previous, model: confirmed, modelName,
      lastTurnId: session.turns.at(-1)?.id ?? null,
    },
  };
}

export function applyModelBoundaryAtTurnStart(session: SessionStatePayload, turnId: string): SessionStatePayload {
  const boundary = session.modelBoundary;
  if (boundary?.type !== 'awaitingTurn') return session;
  const { model, modelName, lastTurnId } = boundary;
  const turnIndex = session.turns.findIndex((turn) => turn.id === turnId);
  // turn/start 应答和 turn/started 通知可重复到达，旧轮次不能消费下一次切换。
  if (turnId === lastTurnId ||
    (turnIndex >= 0 && turnIndex <= session.turns.findIndex((turn) => turn.id === lastTurnId))) {
    return session;
  }
  const updated: SessionStatePayload = { ...session, modelBoundary: { type: 'unchanged', model } };
  // 空会话还没有需要分隔的旧轮次。
  if (lastTurnId === null) return updated;
  return {
    ...updated,
    runtimeRenderEvents: [...session.runtimeRenderEvents, {
      type: RuntimeRenderEventType.ModelSwitch,
      data: {
        id: `model-switch:${turnId}`, modelName, icon: providerIconAsset(model.modelProvider, 'color'),
        beforeTurnId: turnId,
      },
    }],
  };
}

export function recordConfirmedThreadModel(
  client: Pick<BridgeRuntimeClient, 'getSessionSnapshot' | 'replaceState'>,
  threadId: string,
  context: ConfirmedModelContext,
  modelName: string | null,
) {
  const state = client.getSessionSnapshot();
  const session = state?.[threadId];
  if (!state || !session) return;
  replaceClientSessions(client, state, [[threadId, withConfirmedThreadModel(session, context, modelName)]]);
}
