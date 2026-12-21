<script lang="ts">
  import type { PendingApproval } from '../../model/index.js';
  import ApprovalCard from './ApprovalCard.svelte';

  let {
    approval,
    onDeny,
    onApprove,
  }: {
    approval: PendingApproval;
    onDeny: () => void;
    onApprove: (actionId?: string) => void;
  } = $props();
  let viewportHeight = $state(800);
</script>

{#each [520.5, 430, 680, 800] as height (height)}
  <button data-height={height} onclick={() => (viewportHeight = height)}>高度 {height}</button>
{/each}
<ApprovalCard {approval} {viewportHeight} {onDeny} {onApprove} />
