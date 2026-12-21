<script lang="ts">
  import type { DialogOptions } from '$lib/stores/dialogStore.svelte';
  import Dialog from './Dialog.svelte';

  let { options, onConfirm, onCancel }: {
    options: DialogOptions;
    onConfirm: (value: string) => void;
    onCancel: () => void;
  } = $props();
  let value = $state('');
  $effect.pre(() => { value = options.value ?? ''; });

  function confirm() {
    if (value.trim()) onConfirm(value);
  }
</script>

<Dialog isOpen title={options.title} message={options.message} intent={options.intent}
  confirmText={options.confirmText} cancelText={options.cancelText} headingIcon={options.headingIcon}
  confirmDisabled={!value.trim()} onConfirm={confirm} {onCancel}>
  {#snippet content()}
    <div class="px-[var(--dialog-padding-inline)] pt-4">
      <input
        onkeydown={(event) => {
          if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
          event.preventDefault();
          confirm();
        }}
        type="text"
        aria-label={options.title}
        bind:value
        placeholder={options.placeholder}
        class="w-full rounded-control border border-border-primary bg-surface-input px-3 py-2.5 text-base text-input-text transition-shadow outline-none placeholder:text-input-placeholder focus:border-accent focus:ring-2 focus:ring-accent/20 md:text-sm"
      />
    </div>
  {/snippet}
</Dialog>
