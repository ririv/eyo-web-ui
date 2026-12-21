import type {
  ConnectedExecutionProvider,
  SshConnectionAuthentication,
  SshHostVerificationPlan,
} from '../appServer/api/execution-providers';
import type { SshConnectionDraft } from './sshConnectionProfile';
import type { SshPasswordStatus } from './sshStorageApi';

export type ExecutionApprovalPrompt = Readonly<{
  type: 'connect';
  profile: SshConnectionDraft;
  verification: SshHostVerificationPlan;
  bindCurrentThread: boolean;
  passwordStatus: SshPasswordStatus;
}>;

export type SshExecutionApprovalRequest = ExecutionApprovalPrompt & { threadId: string | null };

export type SshExecutionApprovalDecision =
  | Readonly<{ type: 'decline' }>
  | Readonly<{ type: 'connect'; username: string; authentication: SshConnectionAuthentication }>;

export interface SshExecutionApprovalProvider {
  request(request: SshExecutionApprovalRequest): Promise<SshExecutionApprovalDecision>;
}

export type HostExecutionBinding = Readonly<{
  revision: string;
  cwd: string;
  provider: ConnectedExecutionProvider | null;
}>;

export type PendingExecutionApproval = Readonly<{
  requestId: string;
  threadId: string;
  turnId: string;
  request: ExecutionApprovalPrompt;
}>;

export const HOST_EXECUTION_APPROVAL_METHOD = 'ext/executionEnvironment/approval';

type Event = { type: 'connected'; threadId: string; provider: ConnectedExecutionProvider };

const listeners = new Set<(event: Event) => void>();

export function publishHostExecutionEvent(method: string, params: Record<string, unknown>) {
  let event: Event;
  switch (method) {
    case 'host/executionProviderConnected':
      if (typeof params.threadId !== 'string' || !params.provider) return false;
      event = {
        type: 'connected',
        threadId: params.threadId,
        provider: params.provider as ConnectedExecutionProvider,
      };
      break;
    default:
      return false;
  }
  for (const listener of listeners) listener(event);
  return true;
}

export function subscribeHostExecutionEvents(listener: (event: Event) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
