<script lang="ts">
  import { getContext, onMount, untrack } from 'svelte';
  import { ChevronRight } from '@lucide/svelte';
  import { Switch } from '@ririv/shared-kit-svelte';
  import { safeErrorKind } from '@ririv/shared-kit';
  import AddModelConnection from '../models/AddModelConnection.svelte';
  import { findModelConnection, visibleModelConnections, type ModelConnection } from '../models/modelConnections';
  import CodexAccountPanel from '../codex/AccountPanel.svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { settings } from '$lib/stores/settings.svelte';
  import { appView } from '$lib/stores/appState.svelte';
  import { dialogStore } from '$lib/stores/dialogStore.svelte';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import {
    APP_ACTION_CONTROL_MUTED_CLASS,
    APP_BLOCK_BUTTON_PRIMARY_CLASS,
    APP_BLOCK_BUTTON_SECONDARY_CLASS,
  } from '$lib/styles/appControls';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';
  import SettingsListManagementSlot from '../components/SettingsListManagementSlot.svelte';
  import SettingsListManagementToggle from '../components/SettingsListManagementToggle.svelte';
  import SettingsListRemoveButton from '../components/SettingsListRemoveButton.svelte';
  import { useSettingsListManagement } from '../components/settingsListManagement.svelte';
  import ProviderIcon from '$lib/components/controls/ProviderIcon.svelte';
  import ProviderEditor from '../models/ProviderEditor.svelte';
  import { CHATGPT_PROVIDER_ENABLED } from '$lib/settings/providerAvailability';
  import { orderModelConnections } from '$lib/settings/modelConnectionPreferences';
  import ReorderableSettingsList from '../components/ReorderableSettingsList.svelte';
  import { openAiCredentialsFor } from '$lib/settings/openAiCredentials.svelte';

  let { presentation }: {
    presentation:
      | { type: 'settings'; providerId: string | null }
      | {
          type: 'setup';
          onOpen: (providerId: string) => void;
          onContinue: () => void;
        } & (
          | { providerId: string }
          | {
              providerId: null;
              connectionsExpanded: boolean;
              onToggleConnections: () => void;
            }
        );
  } = $props();

  const connections = visibleModelConnections();
  const setupConnectionsId = $props.id();

  let detail = $derived(presentation.providerId);

  function showProvider(providerId: string) {
    if (presentation.type === 'setup') presentation.onOpen(providerId);
    else appView.openModelProvider(providerId);
  }
  const management = useSettingsListManagement();
  const showConnectionControls = $derived(management.mode !== 'browse');
  $effect(() => {
    if (detail !== null) management.reset();
  });

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const credentials = openAiCredentialsFor(bridge);
  const account = $derived(credentials.status);
  let removingConnection = $state(false);
  onMount(() => {
    if (presentation.type === 'setup') {
      void settings.ensureLoaded(bridge).catch((error: unknown) => {
        console.error('加载引导模型设置失败', safeErrorKind(error));
        sharedMessageStore.error(m.welcome_model_load_failed());
      });
    }
    if (CHATGPT_PROVIDER_ENABLED) void credentials.ensureLoaded();
  });
  const savedConnections = $derived(
    connections.filter((entry) =>
      entry.type === 'account'
        ? account.type === 'chatgpt' || account.type === 'apiKey'
        : settings.hasSavedProviderConfiguration(entry.providerId) ||
          (settings.editingProvider === entry.providerId && settings.providerSettingsModified),
    ),
  );
  const availableConnections = $derived(
    connections.filter(
      (entry) => !savedConnections.some((saved) => saved.providerId === entry.providerId),
    ),
  );
  const hasConfiguredConnection = $derived(
    savedConnections.some(({ type, providerId }) =>
      !settings.modelConnectionPreferences.disabled.includes(providerId) &&
      (type === 'account' || settings.hasSavedProviderConfiguration(providerId))),
  );
  const connectionRows = $derived(
    orderModelConnections(savedConnections, settings.modelConnectionPreferences.order).map(
      (connection) => ({
        id: connection.providerId,
        name: connection.title(),
        connection,
      }),
    ),
  );

  $effect(() => {
    const target = detail;
    if (target && findModelConnection(target).type === 'account') return;
    if (!settings.loaded || !target || settings.providerSaveState === 'saving') return;
    untrack(() => {
      if (target === settings.editingProvider) return;
      if (settings.providerSettingsModified) {
        dialogStore.confirm({
          title: m.settings_models_unsaved_title(),
          message: m.settings_models_unsaved_desc(),
          confirmText: m.settings_models_discard(),
          cancelText: m.common_cancel(),
          onConfirm: () => {
            settings.discardProviderSettings();
            settings.setEditingProvider(target);
          },
          onCancel: () => {
            showProvider(settings.editingProvider);
          },
        });
      } else settings.setEditingProvider(target);
    });
  });

  function open(providerId: string) {
    if (!connections.some((entry) => entry.providerId === providerId)) return;
    const proceed = () => {
      if (findModelConnection(providerId).type === 'api') settings.setEditingProvider(providerId);
      showProvider(providerId);
    };
    if (settings.providerSaveState === 'saving') return;
    if (
      findModelConnection(providerId).type === 'api' &&
      settings.providerSettingsModified &&
      providerId !== settings.editingProvider
    ) {
      dialogStore.confirm({
        title: m.settings_models_unsaved_title(),
        message: m.settings_models_unsaved_desc(),
        confirmText: m.settings_models_discard(),
        cancelText: m.common_cancel(),
        onConfirm: () => {
          settings.discardProviderSettings();
          proceed();
        },
      });
    } else proceed();
  }

  async function removeConnection(connection: ModelConnection) {
    if (removingConnection || settings.providerSaveState === 'saving') return;
    removingConnection = true;
    try {
      if (connection.type === 'account') {
        await bridge.accountLogout();
        settings.setModelConnectionEnabled(connection.providerId, true);
        return;
      }
      const result = await settings.removeProviderConnection(connection.providerId);
      switch (result.type) {
        case 'removed':
          return;
        case 'defaultProvider':
          sharedMessageStore.error(m.settings_models_remove_default_connection());
          return;
        case 'environmentFailed':
          sharedMessageStore.error(m.settings_models_remove_connection_environment_failed());
          return;
        case 'definitionFailed':
          sharedMessageStore.error(m.settings_models_remove_connection_failed());
          return;
      }
    } catch {
      sharedMessageStore.error(
        connection.type === 'account'
          ? m.settings_codex_account_logout_failed()
          : m.settings_models_remove_connection_failed(),
      );
    } finally {
      removingConnection = false;
    }
  }
</script>

{#if detail !== null}
  {#if CHATGPT_PROVIDER_ENABLED && findModelConnection(detail).type === 'account'}
    <CodexAccountPanel />
    {#if presentation.type === 'setup' && (account.type === 'chatgpt' || account.type === 'apiKey')}
      <button
        class="{APP_BLOCK_BUTTON_PRIMARY_CLASS} mt-4 min-h-11 w-full"
        type="button"
        onclick={presentation.onContinue}
      >{m.welcome_model_next()}</button>
    {/if}
  {:else if settings.loaded && settings.editingProvider === detail && connections.some((entry) => entry.providerId === detail)}
    {#key detail}
      <ProviderEditor onSetupContinue={presentation.type === 'setup' ? presentation.onContinue : undefined} />
    {/key}
  {/if}
{:else if presentation.type === 'setup' && presentation.providerId === null}
    <div class="space-y-4" aria-busy={!settings.loaded}>
      <SettingsGroup>
        <SettingsRow
          title={m.settings_models_connections()}
          disclosure={{ id: setupConnectionsId, expanded: presentation.connectionsExpanded, detailLayout: 'rows' }}
          onclick={presentation.onToggleConnections}
        >
          {#snippet detail()}
            {#each connections as connection (connection.providerId)}
              <SettingsRow
                title={connection.title()}
                role="navigate"
                onclick={() => open(connection.providerId)}
                value={savedConnections.some(({ providerId }) => providerId === connection.providerId) &&
                  (connection.type === 'account' || settings.hasSavedProviderConfiguration(connection.providerId))
                  ? m.welcome_model_saved()
                  : undefined}
              >
                {#snippet leading()}
                  <ProviderIcon providerId={connection.providerId} class="text-text-primary" />
                {/snippet}
              </SettingsRow>
            {/each}
          {/snippet}
        </SettingsRow>
      </SettingsGroup>
      <button
        class="{hasConfiguredConnection ? APP_BLOCK_BUTTON_PRIMARY_CLASS : APP_BLOCK_BUTTON_SECONDARY_CLASS} min-h-11"
        type="button"
        onclick={presentation.onContinue}
      >{hasConfiguredConnection ? m.welcome_model_next() : m.welcome_later()}</button>
    </div>
{:else if presentation.type === 'settings'}
  <div class="space-y-4">
    <SettingsGroup title={m.settings_models_connections()}>
      {#snippet action()}
        <div class="flex shrink-0 items-center gap-1">
          {#if management.mode !== 'wide' && connectionRows.length > 0}
            <SettingsListManagementToggle
              active={management.mode === 'manage'}
              onclick={management.toggle}
            />
          {/if}
          {#if availableConnections.length > 0}
            <AddModelConnection connections={availableConnections} onSelect={open} />
          {/if}
        </div>
      {/snippet}
      {#if connectionRows.length > 0}
        <ReorderableSettingsList
          rows={connectionRows}
          label={m.settings_models_connections()}
          disabled={!showConnectionControls}
          onReorder={(ids) => settings.reorderModelConnections(ids)}
          dividers
        >
          {#snippet previewIcon({ id })}
            <ProviderIcon providerId={id} class="shrink-0" />
          {/snippet}
          {#snippet row({ id, name, connection }, handle)}
            {@const managing = management.mode === 'manage'}
            <SettingsRow
              title={name}
              value={connection.type === 'account'
                ? managing ? undefined
                  : account.type === 'apiKey' ? m.settings_codex_account_api_key()
                  : account.type === 'chatgpt' ? m.settings_codex_account_authorized()
                  : undefined
                : settings.editingProvider === id && settings.providerSettingsModified
                  ? m.settings_models_draft()
                  : undefined}
              role={managing ? 'static' : 'navigate'}
              chevron="never"
              onclick={managing ? undefined : () => open(id)}
            >
              {#snippet startControl()}
                <SettingsListManagementSlot shown={showConnectionControls}>
                  {@render handle()}
                </SettingsListManagementSlot>
              {/snippet}
              {#snippet leading()}
                <ProviderIcon providerId={id} class="text-text-primary" />
              {/snippet}
              {#snippet trailing()}
                <SettingsListManagementSlot shown={!managing}>
                  <ChevronRight size={16} class="shrink-0 text-text-faint" aria-hidden="true" />
                </SettingsListManagementSlot>
              {/snippet}
              {#snippet endControl()}
                <SettingsListManagementSlot shown={showConnectionControls}>
                  <div class="flex items-center gap-1">
                    <SettingsListRemoveButton
                      title={m.settings_models_remove_named({ name })}
                      message={connection.type === 'account'
                        ? m.settings_models_remove_account_confirm({ name })
                        : m.settings_models_remove_connection_confirm({ name })}
                      disabled={removingConnection || settings.providerSaveState === 'saving'}
                      onRemove={() => void removeConnection(connection)}
                    />
                    <Switch
                      label={m.settings_models_connection_enabled({ name })}
                      bind:checked={
                        () => !settings.modelConnectionPreferences.disabled.includes(id),
                        (checked: boolean) => settings.setModelConnectionEnabled(id, checked)
                      }
                      disabled={connection.type === 'api' &&
                        !settings.hasSavedProviderConfiguration(id)}
                    />
                  </div>
                </SettingsListManagementSlot>
              {/snippet}
            </SettingsRow>
          {/snippet}
        </ReorderableSettingsList>
      {:else}
        <p class="px-3 py-5 text-sm text-text-muted">{m.settings_models_no_connections()}</p>
      {/if}
    </SettingsGroup>
    {#if CHATGPT_PROVIDER_ENABLED && account.type === 'checking'}
      <p role="status" class="text-xs text-text-muted">{m.settings_models_reading_account()}</p>
    {:else if CHATGPT_PROVIDER_ENABLED && account.type === 'failed'}
      <div role="alert" class="flex items-center justify-between gap-2 text-xs text-text-muted">
        <span>{m.settings_codex_account_load_failed()}</span>
        <button type="button" class={APP_ACTION_CONTROL_MUTED_CLASS} onclick={credentials.refresh}
          >{m.settings_models_catalog_retry()}</button
        >
      </div>
    {/if}
  </div>
{/if}
