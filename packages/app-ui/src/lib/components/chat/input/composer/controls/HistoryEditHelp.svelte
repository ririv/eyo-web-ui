<script lang="ts">
  import { onDestroy } from 'svelte';
  import { CircleHelp } from '@lucide/svelte';
  import { Popover } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';

  let trigger = $state<HTMLButtonElement>();
  let visibility = $state<'closed' | 'hover' | 'focus' | 'activated'>('closed');
  const open = $derived(visibility !== 'closed');
  let closeTimer: ReturnType<typeof setTimeout> | undefined;

  function cancelClose() {
    clearTimeout(closeTimer);
    closeTimer = undefined;
  }

  function close() {
    cancelClose();
    visibility = 'closed';
  }

  function enter(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return;
    cancelClose();
    if (visibility === 'closed') visibility = 'hover';
  }

  function leave(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || visibility !== 'hover') return;
    cancelClose();
    // 留一点时间让鼠标从触发按钮移到说明上。
    closeTimer = setTimeout(close, 100);
  }

  function activate() {
    if (visibility === 'activated') close();
    else {
      cancelClose();
      visibility = 'activated';
    }
  }

  $effect(() => {
    if (!open) return;
    window.addEventListener('scroll', close, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', close, true);
  });

  onDestroy(cancelClose);
</script>

<div class="relative shrink-0">
  <button
    bind:this={trigger}
    type="button"
    class="flex h-5 w-5 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-hover"
    aria-label={m.chat_edit_history_effect()}
    aria-expanded={open}
    onclick={activate}
    onpointerenter={enter}
    onpointerleave={leave}
    onkeydown={(event) => {
      if (event.key !== 'Escape' || !open) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }}
    onfocus={(event) => {
      // 触摸也可能聚焦按钮；它只走点击入口。
      if (!event.currentTarget.matches(':focus-visible') || visibility === 'activated') return;
      cancelClose();
      visibility = 'focus';
    }}
    onblur={() => {
      if (visibility === 'focus') close();
    }}
  >
    <CircleHelp size={13} />
  </button>
  <Popover
    isOpen={open}
    side="top"
    align="center"
    radius="menu"
    exclude={[trigger]}
    portalAnchor={trigger}
    onClose={close}
    onpointerenter={enter}
    onpointerleave={leave}
    class="w-64 max-w-[calc(100vw-2rem)] px-3 py-2"
  >
    <p class="text-xs leading-5 font-normal text-text-secondary">
      {m.chat_edit_history_effect()}
    </p>
  </Popover>
</div>
