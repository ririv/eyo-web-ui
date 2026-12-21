<script lang="ts">
  import type { SshExecutionApprovalStore } from '$lib/executionProviders/sshExecutionApproval.svelte';
  import SshExecutionApprovalCard from './SshExecutionApprovalCard.svelte';

  /** 设置里发起的连接不属于任何会话，用同一张卡片在底部浮层中确认。 */
  let { store }: { store: SshExecutionApprovalStore } = $props();
  let pending = $derived(
    store.state.type === 'pending' && store.state.request.threadId === null ? store.state : null,
  );
  let viewportHeight = $state(0);
</script>

<svelte:window bind:innerHeight={viewportHeight} />

{#if pending}
  <div
    class="fixed inset-0 z-[115] flex items-end justify-center bg-black/40 px-3 pb-composer-safe backdrop-blur-sm sm:items-center sm:p-4"
  >
    <div class="w-full max-w-lg">
      {#key pending.requestId}
        <SshExecutionApprovalCard
          request={pending.request}
          {viewportHeight}
          onDecide={(decision) => store.decide(decision)}
        />
      {/key}
    </div>
  </div>
{/if}
