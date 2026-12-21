<script lang="ts">
  import {
    CheckCircle2,
    LoaderCircle,
    ShieldAlert,
    ShieldCheck,
    CircleAlert,
  } from '@lucide/svelte';
  import * as m from '$lib/paraglide/messages.js';
  import {
    APP_BLOCK_BUTTON_PRIMARY_CLASS,
    APP_BLOCK_BUTTON_SECONDARY_CLASS,
    APP_BLOCK_PANEL_CLASS,
  } from '$lib/styles/appControls';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import type { SshConnectionEditor } from './sshConnectionEditor.svelte';

  let { editor }: { editor: SshConnectionEditor } = $props();
  let state = $derived(editor.connectionState);
</script>

<SettingsGroup plain>
  {#if state.type === 'awaitingHostConfirmation'}
    <div class="space-y-3 p-3 {APP_BLOCK_PANEL_CLASS}">
      <div class="flex items-start gap-2.5">
        <ShieldCheck size={18} class="mt-0.5 shrink-0 text-accent" />
        <div class="min-w-0">
          <p class="text-sm font-medium text-text-primary">
            {m.execution_provider_confirm_host_title()}
          </p>
          <p class="mt-1 text-xs leading-relaxed text-text-secondary">
            {m.execution_provider_confirm_host_description({
              host: state.observed.host,
              port: state.observed.port,
            })}
          </p>
        </div>
      </div>
      <div class="rounded-control bg-surface-active px-3 py-2.5">
        <p class="text-xs text-text-muted">{state.observed.algorithm}</p>
        <code class="mt-1 block font-mono text-xs break-all text-text-primary select-all">
          {state.observed.sha256Fingerprint}
        </code>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <button
          class={APP_BLOCK_BUTTON_SECONDARY_CLASS}
          onclick={() => editor.cancelHostConfirmation()}
        >
          {m.execution_provider_cancel()}
        </button>
        <button class={APP_BLOCK_BUTTON_PRIMARY_CLASS} onclick={() => editor.confirmObservedHost()}>
          {m.execution_provider_trust_and_connect()}
        </button>
      </div>
    </div>
  {:else if state.type === 'hostKeyChanged'}
    <div class="space-y-3 rounded-control bg-danger/10 p-3">
      <div class="flex items-start gap-2.5">
        <ShieldAlert size={18} class="mt-0.5 shrink-0 text-danger" />
        <div class="min-w-0">
          <p class="text-sm font-medium text-danger">
            {m.execution_provider_host_changed_title()}
          </p>
          <p class="mt-1 text-xs leading-relaxed text-text-secondary">
            {m.execution_provider_host_changed_description()}
          </p>
        </div>
      </div>
      <div class="grid gap-2 sm:grid-cols-2">
        <div class="rounded-control bg-surface-active px-3 py-2.5">
          <p class="text-xs text-text-muted">{m.execution_provider_saved_fingerprint()}</p>
          <code class="mt-1 block font-mono text-xs break-all text-text-secondary select-all">
            {state.trusted.sha256Fingerprint}
          </code>
        </div>
        <div class="rounded-control bg-surface-active px-3 py-2.5">
          <p class="text-xs text-text-muted">{m.execution_provider_current_fingerprint()}</p>
          <code class="mt-1 block font-mono text-xs break-all text-danger select-all">
            {state.observed.sha256Fingerprint}
          </code>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <button
          class={APP_BLOCK_BUTTON_SECONDARY_CLASS}
          onclick={() => editor.cancelHostConfirmation()}
        >
          {m.execution_provider_cancel()}
        </button>
        <button class={APP_BLOCK_BUTTON_SECONDARY_CLASS} onclick={() => editor.forgetChangedHost()}>
          {m.execution_provider_forget_saved_host()}
        </button>
      </div>
    </div>
  {:else if state.type === 'saved'}
    <div class="flex items-start gap-2.5 p-3 {APP_BLOCK_PANEL_CLASS}">
      <CheckCircle2 size={18} class="mt-0.5 shrink-0 text-accent" />
      <p class="text-sm font-medium text-text-primary">
        {m.execution_provider_profile_saved()}
      </p>
    </div>
  {:else if state.type === 'connected'}
    <div class="flex items-start gap-2.5 p-3 {APP_BLOCK_PANEL_CLASS}">
      <CheckCircle2 size={18} class="mt-0.5 shrink-0 text-success" />
      <div class="min-w-0">
        <p class="text-sm font-medium text-text-primary">
          {m.execution_provider_test_succeeded()}
        </p>
        <p class="mt-1 font-mono text-xs leading-relaxed break-all text-text-muted">
          {state.info.shellPath}
          {#if state.info.cwd}
            <span class="mx-1" aria-hidden="true">·</span>{state.info.cwd}
          {/if}
        </p>
      </div>
    </div>
  {:else if state.type === 'failed'}
    <div class="flex items-start gap-2.5 rounded-control bg-danger/10 p-3">
      <CircleAlert size={18} class="mt-0.5 shrink-0 text-danger" />
      <div class="min-w-0">
        <p class="text-sm font-medium text-danger">{m.execution_provider_connect_failed()}</p>
        <p class="mt-1 text-xs leading-relaxed break-words text-text-secondary">
          {state.message}
        </p>
      </div>
    </div>
  {/if}

  {#if state.type !== 'awaitingHostConfirmation' && state.type !== 'hostKeyChanged'}
    <div class="grid grid-cols-2 gap-2">
      <button
        class={APP_BLOCK_BUTTON_SECONDARY_CLASS}
        disabled={!editor.canTestConnection}
        onclick={() => editor.testConnection()}
      >
        {#if state.type === 'checkingHostKey'}
          <LoaderCircle size={17} class="animate-spin" />
          <span>{m.execution_provider_checking_host()}</span>
        {:else if state.type === 'connecting'}
          <LoaderCircle size={17} class="animate-spin" />
          <span>{m.execution_provider_connecting()}</span>
        {:else}
          <span>{m.execution_provider_test_connection()}</span>
        {/if}
      </button>
      <button
        class={APP_BLOCK_BUTTON_PRIMARY_CLASS}
        disabled={state.type === 'saving' || !editor.profileCanSave || !editor.editorDirty}
        onclick={() => editor.saveProfile()}
      >
        {#if state.type === 'saving'}
          <LoaderCircle size={17} class="animate-spin" />
        {/if}
        {m.execution_provider_save_profile()}
      </button>
    </div>
  {/if}

  <div class="px-1 pt-2 text-xs leading-relaxed text-text-muted">
    <p>{m.execution_provider_persistence_help()}</p>
    <p>{m.execution_provider_mac_help()}</p>
  </div>
</SettingsGroup>
