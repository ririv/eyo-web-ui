<script lang="ts">
  import { Switch } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { settings } from '$lib/stores/settings.svelte';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';
</script>

<SettingsGroup>
  <SettingsRow title={m.settings_composer_pet()} description={m.settings_composer_pet_description()}>
    {#snippet endControl()}
      <Switch
        label={m.settings_composer_pet()}
        bind:checked={
          () => settings.composerPetEnabled,
          (checked: boolean) => settings.setComposerPetEnabled(checked)
        }
      />
    {/snippet}
  </SettingsRow>
</SettingsGroup>
