<script lang="ts">
  import { Loader } from '@lucide/svelte';
  import { slide, type SlideParams } from 'svelte/transition';
  import * as m from '$lib/paraglide/messages.js';
  import {
    APP_BLOCK_BUTTON_PRIMARY_CLASS,
    APP_BLOCK_BUTTON_SECONDARY_CLASS,
  } from '$lib/styles/appControls';
  import SettingsField from '../components/SettingsField.svelte';
  import SettingsInput from '../components/SettingsInput.svelte';

  let { onSave, onCancel, errorMotion }: {
    onSave: (key: string) => Promise<void>;
    onCancel: () => void;
    errorMotion: SlideParams;
  } = $props();
  const inputId = $props.id();
  let key = $state('');
  let saveState = $state<'editing' | 'saving' | 'failed'>('editing');

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const value = key.trim();
    if (!value || saveState === 'saving') return;
    saveState = 'saving';
    key = '';
    try {
      await onSave(value);
      saveState = 'editing';
    } catch {
      saveState = 'failed';
    }
  }
</script>

<form onsubmit={submit} autocomplete="off">
  <SettingsField id={inputId} label={m.settings_codex_account_api_key()}>
    <SettingsInput
      id={inputId}
      type="password"
      value={key}
      disabled={saveState === 'saving'}
      class="max-md:text-base"
      onInput={(value) => {
        key = value;
        saveState = 'editing';
      }}
    />
    {#snippet description()}{m.settings_codex_account_api_key_desc()}{/snippet}
  </SettingsField>
  {#if saveState === 'failed'}
    <p role="alert" class="px-3 pb-2 text-sm text-danger" transition:slide={errorMotion}>
      {m.settings_codex_account_save_api_key_failed()}
    </p>
  {/if}
  <div class="flex gap-2 px-3 pb-3">
    <button class={APP_BLOCK_BUTTON_SECONDARY_CLASS} type="button" onclick={() => { key = ''; onCancel(); }} disabled={saveState === 'saving'}>
      {m.settings_cancel()}
    </button>
    <button class={APP_BLOCK_BUTTON_PRIMARY_CLASS} type="submit" disabled={saveState === 'saving' || !key.trim()}>
      {#if saveState === 'saving'}<Loader size={16} class="animate-spin motion-reduce:animate-none" />{/if}
      {m.settings_codex_account_save_api_key()}
    </button>
  </div>
</form>
