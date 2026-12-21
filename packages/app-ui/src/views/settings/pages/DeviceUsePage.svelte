<script lang="ts">
  import { History } from '@lucide/svelte';
  import { appPlatform } from '$lib/stores/appPlatform.svelte';
  import { appView } from '$lib/stores/appState.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';
  import { deviceUseKind } from '../deviceUse';
  import PhoneControlSettings from '../phoneControl/PhoneControlSettings.svelte';

  const kind = $derived(deviceUseKind(appPlatform.os));
</script>

{#if kind === 'phone'}
  <div class="space-y-8">
    <PhoneControlSettings />
    <SettingsGroup>
      <SettingsRow
        icon={History}
        title={m.phone_control_history_title()}
        role="navigate"
        onclick={() => appView.openPhoneControlHistory()}
      />
    </SettingsGroup>
  </div>
{:else if kind === 'computer'}
  <SettingsGroup description={m.settings_computer_use_no_controls()} />
{/if}
