import type {
  SshExecutionApprovalDecision,
  SshExecutionApprovalProvider,
  SshExecutionApprovalRequest,
} from './sshExecutionApproval';

export type SshExecutionApprovalState =
  | Readonly<{ type: 'idle' }>
  | Readonly<{
      type: 'pending';
      requestId: number;
      request: SshExecutionApprovalRequest;
      settle: (decision: SshExecutionApprovalDecision) => void;
    }>;

/** 提交消息前，显示由用户选中的 SSH 环境所需的凭据弹窗。 */
export class SshExecutionApprovalStore implements SshExecutionApprovalProvider {
  state: SshExecutionApprovalState = $state({ type: 'idle' });
  private sequence = 0;

  request(request: SshExecutionApprovalRequest): Promise<SshExecutionApprovalDecision> {
    if (this.state.type !== 'idle') throw new Error('Another SSH action is awaiting confirmation');
    return new Promise((resolve) => {
      this.state = {
        type: 'pending',
        requestId: ++this.sequence,
        request,
        settle: resolve,
      };
    });
  }

  decide(decision: SshExecutionApprovalDecision): void {
    if (this.state.type !== 'pending') return;
    const pending = this.state;
    this.state = { type: 'idle' };
    pending.settle(decision);
  }

  dispose(): void {
    this.decide({ type: 'decline' });
  }
}
