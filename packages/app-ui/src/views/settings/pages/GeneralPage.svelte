<script lang="ts">
  import * as m from '$lib/paraglide/messages.js';
  import { settings } from '$lib/stores/settings.svelte';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';

  let languages = $derived([
    { id: 'auto', name: m.settings_general_language_auto() },
    { id: 'zh', name: '中文' },
    { id: 'en', name: 'English' },
  ] as const);
</script>

<div class="space-y-8">
  <SettingsGroup title={m.settings_general_language()}>
    {#each languages as language (language.id)}
      <SettingsRow
        title={language.name}
        role="select"
        active={settings.language === language.id}
        onclick={() => settings.setLanguage(language.id)}
      />
    {/each}
  </SettingsGroup>
</div>
