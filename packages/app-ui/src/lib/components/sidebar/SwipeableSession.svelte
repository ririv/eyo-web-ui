<script lang="ts">
  import { type Snippet } from 'svelte';
  import { Eraser } from '@lucide/svelte';
  import { SwipeableItem } from '@ririv/shared-kit-svelte';

  let {
    onDelete,
    onclick,
    class: className = '',
    children,
    disabled = false,
  } = $props<{
    onDelete: () => void;
    onclick: () => void;
    class?: string;
    children: Snippet;
    disabled?: boolean;
  }>();
</script>

<div
  class={className}
  {onclick}
  role="button"
  tabindex="0"
  onkeydown={(e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onclick();
    }
  }}
>
  <SwipeableItem {disabled} onAction={onDelete} actionColorClass="bg-danger text-white">
    {#snippet actionSnippet()}
      <Eraser size={18} />
    {/snippet}

    {@render children()}
  </SwipeableItem>
</div>
