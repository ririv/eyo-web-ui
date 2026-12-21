<script lang="ts">
  import { Trash2 } from '@lucide/svelte';
  import { APP_ICON_DANGER_CONTROL_CLASS } from '$lib/styles/appControls';
  import { dialogStore } from '$lib/stores/dialogStore.svelte';
  import * as m from '$lib/paraglide/messages.js';

  let { title, message, disabled = false, onRemove } = $props<{
    title: string;
    message: string;
    disabled?: boolean;
    onRemove: () => void;
  }>();
</script>

<button
  type="button"
  class={APP_ICON_DANGER_CONTROL_CLASS}
  {disabled}
  aria-label={title}
  data-settings-list-remove
  onclick={() =>
    dialogStore.confirm({
      title,
      message,
      intent: 'danger',
      confirmText: m.common_remove(),
      cancelText: m.common_cancel(),
      onConfirm: onRemove,
    })}
>
  <Trash2 size={16} aria-hidden="true" />
</button>
