<script lang="ts">
  import { SvgIcon } from '@ririv/icons';
  import { visibleSettingsPages, type SettingsPageId } from './settingsPages';
  import SettingsGroup from './components/SettingsGroup.svelte';
  import SettingsRow from './components/SettingsRow.svelte';
  import type { LayoutMode } from '$lib/viewport/layoutMode';
  import { composerPetRuntime } from '$lib/viewport/composerPet';

  let {
    layout,
    selected,
    onSelect,
  }: {
    layout: LayoutMode;
    selected: SettingsPageId | null;
    onSelect: (id: SettingsPageId) => void;
  } = $props();
</script>

<div>
  <SettingsGroup plain>
    {#each visibleSettingsPages($composerPetRuntime) as page (page.id)}
      {#snippet pageLeading()}
        {#if page.iconUrl}
          <SvgIcon src={page.iconUrl} size={18} />
        {/if}
      {/snippet}
      <SettingsRow
        icon={page.icon}
        leading={page.iconUrl ? pageLeading : undefined}
        title={page.title()}
        role="navigate"
        chevron={layout === 'stacked' ? 'always' : 'never'}
        active={selected === page.id}
        onclick={() => onSelect(page.id)}
      />
    {/each}
  </SettingsGroup>
</div>
