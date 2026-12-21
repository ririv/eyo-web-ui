import type { EffectiveConversationPermission } from '@ririv/codex-api-adapter';
import type { BridgeRuntimeClient } from './root-client';
import { replaceClientSessions } from './state-publication';

export function applyThreadPermissions(
  client: Pick<BridgeRuntimeClient, 'sessionSnapshot' | 'replaceState'>,
  threadId: string,
  permissionMode: EffectiveConversationPermission,
) {
  const state = client.sessionSnapshot;
  const session = state?.[threadId];
  if (!state || !session || session.permissionMode === permissionMode) return;
  replaceClientSessions(client, state, [[threadId, { ...session, permissionMode }]]);
}
