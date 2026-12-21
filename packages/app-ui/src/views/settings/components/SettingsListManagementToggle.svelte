<script lang="ts">
  import { Check, SlidersHorizontal } from '@lucide/svelte';
  import { APP_SETTINGS_GROUP_ICON_ACTION_CLASS } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';

  let { active, disabled = false, onclick } = $props<{
    active: boolean;
    disabled?: boolean;
    onclick: () => void;
  }>();
  const label = $derived(active ? m.settings_models_finish_management() : m.settings_models_manage());
</script>

<button
  type="button"
  class={APP_SETTINGS_GROUP_ICON_ACTION_CLASS}
  aria-label={label}
  title={label}
  aria-expanded={active}
  {disabled}
  {onclick}
>
  {#if active}
    <Check size={16} aria-hidden="true" />
  {:else}
    <SlidersHorizontal size={16} aria-hidden="true" />
  {/if}
</button>
