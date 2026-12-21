<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Switch } from '@ririv/shared-kit-svelte';
  import type { DictionaryListRow } from '@ririv/plugin-dictionary/contract';
  import ReorderableSettingsList from '../../../views/settings/components/ReorderableSettingsList.svelte';
  import SettingsGroup from '../../../views/settings/components/SettingsGroup.svelte';
  import SettingsRow from '../../../views/settings/components/SettingsRow.svelte';

  let { label, rows, onToggle, onReorder, actionRow }: {
    label: string;
    rows: readonly DictionaryListRow[];
    onToggle: (id: string, enabled: boolean) => void;
    onReorder: (ids: string[]) => void;
    actionRow: Snippet;
  } = $props();
</script>

<SettingsGroup>
  {#if rows.length > 0}
    <ReorderableSettingsList {rows} {label} {onReorder} dividers>
      {#snippet row(item, handle)}
        <SettingsRow title={item.name} role="static">
          {#snippet startControl()}{@render handle()}{/snippet}
          {#snippet endControl()}
            <Switch label={item.name} checked={item.enabled} onChange={(enabled: boolean) => onToggle(item.id, enabled)} />
          {/snippet}
        </SettingsRow>
      {/snippet}
    </ReorderableSettingsList>
  {/if}
  {@render actionRow()}
</SettingsGroup>
