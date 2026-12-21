<script lang="ts">
  import { ShimmerSurface, TextSwap } from '@ririv/shared-kit-svelte';
  import * as m from '../../paraglide/messages.js';
  import IconLabelRow from '../agent-events/IconLabelRow.svelte';
  import type { AgentTurnRunningStatus } from './agentTurnRunningStatus.js';
  import TurnStatusIcon from './TurnStatusIcon.svelte';

  let { status }: { status: AgentTurnRunningStatus } = $props();
  const retrying = $derived(status.type === 'retrying');
  const label = $derived(
    status.type === 'retrying' ? status.message : status.title ?? m.msg_agent_turn_processing(),
  );
</script>

<div class="flex w-full justify-start" role="status" aria-live="polite">
  <div
    class="w-full min-w-0 {retrying ? 'text-[color:var(--color-chat-retry)]' : 'text-accent'}"
    class:chat-turn-retry-cycle={retrying}
  >
    <IconLabelRow contentClass="text-[14px] leading-normal">
      {#snippet icon()}<TurnStatusIcon phase={status.type} />{/snippet}
      <ShimmerSurface active={!retrying}>
        <TextSwap
          text={label}
          swapKey={status.type}
          class="font-medium"
          textClass={retrying ? 'retry-label text-[color:var(--color-chat-retry)]' : 'text-accent'}
        />
      </ShimmerSurface>
    </IconLabelRow>
  </div>
</div>

<style>
  @media (prefers-reduced-motion: no-preference) {
    .chat-turn-retry-cycle :global(.retry-label) {
      /* 暗带从文字左缘外进入，离开右缘后再循环，不平铺。 */
      --band-progress: clamp(0, (var(--chat-retry-phase) - var(--chat-retry-band-start)) * 2, 1);
      --band-center: calc((100% + 128px) * var(--band-progress) - 64px);
      mask-image: linear-gradient(
        90deg,
        black calc(var(--band-center) - 64px),
        rgb(0 0 0 / 0.675) calc(var(--band-center) - 32px),
        rgb(0 0 0 / 0.35) var(--band-center),
        rgb(0 0 0 / 0.675) calc(var(--band-center) + 32px),
        black calc(var(--band-center) + 64px)
      );
      mask-repeat: no-repeat;
    }
  }
</style>
