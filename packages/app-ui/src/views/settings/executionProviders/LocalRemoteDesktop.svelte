<script lang="ts">
  import { getContext } from 'svelte';
  import { Monitor } from '@lucide/svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { OPEN_REMOTE_DESKTOP_PICKER } from '$lib/android/remoteDesktop';
  import * as m from '$lib/paraglide/messages.js';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import { APP_INLINE_BUTTON_CLASS } from '$lib/styles/appControls';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  let opening = $state(false);

  async function openPicker() {
    opening = true;
    try {
      await bridge.rpc(OPEN_REMOTE_DESKTOP_PICKER, {});
    } catch {
      sharedMessageStore.error(m.execution_provider_lan_desktop_failed());
    } finally {
      opening = false;
    }
  }
</script>

<SettingsGroup title={m.execution_provider_lan_desktop_title()}>
  <SettingsRow icon={Monitor} title={m.execution_provider_lan_desktop_devices()}>
    {#snippet trailing()}
      <button type="button" class={APP_INLINE_BUTTON_CLASS} disabled={opening} onclick={openPicker}>
        {m.execution_provider_lan_desktop_find()}
      </button>
    {/snippet}
  </SettingsRow>
</SettingsGroup>
