import type { BaseClient } from '../appServer/base-client';
import { ThreadApprovalView } from '$lib/threadApprovalView';
import { RESTORE_INTERACTIONS_METHOD, subscribeHostInteractions, type HostInteractionSnapshot } from '$lib/hostInteractionSnapshot';
import {
  PHONE_CONTROL_APPROVAL_METHOD,
  type PendingPhoneControlApproval,
  type PhoneControlApprovalDecision,
} from './phoneControlApproval';

type VisibleApproval = PendingPhoneControlApproval & {
  decide: (decision: PhoneControlApprovalDecision, onFailure?: (error: unknown) => void) => Promise<void>;
};

/** 网页只展示 Android 保存的请求和传回答复，不参与权限切换。 */
export class PhoneControlApprovalStore {
  private readonly view = new ThreadApprovalView<VisibleApproval>();
  private readonly answering = new Set<string>();

  get pending() { return this.view.pending; }
  pendingFor(threadId: string | null) { return this.view.pendingFor(threadId); }

  constructor(
    private readonly client: Pick<BaseClient, 'rpc'>,
    private readonly failure: () => void,
  ) {}

  subscribe() {
    return subscribeHostInteractions((threadId) => {
      void this.refresh(threadId);
    });
  }

  focus(threadId: string | null, floating: string | null = null) {
    for (const id of this.view.focus(threadId, floating)) void this.refresh(id);
  }

  async refresh(threadId?: string) {
    await Promise.all(this.view.threads(threadId).map((id) => this.read(id)));
  }

  private async read(threadId: string) {
    const revision = this.view.startRead(threadId);
    try {
      const { hostRequests } = await this.client.rpc<HostInteractionSnapshot>(
        RESTORE_INTERACTIONS_METHOD,
        { threadIds: [threadId] },
      );
      const entry = hostRequests.find((entry) => entry.threadId === threadId && entry.kind === 'phoneControlApproval');
      const pending = entry?.kind === 'phoneControlApproval' ? entry.payload : null;
      this.view.publish(threadId, revision,
        pending?.request.threadId === threadId
          ? {
              ...pending,
              decide: (decision, onFailure) => this.decide(threadId, pending.requestId, decision, onFailure),
            }
          : null);
    } catch {
      // 页面端口短暂断开不代表用户拒绝；重新附着后再读取原请求。
    }
  }

  private async decide(
    threadId: string,
    requestId: string,
    decision: PhoneControlApprovalDecision,
    onFailure?: (error: unknown) => void,
  ) {
    const key = JSON.stringify([threadId, requestId]);
    if (this.pendingFor(threadId)?.requestId !== requestId || this.answering.has(key))
      return;
    this.answering.add(key);
    try {
      await this.client.rpc(PHONE_CONTROL_APPROVAL_METHOD, {
        type: 'decide',
        threadId,
        requestId,
        decision,
      });
    } catch (error) {
      if (this.pendingFor(threadId)?.requestId === requestId) {
        if (onFailure) onFailure(error);
        else this.failure();
      }
    } finally {
      this.answering.delete(key);
      await this.refresh(threadId);
    }
  }
}
