<script lang="ts">
  import { CircleAlert, Loader } from '@lucide/svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { APP_INTERACTIVE_TRANSITION_CLASS } from '$lib/styles/appControls';

  let { message, detail, onRetry, retryLabel, secondaryAction, pending = false, disabled = false, inset = 'row' }: {
    message: string;
    detail?: string;
    onRetry?: () => void | Promise<void>;
    retryLabel?: string;
    secondaryAction?: { label: string; run: () => void | Promise<void> };
    pending?: boolean;
    disabled?: boolean;
    inset?: 'row' | 'none';
  } = $props();
  const actions = $derived([
    ...(onRetry ? [{ label: retryLabel ?? m.chat_retry_in_place(), run: onRetry }] : []),
    ...(secondaryAction ? [secondaryAction] : []),
  ]);
</script>

<div class="failure-entry grid w-full min-w-0">
  <div class="min-h-0 min-w-0 overflow-hidden">
    <div class="flex min-h-10 w-full min-w-0 items-center gap-2 text-sm font-normal text-text-secondary" class:px-3={inset === 'row'}>
      <div role={pending ? 'status' : 'alert'} class="flex min-w-0 items-center gap-2">
        {#if pending}
          <Loader size={15} class="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
        {:else}
          <CircleAlert size={15} class="shrink-0 text-danger" aria-hidden="true" />
        {/if}
        <span class="truncate" title={message}>{message}</span>
      </div>
      {#if detail}
        <span class="selectable-content min-w-0 flex-1 truncate text-text-muted" title={detail}>{detail}</span>
      {/if}
      {#each actions as action, index (action.label)}
        <button type="button"
          class="retry-trigger group/retry inline-flex min-h-10 min-w-11 shrink-0 items-center justify-center whitespace-nowrap [font:inherit] text-inherit focus-visible:outline-none disabled:opacity-50"
          class:ms-auto={index === 0} {disabled} onclick={action.run}>
          <span class="retry-capsule rounded-full bg-surface-hover px-2.5 py-px {APP_INTERACTIVE_TRANSITION_CLASS} motion-reduce:transition-none group-focus-visible/retry:ring-2 group-focus-visible/retry:ring-accent">
            {action.label}
          </span>
        </button>
      {/each}
    </div>
  </div>
</div>

<style>
  .retry-capsule {
    /* 浅底到常规活动色的差值不足，用现有文字色加强叠色，仍然跟随主题。 */
    --retry-interaction-background: color-mix(in srgb, var(--color-surface-active), var(--color-text-primary) 10%);
  }

  .retry-trigger:enabled:active .retry-capsule {
    background-color: var(--retry-interaction-background);
  }

  @media (hover: hover) {
    .retry-trigger:enabled:hover .retry-capsule {
      background-color: var(--retry-interaction-background);
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .failure-entry {
      animation: failure-enter 200ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }
  }

  /* 占位和淡入一起变化，输入栏和历史内容不会先跳开再显示提示。 */
  @keyframes failure-enter {
    from {
      grid-template-rows: 0fr;
      opacity: 0;
    }
    to {
      grid-template-rows: 1fr;
      opacity: 1;
    }
  }
</style>
