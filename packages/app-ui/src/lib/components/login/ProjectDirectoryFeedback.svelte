<script lang="ts">
  import type { LocalProjectDirectory } from './localProjectDirectory.svelte';
  import { APP_ACTION_CONTROL_CLASS, APP_BLOCK_BUTTON_PRIMARY_CLASS } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';

  let { directory }: { directory: LocalProjectDirectory } = $props();
  const state = $derived(directory.state);
</script>

{#if state.type === 'checking'}
  <p class="px-2 py-2 text-sm text-text-secondary" role="status">{m.project_folder_checking()}</p>
{:else if state.type === 'needsPermission' || state.type === 'awaitingPermission' || state.type === 'openingPermission'}
  <div class="space-y-2 px-2 py-2">
    <p class="text-sm text-text-secondary" role="status">{m.project_folder_files_permission_required()}</p>
    {#if state.type === 'needsPermission' && state.grantFailed}
      <p class="text-sm text-status-error" role="alert">{m.system_permission_failed()}</p>
    {/if}
    <div class="flex flex-wrap items-center gap-2">
      <button class={APP_BLOCK_BUTTON_PRIMARY_CLASS} disabled={directory.busy} type="button" onclick={directory.grant}>
        {state.grant === 'settings' ? m.system_permission_open_settings() : m.system_permission_grant()}
      </button>
      <button class={APP_ACTION_CONTROL_CLASS} disabled={directory.busy} type="button" onclick={directory.pick}>
        {m.project_folder_pick_again()}
      </button>
    </div>
  </div>
{:else if state.type === 'failed'}
  <p class="px-2 py-1 text-sm text-status-error" role="alert">{state.message}</p>
  <button class={APP_ACTION_CONTROL_CLASS} type="button" onclick={directory.pick}>
    {m.project_folder_pick_again()}
  </button>
{/if}
