<script lang="ts">
  import { Pencil, Trash2 } from '@lucide/svelte';
  import { AppListRow } from '@ririv/shared-kit-svelte';
  import type { ThemeScheme } from '@ririv/theme-runtime';
  import type { Snippet } from 'svelte';
  import { slide, type SlideParams } from 'svelte/transition';
  import * as m from '$lib/paraglide/messages.js';
  import { APP_ICON_CONTROL_CLASS, APP_ICON_DANGER_CONTROL_CLASS } from '$lib/styles/appControls';
  import { resolveCustomAccent, type CustomAccent } from '$lib/theme/accentPreference';
  import { formatCustomAccent } from './customAccentPresentation';

  let { id, colors, scheme, editingId, editFormId, motion, onEdit, onRemove, children }: {
    id: string;
    colors: readonly CustomAccent[];
    scheme: ThemeScheme;
    editingId?: string;
    editFormId?: string;
    motion: SlideParams;
    onEdit: (custom: CustomAccent) => void;
    onRemove: (custom: CustomAccent) => void;
    children: Snippet<[CustomAccent]>;
  } = $props();

  let removingColor = $state<string>();

  function remove(custom: CustomAccent) {
    removingColor = custom.id;
    onRemove(custom);
  }
</script>

<ul {id} aria-label={m.settings_accent_custom_manage()} class="divide-y divide-border-subtle px-2 py-1">
  {#each colors as custom (custom.id)}
    {@const label = formatCustomAccent(custom)}
    {@const isEditing = editingId === custom.id}
    <li
      out:slide={{ ...motion, duration: removingColor === custom.id ? motion.duration : 0 }}
      onoutroend={() => { if (removingColor === custom.id) removingColor = undefined; }}
    >
      <AppListRow class="min-h-12 px-1 text-sm">
        {#snippet leading()}
          <span
            aria-hidden="true"
            class="size-5 rounded-full border border-border-subtle"
            style:background-color={resolveCustomAccent(custom)[scheme]}
          ></span>
        {/snippet}
        <span class="min-w-0 text-text-primary">{label}</span>
        {#snippet trailing()}
          <div class="flex items-center gap-4">
            <button
              type="button"
              aria-label={m.settings_accent_custom_edit({ color: label })}
              title={m.settings_accent_custom_edit({ color: label })}
              aria-expanded={isEditing}
              aria-controls={isEditing ? editFormId : undefined}
              class={APP_ICON_CONTROL_CLASS}
              onclick={() => onEdit(custom)}
            >
              <Pencil size={15} />
            </button>
            <button
              type="button"
              aria-label={m.settings_accent_custom_remove({ color: label })}
              title={m.settings_accent_custom_remove({ color: label })}
              class={APP_ICON_DANGER_CONTROL_CLASS}
              onclick={() => remove(custom)}
            >
              <Trash2 size={15} />
            </button>
          </div>
        {/snippet}
      </AppListRow>
      {@render children(custom)}
    </li>
  {/each}
</ul>
