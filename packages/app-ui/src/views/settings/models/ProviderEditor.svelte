<script lang="ts">
  import { AlertCircle, ChevronDown } from '@lucide/svelte';
  import { untrack } from 'svelte';
  import { Switch } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
  import {
    availableModelWireApis,
    findModelProvider,
    isModelWireApiAvailable,
    resolveWireApi,
    WIRE_API_LABELS,
  } from '$lib/settings/providers';
  import {
    ProviderSettingsSaveError,
    settings,
    type ProviderModelSelection,
  } from '$lib/stores/settings.svelte';
  import { APP_ACTION_CONTROL_MUTED_CLASS, APP_BLOCK_BUTTON_PRIMARY_CLASS, APP_SETTINGS_FORM_STACK_CLASS } from '$lib/styles/appControls';
  import SettingsField from '../components/SettingsField.svelte';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsInput from '../components/SettingsInput.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';
  import ProviderModelField from './ProviderModelField.svelte';
  import SettingsSegmented from '../components/SettingsSegmented.svelte';

  let { onSetupContinue }: { onSetupContinue?: () => void } = $props();
  let saveError = $state<{ scope: 'connection' | 'models'; message: string } | null>(null);
  let connectionSave = $state<Promise<boolean> | null>(null);
  let continuing = $state(false);
  let provider = $derived(findModelProvider(settings.editingProvider));
  let busy = $derived(settings.providerSaveState === 'saving');
  let wireApiUnavailable = $derived(!isModelWireApiAvailable(settings.wireApi));
  const connectionFieldsId = $props.id();
  let connectionExpanded = $state(untrack(() => Boolean(provider && settings.baseUrl !== provider.defaultBaseUrl)));

  /** 只有一种规范可用时不展示这个字段，没得选就不占位。 */
  let wireApiOptions = $derived(
    (provider ? availableModelWireApis(provider) : []).map((option) => ({
      id: option,
      label: WIRE_API_LABELS[option],
    })),
  );

  async function persist(models?: ProviderModelSelection): Promise<boolean> {
    if (settings.providerSaveState === 'saving' || wireApiUnavailable) return false;
    const scope = models ? 'models' : 'connection';
    if (provider?.id !== 'custom' && !settings.apiKey.trim()) {
      saveError = { scope, message: m.settings_models_key_required() };
      return false;
    }
    try {
      const url = new URL(settings.baseUrl);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('无效接口协议');
    } catch {
      saveError = { scope, message: m.settings_models_url_required() };
      return false;
    }

    saveError = null;
    try {
      if (models || settings.providerConfigurationModified) await settings.saveProviderSettings(models);
      return true;
    } catch (error) {
      saveError = {
        scope,
        message: error instanceof ProviderSettingsSaveError
          ? error.step === 'environment'
          ? m.settings_models_environment_save_failed()
          : m.settings_models_definition_save_failed()
          : m.settings_save_failed(),
      };
      return false;
    }
  }

  function saveConnection() {
    if (!settings.providerConfigurationModified) {
      if (saveError?.scope === 'connection') saveError = null;
      return;
    }
    if (connectionSave || busy) return;
    const saving = persist();
    connectionSave = saving;
    void saving.then(() => {
      if (connectionSave === saving) connectionSave = null;
    });
  }

  async function continueSetup() {
    if (!onSetupContinue || continuing || settings.hasPendingModelDraft) return;
    continuing = true;
    try {
      // 点下一步会让输入失焦。沿用已开始的保存，成功后才离开。
      const saved = await (connectionSave ?? persist());
      if (saved && !settings.providerSettingsModified) onSetupContinue();
    } finally {
      continuing = false;
    }
  }

</script>

<!-- API 连接只管理接口配置，不读取或修改账号认证。 -->
<div class={APP_SETTINGS_FORM_STACK_CLASS}>
  {#if wireApiUnavailable}
    <SettingsGroup>
      <SettingsRow
        title={m.settings_models_protocol_unavailable()}
        description={m.settings_models_protocol_unavailable_desc()}
        onclick={() => {
          if (busy) return;
          settings.setWireApi('responses');
          saveConnection();
        }}
        role="navigate"
      />
    </SettingsGroup>

  {/if}
  {#key settings.editingProvider}
    {#if provider?.id === 'custom'}
      <SettingsGroup title={m.settings_models_connection()}>
        {@render connectionFields()}
      </SettingsGroup>
    {/if}
    <SettingsGroup>
      {@render apiCredentials()}
      {#if provider}
        <ProviderModelField
          {provider}
          value={settings.modelId}
          inventory={settings.modelInventory}
          disabled={busy}
          onSave={persist}
        />
        {#if saveError?.scope === 'models'}
          <p role="alert" class="flex items-center gap-1.5 px-3 py-2 text-xs text-danger">
            <AlertCircle size={14} />
            <span>{saveError.message}</span>
          </p>
        {/if}
      {/if}
    </SettingsGroup>

    {#if provider?.id === 'deepseek' && settings.wireApi === 'responses'}
      <SettingsGroup>
        <SettingsRow title={m.settings_models_standalone_web_search()}>
          {#snippet endControl()}
            <Switch label={m.settings_models_standalone_web_search()}
              disabled={busy}
              bind:checked={
                () => settings.standaloneWebSearch,
                (enabled: boolean) => {
                  settings.setStandaloneWebSearch(enabled);
                  saveConnection();
                }
              } />
          {/snippet}
        </SettingsRow>
      </SettingsGroup>
    {/if}

    {#if provider && provider.id !== 'custom'}
      <div>
        <button
          type="button"
          class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-control px-1 py-2 text-[13px] font-medium text-text-secondary"
          aria-expanded={connectionExpanded}
          aria-controls={connectionFieldsId}
          onclick={() => (connectionExpanded = !connectionExpanded)}
        >
          <span>{m.settings_models_connection()}</span>
          <span class="flex items-center gap-2 text-xs text-text-muted">
            {#if !wireApiUnavailable}{WIRE_API_LABELS[settings.wireApi]}{/if}
            <ChevronDown size={16} class="motion-safe:transition-transform motion-safe:duration-150 {connectionExpanded ? 'rotate-180' : ''}" />
          </span>
        </button>
        <!-- 折叠时保留字段节点，让收起动画不影响输入和失焦保存。 -->
        <div
          id={connectionFieldsId}
          inert={!connectionExpanded}
          class="grid motion-safe:transition-[grid-template-rows] motion-safe:duration-150 motion-safe:ease-out {connectionExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}"
        >
          <div class="min-h-0 overflow-hidden">
            <div class="pt-2"><SettingsGroup>{@render connectionFields()}</SettingsGroup></div>
          </div>
        </div>
      </div>
    {/if}
  {/key}

</div>

{#if onSetupContinue}
  <button
    class="{APP_BLOCK_BUTTON_PRIMARY_CLASS} mt-4 min-h-11 w-full"
    type="button"
    disabled={continuing || (busy && !connectionSave) || wireApiUnavailable || settings.hasPendingModelDraft}
    onclick={continueSetup}
  >{m.welcome_model_next()}</button>
{/if}

{#snippet apiCredentials()}
  <SettingsField id="settings-api-key" label={m.settings_models_apikey()}>
    <SettingsInput
      id="settings-api-key"
      type="password"
      value={settings.apiKey}
      disabled={busy}
      onInput={(value) => settings.setApiKey(value)}
      onCommit={saveConnection}
    />
    {#if saveError?.scope === 'connection'}
      <div class="flex items-center justify-between gap-2">
        <p role="alert" class="text-xs text-danger">{saveError.message}</p>
        <button type="button" class={APP_ACTION_CONTROL_MUTED_CLASS} onclick={saveConnection}
          >{m.settings_models_retry_save()}</button
        >
      </div>
    {/if}
  </SettingsField>
{/snippet}

{#snippet connectionFields()}
  <SettingsField id="settings-base-url" label={m.settings_models_baseurl()}>
    <SettingsInput
      id="settings-base-url"
      value={settings.baseUrl}
      disabled={busy || provider?.fixedBaseUrl === true}
      mono
      onInput={(value) => settings.setBaseUrl(value)}
      onCommit={saveConnection}
    />
  </SettingsField>

  {#if wireApiOptions.length > 1}
    <SettingsField id="settings-wire-api" label={m.settings_models_wire_api()} group>
      <SettingsSegmented
        id="settings-wire-api"
        options={wireApiOptions}
        value={settings.wireApi}
        onSelect={(value) => {
          if (busy) return;
          settings.setWireApi(resolveWireApi(settings.editingProvider, value));
          saveConnection();
        }}
      />
    </SettingsField>
  {/if}
{/snippet}
