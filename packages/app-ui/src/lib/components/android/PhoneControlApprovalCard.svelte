<script lang="ts">
  import { Smartphone, CircleAlert } from '@lucide/svelte';
  import { RequestCard, RequestCardButton } from '@ririv/agent-ui';
  import type {
    PhoneControlApprovalDecision,
    PhoneControlApprovalRequest,
  } from '$lib/android/phoneControlApproval';
  import * as m from '$lib/paraglide/messages.js';

  let {
    request,
    remainingRequests = 0,
    viewportHeight,
    onDecide,
  }: {
    request: PhoneControlApprovalRequest;
    remainingRequests?: number;
    viewportHeight: number;
    onDecide: (decision: PhoneControlApprovalDecision) => void;
  } = $props();

  let root = $derived(request.type === 'shizuku' && request.identity === 'root');
  let message = $derived.by(() => {
    if (request.type === 'adb') return m.phone_control_approval_adb();
    const product = request.product === 'sui' ? 'Sui' : 'Shizuku';
    return request.identity === 'root'
      ? m.phone_control_approval_shizuku_root({ product })
      : m.phone_control_approval_shizuku_shell({ product });
  });
</script>

<!-- root 的影响范围更大，与命令审批一样用警示图标提示风险。 -->
<RequestCard
  title={m.phone_control_approval_title()}
  icon={root ? CircleAlert : Smartphone}
  iconClass={root ? 'text-warning' : undefined}
  {remainingRequests}
  {viewportHeight}
>
  <p class="text-[14px] leading-relaxed text-text-primary">{message}</p>
  {#snippet actions()}
    <RequestCardButton variant="quiet" icon="close" onclick={() => onDecide('decline')}>
      {m.common_cancel()}
    </RequestCardButton>
    <RequestCardButton variant="primary" icon="check" onclick={() => onDecide('accept')}>
      {root ? m.android_backend_connect_root() : m.phone_control_approval_allow()}
    </RequestCardButton>
  {/snippet}
</RequestCard>
