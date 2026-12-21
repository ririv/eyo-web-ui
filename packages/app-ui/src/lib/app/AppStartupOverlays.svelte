<script lang="ts">
  import * as m from "$lib/paraglide/messages.js";
  import { isMock } from "$lib/bridge/mockMode";
  import StartupScreen, { startupLeave } from '$lib/components/startup/StartupScreen.svelte';
  import StartupVisualSlot from '$lib/components/plugins/slots/StartupVisualSlot.svelte';
  import { traceStartup } from "$lib/startup/startupDiagnostics";
  import { mockStartupPreview } from "$lib/components/debug/mockStartupPreview.svelte";
  import type { AppStartup } from './appStartup.svelte';

  let { startup }: {
    startup: Pick<AppStartup, 'embeddedBackendDisconnected' | 'startupScreen' | 'startupInstance'>;
  } = $props();
  const { embeddedBackendDisconnected, startupScreen, startupInstance } = $derived(startup);
</script>

{#if embeddedBackendDisconnected}
  <div
    class="bg-surface fixed inset-0 z-[60] flex items-center justify-center px-6 text-center text-text-primary"
  >
    <div class="flex max-w-sm flex-col items-center gap-3">
      <div role="alert">
        <p class="font-medium">{m.connection_disconnected()}</p>
        <p class="mt-1 text-sm text-text-secondary">
          {m.connection_embedded_disconnected_detail()}
        </p>
      </div>
      <button
        type="button"
        class="rounded-control bg-surface-hover px-4 py-2 text-sm font-medium"
        onclick={() => {
          if (isMock) mockStartupPreview.setMode('idle');
          else location.reload();
        }}>{m.connection_reload()}</button
      >
    </div>
  </div>
{/if}

<!-- 启动画面盖在主界面之上：主界面就绪后先在下方挂好，再由启动画面淡出过渡进去。 -->
{#if startupScreen !== null}
  <div
    class="fixed inset-0 z-[60] flex"
    out:startupLeave
    onoutrostart={() => traceStartup({ type: 'startup-outro-start', instance: startupInstance })}
    onoutroend={() => traceStartup({ type: 'startup-outro-end', instance: startupInstance })}
  >
    <StartupScreen state={startupScreen}>
      {#snippet visual(builtIn)}
        <StartupVisualSlot {builtIn} />
      {/snippet}
    </StartupScreen>
  </div>
{/if}
