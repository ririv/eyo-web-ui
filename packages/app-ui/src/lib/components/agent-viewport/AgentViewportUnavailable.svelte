<script lang="ts">
  import { safeErrorKind } from '@ririv/shared-kit';
  import * as m from '$lib/paraglide/messages.js';
  let {
    reason,
    onReturnToChat,
    onRetry,
  }: {
    reason: { type: 'unsupported' } | { type: 'loadFailed'; error: unknown };
    onReturnToChat: () => void;
    onRetry?: () => void;
  } = $props();
  $effect(() => {
    if (reason.type === 'loadFailed')
      console.error('加载副屏 Mock 失败', safeErrorKind(reason.error));
  });
</script>

<section
  class="flex h-full w-full flex-col items-center justify-center gap-4 bg-main-content-background px-6 text-center"
>
  <p role="alert" class="text-sm text-text-secondary">
    {reason.type === 'unsupported'
      ? m.agent_viewport_ui_unavailable()
      : m.agent_viewport_preview_load_failed()}
  </p>
  <div class="flex items-center gap-3">
    <button
      type="button"
      class="rounded-control bg-surface-hover px-4 py-2 text-sm text-text-primary"
      onclick={onReturnToChat}>{m.agent_viewport_open_chat()}</button
    >
    {#if onRetry}
      <button
        type="button"
        class="rounded-control bg-surface-hover px-4 py-2 text-sm text-text-primary"
        onclick={onRetry}>{m.agent_viewport_restore_preview()}</button
      >
    {/if}
  </div>
</section>
