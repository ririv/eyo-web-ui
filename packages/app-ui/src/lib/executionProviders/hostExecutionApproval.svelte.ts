import type { BridgeClient } from '../appServer';
import { ThreadApprovalView } from '$lib/threadApprovalView';
import { RESTORE_INTERACTIONS_METHOD, subscribeHostInteractions, type HostInteractionSnapshot } from '$lib/hostInteractionSnapshot';
import {
  HOST_EXECUTION_APPROVAL_METHOD,
  subscribeHostExecutionEvents,
  type SshExecutionApprovalDecision,
  type SshExecutionApprovalRequest,
} from './sshExecutionApproval';

type VisibleRequest = {
  requestId: string;
  request: SshExecutionApprovalRequest;
  decide: (decision: SshExecutionApprovalDecision, onFailure?: (error: unknown) => void) => Promise<void>;
};

/** 页面只投影宿主审批；关闭页面不会给 Agent 发送拒绝，也不会重跑连接。 */
export class HostExecutionApproval {
  private readonly view = new ThreadApprovalView<VisibleRequest>();
  private readonly answering = new Set<string>();
  private readonly applied = new Map<string, string>();

  get pending() { return this.view.pending; }
  pendingFor(threadId: string | null) { return this.view.pendingFor(threadId); }

  constructor(
    private readonly client: Pick<
      BridgeClient,
      'rpc' | 'applyHostExecutionBinding' | 'rememberHostExecutionProvider'
    >,
    private readonly profilesChanged: () => void,
    private readonly failure: () => void,
  ) {}

  subscribe(): () => void {
    const stopReading = subscribeHostInteractions((threadId) => { void this.refresh(threadId); });
    const stopProvider = subscribeHostExecutionEvents(({ provider }) => {
      this.client.rememberHostExecutionProvider(provider);
      this.profilesChanged();
    });
    return () => { stopReading(); stopProvider(); };
  }

  focus(threadId: string | null, floating: string | null = null) {
    const added = this.view.focus(threadId, floating);
    for (const id of this.applied.keys()) {
      if (id !== threadId && id !== floating) this.applied.delete(id);
    }
    for (const id of added) void this.refresh(id);
  }

  async refresh(threadId?: string) {
    await Promise.all(this.view.threads(threadId).map((id) => this.read(id)));
  }

  private async read(threadId: string) {
    const sequence = this.view.startRead(threadId);
    try {
      const snapshot = await this.client.rpc<HostInteractionSnapshot>(
        RESTORE_INTERACTIONS_METHOD,
        { threadIds: [threadId] },
      );
      const entry = snapshot.hostRequests.find((entry) => entry.threadId === threadId && entry.kind === 'executionApproval');
      const approved = entry?.kind === 'executionApproval' ? entry.payload : null;
      const published = this.view.publish(threadId, sequence, approved
        ? {
            requestId: approved.requestId,
            request: { ...approved.request, threadId },
            decide: (decision, onFailure) => this.decide(threadId, approved.requestId, decision, onFailure),
          }
        : null);
      if (!published) return;
      const binding = snapshot.executionBindings.find((entry) => entry.threadId === threadId);
      if (binding) {
        const { cwd, provider, revision } = binding;
        if (this.applied.get(threadId) !== revision) {
          this.client.applyHostExecutionBinding(threadId, cwd, provider);
          this.applied.set(threadId, revision);
          this.profilesChanged();
        }
        await this.client.rpc(HOST_EXECUTION_APPROVAL_METHOD, {
          type: 'acknowledgeBinding',
          threadId,
          revision,
        });
      }
    } catch {
      // 订阅未就绪或端口断开时，保留当前卡片；恢复事件会重新读取宿主状态。
    }
  }

  private async decide(
    threadId: string,
    requestId: string,
    decision: SshExecutionApprovalDecision,
    onFailure?: (error: unknown) => void,
  ) {
    const key = JSON.stringify([threadId, requestId]);
    if (this.pendingFor(threadId)?.requestId !== requestId || this.answering.has(key)) return;
    this.answering.add(key);
    try {
      await this.client.rpc(HOST_EXECUTION_APPROVAL_METHOD, {
        type: 'decide',
        threadId,
        requestId,
        decision,
      });
    } catch (error) {
      if (onFailure) onFailure(error);
      else this.failure();
    } finally {
      this.answering.delete(key);
      await this.refresh(threadId);
    }
  }
}
