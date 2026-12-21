<script lang="ts">
  import { McpServerState, type McpStartupStatus } from '$lib/types';
  import * as m from '$lib/paraglide/messages.js';

  let { name, status }: { name: string; status: McpStartupStatus } = $props();

  function getStatusColor(state: McpServerState) {
    switch (state) {
      case McpServerState.Ready:
        return 'bg-success';
      case McpServerState.Starting:
        return 'bg-info animate-pulse';
      case McpServerState.Failed:
        return 'bg-danger';
      case McpServerState.Cancelled:
        return 'bg-text-muted';
      default:
        return 'bg-text-muted';
    }
  }

  function getStatusLabel(status: McpStartupStatus) {
    if (status.state === McpServerState.Starting) return m.chat_status_starting();
    if (status.state === McpServerState.Ready) return m.chat_status_ready();
    if (status.state === McpServerState.Failed) return m.chat_status_failed();
    if (status.state === McpServerState.Cancelled) return m.chat_status_cancelled();
    return 'UNKNOWN';
  }
</script>

<div class="flex min-w-0 items-center gap-2">
  <!-- Status Dot -->
  <div class="h-1.5 w-1.5 shrink-0 rounded-full {getStatusColor(status.state)}"></div>

  <!-- Server Name -->
  <span class="flex-1 truncate text-[11px] text-text-secondary">
    {name}
  </span>

  <!-- Status Label -->
  <span
    class="shrink-0 text-[9px] font-bold text-text-muted uppercase opacity-80 {status.state ===
    McpServerState.Starting
      ? 'animate-pulse text-info'
      : ''}"
  >
    {getStatusLabel(status)}
  </span>
</div>
