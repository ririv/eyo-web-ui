<script lang="ts">
  import { ChevronRight, Plus } from '@lucide/svelte';
  import ExecutionDeviceIcon from '$lib/components/execution/ExecutionDeviceIcon.svelte';
  import { APP_SETTINGS_GROUP_ICON_ACTION_CLASS } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';
  import ReorderableSettingsList from '../components/ReorderableSettingsList.svelte';
  import SettingsListManagementSlot from '../components/SettingsListManagementSlot.svelte';
  import SettingsListManagementToggle from '../components/SettingsListManagementToggle.svelte';
  import SettingsListRemoveButton from '../components/SettingsListRemoveButton.svelte';
  import { useSettingsListManagement } from '../components/settingsListManagement.svelte';
  import type { SshConnectionEditor } from './sshConnectionEditor.svelte';
  import { appView } from '$lib/stores/appState.svelte';
  import { listExecutionEnvironmentChoices } from '$lib/executionProviders/executionEnvironmentChoices';
  import type { SshConnectionProfile } from '$lib/executionProviders/sshConnectionProfile';

  let { editor, removing, onRemove, onReorder }: {
    editor: Pick<SshConnectionEditor, 'profiles' | 'connectedProviders' | 'availableProviders' | 'supportsSsh'>;
    removing: boolean;
    onRemove: (profile: SshConnectionProfile) => void;
    onReorder: (ids: string[]) => void;
  } = $props();

  // 候选列表与输入区共用同一份构造，两处展示的环境和顺序因此不会走样。
  const choices = $derived(
    listExecutionEnvironmentChoices({
      profiles: editor.profiles,
      connectedProviders: editor.connectedProviders,
      availableProviders: editor.availableProviders,
    }),
  );
  // 本机与 Termux 无需在这里配置，Termux 的接入步骤有单独的分组，这里只列用户添加的远程连接。
  const remoteRows = $derived(choices.flatMap((choice) => choice.profile
    ? [{ id: choice.profile.id, name: choice.displayName, profile: choice.profile, choice }]
    : []));
  const management = useSettingsListManagement();
  const managing = $derived(management.mode === 'manage');
  const showControls = $derived(management.mode !== 'browse');
  $effect(() => {
    if (remoteRows.length === 0) management.reset();
  });
</script>

<!--
  这里只管理配置，不表达「下一个会话用哪个」：那个选择在新会话的输入区里做。
  连接状态对每种行都一样，集中在这里，避免各写一份后慢慢走样。
-->
{#snippet status(connected: boolean)}
  {#if !connected}
    <!-- 未连接不是错误，只是连接还没发生，所以用中性文字而不是警示色。 -->
    <span class="text-[11px] whitespace-nowrap text-text-muted">
      {m.execution_environment_not_connected()}
    </span>
  {/if}
{/snippet}

<SettingsGroup
  title={m.execution_environment_remote_title()}
  description={m.execution_environment_remote_description()}
>
  {#snippet action()}
    <div class="flex shrink-0 items-center gap-1">
      {#if management.mode !== 'wide' && remoteRows.length > 0}
        <SettingsListManagementToggle active={managing} onclick={management.toggle} />
      {/if}
      <button
        class={APP_SETTINGS_GROUP_ICON_ACTION_CLASS}
        type="button"
        disabled={!editor.supportsSsh}
        aria-label={m.execution_provider_add_profile()}
        title={editor.supportsSsh ? m.execution_provider_add_profile() : m.execution_provider_ssh_unsupported()}
        onclick={() => appView.openSshConnection(null)}
      >
        <Plus size={16} aria-hidden="true" />
      </button>
    </div>
  {/snippet}

  {#if remoteRows.length > 0}
    <ReorderableSettingsList
      rows={remoteRows}
      label={m.execution_environment_remote_title()}
      disabled={!showControls || removing}
      {onReorder}
      dividers
    >
      {#snippet previewIcon({ choice })}
        <ExecutionDeviceIcon environment={choice.environment} platformOs={choice.platformOs} size={17} />
      {/snippet}
      {#snippet row({ name, profile, choice }, handle)}
        {#snippet address()}
          <span class="block truncate font-mono">{profile.username}@{profile.host}:{profile.port}</span>
        {/snippet}
        <SettingsRow
          title={name}
          description={profile.displayName ? address : undefined}
          role={managing ? 'static' : 'navigate'}
          chevron="never"
          onclick={managing ? undefined : () => appView.openSshConnection(profile.id)}
        >
          {#snippet startControl()}
            <SettingsListManagementSlot shown={showControls}>
              {@render handle()}
            </SettingsListManagementSlot>
          {/snippet}
          {#snippet leading()}
            <ExecutionDeviceIcon environment={choice.environment} platformOs={choice.platformOs} size={17} />
          {/snippet}
          {#snippet trailing()}
            <SettingsListManagementSlot shown={!managing}>
              <span class="flex items-center gap-1">
                {@render status(choice.connected)}
                <ChevronRight size={16} class="shrink-0 text-text-faint" aria-hidden="true" />
              </span>
            </SettingsListManagementSlot>
          {/snippet}
          {#snippet endControl()}
            <SettingsListManagementSlot shown={showControls}>
              <SettingsListRemoveButton
                title={m.execution_provider_remove_named({ name })}
                message={m.execution_provider_remove_profile_confirm({ name })}
                disabled={removing}
                onRemove={() => onRemove(profile)}
              />
            </SettingsListManagementSlot>
          {/snippet}
        </SettingsRow>
      {/snippet}
    </ReorderableSettingsList>
  {:else}
    <p class="px-3 py-3 text-xs leading-relaxed text-text-muted">
      {m.execution_environment_remote_empty()}
    </p>
  {/if}
</SettingsGroup>
