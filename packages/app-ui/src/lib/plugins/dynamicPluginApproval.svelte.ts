import type {
  DynamicPluginApprovalDecision,
  DynamicPluginApprovalProvider,
  DynamicPluginApprovalRequest,
} from './dynamicPluginTools';

export type DynamicPluginApprovalState =
  | Readonly<{ type: 'idle' }>
  | Readonly<{
      type: 'pending';
      request: DynamicPluginApprovalRequest;
      settle: (decision: DynamicPluginApprovalDecision) => void;
    }>;

export class DynamicPluginApprovalStore implements DynamicPluginApprovalProvider {
  state: DynamicPluginApprovalState = $state({ type: 'idle' });

  request(request: DynamicPluginApprovalRequest): Promise<DynamicPluginApprovalDecision> {
    if (this.state.type !== 'idle') throw new Error('已有动态插件等待用户审批');
    return new Promise((resolve) => {
      this.state = { type: 'pending', request, settle: resolve };
    });
  }

  decide(decision: DynamicPluginApprovalDecision): void {
    if (this.state.type !== 'pending') return;
    const pending = this.state;
    this.state = { type: 'idle' };
    pending.settle(decision);
  }

  dispose(): void {
    this.decide('decline');
  }
}
