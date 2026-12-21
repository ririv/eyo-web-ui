<script lang="ts">
  import type { Component } from 'svelte';
  import { getContext, onMount } from 'svelte';
  import {
    Accessibility,
    BatteryCharging,
    Bell,
    FolderOpen,
    PictureInPicture2,
    RefreshCw,
  } from '@lucide/svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import {
    createSystemPermissionsApi,
    type SystemPermissionId,
  } from '$lib/android/systemPermissions';
  import { createPolledStatus } from '$lib/android/polledStatus.svelte';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';
  import SettingsSteps from '../components/SettingsSteps.svelte';
  import PermissionGrantAction from '../components/PermissionGrantAction.svelte';
  import { APP_BLOCK_BUTTON_SECONDARY_CLASS } from '$lib/styles/appControls';

  type RowIcon = Component<{ size?: number | string; class?: string; strokeWidth?: number }>;

  const PERMISSION_INFO: Record<
    SystemPermissionId,
    { icon: RowIcon; title: () => string; description: () => string }
  > = {
    files: {
      icon: FolderOpen,
      title: m.system_permission_files_title,
      description: m.system_permission_files_description,
    },
    accessibility: {
      icon: Accessibility,
      title: m.system_permission_accessibility_title,
      description: m.system_permission_accessibility_description,
    },
    overlay: {
      icon: PictureInPicture2,
      title: m.system_permission_overlay_title,
      description: m.system_permission_overlay_description,
    },
    notifications: {
      icon: Bell,
      title: m.system_permission_notifications_title,
      description: m.system_permission_notifications_description,
    },
    battery: {
      icon: BatteryCharging,
      title: m.system_permission_battery_title,
      description: m.system_permission_battery_description,
    },
  };

  const api = createSystemPermissionsApi(getContext<BridgeClient>(BRIDGE_CONTEXT_KEY));
  const status = createPolledStatus<Awaited<ReturnType<typeof api.status>>, SystemPermissionId>(
    api.status,
    (error) =>
      sharedMessageStore.error(
        error instanceof Error ? error.message : m.system_permission_failed(),
      ),
  );

  onMount(status.start);
</script>

{#if status.view.type === 'ready'}
  <SettingsGroup title={m.system_permission_group_title()} description={m.system_permission_hint()}>
    {#each status.view.value.filter(({ state }) => state.type !== 'unavailable') as permission (permission.id)}
      {@const info = PERMISSION_INFO[permission.id]}
      {@const restricted =
        permission.state.type === 'missing' && permission.state.grant === 'restricted'}
      {#snippet restrictedSteps()}
        <!-- 侧载应用被系统拦截时，需要先在应用信息里解除限制，再回来开启。 -->
        <SettingsSteps
          steps={[
            m.system_permission_restricted_step_open(),
            m.system_permission_restricted_step_allow(),
            m.system_permission_restricted_step_return(),
          ]}
        />
      {/snippet}
      <SettingsRow
        icon={info.icon}
        title={info.title()}
        description={info.description()}
        alert={restricted ? m.system_permission_restricted() : undefined}
        detail={restricted ? restrictedSteps : undefined}
      >
        {#snippet trailing()}
          <PermissionGrantAction
            state={permission.state}
            title={info.title()}
            working={status.working === permission.id}
            disabled={status.working !== null}
            onGrant={() => void status.run(permission.id, () => api.grant(permission.id))}
          />
        {/snippet}
      </SettingsRow>
    {/each}
  </SettingsGroup>
{:else if status.view.type === 'error'}
  <SettingsGroup>
    <div class="p-3">
      <button
        type="button"
        class={APP_BLOCK_BUTTON_SECONDARY_CLASS}
        disabled={status.working !== null}
        onclick={status.refresh}><RefreshCw size={16} />{m.local_adb_refresh()}</button
      >
    </div>
  </SettingsGroup>
{:else}
  <SettingsGroup
    title={m.system_permission_group_title()}
    description={m.system_permission_hint()}
  />
{/if}
