<script lang="ts">
  import { AlertCircle, Check, Info, LoaderCircle, Save } from '@lucide/svelte';
  import { IconButton } from '@ririv/shared-kit-svelte';
  import { fly } from 'svelte/transition';
  import * as m from '$lib/paraglide/messages.js';
  import { settings } from '$lib/stores/settings.svelte';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsInput from '../components/SettingsInput.svelte';

  type SaveState = { type: 'idle' } | { type: 'saving' } | { type: 'saved' } | { type: 'error' };

  let saveState = $state<SaveState>({ type: 'idle' });
  let isModified = $derived(settings.userInstructions !== settings.savedUserInstructions);
  let instructionsReady = $derived(settings.userInstructionsLoadState.type === 'ready');
  let instructionsSource = $derived(
    settings.userInstructionsLoadState.type === 'ready'
      ? settings.userInstructionsLoadState.snapshot.source
      : null,
  );

  function updateUserInstructions(value: string) {
    if (!instructionsReady) return;
    settings.setUserInstructions(value);
    if (saveState.type !== 'saving') saveState = { type: 'idle' };
  }

  async function saveUserInstructions() {
    if (!instructionsReady || !isModified || saveState.type === 'saving') return;

    saveState = { type: 'saving' };
    try {
      await settings.saveUserInstructions();
      saveState = { type: 'saved' };
    } catch {
      saveState = { type: 'error' };
    }
  }

  async function retryInstructions() {
    saveState = { type: 'idle' };
    await settings.reloadUserInstructions();
  }
</script>

<div class="space-y-8">
  <SettingsGroup
    title={m.settings_user_instructions()}
    description={m.settings_user_instructions_desc()}
    plain
  >
    {#if instructionsSource === 'override'}
      <div
        class="mx-1 mb-2 flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning"
      >
        <Info size={15} class="mt-0.5 shrink-0" />
        <span>{m.settings_user_instructions_override_active()}</span>
      </div>
    {/if}
    <div class="relative px-1 py-1">
      <SettingsInput
        id="settings-user-instructions"
        editor="inline"
        multiline
        rows={10}
        mono
        class="pb-12 pointer-coarse:text-base"
        value={settings.userInstructions}
        placeholder={m.settings_user_instructions_placeholder()}
        disabled={!instructionsReady}
        onInput={updateUserInstructions}
      />
      {#if settings.userInstructionsLoadState.type === 'loading'}
        <div
          class="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-sm text-text-muted"
        >
          <LoaderCircle size={16} class="animate-spin" />
          <span>{m.settings_user_instructions_loading()}</span>
        </div>
      {:else if settings.userInstructionsLoadState.type === 'error'}
        <div
          class="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-danger"
        >
          <AlertCircle size={16} />
          <span>{m.settings_user_instructions_load_failed()}</span>
          <button
            type="button"
            class="rounded-control px-3 py-2 text-accent hover:bg-surface-hover"
            onclick={retryInstructions}
          >
            {m.settings_user_instructions_retry()}
          </button>
        </div>
      {/if}
      <IconButton
        size="lg"
        variant={saveState.type === 'error' ? 'danger' : 'subtle'}
        class="user-instructions-save-button absolute right-3 bottom-3 rounded-control {isModified
          ? 'user-instructions-save-button--active'
          : saveState.type === 'idle' ? 'user-instructions-save-button--unchanged' : ''}"
        disabled={!instructionsReady || !isModified || saveState.type === 'saving'}
        title={saveState.type === 'error'
          ? m.settings_save_failed()
          : saveState.type === 'saved'
            ? m.settings_saved()
            : m.settings_save()}
        onclick={saveUserInstructions}
      >
        {#if saveState.type === 'saving'}
          <div in:fly={{ y: 4, duration: 180 }}>
            <LoaderCircle size={17} class="animate-spin" />
          </div>
        {:else if saveState.type === 'saved' && !isModified}
          <div in:fly={{ y: 4, duration: 180 }}>
            <Check size={17} strokeWidth={2.5} />
          </div>
        {:else}
          <div in:fly={{ y: 4, duration: 180 }}>
            <Save size={17} />
          </div>
        {/if}
      </IconButton>
    </div>
  </SettingsGroup>
</div>

<style>
  :global(.user-instructions-save-button) {
    background-color: transparent !important;
    transition-property: opacity, color !important;
    transition-duration: 300ms !important;
    transition-timing-function: ease !important;
  }

  :global(.user-instructions-save-button--active) {
    color: var(--accent) !important;
  }

  :global(.user-instructions-save-button--unchanged:disabled) {
    /* 第 5 级色已带透明度，不再叠加图标按钮默认的禁用透明度。 */
    color: var(--color-text-faint);
    opacity: 1;
  }
</style>
