import type { PendingPhoneControlApproval } from '$lib/android/phoneControlApproval';
import type { HostExecutionBinding, PendingExecutionApproval } from '$lib/executionProviders/sshExecutionApproval';

export const RESTORE_INTERACTIONS_METHOD = 'ext/interaction/restore';
export const HOST_INTERACTION_CHANGED = 'host/interaction/changed';

type HostInteraction<TKind, TPayload> = Readonly<{
  kind: TKind;
  threadId: string;
  requestId: string;
  payload: TPayload;
}>;

export type HostInteractionEnvelope =
  | HostInteraction<'executionApproval', PendingExecutionApproval>
  | HostInteraction<'phoneControlApproval', PendingPhoneControlApproval>;

export type HostInteractionSnapshot = Readonly<{
  hostRequests: readonly HostInteractionEnvelope[];
  executionBindings: readonly (HostExecutionBinding & { threadId: string })[];
}>;

const listeners = new Set<(threadId?: string) => void>();

export function publishHostInteractionEvent(method: string, params: Record<string, unknown>) {
  if (method === HOST_INTERACTION_CHANGED && typeof params.threadId === 'string') {
    for (const listener of listeners) listener(params.threadId);
    return true;
  }
  if (method === 'host/appServerResumed') {
    for (const listener of listeners) listener();
  }
  return false;
}

export function subscribeHostInteractions(listener: (threadId?: string) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
