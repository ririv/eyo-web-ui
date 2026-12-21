<script lang="ts">
  import { SvgIcon } from '@ririv/icons';
  import ModelPickerIcon from './ModelPickerIcon.svelte';
  import { providerIconAsset, type ProviderIconVariant } from './providerIconAssets';

  let {
    providerId,
    variant = 'mono',
    size = 18,
    class: className = '',
  }: {
    providerId: string;
    variant?: ProviderIconVariant;
    size?: number | string;
    class?: string;
  } = $props();

  const icon = $derived(providerIconAsset(providerId, variant));
</script>

{#if icon?.type === 'image'}
  <img
    src={icon.src}
    width={size}
    height={size}
    alt=""
    aria-hidden="true"
    class="shrink-0 object-contain {className}"
  />
{:else if icon?.type === 'mask'}
  <SvgIcon src={icon.src} size={Number(size)} class={className} />
{:else}
  <ModelPickerIcon size={Number(size)} class={className} />
{/if}
