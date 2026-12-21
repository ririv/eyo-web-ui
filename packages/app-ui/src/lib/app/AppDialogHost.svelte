<script lang="ts">
  import Dialog from '$lib/components/controls/Dialog.svelte';
  import TextInputDialog from '$lib/components/controls/TextInputDialog.svelte';
  import { dialogStore, type DialogOptions } from '$lib/stores/dialogStore.svelte';
  import { textInputSurface } from '$lib/bridge/systemTextInput';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import * as m from '$lib/paraglide/messages.js';

  const surface = textInputSurface();
  const options = $derived(dialogStore.isOpen ? dialogStore.options : null);

  function complete(request: DialogOptions, result: { type: 'cancelled' } | { type: 'confirmed'; value?: string }) {
    if (!dialogStore.isOpen || dialogStore.options !== request) return;
    dialogStore.close();
    if (result.type === 'cancelled') request.onCancel?.();
    else request.onConfirm(result.value);
  }

  $effect(() => {
    const request = options;
    if (surface.type !== 'native' || request?.type !== 'prompt') return;
    let active = true;
    void surface.request({
      kind: 'text', validation: 'nonBlank', title: request.title,
      message: request.message ?? '', value: request.value ?? '', placeholder: request.placeholder ?? '',
      confirmText: request.confirmText ?? m.common_confirm(), cancelText: request.cancelText ?? m.common_cancel(),
    }).then((result) => {
      if (active) complete(request, result);
    }, () => {
      if (!active) return;
      complete(request, { type: 'cancelled' });
      sharedMessageStore.error(m.system_text_input_failed());
    });
    return () => { active = false; };
  });
</script>

{#if options?.type === 'prompt'}
  {#if surface.type === 'browser'}
    <TextInputDialog {options}
      onConfirm={(value) => complete(options, { type: 'confirmed', value })}
      onCancel={() => complete(options, { type: 'cancelled' })} />
  {/if}
{:else if options}
  <Dialog isOpen title={options.title} message={options.message} intent={options.intent}
    confirmText={options.confirmText} cancelText={options.cancelText} headingIcon={options.headingIcon}
    onConfirm={() => complete(options, { type: 'confirmed' })}
    onCancel={() => complete(options, { type: 'cancelled' })} />
{/if}
