<script lang="ts">
  import { ArrowUp, Pencil, Trash2 } from '@lucide/svelte';
  import { createLongPressClickGuard, longPress } from '@ririv/shared-kit';
  import { ActionMenu, type ActionMenuItem } from '@ririv/shared-kit-svelte';
  import type { Snippet } from 'svelte';
  import type { QueuedTurn } from '../../model/index.js';
  import * as m from '../../paraglide/messages.js';
  import {
    CHAT_ATTENTION_ACTION_CLASS,
    CHAT_ATTENTION_SELECTED_BORDER_CLASS,
  } from '../../styles/chatAttention.js';

  let {
    entry,
    active,
    summary,
    badge,
    onManage,
    onRemove,
    onSteer,
  }: {
    entry: QueuedTurn;
    active: boolean;
    summary?: { count: number; expanded: boolean };
    badge?: Snippet;
    onManage: (id: string) => void;
    onRemove: (id: string) => void;
    onSteer: (id: string) => void;
  } = $props();

  let bubble: HTMLButtonElement | undefined = $state();
  let outline: HTMLSpanElement | undefined = $state();
  let menu = $state<'closed' | 'open' | 'closing'>('closed');
  const clickGuard = createLongPressClickGuard();

  const manage = () => onManage(entry.id);
  const remove = () => onRemove(entry.id);
  const steer = () => onSteer(entry.id);
  const actions = $derived<ActionMenuItem[]>([
    { id: 'edit', label: m.common_edit(), icon: Pencil, onSelect: manage },
    { id: 'steer', label: m.chat_queue_steer(), icon: ArrowUp, onSelect: steer },
    { id: 'remove', label: m.chat_queue_remove(), icon: Trash2, tone: 'danger', onSelect: remove },
  ]);

  function resetClickGuard() {
    // 抬手事件可能落到菜单上；必须让下一次真正的点击照常进入编辑。
    clickGuard.shouldSuppress();
  }

  function handleBubbleClick() {
    if (clickGuard.shouldSuppress() || menu !== 'closed') return;
    manage();
  }

  function updateMenuOutline(visibility: number) {
    if (outline) outline.style.opacity = String(visibility);
  }
</script>

<div class="group flex max-w-full min-w-0 flex-col items-end">
  <div class="relative max-w-full min-w-0">
    <button
      bind:this={bubble}
      type="button"
      class="relative max-w-full min-w-0 rounded-2xl border border-dashed bg-[var(--color-user-message-background)] px-3.5 py-2 text-left break-words text-[var(--color-chat-markdown-body)] transition-[border-color,opacity] hover:opacity-100 {active
        ? `${CHAT_ATTENTION_SELECTED_BORDER_CLASS} opacity-100`
        : `border-border-strong ${summary?.expanded === false ? 'opacity-80' : 'opacity-70'}`}"
      aria-expanded={summary?.expanded}
      aria-pressed={active}
      aria-label={summary ? m.chat_queue_summary({ count: summary.count }) : undefined}
      onclick={handleBubbleClick}
      onpointerdown={resetClickGuard}
      onkeydown={(event) => { if (event.key === 'Enter' || event.key === ' ') resetClickGuard(); }}
      use:longPress={{
        contextMenu: 'long-press-only',
        shouldStart: () => menu === 'closed',
        onLongPress: () => {
          clickGuard.arm();
          menu = 'open';
        },
      }}
    >
      <span class="whitespace-pre-wrap">{entry.text || m.chat_queue_attachment_message()}</span>
      {#if menu !== 'closed'}
        <span
          bind:this={outline}
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-border-strong ring-inset"
          style:opacity="0"
        ></span>
      {/if}
    </button>
    {@render badge?.()}
  </div>

  <!-- 和普通消息一样，触屏不渲染操作栏的布局，长按菜单也不占消息流高度。 -->
  <div
    class="mt-1 hidden h-6 items-center justify-end gap-1 transition-opacity duration-150 can-hover:flex {active
      ? 'opacity-100'
      : 'can-hover:opacity-0 can-hover:group-hover:opacity-100 can-hover:focus-within:opacity-100'}"
    class:invisible={menu !== 'closed'}
    inert={menu !== 'closed'}
  >
    <button
      type="button"
      class="hover:text-danger flex h-6 w-6 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface-hover"
      title={m.chat_queue_remove()}
      aria-label={m.chat_queue_remove()}
      onclick={remove}
    >
      <Trash2 size={13} />
    </button>
    <button
      type="button"
      class="m-0.5 flex h-5 w-5 items-center justify-center rounded-full shadow-sm transition-colors {CHAT_ATTENTION_ACTION_CLASS}"
      title={m.chat_queue_steer()}
      aria-label={m.chat_queue_steer()}
      onclick={steer}
    >
      <ArrowUp size={10} strokeWidth={2.5} />
    </button>
  </div>

  <ActionMenu
    open={menu === 'open'}
    items={actions}
    triggerElement={bubble}
    side="auto"
    dismissBackdropLabel={m.common_close()}
    onClose={() => { menu = 'closing'; }}
    onoutroend={() => { menu = 'closed'; }}
    onVisibilityProgress={updateMenuOutline}
  />
</div>
