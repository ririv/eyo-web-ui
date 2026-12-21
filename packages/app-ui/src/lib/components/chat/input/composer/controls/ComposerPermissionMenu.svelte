<script lang="ts">
  import { Check } from '@lucide/svelte';
  import { composerPermissionIcon } from './composerPermissionIcons';
  import { AppListRow } from '@ririv/shared-kit-svelte';
  import type { ConversationPermissionMode } from '@ririv/codex-api-adapter';
  import * as m from '$lib/paraglide/messages.js';
  import type { AdaptivePopoverForm } from '$lib/components/ui/AdaptivePopover.svelte';
  import type { ComposerPermissionAvailability, ComposerPermissionState } from '../composerPermissions.svelte';

  let { form, selection, availability, onSelect }: {
    form: AdaptivePopoverForm;
    selection: ComposerPermissionState['selection'];
    availability: ComposerPermissionAvailability;
    onSelect: (mode: ConversationPermissionMode) => void;
  } = $props();

  const options = $derived([
    { value: 'requestApproval', label: m.input_permission_request() },
    { value: 'fullAccess', label: m.input_permission_full_access() },
  ] satisfies { value: ConversationPermissionMode; label: string }[]);
  const status = $derived.by(() => {
    if (availability.type === 'blocked') {
      return availability.reason === 'queue' ? m.input_permission_queue() : m.input_permission_busy();
    }
    if (selection === 'custom') return m.input_permission_custom();
    if (selection === 'unreported') return m.input_permission_unknown();
    return null;
  });
</script>

<div role="radiogroup" aria-label={m.input_permission_title()}>
  {#if form === 'popover'}<p class="app-list-note font-medium text-text-secondary">{m.input_permission_title()}</p>{/if}
  {#each options as option (option.value)}
    {@const selected = option.value === selection}
    {@const Icon = composerPermissionIcon(option.value)}
    <AppListRow
      class="app-list-row"
      radius="menu"
      leadingColor="inherit"
      role="radio"
      ariaChecked={selected}
      disabled={availability.type === 'blocked'}
      {selected}
      onclick={() => onSelect(option.value)}
    >
      {#snippet leading()}<Icon size={form === 'sheet' ? 18 : 14} aria-hidden="true" />{/snippet}
      <span class="font-medium">{option.label}</span>
      {#snippet trailing()}{#if selected}<Check size={14} />{/if}{/snippet}
    </AppListRow>
  {/each}
  {#if status}<p class="app-list-note text-text-secondary">{status}</p>{/if}
</div>
