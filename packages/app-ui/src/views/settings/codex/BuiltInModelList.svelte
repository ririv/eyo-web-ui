<script lang="ts">
  import { getContext, untrack } from 'svelte';
  import { Switch } from '@ririv/shared-kit-svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import type { OpenAiCredentialStatus } from '$lib/settings/chatAccess';
  import { openAiCatalogTarget, providerCatalogsFor } from '$lib/settings/providerModelCatalogs';
  import { settings } from '$lib/stores/settings.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { APP_ACTION_CONTROL_MUTED_CLASS } from '$lib/styles/appControls';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';

  let { credential }: { credential: OpenAiCredentialStatus['type'] } = $props();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const catalogs = providerCatalogsFor(bridge);
  const catalogTarget = openAiCatalogTarget();
  const listId = $props.id();

  let expanded = $state(false);
  const catalog = $derived(credential === 'required' ? undefined : catalogs.read(catalogTarget));
  const error = $derived(catalog?.type === 'error'
    ? m.model_selector_catalog_provider_failed()
    : catalog?.type === 'refreshFailed' ? m.settings_models_catalog_refresh_failed() : null);
  const models = $derived.by(() => {
    if (!catalog || !('models' in catalog)) return null;
    const seen = new Set<string>();
    return catalog.models.filter(({ model }) => {
      if (seen.has(model)) return false;
      seen.add(model);
      return true;
    });
  });

  $effect(() => {
    if (credential !== 'required' && !catalog) {
      untrack(() => {
        void catalogs.request(catalogTarget, 'reuse');
      });
    }
  });

  function retry() {
    if (credential === 'chatgpt') void catalogs.refreshOpenAiAccount();
    else void catalogs.request(catalogTarget, 'refresh');
  }
</script>

<SettingsGroup>
  <SettingsRow
    title={m.settings_models_modelname()}
    value={models ? m.settings_models_catalog_count({ count: models.length }) : undefined}
    disclosure={{ id: listId, expanded }}
    onclick={() => (expanded = !expanded)}
  >
    {#snippet detail()}
      {#if credential === 'required'}
        <p class="text-sm text-text-muted">{m.settings_models_catalog_sign_in()}</p>
      {:else}
        {#if !models && catalog?.type !== 'error'}
          <p role="status" class="text-sm text-text-muted">{m.settings_models_loading_catalog()}</p>
        {:else if models?.length === 0}
          <p class="text-sm text-text-muted">{m.model_selector_empty()}</p>
        {:else if models}
          <p class="text-xs text-text-muted">{m.settings_models_catalog_visibility()}</p>
          {#each models as model (model.model)}
            <SettingsRow title={model.displayName}>
              {#snippet trailing()}
                <Switch
                  label={m.settings_models_model_enabled({ name: model.displayName })}
                  bind:checked={
                    () => settings.isModelChoiceEnabled('openai', model.model),
                    (enabled) => settings.setModelChoiceEnabled('openai', model.model, enabled)
                  }
                />
              {/snippet}
            </SettingsRow>
          {/each}
        {/if}
      {/if}
    {/snippet}
  </SettingsRow>
  {#if error}
    <div class="flex items-center justify-between gap-2 px-3 py-2">
      <p role="alert" class="text-sm text-status-error">{error}</p>
      <button type="button" class={APP_ACTION_CONTROL_MUTED_CLASS} onclick={retry}>{m.model_selector_reload()}</button>
    </div>
  {/if}
</SettingsGroup>
