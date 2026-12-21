<script lang="ts">
  import { Plus } from '@lucide/svelte';
  import { AppListRow } from '@ririv/shared-kit-svelte';
  import SettingsRow from './SettingsRow.svelte';

  let { label, placement, disabled = false, onclick }: {
    label: string;
    placement: 'inside' | 'outside';
    disabled?: boolean;
    onclick: () => void;
  } = $props();
</script>

{#if placement === 'inside'}
  <SettingsRow title={label} align="center" {disabled} {onclick}>
    {#snippet leading()}<Plus size={16} aria-hidden="true" />{/snippet}
  </SettingsRow>
{:else}
  <AppListRow class="app-form-list app-list-row border border-dashed border-border-subtle" {disabled} {onclick}>
    <span class="flex w-full items-center justify-center gap-2 font-medium">
      <span class="flex h-5 w-5 shrink-0 items-center justify-center" aria-hidden="true"><Plus size={16} /></span>
      <span>{label}</span>
    </span>
  </AppListRow>
{/if}
