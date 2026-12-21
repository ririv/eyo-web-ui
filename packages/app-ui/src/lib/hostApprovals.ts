import type { PhoneControlApprovalStore } from '$lib/android/phoneControlApproval.svelte';
import type { HostExecutionApproval } from '$lib/executionProviders/hostExecutionApproval.svelte';

type SshSource = Pick<HostExecutionApproval, 'pendingFor'>;
type PhoneSource = Pick<PhoneControlApprovalStore, 'pendingFor'>;

export type ConversationHostInteraction =
  | { type: 'ssh'; value: NonNullable<ReturnType<SshSource['pendingFor']>> }
  | { type: 'phoneControl'; value: NonNullable<ReturnType<PhoneSource['pendingFor']>> };

export interface HostApprovals {
  pendingFor(threadId: string): readonly ConversationHostInteraction[];
}

/** Web 主聊天和副屏 Mock 消费同一个按优先级排列的待办列表。 */
export function createHostApprovals(ssh: SshSource, phoneControl: PhoneSource): HostApprovals {
  return {
    pendingFor(threadId) {
      const requests: ConversationHostInteraction[] = [];
      const execution = ssh.pendingFor(threadId);
      if (execution) requests.push({ type: 'ssh', value: execution });
      const phone = phoneControl.pendingFor(threadId);
      if (phone) requests.push({ type: 'phoneControl', value: phone });
      return requests;
    },
  };
}

export const HOST_APPROVALS_CONTEXT_KEY = Symbol('host-approvals');
