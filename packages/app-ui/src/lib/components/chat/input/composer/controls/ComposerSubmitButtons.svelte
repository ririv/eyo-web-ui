<script lang="ts">
  import { ArrowUp, Check, CornerDownRight } from '@lucide/svelte';
  import { CHAT_ATTENTION_PRIMARY_CLASS } from '@ririv/agent-ui';
  import * as m from '$lib/paraglide/messages.js';
  import ComposerActionIcon from './ComposerActionIcon.svelte';
  import ComposerToolbarSlot from './ComposerToolbarSlot.svelte';

  let {
    managingQueue,
    editingHistory,
    primaryAction,
    isQueueAction,
    isPrimaryDisabled,
    isEmpty,
    isRunning,
    canSend,
    isSubmitting,
    keepEditorFocusOnSendPress,
    handleSteer,
    handlePrimaryAction,
  }: {
    managingQueue: boolean;
    editingHistory: boolean;
    primaryAction: 'stop' | 'continue' | 'send';
    isQueueAction: boolean;
    isPrimaryDisabled: boolean;
    isEmpty: boolean;
    isRunning: boolean;
    canSend: boolean;
    isSubmitting: boolean;
    keepEditorFocusOnSendPress: (event: PointerEvent) => void;
    handleSteer: () => unknown;
    handlePrimaryAction: () => unknown;
  } = $props();
</script>

<div class="flex shrink-0 items-center">
  <ComposerToolbarSlot>
    {#if isQueueAction || managingQueue}
      <div class="pr-2">
        <button
          type="button"
          class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-surface-hover md:h-[30px] md:w-[30px]"
          title={managingQueue ? m.chat_queue_steer() : m.input_steer_message()}
          aria-label={managingQueue ? m.chat_queue_steer() : m.input_steer_message()}
          onpointerdown={keepEditorFocusOnSendPress}
          onclick={handleSteer}
          disabled={!canSend || isSubmitting}
        >
          {#if managingQueue}
            <ArrowUp size={16} strokeWidth={2.5} class="h-[17px] w-[17px] md:h-[14px] md:w-[14px]" />
          {:else}
            <CornerDownRight size={17} class="h-[17px] w-[17px] md:h-[14px] md:w-[14px]" />
          {/if}
        </button>
      </div>
    {/if}
  </ComposerToolbarSlot>
  <button
    class="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all md:h-[30px] md:w-[30px]
    {editingHistory || managingQueue
      ? CHAT_ATTENTION_PRIMARY_CLASS
      : 'bg-accent text-primary-button-foreground enabled:hover:bg-accent-hover'}
    {!isPrimaryDisabled ? 'opacity-100 shadow-sm' : 'cursor-not-allowed opacity-50'}"
    onpointerdown={isEmpty ? undefined : keepEditorFocusOnSendPress}
    onclick={handlePrimaryAction}
    disabled={isPrimaryDisabled}
    title={editingHistory
      ? m.chat_edit_resend()
      : managingQueue
        ? m.chat_queue_save_edit()
        : primaryAction === 'stop'
          ? m.input_stop()
          : primaryAction === 'continue'
            ? m.chat_continue_generation()
            : isRunning
              ? m.input_queue_message()
              : m.input_send()}
  >
    {#if isQueueAction}
      <span
        class="absolute top-0 right-0 h-2 w-2 rounded-full bg-primary-button-foreground ring-2 ring-surface-input md:h-1.5 md:w-1.5"
      ></span>
    {/if}
    {#if managingQueue}
      <Check size={16} strokeWidth={2.5} class="relative z-10 h-[19px] w-[19px] md:h-4 md:w-4" />
    {:else}
      <ComposerActionIcon action={primaryAction} />
    {/if}
  </button>
</div>
