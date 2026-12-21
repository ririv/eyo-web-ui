<script lang="ts">
  import type { WholeFileDownloadProgress } from '@ririv/shared-kit';

  let { label, progress }: { label: string; progress: WholeFileDownloadProgress } = $props();
  const percent = $derived(progress.type === 'known' ? Math.floor(100 * progress.received / progress.total) : undefined);
</script>

<div class="mx-auto flex w-full max-w-64 flex-col gap-2 p-6 text-sm text-text-muted">
  <div class="flex items-baseline justify-between gap-3">
    <span>{label}</span>
    {#if percent !== undefined}
      <span aria-hidden="true" class="shrink-0 tabular-nums">{percent}%</span>
    {/if}
  </div>
  <progress class="h-1.5 w-full accent-current" max={100} value={percent} aria-label={label}></progress>
</div>
