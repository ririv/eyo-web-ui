<script lang="ts">
  import { getContext, onMount } from 'svelte';
  import { MessageCircle, Settings } from '@lucide/svelte';
  import { Switch } from '@ririv/shared-kit-svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { createFloatingAssistantApi, type FloatingAssistantStatus } from '$lib/android/floatingAssistant';
  import { createPolledStatus } from '$lib/android/polledStatus.svelte';
  import { createSystemPermissionsApi } from '$lib/android/systemPermissions';
  import { APP_BLOCK_BUTTON_SECONDARY_CLASS } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';
  import SettingsRow from '../components/SettingsRow.svelte';

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const api = createFloatingAssistantApi(bridge);
  const permissions = createSystemPermissionsApi(bridge);
  let failure = $state<string | null>(null);
  // 失败不弹通知，原因就地显示在本行提示里，下次操作开始时清除。
  const status = createPolledStatus<FloatingAssistantStatus, 'toggle' | 'grantOverlay'>(api.status, (error) => {
    failure = error instanceof Error ? error.message : m.floating_assistant_failed();
  });
  onMount(status.start);

  function setEnabled(enabled: boolean) {
    failure = null;
    void status.run('toggle', () => api.setEnabled(enabled));
  }

  function grantOverlay() {
    failure = null;
    void status.run('grantOverlay', async () => {
      await permissions.grant('overlay');
      return api.status();
    });
  }
</script>

{#snippet overlayGrant()}
  <button
    type="button"
    class={APP_BLOCK_BUTTON_SECONDARY_CLASS}
    disabled={status.working !== null}
    aria-label={`${m.system_permission_open_settings()} · ${m.floating_assistant_title()}`}
    onclick={grantOverlay}
  ><Settings size={16} />{m.system_permission_open_settings()}</button>
{/snippet}

{#if status.view.type !== 'loading'}
  {@const preference = status.view.type === 'ready' ? status.view.value : null}
  {@const needsOverlay = preference !== null && !preference.permissionGranted}
  <SettingsRow
    icon={MessageCircle}
    title={m.floating_assistant_title()}
    description={m.floating_assistant_description()}
    alert={failure ?? (needsOverlay ? m.floating_assistant_permission() : undefined)}
    detail={needsOverlay ? overlayGrant : undefined}
  >
    {#snippet trailing()}
      <Switch
        bind:checked={() => preference?.enabled ?? false, setEnabled}
        label={m.floating_assistant_title()}
        disabled={status.working !== null ||
          !preference ||
          (!preference.enabled && !preference.permissionGranted)}
      />
    {/snippet}
  </SettingsRow>
{/if}
